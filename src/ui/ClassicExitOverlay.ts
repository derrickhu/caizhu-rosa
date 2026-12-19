import * as PIXI from 'pixi.js';
import { Game } from '@/core/Game';
import { TweenManager, Ease } from '@/core/TweenManager';
import { getHeavyFont } from '@/utils/fontLoader';
import { addImageSprite } from '@/utils/imageTexture';
import { createCreamModalPanel, createDividerLine, createJellyButton } from '@/ui/NineSliceUi';

const PANEL_W = 500;
const PANEL_H = 492;

/** Frameless Pearl-Porcelain Pause Modal (ZERO procedural elliptical text pill!). */
export class ClassicExitOverlay extends PIXI.Container {
  private _panel: PIXI.Container;
  private _hintRow: PIXI.Container;
  private _hintFlame: PIXI.Container;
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

    // Frameless concise status line directly on pearl porcelain + hairline divider
    this._hintRow = new PIXI.Container();
    this._hintRow.y = -134;
    this._panel.addChild(this._hintRow);

    this._hintFlame = new PIXI.Container();
    this._hintFlame.visible = false;
    addImageSprite(this._hintFlame, 'subpkg_assets/images/ui/icon_streak_flame_3d.png', (sp) => {
      sp.anchor.set(0.5); sp.width = 28; sp.height = 28;
    });
    this._hintRow.addChild(this._hintFlame);

    this._hintText = new PIXI.Text('进度已自动保存', new PIXI.TextStyle({
      fontFamily: getHeavyFont(),
      fontSize: 22,
      fontWeight: 'bold',
      fill: 0x2B578C,
    }));
    this._hintText.anchor.set(0.5);
    this._hintRow.addChild(this._hintText);

    const div = createDividerLine(380);
    div.y = -102;
    this._panel.addChild(div);

    const continueBtn = createJellyButton({
      label: '继续游戏',
      variant: 'jade',
      width: 356,
      height: 82,
      fontSize: 30,
      onTap: () => this.hide(),
    });
    continueBtn.y = -38;
    this._panel.addChild(continueBtn);

    const restartBtn = createJellyButton({
      label: '重新开始',
      variant: 'linen',
      width: 356,
      height: 76,
      fontSize: 28,
      onTap: () => {
        const restart = this._onRestart;
        this.hide();
        restart?.();
      },
    });
    restartBtn.y = 60;
    this._panel.addChild(restartBtn);

    const homeBtn = createJellyButton({
      label: '返回首页',
      variant: 'linen',
      width: 356,
      height: 76,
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

  show(handlers: { onRestart: () => void; onHome: () => void; hintText?: string; hintColor?: number; showFlame?: boolean }): void {
    this._onRestart = handlers.onRestart;
    this._onHome = handlers.onHome;
    const text = handlers.hintText ?? '进度已自动保存';
    this._hintText.text = text;
    this._hintText.style.fill = handlers.hintColor ?? 0x2B578C;

    const showFlame = Boolean(handlers.showFlame || (handlers.hintColor && handlers.hintColor !== 0x2B578C));
    this._hintFlame.visible = showFlame;
    if (showFlame) {
      this._hintText.x = 16;
      this._hintFlame.x = -this._hintText.width / 2 - 4;
    } else {
      this._hintText.x = 0;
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
