import { counterNav, workshopSurface } from '@/ui/WorkshopControls';
import * as PIXI from 'pixi.js';
import { Game } from '@/core/Game';
import { SceneManager, type Scene } from '@/core/SceneManager';
import { TweenManager, Ease } from '@/core/TweenManager';
import { Platform } from '@/core/PlatformService';
import { LeaderboardManager } from '@/managers/LeaderboardManager';
import { UserProfileManager } from '@/managers/UserProfileManager';
import { LevelManager } from '@/managers/LevelManager';
import { ToyCollectionManager } from '@/managers/ToyCollectionManager';
import {
  type LeaderboardClassicEntry,
  type LeaderboardLevelEntry,
  type LeaderboardWorldResult,
} from '@/core/BackendService';
import { BEST_SCORE_KEY } from '@/config/CloudConfig';
import { PersistService } from '@/core/PersistService';
import { createBgSprite } from '@/utils/bgHelper';
import { resolveRoundedAvatarTexture } from '@/utils/avatarTexture';
import { resolveDisplayNickname } from '@/utils/defaultProfileDisplay';
import { BackendService } from '@/core/BackendService';
import { addImageSprite, loadImageTexture } from '@/utils/imageTexture';
import { AudioManager } from '@/core/AudioManager';
import { AUDIO_ASSETS, AUDIO_VOLUME } from '@/config/AudioConfig';
import { createCandyTextStyle, getHeavyFont } from '@/utils/fontLoader';
import { workshopHeading, createPillSliceBox, createJellyButton } from '@/ui/NineSliceUi';

type ModeTab = 'classic' | 'level';
type ScopeTab = 'world' | 'friends';

const ROW_HEIGHT = 82;
const ROW_GAP = 10;
const LIST_PADDING_X = 36;
const WORLD_LIST_MAX = 50;
const WORLD_VIRTUAL_BUFFER_ROWS = 2;
const ROW_AVATAR_SIZE = 54;

const RANK_ASSET_PREFIX = 'subpkg_rank/images/';
const UI_PREFIX = 'subpkg_assets/images/ui/';
const RANK_PRELOAD_ASSETS = [
  `${RANK_ASSET_PREFIX}rank_modern_bg.jpg`,
  `${RANK_ASSET_PREFIX}rank_podium_stage_3d.png`,
  `${UI_PREFIX}ui_pill_row_white.png`,
  `${UI_PREFIX}shield_1_gold.png`,
  `${UI_PREFIX}shield_2_silver.png`,
  `${UI_PREFIX}shield_3_bronze.png`,
  `${UI_PREFIX}icon_crown_3d.png`,
  'subpkg_assets/images/vfx/vfx_soft_glow.png',
  'subpkg_assets/images/vfx/vfx_sparkle_4pt.png',
  'subpkg_assets/images/vfx/fx_star_gold.png',
] as const;

// Measured pixel-exact normalized anchors on trimmed rank_podium_stage_3d.png (664x431)
const PODIUM_ASPECT = 431 / 664;
const PODIUM_SLOTS = [
  {
    idx: 1,
    rankNum: '2',
    cupX: 0.175,
    cupY: 0.304,
    avatarRatio: 0.088,
    shieldX: 0.172,
    shieldY: 0.650,
    nameY: 0.782,
    scoreY: 0.872,
    stroke: 0x355375,
    nameSize: 17,
    scoreSize: 20,
  },
  {
    idx: 0,
    rankNum: '1',
    cupX: 0.503,
    cupY: 0.186,
    avatarRatio: 0.100,
    shieldX: 0.503,
    shieldY: 0.576,
    nameY: 0.742,
    scoreY: 0.846,
    stroke: 0x8F4C04,
    nameSize: 19,
    scoreSize: 23,
  },
  {
    idx: 2,
    rankNum: '3',
    cupX: 0.825,
    cupY: 0.379,
    avatarRatio: 0.082,
    shieldX: 0.825,
    shieldY: 0.715,
    nameY: 0.815,
    scoreY: 0.888,
    stroke: 0x7A3316,
    nameSize: 16,
    scoreSize: 19,
  },
] as const;

type WorldEntry = LeaderboardClassicEntry | LeaderboardLevelEntry;

/**
 * Recycled modern 3D capsule row: toggles pre-baked snow-white vs electric-lime 9-slice pills
 * & 3D beveled rank shields with zero per-frame Graphics redraws!
 */
interface RankRowView extends PIXI.Container {
  __bgWhite: PIXI.Container;
  __bgLime: PIXI.Container;
  __shieldSprites: PIXI.Sprite[];
  __rankText: PIXI.Text;
  __avatarSprite: PIXI.Sprite;
  __nickText: PIXI.Text;
  __subText: PIXI.Text;
  __scorePillBg: PIXI.Graphics;
  __valueText: PIXI.Text;
  __crownBadge: PIXI.Container;
  __crownBadgeTxt: PIXI.Text;
  __crownBadgeBg: PIXI.Graphics;
  __avatarSeq: number;
  __lastAvatarKey?: string;
  __lastNick?: string;
  __lastSub?: string;
  __lastValue?: string;
  __lastIsMe?: boolean;
  __lastRank?: number;
}

class WxSharedCanvasResource extends PIXI.Resource {
  private readonly source: HTMLCanvasElement & { width: number; height: number };
  private _diagLogged = false;

  constructor(source: HTMLCanvasElement & { width: number; height: number }) {
    super(Math.max(1, source.width | 0), Math.max(1, source.height | 0));
    this.source = source;
  }

  upload(renderer: PIXI.Renderer, baseTexture: PIXI.BaseTexture, glTexture: any): boolean {
    const gl = renderer.gl as any;
    if (!gl || typeof gl.wxBindCanvasTexture !== 'function') {
      if (!this._diagLogged) {
        this._diagLogged = true;
        console.log('[RankDiag] WxSharedCanvasResource.upload: wxBindCanvasTexture missing, return false');
      }
      return false;
    }
    try {
      gl.wxBindCanvasTexture(gl.TEXTURE_2D, this.source);
      glTexture.width = baseTexture.realWidth;
      glTexture.height = baseTexture.realHeight;
      if (!this._diagLogged) {
        this._diagLogged = true;
        console.log(
          '[RankDiag] WxSharedCanvasResource.upload OK'
            + ' size=' + (this.source.width | 0) + 'x' + (this.source.height | 0)
            + ' glSize=' + baseTexture.realWidth + 'x' + baseTexture.realHeight,
        );
      }
      return true;
    } catch (error) {
      if (!this._diagLogged) {
        this._diagLogged = true;
        console.warn('[RankDiag] WxSharedCanvasResource.upload threw', error);
      }
      return false;
    }
  }

  override update(): void {
    this.resize(Math.max(1, this.source.width | 0), Math.max(1, this.source.height | 0));
    super.update();
  }
}

function canBindWxSharedCanvas(): boolean {
  try {
    const gl = (Game.app?.renderer as any)?.gl;
    return !!gl && typeof gl.wxBindCanvasTexture === 'function';
  } catch {
    return false;
  }
}

export class RankScene implements Scene {
  readonly name = 'rank';
  readonly container = new PIXI.Container();

  private _modeTab: ModeTab = 'level';
  private _scopeTab: ScopeTab = 'world';

  private _modeTabBtns: { tab: ModeTab; container: PIXI.Container; label: PIXI.Text; bgActive: PIXI.Container; bgIdle: PIXI.Container }[] = [];
  private _scopeTabBtns: { tab: ScopeTab; container: PIXI.Container; label: PIXI.Text; bgActive: PIXI.Container; bgIdle: PIXI.Container }[] = [];

  private _podiumGlow: PIXI.Sprite | null = null;
  private _podiumSparkles: { sp: PIXI.Sprite; phase: number; baseScale: number }[] = [];
  private _animClock = 0;

  private _listArea!: PIXI.Container;
  private _meBar!: PIXI.Container;
  private _meBarRankText!: PIXI.Text;
  private _meBarAvatarSprite!: PIXI.Sprite;
  private _meBarNameText!: PIXI.Text;
  private _meBarScoreText!: PIXI.Text;

  private _classicData: LeaderboardWorldResult<LeaderboardClassicEntry> | null = null;
  private _levelData: LeaderboardWorldResult<LeaderboardLevelEntry> | null = null;
  private _loading = false;

  // Cached baked textures for zero-latency row pool rendering
  private _shieldTextures: (PIXI.Texture | null)[] = [null, null, null];
  private _crownTexture: PIXI.Texture | null = null;

  // Layout anchors (design coordinates)
  private _tabsBottomY = 192;
  private _wellTopY = 568;
  private _meBarY = 1224;
  private _listAreaRect = { x: 0, y: 0, w: 0, h: 0 };

  // World virtual scroll list + pool
  private _worldListContent: PIXI.Container | null = null;
  private _worldListRecords: WorldEntry[] = [];
  private _worldVisibleStart = -1;
  private _worldVisibleEnd = -1;
  private _worldScrollY = 0;
  private _worldRowByIndex = new Map<number, RankRowView>();
  private _worldRowPool: RankRowView[] = [];

  // Native touch drag
  private _sceneActive = false;
  private _nativeTouchBound = false;
  private _dragKind: ScopeTab | null = null;
  private _dragStartY = 0;
  private _dragStartScrollY = 0;
  private _dragMoved = false;
  private _pendingDragY: number | null = null;
  private _friendScrollY = 0;

  // Friend sharedCanvas
  private _friendCanvasSprite: PIXI.Sprite | null = null;
  private _friendBaseTexture: PIXI.BaseTexture | null = null;
  private _friendTickerCb: ((dt: number) => void) | null = null;
  private _friendListWidth = 0;

