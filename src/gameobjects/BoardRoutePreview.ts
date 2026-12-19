import * as PIXI from 'pixi.js';
import { getPieceColor, type Piece } from '@/config/PieceConfig';
import type { Point } from '@/systems/PathFinder';
import { loadImageTexture } from '@/utils/imageTexture';

const ROUTE_KIT_PATH = 'subpkg_assets/images/vfx/vfx_route_kit.png';
const SPARKLE_PATH = 'subpkg_assets/images/vfx/vfx_sparkle_4pt.png';

/** Appetizing high-contrast candy tints tuned for both warm-cream and mint-teal ceramic tiles. */
const ROUTE_PALETTE: readonly number[] = [
  0xEF3E4A, // 0: coral red
  0xF4B008, // 1: sunny amber-gold
  0x2084FF, // 2: sky azure
  0x1EC45C, // 3: mint emerald
  0x8B5CF6, // 4: star violet
  0xFB7813, // 5: warm tangerine
  0x08B8DB, // 6: aqua cyan
];

const RAINBOW_TINTS: readonly number[] = [
  0xFF4757,
  0xFFB020,
  0x25C866,
  0x2094FF,
  0x9B5DE5,
];

interface RouteKitFrames {
  capBase: PIXI.Texture;
  capFill: PIXI.Texture;
  capGloss: PIXI.Texture;
  arrowBase: PIXI.Texture;
  arrowFill: PIXI.Texture;
  blockedCross: PIXI.Texture;
  targetRing: PIXI.Texture;
}

interface PooledDash {
  root: PIXI.Container;
  base: PIXI.Sprite;
  fill: PIXI.Sprite;
  gloss: PIXI.Sprite;
  isArrow: boolean;
  baseScale: number;
  baseAlpha: number;
  stepIndex: number;
  active: boolean;
  consumed: boolean;
}

export interface RouteGeometryProvider {
  cellCenter: (row: number, col: number) => { x: number; y: number };
  cellScale: (row: number, col: number) => number;
  cellSize: () => number;
  isPerspective: () => boolean;
}

let cachedFrames: RouteKitFrames | null = null;
let cachedSparkleTex: PIXI.Texture | null = null;
let loadingPromise: Promise<RouteKitFrames | null> | null = null;

function ensureRouteKitLoaded(): Promise<RouteKitFrames | null> {
  if (cachedFrames) return Promise.resolve(cachedFrames);
  if (loadingPromise) return loadingPromise;

  loadingPromise = Promise.all([
    loadImageTexture(ROUTE_KIT_PATH),
    loadImageTexture(SPARKLE_PATH),
  ]).then(([kitTex, spTex]) => {
    if (spTex) cachedSparkleTex = spTex;
    if (!kitTex) return null;
    const bt = kitTex.baseTexture;
    cachedFrames = {
      capBase: new PIXI.Texture(bt, new PIXI.Rectangle(0, 0, 96, 64)),
      capFill: new PIXI.Texture(bt, new PIXI.Rectangle(0, 64, 96, 64)),
      capGloss: new PIXI.Texture(bt, new PIXI.Rectangle(0, 128, 96, 64)),
      arrowBase: new PIXI.Texture(bt, new PIXI.Rectangle(0, 192, 64, 64)),
      arrowFill: new PIXI.Texture(bt, new PIXI.Rectangle(64, 192, 64, 64)),
      blockedCross: new PIXI.Texture(bt, new PIXI.Rectangle(128, 0, 128, 128)),
      targetRing: new PIXI.Texture(bt, new PIXI.Rectangle(128, 128, 128, 128)),
    };
    return cachedFrames;
  });

  return loadingPromise;
}

export function resolvePieceRouteTints(piece: Piece | null): readonly number[] {
  if (!piece) return [0x2084FF];
  if (piece.kind === 'wild') return RAINBOW_TINTS;
  if (piece.kind === 'rocket') return [piece.axis === 'h' ? 0xFF4757 : 0x2094FF];
  if (piece.kind === 'bomb') return [0xFB7813];
  const c = getPieceColor(piece);
  return [c !== null ? (ROUTE_PALETTE[c] ?? 0x2084FF) : 0x2084FF];
}

