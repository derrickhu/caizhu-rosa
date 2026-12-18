import * as PIXI from 'pixi.js';
import { PropType } from '@/config/PropConfig';
import { loadImageTexture } from '@/utils/imageTexture';

export type UiIconName =
  | 'trophy'
  | 'skin'
  | 'daily'
  | 'gift'
  | 'settings'
  | 'back'
  | 'audio'
  | 'videoAd';

const PROP_SHEET_PATH = 'subpkg_assets/images/ui/props_3d_sheet.png';
const PROP_FALLBACK_PATH = 'subpkg_assets/images/prop_icons.png';
const UI_ICON_SHEET_PATH = 'subpkg_assets/images/ui/icons_3d_sheet.png';

const PROP_ICON_INDEX: Record<PropType, number> = {
  [PropType.ColorBlast]: 0,
  [PropType.CrossClear]: 1,
  [PropType.WildNext]: 2,
};

const UI_ICON_INDEX: Record<UiIconName, number> = {
  trophy: 0,
  skin: 1,
  daily: 2,
  gift: 3,
  settings: 4,
  back: 5,
  audio: 6,
  videoAd: 7,
};

const _propTextures = new Map<PropType, PIXI.Texture>();
const _uiIconTextures = new Map<UiIconName, PIXI.Texture>();
let _loaded = false;

function _sliceHorizontal(base: PIXI.BaseTexture, count: number): PIXI.Texture[] {
  const sheetW = base.realWidth || base.width || 256 * count;
  const sheetH = base.realHeight || base.height || 256;
  const slotW = Math.floor(sheetW / count);
  const slotH = Math.min(sheetH, slotW);
  const offsetY = Math.floor((sheetH - slotH) / 2);
  const out: PIXI.Texture[] = [];
  for (let i = 0; i < count; i++) {
    out.push(new PIXI.Texture(base, new PIXI.Rectangle(i * slotW, offsetY, slotW, slotH)));
  }
  return out;
}

export async function loadPropIcons(): Promise<void> {
  if (_loaded) return;

  const [propTex, uiTex, ticket] = await Promise.all([
    loadImageTexture(PROP_SHEET_PATH).then((t) => t ?? loadImageTexture(PROP_FALLBACK_PATH)),
    loadImageTexture(UI_ICON_SHEET_PATH),
    loadImageTexture('subpkg_assets/images/ui/icon_ad_ticket_3d.png'),
  ]);

  if (propTex?.baseTexture && propTex.baseTexture.valid) {
    const frames = _sliceHorizontal(propTex.baseTexture, 3);
    _propTextures.clear();
    for (const [propType, idx] of Object.entries(PROP_ICON_INDEX)) {
      if (frames[idx]) _propTextures.set(propType as PropType, frames[idx]);
    }
  }

  if (uiTex?.baseTexture && uiTex.baseTexture.valid) {
    const frames = _sliceHorizontal(uiTex.baseTexture, 8);
    _uiIconTextures.clear();
    for (const [name, idx] of Object.entries(UI_ICON_INDEX)) {
      if (frames[idx]) _uiIconTextures.set(name as UiIconName, frames[idx]);
    }
  }

  if (ticket) _uiIconTextures.set('videoAd', ticket);
  _loaded = true;
}

export function getPropIconTexture(type: PropType): PIXI.Texture | null {
  return _propTextures.get(type) ?? null;
}

export function getUiIconTexture(name: UiIconName): PIXI.Texture | null {
  return _uiIconTextures.get(name) ?? null;
}

export function isPropIconsLoaded(): boolean {
  return _loaded;
}
