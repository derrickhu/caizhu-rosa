import * as PIXI from 'pixi.js';
import { Game } from '@/core/Game';
import { SceneManager, type Scene } from '@/core/SceneManager';
import { Platform } from '@/core/PlatformService';
import { SkinManager } from '@/managers/SkinManager';
import { createBgSprite } from '@/utils/bgHelper';
import { loadImageTexture } from '@/utils/imageTexture';
import { getOrbSkinPreviewTexture, refreshOrbTextures } from '@/utils/orbLoader';
import { getUiIconTexture } from '@/utils/iconLoader';
import type { SkinCategory, SkinDef, OrbSkinDef, BackgroundSkinDef } from '@/config/SkinConfig';
import { AudioManager } from '@/core/AudioManager';
import { AUDIO_ASSETS, AUDIO_VOLUME } from '@/config/AudioConfig';
import { createCreamModalPanel, createPillSliceBox } from '@/ui/NineSliceUi';
import { createCandyTextStyle, createCreamTextStyle, getHeavyFont } from '@/utils/fontLoader';

/**
 * Overseas T0 Warm-Wood & Cream Ceramic Theme + 3D Piece Workshop (SkinScene).
 * Supports free mix-and-match across 3D PiecePacks (Blindbox / Crystal Core / Harbor Morph)
 * and full 3D ThemePacks (Toyshop / Oak Tabletop / Sunny Harbor)!
 */
export class SkinScene implements Scene {
  readonly name = 'skin';
  readonly container = new PIXI.Container();

  private _activeTab: SkinCategory = 'orb';
  private _tabContainer!: PIXI.Container;
  private _viewport!: PIXI.Container;
  private _scrollContent!: PIXI.Container;
  private _viewportMask!: PIXI.Graphics;
  private _viewportW = 0;
  private _viewportH = 0;
  private _scrollY = 0;
  private _minScrollY = 0;
  private _dragging = false;
  private _unlockingId: string | null = null;
  private _boundScrollMove!: (e: PIXI.FederatedPointerEvent) => void;
  private _boundScrollUp!: () => void;
  private _scrollDragStartGlobalY = 0;
  private _scrollDragStartScrollY = 0;
  private _wxSkinTouchBound = false;

  constructor() {
    this._boundScrollMove = (e: PIXI.FederatedPointerEvent) => {
      if (!this._dragging) return;
      const dy = (e.global.y - this._scrollDragStartGlobalY) / Game.scale;
      this._scrollY = this._clampScroll(this._scrollDragStartScrollY + dy);
      this._scrollContent.y = this._scrollY;
    };
    this._boundScrollUp = () => {
      this._dragging = false;
    };
  }

  onEnter(): void {
    this.container.removeChildren();
    AudioManager.playBGM(AUDIO_ASSETS.bgmClassic, AUDIO_VOLUME.bgmClassic);
    this._activeTab = 'orb';
    this._scrollY = 0;
    this._unlockingId = null;

    const W = Game.logicWidth;
    const H = Game.logicHeight;
    const theme = SkinManager.getSelectedTheme();
    this.container.eventMode = 'static';
    this.container.hitArea = new PIXI.Rectangle(0, 0, W, H);
    this.container.addChild(createBgSprite(theme.gameBg, W, H, theme.palette.fallbackBg));

    // Subtle soft warm dark scrim behind modal
    const scrim = new PIXI.Graphics();
    scrim.beginFill(0x102832, 0.36);
    scrim.drawRect(0, 0, W, H);
    scrim.endFill();
    this.container.addChild(scrim);

    const panelW = Math.min(690, W - 36);
    const panelH = Math.min(1040, H - Math.max(Game.safeTop + 110, 140));
    const panelX = (W - panelW) / 2;
    const panelY = Math.max(Game.safeTop + 76, Math.round((H - panelH) / 2 + 24));

    const modal = createCreamModalPanel({
      width: panelW,
      height: panelH,
      title: '主题与棋子',
      ribbonVariant: 'teal',
    });
    modal.x = W / 2;
    modal.y = panelY + panelH / 2;
    this.container.addChild(modal);

    // Back button top-left
    this._createBackButton(54, Math.max(Game.safeTop + 44, 52));

    // Dual tabs: 3D棋子 × 场景主题
    this._tabContainer = new PIXI.Container();
    this.container.addChild(this._tabContainer);
    this._renderTabs(W, panelY + 56, panelW);

    const viewportX = panelX + 26;
    const viewportY = panelY + 148;
    const viewportW = panelW - 52;
    const viewportH = panelH - 180;
    this._viewportW = viewportW;
    this._viewportH = viewportH;

    this._viewport = new PIXI.Container();
    this._viewport.x = viewportX;
    this._viewport.y = viewportY;
    this.container.addChild(this._viewport);

    this._viewportMask = new PIXI.Graphics();
    this._viewportMask.beginFill(0xFFFFFF);
    this._viewportMask.drawRoundedRect(viewportX, viewportY, viewportW, viewportH, 20);
    this._viewportMask.endFill();
    this._viewportMask.renderable = false;
    this.container.addChild(this._viewportMask);
    this._viewport.mask = this._viewportMask;

    this._scrollContent = new PIXI.Container();
    this._viewport.addChild(this._scrollContent);
    this._enableScroll(viewportW, viewportH);
    this._renderCards(viewportW, viewportH);
    this._registerWxSkinScroll();
  }