/**
 * Pooled, 1-DrawCall Batched Route & Blockage Preview Renderer (v2.4.0):
 *  - `floorLayer` sits BELOW `_ballContainer` so dashes, arrowheads, landing rings, and blocker warning
 *    rings rest physically on the ceramic tiles without cutting across front-row 3D figurines.
 *  - `topLayer` sits ABOVE `_ballContainer` so the 3D Coral-Red Blocked Cross (`✕`) and 5-match golden
 *    anticipation stars remain 100% crisp and unobstructed even over crowded tiles.
 *  - Zero per-frame `Graphics.clear()` triangulation — 60fps updates only scale/alpha/rotation on pooled sprites!
 */
export class BoardRoutePreview {
  readonly floorLayer = new PIXI.Container();
  readonly topLayer = new PIXI.Container();

  private readonly _geo: RouteGeometryProvider;
  private readonly _dashPool: PooledDash[] = [];
  private readonly _blockerRings: PIXI.Sprite[] = [];
  private readonly _targetRing = new PIXI.Sprite();
  private readonly _blockedCross = new PIXI.Sprite();
  private readonly _matchStars: PIXI.Sprite[] = [];

  private _clock = 0;
  private _activeDashCount = 0;
  private _activeBlockerCount = 0;
  private _mode: 'hidden' | 'valid' | 'walking' | 'blocked' = 'hidden';
  private _willMatch = false;
  private _targetPos: { x: number; y: number } = { x: 0, y: 0 };
  private _targetScale = 1;
  private _crossPopClock = 0;
  private _fadeTimer = 0;
  private _fadeDuration = 0;
  private _pendingReplay: (() => void) | null = null;

  constructor(geo: RouteGeometryProvider) {
    this._geo = geo;
    this.floorLayer.visible = false;
    this.topLayer.visible = false;
    this.floorLayer.eventMode = 'none';
    this.topLayer.eventMode = 'none';

    this._targetRing.anchor.set(0.5);
    this._targetRing.visible = false;
    this.floorLayer.addChild(this._targetRing);

    for (let i = 0; i < 4; i++) {
      const sp = new PIXI.Sprite();
      sp.anchor.set(0.5);
      sp.visible = false;
      this._blockerRings.push(sp);
      this.floorLayer.addChild(sp);
    }

    this._blockedCross.anchor.set(0.5);
    this._blockedCross.visible = false;
    this.topLayer.addChild(this._blockedCross);

    for (let i = 0; i < 3; i++) {
      const star = new PIXI.Sprite();
      star.anchor.set(0.5);
      star.visible = false;
      this._matchStars.push(star);
      this.topLayer.addChild(star);
    }

    void ensureRouteKitLoaded().then((frames) => {
      if (!frames) return;
      this._applyStaticFrames(frames);
      if (this._pendingReplay) {
        const fn = this._pendingReplay;
        this._pendingReplay = null;
        fn();
      }
    });
  }

  private _applyStaticFrames(frames: RouteKitFrames): void {
    this._targetRing.texture = frames.targetRing;
    this._blockedCross.texture = frames.blockedCross;
    for (const r of this._blockerRings) {
      r.texture = frames.targetRing;
    }
    if (cachedSparkleTex) {
      for (const s of this._matchStars) {
        s.texture = cachedSparkleTex;
      }
    }
  }

  /** Show live flowing color-matched candy dashed route + glowing landing target ring! */
  showValidRoute(path: Point[], piece: Piece | null, willMatch: boolean): void {
    if (path.length < 2) {
      this.clear();
      return;
    }
    if (!cachedFrames) {
      this._pendingReplay = () => this.showValidRoute(path, piece, willMatch);
      return;
    }
    this._applyStaticFrames(cachedFrames);

    this._fadeTimer = 0;
    this._fadeDuration = 0;
    this.floorLayer.alpha = 1;
    this.topLayer.alpha = 1;
    this._mode = 'valid';
    this._willMatch = willMatch;

    const tints = resolvePieceRouteTints(piece);
    this._layoutPathDashes(path, tints, true, 0.96);

    const endCell = path[path.length - 1];
    const endCenter = this._geo.cellCenter(endCell.row, endCell.col);
    const sc = this._geo.cellScale(endCell.row, endCell.col) * (this._geo.cellSize() / 70);
    this._targetPos = endCenter;
    this._targetScale = sc;

    this._targetRing.visible = true;
    this._targetRing.position.set(endCenter.x, endCenter.y + (this._geo.isPerspective() ? 4 * sc : 0));
    this._targetRing.tint = willMatch ? 0xFF9505 : tints[tints.length - 1];
    this._targetRing.alpha = 0.98;

    for (const br of this._blockerRings) br.visible = false;
    this._activeBlockerCount = 0;
    this._blockedCross.visible = false;

    for (let i = 0; i < this._matchStars.length; i++) {
      const st = this._matchStars[i];
      st.visible = willMatch && !!cachedSparkleTex;
      st.tint = i === 0 ? 0xFFB703 : 0xFB8500;
    }

    this.floorLayer.visible = true;
    this.topLayer.visible = willMatch;
    this.update(0);
  }

