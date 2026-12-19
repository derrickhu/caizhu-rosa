import * as PIXI from 'pixi.js';
import { Game } from '@/core/Game';
import { SceneManager, type Scene } from '@/core/SceneManager';
import { Platform } from '@/core/PlatformService';
import { createBgSprite } from '@/utils/bgHelper';
import { loadImageTexture } from '@/utils/imageTexture';
import { GmOverlay } from '@/ui/GmOverlay';
import { SettingsOverlay } from '@/ui/SettingsOverlay';
import { ToyCollectionOverlay } from '@/ui/ToyCollectionOverlay';
import { DailyChallengeOverlay } from '@/ui/DailyChallengeOverlay';
import { AudioManager } from '@/core/AudioManager';
import { AUDIO_ASSETS, AUDIO_VOLUME } from '@/config/AudioConfig';
import { analytics } from '@/analytics';
import { EventBus } from '@/core/EventBus';
import { DailyChallengeManager } from '@/managers/DailyChallengeManager';
import { ToyCollectionManager } from '@/managers/ToyCollectionManager';
import { SkinManager } from '@/managers/SkinManager';
import { LevelManager } from '@/managers/LevelManager';
import { getOrbFrameTexture } from '@/utils/orbLoader';
import { addImageSprite } from '@/utils/imageTexture';
import { workshopButton, workshopShortcut, counterNav } from '@/ui/WorkshopControls';
import { createBoutiquePill, createPillSliceBox, attachButtonGlossSheen } from '@/ui/NineSliceUi';
import { BallSprite } from '@/gameobjects/BallSprite';
import { createCandyTextStyle, getHeavyFont } from '@/utils/fontLoader';
import { TweenManager, Ease } from '@/core/TweenManager';

// Measured exact landmarks on toyshop/home_bg.jpg (750x1560 tall-safe Bright Toy Boutique terrace!)
const BOUTIQUE_BG_W = 750;
const BOUTIQUE_BG_H = 1560;
const TERRACE_CENTER_NORM = 0.621;
const TERRACE_BOTTOM_NORM = 0.732;

interface GachaToyNode {
  sprite: PIXI.Sprite;
  baseX: number;
  baseY: number;
  baseRot: number;
  phase: number;
  jumpOffset: number;
  jumpVel: number;
}

interface FloatingBubble {
  node: PIXI.Container;
  baseX: number;
  y: number;
  speedY: number;
  ampX: number;
  phase: number;
  maxH: number;
}

interface BurstSparkle {
  node: PIXI.Graphics;
  vx: number;
  vy: number;
  life: number;
  maxLife: number;
}

export class HomeScene implements Scene {
  readonly name = 'home';
  readonly container = new PIXI.Container();

  private _gmOverlay: GmOverlay | null = null;
  private _settingsOverlay: SettingsOverlay | null = null;
  private _collectionOverlay: ToyCollectionOverlay | null = null;
  private _dailyOverlay: DailyChallengeOverlay | null = null;
  private _coinValText: PIXI.Text | null = null;
  private _gachaTagBgWrap: PIXI.Container | null = null;
  private _gachaTagTxt: PIXI.Text | null = null;
  private _gachaTagWrap: PIXI.Container | null = null;
  private _gameClubButton: any = null;
  private _clubRect = { x1: 0, y1: 0, x2: 0, y2: 0 };

  private _animClock = 0;
  private _logoSprite: PIXI.Container | null = null;
  private _logoBaseY = 0;
  private _logoGlints: { node: PIXI.Graphics; phase: number }[] = [];

  private _shibaWrap: PIXI.Container | null = null;
  private _shibaShadow: PIXI.Container | null = null;
  private _shibaBaseY = 0;
  private _shibaCheerTimer = 0;

  private _gachaWrap: PIXI.Container | null = null;
  private _gachaToys: GachaToyNode[] = [];
  private _gachaShakeTimer = 0;

  private _bubbles: FloatingBubble[] = [];
  private _oakOrbs: { sprite: PIXI.Sprite; baseY: number; phase: number }[] = [];
  private _fxLayer: PIXI.Container | null = null;
  private _sparkles: BurstSparkle[] = [];

  private _startBtn: PIXI.Container | null = null;
  private _startBtnGlow: PIXI.Sprite | null = null;
  private _startBtnSheen: PIXI.Graphics | null = null;

