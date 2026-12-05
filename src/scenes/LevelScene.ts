import * as PIXI from 'pixi.js';
import { Game } from '@/core/Game';
import { SceneManager, type Scene } from '@/core/SceneManager';
import { EventBus } from '@/core/EventBus';
import { BoardManager, type EliminationSummary } from '@/managers/BoardManager';
import { LevelManager } from '@/managers/LevelManager';
import { OrderManager } from '@/managers/OrderManager';
import { PropManager } from '@/managers/PropManager';
import { WorkshopManager } from '@/managers/WorkshopManager';
import { BoardView } from '@/gameobjects/BoardView';
import { PreviewPanel } from '@/ui/PreviewPanel';
import { LEVEL_HUD_TOTAL_H, LevelHud } from '@/ui/LevelHud';
import { LevelCompleteOverlay } from '@/ui/LevelCompleteOverlay';
import { LevelFailOverlay } from '@/ui/LevelFailOverlay';
import { SpecialPieceIntroOverlay } from '@/ui/SpecialPieceIntroOverlay';
import { LevelTutorialOverlay } from '@/ui/LevelTutorialOverlay';
import { PROP_BAR_TOP_OFFSET, PROP_BAR_VISUAL_HEIGHT, PropBar } from '@/ui/PropBar';
import { PropInfoOverlay } from '@/ui/PropInfoOverlay';
import { getLevelDef, TOTAL_LEVELS, type LevelDef } from '@/config/LevelConfig';
import { LEVEL1_TUTORIAL_LAYOUT } from '@/config/Level1TutorialLayout';
import { getLevelLayout } from '@/config/LevelLayouts';
import { getSpecialPieceIntros, hasSeenSpecialPieceIntro, markSpecialPieceIntroSeen, type SpecialPieceIntroDef } from '@/config/SpecialPieceIntroConfig';
import { PropType } from '@/config/PropConfig';
import { AD_UNITS } from '@/config/AdConfig';
import { LEVEL1_TUTORIAL_KEY } from '@/config/CloudConfig';
import { CELL_GAP } from '@/config/GameConfig';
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

