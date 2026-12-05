import type { PieceSpawnKind } from '@/config/PieceConfig';
import { SLOT_ANY_COLOR, SLOT_MASTER_CROWN, type OrderTarget } from '@/managers/OrderManager';
import { EXPANSION_LEVELS } from '@/config/LevelExpansion';

export interface LevelDef {
  id: number;
  chapter: string;
  subtitle: string;
  type: 'steps' | 'timed';
  boardSize: number;
  minLineLength: number;
  colorCount: number;
  /** 多订单手链队列（同屏显示 2 条活跃手链，完工自动递补并吸纳暂存栏彩珠）+ 机关订单 */
  orders: readonly OrderTarget[];
  coinReward: number;
  starScores: readonly [oneStar: number, twoStar: number, threeStar: number];
  stepLimit?: number;
  timeLimit?: number;
  initialBalls: number;
  ballsPerTurn: number;
  noSpawnThreshold: number;
  wildBallChance?: number;
  bombBallChance?: number;
  frozenBallChance?: number;
  chainBallChance?: number;
  blockChance?: number;
  guaranteedInitialPieces?: readonly PieceSpawnKind[];
  guaranteedNextPieces?: readonly PieceSpawnKind[];
  layoutId?: string;
}

function stars(oneStar: number): readonly [number, number, number] {
  return [oneStar, Math.round(oneStar * 1.6), Math.round(oneStar * 2.2)] as const;
}

export function getPassScore(starScores: readonly [number, number, number]): number {
  return starScores[0];
}

export function getMaxStarScore(starScores: readonly [number, number, number]): number {
  return starScores[2];
}

export function getLevelStars(score: number, starScores: readonly [number, number, number]): number {
  if (score >= starScores[2]) return 3;
  if (score >= starScores[1]) return 2;
  if (score >= starScores[0]) return 1;
  return 0;
}

/**
 * 《彩珠五连 · 串珠工坊》120 关多订单手链队列配置（8 大页 × 15 关）：
 * - 每关包含 3–5 条精巧手链订单队列（同屏固定显示 2 单，完工立刻递补下一单并自动吸纳暂存栏匹配珠！）
 * - 非当前 2 单所需颜色的消除彩珠会自动落入下方 5 格暂存栏（4 格免费 + 第 5 格看广告解锁，满格触发失败/复活）
 * - 所有手链配色严格 < colorCount；所有冰/石/锁链障碍均在开局明牌摆盘
 */
