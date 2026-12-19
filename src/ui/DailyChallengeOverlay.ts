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
import {
  createBoutiqueCard,
  createBoutiqueGaugeShell,
  createClaimedStamp,
  createCreamModalPanel,
  createDividerLine,
  createJellyButton,
  createRewardIconCluster,
  type RewardIconItem,
} from '@/ui/NineSliceUi';

const UI = 'subpkg_assets/images/ui/';
const PANEL_W = 588;
const PANEL_H = 668;

/**
 * Bright Toy Boutique Daily Same-Seed Challenge Modal (v2.2.0 — Integrated Art-First Standard):
 *  - ZERO procedural drawRoundedRect boxes or text reward strings
 *  - Frameless goal progress bar with 3D coin payoff + 3 sculpted 9-slice streak cards + real 3D icon clusters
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
    const innerW = PANEL_W - 92;

    // 1. Frameless Concise Header (裸排即高级 — ZERO inner card box!)
    const sub = new PIXI.Text(`全服同盘 · 目标 ${DAILY_CHALLENGE_TARGET_SCORE} 分`, new PIXI.TextStyle({
      fontFamily: getHeavyFont(), fontSize: 22, fontWeight: 'bold', fill: 0x2467A8,
    }));
    sub.anchor.set(0.5);
    sub.y = -236;
    this._bodyLayer.addChild(sub);

    // 2. Frameless Goal Progress Row: 3D Coin Payoff + Sculpted 9-Slice Gauge Bar
    const goalY = -168;
    const coinWrap = new PIXI.Container();
    coinWrap.position.set(-innerW / 2 + 58, goalY);
    addImageSprite(coinWrap, `${UI}icon_gacha_coin_3d.png`, (sp) => {
      sp.anchor.set(0.5); sp.width = 58; sp.height = 58; sp.y = -6;
    });
    const coinPlus = new PIXI.Text(`+${DAILY_CHALLENGE_CLEAR_COINS}`, new PIXI.TextStyle({
      fontFamily: getHeavyFont(), fontSize: 22, fontWeight: 'bold', fill: 0xB86204,
    }));
    coinPlus.anchor.set(0.5);
    coinPlus.y = 32;
    coinWrap.addChild(coinPlus);
    this._bodyLayer.addChild(coinWrap);

    const barW = 342;
    const barH = 38;
    const barX = 48;
    const barShell = createBoutiqueGaugeShell(barW, barH);
    barShell.position.set(barX, goalY + 6);
    this._bodyLayer.addChild(barShell);

    const best = DailyChallengeManager.bestScoreToday;
    const ratio = Math.min(1, best / Math.max(1, DAILY_CHALLENGE_TARGET_SCORE));
    const fillW = Math.round((barW - 14) * ratio);
    if (fillW > 6) {
      const fill = new PIXI.Graphics();
      const fillH = barH - 12;
      fill.beginFill(DailyChallengeManager.completedToday ? 0x2ED658 : 0xFFAE1F, 1);
      fill.drawRoundedRect(barX - barW / 2 + 7, goalY + 6 - fillH / 2, fillW, fillH, fillH / 2);
      fill.endFill();
      fill.beginFill(0xFFF9D6, 0.48);
      fill.drawRoundedRect(barX - barW / 2 + 11, goalY + 6 - fillH / 2 + 2, Math.max(0, fillW - 8), fillH * 0.34, 4);
      fill.endFill();
      this._bodyLayer.addChild(fill);
    }

    const barTopLabel = new PIXI.Text(
      DailyChallengeManager.completedToday ? '今日已达标' : '今日最高分',
      new PIXI.TextStyle({
        fontFamily: getHeavyFont(),
        fontSize: 18,
        fontWeight: 'bold',
        fill: DailyChallengeManager.completedToday ? 0x168A3E : 0x4E7299,
      }),
    );
    barTopLabel.anchor.set(0, 0.5);
    barTopLabel.position.set(barX - barW / 2 + 6, goalY - 26);
    this._bodyLayer.addChild(barTopLabel);

    const barNum = new PIXI.Text(`${best} / ${DAILY_CHALLENGE_TARGET_SCORE}`, createCandyTextStyle({
      fontSize: 19, fill: '#FFFFFF', stroke: 0x0B265C, strokeThickness: 3.5, shadowDistance: 1,
    }));
    barNum.anchor.set(0.5);
    barNum.position.set(barX, goalY + 5);
    this._bodyLayer.addChild(barNum);

    const div = createDividerLine(innerW);
    div.y = -104;
    this._bodyLayer.addChild(div);

    // 3. Streak Rewards Header (裸排: left title + right flame streak)
    const sHeadY = -72;
    const sHead = new PIXI.Text('连签宝箱', new PIXI.TextStyle({
      fontFamily: getHeavyFont(), fontSize: 23, fontWeight: 'bold', fill: 0x1A3D6B,
    }));
    sHead.anchor.set(0, 0.5);
    sHead.position.set(-innerW / 2 + 4, sHeadY);
    this._bodyLayer.addChild(sHead);

    const streakVal = new PIXI.Text(`已连签 ${DailyChallengeManager.streakDays} 天`, new PIXI.TextStyle({
      fontFamily: getHeavyFont(), fontSize: 20, fontWeight: 'bold', fill: 0xD9581A,
    }));
    streakVal.anchor.set(1, 0.5);
    streakVal.position.set(innerW / 2 - 4, sHeadY);
    this._bodyLayer.addChild(streakVal);

    const flame = new PIXI.Container();
    flame.position.set(innerW / 2 - streakVal.width - 20, sHeadY - 1);
    addImageSprite(flame, `${UI}icon_streak_flame_3d.png`, (sp) => {
      sp.anchor.set(0.5); sp.width = 28; sp.height = 28;
    });
    this._bodyLayer.addChild(flame);

    // 4. 3 Sculpted 9-Slice Streak Cards + Real 3D Icon Reward Clusters (ZERO prose reward strings!)
    const gap = 14;
    const cardW = Math.floor((innerW - gap * 2) / 3);
    const cardH = 204;
    const cardCenterY = 58;
    const cycleDay = DailyChallengeManager.streakCycleDay;

    DAILY_STREAK_REWARDS.forEach((tier, idx) => {
      const claimed = DailyChallengeManager.isStreakTierClaimed(tier.day);
      const canClaim = DailyChallengeManager.canClaimStreakTier(tier.day);
      const cx = -innerW / 2 + cardW / 2 + idx * (cardW + gap);

      const box = new PIXI.Container();
      box.position.set(cx, cardCenterY);
      box.addChild(createBoutiqueCard(canClaim ? 'gold' : 'porcelain', cardW, cardH));

      const dayTxt = new PIXI.Text(`第 ${tier.day} 天`, new PIXI.TextStyle({
        fontFamily: getHeavyFont(),
        fontSize: 20,
        fontWeight: 'bold',
        fill: canClaim ? 0x9A4B04 : 0x1A3D6B,
      }));
      dayTxt.anchor.set(0.5);
      dayTxt.y = -cardH / 2 + 26;
      box.addChild(dayTxt);

      const rewardItems: RewardIconItem[] = [];
      if (tier.prop) rewardItems.push({ kind: tier.prop.type, count: tier.prop.count });
      if (tier.coins > 0) rewardItems.push({ kind: 'coin', count: tier.coins });

      const cluster = createRewardIconCluster(rewardItems, {
        iconSize: rewardItems.length === 1 ? 56 : 44,
        gap: 8,
        fontSize: 18,
      });
      cluster.position.set(0, -6);
      if (claimed) cluster.alpha = 0.55;
      box.addChild(cluster);

      if (claimed) {
        const stamp = createClaimedStamp(48);
        stamp.position.set(0, cardH / 2 - 36);
        box.addChild(stamp);
      } else if (canClaim) {
        const claimBtn = createJellyButton({
          label: '领取',
          variant: 'jade',
          width: 108,
          height: 42,
          fontSize: 21,
          onTap: () => {
            const got = DailyChallengeManager.claimStreakTier(tier.day);
            if (got) {
              AudioManager.play('propSuccess');
              Platform.showToast('连签宝箱已领取', 'success');
              this._renderBody();
            }
          },
        });
        claimBtn.position.set(0, cardH / 2 - 36);
        box.addChild(claimBtn);
      } else {
        const prog = new PIXI.Text(`${Math.min(tier.day, cycleDay)} / ${tier.day}`, new PIXI.TextStyle({
          fontFamily: getHeavyFont(), fontSize: 18, fontWeight: 'bold', fill: 0x6A8DB3,
        }));
        prog.anchor.set(0.5);
        prog.position.set(0, cardH / 2 - 30);
        box.addChild(prog);
      }

      this._bodyLayer.addChild(box);
    });

    // 5. Primary Clean-Verb Action CTA
    const isFree = DailyChallengeManager.isFreeAttemptAvailable;
    const startBtn = createJellyButton({
      label: isFree ? '开始挑战' : '再战一次',
      variant: isFree ? 'jade' : 'honey',
      width: 392,
      height: 86,
      fontSize: 32,
      adTicket: !isFree,
      onTap: () => { void this._handleStartTap(); },
    });
    startBtn.y = PANEL_H / 2 - 84;
    this._bodyLayer.addChild(startBtn);
  }

  private async _handleStartTap(): Promise<void> {
    if (this._busy) return;
    this._busy = true;
    try {
      const ok = await DailyChallengeManager.requestPlayEntry('home');
      if (!ok) return;
      const cb = this._onStart;
      this.hide();
      cb?.();
    } finally {
      this._busy = false;
    }
  }
}
