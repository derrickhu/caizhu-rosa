import * as PIXI from 'pixi.js';
import { Game } from '@/core/Game';
import { TweenManager, Ease } from '@/core/TweenManager';
import { AudioManager } from '@/core/AudioManager';
import { Platform } from '@/core/PlatformService';
import { EventBus } from '@/core/EventBus';
import {
  DAILY_CHALLENGE_CLEAR_COINS,
  DAILY_CHALLENGE_TARGET_SCORE,
  DAILY_STREAK_REWARDS,
  DailyChallengeManager,
} from '@/managers/DailyChallengeManager';
import { addImageSprite } from '@/utils/imageTexture';
import { createCandyTextStyle, getHeavyFont } from '@/utils/fontLoader';
import {
  createBoutiqueGaugeShell,
  createCreamModalPanel,
  createDividerLine,
  createJellyButton,
  createMilestoneTrack,
  createStageBanner,
  type MilestoneTrackFloatTarget,
  type MilestoneTrackNode,
  type RewardIconItem,
} from '@/ui/NineSliceUi';

const UI = 'subpkg_assets/images/ui/';
const PANEL_W = 612;
const PANEL_H = 748;

/**
 * Bright Toy Boutique Daily Same-Seed Challenge Modal (v2.3.0 — Structural Redesign):
 *  - ZERO white-on-white card grids or squished micro-buttons!
 *  - Top Royal-Blue & Champagne-Gold Hero Stage Banner (3D Coin payoff + Target Score + Sculpted Gauge)
 *  - Middle Unified Horizontal 7-Day Streak Progress Rail (matching ToyCollection visual grammar)
 *  - Bottom Single Focal Primary Action CTA (领取连签礼 -> 开始挑战 / 再战一次)
 */
export class DailyChallengeOverlay extends PIXI.Container {
  private _panel = new PIXI.Container();
  private _bodyLayer = new PIXI.Container();
  private _onStart: (() => void) | null = null;
  private _busy = false;
  private _clock = 0;
  private _floatNodes: MilestoneTrackFloatTarget[] = [];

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
    this._clock = 0;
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

  update(dt: number): void {
    if (!this.visible || this.destroyed) return;
    this._clock += dt;
    for (const f of this._floatNodes) {
      if (!f.node.destroyed) {
        f.node.y = f.baseY + Math.sin(this._clock * 2.8 + f.phase) * 3.0;
      }
    }
  }

