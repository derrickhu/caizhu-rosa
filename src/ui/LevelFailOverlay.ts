import * as PIXI from 'pixi.js';
import { Game } from '@/core/Game';
import { TweenManager, Ease } from '@/core/TweenManager';
import { EventBus } from '@/core/EventBus';
import { Platform } from '@/core/PlatformService';
import { loadImageTexture } from '@/utils/imageTexture';
import { createCandyTextStyle, getHeavyFont } from '@/utils/fontLoader';
import { createModernFloatingCard, createModernPlayButton, createPillSliceBox } from '@/ui/NineSliceUi';

export interface LevelFailShowOptions {
  levelId: number;
  score: number;
  targetScore: number;
  canRevive: boolean;
  onRevive?: () => void;
}

const UI_PREFIX = 'subpkg_assets/images/ui/';

/**
 * Modern 2026 Glossy Toy-Plastic Fail & Revive Overlay (aligned to Parking Jam Flow):
 *   - Clean deep slate-indigo translucent veil + soft coral studio glow (ZERO harsh triangle rays!)
 *   - Top snow-white 3D floating callout pill ("第 N 关")
 *   - Flustered Pixar Dizzy Shiba with 3 orbiting 3D golden stars + sleek modern coral curved ribbon ("差一点点!")
 *   - ONE ultra-clean baked 9-slice snow-white 3D card (ZERO cheap colored borders!):
 *       animated progress bar + soft peach urgency pill + soft mint Ruby Heart revive showcase
 *   - White-rimmed glossy electric-lime 3D "▶ 看广告清盘复活" CTA + crisp blue/white secondary pills
 */
export class LevelFailOverlay extends PIXI.Container {
  private _backdropLayer = new PIXI.Container();
  private _stage = new PIXI.Container();

  private _calloutWrap = new PIXI.Container();
  private _calloutText!: PIXI.Text;

  private _shibaWrap = new PIXI.Container();
  private _shibaHalo: PIXI.Sprite | null = null;
  private _shibaSprite: PIXI.Sprite | null = null;
  private _orbitStars: PIXI.Sprite[] = [];

  private _bannerWrap = new PIXI.Container();

  private _cardWrap = new PIXI.Container();
  private _scoreRatioText!: PIXI.Text;
  private _barFillGfx = new PIXI.Graphics();
  private _barMaxW = 472;
  private _gapText!: PIXI.Text;
  private _reviveHeroLayer = new PIXI.Container();
  private _heartSprite: PIXI.Sprite | null = null;
  private _heartHalo: PIXI.Sprite | null = null;

  private _btnLayer = new PIXI.Container();
  private _primaryBtn: PIXI.Container | null = null;
  private _primarySheen: PIXI.Graphics | null = null;

  private _textures: {
    shiba?: PIXI.Texture | null;
    ribbon?: PIXI.Texture | null;
    heart?: PIXI.Texture | null;
    glow?: PIXI.Texture | null;
    star?: PIXI.Texture | null;
  } = {};

  private _onRevive: (() => void) | null = null;
  private _lastOpts: LevelFailShowOptions | null = null;
  private _clock = 0;
  private _barAnim = { ratio: 0 };

  constructor() {
    super();
    this.visible = false;
    this.eventMode = 'static';
    this._buildTheater();
    this._preloadTextures();
  }

  private _preloadTextures(): void {
    void Promise.all([
      loadImageTexture(`${UI_PREFIX}fail_hero_shiba.png`),
      loadImageTexture(`${UI_PREFIX}ribbon_coral_modern.png`),
      loadImageTexture(`${UI_PREFIX}icon_revive_heart.png`),
      loadImageTexture('subpkg_assets/images/vfx/vfx_soft_glow.png'),
      loadImageTexture('subpkg_assets/images/vfx/fx_star_gold.png'),
    ]).then(([shiba, ribbon, heart, glow, star]) => {
      if (this.destroyed) return;
      this._textures = { shiba, ribbon, heart, glow, star };
      this._attachLoadedHeroArt();
      if (this.visible && this._lastOpts) {
        this._renderReviveBanner(this._lastOpts);
      }
    });
  }

