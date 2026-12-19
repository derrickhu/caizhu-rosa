import * as PIXI from 'pixi.js';
import { PropType } from '@/config/PropConfig';
import { createBgSprite } from '@/utils/bgHelper';
import { addImageSprite, loadImageTexture } from '@/utils/imageTexture';
import { getPropIconTexture } from '@/utils/iconLoader';
import { createCandyTextStyle, getHeavyFont } from '@/utils/fontLoader';
import { actionFace, control, type ActionOptions } from './WorkshopControls';

const UI = 'subpkg_assets/images/ui/';

/**
 * Renders a 2D 9-Slice tactile container with automatic anti-pinch scaling so corners never invert or distort.
 */
export function createNineSliceBox(
  path: string,
  width: number,
  height: number,
  sliceX: number,
  sliceY: number,
  fallbackFill = 0xFAFDFF,
  fallbackRadius = 32,
  maxScale = 1,
): PIXI.Container {
  const holder = new PIXI.Container();
  const fb = new PIXI.Graphics();
  fb.beginFill(fallbackFill, 0.96);
  fb.drawRoundedRect(0, 0, width, height, fallbackRadius);
  fb.endFill();
  holder.addChild(fb);

  loadImageTexture(path).then((tex) => {
    if (!tex || holder.destroyed) return;
    const maxSx = Math.floor(tex.width * 0.44);
    const maxSy = Math.floor(tex.height * 0.44);
    const sx = Math.min(sliceX, maxSx);
    const sy = Math.min(sliceY, maxSy);
    const scale = Math.min(maxScale, width / Math.max(1, sx * 2.15), height / Math.max(1, sy * 2.15));
    const plane = new PIXI.NineSlicePlane(tex, sx, sy, sx, sy);
    plane.width = width / scale;
    plane.height = height / scale;
    plane.scale.set(scale);
    holder.addChildAt(plane, 0);
    fb.visible = false;
  });

  return holder;
}

/**
 * Renders a true horizontal 3-Slice Stadium Pill by scaling uniformly to target height
 * and stretching ONLY the flat center strip — 100% plump circular caps!
 */
export function createPillSliceBox(
  path: string,
  width: number,
  height: number,
  fallbackFill = 0x2ED658,
): PIXI.Container {
  const holder = new PIXI.Container();
  const fb = new PIXI.Graphics();
  fb.beginFill(fallbackFill, 0.96);
  fb.drawRoundedRect(0, 0, width, height, height / 2);
  fb.endFill();
  holder.addChild(fb);

  loadImageTexture(path).then((tex) => {
    if (!tex || holder.destroyed) return;
    const th = Math.max(1, tex.height);
    const tw = Math.max(1, tex.width);
    const s = height / th;
    const cap = Math.min(Math.round(th * 0.46), Math.floor(tw * 0.43));
    const minUnscaledW = cap * 2 + 2;
    const targetUnscaledW = width / s;

    if (targetUnscaledW >= minUnscaledW) {
      const plane = new PIXI.NineSlicePlane(tex, cap, 0, cap, 0);
      plane.width = targetUnscaledW;
      plane.height = th;
      plane.scale.set(s);
      holder.addChildAt(plane, 0);
    } else {
      const plane = new PIXI.NineSlicePlane(tex, cap, 0, cap, 0);
      plane.width = minUnscaledW;
      plane.height = th;
      plane.scale.set(width / minUnscaledW, s);
      holder.addChildAt(plane, 0);
    }
    fb.visible = false;
  });

  return holder;
}

export function createJellyButton(opts: ActionOptions & { onTap: () => void }): PIXI.Container {
  const { width, height } = opts;
  const area = new PIXI.RoundedRectangle(-width / 2, -height / 2, width, height, height / 2);
  const { root, face } = control(opts.label, area, opts.onTap);
  const sh = new PIXI.Graphics();
  sh.beginFill(0x0A2654, 0.24).drawRoundedRect(-width / 2 + 6, -height / 2 + 7, width - 12, height - 3, height / 2).endFill();
  face.addChild(sh);
  face.addChild(actionFace(opts));
  return root;
}

/**
 * Attaches a sweeping diagonal white specular sheen across a glossy CTA button.
 */
