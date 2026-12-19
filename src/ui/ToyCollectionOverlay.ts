import * as PIXI from 'pixi.js';
import { Game } from '@/core/Game';
import { TweenManager, Ease } from '@/core/TweenManager';
import { AudioManager } from '@/core/AudioManager';
import { Platform } from '@/core/PlatformService';
import { EventBus } from '@/core/EventBus';
import {
  CAPSULE_COIN_COST,
  COLLECTION_MILESTONES,
  DAILY_WATCH_TIERS,
  SHARDS_PER_BONUS_PROP,
  TOY_CATALOG,
  TOY_SERIES,
  ToyCollectionManager,
  type PullResult,
  type ToyDef,
  type ToyRarity,
} from '@/managers/ToyCollectionManager';
import { SkinManager } from '@/managers/SkinManager';
import { getOrbSkinPreviewTexture } from '@/utils/orbLoader';
import { addImageSprite, loadImageTexture } from '@/utils/imageTexture';
import { createCandyTextStyle, getHeavyFont } from '@/utils/fontLoader';
import {
  createBoutiquePill,
  createCreamModalPanel,
  createDividerLine,
  createJellyButton,
  createMilestoneTrack,
  createStageBanner,
  type MilestoneTrackFloatTarget,
  type MilestoneTrackNode,
  type RewardIconItem,
} from '@/ui/NineSliceUi';
import { workshopSurface } from '@/ui/WorkshopControls';

const UI = 'subpkg_assets/images/ui/';
const PANEL_W = 684;
const PANEL_H = 1040;

type CollectionTab = 'gallery' | 'rewards';

const RARITY_LABEL: Record<ToyRarity, { text: string; color: number }> = {
  common: { text: '精致', color: 0x3A6EA5 },
  rare: { text: '稀有', color: 0x6D28D9 },
  legend: { text: '典藏', color: 0xB45309 },
};

/**
 * Bright Toy Boutique Toy Collection & Grand Reward Hall (v2.3.0 — Structural Redesign):
 *  - ZERO white-on-white card grids!
 *  - Tab 1 (手办图鉴): POP MART 3D white-marble & champagne-gold display shelves with grounded contact shadows
 *    and frosted mystery capsules for unowned figurines + compact bottom gacha dock & 3-pip shard pity.
 *  - Tab 2 (收集福利): Royal-blue & gold Hero Showcase Stage Banner (30% visual anchor) + Dual Unified
 *    Horizontal Progress Rails (图鉴里程碑 & 每日观影礼) + Single Bottom Primary CTA (一键领取 / 去抽盲盒).
 */
export class ToyCollectionOverlay extends PIXI.Container {
  private _panel = new PIXI.Container();
  private _contentLayer = new PIXI.Container();
  private _revealLayer = new PIXI.Container();
  private _activeTab: CollectionTab = 'gallery';
  private _viewport: PIXI.Container | null = null;
  private _scrollContent: PIXI.Container | null = null;
  private _scrollY = 0;
  private _minScrollY = 0;
  private _dragging = false;
  private _dragStartGlobalY = 0;
  private _dragStartScrollY = 0;
  private _pulling = false;
  private _clock = 0;
  private _floatNodes: MilestoneTrackFloatTarget[] = [];
  private _onClose: (() => void) | null = null;
  private _revealClock = 0;
  private _revealActive = false;
  private _revealResult: PullResult | null = null;
  private _revealCapsuleClosed: PIXI.Sprite | null = null;
  private _revealCapsuleOpen: PIXI.Sprite | null = null;
  private _revealHero: PIXI.Container | null = null;
  private _revealGlow: PIXI.Container | null = null;
  private _revealInfo: PIXI.Container | null = null;
  private _revealPopped = false;

  constructor(onClose?: () => void) {
    super();
    this._onClose = onClose || null;
    this.visible = false;
    this.eventMode = 'static';

    const backdrop = new PIXI.Graphics();
    backdrop.beginFill(0x0B265C, 0.66);
    backdrop.drawRect(0, 0, Game.logicWidth, Game.logicHeight);
    backdrop.endFill();
    backdrop.eventMode = 'static';
    backdrop.on('pointerdown', () => {
      if (!this._pulling && !this._revealActive) this.hide();
    });
    this.addChild(backdrop);

    this._panel.eventMode = 'static';
    this._panel.on('pointerdown', (e) => e.stopPropagation());
    this.addChild(this._panel);

    const shell = createCreamModalPanel({
      width: PANEL_W,
      height: PANEL_H,
      title: '潮玩图鉴馆',
      onClose: () => {
        if (!this._pulling && !this._revealActive) this.hide();
      },
    });
    this._panel.addChild(shell);
    this._panel.addChild(this._contentLayer);

    this._revealLayer.visible = false;
    this._revealLayer.eventMode = 'static';
    this._revealLayer.on('pointerdown', (e) => e.stopPropagation());
    this.addChild(this._revealLayer);
  }

  private _countClaimableMilestones(): number {
    return COLLECTION_MILESTONES.filter((m) => ToyCollectionManager.canClaimMilestone(m.count)).length;
  }

  private _countClaimableWatchTiers(): number {
    return DAILY_WATCH_TIERS.filter((t) => ToyCollectionManager.canClaimWatchTier(t.count)).length;
  }

  private _hasClaimableRewards(): boolean {
    return this._countClaimableMilestones() + this._countClaimableWatchTiers() > 0;
  }

