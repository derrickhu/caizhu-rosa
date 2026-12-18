import * as PIXI from 'pixi.js';
import { loadImageTexture } from '@/utils/imageTexture';
import { getHeavyFont } from '@/utils/fontLoader';

const UI = 'subpkg_assets/images/ui/';

/**
 * Bright Toy Boutique Starless 3D Satin Title Ribbons:
 *  - celebration=true  -> Coral-Rose Satin + Champagne Gold + Single 3D Gold Crown (620x244, ZERO rating stars!)
 *  - celebration=false -> Crystal Sky-Blue Satin + Pearl Silver + Single 3D Sky Diamond Gem (620x229, ZERO rating stars!)
 */
export function stageRibbon(title: string, celebration: boolean, width: number): PIXI.Container {
  const root = new PIXI.Container();
  root.name = 'ribbon-' + title;

  const file = celebration ? 'ribbon_celebration_boutique.png' : 'ribbon_cool_boutique.png';
  void loadImageTexture(UI + file).then(tex => {
    if (!tex || root.destroyed) return;
    const art = new PIXI.Sprite(tex);
    art.anchor.set(0.5);
    art.scale.set(width / Math.max(1, tex.width));
    root.addChildAt(art, 0);
  });

  const chars = Array.from(title);
  const size = Math.round(width * Math.min(0.088, 0.44 / Math.max(1, chars.length)));
  const ink = celebration ? 0xA62040 : 0x124794;
  const style = new PIXI.TextStyle({
    fontFamily: getHeavyFont(),
    fontSize: size,
    fontWeight: 'bold',
    fill: celebration ? ['#FFFFFF', '#FFF5D6'] : ['#FFFFFF', '#E6F5FF'],
    stroke: ink,
    strokeThickness: Math.max(4, size * 0.115),
    lineJoin: 'round',
    dropShadow: true,
    dropShadowAngle: Math.PI / 2,
    dropShadowDistance: Math.max(2, size * 0.050),
    dropShadowColor: ink,
    dropShadowBlur: 0,
    padding: 4,
  });

  chars.forEach((char, i) => {
    const glyph = new PIXI.Text(char, style);
    const x = (i - (chars.length - 1) / 2) * size * 1.12;
    glyph.anchor.set(0.5);
    // Centered cleanly in the smooth satin band directly below the gold crown / blue diamond crest
    glyph.position.set(x, width * (celebration ? -0.008 : -0.010) + 0.24 * x * x / width);
    glyph.rotation = 0.46 * x / width;
    root.addChild(glyph);
  });
  return root;
}
