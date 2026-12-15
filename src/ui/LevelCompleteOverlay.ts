import * as PIXI from 'pixi.js';
import { Game } from '@/core/Game';
import { TweenManager, Ease } from '@/core/TweenManager';
import { EventBus } from '@/core/EventBus';
import { AudioManager } from '@/core/AudioManager';
import { Platform } from '@/core/PlatformService';
import { loadImageTexture } from '@/utils/imageTexture';
import { createCandyTextStyle, createCreamTextStyle, getHeavyFont } from '@/utils/fontLoader';
import { createJellyButton } from '@/ui/NineSliceUi';

export interface MilestoneRewardInfo {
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

interface FloatingBalloon {
  sprite: PIXI.Sprite;
  baseX: number;
  speedY: number;
  swayAmp: number;
  swayFreq: number;
  phase: number;
}

const CONFETTI_COLORS = [0xFFD93D, 0xFF5E7E, 0x26D0CE, 0x38E54D, 0xFF9F1C, 0xC084FC];
const BALLOON_TINTS = [0xFFFFFF, 0xFF7B9C, 0xFFD93D, 0x7CF29C];

/**
 * Full-Stage Commercial Pixar Victory Carnival Theater:
 *   Beat 0 (0.00s): Luminous sunlit backdrop + twin counter-rotating golden god-rays
 *   Beat 1 (0.08s): Jumping Trophy Shiba pops sky-high + Sculpted Crown Victory Banner slams in
 *                   + Dual side party-popper cannons fire 48+ 3D stars, ribbons & fluttering confetti
 *   Beat 2 (0.28s): Vivid turquoise-gold enameled score deck springs in + rolling score odometer
 *                   + Streak flame ribbon + Milestone Chest burst (every 5 levels!)
 *   Beat 3 (0.48s): Breathing emerald "下一关" CTA with continuous diagonal gloss sheen!
 */
export class LevelCompleteOverlay extends PIXI.Container {
  private _backdropLayer = new PIXI.Container();
  private _raysBack = new PIXI.Graphics();
  private _raysFront = new PIXI.Graphics();
  private _balloonLayer = new PIXI.Container();
  private _stage = new PIXI.Container();
  private _fxLayer = new PIXI.Container();

  private _shibaWrap = new PIXI.Container();
  private _shibaSprite: PIXI.Sprite | null = null;
  private _bannerWrap = new PIXI.Container();
  private _bannerTitle!: PIXI.Text;
  private _bannerSub!: PIXI.Text;
  private _popperLeft = new PIXI.Container();
  private _popperRight = new PIXI.Container();

  private _cardWrap = new PIXI.Container();
  private _scoreText!: PIXI.Text;
  private _metaText!: PIXI.Text;
  private _dynamicCardLayer = new PIXI.Container();
  private _btnLayer = new PIXI.Container();
  private _primaryBtn: PIXI.Container | null = null;
  private _primarySheen: PIXI.Graphics | null = null;
  private _chestSprite: PIXI.Sprite | null = null;

  private _textures: {
    shiba?: PIXI.Texture | null;
    banner?: PIXI.Texture | null;
    chest?: PIXI.Texture | null;
    glow?: PIXI.Texture | null;
    star?: PIXI.Texture | null;
    ribbon?: PIXI.Texture | null;
    balloon?: PIXI.Texture | null;
    popper?: PIXI.Texture | null;
  } = {};

  private _particles: ConfettiParticle[] = [];
  private _balloons: FloatingBalloon[] = [];
  private _clock = 0;
  private _confettiRainTimer = 0;
  private _scoreRollState = { val: 0 };
  private _lastOpts: LevelCompleteShowOptions | null = null;
  private _timers: ReturnType<typeof setTimeout>[] = [];

  constructor() {
    super();
    this.visible = false;
    this.eventMode = 'static';

    this._buildStaticTheater();
    this._preloadTextures();
  }

