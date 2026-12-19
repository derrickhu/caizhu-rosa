import { counterNav, workshopNav, workshopSurface } from '@/ui/WorkshopControls';
import * as PIXI from 'pixi.js';
import { Game } from '@/core/Game';
import { SceneManager, type Scene } from '@/core/SceneManager';
import { EventBus } from '@/core/EventBus';
import { BoardManager } from '@/managers/BoardManager';
import { LevelManager } from '@/managers/LevelManager';
import { PropManager } from '@/managers/PropManager';
import { BoardView } from '@/gameobjects/BoardView';
import { TopStageView } from '@/ui/TopStageView';
import { LevelCompleteOverlay, type MilestoneRewardInfo } from '@/ui/LevelCompleteOverlay';
import { LevelFailOverlay } from '@/ui/LevelFailOverlay';
import { SpecialPieceIntroOverlay } from '@/ui/SpecialPieceIntroOverlay';
import { LevelTutorialOverlay } from '@/ui/LevelTutorialOverlay';
import { SettingsOverlay } from '@/ui/SettingsOverlay';
import { ClassicExitOverlay } from '@/ui/ClassicExitOverlay';
import { ToyCollectionManager } from '@/managers/ToyCollectionManager';
import { PROP_BAR_VISUAL_HEIGHT, PropBar } from '@/ui/PropBar';
import { PropInfoOverlay } from '@/ui/PropInfoOverlay';
import { getLevelDef, getMilestoneChestProgress, type LevelDef } from '@/config/LevelConfig';
import { LEVEL1_TUTORIAL_LAYOUT } from '@/config/Level1TutorialLayout';
import { buildLayoutForLevel } from '@/config/LevelLayouts';
import {
  getSpecialPieceIntros,
  hasSeenSpecialPieceIntro,
  markSpecialPieceIntroSeen,
  type SpecialPieceIntroDef,
} from '@/config/SpecialPieceIntroConfig';
import {
  PropType,
  PROP_DEFS,
  PROP_REWARDED_AD_UNIT_ID,
  REVIVE_REWARDED_AD_UNIT_ID,
} from '@/config/PropConfig';
import { LEVEL1_TUTORIAL_KEY } from '@/config/CloudConfig';
import { BOARD_SIZE, CELL_GAP } from '@/config/GameConfig';
import { createBgSprite } from '@/utils/bgHelper';
import { toyshopFrame } from '@/utils/boardPerspective';
import { createJellyButton } from '@/ui/NineSliceUi';
import { getHeavyFont } from '@/utils/fontLoader';
import { BallSprite } from '@/gameobjects/BallSprite';
import { SkinManager } from '@/managers/SkinManager';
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
const MILESTONE_PROP_ROTATION: readonly PropType[] = [
  PropType.ColorBlast,
  PropType.CrossClear,
  PropType.WildNext,
];

export class LevelScene implements Scene {
  readonly name = 'level';
  readonly container = new PIXI.Container();

  private _boardView!: BoardView;
  private _topStage!: TopStageView;
  private _propBar!: PropBar;
  private _nextGift: PropType | null = null;
  private _completeOverlay!: LevelCompleteOverlay;
  private _failOverlay!: LevelFailOverlay;
  private _introOverlay!: SpecialPieceIntroOverlay;
  private _propInfoOverlay!: PropInfoOverlay;
  private _tutorialOverlay!: LevelTutorialOverlay;
  private _pauseOverlay!: ClassicExitOverlay;
  private _settingsOverlay: SettingsOverlay | null = null;
  private _levelDef!: LevelDef;

  private _revivesUsed = 0;
  private _failRecorded = false;
  private _streakAirdropDone = false;
  private _finished = false;
  private _tutorialActive = false;
  private _roundStartTs = 0;
  private _activeTargetingProp: PropType | null = null;
  private _targetingBanner: PIXI.Container | null = null;
  private _targetingText: PIXI.Text | null = null;
  private _winPopupTimer: ReturnType<typeof setTimeout> | null = null;
  private _airdropTimer: ReturnType<typeof setTimeout> | null = null;

