import { counterNav } from '@/ui/WorkshopControls';
import * as PIXI from 'pixi.js';
import { Game } from '@/core/Game';
import { SceneManager, type Scene } from '@/core/SceneManager';
import { EventBus } from '@/core/EventBus';
import { Platform } from '@/core/PlatformService';
import { BoardManager } from '@/managers/BoardManager';
import { PropManager } from '@/managers/PropManager';
import { BoardView } from '@/gameobjects/BoardView';
import { TopStageView } from '@/ui/TopStageView';
import { GameOverOverlay } from '@/ui/GameOverOverlay';
import { ClassicExitOverlay } from '@/ui/ClassicExitOverlay';
import { ClassicReviveOverlay } from '@/ui/ClassicReviveOverlay';
import { BEST_SCORE_KEY } from '@/config/CloudConfig';
import { computeBoardLayout } from '@/config/GameConfig';
import { AD_UNITS } from '@/config/AdConfig';
import { PersistService } from '@/core/PersistService';
import { RankManager } from '@/managers/RankManager';
import { LeaderboardManager } from '@/managers/LeaderboardManager';
import { ClassicSaveManager } from '@/managers/ClassicSaveManager';
import { DailyChallengeManager, DAILY_CHALLENGE_TARGET_SCORE } from '@/managers/DailyChallengeManager';
import { ToyCollectionManager } from '@/managers/ToyCollectionManager';
import { SkinManager } from '@/managers/SkinManager';
import { createBgSprite } from '@/utils/bgHelper';
import { toyshopFrame } from '@/utils/boardPerspective';
import { BallSprite } from '@/gameobjects/BallSprite';
import { createJellyButton } from '@/ui/NineSliceUi';
import { createCandyTextStyle, getHeavyFont } from '@/utils/fontLoader';
import { AudioManager } from '@/core/AudioManager';
import { AUDIO_ASSETS, AUDIO_VOLUME } from '@/config/AudioConfig';
import { analytics } from '@/analytics';
import { showInterstitialAd, warmupInterstitialAd } from '@/utils/interstitialAd';
import { showRewardedAd, warmupRewardedAd } from '@/utils/rewardedAd';

const CLASSIC_NATIVE_TEMPLATE_AD_UNIT_ID = AD_UNITS.customClassicBottom;
const CLASSIC_GAMEOVER_INTERSTITIAL_AD_UNIT_ID = AD_UNITS.interstitialBreak;
const CLASSIC_REVIVE_AD_UNIT_ID = AD_UNITS.rewardRevive;
const CLASSIC_UNDO_AD_UNIT_ID = AD_UNITS.rewardAssist;
/** 主动重开补插屏门槛：玩满 25 步且距上次插屏 ≥ 180 秒，避免打扰误点重开 */
const RESTART_INTERSTITIAL_MIN_STEPS = 25;
const INTERSTITIAL_COOLDOWN_MS = 180_000;
/** 底部原生模板刷新周期（秒）：从 30s 放宽至 120s，减少低价垃圾自动轮播稀释账号 eCPM */
const CLASSIC_NATIVE_AD_INTERVAL_SEC = 120;

let lastClassicInterstitialTs = 0;

export class ClassicScene implements Scene {
  readonly name = 'classic';
  readonly container = new PIXI.Container();

  private _boardView!: BoardView;
  private _topStage!: TopStageView;
  private _gameOverOverlay!: GameOverOverlay;
  private _exitOverlay!: ClassicExitOverlay;
  private _reviveOverlay!: ClassicReviveOverlay;
  private _backBtn!: PIXI.Container;
  private _undoBtn: PIXI.Container | null = null;
  private _undoBtnWrap: PIXI.Container | null = null;
  private _undoText: PIXI.Text | null = null;
  private _undoBadge: PIXI.Text | null = null;
  private _undoBadgeBg: PIXI.Graphics | null = null;
  private _rerollBtn: PIXI.Container | null = null;
  private _rerollBadge: PIXI.Text | null = null;
  private _rerollBadgeBg: PIXI.Graphics | null = null;
  private _nativeTemplateAd: any = null;
  private _nativeTemplateAdShown = false;

  private _isDaily = false;
  private _roundStartTs = 0;
  private _roundStartBestScore = 0;
  private _reviveUsed = false;
  private _undosUsed = 0;
  private _rerollsUsed = 0;
  private _busyAction = false;