  onEnter(): void {
    this._destroyGameClubButton();
    this.container.removeChildren();
    this._animClock = 0;
    this.container.interactiveChildren = true;
    this._logoSprite = null;
    this._logoGlints = [];
    this._shibaWrap = null;
    this._shibaShadow = null;
    this._shibaCheerTimer = 0;
    this._gachaWrap = null;
    this._gachaToys = [];
    this._gachaShakeTimer = 0;
    this._bubbles = [];
    this._oakOrbs = [];
    this._sparkles = [];
    this._startBtn = null;
    this._startBtnGlow = null;
    this._startBtnSheen = null;
    this._coinValText = null;
    this._gachaTagBgWrap = null;
    this._gachaTagTxt = null;
    this._gachaTagWrap = null;
    this._collectionOverlay = null;
    this._dailyOverlay = null;

    AudioManager.playBGM(AUDIO_ASSETS.bgmClassic, AUDIO_VOLUME.bgmClassic);
    const W = Game.logicWidth;
    const H = Game.logicHeight;
    const theme = SkinManager.getSelectedTheme();
    const isToyshop = theme.topStageKind === 'toyshop_mascot';
    const isHarbor = theme.topStageKind === 'harbor_pier';

    const bgScale = Math.max(W / BOUTIQUE_BG_W, H / BOUTIQUE_BG_H);
    const terraceCenterY = Math.round(H / 2 + (TERRACE_CENTER_NORM - 0.5) * BOUTIQUE_BG_H * bgScale);
    const terraceBottomY = Math.round(H / 2 + (TERRACE_BOTTOM_NORM - 0.5) * BOUTIQUE_BG_H * bgScale);

    // 1. Bright Toy Boutique Coastal Terrace Backdrop (750x1560 uniform aspect-cover — ZERO distortion!)
    const bg = createBgSprite(theme.homeBg, W, H, isToyshop ? 0x24A9FF : theme.palette.fallbackBg);
    this.container.addChild(bg);

    // 2. Dual-Hero Sunlit Marble Terrace (Red-Scarf Waving Shiba + Crystal Gacha w/ 7 Live Toys!)
    if (isToyshop) {
      this._buildToyshopHeroStage(W, H, bgScale, terraceCenterY);
      this._buildForegroundParallaxBubbles(W, H);
    } else if (theme.topStageKind === 'oak_chute') {
      this._buildOakHeroStage(W, H);
    } else {
      this._buildHarborHeroStage(W, H);
    }

    this._fxLayer = new PIXI.Container();
    this.container.addChild(this._fxLayer);

    // 3. Candy-Crown 3D Logo "彩珠五连" + crisp subtle tagline "挪一颗，连五颗"
    const logoHolder = new PIXI.Container();
    logoHolder.x = W / 2;
    this._logoBaseY = Math.max(Game.safeTop + 138, H * 0.140);
    logoHolder.y = this._logoBaseY;
    this.container.addChild(logoHolder);
    this._logoSprite = logoHolder;

    const logoTargetW = Math.min(580, W * 0.78);
    loadImageTexture('images/logo_cz5.png').then((tex) => {
      if (!tex || logoHolder.destroyed) return;
      const sp = new PIXI.Sprite(tex);
      sp.anchor.set(0.5, 0.5);
      sp.width = logoTargetW;
      sp.height = logoTargetW * (tex.height / Math.max(1, tex.width));
      logoHolder.addChildAt(sp, 0);
    });

    const glintSpecs = [
      { x: -234, y: -46, s: 12, phase: 0.3 },
      { x: 240, y: -38, s: 14, phase: 1.7 },
      { x: -158, y: 74, s: 10, phase: 3.1 },
      { x: 176, y: 70, s: 11, phase: 4.5 },
    ];
    for (const gs of glintSpecs) {
      const g = this._drawFourPointSparkle(gs.s, 0xFFFCE0);
      g.x = gs.x;
      g.y = gs.y;
      logoHolder.addChild(g);
      this._logoGlints.push({ node: g, phase: gs.phase });
    }

    // Subtle gameplay clarity tagline cleanly beneath Crown Logo (matching approved Mockup 2!)
    const tagline = new PIXI.Text('挪一颗，连五颗', createCandyTextStyle({
      fontSize: 24,
      fill: '#FFFFFF',
      stroke: 0x13599E,
      strokeThickness: 4.5,
      shadowColor: 0x0A3566,
      shadowDistance: 2,
    }));
    tagline.name = 'first-move-hint';
    tagline.anchor.set(0.5);
    tagline.x = W / 2;
    tagline.y = this._logoBaseY + Math.round(logoTargetW * 0.215) + 14;
    this.container.addChild(tagline);

    // Unified Sky-Blue & Pearl-White & Champagne-Gold Circular Settings Button (top-left, clear of WeChat capsule!)
    const settingsBtn = counterNav('settings', () => {
      this._trackModeEnter('settings');
      this._openSettingsOverlay();
    });
    settingsBtn.scale.set(0.82);
    settingsBtn.position.set(58, Math.max(Game.safeTop + 32, 58));
    this.container.addChild(settingsBtn);

    // 3D Gacha Coin Pill directly beside Settings (100% clear of WeChat top-right capsule!)
    this._buildCoinPill(192, settingsBtn.y);

    EventBus.off('collection:changed', this._onCollectionUpdated);
    EventBus.on('collection:changed', this._onCollectionUpdated);

    // 4. Lower Coastal Aqua Vista — Pyramid CTA Hierarchy + 4 Jewel-Gloss Circular Medallions!
    const lowerTop = isToyshop ? terraceBottomY : Math.round(H * 0.695);
    const lowerH = Math.max(260, H - lowerTop);
    const ctaBaseY = isToyshop
      ? Math.round(lowerTop + lowerH * (H > 1450 ? 0.28 : 0.29))
      : (isHarbor ? H * 0.808 : H * 0.782);
    const rowGap = isToyshop
      ? Math.round(Math.min(154, Math.max(122, lowerH * 0.365)))
      : (isHarbor ? 136 : 150);

    const mainW = Math.min(392, Math.round(W * 0.522));
    const mainH = isToyshop ? (H > 1450 ? 114 : 106) : 108;
    const subW = Math.min(316, Math.round(W * 0.422));
    const subH = isToyshop ? (H > 1450 ? 84 : 80) : 84;

    // Silky Gaussian-feathered sunlit emerald-gold glow behind dominant Play CTA
    const glowHolder = new PIXI.Container();
    glowHolder.x = W / 2;
    glowHolder.y = ctaBaseY;
    this.container.addChild(glowHolder);
    loadImageTexture('subpkg_assets/images/vfx/vfx_soft_glow.png').then((tex) => {
      if (!tex || glowHolder.destroyed) return;
      const gsp = new PIXI.Sprite(tex);
      gsp.anchor.set(0.5, 0.5);
      gsp.blendMode = PIXI.BLEND_MODES.ADD;
      gsp.tint = 0x9DFFBA;
      gsp.width = mainW * 1.36;
      gsp.height = mainH * 1.92;
      gsp.alpha = 0.40;
      glowHolder.addChild(gsp);
      this._startBtnGlow = gsp;
    });

    const frontierLevel = LevelManager.maxUnlocked;
    const startBtn = workshopButton('level', mainW, mainH, () => {
      LevelManager.currentLevelId = LevelManager.maxUnlocked;
      this._trackModeEnter('level');
      SceneManager.switchTo('level');
    }, frontierLevel);
    startBtn.position.set(W / 2, ctaBaseY);
    this._startBtnSheen = attachButtonGlossSheen(startBtn, mainW, mainH);
    this.container.addChild(startBtn);
    this._startBtn = startBtn;

    // Live Win-Streak Boutique 9-Slice Pill perched right above "开始闯关" (Icon-First: Flame + N连胜 + real 3D boosters!)
    const curStreak = LevelManager.clearStreak;
    if (curStreak >= 1) {
      const boosters = LevelManager.getStreakBoosters(curStreak);
      const sPill = new PIXI.Container();
      sPill.position.set(W / 2, ctaBaseY - mainH / 2 - 26);

      const boosterCount = boosters.length;
      const spW = 132 + boosterCount * 34;
      const spH = 42;
      sPill.addChild(createBoutiquePill('flame', spW, spH));

      const fWrap = new PIXI.Container();
      fWrap.position.set(-spW / 2 + 24, -1);
      sPill.addChild(fWrap);
      addImageSprite(fWrap, 'subpkg_assets/images/ui/icon_streak_flame_3d.png', (sp) => {
        sp.anchor.set(0.5);
        sp.width = 30;
        sp.height = 30;
      });

      const sLabel = new PIXI.Text(`${curStreak}连胜`, createCandyTextStyle({
        fontSize: 19,
        fill: '#FFFFFF',
        stroke: 0x8F2804,
        strokeThickness: 3.5,
        shadowDistance: 1,
      }));
      sLabel.anchor.set(0, 0.5);
      sLabel.position.set(-spW / 2 + 44, -1);
      sPill.addChild(sLabel);

      const bStartX = -spW / 2 + 48 + sLabel.width + 20;
      boosters.forEach((piece, idx) => {
        const sp = new BallSprite(piece, 15, false, false);
        sp.position.set(bStartX + idx * 32, -1);
        sPill.addChild(sp);
      });
      this.container.addChild(sPill);
    }

    const classicBtn = workshopButton('classic', subW, subH, () => {
      DailyChallengeManager.setActiveMode('classic');
      this._trackModeEnter('classic');
      SceneManager.switchTo('classic');
    });
    classicBtn.position.set(W / 2, ctaBaseY + rowGap);
    this.container.addChild(classicBtn);

    // 4 Unified Jewel-Gloss Circular 3D Medallions flanking left & right (Gold / Violet / Cyan / Coral)
    const leftX = Math.max(88, Math.round(W * 0.128));
    const rightX = Math.min(W - 88, Math.round(W * 0.872));
    const row1Y = ctaBaseY - (H > 1450 ? 6 : 10);
    const row2Y = ctaBaseY + rowGap - (H > 1450 ? 2 : 4);
    const medScale = H > 1450 ? 1.0 : 0.92;

    const rankWidget = workshopShortcut('rank', '排行', () => {
      this._trackModeEnter('rank');
      SceneManager.switchTo('rank');
    });
    rankWidget.scale.set(medScale);
    rankWidget.position.set(leftX, row1Y);
    this.container.addChild(rankWidget);

    const skinWidget = workshopShortcut(
      'skin',
      '皮肤',
      () => {
        SkinManager.returnScene = 'home';
        this._trackModeEnter('skin');
        SceneManager.switchTo('skin');
      },
      false,
      SkinManager.hasLockedAdSkins() ? '换主题' : undefined,
    );
    skinWidget.scale.set(medScale);
    skinWidget.position.set(leftX, row2Y);
    this.container.addChild(skinWidget);

    const isFreeDaily = DailyChallengeManager.isFreeAttemptAvailable;
    const dailyWidget = workshopShortcut(
      'daily',
      '每日',
      () => {
        this._trackModeEnter('daily');
        this._openDailyOverlay();
      },
      isFreeDaily || DailyChallengeManager.hasClaimableStreakReward(),
    );
    dailyWidget.scale.set(medScale);
    dailyWidget.position.set(rightX, row1Y);
    this.container.addChild(dailyWidget);

    const clubWidget = workshopShortcut('club', '游戏圈', () => {
      this._trackModeEnter('game_club');
      this._handleRewardsTap();
    });
    clubWidget.scale.set(medScale);
    clubWidget.position.set(rightX, row2Y);
    this.container.addChild(clubWidget);

    this._clubRect = {
      x1: rightX - 58,
      y1: row2Y - 56,
      x2: rightX + 58,
      y2: row2Y + 70,
    };
    this._createGameClubButton(this._clubRect.x1, this._clubRect.y1, this._clubRect.x2, this._clubRect.y2);

    this._maybeAddGmEntry();
  }

