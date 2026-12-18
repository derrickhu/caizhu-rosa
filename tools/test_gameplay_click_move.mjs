#!/usr/bin/env node
/**
 * Real-Pointer Click-to-Move E2E Regression Test for 《彩珠五连》.
 * Dispatches real CDP mouse/touch events onto the live WebGL canvas (375x667 DPR=2 -> 750x1334)
 * to verify selecting a ball AND tapping an EMPTY tile moves the ball across:
 *   1. Toyshop 3D Perspective Level Mode (Level 2)
 *   2. Toyshop 3D Perspective Level 1 First-Time Tutorial (select -> move -> 5-in-a-row clear!)
 *   3. Toyshop 3D Perspective Classic Mode
 *   4. Oak Tabletop Ortho Classic Mode
 */
import { startServer, runSession, sleep } from './webgl_qa.mjs';

function assert(cond, msg) {
  if (!cond) throw new Error('ASSERT FAILED: ' + msg);
}

async function testBoardMove(cdp, label, sceneKey) {
  // Find a movable normal ball AND a reachable empty tile (adjacent or open corner)
  const info = await cdp.eval(`(() => {
    const api = window.__CAIZHU_QA_API__;
    const sc = api[ ${JSON.stringify(sceneKey)} ];
    const bv = sc._boardView;
    const grid = api.BoardManager.grid;
    let src = null, dst = null;
    for (let r = 0; r < 9 && !src; r++) {
      for (let c = 0; c < 9 && !src; c++) {
        if (grid[r][c] && grid[r][c].kind === 'normal') {
          // Look for an empty neighbor 1-2 cells away
          const dirs = [[0,1],[0,-1],[1,0],[-1,0]];
          for (const [dr, dc] of dirs) {
            const nr = r + dr, nc = c + dc;
            if (nr >= 0 && nr < 9 && nc >= 0 && nc < 9 && grid[nr][nc] === null) {
              src = { row: r, col: c };
              dst = { row: nr, col: nc };
              break;
            }
          }
        }
      }
    }
    if (!src || !dst) return null;
    const sp = bv.getCellCenterGlobal(src.row, src.col);
    const dp = bv.getCellCenterGlobal(dst.row, dst.col);
    const dpr = api.Game.dpr || 2;
    return {
      src, dst,
      srcCss: { x: sp.x / dpr, y: sp.y / dpr },
      dstCss: { x: dp.x / dpr, y: dp.y / dpr },
      isPerspective: bv.isPerspective,
      stepsBefore: api.BoardManager.stepsUsed,
    };
  })()`);

  assert(info, `${label}: could not find movable ball + adjacent empty cell`);
  // 1. Tap the ball -> must select it!
  await cdp.tapCss(info.srcCss.x, info.srcCss.y);
  await sleep(150);
  const selected = await cdp.eval(`(() => {
    const sc = window.__CAIZHU_QA_API__[${JSON.stringify(sceneKey)}];
    return sc._boardView._selectedPos;
  })()`);
  assert(selected && selected.row === info.src.row && selected.col === info.src.col,
    `${label}: expected ball (${info.src.row},${info.src.col}) selected, got ${JSON.stringify(selected)}`);

  // 2. Tap the EMPTY destination tile -> must MOVE the ball!
  await cdp.tapCss(info.dstCss.x, info.dstCss.y);
  await sleep(450);
  const after = await cdp.eval(`(() => {
    const api = window.__CAIZHU_QA_API__;
    const sc = api[${JSON.stringify(sceneKey)}];
    return {
      srcVal: api.BoardManager.grid[${info.src.row}][${info.src.col}],
      dstVal: api.BoardManager.grid[${info.dst.row}][${info.dst.col}],
      stepsAfter: api.BoardManager.stepsUsed,
      selectedAfter: sc._boardView._selectedPos,
    };
  })()`);

  assert(after.stepsAfter === info.stepsBefore + 1,
    `${label}: expected stepsUsed to increment ${info.stepsBefore} -> ${info.stepsBefore + 1}, got ${after.stepsAfter}`);
  assert(after.dstVal !== null, `${label}: destination cell (${info.dst.row},${info.dst.col}) is still empty!`);
  console.log(`[PASS] ${label} (perspective=${info.isPerspective}): moved (${info.src.row},${info.src.col}) -> (${info.dst.row},${info.dst.col}), steps ${info.stepsBefore}->${after.stepsAfter}`);
}

