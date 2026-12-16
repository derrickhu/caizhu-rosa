import * as PIXI from 'pixi.js';
import { Game } from '@/core/Game';
import { SceneManager, type Scene } from '@/core/SceneManager';
import { Platform } from '@/core/PlatformService';
import { SkinManager } from '@/managers/SkinManager';
import { createBgSprite } from '@/utils/bgHelper';
import { addImageSprite, loadImageTexture } from '@/utils/imageTexture';
import { getOrbSkinPreviewTexture, refreshOrbTextures } from '@/utils/orbLoader';
import type { SkinCategory, SkinDef, OrbSkinDef, BackgroundSkinDef } from '@/config/SkinConfig';
import { AudioManager } from '@/core/AudioManager';
import { AUDIO_ASSETS, AUDIO_VOLUME } from '@/config/AudioConfig';
import { TweenManager, Ease } from '@/core/TweenManager';
import {
  createCreamModalPanel,
  createModernFloatingCard,
  createPillSliceBox,
} from '@/ui/NineSliceUi';
import { createCandyTextStyle, getHeavyFont } from '@/utils/fontLoader';

const UI = 'subpkg_assets/images/ui/';

/**
 * Modern 2026 Glossy Sky-Blue & Snow-White 3D Theme + Piece Boutique (SkinScene).
 *   - ZERO muddy brown wood frames, ZERO procedural green/beige borders, ZERO low-res 2D legacy marbles!
 *   - Full-width luxurious 3D showcase cards displaying 5 animated floating 3D pieces per pack
 *     and full-framed Pixar theme miniatures!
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
  private _floatSprites: { sp: PIXI.Sprite; baseY: number; phase: number }[] = [];
  private _clock = 0;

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
    this._floatSprites = [];
    this._clock = 0;

    const W = Game.logicWidth;
    const H = Game.logicHeight;
    const theme = SkinManager.getSelectedTheme();
    this.container.eventMode = 'static';
    this.container.hitArea = new PIXI.Rectangle(0, 0, W, H);
    this.container.addChild(createBgSprite(theme.gameBg, W, H, theme.palette.fallbackBg));

    // Velvety royal-indigo dim backdrop
    const scrim = new PIXI.Graphics();
    scrim.beginFill(0x13224A, 0.72);
    scrim.drawRect(0, 0, W, H);
    scrim.endFill();
    this.container.addChild(scrim);

    const panelW = Math.min(686, W - 40);
    const panelH = Math.min(1020, H - Math.max(Game.safeTop + 132, 168));
    const panelX = (W - panelW) / 2;
    const panelY = Math.max(Game.safeTop + 98, Math.round((H - panelH) / 2 + 28));

    const modal = createCreamModalPanel({
      width: panelW,
      height: panelH,
      title: '主题与棋子',
      ribbonVariant: 'violet',
    });
    modal.x = W / 2;
    modal.y = panelY + panelH / 2;
    this.container.addChild(modal);

    // Crisp snow-white 3D Back button top-left
    this._createBackButton(58, Math.max(Game.safeTop + 44, 58));

    // Modern 3D Pill Tabs (Electric-Lime active vs Snow-White idle!)
    this._tabContainer = new PIXI.Container();
    this.container.addChild(this._tabContainer);
    this._renderTabs(W, panelY + 62, panelW);

    const viewportX = panelX + 28;
    const viewportY = panelY + 148;
    const viewportW = panelW - 56;
    const viewportH = panelH - 182;
    this._viewportW = viewportW;
    this._viewportH = viewportH;

    this._viewport = new PIXI.Container();
    this._viewport.x = viewportX;
    this._viewport.y = viewportY;
    this.container.addChild(this._viewport);

    this._viewportMask = new PIXI.Graphics();
    this._viewportMask.beginFill(0xFFFFFF);
    this._viewportMask.drawRoundedRect(viewportX, viewportY, viewportW, viewportH, 24);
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

  update(dt: number): void {
    this._clock += dt;
    for (const item of this._floatSprites) {
      if (item.sp.destroyed) continue;
      item.sp.y = item.baseY + Math.sin(this._clock * 3.0 + item.phase) * 4.5;
    }
  }

  setTab(category: SkinCategory): void {
    if (this._activeTab === category) return;
    this._activeTab = category;
    this._scrollY = 0;
    const W = Game.logicWidth;
    const H = Game.logicHeight;
    const panelW = Math.min(686, W - 40);
    const panelH = Math.min(1020, H - Math.max(Game.safeTop + 132, 168));
    const panelY = Math.max(Game.safeTop + 98, Math.round((H - panelH) / 2 + 28));
    this._renderTabs(W, panelY + 62, panelW);
    this._renderCards(this._viewportW, this._viewportH);
  }

  private _createBackButton(x: number, y: number): void {
    const btn = new PIXI.Container();
    btn.x = x;
    btn.y = y;
    btn.eventMode = 'static';
    btn.cursor = 'pointer';
    btn.hitArea = new PIXI.RoundedRectangle(-38, -38, 76, 76, 18);

    const sh = new PIXI.Graphics();
    sh.beginFill(0x0A1533, 0.28);
    sh.drawRoundedRect(-30, -26, 60, 60, 16);
    sh.endFill();
    btn.addChild(sh);

    const holder = new PIXI.Container();
    btn.addChild(holder);
    addImageSprite(holder, `${UI}btn_back_white_3d.png`, (sp) => {
      sp.anchor.set(0.5);
      sp.width = 70;
      sp.height = 72;
    });

    btn.on('pointerdown', () => {
      AudioManager.play('button');
      TweenManager.to({ target: btn.scale, props: { x: 0.90, y: 0.90 }, duration: 0.07, ease: Ease.easeOutQuad });
    });
    btn.on('pointerup', () => {
      TweenManager.to({ target: btn.scale, props: { x: 1, y: 1 }, duration: 0.14, ease: Ease.easeOutBack });
      const target = SkinManager.returnScene || 'home';
      SkinManager.returnScene = 'home';
      SceneManager.switchTo(target);
    });
    btn.on('pointerupoutside', () => {
      TweenManager.to({ target: btn.scale, props: { x: 1, y: 1 }, duration: 0.14, ease: Ease.easeOutQuad });
    });
    this.container.addChild(btn);
  }

  private _renderTabs(W: number, y: number, panelW: number): void {
    this._tabContainer.removeChildren();
    const tabW = Math.min(260, Math.round((panelW - 96) / 2));
    const tabH = 62;
    const gap = 20;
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

    const pillPath = active ? `${UI}ui_pill_row_lime.png` : `${UI}ui_pill_row_white.png`;
    tab.addChild(createPillSliceBox(pillPath, w, h, active ? 0x45D91A : 0xF3F7FF));

    const txt = new PIXI.Text(
      label,
      active
        ? createCandyTextStyle({ fontSize: 26, fill: '#FFFFFF', stroke: 0x155E09, strokeThickness: 5, shadowDistance: 1.5 })
        : new PIXI.TextStyle({ fontFamily: getHeavyFont(), fontSize: 25, fontWeight: 'bold', fill: 0x35507D }),
    );
    txt.anchor.set(0.5);
    txt.x = w / 2;
    txt.y = h / 2 - 1;
    tab.addChild(txt);

    tab.on('pointerdown', () => {
      if (this._activeTab === category) return;
      AudioManager.play('button');
      this.setTab(category);
    });

    this._tabContainer.addChild(tab);
  }

  private _renderCards(viewportW: number, viewportH: number): void {
    this._scrollContent.removeChildren();
    this._floatSprites = [];
    const skins: readonly SkinDef[] = this._activeTab === 'orb'
      ? SkinManager.getOrbSkins()
      : SkinManager.getBackgroundSkins();

    // Full-width spacious luxury boutique showcase cards for BOTH 3D Piece Packs & 3D Scene Themes!
    const insetX = 8;
    const cardW = viewportW - insetX * 2;
    const cardH = this._activeTab === 'orb' ? 252 : 244;
    const gapY = 18;

    skins.forEach((skin, idx) => {
      const card = this._createCard(skin, cardW, cardH, idx);
      card.x = insetX;
      card.y = 6 + idx * (cardH + gapY);
      this._scrollContent.addChild(card);

      // Subtle staggered entrance wave
      const targetY = card.y;
      card.y = targetY + 24;
      card.alpha = 0;
      TweenManager.to({ target: card, props: { y: targetY, alpha: 1 }, duration: 0.30, delay: idx * 0.06, ease: Ease.easeOutBack });
    });

    const contentH = skins.length * cardH + Math.max(0, skins.length - 1) * gapY;
    this._minScrollY = Math.min(0, viewportH - contentH - 18);
    this._scrollY = this._clampScroll(this._scrollY);
    this._scrollContent.y = this._scrollY;
  }

  private _createCard(skin: SkinDef, w: number, h: number, cardIdx: number): PIXI.Container {
    const selected = SkinManager.isSelected(skin);
    const unlocked = SkinManager.isUnlocked(skin);

    const card = new PIXI.Container();
    card.eventMode = 'static';
    card.cursor = 'pointer';
    card.hitArea = new PIXI.RoundedRectangle(0, 0, w, h, 30);

    // Baked vector-smooth 9-slice 3D Snow-White card shell (ZERO ugly procedural stroke boxes!)
    const shell = createModernFloatingCard(w, h);
    shell.x = w / 2;
    shell.y = h / 2;
    card.addChild(shell);

    // Subtle soft mint glow tint inside selected card (no harsh neon outline)
    if (selected) {
      const tint = new PIXI.Graphics();
      tint.beginFill(0x45D91A, 0.09);
      tint.drawRoundedRect(10, 10, w - 20, h - 22, 24);
      tint.endFill();
      card.addChild(tint);
    }

    if (skin.category === 'orb') {
      this._drawOrbCardContent(card, skin, w, h, selected, unlocked, cardIdx);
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
    card: PIXI.Container, skin: OrbSkinDef, w: number, h: number, selected: boolean, unlocked: boolean, cardIdx: number,
  ): void {
    // Clean soft sky-blue recessed gallery tray showcasing 5 animated 3D pieces!
    const tray = new PIXI.Graphics();
    tray.beginFill(0xE8F2FF, 1);
    tray.drawRoundedRect(20, 18, w - 40, 114, 22);
    tray.endFill();
    card.addChild(tray);

    const sampleColors = [0, 1, 2, 3, 4];
    const spacing = Math.min(104, (w - 110) / 5);
    const startX = w / 2 - spacing * 2;
    sampleColors.forEach((ci, i) => {
      const tex = getOrbSkinPreviewTexture(skin, ci);
      if (!tex) return;
      const sh = new PIXI.Graphics();
      sh.beginFill(0x1E3A6E, 0.14);
      sh.drawEllipse(startX + i * spacing, 110, 26, 7);
      sh.endFill();
      card.addChild(sh);

      const sp = new PIXI.Sprite(tex);
      sp.anchor.set(0.5);
      sp.width = 82;
      sp.height = 82;
      sp.x = startX + i * spacing;
      sp.y = 72;
      card.addChild(sp);
      this._floatSprites.push({ sp, baseY: 72, phase: cardIdx * 1.3 + i * 0.75 });
    });

    const name = new PIXI.Text(skin.name, new PIXI.TextStyle({
      fontFamily: getHeavyFont(),
      fontSize: 28,
      fontWeight: 'bold',
      fill: 0x1E3A6E,
    }));
    name.anchor.set(0, 0.5);
    name.x = 28;
    name.y = 166;
    card.addChild(name);

    const desc = new PIXI.Text(skin.description, new PIXI.TextStyle({
      fontFamily: getHeavyFont(),
      fontSize: 18,
      fontWeight: 'bold',
      fill: 0x6280B5,
    }));
    desc.anchor.set(0, 0.5);
    desc.x = 28;
    desc.y = 204;
    card.addChild(desc);

    this._drawStatusPill(card, skin, w - 118, 186, 188, selected, unlocked);
  }

  private _drawThemeCardContent(
    card: PIXI.Container, skin: BackgroundSkinDef, w: number, h: number, selected: boolean, unlocked: boolean,
  ): void {
    const pvW = 164;
    const pvH = h - 38;
    const holder = new PIXI.Container();
    holder.x = 20;
    holder.y = 18;
    card.addChild(holder);

    const mask = new PIXI.Graphics();
    mask.beginFill(0xFFFFFF);
    mask.drawRoundedRect(20, 18, pvW, pvH, 20);
    mask.endFill();
    mask.renderable = false;
    card.addChild(mask);
    holder.mask = mask;

    loadImageTexture(skin.previewPath).then((tex) => {
      if (!tex || card.destroyed) return;
      const sc = Math.max(pvW / tex.width, pvH / tex.height);
      const sp = new PIXI.Sprite(tex);
      sp.anchor.set(0.5, 0.48);
      sp.x = pvW / 2;
      sp.y = pvH / 2;
      sp.width = tex.width * sc;
      sp.height = tex.height * sc;
      holder.addChild(sp);
    });

    const rightX = 206;
    const rightW = w - rightX - 24;

    const name = new PIXI.Text(skin.name, new PIXI.TextStyle({
      fontFamily: getHeavyFont(),
      fontSize: 30,
      fontWeight: 'bold',
      fill: 0x1E3A6E,
    }));
    name.anchor.set(0, 0);
    name.x = rightX;
    name.y = 28;
    card.addChild(name);

    const desc = new PIXI.Text(skin.description, new PIXI.TextStyle({
      fontFamily: getHeavyFont(),
      fontSize: 19,
      fontWeight: 'bold',
      fill: 0x6280B5,
      wordWrap: true,
      wordWrapWidth: rightW,
      lineHeight: 28,
    }));
    desc.anchor.set(0, 0);
    desc.x = rightX;
    desc.y = 74;
    card.addChild(desc);

    this._drawStatusPill(card, skin, rightX + 104, h - 52, 204, selected, unlocked);
  }

  private _drawStatusPill(
    card: PIXI.Container, skin: SkinDef, cx: number, cy: number, pw: number, selected: boolean, unlocked: boolean,
  ): void {
    const isAdLocked = !unlocked && skin.unlock.type === 'ad';
    const ph = 52;
    const label = selected ? '✓ 使用中' : unlocked ? '立即换上' : isAdLocked ? '看广告解锁' : SkinManager.getUnlockText(skin);

    const btnPath = selected
      ? `${UI}ui_btn_play_lime.png`
      : unlocked
        ? `${UI}ui_btn_play_blue.png`
        : isAdLocked
          ? `${UI}ui_btn_play_gold.png`
          : `${UI}ui_pill_row_white.png`;
    const pill = createPillSliceBox(btnPath, pw, ph, selected ? 0x45D91A : unlocked ? 0x2F8AF5 : 0xF59E0B);
    pill.x = cx - pw / 2;
    pill.y = cy - ph / 2;
    card.addChild(pill);

    const t = new PIXI.Text(label, (selected || unlocked || isAdLocked)
      ? createCandyTextStyle({
        fontSize: 20,
        fill: '#FFFFFF',
        stroke: selected ? 0x155E09 : unlocked ? 0x0C3A7A : 0x7A3904,
        strokeThickness: 4,
        shadowDistance: 1.5,
      })
      : new PIXI.TextStyle({ fontFamily: getHeavyFont(), fontSize: 18, fontWeight: 'bold', fill: 0x526E9C }));
    t.anchor.set(0.5);
    t.x = cx;
    t.y = cy - 1;
    card.addChild(t);

    if (isAdLocked) {
      const holder = new PIXI.Container();
      holder.x = cx + pw / 2 - 12;
      holder.y = cy - ph / 2 + 2;
      card.addChild(holder);
      addImageSprite(holder, `${UI}icon_ad_ticket_3d.png`, (sp) => {
        sp.anchor.set(0.5);
        sp.width = 44;
        sp.height = 34;
      });
    }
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
      Platform.showToast(`已切换主题：${skin.name}`, 'success');
      this.onEnter();
      this.setTab('background');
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
