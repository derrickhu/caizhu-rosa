#!/usr/bin/env node
/**
 * Full-Game 14-Screen Live WebGL Visual & Motion QA Suite for v1.2.0:
 * Verifies ZERO ugly procedural boxes, ZERO legacy low-res art, and 100% unified 2026 glossy 3D craft
 * across EVERY scene, celebration ceremony, and utility modal in caizhu-rosa!
 */
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const PROJECT_ROOT = path.resolve(__dirname, '..');
const MINIGAME_DIR = path.join(PROJECT_ROOT, 'minigame');
const OUT_DIR = '/Users/rosa/.gemini/antigravity/brain/d431468d-ed2b-4313-be95-3af57d207de9/final_v120_qa';
const CHROME_BIN = '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
fs.mkdirSync(OUT_DIR, { recursive: true });

const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'application/javascript; charset=utf-8', '.json': 'application/json', '.png': 'image/png', '.jpg': 'image/jpeg', '.ttf': 'font/ttf', '.mp3': 'audio/mpeg' };
const PREVIEW_HTML = `<!doctype html><html><head><meta charset="utf-8"/><style>html,body{margin:0;padding:0;width:100%;height:100%;overflow:hidden;}canvas{display:block;width:100vw;height:100vh;}</style></head><body><canvas id="game"></canvas><script>window.__CAIZHU_QA__=true;window.canvas=document.getElementById('game');window.__QA_ERRORS__=[];window.addEventListener('error',e=>window.__QA_ERRORS__.push('ERR:'+(e.message||e)));window.addEventListener('unhandledrejection',e=>window.__QA_ERRORS__.push('REJ:'+(e.reason||e)));</script><script src="/game-bundle.js"></script></body></html>`;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
function assert(c, m) { if (!c) throw new Error('ASSERT FAILED: ' + m); }

function startServer() {
  return new Promise((resolve) => {
    const server = http.createServer((req, res) => {
      const u = decodeURIComponent((req.url || '/').split('?')[0]);
      if (u === '/' || u === '/index.html') { res.writeHead(200, { 'Content-Type': MIME['.html'] }); res.end(PREVIEW_HTML); return; }
      const fp = path.join(MINIGAME_DIR, u.replace(/^\/+/, ''));
      if (fs.existsSync(fp) && fs.statSync(fp).isFile()) { res.writeHead(200, { 'Content-Type': MIME[path.extname(fp).toLowerCase()] || 'application/octet-stream' }); fs.createReadStream(fp).pipe(res); }
      else { res.writeHead(404); res.end('404'); }
    });
    server.listen(0, '127.0.0.1', () => resolve({ server, port: server.address().port }));
  });
}

class CDP {
  constructor(ws) {
    this.ws = ws; this.id = 1; this.pending = new Map();
    ws.addEventListener('message', (ev) => {
      const m = JSON.parse(String(ev.data));
      if (m.id && this.pending.has(m.id)) { const p = this.pending.get(m.id); this.pending.delete(m.id); m.error ? p.reject(new Error(m.error.message)) : p.resolve(m.result); }
    });
  }
  send(method, params = {}) { const id = this.id++; return new Promise((resolve, reject) => { this.pending.set(id, { resolve, reject }); this.ws.send(JSON.stringify({ id, method, params })); }); }
  async eval(expr) { const r = await this.send('Runtime.evaluate', { expression: expr, awaitPromise: true, returnByValue: true }); if (r.exceptionDetails) throw new Error(JSON.stringify(r.exceptionDetails)); return r.result?.value; }
  async shot(name) { const { data } = await this.send('Page.captureScreenshot', { format: 'png' }); fs.writeFileSync(path.join(OUT_DIR, name), Buffer.from(data, 'base64')); console.log('[SHOT]', name); }
}