export function attachButtonGlossSheen(btn: PIXI.Container, width: number, height: number): PIXI.Graphics {
  const mask = new PIXI.Graphics();
  mask.beginFill(0xFFFFFF, 1);
  mask.drawRoundedRect(-width / 2 + 12, -height / 2 + 8, width - 24, height - 16, (height - 16) / 2);
  mask.endFill();
  btn.addChild(mask);

  const sheen = new PIXI.Graphics();
  sheen.blendMode = PIXI.BLEND_MODES.ADD;
  sheen.beginFill(0xFFFFFF, 0.36);
  const hh = height * 0.6;
  sheen.moveTo(-24, -hh);
  sheen.lineTo(24, -hh);
  sheen.lineTo(-10, hh);
  sheen.lineTo(-58, hh);
  sheen.closePath();
  sheen.endFill();
  sheen.mask = mask;
  sheen.x = -width * 0.72;
  btn.addChild(sheen);
  return sheen;
}

/** Unified Bright Toy Boutique Sky-Blue & Champagne-Gold 3D Header Pill (Modals + Rank Title!) */
export function workshopHeading(title: string, width: number, height: number): PIXI.Container {
  const wrap = new PIXI.Container();
  const sh = new PIXI.Graphics();
  sh.beginFill(0x0A3570, 0.24).drawRoundedRect(-width / 2 + 6, -height / 2 + 7, width - 12, height - 4, height / 2).endFill();
  wrap.addChild(sh);
  wrap.addChild(actionFace({ label: title, variant: 'heading', width, height, fontSize: Math.round(height * 0.42) }));
  return wrap;
}

/**
 * Unified Bright Toy Boutique Modal Panel:
 * Pure Pearl-White Porcelain interior framed by glossy Sky-Blue & Thin Champagne-Gold 3D Bevel!
 */
export function createCreamModalPanel(opts: {
  width: number;
  height: number;
  title?: string;
  onClose?: () => void;
}): PIXI.Container {
  const wrap = new PIXI.Container();

  const shadow = new PIXI.Graphics();
  shadow.beginFill(0x0B2D63, 0.34);
  shadow.drawRoundedRect(-opts.width / 2 + 8, -opts.height / 2 + 16, opts.width - 16, opts.height - 6, 44);
  shadow.endFill();
  wrap.addChild(shadow);

  const panel = createNineSliceBox(
    `${UI}ui_modal_boutique_9slice.png`, opts.width, opts.height,
    78, 78, 0xFAFDFF, 40, 0.72,
  );
  panel.x = -opts.width / 2;
  panel.y = -opts.height / 2;
  wrap.addChild(panel);

  if (opts.title) {
    const heading = workshopHeading(opts.title, Math.min(358, opts.width * 0.66), 86);
    heading.y = -opts.height / 2 + 4;
    wrap.addChild(heading);
  }

  if (opts.onClose) {
    const closeBtn = createModernCloseButton(opts.onClose);
    closeBtn.x = opts.width / 2 - 14;
    closeBtn.y = -opts.height / 2 + 14;
    wrap.addChild(closeBtn);
  }

  return wrap;
}

export function createModernCloseButton(onTap: () => void, size = 64): PIXI.Container {
  const { root, face } = control('close', new PIXI.RoundedRectangle(-40, -40, 80, 80, 30), onTap);
  const sh = new PIXI.Graphics();
  sh.beginFill(0x6D132B, 0.28).drawCircle(0, 5, size * 0.46).endFill();
  face.addChild(sh);
  void loadImageTexture(UI + 'btn_close_coral_3d.png').then(icon => {
    if (!icon || face.destroyed) return;
    const sprite = new PIXI.Sprite(icon);
    sprite.anchor.set(0.5);
    sprite.scale.set(size / icon.width);
    face.addChild(sprite);
  });
  return root;
}

export type BoutiqueCardVariant = 'porcelain' | 'gold' | 'violet' | 'locked';

const CARD_ASSETS: Record<BoutiqueCardVariant, { file: string; fallback: number }> = {
  porcelain: { file: 'ui_card_porcelain_9slice.png', fallback: 0xFAFDFF },
  gold:      { file: 'ui_card_gold_9slice.png',      fallback: 0xFFF4D0 },
  violet:    { file: 'ui_card_violet_9slice.png',    fallback: 0xF4EEFF },
  locked:    { file: 'ui_card_locked_9slice.png',    fallback: 0xE6F2FC },
};

