import * as PIXI from 'pixi.js';
import { Game } from '@/core/Game';
import { SceneManager, type Scene } from '@/core/SceneManager';
import { Platform } from '@/core/PlatformService';
import { createBgSprite } from '@/utils/bgHelper';
import { loadImageTexture } from '@/utils/imageTexture';
import { GmOverlay } from '@/ui/GmOverlay';
import { SettingsOverlay } from '@/ui/SettingsOverlay';
import { AudioManager } from '@/core/AudioManager';
import { AUDIO_ASSETS, AUDIO_VOLUME } from '@/config/AudioConfig';
import { analytics } from '@/analytics';
import { DailyChallengeManager } from '@/managers/DailyChallengeManager';
import { SkinManager } from '@/managers/SkinManager';
import { LevelManager } from '@/managers/LevelManager';
import { getUiIconTexture } from '@/utils/iconLoader';
import { getOrbFrameTexture } from '@/utils/orbLoader';
import { createJellyButton, createSculptedWidget, createPillSliceBox, attachButtonGlossSheen } from '@/ui/NineSliceUi';
import { createCandyTextStyle, getHeavyFont } from '@/utils/fontLoader';
import { TweenManager, Ease } from '@/core/TweenManager';

const SKYLAND_BG_W = 750;
const SKYLAND_BG_H = 1560;
const PLAZA_CENTER_NORM = 0.595;
const PLAZA_BOTTOM_NORM = 0.710;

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

    AudioManager.playBGM(AUDIO_ASSETS.bgmClassic, AUDIO_VOLUME.bgmClassic);
    const W = Game.logicWidth;
    const H = Game.logicHeight;
    const theme = SkinManager.getSelectedTheme();
    const isToyshop = theme.topStageKind === 'toyshop_mascot';
    const isHarbor = theme.topStageKind === 'harbor_pier';

    // Exact uniform aspect-cover landmark projection for our 750x1560 Sky-Toyland world
    const bgScale = Math.max(W / SKYLAND_BG_W, H / SKYLAND_BG_H);
    const plazaCenterY = Math.round(H / 2 + (PLAZA_CENTER_NORM - 0.5) * SKYLAND_BG_H * bgScale);
    const plazaBottomY = Math.round(H / 2 + (PLAZA_BOTTOM_NORM - 0.5) * SKYLAND_BG_H * bgScale);

    // 1. Layer 1: Luminous Sunlit Sky-Toyland World Backdrop (ZERO distortion on 16:9 / 19.5:9 / 20:9!)
    const bg = createBgSprite(theme.homeBg, W, H, isToyshop ? 0x22A8FF : theme.palette.fallbackBg);
    this.container.addChild(bg);

    // 2. Layer 2: Multi-Layered Hero Stage Actors on the Sunlit Floating White-Marble Plaza
    if (isToyshop) {
      this._buildToyshopHeroStage(W, H, bgScale, plazaCenterY);
    } else if (theme.topStageKind === 'oak_chute') {
      this._buildOakHeroStage(W, H);
    } else {
      this._buildHarborHeroStage(W, H);
    }

    // 3. Layer 3: Foreground Parallax Depth-of-Field Soap Bubbles + Interactive Burst Sparkle FX
    if (isToyshop) {
      this._buildForegroundParallaxBubbles(W, H);
    }
    this._fxLayer = new PIXI.Container();
    this.container.addChild(this._fxLayer);

    // 4. Layer 4: Brand-New Candy-Crown 3D Title Logo "彩珠五连" floating in the bright sunlit sky
    const logoHolder = new PIXI.Container();
    logoHolder.x = W / 2;
    this._logoBaseY = Math.max(Game.safeTop + 144, H * 0.146);
    logoHolder.y = this._logoBaseY;
    this.container.addChild(logoHolder);
    this._logoSprite = logoHolder;

    loadImageTexture('images/logo_cz5.png').then((tex) => {
      if (!tex || logoHolder.destroyed) return;
      const sp = new PIXI.Sprite(tex);
      sp.anchor.set(0.5, 0.5);
      const targetW = Math.min(610, W * 0.82);
      sp.width = targetW;
      sp.height = targetW * (tex.height / Math.max(1, tex.width));
      logoHolder.addChildAt(sp, 0);
    });

    const glintSpecs = [
      { x: -246, y: -50, s: 13, phase: 0.3 },
      { x: 252, y: -42, s: 15, phase: 1.7 },
      { x: -164, y: 78, s: 11, phase: 3.1 },
      { x: 184, y: 74, s: 12, phase: 4.5 },
    ];
    for (const gs of glintSpecs) {
      const g = this._drawFourPointSparkle(gs.s, 0xFFFCE0);
      g.x = gs.x;
      g.y = gs.y;
      logoHolder.addChild(g);
      this._logoGlints.push({ node: g, phase: gs.phase });
    }

    // Clean Top-Left Glossy White 3D Settings Button aligned horizontally with WeChat top-right capsule
    const settingsBtn = this._createTopSettingsButton();
    settingsBtn.x = 58;
    settingsBtn.y = Math.max(Game.safeTop + 32, 58);
    this.container.addChild(settingsBtn);

    // 5. Layer 5: 2026 Top-Grossing Pyramid CTA Hierarchy & 4 Jewel-Gloss Candy Medallions
    const lowerTop = isToyshop ? plazaBottomY : Math.round(H * 0.690);
    const lowerH = Math.max(260, H - lowerTop);
    const ctaBaseY = isToyshop
      ? Math.round(lowerTop + lowerH * (H > 1450 ? 0.28 : 0.30))
      : (isHarbor ? H * 0.808 : H * 0.782);
    const rowGap = isToyshop
      ? Math.round(Math.min(156, Math.max(126, lowerH * 0.365)))
      : (isHarbor ? 136 : 152);

    // Strong pyramid hierarchy: HUGE radiant Emerald Play CTA dominates over sleek Sapphire secondary CTA!
    const mainW = Math.min(396, Math.round(W * 0.53));
    const mainH = isToyshop ? (H > 1450 ? 116 : 108) : (isHarbor ? 106 : 114);
    const subW = Math.min(324, Math.round(W * 0.432));
    const subH = isToyshop ? (H > 1450 ? 86 : 82) : (isHarbor ? 86 : 92);

    // Silky Gaussian-feathered radiant emerald-gold bloom behind hero Play CTA (ZERO hard halo edge!)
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
      gsp.width = mainW * 1.38;
      gsp.height = mainH * 1.95;
      gsp.alpha = 0.42;
      glowHolder.addChild(gsp);
      this._startBtnGlow = gsp;
    });

    const frontierLevel = LevelManager.maxUnlocked;
    const startBtn = createJellyButton({
      label: '开始闯关',
      subLabel: `第 ${frontierLevel} 关`,
      variant: 'green',
      width: mainW,
      height: mainH,
      fontSize: 38,
      onTap: () => {
        LevelManager.currentLevelId = LevelManager.maxUnlocked;
        this._trackModeEnter('level');
        SceneManager.switchTo('level');
      },
    });
    startBtn.x = W / 2;
    startBtn.y = ctaBaseY;
    this._startBtnSheen = attachButtonGlossSheen(startBtn, mainW, mainH);
    this.container.addChild(startBtn);
    this._startBtn = startBtn;

    const classicBtn = createJellyButton({
      label: '经典模式',
      variant: 'blue',
      width: subW,
      height: subH,
      fontSize: 33,
      onTap: () => {
        DailyChallengeManager.setActiveMode('classic');
        this._trackModeEnter('classic');
        SceneManager.switchTo('classic');
      },
    });
    classicBtn.x = W / 2;
    classicBtn.y = ctaBaseY + rowGap;
    this.container.addChild(classicBtn);

    // 4 Vibrant Distinct Jewel-Gloss Circular 3D Medallions (Gold / Violet / Cyan / Coral!)
    const leftX = Math.max(88, Math.round(W * 0.130));
    const rightX = Math.min(W - 88, Math.round(W * 0.870));
    const row1Y = ctaBaseY - (H > 1450 ? 6 : 12);
    const row2Y = ctaBaseY + rowGap - (H > 1450 ? 4 : 6);
    const medSize = H > 1450 ? 94 : 86;

    const rankWidget = createSculptedWidget({
      iconTexture: getUiIconTexture('trophy'),
      label: '排行',
      iconSize: medSize,
      medallionVariant: 'gold',
      onTap: () => {
        this._trackModeEnter('rank');
        SceneManager.switchTo('rank');
      },
    });
    rankWidget.x = leftX;
    rankWidget.y = row1Y;
    this.container.addChild(rankWidget);

    const skinWidget = createSculptedWidget({
      iconTexture: getUiIconTexture('skin'),
      label: '皮肤',
      iconSize: medSize,
      medallionVariant: 'violet',
      badgeText: SkinManager.hasLockedAdSkins() ? '换主题' : undefined,
      onTap: () => {
        SkinManager.returnScene = 'home';
        this._trackModeEnter('skin');
        SceneManager.switchTo('skin');
      },
    });
    skinWidget.x = leftX;
    skinWidget.y = row2Y;
    this.container.addChild(skinWidget);

    const isFreeDaily = DailyChallengeManager.isFreeAttemptAvailable;
    const dailyWidget = createSculptedWidget({
      iconTexture: getUiIconTexture('daily'),
      label: '每日',
      iconSize: medSize,
      medallionVariant: 'cyan',
      badgeText: isFreeDaily ? '免费' : undefined,
      onTap: () => {
        this._trackModeEnter('daily');
        void this._enterDailyChallenge();
      },
    });
    dailyWidget.x = rightX;
    dailyWidget.y = row1Y;
    this.container.addChild(dailyWidget);

    const clubWidget = createSculptedWidget({
      iconTexture: getUiIconTexture('gift'),
      label: '福利',
      iconSize: medSize,
      medallionVariant: 'coral',
      onTap: () => {
        this._trackModeEnter('game_club');
        this._handleRewardsTap();
      },
    });
    clubWidget.x = rightX;
    clubWidget.y = row2Y;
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

  private _createTopSettingsButton(): PIXI.Container {
    const btn = new PIXI.Container();
    btn.eventMode = 'static';
    btn.cursor = 'pointer';
    btn.hitArea = new PIXI.RoundedRectangle(-38, -38, 76, 76, 20);

    const shadow = new PIXI.Graphics();
    shadow.beginFill(0x0B3D78, 0.24);
    shadow.drawRoundedRect(-30, -24 + 8, 60, 56, 16);
    shadow.endFill();
    btn.addChild(shadow);

    const holder = new PIXI.Container();
    btn.addChild(holder);
    loadImageTexture('subpkg_assets/images/ui/btn_settings_white_3d.png').then((tex) => {
      if (!tex || holder.destroyed) return;
      const sp = new PIXI.Sprite(tex);
      sp.anchor.set(0.5, 0.5);
      sp.width = 68;
      sp.height = 68;
      holder.addChild(sp);
    });

    btn.on('pointerdown', () => {
      AudioManager.play('button');
      TweenManager.to({ target: btn.scale, props: { x: 0.88, y: 0.88 }, duration: 0.08, ease: Ease.easeOutQuad });
    });
    btn.on('pointerup', () => {
      TweenManager.to({ target: btn.scale, props: { x: 1, y: 1 }, duration: 0.16, ease: Ease.easeOutBack });
      this._trackModeEnter('settings');
      this._openSettingsOverlay();
    });
    btn.on('pointerupoutside', () => {
      TweenManager.to({ target: btn.scale, props: { x: 1, y: 1 }, duration: 0.14, ease: Ease.easeOutQuad });
    });
    return btn;
  }

  /**
   * 5-Layer Living Sky-Toyland Hero Stage (v1.4.0):
   *  - Grounded precisely inside the sunlit floating snow-white marble & mint-crystal circular plaza!
   *  - Left: Dynamic waving Red-Scarf Pixar 3D Shiba (breathing + tap-to-cheer elastic hop & stars!)
   *  - Right: Jewel-like Gold/Coral/Cyan Crystal Gacha Machine filled LIVE with 7 animated 3D Blindbox Toys
   *    enclosed behind a glossy blown-glass dome (bobbing + tap-to-tumble & sparkle burst!)
   */
  private _buildToyshopHeroStage(W: number, _H: number, bgScale: number, plazaCenterY: number): void {
    const stageScale = Math.min(1.06, Math.max(0.95, bgScale * 0.96));

    // Left-Center on Sunlit Marble Circle: Dynamic Red-Scarf Waving Pixar 3D Shiba
    const shibaX = Math.round(W * 0.308);
    const shibaRestY = plazaCenterY + Math.round(32 * stageScale);
    const shibaH = Math.round(356 * stageScale);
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
      sp.height = Math.round(54 * stageScale);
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

    // Right-Center on Sunlit Marble Circle: Jewel-Like Gold/Coral/Cyan Crystal Gacha + 7 Live 3D Toys!
    const gachaX = Math.round(W * 0.692);
    const gachaBaseY = plazaCenterY + Math.round(28 * stageScale);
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
      sp.height = Math.round(50 * stageScale);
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

    // Exact measured glass sphere cavity matching home_gacha_back.png (267x520, globe_cy=0.340)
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

    // 7 real High-DPI 3D pieces (reflecting player's equipped skin pack!) playfully packed inside the glass dome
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
    });
  }

  private _buildForegroundParallaxBubbles(W: number, H: number): void {
    const specs = [
      { x: W * 0.08, y: H * 0.42, size: 46, speedY: 22, ampX: 11, phase: 0.4 },
      { x: W * 0.92, y: H * 0.36, size: 52, speedY: 19, ampX: 12, phase: 1.8 },
      { x: W * 0.14, y: H * 0.72, size: 34, speedY: 26, ampX: 8, phase: 3.1 },
      { x: W * 0.88, y: H * 0.68, size: 38, speedY: 24, ampX: 10, phase: 4.4 },
      { x: W * 0.52, y: H * 0.30, size: 28, speedY: 18, ampX: 9, phase: 2.2 },
    ];
    for (const s of specs) {
      const holder = new PIXI.Container();
      holder.x = s.x;
      holder.y = s.y;
      holder.alpha = 0.76;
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

    // Gentle floating Crown Logo + twinkling glints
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

    // Alive Shiba breathing + interactive cheer hop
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

    // Alive Gacha Machine interactive jiggle + 7 bobbing & tumbling 3D Blindbox Toys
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

    // Foreground parallax soap bubbles drifting smoothly upward
    for (const b of this._bubbles) {
      b.y -= b.speedY * safeDt;
      if (b.y < -60) b.y = b.maxH + 60;
      b.node.y = b.y;
      b.node.x = b.baseX + Math.sin(this._animClock * 1.3 + b.phase) * b.ampX;
    }

    // Oak theme sample orbs
    for (const item of this._oakOrbs) {
      item.sprite.y = item.baseY + Math.sin(this._animClock * 2.4 + item.phase) * 3.2;
    }

    // Interactive burst sparkles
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

    // Hero CTA breathing pulse + radiant glow aura + sweeping diagonal specular sheen
    if (this._startBtn) {
      const pulse = 1 + Math.sin(this._animClock * 2.8) * 0.018;
      this._startBtn.scale.set(pulse, pulse);
      if (this._startBtnGlow && !this._startBtnGlow.destroyed) {
        this._startBtnGlow.alpha = 0.30 + Math.sin(this._animClock * 2.8) * 0.16;
      }
    }
    if (this._startBtnSheen && !this._startBtnSheen.destroyed) {
      const cycle = (this._animClock % 2.4) / 2.4;
      this._startBtnSheen.x = cycle < 0.36 ? -260 + (cycle / 0.36) * 540 : -260;
    }
  }

  onExit(): void {
    this._destroyGameClubButton();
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
    btn.x = 128;
    btn.y = Math.max(Game.safeTop + 32, 58);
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
}
