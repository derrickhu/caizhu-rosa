import * as PIXI from 'pixi.js';
import { Game } from '@/core/Game';
import { SceneManager, type Scene } from '@/core/SceneManager';
import { Platform } from '@/core/PlatformService';
import { createBgSprite } from '@/utils/bgHelper';
import { addImageSprite } from '@/utils/imageTexture';
import { GmOverlay } from '@/ui/GmOverlay';
import { SettingsOverlay } from '@/ui/SettingsOverlay';
import { AudioManager } from '@/core/AudioManager';
import { AUDIO_ASSETS, AUDIO_VOLUME } from '@/config/AudioConfig';
import { analytics } from '@/analytics';
import { DailyChallengeManager } from '@/managers/DailyChallengeManager';
import { SkinManager } from '@/managers/SkinManager';

export class HomeScene implements Scene {
  readonly name = 'home';
  readonly container = new PIXI.Container();

  private _gmOverlay: GmOverlay | null = null;
  private _settingsOverlay: SettingsOverlay | null = null;
  private _gameClubButton: any = null;

  onEnter(): void {
    this._destroyGameClubButton();
    this.container.removeChildren();
    AudioManager.playBGM(AUDIO_ASSETS.bgmClassic, AUDIO_VOLUME.bgmClassic);
    const W = Game.logicWidth;
    const H = Game.logicHeight;

    const bg = createBgSprite('subpkg_assets/images/home_bg_clean.png', W, H, 0x39C7F3);
    this.container.addChild(bg);

    this._addImage('subpkg_assets/images/home_title_cz5.png', W / 2, Math.max(Game.safeTop + 148, H * 0.215), W * 0.80);
    this._addImage('subpkg_assets/images/home_btn_start.png', W / 2, H * 0.415, W * 0.58);
    this._addWorkshopNewBadge(W * 0.73, H * 0.376);
    this._addImage('subpkg_assets/images/home_btn_classic.png', W / 2, H * 0.52, W * 0.47);
    this._createDailyChallengeButton(W / 2, H * 0.625, W * 0.54);
    this._addImage('subpkg_assets/images/home_btn_rank.png', W * 0.29, H * 0.74, W * 0.34);
    this._addImage('subpkg_assets/images/home_btn_skin.png', W * 0.71, H * 0.74, W * 0.34);
    this._addImage('subpkg_assets/images/home_btn_settings.png', W * 0.29, H * 0.855, W * 0.34);
    this._addImage('subpkg_assets/images/home_btn_rewards.png', W * 0.71, H * 0.855, W * 0.34);

    if (SkinManager.hasLockedAdSkins()) {
      this._addSkinPromoBadge(W * 0.84, H * 0.708);
    }

    this._createHotspot(W * 0.21, H * 0.37, W * 0.79, H * 0.46, () => {
      this._trackModeEnter('level');
      SceneManager.switchTo('levelSelect');
    });
    this._createHotspot(W * 0.26, H * 0.475, W * 0.74, H * 0.565, () => {
      DailyChallengeManager.setActiveMode('classic');
      this._trackModeEnter('classic');
      SceneManager.switchTo('classic');
    });
    this._createHotspot(W * 0.09, H * 0.685, W * 0.49, H * 0.795, () => {
      this._trackModeEnter('rank');
      SceneManager.switchTo('rank');
    });
    this._createHotspot(W * 0.51, H * 0.685, W * 0.91, H * 0.795, () => {
      SkinManager.returnScene = 'home';
      this._trackModeEnter('skin');
      SceneManager.switchTo('skin');
    });
    this._createHotspot(W * 0.09, H * 0.80, W * 0.49, H * 0.91, () => {
      this._trackModeEnter('settings');
      this._openSettingsOverlay();
    });
    this._createHotspot(W * 0.51, H * 0.80, W * 0.91, H * 0.91, () => {
      this._trackModeEnter('game_club');
      this._handleRewardsTap();
    });
    this._createGameClubButton(W * 0.51, H * 0.80, W * 0.91, H * 0.91);

    this._maybeAddGmEntry();
  }

