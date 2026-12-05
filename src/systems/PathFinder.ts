import type { CellValue } from '@/config/PieceConfig';

export interface Point { row: number; col: number; }

const DIRS = [[-1, 0], [1, 0], [0, -1], [0, 1]]; // up, down, left, right

/**
 * BFS pathfinding on an N×N grid (7×7, 8×8, 9×9).
 * Returns the path from start to end (inclusive), or null if unreachable.
 * Only horizontal/vertical moves through empty cells are allowed.
 */
export function findPath(
  board: CellValue[][],
  start: Point,
  end: Point,
): Point[] | null {
  const size = board.length;
  if (size <= 0) return null;
  if (
    start.row < 0 || start.row >= size || start.col < 0 || start.col >= size ||
    end.row < 0 || end.row >= size || end.col < 0 || end.col >= size
  ) {
    return null;
  }
  if (start.row === end.row && start.col === end.col) return [start];
  if (board[end.row][end.col] !== null) return null;

  const visited: boolean[][] = Array.from({ length: size }, () =>
    Array(size).fill(false)
  );
  const parent: (Point | null)[][] = Array.from({ length: size }, () =>
    Array(size).fill(null)
  );

  const queue: Point[] = [start];
  visited[start.row][start.col] = true;

  while (queue.length > 0) {
    const current = queue.shift()!;

    for (const [dr, dc] of DIRS) {
      const nr = current.row + dr;
      const nc = current.col + dc;

      if (nr < 0 || nr >= size || nc < 0 || nc >= size) continue;
      if (visited[nr][nc]) continue;
      if (board[nr][nc] !== null && !(nr === end.row && nc === end.col)) continue;

      visited[nr][nc] = true;
      parent[nr][nc] = current;

      if (nr === end.row && nc === end.col) {
        const path: Point[] = [];
        let p: Point | null = { row: nr, col: nc };
        while (p !== null) {
          path.unshift(p);
          if (p.row === start.row && p.col === start.col) break;
          p = parent[p.row][p.col];
        }
        return path;
      }

      queue.push({ row: nr, col: nc });
    }
  }

  return null;
}
