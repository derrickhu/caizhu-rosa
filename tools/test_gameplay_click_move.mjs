#!/usr/bin/env node
/**
 * Real-Pointer Dual-Mode (Drag-to-Move + Tap-to-Move + Route/Blocked Preview) E2E Regression Suite
 * for 《彩珠五连》 v2.4.0.
 *
 * Dispatches real CDP pointer press/move/release streams onto the live WebGL canvas (375x667 DPR=2)
 * to verify all 8 core board interactions AND captures 4 live mid-interaction visual QA screenshots:
 *   1. Toyshop 3D Perspective Level 2 — Classic 2-Tap Move
 *   2. Toyshop 3D Perspective Classic Mode — Classic 2-Tap Move
 *   3. Oak Tabletop Ortho Classic Mode — Classic 2-Tap Move
 *   4. Toyshop 3D Level 1 Tutorial — Classic 2-Tap Clear
 *   5. Toyshop 3D Level 1 Tutorial — 1-Stroke Direct Drag + 5-Match Golden Star Landing Halo!
 *   6. Toyshop 3D Multi-Corner L-Path Drag — Flowing Color-Matched Candy Dashed Trail + Step Move!
 *   7. Toyshop 3D Walled-Off Blocked Drag — Truncated Trail + Culprit Blocker Rings + 3D Red Cross!
 *   8. Toyshop 3D Drag-Back-to-Origin Safe Cancel — Zero turn wasted!
 */
import { startServer, runSession, sleep } from './webgl_qa.mjs';

const SHOT_DIR = '/Users/rosa/.gemini/antigravity/brain/d431468d-ed2b-4313-be95-3af57d207de9/v240_drag_route_qa';

function assert(cond, msg) {
  if (!cond) throw new Error('ASSERT FAILED: ' + msg);
}

