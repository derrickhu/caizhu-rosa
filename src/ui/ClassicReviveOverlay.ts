import * as PIXI from 'pixi.js';
import { Game } from '@/core/Game';
import { TweenManager, Ease } from '@/core/TweenManager';
import { AudioManager } from '@/core/AudioManager';
import { loadImageTexture } from '@/utils/imageTexture';
import { createCandyTextStyle, getHeavyFont } from '@/utils/fontLoader';
import {
  attachButtonGlossSheen,
  createModernPlayButton,
  createTheaterBackdrop,
} from '@/ui/NineSliceUi';

export interface ClassicReviveShowOptions {
  score: number;
  bestScore: number;
  onRevive: () => void;
  onDecline: () => void;
}

const UI = 'subpkg_assets/images/ui/';

/**
 * Frameless Expressive Classic Revive Theater (v1.2.0 — ZERO brown wood box or flat beige card!):
 * Dizzy Pixar Shiba on 3D crimson-gold stage + curved coral ribbon + luminous floating score
 * + pulsing faceted Ruby Heart + electric-lime AD "看广告复活继续" CTA!
 */
export class ClassicReviveOverlay extends PIXI.Container {
  private _backdropRoot = new PIXI.Container();
  private _spotLeft: PIXI.Graphics | null = null;
  private _spotRight: PIXI.Graphics | null = null;
  private _stage = new PIXI.Container();

  private _headerWrap = new PIXI.Container();
  private _heroWrap = new PIXI.Container();
  private _shibaSprite: PIXI.Sprite | null = null;
  private _orbitStars: PIXI.Sprite[] = [];

  private _infoWrap = new PIXI.Container();
  private _scoreText!: PIXI.Text;
  private _hintText!: PIXI.Text;
  private _heartSprite: PIXI.Sprite | null = null;
  private _heartHalo: PIXI.Sprite | null = null;

  private _btnLayer = new PIXI.Container();
  private _primaryBtn: PIXI.Container | null = null;
  private _primarySheen: PIXI.Graphics | null = null;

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

    // 1. Sleek Curved Coral Ribbon ("棋盘满啦!")
    this._headerWrap.x = cx;
    this._headerWrap.y = Math.max(Game.safeTop + 104, Math.round(H * 0.112));
    this._stage.addChild(this._headerWrap);

    const ribbonHolder = new PIXI.Container();
    this._headerWrap.addChild(ribbonHolder);
    void loadImageTexture(`${UI}ribbon_coral_modern.png`).then((tex) => {
      if (!tex || ribbonHolder.destroyed) return;
      const sp = new PIXI.Sprite(tex);
      sp.anchor.set(0.5);
      const rw = Math.min(516, W - 110);
      sp.width = rw;
      sp.height = rw * (tex.height / Math.max(1, tex.width));
      ribbonHolder.addChild(sp);
    });

    const title = new PIXI.Text('棋盘满啦!', createCandyTextStyle({
      fontSize: 48,
      fill: '#FFFFFF',
      stroke: 0x88132B,
      strokeThickness: 7,
      shadowColor: 0x450515,
      shadowDistance: 2.5,
    }));
    title.anchor.set(0.5);
    title.y = -8;
    this._headerWrap.addChild(title);

    // 2. Dizzy Pixar Shiba on 3D Spotlight Stage Pedestal
    this._heroWrap.x = cx;
    this._heroWrap.y = Math.round(H * 0.345);
    this._stage.addChild(this._heroWrap);

    void Promise.all([
      loadImageTexture('subpkg_assets/images/vfx/vfx_soft_glow.png'),
      loadImageTexture(`${UI}stage_pedestal_3d.png`),
      loadImageTexture(`${UI}fail_hero_shiba.png`),
      loadImageTexture('subpkg_assets/images/vfx/fx_star_gold.png'),
      loadImageTexture(`${UI}icon_revive_heart.png`),
    ]).then(([glow, ped, shiba, star, heart]) => {
      if (this.destroyed) return;
      if (glow) {
        const h = new PIXI.Sprite(glow);
        h.anchor.set(0.5);
        h.blendMode = PIXI.BLEND_MODES.ADD;
        h.width = 430;
        h.height = 430;
        h.y = -34;
        h.tint = 0xFF8C7A;
        h.alpha = 0.5;
        this._heroWrap.addChild(h);
      }
      if (ped) {
        const p = new PIXI.Sprite(ped);
        p.anchor.set(0.5);
        p.width = 316;
        p.height = Math.round(316 * (ped.height / Math.max(1, ped.width)));
        p.y = 72;
        this._heroWrap.addChild(p);
      }
      if (shiba) {
        const s = new PIXI.Sprite(shiba);
        s.anchor.set(0.5);
        s.width = 250;
        s.height = 250;
        s.y = -38;
        this._heroWrap.addChild(s);
        this._shibaSprite = s;
      }
      if (star) {
        for (let i = 0; i < 3; i++) {
          const st = new PIXI.Sprite(star);
          st.anchor.set(0.5);
          const sz = i === 0 ? 30 : 22;
          st.width = sz;
          st.height = sz;
          this._heroWrap.addChild(st);
          this._orbitStars.push(st);
        }
      }
      if (heart && !this._heartSprite) {
        if (glow) {
          const hh = new PIXI.Sprite(glow);
          hh.anchor.set(0.5);
          hh.blendMode = PIXI.BLEND_MODES.ADD;
          hh.x = -196;
          hh.y = 122;
          hh.width = 136;
          hh.height = 136;
          hh.tint = 0xFF7B9C;
          hh.alpha = 0.68;
          this._infoWrap.addChild(hh);
          this._heartHalo = hh;
        }
        const hs = new PIXI.Sprite(heart);
        hs.anchor.set(0.5);
        hs.x = -196;
        hs.y = 122;
        hs.width = 96;
        hs.height = 96;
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
      fill: ['#FFFDF0', '#FFD43B'],
      stroke: 0x7A3904,
      strokeThickness: 8,
      shadowColor: 0x0A102E,
      shadowDistance: 4,
    }));
    this._scoreText.anchor.set(0.5);
    this._scoreText.y = -24;
    this._infoWrap.addChild(this._scoreText);

