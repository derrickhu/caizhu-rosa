import * as PIXI from 'pixi.js';
import { Game } from '@/core/Game';
import { TweenManager, Ease } from '@/core/TweenManager';
import { AudioManager } from '@/core/AudioManager';
import { loadImageTexture } from '@/utils/imageTexture';
import { getHeavyFont } from '@/utils/fontLoader';
import {
  createJellyButton,
  createModernFloatingCard,
  createTheaterBackdrop,
} from '@/ui/NineSliceUi';
import { ResultStage } from './ResultStage';
import { stageRibbon } from './StageRibbon';

export interface ClassicReviveShowOptions {
  score: number;
  bestScore: number;
  onRevive: () => void;
  onDecline: () => void;
}

/** Clean 3-Zone Bright Toy Boutique Classic Revive Theater matching Level Fail & Victory. */
export class ClassicReviveOverlay extends PIXI.Container {
  private _backdropRoot = new PIXI.Container();
  private _spotLeft: PIXI.Graphics | null = null;
  private _spotRight: PIXI.Graphics | null = null;
  private _stage = new PIXI.Container();

  private _headerWrap = new PIXI.Container();
  private readonly _heroWrap = new ResultStage('seated');

  private _cardWrap = new PIXI.Container();
  private _cardW = 564;
  private _cardH = 248;
  private _scoreText!: PIXI.Text;
  private _hintText!: PIXI.Text;
  private _heartSprite: PIXI.Sprite | null = null;
  private _heartHalo: PIXI.Sprite | null = null;

  private _btnLayer = new PIXI.Container();

  private _onRevive: (() => void) | null = null;
  private _onDecline: (() => void) | null = null;
  private _clock = 0;

  constructor() {
    super();
    this.visible = false;
    this.eventMode = 'static';
    this._buildTheater();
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
    this._headerWrap.addChild(stageRibbon('棋盘满啦', false, 480));

    this._heroWrap.x = cx;
    this._stage.addChild(this._heroWrap);

    this._cardW = Math.min(564, W - 76);
    this._cardH = 248;
    this._cardWrap.x = cx;
    this._cardWrap.y = Math.round(H * 0.606);
    this._stage.addChild(this._cardWrap);
    this._cardWrap.addChild(createModernFloatingCard(this._cardW, this._cardH));

    this._scoreText = new PIXI.Text('0 分', new PIXI.TextStyle({
      fontFamily: getHeavyFont(),
      fontSize: 44,
      fontWeight: 'bold',
      fill: 0x1A3E6E,
    }));
    this._scoreText.anchor.set(0.5);
    this._scoreText.y = -76;
    this._cardWrap.addChild(this._scoreText);

    this._hintText = new PIXI.Text('', new PIXI.TextStyle({
      fontFamily: getHeavyFont(),
      fontSize: 20,
      fontWeight: 'bold',
      fill: 0x5E7FA6,
      align: 'center',
    }));
    this._hintText.anchor.set(0.5);
    this._hintText.y = -32;
    this._cardWrap.addChild(this._hintText);

    const stripW = this._cardW - 52;
    const stripH = 102;
    const stripY = 46;
    const stripBg = new PIXI.Graphics();
    stripBg.beginFill(0xEDF5FF, 1);
    stripBg.drawRoundedRect(-stripW / 2, stripY - stripH / 2, stripW, stripH, 24);
    stripBg.endFill();
    this._cardWrap.addChild(stripBg);

    const heartX = -stripW / 2 + 58;
    void Promise.all([
      loadImageTexture('subpkg_assets/images/vfx/vfx_soft_glow.png'),
      loadImageTexture('subpkg_assets/images/ui/icon_revive_heart.png'),
    ]).then(([glow, heart]) => {
      if (this.destroyed || this._heartSprite) return;
      if (glow) {
        const hh = new PIXI.Sprite(glow);
        hh.anchor.set(0.5);
        hh.blendMode = PIXI.BLEND_MODES.ADD;
        hh.position.set(heartX, stripY);
        hh.width = 112;
        hh.height = 112;
        hh.tint = 0xFF8AA4;
        hh.alpha = 0.45;
        this._cardWrap.addChild(hh);
        this._heartHalo = hh;
      }
      if (heart) {
        const hs = new PIXI.Sprite(heart);
        hs.anchor.set(0.5);
        hs.position.set(heartX, stripY);
        hs.scale.set(74 / Math.max(1, hs.texture.width));
        this._cardWrap.addChild(hs);
        this._heartSprite = hs;
      }
    });

    const textX = heartX + 58;
    const t1 = new PIXI.Text('清除约四成棋子，保留分数', new PIXI.TextStyle({
      fontFamily: getHeavyFont(),
      fontSize: 23,
      fontWeight: 'bold',
      fill: 0x1A3E6E,
    }));
    t1.anchor.set(0, 0.5);
    t1.position.set(textX, stripY - 16);
    this._cardWrap.addChild(t1);

    const ruleNote = new PIXI.Text('每局最多复活 1 次', new PIXI.TextStyle({
      fontFamily: getHeavyFont(),
      fontSize: 19,
      fontWeight: 'bold',
      fill: 0xB8620B,
    }));
    ruleNote.anchor.set(0, 0.5);
    ruleNote.position.set(textX, stripY + 18);
    this._cardWrap.addChild(ruleNote);

    this._btnLayer.x = cx;
    this._btnLayer.y = Math.round(H * 0.812);
    this._stage.addChild(this._btnLayer);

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

    const declineBtn = new PIXI.Container();
    declineBtn.y = 88;
    const dw = 204;
    const dh = 52;
    declineBtn.eventMode = 'static';
    declineBtn.cursor = 'pointer';
    declineBtn.hitArea = new PIXI.RoundedRectangle(-dw / 2, -dh / 2, dw, dh, dh / 2);
    const dbg = new PIXI.Graphics();
    dbg.lineStyle(1.5, 0xFFFFFF, 0.28);
    dbg.beginFill(0xFFFFFF, 0.12);
    dbg.drawRoundedRect(-dw / 2, -dh / 2, dw, dh, dh / 2);
    dbg.endFill();
    declineBtn.addChild(dbg);
    const dtxt = new PIXI.Text('直接结算', new PIXI.TextStyle({
      fontFamily: getHeavyFont(),
      fontSize: 23,
      fontWeight: 'bold',
      fill: 0xE8F4FF,
    }));
    dtxt.anchor.set(0.5);
    declineBtn.addChild(dtxt);
    declineBtn.on('pointerdown', () => declineBtn.scale.set(0.94));
    declineBtn.on('pointerup', () => declineBtn.scale.set(1));
    declineBtn.on('pointerupoutside', () => declineBtn.scale.set(1));
    declineBtn.on('pointertap', () => {
      AudioManager.play('button');
      const cb = this._onDecline;
      this.hide();
      cb?.();
    });
    this._btnLayer.addChild(declineBtn);
  }

