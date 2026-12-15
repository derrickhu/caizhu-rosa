import * as PIXI from 'pixi.js';
import { Game } from '@/core/Game';
import { SceneManager, type Scene } from '@/core/SceneManager';
import { EventBus } from '@/core/EventBus';
import { BoardManager } from '@/managers/BoardManager';
import { LevelManager } from '@/managers/LevelManager';
import { PropManager } from '@/managers/PropManager';
import { BoardView } from '@/gameobjects/BoardView';
import { TopStageView } from '@/ui/TopStageView';
import { LevelCompleteOverlay } from '@/ui/LevelCompleteOverlay';
import { LevelFailOverlay } from '@/ui/LevelFailOverlay';
import { SpecialPieceIntroOverlay } from '@/ui/SpecialPieceIntroOverlay';
import { LevelTutorialOverlay } from '@/ui/LevelTutorialOverlay';
import { SettingsOverlay } from '@/ui/SettingsOverlay';
import { PROP_BAR_TOP_OFFSET, PROP_BAR_VISUAL_HEIGHT, PropBar } from '@/ui/PropBar';
import { PropInfoOverlay } from '@/ui/PropInfoOverlay';
import { getLevelDef, getLevelStars, getMaxStarScore, getPassScore, TOTAL_LEVELS, type LevelDef } from '@/config/LevelConfig';
import { LEVEL1_TUTORIAL_LAYOUT } from '@/config/Level1TutorialLayout';
import { getLevelLayout } from '@/config/LevelLayouts';
import { getSpecialPieceIntros, hasSeenSpecialPieceIntro, markSpecialPieceIntroSeen, type SpecialPieceIntroDef } from '@/config/SpecialPieceIntroConfig';
import { PropType, PROP_REWARDED_AD_UNIT_ID, REVIVE_REWARDED_AD_UNIT_ID } from '@/config/PropConfig';
import { LEVEL1_TUTORIAL_KEY } from '@/config/CloudConfig';
import { BOARD_SIZE, CELL_GAP } from '@/config/GameConfig';
import { createBgSprite } from '@/utils/bgHelper';
import { loadImageTexture } from '@/utils/imageTexture';
import { TweenManager, Ease } from '@/core/TweenManager';
import { BallSprite } from '@/gameobjects/BallSprite';
import { SkinManager } from '@/managers/SkinManager';
import { getUiIconTexture } from '@/utils/iconLoader';
import { createCandyTextStyle } from '@/utils/fontLoader';
import { PersistService } from '@/core/PersistService';
import { Platform } from '@/core/PlatformService';
import { AudioManager } from '@/core/AudioManager';
import { AUDIO_ASSETS, AUDIO_VOLUME } from '@/config/AudioConfig';
import type { Point } from '@/systems/PathFinder';
import { analytics } from '@/analytics';
import { showRewardedAd, warmupRewardedAd } from '@/utils/rewardedAd';

type LevelPlayfieldLayout = {
  stageY: number;
  stageH: number;
  boardCellSize: number;
  boardY: number;
  propY: number;
};

const LEVEL_BOARD_SIDE_PADDING = 28;
const LEVEL_BOARD_MAX_CELL_SIZE = 74;
const LEVEL_BOARD_MIN_CELL_SIZE = 48;

export class LevelScene implements Scene {
  readonly name = 'level';
  readonly container = new PIXI.Container();

  private _boardView!: BoardView;
  private _topStage!: TopStageView;
  private _propBar!: PropBar;
  private _completeOverlay!: LevelCompleteOverlay;
  private _failOverlay!: LevelFailOverlay;
  private _introOverlay!: SpecialPieceIntroOverlay;
  private _propInfoOverlay!: PropInfoOverlay;
  private _tutorialOverlay!: LevelTutorialOverlay;
  private _settingsOverlay: SettingsOverlay | null = null;
  private _levelDef!: LevelDef;

  private _timerActive = false;
  private _timeRemaining = 0;
  private _effectiveStepLimit = 0;
  private _revivesUsed = 0;
  private _tickerCallback: (() => void) | null = null;
  private _finished = false;
  private _tutorialActive = false;
  private _roundStartTs = 0;
  private _activeTargetingProp: PropType | null = null;
  private _targetingBanner: PIXI.Container | null = null;
  private _targetingText: PIXI.Text | null = null;