/** 4x Supersampled 9-Slice Bright Toy Boutique Card (centered at 0,0; ZERO procedural flat boxes!). */
export function createBoutiqueCard(
  variant: BoutiqueCardVariant,
  width: number,
  height: number,
): PIXI.Container {
  const wrap = new PIXI.Container();
  const cfg = CARD_ASSETS[variant];
  const box = createNineSliceBox(`${UI}${cfg.file}`, width, height, 48, 48, cfg.fallback, 24, 0.85);
  box.position.set(-width / 2, -height / 2);
  wrap.addChild(box);
  return wrap;
}

export type BoutiquePillVariant = 'coin' | 'flame' | 'gold' | 'sky' | 'jade' | 'white';

const PILL_ASSETS: Record<BoutiquePillVariant, { file: string; fallback: number }> = {
  coin:  { file: 'ui_pill_coin_porcelain.png', fallback: 0xFAFDFF },
  flame: { file: 'ui_pill_flame_amber.png',    fallback: 0xFF6B35 },
  gold:  { file: 'ui_btn_play_gold.png',       fallback: 0xFF9F1C },
  sky:   { file: 'ui_pill_row_blue.png',       fallback: 0x268CFF },
  jade:  { file: 'ui_pill_row_lime.png',       fallback: 0x2ED658 },
  white: { file: 'ui_pill_row_white.png',      fallback: 0xF8FCFF },
};

/** 4x Supersampled 3-Slice Glossy Boutique Pill (centered at 0,0; ZERO procedural drawRoundedRect pills!). */
export function createBoutiquePill(
  variant: BoutiquePillVariant,
  width: number,
  height: number,
): PIXI.Container {
  const wrap = new PIXI.Container();
  const cfg = PILL_ASSETS[variant];
  const pill = createPillSliceBox(`${UI}${cfg.file}`, width, height, cfg.fallback);
  pill.position.set(-width / 2, -height / 2);
  wrap.addChild(pill);
  return wrap;
}

/** Sculpted Champagne-Gold & Sapphire Inset Gauge Shell (centered at 0,0). */
export function createBoutiqueGaugeShell(width: number, height: number): PIXI.Container {
  const wrap = new PIXI.Container();
  const shell = createPillSliceBox(`${UI}ui_bar_fever_shell_9slice.png`, width, height, 0x163A6B);
  shell.position.set(-width / 2, -height / 2);
  wrap.addChild(shell);
  return wrap;
}

/** Glossy 3D Emerald Checkmark Seal Stamp (replaces gray '已领取' text clutter!). */
export function createClaimedStamp(size = 54): PIXI.Container {
  const wrap = new PIXI.Container();
  addImageSprite(wrap, `${UI}ui_stamp_claimed_3d.png`, (sp) => {
    sp.anchor.set(0.5);
    sp.width = size;
    sp.height = size;
  });
  return wrap;
}

/** Delicate Porcelain Hairline Divider with center diamond accent ("裸排即高级" — zero box clutter!). */
export function createDividerLine(width: number, color = 0xBFDDF7, alpha = 0.72): PIXI.Graphics {
  const g = new PIXI.Graphics();
  const half = width / 2;
  g.lineStyle(1.8, color, alpha);
  g.moveTo(-half, 0);
  g.lineTo(-10, 0);
  g.moveTo(10, 0);
  g.lineTo(half, 0);
  g.lineStyle(0);
  g.beginFill(color, Math.min(1, alpha + 0.18));
  g.drawPolygon([0, -4.5, 4.5, 0, 0, 4.5, -4.5, 0]);
  g.endFill();
  return g;
}

export interface RewardIconItem {
  kind: 'coin' | PropType | 'allProps';
  count: number;
}

/**
 * Icon-First Reward Cluster (integrated-panel-design-standard.md Principle 2):
 * Renders real 3D coin / prop / chest icons + bold `×N` badge — ZERO prose reward strings!
 */
