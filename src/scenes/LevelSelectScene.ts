import * as PIXI from 'pixi.js';
import { Game } from '@/core/Game';
import { SceneManager, type Scene } from '@/core/SceneManager';
import { TweenManager, Ease } from '@/core/TweenManager';
import { Platform } from '@/core/PlatformService';
import { LevelManager } from '@/managers/LevelManager';
import { WorkshopManager } from '@/managers/WorkshopManager';
import { WorkshopOverlay } from '@/ui/WorkshopOverlay';
import { getLevelDef, TOTAL_LEVELS } from '@/config/LevelConfig';
import { createBgSprite } from '@/utils/bgHelper';
import { addImageSprite, loadImageTexture } from '@/utils/imageTexture';
import { AudioManager } from '@/core/AudioManager';
import { AUDIO_ASSETS, AUDIO_VOLUME } from '@/config/AudioConfig';
import { analytics } from '@/analytics';

const NODE_SIZE = 64;
const CURRENT_NODE_SIZE = 76;
const STAR_SIZE = 32;
const LEVELS_PER_PAGE = 15;
const ENABLE_LEVEL_NODE_EDITOR = false;

const PAGE_POINTS: readonly { x: number; y: number }[] = [
  { x: 0.115, y: 0.889 },
  { x: 0.324, y: 0.820 },
  { x: 0.605, y: 0.800 },
  { x: 0.892, y: 0.757 },
  { x: 0.791, y: 0.648 },
  { x: 0.469, y: 0.624 },
  { x: 0.179, y: 0.602 },
  { x: 0.256, y: 0.496 },
  { x: 0.543, y: 0.483 },
  { x: 0.765, y: 0.453 },
  { x: 0.662, y: 0.390 },
  { x: 0.396, y: 0.368 },
  { x: 0.135, y: 0.333 },
  { x: 0.335, y: 0.269 },
  { x: 0.610, y: 0.240 },
];

export class LevelSelectScene implements Scene {
  readonly name = 'levelSelect';
  readonly container = new PIXI.Container();
  private _page = 0;
  private _manualPaging = false;
  private _draggingCell: PIXI.Container | null = null;
  private _dragStart = { x: 0, y: 0 };
  private _dragCellStart = { x: 0, y: 0 };
  private _editableCells: PIXI.Container[] = [];
  private _nativeTouchBound = false;
  private _workshopOverlay: WorkshopOverlay | null = null;
  private _workshopBtn: PIXI.Container | null = null;

  onEnter(): void {
    this.container.removeChildren();
    AudioManager.playBGM(AUDIO_ASSETS.bgmLevel, AUDIO_VOLUME.bgmLevel);
    this._unbindNativeEditorTouch();
    this._editableCells = [];
    this.container.eventMode = 'static';
    this.container.hitArea = new PIXI.Rectangle(0, 0, Game.logicWidth, Game.logicHeight);
    const W = Game.logicWidth;
    const H = Game.logicHeight;

    const bg = createBgSprite('subpkg_level/images/level_select_bg.jpg', W, H, 0x2AC6E9);
    this.container.addChild(bg);

    const backBtn = this._createBackButton();
    backBtn.x = 24;
    backBtn.y = Game.safeTop + 22;
    this.container.addChild(backBtn);

    this._createTitlePanel(W / 2, Game.safeTop + 12);
    this._createStarCounter(W - 156, Game.safeTop + 98);
    this._createWorkshopButton(24, Game.safeTop + 98);

    // 老闯关玩家首次进入 2.0 发放焕新大礼
    if (LevelManager.consumeV2MigrationNotice()) {
      WorkshopManager.grantV2MigrationGift();
      Platform.showToast('🎉 闯关 2.0 升级！赠 500 匠心币 + 道具各×2', 'success');
    }

    const totalPages = Math.max(1, Math.ceil(TOTAL_LEVELS / LEVELS_PER_PAGE));
    if (!this._manualPaging) {
      this._page = Math.min(totalPages - 1, Math.max(0, Math.floor((LevelManager.maxUnlocked - 1) / LEVELS_PER_PAGE)));
    } else {
      this._page = Math.min(totalPages - 1, Math.max(0, this._page));
      this._manualPaging = false;
    }

    const pageStart = this._page * LEVELS_PER_PAGE;
    const pageEnd = Math.min(pageStart + LEVELS_PER_PAGE, TOTAL_LEVELS);
    for (let i = pageStart; i < pageEnd; i++) {
      const point = PAGE_POINTS[i - pageStart] ?? PAGE_POINTS[PAGE_POINTS.length - 1];
      const cell = this._createLevelCell(i + 1, W * point.x, H * point.y, i - pageStart);
      (cell as any).__levelId = i + 1;
      this._editableCells.push(cell);
      this.container.addChild(cell);
    }

    this._createPageButtons(W, H);
    this._createChapterPagerBar(W, H, totalPages, pageStart + 1, pageEnd);
    this._workshopOverlay = new WorkshopOverlay(() => {
      this._refreshWorkshopButton();
    });
    this.container.addChild(this._workshopOverlay);
    if (ENABLE_LEVEL_NODE_EDITOR) {
      this._bindNativeEditorTouch();
    }
  }