  show(): void {
    this._pulling = false;
    this._revealActive = false;
    this._revealLayer.visible = false;
    this._scrollY = 0;
    this._clock = 0;
    this._activeTab = (this._hasClaimableRewards() && ToyCollectionManager.coins < CAPSULE_COIN_COST)
      ? 'rewards'
      : 'gallery';
    this._renderAll();

    this._panel.x = Game.logicWidth / 2;
    this._panel.y = Math.round(Game.logicHeight / 2 + 12);
    this._panel.scale.set(0.62);
    this._panel.alpha = 0;
    this.visible = true;

    TweenManager.to({ target: this._panel.scale, props: { x: 1, y: 1 }, duration: 0.28, ease: Ease.easeOutBack });
    TweenManager.to({ target: this._panel, props: { alpha: 1 }, duration: 0.18 });
  }

  setTab(tab: CollectionTab): void {
    if (this._activeTab === tab) return;
    this._activeTab = tab;
    this._scrollY = 0;
    this._renderAll();
  }

  hide(): void {
    this.visible = false;
    this._revealActive = false;
    this._revealLayer.visible = false;
    this._onClose?.();
  }

  update(dt: number): void {
    if (!this.visible || this.destroyed) return;
    this._clock += dt;
    for (const f of this._floatNodes) {
      if (!f.node.destroyed) {
        f.node.y = f.baseY + Math.sin(this._clock * 2.8 + f.phase) * 3.0;
      }
    }
    if (this._revealActive) {
      this._updateReveal(dt);
    }
  }

  private _renderAll(): void {
    this._contentLayer.removeChildren().forEach((c) => c.destroy({ children: true }));
    this._floatNodes = [];
    this._viewport = null;
    this._scrollContent = null;

    const tabY = -PANEL_H / 2 + 86;
    this._buildTabs(tabY);

    if (this._activeTab === 'gallery') {
      this._renderGalleryTab(tabY + 58);
    } else {
      this._renderRewardsTab(tabY + 42);
    }
  }

  private _buildTabs(y: number): void {
    const tabW = 268;
    const tabH = 54;
    const gap = 18;
    const hasRewardDot = this._hasClaimableRewards();

    const makeTab = (id: CollectionTab, label: string, x: number, showDot: boolean) => {
      const active = this._activeTab === id;
      const tab = new PIXI.Container();
      tab.position.set(x, y);
      tab.eventMode = 'static';
      tab.cursor = 'pointer';
      tab.hitArea = new PIXI.RoundedRectangle(-tabW / 2, -tabH / 2, tabW, tabH, tabH / 2);

      const bg = workshopSurface(active ? 'jade' : 'linen', tabW, tabH);
      bg.position.set(-tabW / 2, -tabH / 2);
      tab.addChild(bg);

      const txt = new PIXI.Text(
        label,
        active
          ? createCandyTextStyle({ fontSize: 25, fill: '#FFFFFF', stroke: 0x0E6B20, strokeThickness: 4, shadowDistance: 1.5 })
          : new PIXI.TextStyle({ fontFamily: getHeavyFont(), fontSize: 24, fontWeight: 'bold', fill: 0x1A3D6B }),
      );
      txt.anchor.set(0.5);
      txt.y = -1;
      tab.addChild(txt);

      if (showDot && !active) {
        const dot = new PIXI.Graphics();
        dot.lineStyle(2.5, 0xFFFFFF, 1);
        dot.beginFill(0xFF4757, 1);
        dot.drawCircle(tabW / 2 - 14, -tabH / 2 + 12, 9);
        dot.endFill();
        tab.addChild(dot);
      }

      tab.on('pointertap', () => {
        if (this._activeTab === id) return;
        AudioManager.play('button');
        this.setTab(id);
      });
      this._contentLayer.addChild(tab);
    };

    makeTab('gallery', '手办图鉴', -(tabW + gap) / 2, false);
    makeTab('rewards', '收集福利', (tabW + gap) / 2, hasRewardDot);
  }

