import * as PIXI from 'pixi.js';
import { Game } from '@/core/Game';
import { TweenManager, Ease } from '@/core/TweenManager';
import { EventBus } from '@/core/EventBus';
import { Platform } from '@/core/PlatformService';
import { loadImageTexture } from '@/utils/imageTexture';
import { createCandyTextStyle, createCreamTextStyle, getHeavyFont } from '@/utils/fontLoader';
import { createJellyButton } from '@/ui/NineSliceUi';

export interface LevelFailShowOptions {
  levelId: number;
  score: number;
  targetScore: number;
  canRevive: boolean;
  onRevive?: () => void;
}

/**
 * Full-Stage Expressive Pixar Comic-Drama Fail & Revive Theater:
 *   Beat 0 (0.00s): Warm sunset-coral vignette + brief dramatic stage thud-shake
 *   Beat 1 (0.05s): Flustered Dizzy Shiba drops in clutching cheeks + 3 orbiting golden dizzy stars
 *                   + Vibrant Sculpted Berry-Coral Ribbon Crest ("棋盘已满!")
 *   Beat 2 (0.20s): "So Close!" visual progress gauge card (animated fill bar stopped inches
 *                   from 100% flag + pulsing "仅差 Z 分!" tag) + Glowing Ruby Heart Revive Card
 *   Beat 3 (0.36s): Breathing emerald "▶ 看广告清盘复活" CTA with diagonal glossy light sheen!
 */
export class LevelFailOverlay extends PIXI.Container {
  private _backdropLayer = new PIXI.Container();
  private _raysBack = new PIXI.Graphics();
  private _stage = new PIXI.Container();

  private _shibaWrap = new PIXI.Container();
  private _shibaSprite: PIXI.Sprite | null = null;
  private _orbitStars: PIXI.Sprite[] = [];
  private _bannerWrap = new PIXI.Container();

  private _cardWrap = new PIXI.Container();
  private _scoreRatioText!: PIXI.Text;
  private _barFillGfx = new PIXI.Graphics();
  private _barMaxW = 472;
  private _gapPillWrap = new PIXI.Container();
  private _gapText!: PIXI.Text;
  private _reviveHeroLayer = new PIXI.Container();
  private _heartSprite: PIXI.Sprite | null = null;
  private _heartHalo: PIXI.Sprite | null = null;

  private _btnLayer = new PIXI.Container();
  private _primaryBtn: PIXI.Container | null = null;
  private _primarySheen: PIXI.Graphics | null = null;

