#!/usr/bin/env node
/**
 * Zero-dependency Automated Live PixiJS Screenshot QA Harness for 《彩珠五连》.
 *
 * Serves minigame/ over local HTTP + launches macOS Google Chrome in headless=new mode
 * over native Node 24 WebSocket CDP (375x667 DPR=2 -> crisp 750x1334 mobile portrait),
 * navigates every single scene, theme, piece pack, and modal overlay, and captures real
 * live WebGL screenshots into docs/art_wip/live_qa/ for visual inspection!
 */

import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const PROJECT_ROOT = path.resolve(__dirname, '..');
const MINIGAME_DIR = path.join(PROJECT_ROOT, 'minigame');
const OUT_DIR = path.join(PROJECT_ROOT, 'docs', 'art_wip', 'live_qa');
const CHROME_BIN = '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';

fs.mkdirSync(OUT_DIR, { recursive: true });

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.ttf': 'font/ttf',
  '.mp3': 'audio/mpeg',
  '.svg': 'image/svg+xml',
};

const PREVIEW_HTML = `<!doctype html>
<html>
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width,initial-scale=1,maximum-scale=1,user-scalable=no" />
  <style>
    html, body { margin: 0; padding: 0; width: 100%; height: 100%; overflow: hidden; background: #0f172a; }
    canvas { display: block; width: 100vw; height: 100vh; }
  </style>
</head>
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
        const ext = path.extname(fp).toLowerCase();
        res.writeHead(200, { 'Content-Type': MIME[ext] || 'application/octet-stream' });
        fs.createReadStream(fp).pipe(res);
      } else {
        res.writeHead(404);
        res.end('Not found: ' + urlPath);
      }
    });
    server.listen(0, '127.0.0.1', () => {
      const addr = server.address();
      resolve({ server, port: addr.port });
    });
  });
}

class CDPClient {
  constructor(ws) {
    this.ws = ws;
    this.nextId = 1;
    this.pending = new Map();
    ws.addEventListener('message', (ev) => {
      const msg = JSON.parse(String(ev.data));
      if (msg.id && this.pending.has(msg.id)) {
        const { resolve, reject } = this.pending.get(msg.id);
        this.pending.delete(msg.id);
        if (msg.error) reject(new Error(msg.error.message || JSON.stringify(msg.error)));
        else resolve(msg.result);
      }
    });
  }
  send(method, params = {}) {
    const id = this.nextId++;
    return new Promise((resolve, reject) => {
      this.pending.set(id, { resolve, reject });
      this.ws.send(JSON.stringify({ id, method, params }));
    });
  }
  async eval(expression) {
    const res = await this.send('Runtime.evaluate', {
      expression,
      awaitPromise: true,
      returnByValue: true,
    });
    if (res.exceptionDetails) {
      throw new Error('Eval error: ' + JSON.stringify(res.exceptionDetails));
    }
    return res.result?.value;
  }
  async screenshot(filename) {
    const { data } = await this.send('Page.captureScreenshot', { format: 'png' });
    const out = path.join(OUT_DIR, filename);
    fs.writeFileSync(out, Buffer.from(data, 'base64'));
    console.log(`[live_qa] Captured ${filename} (${Math.round(Buffer.from(data, 'base64').length / 1024)} KB)`);
    return out;
  }
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function main() {
  const { server, port } = await startServer();
  const cdpPort = 9333 + Math.floor(Math.random() * 400);
  const userDataDir = `/tmp/caizhu_chrome_qa_${Date.now()}`;

  const chrome = spawn(CHROME_BIN, [
    '--headless=new',
    `--remote-debugging-port=${cdpPort}`,
    `--user-data-dir=${userDataDir}`,
    '--no-first-run',
    '--no-default-browser-check',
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
        const resp = await fetch(`http://127.0.0.1:${cdpPort}/json/list`);
        targets = await resp.json();
        if (targets.some((t) => t.type === 'page' && t.webSocketDebuggerUrl)) break;
      } catch {}
      await sleep(150);
    }
    const pageTarget = targets?.find((t) => t.type === 'page' && t.webSocketDebuggerUrl);
    if (!pageTarget) throw new Error('Failed to connect to headless Chrome CDP');

    const ws = new WebSocket(pageTarget.webSocketDebuggerUrl);
    await new Promise((res, rej) => {
      ws.addEventListener('open', res, { once: true });
      ws.addEventListener('error', rej, { once: true });
    });
    const cdp = new CDPClient(ws);

    await cdp.send('Page.enable');
    await cdp.send('Runtime.enable');
    await cdp.send('Emulation.setDeviceMetricsOverride', {
      width: 375,
      height: 667,
      deviceScaleFactor: 2,
      mobile: true,
    });

    await cdp.send('Page.navigate', { url: `http://127.0.0.1:${port}/` });

    // Wait for __CAIZHU_QA_API__ to finish booting into HomeScene
    let ready = false;
    for (let i = 0; i < 80; i++) {
      ready = await cdp.eval('Boolean(window.__CAIZHU_QA_API__)');
      if (ready) break;
      await sleep(200);
    }
    if (!ready) {
      const errs = await cdp.eval('window.__QA_ERRORS__');
      throw new Error('Game did not finish booting! Errors: ' + JSON.stringify(errs));
    }
    await sleep(900);

    // 1. Loading Screen showcase (switch back briefly with 82% progress + 3D logo + Shiba)
    await cdp.eval(`(async () => {
      const api = window.__CAIZHU_QA_API__;
      api.SceneManager.switchTo('loading');
      api.loadingScene.addGameTitle();
      api.loadingScene.setProgress(48, 56);
    })()`);
    await sleep(600);
    await cdp.screenshot('01_loading_sunlit.png');

    // 2. Home Screen — Theme 1: Toyshop (Default Direction 2)
    await cdp.eval(`(async () => {
      const api = window.__CAIZHU_QA_API__;
      await api.setThemeAndPiece('toyshop', 'blindbox');
      api.SceneManager.switchTo('home');
    })()`);
    await sleep(900);
    await cdp.screenshot('02_home_toyshop.png');

    // 3. Home Screen — Theme 2: Oak Tabletop + Crystal Core
    await cdp.eval(`(async () => {
      const api = window.__CAIZHU_QA_API__;
      await api.setThemeAndPiece('oak_tabletop', 'crystal_core');
      api.SceneManager.switchTo('home');
    })()`);
    await sleep(900);
    await cdp.screenshot('03_home_oak.png');

    // 4. Home Screen — Theme 3: Sunny Harbor + Harbor Morph
    await cdp.eval(`(async () => {
      const api = window.__CAIZHU_QA_API__;
      await api.setThemeAndPiece('sunny_harbor', 'harbor_morph');
      api.SceneManager.switchTo('home');
    })()`);
    await sleep(900);
    await cdp.screenshot('04_home_harbor.png');

    // 5. Level Select Map (Sunlit Village Cobblestone Path + 3D Nodes)
    await cdp.eval(`(async () => {
      const api = window.__CAIZHU_QA_API__;
      api.SceneManager.switchTo('levelSelect');
    })()`);
    await sleep(900);
    await cdp.screenshot('05_level_select.png');

    // 6. Level Gameplay — Theme 1 Toyshop + Blindbox 3D Orbs (Level 2 so no tutorial overlay covers board)
    await cdp.eval(`(async () => {
      const api = window.__CAIZHU_QA_API__;
      await api.setThemeAndPiece('toyshop', 'blindbox');
      api.LevelManager.currentLevelId = 2;
      api.SceneManager.switchTo('level');
      // Hide intro overlay if triggered on level 2
      if (api.levelScene._introOverlay) api.levelScene._introOverlay.hide();
    })()`);
    await sleep(1000);
    await cdp.screenshot('06_game_toyshop_blindbox.png');

    // 6b. Level Gameplay — Rich Mid-Game Board (45+ toys across all 9 rows to verify 3D perspective depth, contact shadows & Y-sorting!)
    await cdp.eval(`(async () => {
      const api = window.__CAIZHU_QA_API__;
      const bm = api.levelScene._boardView;
      const grid = api.BoardManager.grid;
      const pattern = [
        [0, 1, 3, 3, 2, 4, 1, 0, 5],
        [1, 2, 0, 4, 5, 0, 2, 5, 6],
        [3, 5, 4, 1, 3, 2, 5, 3, 1],
        [2, 1, 1, 1, 1, 6, 4, 0, 2],
        [0, 3, 2, 4, 1, 0, 4, 5, 3],
        [2, 4, 5, 3, 2, 1, 4, 3, 6],
        [1, 4, 1, 0, 4, 3, 2, 4, 5],
        [0, 1, 2, 5, 3, 4, 2, 5, 0],
        [6, 3, 0, 2, 1, 5, 6, 4, 1],
      ];
      for (let r = 0; r < 9; r++) {
        for (let c = 0; c < 9; c++) {
          // Leave some breathing tiles so grid perspective & contact shadows shine clearly
          if ((r + c) % 4 === 0 && r !== 3) {
            grid[r][c] = null;
          } else {
            grid[r][c] = { kind: 'normal', color: pattern[r][c] };
          }
        }
      }
      bm.syncWithBoard(false);
    })()`);
    await sleep(600);
    await cdp.screenshot('06b_game_toyshop_populated.png');

    // 7. Classic Gameplay — Theme 2 Oak Tabletop + Crystal Core 3D Jewels
    await cdp.eval(`(async () => {
      const api = window.__CAIZHU_QA_API__;
      await api.setThemeAndPiece('oak_tabletop', 'crystal_core');
      api.DailyChallengeManager.activeMode = 'classic';
      api.SceneManager.switchTo('classic');
    })()`);
    await sleep(1000);
    await cdp.screenshot('07_game_oak_crystal.png');

    // 8. Classic Gameplay — Theme 3 Sunny Harbor + Harbor Scene-Morphed 3D Pieces + Wooden Boat!
    await cdp.eval(`(async () => {
      const api = window.__CAIZHU_QA_API__;
      await api.setThemeAndPiece('sunny_harbor', 'harbor_morph');
      api.SceneManager.switchTo('classic');
    })()`);
    await sleep(1000);
    await cdp.screenshot('08_game_harbor_morph.png');

    // 9. Skin Workshop — Tab 1 (3D 棋子) & Tab 2 (场景主题)
    await cdp.eval(`(async () => {
      const api = window.__CAIZHU_QA_API__;
      await api.setThemeAndPiece('toyshop', 'blindbox');
      api.SceneManager.switchTo('skin');
    })()`);
    await sleep(900);
    await cdp.screenshot('09_skin_pieces.png');

    await cdp.eval(`(async () => {
      const api = window.__CAIZHU_QA_API__;
      api.skinScene?.setTab?.('background');
    })()`);
    await sleep(700);
    await cdp.screenshot('10_skin_themes.png');

    // 10. Modal Overlays QA (Level Complete 3-Star + Settings Overlay)
    await cdp.eval(`(async () => {
      const api = window.__CAIZHU_QA_API__;
      api.LevelManager.currentLevelId = 2;
      api.SceneManager.switchTo('level');
      if (api.levelScene._introOverlay) api.levelScene._introOverlay.hide();
      api.levelScene._completeOverlay?.show(1280, 3, false);
    })()`);
    await sleep(900);
    await cdp.screenshot('11_modal_level_complete.png');

    await cdp.eval(`(async () => {
      const api = window.__CAIZHU_QA_API__;
      api.SceneManager.switchTo('home');
      api.homeScene._openSettingsOverlay?.();
    })()`);
    await sleep(700);
    await cdp.screenshot('12_modal_settings.png');

    const errs = await cdp.eval('window.__QA_ERRORS__');
    console.log('[live_qa] Console/Runtime Errors:', errs.length ? errs : 'ZERO ERRORS!');
    ws.close();
  } finally {
    chrome.kill('SIGKILL');
    server.close();
    try { fs.rmSync(userDataDir, { recursive: true, force: true }); } catch {}
  }
}

main().catch((err) => {
  console.error('[live_qa] FAILED:', err);
  process.exit(1);
});
