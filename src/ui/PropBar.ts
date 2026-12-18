import { TweenManager, Ease } from '@/core/TweenManager';
import { control, counterNav } from '@/ui/WorkshopControls';
import * as PIXI from 'pixi.js';
import { PropType, PROP_DEFS, ALL_PROPS } from '@/config/PropConfig';
import { PropManager } from '@/managers/PropManager';
import { EventBus } from '@/core/EventBus';
import { getPropIconTexture } from '@/utils/iconLoader';
import { SkinManager } from '@/managers/SkinManager';
import { loadImageTexture } from '@/utils/imageTexture';
import { createCandyTextStyle, getHeavyFont } from '@/utils/fontLoader';
import { Game } from '@/core/Game';

// Exact 1:1 Prototype Proportions (matching toy_counter_gachapon_puzzle_ui on 750x1334!)
const PEDESTAL_W = 160;
const PEDESTAL_H = 126;
const ICON_DISPLAY_SIZE = 116;

export const PROP_BAR_TOP_OFFSET = 12;
export const PROP_BAR_VISUAL_HEIGHT = 176;

const SHORT_NAMES: Record<PropType, string> = {
  [PropType.ColorBlast]: '吸色',
  [PropType.CrossClear]: '十字',
  [PropType.WildNext]: '彩虹',
};

export interface PropBarOptions {
  onSettingsTap?: () => void;
}

/**
 * 1:1 Prototype-Faithful Bottom Wooden Counter Prop Dock:
 *  - Left 3 chunky two-tier sculpted ivory ceramic pedestals (`吸色` / `十字` / `彩虹`) with BIG bold
 *    labels resting directly on the pedestal's front cylinder face + heroic 3D props rising above!
 */
export class PropBar extends PIXI.Container {
  private _buttons: Map<PropType, PropButton> = new Map();
  private _onSettingsTap?: () => void;

  constructor(opts?: PropBarOptions) {
    super();
    this._onSettingsTap = opts?.onSettingsTap;
    this._createButtons();
    this._bindEvents();
  }

  private _createButtons(): void {
    const props = ALL_PROPS;
    const W = Game.logicWidth;
    const isToyshop = SkinManager.getSelectedTheme().topStageKind === 'toyshop_mascot';

    if (isToyshop && this._onSettingsTap) {
      // Exact 4-column prototype composition across the bottom cream wood counter!
      const xs = [W * 0.174, W * 0.418, W * 0.662];
      props.forEach((def, idx) => {
        const btn = new PropButton(def.type, true);
        btn.x = xs[idx] - W / 2;
        btn.y = 0;
        this.addChild(btn);
        this._buttons.set(def.type, btn);
      });

      const gearBtn = this._createCounterSettingsButton();
      gearBtn.x = W * 0.892 - W / 2;
      gearBtn.y = 22;
      this.addChild(gearBtn);
    } else {
      const gap = 36;
      const totalWidth = props.length * PEDESTAL_W + (props.length - 1) * gap;
      let x = -totalWidth / 2 + PEDESTAL_W / 2;
      for (const def of props) {
        const btn = new PropButton(def.type, isToyshop);
        btn.x = x;
        btn.y = 0;
        this.addChild(btn);
        this._buttons.set(def.type, btn);
        x += PEDESTAL_W + gap;
      }
    }
  }

  private _createCounterSettingsButton(): PIXI.Container {
    return counterNav('settings', () => {
      this._onSettingsTap?.();
    });
  }

  refresh(): void {
    for (const [, btn] of this._buttons) {
      btn.refresh();
    }
  }

