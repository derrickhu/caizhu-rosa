import * as PIXI from 'pixi.js';
import { Game } from '@/core/Game';
import { TweenManager, Ease } from '@/core/TweenManager';
import { EventBus } from '@/core/EventBus';
import { AudioManager } from '@/core/AudioManager';
import { Platform } from '@/core/PlatformService';
import { loadImageTexture } from '@/utils/imageTexture';
import { WorkshopChest, ChestCeremony } from './ChestCeremony';
import type { PropType } from '@/config/PropConfig';
import { getHeavyFont } from '@/utils/fontLoader';
import {
  createJellyButton,
  createModernFloatingCard,
  createTheaterBackdrop,
} from '@/ui/NineSliceUi';
import { ResultStage } from './ResultStage';
import { stageRibbon } from './StageRibbon';

export interface MilestoneRewardInfo {
  propType?: PropType;
  propName: string;
  onDoubleClaim: () => Promise<boolean>;
}

export interface LevelCompleteShowOptions {
  levelId: number;
  chapterName: string;
  score: number;
  targetScore: number;
  clearStreak: number;
  nextGoalTeaser: string;
  milestoneReward?: MilestoneRewardInfo;
}

interface ConfettiParticle {
  node: PIXI.DisplayObject;
  vx: number;
  vy: number;
  gravity: number;
  drag: number;
  rotSpeed: number;
  flutterPhase: number;
  flutterSpeed: number;
  baseScale: number;
  life: number;
  maxLife: number;
}

const CONFETTI_COLORS = [0xFFE052, 0xFF6B8A, 0x5CE1FF, 0x4AE66E, 0xFFFFFF];

/**
 * Clean 3-Zone Bright Toy Boutique Victory Theater:
 *  Zone 1 (Hero):  Starless 3D Crown Ribbon ("通关成功") + "第 N 关" + Large Joyful Hero Shiba on sunburst halo
 *  Zone 2 (Card):  ONE clean Pearl-White Porcelain Summary Card (Score + Streak/Pass Badge + Blindbox Chest Bar)
 *  Zone 3 (Dock):  Prominent Emerald "下一关" primary CTA + Low-weight subtle "返回首页" link
 */
export class LevelCompleteOverlay extends PIXI.Container {
  private _backdropRoot = new PIXI.Container();
  private _spotLeft: PIXI.Graphics | null = null;
  private _spotRight: PIXI.Graphics | null = null;
  private _fxBackLayer = new PIXI.Container();
  private _stage = new PIXI.Container();
  private _fxFrontLayer = new PIXI.Container();

  private _headerLayer = new PIXI.Container();
  private _heroLayer = new PIXI.Container();
  private _infoLayer = new PIXI.Container();
  private _btnLayer = new PIXI.Container();

  private readonly _victory = new ResultStage('jump');
  private _ceremony: ChestCeremony | null = null;

  private _textures: {
    star?: PIXI.Texture | null;
    fxRibbon?: PIXI.Texture | null;
  } = {};

  private _particles: ConfettiParticle[] = [];
  private _clock = 0;
  private _rainTimer = 0;
  private _scoreRollState = { val: 0 };
  private _barRollState = { ratio: 0 };
  private _timers: ReturnType<typeof setTimeout>[] = [];

  constructor() {
    super();
    this.visible = false;
    this.eventMode = 'static';
    this._buildScaffold();
    this._preloadTextures();
  }

  private _preloadTextures(): void {
    void Promise.all([
      loadImageTexture('subpkg_assets/images/vfx/fx_star_gold.png'),
      loadImageTexture('subpkg_assets/images/vfx/fx_ribbon_coral.png'),
    ]).then(([star, fxRibbon]) => {
      if (!this.destroyed) this._textures = { star, fxRibbon };
    });
  }

  private _buildScaffold(): void {
    const W = Game.logicWidth;
    const H = Game.logicHeight;

    const theater = createTheaterBackdrop(W, H, 'victory');
    this._backdropRoot = theater.root;
    this._spotLeft = theater.spotLeft;
    this._spotRight = theater.spotRight;
    this.addChild(this._backdropRoot);

    this.addChild(this._fxBackLayer);
    this._stage.eventMode = 'static';
    this._fxFrontLayer.eventMode = this._fxBackLayer.eventMode = 'none';
    this._stage.addChild(this._headerLayer, this._heroLayer, this._infoLayer, this._btnLayer);
    this.addChild(this._stage);
    this.addChild(this._fxFrontLayer);
  }

