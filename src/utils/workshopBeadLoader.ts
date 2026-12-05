import * as PIXI from 'pixi.js';
import { DEFAULT_ORB_SKIN_ID } from '@/config/SkinConfig';
import { SkinManager } from '@/managers/SkinManager';
import { getOrbTexture } from '@/utils/orbLoader';

declare const wx: any;
declare const tt: any;

const BEAD_COUNT = 7;
const FALLBACK_SLOT_SIZE = 256;
const SHEET_PATH = 'subpkg_assets/images/workshop_beads_sheet.png';

let _sheetBase: PIXI.BaseTexture | null = null;
const _beadTextures: Array<PIXI.Texture | null> = Array(BEAD_COUNT).fill(null);
let _loaded = false;

export function loadWorkshopBeads(): Promise<void> {
  if (_loaded) return Promise.resolve();

  return new Promise((resolve) => {
    try {
      const platform: any =
        typeof tt !== 'undefined' ? tt :
        typeof wx !== 'undefined' ? wx : null;

      if (platform?.createImage) {
        const img = platform.createImage();
        img.onload = () => {
          try {
            _sheetBase = PIXI.BaseTexture.from(img as any);
            _sliceFrames();
            _loaded = true;
          } catch (e) {
            console.warn('[workshopBeadLoader] texture creation failed', e);
          }
          resolve();
        };
        img.onerror = () => {
          console.warn('[workshopBeadLoader] image load failed');
          resolve();
        };
        img.src = SHEET_PATH;
      } else {
        try {
          _sheetBase = PIXI.BaseTexture.from(SHEET_PATH);
          if (_sheetBase.valid && _sheetBase.width > 0) {
            _sliceFrames();
            _loaded = true;
            resolve();
          } else {
            _sheetBase.once('loaded', () => {
              try {
                _sliceFrames();
                _loaded = true;
              } catch (e) {
                console.warn('[workshopBeadLoader] deferred slice failed', e);
              }
              resolve();
            });
            _sheetBase.once('error', () => {
              console.warn('[workshopBeadLoader] browser load failed');
              resolve();
            });
          }
        } catch (e) {
          console.warn('[workshopBeadLoader] fallback load failed', e);
          resolve();
        }
      }
    } catch (e) {
      console.warn('[workshopBeadLoader] load error', e);
      resolve();
    }
  });
}

function _sliceFrames(): void {
  if (!_sheetBase) return;
  const w = _sheetBase.realWidth || _sheetBase.width || FALLBACK_SLOT_SIZE * BEAD_COUNT;
  const h = _sheetBase.realHeight || _sheetBase.height || FALLBACK_SLOT_SIZE;
  const slotW = Math.floor(w / BEAD_COUNT);
  const slotH = Math.min(h, slotW);
  const yOff = Math.floor((h - slotH) / 2);

  for (let i = 0; i < BEAD_COUNT; i++) {
    _beadTextures[i] = new PIXI.Texture(
      _sheetBase,
      new PIXI.Rectangle(i * slotW, yOff, slotW, slotH),
    );
  }
}

export function getWorkshopBeadTexture(colorIndex: number): PIXI.Texture | null {
  if (colorIndex < 0 || colorIndex >= BEAD_COUNT) return null;
  return _beadTextures[colorIndex] ?? null;
}

/**
 * Returns the bead texture matching the player's currently equipped orb skin:
 * - Default ('glass'): uses the bright 2D workshop candy-crystal beads (`workshop_beads_sheet.png`).
 * - Any equipped skin (flower/jelly/gem/candy/ocean/galaxy/frost/lava): uses that skin's orb texture
 *   so the board, top bracelet orders, staging tray, flying beads, and Workshop stay 100% unified!
 */
export function getActiveBeadTexture(colorIndex: number): PIXI.Texture | null {
  if (colorIndex < 0 || colorIndex >= BEAD_COUNT) return null;
  if (SkinManager.selectedOrbSkinId !== DEFAULT_ORB_SKIN_ID) {
    return getOrbTexture(colorIndex) ?? getWorkshopBeadTexture(colorIndex);
  }
  return getWorkshopBeadTexture(colorIndex) ?? getOrbTexture(colorIndex);
}

export function isWorkshopBeadsLoaded(): boolean {
  return _loaded;
}
