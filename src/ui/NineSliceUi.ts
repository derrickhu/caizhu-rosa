import * as PIXI from 'pixi.js';
import { addImageSprite, loadImageTexture } from '@/utils/imageTexture';
import { createCandyTextStyle, getHeavyFont } from '@/utils/fontLoader';
import { AudioManager } from '@/core/AudioManager';
import { TweenManager, Ease } from '@/core/TweenManager';

export type JellyButtonVariant = 'green' | 'blue' | 'gold' | 'coral' | 'cyan' | 'white';

const UI = 'subpkg_assets/images/ui/';

// Unified 2026 Glossy Toy-Plastic 3D Button Kit (4x supersampled vector-smooth silhouettes!)
const BTN_PATHS: Record<JellyButtonVariant, string> = {
  green: `${UI}ui_btn_play_lime.png`,
  blue: `${UI}ui_btn_play_blue.png`,
  gold: `${UI}ui_btn_play_gold.png`,
  coral: `${UI}ui_btn_play_coral.png`,
  cyan: `${UI}ui_btn_play_cyan.png`,
  white: `${UI}ui_pill_row_white.png`,
};

const BTN_STROKE: Record<JellyButtonVariant, number> = {
  green: 0x155E09,
  blue: 0x0C3A7A,
  gold: 0x7A3904,
  coral: 0x88132B,
  cyan: 0x0A5A6A,
  white: 0xFFFFFF,
};

