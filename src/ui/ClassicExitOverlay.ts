import * as PIXI from 'pixi.js';
import { Game } from '@/core/Game';
import { TweenManager, Ease } from '@/core/TweenManager';
import { AudioManager } from '@/core/AudioManager';
import { addImageSprite } from '@/utils/imageTexture';

const PANEL_MAX_W = 520;
const PANEL_MAX_H = 560;

function fitPanelSprite(sprite: PIXI.Sprite): { w: number; h: number } {
  const tex = sprite.texture;
  const tw = tex?.orig?.width || tex?.width || 1;
  const th = tex?.orig?.height || tex?.height || 1;
  const aspect = tw / th;

  let w = PANEL_MAX_W;
  let h = w / aspect;
  if (h > PANEL_MAX_H) {
    h = PANEL_MAX_H;
    w = h * aspect;
  }

  sprite.anchor.set(0.5, 0.5);
  sprite.width = w;
  sprite.height = h;
  sprite.eventMode = 'none';
  return { w, h };
}

export class ClassicExitOverlay extends PIXI.Container {
  private _panel: PIXI.Container;
  private _hitLayer!: PIXI.Container;
  private _panelH = PANEL_MAX_H;

  private _onRestart: (() => void) | null = null;
  private _onHome: (() => void) | null = null;

  constructor() {
    super();
    this.visible = false;
    this.eventMode = 'static';
    this.interactiveChildren = true;

    const backdrop = new PIXI.Graphics();
    backdrop.beginFill(0x000000, 0.55);
    backdrop.drawRect(0, 0, Game.logicWidth, Game.logicHeight);
    backdrop.endFill();
    backdrop.eventMode = 'static';
    this.addChild(backdrop);

    this._panel = new PIXI.Container();
    this._panel.eventMode = 'static';
    this._panel.sortableChildren = true;
    this._panel.on('pointerdown', (e) => e.stopPropagation());
    this.addChild(this._panel);

    const imageLayer = new PIXI.Container();
    imageLayer.zIndex = 0;
    this._hitLayer = new PIXI.Container();
    this._hitLayer.zIndex = 10;
    this._panel.addChild(imageLayer, this._hitLayer);

    addImageSprite(imageLayer, 'subpkg_assets/images/classic_exit_confirm_panel.png', (sprite) => {
      const { h } = fitPanelSprite(sprite);
      this._panelH = h;
      this._layoutHitAreas();
    });

    this._layoutHitAreas();
  }

  /** Positions tuned to baked button art on classic_exit_confirm_panel.png */
  private _layoutHitAreas(): void {
    const h = this._panelH;
    const btnW = h * 0.80;
    const btnH = h * 0.14;

    this._createHitArea(0, h * -0.10, btnW, btnH, () => {
      AudioManager.play('button');
      const restart = this._onRestart;
      this.hide();
      restart?.();
    }, '_restartHit');

    this._createHitArea(0, h * 0.08, btnW, btnH, () => {
      AudioManager.play('button');
      const home = this._onHome;
      this.hide();
      home?.();
    }, '_homeHit');

    this._createHitArea(0, h * 0.29, btnW, btnH, () => {
      AudioManager.play('button');
      this.hide();
    }, '_continueHit');
  }

  private _createHitArea(
    x: number,
    y: number,
    w: number,
    h: number,
    onClick: () => void,
    name: string,
  ): void {
    const existing = this._hitLayer.getChildByName(name);
    if (existing) existing.destroy();

    const btn = new PIXI.Container();
    btn.name = name;
    btn.x = x;
    btn.y = y;
    btn.eventMode = 'static';
    btn.cursor = 'pointer';

    const hit = new PIXI.Graphics();
    hit.beginFill(0xFFFFFF, 0.001);
    hit.drawRoundedRect(-w / 2, -h / 2, w, h, h / 2);
    hit.endFill();
    btn.addChild(hit);

    btn.on('pointerdown', onClick);
    this._hitLayer.addChild(btn);
  }

  show(handlers: { onRestart: () => void; onHome: () => void }): void {
    this._onRestart = handlers.onRestart;
    this._onHome = handlers.onHome;

    if (this.parent) {
      this.parent.addChild(this);
    }

    this._panel.x = Game.logicWidth / 2;
    this._panel.y = Game.logicHeight / 2 - 100;
    this._panel.scale.set(0.5);
    this._panel.alpha = 0;
    this.visible = true;

    TweenManager.to({ target: this._panel.scale, props: { x: 1, y: 1 }, duration: 0.35, ease: Ease.easeOutBack });
    TweenManager.to({ target: this._panel, props: { alpha: 1 }, duration: 0.25 });
  }

  hide(): void {
    if (!this.visible) return;
    this.visible = false;
    this._onRestart = null;
    this._onHome = null;
  }
}