  onEnter(): void {
    this.container.removeChildren();
    AudioManager.playBGM(AUDIO_ASSETS.bgmClassic, AUDIO_VOLUME.bgmClassic);
    BallSprite.useTextures = true;

    this._isDaily = DailyChallengeManager.activeMode === 'daily';
    this._reviveUsed = false;
    this._undosUsed = 0;
    this._rerollsUsed = 0;
    this._busyAction = false;
    this._undoBtn = null;
    this._undoBtnWrap = null;
    this._undoText = null;
    this._undoBadge = null;
    this._undoBadgeBg = null;
    this._rerollBtn = null;
    this._rerollBadge = null;
    this._rerollBadgeBg = null;
    this._lastUndoActive = null;

    PropManager.resetSession();

    const theme = SkinManager.getSelectedTheme();
    const bg = createBgSprite(theme.gameBg, Game.logicWidth, Game.logicHeight, theme.palette.fallbackBg);
    this.container.addChild(bg);

    const W = Game.logicWidth;
    const H = Game.logicHeight;
    const kind = theme.topStageKind;
    const stageH = Math.round(H * (kind === 'harbor_pier' ? 0.265 : 0.305));

    this._topStage = new TopStageView({
      width: W,
      height: stageH,
      screenHeight: H,
      mode: this._isDaily ? 'daily' : 'classic',
      leftTitle: this._isDaily ? '巅峰得分' : '当前得分',
      leftValue: '0',
      rightTitle: this._isDaily ? '今日最高' : '历史最高',
      rightValue: '0',
    });
    this._topStage.y = 0;
    this.container.addChild(this._topStage);

    // Crisp modern snow-white 3D Back button top-left (always cleanly visible above HUD!)
    this._backBtn = this._createBackButton();
    this._backBtn.x = 56;
    this._backBtn.y = Math.max(Game.safeTop + 34, 54);
    this.container.addChild(this._backBtn);

    // Daily Challenge badge right above board
    if (this._isDaily) {
      this._createDailyHeaderBadge(W / 2, stageH + 4);
    }

    // Center 9×9 3D Board cleanly framed inside the calm middle tile band with generous breathing room above assist bar!
    const middleTop = stageH + (this._isDaily ? 34 : 10);
    const maxSafeAssistY = H - 152;
    const bottomReserve = H - (maxSafeAssistY - 56);
    const availH = Math.max(410, H - middleTop - bottomReserve);
    const maxCellByW = Math.floor((W - 106 - 8 * 2) / 9);
    // Exact visual height = (9*cell + 16) * 1.136 -> keep comfortably inside availH
    const maxCellByH = Math.floor(((availH - 16) / 1.136 - 16) / 9);
    const cellSize = Math.max(46, Math.min(66, maxCellByW, maxCellByH));

    this._boardView = new BoardView('classic');
    this._boardView.layout(W, H, Game.safeTop, {
      sidePadding: 28,
      maxCellSize: cellSize,
      bottomPadding: 0,
    });
    const boardPad = Math.round(this._boardView.boardPixelSize * 0.068);
    const boardVisualH = this._boardView.boardPixelSize + boardPad * 2;
    if (!this._boardView.isPerspective) {
      this._boardView.y = middleTop + Math.max(4, Math.round((availH - boardVisualH) * 0.34)) + boardPad;
    }
    this._boardView.setFeedbackHooks({
      getScoreTargetGlobal: () => this._topStage.getLeftScoreGlobalCenter(),
      onScoreStarArrived: (partialTotal, isFinal, totalDelta) => {
        this._topStage.pulseLeftScore(partialTotal, isFinal ? totalDelta : undefined);
      },
      getSpawnOriginGlobal: () => this._topStage.getPreviewGlobalCenter(),
      onSpawnDispense: () => this._topStage.animateTubeDispense(),
    });
    this.container.addChild(this._boardView);

    // Tactile bottom assist bar strictly BELOW the board frame & grounded on the pearl porcelain rail!
    const boardBottom = this._boardView.isPerspective
      ? this._boardView.visualBottomY
      : this._boardView.y + this._boardView.boardPixelSize + boardPad;
    const toyFrame = this._boardView.isPerspective ? toyshopFrame(W, H) : null;
    const assistY = toyFrame
      ? Math.min(H - 122, Math.round(toyFrame.y + toyFrame.height * 0.906))
      : Math.min(H - 134, Math.max(boardBottom + 64, maxSafeAssistY));
    this._createAssistBar(assistY);

    // Overlays
    this._reviveOverlay = new ClassicReviveOverlay();
    this.container.addChild(this._reviveOverlay);

    this._gameOverOverlay = new GameOverOverlay();
    this.container.addChild(this._gameOverOverlay);

    this._exitOverlay = new ClassicExitOverlay();
    this.container.addChild(this._exitOverlay);

    // Init board according to mode
    if (this._isDaily) {
      BoardManager.initDaily(DailyChallengeManager.todaySeed);
      this._roundStartTs = Date.now();
      this._roundStartBestScore = DailyChallengeManager.bestScoreToday;
      analytics.track('classic_start', {
        mode: 'daily',
        date_key: DailyChallengeManager.todayDateKey,
        source: 'daily_enter',
        baseline_best: this._roundStartBestScore,
      });
      this._boardView.syncWithBoard();
      this._topStage.setLeft(null, '0');
      this._topStage.setRight(null, String(this._roundStartBestScore));
    } else {
      const resumed = ClassicSaveManager.tryResume();
      if (!resumed) {
        BoardManager.init();
      }
      this._roundStartTs = Date.now();
      this._roundStartBestScore = BoardManager.bestScore;
      this._boardView.syncWithBoard();
      this._topStage.setLeft(null, String(BoardManager.score));
      this._topStage.setRight(null, String(BoardManager.bestScore));

      this._loadBestScore();
      this._roundStartBestScore = BoardManager.bestScore;
      analytics.track('classic_start', {
        mode: 'classic',
        source: resumed ? 'scene_resume' : 'scene_enter',
        baseline_best: this._roundStartBestScore,
      });
    }

    this._refreshUndoButton();
    this._refreshRerollButton();
    this._bindEvents();
    this._showNativeTemplateAd();
    warmupInterstitialAd(CLASSIC_GAMEOVER_INTERSTITIAL_AD_UNIT_ID);
    if (this._isDaily) {
      warmupRewardedAd(AD_UNITS.rewardDailyChallenge);
    } else {
      warmupRewardedAd(CLASSIC_REVIVE_AD_UNIT_ID);
      warmupRewardedAd(CLASSIC_UNDO_AD_UNIT_ID);
    }
  }

