import * as PIXI from 'pixi.js';
import { Game } from '@/core/Game';
import { SceneManager, type Scene } from '@/core/SceneManager';
import { TweenManager, Ease } from '@/core/TweenManager';
import { LevelManager } from '@/managers/LevelManager';
import { TOTAL_LEVELS } from '@/config/LevelConfig';
import { createBgSprite } from '@/utils/bgHelper';
import { loadImageTexture } from '@/utils/imageTexture';
import { getUiIconTexture } from '@/utils/iconLoader';
import { createCandyTextStyle, createCreamTextStyle } from '@/utils/fontLoader';
import { createPillSliceBox, createJellyButton } from '@/ui/NineSliceUi';
import { AudioManager } from '@/core/AudioManager';
import { AUDIO_ASSETS, AUDIO_VOLUME } from '@/config/AudioConfig';
import { analytics } from '@/analytics';

const NODE_SIZE = 74;
const CURRENT_NODE_SIZE = 88;
const STAR_SIZE = 28;
const LEVELS_PER_PAGE = 15;

/** 15 waypoints traced exactly along the sunlit cobblestone S-curve path up to the coastal gazebo pier */
const PAGE_POINTS: readonly { x: number; y: number }[] = [
  { x: 0.13, y: 0.925 },
  { x: 0.32, y: 0.870 },
  { x: 0.54, y: 0.832 },
  { x: 0.74, y: 0.790 },
  { x: 0.77, y: 0.712 },
  { x: 0.58, y: 0.668 },
  { x: 0.37, y: 0.630 },
  { x: 0.24, y: 0.578 },
  { x: 0.39, y: 0.530 },
  { x: 0.59, y: 0.492 },
  { x: 0.67, y: 0.438 },
  { x: 0.53, y: 0.405 },
  { x: 0.40, y: 0.368 },
  { x: 0.49, y: 0.326 },
  { x: 0.61, y: 0.282 },
];

export class LevelSelectScene implements Scene {
  readonly name = 'levelSelect';
  readonly container = new PIXI.Container();
  private _page = 0;

  onEnter(): void {
    this.container.removeChildren();
    AudioManager.playBGM(AUDIO_ASSETS.bgmLevel, AUDIO_VOLUME.bgmLevel);
    this.container.eventMode = 'static';
    this.container.hitArea = new PIXI.Rectangle(0, 0, Game.logicWidth, Game.logicHeight);

    const W = Game.logicWidth;
    const H = Game.logicHeight;

    // Auto-open the page containing the player's latest unlocked level on first visit
    const totalPages = Math.max(1, Math.ceil(TOTAL_LEVELS / LEVELS_PER_PAGE));
    this._page = Math.max(0, Math.min(totalPages - 1, this._page));

    const bg = createBgSprite('subpkg_level/images/level_select_bg.jpg', W, H, 0x6DC5E0);
    this.container.addChild(bg);

    // Top bar: Back button + 3D Teal Ribbon Title + Warm Cream Star Plaque
    const topY = Game.safeTop + 56;

    const backBtn = this._createBackButton();
    backBtn.x = 56;
    backBtn.y = topY;
    this.container.addChild(backBtn);

    this._createTitleRibbon(W / 2, topY, this._page + 1, totalPages);
    this._createStarCounter(W / 2, topY + 62);

    const pageStart = this._page * LEVELS_PER_PAGE;
    const pageEnd = Math.min(pageStart + LEVELS_PER_PAGE, TOTAL_LEVELS);
    for (let i = pageStart; i < pageEnd; i++) {
      const point = PAGE_POINTS[i - pageStart] ?? PAGE_POINTS[PAGE_POINTS.length - 1];
      const cell = this._createLevelCell(i + 1, W * point.x, H * point.y, i - pageStart);
      this.container.addChild(cell);
    }

    this._createPageButtons(W, H, totalPages);
  }

  onExit(): void {
    // Nothing persistent to tear down
  }

