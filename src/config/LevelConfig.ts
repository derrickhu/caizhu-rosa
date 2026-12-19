import type { PieceSpawnKind } from '@/config/PieceConfig';
import type { Point } from '@/systems/PathFinder';

export type LevelPaceTag = 'ftue' | 'warmup' | 'flow' | 'hard' | 'boss' | 'fiesta';
export type TerrainId = 'open' | 'corner_cut' | 'cross_hall' | 'center_island' | 'twin_wings' | 'courtyard';

export interface LevelDef {
  id: number;
  chapter: number;
  chapterName: string;
  paceTag: LevelPaceTag;
  colorCount: number;
  /** Single crisp score goal — reaching targetScore clears the level immediately! */
  targetScore: number;
  initialBalls: number;
  ballsPerTurn: number;
  noSpawnThreshold: number;
  /** 6-in-a-row synthesizes Candy Rocket & 7+/cross synthesizes Wild (enabled from Level 4!) */
  enableSynthesis: boolean;
  /** Shaped board pillar terrain */
  terrainId: TerrainId;
  /** Gold ×2 double-score ceramic tile positions */
  goldTiles: readonly Point[];
  wildBallChance?: number;
  bombBallChance?: number;
  rocketBallChance?: number;
  frozenBallChance?: number;
  chainBallChance?: number;
  blockChance?: number;
  mysteryChance?: number;
  guaranteedInitialPieces?: readonly PieceSpawnKind[];
  guaranteedNextPieces?: readonly PieceSpawnKind[];
  /** Handcrafted opening layout id (L1–L22) or undefined to use deterministic seeded blueprint */
  layoutId?: string;
  /** Extra initial obstacles injected by deterministic blueprint for L23+ */
  initialCrates?: number;
  initialCrateTier2?: number;
  initialMysteries?: number;
  initialFrozen?: number;
  initialChains?: number;
  /** Milestone chest cadence (Plan A): L5 first chest, then every 10 levels (L15, L25, L35...)! */
  hasMilestoneChest: boolean;
}

export interface MilestoneChestProgress {
  isMilestone: boolean;
  /** 1-based chest sequence (1 = L5, 2 = L15, 3 = L25, ...) */
  chestIndex: number;
  /** Completed steps in the current cycle (1..cycleTotal) */
  stepNow: number;
  /** Steps before clearing this level (0..cycleTotal-1) */
  stepPrev: number;
  /** Cycle length: 5 for L1–L5 FTUE hook, 10 for L6+ to protect IAA prop monetization */
  cycleTotal: number;
  /** Levels remaining until the next chest (0 on milestone level) */
  remaining: number;
  /** Target level id of the current cycle's chest */
  nextChestLevel: number;
}

export function isMilestoneChestLevel(levelId: number): boolean {
  const id = Math.max(1, Math.floor(levelId || 1));
  return id === 5 || (id >= 15 && (id - 5) % 10 === 0);
}

export function getMilestoneChestProgress(levelId: number): MilestoneChestProgress {
  const id = Math.max(1, Math.floor(levelId || 1));
  if (id <= 5) {
    return {
      isMilestone: id === 5,
      chestIndex: 1,
      stepNow: id,
      stepPrev: id - 1,
      cycleTotal: 5,
      remaining: 5 - id,
      nextChestLevel: 5,
    };
  }
  const offset = id - 5;
  const cycleIdx = Math.floor((offset - 1) / 10);
  const stepNow = ((offset - 1) % 10) + 1;
  return {
    isMilestone: stepNow === 10,
    chestIndex: cycleIdx + 2,
    stepNow,
    stepPrev: stepNow - 1,
    cycleTotal: 10,
    remaining: 10 - stepNow,
    nextChestLevel: 15 + cycleIdx * 10,
  };
}

export const CAMPAIGN_LEVEL_COUNT = 100;
/** Legacy export alias for backward compatibility with RankManager / GM */
export const TOTAL_LEVELS = CAMPAIGN_LEVEL_COUNT;

const CHAPTER_NAMES: readonly string[] = [
  '潮玩初见',
  '鎏金奇遇',
  '双翼走廊',
  '盲盒秘境',
  '十字大厅',
  '星耀展台',
  '中心环岛',
  '庭院迷阵',
  '大师试炼',
  '传奇潮玩',
];