  onEnter(): void {
    this.container.removeChildren();
    AudioManager.playBGM(AUDIO_ASSETS.bgmLevel, AUDIO_VOLUME.bgmLevel);
    BallSprite.useTextures = true;
    this._finished = false;
    this._tutorialActive = false;
    this._revivesUsed = 0;
    this._activeTargetingProp = null;
    this._targetingBanner = null;
    this._targetingText = null;

    const levelId = LevelManager.currentLevelId;
    const def = getLevelDef(levelId);
    if (!def) {
      SceneManager.switchTo('levelSelect');
      return;
    }
    this._levelDef = def;
    this._effectiveStepLimit = def.stepLimit ?? 0;
    this._tutorialActive = this._shouldRunLevel1Tutorial(def.id);

    PropManager.resetSession();

    // 1. Active Theme 3-Band Background (Toyshop / Oak / Harbor)
    const theme = SkinManager.getSelectedTheme();
    const bg = createBgSprite(theme.gameBg, Game.logicWidth, Game.logicHeight, theme.palette.fallbackBg);
    this.container.addChild(bg);

    const layout = this._computePlayfieldLayout();

    // 2. Top Living Stage — 1:1 Prototype Registration (y=0, full screenHeight for ±1px master plate alignment!)
    this._topStage = new TopStageView({
      width: Game.logicWidth,
      height: layout.stageH,
      screenHeight: Game.logicHeight,
      mode: 'level',
      leftTitle: `第 ${def.id} 关`,
      leftValue: '0',
      rightTitle: def.type === 'timed' ? '时间' : '步数',
      rightValue: String(def.type === 'timed' ? def.timeLimit ?? 0 : def.stepLimit ?? 0),
      showStarBar: true,
      starThresholds: def.starScores,
    });
    this._topStage.y = 0;
    this.container.addChild(this._topStage);

    // Harmonized Ivory-Ceramic-Saucer Back Button top-left (exact sister material to bottom-right Settings dish,
    // aligned cleanly with WeChat top-right capsule & generously clear above the left HUD plaque!)
    const backBtn = this._createBackButton();
    backBtn.x = 58;
    backBtn.y = Math.max(Game.safeTop + 28, 56);
    this.container.addChild(backBtn);

    // 3. Center 3D Perspective (Toyshop) / Beveled (Oak/Harbor) Board inside calm middle tile band
    this._boardView = new BoardView('level');
    this._boardView.layout(Game.logicWidth, Game.logicHeight, Game.safeTop, {
      sidePadding: LEVEL_BOARD_SIDE_PADDING,
      maxCellSize: layout.boardCellSize,
      bottomPadding: 0,
    });
    if (!this._boardView.isPerspective) {
      this._boardView.y = layout.boardY;
    }
    this._boardView.setFeedbackHooks({
      getScoreTargetGlobal: () => this._topStage.getLeftScoreGlobalCenter(),
      onScoreStarArrived: (partialTotal, isFinal, totalDelta) => {
        this._topStage.pulseLeftScore(partialTotal, isFinal ? totalDelta : undefined);
        const maxScore = getMaxStarScore(this._levelDef.starScores);
        const stars = getLevelStars(partialTotal, this._levelDef.starScores);
        this._topStage.setStarProgress(maxScore > 0 ? partialTotal / maxScore : 0, stars);
      },
      getSpawnOriginGlobal: () => this._topStage.getPreviewGlobalCenter(),
      onSpawnDispense: () => this._topStage.animateTubeDispense(),
    });
    this.container.addChild(this._boardView);

    // 4. Bottom Warm Ceramic Pedestal Prop Dock + Counter Settings Gear (1:1 prototype!)
    this._propBar = new PropBar({
      onSettingsTap: () => this._openSettingsOverlay(),
    });
    this._propBar.x = Game.logicWidth / 2;
    this._propBar.y = this._boardView.isPerspective
      ? Math.round(Game.logicHeight * 0.916)
      : layout.propY;
    this.container.addChild(this._propBar);

    this._createTargetingBanner(this._boardView.isPerspective ? this._boardView.visualTopY - 24 : layout.boardY - 46);

    // Overlays
    this._completeOverlay = new LevelCompleteOverlay();
    this.container.addChild(this._completeOverlay);

    this._failOverlay = new LevelFailOverlay();
    this.container.addChild(this._failOverlay);

    this._introOverlay = new SpecialPieceIntroOverlay();
    this.container.addChild(this._introOverlay);

    this._propInfoOverlay = new PropInfoOverlay();
    this.container.addChild(this._propInfoOverlay);

    this._tutorialOverlay = new LevelTutorialOverlay();
    this.container.addChild(this._tutorialOverlay);

    // Init board with level config
    const levelConfig = {
      colorCount: def.colorCount,
      initialBalls: def.initialBalls,
      ballsPerTurn: def.ballsPerTurn,
      noSpawnThreshold: def.noSpawnThreshold,
      wildBallChance: def.wildBallChance,
      bombBallChance: def.bombBallChance,
      frozenBallChance: def.frozenBallChance,
      chainBallChance: def.chainBallChance,
      blockChance: def.blockChance,
      guaranteedInitialPieces: def.guaranteedInitialPieces,
      guaranteedNextPieces: def.guaranteedNextPieces,
    };
    if (this._tutorialActive) {
      BoardManager.initLevelWithLayout(levelConfig, LEVEL1_TUTORIAL_LAYOUT);
    } else if (def.layoutId) {
      const layout = getLevelLayout(def.layoutId);
      if (layout) {
        BoardManager.initLevelWithLayout(levelConfig, layout);
      } else {
        console.warn(`[LevelScene] Missing layout for ${def.layoutId}`);
        BoardManager.initLevel(levelConfig);
      }
    } else {
      BoardManager.initLevel(levelConfig);
    }
    this._roundStartTs = Date.now();
    analytics.trackLevelStart({
      levelId: def.id,
      levelName: `第${def.id}关`,
      mode: 'level',
      extra: {
        level_type: def.type,
        pass_score: getPassScore(def.starScores),
        max_star_score: getMaxStarScore(def.starScores),
        color_count: def.colorCount,
        step_limit: def.stepLimit || 0,
        time_limit: def.timeLimit || 0,
        is_tutorial: this._tutorialActive,
      },
    });
    this._boardView.syncWithBoard(true);
    requestAnimationFrame(() => {
      if (!this.container.destroyed && this._boardView) {
        this._boardView.syncWithBoard(true);
      }
    });
    this._updateHudScore(0);

    if (def.type === 'steps') {
      this._updateHudSteps(0);
    } else if (def.timeLimit) {
      this._timeRemaining = def.timeLimit;
      this._updateHudTime(def.timeLimit);
    }

    this._propBar.refresh();
    this._bindEvents();
    this._refreshLandingPreview();
    warmupRewardedAd(PROP_REWARDED_AD_UNIT_ID);
    warmupRewardedAd(REVIVE_REWARDED_AD_UNIT_ID);
    this._showIntroOrStartTimer();
  }

