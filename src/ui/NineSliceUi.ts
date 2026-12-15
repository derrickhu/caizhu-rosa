import * as PIXI from 'pixi.js';
import { loadImageTexture } from '@/utils/imageTexture';
import { createCandyTextStyle, getHeavyFont } from '@/utils/fontLoader';
import { AudioManager } from '@/core/AudioManager';
import { TweenManager, Ease } from '@/core/TweenManager';

export type JellyButtonVariant = 'green' | 'blue' | 'gold' | 'coral';

const BTN_PATHS: Record<JellyButtonVariant, string> = {
  green: 'subpkg_assets/images/ui/btn_green_9slice.png',
  blue: 'subpkg_assets/images/ui/btn_blue_9slice.png',
  gold: 'subpkg_assets/images/ui/btn_gold_9slice.png',
  coral: 'subpkg_assets/images/ui/btn_coral_9slice.png',
};

const BTN_STROKE: Record<JellyButtonVariant, number> = {
  green: 0x0D5417,
  blue: 0x0A3E7C,
  gold: 0x7A3D04,
  coral: 0x7A1616,
};

const BTN_FALLBACK: Record<JellyButtonVariant, number> = {
  green: 0x22C55E,
  blue: 0x1D8CF8,
  gold: 0xF59E0B,
  coral: 0xEF4444,
};

/**
 * Renders a 2D 9-Slice tactile container with automatic anti-pinch scaling so corners never invert or distort.
 */
