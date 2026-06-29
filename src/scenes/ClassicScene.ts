import * as PIXI from 'pixi.js';
import { Game } from '@/core/Game';
import { SceneManager, type Scene } from '@/core/SceneManager';
import { EventBus } from '@/core/EventBus';
import { Platform } from '@/core/PlatformService';
import { BoardManager } from '@/managers/BoardManager';
import { PropManager } from '@/managers/PropManager';
import { BoardView } from '@/gameobjects/BoardView';
import { ScorePanel } from '@/ui/ScorePanel';
import { PreviewPanel } from '@/ui/PreviewPanel';
import { GameOverOverlay } from '@/ui/GameOverOverlay';
import { ClassicExitOverlay } from '@/ui/ClassicExitOverlay';
import { BEST_SCORE_KEY } from '@/config/CloudConfig';
import { computeBoardLayout, PLAYFIELD_VERTICAL_OFFSET } from '@/config/GameConfig';
import { PersistService } from '@/core/PersistService';
import { RankManager } from '@/managers/RankManager';
import { LeaderboardManager } from '@/managers/LeaderboardManager';
import { ClassicSaveManager } from '@/managers/ClassicSaveManager';
import { SkinManager } from '@/managers/SkinManager';
import { createBgSprite } from '@/utils/bgHelper';
import { BallSprite } from '@/gameobjects/BallSprite';
import { addImageSprite } from '@/utils/imageTexture';
import { AudioManager } from '@/core/AudioManager';
import { AUDIO_ASSETS, AUDIO_VOLUME } from '@/config/AudioConfig';
import { analytics } from '@/analytics';

const CLASSIC_NATIVE_TEMPLATE_AD_UNIT_ID = 'adunit-d00b51d63418091a';

export class ClassicScene implements Scene {
  readonly name = 'classic';
  readonly container = new PIXI.Container();

  private _boardView!: BoardView;
  private _scorePanel!: ScorePanel;
  private _previewPanel!: PreviewPanel;
  private _gameOverOverlay!: GameOverOverlay;
  private _exitOverlay!: ClassicExitOverlay;
  private _backBtn!: PIXI.Container;
  private _nativeTemplateAd: any = null;
  private _nativeTemplateAdShown = false;
  private _roundStartTs = 0;
  // 本局开局前的历史最高分快照，用于 classic_end 判定 is_new_best（是否刷新了个人最高分）。
  // 关卡设计基线靠这个字段聚合「玩家创新高时的回合数 steps_used」。
  private _roundStartBestScore = 0;

  onEnter(): void {
    this.container.removeChildren();
    AudioManager.playBGM(AUDIO_ASSETS.bgmClassic, AUDIO_VOLUME.bgmClassic);
    BallSprite.useTextures = true;

    PropManager.resetSession();

    const bg = createBgSprite(SkinManager.getGameplayBackground('classic'), Game.logicWidth, Game.logicHeight, 0x2F6CEB);
    this.container.addChild(bg);

    const metrics = computeBoardLayout(Game.logicWidth, Game.logicHeight, Game.safeTop, {
      sidePadding: 42,
      maxCellSize: 90,
      bottomPadding: 130,
    });

    const backY = Math.max(Game.safeTop + 28, 34);
    const hudX = 82;
    const hudY = Math.max(metrics.topBarY + 38, Game.safeTop + 106);
    const hudW = Game.logicWidth - hudX * 2;
    const hudH = 154;
    this._createHudPanel(hudX, hudY, hudW, hudH);

    // Back button
    this._backBtn = this._createBackButton();
    this._backBtn.x = 42;
    this._backBtn.y = backY;
    this.container.addChild(this._backBtn);

    // Score panel
    this._scorePanel = new ScorePanel();
    this._scorePanel.x = hudX + hudW * 0.34;
    this._scorePanel.y = hudY + 26;
    this.container.addChild(this._scorePanel);

    // Preview panel
    this._previewPanel = new PreviewPanel();
    this._previewPanel.x = hudX + hudW * 0.79;
    this._previewPanel.y = hudY + 26;
    this.container.addChild(this._previewPanel);

    // Board view — classic stone theme（无道具栏）
    this._boardView = new BoardView('classic');
    this._boardView.layout(Game.logicWidth, Game.logicHeight, Game.safeTop);
    this._boardView.y += 84;
    this.container.addChild(this._boardView);

    // Game over overlay
    this._gameOverOverlay = new GameOverOverlay();
    this.container.addChild(this._gameOverOverlay);

    this._exitOverlay = new ClassicExitOverlay();
    this.container.addChild(this._exitOverlay);

    // Init or resume saved game
    const resumed = ClassicSaveManager.tryResume();
    if (!resumed) {
      BoardManager.init();
    }
    this._roundStartTs = Date.now();
    this._roundStartBestScore = BoardManager.bestScore;
    analytics.track('classic_start', {
      mode: 'classic',
      source: resumed ? 'scene_resume' : 'scene_enter',
      baseline_best: this._roundStartBestScore,
    });
    this._boardView.syncWithBoard();
    this._scorePanel.setScore(BoardManager.score);
    this._scorePanel.setBestScore(BoardManager.bestScore);

    this._loadBestScore();
    // 持久化的 best_score 可能比 BoardManager.init 后的 0 更高，
    // 加载完毕后再覆盖一次 baseline，保证 is_new_best 判定基准是真正的历史最高
    this._roundStartBestScore = BoardManager.bestScore;
    this._bindEvents();
    this._showNativeTemplateAd();
  }

