import { TOY_COLLECTION_KEY } from '@/config/CloudConfig';
import { AD_UNITS } from '@/config/AdConfig';
import { PropType, PROP_DEFS } from '@/config/PropConfig';
import { EventBus } from '@/core/EventBus';
import { PersistService } from '@/core/PersistService';
import { Platform } from '@/core/PlatformService';
import { showRewardedAd } from '@/utils/rewardedAd';
import { PropManager } from './PropManager';
import { analytics } from '@/analytics';

export type ToyRarity = 'common' | 'rare' | 'legend';
export type ToySeriesId = 'blindbox' | 'crystal' | 'harbor';

export interface ToyDef {
  id: string;
  name: string;
  series: ToySeriesId;
  rarity: ToyRarity;
  /** Source orb pack id for texture lookup, or 'hero_shiba' for the founder figurine */
  sourcePack: 'blindbox' | 'crystal_core' | 'harbor_morph' | 'hero_shiba';
  colorIndex: number;
}

export interface ToySeriesMeta {
  id: ToySeriesId;
  name: string;
  subtitle: string;
}

export interface CollectionMilestoneDef {
  count: number;
  title: string;
  coins: number;
  prop?: { type: PropType; count: number };
  allProps?: number;
  rewardLabel: string;
}

export interface WatchTierDef {
  count: number;
  coins: number;
  prop?: { type: PropType; count: number };
  label: string;
}

export interface PullResult {
  ok: boolean;
  reason?: 'insufficient_coins' | 'daily_ad_limit' | 'ad_skipped' | 'ad_unavailable';
  toy?: ToyDef;
  isNew?: boolean;
  shardsGained?: number;
  shardBonusProp?: { type: PropType; name: string };
}

export const CAPSULE_COIN_COST = 50;
export const DAILY_AD_PULL_LIMIT = 3;
export const SHARDS_PER_BONUS_PROP = 3;

export const TOY_SERIES: readonly ToySeriesMeta[] = [
  { id: 'blindbox', name: '萌趣盲盒全明星', subtitle: '7款潮玩手办' },
  { id: 'crystal',  name: '星耀琉璃典藏',   subtitle: '5款双层晶核' },
  { id: 'harbor',   name: '晴空海港奇遇',   subtitle: '6款海港典藏' },
];

export const TOY_CATALOG: readonly ToyDef[] = [
  // Series 1: 萌趣盲盒全明星 (7)
  { id: 'bb_0', name: '赤焰小恶魔', series: 'blindbox', rarity: 'common', sourcePack: 'blindbox', colorIndex: 0 },
  { id: 'bb_1', name: '元气小黄鸭', series: 'blindbox', rarity: 'common', sourcePack: 'blindbox', colorIndex: 1 },
  { id: 'bb_2', name: '极地小企鹅', series: 'blindbox', rarity: 'common', sourcePack: 'blindbox', colorIndex: 2 },
  { id: 'bb_3', name: '果冻小恐龙', series: 'blindbox', rarity: 'common', sourcePack: 'blindbox', colorIndex: 3 },
  { id: 'bb_4', name: '星愿紫果冻', series: 'blindbox', rarity: 'rare',   sourcePack: 'blindbox', colorIndex: 4 },
  { id: 'bb_5', name: '阳光小橘猫', series: 'blindbox', rarity: 'rare',   sourcePack: 'blindbox', colorIndex: 5 },
  { id: 'bb_6', name: '晴空小海豹', series: 'blindbox', rarity: 'rare',   sourcePack: 'blindbox', colorIndex: 6 },

  // Series 2: 星耀琉璃典藏 (5)
  { id: 'cc_0', name: '炽阳星核',   series: 'crystal',  rarity: 'common', sourcePack: 'crystal_core', colorIndex: 0 },
  { id: 'cc_1', name: '鎏金菱核',   series: 'crystal',  rarity: 'common', sourcePack: 'crystal_core', colorIndex: 1 },
  { id: 'cc_2', name: '深海泪滴',   series: 'crystal',  rarity: 'rare',   sourcePack: 'crystal_core', colorIndex: 2 },
  { id: 'cc_3', name: '翡翠森叶',   series: 'crystal',  rarity: 'rare',   sourcePack: 'crystal_core', colorIndex: 3 },
  { id: 'cc_4', name: '紫月幻晶',   series: 'crystal',  rarity: 'legend', sourcePack: 'crystal_core', colorIndex: 4 },

  // Series 3: 晴空海港奇遇 (6)
  { id: 'hm_0', name: '珊瑚救生圈', series: 'harbor',   rarity: 'common', sourcePack: 'harbor_morph', colorIndex: 0 },
  { id: 'hm_1', name: '黄金罗盘',   series: 'harbor',   rarity: 'rare',   sourcePack: 'harbor_morph', colorIndex: 1 },
  { id: 'hm_2', name: '蔚蓝浮球',   series: 'harbor',   rarity: 'common', sourcePack: 'harbor_morph', colorIndex: 2 },
  { id: 'hm_3', name: '翡翠扇贝',   series: 'harbor',   rarity: 'rare',   sourcePack: 'harbor_morph', colorIndex: 3 },
  { id: 'hm_4', name: '紫晶海星',   series: 'harbor',   rarity: 'legend', sourcePack: 'harbor_morph', colorIndex: 4 },
  { id: 'shiba_founder', name: '皇冠柴犬店长', series: 'harbor', rarity: 'legend', sourcePack: 'hero_shiba', colorIndex: 0 },
];