  private _buildTheater(): void {
    const W = Game.logicWidth;
    const H = Game.logicHeight;
    const cx = W / 2;

    // 0. Cohesive deep slate-indigo translucent veil (ZERO harsh triangle rays!)
    const wash = new PIXI.Graphics();
    wash.beginFill(0x162447, 0.84);
    wash.drawRect(0, 0, W, H);
    wash.endFill();
    wash.eventMode = 'static';
    wash.on('pointerdown', (e) => e.stopPropagation());
    this._backdropLayer.addChild(wash);
    this.addChild(this._backdropLayer);

    this._stage.eventMode = 'static';
    this.addChild(this._stage);

    // 1. Top Snow-White 3D Floating Level Pill
    this._calloutWrap.x = cx;
    this._calloutWrap.y = Math.max(Game.safeTop + 72, Math.round(H * 0.092));
    this._stage.addChild(this._calloutWrap);

    const calloutW = 240;
    const calloutH = 52;
    const calloutBg = createPillSliceBox(`${UI_PREFIX}ui_pill_row_white.png`, calloutW, calloutH, 0xF4F8FF);
    calloutBg.x = -calloutW / 2;
    calloutBg.y = -calloutH / 2;
    this._calloutWrap.addChild(calloutBg);

    this._calloutText = new PIXI.Text('', new PIXI.TextStyle({
      fontFamily: getHeavyFont(),
      fontSize: 22,
      fontWeight: 'bold',
      fill: 0x1E3A6E,
    }));
    this._calloutText.anchor.set(0.5, 0.5);
    this._calloutText.y = -1;
    this._calloutWrap.addChild(this._calloutText);

    // 2. Expressive Dizzy Shiba Hero + soft coral studio glow
    this._shibaWrap.x = cx;
    this._shibaWrap.y = Math.round(H * 0.244);
    this._stage.addChild(this._shibaWrap);

    // 3. Sleek Modern Juicy Coral-Rose Curved 3D Ribbon ("差一点点!")
    this._bannerWrap.x = cx;
    this._bannerWrap.y = Math.round(H * 0.382);
    this._stage.addChild(this._bannerWrap);

    const bannerTitle = new PIXI.Text('差一点点!', createCandyTextStyle({
      fontSize: 48,
      fill: '#FFFFFF',
      stroke: 0x88132B,
      strokeThickness: 7,
      shadowColor: 0x4C0519,
      shadowDistance: 2.5,
    }));
    bannerTitle.anchor.set(0.5, 0.5);
    bannerTitle.y = -8;
    this._bannerWrap.addChild(bannerTitle);

    // 4. ONE Ultra-Clean Baked Snow-White 3D Floating Card (ZERO cheap colored borders!)
    this._cardWrap.x = cx;
    this._cardWrap.y = Math.round(H * 0.592);
    this._stage.addChild(this._cardWrap);

    const cardW = Math.min(588, W - 82);
    const cardH = 298;
    this._barMaxW = cardW - 96;

    const cleanCard = createModernFloatingCard(cardW, cardH);
    this._cardWrap.addChild(cleanCard);

    this._scoreRatioText = new PIXI.Text('120 / 135 分', new PIXI.TextStyle({
      fontFamily: getHeavyFont(),
      fontSize: 38,
      fontWeight: 'bold',
      fill: 0x1E3A6E,
    }));
    this._scoreRatioText.anchor.set(0.5, 0.5);
    this._scoreRatioText.y = -100;
    this._cardWrap.addChild(this._scoreRatioText);

    // Clean recessed periwinkle progress trough (zero cheap border!)
    const barTrack = new PIXI.Graphics();
    barTrack.beginFill(0xDCE6F7, 1);
    barTrack.drawRoundedRect(-this._barMaxW / 2, -62, this._barMaxW, 24, 12);
    barTrack.endFill();
    this._cardWrap.addChild(barTrack);

    this._barFillGfx.x = -this._barMaxW / 2;
    this._barFillGfx.y = -62;
    this._cardWrap.addChild(this._barFillGfx);

    // Clean soft coral-peach urgency capsule (zero cheap border!)
    const gapPill = new PIXI.Graphics();
    gapPill.beginFill(0xFFEAE6, 1);
    gapPill.drawRoundedRect(-186, -26, 372, 38, 19);
    gapPill.endFill();
    this._cardWrap.addChild(gapPill);

    this._gapText = new PIXI.Text('', new PIXI.TextStyle({
      fontFamily: getHeavyFont(),
      fontSize: 20,
      fontWeight: 'bold',
      fill: 0xC92A2A,
    }));
    this._gapText.anchor.set(0.5, 0.5);
    this._gapText.y = -7;
    this._cardWrap.addChild(this._gapText);

    // Lower section inside card: Clean Soft-Mint Ruby Heart Revive Showcase
    this._cardWrap.addChild(this._reviveHeroLayer);

    // 5. Modern 3D Action CTAs
    this._btnLayer.x = cx;
    this._btnLayer.y = Math.round(H * 0.798);
    this._stage.addChild(this._btnLayer);
  }