  /**
   * Bright Toy Boutique Dual-Hero Sunlit Marble Terrace (1:1 Mockup 2!):
   *  - Left: Dynamic waving Red-Scarf Pixar 3D Shiba (breathing + tap-to-cheer elastic hop & stars!)
   *  - Right: Sleek Pearl-White / Crystal-Cyan / Coral / Champagne-Gold Retro Gacha Machine filled LIVE
   *    with 7 animated High-DPI 3D Blindbox Toys behind blown glass (bobbing + tap-to-tumble!)
   */
  private _buildToyshopHeroStage(W: number, _H: number, bgScale: number, terraceCenterY: number): void {
    const stageScale = Math.min(1.06, Math.max(0.95, bgScale * 0.96));

    // Left-Center on Sunlit White Marble Circle: Red-Scarf Waving Pixar 3D Shiba
    const shibaX = Math.round(W * 0.308);
    const shibaRestY = terraceCenterY + Math.round(30 * stageScale);
    const shibaH = Math.round(358 * stageScale);
    this._shibaBaseY = shibaRestY;

    const shibaShadow = new PIXI.Container();
    shibaShadow.x = shibaX - 4;
    shibaShadow.y = shibaRestY - 2;
    this.container.addChild(shibaShadow);
    this._shibaShadow = shibaShadow;
    loadImageTexture('images/contact_shadow_soft.png').then((tex) => {
      if (!tex || shibaShadow.destroyed) return;
      const sp = new PIXI.Sprite(tex);
      sp.anchor.set(0.5, 0.5);
      sp.width = Math.round(234 * stageScale);
      sp.height = Math.round(52 * stageScale);
      shibaShadow.addChild(sp);
    });

    const shibaWrap = new PIXI.Container();
    shibaWrap.x = shibaX;
    shibaWrap.y = shibaRestY;
    shibaWrap.eventMode = 'static';
    shibaWrap.cursor = 'pointer';
    shibaWrap.hitArea = new PIXI.Rectangle(-130 * stageScale, -shibaH, 260 * stageScale, shibaH);
    this.container.addChild(shibaWrap);
    this._shibaWrap = shibaWrap;

    loadImageTexture('images/home_shiba_hero_3d.png').then((tex) => {
      if (!tex || shibaWrap.destroyed) return;
      const sp = new PIXI.Sprite(tex);
      sp.anchor.set(0.5, 1.0);
      const s = shibaH / Math.max(1, tex.height);
      sp.scale.set(s, s);
      shibaWrap.addChild(sp);
    });

    shibaWrap.on('pointertap', () => {
      AudioManager.play('mascotCheer');
      this._shibaCheerTimer = 0.62;
      this._spawnSparkleBurst(shibaX, shibaRestY - shibaH * 0.68, 10, 0xFFE45E);
    });

    // Right-Center on Sunlit White Marble Circle: Boutique Crystal Gacha + 7 Live 3D Blindbox Toys!
    const gachaX = Math.round(W * 0.692);
    const gachaBaseY = terraceCenterY + Math.round(26 * stageScale);
    const gachaW = Math.round(208 * stageScale);
    const gachaH = Math.round(gachaW * (520 / 267));

    const gachaShadow = new PIXI.Container();
    gachaShadow.x = gachaX;
    gachaShadow.y = gachaBaseY - 1;
    this.container.addChild(gachaShadow);
    loadImageTexture('images/contact_shadow_soft.png').then((tex) => {
      if (!tex || gachaShadow.destroyed) return;
      const sp = new PIXI.Sprite(tex);
      sp.anchor.set(0.5, 0.5);
      sp.width = Math.round(gachaW * 1.16);
      sp.height = Math.round(48 * stageScale);
      gachaShadow.addChild(sp);
    });

    const gachaWrap = new PIXI.Container();
    gachaWrap.x = gachaX;
    gachaWrap.y = gachaBaseY;
    gachaWrap.eventMode = 'static';
    gachaWrap.cursor = 'pointer';
    gachaWrap.hitArea = new PIXI.Rectangle(-gachaW * 0.56, -gachaH, gachaW * 1.12, gachaH);
    this.container.addChild(gachaWrap);
    this._gachaWrap = gachaWrap;

    const backLayer = new PIXI.Container();
    const toysClipLayer = new PIXI.Container();
    const glassLayer = new PIXI.Container();
    gachaWrap.addChild(backLayer, toysClipLayer, glassLayer);

    const globeCx = 0;
    const globeCy = -gachaH * 0.660;
    const globeRx = gachaW * 0.458;
    const globeRy = gachaH * 0.208;

    const domeMask = new PIXI.Graphics();
    domeMask.beginFill(0xFFFFFF, 1);
    domeMask.drawEllipse(globeCx, globeCy, globeRx * 0.94, globeRy * 0.96);
    domeMask.endFill();
    gachaWrap.addChild(domeMask);
    toysClipLayer.mask = domeMask;

    const toyLayout: Array<{ colorIdx: number; nx: number; ny: number; sizeMul: number; rot: number; phase: number }> = [
      { colorIdx: 4, nx: -0.44, ny: -0.34, sizeMul: 0.35, rot: -0.15, phase: 0.4 },
      { colorIdx: 6, nx: +0.44, ny: -0.30, sizeMul: 0.35, rot: +0.16, phase: 1.5 },
      { colorIdx: 0, nx: -0.02, ny: -0.40, sizeMul: 0.36, rot: -0.05, phase: 2.6 },
      { colorIdx: 5, nx: -0.47, ny: +0.14, sizeMul: 0.37, rot: -0.12, phase: 3.4 },
      { colorIdx: 3, nx: +0.45, ny: +0.14, sizeMul: 0.37, rot: +0.12, phase: 4.3 },
      { colorIdx: 2, nx: -0.19, ny: +0.40, sizeMul: 0.38, rot: -0.07, phase: 5.2 },
      { colorIdx: 1, nx: +0.20, ny: +0.34, sizeMul: 0.40, rot: +0.08, phase: 0.9 },
    ];

    for (const item of toyLayout) {
      const tex = getOrbFrameTexture(item.colorIdx, 'front');
      if (!tex) continue;
      const sp = new PIXI.Sprite(tex);
      sp.anchor.set(0.5, 0.5);
      const targetSize = gachaW * item.sizeMul;
      const sc = targetSize / Math.max(1, Math.max(tex.width, tex.height));
      sp.scale.set(sc, sc);
      const bx = globeCx + item.nx * globeRx;
      const by = globeCy + item.ny * globeRy;
      sp.x = bx;
      sp.y = by;
      sp.rotation = item.rot;
      toysClipLayer.addChild(sp);
      this._gachaToys.push({
        sprite: sp,
        baseX: bx,
        baseY: by,
        baseRot: item.rot,
        phase: item.phase,
        jumpOffset: 0,
        jumpVel: 0,
      });
    }

    Promise.all([
      loadImageTexture('subpkg_assets/images/themes/toyshop/home_gacha_back.png'),
      loadImageTexture('subpkg_assets/images/themes/toyshop/home_gacha_glass.png'),
    ]).then(([backTex, glassTex]) => {
      if (gachaWrap.destroyed) return;
      if (backTex) {
        const bsp = new PIXI.Sprite(backTex);
        bsp.anchor.set(0.5, 1.0);
        bsp.width = gachaW;
        bsp.height = gachaH;
        backLayer.addChild(bsp);
      }
      if (glassTex) {
        const gsp = new PIXI.Sprite(glassTex);
        gsp.anchor.set(0.5, 0.5);
        gsp.x = globeCx;
        gsp.y = globeCy;
        gsp.width = gachaW * 0.97;
        gsp.height = gachaH * 0.432;
        glassLayer.addChild(gsp);
      }
    });

    gachaWrap.on('pointertap', () => {
      AudioManager.play('gachaRoll');
      this._gachaShakeTimer = 0.52;
      for (const toy of this._gachaToys) {
        toy.jumpVel = -(120 + Math.random() * 95);
      }
      this._spawnSparkleBurst(gachaX, gachaBaseY + globeCy, 9, 0x7DF9FF);
      this._trackModeEnter('collection');
      this._openCollectionOverlay();
    });

    // Sculpted 9-Slice Collection Plaque perched cleanly on the base of the Gacha Machine!
    const tagWrap = new PIXI.Container();
    tagWrap.position.set(gachaX, gachaBaseY + 14);
    tagWrap.eventMode = 'static';
    tagWrap.cursor = 'pointer';
    tagWrap.hitArea = new PIXI.RoundedRectangle(-92, -24, 184, 48, 24);
    const tagBgWrap = new PIXI.Container();
    tagWrap.addChild(tagBgWrap);
    const tagTxt = new PIXI.Text('', createCandyTextStyle({
      fontSize: 19,
      fill: '#FFFFFF',
      stroke: 0x0E5099,
      strokeThickness: 3.5,
      shadowDistance: 1,
    }));
    tagTxt.anchor.set(0.5);
    tagTxt.y = -1;
    tagWrap.addChild(tagTxt);
    tagWrap.on('pointertap', () => {
      AudioManager.play('button');
      this._openCollectionOverlay();
    });
    this.container.addChild(tagWrap);
    this._gachaTagWrap = tagWrap;
    this._gachaTagBgWrap = tagBgWrap;
    this._gachaTagTxt = tagTxt;
    this._refreshCollectionHud();
  }