  private _createWorkshopButton(x: number, y: number): void {
    const btn = new PIXI.Container();
    btn.x = x;
    btn.y = y;
    btn.eventMode = 'static';
    btn.cursor = 'pointer';
    btn.hitArea = new PIXI.RoundedRectangle(0, 0, 178, 48, 16);
    btn.on('pointerdown', () => {
      AudioManager.play('button');
      analytics.track('workshop_open', {
        source: 'level_select',
        coins: WorkshopManager.coins,
        unlocked: WorkshopManager.unlockedCount,
      });
      this._workshopOverlay?.show();
    });
    this._workshopBtn = btn;
    this.container.addChild(btn);
    this._refreshWorkshopButton();
  }

  private _refreshWorkshopButton(): void {
    const btn = this._workshopBtn;
    if (!btn) return;
    btn.removeChildren();

    const canBuy = WorkshopManager.canAffordAnyLocked();
    const imgHolder = new PIXI.Container();
    btn.addChild(imgHolder);
    addImageSprite(imgHolder, 'subpkg_assets/images/btn_workshop_pill.png', (sprite) => {
      sprite.anchor.set(0, 0.5);
      sprite.x = 0;
      sprite.y = 26;
      sprite.width = 188;
      sprite.height = 64;
    });

    const text = new PIXI.Text(`手链屋 · ${WorkshopManager.coins}币`, new PIXI.TextStyle({
      fontSize: 19,
      fill: 0xFFFFFF,
      stroke: 0x3B0764,
      strokeThickness: 4,
      fontWeight: 'bold',
      fontFamily: 'PingFang SC, Microsoft YaHei, Arial',
    }));
    text.anchor.set(0.5, 0.5);
    text.x = 94;
    text.y = 26;
    btn.addChild(text);

    if (canBuy) {
      const dot = new PIXI.Graphics();
      dot.lineStyle(2, 0xFFFFFF, 0.95);
      dot.beginFill(0xEF4444, 1);
      dot.drawCircle(178, 4, 8.5);
      dot.endFill();
      btn.addChild(dot);
    }
  }

  onExit(): void {
    this._workshopOverlay?.hide();
    this._unbindNativeEditorTouch();
  }

  private _createTitlePanel(x: number, y: number): void {
    const panel = new PIXI.Container();
    panel.x = x;
    panel.y = y;

    addImageSprite(panel, 'subpkg_level/images/level_select_title.png', (sprite) => {
      sprite.anchor.set(0.5, 0);
      sprite.width = 420;
      sprite.height = 150;
    });
    this.container.addChild(panel);
  }

