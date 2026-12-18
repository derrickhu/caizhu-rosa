import * as PIXI from 'pixi.js';
import { AudioManager } from '@/core/AudioManager';
import { TweenManager, Ease } from '@/core/TweenManager';
import { getHeavyFont } from '@/utils/fontLoader';
import { loadImageTexture } from '@/utils/imageTexture';
import { getOrbFrameTexture } from '@/utils/orbLoader';
import { getUiIconTexture } from '@/utils/iconLoader';

const UI = 'subpkg_assets/images/ui/';
const shortcuts = {
  rank:  { icon: 'trophy', medallion: 'ui_medallion_gold_3d.png',   stroke: 0x8F4906 },
  skin:  { icon: 'skin',   medallion: 'ui_medallion_violet_3d.png', stroke: 0x5B189A },
  daily: { icon: 'daily',  medallion: 'ui_medallion_cyan_3d.png',   stroke: 0x0B549A },
  club:  { icon: null,     medallion: 'ui_medallion_coral_3d.png',  stroke: 0xA31942 },
} as const;
type Shortcut = keyof typeof shortcuts;

function glyph(parent: PIXI.Container, tex: PIXI.Texture, size: number, y = 0) {
  const node = new PIXI.Sprite(tex);
  node.anchor.set(0.5);
  node.scale.set(size / Math.max(tex.width, tex.height));
  node.y = y;
  return parent.addChild(node);
}

function text(parent: PIXI.Container, value: string, size: number, x: number, y: number,
  outline: number, stroke: number, fill = 0xffffff): PIXI.Text {
  const node = new PIXI.Text(value, {
    fontFamily: getHeavyFont(), fontSize: size, fill, lineJoin: 'round',
    stroke: outline, strokeThickness: stroke, letterSpacing: 1,
    dropShadow: true, dropShadowColor: outline, dropShadowDistance: 2,
    dropShadowAngle: Math.PI / 2, dropShadowBlur: 0,
  });
  node.anchor.set(0.5);
  node.position.set(x, y);
  parent.addChild(node);
  return node;
}

// Keep the hit box fixed while compressing the art, so edge presses don't slide outside.
export function control(key: string, area: PIXI.Rectangle | PIXI.RoundedRectangle | PIXI.Circle, onTap: () => void) {
  const root = new PIXI.Container();
  root.name = key;
  root.eventMode = 'static';
  root.interactiveChildren = false;
  root.cursor = 'pointer';
  root.hitArea = area;
  const face = new PIXI.Container();
  face.name = 'face';
  root.addChild(face);
  let pointer: number | null = null;
  const press = (down: boolean) => {
    TweenManager.cancelTarget(face.scale);
    TweenManager.cancelTarget(face);
    const duration = down ? 0.065 : 0.16;
    const ease = down ? Ease.easeOutQuad : Ease.easeOutBack;
    const scale = down ? 0.93 : 1;
    TweenManager.to({ target: face.scale, props: { x: scale, y: scale }, duration, ease });
    TweenManager.to({ target: face, props: { y: down ? 4 : 0 }, duration, ease });
  };
  root.on('pointerdown', (event: PIXI.FederatedPointerEvent) => {
    if (pointer !== null) return;
    pointer = event.pointerId;
    AudioManager.play('button');
    press(true);
  });
  // In Pixi 7 pointerupoutside can reuse a pointerup event object. Use the dispatched route.
  const release = (event: PIXI.FederatedPointerEvent, inside = false) => {
    if (pointer !== event.pointerId) return;
    pointer = null;
    press(false);
    if (inside) onTap();
  };
  root.on('pointerup', event => release(event, true));
  root.on('pointerupoutside', release);
  root.on('pointercancel', release);
  return { root, face };
}

/**
 * Bright Toy Boutique Jewel-Gloss 3D Circular Medallion Side Widget (排行 / 皮肤 / 每日 / 游戏圈)
 */
