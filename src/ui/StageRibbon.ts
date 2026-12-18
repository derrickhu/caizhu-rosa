import * as PIXI from 'pixi.js';
import { loadImageTexture } from '@/utils/imageTexture';
import { getHeavyFont } from '@/utils/fontLoader';

const UI = 'subpkg_assets/images/ui/';

/**
 * Bright Toy Boutique 3D Satin Celebration & Cool Sky-Blue Ribbons:
 *  - celebration=true  -> Coral-Gold 3-Star Ribbon (ribbon_celebration_boutique.png, 620x330)
 *  - celebration=false -> Crystal Sky-Blue Winged-Star Ribbon (ribbon_cool_boutique.png, 620x319)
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
  const size = Math.round(width * Math.min(0.098, 0.49 / Math.max(1, chars.length)));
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
    dropShadowDistance: Math.max(2, size * 0.052),
    dropShadowColor: ink,
    dropShadowBlur: 0,
    padding: 4,
  });

  chars.forEach((char, i) => {
    const glyph = new PIXI.Text(char, style);
    const x = (i - (chars.length - 1) / 2) * size * 1.10;
    glyph.anchor.set(0.5);
    // Gentle arch matched cleanly to the satin belly of both boutique ribbons
    glyph.position.set(x, width * (celebration ? 0.010 : 0.014) + 0.30 * x * x / width);
    glyph.rotation = 0.56 * x / width;
    root.addChild(glyph);
  });
  return root;
}
