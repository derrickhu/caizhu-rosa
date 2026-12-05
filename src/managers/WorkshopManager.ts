import { WORKSHOP_STATE_KEY } from '@/config/CloudConfig';
import { PersistService } from '@/core/PersistService';
import { EventBus } from '@/core/EventBus';
import { PropType } from '@/config/PropConfig';
import { PropManager } from '@/managers/PropManager';
import { analytics } from '@/analytics';

export interface WorkshopExhibitDef {
  id: string;
  shelf: 1 | 2 | 3;
  name: string;
  subtitle: string;
  cost: number;
  /** Primary bead colors composing this bracelet exhibit */
  beadColors: readonly number[];
  /** Accent rim color */
  accentColor: number;
}

export interface WorkshopShelfReward {
  shelf: 1 | 2 | 3;
  title: string;
  rewardSkinIds: readonly string[];
  rewardLabel: string;
}

export const WORKSHOP_SHELVES: readonly WorkshopShelfReward[] = [
  {
    shelf: 1,
    title: '第一排 · 晴海甜心系列',
    rewardSkinIds: ['gem'],
    rewardLabel: '集齐解锁「宝石璀璨」彩珠',
  },
  {
    shelf: 2,
    title: '第二排 · 花语水晶系列',
    rewardSkinIds: ['flower', 'frost'],
    rewardLabel: '集齐解锁「花漾琉璃 + 冰晶雪花」彩珠',
  },
  {
    shelf: 3,
    title: '第三排 · 星河限定系列',
    rewardSkinIds: ['galaxy', 'lava'],
    rewardLabel: '集齐解锁「星河流光 + 熔岩能量」彩珠',
  },
];

export const WORKSHOP_EXHIBITS: readonly WorkshopExhibitDef[] = [
  // Shelf 1 (150–300)
  { id: 'ex_nanhong',  shelf: 1, name: '草莓甜心串', subtitle: '酸甜可爱，元气满满', cost: 150, beadColors: [0, 0, 1, 0], accentColor: 0xFB7185 },
  { id: 'ex_biyu',     shelf: 1, name: '薄荷青提串', subtitle: '清爽脆甜，夏日微风', cost: 200, beadColors: [3, 3, 6, 3], accentColor: 0x34D399 },
  { id: 'ex_mila',     shelf: 1, name: '柠檬星光串', subtitle: '阳光闪烁，好运连连', cost: 250, beadColors: [1, 5, 1, 1], accentColor: 0xFBBF24 },
  { id: 'ex_qingjin',  shelf: 1, name: '晴海气泡串', subtitle: '澄澈海风，治愈心情', cost: 300, beadColors: [2, 2, 6, 2], accentColor: 0x38BDF8 },

  // Shelf 2 (400–550)
  { id: 'ex_feicui',   shelf: 2, name: '幸运四叶草', subtitle: '清新绿意，满格幸运', cost: 400, beadColors: [3, 1, 3, 6], accentColor: 0x10B981 },
  { id: 'ex_ziluolan', shelf: 2, name: '薰衣草星梦', subtitle: '浪漫紫晶，温柔闪烁', cost: 450, beadColors: [4, 4, 6, 4], accentColor: 0xA78BFA },
  { id: 'ex_yinghua',  shelf: 2, name: '樱花蜜桃串', subtitle: '粉嫩甜美，心动满分', cost: 500, beadColors: [0, 5, 4, 0], accentColor: 0xF472B6 },
  { id: 'ex_haiyang',  shelf: 2, name: '冰糖海盐串', subtitle: '冰爽透亮，波光粼粼', cost: 550, beadColors: [6, 2, 6, 2], accentColor: 0x22D3EE },

  // Shelf 3 (700–950)
  { id: 'ex_xinghe',   shelf: 3, name: '星河彩虹串', subtitle: '梦幻七彩，闪耀全场', cost: 700, beadColors: [0, 1, 2, 4], accentColor: 0x818CF8 },
  { id: 'ex_rongyan',  shelf: 3, name: '落日橘子汽', subtitle: '温暖橘红，活力四射', cost: 780, beadColors: [0, 5, 1, 5], accentColor: 0xFB923C },
  { id: 'ex_shibazi',  shelf: 3, name: '多巴胺派对', subtitle: '缤纷撞色，快乐加倍', cost: 860, beadColors: [0, 1, 3, 4], accentColor: 0xF59E0B },
  { id: 'ex_diwang',   shelf: 3, name: '极光水晶冠', subtitle: '梦幻至宝，满星印记', cost: 950, beadColors: [6, 4, 1, 0], accentColor: 0xFACC15 },
];

