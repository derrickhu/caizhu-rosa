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
  private _mascotSprite: PIXI.Sprite | null = null;
  private _mascotBaseY = 0;
  private _domeOrbs: { sprite: PIXI.Sprite; baseY: number; phase: number }[] = [];
  private _startBtn: PIXI.Container | null = null;
  private _startBtnSheen: PIXI.Graphics | null = null;

  onEnter(): void {
    this._destroyGameClubButton();
    this.container.removeChildren();
    this._animClock = 0;
    this._logoSprite = null;
    this._mascotSprite = null;
    this._domeOrbs = [];
    this._startBtn = null;
    this._startBtnSheen = null;

    AudioManager.playBGM(AUDIO_ASSETS.bgmClassic, AUDIO_VOLUME.bgmClassic);
    const W = Game.logicWidth;
    const H = Game.logicHeight;
    const theme = SkinManager.getSelectedTheme();

    // 1. Full-bleed Theme Backdrop (Toyshop Counter / Sunlit Oak Table / Coastal Harbor Diorama)
    const bg = createBgSprite(theme.homeBg, W, H, theme.palette.fallbackBg);
    this.container.addChild(bg);

    // 2. Theme-Specific Hero Stage (upper-mid centerpiece)
    if (theme.topStageKind === 'toyshop_mascot') {
      this._buildToyshopHeroStage(W, H);
    } else if (theme.topStageKind === 'oak_chute') {
      this._buildOakHeroStage(W, H);
    } else {
      this._buildHarborHeroStage(W, H);
    }

    // 3. Exact 1:1 Pixar 3D Glossy Enamel Title Logo "彩珠五连"
    const logoHolder = new PIXI.Container();
    logoHolder.x = W / 2;
    this._logoBaseY = Math.max(Game.safeTop + 104, H * 0.160);
    logoHolder.y = this._logoBaseY;
    this.container.addChild(logoHolder);
    this._logoSprite = logoHolder;

    loadImageTexture('subpkg_assets/images/ui/logo_cz5.png').then((tex) => {
      if (!tex || logoHolder.destroyed) return;
      const sp = new PIXI.Sprite(tex);
      sp.anchor.set(0.5, 0.5);
      const targetW = Math.min(640, W * 0.86);
      sp.width = targetW;
      sp.height = targetW * (tex.height / Math.max(1, tex.width));
      logoHolder.addChild(sp);
    });

    // Subtle top-left Settings gear button (clean of top-right WeChat capsule, keeping lower apron 1:1 with prototype!)
    const settingsBtn = this._createTopSettingsButton();
    settingsBtn.x = 54;
    settingsBtn.y = Math.max(Game.safeTop + 26, 54);
    this.container.addChild(settingsBtn);

    // 4. Lower Interactive CTA Zone — 1:1 Prototype Layout on the Oak Apron / Azure Pier
    const isHarbor = theme.topStageKind === 'harbor_pier';
    const ctaBaseY = isHarbor ? H * 0.808 : H * 0.782;
    const rowGap = isHarbor ? 136 : 152;
    const mainW = Math.min(378, Math.round(W * 0.51));
    const subW = Math.min(372, Math.round(W * 0.50));

    // Hero Emerald-Green 3D Push Button ("开始闯关" · "第 N 关" -> straight into linear frontier level!)
    const frontierLevel = LevelManager.maxUnlocked;
    const startBtn = createJellyButton({
      label: '开始闯关',
      subLabel: `第 ${frontierLevel} 关`,
      variant: 'green',
      width: mainW,
      height: isHarbor ? 108 : 118,
      fontSize: 38,
      onTap: () => {
        LevelManager.currentLevelId = LevelManager.maxUnlocked;
        this._trackModeEnter('level');
        SceneManager.switchTo('level');
      },
    });
    startBtn.x = W / 2;
    startBtn.y = ctaBaseY;
    this._startBtnSheen = attachButtonGlossSheen(startBtn, mainW, isHarbor ? 108 : 118);
    this.container.addChild(startBtn);
    this._startBtn = startBtn;

    // Secondary Sapphire-Blue 3D Button ("经典模式")
    const classicBtn = createJellyButton({
      label: '经典模式',
      variant: 'blue',
      width: subW,
      height: isHarbor ? 88 : 96,
      fontSize: 38,
      onTap: () => {
        DailyChallengeManager.setActiveMode('classic');
        this._trackModeEnter('classic');
        SceneManager.switchTo('classic');
      },
    });
    classicBtn.x = W / 2;
    classicBtn.y = ctaBaseY + rowGap;
    this.container.addChild(classicBtn);

    // 5. Flanking 4 Cream-Rimmed Pixar Side Widgets (1:1 match to Prototype: 排行/皮肤 on left, 每日/福利 on right!)
    const leftX = Math.max(82, W * 0.132);
    const rightX = Math.min(W - 82, W * 0.868);
    const row1Y = ctaBaseY + 2;
    const row2Y = ctaBaseY + rowGap + 2;
    const sideIconSize = isHarbor ? 92 : 98;

    const rankWidget = createSculptedWidget({
      iconTexture: getUiIconTexture('trophy'),
      label: '排行',
      iconSize: sideIconSize,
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
      iconSize: sideIconSize,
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
      iconSize: sideIconSize,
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
      iconSize: sideIconSize,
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
    btn.hitArea = new PIXI.Circle(0, 0, 40);

    const shadow = new PIXI.Graphics();
    shadow.beginFill(0x162E36, 0.24);
    shadow.drawEllipse(0, 26, 26, 8);
    shadow.endFill();
    btn.addChild(shadow);

    const tex = getUiIconTexture('settings');
    if (tex) {
      const sp = new PIXI.Sprite(tex);
      sp.anchor.set(0.5, 0.5);
      sp.width = 66;
      sp.height = 66;
      btn.addChild(sp);
    }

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

  private _buildToyshopHeroStage(W: number, H: number): void {
    // 1:1 Pixar master plate (toyshop/home_bg.jpg) already renders the exact sunlit window,
    // fluffy overalls Shiba resting paws on the oak counter, and crystal-dome retro gacha machine
    // packed with cute Pixar blindbox toys. Add subtle floating warm sunbeam dust motes for life!
    const motes = [
      { x: W * 0.22, y: H * 0.29, r: 4.5, phase: 0.2 },
      { x: W * 0.44, y: H * 0.34, r: 3.5, phase: 1.4 },
      { x: W * 0.62, y: H * 0.27, r: 5.0, phase: 2.3 },
      { x: W * 0.78, y: H * 0.36, r: 3.8, phase: 3.7 },
      { x: W * 0.52, y: H * 0.42, r: 3.0, phase: 4.8 },
    ];
    for (const m of motes) {
      const g = new PIXI.Graphics();
      g.beginFill(0xFFF6C2, 0.72);
      g.drawCircle(0, 0, m.r);
      g.endFill();
      g.beginFill(0xFFFFFF, 0.9);
      g.drawCircle(0, 0, m.r * 0.45);
      g.endFill();
      g.x = m.x;
      g.y = m.y;
      this.container.addChild(g);
      this._domeOrbs.push({ sprite: g as unknown as PIXI.Sprite, baseY: m.y, phase: m.phase });
    }
  }

  private _buildOakHeroStage(W: number, H: number): void {
    // Direction 1 Showcase: Sunlit 5x5 mini marble tray on the warm Scandinavian oak table with 5-in-a-line glow!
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

    // Grounded soft shadow + warm cream inner backing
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

      // Hollow champagne-gold board frame overlaid cleanly ON TOP of the tile perimeter
      if (frameTex) {
        const frameSp = new PIXI.Sprite(frameTex);
        frameSp.x = -traySize / 2;
        frameSp.y = -traySize / 2;
        frameSp.width = traySize;
        frameSp.height = traySize;
        boardWrap.addChild(frameSp);
      }

      // Diagonal glowing 5-in-a-line showcase using current equipped piece pack!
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
          this._domeOrbs.push({ sprite: sp, baseY: sp.y, phase: idx * 0.6 });
        }
      });
    });
  }

  private _buildHarborHeroStage(W: number, H: number): void {
    // Direction 3 Showcase: 1:1 Pixar harbor_home_master already renders the exact isometric lighthouse diorama!
    // Place the sculpted navy-beveled ivory Pixar chapter pill right below the cutaway box.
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

  update(dt: number): void {
    this._animClock += dt;
    if (this._logoSprite) {
      this._logoSprite.y = this._logoBaseY + Math.sin(this._animClock * 1.9) * 5;
    }
    if (this._mascotSprite) {
      const breathe = 1 + Math.sin(this._animClock * 2.6) * 0.025;
      this._mascotSprite.scale.y = Math.abs(this._mascotSprite.scale.x) * breathe;
      this._mascotSprite.rotation = Math.sin(this._animClock * 1.7) * 0.03;
    }
    for (const item of this._domeOrbs) {
      item.sprite.y = item.baseY + Math.sin(this._animClock * 2.4 + item.phase) * 3.2;
    }
    if (this._startBtn) {
      const pulse = 1 + Math.sin(this._animClock * 2.8) * 0.016;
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
    // Place cleanly right beside top-left Settings gear (x=54) so ZERO overlap!
    btn.x = 124;
    btn.y = Math.max(Game.safeTop + 26, 54);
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