  setTab(category: SkinCategory): void {
    if (this._activeTab === category) return;
    this._activeTab = category;
    this._scrollY = 0;
    const W = Game.logicWidth;
    const H = Game.logicHeight;
    const panelW = Math.min(690, W - 36);
    const panelH = Math.min(1040, H - Math.max(Game.safeTop + 110, 140));
    const panelY = Math.max(Game.safeTop + 76, Math.round((H - panelH) / 2 + 24));
    this._renderTabs(W, panelY + 56, panelW);
    this._renderCards(this._viewportW, this._viewportH);
  }

  private _createBackButton(x: number, y: number): void {
    const btn = new PIXI.Container();
    btn.x = x;
    btn.y = y;
    btn.eventMode = 'static';
    btn.cursor = 'pointer';
    btn.hitArea = new PIXI.Circle(0, 0, 40);

    const tex = getUiIconTexture('back');
    if (tex) {
      const sp = new PIXI.Sprite(tex);
      sp.anchor.set(0.5, 0.5);
      sp.width = 74;
      sp.height = 74;
      btn.addChild(sp);
    } else {
      const g = new PIXI.Graphics();
      g.lineStyle(3, 0xFFF7E4, 0.95);
      g.beginFill(0x168A90, 1);
      g.drawCircle(0, 0, 32);
      g.endFill();
      btn.addChild(g);
    }

    btn.on('pointerdown', () => {
      AudioManager.play('button');
      const target = SkinManager.returnScene || 'home';
      SkinManager.returnScene = 'home';
      SceneManager.switchTo(target);
    });
    this.container.addChild(btn);
  }

  private _renderTabs(W: number, y: number, panelW: number): void {
    this._tabContainer.removeChildren();
    const tabW = Math.min(264, Math.round((panelW - 88) / 2));
    const tabH = 68;
    const gap = 22;
    this._createTab('orb', '3D 棋子', W / 2 - tabW - gap / 2, y, tabW, tabH);
    this._createTab('background', '场景主题', W / 2 + gap / 2, y, tabW, tabH);
  }

  private _createTab(category: SkinCategory, label: string, x: number, y: number, w: number, h: number): void {
    const active = this._activeTab === category;
    const tab = new PIXI.Container();
    tab.x = x;
    tab.y = y;
    tab.eventMode = 'static';
    tab.cursor = 'pointer';
    tab.hitArea = new PIXI.RoundedRectangle(0, 0, w, h, h / 2);

    if (active) {
      const pill = createPillSliceBox('subpkg_assets/images/ui/btn_green_9slice.png', w, h, 0x22C55E);
      tab.addChild(pill);
    } else {
      const g = new PIXI.Graphics();
      g.lineStyle(3, 0xD6CAB4, 1);
      g.beginFill(0xEFE6D5, 1);
      g.drawRoundedRect(0, 0, w, h, h / 2);
      g.endFill();
      tab.addChild(g);
    }

    const txt = new PIXI.Text(
      label,
      active
        ? createCandyTextStyle({ fontSize: 28, stroke: 0x0D5417, strokeThickness: 5, shadowDistance: 2 })
        : createCreamTextStyle({ fontSize: 26, fill: 0x7A6652, heavy: true }),
    );
    txt.anchor.set(0.5, 0.5);
    txt.x = w / 2;
    txt.y = h / 2 - (active ? 2 : 0);
    tab.addChild(txt);

    tab.on('pointerdown', () => {
      if (this._activeTab === category) return;
      AudioManager.play('button');
      this._activeTab = category;
      this._scrollY = 0;
      this._renderTabs(Game.logicWidth, y, Math.min(690, Game.logicWidth - 36));
      this._renderCards(this._viewportW, this._viewportH);
    });

    this._tabContainer.addChild(tab);
  }

