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
import { createJellyButton, createSculptedWidget, createNineSliceBox } from '@/ui/NineSliceUi';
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

  onEnter(): void {
    this._destroyGameClubButton();
    this.container.removeChildren();
    this._animClock = 0;
    this._logoSprite = null;
    this._mascotSprite = null;
    this._domeOrbs = [];
    this._startBtn = null;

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

    // 3. Stroke-Perfect 3D Glossy Enamel Title Logo "彩珠五连"
    const logoHolder = new PIXI.Container();
    logoHolder.x = W / 2;
    this._logoBaseY = Math.max(Game.safeTop + 102, H * 0.145);
    logoHolder.y = this._logoBaseY;
    this.container.addChild(logoHolder);
    this._logoSprite = logoHolder;

    loadImageTexture('subpkg_assets/images/ui/logo_cz5.png').then((tex) => {
      if (!tex || logoHolder.destroyed) return;
      const sp = new PIXI.Sprite(tex);
      sp.anchor.set(0.5, 0.5);
      const targetW = Math.min(680, W * 0.92);
      sp.width = targetW;
      sp.height = targetW * (tex.height / Math.max(1, tex.width));
      logoHolder.addChild(sp);
    });

    // 4. Lower Interactive CTA Zone (anchored cleanly over counter wood apron / lower azure zone)
    const ctaBaseY = H * 0.695;
    const mainW = Math.min(358, Math.round(W * 0.49));
    const subW = Math.min(314, Math.round(W * 0.43));

    // Hero Emerald-Green 3D Push Button ("开始闯关")
    const startBtn = createJellyButton({
      label: '开始闯关',
      variant: 'green',
      width: mainW,
      height: 112,
      fontSize: 44,
      onTap: () => {
        this._trackModeEnter('level');
        SceneManager.switchTo('levelSelect');
      },
    });
    startBtn.x = W / 2;
    startBtn.y = ctaBaseY;
    this.container.addChild(startBtn);
    this._startBtn = startBtn;

    // Secondary Sapphire-Blue 3D Button ("经典模式")
    const classicBtn = createJellyButton({
      label: '经典模式',
      variant: 'blue',
      width: subW,
      height: 86,
      fontSize: 34,
      onTap: () => {
        DailyChallengeManager.setActiveMode('classic');
        this._trackModeEnter('classic');
        SceneManager.switchTo('classic');
      },
    });
    classicBtn.x = W / 2;
    classicBtn.y = ctaBaseY + 112;
    this.container.addChild(classicBtn);

    // Warm Amber-Gold 3D Daily Same-Seed Challenge Pill ("每日巅峰赛")
    const isFree = DailyChallengeManager.isFreeAttemptAvailable;
    const bestToday = DailyChallengeManager.bestScoreToday;
    const dailySub = isFree
      ? '全国同种子公平对决 · 首局免费'
      : bestToday > 0
        ? `今日最高 ${bestToday} 分 · 重挑同种子`
        : '全国同种子公平挑战';
    const dailyBtn = createJellyButton({
      label: '每日巅峰赛',
      subLabel: dailySub,
      variant: 'gold',
      width: Math.min(388, Math.round(W * 0.53)),
      height: 88,
      fontSize: 27,
      badgeText: isFree ? '免费' : '▶重挑',
      badgeFill: isFree ? 0x16A34A : 0x2563EB,
      onTap: () => {
        this._trackModeEnter('daily');
        void this._enterDailyChallenge();
      },
    });
    dailyBtn.x = W / 2;
    dailyBtn.y = ctaBaseY + 216;
    this.container.addChild(dailyBtn);

    // 5. Flanking Frameless Sculpted 3D Side Widgets (Fish of Fortune / Dir 2 exact composition!)
    const leftX = Math.max(76, W * 0.125);
    const rightX = Math.min(W - 76, W * 0.875);
    const row1Y = ctaBaseY + 12;
    const row2Y = ctaBaseY + 162;

    const rankWidget = createSculptedWidget({
      iconTexture: getUiIconTexture('trophy'),
      label: '排行',
      iconSize: 88,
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
      iconSize: 88,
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

    const settingsWidget = createSculptedWidget({
      iconTexture: getUiIconTexture('settings'),
      label: '设置',
      iconSize: 88,
      onTap: () => {
        this._trackModeEnter('settings');
        this._openSettingsOverlay();
      },
    });
    settingsWidget.x = rightX;
    settingsWidget.y = row1Y;
    this.container.addChild(settingsWidget);

    const clubWidget = createSculptedWidget({
      iconTexture: getUiIconTexture('gift'),
      label: '福利',
      iconSize: 88,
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

  private _buildToyshopHeroStage(W: number, H: number): void {
    // 1. Breathing 3D Shiba Shopkeeper standing on the left of the sunlit counter
    const counterY = H * 0.565;
    const shShadow = new PIXI.Graphics();
    shShadow.beginFill(0x5A351A, 0.28);
    shShadow.drawEllipse(W * 0.295, counterY + 34, 118, 26);
    shShadow.endFill();
    this.container.addChild(shShadow);

    const shibaHolder = new PIXI.Container();
    shibaHolder.x = W * 0.295;
    this._mascotBaseY = counterY - 76;
    shibaHolder.y = this._mascotBaseY;
    this.container.addChild(shibaHolder);

    loadImageTexture('subpkg_assets/images/themes/toyshop/mascot_shiba_front.png').then((tex) => {
      if (!tex || shibaHolder.destroyed) return;
      const sp = new PIXI.Sprite(tex);
      sp.anchor.set(0.5, 0.5);
      const sz = Math.min(310, W * 0.43);
      sp.width = sz;
      sp.height = sz;
      shibaHolder.addChild(sp);
      this._mascotSprite = sp;
    });

    // 2. 3D Retro Transparent-Dome Gachapon Dispenser dynamically filled with active 3D piece orbs!
    const gShadow = new PIXI.Graphics();
    gShadow.beginFill(0x5A351A, 0.26);
    gShadow.drawEllipse(W * 0.72, counterY + 36, 112, 24);
    gShadow.endFill();
    this.container.addChild(gShadow);

    const gacha = new PIXI.Container();
    gacha.x = W * 0.72;
    gacha.y = counterY - 122;
    this.container.addChild(gacha);

    const gW = Math.min(315, W * 0.435);
    const gH = Math.round(gW * (520 / 440));

    const backLayer = new PIXI.Container();
    const orbLayer = new PIXI.Container();
    const glassLayer = new PIXI.Container();
    gacha.addChild(backLayer, orbLayer, glassLayer);

    loadImageTexture('subpkg_assets/images/themes/toyshop/home_gacha_back.png').then((tex) => {
      if (!tex || backLayer.destroyed) return;
      const b = new PIXI.Sprite(tex);
      b.anchor.set(0.5, 0.5);
      b.width = gW;
      b.height = gH;
      backLayer.addChild(b);
    });
    loadImageTexture('subpkg_assets/images/themes/toyshop/home_gacha_glass.png').then((tex) => {
      if (!tex || glassLayer.destroyed) return;
      const g = new PIXI.Sprite(tex);
      g.anchor.set(0.5, 0.5);
      g.width = gW;
      g.height = gH;
      glassLayer.addChild(g);
    });

    // Populate the transparent dome with 6 live pieces from the player's currently equipped PiecePack!
    const domePositions = [
      { x: -48, y: -96, c: 0, sz: 64 },
      { x:  44, y: -94, c: 3, sz: 64 },
      { x:   0, y: -116, c: 1, sz: 66 },
      { x: -34, y: -52, c: 2, sz: 68 },
      { x:  36, y: -50, c: 5, sz: 68 },
      { x:   2, y: -66, c: 6, sz: 62 },
    ];
    domePositions.forEach((p, idx) => {
      const tex = getOrbFrameTexture(p.c, 'front');
      if (!tex) return;
      const sp = new PIXI.Sprite(tex);
      sp.anchor.set(0.5, 0.5);
      sp.width = p.sz;
      sp.height = p.sz;
      sp.x = p.x;
      sp.y = p.y;
      orbLayer.addChild(sp);
      this._domeOrbs.push({ sprite: sp, baseY: p.y, phase: idx * 1.1 });
    });
  }

  private _buildOakHeroStage(W: number, H: number): void {
    // Direction 1 Showcase: Sunlit 5x5 mini marble tray on the warm Scandinavian oak table with 5-in-a-line glow!
    const boardWrap = new PIXI.Container();
    boardWrap.x = W / 2;
    boardWrap.y = H * 0.435;
    this.container.addChild(boardWrap);

    const traySize = Math.min(440, W * 0.62);
    const frame = createNineSliceBox('subpkg_skins/images/themes/oak/board_frame.png', traySize, traySize, 72, 72, 0xE7DCC4, 34);
    frame.x = -traySize / 2;
    frame.y = -traySize / 2;
    boardWrap.addChild(frame);

    const gridN = 5;
    const inner = traySize * 0.78;
    const cell = inner / gridN;
    const start = -inner / 2;

    Promise.all([
      loadImageTexture('subpkg_skins/images/themes/oak/cell_light.png'),
      loadImageTexture('subpkg_skins/images/themes/oak/cell_tint.png'),
    ]).then(([lTex, tTex]) => {
      if (boardWrap.destroyed) return;
      const cellsLayer = new PIXI.Container();
      boardWrap.addChild(cellsLayer);
      for (let r = 0; r < gridN; r++) {
        for (let c = 0; c < gridN; c++) {
          const tex = (r + c) % 2 === 0 ? lTex : tTex;
          if (!tex) continue;
          const sp = new PIXI.Sprite(tex);
          sp.x = start + c * cell;
          sp.y = start + r * cell;
          sp.width = cell - 2;
          sp.height = cell - 2;
          cellsLayer.addChild(sp);
        }
      }
      // Diagonal glowing 5-in-a-line showcase using current equipped piece pack!
      const glow = new PIXI.Graphics();
      glow.lineStyle(12, 0xFFE680, 0.55);
      glow.moveTo(start + cell * 0.5, start + cell * 4.5);
      glow.lineTo(start + cell * 4.5, start + cell * 0.5);
      glow.lineStyle(5, 0xFFFFFF, 0.9);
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
        sp.width = cell * 0.86;
        sp.height = cell * 0.86;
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
    // Direction 3 Showcase: Home BG already renders the gorgeous 3D isometric lighthouse diorama!
    // Add crisp chapter progress pill directly beneath the cutaway diorama.
    const pillW = Math.min(430, W * 0.60);
    const pillH = 54;
    const pill = new PIXI.Container();
    pill.x = W / 2;
    pill.y = H * 0.615;
    this.container.addChild(pill);

    const bg = new PIXI.Graphics();
    bg.lineStyle(4, 0x164E6B, 0.96);
    bg.beginFill(0xFFF8E8, 0.98);
    bg.drawRoundedRect(-pillW / 2, -pillH / 2, pillW, pillH, pillH / 2);
    bg.endFill();
    pill.addChild(bg);

    const lvl = LevelManager.maxUnlocked;
    const stars = LevelManager.getTotalStars();
    const txt = new PIXI.Text(`晴空海港 · 第 ${lvl} 关  ★ ${stars}`, new PIXI.TextStyle({
      fontFamily: getHeavyFont(),
      fontSize: 24,
      fontWeight: 'bold',
      fill: 0x164E6B,
    }));
    txt.anchor.set(0.5, 0.5);
    pill.addChild(txt);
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
      const pulse = 1 + Math.sin(this._animClock * 2.8) * 0.015;
      this._startBtn.scale.set(pulse, pulse);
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
    btn.x = 58;
    btn.y = Math.max(62, Game.safeTop + 42);
    btn.eventMode = 'static';
    btn.cursor = 'pointer';
    this.container.addChild(btn);

    const bg = new PIXI.Graphics();
    bg.beginFill(0xE85342, 0.92);
    bg.lineStyle(3.5, 0xFFF7E4, 0.96);
    bg.drawCircle(0, 0, 34);
    bg.endFill();
    btn.addChild(bg);

    const label = new PIXI.Text('GM', createCandyTextStyle({
      fontSize: 22,
      stroke: 0x7A1A14,
      strokeThickness: 4,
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