  // ═══════════════════════════════════════════════════════════════════════════
  // TAB 1: POP MART MARBLE & CHAMPAGNE-GOLD DISPLAY CABINET (ZERO WHITE ? BOXES!)
  // ═══════════════════════════════════════════════════════════════════════════
  private _renderGalleryTab(topInfoY: number): void {
    const innerW = PANEL_W - 78; // 606

    // 1. Minimal 1-Line Top Bar: Crown Title + Count left, Coin Pill right (ZERO duplication!)
    const crown = new PIXI.Container();
    crown.position.set(-innerW / 2 + 18, topInfoY - 1);
    this._contentLayer.addChild(crown);
    addImageSprite(crown, `${UI}icon_crown_3d.png`, (sp) => {
      sp.anchor.set(0.5); sp.width = 30; sp.height = 30;
    });

    const rankLine = new PIXI.Text(
      `${ToyCollectionManager.currentTitle} · ${ToyCollectionManager.ownedCount}/${ToyCollectionManager.totalCount}`,
      new PIXI.TextStyle({ fontFamily: getHeavyFont(), fontSize: 21, fontWeight: 'bold', fill: 0x1A4276 }),
    );
    rankLine.anchor.set(0, 0.5);
    rankLine.position.set(-innerW / 2 + 40, topInfoY - 1);
    this._contentLayer.addChild(rankLine);

    const coinPill = createBoutiquePill('coin', 148, 44);
    coinPill.position.set(innerW / 2 - 74, topInfoY);
    this._contentLayer.addChild(coinPill);

    const coinIcon = new PIXI.Container();
    coinIcon.position.set(innerW / 2 - 124, topInfoY - 1);
    this._contentLayer.addChild(coinIcon);
    addImageSprite(coinIcon, `${UI}icon_gacha_coin_3d.png`, (sp) => {
      sp.anchor.set(0.5); sp.width = 32; sp.height = 32;
    });

    const coinVal = new PIXI.Text(String(ToyCollectionManager.coins), new PIXI.TextStyle({
      fontFamily: getHeavyFont(), fontSize: 23, fontWeight: 'bold', fill: 0x9A4B04,
    }));
    coinVal.anchor.set(0.5);
    coinVal.position.set(innerW / 2 - 60, topInfoY - 1);
    this._contentLayer.addChild(coinVal);

    const topDiv = createDividerLine(innerW);
    topDiv.y = topInfoY + 30;
    this._contentLayer.addChild(topDiv);

    // 2. Scrollable POP MART Display Cabinet with 3D White-Marble & Gold Shelves
    const vpTop = topInfoY + 42;
    const dockDivY = PANEL_H / 2 - 196;
    const vpH = dockDivY - 8 - vpTop;
    const vpW = innerW;

    const viewport = new PIXI.Container();
    viewport.position.set(-vpW / 2, vpTop);
    this._contentLayer.addChild(viewport);
    this._viewport = viewport;

    const mask = new PIXI.Graphics();
    mask.beginFill(0xFFFFFF);
    mask.drawRoundedRect(-vpW / 2, vpTop, vpW, vpH, 14);
    mask.endFill();
    mask.renderable = false;
    this._contentLayer.addChild(mask);
    viewport.mask = mask;

    const scrollContent = new PIXI.Container();
    viewport.addChild(scrollContent);
    this._scrollContent = scrollContent;

    const cols = 3;
    const shelfW = 598;
    const shelfH = Math.round((shelfW * 100) / 620); // 96px native ratio
    const rowPitch = 204;
    const slotXs = [108, Math.round(vpW / 2), vpW - 108];
    let curY = 4;

    TOY_SERIES.forEach((series, sIdx) => {
      const items = TOY_CATALOG.filter((t) => t.series === series.id);
      const ownedInSeries = items.filter((t) => ToyCollectionManager.getOwnedQty(t.id) > 0).length;

      const sTitle = new PIXI.Text(series.name, new PIXI.TextStyle({
        fontFamily: getHeavyFont(), fontSize: 21, fontWeight: 'bold', fill: 0x1A3D6B,
      }));
      sTitle.position.set(8, curY);
      scrollContent.addChild(sTitle);

      const sCount = new PIXI.Text(`${ownedInSeries} / ${items.length}`, new PIXI.TextStyle({
        fontFamily: getHeavyFont(), fontSize: 19, fontWeight: 'bold', fill: 0x3A6EA5,
      }));
      sCount.anchor.set(1, 0);
      sCount.position.set(vpW - 8, curY + 2);
      scrollContent.addChild(sCount);
      curY += 32;

      const rows = Math.ceil(items.length / cols);
      for (let r = 0; r < rows; r++) {
        const rowY = curY + r * rowPitch;
        const rowGroup = new PIXI.Container();
        rowGroup.y = rowY;
        scrollContent.addChild(rowGroup);

        // Continuous 3D White-Marble & Champagne-Gold Display Ledge
        const shelfHolder = new PIXI.Container();
        shelfHolder.position.set(vpW / 2, 86 + shelfH / 2);
        rowGroup.addChild(shelfHolder);
        addImageSprite(shelfHolder, `${UI}ui_shelf_marble_ledge.png`, (sp) => {
          sp.anchor.set(0.5);
          sp.width = shelfW;
          sp.height = shelfH;
        });

        for (let c = 0; c < cols; c++) {
          const itemIdx = r * cols + c;
          if (itemIdx >= items.length) break;
          const toy = items[itemIdx];
          this._mountShelfFigurine(rowGroup, toy, slotXs[c], sIdx * 10 + itemIdx);
        }
      }

      curY += rows * rowPitch + 10;
    });

    this._minScrollY = Math.min(0, vpH - curY - 8);
    this._scrollY = Math.max(this._minScrollY, Math.min(0, this._scrollY));
    scrollContent.y = this._scrollY;

    viewport.eventMode = 'static';
    viewport.hitArea = new PIXI.Rectangle(0, 0, vpW, vpH);
    viewport.on('pointerdown', (e: PIXI.FederatedPointerEvent) => {
      this._dragging = true;
      this._dragStartGlobalY = e.global.y;
      this._dragStartScrollY = this._scrollY;
    });
    viewport.on('pointermove', (e: PIXI.FederatedPointerEvent) => {
      if (!this._dragging || !this._scrollContent) return;
      const dy = (e.global.y - this._dragStartGlobalY) / Game.scale;
      this._scrollY = Math.max(this._minScrollY, Math.min(0, this._dragStartScrollY + dy));
      this._scrollContent.y = this._scrollY;
    });
    const endDrag = () => { this._dragging = false; };
    viewport.on('pointerup', endDrag);
    viewport.on('pointerupoutside', endDrag);

    // 3. Bottom Pull Dock + Compact 3-Pip Shard Pity (right where gacha pulling happens!)
    const dockDiv = createDividerLine(innerW);
    dockDiv.y = dockDivY;
    this._contentLayer.addChild(dockDiv);

    const hintY = dockDivY + 26;
    const btnY = dockDivY + 80;
    const halfBtnW = 266;

    const costHint = new PIXI.Container();
    costHint.position.set(-halfBtnW / 2 - 12, hintY);
    addImageSprite(costHint, `${UI}icon_gacha_coin_3d.png`, (sp) => {
      sp.anchor.set(0.5); sp.width = 25; sp.height = 25; sp.x = -24;
    });
    const costTxt = new PIXI.Text(`${CAPSULE_COIN_COST}`, new PIXI.TextStyle({
      fontFamily: getHeavyFont(),
      fontSize: 21,
      fontWeight: 'bold',
      fill: ToyCollectionManager.coins >= CAPSULE_COIN_COST ? 0x168A3E : 0xB86204,
    }));
    costTxt.anchor.set(0, 0.5);
    costTxt.position.set(-6, 0);
    costHint.addChild(costTxt);
    this._contentLayer.addChild(costHint);

    const freeRem = ToyCollectionManager.adPullsRemainingToday;
    const freeHint = new PIXI.Text(freeRem > 0 ? `今日剩 ${freeRem} 次` : '明日重置', new PIXI.TextStyle({
      fontFamily: getHeavyFont(), fontSize: 19, fontWeight: 'bold', fill: freeRem > 0 ? 0xB86204 : 0x6B8AB0,
    }));
    freeHint.anchor.set(0.5);
    freeHint.position.set(halfBtnW / 2 + 12, hintY);
    this._contentLayer.addChild(freeHint);

    const canCoin = ToyCollectionManager.coins >= CAPSULE_COIN_COST;
    const coinBtn = createJellyButton({
      label: '扭一次',
      variant: canCoin ? 'jade' : 'linen',
      width: halfBtnW,
      height: 74,
      fontSize: 29,
      onTap: () => { void this._handlePull('coins'); },
    });
    coinBtn.position.set(-halfBtnW / 2 - 12, btnY);
    this._contentLayer.addChild(coinBtn);

    const adBtn = createJellyButton({
      label: freeRem > 0 ? '免费抽' : '今日已满',
      variant: freeRem > 0 ? 'honey' : 'linen',
      width: halfBtnW,
      height: 74,
      fontSize: 29,
      adTicket: freeRem > 0,
      onTap: () => { void this._handlePull('ad'); },
    });
    adBtn.position.set(halfBtnW / 2 + 12, btnY);
    this._contentLayer.addChild(adBtn);

    // Compact 3-Pip Shard Pity Indicator cleanly aligned at dock footer
    const pityRow = new PIXI.Container();
    pityRow.y = PANEL_H / 2 - 50;
    const shards = ToyCollectionManager.dupShards;
    const pLbl = new PIXI.Text('重复星尘', new PIXI.TextStyle({
      fontFamily: getHeavyFont(), fontSize: 18, fontWeight: 'bold', fill: 0x4E7299,
    }));
    pLbl.anchor.set(1, 0.5);
    pLbl.x = -52;
    pityRow.addChild(pLbl);

    for (let i = 0; i < SHARDS_PER_BONUS_PROP; i++) {
      const filled = i < shards;
      const pip = new PIXI.Graphics();
      pip.lineStyle(2, filled ? 0xD9820B : 0xB6D4EE, 1);
      pip.beginFill(filled ? 0xFFD23F : 0xE5F1FC, 1);
      pip.drawCircle(-26 + i * 26, 0, 8.5);
      pip.endFill();
      pityRow.addChild(pip);
    }

    const pTail = new PIXI.Text('满 3 送道具', new PIXI.TextStyle({
      fontFamily: getHeavyFont(), fontSize: 18, fontWeight: 'bold', fill: 0xB86204,
    }));
    pTail.anchor.set(0, 0.5);
    pTail.x = 52;
    pityRow.addChild(pTail);
    this._contentLayer.addChild(pityRow);
  }

