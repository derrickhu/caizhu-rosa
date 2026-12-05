import * as PIXI from 'pixi.js';
import { BALLS_PER_TURN } from '@/config/GameConfig';
import { EventBus } from '@/core/EventBus';
import { BallSprite } from '@/gameobjects/BallSprite';
import type { Piece } from '@/config/PieceConfig';

export type PreviewPanelVariant = 'classic' | 'level';

export class PreviewPanel extends PIXI.Container {
  private _label: PIXI.Text;
  private _slots: PIXI.Container[] = [];
  private _dotRadius = 14;
  private _variant: PreviewPanelVariant;

  constructor(options?: { variant?: PreviewPanelVariant }) {
    super();

    this._variant = options?.variant ?? 'classic';
    const isLevel = this._variant === 'level';
    this._dotRadius = isLevel ? 18 : 23;

    if (isLevel) {
      // Compact airy 2D mint-aqua & creamy-white candy capsule matching the pastel 2D HUD
      const w = 376;
      const h = 46;
      const bg = new PIXI.Graphics();
      bg.beginFill(0x1E6A9E, 0.14);
      bg.drawRoundedRect(-w / 2, -h / 2 + 3, w, h, h / 2);
      bg.endFill();

      bg.lineStyle(3, 0x5AD2D6, 0.96);
      bg.beginFill(0xFFFDF8, 0.95);
      bg.drawRoundedRect(-w / 2, -h / 2, w, h, h / 2);
      bg.endFill();

      bg.lineStyle(0);
      bg.beginFill(0xE0F2FE, 0.55);
      bg.drawRoundedRect(-w / 2 + 12, -h / 2 + 4, w - 24, 11, 5.5);
      bg.endFill();
      this.addChild(bg);
    }

    const labelStyle = isLevel
      ? new PIXI.TextStyle({
          fontSize: 19,
          fill: 0x0E7490,
          fontFamily: 'PingFang SC, Microsoft YaHei, Arial',
          fontWeight: 'bold',
        })
      : new PIXI.TextStyle({
          fontSize: 30,
          fill: 0xFFFFFF,
          fontFamily: 'Arial',
          fontWeight: 'bold',
          stroke: 0x1357A8,
          strokeThickness: 4,
        });

    this._label = new PIXI.Text(isLevel ? '下回合落珠' : '下次', labelStyle);
    this._label.anchor.set(0.5, 0.5);
    this._label.x = isLevel ? -96 : 0;
    this._label.y = isLevel ? 0 : 8;
    this.addChild(this._label);

    for (let i = 0; i < BALLS_PER_TURN; i++) {
      const slot = new PIXI.Container();
      slot.x = isLevel ? (18 + i * 52) : (-58 + i * 58);
      slot.y = isLevel ? 0 : 70;
      this.addChild(slot);
      this._slots.push(slot);
    }

    EventBus.on('board:nextColors', this._onNextColors);
  }

  private _onNextColors = (pieces: Piece[]) => {
    this.setColors(pieces);
  };

  setColors(pieces: Piece[]): void {
    const isLevel = this._variant === 'level';
    const visibleCount = Math.min(pieces.length, this._slots.length);
    for (let i = 0; i < this._slots.length; i++) {
      const slot = this._slots[i];
      slot.removeChildren();
      if (i >= visibleCount) continue;

      if (isLevel) {
        const step = 52;
        const startX = visibleCount === 2 ? 42 : 18;
        slot.x = startX + i * step;
      }
      slot.addChild(new BallSprite(pieces[i], this._dotRadius));
    }
  }

  destroy(options?: Parameters<PIXI.Container['destroy']>[0]): void {
    EventBus.off('board:nextColors', this._onNextColors);
    super.destroy(options);
  }
}
