import * as PIXI from 'pixi.js';
import { BOARD_SIZE, CELL_GAP, BALL_PALETTE, computeBoardLayout } from '@/config/GameConfig';
import { BallSprite } from './BallSprite';
import { BoardManager, type ChangedPiece, type NewBall, type PropClearResult, type RocketBeam } from '@/managers/BoardManager';
import { EventBus } from '@/core/EventBus';
import { TweenManager, Ease } from '@/core/TweenManager';
import { Game } from '@/core/Game';
import { findBlockagePreview, type Point } from '@/systems/PathFinder';
import { BoardRoutePreview } from './BoardRoutePreview';
import { loadImageTexture } from '@/utils/imageTexture';
import { getPieceColor, getPieceDisplayColor, isMovablePiece, isRocketPiece, type Piece } from '@/config/PieceConfig';
import { AudioManager } from '@/core/AudioManager';
import { Platform } from '@/core/PlatformService';
import { SkinManager } from '@/managers/SkinManager';
import { BoardPerspective, toyshopFrame } from '@/utils/boardPerspective';
import { createCandyTextStyle } from '@/utils/fontLoader';

export type BoardInteractionMode = 'normal' | 'crossClear' | 'colorBlast' | 'wildPick';
export type BoardTheme = 'classic' | 'level';
export type BoardTutorialGate = (cell: Point) => boolean;
export type BoardLayoutOptions = { sidePadding?: number; maxCellSize?: number; bottomPadding?: number };
export interface BoardFeedbackHooks {
  getScoreTargetGlobal?: () => PIXI.Point;
  onScoreStarArrived?: (partialTotalScore: number, isFinal: boolean, totalDelta: number) => void;
  getSpawnOriginGlobal?: () => PIXI.Point;
  onSpawnDispense?: () => void;
}

type BoardPoint = { x: number; y: number };

export class BoardView extends PIXI.Container {
  private _cellSize = 72;
  private _boardPixelSize = 0;
  private _ballRadius = 0;
  private _theme: BoardTheme = 'classic';
  private _perspective: BoardPerspective | null = null;
  private _visualTopY = 0;
  private _visualBottomY = 0;

  private _bgGraphics: PIXI.Graphics;
  private _levelBoardArt: PIXI.Container;
  private _goldTileLayer: PIXI.Container;
  private _rocketAimLayer: PIXI.Graphics;
  private _hintLayer: PIXI.Graphics;
  private _dangerFrame: PIXI.Graphics;
  private _dangerActive = false;
  private _dangerClock = 0;
  private _idleClock = 0;
  private _hintClock = 0;
  private _hintActive = false;
  private _hintFrom: Point | null = null;
  private _hintTo: Point | null = null;
  private _routePreview: BoardRoutePreview;
  private _ballContainer: PIXI.Container;
  private _overlayContainer: PIXI.Container;
  private _balls: (BallSprite | null)[][] = [];
  private _selectedPos: Point | null = null;
  private _isAnimating = false;
  private _lastSelectVibrateAt = 0;
  private _activePointerId: number | null = null;
  private _pointerDownCell: Point | null = null;
  private _wasAlreadySelectedOnDown = false;
  private _hasDraggedOutOfDownCell = false;
  private _hoverCell: Point | null = null;
  private _lastHoverFeedbackAt = 0;
  private _lastBlockerShakeKey = '';

  private _interactionMode: BoardInteractionMode = 'normal';
  private _previewMarkers: PIXI.Container[] = [];
  private _tutorialGate: BoardTutorialGate | null = null;
  private _feedbackHooks: BoardFeedbackHooks = {};

  setFeedbackHooks(hooks: BoardFeedbackHooks): void {
    this._feedbackHooks = hooks;
  }

  constructor(theme: BoardTheme = 'classic') {
    super();
    this._theme = theme;

    this._bgGraphics = new PIXI.Graphics();
    this.addChild(this._bgGraphics);

    this._levelBoardArt = new PIXI.Container();
    this.addChild(this._levelBoardArt);

    this._goldTileLayer = new PIXI.Container();
    this.addChild(this._goldTileLayer);

    this._rocketAimLayer = new PIXI.Graphics();
    this.addChild(this._rocketAimLayer);

    this._hintLayer = new PIXI.Graphics();
    this._hintLayer.visible = false;
    this.addChild(this._hintLayer);

    this._dangerFrame = new PIXI.Graphics();
    this._dangerFrame.visible = false;
    this.addChild(this._dangerFrame);

    this._routePreview = new BoardRoutePreview({
      cellCenter: (r, c) => this._cellCenter(r, c),
      cellScale: (r, c) => this._cellDepthScale(r, c),
      cellSize: () => this._cellSize,
      isPerspective: () => this._perspective !== null,
    });
    this.addChild(this._routePreview.floorLayer);

    this._ballContainer = new PIXI.Container();
    this._ballContainer.sortableChildren = true;
    this.addChild(this._ballContainer);

    this.addChild(this._routePreview.topLayer);

    this._overlayContainer = new PIXI.Container();
    this.addChild(this._overlayContainer);

    this._balls = Array.from({ length: BOARD_SIZE }, () =>
      Array(BOARD_SIZE).fill(null)
    );

    this._setupEvents();
  }

  layout(logicWidth: number, logicHeight: number, safeTop: number, opts?: BoardLayoutOptions): void {
    const activeTheme = SkinManager.getSelectedTheme();
    if (activeTheme.id === 'toyshop') {
      // TRUE 2.5D Tabletop Perspective Mode: matches the baked 3D honey-oak wooden tray & 9x9 perspective tiles!
      const frame = toyshopFrame(logicWidth, logicHeight);
      this._perspective = new BoardPerspective(frame.quad, logicWidth, logicHeight, BOARD_SIZE);
      this._cellSize = Math.round(this._perspective.avgCellW);
      this._boardPixelSize = Math.round(this._perspective.avgCellW * BOARD_SIZE);
      this._ballRadius = Math.round(this._perspective.avgCellW * 0.455);
      this._visualTopY = Math.round(frame.y + frame.height * (460 / 1334));
      this._visualBottomY = Math.round(frame.y + frame.height * (1076 / 1334));
      this.x = 0;
      this.y = 0;
      this._bgGraphics.clear();
      this._levelBoardArt.removeChildren();

      // CRITICAL: Because the 3D tray is baked in game_bg.jpg, BoardView MUST define an explicit
      // trapezoid hitArea (plus zero-visible backing poly) so tapping EMPTY tiles reliably fires pointerdown!
      const tl = this._perspective.project(0, 0);
      const tr = this._perspective.project(BOARD_SIZE, 0);
      const br = this._perspective.project(BOARD_SIZE, BOARD_SIZE);
      const bl = this._perspective.project(0, BOARD_SIZE);
      const pad = 14;
      const polyPts = [
        tl.x - pad, tl.y - pad,
        tr.x + pad, tr.y - pad,
        br.x + pad, br.y + pad,
        bl.x - pad, bl.y + pad,
      ];
      this.hitArea = new PIXI.Polygon(polyPts);
      this._bgGraphics.beginFill(0x000000, 0.0001);
      this._bgGraphics.drawPolygon(polyPts);
      this._bgGraphics.endFill();
      return;
    }

    this._perspective = null;
    const layoutOpts = this._theme === 'classic'
      ? { sidePadding: 10, maxCellSize: 100, bottomPadding: 130, ...opts }
      : opts;
    const metrics = computeBoardLayout(logicWidth, logicHeight, safeTop, layoutOpts);
    this._cellSize = metrics.cellSize;
    this._boardPixelSize = metrics.boardPixelSize;
    this._ballRadius = Math.floor(this._cellSize * 0.45);
    const pad = Math.round(this._boardPixelSize * 0.068);
    this._visualTopY = metrics.boardY - pad;
    this._visualBottomY = metrics.boardY + this._boardPixelSize + pad;

    this.x = metrics.boardX;
    this.y = metrics.boardY;
    this.hitArea = new PIXI.Rectangle(-14, -14, this._boardPixelSize + 28, this._boardPixelSize + 28);

    this._drawBoard();
  }

  get isPerspective(): boolean { return this._perspective !== null; }
  get visualTopY(): number { return this._visualTopY; }
  get visualBottomY(): number { return this._visualBottomY; }

  private _drawBoard(): void {
    const g = this._bgGraphics;
    const size = this._boardPixelSize;
    g.clear();
    this._levelBoardArt.removeChildren();

    const theme = SkinManager.getSelectedTheme();
    const pad = Math.round(size * 0.068);
    const boardSize = size + pad * 2;

    // Rich grounded cast shadow + warm ceramic inner backing behind seamless tiles
    g.beginFill(0x162E36, 0.28);
    g.drawRoundedRect(-pad + 2, -pad + 14, boardSize, boardSize, 32);
    g.endFill();
    g.beginFill(0x162E36, 0.16);
    g.drawRoundedRect(-pad - 2, -pad + 20, boardSize + 4, boardSize, 34);
    g.endFill();
    g.beginFill(theme.id === 'oak_tabletop' ? 0xEFECE4 : 0xE8DEC8, 1);
    g.drawRoundedRect(-4, -4, size + 8, size + 8, 14);
    g.endFill();

    Promise.all([
      loadImageTexture(theme.boardFrame),
      loadImageTexture(theme.cellLight),
      loadImageTexture(theme.cellTint),
    ]).then(([baseTex, lightTex, tintTex]) => {
      if (this.destroyed) return;

      // 1. Draw Pixar beveled ceramic tiles seamlessly edge-to-edge (ZERO ugly dark cracks!)
      if (lightTex || tintTex) {
        const bleed = CELL_GAP + 1;
        for (let r = 0; r < BOARD_SIZE; r++) {
          for (let c = 0; c < BOARD_SIZE; c++) {
            const tex = ((r + c) % 2 === 0 ? lightTex : tintTex) ?? lightTex ?? tintTex;
            if (!tex) continue;
            const { x, y } = this._cellPos(r, c);
            const cell = new PIXI.Sprite(tex);
            cell.x = x - 0.5;
            cell.y = y - 0.5;
            cell.width = this._cellSize + bleed;
            cell.height = this._cellSize + bleed;
            this._levelBoardArt.addChild(cell);
          }
        }
      }

      // 2. Overlay our hollow Pixar 3D wooden / brass / champagne-gold frame cleanly ON TOP
      //    so the beveled molding naturally overhangs & frames the ceramic tiles!
      if (baseTex) {
        const slice = 88;
        const scale = Math.min(1, pad / 48);
        const frame = new PIXI.NineSlicePlane(baseTex, slice, slice, slice, slice);
        frame.x = -pad;
        frame.y = -pad;
        frame.width = boardSize / scale;
        frame.height = boardSize / scale;
        frame.scale.set(scale);
        this._levelBoardArt.addChild(frame);
      }
    });
  }

  private _cellPos(row: number, col: number): { x: number; y: number } {
    if (this._perspective) {
      return this._perspective.project(col, row);
    }
    return {
      x: col * (this._cellSize + CELL_GAP),
      y: row * (this._cellSize + CELL_GAP),
    };
  }

  private _cellCenter(row: number, col: number): { x: number; y: number } {
    if (this._perspective) {
      return this._perspective.cellCenter(row, col);
    }
    const pos = this._cellPos(row, col);
    return {
      x: pos.x + this._cellSize / 2,
      y: pos.y + this._cellSize / 2,
    };
  }

  private _cellDepthScale(row: number, col: number): number {
    if (!this._perspective) return 1;
    return this._perspective.cellMetrics(row, col).scale;
  }

  private _applyBallTransform(ball: BallSprite, row: number, col: number): void {
    const center = this._cellCenter(row, col);
    ball.x = center.x;
    ball.y = center.y;
    const sc = this._cellDepthScale(row, col);
    ball.scale.set(sc, sc);
    // Front rows naturally overlap slightly over back rows for true 3D tabletop depth!
    ball.zIndex = row * 20 + col;
  }

