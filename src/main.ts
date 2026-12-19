import '@/core/pixiWechatPatch';
import { Game } from '@/core/Game';
import { SceneManager } from '@/core/SceneManager';
import { LoadingScene } from '@/scenes/LoadingScene';
import { HomeScene } from '@/scenes/HomeScene';
import { ClassicScene } from '@/scenes/ClassicScene';
import { LevelScene } from '@/scenes/LevelScene';
import { RankScene } from '@/scenes/RankScene';
import { SkinScene } from '@/scenes/SkinScene';
import { LevelManager } from '@/managers/LevelManager';
import { RankManager } from '@/managers/RankManager';
import { SkinManager } from '@/managers/SkinManager';
import { PropManager } from '@/managers/PropManager';
import { DailyChallengeManager } from '@/managers/DailyChallengeManager';
import { ToyCollectionManager } from '@/managers/ToyCollectionManager';
import { CloudSyncManager } from '@/managers/CloudSyncManager';
import { LeaderboardManager } from '@/managers/LeaderboardManager';
import { UserProfileManager } from '@/managers/UserProfileManager';
import { BackendService } from '@/core/BackendService';
import { Platform } from '@/core/PlatformService';
import { configureWechatShare } from '@/core/ShareService';
import { AudioManager } from '@/core/AudioManager';
import { analytics, initAnalytics, setAnalyticsUserId } from '@/analytics';
import { loadPropIcons } from '@/utils/iconLoader';
import { loadOrbTextures } from '@/utils/orbLoader';
import { loadGameFonts } from '@/utils/fontLoader';
import { preloadImageAssets } from '@/utils/assetPreloader';
import { loadImageTexture } from '@/utils/imageTexture';
import { GAME_DISPLAY_NAME } from '@/config/GameConfig';
import { AUDIO_ASSETS, AUDIO_VOLUME } from '@/config/AudioConfig';

declare const wx: any;
declare const tt: any;
declare const GameGlobal: any;

if (typeof GameGlobal !== 'undefined') {
  GameGlobal.onError = (msg: string) => {
    console.error('[GlobalError]', msg);
    analytics.trackAppError(new Error(msg), { source: 'global_error' });
  };
  GameGlobal.onUnhandledRejection = (ev: any) => {
    const reason = ev?.reason || ev;
    console.error('[UnhandledRejection]', reason);
    analytics.trackAppError(reason, { source: 'unhandled_rejection' });
  };
}

function loadWechatSubpackage(name: string): Promise<void> {
  const platform: any =
    typeof tt !== 'undefined' ? tt :
    typeof wx !== 'undefined' ? wx : null;

  if (!platform?.loadSubpackage) return Promise.resolve();

  return new Promise((resolve, reject) => {
    platform.loadSubpackage({
      name,
      success: () => resolve(),
      fail: (err: any) => reject(err),
    });
  });
}