  private _preloadTextures(): void {
    void Promise.all([
      loadImageTexture('subpkg_assets/images/ui/victory_hero_shiba.png'),
      loadImageTexture('subpkg_assets/images/ui/victory_header_banner.png'),
      loadImageTexture('subpkg_assets/images/ui/icon_milestone_chest.png'),
      loadImageTexture('subpkg_assets/images/vfx/vfx_soft_glow.png'),
      loadImageTexture('subpkg_assets/images/vfx/fx_star_gold.png'),
      loadImageTexture('subpkg_assets/images/vfx/fx_ribbon_coral.png'),
      loadImageTexture('subpkg_assets/images/vfx/fx_balloon_teal.png'),
      loadImageTexture('subpkg_assets/images/vfx/fx_party_popper.png'),
    ]).then(([shiba, banner, chest, glow, star, ribbon, balloon, popper]) => {
      if (this.destroyed) return;
      this._textures = { shiba, banner, chest, glow, star, ribbon, balloon, popper };
      this._attachLoadedHeroArt();
      if (this.visible && this._lastOpts) {
        this._renderDynamicCard(this._lastOpts);
      }
    });
  }

  private _buildStaticTheater(): void {
    const W = Game.logicWidth;
    const H = Game.logicHeight;
    const cx = W / 2;

    // 0. Luminous deep-teal sunlit wash backdrop
    const wash = new PIXI.Graphics();
    wash.beginFill(0x092B3B, 0.72);
    wash.drawRect(0, 0, W, H);
    wash.endFill();
    wash.eventMode = 'static';
    wash.on('pointerdown', (e) => e.stopPropagation());
    this._backdropLayer.addChild(wash);
    this.addChild(this._backdropLayer);

    // Volumetric soft sunlit twin counter-rotating sunburst god-rays (feathered studio spotlight!)
    const raysY = Math.round(H * 0.29);
    this._drawSunburst(this._raysBack, 16, Math.max(W, H) * 0.66, 0xFFE066, 0.13);
    this._raysBack.x = cx;
    this._raysBack.y = raysY;
    this._raysBack.blendMode = PIXI.BLEND_MODES.ADD;
    this.addChild(this._raysBack);

    this._drawSunburst(this._raysFront, 12, Math.max(W, H) * 0.48, 0xFFF7C2, 0.10);
    this._raysFront.x = cx;
    this._raysFront.y = raysY;
    this._raysFront.blendMode = PIXI.BLEND_MODES.ADD;
    this.addChild(this._raysFront);

    this.addChild(this._balloonLayer);

    // Main interactive theater stage
    this._stage.eventMode = 'static';
    this.addChild(this._stage);

    // 1. Jumping Trophy Shiba Hero (y = H * 0.245)
    this._shibaWrap.x = cx;
    this._shibaWrap.y = Math.round(H * 0.245);
    this._stage.addChild(this._shibaWrap);

    // Dual corner Party Poppers aimed toward center!
    this._popperLeft.x = 76;
    this._popperLeft.y = Math.round(H * 0.44);
    this._stage.addChild(this._popperLeft);

    this._popperRight.x = W - 76;
    this._popperRight.y = Math.round(H * 0.44);
    this._popperRight.scale.x = -1;
    this._stage.addChild(this._popperRight);

    // 2. Sculpted Pixar Crown Victory Banner (y = H * 0.398)
    this._bannerWrap.x = cx;
    this._bannerWrap.y = Math.round(H * 0.398);
    this._stage.addChild(this._bannerWrap);

    this._bannerTitle = new PIXI.Text('通关成功!', createCandyTextStyle({
      fontSize: 50,
      fill: ['#FFFDF6', '#FFF0A0'],
      stroke: 0x8F2D06,
      strokeThickness: 8,
      shadowColor: 0x4A1202,
      shadowDistance: 3,
    }));
    this._bannerTitle.anchor.set(0.5, 0.5);
    this._bannerTitle.y = 14;
    this._bannerWrap.addChild(this._bannerTitle);

    this._bannerSub = new PIXI.Text('', createCandyTextStyle({
      fontSize: 23,
      fill: ['#FFFFFF', '#FEF08A'],
      stroke: 0x0C5B6B,
      strokeThickness: 5,
      shadowDistance: 1.5,
    }));
    this._bannerSub.anchor.set(0.5, 0.5);
    this._bannerSub.y = 114;
    this._bannerWrap.addChild(this._bannerSub);

    // 3. Vibrant Sculpted Score & Reward Stage Card (y = H * 0.618)
    this._cardWrap.x = cx;
    this._cardWrap.y = Math.round(H * 0.618);
    this._stage.addChild(this._cardWrap);

    const cardW = Math.min(596, W - 76);
    const cardH = 266;
    const cardShell = new PIXI.Graphics();
    // Soft deep teal ambient drop shadow
    cardShell.beginFill(0x061D29, 0.42);
    cardShell.drawRoundedRect(-cardW / 2 + 4, -cardH / 2 + 14, cardW, cardH, 36);
    cardShell.endFill();
    // Outer honey-gold beveled rim
    cardShell.lineStyle(6, 0xFFCB3B, 1);
    cardShell.beginFill(0x16B6CC, 1);
    cardShell.drawRoundedRect(-cardW / 2, -cardH / 2, cardW, cardH, 34);
    cardShell.endFill();
    // Glossy inner cream-ivory stage face
    cardShell.lineStyle(3, 0x88ECFA, 0.85);
    cardShell.beginFill(0xFFFDF5, 0.99);
    cardShell.drawRoundedRect(-cardW / 2 + 12, -cardH / 2 + 12, cardW - 24, cardH - 24, 24);
    cardShell.endFill();
    // Subtle top sunlit warm specular arc inside the card
    cardShell.beginFill(0xFEF3C7, 0.42);
    cardShell.drawRoundedRect(-cardW / 2 + 20, -cardH / 2 + 18, cardW - 40, 102, 18);
    cardShell.endFill();
    this._cardWrap.addChild(cardShell);

    this._scoreText = new PIXI.Text('0 分', createCandyTextStyle({
      fontSize: 56,
      fill: ['#FFFDF4', '#FFD43B'],
      stroke: 0x8A3B06,
      strokeThickness: 8,
      shadowColor: 0x4A1D02,
      shadowDistance: 3,
    }));
    this._scoreText.anchor.set(0.5, 0.5);
    this._scoreText.y = -74;
    this._cardWrap.addChild(this._scoreText);

    this._metaText = new PIXI.Text('', createCreamTextStyle({
      fontSize: 21,
      fill: 0x6F4A24,
      heavy: true,
    }));
    this._metaText.anchor.set(0.5, 0.5);
    this._metaText.y = -24;
    this._cardWrap.addChild(this._metaText);

    this._cardWrap.addChild(this._dynamicCardLayer);

    // 4. Action CTAs
    this._btnLayer.x = cx;
    this._btnLayer.y = Math.round(H * 0.808);
    this._stage.addChild(this._btnLayer);

    // 5. Top-most live 3D particle cannon layer
    this.addChild(this._fxLayer);
  }