  private _buildForegroundParallaxBubbles(W: number, H: number): void {
    const specs = [
      { x: W * 0.08, y: H * 0.42, size: 46, speedY: 22, ampX: 11, phase: 0.4 },
      { x: W * 0.92, y: H * 0.36, size: 52, speedY: 19, ampX: 12, phase: 1.8 },
      { x: W * 0.13, y: H * 0.68, size: 34, speedY: 26, ampX: 8, phase: 3.1 },
      { x: W * 0.89, y: H * 0.66, size: 38, speedY: 24, ampX: 10, phase: 4.4 },
      { x: W * 0.52, y: H * 0.30, size: 28, speedY: 18, ampX: 9, phase: 2.2 },
    ];
    for (const s of specs) {
      const holder = new PIXI.Container();
      holder.x = s.x;
      holder.y = s.y;
      holder.alpha = 0.72;
      this.container.addChild(holder);
      loadImageTexture('images/bubble_iridescent_3d.png').then((tex) => {
        if (!tex || holder.destroyed) return;
        const sp = new PIXI.Sprite(tex);
        sp.anchor.set(0.5, 0.5);
        sp.width = s.size;
        sp.height = s.size;
        holder.addChild(sp);
      });
      this._bubbles.push({
        node: holder,
        baseX: s.x,
        y: s.y,
        speedY: s.speedY,
        ampX: s.ampX,
        phase: s.phase,
        maxH: H,
      });
    }
  }

