import * as PIXI from 'pixi.js';
import { PropType } from '@/config/PropConfig';

declare const wx: any;
declare const tt: any;

const FALLBACK_ICON_SIZE = 256;
const PROP_SLOT_COUNT = 3;

const PROP_ICON_INDEX: Record<PropType, number> = {
  [PropType.ColorBlast]: 0,
  [PropType.CrossClear]: 1,
  [PropType.WildNext]: 2,
};

let _sheetTexture: PIXI.BaseTexture | null = null;
const _iconTextures: Map<PropType, PIXI.Texture> = new Map();
let _loaded = false;

export function loadPropIcons(): Promise<void> {
  if (_loaded) return Promise.resolve();

  return new Promise((resolve) => {
    try {
      // 必须先判 tt 再判 wx，避免抖音宿主注入 wx 兼容对象走错分支
      const platform: any =
        typeof tt !== 'undefined' ? tt :
        typeof wx !== 'undefined' ? wx : null;

      if (platform?.createImage) {
        const img = platform.createImage();
        img.onload = () => {
          try {
            _sheetTexture = PIXI.BaseTexture.from(img as any);
            _createFrames();
            _loaded = true;
          } catch (e) {
            console.warn('[iconLoader] texture creation failed', e);
          }
          resolve();
        };
        img.onerror = () => {
          console.warn('[iconLoader] image load failed');
          resolve();
        };
        img.src = 'subpkg_assets/images/prop_icons.png';
      } else {
        try {
          _sheetTexture = PIXI.BaseTexture.from('subpkg_assets/images/prop_icons.png');
          if (_sheetTexture.valid && _sheetTexture.width > 0) {
            _createFrames();
            _loaded = true;
            resolve();
          } else {
            _sheetTexture.once('loaded', () => {
              try {
                _createFrames();
                _loaded = true;
              } catch (e) {
                console.warn('[iconLoader] deferred frame creation failed', e);
              }
              resolve();
            });
            _sheetTexture.once('error', () => {
              console.warn('[iconLoader] browser texture load failed');
              resolve();
            });
          }
        } catch (e) {
          console.warn('[iconLoader] fallback load failed', e);
          resolve();
        }
      }
    } catch (e) {
      console.warn('[iconLoader] load error', e);
      resolve();
    }
  });
}

function _createFrames(): void {
  if (!_sheetTexture) return;
  const sheetW = _sheetTexture.realWidth || _sheetTexture.width || FALLBACK_ICON_SIZE * PROP_SLOT_COUNT;
  const sheetH = _sheetTexture.realHeight || _sheetTexture.height || FALLBACK_ICON_SIZE;
  const slotW = Math.floor(sheetW / PROP_SLOT_COUNT);
  const slotH = Math.min(sheetH, slotW);

  _iconTextures.clear();
  for (const [propType, index] of Object.entries(PROP_ICON_INDEX)) {
    const rect = new PIXI.Rectangle(
      (index as number) * slotW,
      Math.floor((sheetH - slotH) / 2),
      slotW,
      slotH,
    );
    const texture = new PIXI.Texture(_sheetTexture, rect);
    _iconTextures.set(propType as PropType, texture);
  }
}

export function getPropIconTexture(type: PropType): PIXI.Texture | null {
  return _iconTextures.get(type) ?? null;
}

export function isPropIconsLoaded(): boolean {
  return _loaded;
}