    this._hintText = new PIXI.Text('', new PIXI.TextStyle({
      fontFamily: getHeavyFont(),
      fontSize: 21,
      fontWeight: 'bold',
      fill: 0xFFE58F,
      align: 'center',
      wordWrap: true,
      wordWrapWidth: 500,
    }));
    this._hintText.anchor.set(0.5);
    this._hintText.y = 36;
    this._infoWrap.addChild(this._hintText);

    const dock = new PIXI.Graphics();
    dock.beginFill(0x0A1230, 0.48);
    dock.drawRoundedRect(-268, 76, 536, 92, 46);
    dock.endFill();
    this._infoWrap.addChild(dock);

    const t1 = new PIXI.Text('清空 1/3 棋盘 · 保留全部分数继续冲榜', createCandyTextStyle({
      fontSize: 21,
      fill: '#FFFFFF',
      stroke: 0x0F4C3A,
      strokeThickness: 4,
      shadowDistance: 1.5,
    }));
    t1.anchor.set(0.5);
    t1.x = 42;
    t1.y = 108;
    this._infoWrap.addChild(t1);

    const ruleNote = new PIXI.Text('公平规则 · 每局最多复活 1 次', new PIXI.TextStyle({
      fontFamily: getHeavyFont(),
      fontSize: 17,
      fontWeight: 'bold',
      fill: 0xA7F3D0,
    }));
    ruleNote.anchor.set(0.5);
    ruleNote.x = 42;
    ruleNote.y = 140;
    this._infoWrap.addChild(ruleNote);

    // 4. Glossy Modern CTAs
    this._btnLayer.x = cx;
    this._btnLayer.y = Math.round(H * 0.805);
    this._stage.addChild(this._btnLayer);

    const reviveBtn = createModernPlayButton({
      label: '看广告复活继续',
      variant: 'play_lime',
      width: 428,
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
    this._primarySheen = attachButtonGlossSheen(reviveBtn, 428, 92);
    this._btnLayer.addChild(reviveBtn);

    const declineBtn = new PIXI.Container();
    declineBtn.y = 92;
    declineBtn.eventMode = 'static';
    declineBtn.cursor = 'pointer';
    declineBtn.hitArea = new PIXI.RoundedRectangle(-110, -24, 220, 48, 24);
    const dg = new PIXI.Graphics();
    dg.beginFill(0xFFFFFF, 0.14);
    dg.drawRoundedRect(-96, -21, 192, 42, 21);
    dg.endFill();
    declineBtn.addChild(dg);
    const dt = new PIXI.Text('直接结算', new PIXI.TextStyle({
      fontFamily: getHeavyFont(),
      fontSize: 21,
      fontWeight: 'bold',
      fill: 0xD6E6FF,
    }));
    dt.anchor.set(0.5);
    declineBtn.addChild(dt);
    declineBtn.on('pointerdown', () => {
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
    if (this._shibaSprite && !this._shibaSprite.destroyed) {
      this._shibaSprite.rotation = Math.sin(this._clock * 3.2) * 0.05;
      this._shibaSprite.y = -38 + Math.sin(this._clock * 2.4) * 4;
    }
    this._orbitStars.forEach((st, idx) => {
      if (st.destroyed) return;
      const a = this._clock * 2.8 + (idx * Math.PI * 2) / 3;
      st.x = Math.cos(a) * 72;
      st.y = -146 + Math.sin(a) * 15;
      st.rotation = a;
    });
    if (this._heartSprite && !this._heartSprite.destroyed) {
      const beat = 1 + Math.pow(Math.max(0, Math.sin(this._clock * 4.4)), 4) * 0.13;
      this._heartSprite.width = 96 * beat;
      this._heartSprite.height = 96 * beat;
    }
    if (this._heartHalo && !this._heartHalo.destroyed) {
      this._heartHalo.alpha = 0.48 + Math.sin(this._clock * 4.4) * 0.22;
    }
    if (this._primaryBtn && !this._primaryBtn.destroyed && this._clock > 0.7) {
      const pulse = 1 + Math.sin((this._clock - 0.7) * 3.8) * 0.025;
      this._primaryBtn.scale.set(pulse);
    }
    if (this._primarySheen && !this._primarySheen.destroyed) {
      const c = (this._clock % 2.3) / 2.3;
      this._primarySheen.x = c < 0.36 ? -290 + (c / 0.36) * 600 : -290;
    }
  }

  hide(): void {
    this.visible = false;
    this._onRevive = null;
    this._onDecline = null;
  }
}
