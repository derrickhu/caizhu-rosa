import * as PIXI from 'pixi.js';
import { Game } from '@/core/Game';
import { TweenManager, Ease } from '@/core/TweenManager';
import { EventBus } from '@/core/EventBus';
import { AudioManager } from '@/core/AudioManager';
import { Platform } from '@/core/PlatformService';
import { loadImageTexture } from '@/utils/imageTexture';
import { getPropIconTexture } from '@/utils/iconLoader';
import type { PropType } from '@/config/PropConfig';
import { createCandyTextStyle, getHeavyFont } from '@/utils/fontLoader';
import {
  attachButtonGlossSheen,
  createModernPlayButton,
  createTheaterBackdrop,
} from '@/ui/NineSliceUi';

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

const CONFETTI_COLORS = [0xFFD93D, 0xFF5E7E, 0x38BDF8, 0x4ADE80, 0xFB923C, 0xC084FC];
const UI = 'subpkg_assets/images/ui/';

/**
 * Frameless Commercial Celebration & 2-Act Chest Unlock Ceremony Theater (v1.2.0):
 *   - ZERO clunky white/brown form box!
 *   - Deep velvety cobalt-indigo spotlight theater with dual swaying concert spotlights
 *   - Normal Levels (1/5..4/5): Trophy Shiba on 3D crimson-gold spotlight stage + rolling golden score
 *     + live animated 3D Closed Chest milestone gauge sweeping (n-1)/5 -> n/5!
 *   - Every 5th Level (5/5 Milestone!): Full 2-Act IAA Chest Ceremony:
 *       Act 1 (0.0s–0.85s): Gauge fills 4/5 -> 5/5, closed 3D chest leaps, squashes & trembles with swelling light
 *       Act 2 (0.85s+): Full-screen foil confetti burst + Crimson-Gold Trumpet Ribbon ("宝箱开启!")
 *         + Open Glowing Chest + Actual 3D Prop Reward popping into mid-air + Cyan AD "双倍领取 ×2" & Lime "下一关"!
 */
export class LevelCompleteOverlay extends PIXI.Container {
  private _backdropRoot = new PIXI.Container();
  private _spotLeft: PIXI.Graphics | null = null;
  private _spotRight: PIXI.Graphics | null = null;
  private _fxBackLayer = new PIXI.Container();
  private _stage = new PIXI.Container();
  private _fxFrontLayer = new PIXI.Container();
  private _flashOverlay = new PIXI.Graphics();

  // Dynamic theater containers rebuilt cleanly per show() mode
  private _headerLayer = new PIXI.Container();
  private _heroLayer = new PIXI.Container();
  private _infoLayer = new PIXI.Container();
  private _btnLayer = new PIXI.Container();

  // Animated handles
  private _haloSprite: PIXI.Sprite | null = null;
  private _heroFloatNode: PIXI.DisplayObject | null = null;
  private _heroFloatBaseY = 0;
  private _rewardFloatNode: PIXI.Container | null = null;
  private _rewardFloatBaseY = 0;
  private _chestShakeNode: PIXI.Container | null = null;
  private _chestShakeIntensity = 0;
  private _primaryBtn: PIXI.Container | null = null;
  private _primarySheen: PIXI.Graphics | null = null;
  private _secondarySheen: PIXI.Graphics | null = null;

  private _textures: {
    shiba?: PIXI.Texture | null;
    ribbonGold?: PIXI.Texture | null;
    ribbonTrumpets?: PIXI.Texture | null;
    pedestal?: PIXI.Texture | null;
    crown?: PIXI.Texture | null;
    chestClosed?: PIXI.Texture | null;
    chestOpen?: PIXI.Texture | null;
    glow?: PIXI.Texture | null;
    star?: PIXI.Texture | null;
    fxRibbon?: PIXI.Texture | null;
  } = {};

  private _particles: ConfettiParticle[] = [];
  private _clock = 0;
  private _rainTimer = 0;
  private _scoreRollState = { val: 0 };
  private _barRollState = { ratio: 0 };
  private _timers: ReturnType<typeof setTimeout>[] = [];
  private _lastOpts: LevelCompleteShowOptions | null = null;
  private _inChestAct2 = false;

  constructor() {
    super();
    this.visible = false;
    this.eventMode = 'static';
    this._buildScaffold();
    this._preloadTextures();
  }