export function createNineSliceBox(
  path: string,
  width: number,
  height: number,
  sliceX: number,
  sliceY: number,
  fallbackFill = 0xFDF6E6,
  fallbackRadius = 28,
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
    // Uniform scale down if target box is smaller than 2.15× native corner slices (anti-pinch!)
    const scale = Math.min(1, width / Math.max(1, sx * 2.15), height / Math.max(1, sy * 2.15));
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
 * Renders a true horizontal 3-Slice Stadium Pill (buttons, ribbons, thin counters) by scaling
 * uniformly to target height and stretching ONLY the flat center strip — 100% plump circular caps!
 */
export function createPillSliceBox(
  path: string,
  width: number,
  height: number,
  fallbackFill = 0x22C55E,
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
    // Rounded-rect honey-cream beveled cap width in native texture pixels (exact match for 1:1 Pixar buttons!)
    const cap = Math.min(Math.round(th * 0.44), Math.floor(tw * 0.42));
    const minUnscaledW = cap * 2 + 2;
    const targetUnscaledW = width / s;

    if (targetUnscaledW >= minUnscaledW) {
      const plane = new PIXI.NineSlicePlane(tex, cap, 0, cap, 0);
      plane.width = targetUnscaledW;
      plane.height = th;
      plane.scale.set(s);
      holder.addChildAt(plane, 0);
    } else {
      // Ultra-compact pill (e.g. "复制"): gently compress horizontal scale slightly while keeping plump caps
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

/**
 * Creates an overseas Tier-0 glossy 3D stadium-pill CTA button backed by our Blender 5.2 9-Slice art.
 */
export function createJellyButton(opts: {
  label: string;
  subLabel?: string;
  variant: JellyButtonVariant;
  width: number;
  height: number;
  fontSize?: number;
  badgeText?: string;
  badgeFill?: number;
  onTap: () => void;
}): PIXI.Container {
  const { label, subLabel, variant, width, height, onTap } = opts;
  const btn = new PIXI.Container();
  btn.eventMode = 'static';
  btn.cursor = 'pointer';
  btn.hitArea = new PIXI.RoundedRectangle(-width / 2, -height / 2, width, height, height / 2);

  const bg = createPillSliceBox(BTN_PATHS[variant], width, height, BTN_FALLBACK[variant]);
  bg.x = -width / 2;
  bg.y = -height / 2;
  btn.addChild(bg);

  const fSize = opts.fontSize ?? Math.round(height * 0.39);
  const title = new PIXI.Text(label, createCandyTextStyle({
    fontSize: fSize,
    fill: variant === 'green' ? ['#FFFDF2', '#FEF08A'] : ['#FFFFFF', '#FFF8E6'],
    stroke: BTN_STROKE[variant],
    strokeThickness: Math.max(5, Math.round(fSize * 0.16)),
    shadowDistance: 2.5,
  }));
  title.anchor.set(0.5, 0.5);
  title.y = subLabel ? -Math.round(height * 0.13) : -2;
  btn.addChild(title);

  if (subLabel) {
    const sub = new PIXI.Text(subLabel, createCandyTextStyle({
      fontSize: Math.max(15, Math.round(height * 0.16)),
      fill: 0xFFFBEB,
      stroke: BTN_STROKE[variant],
      strokeThickness: 3.5,
      shadowDistance: 1,
    }));
    sub.anchor.set(0.5, 0.5);
    sub.y = Math.round(height * 0.22);
    btn.addChild(sub);
  }

  if (opts.badgeText) {
    const bw = Math.max(66, opts.badgeText.length * 16 + 22);
    const bh = 28;
    const badge = new PIXI.Container();
    badge.x = width / 2 - bw * 0.48 - 10;
    badge.y = -height / 2 + 4;
    const g = new PIXI.Graphics();
    g.lineStyle(2.5, 0xFFF7E4, 0.98);
    g.beginFill(opts.badgeFill ?? 0x16A34A, 1);
    g.drawRoundedRect(-bw / 2, -bh / 2, bw, bh, bh / 2);
    g.endFill();
    badge.addChild(g);

    const bt = new PIXI.Text(opts.badgeText, new PIXI.TextStyle({
      fontFamily: getHeavyFont(),
      fontSize: 15,
      fontWeight: 'bold',
      fill: 0xFFFFFF,
    }));
    bt.anchor.set(0.5, 0.5);
    badge.addChild(bt);
    btn.addChild(badge);
  }

  btn.on('pointerdown', () => {
    AudioManager.play('button');
    TweenManager.to({
      target: btn.scale,
      props: { x: 0.94, y: 0.94 },
      duration: 0.07,
      ease: Ease.easeOutQuad,
    });
  });
  const resetScale = () => {
    TweenManager.to({
      target: btn.scale,
      props: { x: 1, y: 1 },
      duration: 0.16,
      ease: Ease.easeOutBack,
    });
  };
  btn.on('pointerup', () => {
    resetScale();
    onTap();
  });
  btn.on('pointerupoutside', resetScale);
  btn.on('pointercancel', resetScale);

  return btn;
}

/**
 * Frameless sculpted 3D side widget icon + compact dark-navy rounded label pill (Fish of Fortune / Dir 2 style).
 */
export function createSculptedWidget(opts: {
  iconTexture: PIXI.Texture | null;
  iconPath?: string;
  label: string;
  iconSize?: number;
  badgeText?: string;
  onTap: () => void;
}): PIXI.Container {
  const iconSize = opts.iconSize ?? 92;
  const wrap = new PIXI.Container();
  wrap.eventMode = 'static';
  wrap.cursor = 'pointer';
  wrap.hitArea = new PIXI.RoundedRectangle(-iconSize * 0.62, -iconSize * 0.60, iconSize * 1.24, iconSize * 1.45, 22);

  // Subtle soft drop shadow under the sculpted 3D icon
  const sh = new PIXI.Graphics();
  sh.beginFill(0x142A36, 0.24);
  sh.drawEllipse(0, iconSize * 0.42, iconSize * 0.38, iconSize * 0.13);
  sh.endFill();
  wrap.addChild(sh);

  const iconHolder = new PIXI.Container();
  wrap.addChild(iconHolder);

  const attachSprite = (tex: PIXI.Texture) => {
    const sp = new PIXI.Sprite(tex);
    sp.anchor.set(0.5, 0.5);
    const scale = iconSize / Math.max(1, Math.max(tex.width, tex.height));
    sp.width = tex.width * scale;
    sp.height = tex.height * scale;
    iconHolder.addChild(sp);
  };

  if (opts.iconTexture) {
    attachSprite(opts.iconTexture);
  } else if (opts.iconPath) {
    loadImageTexture(opts.iconPath).then((t) => {
      if (t && !iconHolder.destroyed) attachSprite(t);
    });
  }

  // Clean deep-navy capsule label directly underneath the cream-rimmed 3D icon (1:1 match to Dir 2 prototype!)
  const pillW = Math.max(76, opts.label.length * 24 + 26);
  const pillH = 30;
  const pillY = iconSize * 0.52;
  const pill = new PIXI.Graphics();
  pill.beginFill(0x162D42, 0.94);
  pill.drawRoundedRect(-pillW / 2, pillY - pillH / 2, pillW, pillH, pillH / 2);
  pill.endFill();
  wrap.addChild(pill);

  const txt = new PIXI.Text(opts.label, new PIXI.TextStyle({
    fontFamily: getHeavyFont(),
    fontSize: 19,
    fontWeight: 'bold',
    fill: 0xFFFDF7,
  }));
  txt.anchor.set(0.5, 0.5);
  txt.y = pillY;
  wrap.addChild(txt);

  if (opts.badgeText) {
    const bw = Math.max(58, opts.badgeText.length * 14 + 18);
    const badge = new PIXI.Container();
    badge.x = iconSize * 0.36;
    badge.y = -iconSize * 0.38;
    const bg = new PIXI.Graphics();
    bg.lineStyle(2, 0xFEF08A, 0.96);
    bg.beginFill(0xEF4444, 0.98);
    bg.drawRoundedRect(-bw / 2, -12, bw, 24, 12);
    bg.endFill();
    badge.addChild(bg);
    const bt = new PIXI.Text(opts.badgeText, new PIXI.TextStyle({
      fontFamily: getHeavyFont(),
      fontSize: 13,
      fontWeight: 'bold',
      fill: 0xFFFFFF,
    }));
    bt.anchor.set(0.5, 0.5);
    badge.addChild(bt);
    wrap.addChild(badge);
  }

  wrap.on('pointerdown', () => {
    AudioManager.play('button');
    TweenManager.to({ target: wrap.scale, props: { x: 0.91, y: 0.91 }, duration: 0.07, ease: Ease.easeOutQuad });
  });
  const reset = () => {
    TweenManager.to({ target: wrap.scale, props: { x: 1, y: 1 }, duration: 0.16, ease: Ease.easeOutBack });
  };
  wrap.on('pointerup', () => {
    reset();
    opts.onTap();
  });
  wrap.on('pointerupoutside', reset);
  wrap.on('pointercancel', reset);

  return wrap;
}

/**
 * Unified Warm-Wood + Cream Ceramic 9-Slice Modal Panel with top header ribbon.
 */
export function createCreamModalPanel(opts: {
  width: number;
  height: number;
  title?: string;
  ribbonVariant?: 'teal' | 'gold';
}): PIXI.Container {
  const wrap = new PIXI.Container();
  const panel = createNineSliceBox(
    'subpkg_assets/images/ui/panel_cream_9slice.png',
    opts.width,
    opts.height,
    84,
    84,
    0xFDF7EA,
    36,
  );
  panel.x = -opts.width / 2;
  panel.y = -opts.height / 2;
  wrap.addChild(panel);

  if (opts.title) {
    const rw = Math.min(opts.width * 0.72, 360);
    const rh = 72;
    const ribPath = opts.ribbonVariant === 'gold'
      ? 'subpkg_assets/images/ui/ribbon_gold_9slice.png'
      : 'subpkg_assets/images/ui/ribbon_teal_9slice.png';
    const rib = createPillSliceBox(ribPath, rw, rh, opts.ribbonVariant === 'gold' ? 0xF59E0B : 0x168A90);
    rib.x = -rw / 2;
    rib.y = -opts.height / 2 - rh * 0.44;
    wrap.addChild(rib);

    const t = new PIXI.Text(opts.title, createCandyTextStyle({
      fontSize: 32,
      stroke: opts.ribbonVariant === 'gold' ? 0x783C04 : 0x0C4A56,
      strokeThickness: 6,
      shadowDistance: 2,
    }));
    t.anchor.set(0.5, 0.5);
    t.y = -opts.height / 2 - rh * 0.44 + rh * 0.48;
    wrap.addChild(t);
  }

  return wrap;
}

/**
 * Modern 2026 Glossy Toy-Plastic 3D Floating Card (Parking Jam Flow style — zero cheap drawn borders!).
 * Backed by baked 9-slice snow-white / periwinkle 3D tile `ui_card_floating_clean.png`.
 */
export function createModernFloatingCard(width: number, height: number): PIXI.Container {
  const wrap = new PIXI.Container();
  const shadow = new PIXI.Graphics();
  shadow.beginFill(0x0A1530, 0.30);
  shadow.drawRoundedRect(-width / 2 + 4, -height / 2 + 12, width - 8, height - 4, 34);
  shadow.endFill();
  wrap.addChild(shadow);

  const panel = createNineSliceBox(
    'subpkg_assets/images/ui/ui_card_floating_clean.png',
    width,
    height,
    72,
    72,
    0xF6F9FF,
    34,
  );
  panel.x = -width / 2;
  panel.y = -height / 2;
  wrap.addChild(panel);
  return wrap;
}

/**
 * Modern 2026 Glossy Toy-Plastic CTA Button (white-rimmed lime `Play`, crisp snow-white, or sky-blue).
 */
export function createModernPlayButton(opts: {
  label: string;
  subLabel?: string;
  variant: 'play_lime' | 'white' | 'blue' | 'gold';
  width: number;
  height: number;
  fontSize?: number;
  onTap: () => void;
}): PIXI.Container {
  const { label, subLabel, variant, width, height, onTap } = opts;
  const btn = new PIXI.Container();
  btn.eventMode = 'static';
  btn.cursor = 'pointer';
  btn.hitArea = new PIXI.RoundedRectangle(-width / 2, -height / 2, width, height, height / 2);

  const shadow = new PIXI.Graphics();
  shadow.beginFill(0x0B1A3B, 0.28);
  shadow.drawRoundedRect(-width / 2 + 4, -height / 2 + 8, width - 8, height - 4, height / 2);
  shadow.endFill();
  btn.addChild(shadow);

  const pathMap: Record<typeof variant, { path: string; fallback: number; textFill: string | number | string[]; stroke: number; strokeThick: number }> = {
    play_lime: {
      path: 'subpkg_assets/images/ui/ui_btn_play_lime.png',
      fallback: 0x45D91A,
      textFill: '#FFFFFF',
      stroke: 0x165E09,
      strokeThick: 6,
    },
    white: {
      path: 'subpkg_assets/images/ui/ui_pill_row_white.png',
      fallback: 0xF3F7FF,
      textFill: 0x28416E,
      stroke: 0xFFFFFF,
      strokeThick: 0,
    },
    blue: {
      path: 'subpkg_assets/images/ui/ui_btn_play_blue.png',
      fallback: 0x2F8AF5,
      textFill: '#FFFFFF',
      stroke: 0x0C3A73,
      strokeThick: 5,
    },
    gold: {
      path: 'subpkg_assets/images/ui/ui_btn_play_gold.png',
      fallback: 0xF59E0B,
      textFill: '#FFFFFF',
      stroke: 0x7A3904,
      strokeThick: 5,
    },
  };
  const cfg = pathMap[variant];
  const bg = createPillSliceBox(cfg.path, width, height, cfg.fallback);
  bg.x = -width / 2;
  bg.y = -height / 2;
  btn.addChild(bg);

  const fSize = opts.fontSize ?? Math.round(height * 0.36);
  const titleStyle = cfg.strokeThick > 0
    ? createCandyTextStyle({
      fontSize: fSize,
      fill: cfg.textFill,
      stroke: cfg.stroke,
      strokeThickness: cfg.strokeThick,
      shadowColor: cfg.stroke,
      shadowDistance: 2,
    })
    : new PIXI.TextStyle({
      fontFamily: getHeavyFont(),
      fontSize: fSize,
      fontWeight: 'bold',
      fill: cfg.textFill,
    });
  const title = new PIXI.Text(label, titleStyle);
  title.anchor.set(0.5, 0.5);
  title.y = subLabel ? -Math.round(height * 0.15) : -2;
  btn.addChild(title);

  if (subLabel) {
    const sub = new PIXI.Text(subLabel, cfg.strokeThick > 0
      ? createCandyTextStyle({
        fontSize: Math.max(15, Math.round(height * 0.165)),
        fill: 0xF0FFF0,
        stroke: cfg.stroke,
        strokeThickness: 3.5,
        shadowDistance: 1,
      })
      : new PIXI.TextStyle({
        fontFamily: getHeavyFont(),
        fontSize: Math.max(15, Math.round(height * 0.165)),
        fontWeight: 'bold',
        fill: 0x4E6894,
      }));
    sub.anchor.set(0.5, 0.5);
    sub.y = Math.round(height * 0.185);
    btn.addChild(sub);
  }

  btn.on('pointerdown', () => {
    AudioManager.play('button');
    TweenManager.to({ target: btn.scale, props: { x: 0.94, y: 0.94 }, duration: 0.07, ease: Ease.easeOutQuad });
  });
  const reset = () => {
    TweenManager.to({ target: btn.scale, props: { x: 1, y: 1 }, duration: 0.16, ease: Ease.easeOutBack });
  };
  btn.on('pointerup', () => {
    reset();
    onTap();
  });
  btn.on('pointerupoutside', reset);
  btn.on('pointercancel', reset);

  return btn;
}