  onExit(): void {
    this._unbindEvents();
    this._timerActive = false;
    this._tutorialActive = false;
    this._activeTargetingProp = null;
    this._settingsOverlay = null;
    this._boardView?.setTutorialGate(null);
    this._tutorialOverlay?.hide();
    this._topStage?.destroy();
    this._propBar?.destroy();
    if (this._tickerCallback) {
      Game.ticker.remove(this._tickerCallback);
      this._tickerCallback = null;
    }
  }

  update(dt: number): void {
    this._topStage?.update(dt);
  }

  private _computePlayfieldLayout(): LevelPlayfieldLayout {
    const W = Game.logicWidth;
    const H = Game.logicHeight;
    const theme = SkinManager.getSelectedTheme();
    const stageY = 0;
    const stageH = Math.round(H * (theme.topStageKind === 'harbor_pier' ? 0.265 : 0.305));
    const middleTop = stageH + 10;
    const propReserve = PROP_BAR_VISUAL_HEIGHT + 58;
    const availableMiddleH = Math.max(410, H - middleTop - propReserve);

    const widthCellCap = Math.floor(
      (W - LEVEL_BOARD_SIDE_PADDING * 2 - CELL_GAP * (BOARD_SIZE - 1) - 82) / BOARD_SIZE,
    );
    let boardCellSize = Math.min(LEVEL_BOARD_MAX_CELL_SIZE, widthCellCap);
    while (
      boardCellSize > LEVEL_BOARD_MIN_CELL_SIZE &&
      this._getBoardVisualHeight(boardCellSize) > availableMiddleH - 12
    ) {
      boardCellSize -= 1;
    }

    const boardPixel = boardCellSize * BOARD_SIZE + CELL_GAP * (BOARD_SIZE - 1);
    const boardPad = Math.round(boardPixel * 0.068);
    const boardVisualH = boardPixel + boardPad * 2;
    const boardTop = middleTop + Math.max(6, Math.round((availableMiddleH - boardVisualH) * 0.38));
    const boardY = boardTop + boardPad;
    const propY = Math.min(H - PROP_BAR_VISUAL_HEIGHT + 4, Math.max(boardTop + boardVisualH + 26, Math.round(H * 0.876)));

    return { stageY, stageH, boardCellSize, boardY, propY };
  }

  private _getBoardVisualHeight(cellSize: number): number {
    const boardPixel = cellSize * BOARD_SIZE + CELL_GAP * (BOARD_SIZE - 1);
    return boardPixel + Math.round(boardPixel * 0.068) * 2;
  }

  private _updateHudScore(score: number): void {
    const maxScore = getMaxStarScore(this._levelDef.starScores);
    const stars = getLevelStars(score, this._levelDef.starScores);
    this._topStage.setLeft(`第 ${this._levelDef.id} 关`, String(score));
    this._topStage.setStarProgress(maxScore > 0 ? score / maxScore : 0, stars);
  }

  private _updateHudSteps(used: number): void {
    if (this._levelDef.type !== 'steps') return;
    const rem = Math.max(0, this._effectiveStepLimit - used);
    const danger: 0 | 1 | 2 = rem <= 3 ? 2 : rem <= 5 ? 1 : 0;
    this._topStage.setRight('步数', String(rem), danger);
  }