  private _attachLoadedHeroArt(): void {
    if (this._textures.glow && !this._shibaHalo) {
      const halo = new PIXI.Sprite(this._textures.glow);
      halo.anchor.set(0.5, 0.5);
      halo.blendMode = PIXI.BLEND_MODES.ADD;
      halo.width = 470;
      halo.height = 470;
      halo.tint = 0xFF8C7A;
      halo.alpha = 0.46;
      this._shibaWrap.addChildAt(halo, 0);
      this._shibaHalo = halo;
    }
    if (this._textures.shiba && !this._shibaSprite) {
      const sp = new PIXI.Sprite(this._textures.shiba);
      sp.anchor.set(0.5, 0.5);
      sp.width = 278;
      sp.height = 278;
      this._shibaWrap.addChild(sp);
      this._shibaSprite = sp;
    }
    if (this._textures.star && this._orbitStars.length === 0) {
      for (let i = 0; i < 3; i++) {
        const st = new PIXI.Sprite(this._textures.star);
        st.anchor.set(0.5);
        const sz = i === 0 ? 32 : 24;
        st.width = sz;
        st.height = sz;
        this._shibaWrap.addChild(st);
        this._orbitStars.push(st);
      }
    }
    if (this._textures.ribbon && this._bannerWrap.children.length === 1) {
      const sp = new PIXI.Sprite(this._textures.ribbon);
      sp.anchor.set(0.5, 0.5);
      const w = Math.min(516, Game.logicWidth - 110);
      sp.width = w;
      sp.height = w * (this._textures.ribbon.height / Math.max(1, this._textures.ribbon.width));
      this._bannerWrap.addChildAt(sp, 0);
    }
  }

  private _drawProgressBar(ratio: number): void {
    const r = Math.min(1, Math.max(0.04, ratio));
    const fw = Math.round(this._barMaxW * r);
    this._barFillGfx.clear();
    this._barFillGfx.beginFill(r >= 0.78 ? 0xFF5A5F : 0xF59E0B, 1);
    this._barFillGfx.drawRoundedRect(0, 0, fw, 24, 12);
    this._barFillGfx.endFill();
    if (fw > 16) {
      this._barFillGfx.beginFill(0xFFFFFF, 0.42);
      this._barFillGfx.drawRoundedRect(6, 4, fw - 12, 7, 3.5);
      this._barFillGfx.endFill();
    }
  }

