import * as PIXI from 'pixi.js';
import { BALL_PALETTE } from '@/config/GameConfig';
import { getPieceColor, type Piece } from '@/config/PieceConfig';
import { TweenManager, Ease } from '@/core/TweenManager';
import { getOrbTexture } from '@/utils/orbLoader';
import { getWorkshopBeadTexture } from '@/utils/workshopBeadLoader';
import { addImageSprite } from '@/utils/imageTexture';

const RAINBOW: [number, number, number][] = [
  [0xDC3545, 0xFF6B7A, 0x8B0000],
  [0xFFC107, 0xFFE066, 0xB8860B],
  [0x0D6EFD, 0x6EA8FE, 0x003580],
  [0x198754, 0x5DD39E, 0x004D25],
  [0x8B5CF6, 0xB794F6, 0x4C1D95],
];

export class BallSprite extends PIXI.Container {
  /** Set to false to use programmatic Graphics drawing instead of orb textures */
  static useTextures = true;
  /** When true (B-line workshop levels using default skin), renders bespoke artisan gemstone beads */
  static useWorkshopBeads = false;

  private _gfx: PIXI.Graphics;
  private _selectRing: PIXI.Graphics;
  private _sprite: PIXI.Sprite | null = null;
  private _piece: Piece;
  private _radius: number;
  private _selected = false;
  private _bounceTween: any = null;
  private _inner: PIXI.Container;
  private _drawVersion = 0;

  constructor(piece: Piece, radius: number) {
    super();
    this._piece = piece;
    this._radius = radius;

    this._selectRing = new PIXI.Graphics();
    this._selectRing.visible = false;
    this.addChild(this._selectRing);

    this._inner = new PIXI.Container();
    this.addChild(this._inner);

    this._inner.sortableChildren = true;
    this._gfx = new PIXI.Graphics();
    this._inner.addChild(this._gfx);

    this._draw();
  }

  get colorIndex(): number { return getPieceColor(this._piece) ?? -1; }
  get piece(): Piece { return this._piece; }

  setPiece(piece: Piece): void {
    this._piece = piece;
    this._draw();
  }

  private _draw(): void {
    const drawVersion = ++this._drawVersion;
    this._inner.removeChildren();
    this._inner.addChild(this._gfx);
    this._gfx.clear();

    this._sprite = null;

    if (this._piece.kind === 'wild') {
      this._drawWildBall(this._gfx);
      this._drawImageSprite('subpkg_assets/images/special_wild.png', drawVersion);
    } else if (this._piece.kind === 'block') {
      this._drawBlock(this._gfx);
      this._drawImageSprite('subpkg_assets/images/special_block.png', drawVersion);
      if (this._piece.layers > 1) {
        this._addLayerBadge(this._piece.layers, 'block');
      }
    } else {
      const color = getPieceColor(this._piece);
      if (color === null) return;
      const tex = BallSprite.useTextures
        ? ((BallSprite.useWorkshopBeads ? getWorkshopBeadTexture(color) : null) ?? getOrbTexture(color))
        : null;
      if (tex) {
        this._drawOrbSprite(tex);
      } else {
        this._drawGlassBall(this._gfx);
      }
      if (this._piece.kind === 'frozen') {
        this._drawFrozenOverlay(this._gfx);
        this._drawImageSprite('subpkg_assets/images/special_frozen_overlay.png', drawVersion);
      } else if (this._piece.kind === 'chain') {
        this._drawChainOverlay(this._gfx, this._piece.layers);
        this._drawImageSprite('subpkg_assets/images/special_chain_overlay.png', drawVersion);
        if (this._piece.layers > 1) {
          this._addLayerBadge(this._piece.layers, 'chain');
        }
      } else if (this._piece.kind === 'bomb') {
        this._drawBombBadgeSprite(drawVersion);
      }
    }
  }

  /** Use the orb image texture with subtle ground contact shadow for crisp board separation */
  private _drawOrbSprite(tex: PIXI.Texture): void {
    const r = this._radius;

    // Grounding contact shadow so light-colored orbs (yellow/cyan) pop cleanly on bright tiles
    this._gfx.beginFill(0x162447, 0.24);
    this._gfx.drawEllipse(0, r * 0.68, r * 0.74, r * 0.28);
    this._gfx.endFill();

    const sprite = new PIXI.Sprite(tex);
    const displaySize = r * 2;
    sprite.width = displaySize;
    sprite.height = displaySize;
    sprite.anchor.set(0.5, 0.5);
    this._inner.addChild(sprite);
    this._sprite = sprite;

    this._redrawSelectRing();
  }