  private _createTitleRibbon(cx: number, cy: number, pageNum: number, totalPages: number): void {
    const rw = 340;
    const rh = 72;
    const wrap = new PIXI.Container();
    wrap.x = cx;
    wrap.y = cy;

    const rib = createPillSliceBox('subpkg_assets/images/ui/ribbon_teal_9slice.png', rw, rh, 0x168A90);
    rib.x = -rw / 2;
    rib.y = -rh / 2;
    wrap.addChild(rib);

    const title = new PIXI.Text(
      totalPages > 1 ? `闯关冒险 · 第${pageNum}章` : '闯关冒险',
      createCandyTextStyle({
        fontSize: 30,
        stroke: 0x0C4A56,
        strokeThickness: 6,
        shadowDistance: 2,
      }),
    );
    title.anchor.set(0.5, 0.5);
    title.y = -2;
    wrap.addChild(title);

    this.container.addChild(wrap);
  }

  private _createStarCounter(cx: number, cy: number): void {
    const counter = new PIXI.Container();
    counter.x = cx;
    counter.y = cy;

    const pw = 184;
    const ph = 46;
    const plaque = createPillSliceBox('subpkg_assets/images/ui/hud_plaque_cream.png', pw, ph, 0xFDF6E6);
    plaque.x = -pw / 2;
    plaque.y = -ph / 2;
    counter.addChild(plaque);

    void loadImageTexture('subpkg_assets/images/ui/star_3d_gold.png').then((tex) => {
      if (!tex || counter.destroyed) return;
      const sp = new PIXI.Sprite(tex);
      sp.anchor.set(0.5, 0.5);
      sp.width = 36;
      sp.height = 36;
      sp.x = -pw / 2 + 28;
      sp.y = -1;
      counter.addChild(sp);
    });

    const totalPossible = TOTAL_LEVELS * 3;
    const text = new PIXI.Text(`${LevelManager.getTotalStars()} / ${totalPossible}`, createCreamTextStyle({
      fontSize: 22,
      fill: 0x4A3118,
    }));
    text.anchor.set(0.5, 0.5);
    text.x = 16;
    text.y = 0;
    counter.addChild(text);

    this.container.addChild(counter);
  }

  private _createPageButtons(W: number, H: number, totalPages: number): void {
    const y = H - 72;
    if (this._page > 0) {
      const prev = createJellyButton({
        label: '◀ 上一章',
        variant: 'blue',
        width: 170,
        height: 58,
        fontSize: 22,
        onTap: () => {
          this._page -= 1;
          this.onEnter();
        },
      });
      prev.x = 112;
      prev.y = y;
      this.container.addChild(prev);
    }

    if (this._page < totalPages - 1) {
      const next = createJellyButton({
        label: '下一章 ▶',
        variant: 'gold',
        width: 170,
        height: 58,
        fontSize: 22,
        onTap: () => {
          this._page += 1;
          this.onEnter();
        },
      });
      next.x = W - 112;
      next.y = y;
      this.container.addChild(next);
    }
  }

