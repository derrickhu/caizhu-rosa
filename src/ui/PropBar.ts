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
import { Game } from '@/core/Game';

// Exact 1:1 Prototype Proportions (matching toy_counter_gachapon_puzzle_ui on 750x1334!)
const PEDESTAL_W = 160;
const PEDESTAL_H = 126;
const ICON_DISPLAY_SIZE = 132;

export const PROP_BAR_TOP_OFFSET = 12;
export const PROP_BAR_VISUAL_HEIGHT = 176;

const SHORT_NAMES: Record<PropType, string> = {
  [PropType.ColorBlast]: '吸色',
  [PropType.CrossClear]: '十字',
  [PropType.WildNext]: '彩虹',
};

export interface PropBarOptions {
  /** Optional handler for the bottom-right circular ivory-dish Settings gear button (1:1 prototype!) */
  onSettingsTap?: () => void;
}

/**
 * 1:1 Prototype-Faithful Bottom Wooden Counter Prop Dock:
 *  - Left 3 chunky two-tier sculpted ivory ceramic pedestals (`吸色` / `十字` / `彩虹`) with BIG bold
 *    labels resting directly on the pedestal's front cylinder face + heroic 3D props rising above!
 *  - Far-right circular ivory-dish Teal Settings gear button resting right on the wooden counter!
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

      // Far-right circular ivory-dish Teal Settings button @ x = 89.2% of width, aligned cleanly to counter!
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
    const btn = new PIXI.Container();
    btn.eventMode = 'static';
    btn.cursor = 'pointer';
    btn.hitArea = new PIXI.Circle(0, 0, 56);

    const shHolder = new PIXI.Container();
    btn.addChild(shHolder);
    loadImageTexture('subpkg_assets/images/pieces/contact_shadow.png').then((tex) => {
      if (!tex || shHolder.destroyed) return;
      const shSp = new PIXI.Sprite(tex);
      shSp.anchor.set(0.5, 0.5);
      shSp.width = 142;
      shSp.height = 128;
      shSp.x = 3;
      shSp.y = 18;
      shSp.alpha = 0.62;
      shHolder.addChild(shSp);
    });

    loadImageTexture('subpkg_assets/images/ui/btn_settings_counter.png').then((tex) => {
      if (!tex || btn.destroyed) return;
      const sp = new PIXI.Sprite(tex);
      sp.anchor.set(0.5, 0.5);
      sp.width = 98;
      sp.height = 98;
      btn.addChild(sp);
    });

    btn.on('pointerdown', () => {
      AudioManager.play('button');
      TweenManager.to({ target: btn.scale, props: { x: 0.90, y: 0.90 }, duration: 0.08, ease: Ease.easeOutQuad });
    });
    btn.on('pointerup', () => {
      TweenManager.to({ target: btn.scale, props: { x: 1, y: 1 }, duration: 0.16, ease: Ease.easeOutBack });
      this._onSettingsTap?.();
    });
    btn.on('pointerupoutside', () => {
      TweenManager.to({ target: btn.scale, props: { x: 1, y: 1 }, duration: 0.14, ease: Ease.easeOutQuad });
    });
    return btn;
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

    // 1. Rich grounded cast shadow on the sunlit wooden counter
    const sh = new PIXI.Graphics();
    sh.beginFill(0x523118, 0.28);
    sh.drawEllipse(3, 46, 74, 24);
    sh.endFill();
    this.addChild(sh);

    // 2. Chunky tall two-tier Pixar ceramic pedestal (Round tall ivory on Toyshop, Square cream-gold on Oak & Harbor!)
    const pedHolder = new PIXI.Container();
    this.addChild(pedHolder);
    const pedPath = isToyshop
      ? 'subpkg_assets/images/ui/prop_pedestal_round.png'
      : 'subpkg_assets/images/ui/prop_pedestal_square.png';
    loadImageTexture(pedPath).then((tex) => {
      if (!tex || pedHolder.destroyed) return;
      const sp = new PIXI.Sprite(tex);
      sp.anchor.set(0.5, 0.5);
      if (isToyshop) {
        sp.width = PEDESTAL_W;
        sp.height = PEDESTAL_H;
        sp.y = 8;
      } else {
        sp.width = 148;
        sp.height = 148;
        sp.y = 6;
      }
      pedHolder.addChild(sp);
    });

    // 3. Heroic 3D sculpted prop rising boldly above the pedestal rim (1:1 prototype size!)
    this._iconContainer = new PIXI.Container();
    this._iconContainer.y = -48;
    this.addChild(this._iconContainer);
    this._buildIcon(def.icon);

    // 4. Chunky warm caramel circular count badge nestled on the pedestal's right upper rim
    this._badgeContainer = new PIXI.Container();
    this._badgeContainer.x = 54;
    this._badgeContainer.y = -6;
    this.addChild(this._badgeContainer);

    this._badgeBg = new PIXI.Graphics();
    this._badgeContainer.addChild(this._badgeBg);

    this._badgeText = new PIXI.Text('', new PIXI.TextStyle({
      fontFamily: getHeavyFont(),
      fontSize: 24,
      fill: 0xFFFDF8,
      fontWeight: 'bold',
      stroke: 0x5A2E0E,
      strokeThickness: 3.5,
      lineJoin: 'round',
    }));
    this._badgeText.anchor.set(0.5, 0.5);
    this._badgeContainer.addChild(this._badgeText);

    // 5. BIG chunky cream-yellow label directly on the front cylinder face of the pedestal (1:1 prototype!)
    this._nameLabel = new PIXI.Text(SHORT_NAMES[type] ?? def.name, createCandyTextStyle({
      fontSize: 31,
      fill: ['#FFFDF7', '#FEF0C7'],
      stroke: 0x6A3A16,
      strokeThickness: 6.5,
      shadowColor: 0x4A260C,
      shadowDistance: 2.5,
    }));
    this._nameLabel.anchor.set(0.5, 0.5);
    this._nameLabel.y = isToyshop ? 46 : 66;
    this.addChild(this._nameLabel);

    this.eventMode = 'static';
    this.cursor = 'pointer';
    this.hitArea = new PIXI.RoundedRectangle(-82, -108, 164, 184, 30);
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
        fontSize: 40, fontFamily: 'Arial',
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
      this._drawPill(0x64748B, 0xE2E8F0, 58, 30);
      this._badgeText.text = '已用';
      this._badgeText.style.fontSize = 16;
    } else if (stock > 0) {
      // Exact 1:1 warm glossy caramel-brown circular count badge (`3 / 2 / 1`)
      this._badgeBg.lineStyle(3.5, 0xFFF8E8, 0.98);
      this._badgeBg.beginFill(this._isToyshop ? 0xB86A28 : 0xE05344, 1);
      this._badgeBg.drawCircle(0, 0, 22);
      this._badgeBg.endFill();
      this._badgeText.text = String(stock);
      this._badgeText.style.fontSize = 24;
      this._badgeContainer.x = 54;
    } else {
      this._drawPill(0x16A34A, 0xFFF7E4, 72, 30);
      this._badgeText.text = '▶广告';
      this._badgeText.style.fontSize = 16;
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
