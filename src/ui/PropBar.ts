import * as PIXI from 'pixi.js';
import { PropType, PROP_DEFS, ALL_PROPS } from '@/config/PropConfig';
import { PropManager } from '@/managers/PropManager';
import { EventBus } from '@/core/EventBus';
import { TweenManager, Ease } from '@/core/TweenManager';
import { getPropIconTexture } from '@/utils/iconLoader';
import { AudioManager } from '@/core/AudioManager';

/** Slot width per prop (icon + label) */
const BTN_SIZE = 114;
const BTN_GAP = 22;
/** Icon graphic size inside the slot */
const ICON_DISPLAY_SIZE = 110;

const LABEL_STYLE = new PIXI.TextStyle({
  fontSize: 22,
  fill: 0xFFFFFF,
  fontWeight: 'bold',
  fontFamily: 'PingFang SC, Microsoft YaHei, Arial',
  align: 'center',
  stroke: 0x103B66,
  strokeThickness: 5,
  lineHeight: 26,
  dropShadow: true,
  dropShadowColor: 0x0A2540,
  dropShadowBlur: 2,
  dropShadowDistance: 1,
  dropShadowAlpha: 0.45,
});

const PROP_LABEL_BLOCK_H = 34;
export const PROP_BAR_TOP_OFFSET = 14;
export const PROP_BAR_VISUAL_HEIGHT = BTN_SIZE + 4 + PROP_LABEL_BLOCK_H + PROP_BAR_TOP_OFFSET * 2;

export class PropBar extends PIXI.Container {
  private _buttons: Map<PropType, PropButton> = new Map();

  constructor() {
    super();
    const props = ALL_PROPS;
    const totalWidth = props.length * BTN_SIZE + (props.length - 1) * BTN_GAP;
    this._addBackdrop(totalWidth);
    this._createButtons();
    this._bindEvents();
  }

  /** Frosted sky-glass tray matching the bright ocean level palette */
  private _addBackdrop(totalWidth: number): void {
    const contentBottom = BTN_SIZE + 4 + PROP_LABEL_BLOCK_H;
    const padX = 26;
    const padY = PROP_BAR_TOP_OFFSET;
    const w = totalWidth + padX * 2;
    const h = contentBottom + padY * 2;
    const radius = 28;

    const g = new PIXI.Graphics();
    // Soft outer drop shadow
    g.beginFill(0x0E3A63, 0.22);
    g.drawRoundedRect(0, 5, w, h, radius);
    g.endFill();

    // Main translucent azure-glass pill
    g.lineStyle(3, 0xBAE6FD, 0.92);
    g.beginFill(0x165E9E, 0.68);
    g.drawRoundedRect(0, 0, w, h, radius);
    g.endFill();

    // Subtle glossy top rim
    g.lineStyle(0);
    g.beginFill(0xFFFFFF, 0.22);
    g.drawRoundedRect(14, 6, w - 28, 22, 12);
    g.endFill();

    g.x = -w / 2;
    g.y = -padY;
    this.addChildAt(g, 0);
  }

  private _createButtons(): void {
    const props = ALL_PROPS;
    const totalWidth = props.length * BTN_SIZE + (props.length - 1) * BTN_GAP;
    let x = -totalWidth / 2;

    for (const def of props) {
      const btn = new PropButton(def.type);
      btn.x = x;
      this.addChild(btn);
      this._buttons.set(def.type, btn);
      x += BTN_SIZE + BTN_GAP;
    }
  }

  refresh(): void {
    for (const [, btn] of this._buttons) {
      btn.refresh();
    }
  }

  private _onStockChanged = () => { this.refresh(); };
  private _onPropUsed = () => { this.refresh(); };
  private _onSessionReset = () => { this.refresh(); };

  private _bindEvents(): void {
    EventBus.on('prop:stockChanged', this._onStockChanged);
    EventBus.on('prop:used', this._onPropUsed);
    EventBus.on('prop:sessionReset', this._onSessionReset);
  }

  destroy(): void {
    EventBus.off('prop:stockChanged', this._onStockChanged);
    EventBus.off('prop:used', this._onPropUsed);
    EventBus.off('prop:sessionReset', this._onSessionReset);
    super.destroy();
  }
}