  private _createStarCounter(x: number, y: number): void {
    const counter = new PIXI.Container();
    counter.x = x;
    counter.y = y;

    const bg = new PIXI.Graphics();
    bg.beginFill(0x186AC0, 0.82);
    bg.drawRoundedRect(0, 0, 128, 48, 14);
    bg.endFill();
    bg.lineStyle(3, 0x7FE8FF, 0.9);
    bg.drawRoundedRect(0, 0, 128, 48, 14);
    counter.addChild(bg);

    addImageSprite(counter, 'subpkg_level/images/level_select_star.png', (sprite) => {
      sprite.anchor.set(0.5, 0.5);
      sprite.width = 38;
      sprite.height = 38;
      sprite.x = 26;
      sprite.y = 24;
    });

    const text = new PIXI.Text(String(LevelManager.getTotalStars()), new PIXI.TextStyle({
      fontSize: 24,
      fill: 0xFFFFFF,
      stroke: 0x18477E,
      strokeThickness: 4,
      fontWeight: 'bold',
      fontFamily: 'Arial',
    }));
    text.anchor.set(0, 0.5);
    text.x = 52;
    text.y = 25;
    counter.addChild(text);
    this.container.addChild(counter);
  }

  private _createPageButtons(W: number, H: number): void {
    const totalPages = Math.ceil(TOTAL_LEVELS / LEVELS_PER_PAGE);
    if (this._page < totalPages - 1) {
      const next = this._createPageButton('next');
      next.x = W - 108;
      next.y = H * 0.52;
      this.container.addChild(next);
    }

    if (this._page > 0) {
      const prev = this._createPageButton('prev');
      prev.x = 20;
      prev.y = H * 0.52;
      this.container.addChild(prev);
    }
  }

  private _createPageButton(direction: 'prev' | 'next'): PIXI.Container {
    const btn = new PIXI.Container();
    btn.eventMode = 'static';
    btn.cursor = 'pointer';
    btn.hitArea = new PIXI.Circle(43, 43, 43);

    addImageSprite(btn, direction === 'next' ? 'subpkg_level/images/level_page_next.png' : 'subpkg_level/images/level_page_prev.png', (sprite) => {
      sprite.width = 86;
      sprite.height = 86;
    });

    btn.on('pointerdown', () => {
      AudioManager.play('button');
      this._manualPaging = true;
      this._page += direction === 'next' ? 1 : -1;
      this.onEnter();
    });

    return btn;
  }