export const COLLECTION_MILESTONES: readonly CollectionMilestoneDef[] = [
  { count: 4,  title: '潮玩新星',   coins: 0,   prop: { type: PropType.ColorBlast, count: 1 }, rewardLabel: '吸色×1' },
  { count: 9,  title: '盲盒收藏家', coins: 50,  prop: { type: PropType.CrossClear, count: 1 }, rewardLabel: '十字×1+50币' },
  { count: 14, title: '晴空馆长',   coins: 80,  prop: { type: PropType.WildNext, count: 2 },   rewardLabel: '彩虹×2+80币' },
  { count: 18, title: '传奇大满贯', coins: 150, allProps: 2,                                 rewardLabel: '全道具×2+150币' },
];

export const DAILY_WATCH_TIERS: readonly WatchTierDef[] = [
  { count: 1, coins: 30, label: '+30币' },
  { count: 3, coins: 0,  prop: { type: PropType.ColorBlast, count: 1 }, label: '吸色×1' },
  { count: 5, coins: 60, prop: { type: PropType.WildNext, count: 1 },   label: '彩虹+60币' },
];

const PROP_POOL: readonly PropType[] = [
  PropType.ColorBlast,
  PropType.CrossClear,
  PropType.WildNext,
];

interface DailyWatchState {
  dateKey: string;
  adPullsUsed: number;
  adsWatchedToday: number;
  claimedWatchTiers: number[];
}

interface ToyCollectionState {
  coins: number;
  starterCoinsGranted: boolean;
  ownedToyIds: Record<string, number>;
  dupShards: number;
  claimedMilestones: number[];
  maxRewardedLevel: number;
  dailyState: DailyWatchState;
}

