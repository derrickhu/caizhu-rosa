import { BRACELET_COLOR_NAMES } from '@/config/GameConfig';
import type { EliminationSummary } from '@/managers/BoardManager';

/**
 * Special slot specs inside a multi-color designer bracelet:
 * - 0..6: Concrete candy-crystal color index (草莓红/星光黄/晴海蓝/薄荷绿/梦幻紫/甜橙蜜/冰糖青)
 * - -1: Any-color bead slot (任意彩珠，任意 4 连可串入)
 * - -2: Master golden crown bead slot (5 连或交叉双连专属主珠)
 */
export const SLOT_ANY_COLOR = -1;
export const SLOT_MASTER_CROWN = -2;

/** Up to 2 active bracelet orders displayed side-by-side at top counter */
export const MAX_VISIBLE_BRACELETS = 2;
/** 5 staging pockets total: 4 open at start + 5th unlocked via rewarded ad */
export const STAGING_SLOTS_TOTAL = 5;
export const STAGING_SLOTS_INITIAL = 4;

export type BraceletSlotSpec = number;

export interface BraceletOrderTarget {
  kind: 'bracelet';
  name: string;
  /** Ordered sequence of multi-color bead specs forming this designer bracelet */
  slots: readonly BraceletSlotSpec[];
}

export type ObstacleOrderTarget =
  | { kind: 'breakIce'; count: number }
  | { kind: 'breakBlock'; count: number }
  | { kind: 'breakChain'; count: number };

export type OrderTarget = BraceletOrderTarget | ObstacleOrderTarget;

export interface OrderProgress {
  index: number;
  target: OrderTarget;
  current: number;
  required: number;
  completed: boolean;
  /** Present when target.kind === 'bracelet' */
  filledSlots?: boolean[];
  /** Actual color index snapped into each slot */
  filledColors?: (number | null)[];
}

export interface FilledBraceletSlotEvent {
  orderIndex: number;
  displaySlot: 0 | 1;
  slotIndex: number;
  color: number;
  isMaster: boolean;
}

export interface OrderUpdateDelta {
  index: number;
  added: number;
  justCompleted: boolean;
  progress: OrderProgress;
  filledSlotEvents: FilledBraceletSlotEvent[];
}

export interface StagedBeadEvent {
  stagingIndex: number;
  color: number;
}

export interface StagingTransferEvent {
  fromStagingIndex: number;
  toOrderIndex: number;
  toDisplaySlot: 0 | 1;
  toBeadSlotIndex: number;
  color: number;
}

export interface OrderArrivalEvent {
  displaySlot: 0 | 1;
  completedOrderIndex: number;
  arrivedOrderIndex: number | null;
}

export interface EliminationOrderResult {
  deltas: OrderUpdateDelta[];
  /** Off-order beads eliminated from board that went into the staging tray */
  stagedEvents: StagedBeadEvent[];
  /** Staged beads that auto-transferred into a newly arrived active bracelet */
  transferEvents: StagingTransferEvent[];
  /** Completed visible bracelets replaced by queued orders */
  arrivals: OrderArrivalEvent[];
  /** True when all unlocked staging slots are full (and level is not already won) */
  stagingOverflow: boolean;
}

export function getSlotColorName(spec: BraceletSlotSpec): string {
  if (spec === SLOT_MASTER_CROWN) return '5连主珠';
  if (spec === SLOT_ANY_COLOR) return '任意彩珠';
  return BRACELET_COLOR_NAMES[spec] ?? '彩珠';
}

export function getOrderShortLabel(target: OrderTarget): string {
  switch (target.kind) {
    case 'bracelet':
      return target.name;
    case 'breakIce':
      return '破冰解珠';
    case 'breakBlock':
      return '碎石开路';
    case 'breakChain':
      return '解救锁链';
  }
}

class OrderManagerClass {
  private _orders: OrderProgress[] = [];
  /** The 2 active visible bracelet order indices at top counter (null if slot empty) */
  private _visibleBraceletSlots: [number | null, number | null] = [null, null];
  /** Waiting queue of bracelet order indices */
  private _braceletQueue: number[] = [];
  /** 5 staging pockets holding off-order eliminated bead colors (null = empty) */
  private _stagingSlots: (number | null)[] = Array(STAGING_SLOTS_TOTAL).fill(null);
  /** Unlocked staging capacity (4 free + 1 ad-unlockable -> 5) */
  private _unlockedStagingCount = STAGING_SLOTS_INITIAL;