  private _updateHudTime(remaining: number): void {
    if (this._levelDef.type !== 'timed') return;
    const secs = Math.ceil(Math.max(0, remaining));
    const danger: 0 | 1 | 2 = secs <= 10 ? 2 : secs <= 20 ? 1 : 0;
    this._topStage.setRight('时间', `${secs}s`, danger);
  }

  private _syncMascotTension(): void {
    let filled = 0;
    for (let r = 0; r < BOARD_SIZE; r++) {
      for (let c = 0; c < BOARD_SIZE; c++) {
        if (BoardManager.grid[r]?.[c]) filled++;
      }
    }
    if (filled >= Math.floor(BOARD_SIZE * BOARD_SIZE * 0.72)) {
      this._topStage?.setMood('nervous');
    }
  }

  // ─── Game State Handlers ─────────────────────────────────

  private _onScoreChanged = (_total: number, delta: number) => {
    if (this._finished) return;
    const score = BoardManager.score;
    const maxScore = getMaxStarScore(this._levelDef.starScores);
    const stars = getLevelStars(score, this._levelDef.starScores);
    // Smooth rolling odometer update (never abruptly snaps ahead of flying score stars!)
    if (delta > 0) {
      this._topStage.pulseLeftScore(score);
    } else {
      this._topStage.setLeft(`第 ${this._levelDef.id} 关`, String(score));
    }
    this._topStage.setStarProgress(maxScore > 0 ? score / maxScore : 0, stars);

    if (this._levelDef.type === 'steps') {
      this._updateHudSteps(BoardManager.stepsUsed);
    }

    if (score >= getMaxStarScore(this._levelDef.starScores)) {
      this._onLevelComplete();
      return;
    }

    if (this._levelDef.type === 'steps' && this._effectiveStepLimit > 0) {
      if (BoardManager.stepsUsed >= this._effectiveStepLimit) {
        this._settleByFinalScore();
      }
    }
  };

  private _onBoardEliminated = () => {
    if (this._finished) return;
    // Let flying score stars & _onScoreChanged drive the HUD score roll cleanly after match ceremony!
    if (this._levelDef.type === 'steps') {
      this._updateHudSteps(BoardManager.stepsUsed);
    }
  };

  private _onMoveComplete = () => {
    if (this._finished) return;

    if (this._levelDef.type === 'steps') {
      this._updateHudSteps(BoardManager.stepsUsed);
    }
    this._syncMascotTension();

    if (this._tutorialActive) {
      if (this._tutorialOverlay.currentStep === 'move') {
        analytics.trackTutorialStep({
          stepId: 'move_first_piece',
          stepIndex: 2,
          status: 'done',
          isForce: true,
          extra: { level_id: this._levelDef.id },
        });
        this._tutorialOverlay.setStep('complete');
      }
      return;
    }

    if (this._effectiveStepLimit > 0 && BoardManager.stepsUsed >= this._effectiveStepLimit) {
      this._settleByFinalScore();
      return;
    }
    this._refreshLandingPreview();
  };

  private _onGameOver = () => {
    if (this._finished) return;
    this._settleByFinalScore();
  };

  private _settleByFinalScore(): void {
    if (BoardManager.score >= getPassScore(this._levelDef.starScores)) {
      this._onLevelComplete();
    } else {
      this._onLevelFail();
    }
  }

  private _showIntroOrStartTimer(): void {
    const intros = getSpecialPieceIntros(this._levelDef.id)
      .filter(intro => !hasSeenSpecialPieceIntro(intro.id));
    if (intros.length === 0) {
      this._startTutorialOrTimer();
      return;
    }

    this._showIntroQueue(intros);
  }

  private _showIntroQueue(intros: SpecialPieceIntroDef[]): void {
    const [intro, ...rest] = intros;
    this._introOverlay.show(intro, () => {
      markSpecialPieceIntroSeen(intro.id);
      if (rest.length > 0) {
        this._showIntroQueue(rest);
      } else {
        this._startTutorialOrTimer();
      }
    });
  }

  private _startTutorialOrTimer(): void {
    if (this._tutorialActive) {
      this._startLevel1Tutorial();
      return;
    }
    this._startTimerIfNeeded();
  }

