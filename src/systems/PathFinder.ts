import { BOARD_SIZE } from '@/config/GameConfig';
import type { CellValue } from '@/config/PieceConfig';

export interface Point { row: number; col: number; }

export interface BlockagePreview {
  /** Dimmed truncated path from start to the closest reachable doorway/frontier cell (may be [start]). */
  partialPath: Point[];
  /** 1-3 culprit obstacle positions blocking the doorway or frontier toward target. */
  blockers: Point[];
}

const DIRS: readonly [number, number][] = [
  [-1, 0], // 0: up
  [1, 0],  // 1: down
  [0, -1], // 2: left
  [0, 1],  // 3: right
];

/**
 * Shortest-length, minimum-turn pathfinding on the 9x9 grid.
 * Among all shortest orthogonal paths of identical minimum step count, prefers continuing straight
 * (fewer 90-degree corners) so visual route previews form clean L-lines instead of staircases.
 * Returns the path from start to end (inclusive), or null if unreachable.
 */
export function findPath(
  board: CellValue[][],
  start: Point,
  end: Point,
): Point[] | null {
  if (start.row === end.row && start.col === end.col) return [start];
  if (end.row < 0 || end.row >= BOARD_SIZE || end.col < 0 || end.col >= BOARD_SIZE) return null;
  if (board[end.row][end.col] !== null) return null;

  const INF = 1e9;
  // State space: 9 * 9 * 4 = 324 directed states; cost = steps * 100 + turns
  const totalStates = BOARD_SIZE * BOARD_SIZE * 4;
  const bestCost = new Int32Array(totalStates).fill(INF);
  const prevState = new Int32Array(totalStates).fill(-1);

  interface Node { state: number; cost: number; }
  const heap: Node[] = [];

  const push = (state: number, cost: number) => {
    heap.push({ state, cost });
    let i = heap.length - 1;
    while (i > 0) {
      const p = (i - 1) >> 1;
      if (heap[p].cost <= heap[i].cost) break;
      const tmp = heap[p];
      heap[p] = heap[i];
      heap[i] = tmp;
      i = p;
    }
  };

  const pop = (): Node | undefined => {
    if (heap.length === 0) return undefined;
    const top = heap[0];
    const last = heap.pop()!;
    if (heap.length > 0) {
      heap[0] = last;
      let i = 0;
      const n = heap.length;
      while (true) {
        let smallest = i;
        const l = i * 2 + 1;
        const r = l + 1;
        if (l < n && heap[l].cost < heap[smallest].cost) smallest = l;
        if (r < n && heap[r].cost < heap[smallest].cost) smallest = r;
        if (smallest === i) break;
        const tmp = heap[i];
        heap[i] = heap[smallest];
        heap[smallest] = tmp;
        i = smallest;
      }
    }
    return top;
  };

  // Seed initial 1-step neighbors from start (0 turns on first step)
  for (let d = 0; d < 4; d++) {
    const nr = start.row + DIRS[d][0];
    const nc = start.col + DIRS[d][1];
    if (nr < 0 || nr >= BOARD_SIZE || nc < 0 || nc >= BOARD_SIZE) continue;
    if (board[nr][nc] !== null) continue;
    const st = (nr * BOARD_SIZE + nc) * 4 + d;
    bestCost[st] = 100;
    prevState[st] = -1; // came directly from start
    push(st, 100);
  }

  let goalState = -1;
  while (heap.length > 0) {
    const cur = pop()!;
    if (cur.cost > bestCost[cur.state]) continue;

    const cellIdx = cur.state >> 2;
    const dir = cur.state & 3;
    const r = Math.floor(cellIdx / BOARD_SIZE);
    const c = cellIdx % BOARD_SIZE;

    if (r === end.row && c === end.col) {
      goalState = cur.state;
      break;
    }

    for (let nd = 0; nd < 4; nd++) {
      const nr = r + DIRS[nd][0];
      const nc = c + DIRS[nd][1];
      if (nr < 0 || nr >= BOARD_SIZE || nc < 0 || nc >= BOARD_SIZE) continue;
      if (nr === start.row && nc === start.col) continue;
      if (board[nr][nc] !== null) continue;

      const nst = (nr * BOARD_SIZE + nc) * 4 + nd;
      const nextCost = cur.cost + 100 + (nd === dir ? 0 : 1);
      if (nextCost < bestCost[nst]) {
        bestCost[nst] = nextCost;
        prevState[nst] = cur.state;
        push(nst, nextCost);
      }
    }
  }

  if (goalState === -1) return null;

  const path: Point[] = [];
  let st = goalState;
  while (st !== -1) {
    const cellIdx = st >> 2;
    path.push({
      row: Math.floor(cellIdx / BOARD_SIZE),
      col: cellIdx % BOARD_SIZE,
    });
    st = prevState[st];
  }
  path.push({ row: start.row, col: start.col });
  path.reverse();
  return path;
}

/**
 * Diagnoses WHY `target` cannot be reached from `start` and returns:
 *  - `partialPath`: truncated route from `start` to the nearest reachable frontier/doorway cell;
 *  - `blockers`: 1-3 exact obstacle cells pinching off the corridor toward `target`.
 */
