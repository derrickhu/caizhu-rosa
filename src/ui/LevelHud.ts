import * as PIXI from 'pixi.js';
import type { LevelDef } from '@/config/LevelConfig';
import { BALL_PALETTE } from '@/config/GameConfig';
import {
  SLOT_ANY_COLOR,
  SLOT_MASTER_CROWN,
  STAGING_SLOTS_TOTAL,
  type BraceletOrderTarget,
  type OrderProgress,
} from '@/managers/OrderManager';
import { TweenManager, Ease } from '@/core/TweenManager';
import { AudioManager } from '@/core/AudioManager';
import { addImageSprite } from '@/utils/imageTexture';
import { getActiveBeadTexture } from '@/utils/workshopBeadLoader';

interface BeadSocketRef {
  container: PIXI.Container;
  orderIndex: number;
  slotIndex: number;
}

export interface LevelHudStateSnapshot {
  visibleBracelets: readonly [OrderProgress | null, OrderProgress | null];
  completedBracelets: number;
  totalBracelets: number;
  obstacles: readonly OrderProgress[];
  stagingSlots: readonly (number | null)[];
  unlockedStagingCount: number;
  stagingDanger: boolean;
  isFever: boolean;
}

const TITLE_ROW_H = 44;
const ORDER_ROW_H = 146;
const STAGING_GAP = 10;
const STAGING_ROW_H = 82;
export const LEVEL_HUD_TOTAL_H = TITLE_ROW_H + ORDER_ROW_H + STAGING_GAP + STAGING_ROW_H; // 282px

/**
 * Bright 2D Casual Atelier Counter HUD (inspired by Hot-Pot 2-tier layout):
 * - Row 0: Capsule-safe level title pill
 * - Row 1: 2 side-by-side Bracelet Order Cards (clean visual ring + minimal counter, ZERO text clutter)
 *          + Right Sky-Blue Step Counter & Compact Queue/Obstacle Pill
 * - Row 2: Full-width 5-Slot Staging Tray Bar (4 free pastel porcelain pockets + 5th ad-unlockable pocket)
 */
export class LevelHud extends PIXI.Container {
  private readonly _panelW: number;
  private readonly _cardW: number;
  private readonly _stepsW: number;
  private readonly _orderGap = 10;

  private readonly _orderCardRoots: [PIXI.Container, PIXI.Container];
  private readonly _orderContentLayers: [PIXI.Container, PIXI.Container];
  private readonly _stepsText: PIXI.Text;
  private readonly _queuePillLayer: PIXI.Container;
  private readonly _stagingTagCount: PIXI.Text;
  private readonly _stagingTagSpriteHolder: PIXI.Container;
  private readonly _stagingBarBg: PIXI.Graphics;
  private readonly _stagingSlotNodes: PIXI.Container[] = [];
  private readonly _stagingSlotBgLayers: PIXI.Container[] = [];
  private readonly _stagingSlotContentLayers: PIXI.Container[] = [];
  private readonly _stagingSlotAlertRings: PIXI.Graphics[] = [];

  private readonly _slotMap = new Map<string, BeadSocketRef>();
  private _stepLimit: number;
  private _isTimed: boolean;
  private _lastStepsWarning = false;
  private _lastDangerPulse = false;
  private _lastUnlockedCount = -1;
  private _onUnlockStagingSlot: (() => void) | null = null;