  init(targets: readonly OrderTarget[]): void {
    this._orders = targets.map((target, index) => {
      if (target.kind === 'bracelet') {
        const len = Math.max(1, target.slots.length);
        return {
          index,
          target,
          current: 0,
          required: len,
          completed: false,
          filledSlots: Array(len).fill(false),
          filledColors: Array(len).fill(null),
        };
      }
      return {
        index,
        target,
        current: 0,
        required: Math.max(1, target.count),
        completed: false,
      };
    });

    const allBraceletIndices = this._orders
      .filter(o => o.target.kind === 'bracelet')
      .map(o => o.index);

    this._visibleBraceletSlots = [
      allBraceletIndices[0] ?? null,
      allBraceletIndices[1] ?? null,
    ];
    this._braceletQueue = allBraceletIndices.slice(MAX_VISIBLE_BRACELETS);
    this._stagingSlots = Array(STAGING_SLOTS_TOTAL).fill(null);
    this._unlockedStagingCount = STAGING_SLOTS_INITIAL;
  }

  get orders(): readonly OrderProgress[] {
    return this._orders;
  }

  /** Returns the 2 currently displayed active bracelet orders (slot 0 = left, slot 1 = right) */
  getVisibleBracelets(): [OrderProgress | null, OrderProgress | null] {
    const s0 = this._visibleBraceletSlots[0];
    const s1 = this._visibleBraceletSlots[1];
    return [
      s0 !== null ? (this._orders[s0] ?? null) : null,
      s1 !== null ? (this._orders[s1] ?? null) : null,
    ];
  }

  getDisplaySlotForOrder(orderIndex: number): 0 | 1 | -1 {
    if (this._visibleBraceletSlots[0] === orderIndex) return 0;
    if (this._visibleBraceletSlots[1] === orderIndex) return 1;
    return -1;
  }

  getBraceletQueueRemaining(): number {
    return this._braceletQueue.length;
  }

  getCompletedBraceletCount(): number {
    return this._orders.filter(o => o.target.kind === 'bracelet' && o.completed).length;
  }

  getTotalBraceletCount(): number {
    return this._orders.filter(o => o.target.kind === 'bracelet').length;
  }

  getObstacleOrders(): OrderProgress[] {
    return this._orders.filter(o => o.target.kind !== 'bracelet');
  }

  getBraceletOrders(): OrderProgress[] {
    return this._orders.filter(o => o.target.kind === 'bracelet');
  }

  // ─── Staging Tray API ────────────────────────────────────

  get stagingSlots(): readonly (number | null)[] {
    return this._stagingSlots;
  }

  get unlockedStagingCount(): number {
    return this._unlockedStagingCount;
  }

  get totalStagingSlots(): number {
    return STAGING_SLOTS_TOTAL;
  }

  isExtraStagingSlotUnlocked(): boolean {
    return this._unlockedStagingCount >= STAGING_SLOTS_TOTAL;
  }

  getOccupiedStagingCount(): number {
    let count = 0;
    for (let i = 0; i < this._unlockedStagingCount; i++) {
      if (this._stagingSlots[i] !== null) count++;
    }
    return count;
  }

  /** True when only 1 open staging slot remains (triggers danger warning pulse) */
  isStagingDanger(): boolean {
    const used = this.getOccupiedStagingCount();
    return used >= Math.max(1, this._unlockedStagingCount - 1) && used < this._unlockedStagingCount;
  }

  /** True when all currently unlocked staging slots are filled */
  isStagingFull(): boolean {
    return this.getOccupiedStagingCount() >= this._unlockedStagingCount;
  }

  /** Unlock the 5th (last) staging pocket via rewarded ad */
  unlockExtraStagingSlot(): boolean {
    if (this._unlockedStagingCount >= STAGING_SLOTS_TOTAL) return false;
    this._unlockedStagingCount = STAGING_SLOTS_TOTAL;
    return true;
  }

