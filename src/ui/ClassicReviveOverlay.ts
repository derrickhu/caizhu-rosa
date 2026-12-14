import * as PIXI from 'pixi.js';
import { Game } from '@/core/Game';
import { TweenManager, Ease } from '@/core/TweenManager';
import { AudioManager } from '@/core/AudioManager';
import { createCandyTextStyle, createCreamTextStyle, getHeavyFont } from '@/utils/fontLoader';
import { createCreamModalPanel, createJellyButton } from '@/ui/NineSliceUi';

const PANEL_W = 524;
const PANEL_H = 548;

export interface ClassicReviveShowOptions {
  score: number;
  bestScore: number;
  onRevive: () => void;
  onDecline: () => void;
}

export class ClassicReviveOverlay extends PIXI.Container {
  private _panel: PIXI.Container;
  private _scoreText: PIXI.Text;
  private _hintText: PIXI.Text;
  private _onRevive: (() => void) | null = null;
  private _onDecline: (() => void) | null = null;

  constructor() {
    super();
    this.visible = false;
    this.eventMode = 'static';

    const backdrop = new PIXI.Graphics();
    backdrop.beginFill(0x0E1F2A, 0.65);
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
      title: '棋盘满啦！',
      ribbonVariant: 'gold',
    });
    this._panel.addChild(shell);

    const subtitle = new PIXI.Text('清空 1/3 棋盘，保留分数继续冲榜', createCreamTextStyle({
      fontSize: 23,
      fill: 0x6B4E2E,
    }));
    subtitle.anchor.set(0.5, 0.5);
    subtitle.y = -170;
    this._panel.addChild(subtitle);

    const scoreStage = new PIXI.Graphics();
    scoreStage.lineStyle(2.5, 0xE7D5B7, 0.92);
    scoreStage.beginFill(0xF6EAD3, 0.96);
    scoreStage.drawRoundedRect(-204, -138, 408, 114, 24);
    scoreStage.endFill();
    this._panel.addChild(scoreStage);

    this._scoreText = new PIXI.Text('0 分', createCandyTextStyle({
      fontSize: 60,
      fill: 0xFFCB2F,
      stroke: 0x7A3D04,
      strokeThickness: 7,
      shadowDistance: 3,
    }));
    this._scoreText.anchor.set(0.5, 0.5);
    this._scoreText.y = -82;
    this._panel.addChild(this._scoreText);

    this._hintText = new PIXI.Text('', createCreamTextStyle({
      fontSize: 22,
      fill: 0xB45309,
      align: 'center',
      wordWrap: true,
      wordWrapWidth: 424,
    }));
    this._hintText.anchor.set(0.5, 0.5);
    this._hintText.y = 14;
    this._panel.addChild(this._hintText);

    const ruleNote = new PIXI.Text('公平规则：每局最多复活 1 次', new PIXI.TextStyle({
      fontFamily: getHeavyFont(),
      fontSize: 18,
      fill: 0x8F7252,
    }));
    ruleNote.anchor.set(0.5, 0.5);
    ruleNote.y = 58;
    this._panel.addChild(ruleNote);

    const reviveBtn = createJellyButton({
      label: '▶ 看广告复活继续',
      variant: 'green',
      width: 392,
      height: 82,
      fontSize: 28,
      onTap: () => {
        const cb = this._onRevive;
        this.hide();
        cb?.();
      },
    });
    reviveBtn.y = 132;
    this._panel.addChild(reviveBtn);

    const declineBtn = this._createSecondaryPill('直接结算', 214, () => {
      AudioManager.play('button');
      const cb = this._onDecline;
      this.hide();
      cb?.();
    });
    this._panel.addChild(declineBtn);
  }

  private _createSecondaryPill(label: string, y: number, onClick: () => void): PIXI.Container {
    const btn = new PIXI.Container();
    btn.y = y;
    btn.eventMode = 'static';
    btn.cursor = 'pointer';
    btn.hitArea = new PIXI.RoundedRectangle(-132, -24, 264, 48, 24);

    const g = new PIXI.Graphics();
    g.lineStyle(2, 0xD6C3A5, 0.95);
    g.beginFill(0xEFE3CB, 0.92);
    g.drawRoundedRect(-126, -22, 252, 44, 22);
    g.endFill();
    btn.addChild(g);

    const text = new PIXI.Text(label, createCreamTextStyle({
      fontSize: 22,
      fill: 0x6B4E2E,
    }));
    text.anchor.set(0.5, 0.5);
    btn.addChild(text);

    btn.on('pointerdown', onClick);
    return btn;
  }

  show(opts: ClassicReviveShowOptions): void {
    this._onRevive = opts.onRevive;
    this._onDecline = opts.onDecline;

    this._scoreText.text = `${opts.score} 分`;
    if (opts.score >= opts.bestScore && opts.score > 0) {
      this._hintText.text = '正在刷新个人最高纪录！继续冲更高分！';
    } else {
      const gap = Math.max(1, opts.bestScore - opts.score);
      this._hintText.text = gap <= 120
        ? `距离最高纪录仅差 ${gap} 分，一鼓作气突破它！`
        : `历史最高 ${opts.bestScore} 分，复活清盘再拼一把！`;
    }

    if (this.parent) {
      this.parent.addChild(this);
    }

    this._panel.x = Game.logicWidth / 2;
    this._panel.y = Game.logicHeight / 2 - 12;
    this._panel.scale.set(0.55);
    this._panel.alpha = 0;
    this.visible = true;

    TweenManager.to({
      target: this._panel.scale,
      props: { x: 1, y: 1 },
      duration: 0.3,
      ease: Ease.easeOutBack,
    });
    TweenManager.to({
      target: this._panel,
      props: { alpha: 1 },
      duration: 0.22,
    });
  }

  hide(): void {
    this.visible = false;
    this._onRevive = null;
    this._onDecline = null;
  }
}