  onExit(): void {
    this._unbindEvents();
    this._persistProgressOnLeave();
    this._saveBestScore();
    this._destroyNativeTemplateAd();
  }

  private _onScoreChanged = (total: number, _delta: number) => {
    this._scorePanel.setScore(total);
    if (total > BoardManager.bestScore) {
      this._scorePanel.setBestScore(total);
    }
  };

  private _onGameOver = (score: number) => {
    ClassicSaveManager.clear();
    this._saveBestScore();
    RankManager.addClassicScore(score);
    void LeaderboardManager.submitClassicScore(BoardManager.bestScore);
    const isNewBest = score > this._roundStartBestScore;
    analytics.track('classic_end', {
      mode: 'classic',
      score,
      best_score: BoardManager.bestScore,
      duration_ms: Date.now() - this._roundStartTs,
      // 本局回合数（每次合法 moveBall +1）。is_new_best=true 时这就是「玩家
      // 个人最高分对应的步数」，是关卡设计调难度的核心依据。
      steps_used: BoardManager.stepsUsed,
      is_new_best: isNewBest,
      baseline_best: this._roundStartBestScore,
      reason: 'board_full',
    });
    this._gameOverOverlay.show(score, BoardManager.bestScore);
  };

  private _onRestart = () => {
    // 上一局没自然结束就重开 —— 仍按已完成的部分上报，便于分析"中途放弃"画像
    const prevScore = BoardManager.score;
    const prevSteps = BoardManager.stepsUsed;
    const prevIsNewBest = prevScore > this._roundStartBestScore;
    if (prevSteps > 0) {
      analytics.track('classic_end', {
        mode: 'classic',
        score: prevScore,
        best_score: BoardManager.bestScore,
        duration_ms: Date.now() - this._roundStartTs,
        steps_used: prevSteps,
        is_new_best: prevIsNewBest,
        baseline_best: this._roundStartBestScore,
        reason: 'restart',
      });
    }

    ClassicSaveManager.clear();
    PropManager.resetSession();
    BoardManager.reset();
    this._roundStartTs = Date.now();
    this._roundStartBestScore = BoardManager.bestScore;
    analytics.track('classic_start', {
      mode: 'classic',
      source: 'restart',
      baseline_best: this._roundStartBestScore,
    });
    this._boardView.syncWithBoard();
    this._scorePanel.setScore(0);
    this._scorePanel.setBestScore(BoardManager.bestScore);
  };

  private _bindEvents(): void {
    EventBus.on('ui:scoreChanged', this._onScoreChanged);
    EventBus.on('ui:gameOver', this._onGameOver);
    EventBus.on('game:restart', this._onRestart);
  }

  private _unbindEvents(): void {
    EventBus.off('ui:scoreChanged', this._onScoreChanged);
    EventBus.off('ui:gameOver', this._onGameOver);
    EventBus.off('game:restart', this._onRestart);
  }

  private _createBackButton(): PIXI.Container {
    const btn = new PIXI.Container();
    btn.eventMode = 'static';
    btn.cursor = 'pointer';

    addImageSprite(btn, 'subpkg_assets/images/classic_back_button.png', (sprite) => {
      sprite.width = 88;
      sprite.height = 88;
    });
    btn.hitArea = new PIXI.Circle(44, 44, 44);

    btn.on('pointerdown', () => {
      AudioManager.play('button');
      this._exitOverlay.show({
        onRestart: () => this._onRestart(),
        onHome: () => this._goHome(),
      });
    });

    return btn;
  }

  private _createHudPanel(x: number, y: number, w: number, h: number): void {
    const holder = new PIXI.Container();
    holder.x = x;
    holder.y = y;
    this.container.addChild(holder);
    addImageSprite(holder, 'subpkg_assets/images/classic_score_hud.png', (sprite) => {
      sprite.width = w;
      sprite.height = h;
    });
  }

  private _goHome(): void {
    this._saveBestScore();
    analytics.track('classic_quit', {
      mode: 'classic',
      score: BoardManager.score,
      best_score: BoardManager.bestScore,
      duration_ms: Date.now() - this._roundStartTs,
      steps_used: BoardManager.stepsUsed,
      is_new_best: BoardManager.score > this._roundStartBestScore,
      baseline_best: this._roundStartBestScore,
    });
    SceneManager.switchTo('home');
  }

  /** Save in-progress classic game when leaving before game over. */
  private _persistProgressOnLeave(): void {
    if (!BoardManager.gameOver) {
      ClassicSaveManager.saveInProgress();
    }
  }

  private _loadBestScore(): void {
    const raw = PersistService.readRaw(BEST_SCORE_KEY);
    if (raw) {
      const best = parseInt(raw, 10);
      if (!isNaN(best)) {
        BoardManager.setBestScore(best);
        this._scorePanel.setBestScore(best);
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
    });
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
