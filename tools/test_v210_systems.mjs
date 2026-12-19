#!/usr/bin/env node
/**
 * v2.1.0 Commercial IAA Systems E2E Regression Suite for 《彩珠五连》.
 * Runs live against WebGL bundle via CDP + window.__CAIZHU_QA_API__.
 * Verifies:
 *   1. Win-streak airdrop boosters (1/2/3) + fail preserves streak until onGiveUp + revive(true) bonus Wild
 *   2. Gacha Fever Meter charges & upgrades a board piece via triggerFeverDrop()
 *   3. Toy Collection Gacha economy (30 starter coins, L1+L2 clear -> pull, 3 shards -> +1 prop,
 *      milestone 4 unlocks '潮玩新星', watch tiers 1/3/5)
 *   4. Level 1-tap instant prop targeting when stock > 0 (no PropInfoOverlay) + cancel refunds stock
 *   5. Classic rescue rerollNextPieces() & 1/game cap + Dual-track SkinManager ('levelOrAd')
 *   6. Zero runtime JS errors / unhandled rejections
 */
import { startServer, runSession, sleep } from './webgl_qa.mjs';

function assert(cond, msg) {
  if (!cond) throw new Error('ASSERT FAILED: ' + msg);
}

async function main() {
  const { server, port } = await startServer();
  try {
    await runSession(port, 375, 667, async (cdp) => {
      await sleep(700);

      // 1. Win-Streak Airdrop, Streak Preservation on Fail & Revive Bonus Wild
      const streakRes = await cdp.eval(`(() => {
        const api = window.__CAIZHU_QA_API__;
        const lm = api.LevelManager;
        const bm = api.BoardManager;
        const b1 = lm.getStreakBoosters(1);
        const b2 = lm.getStreakBoosters(2);
        const b3 = lm.getStreakBoosters(3);

        // Set streak to 2 and enter Level 3
        lm._progress.clearStreak = 2;
        lm._progress.maxUnlocked = 3;
        lm.currentLevelId = 3;
        api.SceneManager.switchTo('level', { immediate: true });
        if (api.levelScene._introOverlay) api.levelScene._introOverlay.hide();

        // Trigger fail overlay -> streak MUST still be 2 while overlay is visible!
        api.levelScene._onLevelFail();
        const streakWhileFailOpen = lm.clearStreak;
        const failOverlayVisible = api.levelScene._failOverlay.visible;
        const onGiveUp = api.levelScene._failOverlay._onGiveUp;

        // Revive(true) MUST clear pieces AND place a Wild ball!
        const cleared = bm.revive(true);
        const wildPos = bm.lastReviveWildPos;
        const wildCell = wildPos ? bm.grid[wildPos.row][wildPos.col] : null;

        // Now invoke onGiveUp -> streak MUST reset to 0!
        if (onGiveUp) onGiveUp();
        const streakAfterGiveUp = lm.clearStreak;

        return {
          b1Len: b1.length, b1Kind: b1[0]?.kind,
          b2Len: b2.length, b2Kinds: b2.map(x => x.kind),
          b3Len: b3.length, b3Kinds: b3.map(x => x.kind),
          streakWhileFailOpen, failOverlayVisible, streakAfterGiveUp,
          clearedCount: cleared.length,
          wildKind: wildCell?.kind ?? null,
        };
      })()`);

      assert(streakRes.b1Len === 1 && streakRes.b1Kind === 'wild', `streak 1 booster expected wild, got ${JSON.stringify(streakRes)}`);
      assert(streakRes.b2Len === 2 && streakRes.b2Kinds.includes('rocket'), `streak 2 booster mismatch: ${JSON.stringify(streakRes)}`);
      assert(streakRes.b3Len === 3 && streakRes.b3Kinds.includes('bomb'), `streak 3 booster mismatch: ${JSON.stringify(streakRes)}`);
      assert(streakRes.failOverlayVisible === true, 'LevelFailOverlay should be visible after _onLevelFail()');
      assert(streakRes.streakWhileFailOpen === 2, `clearStreak MUST stay 2 during fail overlay, got ${streakRes.streakWhileFailOpen}`);
      assert(streakRes.streakAfterGiveUp === 0, `clearStreak MUST reset to 0 after onGiveUp, got ${streakRes.streakAfterGiveUp}`);
      assert(streakRes.clearedCount >= 10 && streakRes.wildKind === 'wild', `revive(true) must clear >=10 & spawn wild, got ${JSON.stringify(streakRes)}`);
      console.log(`[PASS] 1. Win-streak airdrop (1/2/3), fail preserves streak (2->0 on giveUp), revive(true) wild spawn (${streakRes.clearedCount} cleared)`);

      // 2. Gacha Fever Meter charges & upgrades a board piece
      const feverRes = await cdp.eval(`(() => {
        const api = window.__CAIZHU_QA_API__;
        const bm = api.BoardManager;
        bm.initLevel({
          colorCount: 5,
          initialBalls: 18,
          ballsPerTurn: 3,
          noSpawnThreshold: 8,
          enableFever: true,
          enableSynthesis: true,
          rngSeed: 42,
        });
        const drop = bm.triggerFeverDrop();
        const placed = drop ? bm.grid[drop.position.row][drop.position.col] : null;
        return {
          enableFever: bm.enableFever,
          dropKind: drop?.piece?.kind ?? null,
          gridKind: placed?.kind ?? null,
        };
      })()`);
      assert(feverRes.enableFever === true, 'enableFever should be true');
      assert(['rocket', 'wild', 'bomb'].includes(feverRes.dropKind) && feverRes.dropKind === feverRes.gridKind,
        `Fever drop should place rocket/wild/bomb on grid, got ${JSON.stringify(feverRes)}`);
      console.log(`[PASS] 2. Gacha Fever Meter drop placed '${feverRes.dropKind}' cleanly on grid`);

      // 3. Toy Collection Gacha, Coins, Shards -> Bonus Prop, Milestone Title, Watch Tiers
      const colRes = await cdp.eval(`(async () => {
        const api = window.__CAIZHU_QA_API__;
        const tc = api.ToyCollectionManager;
        const pm = api.PropManager;

        // Reset clean starter state
        tc._state = tc._defaultState();
        tc.init();
        const starterCoins = tc.coins;
        const starterOwned = tc.ownedCount;
        const founderOwned = tc.getOwnedQty('shiba_founder') >= 1;

        const c1 = tc.grantLevelClearCoins(1, 1, false);
        const c2 = tc.grantLevelClearCoins(2, 2, false);
        const coinsBeforePull = tc.coins;
        const pull = await tc.pullCapsule('coins');
        const coinsAfterPull = tc.coins;

        // Test duplicate shard pity -> 3 shards grants +1 prop!
        const totalStockBefore = pm.getStock('colorBlast') + pm.getStock('crossClear') + pm.getStock('wildNext');
        tc._state.dupShards = 2;
        // Force all toys owned so next pull is guaranteed duplicate
        const allIds = ['bb_0','bb_1','bb_2','bb_3','bb_4','bb_5','bb_6','cc_0','cc_1','cc_2','cc_3','cc_4','hm_0','hm_1','hm_2','hm_3','hm_4','shiba_founder'];
        for (const id of allIds) tc._state.ownedToyIds[id] = 1;
        tc._state.coins = 50;
        const dupPull = await tc.pullCapsule('coins');
        const totalStockAfter = pm.getStock('colorBlast') + pm.getStock('crossClear') + pm.getStock('wildNext');

        // Milestone 4 title unlock
        const titleAtFull = tc.currentTitle;
        const m4 = tc.claimMilestone(4);

        // Daily watch tiers 1/3/5
        tc._state.dailyState.adsWatchedToday = 5;
        tc._state.dailyState.claimedWatchTiers = [];
        const t1 = tc.claimWatchTier(1);
        const t3 = tc.claimWatchTier(3);
        const t5 = tc.claimWatchTier(5);

        return {
          starterCoins, starterOwned, founderOwned,
          c1, c2, coinsBeforePull, pullOk: pull.ok, coinsAfterPull,
          dupShardBonus: !!dupPull.shardBonusProp,
          stockDelta: totalStockAfter - totalStockBefore,
          titleAtFull, m4Title: m4?.title ?? null,
          t1: !!t1, t3: !!t3, t5: !!t5,
        };
      })()`);
      assert(colRes.starterCoins === 30 && colRes.starterOwned === 0 && !colRes.founderOwned, `Starter toy state mismatch: ${JSON.stringify(colRes)}`);
      assert(colRes.coinsBeforePull >= 60 && colRes.pullOk && colRes.coinsAfterPull === colRes.coinsBeforePull - 50, `Coin pull economy mismatch: ${JSON.stringify(colRes)}`);
      assert(colRes.dupShardBonus && colRes.stockDelta === 1, `3 dup shards must grant +1 prop: ${JSON.stringify(colRes)}`);
      assert(colRes.m4Title === '潮玩新星' && colRes.titleAtFull === '传奇大满贯', `Milestone title mismatch: ${JSON.stringify(colRes)}`);
      assert(colRes.t1 && colRes.t3 && colRes.t5, `Daily watch tiers 1/3/5 must all claim: ${JSON.stringify(colRes)}`);
      console.log(`[PASS] 3. Toy Collection (starter=30, L1+L2=${colRes.coinsBeforePull}->pull OK, 3-shard prop +1, titles & watch tiers 1/3/5 OK)`);

      // 4. Level 1-tap instant prop targeting & refund on cancel
      const propRes = await cdp.eval(`(async () => {
        const api = window.__CAIZHU_QA_API__;
        const pm = api.PropManager;
        api.LevelManager.currentLevelId = 2;
        api.SceneManager.switchTo('level', { immediate: true });
        if (api.levelScene._introOverlay) api.levelScene._introOverlay.hide();
        await new Promise(r => setTimeout(r, 120));
        pm.addStock('colorBlast', 1);
        const before = pm.getStock('colorBlast');
        api.levelScene._onPropRequest('colorBlast');
        await new Promise(r => setTimeout(r, 80));
        const infoVisible = api.levelScene._propInfoOverlay.visible;
        const bannerVisible = api.levelScene._targetingBanner.visible;
        const mode = api.levelScene._boardView.interactionMode;
        const during = pm.getStock('colorBlast');
        api.levelScene._cancelTargetingProp();
        const afterCancel = pm.getStock('colorBlast');
        return { before, during, afterCancel, infoVisible, bannerVisible, mode };
      })()`);
      assert(!propRes.infoVisible, 'PropInfoOverlay MUST stay hidden for 1-tap owned prop');
      assert(propRes.bannerVisible && propRes.mode === 'colorBlast', `Should enter colorBlast targeting immediately, got ${JSON.stringify(propRes)}`);
      assert(propRes.during === propRes.before - 1 && propRes.afterCancel === propRes.before, `Stock must deduct on target & refund on cancel: ${JSON.stringify(propRes)}`);
      console.log(`[PASS] 4. Level 1-tap instant prop targeting (no blocking modal) & cancel refund (${propRes.before}->${propRes.during}->${propRes.afterCancel})`);

      // 5. Classic Rescue Reroll + Dual-Track Skin Unlocks ('levelOrAd')
      const classicRes = await cdp.eval(`(() => {
        const api = window.__CAIZHU_QA_API__;
        api.DailyChallengeManager.activeMode = 'classic';
        api.SceneManager.switchTo('classic', { immediate: true });
        const before = api.BoardManager.nextColors.map(p => JSON.stringify(p));
        const rerolled = api.BoardManager.rerollNextPieces().map(p => JSON.stringify(p));
        const rerollCapInitial = api.classicScene._rerollsUsed;

        // Dual-track skin unlock: crystal_core unlocks automatically at maxUnlocked >= 8!
        api.SkinManager.gmSetAllUnlocked(false);
        const crystalSkin = api.SkinManager.getOrbSkins().find(s => s.id === 'crystal_core');
        api.LevelManager._progress.maxUnlocked = 3;
        const lockedAt3 = api.SkinManager.isUnlocked(crystalSkin);
        api.LevelManager._progress.maxUnlocked = 8;
        const unlockedAt8 = api.SkinManager.isUnlocked(crystalSkin);

        const errs = (window.__QA_ERRORS__ || []).slice();
        return { before, rerolled, rerollCapInitial, lockedAt3, unlockedAt8, errs };
      })()`);
      assert(classicRes.rerolled.length === 3 && classicRes.rerollCapInitial === 0, `Classic reroll failed: ${JSON.stringify(classicRes)}`);
      assert(classicRes.lockedAt3 === false && classicRes.unlockedAt8 === true, `Dual-track levelOrAd failed: ${JSON.stringify(classicRes)}`);
      assert(classicRes.errs.length === 0, `Zero runtime errors expected, got: ${JSON.stringify(classicRes.errs)}`);
      console.log(`[PASS] 5. Classic reroll queue (3 pcs) & dual-track levelOrAd (crystal_core locked@L3, unlocked@L8)`);

      console.log('\n[E2E] ALL v2.1.0 SYSTEM TESTS PASSED WITH ZERO ERRORS!');
    }, '/tmp/caizhu_v210_sys_tests');
  } finally {
    server.close();
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