  onExit(): void {
    this._destroyGameClubButton();
  }

  private _createDailyChallengeButton(cx: number, cy: number, width: number): void {
    const h = 112;
    const btn = new PIXI.Container();
    btn.x = cx;
    btn.y = cy;
    btn.eventMode = 'static';
    btn.cursor = 'pointer';
    btn.hitArea = new PIXI.RoundedRectangle(-width / 2, -h / 2, width, h, h / 2);

    // 与「开始闯关」「经典模式」完全统一的糖果胶囊美术资产
    const imgHolder = new PIXI.Container();
    btn.addChild(imgHolder);
    addImageSprite(imgHolder, 'subpkg_assets/images/home_btn_daily.png', (sprite) => {
      sprite.anchor.set(0.5, 0.5);
      sprite.width = width;
      sprite.height = width * (sprite.texture.height / sprite.texture.width);
    });

    const isFree = DailyChallengeManager.isFreeAttemptAvailable;
    const done = DailyChallengeManager.completedToday;
    const best = DailyChallengeManager.bestScoreToday;
    const streak = DailyChallengeManager.streakDays;

    const title = new PIXI.Text('每日巅峰赛', new PIXI.TextStyle({
      fontSize: 32,
      fill: 0xFFFFFF,
      stroke: 0x5A2104,
      strokeThickness: 6,
      fontWeight: 'bold',
      fontFamily: 'PingFang SC, Microsoft YaHei, Arial',
      dropShadow: true,
      dropShadowColor: 0x3A1302,
      dropShadowBlur: 2,
      dropShadowDistance: 2,
      dropShadowAlpha: 0.4,
    }));
    title.anchor.set(0.5, 0.5);
    title.y = -11;
    btn.addChild(title);

    const subText = isFree
      ? '全服同盘公平赛 · 首局免费'
      : done
        ? `今日达标(${best}分) · 连签${streak}天`
        : `今日最高 ${best} 分 · 看广告重挑`;
    const sub = new PIXI.Text(subText, new PIXI.TextStyle({
      fontSize: 16,
      fill: 0xFEF9C3,
      stroke: 0x5A2104,
      strokeThickness: 3.5,
      fontWeight: 'bold',
      fontFamily: 'PingFang SC, Microsoft YaHei, Arial',
    }));
    sub.anchor.set(0.5, 0.5);
    sub.y = 22;
    btn.addChild(sub);

    // Top-right corner tag matching ivory rim
    const tagW = isFree ? 64 : 70;
    const tagBg = new PIXI.Graphics();
    tagBg.lineStyle(2.5, 0xFFF7E4, 0.96);
    tagBg.beginFill(isFree ? 0x16A34A : 0x2563EB, 0.98);
    tagBg.drawRoundedRect(width / 2 - tagW - 10, -h / 2 - 2, tagW, 28, 14);
    tagBg.endFill();
    btn.addChild(tagBg);

    const tagText = new PIXI.Text(isFree ? '免费' : '▶重挑', new PIXI.TextStyle({
      fontSize: 15,
      fill: 0xFFFFFF,
      fontWeight: 'bold',
      fontFamily: 'PingFang SC, Microsoft YaHei, Arial',
    }));
    tagText.anchor.set(0.5, 0.5);
    tagText.x = width / 2 - tagW / 2 - 10;
    tagText.y = -h / 2 + 12;
    btn.addChild(tagText);

    btn.on('pointerdown', () => {
      AudioManager.play('button');
      btn.scale.set(0.95);
      this._trackModeEnter('daily');
      void this._enterDailyChallenge();
    });
    btn.on('pointerup', () => btn.scale.set(1));
    btn.on('pointerupoutside', () => btn.scale.set(1));
    this.container.addChild(btn);
  }

  private async _enterDailyChallenge(): Promise<void> {
    const allowed = await DailyChallengeManager.requestPlayEntry('home');
    if (!allowed) return;
    DailyChallengeManager.setActiveMode('daily');
    SceneManager.switchTo('classic');
  }