export const TERRAIN_PILLARS: Record<TerrainId, readonly Point[]> = {
  open: [],
  corner_cut: [
    { row: 0, col: 0 }, { row: 0, col: 8 },
    { row: 8, col: 0 }, { row: 8, col: 8 },
  ],
  cross_hall: [
    { row: 0, col: 0 }, { row: 0, col: 1 }, { row: 1, col: 0 },
    { row: 0, col: 7 }, { row: 0, col: 8 }, { row: 1, col: 8 },
    { row: 7, col: 0 }, { row: 8, col: 0 }, { row: 8, col: 1 },
    { row: 7, col: 8 }, { row: 8, col: 7 }, { row: 8, col: 8 },
  ],
  center_island: [
    { row: 4, col: 3 }, { row: 4, col: 5 },
  ],
  twin_wings: [
    { row: 0, col: 4 }, { row: 1, col: 4 },
    { row: 7, col: 4 }, { row: 8, col: 4 },
  ],
  courtyard: [
    { row: 2, col: 2 }, { row: 2, col: 6 },
    { row: 6, col: 2 }, { row: 6, col: 6 },
  ],
};

export const GOLD_TILE_PATTERNS: readonly (readonly Point[])[] = [
  [{ row: 4, col: 3 }, { row: 4, col: 4 }, { row: 4, col: 5 }],
  [{ row: 3, col: 4 }, { row: 4, col: 4 }, { row: 5, col: 4 }],
  [{ row: 2, col: 4 }, { row: 4, col: 2 }, { row: 4, col: 6 }, { row: 6, col: 4 }],
  [{ row: 3, col: 3 }, { row: 3, col: 5 }, { row: 5, col: 3 }, { row: 5, col: 5 }],
  [{ row: 4, col: 2 }, { row: 4, col: 4 }, { row: 4, col: 6 }],
];

function getChapterMeta(id: number): { chapter: number; chapterName: string } {
  const chapter = Math.floor((id - 1) / 10) + 1;
  if (chapter <= CHAPTER_NAMES.length) {
    return { chapter, chapterName: CHAPTER_NAMES[chapter - 1] };
  }
  return { chapter, chapterName: `大师赛季 ${chapter - CHAPTER_NAMES.length}` };
}

/**
 * Curated handcrafted levels L1–L22 (v2.1.0 FTUE Excellence Overhaul):
 * - Signature thrills front-loaded inside the golden first 15 minutes (L4 Rockets, L7 Mystery Boxes, L8 Bombs, L10 Crates, L12 Gold ×2!)
 * - L5 milestone chest stays joyful 5-color fiesta (Smart WR >= 95%, ZERO early cliff!)
 * - L9 Hard check calibrated cleanly to 6 colors with bombs/mysteries/synthesis (NO 33% wall!)
 */
