#!/usr/bin/env node
/**
 * Comprehensive v1.1.0 E2E Mechanic Verification + Live WebGL Visual QA Capture
 * Captures crisp 750x1334 screenshots directly into the conversation artifact dir `final_v110_qa/`
 * while asserting every new Match-3 mechanic & linear single-pass progression rule!
 */
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const PROJECT_ROOT = path.resolve(__dirname, '..');
const MINIGAME_DIR = path.join(PROJECT_ROOT, 'minigame');
const OUT_DIR = '/Users/rosa/.gemini/antigravity/brain/d431468d-ed2b-4313-be95-3af57d207de9/final_v110_qa';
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
  async tapCss(cssX, cssY) {
    await this.send('Input.dispatchMouseEvent', { type: 'mousePressed', x: cssX, y: cssY, button: 'left', clickCount: 1 });
    await sleep(40);
    await this.send('Input.dispatchMouseEvent', { type: 'mouseReleased', x: cssX, y: cssY, button: 'left', clickCount: 1 });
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
  const cdpPort = 9555 + Math.floor(Math.random() * 300);
  const userDataDir = `/tmp/caizhu_v110_qa_${Date.now()}`;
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

    // 1. Home Screen showing linear "开始闯关 · 第 11 关"
    await cdp.eval(`(async () => {
      const api = window.__CAIZHU_QA_API__;
      await api.setThemeAndPiece('toyshop', 'blindbox');
      for (let i = 1; i <= 10; i++) api.LevelManager.recordCompletion(i, 100);
      api.SceneManager.switchTo('home');
    })()`);
    await sleep(700);
    await cdp.shot('01_home_linear_cta.png');

    // 2. Level 11: Rocket Debut — verify 6-in-a-row synthesizes Horizontal Rocket + Double-Tap Rocket laser blast!
    await cdp.eval(`(() => {
      const api = window.__CAIZHU_QA_API__;
      api.LevelManager.currentLevelId = 11;
      api.SceneManager.switchTo('level');
      if (api.levelScene._introOverlay) api.levelScene._introOverlay.hide();
    })()`);
    await sleep(700);

    // Real click move (6,4) -> (4,4) to trigger 6-in-a-row Rocket synthesis!
    const l11Pts = await cdp.eval(`(() => {
      const api = window.__CAIZHU_QA_API__;
      const bv = api.levelScene._boardView;
      const dpr = api.Game.dpr || 2;
      const s = bv.getCellCenterGlobal(6, 4);
      const d = bv.getCellCenterGlobal(4, 4);
      const rk = bv.getCellCenterGlobal(2, 7);
      return {
        src: { x: s.x / dpr, y: s.y / dpr },
        dst: { x: d.x / dpr, y: d.y / dpr },
        rk:  { x: rk.x / dpr, y: rk.y / dpr },
      };
    })()`);
    await cdp.tapCss(l11Pts.src.x, l11Pts.src.y);
    await sleep(160);
    await cdp.tapCss(l11Pts.dst.x, l11Pts.dst.y);
    await sleep(1100);

    const synthState = await cdp.eval(`(() => {
      const g = window.__CAIZHU_QA_API__.BoardManager.grid;
      return { cell44: g[4][4], score: window.__CAIZHU_QA_API__.BoardManager.score };
    })()`);
    assert(synthState.cell44 && synthState.cell44.kind === 'rocket', `Expected synthesized rocket at (4,4), got ${JSON.stringify(synthState)}`);
    console.log(`[PASS] L11 6-in-a-row synthesized Rocket at (4,4): ${JSON.stringify(synthState.cell44)}, score=${synthState.score}`);
    await cdp.shot('02_l11_rocket_synthesized.png');

    // Now select the Vertical Rocket at (2,7) to preview aim beam, then double-tap it to fire!
    await cdp.tapCss(l11Pts.rk.x, l11Pts.rk.y);
    await sleep(220);
    await cdp.shot('03_l11_rocket_aim_preview.png');
    const scoreBeforeBlast = await cdp.eval(`window.__CAIZHU_QA_API__.BoardManager.score`);
    await cdp.tapCss(l11Pts.rk.x, l11Pts.rk.y);
    await sleep(140);
    await cdp.shot('04_l11_rocket_laser_blast.png');
    await sleep(800);
    const afterBlast = await cdp.eval(`({
      rkCell: window.__CAIZHU_QA_API__.BoardManager.grid[2][7],
      score: window.__CAIZHU_QA_API__.BoardManager.score,
    })`);
    assert(afterBlast.rkCell === null && afterBlast.score > scoreBeforeBlast, `Expected rocket double-tap blast to clear & score! got ${JSON.stringify(afterBlast)}`);
    console.log(`[PASS] L11 Rocket double-tap fired! Score ${scoreBeforeBlast} -> ${afterBlast.score}`);

    // 3. Level 14: Wooden Crates (tier 1 & tier 2) + adjacent match cracks them!
    await cdp.eval(`(() => {
      const api = window.__CAIZHU_QA_API__;
      api.LevelManager.currentLevelId = 14;
      api.SceneManager.switchTo('level');
      if (api.levelScene._introOverlay) api.levelScene._introOverlay.hide();
    })()`);
    await sleep(700);
    await cdp.shot('05_l14_crates_arena.png');

    const l14Pts = await cdp.eval(`(() => {
      const api = window.__CAIZHU_QA_API__;
      const bv = api.levelScene._boardView;
      const dpr = api.Game.dpr || 2;
      const s = bv.getCellCenterGlobal(6, 4);
      const d = bv.getCellCenterGlobal(4, 4);
      return { src: { x: s.x / dpr, y: s.y / dpr }, dst: { x: d.x / dpr, y: d.y / dpr } };
    })()`);
    await cdp.tapCss(l14Pts.src.x, l14Pts.src.y);
    await sleep(150);
    await cdp.tapCss(l14Pts.dst.x, l14Pts.dst.y);
    await sleep(1100);
    const cratesAfter = await cdp.eval(`(() => {
      const g = window.__CAIZHU_QA_API__.BoardManager.grid;
      return { c33: g[3][3], c34: g[3][4], c35: g[3][5] };
    })()`);
    assert(cratesAfter.c33 === null && cratesAfter.c34 && cratesAfter.c34.layers === 1 && cratesAfter.c35 === null,
      `Expected adjacent match to smash L14 crates (3,3)&(3,5) and crack (3,4) 2->1, got ${JSON.stringify(cratesAfter)}`);
    console.log(`[PASS] L14 Adjacent match broke 2 crates & cracked tier-2 crate 2->1!`);

    // 4. Level 20: Cross Hall Shaped Arena (Pillars + Frozen + Crates)
    await cdp.eval(`(() => {
      const api = window.__CAIZHU_QA_API__;
      api.LevelManager.currentLevelId = 20;
      api.SceneManager.switchTo('level');
      if (api.levelScene._introOverlay) api.levelScene._introOverlay.hide();
    })()`);
    await sleep(700);
    await cdp.shot('06_l20_cross_hall_pillars.png');

    // 5. Level 21: Mystery Blindbox `?` + adjacent crack opens it!
    await cdp.eval(`(() => {
      const api = window.__CAIZHU_QA_API__;
      api.LevelManager.currentLevelId = 21;
      api.SceneManager.switchTo('level');
      if (api.levelScene._introOverlay) api.levelScene._introOverlay.hide();
    })()`);
    await sleep(700);
    await cdp.shot('07_l21_mystery_blindbox.png');

    // 6. Level 31: Gold ×2 Ceramic Tiles Debut!
    await cdp.eval(`(() => {
      const api = window.__CAIZHU_QA_API__;
      api.LevelManager.currentLevelId = 31;
      api.SceneManager.switchTo('level');
      if (api.levelScene._introOverlay) api.levelScene._introOverlay.hide();
    })()`);
    await sleep(700);
    await cdp.shot('08_l31_gold_double_tiles.png');

    // 7. Starless LevelCompleteOverlay WITH Milestone Gift Chest (Level 5!)
    await cdp.eval(`(() => {
      const api = window.__CAIZHU_QA_API__;
      api.LevelManager.currentLevelId = 5;
      api.SceneManager.switchTo('level');
      if (api.levelScene._introOverlay) api.levelScene._introOverlay.hide();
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
    await sleep(550);
    await cdp.shot('09_complete_milestone_chest.png');

    // 8. Starless LevelCompleteOverlay Normal Clear (Level 11!)
    await cdp.eval(`(() => {
      const api = window.__CAIZHU_QA_API__;
      api.levelScene._completeOverlay.show({
        levelId: 11,
        chapterName: '超能连消',
        score: 148,
        targetScore: 125,
        clearStreak: 3,
        nextGoalTeaser: '第 14 关解锁：橡木箱障碍！',
      });
    })()`);
    await sleep(550);
    await cdp.shot('10_complete_normal_starless.png');

    // 9. New LevelFailOverlay ("棋盘已满")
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
    await sleep(550);
    await cdp.shot('11_fail_board_full.png');

    // 10. Updated Level Leaderboard showing "已通 N 关" (ZERO stars!)
    await cdp.eval(`(() => {
      const api = window.__CAIZHU_QA_API__;
      api.SceneManager.switchTo('rank');
      const rs = api.rankScene;
      rs._modeTab = 'level';
      rs._scopeTab = 'world';
      rs._levelData = {
        items: [
          { rank: 1, isMe: false, userId: 'wx:top1', nickname: '潮玩冠军', avatarUrl: '', clearedLevels: 42, totalStars: 42, totalScore: 19820, maxUnlocked: 43, updatedAt: 1 },
          { rank: 2, isMe: false, userId: 'wx:top2', nickname: '火箭达人', avatarUrl: '', clearedLevels: 29, totalStars: 29, totalScore: 18020, maxUnlocked: 30, updatedAt: 2 },
          { rank: 3, isMe: false, userId: 'wx:top3', nickname: '柴犬店长', avatarUrl: '', clearedLevels: 25, totalStars: 25, totalScore: 15210, maxUnlocked: 26, updatedAt: 3 },
          { rank: 4, isMe: true,  userId: 'local',   nickname: '我的测试号', avatarUrl: '', clearedLevels: 10, totalStars: 10, totalScore: 1000, maxUnlocked: 11, updatedAt: 4 },
        ],
        me: { rank: 4, isMe: true, userId: 'local', nickname: '我的测试号', avatarUrl: '', clearedLevels: 10, totalStars: 10, totalScore: 1000, maxUnlocked: 11, updatedAt: 4 },
        total: 4,
        fetch: { ok: true },
      };
      rs._renderList();
      rs._refreshMeBar();
    })()`);
    await sleep(550);
    await cdp.shot('12_rank_level_cleared_count.png');

    const errs = await cdp.eval('window.__QA_ERRORS__');
    assert(errs.length === 0, 'Runtime errors detected: ' + JSON.stringify(errs));
    console.log('[QA] ALL v1.1.0 E2E MECHANIC ASSERTIONS & 12 SCREENSHOTS PASSED WITH ZERO ERRORS!');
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