  private _attachLoadedHeroArt(): void {
    // Spotlight glow behind Shiba
    if (this._textures.glow && this._shibaWrap.children.length === 0) {
      const halo = new PIXI.Sprite(this._textures.glow);
      halo.anchor.set(0.5, 0.5);
      halo.blendMode = PIXI.BLEND_MODES.ADD;
      halo.width = 430;
      halo.height = 430;
      halo.tint = 0xFFE382;
      halo.alpha = 0.82;
      this._shibaWrap.addChild(halo);
    }
    if (this._textures.shiba && !this._shibaSprite) {
      const sp = new PIXI.Sprite(this._textures.shiba);
      sp.anchor.set(0.5, 0.5);
      sp.width = 304;
      sp.height = 304;
      this._shibaWrap.addChild(sp);
      this._shibaSprite = sp;
    }
    if (this._textures.banner && this._bannerWrap.children.length === 2) {
      const sp = new PIXI.Sprite(this._textures.banner);
      sp.anchor.set(0.5, 0.5);
      const w = Math.min(624, Game.logicWidth - 44);
      sp.width = w;
      sp.height = w * (this._textures.banner.height / Math.max(1, this._textures.banner.width));
      this._bannerWrap.addChildAt(sp, 0);
    }
    if (this._textures.popper) {
      if (this._popperLeft.children.length === 0) {
        const pl = new PIXI.Sprite(this._textures.popper);
        pl.anchor.set(0.5, 0.5);
        pl.width = 114;
        pl.height = 114;
        this._popperLeft.addChild(pl);
      }
      if (this._popperRight.children.length === 0) {
        const pr = new PIXI.Sprite(this._textures.popper);
        pr.anchor.set(0.5, 0.5);
        pr.width = 114;
        pr.height = 114;
        this._popperRight.addChild(pr);
      }
    }
  }