const HANDCRAFTED_EARLY: readonly Omit<LevelDef, 'chapter' | 'chapterName' | 'hasMilestoneChest'>[] = [
  // ── Ch 1: 潮玩初见 (L1–L10) ──
  { id: 1,  paceTag: 'ftue',   colorCount: 3, targetScore: 30,  initialBalls: 16, ballsPerTurn: 3, noSpawnThreshold: 12, enableSynthesis: false, terrainId: 'open', goldTiles: [], layoutId: 'level_01' },
  { id: 2,  paceTag: 'warmup', colorCount: 4, targetScore: 45,  initialBalls: 9,  ballsPerTurn: 3, noSpawnThreshold: 12, enableSynthesis: false, terrainId: 'open', goldTiles: [], layoutId: 'level_02' },
  { id: 3,  paceTag: 'flow',   colorCount: 5, targetScore: 60,  initialBalls: 10, ballsPerTurn: 3, noSpawnThreshold: 12, enableSynthesis: false, terrainId: 'open', goldTiles: [], layoutId: 'level_03' },
  { id: 4,  paceTag: 'warmup', colorCount: 5, targetScore: 75,  initialBalls: 10, ballsPerTurn: 3, noSpawnThreshold: 12, enableSynthesis: true,  terrainId: 'open', goldTiles: [], rocketBallChance: 0.055, layoutId: 'level_04' },
  { id: 5,  paceTag: 'fiesta', colorCount: 5, targetScore: 85,  initialBalls: 10, ballsPerTurn: 3, noSpawnThreshold: 12, enableSynthesis: true,  terrainId: 'open', goldTiles: [], wildBallChance: 0.085, rocketBallChance: 0.06, layoutId: 'level_05' },
  { id: 6,  paceTag: 'warmup', colorCount: 6, targetScore: 95,  initialBalls: 9,  ballsPerTurn: 3, noSpawnThreshold: 12, enableSynthesis: true,  terrainId: 'open', goldTiles: [], wildBallChance: 0.10, rocketBallChance: 0.05, layoutId: 'level_06' },
  { id: 7,  paceTag: 'flow',   colorCount: 6, targetScore: 105, initialBalls: 10, ballsPerTurn: 3, noSpawnThreshold: 12, enableSynthesis: true,  terrainId: 'open', goldTiles: [], wildBallChance: 0.08, rocketBallChance: 0.05, mysteryChance: 0.05, layoutId: 'level_07' },
  { id: 8,  paceTag: 'warmup', colorCount: 6, targetScore: 115, initialBalls: 9,  ballsPerTurn: 3, noSpawnThreshold: 12, enableSynthesis: true,  terrainId: 'open', goldTiles: [], wildBallChance: 0.08, bombBallChance: 0.08, rocketBallChance: 0.05, mysteryChance: 0.035, layoutId: 'level_08' },
  { id: 9,  paceTag: 'hard',   colorCount: 6, targetScore: 130, initialBalls: 11, ballsPerTurn: 3, noSpawnThreshold: 12, enableSynthesis: true,  terrainId: 'open', goldTiles: [], wildBallChance: 0.075, bombBallChance: 0.07, rocketBallChance: 0.055, mysteryChance: 0.04, layoutId: 'level_09' },
  { id: 10, paceTag: 'fiesta', colorCount: 6, targetScore: 140, initialBalls: 10, ballsPerTurn: 3, noSpawnThreshold: 12, enableSynthesis: true,  terrainId: 'open', goldTiles: [], wildBallChance: 0.09, bombBallChance: 0.075, rocketBallChance: 0.06, mysteryChance: 0.04, layoutId: 'level_10' },

  // ── Ch 2: 鎏金奇遇 (L11–L20) ──
  { id: 11, paceTag: 'flow',   colorCount: 7, targetScore: 125, initialBalls: 10, ballsPerTurn: 3, noSpawnThreshold: 12, enableSynthesis: true,  terrainId: 'open', goldTiles: [], wildBallChance: 0.07, bombBallChance: 0.055, rocketBallChance: 0.06, mysteryChance: 0.035, layoutId: 'level_11' },
  { id: 12, paceTag: 'warmup', colorCount: 6, targetScore: 150, initialBalls: 10, ballsPerTurn: 3, noSpawnThreshold: 12, enableSynthesis: true,  terrainId: 'open', goldTiles: GOLD_TILE_PATTERNS[0], wildBallChance: 0.065, bombBallChance: 0.05, rocketBallChance: 0.055, mysteryChance: 0.035, layoutId: 'level_12' },
  { id: 13, paceTag: 'hard',   colorCount: 7, targetScore: 135, initialBalls: 11, ballsPerTurn: 3, noSpawnThreshold: 12, enableSynthesis: true,  terrainId: 'open', goldTiles: GOLD_TILE_PATTERNS[1], wildBallChance: 0.065, bombBallChance: 0.05, rocketBallChance: 0.05, mysteryChance: 0.035, layoutId: 'level_13' },
  { id: 14, paceTag: 'hard',   colorCount: 7, targetScore: 140, initialBalls: 11, ballsPerTurn: 3, noSpawnThreshold: 12, enableSynthesis: true,  terrainId: 'corner_cut', goldTiles: [], wildBallChance: 0.07, bombBallChance: 0.05, rocketBallChance: 0.05, mysteryChance: 0.035, layoutId: 'level_14' },
  { id: 15, paceTag: 'fiesta', colorCount: 6, targetScore: 165, initialBalls: 10, ballsPerTurn: 3, noSpawnThreshold: 12, enableSynthesis: true,  terrainId: 'twin_wings', goldTiles: GOLD_TILE_PATTERNS[2], wildBallChance: 0.085, bombBallChance: 0.065, rocketBallChance: 0.065, mysteryChance: 0.04, layoutId: 'level_15' },
  { id: 16, paceTag: 'flow',   colorCount: 7, targetScore: 140, initialBalls: 11, ballsPerTurn: 3, noSpawnThreshold: 12, enableSynthesis: true,  terrainId: 'corner_cut', goldTiles: [], wildBallChance: 0.065, bombBallChance: 0.05, rocketBallChance: 0.05, mysteryChance: 0.032, layoutId: 'level_16' },
  { id: 17, paceTag: 'warmup', colorCount: 6, targetScore: 150, initialBalls: 10, ballsPerTurn: 3, noSpawnThreshold: 12, enableSynthesis: true,  terrainId: 'open', goldTiles: GOLD_TILE_PATTERNS[4], wildBallChance: 0.065, bombBallChance: 0.05, rocketBallChance: 0.05, frozenBallChance: 0.018, mysteryChance: 0.032, layoutId: 'level_17' },
  { id: 18, paceTag: 'flow',   colorCount: 6, targetScore: 150, initialBalls: 10, ballsPerTurn: 3, noSpawnThreshold: 12, enableSynthesis: true,  terrainId: 'open', goldTiles: [], wildBallChance: 0.065, bombBallChance: 0.05, rocketBallChance: 0.05, frozenBallChance: 0.02, mysteryChance: 0.032, layoutId: 'level_18' },
  { id: 19, paceTag: 'hard',   colorCount: 7, targetScore: 145, initialBalls: 12, ballsPerTurn: 3, noSpawnThreshold: 12, enableSynthesis: true,  terrainId: 'corner_cut', goldTiles: GOLD_TILE_PATTERNS[3], wildBallChance: 0.065, bombBallChance: 0.055, rocketBallChance: 0.055, frozenBallChance: 0.018, mysteryChance: 0.032, layoutId: 'level_19' },
  { id: 20, paceTag: 'boss',   colorCount: 7, targetScore: 165, initialBalls: 11, ballsPerTurn: 3, noSpawnThreshold: 12, enableSynthesis: true,  terrainId: 'cross_hall', goldTiles: GOLD_TILE_PATTERNS[0], wildBallChance: 0.075, bombBallChance: 0.06, rocketBallChance: 0.06, frozenBallChance: 0.018, mysteryChance: 0.035, layoutId: 'level_20' },

  // ── Ch 3 opener: 双翼走廊 + 双层锁链珠登场 (L21–L22) ──
  { id: 21, paceTag: 'warmup', colorCount: 6, targetScore: 155, initialBalls: 10, ballsPerTurn: 3, noSpawnThreshold: 12, enableSynthesis: true,  terrainId: 'open', goldTiles: [], wildBallChance: 0.065, bombBallChance: 0.05, rocketBallChance: 0.05, mysteryChance: 0.045, layoutId: 'level_21' },
  { id: 22, paceTag: 'warmup', colorCount: 6, targetScore: 160, initialBalls: 10, ballsPerTurn: 3, noSpawnThreshold: 12, enableSynthesis: true,  terrainId: 'open', goldTiles: GOLD_TILE_PATTERNS[0], wildBallChance: 0.065, bombBallChance: 0.05, rocketBallChance: 0.05, chainBallChance: 0.016, mysteryChance: 0.035, layoutId: 'level_22' },
];

