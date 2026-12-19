import * as PIXI from 'pixi.js';
import { Game } from '@/core/Game';
import { TweenManager, Ease } from '@/core/TweenManager';
import { EventBus } from '@/core/EventBus';
import { AudioManager } from '@/core/AudioManager';
import { Platform } from '@/core/PlatformService';
import { loadImageTexture } from '@/utils/imageTexture';
import { createCandyTextStyle, getHeavyFont } from '@/utils/fontLoader';
import {
  createJellyButton,
  createTheaterBackdrop,
} from '@/ui/NineSliceUi';
import { ResultStage } from './ResultStage';
import { getLevelDef } from '@/config/LevelConfig';
import { stageRibbon } from './StageRibbon';

export interface LevelFailShowOptions {
  levelId: number;
  score: number;
  targetScore: number;
  clearStreak?: number;
  canRevive: boolean;
  onRevive?: () => void;
  onGiveUp?: () => void;
}

/**
 * Mature Commercial Game Fail / Revive Stage (ZERO White Box!):
 * Serene twilight sapphire spotlight backdrop + Starless 3D Sky-Gem Ribbon + Large Seated Shiba +
 * Frameless Gold Gap Readout & Metallic Progress Bar + Glowing 3D Ruby Heart Revive Pitch + Clean CTAs.
 */
export class LevelFailOverlay extends PIXI.Container {
  private _backdropRoot = new PIXI.Container();
  private _spotLeft: PIXI.Graphics | null = null;
  private _spotRight: PIXI.Graphics | null = null;
  private _stage = new PIXI.Container();

  private _headerWrap = new PIXI.Container();
  private _levelSubText!: PIXI.Text;
  private readonly _heroWrap = new ResultStage('seated');

  private _meterWrap = new PIXI.Container();
  private _mainReadout!: PIXI.Text;
  private _details!: PIXI.Text;
  private _barFillGfx = new PIXI.Graphics();
  private _barMaxW = 412;

  private _reviveWrap = new PIXI.Container();
  private _heartSprite: PIXI.Sprite | null = null;
  private _heartHalo: PIXI.Sprite | null = null;

  private _btnLayer = new PIXI.Container();

  private _textures: {
    heart?: PIXI.Texture | null;
    glow?: PIXI.Texture | null;
  } = {};

