import * as PIXI from 'pixi.js';
import { Game } from '@/core/Game';
import { TweenManager, Ease } from '@/core/TweenManager';
import { EventBus } from '@/core/EventBus';
import { shareClassicRecord } from '@/core/ShareService';
import { loadImageTexture } from '@/utils/imageTexture';
import { createCandyTextStyle, getHeavyFont } from '@/utils/fontLoader';
import {
  attachButtonGlossSheen,
  createModernPlayButton,
  createTheaterBackdrop,
} from '@/ui/NineSliceUi';

interface ConfettiPiece {
  node: PIXI.DisplayObject;
  vx: number;
  vy: number;
  gravity: number;
  rotSpeed: number;
  life: number;
  maxLife: number;
}

const UI = 'subpkg_assets/images/ui/';
const CONFETTI_COLS = [0xFFD93D, 0xFF5E7E, 0x38BDF8, 0x4ADE80, 0xFB923C, 0xC084FC];

/**
 * Frameless Commercial Trophy Settlement Theater for Classic & Daily Modes (v1.2.0):
 *   - ZERO clunky brown wood box or flat beige rectangles!
 *   - New Record: Crimson-Gold Dual-Trumpet Ribbon ("刷新纪录!") + Gleaming 3D Gold Trophy on Coins
 *     + Floating Ruby Crown + Foil Confetti + Rolling Golden Score + Gold "炫耀战绩" & Lime "再来一局"!
 *   - Normal End: Sleek Curved Gold Ribbon ("本局结算") + 3D Trophy on Coins + Rolling Score + "再来一局"!
 */
export class GameOverOverlay extends PIXI.Container {
  private _backdropRoot = new PIXI.Container();
  private _spotLeft: PIXI.Graphics | null = null;
  private _spotRight: PIXI.Graphics | null = null;
  private _fxLayer = new PIXI.Container();
  private _stage = new PIXI.Container();

  private _headerLayer = new PIXI.Container();
  private _heroLayer = new PIXI.Container();
  private _scoreLayer = new PIXI.Container();
  private _btnLayer = new PIXI.Container();

  private _haloSprite: PIXI.Sprite | null = null;
  private _trophyNode: PIXI.DisplayObject | null = null;
  private _crownNode: PIXI.DisplayObject | null = null;
  private _primaryBtn: PIXI.Container | null = null;
  private _primarySheen: PIXI.Graphics | null = null;

  private _textures: {
    ribbonTrumpets?: PIXI.Texture | null;
    ribbonGold?: PIXI.Texture | null;
    trophyCoins?: PIXI.Texture | null;
    pedestal?: PIXI.Texture | null;
    crown?: PIXI.Texture | null;
    glow?: PIXI.Texture | null;
    star?: PIXI.Texture | null;
  } = {};

  private _particles: ConfettiPiece[] = [];
  private _scoreRoll = { val: 0 };
  private _clock = 0;
  private _recordShareScore = 0;

  constructor() {
    super();
    this.visible = false;
    this.eventMode = 'static';

    const W = Game.logicWidth;
    const H = Game.logicHeight;
    const theater = createTheaterBackdrop(W, H, 'victory');
    this._backdropRoot = theater.root;
    this._spotLeft = theater.spotLeft;
    this._spotRight = theater.spotRight;
    this.addChild(this._backdropRoot);

    this.addChild(this._fxLayer);
    this._stage.eventMode = 'static';
    this._stage.addChild(this._headerLayer, this._heroLayer, this._scoreLayer, this._btnLayer);
    this.addChild(this._stage);

    void Promise.all([
      loadImageTexture(`${UI}ribbon_celebration_trumpets.png`),
      loadImageTexture(`${UI}ribbon_gold_modern.png`),
      loadImageTexture(`${UI}trophy_coins_3d.png`),
      loadImageTexture(`${UI}stage_pedestal_3d.png`),
      loadImageTexture(`${UI}icon_crown_3d.png`),
      loadImageTexture('subpkg_assets/images/vfx/vfx_soft_glow.png'),
      loadImageTexture('subpkg_assets/images/vfx/fx_star_gold.png'),
    ]).then(([ribbonTrumpets, ribbonGold, trophyCoins, pedestal, crown, glow, star]) => {
      if (this.destroyed) return;
      this._textures = { ribbonTrumpets, ribbonGold, trophyCoins, pedestal, crown, glow, star };
    });
  }