export function createRewardIconCluster(
  items: readonly RewardIconItem[],
  opts: { iconSize?: number; gap?: number; fontSize?: number; darkBg?: boolean } = {},
): PIXI.Container {
  const wrap = new PIXI.Container();
  if (items.length === 0) return wrap;
  const iconSize = opts.iconSize ?? (items.length === 1 ? 58 : 48);
  const gap = opts.gap ?? (items.length === 1 ? 0 : 20);
  const fontSize = opts.fontSize ?? (items.length === 1 ? 22 : 18);
  const slotW = iconSize + (items.length === 1 ? 10 : 12);
  const totalW = items.length * slotW + (items.length - 1) * gap;
  const startX = -totalW / 2 + slotW / 2;

  items.forEach((item, idx) => {
    const slot = new PIXI.Container();
    slot.x = startX + idx * (slotW + gap);
    wrap.addChild(slot);

    const iconHolder = new PIXI.Container();
    iconHolder.y = -4;
    slot.addChild(iconHolder);

    if (item.kind === 'coin') {
      addImageSprite(iconHolder, `${UI}icon_gacha_coin_3d.png`, (sp) => {
        sp.anchor.set(0.5);
        sp.width = iconSize;
        sp.height = iconSize;
      });
    } else if (item.kind === 'allProps') {
      addImageSprite(iconHolder, `${UI}boutique_chest_closed.png`, (sp) => {
        sp.anchor.set(0.5);
        sp.width = iconSize * 1.12;
        sp.height = iconSize * 1.12;
      });
    } else {
      const tex = getPropIconTexture(item.kind);
      if (tex) {
        const sp = new PIXI.Sprite(tex);
        sp.anchor.set(0.5);
        const s = iconSize / Math.max(1, Math.max(tex.width, tex.height));
        sp.scale.set(s);
        iconHolder.addChild(sp);
      }
    }

    const numLabel = item.kind === 'coin' ? `+${item.count}` : `×${item.count}`;
    const num = new PIXI.Text(
      numLabel,
      opts.darkBg
        ? createCandyTextStyle({
            fontSize,
            fill: ['#FFFFFF', '#FFE87A'],
            stroke: 0x0C3482,
            strokeThickness: 3.5,
            shadowDistance: 1.5,
          })
        : new PIXI.TextStyle({
            fontFamily: getHeavyFont(),
            fontSize,
            fontWeight: 'bold',
            fill: item.kind === 'coin' ? 0xB86204 : 0x1A3D6B,
            stroke: 0xFFFFFF,
            strokeThickness: 3.5,
            lineJoin: 'round',
          }),
    );
    num.anchor.set(0.5, 0.5);
    num.position.set(0, iconSize * 0.50 + 6);
    slot.addChild(num);
  });

  return wrap;
}

export interface MilestoneTrackNode {
  threshold: number;
  label: string;
  rewards: readonly RewardIconItem[];
  claimed: boolean;
  claimable: boolean;
  onClaim?: () => void;
}

export interface MilestoneTrackFloatTarget {
  node: PIXI.DisplayObject;
  baseY: number;
  phase: number;
}

/**
 * Royal Match / Monopoly GO Unified Horizontal Milestone Progress Track (v2.3.0):
 *  - ZERO white rectangular card grids!
 *  - Renders a continuous sculpted champagne-gold gauge rail with jewel checkpoint medallions,
 *    icon-first 3D rewards floating cleanly above each node, backlit sunlit gold spotlight halos
 *    on claimable nodes (tappable directly), and 3D emerald checkmark stamps on claimed nodes.
 */
