import * as PIXI from 'pixi.js';
import { Game } from '@/core/Game';
import { TweenManager, Ease } from '@/core/TweenManager';
import { AudioManager } from '@/core/AudioManager';
import { Platform } from '@/core/PlatformService';
import { EventBus } from '@/core/EventBus';
import {
  CAPSULE_COIN_COST,
  COLLECTION_MILESTONES,
  DAILY_AD_PULL_LIMIT,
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
import { getPropIconTexture } from '@/utils/iconLoader';
import { addImageSprite, loadImageTexture } from '@/utils/imageTexture';
import { createCandyTextStyle, getHeavyFont } from '@/utils/fontLoader';
import { createCreamModalPanel, createJellyButton } from '@/ui/NineSliceUi';

const UI = 'subpkg_assets/images/ui/';
const PANEL_W = 684;
const PANEL_H = 1044;

const RARITY_STYLE: Record<ToyRarity, { bg: number; rim: number; label: string; labelColor: number }> = {
  common: { bg: 0xEAF4FF, rim: 0xB8DCFA, label: '精致', labelColor: 0x2563A8 },
  rare:   { bg: 0xF3ECFF, rim: 0xC9A7FA, label: '稀有', labelColor: 0x6D28D9 },
  legend: { bg: 0xFFF7DC, rim: 0xF6B93B, label: '典藏', labelColor: 0xB45309 },
};

/**
 * Bright Toy Boutique Blindbox Toy Collection & Gachapon Reveal Hall:
 *  - Header strip: Live 3D Gacha Coin Balance, Title Badge, Shard Pity Meter, 18-Toy Milestone Track
 *  - Scrollable 3-series 3-column luxury figurine cabinet (live 3D piece textures + mystery silhouettes)
 *  - Dual Pull Action Dock: Coin Pull (50) + Daily Free Video Pull (3/day)
 *  - Compact Today's Watch Reward Bar (1 / 3 / 5 videos -> coins & props)
 *  - Integrated 3D Tiffany-Mint Capsule Shake & Burst Reveal Sub-Modal!
 */
export class ToyCollectionOverlay extends PIXI.Container {
  private _panel = new PIXI.Container();
  private _contentLayer = new PIXI.Container();
  private _revealLayer = new PIXI.Container();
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
    this._revealLayer.hitArea = new PIXI.Rectangle(0, 0, Game.logicWidth, Game.logicHeight);
    this.addChild(this._revealLayer);

    EventBus.on('collection:changed', this._onCollectionChanged);
  }

  private _onCollectionChanged = () => {
    if (this.visible && !this._revealActive && !this.destroyed) {
      this._renderContent();
    }
  };

  show(): void {
    this._scrollY = 0;
    this._pulling = false;
    this._revealActive = false;
    this._revealLayer.visible = false;
    this._renderContent();

    const H = Game.logicHeight;
    this._panel.x = Game.logicWidth / 2;
    this._panel.y = Math.max(Game.safeTop + PANEL_H / 2 + 54, Math.round(H / 2 + 12));
    this._panel.scale.set(0.62);
    this._panel.alpha = 0;
    this.visible = true;

    TweenManager.to({ target: this._panel.scale, props: { x: 1, y: 1 }, duration: 0.28, ease: Ease.easeOutBack });
    TweenManager.to({ target: this._panel, props: { alpha: 1 }, duration: 0.18 });
  }

  hide(): void {
    if (!this.visible) return;
    this.visible = false;
    this._revealActive = false;
    this._revealLayer.visible = false;
    this._dragging = false;
    this._onClose?.();
  }

  private _renderContent(): void {
    this._contentLayer.removeChildren().forEach((c) => c.destroy({ children: true }));
    this._floatNodes = [];
    this._viewport = null;
    this._scrollContent = null;

    const topY = -PANEL_H / 2 + 64;
    const innerW = PANEL_W - 60;

    // ── 1. Asset & Title Overview Strip ──
    const statsBg = new PIXI.Graphics();
    statsBg.beginFill(0xEAF4FF, 1);
    statsBg.lineStyle(2, 0xCFE6FA, 1);
    statsBg.drawRoundedRect(-innerW / 2, topY, innerW, 134, 24);
    statsBg.endFill();
    this._contentLayer.addChild(statsBg);

    // Left: Coin Balance Pill
    const coinPill = new PIXI.Graphics();
    coinPill.beginFill(0xFFFFFF, 1);
    coinPill.lineStyle(2, 0xF6C453, 0.95);
    coinPill.drawRoundedRect(-innerW / 2 + 16, topY + 14, 154, 48, 24);
    coinPill.endFill();
    this._contentLayer.addChild(coinPill);

    const coinIconWrap = new PIXI.Container();
    coinIconWrap.position.set(-innerW / 2 + 44, topY + 38);
    this._contentLayer.addChild(coinIconWrap);
    addImageSprite(coinIconWrap, `${UI}icon_gacha_coin_3d.png`, (sp) => {
      sp.anchor.set(0.5);
      sp.width = 40;
      sp.height = 40;
    });

    const coinVal = new PIXI.Text(String(ToyCollectionManager.coins), new PIXI.TextStyle({
      fontFamily: getHeavyFont(), fontSize: 25, fontWeight: 'bold', fill: 0x9E5706,
    }));
    coinVal.anchor.set(0, 0.5);
    coinVal.position.set(-innerW / 2 + 69, topY + 38);
    this._contentLayer.addChild(coinVal);

    // Middle: Title + Shard Pity badge
    const titleBadge = new PIXI.Text(`称号：${ToyCollectionManager.currentTitle}`, new PIXI.TextStyle({
      fontFamily: getHeavyFont(), fontSize: 20, fontWeight: 'bold', fill: 0x1A3D6B,
    }));
    titleBadge.anchor.set(0, 0.5);
    titleBadge.position.set(-innerW / 2 + 186, topY + 38);
    this._contentLayer.addChild(titleBadge);

    const shardTxt = new PIXI.Text(`星尘 ${ToyCollectionManager.dupShards}/${SHARDS_PER_BONUS_PROP} 满送道具`, new PIXI.TextStyle({
      fontFamily: getHeavyFont(), fontSize: 16, fontWeight: 'bold', fill: 0x4E7299,
    }));
    shardTxt.anchor.set(1, 0.5);
    shardTxt.position.set(innerW / 2 - 16, topY + 38);
    this._contentLayer.addChild(shardTxt);

    // 4-Tier Milestone Track (4 / 9 / 14 / 18)
    const owned = ToyCollectionManager.ownedCount;
    const total = ToyCollectionManager.totalCount;
    const progLabel = new PIXI.Text(`已集齐 ${owned}/${total}`, new PIXI.TextStyle({
      fontFamily: getHeavyFont(), fontSize: 17, fontWeight: 'bold', fill: 0x1B5EA6,
    }));
    progLabel.anchor.set(0, 0.5);
    progLabel.position.set(-innerW / 2 + 18, topY + 95);
    this._contentLayer.addChild(progLabel);

    let mx = -innerW / 2 + 148;
    const mW = 110;
    const mGap = 8;
    for (const m of COLLECTION_MILESTONES) {
      const claimed = ToyCollectionManager.isMilestoneClaimed(m.count);
      const claimable = ToyCollectionManager.canClaimMilestone(m.count);
      const pill = new PIXI.Container();
      pill.position.set(mx + mW / 2, topY + 95);
      pill.eventMode = 'static';
      pill.cursor = claimable ? 'pointer' : 'default';
      pill.hitArea = new PIXI.RoundedRectangle(-mW / 2, -24, mW, 48, 14);

      const g = new PIXI.Graphics();
      if (claimable) {
        g.lineStyle(2.5, 0xFFFFFF, 1);
        g.beginFill(0x2ED658, 1);
      } else if (claimed) {
        g.lineStyle(1.5, 0xCBD5E1, 1);
        g.beginFill(0xE2ECF5, 1);
      } else {
        g.lineStyle(1.5, 0xBFDBF7, 1);
        g.beginFill(0xFFFFFF, 1);
      }
      g.drawRoundedRect(-mW / 2, -22, mW, 44, 14);
      g.endFill();
      pill.addChild(g);

      const line1 = new PIXI.Text(claimable ? '点击领取' : claimed ? `${m.count}款已领` : `${m.count}款礼`, new PIXI.TextStyle({
        fontFamily: getHeavyFont(),
        fontSize: 13,
        fontWeight: 'bold',
        fill: claimable ? 0xFFFFFF : claimed ? 0x64748B : 0x1A3D6B,
      }));
      line1.anchor.set(0.5);
      line1.y = -8;
      pill.addChild(line1);

      const line2 = new PIXI.Text(m.rewardLabel, new PIXI.TextStyle({
        fontFamily: getHeavyFont(),
        fontSize: 11,
        fontWeight: 'bold',
        fill: claimable ? 0xFEFCE8 : claimed ? 0x94A3B8 : 0xD97706,
      }));
      line2.anchor.set(0.5);
      line2.y = 9;
      pill.addChild(line2);

      if (claimable) {
        pill.on('pointertap', () => {
          const got = ToyCollectionManager.claimMilestone(m.count);
          if (got) {
            AudioManager.play('propSuccess');
            Platform.showToast(`解锁称号「${got.title}」+ ${got.rewardLabel}`, 'success');
            this._renderContent();
          }
        });
      }
      this._contentLayer.addChild(pill);
      mx += mW + mGap;
    }

    // ── 2. Scrollable 3-Series Toy Showcase Cabinet ──
    const vpY = topY + 148;
    const vpH = 562;
    const vp = new PIXI.Container();
    vp.position.set(-innerW / 2, vpY);
    vp.eventMode = 'static';
    vp.hitArea = new PIXI.Rectangle(0, 0, innerW, vpH);
    this._contentLayer.addChild(vp);
    this._viewport = vp;

    const mask = new PIXI.Graphics();
    mask.beginFill(0xFFFFFF, 1);
    mask.drawRoundedRect(-innerW / 2, vpY, innerW, vpH, 22);
    mask.endFill();
    mask.renderable = false;
    this._contentLayer.addChild(mask);
    vp.mask = mask;

    const sc = new PIXI.Container();
    vp.addChild(sc);
    this._scrollContent = sc;

    let cursorY = 4;
    const cols = 3;
    const cardGap = 14;
    const cardW = Math.floor((innerW - cardGap * (cols - 1) - 8) / cols);
    const cardH = 176;

    for (const series of TOY_SERIES) {
      const items = TOY_CATALOG.filter((t) => t.series === series.id);
      const serOwned = items.filter((t) => ToyCollectionManager.getOwnedQty(t.id) > 0).length;

      const hdr = new PIXI.Graphics();
      hdr.beginFill(0xD8ECFF, 1);
      hdr.drawRoundedRect(4, cursorY, innerW - 8, 36, 12);
      hdr.endFill();
      sc.addChild(hdr);

      const hTitle = new PIXI.Text(series.name, new PIXI.TextStyle({
        fontFamily: getHeavyFont(), fontSize: 19, fontWeight: 'bold', fill: 0x1A3D6B,
      }));
      hTitle.anchor.set(0, 0.5);
      hTitle.position.set(18, cursorY + 18);
      sc.addChild(hTitle);

      const hCnt = new PIXI.Text(`${serOwned}/${items.length}`, new PIXI.TextStyle({
        fontFamily: getHeavyFont(), fontSize: 17, fontWeight: 'bold', fill: 0x2467A8,
      }));
      hCnt.anchor.set(1, 0.5);
      hCnt.position.set(innerW - 18, cursorY + 18);
      sc.addChild(hCnt);

      cursorY += 46;

      items.forEach((toy, idx) => {
        const col = idx % cols;
        const row = Math.floor(idx / cols);
        const card = this._buildToyCard(toy, cardW, cardH, idx);
        card.position.set(4 + col * (cardW + cardGap), cursorY + row * (cardH + cardGap));
        sc.addChild(card);
      });

      const rows = Math.ceil(items.length / cols);
      cursorY += rows * (cardH + cardGap) + 8;
    }

    this._minScrollY = Math.min(0, vpH - cursorY - 10);
    this._scrollY = Math.max(this._minScrollY, Math.min(0, this._scrollY));
    sc.y = this._scrollY;

    vp.on('pointerdown', (e: PIXI.FederatedPointerEvent) => {
      this._dragging = true;
      this._dragStartGlobalY = e.global.y;
      this._dragStartScrollY = this._scrollY;
    });
    vp.on('pointermove', (e: PIXI.FederatedPointerEvent) => {
      if (!this._dragging || !this._scrollContent) return;
      const dy = (e.global.y - this._dragStartGlobalY) / Game.scale;
      this._scrollY = Math.max(this._minScrollY, Math.min(0, this._dragStartScrollY + dy));
      this._scrollContent.y = this._scrollY;
    });
    const endDrag = () => { this._dragging = false; };
    vp.on('pointerup', endDrag);
    vp.on('pointerupoutside', endDrag);
    vp.on('pointercancel', endDrag);

    // ── 3. Dual Pull CTA Dock ──
    const ctaY = vpY + vpH + 54;
    const canCoinPull = ToyCollectionManager.coins >= CAPSULE_COIN_COST;
    const coinBtn = createJellyButton({
      label: canCoinPull ? `抽1次 · ${CAPSULE_COIN_COST}币` : `差${CAPSULE_COIN_COST - ToyCollectionManager.coins}币可抽`,
      variant: canCoinPull ? 'jade' : 'linen',
      width: 294,
      height: 78,
      fontSize: 24,
      onTap: () => void this._handlePull('coins'),
    });
    coinBtn.position.set(-158, ctaY);
    this._contentLayer.addChild(coinBtn);

    const adLeft = ToyCollectionManager.adPullsRemainingToday;
    const adBtn = createJellyButton({
      label: adLeft > 0 ? `免费扭蛋 (${adLeft}/${DAILY_AD_PULL_LIMIT})` : '今日免费已满',
      variant: adLeft > 0 ? 'honey' : 'linen',
      width: 300,
      height: 78,
      fontSize: 23,
      adTicket: adLeft > 0,
      onTap: () => void this._handlePull('ad'),
    });
    adBtn.position.set(158, ctaY);
    this._contentLayer.addChild(adBtn);

    // ── 4. Compact Today's Watch Reward Strip (静默联动激励视频完播) ──
    const watchY = ctaY + 62;
    const watchBg = new PIXI.Graphics();
    watchBg.beginFill(0xF0F7FF, 1);
    watchBg.lineStyle(1.8, 0xCFE6FA, 1);
    watchBg.drawRoundedRect(-innerW / 2, watchY, innerW, 74, 20);
    watchBg.endFill();
    this._contentLayer.addChild(watchBg);

    const wTitle = new PIXI.Text('今日观影福袋', new PIXI.TextStyle({
      fontFamily: getHeavyFont(), fontSize: 18, fontWeight: 'bold', fill: 0x1A3D6B,
    }));
    wTitle.anchor.set(0, 0.5);
    wTitle.position.set(-innerW / 2 + 18, watchY + 24);
    this._contentLayer.addChild(wTitle);

    const wCount = new PIXI.Text(`已看 ${ToyCollectionManager.adsWatchedToday}/5 次`, new PIXI.TextStyle({
      fontFamily: getHeavyFont(), fontSize: 15, fontWeight: 'bold', fill: 0x4E7299,
    }));
    wCount.anchor.set(0, 0.5);
    wCount.position.set(-innerW / 2 + 18, watchY + 50);
    this._contentLayer.addChild(wCount);

    let wx = -innerW / 2 + 168;
    const wPillW = 142;
    for (const tier of DAILY_WATCH_TIERS) {
      const claimed = ToyCollectionManager.isWatchTierClaimed(tier.count);
      const claimable = ToyCollectionManager.canClaimWatchTier(tier.count);
      const tp = new PIXI.Container();
      tp.position.set(wx + wPillW / 2, watchY + 37);
      tp.eventMode = 'static';
      tp.cursor = claimable ? 'pointer' : 'default';
      tp.hitArea = new PIXI.RoundedRectangle(-wPillW / 2, -26, wPillW, 52, 16);

      const tg = new PIXI.Graphics();
      if (claimable) {
        tg.lineStyle(2.5, 0xFFFFFF, 1);
        tg.beginFill(0x2ED658, 1);
      } else if (claimed) {
        tg.lineStyle(1.5, 0xCBD5E1, 1);
        tg.beginFill(0xE2ECF5, 1);
      } else {
        tg.lineStyle(1.5, 0xBFDBF7, 1);
        tg.beginFill(0xFFFFFF, 1);
      }
      tg.drawRoundedRect(-wPillW / 2, -24, wPillW, 48, 16);
      tg.endFill();
      tp.addChild(tg);

      const l1 = new PIXI.Text(claimable ? `领 ${tier.label}` : `${tier.count}次 · ${tier.label}`, new PIXI.TextStyle({
        fontFamily: getHeavyFont(),
        fontSize: 13.5,
        fontWeight: 'bold',
        fill: claimable ? 0xFFFFFF : claimed ? 0x64748B : 0x1A3D6B,
      }));
      l1.anchor.set(0.5);
      l1.y = claimable ? 0 : -1;
      tp.addChild(l1);

      if (claimed) {
        l1.text = `${tier.count}次 已领`;
      }

      if (claimable) {
        tp.on('pointertap', () => {
          const got = ToyCollectionManager.claimWatchTier(tier.count);
          if (got) {
            AudioManager.play('propSuccess');
            Platform.showToast(`领取观影福袋：${got.label}`, 'success');
            this._renderContent();
          }
        });
      }
      this._contentLayer.addChild(tp);
      wx += wPillW + 10;
    }
  }

  private _buildToyCard(toy: ToyDef, w: number, h: number, idx: number): PIXI.Container {
    const qty = ToyCollectionManager.getOwnedQty(toy.id);
    const owned = qty > 0;
    const style = RARITY_STYLE[toy.rarity];

    const card = new PIXI.Container();
    const bg = new PIXI.Graphics();
    bg.lineStyle(owned ? 2.5 : 1.5, owned ? style.rim : 0xD8E6F5, 1);
    bg.beginFill(owned ? style.bg : 0xF1F6FC, 1);
    bg.drawRoundedRect(0, 0, w, h, 22);
    bg.endFill();
    card.addChild(bg);

    if (owned) {
      // Rarity tag top-left
      const tag = new PIXI.Graphics();
      tag.beginFill(style.labelColor, 0.92);
      tag.drawRoundedRect(10, 10, 44, 22, 11);
      tag.endFill();
      card.addChild(tag);

      const tagTxt = new PIXI.Text(style.label, new PIXI.TextStyle({
        fontFamily: getHeavyFont(), fontSize: 12, fontWeight: 'bold', fill: 0xFFFFFF,
      }));
      tagTxt.anchor.set(0.5);
      tagTxt.position.set(32, 21);
      card.addChild(tagTxt);

      // Quantity badge top-right
      if (qty > 1) {
        const qTxt = new PIXI.Text(`×${qty}`, new PIXI.TextStyle({
          fontFamily: getHeavyFont(), fontSize: 15, fontWeight: 'bold', fill: style.labelColor,
        }));
        qTxt.anchor.set(1, 0.5);
        qTxt.position.set(w - 12, 21);
        card.addChild(qTxt);
      }

      const iconWrap = new PIXI.Container();
      iconWrap.position.set(w / 2, 76);
      card.addChild(iconWrap);
      this._mountToyTexture(iconWrap, toy, 92);
      this._floatNodes.push({ node: iconWrap, baseY: 76, phase: idx * 0.8 });

      const name = new PIXI.Text(toy.name, new PIXI.TextStyle({
        fontFamily: getHeavyFont(), fontSize: 16, fontWeight: 'bold', fill: 0x1A3D6B,
      }));
      name.anchor.set(0.5);
      name.position.set(w / 2, h - 28);
      card.addChild(name);
    } else {
      const qCircle = new PIXI.Graphics();
      qCircle.beginFill(0xDCEAF8, 1);
      qCircle.drawCircle(w / 2, 76, 36);
      qCircle.endFill();
      card.addChild(qCircle);

      const qMark = new PIXI.Text('?', new PIXI.TextStyle({
        fontFamily: getHeavyFont(), fontSize: 44, fontWeight: 'bold', fill: 0x8CB2D8,
      }));
      qMark.anchor.set(0.5);
      qMark.position.set(w / 2, 76);
      card.addChild(qMark);

      const locked = new PIXI.Text('待解锁', new PIXI.TextStyle({
        fontFamily: getHeavyFont(), fontSize: 15, fontWeight: 'bold', fill: 0x7A9ABB,
      }));
      locked.anchor.set(0.5);
      locked.position.set(w / 2, h - 28);
      card.addChild(locked);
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
    hero.position.set(cx, cy - 58);
    hero.scale.set(0.01);
    hero.visible = false;
    if (res.toy) this._mountToyTexture(hero, res.toy, 178);
    this._revealLayer.addChild(hero);
    this._revealHero = hero;

    const info = new PIXI.Container();
    info.position.set(cx, cy + 190);
    info.alpha = 0;
    this._revealLayer.addChild(info);
    this._revealInfo = info;

    if (res.toy) {
      const st = RARITY_STYLE[res.toy.rarity];
      const badgeStr = res.isNew ? `✨ 新藏品 · ${st.label}` : `已拥有 · 星尘 +${res.shardsGained ?? 1}`;
      const badge = new PIXI.Text(badgeStr, createCandyTextStyle({
        fontSize: 26,
        fill: res.isNew ? ['#FFFFFF', '#FFE875'] : '#CBE8FF',
        stroke: res.isNew ? 0x8F4C04 : 0x0B2D70,
        strokeThickness: 5,
        shadowDistance: 2,
      }));
      badge.anchor.set(0.5);
      badge.y = -32;
      info.addChild(badge);

      const tName = new PIXI.Text(res.toy.name, createCandyTextStyle({
        fontSize: 44,
        fill: ['#FFFFFF', res.toy.rarity === 'legend' ? '#FFE169' : '#E0F2FE'],
        stroke: 0x0C3482,
        strokeThickness: 7,
        shadowDistance: 3,
      }));
      tName.anchor.set(0.5);
      tName.y = 24;
      info.addChild(tName);

      if (res.shardBonusProp) {
        const bonusTxt = new PIXI.Text(`星尘满额！额外送【${res.shardBonusProp.name}×1】`, createCandyTextStyle({
          fontSize: 22,
          fill: '#FFE875',
          stroke: 0x8F4705,
          strokeThickness: 4,
          shadowDistance: 1.5,
        }));
        bonusTxt.anchor.set(0.5);
        bonusTxt.y = 76;
        info.addChild(bonusTxt);
      }

      const okBtn = createJellyButton({
        label: '收下啦',
        variant: 'jade',
        width: 300,
        height: 82,
        fontSize: 30,
        onTap: () => {
          this._revealActive = false;
          this._revealLayer.visible = false;
          this._renderContent();
        },
      });
      okBtn.y = res.shardBonusProp ? 148 : 118;
      info.addChild(okBtn);
    }

    AudioManager.play('gachaRoll');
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
      this._revealClock += dt;
      if (!this._revealPopped) {
        if (this._revealCapsuleClosed && !this._revealCapsuleClosed.destroyed) {
          const shake = Math.sin(this._revealClock * 42) * 0.14 * Math.min(1, this._revealClock / 0.2);
          this._revealCapsuleClosed.rotation = shake;
          const sq = 1 + Math.sin(this._revealClock * 28) * 0.05;
          this._revealCapsuleClosed.scale.set(sq, 2 - sq);
        }
        if (this._revealClock >= 0.56) {
          this._revealPopped = true;
          AudioManager.play('propSuccess');
          Platform.vibrateShort('medium');
          if (this._revealCapsuleClosed) this._revealCapsuleClosed.visible = false;
          if (this._revealCapsuleOpen) this._revealCapsuleOpen.visible = true;
          if (this._revealHero) {
            this._revealHero.visible = true;
            TweenManager.to({ target: this._revealHero.scale, props: { x: 1, y: 1 }, duration: 0.36, ease: Ease.easeOutBack });
          }
          if (this._revealGlow) {
            TweenManager.to({ target: this._revealGlow.scale, props: { x: 1.45, y: 1.45 }, duration: 0.38, ease: Ease.easeOutQuad });
          }
          if (this._revealInfo) {
            TweenManager.to({ target: this._revealInfo, props: { alpha: 1 }, duration: 0.24, delay: 0.14 });
          }
        }
      } else if (this._revealHero && !this._revealHero.destroyed) {
        const baseY = Math.round(Game.logicHeight * 0.48) - 58;
        this._revealHero.y = baseY + Math.sin(this._revealClock * 3.2) * 7;
      }
    }
  }
}