  show(score: number, bestScore: number): void {
    const isNewRecord = score > 0 && score >= bestScore;
    this._recordShareScore = score;
    this._clock = 0;
    this._particles = [];
    this._fxLayer.removeChildren();
    this._headerLayer.removeChildren();
    this._heroLayer.removeChildren();
    this._scoreLayer.removeChildren();
    this._btnLayer.removeChildren();
    this._haloSprite = null;
    this._trophyNode = null;
    this._crownNode = null;
    this._primaryBtn = null;
    this._primarySheen = null;

    const W = Game.logicWidth;
    const H = Game.logicHeight;
    const cx = W / 2;

    // 1. Top Celebration Ribbon (Trumpets on New Record, Sleek Gold on Normal)
    const header = new PIXI.Container();
    header.x = cx;
    header.y = Math.max(Game.safeTop + 124, Math.round(H * 0.14));
    header.scale.set(0.45);
    header.alpha = 0;
    this._headerLayer.addChild(header);

    const ribTex = isNewRecord ? this._textures.ribbonTrumpets : this._textures.ribbonGold;
    if (ribTex) {
      const sp = new PIXI.Sprite(ribTex);
      sp.anchor.set(0.5);
      const rw = isNewRecord ? Math.min(580, W - 64) : Math.min(510, W - 110);
      sp.width = rw;
      sp.height = rw * (ribTex.height / Math.max(1, ribTex.width));
      header.addChild(sp);
    }
    const title = new PIXI.Text(isNewRecord ? '刷新纪录!' : '本局结算', createCandyTextStyle({
      fontSize: 48,
      fill: '#FFFFFF',
      stroke: isNewRecord ? 0x7A0E1E : 0x8F4304,
      strokeThickness: 7.5,
      shadowColor: 0x3D0A06,
      shadowDistance: 2.5,
    }));
    title.anchor.set(0.5);
    title.y = isNewRecord ? 8 : -8;
    header.addChild(title);

    // 2. Hero 3D Gold Trophy Cup on Sparkling Coins Mound (Royal Match Well Done style!)
    const hero = new PIXI.Container();
    hero.x = cx;
    hero.y = Math.round(H * 0.405);
    hero.scale.set(0.45);
    hero.alpha = 0;
    this._heroLayer.addChild(hero);

    if (this._textures.glow) {
      const halo = new PIXI.Sprite(this._textures.glow);
      halo.anchor.set(0.5);
      halo.blendMode = PIXI.BLEND_MODES.ADD;
      halo.width = 500;
      halo.height = 500;
      halo.tint = 0xFFE378;
      halo.alpha = 0.65;
      hero.addChild(halo);
      this._haloSprite = halo;
    }
    if (this._textures.pedestal) {
      const ped = new PIXI.Sprite(this._textures.pedestal);
      ped.anchor.set(0.5);
      ped.width = 350;
      ped.height = Math.round(350 * (this._textures.pedestal.height / Math.max(1, this._textures.pedestal.width)));
      ped.y = 88;
      hero.addChild(ped);
    }
    if (this._textures.trophyCoins) {
      const tr = new PIXI.Sprite(this._textures.trophyCoins);
      tr.anchor.set(0.5);
      tr.width = 256;
      tr.height = Math.round(256 * (this._textures.trophyCoins.height / Math.max(1, this._textures.trophyCoins.width)));
      tr.y = -32;
      hero.addChild(tr);
      this._trophyNode = tr;
    }
    if (isNewRecord && this._textures.crown) {
      const cr = new PIXI.Sprite(this._textures.crown);
      cr.anchor.set(0.5);
      cr.width = 86;
      cr.height = 68;
      cr.y = -172;
      cr.rotation = -0.06;
      hero.addChild(cr);
      this._crownNode = cr;
    }

    // 3. Frameless Open-Space Score Odometer + Record Callout Pill
    const scoreWrap = new PIXI.Container();
    scoreWrap.x = cx;
    scoreWrap.y = Math.round(H * 0.615);
    scoreWrap.alpha = 0;
    this._scoreLayer.addChild(scoreWrap);

    const caption = new PIXI.Text('最终得分', new PIXI.TextStyle({
      fontFamily: getHeavyFont(),
      fontSize: 22,
      fontWeight: 'bold',
      fill: 0xCFE3FF,
    }));
    caption.anchor.set(0.5);
    caption.y = -58;
    scoreWrap.addChild(caption);

    const scoreTxt = new PIXI.Text('0', createCandyTextStyle({
      fontSize: 76,
      fill: ['#FFFDF0', '#FFD43B'],
      stroke: 0x7A3904,
      strokeThickness: 8.5,
      shadowColor: 0x0A102E,
      shadowDistance: 4,
    }));
    scoreTxt.anchor.set(0.5);
    scoreTxt.y = 2;
    scoreWrap.addChild(scoreTxt);

    const bestPill = new PIXI.Graphics();
    bestPill.beginFill(isNewRecord ? 0xFF5A5F : 0xFFFFFF, isNewRecord ? 0.94 : 0.14);
    bestPill.drawRoundedRect(-186, 52, 372, 42, 21);
    bestPill.endFill();
    scoreWrap.addChild(bestPill);

    const bestTxt = new PIXI.Text(
      isNewRecord ? '太强啦！创造了全新个人纪录！' : `历史最高纪录：${bestScore} 分`,
      new PIXI.TextStyle({
        fontFamily: getHeavyFont(),
        fontSize: 20,
        fontWeight: 'bold',
        fill: isNewRecord ? 0xFFFFFF : 0xDCEBFF,
      }),
    );
    bestTxt.anchor.set(0.5);
    bestTxt.y = 73;
    scoreWrap.addChild(bestTxt);

    // 4. Modern Glossy 3D CTAs
    this._btnLayer.x = cx;
    this._btnLayer.y = Math.round(H * 0.802);
    this._btnLayer.scale.set(0.6);
    this._btnLayer.alpha = 0;

    if (isNewRecord) {
      const shareBtn = createModernPlayButton({
        label: '炫耀战绩',
        variant: 'gold',
        width: 224,
        height: 84,
        fontSize: 28,
        onTap: () => shareClassicRecord(this._recordShareScore),
      });
      shareBtn.x = -124;
      shareBtn.y = 0;
      this._btnLayer.addChild(shareBtn);

      const restartBtn = createModernPlayButton({
        label: '再来一局',
        variant: 'play_lime',
        width: 224,
        height: 84,
        fontSize: 28,
        onTap: () => {
          this.hide();
          EventBus.emit('game:restart');
        },
      });
      restartBtn.x = 124;
      restartBtn.y = 0;
      this._primaryBtn = restartBtn;
      this._primarySheen = attachButtonGlossSheen(restartBtn, 224, 84);
      this._btnLayer.addChild(restartBtn);
    } else {
      const restartBtn = createModernPlayButton({
        label: '再来一局',
        variant: 'play_lime',
        width: 400,
        height: 92,
        fontSize: 33,
        onTap: () => {
          this.hide();
          EventBus.emit('game:restart');
        },
      });
      restartBtn.y = 0;
      this._primaryBtn = restartBtn;
      this._primarySheen = attachButtonGlossSheen(restartBtn, 400, 92);
      this._btnLayer.addChild(restartBtn);
    }

    this._backdropRoot.alpha = 0;
    this.visible = true;

    TweenManager.to({ target: this._backdropRoot, props: { alpha: 1 }, duration: 0.22 });
    TweenManager.to({ target: header.scale, props: { x: 1, y: 1 }, duration: 0.36, delay: 0.04, ease: Ease.easeOutBack });
    TweenManager.to({ target: header, props: { alpha: 1 }, duration: 0.20, delay: 0.04 });
    TweenManager.to({ target: hero.scale, props: { x: 1, y: 1 }, duration: 0.42, delay: 0.08, ease: Ease.easeOutBack });
    TweenManager.to({ target: hero, props: { alpha: 1 }, duration: 0.24, delay: 0.08 });
    TweenManager.to({ target: scoreWrap, props: { alpha: 1 }, duration: 0.28, delay: 0.16 });
    TweenManager.to({ target: this._btnLayer, props: { alpha: 1 }, duration: 0.22, delay: 0.28 });
    TweenManager.to({ target: this._btnLayer.scale, props: { x: 1, y: 1 }, duration: 0.34, delay: 0.28, ease: Ease.easeOutBack });

    TweenManager.cancelTarget(this._scoreRoll);
    this._scoreRoll.val = 0;
    TweenManager.to({
      target: this._scoreRoll,
      props: { val: score },
      duration: 0.65,
      delay: 0.20,
      ease: Ease.easeOutQuad,
      onUpdate: () => {
        if (!scoreTxt.destroyed) scoreTxt.text = String(Math.round(this._scoreRoll.val));
      },
      onComplete: () => {
        if (!scoreTxt.destroyed) scoreTxt.text = String(score);
      },
    });

    if (isNewRecord) {
      this._fireConfetti(cx, Math.round(H * 0.36), 36);
    }
  }