  /** Mounts one figurine (or frosted mystery blindbox capsule) directly onto the 3D marble shelf! */
  private _mountShelfFigurine(rowGroup: PIXI.Container, toy: ToyDef, cx: number, phaseIdx: number): void {
    const qty = ToyCollectionManager.getOwnedQty(toy.id);
    const owned = qty > 0;

    // Grounded soft contact shadow resting directly on top of the white marble slab
    const shadow = new PIXI.Graphics();
    shadow.beginFill(0x163A6B, owned ? 0.17 : 0.11);
    shadow.drawEllipse(cx, 118, owned ? 40 : 30, owned ? 9.5 : 7.5);
    shadow.endFill();
    rowGroup.addChild(shadow);

    if (owned) {
      // Subtle backlit rarity glow ONLY for Rare/Legend (zero box borders!)
      if (toy.rarity !== 'common') {
        const aura = new PIXI.Container();
        aura.position.set(cx, 72);
        addImageSprite(aura, 'subpkg_assets/images/vfx/vfx_soft_glow.png', (sp) => {
          sp.anchor.set(0.5);
          sp.width = 132;
          sp.height = 132;
          sp.tint = toy.rarity === 'legend' ? 0xFFD84D : 0xC4B5FD;
          sp.alpha = toy.rarity === 'legend' ? 0.44 : 0.34;
        });
        rowGroup.addChild(aura);
      }

      const hero = new PIXI.Container();
      hero.position.set(cx, 72);
      this._mountToyTexture(hero, toy, 108);
      rowGroup.addChild(hero);
      this._floatNodes.push({ node: hero, baseY: 72, phase: phaseIdx * 0.65 });

      // Legend tiny gleaming 3D crown accent top-left
      if (toy.rarity === 'legend') {
        const cr = new PIXI.Container();
        cr.position.set(cx - 42, 24);
        addImageSprite(cr, `${UI}icon_crown_3d.png`, (sp) => {
          sp.anchor.set(0.5); sp.width = 24; sp.height = 24;
        });
        rowGroup.addChild(cr);
      }

      // Duplicate count bare badge top-right
      if (qty > 1) {
        const qTxt = new PIXI.Text(`×${qty}`, new PIXI.TextStyle({
          fontFamily: getHeavyFont(),
          fontSize: 17,
          fontWeight: 'bold',
          fill: 0xB86204,
          stroke: 0xFFFFFF,
          strokeThickness: 3,
          lineJoin: 'round',
        }));
        qTxt.anchor.set(0.5);
        qTxt.position.set(cx + 46, 26);
        rowGroup.addChild(qTxt);
      }

      // Crisp Figurine Name directly below the champagne-gold shelf trim
      const name = new PIXI.Text(toy.name, new PIXI.TextStyle({
        fontFamily: getHeavyFont(),
        fontSize: 18,
        fontWeight: 'bold',
        fill: toy.rarity === 'legend' ? 0x9A4B04 : toy.rarity === 'rare' ? 0x5B21B6 : 0x1A3D6B,
      }));
      name.anchor.set(0.5);
      name.position.set(cx, 182);
      name.scale.set(Math.min(1, 168 / Math.max(1, name.width)));
      rowGroup.addChild(name);
    } else {
      // Frosted translucent unopened blindbox capsule seated naturally on the marble shelf
      const cap = new PIXI.Container();
      cap.position.set(cx, 88);
      addImageSprite(cap, `${UI}gacha_capsule_closed_3d.png`, (sp) => {
        sp.anchor.set(0.5);
        sp.width = 82;
        sp.height = 82;
        sp.tint = 0xBFDDF8;
        sp.alpha = 0.42;
      });
      const qMark = new PIXI.Text('?', new PIXI.TextStyle({
        fontFamily: getHeavyFont(),
        fontSize: 28,
        fontWeight: 'bold',
        fill: 0x6792BD,
        stroke: 0xFFFFFF,
        strokeThickness: 3,
      }));
      qMark.anchor.set(0.5);
      qMark.y = -2;
      cap.addChild(qMark);
      rowGroup.addChild(cap);
    }
  }

