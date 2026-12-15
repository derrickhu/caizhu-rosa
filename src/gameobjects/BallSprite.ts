import * as PIXI from 'pixi.js';
import { BALL_PALETTE } from '@/config/GameConfig';
import { getPieceColor, type Piece } from '@/config/PieceConfig';
import { TweenManager, Ease } from '@/core/TweenManager';
import { getOrbFrameTexture, type OrbPose } from '@/utils/orbLoader';
import { addImageSprite, loadImageTexture } from '@/utils/imageTexture';
import { getHeavyFont } from '@/utils/fontLoader';

const SHADOW_PATH = 'subpkg_assets/images/pieces/contact_shadow.png';

const RAINBOW: [number, number, number][] = [
  [0xDC3545, 0xFF6B7A, 0x8B0000],
  [0xFFC107, 0xFFE066, 0xB8860B],
  [0x0D6EFD, 0x6EA8FE, 0x003580],
  [0x198754, 0x5DD39E, 0x004D25],
  [0x8B5CF6, 0xB794F6, 0x4C1D95],
];

export class BallSprite extends PIXI.Container {
  static useTextures = true;

  private _shadowLayer: PIXI.Container;
  private _shadowSprite: PIXI.Sprite | null = null;
  private _shadowFallback: PIXI.Graphics;
  private _selectRing: PIXI.Graphics;
  private _inner: PIXI.Container;
  private _gfx: PIXI.Graphics;
  private _sprite: PIXI.Sprite | null = null;
  private _piece: Piece;
  private _radius: number;
  private _selected = false;
  private _bounceTween: any = null;
  private _pose: OrbPose = 'front';
  private _drawVersion = 0;
  private _grounded3D = false;
  private _showShadow = true;

