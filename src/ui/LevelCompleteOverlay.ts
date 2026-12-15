import * as PIXI from 'pixi.js';
import { Game } from '@/core/Game';
import { TweenManager, Ease } from '@/core/TweenManager';
import { EventBus } from '@/core/EventBus';
import { AudioManager } from '@/core/AudioManager';
import { Platform } from '@/core/PlatformService';
import { loadImageTexture } from '@/utils/imageTexture';
import { createCandyTextStyle, getHeavyFont } from '@/utils/fontLoader';
import { createModernFloatingCard, createModernPlayButton, createPillSliceBox } from '@/ui/NineSliceUi';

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

const CONFETTI_COLORS = [0xFFD93D, 0xFF5E7E, 0x38BDF8, 0x4ADE80, 0xFB923C, 0xA855F7];
const UI_PREFIX = 'subpkg_assets/images/ui/';

/**
 * Modern 2026 Glossy Toy-Plastic Victory Celebration Overlay (aligned to Parking Jam Flow):
 *   - Clean deep slate-indigo translucent veil + soft feathered golden studio glow (ZERO harsh triangle rays!)
 *   - Top snow-white 3D floating callout pill ("第 N 关 · 潮玩初见")
 *   - Leaping Pixar Trophy Shiba + sleek curved sunshine-gold 3D ribbon ("通关成功!") + 3D star/confetti burst
 *   - ONE ultra-clean baked 9-slice snow-white 3D card (ZERO cheap drawn colored borders!)
 *   - White-rimmed glossy electric-lime 3D "下一关" CTA with sweeping light sheen + clean snow-white "返回首页"
 */
export class LevelCompleteOverlay extends PIXI.Container {
  private _backdropLayer = new PIXI.Container();
  private _stage = new PIXI.Container();
  private _fxLayer = new PIXI.Container();

  private _calloutWrap = new PIXI.Container();
  private _calloutText!: PIXI.Text;

  private _shibaWrap = new PIXI.Container();
  private _shibaHalo: PIXI.Sprite | null = null;
  private _shibaSprite: PIXI.Sprite | null = null;

