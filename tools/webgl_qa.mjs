#!/usr/bin/env node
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
  '.json': 'application/json',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.ttf': 'font/ttf',
  '.mp3': 'audio/mpeg',
};

const PREVIEW_HTML = `<!doctype html><html><head><meta charset="utf-8"/><style>html,body{margin:0;padding:0;width:100%;height:100%;overflow:hidden;}canvas{display:block;width:100vw;height:100vh;}</style></head><body><canvas id="game"></canvas><script>window.__CAIZHU_QA__=true;window.canvas=document.getElementById('game');window.__QA_ERRORS__=[];window.addEventListener('error',e=>window.__QA_ERRORS__.push('ERR:'+(e.message||e)));window.addEventListener('unhandledrejection',e=>window.__QA_ERRORS__.push('REJ:'+(e.reason||e)));</script><script src="/game-bundle.js"></script></body></html>`;

export const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

export function startServer() {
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
  constructor(ws, outDir) {
    this.ws = ws;
    this.outDir = outDir;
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
  async tapCss(x, y) {
    await this.send('Input.dispatchMouseEvent', { type: 'mousePressed', x, y, button: 'left', buttons: 1, clickCount: 1 });
    await sleep(40);
    await this.send('Input.dispatchMouseEvent', { type: 'mouseReleased', x, y, button: 'left', buttons: 0, clickCount: 1 });
  }
  async pressCss(x, y) {
    await this.send('Input.dispatchMouseEvent', { type: 'mousePressed', x, y, button: 'left', buttons: 1, clickCount: 1 });
  }
  async moveCss(x, y, buttons = 1) {
    await this.send('Input.dispatchMouseEvent', {
      type: 'mouseMoved',
      x,
      y,
      button: buttons ? 'left' : 'none',
      buttons,
    });
  }
  async releaseCss(x, y) {
    await this.send('Input.dispatchMouseEvent', { type: 'mouseReleased', x, y, button: 'left', buttons: 0, clickCount: 1 });
  }
  async dragHoldCss(x0, y0, x1, y1, steps = 8, stepMs = 22) {
    await this.pressCss(x0, y0);
    await sleep(stepMs);
    for (let i = 1; i <= steps; i++) {
      const t = i / steps;
      await this.moveCss(x0 + (x1 - x0) * t, y0 + (y1 - y0) * t, 1);
      await sleep(stepMs);
    }
  }
  async dragCss(x0, y0, x1, y1, steps = 8, stepMs = 22) {
    await this.dragHoldCss(x0, y0, x1, y1, steps, stepMs);
    await sleep(30);
    await this.releaseCss(x1, y1);
  }
  async shot(name) {
    fs.mkdirSync(this.outDir, { recursive: true });
    const { data } = await this.send('Page.captureScreenshot', { format: 'png' });
    const outPath = path.isAbsolute(name) ? name : path.join(this.outDir, name);
    fs.writeFileSync(outPath, Buffer.from(data, 'base64'));
    console.log('[SHOT]', path.basename(outPath));
  }
}

export async function runSession(port, vpW, vpH, tasksFn, outDir = '/tmp/caizhu_qa_shots') {
  const cdpPort = 9750 + Math.floor(Math.random() * 180);
  const userDataDir = `/tmp/caizhu_qa_${vpW}x${vpH}_${Date.now()}`;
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

  let ws = null;
  try {
    let targets = null;
    for (let i = 0; i < 60; i++) {
      try {
        const resp = await fetch(`http://127.0.0.1:${cdpPort}/json/list`);
        targets = await resp.json();
        if (Array.isArray(targets) && targets.some((t) => t.type === 'page')) break;
      } catch {}
      await sleep(150);
    }
    const page = targets?.find((t) => t.type === 'page');
    if (!page?.webSocketDebuggerUrl) throw new Error('Chrome CDP page target not ready');

    ws = new WebSocket(page.webSocketDebuggerUrl);
    await new Promise((res, rej) => {
      ws.addEventListener('open', res, { once: true });
      ws.addEventListener('error', rej, { once: true });
    });

    const cdp = new CDP(ws, outDir);
    await cdp.send('Page.enable');
    await cdp.send('Emulation.setDeviceMetricsOverride', {
      width: vpW,
      height: vpH,
      deviceScaleFactor: 2,
      mobile: true,
    });
    await cdp.send('Page.navigate', { url: `http://127.0.0.1:${port}/` });

    for (let i = 0; i < 90; i++) {
      const ready = await cdp.eval('Boolean(window.__CAIZHU_QA_API__)').catch(() => false);
      if (ready) break;
      await sleep(200);
    }
    await sleep(600);

    await tasksFn(cdp);

    const errs = await cdp.eval('window.__QA_ERRORS__');
    if (errs && errs.length > 0) {
      throw new Error('Runtime errors detected: ' + JSON.stringify(errs));
    }
  } finally {
    try { ws?.close(); } catch {}
    try { chrome.kill('SIGKILL'); } catch {}
    try { fs.rmSync(userDataDir, { recursive: true, force: true }); } catch {}
  }
}