  private _drawSunburst(g: PIXI.Graphics, rayCount: number, radius: number, color: number, alpha: number): void {
    g.clear();
    const step = (Math.PI * 2) / rayCount;
    const halfSpread = step * 0.26;
    for (let i = 0; i < rayCount; i++) {
      const a = i * step;
      g.beginFill(color, alpha);
      g.moveTo(0, 0);
      g.lineTo(Math.cos(a - halfSpread) * radius, Math.sin(a - halfSpread) * radius);
      g.lineTo(Math.cos(a + halfSpread) * radius, Math.sin(a + halfSpread) * radius);
      g.closePath();
      g.endFill();
    }
  }

  private _renderDynamicCard(opts: LevelCompleteShowOptions): void {
    this._dynamicCardLayer.removeChildren();
    this._chestSprite = null;

    const cardW = Math.min(596, Game.logicWidth - 76);

    if (opts.milestoneReward) {
      const reward = opts.milestoneReward;
      const box = new PIXI.Graphics();
      box.lineStyle(2.5, 0xF59E0B, 0.85);
      box.beginFill(0xFEF3C7, 0.96);
      box.drawRoundedRect(-(cardW - 56) / 2, 4, cardW - 56, 108, 22);
      box.endFill();
      this._dynamicCardLayer.addChild(box);

      if (this._textures.glow) {
        const halo = new PIXI.Sprite(this._textures.glow);
        halo.anchor.set(0.5, 0.5);
        halo.blendMode = PIXI.BLEND_MODES.ADD;
        halo.x = -188;
        halo.y = 58;
        halo.width = 136;
        halo.height = 136;
        halo.alpha = 0.85;
        this._dynamicCardLayer.addChild(halo);
      }
      if (this._textures.chest) {
        const chest = new PIXI.Sprite(this._textures.chest);
        chest.anchor.set(0.5, 0.5);
        chest.x = -188;
        chest.y = 57;
        chest.width = 98;
        chest.height = 98;
        this._dynamicCardLayer.addChild(chest);
        this._chestSprite = chest;
      }

      const tag = new PIXI.Text(`逢五宝箱 · 免费送 ${reward.propName} ×1`, createCreamTextStyle({
        fontSize: 20,
        fill: 0x9A3412,
        heavy: true,
      }));
      tag.anchor.set(0.5, 0.5);
      tag.x = 58;
      tag.y = 28;
      this._dynamicCardLayer.addChild(tag);

      let doubleClaimed = false;
      const doubleBtn = createJellyButton({
        label: '▶ 看广告双倍再领 +1',
        variant: 'gold',
        width: 288,
        height: 54,
        fontSize: 20,
        onTap: () => {
          if (doubleClaimed) return;
          void reward.onDoubleClaim().then((ok) => {
            if (ok && !doubleBtn.destroyed) {
              doubleClaimed = true;
              doubleBtn.visible = false;
              tag.text = `已双倍领取 ${reward.propName} ×2！`;
              this._fireBurst(Game.logicWidth / 2, this._cardWrap.y + 56, 20);
            }
          });
        },
      });
      doubleBtn.x = 58;
      doubleBtn.y = 76;
      this._dynamicCardLayer.addChild(doubleBtn);
      return;
    }

    // Normal level: Fiery streak pill + vibrant Next-Goal teaser banner!
    if (opts.clearStreak >= 2) {
      const streakBg = new PIXI.Graphics();
      streakBg.lineStyle(2, 0xFFCB3B, 0.95);
      streakBg.beginFill(0xFF5A36, 1);
      streakBg.drawRoundedRect(-118, 6, 236, 40, 20);
      streakBg.endFill();
      this._dynamicCardLayer.addChild(streakBg);

      const streakTxt = new PIXI.Text(`🔥 势如破竹 · ${opts.clearStreak} 连胜!`, createCandyTextStyle({
        fontSize: 21,
        fill: ['#FFFDF5', '#FEF08A'],
        stroke: 0x7C1D04,
        strokeThickness: 4,
        shadowDistance: 1,
      }));
      streakTxt.anchor.set(0.5, 0.5);
      streakTxt.y = 26;
      this._dynamicCardLayer.addChild(streakTxt);
    }

    const teaserY = opts.clearStreak >= 2 ? 78 : 54;
    const pill = new PIXI.Graphics();
    pill.lineStyle(2.5, 0x22C7DC, 0.78);
    pill.beginFill(0xE6FAFC, 0.96);
    pill.drawRoundedRect(-(cardW - 68) / 2, teaserY - 24, cardW - 68, 48, 22);
    pill.endFill();
    this._dynamicCardLayer.addChild(pill);

    const teaser = new PIXI.Text(opts.nextGoalTeaser, new PIXI.TextStyle({
      fontFamily: getHeavyFont(),
      fontSize: 21,
      fontWeight: 'bold',
      fill: 0x0C5B6B,
    }));
    teaser.anchor.set(0.5, 0.5);
    teaser.y = teaserY;
    this._dynamicCardLayer.addChild(teaser);
  }

