import type { Point } from '@/systems/PathFinder';

export interface QuadNorm {
  tl: readonly [number, number];
  tr: readonly [number, number];
  br: readonly [number, number];
  bl: readonly [number, number];
}

/** Use exactly the same centred crop for the painted floor and the touch plane.
 * On extra tall screens extend only the shelf and apron, keeping the outer cells visible. */
export function toyshopFrame(w: number, h: number) {
  const scale = Math.min(w / 750 * 1.13, Math.max(w / 750, h / 1334));
  const width = 750 * scale, height = 1334 * scale;
  const x = (w - width) / 2, y = (h - height) / 2;
  const map = ([u, v]: readonly [number, number]) =>
    [(x + u * width) / w, (y + v * height) / h] as const;
  const { tl, tr, bl, br } = TOYSHOP_BOARD_QUAD_NORM;
  return { width, height, y, quad: { tl: map(tl), tr: map(tr), bl: map(bl), br: map(br) } };
}

export interface PerspectiveCellMetrics {
  cx: number;
  cy: number;
  cellW: number;
  cellH: number;
  /** Depth foreshortening scale relative to average cell width (~0.91 at back row -> ~1.07 at front row) */
  scale: number;
}

/**
 * Exact normalized inner-floor trapezoid corners of the 3D perspective honey-oak board tray
 * baked into `subpkg_assets/images/themes/toyshop/game_bg.jpg` (measured on 750x1334).
 */
export const TOYSHOP_BOARD_QUAD_NORM: QuadNorm = {
  tl: [124.0 / 750.0, 502.0 / 1334.0],
  tr: [636.0 / 750.0, 502.0 / 1334.0],
  br: [681.0 / 750.0, 1022.0 / 1334.0],
  bl: [82.0 / 750.0, 1022.0 / 1334.0],
};

/**
 * Exact 2D Projective Homography mapping a unit/N×N tabletop grid <-> 3D perspective trapezoid.
 * Provides ±0.05px alignment for tile projection, piece depth scaling, 3D hop paths,
 * perspective cell highlights, and inverse tap hit-testing!
 */
export class BoardPerspective {
  readonly gridSize: number;
  readonly avgCellW: number;
  readonly avgCellH: number;
  readonly topY: number;
  readonly bottomY: number;

  // 3x3 forward homography: grid (u, v) in [0..N] -> screen (x, y)
  private readonly _h: number[];
  // 3x3 inverse homography: screen (x, y) -> grid (u, v) in [0..N]
  private readonly _inv: number[];

  constructor(quadNorm: QuadNorm, screenW: number, screenH: number, gridSize: number) {
    this.gridSize = gridSize;

    const tl: [number, number] = [quadNorm.tl[0] * screenW, quadNorm.tl[1] * screenH];
    const tr: [number, number] = [quadNorm.tr[0] * screenW, quadNorm.tr[1] * screenH];
    const br: [number, number] = [quadNorm.br[0] * screenW, quadNorm.br[1] * screenH];
    const bl: [number, number] = [quadNorm.bl[0] * screenW, quadNorm.bl[1] * screenH];

    this.topY = tl[1];
    this.bottomY = bl[1];
    const topW = tr[0] - tl[0];
    const botW = br[0] - bl[0];
    this.avgCellW = (topW + botW) / 2 / gridSize;
    this.avgCellH = (this.bottomY - this.topY) / gridSize;

    // Solve homography from unit square [0,1]^2 -> [tl, tr, br, bl], then absorb 1/gridSize!
    const hUnit = solveUnitSquareToQuad(tl, tr, br, bl);
    const invN = 1 / gridSize;
    this._h = [
      hUnit[0] * invN, hUnit[1] * invN, hUnit[2],
      hUnit[3] * invN, hUnit[4] * invN, hUnit[5],
      hUnit[6] * invN, hUnit[7] * invN, hUnit[8],
    ];
    this._inv = invert3x3(this._h);
  }

  /** Project continuous grid coordinate (u=col, v=row) in [0..N] -> screen (x, y). */
  project(u: number, v: number): { x: number; y: number } {
    const h = this._h;
    const w = h[6] * u + h[7] * v + h[8];
    return {
      x: (h[0] * u + h[1] * v + h[2]) / w,
      y: (h[3] * u + h[4] * v + h[5]) / w,
    };
  }

