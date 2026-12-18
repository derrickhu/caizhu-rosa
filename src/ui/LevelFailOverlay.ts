import * as PIXI from 'pixi.js';
import { Game } from '@/core/Game';
import { TweenManager, Ease } from '@/core/TweenManager';
import { EventBus } from '@/core/EventBus';
import { AudioManager } from '@/core/AudioManager';
import { Platform } from '@/core/PlatformService';
import { loadImageTexture } from '@/utils/imageTexture';
import { getHeavyFont } from '@/utils/fontLoader';
import {
  createJellyButton,
  createModernFloatingCard,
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

/**
 * Clean 3-Zone Bright Toy Boutique Fail / Revive Theater:
 *  Zone 1 (Hero):  Starless Sky-Blue Gem Ribbon ("棋盘满了") + "第 N 关" + Large Cute Seated Shiba
 *  Zone 2 (Card):  ONE clean Pearl-White Porcelain Card (Gap Headline + Progress Bar + Revive Offer / Tip)
 *  Zone 3 (Dock):  Prominent Honey-Gold "看视频复活" + Clean Secondary Row ("重新挑战" / subtle "返回首页")
 */
export class LevelFailOverlay extends PIXI.Container {
  private _backdropRoot = new PIXI.Container();
  private _spotLeft: PIXI.Graphics | null = null;
  private _spotRight: PIXI.Graphics | null = null;
  private _stage = new PIXI.Container();

  private _headerWrap = new PIXI.Container();
  private _levelSubText!: PIXI.Text;
  private readonly _heroWrap = new ResultStage('seated');

  private _cardWrap = new PIXI.Container();
  private _cardW = 564;
  private _cardH = 248;
  private _mainReadout!: PIXI.Text;
  private _details!: PIXI.Text;
  private _barFillGfx = new PIXI.Graphics();
  private _barMaxW = 492;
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
        this._renderReviveRow(this._lastOpts);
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

    // ── Zone 1: Starless Sky-Blue Gem Ribbon + Level Label + Large Seated Shiba ──
    this._headerWrap.x = cx;
    this._stage.addChild(this._headerWrap);

    this._headerWrap.addChild(stageRibbon('棋盘满了', false, 480));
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
    this._levelSubText.y = 66;
    this._headerWrap.addChild(this._levelSubText);

    this._heroWrap.x = cx;
    this._stage.addChild(this._heroWrap);

    // ── Zone 2: ONE Clean Pearl-White Porcelain Card ──
    this._cardW = Math.min(564, W - 76);
    this._cardH = 248;
    this._barMaxW = this._cardW - 68;
    this._cardWrap.x = cx;
    this._cardWrap.y = Math.round(H * 0.606);
    this._stage.addChild(this._cardWrap);

    this._cardWrap.addChild(createModernFloatingCard(this._cardW, this._cardH));

    this._mainReadout = new PIXI.Text('', new PIXI.TextStyle({
      fontFamily: getHeavyFont(),
      fontSize: 38,
      fontWeight: 'bold',
      fill: 0x1A3E6E,
    }));
    this._mainReadout.anchor.set(0, 0.5);
    this._mainReadout.position.set(-this._cardW / 2 + 34, -76);
    this._cardWrap.addChild(this._mainReadout);

    this._details = new PIXI.Text('', new PIXI.TextStyle({
      fontFamily: getHeavyFont(),
      fontSize: 21,
      fontWeight: 'bold',
      fill: 0x5E7FA6,
    }));
    this._details.anchor.set(1, 0.5);
    this._details.position.set(this._cardW / 2 - 34, -72);
    this._cardWrap.addChild(this._details);

    const barTrack = new PIXI.Graphics();
    barTrack.beginFill(0xD8E8F8, 1);
    barTrack.drawRoundedRect(-this._barMaxW / 2, -40, this._barMaxW, 22, 11);
    barTrack.endFill();
    this._cardWrap.addChild(barTrack);

    this._barFillGfx.x = -this._barMaxW / 2;
    this._barFillGfx.y = -40;
    this._cardWrap.addChild(this._barFillGfx);

    this._reviveWrap.position.set(0, 46);
    this._cardWrap.addChild(this._reviveWrap);

    // ── Zone 3: Clean Action Dock ──
    this._btnLayer.x = cx;
    this._btnLayer.y = Math.round(H * 0.806);
    this._stage.addChild(this._btnLayer);
  }

  private _drawProgressBar(ratio: number): void {
    const r = Math.min(1, Math.max(0.06, ratio));
    const fw = Math.max(20, Math.round(this._barMaxW * r));
    this._barFillGfx.clear();
    this._barFillGfx.beginFill(r >= 0.78 ? 0xFF6B81 : 0xFFB020, 1);
    this._barFillGfx.drawRoundedRect(0, 0, fw, 22, 11);
    this._barFillGfx.endFill();
    if (fw > 16) {
      this._barFillGfx.beginFill(0xFFFFFF, 0.44);
      this._barFillGfx.drawRoundedRect(6, 3, fw - 12, 6, 3);
      this._barFillGfx.endFill();
    }
  }

  private _renderReviveRow(opts: LevelFailShowOptions): void {
    this._reviveWrap.removeChildren();
    this._heartSprite = null;
    this._heartHalo = null;

    const stripW = this._cardW - 52;
    const stripH = 102;
    const stripBg = new PIXI.Graphics();
    stripBg.beginFill(0xEDF5FF, 1);
    stripBg.drawRoundedRect(-stripW / 2, -stripH / 2, stripW, stripH, 24);
    stripBg.endFill();
    this._reviveWrap.addChild(stripBg);

    if (!opts.canRevive) {
      const advice = getLevelDef(opts.levelId).enableSynthesis
        ? '试试连成六颗，合成火箭清出通路'
        : '先给下一颗留条路';
      const tip = new PIXI.Text(advice, new PIXI.TextStyle({
        fontFamily: getHeavyFont(),
        fontSize: 23,
        fontWeight: 'bold',
        fill: 0x2A5282,
      }));
      tip.anchor.set(0.5);
      this._reviveWrap.addChild(tip);
      return;
    }

    const heartX = -stripW / 2 + 58;
    if (this._textures.glow) {
      const halo = new PIXI.Sprite(this._textures.glow);
      halo.anchor.set(0.5);
      halo.blendMode = PIXI.BLEND_MODES.ADD;
      halo.x = heartX;
      halo.width = 112;
      halo.height = 112;
      halo.tint = 0xFF8AA4;
      halo.alpha = 0.45;
      this._reviveWrap.addChild(halo);
      this._heartHalo = halo;
    }
    if (this._textures.heart) {
      const heart = new PIXI.Sprite(this._textures.heart);
      heart.anchor.set(0.5);
      heart.x = heartX;
      heart.scale.set(74 / Math.max(1, heart.texture.width));
      this._reviveWrap.addChild(heart);
      this._heartSprite = heart;
    }

    const textX = heartX + 58;
    const t1 = new PIXI.Text('保留分数，继续挑战', new PIXI.TextStyle({
      fontFamily: getHeavyFont(),
      fontSize: 25,
      fontWeight: 'bold',
      fill: 0x1A3E6E,
    }));
    t1.anchor.set(0, 0.5);
    t1.position.set(textX, -16);
    this._reviveWrap.addChild(t1);

    const t2 = new PIXI.Text('看视频清除约四成棋子', new PIXI.TextStyle({
      fontFamily: getHeavyFont(),
      fontSize: 20,
      fontWeight: 'bold',
      fill: 0xB8620B,
    }));
    t2.anchor.set(0, 0.5);
    t2.position.set(textX, 18);
    this._reviveWrap.addChild(t2);
  }

  private _createSubtleHomeLink(w: number, h: number, onTap: () => void): PIXI.Container {
    const c = new PIXI.Container();
    c.eventMode = 'static';
    c.cursor = 'pointer';
    c.hitArea = new PIXI.RoundedRectangle(-w / 2, -h / 2, w, h, h / 2);

    const bg = new PIXI.Graphics();
    bg.lineStyle(1.5, 0xFFFFFF, 0.28);
    bg.beginFill(0xFFFFFF, 0.12);
    bg.drawRoundedRect(-w / 2, -h / 2, w, h, h / 2);
    bg.endFill();
    c.addChild(bg);

    const txt = new PIXI.Text('返回首页', new PIXI.TextStyle({
      fontFamily: getHeavyFont(),
      fontSize: 23,
      fontWeight: 'bold',
      fill: 0xE8F4FF,
    }));
    txt.anchor.set(0.5);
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
        width: 424,
        height: 92,
        fontSize: 34,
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
        width: 212,
        height: 68,
        fontSize: 25,
        onTap: () => {
          this.hide();
          EventBus.emit('level:retry');
        },
      });
      retryBtn.position.set(-108, 92);
      this._btnLayer.addChild(retryBtn);

      const homeBtn = this._createSubtleHomeLink(188, 60, () => {
        this.hide();
        EventBus.emit('level:home');
      });
      homeBtn.position.set(112, 92);
      this._btnLayer.addChild(homeBtn);
    } else {
      const retryBtn = createJellyButton({
        label: '重新挑战',
        variant: 'jade',
        width: 424,
        height: 92,
        fontSize: 36,
        onTap: () => {
          this.hide();
          EventBus.emit('level:retry');
        },
      });
      retryBtn.y = 0;
      this._btnLayer.addChild(retryBtn);

      const homeBtn = this._createSubtleHomeLink(204, 52, () => {
        this.hide();
        EventBus.emit('level:home');
      });
      homeBtn.y = 88;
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
    this._details.text = `${opts.score} / ${opts.targetScore} 分`;
    this._renderReviveRow(opts);
    this._rebuildButtons(opts);

    const H = Game.logicHeight;
    this._backdropRoot.alpha = 0;
    this._headerWrap.scale.set(0.75);
    this._headerWrap.alpha = 0;
    this._headerWrap.y = Math.max(Game.safeTop + 98, Math.round(H * 0.115));

    const cardTargetY = Math.round(H * 0.606);
    const cardTop = cardTargetY - this._cardH / 2;
    const heroTargetY = this._heroWrap.fitBetween(this._headerWrap.y + 84, cardTop - 8);
    this._heroWrap.y = heroTargetY - 26;
    this._heroWrap.scale.set(0.55);
    this._heroWrap.alpha = 0;

    this._cardWrap.y = cardTargetY + 26;
    this._cardWrap.alpha = 0;
    this._btnLayer.scale.set(0.72);
    this._btnLayer.alpha = 0;

    this.visible = true;
    Platform.vibrateShort('light');

    TweenManager.to({ target: this._backdropRoot, props: { alpha: 1 }, duration: 0.22 });
    TweenManager.to({ target: this._headerWrap, props: { alpha: 1 }, duration: 0.18, delay: 0.04 });
    TweenManager.to({ target: this._headerWrap.scale, props: { x: 1, y: 1 }, duration: 0.32, delay: 0.04, ease: Ease.easeOutBack });

    TweenManager.to({ target: this._heroWrap, props: { y: heroTargetY, alpha: 1 }, duration: 0.38, delay: 0.06, ease: Ease.easeOutBack });
    TweenManager.to({ target: this._heroWrap.scale, props: { x: 1, y: 1 }, duration: 0.34, delay: 0.06, ease: Ease.easeOutQuad });

    TweenManager.to({ target: this._cardWrap, props: { y: cardTargetY, alpha: 1 }, duration: 0.30, delay: 0.14, ease: Ease.easeOutBack });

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
      this._spotLeft.rotation = Math.sin(this._clock * 0.75) * 0.06;
    }
    if (this._spotRight && !this._spotRight.destroyed) {
      this._spotRight.rotation = -Math.sin(this._clock * 0.7 + 1.0) * 0.06;
    }

    this._heroWrap.animate(this._clock);
    if (this._heartSprite && !this._heartSprite.destroyed) {
      const beat = 1 + Math.pow(Math.max(0, Math.sin(this._clock * 4.4)), 4) * 0.12;
      this._heartSprite.scale.set(74 * beat / Math.max(1, this._heartSprite.texture.width));
    }
    if (this._heartHalo && !this._heartHalo.destroyed) {
      this._heartHalo.alpha = 0.28 + Math.sin(this._clock * 4.4) * 0.08;
    }
  }

  hide(): void {
    this.visible = false;
    this._onRevive = null;
  }
}
