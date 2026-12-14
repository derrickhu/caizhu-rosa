import * as PIXI from 'pixi.js';
import { Game } from '@/core/Game';
import { TweenManager, Ease } from '@/core/TweenManager';
import { PropType, PROP_DEFS } from '@/config/PropConfig';
import { PropManager } from '@/managers/PropManager';
import { getPropIconTexture } from '@/utils/iconLoader';
import { createCreamTextStyle, getHeavyFont } from '@/utils/fontLoader';
import { createCreamModalPanel, createJellyButton } from '@/ui/NineSliceUi';

const PANEL_W = 516;
const PANEL_H = 568;

export class PropInfoOverlay extends PIXI.Container {
  private _panel: PIXI.Container;
  private _shellLayer: PIXI.Container;
  private _iconLayer: PIXI.Container;
  private _btnLayer: PIXI.Container;
  private _descText: PIXI.Text;
  private _statusText: PIXI.Text;
  private _onConfirm: (() => void) | null = null;

  constructor() {
    super();
    this.visible = false;
    this.eventMode = 'static';

    const backdrop = new PIXI.Graphics();
    backdrop.beginFill(0x0E1F2A, 0.6);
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

    // Sunlit circular toy pedestal for the 3D prop hero icon
    const pedestalBg = new PIXI.Graphics();
    pedestalBg.lineStyle(4, 0xF5D49B, 0.95);
    pedestalBg.beginFill(0xF6EAD3, 0.96);
    pedestalBg.drawCircle(0, -108, 92);
    pedestalBg.endFill();
    pedestalBg.lineStyle(0);
    pedestalBg.beginFill(0xFFFDF8, 0.65);
    pedestalBg.drawCircle(0, -112, 74);
    pedestalBg.endFill();
    this._panel.addChild(pedestalBg);

    this._iconLayer = new PIXI.Container();
    this._iconLayer.y = -110;
    this._panel.addChild(this._iconLayer);

    const descBox = new PIXI.Graphics();
    descBox.lineStyle(2, 0xE7D5B7, 0.92);
    descBox.beginFill(0xF6EAD3, 0.94);
    descBox.drawRoundedRect(-212, 4, 424, 134, 22);
    descBox.endFill();
    this._panel.addChild(descBox);

    this._descText = new PIXI.Text('', createCreamTextStyle({
      fontSize: 22,
      fill: 0x4A3118,
      align: 'center',
      wordWrap: true,
      wordWrapWidth: 376,
      breakWords: true,
      lineHeight: 31,
    }));
    this._descText.anchor.set(0.5, 0.5);
    this._descText.y = 54;
    this._panel.addChild(this._descText);

    this._statusText = new PIXI.Text('', new PIXI.TextStyle({
      fontFamily: getHeavyFont(),
      fontSize: 19,
      fill: 0x167A72,
      align: 'center',
    }));
    this._statusText.anchor.set(0.5, 0.5);
    this._statusText.y = 114;
    this._panel.addChild(this._statusText);

    this._btnLayer = new PIXI.Container();
    this._panel.addChild(this._btnLayer);
  }

  show(type: PropType, canRequestUse: boolean, onConfirm: () => void): void {
    this._onConfirm = onConfirm;
    const stock = PropManager.getStock(type);
    const remaining = PropManager.getRemainingSessionUses(type);

    this._shellLayer.removeChildren();
    this._shellLayer.addChild(createCreamModalPanel({
      width: PANEL_W,
      height: PANEL_H,
      title: PROP_DEFS[type].name,
      ribbonVariant: 'gold',
    }));

    this._iconLayer.removeChildren();
    const tex = getPropIconTexture(type);
    if (tex) {
      const sp = new PIXI.Sprite(tex);
      sp.anchor.set(0.5, 0.5);
      const scale = 152 / Math.max(1, Math.max(tex.width, tex.height));
      sp.width = tex.width * scale;
      sp.height = tex.height * scale;
      this._iconLayer.addChild(sp);
    }

    this._descText.text = getPropDescription(type);
    this._statusText.text = this._getStatusText(type, canRequestUse, stock, remaining);

    this._btnLayer.removeChildren();
    const confirmLabel = !canRequestUse
      ? '本局次数已用完'
      : stock > 0 ? '免费使用' : '▶ 看广告使用';

    const confirmBtn = createJellyButton({
      label: confirmLabel,
      variant: !canRequestUse ? 'coral' : stock > 0 ? 'green' : 'gold',
      width: 348,
      height: 78,
      fontSize: 28,
      onTap: () => {
        const confirm = this._onConfirm;
        this.hide();
        confirm?.();
      },
    });
    confirmBtn.y = 204;
    this._btnLayer.addChild(confirmBtn);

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
    TweenManager.to({ target: this._panel, props: { alpha: 1 }, duration: 0.2 });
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
    if (!canRequestUse) {
      return `本局已用完（上限 ${limit} 次）`;
    }
    if (stock > 0) {
      return `免费库存 ×${stock} · 本局还可用 ${remaining} 次`;
    }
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
