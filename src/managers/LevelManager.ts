import { LEVEL_PROGRESS_KEY } from '@/config/CloudConfig';
import { CAMPAIGN_LEVEL_COUNT, getMilestoneChestProgress } from '@/config/LevelConfig';
import { PersistService } from '@/core/PersistService';
import { LeaderboardManager } from './LeaderboardManager';

interface LevelRecord {
  stars: number;
  bestScore: number;
}

interface LevelProgress {
  levels: Record<number, LevelRecord>;
  maxUnlocked: number;
  clearStreak?: number;
}

class LevelManagerClass {
  private _progress: LevelProgress = { levels: {}, maxUnlocked: 1, clearStreak: 0 };
  private _currentLevelId = 1;

  constructor() {
    PersistService.subscribeCloudImport((info) => {
      if (info.changedKeys.includes(LEVEL_PROGRESS_KEY)) {
        this._load();
      }
    });
  }

  get currentLevelId(): number { return this._currentLevelId; }
  set currentLevelId(id: number) { this._currentLevelId = Math.max(1, Math.floor(id || 1)); }

  /** The frontier level the player is currently advancing on (starts at 1, unbounded L101+!). */
  get maxUnlocked(): number { return Math.max(1, this._progress.maxUnlocked || 1); }

  /** Total cleared stages (= maxUnlocked - 1, seamlessly compatible with legacy player saves!). */
  get clearedCount(): number {
    const fromFrontier = Math.max(0, this.maxUnlocked - 1);
    let fromRecords = 0;
    for (const key in this._progress.levels) {
      if ((this._progress.levels[key]?.stars ?? 0) > 0 || (this._progress.levels[key]?.bestScore ?? 0) > 0) {
        fromRecords++;
      }
    }
    return Math.max(fromFrontier, fromRecords);
  }

  get clearStreak(): number { return Math.max(0, this._progress.clearStreak || 0); }

  init(): void {
    this._load();
    this._currentLevelId = this.maxUnlocked;
  }

  getLevelRecord(id: number): LevelRecord | null {
    return this._progress.levels[id] || null;
  }

  /** Legacy helper: returns 1 if cleared, 0 otherwise (no star rating system). */
  getStars(id: number): number {
    if (id < this.maxUnlocked) return 1;
    return (this._progress.levels[id]?.stars ?? 0) > 0 ? 1 : 0;
  }

  isUnlocked(id: number): boolean {
    return id <= this.maxUnlocked;
  }

  /** Record a binary pass for `levelId` and immediately advance frontier to `levelId + 1` (unbounded!). */
  recordCompletion(levelId: number, score: number): number {
    const existing = this._progress.levels[levelId];
    const prevBest = existing?.bestScore ?? 0;

    this._progress.levels[levelId] = {
      stars: Math.max(1, existing?.stars ?? 1),
      bestScore: Math.max(prevBest, Math.floor(score)),
    };

    if (levelId >= this._progress.maxUnlocked) {
      this._progress.maxUnlocked = levelId + 1;
    }
    this._progress.clearStreak = (this._progress.clearStreak || 0) + 1;
    this._currentLevelId = this._progress.maxUnlocked;

    this._save();
    void LeaderboardManager.submitLevelProgress({
      totalStars: this.clearedCount,
      totalScore: this.getTotalBestScore(),
      maxUnlocked: this._progress.maxUnlocked,
    });
    return 1;
  }

  recordFail(): void {
    if ((this._progress.clearStreak || 0) > 0) {
      this._progress.clearStreak = 0;
      this._save();
    }
  }

  /** Backward-compatible alias returning cleared stage count for leaderboards. */
  getTotalStars(): number {
    return this.clearedCount;
  }

  getTotalBestScore(): number {
    let total = 0;
    for (const key in this._progress.levels) {
      total += Number(this._progress.levels[key].bestScore || 0);
    }
    return total;
  }

  /** Upcoming hook teaser displayed on the LevelComplete modal to drive "Next Level" taps! */
  getNextGoalTeaser(clearedLevelId: number): string {
    const nextId = clearedLevelId + 1;
    const milestones: Array<{ level: number; text: string }> = [
      { level: 6, text: '解锁【万能彩虹球】' },
      { level: 8, text: '解锁【宝石璀璨】皮肤与炸弹珠' },
      { level: 11, text: '解锁【超能糖果火箭】6连合成' },
      { level: 14, text: '解锁【邻消橡木箱】开荒玩法' },
      { level: 15, text: '解锁【星河流光】皮肤与道具宝箱' },
      { level: 18, text: '解锁【冰封彩珠】破冰挑战' },
      { level: 20, text: '挑战首张异形盘【十字大厅】' },
      { level: 21, text: '解锁【潮玩神秘盲盒 ?】' },
      { level: 31, text: '解锁【×2 双倍鎏金砖】' },
      { level: 36, text: '解锁【双层锁链】高分挑战' },
    ];
    for (const m of milestones) {
      if (m.level === nextId) {
        return `下一关预告：${m.text}`;
      }
      if (m.level > nextId && m.level - nextId <= 3) {
        return `再过 ${m.level - clearedLevelId} 关 · ${m.text}`;
      }
    }
    const chest = getMilestoneChestProgress(clearedLevelId);
    if (chest.remaining > 0) {
      return `再过 ${chest.remaining} 关可领免费道具礼箱！`;
    }
    return `下一关：第 ${nextId} 关，冲刺更高通关榜！`;
  }

  /** GM：推进主线进度（仅供模拟器调试）。 */
  gmUnlockAllLevels(): void {
    if (this._progress.maxUnlocked < CAMPAIGN_LEVEL_COUNT) {
      this._progress.maxUnlocked = CAMPAIGN_LEVEL_COUNT;
      this._currentLevelId = CAMPAIGN_LEVEL_COUNT;
      this._save();
    }
  }

  private _load(): void {
    const stored = PersistService.readJSON<LevelProgress>(LEVEL_PROGRESS_KEY);
    this._progress = stored
      ? {
          levels: stored.levels || {},
          maxUnlocked: Math.max(1, Number(stored.maxUnlocked || 1)),
          clearStreak: Math.max(0, Number(stored.clearStreak || 0)),
        }
      : { levels: {}, maxUnlocked: 1, clearStreak: 0 };
  }

  private _save(): void {
    PersistService.writeJSON(LEVEL_PROGRESS_KEY, this._progress);
  }
}

export const LevelManager = new LevelManagerClass();