  private _renderCards(viewportW: number, viewportH: number): void {
    this._scrollContent.removeChildren();
    const skins: readonly SkinDef[] = this._activeTab === 'orb'
      ? SkinManager.getOrbSkins()
      : SkinManager.getBackgroundSkins();

    // Generous 2-column showcase cards for themes & 3D piece packs!
    const cols = this._activeTab === 'background' ? 1 : 2;
    const insetX = 6;
    const innerW = viewportW - insetX * 2;
    const gapX = 16;
    const gapY = 16;
    const cardW = Math.floor((innerW - gapX * (cols - 1)) / cols);
    const cardH = this._activeTab === 'background' ? 236 : 256;

    skins.forEach((skin, idx) => {
      const card = this._createCard(skin, cardW, cardH);
      const col = idx % cols;
      const row = Math.floor(idx / cols);
      card.x = insetX + col * (cardW + gapX);
      card.y = 4 + row * (cardH + gapY);
      this._scrollContent.addChild(card);
    });

    const rows = Math.ceil(skins.length / cols);
    const contentH = rows * cardH + Math.max(0, rows - 1) * gapY;
    this._minScrollY = Math.min(0, viewportH - contentH - 12);
    this._scrollY = this._clampScroll(this._scrollY);
    this._scrollContent.y = this._scrollY;
  }

  private _createCard(skin: SkinDef, w: number, h: number): PIXI.Container {
    const selected = SkinManager.isSelected(skin);
    const unlocked = SkinManager.isUnlocked(skin);

    const card = new PIXI.Container();
    card.eventMode = 'static';
    card.cursor = 'pointer';
    card.hitArea = new PIXI.RoundedRectangle(0, 0, w, h, 24);

    const bg = new PIXI.Graphics();
    bg.lineStyle(selected ? 5 : 3, selected ? 0x22C55E : 0xDECDB2, 1);
    bg.beginFill(selected ? 0xF3FBF4 : 0xFFFDF8, 1);
    bg.drawRoundedRect(0, 0, w, h, 24);
    bg.endFill();
    card.addChild(bg);

    if (skin.category === 'orb') {
      this._drawOrbCardContent(card, skin, w, h, selected, unlocked);
    } else {
      this._drawThemeCardContent(card, skin, w, h, selected, unlocked);
    }

    card.on('pointerdown', this._onScrollPointerDown);
    card.on('pointermove', this._boundScrollMove);
    card.on('pointerup', this._boundScrollUp);
    card.on('pointerupoutside', this._boundScrollUp);
    card.on('pointercancel', this._boundScrollUp);
    card.on('pointertap', () => {
      void this._handleSkinTap(skin);
    });

    this._muteCardSubtreeForHit(card);
    return card;
  }

  private _drawOrbCardContent(
    card: PIXI.Container, skin: OrbSkinDef, w: number, h: number, selected: boolean, unlocked: boolean,
  ): void {
    // Soft turquoise mini-tray showcasing 3 iconic pieces (Red, Yellow, Blue/Green)
    const tray = new PIXI.Graphics();
    tray.beginFill(0xDFF2F0, 1);
    tray.drawRoundedRect(14, 14, w - 28, 112, 18);
    tray.endFill();
    card.addChild(tray);

    const sampleColors = [0, 1, 2];
    const spacing = Math.min(82, (w - 64) / 3);
    const startX = w / 2 - spacing;
    sampleColors.forEach((ci, i) => {
      const tex = getOrbSkinPreviewTexture(skin, ci);
      if (!tex) return;
      const sp = new PIXI.Sprite(tex);
      sp.anchor.set(0.5, 0.5);
      sp.width = 76;
      sp.height = 76;
      sp.x = startX + i * spacing;
      sp.y = 70;
      card.addChild(sp);
    });

    const name = new PIXI.Text(skin.name, createCreamTextStyle({ fontSize: 24, fill: 0x2B3A42, heavy: true }));
    name.anchor.set(0.5, 0);
    name.x = w / 2;
    name.y = 136;
    card.addChild(name);

    const desc = new PIXI.Text(skin.description, createCreamTextStyle({
      fontSize: 15, fill: 0x7A6D5E, heavy: false, wordWrapWidth: w - 24,
    }));
    desc.anchor.set(0.5, 0);
    desc.x = w / 2;
    desc.y = 168;
    card.addChild(desc);

    this._drawStatusPill(card, skin, w / 2, h - 32, Math.min(180, w - 44), selected, unlocked);
  }

