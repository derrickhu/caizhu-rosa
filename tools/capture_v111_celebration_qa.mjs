#!/usr/bin/env node
/**
 * Live WebGL Visual & Motion QA Capture for v1.1.1:
 *   - Victory Carnival Theater (mid-burst confetti + Milestone Chest + Normal Streak)
 *   - Expressive Comic-Drama Fail & Ruby Heart Revive Theater
 *   - Brand-New Sunlit Pixar Toyshop Hall-of-Fame Leaderboard (Level & Classic)
 */
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const PROJECT_ROOT = path.resolve(__dirname, '..');
const MINIGAME_DIR = path.join(PROJECT_ROOT, 'minigame');
const OUT_DIR = '/Users/rosa/.gemini/antigravity/brain/d431468d-ed2b-4313-be95-3af57d207de9/final_v111_qa';
const CHROME_BIN = '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';

fs.mkdirSync(OUT_DIR, { recursive: true });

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
function assert(cond, msg) {
  if (!cond) throw new Error('ASSERT FAILED: ' + msg);
}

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
  async shot(filename) {
    const { data } = await this.send('Page.captureScreenshot', { format: 'png' });
    const fp = path.join(OUT_DIR, filename);
    fs.writeFileSync(fp, Buffer.from(data, 'base64'));
    console.log(`[SHOT] ${filename}`);
  }
}

async function main() {
  const { server, port } = await startServer();
  const cdpPort = 9666 + Math.floor(Math.random() * 250);
  const userDataDir = `/tmp/caizhu_v111_qa_${Date.now()}`;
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
    await sleep(900);

    // Prepare Toyshop L5 stage
    await cdp.eval(`(async () => {
      const api = window.__CAIZHU_QA_API__;
      await api.setThemeAndPiece('toyshop', 'blindbox');
      api.LevelManager.currentLevelId = 5;
      api.SceneManager.switchTo('level');
      if (api.levelScene._introOverlay) api.levelScene._introOverlay.hide();
    })()`);
    await sleep(600);

    // 1. Victory Carnival — MID-BURST confetti cannons + balloons + Milestone Chest!
    await cdp.eval(`(() => {
      const api = window.__CAIZHU_QA_API__;
      api.levelScene._completeOverlay.show({
        levelId: 5,
        chapterName: '潮玩初见',
        score: 88,
        targetScore: 65,
        clearStreak: 5,
        nextGoalTeaser: '下一关解锁：万能彩虹球！',
        milestoneReward: {
          propName: '定点吸色',
          onDoubleClaim: async () => true,
        },
      });
    })()`);
    await sleep(460);
    await cdp.shot('01_victory_carnival_midburst.png');

    // 2. Victory Milestone Chest — settled frame (full score rolled up, balloons rising, chest gleaming!)
    await sleep(750);
    await cdp.shot('02_victory_milestone_chest.png');

    // 3. Victory Normal Level + Streak Flame Banner (L11!)
    await cdp.eval(`(() => {
      const api = window.__CAIZHU_QA_API__;
      api.levelScene._completeOverlay.show({
        levelId: 11,
        chapterName: '超能连消',
        score: 148,
        targetScore: 125,
        clearStreak: 4,
        nextGoalTeaser: '第 14 关解锁：橡木箱障碍！',
      });
    })()`);
    await sleep(950);
    await cdp.shot('03_victory_normal_streak.png');

    // 4. Expressive Comic-Drama Fail & Ruby Heart Revive Theater!
    await cdp.eval(`(() => {
      const api = window.__CAIZHU_QA_API__;
      api.levelScene._completeOverlay.hide();
      api.levelScene._failOverlay.show({
        levelId: 14,
        score: 120,
        targetScore: 135,
        canRevive: true,
        onRevive: () => {},
      });
    })()`);
    await sleep(1050);
    await cdp.shot('04_fail_dramatic_revive.png');

    // 5. Brand-New Toyshop Championship Hall — Level Rank ("闯关榜")
    await cdp.eval(`(() => {
      const api = window.__CAIZHU_QA_API__;
      api.SceneManager.switchTo('rank');
    })()`);
    for (let i = 0; i < 40; i++) {
      const ready = await cdp.eval(`Boolean(!window.__CAIZHU_QA_API__.rankScene._loading && window.__CAIZHU_QA_API__.rankScene._levelData)`);
      if (ready) break;
      await sleep(150);
    }
    await sleep(650);
    await cdp.shot('05_rank_toyshop_level_hall.png');

    // 6. Brand-New Toyshop Championship Hall — Classic Rank ("经典榜")
    await cdp.eval(`(() => {
      const api = window.__CAIZHU_QA_API__;
      api.rankScene._switchMode('classic');
    })()`);
    await sleep(650);
    await cdp.shot('06_rank_toyshop_classic_hall.png');

    const errs = await cdp.eval('window.__QA_ERRORS__');
    assert(errs.length === 0, 'Runtime errors detected: ' + JSON.stringify(errs));
    console.log('[QA] ALL 6 v1.1.1 CELEBRATION / FAIL / RANK SCREENSHOTS PASSED WITH ZERO ERRORS!');
    ws.close();
  } finally {
    chrome.kill('SIGKILL');
    server.close();
    try { fs.rmSync(userDataDir, { recursive: true, force: true }); } catch {}
  }
}

main().catch((err) => {
  console.error('[QA] FAILED:', err);
  process.exit(1);
});
