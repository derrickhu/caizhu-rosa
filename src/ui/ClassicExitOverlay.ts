import * as PIXI from 'pixi.js';
import { Game } from '@/core/Game';
import { TweenManager, Ease } from '@/core/TweenManager';
import { createCreamTextStyle } from '@/utils/fontLoader';
import { createCreamModalPanel, createJellyButton } from '@/ui/NineSliceUi';

const PANEL_W = 486;
const PANEL_H = 492;

export class ClassicExitOverlay extends PIXI.Container {
  private _panel: PIXI.Container;
  private _onRestart: (() => void) | null = null;
  private _onHome: (() => void) | null = null;

  constructor() {
    super();
    this.visible = false;
    this.eventMode = 'static';
    this.interactiveChildren = true;

    const backdrop = new PIXI.Graphics();
    backdrop.beginFill(0x0E1F2A, 0.62);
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
      ribbonVariant: 'teal',
    });
    this._panel.addChild(shell);

    const hint = new PIXI.Text('当前棋盘进度已自动保存在本地', createCreamTextStyle({
      fontSize: 21,
      fill: 0x7A5A37,
    }));
    hint.anchor.set(0.5, 0.5);
    hint.y = -132;
    this._panel.addChild(hint);

    const continueBtn = createJellyButton({
      label: '继续游戏',
      variant: 'green',
      width: 348,
      height: 78,
      fontSize: 28,
      onTap: () => this.hide(),
    });
    continueBtn.y = -46;
    this._panel.addChild(continueBtn);

    const restartBtn = createJellyButton({
      label: '重新开始',
      variant: 'gold',
      width: 348,
      height: 76,
      fontSize: 27,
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
      variant: 'coral',
      width: 348,
      height: 76,
      fontSize: 27,
      onTap: () => {
        const home = this._onHome;
        this.hide();
        home?.();
      },
    });
    homeBtn.y = 152;
    this._panel.addChild(homeBtn);
  }

  show(handlers: { onRestart: () => void; onHome: () => void }): void {
    this._onRestart = handlers.onRestart;
    this._onHome = handlers.onHome;

    if (this.parent) {
      this.parent.addChild(this);
    }

    this._panel.x = Game.logicWidth / 2;
    this._panel.y = Game.logicHeight / 2 - 24;
    this._panel.scale.set(0.55);
    this._panel.alpha = 0;
    this.visible = true;

    TweenManager.to({ target: this._panel.scale, props: { x: 1, y: 1 }, duration: 0.32, ease: Ease.easeOutBack });
    TweenManager.to({ target: this._panel, props: { alpha: 1 }, duration: 0.22 });
  }

  hide(): void {
    if (!this.visible) return;
    this.visible = false;
    this._onRestart = null;
    this._onHome = null;
  }
}
