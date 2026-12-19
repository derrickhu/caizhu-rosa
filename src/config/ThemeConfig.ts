import { AD_UNITS } from '@/config/AdConfig';
import type { UnlockCondition } from '@/config/SkinConfig';

export type ThemeTopStageKind = 'toyshop_mascot' | 'oak_chute' | 'harbor_pier';
export type PieceSfxStyle = 'pvc' | 'glass' | 'wood';

export interface ThemePackDef {
  id: string;
  name: string;
  subtitle: string;
  unlock: UnlockCondition;
  homeBg: string;
  gameBg: string;
  previewPath: string;
  boardFrame: string;
  cellLight: string;
  cellTint: string;
  topStageKind: ThemeTopStageKind;
  defaultPieceId: string;
  /** Accent colors for dynamic HUD/UI cohesion */
  palette: {
    fallbackBg: number;
    hudStroke: number;
    hudNumberFill: number;
    hudLabelFill: number;
    accentPillBg: number;
    accentPillBorder: number;
  };
}

export interface PiecePackDef {
  id: string;
  name: string;
  subtitle: string;
  unlock: UnlockCondition;
  /** High-DPI 3D-baked sheet path (7 cols × 1 or 3 rows of 192×192), or null for legacy sheet */
  highDpiSheetPath?: string;
  frameSize: number;
  /** Number of animation rows: 1 = front only, 3 = [front, tilt_l, tilt_r] */
  poseRows: 1 | 3;
  /** Optional expressive match-celebration action strip (7 cols × 1 row, constant-PPU oversized cell e.g. 224×224) */
  actionSheetPath?: string;
  actionFrameSize?: number;
  /** Fallback row in legacy orb_skins_sheet.png if highDpiSheetPath is omitted */
  legacyRow?: number;
  sfxStyle: PieceSfxStyle;
  /** 7-color shard explosion palette (matches 0..6 color indices) */
  shardColors: readonly [number, number, number, number, number, number, number];
}

export const THEME_PACKS: readonly ThemePackDef[] = [
  {
    id: 'toyshop',
    name: '晴空潮玩馆',
    subtitle: '柴犬掌柜 · 水晶扭蛋机 · 白瓷薄荷台',
    unlock: { type: 'default' },
    homeBg: 'subpkg_assets/images/themes/toyshop/home_bg.jpg',
    gameBg: 'subpkg_assets/images/themes/toyshop/game_bg.jpg',
    previewPath: 'subpkg_assets/images/themes/toyshop/home_bg.jpg',
    boardFrame: 'subpkg_assets/images/themes/toyshop/board_frame.png',
    cellLight: 'subpkg_assets/images/themes/toyshop/cell_light.png',
    cellTint: 'subpkg_assets/images/themes/toyshop/cell_tint.png',
    topStageKind: 'toyshop_mascot',
    defaultPieceId: 'blindbox',
    palette: {
      fallbackBg: 0x32B2FF,
      hudStroke: 0x125496,
      hudNumberFill: 0x1A3D6B,
      hudLabelFill: 0x4E7299,
      accentPillBg: 0x2299F2,
      accentPillBorder: 0xFFF7E4,
    },
  },
  {
    id: 'oak_tabletop',
    name: '阳光桌游馆',
    subtitle: '北欧橡木 · 香槟金盘 · 经典极简',
    unlock: { type: 'levelOrAd', level: 15, adUnitId: AD_UNITS.rewardMeta },
    homeBg: 'subpkg_skins/images/themes/oak/home_bg.jpg',
    gameBg: 'subpkg_skins/images/themes/oak/game_bg.jpg',
    previewPath: 'subpkg_skins/images/themes/oak/preview_showcase.jpg',
    boardFrame: 'subpkg_skins/images/themes/oak/board_frame.png',
    cellLight: 'subpkg_skins/images/themes/oak/cell_light.png',
    cellTint: 'subpkg_skins/images/themes/oak/cell_tint.png',
    topStageKind: 'oak_chute',
    defaultPieceId: 'crystal_core',
    palette: {
      fallbackBg: 0x527882,
      hudStroke: 0x2A4752,
      hudNumberFill: 0x2C454F,
      hudLabelFill: 0x6C7E85,
      accentPillBg: 0xD96548,
      accentPillBorder: 0xFFF6E6,
    },
  },
  {
    id: 'sunny_harbor',
    name: '晴空海港',
    subtitle: '微缩灯塔箱庭 · 漂流木盘 · 木船预告',
    unlock: { type: 'levelOrAd', level: 25, adUnitId: AD_UNITS.rewardMeta },
    homeBg: 'subpkg_skins/images/themes/harbor/home_bg.jpg',
    gameBg: 'subpkg_skins/images/themes/harbor/game_bg.jpg',
    previewPath: 'subpkg_skins/images/themes/harbor/home_bg.jpg',
    boardFrame: 'subpkg_skins/images/themes/harbor/board_frame.png',
    cellLight: 'subpkg_skins/images/themes/harbor/cell_light.png',
    cellTint: 'subpkg_skins/images/themes/harbor/cell_tint.png',
    topStageKind: 'harbor_pier',
    defaultPieceId: 'harbor_morph',
    palette: {
      fallbackBg: 0x58B4C4,
      hudStroke: 0x164E6B,
      hudNumberFill: 0x1A4C66,
      hudLabelFill: 0x5D7B8A,
      accentPillBg: 0x1E7CA8,
      accentPillBorder: 0xFFF5DE,
    },
  },
];