const CORE_LEVELS: readonly LevelDef[] = [
  // === 第一章：晴海初遇（Lv.1–10，7×7 紧凑盘，4→5色）===
  {
    id: 1, chapter: '晴海初遇', subtitle: '初遇彩韵 · 双单串珠', type: 'steps',
    boardSize: 7, minLineLength: 4, colorCount: 4, stepLimit: 22,
    initialBalls: 11, ballsPerTurn: 2, noSpawnThreshold: 10, coinReward: 55,
    orders: [
      { kind: 'bracelet', name: '草莓蓝莓', slots: [0, 2] },
      { kind: 'bracelet', name: '晴海薄荷', slots: [2, 3] },
      { kind: 'bracelet', name: '星光草莓', slots: [1, 0] },
    ],
    starScores: stars(30), layoutId: 'level_01',
  },
  {
    id: 2, chapter: '晴海初遇', subtitle: '5连合成爆裂火珠', type: 'steps',
    boardSize: 7, minLineLength: 4, colorCount: 4, stepLimit: 24,
    initialBalls: 12, ballsPerTurn: 2, noSpawnThreshold: 10, coinReward: 60,
    orders: [
      { kind: 'bracelet', name: '草莓薄荷', slots: [0, 3, 0] },
      { kind: 'bracelet', name: '晴空柠檬', slots: [1, 2] },
      { kind: 'bracelet', name: '薄荷莓果', slots: [3, 0] },
    ],
    starScores: stars(40), wildBallChance: 0.03, layoutId: 'level_02',
  },
  {
    id: 3, chapter: '晴海初遇', subtitle: '踩点抢位改命', type: 'steps',
    boardSize: 7, minLineLength: 4, colorCount: 4, stepLimit: 25,
    initialBalls: 12, ballsPerTurn: 2, noSpawnThreshold: 10, coinReward: 65,
    orders: [
      { kind: 'bracelet', name: '晴空柠檬', slots: [1, 2, 1] },
      { kind: 'bracelet', name: '草莓蓝莓', slots: [0, 2, 0] },
      { kind: 'bracelet', name: '青提星光', slots: [3, 1] },
    ],
    starScores: stars(45), wildBallChance: 0.03, layoutId: 'level_03',
  },
  {
    id: 4, chapter: '晴海初遇', subtitle: '连线破冰串红玉', type: 'steps',
    boardSize: 7, minLineLength: 4, colorCount: 5, stepLimit: 26,
    initialBalls: 13, ballsPerTurn: 2, noSpawnThreshold: 10, coinReward: 70,
    orders: [
      { kind: 'bracelet', name: '冰晶草莓', slots: [0, 2, 0] },
      { kind: 'bracelet', name: '星光青提', slots: [1, 3, 2] },
      { kind: 'bracelet', name: '紫晶晴海', slots: [4, 0] },
      { kind: 'breakIce', count: 3 },
    ],
    starScores: stars(50), wildBallChance: 0.04, layoutId: 'level_04',
  },
  {
    id: 5, chapter: '晴海初遇', subtitle: '三单急件 · 首次考验', type: 'steps',
    boardSize: 7, minLineLength: 4, colorCount: 5, stepLimit: 28,
    initialBalls: 13, ballsPerTurn: 3, noSpawnThreshold: 10, coinReward: 90,
    orders: [
      { kind: 'bracelet', name: '莓果星海', slots: [0, 2, 0] },
      { kind: 'bracelet', name: '青提柠檬', slots: [3, 1, 2] },
      { kind: 'bracelet', name: '紫梦草莓', slots: [4, 0, 1] },
      { kind: 'breakIce', count: 4 },
    ],
    starScores: stars(65), wildBallChance: 0.04, bombBallChance: 0.02, layoutId: 'level_05',
  },
  {
    id: 6, chapter: '晴海初遇', subtitle: '大师5连点亮主珠', type: 'steps',
    boardSize: 7, minLineLength: 4, colorCount: 5, stepLimit: 26,
    initialBalls: 13, ballsPerTurn: 2, noSpawnThreshold: 10, coinReward: 75,
    orders: [
      { kind: 'bracelet', name: '星光彩虹', slots: [0, SLOT_MASTER_CROWN, 2] },
      { kind: 'bracelet', name: '青提蜜糖', slots: [3, 1, 0] },
      { kind: 'bracelet', name: '紫霞晴海', slots: [4, 2, SLOT_ANY_COLOR] },
    ],
    starScores: stars(55), wildBallChance: 0.06, layoutId: 'level_06',
  },
  {
    id: 7, chapter: '晴海初遇', subtitle: '贴边穿串碎石开路', type: 'steps',
    boardSize: 7, minLineLength: 4, colorCount: 5, stepLimit: 28,
    initialBalls: 14, ballsPerTurn: 3, noSpawnThreshold: 10, coinReward: 80,
    orders: [
      { kind: 'bracelet', name: '薄荷草莓', slots: [3, 0, 3] },
      { kind: 'bracelet', name: '柠檬海蓝', slots: [1, 2, 0] },
      { kind: 'bracelet', name: '紫罗兰串', slots: [4, 3, 1] },
      { kind: 'breakBlock', count: 4 },
    ],
    starScores: stars(60), wildBallChance: 0.04, bombBallChance: 0.03, layoutId: 'level_07',
  },
  {
    id: 8, chapter: '晴海初遇', subtitle: '冰石双障串紫晶', type: 'steps',
    boardSize: 7, minLineLength: 4, colorCount: 5, stepLimit: 29,
    initialBalls: 14, ballsPerTurn: 3, noSpawnThreshold: 10, coinReward: 85,
    orders: [
      { kind: 'bracelet', name: '紫罗兰星', slots: [4, 1, 4] },
      { kind: 'bracelet', name: '草莓晴海', slots: [0, 2, 1] },
      { kind: 'bracelet', name: '薄荷紫晶', slots: [3, 4, 2] },
      { kind: 'breakIce', count: 4 },
      { kind: 'breakBlock', count: 3 },
    ],
    starScores: stars(65), wildBallChance: 0.04, bombBallChance: 0.03, layoutId: 'level_08',
  },
  {
    id: 9, chapter: '晴海初遇', subtitle: '锦鲤三串大师艺', type: 'steps',
    boardSize: 7, minLineLength: 4, colorCount: 5, stepLimit: 29,
    initialBalls: 13, ballsPerTurn: 3, noSpawnThreshold: 10, coinReward: 90,
    orders: [
      { kind: 'bracelet', name: '锦鲤纳福', slots: [0, 1, 0] },
      { kind: 'bracelet', name: '晴海星冠', slots: [2, SLOT_MASTER_CROWN, 3] },
      { kind: 'bracelet', name: '薰衣甜心', slots: [4, 1, 2] },
    ],
    starScores: stars(70), wildBallChance: 0.05, bombBallChance: 0.025, layoutId: 'level_09',
  },
  {
    id: 10, chapter: '晴海初遇', subtitle: '第一章 Boss · 晴海三珍', type: 'steps',
    boardSize: 7, minLineLength: 4, colorCount: 5, stepLimit: 32,
    initialBalls: 15, ballsPerTurn: 3, noSpawnThreshold: 10, coinReward: 130,
    orders: [
      { kind: 'bracelet', name: '星光甜心', slots: [0, SLOT_MASTER_CROWN, 2] },
      { kind: 'bracelet', name: '薄荷晴空', slots: [3, 1, 2] },
      { kind: 'bracelet', name: '莓果紫星', slots: [0, 4, 3] },
      { kind: 'breakIce', count: 5 },
      { kind: 'breakBlock', count: 4 },
    ],
    starScores: stars(85), wildBallChance: 0.05, bombBallChance: 0.035, layoutId: 'level_10',
  },

  // === 第二章：糖果星湾（Lv.11–15，8×8 进阶大盘）===
  {
    id: 11, chapter: '糖果星湾', subtitle: '8×8 大盘三串齐飞', type: 'steps',
    boardSize: 8, minLineLength: 4, colorCount: 5, stepLimit: 30,
    initialBalls: 14, ballsPerTurn: 3, noSpawnThreshold: 12, coinReward: 85,
    orders: [
      { kind: 'bracelet', name: '晴海星湾', slots: [2, 3, 2] },
      { kind: 'bracelet', name: '薄荷草莓', slots: [3, 0, 1] },
      { kind: 'bracelet', name: '紫晶柠檬', slots: [4, 1, 2] },
    ],
    starScores: stars(70), wildBallChance: 0.05, layoutId: 'level_11',
  },
  {
    id: 12, chapter: '糖果星湾', subtitle: '连线破锁串莓果', type: 'steps',
    boardSize: 8, minLineLength: 4, colorCount: 5, stepLimit: 30,
    initialBalls: 15, ballsPerTurn: 3, noSpawnThreshold: 12, coinReward: 90,
    orders: [
      { kind: 'bracelet', name: '草莓锁心', slots: [0, 2, 0] },
      { kind: 'bracelet', name: '青提晴海', slots: [3, 2, 1] },
      { kind: 'bracelet', name: '紫星甜莓', slots: [4, 0, 3] },
      { kind: 'breakChain', count: 3 },
    ],
    starScores: stars(75), wildBallChance: 0.05, bombBallChance: 0.03, layoutId: 'level_12',
  },
  {
    id: 13, chapter: '糖果星湾', subtitle: '甜橙蜜珠新登场', type: 'steps',
    boardSize: 8, minLineLength: 4, colorCount: 6, stepLimit: 31,
    initialBalls: 16, ballsPerTurn: 3, noSpawnThreshold: 12, coinReward: 95,
    orders: [
      { kind: 'bracelet', name: '甜橙星光', slots: [5, 1, 5] },
      { kind: 'bracelet', name: '草莓晴海', slots: [0, 2, 1] },
      { kind: 'bracelet', name: '蜜橙薄荷', slots: [5, 3, 4] },
      { kind: 'breakIce', count: 5 },
    ],
    starScores: stars(80), wildBallChance: 0.05, bombBallChance: 0.03, layoutId: 'level_13',
  },
  {
    id: 14, chapter: '糖果星湾', subtitle: '回字石阵破围城', type: 'steps',
    boardSize: 8, minLineLength: 4, colorCount: 6, stepLimit: 32,
    initialBalls: 16, ballsPerTurn: 3, noSpawnThreshold: 12, coinReward: 100,
    orders: [
      { kind: 'bracelet', name: '晴海甜橙', slots: [2, 0, 5] },
      { kind: 'bracelet', name: '薄荷星辰', slots: [3, 1, 2] },
      { kind: 'bracelet', name: '紫晶蜜果', slots: [4, 5, 0] },
      { kind: 'breakBlock', count: 6 },
      { kind: 'breakChain', count: 3 },
    ],
    starScores: stars(85), wildBallChance: 0.055, bombBallChance: 0.04, layoutId: 'level_14',
  },
  {
    id: 15, chapter: '糖果星湾', subtitle: '第二章 Boss · 星湾大单', type: 'steps',
    boardSize: 8, minLineLength: 4, colorCount: 6, stepLimit: 34,
    initialBalls: 18, ballsPerTurn: 3, noSpawnThreshold: 12, coinReward: 150,
    orders: [
      { kind: 'bracelet', name: '星湾草莓', slots: [0, SLOT_MASTER_CROWN, 2] },
      { kind: 'bracelet', name: '冰晶星海', slots: [2, 4, 5] },
      { kind: 'bracelet', name: '糖果彩虹', slots: [1, SLOT_MASTER_CROWN, 3, 0] },
      { kind: 'breakIce', count: 6 },
    ],
    starScores: stars(95), wildBallChance: 0.06, bombBallChance: 0.04, layoutId: 'level_15',
  },

  // === 第三章：梦幻珠阁（Lv.16–30，8×8 丰富多单串珠节拍）===
  {
    id: 16, chapter: '梦幻珠阁', subtitle: '轻松热身 · 五彩连单', type: 'steps',
    boardSize: 8, minLineLength: 4, colorCount: 5, stepLimit: 28,
    initialBalls: 14, ballsPerTurn: 2, noSpawnThreshold: 12, coinReward: 90,
    orders: [
      { kind: 'bracelet', name: '五福糖串', slots: [0, 1, 2] },
      { kind: 'bracelet', name: '青提紫梦', slots: [3, 4, SLOT_ANY_COLOR] },
      { kind: 'bracelet', name: '随心星环', slots: [SLOT_ANY_COLOR, SLOT_MASTER_CROWN, 0] },
    ],
    starScores: stars(75), wildBallChance: 0.06, bombBallChance: 0.03, layoutId: 'level_16',
  },
  {
    id: 17, chapter: '梦幻珠阁', subtitle: '双桥碎石通珠道', type: 'steps',
    boardSize: 8, minLineLength: 4, colorCount: 6, stepLimit: 31,
    initialBalls: 16, ballsPerTurn: 3, noSpawnThreshold: 12, coinReward: 95,
    orders: [
      { kind: 'bracelet', name: '紫电青霜', slots: [2, 4, 2] },
      { kind: 'bracelet', name: '草莓蜜橙', slots: [0, 5, 1] },
      { kind: 'bracelet', name: '薄荷星海', slots: [3, 4, 0] },
      { kind: 'breakBlock', count: 5 },
    ],
    starScores: stars(80), wildBallChance: 0.05, bombBallChance: 0.035, layoutId: 'level_17',
  },
  {
    id: 18, chapter: '梦幻珠阁', subtitle: '冰晶十字封玉盘', type: 'steps',
    boardSize: 8, minLineLength: 4, colorCount: 6, stepLimit: 31,
    initialBalls: 17, ballsPerTurn: 3, noSpawnThreshold: 12, coinReward: 100,
    orders: [
      { kind: 'bracelet', name: '青提寒露', slots: [3, 1, 3] },
      { kind: 'bracelet', name: '晴海紫梦', slots: [2, 4, 0] },
      { kind: 'bracelet', name: '蜜橙薄荷', slots: [5, 3, 2] },
      { kind: 'breakIce', count: 6 },
    ],
    starScores: stars(85), wildBallChance: 0.055, bombBallChance: 0.035, layoutId: 'level_18',
  },
  {
    id: 19, chapter: '梦幻珠阁', subtitle: '金链锁珠巧解扣', type: 'steps',
    boardSize: 8, minLineLength: 4, colorCount: 6, stepLimit: 32,
    initialBalls: 17, ballsPerTurn: 3, noSpawnThreshold: 12, coinReward: 105,
    orders: [
      { kind: 'bracelet', name: '金缕甜橙', slots: [5, 0, SLOT_MASTER_CROWN] },
      { kind: 'bracelet', name: '海盐星光', slots: [2, 1, 5] },
      { kind: 'bracelet', name: '紫藤薄荷', slots: [4, 3, 0] },
      { kind: 'breakChain', count: 5 },
    ],
    starScores: stars(88), wildBallChance: 0.055, bombBallChance: 0.04, layoutId: 'level_19',
  },
  {
    id: 20, chapter: '梦幻珠阁', subtitle: '珠阁半程大考核', type: 'steps',
    boardSize: 8, minLineLength: 4, colorCount: 6, stepLimit: 34,
    initialBalls: 18, ballsPerTurn: 3, noSpawnThreshold: 12, coinReward: 155,
    orders: [
      { kind: 'bracelet', name: '珠阁甜心', slots: [0, 2, 3] },
      { kind: 'bracelet', name: '星光紫橙', slots: [4, 5, 1] },
      { kind: 'bracelet', name: '梦幻皇冠', slots: [2, SLOT_MASTER_CROWN, 0, 5] },
      { kind: 'breakIce', count: 5 },
      { kind: 'breakBlock', count: 5 },
    ],
    starScores: stars(98), wildBallChance: 0.06, bombBallChance: 0.045, layoutId: 'level_20',
  },
  {
    id: 21, chapter: '梦幻珠阁', subtitle: '放水狂欢 · 彩虹雨', type: 'steps',
    boardSize: 8, minLineLength: 4, colorCount: 5, stepLimit: 29,
    initialBalls: 15, ballsPerTurn: 2, noSpawnThreshold: 12, coinReward: 95,
    orders: [
      { kind: 'bracelet', name: '彩虹甜糖', slots: [SLOT_ANY_COLOR, SLOT_MASTER_CROWN, SLOT_ANY_COLOR] },
      { kind: 'bracelet', name: '草莓柠檬', slots: [0, 1, 2] },
      { kind: 'bracelet', name: '青提星梦', slots: [3, SLOT_MASTER_CROWN, 4] },
    ],
    starScores: stars(80), wildBallChance: 0.08, bombBallChance: 0.04, layoutId: 'level_21',
  },
  {
    id: 22, chapter: '梦幻珠阁', subtitle: '四方石堡巧穿线', type: 'steps',
    boardSize: 8, minLineLength: 4, colorCount: 6, stepLimit: 33,
    initialBalls: 17, ballsPerTurn: 3, noSpawnThreshold: 12, coinReward: 105,
    orders: [
      { kind: 'bracelet', name: '草莓星光', slots: [0, 1, 0] },
      { kind: 'bracelet', name: '薄荷海蓝', slots: [3, 2, 5] },
      { kind: 'bracelet', name: '紫晶蜜糖', slots: [4, 1, 0, 3] },
      { kind: 'breakBlock', count: 6 },
    ],
    starScores: stars(88), wildBallChance: 0.055, bombBallChance: 0.04, layoutId: 'level_22',
  },
  {
    id: 23, chapter: '梦幻珠阁', subtitle: '冰链交织破寒阵', type: 'steps',
    boardSize: 8, minLineLength: 4, colorCount: 6, stepLimit: 33,
    initialBalls: 17, ballsPerTurn: 3, noSpawnThreshold: 12, coinReward: 110,
    orders: [
      { kind: 'bracelet', name: '寒江映月', slots: [2, 0, 4] },
      { kind: 'bracelet', name: '柠檬甜橙', slots: [1, 5, 2] },
      { kind: 'bracelet', name: '青提莓果', slots: [3, 0, 4] },
      { kind: 'breakIce', count: 5 },
      { kind: 'breakChain', count: 4 },
    ],
    starScores: stars(92), wildBallChance: 0.06, bombBallChance: 0.04, layoutId: 'level_23',
  },
  {
    id: 24, chapter: '梦幻珠阁', subtitle: '大师双连定乾坤', type: 'steps',
    boardSize: 8, minLineLength: 4, colorCount: 6, stepLimit: 34,
    initialBalls: 16, ballsPerTurn: 3, noSpawnThreshold: 12, coinReward: 115,
    orders: [
      { kind: 'bracelet', name: '翠微紫霞', slots: [3, 4, SLOT_MASTER_CROWN] },
      { kind: 'bracelet', name: '甜橙星辉', slots: [1, 5, 0] },
      { kind: 'bracelet', name: '晴海双冠', slots: [2, SLOT_MASTER_CROWN, 3, 4] },
    ],
    starScores: stars(95), wildBallChance: 0.06, bombBallChance: 0.04, layoutId: 'level_24',
  },
  {
    id: 25, chapter: '梦幻珠阁', subtitle: '琉璃宝塔 Boss 战', type: 'steps',
    boardSize: 8, minLineLength: 4, colorCount: 6, stepLimit: 35,
    initialBalls: 19, ballsPerTurn: 3, noSpawnThreshold: 12, coinReward: 165,
    orders: [
      { kind: 'bracelet', name: '琉璃镇塔', slots: [0, 2, SLOT_MASTER_CROWN] },
      { kind: 'bracelet', name: '紫晶星光', slots: [4, 1, 5] },
      { kind: 'bracelet', name: '薄荷彩虹', slots: [3, SLOT_MASTER_CROWN, 0, 2] },
      { kind: 'breakBlock', count: 6 },
      { kind: 'breakIce', count: 6 },
    ],
    starScores: stars(105), wildBallChance: 0.06, bombBallChance: 0.045, layoutId: 'level_25',
  },
  {
    id: 26, chapter: '梦幻珠阁', subtitle: '畅快连串喘息局', type: 'steps',
    boardSize: 8, minLineLength: 4, colorCount: 5, stepLimit: 30,
    initialBalls: 15, ballsPerTurn: 2, noSpawnThreshold: 12, coinReward: 100,
    orders: [
      { kind: 'bracelet', name: '百花争艳', slots: [0, 1, 2] },
      { kind: 'bracelet', name: '薄荷紫星', slots: [3, 4, SLOT_ANY_COLOR] },
      { kind: 'bracelet', name: '糖果晴空', slots: [1, 2, SLOT_ANY_COLOR] },
    ],
    starScores: stars(88), wildBallChance: 0.075, bombBallChance: 0.04, layoutId: 'level_26',
  },
  {
    id: 27, chapter: '梦幻珠阁', subtitle: '双排锁链大解封', type: 'steps',
    boardSize: 8, minLineLength: 4, colorCount: 6, stepLimit: 34,
    initialBalls: 18, ballsPerTurn: 3, noSpawnThreshold: 12, coinReward: 120,
    orders: [
      { kind: 'bracelet', name: '赤焰海蓝', slots: [0, 2, 0] },
      { kind: 'bracelet', name: '蜜橙晴海', slots: [5, 2, 1] },
      { kind: 'bracelet', name: '紫藤草莓', slots: [4, 0, 3, 5] },
      { kind: 'breakChain', count: 6 },
    ],
    starScores: stars(98), wildBallChance: 0.06, bombBallChance: 0.045, layoutId: 'level_27',
  },
  {
    id: 28, chapter: '梦幻珠阁', subtitle: '八面石墙破天关', type: 'steps',
    boardSize: 8, minLineLength: 4, colorCount: 6, stepLimit: 34,
    initialBalls: 19, ballsPerTurn: 3, noSpawnThreshold: 12, coinReward: 125,
    orders: [
      { kind: 'bracelet', name: '星光薄荷', slots: [1, 3, SLOT_MASTER_CROWN] },
      { kind: 'bracelet', name: '草莓晴海', slots: [0, 2, 5] },
      { kind: 'bracelet', name: '梦幻四彩', slots: [4, 1, 3, 0] },
      { kind: 'breakBlock', count: 8 },
    ],
    starScores: stars(102), wildBallChance: 0.06, bombBallChance: 0.05, layoutId: 'level_28',
  },
  {
    id: 29, chapter: '梦幻珠阁', subtitle: '寒玉金锁终试炼', type: 'steps',
    boardSize: 8, minLineLength: 4, colorCount: 6, stepLimit: 35,
    initialBalls: 19, ballsPerTurn: 3, noSpawnThreshold: 12, coinReward: 135,
    orders: [
      { kind: 'bracelet', name: '星月双辉', slots: [2, 4, SLOT_MASTER_CROWN] },
      { kind: 'bracelet', name: '莓果甜橙', slots: [0, 5, 1] },
      { kind: 'bracelet', name: '青提紫冠', slots: [3, SLOT_MASTER_CROWN, 2, 4] },
      { kind: 'breakIce', count: 6 },
      { kind: 'breakChain', count: 5 },
    ],
    starScores: stars(110), wildBallChance: 0.065, bombBallChance: 0.05, layoutId: 'level_29',
  },
  {
    id: 30, chapter: '梦幻珠阁', subtitle: '第三章 Boss · 梦幻百珠宴', type: 'steps',
    boardSize: 8, minLineLength: 4, colorCount: 6, stepLimit: 38,
    initialBalls: 20, ballsPerTurn: 3, noSpawnThreshold: 12, coinReward: 220,
    orders: [
      { kind: 'bracelet', name: '极光水晶冠', slots: [0, 1, SLOT_MASTER_CROWN, 2] },
      { kind: 'bracelet', name: '盛世流光串', slots: [5, 3, 4] },
      { kind: 'bracelet', name: '星海甜心', slots: [2, 0, 1] },
      { kind: 'bracelet', name: '梦幻圆舞', slots: [3, SLOT_MASTER_CROWN, 5] },
      { kind: 'breakIce', count: 6 },
    ],
    starScores: stars(125), wildBallChance: 0.07, bombBallChance: 0.05, layoutId: 'level_30',
  },
];

export const LEVELS: readonly LevelDef[] = [
  ...CORE_LEVELS,
  ...EXPANSION_LEVELS,
];

export function getLevelDef(id: number): LevelDef | undefined {
  return LEVELS.find(l => l.id === id);
}

export const TOTAL_LEVELS = LEVELS.length;