  constructor(levelDef: LevelDef, panelWidth: number) {
    super();
    this._panelW = panelWidth;
    this._stepLimit = levelDef.stepLimit ?? 24;
    this._isTimed = levelDef.type === 'timed';

    this._stepsW = Math.round(panelWidth * 0.246);
    this._cardW = Math.floor((panelWidth - this._stepsW - this._orderGap * 2) / 2);

    // ─── Row 0: Capsule-safe Level Title Pill ─────────────
    this._buildTitlePill(levelDef);

    // ─── Row 1: 2 Order Cards + Right Steps Column ────────
    const row1Y = TITLE_ROW_H;
    const roots: PIXI.Container[] = [];
    const contents: PIXI.Container[] = [];

    for (let i = 0; i < 2; i++) {
      const card = new PIXI.Container();
      card.x = i * (this._cardW + this._orderGap) + this._cardW / 2;
      card.y = row1Y + ORDER_ROW_H / 2;
      this.addChild(card);

      const bgHolder = new PIXI.Container();
      card.addChild(bgHolder);
      addImageSprite(bgHolder, 'subpkg_level/images/order_card_bg.png', (sp) => {
        sp.anchor.set(0.5, 0.5);
        sp.width = this._cardW;
        sp.height = ORDER_ROW_H;
      });

      const content = new PIXI.Container();
      card.addChild(content);
      roots.push(card);
      contents.push(content);
    }
    this._orderCardRoots = [roots[0], roots[1]];
    this._orderContentLayers = [contents[0], contents[1]];

    // Right Steps Tile + Bottom Queue/Obstacle Pill
    const stepsColX = (this._cardW + this._orderGap) * 2;
    const stepsTileH = 104;

    const stepsHolder = new PIXI.Container();
    stepsHolder.x = stepsColX;
    stepsHolder.y = row1Y;
    this.addChild(stepsHolder);
    addImageSprite(stepsHolder, 'subpkg_level/images/steps_card_bg.png', (sp) => {
      sp.width = this._stepsW;
      sp.height = stepsTileH;
    });

    const stepsLabel = new PIXI.Text(this._isTimed ? '剩余时间' : '剩余步数', new PIXI.TextStyle({
      fontSize: 15,
      fill: 0xF0F9FF,
      stroke: 0x0369A1,
      strokeThickness: 3,
      fontWeight: 'bold',
      fontFamily: 'PingFang SC, Microsoft YaHei, Arial',
    }));
    stepsLabel.anchor.set(0.5, 0.5);
    stepsLabel.x = stepsColX + this._stepsW / 2;
    stepsLabel.y = row1Y + 25;
    this.addChild(stepsLabel);

    this._stepsText = new PIXI.Text(
      this._isTimed ? `${levelDef.timeLimit ?? 60}s` : String(this._stepLimit),
      new PIXI.TextStyle({
        fontSize: 38,
        fill: 0xFFFFFF,
        stroke: 0x0369A1,
        strokeThickness: 5,
        fontWeight: 'bold',
        fontFamily: 'Arial',
        dropShadow: true,
        dropShadowColor: 0x0C4A6E,
        dropShadowBlur: 3,
        dropShadowDistance: 2,
        dropShadowAlpha: 0.35,
      }),
    );
    this._stepsText.anchor.set(0.5, 0.5);
    this._stepsText.x = stepsColX + this._stepsW / 2;
    this._stepsText.y = row1Y + 66;
    this.addChild(this._stepsText);

    this._queuePillLayer = new PIXI.Container();
    this._queuePillLayer.x = stepsColX + this._stepsW / 2;
    this._queuePillLayer.y = row1Y + stepsTileH + 22;
    this.addChild(this._queuePillLayer);

    // ─── Row 2: 5-Slot Staging Tray Strip ─────────────────
    const row2Y = TITLE_ROW_H + ORDER_ROW_H + STAGING_GAP;

    this._stagingBarBg = new PIXI.Graphics();
    this._stagingBarBg.y = row2Y;
    this._drawStagingBarBg(false);
    this.addChild(this._stagingBarBg);

    // Left glossy 2D mint tag badge ("暂存 / 0/4")
    const tagW = 76;
    const tagH = 62;
    const tagX = 10;
    const tagY = row2Y + (STAGING_ROW_H - tagH) / 2;

    this._stagingTagSpriteHolder = new PIXI.Container();
    this._stagingTagSpriteHolder.x = tagX + tagW / 2;
    this._stagingTagSpriteHolder.y = tagY + tagH / 2;
    this.addChild(this._stagingTagSpriteHolder);
    addImageSprite(this._stagingTagSpriteHolder, 'subpkg_level/images/hud_tag_mint.png', (sp) => {
      sp.anchor.set(0.5, 0.5);
      sp.width = tagW;
      sp.height = tagH;
    });

    const tagTitle = new PIXI.Text('暂存', new PIXI.TextStyle({
      fontSize: 16,
      fill: 0xFFFFFF,
      stroke: 0x0F5156,
      strokeThickness: 4,
      fontWeight: 'bold',
      lineJoin: 'round',
      fontFamily: 'PingFang SC, Hiragino Sans GB, Microsoft YaHei, Arial',
      dropShadow: true,
      dropShadowColor: 0x0B3D42,
      dropShadowBlur: 2,
      dropShadowDistance: 1,
      dropShadowAlpha: 0.35,
    }));
    tagTitle.anchor.set(0.5, 0.5);
    tagTitle.x = tagX + tagW / 2;
    tagTitle.y = tagY + 19;
    this.addChild(tagTitle);

    this._stagingTagCount = new PIXI.Text('0/4', new PIXI.TextStyle({
      fontSize: 18,
      fill: 0xFFFBEB,
      stroke: 0x0F5156,
      strokeThickness: 4,
      fontWeight: 'bold',
      lineJoin: 'round',
      fontFamily: 'Arial Rounded MT Bold, Arial, sans-serif',
      dropShadow: true,
      dropShadowColor: 0x0B3D42,
      dropShadowBlur: 2,
      dropShadowDistance: 1,
      dropShadowAlpha: 0.35,
    }));
    this._stagingTagCount.anchor.set(0.5, 0.5);
    this._stagingTagCount.x = tagX + tagW / 2;
    this._stagingTagCount.y = tagY + 42;
    this.addChild(this._stagingTagCount);

    // 5 Porcelain Staging Pockets evenly distributed to the right of the tag
    const slotsStartX = tagX + tagW + 14;
    const slotsAvailW = this._panelW - slotsStartX - 12;
    const slotGap = 12;
    const slotW = Math.floor((slotsAvailW - slotGap * (STAGING_SLOTS_TOTAL - 1)) / STAGING_SLOTS_TOTAL);
    const slotH = Math.min(70, Math.round(slotW * 0.72));

    for (let i = 0; i < STAGING_SLOTS_TOTAL; i++) {
      const slotNode = new PIXI.Container();
      slotNode.x = slotsStartX + i * (slotW + slotGap) + slotW / 2;
      slotNode.y = row2Y + STAGING_ROW_H / 2;
      this.addChild(slotNode);

      const bgLayer = new PIXI.Container();
      slotNode.addChild(bgLayer);

      const alertRing = new PIXI.Graphics();
      alertRing.visible = false;
      slotNode.addChild(alertRing);

      const contentLayer = new PIXI.Container();
      slotNode.addChild(contentLayer);

      // Attach click handler on the 5th (last) slot for ad-unlock
      if (i === STAGING_SLOTS_TOTAL - 1) {
        slotNode.eventMode = 'static';
        slotNode.cursor = 'pointer';
        slotNode.hitArea = new PIXI.RoundedRectangle(-slotW / 2 - 4, -slotH / 2 - 4, slotW + 8, slotH + 8, 16);
        slotNode.on('pointerdown', () => {
          if (this._lastUnlockedCount >= STAGING_SLOTS_TOTAL) return;
          AudioManager.play('button');
          this._onUnlockStagingSlot?.();
        });
      }

      (slotNode as any).__slotW = slotW;
      (slotNode as any).__slotH = slotH;

      this._stagingSlotNodes.push(slotNode);
      this._stagingSlotBgLayers.push(bgLayer);
      this._stagingSlotContentLayers.push(contentLayer);
      this._stagingSlotAlertRings.push(alertRing);
    }
  }