class PropButton extends PIXI.Container {
  private _type: PropType;
  private _iconContainer: PIXI.Container;
  private _badgeContainer: PIXI.Container;
  private _badgeBg: PIXI.Graphics;
  private _badgeText: PIXI.Text;
  private _nameLabel: PIXI.Text;

  constructor(type: PropType) {
    super();
    this._type = type;
    const def = PROP_DEFS[type];

    this._iconContainer = new PIXI.Container();
    this._iconContainer.x = BTN_SIZE / 2;
    this._iconContainer.y = BTN_SIZE / 2;
    this.addChild(this._iconContainer);
    this._buildIcon(def.icon);

    this._badgeContainer = new PIXI.Container();
    this._badgeContainer.x = BTN_SIZE - 4;
    this._badgeContainer.y = 6;
    this.addChild(this._badgeContainer);

    this._badgeBg = new PIXI.Graphics();
    this._badgeContainer.addChild(this._badgeBg);

    this._badgeText = new PIXI.Text('', new PIXI.TextStyle({
      fontSize: 16,
      fill: 0xFFFFFF,
      fontWeight: 'bold',
      fontFamily: 'PingFang SC, Microsoft YaHei, Arial',
      stroke: 0x1F2937,
      strokeThickness: 2.5,
    }));
    this._badgeText.anchor.set(0.5, 0.5);
    this._badgeContainer.addChild(this._badgeText);

    this._nameLabel = new PIXI.Text(def.name, LABEL_STYLE);
    this._nameLabel.anchor.set(0.5, 0);
    this._nameLabel.x = BTN_SIZE / 2;
    this._nameLabel.y = BTN_SIZE + 4;
    this.addChild(this._nameLabel);

    this.eventMode = 'static';
    this.cursor = 'pointer';
    this.hitArea = new PIXI.RoundedRectangle(-4, -4, BTN_SIZE + 8, BTN_SIZE + 34, 18);
    this.on('pointerdown', () => {
      AudioManager.play('button');
      this.animateUse();
      EventBus.emit('prop:request', this._type);
    });

    this.refresh();
  }

  private _buildIcon(fallbackEmoji: string): void {
    this._iconContainer.removeChildren();

    const texture = getPropIconTexture(this._type);
    if (texture) {
      const sprite = new PIXI.Sprite(texture);
      sprite.width = ICON_DISPLAY_SIZE;
      sprite.height = ICON_DISPLAY_SIZE;
      sprite.anchor.set(0.5, 0.5);
      this._iconContainer.addChild(sprite);
    } else {
      const text = new PIXI.Text(fallbackEmoji, new PIXI.TextStyle({
        fontSize: 28, fontFamily: 'Arial',
      }));
      text.anchor.set(0.5, 0.5);
      this._iconContainer.addChild(text);
    }
  }

  refresh(): void {
    const stock = PropManager.getStock(this._type);
    const canRequestUse = PropManager.canRequestUse(this._type);

    this._badgeBg.clear();
    if (!canRequestUse) {
      this._drawBadgePill(0x64748B, 0xCBD5E1, 48);
      this._badgeText.text = '已用';
    } else if (stock > 0) {
      this._drawBadgePill(0x16A34A, 0xDCFCE7, 62);
      this._badgeText.text = `免费×${stock}`;
    } else {
      this._drawBadgePill(0xEA580C, 0xFEF08A, 58);
      this._badgeText.text = '▶广告';
    }

    this._iconContainer.alpha = canRequestUse ? 1 : 0.45;
    this._nameLabel.alpha = canRequestUse ? 1 : 0.58;
  }

  private _drawBadgePill(fill: number, border: number, width: number): void {
    const h = 26;
    this._badgeBg.lineStyle(2, border, 0.95);
    this._badgeBg.beginFill(fill, 0.98);
    this._badgeBg.drawRoundedRect(-width / 2, -h / 2, width, h, h / 2);
    this._badgeBg.endFill();
    this._badgeContainer.x = BTN_SIZE - width * 0.34;
  }

  animateUse(): void {
    TweenManager.to({
      target: this.scale,
      props: { x: 0.9, y: 0.9 },
      duration: 0.08,
      ease: Ease.easeOutQuad,
      onComplete: () => {
        TweenManager.to({
          target: this.scale,
          props: { x: 1, y: 1 },
          duration: 0.14,
          ease: Ease.easeOutBack,
        });
      },
    });
  }
}