  private _onRevive: (() => void) | null = null;
  private _onGiveUp: (() => void) | null = null;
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
      loadImageTexture('subpkg_assets/images/ui/icon_revive_heart.png'),
      loadImageTexture('subpkg_assets/images/vfx/vfx_soft_glow.png'),
    ]).then(([heart, glow]) => {
      if (this.destroyed) return;
      this._textures = { heart, glow };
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

    this._headerWrap.x = cx;
    this._stage.addChild(this._headerWrap);

    this._headerWrap.addChild(stageRibbon('棋盘满了', false, 488));
    this._levelSubText = new PIXI.Text('', createCandyTextStyle({
      fontSize: 24,
      fill: '#D8EEFF',
      stroke: 0x0C2258,
      strokeThickness: 4,
      shadowDistance: 1.5,
    }));
    this._levelSubText.anchor.set(0.5);
    this._levelSubText.y = 70;
    this._headerWrap.addChild(this._levelSubText);

    this._heroWrap.x = cx;
    this._stage.addChild(this._heroWrap);

    // Frameless Metallic Gap Meter floating directly in twilight space (ZERO WHITE BOX!)
    this._meterWrap.x = cx;
    this._meterWrap.y = Math.round(H * 0.556);
    this._stage.addChild(this._meterWrap);

    this._mainReadout = new PIXI.Text('', createCandyTextStyle({
      fontSize: 52,
      fill: ['#FFFFFF', '#FFE57A'],
      stroke: 0x0D2B6E,
      strokeThickness: 7.5,
      shadowColor: 0x071338,
      shadowDistance: 3.5,
    }));
    this._mainReadout.anchor.set(0.5);
    this._mainReadout.y = -24;
    this._meterWrap.addChild(this._mainReadout);

    const barH = 32;
    const barY = 20;
    const barSh = new PIXI.Graphics();
    barSh.beginFill(0x061236, 0.45);
    barSh.drawRoundedRect(-this._barMaxW / 2, barY + 5, this._barMaxW, barH, barH / 2);
    barSh.endFill();
    this._meterWrap.addChild(barSh);

    const barTrack = new PIXI.Graphics();
    barTrack.lineStyle(3.5, 0xA8D4FF, 0.92);
    barTrack.beginFill(0x0C2258, 0.96);
    barTrack.drawRoundedRect(-this._barMaxW / 2, barY, this._barMaxW, barH, barH / 2);
    barTrack.endFill();
    this._meterWrap.addChild(barTrack);

    this._barFillGfx.x = -this._barMaxW / 2;
    this._barFillGfx.y = barY;
    this._meterWrap.addChild(this._barFillGfx);

    this._details = new PIXI.Text('', createCandyTextStyle({
      fontSize: 19,
      fill: '#FFFFFF',
      stroke: 0x0B245C,
      strokeThickness: 3.5,
      shadowDistance: 1,
    }));
    this._details.anchor.set(0.5);
    this._details.y = barY + barH / 2 - 1;
    this._meterWrap.addChild(this._details);

    // Floating Pulsing Ruby Heart Revive Offer (ZERO BOX!)
    this._reviveWrap.x = cx;
    this._reviveWrap.y = Math.round(H * 0.678);
    this._stage.addChild(this._reviveWrap);

    this._btnLayer.x = cx;
    this._btnLayer.y = Math.round(H * 0.798);
    this._stage.addChild(this._btnLayer);
  }

  private _drawProgressBar(ratio: number): void {
    const r = Math.min(1, Math.max(0.06, ratio));
    const inset = 4;
    const fh = 32 - inset * 2;
    const fw = Math.max(fh, Math.round((this._barMaxW - inset * 2) * r));
    this._barFillGfx.clear();
    this._barFillGfx.beginFill(r >= 0.78 ? 0xFF5D7A : 0xFFB627, 1);
    this._barFillGfx.drawRoundedRect(inset, inset, fw, fh, fh / 2);
    this._barFillGfx.endFill();
    if (fw > 16) {
      this._barFillGfx.beginFill(0xFFFFFF, 0.50);
      this._barFillGfx.drawRoundedRect(inset + 8, inset + 3, fw - 16, 6, 3);
      this._barFillGfx.endFill();
    }
  }

  private _renderReviveHero(opts: LevelFailShowOptions): void {
    this._reviveWrap.removeChildren();
    this._heartSprite = null;
    this._heartHalo = null;

    if (!opts.canRevive) {
      const advice = getLevelDef(opts.levelId).enableSynthesis
        ? '试试连成六颗，合成火箭清出通路'
        : '先给下一颗留条路';
      const tip = new PIXI.Text(advice, new PIXI.TextStyle({
        fontFamily: getHeavyFont(),
        fontSize: 24,
        fontWeight: 'bold',
        fill: 0xD8EEFF,
        dropShadow: true,
        dropShadowColor: 0x071338,
        dropShadowDistance: 2,
      }));
      tip.anchor.set(0.5);
      this._reviveWrap.addChild(tip);
      return;
    }

    const heartX = -152;
    if (this._textures.glow) {
      const halo = new PIXI.Sprite(this._textures.glow);
      halo.anchor.set(0.5);
      halo.blendMode = PIXI.BLEND_MODES.ADD;
      halo.x = heartX;
      halo.width = 136;
      halo.height = 136;
      halo.tint = 0xFF7B98;
      halo.alpha = 0.62;
      this._reviveWrap.addChild(halo);
      this._heartHalo = halo;
    }
    if (this._textures.heart) {
      const heart = new PIXI.Sprite(this._textures.heart);
      heart.anchor.set(0.5);
      heart.x = heartX;
      heart.scale.set(78 / Math.max(1, heart.texture.width));
      this._reviveWrap.addChild(heart);
      this._heartSprite = heart;
    }

    const textX = heartX + 56;
    const streak = opts.clearStreak ?? 0;
    const t1 = new PIXI.Text(
      streak >= 1 ? `保住 ${streak} 连胜开局大礼！` : '保留分数，继续挑战',
      createCandyTextStyle({
        fontSize: 26,
        fill: streak >= 1 ? ['#FFFFFF', '#FFE680'] : '#FFFFFF',
        stroke: streak >= 1 ? 0x8F2D04 : 0x0D2963,
        strokeThickness: 4.5,
        shadowDistance: 1.5,
      }),
    );
    t1.anchor.set(0, 0.5);
    t1.position.set(textX, -15);
    this._reviveWrap.addChild(t1);

    const t2 = new PIXI.Text('清除约四成棋子 + 赠送1颗万能球', new PIXI.TextStyle({
      fontFamily: getHeavyFont(),
      fontSize: 20,
      fontWeight: 'bold',
      fill: 0xFFE680,
      dropShadow: true,
      dropShadowColor: 0x071338,
      dropShadowDistance: 2,
    }));
    t2.anchor.set(0, 0.5);
    t2.position.set(textX, 19);
    this._reviveWrap.addChild(t2);
  }

  private _createTextLink(label: string, onTap: () => void): PIXI.Container {
    const c = new PIXI.Container();
    c.eventMode = 'static';
    c.cursor = 'pointer';
    c.hitArea = new PIXI.Rectangle(-100, -28, 200, 56);
    const txt = new PIXI.Text(label, new PIXI.TextStyle({
      fontFamily: getHeavyFont(),
      fontSize: 24,
      fontWeight: 'bold',
      fill: 0xD4EBFF,
      dropShadow: true,
      dropShadowColor: 0x071338,
      dropShadowDistance: 2,
      dropShadowBlur: 3,
    }));
    txt.anchor.set(0.5);
    txt.alpha = 0.88;
    c.addChild(txt);
    c.on('pointerdown', () => c.scale.set(0.94));
    c.on('pointerup', () => c.scale.set(1));
    c.on('pointerupoutside', () => c.scale.set(1));
    c.on('pointertap', () => {
      AudioManager.play('button');
      onTap();
    });
    return c;
  }

  private _rebuildButtons(opts: LevelFailShowOptions): void {
    this._btnLayer.removeChildren();

    if (opts.canRevive) {
      const reviveBtn = createJellyButton({
        label: '看视频复活',
        variant: 'honey',
        width: 428,
        height: 94,
        fontSize: 35,
        adTicket: true,
        onTap: () => {
          const cb = this._onRevive;
          this.hide();
          cb?.();
        },
      });
      reviveBtn.y = 0;
      this._btnLayer.addChild(reviveBtn);

      const retryBtn = createJellyButton({
        label: '重新挑战',
        variant: 'jade',
        width: 224,
        height: 70,
        fontSize: 26,
        onTap: () => {
          const giveUp = this._onGiveUp;
          this.hide();
          giveUp?.();
          EventBus.emit('level:retry');
        },
      });
      retryBtn.position.set(-100, 96);
      this._btnLayer.addChild(retryBtn);

      const homeBtn = this._createTextLink('返回首页', () => {
        const giveUp = this._onGiveUp;
        this.hide();
        giveUp?.();
        EventBus.emit('level:home');
      });
      homeBtn.position.set(116, 96);
      this._btnLayer.addChild(homeBtn);
    } else {
      const retryBtn = createJellyButton({
        label: '重新挑战',
        variant: 'jade',
        width: 428,
        height: 94,
        fontSize: 36,
        onTap: () => {
          this.hide();
          EventBus.emit('level:retry');
        },
      });
      retryBtn.y = 0;
      this._btnLayer.addChild(retryBtn);

      const homeBtn = this._createTextLink('返回首页', () => {
        this.hide();
        EventBus.emit('level:home');
      });
      homeBtn.y = 84;
      this._btnLayer.addChild(homeBtn);
    }
  }

  show(opts: LevelFailShowOptions): void {
    this._onRevive = opts.onRevive ?? null;
    this._onGiveUp = opts.onGiveUp ?? null;
    this._lastOpts = opts;
    this._clock = 0;

    const gap = Math.max(1, opts.targetScore - opts.score);
    const ratio = opts.targetScore > 0 ? Math.min(0.98, opts.score / opts.targetScore) : 0;
    this._levelSubText.text = `第 ${opts.levelId} 关`;
    this._mainReadout.text = `还差 ${gap} 分`;
    this._details.text = `${opts.score} / ${opts.targetScore}`;
    this._renderReviveHero(opts);
    this._rebuildButtons(opts);

    const H = Game.logicHeight;
    this._backdropRoot.alpha = 0;
    this._headerWrap.scale.set(0.75);
    this._headerWrap.alpha = 0;
    this._headerWrap.y = Math.max(Game.safeTop + 100, Math.round(H * 0.118));

    const heroTargetY = this._heroWrap.fitBetween(this._headerWrap.y + 88, this._meterWrap.y - 68);
    this._heroWrap.y = heroTargetY - 26;
    this._heroWrap.scale.set(0.55);
    this._heroWrap.alpha = 0;

    this._meterWrap.alpha = 0;
    this._reviveWrap.alpha = 0;
    this._btnLayer.scale.set(0.72);
    this._btnLayer.alpha = 0;

    this.visible = true;
    Platform.vibrateShort('light');

    TweenManager.to({ target: this._backdropRoot, props: { alpha: 1 }, duration: 0.22 });
    TweenManager.to({ target: this._headerWrap, props: { alpha: 1 }, duration: 0.18, delay: 0.04 });
    TweenManager.to({ target: this._headerWrap.scale, props: { x: 1, y: 1 }, duration: 0.32, delay: 0.04, ease: Ease.easeOutBack });

    TweenManager.to({ target: this._heroWrap, props: { y: heroTargetY, alpha: 1 }, duration: 0.38, delay: 0.06, ease: Ease.easeOutBack });
    TweenManager.to({ target: this._heroWrap.scale, props: { x: 1, y: 1 }, duration: 0.34, delay: 0.06, ease: Ease.easeOutQuad });

    TweenManager.to({ target: this._meterWrap, props: { alpha: 1 }, duration: 0.26, delay: 0.14 });
    TweenManager.to({ target: this._reviveWrap, props: { alpha: 1 }, duration: 0.26, delay: 0.20 });

    TweenManager.cancelTarget(this._barAnim);
    this._barAnim.ratio = 0;
    this._drawProgressBar(0.06);
    TweenManager.to({
      target: this._barAnim,
      props: { ratio },
      duration: 0.56,
      delay: 0.22,
      ease: Ease.easeOutQuad,
      onUpdate: () => this._drawProgressBar(this._barAnim.ratio),
    });

    TweenManager.to({ target: this._btnLayer, props: { alpha: 1 }, duration: 0.22, delay: 0.26 });
    TweenManager.to({ target: this._btnLayer.scale, props: { x: 1, y: 1 }, duration: 0.32, delay: 0.26, ease: Ease.easeOutBack });
  }

  update(dt: number): void {
    if (!this.visible || this.destroyed) return;
    this._clock += dt;

    if (this._spotLeft && !this._spotLeft.destroyed) {
      this._spotLeft.alpha = 0.85 + Math.sin(this._clock * 2.0) * 0.15;
    }
    if (this._spotRight && !this._spotRight.destroyed) {
      this._spotRight.alpha = 0.82 + Math.cos(this._clock * 1.7) * 0.15;
    }

    this._heroWrap.animate(this._clock);
    if (this._heartSprite && !this._heartSprite.destroyed) {
      const beat = 1 + Math.pow(Math.max(0, Math.sin(this._clock * 4.4)), 4) * 0.13;
      this._heartSprite.scale.set(78 * beat / Math.max(1, this._heartSprite.texture.width));
    }
    if (this._heartHalo && !this._heartHalo.destroyed) {
      this._heartHalo.alpha = 0.34 + Math.sin(this._clock * 4.4) * 0.10;
    }
  }

  hide(): void {
    this.visible = false;
    this._onRevive = null;
    this._onGiveUp = null;
  }
}
