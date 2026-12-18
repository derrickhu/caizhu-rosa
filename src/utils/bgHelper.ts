import { toyshopFrame } from './boardPerspective';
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
  imageOpacity = 1,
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
    // Blend only the backdrop with its existing solid base, leaving the UI untouched.
    sprite.alpha = imageOpacity;
    if (imagePath.endsWith('/toyshop/game_bg.jpg')) {
      const frame = toyshopFrame(width, height);
      sprite.width = frame.width;
      sprite.height = frame.height;
      if (frame.y > 0) {
        for (const bottom of [false, true]) {
          const edge = new PIXI.Sprite(new PIXI.Texture(texture.baseTexture,
            new PIXI.Rectangle(0, bottom ? texture.height - 2 : 0, texture.width, 2)));
          edge.width = frame.width;
          edge.height = frame.y + 1;
          edge.alpha = imageOpacity;
          edge.x = (width - frame.width) / 2;
          edge.y = bottom ? height - edge.height : 0;
          container.addChild(edge);
        }
      }
      container.addChild(sprite);
      return;
    }
    const scale = Math.max(width / Math.max(1, texture.width), height / Math.max(1, texture.height));
    sprite.scale.set(scale, scale);
    container.addChild(sprite);
  });

  return container;
}