const LEVEL_PREVIEW_TOP_OFFSET = 23;
const LEVEL_PREVIEW_VISUAL_HEIGHT = 46;
const LEVEL_BOARD_SIDE_PADDING = 20;
const LEVEL_BOARD_MIN_CELL_SIZE = 46;
const LEVEL_HUD_NORMAL_TOP_GAP = 10;
const LEVEL_HUD_COMPACT_TOP_GAP = 4;
const LEVEL_HUD_PREVIEW_NORMAL_GAP = 10;
const LEVEL_HUD_PREVIEW_COMPACT_GAP = 6;
const LEVEL_PREVIEW_BOARD_NORMAL_GAP = 14;
const LEVEL_PREVIEW_BOARD_COMPACT_GAP = 8;
const LEVEL_BOARD_PROP_NORMAL_GAP = 16;
const LEVEL_BOARD_PROP_COMPACT_GAP = 8;
const LEVEL_BOTTOM_MARGIN = 16;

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
  private _pendingVictoryTimer: ReturnType<typeof setTimeout> | null = null;
  private _pendingOverflowFailTimer: ReturnType<typeof setTimeout> | null = null;
  private _unlockingStaging = false;

  onEnter(): void {
    this.container.removeChildren();
    AudioManager.playBGM(AUDIO_ASSETS.bgmLevel, AUDIO_VOLUME.bgmLevel);
    BallSprite.useTextures = true;
    // 工坊闯关默认使用专属精雕串珠棋子，与顶部多色手链珠子 1:1 视觉统一（如玩家主动切换了收藏皮肤则尊重所选皮肤）
    BallSprite.useWorkshopBeads = SkinManager.selectedOrbSkinId === 'glass';
    this._finished = false;
    this._tutorialActive = false;
    this._revivesUsed = 0;
    this._activeTargetingProp = null;
    this._targetingBanner = null;
    this._targetingText = null;
    if (this._pendingVictoryTimer) {
      clearTimeout(this._pendingVictoryTimer);
      this._pendingVictoryTimer = null;
    }
    if (this._pendingOverflowFailTimer) {
      clearTimeout(this._pendingOverflowFailTimer);
      this._pendingOverflowFailTimer = null;
    }
    this._unlockingStaging = false;

    const levelId = LevelManager.currentLevelId;
    const def = getLevelDef(levelId);
    if (!def) {
      SceneManager.switchTo('levelSelect');
      return;
    }
    this._levelDef = def;
    this._effectiveStepLimit = def.stepLimit ?? 20;
    this._tutorialActive = this._shouldRunLevel1Tutorial(def.id);

    PropManager.resetSession();
    OrderManager.init(def.orders);

    // One-time milestone free prop sample on key tutorial/intro levels (Lv.2 / Lv.4 / Lv.8)
    const gifted = WorkshopManager.grantMilestonePropIfEligible(def.id);
    if (gifted) {
      Platform.showToast(`工坊赠礼：免费获得「${gifted.label}」×1！`, 'success');
    }

    const bg = createBgSprite(SkinManager.getGameplayBackground('level'), Game.logicWidth, Game.logicHeight, 0xE8F4F8);
    this.container.addChild(bg);

    const layout = this._computePlayfieldLayout(def.boardSize);

    // Back button aligned neatly beside the top level badge (below safeTop)
    const backBtn = this._createBackButton();
    backBtn.x = 22;
    backBtn.y = layout.hudY - 8;
    this.container.addChild(backBtn);

    // Order & Staging Counter HUD
    this._hud = new LevelHud(def, layout.hudW);
    this._hud.x = (Game.logicWidth - layout.hudW) / 2;
    this._hud.y = layout.hudY;
    this._hud.setOnUnlockStagingSlot(() => {
      void this._handleUnlockStagingSlot();
    });
    this.container.addChild(this._hud);

    // Preview panel
    this._previewPanel = new PreviewPanel({ variant: 'level' });
    this._previewPanel.x = Game.logicWidth / 2;
    this._previewPanel.y = layout.previewY;
    this.container.addChild(this._previewPanel);

    // Dynamic 7x7 / 8x8 Board
    this._boardView = new BoardView('level');
    this._boardView.layout(Game.logicWidth, Game.logicHeight, Game.safeTop, {
      sidePadding: LEVEL_BOARD_SIDE_PADDING,
      maxCellSize: layout.boardCellSize,
      bottomPadding: 0,
      boardSize: def.boardSize,
    });
    this._boardView.y = layout.boardY;
    this.container.addChild(this._boardView);

    // Prop bar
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

    // Register Soft DDA order-affinity provider before spawning
    BoardManager.setPreferredColorsProvider(() => OrderManager.getNeededColors());

    const levelConfig = {
      boardSize: def.boardSize,
      minLineLength: def.minLineLength,
      enableSynthesis: true,
      mercyBoost: WorkshopManager.getMercyBoost(def.id),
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
      const fixed = getLevelLayout(def.layoutId);
      if (fixed) {
        BoardManager.initLevelWithLayout(levelConfig, fixed);
      } else {
        BoardManager.initLevel(levelConfig);
      }
    } else {
      BoardManager.initLevel(levelConfig);
    }

    this._roundStartTs = Date.now();
    analytics.trackLevelStart({
      levelId: def.id,
      levelName: `第${def.id}关-${def.chapter}`,
      mode: 'level',
      extra: {
        schema: 'v2_workshop',
        board_size: def.boardSize,
        min_line: def.minLineLength,
        color_count: def.colorCount,
        step_limit: this._effectiveStepLimit,
        order_count: def.orders.length,
        is_tutorial: this._tutorialActive,
      },
    });

    this._boardView.syncWithBoard(true);
    requestAnimationFrame(() => {
      if (!this.container.destroyed && this._boardView) {
        this._boardView.syncWithBoard(true);
      }
    });

    this._syncHudOrders();
    this._hud.updateSteps(0);
    this._propBar.refresh();
    this._bindEvents();
    this._refreshLandingPreview();

    warmupRewardedAd(AD_UNITS.rewardAssist);
    warmupRewardedAd(AD_UNITS.rewardRevive);
    warmupRewardedAd(AD_UNITS.rewardMeta);
    this._showIntroOrStartTimer();
  }

  onExit(): void {
    this._unbindEvents();
    if (this._pendingVictoryTimer) {
      clearTimeout(this._pendingVictoryTimer);
      this._pendingVictoryTimer = null;
    }
    if (this._pendingOverflowFailTimer) {
      clearTimeout(this._pendingOverflowFailTimer);
      this._pendingOverflowFailTimer = null;
    }
    BoardManager.setPreferredColorsProvider(null);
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

  private _computePlayfieldLayout(boardSize: number): LevelPlayfieldLayout {
    const maxCellCap = boardSize <= 7 ? 88 : boardSize === 8 ? 78 : 72;
    const normalLayout = this._computePlayfieldLayoutVariant(false, boardSize, maxCellCap);
    if (normalLayout.boardCellSize >= maxCellCap - 6) {
      return normalLayout;
    }
    return this._computePlayfieldLayoutVariant(true, boardSize, maxCellCap);
  }

  private _computePlayfieldLayoutVariant(
    compact: boolean,
    boardSize: number,
    maxCellCap: number,
  ): LevelPlayfieldLayout {
    const hudMaxW = compact ? 678 : 706;
    const hudW = Math.min(hudMaxW, Game.logicWidth - 28);
    const hudH = LEVEL_HUD_TOTAL_H;
    const hudY = Game.safeTop + (compact ? LEVEL_HUD_COMPACT_TOP_GAP : LEVEL_HUD_NORMAL_TOP_GAP);
    const hudPreviewGap = compact ? LEVEL_HUD_PREVIEW_COMPACT_GAP : LEVEL_HUD_PREVIEW_NORMAL_GAP;
    const previewBoardGap = compact ? LEVEL_PREVIEW_BOARD_COMPACT_GAP : LEVEL_PREVIEW_BOARD_NORMAL_GAP;
    const boardPropGap = compact ? LEVEL_BOARD_PROP_COMPACT_GAP : LEVEL_BOARD_PROP_NORMAL_GAP;

    const previewTop = hudY + hudH + hudPreviewGap;
    const previewY = previewTop + LEVEL_PREVIEW_TOP_OFFSET;
    const previewBottom = previewTop + LEVEL_PREVIEW_VISUAL_HEIGHT;

    const widthCellCap = Math.floor(
      (Game.logicWidth - LEVEL_BOARD_SIDE_PADDING * 2 - CELL_GAP * (boardSize - 1)) / boardSize
    );
    const boardAreaTop = previewBottom + previewBoardGap;
    const availableBoardVisualH =
      Game.logicHeight - LEVEL_BOTTOM_MARGIN - PROP_BAR_VISUAL_HEIGHT - boardPropGap - boardAreaTop;

    let boardCellSize = Math.min(maxCellCap, widthCellCap);
    while (
      boardCellSize > LEVEL_BOARD_MIN_CELL_SIZE &&
      this._getBoardVisualHeight(boardCellSize, boardSize) > availableBoardVisualH
    ) {
      boardCellSize -= 1;
    }

    const boardPad = Math.round(boardCellSize * 0.52);
    const boardPixelSize = boardCellSize * boardSize + CELL_GAP * (boardSize - 1);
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

  private _getBoardVisualHeight(cellSize: number, boardSize: number): number {
    return cellSize * boardSize + CELL_GAP * (boardSize - 1) + Math.round(cellSize * 0.52) * 2;
  }

  // ─── Order, Staging Tray & Turn State Handlers ───────────

  private _syncHudOrders(): void {
    this._hud.updateState({
      visibleBracelets: OrderManager.getVisibleBracelets(),
      completedBracelets: OrderManager.getCompletedBraceletCount(),
      totalBracelets: OrderManager.getTotalBraceletCount(),
      obstacles: OrderManager.getObstacleOrders(),
      stagingSlots: OrderManager.stagingSlots,
      unlockedStagingCount: OrderManager.unlockedStagingCount,
      stagingDanger: OrderManager.isStagingDanger(),
      isFever: OrderManager.isFeverState(),
    });
  }

  private async _handleUnlockStagingSlot(): Promise<void> {
    if (this._finished || this._unlockingStaging || OrderManager.isExtraStagingSlotUnlocked()) return;
    this._unlockingStaging = true;

    const result = await showRewardedAd(AD_UNITS.rewardAssist, {
      scene: 'level_unlock_staging_slot',
      levelId: this._levelDef.id,
      extra: {
        occupied_staging: OrderManager.getOccupiedStagingCount(),
        steps_used: BoardManager.stepsUsed,
      },
    });
    this._unlockingStaging = false;
    if (this.container.destroyed || this._finished) return;

    const granted = result === 'completed' || (result === 'unavailable' && Platform.isSimulator);
    if (!granted) {
      if (result === 'skipped') {
        Platform.showToast('看完广告即可解锁第 5 个暂存格');
      } else {
        Platform.showToast('广告暂时不可用');
      }
      return;
    }

    if (OrderManager.unlockExtraStagingSlot()) {
      AudioManager.play('propSuccess');
      this._syncHudOrders();
      this._hud.pulseStagingSlot(OrderManager.totalStagingSlots - 1);
      Platform.showToast('已解锁第 5 个暂存位！', 'success');
      analytics.track('level_unlock_staging_slot', {
        level_id: this._levelDef.id,
        occupied_staging: OrderManager.getOccupiedStagingCount(),
        steps_used: BoardManager.stepsUsed,
      });
    }
  }

  private _onEliminationSummary = (summary: EliminationSummary, anchorPos?: Point) => {
    if (this._finished || !summary) return;
    const result = OrderManager.applyElimination(summary);
    const hasVisualActivity =
      result.deltas.length > 0 ||
      result.stagedEvents.length > 0 ||
      result.transferEvents.length > 0 ||
      result.arrivals.length > 0;

    if (hasVisualActivity) {
      const origin = anchorPos ?? summary.lines[0]?.cells[0] ?? {
        row: Math.floor(this._levelDef.boardSize / 2),
        col: Math.floor(this._levelDef.boardSize / 2),
      };

      // Update HUD first so new order sockets & staging dish coordinates exist before launching flights
      this._syncHudOrders();

      for (const arr of result.arrivals) {
        this._hud.animateOrderArrival(arr.displaySlot);
      }

      let flightIdx = 0;

      // 1) Direct board -> active bracelet socket flights
      for (const delta of result.deltas) {
        if (delta.filledSlotEvents.length > 0) {
          for (const ev of delta.filledSlotEvents) {
            const targetGlobal = this._hud.getBeadSocketGlobalPosition(ev.orderIndex, ev.slotIndex);
            this._boardView.flyBeadToSocket({
              fromCell: origin,
              targetGlobal,
              color: ev.color,
              isMaster: ev.isMaster,
              delay: flightIdx * 0.07,
              onArrive: () => {
                if (!this.container.destroyed) {
                  this._hud.pulseBeadSocket(ev.orderIndex, ev.slotIndex);
                }
              },
            });
            flightIdx += 1;
          }
        } else if (delta.progress.target.kind !== 'bracelet') {
          const targetGlobal = this._hud.getObstacleBadgeGlobalPosition();
          this._boardView.flyBeadToSocket({
            fromCell: origin,
            targetGlobal,
            color: summary.lines[0]?.color ?? -1,
            delay: flightIdx * 0.07,
            onArrive: () => {
              if (!this.container.destroyed) {
                this._hud.pulseQueuePill();
              }
            },
          });
          flightIdx += 1;
        }
      }

      // 2) Off-order board -> Staging Tray porcelain pocket flights!
      for (const staged of result.stagedEvents) {
        const targetGlobal = this._hud.getStagingSlotGlobalPosition(staged.stagingIndex);
        this._boardView.flyBeadToSocket({
          fromCell: origin,
          targetGlobal,
          color: staged.color,
          delay: flightIdx * 0.07,
          onArrive: () => {
            if (!this.container.destroyed) {
              this._hud.pulseStagingSlot(staged.stagingIndex);
            }
          },
        });
        flightIdx += 1;
      }

      // 3) Auto-transfer Staging Tray -> Newly Arrived Bracelet Order flights!
      result.transferEvents.forEach((tr, idx) => {
        const fromGlobal = this._hud.getStagingSlotGlobalPosition(tr.fromStagingIndex);
        const targetGlobal = this._hud.getBeadSocketGlobalPosition(tr.toOrderIndex, tr.toBeadSlotIndex);
        this._boardView.flyBeadBetweenGlobal({
          fromGlobal,
          targetGlobal,
          color: tr.color,
          delay: 0.16 + idx * 0.08,
          onArrive: () => {
            if (!this.container.destroyed) {
              this._hud.pulseBeadSocket(tr.toOrderIndex, tr.toBeadSlotIndex);
            }
          },
        });
      });

      if (result.arrivals.length > 0 || result.deltas.some(d => d.justCompleted)) {
        AudioManager.play('propSuccess');
        analytics.track('level_order_complete', {
          level_id: this._levelDef.id,
          remaining_total: OrderManager.getTotalRemaining(),
          steps_used: BoardManager.stepsUsed,
          auto_transfers: result.transferEvents.length,
        });
      }
    }

    if (OrderManager.isAllComplete()) {
      this._triggerLevelComplete();
      return;
    }

    if (result.stagingOverflow && !this._tutorialActive) {
      // Short 380ms beat so player sees the final bead land in the last staging pocket before fail overlay opens
      this._pendingOverflowFailTimer = setTimeout(() => {
        this._pendingOverflowFailTimer = null;
        if (!this.container.destroyed && !this._finished && !OrderManager.isAllComplete()) {
          this._onLevelFail('staging_full');
        }
      }, 380);
    }
  };

  private _onMoveComplete = () => {
    if (this._finished) return;

    this._hud.updateSteps(BoardManager.stepsUsed);

    if (this._tutorialActive) {
      if (this._tutorialOverlay.currentStep === 'move') {
        analytics.trackTutorialStep({
          stepId: 'move_first_piece',
          stepIndex: 2,
          status: 'done',
          isForce: true,
          extra: { level_id: this._levelDef.id, schema: 'v2_workshop' },
        });
        this._tutorialOverlay.setStep('complete');
      }
      return;
    }

    if (OrderManager.isAllComplete()) {
      this._triggerLevelComplete();
      return;
    }

    if (OrderManager.isStagingFull()) {
      if (!this._pendingOverflowFailTimer) {
        this._onLevelFail('staging_full');
      }
      return;
    }

    if (this._effectiveStepLimit > 0 && BoardManager.stepsUsed >= this._effectiveStepLimit) {
      this._onLevelFail('step_limit');
      return;
    }

    this._refreshLandingPreview();
  };

  private _onGameOver = () => {
    if (this._finished || OrderManager.isAllComplete()) return;
    this._onLevelFail('board_full');
  };

  private _triggerLevelComplete(): void {
    if (this._finished) return;
    this._finished = true;
    this._timerActive = false;
    this._hideTargetingBanner();
    this._boardView.clearPositionPreview();

    const stepsUsed = BoardManager.stepsUsed;
    const remainingSteps = Math.max(0, this._effectiveStepLimit - stepsUsed);
    const stars = OrderManager.computeStars(stepsUsed, this._effectiveStepLimit);
    const baseCoins = this._levelDef.coinReward + remainingSteps * 3;
    const score = BoardManager.score + remainingSteps * 5;

    LevelManager.recordOrderCompletion(this._levelDef.id, score, stars);
    WorkshopManager.recordLevelOutcome(this._levelDef.id, true);
    WorkshopManager.addCoins(baseCoins, `level_${this._levelDef.id}`);
    AudioManager.play('victory');

    analytics.trackLevelClear({
      levelId: this._levelDef.id,
      levelName: `第${this._levelDef.id}关-${this._levelDef.chapter}`,
      mode: 'level',
      durationMs: Date.now() - this._roundStartTs,
      extra: {
        schema: 'v2_workshop',
        score,
        stars,
        steps_used: stepsUsed,
        steps_remaining: remainingSteps,
        coins_earned: baseCoins,
        revives_used: this._revivesUsed,
      },
    });

    const isLast = this._levelDef.id >= TOTAL_LEVELS;
    // Brief 420ms celebration pause so the final bracelet finishes flying into the order slot
    this._pendingVictoryTimer = setTimeout(() => {
      this._pendingVictoryTimer = null;
      if (this.container.destroyed) return;
      this._completeOverlay.show({
        score,
        stars,
        isLastLevel: isLast,
        coinsEarned: baseCoins,
        onTripleCoins: () => this._handleTripleCoins(baseCoins),
      });
    }, 420);
  }

  private async _handleTripleCoins(baseCoins: number): Promise<boolean> {
    const result = await showRewardedAd(AD_UNITS.rewardMeta, {
      scene: 'level_reward_triple',
      levelId: this._levelDef.id,
      extra: { base_coins: baseCoins, bonus_coins: baseCoins * 2 },
    });
    const granted = result === 'completed' || (result === 'unavailable' && Platform.isSimulator);
    if (!granted) {
      if (result === 'skipped') {
        Platform.showToast('看完广告即可领取 3 倍匠心币');
      } else {
        Platform.showToast('广告暂时不可用');
      }
      return false;
    }

    const bonus = baseCoins * 2;
    WorkshopManager.addCoins(bonus, `level_${this._levelDef.id}_triple`);
    AudioManager.play('propSuccess');
    Platform.showToast(`额外获得 +${bonus} 匠心币！`, 'success');
    return true;
  }

  private _onLevelFail(reasonOverride?: string): void {
    if (this._finished) return;
    this._finished = true;
    this._timerActive = false;
    this._hideTargetingBanner();
    this._boardView.clearPositionPreview();

    const failReason = reasonOverride ?? this._getFailReason();
    WorkshopManager.recordLevelOutcome(this._levelDef.id, false);
    analytics.trackLevelFail({
      levelId: this._levelDef.id,
      levelName: `第${this._levelDef.id}关-${this._levelDef.chapter}`,
      mode: 'level',
      durationMs: Date.now() - this._roundStartTs,
      reason: failReason,
      extra: {
        schema: 'v2_workshop',
        score: BoardManager.score,
        steps_used: BoardManager.stepsUsed,
        orders_remaining: OrderManager.getTotalRemaining(),
        revives_used: this._revivesUsed,
      },
    });
    this._showFailOverlay(failReason);
  }

  private _showFailOverlay(failReason: string): void {
    const done = OrderManager.getTotalRequired() - OrderManager.getTotalRemaining();
    const total = OrderManager.getTotalRequired();
    this._failOverlay.show({
      score: BoardManager.score,
      passScore: total,
      failReason,
      orderHeadline: OrderManager.getRemainingHeadline(),
      ordersCompletedText: `订单进度：${done} / ${total}`,
      canRevive: this._revivesUsed < 1,
      onRevive: () => {
        void this._handleLevelRevive(failReason);
      },
    });
  }

  private async _handleLevelRevive(failReason: string): Promise<void> {
    if (this._revivesUsed >= 1) return;

    const result = await showRewardedAd(AD_UNITS.rewardRevive, {
      scene: 'level_revive',
      levelId: this._levelDef.id,
      extra: {
        fail_reason: failReason,
        orders_remaining: OrderManager.getTotalRemaining(),
        steps_used: BoardManager.stepsUsed,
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
      schema: 'v2_workshop',
      level_id: this._levelDef.id,
      fail_reason: failReason,
      orders_remaining: OrderManager.getTotalRemaining(),
      steps_used: BoardManager.stepsUsed,
    });

    // B-line 2.0 juicy revive: +6 steps + clear staging (and unlock 5th slot) + clear clutter + rainbow Wild!
    this._effectiveStepLimit += 6;
    this._hud.setStepLimit(this._effectiveStepLimit, BoardManager.stepsUsed);

    if (failReason === 'staging_full' || OrderManager.getOccupiedStagingCount() > 0) {
      OrderManager.clearStagingForRevive(true);
      this._syncHudOrders();
    }

    const { cleared, wildPos } = BoardManager.reviveForLevel();
    await this._boardView.animateReviveClear(cleared, wildPos);

    Platform.showToast(
      failReason === 'staging_full'
        ? '复活成功！暂存栏已清空并解锁第 5 格，步数 +6！'
        : '复活成功！步数 +6 并赠送彩虹珠！',
      'success',
    );
    AudioManager.play('propSuccess');
    this._refreshLandingPreview();
  }

  // ─── Intro & Tutorial ────────────────────────────────────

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
      preview: new PIXI.Point(this._previewPanel.x, this._previewPanel.y),
      source: sourceAnchor,
      target: targetAnchor,
      cellSize: this._boardView.cellSize,
      ballRadius: this._boardView.ballRadius,
      previewBanner: { width: 420, height: 58 },
    }, () => this._completeLevel1Tutorial());
    analytics.trackTutorialStep({
      stepId: 'show_first_move_hint',
      stepIndex: 0,
      status: 'done',
      isForce: true,
      extra: { level_id: this._levelDef.id, schema: 'v2_workshop' },
    });
  }

  private _completeLevel1Tutorial(): void {
    PersistService.writeJSON(LEVEL1_TUTORIAL_KEY, { completed: true, version: 2, completedAt: Date.now() });
    analytics.trackTutorialStep({
      stepId: 'complete_first_move',
      stepIndex: 3,
      status: 'done',
      isForce: true,
      extra: { level_id: this._levelDef.id, schema: 'v2_workshop' },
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
        if (!OrderManager.isAllComplete()) this._onLevelFail('time_out');
      }
    };
    Game.ticker.add(this._tickerCallback);
  }

  // ─── Prop Handlers ───────────────────────────────────────

  private _onPropRequest = (type: PropType) => {
    if (this._finished || this._tutorialActive) return;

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
      orders_remaining: OrderManager.getTotalRemaining(),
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
          orders_remaining: OrderManager.getTotalRemaining(),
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
        this._showTargetingBanner('点选任意彩珠，吸光该色（满4颗直接算交单！）');
        break;
      case PropType.CrossClear:
        this._boardView.setInteractionMode('crossClear');
        this._showTargetingBanner('点选任意格，十字清障破冰碎石并计入订单');
        break;
      case PropType.WildNext:
        this._boardView.setInteractionMode('wildPick');
        this._showTargetingBanner('点选任意珠变为万能彩虹珠，立成 4/5 连！');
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

  private _onPropTargetedDone = () => {
    this._activeTargetingProp = null;
    this._hideTargetingBanner();
    AudioManager.play('propSuccess');
    if (!this._finished) {
      this._refreshLandingPreview();
    }
  };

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
      fontSize: 20,
      fill: 0xFEF08A,
      fontWeight: 'bold',
      fontFamily: 'PingFang SC, Microsoft YaHei, Arial',
    }));
    text.anchor.set(0, 0.5);
    text.x = -w / 2 + 20;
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
      orders_remaining: OrderManager.getTotalRemaining(),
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
      orders_remaining: OrderManager.getTotalRemaining(),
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
      extra: { level_id: this._levelDef.id, schema: 'v2_workshop' },
    });
    this._tutorialOverlay.setStep('move');
  };

  private _onTutorialRejected = () => {
    if (!this._tutorialActive) return;
    this._tutorialOverlay.flashRejected();
  };

  private _bindEvents(): void {
    EventBus.on('level:eliminationSummary', this._onEliminationSummary);
    EventBus.on('ui:moveComplete', this._onMoveComplete);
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
    EventBus.off('level:eliminationSummary', this._onEliminationSummary);
    EventBus.off('ui:moveComplete', this._onMoveComplete);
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
        orders_remaining: OrderManager.getTotalRemaining(),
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
    const state = PersistService.readJSON<{ completed?: boolean; version?: number }>(LEVEL1_TUTORIAL_KEY);
    return !(state?.completed === true && state?.version === 2);
  }

  private _getFailReason(): string {
    if (this._levelDef.type === 'timed' && this._timeRemaining <= 0) return 'time_out';
    if (this._levelDef.type === 'steps' && this._effectiveStepLimit > 0 && BoardManager.stepsUsed >= this._effectiveStepLimit) {
      return 'step_limit';
    }
    if (BoardManager.gameOver) return 'board_full';
    return 'orders_incomplete';
  }
}