  // Profile & WeChat native auth CTA
  private _profileUnsub: (() => void) | null = null;
  private _meBarAvatarKey = '';
  private _wxCtaContainer: PIXI.Container | null = null;
  private _wxCtaBtnRect = { x: 0, y: 0, w: 0, h: 0 };
  private _wxCtaNativeBtn: any = null;
  private _wxCtaLastCss: { left: number; top: number; width: number; height: number } | null = null;

  // ─── Lifecycle ─────────────────────────────────────────────

  onEnter(): void {
    this._sceneActive = true;
    this._installNativeTouchHandlers();
    this.container.removeChildren();
    this._preloadRankAssets();
    AudioManager.playBGM(AUDIO_ASSETS.bgmClassic, AUDIO_VOLUME.bgmClassic);
    this._modeTab = 'level';
    this._scopeTab = 'world';
    this._worldScrollY = 0;
    this._friendScrollY = 0;
    this._animClock = 0;
    this._podiumGlow = null;
    this._podiumSparkles = [];
    this._resetWorldRowPool();

    const W = Game.logicWidth;
    const H = Game.logicHeight;

    // 1. Clean Modern Sky-Bokeh -> Glossy White Shelf -> Satin Royal Cerulean Backdrop (1:1 Ref Video!)
    const bg = createBgSprite(`${RANK_ASSET_PREFIX}rank_modern_bg.jpg`, W, H, 0x3B72D9);
    this.container.addChild(bg);

    // Compute exact architectural shelf & recessed well geometry matched to rank_modern_bg.jpg (42.6% shelf)
    const topBase = Math.max(Game.safeTop + 50, 68);
    this._wellTopY = Math.round(H * 0.432);
    this._meBarY = H - 108;

    const backBtn = this._createBackButton();
    backBtn.x = 60;
    backBtn.y = topBase;
    this.container.addChild(backBtn);

    const title = workshopHeading('排行榜', 316, 90);
    title.position.set(W / 2, topBase + 2);
    this.container.addChild(title);

    const tabsY = topBase + 70;
    this._createCompactTabStrip(W, tabsY);
    this._tabsBottomY = tabsY + 48;

    // 5. Dynamic Stage Layer (holds Top-3 3D Trophy Podium + Recessed Cerulean Virtual List Well)
    this._listArea = new PIXI.Container();
    this._listArea.x = 0;
    this._listArea.y = 0;
    this.container.addChild(this._listArea);

    // 6. Floating Modern Indigo "我的排名" Bar in lower cerulean dock
    this._meBar = this._createMeBar(W);
    this._meBar.x = 0;
    this._meBar.y = this._meBarY;
    this.container.addChild(this._meBar);

    this._recalcListAreaRect();

    this._profileUnsub = UserProfileManager.subscribe(() => {
      void this._onProfileChanged();
    });

    void this._loadInitialData();
    this._renderList();
    this._refreshMeBar();
    this._refreshWxProfileCta();

    title.scale.set(0.55);
    title.alpha = 0;
    TweenManager.to({ target: title.scale, props: { x: 1, y: 1 }, duration: 0.34, ease: Ease.easeOutBack });
    TweenManager.to({ target: title, props: { alpha: 1 }, duration: 0.20 });
  }

  onExit(): void {
    this._sceneActive = false;
    this._dragKind = null;
    this._pendingDragY = null;
    this._dragMoved = false;
    if (this._profileUnsub) {
      this._profileUnsub();
      this._profileUnsub = null;
    }
    this._destroyWxProfileNativeBtn();
    this._teardownFriendCanvas();
    this._destroyWorldRowPool();
    this._worldListContent = null;
    this._worldListRecords = [];
  }

  update(dt: number): void {
    this._animClock += dt;
    if (this._pendingDragY != null) {
      this._commitPendingDrag();
    }
    if (this._podiumGlow && !this._podiumGlow.destroyed) {
      this._podiumGlow.alpha = 0.44 + Math.sin(this._animClock * 2.4) * 0.14;
      const s = 1 + Math.sin(this._animClock * 2.4) * 0.04;
      this._podiumGlow.scale.set(s);
    }
    for (const sk of this._podiumSparkles) {
      if (sk.sp.destroyed) continue;
      const pulse = Math.pow(Math.max(0, Math.sin(this._animClock * 2.8 + sk.phase)), 2);
      sk.sp.alpha = 0.25 + pulse * 0.75;
      sk.sp.scale.set(sk.baseScale * (0.65 + pulse * 0.55));
      sk.sp.rotation = Math.sin(this._animClock * 1.6 + sk.phase) * 0.25;
    }
  }

  private _recalcListAreaRect(): void {
    const W = Game.logicWidth;
    const ctaAllowance = this._wxCtaContainer ? 76 : 0;
    const bottomLimit = this._meBarY - 14 - ctaAllowance;
    if (this._scopeTab === 'friends') {
      const y = this._tabsBottomY + 14;
      this._listAreaRect = {
        x: LIST_PADDING_X,
        y,
        w: W - LIST_PADDING_X * 2,
        h: Math.max(140, bottomLimit - y),
      };
      return;
    }
    const wellY = this._wellTopY + 10;
    this._listAreaRect = {
      x: LIST_PADDING_X,
      y: wellY,
      w: W - LIST_PADDING_X * 2,
      h: Math.max(160, bottomLimit - wellY),
    };
  }

  // ─── User profile ──────────────────────────────────────────

  private async _onProfileChanged(): Promise<void> {
    this._refreshMeBar();
    this._refreshWxProfileCta();
    if (!UserProfileManager.isAuthorized) return;
    await LeaderboardManager.resyncAuthorizedProfile();
    if (this._classicData) {
      this._classicData = this._patchWorldWithLocalProfile(this._classicData);
    }
    if (this._levelData) {
      this._levelData = this._patchWorldWithLocalProfile(this._levelData);
    }
    this._renderList();
  }

  // ─── Compact Modern 3D Pill Tab Strip (ZERO cheap Graphics boxes!) ──

  private _createCompactTabStrip(W: number, y: number): void {
    const modeW = 148;
    const scopeW = 104;
    const tabH = 46;
    const innerGap = 10;
    const groupGap = 24;
    const totalW = modeW * 2 + innerGap + groupGap + scopeW * 2 + innerGap;
    let curX = Math.round((W - totalW) / 2);

    this._modeTabBtns = [];
    (['level', 'classic'] as ModeTab[]).forEach((tab, idx) => {
      const c = new PIXI.Container();
      c.x = curX + idx * (modeW + innerGap);
      c.y = y;
      c.eventMode = 'static';
      c.cursor = 'pointer';
      c.hitArea = new PIXI.RoundedRectangle(0, 0, modeW, tabH, tabH / 2);
      c.on('pointertap', () => {
        AudioManager.play('button');
        this._switchMode(tab);
      });

      const bgIdle = workshopSurface('linen', modeW, tabH);
      c.addChild(bgIdle);

      const bgActive = workshopSurface('jade', modeW, tabH);
      c.addChild(bgActive);

      const label = new PIXI.Text(tab === 'level' ? '闯关榜' : '经典榜', new PIXI.TextStyle({
        fontFamily: getHeavyFont(),
        fontSize: 21,
        fontWeight: 'bold',
        fill: 0x264170,
      }));
      label.anchor.set(0.5, 0.5);
      label.x = modeW / 2;
      label.y = tabH / 2 - 1;
      c.addChild(label);

      this.container.addChild(c);
      this._modeTabBtns.push({ tab, container: c, label, bgActive, bgIdle });
    });

    curX += modeW * 2 + innerGap + groupGap;
    this._scopeTabBtns = [];
    (['world', 'friends'] as ScopeTab[]).forEach((tab, idx) => {
      const c = new PIXI.Container();
      c.x = curX + idx * (scopeW + innerGap);
      c.y = y;
      c.eventMode = 'static';
      c.cursor = 'pointer';
      c.hitArea = new PIXI.RoundedRectangle(0, 0, scopeW, tabH, tabH / 2);
      c.on('pointertap', () => {
        AudioManager.play('button');
        void this._switchScope(tab);
      });

      const bgIdle = workshopSurface('linen', scopeW, tabH);
      c.addChild(bgIdle);

      const bgActive = workshopSurface('blue', scopeW, tabH);
      c.addChild(bgActive);

      const label = new PIXI.Text(tab === 'world' ? '全服' : '好友', new PIXI.TextStyle({
        fontFamily: getHeavyFont(),
        fontSize: 20,
        fontWeight: 'bold',
        fill: 0x264170,
      }));
      label.anchor.set(0.5, 0.5);
      label.x = scopeW / 2;
      label.y = tabH / 2 - 1;
      c.addChild(label);

      this.container.addChild(c);
      this._scopeTabBtns.push({ tab, container: c, label, bgActive, bgIdle });
    });

    this._restyleModeTabs();
    this._restyleScopeTabs();
  }

  private _restyleModeTabs(): void {
    for (const item of this._modeTabBtns) {
      const active = item.tab === this._modeTab;
      item.bgActive.visible = active;
      item.bgIdle.visible = !active;
      if (active) {
        item.label.style = createCandyTextStyle({
          fontSize: 21,
          fill: '#FFFFFF',
          stroke: 0x0E6B20,
          strokeThickness: 4,
          shadowDistance: 1,
        });
      } else {
        item.label.style = new PIXI.TextStyle({
          fontFamily: getHeavyFont(),
          fontSize: 21,
          fontWeight: 'bold',
          fill: 0x1D406E,
        });
      }
    }
  }