  private _addWorkshopNewBadge(x: number, y: number): void {
    const badge = new PIXI.Container();
    badge.x = x;
    badge.y = y;

    const g = new PIXI.Graphics();
    g.lineStyle(2.5, 0xFEF08A, 0.96);
    g.beginFill(0xDC2626, 0.96);
    g.drawRoundedRect(-56, -15, 112, 30, 15);
    g.endFill();
    badge.addChild(g);

    const txt = new PIXI.Text('4连穿串·新', new PIXI.TextStyle({
      fontSize: 15,
      fill: 0xFEF08A,
      fontWeight: 'bold',
      fontFamily: 'PingFang SC, Microsoft YaHei, Arial',
    }));
    txt.anchor.set(0.5, 0.5);
    badge.addChild(txt);
    this.container.addChild(badge);
  }

  private _addSkinPromoBadge(x: number, y: number): void {
    const badge = new PIXI.Container();
    badge.x = x;
    badge.y = y;

    const g = new PIXI.Graphics();
    g.lineStyle(2, 0xFEF08A, 0.95);
    g.beginFill(0xEF4444, 0.96);
    g.drawRoundedRect(-36, -13, 72, 26, 13);
    g.endFill();
    badge.addChild(g);

    const text = new PIXI.Text('▶领皮肤', new PIXI.TextStyle({
      fontSize: 14,
      fill: 0xFFFFFF,
      fontWeight: 'bold',
      fontFamily: 'PingFang SC, Microsoft YaHei, Arial',
    }));
    text.anchor.set(0.5, 0.5);
    badge.addChild(text);
    this.container.addChild(badge);
  }

  private _addImage(path: string, x: number, y: number, width: number): void {
    const holder = new PIXI.Container();
    holder.x = x;
    holder.y = y;
    this.container.addChild(holder);

    addImageSprite(holder, path, (sprite) => {
      sprite.anchor.set(0.5, 0.5);
      sprite.width = width;
      sprite.height = width * (sprite.texture.height / sprite.texture.width);
    });
  }

  private _createHotspot(
    x1: number, y1: number, x2: number, y2: number,
    onClick: () => void,
  ): void {
    const hotspot = new PIXI.Graphics();
    hotspot.beginFill(0xFFFFFF, 0.001);
    hotspot.drawRoundedRect(x1, y1, x2 - x1, y2 - y1, 18);
    hotspot.endFill();
    hotspot.eventMode = 'static';
    hotspot.cursor = 'pointer';
    hotspot.on('pointerdown', () => {
      AudioManager.play('button');
      onClick();
    });
    this.container.addChild(hotspot);
  }

  private _showComingSoon(message: string): void {
    Platform.showToast(message);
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
    btn.x = 70;
    btn.y = Math.max(70, Game.safeTop + 50);
    btn.eventMode = 'static';
    btn.cursor = 'pointer';
    this.container.addChild(btn);

    const bg = new PIXI.Graphics();
    bg.beginFill(0xE91E63, 0.92);
    bg.lineStyle(4, 0xFFFFFF, 0.95);
    bg.drawCircle(0, 0, 44);
    bg.endFill();
    btn.addChild(bg);

    const label = new PIXI.Text('GM', new PIXI.TextStyle({
      fontSize: 28,
      fill: 0xFFFFFF,
      fontWeight: 'bold',
      fontFamily: 'Arial',
      stroke: 0x6A002E,
      strokeThickness: 4,
    }));
    label.anchor.set(0.5, 0.55);
    btn.addChild(label);

    btn.on('pointerdown', () => {
      AudioManager.play('button');
      btn.scale.set(0.92);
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
        const W = Game.logicWidth;
        const H = Game.logicHeight;
        this._createGameClubButton(W * 0.51, H * 0.80, W * 0.91, H * 0.91);
      });
      this.container.addChild(this._settingsOverlay);
    } else {
      this.container.addChild(this._settingsOverlay);
    }
    this._settingsOverlay.show();
  }
}
