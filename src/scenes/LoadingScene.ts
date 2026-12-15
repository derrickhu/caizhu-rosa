import * as PIXI from 'pixi.js';
import { Game } from '@/core/Game';
import type { Scene } from '@/core/SceneManager';
import { HEALTH_GAME_ADVISORY } from '@/config/GameConfig';
import { addImageSprite } from '@/utils/imageTexture';
import { createCandyTextStyle, getHeavyFont } from '@/utils/fontLoader';

const GAME_TITLE_PATH = 'subpkg_assets/images/ui/logo_cz5.png';
const SHIBA_PATH = 'subpkg_assets/images/themes/toyshop/mascot_shiba_loading.png';

export class LoadingScene implements Scene {
  readonly name = 'loading';
  readonly container = new PIXI.Container();

  private _barFill: PIXI.Graphics | null = null;
  private _beadCursor: PIXI.Graphics | null = null;
  private _percentText: PIXI.Text | null = null;
  private _loadedText: PIXI.Text | null = null;
  private _gameTitleAdded = false;
  private _barWidth = 460;
  private _barHeight = 30;
  private _barY = 0;

  /** 资源分包就绪后由 main 调用，在 loading 页展示 3D 标题与柴犬掌柜 */
  addGameTitle(): void {
    if (this._gameTitleAdded) return;
    this._gameTitleAdded = true;

    const W = Game.logicWidth;
    const H = Game.logicHeight;
    addImageSprite(this.container, GAME_TITLE_PATH, (sprite) => {
      sprite.anchor.set(0.5, 0.5);
      sprite.x = W / 2;
      sprite.y = Math.max(Game.safeTop + 128, H * 0.185);
      const targetWidth = Math.min(640, W * 0.86);
      sprite.width = targetWidth;
      sprite.height = targetWidth * (sprite.texture.height / Math.max(1, sprite.texture.width));
    });

    // Fluffy overalls Shiba sitting naturally RIGHT on the sunlit oak wooden counter!
    const shibaY = H * 0.545;
    const shadow = new PIXI.Graphics();
    shadow.beginFill(0x5A3618, 0.24);
    shadow.drawEllipse(W / 2, shibaY + 132, 114, 24);
    shadow.endFill();
    this.container.addChild(shadow);

    addImageSprite(this.container, SHIBA_PATH, (sprite) => {
      sprite.anchor.set(0.5, 0.5);
      sprite.x = W / 2;
      sprite.y = shibaY;
      const size = Math.min(340, W * 0.46);
      sprite.width = size;
      sprite.height = size;
    });
  }

