import * as PIXI from 'pixi.js';
import { Game } from '@/core/Game';
import { TweenManager, Ease } from '@/core/TweenManager';
import { addImageSprite } from '@/utils/imageTexture';
import { BallSprite } from '@/gameobjects/BallSprite';
import type { SpecialPieceIntroDef } from '@/config/SpecialPieceIntroConfig';
import { getHeavyFont } from '@/utils/fontLoader';
import { workshopSurface } from './WorkshopControls';
import { createCreamModalPanel, createJellyButton } from '@/ui/NineSliceUi';

const PANEL_W = 540;
const PANEL_H = 588;
const UI = 'subpkg_assets/images/ui/';

export class SpecialPieceIntroOverlay extends PIXI.Container {
  private _panel: PIXI.Container;
  private _shellLayer: PIXI.Container;
  private _iconHolder: PIXI.Container;
  private _nameText: PIXI.Text;
  private _descText: PIXI.Text;
  private _tipText: PIXI.Text;
  private _onClose: (() => void) | null = null;
  private _clock = 0;
  private readonly _backdrop = new PIXI.Graphics();
  private _notice?: PIXI.Container;
  get isNotice(): boolean { return !!this._notice; }

  constructor() {
    super();
    this.visible = false;
    this.eventMode = 'static';

    const backdrop = this._backdrop;
    backdrop.beginFill(0x0B265C, 0.64);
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

    // Baked 3D Icy Pearl-White Showcase Medallion Dish + Soft Golden Glow (ZERO flat drawn circle!)
    const dishWrap = new PIXI.Container();
    dishWrap.y = -132;
    this._panel.addChild(dishWrap);
    addImageSprite(dishWrap, 'subpkg_assets/images/vfx/vfx_soft_glow.png', (sp) => {
      sp.anchor.set(0.5);
      sp.blendMode = PIXI.BLEND_MODES.ADD;
      sp.width = 236;
      sp.height = 236;
      sp.tint = 0xFFE382;
      sp.alpha = 0.55;
    });
    addImageSprite(dishWrap, `${UI}ui_medallion_dish_3d.png`, (sp) => {
      sp.anchor.set(0.5);
      sp.width = 166;
      sp.height = 170;
    });

    this._iconHolder = new PIXI.Container();
    this._iconHolder.y = -134;
    this._panel.addChild(this._iconHolder);

    this._nameText = new PIXI.Text('', new PIXI.TextStyle({
      fontFamily: getHeavyFont(),
      fontSize: 31,
      fontWeight: 'bold',
      fill: 0x1A3D6B,
      align: 'center',
    }));
    this._nameText.anchor.set(0.5);
    this._nameText.y = -24;
    this._panel.addChild(this._nameText);

    const descCard = new PIXI.Graphics();
    descCard.beginFill(0xEAF4FF, 1);
    descCard.drawRoundedRect(-218, 6, 436, 146, 24);
    descCard.endFill();
    this._panel.addChild(descCard);

    this._descText = new PIXI.Text('', new PIXI.TextStyle({
      fontFamily: getHeavyFont(),
      fontSize: 24,
      fontWeight: 'bold',
      fill: 0x1E467A,
      wordWrap: true,
      wordWrapWidth: 392,
      align: 'center',
      lineHeight: 30,
    }));
    this._descText.anchor.set(0.5);
    this._descText.y = 52;
    this._panel.addChild(this._descText);

    this._tipText = new PIXI.Text('', new PIXI.TextStyle({
      fontSize: 21,
      fill: 0xC45B08,
      fontWeight: 'bold',
      fontFamily: getHeavyFont(),
      wordWrap: true,
      wordWrapWidth: 392,
      align: 'center',
      lineHeight: 26,
    }));
    this._tipText.anchor.set(0.5);
    this._tipText.y = 118;
    this._panel.addChild(this._tipText);

    const okBtn = createJellyButton({
      label: '我知道了',
      variant: 'jade',
      width: 324,
      height: 80,
      fontSize: 29,
      onTap: () => {
        const cb = this._onClose;
        this.hide();
        cb?.();
      },
    });
    okBtn.y = 216;
    this._panel.addChild(okBtn);
  }

  announce(intro: SpecialPieceIntroDef, y: number, onRead: () => void): void {
    this.hide();
    this._onClose = onRead;
    this._clock = 0;
    this._nameText.text = intro.title;
    this._panel.visible = this._backdrop.visible = false;
    this.eventMode = 'passive';
    const strip = this._notice = this.addChild(new PIXI.Container());
    strip.name = 'new-color';
    strip.eventMode = 'static';
    strip.position.set(Game.logicWidth / 2, y);
    strip.on('pointertap', () => this.dismissNotice());
    const title = intro.title.endsWith('登场') || intro.title === '七色齐聚' ? intro.title : intro.title + '登场';
    const label = new PIXI.Text(title, {
      fontFamily: getHeavyFont(), fontSize: 27, fill: 0xffffff,
      stroke: 0x0f4d92, strokeThickness: 4, lineJoin: 'round',
    });
    const w = Math.round(label.width) + 140;
    const surface = strip.addChild(workshopSurface('heading', w, 74));
    surface.position.set(-w / 2, -37);
    if (intro.iconPiece) {
      const icon = strip.addChild(new BallSprite(intro.iconPiece, 31));
      icon.position.set(-w / 2 + 53, -3);
    }
    label.anchor.set(0.5);
    label.position.set(28, -3);
    strip.addChild(label);
    this.visible = true;
  }

  dismissNotice(): void {
    if (!this.isNotice) return;
    const read = this._onClose;
    this.hide();
    read?.();
  }

  show(intro: SpecialPieceIntroDef, onClose: () => void): void {
    this.dismissNotice();
    this.eventMode = 'static';
    this._panel.visible = this._backdrop.visible = true;
    this._onClose = onClose;
    this._clock = 0;

    this._shellLayer.removeChildren();
    this._shellLayer.addChild(createCreamModalPanel({
      width: PANEL_W,
      height: PANEL_H,
      title: intro.id.startsWith('color-') ? '新棋子登场' : '新机制解锁',
    }));

    this._nameText.text = intro.title;
    this._descText.text = intro.description;
    this._tipText.text = intro.tip;

    this._iconHolder.removeChildren();
    if (intro.iconPiece) {
      const icon = new BallSprite(intro.iconPiece, 74);
      this._iconHolder.addChild(icon);
    } else if (intro.iconPath) {
      addImageSprite(this._iconHolder, intro.iconPath, (sprite) => {
        sprite.anchor.set(0.5);
        sprite.width = 112;
        sprite.height = 112;
      });
    }

    this._panel.x = Game.logicWidth / 2;
    this._panel.y = Game.logicHeight / 2;
    this._panel.scale.set(0.55);
    this._panel.alpha = 0;
    this.visible = true;

    TweenManager.to({ target: this._panel.scale, props: { x: 1, y: 1 }, duration: 0.32, ease: Ease.easeOutBack });
    TweenManager.to({ target: this._panel, props: { alpha: 1 }, duration: 0.22 });
  }

  update(dt: number): void {
    if (!this.visible || this.destroyed) return;
    this._clock += dt;
    if (this._notice) {
      this._notice.alpha = Math.min(1, this._clock / 0.14, Math.max(0, (2.55 - this._clock) / 0.25));
      if (this._clock >= 2.55) this.dismissNotice();
      return;
    }
    this._iconHolder.y = -134 + Math.sin(this._clock * 3.4) * 5;
  }

  hide(): void {
    this.visible = false;
    this._onClose = null;
    this._notice?.destroy({ children: true });
    this._notice = undefined;
  }
}
