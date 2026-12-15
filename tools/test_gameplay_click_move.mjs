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
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const PROJECT_ROOT = path.resolve(__dirname, '..');
const MINIGAME_DIR = path.join(PROJECT_ROOT, 'minigame');
const CHROME_BIN = '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.ttf': 'font/ttf',
  '.mp3': 'audio/mpeg',
};

const PREVIEW_HTML = `<!doctype html>
<html>
<head><meta charset="utf-8" /><style>html,body{margin:0;padding:0;width:100%;height:100%;overflow:hidden;}canvas{display:block;width:100vw;height:100vh;}</style></head>
<body>
  <canvas id="game"></canvas>
  <script>
    window.__CAIZHU_QA__ = true;
    window.canvas = document.getElementById('game');
    window.__QA_ERRORS__ = [];
    window.addEventListener('error', (e) => window.__QA_ERRORS__.push('ERR: ' + (e.message || e)));
    window.addEventListener('unhandledrejection', (e) => window.__QA_ERRORS__.push('REJ: ' + (e.reason || e)));
  </script>
  <script src="/game-bundle.js"></script>
</body>
</html>`;

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

function startServer() {
  return new Promise((resolve) => {
    const server = http.createServer((req, res) => {
      const urlPath = decodeURIComponent((req.url || '/').split('?')[0]);
      if (urlPath === '/' || urlPath === '/index.html') {
        res.writeHead(200, { 'Content-Type': MIME['.html'] });
        res.end(PREVIEW_HTML);
        return;
      }
      const fp = path.join(MINIGAME_DIR, urlPath.replace(/^\/+/, ''));
      if (fs.existsSync(fp) && fs.statSync(fp).isFile()) {
        res.writeHead(200, { 'Content-Type': MIME[path.extname(fp).toLowerCase()] || 'application/octet-stream' });
        fs.createReadStream(fp).pipe(res);
      } else {
        res.writeHead(404);
        res.end('Not found');
      }
    });
    server.listen(0, '127.0.0.1', () => resolve({ server, port: server.address().port }));
  });
}

class CDP {
  constructor(ws) {
    this.ws = ws;
    this.id = 1;
    this.pending = new Map();
    ws.addEventListener('message', (ev) => {
      const msg = JSON.parse(String(ev.data));
      if (msg.id && this.pending.has(msg.id)) {
        const { resolve, reject } = this.pending.get(msg.id);
        this.pending.delete(msg.id);
        if (msg.error) reject(new Error(msg.error.message));
        else resolve(msg.result);
      }
    });
  }
  send(method, params = {}) {
    const id = this.id++;
    return new Promise((resolve, reject) => {
      this.pending.set(id, { resolve, reject });
      this.ws.send(JSON.stringify({ id, method, params }));
    });
  }
  async eval(expression) {
    const res = await this.send('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true });
    if (res.exceptionDetails) throw new Error('Eval error: ' + JSON.stringify(res.exceptionDetails));
    return res.result?.value;
  }
  async tapCss(cssX, cssY) {
    await this.send('Input.dispatchMouseEvent', { type: 'mousePressed', x: cssX, y: cssY, button: 'left', clickCount: 1 });
    await sleep(40);
    await this.send('Input.dispatchMouseEvent', { type: 'mouseReleased', x: cssX, y: cssY, button: 'left', clickCount: 1 });
  }
}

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
  const cdpPort = 9444 + Math.floor(Math.random() * 400);
  const userDataDir = `/tmp/caizhu_click_e2e_${Date.now()}`;
  const chrome = spawn(CHROME_BIN, [
    '--headless=new',
    `--remote-debugging-port=${cdpPort}`,
    `--user-data-dir=${userDataDir}`,
    '--no-first-run',
    '--enable-webgl',
    '--ignore-gpu-blocklist',
    '--use-gl=angle',
    '--use-angle=metal',
    '--window-size=375,667',
    'about:blank',
  ], { stdio: 'ignore' });

  try {
    let targets = null;
    for (let i = 0; i < 40; i++) {
      try {
        targets = await (await fetch(`http://127.0.0.1:${cdpPort}/json/list`)).json();
        if (targets.some((t) => t.type === 'page' && t.webSocketDebuggerUrl)) break;
      } catch {}
      await sleep(150);
    }
    const pageTarget = targets.find((t) => t.type === 'page' && t.webSocketDebuggerUrl);
    const ws = new WebSocket(pageTarget.webSocketDebuggerUrl);
    await new Promise((res, rej) => {
      ws.addEventListener('open', res, { once: true });
      ws.addEventListener('error', rej, { once: true });
    });
    const cdp = new CDP(ws);
    await cdp.send('Page.enable');
    await cdp.send('Runtime.enable');
    await cdp.send('Emulation.setDeviceMetricsOverride', { width: 375, height: 667, deviceScaleFactor: 2, mobile: true });
    await cdp.send('Page.navigate', { url: `http://127.0.0.1:${port}/` });

    for (let i = 0; i < 80; i++) {
      if (await cdp.eval('Boolean(window.__CAIZHU_QA_API__)')) break;
      await sleep(200);
    }
    await sleep(700);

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

    // Test 4: Toyshop 3D Level 1 First-Time Tutorial (welcome -> preview -> select -> move -> 5-in-a-row eliminate!)
    await cdp.eval(`(async () => {
      localStorage.removeItem('caizhu_level1_tutorial_v1');
      const api = window.__CAIZHU_QA_API__;
      await api.setThemeAndPiece('toyshop', 'blindbox');
      api.LevelManager.currentLevelId = 1;
      api.SceneManager.switchTo('level');
    })()`);
    await sleep(500);
    // Advance tutorial welcome -> preview -> select via its button, then real-tap source & empty target!
    const tutPts = await cdp.eval(`(() => {
      const api = window.__CAIZHU_QA_API__;
      const ov = api.levelScene._tutorialOverlay;
      ov.setStep('select');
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

    const errs = await cdp.eval('window.__QA_ERRORS__');
    assert(errs.length === 0, 'Runtime errors detected: ' + JSON.stringify(errs));
    console.log('[E2E] ALL 4 CLICK-TO-MOVE TESTS PASSED WITH ZERO ERRORS!');
    ws.close();
  } finally {
    chrome.kill('SIGKILL');
    server.close();
    try { fs.rmSync(userDataDir, { recursive: true, force: true }); } catch {}
  }
}

main().catch((err) => {
  console.error('[E2E] FAILED:', err);
  process.exit(1);
});