  private _startLevel1Tutorial(): void {
    const previewGlobal = this._topStage.getPreviewGlobalCenter();
    const previewAnchor = this.container.toLocal(previewGlobal);
    const sourceLocal = this._boardView.getCellCenter(
      LEVEL1_TUTORIAL_LAYOUT.source.row,
      LEVEL1_TUTORIAL_LAYOUT.source.col,
    );
    const targetLocal = this._boardView.getCellCenter(
      LEVEL1_TUTORIAL_LAYOUT.target.row,
      LEVEL1_TUTORIAL_LAYOUT.target.col,
    );
    const sourceAnchor = new PIXI.Point(
      this._boardView.x + sourceLocal.x,
      this._boardView.y + sourceLocal.y,
    );
    const targetAnchor = new PIXI.Point(
      this._boardView.x + targetLocal.x,
      this._boardView.y + targetLocal.y,
    );

    this._boardView.setTutorialGate((cell) => (
      this._tutorialOverlay.allowsCell(cell, LEVEL1_TUTORIAL_LAYOUT.source, LEVEL1_TUTORIAL_LAYOUT.target)
    ));
    this._boardView.syncWithBoard(true);
    this._tutorialOverlay.show({
      preview: previewAnchor,
      source: sourceAnchor,
      target: targetAnchor,
      cellSize: this._boardView.cellSize,
      ballRadius: this._boardView.ballRadius,
      previewBanner: { width: 560, height: 101 },
    }, () => this._completeLevel1Tutorial());
    analytics.trackTutorialStep({
      stepId: 'show_first_move_hint',
      stepIndex: 0,
      status: 'done',
      isForce: true,
      extra: { level_id: this._levelDef.id },
    });
  }

  private _completeLevel1Tutorial(): void {
    PersistService.writeJSON(LEVEL1_TUTORIAL_KEY, { completed: true, version: 1, completedAt: Date.now() });
    analytics.trackTutorialStep({
      stepId: 'complete_first_move',
      stepIndex: 3,
      status: 'done',
      isForce: true,
      extra: { level_id: this._levelDef.id },
    });
    this._tutorialActive = false;
    this._boardView.setTutorialGate(null);
    this._boardView.syncWithBoard(true);
    this._refreshLandingPreview();
    this._startTimerIfNeeded();
  }

  private _startTimerIfNeeded(): void {
    if (this._levelDef.type !== 'timed' || !this._levelDef.timeLimit || this._tickerCallback) return;

    this._timeRemaining = this._levelDef.timeLimit;
    this._timerActive = true;
    this._updateHudTime(this._timeRemaining);

    this._tickerCallback = () => {
      if (!this._timerActive || this._finished) return;
      const dt = Game.ticker.deltaMS / 1000;
      this._timeRemaining -= dt;
      this._updateHudTime(this._timeRemaining);

      if (this._timeRemaining <= 0) {
        this._timerActive = false;
        this._settleByFinalScore();
      }
    };
    Game.ticker.add(this._tickerCallback);
  }

  private _onLevelComplete(): void {
    if (this._finished) return;
    this._finished = true;
    this._timerActive = false;

    const score = BoardManager.score;
    const stars = getLevelStars(score, this._levelDef.starScores);
    LevelManager.recordCompletion(this._levelDef.id, score, this._levelDef.starScores);
    AudioManager.play('victory');
    analytics.trackLevelClear({
      levelId: this._levelDef.id,
      levelName: `第${this._levelDef.id}关`,
      mode: 'level',
      durationMs: Date.now() - this._roundStartTs,
      extra: {
        score,
        stars,
        steps_used: BoardManager.stepsUsed,
        pass_score: getPassScore(this._levelDef.starScores),
        max_star_score: getMaxStarScore(this._levelDef.starScores),
      },
    });

    const isLast = this._levelDef.id >= TOTAL_LEVELS;
    this._completeOverlay.show(score, stars, isLast);
  }

  private _onLevelFail(): void {
    if (this._finished) return;
    this._finished = true;
    this._timerActive = false;
    this._hideTargetingBanner();
    this._boardView.clearPositionPreview();

    const failReason = this._getFailReason();
    analytics.trackLevelFail({
      levelId: this._levelDef.id,
      levelName: `第${this._levelDef.id}关`,
      mode: 'level',
      durationMs: Date.now() - this._roundStartTs,
      reason: failReason,
      extra: {
        score: BoardManager.score,
        steps_used: BoardManager.stepsUsed,
        pass_score: getPassScore(this._levelDef.starScores),
        revives_used: this._revivesUsed,
      },
    });
    this._showFailOverlay(failReason);
  }

  private _showFailOverlay(failReason: string): void {
    this._failOverlay.show({
      score: BoardManager.score,
      passScore: getPassScore(this._levelDef.starScores),
      failReason,
      canRevive: this._revivesUsed < 1,
      onRevive: () => {
        void this._handleLevelRevive(failReason);
      },
    });
  }