  private _renderReviveBanner(opts: LevelFailShowOptions): void {
    this._reviveHeroLayer.removeChildren();
    this._heartSprite = null;
    this._heartHalo = null;

    const cardW = Math.min(588, Game.logicWidth - 82);
    const innerW = cardW - 56;
    // Soft mint-emerald / sky-blue tint block inside the snow-white card (ZERO hard borders!)
    const tray = new PIXI.Graphics();
    tray.beginFill(opts.canRevive ? 0xE6F8EC : 0xEAF2FF, 1);
    tray.drawRoundedRect(-innerW / 2, 24, innerW, 102, 22);
    tray.endFill();
    this._reviveHeroLayer.addChild(tray);

    if (opts.canRevive) {
      if (this._textures.glow) {
        const halo = new PIXI.Sprite(this._textures.glow);
        halo.anchor.set(0.5);
        halo.blendMode = PIXI.BLEND_MODES.ADD;
        halo.x = -innerW / 2 + 66;
        halo.y = 75;
        halo.width = 132;
        halo.height = 132;
        halo.tint = 0xFF7B9C;
        halo.alpha = 0.65;
        this._reviveHeroLayer.addChild(halo);
        this._heartHalo = halo;
      }
      if (this._textures.heart) {
        const heart = new PIXI.Sprite(this._textures.heart);
        heart.anchor.set(0.5);
        heart.x = -innerW / 2 + 66;
        heart.y = 75;
        heart.width = 92;
        heart.height = 92;
        this._reviveHeroLayer.addChild(heart);
        this._heartSprite = heart;
      }

      const t1 = new PIXI.Text('清盘救场 · 立即逆转过关!', new PIXI.TextStyle({
        fontFamily: getHeavyFont(),
        fontSize: 22,
        fontWeight: 'bold',
        fill: 0x0F6A3B,
      }));
      t1.anchor.set(0.5, 0.5);
      t1.x = 50;
      t1.y = 57;
      this._reviveHeroLayer.addChild(t1);

      const t2 = new PIXI.Text('看 1 次视频清空约 1/3 棋盘，分数全保留', new PIXI.TextStyle({
        fontFamily: getHeavyFont(),
        fontSize: 17,
        fontWeight: 'bold',
        fill: 0x2F7D52,
      }));
      t2.anchor.set(0.5, 0.5);
      t2.x = 50;
      t2.y = 92;
      this._reviveHeroLayer.addChild(t2);
    } else {
      const tip = new PIXI.Text('换个起手节奏，善用六连火箭轻松冲刺！', new PIXI.TextStyle({
        fontFamily: getHeavyFont(),
        fontSize: 20,
        fontWeight: 'bold',
        fill: 0x264A87,
      }));
      tip.anchor.set(0.5, 0.5);
      tip.y = 75;
      this._reviveHeroLayer.addChild(tip);
    }
  }