  /** Keep the valid route visible while the ball hops along it, eating dashes step-by-step! */
  beginWalkConsumption(path: Point[], piece: Piece | null, willMatch: boolean): void {
    this.showValidRoute(path, piece, willMatch);
    if (this._mode === 'valid') {
      this._mode = 'walking';
    }
  }

  /** Pop/hide all dashes belonging to steps `<= stepIndex` as the hopping toy lands on each cell. */
  consumeUpToStep(stepIndex: number): void {
    if (this._mode !== 'walking') return;
    for (let i = 0; i < this._activeDashCount; i++) {
      const d = this._dashPool[i];
      if (!d.consumed && d.stepIndex <= stepIndex) {
        d.consumed = true;
        d.root.visible = false;
      }
    }
  }

  /**
   * Show unreachable feedback:
   *  - Dimmed truncated dashed trail up to the nearest reachable doorway/frontier;
   *  - Pulsing coral-red perspective rings underneath the 1-2 culprit blocking pieces;
   *  - Crisp 3D Glossy Coral-Red Candy Cross (`✕`) popping onto `targetCell`!
   */
  showBlockedRoute(
    partialPath: Point[],
    blockers: Point[],
    targetCell: Point,
    piece: Piece | null,
  ): void {
    if (!cachedFrames) {
      this._pendingReplay = () => this.showBlockedRoute(partialPath, blockers, targetCell, piece);
      return;
    }
    this._applyStaticFrames(cachedFrames);

    this._fadeTimer = 0;
    this._fadeDuration = 0;
    this.floorLayer.alpha = 1;
    this.topLayer.alpha = 1;
    this._mode = 'blocked';
    this._willMatch = false;
    this._crossPopClock = 0;

    const tints = resolvePieceRouteTints(piece);
    if (partialPath.length >= 2) {
      this._layoutPathDashes(partialPath, tints, false, 0.46);
    } else {
      this._hideAllDashes();
    }

    // Soft coral ring on target floor + 3D coral-red cross above target
    const tCenter = this._geo.cellCenter(targetCell.row, targetCell.col);
    const tSc = this._geo.cellScale(targetCell.row, targetCell.col) * (this._geo.cellSize() / 70);
    this._targetPos = tCenter;
    this._targetScale = tSc;

    this._targetRing.visible = true;
    this._targetRing.position.set(tCenter.x, tCenter.y + (this._geo.isPerspective() ? 4 * tSc : 0));
    this._targetRing.tint = 0xFF4757;
    this._targetRing.alpha = 0.72;

    this._blockedCross.visible = true;
    this._blockedCross.position.set(tCenter.x, tCenter.y - (this._geo.isPerspective() ? 4 * tSc : 0));

    // Highlight 1-3 culprit blocking obstacles (excluding targetCell itself to avoid double ring)
    let bi = 0;
    for (const blk of blockers) {
      if (bi >= this._blockerRings.length) break;
      if (blk.row === targetCell.row && blk.col === targetCell.col) continue;
      const bCenter = this._geo.cellCenter(blk.row, blk.col);
      const bSc = this._geo.cellScale(blk.row, blk.col) * (this._geo.cellSize() / 70);
      const ring = this._blockerRings[bi++];
      ring.visible = true;
      ring.tint = 0xFF3B4E;
      ring.position.set(bCenter.x, bCenter.y + (this._geo.isPerspective() ? 4 * bSc : 0));
      ring.scale.set(bSc * 0.84, this._geo.isPerspective() ? bSc * 0.70 : bSc * 0.84);
      ring.alpha = 0.94;
    }
    this._activeBlockerCount = bi;
    for (let i = bi; i < this._blockerRings.length; i++) {
      this._blockerRings[i].visible = false;
    }

    for (const st of this._matchStars) st.visible = false;

    this.floorLayer.visible = true;
    this.topLayer.visible = true;
    this.update(0);
  }