  onExit(): void {
    this._unbindEvents();
    if (!this._isDaily) {
      this._persistProgressOnLeave();
      this._saveBestScore();
    }
    this._destroyNativeTemplateAd();
    this._topStage?.destroy();
  }

  update(dt: number): void {
    this._topStage?.update(dt);
    this._reviveOverlay?.update(dt);
    this._gameOverOverlay?.update(dt);
  }

  private _onScoreChanged = (total: number, delta: number) => {
    if (delta > 0) {
      this._topStage.pulseLeftScore(total);
    } else {
      this._topStage.setLeft(null, String(total));
    }
    const compareBest = this._isDaily
      ? Math.max(this._roundStartBestScore, DailyChallengeManager.bestScoreToday)
      : BoardManager.bestScore;
    if (total > compareBest) {
      this._topStage.setRight(null, String(total));
    }
  };

  private _onMoveComplete = () => {
    this._refreshUndoButton();
  };

  private _onGameOver = (score: number) => {
    void this._handleGameOver(score);
  };

  private async _handleGameOver(score: number): Promise<void> {
    if (this._isDaily) {
      await this._finalizeDailyGameOver(score);
      return;
    }

    // 经典模式公平单次复活机会（每局严格限 1 次，全员统一规则）
    if (!this._reviveUsed) {
      this._reviveOverlay.show({
        score,
        bestScore: Math.max(BoardManager.bestScore, score),
        onRevive: () => {
          void this._handleClassicRevive(score);
        },
        onDecline: () => {
          void this._finalizeClassicGameOver(score);
        },
      });
      return;
    }

    await this._finalizeClassicGameOver(score);
  }

  private async _handleClassicRevive(score: number): Promise<void> {
    if (this._reviveUsed || this._busyAction) return;
    this._busyAction = true;

    const result = await showRewardedAd(CLASSIC_REVIVE_AD_UNIT_ID, {
      scene: 'classic_revive',
      extra: {
        score,
        best_score: BoardManager.bestScore,
        steps_used: BoardManager.stepsUsed,
      },
    });
    this._busyAction = false;

    const granted = result === 'completed' || (result === 'unavailable' && Platform.isSimulator);
    if (!granted) {
      if (result === 'skipped') {
        Platform.showToast('需要看完广告才能复活继续');
      } else {
        Platform.showToast('广告暂时不可用');
      }
      await this._finalizeClassicGameOver(score);
      return;
    }

    if (result === 'unavailable' && Platform.isSimulator) {
      Platform.showToast('开发模式：免费复活');
    }

    this._reviveUsed = true;
    analytics.track('classic_revive', {
      mode: 'classic',
      score,
      best_score: BoardManager.bestScore,
      steps_used: BoardManager.stepsUsed,
    });
    const cleared = BoardManager.revive();
    await this._boardView.animateReviveClear(cleared);
    AudioManager.play('propSuccess');
    Platform.showToast(`复活成功！已清除 ${cleared.length} 颗棋子`, 'success');
    this._refreshUndoButton();
  }