  onEnter(): void {
    this.container.removeChildren();
    AudioManager.playBGM(AUDIO_ASSETS.bgmLevel, AUDIO_VOLUME.bgmLevel);
    BallSprite.useTextures = true;
    this._finished = false;
    this._tutorialActive = false;
    this._revivesUsed = 0;
    this._failRecorded = false;
    this._streakAirdropDone = false;
    this._activeTargetingProp = null;
    this._targetingBanner = null;
    this._targetingText = null;
    this._clearWinPopupTimer();
    this._clearAirdropTimer();

    const levelId = Math.max(1, Math.floor(LevelManager.currentLevelId || LevelManager.maxUnlocked));
    const def = getLevelDef(levelId);
    this._levelDef = def;
    this._tutorialActive = this._shouldRunLevel1Tutorial(def.id);

    PropManager.resetSession();

    // 1. Active Theme 3-Band Background (Toyshop / Oak / Harbor)
    const theme = SkinManager.getSelectedTheme();
    const bg = createBgSprite(theme.gameBg, Game.logicWidth, Game.logicHeight, theme.palette.fallbackBg);
    this.container.addChild(bg);

    const layout = this._computePlayfieldLayout();

    // 2. Top Living Stage — Starless Left Progress Bar + Right Bold Target Score ("目标")
    this._topStage = new TopStageView({
      width: Game.logicWidth,
      height: layout.stageH,
      screenHeight: Game.logicHeight,
      mode: 'level',
      leftTitle: `第 ${def.id} 关`,
      leftValue: '0',
      rightTitle: '目标',
      rightValue: String(def.targetScore),
      showProgressBar: true,
      clearStreak: LevelManager.clearStreak,
      showFeverBar: def.id >= 3,
    });
    this._topStage.y = 0;
    this.container.addChild(this._topStage);

    const isCounter = theme.topStageKind === 'toyshop_mascot';
    const backBtn = this._createBackButton(isCounter);
    backBtn.x = 58;
    backBtn.y = Math.max(Game.safeTop + 28, 56);
    this.container.addChild(backBtn);

    // 3. Center 3D Perspective (Toyshop) / Beveled (Oak/Harbor) Board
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
      },
      getSpawnOriginGlobal: () => this._topStage.getPreviewGlobalCenter(),
      onSpawnDispense: () => this._topStage.animateTubeDispense(),
    });
    this.container.addChild(this._boardView);

    // 4. Bottom Pearl-Porcelain Pedestal Prop Dock + Boutique Settings Gear (aligned to rail across 16:9 & 19.5:9!)
    const toyFrame = this._boardView.isPerspective
      ? toyshopFrame(Game.logicWidth, Game.logicHeight)
      : null;
    this._propBar = new PropBar({
      onSettingsTap: () => this._openSettingsOverlay(),
    });
    this._propBar.x = Game.logicWidth / 2;
    this._propBar.y = toyFrame
      ? Math.min(Game.logicHeight - 94, Math.round(toyFrame.y + toyFrame.height * 0.896))
      : layout.propY;
    this.container.addChild(this._propBar);

    this._createTargetingBanner(this._boardView.isPerspective ? this._boardView.visualTopY - 8 : layout.boardY - 46);

    // Overlays
    this._completeOverlay = new LevelCompleteOverlay();
    this.container.addChild(this._completeOverlay);

    this._failOverlay = new LevelFailOverlay();
    this.container.addChild(this._failOverlay);

    this._introOverlay = new SpecialPieceIntroOverlay();
    this.container.addChild(this._introOverlay);
    this._boardView.on('pointerdown', () => this._introOverlay.dismissNotice());

    this._propInfoOverlay = new PropInfoOverlay();
    this.container.addChild(this._propInfoOverlay);

    this._tutorialOverlay = new LevelTutorialOverlay();
    this.container.addChild(this._tutorialOverlay);

    this._pauseOverlay = new ClassicExitOverlay();
    this.container.addChild(this._pauseOverlay);

    // Init board with level config + Gold ×2 tiles + Rocket/Wild synthesis + Fever + Anti-frustration mercyBias
    const mercyBias = (def.id <= 8 || LevelManager.failStreakOnCurrent >= 2)
      ? 0.42
      : (def.paceTag !== 'boss' ? 0.25 : 0);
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
      mysteryChance: def.mysteryChance,
      rocketBallChance: def.rocketBallChance,
      enableSynthesis: def.enableSynthesis,
      enableFever: def.id >= 3,
      mercyBias,
      goldTiles: def.goldTiles,
      guaranteedInitialPieces: def.guaranteedInitialPieces,
      guaranteedNextPieces: def.guaranteedNextPieces,
    };

    const openingLayout = this._tutorialActive
      ? LEVEL1_TUTORIAL_LAYOUT
      : buildLayoutForLevel(def);
    BoardManager.initLevelWithLayout(levelConfig, openingLayout);

    this._roundStartTs = Date.now();
    analytics.trackLevelStart({
      levelId: def.id,
      levelName: `第${def.id}关`,
      mode: 'level',
      extra: {
        chapter: def.chapter,
        pace_tag: def.paceTag,
        terrain_id: def.terrainId,
        target_score: def.targetScore,
        color_count: def.colorCount,
        gold_tiles: def.goldTiles.length,
        is_tutorial: this._tutorialActive,
      },
    });

    this._boardView.renderGoldTiles(def.goldTiles);
    this._boardView.syncWithBoard(true);
    const initialBoard = this._boardView;
    requestAnimationFrame(() => {
      if (this._boardView === initialBoard && !initialBoard.destroyed && !this._activeTargetingProp) {
        this._boardView.renderGoldTiles(def.goldTiles);
        this._boardView.syncWithBoard(true);
      }
    });

    this._updateHudScore(0);
    this._propBar.refresh();
    this._bindEvents();
    this._refreshLandingPreview();
    this._syncMascotTension();
    warmupRewardedAd(PROP_REWARDED_AD_UNIT_ID);
    warmupRewardedAd(REVIVE_REWARDED_AD_UNIT_ID);
    this._showIntroOrTutorial();
    if (!this._introOverlay.visible || this._introOverlay.isNotice) {
      this._highlightGift();
      this._scheduleStreakAirdrop(320);
    }
  }

  onExit(): void {
    this._clearWinPopupTimer();
    this._clearAirdropTimer();
    this._unbindEvents();
    this._tutorialActive = false;
    this._activeTargetingProp = null;
    this._settingsOverlay = null;
    this._boardView?.setTutorialGate(null);
    this._boardView?.setDangerPulse(false);
    this._boardView?.destroy({ children: true });
    this._tutorialOverlay?.hide();
    this._completeOverlay?.hide();
    this._topStage?.destroy();
    this._propBar?.destroy();
  }

  update(dt: number): void {
    this._tutorialOverlay?.update(dt);
    this._topStage?.update(dt);
    this._boardView?.update(dt);
    this._completeOverlay?.update(dt);
    this._failOverlay?.update(dt);
    this._introOverlay?.update(dt);
    this._propInfoOverlay?.update(dt);
  }

  private _clearWinPopupTimer(): void {
    if (this._winPopupTimer !== null) {
      clearTimeout(this._winPopupTimer);
      this._winPopupTimer = null;
    }
  }

  private _clearAirdropTimer(): void {
    if (this._airdropTimer !== null) {
      clearTimeout(this._airdropTimer);
      this._airdropTimer = null;
    }
  }

  private _scheduleStreakAirdrop(delayMs = 260): void {
    if (this._streakAirdropDone || this._tutorialActive || this._finished) return;
    if (this._levelDef.id < 2 || LevelManager.clearStreak < 1) return;
    this._clearAirdropTimer();
    this._airdropTimer = setTimeout(() => {
      this._airdropTimer = null;
      if (this.container.destroyed || this._finished || this._streakAirdropDone) return;
      this._streakAirdropDone = true;
      const boosters = LevelManager.getStreakBoosters(LevelManager.clearStreak);
      if (boosters.length === 0) return;
      const drops = BoardManager.spawnStreakBoosters(boosters);
      if (drops.length > 0) {
        this._boardView.animateStreakAirdrop(drops, LevelManager.clearStreak);
        this._refreshLandingPreview();
      }
    }, delayMs);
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
    this._topStage.setLeft(`第 ${this._levelDef.id} 关`, String(score));
    const ratio = this._levelDef.targetScore > 0 ? score / this._levelDef.targetScore : 0;
    this._topStage.setTargetProgress(ratio);
  }

  private _syncMascotTension(): void {
    const emptyCount = BoardManager.getEmptyCells().length;
    const inDanger = emptyCount <= 12;
    this._boardView?.setDangerPulse(inDanger);
    if (inDanger) {
      this._topStage?.setMood('nervous', 2.4);
    }
  }

  // ─── Game State Handlers ─────────────────────────────────

  private _onScoreChanged = (_total: number, delta: number) => {
    if (this._finished) return;
    const score = BoardManager.score;
    const target = this._levelDef.targetScore;
    if (delta > 0) {
      this._topStage.pulseLeftScore(score);
    } else {
      this._topStage.setLeft(`第 ${this._levelDef.id} 关`, String(score));
      this._topStage.setTargetProgress(target > 0 ? score / target : 0);
    }

    // Warm right-plaque anticipation bounce when within 1 match of winning!
    if (score < target && target - score <= 16) {
      this._topStage.pulseRightTarget();
    }

    if (score >= target) {
      this._onLevelComplete();
    }
  };

  private _onBoardEliminated = () => {
    if (this._finished) return;
    if (this._tutorialActive && this._tutorialOverlay.currentStep === 'move') {
      this._tutorialOverlay.visible = false;
    }
    this._syncMascotTension();
  };

  private _onMoveComplete = () => {
    if (this._finished) return;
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
        this._tutorialOverlay.visible = true;
        this._tutorialOverlay.setStep('complete');
      }
      return;
    }

    this._refreshLandingPreview();
  };

  private _onGameOver = () => {
    this._introOverlay.dismissNotice();
    if (this._finished) return;
    if (BoardManager.score >= this._levelDef.targetScore) {
      this._onLevelComplete();
    } else {
      this._onLevelFail();
    }
  };

  // Presentation only. The award was already recorded before the chest opened.
  private _highlightGift(): void {
    if (this._nextGift !== null) this._propBar.spotlight(this._nextGift);
    this._nextGift = null;
  }

  private _showIntroOrTutorial(): void {
    const intros = getSpecialPieceIntros(this._levelDef.id, SkinManager.getSelectedPiecePack().id)
      .filter(intro => !hasSeenSpecialPieceIntro(intro.id));
    if (intros.length === 0) {
      if (this._tutorialActive) this._startLevel1Tutorial();
      return;
    }
    this._showIntroQueue(intros);
  }

  private _showIntroQueue(intros: SpecialPieceIntroDef[]): void {
    const [intro, ...rest] = intros;
    // A new colour doesn't change the rules. Show it on the apron without blocking the board.
    if (this._boardView.isPerspective && intro.id.startsWith('color-') && intro.iconPiece && !rest.length) {
      this._introOverlay.announce(intro, this._boardView.visualTopY - 35, () => markSpecialPieceIntroSeen(intro.id));
      return;
    }
    this._introOverlay.show(intro, () => {
      markSpecialPieceIntroSeen(intro.id);
      if (rest.length > 0) {
        this._showIntroQueue(rest);
      } else if (this._tutorialActive) {
        this._startLevel1Tutorial();
      } else {
        this._highlightGift();
        this._scheduleStreakAirdrop(220);
      }
    });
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
      previewBanner: this._topStage.getPreviewBannerSize(),
      boardTop: this._boardView.visualTopY,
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
  }

  private _onLevelComplete(): void {
    this._introOverlay.dismissNotice();
    if (this._finished) return;
    this._finished = true;
    this._hideTargetingBanner();
    this._boardView.clearPositionPreview();
    this._boardView.setDangerPulse(false);

    const score = BoardManager.score;
    const def = this._levelDef;
    LevelManager.recordCompletion(def.id, score);
    this._topStage.setMood('cheer', 3.0);
    AudioManager.play('victory');

    // Every 5 levels cleared -> grant 1 free Milestone Prop Gift Chest + optional rewarded-ad 2x claim!
    let milestoneReward: MilestoneRewardInfo | undefined;
    if (def.hasMilestoneChest) {
      const rewardProp = milestoneProp(def.id);
      const propName = PROP_DEFS[rewardProp].name;
      PropManager.addStock(rewardProp, 1);
      milestoneReward = {
        propType: rewardProp,
        propName,
        onDoubleClaim: async () => {
          const result = await showRewardedAd(PROP_REWARDED_AD_UNIT_ID, {
            scene: 'level_milestone_double',
            levelId: def.id,
            extra: { prop_type: rewardProp },
          });
          const granted = result === 'completed' || (result === 'unavailable' && Platform.isSimulator);
          if (granted) {
            PropManager.addStock(rewardProp, 1);
            AudioManager.play('propSuccess');
            Platform.showToast(`双倍领取成功！${propName} +1`, 'success');
            return true;
          }
          if (result === 'skipped') {
            Platform.showToast('看完广告即可再领 1 个道具');
          } else {
            Platform.showToast('广告暂时不可用');
          }
          return false;
        },
      };
    }

    analytics.trackLevelClear({
      levelId: def.id,
      levelName: `第${def.id}关`,
      mode: 'level',
      durationMs: Date.now() - this._roundStartTs,
      extra: {
        score,
        target_score: def.targetScore,
        steps_used: BoardManager.stepsUsed,
        clear_streak: LevelManager.clearStreak,
        milestone_chest: def.hasMilestoneChest,
      },
    });

    const clearStreak = LevelManager.clearStreak;
    const coinsEarned = ToyCollectionManager.grantLevelClearCoins(def.id, clearStreak, def.hasMilestoneChest);
    const streakBoosterLabel = LevelManager.getStreakLabel(clearStreak) || undefined;
    const nextGoalTeaser = LevelManager.getNextGoalTeaser(def.id);
    // Let the winning flying score stars & Shiba cheer register for 360ms before presenting the modal!
    this._winPopupTimer = setTimeout(() => {
      this._winPopupTimer = null;
      if (this.container.destroyed) return;
      this._completeOverlay.show({
        levelId: def.id,
        chapterName: def.chapterName,
        score,
        targetScore: def.targetScore,
        clearStreak,
        coinsEarned,
        streakBoosterLabel,
        nextGoalTeaser,
        milestoneReward,
      });
    }, 360);
  }

  private _onLevelFail(): void {
    if (this._finished) return;
    this._finished = true;
    this._hideTargetingBanner();
    this._boardView.clearPositionPreview();
    // Do NOT break clearStreak yet! Only commit fail when player gives up (or cannot revive and exits/retries).

    analytics.trackLevelFail({
      levelId: this._levelDef.id,
      levelName: `第${this._levelDef.id}关`,
      mode: 'level',
      durationMs: Date.now() - this._roundStartTs,
      reason: 'board_full',
      extra: {
        score: BoardManager.score,
        steps_used: BoardManager.stepsUsed,
        target_score: this._levelDef.targetScore,
        revives_used: this._revivesUsed,
      },
    });
    this._showFailOverlay();
  }

  private _recordFailOnce(): void {
    if (this._failRecorded) return;
    this._failRecorded = true;
    LevelManager.recordFail();
  }

  private _showFailOverlay(): void {
    this._failOverlay.show({
      levelId: this._levelDef.id,
      score: BoardManager.score,
      targetScore: this._levelDef.targetScore,
      clearStreak: LevelManager.clearStreak,
      canRevive: this._revivesUsed < 1,
      onRevive: () => {
        void this._handleLevelRevive();
      },
      onGiveUp: () => {
        this._recordFailOnce();
      },
    });
  }

  private async _handleLevelRevive(): Promise<void> {
    if (this._revivesUsed >= 1) return;

    const result = await showRewardedAd(REVIVE_REWARDED_AD_UNIT_ID, {
      scene: 'level_revive',
      levelId: this._levelDef.id,
      extra: {
        fail_reason: 'board_full',
        score: BoardManager.score,
        target_score: this._levelDef.targetScore,
      },
    });

    const granted = result === 'completed' || (result === 'unavailable' && Platform.isSimulator);
    if (!granted) {
      if (result === 'skipped') {
        Platform.showToast('需要看完广告才能复活继续');
      } else {
        Platform.showToast('广告暂时不可用');
      }
      this._showFailOverlay();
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
      fail_reason: 'board_full',
      score: BoardManager.score,
      steps_used: BoardManager.stepsUsed,
    });

    const cleared = BoardManager.revive(true);
    await this._boardView.animateReviveClear(cleared, BoardManager.lastReviveWildPos);
    Platform.showToast(`复活成功！已清除 ${cleared.length} 颗并赠送1颗万能球`, 'success');
    AudioManager.play('propSuccess');
    this._syncMascotTension();
    this._refreshLandingPreview();
  }

  // ─── Prop Handlers ───────────────────────────────────────

  private _onPropRequest = (type: PropType) => {
    this._introOverlay.dismissNotice();
    if (this._finished || this._tutorialActive) return;

    if (this._activeTargetingProp) {
      if (this._activeTargetingProp === type) {
        this._cancelTargetingProp();
        return;
      }
      this._cancelTargetingProp();
    }

    const canRequestUse = PropManager.canRequestUse(type);
    const stock = PropManager.getStock(type);
    analytics.track('prop_request', {
      mode: 'level',
      prop_type: type,
      level_id: this._levelDef.id,
      can_request: canRequestUse,
      stock,
      score: BoardManager.score,
      steps_used: BoardManager.stepsUsed,
    });
    // 1-tap instant targeting when player already owns stock! Only show modal when empty or capped.
    if (stock > 0 && canRequestUse) {
      this._confirmPropUse(type);
      return;
    }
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
        this._showTargetingBanner('选一颗，吸除同色（含冰冻和锁链）');
        break;
      case PropType.CrossClear:
        this._boardView.setInteractionMode('crossClear');
        this._showTargetingBanner('选一格，清除整行和整列');
        break;
      case PropType.WildNext:
        this._boardView.setInteractionMode('wildPick');
        this._showTargetingBanner('选一颗，变成万能彩虹球');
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
    this._syncMascotTension();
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

    const w = Math.min(652, Game.logicWidth - 36);
    const h = 76;
    const bg = workshopSurface('heading', w, h);
    bg.position.set(-w / 2, -h / 2);
    banner.addChild(bg);

    const text = new PIXI.Text('', new PIXI.TextStyle({
      fontSize: 24,
      fill: 0xFFFFFF,
      stroke: 0x0E4C91,
      strokeThickness: 4,
      lineJoin: 'round',
      fontWeight: 'bold',
      fontFamily: getHeavyFont(),
    }));
    text.anchor.set(0, 0.5);
    text.x = -w / 2 + 26;
    text.y = -2;
    banner.addChild(text);

    const cancelBtn = createJellyButton({
      label: '取消', variant: 'linen', width: 112, height: 52, fontSize: 23,
      onTap: () => this._cancelTargetingProp(),
    });
    cancelBtn.x = w / 2 - 72;
    cancelBtn.y = -2;
    banner.addChild(cancelBtn);

    this.container.addChild(banner);
    this._targetingBanner = banner;
    this._targetingText = text;
  }

  private _showTargetingBanner(msg: string): void {
    if (!this._targetingBanner || !this._targetingText) return;
    this._targetingText.text = msg;
    this._targetingText.scale.set(1);
    this._targetingText.scale.set(Math.min(1, 476 / this._targetingText.width));
    this._targetingBanner.visible = true;
    this.container.addChild(this._targetingBanner);
  }

  private _hideTargetingBanner(): void {
    if (this._targetingBanner) {
      this._targetingBanner.visible = false;
    }
  }

  // ─── Navigation Handlers (Linear Single-Pass, Zero Map!) ──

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
    this._nextGift = this._levelDef.hasMilestoneChest ? milestoneProp(this._levelDef.id) : null;
    LevelManager.currentLevelId = nextId;
    SceneManager.switchTo('level');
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
    SceneManager.switchTo('home');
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

  private _createBackButton(isCounter: boolean): PIXI.Container {
    const onBack = () => {
      if (this._tutorialActive) return;
      const doQuit = () => {
        analytics.track('level_quit', {
          mode: 'level',
          level_id: this._levelDef.id,
          score: BoardManager.score,
          steps_used: BoardManager.stepsUsed,
          duration_ms: Date.now() - this._roundStartTs,
          source: 'top_back',
        });
        SceneManager.switchTo('home');
      };
      if (!this._finished && BoardManager.stepsUsed > 0) {
        const streak = LevelManager.clearStreak;
        this.container.addChild(this._pauseOverlay);
        this._pauseOverlay.show({
          hintText: streak >= 1 ? `退出将失去 ${streak} 连胜` : '退出将重新开始本关',
          hintColor: streak >= 1 ? 0xC2410C : 0x2B578C,
          showFlame: streak >= 1,
          onRestart: () => {
            this._recordFailOnce();
            this._onRetry();
          },
          onHome: () => {
            this._recordFailOnce();
            doQuit();
          },
        });
        return;
      }
      doQuit();
    };
    return isCounter ? counterNav('back', onBack) : workshopNav('back', 72, onBack);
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
}

function milestoneProp(level: number): PropType {
  const idx = Math.max(0, getMilestoneChestProgress(level).chestIndex - 1);
  return MILESTONE_PROP_ROTATION[idx % MILESTONE_PROP_ROTATION.length];
}