export const PIECE_PACKS: readonly PiecePackDef[] = [
  {
    id: 'blindbox',
    name: 'Q弹盲盒萌趣球',
    subtitle: '7色3D潮玩手办 · 软弹手绘质感',
    unlock: { type: 'default' },
    highDpiSheetPath: 'subpkg_assets/images/pieces/blindbox_sheet.png',
    frameSize: 192,
    poseRows: 3,
    actionSheetPath: 'subpkg_assets/images/pieces/blindbox_action_sheet.png',
    actionFrameSize: 224,
    sfxStyle: 'pvc',
    shardColors: [0xF04552, 0xFFD029, 0x2F7CF2, 0x34C759, 0x8F52F5, 0xFF8124, 0x1CCAD8],
  },
  {
    id: 'crystal_core',
    name: '双层晶透琉璃核',
    subtitle: '经典7色浮雕内芯 · 极致速读手感',
    unlock: { type: 'levelOrAd', level: 8, adUnitId: AD_UNITS.rewardMeta },
    highDpiSheetPath: 'subpkg_assets/images/pieces/crystal_core_sheet.png',
    frameSize: 192,
    poseRows: 1,
    sfxStyle: 'glass',
    shardColors: [0xFF4757, 0xFFC312, 0x1E90FF, 0x2ED573, 0x9B59B6, 0xFF7F50, 0x00D2D3],
  },
  {
    id: 'harbor_morph',
    name: '晴空海港变形物',
    subtitle: '救生圈/指南针/贝壳/船舵场景融入',
    unlock: { type: 'levelOrAd', level: 25, adUnitId: AD_UNITS.rewardMeta },
    highDpiSheetPath: 'subpkg_skins/images/pieces/harbor_morph_sheet.png',
    frameSize: 192,
    poseRows: 3,
    sfxStyle: 'wood',
    shardColors: [0xE63946, 0xF4B942, 0x2980B9, 0x2ECC71, 0x9B51E0, 0xEB7A28, 0x22C7D6],
  },
];

export const DEFAULT_THEME_ID = 'toyshop';
export const DEFAULT_PIECE_PACK_ID = 'blindbox';

export function getThemePackById(id: string): ThemePackDef {
  return THEME_PACKS.find((t) => t.id === id) ?? THEME_PACKS[0];
}

export function getPiecePackById(id: string): PiecePackDef | undefined {
  return PIECE_PACKS.find((p) => p.id === id);
}
