import * as PIXI from 'pixi.js';
import { Game } from '@/core/Game';
import { TweenManager, Ease } from '@/core/TweenManager';
import { addImageSprite } from '@/utils/imageTexture';
import { BallSprite } from '@/gameobjects/BallSprite';
import type { SpecialPieceIntroDef } from '@/config/SpecialPieceIntroConfig';
import { getHeavyFont } from '@/utils/fontLoader';
import { createCreamModalPanel, createJellyButton } from '@/ui/NineSliceUi';

const PANEL_W = 540;
const PANEL_H = 588;
const UI = 'subpkg_assets/images/ui/';

/**
 * Modern 2026 Glossy Sky-Blue & Snow-White 3D New Mechanic / Piece Showcase Modal:
 *   - Baked 3D Icy Pearl-White Medallion Dish + rotating golden halo behind hero icon
 *   - Clean borderless soft sky-blue text tint + white-rimmed electric-lime CTA (ZERO flat beige boxes!)
 */
export class SpecialPieceIntroOverlay extends PIXI.Container {
  private _panel: PIXI.Container;
  private _shellLayer: PIXI.Container;
  private _iconHolder: PIXI.Container;
  private _nameText: PIXI.Text;
  private _descText: PIXI.Text;
  private _tipText: PIXI.Text;
  private _onClose: (() => void) | null = null;
  private _clock = 0;

  constructor() {
    super();
    this.visible = false;
    this.eventMode = 'static';

    const backdrop = new PIXI.Graphics();
    backdrop.beginFill(0x111E42, 0.74);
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
      fill: 0x1E3A6E,
      align: 'center',
    }));
    this._nameText.anchor.set(0.5);
    this._nameText.y = -24;
    this._panel.addChild(this._nameText);

    // Clean borderless soft sky-blue recessed tray
    const descCard = new PIXI.Graphics();
    descCard.beginFill(0xEBF3FF, 1);
    descCard.drawRoundedRect(-218, 6, 436, 146, 24);
    descCard.endFill();
    this._panel.addChild(descCard);

    this._descText = new PIXI.Text('', new PIXI.TextStyle({
      fontFamily: getHeavyFont(),
      fontSize: 22,
      fontWeight: 'bold',
      fill: 0x264A87,
      wordWrap: true,
      wordWrapWidth: 392,
      align: 'center',
      lineHeight: 30,
    }));
    this._descText.anchor.set(0.5);
    this._descText.y = 52;
    this._panel.addChild(this._descText);

    this._tipText = new PIXI.Text('', new PIXI.TextStyle({
      fontSize: 19,
      fill: 0xD97706,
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
      variant: 'green',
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

  show(intro: SpecialPieceIntroDef, onClose: () => void): void {
    this._onClose = onClose;
    this._clock = 0;

    this._shellLayer.removeChildren();
    this._shellLayer.addChild(createCreamModalPanel({
      width: PANEL_W,
      height: PANEL_H,
      title: intro.id.startsWith('color-') ? '新棋子登场' : '新机制解锁',
      ribbonVariant: 'gold',
    }));

    this._nameText.text = intro.title;
    this._descText.text = intro.description;
    this._tipText.text = intro.tip;

    this._iconHolder.removeChildren();
    if (intro.iconPiece) {
      const icon = new BallSprite(intro.iconPiece, 102);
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
    this._iconHolder.y = -134 + Math.sin(this._clock * 3.4) * 5;
  }

  hide(): void {
    this.visible = false;
    this._onClose = null;
  }
}