  // ═══════════════════════════════════════════════════════════════════════════
  // TAB 2: ROYAL MATCH GRAND REWARD HALL (BLUE-GOLD HERO + DUAL PROGRESS RAILS)
  // ═══════════════════════════════════════════════════════════════════════════
  private _renderRewardsTab(startY: number): void {
    const innerW = PANEL_W - 84; // 600
    const owned = ToyCollectionManager.ownedCount;
    const total = ToyCollectionManager.totalCount;

    // ── 1. Top 30% Focal Anchor: Sunlit Royal-Blue & Champagne-Gold Stage Banner ──
    const bannerW = 580;
    const bannerH = Math.round((bannerW * 256) / 600); // 247px native ratio
    const bannerY = startY + bannerH / 2 + 2;

    const bannerWrap = new PIXI.Container();
    bannerWrap.position.set(0, bannerY);
    bannerWrap.addChild(createStageBanner(bannerW, bannerH));

    // Left hero focal: glowing radial starburst + floating 3D Luxury Blindbox Chest
    const chestGlow = new PIXI.Container();
    chestGlow.position.set(-166, -4);
    addImageSprite(chestGlow, 'subpkg_assets/images/vfx/vfx_soft_glow.png', (sp) => {
      sp.anchor.set(0.5);
      sp.blendMode = PIXI.BLEND_MODES.ADD;
      sp.width = 216;
      sp.height = 216;
      sp.tint = 0xFFF2A6;
      sp.alpha = 0.56;
    });
    bannerWrap.addChild(chestGlow);

    const chest = new PIXI.Container();
    chest.position.set(-166, -2);
    addImageSprite(chest, `${UI}boutique_chest_closed.png`, (sp) => {
      sp.anchor.set(0.5);
      sp.width = 148;
      sp.height = 148;
    });
    bannerWrap.addChild(chest);
    this._floatNodes.push({ node: chest, baseY: -2, phase: 0.2 });

    // Right hero info: Crown + Current Title + Big Single-Source Progress + Next Goal
    const textX = -68;
    const heroCrown = new PIXI.Container();
    heroCrown.position.set(textX + 18, -56);
    addImageSprite(heroCrown, `${UI}icon_crown_3d.png`, (sp) => {
      sp.anchor.set(0.5); sp.width = 36; sp.height = 36;
    });
    bannerWrap.addChild(heroCrown);

    const heroTitle = new PIXI.Text(ToyCollectionManager.currentTitle, createCandyTextStyle({
      fontSize: 33,
      fill: ['#FFFFFF', '#FFE87A'],
      stroke: 0x0B3278,
      strokeThickness: 6,
      shadowColor: 0x072052,
      shadowDistance: 2.5,
    }));
    heroTitle.anchor.set(0, 0.5);
    heroTitle.position.set(textX + 44, -56);
    bannerWrap.addChild(heroTitle);

    const heroCount = new PIXI.Text(`${owned} / ${total}`, createCandyTextStyle({
      fontSize: 42,
      fill: '#FFFFFF',
      stroke: 0x0A357A,
      strokeThickness: 6.5,
      shadowColor: 0x072052,
      shadowDistance: 3,
    }));
    heroCount.anchor.set(0, 0.5);
    heroCount.position.set(textX, 2);
    bannerWrap.addChild(heroCount);

    const heroUnit = new PIXI.Text('款已集齐', createCandyTextStyle({
      fontSize: 21,
      fill: '#DDF3FF',
      stroke: 0x0C3A85,
      strokeThickness: 4,
      shadowDistance: 1.5,
    }));
    heroUnit.anchor.set(0, 0.5);
    heroUnit.position.set(textX + heroCount.width + 10, 6);
    bannerWrap.addChild(heroUnit);

    const nextM = COLLECTION_MILESTONES.find((m) => owned < m.count);
    const teaserLabel = nextM
      ? `再集 ${nextM.count - owned} 款解锁 · ${nextM.title}`
      : '全部图鉴已集齐 · 传奇大满贯';
    const heroTeaser = new PIXI.Text(teaserLabel, createCandyTextStyle({
      fontSize: 18,
      fill: '#FFF4C2',
      stroke: 0x0C367D,
      strokeThickness: 3.5,
      shadowDistance: 1,
    }));
    heroTeaser.anchor.set(0, 0.5);
    heroTeaser.position.set(textX, 54);
    bannerWrap.addChild(heroTeaser);

    this._contentLayer.addChild(bannerWrap);

    // ── 2. Track 1: Grand Collection Milestone Rail (4 -> 9 -> 14 -> 18, ZERO white boxes!) ──
    const t1HeadY = bannerY + bannerH / 2 + 26;
    const claimableM = this._countClaimableMilestones();

    const mTitle = new PIXI.Text('图鉴里程碑', new PIXI.TextStyle({
      fontFamily: getHeavyFont(), fontSize: 22, fontWeight: 'bold', fill: 0x1A3D6B,
    }));
    mTitle.anchor.set(0, 0.5);
    mTitle.position.set(-innerW / 2 + 6, t1HeadY);
    this._contentLayer.addChild(mTitle);

    const mStatus = new PIXI.Text(
      claimableM > 0 ? `${claimableM} 项可领` : nextM ? `下一档 ${nextM.count} 款` : '全部达成',
      new PIXI.TextStyle({
        fontFamily: getHeavyFont(),
        fontSize: 19,
        fontWeight: 'bold',
        fill: claimableM > 0 ? 0x168A3E : 0x4E7299,
      }),
    );
    mStatus.anchor.set(1, 0.5);
    mStatus.position.set(innerW / 2 - 6, t1HeadY);
    this._contentLayer.addChild(mStatus);

    const mNodes: MilestoneTrackNode[] = COLLECTION_MILESTONES.map((m) => {
      const rewards: RewardIconItem[] = [];
      if (m.allProps) rewards.push({ kind: 'allProps', count: m.allProps });
      if (m.prop) rewards.push({ kind: m.prop.type, count: m.prop.count });
      if (m.coins > 0) rewards.push({ kind: 'coin', count: m.coins });
      return {
        threshold: m.count,
        label: `${m.count}款`,
        rewards,
        claimed: ToyCollectionManager.isMilestoneClaimed(m.count),
        claimable: ToyCollectionManager.canClaimMilestone(m.count),
        onClaim: () => {
          const reward = ToyCollectionManager.claimMilestone(m.count);
          if (reward) {
            AudioManager.play('propSuccess');
            Platform.showToast(`解锁称号「${reward.title}」`, 'success');
            EventBus.emit('collection:changed');
            this._renderAll();
          }
        },
      };
    });

    const track1Y = t1HeadY + 132;
    const track1 = createMilestoneTrack({
      width: innerW - 10,
      currentValue: owned,
      nodes: mNodes,
      floatNodes: this._floatNodes,
      iconSizeSingle: 50,
      iconSizeMulti: 39,
      iconGap: 4,
    });
    track1.y = track1Y;
    this._contentLayer.addChild(track1);

    // ── Delicate Diamond Hairline Divider ──
    const midDivY = track1Y + 62;
    const midDiv = createDividerLine(innerW - 16);
    midDiv.y = midDivY;
    this._contentLayer.addChild(midDiv);

    // ── 3. Track 2: Daily Watch Milestone Rail (1 -> 3 -> 5, matching grammar!) ──
    const t2HeadY = midDivY + 32;
    const wTitle = new PIXI.Text('每日观影礼', new PIXI.TextStyle({
      fontFamily: getHeavyFont(), fontSize: 22, fontWeight: 'bold', fill: 0x1A3D6B,
    }));
    wTitle.anchor.set(0, 0.5);
    wTitle.position.set(-innerW / 2 + 6, t2HeadY);
    this._contentLayer.addChild(wTitle);

    const wProg = new PIXI.Text(`今日 ${ToyCollectionManager.adsWatchedToday} / 5`, new PIXI.TextStyle({
      fontFamily: getHeavyFont(), fontSize: 19, fontWeight: 'bold', fill: 0xB86204,
    }));
    wProg.anchor.set(1, 0.5);
    wProg.position.set(innerW / 2 - 6, t2HeadY);
    this._contentLayer.addChild(wProg);

    const wNodes: MilestoneTrackNode[] = DAILY_WATCH_TIERS.map((t) => {
      const rewards: RewardIconItem[] = [];
      if (t.prop) rewards.push({ kind: t.prop.type, count: t.prop.count });
      if (t.coins > 0) rewards.push({ kind: 'coin', count: t.coins });
      return {
        threshold: t.count,
        label: `看 ${t.count} 次`,
        rewards,
        claimed: ToyCollectionManager.isWatchTierClaimed(t.count),
        claimable: ToyCollectionManager.canClaimWatchTier(t.count),
        onClaim: () => {
          const got = ToyCollectionManager.claimWatchTier(t.count);
          if (got) {
            AudioManager.play('propSuccess');
            Platform.showToast('观影好礼已到账', 'success');
            EventBus.emit('collection:changed');
            this._renderAll();
          }
        },
      };
    });

    const track2Y = t2HeadY + 132;
    const track2 = createMilestoneTrack({
      width: innerW - 24,
      currentValue: ToyCollectionManager.adsWatchedToday,
      nodes: wNodes,
      floatNodes: this._floatNodes,
      iconSizeSingle: 54,
      iconSizeMulti: 44,
      iconGap: 8,
    });
    track2.y = track2Y;
    this._contentLayer.addChild(track2);

    // ── 4. Bottom Single Focal Primary Action CTA (一键领取 / 去抽盲盒) ──
    const totalClaimable = claimableM + this._countClaimableWatchTiers();
    const ctaY = PANEL_H / 2 - 96;

    if (totalClaimable > 0) {
      const hint = new PIXI.Text(`共 ${totalClaimable} 项好礼待领取`, new PIXI.TextStyle({
        fontFamily: getHeavyFont(), fontSize: 19, fontWeight: 'bold', fill: 0x168A3E,
      }));
      hint.anchor.set(0.5);
      hint.y = ctaY - 62;
      this._contentLayer.addChild(hint);

      const claimAllBtn = createJellyButton({
        label: '一键领取',
        variant: 'jade',
        width: 400,
        height: 82,
        fontSize: 32,
        onTap: () => this._claimAllPendingRewards(),
      });
      claimAllBtn.y = ctaY;
      this._contentLayer.addChild(claimAllBtn);
    } else {
      const goPullBtn = createJellyButton({
        label: '去抽盲盒',
        variant: 'jade',
        width: 376,
        height: 80,
        fontSize: 30,
        onTap: () => {
          AudioManager.play('button');
          this.setTab('gallery');
        },
      });
      goPullBtn.y = ctaY;
      this._contentLayer.addChild(goPullBtn);
    }
  }