  private _clearAll(): void {
    for (const t of this._timers) clearTimeout(t);
    this._timers = [];
    TweenManager.cancelTarget(this._backdropRoot);
    TweenManager.cancelTarget(this._btnLayer);
    TweenManager.cancelTarget(this._btnLayer.scale);
    TweenManager.cancelTarget(this._scoreRollState);
    TweenManager.cancelTarget(this._barRollState);
    this._particles = [];
    this._fxBackLayer.removeChildren();
    this._fxFrontLayer.removeChildren();
    this._headerLayer.removeChildren();
    this._heroLayer.removeChildren();
    this._infoLayer.removeChildren();
    this._btnLayer.removeChildren();
    this._ceremony?.destroy({ children: true });
    this._ceremony = null;
  }

  show(opts: LevelCompleteShowOptions): void {
    this._clearAll();
    this._clock = 0;
    this._rainTimer = 0;

    this._backdropRoot.alpha = 0;
    this.visible = true;
    Platform.vibrateShort('heavy');
    TweenManager.to({ target: this._backdropRoot, props: { alpha: 1 }, duration: 0.22, ease: Ease.easeOutQuad });

    if (opts.milestoneReward) {
      const W = Game.logicWidth;
      const H = Game.logicHeight;
      this._ceremony = new ChestCeremony(opts.levelId, opts.score, opts.milestoneReward, next => {
        this.hide();
        EventBus.emit(next ? 'level:next' : 'level:home');
      }, () => {
        this._fireConfettiFan(W * 0.12, H * 0.48, 14, true);
        this._fireConfettiFan(W * 0.88, H * 0.48, 14, true);
      });
      this._stage.addChild(this._ceremony);
    } else {
      this._playNormalVictory(opts);
    }
  }