  private _drawThemeCardContent(
    card: PIXI.Container, skin: BackgroundSkinDef, w: number, h: number, selected: boolean, unlocked: boolean,
  ): void {
    const pvW = 160;
    const pvH = h - 32;
    const holder = new PIXI.Container();
    holder.x = 16;
    holder.y = 16;
    card.addChild(holder);

    const mask = new PIXI.Graphics();
    mask.beginFill(0xFFFFFF);
    mask.drawRoundedRect(16, 16, pvW, pvH, 18);
    mask.endFill();
    mask.renderable = false;
    card.addChild(mask);
    holder.mask = mask;

    loadImageTexture(skin.previewPath).then((tex) => {
      if (!tex || card.destroyed) return;
      const sc = Math.max(pvW / tex.width, pvH / tex.height);
      const sp = new PIXI.Sprite(tex);
      const isOakGameBg = skin.id === 'oak_tabletop';
      sp.anchor.set(0.5, isOakGameBg ? 0.04 : 0.5);
      sp.x = pvW / 2;
      sp.y = isOakGameBg ? 0 : pvH / 2;
      sp.width = tex.width * sc;
      sp.height = tex.height * sc;
      holder.addChild(sp);
    });

    const rightX = 196;
    const rightW = w - rightX - 20;

    const name = new PIXI.Text(skin.name, createCreamTextStyle({
      fontSize: 30, fill: 0x223944, heavy: true, align: 'left',
    }));
    name.anchor.set(0, 0);
    name.x = rightX;
    name.y = 30;
    card.addChild(name);

    const desc = new PIXI.Text(skin.description, createCreamTextStyle({
      fontSize: 19, fill: 0x6F6254, heavy: false, align: 'left', wordWrapWidth: rightW, lineHeight: 28,
    }));
    desc.anchor.set(0, 0);
    desc.x = rightX;
    desc.y = 76;
    card.addChild(desc);

    this._drawStatusPill(card, skin, rightX + 106, h - 46, 212, selected, unlocked);
  }

  private _drawStatusPill(
    card: PIXI.Container, skin: SkinDef, cx: number, cy: number, pw: number, selected: boolean, unlocked: boolean,
  ): void {
    const isAdLocked = !unlocked && skin.unlock.type === 'ad';
    const ph = 46;
    const label = selected ? '✓ 使用中' : unlocked ? '立即换上' : isAdLocked ? '▶ 看广告解锁' : SkinManager.getUnlockText(skin);

    if (selected || unlocked || isAdLocked) {
      const btnPath = selected
        ? 'subpkg_assets/images/ui/btn_green_9slice.png'
        : unlocked
          ? 'subpkg_assets/images/ui/btn_blue_9slice.png'
          : 'subpkg_assets/images/ui/btn_gold_9slice.png';
      const pill = createPillSliceBox(btnPath, pw, ph, selected ? 0x16A34A : unlocked ? 0x1D8CF8 : 0xF59E0B);
      pill.x = cx - pw / 2;
      pill.y = cy - ph / 2;
      card.addChild(pill);
    } else {
      const g = new PIXI.Graphics();
      g.lineStyle(2, 0xD6C8B0, 1);
      g.beginFill(0xE8DEC8, 1);
      g.drawRoundedRect(cx - pw / 2, cy - ph / 2, pw, ph, ph / 2);
      g.endFill();
      card.addChild(g);
    }

    const t = new PIXI.Text(label, (selected || unlocked || isAdLocked)
      ? createCandyTextStyle({
          fontSize: 19,
          stroke: selected ? 0x0D5417 : unlocked ? 0x0A3E7C : 0x7A3D04,
          strokeThickness: 4,
          shadowDistance: 1.5,
        })
      : createCreamTextStyle({ fontSize: 18, fill: 0x7A6652, heavy: true }));
    t.anchor.set(0.5, 0.5);
    t.x = cx;
    t.y = cy - (selected || unlocked || isAdLocked ? 1 : 0);
    card.addChild(t);
  }

  private _muteCardSubtreeForHit(root: PIXI.Container): void {
    for (const ch of root.children) {
      ch.eventMode = 'none';
      if (ch instanceof PIXI.Container) this._muteCardSubtreeForHit(ch);
    }
  }

