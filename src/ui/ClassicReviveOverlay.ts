import * as PIXI from 'pixi.js';
import { Game } from '@/core/Game';
import { TweenManager, Ease } from '@/core/TweenManager';
import { loadImageTexture } from '@/utils/imageTexture';
import { createCandyTextStyle, getHeavyFont } from '@/utils/fontLoader';
import {
  createJellyButton,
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


export class ClassicReviveOverlay extends PIXI.Container {
  private _backdropRoot = new PIXI.Container();
  private _spotLeft: PIXI.Graphics | null = null;
  private _spotRight: PIXI.Graphics | null = null;
  private _stage = new PIXI.Container();

  private _headerWrap = new PIXI.Container();
  private readonly _heroWrap = new ResultStage('seated');

  private _infoWrap = new PIXI.Container();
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

    this._headerWrap.addChild(stageRibbon('棋盘满啦', false, 500));

    this._heroWrap.x = cx;
    this._stage.addChild(this._heroWrap);

    void Promise.all([
      loadImageTexture('subpkg_assets/images/vfx/vfx_soft_glow.png'),
      loadImageTexture('subpkg_assets/images/ui/icon_revive_heart.png'),
    ]).then(([glow, heart]) => {
      if (this.destroyed) return;
      if (heart && !this._heartSprite) {
        if (glow) {
          const hh = new PIXI.Sprite(glow);
          hh.anchor.set(0.5);
          hh.blendMode = PIXI.BLEND_MODES.ADD;
          hh.x = -196;
          hh.y = 122;
          hh.width = 136;
          hh.height = 136;
          hh.tint = 0xFF7B98;
          hh.alpha = 0.68;
          this._infoWrap.addChild(hh);
          this._heartHalo = hh;
        }
        const hs = new PIXI.Sprite(heart);
        hs.anchor.set(0.5);
        hs.x = -196;
        hs.y = 122;
        hs.scale.set(82 / hs.texture.width);
        this._infoWrap.addChild(hs);
        this._heartSprite = hs;
      }
    });

    // 3. Frameless Floating Score + Record Pitch + Heartbeat Revive Dock
    this._infoWrap.x = cx;
    this._infoWrap.y = Math.round(H * 0.545);
    this._stage.addChild(this._infoWrap);

    this._scoreText = new PIXI.Text('0 分', createCandyTextStyle({
      fontSize: 64,
      fill: ['#FFFFFF', '#FFE46B'],
      stroke: 0x11367A,
      strokeThickness: 8,
      shadowColor: 0x091336,
      shadowDistance: 4,
    }));
    this._scoreText.anchor.set(0.5);
    this._scoreText.y = -24;
    this._infoWrap.addChild(this._scoreText);

    this._hintText = new PIXI.Text('', new PIXI.TextStyle({
      fontFamily: getHeavyFont(),
      fontSize: 21,
      fontWeight: 'bold',
      fill: 0xD8EEFF,
      align: 'center',
      wordWrap: true,
      wordWrapWidth: 500,
    }));
    this._hintText.anchor.set(0.5);
    this._hintText.y = 36;
    this._infoWrap.addChild(this._hintText);

    const dock = new PIXI.Graphics();
    dock.lineStyle(2.5, 0x9AD0FF, 0.50);
    dock.beginFill(0x143375, 0.62);
    dock.drawRoundedRect(-268, 76, 536, 92, 46);
    dock.endFill();
    this._infoWrap.addChild(dock);

    const t1 = new PIXI.Text('清除约四成棋子，保留全部分数', createCandyTextStyle({
      fontSize: 21,
      fill: '#FFFFFF',
      stroke: 0x10306B,
      strokeThickness: 4,
      shadowDistance: 1.5,
    }));
    t1.anchor.set(0.5);
    t1.x = 42;
    t1.y = 108;
    this._infoWrap.addChild(t1);

    const ruleNote = new PIXI.Text('每局最多复活 1 次', new PIXI.TextStyle({
      fontFamily: getHeavyFont(),
      fontSize: 20,
      fontWeight: 'bold',
      fill: 0xFFE580,
    }));
    ruleNote.anchor.set(0.5);
    ruleNote.x = 42;
    ruleNote.y = 140;
    this._infoWrap.addChild(ruleNote);

    // 4. Glossy Modern CTAs
    this._btnLayer.x = cx;
    this._btnLayer.y = Math.round(H * 0.805);
    this._stage.addChild(this._btnLayer);

    const reviveBtn = createJellyButton({
      label: '看视频复活',
      variant: 'honey',
      width: 428,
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

    const declineBtn = createJellyButton({
      label: '直接结算', variant: 'linen', width: 244, height: 74, fontSize: 27,
      onTap: () => {
        const cb = this._onDecline;
        this.hide();
        cb?.();
      },
    });
    declineBtn.y = 108;
    this._btnLayer.addChild(declineBtn);
  }

  show(opts: ClassicReviveShowOptions): void {
    this._onRevive = opts.onRevive;
    this._onDecline = opts.onDecline;
    this._clock = 0;

    this._scoreText.text = `${opts.score} 分`;
    if (opts.score >= opts.bestScore && opts.score > 0) {
      this._hintText.text = '正在刷新个人最高纪录！继续冲更高分！';
    } else {
      const gap = Math.max(1, opts.bestScore - opts.score);
      this._hintText.text = gap <= 120
        ? `距离最高纪录仅差 ${gap} 分，一鼓作气突破它！`
        : `历史最高 ${opts.bestScore} 分 · 清盘再拼一把！`;
    }

    if (this.parent) this.parent.addChild(this);

    this._backdropRoot.alpha = 0;
    this._headerWrap.scale.set(1.25);
    this._headerWrap.alpha = 0;
    this._headerWrap.y = Math.max(Game.safeTop + 120, Math.round(Game.logicHeight * 0.13));
    this._heroWrap.y = this._heroWrap.fitBetween(this._headerWrap.y + 104, this._infoWrap.y - 80);
    this._heroWrap.scale.set(0.5);
    this._heroWrap.alpha = 0;
    this._infoWrap.alpha = 0;
    this._btnLayer.scale.set(0.6);
    this._btnLayer.alpha = 0;
    this.visible = true;

    TweenManager.to({ target: this._backdropRoot, props: { alpha: 1 }, duration: 0.22 });
    TweenManager.to({ target: this._headerWrap, props: { alpha: 1 }, duration: 0.2, delay: 0.04 });
    TweenManager.to({ target: this._headerWrap.scale, props: { x: 1, y: 1 }, duration: 0.34, delay: 0.04, ease: Ease.easeOutBack });
    TweenManager.to({ target: this._heroWrap, props: { alpha: 1 }, duration: 0.24, delay: 0.06 });
    TweenManager.to({ target: this._heroWrap.scale, props: { x: 1, y: 1 }, duration: 0.38, delay: 0.06, ease: Ease.easeOutBack });
    TweenManager.to({ target: this._infoWrap, props: { alpha: 1 }, duration: 0.26, delay: 0.16 });
    TweenManager.to({ target: this._btnLayer, props: { alpha: 1 }, duration: 0.22, delay: 0.26 });
    TweenManager.to({ target: this._btnLayer.scale, props: { x: 1, y: 1 }, duration: 0.34, delay: 0.26, ease: Ease.easeOutBack });
  }

  update(dt: number): void {
    if (!this.visible || this.destroyed) return;
    this._clock += dt;
    if (this._spotLeft) this._spotLeft.rotation = Math.sin(this._clock * 0.8) * 0.07;
    if (this._spotRight) this._spotRight.rotation = -Math.sin(this._clock * 0.75 + 1.0) * 0.07;
    this._heroWrap.animate(this._clock);
    if (this._heartSprite && !this._heartSprite.destroyed) {
      const beat = 1 + Math.pow(Math.max(0, Math.sin(this._clock * 4.4)), 4) * 0.13;
      this._heartSprite.scale.set(82 * beat / this._heartSprite.texture.width);
    }
    if (this._heartHalo && !this._heartHalo.destroyed) {
      this._heartHalo.alpha = 0.32 + Math.sin(this._clock * 4.4) * 0.08;
    }
  }

  hide(): void {
    this.visible = false;
    this._onRevive = null;
    this._onDecline = null;
  }
}