  private _createLevelCell(levelId: number, x: number, y: number, index: number): PIXI.Container {
    const cell = new PIXI.Container();
    cell.x = x;
    cell.y = y;

    const unlocked = LevelManager.isUnlocked(levelId);
    const stars = LevelManager.getStars(levelId);
    const isNext = levelId === LevelManager.maxUnlocked && stars === 0;
    const size = isNext ? CURRENT_NODE_SIZE : NODE_SIZE;
    const assetPath = !unlocked
      ? 'subpkg_assets/images/ui/level_node_locked.png'
      : isNext
        ? 'subpkg_assets/images/ui/level_node_current.png'
        : 'subpkg_assets/images/ui/level_node_done.png';

    // Grounded contact shadow under the 3D stepping stone node
    const shadow = new PIXI.Graphics();
    shadow.beginFill(0x1E293B, 0.28);
    shadow.drawEllipse(0, size * 0.36, size * 0.44, size * 0.16);
    shadow.endFill();
    cell.addChild(shadow);

    void loadImageTexture(assetPath).then((texture) => {
      if (!texture || cell.destroyed) return;
      const sprite = new PIXI.Sprite(texture);
      sprite.anchor.set(0.5, 0.5);
      sprite.width = size;
      sprite.height = size;
      cell.addChildAt(sprite, 1);
    });

    if (unlocked) {
      const numText = new PIXI.Text(String(levelId), createCandyTextStyle({
        fontSize: isNext ? 34 : 28,
        stroke: isNext ? 0x8A3A00 : 0x0D5417,
        strokeThickness: 5.5,
        shadowDistance: 2,
      }));
      numText.anchor.set(0.5, 0.5);
      numText.y = -3;
      cell.addChild(numText);

      // Mini 3D stars arc underneath node
      for (let s = 0; s < 3; s++) {
        const starPath = s < stars
          ? 'subpkg_assets/images/ui/star_3d_gold.png'
          : 'subpkg_assets/images/ui/star_3d_empty.png';
        const sx = (s - 1) * (STAR_SIZE * 0.78);
        const sy = size * 0.48 + (s === 1 ? 4 : 0);
        void loadImageTexture(starPath).then((tex) => {
          if (!tex || cell.destroyed) return;
          const sp = new PIXI.Sprite(tex);
          sp.anchor.set(0.5, 0.5);
          sp.width = STAR_SIZE;
          sp.height = STAR_SIZE;
          sp.x = sx;
          sp.y = sy;
          cell.addChild(sp);
        });
      }

      cell.eventMode = 'static';
      cell.cursor = 'pointer';
      cell.hitArea = new PIXI.Circle(0, 0, size * 0.64);
      cell.on('pointerdown', () => {
        AudioManager.play('button');
        analytics.track('level_select', {
          mode: 'level',
          level_id: levelId,
          stars,
          max_unlocked: LevelManager.maxUnlocked,
          source: 'level_map',
        });
        LevelManager.currentLevelId = levelId;
        SceneManager.switchTo('level');
      });
    } else {
      const numText = new PIXI.Text(String(levelId), createCandyTextStyle({
        fontSize: 25,
        fill: 0xF1F5F9,
        stroke: 0x475569,
        strokeThickness: 4.5,
        shadowDistance: 1.5,
      }));
      numText.anchor.set(0.5, 0.5);
      numText.y = -2;
      cell.addChild(numText);
      this._drawLock(cell, size);
    }

    cell.alpha = 0;
    cell.scale.set(0.8);
    TweenManager.to({ target: cell, props: { alpha: 1 }, duration: 0.28, delay: index * 0.022 });
    TweenManager.to({ target: cell.scale, props: { x: 1, y: 1 }, duration: 0.3, delay: index * 0.022, ease: Ease.easeOutBack });

    return cell;
  }

  private _drawLock(parent: PIXI.Container, nodeSize: number): void {
    const lock = new PIXI.Container();
    lock.x = nodeSize * 0.34;
    lock.y = nodeSize * 0.30;

    const g = new PIXI.Graphics();
    g.lineStyle(2.5, 0xFFF7E4, 0.95);
    g.beginFill(0x475569, 0.95);
    g.drawCircle(0, 0, 14);
    g.endFill();

    g.lineStyle(2.2, 0xF8FAFC, 1);
    g.arc(0, -3, 4.2, Math.PI, Math.PI * 2);
    g.lineStyle(0);
    g.beginFill(0xF8FAFC, 1);
    g.drawRoundedRect(-6, -2, 12, 9.5, 2.5);
    g.endFill();

    lock.addChild(g);
    parent.addChild(lock);
  }

  private _createBackButton(): PIXI.Container {
    const btn = new PIXI.Container();
    btn.eventMode = 'static';
    btn.cursor = 'pointer';
    btn.hitArea = new PIXI.Circle(0, 0, 38);

    const tex = getUiIconTexture('back');
    if (tex) {
      const sp = new PIXI.Sprite(tex);
      sp.anchor.set(0.5, 0.5);
      sp.width = 68;
      sp.height = 68;
      btn.addChild(sp);
    } else {
      const g = new PIXI.Graphics();
      g.lineStyle(3, 0xFFF7E4, 0.95);
      g.beginFill(0x168A90, 0.96);
      g.drawCircle(0, 0, 30);
      g.endFill();
      btn.addChild(g);
    }

    btn.on('pointerdown', () => {
      AudioManager.play('button');
      SceneManager.switchTo('home');
    });
    return btn;
  }
}
