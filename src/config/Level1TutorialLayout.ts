import { createNormalPiece, type Piece } from '@/config/PieceConfig';
import type { Point } from '@/systems/PathFinder';

export interface Level1TutorialCell {
  row: number;
  col: number;
  piece: Piece;
}

export interface Level1TutorialLayout {
  initialCells: readonly Level1TutorialCell[];
  nextPieces: readonly [Piece, Piece];
  nextLandingPositions: readonly [Point, Point];
  source: Point;
  target: Point;
}

/**
 * B 线 2.0 第 1 关（7×7 · 4 连穿串）教程棋盘：
 * - 1 步秒懂：把红珠从 (5,4) 移到 (3,4)，立刻完成横排 (3,1)-(3,4) 红玛瑙 4 连穿串！
 * - 蓝珠也在第 1 行做好 3 连伏笔，第 2 步就能再穿一串蓝晶手串，30 秒爽快首通！
 */
export const LEVEL1_TUTORIAL_LAYOUT: Level1TutorialLayout = {
  initialCells: [
    // Ready-to-finish 4-red horizontal bracelet bead #1 at row 3
    { row: 3, col: 1, piece: createNormalPiece(0) },
    { row: 3, col: 2, piece: createNormalPiece(0) },
    { row: 3, col: 3, piece: createNormalPiece(0) },
    { row: 5, col: 4, piece: createNormalPiece(0) }, // source -> move to (3,4)!

    // Ready-to-finish 4-blue bracelet bead #2 at row 1
    { row: 1, col: 1, piece: createNormalPiece(2) },
    { row: 1, col: 2, piece: createNormalPiece(2) },
    { row: 1, col: 3, piece: createNormalPiece(2) },
    { row: 5, col: 1, piece: createNormalPiece(2) },

    // Follow-up red beads ready for bead #3
    { row: 6, col: 2, piece: createNormalPiece(0) },
    { row: 6, col: 3, piece: createNormalPiece(0) },
    { row: 4, col: 6, piece: createNormalPiece(0) },
    { row: 0, col: 5, piece: createNormalPiece(1) },
  ],
  nextPieces: [
    createNormalPiece(0),
    createNormalPiece(2),
  ],
  nextLandingPositions: [
    { row: 0, col: 0 },
    { row: 6, col: 0 },
  ],
  source: { row: 5, col: 4 },
  target: { row: 3, col: 4 },
};
