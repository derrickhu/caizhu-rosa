import * as PIXI from 'pixi.js';
import { SkinManager } from '@/managers/SkinManager';
import { PIECE_PACKS, type PiecePackDef } from '@/config/ThemeConfig';
import { loadImageTexture } from '@/utils/imageTexture';
import type { OrbSkinDef } from '@/config/SkinConfig';

export type OrbPose = 'front' | 'tilt_l' | 'tilt_r' | 'action';

const LEGACY_SHEET_PATH = 'subpkg_assets/images/orb_skins_sheet.png';
const ORB_SHEET_COLS = 7;
const LEGACY_FRAME = 96;

/** 用作默认头像的珠子图 */
export const ORB_AVATAR_PATHS: readonly string[] = [
  'subpkg_assets/images/orb_fire.png',
  'subpkg_assets/images/orb_metal.png',
  'subpkg_assets/images/orb_water.png',
  'subpkg_assets/images/orb_grass.png',
  'subpkg_assets/images/orb_shadow.png',
  'subpkg_assets/images/orb_heart.png',
  'subpkg_assets/images/orb_wind.png',
];

const _packBaseTextures = new Map<string, PIXI.BaseTexture>();
const _packActionBaseTextures = new Map<string, PIXI.BaseTexture>();
let _legacyBaseTexture: PIXI.BaseTexture | null = null;
let _activeFrames: Record<OrbPose, (PIXI.Texture | null)[]> = {
  front: [],
  tilt_l: [],
  tilt_r: [],
  action: [],
};
let _activeActionScaleMul = 1;
let _hasActiveActionSheet = false;
let _loaded = false;

async function _loadPackSheet(pack: PiecePackDef): Promise<void> {
  const tasks: Promise<void>[] = [];
  if (pack.highDpiSheetPath && !_packBaseTextures.has(pack.id)) {
    tasks.push(
      loadImageTexture(pack.highDpiSheetPath).then((tex) => {
        if (tex?.baseTexture && tex.baseTexture.valid) {
          _packBaseTextures.set(pack.id, tex.baseTexture);
        }
      }),
    );
  }
  if (pack.actionSheetPath && !_packActionBaseTextures.has(pack.id)) {
    tasks.push(
      loadImageTexture(pack.actionSheetPath).then((tex) => {
        if (tex?.baseTexture && tex.baseTexture.valid) {
          _packActionBaseTextures.set(pack.id, tex.baseTexture);
        }
      }),
    );
  }
  if (tasks.length > 0) await Promise.all(tasks);
}

export async function loadOrbTextures(): Promise<void> {
  if (_loaded) {
    _rebuildActiveFrames();
    return;
  }

  // Load flagship High-DPI 3D piece packs + legacy fallback sheet in parallel
  const tasks: Promise<void>[] = PIECE_PACKS.map((p) => _loadPackSheet(p));
  tasks.push(
    loadImageTexture(LEGACY_SHEET_PATH).then((tex) => {
      if (tex?.baseTexture && tex.baseTexture.valid) {
        _legacyBaseTexture = tex.baseTexture;
      }
    }),
  );

  await Promise.all(tasks);
  _loaded = true;
  _rebuildActiveFrames();
}

function _sliceRow(base: PIXI.BaseTexture, row: number, frameSize: number): (PIXI.Texture | null)[] {
  const realW = base.realWidth || base.width || frameSize * ORB_SHEET_COLS;
  const realH = base.realHeight || base.height || frameSize;
  const fw = Math.min(frameSize, Math.floor(realW / ORB_SHEET_COLS));
  const fh = Math.min(frameSize, realH);
  const clampedRow = Math.min(row, Math.max(0, Math.floor(realH / Math.max(1, fh)) - 1));
  const list: (PIXI.Texture | null)[] = [];
  for (let i = 0; i < ORB_SHEET_COLS; i++) {
    const rect = new PIXI.Rectangle(i * fw, clampedRow * fh, fw, fh);
    list[i] = new PIXI.Texture(base, rect);
  }
  return list;
}

function _rebuildActiveFrames(): void {
  const skin = SkinManager.getSelectedOrbSkin();
  const pack = skin.piecePack;
  _activeActionScaleMul = 1;
  _hasActiveActionSheet = false;
  if (pack) {
    const base = _packBaseTextures.get(pack.id);
    if (base) {
      const front = _sliceRow(base, 0, pack.frameSize);
      const tiltL = pack.poseRows >= 3 ? _sliceRow(base, 1, pack.frameSize) : front;
      const tiltR = pack.poseRows >= 3 ? _sliceRow(base, 2, pack.frameSize) : front;
      const actionBase = _packActionBaseTextures.get(pack.id);
      const actionSize = pack.actionFrameSize || pack.frameSize;
      const action = actionBase ? _sliceRow(actionBase, 0, actionSize) : front;
      if (actionBase) {
        _activeActionScaleMul = actionSize / Math.max(1, pack.frameSize);
        _hasActiveActionSheet = true;
      }
      _activeFrames = { front, tilt_l: tiltL, tilt_r: tiltR, action };
      return;
    }
  }

  if (_legacyBaseTexture) {
    const row = _sliceRow(_legacyBaseTexture, skin.sheetRow, LEGACY_FRAME);
    _activeFrames = { front: row, tilt_l: row, tilt_r: row, action: row };
    return;
  }

  // Fallback to first loaded high-DPI pack
  for (const p of PIECE_PACKS) {
    const base = _packBaseTextures.get(p.id);
    if (base) {
      const front = _sliceRow(base, 0, p.frameSize);
      _activeFrames = { front, tilt_l: front, tilt_r: front, action: front };
      return;
    }
  }
}

export function getOrbPoseScaleMul(pose: OrbPose): number {
  return pose === 'action' ? _activeActionScaleMul : 1;
}

export function hasActiveActionSprites(): boolean {
  return _hasActiveActionSheet;
}

export function getOrbTexture(colorIndex: number): PIXI.Texture | null {
  return _activeFrames.front[colorIndex] ?? null;
}

export function getOrbFrameTexture(colorIndex: number, pose: OrbPose = 'front'): PIXI.Texture | null {
  return _activeFrames[pose][colorIndex] ?? _activeFrames.front[colorIndex] ?? null;
}

export function getOrbSkinPreviewTexture(skin: OrbSkinDef, colorIndex: number): PIXI.Texture | null {
  if (skin.piecePack) {
    const base = _packBaseTextures.get(skin.piecePack.id);
    if (base) {
      const row = _sliceRow(base, 0, skin.piecePack.frameSize);
      return row[colorIndex] ?? null;
    }
  }
  if (_legacyBaseTexture) {
    const row = _sliceRow(_legacyBaseTexture, skin.sheetRow, LEGACY_FRAME);
    return row[colorIndex] ?? null;
  }
  return null;
}

/** Legacy compatibility signature */
export function getOrbSkinTexture(row: number, colorIndex: number): PIXI.Texture | null {
  if (!_legacyBaseTexture) return null;
  const list = _sliceRow(_legacyBaseTexture, row, LEGACY_FRAME);
  return list[colorIndex] ?? null;
}

export async function refreshOrbTextures(): Promise<void> {
  const skin = SkinManager.getSelectedOrbSkin();
  if (
    skin.piecePack &&
    (!_packBaseTextures.has(skin.piecePack.id) ||
      (skin.piecePack.actionSheetPath && !_packActionBaseTextures.has(skin.piecePack.id)))
  ) {
    await _loadPackSheet(skin.piecePack);
  }
  _rebuildActiveFrames();
}

export function isOrbTexturesLoaded(): boolean {
  return _loaded;
}