  private async _handleLevelRevive(failReason: string): Promise<void> {
    if (this._revivesUsed >= 1) return;

    const result = await showRewardedAd(REVIVE_REWARDED_AD_UNIT_ID, {
      scene: 'level_revive',
      levelId: this._levelDef.id,
      extra: {
        fail_reason: failReason,
        score: BoardManager.score,
        pass_score: getPassScore(this._levelDef.starScores),
      },
    });

    const granted = result === 'completed' || (result === 'unavailable' && Platform.isSimulator);
    if (!granted) {
      if (result === 'skipped') {
        Platform.showToast('需要看完广告才能复活继续');
      } else {
        Platform.showToast('广告暂时不可用');
      }
      this._showFailOverlay(failReason);
      return;
    }

    if (result === 'unavailable' && Platform.isSimulator) {
      Platform.showToast('开发模式：免费复活');
    }

    this._revivesUsed += 1;
    this._finished = false;
    analytics.track('level_revive', {
      mode: 'level',
      level_id: this._levelDef.id,
      fail_reason: failReason,
      score: BoardManager.score,
      steps_used: BoardManager.stepsUsed,
    });

    if (failReason === 'step_limit') {
      this._effectiveStepLimit += 10;
      this._updateHudSteps(BoardManager.stepsUsed);
      if (BoardManager.getEmptyCells().length <= 4) {
        const cleared = BoardManager.revive();
        await this._boardView.animateReviveClear(cleared);
      }
      Platform.showToast('复活成功！步数 +10', 'success');
    } else if (failReason === 'time_out') {
      this._timeRemaining = 60;
      this._timerActive = true;
      this._updateHudTime(this._timeRemaining);
      if (BoardManager.getEmptyCells().length <= 4) {
        const cleared = BoardManager.revive();
        await this._boardView.animateReviveClear(cleared);
      }
      Platform.showToast('复活成功！时间 +60 秒', 'success');
    } else {
      const cleared = BoardManager.revive();
      await this._boardView.animateReviveClear(cleared);
      if (this._levelDef.type === 'steps' && this._effectiveStepLimit - BoardManager.stepsUsed <= 5) {
        this._effectiveStepLimit += 5;
        this._updateHudSteps(BoardManager.stepsUsed);
      }
      if (this._levelDef.type === 'timed') {
        if (this._timeRemaining < 30) this._timeRemaining = 30;
        this._timerActive = true;
        this._updateHudTime(this._timeRemaining);
      }
      Platform.showToast('复活成功！已清空部分障碍', 'success');
    }

    AudioManager.play('propSuccess');
    this._refreshLandingPreview();
  }

  // ─── Prop Handlers ───────────────────────────────────────

  private _onPropRequest = (type: PropType) => {
    if (this._finished || this._tutorialActive) return;

    // 若正在另一个道具的瞄准态，先退回该道具避免连点冲突
    if (this._activeTargetingProp) {
      if (this._activeTargetingProp === type) {
        this._cancelTargetingProp();
        return;
      }
      this._cancelTargetingProp();
    }

    const canRequestUse = PropManager.canRequestUse(type);
    analytics.track('prop_request', {
      mode: 'level',
      prop_type: type,
      level_id: this._levelDef.id,
      can_request: canRequestUse,
      stock: PropManager.getStock(type),
      score: BoardManager.score,
      steps_used: BoardManager.stepsUsed,
    });
    this._propInfoOverlay.show(type, canRequestUse, () => this._confirmPropUse(type));
  };

  private _confirmPropUse(type: PropType): void {
    if (this._finished || this._tutorialActive) return;

    PropManager.requestUse(type, { levelId: this._levelDef.id, mode: 'level' }).then(({ granted, source }) => {
      if (granted && !this._finished) {
        analytics.track('prop_use', {
          mode: 'level',
          prop_type: type,
          source,
          level_id: this._levelDef.id,
          score: BoardManager.score,
          steps_used: BoardManager.stepsUsed,
        });
        this._executeProp(type);
      }
    });
  }

  private _executeProp(type: PropType): void {
    this._activeTargetingProp = type;
    switch (type) {
      case PropType.ColorBlast:
        this._boardView.setInteractionMode('colorBlast');
        this._showTargetingBanner('点击棋盘任意一颗彩珠，消除全盘同色（+2分/颗）');
        break;
      case PropType.CrossClear:
        this._boardView.setInteractionMode('crossClear');
        this._showTargetingBanner('点击任意格子，清空整行整列及障碍（+2分/颗）');
        break;
      case PropType.WildNext:
        this._boardView.setInteractionMode('wildPick');
        this._showTargetingBanner('点击棋盘任意珠子，立即变为万能彩虹珠');
        break;
    }
  }

  private _cancelTargetingProp(): void {
    if (!this._activeTargetingProp) return;
    const cancelled = this._activeTargetingProp;
    this._activeTargetingProp = null;
    this._boardView.setInteractionMode('normal');
    this._hideTargetingBanner();
    PropManager.refundCancelledUse(cancelled);
    Platform.showToast('已取消，道具次数已退回库存');
  }

  private _onPropTargetedDone = (result: { score: number }) => {
    this._activeTargetingProp = null;
    this._hideTargetingBanner();
    this._afterPropScoreChanged(result.score);
    this._refreshLandingPreview();
  };