export function workshopShortcut(key: Shortcut, label: string, onTap: () => void, free = false, badgeText?: string): PIXI.Container {
  const cfg = shortcuts[key];
  const size = 94;
  const { root, face } = control('home-' + key, new PIXI.Rectangle(-58, -64, 116, 146), onTap);

  // Soft sky-tinted elevation shadow beneath circular medallion
  const shade = new PIXI.Graphics();
  shade.beginFill(0x0B3D78, 0.28).drawEllipse(0, 6, size * 0.45, size * 0.43).endFill();
  face.addChild(shade);

  const holder = face.addChild(new PIXI.Container());
  void loadImageTexture(UI + cfg.medallion).then(tex => {
    if (tex && !holder.destroyed) glyph(holder, tex, size, -4);
  });

  if (cfg.icon) {
    const texture = getUiIconTexture(cfg.icon);
    if (texture) glyph(face, texture, Math.round(size * 0.64), -6);
  } else {
    // Use our adorable gift/club icon or twin toy emblem cleanly inside the Coral-Rose medallion
    const giftTex = getUiIconTexture('gift');
    if (giftTex) {
      glyph(face, giftTex, Math.round(size * 0.62), -6);
    } else {
      const pair = [getOrbFrameTexture(2), getOrbFrameTexture(1)];
      if (pair[0] && pair[1]) {
        glyph(face, pair[0], 48, -9).x = -12;
        glyph(face, pair[1], 40, -1).x = 14;
      }
    }
  }

  text(face, label, 22, 0, size * 0.50 + 13, cfg.stroke, 5.2, 0xffffff);

  const pillLabel = free ? '免费' : badgeText;
  if (pillLabel) {
    const tag = face.addChild(new PIXI.Container());
    tag.name = free ? 'free' : 'badge';
    tag.position.set(size * 0.36, -size * 0.44);
    const bw = Math.max(60, pillLabel.length * 15 + 22);
    const bg = new PIXI.Graphics();
    bg.lineStyle(2.5, 0xffffff, 0.98).beginFill(0xff3d6e, 1).drawRoundedRect(-bw / 2, -14, bw, 28, 14).endFill();
    tag.addChild(bg);
    text(tag, pillLabel, 14, 0, -0.5, 0x9c1b3e, 2, 0xffffff);
  }
  return root;
}

export function workshopButton(key: 'level' | 'classic', w: number, h: number,
  onTap: () => void, level = 1): PIXI.Container {
  const primary = key === 'level';
  const touchH = Math.max(92, h);
  const { root, face } = control('home-' + key, new PIXI.Rectangle(-w / 2, -touchH / 2, w, touchH), onTap);

  // Soft cast drop shadow beneath glossy 3D pill button
  const sh = new PIXI.Graphics();
  sh.beginFill(0x0A346E, 0.26).drawRoundedRect(-w / 2 + 6, -h / 2 + 9, w - 12, h - 4, h / 2).endFill();
  face.addChild(sh);

  // Unified Bright Toy Boutique Action Color Constitution: Emerald-Lime Primary + Sapphire-Sky Secondary!
  const surface = face.addChild(workshopSurface(primary ? 'jade' : 'blue', w, h));
  surface.position.set(-w / 2, -h / 2);
  if (primary) {
    const s = Math.min(w / 396, h / 114);
    text(face, '开始闯关', Math.round(40 * s), 0, -17 * s, 0x0d681e, 5.5 * s);
    text(face, '第 ' + level + ' 关', Math.round(21 * s), 0, 22 * s, 0x0d681e, 3.5 * s, 0xf2fff4);
  } else {
    text(face, '经典模式', 33, 0, -3, 0x0f4b8f, 4.8);
  }
  return root;
}

export function workshopNav(icon: 'back' | 'settings', size: number, onTap: () => void): PIXI.Container {
  const edge = Math.max(86, size + 14);
  const { root, face } = control(icon, new PIXI.Rectangle(-edge / 2, -edge / 2, edge, edge), onTap);
  const sh = new PIXI.Graphics();
  sh.beginFill(0x0D3E75, 0.22).drawCircle(0, 6, size * 0.47).endFill();
  face.addChild(sh);
  void loadImageTexture(UI + 'btn_' + icon + '_white_3d.png').then(tex => {
    if (face.destroyed) return;
    const texture = tex ?? getUiIconTexture(icon);
    if (texture) glyph(face, texture, size);
    else text(face, icon === 'back' ? '返回' : '设置', 26, 0, 0, 0x19477c, 5);
  });
  return root;
}

// Unified Sky-Blue + Pearl-White + Champagne-Gold circular nav button across Home, Level, Classic, Rank, Skin!
export function counterNav(icon: 'back' | 'settings', onTap: () => void): PIXI.Container {
  const back = icon === 'back';
  const size = back ? 74 : 90;
  const { root, face } = control(icon, new PIXI.Circle(0, 0, back ? 44 : 52), onTap);
  const sh = new PIXI.Graphics();
  sh.beginFill(0x16527E, 0.22).drawEllipse(0, back ? 8 : 10, size * 0.46, size * 0.44).endFill();
  face.addChild(sh);
  void loadImageTexture(`${UI}btn_${icon}_counter.png`).then((texture) => {
    if (face.destroyed) return;
    const art = texture ?? getUiIconTexture(icon);
    if (!art) {
      text(face, back ? '返回' : '设置', 24, 0, 0, 0x104c8a, 5);
      return;
    }
    glyph(face, art, size);
  });
  return root;
}

