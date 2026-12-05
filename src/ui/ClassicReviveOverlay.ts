import * as PIXI from 'pixi.js';
import { Game } from '@/core/Game';
import { TweenManager, Ease } from '@/core/TweenManager';
import { AudioManager } from '@/core/AudioManager';

const PANEL_W = 500;
const PANEL_H = 510;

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
    backdrop.beginFill(0x04112B, 0.65);
    backdrop.drawRect(0, 0, Game.logicWidth, Game.logicHeight);
    backdrop.endFill();
    backdrop.eventMode = 'static';
    this.addChild(backdrop);

    this._panel = new PIXI.Container();
    this._panel.eventMode = 'static';
    this._panel.on('pointerdown', (e) => e.stopPropagation());
    this.addChild(this._panel);

    this._drawPanelShell();

    const title = new PIXI.Text('棋盘满啦！', new PIXI.TextStyle({
      fontSize: 44,
      fill: 0xFFFFFF,
      stroke: 0x103B8C,
      strokeThickness: 6,
      fontWeight: 'bold',
      fontFamily: 'PingFang SC, Microsoft YaHei, Arial',
      dropShadow: true,
      dropShadowColor: 0x000000,
      dropShadowBlur: 4,
      dropShadowDistance: 2,
      dropShadowAlpha: 0.35,
    }));
    title.anchor.set(0.5, 0.5);
    title.y = -184;
    this._panel.addChild(title);

    const subtitle = new PIXI.Text('清空 1/3 棋盘，保留分数继续冲榜', new PIXI.TextStyle({
      fontSize: 23,
      fill: 0xBAE6FD,
      fontWeight: 'bold',
      fontFamily: 'PingFang SC, Microsoft YaHei, Arial',
    }));
    subtitle.anchor.set(0.5, 0.5);
    subtitle.y = -126;
    this._panel.addChild(subtitle);

    this._scoreText = new PIXI.Text('0 分', new PIXI.TextStyle({
      fontSize: 64,
      fill: 0xFFE566,
      stroke: 0x92400E,
      strokeThickness: 7,
      fontWeight: 'bold',
      fontFamily: 'Arial',
      dropShadow: true,
      dropShadowColor: 0x000000,
      dropShadowBlur: 4,
      dropShadowDistance: 2,
      dropShadowAlpha: 0.35,
    }));
    this._scoreText.anchor.set(0.5, 0.5);
    this._scoreText.y = -46;
    this._panel.addChild(this._scoreText);

    this._hintText = new PIXI.Text('', new PIXI.TextStyle({
      fontSize: 23,
      fill: 0xFEF08A,
      stroke: 0x102A63,
      strokeThickness: 4,
      fontWeight: 'bold',
      fontFamily: 'PingFang SC, Microsoft YaHei, Arial',
      align: 'center',
      wordWrap: true,
      wordWrapWidth: 420,
    }));
    this._hintText.anchor.set(0.5, 0.5);
    this._hintText.y = 26;
    this._panel.addChild(this._hintText);

    const ruleNote = new PIXI.Text('公平规则：每局最多复活 1 次', new PIXI.TextStyle({
      fontSize: 19,
      fill: 0xCBD5E1,
      fontFamily: 'PingFang SC, Microsoft YaHei, Arial',
    }));
    ruleNote.anchor.set(0.5, 0.5);
    ruleNote.y = 66;
    this._panel.addChild(ruleNote);

    this._createPrimaryButton('▶  看广告复活继续', 128, () => {
      AudioManager.play('button');
      const cb = this._onRevive;
      this.hide();
      cb?.();
    });

    this._createSecondaryButton('直接结算', 202, () => {
      AudioManager.play('button');
      const cb = this._onDecline;
      this.hide();
      cb?.();
    });
  }

  private _drawPanelShell(): void {
    const g = new PIXI.Graphics();
    // Outer golden bevel
    g.lineStyle(6, 0xFBBF24, 0.95);
    g.beginFill(0x1644B0, 0.97);
    g.drawRoundedRect(-PANEL_W / 2, -PANEL_H / 2, PANEL_W, PANEL_H, 34);
    g.endFill();

    // Inner subtle highlight frame
    g.lineStyle(2, 0x7DD3FC, 0.55);
    g.beginFill(0x1E56C8, 0.55);
    g.drawRoundedRect(-PANEL_W / 2 + 16, -PANEL_H / 2 + 16, PANEL_W - 32, PANEL_H - 32, 24);
    g.endFill();

    // Top sheen
    g.lineStyle(0);
    g.beginFill(0xFFFFFF, 0.14);
    g.drawRoundedRect(-PANEL_W / 2 + 28, -PANEL_H / 2 + 22, PANEL_W - 56, 76, 20);
    g.endFill();

    // Score stage glow
    g.beginFill(0x0B2466, 0.55);
    g.drawRoundedRect(-185, -92, 370, 92, 22);
    g.endFill();

    this._panel.addChild(g);
  }

  private _createPrimaryButton(label: string, y: number, onClick: () => void): void {
    const btn = new PIXI.Container();
    btn.y = y;
    btn.eventMode = 'static';
    btn.cursor = 'pointer';
    btn.hitArea = new PIXI.RoundedRectangle(-186, -34, 372, 68, 34);

    const g = new PIXI.Graphics();
    g.beginFill(0x14532D, 0.55);
    g.drawRoundedRect(-186, -28, 372, 68, 34);
    g.endFill();

    g.lineStyle(4, 0xDCFCE7, 0.95);
    g.beginFill(0x22C55E, 1);
    g.drawRoundedRect(-186, -34, 372, 68, 34);
    g.endFill();

    g.lineStyle(0);
    g.beginFill(0xFFFFFF, 0.25);
    g.drawRoundedRect(-168, -28, 336, 26, 14);
    g.endFill();
    btn.addChild(g);

    const text = new PIXI.Text(label, new PIXI.TextStyle({
      fontSize: 28,
      fill: 0xFFFFFF,
      stroke: 0x14532D,
      strokeThickness: 5,
      fontWeight: 'bold',
      fontFamily: 'PingFang SC, Microsoft YaHei, Arial',
    }));
    text.anchor.set(0.5, 0.5);
    btn.addChild(text);

    btn.on('pointerdown', () => {
      btn.scale.set(0.95);
      onClick();
    });
    btn.on('pointerup', () => btn.scale.set(1));
    btn.on('pointerupoutside', () => btn.scale.set(1));
    this._panel.addChild(btn);
  }

  private _createSecondaryButton(label: string, y: number, onClick: () => void): void {
    const btn = new PIXI.Container();
    btn.y = y;
    btn.eventMode = 'static';
    btn.cursor = 'pointer';
    btn.hitArea = new PIXI.RoundedRectangle(-130, -24, 260, 48, 24);

    const g = new PIXI.Graphics();
    g.beginFill(0xFFFFFF, 0.12);
    g.lineStyle(2, 0x93C5FD, 0.6);
    g.drawRoundedRect(-126, -22, 252, 44, 22);
    g.endFill();
    btn.addChild(g);

    const text = new PIXI.Text(label, new PIXI.TextStyle({
      fontSize: 23,
      fill: 0xE2E8F0,
      fontWeight: 'bold',
      fontFamily: 'PingFang SC, Microsoft YaHei, Arial',
    }));
    text.anchor.set(0.5, 0.5);
    btn.addChild(text);

    btn.on('pointerdown', onClick);
    this._panel.addChild(btn);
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
    this._panel.y = Game.logicHeight / 2 - 20;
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