  private _rebuildButtons(opts: LevelFailShowOptions): void {
    this._btnLayer.removeChildren();
    this._primaryBtn = null;
    this._primarySheen = null;

    if (opts.canRevive) {
      const reviveBtn = createModernPlayButton({
        label: '▶ 看广告清盘复活',
        variant: 'play_lime',
        width: 432,
        height: 92,
        fontSize: 29,
        onTap: () => {
          const cb = this._onRevive;
          this.hide();
          cb?.();
        },
      });
      reviveBtn.y = 0;

      const sheenMask = new PIXI.Graphics();
      sheenMask.beginFill(0xFFFFFF, 1);
      sheenMask.drawRoundedRect(-204, -38, 408, 76, 38);
      sheenMask.endFill();
      reviveBtn.addChild(sheenMask);

      const sheen = new PIXI.Graphics();
      sheen.blendMode = PIXI.BLEND_MODES.ADD;
      sheen.beginFill(0xFFFFFF, 0.34);
      sheen.moveTo(-26, -50);
      sheen.lineTo(22, -50);
      sheen.lineTo(-10, 50);
      sheen.lineTo(-58, 50);
      sheen.closePath();
      sheen.endFill();
      sheen.mask = sheenMask;
      sheen.x = -290;
      reviveBtn.addChild(sheen);

      this._btnLayer.addChild(reviveBtn);
      this._primaryBtn = reviveBtn;
      this._primarySheen = sheen;

      const retryBtn = createModernPlayButton({
        label: '重新挑战',
        variant: 'blue',
        width: 208,
        height: 66,
        fontSize: 24,
        onTap: () => {
          this.hide();
          EventBus.emit('level:retry');
        },
      });
      retryBtn.x = -114;
      retryBtn.y = 100;
      this._btnLayer.addChild(retryBtn);

      const homeBtn = createModernPlayButton({
        label: '返回首页',
        variant: 'white',
        width: 208,
        height: 66,
        fontSize: 24,
        onTap: () => {
          this.hide();
          EventBus.emit('level:home');
        },
      });
      homeBtn.x = 114;
      homeBtn.y = 100;
      this._btnLayer.addChild(homeBtn);
    } else {
      const retryBtn = createModernPlayButton({
        label: '重新挑战',
        variant: 'play_lime',
        width: 420,
        height: 90,
        fontSize: 31,
        onTap: () => {
          this.hide();
          EventBus.emit('level:retry');
        },
      });
      retryBtn.y = 0;
      this._btnLayer.addChild(retryBtn);
      this._primaryBtn = retryBtn;

      const homeBtn = createModernPlayButton({
        label: '返回首页',
        variant: 'white',
        width: 256,
        height: 64,
        fontSize: 24,
        onTap: () => {
          this.hide();
          EventBus.emit('level:home');
        },
      });
      homeBtn.y = 100;
      this._btnLayer.addChild(homeBtn);
    }
  }

  show(opts: LevelFailShowOptions): void {
    this._onRevive = opts.onRevive ?? null;
    this._lastOpts = opts;
    this._clock = 0;

    const gap = Math.max(1, opts.targetScore - opts.score);
    const ratio = opts.targetScore > 0 ? Math.min(0.98, opts.score / opts.targetScore) : 0;
    this._calloutText.text = `第 ${opts.levelId} 关`;
    this._scoreRatioText.text = `${opts.score} / ${opts.targetScore} 分`;
    this._gapText.text = `仅差 ${gap} 分就能过关!`;
    this._renderReviveBanner(opts);
    this._rebuildButtons(opts);
    this._attachLoadedHeroArt();

    const H = Game.logicHeight;
    this._backdropLayer.alpha = 0;

    this._calloutWrap.scale.set(0.6);
    this._calloutWrap.alpha = 0;

    const shibaTargetY = Math.round(H * 0.244);
    this._shibaWrap.y = shibaTargetY - 96;
    this._shibaWrap.scale.set(0.5);
    this._shibaWrap.alpha = 0;

    this._bannerWrap.scale.set(1.35);
    this._bannerWrap.alpha = 0;

    const cardTargetY = Math.round(H * 0.592);
    this._cardWrap.y = cardTargetY + 72;
    this._cardWrap.scale.set(0.84);
    this._cardWrap.alpha = 0;

    this._btnLayer.scale.set(0.6);
    this._btnLayer.alpha = 0;

    this.visible = true;
    Platform.vibrateShort('heavy');

    TweenManager.to({ target: this._backdropLayer, props: { alpha: 1 }, duration: 0.22 });

    TweenManager.to({ target: this._calloutWrap, props: { alpha: 1 }, duration: 0.20, delay: 0.04 });
    TweenManager.to({ target: this._calloutWrap.scale, props: { x: 1, y: 1 }, duration: 0.34, delay: 0.04, ease: Ease.easeOutBack });

    TweenManager.to({ target: this._shibaWrap, props: { y: shibaTargetY, alpha: 1 }, duration: 0.42, delay: 0.04, ease: Ease.easeOutBounce });
    TweenManager.to({ target: this._shibaWrap.scale, props: { x: 1, y: 1 }, duration: 0.36, delay: 0.04, ease: Ease.easeOutBack });

    TweenManager.to({ target: this._bannerWrap, props: { alpha: 1 }, duration: 0.18, delay: 0.10 });
    TweenManager.to({ target: this._bannerWrap.scale, props: { x: 1, y: 1 }, duration: 0.32, delay: 0.10, ease: Ease.easeOutBack });

    TweenManager.to({ target: this._cardWrap, props: { y: cardTargetY, alpha: 1 }, duration: 0.34, delay: 0.20, ease: Ease.easeOutBack });
    TweenManager.to({ target: this._cardWrap.scale, props: { x: 1, y: 1 }, duration: 0.34, delay: 0.20, ease: Ease.easeOutBack });

    TweenManager.cancelTarget(this._barAnim);
    this._barAnim.ratio = 0;
    this._drawProgressBar(0.04);
    TweenManager.to({
      target: this._barAnim,
      props: { ratio },
      duration: 0.62,
      delay: 0.28,
      ease: Ease.easeOutQuad,
      onUpdate: () => this._drawProgressBar(this._barAnim.ratio),
    });

    TweenManager.to({ target: this._btnLayer, props: { alpha: 1 }, duration: 0.22, delay: 0.36 });
    TweenManager.to({ target: this._btnLayer.scale, props: { x: 1, y: 1 }, duration: 0.34, delay: 0.36, ease: Ease.easeOutBack });
  }