function getTodayDateKey(): string {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

class ToyCollectionManagerClass {
  private _state: ToyCollectionState = this._defaultState();
  private _adListenerBound = false;

  constructor() {
    PersistService.subscribeCloudImport((info) => {
      if (info.changedKeys.includes(TOY_COLLECTION_KEY)) {
        this._mergeFromStorage();
      }
    });
  }

  init(): void {
    this._load();
    this._ensureToday();
    if (!this._state.starterCoinsGranted) {
      // Gift 30 starter coins so beating L1 + L2 (15+15) immediately unlocks the first free blindbox pull!
      this._state.coins = Math.max(this._state.coins, 30);
      this._state.starterCoinsGranted = true;
      this._save();
    }
    if (!this._adListenerBound) {
      this._adListenerBound = true;
      EventBus.on('ad:rewardGranted', this._onRewardedAdGranted);
    }
  }

  private _onRewardedAdGranted = () => {
    this._ensureToday();
    this._state.dailyState.adsWatchedToday += 1;
    this._save();
    EventBus.emit('collection:changed');
  };

  get coins(): number { return Math.max(0, Math.floor(this._state.coins || 0)); }
  get dupShards(): number { return Math.max(0, Math.floor(this._state.dupShards || 0)); }
  get totalCount(): number { return TOY_CATALOG.length; }
  get ownedCount(): number {
    return TOY_CATALOG.filter((t) => (this._state.ownedToyIds[t.id] || 0) > 0).length;
  }
  get adPullsUsedToday(): number {
    this._ensureToday();
    return this._state.dailyState.adPullsUsed;
  }
  get adPullsRemainingToday(): number {
    return Math.max(0, DAILY_AD_PULL_LIMIT - this.adPullsUsedToday);
  }
  get adsWatchedToday(): number {
    this._ensureToday();
    return this._state.dailyState.adsWatchedToday;
  }

  getOwnedQty(id: string): number {
    return Math.max(0, this._state.ownedToyIds[id] || 0);
  }

  isMilestoneClaimed(count: number): boolean {
    return this._state.claimedMilestones.includes(count);
  }

  canClaimMilestone(count: number): boolean {
    return this.ownedCount >= count && !this.isMilestoneClaimed(count);
  }

  isWatchTierClaimed(count: number): boolean {
    this._ensureToday();
    return this._state.dailyState.claimedWatchTiers.includes(count);
  }

  canClaimWatchTier(count: number): boolean {
    this._ensureToday();
    return this._state.dailyState.adsWatchedToday >= count && !this.isWatchTierClaimed(count);
  }

  get currentTitle(): string {
    const owned = this.ownedCount;
    let best = '潮玩萌新';
    for (const m of COLLECTION_MILESTONES) {
      if (owned >= m.count) best = m.title;
    }
    return best;
  }

  /** Restrained badge rule: true ONLY when player has an immediate claimable reward or free coin pull! */
  hasActionableReward(): boolean {
    if (this.coins >= CAPSULE_COIN_COST) return true;
    if (COLLECTION_MILESTONES.some((m) => this.canClaimMilestone(m.count))) return true;
    if (DAILY_WATCH_TIERS.some((t) => this.canClaimWatchTier(t.count))) return true;
    return false;
  }

  addCoins(amount: number, reason = 'reward'): number {
    const delta = Math.max(0, Math.floor(amount));
    if (delta <= 0) return 0;
    this._state.coins += delta;
    this._save();
    EventBus.emit('collection:changed');
    analytics.track('gacha_coins_gain', { amount: delta, balance: this._state.coins, reason });
    return delta;
  }

  /** Grant coin payout after clearing a campaign level (prevents re-farming old levels). */
  grantLevelClearCoins(levelId: number, clearStreak: number, isMilestoneChest: boolean): number {
    const isFirstClear = levelId > this._state.maxRewardedLevel;
    let coins = 3;
    if (isFirstClear) {
      this._state.maxRewardedLevel = levelId;
      const base = isMilestoneChest ? 25 : 15;
      const streakBonus = Math.min(3, Math.max(0, clearStreak - 1)) * 5;
      coins = base + streakBonus;
    }
    return this.addCoins(coins, isFirstClear ? 'level_first_clear' : 'level_replay');
  }

  /** Grant coin payout after a classic round ends. */
  grantClassicEndCoins(score: number, isNewBest: boolean): number {
    const base = Math.min(40, Math.max(5, Math.floor(Math.max(0, score) / 100) * 5));
    const bonus = isNewBest ? 10 : 0;
    return this.addCoins(base + bonus, isNewBest ? 'classic_new_best' : 'classic_end');
  }

  async pullCapsule(source: 'coins' | 'ad'): Promise<PullResult> {
    this._ensureToday();

    if (source === 'coins') {
      if (this._state.coins < CAPSULE_COIN_COST) {
        Platform.showToast(`还需要 ${CAPSULE_COIN_COST - this._state.coins} 扭蛋币`);
        return { ok: false, reason: 'insufficient_coins' };
      }
      this._state.coins -= CAPSULE_COIN_COST;
    } else {
      if (this._state.dailyState.adPullsUsed >= DAILY_AD_PULL_LIMIT) {
        Platform.showToast('今日免费扭蛋次数已用完');
        return { ok: false, reason: 'daily_ad_limit' };
      }
      const res = await showRewardedAd(AD_UNITS.rewardMeta, {
        scene: 'gacha_free_pull',
        extra: { pull_index: this._state.dailyState.adPullsUsed + 1 },
      });
      const granted = res === 'completed' || (res === 'unavailable' && Platform.isSimulator);
      if (!granted) {
        Platform.showToast(res === 'skipped' ? '看完广告即可免费抽盲盒' : '广告暂时不可用');
        return { ok: false, reason: res === 'skipped' ? 'ad_skipped' : 'ad_unavailable' };
      }
      this._state.dailyState.adPullsUsed += 1;
    }

    const toy = this._rollToy();
    const prevQty = this.getOwnedQty(toy.id);
    const isNew = prevQty === 0;
    this._state.ownedToyIds[toy.id] = prevQty + 1;

    let shardsGained = 0;
    let shardBonusProp: { type: PropType; name: string } | undefined;
    if (!isNew) {
      shardsGained = this.ownedCount >= TOY_CATALOG.length ? 2 : 1;
      this._state.dupShards += shardsGained;
      if (this._state.dupShards >= SHARDS_PER_BONUS_PROP) {
        this._state.dupShards -= SHARDS_PER_BONUS_PROP;
        const propType = PROP_POOL[Math.floor(Math.random() * PROP_POOL.length)];
        PropManager.addStock(propType, 1);
        shardBonusProp = { type: propType, name: PROP_DEFS[propType].name };
      }
    }

    this._save();
    EventBus.emit('collection:changed');
    analytics.track('gacha_pull', {
      source,
      toy_id: toy.id,
      rarity: toy.rarity,
      is_new: isNew,
      owned_count: this.ownedCount,
    });
    return { ok: true, toy, isNew, shardsGained, shardBonusProp };
  }

  claimMilestone(count: number): CollectionMilestoneDef | null {
    const def = COLLECTION_MILESTONES.find((m) => m.count === count);
    if (!def || !this.canClaimMilestone(count)) return null;
    this._state.claimedMilestones.push(count);
    if (def.coins > 0) this._state.coins += def.coins;
    if (def.prop) PropManager.addStock(def.prop.type, def.prop.count);
    if (def.allProps) {
      for (const p of PROP_POOL) PropManager.addStock(p, def.allProps);
    }
    this._save();
    EventBus.emit('collection:changed');
    analytics.track('collection_milestone_claim', { count, title: def.title });
    return def;
  }

  claimWatchTier(count: number): WatchTierDef | null {
    this._ensureToday();
    const def = DAILY_WATCH_TIERS.find((t) => t.count === count);
    if (!def || !this.canClaimWatchTier(count)) return null;
    this._state.dailyState.claimedWatchTiers.push(count);
    if (def.coins > 0) this._state.coins += def.coins;
    if (def.prop) PropManager.addStock(def.prop.type, def.prop.count);
    this._save();
    EventBus.emit('collection:changed');
    analytics.track('daily_watch_tier_claim', { tier: count });
    return def;
  }

  private _rollToy(): ToyDef {
    const unowned = TOY_CATALOG.filter((t) => this.getOwnedQty(t.id) === 0);
    // Anti-frustration smart weight: 72% chance to pull an unowned figurine!
    const pool = unowned.length > 0 && Math.random() < 0.72 ? unowned : TOY_CATALOG;
    const weights = pool.map((t) => (t.rarity === 'common' ? 60 : t.rarity === 'rare' ? 30 : 12));
    const total = weights.reduce((a, b) => a + b, 0);
    let roll = Math.random() * total;
    for (let i = 0; i < pool.length; i++) {
      roll -= weights[i];
      if (roll <= 0) return pool[i];
    }
    return pool[pool.length - 1];
  }

  private _ensureToday(): void {
    const today = getTodayDateKey();
    if (this._state.dailyState?.dateKey === today) return;
    this._state.dailyState = {
      dateKey: today,
      adPullsUsed: 0,
      adsWatchedToday: 0,
      claimedWatchTiers: [],
    };
    this._save();
  }

  private _defaultState(): ToyCollectionState {
    return {
      coins: 30,
      starterCoinsGranted: false,
      ownedToyIds: {},
      dupShards: 0,
      claimedMilestones: [],
      maxRewardedLevel: 0,
      dailyState: {
        dateKey: getTodayDateKey(),
        adPullsUsed: 0,
        adsWatchedToday: 0,
        claimedWatchTiers: [],
      },
    };
  }

  private _load(): void {
    const raw = PersistService.readJSON<Partial<ToyCollectionState>>(TOY_COLLECTION_KEY);
    if (!raw) {
      this._state = this._defaultState();
      return;
    }
    const today = getTodayDateKey();
    const d = raw.dailyState;
    const sameDay = d?.dateKey === today;
    this._state = {
      coins: Math.max(0, Number(raw.coins ?? 30)),
      starterCoinsGranted: Boolean(raw.starterCoinsGranted ?? true),
      ownedToyIds: raw.ownedToyIds && typeof raw.ownedToyIds === 'object' ? { ...raw.ownedToyIds } : {},
      dupShards: Math.max(0, Number(raw.dupShards ?? 0)),
      claimedMilestones: Array.isArray(raw.claimedMilestones) ? [...new Set(raw.claimedMilestones)] : [],
      maxRewardedLevel: Math.max(0, Number(raw.maxRewardedLevel ?? 0)),
      dailyState: {
        dateKey: today,
        adPullsUsed: sameDay ? Math.max(0, Number(d?.adPullsUsed ?? 0)) : 0,
        adsWatchedToday: sameDay ? Math.max(0, Number(d?.adsWatchedToday ?? 0)) : 0,
        claimedWatchTiers: sameDay && Array.isArray(d?.claimedWatchTiers) ? [...new Set(d.claimedWatchTiers)] : [],
      },
    };
  }

  /** Monotonic merge on cloud import so offline progress is never wiped out. */
  private _mergeFromStorage(): void {
    const prev = this._state;
    this._load();
    this._state.coins = Math.max(this._state.coins, prev.coins);
    this._state.maxRewardedLevel = Math.max(this._state.maxRewardedLevel, prev.maxRewardedLevel);
    this._state.claimedMilestones = Array.from(new Set([...this._state.claimedMilestones, ...prev.claimedMilestones]));
    for (const [k, v] of Object.entries(prev.ownedToyIds)) {
      this._state.ownedToyIds[k] = Math.max(this._state.ownedToyIds[k] || 0, v || 0);
    }
    EventBus.emit('collection:changed');
  }

  private _save(): void {
    PersistService.writeJSON(TOY_COLLECTION_KEY, this._state);
  }
}

export const ToyCollectionManager = new ToyCollectionManagerClass();
