import * as PIXI from 'pixi.js';
import { Game } from '@/core/Game';
import { TweenManager, Ease } from '@/core/TweenManager';
import { EventBus } from '@/core/EventBus';
import { AudioManager } from '@/core/AudioManager';
import { Platform } from '@/core/PlatformService';
import { loadImageTexture } from '@/utils/imageTexture';
import { WorkshopChest, ChestCeremony } from './ChestCeremony';
import type { PropType } from '@/config/PropConfig';
import { createCandyTextStyle, getHeavyFont } from '@/utils/fontLoader';
import {
  createJellyButton,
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

const CONFETTI_COLORS = [0xFFE052, 0xFF5C87, 0x45E3FF, 0x4AE66E, 0xB37DFF, 0xFFFFFF];

export class LevelCompleteOverlay extends PIXI.Container {
  private _backdropRoot = new PIXI.Container();
  private _spotLeft: PIXI.Graphics | null = null;
  private _spotRight: PIXI.Graphics | null = null;
  private _fxBackLayer = new PIXI.Container();
  private _stage = new PIXI.Container();
  private _fxFrontLayer = new PIXI.Container();

  // Dynamic theater containers rebuilt cleanly per show() mode
  private _headerLayer = new PIXI.Container();
  private _heroLayer = new PIXI.Container();
  private _infoLayer = new PIXI.Container();
  private _btnLayer = new PIXI.Container();

  // Animated handles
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
        this._fireConfettiFan(W * 0.09, H * 0.49, 18, true);
        this._fireConfettiFan(W * 0.91, H * 0.49, 18, true);
      });
      this._stage.addChild(this._ceremony);
    } else {
      this._playNormalVictory(opts);
    }
  }

  // ─── Normal Level Frameless Victory Theater (1/5 .. 4/5) ───

  private _playNormalVictory(opts: LevelCompleteShowOptions): void {
    const W = Game.logicWidth;
    const H = Game.logicHeight;
    const cx = W / 2;

    const header = new PIXI.Container();
    header.x = cx;
    header.y = Math.max(Game.safeTop + 122, Math.round(H * 0.125));
    header.scale.set(0.45);
    header.alpha = 0;
    this._headerLayer.addChild(header);

    header.addChild(stageRibbon('通关成功', true, 510));
    const sub = new PIXI.Text(`第 ${opts.levelId} 关 · ${opts.chapterName}`, new PIXI.TextStyle({
      fontFamily: getHeavyFont(),
      fontSize: 24,
      fontWeight: 'bold',
      fill: 0xD8F0FF,
      dropShadow: true,
      dropShadowColor: 0x081C4D,
      dropShadowDistance: 2,
      dropShadowBlur: 4,
    }));
    sub.anchor.set(0.5);
    sub.y = 93;
    header.addChild(sub);

    TweenManager.to({ target: header.scale, props: { x: 1, y: 1 }, duration: 0.36, delay: 0.04, ease: Ease.easeOutBack });
    TweenManager.to({ target: header, props: { alpha: 1 }, duration: 0.22, delay: 0.04 });

    // 2. Hero Spotlight Stage (Frameless! Trophy Shiba celebrating above 3D Crimson-Gold Stage Pedestal)
    const infoY = Math.round(H * 0.533);
    const heroStage = this._victory;
    heroStage.x = cx;
    heroStage.y = heroStage.fitBetween(header.y + sub.y + 23, infoY - 74);
    heroStage.scale.set(0.45);
    heroStage.alpha = 0;
    this._heroLayer.addChild(heroStage);

    TweenManager.to({ target: heroStage.scale, props: { x: 1, y: 1 }, duration: 0.42, delay: 0.08, ease: Ease.easeOutQuad });
    TweenManager.to({ target: heroStage, props: { alpha: 1 }, duration: 0.24, delay: 0.08 });

    // 3. Open-Space Floating Score Odometer + Streak Flame Pill + Animated Milestone Chest Progress (1/5..4/5)
    const info = new PIXI.Container();
    info.x = cx;
    info.y = infoY;
    info.alpha = 0;
    this._infoLayer.addChild(info);

    const scoreTxt = new PIXI.Text('0 分', createCandyTextStyle({
      fontSize: 64,
      fill: ['#FFFFFF', '#FFE46B'],
      stroke: 0x0E3A85,
      strokeThickness: 8,
      shadowColor: 0x081C4D,
      shadowDistance: 4,
    }));
    scoreTxt.anchor.set(0.5);
    scoreTxt.y = -23;
    info.addChild(scoreTxt);

    // Compact dark-glass pill for Target + Streak side-by-side cleanly in open space
    const metaRow = new PIXI.Container();
    metaRow.y = 32;
    info.addChild(metaRow);

    const targetLabel = `目标 ${opts.targetScore} 分 ✓`;
    const hasStreak = opts.clearStreak >= 2;
    const tPillW = Math.max(196, targetLabel.length * 19 + 28);
    const sPillW = 166;
    const tX = hasStreak ? -(sPillW / 2 + 8) : 0;

    const tBg = new PIXI.Graphics();
    tBg.lineStyle(2, 0xA2D6FF, 0.55);
    tBg.beginFill(0x164DB8, 0.52);
    tBg.drawRoundedRect(tX - tPillW / 2, -18, tPillW, 36, 18);
    tBg.endFill();
    metaRow.addChild(tBg);

    const tTxt = new PIXI.Text(targetLabel, new PIXI.TextStyle({
      fontFamily: getHeavyFont(),
      fontSize: 22,
      fontWeight: 'bold',
      fill: 0xFFFFFF,
    }));
    tTxt.anchor.set(0.5);
    tTxt.x = tX;
    metaRow.addChild(tTxt);

    if (hasStreak) {
      const sX = tPillW / 2 + 8;
      const sBg = new PIXI.Graphics();
      sBg.beginFill(0xFF5A78, 0.96);
      sBg.drawRoundedRect(sX - sPillW / 2, -18, sPillW, 36, 18);
      sBg.endFill();
      metaRow.addChild(sBg);

      const sTxt = new PIXI.Text(`${opts.clearStreak} 连胜`, new PIXI.TextStyle({
        fontFamily: getHeavyFont(),
        fontSize: 22,
        fontWeight: 'bold',
        fill: 0xFFFFFF,
      }));
      sTxt.anchor.set(0.5);
      sTxt.x = sX;
      metaRow.addChild(sTxt);
    }

    // Live Animated Milestone Chest Progress Strip (directly inspired by user's IAA chest video!)
    const stepNow = ((opts.levelId - 1) % 5) + 1;
    const stepPrev = Math.max(0, stepNow - 1);
    const remainToChest = Math.max(1, 5 - stepNow);

    const chestStrip = new PIXI.Container();
    chestStrip.y = Math.max(156, Math.round(H * 0.118));
    info.addChild(chestStrip);

    // Frosted royal-cobalt glass milestone dock matching Bright Toy Boutique Mockup 3
    const stripBg = new PIXI.Graphics();
    stripBg.lineStyle(2.5, 0xA6D4FF, 0.55);
    stripBg.beginFill(0x1649B0, 0.58);
    stripBg.drawRoundedRect(-268, -63, 536, 122, 54);
    stripBg.endFill();
    chestStrip.addChild(stripBg);

    const chest = new WorkshopChest();
    chest.scale.set(0.106);
    chest.position.set(-194, -4);
    chestStrip.addChild(chest);

    const barW = 310;
    const barH = 30;
    const barX = -114;
    const barY = -28;
    const track = new PIXI.Graphics();
    track.lineStyle(3, 0xB8E0FF, 0.88);
    track.beginFill(0x0E2F73, 1);
    track.drawRoundedRect(barX, barY, barW, barH, barH / 2);
    track.endFill();
    chestStrip.addChild(track);

    const fillGfx = new PIXI.Graphics();
    chestStrip.addChild(fillGfx);

    const ratioTxt = new PIXI.Text(`${stepPrev}/5`, createCandyTextStyle({
      fontSize: 19,
      fill: '#FFFFFF',
      stroke: 0x0E3A85,
      strokeThickness: 4,
      shadowDistance: 1,
    }));
    ratioTxt.anchor.set(0.5);
    ratioTxt.x = barX + barW / 2;
    ratioTxt.y = barY + barH / 2 - 1;
    chestStrip.addChild(ratioTxt);

    const drawChestBar = (r: number) => {
      const fw = Math.max(barH - 4, Math.round((barW - 6) * Math.min(1, Math.max(0.06, r))));
      fillGfx.clear();
      fillGfx.beginFill(0xFFB627, 1);
      fillGfx.drawRoundedRect(barX + 3, barY + 3, fw, barH - 6, (barH - 6) / 2);
      fillGfx.endFill();
      if (fw > 16) {
        fillGfx.beginFill(0xFFF6C8, 0.72);
        fillGfx.drawRoundedRect(barX + 8, barY + 6, fw - 10, 6, 3);
        fillGfx.endFill();
      }
    };
    drawChestBar(stepPrev / 5);

    const chestHint = new PIXI.Text(
      `再过 ${remainToChest} 关开宝箱`,
      new PIXI.TextStyle({
        fontFamily: getHeavyFont(),
        fontSize: remainToChest === 1 ? 28 : 24,
        fontWeight: 'bold',
        fill: remainToChest === 1 ? 0xFFE570 : 0xE6F4FF,
      }),
    );
    chestHint.anchor.set(0.5);
    chestHint.x = barX + barW / 2;
    chestHint.y = 26;
    chestHint.alpha = 0;
    chestStrip.addChild(chestHint);

    TweenManager.to({ target: info, props: { alpha: 1 }, duration: 0.28, delay: 0.16 });

    // Animate score roll-up & live milestone bar fill (e.g. 3/5 -> 4/5!)
    this._scoreRollState.val = 0;
    TweenManager.to({
      target: this._scoreRollState,
      props: { val: opts.score },
      duration: 0.58,
      delay: 0.22,
      ease: Ease.easeOutQuad,
      onUpdate: () => {
        if (!scoreTxt.destroyed) scoreTxt.text = `${Math.round(this._scoreRollState.val)} 分`;
      },
      onComplete: () => {
        if (!scoreTxt.destroyed) {
          scoreTxt.text = `${opts.score} 分`;
          scoreTxt.scale.set(1.18);
          TweenManager.to({ target: scoreTxt.scale, props: { x: 1, y: 1 }, duration: 0.24, ease: Ease.easeOutBack });
        }
      },
    });

    this._barRollState.ratio = stepPrev / 5;
    TweenManager.to({
      target: this._barRollState,
      props: { ratio: stepNow / 5 },
      duration: 0.4,
      delay: 0.80,
      ease: Ease.easeOutQuad,
      onUpdate: () => {
        drawChestBar(this._barRollState.ratio);
        if (this._barRollState.ratio >= stepNow / 5) ratioTxt.text = `${stepNow}/5`;
      },
    });

    TweenManager.to({ target: chestHint, props: { alpha: 1 }, duration: 0.16, delay: 1.03 });

    // The next level remains available while the meter settles.
    this._mountStandardButtons(opts.levelId, Math.round(H * 0.797), 0.32);

    // 5. Celebratory 3D star & foil confetti bursts
    this._timers.push(setTimeout(() => {
      if (!this.visible || this.destroyed) return;
      this._fireConfettiFan(W * 0.22, H * 0.30, 18, false);
      this._fireConfettiFan(W * 0.78, H * 0.30, 18, false);
      AudioManager.play('eliminateBig', { volumeMul: 0.6 });
    }, 120));
  }

  private _mountStandardButtons(levelId: number, y: number, delay: number): void {
    const cx = Game.logicWidth / 2;
    this._btnLayer.x = cx;
    this._btnLayer.y = y;
    this._btnLayer.scale.set(0.6);
    this._btnLayer.alpha = 0;
    this._btnLayer.interactiveChildren = false;

    const nextBtn = createJellyButton({
      label: '下一关',
      subLabel: `第 ${levelId + 1} 关`,
      variant: 'jade',
      width: 448,
      height: 102,
      fontSize: 39,
      onTap: () => {
        this.hide();
        EventBus.emit('level:next');
      },
    });
    nextBtn.y = 0;
    this._btnLayer.addChild(nextBtn);

    const homeLink = this._createSubtleHomeButton(() => {
      this.hide();
      EventBus.emit('level:home');
    });
    homeLink.y = 104;
    this._btnLayer.addChild(homeLink);

    TweenManager.to({ target: this._btnLayer, props: { alpha: 1 }, duration: 0.22, delay });
    TweenManager.to({ target: this._btnLayer.scale, props: { x: 1, y: 1 }, duration: 0.34, delay, ease: Ease.easeOutBack });
  }

  private _createSubtleHomeButton(onTap: () => void): PIXI.Container {
    return createJellyButton({
      label: '返回首页', variant: 'linen', width: 242, height: 68, fontSize: 26, onTap,
    });
  }

  private _fireConfettiFan(cx: number, cy: number, count: number, front: boolean): void {
    const targetLayer = front ? this._fxFrontLayer : this._fxBackLayer;
    for (let i = 0; i < count; i++) {
      const roll = Math.random();
      let node: PIXI.DisplayObject;
      let baseScale = 1;
      if (roll < 0.30 && this._textures.star) {
        const sp = new PIXI.Sprite(this._textures.star);
        sp.anchor.set(0.5);
        const sz = 20 + Math.random() * 22;
        sp.width = sz;
        sp.height = sz;
        node = sp;
        baseScale = sp.scale.x;
      } else if (roll < 0.56 && this._textures.fxRibbon) {
        const sp = new PIXI.Sprite(this._textures.fxRibbon);
        sp.anchor.set(0.5);
        const sz = 24 + Math.random() * 22;
        sp.width = sz;
        sp.height = sz;
        sp.tint = CONFETTI_COLORS[Math.floor(Math.random() * CONFETTI_COLORS.length)];
        node = sp;
        baseScale = sp.scale.x;
      } else {
        const g = new PIXI.Graphics();
        g.beginFill(CONFETTI_COLORS[i % CONFETTI_COLORS.length], 1);
        g.drawRoundedRect(-7, -4, 14, 8, 2.5);
        g.endFill();
        node = g;
        baseScale = 0.85 + Math.random() * 0.65;
        node.scale.set(baseScale);
      }
      node.x = cx;
      node.y = cy;
      targetLayer.addChild(node);
      const a = (Math.PI * 2 * i) / count + (Math.random() - 0.5) * 0.35;
      const spd = 280 + Math.random() * 440;
      this._particles.push({
        node,
        vx: Math.cos(a) * spd * (this._ceremony ? 0.31 : 1),
        vy: Math.sin(a) * spd - 200,
        gravity: 580,
        drag: 0.98,
        rotSpeed: (Math.random() - 0.5) * 11,
        flutterPhase: Math.random() * 6,
        flutterSpeed: 8 + Math.random() * 6,
        baseScale,
        life: 0,
        maxLife: 2.0 + Math.random() * 1.1,
      });
    }
  }

  private _spawnRainConfetti(): void {
    const W = Game.logicWidth;
    const g = new PIXI.Graphics();
    g.beginFill(CONFETTI_COLORS[Math.floor(Math.random() * CONFETTI_COLORS.length)], 0.95);
    g.drawRoundedRect(-6, -3.5, 12, 7, 2);
    g.endFill();
    const side = 30 + Math.random() * 94;
    g.x = Math.random() > 0.5 ? side : W - side;
    g.y = -20;
    this._fxBackLayer.addChild(g);
    this._particles.push({
      node: g,
      vx: (Math.random() - 0.5) * 29,
      vy: 135 + Math.random() * 110,
      gravity: 85,
      drag: 0.995,
      rotSpeed: (Math.random() - 0.5) * 7,
      flutterPhase: Math.random() * 6,
      flutterSpeed: 6 + Math.random() * 4,
      baseScale: 0.85 + Math.random() * 0.45,
      life: 0,
      maxLife: 3.4,
    });
  }

  update(dt: number): void {
    if (!this.visible || this.destroyed) return;
    this._clock += dt;

    // Gentle concert-stage spotlight sway!
    if (this._spotLeft && !this._spotLeft.destroyed) {
      this._spotLeft.rotation = Math.sin(this._clock * 0.9) * 0.08;
    }
    if (this._spotRight && !this._spotRight.destroyed) {
      this._spotRight.rotation = -Math.sin(this._clock * 0.85 + 0.8) * 0.08;
    }

    if (this._victory.parent) this._victory.animate(this._clock);
    if (this._btnLayer.alpha > 0.8) this._btnLayer.interactiveChildren = true;
    this._ceremony?.update(dt);

    this._rainTimer += dt;
    if (this._rainTimer >= 0.22 && this._particles.length < 48) {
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
      p.node.alpha = remain < 0.25 ? remain / 0.25 * 0.70 : 0.70;
    }
  }

  hide(): void {
    this._clearAll();
    this.visible = false;
  }
}