  private _restyleScopeTabs(): void {
    for (const item of this._scopeTabBtns) {
      const active = item.tab === this._scopeTab;
      item.bgActive.visible = active;
      item.bgIdle.visible = !active;
      if (active) {
        item.label.style = createCandyTextStyle({
          fontSize: 20,
          fill: '#FFFFFF',
          stroke: 0x0F4B8F,
          strokeThickness: 4,
          shadowDistance: 1,
        });
      } else {
        item.label.style = new PIXI.TextStyle({
          fontFamily: getHeavyFont(),
          fontSize: 20,
          fontWeight: 'bold',
          fill: 0x1D406E,
        });
      }
    }
  }

  private _switchMode(tab: ModeTab): void {
    if (this._modeTab === tab) return;
    this._modeTab = tab;
    this._worldScrollY = 0;
    this._dragKind = null;
    this._pendingDragY = null;
    this._restyleModeTabs();
    this._renderList();
    this._refreshMeBar();
  }

  private async _switchScope(tab: ScopeTab): Promise<void> {
    if (this._scopeTab === tab) return;
    if (tab === 'friends' && !Platform.supportsOpenData) {
      Platform.showToast('好友榜仅在微信小游戏环境可用');
      return;
    }
    if (tab === 'friends') {
      await Platform.authorizeWxFriendInteraction();
    }
    this._scopeTab = tab;
    this._dragKind = null;
    this._pendingDragY = null;
    this._friendScrollY = 0;
    this._restyleScopeTabs();
    this._renderList();
    this._refreshMeBar();
  }

  // ─── List rendering ────────────────────────────────────────

  private _renderList(): void {
    if (!this._listArea) return;
    this._listArea.removeChildren();
    this._reclaimWorldRowsToPool();
    this._worldListContent = null;
    this._worldListRecords = [];
    this._worldVisibleStart = -1;
    this._worldVisibleEnd = -1;
    this._podiumGlow = null;
    this._podiumSparkles = [];
    this._recalcListAreaRect();

    if (this._scopeTab === 'friends') {
      this._renderFriendList();
      return;
    }
    this._teardownFriendCanvas();
    this._renderWorldList();
  }

  private _renderWorldList(): void {
    const W = Game.logicWidth;
    const data = this._modeTab === 'classic' ? this._classicData : this._levelData;

    if (this._loading) {
      this._listArea.addChild(this._renderEmpty('加载中...', W, this._wellTopY + 120));
      return;
    }

    if (data?.fetch && data.fetch.ok === false) {
      console.warn('[RankScene] world ranking unavailable', data.fetch.code);
      const y = this._wellTopY + 110;
      this._listArea.addChild(this._renderEmpty('暂时连不上排行榜', W, y));
      const retry = createJellyButton({
        label: '重新加载', variant: 'linen', width: 226, height: 74,
        onTap: () => { if (!this._loading) void this._loadInitialData(true); },
      });
      retry.position.set(W / 2, y + 102);
      this._listArea.addChild(retry);
      return;
    }

    const items = (data?.items || []).slice(0, WORLD_LIST_MAX);
    this._worldListRecords = items;

    // 1. Joined 3-Step 3D Trophy Podium standing directly on the glossy white architectural shelf!
    const podiumLayer = new PIXI.Container();
    this._listArea.addChild(podiumLayer);
    this._renderTop3Podium(podiumLayer, items.slice(0, 3), W);

    if (items.length === 0) {
      const text = this._modeTab === 'classic'
        ? '还没有人提交分数\n快去经典模式挑战吧！'
        : '还没有人完成关卡\n快去关卡模式挑战吧！';
      this._listArea.addChild(this._renderEmpty(text, W, this._wellTopY + 120));
      return;
    }

    // 2. Subtle recessed royal-blue rounded scroll well (1:1 Parking Jam Flow frame_040!)
    const area = this._listAreaRect;
    const wellBg = new PIXI.Graphics();
    wellBg.beginFill(0x1E4299, 0.36);
    wellBg.drawRoundedRect(area.x - 14, area.y - 6, area.w + 28, area.h + 12, 32);
    wellBg.endFill();
    this._listArea.addChild(wellBg);

    const mask = new PIXI.Graphics();
    mask.beginFill(0xFFFFFF, 1);
    mask.drawRoundedRect(area.x - 12, area.y, area.w + 24, area.h, 28);
    mask.endFill();
    mask.renderable = false;
    this._listArea.addChild(mask);

    const viewport = new PIXI.Container();
    viewport.eventMode = 'none';
    viewport.mask = mask;
    this._listArea.addChild(viewport);

    const content = new PIXI.Container();
    content.eventMode = 'none';
    viewport.addChild(content);
    this._worldListContent = content;

    // Full Rank #1..#50 in scroll well (just like reference video frame_040!)
    const listPaddingTop = 10;
    const listViewportH = Math.max(80, area.h - listPaddingTop * 2);
    this._worldScrollY = this._clampScrollY(this._worldScrollY, items.length, listViewportH);
    content.y = area.y + listPaddingTop + this._worldScrollY;

    this._renderWorldVisibleRows(listViewportH, true);
  }

  private _renderWorldVisibleRows(listH: number, animateEntrance = false): void {
    const content = this._worldListContent;
    if (!content) return;
    const items = this._worldListRecords;
    if (items.length === 0) return;

    const W = Game.logicWidth;
    const step = ROW_HEIGHT + ROW_GAP;
    const sy = this._worldScrollY;
    const startIndex = Math.max(0, Math.floor((-sy - ROW_HEIGHT) / step) - WORLD_VIRTUAL_BUFFER_ROWS);
    const endIndex = Math.min(
      items.length,
      Math.ceil((-sy + listH) / step) + WORLD_VIRTUAL_BUFFER_ROWS,
    );

    if (startIndex === this._worldVisibleStart && endIndex === this._worldVisibleEnd) return;
    this._worldVisibleStart = startIndex;
    this._worldVisibleEnd = endIndex;

    for (const [idx, row] of this._worldRowByIndex) {
      if (idx < startIndex || idx >= endIndex) {
        row.parent?.removeChild(row);
        this._worldRowByIndex.delete(idx);
        this._worldRowPool.push(row);
      }
    }

    for (let i = startIndex; i < endIndex; i += 1) {
      const entry = items[i];
      if (!entry) continue;
      let row = this._worldRowByIndex.get(i);
      if (!row) {
        row = this._worldRowPool.pop() || this._createRankRowTemplate(W);
        this._updateRankRowContent(row, entry, this._modeTab, W);
        content.addChild(row);
        this._worldRowByIndex.set(i, row);
      }
      TweenManager.cancelTarget(row);
      row.x = LIST_PADDING_X;
      const targetY = i * step;
      if (animateEntrance && i < 8) {
        row.y = targetY + 26;
        row.alpha = 0;
        TweenManager.to({ target: row, props: { y: targetY, alpha: 1 }, duration: 0.26, delay: 0.03 + i * 0.035, ease: Ease.easeOutBack });
      } else {
        row.y = targetY;
        row.alpha = 1;
      }
    }
  }

  private _clampScrollY(scrollY: number, itemCount: number, viewportH: number): number {
    const contentH = itemCount > 0 ? itemCount * ROW_HEIGHT + Math.max(0, itemCount - 1) * ROW_GAP : 0;
    const minScrollY = Math.min(0, viewportH - contentH);
    return Math.max(minScrollY, Math.min(0, scrollY));
  }

  private _reclaimWorldRowsToPool(): void {
    for (const row of this._worldRowByIndex.values()) {
      TweenManager.cancelTarget(row);
      row.alpha = 1;
      row.parent?.removeChild(row);
      this._worldRowPool.push(row);
    }
    this._worldRowByIndex.clear();
  }

  private _resetWorldRowPool(): void {
    this._reclaimWorldRowsToPool();
  }

  private _destroyWorldRowPool(): void {
    this._reclaimWorldRowsToPool();
    for (const row of this._worldRowPool) {
      if (!row.destroyed) row.destroy({ children: true });
    }
    this._worldRowPool.length = 0;
  }

  // ─── Top-3 Architectural 3D Trophy Podium (1:1 Ref Video!) ─