  private _buildOakHeroStage(W: number, H: number): void {
    const boardWrap = new PIXI.Container();
    boardWrap.x = W / 2;
    boardWrap.y = H * 0.465;
    this.container.addChild(boardWrap);

    const traySize = Math.min(448, W * 0.62);
    const pad = Math.round(traySize * 0.068);
    const inner = traySize - pad * 2;
    const gridN = 5;
    const cell = inner / gridN;
    const start = -inner / 2;

    const shadow = new PIXI.Graphics();
    shadow.beginFill(0x162E36, 0.28);
    shadow.drawRoundedRect(-traySize / 2 + 2, -traySize / 2 + 14, traySize, traySize, 32);
    shadow.endFill();
    shadow.beginFill(0xEFECE4, 1);
    shadow.drawRoundedRect(-inner / 2 - 4, -inner / 2 - 4, inner + 8, inner + 8, 14);
    shadow.endFill();
    boardWrap.addChild(shadow);

    Promise.all([
      loadImageTexture('subpkg_skins/images/themes/oak/board_frame.png'),
      loadImageTexture('subpkg_skins/images/themes/oak/cell_light.png'),
      loadImageTexture('subpkg_skins/images/themes/oak/cell_tint.png'),
    ]).then(([frameTex, lTex, tTex]) => {
      if (boardWrap.destroyed) return;
      const cellsLayer = new PIXI.Container();
      boardWrap.addChild(cellsLayer);
      for (let r = 0; r < gridN; r++) {
        for (let c = 0; c < gridN; c++) {
          const tex = (r + c) % 2 === 0 ? lTex : tTex;
          if (!tex) continue;
          const sp = new PIXI.Sprite(tex);
          sp.x = start + c * cell - 0.5;
          sp.y = start + r * cell - 0.5;
          sp.width = cell + 1;
          sp.height = cell + 1;
          cellsLayer.addChild(sp);
        }
      }

      if (frameTex) {
        const frameSp = new PIXI.Sprite(frameTex);
        frameSp.x = -traySize / 2;
        frameSp.y = -traySize / 2;
        frameSp.width = traySize;
        frameSp.height = traySize;
        boardWrap.addChild(frameSp);
      }

      const glow = new PIXI.Graphics();
      glow.lineStyle(12, 0xFFE680, 0.58);
      glow.moveTo(start + cell * 0.5, start + cell * 4.5);
      glow.lineTo(start + cell * 4.5, start + cell * 0.5);
      glow.lineStyle(5, 0xFFFFFF, 0.92);
      glow.moveTo(start + cell * 0.5, start + cell * 4.5);
      glow.lineTo(start + cell * 4.5, start + cell * 0.5);
      boardWrap.addChild(glow);

      const samplePieces: Array<[number, number, number]> = [
        [4, 0, 0], [3, 1, 0], [2, 2, 0], [1, 3, 0], [0, 4, 0],
        [0, 0, 1], [0, 2, 3], [1, 0, 2], [3, 3, 4], [4, 2, 6], [4, 4, 5],
      ];
      samplePieces.forEach(([r, c, colorIdx], idx) => {
        const tex = getOrbFrameTexture(colorIdx, 'front');
        if (!tex) return;
        const sp = new PIXI.Sprite(tex);
        sp.anchor.set(0.5, 0.5);
        sp.width = cell * 0.88;
        sp.height = cell * 0.88;
        sp.x = start + (c + 0.5) * cell;
        sp.y = start + (r + 0.5) * cell;
        boardWrap.addChild(sp);
        if (colorIdx === 0) {
          this._oakOrbs.push({ sprite: sp, baseY: sp.y, phase: idx * 0.6 });
        }
      });
    });
  }

