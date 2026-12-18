import * as PIXI from 'pixi.js';
import { Game } from '@/core/Game';
import { TweenManager, Ease } from '@/core/TweenManager';
import { PropType, PROP_DEFS } from '@/config/PropConfig';
import { PropManager } from '@/managers/PropManager';
import { getPropIconTexture } from '@/utils/iconLoader';
import { addImageSprite } from '@/utils/imageTexture';
import { getHeavyFont } from '@/utils/fontLoader';
import { createCreamModalPanel, createJellyButton } from '@/ui/NineSliceUi';

const PANEL_W = 572;
const PANEL_H = 592;
const UI = 'subpkg_assets/images/ui/';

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

    this._shellLayer = new PIXI.Container();
    this._panel.addChild(this._shellLayer);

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
    descBox.beginFill(0xEAF4FF, 1);
    descBox.drawRoundedRect(-237, -12, 474, 161, 24);
    descBox.endFill();
    this._panel.addChild(descBox);

    this._descText = new PIXI.Text('', new PIXI.TextStyle({
      fontFamily: getHeavyFont(),
      fontSize: 26,
      fontWeight: 'bold',
      fill: 0x1A3D6B,
      align: 'center',
      wordWrap: true,
      wordWrapWidth: 442,
      breakWords: true,
      lineHeight: 35,
    }));
    this._descText.anchor.set(0.5);
    this._descText.y = 43;
    this._panel.addChild(this._descText);

    this._statusText = new PIXI.Text('', new PIXI.TextStyle({
      fontFamily: getHeavyFont(),
      fontSize: 22,
      fontWeight: 'bold',
      fill: 0x2467A8,
      align: 'center',
    }));
    this._statusText.anchor.set(0.5);
    this._statusText.y = 111;
    this._panel.addChild(this._statusText);

    this._btnLayer = new PIXI.Container();
    this._panel.addChild(this._btnLayer);
  }

  show(type: PropType, canRequestUse: boolean, onConfirm: () => void): void {
    this._onConfirm = onConfirm;
    this._clock = 0;
    const stock = PropManager.getStock(type);
    const remaining = PropManager.getRemainingSessionUses(type);

    this._shellLayer.removeChildren().forEach(child => child.destroy({ children: true }));
    this._shellLayer.addChild(createCreamModalPanel({
      width: PANEL_W,
      height: PANEL_H,
      title: PROP_DEFS[type].name,
      onClose: () => this.hide(),
    }));

    this._iconLayer.removeChildren().forEach(child => child.destroy({ children: true }));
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

    this._btnLayer.removeChildren().forEach(child => child.destroy({ children: true }));
    const needAd = canRequestUse && stock <= 0;
    const confirmLabel = !canRequestUse
      ? '知道了'
      : stock > 0 ? '使用 1 个' : '看视频使用';

    const confirmBtn = createJellyButton({
      label: confirmLabel,
      variant: !canRequestUse ? 'linen' : needAd ? 'honey' : 'jade',
      width: 356,
      height: 82,
      fontSize: 29,
      adTicket: needAd,
      onTap: () => {
        const confirm = this._onConfirm;
        this.hide();
        if (canRequestUse) confirm?.();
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
    if (stock > 0) return `库存 ×${stock} · 本局还可用 ${remaining} 次`;
    return `库存为 0 · 本局还可用 ${remaining} 次`;
  }
}

function getPropDescription(type: PropType): string {
  switch (type) {
    case PropType.ColorBlast:
      return '选一颗，消除全盘同色棋子\n每颗 +2 分';
    case PropType.CrossClear:
      return '选一格，清除整行和整列\n可破障碍，每颗 +2 分';
    case PropType.WildNext:
      return '选一颗，变成万能彩虹球\n可代替任意颜色参与五连';
  }
}