  get visualHeight(): number {
    return LEVEL_HUD_TOTAL_H;
  }

  setOnUnlockStagingSlot(cb: (() => void) | null): void {
    this._onUnlockStagingSlot = cb;
  }

  private _buildTitlePill(levelDef: LevelDef): void {
    const pillW = Math.min(316, Math.round(this._panelW * 0.47));
    const pillH = 44;
    const pillX = Math.round(this._panelW * 0.475);
    const pillY = 18;

    const bannerHolder = new PIXI.Container();
    bannerHolder.x = pillX;
    bannerHolder.y = pillY;
    this.addChild(bannerHolder);
    addImageSprite(bannerHolder, 'subpkg_level/images/hud_banner_sky.png', (sp) => {
      sp.anchor.set(0.5, 0.5);
      sp.width = pillW;
      sp.height = pillH;
    });

    const titleText = new PIXI.Text(`第 ${levelDef.id} 关 · ${levelDef.chapter}`, new PIXI.TextStyle({
      fontSize: 20,
      fill: 0xFFFFFF,
      stroke: 0x0C4A6E,
      strokeThickness: 4.5,
      fontWeight: 'bold',
      lineJoin: 'round',
      fontFamily: 'PingFang SC, Hiragino Sans GB, Microsoft YaHei, Arial',
      dropShadow: true,
      dropShadowColor: 0x082F49,
      dropShadowBlur: 2,
      dropShadowDistance: 2,
      dropShadowAlpha: 0.35,
    }));
    titleText.anchor.set(0.5, 0.5);
    titleText.x = pillX;
    titleText.y = pillY - 1;
    this.addChild(titleText);
  }