  private _drawCellPolygon(g: PIXI.Graphics, row: number, col: number, inset = 0): void {
    if (this._perspective) {
      const q = this._perspective.cellQuad(row, col);
      if (inset > 0) {
        const cx = (q[0].x + q[1].x + q[2].x + q[3].x) * 0.25;
        const cy = (q[0].y + q[1].y + q[2].y + q[3].y) * 0.25;
        const k = Math.max(0.5, 1 - inset / Math.max(10, this._cellSize));
        g.moveTo(cx + (q[0].x - cx) * k, cy + (q[0].y - cy) * k);
        g.lineTo(cx + (q[1].x - cx) * k, cy + (q[1].y - cy) * k);
        g.lineTo(cx + (q[2].x - cx) * k, cy + (q[2].y - cy) * k);
        g.lineTo(cx + (q[3].x - cx) * k, cy + (q[3].y - cy) * k);
        g.closePath();
      } else {
        g.moveTo(q[0].x, q[0].y);
        g.lineTo(q[1].x, q[1].y);
        g.lineTo(q[2].x, q[2].y);
        g.lineTo(q[3].x, q[3].y);
        g.closePath();
      }
      return;
    }
    const { x, y } = this._cellPos(row, col);
    g.drawRoundedRect(x + inset, y + inset, this._cellSize - inset * 2, this._cellSize - inset * 2, 6);
  }

  private _posToCell(localX: number, localY: number): Point | null {
    if (this._perspective) {
      return this._perspective.screenToCell(localX, localY);
    }
    for (let r = 0; r < BOARD_SIZE; r++) {
      for (let c = 0; c < BOARD_SIZE; c++) {
        const { x, y } = this._cellPos(r, c);
        if (localX >= x && localX < x + this._cellSize &&
            localY >= y && localY < y + this._cellSize) {
          return { row: r, col: c };
        }
      }
    }
    return null;
  }

  getCellCenter(row: number, col: number): PIXI.Point {
    const center = this._cellCenter(row, col);
    return new PIXI.Point(center.x, center.y);
  }

  getCellCenterGlobal(row: number, col: number): PIXI.Point {
    return this.toGlobal(this.getCellCenter(row, col));
  }

  // ─── Interaction Mode ────────────────────────────────────

  setTutorialGate(gate: BoardTutorialGate | null): void {
    this._tutorialGate = gate;
  }

  setInteractionMode(mode: BoardInteractionMode): void {
    this._interactionMode = mode;
    this._clearIdleHint();
    if (mode !== 'normal') {
      this._deselectBall();
      this._highlightAllBalls(true, mode);
    } else {
      this._highlightAllBalls(false, 'normal');
    }
  }

  get interactionMode(): BoardInteractionMode { return this._interactionMode; }

  private _highlightAllBalls(highlight: boolean, mode: BoardInteractionMode = this._interactionMode): void {
    const grid = BoardManager.grid;
    for (let r = 0; r < BOARD_SIZE; r++) {
      for (let c = 0; c < BOARD_SIZE; c++) {
        const ball = this._balls[r][c];
        if (!ball) continue;
        if (!highlight || mode === 'crossClear') {
          ball.alpha = highlight ? 0.96 : 1;
          continue;
        }
        const piece = grid[r][c];
        if (mode === 'colorBlast') {
          const valid = piece !== null && getPieceColor(piece) !== null;
          ball.alpha = valid ? 1 : 0.40;
        } else if (mode === 'wildPick') {
          const valid = piece !== null
            && piece.kind !== 'wild'
            && piece.kind !== 'block'
            && piece.kind !== 'mystery'
            && piece.kind !== 'pillar';
          ball.alpha = valid ? 1 : 0.40;
        } else {
          ball.alpha = 1;
        }
      }
    }
  }

  // ─── Position Preview (Soft translucent glowing bead pips — zero harsh white vector ring!) ─

  showPositionPreview(positions: Point[], pieces: Piece[]): void {
    this.clearPositionPreview();
    for (let i = 0; i < positions.length && i < pieces.length; i++) {
      const pos = positions[i];
      if (BoardManager.grid[pos.row]?.[pos.col] !== null) continue;
      const piece = pieces[i];
      const center = this._cellCenter(pos.row, pos.col);

      const holder = new PIXI.Container();
      const displayColor = getPieceDisplayColor(piece);
      const dotR = Math.max(6.5, Math.floor(this._ballRadius * 0.28));

      // Soft feathered ambient glow cushion under the pip
      loadImageTexture('subpkg_assets/images/vfx/vfx_soft_glow.png').then((tex) => {
        if (!tex || holder.destroyed) return;
        const glow = new PIXI.Sprite(tex);
        glow.anchor.set(0.5, 0.5);
        glow.tint = displayColor;
        glow.width = dotR * 5.2;
        glow.height = dotR * 5.2;
        glow.alpha = 0.42;
        holder.addChildAt(glow, 0);
      });

      // Delicate jewel-like candy bead pip (soft translucent rim, NO harsh thick white stroke!)
      const marker = new PIXI.Graphics();
      marker.beginFill(displayColor, 0.78);
      marker.drawCircle(0, 0, dotR);
      marker.endFill();
      marker.beginFill(0xFFFFFF, 0.65);
      marker.drawEllipse(-dotR * 0.24, -dotR * 0.28, dotR * 0.34, dotR * 0.22);
      marker.endFill();
      holder.addChild(marker);

      holder.x = center.x;
      holder.y = center.y + (this._perspective ? this._ballRadius * 0.22 : 0);
      const sc = this._cellDepthScale(pos.row, pos.col);
      holder.scale.set(sc, this._perspective ? sc * 0.76 : sc);
      holder.alpha = 0;
      this._overlayContainer.addChild(holder);
      this._previewMarkers.push(holder);

      TweenManager.to({
        target: holder,
        props: { alpha: 0.90 },
        duration: 0.25,
        ease: Ease.easeOutQuad,
      });
    }
  }

  clearPositionPreview(): void {
    for (const m of this._previewMarkers) {
      this._overlayContainer.removeChild(m);
      m.destroy({ children: true });
    }
    this._previewMarkers = [];
  }

  // ─── Events ──────────────────────────────────────────────

  private _setupEvents(): void {
    this.eventMode = 'static';
    this.cursor = 'pointer';

    this.on('pointerdown', (e: PIXI.FederatedPointerEvent) => {
      this._clearIdleHint();
      if (this._isAnimating) return;
      if (this._activePointerId !== null && this._activePointerId !== e.pointerId) return;

      const local = this.toLocal(e.global);
      const cell = this._posToCell(local.x, local.y);
      if (!cell) return;

      if (this._interactionMode === 'crossClear') {
        if (this._tutorialGate && !this._tutorialGate(cell)) {
          EventBus.emit('tutorial:rejected', cell);
          return;
        }
        void this._handleCrossClear(cell);
        return;
      }
      if (this._interactionMode === 'colorBlast') {
        if (this._tutorialGate && !this._tutorialGate(cell)) {
          EventBus.emit('tutorial:rejected', cell);
          return;
        }
        void this._handleColorBlast(cell);
        return;
      }
      if (this._interactionMode === 'wildPick') {
        if (this._tutorialGate && !this._tutorialGate(cell)) {
          EventBus.emit('tutorial:rejected', cell);
          return;
        }
        void this._handleWildPick(cell);
        return;
      }

      const grid = BoardManager.grid;
      const cellValue = grid[cell.row][cell.col];

      // 1. Pressing on a movable piece -> select immediately & arm continuous drag-to-move!
      if (isMovablePiece(cellValue)) {
        const sameAsSelected = this._selectedPos !== null
          && this._selectedPos.row === cell.row
          && this._selectedPos.col === cell.col;

        if (!sameAsSelected) {
          if (this._tutorialGate && !this._tutorialGate(cell)) {
            EventBus.emit('tutorial:rejected', cell);
            return;
          }
          if (this._selectedPos !== null) {
            this._deselectBall();
          }
          this._selectBall(cell);
        }

        this._activePointerId = e.pointerId;
        this._pointerDownCell = { row: cell.row, col: cell.col };
        this._wasAlreadySelectedOnDown = sameAsSelected;
        this._hasDraggedOutOfDownCell = false;
        this._hoverCell = { row: cell.row, col: cell.col };
        this._lastBlockerShakeKey = '';
        this._routePreview.clear();
        return;
      }

      // 2. Pressing on an immovable obstacle (frozen / chain / crate / mystery / pillar)
      if (cellValue !== null) {
        if (this._tutorialGate && !this._tutorialGate(cell)) {
          EventBus.emit('tutorial:rejected', cell);
          return;
        }
        if (this._selectedPos === null) {
          this._balls[cell.row]?.[cell.col]?.animateRejectShake();
          AudioManager.play('woodTap', { volumeMul: 0.62 });
          this._vibrateSelect();
          this._routePreview.showBlockedRoute([], [cell], cell, cellValue);
          this._routePreview.lingerAndFade(0.45);
          return;
        }
        // A piece is already selected -> allow live blocked preview & sliding off onto an empty neighbor!
        this._activePointerId = e.pointerId;
        this._pointerDownCell = { row: cell.row, col: cell.col };
        this._wasAlreadySelectedOnDown = false;
        this._hasDraggedOutOfDownCell = false;
        this._hoverCell = { row: cell.row, col: cell.col };
        this._lastBlockerShakeKey = '';
        this._updateLiveRoutePreview(this._selectedPos, cell);
        return;
      }

      // 3. Pressing on an EMPTY cell when a piece is already selected (2-tap OR press-and-slide aim!)
      if (this._selectedPos !== null) {
        this._activePointerId = e.pointerId;
        this._pointerDownCell = { row: cell.row, col: cell.col };
        this._wasAlreadySelectedOnDown = false;
        this._hasDraggedOutOfDownCell = false;
        this._hoverCell = { row: cell.row, col: cell.col };
        this._lastBlockerShakeKey = '';
        this._updateLiveRoutePreview(this._selectedPos, cell);
      } else if (this._tutorialGate && !this._tutorialGate(cell)) {
        EventBus.emit('tutorial:rejected', cell);
      }
    });

    // Global pointer tracking keeps drag alive smoothly even if thumb grazes the wooden tray rim!
    this.on('globalpointermove', (e: PIXI.FederatedPointerEvent) => {
      if (this._activePointerId === null || e.pointerId !== this._activePointerId) return;
      if (this._isAnimating || this._interactionMode !== 'normal' || !this._selectedPos) {
        this._cancelActiveDrag();
        return;
      }

      const local = this.toLocal(e.global);
      const cell = this._posToCell(local.x, local.y);

      if (
        cell
        && this._pointerDownCell
        && (cell.row !== this._pointerDownCell.row || cell.col !== this._pointerDownCell.col)
      ) {
        this._hasDraggedOutOfDownCell = true;
      }

      const prev = this._hoverCell;
      if (prev?.row === cell?.row && prev?.col === cell?.col) return;
      this._hoverCell = cell ? { row: cell.row, col: cell.col } : null;

      // Dragged off board or dragged back onto the selected origin ball -> safe cancel preview!
      if (!cell || (cell.row === this._selectedPos.row && cell.col === this._selectedPos.col)) {
        this._routePreview.clear();
        const originBall = this._balls[this._selectedPos.row]?.[this._selectedPos.col];
        originBall?.setTiltPose('front');
        if (originBall && isRocketPiece(originBall.piece)) {
          this._drawRocketAimPreview(this._selectedPos, originBall.piece.axis);
        }
        return;
      }

      this._updateLiveRoutePreview(this._selectedPos, cell);
    });

    this.on('pointerup', (e: PIXI.FederatedPointerEvent) => {
      if (this._activePointerId === null || e.pointerId !== this._activePointerId) return;
      const downCell = this._pointerDownCell;
      const wasSelectedOnDown = this._wasAlreadySelectedOnDown;
      const draggedOut = this._hasDraggedOutOfDownCell;
      this._resetPointerTracking();

      if (this._isAnimating || this._interactionMode !== 'normal' || !this._selectedPos) {
        this._routePreview.clear();
        return;
      }

      const local = this.toLocal(e.global);
      const releaseCell = this._posToCell(local.x, local.y);
      const origin = this._selectedPos;
      const originBall = this._balls[origin.row]?.[origin.col];

      // Released outside the 9x9 grid -> safe cancel!
      if (!releaseCell) {
        this._routePreview.clear();
        originBall?.setTiltPose('front');
        if (originBall && isRocketPiece(originBall.piece)) {
          this._drawRocketAimPreview(origin, originBall.piece.axis);
        }
        return;
      }

      // Released right back on the selected origin ball
      if (releaseCell.row === origin.row && releaseCell.col === origin.col) {
        this._routePreview.clear();
        originBall?.setTiltPose('front');
        if (originBall && isRocketPiece(originBall.piece)) {
          this._drawRocketAimPreview(origin, originBall.piece.axis);
        }
        // Pure tap on an ALREADY-selected ball: double-tap Rocket detonates; normal ball toggles deselect!
        if (!draggedOut && wasSelectedOnDown && downCell && downCell.row === origin.row && downCell.col === origin.col) {
          const piece = BoardManager.grid[origin.row]?.[origin.col];
          if (isRocketPiece(piece)) {
            void this._tryActivateRocket(origin);
          } else {
            this._deselectBall();
          }
        }
        return;
      }

      // Tutorial gate validation on commit destination
      if (this._tutorialGate && !this._tutorialGate(releaseCell)) {
        this._routePreview.clear();
        originBall?.setTiltPose('front');
        EventBus.emit('tutorial:rejected', releaseCell);
        return;
      }

      // Commit move (works identically for drag-release AND 2nd-tap!)
      void this._tryMove(origin, releaseCell);
    });

    const onCancelPointer = (e: PIXI.FederatedPointerEvent) => {
      if (this._activePointerId === null || e.pointerId !== this._activePointerId) return;
      this._cancelActiveDrag();
    };
    this.on('pointerupoutside', onCancelPointer);
    this.on('pointercancel', onCancelPointer);
  }

