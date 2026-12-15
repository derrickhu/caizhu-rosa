import { BALL_COLORS } from '@/config/GameConfig';

export type PieceKind =
  | 'normal'
  | 'wild'
  | 'bomb'
  | 'rocket'
  | 'frozen'
  | 'chain'
  | 'block'
  | 'mystery'
  | 'pillar';

export interface NormalPiece {
  kind: 'normal';
  color: number;
}

export interface WildPiece {
  kind: 'wild';
}

export interface BombPiece {
  kind: 'bomb';
  color: number;
}

/** Match-3 Candy Rocket: movable, acts as wildcard in lines, OR double-tap to blast entire row/col! */
export interface RocketPiece {
  kind: 'rocket';
  axis: 'h' | 'v';
}

export interface FrozenPiece {
  kind: 'frozen';
  color: number;
  layers: 1;
}

/** Locked by iron/gold chains: immovable until unlocked by line match or blast (1-2 layers). */
export interface ChainPiece {
  kind: 'chain';
  color: number;
  layers: 1 | 2;
}

/** Honey-oak wooden crate: takes 1 layer damage from adjacent line matches OR explosions (1-2 layers). */
export interface BlockPiece {
  kind: 'block';
  layers: 1 | 2;
}

/** Blindbox Mystery Gift Cube (?): cracks open on any adjacent match/blast into a helpful piece or powerup! */
export interface MysteryPiece {
  kind: 'mystery';
}

/** Permanent decorative honey-oak board divider carving shaped arena terrains (indestructible). */
export interface PillarPiece {
  kind: 'pillar';
}

export type Piece =
  | NormalPiece
  | WildPiece
  | BombPiece
  | RocketPiece
  | FrozenPiece
  | ChainPiece
  | BlockPiece
  | MysteryPiece
  | PillarPiece;

export type CellValue = Piece | null;

export interface SpecialPieceChances {
  wildBallChance?: number;
  bombBallChance?: number;
  rocketBallChance?: number;
  frozenBallChance?: number;
  chainBallChance?: number;
  blockChance?: number;
  mysteryChance?: number;
}

export type PieceSpawnKind = 'wild' | 'bomb' | 'rocket_h' | 'rocket_v' | 'frozen' | 'chain' | 'block' | 'mystery';

export function createNormalPiece(color: number): NormalPiece {
  return { kind: 'normal', color };
}

export function clonePiece(piece: Piece): Piece {
  return { ...piece } as Piece;
}

export function cloneCell(cell: CellValue): CellValue {
  return cell ? clonePiece(cell) : null;
}

export function getPieceColor(piece: Piece | null): number | null {
  if (!piece) return null;
  switch (piece.kind) {
    case 'normal':
    case 'bomb':
    case 'frozen':
    case 'chain':
      return piece.color;
    default:
      return null;
  }
}

export function getPieceDisplayColor(piece: Piece | null): number {
  if (!piece) return 0xCCCCCC;
  if (piece.kind === 'wild') return 0xFFFFFF;
  if (piece.kind === 'bomb') return 0xF39C12;
  if (piece.kind === 'rocket') return piece.axis === 'h' ? 0xEF4444 : 0x3B82F6;
  if (piece.kind === 'block') return 0xC68642;
  if (piece.kind === 'mystery') return 0x26A69A;
  if (piece.kind === 'pillar') return 0xB8895A;
  const color = getPieceColor(piece);
  return color === null ? 0xCCCCCC : (BALL_COLORS[color] ?? 0xCCCCCC);
}

/** Fix: chain, frozen, block, mystery, and pillar are all immovable! Rockets & wilds move freely. */
export function isMovablePiece(piece: Piece | null): boolean {
  if (!piece) return false;
  return (
    piece.kind !== 'frozen'
    && piece.kind !== 'chain'
    && piece.kind !== 'block'
    && piece.kind !== 'mystery'
    && piece.kind !== 'pillar'
  );
}