  private _drawStagingBarBg(danger: boolean): void {
    const g = this._stagingBarBg;
    g.clear();
    g.beginFill(danger ? 0xEF4444 : 0x0E7490, danger ? 0.16 : 0.12);
    g.drawRoundedRect(0, 3, this._panelW, STAGING_ROW_H, 22);
    g.endFill();
    g.lineStyle(3, danger ? 0xFB7185 : 0x7DDCD8, 0.95);
    g.beginFill(danger ? 0xFFF1F2 : 0xFFFFFF, 0.78);
    g.drawRoundedRect(0, 0, this._panelW, STAGING_ROW_H, 22);
    g.endFill();
  }

  // ─── Full State Update ───────────────────────────────────

  updateState(state: LevelHudStateSnapshot): void {
    this._slotMap.clear();

    // 1. Render the 2 visible active Bracelet Order Cards (clean visual design, ZERO text clutter!)
    for (let slotIdx = 0; slotIdx < 2; slotIdx++) {
      this._renderOrderCard(slotIdx as 0 | 1, state.visibleBracelets[slotIdx]);
    }

    // 2. Render compact Queue / Obstacle Pill underneath Steps
    this._renderQueueAndObstaclePill(
      state.completedBracelets,
      state.totalBracelets,
      state.obstacles,
    );

    // 3. Render 5-Slot Staging Tray Strip
    this._renderStagingStrip(
      state.stagingSlots,
      state.unlockedStagingCount,
      state.stagingDanger,
    );
  }