export function createMilestoneTrack(opts: {
  width: number;
  currentValue: number;
  nodes: readonly MilestoneTrackNode[];
  floatNodes?: MilestoneTrackFloatTarget[];
  iconSizeSingle?: number;
  iconSizeMulti?: number;
  iconGap?: number;
}): PIXI.Container {
  const root = new PIXI.Container();
  const { width, currentValue, nodes } = opts;
  const count = nodes.length;
  if (count === 0) return root;

  const railH = 20;
  const edgePad = count >= 4 ? 66 : 84;
  const spanW = Math.max(80, width - edgePad * 2);
  const nodeXs = nodes.map((_, i) => (
    count === 1 ? 0 : -spanW / 2 + (spanW * i) / (count - 1)
  ));

  // Continuous rail extends slightly past outer nodes so end caps look sculpted & generous
  const railLeft = -width / 2 + 12;
  const railRight = width / 2 - 12;
  const railW = railRight - railLeft;

  const shell = createBoutiqueGaugeShell(railW, railH);
  root.addChild(shell);

  // Piecewise-linear progress mapping so fill aligns cleanly with milestone checkpoints
  let fillEndX = railLeft + 4;
  if (currentValue > 0) {
    const firstT = Math.max(1, nodes[0].threshold);
    if (currentValue <= firstT) {
      const frac = Math.min(1, currentValue / firstT);
      fillEndX = railLeft + 6 + (nodeXs[0] - (railLeft + 6)) * frac;
    } else if (currentValue >= nodes[count - 1].threshold) {
      fillEndX = railRight - 6;
    } else {
      for (let i = 0; i < count - 1; i++) {
        const t0 = nodes[i].threshold;
        const t1 = nodes[i + 1].threshold;
        if (currentValue >= t0 && currentValue <= t1) {
          const frac = (currentValue - t0) / Math.max(1, t1 - t0);
          fillEndX = nodeXs[i] + (nodeXs[i + 1] - nodeXs[i]) * frac;
          break;
        }
      }
    }
  }

  const fillStartX = railLeft + 6;
  const fillW = Math.max(0, Math.round(fillEndX - fillStartX));
  if (fillW > 5) {
    const fillH = railH - 8;
    const fill = new PIXI.Graphics();
    fill.beginFill(0xFFA61A, 1);
    fill.drawRoundedRect(fillStartX, -fillH / 2, fillW, fillH, fillH / 2);
    fill.endFill();
    // Upper champagne-gold specular ribbon
    fill.beginFill(0xFFF3B0, 0.72);
    fill.drawRoundedRect(fillStartX + 3, -fillH / 2 + 1.5, Math.max(0, fillW - 6), fillH * 0.42, fillH / 4);
    fill.endFill();
    root.addChild(fill);
  }

  const iconSingle = opts.iconSizeSingle ?? (count >= 4 ? 50 : 56);
  const iconMulti = opts.iconSizeMulti ?? (count >= 4 ? 40 : 46);
  const iconGap = opts.iconGap ?? (count >= 4 ? 4 : 8);
  const hitHalfW = Math.floor(width / count / 2);

  nodes.forEach((n, idx) => {
    const nx = nodeXs[idx];
    const col = new PIXI.Container();
    col.x = nx;
    root.addChild(col);

    // 1. Backlit Sunlit Spotlight Aura for Claimable Nodes (circle for 1 icon, soft ellipse for 2+ icons — NEVER slices icons!)
    if (n.claimable && !n.claimed) {
      const multi = n.rewards.length > 1;
      const aura = new PIXI.Container();
      aura.y = -62;
      addImageSprite(aura, 'subpkg_assets/images/vfx/vfx_soft_glow.png', (sp) => {
        sp.anchor.set(0.5);
        sp.width = multi ? 178 : 148;
        sp.height = 148;
        sp.tint = 0xFFD23F;
        sp.alpha = 0.68;
      });
      const disc = new PIXI.Graphics();
      disc.lineStyle(2.2, 0xF3B12B, 0.80);
      disc.beginFill(0xFFF6CC, 0.72);
      if (multi) {
        disc.drawEllipse(0, 2, 68, 46);
      } else {
        disc.drawCircle(0, 0, 44);
      }
      disc.endFill();
      aura.addChild(disc);
      col.addChild(aura);
    }

    // 2. Real 3D Icon Reward Cluster floating cleanly above the rail
    const clusterWrap = new PIXI.Container();
    clusterWrap.y = -64;
    const cluster = createRewardIconCluster(n.rewards, {
      iconSize: n.rewards.length === 1 ? iconSingle : iconMulti,
      gap: iconGap,
      fontSize: n.rewards.length === 1 ? 19 : 17,
    });
    if (n.claimed) cluster.alpha = 0.44;
    clusterWrap.addChild(cluster);
    col.addChild(clusterWrap);

    if (n.claimable && !n.claimed && opts.floatNodes) {
      opts.floatNodes.push({ node: clusterWrap, baseY: -64, phase: idx * 0.9 });
    }

    // 3. 3D Emerald Checkmark Stamp on claimed nodes
    if (n.claimed) {
      const stamp = createClaimedStamp(44);
      stamp.position.set(0, -64);
      col.addChild(stamp);
    }

    // 4. Sculpted Circular Jewel Medallion directly ON the rail (y = 0)
    const jewel = new PIXI.Graphics();
    if (n.claimed) {
      jewel.beginFill(0x168A3E, 0.25).drawCircle(0, 2, 15).endFill();
      jewel.lineStyle(2.8, 0xFFFFFF, 1);
      jewel.beginFill(0x28CA5B, 1).drawCircle(0, 0, 12.5).endFill();
      jewel.lineStyle(0);
      jewel.beginFill(0xB9FACB, 0.72).drawEllipse(-3, -4, 4.5, 2.5).endFill();
    } else if (n.claimable) {
      jewel.beginFill(0xFFB72B, 0.34).drawCircle(0, 0, 19).endFill();
      jewel.lineStyle(2.8, 0xFFFFFF, 1);
      jewel.beginFill(0xFF9F1C, 1).drawCircle(0, 0, 13.5).endFill();
      jewel.lineStyle(0);
      jewel.beginFill(0xFFF8C6, 0.85).drawEllipse(-3.5, -4.5, 5, 2.8).endFill();
    } else {
      jewel.lineStyle(2.4, 0x9BC0E6, 1);
      jewel.beginFill(0xEFF7FF, 1).drawCircle(0, 0, 11.5).endFill();
      jewel.lineStyle(0);
      jewel.beginFill(0xFFFFFF, 0.9).drawCircle(-3, -3.5, 3).endFill();
    }
    col.addChild(jewel);

    // 5. Crisp Bare Checkpoint Label below rail
    const lbl = new PIXI.Text(n.label, new PIXI.TextStyle({
      fontFamily: getHeavyFont(),
      fontSize: 19,
      fontWeight: 'bold',
      fill: n.claimed ? 0x168A3E : n.claimable ? 0xC46204 : 0x4A709A,
    }));
    lbl.anchor.set(0.5);
    lbl.y = 30;
    col.addChild(lbl);

    // Direct tap-to-claim on claimable nodes!
    if (n.claimable && !n.claimed && n.onClaim) {
      col.eventMode = 'static';
      col.cursor = 'pointer';
      col.hitArea = new PIXI.Rectangle(-hitHalfW, -116, hitHalfW * 2, 164);
      col.on('pointertap', () => n.onClaim?.());
    }
  });

  return root;
}