  private _renderTop3Podium(
    container: PIXI.Container,
    items: WorldEntry[],
    W: number,
  ): void {
    // Fit cleanly between tab strip bottom and white architectural shelf (shelf center ~y=536)
    const availH = Math.max(240, this._wellTopY - 26 - (this._tabsBottomY + 8));
    const podW = Math.min(540, Math.round(availH / PODIUM_ASPECT), W - 96);
    const podH = Math.round(podW * PODIUM_ASPECT);
    const podX = Math.round((W - podW) / 2);
    const podY = Math.round(this._wellTopY - 22 - podH);

    const stage = new PIXI.Container();
    stage.x = podX;
    stage.y = podY + 26;
    stage.alpha = 0;
    container.addChild(stage);

    // Soft airy sunlit halo behind #1 Trophy Cup (ZERO harsh radial triangle stripes!)
    const glowHolder = new PIXI.Container();
    stage.addChild(glowHolder);
    loadImageTexture('subpkg_assets/images/vfx/vfx_soft_glow.png').then((tex) => {
      if (!tex || glowHolder.destroyed) return;
      const halo = new PIXI.Sprite(tex);
      halo.anchor.set(0.5, 0.5);
      halo.blendMode = PIXI.BLEND_MODES.ADD;
      halo.x = podW * 0.503;
      halo.y = podH * 0.186;
      halo.width = podW * 0.48;
      halo.height = podW * 0.48;
      halo.tint = 0xFFF3B0;
      halo.alpha = 0.52;
      glowHolder.addChild(halo);
      this._podiumGlow = halo;
    });

    // Subtle soft ground shadow right along the white shelf lip
    const floorShadow = new PIXI.Graphics();
    floorShadow.beginFill(0x3B5A8C, 0.18);
    floorShadow.drawEllipse(podW * 0.5, podH - 2, podW * 0.48, 10);
    floorShadow.endFill();
    stage.addChild(floorShadow);

    // Joined 3-step glossy toy-plastic 3D trophy podium sprite
    const podHolder = new PIXI.Container();
    stage.addChild(podHolder);
    addImageSprite(podHolder, `${RANK_ASSET_PREFIX}rank_podium_stage_3d.png`, (sprite) => {
      sprite.width = podW;
      sprite.height = podH;
    });

    // Mount live rounded-square avatars inside the 3 Trophy Cup windows + 1/2/3 shields + names & scores!
    for (const slot of PODIUM_SLOTS) {
      const entry = items[slot.idx];

      // 1. Crisp bold rank numeral stamped dead-center inside each high-mounted beveled shield
      const shNum = new PIXI.Text(slot.rankNum, createCandyTextStyle({
        fontSize: slot.rankNum === '1' ? 28 : 23,
        fill: '#FFFFFF',
        stroke: slot.stroke,
        strokeThickness: 5,
        shadowColor: slot.stroke,
        shadowDistance: 1.5,
      }));
      shNum.anchor.set(0.5, 0.5);
      shNum.x = Math.round(podW * slot.shieldX);
      shNum.y = Math.round(podH * slot.shieldY);
      stage.addChild(shNum);

      if (!entry) continue;

      // 2. Live rounded-square avatar nested cleanly inside each Trophy Cup's recessed window!
      const avSize = Math.round(podW * slot.avatarRatio);
      const avSprite = new PIXI.Sprite();
      avSprite.anchor.set(0.5, 0.5);
      avSprite.x = Math.round(podW * slot.cupX);
      avSprite.y = Math.round(podH * slot.cupY);
      avSprite.width = avSize;
      avSprite.height = avSize;
      const borderCol = slot.rankNum === '1' ? 0xFFF2B2 : slot.rankNum === '2' ? 0xE2EEFF : 0xFFE0C8;
      const initTex = resolveRoundedAvatarTexture(entry.avatarUrl, entry.userId, avSize, borderCol, (finalTex) => {
        if (!avSprite.destroyed) avSprite.texture = finalTex;
      });
      if (initTex) avSprite.texture = initTex;
      stage.addChild(avSprite);

      // 3. Crisp dark-navy player name on the wide-open cream-ivory step front (1:1 Ref Video!)
      const rawName = resolveDisplayNickname(entry.nickname, entry.userId);
      const nameStr = this._truncatePodiumName(rawName, slot.rankNum === '1' ? 6 : 5);
      const nameText = new PIXI.Text(nameStr, new PIXI.TextStyle({
        fontFamily: getHeavyFont(),
        fontSize: slot.nameSize,
        fontWeight: 'bold',
        fill: entry.isMe ? 0x1E8E1E : 0x1F3B6D,
      }));
      nameText.anchor.set(0.5, 0.5);
      nameText.x = Math.round(podW * slot.shieldX);
      nameText.y = Math.round(podH * slot.nameY);
      stage.addChild(nameText);

      // 4. Mini gleaming 3D star + crisp score right underneath name on step front!
      const scoreVal = this._modeTab === 'classic'
        ? `${(entry as LeaderboardClassicEntry).bestScore}`
        : `${this._clearedOf(entry as LeaderboardLevelEntry)} 关`;

      const scoreRow = new PIXI.Container();
      scoreRow.x = Math.round(podW * slot.shieldX);
      scoreRow.y = Math.round(podH * slot.scoreY);
      stage.addChild(scoreRow);

      const scoreTxt = new PIXI.Text(scoreVal, new PIXI.TextStyle({
        fontFamily: getHeavyFont(),
        fontSize: slot.scoreSize,
        fontWeight: 'bold',
        fill: 0x1D406E,
      }));
      scoreTxt.anchor.set(0, 0.5);

      const iconSz = slot.rankNum === '1' ? 24 : 21;
      const gap = 4;
      const totalRowW = iconSz + gap + scoreTxt.width;
      const leftEdge = -totalRowW / 2;

      const starHolder = new PIXI.Container();
      starHolder.x = leftEdge + iconSz / 2;
      starHolder.y = 0;
      scoreRow.addChild(starHolder);
      if (this._crownTexture) {
        const sp = new PIXI.Sprite(this._crownTexture);
        sp.anchor.set(0.5);
        sp.width = iconSz + 2;
        sp.height = iconSz + 2;
        starHolder.addChild(sp);
      } else {
        addImageSprite(starHolder, `${UI_PREFIX}icon_crown_3d.png`, (sp) => {
          this._crownTexture = sp.texture;
          sp.anchor.set(0.5);
          sp.width = iconSz + 2;
          sp.height = iconSz + 2;
        });
      }

      scoreTxt.x = leftEdge + iconSz + gap;
      scoreRow.addChild(scoreTxt);
    }

    // Twinkling golden 4-pt sparkles dancing around the #1 Gold Trophy Cup!
    loadImageTexture('subpkg_assets/images/vfx/vfx_sparkle_4pt.png').then((tex) => {
      if (!tex || stage.destroyed) return;
      const pts = [
        { x: 0.37, y: 0.09, sz: 28, ph: 0.2 },
        { x: 0.64, y: 0.08, sz: 24, ph: 1.8 },
        { x: 0.50, y: 0.02, sz: 32, ph: 3.1 },
        { x: 0.33, y: 0.22, sz: 20, ph: 4.4 },
        { x: 0.67, y: 0.23, sz: 22, ph: 5.5 },
      ];
      for (const p of pts) {
        const sp = new PIXI.Sprite(tex);
        sp.anchor.set(0.5);
        sp.blendMode = PIXI.BLEND_MODES.ADD;
        sp.x = podW * p.x;
        sp.y = podH * p.y;
        const baseScale = p.sz / Math.max(1, tex.width);
        sp.scale.set(baseScale);
        sp.tint = 0xFFF4B8;
        stage.addChild(sp);
        this._podiumSparkles.push({ sp, phase: p.ph, baseScale });
      }
    });

    TweenManager.to({ target: stage, props: { y: podY, alpha: 1 }, duration: 0.36, ease: Ease.easeOutBack });
  }

  // ─── Modern 3D Pill Row Pool (ZERO procedural cheap cards!) ──