  private _renderOrderCard(displaySlot: 0 | 1, order: OrderProgress | null): void {
    const layer = this._orderContentLayers[displaySlot];
    layer.removeChildren();

    if (!order || order.target.kind !== 'bracelet') {
      const doneTag = new PIXI.Text('✓ 订单清空', new PIXI.TextStyle({
        fontSize: 20,
        fill: 0x059669,
        stroke: 0xFFFFFF,
        strokeThickness: 4,
        fontWeight: 'bold',
        fontFamily: 'PingFang SC, Microsoft YaHei, Arial',
      }));
      doneTag.anchor.set(0.5, 0.5);
      layer.addChild(doneTag);
      return;
    }

    const target: BraceletOrderTarget = order.target;
    const filledSlots = order.filledSlots ?? [];
    const filledColors = order.filledColors ?? [];
    const halfW = this._cardW / 2;

    // Left side: properly sized bracelet ring comfortably INSIDE the lavender cushion!
    const ringSize = 84;
    const ringX = -halfW + Math.round(this._cardW * 0.30);
    const ringY = 0;

    const ringGroup = new PIXI.Container();
    ringGroup.x = ringX;
    ringGroup.y = ringY;
    layer.addChild(ringGroup);

    const cordHolder = new PIXI.Container();
    ringGroup.addChild(cordHolder);
    addImageSprite(cordHolder, 'subpkg_level/images/bracelet_cord_ring.png', (sp) => {
      sp.anchor.set(0.5, 0.5);
      sp.width = ringSize;
      sp.height = ringSize;
    });

    const count = target.slots.length;
    const orbitR = ringSize * 0.38;
    const beadSize = Math.round(ringSize * (count >= 5 ? 0.29 : 0.31));

    for (let i = 0; i < count; i++) {
      // Sweep 260° arc keeping bottom-right pink bow (+45°) completely unobstructed!
      const t = count === 1 ? 0.5 : i / (count - 1);
      const angle = Math.PI * 0.56 + t * Math.PI * 1.44;
      const sx = Math.cos(angle) * orbitR;
      const sy = Math.sin(angle) * orbitR;

      const socket = new PIXI.Container();
      socket.x = sx;
      socket.y = sy;
      ringGroup.addChild(socket);
      this._slotMap.set(`${order.index}:${i}`, { container: socket, orderIndex: order.index, slotIndex: i });

      this._populateBeadSocket(socket, target.slots[i], filledSlots[i] === true, filledColors[i] ?? null, beadSize);
    }

    // Right side: plump 2D game typography + glossy 3D jelly progress pill (ZERO flat wireframe boxes!)
    const infoX = -halfW + Math.round(this._cardW * 0.72);
    const rem = Math.max(0, order.required - order.current);
    const isOneLeft = rem === 1;

    const shortName = target.name.length > 4 ? target.name.slice(0, 4) : target.name;
    const nameTxt = new PIXI.Text(shortName, new PIXI.TextStyle({
      fontSize: 20,
      fill: isOneLeft ? 0xEA580C : 0x0E5A8A,
      stroke: 0xFFFFFF,
      strokeThickness: 5,
      fontWeight: 'bold',
      lineJoin: 'round',
      fontFamily: 'PingFang SC, Hiragino Sans GB, Microsoft YaHei, Arial',
      dropShadow: true,
      dropShadowColor: isOneLeft ? 0xFDBA74 : 0x93C5FD,
      dropShadowBlur: 2,
      dropShadowDistance: 2,
      dropShadowAlpha: 0.65,
    }));
    nameTxt.anchor.set(0.5, 0.5);
    nameTxt.x = infoX;
    nameTxt.y = -21;
    layer.addChild(nameTxt);

    const pillW = 88;
    const pillH = 40;
    const pillHolder = new PIXI.Container();
    pillHolder.x = infoX;
    pillHolder.y = 20;
    layer.addChild(pillHolder);
    addImageSprite(
      pillHolder,
      isOneLeft ? 'subpkg_level/images/hud_pill_gold.png' : 'subpkg_level/images/hud_pill_blue.png',
      (sp) => {
        sp.anchor.set(0.5, 0.5);
        sp.width = pillW;
        sp.height = pillH;
      },
    );

    const countTxt = new PIXI.Text(`${order.current}/${order.required}`, new PIXI.TextStyle({
      fontSize: 21,
      fill: 0xFFFFFF,
      stroke: isOneLeft ? 0x92400E : 0x074978,
      strokeThickness: 4.5,
      fontWeight: 'bold',
      lineJoin: 'round',
      fontFamily: 'Arial Rounded MT Bold, Arial, sans-serif',
      dropShadow: true,
      dropShadowColor: isOneLeft ? 0x78350F : 0x06355A,
      dropShadowBlur: 2,
      dropShadowDistance: 1.5,
      dropShadowAlpha: 0.45,
    }));
    countTxt.anchor.set(0.5, 0.5);
    countTxt.x = infoX;
    countTxt.y = 19;
    layer.addChild(countTxt);
  }

