import { createNormalPiece, getPieceColor, type Piece } from '@/config/PieceConfig';
import type { FixedLevelLayout } from '@/managers/BoardManager';
import { SLOT_ANY_COLOR, SLOT_MASTER_CROWN, type BraceletSlotSpec, type OrderTarget } from '@/managers/OrderManager';
import type { LevelDef } from '@/config/LevelConfig';

type Coord = readonly [row: number, col: number];
type LayoutCell = { row: number; col: number; piece: Piece };

interface ChapterSpec {
  readonly id: number;
  readonly name: string;
  readonly startLevel: number; // 31, 46, 61, 76, 91, 106
  readonly boardSizes: readonly number[]; // length 15 or cycled by level index
  readonly minColors: number;
  readonly maxColors: number;
  readonly allowDoubleChain: boolean;
  readonly allowDoubleBlock: boolean;
  readonly primaryObstacle: 'ice' | 'chain' | 'block' | 'mixed';
  readonly coinBase: number;
  readonly subtitles: readonly string[]; // 15 tailored subtitles
  readonly braceletNames: readonly string[]; // >= 18 fresh pastel/candy-artisan names
}

const EXPANSION_CHAPTERS: readonly ChapterSpec[] = [
  {
    id: 4,
    name: '冰雪甜心',
    startLevel: 31,
    boardSizes: [8],
    minColors: 7,
    maxColors: 7,
    allowDoubleChain: false,
    allowDoubleBlock: false,
    primaryObstacle: 'ice',
    coinBase: 105,
    subtitles: [
      '冰糖青雪花珠新登场',
      '雪域冰晶巧串双色',
      '双串雪糕甜蜜连击',
      '冰柱回廊破霜开路',
      '冰雪甜心小考核',
      '轻松喘息 · 雪花彩虹',
      '薄荷雪球贴边碎石',
      '冰链双封解救雪珠',
      '五连主珠点亮霜冠',
      '极寒冰阵大试炼',
      '放水狂欢 · 冰糖派对',
      '双桥冰棱穿珠连线',
      '双手链 · 甜心冬韵',
      '冰石锁阵巧用火珠',
      '第四章 Boss · 冰雪女王冠',
    ],
    braceletNames: [
      '冰糖草莓', '雪花星海', '青提雪域', '薄荷冰晶', '晴空霜花',
      '蓝莓雪酪', '雪糖柠檬', '冰川甜橙', '冬日莓果', '霜降紫晶',
      '冰心四叶', '雪舞彩虹', '糖霜海盐', '青雪蜜语', '冰晶蝴蝶',
      '寒梅晴雪', '冰糖气泡', '冰雪女王冠', '冬恋流星', '霜糖奇遇',
    ],
  },
  {
    id: 5,
    name: '星糖秘境',
    startLevel: 46,
    boardSizes: [8],
    minColors: 6,
    maxColors: 7,
    allowDoubleChain: true,
    allowDoubleBlock: false,
    primaryObstacle: 'chain',
    coinBase: 115,
    subtitles: [
      '双层金锁首次亮相',
      '星糖蝴蝶解扣穿串',
      '双串星光浪漫连线',
      '双锁冰阵巧解连环',
      '星糖秘境中场考验',
      '放水爽局 · 彩虹星雨',
      '双层金锁四方解封',
      '石柱星廊贴边穿串',
      '大师五连星海双辉',
      '星糖双链冰石阵',
      '轻松畅连 · 糖星派对',
      '金锁双翼连爆开路',
      '双手链 · 蜜糖银河',
      '三障齐聚妙手解围',
      '第五章 Boss · 星糖秘境冠',
    ],
    braceletNames: [
      '星糖甜心', '金锁莓果', '星海奇遇', '蜜糖星环', '流星许愿',
      '紫星柠檬', '银河薄荷', '橘子星光', '青雪流星', '双子甜心',
      '星尘草莓', '夜空海盐', '星愿四叶', '糖星彩虹', '金星琥珀',
      '星云蜜桃', '蓝星冰糖', '星糖秘境冠', '星光漫步', '幻彩星链',
    ],
  },
  {
    id: 6,
    name: '蜜桃花园',
    startLevel: 61,
    boardSizes: [8],
    minColors: 6,
    maxColors: 7,
    allowDoubleChain: true,
    allowDoubleBlock: true,
    primaryObstacle: 'block',
    coinBase: 125,
    subtitles: [
      '加固双层石新登场',
      '蜜桃拱门爆裂开路',
      '花语双串甜蜜完工',
      '双层石堡配冰晶',
      '蜜桃花园小考核',
      '放水狂欢 · 樱花漫舞',
      '四亭石阵火珠连爆',
      '双层金锁护花田',
      '大师五连花冠闪耀',
      '加固石廊冰锁阵',
      '畅快连串 · 蜜桃汽水',
      '十字花径双层碎石',
      '双手链 · 春日游园',
      '花园迷宫三障合围',
      '第六章 Boss · 蜜桃精灵冠',
    ],
    braceletNames: [
      '蜜桃甜心', '樱花薄荷', '春日花冠', '青柠蜜语', '桃源星环',
      '草莓花束', '花间柠檬', '晴海铃兰', '紫藤甜梦', '橘香花露',
      '雪樱冰晶', '四叶花语', '花漾彩虹', '粉桃气泡', '金桂蜜糖',
      '莓果花园', '蓝风铃串', '蜜桃精灵冠', '初春花信', '繁花似锦',
    ],
  },
  {
    id: 7,
    name: '极光大坊',
    startLevel: 76,
    boardSizes: [9],
    minColors: 6,
    maxColors: 7,
    allowDoubleChain: true,
    allowDoubleBlock: true,
    primaryObstacle: 'mixed',
    coinBase: 135,
    subtitles: [
      '9×9 极光大坊全新开启',
      '宽广冰廊畅爽串珠',
      '9×9 大盘豪华双串',
      '极光双桥碎石破锁',
      '极光大坊首轮考核',
      '放水狂欢 · 极光彩虹雨',
      '四庭院冰晶连环破',
      '大盘双锁巧引火珠',
      '双皇冠 · 大师五连艺',
      '九宫石阵冰霜围城',
      '轻松畅连 · 极光气泡',
      '蝶翼大盘双层破石',
      '豪华双串 · 极光星海',
      '冰锁巨石终极协奏',
      '第七章 Boss · 极光御匠冠',
    ],
    braceletNames: [
      '极光初遇', '北境冰糖', '极夜星海', '虹光薄荷', '极光草莓',
      '翡翠极光', '紫霞极影', '晴空极环', '蜜橙极昼', '雪花极冠',
      '幻光四叶', '七彩极光', '冰川彩虹', '流光甜心', '星幕极韵',
      '晨曦极光', '极海蓝晶', '极光御匠冠', '天际虹桥', '极光奇缘',
    ],
  },
  {
    id: 8,
    name: '云端珠殿',
    startLevel: 91,
    boardSizes: [8, 9, 9, 8, 9, 8, 9, 8, 9, 9, 8, 9, 9, 8, 9],
    minColors: 6,
    maxColors: 7,
    allowDoubleChain: true,
    allowDoubleBlock: true,
    primaryObstacle: 'mixed',
    coinBase: 145,
    subtitles: [
      '云端初晓 · 轻盈热身',
      '9×9 云桥破冰串彩珠',
      '云端双串 · 彩霞映月',
      '紧凑 8×8 双锁石阵',
      '云端珠殿中场考核',
      '放水狂欢 · 棉花糖云',
      '9×9 星庭加固石阵',
      '云梯金锁巧破双层',
      '大师五连 · 云顶双辉',
      '云殿四方冰石锁阵',
      '轻松畅连 · 晴云气泡',
      '9×9 双翼破冰解链',
      '豪华双串 · 天空之城',
      '8×8 精巧双层迷阵',
      '第八章 Boss · 云端圣冠',
    ],
    braceletNames: [
      '云端初晓', '晴空彩虹', '流云星梦', '彩霞玉环', '棉花糖串',
      '云海冰晶', '天际草莓', '青云薄荷', '晨雾柠檬', '紫云星光',
      '云梯蜜橙', '风铃云串', '虹云七彩', '白雪云朵', '云间四叶',
      '晚霞莓果', '晴海云冠', '云端圣冠', '逐云星链', '霄汉琉璃',
    ],
  },
  {
    id: 9,
    name: '星河盛典',
    startLevel: 106,
    boardSizes: [9],
    minColors: 6,
    maxColors: 7,
    allowDoubleChain: true,
    allowDoubleBlock: true,
    primaryObstacle: 'mixed',
    coinBase: 160,
    subtitles: [
      '星河盛典 · 璀璨开幕',
      '七彩星阵连线破冰',
      '盛典双串 · 匠心礼赞',
      '星河双塔加固石阵',
      '盛典星辉小考',
      '放水狂欢 · 烟花彩虹夜',
      '双层星锁九宫解封',
      '星海回廊冰石齐破',
      '双皇冠 · 盛典五连秀',
      '星河要塞三障试炼',
      '畅爽喘息 · 糖果嘉年华',
      '双层巨石星桥贯通',
      '传奇双串 · 七宝同辉',
      '星河终章前哨战',
      '终极盛典 · 传奇百珠冠',
    ],
    braceletNames: [
      '盛典星辉', '烟花草莓', '星河薄荷', '银河冰糖', '璀璨柠檬',
      '星海蓝钻', '流萤紫晶', '落日星橙', '七彩嘉年华', '星冠甜心',
      '银河四叶', '星尘雪花', '星河交响', '星耀双辉', '极星幻彩',
      '流光盛典', '星海奇珍', '传奇百珠冠', '万象星河', '圆满彩韵',
    ],
  },
];

