/**
 * 100-Level Campaign + Infinite Master Topology & 3-Tier Bot Calibration Simulator
 * Runs against the EXACT live game engine (BoardManager + LevelConfig + LevelLayouts + PathFinder).
 */
import { BOARD_SIZE } from '@/config/GameConfig';
import {
  getLevelDef,
  TERRAIN_PILLARS,
  type LevelDef,
  type TerrainId,
} from '@/config/LevelConfig';
import { buildLayoutForLevel } from '@/config/LevelLayouts';
import {
  getPieceColor,
  isBlockPiece,
  isMovablePiece,
  isMysteryPiece,
  isPillarPiece,
  isRocketPiece,
  type Piece,
} from '@/config/PieceConfig';
import { BoardManager } from '@/managers/BoardManager';
import { detectLineDetails } from '@/systems/LineDetector';
import type { Point } from '@/systems/PathFinder';

const ORTHO: readonly [number, number][] = [
  [-1, 0], [1, 0], [0, -1], [0, 1],
];
const LINE_DIRS: readonly [number, number][] = [
  [0, 1], [1, 0], [1, 1], [1, -1],
];

// ── 1. Topology & Layout Integrity Audit (L1..L110) ──────────────────────────
function auditTopology(): void {
  let errors = 0;

  for (const [terrainId, pillars] of Object.entries(TERRAIN_PILLARS) as [TerrainId, readonly Point[]][]) {
    const pillarSet = new Set(pillars.map((p) => `${p.row},${p.col}`));
    const playable: Point[] = [];
    for (let r = 0; r < BOARD_SIZE; r++) {
      for (let c = 0; c < BOARD_SIZE; c++) {
        if (!pillarSet.has(`${r},${c}`)) playable.push({ row: r, col: c });
      }
    }
    const visited = new Set<string>();
    const q: Point[] = [playable[0]];
    visited.add(`${playable[0].row},${playable[0].col}`);
    while (q.length > 0) {
      const cur = q.shift()!;
      for (const [dr, dc] of ORTHO) {
        const nr = cur.row + dr;
        const nc = cur.col + dc;
        if (nr < 0 || nr >= BOARD_SIZE || nc < 0 || nc >= BOARD_SIZE) continue;
        const k = `${nr},${nc}`;
        if (pillarSet.has(k) || visited.has(k)) continue;
        visited.add(k);
        q.push({ row: nr, col: nc });
      }
    }
    if (visited.size !== playable.length) {
      console.error(`[FAIL] Terrain "${terrainId}" disconnected! reachable=${visited.size} / playable=${playable.length}`);
      errors++;
    }
  }

  for (let id = 1; id <= 110; id++) {
    const def = getLevelDef(id);
    const layout = buildLayoutForLevel(def);
    const seen = new Set<string>();
    const pillarSet = new Set(TERRAIN_PILLARS[def.terrainId].map((p) => `${p.row},${p.col}`));

    for (const g of def.goldTiles) {
      if (pillarSet.has(`${g.row},${g.col}`)) {
        console.error(`[FAIL] L${id} goldTile (${g.row},${g.col}) overlaps pillar!`);
        errors++;
      }
    }
    for (const cell of layout.initialCells) {
      const k = `${cell.row},${cell.col}`;
      if (cell.row < 0 || cell.row >= BOARD_SIZE || cell.col < 0 || cell.col >= BOARD_SIZE) {
        console.error(`[FAIL] L${id} out-of-bounds cell ${k}`);
        errors++;
      }
      if (seen.has(k)) {
        console.error(`[FAIL] L${id} duplicate initial cell ${k}`);
        errors++;
      }
      seen.add(k);
    }
    const emptyAtStart = BOARD_SIZE * BOARD_SIZE - seen.size;
    if (emptyAtStart < 38) {
      console.error(`[FAIL] L${id} too cramped on turn 1: empty=${emptyAtStart}`);
      errors++;
    }
  }

  if (errors > 0) {
    throw new Error(`Topology audit failed with ${errors} errors!`);
  }
  console.log('[OK] Topology & Layout Audit PASSED for all 6 terrains and L1..L110 (0 isolated pockets, 0 overlaps).');
}

