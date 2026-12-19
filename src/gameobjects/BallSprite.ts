import * as PIXI from 'pixi.js';
import { BALL_PALETTE } from '@/config/GameConfig';
import { getPieceColor, type Piece } from '@/config/PieceConfig';
import { TweenManager, Ease } from '@/core/TweenManager';
import { getOrbFrameTexture, getOrbPoseScaleMul, hasActiveActionSprites, type OrbPose } from '@/utils/orbLoader';
import { addImageSprite, loadImageTexture } from '@/utils/imageTexture';
import { getHeavyFont } from '@/utils/fontLoader';

const SHADOW_PATH = 'subpkg_assets/images/pieces/contact_shadow.png';
const SOFT_GLOW_PATH = 'subpkg_assets/images/vfx/vfx_soft_glow.png';
const MATCH_STARBURST_PATH = 'subpkg_assets/images/vfx/vfx_match_starburst.png';
const SPARKLE_4PT_PATH = 'subpkg_assets/images/vfx/vfx_sparkle_4pt.png';
const WILD_ACTION_PATH = 'subpkg_assets/images/pieces/special_wild_action.png';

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
  private _selectGlowLayer: PIXI.Container;
  private _selectGlowSprite: PIXI.Sprite | null = null;
  private _vfxBehindLayer: PIXI.Container;
  private _inner: PIXI.Container;
  private _vfxFrontLayer: PIXI.Container;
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

    // Layer 1: Independent grounded Contact AO shadow (stays pinned to tile floor when piece hops!)
    this._shadowLayer = new PIXI.Container();
    this._shadowLayer.visible = showShadow;
    this.addChild(this._shadowLayer);
    this._shadowFallback = new PIXI.Graphics();
    this._shadowLayer.addChild(this._shadowFallback);
    if (showShadow) {
      this._initContactShadow();
    }

    // Layer 2: Soft feathered optical warmth on tile surface when selected (ZERO harsh vector ring!)
    this._selectGlowLayer = new PIXI.Container();
    this._selectGlowLayer.visible = false;
    this.addChild(this._selectGlowLayer);
    this._initSelectGlow();

    // Layer 3: Behind-toy radiant burst (prototype golden starburst during match anticipation / arrival flash)
    this._vfxBehindLayer = new PIXI.Container();
    this.addChild(this._vfxBehindLayer);

    // Layer 4: Elevated 3D-baked piece body (hops/squashes independently of grounded shadow)
    this._inner = new PIXI.Container();
    this.addChild(this._inner);

    // Layer 5: Front sparkle glints (4-point diamond stars twinkling over toy rim)
    this._vfxFrontLayer = new PIXI.Container();
    this.addChild(this._vfxFrontLayer);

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

  /** Switch sprite frame (front / tilt_l / tilt_r / expressive action) with exact constant-PPU ground lock! */
  setTiltPose(pose: OrbPose): void {
    if (this._pose === pose) return;
    this._pose = pose;
    if (!this._sprite) return;
    const color = getPieceColor(this._piece);
    if (color === null) return;
    const tex = getOrbFrameTexture(color, pose);
    if (!tex) return;
    this._sprite.texture = tex;
    this._applyOrbSpriteSize(this._sprite, pose);
  }

  private _applyOrbSpriteSize(sprite: PIXI.Sprite, pose: OrbPose): void {
    const r = this._radius;
    const mul = getOrbPoseScaleMul(pose);
    if (this._grounded3D) {
      // Constant-PPU mapping: 192px base uses anchor.y=0.84; 224px expanded action cell (+16px pad each side)
      // maps the EXACT same tabletop ground pixel to (16 + 192*0.84)/224 = 0.7914 so flared wings/arms expand OUTWARD!
      const baseSize = r * 2.30;
      const displaySize = baseSize * mul;
      sprite.width = displaySize;
      sprite.height = displaySize;
      const anchorY = mul > 1.01 ? (0.5 * (mul - 1) + 0.84) / mul : 0.84;
      sprite.anchor.set(0.5, anchorY);
      sprite.y = r * 0.60;
    } else {
      const displaySize = r * 2.08 * mul;
      sprite.width = displaySize;
      sprite.height = displaySize;
      sprite.anchor.set(0.5, 0.5);
    }
  }

  /** Adjust vertical hop elevation with synchronized 3D ground shadow response */
  setLiftHeight(liftPx: number): void {
    const clamped = Math.max(0, liftPx);
    this._inner.y = -clamped;
    const t = Math.min(1, clamped / 24);
    this._shadowLayer.scale.set(1 - t * 0.28, 1 - t * 0.28);
    this._shadowLayer.alpha = 1 - t * 0.48;
  }

  /** Tactile damped head-shake refusal when a path is blocked (replaces harsh red board flashes!). */
  animateRejectShake(): void {
    TweenManager.cancelTarget(this._inner);
    const seq = { p: 0 };
    this._inner.x = 0;
    TweenManager.to({
      target: seq,
      props: { p: 1 },
      duration: 0.28,
      ease: Ease.linear,
      onUpdate: () => {
        if (this.destroyed) return;
        const damp = 1 - seq.p;
        this._inner.x = Math.sin(seq.p * Math.PI * 5) * 9 * damp;
        const sq = Math.sin(seq.p * Math.PI * 2) * 0.08 * damp;
        this._inner.scale.set(1 + sq, 1 - sq);
      },
      onComplete: () => {
        if (!this.destroyed) {
          this._inner.x = 0;
          this._inner.scale.set(1, 1);
        }
      },
    });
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
    } else if (this._piece.kind === 'rocket') {
      const path = this._piece.axis === 'h'
        ? 'subpkg_assets/images/pieces/special_rocket_h.png'
        : 'subpkg_assets/images/pieces/special_rocket_v.png';
      this._drawImageSprite(path, drawVersion, 2.32);
    } else if (this._piece.kind === 'block') {
      this._drawBlock(this._gfx);
      const path = this._piece.layers > 1
        ? 'subpkg_assets/images/pieces/special_block_2.png'
        : 'subpkg_assets/images/pieces/special_block.png';
      this._drawImageSprite(path, drawVersion, 2.28);
    } else if (this._piece.kind === 'mystery') {
      this._drawImageSprite('subpkg_assets/images/pieces/special_mystery_box.png', drawVersion, 2.28);
    } else if (this._piece.kind === 'pillar') {
      this._drawImageSprite('subpkg_assets/images/pieces/special_pillar.png', drawVersion, 2.34);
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
    const sprite = new PIXI.Sprite(tex);
    this._applyOrbSpriteSize(sprite, 'front');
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

  /** Soft feathered floor spotlight under selected piece (zero vector stroke line!). */
  private _initSelectGlow(): void {
    const r = this._radius;
    loadImageTexture(SOFT_GLOW_PATH).then((tex) => {
      if (!tex || this.destroyed) return;
      const warm = new PIXI.Sprite(tex);
      warm.anchor.set(0.5, 0.5);
      warm.blendMode = PIXI.BLEND_MODES.NORMAL;
      warm.tint = 0xFFD966;
      warm.width = r * 2.45;
      warm.height = this._grounded3D ? r * 1.42 : r * 2.15;
      warm.y = this._grounded3D ? r * 0.62 : 0;
      warm.alpha = 0.52;
      this._selectGlowLayer.addChild(warm);

      const sp = new PIXI.Sprite(tex);
      sp.anchor.set(0.5, 0.5);
      sp.blendMode = PIXI.BLEND_MODES.ADD;
      sp.width = r * 2.55;
      sp.height = this._grounded3D ? r * 1.48 : r * 2.20;
      sp.y = this._grounded3D ? r * 0.62 : 0;
      sp.alpha = 0.66;
      this._selectGlowLayer.addChild(sp);
      this._selectGlowSprite = sp;
    });
  }

  private _redrawSelectRing(): void {
    // Intentionally soft optical glow only (no harsh vector circle outline!)
    if (this._selectGlowSprite) {
      this._selectGlowSprite.alpha = 0.62;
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
    TweenManager.cancelTarget(this._inner.scale);

    if (selected) {
      this._selectGlowLayer.visible = true;
      // Instant tactile squash-pop anticipation on tap before upbeat bouncy loop!
      this._inner.scale.set(1.18, 0.82);
      TweenManager.to({
        target: this._inner.scale,
        props: { x: 1.04, y: 1.04 },
        duration: 0.11,
        ease: Ease.easeOutBack,
        onComplete: () => {
          if (this._selected && !this.destroyed) {
            this._startBounce();
          }
        },
      });
    } else {
      this._selectGlowLayer.visible = false;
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
      // Upward stretch as toy springs into the air!
      TweenManager.to({
        target: this._inner.scale,
        props: { x: 0.96, y: 1.10 },
        duration: 0.21,
        ease: Ease.easeOutQuad,
      });
      const state = { lift: 0 };
      this._bounceTween = TweenManager.to({
        target: state,
        props: { lift: 16 },
        duration: 0.22,
        ease: Ease.easeOutQuad,
        onUpdate: () => this.setLiftHeight(state.lift),
        onComplete: () => {
          if (!this._selected || this.destroyed) return;
          TweenManager.to({
            target: this._inner.scale,
            props: { x: 1.04, y: 0.97 },
            duration: 0.18,
            ease: Ease.easeInQuad,
          });
          this._bounceTween = TweenManager.to({
            target: state,
            props: { lift: 0 },
            duration: 0.20,
            ease: Ease.easeInQuad,
            onUpdate: () => this.setLiftHeight(state.lift),
            onComplete: () => {
              if (!this._selected || this.destroyed) return;
              // Cute soft landing cushion squash right as toy kisses the tile!
              this._inner.scale.set(1.12, 0.88);
              TweenManager.to({
                target: this._inner.scale,
                props: { x: 1.0, y: 1.0 },
                duration: 0.09,
                ease: Ease.easeOutQuad,
                onComplete: step,
              });
            },
          });
        },
      });
    };
    step();
  }

  /**
   * Prototype 5-in-a-Row Match Anticipation Ceremony:
   * - Cascades left-to-right across the matched row (waveIndex * 30ms)
   * - Triggers each character's signature expressive celebration frame (penguin flapping wings,
   *   duck quacking & flaring wings, dino raising short arms, cat lucky-paw wave, seal clapping,
   *   star cube glowing smile, imp big fang laugh) + character-specific rock/wiggle/bounce choreography!
   * - Blooms a dual-pass warm golden starburst + twinkling 4-point diamond stars right behind & around it!
   */
  animateMatchCharge(durationSec = 0.46, waveIndex = 0): void {
    this.setSelected(false);
    this.setTiltPose('front');
    const r = this._radius;
    const color = getPieceColor(this._piece);
    const waveDelay = Math.min(0.12, waveIndex * 0.028);
    const activeDur = Math.max(0.18, durationSec - waveDelay);

    // 1. Character-specific celebration action choreography (keyframe toggle + personality motion!)
    const startCharacterCelebration = () => {
      if (this.destroyed) return;
      TweenManager.cancelTarget(this._inner.scale);
      TweenManager.cancelTarget(this._inner);

      // Wild Rainbow Star ball: swap to glowing star celebration frame!
      if (this._piece.kind === 'wild') {
        loadImageTexture(WILD_ACTION_PATH).then((tex) => {
          if (!tex || this.destroyed) return;
          const sp = new PIXI.Sprite(tex);
          const mul = 224 / 192;
          const sz = r * (this._grounded3D ? 2.26 : 2.08) * mul;
          sp.width = sz;
          sp.height = sz;
          const anchorY = this._grounded3D ? (0.5 * (mul - 1) + 0.84) / mul : 0.5;
          sp.anchor.set(0.5, anchorY);
          sp.y = this._grounded3D ? r * 0.60 : 0;
          this._inner.addChild(sp);
        });
      }

      const useActionFrame = hasActiveActionSprites() && color !== null;
      const runPoseSequence = (beats: Array<{ pose: OrbPose; at: number }>) => {
        for (const beat of beats) {
          const timer = { _v: 0 };
          TweenManager.to({
            target: timer,
            props: { _v: 1 },
            duration: 0.001,
            delay: beat.at,
            onComplete: () => {
              if (!this.destroyed) this.setTiltPose(beat.pose);
            },
          });
        }
      };

      const runWiggle = (angles: number[], stepDur: number) => {
        let idx = 0;
        const next = () => {
          if (this.destroyed || idx >= angles.length) return;
          const rot = angles[idx++];
          TweenManager.to({
            target: this._inner,
            props: { rotation: rot },
            duration: stepDur,
            ease: Ease.easeInOutQuad,
            onComplete: next,
          });
        };
        next();
      };

      const runLift = (peakLift: number, upDur: number, downLift = 4) => {
        const liftState = { lift: 0 };
        TweenManager.to({
          target: liftState,
          props: { lift: peakLift },
          duration: upDur,
          ease: Ease.easeOutQuad,
          onUpdate: () => {
            if (!this.destroyed) this.setLiftHeight(liftState.lift);
          },
          onComplete: () => {
            if (this.destroyed) return;
            TweenManager.to({
              target: liftState,
              props: { lift: downLift },
              duration: upDur * 0.85,
              ease: Ease.easeInOutQuad,
              onUpdate: () => {
                if (!this.destroyed) this.setLiftHeight(liftState.lift);
              },
            });
          },
        });
      };

      if (color === 2) {
        // 🐧 Blue Penguin: Flaps BOTH wings UP/DOWN twice + brisk playful waddle sway!
        if (useActionFrame) {
          runPoseSequence([
            { pose: 'action', at: 0.0 },
            { pose: 'front', at: 0.14 },
            { pose: 'action', at: 0.24 },
          ]);
        } else {
          runPoseSequence([
            { pose: 'tilt_l', at: 0.0 },
            { pose: 'tilt_r', at: 0.13 },
            { pose: 'tilt_l', at: 0.26 },
          ]);
        }
        TweenManager.to({
          target: this._inner.scale,
          props: { x: 1.24, y: 1.24 },
          duration: 0.15,
          ease: Ease.easeOutBack,
        });
        runWiggle([-0.16, 0.16, -0.13, 0.10], 0.095);
        runLift(12, 0.16, 6);
      } else if (color === 1) {
        // 🐤 Yellow Duck: Opens beak quacking + flares wings twice with upbeat cheerful bob!
        if (useActionFrame) {
          runPoseSequence([
            { pose: 'action', at: 0.0 },
            { pose: 'front', at: 0.15 },
            { pose: 'action', at: 0.25 },
          ]);
        }
        this._inner.scale.set(1.16, 0.90);
        TweenManager.to({
          target: this._inner.scale,
          props: { x: 1.26, y: 1.22 },
          duration: 0.13,
          ease: Ease.easeOutBack,
          onComplete: () => {
            if (this.destroyed) return;
            TweenManager.to({
              target: this._inner.scale,
              props: { x: 1.20, y: 1.29 },
              duration: 0.12,
              ease: Ease.easeInOutQuad,
              onComplete: () => {
                if (!this.destroyed) {
                  TweenManager.to({ target: this._inner.scale, props: { x: 1.26, y: 1.24 }, duration: 0.11 });
                }
              },
            });
          },
        });
        runWiggle([-0.11, 0.12, -0.08], 0.11);
        runLift(10, 0.15, 6);
      } else if (color === 0) {
        // 😈 Red Imp: Huge delighted fang laugh + rapid mischievous power shiver!
        if (useActionFrame) {
          runPoseSequence([{ pose: 'action', at: 0.0 }]);
        }
        TweenManager.to({
          target: this._inner.scale,
          props: { x: 1.27, y: 1.25 },
          duration: 0.15,
          ease: Ease.easeOutBack,
        });
        runWiggle([-0.13, 0.13, -0.10, 0.10, -0.05], 0.072);
        runLift(9, 0.16, 5);
      } else if (color === 3) {
        // 🦖 Green Dino: Raises both short arms cheering + chunky happy stomp hop!
        if (useActionFrame) {
          runPoseSequence([
            { pose: 'action', at: 0.0 },
            { pose: 'front', at: 0.16 },
            { pose: 'action', at: 0.24 },
          ]);
        }
        TweenManager.to({
          target: this._inner.scale,
          props: { x: 1.18, y: 1.30 },
          duration: 0.14,
          ease: Ease.easeOutQuad,
          onComplete: () => {
            if (this.destroyed) return;
            TweenManager.to({
              target: this._inner.scale,
              props: { x: 1.30, y: 1.16 },
              duration: 0.11,
              ease: Ease.easeOutQuad,
              onComplete: () => {
                if (!this.destroyed) {
                  TweenManager.to({
                    target: this._inner.scale,
                    props: { x: 1.24, y: 1.24 },
                    duration: 0.12,
                    ease: Ease.easeOutBack,
                  });
                }
              },
            });
          },
        });
        runWiggle([-0.08, 0.08, 0], 0.11);
        runLift(14, 0.14, 4);
      } else if (color === 4) {
        // The purple jelly block smiles as the star lights up.
        if (useActionFrame) {
          runPoseSequence([{ pose: 'action', at: 0.0 }]);
        }
        TweenManager.to({
          target: this._inner.scale,
          props: { x: 1.31, y: 1.12 },
          duration: 0.12,
          ease: Ease.easeOutQuad,
          onComplete: () => {
            if (this.destroyed) return;
            TweenManager.to({
              target: this._inner.scale,
              props: { x: 1.15, y: 1.30 },
              duration: 0.12,
              ease: Ease.easeInOutQuad,
              onComplete: () => {
                if (!this.destroyed) {
                  TweenManager.to({
                    target: this._inner.scale,
                    props: { x: 1.25, y: 1.22 },
                    duration: 0.12,
                    ease: Ease.easeOutBack,
                  });
                }
              },
            });
          },
        });
        runWiggle([-0.10, 0.10, -0.06], 0.11);
        runLift(8, 0.16, 5);
      } else if (color === 5) {
        // 🐱 Orange Cat: Double lucky-cat paws raised cheering + cute playful head-tilt wave!
        if (useActionFrame) {
          runPoseSequence([
            { pose: 'action', at: 0.0 },
            { pose: 'front', at: 0.16 },
            { pose: 'action', at: 0.25 },
          ]);
        }
        TweenManager.to({
          target: this._inner.scale,
          props: { x: 1.25, y: 1.25 },
          duration: 0.15,
          ease: Ease.easeOutBack,
        });
        runWiggle([-0.15, 0.15, -0.10, 0.06], 0.095);
        runLift(12, 0.15, 6);
      } else if (color === 6) {
        // 🦭 Cyan Seal: Rapid cute double-flipper clap (3 beats!) + chubby side wiggle!
        if (useActionFrame) {
          runPoseSequence([
            { pose: 'action', at: 0.0 },
            { pose: 'front', at: 0.11 },
            { pose: 'action', at: 0.19 },
            { pose: 'front', at: 0.28 },
            { pose: 'action', at: 0.34 },
          ]);
        }
        TweenManager.to({
          target: this._inner.scale,
          props: { x: 1.26, y: 1.22 },
          duration: 0.14,
          ease: Ease.easeOutBack,
        });
        runWiggle([-0.13, 0.13, -0.11, 0.09], 0.092);
        runLift(10, 0.15, 5);
      } else {
        // Wild / Crystal / Harbor fallback: triumphant swell + joyful sway!
        TweenManager.to({
          target: this._inner.scale,
          props: { x: 1.25, y: 1.25 },
          duration: Math.min(0.18, activeDur * 0.55),
          ease: Ease.easeOutBack,
        });
        runWiggle([-0.12, 0.12, -0.06], 0.10);
        runLift(10, 0.16, 5);
      }
    };

    if (waveDelay > 0.002) {
      const wait = { _v: 0 };
      TweenManager.to({
        target: wait,
        props: { _v: 1 },
        duration: 0.001,
        delay: waveDelay,
        onComplete: startCharacterCelebration,
      });
    } else {
      startCharacterCelebration();
    }

    // 2. Dual-pass golden starburst bloom right behind the swollen toy (1:1 prototype glowing ducks!
    //    Bright-arena dual-pass: warm honey-gold NORMAL base under luminous ADD glow so sunbeams
    //    never wash out to pure white over cream tiles!)
    loadImageTexture(MATCH_STARBURST_PATH).then((tex) => {
      if (!tex || this.destroyed) return;
      const targetSz = r * 4.35;

      const warmBase = new PIXI.Sprite(tex);
      warmBase.anchor.set(0.5, 0.5);
      warmBase.blendMode = PIXI.BLEND_MODES.NORMAL;
      warmBase.tint = 0xFFD038;
      warmBase.y = this._grounded3D ? -r * 0.14 : 0;
      warmBase.width = targetSz * 0.45;
      warmBase.height = targetSz * 0.45;
      warmBase.alpha = 0;
      this._vfxBehindLayer.addChild(warmBase);

      TweenManager.to({
        target: warmBase,
        props: { width: targetSz, height: targetSz, alpha: 0.80, rotation: 0.45 },
        duration: activeDur * 0.78,
        delay: waveDelay,
        ease: Ease.easeOutBack,
      });

      const burst = new PIXI.Sprite(tex);
      burst.anchor.set(0.5, 0.5);
      burst.blendMode = PIXI.BLEND_MODES.ADD;
      burst.y = this._grounded3D ? -r * 0.14 : 0;
      burst.width = targetSz * 0.42;
      burst.height = targetSz * 0.42;
      burst.alpha = 0;
      this._vfxBehindLayer.addChild(burst);

      TweenManager.to({
        target: burst,
        props: { width: targetSz * 0.96, height: targetSz * 0.96, alpha: 0.90, rotation: -0.32 },
        duration: activeDur * 0.78,
        delay: waveDelay,
        ease: Ease.easeOutBack,
      });
    });

    // 3. Two twinkling 4-point diamond stars hugging the toy's sunny rim!
    loadImageTexture(SPARKLE_4PT_PATH).then((tex) => {
      if (!tex || this.destroyed) return;
      const spots = [
        { x: -r * 0.95, y: -r * 0.82, sz: r * 1.05, delay: waveDelay + 0.02 },
        { x: r * 0.98, y: -r * 0.52, sz: r * 0.88, delay: waveDelay + 0.08 },
      ];
      for (const s of spots) {
        const sp = new PIXI.Sprite(tex);
        sp.anchor.set(0.5, 0.5);
        sp.blendMode = PIXI.BLEND_MODES.ADD;
        sp.x = s.x;
        sp.y = s.y;
        sp.width = 4;
        sp.height = 4;
        sp.alpha = 0;
        this._vfxFrontLayer.addChild(sp);
        TweenManager.to({
          target: sp,
          props: { width: s.sz, height: s.sz, alpha: 1, rotation: 0.4 },
          duration: 0.18,
          delay: s.delay,
          ease: Ease.easeOutBack,
        });
      }
    });
  }

  /**
   * 3x Crisp Attention Shimmer Flashes immediately after a newly spawned toy flies in and lands,
   * making every newly arrived piece unmistakable on a busy board (zero harsh borders!).
   */
  animateNewArrivalAlert(): void {
    const r = this._radius;
    // Elastic arrival squash first
    this.animateLandSquash();

    loadImageTexture(SOFT_GLOW_PATH).then((tex) => {
      if (!tex || this.destroyed) return;
      // Dual-pass golden shimmer (warm NORMAL base + bright ADD glow) so 3 flashes read clearly on cream tiles!
      const haloWrap = new PIXI.Container();
      haloWrap.y = this._grounded3D ? -r * 0.10 : 0;
      haloWrap.alpha = 0;

      const warmBase = new PIXI.Sprite(tex);
      warmBase.anchor.set(0.5, 0.5);
      warmBase.blendMode = PIXI.BLEND_MODES.NORMAL;
      warmBase.tint = 0xFFD24D;
      warmBase.width = r * 3.25;
      warmBase.height = r * 3.25;
      warmBase.alpha = 0.78;
      haloWrap.addChild(warmBase);

      const halo = new PIXI.Sprite(tex);
      halo.anchor.set(0.5, 0.5);
      halo.blendMode = PIXI.BLEND_MODES.ADD;
      halo.width = r * 3.05;
      halo.height = r * 3.05;
      halo.alpha = 0.92;
      haloWrap.addChild(halo);

      this._vfxBehindLayer.addChild(haloWrap);

      // 3 crisp rhythmic attention flashes (~0.21s each)
      let pulseIdx = 0;
      const runPulse = () => {
        if (this.destroyed || pulseIdx >= 3) {
          if (!haloWrap.destroyed) {
            this._vfxBehindLayer.removeChild(haloWrap);
            haloWrap.destroy({ children: true });
          }
          return;
        }
        pulseIdx++;
        // Soft radial bloom + lively scale pulse on the newly arrived toy
        TweenManager.to({
          target: haloWrap,
          props: { alpha: 1 },
          duration: 0.09,
          ease: Ease.easeOutQuad,
          onComplete: () => {
            if (this.destroyed || haloWrap.destroyed) return;
            TweenManager.to({
              target: haloWrap,
              props: { alpha: 0.08 },
              duration: 0.12,
              ease: Ease.easeInQuad,
              onComplete: runPulse,
            });
          },
        });
        if (!this._selected) {
          TweenManager.to({
            target: this._inner.scale,
            props: { x: 1.11, y: 1.11 },
            duration: 0.09,
            ease: Ease.easeOutQuad,
            onComplete: () => {
              if (!this.destroyed && !this._selected) {
                TweenManager.to({
                  target: this._inner.scale,
                  props: { x: 1, y: 1 },
                  duration: 0.11,
                  ease: Ease.easeOutQuad,
                });
              }
            },
          });
        }
      };
      runPulse();
    });

    // Two crisp twinkling 4-pt diamond glints above the newly landed toy's crown
    loadImageTexture(SPARKLE_4PT_PATH).then((tex) => {
      if (!tex || this.destroyed) return;
      const glints = [
        { x: -r * 0.72, y: -r * 0.92, delay: 0.04, sz: r * 0.92 },
        { x: r * 0.76, y: -r * 0.74, delay: 0.24, sz: r * 0.80 },
      ];
      for (const gl of glints) {
        const sp = new PIXI.Sprite(tex);
        sp.anchor.set(0.5, 0.5);
        sp.blendMode = PIXI.BLEND_MODES.ADD;
        sp.x = gl.x;
        sp.y = gl.y;
        sp.width = 4;
        sp.height = 4;
        sp.alpha = 0;
        this._vfxFrontLayer.addChild(sp);
        TweenManager.to({
          target: sp,
          props: { width: gl.sz, height: gl.sz, alpha: 1, rotation: 0.5 },
          duration: 0.16,
          delay: gl.delay,
          ease: Ease.easeOutBack,
          onComplete: () => {
            if (this.destroyed || sp.destroyed) return;
            TweenManager.to({
              target: sp,
              props: { alpha: 0, width: gl.sz * 0.3, height: gl.sz * 0.3 },
              duration: 0.22,
              ease: Ease.easeInQuad,
              onComplete: () => {
                if (!sp.destroyed) {
                  this._vfxFrontLayer.removeChild(sp);
                  sp.destroy();
                }
              },
            });
          },
        });
      }
    });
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
