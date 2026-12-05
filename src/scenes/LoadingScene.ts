import * as PIXI from 'pixi.js';
import { Game } from '@/core/Game';
import type { Scene } from '@/core/SceneManager';
import { HEALTH_GAME_ADVISORY } from '@/config/GameConfig';
import { addImageSprite } from '@/utils/imageTexture';

const GAME_TITLE_PATH = 'subpkg_assets/images/home_title_cz5.png';

/**
 * 2D 清新爆款休闲风启动页：
 * - 顶部安全避让微信右上角胶囊（safeTop + 132）
 * - 明亮通透的 2D 梦幻串珠插画 + 奶油白描边糖果进度条 + 清晰健康忠告
 */
export class LoadingScene implements Scene {
  readonly name = 'loading';
  readonly container = new PIXI.Container();

  private _barFill: PIXI.Graphics | null = null;
  private _percentText: PIXI.Text | null = null;
  private _loadedText: PIXI.Text | null = null;
  private _gameTitleAdded = false;
  private _barWidth = 450;
  private _barHeight = 26;

  /** 资源分包就绪后由 main 调用，在安全区下方居中显示 2D 糖果晶体 Logo */
  addGameTitle(): void {
    if (this._gameTitleAdded) return;
    this._gameTitleAdded = true;

    const W = Game.logicWidth;
    const H = Game.logicHeight;
    addImageSprite(this.container, GAME_TITLE_PATH, (sprite) => {
      sprite.anchor.set(0.5, 0.5);
      sprite.x = W / 2;
      sprite.y = Math.max(Game.safeTop + 132, H * 0.165);
      const targetWidth = W * 0.76;
      sprite.width = targetWidth;
      sprite.height = targetWidth * (sprite.texture.height / sprite.texture.width);
    });
  }

  onEnter(): void {
    this.container.removeChildren();

    const W = Game.logicWidth;
    const H = Game.logicHeight;

    const fallback = new PIXI.Graphics();
    fallback.beginFill(0x88B8F8);
    fallback.drawRect(0, 0, W, H);
    fallback.endFill();
    this.container.addChild(fallback);

    const imageLayer = new PIXI.Container();
    this.container.addChild(imageLayer);
    addImageSprite(imageLayer, 'images/loading_screen.png', (sprite) => {
      sprite.width = W;
      sprite.height = H;
    });

    const barX = (W - this._barWidth) / 2;
    const barY = H * 0.795;

    this._percentText = new PIXI.Text('加载中 0%', {
      fontSize: 30,
      fontWeight: 'bold',
      fontFamily: 'PingFang SC, Microsoft YaHei, Arial',
      fill: 0xFFFFFF,
      stroke: 0x2F52B8,
      strokeThickness: 6,
      dropShadow: true,
      dropShadowColor: 0x254196,
      dropShadowBlur: 3,
      dropShadowDistance: 2,
      dropShadowAlpha: 0.35,
    });
    this._percentText.anchor.set(0.5, 0.5);
    this._percentText.x = W / 2;
    this._percentText.y = barY - 30;
    this.container.addChild(this._percentText);

    // Cute 2D candy progress track (creamy white outer rim + soft periwinkle interior)
    const barShadow = new PIXI.Graphics();
    barShadow.beginFill(0x2F52B8, 0.25);
    barShadow.drawRoundedRect(barX, barY + 4, this._barWidth, this._barHeight, this._barHeight / 2);
    barShadow.endFill();
    this.container.addChild(barShadow);

    const barBg = new PIXI.Graphics();
    barBg.lineStyle(4, 0xFFFDF5, 0.98);
    barBg.beginFill(0x5275D6, 0.85);
    barBg.drawRoundedRect(barX, barY, this._barWidth, this._barHeight, this._barHeight / 2);
    barBg.endFill();
    this.container.addChild(barBg);

    this._barFill = new PIXI.Graphics();
    this.container.addChild(this._barFill);

    this._loadedText = new PIXI.Text('正在准备彩珠...', {
      fontSize: 21,
      fontWeight: 'bold',
      fontFamily: 'PingFang SC, Microsoft YaHei, Arial',
      fill: 0xFFFFFF,
      stroke: 0x3657BA,
      strokeThickness: 4,
    });
    this._loadedText.anchor.set(0.5, 0.5);
    this._loadedText.x = W / 2;
    this._loadedText.y = barY + 46;
    this.container.addChild(this._loadedText);

    const healthAdvisory = new PIXI.Text(HEALTH_GAME_ADVISORY, new PIXI.TextStyle({
      fontSize: 17,
      fontWeight: '600',
      fontFamily: 'PingFang SC, Microsoft YaHei, Arial',
      fill: 0xFFFFFF,
      align: 'center',
      lineHeight: 24,
      wordWrap: true,
      wordWrapWidth: W - 76,
      stroke: 0x3657BA,
      strokeThickness: 2.5,
    }));
    healthAdvisory.anchor.set(0.5, 0);
    healthAdvisory.x = W / 2;
    healthAdvisory.y = barY + 72;
    this.container.addChild(healthAdvisory);

    this.setProgress(0, 1);
  }

  setProgress(loaded: number, total: number): void {
    const progress = total > 0 ? Math.min(1, loaded / total) : 0;
    const W = Game.logicWidth;
    const H = Game.logicHeight;
    const barX = (W - this._barWidth) / 2;
    const barY = H * 0.795;
    const inset = 4;
    const innerH = this._barHeight - inset * 2;
    const maxW = this._barWidth - inset * 2;
    const fillWidth = Math.max(innerH, Math.round(maxW * progress));

    if (this._barFill) {
      this._barFill.clear();
      // Sunny mango-lemon glossy candy fill
      this._barFill.beginFill(0xFFBE3D);
      this._barFill.drawRoundedRect(barX + inset, barY + inset, fillWidth, innerH, innerH / 2);
      this._barFill.endFill();
      this._barFill.beginFill(0xFFF3A1, 0.78);
      this._barFill.drawRoundedRect(barX + inset + 6, barY + inset + 2, Math.max(0, fillWidth - 12), 7, 3.5);
      this._barFill.endFill();
    }

    if (this._percentText) {
      this._percentText.text = `加载中 ${Math.round(progress * 100)}%`;
    }
    if (this._loadedText) {
      this._loadedText.text = loaded >= total ? '马上就好啦！' : `正在加载彩珠 ${loaded}/${total}`;
    }
  }
}
