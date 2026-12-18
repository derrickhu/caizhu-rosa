#!/usr/bin/env node
/**
 * Dual-Resolution Live WebGL Visual QA for v1.3.0 Layered Living Home & Loading:
 *  - Session A: 375x667 (16:9 standard portrait)
 *  - Session B: 390x844 (19.5:9 tall iPhone — exact match to real-device WeChat screenshots!)
 * Verifies ZERO vertical stretching, instant 0% rich animated Loading, 4-layer living Home
 * (7 live toys inside blown-glass Gacha + snow-white 3D ceramic dock), interactive tap FX,
 * and preserved alignment on Level & Rank!
 */
import { runSession, startServer, sleep } from './webgl_qa.mjs';

async function main() {
  const { server, port } = await startServer();
  try {
    // Session A: 16:9 standard portrait (375x667 -> 750x1334 logic)
    await runSession(port, 375, 667, async (cdp) => {
      await cdp.eval(`(async()=>{ const api=window.__CAIZHU_QA_API__; await api.setThemeAndPiece('toyshop','blindbox'); api.SceneManager.switchTo('loading'); api.loadingScene.setProgress(52, 100); })()`);
      await sleep(550);
      await cdp.shot('01_loading_16x9.png');

      await cdp.eval(`(()=>{ window.__CAIZHU_QA_API__.SceneManager.switchTo('home'); })()`);
      await sleep(700);
      await cdp.shot('03_home_16x9.png');
    });

    // Session B: 19.5:9 tall iPhone (390x844 -> 750x1623 logic, exact match to user's real iPhone screenshots!)
    await runSession(port, 390, 844, async (cdp) => {
      // Simulate real iPhone WeChat capsule safeTop (approx 104 logic px)
      await cdp.eval(`(async()=>{ const api=window.__CAIZHU_QA_API__; api.Game.safeTop = 104; await api.setThemeAndPiece('toyshop','blindbox'); api.SceneManager.switchTo('loading'); api.loadingScene.setProgress(0, 1); })()`);
      await sleep(500);
      await cdp.shot('02a_loading_0pct_tall.png');

      await cdp.eval(`(()=>{ window.__CAIZHU_QA_API__.loadingScene.setProgress(68, 100); })()`);
      await sleep(450);
      await cdp.shot('02b_loading_68pct_tall.png');

      await cdp.eval(`(()=>{ window.__CAIZHU_QA_API__.SceneManager.switchTo('home'); })()`);
      await sleep(750);
      await cdp.shot('04_home_tall_iphone.png');

      // Trigger interactive Gacha tumble & sparkles!
      await cdp.eval(`(()=>{
        const hs = window.__CAIZHU_QA_API__.homeScene;
        hs._gachaWrap?.emit('pointertap');
      })()`);
      await sleep(220);
      await cdp.shot('05_home_tall_interactive.png');

      // Verify Level gameplay & Rank preserve exact alignment on tall 19.5:9 iPhone!
      await cdp.eval(`(()=>{ const api=window.__CAIZHU_QA_API__; api.LevelManager.currentLevelId=2; api.SceneManager.switchTo('level'); if(api.levelScene._introOverlay) api.levelScene._introOverlay.hide(); })()`);
      await sleep(650);
      await cdp.shot('06_level_tall_iphone.png');

      await cdp.eval(`(()=>{ window.__CAIZHU_QA_API__.SceneManager.switchTo('rank'); })()`);
      for (let i = 0; i < 40; i++) {
        if (await cdp.eval(`Boolean(!window.__CAIZHU_QA_API__.rankScene._loading && window.__CAIZHU_QA_API__.rankScene._levelData)`)) break;
        await sleep(150);
      }
      await sleep(550);
      await cdp.shot('07_rank_tall_iphone.png');
    });
  } finally {
    server.close();
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
