import * as PIXI from 'pixi.js';
import { Game } from '@/core/Game';
import { BALL_PALETTE } from '@/config/GameConfig';
import { addImageSprite } from '@/utils/imageTexture';
import { getActiveBeadTexture } from '@/utils/workshopBeadLoader';
import {
  WORKSHOP_EXHIBITS,
  WORKSHOP_SHELVES,
  WorkshopManager,
  type WorkshopExhibitDef,
} from '@/managers/WorkshopManager';
import { TweenManager, Ease } from '@/core/TweenManager';
import { AudioManager } from '@/core/AudioManager';
import { Platform } from '@/core/PlatformService';

/**
 * 明亮清新 2D 休闲风「手链图鉴屋」（3 排 × 4 款 = 12 条可爱多巴胺手链藏品）
 * - 奶油白 + 天蓝薄荷 2D 糖果陈列柜，彻底统一全游戏轻松明快画风
 * - 集齐任意一排即解锁对应限定彩珠皮肤，打通长线收集闭环
 */
export class WorkshopOverlay extends PIXI.Container {
  private _panel: PIXI.Container;
  private _content: PIXI.Container;
  private _coinsText: PIXI.Text;
  private _countText: PIXI.Text;
  private _onChanged: (() => void) | null = null;

  constructor(onChanged?: () => void) {
    super();
    this.visible = false;
    this._onChanged = onChanged ?? null;

    const W = Game.logicWidth;
    const H = Game.logicHeight;

    const backdrop = new PIXI.Graphics();
    backdrop.beginFill(0x142A5C, 0.56);
    backdrop.drawRect(0, 0, W, H);
    backdrop.endFill();
    backdrop.eventMode = 'static';
    this.addChild(backdrop);

    this._panel = new PIXI.Container();
    this._panel.x = W / 2;
    this._panel.y = H / 2 + 12;
    this.addChild(this._panel);

    const panelW = Math.min(672, W - 36);
    const panelH = Math.min(1020, H - Game.safeTop - 80);

    // Bright 2D candy showcase frame (mint-sky rim + creamy white body)
    const bg = new PIXI.Graphics();
    bg.beginFill(0x164E85, 0.25);
    bg.drawRoundedRect(-panelW / 2, -panelH / 2 + 8, panelW, panelH, 34);
    bg.endFill();

    bg.lineStyle(6, 0x5AD2D6, 1);
    bg.beginFill(0xFFFDF8, 0.99);
    bg.drawRoundedRect(-panelW / 2, -panelH / 2, panelW, panelH, 32);
    bg.endFill();

    // Cheerful sky-blue glossy header band
    bg.lineStyle(0);
    bg.beginFill(0x38BDF8, 0.96);
    bg.drawRoundedRect(-panelW / 2 + 8, -panelH / 2 + 8, panelW - 16, 108, 24);
    bg.endFill();

    bg.beginFill(0xFFFFFF, 0.28);
    bg.drawRoundedRect(-panelW / 2 + 24, -panelH / 2 + 14, panelW - 48, 26, 13);
    bg.endFill();
    this._panel.addChild(bg);

    const title = new PIXI.Text('手链图鉴屋', new PIXI.TextStyle({
      fontSize: 34,
      fill: 0xFFFFFF,
      stroke: 0x165396,
      strokeThickness: 6,
      fontWeight: 'bold',
      fontFamily: 'PingFang SC, Microsoft YaHei, Arial',
    }));
    title.anchor.set(0.5, 0.5);
    title.x = 0;
    title.y = -panelH / 2 + 40;
    this._panel.addChild(title);

    this._coinsText = new PIXI.Text('匠心币: 0', new PIXI.TextStyle({
      fontSize: 21,
      fill: 0xFEF9C3,
      stroke: 0x1D4E89,
      strokeThickness: 4,
      fontWeight: 'bold',
      fontFamily: 'PingFang SC, Microsoft YaHei, Arial',
    }));
    this._coinsText.anchor.set(0, 0.5);
    this._coinsText.x = -panelW / 2 + 28;
    this._coinsText.y = -panelH / 2 + 88;
    this._panel.addChild(this._coinsText);

    this._countText = new PIXI.Text('已收集 0/12', new PIXI.TextStyle({
      fontSize: 21,
      fill: 0xFFFFFF,
      stroke: 0x1D4E89,
      strokeThickness: 4,
      fontWeight: 'bold',
      fontFamily: 'PingFang SC, Microsoft YaHei, Arial',
    }));
    this._countText.anchor.set(1, 0.5);
    this._countText.x = panelW / 2 - 28;
    this._countText.y = -panelH / 2 + 88;
    this._panel.addChild(this._countText);

    // Cute glossy coral-pink close button
    const closeBtn = new PIXI.Container();
    closeBtn.x = panelW / 2 - 38;
    closeBtn.y = -panelH / 2 + 40;
    closeBtn.eventMode = 'static';
    closeBtn.cursor = 'pointer';
    closeBtn.hitArea = new PIXI.Circle(0, 0, 28);
    const cg = new PIXI.Graphics();
    cg.beginFill(0xFB7185, 1);
    cg.lineStyle(3, 0xFFFDF8, 0.98);
    cg.drawCircle(0, 0, 22);
    cg.endFill();
    closeBtn.addChild(cg);
    const ct = new PIXI.Text('✕', new PIXI.TextStyle({
      fontSize: 22,
      fill: 0xFFFFFF,
      fontWeight: 'bold',
      fontFamily: 'Arial',
    }));
    ct.anchor.set(0.5, 0.5);
    closeBtn.addChild(ct);
    closeBtn.on('pointerdown', () => {
      AudioManager.play('button');
      this.hide();
    });
    this._panel.addChild(closeBtn);

    this._content = new PIXI.Container();
    this._panel.addChild(this._content);

    this._renderShelves(panelW, panelH);
  }

