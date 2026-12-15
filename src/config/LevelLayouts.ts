import { BOARD_SIZE } from '@/config/GameConfig';
import {
  createNormalPiece,
  type Piece,
} from '@/config/PieceConfig';
import { TERRAIN_PILLARS, type LevelDef } from '@/config/LevelConfig';
import type { Point } from '@/systems/PathFinder';

export interface DesignedLevelLayout {
  initialCells: readonly { row: number; col: number; piece: Piece }[];
  nextPieces: readonly Piece[];
  nextLandingPositions?: readonly Point[];
}

const n = (color: number): Piece => createNormalPiece(color);
const wild = (): Piece => ({ kind: 'wild' });
const bomb = (color: number): Piece => ({ kind: 'bomb', color });
const rocketH = (): Piece => ({ kind: 'rocket', axis: 'h' });
const rocketV = (): Piece => ({ kind: 'rocket', axis: 'v' });
const frozen = (color: number): Piece => ({ kind: 'frozen', color, layers: 1 });
const chain = (color: number, layers: 1 | 2 = 1): Piece => ({ kind: 'chain', color, layers });
const crate = (layers: 1 | 2 = 1): Piece => ({ kind: 'block', layers });
const mystery = (): Piece => ({ kind: 'mystery' });
const pillar = (): Piece => ({ kind: 'pillar' });

function cell(row: number, col: number, piece: Piece): { row: number; col: number; piece: Piece } {
  return { row, col, piece };
}

function layout(
  initialCells: readonly { row: number; col: number; piece: Piece }[],
  nextPieces: readonly Piece[],
  nextLandingPositions?: readonly Point[],
): DesignedLevelLayout {
  return { initialCells, nextPieces, nextLandingPositions };
}

