import { PROP_INVENTORY_KEY } from '@/config/CloudConfig';
import { EventBus } from '@/core/EventBus';
import { PersistService } from '@/core/PersistService';
import { Platform } from '@/core/PlatformService';
import { PropType, PROP_DEFS } from '@/config/PropConfig';
import { showRewardedAd } from '@/utils/rewardedAd';

interface PropInventory {
  [key: string]: number;
}

interface PropUseContext {
  levelId?: number | string;
  mode?: string;
}

export type PropUseGrantResult = {
  granted: boolean;
  source: 'stock' | 'ad' | 'none';
};

class PropManagerClass {
  private _inventory: PropInventory = {};
  private _sessionUsage: Record<string, number> = {};

  constructor() {
    PersistService.subscribeCloudImport((info) => {
      if (info.changedKeys.includes(PROP_INVENTORY_KEY)) {
        this._load();
        for (const type of Object.values(PropType)) {
          EventBus.emit('prop:stockChanged', type, this.getStock(type));
        }
      }
    });
  }

  init(): void {
    this._load();
  }

  /** Reset per-game usage counters (call at start of each game) */
  resetSession(): void {
    this._sessionUsage = {};
    EventBus.emit('prop:sessionReset');
  }

  /** Get current free stock of a prop */
  getStock(type: PropType): number {
    return Math.max(0, Math.floor(Number(this._inventory[type] || 0)));
  }

  /** Remaining uses in the current game session */
  getRemainingSessionUses(type: PropType): number {
    const used = this._sessionUsage[type] ?? 0;
    return Math.max(0, PROP_DEFS[type].maxPerGame - used);
  }

  /** Whether free stock can be used right now */
  canUse(type: PropType): boolean {
    return this.getStock(type) > 0 && this.canRequestUse(type);
  }

  /** Check whether the prop can still be requested in this game session. */
  canRequestUse(type: PropType): boolean {
    return (this._sessionUsage[type] ?? 0) < PROP_DEFS[type].maxPerGame;
  }

  /** Consume one free stock use of a prop. Returns true if successful. */
  use(type: PropType): boolean {
    if (!this.canUse(type)) return false;
    this._inventory[type] = this.getStock(type) - 1;
    this._sessionUsage[type] = (this._sessionUsage[type] ?? 0) + 1;
    this._save();
    EventBus.emit('prop:stockChanged', type, this.getStock(type));
    EventBus.emit('prop:used', type);
    return true;
  }

  /** Add free stock (starter gift, milestone reward, or cancelled interactive prop refund) */
  addStock(type: PropType, count: number = 1): void {
    if (count <= 0) return;
    this._inventory[type] = this.getStock(type) + count;
    this._save();
    EventBus.emit('prop:stockChanged', type, this.getStock(type));
  }

  /** Refund 1 use if player cancels an interactive targeting prop before firing it */
  refundCancelledUse(type: PropType): void {
    const used = this._sessionUsage[type] ?? 0;
    if (used > 0) {
      this._sessionUsage[type] = used - 1;
    }
    this.addStock(type, 1);
    EventBus.emit('prop:sessionReset');
  }

  /** Request to use a prop: consumes free stock first; otherwise uses a rewarded video ad. */
  async requestUse(type: PropType, context: PropUseContext = {}): Promise<PropUseGrantResult> {
    if (!this.canRequestUse(type)) {
      Platform.showToast('本局该道具次数已用完');
      return { granted: false, source: 'none' };
    }

    if (this.getStock(type) > 0) {
      const ok = this.use(type);
      return { granted: ok, source: ok ? 'stock' : 'none' };
    }

    const adGranted = await this._showRewardedAd(type, context);
    if (adGranted) {
      this._sessionUsage[type] = (this._sessionUsage[type] ?? 0) + 1;
      EventBus.emit('prop:used', type);
      return { granted: true, source: 'ad' };
    }

    return { granted: false, source: 'none' };
  }

  private async _showRewardedAd(type: PropType, context: PropUseContext): Promise<boolean> {
    const def = PROP_DEFS[type];
    const result = await showRewardedAd(def.adUnitId, {
      scene: `level_prop_${type}`,
      levelId: context.levelId,
      extra: { prop_type: type, mode: context.mode || 'level' },
    });
    if (result === 'completed') return true;
    if (result === 'unavailable' && Platform.isSimulator) {
      Platform.showToast('开发模式：免费获得道具');
      return true;
    }
    if (result === 'skipped') {
      Platform.showToast('需要看完广告才能获得道具');
    } else {
      Platform.showToast('广告暂时不可用');
    }
    return false;
  }

  /** GM：一键将所有道具补满至指定数量（仅供模拟器使用） */
  gmRestockAll(count: number = 99): void {
    for (const type of Object.values(PropType)) {
      this._inventory[type] = count;
      EventBus.emit('prop:stockChanged', type, this.getStock(type));
    }
    this._save();
  }

  /** 新手仅赠送 1 个「定点吸色」体验道具（其余两个道具直接露出广告入口，避免前期库存溢出压制激励转化） */
  grantStarterPack(): void {
    if (this._inventory['_starterGrantedV3']) return;
    this._inventory['_starterGranted'] = 1;
    this._inventory['_starterGrantedV2'] = 1;
    this._inventory['_starterGrantedV3'] = 1;
    this._inventory[PropType.ColorBlast] = this.getStock(PropType.ColorBlast) + 1;
    EventBus.emit('prop:stockChanged', PropType.ColorBlast, this.getStock(PropType.ColorBlast));
    this._save();
  }

  private _load(): void {
    this._inventory = PersistService.readJSON<PropInventory>(PROP_INVENTORY_KEY) || {};
  }

  private _save(): void {
    PersistService.writeJSON(PROP_INVENTORY_KEY, this._inventory);
  }
}

export const PropManager = new PropManagerClass();