  private _rebuildButtons(levelId: number): void {
    this._btnLayer.removeChildren();
    this._primaryBtn = null;
    this._primarySheen = null;

    const nextBtn = createJellyButton({
      label: '下一关',
      subLabel: `挑战第 ${levelId + 1} 关`,
      variant: 'green',
      width: 446,
      height: 98,
      fontSize: 36,
      onTap: () => {
        this.hide();
        EventBus.emit('level:next');
      },
    });
    nextBtn.y = 0;

    // Glossy diagonal light sheen mask sweeping across the emerald CTA button!
    const sheenMask = new PIXI.Graphics();
    sheenMask.beginFill(0xFFFFFF, 1);
    sheenMask.drawRoundedRect(-214, -42, 428, 84, 42);
    sheenMask.endFill();
    nextBtn.addChild(sheenMask);

    const sheen = new PIXI.Graphics();
    sheen.blendMode = PIXI.BLEND_MODES.ADD;
    sheen.beginFill(0xFFFFFF, 0.34);
    sheen.moveTo(-26, -54);
    sheen.lineTo(22, -54);
    sheen.lineTo(-10, 54);
    sheen.lineTo(-58, 54);
    sheen.closePath();
    sheen.endFill();
    sheen.mask = sheenMask;
    sheen.x = -290;
    nextBtn.addChild(sheen);

    this._btnLayer.addChild(nextBtn);
    this._primaryBtn = nextBtn;
    this._primarySheen = sheen;

    const homeBtn = createJellyButton({
      label: '返回首页',
      variant: 'blue',
      width: 256,
      height: 66,
      fontSize: 25,
      onTap: () => {
        this.hide();
        EventBus.emit('level:home');
      },
    });
    homeBtn.y = 104;
    this._btnLayer.addChild(homeBtn);
  }

  private _clearFx(): void {
    for (const t of this._timers) clearTimeout(t);
    this._timers = [];
    this._particles = [];
    this._balloons = [];
    this._fxLayer.removeChildren();
    this._balloonLayer.removeChildren();
  }

  private _spawnBalloons(): void {
    if (!this._textures.balloon) return;
    const W = Game.logicWidth;
    const H = Game.logicHeight;
    const slots = [
      { x: 64, y: H + 80, s: 0.72, spd: 95 },
      { x: W - 62, y: H + 150, s: 0.78, spd: 108 },
      { x: 118, y: H + 260, s: 0.58, spd: 86 },
      { x: W - 114, y: H + 320, s: 0.62, spd: 92 },
    ];
    slots.forEach((slot, idx) => {
      const sp = new PIXI.Sprite(this._textures.balloon!);
      sp.anchor.set(0.5, 0.5);
      sp.width = 112 * slot.s;
      sp.height = 112 * slot.s;
      sp.tint = BALLOON_TINTS[idx % BALLOON_TINTS.length];
      sp.alpha = 0.92;
      sp.x = slot.x;
      sp.y = slot.y;
      this._balloonLayer.addChild(sp);
      this._balloons.push({
        sprite: sp,
        baseX: slot.x,
        speedY: slot.spd,
        swayAmp: 14 + idx * 4,
        swayFreq: 1.5 + idx * 0.25,
        phase: idx * 1.4,
      });
    });
  }

  private _fireSideCannons(): void {
    const W = Game.logicWidth;
    const H = Game.logicHeight;
    const py = Math.round(H * 0.44);
    this._fireDirectionalCannon(76, py, 1, 24);
    this._fireDirectionalCannon(W - 76, py, -1, 24);

    // Elastic recoil on both poppers
    [this._popperLeft, this._popperRight].forEach((p, idx) => {
      const sx = idx === 0 ? 1 : -1;
      p.scale.set(sx * 1.38, 0.76);
      TweenManager.to({
        target: p.scale,
        props: { x: sx, y: 1 },
        duration: 0.36,
        ease: Ease.easeOutBack,
      });
    });
  }