  private _createRankRowTemplate(W: number): RankRowView {
    const row = new PIXI.Container() as RankRowView;
    row.eventMode = 'none';
    const w = W - LIST_PADDING_X * 2;
    const h = ROW_HEIGHT;

    // Subtle soft drop shadow under the 3D capsule pill
    const sh = new PIXI.Graphics();
    sh.beginFill(0x132E70, 0.24);
    sh.drawRoundedRect(4, 6, w - 8, h - 2, h / 2);
    sh.endFill();
    row.addChild(sh);

    // Pre-baked 3-slice glossy Snow-White & Indigo 3D pill planes (toggle visibility = 0 redraws!)
    const bgWhite = createPillSliceBox(`${UI_PREFIX}ui_pill_row_white.png`, w, h, 0xF4F8FF);
    row.addChild(bgWhite);
    row.__bgWhite = bgWhite;

    const bgLime = workshopSurface('jade', w, h);
    bgLime.visible = false;
    row.addChild(bgLime);
    row.__bgLime = bgLime;

    // 3D Beveled Shields for Ranks 1, 2, 3 (toggled by rank)
    const shieldPaths = [
      `${UI_PREFIX}shield_1_gold.png`,
      `${UI_PREFIX}shield_2_silver.png`,
      `${UI_PREFIX}shield_3_bronze.png`,
    ];
    row.__shieldSprites = shieldPaths.map((p, idx) => {
      const sp = new PIXI.Sprite(this._shieldTextures[idx] || PIXI.Texture.EMPTY);
      sp.anchor.set(0.5, 0.5);
      sp.x = 50;
      sp.y = h / 2 - 1;
      sp.width = 48;
      sp.height = 52;
      sp.visible = false;
      row.addChild(sp);
      if (!this._shieldTextures[idx]) {
        void loadImageTexture(p).then((tex) => {
          if (tex) {
            this._shieldTextures[idx] = tex;
            if (!sp.destroyed) sp.texture = tex;
          }
        });
      }
      return sp;
    });

    const rankText = new PIXI.Text('', new PIXI.TextStyle({
      fontFamily: getHeavyFont(),
      fontSize: 28,
      fontWeight: 'bold',
      fill: 0x3A5482,
    }));
    rankText.anchor.set(0.5, 0.5);
    rankText.x = 50;
    rankText.y = h / 2 - 2;
    row.addChild(rankText);
    row.__rankText = rankText;

    // Rounded-square framed glossy avatar sprite
    const avatarSprite = new PIXI.Sprite();
    avatarSprite.width = ROW_AVATAR_SIZE;
    avatarSprite.height = ROW_AVATAR_SIZE;
    avatarSprite.x = 92;
    avatarSprite.y = Math.round((h - ROW_AVATAR_SIZE) / 2) - 1;
    avatarSprite.eventMode = 'none';
    row.addChild(avatarSprite);
    row.__avatarSprite = avatarSprite;
    row.__avatarSeq = 0;

    // Two-line crisp hierarchy (Player Name + Clean Subtitle like "3TR12E / Playing" in ref!)
    const nick = new PIXI.Text('', new PIXI.TextStyle({
      fontFamily: getHeavyFont(),
      fontSize: 23,
      fontWeight: 'bold',
      fill: 0x1F3B6D,
    }));
    nick.anchor.set(0, 0.5);
    nick.x = 160;
    nick.y = h / 2 - 12;
    row.addChild(nick);
    row.__nickText = nick;

    const sub = new PIXI.Text('', new PIXI.TextStyle({
      fontFamily: getHeavyFont(),
      fontSize: 16,
      fontWeight: 'bold',
      fill: 0x567CC0,
    }));
    sub.anchor.set(0, 0.5);
    sub.x = 160;
    sub.y = h / 2 + 15;
    row.addChild(sub);
    row.__subText = sub;

    // Recessed right-side score capsule + Top-3 gleaming 3D Gift Box (1:1 Parking Jam Flow frame_040!)
    const scorePillW = 138;
    const scorePillH = 40;
    const scorePillX = w - scorePillW - 76;
    const scorePillY = Math.round((h - scorePillH) / 2) - 1;

    const scorePillBg = new PIXI.Graphics();
    this._drawScorePillBg(scorePillBg, scorePillX, scorePillY, scorePillW, scorePillH, false);
    row.addChild(scorePillBg);
    row.__scorePillBg = scorePillBg;

    const starIcon = new PIXI.Sprite(this._crownTexture || PIXI.Texture.EMPTY);
    starIcon.anchor.set(0.5, 0.5);
    starIcon.x = scorePillX + 12;
    starIcon.y = h / 2 - 1;
    starIcon.width = 34;
    starIcon.height = 34;
    row.addChild(starIcon);
    if (!this._crownTexture) {
      void loadImageTexture(`${UI_PREFIX}icon_crown_3d.png`).then((tex) => {
        if (tex) {
          this._crownTexture = tex;
          if (!starIcon.destroyed) starIcon.texture = tex;
        }
      });
    }

    const valueT = new PIXI.Text('', new PIXI.TextStyle({
      fontFamily: getHeavyFont(),
      fontSize: 22,
      fontWeight: 'bold',
      fill: 0x2B4675,
    }));
    valueT.anchor.set(0.5, 0.5);
    valueT.x = scorePillX + scorePillW / 2 + 14;
    valueT.y = h / 2 - 1;
    row.addChild(valueT);
    row.__valueText = valueT;

    const crownBadge = new PIXI.Container();
    crownBadge.position.set(w - 42, h / 2 - 1);
    crownBadge.visible = false;
    const cbBg = new PIXI.Graphics();
    crownBadge.addChild(cbBg);
    const cbTxt = new PIXI.Text('', new PIXI.TextStyle({
      fontFamily: getHeavyFont(), fontSize: 15, fontWeight: 'bold', fill: 0xFFFFFF,
    }));
    cbTxt.anchor.set(0.5);
    crownBadge.addChild(cbTxt);
    row.addChild(crownBadge);
    row.__crownBadge = crownBadge;
    row.__crownBadgeBg = cbBg;
    row.__crownBadgeTxt = cbTxt;

    return row;
  }

  private _drawScorePillBg(g: PIXI.Graphics, x: number, y: number, w: number, h: number, isMe: boolean): void {
    g.clear();
    g.beginFill(isMe ? 0x1E7D0A : 0xD6E3F8, isMe ? 0.42 : 0.92);
    g.drawRoundedRect(x, y, w, h, h / 2);
    g.endFill();
  }

  private _updateRankRowContent(
    row: RankRowView,
    entry: WorldEntry,
    mode: ModeTab,
    W: number,
  ): void {
    const w = W - LIST_PADDING_X * 2;
    const h = ROW_HEIGHT;
    const isMe = !!entry.isMe;
    const rank = entry.rank;
    const isTop3 = rank >= 1 && rank <= 3;

    if (row.__lastIsMe !== isMe || row.__lastRank !== rank) {
      row.__lastIsMe = isMe;
      row.__lastRank = rank;
      row.__bgWhite.visible = !isMe;
      row.__bgLime.visible = isMe;

      for (let i = 0; i < 3; i++) {
        row.__shieldSprites[i].visible = rank === i + 1;
      }

      if (isTop3) {
        const strokes = [0x8F4C04, 0x355375, 0x7A3316];
        row.__rankText.style = createCandyTextStyle({
          fontSize: 24,
          fill: '#FFFFFF',
          stroke: strokes[rank - 1],
          strokeThickness: 4.5,
          shadowDistance: 1,
        });
      } else if (isMe) {
        row.__rankText.style = createCandyTextStyle({
          fontSize: 27,
          fill: '#FFFFFF',
          stroke: 0x0E6B20,
          strokeThickness: 4.5,
          shadowDistance: 1,
        });
      } else {
        row.__rankText.style = new PIXI.TextStyle({
          fontFamily: getHeavyFont(),
          fontSize: 27,
          fontWeight: 'bold',
          fill: 0x3E5886,
        });
      }

      if (isMe) {
        row.__nickText.style = createCandyTextStyle({
          fontSize: 23,
          fill: '#FFFFFF',
          stroke: 0x0E6B20,
          strokeThickness: 4,
          shadowDistance: 1,
        });
        row.__subText.style = new PIXI.TextStyle({
          fontFamily: getHeavyFont(),
          fontSize: 16,
          fontWeight: 'bold',
          fill: 0xE6FFD6,
        });
        row.__valueText.style = createCandyTextStyle({
          fontSize: 22,
          fill: '#FFFFFF',
          stroke: 0x0E6B20,
          strokeThickness: 3.5,
          shadowDistance: 1,
        });
      } else {
        row.__nickText.style = new PIXI.TextStyle({
          fontFamily: getHeavyFont(),
          fontSize: 23,
          fontWeight: 'bold',
          fill: 0x1A3D6B,
        });
        row.__subText.style = new PIXI.TextStyle({
          fontFamily: getHeavyFont(),
          fontSize: 16,
          fontWeight: 'bold',
          fill: 0x4E7299,
        });
        row.__valueText.style = new PIXI.TextStyle({
          fontFamily: getHeavyFont(),
          fontSize: 22,
          fontWeight: 'bold',
          fill: 0x2B4675,
        });
      }

      const scorePillW = 138;
      const scorePillH = 40;
      const scorePillX = w - scorePillW - 76;
      const scorePillY = Math.round((h - scorePillH) / 2) - 1;
      this._drawScorePillBg(row.__scorePillBg, scorePillX, scorePillY, scorePillW, scorePillH, isMe);
      row.__crownBadge.visible = isTop3;
      if (isTop3) {
        const badgeColors = [0xF59E0B, 0x64748B, 0xC26234];
        const badgeLabels = ['冠军', '亚军', '季军'];
        row.__crownBadgeBg.clear();
        row.__crownBadgeBg.lineStyle(2, 0xFFFFFF, 0.96);
        row.__crownBadgeBg.beginFill(badgeColors[rank - 1], 1);
        row.__crownBadgeBg.drawRoundedRect(-28, -14, 56, 28, 14);
        row.__crownBadgeBg.endFill();
        row.__crownBadgeTxt.text = badgeLabels[rank - 1];
      }
    }

    const rankStr = String(rank);
    if (row.__rankText.text !== rankStr) row.__rankText.text = rankStr;

    const nickname = this._truncateNickname(resolveDisplayNickname(entry.nickname, entry.userId));
    if (row.__lastNick !== nickname) {
      row.__lastNick = nickname;
      row.__nickText.text = nickname;
    }

    const subText = isMe
      ? `${ToyCollectionManager.currentTitle} · 图鉴${ToyCollectionManager.ownedCount}/${ToyCollectionManager.totalCount}`
      : mode === 'level'
        ? (rank <= 3 ? '荣耀三甲' : '闯关玩家')
        : (rank <= 3 ? '经典王者' : '经典玩家');
    if (row.__lastSub !== subText) {
      row.__lastSub = subText;
      row.__subText.text = subText;
    }

    const avatarKey = `${entry.avatarUrl || ''}|${entry.userId || 'rank'}|${isMe ? 1 : 0}`;
    if (row.__lastAvatarKey !== avatarKey) {
      row.__lastAvatarKey = avatarKey;
      const seq = ++row.__avatarSeq;
      const sprite = row.__avatarSprite;
      const borderCol = isMe ? 0xFFFDF0 : 0xD7E4F8;
      const initTex = resolveRoundedAvatarTexture(
        entry.avatarUrl,
        entry.userId,
        ROW_AVATAR_SIZE,
        borderCol,
        (finalTex) => {
          if (sprite.destroyed || row.__avatarSeq !== seq) return;
          sprite.texture = finalTex;
        },
      );
      sprite.texture = initTex || PIXI.Texture.EMPTY;
    }

    const valueText = mode === 'classic'
      ? `${(entry as LeaderboardClassicEntry).bestScore}`
      : `${this._clearedOf(entry as LeaderboardLevelEntry)} 关`;
    if (row.__lastValue !== valueText) {
      row.__lastValue = valueText;
      row.__valueText.text = valueText;
    }
  }

  // ─── Bottom Floating Indigo "我的排名" Dock ──────────

