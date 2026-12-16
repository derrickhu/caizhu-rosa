import * as PIXI from 'pixi.js';
import { Game } from '@/core/Game';
import { TweenManager, Ease } from '@/core/TweenManager';
import { EventBus } from '@/core/EventBus';
import { Platform } from '@/core/PlatformService';
import { loadImageTexture } from '@/utils/imageTexture';
import { createCandyTextStyle, getHeavyFont } from '@/utils/fontLoader';
import {
  attachButtonGlossSheen,
  createModernPlayButton,
  createTheaterBackdrop,
} from '@/ui/NineSliceUi';

export interface LevelFailShowOptions {
  levelId: number;
  score: number;
  targetScore: number;
  canRevive: boolean;
  onRevive?: () => void;
}

const UI = 'subpkg_assets/images/ui/';

/**
 * Frameless Expressive Commercial Fail & Revive Theater (v1.2.0):
 *   - ZERO clunky white/brown form box!
 *   - Deep velvety twilight-indigo spotlight theater with soft warm overhead concert beams
 *   - Dizzy Pixar Shiba perched on 3D crimson-gold circular stage pedestal + 3 orbiting 3D stars
 *   - Open-space luminous gap meter (glossy animated coral bar + pulsing "仅差 X 分!" flare)
 *   - Floating heartbeat faceted Ruby Heart + electric-lime AD "清盘复活" with cute 3D video ticket!
 */
export class LevelFailOverlay extends PIXI.Container {
  private _backdropRoot = new PIXI.Container();
  private _spotLeft: PIXI.Graphics | null = null;
  private _spotRight: PIXI.Graphics | null = null;
  private _stage = new PIXI.Container();

  private _headerWrap = new PIXI.Container();
  private _levelSubText!: PIXI.Text;

  private _heroWrap = new PIXI.Container();
  private _shibaHalo: PIXI.Sprite | null = null;
  private _pedestalSprite: PIXI.Sprite | null = null;
  private _shibaSprite: PIXI.Sprite | null = null;
  private _orbitStars: PIXI.Sprite[] = [];

  private _meterWrap = new PIXI.Container();
  private _scoreRatioText!: PIXI.Text;
  private _barFillGfx = new PIXI.Graphics();
  private _barMaxW = 460;
  private _gapText!: PIXI.Text;

  private _reviveWrap = new PIXI.Container();
  private _heartSprite: PIXI.Sprite | null = null;
  private _heartHalo: PIXI.Sprite | null = null;
  private _heartRing = new PIXI.Graphics();

  private _btnLayer = new PIXI.Container();
  private _primaryBtn: PIXI.Container | null = null;
  private _primarySheen: PIXI.Graphics | null = null;