  private _afterPropScoreChanged(scoreDelta: number): void {
    AudioManager.play('propSuccess');
    if (scoreDelta > 0) {
      this._onScoreChanged(BoardManager.score, scoreDelta);
    }
  }

  private _refreshLandingPreview(): void {
    if (this._tutorialActive || this._finished) {
      this._boardView?.clearPositionPreview();
      return;
    }
    const positions = BoardManager.getNextPositions();
    this._boardView?.showPositionPreview(positions, BoardManager.nextColors);
  }

  private _createTargetingBanner(previewY: number): void {
    const banner = new PIXI.Container();
    banner.x = Game.logicWidth / 2;
    banner.y = previewY + 14;
    banner.visible = false;

    const w = Math.min(640, Game.logicWidth - 36);
    const h = 72;
    const bg = new PIXI.Graphics();
    bg.lineStyle(3, 0xFEF08A, 0.95);
    bg.beginFill(0x0E3B75, 0.94);
    bg.drawRoundedRect(-w / 2, -h / 2, w, h, 22);
    bg.endFill();
    banner.addChild(bg);

    const text = new PIXI.Text('', new PIXI.TextStyle({
      fontSize: 21,
      fill: 0xFEF08A,
      fontWeight: 'bold',
      fontFamily: 'PingFang SC, Microsoft YaHei, Arial',
    }));
    text.anchor.set(0, 0.5);
    text.x = -w / 2 + 22;
    text.y = 0;
    banner.addChild(text);

    const cancelBtn = new PIXI.Container();
    cancelBtn.x = w / 2 - 58;
    cancelBtn.y = 0;
    cancelBtn.eventMode = 'static';
    cancelBtn.cursor = 'pointer';
    cancelBtn.hitArea = new PIXI.RoundedRectangle(-42, -22, 84, 44, 16);

    const cBg = new PIXI.Graphics();
    cBg.beginFill(0xEF4444, 0.92);
    cBg.lineStyle(2, 0xFECACA, 0.9);
    cBg.drawRoundedRect(-40, -20, 80, 40, 14);
    cBg.endFill();
    cancelBtn.addChild(cBg);

    const cText = new PIXI.Text('取消', new PIXI.TextStyle({
      fontSize: 20,
      fill: 0xFFFFFF,
      fontWeight: 'bold',
      fontFamily: 'PingFang SC, Microsoft YaHei, Arial',
    }));
    cText.anchor.set(0.5, 0.5);
    cancelBtn.addChild(cText);
    cancelBtn.on('pointerdown', () => {
      AudioManager.play('button');
      this._cancelTargetingProp();
    });
    banner.addChild(cancelBtn);

    this.container.addChild(banner);
    this._targetingBanner = banner;
    this._targetingText = text;
  }

  private _showTargetingBanner(msg: string): void {
    if (!this._targetingBanner || !this._targetingText) return;
    this._targetingText.text = msg;
    this._targetingBanner.visible = true;
    this.container.addChild(this._targetingBanner);
  }

  private _hideTargetingBanner(): void {
    if (this._targetingBanner) {
      this._targetingBanner.visible = false;
    }
  }

  // ─── Navigation Handlers ─────────────────────────────────

  private _onRetry = () => {
    if (this._tutorialActive) return;
    analytics.track('level_retry', {
      mode: 'level',
      level_id: this._levelDef.id,
      score: BoardManager.score,
      steps_used: BoardManager.stepsUsed,
    });
    SceneManager.switchTo('level');
  };

  private _onNext = () => {
    const nextId = this._levelDef.id + 1;
    if (nextId <= TOTAL_LEVELS) {
      LevelManager.currentLevelId = nextId;
      SceneManager.switchTo('level');
    } else {
      SceneManager.switchTo('levelSelect');
    }
  };

  private _onBack = () => {
    if (this._tutorialActive) return;
    analytics.track('level_quit', {
      mode: 'level',
      level_id: this._levelDef.id,
      score: BoardManager.score,
      steps_used: BoardManager.stepsUsed,
      duration_ms: Date.now() - this._roundStartTs,
    });
    SceneManager.switchTo('levelSelect');
  };

  private _onHome = () => {
    if (this._tutorialActive) return;
    SceneManager.switchTo('home');
  };

  // ─── Event Binding ───────────────────────────────────────

  private _onBoardSelected = (_pos: Point) => {
    if (!this._tutorialActive || this._tutorialOverlay.currentStep !== 'select') return;
    analytics.trackTutorialStep({
      stepId: 'select_first_piece',
      stepIndex: 1,
      status: 'done',
      isForce: true,
      extra: { level_id: this._levelDef.id },
    });
    this._tutorialOverlay.setStep('move');
  };

  private _onTutorialRejected = () => {
    if (!this._tutorialActive) return;
    this._tutorialOverlay.flashRejected();
  };