  onEnter(): void {
    this.container.removeChildren();
    this._gameTitleAdded = false;

    const W = Game.logicWidth;
    const H = Game.logicHeight;

    const fallback = new PIXI.Graphics();
    fallback.beginFill(0xDDF2EF);
    fallback.drawRect(0, 0, W, H);
    fallback.endFill();
    this.container.addChild(fallback);

    const imageLayer = new PIXI.Container();
    this.container.addChild(imageLayer);
    addImageSprite(imageLayer, 'images/loading_screen.jpg', (sprite) => {
      sprite.width = W;
      sprite.height = H;
    });

    const barX = (W - this._barWidth) / 2;
    this._barY = Math.round(H * 0.78);

    const loadingLabel = new PIXI.Text('彩珠工坊准备中', createCandyTextStyle({
      fontSize: 34,
      stroke: 0x155666,
      strokeThickness: 6,
      shadowDistance: 2,
    }));
    loadingLabel.anchor.set(0.5);
    loadingLabel.x = W / 2;
    loadingLabel.y = this._barY - 42;
    this.container.addChild(loadingLabel);

    // Chunky cream-beveled wooden/teal progress trough
    const barBg = new PIXI.Graphics();
    barBg.lineStyle(5, 0xFFF7E4, 0.98);
    barBg.beginFill(0x145362, 0.88);
    barBg.drawRoundedRect(barX, this._barY, this._barWidth, this._barHeight, this._barHeight / 2);
    barBg.endFill();
    this.container.addChild(barBg);

    this._barFill = new PIXI.Graphics();
    this.container.addChild(this._barFill);

    this._beadCursor = new PIXI.Graphics();
    this.container.addChild(this._beadCursor);

    this._percentText = new PIXI.Text('0%', createCandyTextStyle({
      fontSize: 22,
      stroke: 0x155666,
      strokeThickness: 4,
      shadowDistance: 1,
    }));
    this._percentText.anchor.set(0.5);
    this._percentText.x = W / 2;
    this._percentText.y = this._barY + this._barHeight / 2;
    this.container.addChild(this._percentText);

    this._loadedText = new PIXI.Text('正在加载 3D 潮玩资源...', createCandyTextStyle({
      fontSize: 21,
      fill: 0xFFF8E6,
      stroke: 0x4A250C,
      strokeThickness: 4,
      shadowDistance: 1.5,
    }));
    this._loadedText.anchor.set(0.5);
    this._loadedText.x = W / 2;
    this._loadedText.y = this._barY + 54;
    this.container.addChild(this._loadedText);

    const healthAdvisory = new PIXI.Text(HEALTH_GAME_ADVISORY, new PIXI.TextStyle({
      fontFamily: getHeavyFont(),
      fontSize: 16,
      fill: 0xFBEAD2,
      align: 'center',
      wordWrap: true,
      wordWrapWidth: W - 80,
      lineHeight: 24,
      dropShadow: true,
      dropShadowColor: 0x3A1B08,
      dropShadowBlur: 3,
      dropShadowDistance: 1.5,
      dropShadowAlpha: 0.72,
    }));
    healthAdvisory.anchor.set(0.5, 0);
    healthAdvisory.x = W / 2;
    healthAdvisory.y = this._barY + 80;
    this.container.addChild(healthAdvisory);

    this.setProgress(0, 1);
  }

  setProgress(loaded: number, total: number): void {
    const progress = total > 0 ? Math.min(1, loaded / total) : 0;
    const W = Game.logicWidth;
    const barX = (W - this._barWidth) / 2;
    const barY = this._barY;
    const inset = 4;
    const fillH = this._barHeight - inset * 2;
    const fillW = Math.max(fillH, Math.round((this._barWidth - inset * 2) * progress));

    if (this._barFill) {
      this._barFill.clear();
      this._barFill.beginFill(0x28C74B, 1);
      this._barFill.drawRoundedRect(barX + inset, barY + inset, fillW, fillH, fillH / 2);
      this._barFill.endFill();
      this._barFill.beginFill(0xA7F3D0, 0.55);
      this._barFill.drawRoundedRect(barX + inset + 6, barY + inset + 3, Math.max(0, fillW - 12), 6, 3);
      this._barFill.endFill();
    }

    if (this._beadCursor) {
      const cx = barX + inset + fillW - fillH / 2;
      const cy = barY + this._barHeight / 2;
      this._beadCursor.clear();
      this._beadCursor.lineStyle(3, 0xFFF7E4, 1);
      this._beadCursor.beginFill(0xFFB81C, 1);
      this._beadCursor.drawCircle(cx, cy, fillH * 0.58);
      this._beadCursor.endFill();
      this._beadCursor.lineStyle(0);
      this._beadCursor.beginFill(0xFFFFFF, 0.7);
      this._beadCursor.drawCircle(cx - 4, cy - 4, 4);
      this._beadCursor.endFill();
    }

    if (this._percentText) {
      this._percentText.text = `${Math.round(progress * 100)}%`;
    }
    if (this._loadedText) {
      this._loadedText.text = loaded >= total ? '准备完成，马上进店！' : `正在加载素材 ${loaded}/${total}`;
    }
  }
}