  /** Bright 2D chapter + page-dot navigator bar at the bottom of the map (supports 8 pages / 120 levels) */
  private _createChapterPagerBar(W: number, H: number, totalPages: number, startId: number, endId: number): void {
    const bar = new PIXI.Container();
    const barW = Math.min(460, W - 190);
    const barH = 62;
    bar.x = Math.round(W * 0.54);
    bar.y = Math.min(H - 42, Math.round(H * 0.945));

    // Soft pastel creamy-white & sky-blue 2D capsule matching v3 UI palette
    const bg = new PIXI.Graphics();
    bg.beginFill(0x0E7490, 0.22);
    bg.drawRoundedRect(-barW / 2, -barH / 2 + 4, barW, barH, 24);
    bg.endFill();
    bg.lineStyle(3.5, 0xFFFFFF, 0.98);
    bg.beginFill(0xE0F7FA, 0.95);
    bg.drawRoundedRect(-barW / 2, -barH / 2, barW, barH, 24);
    bg.endFill();
    bg.lineStyle(2, 0x38BDF8, 0.9);
    bg.drawRoundedRect(-barW / 2 + 3, -barH / 2 + 3, barW - 6, barH - 6, 21);
    bar.addChild(bg);

    const firstDef = getLevelDef(startId);
    const lastDef = getLevelDef(endId);
    const chapterLabel = firstDef && lastDef && firstDef.chapter !== lastDef.chapter
      ? `${firstDef.chapter} · ${lastDef.chapter}`
      : (firstDef?.chapter ?? `第 ${this._page + 1} 章`);

    const titleTxt = new PIXI.Text(`${chapterLabel}  (${startId}-${endId}关 · ${this._page + 1}/${totalPages})`, new PIXI.TextStyle({
      fontSize: 18,
      fill: 0x0C4A6E,
      stroke: 0xFFFFFF,
      strokeThickness: 3,
      fontWeight: 'bold',
      fontFamily: 'PingFang SC, Microsoft YaHei, Arial',
    }));
    titleTxt.anchor.set(0.5, 0.5);
    titleTxt.y = -11;
    bar.addChild(titleTxt);

    // Interactive page jump dots
    const dotSpacing = Math.min(34, Math.floor((barW - 64) / Math.max(1, totalPages - 1)));
    const dotsStartX = -((totalPages - 1) * dotSpacing) / 2;
    for (let p = 0; p < totalPages; p++) {
      const isActive = p === this._page;
      const pageFirstId = p * LEVELS_PER_PAGE + 1;
      const pageUnlocked = LevelManager.isUnlocked(pageFirstId);

      const dotBtn = new PIXI.Container();
      dotBtn.x = dotsStartX + p * dotSpacing;
      dotBtn.y = 14;
      dotBtn.eventMode = 'static';
      dotBtn.cursor = 'pointer';
      dotBtn.hitArea = new PIXI.Circle(0, 0, 15);

      const dot = new PIXI.Graphics();
      if (isActive) {
        dot.lineStyle(2, 0xFFFFFF, 1);
        dot.beginFill(0x0284C7, 1);
        dot.drawRoundedRect(-11, -5.5, 22, 11, 5.5);
        dot.endFill();
      } else {
        dot.lineStyle(1.5, 0xFFFFFF, 0.9);
        dot.beginFill(pageUnlocked ? 0x38BDF8 : 0x94A3B8, pageUnlocked ? 0.88 : 0.6);
        dot.drawCircle(0, 0, 5.5);
        dot.endFill();
      }
      dotBtn.addChild(dot);

      dotBtn.on('pointerdown', () => {
        if (p === this._page) return;
        AudioManager.play('button');
        this._manualPaging = true;
        this._page = p;
        this.onEnter();
      });
      bar.addChild(dotBtn);
    }

    this.container.addChild(bar);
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
      ? 'subpkg_level/images/level_node_locked.png'
      : isNext ? 'subpkg_level/images/level_node_current.png' : 'subpkg_level/images/level_node_completed.png';

    loadImageTexture(assetPath).then((texture) => {
      if (!texture || cell.destroyed) return;
      const sprite = new PIXI.Sprite(texture);
      sprite.anchor.set(0.5, 0.5);
      sprite.width = size;
      sprite.height = size;
      cell.addChildAt(sprite, 0);
    });

    if (unlocked) {
      const numText = new PIXI.Text(String(levelId), new PIXI.TextStyle({
        fontSize: levelId >= 100 ? (isNext ? 26 : 22) : (isNext ? 34 : 30),
        fill: 0xFFFFFF,
        stroke: isNext ? 0x9B6500 : 0x0962A8,
        strokeThickness: levelId >= 100 ? 4 : 5,
        fontWeight: 'bold',
        fontFamily: 'Arial',
      }));
      numText.anchor.set(0.5, 0.5);
      numText.y = -2;
      cell.addChild(numText);

      for (let s = 0; s < 3; s++) {
        const starHolder = new PIXI.Container();
        starHolder.x = (s - 1) * (STAR_SIZE * 0.62);
        starHolder.y = size * 0.62;
        starHolder.alpha = s < stars ? 1 : 0.25;
        addImageSprite(starHolder, 'subpkg_level/images/level_select_star.png', (sprite) => {
          sprite.anchor.set(0.5, 0.5);
          sprite.width = STAR_SIZE;
          sprite.height = STAR_SIZE;
        });
        cell.addChild(starHolder);
      }

      cell.eventMode = 'static';
      cell.cursor = 'pointer';
      cell.hitArea = new PIXI.Circle(0, 0, size * 0.75);
      cell.on('pointerdown', (event) => {
        if (ENABLE_LEVEL_NODE_EDITOR) {
          this._startDrag(cell, event);
          return;
        }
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
      const numText = new PIXI.Text(String(levelId), new PIXI.TextStyle({
        fontSize: levelId >= 100 ? 21 : 28,
        fill: 0xF9FAFB,
        stroke: 0x6B7280,
        strokeThickness: 4,
        fontWeight: 'bold',
        fontFamily: 'Arial',
      }));
      numText.anchor.set(0.5, 0.5);
      numText.y = -2;
      cell.addChild(numText);
      this._drawLock(cell, size);
      if (ENABLE_LEVEL_NODE_EDITOR) {
        cell.eventMode = 'static';
        cell.cursor = 'grab';
        cell.hitArea = new PIXI.Circle(0, 0, size * 0.75);
        cell.on('pointerdown', (event) => this._startDrag(cell, event));
      }
    }

    // Tiny golden crown badge on every chapter-finale Boss node (Lv.15, 30, 45, ..., 120)
    if (levelId % LEVELS_PER_PAGE === 0) {
      const crown = new PIXI.Graphics();
      crown.lineStyle(2, 0x92400E, 0.95);
      crown.beginFill(0xFACC15, 1);
      crown.moveTo(-13, 4);
      crown.lineTo(-15, -7);
      crown.lineTo(-6, -1);
      crown.lineTo(0, -10);
      crown.lineTo(6, -1);
      crown.lineTo(15, -7);
      crown.lineTo(13, 4);
      crown.closePath();
      crown.endFill();
      crown.y = -size * 0.52;
      cell.addChild(crown);
    }

    cell.alpha = 0;
    cell.scale.set(0.85);
    TweenManager.to({ target: cell, props: { alpha: 1 }, duration: 0.3, delay: index * 0.025 });
    TweenManager.to({ target: cell.scale, props: { x: 1, y: 1 }, duration: 0.3, delay: index * 0.025, ease: Ease.easeOutBack });

    return cell;
  }

  private _startDrag(cell: PIXI.Container, event: PIXI.FederatedPointerEvent): void {
    event.stopPropagation();
    this._draggingCell = cell;
    this._dragStart = { x: event.global.x, y: event.global.y };
    this._dragCellStart = { x: cell.x, y: cell.y };
    cell.cursor = 'grabbing';
    cell.zIndex = 1000;
    this.container.sortableChildren = true;
    const stage = Game.stage ?? this.container;
    stage.eventMode = 'static';
    stage.hitArea = new PIXI.Rectangle(0, 0, Game.logicWidth, Game.logicHeight);
    stage.on('pointermove', this._onDragMove);
    stage.on('pointerup', this._onDragEnd);
    stage.on('pointerupoutside', this._onDragEnd);
  }

  private _onDragMove = (event: PIXI.FederatedPointerEvent): void => {
    if (!this._draggingCell) return;
    this._draggingCell.x = this._dragCellStart.x + event.global.x - this._dragStart.x;
    this._draggingCell.y = this._dragCellStart.y + event.global.y - this._dragStart.y;
  };

  private _onDragEnd = (): void => {
    if (!this._draggingCell) return;
    const cell = this._draggingCell;
    cell.cursor = 'grab';
    const levelId = (cell as any).__levelId as number;
    console.log(
      `[LevelNodeEditor] level ${levelId}: { x: ${(cell.x / Game.logicWidth).toFixed(3)}, y: ${(cell.y / Game.logicHeight).toFixed(3)} }`,
    );
    this._draggingCell = null;
    const stage = Game.stage ?? this.container;
    stage.off('pointermove', this._onDragMove);
    stage.off('pointerup', this._onDragEnd);
    stage.off('pointerupoutside', this._onDragEnd);
  };

  private _bindNativeEditorTouch(): void {
    const api = Platform.api;
    if (this._nativeTouchBound || !api?.onTouchStart || !api?.onTouchMove || !api?.onTouchEnd) return;
    api.onTouchStart(this._onNativeTouchStart);
    api.onTouchMove(this._onNativeTouchMove);
    api.onTouchEnd(this._onNativeTouchEnd);
    api.onTouchCancel?.(this._onNativeTouchEnd);
    this._nativeTouchBound = true;
    console.log('[LevelNodeEditor] native touch editor enabled');
  }

  private _unbindNativeEditorTouch(): void {
    const api = Platform.api;
    if (!this._nativeTouchBound || !api) return;
    api.offTouchStart?.(this._onNativeTouchStart);
    api.offTouchMove?.(this._onNativeTouchMove);
    api.offTouchEnd?.(this._onNativeTouchEnd);
    api.offTouchCancel?.(this._onNativeTouchEnd);
    this._nativeTouchBound = false;
  }

  private _onNativeTouchStart = (event: any): void => {
    const pos = this._nativeTouchToLogic(event);
    if (!pos) return;

    const cell = this._findCellAt(pos.x, pos.y);
    if (!cell) return;

    this._draggingCell = cell;
    this._dragStart = pos;
    this._dragCellStart = { x: cell.x, y: cell.y };
    cell.zIndex = 1000;
    this.container.sortableChildren = true;
    console.log(`[LevelNodeEditor] drag start level ${(cell as any).__levelId}`);
  };

  private _onNativeTouchMove = (event: any): void => {
    if (!this._draggingCell) return;
    const pos = this._nativeTouchToLogic(event);
    if (!pos) return;
    this._draggingCell.x = this._dragCellStart.x + pos.x - this._dragStart.x;
    this._draggingCell.y = this._dragCellStart.y + pos.y - this._dragStart.y;
  };

  private _onNativeTouchEnd = (): void => {
    if (!this._draggingCell) return;
    const cell = this._draggingCell;
    const levelId = (cell as any).__levelId as number;
    console.log(
      `[LevelNodeEditor] level ${levelId}: { x: ${(cell.x / Game.logicWidth).toFixed(3)}, y: ${(cell.y / Game.logicHeight).toFixed(3)} }`,
    );
    this._draggingCell = null;
  };

  private _nativeTouchToLogic(event: any): { x: number; y: number } | null {
    const touch = event?.touches?.[0] ?? event?.changedTouches?.[0];
    if (!touch) return null;
    return {
      x: (touch.clientX / Game.screenWidth) * Game.logicWidth,
      y: (touch.clientY / Game.screenHeight) * Game.logicHeight,
    };
  }

  private _findCellAt(x: number, y: number): PIXI.Container | null {
    let best: PIXI.Container | null = null;
    let bestDist = Number.POSITIVE_INFINITY;
    for (const cell of this._editableCells) {
      const dx = cell.x - x;
      const dy = cell.y - y;
      const dist = Math.sqrt(dx * dx + dy * dy);
      if (dist < bestDist) {
        best = cell;
        bestDist = dist;
      }
    }
    return bestDist <= 70 ? best : null;
  }

  /** Refined mini corner lock badge so level numbers remain 100% crisp and legible */
  private _drawLock(parent: PIXI.Container, nodeSize: number): void {
    const lock = new PIXI.Container();
    lock.x = nodeSize * 0.36;
    lock.y = nodeSize * 0.34;

    const g = new PIXI.Graphics();
    // Circular slate-gold badge backdrop
    g.lineStyle(2.5, 0xE2E8F0, 0.95);
    g.beginFill(0x334155, 0.95);
    g.drawCircle(0, 0, 15);
    g.endFill();

    // Mini shackle + lock body
    g.lineStyle(2.5, 0xF8FAFC, 1);
    g.arc(0, -3, 4.5, Math.PI, Math.PI * 2);
    g.lineStyle(0);
    g.beginFill(0xF8FAFC, 1);
    g.drawRoundedRect(-6.5, -2, 13, 10, 2.5);
    g.endFill();
    g.beginFill(0x334155, 1);
    g.drawCircle(0, 2.5, 1.8);
    g.endFill();

    lock.addChild(g);
    parent.addChild(lock);
  }

  private _createBackButton(): PIXI.Container {
    const btn = new PIXI.Container();
    btn.eventMode = 'static';
    btn.cursor = 'pointer';

    addImageSprite(btn, 'subpkg_assets/images/classic_back_button.png', (sprite) => {
      sprite.width = 74;
      sprite.height = 74;
    });
    btn.hitArea = new PIXI.Circle(37, 37, 37);

    btn.on('pointerdown', () => {
      AudioManager.play('button');
      SceneManager.switchTo('home');
    });
    return btn;
  }
}
