import * as PIXI from 'pixi.js';
import { Game } from '@/core/Game';
import { TweenManager, Ease } from '@/core/TweenManager';
import { PropType, PROP_DEFS } from '@/config/PropConfig';
import { PropManager } from '@/managers/PropManager';
import { getPropIconTexture } from '@/utils/iconLoader';
import { addImageSprite } from '@/utils/imageTexture';
import { getHeavyFont } from '@/utils/fontLoader';
import { createCreamModalPanel, createJellyButton } from '@/ui/NineSliceUi';

const PANEL_W = 540;
const PANEL_H = 592;
const UI = 'subpkg_assets/images/ui/';

/**
 * Modern 2026 Glossy Sky-Blue & Snow-White 3D Prop Detail Modal:
 *   - Baked 3D Icy Pearl-White Medallion Dish + soft golden halo + baked 3D coral close button
 *   - Clean borderless sky-blue text tint + white-rimmed 3D CTA w/ angled 3D video ticket on ad unlock!
 */
export class PropInfoOverlay extends PIXI.Container {
  private _panel: PIXI.Container;
  private _shellLayer: PIXI.Container;
  private _iconLayer: PIXI.Container;
  private _btnLayer: PIXI.Container;
  private _descText: PIXI.Text;
  private _statusText: PIXI.Text;
  private _onConfirm: (() => void) | null = null;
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
    backdrop.on('pointerdown', () => this.hide());
    this.addChild(backdrop);

    this._panel = new PIXI.Container();
    this._panel.eventMode = 'static';
    this._panel.on('pointerdown', (e) => e.stopPropagation());
    this.addChild(this._panel);

    this._shellLayer = new PIXI.Container();
    this._panel.addChild(this._shellLayer);

    // Baked 3D Icy Pearl-White Medallion Dish + Golden Halo
    const dishWrap = new PIXI.Container();
    dishWrap.y = -114;
    this._panel.addChild(dishWrap);
    addImageSprite(dishWrap, 'subpkg_assets/images/vfx/vfx_soft_glow.png', (sp) => {
      sp.anchor.set(0.5);
      sp.blendMode = PIXI.BLEND_MODES.ADD;
      sp.width = 250;
      sp.height = 250;
      sp.tint = 0xFFE382;
      sp.alpha = 0.56;
    });
    addImageSprite(dishWrap, `${UI}ui_medallion_dish_3d.png`, (sp) => {
      sp.anchor.set(0.5);
      sp.width = 186;
      sp.height = 190;
    });

    this._iconLayer = new PIXI.Container();
    this._iconLayer.y = -116;
    this._panel.addChild(this._iconLayer);

    const descBox = new PIXI.Graphics();
    descBox.beginFill(0xEBF3FF, 1);
    descBox.drawRoundedRect(-218, 6, 436, 138, 24);
    descBox.endFill();
    this._panel.addChild(descBox);

    this._descText = new PIXI.Text('', new PIXI.TextStyle({
      fontFamily: getHeavyFont(),
      fontSize: 22,
      fontWeight: 'bold',
      fill: 0x1E3A6E,
      align: 'center',
      wordWrap: true,
      wordWrapWidth: 386,
      breakWords: true,
      lineHeight: 31,
    }));
    this._descText.anchor.set(0.5);
    this._descText.y = 54;
    this._panel.addChild(this._descText);

    this._statusText = new PIXI.Text('', new PIXI.TextStyle({
      fontFamily: getHeavyFont(),
      fontSize: 19,
      fontWeight: 'bold',
      fill: 0x15803D,
      align: 'center',
    }));
    this._statusText.anchor.set(0.5);
    this._statusText.y = 116;
    this._panel.addChild(this._statusText);

    this._btnLayer = new PIXI.Container();
    this._panel.addChild(this._btnLayer);
  }

  show(type: PropType, canRequestUse: boolean, onConfirm: () => void): void {
    this._onConfirm = onConfirm;
    this._clock = 0;
    const stock = PropManager.getStock(type);
    const remaining = PropManager.getRemainingSessionUses(type);

    this._shellLayer.removeChildren();
    this._shellLayer.addChild(createCreamModalPanel({
      width: PANEL_W,
      height: PANEL_H,
      title: PROP_DEFS[type].name,
      ribbonVariant: 'gold',
      onClose: () => this.hide(),
    }));

    this._iconLayer.removeChildren();
    const tex = getPropIconTexture(type);
    if (tex) {
      const sp = new PIXI.Sprite(tex);
      sp.anchor.set(0.5);
      const scale = 148 / Math.max(1, Math.max(tex.width, tex.height));
      sp.width = tex.width * scale;
      sp.height = tex.height * scale;
      this._iconLayer.addChild(sp);
    }

    this._descText.text = getPropDescription(type);
    this._statusText.text = this._getStatusText(type, canRequestUse, stock, remaining);

    this._btnLayer.removeChildren();
    const needAd = canRequestUse && stock <= 0;
    const confirmLabel = !canRequestUse
      ? '本局次数已用完'
      : stock > 0 ? '免费使用' : '看广告使用';

    const confirmBtn = createJellyButton({
      label: confirmLabel,
      variant: !canRequestUse ? 'coral' : stock > 0 ? 'green' : 'cyan',
      width: 356,
      height: 82,
      fontSize: 29,
      adTicket: needAd,
      onTap: () => {
        const confirm = this._onConfirm;
        this.hide();
        confirm?.();
      },
    });
    confirmBtn.y = 214;
    this._btnLayer.addChild(confirmBtn);

    this._panel.x = Game.logicWidth / 2;
    this._panel.y = Game.logicHeight / 2;
    this._panel.scale.set(0.55);
    this._panel.alpha = 0;
    this.visible = true;

    TweenManager.to({ target: this._panel.scale, props: { x: 1, y: 1 }, duration: 0.30, ease: Ease.easeOutBack });
    TweenManager.to({ target: this._panel, props: { alpha: 1 }, duration: 0.20 });
  }

  update(dt: number): void {
    if (!this.visible || this.destroyed) return;
    this._clock += dt;
    this._iconLayer.y = -116 + Math.sin(this._clock * 3.4) * 5;
  }

  hide(): void {
    this.visible = false;
    this._onConfirm = null;
  }

  private _getStatusText(
    type: PropType,
    canRequestUse: boolean,
    stock: number,
    remaining: number,
  ): string {
    const limit = PROP_DEFS[type].maxPerGame;
    if (!canRequestUse) return `本局已用完（上限 ${limit} 次）`;
    if (stock > 0) return `免费库存 ×${stock} · 本局还可用 ${remaining} 次`;
    return `看完广告立即生效 · 本局还可用 ${remaining} 次`;
  }
}

function getPropDescription(type: PropType): string {
  switch (type) {
    case PropType.ColorBlast:
      return '点选棋盘上任意一颗彩珠，吸除全盘同色珠子（每颗 +2 分）';
    case PropType.CrossClear:
      return '点选任意格子，击碎整横排与竖排所有珠子及障碍（每颗 +2 分）';
    case PropType.WildNext:
      return '点选棋盘任意珠子，立刻变为万能彩虹球并触发连线消除';
  }
}