  private _fireDirectionalCannon(ox: number, oy: number, dirX: number, count: number): void {
    for (let i = 0; i < count; i++) {
      const roll = Math.random();
      let node: PIXI.DisplayObject;
      let baseScale = 1;
      if (roll < 0.28 && this._textures.star) {
        const sp = new PIXI.Sprite(this._textures.star);
        sp.anchor.set(0.5);
        const sz = 24 + Math.random() * 24;
        sp.width = sz;
        sp.height = sz;
        node = sp;
        baseScale = sp.scale.x;
      } else if (roll < 0.56 && this._textures.ribbon) {
        const sp = new PIXI.Sprite(this._textures.ribbon);
        sp.anchor.set(0.5);
        const sz = 30 + Math.random() * 24;
        sp.width = sz;
        sp.height = sz;
        sp.tint = CONFETTI_COLORS[Math.floor(Math.random() * CONFETTI_COLORS.length)];
        node = sp;
        baseScale = sp.scale.x;
      } else {
        const g = new PIXI.Graphics();
        const col = CONFETTI_COLORS[Math.floor(Math.random() * CONFETTI_COLORS.length)];
        g.beginFill(col, 1);
        g.drawRoundedRect(-7, -4, 14, 8, 2);
        g.endFill();
        node = g;
        baseScale = 0.85 + Math.random() * 0.7;
        node.scale.set(baseScale);
      }

      node.x = ox + dirX * (18 + Math.random() * 22);
      node.y = oy - 16 + (Math.random() - 0.5) * 32;
      this._fxLayer.addChild(node);

      const speed = 360 + Math.random() * 520;
      const angle = dirX > 0
        ? (-Math.PI * 0.44 + (Math.random() - 0.5) * 0.58)
        : (-Math.PI * 0.56 + (Math.random() - 0.5) * 0.58);
      this._particles.push({
        node,
        vx: Math.cos(angle) * speed,
        vy: Math.sin(angle) * speed - 120,
        gravity: 640 + Math.random() * 240,
        drag: 0.985,
        rotSpeed: (Math.random() - 0.5) * 11,
        flutterPhase: Math.random() * Math.PI * 2,
        flutterSpeed: 7 + Math.random() * 7,
        baseScale,
        life: 0,
        maxLife: 2.3 + Math.random() * 1.3,
      });
    }
  }