  private _populateBeadSocket(
    socket: PIXI.Container,
    spec: number,
    filled: boolean,
    filledColor: number | null,
    size: number,
  ): void {
    const r = size / 2;

    if (filled) {
      const resolvedColor = filledColor !== null && filledColor >= 0 ? filledColor : (spec >= 0 ? spec : 0);
      const tex = getActiveBeadTexture(resolvedColor);
      if (tex) {
        const sp = new PIXI.Sprite(tex);
        sp.anchor.set(0.5, 0.5);
        sp.width = size;
        sp.height = size;
        socket.addChild(sp);
      } else {
        const g = new PIXI.Graphics();
        const col = BALL_PALETTE[resolvedColor]?.[0] ?? 0x38BDF8;
        g.lineStyle(2, 0xFFFFFF, 0.95);
        g.beginFill(col, 1);
        g.drawCircle(0, 0, r * 0.92);
        g.endFill();
        socket.addChild(g);
      }
      if (spec === SLOT_MASTER_CROWN) {
        const crown = new PIXI.Graphics();
        crown.lineStyle(2.5, 0xFACC15, 0.98);
        crown.drawCircle(0, 0, r * 1.05);
        socket.addChild(crown);
      }
      return;
    }

    // Unfilled socket: crisp white recessed disc + bright colored ring + 52% translucent 2D bead preview
    const ringColor = spec === SLOT_MASTER_CROWN
      ? 0xF59E0B
      : spec === SLOT_ANY_COLOR
        ? 0x38BDF8
        : (BALL_PALETTE[spec]?.[0] ?? 0x94A3B8);

    const frame = new PIXI.Graphics();
    frame.beginFill(0xFFFFFF, 0.94);
    frame.lineStyle(2.5, ringColor, 0.92);
    frame.drawCircle(0, 0, r * 0.96);
    frame.endFill();
    socket.addChild(frame);

    if (spec >= 0) {
      const tex = getActiveBeadTexture(spec);
      if (tex) {
        const ghost = new PIXI.Sprite(tex);
        ghost.anchor.set(0.5, 0.5);
        ghost.width = size * 0.86;
        ghost.height = size * 0.86;
        ghost.alpha = 0.50;
        socket.addChild(ghost);
      }
    } else if (spec === SLOT_MASTER_CROWN) {
      const star = new PIXI.Text('5', new PIXI.TextStyle({
        fontSize: Math.max(12, Math.round(size * 0.54)),
        fill: 0xD97706,
        fontWeight: 'bold',
        fontFamily: 'Arial',
      }));
      star.anchor.set(0.5, 0.5);
      socket.addChild(star);
    } else {
      const q = new PIXI.Text('?', new PIXI.TextStyle({
        fontSize: Math.max(12, Math.round(size * 0.54)),
        fill: 0x0284C7,
        fontWeight: 'bold',
        fontFamily: 'Arial',
      }));
      q.anchor.set(0.5, 0.5);
      socket.addChild(q);
    }
  }

  private _renderQueueAndObstaclePill(
    completedBracelets: number,
    totalBracelets: number,
    obstacles: readonly OrderProgress[],
  ): void {
    this._queuePillLayer.removeChildren();
    const w = this._stepsW;
    const h = 42;

    const pillHolder = new PIXI.Container();
    this._queuePillLayer.addChild(pillHolder);
    addImageSprite(pillHolder, 'subpkg_level/images/hud_queue_pill.png', (sp) => {
      sp.anchor.set(0.5, 0.5);
      sp.width = w;
      sp.height = h;
    });

    const activeObstacles = obstacles.filter(o => !o.completed);
    let label: string;
    if (activeObstacles.length === 0) {
      label = completedBracelets >= totalBracelets
        ? '✓ 全部完工'
        : `订单 ${completedBracelets}/${totalBracelets}`;
    } else {
      const obs = activeObstacles[0];
      const obsTag = obs.target.kind === 'breakIce'
        ? '冰'
        : obs.target.kind === 'breakBlock'
          ? '石'
          : '锁';
      label = `单${completedBracelets}/${totalBracelets} · ${obsTag}${obs.current}/${obs.required}`;
    }

    const txt = new PIXI.Text(label, new PIXI.TextStyle({
      fontSize: activeObstacles.length === 0 ? 17 : 15,
      fill: 0xFFFFFF,
      stroke: 0x074978,
      strokeThickness: 4,
      fontWeight: 'bold',
      lineJoin: 'round',
      fontFamily: 'PingFang SC, Hiragino Sans GB, Microsoft YaHei, Arial',
      dropShadow: true,
      dropShadowColor: 0x06355A,
      dropShadowBlur: 2,
      dropShadowDistance: 1,
      dropShadowAlpha: 0.4,
    }));
    txt.anchor.set(0.5, 0.5);
    txt.y = -1;
    this._queuePillLayer.addChild(txt);
  }

