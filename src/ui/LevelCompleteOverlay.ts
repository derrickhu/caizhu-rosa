import * as PIXI from 'pixi.js';
import { Game } from '@/core/Game';
import { TweenManager, Ease } from '@/core/TweenManager';
import { EventBus } from '@/core/EventBus';
import { AudioManager } from '@/core/AudioManager';
import { Platform } from '@/core/PlatformService';
import { addImageSprite, loadImageTexture } from '@/utils/imageTexture';
import { WorkshopChest, ChestCeremony } from './ChestCeremony';
import { getMilestoneChestProgress } from '@/config/LevelConfig';
import { LevelManager } from '@/managers/LevelManager';
import { BallSprite } from '@/gameobjects/BallSprite';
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
  coinsEarned?: number;
  streakBoosterLabel?: string;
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
 * Mature Commercial Game Victory Stage (Royal Match / Find Guys / Toon Blast standard):
 * ZERO white web-app card boxes! Pure sunburst stage carrying ONLY 4 game-native focal elements:
 *  1. Top: Starless 3D Gold Crown Ribbon ("通关成功") + single crisp subtitle ("第 N 关 · N连胜")
 *  2. Center: Joyful 3D Shiba Hero bathed in warm golden sunburst rays
 *  3. Mid: Bold 3D Sculpted Gold Score + Frameless Gold-Rimmed Milestone Bar feeding straight into the 3D Blindbox Chest
 *  4. Bottom: Chunky Glossy Emerald "下一关" CTA + Unobtrusive text-only "返回首页"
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
  private _chestGlow: PIXI.Container | null = null;

  private _textures: {
    star?: PIXI.Texture | null;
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
    void loadImageTexture('subpkg_assets/images/vfx/fx_star_gold.png').then((star) => {
      if (!this.destroyed) this._textures = { star };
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
    this._chestGlow = null;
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

    // ── 1. Top: Starless 3D Gold Crown Ribbon + Crisp Single Subtitle ──
    const header = new PIXI.Container();
    header.x = cx;
    header.y = Math.max(Game.safeTop + 102, Math.round(H * 0.122));
    header.scale.set(0.55);
    header.alpha = 0;
    this._headerLayer.addChild(header);

    header.addChild(stageRibbon('通关成功', true, 504));

    const subText = opts.clearStreak >= 2
      ? `第 ${opts.levelId} 关 · ${opts.clearStreak} 连胜`
      : `第 ${opts.levelId} 关`;
    const sub = new PIXI.Text(subText, createCandyTextStyle({
      fontSize: 25,
      fill: opts.clearStreak >= 2 ? ['#FFFFFF', '#FFE680'] : '#E8F5FF',
      stroke: 0x0C3482,
      strokeThickness: 4.5,
      shadowColor: 0x071D52,
      shadowDistance: 2,
    }));
    sub.anchor.set(0.5);
    sub.y = 72;
    header.addChild(sub);

    TweenManager.to({ target: header.scale, props: { x: 1, y: 1 }, duration: 0.34, delay: 0.04, ease: Ease.easeOutBack });
    TweenManager.to({ target: header, props: { alpha: 1 }, duration: 0.20, delay: 0.04 });

    // ── 2. Center Hero: Big Joyful 3D Shiba Dead-Center on the Golden Sunburst Rays ──
    const scoreY = Math.round(H * 0.562);
    const heroStage = this._victory;
    heroStage.x = cx;
    heroStage.y = heroStage.fitBetween(header.y + 88, scoreY - 42);
    heroStage.scale.set(0.55);
    heroStage.alpha = 0;
    this._heroLayer.addChild(heroStage);

    TweenManager.to({ target: heroStage.scale, props: { x: 1, y: 1 }, duration: 0.40, delay: 0.08, ease: Ease.easeOutBack });
    TweenManager.to({ target: heroStage, props: { alpha: 1 }, duration: 0.22, delay: 0.08 });

    // ── 3. Frameless Game-Native Score + Gold-Rimmed Chest Milestone Track (ZERO WHITE BOX!) ──
    const info = new PIXI.Container();
    info.x = cx;
    info.y = scoreY;
    info.alpha = 0;
    this._infoLayer.addChild(info);

    const scoreTxt = new PIXI.Text('0 分', createCandyTextStyle({
      fontSize: 66,
      fill: ['#FFFFFF', '#FFE46B'],
      stroke: 0x0D3688,
      strokeThickness: 8,
      shadowColor: 0x071C4F,
      shadowDistance: 4,
    }));
    scoreTxt.anchor.set(0.5);
    scoreTxt.y = -18;
    info.addChild(scoreTxt);

    // Frameless Icon-First Coin & Next-Level Streak Airdrop Showcase (ZERO procedural pill boxes, ZERO reward prose!)
    const rewardRow = new PIXI.Container();
    rewardRow.y = 44;
    info.addChild(rewardRow);

    const blocks: { node: PIXI.Container; w: number }[] = [];
    if ((opts.coinsEarned ?? 0) > 0) {
      const cBlock = new PIXI.Container();
      const ci = new PIXI.Container();
      ci.position.set(-28, 0);
      addImageSprite(ci, 'subpkg_assets/images/ui/icon_gacha_coin_3d.png', sp => {
        sp.anchor.set(0.5); sp.width = 40; sp.height = 40;
      });
      cBlock.addChild(ci);
      const ct = new PIXI.Text(`+${opts.coinsEarned}`, createCandyTextStyle({
        fontSize: 28, fill: ['#FFFFFF', '#FFE87A'], stroke: 0x0B2E78, strokeThickness: 5, shadowDistance: 2,
      }));
      ct.anchor.set(0, 0.5);
      ct.position.set(-2, -1);
      cBlock.addChild(ct);
      blocks.push({ node: cBlock, w: 48 + ct.width });
    }

    const boosters = opts.clearStreak >= 1 ? LevelManager.getStreakBoosters(opts.clearStreak) : [];
    if (boosters.length > 0) {
      const bBlock = new PIXI.Container();
      const lbl = new PIXI.Text('下关送', createCandyTextStyle({
        fontSize: 22, fill: '#FFE680', stroke: 0x0B2E78, strokeThickness: 4, shadowDistance: 1.5,
      }));
      lbl.anchor.set(0, 0.5);
      lbl.x = 0;
      bBlock.addChild(lbl);

      const iconStart = lbl.width + 24;
      boosters.forEach((piece, i) => {
        const sp = new BallSprite(piece, 19, false, false);
        sp.position.set(iconStart + i * 40, -1);
        bBlock.addChild(sp);
      });
      const totalW = iconStart + (boosters.length - 1) * 40 + 22;
      // Re-center bBlock around x=0
      bBlock.children.forEach((ch) => { ch.x -= totalW / 2; });
      blocks.push({ node: bBlock, w: totalW });
    }

    if (blocks.length === 1) {
      rewardRow.addChild(blocks[0].node);
    } else if (blocks.length === 2) {
      const gap = 36;
      const total = blocks[0].w + gap + blocks[1].w;
      blocks[0].node.x = -total / 2 + blocks[0].w / 2;
      blocks[1].node.x = total / 2 - blocks[1].w / 2;
      const sepX = blocks[0].node.x + blocks[0].w / 2 + gap / 2;
      const sep = new PIXI.Graphics();
      sep.lineStyle(2, 0xA8D4FF, 0.55);
      sep.moveTo(sepX, -14);
      sep.lineTo(sepX, 14);
      rewardRow.addChild(blocks[0].node, sep, blocks[1].node);
    }

    // Royal-Match / Toon-Blast Style Frameless Milestone Progress Bar -> 3D Chest on Right End!
    // Dynamic cycle: 5 levels for first chest (L1–L5), 10 levels thereafter (L6–L15, L16–L25, ...)
    const chestProg = getMilestoneChestProgress(opts.levelId);
    const { stepNow, stepPrev, cycleTotal } = chestProg;
    const remainToChest = Math.max(1, chestProg.remaining);

    const trackWrap = new PIXI.Container();
    trackWrap.y = Math.round(H * 0.118);
    info.addChild(trackWrap);

    const barW = 368;
    const barH = 38;
    const barX = -barW / 2 - 22;
    const barY = -barH / 2;

    // Soft cast shadow under sculpted gold bar
    const barShadow = new PIXI.Graphics();
    barShadow.beginFill(0x06194D, 0.42);
    barShadow.drawRoundedRect(barX, barY + 6, barW, barH, barH / 2);
    barShadow.endFill();
    trackWrap.addChild(barShadow);

    // Sculpted 3D metallic champagne-gold outer rim + deep cobalt crystal glass trough
    const barFrame = new PIXI.Graphics();
    barFrame.lineStyle(4, 0xFFE696, 0.98);
    barFrame.beginFill(0x0B2B73, 0.96);
    barFrame.drawRoundedRect(barX, barY, barW, barH, barH / 2);
    barFrame.endFill();
    barFrame.lineStyle(0);
    barFrame.beginFill(0x061A4A, 0.48);
    barFrame.drawRoundedRect(barX + 5, barY + 4, barW - 10, 10, 5);
    barFrame.endFill();
    trackWrap.addChild(barFrame);

    const fillGfx = new PIXI.Graphics();
    trackWrap.addChild(fillGfx);

    const drawChestBar = (r: number) => {
      const inset = 5;
      const fh = barH - inset * 2;
      const fw = Math.max(fh, Math.round((barW - inset * 2) * Math.min(1, Math.max(0.08, r))));
      fillGfx.clear();
      // Lower bevel
      fillGfx.beginFill(remainToChest === 1 ? 0xE68A00 : 0x16B84E, 1);
      fillGfx.drawRoundedRect(barX + inset, barY + inset, fw, fh, fh / 2);
      fillGfx.endFill();
      // Main bright liquid
      fillGfx.beginFill(remainToChest === 1 ? 0xFFC53D : 0x42EB62, 1);
      fillGfx.drawRoundedRect(barX + inset, barY + inset, fw, Math.max(10, fh - 4), fh / 2);
      fillGfx.endFill();
      // Glossy glass highlight band
      if (fw > 18) {
        fillGfx.beginFill(0xFFFDF0, 0.65);
        fillGfx.drawRoundedRect(barX + inset + 8, barY + inset + 3, fw - 16, 7, 3.5);
        fillGfx.endFill();
      }
    };
    drawChestBar(stepPrev / cycleTotal);

    const ratioTxt = new PIXI.Text(`${stepPrev} / ${cycleTotal}`, createCandyTextStyle({
      fontSize: 22,
      fill: '#FFFFFF',
      stroke: 0x0B3278,
      strokeThickness: 4.5,
      shadowDistance: 1.5,
    }));
    ratioTxt.anchor.set(0.5);
    ratioTxt.position.set(barX + barW / 2 - 8, -1);
    trackWrap.addChild(ratioTxt);

    // 3D Tiffany-Mint Blindbox Chest anchored RIGHT ON THE RIGHT DESTINATION END of the progress bar!
    const chestX = barX + barW + 14;
    if (remainToChest === 1) {
      const cg = new PIXI.Container();
      cg.position.set(chestX, -4);
      addImageSprite(cg, 'subpkg_assets/images/vfx/vfx_soft_glow.png', sp => {
        sp.anchor.set(0.5);
        sp.blendMode = PIXI.BLEND_MODES.ADD;
        sp.width = 166;
        sp.height = 166;
        sp.tint = 0xFFE57A;
        sp.alpha = 0.62;
      });
      trackWrap.addChild(cg);
      this._chestGlow = cg;
    }

    const chest = new WorkshopChest();
    chest.scale.set(0.118);
    chest.position.set(chestX, -2);
    trackWrap.addChild(chest);

    const chestHint = new PIXI.Text(
      `再过 ${remainToChest} 关开启礼箱`,
      createCandyTextStyle({
        fontSize: 22,
        fill: remainToChest === 1 ? '#FFE985' : '#D8EEFF',
        stroke: 0x0B2E78,
        strokeThickness: 4,
        shadowDistance: 1.5,
      }),
    );
    chestHint.anchor.set(0.5);
    chestHint.position.set(0, 44);
    chestHint.alpha = 0;
    trackWrap.addChild(chestHint);

    TweenManager.to({ target: info, props: { alpha: 1 }, duration: 0.26, delay: 0.14 });

    // Score roll-up + live bar advance
    this._scoreRollState.val = 0;
    TweenManager.to({
      target: this._scoreRollState,
      props: { val: opts.score },
      duration: 0.52,
      delay: 0.18,
      ease: Ease.easeOutQuad,
      onUpdate: () => {
        if (!scoreTxt.destroyed) scoreTxt.text = `${Math.round(this._scoreRollState.val)} 分`;
      },
      onComplete: () => {
        if (!scoreTxt.destroyed) {
          scoreTxt.text = `${opts.score} 分`;
          scoreTxt.scale.set(1.14);
          TweenManager.to({ target: scoreTxt.scale, props: { x: 1, y: 1 }, duration: 0.22, ease: Ease.easeOutBack });
        }
      },
    });

    this._barRollState.ratio = stepPrev / cycleTotal;
    TweenManager.to({
      target: this._barRollState,
      props: { ratio: stepNow / cycleTotal },
      duration: 0.40,
      delay: 0.65,
      ease: Ease.easeOutQuad,
      onUpdate: () => {
        drawChestBar(this._barRollState.ratio);
        if (this._barRollState.ratio >= stepNow / cycleTotal) ratioTxt.text = `${stepNow} / ${cycleTotal}`;
      },
    });
    TweenManager.to({ target: chestHint, props: { alpha: 1 }, duration: 0.18, delay: 0.85 });

    // ── 4. Bottom Action Dock: Chunky Emerald CTA + Pure Text-Only Return Link ──
    this._mountStandardButtons(Math.round(H * 0.816), 0.24);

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
      width: 428,
      height: 96,
      fontSize: 38,
      onTap: () => {
        this.hide();
        EventBus.emit('level:next');
      },
    });
    nextBtn.y = 0;
    this._btnLayer.addChild(nextBtn);

    // Clean, unobtrusive text-only secondary link (ZERO competing button box!)
    const homeLink = new PIXI.Container();
    homeLink.y = 84;
    homeLink.eventMode = 'static';
    homeLink.cursor = 'pointer';
    homeLink.hitArea = new PIXI.Rectangle(-110, -28, 220, 56);

    const hTxt = new PIXI.Text('返回首页', new PIXI.TextStyle({
      fontFamily: getHeavyFont(),
      fontSize: 24,
      fontWeight: 'bold',
      fill: 0xD4EBFF,
      dropShadow: true,
      dropShadowColor: 0x071C4F,
      dropShadowDistance: 2,
      dropShadowBlur: 3,
    }));
    hTxt.anchor.set(0.5);
    hTxt.alpha = 0.88;
    homeLink.addChild(hTxt);

    homeLink.on('pointerdown', () => homeLink.scale.set(0.94));
    homeLink.on('pointerup', () => homeLink.scale.set(1));
    homeLink.on('pointerupoutside', () => homeLink.scale.set(1));
    homeLink.on('pointertap', () => {
      AudioManager.play('button');
      this.hide();
      EventBus.emit('level:home');
    });
    this._btnLayer.addChild(homeLink);

    TweenManager.to({ target: this._btnLayer, props: { alpha: 1 }, duration: 0.22, delay });
    TweenManager.to({ target: this._btnLayer.scale, props: { x: 1, y: 1 }, duration: 0.32, delay, ease: Ease.easeOutBack });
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
      const spd = 230 + Math.random() * 320;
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
    g.beginFill(CONFETTI_COLORS[Math.floor(Math.random() * CONFETTI_COLORS.length)], 0.80);
    g.drawRoundedRect(-5, -3, 10, 6, 2);
    g.endFill();
    const side = 20 + Math.random() * 62;
    g.x = Math.random() > 0.5 ? side : W - side;
    g.y = -20;
    this._fxBackLayer.addChild(g);
    this._particles.push({
      node: g,
      vx: (Math.random() - 0.5) * 16,
      vy: 115 + Math.random() * 80,
      gravity: 60,
      drag: 0.995,
      rotSpeed: (Math.random() - 0.5) * 6,
      flutterPhase: Math.random() * 6,
      flutterSpeed: 5 + Math.random() * 4,
      baseScale: 0.78 + Math.random() * 0.35,
      life: 0,
      maxLife: 2.9,
    });
  }

  update(dt: number): void {
    if (!this.visible || this.destroyed) return;
    this._clock += dt;

    if (this._spotLeft && !this._spotLeft.destroyed) {
      this._spotLeft.alpha = 0.85 + Math.sin(this._clock * 2.1) * 0.15;
    }
    if (this._spotRight && !this._spotRight.destroyed) {
      this._spotRight.alpha = 0.82 + Math.cos(this._clock * 1.8) * 0.15;
    }
    if (this._chestGlow && !this._chestGlow.destroyed) {
      const p = 1 + Math.sin(this._clock * 3.6) * 0.08;
      this._chestGlow.scale.set(p);
    }

    if (this._victory.parent) this._victory.animate(this._clock);
    if (this._btnLayer.alpha > 0.8) this._btnLayer.interactiveChildren = true;
    this._ceremony?.update(dt);

    this._rainTimer += dt;
    if (this._rainTimer >= 0.48 && this._particles.length < 14) {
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
      p.node.alpha = remain < 0.25 ? remain / 0.25 * 0.62 : 0.62;
    }
  }

  hide(): void {
    this._clearAll();
    this.visible = false;
  }
}
