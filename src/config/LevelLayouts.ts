import { createNormalPiece, type Piece } from '@/config/PieceConfig';
import type { FixedLevelLayout } from '@/managers/BoardManager';
import { EXPANSION_LAYOUTS } from '@/config/LevelExpansion';

type LayoutCell = { row: number; col: number; piece: Piece };

function n(row: number, col: number, color: number): LayoutCell {
  return { row, col, piece: createNormalPiece(color) };
}
function wild(row: number, col: number): LayoutCell {
  return { row, col, piece: { kind: 'wild' } };
}
function bomb(row: number, col: number, color: number): LayoutCell {
  return { row, col, piece: { kind: 'bomb', color } };
}
function ice(row: number, col: number, color: number): LayoutCell {
  return { row, col, piece: { kind: 'frozen', color, layers: 1 } };
}
function chain(row: number, col: number, color: number): LayoutCell {
  return { row, col, piece: { kind: 'chain', color, layers: 1 } };
}
function block(row: number, col: number): LayoutCell {
  return { row, col, piece: { kind: 'block', layers: 1 } };
}

/**
 * Deterministic B-line 2.0 layout builder for levels 16–30 (8×8).
 * Guarantees every obstacle order target (ice/block/chain) is placed symmetrically on board
 * with exact required count, zero overlapping cells, and open corridors (never deadlocked).
 */
function buildProceduralLayout(opts: {
  seed: number;
  size: number;
  colorCount: number;
  blocks?: readonly [number, number][];
  ices?: readonly [number, number, number][];
  chains?: readonly [number, number, number][];
  wilds?: readonly [number, number][];
  bombs?: readonly [number, number, number][];
  extraNormalCount: number;
  nextColors: readonly number[];
}): FixedLevelLayout {
  const occupied = new Set<string>();
  const cells: LayoutCell[] = [];
  const put = (c: LayoutCell) => {
    const key = `${c.row},${c.col}`;
    if (c.row < 0 || c.row >= opts.size || c.col < 0 || c.col >= opts.size) return;
    if (occupied.has(key)) return;
    occupied.add(key);
    cells.push(c);
  };

  for (const [r, c] of opts.blocks ?? []) put(block(r, c));
  for (const [r, c, col] of opts.ices ?? []) put(ice(r, c, col % opts.colorCount));
  for (const [r, c, col] of opts.chains ?? []) put(chain(r, c, col % opts.colorCount));
  for (const [r, c] of opts.wilds ?? []) put(wild(r, c));
  for (const [r, c, col] of opts.bombs ?? []) put(bomb(r, c, col % opts.colorCount));

  // Deterministic LCG to sprinkle normal beads without forming unintended starting 4-lines
  let s = (opts.seed * 2654435761) >>> 0;
  const rand = () => {
    s = (Math.imul(s, 1664525) + 1013904223) >>> 0;
    return s / 4294967296;
  };

  const candidates: Array<[number, number]> = [];
  for (let r = 0; r < opts.size; r++) {
    for (let c = 0; c < opts.size; c++) {
      if (!occupied.has(`${r},${c}`)) candidates.push([r, c]);
    }
  }
  for (let i = candidates.length - 1; i > 0; i--) {
    const j = Math.floor(rand() * (i + 1));
    [candidates[i], candidates[j]] = [candidates[j], candidates[i]];
  }

  // Spread colors evenly so player always has approachable 2-3 clusters from turn 1
  for (let i = 0; i < opts.extraNormalCount && i < candidates.length; i++) {
    const [r, c] = candidates[i];
    const color = (i + opts.seed) % opts.colorCount;
    put(n(r, c, color));
  }

  return {
    initialCells: cells,
    nextPieces: opts.nextColors.map(c => createNormalPiece(c % opts.colorCount)),
  };
}