/**
 * Unified Bright Toy Boutique 3D Action Surface Constitution (100% consistent across ALL 12 screens!):
 *  - jade    : Emerald-Lime glossy 3D primary CTA (开始闯关 / 下一关 / 使用 / 完成 / 确认 / 选中 Tab)
 *  - blue    : Sapphire-Sky glossy 3D secondary CTA (经典模式 / 次选中)
 *  - honey   : Warm Honey-Gold glossy 3D ad/reward CTA (看视频复活 / 再领 1 个 / 广告解锁)
 *  - ivory / linen : Pearl-White 3D ceramic neutral pill (返回首页 / 重新挑战 / 未选 Tab)
 *  - coral   : Candy-Coral glossy 3D highlight / close
 *  - heading : Sky-Blue + Champagne-Gold 3D stadium modal & page header pill
 */
const surfaces = {
  jade:    { sheet: 'ui_btn_play_lime.png',        color: 0x2ED658, stroke: 0x0E6B20, darkText: false },
  blue:    { sheet: 'ui_btn_play_blue.png',        color: 0x268CFF, stroke: 0x0F4B8F, darkText: false },
  honey:   { sheet: 'ui_btn_play_gold.png',        color: 0xFF9F1C, stroke: 0x8F4705, darkText: false },
  coral:   { sheet: 'ui_btn_play_coral.png',       color: 0xFF4F6D, stroke: 0x991B3A, darkText: false },
  ivory:   { sheet: 'ui_pill_row_white.png',       color: 0xF8FCFF, stroke: 0x1D406E, darkText: true },
  linen:   { sheet: 'ui_pill_row_white.png',       color: 0xF8FCFF, stroke: 0x1D406E, darkText: true },
  heading: { sheet: 'ui_heading_sky_boutique.png', color: 0x28A6FF, stroke: 0x0E4C91, darkText: false },
} as const;
export type ButtonColor = keyof typeof surfaces;

// Preserve both sculpted caps at the original aspect ratio, even on narrow tabs.
export function workshopSurface(color: ButtonColor, width: number, height: number) {
  const layer = new PIXI.Container();
  const entry = surfaces[color];
  const fallback = new PIXI.Graphics();
  fallback.beginFill(entry.color).drawRoundedRect(0, 0, width, height, height / 2).endFill();
  layer.addChild(fallback);
  void loadImageTexture(UI + entry.sheet).then(tex => {
    if (!tex || layer.destroyed) return;
    const th = Math.max(1, tex.height);
    const tw = Math.max(1, tex.width);
    const scale = height / th;
    const cap = Math.min(Math.round(th * 0.46), Math.floor(tw * 0.43));
    const minUnscaledW = cap * 2 + 2;
    const targetUnscaledW = width / scale;
    const plane = new PIXI.NineSlicePlane(tex, cap, 0, cap, 0);
    plane.height = th;
    if (targetUnscaledW >= minUnscaledW) {
      plane.width = targetUnscaledW;
      plane.scale.set(scale);
    } else {
      plane.width = minUnscaledW;
      plane.scale.set(width / minUnscaledW, scale);
    }
    layer.addChild(plane);
    fallback.visible = false;
  });
  return layer;
}

export interface ActionOptions {
  label: string;
  variant: ButtonColor;
  width: number;
  height: number;
  fontSize?: number;
  adTicket?: boolean;
  subLabel?: string;
}

// Non-interactive face can also live on a scrollable card whose whole row handles taps.
export function actionFace(opts: ActionOptions) {
  const { width, height, variant } = opts;
  const face = new PIXI.Container();
  const surface = workshopSurface(variant, width, height);
  surface.position.set(-width / 2, -height / 2);
  face.addChild(surface);

  const row = new PIXI.Container();
  face.addChild(row);
  const size = opts.fontSize ?? Math.round(height * 0.40);
  const entry = surfaces[variant];
  const light = entry.darkText;
  const outline = entry.stroke;
  const title = new PIXI.Text(opts.label, {
    fontFamily: getHeavyFont(),
    fontSize: size,
    fill: light ? outline : 0xffffff,
    stroke: outline,
    strokeThickness: light ? 0 : Math.max(4, size * 0.14),
    lineJoin: 'round',
    dropShadow: !light,
    dropShadowColor: outline,
    dropShadowDistance: 2,
    dropShadowAngle: Math.PI / 2,
    letterSpacing: 1,
  });
  title.anchor.set(0.5);
  row.addChild(title);
  const ad = opts.adTicket && getUiIconTexture('videoAd');
  if (ad) {
    const icon = new PIXI.Sprite(ad);
    icon.anchor.set(0.5);
    icon.scale.set((height * 0.52) / Math.max(1, ad.height));
    const gap = size * 0.28;
    icon.x = -(title.width + gap) / 2;
    title.x = (icon.width + gap) / 2;
    row.addChild(icon);
  }
  if (opts.subLabel) {
    const sub = text(row, opts.subLabel, Math.round(size * 0.66), 0, 2, outline, 3.5, 0xf2fff4);
    title.x = -(sub.width + 20) / 2;
    sub.x = (title.width + 20) / 2;
  }
  row.y = -height * 0.04;
  row.scale.set(Math.min(1, (width - height * 0.62) / Math.max(1, row.width)));
  return face;
}