  private _claimAllPendingRewards(): void {
    let claimedCount = 0;
    for (const m of COLLECTION_MILESTONES) {
      if (ToyCollectionManager.canClaimMilestone(m.count)) {
        if (ToyCollectionManager.claimMilestone(m.count)) claimedCount++;
      }
    }
    for (const t of DAILY_WATCH_TIERS) {
      if (ToyCollectionManager.canClaimWatchTier(t.count)) {
        if (ToyCollectionManager.claimWatchTier(t.count)) claimedCount++;
      }
    }
    if (claimedCount > 0) {
      AudioManager.play('victory');
      Platform.vibrateShort('medium');
      Platform.showToast(`已领取 ${claimedCount} 项好礼`, 'success');
      EventBus.emit('collection:changed');
      this._renderAll();
    }
  }

  private _mountToyTexture(parent: PIXI.Container, toy: ToyDef, targetSize: number): void {
    if (toy.sourcePack === 'hero_shiba') {
      addImageSprite(parent, 'images/home_shiba_hero_3d.png', (sp) => {
        sp.anchor.set(0.5);
        const s = targetSize / Math.max(1, Math.max(sp.texture.width, sp.texture.height));
        sp.scale.set(s);
      });
      return;
    }
    const skin = SkinManager.getOrbSkins().find((s) => s.piecePack?.id === toy.sourcePack);
    const tex = skin ? getOrbSkinPreviewTexture(skin, toy.colorIndex) : null;
    if (tex) {
      const sp = new PIXI.Sprite(tex);
      sp.anchor.set(0.5);
      const s = targetSize / Math.max(1, Math.max(tex.width, tex.height));
      sp.scale.set(s);
      parent.addChild(sp);
    }
  }