  private _fireBurst(cx: number, cy: number, count: number): void {
    for (let i = 0; i < count; i++) {
      const useStar = i % 2 === 0 && this._textures.star;
      let node: PIXI.DisplayObject;
      let baseScale = 1;
      if (useStar && this._textures.star) {
        const sp = new PIXI.Sprite(this._textures.star);
        sp.anchor.set(0.5);
        const sz = 22 + Math.random() * 20;
        sp.width = sz;
        sp.height = sz;
        node = sp;
        baseScale = sp.scale.x;
      } else {
        const g = new PIXI.Graphics();
        g.beginFill(CONFETTI_COLORS[i % CONFETTI_COLORS.length], 1);
        g.drawRoundedRect(-6, -4, 12, 8, 2);
        g.endFill();
        node = g;
        baseScale = 1;
      }
      node.x = cx;
      node.y = cy;
      this._fxLayer.addChild(node);
      const a = (Math.PI * 2 * i) / count + (Math.random() - 0.5) * 0.3;
      const spd = 240 + Math.random() * 340;
      this._particles.push({
        node,
        vx: Math.cos(a) * spd,
        vy: Math.sin(a) * spd - 140,
        gravity: 560,
        drag: 0.975,
        rotSpeed: (Math.random() - 0.5) * 10,
        flutterPhase: Math.random() * 6,
        flutterSpeed: 8,
        baseScale,
        life: 0,
        maxLife: 1.6 + Math.random() * 0.8,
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
    this._fxLayer.addChild(g);
    this._particles.push({
      node: g,
      vx: (Math.random() - 0.5) * 65,
      vy: 140 + Math.random() * 110,
      gravity: 90,
      drag: 0.995,
      rotSpeed: (Math.random() - 0.5) * 7,
      flutterPhase: Math.random() * 6,
      flutterSpeed: 6 + Math.random() * 5,
      baseScale: 0.85 + Math.random() * 0.5,
      life: 0,
      maxLife: 3.6,
    });
  }

  show(opts: LevelCompleteShowOptions): void {
    this._clearFx();
    this._lastOpts = opts;
    this._clock = 0;
    this._confettiRainTimer = 0;

    this._bannerSub.text = `第 ${opts.levelId} 关 · ${opts.chapterName}`;
    this._metaText.text = `目标 ${opts.targetScore} 分 · 已达成`;
    this._scoreText.text = '0 分';
    this._renderDynamicCard(opts);
    this._rebuildButtons(opts.levelId);
    this._attachLoadedHeroArt();
    this._spawnBalloons();

    // Reset choreographed entrance transforms
    this._backdropLayer.alpha = 0;
    this._raysBack.alpha = 0;
    this._raysBack.scale.set(0.35);
    this._raysFront.alpha = 0;
    this._raysFront.scale.set(0.35);

    const H = Game.logicHeight;
    const shibaTargetY = Math.round(H * 0.245);
    this._shibaWrap.y = shibaTargetY + 90;
    this._shibaWrap.scale.set(0.25);
    this._shibaWrap.alpha = 0;

    this._bannerWrap.scale.set(0.28);
    this._bannerWrap.alpha = 0;

    const cardTargetY = Math.round(H * 0.618);
    this._cardWrap.y = cardTargetY + 84;
    this._cardWrap.scale.set(0.76);
    this._cardWrap.alpha = 0;

    this._btnLayer.scale.set(0.5);
    this._btnLayer.alpha = 0;
    this._popperLeft.alpha = 0;
    this._popperRight.alpha = 0;

    this.visible = true;
    Platform.vibrateShort('heavy');

    // Beat 0: Sunlit backdrop + god-rays bloom
    TweenManager.to({ target: this._backdropLayer, props: { alpha: 1 }, duration: 0.22, ease: Ease.easeOutQuad });
    TweenManager.to({ target: this._raysBack, props: { alpha: 1 }, duration: 0.34 });
    TweenManager.to({ target: this._raysBack.scale, props: { x: 1, y: 1 }, duration: 0.42, ease: Ease.easeOutBack });
    TweenManager.to({ target: this._raysFront, props: { alpha: 1 }, duration: 0.38 });
    TweenManager.to({ target: this._raysFront.scale, props: { x: 1, y: 1 }, duration: 0.48, ease: Ease.easeOutBack });

    // Beat 1: Jumping Trophy Shiba + Crown Banner + Dual Party Poppers!
    TweenManager.to({ target: this._shibaWrap, props: { y: shibaTargetY, alpha: 1 }, duration: 0.40, delay: 0.05, ease: Ease.easeOutBack });
    TweenManager.to({ target: this._shibaWrap.scale, props: { x: 1, y: 1 }, duration: 0.44, delay: 0.05, ease: Ease.easeOutBack });

    TweenManager.to({ target: this._bannerWrap, props: { alpha: 1 }, duration: 0.22, delay: 0.12 });
    TweenManager.to({ target: this._bannerWrap.scale, props: { x: 1, y: 1 }, duration: 0.38, delay: 0.12, ease: Ease.easeOutBack });

    TweenManager.to({ target: this._popperLeft, props: { alpha: 1 }, duration: 0.18, delay: 0.10 });
    TweenManager.to({ target: this._popperRight, props: { alpha: 1 }, duration: 0.18, delay: 0.10 });

    this._timers.push(setTimeout(() => {
      if (!this.visible || this.destroyed) return;
      this._fireSideCannons();
      AudioManager.play('eliminateBig', { volumeMul: 0.65 });
    }, 110));

    this._timers.push(setTimeout(() => {
      if (!this.visible || this.destroyed) return;
      this._fireBurst(Game.logicWidth / 2, Math.round(H * 0.26), 18);
    }, 420));

    // Beat 2: Score deck springs in + rolling odometer counter!
    TweenManager.to({ target: this._cardWrap, props: { y: cardTargetY, alpha: 1 }, duration: 0.36, delay: 0.24, ease: Ease.easeOutBack });
    TweenManager.to({ target: this._cardWrap.scale, props: { x: 1, y: 1 }, duration: 0.36, delay: 0.24, ease: Ease.easeOutBack });

    TweenManager.cancelTarget(this._scoreRollState);
    this._scoreRollState.val = 0;
    TweenManager.to({
      target: this._scoreRollState,
      props: { val: opts.score },
      duration: 0.62,
      delay: 0.30,
      ease: Ease.easeOutQuad,
      onUpdate: () => {
        if (!this._scoreText.destroyed) {
          this._scoreText.text = `${Math.round(this._scoreRollState.val)} 分`;
        }
      },
      onComplete: () => {
        if (!this._scoreText.destroyed) {
          this._scoreText.text = `${opts.score} 分`;
          this._scoreText.scale.set(1.22, 1.22);
          TweenManager.to({ target: this._scoreText.scale, props: { x: 1, y: 1 }, duration: 0.24, ease: Ease.easeOutBack });
        }
      },
    });

    // Beat 3: Action buttons bounce in!
    TweenManager.to({ target: this._btnLayer, props: { alpha: 1 }, duration: 0.22, delay: 0.42 });
    TweenManager.to({ target: this._btnLayer.scale, props: { x: 1, y: 1 }, duration: 0.36, delay: 0.42, ease: Ease.easeOutBack });
  }

  update(dt: number): void {
    if (!this.visible || this.destroyed) return;
    this._clock += dt;

    // 1. Volumetric counter-rotating golden god-rays
    this._raysBack.rotation += dt * 0.28;
    this._raysFront.rotation -= dt * 0.19;

    // 2. Joyful bobbing Trophy Shiba + rhythmic Milestone Chest wiggle
    if (this._shibaSprite && !this._shibaSprite.destroyed) {
      this._shibaSprite.y = Math.sin(this._clock * 4.2) * 8;
      this._shibaSprite.rotation = Math.sin(this._clock * 3.1) * 0.045;
    }
    if (this._chestSprite && !this._chestSprite.destroyed) {
      const wobble = Math.sin(this._clock * 6.5) * 0.06;
      this._chestSprite.rotation = wobble;
      const pulse = 1 + Math.sin(this._clock * 4.5) * 0.04;
      this._chestSprite.scale.set(pulse * (98 / Math.max(1, this._chestSprite.texture.width)));
    }

    // 3. Breathing emerald primary CTA + sweeping glossy sheen
    if (this._primaryBtn && !this._primaryBtn.destroyed && this._clock > 0.85) {
      const pulse = 1 + Math.sin((this._clock - 0.85) * 3.8) * 0.028;
      this._primaryBtn.scale.set(pulse, pulse);
    }
    if (this._primarySheen && !this._primarySheen.destroyed) {
      const cycle = (this._clock % 2.4) / 2.4;
      this._primarySheen.x = cycle < 0.38 ? -290 + (cycle / 0.38) * 600 : -290;
    }

    // 4. Floating cheerful balloons along edges
    for (const b of this._balloons) {
      if (b.sprite.destroyed) continue;
      b.sprite.y -= b.speedY * dt;
      b.sprite.x = b.baseX + Math.sin(this._clock * b.swayFreq + b.phase) * b.swayAmp;
      b.sprite.rotation = Math.cos(this._clock * b.swayFreq + b.phase) * 0.08;
      if (b.sprite.y < -90) {
        b.sprite.y = Game.logicHeight + 90;
      }
    }

    // 5. Continuous celebratory confetti shower & physics update
    this._confettiRainTimer += dt;
    if (this._confettiRainTimer >= 0.16 && this._particles.length < 65) {
      this._confettiRainTimer = 0;
      this._spawnRainConfetti();
    }

    for (let i = this._particles.length - 1; i >= 0; i--) {
      const p = this._particles[i];
      p.life += dt;
      if (p.life >= p.maxLife || p.node.destroyed) {
        if (!p.node.destroyed) {
          this._fxLayer.removeChild(p.node);
          p.node.destroy();
        }
        this._particles.splice(i, 1);
        continue;
      }
      p.vx *= p.drag;
      p.vy = p.vy * p.drag + p.gravity * dt;
      p.node.x += p.vx * dt;
      p.node.y += p.vy * dt;
      p.node.rotation += p.rotSpeed * dt;
      p.flutterPhase += p.flutterSpeed * dt;
      p.node.scale.x = p.baseScale * (0.35 + Math.abs(Math.cos(p.flutterPhase)) * 0.65);
      const fadeStart = p.maxLife * 0.72;
      if (p.life > fadeStart) {
        p.node.alpha = Math.max(0, 1 - (p.life - fadeStart) / (p.maxLife - fadeStart));
      }
    }
  }

  hide(): void {
    this.visible = false;
    this._clearFx();
  }
}