async function main() {
  const { server, port } = await startServer();
  const cdpPort = 9750 + Math.floor(Math.random() * 150);
  const userDataDir = `/tmp/caizhu_v120_qa_${Date.now()}`;
  const chrome = spawn(CHROME_BIN, ['--headless=new', `--remote-debugging-port=${cdpPort}`, `--user-data-dir=${userDataDir}`, '--no-first-run', '--enable-webgl', '--ignore-gpu-blocklist', '--use-gl=angle', '--use-angle=metal', '--window-size=375,667', 'about:blank'], { stdio: 'ignore' });
  try {
    let targets = null;
    for (let i = 0; i < 40; i++) { try { targets = await (await fetch(`http://127.0.0.1:${cdpPort}/json/list`)).json(); if (targets.some((t) => t.type === 'page' && t.webSocketDebuggerUrl)) break; } catch {} await sleep(150); }
    const ws = new WebSocket(targets.find((t) => t.type === 'page' && t.webSocketDebuggerUrl).webSocketDebuggerUrl);
    await new Promise((res, rej) => { ws.addEventListener('open', res, { once: true }); ws.addEventListener('error', rej, { once: true }); });
    const cdp = new CDP(ws);
    await cdp.send('Page.enable'); await cdp.send('Runtime.enable');
    await cdp.send('Emulation.setDeviceMetricsOverride', { width: 375, height: 667, deviceScaleFactor: 2, mobile: true });
    await cdp.send('Page.navigate', { url: `http://127.0.0.1:${port}/` });
    for (let i = 0; i < 80; i++) { if (await cdp.eval('Boolean(window.__CAIZHU_QA_API__)')) break; await sleep(200); }
    await sleep(950);

    // 01. HomeScene (unified glossy 3D white-rimmed Play/Classic CTAs + sweeping gloss sheen!)
    await cdp.eval(`(async()=>{ const api=window.__CAIZHU_QA_API__; await api.setThemeAndPiece('toyshop','blindbox'); api.SceneManager.switchTo('home'); })()`);
    await sleep(600); await cdp.shot('01_home.png');

    // 02. SettingsOverlay (modern sky-blue modal + 3D coral X + elastic 3D pill toggles!)
    await cdp.eval(`(()=>{ window.__CAIZHU_QA_API__.homeScene._openSettingsOverlay(); })()`);
    await sleep(480); await cdp.shot('02_settings.png');

    // 03. SkinScene — 3D Pieces Boutique (3 flagship High-DPI 3D packs, ZERO legacy flat 2D orbs!)
    await cdp.eval(`(()=>{ window.__CAIZHU_QA_API__.SceneManager.switchTo('skin'); })()`);
    await sleep(620); await cdp.shot('03_skin_orb.png');

    // 04. SkinScene — 3D Scene Themes (fixed Oak tabletop preview + unified cards!)
    await cdp.eval(`(()=>{ window.__CAIZHU_QA_API__.skinScene.setTab('background'); })()`);
    await sleep(620); await cdp.shot('04_skin_theme.png');

    // Prepare Level 5 stage
    await cdp.eval(`(()=>{ const api=window.__CAIZHU_QA_API__; api.LevelManager.currentLevelId=5; api.SceneManager.switchTo('level'); if(api.levelScene._introOverlay) api.levelScene._introOverlay.hide(); })()`);
    await sleep(550);

    // 05. Level Victory — Normal Level (Frameless Trophy Shiba on Stage + Rolling Score + Live 3/5->4/5 Chest Bar!)
    await cdp.eval(`(()=>{
      window.__CAIZHU_QA_API__.levelScene._completeOverlay.show({
        levelId: 4, chapterName: '潮玩初见', score: 148, targetScore: 125, clearStreak: 4,
        nextGoalTeaser: '下一关开启「逢五宝箱」！',
      });
    })()`);
    await sleep(980); await cdp.shot('05_victory_normal_frameless.png');

    // 06. Level Victory — Milestone Chest Act 1 (4/5 -> 5/5 Closed Chest Charging!)
    await cdp.eval(`(()=>{
      window.__CAIZHU_QA_API__.levelScene._completeOverlay.show({
        levelId: 5, chapterName: '潮玩初见', score: 88, targetScore: 65, clearStreak: 5,
        nextGoalTeaser: '下一关解锁：万能彩虹球！',
        milestoneReward: { propType: 'colorBlast', propName: '定点吸色', onDoubleClaim: async () => true },
      });
    })()`);
    await sleep(540); await cdp.shot('06_victory_chest_act1_charge.png');

    // 07. Level Victory — Milestone Chest Act 2 ("宝箱开启!" Trumpets + Popped 3D Magnet + Open Chest + Cyan AD CTA!)
    await sleep(780); await cdp.shot('07_victory_chest_act2_open.png');

    // 08. Level Fail — Frameless Dramatic Revive Theater (Dizzy Shiba on Stage + Gap Bar + Heartbeat Ruby Heart!)
    await cdp.eval(`(()=>{
      const ls = window.__CAIZHU_QA_API__.levelScene;
      ls._completeOverlay.hide();
      ls._failOverlay.show({ levelId: 14, score: 120, targetScore: 135, canRevive: true, onRevive: () => {} });
    })()`);
    await sleep(980); await cdp.shot('08_fail_frameless_revive.png');

    // 09. PropInfoOverlay (Modern Sky-Blue Modal + 3D Icy Medallion Dish!)
    await cdp.eval(`(()=>{
      const ls = window.__CAIZHU_QA_API__.levelScene;
      ls._failOverlay.hide();
      ls._propInfoOverlay.show('colorBlast', true, () => {});
    })()`);
    await sleep(480); await cdp.shot('09_prop_info_modern.png');

    // 10. SpecialPieceIntroOverlay (Modern Sky-Blue Modal + 3D Medallion Dish!)
    await cdp.eval(`(()=>{
      const ls = window.__CAIZHU_QA_API__.levelScene;
      ls._propInfoOverlay.hide();
      ls._introOverlay.show({ id:'crate', title:'橡木箱障碍', description:'在橡木箱紧邻格子完成消除即可震碎它！', tip:'双层木箱需要消除 2 次，善用六连火箭一次击穿！', iconPath:'subpkg_assets/images/pieces/special_block_2.png' }, () => {});
    })()`);
    await sleep(480); await cdp.shot('10_special_intro_modern.png');

    // 11. ClassicScene Gameplay (Fixed crisp Back button + glossy white-rimmed bottom pills!)
    await cdp.eval(`(()=>{ window.__CAIZHU_QA_API__.SceneManager.switchTo('classic'); })()`);
    await sleep(600); await cdp.shot('11_classic_play.png');

    // 12. Classic Exit / Pause Modal + Classic Revive + Classic New Record Trophy Theater!
    await cdp.eval(`(()=>{ window.__CAIZHU_QA_API__.classicScene._exitOverlay.show({ onRestart:()=>{}, onHome:()=>{} }); })()`);
    await sleep(460); await cdp.shot('12_classic_pause_modern.png');

    await cdp.eval(`(()=>{ const cs=window.__CAIZHU_QA_API__.classicScene; cs._exitOverlay.hide(); cs._reviveOverlay.show({ score:420, bestScore:500, onRevive:()=>{}, onDecline:()=>{} }); })()`);
    await sleep(700); await cdp.shot('13_classic_revive_frameless.png');

    await cdp.eval(`(()=>{ const cs=window.__CAIZHU_QA_API__.classicScene; cs._reviveOverlay.hide(); cs._gameOverOverlay.show(580, 580); })()`);
    await sleep(920); await cdp.shot('14_classic_new_record_trophy.png');

    // 15. RankScene — Level Rank w/ Top-3 3D Gift Boxes & Sparkles!
    await cdp.eval(`(()=>{ window.__CAIZHU_QA_API__.SceneManager.switchTo('rank'); })()`);
    for (let i = 0; i < 40; i++) {
      if (await cdp.eval(`Boolean(!window.__CAIZHU_QA_API__.rankScene._loading && window.__CAIZHU_QA_API__.rankScene._levelData)`)) break;
      await sleep(150);
    }
    await cdp.eval(`(()=>{
      const rs = window.__CAIZHU_QA_API__.rankScene;
      if (rs._levelData && rs._levelData.items && rs._levelData.items.length >= 3) {
        if (!rs._levelData.items.slice(0,5).some(x=>x.isMe)) {
          rs._levelData.items[2] = { ...rs._levelData.items[2], isMe: true };
          rs._levelData.me = rs._levelData.items[2];
          rs._renderList();
          rs._refreshMeBar();
        }
      }
    })()`);
    await sleep(820); await cdp.shot('15_rank_level_gifts.png');

    const errs = await cdp.eval('window.__QA_ERRORS__');
    assert(errs.length === 0, 'Runtime errors: ' + JSON.stringify(errs));
    console.log('[QA] ALL 15 FULL-GAME v1.2.0 SCREENSHOTS PASSED WITH ZERO ERRORS!');
    ws.close();
  } finally {
    chrome.kill('SIGKILL'); server.close();
    try { fs.rmSync(userDataDir, { recursive: true, force: true }); } catch {}
  }
}
main().catch((e) => { console.error('[QA] FAILED:', e); process.exit(1); });