  private _playNormalVictory(opts: LevelCompleteShowOptions): void {
    const W = Game.logicWidth;
    const H = Game.logicHeight;
    const cx = W / 2;

    // ── Zone 1: Starless 3D Crown Ribbon + Clean Level Label + Big Joyful Shiba ──
    const header = new PIXI.Container();
    header.x = cx;
    header.y = Math.max(Game.safeTop + 100, Math.round(H * 0.118));
    header.scale.set(0.52);
    header.alpha = 0;
    this._headerLayer.addChild(header);

    header.addChild(stageRibbon('通关成功', true, 496));
    const sub = new PIXI.Text(`第 ${opts.levelId} 关`, new PIXI.TextStyle({
      fontFamily: getHeavyFont(),
      fontSize: 24,
      fontWeight: 'bold',
      fill: 0xE6F4FF,
      dropShadow: true,
      dropShadowColor: 0x092466,
      dropShadowDistance: 2,
      dropShadowBlur: 4,
    }));
    sub.anchor.set(0.5);
    sub.y = 68;
    header.addChild(sub);

    TweenManager.to({ target: header.scale, props: { x: 1, y: 1 }, duration: 0.34, delay: 0.04, ease: Ease.easeOutBack });
    TweenManager.to({ target: header, props: { alpha: 1 }, duration: 0.20, delay: 0.04 });

    const cardW = Math.min(564, W - 76);
    const cardH = 244;
    const cardY = Math.round(H * 0.618);
    const cardTop = cardY - cardH / 2;

    const heroStage = this._victory;
    heroStage.x = cx;
    heroStage.y = heroStage.fitBetween(header.y + 84, cardTop - 10);
    heroStage.scale.set(0.55);
    heroStage.alpha = 0;
    this._heroLayer.addChild(heroStage);

    TweenManager.to({ target: heroStage.scale, props: { x: 1, y: 1 }, duration: 0.40, delay: 0.08, ease: Ease.easeOutBack });
    TweenManager.to({ target: heroStage, props: { alpha: 1 }, duration: 0.22, delay: 0.08 });

    // ── Zone 2: ONE Clean Pearl-White Porcelain Summary Card (Zero Floating Clutter!) ──
    const card = new PIXI.Container();
    card.x = cx;
    card.y = cardY + 26;
    card.alpha = 0;
    this._infoLayer.addChild(card);

    card.addChild(createModernFloatingCard(cardW, cardH));

    // Row 1 (Upper half): Score Odometer on Left + Clean Status / Streak Badge on Right
    const scoreCap = new PIXI.Text('本关得分', new PIXI.TextStyle({
      fontFamily: getHeavyFont(),
      fontSize: 20,
      fontWeight: 'bold',
      fill: 0x5E7FA6,
    }));
    scoreCap.anchor.set(0, 0.5);
    scoreCap.position.set(-cardW / 2 + 36, -82);
    card.addChild(scoreCap);

    const scoreTxt = new PIXI.Text('0 分', new PIXI.TextStyle({
      fontFamily: getHeavyFont(),
      fontSize: 48,
      fontWeight: 'bold',
      fill: 0x1A3E6E,
    }));
    scoreTxt.anchor.set(0, 0.5);
    scoreTxt.position.set(-cardW / 2 + 34, -40);
    card.addChild(scoreTxt);

    const hasStreak = opts.clearStreak >= 2;
    const badgeW = hasStreak ? 156 : 138;
    const badgeH = 44;
    const badgeX = cardW / 2 - 34 - badgeW / 2;
    const badgeY = -56;

    const badgeBg = new PIXI.Graphics();
    badgeBg.lineStyle(2, hasStreak ? 0xF5C249 : 0x59D180, 0.92);
    badgeBg.beginFill(hasStreak ? 0xFFF4D4 : 0xE5FAED, 1);
    badgeBg.drawRoundedRect(badgeX - badgeW / 2, badgeY - badgeH / 2, badgeW, badgeH, badgeH / 2);
    badgeBg.endFill();
    card.addChild(badgeBg);

    const badgeTxt = new PIXI.Text(
      hasStreak ? `连胜 ${opts.clearStreak} 关` : '已达标 ✓',
      new PIXI.TextStyle({
        fontFamily: getHeavyFont(),
        fontSize: 21,
        fontWeight: 'bold',
        fill: hasStreak ? 0xB85B06 : 0x13823A,
      }),
    );
    badgeTxt.anchor.set(0.5);
    badgeTxt.position.set(badgeX, badgeY);
    card.addChild(badgeTxt);

    // Row 2 (Lower half): Recessed Pale-Ice Blindbox Chest Progress Strip (unified inside card!)
    const stripW = cardW - 52;
    const stripH = 102;
    const stripY = 48;
    const stripBg = new PIXI.Graphics();
    stripBg.beginFill(0xEDF5FF, 1);
    stripBg.drawRoundedRect(-stripW / 2, stripY - stripH / 2, stripW, stripH, 24);
    stripBg.endFill();
    card.addChild(stripBg);

    const stepNow = ((opts.levelId - 1) % 5) + 1;
    const stepPrev = Math.max(0, stepNow - 1);
    const remainToChest = Math.max(1, 5 - stepNow);

    const chest = new WorkshopChest();
    chest.scale.set(0.084);
    chest.position.set(-stripW / 2 + 56, stripY - 2);
    card.addChild(chest);

    const barX = -stripW / 2 + 122;
    const barW = stripW - 148;
    const barH = 24;
    const barY = stripY - 24;

    const track = new PIXI.Graphics();
    track.beginFill(0xD5E6F7, 1);
    track.drawRoundedRect(barX, barY, barW, barH, barH / 2);
    track.endFill();
    card.addChild(track);

    const fillGfx = new PIXI.Graphics();
    card.addChild(fillGfx);

    const ratioTxt = new PIXI.Text(`${stepPrev} / 5`, new PIXI.TextStyle({
      fontFamily: getHeavyFont(),
      fontSize: 21,
      fontWeight: 'bold',
      fill: remainToChest === 1 ? 0xC2620A : 0x355C8A,
    }));
    ratioTxt.anchor.set(1, 0.5);
    ratioTxt.position.set(barX + barW - 2, stripY + 22);
    card.addChild(ratioTxt);

    const drawChestBar = (r: number) => {
      const fw = Math.max(barH - 2, Math.round(barW * Math.min(1, Math.max(0.08, r))));
      fillGfx.clear();
      fillGfx.beginFill(remainToChest === 1 ? 0xFFB020 : 0x2ED658, 1);
      fillGfx.drawRoundedRect(barX, barY, fw, barH, barH / 2);
      fillGfx.endFill();
      if (fw > 16) {
        fillGfx.beginFill(0xFFFFFF, 0.42);
        fillGfx.drawRoundedRect(barX + 6, barY + 3, fw - 12, 6, 3);
        fillGfx.endFill();
      }
    };
    drawChestBar(stepPrev / 5);

    const chestHint = new PIXI.Text(
      `再过 ${remainToChest} 关开启盲盒`,
      new PIXI.TextStyle({
        fontFamily: getHeavyFont(),
        fontSize: 21,
        fontWeight: 'bold',
        fill: remainToChest === 1 ? 0xC2620A : 0x355C8A,
      }),
    );
    chestHint.anchor.set(0, 0.5);
    chestHint.position.set(barX + 4, stripY + 22);
    chestHint.alpha = 0;
    card.addChild(chestHint);

    TweenManager.to({ target: card, props: { y: cardY, alpha: 1 }, duration: 0.32, delay: 0.14, ease: Ease.easeOutBack });

    // Animate score roll-up & milestone bar fill
    this._scoreRollState.val = 0;
    TweenManager.to({
      target: this._scoreRollState,
      props: { val: opts.score },
      duration: 0.52,
      delay: 0.20,
      ease: Ease.easeOutQuad,
      onUpdate: () => {
        if (!scoreTxt.destroyed) scoreTxt.text = `${Math.round(this._scoreRollState.val)} 分`;
      },
      onComplete: () => {
        if (!scoreTxt.destroyed) {
          scoreTxt.text = `${opts.score} 分`;
          scoreTxt.scale.set(1.12);
          TweenManager.to({ target: scoreTxt.scale, props: { x: 1, y: 1 }, duration: 0.22, ease: Ease.easeOutBack });
        }
      },
    });

    this._barRollState.ratio = stepPrev / 5;
    TweenManager.to({
      target: this._barRollState,
      props: { ratio: stepNow / 5 },
      duration: 0.38,
      delay: 0.65,
      ease: Ease.easeOutQuad,
      onUpdate: () => {
        drawChestBar(this._barRollState.ratio);
        if (this._barRollState.ratio >= stepNow / 5) ratioTxt.text = `${stepNow} / 5`;
      },
    });
    TweenManager.to({ target: chestHint, props: { alpha: 1 }, duration: 0.18, delay: 0.85 });

    // ── Zone 3: Clean Action Dock (Bold Emerald CTA + Low-Weight Subtle Home Link) ──
    this._mountStandardButtons(Math.round(H * 0.816), 0.26);

    // Restrained celebratory confetti burst strictly flanking the hero
    this._timers.push(setTimeout(() => {
      if (!this.visible || this.destroyed) return;
      this._fireConfettiFan(W * 0.22, H * 0.28, 12, false);
      this._fireConfettiFan(W * 0.78, H * 0.28, 12, false);
      AudioManager.play('eliminateBig', { volumeMul: 0.55 });
    }, 120));
  }

