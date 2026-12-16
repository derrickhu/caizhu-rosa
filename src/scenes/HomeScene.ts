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

interface GachaToyNode {
  sprite: PIXI.Sprite;
  baseX: number;
  baseY: number;
  baseRot: number;
  phase: number;
  jumpOffset: number;
  jumpVel: number;
}

interface FloatingMote {
  node: PIXI.Graphics;
  baseX: number;
  baseY: number;
  ampY: number;
  phase: number;
  speed: number;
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

  private _motes: FloatingMote[] = [];
  private _oakOrbs: { sprite: PIXI.Sprite; baseY: number; phase: number }[] = [];
  private _fxLayer: PIXI.Container | null = null;
  private _sparkles: BurstSparkle[] = [];

  private _startBtn: PIXI.Container | null = null;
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
    this._motes = [];
    this._oakOrbs = [];
    this._sparkles = [];
    this._startBtn = null;
    this._startBtnSheen = null;

    AudioManager.playBGM(AUDIO_ASSETS.bgmClassic, AUDIO_VOLUME.bgmClassic);
    const W = Game.logicWidth;
    const H = Game.logicHeight;
    const theme = SkinManager.getSelectedTheme();

    // 1. Full-bleed Theme Backdrop using uniform aspect-cover (ZERO distortion on tall 19.5:9 phones!)
    const bg = createBgSprite(theme.homeBg, W, H, theme.palette.fallbackBg);
    this.container.addChild(bg);

    // 2. Theme-Specific Multi-Layered Hero Stage
    if (theme.topStageKind === 'toyshop_mascot') {
      this._buildToyshopHeroStage(W, H);
    } else if (theme.topStageKind === 'oak_chute') {
      this._buildOakHeroStage(W, H);
    } else {
      this._buildHarborHeroStage(W, H);
    }

    // Sparkle FX layer above diorama props
    this._fxLayer = new PIXI.Container();
    this.container.addChild(this._fxLayer);

    // 3. Exact 1:1 Pixar 3D Glossy Enamel Title Logo "彩珠五连" (instant from main-pkg cache!)
    const logoHolder = new PIXI.Container();
    logoHolder.x = W / 2;
    this._logoBaseY = Math.max(Game.safeTop + 150, H * 0.162);
    logoHolder.y = this._logoBaseY;
    this.container.addChild(logoHolder);
    this._logoSprite = logoHolder;

    loadImageTexture('images/logo_cz5.png').then((tex) => {
      if (!tex || logoHolder.destroyed) return;
      const sp = new PIXI.Sprite(tex);
      sp.anchor.set(0.5, 0.5);
      const targetW = Math.min(596, W * 0.80);
      sp.width = targetW;
      sp.height = targetW * (tex.height / Math.max(1, tex.width));
      logoHolder.addChildAt(sp, 0);
    });

    // Subtle twinkling golden star glints around the 3D Logo
    const glintSpecs = [
      { x: -242, y: -56, s: 12, phase: 0.3 },
      { x: 248, y: -44, s: 14, phase: 1.7 },
      { x: -162, y: 68, s: 10, phase: 3.1 },
      { x: 186, y: 64, s: 11, phase: 4.5 },
    ];
    for (const gs of glintSpecs) {
      const g = this._drawFourPointSparkle(gs.s, 0xFFF9D0);
      g.x = gs.x;
      g.y = gs.y;
      logoHolder.addChild(g);
      this._logoGlints.push({ node: g, phase: gs.phase });
    }

    // Modern Snow-White 3D Ceramic Settings Button cleanly aligned horizontally with WeChat top-right capsule
    const settingsBtn = this._createTopSettingsButton();
    settingsBtn.x = 58;
    settingsBtn.y = Math.max(Game.safeTop + 32, 58);
    this.container.addChild(settingsBtn);