  private _createMeBar(W: number): PIXI.Container {
    const bar = new PIXI.Container();
    const padX = 32;
    const barW = W - padX * 2;
    const barH = 84;

    const sh = new PIXI.Graphics();
    sh.beginFill(0x0E2257, 0.34);
    sh.drawRoundedRect(padX + 4, 8, barW - 8, barH - 2, barH / 2);
    sh.endFill();
    bar.addChild(sh);

    const pill = workshopSurface('jade', barW, barH);
    pill.x = padX;
    pill.y = 0;
    bar.addChild(pill);

    this._meBarRankText = new PIXI.Text('', createCandyTextStyle({
      fontSize: 24,
      fill: '#FFFFFF',
      stroke: 0x0E6B20,
      strokeThickness: 4.5,
      shadowDistance: 1.5,
    }));
    this._meBarRankText.anchor.set(0.5, 0.5);
    this._meBarRankText.x = padX + 70;
    this._meBarRankText.y = barH / 2 - 1;
    bar.addChild(this._meBarRankText);

    this._meBarAvatarSprite = new PIXI.Sprite();
    this._meBarAvatarSprite.width = 56;
    this._meBarAvatarSprite.height = 56;
    this._meBarAvatarSprite.x = padX + 132;
    this._meBarAvatarSprite.y = Math.round((barH - 56) / 2) - 1;
    bar.addChild(this._meBarAvatarSprite);

    this._meBarNameText = new PIXI.Text('', createCandyTextStyle({
      fontSize: 23,
      fill: '#FFFFFF',
      stroke: 0x0E6B20,
      strokeThickness: 4,
      shadowDistance: 1,
    }));
    this._meBarNameText.anchor.set(0, 0.5);
    this._meBarNameText.x = padX + 202;
    this._meBarNameText.y = barH / 2 - 1;
    bar.addChild(this._meBarNameText);

    // Recessed right score capsule matching the list rows!
    const scoreW = 160;
    const scoreH = 42;
    const scoreX = padX + barW - scoreW - 22;
    const scoreY = Math.round((barH - scoreH) / 2) - 1;
    const scoreBg = new PIXI.Graphics();
    scoreBg.beginFill(0x0D6320, 0.38);
    scoreBg.drawRoundedRect(scoreX, scoreY, scoreW, scoreH, scoreH / 2);
    scoreBg.endFill();
    bar.addChild(scoreBg);

    const starHolder = new PIXI.Container();
    starHolder.x = scoreX + 12;
    starHolder.y = barH / 2 - 1;
    bar.addChild(starHolder);
    addImageSprite(starHolder, `${UI_PREFIX}icon_crown_3d.png`, (sp) => {
      sp.anchor.set(0.5);
      sp.width = 34;
      sp.height = 34;
    });

    this._meBarScoreText = new PIXI.Text('', createCandyTextStyle({
      fontSize: 23,
      fill: '#FFFFFF',
      stroke: 0x0E6B20,
      strokeThickness: 4,
      shadowDistance: 1,
    }));
    this._meBarScoreText.anchor.set(0.5, 0.5);
    this._meBarScoreText.x = scoreX + scoreW / 2 + 12;
    this._meBarScoreText.y = barH / 2 - 1;
    bar.addChild(this._meBarScoreText);

    return bar;
  }

  private _refreshMeBar(): void {
    if (!this._meBarRankText || !this._meBarNameText || !this._meBarScoreText || !this._meBarAvatarSprite) return;
    const profile = UserProfileManager.profile;
    const meUserId = BackendService.userId || UserProfileManager.userId || 'local';
    const data = this._modeTab === 'classic' ? this._classicData : this._levelData;
    const displayUserId = (this._scopeTab === 'world' && data?.me?.userId) ? data.me.userId : meUserId;
    const displayAvatarUrl = (this._scopeTab === 'world' && data?.me?.avatarUrl) ? data.me.avatarUrl : profile.avatarUrl;
    const avatarKey = `${displayAvatarUrl}|${displayUserId}`;
    if (this._meBarAvatarKey !== avatarKey) {
      this._meBarAvatarKey = avatarKey;
      const tex = resolveRoundedAvatarTexture(displayAvatarUrl, displayUserId, 56, 0xFFFFFF, (finalTex) => {
        if (!this._meBarAvatarSprite.destroyed) this._meBarAvatarSprite.texture = finalTex;
      });
      if (tex) this._meBarAvatarSprite.texture = tex;
    }

    if (this._scopeTab === 'friends') {
      const localValue = this._localFallbackValue();
      this._meBarRankText.text = '好友榜';
      this._meBarNameText.text = this._truncateNickname(resolveDisplayNickname(profile.nickname, meUserId));
      this._meBarScoreText.text = Platform.supportsOpenData
        ? this._modeTab === 'classic' ? `${localValue} 分` : `${localValue} 关`
        : '不可用';
      return;
    }

    if (!data || !data.me) {
      const localValue = this._localFallbackValue();
      this._meBarRankText.text = '未上榜';
      this._meBarNameText.text = this._truncateNickname(resolveDisplayNickname(profile.nickname, meUserId));
      this._meBarScoreText.text = this._modeTab === 'classic' ? `${localValue} 分` : `${localValue} 关`;
      return;
    }
    const me = data.me;
    if (this._modeTab === 'classic') {
      const cm = me as LeaderboardClassicEntry;
      this._meBarRankText.text = `第 ${cm.rank} 名`;
      this._meBarNameText.text = this._truncateNickname(
        resolveDisplayNickname(profile.nickname || cm.nickname, cm.userId || meUserId),
      );
      this._meBarScoreText.text = `${cm.bestScore} 分`;
    } else {
      const lm = me as LeaderboardLevelEntry;
      this._meBarRankText.text = `第 ${lm.rank} 名`;
      this._meBarNameText.text = this._truncateNickname(
        resolveDisplayNickname(profile.nickname || lm.nickname, lm.userId || meUserId),
      );
      this._meBarScoreText.text = `${this._clearedOf(lm)} 关`;
    }
  }

  // ─── Friend board (sharedCanvas) ────────────────────────────

  private _renderFriendList(): void {
    const W = Game.logicWidth;
    if (!Platform.supportsOpenData) {
      this._listArea.addChild(this._renderEmpty('当前环境不支持好友榜\n请在微信小游戏中体验', W, this._wellTopY + 80));
      return;
    }

    const sharedCanvas = Platform.getSharedCanvas();
    if (!sharedCanvas) {
      this._listArea.addChild(this._renderEmpty('正在加载好友榜...', W, this._wellTopY + 80));
      return;
    }

    const area = this._listAreaRect;
    const listW = area.w;
    const listH = area.h;
    this._friendListWidth = listW;

    const pixelRatio = 2;
    const physW = Math.max(1, Math.round(listW * pixelRatio));
    const physH = Math.max(1, Math.round(listH * pixelRatio));
    try {
      const sc: any = sharedCanvas;
      if (sc.width !== physW) sc.width = physW;
      if (sc.height !== physH) sc.height = physH;
    } catch (error) {
      console.warn('[RankDiag] resize sharedCanvas failed', error);
    }
    this._postFriendRender();

    if (Game.canCompositeOpenDataOverlay()) {
      const ok = Game.setOpenDataOverlay({
        canvas: sharedCanvas as HTMLCanvasElement & { width: number; height: number },
        x: area.x,
        y: area.y,
        width: listW,
        height: listH,
      });
      if (ok) return;
    }

    try {
      const useWxBind = canBindWxSharedCanvas();
      let baseTexture: PIXI.BaseTexture;
      if (useWxBind) {
        const resource = new WxSharedCanvasResource(
          sharedCanvas as HTMLCanvasElement & { width: number; height: number },
        );
        baseTexture = new PIXI.BaseTexture(resource, {
          mipmap: PIXI.MIPMAP_MODES.OFF,
          scaleMode: PIXI.SCALE_MODES.LINEAR,
          wrapMode: PIXI.WRAP_MODES.CLAMP,
        });
        baseTexture.setRealSize(
          Math.max(1, sharedCanvas.width | 0),
          Math.max(1, sharedCanvas.height | 0),
        );
      } else {
        baseTexture = PIXI.BaseTexture.from(sharedCanvas as any, {
          scaleMode: PIXI.SCALE_MODES.LINEAR,
          resourceOptions: { autoLoad: true },
        });
      }
      this._friendBaseTexture = baseTexture;
      const texture = new PIXI.Texture(baseTexture);
      const sprite = new PIXI.Sprite(texture);
      sprite.x = area.x;
      sprite.y = area.y;

      const applyDisplayScale = () => {
        const cw = sharedCanvas.width || W;
        const ch = sharedCanvas.height || 0;
        if (cw <= 0 || ch <= 0) return;
        const s = listW / cw;
        const rect = new PIXI.Rectangle(0, 0, cw, ch);
        const tex = sprite.texture as PIXI.Texture & {
          frame?: PIXI.Rectangle;
          orig?: PIXI.Rectangle;
          trim?: PIXI.Rectangle | null;
          updateUvs?: () => void;
        };
        tex.frame = rect;
        tex.orig = rect;
        (tex as { trim?: PIXI.Rectangle | null }).trim = null;
        tex.updateUvs?.();
        sprite.scale.set(s, s);
      };
      applyDisplayScale();

      this._listArea.addChild(sprite);
      this._friendCanvasSprite = sprite;

      const ticker = (_dt: number) => {
        try { baseTexture.update(); } catch {}
        applyDisplayScale();
      };
      this._friendTickerCb = ticker;
      Game.ticker.add(ticker);
    } catch (error) {
      console.warn('[RankScene] sharedCanvas sprite failed', error);
      this._listArea.addChild(this._renderEmpty('好友榜渲染失败', W, this._wellTopY + 80));
    }
  }

