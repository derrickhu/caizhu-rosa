import * as PIXI from 'pixi.js';
import { loadImageTexture } from './imageTexture';

/**
 * Creates a full-bleed background container using UNIFORM aspect-cover scaling
 * (never stretches or distorts vertically on 19.5:9 / 20:9 tall phones or iPad!).
 * Preserves exact vertical landmarks (countertop %, shelf %, apron %) across tall phones.
 */
export function createBgSprite(
  imagePath: string,
  width: number,
  height: number,
  fallbackColor: number,
): PIXI.Container {
  const container = new PIXI.Container();

  const fallback = new PIXI.Graphics();
  fallback.beginFill(fallbackColor);
  fallback.drawRect(0, 0, width, height);
  fallback.endFill();
  container.addChild(fallback);

  loadImageTexture(imagePath).then((texture) => {
    if (!texture || container.destroyed) return;
    const sprite = new PIXI.Sprite(texture);
    sprite.anchor.set(0.5, 0.5);
    sprite.x = width / 2;
    sprite.y = height / 2;
    const scale = Math.max(width / Math.max(1, texture.width), height / Math.max(1, texture.height));
    sprite.scale.set(scale, scale);
    container.addChild(sprite);
  });

  return container;
}