/** Milestone levels that grant a one-time free prop sample on first entry */
const MILESTONE_PROP_GIFTS: Readonly<Record<number, { prop: PropType; label: string }>> = {
  2: { prop: PropType.WildNext, label: '彩虹点金' },
  4: { prop: PropType.CrossClear, label: '十字清障' },
  8: { prop: PropType.ColorBlast, label: '定点吸色' },
  31: { prop: PropType.WildNext, label: '彩虹点金' },
  46: { prop: PropType.CrossClear, label: '十字清障' },
  61: { prop: PropType.ColorBlast, label: '定点吸色' },
  76: { prop: PropType.WildNext, label: '彩虹点金' },
};

interface WorkshopState {
  coins: number;
  unlockedIds: string[];
  migrationGiftGranted: boolean;
  giftedPropLevels: number[];
  failStreaks: Record<number, number>;
}

class WorkshopManagerClass {
  private _state: WorkshopState = {
    coins: 0,
    unlockedIds: [],
    migrationGiftGranted: false,
    giftedPropLevels: [],
    failStreaks: {},
  };

  constructor() {
    PersistService.subscribeCloudImport((info) => {
      if (info.changedKeys.includes(WORKSHOP_STATE_KEY)) {
        this._load();
      }
    });
  }

  init(): void {
    this._load();
  }

  get coins(): number {
    return this._state.coins;
  }

  get unlockedCount(): number {
    return this._state.unlockedIds.length;
  }

  get totalExhibits(): number {
    return WORKSHOP_EXHIBITS.length;
  }

  isUnlocked(id: string): boolean {
    return this._state.unlockedIds.includes(id);
  }

  isShelfCompleted(shelf: 1 | 2 | 3): boolean {
    return WORKSHOP_EXHIBITS
      .filter(e => e.shelf === shelf)
      .every(e => this.isUnlocked(e.id));
  }

  isSkinUnlockedByShelf(skinId: string): boolean {
    for (const shelfDef of WORKSHOP_SHELVES) {
      if (shelfDef.rewardSkinIds.includes(skinId) && this.isShelfCompleted(shelfDef.shelf)) {
        return true;
      }
    }
    return false;
  }

  canAffordAnyLocked(): boolean {
    return WORKSHOP_EXHIBITS.some(e => !this.isUnlocked(e.id) && this._state.coins >= e.cost);
  }

  addCoins(amount: number, source: string): number {
    const clean = Math.max(0, Math.floor(amount));
    if (clean <= 0) return this._state.coins;
    this._state.coins += clean;
    this._save();
    EventBus.emit('workshop:coinsChanged', this._state.coins, clean);
    analytics.track('workshop_coins_earn', { amount: clean, total: this._state.coins, source });
    return this._state.coins;
  }

