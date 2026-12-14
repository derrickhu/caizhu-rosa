import * as PIXI from 'pixi.js';
import { Game } from '@/core/Game';
import { TweenManager, Ease } from '@/core/TweenManager';
import { EventBus } from '@/core/EventBus';
import { createCandyTextStyle, createCreamTextStyle } from '@/utils/fontLoader';
import { createCreamModalPanel, createJellyButton } from '@/ui/NineSliceUi';

const PANEL_W = 516;
const PANEL_H = 590;

export interface LevelFailShowOptions {
  score: number;
  passScore: number;
  failReason: string;
  canRevive: boolean;
  onRevive?: () => void;
}

export class LevelFailOverlay extends PIXI.Container {
  private _panel: PIXI.Container;
  private _scoreText: PIXI.Text;
  private _targetText: PIXI.Text;
  private _gapText: PIXI.Text;
  private _btnLayer: PIXI.Container;

  private _onRevive: (() => void) | null = null;

  constructor() {
    super();
    this.visible = false;
    this.eventMode = 'static';

    const backdrop = new PIXI.Graphics();
    backdrop.beginFill(0x0E1F2A, 0.64);
    backdrop.drawRect(0, 0, Game.logicWidth, Game.logicHeight);
    backdrop.endFill();
    backdrop.eventMode = 'static';
    this.addChild(backdrop);

    this._panel = new PIXI.Container();
    this._panel.eventMode = 'static';
    this._panel.on('pointerdown', (e) => e.stopPropagation());
    this.addChild(this._panel);

    const shell = createCreamModalPanel({
      width: PANEL_W,
      height: PANEL_H,
      title: '惜败一步',
      ribbonVariant: 'gold',
    });
    this._panel.addChild(shell);

    const scoreCard = new PIXI.Graphics();
    scoreCard.lineStyle(2.5, 0xE7D5B7, 0.92);
    scoreCard.beginFill(0xF6EAD3, 0.95);
    scoreCard.drawRoundedRect(-214, -214, 428, 224, 26);
    scoreCard.endFill();
    this._panel.addChild(scoreCard);

    this._scoreText = new PIXI.Text('当前 0 分', createCandyTextStyle({
      fontSize: 48,
      fill: 0xFFCB2F,
      stroke: 0x7A3D04,
      strokeThickness: 6.5,
      shadowDistance: 2.5,
    }));
    this._scoreText.anchor.set(0.5, 0.5);
    this._scoreText.y = -152;
    this._panel.addChild(this._scoreText);

    this._targetText = new PIXI.Text('一星目标：0 分', createCreamTextStyle({
      fontSize: 23,
      fill: 0x5B4229,
    }));
    this._targetText.anchor.set(0.5, 0.5);
    this._targetText.y = -92;
    this._panel.addChild(this._targetText);

    const gapPill = new PIXI.Graphics();
    gapPill.lineStyle(2, 0xF59E0B, 0.55);
    gapPill.beginFill(0xFFFBEB, 0.95);
    gapPill.drawRoundedRect(-190, -60, 380, 56, 18);
    gapPill.endFill();
    this._panel.addChild(gapPill);

    this._gapText = new PIXI.Text('', createCreamTextStyle({
      fontSize: 22,
      fill: 0xB45309,
      wordWrap: true,
      wordWrapWidth: 356,
      align: 'center',
    }));
    this._gapText.anchor.set(0.5, 0.5);
    this._gapText.y = -32;
    this._panel.addChild(this._gapText);

    this._btnLayer = new PIXI.Container();
    this._panel.addChild(this._btnLayer);
  }

  show(opts: LevelFailShowOptions): void {
    this._onRevive = opts.onRevive ?? null;

    const gap = Math.max(1, opts.passScore - opts.score);
    this._scoreText.text = `当前 ${opts.score} 分`;
    this._targetText.text = `一星目标：${opts.passScore} 分`;

    this._btnLayer.removeChildren();

    if (opts.canRevive) {
      let reviveLabel = '看广告清盘复活';
      if (opts.failReason === 'step_limit') {
        this._gapText.text = `仅差 ${gap} 分过关！加 10 步直接拿下`;
        reviveLabel = '看广告 +10 步';
      } else if (opts.failReason === 'time_out') {
        this._gapText.text = `仅差 ${gap} 分过关！加 60 秒继续冲`;
        reviveLabel = '看广告 +60 秒';
      } else {
        this._gapText.text = `仅差 ${gap} 分过关！清空 1/3 棋盘续命`;
        reviveLabel = '看广告清盘复活';
      }

      const reviveBtn = createJellyButton({
        label: `▶ ${reviveLabel}`,
        variant: 'green',
        width: 374,
        height: 80,
        fontSize: 28,
        onTap: () => {
          const cb = this._onRevive;
          this.hide();
          cb?.();
        },
      });
      reviveBtn.y = 74;
      this._btnLayer.addChild(reviveBtn);

      const retryBtn = createJellyButton({
        label: '重新挑战',
        variant: 'blue',
        width: 176,
        height: 68,
        fontSize: 24,
        onTap: () => {
          this.hide();
          EventBus.emit('level:retry');
        },
      });
      retryBtn.x = -96;
      retryBtn.y = 176;
      this._btnLayer.addChild(retryBtn);

      const backBtn = createJellyButton({
        label: '返回选关',
        variant: 'gold',
        width: 176,
        height: 68,
        fontSize: 24,
        onTap: () => {
          this.hide();
          EventBus.emit('level:back');
        },
      });
      backBtn.x = 96;
      backBtn.y = 176;
      this._btnLayer.addChild(backBtn);
    } else {
      this._gapText.text = `差 ${gap} 分过关，换个起手再来一把！`;

      const retryBtn = createJellyButton({
        label: '重新挑战',
        variant: 'green',
        width: 364,
        height: 78,
        fontSize: 29,
        onTap: () => {
          this.hide();
          EventBus.emit('level:retry');
        },
      });
      retryBtn.y = 74;
      this._btnLayer.addChild(retryBtn);

      const backBtn = createJellyButton({
        label: '返回选关',
        variant: 'blue',
        width: 174,
        height: 68,
        fontSize: 24,
        onTap: () => {
          this.hide();
          EventBus.emit('level:back');
        },
      });
      backBtn.x = -95;
      backBtn.y = 176;
      this._btnLayer.addChild(backBtn);

      const homeBtn = createJellyButton({
        label: '返回首页',
        variant: 'gold',
        width: 174,
        height: 68,
        fontSize: 24,
        onTap: () => {
          this.hide();
          EventBus.emit('level:home');
        },
      });
      homeBtn.x = 95;
      homeBtn.y = 176;
      this._btnLayer.addChild(homeBtn);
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
    this._onRevive = null;
  }
}
