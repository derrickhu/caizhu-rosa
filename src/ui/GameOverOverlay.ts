import * as PIXI from 'pixi.js';
import { Game } from '@/core/Game';
import { TweenManager, Ease } from '@/core/TweenManager';
import { EventBus } from '@/core/EventBus';
import { shareClassicRecord } from '@/core/ShareService';
import { loadImageTexture } from '@/utils/imageTexture';
import { createCandyTextStyle, getHeavyFont } from '@/utils/fontLoader';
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

const CONFETTI_COLS = [0xFFE052, 0xFF5C87, 0x45E3FF, 0x4AE66E, 0xB37DFF, 0xFFFFFF];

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

  show(score: number, bestScore: number, isNewRecord = score > 0 && score >= bestScore): void {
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
    header.y = Math.max(Game.safeTop + 124, Math.round(H * 0.14));
    header.scale.set(0.45);
    header.alpha = 0;
    this._headerLayer.addChild(header);

    header.addChild(stageRibbon(isNewRecord ? '刷新纪录' : '本局结算', isNewRecord, 522));

    const hero = this._podium;
    const scoreY = Math.round(H * 0.630);
    hero.setRecord(isNewRecord);
    hero.x = cx;
    hero.y = hero.fitBetween(header.y + 104, scoreY - 94);
    hero.scale.set(0.45);
    hero.alpha = 0;
    this._heroLayer.addChild(hero);

    // 3. Frameless Open-Space Score Odometer + Record Callout Pill
    const scoreWrap = new PIXI.Container();
    scoreWrap.x = cx;
    scoreWrap.y = scoreY;
    scoreWrap.alpha = 0;
    this._scoreLayer.addChild(scoreWrap);

    const caption = new PIXI.Text('最终得分', new PIXI.TextStyle({
      fontFamily: getHeavyFont(),
      fontSize: 22,
      fontWeight: 'bold',
      fill: 0xD8F0FF,
    }));
    caption.anchor.set(0.5);
    caption.y = -52;
    scoreWrap.addChild(caption);

    const scoreTxt = new PIXI.Text('0', createCandyTextStyle({
      fontSize: 76,
      fill: ['#FFFFFF', '#FFE46B'],
      stroke: 0x0E3A85,
      strokeThickness: 8.5,
      shadowColor: 0x081C4D,
      shadowDistance: 4,
    }));
    scoreTxt.anchor.set(0.5);
    scoreTxt.y = 2;
    scoreWrap.addChild(scoreTxt);

    const bestPill = new PIXI.Graphics();
    bestPill.lineStyle(2, isNewRecord ? 0xFFE680 : 0xA2D6FF, 0.55);
    bestPill.beginFill(isNewRecord ? 0xFF5A78 : 0x164DB8, isNewRecord ? 0.94 : 0.58);
    bestPill.drawRoundedRect(-186, 52, 372, 42, 21);
    bestPill.endFill();
    scoreWrap.addChild(bestPill);

    const bestTxt = new PIXI.Text(
      isNewRecord ? '创造了新的个人纪录' : score === bestScore ? '追平个人纪录'
        : `纪录 ${bestScore} 分 · 还差 ${bestScore - score} 分`,
      new PIXI.TextStyle({
        fontFamily: getHeavyFont(),
        fontSize: 20,
        fontWeight: 'bold',
        fill: 0xFFFFFF,
      }),
    );
    bestTxt.anchor.set(0.5);
    bestTxt.scale.set(Math.min(1, 342 / bestTxt.width));
    bestTxt.y = 73;
    scoreWrap.addChild(bestTxt);

    // 4. Modern Glossy 3D CTAs
    this._btnLayer.x = cx;
    this._btnLayer.y = Math.round(H * 0.802);
    this._btnLayer.scale.set(0.6);
    this._btnLayer.alpha = 0;

    if (isNewRecord) {
      const shareBtn = createJellyButton({
        label: '炫耀战绩',
        variant: 'honey',
        width: 248,
        height: 84,
        fontSize: 28,
        onTap: () => shareClassicRecord(this._recordShareScore),
      });
      shareBtn.x = -136;
      shareBtn.y = 0;
      this._btnLayer.addChild(shareBtn);

      const restartBtn = createJellyButton({
        label: '再来一局',
        variant: 'jade',
        width: 248,
        height: 84,
        fontSize: 28,
        onTap: () => {
          this.hide();
          EventBus.emit('game:restart');
        },
      });
      restartBtn.x = 136;
      restartBtn.y = 0;
      this._btnLayer.addChild(restartBtn);
    } else {
      const restartBtn = createJellyButton({
        label: '再来一局',
        variant: 'jade',
        width: 448,
        height: 102,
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
      if (i % 3 === 0 && this._star) {
        const sp = new PIXI.Sprite(this._star);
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
      p.node.alpha = rem < 0.25 ? rem / 0.25 * 0.70 : 0.70;
    }
  }

  hide(): void {
    this.visible = false;
  }
}