/**
 * Bespoke Sunlit Royal-Blue & Champagne-Gold Hero Stage Banner (native 600x256 ratio, centered at 0,0).
 */
export function createStageBanner(width: number, height?: number): PIXI.Container {
  const wrap = new PIXI.Container();
  const h = height ?? Math.round((width * 256) / 600);
  addImageSprite(wrap, `${UI}ui_banner_collection_stage.png`, (sp) => {
    sp.anchor.set(0.5);
    sp.width = width;
    sp.height = h;
  });
  return wrap;
}

/** Crisp Pearl-White 9-Slice Floating Card inside Boutique Modals (ZERO drawn boxes!). */
export function createModernFloatingCard(width: number, height: number): PIXI.Container {
  return createBoutiqueCard('porcelain', width, height);
}

/**
 * Pre-rendered Commercial Sunburst Celebration Backdrop (Victory / Chest)
 * & Serene Twilight Spotlight Backdrop (Fail) — 100% opaque, tall-safe aspect-cover!
 */
export function createTheaterBackdrop(
  W: number,
  H: number,
  mood: 'victory' | 'fail' | 'chest' = 'victory',
): { root: PIXI.Container; spotLeft: PIXI.Graphics; spotRight: PIXI.Graphics } {
  const root = new PIXI.Container();
  const isFail = mood === 'fail';
  const fallback = isFail ? 0x152866 : 0x1047C4;
  const imgPath = UI + (isFail ? 'fail_stage_bg.jpg' : 'victory_stage_bg.jpg');

  const bg = createBgSprite(imgPath, W, H, fallback, 1);
  bg.eventMode = 'static';
  bg.hitArea = new PIXI.Rectangle(0, 0, W, H);
  bg.on('pointerdown', (e) => e.stopPropagation());
  root.addChild(bg);

  // Subtle animated soft halo layers kept gentle so the painted sunburst rays stay razor-crisp
  const makeSpot = (x: number, y: number, size: number, tint: number, alpha: number) => {
    const node = new PIXI.Graphics();
    node.position.set(x, y);
    addImageSprite(node, 'subpkg_assets/images/vfx/vfx_soft_glow.png', sp => {
      sp.anchor.set(0.5);
      sp.blendMode = PIXI.BLEND_MODES.ADD;
      sp.width = size;
      sp.height = size;
      sp.tint = tint;
      sp.alpha = alpha;
    });
    return node;
  };
  const spotLeft = makeSpot(
    W * 0.50, H * 0.35, W * 0.96,
    isFail ? 0x62A8FF : 0xFFF2B0,
    isFail ? 0.16 : 0.24,
  );
  const spotRight = makeSpot(
    W * 0.50, H * 0.35, W * 0.72,
    isFail ? 0x3D7AE0 : 0xFFFFFF,
    isFail ? 0.10 : 0.16,
  );
  root.addChild(spotLeft, spotRight);

  return { root, spotLeft, spotRight };
}
