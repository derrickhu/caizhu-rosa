import * as PIXI from 'pixi.js';
import { Game } from '@/core/Game';
import { TweenManager, Ease } from '@/core/TweenManager';
import { addImageSprite } from '@/utils/imageTexture';
import { BallSprite } from '@/gameobjects/BallSprite';
import type { SpecialPieceIntroDef } from '@/config/SpecialPieceIntroConfig';
import { createCreamTextStyle, getHeavyFont } from '@/utils/fontLoader';
import { createCreamModalPanel, createJellyButton } from '@/ui/NineSliceUi';

const PANEL_W = 520;
const PANEL_H = 548;

export class SpecialPieceIntroOverlay extends PIXI.Container {
  private _panel: PIXI.Container;
  private _shellLayer: PIXI.Container;
  private _iconHolder: PIXI.Container;
  private _nameText: PIXI.Text;
  private _descText: PIXI.Text;
  private _tipText: PIXI.Text;
  private _onClose: (() => void) | null = null;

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

    // Pedestal circle for the special piece icon
    const medallion = new PIXI.Graphics();
    medallion.lineStyle(4, 0xF5D49B, 0.95);
    medallion.beginFill(0xF6EAD3, 0.96);
    medallion.drawCircle(0, -138, 72);
    medallion.endFill();
    this._panel.addChild(medallion);

    this._iconHolder = new PIXI.Container();
    this._iconHolder.y = -138;
    this._panel.addChild(this._iconHolder);

    this._nameText = new PIXI.Text('', createCreamTextStyle({
      fontSize: 30,
      fill: 0x3D2512,
      align: 'center',
    }));
    this._nameText.anchor.set(0.5);
    this._nameText.y = -36;
    this._panel.addChild(this._nameText);

    const descCard = new PIXI.Graphics();
    descCard.lineStyle(2, 0xE7D5B7, 0.9);
    descCard.beginFill(0xF6EAD3, 0.95);
    descCard.drawRoundedRect(-212, -8, 424, 146, 22);
    descCard.endFill();
    this._panel.addChild(descCard);

    this._descText = new PIXI.Text('', createCreamTextStyle({
      fontSize: 22,
      fill: 0x4A3118,
      wordWrap: true,
      wordWrapWidth: 382,
      align: 'center',
      lineHeight: 30,
    }));
    this._descText.anchor.set(0.5);
    this._descText.y = 38;
    this._panel.addChild(this._descText);

    this._tipText = new PIXI.Text('', new PIXI.TextStyle({
      fontSize: 19,
      fill: 0xB45309,
      fontWeight: 'bold',
      fontFamily: getHeavyFont(),
      wordWrap: true,
      wordWrapWidth: 382,
      align: 'center',
      lineHeight: 26,
    }));
    this._tipText.anchor.set(0.5);
    this._tipText.y = 104;
    this._panel.addChild(this._tipText);

    const okBtn = createJellyButton({
      label: '我知道了',
      variant: 'green',
      width: 312,
      height: 76,
      fontSize: 28,
      onTap: () => {
        const cb = this._onClose;
        this.hide();
        cb?.();
      },
    });
    okBtn.y = 202;
    this._panel.addChild(okBtn);
  }

  show(intro: SpecialPieceIntroDef, onClose: () => void): void {
    this._onClose = onClose;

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
      const icon = new BallSprite(intro.iconPiece, 96);
      this._iconHolder.addChild(icon);
    } else if (intro.iconPath) {
      addImageSprite(this._iconHolder, intro.iconPath, (sprite) => {
        sprite.anchor.set(0.5);
        sprite.width = 110;
        sprite.height = 110;
      });
    }

    this._panel.x = Game.logicWidth / 2;
    this._panel.y = Game.logicHeight / 2;
    this._panel.scale.set(0.55);
    this._panel.alpha = 0;
    this.visible = true;

    TweenManager.to({
      target: this._panel.scale,
      props: { x: 1, y: 1 },
      duration: 0.3,
      ease: Ease.easeOutBack,
    });
    TweenManager.to({ target: this._panel, props: { alpha: 1 }, duration: 0.22 });
  }

  hide(): void {
    this.visible = false;
    this._onClose = null;
  }
}