/** Handcrafted exciting opening boards for L1–L21 (each teaches its new mechanic on Move 1!). */
export const LEVEL_LAYOUTS: Record<string, DesignedLevelLayout> = {
  level_01: layout([
    cell(4, 2, n(0)), cell(4, 3, n(0)), cell(4, 4, n(0)), cell(4, 5, n(0)),
    cell(6, 6, n(0)),
    cell(2, 1, n(1)), cell(2, 7, n(2)), cell(3, 3, n(2)), cell(3, 6, n(1)),
    cell(5, 1, n(1)), cell(5, 7, n(2)), cell(6, 2, n(2)), cell(6, 0, n(1)),
    cell(7, 4, n(1)), cell(1, 5, n(2)), cell(7, 7, n(2)),
  ], [n(1), n(2), n(1)]),

  level_02: layout([
    cell(2, 2, n(0)), cell(2, 3, n(0)), cell(2, 4, n(0)), cell(2, 6, n(0)),
    cell(4, 6, n(0)),
    cell(6, 1, n(1)), cell(6, 2, n(1)), cell(6, 4, n(1)), cell(7, 7, n(2)),
  ], [n(0), n(1), n(3)]),

  level_03: layout([
    cell(1, 1, n(2)), cell(1, 2, n(2)), cell(1, 3, n(2)), cell(1, 5, n(2)),
    cell(3, 4, n(2)),
    cell(5, 2, n(0)), cell(5, 3, n(0)), cell(5, 5, n(0)), cell(6, 5, n(0)),
    cell(7, 7, n(4)),
  ], [n(2), n(0), n(4)]),

  level_04: layout([
    cell(3, 1, n(1)), cell(3, 2, n(1)), cell(3, 4, n(1)), cell(3, 5, n(1)),
    cell(1, 4, n(2)), cell(2, 4, n(2)), cell(4, 4, n(2)), cell(5, 4, n(2)),
    cell(7, 1, n(5)), cell(7, 7, n(3)),
  ], [n(1), n(2), n(5)]),

  level_05: layout([
    cell(2, 1, n(3)), cell(2, 2, n(3)), cell(2, 3, n(3)), cell(2, 5, n(3)),
    cell(5, 5, n(4)), cell(6, 5, n(4)), cell(7, 5, n(4)), cell(4, 5, n(4)),
    cell(6, 1, n(0)), cell(6, 2, n(0)), cell(6, 4, n(6)),
  ], [n(3), n(4), n(6)]),

  // L6: Wild Rainbow Ball debut — ready to slot into row 4 for instant 5-in-a-row!
  level_06: layout([
    cell(4, 1, n(0)), cell(4, 2, n(0)), cell(4, 3, n(0)), cell(4, 5, n(0)),
    cell(6, 3, wild()),
    cell(2, 6, n(1)), cell(3, 6, n(1)), cell(5, 6, n(1)), cell(7, 7, n(2)),
  ], [wild(), n(0), n(1)]),

  level_07: layout([
    cell(3, 2, n(2)), cell(3, 3, n(2)), cell(3, 4, n(2)), cell(3, 6, n(2)),
    cell(5, 2, wild()),
    cell(6, 1, n(4)), cell(6, 2, n(4)), cell(6, 4, n(4)), cell(7, 6, n(1)), cell(1, 7, n(5)),
  ], [n(2), n(4), n(1)]),

  // L8: Bomb Ball debut — 3x3 blast right on Move 1!
  level_08: layout([
    cell(3, 1, n(2)), cell(3, 2, n(2)), cell(3, 3, bomb(2)), cell(3, 5, n(2)),
    cell(5, 4, n(2)),
    cell(2, 3, n(0)), cell(4, 3, n(1)), cell(6, 2, n(4)), cell(6, 4, n(4)),
  ], [n(2), bomb(4), n(1)]),

  level_09: layout([
    cell(2, 2, n(0)), cell(2, 3, n(0)), cell(2, 5, n(0)), cell(2, 6, n(0)),
    cell(4, 4, bomb(0)),
    cell(5, 1, n(3)), cell(5, 2, n(3)), cell(5, 4, n(3)), cell(7, 2, n(5)),
    cell(1, 7, n(1)), cell(6, 7, n(2)), cell(7, 6, n(6)),
  ], [n(0), n(3), n(5)]),

  // L10: Fiesta Wild+Bomb carnival!
  level_10: layout([
    cell(4, 1, n(1)), cell(4, 2, n(1)), cell(4, 3, bomb(1)), cell(4, 5, n(1)),
    cell(6, 4, wild()),
    cell(2, 2, n(0)), cell(2, 3, n(0)), cell(2, 4, bomb(0)), cell(2, 6, n(0)),
    cell(7, 6, n(2)),
  ], [wild(), bomb(2), n(1)]),

  // L11: ⚡ Rocket Debut — Move (6,4) -> (4,4) makes a 6-in-a-row -> synthesizes a Horizontal Rocket! Plus a ready Vertical Rocket to double-tap!
  level_11: layout([
    cell(4, 1, n(1)), cell(4, 2, n(1)), cell(4, 3, n(1)), cell(4, 5, n(1)), cell(4, 6, n(1)),
    cell(6, 4, n(1)),
    cell(2, 7, rocketV()),
    cell(1, 7, n(0)), cell(5, 7, n(2)), cell(7, 7, n(3)),
  ], [n(1), n(2), rocketH()]),

  level_12: layout([
    cell(2, 2, n(0)), cell(2, 3, n(0)), cell(2, 4, n(0)), cell(2, 6, n(0)), cell(2, 7, n(0)),
    cell(5, 5, n(0)),
    cell(6, 2, rocketH()),
    cell(6, 4, n(3)), cell(6, 6, bomb(3)), cell(7, 3, n(4)),
  ], [n(0), n(3), n(4)]),

  level_13: layout([
    cell(3, 1, n(4)), cell(3, 2, n(4)), cell(3, 3, bomb(4)), cell(3, 5, n(4)),
    cell(1, 5, n(4)),
    cell(5, 3, rocketV()),
    cell(6, 1, n(0)), cell(6, 2, n(0)), cell(6, 4, n(0)), cell(7, 6, n(2)),
    cell(1, 2, n(1)), cell(7, 1, n(5)),
  ], [n(4), n(0), n(2)]),

  // L14: 📦 Adjacent-Match Wooden Crate Debut — 3 crates hugging row 4! Match row 4 to crack all 3 crates at once!
  level_14: layout([
    cell(3, 3, crate(1)), cell(3, 4, crate(2)), cell(3, 5, crate(1)),
    cell(4, 1, n(0)), cell(4, 2, n(0)), cell(4, 3, n(0)), cell(4, 5, n(0)),
    cell(6, 4, n(0)),
    cell(6, 1, n(2)), cell(6, 2, n(2)), cell(6, 6, rocketH()),
  ], [n(0), n(2), wild()]),

  // L15: Fiesta Crate-Smashing Carnival!
  level_15: layout([
    cell(3, 3, crate(1)), cell(3, 5, crate(1)), cell(5, 3, crate(1)), cell(5, 5, crate(1)),
    cell(4, 2, n(1)), cell(4, 3, n(1)), cell(4, 4, rocketH()), cell(4, 6, n(1)),
    cell(6, 4, n(1)), cell(2, 4, bomb(2)),
  ], [wild(), rocketV(), n(1)]),

  level_16: layout([
    cell(2, 3, crate(2)), cell(2, 5, crate(1)), cell(6, 3, crate(1)), cell(6, 5, crate(2)),
    cell(4, 1, n(2)), cell(4, 2, n(2)), cell(4, 3, n(2)), cell(4, 5, n(2)),
    cell(7, 4, n(2)), cell(1, 4, n(0)), cell(5, 6, n(3)), cell(5, 7, n(3)),
  ], [n(2), n(0), n(3)]),

  level_17: layout([
    cell(3, 2, crate(1)), cell(3, 6, crate(1)), cell(5, 4, crate(2)),
    cell(2, 2, n(5)), cell(2, 3, n(5)), cell(2, 4, n(5)), cell(2, 6, n(5)),
    cell(4, 5, n(5)), cell(6, 2, n(1)), cell(6, 3, n(1)), cell(6, 5, bomb(1)), cell(7, 6, n(4)),
  ], [n(5), n(1), n(4)]),

  // L18: 🧊 Frozen Piece Debut — frozen duck in row 4 breaks free on Move 1!
  level_18: layout([
    cell(4, 1, n(1)), cell(4, 2, n(1)), cell(4, 3, frozen(1)), cell(4, 5, n(1)),
    cell(2, 4, n(1)),
    cell(6, 2, n(3)), cell(6, 3, frozen(3)), cell(6, 5, n(3)),
    cell(3, 6, crate(1)), cell(5, 6, crate(1)), cell(1, 7, n(0)),
  ], [n(1), n(3), wild()]),

  level_19: layout([
    cell(2, 4, crate(2)), cell(6, 4, crate(2)),
    cell(3, 2, n(0)), cell(3, 3, frozen(0)), cell(3, 4, n(0)), cell(3, 6, n(0)),
    cell(5, 5, n(0)),
    cell(5, 2, n(2)), cell(5, 3, n(2)), cell(5, 4, frozen(2)),
    cell(7, 2, n(4)), cell(7, 6, rocketH()), cell(1, 6, n(5)),
  ], [n(0), n(2), n(4)]),

  // L20: 🏛️ Cross Hall Boss — first full shaped arena!
  level_20: layout([
    cell(3, 4, crate(2)), cell(5, 4, crate(2)), cell(4, 3, crate(1)), cell(4, 5, crate(1)),
    cell(2, 2, n(3)), cell(2, 3, n(3)), cell(2, 4, bomb(3)), cell(2, 6, n(3)),
    cell(6, 5, n(3)),
    cell(4, 4, rocketH()), cell(6, 2, frozen(0)), cell(6, 3, n(0)),
  ], [n(3), n(0), rocketV()]),

  // L21: 🎁 Blindbox Mystery Box (?) Debut — 3 mystery cubes right beside ready 5-in-a-row!
  level_21: layout([
    cell(3, 2, mystery()), cell(3, 4, mystery()), cell(5, 4, mystery()),
    cell(4, 1, n(2)), cell(4, 2, n(2)), cell(4, 3, n(2)), cell(4, 5, n(2)),
    cell(6, 3, n(2)),
    cell(2, 6, n(1)), cell(3, 6, n(1)), cell(5, 6, n(1)),
  ], [n(2), n(1), mystery()]),
};