  spotlight(type: PropType): void {
    this._buttons.get(type)?.spotlight();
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
  private _isToyshop: boolean;
  private _iconContainer: PIXI.Container;
  private _badgeContainer: PIXI.Container;
  private _badgeBg: PIXI.Graphics;
  private _badgeText: PIXI.Text;
  private _nameLabel: PIXI.Text;

  constructor(type: PropType, isToyshop: boolean) {
    super();
    this._type = type;
    this._isToyshop = isToyshop;
    const def = PROP_DEFS[type];

    const area = new PIXI.RoundedRectangle(-82, -108, 164, 184, 30);
    const { root, face } = control(this._type, area, () => EventBus.emit('prop:request', this._type));
    this.addChild(root);

    // 1. Soft cool sky-marble cast shadow beneath the pearl-white pedestal
    const sh = new PIXI.Graphics();
    sh.beginFill(0x1D5C82, 0.18);
    sh.drawEllipse(2, 34, 70, 20);
    sh.endFill();
    face.addChild(sh);

    // 2. Sleek Pearl-White Porcelain & Champagne-Gold circular tool pedestal (1:1 Mockup 1!)
    const pedHolder = new PIXI.Container();
    face.addChild(pedHolder);
    const pedPath = isToyshop
      ? 'subpkg_assets/images/ui/prop_pedestal_round.png'
      : 'subpkg_assets/images/ui/prop_pedestal_square.png';
    loadImageTexture(pedPath).then((tex) => {
      if (!tex || pedHolder.destroyed) return;
      const sp = new PIXI.Sprite(tex);
      sp.anchor.set(0.5, 0.5);
      if (isToyshop) {
        sp.width = 162;
        sp.height = Math.round(162 * (tex.height / Math.max(1, tex.width)));
        sp.y = 8;
      } else {
        sp.width = 148;
        sp.height = 148;
        sp.y = 6;
      }
      pedHolder.addChild(sp);
    });

    // 3. Heroic 3D sculpted prop rising cleanly above the pearl pedestal rim
    this._iconContainer = new PIXI.Container();
    this._iconContainer.y = isToyshop ? -42 : -48;
    face.addChild(this._iconContainer);
    this._buildIcon(def.icon);

    this._badgeContainer = new PIXI.Container();
    this._badgeContainer.x = 54;
    this._badgeContainer.y = isToyshop ? 14 : -6;
    face.addChild(this._badgeContainer);

    this._badgeBg = new PIXI.Graphics();
    this._badgeContainer.addChild(this._badgeBg);

    this._badgeText = new PIXI.Text('', new PIXI.TextStyle({
      fontFamily: getHeavyFont(),
      fontSize: 22,
      fill: 0xFFFFFF,
      fontWeight: 'bold',
      stroke: isToyshop ? 0x9E1E3B : 0x2b135c,
      strokeThickness: 3,
      lineJoin: 'round',
    }));
    this._badgeText.anchor.set(0.5, 0.5);
    this._badgeContainer.addChild(this._badgeText);

    // 5. Crisp dark-navy porcelain label neatly positioned beneath the pearl pedestal (1:1 Mockup 1!)
    this._nameLabel = new PIXI.Text(
      SHORT_NAMES[type] ?? def.name,
      isToyshop
        ? new PIXI.TextStyle({
            fontFamily: getHeavyFont(),
            fontSize: 28,
            fontWeight: 'bold',
            fill: 0x1A3E6E,
          })
        : createCandyTextStyle({
            fontSize: 31,
            fill: ['#FFFDF7', '#FEF0C7'],
            stroke: 0x271355,
            strokeThickness: 6.5,
            shadowColor: 0x1c0b52,
            shadowDistance: 2.5,
          }),
    );
    this._nameLabel.anchor.set(0.5, 0.5);
    this._nameLabel.y = isToyshop ? 58 : 66;
    face.addChild(this._nameLabel);

    this.refresh();
  }

  private _buildIcon(fallbackEmoji: string): void {
    this._iconContainer.removeChildren();
    const texture = getPropIconTexture(this._type);
    if (texture) {
      const sprite = new PIXI.Sprite(texture);
      const size = this._isToyshop ? 132 : ICON_DISPLAY_SIZE;
      sprite.scale.set(size / Math.max(texture.width, texture.height));
      sprite.anchor.set(0.5, 0.5);
      this._iconContainer.addChild(sprite);
    } else {
      const text = new PIXI.Text(fallbackEmoji, new PIXI.TextStyle({
        fontSize: 40, fontFamily: 'Arial',
      }));
      text.anchor.set(0.5, 0.5);
      this._iconContainer.addChild(text);
    }
  }

  spotlight(): void {
    this.refresh();
    const scale = this._badgeContainer.scale;
    TweenManager.cancelTarget(scale);
    scale.set(1.45);
    TweenManager.to({ target: scale, props: { x: 1, y: 1 }, duration: 0.58, ease: Ease.easeOutBack });
  }

  refresh(): void {
    const stock = PropManager.getStock(this._type);
    const canRequestUse = PropManager.canRequestUse(this._type);

    this._badgeBg.clear();
    if (!canRequestUse) {
      this._drawPill(0x64748B, 0xE2E8F0, 58, 30);
      this._badgeText.text = '已用';
      this._badgeText.style.fontSize = 16;
    } else if (stock > 0) {
      this._badgeBg.lineStyle(3.2, 0xFFFFFF, 0.99);
      this._badgeBg.beginFill(this._isToyshop ? 0xFF4F6D : 0xE05344, 1);
      this._badgeBg.drawCircle(0, 0, 21);
      this._badgeBg.endFill();
      this._badgeText.text = String(stock);
      this._badgeText.style.fontSize = 23;
      this._badgeContainer.x = 54;
    } else {
      this._drawPill(this._isToyshop ? 0xFF9F1C : 0x992342, 0xFFFFFF, 74, 30);
      this._badgeText.text = '▶广告';
      this._badgeText.style.fontSize = 15;
      this._badgeContainer.x = 48;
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
}
