import * as PIXI from 'pixi.js';
import { Game } from '@/core/Game';
import { TweenManager, Ease } from '@/core/TweenManager';
import { EventBus } from '@/core/EventBus';
import { shareClassicRecord } from '@/core/ShareService';
import { loadImageTexture, addImageSprite } from '@/utils/imageTexture';
import { createCandyTextStyle } from '@/utils/fontLoader';
import {
  createJellyButton,
  createTheaterBackdrop,
} from '@/ui/NineSliceUi';
import { ResultStage } from './ResultStage';
import { stageRibbon } from './StageRibbon';

interface ConfettiPiece {
  node: PIXI.DisplayObject;
  vx: number;
  vy: number;
  gravity: number;
  rotSpeed: number;
  life: number;
  maxLife: number;
}

const CONFETTI_COLS = [0xFFE052, 0xFF6B8A, 0x5CE1FF, 0x4AE66E, 0xFFFFFF];

/** Frameless Commercial Classic GameOver Stage (ZERO White Box!). */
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

  private readonly _podium = new ResultStage('cup');
  private _star?: PIXI.Texture | null;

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

    void loadImageTexture('subpkg_assets/images/vfx/fx_star_gold.png').then(star => {
      if (!this.destroyed) this._star = star;
    });
  }

  show(score: number, bestScore: number, isNewRecord = score > 0 && score >= bestScore, coinsEarned = 0): void {
    this._recordShareScore = score;
    this._clock = 0;
    this._particles = [];
    this._fxLayer.removeChildren();
    this._headerLayer.removeChildren();
    this._heroLayer.removeChildren();
    this._scoreLayer.removeChildren();
    this._btnLayer.removeChildren();

    const W = Game.logicWidth;
    const H = Game.logicHeight;
    const cx = W / 2;

    const header = new PIXI.Container();
    header.x = cx;
    header.y = Math.max(Game.safeTop + 106, Math.round(H * 0.125));
    header.scale.set(0.55);
    header.alpha = 0;
    this._headerLayer.addChild(header);

    header.addChild(stageRibbon(isNewRecord ? '刷新纪录' : '本局结算', isNewRecord, 504));

    const scoreY = Math.round(H * 0.618);
    const hero = this._podium;
    hero.setRecord(isNewRecord);
    hero.x = cx;
    hero.y = hero.fitBetween(header.y + 78, scoreY - 70);
    hero.scale.set(0.55);
    hero.alpha = 0;
    this._heroLayer.addChild(hero);

    // Frameless Sculpted 3D Gold Score & Record Callout directly on sunburst stage!
    const scoreWrap = new PIXI.Container();
    scoreWrap.x = cx;
    scoreWrap.y = scoreY;
    scoreWrap.alpha = 0;
    this._scoreLayer.addChild(scoreWrap);

    const scoreTxt = new PIXI.Text('0', createCandyTextStyle({
      fontSize: 82,
      fill: ['#FFFFFF', '#FFE46B'],
      stroke: 0x0D3688,
      strokeThickness: 9,
      shadowColor: 0x071C4F,
      shadowDistance: 4.5,
    }));
    scoreTxt.anchor.set(0.5);
    scoreTxt.y = -12;
    scoreWrap.addChild(scoreTxt);

    const bestLabel = isNewRecord
      ? '创造了新的个人纪录'
      : score === bestScore
        ? '追平个人纪录'
        : `历史最高 ${bestScore} 分 · 还差 ${bestScore - score} 分`;
    const bestTxt = new PIXI.Text(bestLabel, createCandyTextStyle({
      fontSize: 24,
      fill: isNewRecord ? '#FFE985' : '#D8EEFF',
      stroke: 0x0B2E78,
      strokeThickness: 4,
      shadowDistance: 1.5,
    }));
    bestTxt.anchor.set(0.5);
    bestTxt.y = 56;
    scoreWrap.addChild(bestTxt);

    if (coinsEarned > 0) {
      const cPill = new PIXI.Container();
      cPill.y = 104;
      const cg = new PIXI.Graphics();
      cg.lineStyle(2, 0xFFE696, 0.95);
      cg.beginFill(0x0B2B73, 0.88);
      cg.drawRoundedRect(-90, -18, 180, 36, 18);
      cg.endFill();
      cPill.addChild(cg);
      const ci = new PIXI.Container();
      ci.position.set(-54, 0);
      cPill.addChild(ci);
      addImageSprite(ci, 'subpkg_assets/images/ui/icon_gacha_coin_3d.png', sp => {
        sp.anchor.set(0.5); sp.width = 28; sp.height = 28;
      });
      const ct = new PIXI.Text(`+${coinsEarned} 扭蛋币`, createCandyTextStyle({
        fontSize: 18, fill: '#FFE985', stroke: 0x08235C, strokeThickness: 3, shadowDistance: 1,
      }));
      ct.anchor.set(0, 0.5);
      ct.position.set(-34, -1);
      cPill.addChild(ct);
      scoreWrap.addChild(cPill);
    }

    this._btnLayer.x = cx;
    this._btnLayer.y = Math.round(H * 0.816);
    this._btnLayer.scale.set(0.72);
    this._btnLayer.alpha = 0;

    if (isNewRecord) {
      const shareBtn = createJellyButton({
        label: '炫耀战绩',
        variant: 'honey',
        width: 244,
        height: 86,
        fontSize: 28,
        onTap: () => shareClassicRecord(this._recordShareScore),
      });
      shareBtn.position.set(-134, 0);
      this._btnLayer.addChild(shareBtn);

      const restartBtn = createJellyButton({
        label: '再来一局',
        variant: 'jade',
        width: 244,
        height: 86,
        fontSize: 28,
        onTap: () => {
          this.hide();
          EventBus.emit('game:restart');
        },
      });
      restartBtn.position.set(134, 0);
      this._btnLayer.addChild(restartBtn);
    } else {
      const restartBtn = createJellyButton({
        label: '再来一局',
        variant: 'jade',
        width: 428,
        height: 96,
        fontSize: 38,
        onTap: () => {
          this.hide();
          EventBus.emit('game:restart');
        },
      });
      restartBtn.y = 0;
      this._btnLayer.addChild(restartBtn);
    }

    this._backdropRoot.alpha = 0;
    this.visible = true;

    TweenManager.to({ target: this._backdropRoot, props: { alpha: 1 }, duration: 0.22 });
    TweenManager.to({ target: header.scale, props: { x: 1, y: 1 }, duration: 0.34, delay: 0.04, ease: Ease.easeOutBack });
    TweenManager.to({ target: header, props: { alpha: 1 }, duration: 0.20, delay: 0.04 });
    TweenManager.to({ target: hero.scale, props: { x: 1, y: 1 }, duration: 0.38, delay: 0.08, ease: Ease.easeOutBack });
    TweenManager.to({ target: hero, props: { alpha: 1 }, duration: 0.22, delay: 0.08 });
    TweenManager.to({ target: scoreWrap, props: { alpha: 1 }, duration: 0.26, delay: 0.14 });
    TweenManager.to({ target: this._btnLayer, props: { alpha: 1 }, duration: 0.22, delay: 0.24 });
    TweenManager.to({ target: this._btnLayer.scale, props: { x: 1, y: 1 }, duration: 0.32, delay: 0.24, ease: Ease.easeOutBack });

    TweenManager.cancelTarget(this._scoreRoll);
    this._scoreRoll.val = 0;
    TweenManager.to({
      target: this._scoreRoll,
      props: { val: score },
      duration: 0.60,
      delay: 0.18,
      ease: Ease.easeOutQuad,
      onUpdate: () => {
        if (!scoreTxt.destroyed) scoreTxt.text = String(Math.round(this._scoreRoll.val));
      },
      onComplete: () => {
        if (!scoreTxt.destroyed) scoreTxt.text = String(score);
      },
    });

    if (isNewRecord) {
      this._fireConfetti(cx, Math.round(H * 0.32), 26);
    }
  }

  private _fireConfetti(cx: number, cy: number, count: number): void {
    for (let i = 0; i < count; i++) {
      let node: PIXI.DisplayObject;
      if (i % 3 === 0 && this._star) {
        const sp = new PIXI.Sprite(this._star);
        sp.anchor.set(0.5);
        sp.width = 20 + Math.random() * 16;
        sp.height = sp.width;
        node = sp;
      } else {
        const g = new PIXI.Graphics();
        g.beginFill(CONFETTI_COLS[i % CONFETTI_COLS.length], 0.92);
        g.drawRoundedRect(-6, -3.5, 12, 7, 2);
        g.endFill();
        node = g;
      }
      node.x = cx;
      node.y = cy;
      this._fxLayer.addChild(node);
      const a = (Math.PI * 2 * i) / count + (Math.random() - 0.5) * 0.35;
      const spd = 220 + Math.random() * 340;
      this._particles.push({
        node,
        vx: Math.cos(a) * spd,
        vy: Math.sin(a) * spd - 160,
        gravity: 540,
        rotSpeed: (Math.random() - 0.5) * 9,
        life: 0,
        maxLife: 2.0 + Math.random() * 0.8,
      });
    }
  }

  update(dt: number): void {
    if (!this.visible || this.destroyed) return;
    this._clock += dt;
    if (this._spotLeft) this._spotLeft.alpha = 0.85 + Math.sin(this._clock * 2.1) * 0.15;
    if (this._spotRight) this._spotRight.alpha = 0.82 + Math.cos(this._clock * 1.8) * 0.15;
    this._podium.animate(this._clock);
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
      p.node.alpha = rem < 0.25 ? rem / 0.25 * 0.62 : 0.62;
    }
  }

  hide(): void {
    this.visible = false;
  }
}