  show(opts: ClassicReviveShowOptions): void {
    this._onRevive = opts.onRevive;
    this._onDecline = opts.onDecline;
    this._clock = 0;

    this._scoreText.text = `${opts.score} 分`;
    if (opts.score >= opts.bestScore && opts.score > 0) {
      this._hintText.text = '正在刷新个人最高纪录！';
    } else {
      const gap = Math.max(1, opts.bestScore - opts.score);
      this._hintText.text = gap <= 120
        ? `距离最高纪录仅差 ${gap} 分`
        : `历史最高 ${opts.bestScore} 分`;
    }

    if (this.parent) this.parent.addChild(this);

    const H = Game.logicHeight;
    this._backdropRoot.alpha = 0;
    this._headerWrap.scale.set(0.75);
    this._headerWrap.alpha = 0;
    this._headerWrap.y = Math.max(Game.safeTop + 102, Math.round(H * 0.12));

    const cardTargetY = Math.round(H * 0.606);
    const cardTop = cardTargetY - this._cardH / 2;
    this._heroWrap.y = this._heroWrap.fitBetween(this._headerWrap.y + 72, cardTop - 8);
    this._heroWrap.scale.set(0.55);
    this._heroWrap.alpha = 0;

    this._cardWrap.y = cardTargetY + 26;
    this._cardWrap.alpha = 0;
    this._btnLayer.scale.set(0.72);
    this._btnLayer.alpha = 0;
    this.visible = true;

    TweenManager.to({ target: this._backdropRoot, props: { alpha: 1 }, duration: 0.22 });
    TweenManager.to({ target: this._headerWrap, props: { alpha: 1 }, duration: 0.20, delay: 0.04 });
    TweenManager.to({ target: this._headerWrap.scale, props: { x: 1, y: 1 }, duration: 0.32, delay: 0.04, ease: Ease.easeOutBack });
    TweenManager.to({ target: this._heroWrap, props: { alpha: 1 }, duration: 0.24, delay: 0.06 });
    TweenManager.to({ target: this._heroWrap.scale, props: { x: 1, y: 1 }, duration: 0.36, delay: 0.06, ease: Ease.easeOutBack });
    TweenManager.to({ target: this._cardWrap, props: { y: cardTargetY, alpha: 1 }, duration: 0.30, delay: 0.14, ease: Ease.easeOutBack });
    TweenManager.to({ target: this._btnLayer, props: { alpha: 1 }, duration: 0.22, delay: 0.24 });
    TweenManager.to({ target: this._btnLayer.scale, props: { x: 1, y: 1 }, duration: 0.32, delay: 0.24, ease: Ease.easeOutBack });
  }

  update(dt: number): void {
    if (!this.visible || this.destroyed) return;
    this._clock += dt;
    if (this._spotLeft) this._spotLeft.rotation = Math.sin(this._clock * 0.75) * 0.06;
    if (this._spotRight) this._spotRight.rotation = -Math.sin(this._clock * 0.7 + 1.0) * 0.06;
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
    this._onDecline = null;
  }
}