  /** Revive helper when failing from staging overflow: clears staging beads & optionally unlocks last slot */
  clearStagingForRevive(unlockExtra = true): void {
    this._stagingSlots = Array(STAGING_SLOTS_TOTAL).fill(null);
    if (unlockExtra) {
      this._unlockedStagingCount = STAGING_SLOTS_TOTAL;
    }
  }

  // ─── Progress Queries ────────────────────────────────────

  hasOrders(): boolean {
    return this._orders.length > 0;
  }

  isAllComplete(): boolean {
    return this._orders.length > 0 && this._orders.every(o => o.completed);
  }

  getTotalRemaining(): number {
    return this._orders.reduce((sum, o) => sum + Math.max(0, o.required - o.current), 0);
  }

  getTotalRequired(): number {
    return this._orders.reduce((sum, o) => sum + o.required, 0);
  }

  /** True when only 1 final bead or obstacle remains across the entire level */
  isFeverState(): boolean {
    return !this.isAllComplete() && this.getTotalRemaining() === 1;
  }

  /**
   * Colors still required by unfilled slots on the 2 CURRENTLY VISIBLE active bracelets.
   * Feeds Soft DDA in BoardManager so the board naturally supplies needed colors.
   */
  getNeededColors(): number[] {
    const colors: number[] = [];
    for (const order of this.getVisibleBracelets()) {
      if (!order || order.completed || order.target.kind !== 'bracelet' || !order.filledSlots) continue;
      for (let i = 0; i < order.target.slots.length; i++) {
        if (!order.filledSlots[i] && order.target.slots[i] >= 0) {
          colors.push(order.target.slots[i]);
        }
      }
    }
    return colors;
  }

  /** Compelling gap headline for LevelFailOverlay / Revive CTA */
  getRemainingHeadline(): string {
    const incomplete = this._orders.filter(o => !o.completed);
    if (incomplete.length === 0) return '全部手链已完工！';

    const visible = this.getVisibleBracelets().filter((b): b is OrderProgress => !!b && !b.completed);
    const first = visible[0] ?? incomplete[0];

    if (first.target.kind === 'bracelet' && first.filledSlots) {
      const rem = first.required - first.current;
      if (incomplete.length === 1 && rem === 1) {
        const missingIdx = first.filledSlots.findIndex(f => !f);
        const missingSpec = missingIdx >= 0 ? first.target.slots[missingIdx] : SLOT_ANY_COLOR;
        return `只差最后 1 颗「${getSlotColorName(missingSpec)}」就能串成「${first.target.name}」！`;
      }
      if (incomplete.length === 1) {
        return `「${first.target.name}」仅差 ${rem} 颗彩珠即可完工！`;
      }
    }

    if (incomplete.length === 1) {
      const rem = first.required - first.current;
      const unit = first.target.kind === 'breakBlock' ? '块' : '颗';
      return `仅差 ${rem} ${unit}「${getOrderShortLabel(first.target)}」就能过关！`;
    }

    const doneBracelets = this.getCompletedBraceletCount();
    const totalBracelets = this.getTotalBraceletCount();
    return `已完成 ${doneBracelets}/${totalBracelets} 条手链，还差 ${this.getTotalRemaining()} 项目标！`;
  }

  computeStars(stepsUsed: number, stepLimit: number): number {
    if (!this.isAllComplete()) return 0;
    if (stepLimit <= 0) return 3;
    const remaining = Math.max(0, stepLimit - stepsUsed);
    if (remaining >= Math.max(5, Math.floor(stepLimit * 0.28))) return 3;
    if (remaining >= Math.max(2, Math.floor(stepLimit * 0.12))) return 2;
    return 1;
  }

  // ─── Core Elimination + Staging + Auto-Transfer Cascade ──

