import { DAILY_CHALLENGE_KEY } from '@/config/CloudConfig';
import { PersistService } from '@/core/PersistService';
import { Platform } from '@/core/PlatformService';
import { AD_UNITS } from '@/config/AdConfig';
import { showRewardedAd } from '@/utils/rewardedAd';
import { analytics } from '@/analytics';

/** 每日同种子巅峰赛达标线（达成即算今日挑战完成并累计连签） */
export const DAILY_CHALLENGE_TARGET_SCORE = 150;

export type ClassicPlayMode = 'classic' | 'daily';

interface DailyChallengeState {
  /** 最近参与日期 YYYY-MM-DD */
  dateKey: string;
  /** 今日已开局次数（第 1 次免费，第 2 次起看激励视频重挑刷高分） */
  attemptsToday: number;
  /** 今日同种子最高分 */
  bestScoreToday: number;
  /** 今日是否已达标通关 */
  completedToday: boolean;
  /** 历史累计完成天数 */
  totalCompletedDays: number;
  /** 当前连续完成天数 */
  streakDays: number;
  /** 上一次完成挑战的日期 YYYY-MM-DD */
  lastCompletedDate: string;
}

function getTodayDateKey(): string {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function getYesterdayDateKey(): string {
  const d = new Date(Date.now() - 86_400_000);
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

/** 将 YYYY-MM-DD 转为确定性 32 位正整数种子，确保全国玩家同一天开局与发珠完全一致 */
export function dateKeyToSeed(dateKey: string): number {
  let hash = 2166136261 >>> 0;
  for (let i = 0; i < dateKey.length; i++) {
    hash ^= dateKey.charCodeAt(i);
    hash = Math.imul(hash, 16777619) >>> 0;
  }
  return hash || 1337;
}

class DailyChallengeManagerClass {
  private _state: DailyChallengeState = this._emptyState(getTodayDateKey());
  private _activeMode: ClassicPlayMode = 'classic';

  constructor() {
    PersistService.subscribeCloudImport((info) => {
      if (info.changedKeys.includes(DAILY_CHALLENGE_KEY)) {
        this._load();
      }
    });
  }

  init(): void {
    this._load();
  }

  get activeMode(): ClassicPlayMode {
    return this._activeMode;
  }

  setActiveMode(mode: ClassicPlayMode): void {
    this._activeMode = mode;
  }

  get todayDateKey(): string {
    this._ensureToday();
    return this._state.dateKey;
  }

  get todaySeed(): number {
    return dateKeyToSeed(this.todayDateKey);
  }

  get attemptsToday(): number {
    this._ensureToday();
    return this._state.attemptsToday;
  }

  get bestScoreToday(): number {
    this._ensureToday();
    return this._state.bestScoreToday;
  }

  get completedToday(): boolean {
    this._ensureToday();
    return this._state.completedToday;
  }

  get streakDays(): number {
    this._ensureToday();
    return this._state.streakDays;
  }

  get totalCompletedDays(): number {
    this._ensureToday();
    return this._state.totalCompletedDays;
  }

  get isFreeAttemptAvailable(): boolean {
    this._ensureToday();
    return this._state.attemptsToday === 0;
  }

  /** 请求进入/重挑每日同种子巅峰赛：每日首局免费，重挑看激励视频 */
  async requestPlayEntry(source: 'home' | 'retry'): Promise<boolean> {
    this._ensureToday();

    if (this._state.attemptsToday === 0) {
      this._state.attemptsToday = 1;
      this._save();
      analytics.track('daily_challenge_enter', {
        date_key: this._state.dateKey,
        attempt: 1,
        source,
        paid_by: 'free',
      });
      return true;
    }

    const result = await showRewardedAd(AD_UNITS.rewardDailyChallenge, {
      scene: 'daily_challenge_retry',
      extra: {
        date_key: this._state.dateKey,
        attempt: this._state.attemptsToday + 1,
        source,
      },
    });

    const granted = result === 'completed' || (result === 'unavailable' && Platform.isSimulator);
    if (!granted) {
      if (result === 'skipped') {
        Platform.showToast('需要看完广告才能再次挑战今日种子');
      } else {
        Platform.showToast('广告暂时不可用，请稍后再试');
      }
      return false;
    }

    if (result === 'unavailable' && Platform.isSimulator) {
      Platform.showToast('开发模式：免费重挑今日挑战');
    }

    this._state.attemptsToday += 1;
    this._save();
    analytics.track('daily_challenge_enter', {
      date_key: this._state.dateKey,
      attempt: this._state.attemptsToday,
      source,
      paid_by: 'ad',
    });
    return true;
  }

  /** 上报今日同种子得分，返回是否刷新今日最高 / 是否首次达标 */
  recordScore(score: number): { isNewDailyBest: boolean; justCompletedToday: boolean } {
    this._ensureToday();
    const cleanScore = Math.max(0, Math.floor(score));
    const isNewDailyBest = cleanScore > this._state.bestScoreToday;
    if (isNewDailyBest) {
      this._state.bestScoreToday = cleanScore;
    }

    let justCompletedToday = false;
    if (!this._state.completedToday && cleanScore >= DAILY_CHALLENGE_TARGET_SCORE) {
      this._state.completedToday = true;
      justCompletedToday = true;
      const yesterday = getYesterdayDateKey();
      if (this._state.lastCompletedDate === yesterday) {
        this._state.streakDays += 1;
      } else if (this._state.lastCompletedDate !== this._state.dateKey) {
        this._state.streakDays = 1;
      }
      this._state.totalCompletedDays += 1;
      this._state.lastCompletedDate = this._state.dateKey;
    }

    this._save();
    return { isNewDailyBest, justCompletedToday };
  }

  private _ensureToday(): void {
    const today = getTodayDateKey();
    if (this._state.dateKey === today) return;
    this._state = {
      ...this._state,
      dateKey: today,
      attemptsToday: 0,
      bestScoreToday: 0,
      completedToday: false,
    };
    this._save();
  }

  private _emptyState(dateKey: string): DailyChallengeState {
    return {
      dateKey,
      attemptsToday: 0,
      bestScoreToday: 0,
      completedToday: false,
      totalCompletedDays: 0,
      streakDays: 0,
      lastCompletedDate: '',
    };
  }

  private _load(): void {
    const raw = PersistService.readJSON<Partial<DailyChallengeState>>(DAILY_CHALLENGE_KEY);
    const today = getTodayDateKey();
    if (!raw) {
      this._state = this._emptyState(today);
      return;
    }
    const sameDay = raw.dateKey === today;
    this._state = {
      dateKey: today,
      attemptsToday: sameDay ? Math.max(0, Number(raw.attemptsToday || 0)) : 0,
      bestScoreToday: sameDay ? Math.max(0, Number(raw.bestScoreToday || 0)) : 0,
      completedToday: sameDay ? Boolean(raw.completedToday) : false,
      totalCompletedDays: Math.max(0, Number(raw.totalCompletedDays || 0)),
      streakDays: Math.max(0, Number(raw.streakDays || 0)),
      lastCompletedDate: String(raw.lastCompletedDate || ''),
    };
  }

  private _save(): void {
    PersistService.writeJSON(DAILY_CHALLENGE_KEY, this._state);
  }
}

export const DailyChallengeManager = new DailyChallengeManagerClass();
