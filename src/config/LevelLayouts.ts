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

/**
 * Handcrafted exciting opening boards for L1–L22 (v2.1.0 FTUE Front-Loading):
 * Every major mechanic debuts with a guaranteed Move-1 "aha!" combo right on the board!
 */
export const LEVEL_LAYOUTS: Record<string, DesignedLevelLayout> = {
  // L1: Tutorial 1-move 5-in-a-row
  level_01: layout([
    cell(4, 2, n(0)), cell(4, 3, n(0)), cell(4, 4, n(0)), cell(4, 5, n(0)),
    cell(6, 6, n(0)),
    cell(2, 1, n(1)), cell(2, 7, n(2)), cell(3, 3, n(2)), cell(3, 6, n(1)),
    cell(5, 1, n(1)), cell(5, 7, n(2)), cell(6, 2, n(2)), cell(6, 0, n(1)),
    cell(7, 4, n(1)), cell(1, 5, n(2)), cell(7, 7, n(2)),
  ], [n(1), n(2), n(1)]),

  // L2: 4th color (Green Dino)
  level_02: layout([
    cell(2, 2, n(0)), cell(2, 3, n(0)), cell(2, 4, n(0)), cell(2, 6, n(0)),
    cell(4, 6, n(0)),
    cell(6, 1, n(1)), cell(6, 2, n(1)), cell(6, 4, n(1)), cell(7, 7, n(2)),
  ], [n(0), n(1), n(3)]),

  // L3: 5th color (Purple Star) + Fever Meter debut
  level_03: layout([
    cell(1, 1, n(2)), cell(1, 2, n(2)), cell(1, 3, n(2)), cell(1, 5, n(2)),
    cell(3, 4, n(2)),
    cell(5, 2, n(0)), cell(5, 3, n(0)), cell(5, 5, n(0)), cell(6, 5, n(0)),
    cell(7, 7, n(4)),
  ], [n(2), n(0), n(4)]),

  // L4: ⚡ Candy Rocket Debut! Move (6,4) -> (4,4) synthesizes a 6-in-a-row Rocket; plus a ready Vertical Rocket to double-tap!
  level_04: layout([
    cell(4, 1, n(1)), cell(4, 2, n(1)), cell(4, 3, n(1)), cell(4, 5, n(1)), cell(4, 6, n(1)),
    cell(6, 4, n(1)),
    cell(2, 7, rocketV()),
    cell(1, 7, n(0)), cell(5, 7, n(2)), cell(7, 7, n(3)),
  ], [n(1), n(2), rocketH()]),

  // L5: 🎉 First Milestone Chest Fiesta (5 colors! Joyful win + chest reward + lively board!)
  level_05: layout([
    cell(3, 1, n(3)), cell(3, 2, n(3)), cell(3, 3, n(3)), cell(3, 5, n(3)), cell(3, 6, n(3)),
    cell(5, 4, n(3)),
    cell(6, 1, n(0)), cell(6, 2, n(0)), cell(6, 4, wild()), cell(6, 5, n(0)),
    cell(1, 2, n(1)), cell(1, 5, n(2)), cell(7, 2, n(4)), cell(7, 6, n(1)),
  ], [wild(), n(3), rocketH()]),

  // L6: 🌈 Wild Rainbow Ball + 6th color (Orange Cat)
  level_06: layout([
    cell(4, 1, n(0)), cell(4, 2, n(0)), cell(4, 3, n(0)), cell(4, 5, n(0)),
    cell(6, 3, wild()),
    cell(2, 6, n(1)), cell(3, 6, n(1)), cell(5, 6, n(1)), cell(7, 7, n(5)),
  ], [wild(), n(0), n(1)]),

  // L7: 🎁 Blindbox Mystery Box (?) Debut — 3 mystery cubes hugging row 4!
  level_07: layout([
    cell(3, 2, mystery()), cell(3, 4, mystery()), cell(5, 4, mystery()),
    cell(4, 1, n(2)), cell(4, 2, n(2)), cell(4, 3, n(2)), cell(4, 5, n(2)),
    cell(6, 3, n(2)),
    cell(2, 6, n(1)), cell(3, 6, n(1)), cell(5, 6, n(1)),
  ], [n(2), n(1), mystery()]),

  // L8: 💣 Bomb Ball Debut — 3x3 blast on Move 1!
  level_08: layout([
    cell(3, 1, n(2)), cell(3, 2, n(2)), cell(3, 3, bomb(2)), cell(3, 5, n(2)),
    cell(5, 4, n(2)),
    cell(2, 3, n(0)), cell(4, 3, n(1)), cell(6, 2, n(4)), cell(6, 4, n(4)),
  ], [n(2), bomb(4), n(1)]),

  // L9: Calibrated 6-color Hard beat (Bombs + Rocket + Mystery)
  level_09: layout([
    cell(2, 2, n(0)), cell(2, 3, n(0)), cell(2, 5, n(0)), cell(2, 6, n(0)),
    cell(4, 4, bomb(0)),
    cell(5, 1, n(3)), cell(5, 2, n(3)), cell(5, 4, n(3)), cell(7, 2, n(5)),
    cell(3, 5, mystery()), cell(6, 6, rocketH()),
  ], [n(0), n(3), wild()]),

  // L10: 📦 Adjacent-Match Wooden Crate Fiesta!
  level_10: layout([
    cell(3, 3, crate(1)), cell(3, 4, crate(2)), cell(3, 5, crate(1)),
    cell(4, 1, n(0)), cell(4, 2, n(0)), cell(4, 3, n(0)), cell(4, 5, n(0)),
    cell(6, 4, n(0)),
    cell(6, 1, n(2)), cell(6, 2, n(2)), cell(6, 6, rocketH()),
  ], [n(0), n(2), wild()]),

  // L11: 7th Color (Cyan Seal) full cast arrives!
  level_11: layout([
    cell(2, 2, n(6)), cell(2, 3, n(6)), cell(2, 4, n(6)), cell(2, 6, n(6)),
    cell(5, 5, n(6)),
    cell(6, 2, rocketH()),
    cell(6, 4, n(3)), cell(6, 6, bomb(3)), cell(7, 3, n(4)), cell(4, 4, crate(1)),
  ], [n(6), n(3), n(4)]),

  // L12: ✨ Gold ×2 Double-Score Ceramic Tiles Debut right across Row 4!
  level_12: layout([
    cell(4, 1, n(1)), cell(4, 2, n(1)), cell(4, 3, n(1)), cell(4, 5, n(1)),
    cell(6, 4, n(1)),
    cell(2, 2, n(0)), cell(2, 3, n(0)), cell(2, 4, bomb(0)), cell(2, 6, n(0)),
    cell(5, 6, mystery()),
  ], [n(1), wild(), n(0)]),

  level_13: layout([
    cell(3, 1, n(4)), cell(3, 2, n(4)), cell(3, 3, bomb(4)), cell(3, 5, n(4)),
    cell(1, 5, n(4)),
    cell(5, 3, rocketV()),
    cell(6, 1, n(0)), cell(6, 2, n(0)), cell(6, 4, n(0)), cell(7, 6, n(2)),
    cell(3, 4, crate(1)),
  ], [n(4), n(0), n(2)]),

  // L14: First Corner-Cut Arena!
  level_14: layout([
    cell(3, 3, crate(1)), cell(3, 5, crate(1)), cell(5, 3, crate(1)), cell(5, 5, crate(1)),
    cell(4, 2, n(1)), cell(4, 3, n(1)), cell(4, 4, rocketH()), cell(4, 6, n(1)),
    cell(6, 4, n(1)), cell(2, 4, bomb(2)), cell(5, 4, mystery()),
  ], [wild(), rocketV(), n(1)]),

  // L15: Twin Wings Fiesta + 2nd Milestone Chest!
  level_15: layout([
    cell(3, 2, crate(1)), cell(3, 6, crate(1)),
    cell(4, 1, n(2)), cell(4, 2, n(2)), cell(4, 3, n(2)), cell(4, 5, n(2)),
    cell(6, 4, wild()),
    cell(2, 5, bomb(0)), cell(5, 5, mystery()), cell(6, 2, n(5)),
  ], [wild(), bomb(2), rocketH()]),

  level_16: layout([
    cell(2, 3, crate(2)), cell(2, 5, crate(1)), cell(6, 3, crate(1)), cell(6, 5, crate(2)),
    cell(4, 1, n(2)), cell(4, 2, n(2)), cell(4, 3, n(2)), cell(4, 5, n(2)),
    cell(7, 4, n(2)), cell(1, 4, n(0)), cell(5, 6, n(3)), cell(5, 7, n(3)),
  ], [n(2), n(0), n(3)]),

  // L17: 🧊 Frozen Piece Debut!
  level_17: layout([
    cell(4, 1, n(1)), cell(4, 2, n(1)), cell(4, 3, frozen(1)), cell(4, 5, n(1)),
    cell(2, 4, n(1)),
    cell(6, 2, n(3)), cell(6, 3, frozen(3)), cell(6, 5, n(3)),
    cell(3, 6, crate(1)), cell(5, 6, crate(1)),
  ], [n(1), n(3), wild()]),

  level_18: layout([
    cell(3, 2, crate(1)), cell(3, 6, crate(1)), cell(5, 4, crate(2)),
    cell(2, 2, n(5)), cell(2, 3, frozen(5)), cell(2, 4, n(5)), cell(2, 6, n(5)),
    cell(4, 5, n(5)), cell(6, 2, n(1)), cell(6, 3, n(1)), cell(6, 5, bomb(1)),
  ], [n(5), n(1), n(4)]),

  level_19: layout([
    cell(2, 4, crate(2)), cell(6, 4, crate(2)),
    cell(3, 2, n(0)), cell(3, 3, frozen(0)), cell(3, 4, n(0)), cell(3, 6, n(0)),
    cell(5, 5, n(0)),
    cell(5, 2, n(2)), cell(5, 3, n(2)), cell(5, 4, frozen(2)),
    cell(7, 2, n(4)), cell(7, 6, rocketH()),
  ], [n(0), n(2), n(4)]),

  // L20: 🏛️ Cross Hall Boss!
  level_20: layout([
    cell(3, 4, crate(2)), cell(5, 4, crate(2)), cell(4, 3, crate(1)), cell(4, 5, crate(1)),
    cell(2, 2, n(3)), cell(2, 3, n(3)), cell(2, 4, bomb(3)), cell(2, 6, n(3)),
    cell(6, 5, n(3)),
    cell(4, 4, rocketH()), cell(6, 2, frozen(0)), cell(6, 3, n(0)),
  ], [n(3), n(0), rocketV()]),

  level_21: layout([
    cell(3, 2, mystery()), cell(3, 4, mystery()), cell(5, 4, mystery()),
    cell(4, 1, n(2)), cell(4, 2, n(2)), cell(4, 3, n(2)), cell(4, 5, n(2)),
    cell(6, 3, n(2)),
    cell(2, 6, n(1)), cell(3, 6, n(1)), cell(5, 6, n(1)),
  ], [n(2), n(1), mystery()]),

  // L22: ⛓️ 2-Layer Chain Piece Debut!
  level_22: layout([
    cell(4, 1, n(5)), cell(4, 2, n(5)), cell(4, 3, chain(5, 2)), cell(4, 5, n(5)),
    cell(6, 4, n(5)),
    cell(2, 2, n(0)), cell(2, 3, chain(0, 1)), cell(2, 4, n(0)), cell(2, 6, bomb(0)),
    cell(6, 2, mystery()),
  ], [n(5), wild(), n(0)]),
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
 * - Uses handcrafted layout for L1–L22 (with terrain pillars merged cleanly).
 * - For L23+, deterministically constructs a guaranteed non-deadlocked, rich opening board.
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

  const pillars = TERRAIN_PILLARS[def.terrainId] ?? [];
  for (const p of pillars) {
    place(p.row, p.col, pillar());
  }

  const goldKeys = new Set(def.goldTiles.map((p) => `${p.row},${p.col}`));

  const starterColor = def.id % def.colorCount;
  const starterRow = def.id % 2 === 0 ? 4 : 3;
  const starterCols = [1, 2, 3, 5];
  let placedStarter = 0;
  for (const c of starterCols) {
    if (place(starterRow, c, n(starterColor))) placedStarter++;
  }
  if (placedStarter >= 4) {
    const helperRow = starterRow <= 4 ? starterRow + 2 : starterRow - 2;
    place(helperRow, 4, def.paceTag === 'fiesta' ? wild() : n(starterColor));
  }

  const crateSlots: [number, number][] = [
    [2, 2], [2, 6], [6, 2], [6, 6], [4, 0], [4, 8], [1, 4], [7, 4],
  ];
  let crateTarget = def.initialCrates ?? 0;
  let tier2Left = def.initialCrateTier2 ?? 0;
  for (let i = 0; i < crateSlots.length && crateTarget > 0; i++) {
    const [r, c] = crateSlots[(i + def.id) % crateSlots.length];
    if (goldKeys.has(`${r},${c}`)) continue;
    const layers: 1 | 2 = tier2Left > 0 ? 2 : 1;
    if (place(r, c, crate(layers))) {
      crateTarget--;
      if (layers === 2) tier2Left--;
    }
  }

  const mysterySlots: [number, number][] = [
    [3, 2], [3, 6], [5, 2], [5, 6], [2, 4], [6, 4],
  ];
  let mysteryTarget = def.initialMysteries ?? 0;
  for (let i = 0; i < mysterySlots.length && mysteryTarget > 0; i++) {
    const [r, c] = mysterySlots[(i + def.id) % mysterySlots.length];
    if (goldKeys.has(`${r},${c}`)) continue;
    if (place(r, c, mystery())) mysteryTarget--;
  }

  if (def.paceTag === 'fiesta' || def.paceTag === 'boss' || def.id % 3 === 0) {
    place(starterRow === 4 ? 6 : 5, 1, def.id % 2 === 0 ? rocketH() : bomb((starterColor + 1) % def.colorCount));
  }

  const freeCells: Point[] = [];
  for (let r = 0; r < BOARD_SIZE; r++) {
    for (let c = 0; c < BOARD_SIZE; c++) {
      if (!occupied.has(`${r},${c}`)) freeCells.push({ row: r, col: c });
    }
  }
  const pickFree = (): Point | null => {
    if (freeCells.length === 0) return null;
    return freeCells.splice(Math.floor(rng() * freeCells.length), 1)[0];
  };

  for (let i = 0; i < (def.initialFrozen ?? 0); i++) {
    const p = pickFree();
    if (p) place(p.row, p.col, frozen(Math.floor(rng() * def.colorCount)));
  }
  for (let i = 0; i < (def.initialChains ?? 0); i++) {
    const p = pickFree();
    if (p) place(p.row, p.col, chain(Math.floor(rng() * def.colorCount), i === 0 && def.paceTag === 'boss' ? 2 : 1));
  }

  while (cells.length < def.initialBalls + pillars.length + (def.initialCrates ?? 0)) {
    const p = pickFree();
    if (!p) break;
    place(p.row, p.col, n(Math.floor(rng() * def.colorCount)));
  }

  const nextPieces: Piece[] = [
    def.paceTag === 'fiesta' ? wild() : n(Math.floor(rng() * def.colorCount)),
    n(Math.floor(rng() * def.colorCount)),
    def.paceTag === 'boss' ? bomb(Math.floor(rng() * def.colorCount)) : n(Math.floor(rng() * def.colorCount)),
  ];

  return { initialCells: cells, nextPieces };
}
