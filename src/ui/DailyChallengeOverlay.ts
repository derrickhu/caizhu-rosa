import * as PIXI from 'pixi.js';
import { Game } from '@/core/Game';
import { TweenManager, Ease } from '@/core/TweenManager';
import { AudioManager } from '@/core/AudioManager';
import { Platform } from '@/core/PlatformService';
import {
  DAILY_CHALLENGE_CLEAR_COINS,
  DAILY_CHALLENGE_TARGET_SCORE,
  DAILY_STREAK_REWARDS,
  DailyChallengeManager,
} from '@/managers/DailyChallengeManager';
import { addImageSprite } from '@/utils/imageTexture';
import { createCandyTextStyle, getHeavyFont } from '@/utils/fontLoader';
import { createCreamModalPanel, createJellyButton } from '@/ui/NineSliceUi';

const UI = 'subpkg_assets/images/ui/';
const PANEL_W = 594;
const PANEL_H = 684;

/**
 * Bright Toy Boutique Daily Same-Seed Challenge Prep & 1/3/7-Day Streak Reward Modal.
 * Replaces blind instant jumps from HomeScene so players see fairness, coin payouts & streak hooks!
 */
export class DailyChallengeOverlay extends PIXI.Container {
  private _panel = new PIXI.Container();
  private _bodyLayer = new PIXI.Container();
  private _onStart: (() => void) | null = null;
  private _busy = false;

  constructor() {
    super();
    this.visible = false;
    this.eventMode = 'static';

    const backdrop = new PIXI.Graphics();
    backdrop.beginFill(0x0B265C, 0.64);
    backdrop.drawRect(0, 0, Game.logicWidth, Game.logicHeight);
    backdrop.endFill();
    backdrop.eventMode = 'static';
    backdrop.on('pointerdown', () => this.hide());
    this.addChild(backdrop);

    this._panel.eventMode = 'static';
    this._panel.on('pointerdown', (e) => e.stopPropagation());
    this.addChild(this._panel);

    const shell = createCreamModalPanel({
      width: PANEL_W,
      height: PANEL_H,
      title: '每日巅峰赛',
      onClose: () => this.hide(),
    });
    this._panel.addChild(shell);
    this._panel.addChild(this._bodyLayer);
  }

  show(onStart: () => void): void {
    this._onStart = onStart;
    this._busy = false;
    this._renderBody();

    this._panel.x = Game.logicWidth / 2;
    this._panel.y = Game.logicHeight / 2;
    this._panel.scale.set(0.62);
    this._panel.alpha = 0;
    this.visible = true;

    TweenManager.to({ target: this._panel.scale, props: { x: 1, y: 1 }, duration: 0.28, ease: Ease.easeOutBack });
    TweenManager.to({ target: this._panel, props: { alpha: 1 }, duration: 0.18 });
  }

  hide(): void {
    this.visible = false;
    this._onStart = null;
  }