  private _resetPointerTracking(): void {
    this._activePointerId = null;
    this._pointerDownCell = null;
    this._wasAlreadySelectedOnDown = false;
    this._hasDraggedOutOfDownCell = false;
    this._hoverCell = null;
  }

  private _cancelActiveDrag(): void {
    this._resetPointerTracking();
    this._routePreview.clear();
    if (this._selectedPos) {
      const originBall = this._balls[this._selectedPos.row]?.[this._selectedPos.col];
      originBall?.setTiltPose('front');
      if (originBall && isRocketPiece(originBall.piece)) {
        this._drawRocketAimPreview(this._selectedPos, originBall.piece.axis);
      }
    }
  }

  /** Live 0ms route / blockage preview while dragging or pressing a destination cell. */
  private _updateLiveRoutePreview(from: Point, target: Point): void {
    const grid = BoardManager.grid;
    const movingPiece = grid[from.row]?.[from.col] ?? null;
    if (!movingPiece) return;

    const originBall = this._balls[from.row]?.[from.col];
    if (originBall) {
      originBall.setTiltPose(target.col < from.col ? 'tilt_l' : target.col > from.col ? 'tilt_r' : 'front');
    }

    const path = grid[target.row]?.[target.col] === null
      ? BoardManager.findPath(from, target)
      : null;

    if (path && path.length >= 2) {
      const willMatch = BoardManager.wouldMoveTriggerMatch(from, target);
      this._routePreview.showValidRoute(path, movingPiece, willMatch);
      this._lastBlockerShakeKey = '';

      if (originBall && isRocketPiece(originBall.piece)) {
        this._drawRocketAimPreview(target, originBall.piece.axis);
      }

      const now = Date.now();
      if (now - this._lastHoverFeedbackAt >= 70) {
        this._lastHoverFeedbackAt = now;
        Platform.vibrateShort('light');
      }
      return;
    }

    // Unreachable cell or occupied cell -> show truncated route + culprit blocker rings + 3D coral-red 'X'!
    if (originBall && isRocketPiece(originBall.piece)) {
      this._drawRocketAimPreview(from, originBall.piece.axis);
    }
    const blk = findBlockagePreview(grid, from, target);
    this._routePreview.showBlockedRoute(blk.partialPath, blk.blockers, target, movingPiece);

    const shakeKey = blk.blockers.map((b) => `${b.row},${b.col}`).join('|');
    const now = Date.now();
    if (shakeKey && shakeKey !== this._lastBlockerShakeKey && now - this._lastHoverFeedbackAt >= 180) {
      this._lastHoverFeedbackAt = now;
      this._lastBlockerShakeKey = shakeKey;
      for (const b of blk.blockers) {
        this._balls[b.row]?.[b.col]?.animateRejectShake();
      }
      Platform.vibrateShort('light');
    }
  }

  private async _handleCrossClear(pos: Point): Promise<void> {
    const result = BoardManager.clearCrossAt(pos);
    if (result.positions.length === 0) {
      this._flashCell(pos);
      return;
    }

    this.setInteractionMode('normal');
    await this.animatePropClear(result);
    EventBus.emit('prop:crossClearDone', result);
  }

  private async _handleColorBlast(pos: Point): Promise<void> {
    const result = BoardManager.clearColorAt(pos);
    if (result.positions.length === 0) {
      this._flashCell(pos);
      Platform.showToast('请点击一颗彩色珠子');
      return;
    }

    this.setInteractionMode('normal');
    await this.animatePropClear(result);
    EventBus.emit('prop:colorBlastDone', result);
  }

  private async _handleWildPick(pos: Point): Promise<void> {
    const result = BoardManager.convertToWildAt(pos);
    if (!result.converted) {
      this._flashCell(pos);
      Platform.showToast('请点击一颗普通/冰冻/锁链珠子');
      return;
    }

    this.setInteractionMode('normal');
    this._isAnimating = true;

    const existing = this._balls[pos.row][pos.col];
    const center = this._cellCenter(pos.row, pos.col);
    if (existing) {
      existing.setPiece({ kind: 'wild' });
      const baseSc = this._cellDepthScale(pos.row, pos.col);
      existing.scale.set(baseSc * 1.22);
      TweenManager.to({
        target: existing.scale,
        props: { x: baseSc, y: baseSc },
        duration: 0.22,
        ease: Ease.easeOutBack,
      });
    }
    this._spawnSparkle(center);
    AudioManager.play('propSuccess');

    if (result.eliminated.length > 0) {
      await this._animateElimination(
        result.eliminated,
        result.score,
        result.bombCells,
        result.changedPieces,
        false,
        {
          origin: pos,
          rocketBeams: result.rocketBeams,
          synthesizedPiece: result.synthesizedPiece,
        },
      );
    }

    this._isAnimating = false;
    EventBus.emit('prop:wildPickDone', result);
  }

  async animateReviveClear(positions: Point[], bonusWildPos?: Point | null): Promise<void> {
    if (positions.length === 0 && !bonusWildPos) {
      this.syncWithBoard();
      return;
    }
    this._isAnimating = true;
    this._clearIdleHint();
    if (positions.length > 0) {
      await this._animateElimination(positions, 0);
    }
    if (bonusWildPos) {
      const { row, col } = bonusWildPos;
      const old = this._balls[row]?.[col];
      if (old) {
        this._ballContainer.removeChild(old);
        old.destroy();
      }
      const grounded = this._perspective !== null;
      const sprite = new BallSprite({ kind: 'wild' }, this._ballRadius, grounded);
      this._applyBallTransform(sprite, row, col);
      this._ballContainer.addChild(sprite);
      this._balls[row][col] = sprite;
      sprite.animateAppear();
      const center = this._cellCenter(row, col);
      this._spawnShockwave(center, 0xFDE047, 2.8);
      this._spawnSparkle(center);
      this._spawnFloatingCallout(center, '赠送万能球!', ['#FFFDF4', '#FDE047'], 0x8A4C1A, 32, -24);
    }
    this._isAnimating = false;
  }

  /** Golden comet drop from the gacha tube onto the board when Fever Meter hits 100! */
  async animateFeverDrop(drop: ChangedPiece): Promise<void> {
    if (this.destroyed) return;
    AudioManager.duckBGM(0.28, 1100);
    const { row, col } = drop.position;
    const target = this._cellCenter(row, col);
    const originGlobal = this._feedbackHooks.getSpawnOriginGlobal?.();
    const start = originGlobal
      ? this._overlayContainer.toLocal(originGlobal)
      : { x: Game.logicWidth * 0.56 - this.x, y: (this._perspective ? this._visualTopY : 40) - 60 };

    await new Promise<void>((resolve) => {
      const comet = new PIXI.Graphics();
      comet.blendMode = PIXI.BLEND_MODES.ADD;
      comet.beginFill(0xFFE066, 0.9);
      comet.drawCircle(0, 0, 18);
      comet.endFill();
      comet.beginFill(0xFFFFFF, 1);
      comet.drawCircle(0, 0, 9);
      comet.endFill();
      comet.position.set(start.x, start.y);
      this._overlayContainer.addChild(comet);

      const ctrlX = (start.x + target.x) * 0.5 + (target.x >= start.x ? 45 : -45);
      const ctrlY = Math.min(start.y, target.y) - 90;
      const flight = { t: 0 };
      TweenManager.to({
        target: flight,
        props: { t: 1 },
        duration: 0.36,
        ease: Ease.easeInOutQuad,
        onUpdate: () => {
          if (comet.destroyed) return;
          const t = flight.t;
          const omt = 1 - t;
          comet.x = omt * omt * start.x + 2 * omt * t * ctrlX + t * t * target.x;
          comet.y = omt * omt * start.y + 2 * omt * t * ctrlY + t * t * target.y;
        },
        onComplete: () => {
          if (!comet.destroyed) {
            this._overlayContainer.removeChild(comet);
            comet.destroy();
          }
          resolve();
        },
      });
    });

    if (this.destroyed) return;
    this._refreshChangedPieces([drop]);
    this._spawnShockwave(target, 0xFDE047, 3.2);
    this._spawnSparkle(target);
    AudioManager.play('eliminateBig', { pitch: 1.18, volumeMul: 0.8 });
    Platform.vibrateShort('medium');
    EventBus.emit('mascot:react', 'cheer');
    this._spawnFloatingCallout(target, '扭蛋狂热! 空投支援!', ['#FFFDF4', '#FDE047'], 0x9A3412, 34, -18);
  }

  /** Pre-level Win-Streak airdrop boosters arcing down from the top stage! */
  animateStreakAirdrop(drops: ChangedPiece[], streak: number): void {
    if (this.destroyed || drops.length === 0) return;
    this._clearIdleHint();
    const grounded = this._perspective !== null;
    const originGlobal = this._feedbackHooks.getSpawnOriginGlobal?.();
    const start = originGlobal
      ? this._ballContainer.toLocal(originGlobal)
      : { x: Game.logicWidth * 0.5 - this.x, y: (this._perspective ? this._visualTopY : 40) - 90 };

    EventBus.emit('mascot:react', 'cheer');
    AudioManager.play('gachaRoll', { volumeMul: 0.82 });

    drops.forEach((drop, idx) => {
      const { row, col } = drop.position;
      const target = this._cellCenter(row, col);
      const targetScale = this._cellDepthScale(row, col);
      const old = this._balls[row]?.[col];
      if (old) {
        this._ballContainer.removeChild(old);
        old.destroy();
      }
      const sprite = new BallSprite(drop.piece, this._ballRadius, grounded);
      sprite.x = start.x;
      sprite.y = start.y;
      sprite.scale.set(targetScale * 0.45);
      sprite.zIndex = 280 + idx * 10;
      this._ballContainer.addChild(sprite);
      this._balls[row][col] = sprite;

      const ctrlX = (start.x + target.x) * 0.5 + (idx % 2 === 0 ? -50 : 50);
      const ctrlY = Math.min(start.y, target.y) - 105;
      const flight = { t: 0 };
      const delay = idx * 0.11;

      TweenManager.to({
        target: sprite.scale,
        props: { x: targetScale, y: targetScale },
        duration: 0.36,
        delay,
        ease: Ease.easeOutQuad,
      });
      TweenManager.to({
        target: flight,
        props: { t: 1 },
        duration: 0.38,
        delay,
        ease: Ease.easeOutQuad,
        onUpdate: () => {
          if (sprite.destroyed) return;
          const t = flight.t;
          const omt = 1 - t;
          sprite.x = omt * omt * start.x + 2 * omt * t * ctrlX + t * t * target.x;
          sprite.y = omt * omt * start.y + 2 * omt * t * ctrlY + t * t * target.y;
          sprite.setLiftHeight(Math.sin(t * Math.PI) * 24);
        },
        onComplete: () => {
          if (sprite.destroyed) return;
          this._applyBallTransform(sprite, row, col);
          sprite.setLiftHeight(0);
          sprite.animateNewArrivalAlert();
          this._spawnShockwave(target, 0xFFE066, 2.5);
          this._spawnSparkle(target);
          AudioManager.play('propSuccess', { pitch: 1.0 + idx * 0.12, volumeMul: 0.72 });
        },
      });
    });

    const bannerCenter = this._averageCenter(drops.map((d) => d.position));
    this._spawnFloatingCallout(
      bannerCenter,
      `${streak}连胜开局加成!`,
      ['#FFFDF4', '#FDE047'],
      0x9A3412,
      36,
      -26,
    );
  }