  private _fireConfetti(cx: number, cy: number, count: number): void {
    for (let i = 0; i < count; i++) {
      let node: PIXI.DisplayObject;
      if (i % 3 === 0 && this._textures.star) {
        const sp = new PIXI.Sprite(this._textures.star);
        sp.anchor.set(0.5);
        sp.width = 22 + Math.random() * 18;
        sp.height = sp.width;
        node = sp;
      } else {
        const g = new PIXI.Graphics();
        g.beginFill(CONFETTI_COLS[i % CONFETTI_COLS.length], 1);
        g.drawRoundedRect(-7, -4, 14, 8, 2.5);
        g.endFill();
        node = g;
      }
      node.x = cx;
      node.y = cy;
      this._fxLayer.addChild(node);
      const a = (Math.PI * 2 * i) / count + (Math.random() - 0.5) * 0.35;
      const spd = 250 + Math.random() * 380;
      this._particles.push({
        node,
        vx: Math.cos(a) * spd,
        vy: Math.sin(a) * spd - 180,
        gravity: 560,
        rotSpeed: (Math.random() - 0.5) * 10,
        life: 0,
        maxLife: 2.2 + Math.random() * 1.0,
      });
    }
  }

  update(dt: number): void {
    if (!this.visible || this.destroyed) return;
    this._clock += dt;
    if (this._spotLeft) this._spotLeft.rotation = Math.sin(this._clock * 0.9) * 0.08;
    if (this._spotRight) this._spotRight.rotation = -Math.sin(this._clock * 0.85 + 0.9) * 0.08;
    if (this._haloSprite && !this._haloSprite.destroyed) {
      const s = 1 + Math.sin(this._clock * 2.8) * 0.06;
      this._haloSprite.scale.set(s);
    }
    if (this._trophyNode && !this._trophyNode.destroyed) {
      this._trophyNode.y = -32 + Math.sin(this._clock * 3.4) * 5;
    }
    if (this._crownNode && !this._crownNode.destroyed) {
      this._crownNode.y = -172 + Math.sin(this._clock * 3.4 + 0.6) * 7;
      this._crownNode.rotation = -0.06 + Math.sin(this._clock * 2.2) * 0.06;
    }
    if (this._primaryBtn && !this._primaryBtn.destroyed && this._clock > 0.7) {
      const pulse = 1 + Math.sin((this._clock - 0.7) * 3.8) * 0.025;
      this._primaryBtn.scale.set(pulse);
    }
    if (this._primarySheen && !this._primarySheen.destroyed) {
      const c = (this._clock % 2.4) / 2.4;
      this._primarySheen.x = c < 0.36 ? -290 + (c / 0.36) * 600 : -290;
    }
    for (let i = this._particles.length - 1; i >= 0; i--) {
      const p = this._particles[i];
      p.life += dt;
      if (p.life >= p.maxLife || p.node.destroyed) {
        if (!p.node.destroyed) p.node.destroy();
        this._particles.splice(i, 1);
        continue;
      }
      p.vy += p.gravity * dt;
      p.node.x += p.vx * dt;
      p.node.y += p.vy * dt;
      p.node.rotation += p.rotSpeed * dt;
      const rem = 1 - p.life / p.maxLife;
      p.node.alpha = rem < 0.25 ? rem / 0.25 : 1;
    }
  }

  hide(): void {
    this.visible = false;
  }
}