    // 4. Lower Interactive CTA Zone — harmoniously centered inside the coastal-turquoise counter front!
    const isHarbor = theme.topStageKind === 'harbor_pier';
    const isToyshop = theme.topStageKind === 'toyshop_mascot';
    const apronTop = Math.round(H * 0.690);
    const apronH = H - apronTop;
    const ctaBaseY = isToyshop
      ? Math.round(apronTop + apronH * 0.295)
      : (isHarbor ? H * 0.808 : H * 0.782);
    const rowGap = isToyshop
      ? Math.round(Math.min(166, Math.max(146, apronH * 0.355)))
      : (isHarbor ? 136 : 152);
    const mainW = Math.min(376, Math.round(W * 0.50));
    const subW = Math.min(370, Math.round(W * 0.494));

    // Hero Emerald-Green 3D Push Button ("开始闯关" · "第 N 关")
    const frontierLevel = LevelManager.maxUnlocked;
    const startBtn = createJellyButton({
      label: '开始闯关',
      subLabel: `第 ${frontierLevel} 关`,
      variant: 'green',
      width: mainW,
      height: isHarbor ? 106 : 114,
      fontSize: 38,
      onTap: () => {
        LevelManager.currentLevelId = LevelManager.maxUnlocked;
        this._trackModeEnter('level');
        SceneManager.switchTo('level');
      },
    });
    startBtn.x = W / 2;
    startBtn.y = ctaBaseY;
    this._startBtnSheen = attachButtonGlossSheen(startBtn, mainW, isHarbor ? 106 : 114);
    this.container.addChild(startBtn);
    this._startBtn = startBtn;

    // Secondary Sapphire-Blue 3D Button ("经典模式")
    const classicBtn = createJellyButton({
      label: '经典模式',
      variant: 'blue',
      width: subW,
      height: isHarbor ? 88 : 94,
      fontSize: 36,
      onTap: () => {
        DailyChallengeManager.setActiveMode('classic');
        this._trackModeEnter('classic');
        SceneManager.switchTo('classic');
      },
    });
    classicBtn.x = W / 2;
    classicBtn.y = ctaBaseY + rowGap;
    this.container.addChild(classicBtn);

    // 5. Flanking 4 Snow-White 3D Ceramic Dock Tiles (排行/皮肤 on left, 每日/福利 on right)
    const leftX = Math.max(88, Math.round(W * 0.132));
    const rightX = Math.min(W - 88, Math.round(W * 0.868));
    const row1Y = ctaBaseY - 4;
    const row2Y = ctaBaseY + rowGap - 4;
    const tileSize = isHarbor ? 88 : 94;