async function main(): Promise<void> {
  try {
    const canvas = (typeof GameGlobal !== 'undefined' && GameGlobal.canvas)
      || (typeof window !== 'undefined' && (window as any).canvas)
      || null;

    if (!canvas) {
      throw new Error('[main] 无法获取 canvas');
    }

    Game.init(canvas);

    // Start scene update loop BEFORE entering LoadingScene so Frame 1 (0%) animates at 60 FPS!
    Game.ticker.add(() => {
      const dt = Game.ticker.deltaMS / 1000;
      SceneManager.current?.update?.(dt);
    });

    const loadingScene = new LoadingScene();
    SceneManager.register(loadingScene);
    // Preload lightweight main-package splash layers in parallel so 0% is instantly rich & animated!
    await Promise.all([
      loadImageTexture('images/loading_screen.jpg'),
      loadImageTexture('images/logo_cz5.png'),
      loadImageTexture('images/home_shiba_hero_3d.png'),
      loadImageTexture('images/contact_shadow_soft.png'),
      loadImageTexture('images/bubble_iridescent_3d.png'),
    ]);
    SceneManager.switchTo('loading');

    await loadWechatSubpackage('assets');
    await loadGameFonts();
    loadingScene.addGameTitle();
    await Promise.all([
      loadWechatSubpackage('level'),
      loadWechatSubpackage('rank'),
      loadWechatSubpackage('skins'),
    ]);
    await loadWechatSubpackage('audio');

    configureWechatShare();
    initAnalytics();

    AudioManager.register('eliminate', AUDIO_ASSETS.eliminate, AUDIO_VOLUME.eliminate);
    AudioManager.register('eliminateBig', AUDIO_ASSETS.eliminateBig, AUDIO_VOLUME.eliminateBig);
    AudioManager.register('moveLand', AUDIO_ASSETS.moveLand, AUDIO_VOLUME.moveLand);
    AudioManager.register('nextBalls', AUDIO_ASSETS.nextBalls, AUDIO_VOLUME.nextBalls);
    AudioManager.register('button', AUDIO_ASSETS.button, AUDIO_VOLUME.button);
    AudioManager.register('propSuccess', AUDIO_ASSETS.propSuccess, AUDIO_VOLUME.propSuccess);
    AudioManager.register('victory', AUDIO_ASSETS.victory, AUDIO_VOLUME.victory);
    AudioManager.register('select', AUDIO_ASSETS.button, AUDIO_VOLUME.button);
    AudioManager.register('pvcPop', AUDIO_ASSETS.pvcPop, AUDIO_VOLUME.pvcPop);
    AudioManager.register('glassClink', AUDIO_ASSETS.glassClink, AUDIO_VOLUME.glassClink);
    AudioManager.register('woodTap', AUDIO_ASSETS.woodTap, AUDIO_VOLUME.woodTap);
    AudioManager.register('gachaRoll', AUDIO_ASSETS.gachaRoll, AUDIO_VOLUME.gachaRoll);
    AudioManager.register('mascotCheer', AUDIO_ASSETS.mascotCheer, AUDIO_VOLUME.mascotCheer);

    CloudSyncManager.prewarm();
    const cloudStartup = await CloudSyncManager.awaitStartupSync();
    if (CloudSyncManager.userId) {
      setAnalyticsUserId(CloudSyncManager.userId);
    }
    analytics.trackSessionStart({
      entry: 'main',
      with_user_id: !!CloudSyncManager.userId,
      cloud_status: cloudStartup.status,
      cloud_reason: cloudStartup.reason,
    });

    // Init managers after startup sync has had a chance to import cloud data.
    LevelManager.init();
    RankManager.init();
    SkinManager.init();
    PropManager.init();
    PropManager.grantStarterPack();
    DailyChallengeManager.init();
    ToyCollectionManager.init();
    UserProfileManager.init(BackendService.userId);
    LeaderboardManager.init();

    // Preload fonts + art + icons + 3D pieces BEFORE constructing any gameplay/home text scenes!
    await Promise.all([
      loadGameFonts(),
      preloadImageAssets((loaded, total) => loadingScene.setProgress(loaded, total)),
      loadPropIcons(),
      loadOrbTextures(),
    ]);

    // Register scenes
    const homeScene = new HomeScene();
    const classicScene = new ClassicScene();
    const levelScene = new LevelScene();
    const rankScene = new RankScene();
    const skinScene = new SkinScene();
    SceneManager.register(homeScene);
    SceneManager.register(classicScene);
    SceneManager.register(levelScene);
    SceneManager.register(rankScene);
    SceneManager.register(skinScene);

    // Enter home scene
    SceneManager.switchTo('home');

    // Optional local browser visual QA bridge (never active on WeChat MiniGame)
    if (typeof window !== 'undefined' && (window as any).__CAIZHU_QA__) {
      const { BoardManager } = await import('@/managers/BoardManager');
      (window as any).__CAIZHU_QA_API__ = {
        Game,
        SceneManager,
        SkinManager,
        LevelManager,
        PropManager,
        BoardManager,
        DailyChallengeManager,
        ToyCollectionManager,
        loadingScene,
        homeScene,
        classicScene,
        levelScene,
        rankScene,
        skinScene,
        refreshOrbTextures: async () => {
          const { refreshOrbTextures } = await import('@/utils/orbLoader');
          await refreshOrbTextures();
        },
        setThemeAndPiece: async (themeId: string, pieceId: string) => {
          SkinManager.gmSetAllUnlocked(true);
          SkinManager.selectSkin(themeId);
          SkinManager.selectSkin(pieceId);
          const { refreshOrbTextures } = await import('@/utils/orbLoader');
          await refreshOrbTextures();
        },
      };
    }

    // 首次触摸解锁音频：必须监听 PIXI view —— 它就是 pixi-adapter 内部的 canvas，
    // 自带 addEventListener / pointerdown 路由（registerTouchEvents 注入）。
    // Game.screenCanvas（xiao_chu 双 canvas 模式下是被 game.js 锁定 2D ctx 的主屏 canvas）
    // 没有 addEventListener polyfill，绝对不能拿来挂事件。
    const screenCanvas = (Game.app?.view as any) as (HTMLCanvasElement | undefined);
    if (screenCanvas && typeof screenCanvas.addEventListener === 'function') {
      let firstTouch = true;
      screenCanvas.addEventListener('pointerdown', () => {
        if (firstTouch) {
          firstTouch = false;
          AudioManager.resumeOnInteraction();
        }
      }, { capture: true });
    }

    // Save on hide
    let lastHideAt = 0;
    Platform.onHide(() => {
      lastHideAt = Date.now();
      analytics.trackSessionEnd('app-hide');
      void CloudSyncManager.flushNow('hide');
    });
    Platform.onShow((res) => {
      CloudSyncManager.prewarm();
      analytics.trackAppShow({
        from_background: lastHideAt > 0,
        background_ms: lastHideAt > 0 ? Date.now() - lastHideAt : 0,
      }, res);
    });
  } catch (e) {
    console.error('[main] 启动失败:', e);
  }
}

main();