const BTN_FALLBACK: Record<JellyButtonVariant, number> = {
  green: 0x45D91A,
  blue: 0x2F8AF5,
  gold: 0xF59E0B,
  coral: 0xF43F5E,
  cyan: 0x06C7D4,
  white: 0xF3F7FF,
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
  fallbackFill = 0xF5F9FF,
  fallbackRadius = 32,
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
 * Renders a true horizontal 3-Slice Stadium Pill by scaling uniformly to target height
 * and stretching ONLY the flat center strip — 100% plump circular caps!
 */
export function createPillSliceBox(
  path: string,
  width: number,
  height: number,
  fallbackFill = 0x45D91A,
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

/**
 * Creates a unified 2026 Tier-0 glossy white-rimmed 3D stadium-pill CTA button.
 * Supports optional sweeping diagonal gloss sheen & angled 3D video-reward ticket badge!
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
  adTicket?: boolean;
  onTap: () => void;
}): PIXI.Container {
  const { label, subLabel, variant, width, height, onTap } = opts;
  const btn = new PIXI.Container();
  btn.eventMode = 'static';
  btn.cursor = 'pointer';
  btn.hitArea = new PIXI.RoundedRectangle(-width / 2, -height / 2, width, height, height / 2);

  // Subtle soft elevation cast shadow
  const shadow = new PIXI.Graphics();
  shadow.beginFill(0x0B1636, 0.26);
  shadow.drawRoundedRect(-width / 2 + 4, -height / 2 + 7, width - 8, height - 3, height / 2);
  shadow.endFill();
  btn.addChild(shadow);

  const bg = createPillSliceBox(BTN_PATHS[variant], width, height, BTN_FALLBACK[variant]);
  bg.x = -width / 2;
  bg.y = -height / 2;
  btn.addChild(bg);

  const fSize = opts.fontSize ?? Math.round(height * 0.37);
  const isWhite = variant === 'white';
  const titleStyle = isWhite
    ? new PIXI.TextStyle({
      fontFamily: getHeavyFont(),
      fontSize: fSize,
      fontWeight: 'bold',
      fill: 0x243F6E,
    })
    : createCandyTextStyle({
      fontSize: fSize,
      fill: '#FFFFFF',
      stroke: BTN_STROKE[variant],
      strokeThickness: Math.max(4.5, Math.round(fSize * 0.16)),
      shadowColor: BTN_STROKE[variant],
      shadowDistance: 2,
    });
  const title = new PIXI.Text(label, titleStyle);
  title.anchor.set(0.5, 0.5);
  title.y = subLabel ? -Math.round(height * 0.15) : -2;
  btn.addChild(title);

  if (subLabel) {
    const sub = new PIXI.Text(subLabel, isWhite
      ? new PIXI.TextStyle({
        fontFamily: getHeavyFont(),
        fontSize: Math.max(14, Math.round(height * 0.16)),
        fontWeight: 'bold',
        fill: 0x526E9C,
      })
      : createCandyTextStyle({
        fontSize: Math.max(14, Math.round(height * 0.16)),
        fill: 0xF2FFF2,
        stroke: BTN_STROKE[variant],
        strokeThickness: 3.5,
        shadowDistance: 1,
      }));
    sub.anchor.set(0.5, 0.5);
    sub.y = Math.round(height * 0.185);
    btn.addChild(sub);
  }

  // Cute angled 3D video-reward ticket badge perched on top-right corner (1:1 Ref Video Claim x2!)
  if (opts.adTicket) {
    const holder = new PIXI.Container();
    holder.x = width / 2 - 14;
    holder.y = -height / 2 + 4;
    btn.addChild(holder);
    addImageSprite(holder, `${UI}icon_ad_ticket_3d.png`, (sp) => {
      sp.anchor.set(0.5, 0.5);
      sp.width = 58;
      sp.height = 45;
    });
  } else if (opts.badgeText) {
    const bw = Math.max(66, opts.badgeText.length * 16 + 22);
    const bh = 28;
    const badge = new PIXI.Container();
    badge.x = width / 2 - bw * 0.44 - 8;
    badge.y = -height / 2 + 2;
    const g = new PIXI.Graphics();
    g.lineStyle(2.5, 0xFFFFFF, 0.98);
    g.beginFill(opts.badgeFill ?? 0x22C55E, 1);
    g.drawRoundedRect(-bw / 2, -bh / 2, bw, bh, bh / 2);
    g.endFill();
    badge.addChild(g);

    const bt = new PIXI.Text(opts.badgeText, new PIXI.TextStyle({
      fontFamily: getHeavyFont(),
      fontSize: 14,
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
      props: { x: 0.93, y: 0.93 },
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
 * Alias for modern 3D CTA buttons (supports play_lime / white / blue / gold / cyan / coral + adTicket).
 */
export function createModernPlayButton(opts: {
  label: string;
  subLabel?: string;
  variant: 'play_lime' | 'white' | 'blue' | 'gold' | 'cyan' | 'coral';
  width: number;
  height: number;
  fontSize?: number;
  adTicket?: boolean;
  onTap: () => void;
}): PIXI.Container {
  const mapped: JellyButtonVariant = opts.variant === 'play_lime' ? 'green' : opts.variant;
  return createJellyButton({
    ...opts,
    variant: mapped,
  });
}

/**
 * Attaches a sweeping diagonal white specular sheen across a glossy CTA button.
 * Returns the sheen Graphics node so the caller's update(dt) can slide its x position.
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

const MEDALLION_PATHS: Record<'gold' | 'cyan' | 'violet' | 'coral', string> = {
  gold: `${UI}ui_medallion_gold_3d.png`,
  cyan: `${UI}ui_medallion_cyan_3d.png`,
  violet: `${UI}ui_medallion_violet_3d.png`,
  coral: `${UI}ui_medallion_coral_3d.png`,
};

const MEDALLION_STROKE: Record<'gold' | 'cyan' | 'violet' | 'coral', number> = {
  gold: 0x924B08,
  cyan: 0x0B549A,
  violet: 0x5B189A,
  coral: 0xA31942,
};

/**
 * Modern 2026 Jewel-Gloss 3D Circular Medallion (or Snow-White Ceramic Tile) Side Widget
 * (排行 / 皮肤 / 每日 / 福利) — Royal Match / Fish of Fortune top-grossing candy-3D finish!
 */
export function createSculptedWidget(opts: {
  iconTexture: PIXI.Texture | null;
  iconPath?: string;
  label: string;
  iconSize?: number;
  badgeText?: string;
  medallionVariant?: 'gold' | 'cyan' | 'violet' | 'coral';
  onTap: () => void;
}): PIXI.Container {
  const tileSize = opts.iconSize ?? 96;
  const variant = opts.medallionVariant;
  const wrap = new PIXI.Container();
  wrap.eventMode = 'static';
  wrap.cursor = 'pointer';
  wrap.hitArea = new PIXI.RoundedRectangle(-tileSize * 0.62, -tileSize * 0.58, tileSize * 1.24, tileSize * 1.50, 26);

  // Soft elevation cast shadow beneath the glossy circular medallion or tile
  const sh = new PIXI.Graphics();
  sh.beginFill(0x0A3566, 0.28);
  if (variant) {
    sh.drawEllipse(0, tileSize * 0.08 + 7, tileSize * 0.45, tileSize * 0.43);
  } else {
    sh.drawRoundedRect(-tileSize * 0.47, -tileSize * 0.40 + 8, tileSize * 0.94, tileSize * 0.92, 24);
  }
  sh.endFill();
  wrap.addChild(sh);

  // Glossy Jewel-3D circular medallion (or fallback snow-white ceramic tile)
  const tileHolder = new PIXI.Container();
  wrap.addChild(tileHolder);
  const basePath = variant ? MEDALLION_PATHS[variant] : `${UI}btn_widget_tile_3d.png`;
  const fallbackTile = new PIXI.Graphics();
  fallbackTile.lineStyle(4, 0xFFFFFF, 0.98);
  fallbackTile.beginFill(variant ? 0x38BDF8 : 0xF8FCFF, 1);
  if (variant) {
    fallbackTile.drawCircle(0, 0, tileSize * 0.48);
  } else {
    fallbackTile.drawRoundedRect(-tileSize / 2, -tileSize / 2, tileSize, tileSize, 24);
  }
  fallbackTile.endFill();
  tileHolder.addChild(fallbackTile);

  loadImageTexture(basePath).then((tileTex) => {
    if (!tileTex || tileHolder.destroyed) return;
    tileHolder.removeChildren();
    const sp = new PIXI.Sprite(tileTex);
    sp.anchor.set(0.5, 0.5);
    sp.width = tileSize;
    sp.height = tileSize;
    tileHolder.addChild(sp);
  });

  // Colorful 3D sculpted icon nested crisply inside the glossy medallion center
  const iconHolder = new PIXI.Container();
  iconHolder.y = -2;
  wrap.addChild(iconHolder);

  const attachSprite = (tex: PIXI.Texture) => {
    const sp = new PIXI.Sprite(tex);
    sp.anchor.set(0.5, 0.5);
    const maxDim = tileSize * (variant ? 0.64 : 0.72);
    const scale = maxDim / Math.max(1, Math.max(tex.width, tex.height));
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

  // Crisp candy-outlined white label matching the medallion's jewel hue (zero dark muddy box!)
  const labelY = tileSize * 0.50 + 18;
  const txt = new PIXI.Text(opts.label, createCandyTextStyle({
    fontSize: 22,
    fill: '#FFFFFF',
    stroke: variant ? MEDALLION_STROKE[variant] : 0x0D478A,
    strokeThickness: 5.5,
    shadowColor: 0x07234A,
    shadowDistance: 2.5,
  }));
  txt.anchor.set(0.5, 0.5);
  txt.y = labelY;
  wrap.addChild(txt);

  if (opts.badgeText) {
    const bw = Math.max(60, opts.badgeText.length * 14 + 18);
    const badge = new PIXI.Container();
    badge.x = tileSize * 0.36;
    badge.y = -tileSize * 0.42;
    const bg = new PIXI.Graphics();
    bg.lineStyle(2.5, 0xFFFFFF, 0.98);
    bg.beginFill(0xFF3D6E, 1);
    bg.drawRoundedRect(-bw / 2, -13, bw, 26, 13);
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
 * Unified Modern 2026 Glossy Sky-Cerulean Rimmed Snow-White 3D Modal Panel
 * (replaces the dated muddy-brown wood modal across Settings / SkinShop / PropInfo / SpecialIntro / Pause!).
 */
export function createCreamModalPanel(opts: {
  width: number;
  height: number;
  title?: string;
  ribbonVariant?: 'teal' | 'gold' | 'violet' | 'coral';
  onClose?: () => void;
}): PIXI.Container {
  const wrap = new PIXI.Container();

  const shadow = new PIXI.Graphics();
  shadow.beginFill(0x091636, 0.34);
  shadow.drawRoundedRect(-opts.width / 2 + 8, -opts.height / 2 + 16, opts.width - 16, opts.height - 6, 44);
  shadow.endFill();
  wrap.addChild(shadow);

  const panel = createNineSliceBox(
    `${UI}ui_modal_sky_9slice.png`,
    opts.width,
    opts.height,
    76,
    76,
    0xF5F9FF,
    40,
  );
  panel.x = -opts.width / 2;
  panel.y = -opts.height / 2;
  wrap.addChild(panel);

  if (opts.title) {
    const rw = Math.min(opts.width * 0.78, 430);
    const v = opts.ribbonVariant || 'violet';
    const ribCfg = v === 'gold'
      ? { path: `${UI}ribbon_gold_modern.png`, stroke: 0x8F4304 }
      : v === 'coral'
        ? { path: `${UI}ribbon_coral_modern.png`, stroke: 0x88132B }
        : { path: `${UI}ribbon_violet_modern.png`, stroke: 0x4A1D96 };

    const ribHolder = new PIXI.Container();
    ribHolder.y = -opts.height / 2 + 2;
    wrap.addChild(ribHolder);
    addImageSprite(ribHolder, ribCfg.path, (sp) => {
      sp.anchor.set(0.5, 0.5);
      sp.width = rw;
      sp.height = rw * (sp.texture.height / Math.max(1, sp.texture.width));
    });

    const t = new PIXI.Text(opts.title, createCandyTextStyle({
      fontSize: 33,
      fill: '#FFFFFF',
      stroke: ribCfg.stroke,
      strokeThickness: 6,
      shadowColor: ribCfg.stroke,
      shadowDistance: 2,
    }));
    t.anchor.set(0.5, 0.5);
    t.y = -opts.height / 2 - 4;
    wrap.addChild(t);
  }

  if (opts.onClose) {
    const closeBtn = createModernCloseButton(opts.onClose);
    closeBtn.x = opts.width / 2 - 14;
    closeBtn.y = -opts.height / 2 + 14;
    wrap.addChild(closeBtn);
  }

  return wrap;
}

/**
 * Baked Glossy 3D Coral-Red Round Close (`×`) Button (zero procedural circle!).
 */
export function createModernCloseButton(onTap: () => void, size = 62): PIXI.Container {
  const btn = new PIXI.Container();
  btn.eventMode = 'static';
  btn.cursor = 'pointer';
  btn.hitArea = new PIXI.Circle(0, 0, size * 0.58);

  const sh = new PIXI.Graphics();
  sh.beginFill(0x0B1636, 0.28);
  sh.drawCircle(0, 4, size * 0.46);
  sh.endFill();
  btn.addChild(sh);

  const holder = new PIXI.Container();
  btn.addChild(holder);
  addImageSprite(holder, `${UI}btn_close_coral_3d.png`, (sp) => {
    sp.anchor.set(0.5, 0.5);
    sp.width = size;
    sp.height = size;
  });

  btn.on('pointerdown', () => {
    AudioManager.play('button');
    TweenManager.to({ target: btn.scale, props: { x: 0.88, y: 0.88 }, duration: 0.07, ease: Ease.easeOutQuad });
  });
  btn.on('pointerup', () => {
    TweenManager.to({ target: btn.scale, props: { x: 1, y: 1 }, duration: 0.14, ease: Ease.easeOutBack });
    onTap();
  });
  btn.on('pointerupoutside', () => {
    TweenManager.to({ target: btn.scale, props: { x: 1, y: 1 }, duration: 0.14, ease: Ease.easeOutQuad });
  });
  return btn;
}

/**
 * Modern 2026 Glossy Snow-White Floating Card (vector-smooth 9-slice, zero drawn borders!).
 */
export function createModernFloatingCard(width: number, height: number): PIXI.Container {
  const wrap = new PIXI.Container();
  const shadow = new PIXI.Graphics();
  shadow.beginFill(0x0A1530, 0.24);
  shadow.drawRoundedRect(-width / 2 + 4, -height / 2 + 10, width - 8, height - 4, 34);
  shadow.endFill();
  wrap.addChild(shadow);

  const panel = createNineSliceBox(
    `${UI}ui_card_floating_clean.png`,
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
 * Creates a velvety commercial concert-stage spotlight backdrop (Royal Match / Anipang / IAA Chest style)
 * with soft dual angled top spotlights and subtle starlight depth — ZERO harsh radial triangle wheel!
 */
export function createTheaterBackdrop(
  W: number,
  H: number,
  mood: 'victory' | 'fail' | 'chest' = 'victory',
): { root: PIXI.Container; spotLeft: PIXI.Graphics; spotRight: PIXI.Graphics } {
  const root = new PIXI.Container();
  const baseCol = mood === 'chest' ? 0x0C1538 : mood === 'fail' ? 0x161B3E : 0x132252;
  const baseAlpha = mood === 'chest' ? 0.90 : 0.86;

  const wash = new PIXI.Graphics();
  wash.beginFill(baseCol, baseAlpha);
  wash.drawRect(0, 0, W, H);
  wash.endFill();
  wash.eventMode = 'static';
  wash.on('pointerdown', (e) => e.stopPropagation());
  root.addChild(wash);

  // Soft layered volumetric concert spotlight beams (feathered double-cone -> zero harsh edges!)
  const spotColor = mood === 'fail' ? 0xFF9F87 : mood === 'chest' ? 0xFFE27A : 0x7DD3FC;
  const makeSpot = (ox: number, targetX: number): PIXI.Graphics => {
    const g = new PIXI.Graphics();
    g.blendMode = PIXI.BLEND_MODES.ADD;
    const dx = targetX - ox;
    const outerAlpha = mood === 'fail' ? 0.035 : 0.045;
    const innerAlpha = mood === 'fail' ? 0.045 : 0.055;
    g.beginFill(spotColor, outerAlpha);
    g.moveTo(0, 0);
    g.lineTo(dx - 230, H * 0.84);
    g.lineTo(dx + 230, H * 0.84);
    g.closePath();
    g.endFill();
    g.beginFill(spotColor, innerAlpha);
    g.moveTo(0, 0);
    g.lineTo(dx - 115, H * 0.78);
    g.lineTo(dx + 115, H * 0.78);
    g.closePath();
    g.endFill();
    g.x = ox;
    g.y = -28;
    return g;
  };

  const spotLeft = makeSpot(W * 0.12, W * 0.56);
  const spotRight = makeSpot(W * 0.88, W * 0.44);
  root.addChild(spotLeft, spotRight);

  return { root, spotLeft, spotRight };
}