  private _textures: {
    shiba?: PIXI.Texture | null;
    ribbon?: PIXI.Texture | null;
    pedestal?: PIXI.Texture | null;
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
      loadImageTexture(`${UI}fail_hero_shiba.png`),
      loadImageTexture(`${UI}ribbon_coral_modern.png`),
      loadImageTexture(`${UI}stage_pedestal_3d.png`),
      loadImageTexture(`${UI}icon_revive_heart.png`),
      loadImageTexture('subpkg_assets/images/vfx/vfx_soft_glow.png'),
      loadImageTexture('subpkg_assets/images/vfx/fx_star_gold.png'),
    ]).then(([shiba, ribbon, pedestal, heart, glow, star]) => {
      if (this.destroyed) return;
      this._textures = { shiba, ribbon, pedestal, heart, glow, star };
      this._attachLoadedHeroArt();
      if (this.visible && this._lastOpts) {
        this._renderReviveHero(this._lastOpts);
      }
    });
  }

  private _buildTheater(): void {
    const W = Game.logicWidth;
    const H = Game.logicHeight;
    const cx = W / 2;

    const theater = createTheaterBackdrop(W, H, 'fail');
    this._backdropRoot = theater.root;
    this._spotLeft = theater.spotLeft;
    this._spotRight = theater.spotRight;
    this.addChild(this._backdropRoot);

    this._stage.eventMode = 'static';
    this.addChild(this._stage);

    // 1. Sleek Modern Coral Curved Ribbon ("差一点点!") + Luminous Level Subtitle
    this._headerWrap.x = cx;
    this._headerWrap.y = Math.max(Game.safeTop + 102, Math.round(H * 0.108));
    this._stage.addChild(this._headerWrap);

    const bannerTitle = new PIXI.Text('差一点点!', createCandyTextStyle({
      fontSize: 48,
      fill: '#FFFFFF',
      stroke: 0x88132B,
      strokeThickness: 7,
      shadowColor: 0x450515,
      shadowDistance: 2.5,
    }));
    bannerTitle.anchor.set(0.5);
    bannerTitle.y = -8;
    this._headerWrap.addChild(bannerTitle);

    this._levelSubText = new PIXI.Text('', new PIXI.TextStyle({
      fontFamily: getHeavyFont(),
      fontSize: 21,
      fontWeight: 'bold',
      fill: 0xFFD4DE,
      dropShadow: true,
      dropShadowColor: 0x0A0E24,
      dropShadowDistance: 2,
      dropShadowBlur: 4,
    }));
    this._levelSubText.anchor.set(0.5);
    this._levelSubText.y = 74;
    this._headerWrap.addChild(this._levelSubText);

    // 2. Dizzy Pixar Shiba on 3D Spotlight Stage Pedestal (Frameless!)
    this._heroWrap.x = cx;
    this._heroWrap.y = Math.round(H * 0.348);
    this._stage.addChild(this._heroWrap);

    // 3. Frameless Luminous Gap Progress Meter directly in open twilight space
    this._meterWrap.x = cx;
    this._meterWrap.y = Math.round(H * 0.525);
    this._stage.addChild(this._meterWrap);

    this._scoreRatioText = new PIXI.Text('120 / 135 分', createCandyTextStyle({
      fontSize: 46,
      fill: ['#FFFFFF', '#FFE28A'],
      stroke: 0x241B4B,
      strokeThickness: 7,
      shadowColor: 0x090C24,
      shadowDistance: 3,
    }));
    this._scoreRatioText.anchor.set(0.5);
    this._scoreRatioText.y = -32;
    this._meterWrap.addChild(this._scoreRatioText);

    const barTrack = new PIXI.Graphics();
    barTrack.lineStyle(3.5, 0xE2EEFF, 0.90);
    barTrack.beginFill(0x16214D, 1);
    barTrack.drawRoundedRect(-this._barMaxW / 2, 4, this._barMaxW, 28, 14);
    barTrack.endFill();
    this._meterWrap.addChild(barTrack);

    this._barFillGfx.x = -this._barMaxW / 2;
    this._barFillGfx.y = 4;
    this._meterWrap.addChild(this._barFillGfx);

    const gapPill = new PIXI.Graphics();
    gapPill.beginFill(0xFF4D6A, 0.94);
    gapPill.drawRoundedRect(-158, 48, 316, 38, 19);
    gapPill.endFill();
    this._meterWrap.addChild(gapPill);

    this._gapText = new PIXI.Text('', new PIXI.TextStyle({
      fontFamily: getHeavyFont(),
      fontSize: 20,
      fontWeight: 'bold',
      fill: 0xFFFFFF,
    }));
    this._gapText.anchor.set(0.5);
    this._gapText.y = 67;
    this._meterWrap.addChild(this._gapText);

    // 4. Floating Heartbeat Ruby Heart Revive Showcase (zero box!)
    this._reviveWrap.x = cx;
    this._reviveWrap.y = Math.round(H * 0.678);
    this._stage.addChild(this._reviveWrap);

    // 5. Modern Glossy 3D Action CTAs
    this._btnLayer.x = cx;
    this._btnLayer.y = Math.round(H * 0.798);
    this._stage.addChild(this._btnLayer);
  }

  private _attachLoadedHeroArt(): void {
    if (this._textures.ribbon && this._headerWrap.children.length === 2) {
      const sp = new PIXI.Sprite(this._textures.ribbon);
      sp.anchor.set(0.5);
      const w = Math.min(516, Game.logicWidth - 110);
      sp.width = w;
      sp.height = w * (this._textures.ribbon.height / Math.max(1, this._textures.ribbon.width));
      this._headerWrap.addChildAt(sp, 0);
    }
    if (this._textures.glow && !this._shibaHalo) {
      const halo = new PIXI.Sprite(this._textures.glow);
      halo.anchor.set(0.5);
      halo.blendMode = PIXI.BLEND_MODES.ADD;
      halo.width = 450;
      halo.height = 450;
      halo.y = -32;
      halo.tint = 0xFF8C7A;
      halo.alpha = 0.50;
      this._heroWrap.addChildAt(halo, 0);
      this._shibaHalo = halo;
    }
    if (this._textures.pedestal && !this._pedestalSprite) {
      const ped = new PIXI.Sprite(this._textures.pedestal);
      ped.anchor.set(0.5);
      ped.width = 320;
      ped.height = Math.round(320 * (this._textures.pedestal.height / Math.max(1, this._textures.pedestal.width)));
      ped.y = 74;
      this._heroWrap.addChild(ped);
      this._pedestalSprite = ped;
    }
    if (this._textures.shiba && !this._shibaSprite) {
      const sp = new PIXI.Sprite(this._textures.shiba);
      sp.anchor.set(0.5);
      sp.width = 256;
      sp.height = 256;
      sp.y = -38;
      this._heroWrap.addChild(sp);
      this._shibaSprite = sp;
    }
    if (this._textures.star && this._orbitStars.length === 0) {
      for (let i = 0; i < 3; i++) {
        const st = new PIXI.Sprite(this._textures.star);
        st.anchor.set(0.5);
        const sz = i === 0 ? 32 : 24;
        st.width = sz;
        st.height = sz;
        this._heroWrap.addChild(st);
        this._orbitStars.push(st);
      }
    }
  }

  private _drawProgressBar(ratio: number): void {
    const r = Math.min(1, Math.max(0.05, ratio));
    const fw = Math.max(22, Math.round((this._barMaxW - 8) * r));
    this._barFillGfx.clear();
    this._barFillGfx.beginFill(r >= 0.78 ? 0xFF5A5F : 0xF59E0B, 1);
    this._barFillGfx.drawRoundedRect(4, 4, fw, 20, 10);
    this._barFillGfx.endFill();
    if (fw > 16) {
      this._barFillGfx.beginFill(0xFFFFFF, 0.48);
      this._barFillGfx.drawRoundedRect(10, 7, fw - 12, 6, 3);
      this._barFillGfx.endFill();
    }
  }

  private _renderReviveHero(opts: LevelFailShowOptions): void {
    this._reviveWrap.removeChildren();
    this._heartSprite = null;
    this._heartHalo = null;

    if (!opts.canRevive) {
      const tip = new PIXI.Text('换个起手节奏，善用六连火箭轻松冲刺！', new PIXI.TextStyle({
        fontFamily: getHeavyFont(),
        fontSize: 21,
        fontWeight: 'bold',
        fill: 0xCFE3FF,
      }));
      tip.anchor.set(0.5);
      this._reviveWrap.addChild(tip);
      return;
    }

    // Subtle dark-glass floating pill holding pulsing 3D Ruby Heart + crisp revive pitch
    const dock = new PIXI.Graphics();
    dock.beginFill(0x0A1230, 0.48);
    dock.drawRoundedRect(-274, -48, 548, 96, 48);
    dock.endFill();
    this._reviveWrap.addChild(dock);

    this._heartRing.clear();
    this._heartRing.x = -196;
    this._reviveWrap.addChild(this._heartRing);

    if (this._textures.glow) {
      const halo = new PIXI.Sprite(this._textures.glow);
      halo.anchor.set(0.5);
      halo.blendMode = PIXI.BLEND_MODES.ADD;
      halo.x = -196;
      halo.width = 148;
      halo.height = 148;
      halo.tint = 0xFF7B9C;
      halo.alpha = 0.72;
      this._reviveWrap.addChild(halo);
      this._heartHalo = halo;
    }
    if (this._textures.heart) {
      const heart = new PIXI.Sprite(this._textures.heart);
      heart.anchor.set(0.5);
      heart.x = -196;
      heart.width = 104;
      heart.height = 104;
      this._reviveWrap.addChild(heart);
      this._heartSprite = heart;
    }

    const t1 = new PIXI.Text('清盘救场 · 立即逆转过关!', createCandyTextStyle({
      fontSize: 24,
      fill: '#FFFFFF',
      stroke: 0x0F4C3A,
      strokeThickness: 4.5,
      shadowDistance: 1.5,
    }));
    t1.anchor.set(0.5);
    t1.x = 46;
    t1.y = -15;
    this._reviveWrap.addChild(t1);

    const t2 = new PIXI.Text('看 1 次视频清空约 1/3 棋盘，分数全保留', new PIXI.TextStyle({
      fontFamily: getHeavyFont(),
      fontSize: 18,
      fontWeight: 'bold',
      fill: 0xA7F3D0,
    }));
    t2.anchor.set(0.5);
    t2.x = 46;
    t2.y = 20;
    this._reviveWrap.addChild(t2);
  }

  private _rebuildButtons(opts: LevelFailShowOptions): void {
    this._btnLayer.removeChildren();
    this._primaryBtn = null;
    this._primarySheen = null;

    if (opts.canRevive) {
      const reviveBtn = createModernPlayButton({
        label: '看广告清盘复活',
        variant: 'play_lime',
        width: 432,
        height: 92,
        fontSize: 31,
        adTicket: true,
        onTap: () => {
          const cb = this._onRevive;
          this.hide();
          cb?.();
        },
      });
      reviveBtn.y = 0;
      this._primaryBtn = reviveBtn;
      this._primarySheen = attachButtonGlossSheen(reviveBtn, 432, 92);
      this._btnLayer.addChild(reviveBtn);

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
      retryBtn.y = 102;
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
      homeBtn.y = 102;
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
      this._primaryBtn = retryBtn;
      this._primarySheen = attachButtonGlossSheen(retryBtn, 420, 90);
      this._btnLayer.addChild(retryBtn);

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
    this._levelSubText.text = `第 ${opts.levelId} 关 · 棋盘已满`;
    this._scoreRatioText.text = `${opts.score} / ${opts.targetScore} 分`;
    this._gapText.text = `仅差 ${gap} 分就能过关!`;
    this._renderReviveHero(opts);
    this._rebuildButtons(opts);
    this._attachLoadedHeroArt();

    const H = Game.logicHeight;
    this._backdropRoot.alpha = 0;

    this._headerWrap.scale.set(1.3);
    this._headerWrap.alpha = 0;

    const heroTargetY = Math.round(H * 0.348);
    this._heroWrap.y = heroTargetY - 84;
    this._heroWrap.scale.set(0.5);
    this._heroWrap.alpha = 0;

    this._meterWrap.alpha = 0;
    this._reviveWrap.alpha = 0;
    this._btnLayer.scale.set(0.6);
    this._btnLayer.alpha = 0;

    this.visible = true;
    Platform.vibrateShort('heavy');

    TweenManager.to({ target: this._backdropRoot, props: { alpha: 1 }, duration: 0.22 });
    TweenManager.to({ target: this._headerWrap, props: { alpha: 1 }, duration: 0.18, delay: 0.05 });
    TweenManager.to({ target: this._headerWrap.scale, props: { x: 1, y: 1 }, duration: 0.32, delay: 0.05, ease: Ease.easeOutBack });

    TweenManager.to({ target: this._heroWrap, props: { y: heroTargetY, alpha: 1 }, duration: 0.42, delay: 0.04, ease: Ease.easeOutBounce });
    TweenManager.to({ target: this._heroWrap.scale, props: { x: 1, y: 1 }, duration: 0.36, delay: 0.04, ease: Ease.easeOutBack });

    TweenManager.to({ target: this._meterWrap, props: { alpha: 1 }, duration: 0.26, delay: 0.16 });
    TweenManager.to({ target: this._reviveWrap, props: { alpha: 1 }, duration: 0.26, delay: 0.24 });

    TweenManager.cancelTarget(this._barAnim);
    this._barAnim.ratio = 0;
    this._drawProgressBar(0.05);
    TweenManager.to({
      target: this._barAnim,
      props: { ratio },
      duration: 0.60,
      delay: 0.24,
      ease: Ease.easeOutQuad,
      onUpdate: () => this._drawProgressBar(this._barAnim.ratio),
    });

    TweenManager.to({ target: this._btnLayer, props: { alpha: 1 }, duration: 0.22, delay: 0.32 });
    TweenManager.to({ target: this._btnLayer.scale, props: { x: 1, y: 1 }, duration: 0.34, delay: 0.32, ease: Ease.easeOutBack });
  }

  update(dt: number): void {
    if (!this.visible || this.destroyed) return;
    this._clock += dt;

    if (this._spotLeft && !this._spotLeft.destroyed) {
      this._spotLeft.rotation = Math.sin(this._clock * 0.8) * 0.07;
    }
    if (this._spotRight && !this._spotRight.destroyed) {
      this._spotRight.rotation = -Math.sin(this._clock * 0.75 + 1.0) * 0.07;
    }

    if (this._shibaSprite && !this._shibaSprite.destroyed) {
      this._shibaSprite.rotation = Math.sin(this._clock * 3.2) * 0.05;
      this._shibaSprite.y = -38 + Math.sin(this._clock * 2.5) * 4;
    }
    this._orbitStars.forEach((st, idx) => {
      if (st.destroyed) return;
      const angle = this._clock * 2.8 + (idx * Math.PI * 2) / 3;
      st.x = Math.cos(angle) * 74;
      st.y = -148 + Math.sin(angle) * 16;
      st.rotation = angle;
      const depth = 0.74 + (Math.sin(angle) * 0.5 + 0.5) * 0.44;
      const baseSz = idx === 0 ? 32 : 24;
      st.width = baseSz * depth;
      st.height = baseSz * depth;
    });

    if (this._heartSprite && !this._heartSprite.destroyed) {
      const beat = 1 + Math.pow(Math.max(0, Math.sin(this._clock * 4.4)), 4) * 0.14;
      this._heartSprite.width = 104 * beat;
      this._heartSprite.height = 104 * beat;
    }
    if (this._heartHalo && !this._heartHalo.destroyed) {
      this._heartHalo.alpha = 0.52 + Math.sin(this._clock * 4.4) * 0.24;
    }
    // Expanding subtle heartbeat ripple ring around Ruby Heart
    if (this._heartSprite && !this._heartRing.destroyed) {
      const p = (this._clock * 1.15) % 1;
      this._heartRing.clear();
      this._heartRing.lineStyle(3, 0xFF7B9C, (1 - p) * 0.65);
      this._heartRing.drawCircle(0, 0, 38 + p * 36);
    }

    if (this._primaryBtn && !this._primaryBtn.destroyed && this._clock > 0.75) {
      const pulse = 1 + Math.sin((this._clock - 0.75) * 3.8) * 0.025;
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