  private _redrawSelectRing(): void {
    const r = this._radius;
    const color = getPieceColor(this._piece);
    const palette = color === null ? null : BALL_PALETTE[color];
    const ringColor = palette ? palette[0] : 0xFDE047;
    this._selectRing.clear();
    this._selectRing.beginFill(ringColor, 0.18);
    this._selectRing.drawCircle(0, 0, r * 1.12);
    this._selectRing.endFill();
    this._selectRing.lineStyle(3.5, 0xFFFFFF, 0.92);
    this._selectRing.drawCircle(0, 0, r * 1.05);
    this._selectRing.lineStyle(2, ringColor, 0.95);
    this._selectRing.drawCircle(0, 0, r * 1.13);
    this._selectRing.lineStyle(0);
  }

  private _drawImageSprite(path: string, drawVersion: number): void {
    const r = this._radius;
    addImageSprite(this._inner, path, (sprite) => {
      if (drawVersion !== this._drawVersion || this.destroyed) {
        sprite.visible = false;
        sprite.renderable = false;
        return;
      }
      sprite.width = r * 2.12;
      sprite.height = r * 2.12;
      sprite.anchor.set(0.5, 0.5);
    });
  }

  /** Crisp top-layer reinforcement badge (`×2`) for 2-layer gold chains & armored stones */
  private _addLayerBadge(layers: number, kind: 'chain' | 'block'): void {
    const r = this._radius;
    const badge = new PIXI.Container();
    badge.zIndex = 20;

    const rim = new PIXI.Graphics();
    if (kind === 'block') {
      // Bright steel double-armor frame around reinforced block
      rim.lineStyle(3, 0xE2E8F0, 0.92);
      rim.drawRoundedRect(-r * 0.88, -r * 0.82, r * 1.76, r * 1.64, r * 0.24);
      rim.lineStyle(1.5, 0x334155, 0.85);
      rim.drawRoundedRect(-r * 0.95, -r * 0.89, r * 1.90, r * 1.78, r * 0.26);
    } else {
      // Crossed secondary bright-gold chain highlight on top of chain sprite
      rim.lineStyle(3.5, 0xFDE047, 0.92);
      rim.moveTo(-r * 0.66, -r * 0.60);
      rim.lineTo(r * 0.66, r * 0.60);
      rim.moveTo(r * 0.66, -r * 0.60);
      rim.lineTo(-r * 0.66, r * 0.60);
    }
    badge.addChild(rim);

    const pillR = Math.max(10, Math.round(r * 0.38));
    const px = r * 0.56;
    const py = -r * 0.54;
    const pill = new PIXI.Graphics();
    pill.lineStyle(2, 0xFFFFFF, 0.98);
    pill.beginFill(kind === 'chain' ? 0xEA580C : 0x334155, 0.96);
    pill.drawCircle(px, py, pillR);
    pill.endFill();
    badge.addChild(pill);

    const label = new PIXI.Text(`×${layers}`, new PIXI.TextStyle({
      fontSize: Math.max(11, Math.round(r * 0.42)),
      fill: 0xFFFFFF,
      fontWeight: 'bold',
      fontFamily: 'Arial',
    }));
    label.anchor.set(0.5, 0.5);
    label.x = px;
    label.y = py;
    badge.addChild(label);

    this._inner.addChild(badge);
  }

  private _drawBombBadgeSprite(drawVersion: number): void {
    const r = this._radius;
    addImageSprite(this._inner, 'subpkg_assets/images/special_bomb.png', (sprite) => {
      if (drawVersion !== this._drawVersion || this.destroyed) {
        sprite.visible = false;
        sprite.renderable = false;
        return;
      }
      sprite.width = r * 1.22;
      sprite.height = r * 1.22;
      sprite.anchor.set(0.5, 0.5);
      sprite.position.set(r * 0.4, r * 0.38);
    });
  }