export function isLineParticipant(piece: Piece | null): boolean {
  if (!piece) return false;
  return piece.kind !== 'block' && piece.kind !== 'mystery' && piece.kind !== 'pillar';
}

export function pieceMatchesColor(piece: Piece | null, color: number): boolean {
  if (!piece || !isLineParticipant(piece)) return false;
  if (piece.kind === 'wild' || piece.kind === 'rocket') return true;
  return getPieceColor(piece) === color;
}

export function isWildPiece(piece: Piece | null): boolean {
  return piece?.kind === 'wild';
}

export function isBombPiece(piece: Piece | null): boolean {
  return piece?.kind === 'bomb';
}

export function isRocketPiece(piece: Piece | null): piece is RocketPiece {
  return piece?.kind === 'rocket';
}

export function isBlockPiece(piece: Piece | null): piece is BlockPiece {
  return piece?.kind === 'block';
}

export function isMysteryPiece(piece: Piece | null): piece is MysteryPiece {
  return piece?.kind === 'mystery';
}

export function isPillarPiece(piece: Piece | null): piece is PillarPiece {
  return piece?.kind === 'pillar';
}

export function isDamagedByLine(piece: Piece): boolean {
  return piece.kind !== 'block' && piece.kind !== 'mystery' && piece.kind !== 'pillar';
}

export function damagePieceByLine(piece: Piece): CellValue {
  if (piece.kind === 'pillar') return piece;
  if (piece.kind === 'frozen') return createNormalPiece(piece.color);
  if (piece.kind === 'chain') {
    if (piece.layers > 1) return { ...piece, layers: 1 };
    return createNormalPiece(piece.color);
  }
  return null;
}

export function damagePieceByExplosion(piece: Piece): CellValue {
  if (piece.kind === 'pillar') return piece;
  if (piece.kind === 'block') {
    if (piece.layers > 1) return { ...piece, layers: 1 };
    return null;
  }
  return damagePieceByLine(piece);
}

export function rollSpawnPiece(
  colorCount: number,
  chances: SpecialPieceChances = {},
  rng: () => number = Math.random,
): Piece {
  const color = Math.floor(rng() * colorCount);
  let cursor = 0;
  const rand = rng();

  cursor += chances.wildBallChance ?? 0;
  if (rand < cursor) return { kind: 'wild' };

  cursor += chances.rocketBallChance ?? 0;
  if (rand < cursor) return { kind: 'rocket', axis: rng() < 0.5 ? 'h' : 'v' };

  cursor += chances.bombBallChance ?? 0;
  if (rand < cursor) return { kind: 'bomb', color };

  cursor += chances.mysteryChance ?? 0;
  if (rand < cursor) return { kind: 'mystery' };

  cursor += chances.frozenBallChance ?? 0;
  if (rand < cursor) return { kind: 'frozen', color, layers: 1 };

  cursor += chances.chainBallChance ?? 0;
  if (rand < cursor) return { kind: 'chain', color, layers: 1 };

  cursor += chances.blockChance ?? 0;
  if (rand < cursor) return { kind: 'block', layers: 1 };

  return createNormalPiece(color);
}

export function createSpecialPiece(
  kind: PieceSpawnKind,
  colorCount: number,
  rng: () => number = Math.random,
): Piece {
  const color = Math.floor(rng() * colorCount);
  switch (kind) {
    case 'wild':
      return { kind: 'wild' };
    case 'bomb':
      return { kind: 'bomb', color };
    case 'rocket_h':
      return { kind: 'rocket', axis: 'h' };
    case 'rocket_v':
      return { kind: 'rocket', axis: 'v' };
    case 'frozen':
      return { kind: 'frozen', color, layers: 1 };
    case 'chain':
      return { kind: 'chain', color, layers: 1 };
    case 'block':
      return { kind: 'block', layers: 1 };
    case 'mystery':
      return { kind: 'mystery' };
  }
}
