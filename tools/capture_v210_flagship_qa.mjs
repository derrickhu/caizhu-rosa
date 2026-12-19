#!/usr/bin/env node
/**
 * Dual-Resolution WebGL Visual QA Capture Suite for 《彩珠五连》 v2.1.0 Commercial IAA Upgrade.
 * Captures 15 crisp screenshots across 375x667 (16:9) and 390x844 (19.5:9 tall phone).
 */
import path from 'node:path';
import { startServer, runSession, sleep } from './webgl_qa.mjs';

const OUT_DIR = '/Users/rosa/.gemini/antigravity/brain/d431468d-ed2b-4313-be95-3af57d207de9/final_v210_flagship_qa';

async function main() {
  const { server, port } = await startServer();
  try {
    // ── Session A: Standard 16:9 (375×667 DPR=2 -> 750×1334) ──
    await runSession(port, 375, 667, async (cdp) => {
      await sleep(900);

      // Seed realistic exciting player state (streak=3, L5 unlocked, coins=85, 5 toys owned)
      await cdp.eval(`(async () => {
        const api = window.__CAIZHU_QA_API__;
        await api.setThemeAndPiece('toyshop', 'blindbox');
        api.SkinManager.gmSetAllUnlocked(false);
        api.LevelManager._progress.maxUnlocked = 5;
        api.LevelManager._progress.clearStreak = 3;
        api.LevelManager.currentLevelId = 5;
        const tc = api.ToyCollectionManager;
        tc._state = tc._defaultState();
        tc._state.coins = 85;
        tc._state.starterCoinsGranted = true;
        tc._state.ownedToyIds = { shiba_founder: 1, bb_0: 2, bb_1: 1, bb_2: 1, cc_0: 1 };
        tc._state.dupShards = 1;
        tc._state.dailyState.adsWatchedToday = 2;
        tc._state.dailyState.adPullsUsed = 1;
        api.PropManager.addStock('colorBlast', 2);
        api.PropManager.addStock('crossClear', 1);
        api.SceneManager.switchTo('home', { immediate: true });
      })()`);
      await sleep(950);
      await cdp.shot('01_home_16x9.png');

      // 03. Toy Collection Hall — Tab 1: Gallery Showcase
      await cdp.eval(`(() => {
        const api = window.__CAIZHU_QA_API__;
        api.homeScene._openCollectionOverlay();
        api.homeScene._collectionOverlay.setTab('gallery');
      })()`);
      await sleep(750);
      await cdp.shot('03_toy_collection_16x9.png');

      // 03b. Toy Collection Hall — Tab 2: Icon-First Milestones & Daily Watch Chests
      await cdp.eval(`(() => {
        const api = window.__CAIZHU_QA_API__;
        api.homeScene._collectionOverlay.setTab('rewards');
      })()`);
      await sleep(600);
      await cdp.shot('03b_toy_rewards_16x9.png');

      // 04. Capsule Open Reveal Ceremony
      await cdp.eval(`(async () => {
        const api = window.__CAIZHU_QA_API__;
        const ov = api.homeScene._collectionOverlay;
        const res = {
          ok: true,
          toy: { id: 'cc_4', name: '紫月幻晶', series: 'crystal', rarity: 'legend', sourcePack: 'crystal_core', colorIndex: 4 },
          isNew: true,
          shardsGained: 0,
        };
        ov._openReveal(res);
      })()`);
      // Wait for shake + pop reveal animation
      await sleep(1100);
      await cdp.shot('04_capsule_reveal_16x9.png');

      // Close collection & open 05. Daily Challenge Overlay
      await cdp.eval(`(() => {
        const api = window.__CAIZHU_QA_API__;
        if (api.homeScene._collectionOverlay) {
          api.homeScene._collectionOverlay._revealActive = false;
          api.homeScene._collectionOverlay.hide();
        }
        api.DailyChallengeManager._state.streakDays = 3;
        api.DailyChallengeManager._state.streakCycleDay = 3;
        api.DailyChallengeManager._state.bestScoreToday = 148;
        api.homeScene._openDailyOverlay();
      })()`);
      await sleep(600);
      await cdp.shot('05_daily_challenge_16x9.png');

      // 06. Level 5 Gameplay (streak flame badge + champagne-gold Fever Meter at 68%!)
      await cdp.eval(`(() => {
        const api = window.__CAIZHU_QA_API__;
        if (api.homeScene._dailyOverlay) api.homeScene._dailyOverlay.hide();
        api.LevelManager._progress.clearStreak = 3;
        api.LevelManager.currentLevelId = 5;
        api.SceneManager.switchTo('level', { immediate: true });
        if (api.levelScene._introOverlay) api.levelScene._introOverlay.hide();
        api.levelScene._topStage.setLeft('第 5 关', '48');
        api.levelScene._topStage.setTargetProgress(48 / 85);
        api.levelScene._topStage.setFeverGauge(68, false);
      })()`);
      await sleep(950);
      await cdp.shot('06_level_play_16x9.png');

      // 08. 1-Tap Instant Prop Targeting Banner (colorBlast dims non-colored pieces)
      await cdp.eval(`(() => {
        const api = window.__CAIZHU_QA_API__;
        api.levelScene._onPropRequest('colorBlast');
      })()`);
      await sleep(450);
      await cdp.shot('08_prop_targeting_16x9.png');

      // 09. Mid-level Pause Confirmation Modal (cancel targeting first)
      await cdp.eval(`(() => {
        const api = window.__CAIZHU_QA_API__;
        api.levelScene._cancelTargetingProp();
        api.levelScene._pauseOverlay.show({
          hintText: '退出将失去 3 连胜',
          hintColor: 0xC2410C,
          showFlame: true,
          onRestart: () => {},
          onHome: () => {},
        });
        api.levelScene.container.addChild(api.levelScene._pauseOverlay);
      })()`);
      await sleep(500);
      await cdp.shot('09_level_pause_16x9.png');

      // 10. Victory Stage (+coinsEarned & streak booster preview)
      await cdp.eval(`(() => {
        const api = window.__CAIZHU_QA_API__;
        api.levelScene._pauseOverlay.hide();
        api.levelScene._completeOverlay.show({
          levelId: 4,
          chapterName: '初遇盲盒',
          score: 96,
          targetScore: 72,
          clearStreak: 3,
          coinsEarned: 25,
          streakBoosterLabel: '彩虹+火箭+炸弹',
          nextGoalTeaser: '下一关预告：开启首只【免费道具礼箱】',
        });
      })()`);
      await sleep(1100);
      await cdp.shot('10_victory_16x9.png');

      // 11. Fail Revive Stage (streak loss-aversion + bonus wild ball pitch!)
      await cdp.eval(`(() => {
        const api = window.__CAIZHU_QA_API__;
        api.levelScene._completeOverlay.hide();
        api.levelScene._failOverlay.show({
          levelId: 8,
          score: 98,
          targetScore: 115,
          clearStreak: 3,
          canRevive: true,
          onRevive: () => {},
          onGiveUp: () => {},
        });
      })()`);
      await sleep(850);
      await cdp.shot('11_fail_revive_16x9.png');

      // 12. Classic Mode bottom bar (crisp linen/jade Undo + honey Reroll ▶广告)
      await cdp.eval(`(() => {
        const api = window.__CAIZHU_QA_API__;
        api.DailyChallengeManager.activeMode = 'classic';
        api.SceneManager.switchTo('classic', { immediate: true });
      })()`);
      await sleep(800);
      await cdp.shot('12_classic_bar_16x9.png');

      // 13. Rank Scene (starless crowns + champion badges + collection title)
      await cdp.eval(`(() => {
        const api = window.__CAIZHU_QA_API__;
        api.SceneManager.switchTo('rank', { immediate: true });
      })()`);
      await sleep(900);
      await cdp.shot('13_rank_crowns_16x9.png');

      // 14. Skin Scene Themes Tab (new oak showcase preview + dual-track levelOrAd badges)
      await cdp.eval(`(() => {
        const api = window.__CAIZHU_QA_API__;
        api.SkinManager.gmSetAllUnlocked(false);
        api.LevelManager._progress.maxUnlocked = 5;
        api.SceneManager.switchTo('skin', { immediate: true });
        api.skinScene.setTab('background');
      })()`);
      await sleep(900);
      await cdp.shot('14_skin_oak_16x9.png');

      // 15. Settings Overlay (crisp borders + formatted visitor ID)
      await cdp.eval(`(() => {
        const api = window.__CAIZHU_QA_API__;
        api.SceneManager.switchTo('home', { immediate: true });
        api.homeScene._openSettingsOverlay();
      })()`);
      await sleep(650);
      await cdp.shot('15_settings_16x9.png');

      const errs = await cdp.eval('window.__QA_ERRORS__');
      if (errs?.length) {
        console.warn('[WARN] 16:9 runtime errors:', errs);
      }
    }, OUT_DIR);

    // ── Session B: Tall Phone 19.5:9 (390×844 DPR=2 -> 780×1688) ──
    await runSession(port, 390, 844, async (cdp) => {
      await sleep(900);

      // 02. Home Tall Screen
      await cdp.eval(`(async () => {
        const api = window.__CAIZHU_QA_API__;
        await api.setThemeAndPiece('toyshop', 'blindbox');
        api.SkinManager.gmSetAllUnlocked(false);
        api.LevelManager._progress.maxUnlocked = 15;
        api.LevelManager._progress.clearStreak = 3;
        const tc = api.ToyCollectionManager;
        tc._state = tc._defaultState();
        tc._state.coins = 120;
        tc._state.starterCoinsGranted = true;
        tc._state.ownedToyIds = { shiba_founder: 1, bb_0: 1, bb_1: 1, bb_2: 1 };
        api.SceneManager.switchTo('home', { immediate: true });
      })()`);
      await sleep(950);
      await cdp.shot('02_home_tall_195x9.png');

      // 07. Level 15 Tall Screen (Twin Wings terrain + Gold ×2 tiles + Fever Meter + Streak badge!)
      await cdp.eval(`(() => {
        const api = window.__CAIZHU_QA_API__;
        api.LevelManager.currentLevelId = 15;
        api.SceneManager.switchTo('level', { immediate: true });
        if (api.levelScene._introOverlay) api.levelScene._introOverlay.hide();
        api.levelScene._topStage.setLeft('第 15 关', '76');
        api.levelScene._topStage.setTargetProgress(76 / 165);
        api.levelScene._topStage.setFeverGauge(82, false);
      })()`);
      await sleep(950);
      await cdp.shot('07_level_play_tall_195x9.png');

      const errs = await cdp.eval('window.__QA_ERRORS__');
      if (errs?.length) {
        console.warn('[WARN] 19.5:9 runtime errors:', errs);
      }
    }, OUT_DIR);

    console.log('[DONE] Captured all 15 v2.1.0 flagship screenshots ->', OUT_DIR);
  } finally {
    server.close();
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