  /** Fallback: glass marble rendering with multi-layer shading */
  private _drawGlassBall(g: PIXI.Graphics): void {
    const r = this._radius;
    const color = getPieceColor(this._piece);
    const palette = color === null ? null : BALL_PALETTE[color];
    if (!palette) return;
    const [main, hi, shadow] = palette;

    g.beginFill(0x000000, 0.2);
    g.drawEllipse(1.5, r * 0.2, r * 0.85, r * 0.35);
    g.endFill();

    g.beginFill(shadow, 0.6);
    g.drawCircle(0, 0, r);
    g.endFill();

    g.beginFill(main);
    g.drawCircle(0, -r * 0.05, r * 0.92);
    g.endFill();

    g.beginFill(hi, 0.45);
    g.drawEllipse(0, -r * 0.25, r * 0.75, r * 0.55);
    g.endFill();

    g.beginFill(0xFFFFFF, 0.65);
    g.drawEllipse(-r * 0.2, -r * 0.3, r * 0.32, r * 0.2);
    g.endFill();

    g.beginFill(0xFFFFFF, 0.85);
    g.drawEllipse(-r * 0.22, -r * 0.35, r * 0.12, r * 0.08);
    g.endFill();

    g.beginFill(0xFFFFFF, 0.12);
    g.drawEllipse(r * 0.1, r * 0.35, r * 0.4, r * 0.15);
    g.endFill();

    g.beginFill(shadow, 0.15);
    g.drawCircle(0, r * 0.08, r * 0.5);
    g.endFill();
  }

  private _drawWildBall(g: PIXI.Graphics): void {
    const r = this._radius;

    g.beginFill(0x000000, 0.2);
    g.drawEllipse(1.5, r * 0.2, r * 0.85, r * 0.35);
    g.endFill();

    g.beginFill(0xEEEEEE);
    g.drawCircle(0, 0, r);
    g.endFill();

    const segCount = RAINBOW.length;
    const angleStep = (Math.PI * 2) / segCount;
    for (let i = 0; i < segCount; i++) {
      g.beginFill(RAINBOW[i][0], 0.7);
      g.moveTo(0, 0);
      g.arc(0, 0, r * 0.92, angleStep * i - Math.PI / 2, angleStep * (i + 1) - Math.PI / 2);
      g.lineTo(0, 0);
      g.endFill();
    }

    g.beginFill(0xFFFFFF, 0.5);
    g.drawCircle(0, 0, r * 0.45);
    g.endFill();

    g.beginFill(0xFFFFFF, 0.7);
    g.drawEllipse(-r * 0.2, -r * 0.3, r * 0.3, r * 0.18);
    g.endFill();

    g.beginFill(0xFFFFFF, 0.9);
    g.drawEllipse(-r * 0.22, -r * 0.35, r * 0.1, r * 0.06);
    g.endFill();

    g.beginFill(0xFFFFFF, 0.95);
    g.drawCircle(0, 0, r * 0.12);
    g.endFill();
  }

  private _drawBombBall(g: PIXI.Graphics): void {
    const r = this._radius;

    g.beginFill(0x000000, 0.2);
    g.drawEllipse(1.5, r * 0.2, r * 0.85, r * 0.35);
    g.endFill();

    g.beginFill(0x1A1A2E);
    g.drawCircle(0, 0, r);
    g.endFill();

    g.beginFill(0xC0392B, 0.35);
    g.drawCircle(0, r * 0.05, r * 0.8);
    g.endFill();

    g.beginFill(0xE67E22, 0.5);
    g.drawCircle(0, 0, r * 0.5);
    g.endFill();

    g.beginFill(0xF39C12, 0.8);
    g.drawCircle(0, 0, r * 0.22);
    g.endFill();

    g.beginFill(0xFFFFFF, 0.35);
    g.drawEllipse(-r * 0.2, -r * 0.3, r * 0.28, r * 0.16);
    g.endFill();

    g.lineStyle(2.5, 0x95A5A6);
    g.moveTo(r * 0.35, -r * 0.4);
    g.bezierCurveTo(r * 0.5, -r * 0.6, r * 0.6, -r * 0.55, r * 0.7, -r * 0.7);
    g.lineStyle(0);

    g.beginFill(0xFFD700, 0.9);
    g.drawCircle(r * 0.7, -r * 0.7, 3);
    g.endFill();
    g.beginFill(0xFFFFFF, 0.6);
    g.drawCircle(r * 0.7, -r * 0.72, 1.5);
    g.endFill();
  }