  private async _finalizeClassicGameOver(score: number): Promise<void> {
    ClassicSaveManager.clear();
    this._saveBestScore();
    RankManager.addClassicScore(score);
    void LeaderboardManager.submitClassicScore(BoardManager.bestScore);
    const isNewBest = score > this._roundStartBestScore;
    const coinsEarned = ToyCollectionManager.grantClassicEndCoins(score, isNewBest);
    analytics.track('classic_end', {
      mode: 'classic',
      score,
      best_score: BoardManager.bestScore,
      duration_ms: Date.now() - this._roundStartTs,
      steps_used: BoardManager.stepsUsed,
      is_new_best: isNewBest,
      baseline_best: this._roundStartBestScore,
      used_revive: this._reviveUsed,
      undos_used: this._undosUsed,
      reason: 'board_full',
    });

    this._destroyNativeTemplateAd();
    await this._maybeShowInterstitial('classic_game_over', true);
    this._gameOverOverlay.show(score, BoardManager.bestScore, isNewBest, coinsEarned);
  }

  private async _finalizeDailyGameOver(score: number): Promise<void> {
    const { isNewDailyBest, justCompletedToday, coinsEarned } = DailyChallengeManager.recordScore(score);
    analytics.track('classic_end', {
      mode: 'daily',
      date_key: DailyChallengeManager.todayDateKey,
      score,
      best_score: DailyChallengeManager.bestScoreToday,
      duration_ms: Date.now() - this._roundStartTs,
      steps_used: BoardManager.stepsUsed,
      is_new_best: isNewDailyBest,
      completed_today: DailyChallengeManager.completedToday,
      streak_days: DailyChallengeManager.streakDays,
      reason: 'board_full',
    });

    if (justCompletedToday) {
      Platform.showToast(`今日巅峰赛通关！已连签 ${DailyChallengeManager.streakDays} 天`, 'success');
    }

    this._destroyNativeTemplateAd();
    await this._maybeShowInterstitial('daily_game_over', true);
    this._gameOverOverlay.show(score, DailyChallengeManager.bestScoreToday, isNewDailyBest, coinsEarned);
  }

  private _onRestart = () => {
    void this._handleRestart();
  };

  private async _handleRestart(): Promise<void> {
    if (this._busyAction) return;

    if (this._isDaily) {
      this._busyAction = true;
      const allowed = await DailyChallengeManager.requestPlayEntry('retry');
      this._busyAction = false;
      if (!allowed) return;
      BoardManager.initDaily(DailyChallengeManager.todaySeed);
      this._roundStartTs = Date.now();
      this._roundStartBestScore = DailyChallengeManager.bestScoreToday;
      this._boardView.syncWithBoard();
      this._topStage.setLeft(null, '0');
      this._topStage.setRight(null, String(this._roundStartBestScore));
      this._showNativeTemplateAd();
      return;
    }

    const wasMidGame = !BoardManager.gameOver;
    const prevScore = BoardManager.score;
    const prevSteps = BoardManager.stepsUsed;
    const prevIsNewBest = prevScore > this._roundStartBestScore;
    if (wasMidGame && prevSteps > 0) {
      analytics.track('classic_end', {
        mode: 'classic',
        score: prevScore,
        best_score: BoardManager.bestScore,
        duration_ms: Date.now() - this._roundStartTs,
        steps_used: prevSteps,
        is_new_best: prevIsNewBest,
        baseline_best: this._roundStartBestScore,
        used_revive: this._reviveUsed,
        undos_used: this._undosUsed,
        reason: 'restart',
      });
    }

    // 堵住 73.2% 主动重开绕过插屏的缺口：仅当局中主动重开且玩满 25 步且冷却满 180 秒才克制弹一次
    if (wasMidGame && prevSteps >= RESTART_INTERSTITIAL_MIN_STEPS) {
      await this._maybeShowInterstitial('classic_restart', false);
    }

    ClassicSaveManager.clear();
    PropManager.resetSession();
    BoardManager.reset();
    this._reviveUsed = false;
    this._undosUsed = 0;
    this._rerollsUsed = 0;
    this._roundStartTs = Date.now();
    this._roundStartBestScore = BoardManager.bestScore;
    analytics.track('classic_start', {
      mode: 'classic',
      source: 'restart',
      baseline_best: this._roundStartBestScore,
    });
    this._boardView.syncWithBoard();
    this._topStage.setLeft(null, '0');
    this._topStage.setRight(null, String(BoardManager.bestScore));
    this._refreshUndoButton();
    this._refreshRerollButton();
    if (!this._nativeTemplateAd) {
      this._showNativeTemplateAd();
    }
  }