  /** Unproject screen (x, y) -> continuous grid coordinate (u=col, v=row). */
  unproject(x: number, y: number): { u: number; v: number } {
    const m = this._inv;
    const w = m[6] * x + m[7] * y + m[8];
    return {
      u: (m[0] * x + m[1] * y + m[2]) / w,
      v: (m[3] * x + m[4] * y + m[5]) / w,
    };
  }

  /** Exact center of tile (row, col) in screen coordinates. */
  cellCenter(row: number, col: number): { x: number; y: number } {
    return this.project(col + 0.5, row + 0.5);
  }

  /** Exact 4 perspective vertices [TL, TR, BR, BL] of tile (row, col). */
  cellQuad(row: number, col: number): [{ x: number; y: number }, { x: number; y: number }, { x: number; y: number }, { x: number; y: number }] {
    return [
      this.project(col, row),
      this.project(col + 1, row),
      this.project(col + 1, row + 1),
      this.project(col, row + 1),
    ];
  }

  /** Local center, local perspective cell size, and smooth foreshortening scale at (row, col). */
  cellMetrics(row: number, col: number): PerspectiveCellMetrics {
    const c = this.cellCenter(row, col);
    const l = this.project(col, row + 0.5);
    const r = this.project(col + 1, row + 0.5);
    const t = this.project(col + 0.5, row);
    const b = this.project(col + 0.5, row + 1);
    const cellW = Math.hypot(r.x - l.x, r.y - l.y);
    const cellH = Math.hypot(b.x - t.x, b.y - t.y);
    return {
      cx: c.x,
      cy: c.y,
      cellW,
      cellH,
      scale: cellW / Math.max(1, this.avgCellW),
    };
  }

  /** Exact inverse-homography tap hit test on the perspective trapezoid. */
  screenToCell(x: number, y: number): Point | null {
    const { u, v } = this.unproject(x, y);
    if (u < -0.15 || v < -0.15 || u >= this.gridSize + 0.15 || v >= this.gridSize + 0.15) {
      return null;
    }
    const col = Math.max(0, Math.min(this.gridSize - 1, Math.floor(u)));
    const row = Math.max(0, Math.min(this.gridSize - 1, Math.floor(v)));
    // Reject generous edge clicks outside the actual inner floor
    if (u < 0 || v < 0 || u >= this.gridSize || v >= this.gridSize) {
      return null;
    }
    return { row, col };
  }
}

/** Closed-form projective homography mapping unit square (0,0),(1,0),(1,1),(0,1) -> (p0,p1,p2,p3). */
function solveUnitSquareToQuad(
  p0: readonly [number, number],
  p1: readonly [number, number],
  p2: readonly [number, number],
  p3: readonly [number, number],
): number[] {
  const [x0, y0] = p0;
  const [x1, y1] = p1;
  const [x2, y2] = p2;
  const [x3, y3] = p3;

  const dx1 = x1 - x2;
  const dx2 = x3 - x2;
  const sx = x0 - x1 + x2 - x3;
  const dy1 = y1 - y2;
  const dy2 = y3 - y2;
  const sy = y0 - y1 + y2 - y3;

  const denom = dx1 * dy2 - dx2 * dy1;
  const g = (sx * dy2 - dx2 * sy) / denom;
  const h = (dx1 * sy - sx * dy1) / denom;

  const a = x1 - x0 + g * x1;
  const b = x3 - x0 + h * x3;
  const c = x0;
  const d = y1 - y0 + g * y1;
  const e = y3 - y0 + h * y3;
  const f = y0;

  return [a, b, c, d, e, f, g, h, 1];
}

function invert3x3(m: number[]): number[] {
  const [a, b, c, d, e, f, g, h, i] = m;
  const c00 = e * i - f * h;
  const c01 = -(d * i - f * g);
  const c02 = d * h - e * g;
  const c10 = -(b * i - c * h);
  const c11 = a * i - c * g;
  const c12 = -(a * h - b * g);
  const c20 = b * f - c * e;
  const c21 = -(a * f - c * d);
  const c22 = a * e - b * d;
  const det = a * c00 + b * c01 + c * c02;
  const invDet = 1 / det;
  return [
    c00 * invDet, c10 * invDet, c20 * invDet,
    c01 * invDet, c11 * invDet, c21 * invDet,
    c02 * invDet, c12 * invDet, c22 * invDet,
  ];
}