  private async _handleSkinTap(skin: SkinDef): Promise<void> {
    if (this._unlockingId) return;

    if (!SkinManager.isUnlocked(skin)) {
      if (skin.unlock.type === 'ad') {
        this._unlockingId = skin.id;
        const unlocked = await SkinManager.unlockByAd(skin.id);
        this._unlockingId = null;
        if (!unlocked) return;
      } else {
        Platform.showToast(SkinManager.getUnlockText(skin));
        return;
      }
    }

    const selected = SkinManager.selectSkin(skin.id);
    if (!selected) return;
    if (skin.category === 'orb') {
      await refreshOrbTextures();
    } else if (skin.category === 'background' && skin.themePack) {
      // Refresh background scene preview smoothly!
      Platform.showToast(`已切换主题：${skin.name}`, 'success');
      this.onEnter();
      this._activeTab = 'background';
      this._renderTabs(Game.logicWidth, Math.max(Game.safeTop + 76, Math.round((Game.logicHeight - Math.min(1040, Game.logicHeight - Math.max(Game.safeTop + 110, 140))) / 2 + 24)) + 56, Math.min(690, Game.logicWidth - 36));
      this._renderCards(this._viewportW, this._viewportH);
      return;
    }
    Platform.showToast(`已换上：${skin.name}`, 'success');
    this._renderCards(this._viewportW, this._viewportH);
  }

  private _onScrollPointerDown = (e: PIXI.FederatedPointerEvent): void => {
    this._dragging = true;
    this._scrollDragStartGlobalY = e.global.y;
    this._scrollDragStartScrollY = this._scrollY;
  };

  private _enableScroll(viewportW: number, viewportH: number): void {
    const vo = this._viewport;
    vo.eventMode = 'static';
    vo.hitArea = new PIXI.Rectangle(0, 0, viewportW, viewportH);
    vo.off('pointerdown', this._onScrollPointerDown);
    vo.off('pointermove', this._boundScrollMove);
    vo.off('pointerup', this._boundScrollUp);
    vo.off('pointerupoutside', this._boundScrollUp);
    vo.off('pointercancel', this._boundScrollUp);
    vo.on('pointerdown', this._onScrollPointerDown);
    vo.on('pointermove', this._boundScrollMove);
    vo.on('pointerup', this._boundScrollUp);
    vo.on('pointerupoutside', this._boundScrollUp);
    vo.on('pointercancel', this._boundScrollUp);
  }

  private _registerWxSkinScroll(): void {
    const api = Platform.api as any;
    if (!Platform.isMinigame || !api?.onTouchMove || this._wxSkinTouchBound) return;
    this._wxSkinTouchBound = true;
    api.onTouchMove(this._onWxTouchMove);
    api.onTouchEnd(this._onWxTouchEnd);
    api.onTouchCancel?.(this._onWxTouchEnd);
  }

  private _unregisterWxSkinScroll(): void {
    const api = Platform.api as any;
    if (!this._wxSkinTouchBound || !api) return;
    this._wxSkinTouchBound = false;
    api.offTouchMove?.(this._onWxTouchMove);
    api.offTouchEnd?.(this._onWxTouchEnd);
    api.offTouchCancel?.(this._onWxTouchEnd);
  }

  private _onWxTouchMove = (e: any): void => {
    if (!this._dragging || !this._scrollContent) return;
    const t = e.changedTouches?.[0] ?? e.touches?.[0];
    if (!t) return;
    const ev = (Game.app?.renderer as any)?.events;
    let y: number;
    if (ev?.mapPositionToPoint) {
      const pt = new PIXI.Point();
      ev.mapPositionToPoint(pt, t.clientX, t.clientY);
      y = pt.y;
    } else {
      const rh = Game.app?.renderer?.height || 1;
      const sh = Game.screenHeight || 1;
      y = t.clientY * (rh / sh);
    }
    const dy = (y - this._scrollDragStartGlobalY) / Game.scale;
    this._scrollY = this._clampScroll(this._scrollDragStartScrollY + dy);
    this._scrollContent.y = this._scrollY;
  };

  private _onWxTouchEnd = (): void => {
    this._boundScrollUp();
  };

  onExit(): void {
    this._dragging = false;
    this._unregisterWxSkinScroll();
    const vo = this._viewport;
    if (vo) {
      vo.off('pointerdown', this._onScrollPointerDown);
      vo.off('pointermove', this._boundScrollMove);
      vo.off('pointerup', this._boundScrollUp);
      vo.off('pointerupoutside', this._boundScrollUp);
      vo.off('pointercancel', this._boundScrollUp);
    }
  }

  private _clampScroll(value: number): number {
    return Math.max(this._minScrollY, Math.min(0, value));
  }
}