  /** Hold the current blocked explanation briefly and fade it out smoothly (for tap/release on blocked tile). */
  lingerAndFade(durationSec = 0.48): void {
    if (this._mode === 'hidden') return;
    this._fadeDuration = Math.max(0.15, durationSec);
    this._fadeTimer = this._fadeDuration;
  }

  clear(): void {
    this._mode = 'hidden';
    this._willMatch = false;
    this._fadeTimer = 0;
    this._fadeDuration = 0;
    this._pendingReplay = null;
    this._hideAllDashes();
    this._targetRing.visible = false;
    this._blockedCross.visible = false;
    for (const br of this._blockerRings) br.visible = false;
    for (const st of this._matchStars) st.visible = false;
    this._activeBlockerCount = 0;
    this.floorLayer.visible = false;
    this.topLayer.visible = false;
  }

  get mode(): 'hidden' | 'valid' | 'walking' | 'blocked' {
    return this._mode;
  }

  get activeBlockerCount(): number {
    return this._activeBlockerCount;
  }

  get isCrossVisible(): boolean {
    return this.topLayer.visible && this._blockedCross.visible;
  }

  update(dt: number): void {
    if (this._mode === 'hidden') return;
    this._clock += dt;

    if (this._fadeTimer > 0) {
      this._fadeTimer = Math.max(0, this._fadeTimer - dt);
      const ratio = this._fadeTimer / Math.max(0.01, this._fadeDuration);
      const fadeAlpha = Math.min(1, ratio * 1.45);
      this.floorLayer.alpha = fadeAlpha;
      this.topLayer.alpha = fadeAlpha;
      if (this._fadeTimer <= 0) {
        this.clear();
        return;
      }
    }

    const persp = this._geo.isPerspective();
    const flatY = persp ? 0.82 : 1.0;

    // 1. Flowing light-wave ripple along pooled dashes (zero allocations!)
    for (let i = 0; i < this._activeDashCount; i++) {
      const d = this._dashPool[i];
      if (!d.active || d.consumed) continue;
      const wave = 0.5 + 0.5 * Math.sin(this._clock * 9.0 - i * 0.58);
      const pulse = this._mode === 'blocked' ? 1.0 : (0.93 + wave * 0.14);
      const sc = d.baseScale * pulse;
      d.root.scale.set(sc, sc * (persp ? 0.92 : 1.0));
      d.root.alpha = d.baseAlpha * (this._mode === 'blocked' ? 1.0 : (0.84 + wave * 0.16));
    }

    // 2. Target Landing Ring breathing + 5-match golden stars
    if (this._targetRing.visible) {
      const breathe = 1 + Math.sin(this._clock * 6.8) * 0.055;
      const rSc = this._targetScale * 0.62 * breathe;
      this._targetRing.scale.set(rSc, rSc * flatY);
    }

    if (this._willMatch && this.topLayer.visible) {
      const orbitR = this._geo.cellSize() * 0.46 * this._targetScale;
      for (let i = 0; i < this._matchStars.length; i++) {
        const st = this._matchStars[i];
        if (!st.visible) continue;
        const ang = this._clock * 2.4 + (i * Math.PI * 2) / this._matchStars.length;
        st.x = this._targetPos.x + Math.cos(ang) * orbitR;
        st.y = this._targetPos.y + Math.sin(ang) * orbitR * flatY - 3;
        const tw = 0.68 + 0.32 * Math.sin(this._clock * 9.5 + i * 2.1);
        const starPx = this._geo.cellSize() * 0.34 * this._targetScale * (0.82 + tw * 0.28);
        st.width = starPx;
        st.height = starPx;
        st.alpha = 0.80 + tw * 0.20;
        st.rotation = this._clock * 1.8 + i;
      }
    }

    // 3. Blocked Cross elastic pop-in & blocker warning ring pulse
    if (this._mode === 'blocked') {
      this._crossPopClock += dt;
      const t = Math.min(1, this._crossPopClock / 0.22);
      // Damped overshoot pop: 0.52 -> 1.12 -> 1.00
      const pop = t < 1
        ? 1 + Math.sin(t * Math.PI) * 0.16 - (1 - t) * 0.48
        : 1 + Math.sin(this._clock * 6.5) * 0.035;
      const cSc = this._targetScale * 0.56 * pop;
      this._blockedCross.scale.set(cSc);

      const warnPulse = 0.62 + 0.38 * (0.5 + 0.5 * Math.sin(this._clock * 10.0));
      for (let i = 0; i < this._activeBlockerCount; i++) {
        this._blockerRings[i].alpha = warnPulse;
      }
    }
  }

