import * as PIXI from 'pixi.js';
import { PropType, PROP_DEFS, ALL_PROPS } from '@/config/PropConfig';
import { PropManager } from '@/managers/PropManager';
import { EventBus } from '@/core/EventBus';
import { TweenManager, Ease } from '@/core/TweenManager';
import { getPropIconTexture } from '@/utils/iconLoader';
import { AudioManager } from '@/core/AudioManager';
import { SkinManager } from '@/managers/SkinManager';
import { loadImageTexture } from '@/utils/imageTexture';
import { createCandyTextStyle, getHeavyFont } from '@/utils/fontLoader';

const PEDESTAL_SIZE = 138;
const BTN_GAP = 34;
const ICON_DISPLAY_SIZE = 108;

export const PROP_BAR_TOP_OFFSET = 12;
export const PROP_BAR_VISUAL_HEIGHT = PEDESTAL_SIZE + 26;

const SHORT_NAMES: Record<PropType, string> = {
  [PropType.ColorBlast]: '吸色',
  [PropType.CrossClear]: '十字',
  [PropType.WildNext]: '彩虹',
};

/**
 * Overseas T0 Sculpted 3D Ceramic Pedestal Prop Dock (Tail Team / game2D_cat standard).
 * ZERO cheap dark translucent code boxes — 3 chunky warm-ivory 3D pedestals sitting directly
 * on the sunlit bottom wooden rail with 3D sculpted Magnet / Mallet / Rainbow Bomb!
 */
export class PropBar extends PIXI.Container {
  private _buttons: Map<PropType, PropButton> = new Map();

  constructor() {
    super();
    this._createButtons();
    this._bindEvents();
  }

  private _createButtons(): void {
    const props = ALL_PROPS;
    const totalWidth = props.length * PEDESTAL_SIZE + (props.length - 1) * BTN_GAP;
    let x = -totalWidth / 2 + PEDESTAL_SIZE / 2;

    for (const def of props) {
      const btn = new PropButton(def.type);
      btn.x = x;
      btn.y = PEDESTAL_SIZE * 0.42;
      this.addChild(btn);
      this._buttons.set(def.type, btn);
      x += PEDESTAL_SIZE + BTN_GAP;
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

    // 1. Soft grounding shadow on the wooden rail
    const sh = new PIXI.Graphics();
    sh.beginFill(0x4A2B16, 0.24);
    sh.drawEllipse(0, 42, 60, 18);
    sh.endFill();
    this.addChild(sh);

    // 2. Theme-native 1:1 Pixar ceramic pedestal (Round two-tier ivory-gold on Toyshop, Square ivory-gold on Oak & Harbor!)
    const pedHolder = new PIXI.Container();
    this.addChild(pedHolder);
    const pedPath = SkinManager.getSelectedTheme().topStageKind === 'toyshop_mascot'
      ? 'subpkg_assets/images/ui/prop_pedestal_round.png'
      : 'subpkg_assets/images/ui/prop_pedestal_square.png';
    loadImageTexture(pedPath).then((tex) => {
      if (!tex || pedHolder.destroyed) return;
      const sp = new PIXI.Sprite(tex);
      sp.anchor.set(0.5, 0.5);
      sp.width = PEDESTAL_SIZE;
      sp.height = PEDESTAL_SIZE;
      sp.y = 14;
      pedHolder.addChild(sp);
    });

    // 3. Sculpted 3D prop floating cleanly on top of the ceramic pedestal
    this._iconContainer = new PIXI.Container();
    this._iconContainer.y = -18;
    this.addChild(this._iconContainer);
    this._buildIcon(def.icon);

    // 4. Crisp coral circular count badge or green video-ad pill on right lip
    this._badgeContainer = new PIXI.Container();
    this._badgeContainer.x = 46;
    this._badgeContainer.y = 16;
    this.addChild(this._badgeContainer);

    this._badgeBg = new PIXI.Graphics();
    this._badgeContainer.addChild(this._badgeBg);

    this._badgeText = new PIXI.Text('', new PIXI.TextStyle({
      fontFamily: getHeavyFont(),
      fontSize: 19,
      fill: 0xFFFFFF,
      fontWeight: 'bold',
      stroke: 0x4A1812,
      strokeThickness: 3,
      lineJoin: 'round',
    }));
    this._badgeText.anchor.set(0.5, 0.5);
    this._badgeContainer.addChild(this._badgeText);

    // 5. Crisp bold rounded short label seated cleanly below the pedestal
    this._nameLabel = new PIXI.Text(SHORT_NAMES[type] ?? def.name, createCandyTextStyle({
      fontSize: 22,
      stroke: 0x5A3418,
      strokeThickness: 5,
      shadowDistance: 2,
    }));
    this._nameLabel.anchor.set(0.5, 0.5);
    this._nameLabel.y = 66;
    this.addChild(this._nameLabel);

    this.eventMode = 'static';
    this.cursor = 'pointer';
    this.hitArea = new PIXI.RoundedRectangle(-70, -68, 140, 148, 28);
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
        fontSize: 36, fontFamily: 'Arial',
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
      this._drawPill(0x64748B, 0xE2E8F0, 52, 28);
      this._badgeText.text = '已用';
      this._badgeText.style.fontSize = 15;
    } else if (stock > 0) {
      // Exact 1:1 warm honey-brown / coral circular count badge matching prototypes (3 / 2 / 1)
      const isToyshop = SkinManager.getSelectedTheme().topStageKind === 'toyshop_mascot';
      this._badgeBg.lineStyle(3, 0xFFF7E4, 0.98);
      this._badgeBg.beginFill(isToyshop ? 0xB86D2E : 0xE05344, 1);
      this._badgeBg.drawCircle(0, 0, 19);
      this._badgeBg.endFill();
      this._badgeText.text = String(stock);
      this._badgeText.style.fontSize = 21;
      this._badgeContainer.x = 46;
    } else {
      this._drawPill(0x16A34A, 0xFFF7E4, 66, 28);
      this._badgeText.text = '▶广告';
      this._badgeText.style.fontSize = 15;
      this._badgeContainer.x = 42;
    }

    this._iconContainer.alpha = canRequestUse ? 1 : 0.45;
    this._nameLabel.alpha = canRequestUse ? 1 : 0.6;
  }

  private _drawPill(fill: number, border: number, width: number, h: number): void {
    this._badgeBg.lineStyle(2.5, border, 0.96);
    this._badgeBg.beginFill(fill, 0.98);
    this._badgeBg.drawRoundedRect(-width / 2, -h / 2, width, h, h / 2);
    this._badgeBg.endFill();
  }

  animateUse(): void {
    TweenManager.to({
      target: this.scale,
      props: { x: 0.90, y: 0.90 },
      duration: 0.08,
      ease: Ease.easeOutQuad,
      onComplete: () => {
        TweenManager.to({
          target: this.scale,
          props: { x: 1, y: 1 },
          duration: 0.16,
          ease: Ease.easeOutBack,
        });
      },
    });
  }
}