// ── 2. Fast Connected-Component Reachability for Bot Move Search ─────────────
function getReachableEmptyCells(from: Point): Point[] {
  const grid = BoardManager.grid;
  const visited = Array.from({ length: BOARD_SIZE }, () => new Uint8Array(BOARD_SIZE));
  const q: Point[] = [from];
  visited[from.row][from.col] = 1;
  const out: Point[] = [];
  let head = 0;
  while (head < q.length) {
    const cur = q[head++];
    for (const [dr, dc] of ORTHO) {
      const nr = cur.row + dr;
      const nc = cur.col + dc;
      if (nr < 0 || nr >= BOARD_SIZE || nc < 0 || nc >= BOARD_SIZE) continue;
      if (visited[nr][nc]) continue;
      if (grid[nr][nc] !== null) continue;
      visited[nr][nc] = 1;
      const pt = { row: nr, col: nc };
      out.push(pt);
      q.push(pt);
    }
  }
  return out;
}

function scorePlacement(grid: (Piece | null)[][], from: Point, to: Point, piece: Piece, smart: boolean): number {
  const savedFrom = grid[from.row][from.col];
  grid[from.row][from.col] = null;
  grid[to.row][to.col] = piece;

  const details = detectLineDetails(grid, [to]);
  let score = 0;

  if (details.cells.length > 0) {
    score = 10000 + details.cells.length * 160;
    if (smart) {
      if (details.maxLineLength >= 7 || details.lineCount >= 2) score += 900;
      else if (details.maxLineLength === 6) score += 600;
      for (const p of details.cells) {
        if (BoardManager.isGoldTile(p.row, p.col)) score += 380;
        const c = grid[p.row][p.col];
        if (c && (c.kind === 'bomb' || c.kind === 'rocket')) score += 450;
        for (const [dr, dc] of ORTHO) {
          const nr = p.row + dr;
          const nc = p.col + dc;
          const adj = grid[nr]?.[nc];
          if (adj && (isBlockPiece(adj) || isMysteryPiece(adj))) score += 220;
        }
      }
    }
  } else {
    const pColor = getPieceColor(piece);
    const isWildLike = piece.kind === 'wild' || piece.kind === 'rocket';
    let bestRun = 1;
    let totalRunScore = 0;
    for (const [dr, dc] of LINE_DIRS) {
      let len = 1;
      let openEnds = 0;
      for (const sign of [-1, 1]) {
        let r = to.row + dr * sign;
        let c = to.col + dc * sign;
        while (r >= 0 && r < BOARD_SIZE && c >= 0 && c < BOARD_SIZE) {
          const cell = grid[r][c];
          if (!cell) { openEnds++; break; }
          const cc = getPieceColor(cell);
          if (isWildLike || cell.kind === 'wild' || cell.kind === 'rocket' || (pColor !== null && cc === pColor)) {
            len++;
          } else {
            break;
          }
          r += dr * sign;
          c += dc * sign;
        }
      }
      if (len > bestRun) bestRun = len;
      if (len === 4) totalRunScore += openEnds > 0 ? 220 : 60;
      else if (len === 3) totalRunScore += openEnds > 0 ? 55 : 18;
      else if (len === 2) totalRunScore += openEnds > 0 ? 14 : 4;
    }
    score = totalRunScore;
    if (smart) {
      if (BoardManager.isGoldTile(to.row, to.col) && bestRun >= 3) score += 35;
      // Avoid dismantling an existing 3- or 4-run at `from` unless moving into a stronger line
      let fromBestRun = 1;
      for (const [dr, dc] of LINE_DIRS) {
        let len = 1;
        for (const sign of [-1, 1]) {
          let r = from.row + dr * sign;
          let c = from.col + dc * sign;
          while (r >= 0 && r < BOARD_SIZE && c >= 0 && c < BOARD_SIZE) {
            const cell = grid[r][c];
            if (cell && pColor !== null && (getPieceColor(cell) === pColor || cell.kind === 'wild')) {
              len++;
              r += dr * sign;
              c += dc * sign;
            } else {
              break;
            }
          }
        }
        if (len > fromBestRun) fromBestRun = len;
      }
      if (fromBestRun >= 4) score -= 200;
      else if (fromBestRun === 3) score -= 50;
      else if (fromBestRun === 2) score -= 12;
      // Reward parking adjacent to crates/mystery boxes so future lines crack them
      for (const [dr, dc] of ORTHO) {
        const adj = grid[to.row + dr]?.[to.col + dc];
        if (adj && (isBlockPiece(adj) || isMysteryPiece(adj))) score += 10;
      }
    }
  }

  grid[to.row][to.col] = null;
  grid[from.row][from.col] = savedFrom;
  return score;
}

