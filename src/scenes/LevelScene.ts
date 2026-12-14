import * as PIXI from 'pixi.js';
import { Game } from '@/core/Game';
import { SceneManager, type Scene } from '@/core/SceneManager';
import { EventBus } from '@/core/EventBus';
import { BoardManager } from '@/managers/BoardManager';
import { LevelManager } from '@/managers/LevelManager';
import { PropManager } from '@/managers/PropManager';
import { BoardView } from '@/gameobjects/BoardView';
import { PreviewPanel } from '@/ui/PreviewPanel';
import { LevelHud } from '@/ui/LevelHud';
import { LevelCompleteOverlay } from '@/ui/LevelCompleteOverlay';
import { LevelFailOverlay } from '@/ui/LevelFailOverlay';
import { SpecialPieceIntroOverlay } from '@/ui/SpecialPieceIntroOverlay';
import { LevelTutorialOverlay } from '@/ui/LevelTutorialOverlay';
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
import { BallSprite } from '@/gameobjects/BallSprite';
import { addImageSprite } from '@/utils/imageTexture';
import { SkinManager } from '@/managers/SkinManager';
import { PersistService } from '@/core/PersistService';
import { Platform } from '@/core/PlatformService';
import { AudioManager } from '@/core/AudioManager';
import { AUDIO_ASSETS, AUDIO_VOLUME } from '@/config/AudioConfig';
import type { Point } from '@/systems/PathFinder';
import { analytics } from '@/analytics';
import { showRewardedAd, warmupRewardedAd } from '@/utils/rewardedAd';

type LevelPlayfieldLayout = {
  hudW: number;
  hudY: number;
  previewY: number;
  boardCellSize: number;
  boardY: number;
  propY: number;
};

const LEVEL_PREVIEW_TOP_OFFSET = 36;
const LEVEL_PREVIEW_VISUAL_HEIGHT = 101;
const LEVEL_BOARD_SIDE_PADDING = 20;
const LEVEL_BOARD_MAX_CELL_SIZE = 72;
const LEVEL_BOARD_MIN_CELL_SIZE = 46;
const LEVEL_HUD_NORMAL_TOP_GAP = 58;
const LEVEL_HUD_COMPACT_TOP_GAP = 36;
const LEVEL_HUD_PREVIEW_NORMAL_GAP = 26;
const LEVEL_HUD_PREVIEW_COMPACT_GAP = 8;
const LEVEL_PREVIEW_BOARD_NORMAL_GAP = 30;
const LEVEL_PREVIEW_BOARD_COMPACT_GAP = 14;
const LEVEL_BOARD_PROP_NORMAL_GAP = 24;
const LEVEL_BOARD_PROP_COMPACT_GAP = 10;
const LEVEL_BOTTOM_MARGIN = 18;

export class LevelScene implements Scene {
  readonly name = 'level';
  readonly container = new PIXI.Container();

  private _boardView!: BoardView;
  private _hud!: LevelHud;
  private _previewPanel!: PreviewPanel;
  private _propBar!: PropBar;
  private _completeOverlay!: LevelCompleteOverlay;
  private _failOverlay!: LevelFailOverlay;
  private _introOverlay!: SpecialPieceIntroOverlay;
  private _propInfoOverlay!: PropInfoOverlay;
  private _tutorialOverlay!: LevelTutorialOverlay;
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

    // Background — bright playful
    const bg = createBgSprite(SkinManager.getGameplayBackground('level'), Game.logicWidth, Game.logicHeight, 0xE8F4F8);
    this.container.addChild(bg);

    const layout = this._computePlayfieldLayout();

    // Back button
    const backBtn = this._createBackButton();
    backBtn.x = 34;
    backBtn.y = Game.safeTop - 11;
    this.container.addChild(backBtn);

    // HUD — image-backed panel matching the level prototype.
    this._hud = new LevelHud(def, layout.hudW);
    this._hud.x = (Game.logicWidth - layout.hudW) / 2;
    this._hud.y = layout.hudY;
    this.container.addChild(this._hud);

    // Preview
    this._previewPanel = new PreviewPanel({ variant: 'level' });
    this._previewPanel.x = Game.logicWidth / 2;
    this._previewPanel.y = layout.previewY;
    this.container.addChild(this._previewPanel);

    // Board — level playful theme
    this._boardView = new BoardView('level');
    this._boardView.layout(Game.logicWidth, Game.logicHeight, Game.safeTop, {
      sidePadding: LEVEL_BOARD_SIDE_PADDING,
      maxCellSize: layout.boardCellSize,
      bottomPadding: 0,
    });
    this._boardView.y = layout.boardY;
    this.container.addChild(this._boardView);

    // Prop bar at bottom
    this._propBar = new PropBar();
    this._propBar.x = Game.logicWidth / 2;
    this._propBar.y = layout.propY;
    this.container.addChild(this._propBar);

    this._createTargetingBanner(layout.previewY);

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
    this._hud.updateScore(0);

    if (def.type === 'steps') {
      this._hud.updateSteps(0);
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
    this._boardView?.setTutorialGate(null);
    this._tutorialOverlay?.hide();
    this._previewPanel?.destroy();
    this._propBar?.destroy();
    if (this._tickerCallback) {
      Game.ticker.remove(this._tickerCallback);
      this._tickerCallback = null;
    }
  }