  private _textures: {
    shiba?: PIXI.Texture | null;
    banner?: PIXI.Texture | null;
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
      loadImageTexture('subpkg_assets/images/ui/fail_hero_shiba.png'),
      loadImageTexture('subpkg_assets/images/ui/fail_header_banner.png'),
      loadImageTexture('subpkg_assets/images/ui/icon_revive_heart.png'),
      loadImageTexture('subpkg_assets/images/vfx/vfx_soft_glow.png'),
      loadImageTexture('subpkg_assets/images/vfx/fx_star_gold.png'),
    ]).then(([shiba, banner, heart, glow, star]) => {
      if (this.destroyed) return;
      this._textures = { shiba, banner, heart, glow, star };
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

    // 0. Cozy twilight-coral dramatic wash (never bleak black!)
    const wash = new PIXI.Graphics();
    wash.beginFill(0x211428, 0.74);
    wash.drawRect(0, 0, W, H);
    wash.endFill();
    wash.eventMode = 'static';
    wash.on('pointerdown', (e) => e.stopPropagation());
    this._backdropLayer.addChild(wash);
    this.addChild(this._backdropLayer);

    // Warm coral-amber soft radial burst spinning gently behind dizzy Shiba
    const rayCount = 14;
    const radius = Math.max(W, H) * 0.56;
    const step = (Math.PI * 2) / rayCount;
    for (let i = 0; i < rayCount; i++) {
      const a = i * step;
      this._raysBack.beginFill(0xFF7B54, 0.10);
      this._raysBack.moveTo(0, 0);
      this._raysBack.lineTo(Math.cos(a - step * 0.22) * radius, Math.sin(a - step * 0.22) * radius);
      this._raysBack.lineTo(Math.cos(a + step * 0.22) * radius, Math.sin(a + step * 0.22) * radius);
      this._raysBack.closePath();
      this._raysBack.endFill();
    }
    this._raysBack.x = cx;
    this._raysBack.y = Math.round(H * 0.27);
    this._raysBack.blendMode = PIXI.BLEND_MODES.ADD;
    this.addChild(this._raysBack);

    this._stage.eventMode = 'static';
    this.addChild(this._stage);

    // 1. Flustered Dizzy Shiba Hero (y = H * 0.235)
    this._shibaWrap.x = cx;
    this._shibaWrap.y = Math.round(H * 0.235);
    this._stage.addChild(this._shibaWrap);

    // 2. Sculpted Berry-Coral Dramatic Ribbon Crest (y = H * 0.376)
    this._bannerWrap.x = cx;
    this._bannerWrap.y = Math.round(H * 0.376);
    this._stage.addChild(this._bannerWrap);

    const bannerTitle = new PIXI.Text('棋盘已满!', createCandyTextStyle({
      fontSize: 48,
      fill: ['#FFFDF6', '#FFE599'],
      stroke: 0x7A1020,
      strokeThickness: 8,
      shadowColor: 0x3D050E,
      shadowDistance: 3,
    }));
    bannerTitle.anchor.set(0.5, 0.5);
    bannerTitle.y = -20;
    this._bannerWrap.addChild(bannerTitle);

    // 3. Visual "So Close!" Progress Meter + Revive Heart Card (y = H * 0.592)
    this._cardWrap.x = cx;
    this._cardWrap.y = Math.round(H * 0.592);
    this._stage.addChild(this._cardWrap);

    const cardW = Math.min(596, W - 76);
    const cardH = 304;
    this._barMaxW = cardW - 96;

    const shell = new PIXI.Graphics();
    shell.beginFill(0x14081A, 0.44);
    shell.drawRoundedRect(-cardW / 2 + 4, -cardH / 2 + 14, cardW, cardH, 36);
    shell.endFill();
    shell.lineStyle(6, 0xFFCB3B, 1);
    shell.beginFill(0xFF5A5F, 1);
    shell.drawRoundedRect(-cardW / 2, -cardH / 2, cardW, cardH, 34);
    shell.endFill();
    shell.lineStyle(3, 0xFFB8B8, 0.85);
    shell.beginFill(0xFFFDF5, 0.99);
    shell.drawRoundedRect(-cardW / 2 + 12, -cardH / 2 + 12, cardW - 24, cardH - 24, 24);
    shell.endFill();
    this._cardWrap.addChild(shell);

    this._scoreRatioText = new PIXI.Text('120 / 135 分', createCandyTextStyle({
      fontSize: 44,
      fill: ['#FFFDF5', '#FFCC33'],
      stroke: 0x8A3B06,
      strokeThickness: 7,
      shadowColor: 0x4A1D02,
      shadowDistance: 2.5,
    }));
    this._scoreRatioText.anchor.set(0.5, 0.5);
    this._scoreRatioText.y = -98;
    this._cardWrap.addChild(this._scoreRatioText);

    // Plump progress track showing visually how painfully close the player was!
    const barTrack = new PIXI.Graphics();
    barTrack.lineStyle(2.5, 0xD9BFA0, 0.95);
    barTrack.beginFill(0xEFE3D0, 1);
    barTrack.drawRoundedRect(-this._barMaxW / 2, -56, this._barMaxW, 24, 12);
    barTrack.endFill();
    this._cardWrap.addChild(barTrack);

    this._barFillGfx.x = -this._barMaxW / 2;
    this._barFillGfx.y = -56;
    this._cardWrap.addChild(this._barFillGfx);

    // Floating warm-coral "仅差 X 分!" urgency badge right under the gauge
    this._gapPillWrap.y = -6;
    this._cardWrap.addChild(this._gapPillWrap);

    const gapPill = new PIXI.Graphics();
    gapPill.lineStyle(2, 0xFB923C, 0.85);
    gapPill.beginFill(0xFFF3E0, 0.98);
    gapPill.drawRoundedRect(-220, -21, 440, 42, 20);
    gapPill.endFill();
    this._gapPillWrap.addChild(gapPill);

    this._gapText = new PIXI.Text('', new PIXI.TextStyle({
      fontFamily: getHeavyFont(),
      fontSize: 22,
      fontWeight: 'bold',
      fill: 0xC2410C,
    }));
    this._gapText.anchor.set(0.5, 0.5);
    this._gapPillWrap.addChild(this._gapText);

    // Lower section inside card: Glowing Ruby Heart Revive Showcase!
    this._cardWrap.addChild(this._reviveHeroLayer);

    // 4. Action CTAs
    this._btnLayer.x = cx;
    this._btnLayer.y = Math.round(H * 0.802);
    this._stage.addChild(this._btnLayer);
  }

  private _attachLoadedHeroArt(): void {
    if (this._textures.glow && this._shibaWrap.children.length === 0) {
      const halo = new PIXI.Sprite(this._textures.glow);
      halo.anchor.set(0.5, 0.5);
      halo.blendMode = PIXI.BLEND_MODES.ADD;
      halo.width = 390;
      halo.height = 390;
      halo.tint = 0xFF9F7A;
      halo.alpha = 0.72;
      this._shibaWrap.addChild(halo);
    }
    if (this._textures.shiba && !this._shibaSprite) {
      const sp = new PIXI.Sprite(this._textures.shiba);
      sp.anchor.set(0.5, 0.5);
      sp.width = 286;
      sp.height = 286;
      this._shibaWrap.addChild(sp);
      this._shibaSprite = sp;
    }
    if (this._textures.star && this._orbitStars.length === 0) {
      for (let i = 0; i < 3; i++) {
        const st = new PIXI.Sprite(this._textures.star);
        st.anchor.set(0.5);
        const sz = i === 0 ? 34 : 26;
        st.width = sz;
        st.height = sz;
        this._shibaWrap.addChild(st);
        this._orbitStars.push(st);
      }
    }
    if (this._textures.banner && this._bannerWrap.children.length === 1) {
      const sp = new PIXI.Sprite(this._textures.banner);
      sp.anchor.set(0.5, 0.5);
      const w = Math.min(596, Game.logicWidth - 64);
      sp.width = w;
      sp.height = w * (this._textures.banner.height / Math.max(1, this._textures.banner.width));
      this._bannerWrap.addChildAt(sp, 0);
    }
  }

  private _drawProgressBar(ratio: number): void {
    const r = Math.min(1, Math.max(0.04, ratio));
    const fw = Math.round(this._barMaxW * r);
    this._barFillGfx.clear();
    this._barFillGfx.beginFill(r >= 0.78 ? 0xFF6B35 : 0xF59E0B, 1);
    this._barFillGfx.drawRoundedRect(0, 0, fw, 24, 12);
    this._barFillGfx.endFill();
    if (fw > 16) {
      this._barFillGfx.beginFill(0xFFFBEB, 0.55);
      this._barFillGfx.drawRoundedRect(6, 4, fw - 12, 7, 3.5);
      this._barFillGfx.endFill();
    }
  }

  private _renderReviveBanner(opts: LevelFailShowOptions): void {
    this._reviveHeroLayer.removeChildren();
    this._heartSprite = null;
    this._heartHalo = null;

    const cardW = Math.min(596, Game.logicWidth - 76);
    const box = new PIXI.Graphics();
    box.lineStyle(2.5, opts.canRevive ? 0x22C55E : 0x60A5FA, 0.72);
    box.beginFill(opts.canRevive ? 0xECFDF5 : 0xEFF6FF, 0.98);
    box.drawRoundedRect(-(cardW - 56) / 2, 28, cardW - 56, 102, 22);
    box.endFill();
    this._reviveHeroLayer.addChild(box);

    if (opts.canRevive) {
      if (this._textures.glow) {
        const halo = new PIXI.Sprite(this._textures.glow);
        halo.anchor.set(0.5);
        halo.blendMode = PIXI.BLEND_MODES.ADD;
        halo.x = -172;
        halo.y = 79;
        halo.width = 136;
        halo.height = 136;
        halo.tint = 0xFF7B9C;
        halo.alpha = 0.78;
        this._reviveHeroLayer.addChild(halo);
        this._heartHalo = halo;
      }
      if (this._textures.heart) {
        const heart = new PIXI.Sprite(this._textures.heart);
        heart.anchor.set(0.5);
        heart.x = -172;
        heart.y = 79;
        heart.width = 96;
        heart.height = 96;
        this._reviveHeroLayer.addChild(heart);
        this._heartSprite = heart;
      }

      const t1 = new PIXI.Text('清盘救场 · 立即逆转过关!', createCreamTextStyle({
        fontSize: 23,
        fill: 0x065F46,
        heavy: true,
      }));
      t1.anchor.set(0.5, 0.5);
      t1.x = 46;
      t1.y = 60;
      this._reviveHeroLayer.addChild(t1);

      const t2 = new PIXI.Text('看 1 次视频清空约 1/3 棋盘，分数全保留', createCreamTextStyle({
        fontSize: 18,
        fill: 0x047857,
      }));
      t2.anchor.set(0.5, 0.5);
      t2.x = 46;
      t2.y = 96;
      this._reviveHeroLayer.addChild(t2);
    } else {
      const tip = new PIXI.Text('换个起手节奏，善用六连火箭轻松冲刺！', createCreamTextStyle({
        fontSize: 21,
        fill: 0x1E40AF,
        heavy: true,
      }));
      tip.anchor.set(0.5, 0.5);
      tip.y = 79;
      this._reviveHeroLayer.addChild(tip);
    }
  }

  private _rebuildButtons(opts: LevelFailShowOptions): void {
    this._btnLayer.removeChildren();
    this._primaryBtn = null;
    this._primarySheen = null;

    if (opts.canRevive) {
      const reviveBtn = createJellyButton({
        label: '▶ 看广告清盘复活',
        variant: 'green',
        width: 452,
        height: 92,
        fontSize: 31,
        onTap: () => {
          const cb = this._onRevive;
          this.hide();
          cb?.();
        },
      });
      reviveBtn.y = 0;

      const sheenMask = new PIXI.Graphics();
      sheenMask.beginFill(0xFFFFFF, 1);
      sheenMask.drawRoundedRect(-218, -40, 436, 80, 40);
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

      const retryBtn = createJellyButton({
        label: '重新挑战',
        variant: 'blue',
        width: 214,
        height: 68,
        fontSize: 25,
        onTap: () => {
          this.hide();
          EventBus.emit('level:retry');
        },
      });
      retryBtn.x = -118;
      retryBtn.y = 104;
      this._btnLayer.addChild(retryBtn);

      const homeBtn = createJellyButton({
        label: '返回首页',
        variant: 'gold',
        width: 214,
        height: 68,
        fontSize: 25,
        onTap: () => {
          this.hide();
          EventBus.emit('level:home');
        },
      });
      homeBtn.x = 118;
      homeBtn.y = 104;
      this._btnLayer.addChild(homeBtn);
    } else {
      const retryBtn = createJellyButton({
        label: '重新挑战',
        variant: 'green',
        width: 432,
        height: 90,
        fontSize: 32,
        onTap: () => {
          this.hide();
          EventBus.emit('level:retry');
        },
      });
      retryBtn.y = 0;
      this._btnLayer.addChild(retryBtn);
      this._primaryBtn = retryBtn;

      const homeBtn = createJellyButton({
        label: '返回首页',
        variant: 'blue',
        width: 268,
        height: 68,
        fontSize: 25,
        onTap: () => {
          this.hide();
          EventBus.emit('level:home');
        },
      });
      homeBtn.y = 102;
      this._btnLayer.addChild(homeBtn);
    }
  }

  show(opts: LevelFailShowOptions): void {
    this._onRevive = opts.onRevive ?? null;
    this._lastOpts = opts;
    this._clock = 0;

    const gap = Math.max(1, opts.targetScore - opts.score);
    const ratio = opts.targetScore > 0 ? Math.min(0.98, opts.score / opts.targetScore) : 0;
    this._scoreRatioText.text = `${opts.score} / ${opts.targetScore} 分`;
    this._gapText.text = `第 ${opts.levelId} 关 · 仅差 ${gap} 分就能过关!`;
    this._renderReviveBanner(opts);
    this._rebuildButtons(opts);
    this._attachLoadedHeroArt();

    // Choreographed dramatic entrance
    const H = Game.logicHeight;
    this._backdropLayer.alpha = 0;
    this._raysBack.alpha = 0;

    const shibaTargetY = Math.round(H * 0.235);
    this._shibaWrap.y = shibaTargetY - 120;
    this._shibaWrap.scale.set(0.45);
    this._shibaWrap.alpha = 0;

    this._bannerWrap.scale.set(1.45);
    this._bannerWrap.alpha = 0;

    const cardTargetY = Math.round(H * 0.592);
    this._cardWrap.y = cardTargetY + 84;
    this._cardWrap.scale.set(0.82);
    this._cardWrap.alpha = 0;

    this._btnLayer.scale.set(0.55);
    this._btnLayer.alpha = 0;

    this.visible = true;
    Platform.vibrateShort('heavy');

    TweenManager.to({ target: this._backdropLayer, props: { alpha: 1 }, duration: 0.22 });
    TweenManager.to({ target: this._raysBack, props: { alpha: 1 }, duration: 0.34 });

    // Beat 1: Dizzy Shiba plops down + Coral Crest slams in!
    TweenManager.to({ target: this._shibaWrap, props: { y: shibaTargetY, alpha: 1 }, duration: 0.44, delay: 0.04, ease: Ease.easeOutBounce });
    TweenManager.to({ target: this._shibaWrap.scale, props: { x: 1, y: 1 }, duration: 0.38, delay: 0.04, ease: Ease.easeOutBack });

    TweenManager.to({ target: this._bannerWrap, props: { alpha: 1 }, duration: 0.18, delay: 0.10 });
    TweenManager.to({ target: this._bannerWrap.scale, props: { x: 1, y: 1 }, duration: 0.32, delay: 0.10, ease: Ease.easeOutBack });

    // Beat 2: Visual Gauge card rises + bar animates up to the heartbreaking gap!
    TweenManager.to({ target: this._cardWrap, props: { y: cardTargetY, alpha: 1 }, duration: 0.34, delay: 0.20, ease: Ease.easeOutBack });
    TweenManager.to({ target: this._cardWrap.scale, props: { x: 1, y: 1 }, duration: 0.34, delay: 0.20, ease: Ease.easeOutBack });

    TweenManager.cancelTarget(this._barAnim);
    this._barAnim.ratio = 0;
    this._drawProgressBar(0.04);
    TweenManager.to({
      target: this._barAnim,
      props: { ratio },
      duration: 0.65,
      delay: 0.30,
      ease: Ease.easeOutQuad,
      onUpdate: () => this._drawProgressBar(this._barAnim.ratio),
    });

    // Beat 3: Action buttons pop in
    TweenManager.to({ target: this._btnLayer, props: { alpha: 1 }, duration: 0.22, delay: 0.38 });
    TweenManager.to({ target: this._btnLayer.scale, props: { x: 1, y: 1 }, duration: 0.34, delay: 0.38, ease: Ease.easeOutBack });
  }

  update(dt: number): void {
    if (!this.visible || this.destroyed) return;
    this._clock += dt;

    this._raysBack.rotation += dt * 0.16;

    // Cute gentle dizzy wobble on Shiba + 3 golden stars orbiting above its goggles!
    if (this._shibaSprite && !this._shibaSprite.destroyed) {
      this._shibaSprite.rotation = Math.sin(this._clock * 3.4) * 0.055;
      this._shibaSprite.y = Math.sin(this._clock * 2.6) * 4;
    }
    this._orbitStars.forEach((st, idx) => {
      if (st.destroyed) return;
      const angle = this._clock * 2.8 + (idx * Math.PI * 2) / 3;
      st.x = Math.cos(angle) * 76;
      st.y = -114 + Math.sin(angle) * 18;
      st.rotation = angle;
      const depth = 0.72 + (Math.sin(angle) * 0.5 + 0.5) * 0.48;
      const baseSz = idx === 0 ? 34 : 26;
      st.width = baseSz * depth;
      st.height = baseSz * depth;
    });

    // Heartbeat thump on Ruby Revive Heart!
    if (this._heartSprite && !this._heartSprite.destroyed) {
      const beat = 1 + Math.pow(Math.max(0, Math.sin(this._clock * 4.5)), 4) * 0.14;
      this._heartSprite.width = 96 * beat;
      this._heartSprite.height = 96 * beat;
    }
    if (this._heartHalo && !this._heartHalo.destroyed) {
      this._heartHalo.alpha = 0.55 + Math.sin(this._clock * 4.5) * 0.25;
    }

    // Breathing invite pulse & gloss sheen on Revive CTA
    if (this._primaryBtn && !this._primaryBtn.destroyed && this._clock > 0.75) {
      const pulse = 1 + Math.sin((this._clock - 0.75) * 4.0) * 0.028;
      this._primaryBtn.scale.set(pulse, pulse);
    }
    if (this._primarySheen && !this._primarySheen.destroyed) {
      const cycle = (this._clock % 2.2) / 2.2;
      this._primarySheen.x = cycle < 0.38 ? -290 + (cycle / 0.38) * 600 : -290;
    }
  }

  hide(): void {
    this.visible = false;
    this._onRevive = null;
  }
}