const TERRAIN_ROTATION: readonly TerrainId[] = [
  'open',
  'corner_cut',
  'twin_wings',
  'courtyard',
  'center_island',
  'cross_hall',
];

function buildProceduralLevel(id: number): LevelDef {
  const { chapter, chapterName } = getChapterMeta(id);
  const posIn5 = ((id - 1) % 5) + 1; // 1..5 sawtooth heartbeat!
  const tier = Math.min(18, Math.floor((id - 1) / 5)); // 0..18 gentle macro growth

  const paceTag: LevelPaceTag =
    posIn5 === 1 ? 'warmup'
      : posIn5 === 2 ? 'flow'
      : posIn5 === 3 ? 'hard'
      : posIn5 === 4 ? 'boss'
      : 'fiesta';

  const colorCount = (paceTag === 'warmup' || paceTag === 'fiesta') ? 6 : 7;

  let terrainId: TerrainId = 'open';
  if (id === 25) terrainId = 'twin_wings';
  else if (id === 30) terrainId = 'courtyard';
  else if (id === 40) terrainId = 'center_island';
  else if (id >= 14 && paceTag !== 'warmup') {
    const rotIdx = (Math.floor(id / 2) + posIn5) % TERRAIN_ROTATION.length;
    terrainId = TERRAIN_ROTATION[rotIdx];
  }

  // Gold ×2 Tiles unlock at L12 and appear across fiesta/boss/hard and alternating flow levels
  let goldTiles: readonly Point[] = [];
  if (id >= 12) {
    if (paceTag === 'fiesta' || paceTag === 'boss' || paceTag === 'hard' || id % 2 === 1) {
      const pat = GOLD_TILE_PATTERNS[(id + tier) % GOLD_TILE_PATTERNS.length];
      const pillarSet = new Set(TERRAIN_PILLARS[terrainId].map((p) => `${p.row},${p.col}`));
      goldTiles = pat.filter((p) => !pillarSet.has(`${p.row},${p.col}`));
    }
  }

  const goldBonus = goldTiles.length > 0 ? 22 : 0;
  const rawTarget = colorCount === 6
    ? Math.min(230, 138 + tier * 4.5) + (paceTag === 'fiesta' ? 10 : -8) + (goldTiles.length > 0 ? 15 : 0)
    : Math.min(168, 122 + tier * 2.8) + (paceTag === 'boss' ? 18 : paceTag === 'hard' ? 10 : -4) + goldBonus;
  const targetScore = Math.round(rawTarget / 5) * 5;

  const isFiesta = paceTag === 'fiesta';
  const wildBallChance = isFiesta ? 0.085 : colorCount === 7 ? 0.068 : 0.06;
  const bombBallChance = isFiesta ? 0.06 : colorCount === 7 ? 0.055 : 0.042;
  const rocketBallChance = isFiesta ? 0.06 : colorCount === 7 ? 0.055 : 0.042;
  const mysteryChance = id >= 7 ? (isFiesta ? 0.048 : 0.032) : 0;
  const frozenBallChance = id >= 17 ? (paceTag === 'hard' || paceTag === 'boss' ? 0.022 : 0.014) : 0;
  const chainBallChance = id >= 22 ? (paceTag === 'hard' || paceTag === 'boss' ? 0.020 : 0.012) : 0;

  const initialBalls =
    paceTag === 'fiesta' ? 10
      : paceTag === 'warmup' ? 10
      : paceTag === 'flow' ? 11
      : paceTag === 'hard' ? 12
      : 13;

  const initialCrates =
    paceTag === 'fiesta' ? 2
      : paceTag === 'warmup' ? 2
      : paceTag === 'flow' ? 3
      : paceTag === 'hard' ? 3
      : 4;
  const initialCrateTier2 = id >= 24 && (paceTag === 'hard' || paceTag === 'boss') ? Math.min(2, Math.floor(initialCrates / 2)) : 0;
  const initialMysteries = id >= 7 ? (paceTag === 'fiesta' ? 3 : 2) : 0;
  const initialFrozen = id >= 17 && (paceTag === 'hard' || paceTag === 'boss') ? 2 : id >= 17 ? 1 : 0;
  const initialChains = id >= 22 && (paceTag === 'hard' || paceTag === 'boss') ? 2 : id >= 22 ? 1 : 0;

  return {
    id,
    chapter,
    chapterName,
    paceTag,
    colorCount,
    targetScore,
    initialBalls,
    ballsPerTurn: 3,
    noSpawnThreshold: 12,
    enableSynthesis: id >= 4,
    terrainId,
    goldTiles,
    wildBallChance,
    bombBallChance,
    rocketBallChance,
    mysteryChance,
    frozenBallChance,
    chainBallChance,
    initialCrates,
    initialCrateTier2,
    initialMysteries,
    initialFrozen,
    initialChains,
    hasMilestoneChest: isMilestoneChestLevel(id),
  };
}

export const LEVELS: readonly LevelDef[] = Array.from({ length: CAMPAIGN_LEVEL_COUNT }, (_, idx) => {
  const id = idx + 1;
  const hc = HANDCRAFTED_EARLY.find((h) => h.id === id);
  if (hc) {
    const { chapter, chapterName } = getChapterMeta(id);
    return { ...hc, chapter, chapterName, hasMilestoneChest: isMilestoneChestLevel(id) };
  }
  return buildProceduralLevel(id);
});

/** Always returns a valid LevelDef for ANY id >= 1 (L1–L100 campaign + L101+ infinite master season!) */
export function getLevelDef(id: number): LevelDef {
  const safeId = Math.max(1, Math.floor(id || 1));
  if (safeId <= LEVELS.length) {
    return LEVELS[safeId - 1];
  }
  return buildProceduralLevel(safeId);
}

/** Legacy helper kept for analytics/compatibility — now returns targetScore directly! */
export function getPassScore(def: LevelDef): number {
  return def.targetScore;
}
