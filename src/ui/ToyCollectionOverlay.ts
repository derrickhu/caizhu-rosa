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
  type CollectionMilestoneDef,
  type PullResult,
  type ToyDef,
  type ToyRarity,
  type WatchTierDef,
} from '@/managers/ToyCollectionManager';
import { SkinManager } from '@/managers/SkinManager';
import { getOrbSkinPreviewTexture } from '@/utils/orbLoader';
import { addImageSprite, loadImageTexture } from '@/utils/imageTexture';
import { createCandyTextStyle, getHeavyFont } from '@/utils/fontLoader';
import {
  createBoutiqueCard,
  createBoutiquePill,
  createClaimedStamp,
  createCreamModalPanel,
  createDividerLine,
  createJellyButton,
  createRewardIconCluster,
  type BoutiqueCardVariant,
  type RewardIconItem,
} from '@/ui/NineSliceUi';
import { workshopSurface } from '@/ui/WorkshopControls';

const UI = 'subpkg_assets/images/ui/';
const PANEL_W = 684;
const PANEL_H = 1040;

type CollectionTab = 'gallery' | 'rewards';

const RARITY_CARD: Record<ToyRarity, BoutiqueCardVariant> = {
  common: 'porcelain',
  rare: 'violet',
  legend: 'gold',
};

const RARITY_LABEL: Record<ToyRarity, { text: string; color: number }> = {
  common: { text: '精致', color: 0x3A6EA5 },
  rare: { text: '稀有', color: 0x6D28D9 },
  legend: { text: '典藏', color: 0xB45309 },
};