  private _bannerWrap = new PIXI.Container();
  private _bannerTitle!: PIXI.Text;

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
    ribbon?: PIXI.Texture | null;
    chest?: PIXI.Texture | null;
    glow?: PIXI.Texture | null;
    star?: PIXI.Texture | null;
    fxRibbon?: PIXI.Texture | null;
  } = {};

  private _particles: ConfettiParticle[] = [];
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
      loadImageTexture(`${UI_PREFIX}victory_hero_shiba.png`),
      loadImageTexture(`${UI_PREFIX}ribbon_gold_modern.png`),
      loadImageTexture(`${UI_PREFIX}icon_milestone_chest.png`),
      loadImageTexture('subpkg_assets/images/vfx/vfx_soft_glow.png'),
      loadImageTexture('subpkg_assets/images/vfx/fx_star_gold.png'),
      loadImageTexture('subpkg_assets/images/vfx/fx_ribbon_coral.png'),
    ]).then(([shiba, ribbon, chest, glow, star, fxRibbon]) => {
      if (this.destroyed) return;
      this._textures = { shiba, ribbon, chest, glow, star, fxRibbon };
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

    // 0. Clean deep slate-indigo translucent veil (ZERO harsh geometric sunburst stripes!)
    const wash = new PIXI.Graphics();
    wash.beginFill(0x162447, 0.82);
    wash.drawRect(0, 0, W, H);
    wash.endFill();
    wash.eventMode = 'static';
    wash.on('pointerdown', (e) => e.stopPropagation());
    this._backdropLayer.addChild(wash);
    this.addChild(this._backdropLayer);

    // 1. Clean 3D particle celebration layer BEHIND hero Shiba & card so confetti frames the stage without covering Shiba's face!
    this.addChild(this._fxLayer);

    this._stage.eventMode = 'static';
    this.addChild(this._stage);

    // 1. Top Floating Snow-White 3D Callout Pill (1:1 homage to Parking Jam Flow top callout!)
    this._calloutWrap.x = cx;
    this._calloutWrap.y = Math.max(Game.safeTop + 74, Math.round(H * 0.095));
    this._stage.addChild(this._calloutWrap);

    const calloutW = 356;
    const calloutH = 54;
    const calloutBg = createPillSliceBox(`${UI_PREFIX}ui_pill_row_white.png`, calloutW, calloutH, 0xF4F8FF);
    calloutBg.x = -calloutW / 2;
    calloutBg.y = -calloutH / 2;
    this._calloutWrap.addChild(calloutBg);

    this._calloutText = new PIXI.Text('', new PIXI.TextStyle({
      fontFamily: getHeavyFont(),
      fontSize: 22,
      fontWeight: 'bold',
      fill: 0x1E3A6E,
    }));
    this._calloutText.anchor.set(0.5, 0.5);
    this._calloutText.y = -1;
    this._calloutWrap.addChild(this._calloutText);

    // 2. Leaping Trophy Shiba Hero with soft golden radial studio glow
    this._shibaWrap.x = cx;
    this._shibaWrap.y = Math.round(H * 0.258);
    this._stage.addChild(this._shibaWrap);

    // 3. Sleek Modern Sunshine-Gold Curved 3D Ribbon ("通关成功!")
    this._bannerWrap.x = cx;
    this._bannerWrap.y = Math.round(H * 0.398);
    this._stage.addChild(this._bannerWrap);

    this._bannerTitle = new PIXI.Text('通关成功!', createCandyTextStyle({
      fontSize: 48,
      fill: '#FFFFFF',
      stroke: 0x8F4304,
      strokeThickness: 7,
      shadowColor: 0x572402,
      shadowDistance: 2.5,
    }));
    this._bannerTitle.anchor.set(0.5, 0.5);
    this._bannerTitle.y = -8;
    this._bannerWrap.addChild(this._bannerTitle);

    // 4. Ultra-Clean Snow-White 3D Floating Card (baked 9-slice, ZERO cheap colored borders!)
    this._cardWrap.x = cx;
    this._cardWrap.y = Math.round(H * 0.598);
    this._stage.addChild(this._cardWrap);

    const cardW = Math.min(588, W - 82);
    const cardH = 272;
    const cleanCard = createModernFloatingCard(cardW, cardH);
    this._cardWrap.addChild(cleanCard);

    // Big joyous score odometer in center-top of card
    this._scoreText = new PIXI.Text('0 分', createCandyTextStyle({
      fontSize: 56,
      fill: ['#FFFCEB', '#FFCC29'],
      stroke: 0x8C4305,
      strokeThickness: 7,
      shadowColor: 0x522402,
      shadowDistance: 2.5,
    }));
    this._scoreText.anchor.set(0.5, 0.5);
    this._scoreText.y = -76;
    this._cardWrap.addChild(this._scoreText);

    // Soft periwinkle target badge (zero cheap border stroke)
    const metaPill = new PIXI.Graphics();
    metaPill.beginFill(0xE6F0FF, 1);
    metaPill.drawRoundedRect(-142, -38, 284, 34, 17);
    metaPill.endFill();
    this._cardWrap.addChild(metaPill);

    this._metaText = new PIXI.Text('', new PIXI.TextStyle({
      fontFamily: getHeavyFont(),
      fontSize: 19,
      fontWeight: 'bold',
      fill: 0x2F5496,
    }));
    this._metaText.anchor.set(0.5, 0.5);
    this._metaText.y = -21;
    this._cardWrap.addChild(this._metaText);

    this._cardWrap.addChild(this._dynamicCardLayer);

    // 5. Modern 3D Action CTAs
    this._btnLayer.x = cx;
    this._btnLayer.y = Math.round(H * 0.798);
    this._stage.addChild(this._btnLayer);
  }

  private _attachLoadedHeroArt(): void {
    if (this._textures.glow && !this._shibaHalo) {
      const halo = new PIXI.Sprite(this._textures.glow);
      halo.anchor.set(0.5, 0.5);
      halo.blendMode = PIXI.BLEND_MODES.ADD;
      halo.width = 520;
      halo.height = 520;
      halo.tint = 0xFFE58A;
      halo.alpha = 0.58;
      this._shibaWrap.addChildAt(halo, 0);
      this._shibaHalo = halo;
    }
    if (this._textures.shiba && !this._shibaSprite) {
      const sp = new PIXI.Sprite(this._textures.shiba);
      sp.anchor.set(0.5, 0.5);
      sp.width = 294;
      sp.height = 294;
      this._shibaWrap.addChild(sp);
      this._shibaSprite = sp;
    }
    if (this._textures.ribbon && this._bannerWrap.children.length === 1) {
      const sp = new PIXI.Sprite(this._textures.ribbon);
      sp.anchor.set(0.5, 0.5);
      const w = Math.min(516, Game.logicWidth - 110);
      sp.width = w;
      sp.height = w * (this._textures.ribbon.height / Math.max(1, this._textures.ribbon.width));
      this._bannerWrap.addChildAt(sp, 0);
    }
  }

  private _renderDynamicCard(opts: LevelCompleteShowOptions): void {
    this._dynamicCardLayer.removeChildren();
    this._chestSprite = null;

    const cardW = Math.min(588, Game.logicWidth - 82);
    const innerW = cardW - 56;

    if (opts.milestoneReward) {
      const reward = opts.milestoneReward;
      // Soft butter-gold tint tray inside the snow-white 3D card (ZERO harsh borders!)
      const tray = new PIXI.Graphics();
      tray.beginFill(0xFFF4D4, 1);
      tray.drawRoundedRect(-innerW / 2, 10, innerW, 106, 22);
      tray.endFill();
      this._dynamicCardLayer.addChild(tray);

      if (this._textures.glow) {
        const halo = new PIXI.Sprite(this._textures.glow);
        halo.anchor.set(0.5);
        halo.blendMode = PIXI.BLEND_MODES.ADD;
        halo.x = -innerW / 2 + 64;
        halo.y = 63;
        halo.width = 132;
        halo.height = 132;
        halo.tint = 0xFFE07D;
        halo.alpha = 0.72;
        this._dynamicCardLayer.addChild(halo);
      }
      if (this._textures.chest) {
        const chest = new PIXI.Sprite(this._textures.chest);
        chest.anchor.set(0.5);
        chest.x = -innerW / 2 + 64;
        chest.y = 62;
        chest.width = 96;
        chest.height = 96;
        this._dynamicCardLayer.addChild(chest);
        this._chestSprite = chest;
      }

      const tag = new PIXI.Text(`逢五宝箱 · 免费送 ${reward.propName} ×1`, new PIXI.TextStyle({
        fontFamily: getHeavyFont(),
        fontSize: 20,
        fontWeight: 'bold',
        fill: 0x8F4304,
      }));
      tag.anchor.set(0.5, 0.5);
      tag.x = 54;
      tag.y = 33;
      this._dynamicCardLayer.addChild(tag);

      let doubleClaimed = false;
      const doubleBtn = createModernPlayButton({
        label: '▶ 看广告双倍再领 +1',
        variant: 'gold',
        width: 288,
        height: 52,
        fontSize: 19,
        onTap: () => {
          if (doubleClaimed) return;
          void reward.onDoubleClaim().then((ok) => {
            if (ok && !doubleBtn.destroyed) {
              doubleClaimed = true;
              doubleBtn.visible = false;
              tag.text = `已双倍领取 ${reward.propName} ×2！`;
              this._fireBurst(Game.logicWidth / 2, this._cardWrap.y + 60, 22);
            }
          });
        },
      });
      doubleBtn.x = 54;
      doubleBtn.y = 81;
      this._dynamicCardLayer.addChild(doubleBtn);
      return;
    }

    // Normal level: sleek vibrant streak pill + clean sky-blue teaser capsule (ZERO hard borders!)
    if (opts.clearStreak >= 2) {
      const streakPill = new PIXI.Graphics();
      streakPill.beginFill(0xFF5A5F, 1);
      streakPill.drawRoundedRect(-124, 12, 248, 38, 19);
      streakPill.endFill();
      this._dynamicCardLayer.addChild(streakPill);

      const streakTxt = new PIXI.Text(`🔥 势如破竹 · ${opts.clearStreak} 连胜!`, new PIXI.TextStyle({
        fontFamily: getHeavyFont(),
        fontSize: 20,
        fontWeight: 'bold',
        fill: 0xFFFFFF,
      }));
      streakTxt.anchor.set(0.5, 0.5);
      streakTxt.y = 31;
      this._dynamicCardLayer.addChild(streakTxt);
    }

    const teaserY = opts.clearStreak >= 2 ? 84 : 60;
    const tray = new PIXI.Graphics();
    tray.beginFill(0xEAF2FF, 1);
    tray.drawRoundedRect(-innerW / 2, teaserY - 25, innerW, 50, 25);
    tray.endFill();
    this._dynamicCardLayer.addChild(tray);

    const teaser = new PIXI.Text(opts.nextGoalTeaser, new PIXI.TextStyle({
      fontFamily: getHeavyFont(),
      fontSize: 20,
      fontWeight: 'bold',
      fill: 0x264A87,
    }));
    teaser.anchor.set(0.5, 0.5);
    teaser.y = teaserY;
    this._dynamicCardLayer.addChild(teaser);
  }

  private _rebuildButtons(levelId: number): void {
    this._btnLayer.removeChildren();
    this._primaryBtn = null;
    this._primarySheen = null;

    // White-rimmed glossy electric-lime 3D "Play / 下一关" CTA (1:1 Ref Video!)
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

    // Glossy diagonal light sheen sweeping smoothly across the Play button
    const sheenMask = new PIXI.Graphics();
    sheenMask.beginFill(0xFFFFFF, 1);
    sheenMask.drawRoundedRect(-198, -40, 396, 80, 40);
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

    const homeBtn = createModernPlayButton({
      label: '返回首页',
      variant: 'white',
      width: 256,
      height: 64,
      fontSize: 24,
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
    this._fxLayer.removeChildren();
  }

  private _fireHeroCelebrationBurst(): void {
    const W = Game.logicWidth;
    const H = Game.logicHeight;
    const cy = Math.round(H * 0.27);
    this._fireBurst(W * 0.26, cy + 40, 18);
    this._fireBurst(W * 0.74, cy + 40, 18);
  }

  private _fireBurst(cx: number, cy: number, count: number): void {
    for (let i = 0; i < count; i++) {
      const roll = Math.random();
      let node: PIXI.DisplayObject;
      let baseScale = 1;
      if (roll < 0.36 && this._textures.star) {
        const sp = new PIXI.Sprite(this._textures.star);
        sp.anchor.set(0.5);
        const sz = 22 + Math.random() * 22;
        sp.width = sz;
        sp.height = sz;
        node = sp;
        baseScale = sp.scale.x;
      } else if (roll < 0.62 && this._textures.fxRibbon) {
        const sp = new PIXI.Sprite(this._textures.fxRibbon);
        sp.anchor.set(0.5);
        const sz = 26 + Math.random() * 22;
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
        baseScale = 0.85 + Math.random() * 0.6;
        node.scale.set(baseScale);
      }
      node.x = cx;
      node.y = cy;
      this._fxLayer.addChild(node);
      const a = (Math.PI * 2 * i) / count + (Math.random() - 0.5) * 0.32;
      const spd = 250 + Math.random() * 380;
      this._particles.push({
        node,
        vx: Math.cos(a) * spd,
        vy: Math.sin(a) * spd - 170,
        gravity: 610,
        drag: 0.98,
        rotSpeed: (Math.random() - 0.5) * 10,
        flutterPhase: Math.random() * 6,
        flutterSpeed: 7 + Math.random() * 5,
        baseScale,
        life: 0,
        maxLife: 1.9 + Math.random() * 1.1,
      });
    }
  }

  private _spawnRainConfetti(): void {
    const W = Game.logicWidth;
    const g = new PIXI.Graphics();
    g.beginFill(CONFETTI_COLORS[Math.floor(Math.random() * CONFETTI_COLORS.length)], 0.95);
    g.drawRoundedRect(-6, -3.5, 12, 7, 2);
    g.endFill();
    g.x = 40 + Math.random() * (W - 80);
    g.y = -20;
    this._fxLayer.addChild(g);
    this._particles.push({
      node: g,
      vx: (Math.random() - 0.5) * 60,
      vy: 130 + Math.random() * 100,
      gravity: 85,
      drag: 0.995,
      rotSpeed: (Math.random() - 0.5) * 6,
      flutterPhase: Math.random() * 6,
      flutterSpeed: 6 + Math.random() * 4,
      baseScale: 0.85 + Math.random() * 0.45,
      life: 0,
      maxLife: 3.4,
    });
  }

  show(opts: LevelCompleteShowOptions): void {
    this._clearFx();
    this._lastOpts = opts;
    this._clock = 0;
    this._confettiRainTimer = 0;

    this._calloutText.text = `第 ${opts.levelId} 关 · ${opts.chapterName}`;
    this._metaText.text = `目标 ${opts.targetScore} 分 · 已达成`;
    this._scoreText.text = '0 分';
    this._renderDynamicCard(opts);
    this._rebuildButtons(opts.levelId);
    this._attachLoadedHeroArt();

    const H = Game.logicHeight;
    this._backdropLayer.alpha = 0;

    this._calloutWrap.scale.set(0.6);
    this._calloutWrap.alpha = 0;

    const shibaTargetY = Math.round(H * 0.258);
    this._shibaWrap.y = shibaTargetY + 76;
    this._shibaWrap.scale.set(0.35);
    this._shibaWrap.alpha = 0;

    this._bannerWrap.scale.set(0.35);
    this._bannerWrap.alpha = 0;

    const cardTargetY = Math.round(H * 0.598);
    this._cardWrap.y = cardTargetY + 72;
    this._cardWrap.scale.set(0.84);
    this._cardWrap.alpha = 0;

    this._btnLayer.scale.set(0.6);
    this._btnLayer.alpha = 0;

    this.visible = true;
    Platform.vibrateShort('heavy');

    TweenManager.to({ target: this._backdropLayer, props: { alpha: 1 }, duration: 0.22, ease: Ease.easeOutQuad });

    TweenManager.to({ target: this._calloutWrap, props: { alpha: 1 }, duration: 0.20, delay: 0.04 });
    TweenManager.to({ target: this._calloutWrap.scale, props: { x: 1, y: 1 }, duration: 0.34, delay: 0.04, ease: Ease.easeOutBack });

    TweenManager.to({ target: this._shibaWrap, props: { y: shibaTargetY, alpha: 1 }, duration: 0.38, delay: 0.05, ease: Ease.easeOutBack });
    TweenManager.to({ target: this._shibaWrap.scale, props: { x: 1, y: 1 }, duration: 0.42, delay: 0.05, ease: Ease.easeOutBack });

    TweenManager.to({ target: this._bannerWrap, props: { alpha: 1 }, duration: 0.20, delay: 0.12 });
    TweenManager.to({ target: this._bannerWrap.scale, props: { x: 1, y: 1 }, duration: 0.36, delay: 0.12, ease: Ease.easeOutBack });

    this._timers.push(setTimeout(() => {
      if (!this.visible || this.destroyed) return;
      this._fireHeroCelebrationBurst();
      AudioManager.play('eliminateBig', { volumeMul: 0.65 });
    }, 110));

    this._timers.push(setTimeout(() => {
      if (!this.visible || this.destroyed) return;
      this._fireBurst(Game.logicWidth / 2, Math.round(H * 0.26), 16);
    }, 420));

    TweenManager.to({ target: this._cardWrap, props: { y: cardTargetY, alpha: 1 }, duration: 0.34, delay: 0.22, ease: Ease.easeOutBack });
    TweenManager.to({ target: this._cardWrap.scale, props: { x: 1, y: 1 }, duration: 0.34, delay: 0.22, ease: Ease.easeOutBack });

    TweenManager.cancelTarget(this._scoreRollState);
    this._scoreRollState.val = 0;
    TweenManager.to({
      target: this._scoreRollState,
      props: { val: opts.score },
      duration: 0.60,
      delay: 0.28,
      ease: Ease.easeOutQuad,
      onUpdate: () => {
        if (!this._scoreText.destroyed) {
          this._scoreText.text = `${Math.round(this._scoreRollState.val)} 分`;
        }
      },
      onComplete: () => {
        if (!this._scoreText.destroyed) {
          this._scoreText.text = `${opts.score} 分`;
          this._scoreText.scale.set(1.18, 1.18);
          TweenManager.to({ target: this._scoreText.scale, props: { x: 1, y: 1 }, duration: 0.24, ease: Ease.easeOutBack });
        }
      },
    });

    TweenManager.to({ target: this._btnLayer, props: { alpha: 1 }, duration: 0.22, delay: 0.38 });
    TweenManager.to({ target: this._btnLayer.scale, props: { x: 1, y: 1 }, duration: 0.34, delay: 0.38, ease: Ease.easeOutBack });
  }

  update(dt: number): void {
    if (!this.visible || this.destroyed) return;
    this._clock += dt;

    if (this._shibaHalo && !this._shibaHalo.destroyed) {
      this._shibaHalo.alpha = 0.50 + Math.sin(this._clock * 2.8) * 0.14;
      const hs = 1 + Math.sin(this._clock * 2.8) * 0.05;
      this._shibaHalo.scale.set(hs);
    }

    if (this._shibaSprite && !this._shibaSprite.destroyed) {
      this._shibaSprite.y = Math.sin(this._clock * 4.0) * 7;
      this._shibaSprite.rotation = Math.sin(this._clock * 2.9) * 0.04;
    }

    if (this._chestSprite && !this._chestSprite.destroyed) {
      const wiggle = Math.sin(this._clock * 6.0) * 0.06;
      this._chestSprite.rotation = wiggle;
      const sc = 1 + Math.abs(Math.sin(this._clock * 3.0)) * 0.05;
      this._chestSprite.width = 96 * sc;
      this._chestSprite.height = 96 * sc;
    }

    if (this._primaryBtn && !this._primaryBtn.destroyed && this._clock > 0.75) {
      const pulse = 1 + Math.sin((this._clock - 0.75) * 3.8) * 0.026;
      this._primaryBtn.scale.set(pulse, pulse);
    }
    if (this._primarySheen && !this._primarySheen.destroyed) {
      const cycle = (this._clock % 2.4) / 2.4;
      this._primarySheen.x = cycle < 0.36 ? -290 + (cycle / 0.36) * 600 : -290;
    }

    // Gentle celebratory confetti drift
    this._confettiRainTimer += dt;
    if (this._confettiRainTimer >= 0.24 && this._particles.length < 44) {
      this._confettiRainTimer = 0;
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
    this._clearFx();
    this.visible = false;
  }
}
