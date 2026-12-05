import { MIN_LINE_LENGTH } from '@/config/GameConfig';
import { getPieceColor, isLineParticipant, pieceMatchesColor, type CellValue } from '@/config/PieceConfig';
import type { Point } from './PathFinder';

export type LineDirection = 'h' | 'v' | 'diagDown' | 'diagUp';

export interface DetectedLine {
  /** Concrete matched color index, or -1 if the entire line consists of wild balls */
  color: number;
  cells: Point[];
  direction: LineDirection;
}

const DIRECTIONS: readonly { dr: number; dc: number; id: LineDirection }[] = [
  { dr: 0, dc: 1, id: 'h' },
  { dr: 1, dc: 0, id: 'v' },
  { dr: 1, dc: 1, id: 'diagDown' },
  { dr: 1, dc: -1, id: 'diagUp' },
];

function getCandidateColors(board: CellValue[][]): number[] {
  const size = board.length;
  const colors = new Set<number>();
  for (let r = 0; r < size; r++) {
    for (let c = 0; c < size; c++) {
      const color = getPieceColor(board[r][c]);
      if (color !== null) colors.add(color);
    }
  }
  return colors.size > 0 ? [...colors] : [0];
}

function sortLineCells(cells: Point[]): Point[] {
  return [...cells].sort((a, b) => (a.row !== b.row ? a.row - b.row : a.col - b.col));
}

/**
 * Detect structured line groups of minLineLength+ same-color balls passing through
 * any of the given check positions. Works on any N×N board (7×7, 8×8, 9×9).
 * Deduplicates identical segments and avoids double-counting all-wild lines across colors.
 */
export function detectLineGroups(
  board: CellValue[][],
  checkPositions: Point[],
  minLineLength: number = MIN_LINE_LENGTH,
): DetectedLine[] {
  const size = board.length;
  if (size <= 0) return [];

  const candidateColors = getCandidateColors(board);
  const seenSegments = new Map<string, DetectedLine>();

  for (const pos of checkPositions) {
    if (pos.row < 0 || pos.row >= size || pos.col < 0 || pos.col >= size) continue;
    const piece = board[pos.row][pos.col];
    if (!isLineParticipant(piece)) continue;

    const ownColor = getPieceColor(piece);
    const colorsToTry = ownColor !== null ? [ownColor] : candidateColors;

    for (const { dr, dc, id } of DIRECTIONS) {
      for (const color of colorsToTry) {
        if (!pieceMatchesColor(piece, color)) continue;
        const line: Point[] = [pos];

        for (let i = 1; i < size; i++) {
          const r = pos.row + dr * i;
          const c = pos.col + dc * i;
          if (r < 0 || r >= size || c < 0 || c >= size) break;
          if (!pieceMatchesColor(board[r][c], color)) break;
          line.push({ row: r, col: c });
        }

        for (let i = 1; i < size; i++) {
          const r = pos.row - dr * i;
          const c = pos.col - dc * i;
          if (r < 0 || r >= size || c < 0 || c >= size) break;
          if (!pieceMatchesColor(board[r][c], color)) break;
          line.push({ row: r, col: c });
        }

        if (line.length >= minLineLength) {
          const sorted = sortLineCells(line);
          const segKey = `${id}|${sorted.map(p => `${p.row},${p.col}`).join(';')}`;
          const hasConcreteColor = sorted.some(p => getPieceColor(board[p.row][p.col]) === color);
          const resolvedColor = hasConcreteColor ? color : -1;

          const existing = seenSegments.get(segKey);
          if (!existing || (existing.color === -1 && resolvedColor !== -1)) {
            seenSegments.set(segKey, {
              color: resolvedColor,
              cells: sorted,
              direction: id,
            });
          }
        }
      }
    }
  }

  return Array.from(seenSegments.values());
}

/**
 * Detect all cells forming minLineLength+ same-color lines passing through checkPositions.
 */
export function detectLines(
  board: CellValue[][],
  checkPositions: Point[],
  minLineLength: number = MIN_LINE_LENGTH,
): Point[] {
  const groups = detectLineGroups(board, checkPositions, minLineLength);
  const toRemove = new Set<string>();
  for (const g of groups) {
    for (const p of g.cells) {
      toRemove.add(`${p.row},${p.col}`);
    }
  }
  return Array.from(toRemove).map(key => {
    const [r, c] = key.split(',').map(Number);
    return { row: r, col: c };
  });
}

/**
 * Full board scan for lines (used after spawning new balls).
 */
export function detectAllLines(
  board: CellValue[][],
  minLineLength: number = MIN_LINE_LENGTH,
): Point[] {
  const size = board.length;
  const allPositions: Point[] = [];
  for (let r = 0; r < size; r++) {
    for (let c = 0; c < size; c++) {
      if (isLineParticipant(board[r][c])) {
        allPositions.push({ row: r, col: c });
      }
    }
  }
  return detectLines(board, allPositions, minLineLength);
}
