import { SEEN_SPECIAL_INTROS_KEY } from '@/config/CloudConfig';
import { PersistService } from '@/core/PersistService';
import { createNormalPiece, type Piece } from '@/config/PieceConfig';

export interface SpecialPieceIntroDef {
  id: string;
  levelId: number;
  title: string;
  iconPath?: string;
  iconPiece?: Piece;
  description: string;
  tip: string;
}

export const SPECIAL_PIECE_INTROS: readonly SpecialPieceIntroDef[] = [
  {
    id: 'color-green',
    levelId: 2,
    title: '小恐龙登场',
    iconPiece: createNormalPiece(3),
    description: '全新绿色小恐龙加入棋盘，\n凑齐 5 只同色即可消除！',
    tip: '不限步数，攒够目标分立即过关。',
  },
  {
    id: 'color-purple',
    levelId: 3,
    title: '星星果冻块',
    iconPiece: createNormalPiece(4),
    description: '紫色星星块加入棋盘，\n颜色变丰富啦！',
    tip: '优先消除扎堆颜色，保持盘面宽敞。',
  },
  {
    id: 'color-orange',
    levelId: 4,
    title: '元气小橘猫',
    iconPiece: createNormalPiece(5),
    description: '橘色小猫咪登场，\n摆好阵型冲刺目标分！',
    tip: '连续消除可触发最高 ×2.0 连击倍率！',
  },
  {
    id: 'color-cyan',
    levelId: 5,
    title: '七色齐聚',
    iconPiece: createNormalPiece(6),
    description: '青海豹加入，7 色全员到齐！\n通关本关可领免费道具宝箱。',
    tip: '留出移动通路，别让棋盘占满哦。',
  },
  {
    id: 'wild',
    levelId: 6,
    title: '万能彩虹球',
    iconPiece: { kind: 'wild' },
    description: '可代替任意颜色参与五连，\n轻松救场凑双连！',
    tip: '放进关键交叉位能同时消两排。',
  },
  {
    id: 'bomb',
    levelId: 8,
    title: '炸弹彩珠',
    iconPiece: { kind: 'bomb', color: 0 },
    description: '参与连消时引爆周围 3×3，\n一次清空大片障碍！',
    tip: '连线引爆炸弹，瞬间赚取高分。',
  },
  {
    id: 'rocket',
    levelId: 11,
    title: '超能糖果火箭',
    iconPiece: { kind: 'rocket', axis: 'h' },
    description: '凑出 6 连原地合成火箭！\n双击火箭可直接横扫整行或整列！',
    tip: '火箭扫到炸弹还能触发连锁大爆炸！',
  },
  {
    id: 'crate',
    levelId: 14,
    title: '橡木箱障碍',
    iconPiece: { kind: 'block', layers: 2 },
    description: '占格挡路，但紧邻它完成消除\n即可震裂木箱，开荒拓地！',
    tip: '加固木箱敲 2 次碎裂，破箱额外加分。',
  },
  {
    id: 'frozen',
    levelId: 18,
    title: '冰封彩珠',
    iconPiece: { kind: 'frozen', color: 2, layers: 1 },
    description: '被冰封不能移动，\n但可直接参与同色连消破冰！',
    tip: '把同色棋子移到它身旁就能解救它。',
  },
  {
    id: 'mystery',
    levelId: 21,
    title: '潮玩神秘盲盒',
    iconPiece: { kind: 'mystery' },
    description: '紧邻任意消除即可「砰」地拆盒，\n开出急需色或炸弹/万能惊喜！',
    tip: '优先在盲盒旁凑五连，惊喜连连！',
  },
  {
    id: 'gold-tile',
    levelId: 31,
    title: '双倍鎏金砖',
    iconPath: 'subpkg_assets/images/pieces/special_gold_tile.png',
    description: '凡压中发光金砖完成的连消，\n整条连线得分直接 ×2 翻倍！',
    tip: '把五连、六连排在金砖上极速通关！',
  },
  {
    id: 'chain',
    levelId: 36,
    title: '双层锁链珠',
    iconPiece: { kind: 'chain', color: 5, layers: 2 },
    description: '被锁链牢牢锁住无法移动，\n参与连消或爆炸可逐层破锁！',
    tip: '破锁成功额外奖励高额加分！',
  },
] as const;

export function getSpecialPieceIntros(levelId: number, piecePackId: string): SpecialPieceIntroDef[] {
  const colors: Record<string, string> = {
    'color-green': '绿色', 'color-purple': '紫色', 'color-orange': '橙色', 'color-cyan': '青色',
  };
  return SPECIAL_PIECE_INTROS.filter(intro => intro.levelId === levelId).map(intro => {
    const color = colors[intro.id];
    if (!color || piecePackId === 'blindbox') return intro;
    return { ...intro, title: color + '彩珠', description: color + '彩珠加入棋盘，\n连起 5 颗同色彩珠就能消除！' };
  });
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