  unlockExhibit(id: string): { ok: boolean; reason?: 'already' | 'coins' | 'missing'; shelfCompleted?: WorkshopShelfReward } {
    const def = WORKSHOP_EXHIBITS.find(e => e.id === id);
    if (!def) return { ok: false, reason: 'missing' };
    if (this.isUnlocked(id)) return { ok: false, reason: 'already' };
    if (this._state.coins < def.cost) return { ok: false, reason: 'coins' };

    const wasShelfDone = this.isShelfCompleted(def.shelf);
    this._state.coins -= def.cost;
    this._state.unlockedIds.push(id);
    this._save();

    const nowShelfDone = this.isShelfCompleted(def.shelf);
    const shelfReward = !wasShelfDone && nowShelfDone
      ? WORKSHOP_SHELVES.find(s => s.shelf === def.shelf)
      : undefined;

    EventBus.emit('workshop:coinsChanged', this._state.coins, -def.cost);
    EventBus.emit('workshop:exhibitUnlocked', id);
    analytics.track('workshop_unlock', {
      exhibit_id: id,
      exhibit_name: def.name,
      cost: def.cost,
      unlocked_total: this._state.unlockedIds.length,
      shelf_completed: shelfReward?.shelf ?? 0,
    });
    return { ok: true, shelfCompleted: shelfReward };
  }

  /** 老闯关玩家（Lv.2+）升级到 B 线 2.0 时一次性发放焕新大礼：500 匠心币 + 3 道具各 +2 */
  grantV2MigrationGift(): boolean {
    if (this._state.migrationGiftGranted) return false;
    this._state.migrationGiftGranted = true;
    this._state.coins += 500;
    this._save();
    PropManager.addStock(PropType.ColorBlast, 2);
    PropManager.addStock(PropType.CrossClear, 2);
    PropManager.addStock(PropType.WildNext, 2);
    EventBus.emit('workshop:coinsChanged', this._state.coins, 500);
    analytics.track('workshop_v2_migration_gift', { coins: 500, props_each: 2 });
    return true;
  }

  /** 前期关键教学关（Lv.2/4/8）首次进入自动白送 1 个对应道具体验 */
  grantMilestonePropIfEligible(levelId: number): { prop: PropType; label: string } | null {
    const gift = MILESTONE_PROP_GIFTS[levelId];
    if (!gift) return null;
    if (this._state.giftedPropLevels.includes(levelId)) return null;
    this._state.giftedPropLevels.push(levelId);
    this._save();
    PropManager.addStock(gift.prop, 1);
    return gift;
  }

  /** Track consecutive fails per level to drive gentle Soft DDA mercyBoost (0..1) */
  recordLevelOutcome(levelId: number, won: boolean): void {
    if (won) {
      if (this._state.failStreaks[levelId]) {
        delete this._state.failStreaks[levelId];
        this._save();
      }
      return;
    }
    const prev = Number(this._state.failStreaks[levelId] || 0);
    this._state.failStreaks[levelId] = Math.min(5, prev + 1);
    this._save();
  }

  getMercyBoost(levelId: number): number {
    const streak = Number(this._state.failStreaks[levelId] || 0);
    if (streak < 2) return 0;
    return Math.min(1, (streak - 1) * 0.35);
  }

  private _load(): void {
    const parsed = PersistService.readJSON<Partial<WorkshopState>>(WORKSHOP_STATE_KEY);
    if (!parsed) return;
    this._state = {
      coins: Math.max(0, Math.floor(Number(parsed.coins || 0))),
      unlockedIds: Array.isArray(parsed.unlockedIds)
        ? parsed.unlockedIds.filter((s): s is string => typeof s === 'string')
        : [],
      migrationGiftGranted: parsed.migrationGiftGranted === true,
      giftedPropLevels: Array.isArray(parsed.giftedPropLevels)
        ? parsed.giftedPropLevels.filter((n): n is number => typeof n === 'number')
        : [],
      failStreaks: parsed.failStreaks && typeof parsed.failStreaks === 'object'
        ? { ...parsed.failStreaks }
        : {},
    };
  }

  private _save(): void {
    PersistService.writeJSON(WORKSHOP_STATE_KEY, this._state);
  }
}

export const WorkshopManager = new WorkshopManagerClass();