  applyElimination(summary: EliminationSummary): EliminationOrderResult {
    const emptyRes: EliminationOrderResult = {
      deltas: [],
      stagedEvents: [],
      transferEvents: [],
      arrivals: [],
      stagingOverflow: false,
    };
    if (this._orders.length === 0) return emptyRes;

    const deltaMap = new Map<number, OrderUpdateDelta>();
    const stagedEvents: StagedBeadEvent[] = [];
    const transferEvents: StagingTransferEvent[] = [];
    const arrivals: OrderArrivalEvent[] = [];
    let hardOverflow = false;

    const ensureDelta = (order: OrderProgress): OrderUpdateDelta => {
      let d = deltaMap.get(order.index);
      if (!d) {
        d = {
          index: order.index,
          added: 0,
          justCompleted: false,
          progress: order,
          filledSlotEvents: [],
        };
        deltaMap.set(order.index, d);
      }
      return d;
    };

    const tryFillVisibleBracelet = (
      color: number,
      isMaster: boolean,
      recordDirectFlight: boolean,
    ): { orderIndex: number; displaySlot: 0 | 1; slotIndex: number; resolvedColor: number } | null => {
      const tryPredicate = (
        predicate: (spec: BraceletSlotSpec) => boolean,
      ): { orderIndex: number; displaySlot: 0 | 1; slotIndex: number; resolvedColor: number } | null => {
        for (const displaySlot of [0, 1] as const) {
          const orderIdx = this._visibleBraceletSlots[displaySlot];
          if (orderIdx === null) continue;
          const order = this._orders[orderIdx];
          if (!order || order.completed || order.target.kind !== 'bracelet' || !order.filledSlots || !order.filledColors) {
            continue;
          }
          for (let s = 0; s < order.target.slots.length; s++) {
            if (order.filledSlots[s]) continue;
            if (predicate(order.target.slots[s])) {
              order.filledSlots[s] = true;
              const resolvedColor = color >= 0 ? color : (order.target.slots[s] >= 0 ? order.target.slots[s] : 0);
              order.filledColors[s] = resolvedColor;
              order.current += 1;
              const justDone = order.current >= order.required;
              if (justDone) order.completed = true;

              const d = ensureDelta(order);
              d.added += 1;
              if (justDone) d.justCompleted = true;
              if (recordDirectFlight) {
                d.filledSlotEvents.push({
                  orderIndex: order.index,
                  displaySlot,
                  slotIndex: s,
                  color: resolvedColor,
                  isMaster: order.target.slots[s] === SLOT_MASTER_CROWN || isMaster,
                });
              }
              return { orderIndex: order.index, displaySlot, slotIndex: s, resolvedColor };
            }
          }
        }
        return null;
      };

      // Priority 1: Master 5-line / Cross fills Master Crown slot first
      if (isMaster) {
        const hit = tryPredicate(spec => spec === SLOT_MASTER_CROWN);
        if (hit) return hit;
      }
      // Priority 2: Exact color match (or all-wild line color === -1)
      if (color === -1) {
        const hit = tryPredicate(spec => spec >= 0);
        if (hit) return hit;
      } else {
        const hit = tryPredicate(spec => spec === color);
        if (hit) return hit;
      }
      // Priority 3: Any-color wildcard slot
      return tryPredicate(spec => spec === SLOT_ANY_COLOR);
    };

    const pushToStaging = (color: number): void => {
      // Resolve color for rare all-wild off-order clears
      const resolvedColor = color >= 0 ? color : 0;
      let freeIdx = -1;
      for (let i = 0; i < this._unlockedStagingCount; i++) {
        if (this._stagingSlots[i] === null) {
          freeIdx = i;
          break;
        }
      }
      if (freeIdx >= 0) {
        this._stagingSlots[freeIdx] = resolvedColor;
        stagedEvents.push({ stagingIndex: freeIdx, color: resolvedColor });
      } else {
        hardOverflow = true;
      }
    };

    const advanceCompletedOrdersAndDrainStaging = (): void => {
      let progressed = true;
      let guard = 0;
      while (progressed && guard < 24) {
        progressed = false;
        guard++;

        // 1) Slide next queued bracelet into any completed visible slot
        for (const displaySlot of [0, 1] as const) {
          const curIdx = this._visibleBraceletSlots[displaySlot];
          if (curIdx === null) continue;
          const curOrder = this._orders[curIdx];
          if (curOrder && curOrder.completed) {
            const nextIdx = this._braceletQueue.shift() ?? null;
            this._visibleBraceletSlots[displaySlot] = nextIdx;
            arrivals.push({
              displaySlot,
              completedOrderIndex: curIdx,
              arrivedOrderIndex: nextIdx,
            });
            progressed = true;
          }
        }

        // 2) Auto-drain any matching staged beads into the currently visible bracelets!
        for (let s = 0; s < this._unlockedStagingCount; s++) {
          const stagedColor = this._stagingSlots[s];
          if (stagedColor === null) continue;
          const hit = tryFillVisibleBracelet(stagedColor, false, false);
          if (hit) {
            this._stagingSlots[s] = null;
            transferEvents.push({
              fromStagingIndex: s,
              toOrderIndex: hit.orderIndex,
              toDisplaySlot: hit.displaySlot,
              toBeadSlotIndex: hit.slotIndex,
              color: stagedColor,
            });
            progressed = true;
          }
        }
      }

      // Compact remaining staged beads cleanly left-to-right
      const compact: number[] = [];
      for (let s = 0; s < this._unlockedStagingCount; s++) {
        const c = this._stagingSlots[s];
        if (c !== null) compact.push(c);
      }
      for (let s = 0; s < STAGING_SLOTS_TOTAL; s++) {
        this._stagingSlots[s] = s < compact.length ? compact[s] : null;
      }
    };

    // 1. Line clears -> route to visible bracelets; off-order beads go into Staging Tray!
    const isCross = summary.lines.length >= 2;
    const hasAnyActiveBracelet = () =>
      this._visibleBraceletSlots[0] !== null || this._visibleBraceletSlots[1] !== null;

    for (const line of summary.lines) {
      const isMaster = line.cells.length >= 5 || isCross;
      const firstHit = tryFillVisibleBracelet(line.color, isMaster, true);

      if (firstHit) {
        // Immediately advance if this line just completed a visible bracelet (so 2nd bead of 5-line or next line can hit the newly arrived order!)
        advanceCompletedOrdersAndDrainStaging();
        // 5+ line bonus: tries to fill a 2nd matching visible slot (never punishes into staging!)
        if (line.cells.length >= 5) {
          if (tryFillVisibleBracelet(line.color, false, true)) {
            advanceCompletedOrdersAndDrainStaging();
          }
        }
      } else if (isMaster && tryFillVisibleBracelet(-1, true, true)) {
        advanceCompletedOrdersAndDrainStaging();
      } else if (hasAnyActiveBracelet()) {
        // Off-order line color -> park in Staging Tray!
        pushToStaging(line.color);
      }
    }

    // 2. Defensive prop clears (ColorBlast / CrossClear) -> credit matching visible bracelets, never flood staging!
    if (summary.source === 'prop_colorBlast' || summary.source === 'prop_crossClear') {
      for (const [colorStr, count] of Object.entries(summary.clearedByColor)) {
        const c = Number(colorStr);
        const crafted = Math.floor(count / 4);
        for (let i = 0; i < crafted; i++) {
          if (tryFillVisibleBracelet(c, false, true)) {
            advanceCompletedOrdersAndDrainStaging();
          }
        }
      }
    }

    // 3. Obstacle orders (Ice / Block / Chain)
    for (const order of this._orders) {
      if (order.completed || order.target.kind === 'bracelet') continue;
      let gain = 0;
      if (order.target.kind === 'breakIce') gain = summary.iceBroken;
      else if (order.target.kind === 'breakBlock') gain = summary.blocksBroken;
      else if (order.target.kind === 'breakChain') gain = summary.chainsBroken;

      if (gain > 0) {
        const before = order.current;
        order.current = Math.min(order.required, order.current + gain);
        const actual = order.current - before;
        if (actual > 0) {
          const justDone = order.current >= order.required;
          if (justDone) order.completed = true;
          const d = ensureDelta(order);
          d.added += actual;
          if (justDone) d.justCompleted = true;
        }
      }
    }

    // Final cascade pass in case anything completed
    advanceCompletedOrdersAndDrainStaging();

    // Check staging full AFTER all order arrivals & auto-drains (and victory always overrides staging full!)
    const stagingOverflow = !this.isAllComplete() && (hardOverflow || this.isStagingFull());

    const deltas = Array.from(deltaMap.values()).map(d => ({
      ...d,
      progress: {
        ...d.progress,
        filledSlots: d.progress.filledSlots ? [...d.progress.filledSlots] : undefined,
        filledColors: d.progress.filledColors ? [...d.progress.filledColors] : undefined,
      },
    }));

    return {
      deltas,
      stagedEvents,
      transferEvents,
      arrivals,
      stagingOverflow,
    };
  }
}

export const OrderManager = new OrderManagerClass();