  async animatePropClear(result: PropClearResult): Promise<void> {
    if (result.positions.length === 0) return;
    this._isAnimating = true;
    await this._animateElimination(
      result.positions,
      result.score,
      [],
      result.changedPieces,
      false,
      { rocketBeams: result.rocketBeams },
    );
    this._isAnimating = false;
  }

  /** Render gleaming champagne-gold ×2 double-score ceramic tiles right onto the board floor! */
  renderGoldTiles(tiles: readonly Point[]): void {
    this._goldTileLayer.removeChildren();
    if (!tiles || tiles.length === 0) return;

    for (const p of tiles) {
      const g = new PIXI.Graphics();
      g.lineStyle(2.5, 0xFFF3B0, 0.92);
      g.beginFill(0xF5B82E, 0.56);
      this._drawCellPolygon(g, p.row, p.col, 2);
      g.endFill();
      g.beginFill(0xFFF6CC, 0.34);
      this._drawCellPolygon(g, p.row, p.col, 8);
      g.endFill();
      this._goldTileLayer.addChild(g);

      const center = this._cellCenter(p.row, p.col);
      const sc = this._cellDepthScale(p.row, p.col);
      const badge = new PIXI.Text('×2', createCandyTextStyle({
        fontSize: Math.round(22 * sc),
        fill: ['#FFFDF4', '#FDE047'],
        stroke: 0x8A4C1A,
        strokeThickness: 4.5,
        shadowColor: 0x5C3110,
        shadowDistance: 1.5,
      }));
      badge.anchor.set(0.5, 0.5);
      badge.position.set(center.x, center.y + Math.round(8 * sc));
      badge.alpha = 0.92;
      this._goldTileLayer.addChild(badge);
    }
  }

  /** Soft breathing warm coral-gold inner board border when empty cells drop critically low (<= 12). */
  setDangerPulse(active: boolean): void {
    if (this._dangerActive === active) return;
    this._dangerActive = active;
    this._dangerFrame.clear();
    if (!active) {
      this._dangerFrame.visible = false;
      return;
    }
    this._dangerFrame.visible = true;
    this._dangerFrame.lineStyle(6, 0xFF5A5F, 0.72);
    if (this._perspective) {
      const tl = this._perspective.project(0, 0);
      const tr = this._perspective.project(BOARD_SIZE, 0);
      const br = this._perspective.project(BOARD_SIZE, BOARD_SIZE);
      const bl = this._perspective.project(0, BOARD_SIZE);
      this._dangerFrame.moveTo(tl.x, tl.y);
      this._dangerFrame.lineTo(tr.x, tr.y);
      this._dangerFrame.lineTo(br.x, br.y);
      this._dangerFrame.lineTo(bl.x, bl.y);
      this._dangerFrame.closePath();
    } else {
      this._dangerFrame.drawRoundedRect(0, 0, this._boardPixelSize, this._boardPixelSize, 12);
    }
  }

  update(dt: number): void {
    this._routePreview.update(dt);

    if (this._dangerActive && this._dangerFrame.visible) {
      this._dangerClock += dt;
      this._dangerFrame.alpha = 0.35 + (Math.sin(this._dangerClock * 5.2) * 0.5 + 0.5) * 0.55;
    }

    // 5.5s Idle Smart Hint: softly highlights one guaranteed 5-match move without mutating board!
    if (!this._isAnimating && this._interactionMode === 'normal' && !this._tutorialGate && !BoardManager.gameOver) {
      if (!this._hintActive) {
        this._idleClock += dt;
        if (this._idleClock >= 5.5) {
          const hint = BoardManager.findOneMoveHint();
          if (hint) {
            this._hintFrom = hint.from;
            this._hintTo = hint.to;
            this._hintActive = true;
            this._hintClock = 0;
            this._hintLayer.visible = true;
          } else {
            this._idleClock = 2.0; // retry calmly later
          }
        }
      } else if (this._hintFrom && this._hintTo) {
        this._hintClock += dt;
        this._drawIdleHint(this._hintFrom, this._hintTo, this._hintClock);
      }
    }
  }

  private _drawIdleHint(from: Point, to: Point, t: number): void {
    const g = this._hintLayer;
    g.clear();
    const pulse = 0.5 + 0.5 * Math.sin(t * 5.2);
    const alpha = 0.42 + pulse * 0.48;
    g.lineStyle(4.5 + pulse * 2.0, 0xFFE066, alpha);
    this._drawCellPolygon(g, from.row, from.col, 1.5);
    g.lineStyle(4.0 + pulse * 2.0, 0xFFF3B0, alpha * 0.85);
    g.beginFill(0xFFE066, 0.14 + pulse * 0.12);
    this._drawCellPolygon(g, to.row, to.col, 3);
    g.endFill();
  }

  private _clearIdleHint(): void {
    this._idleClock = 0;
    this._hintClock = 0;
    this._hintActive = false;
    this._hintFrom = null;
    this._hintTo = null;
    if (this._hintLayer) {
      this._hintLayer.clear();
      this._hintLayer.visible = false;
    }
  }

  private _drawRocketAimPreview(pos: Point, axis: 'h' | 'v'): void {
    this._rocketAimLayer.clear();
    const tint = axis === 'h' ? 0xFF5A5F : 0x38BDF8;
    for (let i = 0; i < BOARD_SIZE; i++) {
      const r = axis === 'h' ? pos.row : i;
      const c = axis === 'h' ? i : pos.col;
      this._rocketAimLayer.lineStyle(2, 0xFFFFFF, 0.45);
      this._rocketAimLayer.beginFill(tint, 0.34);
      this._drawCellPolygon(this._rocketAimLayer, r, c, 2.5);
      this._rocketAimLayer.endFill();
    }
  }

  private _clearRocketAimPreview(): void {
    this._rocketAimLayer.clear();
  }

  private _selectBall(pos: Point): void {
    this._selectedPos = pos;
    const ball = this._balls[pos.row][pos.col];
    if (ball) {
      ball.setSelected(true);
      ball.zIndex = pos.row * 20 + pos.col + 100;
      if (isRocketPiece(ball.piece)) {
        this._drawRocketAimPreview(pos, ball.piece.axis);
      } else {
        this._clearRocketAimPreview();
      }
    }
    const style = SkinManager.getActiveSfxStyle();
    AudioManager.play(style === 'glass' ? 'glassClink' : style === 'wood' ? 'woodTap' : 'pvcPop', { volumeMul: 0.56 });
    this._vibrateSelect();
    EventBus.emit('board:selected', pos);
  }

  private _vibrateSelect(): void {
    const now = Date.now();
    if (now - this._lastSelectVibrateAt < 75) return;
    this._lastSelectVibrateAt = now;
    Platform.vibrateShort('light');
  }

  private _deselectBall(keepWalkingRoute = false): void {
    this._resetPointerTracking();
    this._clearRocketAimPreview();
    if (!keepWalkingRoute) {
      this._routePreview.clear();
    }
    if (this._selectedPos) {
      const { row, col } = this._selectedPos;
      const ball = this._balls[row][col];
      if (ball) {
        ball.setSelected(false);
        ball.setTiltPose('front');
        ball.zIndex = row * 20 + col;
      }
      this._selectedPos = null;
    }
  }

  private async _tryActivateRocket(pos: Point): Promise<void> {
    this._isAnimating = true;
    this._deselectBall();
    this.clearPositionPreview();

    const result = BoardManager.activateRocketAt(pos);
    if (!result.activated) {
      this._isAnimating = false;
      return;
    }

    await this._animateElimination(
      result.eliminated,
      result.score,
      result.bombCells,
      result.changedPieces,
      false,
      {
        rocketBeams: result.rocketBeams,
        comboStreak: result.comboStreak,
        goldMultiplier: result.goldMultiplier,
        revealedMysteries: result.revealedMysteries,
        instantBlast: true,
      },
    );

    if (result.score > 0) {
      EventBus.emit('ui:scoreChanged', BoardManager.score, result.score);
    }
    if (result.feverDrop) {
      await this.animateFeverDrop(result.feverDrop);
    }
    if (result.newBalls && result.newBalls.length > 0) {
      this._spawnBallSprites(result.newBalls);
    }
    EventBus.emit('ui:moveComplete', BoardManager.stepsUsed);
    this._isAnimating = false;
  }

  private async _tryMove(from: Point, to: Point): Promise<void> {
    this._isAnimating = true;
    this._clearIdleHint();
    this.clearPositionPreview();

    const grid = BoardManager.grid;
    const movingPiece = grid[from.row]?.[from.col] ?? null;
    const willMatch = BoardManager.wouldMoveTriggerMatch(from, to);
    const result = BoardManager.moveBall(from, to);

    if (!result.moved) {
      this._isAnimating = false;
      // Keep the current ball selected and display exact truncated path + blocker warning + 3D red cross!
      const ball = this._balls[from.row]?.[from.col];
      ball?.setTiltPose('front');
      ball?.animateRejectShake();
      if (ball && isRocketPiece(ball.piece)) {
        this._drawRocketAimPreview(from, ball.piece.axis);
      }
      const blk = findBlockagePreview(BoardManager.grid, from, to);
      this._routePreview.showBlockedRoute(blk.partialPath, blk.blockers, to, movingPiece);
      this._routePreview.lingerAndFade(0.56);
      for (const b of blk.blockers) {
        if (b.row !== from.row || b.col !== from.col) {
          this._balls[b.row]?.[b.col]?.animateRejectShake();
        }
      }
      AudioManager.play('woodTap', { volumeMul: 0.72 });
      Platform.vibrateShort('light');
      return;
    }

    if (result.path && result.path.length >= 2) {
      this._routePreview.beginWalkConsumption(result.path, movingPiece, willMatch);
    } else {
      this._routePreview.clear();
    }
    this._deselectBall(true);

    if (result.path) {
      await this._animateMove(from, to, result.path);
    }
    this._routePreview.clear();

    if (result.eliminated.length > 0) {
      await this._animateElimination(
        result.eliminated,
        result.score,
        result.bombCells,
        result.changedPieces,
        false,
        {
          rocketBeams: result.rocketBeams,
          origin: to,
          synthesizedPiece: result.synthesizedPiece,
          comboStreak: result.comboStreak,
          goldMultiplier: result.goldMultiplier,
          revealedMysteries: result.revealedMysteries,
        },
      );
    }

    if (result.newBalls.length > 0) {
      this._spawnBallSprites(result.newBalls);
    }

    if (result.autoEliminated && result.autoEliminated.length > 0) {
      await this._animateElimination(
        result.autoEliminated,
        result.score,
        result.autoBombCells,
        result.autoChangedPieces,
        true,
        {
          rocketBeams: result.autoRocketBeams,
          comboStreak: result.comboStreak,
          goldMultiplier: result.goldMultiplier,
          revealedMysteries: result.revealedMysteries,
        },
      );
    }

    if (result.score > 0) {
      EventBus.emit('ui:scoreChanged', BoardManager.score, result.score);
    }

    if (result.feverDrop) {
      await this.animateFeverDrop(result.feverDrop);
    }

    EventBus.emit('ui:moveComplete', result.stepsUsed);

    if (result.gameOver) {
      EventBus.emit('ui:gameOver', BoardManager.score);
    }

    this._isAnimating = false;
  }

  private _flashCell(pos: Point): void {
    const flash = new PIXI.Graphics();
    flash.lineStyle(3.5, 0xFFB830, 0.90);
    flash.beginFill(0xFFB830, 0.24);
    this._drawCellPolygon(flash, pos.row, pos.col, 2);
    flash.endFill();
    this.addChild(flash);

    TweenManager.to({
      target: flash,
      props: { alpha: 0 },
      duration: 0.34,
      ease: Ease.easeOutQuad,
      onComplete: () => {
        this.removeChild(flash);
        flash.destroy();
      },
    });
  }