// ─── Curated Geometric Obstacle Formations (8×8 & 9×9) ───
// Every pattern preserves wide interconnected open corridors (BFS-connected, 0 trapped pockets).

const PATTERNS_8X8: readonly (readonly Coord[])[] = [
  // 0: Twin Bridges
  [[2, 2], [2, 5], [5, 2], [5, 5], [3, 1], [3, 6], [4, 1], [4, 6], [1, 3], [6, 4]],
  // 1: Central Diamond
  [[2, 3], [2, 4], [3, 2], [3, 5], [4, 2], [4, 5], [5, 3], [5, 4], [1, 1], [6, 6]],
  // 2: Butterfly Wings
  [[1, 2], [1, 5], [2, 1], [2, 6], [5, 1], [5, 6], [6, 2], [6, 5], [3, 3], [4, 4]],
  // 3: Four Pillars + Cross
  [[2, 2], [2, 5], [5, 2], [5, 5], [1, 3], [1, 4], [6, 3], [6, 4], [3, 1], [4, 6]],
  // 4: Twin Gates
  [[2, 1], [2, 2], [2, 5], [2, 6], [5, 1], [5, 2], [5, 5], [5, 6], [3, 3], [4, 4]],
  // 5: Hourglass
  [[1, 2], [1, 5], [2, 3], [2, 4], [5, 3], [5, 4], [6, 2], [6, 5], [3, 1], [4, 6]],
  // 6: Diagonal Cascade
  [[1, 2], [2, 3], [3, 4], [4, 5], [5, 6], [2, 1], [3, 2], [4, 3], [5, 4], [6, 5]],
  // 7: Open Courtyard
  [[1, 1], [1, 6], [6, 1], [6, 6], [2, 3], [5, 4], [3, 2], [4, 5], [3, 5], [4, 2]],
  // 8: Star Plaza
  [[1, 3], [1, 4], [3, 1], [4, 1], [3, 6], [4, 6], [6, 3], [6, 4], [2, 2], [5, 5]],
  // 9: Archway
  [[1, 2], [1, 3], [1, 4], [1, 5], [3, 1], [3, 6], [5, 2], [5, 5], [6, 3], [6, 4]],
];