async function main() {
  const { server, port } = await startServer();
  try {
    await runSession(port, 375, 667, async cdp => {
      // Test 1: Toyshop 3D Perspective Level 2
      await cdp.eval(`(async () => {
        const api = window.__CAIZHU_QA_API__;
        await api.setThemeAndPiece('toyshop', 'blindbox');
        api.LevelManager.currentLevelId = 2;
        api.SceneManager.switchTo('level');
        if (api.levelScene._introOverlay) api.levelScene._introOverlay.hide();
      })()`);
      await sleep(600);
      await testBoardMove(cdp, 'Toyshop 3D Level 2', 'levelScene');

      // Test 2: Toyshop 3D Perspective Classic Mode
      await cdp.eval(`(async () => {
        const api = window.__CAIZHU_QA_API__;
        await api.setThemeAndPiece('toyshop', 'blindbox');
        api.DailyChallengeManager.activeMode = 'classic';
        api.SceneManager.switchTo('classic');
      })()`);
      await sleep(600);
      await testBoardMove(cdp, 'Toyshop 3D Classic', 'classicScene');

      // Test 3: Oak Tabletop Ortho Classic Mode
      await cdp.eval(`(async () => {
        const api = window.__CAIZHU_QA_API__;
        await api.setThemeAndPiece('oak_tabletop', 'crystal_core');
        api.SceneManager.switchTo('classic');
      })()`);
      await sleep(600);
      await testBoardMove(cdp, 'Oak Ortho Classic', 'classicScene');

      // Test 4: Toyshop 3D Level 1 First-Time Tutorial (select -> move -> 5-in-a-row eliminate!)
      await cdp.eval(`(async () => {
        localStorage.removeItem('caizhu_level1_tutorial_v1');
        const api = window.__CAIZHU_QA_API__;
        await api.setThemeAndPiece('toyshop', 'blindbox');
        api.LevelManager.currentLevelId = 1;
        api.SceneManager.switchTo('level');
      })()`);
      await sleep(500);
      // Check the initial step before any interaction.
      const tutPts = await cdp.eval(`(() => {
        const api = window.__CAIZHU_QA_API__;
        const ov = api.levelScene._tutorialOverlay;
        const bv = api.levelScene._boardView;
        const dpr = api.Game.dpr || 2;
        const src = bv.getCellCenterGlobal(6, 6);
        const dst = bv.getCellCenterGlobal(4, 6);
        return {
          active: api.levelScene._tutorialActive,
          step: ov.currentStep,
          srcCss: { x: src.x / dpr, y: src.y / dpr },
          dstCss: { x: dst.x / dpr, y: dst.y / dpr },
        };
      })()`);
      assert(tutPts.active && tutPts.step === 'select', 'Level 1 tutorial should be active at select step');
      await cdp.tapCss(tutPts.srcCss.x, tutPts.srcCss.y);
      await sleep(250);
      const stepAfterSelect = await cdp.eval(`window.__CAIZHU_QA_API__.levelScene._tutorialOverlay.currentStep`);
      assert(stepAfterSelect === 'move', `Expected tutorial step 'move', got '${stepAfterSelect}'`);
      await cdp.tapCss(tutPts.dstCss.x, tutPts.dstCss.y);
      await sleep(1250);
      const tutResult = await cdp.eval(`({
        step: window.__CAIZHU_QA_API__.levelScene._tutorialOverlay.currentStep,
        score: window.__CAIZHU_QA_API__.BoardManager.score,
      })`);
      assert(tutResult.step === 'complete' && tutResult.score > 0, `Tutorial move failed: ${JSON.stringify(tutResult)}`);
      console.log(`[PASS] Toyshop 3D Level 1 Tutorial: select -> empty-tile move -> 5-in-a-row score=${tutResult.score}, step=${tutResult.step}`);

    });
    console.log('[E2E] ALL 4 CLICK-TO-MOVE TESTS PASSED WITH ZERO ERRORS!');
  } finally {
    server.close();
  }
}

main().catch((err) => {
  console.error('[E2E] FAILED:', err);
  process.exit(1);
});