  private _renderShelves(panelW: number, panelH: number): void {
    this._content.removeChildren();
    this._coinsText.text = `匠心币: ${WorkshopManager.coins}`;
    this._countText.text = `已收集 ${WorkshopManager.unlockedCount}/${WorkshopManager.totalExhibits}`;

    const topY = -panelH / 2 + 128;
    const availH = panelH - 146;
    const shelfH = Math.floor(availH / 3);
    const innerW = panelW - 38;
    const cardGap = 12;
    const cardW = Math.floor((innerW - cardGap * 3) / 4);
    const cardH = Math.min(200, shelfH - 48);

    WORKSHOP_SHELVES.forEach((shelfDef, sIdx) => {
      const sy = topY + sIdx * shelfH;
      const done = WorkshopManager.isShelfCompleted(shelfDef.shelf);

      const header = new PIXI.Text(
        `${shelfDef.title} · ${done ? '✓ 已解锁奖励皮肤' : shelfDef.rewardLabel}`,
        new PIXI.TextStyle({
          fontSize: 19,
          fill: done ? 0x059669 : 0x2563EB,
          fontWeight: 'bold',
          fontFamily: 'PingFang SC, Microsoft YaHei, Arial',
        }),
      );
      header.x = -innerW / 2 + 4;
      header.y = sy + 4;
      this._content.addChild(header);

      const items = WORKSHOP_EXHIBITS.filter(e => e.shelf === shelfDef.shelf);
      items.forEach((item, idx) => {
        const card = this._createExhibitCard(item, cardW, cardH, panelW, panelH);
        card.x = -innerW / 2 + idx * (cardW + cardGap) + cardW / 2;
        card.y = sy + 36 + cardH / 2;
        this._content.addChild(card);
      });
    });
  }