  constructor(piece: Piece, radius: number, grounded3D = false, showShadow = true) {
    super();
    this._piece = piece;
    this._radius = radius;
    this._grounded3D = grounded3D;
    this._showShadow = showShadow;

    // Layer 1: Independent grounded Contact AO shadow (shrinks & softens when piece lifts!)
    this._shadowLayer = new PIXI.Container();
    this._shadowLayer.visible = showShadow;
    this.addChild(this._shadowLayer);
    this._shadowFallback = new PIXI.Graphics();
    this._shadowLayer.addChild(this._shadowFallback);
    if (showShadow) {
      this._initContactShadow();
    }

    // Layer 2: Luminous selection halo under piece
    this._selectRing = new PIXI.Graphics();
    this._selectRing.visible = false;
    this.addChild(this._selectRing);

    // Layer 3: Elevated 3D-baked piece body (hops/squashes independently of grounded shadow)
    this._inner = new PIXI.Container();
    this.addChild(this._inner);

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

  /** Switch real Blender-baked 3D tilt frame while hopping or wobbling */
  setTiltPose(pose: OrbPose): void {
    if (this._pose === pose) return;
    this._pose = pose;
    if (!this._sprite) return;
    const color = getPieceColor(this._piece);
    if (color === null) return;
    const tex = getOrbFrameTexture(color, pose);
    if (tex) this._sprite.texture = tex;
  }

  /** Adjust vertical hop elevation with synchronized 3D ground shadow response */
  setLiftHeight(liftPx: number): void {
    const clamped = Math.max(0, liftPx);
    this._inner.y = -clamped;
    const t = Math.min(1, clamped / 24);
    this._shadowLayer.scale.set(1 - t * 0.28, 1 - t * 0.28);
    this._shadowLayer.alpha = 1 - t * 0.48;
  }

  /** Tactile 3D squash & stretch landing feedback */
  animateLandSquash(): void {
    this.setTiltPose('front');
    this.setLiftHeight(0);
    this._inner.scale.set(1.16, 0.84);
    TweenManager.to({
      target: this._inner.scale,
      props: { x: 1, y: 1 },
      duration: 0.22,
      ease: Ease.easeOutBack,
    });
  }

  private _initContactShadow(): void {
    const r = this._radius;
    this._shadowFallback.clear();
    if (this._grounded3D) {
      // Directional tabletop cast shadow + tight warm AO core right on the perspective tile!
      this._shadowFallback.beginFill(0x203238, 0.36);
      this._shadowFallback.drawEllipse(r * 0.10, r * 0.44, r * 0.88, r * 0.36);
      this._shadowFallback.endFill();
    } else {
      this._shadowFallback.beginFill(0x162A36, 0.24);
      this._shadowFallback.drawEllipse(0, r * 0.56, r * 0.72, r * 0.26);
      this._shadowFallback.endFill();
    }

    loadImageTexture(SHADOW_PATH).then((tex) => {
      if (!tex || this.destroyed) return;
      const sp = new PIXI.Sprite(tex);
      sp.anchor.set(0.5, 0.5);
      if (this._grounded3D) {
        // Pure 3-lobe Gaussian tabletop contact AO + sunlit down-right penumbra centered right under the toy's base!
        sp.width = r * 2.86;
        sp.height = r * 2.34;
        sp.x = r * 0.09;
        sp.y = r * 0.83;
        sp.alpha = 1.0;
      } else {
        sp.width = r * 1.95;
        sp.height = r * 1.65;
        sp.y = r * 0.28;
        sp.alpha = 0.65;
      }
      this._shadowLayer.addChild(sp);
      this._shadowSprite = sp;
      this._shadowFallback.visible = false;
    });
  }

  private _draw(): void {
    const drawVersion = ++this._drawVersion;
    this._inner.removeChildren();
    this._inner.addChild(this._gfx);
    this._gfx.clear();
    this._sprite = null;
    this._pose = 'front';

    if (this._piece.kind === 'wild') {
      this._drawWildBall(this._gfx);
      this._drawImageSprite('subpkg_assets/images/pieces/special_wild.png', drawVersion, 2.08);
    } else if (this._piece.kind === 'block') {
      this._drawBlock(this._gfx);
      this._drawImageSprite('subpkg_assets/images/pieces/special_block.png', drawVersion, 2.08);
    } else {
      const color = getPieceColor(this._piece);
      if (color === null) return;
      const tex = BallSprite.useTextures ? getOrbFrameTexture(color, 'front') : null;
      if (tex) {
        this._drawOrbSprite(tex);
      } else {
        this._drawGlassBall(this._gfx);
      }
      if (this._piece.kind === 'frozen') {
        this._drawImageSprite('subpkg_assets/images/pieces/special_frozen_overlay.png', drawVersion, 2.14);
      } else if (this._piece.kind === 'chain') {
        this._drawImageSprite('subpkg_assets/images/pieces/special_chain_overlay.png', drawVersion, 2.14);
        if (this._piece.layers > 1) {
          this._drawChainLayerBadge();
        }
      } else if (this._piece.kind === 'bomb') {
        this._drawBombBadgeSprite(drawVersion);
      }
    }
    this._redrawSelectRing();
  }

  private _drawOrbSprite(tex: PIXI.Texture): void {
    const r = this._radius;
    const sprite = new PIXI.Sprite(tex);
    if (this._grounded3D) {
      // Plump 3/4-angle toy seated solidly on the tile so its bottom contact shadow breathes naturally below!
      const displaySize = r * 2.30;
      sprite.width = displaySize;
      sprite.height = displaySize;
      sprite.anchor.set(0.5, 0.84);
      sprite.y = r * 0.60;
    } else {
      const displaySize = r * 2.08;
      sprite.width = displaySize;
      sprite.height = displaySize;
      sprite.anchor.set(0.5, 0.5);
    }
    this._inner.addChild(sprite);
    this._sprite = sprite;
  }

  private _drawChainLayerBadge(): void {
    const r = this._radius;
    const badge = new PIXI.Graphics();
    badge.lineStyle(2, 0xFFF7E4, 0.95);
    badge.beginFill(0xD97706, 0.96);
    badge.drawCircle(r * 0.62, -r * 0.58, r * 0.30);
    badge.endFill();
    this._inner.addChild(badge);
    const t = new PIXI.Text('2', new PIXI.TextStyle({
      fontFamily: getHeavyFont(),
      fontSize: Math.max(12, Math.round(r * 0.42)),
      fontWeight: 'bold',
      fill: 0xFFFFFF,
    }));
    t.anchor.set(0.5, 0.5);
    t.position.set(r * 0.62, -r * 0.58);
    this._inner.addChild(t);
  }

  private _redrawSelectRing(): void {
    const r = this._radius;
    const color = getPieceColor(this._piece);
    const palette = color === null ? null : BALL_PALETTE[color];
    const ringColor = palette ? palette[0] : 0xFDE047;
    this._selectRing.clear();
    if (this._grounded3D) {
      // Foreshortened luminous tabletop halo right under the selected 3D toy on the perspective tile!
      this._selectRing.beginFill(0xFFF3A4, 0.34);
      this._selectRing.drawEllipse(0, r * 0.34, r * 1.18, r * 0.72);
      this._selectRing.endFill();
      this._selectRing.lineStyle(4, 0xFFFFFF, 0.96);
      this._selectRing.drawEllipse(0, r * 0.34, r * 1.06, r * 0.62);
      this._selectRing.lineStyle(2.5, ringColor, 0.95);
      this._selectRing.drawEllipse(0, r * 0.34, r * 1.18, r * 0.72);
      this._selectRing.lineStyle(0);
    } else {
      this._selectRing.beginFill(ringColor, 0.22);
      this._selectRing.drawCircle(0, 0, r * 1.16);
      this._selectRing.endFill();
      this._selectRing.lineStyle(4, 0xFFFFFF, 0.96);
      this._selectRing.drawCircle(0, 0, r * 1.08);
      this._selectRing.lineStyle(2.5, ringColor, 0.95);
      this._selectRing.drawCircle(0, 0, r * 1.18);
      this._selectRing.lineStyle(0);
    }
  }

  private _drawImageSprite(path: string, drawVersion: number, scaleMul = 2.12): void {
    const r = this._radius;
    addImageSprite(this._inner, path, (sprite) => {
      if (drawVersion !== this._drawVersion || this.destroyed) {
        sprite.visible = false;
        sprite.renderable = false;
        return;
      }
      if (this._grounded3D) {
        sprite.width = r * Math.max(scaleMul, 2.26);
        sprite.height = r * Math.max(scaleMul, 2.26);
        sprite.anchor.set(0.5, 0.84);
        sprite.y = r * 0.60;
      } else {
        sprite.width = r * scaleMul;
        sprite.height = r * scaleMul;
        sprite.anchor.set(0.5, 0.5);
      }
    });
  }

  private _drawBombBadgeSprite(drawVersion: number): void {
    const r = this._radius;
    addImageSprite(this._inner, 'subpkg_assets/images/pieces/special_bomb.png', (sprite) => {
      if (drawVersion !== this._drawVersion || this.destroyed) {
        sprite.visible = false;
        sprite.renderable = false;
        return;
      }
      sprite.width = r * 1.24;
      sprite.height = r * 1.24;
      sprite.anchor.set(0.5, 0.5);
      sprite.position.set(r * 0.42, r * 0.36);
    });
  }

  private _drawGlassBall(g: PIXI.Graphics): void {
    const r = this._radius;
    const color = getPieceColor(this._piece);
    const palette = color === null ? null : BALL_PALETTE[color];
    if (!palette) return;
    const [main, hi, shadow] = palette;
    g.beginFill(shadow, 0.6);
    g.drawCircle(0, 0, r);
    g.endFill();
    g.beginFill(main);
    g.drawCircle(0, -r * 0.05, r * 0.92);
    g.endFill();
    g.beginFill(hi, 0.45);
    g.drawEllipse(0, -r * 0.25, r * 0.75, r * 0.55);
    g.endFill();
    g.beginFill(0xFFFFFF, 0.75);
    g.drawEllipse(-r * 0.22, -r * 0.32, r * 0.28, r * 0.16);
    g.endFill();
  }

  private _drawWildBall(g: PIXI.Graphics): void {
    const r = this._radius;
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
    g.beginFill(0xFFFFFF, 0.6);
    g.drawCircle(0, 0, r * 0.4);
    g.endFill();
  }

  private _drawBlock(g: PIXI.Graphics): void {
    const r = this._radius;
    g.beginFill(0xB47B44);
    g.drawRoundedRect(-r * 0.86, -r * 0.80, r * 1.72, r * 1.60, r * 0.22);
    g.endFill();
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
      this.setLiftHeight(0);
      this.setTiltPose('front');
      this._inner.scale.set(1, 1);
    }
  }