async function testBoardTapMove(cdp, label, sceneKey) {
  const info = await cdp.eval(`(() => {
    const api = window.__CAIZHU_QA_API__;
    const sc = api[${JSON.stringify(sceneKey)}];
    const bv = sc._boardView;
    const grid = api.BoardManager.grid;
    let src = null, dst = null;
    for (let r = 0; r < 9 && !src; r++) {
      for (let c = 0; c < 9 && !src; c++) {
        if (grid[r][c] && grid[r][c].kind === 'normal') {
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
  await cdp.tapCss(info.srcCss.x, info.srcCss.y);
  await sleep(150);
  const selected = await cdp.eval(`window.__CAIZHU_QA_API__[${JSON.stringify(sceneKey)}]._boardView._selectedPos`);
  assert(selected && selected.row === info.src.row && selected.col === info.src.col,
    `${label}: expected ball (${info.src.row},${info.src.col}) selected, got ${JSON.stringify(selected)}`);

  await cdp.tapCss(info.dstCss.x, info.dstCss.y);
  await sleep(450);
  const after = await cdp.eval(`(() => {
    const api = window.__CAIZHU_QA_API__;
    return {
      dstVal: api.BoardManager.grid[${info.dst.row}][${info.dst.col}],
      stepsAfter: api.BoardManager.stepsUsed,
    };
  })()`);

  assert(after.stepsAfter === info.stepsBefore + 1,
    `${label}: expected stepsUsed ${info.stepsBefore} -> ${info.stepsBefore + 1}, got ${after.stepsAfter}`);
  assert(after.dstVal !== null, `${label}: destination cell (${info.dst.row},${info.dst.col}) is still empty!`);
  console.log(`[PASS] ${label} (2-Tap, perspective=${info.isPerspective}): moved (${info.src.row},${info.src.col}) -> (${info.dst.row},${info.dst.col}), steps ${info.stepsBefore}->${after.stepsAfter}`);
}

async function main() {
  const { server, port } = await startServer();
  try {
    await runSession(port, 375, 667, async (cdp) => {
      // ── Test 1: Toyshop 3D Perspective Level 2 (2-Tap) ──
      await cdp.eval(`(async () => {
        const api = window.__CAIZHU_QA_API__;
        await api.setThemeAndPiece('toyshop', 'blindbox');
        api.LevelManager.currentLevelId = 2;
        api.SceneManager.switchTo('level');
        if (api.levelScene._introOverlay) api.levelScene._introOverlay.hide();
      })()`);
      await sleep(600);
      await testBoardTapMove(cdp, '1. Toyshop 3D Level 2', 'levelScene');

      // ── Test 2: Toyshop 3D Perspective Classic Mode (2-Tap) ──
      await cdp.eval(`(async () => {
        const api = window.__CAIZHU_QA_API__;
        await api.setThemeAndPiece('toyshop', 'blindbox');
        api.DailyChallengeManager.activeMode = 'classic';
        api.SceneManager.switchTo('classic');
      })()`);
      await sleep(600);
      await testBoardTapMove(cdp, '2. Toyshop 3D Classic', 'classicScene');

      // ── Test 3: Oak Tabletop Ortho Classic Mode (2-Tap) ──
      await cdp.eval(`(async () => {
        const api = window.__CAIZHU_QA_API__;
        await api.setThemeAndPiece('oak_tabletop', 'crystal_core');
        api.SceneManager.switchTo('classic');
      })()`);
      await sleep(600);
      await testBoardTapMove(cdp, '3. Oak Ortho Classic', 'classicScene');

      // ── Test 4: Toyshop 3D Level 1 First-Time Tutorial (Classic 2-Tap) ──
      await cdp.eval(`(async () => {
        localStorage.removeItem('caizhu_level1_tutorial_v1');
        const api = window.__CAIZHU_QA_API__;
        await api.setThemeAndPiece('toyshop', 'blindbox');
        api.LevelManager.currentLevelId = 1;
        api.SceneManager.switchTo('level');
      })()`);
      await sleep(550);
      await cdp.shot('01_tutorial_drag_guide.png');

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
      assert(tutPts.active && tutPts.step === 'select', 'Level 1 tutorial should start at select');
      await cdp.tapCss(tutPts.srcCss.x, tutPts.srcCss.y);
      await sleep(220);
      const stepAfterSelect = await cdp.eval(`window.__CAIZHU_QA_API__.levelScene._tutorialOverlay.currentStep`);
      assert(stepAfterSelect === 'move', `Expected tutorial step 'move', got '${stepAfterSelect}'`);
      await cdp.tapCss(tutPts.dstCss.x, tutPts.dstCss.y);
      await sleep(1250);
      const tutResult = await cdp.eval(`({
        step: window.__CAIZHU_QA_API__.levelScene._tutorialOverlay.currentStep,
        score: window.__CAIZHU_QA_API__.BoardManager.score,
      })`);
      assert(tutResult.step === 'complete' && tutResult.score > 0, `2-Tap Tutorial move failed: ${JSON.stringify(tutResult)}`);
      console.log(`[PASS] 4. Level 1 Tutorial (2-Tap): select -> move -> 5-in-a-row score=${tutResult.score}`);

      // ── Test 5: Toyshop 3D Level 1 Tutorial — 1-Stroke Direct Drag + 5-Match Golden Star Halo! ──
      await cdp.eval(`(async () => {
        localStorage.removeItem('caizhu_level1_tutorial_v1');
        const api = window.__CAIZHU_QA_API__;
        await api.setThemeAndPiece('toyshop', 'blindbox');
        api.LevelManager.currentLevelId = 1;
        api.SceneManager.switchTo('level');
      })()`);
      await sleep(550);
      await cdp.dragHoldCss(tutPts.srcCss.x, tutPts.srcCss.y, tutPts.dstCss.x, tutPts.dstCss.y, 10, 22);
      await sleep(120);
      await cdp.shot('02_drag_5match_golden_halo.png');

      const midTutDrag = await cdp.eval(`(() => {
        const bv = window.__CAIZHU_QA_API__.levelScene._boardView;
        return {
          mode: bv._routePreview.mode,
          willMatch: bv._routePreview._willMatch,
          dashCount: bv._routePreview._activeDashCount,
          tutStep: window.__CAIZHU_QA_API__.levelScene._tutorialOverlay.currentStep,
        };
      })()`);
      assert(midTutDrag.mode === 'valid' && midTutDrag.willMatch === true && midTutDrag.dashCount >= 3,
        `Expected valid 5-match golden route preview mid-drag, got ${JSON.stringify(midTutDrag)}`);

      await cdp.releaseCss(tutPts.dstCss.x, tutPts.dstCss.y);
      await sleep(1250);
      const dragTutRes = await cdp.eval(`({
        step: window.__CAIZHU_QA_API__.levelScene._tutorialOverlay.currentStep,
        score: window.__CAIZHU_QA_API__.BoardManager.score,
      })`);
      assert(dragTutRes.step === 'complete' && dragTutRes.score > 0, `1-Stroke Drag Tutorial failed: ${JSON.stringify(dragTutRes)}`);
      console.log(`[PASS] 5. Level 1 Tutorial (1-Stroke Drag + 5-Match Golden Halo): score=${dragTutRes.score}`);

      // ── Test 6 & 7 & 8: Controlled Board Setup for L-Path Drag, Walled-Off Blocked Drag & Safe Cancel ──
      const customPts = await cdp.eval(`(() => {
        const api = window.__CAIZHU_QA_API__;
        api.LevelManager.currentLevelId = 2;
        api.SceneManager.switchTo('level', { immediate: true });
        if (api.levelScene._introOverlay) api.levelScene._introOverlay.hide();
        const bm = api.BoardManager;
        const bv = api.levelScene._boardView;

        // Clear grid & stage a crisp showcase board:
        // - Penguin (blue, color 2) at (6, 1) -> drag L-path to (2, 5)
        // - 4 Blue Penguins waiting at (4,3),(4,4),(4,5),(4,6) -> dragging (6,1) to (4,2) triggers 5-match golden halo!
        // - Walled-off pocket at (1, 7) sealed by Duck (0,7), Devil (1,6), Dino (2,7), Star (1,8)
        for (let r = 0; r < 9; r++) {
          for (let c = 0; c < 9; c++) bm._grid[r][c] = null;
        }
        bm._grid[6][1] = { kind: 'normal', color: 2 }; // Blue Penguin (mover!)
        bm._grid[4][3] = { kind: 'normal', color: 2 };
        bm._grid[4][4] = { kind: 'normal', color: 2 };
        bm._grid[4][5] = { kind: 'normal', color: 2 };
        bm._grid[4][6] = { kind: 'normal', color: 2 };
        bm._grid[6][4] = { kind: 'normal', color: 5 }; // Orange Cat
        bm._grid[7][6] = { kind: 'normal', color: 1 }; // Yellow Duck

        // Seal pocket around empty cell (1, 7)
        bm._grid[0][7] = { kind: 'normal', color: 1 };
        bm._grid[1][6] = { kind: 'normal', color: 0 }; // Direct left doorway blocker!
        bm._grid[2][7] = { kind: 'normal', color: 3 }; // Direct bottom doorway blocker!
        bm._grid[1][8] = { kind: 'normal', color: 4 };

        bv.syncWithBoard(false);

        const dpr = api.Game.dpr || 2;
        const toCss = (r, c) => {
          const p = bv.getCellCenterGlobal(r, c);
          return { x: p.x / dpr, y: p.y / dpr };
        };
        return {
          src: toCss(6, 1),
          validL: toCss(2, 5),
          matchSpot: toCss(4, 2),
          blockedPocket: toCss(1, 7),
          steps0: bm.stepsUsed,
        };
      })()`);
      await sleep(300);

      // ── Test 7 first (before moving Penguin away from (6,1)): Blocked Drag + Culprit Blocker + 3D Red Cross! ──
      await cdp.dragHoldCss(customPts.src.x, customPts.src.y, customPts.blockedPocket.x, customPts.blockedPocket.y, 12, 20);
      await sleep(140);
      await cdp.shot('03_drag_blocked_red_cross_and_blockers.png');

      const blockedState = await cdp.eval(`(() => {
        const bv = window.__CAIZHU_QA_API__.levelScene._boardView;
        return {
          mode: bv._routePreview.mode,
          crossVisible: bv._routePreview.isCrossVisible,
          blockerCount: bv._routePreview.activeBlockerCount,
          partialDashes: bv._routePreview._activeDashCount,
        };
      })()`);
      assert(
        blockedState.mode === 'blocked'
        && blockedState.crossVisible === true
        && blockedState.blockerCount >= 1
        && blockedState.partialDashes >= 4,
        `Expected blocked route with 3D red cross + doorway blocker rings + partial dashes, got ${JSON.stringify(blockedState)}`,
      );
      await cdp.releaseCss(customPts.blockedPocket.x, customPts.blockedPocket.y);
      await sleep(200);
      const afterBlockedRelease = await cdp.eval(`({
        steps: window.__CAIZHU_QA_API__.BoardManager.stepsUsed,
        stillSelected: window.__CAIZHU_QA_API__.levelScene._boardView._selectedPos,
      })`);
      assert(afterBlockedRelease.steps === customPts.steps0 && afterBlockedRelease.stillSelected?.row === 6,
        `Blocked drag release MUST NOT consume a turn and must keep ball selected: ${JSON.stringify(afterBlockedRelease)}`);
      console.log(`[PASS] 6. Blocked Walled-Off Drag: partialDashes=${blockedState.partialDashes}, culpritBlockers=${blockedState.blockerCount}, 3D red cross OK, 0 turn wasted`);

      await sleep(500);

      // ── Test 8: Drag-Out & Drag-Back-to-Origin Safe Cancel! ──
      await cdp.dragHoldCss(customPts.src.x, customPts.src.y, customPts.validL.x, customPts.validL.y, 6, 18);
      await sleep(60);
      // Slide right back onto origin cell (6,1) and release!
      await cdp.dragHoldCss(customPts.validL.x, customPts.validL.y, customPts.src.x, customPts.src.y, 6, 18);
      // Note: dragHoldCss calls pressCss at start; let's test continuous moveCss back in one stroke too!
      await cdp.releaseCss(customPts.src.x, customPts.src.y);
      await sleep(120);

      // Continuous single-stroke out-and-back test:
      await cdp.pressCss(customPts.src.x, customPts.src.y);
      await sleep(30);
      await cdp.moveCss(customPts.validL.x, customPts.validL.y, 1);
      await sleep(60);
      await cdp.moveCss(customPts.src.x, customPts.src.y, 1);
      await sleep(60);
      const cancelMidMode = await cdp.eval(`window.__CAIZHU_QA_API__.levelScene._boardView._routePreview.mode`);
      assert(cancelMidMode === 'hidden', `Dragging back onto origin ball must hide route preview, got '${cancelMidMode}'`);
      await cdp.releaseCss(customPts.src.x, customPts.src.y);
      await sleep(120);
      const stepsAfterCancel = await cdp.eval(`window.__CAIZHU_QA_API__.BoardManager.stepsUsed`);
      assert(stepsAfterCancel === customPts.steps0, `Drag-back cancel must not increment stepsUsed (${stepsAfterCancel})`);
      console.log(`[PASS] 7. Single-Stroke Drag-Out & Drag-Back-to-Origin Cancel: clean cancel, steps=${stepsAfterCancel}`);

      // ── Free-Play 5-Match Golden Star Halo Preview Check (dragging Penguin (6,1) -> (4,2))! ──
      await cdp.dragHoldCss(customPts.src.x, customPts.src.y, customPts.matchSpot.x, customPts.matchSpot.y, 10, 20);
      await sleep(140);
      await cdp.shot('05_freeplay_5match_golden_halo.png');
      const freeMatchPreview = await cdp.eval(`window.__CAIZHU_QA_API__.levelScene._boardView._routePreview._willMatch`);
      assert(freeMatchPreview === true, `Expected freeplay 5-match golden halo at (4,2), got ${freeMatchPreview}`);
      // Slide back to origin to cancel cleanly before L-path move test
      await cdp.moveCss(customPts.src.x, customPts.src.y, 1);
      await sleep(50);
      await cdp.releaseCss(customPts.src.x, customPts.src.y);
      await sleep(120);

      // ── Test 6: Clean Least-Turn L-Path Drag-to-Move (Blue Penguin (6,1) -> (2,5))! ──
      await cdp.dragHoldCss(customPts.src.x, customPts.src.y, customPts.validL.x, customPts.validL.y, 12, 22);
      await sleep(140);
      await cdp.shot('04_drag_lpath_same_color_dashes.png');

      const validLState = await cdp.eval(`(() => {
        const api = window.__CAIZHU_QA_API__;
        const bv = api.levelScene._boardView;
        const path = api.BoardManager.findPath({ row: 6, col: 1 }, { row: 2, col: 5 });
        let turns = 0;
        for (let i = 2; i < path.length; i++) {
          const dr1 = path[i - 1].row - path[i - 2].row;
          const dc1 = path[i - 1].col - path[i - 2].col;
          const dr2 = path[i].row - path[i - 1].row;
          const dc2 = path[i].col - path[i - 1].col;
          if (dr1 !== dr2 || dc1 !== dc2) turns++;
        }
        return {
          mode: bv._routePreview.mode,
          dashes: bv._routePreview._activeDashCount,
          pathLen: path.length,
          turns,
        };
      })()`);
      assert(validLState.mode === 'valid' && validLState.turns <= 2 && validLState.dashes >= 10,
        `Expected smooth least-turn valid L-route, got ${JSON.stringify(validLState)}`);

      await cdp.releaseCss(customPts.validL.x, customPts.validL.y);
      await sleep(750);
      const afterLMove = await cdp.eval(`({
        srcCell: window.__CAIZHU_QA_API__.BoardManager.grid[6][1],
        dstCell: window.__CAIZHU_QA_API__.BoardManager.grid[2][5],
        steps: window.__CAIZHU_QA_API__.BoardManager.stepsUsed,
      })`);
      assert(afterLMove.srcCell === null && afterLMove.dstCell?.color === 2 && afterLMove.steps === customPts.steps0 + 1,
        `Drag-to-move failed to land Penguin at (2,5): ${JSON.stringify(afterLMove)}`);
      console.log(`[PASS] 8. Smooth L-Path Drag-to-Move ((6,1)->(2,5), pathLen=${validLState.pathLen}, turns=${validLState.turns}): landed cleanly!`);
    }, SHOT_DIR);

    console.log('[E2E] ALL 8 DUAL-MODE DRAG & TAP TESTS PASSED WITH ZERO ERRORS!');
  } finally {
    server.close();
  }
}

main().catch((err) => {
  console.error('[E2E] FAILED:', err);
  process.exit(1);
});