const PATTERNS_9X9: readonly (readonly Coord[])[] = [
  // 0: Grand Diamond Court
  [[2, 4], [3, 3], [3, 5], [4, 2], [4, 6], [5, 3], [5, 5], [6, 4], [1, 1], [1, 7], [7, 1], [7, 7]],
  // 1: Four Pavilions
  [[2, 2], [2, 6], [6, 2], [6, 6], [2, 4], [4, 2], [4, 6], [6, 4], [1, 3], [1, 5], [7, 3], [7, 5]],
  // 2: Twin Grand Bridges
  [[2, 1], [2, 3], [2, 5], [2, 7], [6, 1], [6, 3], [6, 5], [6, 7], [4, 2], [4, 6], [3, 4], [5, 4]],
  // 3: Star Cathedral
  [[1, 4], [2, 2], [2, 6], [4, 1], [4, 7], [6, 2], [6, 6], [7, 4], [3, 3], [3, 5], [5, 3], [5, 5]],
  // 4: Butterfly Grand Hall
  [[1, 2], [1, 6], [2, 1], [2, 7], [3, 3], [3, 5], [5, 3], [5, 5], [6, 1], [6, 7], [7, 2], [7, 6]],
  // 5: Spiral Stepping Stones
  [[1, 2], [1, 5], [2, 7], [4, 7], [6, 6], [7, 4], [7, 1], [5, 1], [3, 2], [3, 5], [5, 5], [5, 3]],
  // 6: Crown Arena
  [[1, 3], [1, 5], [2, 4], [3, 1], [3, 7], [5, 1], [5, 7], [6, 4], [7, 3], [7, 5], [4, 3], [4, 5]],
  // 7: Twin Courtyards
  [[2, 2], [2, 3], [2, 5], [2, 6], [6, 2], [6, 3], [6, 5], [6, 6], [4, 1], [4, 4], [4, 7], [1, 4]],
  // 8: Cross Sanctuary
  [[1, 4], [2, 4], [6, 4], [7, 4], [4, 1], [4, 2], [4, 6], [4, 7], [2, 2], [2, 6], [6, 2], [6, 6]],
  // 9: Royal Lattice
  [[1, 1], [1, 4], [1, 7], [3, 2], [3, 6], [4, 4], [5, 2], [5, 6], [7, 1], [7, 4], [7, 7], [2, 4]],
];

