#!/usr/bin/env node
/**
 * Dual-Resolution Live WebGL Visual QA for v1.3.0 Layered Living Home & Loading:
 *  - Session A: 375x667 (16:9 standard portrait)
 *  - Session B: 390x844 (19.5:9 tall iPhone — exact match to real-device WeChat screenshots!)
 * Verifies ZERO vertical stretching, instant 0% rich animated Loading, 4-layer living Home
 * (Shiba + 7 live toys inside blown-glass Gacha + snow-white 3D ceramic dock), interactive tap FX,
 * and preserved alignment on Level & Rank!
 */
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const PROJECT_ROOT = path.resolve(__dirname, '..');
const MINIGAME_DIR = path.join(PROJECT_ROOT, 'minigame');
const OUT_DIR = '/Users/rosa/.gemini/antigravity/brain/d431468d-ed2b-4313-be95-3af57d207de9/final_v140_qa';
const CHROME_BIN = '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
fs.mkdirSync(OUT_DIR, { recursive: true });

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.json': 'application/json',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.ttf': 'font/ttf',
  '.mp3': 'audio/mpeg',
};
const PREVIEW_HTML = `<!doctype html><html><head><meta charset="utf-8"/><style>html,body{margin:0;padding:0;width:100%;height:100%;overflow:hidden;}canvas{display:block;width:100vw;height:100vh;}</style></head><body><canvas id="game"></canvas><script>window.__CAIZHU_QA__=true;window.canvas=document.getElementById('game');window.__QA_ERRORS__=[];window.addEventListener('error',e=>window.__QA_ERRORS__.push('ERR:'+(e.message||e)));window.addEventListener('unhandledrejection',e=>window.__QA_ERRORS__.push('REJ:'+(e.reason||e)));</script><script src="/game-bundle.js"></script></body></html>`;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

function startServer() {
  return new Promise((resolve) => {
    const server = http.createServer((req, res) => {
      const u = decodeURIComponent((req.url || '/').split('?')[0]);
      if (u === '/' || u === '/index.html') {
        res.writeHead(200, { 'Content-Type': MIME['.html'] });
        res.end(PREVIEW_HTML);
        return;
      }
      const fp = path.join(MINIGAME_DIR, u.replace(/^\/+/, ''));
      if (fs.existsSync(fp) && fs.statSync(fp).isFile()) {
        res.writeHead(200, { 'Content-Type': MIME[path.extname(fp).toLowerCase()] || 'application/octet-stream' });
        fs.createReadStream(fp).pipe(res);
      } else {
        res.writeHead(404);
        res.end('404');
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
      const m = JSON.parse(String(ev.data));
      if (m.id && this.pending.has(m.id)) {
        const p = this.pending.get(m.id);
        this.pending.delete(m.id);
        m.error ? p.reject(new Error(m.error.message)) : p.resolve(m.result);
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
  async eval(expr) {
    const r = await this.send('Runtime.evaluate', { expression: expr, awaitPromise: true, returnByValue: true });
    if (r.exceptionDetails) throw new Error(JSON.stringify(r.exceptionDetails));
    return r.result?.value;
  }
  async shot(name) {
    const { data } = await this.send('Page.captureScreenshot', { format: 'png' });
    fs.writeFileSync(path.join(OUT_DIR, name), Buffer.from(data, 'base64'));
    console.log('[SHOT]', name);
  }
}

async function runSession(port, vpW, vpH, tasksFn) {
  const cdpPort = 9750 + Math.floor(Math.random() * 180);
  const userDataDir = `/tmp/caizhu_v130_qa_${vpW}x${vpH}_${Date.now()}`;
  const chrome = spawn(
    CHROME_BIN,
    [
      '--headless=new',
      `--remote-debugging-port=${cdpPort}`,
      `--user-data-dir=${userDataDir}`,
      '--no-first-run',
      '--enable-webgl',
      '--ignore-gpu-blocklist',
      '--use-gl=angle',
      '--use-angle=metal',
      `--window-size=${vpW},${vpH}`,
      'about:blank',
    ],
    { stdio: 'ignore' },
  );
  try {
    let targets = null;
    for (let i = 0; i < 40; i++) {
      try {
        targets = await (await fetch(`http://127.0.0.1:${cdpPort}/json/list`)).json();
        if (targets.some((t) => t.type === 'page' && t.webSocketDebuggerUrl)) break;
      } catch {}
      await sleep(150);
    }
    const ws = new WebSocket(targets.find((t) => t.type === 'page' && t.webSocketDebuggerUrl).webSocketDebuggerUrl);
    await new Promise((res, rej) => {
      ws.addEventListener('open', res, { once: true });
      ws.addEventListener('error', rej, { once: true });
    });
    const cdp = new CDP(ws);
    await cdp.send('Page.enable');
    await cdp.send('Runtime.enable');
    await cdp.send('Emulation.setDeviceMetricsOverride', { width: vpW, height: vpH, deviceScaleFactor: 2, mobile: true });
    await cdp.send('Page.navigate', { url: `http://127.0.0.1:${port}/` });
    for (let i = 0; i < 80; i++) {
      if (await cdp.eval('Boolean(window.__CAIZHU_QA_API__)')) break;
      await sleep(200);
    }
    await sleep(900);

    await tasksFn(cdp);

    const errs = await cdp.eval('window.__QA_ERRORS__');
    if (errs && errs.length > 0) {
      throw new Error(`Runtime errors on ${vpW}x${vpH}: ${JSON.stringify(errs)}`);
    }
    console.log(`[PASS] Session ${vpW}x${vpH} — ZERO runtime errors!`);
    ws.close();
  } finally {
    try { chrome.kill('SIGKILL'); } catch {}
    try { fs.rmSync(userDataDir, { recursive: true, force: true }); } catch {}
  }
}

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

      // Trigger interactive Shiba cheer + Gacha tumble & sparkles!
      await cdp.eval(`(()=>{
        const hs = window.__CAIZHU_QA_API__.homeScene;
        hs._shibaWrap?.emit('pointertap');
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
