import { SEEN_SPECIAL_INTROS_KEY } from '@/config/CloudConfig';
import { PersistService } from '@/core/PersistService';
import type { Piece } from '@/config/PieceConfig';

export interface SpecialPieceIntroDef {
  id: string;
  levelId: number;
  title: string;
  iconPath?: string;
  iconPiece?: Piece;
  description: string;
  tip: string;
}

/** B 线 2.0 机制教学卡片（与 120 关八大章节节拍精确对齐） */
export const SPECIAL_PIECE_INTROS: readonly SpecialPieceIntroDef[] = [
  {
    id: 'v2-bomb-synth',
    levelId: 2,
    title: '5连合成爆裂火珠',
    iconPiece: { kind: 'bomb', color: 0 },
    description: '4 颗同色即可穿串交单！\n若连成 5 颗，会原地合成 1 颗爆裂火珠！',
    tip: '引爆火珠可炸碎周围 3×3 全部珠子与障碍。',
  },
  {
    id: 'v2-frozen',
    levelId: 4,
    title: '冰冻彩珠',
    iconPiece: { kind: 'frozen', color: 0, layers: 1 },
    description: '冰冻珠不能移动，\n但可以参与同色 4 连！',
    tip: '把同色珠移到它身旁连成 4 颗即可破冰交单。',
  },
  {
    id: 'v2-wild-master',
    levelId: 6,
    title: '彩虹万能珠',
    iconPiece: { kind: 'wild' },
    description: '可代替任意颜色穿串！\n6 连或交叉双串也会原地送你彩虹珠。',
    tip: '巧用彩虹珠一举拿下「5连大师串」！',
  },
  {
    id: 'v2-block',
    levelId: 7,
    title: '石块障碍',
    iconPiece: { kind: 'block', layers: 1 },
    description: '石块挡住通路，不能移动。\n在它身旁完成穿串即可震碎石块！',
    tip: '爆裂火珠与十字清障也能直接秒碎石块。',
  },
  {
    id: 'v2-chain',
    levelId: 12,
    title: '锁链彩珠',
    iconPiece: { kind: 'chain', color: 0, layers: 1 },
    description: '被金链锁住但可参与连线。\n连线一次即可破锁解救！',
    tip: '解救后彩珠恢复自由，还能继续用来穿串。',
  },
  {
    id: 'v2-cyan-snowflake',
    levelId: 31,
    title: '冰糖青雪花珠登场',
    iconPiece: { kind: 'normal', color: 6 },
    description: '欢迎来到「冰雪甜心」章节！\n全新第 7 色「冰糖青」雪花彩珠正式加入手链工坊。',
    tip: '七色齐聚，留意右上角手链配色，优先连出订单缺色！',
  },
  {
    id: 'v2-double-chain',
    levelId: 46,
    title: '双层金锁彩珠',
    iconPiece: { kind: 'chain', color: 2, layers: 2 },
    description: '带有「×2」徽章的彩珠被双层金锁封印，\n需要连线 2 次才能彻底破锁解救！',
    tip: '第 1 次连线拆掉外锁，第 2 次连线彻底解封。',
  },
  {
    id: 'v2-double-block',
    levelId: 61,
    title: '加固双层巨石',
    iconPiece: { kind: 'block', layers: 2 },
    description: '带有「×2」铁框的巨石更加坚固，\n需要贴边穿串或火珠轰炸 2 次才能粉碎！',
    tip: '巧用 5 连爆裂火珠或「十字清障」快速破开通路。',
  },
  {
    id: 'v2-grand-9x9',
    levelId: 76,
    title: '9×9 极光大坊开启',
    iconPiece: { kind: 'wild' },
    description: '工坊升级为 9×9 宏大棋盘！\n更宽敞的走位空间，更适合布置 5 连与交叉双串！',
    tip: '大盘面多攒 5 连火珠与彩虹珠，爽快连爆交大单！',
  },
] as const;

export function getSpecialPieceIntros(levelId: number): SpecialPieceIntroDef[] {
  return SPECIAL_PIECE_INTROS.filter(intro => intro.levelId === levelId);
}

export function hasSeenSpecialPieceIntro(id: string): boolean {
  const seen = _loadSeenIntros();
  return seen.includes(id);
}

export function markSpecialPieceIntroSeen(id: string): void {
  const seen = new Set(_loadSeenIntros());
  seen.add(id);
  PersistService.writeJSON(SEEN_SPECIAL_INTROS_KEY, [...seen]);
}

function _loadSeenIntros(): string[] {
  const parsed = PersistService.readJSON<unknown>(SEEN_SPECIAL_INTROS_KEY);
  return Array.isArray(parsed) ? parsed.filter(item => typeof item === 'string') : [];
}