  private _animateMove(from: Point, to: Point, path: Point[]): Promise<void> {
    return new Promise((resolve) => {
      const ball = this._balls[from.row][from.col];
      if (!ball) { resolve(); return; }

      this._balls[from.row][from.col] = null;
      this._balls[to.row][to.col] = ball;

      let stepIndex = 1;
      const moveNext = () => {
        if (stepIndex >= path.length) {
          ball.animateLandSquash();
          const style = SkinManager.getActiveSfxStyle();
          AudioManager.play(style === 'glass' ? 'glassClink' : style === 'wood' ? 'woodTap' : 'pvcPop');
          Platform.vibrateShort('light');
          resolve();
          return;
        }
        const prevPos = path[stepIndex - 1];
        const nextPos = path[stepIndex];
        const dc = nextPos.col - prevPos.col;
        ball.setTiltPose(dc < 0 ? 'tilt_l' : dc > 0 ? 'tilt_r' : 'front');
        const center = this._cellCenter(nextPos.row, nextPos.col);
        const nextScale = this._cellDepthScale(nextPos.row, nextPos.col);
        ball.zIndex = Math.max(prevPos.row, nextPos.row) * 20 + nextPos.col + 15;
        const hopState = { t: 0 };
        const duration = path.length <= 3 ? 0.084 : 0.054;
        TweenManager.to({ target: hopState, props: { t: 1 }, duration });

        TweenManager.to({
          target: ball.scale,
          props: { x: nextScale, y: nextScale },
          duration,
          ease: Ease.linear,
        });
        TweenManager.to({
          target: ball,
          props: { x: center.x, y: center.y },
          duration,
          ease: Ease.linear,
          onUpdate: () => {
            ball.setLiftHeight(Math.sin(hopState.t * Math.PI) * this._ballRadius * 0.55);
          },
          onComplete: () => {
            ball.setLiftHeight(0);
            ball.zIndex = nextPos.row * 20 + nextPos.col;
            this._routePreview.consumeUpToStep(stepIndex);
            stepIndex++;
            moveNext();
          },
        });
      };
      moveNext();
    });
  }

  private _animateElimination(
    eliminated: Point[],
    scoreDelta = 0,
    bombCells: Point[] = [],
    changedPieces: ChangedPiece[] = [],
    isAutoChain = false,
    extra: {
      rocketBeams?: RocketBeam[];
      synthesizedPiece?: ChangedPiece;
      comboStreak?: number;
      goldMultiplier?: number;
      revealedMysteries?: Point[];
      origin?: Point;
      instantBlast?: boolean;
    } = {},
  ): Promise<void> {
    return new Promise((resolve) => {
      if (eliminated.length === 0) { resolve(); return; }

      const sorted = [...eliminated].sort((a, b) =>
        a.row !== b.row ? a.row - b.row : a.col - b.col
      );
      const bombSet = new Set(bombCells.map(p => `${p.row},${p.col}`));
      const changedMap = new Map(changedPieces.map(changed => [
        `${changed.position.row},${changed.position.col}`,
        changed,
      ]));
      const mysterySet = new Set((extra.revealedMysteries ?? []).map(p => `${p.row},${p.col}`));
      const synthKey = extra.synthesizedPiece
        ? `${extra.synthesizedPiece.position.row},${extra.synthesizedPiece.position.col}`
        : '';
      const rocketBeams = extra.rocketBeams ?? [];
      const lineGroups = this._groupEliminationLines(sorted);
      // The landing square leads. Equal-distance arms of a cross respond together.
      // Bombs, rockets and automatic chains retain their own sequencing.
      const origin = !rocketBeams.length && !bombCells.length && !isAutoChain ? extra.origin : null;
      const wave = (p: Point, index: number) => origin
        ? Math.max(Math.abs(p.row - origin.row), Math.abs(p.col - origin.col)) : index;
      if (origin) sorted.sort((a, b) => wave(a, 0) - wave(b, 0));
      const isBig = eliminated.length >= 6
        || lineGroups.length >= 2
        || scoreDelta >= 16
        || isAutoChain
        || rocketBeams.length > 0
        || (extra.goldMultiplier ?? 1) > 1;

      // ── ACT 1: Character-Specific Celebration Ripple Wave (snappy on instant Rocket blast!) ──
      const CHARGE_HOLD = extra.instantBlast
        ? 0.06
        : (bombCells.length > 0 || rocketBeams.length > 0) ? 0.18 : 0.29;
      if (!extra.instantBlast) {
        sorted.forEach((pos, idx) => {
          const b = this._balls[pos.row]?.[pos.col];
          if (b) {
            b.zIndex = 300 + pos.row * 20 + pos.col;
            b.animateMatchCharge(CHARGE_HOLD, wave(pos, idx));
          }
        });
        lineGroups.forEach((line) => this._spawnLineGlow(line, CHARGE_HOLD));
      }
      AudioManager.play('propSuccess', { volumeMul: 0.48, throttleMs: 80 });
      Platform.vibrateShort(isBig ? 'heavy' : 'medium');
      if (!scoreDelta || !this._feedbackHooks.getScoreTargetGlobal) EventBus.emit('mascot:react', 'cheer');

      // ── ACT 2: Staggered Pop Wave + Rocket Laser Beams + Banners + Flying Score Stars ──
      const startPop = () => {
        if (isBig || rocketBeams.length > 0) {
          AudioManager.duckBGM(0.28, 1100);
        }
        const pitchScale = 1 + Math.min(0.32, Math.max(0, (extra.comboStreak ?? 1) - 1) * 0.12);
        AudioManager.play(isBig ? 'eliminateBig' : 'eliminate', { pitch: pitchScale });
        Platform.vibrateShort(isBig ? 'heavy' : 'medium');
        if (bombCells.length > 0) {
          this._spawnBombBlast(sorted, bombCells);
        }
        for (const beam of rocketBeams) {
          this._spawnRocketBeam(beam);
        }
        if (scoreDelta > 0) {
          this._spawnScorePopupsByColor(sorted, scoreDelta);
          this._spawnPraiseBanner(sorted, lineGroups.length, isAutoChain, extra);
          this._launchScoreStarsToHud(sorted, scoreDelta);
        }

        let remaining = sorted.length;
        const STAGGER = (bombCells.length > 0 || rocketBeams.length > 0) ? 0.022 : 0.036;
        const blastCenter = bombCells.length > 0 ? this._averageCenter(bombCells) : null;

        sorted.forEach((pos, i) => {
          const ball = this._balls[pos.row][pos.col];
          if (!ball) {
            remaining--;
            if (remaining === 0) { this._boardShake(isBig ? 7.5 : 4.5); resolve(); }
            return;
          }

          const cellKey = `${pos.row},${pos.col}`;
          const center = this._cellCenter(pos.row, pos.col);
          const palette = BALL_PALETTE[ball.colorIndex];
          const mainColor = palette ? palette[0] : 0xFDE047;
          const hiColor = palette ? palette[1] : 0xFFFFFF;
          const isBombTarget = bombSet.has(cellKey);
          const changed = changedMap.get(cellKey);
          const isSynth = cellKey === synthKey;
          const isMystery = mysterySet.has(cellKey);
          const distanceDelay = blastCenter
            ? Math.hypot(center.x - blastCenter.x, center.y - blastCenter.y) / this._cellSize * 0.020
            : 0;
          const delay = isBombTarget ? 0.05 + distanceDelay : wave(pos, i) * STAGGER;

          const trigger = { _v: 0 };
          TweenManager.to({
            target: trigger,
            props: { _v: 1 },
            duration: 0.001,
            delay,
            onComplete: () => {
              this._flashEliminateCell(pos, isSynth ? 0xFBBF24 : mainColor, isBombTarget || isBig || isSynth);
              if (changed) {
                if (isSynth) {
                  this._spawnShockwave(center, 0xFDE047, 3.1);
                  this._spawnLayerBreak(center, 0xFBBF24, 0xFFFFFF, true);
                } else if (isMystery) {
                  this._spawnShockwave(center, 0x38BDF8, 2.5);
                  this._spawnLayerBreak(center, 0x2DD4BF, 0xFEF08A, true);
                } else {
                  this._spawnLayerBreak(center, mainColor, hiColor, isBombTarget);
                }
                ball.setPiece(changed.piece);
                ball.zIndex = pos.row * 20 + pos.col;
                this._animateLayerRemoved(ball, () => {
                  remaining--;
                  if (remaining === 0) {
                    this._boardShake(isBig ? 7.5 : 4.5);
                    resolve();
                  }
                });
                return;
              }

              this._spawnOrbDissolve(center, mainColor, hiColor, isBombTarget || isBig);
              ball.animateEliminate(() => {
                this._ballContainer.removeChild(ball);
                ball.destroy({ children: true });
                this._balls[pos.row][pos.col] = null;
                remaining--;
                if (remaining === 0) {
                  this._boardShake(isBig ? 7.5 : 4.5);
                  resolve();
                }
              });
            },
          });
        });
      };

      const holdTimer = { _v: 0 };
      TweenManager.to({
        target: holdTimer,
        props: { _v: 1 },
        duration: CHARGE_HOLD,
        onComplete: startPop,
      });
    });
  }

  /** Dual-pass Pixar candy laser beam sweeping across an entire row or column when a Rocket fires! */
  private _spawnRocketBeam(beam: RocketBeam): void {
    const startPt = beam.axis === 'h'
      ? this._cellCenter(beam.row, 0)
      : this._cellCenter(0, beam.col);
    const endPt = beam.axis === 'h'
      ? this._cellCenter(beam.row, BOARD_SIZE - 1)
      : this._cellCenter(BOARD_SIZE - 1, beam.col);
    const origin = this._cellCenter(beam.row, beam.col);
    const outerColor = beam.axis === 'h' ? 0xFF5A5F : 0x38BDF8;
    const midColor = beam.axis === 'h' ? 0xFDE047 : 0xBAE6FD;

    const beamWrap = new PIXI.Container();
    const outer = new PIXI.Graphics();
    outer.lineStyle(this._cellSize * 0.72, outerColor, 0.55);
    outer.moveTo(startPt.x, startPt.y);
    outer.lineTo(endPt.x, endPt.y);
    beamWrap.addChild(outer);

    const mid = new PIXI.Graphics();
    mid.blendMode = PIXI.BLEND_MODES.ADD;
    mid.lineStyle(this._cellSize * 0.36, midColor, 0.85);
    mid.moveTo(startPt.x, startPt.y);
    mid.lineTo(endPt.x, endPt.y);
    beamWrap.addChild(mid);

    const core = new PIXI.Graphics();
    core.blendMode = PIXI.BLEND_MODES.ADD;
    core.lineStyle(this._cellSize * 0.14, 0xFFFFFF, 0.96);
    core.moveTo(startPt.x, startPt.y);
    core.lineTo(endPt.x, endPt.y);
    beamWrap.addChild(core);

    beamWrap.alpha = 0;
    this._overlayContainer.addChild(beamWrap);
    this._spawnShockwave(origin, outerColor, 3.2);

    TweenManager.to({
      target: beamWrap,
      props: { alpha: 1 },
      duration: 0.07,
      ease: Ease.easeOutQuad,
      onComplete: () => {
        if (beamWrap.destroyed) return;
        TweenManager.to({
          target: beamWrap,
          props: { alpha: 0 },
          duration: 0.34,
          delay: 0.08,
          ease: Ease.easeOutQuad,
          onComplete: () => {
            if (!beamWrap.destroyed) {
              this._overlayContainer.removeChild(beamWrap);
              beamWrap.destroy({ children: true });
            }
          },
        });
      },
    });
  }

  private _groupEliminationLines(points: Point[]): Point[][] {
    const key = (p: Point) => `${p.row},${p.col}`;
    const pointMap = new Map(points.map((p) => [key(p), p]));
    const groups: Point[][] = [];
    const directions = [
      { row: 0, col: 1 },
      { row: 1, col: 0 },
      { row: 1, col: 1 },
      { row: 1, col: -1 },
    ];

    for (const point of points) {
      for (const dir of directions) {
        const prevKey = `${point.row - dir.row},${point.col - dir.col}`;
        if (pointMap.has(prevKey)) continue;

        const line: Point[] = [];
        let row = point.row;
        let col = point.col;
        while (pointMap.has(`${row},${col}`)) {
          line.push(pointMap.get(`${row},${col}`)!);
          row += dir.row;
          col += dir.col;
        }

        if (line.length >= 2) {
          groups.push(line);
        }
      }
    }

    if (groups.length === 0) return [points];
    return groups;
  }