  private _startBounce(): void {
    let toggle = false;
    const step = () => {
      if (!this._selected || this.destroyed) return;
      toggle = !toggle;
      this.setTiltPose(toggle ? 'tilt_l' : 'tilt_r');
      const state = { lift: 0 };
      this._bounceTween = TweenManager.to({
        target: state,
        props: { lift: 10 },
        duration: 0.26,
        ease: Ease.easeOutQuad,
        onUpdate: () => this.setLiftHeight(state.lift),
        onComplete: () => {
          if (!this._selected || this.destroyed) return;
          this._bounceTween = TweenManager.to({
            target: state,
            props: { lift: 0 },
            duration: 0.26,
            ease: Ease.easeInQuad,
            onUpdate: () => this.setLiftHeight(state.lift),
            onComplete: step,
          });
        },
      });
    };
    step();
  }

  animateAppear(): void {
    this._inner.scale.set(0.1, 0.1);
    this._inner.alpha = 0;
    this._shadowLayer.alpha = 0;
    TweenManager.to({
      target: this._inner.scale,
      props: { x: 1, y: 1 },
      duration: 0.28,
      ease: Ease.easeOutBack,
    });
    TweenManager.to({
      target: this._inner,
      props: { alpha: 1 },
      duration: 0.20,
    });
    TweenManager.to({
      target: this._shadowLayer,
      props: { alpha: 1 },
      duration: 0.24,
    });
  }

  animateEliminate(onComplete?: () => void): void {
    TweenManager.to({
      target: this._inner.scale,
      props: { x: 1.24, y: 1.24 },
      duration: 0.09,
      ease: Ease.easeOutQuad,
      onComplete: () => {
        TweenManager.to({
          target: this._inner.scale,
          props: { x: 0.06, y: 0.06 },
          duration: 0.18,
          ease: Ease.easeInQuad,
        });
      },
    });
    TweenManager.to({
      target: this,
      props: { alpha: 0 },
      duration: 0.18,
      delay: 0.09,
      ease: Ease.easeInQuad,
      onComplete,
    });
  }

  animateExplode(onComplete?: () => void): void {
    TweenManager.to({
      target: this._inner.scale,
      props: { x: 1.85, y: 1.85 },
      duration: 0.18,
      ease: Ease.easeOutQuad,
      onComplete: () => {
        TweenManager.to({
          target: this,
          props: { alpha: 0 },
          duration: 0.14,
          onComplete,
        });
      },
    });
  }
}
