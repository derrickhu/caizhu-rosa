import * as PIXI from 'pixi.js';
import { createBgSprite } from '@/utils/bgHelper';
import { addImageSprite, loadImageTexture } from '@/utils/imageTexture';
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

/** Crisp Pearl-White & Soft Ice-Sky Floating Card inside Boutique Modals (ZERO muddy tan/wood!) */
export function createModernFloatingCard(width: number, height: number): PIXI.Container {
  const wrap = new PIXI.Container();
  const inset = wrap.addChild(new PIXI.Graphics());
  inset.beginFill(0x1D5EA8, 0.12).drawRoundedRect(-width / 2 + 2, -height / 2 + 6, width - 4, height, 28).endFill();
  inset.lineStyle(2.5, 0xCFE6FA, 0.98).beginFill(0xFFFFFF, 1).drawRoundedRect(-width / 2, -height / 2, width, height, 28).endFill();
  return wrap;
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