  private _postFriendRender(): void {
    if (!Platform.supportsOpenData) return;
    Platform.postOpenDataMessage({
      type: 'render',
      tab: this._modeTab,
      listWidth: Math.round(this._friendListWidth),
      rowHeight: ROW_HEIGHT,
      scrollY: Math.round(this._friendScrollY),
    });
  }

  private _teardownFriendCanvas(): void {
    try { Game.clearOpenDataOverlay(); } catch {}
    if (this._friendTickerCb) {
      try { Game.ticker.remove(this._friendTickerCb); } catch {}
      this._friendTickerCb = null;
    }
    if (this._friendCanvasSprite) {
      try {
        this._friendCanvasSprite.parent?.removeChild(this._friendCanvasSprite);
        this._friendCanvasSprite.destroy({ children: true, texture: false });
      } catch {}
      this._friendCanvasSprite = null;
    }
    if (this._friendBaseTexture) {
      try { this._friendBaseTexture.destroy(); } catch {}
      this._friendBaseTexture = null;
    }
  }

  // ─── Native touch handlers ──────────────────────────────────

  private _installNativeTouchHandlers(): void {
    if (this._nativeTouchBound) return;
    const api = Platform.api;
    if (!api?.onTouchStart || !api?.onTouchMove || !api?.onTouchEnd) return;
    this._nativeTouchBound = true;
    try {
      api.onTouchStart((event: any) => this._onNativeTouchStart(event));
      api.onTouchMove((event: any) => this._onNativeTouchMove(event));
      api.onTouchEnd(() => this._onNativeTouchEnd());
      api.onTouchCancel?.(() => this._onNativeTouchEnd());
    } catch (error) {
      console.warn('[RankScene] install native touch handlers failed', error);
    }
  }

  private _firstTouch(event: any): { clientX: number; clientY: number } | null {
    const touches = event?.touches || event?.changedTouches;
    const t = touches && touches[0];
    if (!t || !Number.isFinite(t.clientX) || !Number.isFinite(t.clientY)) return null;
    return { clientX: t.clientX, clientY: t.clientY };
  }

  private _touchToDesign(touch: { clientX: number; clientY: number }): { x: number; y: number } {
    const dpr = Math.max(1, Game.dpr || 1);
    const scale = Math.max(0.0001, Game.scale || 1);
    return {
      x: (touch.clientX * dpr) / scale,
      y: (touch.clientY * dpr) / scale,
    };
  }

  private _onNativeTouchStart(event: any): void {
    if (!this._sceneActive) return;
    const touch = this._firstTouch(event);
    if (!touch) return;
    const p = this._touchToDesign(touch);
    const area = this._listAreaRect;
    if (p.x < area.x || p.x > area.x + area.w || p.y < area.y || p.y > area.y + area.h) {
      return;
    }
    this._dragKind = this._scopeTab;
    this._dragStartY = p.y;
    this._dragStartScrollY = this._scopeTab === 'friends' ? this._friendScrollY : this._worldScrollY;
    this._dragMoved = false;
  }

  private _onNativeTouchMove(event: any): void {
    if (!this._sceneActive || !this._dragKind) return;
    const touch = this._firstTouch(event);
    if (!touch) return;
    this._pendingDragY = this._touchToDesign(touch).y;
  }

  private _commitPendingDrag(): void {
    if (this._pendingDragY == null || !this._dragKind) {
      this._pendingDragY = null;
      return;
    }
    const currentY = this._pendingDragY;
    this._pendingDragY = null;
    const dy = currentY - this._dragStartY;
    if (Math.abs(dy) > 3) this._dragMoved = true;

    if (this._dragKind === 'friends') {
      this._friendScrollY = Math.min(0, this._dragStartScrollY + dy);
      this._postFriendRender();
      return;
    }

    if (!this._worldListContent) return;
    const area = this._listAreaRect;
    const listPaddingTop = 10;
    const listH = Math.max(80, area.h - listPaddingTop * 2);
    this._worldScrollY = this._clampScrollY(this._dragStartScrollY + dy, this._worldListRecords.length, listH);
    this._worldListContent.y = area.y + listPaddingTop + this._worldScrollY;
    this._renderWorldVisibleRows(listH);
  }

  private _onNativeTouchEnd(): void {
    this._dragKind = null;
    this._dragMoved = false;
    this._pendingDragY = null;
  }

  // ─── WeChat Profile Authorization CTA (Modern Baked Pill!) ──

  private _refreshWxProfileCta(): void {
    if (!this._sceneActive) return;
    const needCta = !UserProfileManager.isAuthorized && Platform.isWechat;
    if (!needCta) {
      this._removeWxProfileCta();
      this._destroyWxProfileNativeBtn();
      return;
    }
    if (!this._wxCtaContainer) {
      this._wxCtaContainer = this._createWxProfileCta(Game.logicWidth);
      const cta = this._wxCtaContainer;
      cta.x = Game.logicWidth / 2;
      cta.y = this._meBar.y - 42;
      this.container.addChild(cta);
      this._applyWxProfileCtaRect(cta);
      this._recalcListAreaRect();
    } else {
      this._syncWxProfileNativeBtn();
    }
  }

  private _removeWxProfileCta(): void {
    if (this._wxCtaContainer) {
      try { this._wxCtaContainer.destroy({ children: true }); } catch {}
      this._wxCtaContainer = null;
      this._recalcListAreaRect();
    }
    this._wxCtaBtnRect = { x: 0, y: 0, w: 0, h: 0 };
  }

  private _createWxProfileCta(W: number): PIXI.Container {
    const root = new PIXI.Container();
    const w = W - 64;
    const h = 62;

    const bg = createPillSliceBox(`${UI_PREFIX}ui_pill_row_white.png`, w, h, 0xF4F8FF);
    bg.x = -w / 2;
    bg.y = -h / 2;
    root.addChild(bg);

    const label = new PIXI.Text('授权微信头像与昵称，荣耀登榜!', new PIXI.TextStyle({
      fontSize: 22,
      fill: 0x1A3D6B,
      fontFamily: getHeavyFont(),
      fontWeight: 'bold',
    }));
    label.anchor.set(0, 0.5);
    label.position.set(-w / 2 + 28, -1);
    root.addChild(label);

    const btnW = 122;
    const btnH = 44;
    const btnCenterX = w / 2 - btnW / 2 - 14;
    const btnBg = workshopSurface('jade', btnW, btnH);
    btnBg.x = btnCenterX - btnW / 2;
    btnBg.y = -btnH / 2;
    root.addChild(btnBg);

    const btnLabel = new PIXI.Text('授权', createCandyTextStyle({
      fontSize: 21,
      fill: '#FFFFFF',
      stroke: 0x0E6B20,
      strokeThickness: 4,
      shadowDistance: 1,
    }));
    btnLabel.anchor.set(0.5);
    btnLabel.position.set(btnCenterX, -1);
    root.addChild(btnLabel);

    (root as any)._authBtnLocalX = btnCenterX;
    (root as any)._authBtnW = btnW;
    (root as any)._authBtnH = btnH;
    return root;
  }

  private _applyWxProfileCtaRect(cta: PIXI.Container): void {
    const btnCenterX = (cta as any)._authBtnLocalX as number;
    const btnW = (cta as any)._authBtnW as number;
    const btnH = (cta as any)._authBtnH as number;
    if (!Number.isFinite(btnCenterX) || !Number.isFinite(btnW) || !Number.isFinite(btnH)) return;
    const global = cta.toGlobal(new PIXI.Point(btnCenterX, 0));
    const stageScale = Math.max(0.0001, Game.scale || 1);
    const designX = global.x / stageScale;
    const designY = global.y / stageScale;
    this._wxCtaBtnRect = {
      x: designX - btnW / 2,
      y: designY - btnH / 2,
      w: btnW,
      h: btnH,
    };
    this._syncWxProfileNativeBtn();
  }

  private _syncWxProfileNativeBtn(): void {
    const api = Platform.api;
    if (!api?.createUserInfoButton) return;
    const rect = this._wxCtaBtnRect;
    if (!rect.w || !rect.h) {
      this._destroyWxProfileNativeBtn();
      return;
    }
    const dpr = Math.max(1, Game.dpr || 1);
    const scale = Math.max(0.0001, Game.scale || 1);
    const cssLeft = Math.round((rect.x * scale) / dpr);
    const cssTop = Math.round((rect.y * scale) / dpr);
    const cssW = Math.max(1, Math.round((rect.w * scale) / dpr));
    const cssH = Math.max(1, Math.round((rect.h * scale) / dpr));

    if (!this._wxCtaNativeBtn) {
      try {
        this._wxCtaLastCss = { left: cssLeft, top: cssTop, width: cssW, height: cssH };
        const btn = api.createUserInfoButton({
          type: 'text',
          text: ' ',
          style: {
            left: cssLeft,
            top: cssTop,
            width: cssW,
            height: cssH,
            backgroundColor: 'rgba(0,0,0,0)',
            borderColor: 'rgba(0,0,0,0)',
            borderWidth: 0,
            borderRadius: Math.round(cssH / 2),
            color: 'rgba(0,0,0,0)',
            fontSize: 12,
            textAlign: 'center',
            lineHeight: cssH,
          },
          withCredentials: false,
        });
        if (!btn) return;
        this._wxCtaNativeBtn = btn;
        btn.onTap?.((res: any) => this._handleWxProfileTap(res));
        btn.show?.();
      } catch (error) {
        console.warn('[RankScene] createUserInfoButton failed', error);
      }
      return;
    }

    const last = this._wxCtaLastCss;
    if (last && last.left === cssLeft && last.top === cssTop && last.width === cssW && last.height === cssH) {
      return;
    }
    try {
      this._wxCtaLastCss = { left: cssLeft, top: cssTop, width: cssW, height: cssH };
      Object.assign(this._wxCtaNativeBtn.style, {
        left: cssLeft,
        top: cssTop,
        width: cssW,
        height: cssH,
        lineHeight: cssH,
        borderRadius: Math.round(cssH / 2),
      });
    } catch (error) {
      console.warn('[RankScene] sync wxCtaBtn style failed', error);
    }
  }