  private async _maybeShowInterstitial(scene: string, ignoreCooldown: boolean): Promise<void> {
    const now = Date.now();
    if (!ignoreCooldown && now - lastClassicInterstitialTs < INTERSTITIAL_COOLDOWN_MS) {
      return;
    }
    const result = await showInterstitialAd(CLASSIC_GAMEOVER_INTERSTITIAL_AD_UNIT_ID, { scene });
    if (result === 'shown') {
      lastClassicInterstitialTs = Date.now();
    }
  }

  private async _handleClassicUndo(): Promise<void> {
    if (this._isDaily || this._busyAction) return;
    if (!BoardManager.canUndo) {
      Platform.showToast('当前没有可悔棋的步骤');
      return;
    }
    if (this._undosUsed >= 2) {
      Platform.showToast('本局悔棋次数已用完（上限 2 次）');
      return;
    }

    // 第 1 次悔棋免费（建立手滑容错口碑），第 2 次看激励视频
    if (this._undosUsed === 0) {
      if (BoardManager.undoLastMove()) {
        this._undosUsed += 1;
        this._boardView.syncWithBoard();
        this._topStage.setLeft(null, String(BoardManager.score));
        AudioManager.play('propSuccess');
        Platform.showToast('已撤回上一步（本局免费）');
        analytics.track('classic_undo', { mode: 'classic', source: 'free', score: BoardManager.score });
        this._refreshUndoButton();
      }
      return;
    }

    this._busyAction = true;
    const result = await showRewardedAd(CLASSIC_UNDO_AD_UNIT_ID, {
      scene: 'classic_undo',
      extra: { score: BoardManager.score, steps_used: BoardManager.stepsUsed },
    });
    this._busyAction = false;

    const granted = result === 'completed' || (result === 'unavailable' && Platform.isSimulator);
    if (!granted) {
      if (result === 'skipped') {
        Platform.showToast('需要看完广告才能悔棋');
      } else {
        Platform.showToast('广告暂时不可用');
      }
      return;
    }

    if (BoardManager.undoLastMove()) {
      this._undosUsed += 1;
      this._boardView.syncWithBoard();
      this._topStage.setLeft(null, String(BoardManager.score));
      AudioManager.play('propSuccess');
      Platform.showToast('悔棋成功！', 'success');
      analytics.track('classic_undo', { mode: 'classic', source: 'ad', score: BoardManager.score });
      this._refreshUndoButton();
    }
  }

  private _createDailyHeaderBadge(cx: number, cy: number): void {
    const holder = new PIXI.Container();
    holder.x = cx;
    holder.y = cy;

    const pillW = 420;
    const pillH = 44;
    const g = new PIXI.Graphics();
    g.lineStyle(2.5, 0xFFE066, 0.96);
    g.beginFill(0x1552B8, 0.92);
    g.drawRoundedRect(-pillW / 2, -pillH / 2, pillW, pillH, 22);
    g.endFill();
    holder.addChild(g);

    const status = DailyChallengeManager.completedToday
      ? `已达标 · 连签${DailyChallengeManager.streakDays}天`
      : `目标 ${DAILY_CHALLENGE_TARGET_SCORE} 分 · 全服同种子`;
    const label = new PIXI.Text(`每日巅峰赛 · ${status}`, new PIXI.TextStyle({
      fontSize: 20,
      fill: 0xFEF08A,
      fontWeight: 'bold',
      fontFamily: 'PingFang SC, Microsoft YaHei, Arial',
    }));
    label.anchor.set(0.5, 0.5);
    holder.addChild(label);
    this.container.addChild(holder);
  }