  private _spawnLineGlow(line: Point[], holdSec = 0.30): void {
    if (line.length < 2) return;

    const centers = line.map((pos) => this._cellCenter(pos.row, pos.col));
    const glow = new PIXI.Container();
    glow.alpha = 0;
    // Place line glow BEHIND the swollen toys (matching prototype radiant beam behind the 5 ducks!)
    const ballIdx = this.getChildIndex(this._ballContainer);
    this.addChildAt(glow, ballIdx);

    // Dual-pass golden optical ribbon connecting the matching toys (warm base + additive luminance core)
    const outer = new PIXI.Graphics();
    outer.lineStyle(this._cellSize * 0.68, 0xFFD966, 0.36);
    this._drawPolyline(outer, centers);
    glow.addChild(outer);

    const mid = new PIXI.Graphics();
    mid.blendMode = PIXI.BLEND_MODES.ADD;
    mid.lineStyle(this._cellSize * 0.30, 0xFFF3B0, 0.68);
    this._drawPolyline(mid, centers);
    glow.addChild(mid);

    const core = new PIXI.Graphics();
    core.blendMode = PIXI.BLEND_MODES.ADD;
    core.lineStyle(this._cellSize * 0.10, 0xFFFFFF, 0.94);
    this._drawPolyline(core, centers);
    glow.addChild(core);

    TweenManager.to({
      target: glow,
      props: { alpha: 1 },
      duration: 0.12,
      ease: Ease.easeOutQuad,
    });
    TweenManager.to({
      target: glow,
      props: { alpha: 0 },
      duration: 0.32,
      delay: holdSec + 0.08,
      ease: Ease.easeOutQuad,
      onComplete: () => {
        if (!glow.destroyed) {
          this.removeChild(glow);
          glow.destroy({ children: true });
        }
      },
    });
  }

  private _drawPolyline(g: PIXI.Graphics, points: BoardPoint[]): void {
    if (points.length === 0) return;
    g.moveTo(points[0].x, points[0].y);
    for (let i = 1; i < points.length; i++) {
      g.lineTo(points[i].x, points[i].y);
    }
  }

  private _spawnScorePopupsByColor(points: Point[], scoreDelta: number): void {
    type ScoreGroup = { colorIndex: number | null; points: Point[]; score: number };
    const groupMap = new Map<number | 'neutral', ScoreGroup>();

    for (const point of points) {
      const ball = this._balls[point.row][point.col];
      const colorIndex = ball && ball.colorIndex >= 0 ? ball.colorIndex : null;
      const key = colorIndex ?? 'neutral';
      const group = groupMap.get(key);
      if (group) {
        group.points.push(point);
      } else {
        groupMap.set(key, { colorIndex, points: [point], score: 0 });
      }
    }

    const groups = Array.from(groupMap.values());
    if (groups.length === 0) {
      this._spawnScorePopup(points, scoreDelta, null, 0);
      return;
    }

    const rankedGroups = groups
      .map(group => ({
        group,
        exactScore: scoreDelta * group.points.length / points.length,
      }))
      .sort((a, b) => (b.exactScore % 1) - (a.exactScore % 1));
    if (scoreDelta < groups.length) {
      rankedGroups.forEach(({ group }, index) => {
        group.score = index < scoreDelta ? 1 : 0;
      });
    } else {
      let assignedScore = 0;
      for (const { group, exactScore } of rankedGroups) {
        group.score = Math.max(1, Math.floor(exactScore));
        assignedScore += group.score;
      }
      for (let i = 0; assignedScore < scoreDelta; i = (i + 1) % rankedGroups.length) {
        rankedGroups[i].group.score++;
        assignedScore++;
      }
      for (let i = rankedGroups.length - 1; assignedScore > scoreDelta && i >= 0; i--) {
        const group = rankedGroups[i].group;
        const removable = Math.min(group.score - 1, assignedScore - scoreDelta);
        group.score -= removable;
        assignedScore -= removable;
      }
    }

    const visibleGroups = groups.filter(group => group.score > 0);
    visibleGroups.forEach((group, index) => {
      const offsetIndex = index - (visibleGroups.length - 1) / 2;
      this._spawnScorePopup(group.points, group.score, group.colorIndex, offsetIndex);
    });
  }

  private _spawnScorePopup(
    points: Point[],
    scoreDelta: number,
    colorIndex: number | null,
    offsetIndex: number,
  ): void {
    const center = this._averageCenter(points);
    const palette = colorIndex === null ? null : BALL_PALETTE[colorIndex];
    const stroke = palette ? palette[2] : 0x7A3D04;
    const popup = new PIXI.Text(`+${scoreDelta}`, createCandyTextStyle({
      fontSize: Math.round(this._cellSize * 0.78),
      fill: ['#FFFDF5', '#FDE047'],
      stroke,
      strokeThickness: 7.5,
      shadowColor: 0x3D1C04,
      shadowDistance: 3,
    }));
    popup.anchor.set(0.5, 0.5);
    const minX = this._perspective ? 105 : this._cellSize;
    const maxX = this._perspective ? Game.logicWidth - 105 : this._boardPixelSize - this._cellSize;
    popup.x = Math.max(minX, Math.min(maxX, center.x + offsetIndex * this._cellSize * 0.58));
    popup.y = Math.max(
      this._perspective ? this._visualTopY + 24 : this._cellSize * 0.8,
      center.y - this._cellSize * (0.45 + Math.abs(offsetIndex) * 0.18),
    );
    popup.scale.set(0.35);
    this._overlayContainer.addChild(popup);

    TweenManager.to({
      target: popup.scale,
      props: { x: 1.22, y: 1.22 },
      duration: 0.16,
      ease: Ease.easeOutBack,
      onComplete: () => {
        TweenManager.to({
          target: popup.scale,
          props: { x: 1, y: 1 },
          duration: 0.12,
          ease: Ease.easeOutQuad,
        });
      },
    });
    TweenManager.to({
      target: popup,
      props: { y: popup.y - this._cellSize * 0.85 },
      duration: 0.72,
      ease: Ease.easeOutQuad,
    });
    TweenManager.to({
      target: popup,
      props: { alpha: 0 },
      duration: 0.28,
      delay: 0.46,
      onComplete: () => {
        this._overlayContainer.removeChild(popup);
        popup.destroy();
      },
    });
  }

  private _averageCenter(points: Point[]): BoardPoint {
    const sum = points.reduce((acc, p) => {
      const center = this._cellCenter(p.row, p.col);
      acc.x += center.x;
      acc.y += center.y;
      return acc;
    }, { x: 0, y: 0 });
    return {
      x: sum.x / points.length,
      y: sum.y / points.length,
    };
  }

  /** Luminous golden + colored perspective glow behind the ball on the cell */
  private _flashEliminateCell(pos: Point, color: number, intense = false): void {
    const center = this._cellCenter(pos.row, pos.col);
    const sc = this._cellDepthScale(pos.row, pos.col);
    const glow = new PIXI.Graphics();
    glow.blendMode = PIXI.BLEND_MODES.ADD;
    glow.beginFill(0xFFE680, intense ? 0.42 : 0.28);
    this._drawCellPolygon(glow, pos.row, pos.col, 1);
    glow.endFill();
    glow.beginFill(color, intense ? 0.28 : 0.16);
    this._drawCellPolygon(glow, pos.row, pos.col, 3);
    glow.endFill();
    glow.beginFill(0xFFFFFF, intense ? 0.36 : 0.24);
    glow.drawCircle(center.x, center.y, this._cellSize * sc * (intense ? 0.48 : 0.38));
    glow.endFill();

    const idx = this.getChildIndex(this._ballContainer);
    this.addChildAt(glow, idx);

    TweenManager.to({
      target: glow,
      props: { alpha: 0 },
      duration: intense ? 0.5 : 0.34,
      ease: Ease.easeOutQuad,
      onComplete: () => {
        this.removeChild(glow);
        glow.destroy();
      },
    });
  }

  private _spawnLineSweepNode(center: BoardPoint, color: number): void {
    const sweep = new PIXI.Graphics();
    sweep.blendMode = PIXI.BLEND_MODES.ADD;
    sweep.beginFill(0xFFFFFF, 0.75);
    sweep.drawCircle(0, 0, this._cellSize * 0.1);
    sweep.endFill();
    sweep.lineStyle(this._cellSize * 0.035, color, 0.9);
    sweep.moveTo(-this._cellSize * 0.22, 0);
    sweep.lineTo(this._cellSize * 0.22, 0);
    sweep.x = center.x;
    sweep.y = center.y;
    sweep.rotation = -0.55;
    sweep.scale.set(0.25);
    this._overlayContainer.addChild(sweep);

    TweenManager.to({
      target: sweep.scale,
      props: { x: 1.25, y: 1.25 },
      duration: 0.14,
      ease: Ease.easeOutBack,
    });
    TweenManager.to({
      target: sweep,
      props: { alpha: 0 },
      duration: 0.22,
      delay: 0.08,
      ease: Ease.easeOutQuad,
      onComplete: () => {
        this._overlayContainer.removeChild(sweep);
        sweep.destroy();
      },
    });
  }

  /** Expanding colored ring */
  private _spawnShockwave(center: { x: number; y: number }, color: number, radiusScale = 2.8): void {
    const ring = new PIXI.Graphics();
    ring.blendMode = PIXI.BLEND_MODES.ADD;
    ring.lineStyle(3.5, color, 0.72);
    ring.drawCircle(0, 0, this._cellSize * 0.35);
    ring.x = center.x;
    ring.y = center.y;
    this._overlayContainer.addChild(ring);

    TweenManager.to({
      target: ring.scale,
      props: { x: radiusScale, y: radiusScale },
      duration: 0.38,
      ease: Ease.easeOutQuad,
    });
    TweenManager.to({
      target: ring,
      props: { alpha: 0 },
      duration: 0.38,
      onComplete: () => {
        this._overlayContainer.removeChild(ring);
        ring.destroy();
      },
    });
  }

  private _spawnBombBlast(allPoints: Point[], bombCells: Point[]): void {
    const center = this._averageCenter(bombCells.length > 0 ? bombCells : allPoints);
    const blast = new PIXI.Container();
    blast.x = center.x;
    blast.y = center.y;
    this._overlayContainer.addChild(blast);

    const halo = new PIXI.Graphics();
    halo.blendMode = PIXI.BLEND_MODES.ADD;
    halo.beginFill(0xFFB13B, 0.22);
    halo.drawCircle(0, 0, this._cellSize * 0.52);
    halo.endFill();
    halo.lineStyle(4, 0xFFFFFF, 0.72);
    halo.drawCircle(0, 0, this._cellSize * 0.5);
    blast.addChild(halo);

    const warmRing = new PIXI.Graphics();
    warmRing.blendMode = PIXI.BLEND_MODES.ADD;
    warmRing.lineStyle(8, 0xFF7A2B, 0.55);
    warmRing.drawCircle(0, 0, this._cellSize * 0.36);
    blast.addChild(warmRing);

    TweenManager.to({
      target: blast.scale,
      props: { x: 2.45, y: 2.45 },
      duration: 0.34,
      ease: Ease.easeOutQuad,
    });
    TweenManager.to({
      target: blast,
      props: { alpha: 0 },
      duration: 0.28,
      delay: 0.12,
      ease: Ease.easeOutQuad,
      onComplete: () => {
        this._overlayContainer.removeChild(blast);
        blast.destroy({ children: true });
      },
    });

    for (const pos of bombCells) {
      const targetCenter = this._cellCenter(pos.row, pos.col);
      const trigger = { _v: 0 };
      const delay = Math.hypot(targetCenter.x - center.x, targetCenter.y - center.y) / this._cellSize * 0.025;
      TweenManager.to({
        target: trigger,
        props: { _v: 1 },
        duration: 0.001,
        delay,
        onComplete: () => this._spawnShockwave(targetCenter, 0xFFD66B, 1.65),
      });
    }
  }