  update(dt: number): void {
    if (!this.visible || this.destroyed) return;
    this._clock += dt;

    if (this._shibaHalo && !this._shibaHalo.destroyed) {
      this._shibaHalo.alpha = 0.40 + Math.sin(this._clock * 2.4) * 0.10;
    }
    if (this._shibaSprite && !this._shibaSprite.destroyed) {
      this._shibaSprite.rotation = Math.sin(this._clock * 3.2) * 0.05;
      this._shibaSprite.y = Math.sin(this._clock * 2.5) * 4;
    }
    this._orbitStars.forEach((st, idx) => {
      if (st.destroyed) return;
      const angle = this._clock * 2.8 + (idx * Math.PI * 2) / 3;
      st.x = Math.cos(angle) * 74;
      st.y = -112 + Math.sin(angle) * 16;
      st.rotation = angle;
      const depth = 0.74 + (Math.sin(angle) * 0.5 + 0.5) * 0.44;
      const baseSz = idx === 0 ? 32 : 24;
      st.width = baseSz * depth;
      st.height = baseSz * depth;
    });

    if (this._heartSprite && !this._heartSprite.destroyed) {
      const beat = 1 + Math.pow(Math.max(0, Math.sin(this._clock * 4.4)), 4) * 0.13;
      this._heartSprite.width = 92 * beat;
      this._heartSprite.height = 92 * beat;
    }
    if (this._heartHalo && !this._heartHalo.destroyed) {
      this._heartHalo.alpha = 0.48 + Math.sin(this._clock * 4.4) * 0.22;
    }

    if (this._primaryBtn && !this._primaryBtn.destroyed && this._clock > 0.75) {
      const pulse = 1 + Math.sin((this._clock - 0.75) * 3.8) * 0.026;
      this._primaryBtn.scale.set(pulse, pulse);
    }
    if (this._primarySheen && !this._primarySheen.destroyed) {
      const cycle = (this._clock % 2.3) / 2.3;
      this._primarySheen.x = cycle < 0.36 ? -290 + (cycle / 0.36) * 600 : -290;
    }
  }

  hide(): void {
    this.visible = false;
    this._onRevive = null;
  }
}