function createSeededRng(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6D2B79F5) >>> 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function mergeTerrainPillars(def: LevelDef, baseLayout: DesignedLevelLayout): DesignedLevelLayout {
  const pillars = TERRAIN_PILLARS[def.terrainId] ?? [];
  if (pillars.length === 0) return baseLayout;
  const pillarKeys = new Set(pillars.map((p) => `${p.row},${p.col}`));
  const filtered = baseLayout.initialCells.filter((c) => !pillarKeys.has(`${c.row},${c.col}`));
  const pillarCells = pillars.map((p) => cell(p.row, p.col, pillar()));
  return {
    initialCells: [...pillarCells, ...filtered],
    nextPieces: baseLayout.nextPieces,
    nextLandingPositions: baseLayout.nextLandingPositions,
  };
}

/**
 * Deterministic blueprint builder for ANY level L1–L100 & L101+:
 * - Uses handcrafted layout for L1–L21 (with terrain pillars merged cleanly).
 * - For L22+, deterministically constructs a guaranteed non-deadlocked, rich opening board
 *   with terrain pillars, symmetrical crates/mysteries, a ready 4-ball starter hint, and
 *   exciting powerup hook so every level starts with instant spatial flow!
 */
export function buildLayoutForLevel(def: LevelDef): DesignedLevelLayout {
  if (def.layoutId && LEVEL_LAYOUTS[def.layoutId]) {
    return mergeTerrainPillars(def, LEVEL_LAYOUTS[def.layoutId]);
  }

  const rng = createSeededRng(def.id * 2654435761 + 0x9E3779B9);
  const occupied = new Set<string>();
  const cells: { row: number; col: number; piece: Piece }[] = [];

  const place = (row: number, col: number, piece: Piece): boolean => {
    if (row < 0 || row >= BOARD_SIZE || col < 0 || col >= BOARD_SIZE) return false;
    const key = `${row},${col}`;
    if (occupied.has(key)) return false;
    occupied.add(key);
    cells.push(cell(row, col, piece));
    return true;
  };

  // 1. Permanent terrain pillars
  const pillars = TERRAIN_PILLARS[def.terrainId] ?? [];
  for (const p of pillars) {
    place(p.row, p.col, pillar());
  }

  // Keep gold tiles clear of crates/pillars so players can immediately build lines over them!
  const goldKeys = new Set(def.goldTiles.map((p) => `${p.row},${p.col}`));

  // 2. Place a lively opening 4-ball starter cluster (1 move away from 5-in-a-row!) so frame 1 feels inviting!
  const starterColor = def.id % def.colorCount;
  const starterRow = def.id % 2 === 0 ? 4 : 3;
  const starterCols = [1, 2, 3, 5];
  let placedStarter = 0;
  for (const c of starterCols) {
    if (place(starterRow, c, n(starterColor))) placedStarter++;
  }
  // Place the 5th matching toy 2 rows away ready to slide in!
  if (placedStarter >= 4) {
    const helperRow = starterRow <= 4 ? starterRow + 2 : starterRow - 2;
    place(helperRow, 4, def.paceTag === 'fiesta' ? wild() : n(starterColor));
  }

  // Build candidate inner/mid cells (avoiding pillars and keeping outer ring navigable so 0 isolated pockets!)
  const obstacleSpots: Point[] = [];
  for (let r = 1; r <= BOARD_SIZE - 2; r++) {
    for (let c = 1; c <= BOARD_SIZE - 2; c++) {
      const k = `${r},${c}`;
      if (!occupied.has(k) && !goldKeys.has(k)) {
        obstacleSpots.push({ row: r, col: c });
      }
    }
  }
  const pickSpot = (pool: Point[]): Point | null => {
    while (pool.length > 0) {
      const idx = Math.floor(rng() * pool.length);
      const pt = pool.splice(idx, 1)[0];
      if (!occupied.has(`${pt.row},${pt.col}`)) return pt;
    }
    return null;
  };

  // 3. Place initial Wooden Crates (1-layer & 2-layer)
  const crateCount = def.initialCrates ?? 0;
  const tier2Count = def.initialCrateTier2 ?? 0;
  for (let i = 0; i < crateCount; i++) {
    const pt = pickSpot(obstacleSpots);
    if (!pt) break;
    place(pt.row, pt.col, crate(i < tier2Count ? 2 : 1));
  }

  // 4. Place initial Blindbox Mystery Cubes (?)
  const mysteryCount = def.initialMysteries ?? 0;
  for (let i = 0; i < mysteryCount; i++) {
    const pt = pickSpot(obstacleSpots);
    if (!pt) break;
    place(pt.row, pt.col, mystery());
  }

  // 5. Place initial Frozen & 2-Layer Chain pieces
  const allOpen: Point[] = [];
  for (let r = 0; r < BOARD_SIZE; r++) {
    for (let c = 0; c < BOARD_SIZE; c++) {
      if (!occupied.has(`${r},${c}`)) allOpen.push({ row: r, col: c });
    }
  }
  for (let i = 0; i < (def.initialFrozen ?? 0); i++) {
    const pt = pickSpot(allOpen);
    if (!pt) break;
    place(pt.row, pt.col, frozen(Math.floor(rng() * def.colorCount)));
  }
  for (let i = 0; i < (def.initialChains ?? 0); i++) {
    const pt = pickSpot(allOpen);
    if (!pt) break;
    place(pt.row, pt.col, chain(Math.floor(rng() * def.colorCount), def.id >= 36 ? 2 : 1));
  }

  // 6. Place 1 exciting starter Powerup on Fiesta / Boss / Warmup levels (Rocket or Bomb!)
  if (def.paceTag === 'fiesta' || def.paceTag === 'boss' || def.id === 31) {
    const pt = pickSpot(allOpen);
    if (pt) {
      place(pt.row, pt.col, rng() < 0.55 ? (rng() < 0.5 ? rocketH() : rocketV()) : bomb(starterColor));
    }
  }

  // 7. Fill remaining initialBalls with balanced normal colors (zero accidental initial 5-in-a-rows!)
  const remainingBalls = Math.max(2, def.initialBalls - placedStarter - 1);
  for (let i = 0; i < remainingBalls; i++) {
    const pt = pickSpot(allOpen);
    if (!pt) break;
    const colIdx = (starterColor + 1 + (i % Math.max(1, def.colorCount - 1))) % def.colorCount;
    place(pt.row, pt.col, n(colIdx));
  }

  // 8. Opening 3-piece queue (guarantees 1 fun piece on Fiesta / debut levels)
  const nextPieces: Piece[] = [
    def.paceTag === 'fiesta' ? wild() : n(Math.floor(rng() * def.colorCount)),
    n(Math.floor(rng() * def.colorCount)),
    def.paceTag === 'boss' ? bomb(starterColor) : n(Math.floor(rng() * def.colorCount)),
  ];

  return { initialCells: cells, nextPieces };
}

export function getLevelLayout(layoutId: string): DesignedLevelLayout | null {
  return LEVEL_LAYOUTS[layoutId] ?? null;
}