  private _spawnLayerBreak(
    center: { x: number; y: number },
    mainColor: number,
    hiColor: number,
    intense = false,
  ): void {
    const ring = new PIXI.Graphics();
    ring.blendMode = PIXI.BLEND_MODES.ADD;
    ring.lineStyle(this._cellSize * 0.055, 0xFFFFFF, intense ? 0.72 : 0.52);
    ring.drawCircle(0, 0, this._cellSize * 0.32);
    ring.lineStyle(this._cellSize * 0.035, hiColor, 0.75);
    ring.drawCircle(0, 0, this._cellSize * 0.39);
    ring.x = center.x;
    ring.y = center.y;
    this._overlayContainer.addChild(ring);

    TweenManager.to({
      target: ring.scale,
      props: { x: intense ? 1.65 : 1.35, y: intense ? 1.65 : 1.35 },
      duration: 0.22,
      ease: Ease.easeOutQuad,
    });
    TweenManager.to({
      target: ring,
      props: { alpha: 0 },
      duration: 0.26,
      ease: Ease.easeOutQuad,
      onComplete: () => {
        this._overlayContainer.removeChild(ring);
        ring.destroy();
      },
    });

    const count = intense ? 10 : 7;
    for (let i = 0; i < count; i++) {
      const angle = (Math.PI * 2 / count) * i + (Math.random() - 0.5) * 0.45;
      const dist = this._cellSize * (0.34 + Math.random() * 0.36);
      const shard = new PIXI.Graphics();
      shard.blendMode = PIXI.BLEND_MODES.ADD;
      shard.beginFill(Math.random() > 0.45 ? 0xFFFFFF : hiColor, 0.88);
      shard.drawPolygon([
        -this._cellSize * 0.025, -this._cellSize * 0.055,
        this._cellSize * 0.045, 0,
        -this._cellSize * 0.025, this._cellSize * 0.055,
      ]);
      shard.endFill();
      shard.x = center.x;
      shard.y = center.y;
      shard.rotation = angle;
      this._overlayContainer.addChild(shard);

      const duration = 0.26 + Math.random() * 0.12;
      TweenManager.to({
        target: shard,
        props: {
          x: center.x + Math.cos(angle) * dist,
          y: center.y + Math.sin(angle) * dist,
          rotation: angle + (Math.random() - 0.5) * 1.2,
        },
        duration,
        ease: Ease.easeOutQuad,
      });
      TweenManager.to({
        target: shard,
        props: { alpha: 0 },
        duration: duration + 0.04,
        onComplete: () => {
          this._overlayContainer.removeChild(shard);
          shard.destroy();
        },
      });
    }

    this._spawnOrbDissolve(center, mainColor, hiColor, false);
  }

  private _animateLayerRemoved(ball: BallSprite, onComplete: () => void): void {
    TweenManager.to({
      target: ball.scale,
      props: { x: 1.08, y: 1.08 },
      duration: 0.08,
      ease: Ease.easeOutQuad,
      onComplete: () => {
        TweenManager.to({
          target: ball.scale,
          props: { x: 1, y: 1 },
          duration: 0.14,
          ease: Ease.easeOutBack,
          onComplete,
        });
      },
    });
  }

  private _spawnOrbDissolve(
    center: { x: number; y: number },
    mainColor: number,
    hiColor: number,
    intense = false,
  ): void {
    const core = new PIXI.Graphics();
    core.blendMode = PIXI.BLEND_MODES.ADD;
    core.beginFill(hiColor, intense ? 0.55 : 0.36);
    core.drawCircle(0, 0, this._cellSize * (intense ? 0.28 : 0.2));
    core.endFill();
    core.beginFill(0xFFFFFF, intense ? 0.65 : 0.42);
    core.drawCircle(0, 0, this._cellSize * 0.08);
    core.endFill();
    core.x = center.x;
    core.y = center.y;
    this._overlayContainer.addChild(core);

    TweenManager.to({
      target: core.scale,
      props: { x: intense ? 1.9 : 1.35, y: intense ? 1.9 : 1.35 },
      duration: intense ? 0.24 : 0.18,
      ease: Ease.easeOutQuad,
    });
    TweenManager.to({
      target: core,
      props: { alpha: 0 },
      duration: intense ? 0.3 : 0.22,
      ease: Ease.easeOutQuad,
      onComplete: () => {
        this._overlayContainer.removeChild(core);
        core.destroy();
      },
    });

    this._spawnEliminateParticles(center, mainColor, hiColor, intense);
    if (intense) this._spawnSparkle(center);
  }

  /** Controlled burst of small colored sparks flying outward */
  private _spawnEliminateParticles(
    center: { x: number; y: number },
    mainColor: number,
    hiColor: number,
    intense = false,
  ): void {
    const count = intense ? 11 : 6;
    for (let i = 0; i < count; i++) {
      const angle = (Math.PI * 2 / count) * i + (Math.random() - 0.5) * 0.75;
      const dist = this._cellSize * (intense ? 0.9 : 0.48) + Math.random() * this._cellSize * (intense ? 0.85 : 0.42);
      const size = this._cellSize * (0.035 + Math.random() * (intense ? 0.04 : 0.025));
      const color = Math.random() > 0.35 ? mainColor : hiColor;

      const p = new PIXI.Graphics();
      p.blendMode = PIXI.BLEND_MODES.ADD;
      p.beginFill(color);
      p.drawCircle(0, 0, size * 1.25);
      p.endFill();
      p.beginFill(0xFFFFFF, 0.55);
      p.drawCircle(0, 0, size * 0.42);
      p.endFill();

      p.x = center.x;
      p.y = center.y;
      this._overlayContainer.addChild(p);

      const dur = (intense ? 0.42 : 0.28) + Math.random() * 0.16;
      TweenManager.to({
        target: p,
        props: {
          x: center.x + Math.cos(angle) * dist,
          y: center.y + Math.sin(angle) * dist,
        },
        duration: dur,
        ease: Ease.easeOutQuad,
      });
      TweenManager.to({
        target: p.scale,
        props: { x: 0.15, y: 0.15 },
        duration: dur + 0.05,
      });
      TweenManager.to({
        target: p,
        props: { alpha: 0 },
        duration: dur + 0.03,
        onComplete: () => {
          this._overlayContainer.removeChild(p);
          p.destroy();
        },
      });
    }

    const sparkleCount = intense ? 3 : 1;
    for (let i = 0; i < sparkleCount; i++) {
      const sparkCenter = {
        x: center.x + (Math.random() - 0.5) * this._cellSize * 0.45,
        y: center.y + (Math.random() - 0.5) * this._cellSize * 0.45,
      };
      this._spawnSparkle(sparkCenter);
    }
  }

  private _spawnSparkle(center: BoardPoint): void {
    const sparkle = new PIXI.Graphics();
    const r = this._cellSize * (0.12 + Math.random() * 0.08);
    sparkle.beginFill(0xFFFFFF, 0.95);
    sparkle.moveTo(0, -r * 1.7);
    sparkle.lineTo(r * 0.36, -r * 0.36);
    sparkle.lineTo(r * 1.7, 0);
    sparkle.lineTo(r * 0.36, r * 0.36);
    sparkle.lineTo(0, r * 1.7);
    sparkle.lineTo(-r * 0.36, r * 0.36);
    sparkle.lineTo(-r * 1.7, 0);
    sparkle.lineTo(-r * 0.36, -r * 0.36);
    sparkle.closePath();
    sparkle.endFill();
    sparkle.beginFill(0xFFF3A4, 0.75);
    sparkle.drawCircle(0, 0, r * 0.38);
    sparkle.endFill();
    sparkle.x = center.x;
    sparkle.y = center.y;
    sparkle.rotation = Math.random() * Math.PI;
    sparkle.scale.set(0.2);
    this._overlayContainer.addChild(sparkle);

    TweenManager.to({
      target: sparkle.scale,
      props: { x: 1.25, y: 1.25 },
      duration: 0.13,
      ease: Ease.easeOutBack,
    });
    TweenManager.to({
      target: sparkle,
      props: { alpha: 0 },
      duration: 0.22,
      delay: 0.1,
      onComplete: () => {
        this._overlayContainer.removeChild(sparkle);
        sparkle.destroy();
      },
    });
  }

  /** Floating commercial praise banner (clamped inside all 4 edges, with special Match-3 synthesis/multiplier callouts!) */
  private _spawnPraiseBanner(
    points: Point[],
    lineCount: number,
    isAutoChain: boolean,
    extra: {
      rocketBeams?: RocketBeam[];
      synthesizedPiece?: ChangedPiece;
      comboStreak?: number;
      goldMultiplier?: number;
      revealedMysteries?: Point[];
      instantBlast?: boolean;
    } = {},
  ): void {
    const count = points.length;
    const hasRocket = (extra.rocketBeams?.length ?? 0) > 0;
    const hasSynth = !!extra.synthesizedPiece;
    const hasGold = (extra.goldMultiplier ?? 1) >= 2;
    const streak = extra.comboStreak ?? 0;
    const hasMystery = (extra.revealedMysteries?.length ?? 0) > 0;

    if (count <= 5 && lineCount <= 1 && !isAutoChain && !hasRocket && !hasSynth && !hasGold && streak < 2 && !hasMystery) return;

    let text = '五连消除!';
    let fill: [string, string] = ['#FFFDF4', '#FDE047'];
    let stroke = 0x8A4C1A;
    let fontSize = 36;

    if (hasSynth && extra.synthesizedPiece) {
      if (extra.synthesizedPiece.piece.kind === 'wild') {
        text = '彩虹合成!';
        fill = ['#FFFDF4', '#FDE047'];
        stroke = 0x7C2D12;
        fontSize = 44;
      } else {
        text = '火箭合成!';
        fill = ['#FFFDF4', '#FCA5A5'];
        stroke = 0x991B1B;
        fontSize = 44;
      }
    } else if (hasRocket) {
      text = '火箭横扫!!';
      fill = ['#FFFDF4', '#FDE047'];
      stroke = 0x991B1B;
      fontSize = 44;
    } else if (isAutoChain) {
      text = '天降连消!';
      fill = ['#FFFDF4', '#FDBA74'];
      stroke = 0x9A3412;
      fontSize = 40;
    } else if (lineCount >= 2 || count >= 7) {
      text = '超神连消!!';
      fill = ['#FFFDF4', '#FDE047'];
      stroke = 0x991B1B;
      fontSize = 44;
    } else if (count === 6) {
      text = '六连 · 太棒了!';
      fill = ['#FFFDF4', '#FDE047'];
      stroke = 0xB45309;
      fontSize = 40;
    } else if (hasMystery) {
      text = '盲盒惊喜!';
      fill = ['#FFFDF4', '#99F6E4'];
      stroke = 0x0F766E;
      fontSize = 38;
    }

    const center = this._averageCenter(points);
    this._spawnFloatingCallout(center, text, fill, stroke, fontSize, 0);

    // Secondary crisp multiplier ribbon stacked cleanly above if Gold ×2 or Streak ≥ 2 triggered!
    const subTags: string[] = [];
    if (hasGold) subTags.push('金砖 ×2');
    if (streak >= 3) subTags.push('狂热 ×2.0');
    else if (streak === 2) subTags.push('连消 ×1.5');
    if (hasMystery && text !== '盲盒惊喜!') subTags.push('盲盒惊喜');

    if (subTags.length > 0) {
      this._spawnFloatingCallout(
        center,
        subTags.join(' · '),
        ['#FFFBEB', '#FDE68A'],
        0x92400E,
        28,
        -50,
      );
    }
  }

  private _spawnFloatingCallout(
    center: BoardPoint,
    text: string,
    fill: [string, string],
    stroke: number,
    fontSize: number,
    yOffset: number,
  ): void {
    const label = new PIXI.Text(text, createCandyTextStyle({
      fontSize,
      fill,
      stroke,
      strokeThickness: Math.max(5.5, Math.round(fontSize * 0.19)),
      shadowColor: 0x3D1C04,
      shadowDistance: 2.5,
    }));
    label.anchor.set(0.5, 0.5);
    const halfW = Math.min(200, label.width * 0.56);
    const minX = this._perspective ? halfW + 24 : halfW - this.x + 24;
    const maxX = this._perspective ? Game.logicWidth - halfW - 24 : Game.logicWidth - this.x - halfW - 24;
    label.x = Math.max(minX, Math.min(maxX, center.x));
    label.y = Math.max(
      this._perspective ? this._visualTopY - 6 : -12,
      center.y - this._cellSize * 1.15 + yOffset,
    );
    label.scale.set(0.25);
    this._overlayContainer.addChild(label);

    TweenManager.to({
      target: label.scale,
      props: { x: 1.14, y: 1.14 },
      duration: 0.18,
      ease: Ease.easeOutBack,
      onComplete: () => {
        if (!label.destroyed) {
          TweenManager.to({ target: label.scale, props: { x: 1, y: 1 }, duration: 0.14, ease: Ease.easeOutQuad });
        }
      },
    });
    TweenManager.to({
      target: label,
      props: { y: label.y - 46 },
      duration: 0.80,
      ease: Ease.easeOutQuad,
    });
    TweenManager.to({
      target: label,
      props: { alpha: 0 },
      duration: 0.28,
      delay: 0.54,
      onComplete: () => {
        if (!label.destroyed) {
          this._overlayContainer.removeChild(label);
          label.destroy();
        }
      },
    });
  }