  private _createExhibitCard(
    item: WorkshopExhibitDef,
    w: number,
    h: number,
    panelW: number,
    panelH: number,
  ): PIXI.Container {
    const unlocked = WorkshopManager.isUnlocked(item.id);
    const canAfford = !unlocked && WorkshopManager.coins >= item.cost;

    const card = new PIXI.Container();
    card.eventMode = 'static';
    card.cursor = unlocked ? 'default' : 'pointer';
    card.hitArea = new PIXI.RoundedRectangle(-w / 2, -h / 2, w, h, 18);

    const g = new PIXI.Graphics();
    g.lineStyle(2.5, unlocked ? 0x34D399 : canAfford ? 0xF59E0B : 0xBFDBFE, 0.95);
    g.beginFill(unlocked ? 0xECFDF5 : 0xEFF6FF, 0.98);
    g.drawRoundedRect(-w / 2, -h / 2, w, h, 18);
    g.endFill();
    card.addChild(g);

    // Cute 2D pearl+bow bracelet ring + real 2D candy-crystal beads
    const ringSize = Math.min(82, Math.floor(w * 0.56));
    const artHolder = new PIXI.Container();
    artHolder.y = -22;
    card.addChild(artHolder);

    addImageSprite(artHolder, 'subpkg_level/images/bracelet_cord_ring.png', (sp) => {
      sp.anchor.set(0.5, 0.5);
      sp.width = ringSize;
      sp.height = ringSize;
      sp.alpha = unlocked ? 1 : 0.45;
    });

    const r = ringSize * 0.39;
    const beadSz = Math.round(ringSize * 0.29);
    const beadN = 5;
    for (let i = 0; i < beadN; i++) {
      const a = Math.PI * 0.56 + (i / (beadN - 1)) * Math.PI * 1.44;
      const cIdx = item.beadColors[i % item.beadColors.length];
      const bx = Math.cos(a) * r;
      const by = Math.sin(a) * r;
      const tex = getActiveBeadTexture(cIdx);
      if (tex) {
        const sp = new PIXI.Sprite(tex);
        sp.anchor.set(0.5, 0.5);
        sp.x = bx;
        sp.y = by;
        sp.width = beadSz;
        sp.height = beadSz;
        sp.alpha = unlocked ? 1 : 0.40;
        artHolder.addChild(sp);
      } else {
        const pal = BALL_PALETTE[cIdx] ?? BALL_PALETTE[0];
        const dot = new PIXI.Graphics();
        dot.beginFill(pal[0], unlocked ? 1 : 0.40);
        dot.drawCircle(bx, by, beadSz * 0.44);
        dot.endFill();
        artHolder.addChild(dot);
      }
    }

    const nameText = new PIXI.Text(item.name, new PIXI.TextStyle({
      fontSize: 17,
      fill: unlocked ? 0x065F46 : 0x1E3A8A,
      fontWeight: 'bold',
      fontFamily: 'PingFang SC, Microsoft YaHei, Arial',
      align: 'center',
    }));
    nameText.anchor.set(0.5, 0.5);
    nameText.y = 24;
    card.addChild(nameText);

    const pill = new PIXI.Graphics();
    pill.beginFill(unlocked ? 0x10B981 : canAfford ? 0xF59E0B : 0xCBD5E1, 0.98);
    pill.drawRoundedRect(-w / 2 + 12, h / 2 - 40, w - 24, 30, 15);
    pill.endFill();
    card.addChild(pill);

    const statusText = new PIXI.Text(
      unlocked ? '✓ 已收集' : `${item.cost} 币解锁`,
      new PIXI.TextStyle({
        fontSize: 15,
        fill: unlocked || canAfford ? 0xFFFFFF : 0x475569,
        fontWeight: 'bold',
        fontFamily: 'PingFang SC, Microsoft YaHei, Arial',
      }),
    );
    statusText.anchor.set(0.5, 0.5);
    statusText.y = h / 2 - 25;
    card.addChild(statusText);

    if (!unlocked) {
      card.on('pointerdown', () => {
        AudioManager.play('button');
        const res = WorkshopManager.unlockExhibit(item.id);
        if (res.ok) {
          AudioManager.play('propSuccess');
          if (res.shelfCompleted) {
            Platform.showToast(`🎉 集齐一排！${res.shelfCompleted.rewardLabel}`, 'success');
          } else {
            Platform.showToast(`已收藏「${item.name}」！`, 'success');
          }
          this._renderShelves(panelW, panelH);
          this._onChanged?.();
        } else if (res.reason === 'coins') {
          Platform.showToast(`还差 ${item.cost - WorkshopManager.coins} 匠心币，闯关/经典均可赚取`);
        }
      });
    }

    return card;
  }

  show(): void {
    const W = Game.logicWidth;
    const H = Game.logicHeight;
    const panelW = Math.min(672, W - 36);
    const panelH = Math.min(1020, H - Game.safeTop - 80);
    this._renderShelves(panelW, panelH);

    this.visible = true;
    this._panel.scale.set(0.85);
    this._panel.alpha = 0;
    TweenManager.to({ target: this._panel.scale, props: { x: 1, y: 1 }, duration: 0.24, ease: Ease.easeOutBack });
    TweenManager.to({ target: this._panel, props: { alpha: 1 }, duration: 0.2 });
  }

  hide(): void {
    this.visible = false;
  }
}