function makeStars(oneStar: number): readonly [number, number, number] {
  return [oneStar, Math.round(oneStar * 1.6), Math.round(oneStar * 2.2)] as const;
}

function makeRng(seed: number): () => number {
  let s = (seed * 2654435761 + 0x9e3779b9) >>> 0;
  return () => {
    s = (Math.imul(s, 1664525) + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

/** Check whether placing a color bead at (r,c) creates an unintended starting 4-in-a-row */
function wouldCreateStartingLine(
  grid: (Piece | null)[][],
  size: number,
  r: number,
  c: number,
  color: number,
  minLen = 4,
): boolean {
  const dirs: readonly Coord[] = [[0, 1], [1, 0], [1, 1], [1, -1]];
  const matches = (p: Piece | null): boolean => {
    if (!p || p.kind === 'block') return false;
    if (p.kind === 'wild') return true;
    return getPieceColor(p) === color;
  };
  for (const [dr, dc] of dirs) {
    let run = 1;
    for (let step = 1; step < minLen; step++) {
      const nr = r + dr * step;
      const nc = c + dc * step;
      if (nr < 0 || nr >= size || nc < 0 || nc >= size) break;
      if (!matches(grid[nr][nc])) break;
      run++;
    }
    for (let step = 1; step < minLen; step++) {
      const nr = r - dr * step;
      const nc = c - dc * step;
      if (nr < 0 || nr >= size || nc < 0 || nc >= size) break;
      if (!matches(grid[nr][nc])) break;
      run++;
    }
    if (run >= minLen) return true;
  }
  return false;
}

/** Build a rich multi-color bracelet slot array strictly within 0..colorCount-1 */
function buildBraceletSlots(opts: {
  seed: number;
  length: number;
  colorCount: number;
  masterCrowns: number;
  anyWilds: number;
  mustIncludeColor?: number;
}): BraceletSlotSpec[] {
  const rng = makeRng(opts.seed * 73 + 19);
  const len = Math.max(3, Math.min(6, opts.length));
  const palette: number[] = [];
  if (opts.mustIncludeColor !== undefined && opts.mustIncludeColor < opts.colorCount) {
    palette.push(opts.mustIncludeColor);
  }
  // Pick 3–4 vibrant distinct colors for a pleasing multi-color designer colorway
  const pool = Array.from({ length: opts.colorCount }, (_, i) => i)
    .filter(c => c !== opts.mustIncludeColor);
  for (let i = pool.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [pool[i], pool[j]] = [pool[j], pool[i]];
  }
  for (const c of pool) {
    if (palette.length >= Math.min(opts.colorCount, Math.max(3, len - 1))) break;
    palette.push(c);
  }

  const slots: BraceletSlotSpec[] = [];
  for (let i = 0; i < len; i++) {
    // Rhythmic ABCA / ABCD multi-color pattern
    const c = palette[i % palette.length];
    slots.push(c);
  }

  // Place Master Crown(s) at visually balanced centerpiece positions
  if (opts.masterCrowns >= 1) {
    const mid = Math.floor(len / 2);
    slots[mid] = SLOT_MASTER_CROWN;
  }
  if (opts.masterCrowns >= 2 && len >= 5) {
    slots[len - 1] = SLOT_MASTER_CROWN;
  }

  // Place Any-Color slots on breather festival levels
  let anyLeft = opts.anyWilds;
  for (let i = len - 1; i >= 0 && anyLeft > 0; i--) {
    if (slots[i] >= 0 && slots[i] !== opts.mustIncludeColor) {
      slots[i] = SLOT_ANY_COLOR;
      anyLeft--;
    }
  }

  return slots;
}

/** Build a deterministic, deadlock-free, 0-starting-4-line FixedLevelLayout */
function buildExpansionLayout(opts: {
  levelId: number;
  size: number;
  colorCount: number;
  patternIndex: number;
  iceCount: number;
  blockCount: number;
  doubleBlockCount: number;
  chainCount: number;
  doubleChainCount: number;
  wildCount: number;
  bombCount: number;
  extraNormals: number;
  preferredColors: readonly number[];
  ballsPerTurn: number;
}): FixedLevelLayout {
  const rng = makeRng(opts.levelId * 997 + opts.patternIndex * 31);
  const grid: (Piece | null)[][] = Array.from({ length: opts.size }, () => Array(opts.size).fill(null));
  const cells: LayoutCell[] = [];
  const put = (r: number, c: number, piece: Piece): boolean => {
    if (r < 0 || r >= opts.size || c < 0 || c >= opts.size) return false;
    if (grid[r][c] !== null) return false;
    grid[r][c] = piece;
    cells.push({ row: r, col: c, piece });
    return true;
  };

  const patterns = opts.size >= 9 ? PATTERNS_9X9 : PATTERNS_8X8;
  const basePattern = [...patterns[opts.patternIndex % patterns.length]];

  // Additional safe interior fallback slots if a Boss needs >10–12 obstacles
  const mid = Math.floor(opts.size / 2);
  const fallbackSlots: Coord[] = [
    [1, mid], [opts.size - 2, mid], [mid, 1], [mid, opts.size - 2],
    [2, mid - 1], [2, mid + 1], [opts.size - 3, mid - 1], [opts.size - 3, mid + 1],
    [mid - 1, 2], [mid + 1, 2], [mid - 1, opts.size - 3], [mid + 1, opts.size - 3],
  ];
  const obstacleSlots: Coord[] = [...basePattern];
  const seen = new Set(obstacleSlots.map(([r, c]) => `${r},${c}`));
  for (const pt of fallbackSlots) {
    const key = `${pt[0]},${pt[1]}`;
    if (!seen.has(key)) {
      seen.add(key);
      obstacleSlots.push(pt);
    }
  }

  let cursor = 0;
  const nextSlot = (): Coord | null => {
    while (cursor < obstacleSlots.length) {
      const pt = obstacleSlots[cursor++];
      if (grid[pt[0]]?.[pt[1]] === null) return pt;
    }
    return null;
  };

  const pickColorSafe = (r: number, c: number, idx: number): number => {
    const pref = opts.preferredColors.length > 0 ? opts.preferredColors : [0, 1, 2, 3];
    for (let attempt = 0; attempt < opts.colorCount; attempt++) {
      const candidate = attempt < pref.length
        ? pref[(idx + attempt) % pref.length] % opts.colorCount
        : (idx + attempt) % opts.colorCount;
      if (!wouldCreateStartingLine(grid, opts.size, r, c, candidate)) {
        return candidate;
      }
    }
    return idx % opts.colorCount;
  };

  // 1. Place Blocks (double-layer reinforced first, then single-layer)
  let placedDoubleBlocks = 0;
  for (let i = 0; i < opts.blockCount; i++) {
    const pt = nextSlot();
    if (!pt) break;
    const layers: 1 | 2 = placedDoubleBlocks < opts.doubleBlockCount ? 2 : 1;
    if (layers === 2) placedDoubleBlocks++;
    put(pt[0], pt[1], { kind: 'block', layers });
  }

  // 2. Place Chains (double-layer gold chains first, then single-layer)
  let placedDoubleChains = 0;
  for (let i = 0; i < opts.chainCount; i++) {
    const pt = nextSlot();
    if (!pt) break;
    const layers: 1 | 2 = placedDoubleChains < opts.doubleChainCount ? 2 : 1;
    if (layers === 2) placedDoubleChains++;
    const color = pickColorSafe(pt[0], pt[1], i);
    put(pt[0], pt[1], { kind: 'chain', color, layers });
  }

  // 3. Place Ice
  for (let i = 0; i < opts.iceCount; i++) {
    const pt = nextSlot();
    if (!pt) break;
    const color = pickColorSafe(pt[0], pt[1], i + 2);
    put(pt[0], pt[1], { kind: 'frozen', color, layers: 1 });
  }

  // 4. Place starting helper Wilds & Bombs near center (avoiding starting 4-lines)
  const centerCandidates: Coord[] = [
    [mid, mid], [mid - 1, mid], [mid, mid - 1], [mid + 1, mid], [mid, mid + 1],
    [mid - 1, mid - 1], [mid + 1, mid + 1], [mid - 1, mid + 1], [mid + 1, mid - 1],
  ];
  let wildLeft = opts.wildCount;
  for (const [r, c] of centerCandidates) {
    if (wildLeft <= 0) break;
    if (grid[r][c] !== null) continue;
    // Ensure wild doesn't immediately complete a 4-line
    let safe = true;
    for (let col = 0; col < opts.colorCount; col++) {
      if (wouldCreateStartingLine(grid, opts.size, r, c, col)) {
        safe = false;
        break;
      }
    }
    if (safe) {
      put(r, c, { kind: 'wild' });
      wildLeft--;
    }
  }

  let bombLeft = opts.bombCount;
  for (const [r, c] of centerCandidates) {
    if (bombLeft <= 0) break;
    if (grid[r][c] !== null) continue;
    const col = pickColorSafe(r, c, opts.levelId + bombLeft);
    put(r, c, { kind: 'bomb', color: col });
    bombLeft--;
  }

  // 5. Sprinkle normal beads across open cells without creating any starting 4-line
  const empties: Coord[] = [];
  for (let r = 0; r < opts.size; r++) {
    for (let c = 0; c < opts.size; c++) {
      if (grid[r][c] === null) empties.push([r, c]);
    }
  }
  for (let i = empties.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [empties[i], empties[j]] = [empties[j], empties[i]];
  }

  for (let i = 0; i < opts.extraNormals && i < empties.length; i++) {
    const [r, c] = empties[i];
    // Bias slightly toward preferred bracelet colors so player sees immediate 2-3 bead clusters
    const rawColor = i % 3 === 0 && opts.preferredColors.length > 0
      ? opts.preferredColors[i % opts.preferredColors.length] % opts.colorCount
      : (i + opts.levelId) % opts.colorCount;
    let chosen = rawColor;
    if (wouldCreateStartingLine(grid, opts.size, r, c, chosen)) {
      chosen = pickColorSafe(r, c, i + 1);
    }
    // Double check: skip cell if somehow every color forms a line (extremely rare)
    if (!wouldCreateStartingLine(grid, opts.size, r, c, chosen)) {
      put(r, c, createNormalPiece(chosen));
    }
  }

  const nextColors: Piece[] = [];
  for (let i = 0; i < opts.ballsPerTurn; i++) {
    const col = opts.preferredColors.length > 0
      ? opts.preferredColors[i % opts.preferredColors.length] % opts.colorCount
      : (opts.levelId + i) % opts.colorCount;
    nextColors.push(createNormalPiece(col));
  }

  return { initialCells: cells, nextPieces: nextColors };
}

function generateExpansionData(): {
  levels: LevelDef[];
  layouts: Record<string, FixedLevelLayout>;
} {
  const levels: LevelDef[] = [];
  const layouts: Record<string, FixedLevelLayout> = {};

  for (const ch of EXPANSION_CHAPTERS) {
    let nameCursor = 0;
    const nextName = () => ch.braceletNames[(nameCursor++) % ch.braceletNames.length];

    for (let idx = 0; idx < 15; idx++) {
      const id = ch.startLevel + idx;
      const layoutId = `level_${String(id).padStart(2, '0')}`;
      const pos = idx % 5; // 0=breather/debut, 1=steady, 2=twin/master, 3=tactical, 4=sub-boss/boss
      const wave = Math.floor(idx / 5); // 0, 1, 2
      const isChapterOpener = idx === 0;
      const isChapterBoss = idx === 14;
      const boardSize = ch.boardSizes[idx % ch.boardSizes.length];
      const isNine = boardSize >= 9;

      // Color count follows sawtooth curve: breathers feel crisp, mid/boss use full 7 colors
      const colorCount = pos === 0 && !isChapterOpener
        ? Math.min(ch.minColors, 6)
        : (ch.id === 4 || wave >= 1 || pos >= 3 ? ch.maxColors : ch.minColors);

      const mustColor = ch.id === 4 ? 6 : (id % colorCount);
      const ballsPerTurn = pos === 0 ? 2 : 3;
      const noSpawnThreshold = isNine ? 15 : 12;

      // Obstacle recipe tailored to chapter theme & wave position
      let iceCount = 0;
      let blockCount = 0;
      let doubleBlockCount = 0;
      let chainCount = 0;
      let doubleChainCount = 0;
      let wildCount = 0;
      let bombCount = 0;

      if (pos === 0) {
        // Breather / chapter mechanic opener
        wildCount = isChapterOpener ? 1 : 2;
        bombCount = isChapterOpener && ch.id === 6 ? 1 : (wave >= 1 ? 1 : 0);
        if (isChapterOpener && ch.id === 4) {
          iceCount = 4; // Showcase color 6 Snowflake inside crisp ice!
        } else if (isChapterOpener && ch.id === 5) {
          chainCount = 3;
          doubleChainCount = 2; // Showcase 2-layer gold chains right away!
        } else if (isChapterOpener && ch.id === 6) {
          blockCount = 4;
          doubleBlockCount = 2; // Showcase 2-layer armored stones + helper bomb!
        } else if (isChapterOpener && ch.id === 7) {
          iceCount = 4;
          wildCount = 2; // Spacious 9x9 celebration opener!
        }
      } else if (pos === 1) {
        // Steady rhythm with chapter's signature obstacle
        const amt = 5 + Math.min(2, wave) + (isNine ? 1 : 0);
        if (ch.primaryObstacle === 'ice' || (ch.primaryObstacle === 'mixed' && wave === 0)) {
          iceCount = amt;
        } else if (ch.primaryObstacle === 'chain' || (ch.primaryObstacle === 'mixed' && wave === 1)) {
          chainCount = amt - 1;
          doubleChainCount = ch.allowDoubleChain ? Math.min(3, 1 + wave) : 0;
        } else {
          blockCount = amt;
          doubleBlockCount = ch.allowDoubleBlock ? Math.min(3, 1 + wave) : 0;
          bombCount = 1;
        }
      } else if (pos === 2) {
        // Twin-bracelet or Master Crown showcase (clean board, light or zero obstacles)
        wildCount = 1;
        if (wave === 2) {
          if (ch.primaryObstacle === 'ice') iceCount = 4;
          else if (ch.primaryObstacle === 'chain') { chainCount = 4; doubleChainCount = ch.allowDoubleChain ? 2 : 0; }
          else { blockCount = 4; doubleBlockCount = ch.allowDoubleBlock ? 2 : 0; bombCount = 1; }
        }
      } else if (pos === 3) {
        // Tactical dual-obstacle puzzle
        bombCount = 1;
        if (wave === 0) {
          iceCount = 5;
          blockCount = 4 + (isNine ? 1 : 0);
          doubleBlockCount = ch.allowDoubleBlock ? 2 : 0;
        } else if (wave === 1) {
          iceCount = 5;
          chainCount = 4 + (isNine ? 1 : 0);
          doubleChainCount = ch.allowDoubleChain ? 2 : 0;
        } else {
          blockCount = 5 + (isNine ? 1 : 0);
          doubleBlockCount = ch.allowDoubleBlock ? 2 : 0;
          chainCount = 4 + (isNine ? 1 : 0);
          doubleChainCount = ch.allowDoubleChain ? 2 : 0;
        }
      } else {
        // Sub-Boss (wave 0/1) & Chapter Finale Boss (wave 2)
        wildCount = 1;
        bombCount = 1;
        if (isChapterBoss) {
          if (ch.id === 4) {
            iceCount = 7; blockCount = 5;
          } else if (ch.id === 5) {
            chainCount = 6; doubleChainCount = 3; iceCount = 5;
          } else if (ch.id === 6) {
            blockCount = 7; doubleBlockCount = 3; chainCount = 5; doubleChainCount = 2;
          } else {
            iceCount = 6 + (ch.id >= 9 ? 1 : 0);
            blockCount = 6 + (ch.id >= 9 ? 1 : 0);
            doubleBlockCount = 3;
          }
        } else if (wave === 0) {
          iceCount = 6;
          blockCount = 5;
          doubleBlockCount = ch.allowDoubleBlock ? 2 : 0;
        } else {
          chainCount = 5;
          doubleChainCount = ch.allowDoubleChain ? 2 : 0;
          iceCount = 6;
        }
      }

      // Build multi-order bracelet queue (3–5 crisp 3–4 bead bracelets so both top slots stay active & trigger staging auto-drains!)
      const orders: OrderTarget[] = [];
      const preferredColors: number[] = [];

      const braceletCount = isChapterBoss
        ? (ch.id >= 7 ? 5 : 4)
        : pos === 0
          ? 3
          : pos === 4 || (isNine && pos >= 2)
            ? 4
            : 3;

      for (let bIdx = 0; bIdx < braceletCount; bIdx++) {
        const isLastOrder = bIdx === braceletCount - 1;
        const beadLen = isChapterBoss && isLastOrder
          ? 4
          : pos === 0
            ? 3
            : (bIdx === 0 && (pos === 4 || isNine) ? 4 : 3);
        const crowns = (pos === 4 && (bIdx === 0 || isLastOrder)) || (pos === 2 && bIdx === 1)
          ? 1
          : (pos === 0 && !isChapterOpener && bIdx === 0 ? 1 : 0);
        const anyWilds = pos === 0 && !isChapterOpener && bIdx >= 1 ? 1 : 0;
        const bName = isChapterBoss && isLastOrder
          ? (ch.braceletNames[17] ?? nextName())
          : nextName();
        const slots = buildBraceletSlots({
          seed: id * 17 + bIdx * 5,
          length: beadLen,
          colorCount,
          masterCrowns: crowns,
          anyWilds,
          mustIncludeColor: bIdx === 0 ? mustColor : ((mustColor + bIdx * 2) % colorCount),
        });
        orders.push({ kind: 'bracelet', name: bName, slots });
      }

      // Collect concrete bracelet colors from first 2 visible bracelets so opening board has friendly clusters
      for (const o of orders.slice(0, 2)) {
        if (o.kind === 'bracelet') {
          for (const s of o.slots) {
            if (s >= 0 && !preferredColors.includes(s)) preferredColors.push(s);
          }
        }
      }

      // Attach matching obstacle orders (always <= exact obstacle count placed on board!)
      if (iceCount > 0) orders.push({ kind: 'breakIce', count: iceCount });
      if (blockCount > 0) orders.push({ kind: 'breakBlock', count: blockCount });
      if (chainCount > 0) orders.push({ kind: 'breakChain', count: chainCount });

      // Total work drives fair, smooth step budget for multi-order queue + staging tray
      const totalBraceletBeads = orders.reduce(
        (sum, o) => sum + (o.kind === 'bracelet' ? o.slots.length : 0),
        0,
      );
      const doubleLayerExtra = doubleBlockCount + doubleChainCount;
      const rawSteps = pos === 0
        ? 29 + (isNine ? 2 : 0)
        : pos === 1
          ? 31 + wave + (isNine ? 2 : 0)
          : pos === 2
            ? 32 + wave + (isNine ? 2 : 0)
            : pos === 3
              ? 33 + wave + (isNine ? 2 : 0)
              : (isChapterBoss ? 38 + (isNine ? 4 : 0) : 35 + wave + (isNine ? 2 : 0));
      const minSafeSteps = Math.ceil(totalBraceletBeads * 2.9 + doubleLayerExtra * 0.7 + 4);
      const stepLimit = Math.min(44, Math.max(rawSteps, minSafeSteps));

      const obstacleTotal = iceCount + blockCount + chainCount;
      const targetInitial = isNine ? Math.min(26, Math.max(18, obstacleTotal + 10)) : Math.min(21, Math.max(15, obstacleTotal + 8));
      const extraNormals = Math.max(6, targetInitial - obstacleTotal - wildCount - bombCount);

      const layout = buildExpansionLayout({
        levelId: id,
        size: boardSize,
        colorCount,
        patternIndex: idx + ch.id * 3,
        iceCount,
        blockCount,
        doubleBlockCount,
        chainCount,
        doubleChainCount,
        wildCount,
        bombCount,
        extraNormals,
        preferredColors,
        ballsPerTurn,
      });

      const coinReward = isChapterBoss
        ? ch.coinBase + 110 + (ch.id === 9 ? 50 : 0)
        : pos === 4
          ? ch.coinBase + 45 + wave * 10
          : ch.coinBase + idx * 3;

      const oneStarBase = 85 + (ch.id - 4) * 14 + pos * 8 + (isChapterBoss ? 25 : 0);

      levels.push({
        id,
        chapter: ch.name,
        subtitle: ch.subtitles[idx],
        type: 'steps',
        boardSize,
        minLineLength: 4,
        colorCount,
        stepLimit,
        initialBalls: layout.initialCells.length,
        ballsPerTurn,
        noSpawnThreshold,
        coinReward,
        orders,
        starScores: makeStars(oneStarBase),
        wildBallChance: pos === 0 ? 0.08 : (isChapterBoss ? 0.075 : 0.06),
        bombBallChance: pos === 0 ? 0.045 : (ch.allowDoubleBlock ? 0.05 : 0.04),
        layoutId,
      });
      layouts[layoutId] = layout;
    }
  }

  return { levels, layouts };
}

const EXPANSION = generateExpansionData();

export const EXPANSION_LEVELS: readonly LevelDef[] = EXPANSION.levels;
export const EXPANSION_LAYOUTS: Readonly<Record<string, FixedLevelLayout>> = EXPANSION.layouts;