export function findBlockagePreview(
  board: CellValue[][],
  start: Point,
  target: Point,
): BlockagePreview {
  const inBounds = (r: number, c: number) => r >= 0 && r < BOARD_SIZE && c >= 0 && c < BOARD_SIZE;
  if (!inBounds(target.row, target.col) || (start.row === target.row && start.col === target.col)) {
    return { partialPath: [start], blockers: [] };
  }

  // 1. Forward flood-fill of all empty cells reachable from `start` (including `start` itself)
  const reachDist = Array.from({ length: BOARD_SIZE }, () => new Int16Array(BOARD_SIZE).fill(-1));
  const reachCells: Point[] = [start];
  reachDist[start.row][start.col] = 0;
  for (let qi = 0; qi < reachCells.length; qi++) {
    const cur = reachCells[qi];
    const nextD = reachDist[cur.row][cur.col] + 1;
    for (const [dr, dc] of DIRS) {
      const nr = cur.row + dr;
      const nc = cur.col + dc;
      if (!inBounds(nr, nc) || reachDist[nr][nc] !== -1) continue;
      if (board[nr][nc] !== null) continue;
      reachDist[nr][nc] = nextD;
      reachCells.push({ row: nr, col: nc });
    }
  }

  // Case A: Player is hovering directly over an occupied cell
  if (board[target.row][target.col] !== null) {
    let bestNear = start;
    let bestScore = Infinity;
    for (const rc of reachCells) {
      const d2 = (rc.row - target.row) ** 2 + (rc.col - target.col) ** 2;
      const score = d2 * 100 + reachDist[rc.row][rc.col];
      if (score < bestScore) {
        bestScore = score;
        bestNear = rc;
      }
    }
    const partialPath = findPath(board, start, bestNear) ?? [start];
    return {
      partialPath,
      blockers: [{ row: target.row, col: target.col }],
    };
  }

  // Case B: `target` is empty, but walled off from `reachCells`.
  // Reverse flood-fill the enclosed empty pocket containing `target` to detect 1-tile doorway pinch blockers!
  const inTargetPocket = Array.from({ length: BOARD_SIZE }, () => new Uint8Array(BOARD_SIZE));
  const pocketQ: Point[] = [target];
  inTargetPocket[target.row][target.col] = 1;
  for (let qi = 0; qi < pocketQ.length; qi++) {
    const cur = pocketQ[qi];
    for (const [dr, dc] of DIRS) {
      const nr = cur.row + dr;
      const nc = cur.col + dc;
      if (!inBounds(nr, nc) || inTargetPocket[nr][nc]) continue;
      if (board[nr][nc] !== null) continue;
      inTargetPocket[nr][nc] = 1;
      pocketQ.push({ row: nr, col: nc });
    }
  }

  // Check for 1-tile doorway blockers touching BOTH `reachCells` and `inTargetPocket`
  const doorwayBlockers: { pt: Point; distToTarget: number; adjDist: number; nearReach: Point }[] = [];
  for (let r = 0; r < BOARD_SIZE; r++) {
    for (let c = 0; c < BOARD_SIZE; c++) {
      if (board[r][c] === null) continue;
      let touchesTargetPocket = false;
      let bestAdjReach: Point | null = null;
      let bestAdjDist = Infinity;
      for (const [dr, dc] of DIRS) {
        const nr = r + dr;
        const nc = c + dc;
        if (!inBounds(nr, nc)) continue;
        if (inTargetPocket[nr][nc]) touchesTargetPocket = true;
        if (reachDist[nr][nc] >= 0) {
          const d = reachDist[nr][nc];
          if (d < bestAdjDist) {
            bestAdjDist = d;
            bestAdjReach = { row: nr, col: nc };
          }
        }
      }
      if (touchesTargetPocket && bestAdjReach) {
        const distToTarget = Math.hypot(r - target.row, c - target.col);
        doorwayBlockers.push({ pt: { row: r, col: c }, distToTarget, adjDist: bestAdjDist, nearReach: bestAdjReach });
      }
    }
  }

  if (doorwayBlockers.length > 0) {
    doorwayBlockers.sort((a, b) => (
      Math.abs(a.distToTarget - b.distToTarget) > 1e-4
        ? a.distToTarget - b.distToTarget
        : a.adjDist - b.adjDist
    ));
    const chosen = doorwayBlockers.slice(0, 2);
    const partialPath = findPath(board, start, chosen[0].nearReach) ?? [start];
    return {
      partialPath,
      blockers: chosen.map((x) => x.pt),
    };
  }

  // Fallback for thicker multi-layer walls: walk to the reachable cell closest to `target`
  // and highlight the 1-2 front-wall obstacles facing `target`.
  let bestNear = start;
  let bestMetric = Infinity;
  for (const rc of reachCells) {
    const d2 = (rc.row - target.row) ** 2 + (rc.col - target.col) ** 2;
    const metric = d2 * 100 + reachDist[rc.row][rc.col];
    if (metric < bestMetric) {
      bestMetric = metric;
      bestNear = rc;
    }
  }

  const vr = target.row - bestNear.row;
  const vc = target.col - bestNear.col;
  const wallCandidates: { pt: Point; align: number }[] = [];
  for (const [dr, dc] of DIRS) {
    const nr = bestNear.row + dr;
    const nc = bestNear.col + dc;
    if (!inBounds(nr, nc) || board[nr][nc] === null) continue;
    const dot = dr * vr + dc * vc;
    if (dot >= 0) {
      wallCandidates.push({ pt: { row: nr, col: nc }, align: dot });
    }
  }
  wallCandidates.sort((a, b) => b.align - a.align);

  const partialPath = findPath(board, start, bestNear) ?? [start];
  return {
    partialPath,
    blockers: wallCandidates.slice(0, 2).map((x) => x.pt),
  };
}