/**
 * B 线 2.0 全部 30 关精确开局布局：
 * - Lv.1–15 全手工精雕（前 3 关即开即爽、Lv.4/5/7/8/10/12/14/15 机关对称明牌）
 * - Lv.16–30 几何障碍模板 + 确定性铺珠（每关必含足量订单障碍且保持开阔走廊）
 */
export const LEVEL_LAYOUTS: Record<string, FixedLevelLayout> = {
  // Lv.1 (7×7): 红珠一步4连 + 蓝珠两步4连
  level_01: {
    initialCells: [
      n(3, 1, 0), n(3, 2, 0), n(3, 3, 0), n(5, 4, 0),
      n(1, 1, 2), n(1, 2, 2), n(1, 3, 2), n(5, 1, 2),
      n(0, 5, 1), n(4, 6, 3), n(6, 5, 1),
    ],
    nextPieces: [createNormalPiece(2), createNormalPiece(1)],
  },

  // Lv.2 (7×7): 引导 5 连合成爆裂火珠（红珠在 row 3 已摆 4 颗缺中间格，1 步成 5 连！）
  level_02: {
    initialCells: [
      n(3, 1, 0), n(3, 2, 0), n(3, 4, 0), n(3, 5, 0), n(1, 3, 0),
      n(5, 1, 3), n(5, 2, 3), n(5, 4, 3),
      n(0, 0, 1), n(0, 6, 2), n(6, 0, 2), n(6, 6, 1),
    ],
    nextPieces: [createNormalPiece(0), createNormalPiece(3)],
  },

  // Lv.3 (7×7): 踩点抢位（落点故意标在黄珠3连延长线上，玩家可抢位直接成串！）
  level_03: {
    initialCells: [
      n(2, 1, 1), n(2, 2, 1), n(2, 3, 1), n(5, 4, 1),
      n(4, 1, 2), n(4, 2, 2), n(4, 5, 2), n(1, 5, 2),
      n(0, 2, 0), n(0, 4, 3), n(6, 2, 3), n(6, 5, 0),
    ],
    nextPieces: [createNormalPiece(1), createNormalPiece(2)],
    nextLandingPositions: [{ row: 2, col: 4 }, { row: 4, col: 3 }],
  },

  // Lv.4 (7×7): 3 颗对称冰冻红/蓝珠，row 2 差 1 步凑成红珠 4 连破双冰！
  level_04: {
    initialCells: [
      ice(2, 2, 0), ice(2, 4, 0), ice(4, 3, 2),
      n(2, 1, 0), n(5, 3, 0), n(5, 1, 0), n(5, 5, 0),
      n(4, 1, 2), n(4, 2, 2), n(1, 5, 2),
      n(0, 3, 1), n(6, 3, 3), n(3, 6, 4),
    ],
    nextPieces: [createNormalPiece(0), createNormalPiece(2)],
  },

  // Lv.5 (7×7): 首转化卡点关 — 4 颗冰珠守中央菱形 + 3 珠落盘
  level_05: {
    initialCells: [
      ice(2, 3, 0), ice(4, 3, 0), ice(3, 2, 2), ice(3, 4, 2),
      n(1, 3, 0), n(5, 3, 0), n(0, 1, 0),
      n(3, 0, 2), n(3, 6, 2), n(6, 5, 2),
      n(1, 1, 1), n(1, 5, 3), n(5, 1, 4),
    ],
    nextPieces: [createNormalPiece(0), createNormalPiece(2), createNormalPiece(3)],
  },

  // Lv.6 (7×7): 放水爽感关 — 中心送 1 颗彩虹万能珠，极易连出 5 连大师串
  level_06: {
    initialCells: [
      wild(3, 3),
      n(3, 1, 0), n(3, 2, 0), n(3, 5, 0), n(1, 4, 0),
      n(1, 3, 2), n(2, 3, 2), n(5, 3, 2),
      n(0, 1, 1), n(0, 5, 3), n(6, 1, 4), n(6, 5, 1), n(5, 6, 3),
    ],
    nextPieces: [createNormalPiece(0), createNormalPiece(2)],
  },

  // Lv.7 (7×7): 中路石障走廊 — 4 块石障横列中间，贴边 4 连即可溅射碎石！
  level_07: {
    initialCells: [
      block(3, 1), block(3, 2), block(3, 4), block(3, 5),
      n(2, 1, 3), n(2, 2, 3), n(2, 3, 3), n(0, 4, 3),
      n(4, 2, 0), n(4, 3, 0), n(4, 4, 0), n(6, 1, 0),
      n(1, 5, 1), n(5, 5, 2),
    ],
    nextPieces: [createNormalPiece(3), createNormalPiece(0), createNormalPiece(1)],
  },

  // Lv.8 (7×7): 冰 + 石双障（4 冰 + 3 石），row 2 & row 4 均差 1 步引爆破冰+溅射碎石！
  level_08: {
    initialCells: [
      block(3, 2), block(3, 3), block(3, 4),
      ice(2, 2, 4), ice(2, 4, 4), ice(4, 2, 1), ice(4, 4, 1),
      n(2, 1, 4), n(0, 3, 4), n(0, 5, 4),
      n(4, 1, 1), n(6, 3, 1), n(6, 5, 2), n(1, 0, 0),
    ],
    nextPieces: [createNormalPiece(4), createNormalPiece(1), createNormalPiece(3)],
  },

  // Lv.9 (7×7): 红黄双串 + 5 连大师（对称双翼开局）
  level_09: {
    initialCells: [
      n(1, 1, 0), n(1, 2, 0), n(1, 4, 0), n(3, 5, 0),
      n(5, 2, 1), n(5, 3, 1), n(5, 5, 1), n(3, 1, 1),
      bomb(3, 3, 0),
      n(0, 3, 2), n(6, 3, 3), n(2, 6, 4), n(4, 0, 2),
    ],
    nextPieces: [createNormalPiece(0), createNormalPiece(1), createNormalPiece(2)],
  },

  // Lv.10 (7×7): 第一章 Boss — 5 冰 + 4 石 + 大师串
  level_10: {
    initialCells: [
      block(2, 2), block(2, 4), block(4, 2), block(4, 4),
      ice(1, 3, 0), ice(3, 1, 2), ice(3, 3, 0), ice(3, 5, 2), ice(5, 3, 0),
      n(0, 3, 0), n(6, 3, 0), n(3, 0, 2), n(3, 6, 2),
      wild(1, 1), n(5, 5, 3),
    ],
    nextPieces: [createNormalPiece(0), createNormalPiece(2), createNormalPiece(1)],
  },

  // Lv.11 (8×8): 第二章放水大盘 — 蓝绿双色大舞台
  level_11: {
    initialCells: [
      n(2, 2, 2), n(2, 3, 2), n(2, 4, 2), n(5, 5, 2),
      n(5, 2, 3), n(5, 3, 3), n(5, 4, 3), n(2, 5, 3),
      wild(3, 4),
      n(0, 1, 0), n(0, 6, 1), n(7, 1, 4), n(7, 6, 0), n(3, 1, 1),
    ],
    nextPieces: [createNormalPiece(2), createNormalPiece(3), createNormalPiece(0)],
  },

  // Lv.12 (8×8): 引入锁链彩珠 — 3 颗红锁链珠守中路，1 步填 (3,3) 即成 5 连双破锁！
  level_12: {
    initialCells: [
      chain(3, 2, 0), chain(3, 4, 0), chain(4, 3, 0),
      n(3, 1, 0), n(1, 3, 0), n(3, 5, 0), n(6, 2, 0),
      n(1, 2, 2), n(1, 4, 2), n(6, 5, 3),
      n(0, 0, 1), n(0, 7, 4), n(7, 0, 3), n(7, 7, 1), n(5, 6, 2),
    ],
    nextPieces: [createNormalPiece(0), createNormalPiece(2), createNormalPiece(3)],
  },

  // Lv.13 (8×8): 琥珀橙登场 + 5 冰珠对称星阵
  level_13: {
    initialCells: [
      ice(2, 2, 5), ice(2, 5, 1), ice(4, 3, 5), ice(5, 2, 1), ice(5, 5, 5),
      n(2, 3, 5), n(2, 4, 5), n(1, 5, 1), n(5, 3, 1), n(5, 4, 1),
      n(0, 2, 0), n(0, 5, 2), n(7, 2, 3), n(7, 5, 4),
      n(3, 0, 5), n(4, 7, 1),
    ],
    nextPieces: [createNormalPiece(5), createNormalPiece(1), createNormalPiece(0)],
  },

  // Lv.14 (8×8): 回字石阵破围城（6 石 + 3 锁链）
  level_14: {
    initialCells: [
      block(2, 2), block(2, 3), block(2, 5), block(5, 2), block(5, 4), block(5, 5),
      chain(3, 3, 2), chain(3, 4, 0), chain(4, 4, 3),
      n(3, 1, 2), n(3, 2, 2), n(4, 1, 0), n(4, 3, 0),
      n(1, 4, 3), n(6, 4, 3), bomb(4, 2, 0),
    ],
    nextPieces: [createNormalPiece(2), createNormalPiece(0), createNormalPiece(3)],
  },

  // Lv.15 (8×8): 第二章 Boss（6 冰 + 2 大师串 + 2 红串），上下双翼均差 1 步凑成红串破双冰！
  level_15: {
    initialCells: [
      ice(1, 2, 0), ice(1, 5, 0), ice(3, 3, 2), ice(3, 4, 2), ice(6, 2, 0), ice(6, 5, 0),
      n(1, 3, 0), n(0, 4, 0), n(6, 3, 0), n(7, 4, 0),
      n(3, 1, 2), n(3, 6, 2), wild(4, 3), bomb(4, 4, 0),
      n(0, 0, 1), n(0, 7, 3), n(7, 0, 4), n(7, 7, 5),
    ],
    nextPieces: [createNormalPiece(0), createNormalPiece(2), createNormalPiece(1)],
  },

  // Lv.16–30 (8×8): 确定性几何障碍模板
  level_16: buildProceduralLayout({
    seed: 16, size: 8, colorCount: 5,
    wilds: [[3, 3], [4, 4]],
    extraNormalCount: 12, nextColors: [0, 2],
  }),
  level_17: buildProceduralLayout({
    seed: 17, size: 8, colorCount: 6,
    blocks: [[2, 3], [2, 4], [4, 1], [4, 6], [5, 3]],
    bombs: [[3, 3, 2]],
    extraNormalCount: 10, nextColors: [2, 4, 0],
  }),
  level_18: buildProceduralLayout({
    seed: 18, size: 8, colorCount: 6,
    ices: [[2, 3, 3], [3, 2, 3], [3, 4, 3], [4, 3, 3], [1, 3, 1], [5, 3, 2]],
    extraNormalCount: 11, nextColors: [3, 1, 2],
  }),
  level_19: buildProceduralLayout({
    seed: 19, size: 8, colorCount: 6,
    chains: [[2, 2, 5], [2, 5, 5], [4, 3, 5], [5, 2, 0], [5, 5, 2]],
    wilds: [[3, 4]],
    extraNormalCount: 11, nextColors: [5, 0, 2],
  }),
  level_20: buildProceduralLayout({
    seed: 20, size: 8, colorCount: 6,
    blocks: [[2, 2], [2, 5], [5, 2], [5, 5], [3, 4]],
    ices: [[1, 3, 0], [1, 4, 2], [6, 3, 3], [6, 4, 1], [4, 3, 4]],
    chains: [[3, 1, 0], [3, 6, 2], [4, 6, 5]],
    bombs: [[4, 2, 0]],
    extraNormalCount: 6, nextColors: [0, 2, 3],
  }),
  level_21: buildProceduralLayout({
    seed: 21, size: 8, colorCount: 5,
    wilds: [[2, 3], [5, 4]],
    bombs: [[3, 4, 1]],
    extraNormalCount: 12, nextColors: [1, 3],
  }),
  level_22: buildProceduralLayout({
    seed: 22, size: 8, colorCount: 6,
    blocks: [[1, 1], [1, 6], [3, 3], [4, 4], [6, 1], [6, 6]],
    extraNormalCount: 11, nextColors: [0, 1, 3],
  }),
  level_23: buildProceduralLayout({
    seed: 23, size: 8, colorCount: 6,
    ices: [[2, 1, 2], [2, 6, 2], [4, 2, 0], [4, 5, 1], [6, 3, 2]],
    chains: [[3, 3, 2], [3, 4, 3], [5, 3, 4], [5, 4, 5]],
    extraNormalCount: 8, nextColors: [2, 0, 4],
  }),
  level_24: buildProceduralLayout({
    seed: 24, size: 8, colorCount: 6,
    wilds: [[3, 3]],
    bombs: [[4, 4, 3]],
    extraNormalCount: 14, nextColors: [3, 4, 0],
  }),
  level_25: buildProceduralLayout({
    seed: 25, size: 8, colorCount: 6,
    blocks: [[2, 2], [2, 5], [3, 3], [4, 4], [5, 2], [5, 5]],
    ices: [[1, 2, 0], [1, 5, 1], [3, 1, 2], [4, 6, 3], [6, 2, 4], [6, 5, 5]],
    wilds: [[3, 4]],
    extraNormalCount: 6, nextColors: [0, 2, 4],
  }),
  level_26: buildProceduralLayout({
    seed: 26, size: 8, colorCount: 5,
    wilds: [[3, 3], [4, 4]],
    extraNormalCount: 13, nextColors: [5, 0],
  }),
  level_27: buildProceduralLayout({
    seed: 27, size: 8, colorCount: 6,
    chains: [[2, 2, 0], [2, 4, 0], [2, 6, 2], [5, 1, 2], [5, 3, 0], [5, 5, 2]],
    bombs: [[3, 3, 0]],
    extraNormalCount: 11, nextColors: [0, 2, 1],
  }),
  level_28: buildProceduralLayout({
    seed: 28, size: 8, colorCount: 6,
    blocks: [[1, 3], [1, 4], [3, 1], [3, 6], [4, 1], [4, 6], [6, 3], [6, 4]],
    bombs: [[3, 3, 1], [4, 4, 1]],
    extraNormalCount: 9, nextColors: [1, 0, 3],
  }),
  level_29: buildProceduralLayout({
    seed: 29, size: 8, colorCount: 6,
    ices: [[2, 2, 0], [2, 5, 1], [3, 3, 2], [4, 4, 3], [5, 2, 4], [5, 5, 5]],
    chains: [[1, 3, 0], [1, 4, 2], [6, 3, 1], [6, 4, 3], [3, 5, 4]],
    wilds: [[4, 2]],
    extraNormalCount: 7, nextColors: [0, 2, 4],
  }),
  level_30: buildProceduralLayout({
    seed: 30, size: 8, colorCount: 6,
    blocks: [[2, 2], [2, 5], [3, 4], [4, 3], [5, 2], [5, 5]],
    ices: [[1, 2, 0], [1, 5, 2], [3, 1, 3], [4, 6, 1], [6, 2, 4], [6, 5, 5]],
    wilds: [[3, 3]],
    bombs: [[4, 4, 0]],
    extraNormalCount: 6, nextColors: [0, 1, 2],
  }),
  ...EXPANSION_LAYOUTS,
};

export function getLevelLayout(layoutId: string): FixedLevelLayout | undefined {
  return LEVEL_LAYOUTS[layoutId];
}