  private _renderStagingStrip(
    stagingSlots: readonly (number | null)[],
    unlockedCount: number,
    danger: boolean,
  ): void {
    const used = stagingSlots.slice(0, unlockedCount).filter(c => c !== null).length;
    this._stagingTagCount.text = `${used}/${unlockedCount}`;
    this._stagingTagCount.style.fill = danger ? 0xFEF08A : 0xFFFBEB;
    this._stagingTagCount.style.stroke = danger ? 0x991B1B : 0x0F5156;
    this._stagingTagSpriteHolder.alpha = danger ? 0.98 : 1;

    this._drawStagingBarBg(danger);

    const unlockedChanged = unlockedCount !== this._lastUnlockedCount;
    this._lastUnlockedCount = unlockedCount;

    for (let i = 0; i < STAGING_SLOTS_TOTAL; i++) {
      const node = this._stagingSlotNodes[i];
      const bgLayer = this._stagingSlotBgLayers[i];
      const contentLayer = this._stagingSlotContentLayers[i];
      const alertRing = this._stagingSlotAlertRings[i];
      const slotW: number = (node as any).__slotW;
      const slotH: number = (node as any).__slotH;
      const isLocked = i >= unlockedCount;

      if (unlockedChanged || bgLayer.children.length === 0) {
        bgLayer.removeChildren();
        const assetPath = isLocked
          ? 'subpkg_level/images/staging_slot_locked.png'
          : 'subpkg_level/images/staging_slot_open.png';
        addImageSprite(bgLayer, assetPath, (sp) => {
          sp.anchor.set(0.5, 0.5);
          sp.width = slotW;
          sp.height = slotH;
        });
      }

      contentLayer.removeChildren();
      alertRing.clear();
      alertRing.visible = false;

      if (isLocked) {
        // Crisp vector golden play triangle + bold "解锁" label (zero font glyph fallback risk!)
        const playG = new PIXI.Graphics();
        playG.lineStyle(2, 0x0F172A, 0.9);
        playG.beginFill(0xFDE047, 1);
        playG.moveTo(-27, -9);
        playG.lineTo(-27, 9);
        playG.lineTo(-13, 0);
        playG.closePath();
        playG.endFill();
        contentLayer.addChild(playG);

        const txt = new PIXI.Text('解锁', new PIXI.TextStyle({
          fontSize: 19,
          fill: 0xFEF08A,
          stroke: 0x0F172A,
          strokeThickness: 4,
          fontWeight: 'bold',
          fontFamily: 'PingFang SC, Microsoft YaHei, Arial',
        }));
        txt.anchor.set(0.5, 0.5);
        txt.x = 12;
        txt.y = -1;
        contentLayer.addChild(txt);

        // Gentle inviting bounce when staging tray is in danger!
        if (danger && !this._lastDangerPulse) {
          node.scale.set(1.1);
          TweenManager.to({ target: node.scale, props: { x: 1, y: 1 }, duration: 0.32, ease: Ease.easeOutBack });
        }
        continue;
      }

      const stagedColor = stagingSlots[i];
      if (stagedColor !== null && stagedColor >= 0) {
        const beadSz = Math.min(slotH - 16, 48);
        const tex = getActiveBeadTexture(stagedColor);
        if (tex) {
          const sp = new PIXI.Sprite(tex);
          sp.anchor.set(0.5, 0.5);
          sp.width = beadSz;
          sp.height = beadSz;
          sp.y = -1;
          contentLayer.addChild(sp);
        } else {
          const g = new PIXI.Graphics();
          g.lineStyle(2, 0xFFFFFF, 0.95);
          g.beginFill(BALL_PALETTE[stagedColor]?.[0] ?? 0x38BDF8, 1);
          g.drawCircle(0, -1, beadSz * 0.45);
          g.endFill();
          contentLayer.addChild(g);
        }
      } else if (danger) {
        // Highlight the final remaining open slot in pulsing coral-red!
        alertRing.visible = true;
        alertRing.lineStyle(3.5, 0xEF4444, 0.92);
        alertRing.drawRoundedRect(-slotW / 2 + 2, -slotH / 2 + 2, slotW - 4, slotH - 4, 16);
      }
    }

    this._lastDangerPulse = danger;
  }