  private _renderBody(): void {
    this._bodyLayer.removeChildren().forEach((c) => c.destroy({ children: true }));
    this._floatNodes = [];
    const innerW = PANEL_W - 88; // 524

    // ── 1. Top Royal-Blue & Champagne-Gold Hero Challenge Stage Banner ──
    const bannerW = 524;
    const bannerH = Math.round((bannerW * 256) / 600); // 224px native aspect
    const bannerY = -196;

    const bannerWrap = new PIXI.Container();
    bannerWrap.position.set(0, bannerY);
    bannerWrap.addChild(createStageBanner(bannerW, bannerH));

    // Left hero reward: glowing sunlit aura + floating 3D Gacha Coin + '+40'
    const coinGlow = new PIXI.Container();
    coinGlow.position.set(-164, -12);
    addImageSprite(coinGlow, 'subpkg_assets/images/vfx/vfx_soft_glow.png', (sp) => {
      sp.anchor.set(0.5);
      sp.blendMode = PIXI.BLEND_MODES.ADD;
      sp.width = 166;
      sp.height = 166;
      sp.tint = 0xFFE680;
      sp.alpha = 0.56;
    });
    bannerWrap.addChild(coinGlow);

    const coinHero = new PIXI.Container();
    coinHero.position.set(-164, -14);
    addImageSprite(coinHero, `${UI}icon_gacha_coin_3d.png`, (sp) => {
      sp.anchor.set(0.5); sp.width = 76; sp.height = 76;
    });
    bannerWrap.addChild(coinHero);
    this._floatNodes.push({ node: coinHero, baseY: -14, phase: 0.3 });

    const coinPlus = new PIXI.Text(`+${DAILY_CHALLENGE_CLEAR_COINS}`, createCandyTextStyle({
      fontSize: 28,
      fill: ['#FFFFFF', '#FFE66D'],
      stroke: 0x0B3278,
      strokeThickness: 5,
      shadowDistance: 2,
    }));
    coinPlus.anchor.set(0.5);
    coinPlus.position.set(-164, 44);
    bannerWrap.addChild(coinPlus);

    // Right goal summary + sculpted champagne-gold gauge bar
    const rightCenterX = 64;
    const subTxt = new PIXI.Text('全服同盘 · 今日目标', createCandyTextStyle({
      fontSize: 19,
      fill: '#DDF3FF',
      stroke: 0x0C3A85,
      strokeThickness: 3.5,
      shadowDistance: 1,
    }));
    subTxt.anchor.set(0.5);
    subTxt.position.set(rightCenterX, -52);
    bannerWrap.addChild(subTxt);

    const goalHeadline = new PIXI.Text(
      DailyChallengeManager.completedToday ? '今日已达标' : `${DAILY_CHALLENGE_TARGET_SCORE} 分`,
      createCandyTextStyle({
        fontSize: 34,
        fill: DailyChallengeManager.completedToday ? ['#FFFFFF', '#9BF6B5'] : ['#FFFFFF', '#FFE87A'],
        stroke: 0x0B3278,
        strokeThickness: 6,
        shadowColor: 0x072052,
        shadowDistance: 2.5,
      }),
    );
    goalHeadline.anchor.set(0.5);
    goalHeadline.position.set(rightCenterX, -10);
    bannerWrap.addChild(goalHeadline);

    const barW = 286;
    const barH = 34;
    const barY = 44;
    const barShell = createBoutiqueGaugeShell(barW, barH);
    barShell.position.set(rightCenterX, barY);
    bannerWrap.addChild(barShell);

    const best = DailyChallengeManager.bestScoreToday;
    const ratio = Math.min(1, best / Math.max(1, DAILY_CHALLENGE_TARGET_SCORE));
    const fillW = Math.round((barW - 14) * ratio);
    if (fillW > 6) {
      const fill = new PIXI.Graphics();
      const fillH = barH - 12;
      fill.beginFill(DailyChallengeManager.completedToday ? 0x2ED658 : 0xFFA61A, 1);
      fill.drawRoundedRect(rightCenterX - barW / 2 + 7, barY - fillH / 2, fillW, fillH, fillH / 2);
      fill.endFill();
      fill.beginFill(0xFFF9D6, 0.54);
      fill.drawRoundedRect(rightCenterX - barW / 2 + 11, barY - fillH / 2 + 2, Math.max(0, fillW - 8), fillH * 0.36, 4);
      fill.endFill();
      bannerWrap.addChild(fill);
    }

    const barNum = new PIXI.Text(`${best} / ${DAILY_CHALLENGE_TARGET_SCORE}`, createCandyTextStyle({
      fontSize: 19, fill: '#FFFFFF', stroke: 0x0B265C, strokeThickness: 3.5, shadowDistance: 1,
    }));
    barNum.anchor.set(0.5);
    barNum.position.set(rightCenterX, barY - 1);
    bannerWrap.addChild(barNum);

    this._bodyLayer.addChild(bannerWrap);

    // ── 2. Middle Unified Horizontal 7-Day Streak Progress Rail (ZERO white boxes!) ──
    const sHeadY = -48;
    const sHead = new PIXI.Text('连签宝箱', new PIXI.TextStyle({
      fontFamily: getHeavyFont(), fontSize: 22, fontWeight: 'bold', fill: 0x1A3D6B,
    }));
    sHead.anchor.set(0, 0.5);
    sHead.position.set(-innerW / 2 + 8, sHeadY);
    this._bodyLayer.addChild(sHead);

    const streakVal = new PIXI.Text(`已连签 ${DailyChallengeManager.streakDays} 天`, new PIXI.TextStyle({
      fontFamily: getHeavyFont(), fontSize: 20, fontWeight: 'bold', fill: 0xD9581A,
    }));
    streakVal.anchor.set(1, 0.5);
    streakVal.position.set(innerW / 2 - 8, sHeadY);
    this._bodyLayer.addChild(streakVal);

    const flame = new PIXI.Container();
    flame.position.set(innerW / 2 - streakVal.width - 28, sHeadY - 1);
    addImageSprite(flame, `${UI}icon_streak_flame_3d.png`, (sp) => {
      sp.anchor.set(0.5); sp.width = 28; sp.height = 28;
    });
    this._bodyLayer.addChild(flame);

    const cycleDay = DailyChallengeManager.streakCycleDay;
    const streakNodes: MilestoneTrackNode[] = DAILY_STREAK_REWARDS.map((tier) => {
      const rewards: RewardIconItem[] = [];
      if (tier.prop) rewards.push({ kind: tier.prop.type, count: tier.prop.count });
      if (tier.coins > 0) rewards.push({ kind: 'coin', count: tier.coins });
      return {
        threshold: tier.day,
        label: `第 ${tier.day} 天`,
        rewards,
        claimed: DailyChallengeManager.isStreakTierClaimed(tier.day),
        claimable: DailyChallengeManager.canClaimStreakTier(tier.day),
        onClaim: () => {
          const got = DailyChallengeManager.claimStreakTier(tier.day);
          if (got) {
            AudioManager.play('propSuccess');
            Platform.showToast('连签宝箱已领取', 'success');
            EventBus.emit('collection:changed');
            this._renderBody();
          }
        },
      };
    });

    const track = createMilestoneTrack({
      width: innerW - 12,
      currentValue: cycleDay,
      nodes: streakNodes,
      floatNodes: this._floatNodes,
      iconSizeSingle: 54,
      iconSizeMulti: 44,
      iconGap: 8,
    });
    track.y = 92;
    this._bodyLayer.addChild(track);

    const div = createDividerLine(innerW - 16);
    div.y = 162;
    this._bodyLayer.addChild(div);

    // ── 3. Bottom Single Focal Primary Action CTA ──
    const claimableTiers = DAILY_STREAK_REWARDS.filter((t) => DailyChallengeManager.canClaimStreakTier(t.day));
    const ctaY = PANEL_H / 2 - 96;

    if (claimableTiers.length > 0) {
      const hint = new PIXI.Text(`第 ${claimableTiers[0].day} 天连签好礼待领取`, new PIXI.TextStyle({
        fontFamily: getHeavyFont(), fontSize: 19, fontWeight: 'bold', fill: 0x168A3E,
      }));
      hint.anchor.set(0.5);
      hint.y = ctaY - 62;
      this._bodyLayer.addChild(hint);

      const claimBtn = createJellyButton({
        label: '领取连签礼',
        variant: 'jade',
        width: 400,
        height: 84,
        fontSize: 32,
        onTap: () => this._claimAllPendingStreakRewards(),
      });
      claimBtn.y = ctaY;
      this._bodyLayer.addChild(claimBtn);
    } else {
      const isFree = DailyChallengeManager.isFreeAttemptAvailable;
      const startBtn = createJellyButton({
        label: isFree ? '开始挑战' : '再战一次',
        variant: isFree ? 'jade' : 'honey',
        width: 400,
        height: 84,
        fontSize: 32,
        adTicket: !isFree,
        onTap: () => { void this._handleStartTap(); },
      });
      startBtn.y = ctaY;
      this._bodyLayer.addChild(startBtn);
    }
  }

  private _claimAllPendingStreakRewards(): void {
    let claimed = 0;
    for (const tier of DAILY_STREAK_REWARDS) {
      if (DailyChallengeManager.canClaimStreakTier(tier.day)) {
        if (DailyChallengeManager.claimStreakTier(tier.day)) claimed++;
      }
    }
    if (claimed > 0) {
      AudioManager.play('victory');
      Platform.vibrateShort('medium');
      Platform.showToast('连签宝箱已领取', 'success');
      EventBus.emit('collection:changed');
      this._renderBody();
    }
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