  private _buildHarborHeroStage(W: number, H: number): void {
    const pillW = Math.min(436, W * 0.60);
    const pillH = 62;
    const pill = new PIXI.Container();
    pill.x = W / 2;
    pill.y = H * 0.702;
    this.container.addChild(pill);

    const bg = createPillSliceBox('subpkg_assets/images/ui/chapter_pill_cream.png', pillW, pillH, 0xFFF8E8);
    bg.x = -pillW / 2;
    bg.y = -pillH / 2;
    pill.addChild(bg);

    const lvl = LevelManager.maxUnlocked;
    const stars = LevelManager.getTotalStars();
    const row = new PIXI.Container();
    pill.addChild(row);

    const leftTxt = new PIXI.Text(`晴空海港 · 第 ${lvl} 关`, new PIXI.TextStyle({
      fontFamily: getHeavyFont(),
      fontSize: 25,
      fontWeight: 'bold',
      fill: 0x164E6B,
    }));
    leftTxt.anchor.set(0, 0.5);
    row.addChild(leftTxt);

    const rightTxt = new PIXI.Text(`${stars}`, new PIXI.TextStyle({
      fontFamily: getHeavyFont(),
      fontSize: 25,
      fontWeight: 'bold',
      fill: 0x164E6B,
    }));
    rightTxt.anchor.set(0, 0.5);

    const starHolder = new PIXI.Container();
    row.addChild(starHolder, rightTxt);
    const starSize = 28;
    const gap = 12;
    starHolder.x = leftTxt.width + gap + starSize / 2;
    rightTxt.x = leftTxt.width + gap + starSize + 6;
    const totalW = rightTxt.x + rightTxt.width;
    row.x = -totalW / 2;

    loadImageTexture('subpkg_assets/images/ui/star_3d_gold.png').then((tex) => {
      if (!tex || starHolder.destroyed) return;
      const sp = new PIXI.Sprite(tex);
      sp.anchor.set(0.5, 0.5);
      sp.width = starSize;
      sp.height = starSize;
      starHolder.addChild(sp);
    });
  }

  private _spawnSparkleBurst(cx: number, cy: number, count: number, color: number): void {
    if (!this._fxLayer || this._fxLayer.destroyed) return;
    for (let i = 0; i < count; i++) {
      const ang = (Math.PI * 2 * i) / count + (Math.random() - 0.5) * 0.45;
      const speed = 115 + Math.random() * 145;
      const g = this._drawFourPointSparkle(11 + Math.random() * 7, i % 2 === 0 ? color : 0xFFFFFF);
      g.x = cx + (Math.random() - 0.5) * 24;
      g.y = cy + (Math.random() - 0.5) * 24;
      this._fxLayer.addChild(g);
      this._sparkles.push({
        node: g,
        vx: Math.cos(ang) * speed,
        vy: Math.sin(ang) * speed - 65,
        life: 0,
        maxLife: 0.55 + Math.random() * 0.25,
      });
    }
  }

  private _drawFourPointSparkle(size: number, color: number): PIXI.Graphics {
    const g = new PIXI.Graphics();
    g.beginFill(color, 1);
    const inner = size * 0.25;
    g.drawPolygon([
      0, -size, inner, -inner,
      size, 0, inner, inner,
      0, size, -inner, inner,
      -size, 0, -inner, -inner,
    ]);
    g.endFill();
    return g;
  }