    const rankWidget = createSculptedWidget({
      iconTexture: getUiIconTexture('trophy'),
      label: '排行',
      iconSize: tileSize,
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
      iconSize: tileSize,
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
      iconSize: tileSize,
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
      iconSize: tileSize,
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
    shadow.beginFill(0x0B2E38, 0.24);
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
   * True 4-Layer Living 3D Toyshop Diorama (v1.3.0):
   *  - Volumetric sunlit window beams & drifting golden dust motes
   *  - Standalone Pixar 3D Waving Shiba grounded on oak counter (breathing + tap-to-cheer!)
   *  - Standalone 3D Gacha Machine populated live with 7 animated High-DPI 3D Blindbox Toys
   *    enclosed behind a glossy blown-glass specular dome (bobbing + tap-to-tumble!)
   */
  private _buildToyshopHeroStage(W: number, H: number): void {
    const stageScale = Math.min(1.15, Math.max(1.0, (H / 1334) * 0.96));
    const counterRestY = Math.round(H * 0.654);

    // Layer A: Standalone Pixar 3D Waving Shiba on Left of Oak Counter w/ soft Gaussian contact shadow
    const shibaX = Math.round(W * 0.278);
    const shibaH = Math.round(392 * stageScale);
    this._shibaBaseY = counterRestY;

    const shibaShadow = new PIXI.Container();
    shibaShadow.x = shibaX - 8;
    shibaShadow.y = counterRestY - 2;
    this.container.addChild(shibaShadow);
    this._shibaShadow = shibaShadow;
    loadImageTexture('images/contact_shadow_soft.png').then((tex) => {
      if (!tex || shibaShadow.destroyed) return;
      const sp = new PIXI.Sprite(tex);
      sp.anchor.set(0.5, 0.5);
      sp.width = Math.round(268 * stageScale);
      sp.height = Math.round(60 * stageScale);
      shibaShadow.addChild(sp);
    });

    const shibaWrap = new PIXI.Container();
    shibaWrap.x = shibaX;
    shibaWrap.y = counterRestY;
    shibaWrap.eventMode = 'static';
    shibaWrap.cursor = 'pointer';
    shibaWrap.hitArea = new PIXI.Rectangle(-140 * stageScale, -shibaH, 280 * stageScale, shibaH);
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
      this._spawnSparkleBurst(shibaX + 26, counterRestY - shibaH * 0.68, 9, 0xFFE066);
    });

    // Layer C: Standalone 3D Gacha Machine + 7 Live 3D Blindbox Toys + Crystal Glass Dome on Right of Counter!
    const gachaX = Math.round(W * 0.728);
    const gachaBaseY = Math.round(H * 0.658);
    const gachaW = Math.round(234 * stageScale);
    const gachaH = Math.round(gachaW * (520 / 281));

    const gachaShadow = new PIXI.Container();
    gachaShadow.x = gachaX;
    gachaShadow.y = gachaBaseY - 1;
    this.container.addChild(gachaShadow);
    loadImageTexture('images/contact_shadow_soft.png').then((tex) => {
      if (!tex || gachaShadow.destroyed) return;
      const sp = new PIXI.Sprite(tex);
      sp.anchor.set(0.5, 0.5);
      sp.width = Math.round(gachaW * 1.16);
      sp.height = Math.round(54 * stageScale);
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

    // Exact measured glass dome center & radii matching home_gacha_back.png (281x520, globe_cy=0.342)
    const globeCx = 0;
    const globeCy = -gachaH * 0.662;
    const globeRx = gachaW * 0.455;
    const globeRy = gachaH * 0.208;

    // Smooth elliptical interior glass mask so bouncing 3D toys stay cleanly enclosed inside the sphere!
    const domeMask = new PIXI.Graphics();
    domeMask.beginFill(0xFFFFFF, 1);
    domeMask.drawEllipse(globeCx, globeCy, globeRx * 0.94, globeRy * 0.96);
    domeMask.endFill();
    gachaWrap.addChild(domeMask);
    toysClipLayer.mask = domeMask;

    // Populate 7 real High-DPI 3D pieces (reflecting player's equipped piece pack!) in a balanced 3D pile
    const toyLayout: Array<{ colorIdx: number; nx: number; ny: number; sizeMul: number; rot: number; phase: number }> = [
      // Back depth tier (all faces clearly peeking out!)
      { colorIdx: 4, nx: -0.44, ny: -0.34, sizeMul: 0.35, rot: -0.15, phase: 0.4 },
      { colorIdx: 6, nx: +0.44, ny: -0.30, sizeMul: 0.35, rot: +0.16, phase: 1.5 },
      { colorIdx: 0, nx: -0.02, ny: -0.40, sizeMul: 0.36, rot: -0.05, phase: 2.6 },
      // Mid tier
      { colorIdx: 5, nx: -0.47, ny: +0.14, sizeMul: 0.37, rot: -0.12, phase: 3.4 },
      { colorIdx: 3, nx: +0.45, ny: +0.14, sizeMul: 0.37, rot: +0.12, phase: 4.3 },
      // Front hero tier pressed against front glass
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
        gsp.height = gachaH * 0.434;
        glassLayer.addChild(gsp);
      }
    });

    gachaWrap.on('pointertap', () => {
      AudioManager.play('gachaRoll');
      this._gachaShakeTimer = 0.52;
      for (const toy of this._gachaToys) {
        toy.jumpVel = -(120 + Math.random() * 95);
      }
      this._spawnSparkleBurst(gachaX, gachaBaseY + globeCy, 8, 0xA5F3FC);
    });

    // Layer D: Floating warm sunlit golden dust motes across the sunlit room
    const moteSpecs = [
      { x: W * 0.14, y: H * 0.31, r: 4.6, phase: 0.2, speed: 1.5 },
      { x: W * 0.46, y: H * 0.34, r: 3.6, phase: 1.4, speed: 1.9 },
      { x: W * 0.60, y: H * 0.28, r: 4.8, phase: 2.3, speed: 1.4 },
      { x: W * 0.86, y: H * 0.36, r: 3.8, phase: 3.7, speed: 2.0 },
      { x: W * 0.50, y: H * 0.46, r: 3.2, phase: 4.8, speed: 1.7 },
    ];
    for (const m of moteSpecs) {
      const g = new PIXI.Graphics();
      g.beginFill(0xFFF6C2, 0.54);
      g.drawCircle(0, 0, m.r * 1.5);
      g.endFill();
      g.beginFill(0xFFFFFF, 0.92);
      g.drawCircle(0, 0, m.r * 0.6);
      g.endFill();
      g.x = m.x;
      g.y = m.y;
      this.container.addChild(g);
      this._motes.push({
        node: g,
        baseX: m.x,
        baseY: m.y,
        ampY: 8 + m.r * 1.2,
        phase: m.phase,
        speed: m.speed,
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
      const speed = 110 + Math.random() * 140;
      const g = this._drawFourPointSparkle(10 + Math.random() * 7, i % 2 === 0 ? color : 0xFFFFFF);
      g.x = cx + (Math.random() - 0.5) * 24;
      g.y = cy + (Math.random() - 0.5) * 24;
      this._fxLayer.addChild(g);
      this._sparkles.push({
        node: g,
        vx: Math.cos(ang) * speed,
        vy: Math.sin(ang) * speed - 60,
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

    // Gentle floating 3D Logo + twinkling glints
    if (this._logoSprite) {
      this._logoSprite.y = this._logoBaseY + Math.sin(this._animClock * 1.9) * 5;
    }
    for (const gl of this._logoGlints) {
      const tw = 0.5 + 0.5 * Math.sin(this._animClock * 3.3 + gl.phase);
      gl.node.scale.set(0.6 + tw * 0.65);
      gl.node.alpha = 0.35 + tw * 0.65;
    }

    // Alive Shiba breathing + interactive cheer hop
    if (this._shibaWrap) {
      if (this._shibaCheerTimer > 0) {
        this._shibaCheerTimer = Math.max(0, this._shibaCheerTimer - safeDt);
        const t = 1 - this._shibaCheerTimer / 0.62;
        const hop = Math.sin(t * Math.PI) * 32;
        const sq = Math.sin(t * Math.PI * 2) * 0.08;
        this._shibaWrap.y = this._shibaBaseY - hop;
        this._shibaWrap.scale.set(1 - sq, 1 + sq);
        this._shibaWrap.rotation = Math.sin(t * Math.PI * 3) * 0.075;
        if (this._shibaShadow) {
          const shS = 1 - (hop / 32) * 0.24;
          this._shibaShadow.scale.set(shS, shS);
        }
      } else {
        const breathe = Math.sin(this._animClock * 2.6);
        this._shibaWrap.y = this._shibaBaseY;
        this._shibaWrap.scale.set(1 - breathe * 0.013, 1 + breathe * 0.022);
        this._shibaWrap.rotation = Math.sin(this._animClock * 1.7) * 0.024;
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

    // Drifting sunlit motes
    for (const m of this._motes) {
      m.node.y = m.baseY + Math.sin(this._animClock * m.speed + m.phase) * m.ampY;
      m.node.alpha = 0.55 + Math.sin(this._animClock * 2.3 + m.phase) * 0.35;
    }

    // Oak theme sample orbs
    for (const item of this._oakOrbs) {
      item.sprite.y = item.baseY + Math.sin(this._animClock * 2.4 + item.phase) * 3.2;
    }

    // Update interactive burst sparkles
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

    // Hero CTA gentle pulse + sweeping specular gloss sheen
    if (this._startBtn) {
      const pulse = 1 + Math.sin(this._animClock * 2.8) * 0.015;
      this._startBtn.scale.set(pulse, pulse);
    }
    if (this._startBtnSheen && !this._startBtnSheen.destroyed) {
      const cycle = (this._animClock % 2.6) / 2.6;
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