  private async _handlePull(source: 'coins' | 'ad'): Promise<void> {
    if (this._pulling || this._revealActive) return;
    this._pulling = true;
    try {
      const res = await ToyCollectionManager.pullCapsule(source);
      if (res.ok && res.toy) {
        this._openReveal(res);
      }
    } finally {
      this._pulling = false;
    }
  }

  /** Dramatic 3D Tiffany-Mint Capsule Shake -> Golden Light Pop -> Toy Reveal Ceremony! */
  private _openReveal(res: PullResult): void {
    this._revealResult = res;
    this._revealActive = true;
    this._revealClock = 0;
    this._revealPopped = false;
    this._revealLayer.removeChildren().forEach((c) => c.destroy({ children: true }));
    this._revealLayer.visible = true;

    const W = Game.logicWidth;
    const H = Game.logicHeight;
    const cx = W / 2;
    const cy = Math.round(H * 0.48);

    const dim = new PIXI.Graphics();
    dim.beginFill(0x071D4E, 0.80);
    dim.drawRect(0, 0, W, H);
    dim.endFill();
    this._revealLayer.addChild(dim);

    const glowWrap = new PIXI.Container();
    glowWrap.position.set(cx, cy - 20);
    addImageSprite(glowWrap, 'subpkg_assets/images/vfx/vfx_soft_glow.png', (sp) => {
      sp.anchor.set(0.5);
      sp.blendMode = PIXI.BLEND_MODES.ADD;
      sp.width = 520;
      sp.height = 520;
      sp.tint = res.toy?.rarity === 'legend' ? 0xFFE052 : res.toy?.rarity === 'rare' ? 0xD0A8FF : 0x80E5FF;
      sp.alpha = 0.42;
    });
    this._revealLayer.addChild(glowWrap);
    this._revealGlow = glowWrap;

    const closedSp = new PIXI.Sprite();
    closedSp.anchor.set(0.5);
    closedSp.position.set(cx, cy);
    this._revealLayer.addChild(closedSp);
    this._revealCapsuleClosed = closedSp;
    void loadImageTexture(`${UI}gacha_capsule_closed_3d.png`).then((t) => {
      if (!t || closedSp.destroyed) return;
      closedSp.texture = t;
      closedSp.width = 248;
      closedSp.height = 248;
    });

    const openSp = new PIXI.Sprite();
    openSp.anchor.set(0.5);
    openSp.position.set(cx, cy + 28);
    openSp.visible = false;
    this._revealLayer.addChild(openSp);
    this._revealCapsuleOpen = openSp;
    void loadImageTexture(`${UI}gacha_capsule_open_3d.png`).then((t) => {
      if (!t || openSp.destroyed) return;
      openSp.texture = t;
      openSp.width = 276;
      openSp.height = 276;
    });

    const hero = new PIXI.Container();
    hero.position.set(cx, cy - 88);
    hero.visible = false;
    hero.scale.set(0.2);
    if (res.toy) this._mountToyTexture(hero, res.toy, 196);
    this._revealLayer.addChild(hero);
    this._revealHero = hero;

    const info = new PIXI.Container();
    info.position.set(cx, cy + 168);
    info.visible = false;
    info.alpha = 0;

    const rs = RARITY_LABEL[res.toy!.rarity];
    const badgeTxt = new PIXI.Text(res.isNew ? `新藏品 · ${rs.text}` : `重复转化 · 星尘 +${res.shardsGained || 1}`, createCandyTextStyle({
      fontSize: 25,
      fill: res.isNew ? ['#FFFDF4', '#FFE159'] : '#BAE6FD',
      stroke: 0x0C3482,
      strokeThickness: 4.5,
      shadowDistance: 2,
    }));
    badgeTxt.anchor.set(0.5);
    badgeTxt.y = -24;
    info.addChild(badgeTxt);

    const toyName = new PIXI.Text(res.toy!.name, createCandyTextStyle({
      fontSize: 44,
      fill: ['#FFFFFF', '#FFE87A'],
      stroke: 0x0D3688,
      strokeThickness: 7,
      shadowColor: 0x071C4F,
      shadowDistance: 3.5,
    }));
    toyName.anchor.set(0.5);
    toyName.y = 26;
    info.addChild(toyName);

    if (res.shardBonusProp) {
      const bonus = new PIXI.Text(`星尘满额 · 获赠 ${res.shardBonusProp.name} ×1`, createCandyTextStyle({
        fontSize: 22,
        fill: '#A7F3D0',
        stroke: 0x065F46,
        strokeThickness: 4,
        shadowDistance: 1.5,
      }));
      bonus.anchor.set(0.5);
      bonus.y = 74;
      info.addChild(bonus);
    }

    const okBtn = createJellyButton({
      label: '收下啦',
      variant: 'jade',
      width: 300,
      height: 82,
      fontSize: 32,
      onTap: () => {
        this._revealActive = false;
        this._revealLayer.visible = false;
        this._renderAll();
        EventBus.emit('collection:changed');
      },
    });
    okBtn.y = res.shardBonusProp ? 142 : 120;
    info.addChild(okBtn);
    this._revealLayer.addChild(info);
    this._revealInfo = info;

    AudioManager.play('gachaRoll', { volumeMul: 0.9 });
  }