  private _mountStandardButtons(y: number, delay: number): void {
    const cx = Game.logicWidth / 2;
    this._btnLayer.x = cx;
    this._btnLayer.y = y;
    this._btnLayer.scale.set(0.72);
    this._btnLayer.alpha = 0;
    this._btnLayer.interactiveChildren = false;

    const nextBtn = createJellyButton({
      label: '下一关',
      variant: 'jade',
      width: 424,
      height: 94,
      fontSize: 36,
      onTap: () => {
        this.hide();
        EventBus.emit('level:next');
      },
    });
    nextBtn.y = 0;
    this._btnLayer.addChild(nextBtn);

    const homeLink = this._createSubtleHomeLink(() => {
      this.hide();
      EventBus.emit('level:home');
    });
    homeLink.y = 88;
    this._btnLayer.addChild(homeLink);

    TweenManager.to({ target: this._btnLayer, props: { alpha: 1 }, duration: 0.22, delay });
    TweenManager.to({ target: this._btnLayer.scale, props: { x: 1, y: 1 }, duration: 0.32, delay, ease: Ease.easeOutBack });
  }

  private _createSubtleHomeLink(onTap: () => void): PIXI.Container {
    const c = new PIXI.Container();
    const w = 204;
    const h = 52;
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

  private _fireConfettiFan(cx: number, cy: number, count: number, front: boolean): void {
    const targetLayer = front ? this._fxFrontLayer : this._fxBackLayer;
    for (let i = 0; i < count; i++) {
      const roll = Math.random();
      let node: PIXI.DisplayObject;
      let baseScale = 1;
      if (roll < 0.35 && this._textures.star) {
        const sp = new PIXI.Sprite(this._textures.star);
        sp.anchor.set(0.5);
        const sz = 18 + Math.random() * 16;
        sp.width = sz;
        sp.height = sz;
        node = sp;
        baseScale = sp.scale.x;
      } else {
        const g = new PIXI.Graphics();
        g.beginFill(CONFETTI_COLORS[i % CONFETTI_COLORS.length], 0.92);
        g.drawRoundedRect(-6, -3.5, 12, 7, 2);
        g.endFill();
        node = g;
        baseScale = 0.8 + Math.random() * 0.5;
        node.scale.set(baseScale);
      }
      node.x = cx;
      node.y = cy;
      targetLayer.addChild(node);
      const a = (Math.PI * 2 * i) / count + (Math.random() - 0.5) * 0.35;
      const spd = 240 + Math.random() * 340;
      this._particles.push({
        node,
        vx: Math.cos(a) * spd * (this._ceremony ? 0.32 : 0.85),
        vy: Math.sin(a) * spd - 180,
        gravity: 560,
        drag: 0.98,
        rotSpeed: (Math.random() - 0.5) * 9,
        flutterPhase: Math.random() * 6,
        flutterSpeed: 7 + Math.random() * 5,
        baseScale,
        life: 0,
        maxLife: 1.8 + Math.random() * 0.8,
      });
    }
  }

  private _spawnRainConfetti(): void {
    const W = Game.logicWidth;
    const g = new PIXI.Graphics();
    g.beginFill(CONFETTI_COLORS[Math.floor(Math.random() * CONFETTI_COLORS.length)], 0.82);
    g.drawRoundedRect(-5, -3, 10, 6, 2);
    g.endFill();
    const side = 22 + Math.random() * 68;
    g.x = Math.random() > 0.5 ? side : W - side;
    g.y = -20;
    this._fxBackLayer.addChild(g);
    this._particles.push({
      node: g,
      vx: (Math.random() - 0.5) * 18,
      vy: 120 + Math.random() * 85,
      gravity: 65,
      drag: 0.995,
      rotSpeed: (Math.random() - 0.5) * 6,
      flutterPhase: Math.random() * 6,
      flutterSpeed: 5 + Math.random() * 4,
      baseScale: 0.8 + Math.random() * 0.35,
      life: 0,
      maxLife: 3.0,
    });
  }

  update(dt: number): void {
    if (!this.visible || this.destroyed) return;
    this._clock += dt;

    if (this._spotLeft && !this._spotLeft.destroyed) {
      this._spotLeft.rotation = Math.sin(this._clock * 0.8) * 0.06;
    }
    if (this._spotRight && !this._spotRight.destroyed) {
      this._spotRight.rotation = -Math.sin(this._clock * 0.75 + 0.8) * 0.06;
    }

    if (this._victory.parent) this._victory.animate(this._clock);
    if (this._btnLayer.alpha > 0.8) this._btnLayer.interactiveChildren = true;
    this._ceremony?.update(dt);

    this._rainTimer += dt;
    if (this._rainTimer >= 0.42 && this._particles.length < 18) {
      this._rainTimer = 0;
      this._spawnRainConfetti();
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
      p.vx *= Math.pow(p.drag, dt * 60);
      p.node.x += p.vx * dt;
      p.node.y += p.vy * dt;
      p.node.rotation += p.rotSpeed * dt;
      const flutter = Math.cos(p.flutterPhase + p.life * p.flutterSpeed);
      p.node.scale.set(p.baseScale, p.baseScale * (0.35 + 0.65 * Math.abs(flutter)));
      const remain = 1 - p.life / p.maxLife;
      p.node.alpha = remain < 0.25 ? remain / 0.25 * 0.65 : 0.65;
    }
  }

  hide(): void {
    this._clearAll();
    this.visible = false;
  }
}