  /**
   * Act 3: Launches glowing 3D golden stars along curved Bézier trajectories from each cleared
   * toy straight into the Top-Left Score Plaque, triggering rolling score + plaque bounce on impact!
   */
  private _launchScoreStarsToHud(cleared: Point[], totalDelta: number): void {
    const getTarget = this._feedbackHooks.getScoreTargetGlobal;
    if (!getTarget || cleared.length === 0) return;

    const targetLocal = this._overlayContainer.toLocal(getTarget());
    const finalTotal = BoardManager.score;
    const startTotal = Math.max(0, finalTotal - totalDelta);
    // Cap at 6 crisp flying stars so even huge bomb clears stay ultra-smooth at 60fps
    const maxStars = Math.min(6, cleared.length);
    const stride = Math.max(1, Math.floor(cleared.length / maxStars));
    const chosen: Point[] = [];
    for (let i = 0; i < cleared.length && chosen.length < maxStars; i += stride) {
      chosen.push(cleared[i]);
    }

    Promise.all([
      loadImageTexture('subpkg_assets/images/ui/star_3d_gold.png'),
      loadImageTexture('subpkg_assets/images/vfx/vfx_soft_glow.png'),
    ]).then(([starTex, glowTex]) => {
      if (this.destroyed) return;
      chosen.forEach((pos, idx) => {
        const start = this._cellCenter(pos.row, pos.col);
        const orb = new PIXI.Container();
        orb.x = start.x;
        orb.y = start.y;

        if (glowTex) {
          const halo = new PIXI.Sprite(glowTex);
          halo.anchor.set(0.5, 0.5);
          halo.blendMode = PIXI.BLEND_MODES.ADD;
          halo.width = 74;
          halo.height = 74;
          halo.alpha = 0.85;
          orb.addChild(halo);
        }
        if (starTex) {
          const sp = new PIXI.Sprite(starTex);
          sp.anchor.set(0.5, 0.5);
          sp.width = 40;
          sp.height = 40;
          orb.addChild(sp);
        } else {
          const g = new PIXI.Graphics();
          g.beginFill(0xFDE047, 1);
          g.drawCircle(0, 0, 14);
          g.endFill();
          orb.addChild(g);
        }

        orb.scale.set(0.35);
        this._overlayContainer.addChild(orb);

        // Curved outward arc control point (sweeps left/upward gracefully toward top-left score plaque!)
        const ctrlX = (start.x + targetLocal.x) * 0.5 + (idx % 2 === 0 ? -90 : 70);
        const ctrlY = Math.min(start.y, targetLocal.y) + Math.abs(start.y - targetLocal.y) * 0.25 - 60;
        const delay = idx * 0.052;
        const duration = 0.44;
        const flight = { t: 0 };
        let trailTick = 0;

        TweenManager.to({
          target: orb.scale,
          props: { x: 1.08, y: 1.08 },
          duration: 0.14,
          delay,
          ease: Ease.easeOutBack,
        });

        TweenManager.to({
          target: flight,
          props: { t: 1 },
          duration,
          delay,
          ease: Ease.easeInOutQuad,
          onUpdate: () => {
            if (orb.destroyed) return;
            const t = flight.t;
            const omt = 1 - t;
            orb.x = omt * omt * start.x + 2 * omt * t * ctrlX + t * t * targetLocal.x;
            orb.y = omt * omt * start.y + 2 * omt * t * ctrlY + t * t * targetLocal.y;
            orb.rotation = t * Math.PI * 1.6;
            if (t > 0.72) {
              const s = 1.08 - (t - 0.72) * 1.4;
              orb.scale.set(Math.max(0.52, s));
            }
            // Delicate fading stardust breadcrumb every few frames
            trailTick++;
            if (glowTex && trailTick % 3 === 0 && t < 0.92) {
              const dot = new PIXI.Sprite(glowTex);
              dot.anchor.set(0.5, 0.5);
              dot.blendMode = PIXI.BLEND_MODES.ADD;
              dot.x = orb.x;
              dot.y = orb.y;
              dot.width = 26;
              dot.height = 26;
              dot.alpha = 0.58;
              this._overlayContainer.addChild(dot);
              TweenManager.to({
                target: dot,
                props: { alpha: 0, width: 6, height: 6 },
                duration: 0.20,
                onComplete: () => {
                  if (!dot.destroyed) {
                    this._overlayContainer.removeChild(dot);
                    dot.destroy();
                  }
                },
              });
            }
          },
          onComplete: () => {
            if (!orb.destroyed) {
              this._overlayContainer.removeChild(orb);
              orb.destroy({ children: true });
            }
            if (this.destroyed) return;
            const isFinal = idx === chosen.length - 1;
            const partial = isFinal
              ? finalTotal
              : Math.round(startTotal + totalDelta * ((idx + 1) / chosen.length));
            const pitchLadder = [1.0, 1.12, 1.25, 1.35, 1.50];
            AudioManager.play('pvcPop', {
              volumeMul: 0.44,
              throttleMs: 50,
              pitch: pitchLadder[Math.min(pitchLadder.length - 1, idx)],
            });
            Platform.vibrateShort('light');
            if (isFinal) EventBus.emit('mascot:react', 'cheer');
            this._feedbackHooks.onScoreStarArrived?.(partial, isFinal, totalDelta);
          },
        });
      });
    });
  }

  /** Quick board shake for impact feedback */
  private _boardShake(amp = 5): void {
    const ox = this.x;
    const oy = this.y;

    TweenManager.to({
      target: this,
      props: { x: ox + amp, y: oy - amp * 0.5 },
      duration: 0.035,
      onComplete: () => {
        TweenManager.to({
          target: this,
          props: { x: ox - amp, y: oy + amp * 0.3 },
          duration: 0.035,
          onComplete: () => {
            TweenManager.to({
              target: this,
              props: { x: ox + amp * 0.4, y: oy - amp * 0.2 },
              duration: 0.03,
              onComplete: () => {
                TweenManager.to({
                  target: this,
                  props: { x: ox, y: oy },
                  duration: 0.04,
                  ease: Ease.easeOutQuad,
                });
              },
            });
          },
        });
      },
    });
  }

  /**
   * Commercial New-Piece Spawn Ceremony:
   * Launches each of the 3 new toys along a high parabolic arc from the right side / gacha tube
   * straight onto its destination perspective tile, followed by elastic squash + 3 crisp shimmer flashes!
   */
  private _spawnBallSprites(newBalls: NewBall[]): void {
    if (newBalls.length === 0) return;

    this._feedbackHooks.onSpawnDispense?.();
    AudioManager.play('gachaRoll', { volumeMul: 0.72, throttleMs: 80 });
    const grounded = this._perspective !== null;

    // Launch from the right side near the gacha tube / right board flank so players clearly track incoming pieces!
    const originGlobal = this._feedbackHooks.getSpawnOriginGlobal?.();
    const originLocal = originGlobal
      ? this._ballContainer.toLocal(originGlobal)
      : { x: Game.logicWidth * 0.88 - this.x, y: (this._perspective ? this._visualTopY : 60) - 40 };

    // Sort right-to-left / top-to-bottom so the 3 arrivals read with crisp rhythm
    newBalls.forEach((ball, idx) => {
      const { row, col } = ball.position;
      const target = this._cellCenter(row, col);
      const targetScale = this._cellDepthScale(row, col);
      const sprite = new BallSprite(ball.piece, this._ballRadius, grounded);

      // Start on right flank (or right edge of gacha tube) with subtle fan offset
      const startX = Math.max(originLocal.x + 85, (this._perspective ? Game.logicWidth : this._boardPixelSize) + 26);
      const startY = Math.max(originLocal.y + 40, target.y - 140) + idx * 18;
      sprite.x = startX;
      sprite.y = startY;
      sprite.scale.set(targetScale * 0.48, targetScale * 0.48);
      sprite.alpha = 0;
      sprite.zIndex = 240 + idx * 10;
      sprite.setTiltPose('tilt_l');
      this._ballContainer.addChild(sprite);
      this._balls[row][col] = sprite;

      const delay = idx * 0.095;
      const duration = 0.34;
      const ctrlX = (startX + target.x) * 0.5 + 48;
      const ctrlY = Math.min(startY, target.y) - 96;
      const flight = { t: 0 };

      TweenManager.to({
        target: sprite,
        props: { alpha: 1 },
        duration: 0.09,
        delay,
      });
      TweenManager.to({
        target: sprite.scale,
        props: { x: targetScale, y: targetScale },
        duration: duration * 0.88,
        delay,
        ease: Ease.easeOutQuad,
      });
      TweenManager.to({
        target: flight,
        props: { t: 1 },
        duration,
        delay,
        ease: Ease.easeOutQuad,
        onUpdate: () => {
          if (sprite.destroyed) return;
          const t = flight.t;
          const omt = 1 - t;
          sprite.x = omt * omt * startX + 2 * omt * t * ctrlX + t * t * target.x;
          sprite.y = omt * omt * startY + 2 * omt * t * ctrlY + t * t * target.y;
          // Lift above shadow while airborne so shadow snaps right onto tile upon touchdown!
          sprite.setLiftHeight(Math.sin(t * Math.PI) * 28);
        },
        onComplete: () => {
          if (sprite.destroyed) return;
          this._applyBallTransform(sprite, row, col);
          sprite.setLiftHeight(0);
          sprite.setTiltPose('front');
          // Elastic landing squash + 3 crisp attention shimmer flashes ("闪几下提醒"!)
          sprite.animateNewArrivalAlert();
          const style = SkinManager.getActiveSfxStyle();
          AudioManager.play(style === 'glass' ? 'glassClink' : style === 'wood' ? 'woodTap' : 'pvcPop', {
            volumeMul: 0.62,
            throttleMs: 65,
          });
          Platform.vibrateShort('light');
        },
      });
    });
  }

  private _refreshChangedPieces(changedPieces: ChangedPiece[] | undefined): void {
    if (!changedPieces || changedPieces.length === 0) return;
    const grounded = this._perspective !== null;
    for (const changed of changedPieces) {
      const { row, col } = changed.position;
      const old = this._balls[row][col];
      if (old) {
        this._ballContainer.removeChild(old);
        old.destroy();
      }
      const sprite = new BallSprite(changed.piece, this._ballRadius, grounded);
      this._applyBallTransform(sprite, row, col);
      this._ballContainer.addChild(sprite);
      this._balls[row][col] = sprite;
      sprite.animateAppear();
    }
  }

  syncWithBoard(animateAppear = false): void {
    for (let r = 0; r < BOARD_SIZE; r++) {
      for (let c = 0; c < BOARD_SIZE; c++) {
        const ball = this._balls[r][c];
        if (ball) {
          this._ballContainer.removeChild(ball);
          ball.destroy();
          this._balls[r][c] = null;
        }
      }
    }

    const grid = BoardManager.grid;
    const grounded = this._perspective !== null;
    for (let r = 0; r < BOARD_SIZE; r++) {
      for (let c = 0; c < BOARD_SIZE; c++) {
        if (grid[r][c] !== null) {
          const sprite = new BallSprite(grid[r][c]!, this._ballRadius, grounded);
          this._applyBallTransform(sprite, r, c);
          this._ballContainer.addChild(sprite);
          this._balls[r][c] = sprite;
          if (animateAppear) {
            sprite.animateAppear();
          }
        }
      }
    }

    this._deselectBall();
    this.clearPositionPreview();
    this._clearIdleHint();
    this._interactionMode = 'normal';
  }

  get cellSize(): number { return this._cellSize; }
  get ballRadius(): number { return this._ballRadius; }
  get boardPixelSize(): number { return this._boardPixelSize; }
}