  private _destroyWxProfileNativeBtn(): void {
    this._wxCtaLastCss = null;
    if (!this._wxCtaNativeBtn) return;
    try { this._wxCtaNativeBtn.hide?.(); } catch {}
    try { this._wxCtaNativeBtn.destroy?.(); } catch {}
    this._wxCtaNativeBtn = null;
  }

  private async _handleWxProfileTap(res: any): Promise<void> {
    const errMsg = String(res?.errMsg || '');
    const info = res?.userInfo;
    if (errMsg.includes('no privacy api permission') || res?.err_code === -12034) {
      Platform.showToast('隐私协议未配置');
      return;
    }
    if (errMsg.includes('fail') && errMsg.includes('deny')) {
      Platform.showToast('已取消授权');
      return;
    }
    const nick = String(info?.nickName || '').trim();
    const avatar = String(info?.avatarUrl || '').trim();
    if (!nick && !avatar) {
      Platform.showToast('微信限制，未获取到真实昵称');
      return;
    }
    try {
      await UserProfileManager.updateProfile(nick, avatar);
      await LeaderboardManager.resyncAuthorizedProfile();
    } catch (error) {
      console.warn('[RankScene] apply wxProfile failed', error);
    }
    Platform.showToast('已带微信昵称上榜');
    void this._loadInitialData(true);
  }

  // ─── Data Loading ──────────────────────────────────────────

  private _localFallbackValue(): number {
    return this._modeTab === 'classic' ? this._localClassicScore() : this._localLevelStars();
  }

  private _localClassicScore(): number {
    const raw = PersistService.readRaw(BEST_SCORE_KEY);
    const v = Number(raw || 0);
    return Number.isFinite(v) && v > 0 ? Math.floor(v) : 0;
  }

  private _clearedOf(entry: LeaderboardLevelEntry): number {
    if (typeof entry.clearedLevels === 'number' && Number.isFinite(entry.clearedLevels)) {
      return Math.max(0, Math.floor(entry.clearedLevels));
    }
    return Math.max(0, Math.floor(Number(entry.maxUnlocked || 1)) - 1);
  }

  private _localLevelStars(): number {
    return LevelManager.clearedCount;
  }

  private async _loadInitialData(force = false): Promise<void> {
    this._loading = true;
    this._renderList();
    try {
      await this._syncLocalProgressToLeaderboard();
      if (UserProfileManager.isAuthorized) {
        await LeaderboardManager.resyncAuthorizedProfile();
      }
      const [classic, level] = await Promise.all([
        LeaderboardManager.fetchClassicWorld(force),
        LeaderboardManager.fetchLevelWorld(force),
      ]);
      this._classicData = this._patchWorldWithLocalProfile(this._withLocalClassicMe(classic));
      this._levelData = this._patchWorldWithLocalProfile(this._withLocalLevelMe(level));
    } catch (error) {
      console.warn('[RankScene] load failed', error);
    } finally {
      this._loading = false;
      this._renderList();
      this._refreshMeBar();
    }
  }

  private async _syncLocalProgressToLeaderboard(): Promise<boolean> {
    const classicScore = this._localClassicScore();
    const totalStars = this._localLevelStars();
    const totalScore = LevelManager.getTotalBestScore();

    const tasks: Promise<void>[] = [];
    if (classicScore > 0) {
      tasks.push(LeaderboardManager.submitClassicScore(classicScore));
    }
    if (totalStars > 0 || totalScore > 0) {
      tasks.push(LeaderboardManager.submitLevelProgress({
        totalStars,
        totalScore,
        maxUnlocked: LevelManager.maxUnlocked,
      }));
    }
    if (tasks.length > 0) {
      await Promise.all(tasks);
      return true;
    }
    return false;
  }

  private _myUserId(): string {
    return BackendService.userId || UserProfileManager.userId || '';
  }

  private _isMyEntry(userId: string, isMe: boolean): boolean {
    const myId = this._myUserId();
    return isMe || (!!myId && userId === myId);
  }

  private _patchWorldWithLocalProfile<T extends WorldEntry>(
    data: LeaderboardWorldResult<T>,
  ): LeaderboardWorldResult<T> {
    if (!UserProfileManager.isAuthorized) return data;
    const patchOne = (entry: T): T => {
      if (!this._isMyEntry(entry.userId, entry.isMe)) return entry;
      const meUserId = this._myUserId();
      return {
        ...entry,
        nickname: UserProfileManager.profile.nickname || resolveDisplayNickname(entry.nickname, meUserId),
        avatarUrl: UserProfileManager.avatarUrl,
      };
    };
    return {
      ...data,
      items: data.items.map(patchOne),
      me: data.me ? patchOne(data.me) : data.me,
    };
  }

  private _withLocalClassicMe(
    data: LeaderboardWorldResult<LeaderboardClassicEntry>,
  ): LeaderboardWorldResult<LeaderboardClassicEntry> {
    if (data.fetch && data.fetch.ok === false) return data;
    if (data.me) return data;
    const bestScore = this._localClassicScore();
    if (bestScore <= 0) return data;

    const profile = UserProfileManager.profile;
    const meUserId = BackendService.userId || UserProfileManager.userId || 'local';
    const higherCount = data.items.filter((item) => item.bestScore > bestScore).length;
    const me: LeaderboardClassicEntry = {
      rank: higherCount + 1,
      isMe: true,
      userId: meUserId,
      nickname: UserProfileManager.isAuthorized
        ? (profile.nickname || resolveDisplayNickname('', meUserId))
        : resolveDisplayNickname(profile.nickname, meUserId),
      avatarUrl: UserProfileManager.avatarUrl,
      bestScore,
      updatedAt: Date.now(),
    };

    const items = data.items
      .filter((item) => !item.isMe)
      .concat(me)
      .sort((a, b) => b.bestScore - a.bestScore || a.updatedAt - b.updatedAt)
      .map((item, idx) => ({ ...item, rank: idx + 1 }));
    const mergedMe = items.find((item) => item.isMe) || me;
    return { ...data, items, me: mergedMe, total: Math.max(data.total, items.length) };
  }

  private _withLocalLevelMe(
    data: LeaderboardWorldResult<LeaderboardLevelEntry>,
  ): LeaderboardWorldResult<LeaderboardLevelEntry> {
    if (data.fetch && data.fetch.ok === false) return data;
    if (data.me) return data;
    const totalStars = this._localLevelStars();
    const totalScore = LevelManager.getTotalBestScore();
    if (totalStars <= 0 && totalScore <= 0) return data;

    const profile = UserProfileManager.profile;
    const meUserId = BackendService.userId || UserProfileManager.userId || 'local';
    const me: LeaderboardLevelEntry = {
      rank: 1,
      isMe: true,
      userId: meUserId,
      nickname: UserProfileManager.isAuthorized
        ? (profile.nickname || resolveDisplayNickname('', meUserId))
        : resolveDisplayNickname(profile.nickname, meUserId),
      avatarUrl: UserProfileManager.avatarUrl,
      clearedLevels: totalStars,
      totalStars,
      totalScore,
      maxUnlocked: LevelManager.maxUnlocked,
      updatedAt: Date.now(),
    };

    const items = data.items
      .filter((item) => !item.isMe)
      .concat(me)
      .sort((a, b) => this._clearedOf(b) - this._clearedOf(a) || b.totalScore - a.totalScore || a.updatedAt - b.updatedAt)
      .map((item, idx) => ({ ...item, rank: idx + 1 }));
    const mergedMe = items.find((item) => item.isMe) || me;
    return { ...data, items, me: mergedMe, total: Math.max(data.total, items.length) };
  }

  // ─── Helpers ───────────────────────────────────────────────

  private _renderEmpty(message: string, W: number, y: number): PIXI.Container {
    const c = new PIXI.Container();
    const text = new PIXI.Text(message, new PIXI.TextStyle({
      fontSize: 22,
      fill: 0xE6F0FF,
      fontFamily: getHeavyFont(),
      fontWeight: 'bold',
      align: 'center',
      lineHeight: 34,
    }));
    text.anchor.set(0.5, 0);
    text.x = W / 2;
    text.y = y;
    c.addChild(text);
    return c;
  }

  private _preloadRankAssets(): void {
    for (const path of RANK_PRELOAD_ASSETS) void loadImageTexture(path);
    void Promise.all([
      loadImageTexture(`${UI_PREFIX}shield_1_gold.png`),
      loadImageTexture(`${UI_PREFIX}shield_2_silver.png`),
      loadImageTexture(`${UI_PREFIX}shield_3_bronze.png`),
    ]).then(([s1, s2, s3]) => {
      this._shieldTextures = [s1, s2, s3];
    });
  }

  private _truncateNickname(name: string): string {
    const s = String(name || '').trim();
    if (s.length <= 8) return s;
    return s.slice(0, 8) + '...';
  }

  private _truncatePodiumName(name: string, maxLen: number): string {
    const s = String(name || '').trim();
    if (s.length <= maxLen) return s;
    return s.slice(0, maxLen) + '…';
  }

  private _createBackButton(): PIXI.Container {
    return counterNav('back', () => {
      SceneManager.switchTo('home');
    });
  }
}
