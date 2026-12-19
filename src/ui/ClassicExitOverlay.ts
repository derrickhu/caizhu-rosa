import * as PIXI from 'pixi.js';
import { Game } from '@/core/Game';
import { TweenManager, Ease } from '@/core/TweenManager';
import { getHeavyFont } from '@/utils/fontLoader';
import { createCreamModalPanel, createJellyButton } from '@/ui/NineSliceUi';

const PANEL_W = 508;
const PANEL_H = 516;

export class ClassicExitOverlay extends PIXI.Container {
  private _panel: PIXI.Container;
  private _titleText: PIXI.Text | null = null;
  private _hintText: PIXI.Text;
  private _onRestart: (() => void) | null = null;
  private _onHome: (() => void) | null = null;

  constructor() {
    super();
    this.visible = false;
    this.eventMode = 'static';
    this.interactiveChildren = true;

    const backdrop = new PIXI.Graphics();
    backdrop.beginFill(0x0B265C, 0.64);
    backdrop.drawRect(0, 0, Game.logicWidth, Game.logicHeight);
    backdrop.endFill();
    backdrop.eventMode = 'static';
    backdrop.on('pointerdown', () => this.hide());
    this.addChild(backdrop);

    this._panel = new PIXI.Container();
    this._panel.eventMode = 'static';
    this._panel.on('pointerdown', (e) => e.stopPropagation());
    this.addChild(this._panel);

    const shell = createCreamModalPanel({
      width: PANEL_W,
      height: PANEL_H,
      title: '游戏暂停',
      onClose: () => this.hide(),
    });
    this._panel.addChild(shell);

    const hintPill = new PIXI.Graphics();
    hintPill.beginFill(0xEAF4FF, 1);
    hintPill.drawRoundedRect(-196, -158, 392, 42, 21);
    hintPill.endFill();
    this._panel.addChild(hintPill);

    const hint = new PIXI.Text('当前棋盘进度已自动保存在本地', new PIXI.TextStyle({
      fontFamily: getHeavyFont(),
      fontSize: 20,
      fontWeight: 'bold',
      fill: 0x2B578C,
    }));
    hint.anchor.set(0.5);
    hint.y = -137;
    this._panel.addChild(hint);
    this._hintText = hint;

    const continueBtn = createJellyButton({
      label: '继续游戏',
      variant: 'jade',
      width: 356,
      height: 82,
      fontSize: 29,
      onTap: () => this.hide(),
    });
    continueBtn.y = -48;
    this._panel.addChild(continueBtn);

    const restartBtn = createJellyButton({
      label: '重新开始',
      variant: 'linen',
      width: 356,
      height: 78,
      fontSize: 28,
      onTap: () => {
        const restart = this._onRestart;
        this.hide();
        restart?.();
      },
    });
    restartBtn.y = 54;
    this._panel.addChild(restartBtn);

    const homeBtn = createJellyButton({
      label: '返回首页',
      variant: 'linen',
      width: 356,
      height: 78,
      fontSize: 28,
      onTap: () => {
        const home = this._onHome;
        this.hide();
        home?.();
      },
    });
    homeBtn.y = 156;
    this._panel.addChild(homeBtn);
  }

  show(handlers: { onRestart: () => void; onHome: () => void; hintText?: string; hintColor?: number }): void {
    this._onRestart = handlers.onRestart;
    this._onHome = handlers.onHome;
    if (this._hintText) {
      this._hintText.text = handlers.hintText ?? '当前棋盘进度已自动保存在本地';
      this._hintText.style.fill = handlers.hintColor ?? 0x2B578C;
    }

    if (this.parent) this.parent.addChild(this);

    this._panel.x = Game.logicWidth / 2;
    this._panel.y = Game.logicHeight / 2 - 20;
    this._panel.scale.set(0.55);
    this._panel.alpha = 0;
    this.visible = true;

    TweenManager.to({ target: this._panel.scale, props: { x: 1, y: 1 }, duration: 0.30, ease: Ease.easeOutBack });
    TweenManager.to({ target: this._panel, props: { alpha: 1 }, duration: 0.20 });
  }

  hide(): void {
    if (!this.visible) return;
    this.visible = false;
    this._onRestart = null;
    this._onHome = null;
  }
}
