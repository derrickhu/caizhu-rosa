import * as PIXI from 'pixi.js';
import { Game } from '@/core/Game';
import { TweenManager, Ease } from '@/core/TweenManager';
import { EventBus } from '@/core/EventBus';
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
  canRevive: boolean;
  onRevive?: () => void;
}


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
  private _barFillGfx = new PIXI.Graphics();
  private _barMaxW = 460;
  private _details!: PIXI.Text;

  private _reviveWrap = new PIXI.Container();
  private _heartSprite: PIXI.Sprite | null = null;
  private _heartHalo: PIXI.Sprite | null = null;

  private _btnLayer = new PIXI.Container();

  private _textures: {
    heart?: PIXI.Texture | null;
    glow?: PIXI.Texture | null;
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

    this._headerWrap.addChild(stageRibbon('棋盘满了', false, 476));
    this._levelSubText = new PIXI.Text('', new PIXI.TextStyle({
      fontFamily: getHeavyFont(),
      fontSize: 23,
      fontWeight: 'bold',
      fill: 0xD8EEFF,
      dropShadow: true,
      dropShadowColor: 0x0A153A,
      dropShadowDistance: 2,
      dropShadowBlur: 4,
    }));
    this._levelSubText.anchor.set(0.5);
    this._levelSubText.y = 87;
    this._headerWrap.addChild(this._levelSubText);

    this._heroWrap.x = cx;
    this._stage.addChild(this._heroWrap);

    // 3. Frameless Luminous Gap Progress Meter directly in open twilight space
    this._meterWrap.x = cx;
    this._meterWrap.y = Math.round(H * 0.525);
    this._stage.addChild(this._meterWrap);

    this._mainReadout = new PIXI.Text('', createCandyTextStyle({
      fontSize: 46,
      fill: ['#FFFFFF', '#FFE57A'],
      stroke: 0x11367A,
      strokeThickness: 7,
      shadowColor: 0x091336,
      shadowDistance: 3,
    }));
    this._mainReadout.anchor.set(0.5);
    this._mainReadout.y = -32;
    this._meterWrap.addChild(this._mainReadout);

    const barTrack = new PIXI.Graphics();
    barTrack.lineStyle(3.5, 0xB8DCFF, 0.90);
    barTrack.beginFill(0x132C66, 1);
    barTrack.drawRoundedRect(-this._barMaxW / 2, 4, this._barMaxW, 28, 14);
    barTrack.endFill();
    this._meterWrap.addChild(barTrack);

    this._barFillGfx.x = -this._barMaxW / 2;
    this._barFillGfx.y = 4;
    this._meterWrap.addChild(this._barFillGfx);

    const scorePill = new PIXI.Graphics();
    scorePill.lineStyle(2, 0x8FC6FF, 0.42);
    scorePill.beginFill(0x16387D, 0.72);
    scorePill.drawRoundedRect(-158, 48, 316, 38, 19);
    scorePill.endFill();
    this._meterWrap.addChild(scorePill);

    this._details = new PIXI.Text('', new PIXI.TextStyle({
      fontFamily: getHeavyFont(),
      fontSize: 22,
      fontWeight: 'bold',
      fill: 0xFFFFFF,
    }));
    this._details.anchor.set(0.5);
    this._details.y = 67;
    this._meterWrap.addChild(this._details);

    // 4. Floating Heartbeat Ruby Heart Revive Showcase (zero box!)
    this._reviveWrap.x = cx;
    this._reviveWrap.y = Math.round(H * 0.678);
    this._stage.addChild(this._reviveWrap);

    // 5. Modern Glossy 3D Action CTAs
    this._btnLayer.x = cx;
    this._btnLayer.y = Math.round(H * 0.798);
    this._stage.addChild(this._btnLayer);
  }

  private _drawProgressBar(ratio: number): void {
    const r = Math.min(1, Math.max(0.05, ratio));
    const fw = Math.max(22, Math.round((this._barMaxW - 8) * r));
    this._barFillGfx.clear();
    this._barFillGfx.beginFill(r >= 0.78 ? 0xFF6B81 : 0xFFB627, 1);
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
      const advice = getLevelDef(opts.levelId).enableSynthesis
        ? '试试连成六颗，合成火箭清出通路'
        : '先给下一颗留条路';
      const tip = new PIXI.Text(advice, new PIXI.TextStyle({
        fontFamily: getHeavyFont(),
        fontSize: 26,
        fontWeight: 'bold',
        fill: 0xD8EEFF,
      }));
      tip.anchor.set(0.5);
      this._reviveWrap.addChild(tip);
      return;
    }

    // Frosted cobalt-glass floating pill holding pulsing 3D Ruby Heart + crisp revive pitch
    const dock = new PIXI.Graphics();
    dock.lineStyle(2.5, 0x9AD0FF, 0.50);
    dock.beginFill(0x143375, 0.62);
    dock.drawRoundedRect(-274, -48, 548, 96, 48);
    dock.endFill();
    this._reviveWrap.addChild(dock);

    if (this._textures.glow) {
      const halo = new PIXI.Sprite(this._textures.glow);
      halo.anchor.set(0.5);
      halo.blendMode = PIXI.BLEND_MODES.ADD;
      halo.x = -196;
      halo.width = 148;
      halo.height = 148;
      halo.tint = 0xFF7B98;
      halo.alpha = 0.72;
      this._reviveWrap.addChild(halo);
      this._heartHalo = halo;
    }
    if (this._textures.heart) {
      const heart = new PIXI.Sprite(this._textures.heart);
      heart.anchor.set(0.5);
      heart.x = -196;
      heart.scale.set(82 / heart.texture.width);
      this._reviveWrap.addChild(heart);
      this._heartSprite = heart;
    }

    const t1 = new PIXI.Text('保留分数，继续挑战', createCandyTextStyle({
      fontSize: 27,
      fill: '#FFFFFF',
      stroke: 0x10306B,
      strokeThickness: 4.5,
      shadowDistance: 1.5,
    }));
    t1.anchor.set(0.5);
    t1.x = 46;
    t1.y = -15;
    this._reviveWrap.addChild(t1);

    const t2 = new PIXI.Text('看完视频，清除约四成棋子', new PIXI.TextStyle({
      fontFamily: getHeavyFont(),
      fontSize: 21,
      fontWeight: 'bold',
      fill: 0xFFE580,
    }));
    t2.anchor.set(0.5);
    t2.x = 46;
    t2.y = 20;
    this._reviveWrap.addChild(t2);
  }

  private _rebuildButtons(opts: LevelFailShowOptions): void {
    this._btnLayer.removeChildren();

    if (opts.canRevive) {
      const reviveBtn = createJellyButton({
        label: '看视频复活',
        variant: 'honey',
        width: 432,
        height: 98,
        fontSize: 36,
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
        width: 220,
        height: 76,
        fontSize: 27,
        onTap: () => {
          this.hide();
          EventBus.emit('level:retry');
        },
      });
      retryBtn.x = -120;
      retryBtn.y = 102;
      this._btnLayer.addChild(retryBtn);

      const homeBtn = createJellyButton({
        label: '返回首页',
        variant: 'linen',
        width: 220,
        height: 76,
        fontSize: 27,
        onTap: () => {
          this.hide();
          EventBus.emit('level:home');
        },
      });
      homeBtn.x = 120;
      homeBtn.y = 102;
      this._btnLayer.addChild(homeBtn);
    } else {
      const retryBtn = createJellyButton({
        label: '重新挑战',
        variant: 'jade',
        width: 420,
        height: 90,
        fontSize: 36,
        onTap: () => {
          this.hide();
          EventBus.emit('level:retry');
        },
      });
      retryBtn.y = 0;
      this._btnLayer.addChild(retryBtn);

      const homeBtn = createJellyButton({
        label: '返回首页',
        variant: 'linen',
        width: 256,
        height: 64,
        fontSize: 27,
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
    this._levelSubText.text = `第 ${opts.levelId} 关`;
    this._mainReadout.text = `还差 ${gap} 分`;
    this._mainReadout.scale.set(1);
    this._mainReadout.scale.set(Math.min(1, 474 / this._mainReadout.width));
    this._details.text = `${opts.score} / ${opts.targetScore} 分`;
    this._details.scale.set(1);
    this._details.scale.set(Math.min(1, 288 / this._details.width));
    this._renderReviveHero(opts);
    this._rebuildButtons(opts);

    const H = Game.logicHeight;
    this._backdropRoot.alpha = 0;

    this._headerWrap.scale.set(0.75);
    this._headerWrap.alpha = 0;

    this._headerWrap.y = Math.max(Game.safeTop + 109, Math.round(H * 0.115));
    const heroTargetY = this._heroWrap.fitBetween(this._headerWrap.y + this._levelSubText.y + 23, this._meterWrap.y - 74);
    this._heroWrap.y = heroTargetY - 36;
    this._heroWrap.scale.set(0.5);
    this._heroWrap.alpha = 0;

    this._meterWrap.alpha = 0;
    this._reviveWrap.alpha = 0;
    this._btnLayer.scale.set(0.6);
    this._btnLayer.alpha = 0;

    this.visible = true;
    Platform.vibrateShort('light');

    TweenManager.to({ target: this._backdropRoot, props: { alpha: 1 }, duration: 0.22 });
    TweenManager.to({ target: this._headerWrap, props: { alpha: 1 }, duration: 0.18, delay: 0.05 });
    TweenManager.to({ target: this._headerWrap.scale, props: { x: 1, y: 1 }, duration: 0.32, delay: 0.05, ease: Ease.easeOutBack });

    TweenManager.to({ target: this._heroWrap, props: { y: heroTargetY, alpha: 1 }, duration: 0.42, delay: 0.04, ease: Ease.easeOutBounce });
    TweenManager.to({ target: this._heroWrap.scale, props: { x: 1, y: 1 }, duration: 0.36, delay: 0.04, ease: Ease.easeOutQuad });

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

    this._heroWrap.animate(this._clock);
    if (this._heartSprite && !this._heartSprite.destroyed) {
      const beat = 1 + Math.pow(Math.max(0, Math.sin(this._clock * 4.4)), 4) * 0.14;
      this._heartSprite.scale.set(82 * beat / this._heartSprite.texture.width);
    }
    if (this._heartHalo && !this._heartHalo.destroyed) {
      this._heartHalo.alpha = 0.32 + Math.sin(this._clock * 4.4) * 0.08;
    }

  }

  hide(): void {
    this.visible = false;
    this._onRevive = null;
  }
}