  private _computePlayfieldLayout(): LevelPlayfieldLayout {
    const normalLayout = this._computePlayfieldLayoutVariant(false);
    if (normalLayout.boardCellSize >= LEVEL_BOARD_MAX_CELL_SIZE) {
      return normalLayout;
    }
    return this._computePlayfieldLayoutVariant(true);
  }

  private _computePlayfieldLayoutVariant(compact: boolean): LevelPlayfieldLayout {
    const hudMaxW = compact ? 600 : 660;
    const hudW = Math.min(hudMaxW, Game.logicWidth - 64);
    const hudH = Math.round(hudW * 0.385);
    const hudY = Game.safeTop + (compact ? LEVEL_HUD_COMPACT_TOP_GAP : LEVEL_HUD_NORMAL_TOP_GAP);
    const hudPreviewGap = compact ? LEVEL_HUD_PREVIEW_COMPACT_GAP : LEVEL_HUD_PREVIEW_NORMAL_GAP;
    const previewBoardGap = compact ? LEVEL_PREVIEW_BOARD_COMPACT_GAP : LEVEL_PREVIEW_BOARD_NORMAL_GAP;
    const boardPropGap = compact ? LEVEL_BOARD_PROP_COMPACT_GAP : LEVEL_BOARD_PROP_NORMAL_GAP;

    const previewTop = hudY + hudH + hudPreviewGap;
    const previewY = previewTop + LEVEL_PREVIEW_TOP_OFFSET;
    const previewBottom = previewTop + LEVEL_PREVIEW_VISUAL_HEIGHT;

    const widthCellCap = Math.floor(
      (Game.logicWidth - LEVEL_BOARD_SIDE_PADDING * 2 - CELL_GAP * (BOARD_SIZE - 1)) / BOARD_SIZE
    );
    const boardAreaTop = previewBottom + previewBoardGap;
    const availableBoardVisualH =
      Game.logicHeight - LEVEL_BOTTOM_MARGIN - PROP_BAR_VISUAL_HEIGHT - boardPropGap - boardAreaTop;

    let boardCellSize = Math.min(LEVEL_BOARD_MAX_CELL_SIZE, widthCellCap);
    while (
      boardCellSize > LEVEL_BOARD_MIN_CELL_SIZE &&
      this._getBoardVisualHeight(boardCellSize) > availableBoardVisualH
    ) {
      boardCellSize -= 1;
    }

    const boardPad = Math.round(boardCellSize * 0.52);
    const boardPixelSize = boardCellSize * BOARD_SIZE + CELL_GAP * (BOARD_SIZE - 1);
    const boardY = boardAreaTop + boardPad;
    const propTop = boardAreaTop + boardPixelSize + boardPad * 2 + boardPropGap;

    return {
      hudW,
      hudY,
      previewY,
      boardCellSize,
      boardY,
      propY: propTop + PROP_BAR_TOP_OFFSET,
    };
  }

  private _getBoardVisualHeight(cellSize: number): number {
    return cellSize * BOARD_SIZE + CELL_GAP * (BOARD_SIZE - 1) + Math.round(cellSize * 0.52) * 2;
  }

  // ─── Game State Handlers ─────────────────────────────────

  private _onScoreChanged = (_total: number, _delta: number) => {
    if (this._finished) return;
    const score = BoardManager.score;
    this._hud.updateScore(score);

    if (this._levelDef.type === 'steps') {
      this._hud.updateSteps(BoardManager.stepsUsed);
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
    const score = BoardManager.score;
    this._hud.updateScore(score);

    if (this._levelDef.type === 'steps') {
      this._hud.updateSteps(BoardManager.stepsUsed);
    }
  };

  private _onMoveComplete = () => {
    if (this._finished) return;

    if (this._levelDef.type === 'steps') {
      this._hud.updateSteps(BoardManager.stepsUsed);
    }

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
    const previewAnchor = new PIXI.Point(
      this._previewPanel.x,
      this._previewPanel.y + 14,
    );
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
    this._hud.updateTime(this._timeRemaining);

    this._tickerCallback = () => {
      if (!this._timerActive || this._finished) return;
      const dt = Game.ticker.deltaMS / 1000;
      this._timeRemaining -= dt;
      this._hud.updateTime(this._timeRemaining);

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
      this._hud.setStepLimit(this._effectiveStepLimit, BoardManager.stepsUsed);
      if (BoardManager.getEmptyCells().length <= 4) {
        const cleared = BoardManager.revive();
        await this._boardView.animateReviveClear(cleared);
      }
      Platform.showToast('复活成功！步数 +10', 'success');
    } else if (failReason === 'time_out') {
      this._timeRemaining = 60;
      this._timerActive = true;
      this._hud.updateTime(this._timeRemaining);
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
        this._hud.setStepLimit(this._effectiveStepLimit, BoardManager.stepsUsed);
      }
      if (this._levelDef.type === 'timed') {
        if (this._timeRemaining < 30) this._timeRemaining = 30;
        this._timerActive = true;
        this._hud.updateTime(this._timeRemaining);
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

    addImageSprite(btn, 'subpkg_assets/images/classic_back_button.png', (sprite) => {
      sprite.width = 72;
      sprite.height = 72;
    });
    btn.hitArea = new PIXI.Circle(36, 36, 36);

    btn.on('pointerdown', () => {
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
    return btn;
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