  private _preloadTextures(): void {
    void Promise.all([
      loadImageTexture(`${UI}victory_hero_shiba.png`),
      loadImageTexture(`${UI}ribbon_gold_modern.png`),
      loadImageTexture(`${UI}ribbon_celebration_trumpets.png`),
      loadImageTexture(`${UI}stage_pedestal_3d.png`),
      loadImageTexture(`${UI}icon_crown_3d.png`),
      loadImageTexture(`${UI}chest_closed_3d.png`),
      loadImageTexture(`${UI}icon_milestone_chest.png`),
      loadImageTexture('subpkg_assets/images/vfx/vfx_soft_glow.png'),
      loadImageTexture('subpkg_assets/images/vfx/fx_star_gold.png'),
      loadImageTexture('subpkg_assets/images/vfx/fx_ribbon_coral.png'),
    ]).then(([shiba, ribbonGold, ribbonTrumpets, pedestal, crown, chestClosed, chestOpen, glow, star, fxRibbon]) => {
      if (this.destroyed) return;
      this._textures = {
        shiba,
        ribbonGold,
        ribbonTrumpets,
        pedestal,
        crown,
        chestClosed,
        chestOpen,
        glow,
        star,
        fxRibbon,
      };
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
    this._stage.addChild(this._headerLayer, this._heroLayer, this._infoLayer, this._btnLayer);
    this.addChild(this._stage);

    this.addChild(this._fxFrontLayer);

    this._flashOverlay.beginFill(0xFFF7D6, 1);
    this._flashOverlay.drawRect(0, 0, W, H);
    this._flashOverlay.endFill();
    this._flashOverlay.alpha = 0;
    this._flashOverlay.eventMode = 'none';
    this.addChild(this._flashOverlay);
  }

  private _clearAll(): void {
    for (const t of this._timers) clearTimeout(t);
    this._timers = [];
    TweenManager.cancelTarget(this._scoreRollState);
    TweenManager.cancelTarget(this._barRollState);
    this._particles = [];
    this._fxBackLayer.removeChildren();
    this._fxFrontLayer.removeChildren();
    this._headerLayer.removeChildren();
    this._heroLayer.removeChildren();
    this._infoLayer.removeChildren();
    this._btnLayer.removeChildren();
    this._haloSprite = null;
    this._heroFloatNode = null;
    this._rewardFloatNode = null;
    this._chestShakeNode = null;
    this._chestShakeIntensity = 0;
    this._primaryBtn = null;
    this._primarySheen = null;
    this._secondarySheen = null;
    this._flashOverlay.alpha = 0;
  }

  show(opts: LevelCompleteShowOptions): void {
    this._clearAll();
    this._lastOpts = opts;
    this._clock = 0;
    this._rainTimer = 0;
    this._inChestAct2 = false;

    this._backdropRoot.alpha = 0;
    this.visible = true;
    Platform.vibrateShort('heavy');
    TweenManager.to({ target: this._backdropRoot, props: { alpha: 1 }, duration: 0.22, ease: Ease.easeOutQuad });

    if (opts.milestoneReward) {
      this._playMilestoneAct1(opts);
    } else {
      this._playNormalVictory(opts);
    }
  }

  // ─── Normal Level Frameless Victory Theater (1/5 .. 4/5) ───

  private _playNormalVictory(opts: LevelCompleteShowOptions): void {
    const W = Game.logicWidth;
    const H = Game.logicHeight;
    const cx = W / 2;

    // 1. Top Header: Tilted 3D Crown + Sleek Curved Gold Ribbon ("通关成功!") + Luminous Level Subtitle
    const header = new PIXI.Container();
    header.x = cx;
    header.y = Math.max(Game.safeTop + 122, Math.round(H * 0.125));
    header.scale.set(0.45);
    header.alpha = 0;
    this._headerLayer.addChild(header);

    if (this._textures.crown) {
      const cr = new PIXI.Sprite(this._textures.crown);
      cr.anchor.set(0.5);
      cr.width = 76;
      cr.height = 60;
      cr.y = -68;
      cr.rotation = -0.06;
      header.addChild(cr);
    }
    if (this._textures.ribbonGold) {
      const rb = new PIXI.Sprite(this._textures.ribbonGold);
      rb.anchor.set(0.5);
      const rw = Math.min(520, W - 110);
      rb.width = rw;
      rb.height = rw * (this._textures.ribbonGold.height / Math.max(1, this._textures.ribbonGold.width));
      header.addChild(rb);
    }
    const title = new PIXI.Text('通关成功!', createCandyTextStyle({
      fontSize: 48,
      fill: '#FFFFFF',
      stroke: 0x8F4304,
      strokeThickness: 7,
      shadowColor: 0x4D1E02,
      shadowDistance: 2.5,
    }));
    title.anchor.set(0.5);
    title.y = -8;
    header.addChild(title);

    const sub = new PIXI.Text(`第 ${opts.levelId} 关 · ${opts.chapterName}`, new PIXI.TextStyle({
      fontFamily: getHeavyFont(),
      fontSize: 22,
      fontWeight: 'bold',
      fill: 0xCFE3FF,
      dropShadow: true,
      dropShadowColor: 0x07122E,
      dropShadowDistance: 2,
      dropShadowBlur: 4,
    }));
    sub.anchor.set(0.5);
    sub.y = 76;
    header.addChild(sub);

    TweenManager.to({ target: header.scale, props: { x: 1, y: 1 }, duration: 0.36, delay: 0.04, ease: Ease.easeOutBack });
    TweenManager.to({ target: header, props: { alpha: 1 }, duration: 0.22, delay: 0.04 });

    // 2. Hero Spotlight Stage (Frameless! Trophy Shiba celebrating above 3D Crimson-Gold Stage Pedestal)
    const stageY = Math.round(H * 0.368);
    const heroStage = new PIXI.Container();
    heroStage.x = cx;
    heroStage.y = stageY;
    heroStage.scale.set(0.45);
    heroStage.alpha = 0;
    this._heroLayer.addChild(heroStage);

    if (this._textures.glow) {
      const halo = new PIXI.Sprite(this._textures.glow);
      halo.anchor.set(0.5);
      halo.blendMode = PIXI.BLEND_MODES.ADD;
      halo.width = 500;
      halo.height = 500;
      halo.y = -48;
      halo.tint = 0xFFE382;
      halo.alpha = 0.62;
      heroStage.addChild(halo);
      this._haloSprite = halo;
    }

    if (this._textures.pedestal) {
      const ped = new PIXI.Sprite(this._textures.pedestal);
      ped.anchor.set(0.5);
      ped.width = 330;
      ped.height = Math.round(330 * (this._textures.pedestal.height / Math.max(1, this._textures.pedestal.width)));
      ped.y = 74;
      heroStage.addChild(ped);
    }

    if (this._textures.shiba) {
      const shiba = new PIXI.Sprite(this._textures.shiba);
      shiba.anchor.set(0.5);
      shiba.width = 276;
      shiba.height = 276;
      shiba.y = -48;
      heroStage.addChild(shiba);
      this._heroFloatNode = shiba;
      this._heroFloatBaseY = -48;
    }

    TweenManager.to({ target: heroStage.scale, props: { x: 1, y: 1 }, duration: 0.42, delay: 0.08, ease: Ease.easeOutBack });
    TweenManager.to({ target: heroStage, props: { alpha: 1 }, duration: 0.24, delay: 0.08 });

    // 3. Open-Space Floating Score Odometer + Streak Flame Pill + Animated Milestone Chest Progress (1/5..4/5)
    const info = new PIXI.Container();
    info.x = cx;
    info.y = Math.round(H * 0.545);
    info.alpha = 0;
    this._infoLayer.addChild(info);

    const scoreTxt = new PIXI.Text('0 分', createCandyTextStyle({
      fontSize: 64,
      fill: ['#FFFDF0', '#FFD43B'],
      stroke: 0x7A3904,
      strokeThickness: 8,
      shadowColor: 0x0A1433,
      shadowDistance: 4,
    }));
    scoreTxt.anchor.set(0.5);
    scoreTxt.y = -18;
    info.addChild(scoreTxt);

    // Compact dark-glass pill for Target + Streak side-by-side cleanly in open space
    const metaRow = new PIXI.Container();
    metaRow.y = 36;
    info.addChild(metaRow);

    const targetLabel = `目标 ${opts.targetScore} 分 ✓`;
    const hasStreak = opts.clearStreak >= 2;
    const tPillW = 196;
    const sPillW = 166;
    const tX = hasStreak ? -(sPillW / 2 + 8) : 0;

    const tBg = new PIXI.Graphics();
    tBg.beginFill(0xFFFFFF, 0.14);
    tBg.drawRoundedRect(tX - tPillW / 2, -18, tPillW, 36, 18);
    tBg.endFill();
    metaRow.addChild(tBg);

    const tTxt = new PIXI.Text(targetLabel, new PIXI.TextStyle({
      fontFamily: getHeavyFont(),
      fontSize: 19,
      fontWeight: 'bold',
      fill: 0xDCEBFF,
    }));
    tTxt.anchor.set(0.5);
    tTxt.x = tX;
    metaRow.addChild(tTxt);

    if (hasStreak) {
      const sX = tPillW / 2 + 8;
      const sBg = new PIXI.Graphics();
      sBg.beginFill(0xFF5A5F, 0.96);
      sBg.drawRoundedRect(sX - sPillW / 2, -18, sPillW, 36, 18);
      sBg.endFill();
      metaRow.addChild(sBg);

      const sTxt = new PIXI.Text(`🔥 ${opts.clearStreak} 连胜!`, new PIXI.TextStyle({
        fontFamily: getHeavyFont(),
        fontSize: 19,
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
    chestStrip.y = 128;
    info.addChild(chestStrip);

    // Subtle translucent glass dock (NO clunky white card!)
    const stripBg = new PIXI.Graphics();
    stripBg.beginFill(0x0B1536, 0.45);
    stripBg.drawRoundedRect(-268, -46, 536, 92, 46);
    stripBg.endFill();
    chestStrip.addChild(stripBg);

    if (this._textures.chestClosed) {
      const ch = new PIXI.Sprite(this._textures.chestClosed);
      ch.anchor.set(0.5);
      ch.width = 112;
      ch.height = Math.round(112 * (this._textures.chestClosed.height / Math.max(1, this._textures.chestClosed.width)));
      ch.x = -196;
      ch.y = -4;
      chestStrip.addChild(ch);
      this._chestShakeNode = new PIXI.Container(); // mild breathing hook
    }

    const barW = 310;
    const barH = 26;
    const barX = -114;
    const barY = -12;
    const track = new PIXI.Graphics();
    track.lineStyle(3, 0xE2EEFF, 0.92);
    track.beginFill(0x192B5C, 1);
    track.drawRoundedRect(barX, barY, barW, barH, barH / 2);
    track.endFill();
    chestStrip.addChild(track);

    const fillGfx = new PIXI.Graphics();
    chestStrip.addChild(fillGfx);

    const ratioTxt = new PIXI.Text(`${stepNow}/5`, createCandyTextStyle({
      fontSize: 19,
      fill: '#FFFFFF',
      stroke: 0x114B08,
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
      fillGfx.beginFill(0x5AE01E, 1);
      fillGfx.drawRoundedRect(barX + 3, barY + 3, fw, barH - 6, (barH - 6) / 2);
      fillGfx.endFill();
      if (fw > 16) {
        fillGfx.beginFill(0xC9FF9E, 0.55);
        fillGfx.drawRoundedRect(barX + 8, barY + 6, fw - 10, 6, 3);
        fillGfx.endFill();
      }
    };
    drawChestBar(stepPrev / 5);

    const chestHint = new PIXI.Text(
      `逢五宝箱 · 再过 ${remainToChest} 关即可免费开启！`,
      new PIXI.TextStyle({
        fontFamily: getHeavyFont(),
        fontSize: 17,
        fontWeight: 'bold',
        fill: 0xFFE58F,
      }),
    );
    chestHint.anchor.set(0.5);
    chestHint.x = barX + barW / 2;
    chestHint.y = 28;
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
      duration: 0.55,
      delay: 0.36,
      ease: Ease.easeOutBack,
      onUpdate: () => drawChestBar(this._barRollState.ratio),
    });

    // 4. Bottom Action CTAs (White-rimmed glossy Lime "下一关" + sleek subtle "返回首页")
    this._mountStandardButtons(opts.levelId, Math.round(H * 0.805), 0.32);

    // 5. Celebratory 3D star & foil confetti bursts
    this._timers.push(setTimeout(() => {
      if (!this.visible || this.destroyed) return;
      this._fireConfettiFan(W * 0.22, H * 0.30, 18, false);
      this._fireConfettiFan(W * 0.78, H * 0.30, 18, false);
      AudioManager.play('eliminateBig', { volumeMul: 0.6 });
    }, 120));
  }

  // ─── 2-Act Milestone Chest Unlock Ceremony (Every 5th Level! 1:1 Ref Video) ──

  private _playMilestoneAct1(opts: LevelCompleteShowOptions): void {
    const W = Game.logicWidth;
    const H = Game.logicHeight;
    const cx = W / 2;

    // Header: "第 5 关 · 通关成功!" clean golden typography above closed chest
    const header = new PIXI.Container();
    header.x = cx;
    header.y = Math.max(Game.safeTop + 96, Math.round(H * 0.115));
    header.alpha = 0;
    this._headerLayer.addChild(header);

    const lvlTxt = new PIXI.Text(`第 ${opts.levelId} 关`, createCandyTextStyle({
      fontSize: 32,
      fill: '#FFE566',
      stroke: 0x22326B,
      strokeThickness: 6,
      shadowDistance: 2,
    }));
    lvlTxt.anchor.set(0.5);
    lvlTxt.y = -22;
    header.addChild(lvlTxt);

    const compTxt = new PIXI.Text('逢五宝箱已集满！', createCandyTextStyle({
      fontSize: 44,
      fill: '#FFFFFF',
      stroke: 0x1A2A66,
      strokeThickness: 7,
      shadowDistance: 2.5,
    }));
    compTxt.anchor.set(0.5);
    compTxt.y = 26;
    header.addChild(compTxt);

    TweenManager.to({ target: header, props: { alpha: 1 }, duration: 0.20 });

    // Center-Stage: Big Closed 3D Royal Chest ready to burst open!
    const chestWrap = new PIXI.Container();
    chestWrap.x = cx;
    chestWrap.y = Math.round(H * 0.44);
    chestWrap.scale.set(0.45);
    chestWrap.alpha = 0;
    this._heroLayer.addChild(chestWrap);
    this._chestShakeNode = chestWrap;

    if (this._textures.glow) {
      const halo = new PIXI.Sprite(this._textures.glow);
      halo.anchor.set(0.5);
      halo.blendMode = PIXI.BLEND_MODES.ADD;
      halo.width = 480;
      halo.height = 480;
      halo.tint = 0xFFE37D;
      halo.alpha = 0.55;
      chestWrap.addChild(halo);
      this._haloSprite = halo;
    }

    if (this._textures.chestClosed) {
      const sp = new PIXI.Sprite(this._textures.chestClosed);
      sp.anchor.set(0.5);
      sp.width = 276;
      sp.height = Math.round(276 * (this._textures.chestClosed.height / Math.max(1, this._textures.chestClosed.width)));
      chestWrap.addChild(sp);
    }

    TweenManager.to({ target: chestWrap.scale, props: { x: 1, y: 1 }, duration: 0.32, ease: Ease.easeOutBack });
    TweenManager.to({ target: chestWrap, props: { alpha: 1 }, duration: 0.18 });

    // Live 4/5 -> 5/5 Neon-Green Progress Gauge directly beneath the chest (exact f_004.jpg!)
    const barWrap = new PIXI.Container();
    barWrap.x = cx;
    barWrap.y = Math.round(H * 0.605);
    this._infoLayer.addChild(barWrap);

    const barW = 340;
    const barH = 32;
    const track = new PIXI.Graphics();
    track.lineStyle(4, 0xE6F0FF, 0.96);
    track.beginFill(0x182A5C, 1);
    track.drawRoundedRect(-barW / 2, -barH / 2, barW, barH, barH / 2);
    track.endFill();
    barWrap.addChild(track);

    const fill = new PIXI.Graphics();
    barWrap.addChild(fill);

    const barLabel = new PIXI.Text('4/5', createCandyTextStyle({
      fontSize: 22,
      fill: '#FFFFFF',
      stroke: 0x135308,
      strokeThickness: 4.5,
      shadowDistance: 1,
    }));
    barLabel.anchor.set(0.5);
    barWrap.addChild(barLabel);

    const drawBar = (r: number) => {
      const fw = Math.max(barH - 6, Math.round((barW - 8) * Math.min(1, r)));
      fill.clear();
      fill.beginFill(0x5EE61F, 1);
      fill.drawRoundedRect(-barW / 2 + 4, -barH / 2 + 4, fw, barH - 8, (barH - 8) / 2);
      fill.endFill();
      if (fw > 20) {
        fill.beginFill(0xD4FFB0, 0.58);
        fill.drawRoundedRect(-barW / 2 + 10, -barH / 2 + 7, fw - 12, 7, 3.5);
        fill.endFill();
      }
    };
    drawBar(0.8);

    this._barRollState.ratio = 0.8;
    TweenManager.to({
      target: this._barRollState,
      props: { ratio: 1.0 },
      duration: 0.36,
      delay: 0.14,
      ease: Ease.easeOutQuad,
      onUpdate: () => drawBar(this._barRollState.ratio),
      onComplete: () => {
        if (!barLabel.destroyed) barLabel.text = '5/5';
      },
    });

    // At 0.44s: Chest charges up (squash & violent anticipation wobble!)
    this._timers.push(setTimeout(() => {
      if (!this.visible || this.destroyed) return;
      this._chestShakeIntensity = 1.0;
      TweenManager.to({ target: chestWrap.scale, props: { x: 1.18, y: 0.84 }, duration: 0.18, ease: Ease.easeInOutQuad });
      TweenManager.to({ target: chestWrap.scale, props: { x: 1.26, y: 1.22 }, duration: 0.20, delay: 0.18, ease: Ease.easeOutQuad });
      Platform.vibrateShort('medium');
    }, 420));

    // At 0.84s: BOOM!! Transition into Act 2 (Open Chest + Popped-Out 3D Prop Reward + Trumpet Banner!)
    this._timers.push(setTimeout(() => {
      if (!this.visible || this.destroyed) return;
      this._playMilestoneAct2(opts);
    }, 840));
  }

  private _playMilestoneAct2(opts: LevelCompleteShowOptions): void {
    const reward = opts.milestoneReward;
    if (!reward) return;
    this._inChestAct2 = true;
    this._chestShakeIntensity = 0;
    this._chestShakeNode = null;
    this._headerLayer.removeChildren();
    this._heroLayer.removeChildren();
    this._infoLayer.removeChildren();
    this._btnLayer.removeChildren();

    const W = Game.logicWidth;
    const H = Game.logicHeight;
    const cx = W / 2;

    // Golden explosive flash + massive full-screen foil confetti burst!
    this._flashOverlay.alpha = 0.68;
    TweenManager.to({ target: this._flashOverlay, props: { alpha: 0 }, duration: 0.42, ease: Ease.easeOutQuad });
    this._fireConfettiFan(cx, Math.round(H * 0.46), 44, true);
    AudioManager.play('eliminateBig', { volumeMul: 0.82 });
    Platform.vibrateShort('heavy');

    // 1. Grand Crimson-Gold Dual-Trumpet Celebration Ribbon ("宝箱开启!" — 1:1 f_016.jpg!)
    const header = new PIXI.Container();
    header.x = cx;
    header.y = Math.max(Game.safeTop + 120, Math.round(H * 0.135));
    header.scale.set(0.32);
    header.alpha = 0;
    this._headerLayer.addChild(header);

    if (this._textures.ribbonTrumpets) {
      const rb = new PIXI.Sprite(this._textures.ribbonTrumpets);
      rb.anchor.set(0.5);
      const rw = Math.min(586, W - 56);
      rb.width = rw;
      rb.height = rw * (this._textures.ribbonTrumpets.height / Math.max(1, this._textures.ribbonTrumpets.width));
      header.addChild(rb);
    }
    const hdrTitle = new PIXI.Text('宝箱开启!', createCandyTextStyle({
      fontSize: 48,
      fill: '#FFFFFF',
      stroke: 0x7A0E1E,
      strokeThickness: 7.5,
      shadowColor: 0x3D040D,
      shadowDistance: 2.5,
    }));
    hdrTitle.anchor.set(0.5);
    hdrTitle.y = 8;
    header.addChild(hdrTitle);

    const lvlMeta = new PIXI.Text(`第 ${opts.levelId} 关通关 · 得分 ${opts.score} 分 ✓`, new PIXI.TextStyle({
      fontFamily: getHeavyFont(),
      fontSize: 21,
      fontWeight: 'bold',
      fill: 0xFFE89E,
      dropShadow: true,
      dropShadowColor: 0x07102B,
      dropShadowDistance: 2,
      dropShadowBlur: 4,
    }));
    lvlMeta.anchor.set(0.5);
    lvlMeta.y = 104;
    header.addChild(lvlMeta);

    TweenManager.to({ target: header.scale, props: { x: 1, y: 1 }, duration: 0.40, ease: Ease.easeOutBack });
    TweenManager.to({ target: header, props: { alpha: 1 }, duration: 0.18 });

    // 2. Gleaming Popped-Out 3D Prop Reward Floating in Mid-Air Above Open Chest (exact f_016.jpg composition!)
    const rewardWrap = new PIXI.Container();
    const rewardTargetY = Math.round(H * 0.378);
    rewardWrap.x = cx;
    rewardWrap.y = Math.round(H * 0.56);
    rewardWrap.scale.set(0.15);
    rewardWrap.alpha = 0;
    this._heroLayer.addChild(rewardWrap);
    this._rewardFloatNode = rewardWrap;
    this._rewardFloatBaseY = rewardTargetY;

    if (this._textures.glow) {
      const rHalo = new PIXI.Sprite(this._textures.glow);
      rHalo.anchor.set(0.5);
      rHalo.blendMode = PIXI.BLEND_MODES.ADD;
      rHalo.width = 320;
      rHalo.height = 320;
      rHalo.tint = 0xFFE378;
      rHalo.alpha = 0.78;
      rewardWrap.addChild(rHalo);
      this._haloSprite = rHalo;
    }

    const propTex = reward.propType ? getPropIconTexture(reward.propType) : null;
    if (propTex) {
      const pSp = new PIXI.Sprite(propTex);
      pSp.anchor.set(0.5);
      const sc = 154 / Math.max(1, Math.max(propTex.width, propTex.height));
      pSp.width = propTex.width * sc;
      pSp.height = propTex.height * sc;
      rewardWrap.addChild(pSp);
    } else if (this._textures.star) {
      const st = new PIXI.Sprite(this._textures.star);
      st.anchor.set(0.5);
      st.width = 128;
      st.height = 128;
      rewardWrap.addChild(st);
    }

    const qtyBadge = new PIXI.Text('×1', createCandyTextStyle({
      fontSize: 42,
      fill: ['#FFFFFF', '#FFE066'],
      stroke: 0x7A3904,
      strokeThickness: 7,
      shadowDistance: 2.5,
    }));
    qtyBadge.anchor.set(0.5);
    qtyBadge.x = 76;
    qtyBadge.y = 44;
    rewardWrap.addChild(qtyBadge);

    const rewardName = new PIXI.Text(`免费获得「${reward.propName}」`, createCandyTextStyle({
      fontSize: 27,
      fill: '#FFFFFF',
      stroke: 0x1A2E6E,
      strokeThickness: 5.5,
      shadowDistance: 2,
    }));
    rewardName.anchor.set(0.5);
    rewardName.y = 104;
    rewardWrap.addChild(rewardName);

    TweenManager.to({ target: rewardWrap, props: { y: rewardTargetY, alpha: 1 }, duration: 0.44, delay: 0.06, ease: Ease.easeOutBack });
    TweenManager.to({ target: rewardWrap.scale, props: { x: 1, y: 1 }, duration: 0.46, delay: 0.06, ease: Ease.easeOutBack });

    // 3. Open Glowing Treasure Chest perched on the 3D Crimson-Gold Stage Pedestal below the popped reward!
    const chestStage = new PIXI.Container();
    chestStage.x = cx;
    chestStage.y = Math.round(H * 0.615);
    chestStage.scale.set(0.75);
    this._heroLayer.addChild(chestStage);

    if (this._textures.pedestal) {
      const ped = new PIXI.Sprite(this._textures.pedestal);
      ped.anchor.set(0.5);
      ped.width = 336;
      ped.height = Math.round(336 * (this._textures.pedestal.height / Math.max(1, this._textures.pedestal.width)));
      ped.y = 58;
      chestStage.addChild(ped);
    }
    if (this._textures.chestOpen) {
      const co = new PIXI.Sprite(this._textures.chestOpen);
      co.anchor.set(0.5);
      co.width = 224;
      co.height = 224;
      co.y = -24;
      chestStage.addChild(co);
      this._heroFloatNode = co;
      this._heroFloatBaseY = -24;
    }

    TweenManager.to({ target: chestStage.scale, props: { x: 1, y: 1 }, duration: 0.36, ease: Ease.easeOutBack });

    // 4. Bottom 2-Tier Commercial Buttons (exact f_016.jpg: Electric-Cyan "双倍领取 ×2" w/ AD ticket + Electric-Lime "下一关"!)
    this._btnLayer.x = cx;
    this._btnLayer.y = Math.round(H * 0.772);
    this._btnLayer.scale.set(0.6);
    this._btnLayer.alpha = 0;

    let doubleClaimed = false;
    const doubleBtn = createModernPlayButton({
      label: '双倍领取 ×2',
      variant: 'cyan',
      width: 396,
      height: 86,
      fontSize: 31,
      adTicket: true,
      onTap: () => {
        if (doubleClaimed) return;
        void reward.onDoubleClaim().then((ok) => {
          if (ok && !doubleBtn.destroyed) {
            doubleClaimed = true;
            doubleBtn.visible = false;
            qtyBadge.text = '×2';
            rewardName.text = `已双倍领取「${reward.propName} ×2」!`;
            this._fireConfettiFan(cx, rewardTargetY, 26, true);
          }
        });
      },
    });
    doubleBtn.y = 0;
    this._secondarySheen = attachButtonGlossSheen(doubleBtn, 396, 86);
    this._btnLayer.addChild(doubleBtn);

    const nextBtn = createModernPlayButton({
      label: '下一关',
      subLabel: `挑战第 ${opts.levelId + 1} 关`,
      variant: 'play_lime',
      width: 396,
      height: 88,
      fontSize: 31,
      onTap: () => {
        this.hide();
        EventBus.emit('level:next');
      },
    });
    nextBtn.y = 104;
    this._primaryBtn = nextBtn;
    this._primarySheen = attachButtonGlossSheen(nextBtn, 396, 88);
    this._btnLayer.addChild(nextBtn);

    const homeLink = this._createSubtleHomeButton(() => {
      this.hide();
      EventBus.emit('level:home');
    });
    homeLink.y = 186;
    this._btnLayer.addChild(homeLink);

    TweenManager.to({ target: this._btnLayer, props: { alpha: 1 }, duration: 0.24, delay: 0.18 });
    TweenManager.to({ target: this._btnLayer.scale, props: { x: 1, y: 1 }, duration: 0.36, delay: 0.18, ease: Ease.easeOutBack });
  }

  private _mountStandardButtons(levelId: number, y: number, delay: number): void {
    const cx = Game.logicWidth / 2;
    this._btnLayer.x = cx;
    this._btnLayer.y = y;
    this._btnLayer.scale.set(0.6);
    this._btnLayer.alpha = 0;

    const nextBtn = createModernPlayButton({
      label: '下一关',
      subLabel: `挑战第 ${levelId + 1} 关`,
      variant: 'play_lime',
      width: 424,
      height: 98,
      fontSize: 35,
      onTap: () => {
        this.hide();
        EventBus.emit('level:next');
      },
    });
    nextBtn.y = 0;
    this._primaryBtn = nextBtn;
    this._primarySheen = attachButtonGlossSheen(nextBtn, 424, 98);
    this._btnLayer.addChild(nextBtn);

    const homeLink = this._createSubtleHomeButton(() => {
      this.hide();
      EventBus.emit('level:home');
    });
    homeLink.y = 92;
    this._btnLayer.addChild(homeLink);

    TweenManager.to({ target: this._btnLayer, props: { alpha: 1 }, duration: 0.22, delay });
    TweenManager.to({ target: this._btnLayer.scale, props: { x: 1, y: 1 }, duration: 0.34, delay, ease: Ease.easeOutBack });
  }

  private _createSubtleHomeButton(onTap: () => void): PIXI.Container {
    const btn = new PIXI.Container();
    btn.eventMode = 'static';
    btn.cursor = 'pointer';
    btn.hitArea = new PIXI.RoundedRectangle(-110, -24, 220, 48, 24);

    const pill = new PIXI.Graphics();
    pill.beginFill(0xFFFFFF, 0.14);
    pill.drawRoundedRect(-96, -21, 192, 42, 21);
    pill.endFill();
    btn.addChild(pill);

    const txt = new PIXI.Text('返回首页', new PIXI.TextStyle({
      fontFamily: getHeavyFont(),
      fontSize: 21,
      fontWeight: 'bold',
      fill: 0xD6E6FF,
    }));
    txt.anchor.set(0.5);
    btn.addChild(txt);

    btn.on('pointerdown', () => {
      AudioManager.play('button');
      btn.scale.set(0.94);
    });
    btn.on('pointerup', () => {
      btn.scale.set(1);
      onTap();
    });
    btn.on('pointerupoutside', () => btn.scale.set(1));
    return btn;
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
        vx: Math.cos(a) * spd,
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
    g.x = 36 + Math.random() * (W - 72);
    g.y = -20;
    this._fxBackLayer.addChild(g);
    this._particles.push({
      node: g,
      vx: (Math.random() - 0.5) * 65,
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

    if (this._haloSprite && !this._haloSprite.destroyed) {
      const s = 1 + Math.sin(this._clock * 3.0) * 0.06;
      this._haloSprite.scale.set(s);
      this._haloSprite.alpha = 0.56 + Math.sin(this._clock * 3.0) * 0.16;
    }

    if (this._heroFloatNode && !this._heroFloatNode.destroyed) {
      this._heroFloatNode.y = this._heroFloatBaseY + Math.sin(this._clock * 4.0) * 6;
      this._heroFloatNode.rotation = Math.sin(this._clock * 2.8) * 0.035;
    }

    if (this._rewardFloatNode && !this._rewardFloatNode.destroyed && this._inChestAct2 && this._clock > 1.35) {
      this._rewardFloatNode.y = this._rewardFloatBaseY + Math.sin(this._clock * 3.6) * 8;
    }

    // Act 1 chest anticipation rattle before bursting open!
    if (this._chestShakeNode && !this._chestShakeNode.destroyed && this._chestShakeIntensity > 0) {
      this._chestShakeNode.rotation = Math.sin(this._clock * 46) * 0.13 * this._chestShakeIntensity;
    }

    if (this._primaryBtn && !this._primaryBtn.destroyed && this._clock > 0.7) {
      const pulse = 1 + Math.sin((this._clock - 0.7) * 3.8) * 0.025;
      this._primaryBtn.scale.set(pulse, pulse);
    }

    if (this._primarySheen && !this._primarySheen.destroyed) {
      const c = (this._clock % 2.4) / 2.4;
      this._primarySheen.x = c < 0.36 ? -290 + (c / 0.36) * 600 : -290;
    }
    if (this._secondarySheen && !this._secondarySheen.destroyed) {
      const c = ((this._clock + 1.1) % 2.4) / 2.4;
      this._secondarySheen.x = c < 0.36 ? -290 + (c / 0.36) * 600 : -290;
    }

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
      p.node.alpha = remain < 0.25 ? remain / 0.25 : 1;
    }
  }

  hide(): void {
    this._clearAll();
    this.visible = false;
  }
}