  update(dt: number): void {
    const safeDt = Math.min(0.05, Math.max(0, dt));
    this._animClock += safeDt;

    if (this._logoSprite) {
      this._logoSprite.y = this._logoBaseY + Math.sin(this._animClock * 2.0) * 5;
      const lb = 1 + Math.sin(this._animClock * 2.0) * 0.011;
      this._logoSprite.scale.set(lb, lb);
    }
    for (const gl of this._logoGlints) {
      const tw = 0.5 + 0.5 * Math.sin(this._animClock * 3.3 + gl.phase);
      gl.node.scale.set(0.55 + tw * 0.7);
      gl.node.alpha = 0.35 + tw * 0.65;
    }

    if (this._shibaWrap) {
      if (this._shibaCheerTimer > 0) {
        this._shibaCheerTimer = Math.max(0, this._shibaCheerTimer - safeDt);
        const t = 1 - this._shibaCheerTimer / 0.62;
        const hop = Math.sin(t * Math.PI) * 34;
        const sq = Math.sin(t * Math.PI * 2) * 0.085;
        this._shibaWrap.y = this._shibaBaseY - hop;
        this._shibaWrap.scale.set(1 - sq, 1 + sq);
        this._shibaWrap.rotation = Math.sin(t * Math.PI * 3) * 0.075;
        if (this._shibaShadow) {
          const shS = 1 - (hop / 34) * 0.26;
          this._shibaShadow.scale.set(shS, shS);
        }
      } else {
        const breathe = Math.sin(this._animClock * 2.6);
        this._shibaWrap.y = this._shibaBaseY;
        this._shibaWrap.scale.set(1 - breathe * 0.014, 1 + breathe * 0.023);
        this._shibaWrap.rotation = Math.sin(this._animClock * 1.7) * 0.025;
        if (this._shibaShadow) {
          this._shibaShadow.scale.set(1 - breathe * 0.02, 1);
        }
      }
    }

    if (this._gachaWrap) {
      if (this._gachaShakeTimer > 0) {
        this._gachaShakeTimer = Math.max(0, this._gachaShakeTimer - safeDt);
        const damp = this._gachaShakeTimer / 0.52;
        this._gachaWrap.rotation = Math.sin(this._animClock * 38) * 0.06 * damp;
        const sq = Math.sin(this._animClock * 28) * 0.055 * damp;
        this._gachaWrap.scale.set(1 + sq, 1 - sq);
      } else {
        this._gachaWrap.rotation = 0;
        this._gachaWrap.scale.set(1, 1);
      }
    }

    for (const toy of this._gachaToys) {
      if (toy.jumpOffset < 0 || toy.jumpVel !== 0) {
        toy.jumpOffset += toy.jumpVel * safeDt;
        toy.jumpVel += 640 * safeDt;
        if (toy.jumpOffset > 0) {
          toy.jumpOffset = 0;
          toy.jumpVel = Math.abs(toy.jumpVel) > 65 ? -toy.jumpVel * 0.36 : 0;
        }
      }
      const idleBob = Math.sin(this._animClock * 2.2 + toy.phase) * 3.0;
      const idleTilt = Math.sin(this._animClock * 1.8 + toy.phase * 1.3) * 0.06;
      toy.sprite.y = toy.baseY + idleBob + toy.jumpOffset;
      toy.sprite.rotation = toy.baseRot + idleTilt + (toy.jumpOffset < 0 ? Math.sin(this._animClock * 16 + toy.phase) * 0.25 : 0);
    }

    for (const b of this._bubbles) {
      b.y -= b.speedY * safeDt;
      if (b.y < -60) b.y = b.maxH + 60;
      b.node.y = b.y;
      b.node.x = b.baseX + Math.sin(this._animClock * 1.3 + b.phase) * b.ampX;
    }

    for (const item of this._oakOrbs) {
      item.sprite.y = item.baseY + Math.sin(this._animClock * 2.4 + item.phase) * 3.2;
    }

    for (let i = this._sparkles.length - 1; i >= 0; i--) {
      const sp = this._sparkles[i];
      sp.life += safeDt;
      if (sp.life >= sp.maxLife) {
        sp.node.destroy();
        this._sparkles.splice(i, 1);
        continue;
      }
      sp.vy += 260 * safeDt;
      sp.node.x += sp.vx * safeDt;
      sp.node.y += sp.vy * safeDt;
      sp.node.rotation += 4.5 * safeDt;
      const p = sp.life / sp.maxLife;
      sp.node.alpha = 1 - p;
      sp.node.scale.set(1 - p * 0.55);
    }

    if (this._startBtn) {
      const pulse = 1 + Math.sin(this._animClock * 2.8) * 0.017;
      this._startBtn.scale.set(pulse, pulse);
      if (this._startBtnGlow && !this._startBtnGlow.destroyed) {
        this._startBtnGlow.alpha = 0.28 + Math.sin(this._animClock * 2.8) * 0.14;
      }
    }
    if (this._startBtnSheen && !this._startBtnSheen.destroyed) {
      const cycle = (this._animClock % 2.4) / 2.4;
      this._startBtnSheen.x = cycle < 0.36 ? -260 + (cycle / 0.36) * 540 : -260;
    }
    if (this._gachaTagWrap && !this._gachaTagWrap.destroyed) {
      const active = ToyCollectionManager.hasActionableReward();
      const s = active ? 1 + Math.sin(this._animClock * 4.6) * 0.05 : 1;
      this._gachaTagWrap.scale.set(s, s);
    }
    this._collectionOverlay?.update(safeDt);
    this._dailyOverlay?.update(safeDt);
  }

  onExit(): void {
    EventBus.off('collection:changed', this._onCollectionUpdated);
    this._destroyGameClubButton();
  }

  private _onCollectionUpdated = () => {
    this._refreshCollectionHud();
  };

  private _buildCoinPill(x: number, y: number): void {
    const pill = new PIXI.Container();
    pill.position.set(x, y);
    pill.eventMode = 'static';
    pill.cursor = 'pointer';
    pill.hitArea = new PIXI.RoundedRectangle(-78, -28, 156, 56, 28);

    // 4x Supersampled 9-Slice Pearl-Porcelain & Champagne-Gold HUD Coin Pill (ZERO drawRoundedRect!)
    pill.addChild(createBoutiquePill('coin', 156, 48));

    const iconWrap = new PIXI.Container();
    iconWrap.position.set(-50, -1);
    pill.addChild(iconWrap);
    addImageSprite(iconWrap, 'subpkg_assets/images/ui/icon_gacha_coin_3d.png', (sp) => {
      sp.anchor.set(0.5);
      sp.width = 42;
      sp.height = 42;
    });

    const val = new PIXI.Text(String(ToyCollectionManager.coins), new PIXI.TextStyle({
      fontFamily: getHeavyFont(), fontSize: 24, fontWeight: 'bold', fill: 0x9E5706,
    }));
    val.anchor.set(0.5);
    val.position.set(4, -1);
    pill.addChild(val);
    this._coinValText = val;

    const plusWrap = createBoutiquePill('jade', 32, 32);
    plusWrap.position.set(55, -1);
    pill.addChild(plusWrap);
    const pt = new PIXI.Text('+', createCandyTextStyle({
      fontSize: 21, fill: '#FFFFFF', stroke: 0x0E6B20, strokeThickness: 3, shadowDistance: 1,
    }));
    pt.anchor.set(0.5);
    pt.position.set(55, -2);
    pill.addChild(pt);

    pill.on('pointerdown', () => pill.scale.set(0.94));
    pill.on('pointerup', () => pill.scale.set(1));
    pill.on('pointerupoutside', () => pill.scale.set(1));
    pill.on('pointertap', () => {
      AudioManager.play('button');
      this._openCollectionOverlay();
    });
    this.container.addChild(pill);
  }