  private _drawFrozenOverlay(g: PIXI.Graphics): void {
    const r = this._radius;
    g.beginFill(0xCFFAFE, 0.42);
    g.drawCircle(0, 0, r * 1.04);
    g.endFill();
    g.lineStyle(3, 0xE0F7FF, 0.9);
    g.drawCircle(0, 0, r * 0.96);
    g.lineStyle(2, 0x73D7FF, 0.75);
    g.moveTo(-r * 0.55, -r * 0.2);
    g.lineTo(r * 0.45, -r * 0.62);
    g.moveTo(-r * 0.35, r * 0.42);
    g.lineTo(r * 0.55, r * 0.12);
    g.lineStyle(0);
  }

  private _drawChainOverlay(g: PIXI.Graphics, layers: 1 | 2): void {
    const r = this._radius;
    g.lineStyle(5, 0xFFE082, 0.95);
    g.moveTo(-r * 0.78, -r * 0.28);
    g.lineTo(r * 0.78, r * 0.28);
    if (layers > 1) {
      g.moveTo(r * 0.78, -r * 0.28);
      g.lineTo(-r * 0.78, r * 0.28);
    }
    g.lineStyle(2, 0x8A4B00, 0.95);
    g.drawCircle(0, 0, r * 0.34);
    g.lineStyle(0);
  }

  private _drawBlock(g: PIXI.Graphics): void {
    const r = this._radius;
    g.beginFill(0x000000, 0.22);
    g.drawEllipse(1.5, r * 0.22, r * 0.82, r * 0.34);
    g.endFill();
    g.beginFill(0x7B8798);
    g.drawRoundedRect(-r * 0.86, -r * 0.74, r * 1.72, r * 1.48, r * 0.22);
    g.endFill();
    g.beginFill(0xB6C2D2, 0.72);
    g.drawRoundedRect(-r * 0.72, -r * 0.63, r * 1.44, r * 0.58, r * 0.18);
    g.endFill();
    g.lineStyle(3, 0x506070, 0.9);
    g.drawRoundedRect(-r * 0.86, -r * 0.74, r * 1.72, r * 1.48, r * 0.22);
    g.lineStyle(0);
  }

  setSelected(selected: boolean): void {
    if (this._selected === selected) return;
    this._selected = selected;

    if (this._bounceTween) {
      TweenManager.cancel(this._bounceTween);
      this._bounceTween = null;
    }

    if (selected) {
      this._redrawSelectRing();
      this._selectRing.visible = true;
      this._startBounce();
    } else {
      this._selectRing.visible = false;
      this._inner.y = 0;
    }
  }

  private _startBounce(): void {
    const bounce = () => {
      if (!this._selected) return;
      this._bounceTween = TweenManager.to({
        target: this._inner,
        props: { y: -6 },
        duration: 0.3,
        ease: Ease.easeOutQuad,
        onComplete: () => {
          if (!this._selected) return;
          this._bounceTween = TweenManager.to({
            target: this._inner,
            props: { y: 0 },
            duration: 0.3,
            ease: Ease.easeInQuad,
            onComplete: bounce,
          });
        },
      });
    };
    bounce();
  }

  animateAppear(): void {
    this.scale.set(0, 0);
    this.alpha = 0;
    TweenManager.to({
      target: this.scale,
      props: { x: 1, y: 1 },
      duration: 0.25,
      ease: Ease.easeOutBack,
    });
    TweenManager.to({
      target: this,
      props: { alpha: 1 },
      duration: 0.2,
    });
  }

  animateEliminate(onComplete?: () => void): void {
    TweenManager.to({
      target: this.scale,
      props: { x: 1.12, y: 1.12 },
      duration: 0.08,
      ease: Ease.easeOutQuad,
      onComplete: () => {
        TweenManager.to({
          target: this.scale,
          props: { x: 0.08, y: 0.08 },
          duration: 0.18,
          ease: Ease.easeInQuad,
        });
      },
    });
    TweenManager.to({
      target: this,
      props: { alpha: 0 },
      duration: 0.18,
      delay: 0.08,
      ease: Ease.easeInQuad,
      onComplete,
    });
  }

  animateExplode(onComplete?: () => void): void {
    TweenManager.to({
      target: this.scale,
      props: { x: 2.0, y: 2.0 },
      duration: 0.2,
      ease: Ease.easeOutQuad,
      onComplete: () => {
        TweenManager.to({
          target: this,
          props: { alpha: 0 },
          duration: 0.15,
          onComplete: () => {
            TweenManager.to({
              target: this.scale,
              props: { x: 0, y: 0 },
              duration: 0.1,
              onComplete,
            });
          },
        });
      },
    });
  }
}