type BotTier = 'casual' | 'smart' | 'smart_1prop';

interface TrialResult {
  won: boolean;
  moves: number;
  score: number;
  rocketsFired: number;
  synthCount: number;
}

function simulateLevelOnce(def: LevelDef, tier: BotTier, seedOffset: number): TrialResult {
  const layout = buildLayoutForLevel(def);
  BoardManager.initLevelWithLayout(
    {
      colorCount: def.colorCount,
      initialBalls: def.initialBalls,
      ballsPerTurn: def.ballsPerTurn,
      noSpawnThreshold: def.noSpawnThreshold,
      wildBallChance: def.wildBallChance,
      bombBallChance: def.bombBallChance,
      rocketBallChance: def.rocketBallChance,
      frozenBallChance: def.frozenBallChance,
      chainBallChance: def.chainBallChance,
      blockChance: def.blockChance,
      mysteryChance: def.mysteryChance,
      enableSynthesis: def.enableSynthesis,
      enableFever: def.id >= 3,
      mercyBias: def.id <= 8 ? 0.42 : (def.paceTag !== 'boss' ? 0.25 : 0),
      goldTiles: def.goldTiles,
      guaranteedInitialPieces: def.guaranteedInitialPieces,
      guaranteedNextPieces: def.guaranteedNextPieces,
      rngSeed: def.id * 9973 + seedOffset * 131 + 17,
    },
    layout,
  );

  const smart = tier !== 'casual';
  let propRemaining = tier === 'smart_1prop' ? 1 : 0;
  let rocketsFired = 0;
  let synthCount = 0;
  const MAX_MOVES = 220;

  for (let move = 0; move < MAX_MOVES; move++) {
    if (BoardManager.score >= def.targetScore) {
      return { won: true, moves: BoardManager.stepsUsed, score: BoardManager.score, rocketsFired, synthCount };
    }
    if (BoardManager.gameOver) {
      return { won: false, moves: BoardManager.stepsUsed, score: BoardManager.score, rocketsFired, synthCount };
    }

    const empty = BoardManager.getEmptyCells();
    if (empty.length === 0) break;

    // 1. Emergency 1-prop rescue for T3 Bot when space gets tight (empty <= 10)
    if (propRemaining > 0 && empty.length <= 10) {
      propRemaining--;
      // Pick row/col intersection with most pieces (Mallet CrossClear)
      let bestPos: Point = { row: 4, col: 4 };
      let bestHits = -1;
      for (let r = 0; r < BOARD_SIZE; r++) {
        for (let c = 0; c < BOARD_SIZE; c++) {
          let hits = 0;
          for (let i = 0; i < BOARD_SIZE; i++) {
            const p1 = BoardManager.grid[r][i];
            const p2 = BoardManager.grid[i][c];
            if (p1 && !isPillarPiece(p1)) hits++;
            if (i !== r && p2 && !isPillarPiece(p2)) hits++;
          }
          if (hits > bestHits) { bestHits = hits; bestPos = { row: r, col: c }; }
        }
      }
      BoardManager.clearCrossAt(bestPos);
      continue;
    }

    // 2. Check if double-tapping a Rocket is awesome right now
    let bestRocket: { pos: Point; hits: number } | null = null;
    for (let r = 0; r < BOARD_SIZE; r++) {
      for (let c = 0; c < BOARD_SIZE; c++) {
        const cell = BoardManager.grid[r][c];
        if (cell && isRocketPiece(cell)) {
          let hits = 0;
          for (let i = 0; i < BOARD_SIZE; i++) {
            const t = cell.axis === 'h' ? BoardManager.grid[r][i] : BoardManager.grid[i][c];
            if (t && !isPillarPiece(t)) hits++;
          }
          if (!bestRocket || hits > bestRocket.hits) {
            bestRocket = { pos: { row: r, col: c }, hits };
          }
        }
      }
    }
    if (bestRocket && (bestRocket.hits >= 4 || empty.length <= 16)) {
      const res = BoardManager.activateRocketAt(bestRocket.pos);
      if (res.activated) {
        rocketsFired++;
        continue;
      }
    }

    // 3. Evaluate movable pieces -> reachable empty cells
    const movables: { pos: Point; piece: Piece }[] = [];
    for (let r = 0; r < BOARD_SIZE; r++) {
      for (let c = 0; c < BOARD_SIZE; c++) {
        const cell = BoardManager.grid[r][c];
        if (cell && isMovablePiece(cell)) {
          movables.push({ pos: { row: r, col: c }, piece: cell });
        }
      }
    }
    if (movables.length === 0) break;

    let bestMove: { from: Point; to: Point; score: number } | null = null;
    for (const m of movables) {
      const targets = getReachableEmptyCells(m.pos);
      for (const to of targets) {
        let s = scorePlacement(BoardManager.grid, m.pos, to, m.piece, smart);
        if (!smart) {
          // Casual noise so casual players occasionally miss optimal setup
          s += ((m.pos.row * 7 + to.col * 13 + move * 5) % 40) - 20;
        }
        if (!bestMove || s > bestMove.score) {
          bestMove = { from: m.pos, to, score: s };
        }
      }
    }

    if (!bestMove) break;
    const res = BoardManager.moveBall(bestMove.from, bestMove.to);
    if (res.synthesizedPiece) synthCount++;
  }

  return {
    won: BoardManager.score >= def.targetScore,
    moves: BoardManager.stepsUsed,
    score: BoardManager.score,
    rocketsFired,
    synthCount,
  };
}