  private _renderBody(): void {
    this._bodyLayer.removeChildren().forEach((c) => c.destroy({ children: true }));
    const innerW = PANEL_W - 88;

    // 1. Subtitle pill (Date + Fair Same-Seed Badge)
    const dateSub = new PIXI.Text(`${DailyChallengeManager.todayDateKey} · 全服同种子零道具公平冲榜`, new PIXI.TextStyle({
      fontFamily: getHeavyFont(), fontSize: 19, fontWeight: 'bold', fill: 0x2467A8,
    }));
    dateSub.anchor.set(0.5);
    dateSub.y = -242;
    this._bodyLayer.addChild(dateSub);

    // 2. Hero Goal & Today Best Card
    const card = new PIXI.Graphics();
    card.beginFill(0xEAF4FF, 1);
    card.lineStyle(2, 0xCFE6FA, 1);
    card.drawRoundedRect(-innerW / 2, -206, innerW, 186, 26);
    card.endFill();
    this._bodyLayer.addChild(card);

    const coinIcon = new PIXI.Container();
    coinIcon.position.set(-148, -148);
    this._bodyLayer.addChild(coinIcon);
    addImageSprite(coinIcon, `${UI}icon_gacha_coin_3d.png`, (sp) => {
      sp.anchor.set(0.5);
      sp.width = 74;
      sp.height = 74;
    });

    const goalLine = new PIXI.Text(`达标 ${DAILY_CHALLENGE_TARGET_SCORE} 分 · 立得 +${DAILY_CHALLENGE_CLEAR_COINS} 扭蛋币`, new PIXI.TextStyle({
      fontFamily: getHeavyFont(), fontSize: 23, fontWeight: 'bold', fill: 0x1A3D6B,
    }));
    goalLine.anchor.set(0, 0.5);
    goalLine.position.set(-96, -162);
    this._bodyLayer.addChild(goalLine);

    const statusLine = DailyChallengeManager.completedToday
      ? `✅ 今日已达标！最高分 ${DailyChallengeManager.bestScoreToday}`
      : DailyChallengeManager.bestScoreToday > 0
        ? `今日最高 ${DailyChallengeManager.bestScoreToday} / ${DAILY_CHALLENGE_TARGET_SCORE} 分`
        : '今日尚未挑战，首局完全免费！';
    const subStatus = new PIXI.Text(statusLine, new PIXI.TextStyle({
      fontFamily: getHeavyFont(), fontSize: 19, fontWeight: 'bold', fill: DailyChallengeManager.completedToday ? 0x168A3E : 0x4E7299,
    }));
    subStatus.anchor.set(0, 0.5);
    subStatus.position.set(-96, -124);
    this._bodyLayer.addChild(subStatus);

    // Flame Streak strip inside hero card
    const flameWrap = new PIXI.Container();
    flameWrap.position.set(-148, -66);
    this._bodyLayer.addChild(flameWrap);
    addImageSprite(flameWrap, `${UI}icon_streak_flame_3d.png`, (sp) => {
      sp.anchor.set(0.5);
      sp.width = 48;
      sp.height = 48;
    });

    const streakTxt = new PIXI.Text(`当前连签 ${DailyChallengeManager.streakDays} 天（累计 ${DailyChallengeManager.totalCompletedDays} 天）`, new PIXI.TextStyle({
      fontFamily: getHeavyFont(), fontSize: 20, fontWeight: 'bold', fill: 0xB45309,
    }));
    streakTxt.anchor.set(0, 0.5);
    streakTxt.position.set(-112, -66);
    this._bodyLayer.addChild(streakTxt);

    // 3. 1 / 3 / 7-Day Streak Reward Chest Row
    const chestHdr = new PIXI.Text('连续达标宝箱（7日循环）', new PIXI.TextStyle({
      fontFamily: getHeavyFont(), fontSize: 21, fontWeight: 'bold', fill: 0x1A3D6B,
    }));
    chestHdr.anchor.set(0.5);
    chestHdr.y = 14;
    this._bodyLayer.addChild(chestHdr);

    const cardW = 152;
    const gap = 22;
    const startX = -(cardW * 3 + gap * 2) / 2 + cardW / 2;
    const cycleDay = DailyChallengeManager.streakCycleDay;

    DAILY_STREAK_REWARDS.forEach((r, idx) => {
      const cx = startX + idx * (cardW + gap);
      const cy = 108;
      const claimable = DailyChallengeManager.canClaimStreakTier(r.day);
      const claimed = DailyChallengeManager.isStreakTierClaimed(r.day)
        || (r.day === 1 && DailyChallengeManager.completedToday);

      const box = new PIXI.Container();
      box.position.set(cx, cy);
      box.eventMode = 'static';
      box.cursor = claimable ? 'pointer' : 'default';
      box.hitArea = new PIXI.RoundedRectangle(-cardW / 2, -64, cardW, 128, 22);

      const g = new PIXI.Graphics();
      if (claimable) {
        g.lineStyle(3, 0x2ED658, 1);
        g.beginFill(0xE8FFF0, 1);
      } else if (claimed) {
        g.lineStyle(2, 0xCBD5E1, 1);
        g.beginFill(0xF1F5F9, 1);
      } else {
        g.lineStyle(2, 0xCFE6FA, 1);
        g.beginFill(0xFFFFFF, 1);
      }
      g.drawRoundedRect(-cardW / 2, -62, cardW, 124, 22);
      g.endFill();
      box.addChild(g);

      const dayLabel = new PIXI.Text(`连签 ${r.day} 天`, new PIXI.TextStyle({
        fontFamily: getHeavyFont(), fontSize: 18, fontWeight: 'bold',
        fill: claimable ? 0x168A3E : claimed ? 0x64748B : 0x1A3D6B,
      }));
      dayLabel.anchor.set(0.5);
      dayLabel.y = -34;
      box.addChild(dayLabel);

      const rewardTxt = new PIXI.Text(r.label, createCandyTextStyle({
        fontSize: 17,
        fill: claimable ? '#FFFFFF' : '#FFE875',
        stroke: claimable ? 0x0E6B20 : 0x8F4C04,
        strokeThickness: 3.5,
        shadowDistance: 1,
      }));
      rewardTxt.anchor.set(0.5);
      rewardTxt.y = 4;
      box.addChild(rewardTxt);

      const stateStr = claimable ? '点击领取' : claimed ? '已领取' : `还差 ${Math.max(1, r.day - cycleDay)} 天`;
      const stTxt = new PIXI.Text(stateStr, new PIXI.TextStyle({
        fontFamily: getHeavyFont(), fontSize: 14, fontWeight: 'bold',
        fill: claimable ? 0x168A3E : claimed ? 0x94A3B8 : 0x5B7B9E,
      }));
      stTxt.anchor.set(0.5);
      stTxt.y = 39;
      box.addChild(stTxt);

      if (claimable) {
        box.on('pointertap', () => {
          const got = DailyChallengeManager.claimStreakTier(r.day);
          if (got) {
            AudioManager.play('propSuccess');
            Platform.showToast(`连签 ${got.day} 天奖励：${got.label}`, 'success');
            this._renderBody();
          }
        });
      }

      this._bodyLayer.addChild(box);
    });

    // 4. Primary Action Button
    const isFree = DailyChallengeManager.isFreeAttemptAvailable;
    const playBtn = createJellyButton({
      label: isFree ? '免费挑战今日棋局' : '看视频刷新纪录',
      variant: isFree ? 'jade' : 'honey',
      width: 404,
      height: 88,
      fontSize: 28,
      adTicket: !isFree,
      onTap: () => void this._handlePlay(),
    });
    playBtn.y = 246;
    this._bodyLayer.addChild(playBtn);
  }

  private async _handlePlay(): Promise<void> {
    if (this._busy) return;
    this._busy = true;
    try {
      const allowed = await DailyChallengeManager.requestPlayEntry('home');
      if (!allowed) return;
      const start = this._onStart;
      this.hide();
      start?.();
    } finally {
      this._busy = false;
    }
  }
}