  private _createAssistBar(y: number): void {
    // 保证不遮挡底部原生广告区域，同时严格位于棋盘下方留白区
    const barY = Math.min(y, Game.logicHeight - 134);
    const bar = new PIXI.Container();
    bar.x = Game.logicWidth / 2;
    bar.y = barY;
    this.container.addChild(bar);

    if (this._isDaily) {
      const infoBg = new PIXI.Graphics();
      infoBg.beginFill(0x0B2559, 0.65);
      infoBg.lineStyle(2, 0x7DD3FC, 0.6);
      infoBg.drawRoundedRect(-230, -24, 460, 48, 24);
      infoBg.endFill();
      bar.addChild(infoBg);

      const infoText = new PIXI.Text('纯粹同种子竞技 · 禁用悔棋与复活 · 公平冲分', new PIXI.TextStyle({
        fontSize: 20,
        fill: 0xE0F2FE,
        fontWeight: 'bold',
        fontFamily: 'PingFang SC, Microsoft YaHei, Arial',
      }));
      infoText.anchor.set(0.5, 0.5);
      bar.addChild(infoText);
      return;
    }

    // Left button wrapper: swaps cleanly between linen (disabled) & jade (ready) for crisp readability!
    const undoBtnWrap = new PIXI.Container();
    undoBtnWrap.x = -134;
    undoBtnWrap.y = 0;
    bar.addChild(undoBtnWrap);
    this._undoBtnWrap = undoBtnWrap;
    this._buildUndoButtonVisual(false);

    // Right button: Classic Rescue Reroll Next Pieces (1/game, rewarded ad)
    const rerollBtn = createJellyButton({
      label: '换下回合',
      variant: 'honey',
      width: 244,
      height: 76,
      fontSize: 26,
      onTap: () => {
        void this._handleClassicReroll();
      },
    });
    rerollBtn.x = 134;
    rerollBtn.y = 0;

    const rerollBadgeBg = new PIXI.Graphics();
    rerollBadgeBg.lineStyle(2.5, 0xFFFFFF, 0.98);
    rerollBadgeBg.beginFill(0x1D65DB, 1);
    rerollBadgeBg.drawRoundedRect(38, -46, 82, 28, 14);
    rerollBadgeBg.endFill();
    rerollBtn.addChild(rerollBadgeBg);

    const rerollBadge = new PIXI.Text('▶广告', new PIXI.TextStyle({
      fontFamily: getHeavyFont(),
      fontSize: 15,
      fill: 0xFEF08A,
      fontWeight: 'bold',
    }));
    rerollBadge.anchor.set(0.5, 0.5);
    rerollBadge.x = 79;
    rerollBadge.y = -32;
    rerollBtn.addChild(rerollBadge);
    bar.addChild(rerollBtn);
    this._rerollBtn = rerollBtn;
    this._rerollBadge = rerollBadge;
    this._rerollBadgeBg = rerollBadgeBg;
  }

  private _buildUndoButtonVisual(active: boolean): void {
    if (!this._undoBtnWrap) return;
    this._undoBtnWrap.removeChildren();
    const undoBtn = createJellyButton({
      label: '撤回一步',
      variant: active ? 'jade' : 'linen',
      width: 244,
      height: 76,
      fontSize: 26,
      onTap: () => {
        void this._handleClassicUndo();
      },
    });

    const undoBadgeBg = new PIXI.Graphics();
    undoBadgeBg.lineStyle(2.5, 0xFFFFFF, 0.98);
    undoBadgeBg.beginFill(active ? 0xFF4F6D : 0x64748B, 1);
    undoBadgeBg.drawRoundedRect(44, -46, 76, 28, 14);
    undoBadgeBg.endFill();
    undoBtn.addChild(undoBadgeBg);

    const undoBadge = new PIXI.Text('免费×1', new PIXI.TextStyle({
      fontFamily: getHeavyFont(),
      fontSize: 15,
      fill: 0xFFFFFF,
      fontWeight: 'bold',
    }));
    undoBadge.anchor.set(0.5, 0.5);
    undoBadge.x = 82;
    undoBadge.y = -32;
    undoBtn.addChild(undoBadge);

    this._undoBtnWrap.addChild(undoBtn);
    this._undoBtn = undoBtn;
    this._undoText = undoBadge;
    this._undoBadge = undoBadge;
    this._undoBadgeBg = undoBadgeBg;
  }