  private _bindEvents(): void {
    EventBus.on('ui:scoreChanged', this._onScoreChanged);
    EventBus.on('ui:moveComplete', this._onMoveComplete);
    EventBus.on('board:eliminated', this._onBoardEliminated);
    EventBus.on('board:selected', this._onBoardSelected);
    EventBus.on('ui:gameOver', this._onGameOver);
    EventBus.on('level:retry', this._onRetry);
    EventBus.on('level:next', this._onNext);
    EventBus.on('level:back', this._onBack);
    EventBus.on('level:home', this._onHome);
    EventBus.on('prop:request', this._onPropRequest);
    EventBus.on('prop:crossClearDone', this._onPropTargetedDone);
    EventBus.on('prop:colorBlastDone', this._onPropTargetedDone);
    EventBus.on('prop:wildPickDone', this._onPropTargetedDone);
    EventBus.on('tutorial:rejected', this._onTutorialRejected);
  }

  private _unbindEvents(): void {
    EventBus.off('ui:scoreChanged', this._onScoreChanged);
    EventBus.off('ui:moveComplete', this._onMoveComplete);
    EventBus.off('board:eliminated', this._onBoardEliminated);
    EventBus.off('board:selected', this._onBoardSelected);
    EventBus.off('ui:gameOver', this._onGameOver);
    EventBus.off('level:retry', this._onRetry);
    EventBus.off('level:next', this._onNext);
    EventBus.off('level:back', this._onBack);
    EventBus.off('level:home', this._onHome);
    EventBus.off('prop:request', this._onPropRequest);
    EventBus.off('prop:crossClearDone', this._onPropTargetedDone);
    EventBus.off('prop:colorBlastDone', this._onPropTargetedDone);
    EventBus.off('prop:wildPickDone', this._onPropTargetedDone);
    EventBus.off('tutorial:rejected', this._onTutorialRejected);
  }

  private _createBackButton(): PIXI.Container {
    const btn = new PIXI.Container();
    btn.eventMode = 'static';
    btn.cursor = 'pointer';
    btn.hitArea = new PIXI.Circle(0, 0, 44);

    // Soft feathered Gaussian cast shadow (zero hard vector circle edge!)
    const shHolder = new PIXI.Container();
    btn.addChild(shHolder);
    loadImageTexture('subpkg_assets/images/pieces/contact_shadow.png').then((tex) => {
      if (!tex || shHolder.destroyed) return;
      const shSp = new PIXI.Sprite(tex);
      shSp.anchor.set(0.5, 0.5);
      shSp.width = 112;
      shSp.height = 104;
      shSp.x = 2;
      shSp.y = 14;
      shSp.alpha = 0.55;
      shHolder.addChild(shSp);
    });

    loadImageTexture('subpkg_assets/images/ui/btn_back_counter.png').then((tex) => {
      if (!tex || btn.destroyed) return;
      const sp = new PIXI.Sprite(tex);
      sp.anchor.set(0.5, 0.5);
      sp.width = 76;
      sp.height = 76;
      btn.addChild(sp);
    });

    btn.on('pointerdown', () => {
      if (this._tutorialActive) return;
      AudioManager.play('button');
      TweenManager.to({ target: btn.scale, props: { x: 0.90, y: 0.90 }, duration: 0.07, ease: Ease.easeOutQuad });
    });
    btn.on('pointerup', () => {
      TweenManager.to({ target: btn.scale, props: { x: 1, y: 1 }, duration: 0.14, ease: Ease.easeOutBack });
      if (this._tutorialActive) return;
      analytics.track('level_quit', {
        mode: 'level',
        level_id: this._levelDef.id,
        score: BoardManager.score,
        steps_used: BoardManager.stepsUsed,
        duration_ms: Date.now() - this._roundStartTs,
        source: 'top_back',
      });
      SceneManager.switchTo('levelSelect');
    });
    btn.on('pointerupoutside', () => {
      TweenManager.to({ target: btn.scale, props: { x: 1, y: 1 }, duration: 0.14, ease: Ease.easeOutQuad });
    });
    return btn;
  }

  private _openSettingsOverlay(): void {
    if (!this._settingsOverlay) {
      this._settingsOverlay = new SettingsOverlay();
    }
    this.container.addChild(this._settingsOverlay);
    this._settingsOverlay.show();
  }

  private _shouldRunLevel1Tutorial(levelId: number): boolean {
    if (levelId !== 1) return false;
    const state = PersistService.readJSON<{ completed?: boolean }>(LEVEL1_TUTORIAL_KEY);
    return state?.completed !== true;
  }

  private _getFailReason(): string {
    if (this._levelDef.type === 'timed' && this._timeRemaining <= 0) return 'time_out';
    if (this._levelDef.type === 'steps' && this._effectiveStepLimit > 0 && BoardManager.stepsUsed >= this._effectiveStepLimit) {
      return 'step_limit';
    }
    if (BoardManager.gameOver) return 'board_full';
    return 'score_below_pass';
  }
}