  private _updateReveal(dt: number): void {
    this._revealClock += dt;
    const t = this._revealClock;

    if (!this._revealPopped) {
      if (this._revealCapsuleClosed && !this._revealCapsuleClosed.destroyed) {
        const amp = Math.min(1, t / 0.45);
        this._revealCapsuleClosed.rotation = Math.sin(t * 32) * 0.20 * amp;
        const s = 1 + Math.sin(t * 16) * 0.06 * amp;
        this._revealCapsuleClosed.scale.set(
          (248 / Math.max(1, this._revealCapsuleClosed.texture.width || 248)) * s,
          (248 / Math.max(1, this._revealCapsuleClosed.texture.height || 248)) * s,
        );
      }
      if (t >= 0.56) {
        this._revealPopped = true;
        if (this._revealCapsuleClosed) this._revealCapsuleClosed.visible = false;
        if (this._revealCapsuleOpen) this._revealCapsuleOpen.visible = true;
        if (this._revealHero) {
          this._revealHero.visible = true;
          TweenManager.to({ target: this._revealHero.scale, props: { x: 1, y: 1 }, duration: 0.36, ease: Ease.easeOutBack });
        }
        if (this._revealInfo) {
          this._revealInfo.visible = true;
          TweenManager.to({ target: this._revealInfo, props: { alpha: 1 }, duration: 0.24, delay: 0.10 });
        }
        AudioManager.play(this._revealResult?.toy?.rarity === 'legend' ? 'victory' : 'eliminateBig');
        Platform.vibrateShort('medium');
      }
    } else {
      if (this._revealGlow && !this._revealGlow.destroyed) {
        this._revealGlow.rotation += dt * 0.45;
      }
      if (this._revealHero && !this._revealHero.destroyed) {
        this._revealHero.y = Math.round(Game.logicHeight * 0.48) - 88 + Math.sin((t - 0.56) * 3.4) * 7;
      }
    }
  }
}
