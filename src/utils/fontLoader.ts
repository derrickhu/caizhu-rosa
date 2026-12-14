import * as PIXI from 'pixi.js';

declare const wx: any;
declare const tt: any;

const HEAVY_FONT_PATH = 'subpkg_assets/fonts/UiFontHeavy.ttf';
const MEDIUM_FONT_PATH = 'subpkg_assets/fonts/UiFontMedium.ttf';

let _heavyFamily = 'CaizhuRoundedHeavy, PingFang SC, Microsoft YaHei, sans-serif';
let _mediumFamily = 'CaizhuRoundedMedium, PingFang SC, Microsoft YaHei, sans-serif';
let _loaded = false;

async function loadSingleFont(path: string, alias: string): Promise<string | null> {
  const platform: any =
    typeof tt !== 'undefined' ? tt :
    typeof wx !== 'undefined' ? wx : null;

  // WeChat / Douyin MiniGame native font loader — MUST use exact returned family name!
  if (platform && typeof platform.loadFont === 'function') {
    try {
      const loadedName = platform.loadFont(path);
      if (typeof loadedName === 'string' && loadedName.trim().length > 0) {
        return loadedName.trim();
      }
    } catch (e) {
      console.warn(`[fontLoader] minigame loadFont failed for ${path}:`, e);
    }
  }

  // Browser / Vite Dev / Headless Chromium FontFace API
  if (typeof FontFace !== 'undefined' && typeof document !== 'undefined' && document.fonts) {
    try {
      const face = new FontFace(alias, `url(${path})`);
      const loaded = await Promise.race([
        face.load(),
        new Promise<null>((resolve) => setTimeout(() => resolve(null), 2500)),
      ]);
      if (loaded) {
        document.fonts.add(loaded);
        return alias;
      }
    } catch (e) {
      console.warn(`[fontLoader] web FontFace failed for ${path}:`, e);
    }
  }

  return null;
}

export async function loadGameFonts(): Promise<void> {
  if (_loaded) return;
  const [heavy, medium] = await Promise.all([
    loadSingleFont(HEAVY_FONT_PATH, 'CaizhuRoundedHeavy'),
    loadSingleFont(MEDIUM_FONT_PATH, 'CaizhuRoundedMedium'),
  ]);
  if (heavy) {
    _heavyFamily = `${heavy}, PingFang SC, Microsoft YaHei, sans-serif`;
  }
  if (medium) {
    _mediumFamily = `${medium}, PingFang SC, Microsoft YaHei, sans-serif`;
  }
  _loaded = true;
}

export function getHeavyFont(): string {
  return _heavyFamily;
}

export function getMediumFont(): string {
  return _mediumFamily;
}

/**
 * Overseas T0 Candy Display Typography:
 * White/warm-cream bold rounded font with same-hue deep rounded outline + crisp short shadow.
 */
export function createCandyTextStyle(opts: {
  fontSize: number;
  fill?: number | string | string[];
  stroke?: number;
  strokeThickness?: number;
  shadowColor?: number;
  shadowDistance?: number;
  align?: 'left' | 'center' | 'right';
  wordWrapWidth?: number;
  letterSpacing?: number;
}): PIXI.TextStyle {
  const stroke = opts.stroke ?? 0x124B5C;
  return new PIXI.TextStyle({
    fontFamily: getHeavyFont(),
    fontSize: opts.fontSize,
    fontWeight: 'bold',
    fill: opts.fill ?? ['#FFFFFF', '#FFF8E1'],
    stroke,
    strokeThickness: opts.strokeThickness ?? Math.max(4, Math.round(opts.fontSize * 0.16)),
    lineJoin: 'round',
    dropShadow: true,
    dropShadowColor: opts.shadowColor ?? stroke,
    dropShadowBlur: 2,
    dropShadowDistance: opts.shadowDistance ?? 3,
    dropShadowAlpha: 0.42,
    align: opts.align ?? 'center',
    wordWrap: !!opts.wordWrapWidth,
    wordWrapWidth: opts.wordWrapWidth,
    letterSpacing: opts.letterSpacing ?? 1,
  });
}

/**
 * Clean high-contrast dark text on warm-cream / ivory plaques (ZERO outline per studio UI rule!).
 */
export function createCreamTextStyle(opts: {
  fontSize: number;
  fill?: number;
  heavy?: boolean;
  align?: 'left' | 'center' | 'right';
  wordWrap?: boolean;
  wordWrapWidth?: number;
  breakWords?: boolean;
  lineHeight?: number;
}): PIXI.TextStyle {
  return new PIXI.TextStyle({
    fontFamily: opts.heavy ? getHeavyFont() : getMediumFont(),
    fontSize: opts.fontSize,
    fontWeight: opts.heavy ? 'bold' : 'normal',
    fill: opts.fill ?? 0x4A2B1D,
    align: opts.align ?? 'center',
    wordWrap: opts.wordWrap ?? !!opts.wordWrapWidth,
    wordWrapWidth: opts.wordWrapWidth,
    breakWords: opts.breakWords,
    lineHeight: opts.lineHeight,
  });
}