function median(arr: number[]): number {
  if (arr.length === 0) return 0;
  const s = [...arr].sort((a, b) => a - b);
  return s[Math.floor(s.length / 2)];
}

function runCalibration(): void {
  auditTopology();

  const sampleLevels = [
    1, 2, 3, 5, 6, 8, 9, 10, 11, 13, 14, 15, 18, 19, 20, 21,
    23, 24, 25, 31, 34, 36, 39, 53, 54, 60, 74, 80, 93, 99, 100, 105,
  ];
  const TRIALS = 12;

  console.log('\nLvl | Pace   | Colors | Target | Terrain       | Gold | T1 Casual | T2 Smart  | T3 +1Prop | MedMoves | AvgSynth');
  console.log('----+--------+--------+--------+---------------+------+-----------+-----------+-----------+----------+---------');

  const warnings: string[] = [];
  for (const id of sampleLevels) {
    const def = getLevelDef(id);
    const rCasual: TrialResult[] = [];
    const rSmart: TrialResult[] = [];
    const rProp: TrialResult[] = [];

    for (let t = 0; t < TRIALS; t++) {
      rCasual.push(simulateLevelOnce(def, 'casual', t));
      rSmart.push(simulateLevelOnce(def, 'smart', t));
      rProp.push(simulateLevelOnce(def, 'smart_1prop', t));
    }

    const wr = (list: TrialResult[]) => Math.round((list.filter((x) => x.won).length / list.length) * 100);
    const wrC = wr(rCasual);
    const wrS = wr(rSmart);
    const wrP = wr(rProp);
    const wonMoves = rSmart.filter((x) => x.won).map((x) => x.moves);
    const medM = wonMoves.length > 0 ? median(wonMoves) : median(rSmart.map((x) => x.moves));
    const avgSynth = (rSmart.reduce((a, b) => a + b.synthCount, 0) / rSmart.length).toFixed(1);

    console.log(
      `L${String(id).padStart(3)}| ${def.paceTag.padEnd(6)} | ${String(def.colorCount).padStart(6)} | ${String(def.targetScore).padStart(6)} | ${def.terrainId.padEnd(13)} | ${String(def.goldTiles.length).padStart(4)} | ${String(wrC).padStart(7)}%  | ${String(wrS).padStart(7)}%  | ${String(wrP).padStart(7)}%  | ${String(medM).padStart(8)} | ${avgSynth.padStart(7)}`,
    );

    if (id <= 10 && wrS < 85) warnings.push(`FTUE L${id} Smart WR=${wrS}% (<85%)`);
    if (wrP < 40) warnings.push(`Hard wall L${id} Smart+1Prop WR=${wrP}% (<40%)`);
    if (medM > 95) warnings.push(`Grindy L${id} medianMoves=${medM} (>95)`);
  }

  console.log('\nWarnings:', warnings.length === 0 ? 'NONE (all levels within commercial sawtooth band!)' : warnings.join('; '));
}

runCalibration();
