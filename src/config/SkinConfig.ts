import { AD_UNITS } from '@/config/AdConfig';
import {
  DEFAULT_PIECE_PACK_ID,
  DEFAULT_THEME_ID,
  PIECE_PACKS,
  THEME_PACKS,
  type PiecePackDef,
  type ThemePackDef,
} from '@/config/ThemeConfig';

export type SkinCategory = 'orb' | 'background';

export type UnlockCondition =
  | { type: 'default' }
  | { type: 'classicScore'; score: number }
  | { type: 'levelReached'; level: number }
  | { type: 'levelOrAd'; level: number; adUnitId: string }
  | { type: 'ad'; adUnitId: string }
  | { type: 'future'; label: string };

export interface BaseSkinDef {
  id: string;
  category: SkinCategory;
  name: string;
  description: string;
  unlock: UnlockCondition;
}

export interface OrbSkinDef extends BaseSkinDef {
  category: 'orb';
  sheetRow: number;
  /** When set, uses the High-DPI 3D-baked PiecePack sheet instead of legacy orb_skins_sheet */
  piecePack?: PiecePackDef;
}

export interface BackgroundSkinDef extends BaseSkinDef {
  category: 'background';
  imagePath: string;
  previewPath: string;
  /** When set, switches the full ThemePack (Home stage + top stage + 3D board + tiles + HUD palette) */
  themePack?: ThemePackDef;
}

export type SkinDef = OrbSkinDef | BackgroundSkinDef;

export const SKIN_REWARDED_AD_UNIT_ID = AD_UNITS.rewardMeta;

export const DEFAULT_ORB_SKIN_ID = DEFAULT_PIECE_PACK_ID;
export const DEFAULT_BACKGROUND_SKIN_ID = DEFAULT_THEME_ID;

export const DEFAULT_CLASSIC_BACKGROUND = THEME_PACKS[0].gameBg;
export const DEFAULT_LEVEL_BACKGROUND = THEME_PACKS[0].gameBg;

export const ORB_SKINS: readonly OrbSkinDef[] = [
  // 100% High-DPI 3D-Baked Piece Packs (Unified Pixar Toy Craft — zero legacy flat 2D marbles!)
  ...PIECE_PACKS.map((pack, idx): OrbSkinDef => ({
    id: pack.id,
    category: 'orb',
    name: pack.name,
    description: pack.subtitle,
    sheetRow: idx,
    unlock: pack.unlock,
    piecePack: pack,
  })),
];

export const BACKGROUND_SKINS: readonly BackgroundSkinDef[] = [
  // Flagship Full 3D Scene Themes (ThemePack: Home + Top Stage + 3D Board + Cells + Palette)
  ...THEME_PACKS.map((theme): BackgroundSkinDef => ({
    id: theme.id,
    category: 'background',
    name: theme.name,
    description: theme.subtitle,
    imagePath: theme.gameBg,
    previewPath: theme.previewPath,
    unlock: theme.unlock,
    themePack: theme,
  })),
];

export const ALL_SKINS: readonly SkinDef[] = [
  ...ORB_SKINS,
  ...BACKGROUND_SKINS,
];

export function getSkinById(id: string): SkinDef | undefined {
  return ALL_SKINS.find((skin) => skin.id === id);
}