  private _refreshCollectionHud(): void {
    if (this._coinValText && !this._coinValText.destroyed) {
      this._coinValText.text = String(ToyCollectionManager.coins);
    }
    if (this._gachaTagBgWrap && !this._gachaTagBgWrap.destroyed && this._gachaTagTxt && !this._gachaTagTxt.destroyed) {
      const actionable = ToyCollectionManager.hasActionableReward();
      const pw = actionable ? 156 : 168;
      this._gachaTagBgWrap.removeChildren().forEach((c) => c.destroy({ children: true }));
      this._gachaTagBgWrap.addChild(createBoutiquePill(actionable ? 'gold' : 'sky', pw, 44));
      this._gachaTagTxt.text = actionable
        ? '可抽盲盒'
        : `图鉴 ${ToyCollectionManager.ownedCount}/${ToyCollectionManager.totalCount}`;
      this._gachaTagTxt.style.stroke = actionable ? 0x8F4705 : 0x0E5099;
    }
  }

  private async _enterDailyChallenge(): Promise<void> {
    const allowed = await DailyChallengeManager.requestPlayEntry('home');
    if (!allowed) return;
    DailyChallengeManager.setActiveMode('daily');
    SceneManager.switchTo('classic');
  }

  private _trackModeEnter(mode: string): void {
    analytics.track('gameplay_mode_enter', { mode, source: 'home' });
  }

  private _handleRewardsTap(): void {
    if (this._gameClubButton) return;
    Platform.showToast(Platform.isWechat ? '当前微信版本暂不支持游戏圈' : '请在微信小游戏中打开游戏圈');
  }

  private _createGameClubButton(x1: number, y1: number, x2: number, y2: number): void {
    if (!Platform.supportsGameClubButton) return;
    const rect = this._logicRectToScreenStyle(x1, y1, x2, y2);
    this._gameClubButton = Platform.createGameClubButton({
      type: 'text',
      text: '',
      style: {
        ...rect,
        backgroundColor: '#00000000',
        borderColor: '#00000000',
        borderWidth: 0,
        borderRadius: Math.round(rect.height / 2),
        color: '#00000000',
        fontSize: 1,
        lineHeight: rect.height,
      },
    });
    try { this._gameClubButton?.show?.(); } catch {}
  }

  private _logicRectToScreenStyle(x1: number, y1: number, x2: number, y2: number): { left: number; top: number; width: number; height: number } {
    const ratio = Game.screenWidth / Game.logicWidth;
    return {
      left: Math.round(x1 * ratio),
      top: Math.round(y1 * ratio),
      width: Math.round((x2 - x1) * ratio),
      height: Math.round((y2 - y1) * ratio),
    };
  }

  private _destroyGameClubButton(): void {
    try { this._gameClubButton?.destroy?.(); } catch {}
    this._gameClubButton = null;
  }

  private _maybeAddGmEntry(): void {
    if (!Platform.isSimulator) return;

    const btn = new PIXI.Container();
    btn.x = 58;
    btn.y = Math.max(Game.safeTop + 32, 58) + 74;
    btn.eventMode = 'static';
    btn.cursor = 'pointer';
    this.container.addChild(btn);

    const bg = new PIXI.Graphics();
    bg.beginFill(0xE85342, 0.92);
    bg.lineStyle(3, 0xFFF7E4, 0.96);
    bg.drawCircle(0, 0, 24);
    bg.endFill();
    btn.addChild(bg);

    const label = new PIXI.Text('GM', createCandyTextStyle({
      fontSize: 17,
      stroke: 0x7A1A14,
      strokeThickness: 3.5,
      shadowDistance: 1,
    }));
    label.anchor.set(0.5, 0.5);
    btn.addChild(label);

    btn.on('pointerdown', () => {
      AudioManager.play('button');
      TweenManager.to({ target: btn.scale, props: { x: 0.9, y: 0.9 }, duration: 0.06, ease: Ease.easeOutQuad });
      this._openGmOverlay();
    });
    btn.on('pointerup', () => btn.scale.set(1));
    btn.on('pointerupoutside', () => btn.scale.set(1));
  }

  private _openGmOverlay(): void {
    if (!this._gmOverlay) {
      this._gmOverlay = new GmOverlay();
      this.container.addChild(this._gmOverlay);
    } else {
      this.container.addChild(this._gmOverlay);
    }
    this._gmOverlay.show();
  }

  private _openSettingsOverlay(): void {
    this._destroyGameClubButton();
    if (!this._settingsOverlay) {
      this._settingsOverlay = new SettingsOverlay(() => {
        this._createGameClubButton(this._clubRect.x1, this._clubRect.y1, this._clubRect.x2, this._clubRect.y2);
      });
      this.container.addChild(this._settingsOverlay);
    } else {
      this.container.addChild(this._settingsOverlay);
    }
    this._settingsOverlay.show();
  }

  private _openCollectionOverlay(): void {
    this._destroyGameClubButton();
    if (!this._collectionOverlay) {
      this._collectionOverlay = new ToyCollectionOverlay(() => {
        this._refreshCollectionHud();
        this._createGameClubButton(this._clubRect.x1, this._clubRect.y1, this._clubRect.x2, this._clubRect.y2);
      });
      this.container.addChild(this._collectionOverlay);
    } else {
      this.container.addChild(this._collectionOverlay);
    }
    this._collectionOverlay.show();
  }

  private _openDailyOverlay(): void {
    this._destroyGameClubButton();
    if (!this._dailyOverlay) {
      this._dailyOverlay = new DailyChallengeOverlay();
      this.container.addChild(this._dailyOverlay);
    } else {
      this.container.addChild(this._dailyOverlay);
    }
    this._dailyOverlay.show(() => {
      DailyChallengeManager.setActiveMode('daily');
      SceneManager.switchTo('classic');
    });
  }
}