  private async _handleClassicReroll(): Promise<void> {
    if (this._isDaily || this._busyAction || BoardManager.gameOver) return;
    if (this._rerollsUsed >= 1) {
      Platform.showToast('本局换下回合已用完（上限 1 次）');
      return;
    }
    this._busyAction = true;
    const result = await showRewardedAd(CLASSIC_UNDO_AD_UNIT_ID, {
      scene: 'classic_reroll',
      extra: { score: BoardManager.score, steps_used: BoardManager.stepsUsed },
    });
    this._busyAction = false;

    const granted = result === 'completed' || (result === 'unavailable' && Platform.isSimulator);
    if (!granted) {
      if (result === 'skipped') Platform.showToast('需要看完广告才能重洗下回合');
      else Platform.showToast('广告暂时不可用');
      return;
    }

    this._rerollsUsed += 1;
    BoardManager.rerollNextPieces();
    this._topStage.animateTubeDispense();
    AudioManager.play('gachaRoll', { volumeMul: 0.92 });
    AudioManager.play('propSuccess', { volumeMul: 0.65 });
    Platform.showToast('已重洗下回合 3 颗珠子', 'success');
    analytics.track('classic_reroll', { mode: 'classic', score: BoardManager.score });
    this._refreshRerollButton();
  }

  private _refreshRerollButton(): void {
    if (!this._rerollBtn || !this._rerollBadge || !this._rerollBadgeBg) return;
    const used = this._rerollsUsed >= 1;
    this._rerollBtn.alpha = used ? 0.68 : 1;
    this._rerollBadge.text = used ? '已用完' : '▶广告';
    this._rerollBadge.style.fill = used ? 0xE2E8F0 : 0xFEF08A;
    this._rerollBadgeBg.clear();
    this._rerollBadgeBg.lineStyle(2.5, 0xFFFFFF, 0.98);
    this._rerollBadgeBg.beginFill(used ? 0x64748B : 0x1D65DB, 1);
    this._rerollBadgeBg.drawRoundedRect(38, -46, 82, 28, 14);
    this._rerollBadgeBg.endFill();
  }

  private _createAssistPill(
    x: number, y: number, w: number, h: number,
    fill: number, border: number, onClick: () => void,
  ): PIXI.Container {
    const btn = new PIXI.Container();
    btn.x = x;
    btn.y = y;
    btn.eventMode = 'static';
    btn.cursor = 'pointer';
    btn.hitArea = new PIXI.RoundedRectangle(-w / 2, -h / 2, w, h, h / 2);

    const g = new PIXI.Graphics();
    g.beginFill(0x051436, 0.35);
    g.drawRoundedRect(-w / 2, -h / 2 + 4, w, h, h / 2);
    g.endFill();

    g.lineStyle(2.5, border, 0.9);
    g.beginFill(fill, 0.92);
    g.drawRoundedRect(-w / 2, -h / 2, w, h, h / 2);
    g.endFill();

    g.lineStyle(0);
    g.beginFill(0xFFFFFF, 0.16);
    g.drawRoundedRect(-w / 2 + 16, -h / 2 + 5, w - 32, h * 0.36, 10);
    g.endFill();
    btn.addChild(g);

    btn.on('pointerdown', () => {
      btn.scale.set(0.95);
      onClick();
    });
    btn.on('pointerup', () => btn.scale.set(1));
    btn.on('pointerupoutside', () => btn.scale.set(1));
    return btn;
  }

  private _lastUndoActive: boolean | null = null;
  private _refreshUndoButton(): void {
    if (!this._undoBtnWrap) return;
    const canUndo = BoardManager.canUndo && this._undosUsed < 2;
    if (this._lastUndoActive !== canUndo) {
      this._lastUndoActive = canUndo;
      this._buildUndoButtonVisual(canUndo);
    }
    if (!this._undoBadge || !this._undoBadgeBg) return;
    if (this._undosUsed >= 2) {
      this._undoBadge.text = '已用完';
      this._undoBadge.style.fill = 0xE2E8F0;
    } else if (this._undosUsed === 0) {
      this._undoBadge.text = '免费×1';
      this._undoBadge.style.fill = 0xFFFAE6;
    } else {
      this._undoBadge.text = '▶广告';
      this._undoBadge.style.fill = 0xFEF08A;
    }
  }

  private _bindEvents(): void {
    EventBus.on('ui:scoreChanged', this._onScoreChanged);
    EventBus.on('ui:moveComplete', this._onMoveComplete);
    EventBus.on('ui:gameOver', this._onGameOver);
    EventBus.on('game:restart', this._onRestart);
  }