  private _hideAllDashes(): void {
    for (let i = 0; i < this._activeDashCount; i++) {
      this._dashPool[i].active = false;
      this._dashPool[i].root.visible = false;
    }
    this._activeDashCount = 0;
  }

  private _acquireDash(index: number, isArrow: boolean): PooledDash {
    const frames = cachedFrames!;
    while (this._dashPool.length <= index) {
      const root = new PIXI.Container();
      const base = new PIXI.Sprite(frames.capBase);
      const fill = new PIXI.Sprite(frames.capFill);
      const gloss = new PIXI.Sprite(frames.capGloss);
      base.anchor.set(0.5);
      fill.anchor.set(0.5);
      gloss.anchor.set(0.5);
      root.addChild(base, fill, gloss);
      root.visible = false;
      this.floorLayer.addChild(root);
      this._dashPool.push({
        root,
        base,
        fill,
        gloss,
        isArrow: false,
        baseScale: 1,
        baseAlpha: 1,
        stepIndex: 1,
        active: false,
        consumed: false,
      });
    }

    const d = this._dashPool[index];
    if (d.isArrow !== isArrow) {
      d.isArrow = isArrow;
      if (isArrow) {
        d.base.texture = frames.arrowBase;
        d.fill.texture = frames.arrowFill;
        d.gloss.visible = false;
      } else {
        d.base.texture = frames.capBase;
        d.fill.texture = frames.capFill;
        d.gloss.texture = frames.capGloss;
        d.gloss.visible = true;
      }
    }
    d.active = true;
    d.consumed = false;
    d.root.visible = true;
    return d;
  }

  private _layoutPathDashes(
    path: Point[],
    tints: readonly number[],
    endWithArrow: boolean,
    alpha: number,
  ): void {
    const segCount = path.length - 1;
    const cellRef = this._geo.cellSize() / 70;
    const perspOffset = this._geo.isPerspective() ? 4 * cellRef : 0;
    let dashIdx = 0;

    for (let s = 0; s < segCount; s++) {
      const a = path[s];
      const b = path[s + 1];
      const pA = this._geo.cellCenter(a.row, a.col);
      const pB = this._geo.cellCenter(b.row, b.col);
      const scA = this._geo.cellScale(a.row, a.col);
      const scB = this._geo.cellScale(b.row, b.col);
      const angle = Math.atan2(pB.y - pA.y, pB.x - pA.x);

      const isFirst = s === 0;
      const isLast = s === segCount - 1;

      let samples: { t: number; arrow: boolean }[];
      if (isFirst && isLast) {
        // 1-tile move: 1 capsule dash + 1 directional chevron into target
        samples = endWithArrow
          ? [{ t: 0.36, arrow: false }, { t: 0.66, arrow: true }]
          : [{ t: 0.45, arrow: false }, { t: 0.80, arrow: false }];
      } else if (isFirst) {
        samples = [{ t: 0.48, arrow: false }, { t: 0.84, arrow: false }];
      } else if (isLast && endWithArrow) {
        samples = [{ t: 0.28, arrow: false }, { t: 0.64, arrow: true }];
      } else {
        samples = [{ t: 0.32, arrow: false }, { t: 0.78, arrow: false }];
      }

      for (const smp of samples) {
        const d = this._acquireDash(dashIdx, smp.arrow);
        const x = pA.x + (pB.x - pA.x) * smp.t;
        const y = pA.y + (pB.y - pA.y) * smp.t + perspOffset;
        const localSc = (scA + (scB - scA) * smp.t) * cellRef;

        d.root.position.set(x, y);
        d.root.rotation = angle;
        d.fill.tint = tints[dashIdx % tints.length];
        d.baseScale = smp.arrow ? localSc * 0.48 : localSc * 0.36;
        d.baseAlpha = alpha;
        d.stepIndex = s + 1;
        dashIdx++;
      }
    }

    // Hide leftover pooled dashes from a previous longer path
    for (let i = dashIdx; i < this._activeDashCount; i++) {
      this._dashPool[i].active = false;
      this._dashPool[i].root.visible = false;
    }
    this._activeDashCount = dashIdx;
  }
}
