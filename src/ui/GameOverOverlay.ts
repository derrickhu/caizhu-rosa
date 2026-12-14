import * as PIXI from 'pixi.js';
import { Game } from '@/core/Game';
import { TweenManager, Ease } from '@/core/TweenManager';
import { EventBus } from '@/core/EventBus';
import { shareClassicRecord } from '@/core/ShareService';
import { loadImageTexture } from '@/utils/imageTexture';
import { createCandyTextStyle, createCreamTextStyle } from '@/utils/fontLoader';
import { createCreamModalPanel, createJellyButton } from '@/ui/NineSliceUi';

const PANEL_W = 516;
const PANEL_H = 540;

export class GameOverOverlay extends PIXI.Container {
  private _panel: PIXI.Container;
  private _shellLayer: PIXI.Container;
  private _badgeLayer: PIXI.Container;
  private _btnLayer: PIXI.Container;
  private _scoreText: PIXI.Text;
  private _bestText: PIXI.Text;
  private _recordShareScore = 0;
  private _starTex: PIXI.Texture | null = null;

  constructor() {
    super();
    this.visible = false;
    this.eventMode = 'static';

    const backdrop = new PIXI.Graphics();
    backdrop.beginFill(0x0E1F2A, 0.62);
    backdrop.drawRect(0, 0, Game.logicWidth, Game.logicHeight);
    backdrop.endFill();
    backdrop.eventMode = 'static';
    this.addChild(backdrop);

    this._panel = new PIXI.Container();
    this._panel.eventMode = 'static';
    this._panel.on('pointerdown', (e) => e.stopPropagation());
    this.addChild(this._panel);

    this._shellLayer = new PIXI.Container();
    this._panel.addChild(this._shellLayer);

    const card = new PIXI.Graphics();
    card.lineStyle(2.5, 0xE7D5B7, 0.92);
    card.beginFill(0xF6EAD3, 0.95);
    card.drawRoundedRect(-208, -172, 416, 206, 26);
    card.endFill();
    this._panel.addChild(card);

    this._badgeLayer = new PIXI.Container();
    this._panel.addChild(this._badgeLayer);

    const caption = new PIXI.Text('最终得分', createCreamTextStyle({
      fontSize: 22,
      fill: 0x8A633C,
    }));
    caption.anchor.set(0.5, 0.5);
    caption.y = -132;
    this._panel.addChild(caption);

    this._scoreText = new PIXI.Text('0', createCandyTextStyle({
      fontSize: 68,
      fill: 0xFFCB2F,
      stroke: 0x7A3D04,
      strokeThickness: 7.5,
      shadowDistance: 3,
    }));
    this._scoreText.anchor.set(0.5, 0.5);
    this._scoreText.y = -62;
    this._panel.addChild(this._scoreText);

    this._bestText = new PIXI.Text('历史最高 0 分', createCreamTextStyle({
      fontSize: 23,
      fill: 0x5B4229,
    }));
    this._bestText.anchor.set(0.5, 0.5);
    this._bestText.y = 4;
    this._panel.addChild(this._bestText);

    this._btnLayer = new PIXI.Container();
    this._panel.addChild(this._btnLayer);

    void loadImageTexture('subpkg_assets/images/ui/star_3d_gold.png').then((tex) => {
      this._starTex = tex;
    });
  }

  show(score: number, bestScore: number): void {
    const isNewRecord = score > 0 && score >= bestScore;
    this._recordShareScore = score;

    this._shellLayer.removeChildren();
    this._shellLayer.addChild(createCreamModalPanel({
      width: PANEL_W,
      height: PANEL_H,
      title: isNewRecord ? '刷新纪录！' : '本局结算',
      ribbonVariant: isNewRecord ? 'gold' : 'teal',
    }));

    this._badgeLayer.removeChildren();
    if (isNewRecord && this._starTex) {
      for (const sx of [-152, 152]) {
        const sp = new PIXI.Sprite(this._starTex);
        sp.anchor.set(0.5, 0.5);
        sp.width = 56;
        sp.height = 56;
        sp.x = sx;
        sp.y = -132;
        this._badgeLayer.addChild(sp);
      }
    }

    this._scoreText.text = String(score);
    this._bestText.text = isNewRecord ? '太强啦！创造了全新个人纪录！' : `历史最高纪录：${bestScore} 分`;

    this._btnLayer.removeChildren();
    if (isNewRecord) {
      const shareBtn = createJellyButton({
        label: '炫耀战绩',
        variant: 'gold',
        width: 186,
        height: 76,
        fontSize: 26,
        onTap: () => {
          shareClassicRecord(this._recordShareScore);
        },
      });
      shareBtn.x = -102;
      shareBtn.y = 118;
      this._btnLayer.addChild(shareBtn);

      const restartBtn = createJellyButton({
        label: '再来一局',
        variant: 'green',
        width: 186,
        height: 76,
        fontSize: 26,
        onTap: () => {
          this.hide();
          EventBus.emit('game:restart');
        },
      });
      restartBtn.x = 102;
      restartBtn.y = 118;
      this._btnLayer.addChild(restartBtn);
    } else {
      const restartBtn = createJellyButton({
        label: '再来一局',
        variant: 'green',
        width: 356,
        height: 82,
        fontSize: 30,
        onTap: () => {
          this.hide();
          EventBus.emit('game:restart');
        },
      });
      restartBtn.y = 122;
      this._btnLayer.addChild(restartBtn);
    }

    this._panel.x = Game.logicWidth / 2;
    this._panel.y = Game.logicHeight / 2;
    this._panel.scale.set(0.55);
    this._panel.alpha = 0;
    this.visible = true;

    TweenManager.to({ target: this._panel.scale, props: { x: 1, y: 1 }, duration: 0.32, ease: Ease.easeOutBack });
    TweenManager.to({ target: this._panel, props: { alpha: 1 }, duration: 0.22 });
  }

  hide(): void {
    this.visible = false;
  }
}