  // ─── Step / Timer Updates ────────────────────────────────

  setStepLimit(stepLimit: number, stepsUsed: number): void {
    this._stepLimit = stepLimit;
    this.updateSteps(stepsUsed);
  }

  updateSteps(stepsUsed: number): void {
    if (this._isTimed) return;
    const rem = Math.max(0, this._stepLimit - stepsUsed);
    this._stepsText.text = String(rem);
    const isWarning = rem <= 5;
    this._stepsText.style.fill = isWarning ? 0xFFE4E6 : 0xFFFFFF;
    this._stepsText.style.stroke = isWarning ? 0xBE123C : 0x0369A1;
    if (isWarning && !this._lastStepsWarning) {
      this._stepsText.scale.set(1.25);
      TweenManager.to({ target: this._stepsText.scale, props: { x: 1, y: 1 }, duration: 0.28, ease: Ease.easeOutBack });
    }
    this._lastStepsWarning = isWarning;
  }

  updateTime(secondsRemaining: number): void {
    if (!this._isTimed) return;
    const s = Math.max(0, Math.ceil(secondsRemaining));
    this._stepsText.text = `${s}s`;
    const isWarning = s <= 15;
    this._stepsText.style.fill = isWarning ? 0xFFE4E6 : 0xFFFFFF;
    this._stepsText.style.stroke = isWarning ? 0xBE123C : 0x0369A1;
  }

  // ─── Flight Coordinates & Juicy Animations ───────────────

  getBeadSocketGlobalPosition(orderIndex: number, slotIndex: number): PIXI.Point {
    const ref = this._slotMap.get(`${orderIndex}:${slotIndex}`);
    if (ref && !ref.container.destroyed) {
      return ref.container.getGlobalPosition();
    }
    return this._orderCardRoots[0].getGlobalPosition();
  }

  getStagingSlotGlobalPosition(stagingIndex: number): PIXI.Point {
    const idx = Math.max(0, Math.min(STAGING_SLOTS_TOTAL - 1, stagingIndex));
    const node = this._stagingSlotNodes[idx];
    if (node && !node.destroyed) {
      return node.getGlobalPosition();
    }
    return this.getGlobalPosition();
  }

  getObstacleBadgeGlobalPosition(): PIXI.Point {
    return this._queuePillLayer.getGlobalPosition();
  }

  pulseBeadSocket(orderIndex: number, slotIndex: number): void {
    const ref = this._slotMap.get(`${orderIndex}:${slotIndex}`);
    if (!ref || ref.container.destroyed) return;
    ref.container.scale.set(1.42);
    TweenManager.to({
      target: ref.container.scale,
      props: { x: 1, y: 1 },
      duration: 0.30,
      ease: Ease.easeOutBack,
    });
  }

  pulseStagingSlot(stagingIndex: number): void {
    const node = this._stagingSlotNodes[stagingIndex];
    if (!node || node.destroyed) return;
    node.scale.set(1.16);
    TweenManager.to({
      target: node.scale,
      props: { x: 1, y: 1 },
      duration: 0.26,
      ease: Ease.easeOutBack,
    });
  }

  pulseQueuePill(): void {
    this._queuePillLayer.scale.set(1.16);
    TweenManager.to({
      target: this._queuePillLayer.scale,
      props: { x: 1, y: 1 },
      duration: 0.26,
      ease: Ease.easeOutBack,
    });
  }

  animateOrderArrival(displaySlot: 0 | 1): void {
    const card = this._orderCardRoots[displaySlot];
    if (!card || card.destroyed) return;
    card.scale.set(0.76);
    card.alpha = 0.4;
    TweenManager.to({
      target: card.scale,
      props: { x: 1, y: 1 },
      duration: 0.32,
      ease: Ease.easeOutBack,
    });
    TweenManager.to({
      target: card,
      props: { alpha: 1 },
      duration: 0.22,
    });
  }
}