/**
 * Bright Toy Boutique Toy Collection & Gachapon Hall (v2.2.0 — Integrated Art-First Standard):
 *  - 2-Tab split (一屏一焦点): 「手办图鉴」 vs 「收集福利」
 *  - ZERO procedural drawRoundedRect boxes or text reward walls
 *  - 4x supersampled 9-slice boutique cards + real 3D icon reward clusters + 3D emerald claimed stamps
 *  - Clean 3-word CTA verbs with externalized cost/count hints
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
  private _floatNodes: { node: PIXI.DisplayObject; baseY: number; phase: number }[] = [];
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

  private _hasClaimableRewards(): boolean {
    return COLLECTION_MILESTONES.some((m) => ToyCollectionManager.canClaimMilestone(m.count))
      || DAILY_WATCH_TIERS.some((t) => ToyCollectionManager.canClaimWatchTier(t.count));
  }

  show(): void {
    this._pulling = false;
    this._revealActive = false;
    this._revealLayer.visible = false;
    this._scrollY = 0;
    this._clock = 0;
    // Smart default tab: open Rewards if player has claimable milestone/watch rewards & cannot coin-pull yet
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
        f.node.y = f.baseY + Math.sin(this._clock * 2.8 + f.phase) * 3.5;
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

    const topY = -PANEL_H / 2 + 78;

    // 1. Top 2-Tab Split (一屏一焦点)
    this._buildTabs(topY);

    // 2. Frameless Status Strip (9-slice coin pill + bare crown title + bare owned counter)
    const stripY = topY + 62;
    const coinPill = createBoutiquePill('coin', 148, 44);
    coinPill.position.set(-PANEL_W / 2 + 114, stripY);
    this._contentLayer.addChild(coinPill);

    const coinIcon = new PIXI.Container();
    coinIcon.position.set(-PANEL_W / 2 + 64, stripY - 1);
    this._contentLayer.addChild(coinIcon);
    addImageSprite(coinIcon, `${UI}icon_gacha_coin_3d.png`, (sp) => {
      sp.anchor.set(0.5);
      sp.width = 34;
      sp.height = 34;
    });

    const coinVal = new PIXI.Text(String(ToyCollectionManager.coins), new PIXI.TextStyle({
      fontFamily: getHeavyFont(), fontSize: 24, fontWeight: 'bold', fill: 0x9A4B04,
    }));
    coinVal.anchor.set(0.5, 0.5);
    coinVal.position.set(-PANEL_W / 2 + 128, stripY - 1);
    this._contentLayer.addChild(coinVal);

    const crownIcon = new PIXI.Container();
    crownIcon.position.set(-48, stripY - 1);
    this._contentLayer.addChild(crownIcon);
    addImageSprite(crownIcon, `${UI}icon_crown_3d.png`, (sp) => {
      sp.anchor.set(0.5);
      sp.width = 30;
      sp.height = 30;
    });

    const titleText = new PIXI.Text(ToyCollectionManager.currentTitle, new PIXI.TextStyle({
      fontFamily: getHeavyFont(), fontSize: 22, fontWeight: 'bold', fill: 0x1A4276,
    }));
    titleText.anchor.set(0, 0.5);
    titleText.position.set(-26, stripY - 1);
    this._contentLayer.addChild(titleText);

    const ownedText = new PIXI.Text(`${ToyCollectionManager.ownedCount} / ${ToyCollectionManager.totalCount}`, new PIXI.TextStyle({
      fontFamily: getHeavyFont(), fontSize: 22, fontWeight: 'bold', fill: 0x2467A8,
    }));
    ownedText.anchor.set(1, 0.5);
    ownedText.position.set(PANEL_W / 2 - 44, stripY - 1);
    this._contentLayer.addChild(ownedText);

    const div = createDividerLine(PANEL_W - 88);
    div.y = stripY + 32;
    this._contentLayer.addChild(div);

    if (this._activeTab === 'gallery') {
      this._renderGalleryTab(stripY + 46);
    } else {
      this._renderRewardsTab(stripY + 50);
    }
  }

  private _buildTabs(y: number): void {
    const tabW = 264;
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

  private _renderGalleryTab(vpTop: number): void {
    const innerW = PANEL_W - 84;
    const vpW = innerW;
    const vpH = PANEL_H / 2 - 158 - vpTop;

    const viewport = new PIXI.Container();
    viewport.position.set(-vpW / 2, vpTop);
    this._contentLayer.addChild(viewport);
    this._viewport = viewport;

    const mask = new PIXI.Graphics();
    mask.beginFill(0xFFFFFF);
    mask.drawRoundedRect(-vpW / 2, vpTop, vpW, vpH, 16);
    mask.endFill();
    mask.renderable = false;
    this._contentLayer.addChild(mask);
    viewport.mask = mask;

    const scrollContent = new PIXI.Container();
    viewport.addChild(scrollContent);
    this._scrollContent = scrollContent;

    const cols = 3;
    const gapX = 16;
    const gapY = 16;
    const cardW = Math.floor((vpW - gapX * (cols - 1)) / cols);
    const cardH = 186;
    let curY = 4;

    TOY_SERIES.forEach((series, sIdx) => {
      const items = TOY_CATALOG.filter((t) => t.series === series.id);
      const ownedInSeries = items.filter((t) => ToyCollectionManager.getOwnedQty(t.id) > 0).length;

      const sTitle = new PIXI.Text(series.name, new PIXI.TextStyle({
        fontFamily: getHeavyFont(), fontSize: 22, fontWeight: 'bold', fill: 0x1A3D6B,
      }));
      sTitle.position.set(4, curY);
      scrollContent.addChild(sTitle);

      const sCount = new PIXI.Text(`${ownedInSeries} / ${items.length}`, new PIXI.TextStyle({
        fontFamily: getHeavyFont(), fontSize: 20, fontWeight: 'bold', fill: 0x3A6EA5,
      }));
      sCount.anchor.set(1, 0);
      sCount.position.set(vpW - 4, curY + 2);
      scrollContent.addChild(sCount);
      curY += 36;

      items.forEach((toy, idx) => {
        const col = idx % cols;
        const row = Math.floor(idx / cols);
        const cx = col * (cardW + gapX);
        const cy = curY + row * (cardH + gapY);
        scrollContent.addChild(this._buildToyCard(toy, cardW, cardH, cx, cy, sIdx * 10 + idx));
      });

      const rows = Math.ceil(items.length / cols);
      curY += rows * cardH + Math.max(0, rows - 1) * gapY + 20;
    });

    this._minScrollY = Math.min(0, vpH - curY - 12);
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

    // Bottom Dual Pull Dock — clean 3-word CTA verbs + externalized cost/remaining hints!
    const hintY = PANEL_H / 2 - 124;
    const btnY = PANEL_H / 2 - 66;
    const halfBtnW = 266;

    // Externalized cost hint above left button
    const costHint = new PIXI.Container();
    costHint.position.set(-halfBtnW / 2 - 12, hintY);
    addImageSprite(costHint, `${UI}icon_gacha_coin_3d.png`, (sp) => {
      sp.anchor.set(0.5); sp.width = 26; sp.height = 26; sp.x = -26;
    });
    const costTxt = new PIXI.Text(`${CAPSULE_COIN_COST}`, new PIXI.TextStyle({
      fontFamily: getHeavyFont(),
      fontSize: 22,
      fontWeight: 'bold',
      fill: ToyCollectionManager.coins >= CAPSULE_COIN_COST ? 0x168A3E : 0xB86204,
    }));
    costTxt.anchor.set(0, 0.5);
    costTxt.position.set(-8, 0);
    costHint.addChild(costTxt);
    this._contentLayer.addChild(costHint);

    // Externalized daily free count above right button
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
      height: 78,
      fontSize: 30,
      onTap: () => { void this._handlePull('coins'); },
    });
    coinBtn.position.set(-halfBtnW / 2 - 12, btnY);
    this._contentLayer.addChild(coinBtn);

    const adBtn = createJellyButton({
      label: freeRem > 0 ? '免费抽' : '今日已满',
      variant: freeRem > 0 ? 'honey' : 'linen',
      width: halfBtnW,
      height: 78,
      fontSize: 30,
      adTicket: freeRem > 0,
      onTap: () => { void this._handlePull('ad'); },
    });
    adBtn.position.set(halfBtnW / 2 + 12, btnY);
    this._contentLayer.addChild(adBtn);
  }

  private _renderRewardsTab(startY: number): void {
    const innerW = PANEL_W - 84;
    let curY = startY;

    // ── Section A: 图鉴里程碑 (2x2 Boutique 9-Slice Cards + Icon-First Rewards) ──
    const mTitle = new PIXI.Text('图鉴里程碑', new PIXI.TextStyle({
      fontFamily: getHeavyFont(), fontSize: 23, fontWeight: 'bold', fill: 0x1A3D6B,
    }));
    mTitle.position.set(-innerW / 2 + 4, curY);
    this._contentLayer.addChild(mTitle);

    const mProg = new PIXI.Text(`已集齐 ${ToyCollectionManager.ownedCount} / ${ToyCollectionManager.totalCount}`, new PIXI.TextStyle({
      fontFamily: getHeavyFont(), fontSize: 20, fontWeight: 'bold', fill: 0x2467A8,
    }));
    mProg.anchor.set(1, 0);
    mProg.position.set(innerW / 2 - 4, curY + 2);
    this._contentLayer.addChild(mProg);
    curY += 38;

    const mGap = 16;
    const mCardW = Math.floor((innerW - mGap) / 2);
    const mCardH = 172;
    COLLECTION_MILESTONES.forEach((m, idx) => {
      const col = idx % 2;
      const row = Math.floor(idx / 2);
      const cx = -innerW / 2 + mCardW / 2 + col * (mCardW + mGap);
      const cy = curY + mCardH / 2 + row * (mCardH + mGap);
      this._contentLayer.addChild(this._buildMilestoneCard(m, mCardW, mCardH, cx, cy));
    });

    curY += mCardH * 2 + mGap + 24;
    const midDiv = createDividerLine(innerW);
    midDiv.y = curY;
    this._contentLayer.addChild(midDiv);
    curY += 20;

    // ── Section B: 每日观影礼 (3-Column Boutique 9-Slice Cards + Icon-First Rewards) ──
    const wTitle = new PIXI.Text('每日观影礼', new PIXI.TextStyle({
      fontFamily: getHeavyFont(), fontSize: 23, fontWeight: 'bold', fill: 0x1A3D6B,
    }));
    wTitle.position.set(-innerW / 2 + 4, curY);
    this._contentLayer.addChild(wTitle);

    const wProg = new PIXI.Text(`今日 ${ToyCollectionManager.adsWatchedToday} / 5`, new PIXI.TextStyle({
      fontFamily: getHeavyFont(), fontSize: 20, fontWeight: 'bold', fill: 0xB86204,
    }));
    wProg.anchor.set(1, 0);
    wProg.position.set(innerW / 2 - 4, curY + 2);
    this._contentLayer.addChild(wProg);
    curY += 38;

    const wGap = 14;
    const wCardW = Math.floor((innerW - wGap * 2) / 3);
    const wCardH = 196;
    DAILY_WATCH_TIERS.forEach((t, idx) => {
      const cx = -innerW / 2 + wCardW / 2 + idx * (wCardW + wGap);
      const cy = curY + wCardH / 2;
      this._contentLayer.addChild(this._buildWatchCard(t, wCardW, wCardH, cx, cy));
    });

    curY += wCardH + 34;

    // ── Section C: Frameless Shard Pity Indicator (Pure visual pips!) ──
    const pityRow = new PIXI.Container();
    pityRow.y = Math.min(PANEL_H / 2 - 48, curY);
    const shards = ToyCollectionManager.dupShards;
    const pLbl = new PIXI.Text('重复星尘保底', new PIXI.TextStyle({
      fontFamily: getHeavyFont(), fontSize: 20, fontWeight: 'bold', fill: 0x4E7299,
    }));
    pLbl.anchor.set(1, 0.5);
    pLbl.x = -56;
    pityRow.addChild(pLbl);

    for (let i = 0; i < SHARDS_PER_BONUS_PROP; i++) {
      const filled = i < shards;
      const pip = new PIXI.Graphics();
      pip.lineStyle(2, filled ? 0xD9820B : 0xB6D4EE, 1);
      pip.beginFill(filled ? 0xFFD23F : 0xE5F1FC, 1);
      pip.drawCircle(-28 + i * 28, 0, 9.5);
      pip.endFill();
      pityRow.addChild(pip);
    }

    const pTail = new PIXI.Text('满 3 送道具', new PIXI.TextStyle({
      fontFamily: getHeavyFont(), fontSize: 20, fontWeight: 'bold', fill: 0xB86204,
    }));
    pTail.anchor.set(0, 0.5);
    pTail.x = 56;
    pityRow.addChild(pTail);
    this._contentLayer.addChild(pityRow);
  }

  private _buildMilestoneCard(m: CollectionMilestoneDef, w: number, h: number, cx: number, cy: number): PIXI.Container {
    const claimed = ToyCollectionManager.isMilestoneClaimed(m.count);
    const claimable = ToyCollectionManager.canClaimMilestone(m.count);

    const card = new PIXI.Container();
    card.position.set(cx, cy);
    card.addChild(createBoutiqueCard(claimable ? 'gold' : 'porcelain', w, h));

    // Top row: concise target + title (bare text hierarchy!)
    const header = new PIXI.Text(`${m.count}款 · ${m.title}`, new PIXI.TextStyle({
      fontFamily: getHeavyFont(),
      fontSize: 19,
      fontWeight: 'bold',
      fill: claimable ? 0x9A4B04 : 0x1A3D6B,
    }));
    header.anchor.set(0.5, 0.5);
    header.y = -h / 2 + 26;
    card.addChild(header);

    // Center-left: Real 3D Icon Reward Cluster (ZERO text strings!)
    const rewardItems: RewardIconItem[] = [];
    if (m.allProps) rewardItems.push({ kind: 'allProps', count: m.allProps });
    if (m.prop) rewardItems.push({ kind: m.prop.type, count: m.prop.count });
    if (m.coins > 0) rewardItems.push({ kind: 'coin', count: m.coins });

    const cluster = createRewardIconCluster(rewardItems, {
      iconSize: rewardItems.length === 1 ? 56 : 46,
      gap: 14,
      fontSize: 18,
    });
    cluster.position.set(-44, 14);
    if (claimed) cluster.alpha = 0.55;
    card.addChild(cluster);

    // Right side: Claim button / 3D Emerald Checkmark Stamp / bare progress
    if (claimed) {
      const stamp = createClaimedStamp(54);
      stamp.position.set(w / 2 - 52, 16);
      card.addChild(stamp);
    } else if (claimable) {
      const btn = createJellyButton({
        label: '领取',
        variant: 'jade',
        width: 98,
        height: 48,
        fontSize: 22,
        onTap: () => {
          const reward = ToyCollectionManager.claimMilestone(m.count);
          if (reward) {
            AudioManager.play('propSuccess');
            Platform.showToast(`解锁称号「${reward.title}」`, 'success');
            this._renderAll();
          }
        },
      });
      btn.position.set(w / 2 - 62, 16);
      card.addChild(btn);
    } else {
      const prog = new PIXI.Text(`${ToyCollectionManager.ownedCount}/${m.count}`, new PIXI.TextStyle({
        fontFamily: getHeavyFont(), fontSize: 21, fontWeight: 'bold', fill: 0x6A8DB3,
      }));
      prog.anchor.set(0.5);
      prog.position.set(w / 2 - 52, 16);
      card.addChild(prog);
    }

    return card;
  }

  private _buildWatchCard(t: WatchTierDef, w: number, h: number, cx: number, cy: number): PIXI.Container {
    const claimed = ToyCollectionManager.isWatchTierClaimed(t.count);
    const claimable = ToyCollectionManager.canClaimWatchTier(t.count);

    const card = new PIXI.Container();
    card.position.set(cx, cy);
    card.addChild(createBoutiqueCard(claimable ? 'gold' : 'porcelain', w, h));

    const top = new PIXI.Text(`看 ${t.count} 次`, new PIXI.TextStyle({
      fontFamily: getHeavyFont(),
      fontSize: 20,
      fontWeight: 'bold',
      fill: claimable ? 0x9A4B04 : 0x1A3D6B,
    }));
    top.anchor.set(0.5);
    top.y = -h / 2 + 26;
    card.addChild(top);

    const rewardItems: RewardIconItem[] = [];
    if (t.prop) rewardItems.push({ kind: t.prop.type, count: t.prop.count });
    if (t.coins > 0) rewardItems.push({ kind: 'coin', count: t.coins });

    const cluster = createRewardIconCluster(rewardItems, {
      iconSize: rewardItems.length === 1 ? 56 : 44,
      gap: 10,
      fontSize: 18,
    });
    cluster.position.set(0, -6);
    if (claimed) cluster.alpha = 0.55;
    card.addChild(cluster);

    if (claimed) {
      const stamp = createClaimedStamp(46);
      stamp.position.set(0, h / 2 - 36);
      card.addChild(stamp);
    } else if (claimable) {
      const btn = createJellyButton({
        label: '领取',
        variant: 'jade',
        width: 118,
        height: 44,
        fontSize: 22,
        onTap: () => {
          const got = ToyCollectionManager.claimWatchTier(t.count);
          if (got) {
            AudioManager.play('propSuccess');
            Platform.showToast('观影好礼已到账', 'success');
            this._renderAll();
          }
        },
      });
      btn.position.set(0, h / 2 - 36);
      card.addChild(btn);
    } else {
      const prog = new PIXI.Text(`${Math.min(t.count, ToyCollectionManager.adsWatchedToday)} / ${t.count}`, new PIXI.TextStyle({
        fontFamily: getHeavyFont(), fontSize: 19, fontWeight: 'bold', fill: 0x6A8DB3,
      }));
      prog.anchor.set(0.5);
      prog.position.set(0, h / 2 - 32);
      card.addChild(prog);
    }

    return card;
  }

  private _buildToyCard(toy: ToyDef, w: number, h: number, x: number, y: number, phaseIdx: number): PIXI.Container {
    const qty = ToyCollectionManager.getOwnedQty(toy.id);
    const owned = qty > 0;
    const card = new PIXI.Container();
    card.position.set(x, y);

    // 4x Supersampled 9-Slice Boutique Card (porcelain / violet / gold / locked niche — ZERO drawRoundedRect!)
    const shell = createBoutiqueCard(owned ? RARITY_CARD[toy.rarity] : 'locked', w, h);
    shell.position.set(w / 2, h / 2);
    card.addChild(shell);

    if (owned) {
      // Bare rarity word top-left (no ugly tiny capsule box!) + bare ×N count top-right
      const rs = RARITY_LABEL[toy.rarity];
      const rTxt = new PIXI.Text(rs.text, new PIXI.TextStyle({
        fontFamily: getHeavyFont(), fontSize: 14, fontWeight: 'bold', fill: rs.color,
      }));
      rTxt.position.set(16, 12);
      card.addChild(rTxt);

      if (qty > 1) {
        const qTxt = new PIXI.Text(`×${qty}`, new PIXI.TextStyle({
          fontFamily: getHeavyFont(), fontSize: 16, fontWeight: 'bold', fill: 0xB86204,
        }));
        qTxt.anchor.set(1, 0);
        qTxt.position.set(w - 14, 11);
        card.addChild(qTxt);
      }

      const hero = new PIXI.Container();
      hero.position.set(w / 2, 86);
      this._mountToyTexture(hero, toy, 102);
      card.addChild(hero);
      this._floatNodes.push({ node: hero, baseY: 86, phase: phaseIdx * 0.65 });

      const name = new PIXI.Text(toy.name, new PIXI.TextStyle({
        fontFamily: getHeavyFont(), fontSize: 19, fontWeight: 'bold', fill: 0x1A3D6B,
      }));
      name.anchor.set(0.5);
      name.position.set(w / 2, h - 26);
      name.scale.set(Math.min(1, (w - 22) / Math.max(1, name.width)));
      card.addChild(name);
    } else {
      // Frosted niche mystery silhouette — ZERO flat drawn circle, ZERO '待解锁' noise!
      const qMark = new PIXI.Text('?', new PIXI.TextStyle({
        fontFamily: getHeavyFont(),
        fontSize: 58,
        fontWeight: 'bold',
        fill: 0x9BBCE0,
        dropShadow: true,
        dropShadowColor: 0xFFFFFF,
        dropShadowDistance: 2,
        dropShadowAngle: Math.PI / 2,
      }));
      qMark.anchor.set(0.5);
      qMark.position.set(w / 2, h / 2 - 4);
      card.addChild(qMark);
    }

    return card;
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