  private _unbindEvents(): void {
    EventBus.off('ui:scoreChanged', this._onScoreChanged);
    EventBus.off('ui:moveComplete', this._onMoveComplete);
    EventBus.off('ui:gameOver', this._onGameOver);
    EventBus.off('game:restart', this._onRestart);
  }

  private _createBackButton(): PIXI.Container {
    return counterNav('back', () => {
      this._exitOverlay.show({
        onRestart: () => this._onRestart(),
        onHome: () => this._goHome(),
      });
    });
  }

  private _goHome(): void {
    if (!this._isDaily) {
      this._saveBestScore();
    }
    analytics.track('classic_quit', {
      mode: this._isDaily ? 'daily' : 'classic',
      score: BoardManager.score,
      best_score: this._isDaily ? DailyChallengeManager.bestScoreToday : BoardManager.bestScore,
      duration_ms: Date.now() - this._roundStartTs,
      steps_used: BoardManager.stepsUsed,
      is_new_best: BoardManager.score > this._roundStartBestScore,
      baseline_best: this._roundStartBestScore,
    });
    DailyChallengeManager.setActiveMode('classic');
    SceneManager.switchTo('home');
  }

  /** Save in-progress classic game when leaving before game over. */
  private _persistProgressOnLeave(): void {
    if (!this._isDaily && !BoardManager.gameOver) {
      ClassicSaveManager.saveInProgress();
    }
  }

  private _loadBestScore(): void {
    const raw = PersistService.readRaw(BEST_SCORE_KEY);
    if (raw) {
      const best = parseInt(raw, 10);
      if (!isNaN(best)) {
        BoardManager.setBestScore(best);
        this._topStage.setRight(null, String(best));
      }
    }
  }

  private _saveBestScore(): void {
    PersistService.writeRaw(BEST_SCORE_KEY, String(BoardManager.bestScore));
  }

  private _showNativeTemplateAd(): void {
    this._destroyNativeTemplateAd();
    if (!Platform.isWechat || Platform.isSimulator) return;
    const adContext = {
      adUnitId: CLASSIC_NATIVE_TEMPLATE_AD_UNIT_ID,
      adType: 'custom',
      scene: 'classic_native_template',
    };
    analytics.trackAdRequest(adContext);

    const adWidth = Math.min(Game.screenWidth, 360);
    const adHeight = 96;
    const ad = Platform.createCustomAd(CLASSIC_NATIVE_TEMPLATE_AD_UNIT_ID, {
      left: Math.max(0, (Game.screenWidth - adWidth) / 2),
      top: Math.max(0, Game.screenHeight - adHeight),
      width: adWidth,
      fixed: true,
    }, CLASSIC_NATIVE_AD_INTERVAL_SEC);
    if (!ad) {
      analytics.trackAdError(adContext, { errCode: -100, errMsg: 'unavailable' });
      return;
    }

    ad.onError?.((err: any) => {
      console.warn('[ClassicScene] native template ad error', err);
      analytics.trackAdError(adContext, {
        errCode: Number(err?.errCode ?? -1),
        errMsg: String(err?.errMsg || 'unknown'),
      });
    });
    this._nativeTemplateAd = ad;
    const showPromise = ad.show?.();
    showPromise?.then?.(() => {
      this._nativeTemplateAdShown = true;
      analytics.trackAdShow(adContext);
    }).catch?.((err: any) => {
      console.warn('[ClassicScene] native template ad show failed', err);
      analytics.trackAdError(adContext, {
        errCode: Number(err?.errCode ?? -1),
        errMsg: String(err?.errMsg || 'show_failed'),
      });
    });
  }

  private _destroyNativeTemplateAd(): void {
    if (!this._nativeTemplateAd) return;
    const ad = this._nativeTemplateAd;
    const wasShown = this._nativeTemplateAdShown;
    this._nativeTemplateAd = null;
    this._nativeTemplateAdShown = false;
    try {
      if (wasShown) {
        analytics.trackAdClose({
          adUnitId: CLASSIC_NATIVE_TEMPLATE_AD_UNIT_ID,
          adType: 'custom',
          scene: 'classic_native_template',
        }, { result: 'hide' });
      }
      const hidePromise = ad.hide?.();
      hidePromise?.catch?.(() => {});
      const destroyPromise = ad.destroy?.();
      destroyPromise?.catch?.(() => {});
    } catch {}
  }
}
