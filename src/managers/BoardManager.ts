import {
  BOARD_SIZE, CLASSIC_COLOR_COUNT, BALLS_PER_TURN, INITIAL_BALLS, MIN_LINE_LENGTH, scoreForLine,
} from '@/config/GameConfig';
import {
  cloneCell,
  clonePiece,
  createNormalPiece,
  createSpecialPiece,
  damagePieceByExplosion,
  damagePieceByLine,
  getPieceColor,
  isBlockPiece,
  isBombPiece,
  isMovablePiece,
  rollSpawnPiece,
  type CellValue,
  type Piece,
  type PieceSpawnKind,
  type SpecialPieceChances,
} from '@/config/PieceConfig';
import { findPath, type Point } from '@/systems/PathFinder';
import { detectLineGroups, type DetectedLine } from '@/systems/LineDetector';
import { EventBus } from '@/core/EventBus';

export type { CellValue, Piece } from '@/config/PieceConfig';
export type { DetectedLine } from '@/systems/LineDetector';

export interface LevelModeConfig extends SpecialPieceChances {
  boardSize?: number;
  minLineLength?: number;
  enableSynthesis?: boolean;
  /** Soft DDA pity boost (0..1) when player failed the same level multiple times */
  mercyBoost?: number;
  colorCount: number;
  initialBalls: number;
  ballsPerTurn: number;
  noSpawnThreshold: number;
  guaranteedInitialPieces?: readonly PieceSpawnKind[];
  guaranteedNextPieces?: readonly PieceSpawnKind[];
}

export interface FixedLevelLayout {
  initialCells: readonly { row: number; col: number; piece: Piece }[];
  nextPieces: readonly Piece[];
  nextLandingPositions?: readonly Point[];
}

export interface SynthesizedPieceInfo {
  position: Point;
  piece: Piece;
  reason: 'fiveLine' | 'superCross';
}

export interface EliminationSummary {
  lines: DetectedLine[];
  clearedByColor: Record<number, number>;
  iceBroken: number;
  chainsBroken: number;
  blocksBroken: number;
  combo: number;
  source: 'move' | 'auto' | 'prop_colorBlast' | 'prop_crossClear' | 'prop_wildPick';
  propTargetColor?: number;
}

function createMulberry32(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6D2B79F5) >>> 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

interface UndoSnapshot {
  grid: CellValue[][];
  nextPieces: Piece[];
  nextPositions: Point[] | null;
  score: number;
  stepsUsed: number;
  comboCount: number;
  gameOver: boolean;
}

const ORTHO_DIRS: readonly [number, number][] = [[-1, 0], [1, 0], [0, -1], [0, 1]];

class BoardManagerClass {
  private _grid: CellValue[][] = [];
  private _nextPieces: Piece[] = [];
  private _score = 0;
  private _bestScore = 0;
  private _gameOver = false;
  private _stepsUsed = 0;

  private _boardSize = BOARD_SIZE;
  private _minLineLength = MIN_LINE_LENGTH;
  private _enableSynthesis = false;
  private _mercyBoost = 0;
  private _comboCount = 0;
  private _turnsWithoutClear = 0;
  private _preferredColorsProvider: (() => number[]) | null = null;

  private _colorCount = CLASSIC_COLOR_COUNT;
  private _initialBalls = INITIAL_BALLS;
  private _ballsPerTurn = BALLS_PER_TURN;

  private _isLevelMode = false;
  private _isDailyMode = false;
  private _dailySeed: number | null = null;
  private _rng: () => number = Math.random;
  private _noSpawnThreshold = 8;
  private _specialChances: SpecialPieceChances = {};
  private _guaranteedInitialPieces: readonly PieceSpawnKind[] = [];
  private _guaranteedNextPieces: readonly PieceSpawnKind[] = [];

  /** Pre-computed next ball positions for position preview & anti-SL undo */
  private _nextPositions: Point[] | null = null;
  private _undoSnapshot: UndoSnapshot | null = null;

  get grid(): CellValue[][] { return this._grid; }
  get nextColors(): Piece[] { return this._nextPieces; }
  get score(): number { return this._score; }
  get bestScore(): number { return this._bestScore; }
  get gameOver(): boolean { return this._gameOver; }
  get stepsUsed(): number { return this._stepsUsed; }
  get boardSize(): number { return this._boardSize; }
  get minLineLength(): number { return this._minLineLength; }
  get comboCount(): number { return this._comboCount; }
  get isLevelMode(): boolean { return this._isLevelMode; }
  get isDailyMode(): boolean { return this._isDailyMode; }
  get canUndo(): boolean { return this._undoSnapshot !== null && !this._gameOver; }

  /** Register a level-mode callback returning colors needed by active orders (Soft DDA). */
  setPreferredColorsProvider(provider: (() => number[]) | null): void {
    this._preferredColorsProvider = provider;
  }

  /** Classic mode init (strictly 9×9, 7 colors, 5-in-a-line, pure random) */
  init(): void {
    this._isLevelMode = false;
    this._isDailyMode = false;
    this._dailySeed = null;
    this._rng = Math.random;
    this._boardSize = BOARD_SIZE;
    this._minLineLength = MIN_LINE_LENGTH;
    this._enableSynthesis = false;
    this._mercyBoost = 0;
    this._preferredColorsProvider = null;
    this._colorCount = CLASSIC_COLOR_COUNT;
    this._initialBalls = INITIAL_BALLS;
    this._ballsPerTurn = BALLS_PER_TURN;
    this._noSpawnThreshold = 99;
    this._specialChances = {};
    this._guaranteedInitialPieces = [];
    this._guaranteedNextPieces = [];
    this._commonInit();
  }

  /** Daily Challenge init: deterministic nationwide seed for 100% fair skill play */
  initDaily(seed: number): void {
    this._isLevelMode = false;
    this._isDailyMode = true;
    this._dailySeed = seed;
    this._rng = createMulberry32(seed);
    this._boardSize = BOARD_SIZE;
    this._minLineLength = MIN_LINE_LENGTH;
    this._enableSynthesis = false;
    this._mercyBoost = 0;
    this._preferredColorsProvider = null;
    this._colorCount = CLASSIC_COLOR_COUNT;
    this._initialBalls = INITIAL_BALLS;
    this._ballsPerTurn = BALLS_PER_TURN;
    this._noSpawnThreshold = 99;
    this._specialChances = {};
    this._guaranteedInitialPieces = [];
    this._guaranteedNextPieces = [];
    this._commonInit();
  }

  /** Level mode init with custom parameters (supports 7×7 / 8×8, 4-line, synthesis, Soft DDA) */
  initLevel(config: LevelModeConfig): void {
    this._applyLevelConfig(config);
    this._guaranteedInitialPieces = config.guaranteedInitialPieces ?? [];
    this._guaranteedNextPieces = config.guaranteedNextPieces ?? [];
    this._commonInit();
  }

  /** Level mode init with a deterministic board layout. */
  initLevelWithLayout(config: LevelModeConfig, layout: FixedLevelLayout): void {
    this._applyLevelConfig(config);
    this._guaranteedInitialPieces = [];
    this._guaranteedNextPieces = [];
    this._commonInit(layout);
  }

  private _applyLevelConfig(config: LevelModeConfig): void {
    this._isLevelMode = true;
    this._isDailyMode = false;
    this._dailySeed = null;
    this._rng = Math.random;
    this._boardSize = config.boardSize ?? BOARD_SIZE;
    this._minLineLength = config.minLineLength ?? MIN_LINE_LENGTH;
    this._enableSynthesis = config.enableSynthesis ?? false;
    this._mercyBoost = Math.max(0, Math.min(1, config.mercyBoost ?? 0));
    this._colorCount = config.colorCount;
    this._initialBalls = config.initialBalls;
    this._ballsPerTurn = config.ballsPerTurn;
    this._noSpawnThreshold = config.noSpawnThreshold;
    this._specialChances = {
      wildBallChance: config.wildBallChance ?? 0,
      bombBallChance: config.bombBallChance ?? 0,
      frozenBallChance: config.frozenBallChance ?? 0,
      chainBallChance: config.chainBallChance ?? 0,
      blockChance: config.blockChance ?? 0,
    };
  }

  private _commonInit(layout?: FixedLevelLayout): void {
    this._grid = Array.from({ length: this._boardSize }, () =>
      Array(this._boardSize).fill(null)
    );
    this._score = 0;
    this._stepsUsed = 0;
    this._comboCount = 0;
    this._turnsWithoutClear = 0;
    this._gameOver = false;
    this._nextPositions = null;
    this._undoSnapshot = null;
    if (layout) {
      this._applyFixedLayout(layout);
      return;
    }
    this._generateNextPieces(this._guaranteedNextPieces);
    this._spawnInitialBalls();
  }

  private _applyFixedLayout(layout: FixedLevelLayout): void {
    const spawned: NewBall[] = [];
    for (const cell of layout.initialCells) {
      if (cell.row < 0 || cell.row >= this._boardSize || cell.col < 0 || cell.col >= this._boardSize) {
        continue;
      }
      const piece = clonePiece(cell.piece);
      this._grid[cell.row][cell.col] = piece;
      spawned.push({ position: { row: cell.row, col: cell.col }, piece });
    }

    this._nextPieces = layout.nextPieces.slice(0, this._ballsPerTurn).map(clonePiece);
    while (this._nextPieces.length < this._ballsPerTurn) {
      this._nextPieces.push(this._rollNextPiece());
    }
    this._nextPositions = layout.nextLandingPositions
      ? layout.nextLandingPositions
          .slice(0, this._ballsPerTurn)
          .filter(pos => pos.row >= 0 && pos.row < this._boardSize && pos.col >= 0 && pos.col < this._boardSize)
          .map(pos => ({ ...pos }))
      : null;

    EventBus.emit('board:nextColors', this._nextPieces);
    EventBus.emit('board:spawned', spawned);
  }

  reset(): void {
    if (!this._isDailyMode && this._score > this._bestScore) {
      this._bestScore = this._score;
    }
    if (this._isLevelMode) {
      this._commonInit();
    } else if (this._isDailyMode && this._dailySeed !== null) {
      this.initDaily(this._dailySeed);
    } else {
      this.init();
    }
  }

  setBestScore(score: number): void {
    this._bestScore = score;
  }

  getEmptyCells(): Point[] {
    const empty: Point[] = [];
    for (let r = 0; r < this._boardSize; r++) {
      for (let c = 0; c < this._boardSize; c++) {
        if (this._grid[r][c] === null) empty.push({ row: r, col: c });
      }
    }
    return empty;
  }

  findPath(from: Point, to: Point): Point[] | null {
    return findPath(this._grid, from, to);
  }

  // ─── Core Move ───────────────────────────────────────────

  moveBall(from: Point, to: Point): MoveResult {
    const piece = this._grid[from.row]?.[from.col];
    if (!piece || !isMovablePiece(piece)) {
      return { moved: false, eliminated: [], score: 0, newBalls: [], gameOver: false, stepsUsed: 0 };
    }

    this._grid[from.row][from.col] = null;
    const path = findPath(this._grid, from, to);

    if (!path) {
      this._grid[from.row][from.col] = piece;
      return { moved: false, eliminated: [], score: 0, newBalls: [], gameOver: false, stepsUsed: 0 };
    }

    // Lock nextPositions & capture 1-step undo snapshot before mutating (prevents SL reroll cheating)
    const lockedNextPositions = this.getNextPositions().map(p => ({ ...p }));
    const displacedPreview = this._isLevelMode
      && lockedNextPositions.some(p => p.row === to.row && p.col === to.col);

    const undoSnapshot: UndoSnapshot = {
      grid: this._grid.map(row => row.map(cloneCell)),
      nextPieces: this._nextPieces.map(clonePiece),
      nextPositions: lockedNextPositions,
      score: this._score,
      stepsUsed: this._stepsUsed,
      comboCount: this._comboCount,
      gameOver: this._gameOver,
    };
    undoSnapshot.grid[from.row][from.col] = clonePiece(piece);
    this._undoSnapshot = undoSnapshot;

    this._grid[to.row][to.col] = piece;
    this._stepsUsed++;

    const detectedLines = detectLineGroups(this._grid, [to], this._minLineLength);
    const eliminated = this._flattenLineCells(detectedLines);

    // Expand elimination with bomb chain + adjacent block splash (level mode)
    const { allCells, explosionCells } = this._expandEliminationWithBombsAndSplash(eliminated);

    if (allCells.length > 0) {
      this._comboCount += 1;
      this._turnsWithoutClear = 0;

      const turnResult = this._processElimination(
        allCells,
        explosionCells,
        detectedLines,
        'move',
        this._comboCount,
      );

      // B-Line 2.0 synthesis: 5-line -> Bomb ball; 6+ or L/T cross -> Wild rainbow ball
      const synthesized = this._maybeSynthesizeBonusPiece(detectedLines, to);

      return {
        moved: true,
        path,
        eliminated: allCells,
        detectedLines,
        score: turnResult.score,
        newBalls: [],
        gameOver: false,
        stepsUsed: this._stepsUsed,
        comboCount: this._comboCount,
        displacedPreview: false,
        synthesizedPiece: synthesized,
        eliminationSummary: turnResult.summary,
        changedPieces: turnResult.changedPieces,
        bombCells: explosionCells.length > 0 ? explosionCells : undefined,
      };
    }

    // No immediate elimination -> spawn incoming balls
    this._comboCount = 0;
    this._turnsWithoutClear += 1;
    const newBalls = this._spawnNextBalls();

    const newBallPositions = newBalls.map(b => b.position);
    const autoLines = detectLineGroups(this._grid, newBallPositions, this._minLineLength);
    const autoEliminated = this._flattenLineCells(autoLines);
    const autoExpand = this._expandEliminationWithBombsAndSplash(autoEliminated);

    let autoResult: EliminationResult | null = null;
    if (autoExpand.allCells.length > 0) {
      this._comboCount = 1;
      this._turnsWithoutClear = 0;
      autoResult = this._processElimination(
        autoExpand.allCells,
        autoExpand.explosionCells,
        autoLines,
        'auto',
        this._comboCount,
      );
    }

    this._generateNextPieces();

    const gameOver = this._checkGameOver();

    return {
      moved: true,
      path,
      eliminated: [],
      score: autoResult?.score ?? 0,
      newBalls,
      gameOver,
      stepsUsed: this._stepsUsed,
      comboCount: this._comboCount,
      displacedPreview,
      autoEliminated: autoExpand.allCells.length > 0 ? autoExpand.allCells : undefined,
      autoDetectedLines: autoLines.length > 0 ? autoLines : undefined,
      autoBombCells: autoExpand.explosionCells.length > 0 ? autoExpand.explosionCells : undefined,
      autoChangedPieces: autoResult?.changedPieces,
      autoEliminationSummary: autoResult?.summary,
    };
  }

  // ─── Line Flatten / Bomb + Block Splash Expansion ────────

  private _flattenLineCells(lines: DetectedLine[]): Point[] {
    const map = new Map<string, Point>();
    for (const line of lines) {
      for (const p of line.cells) {
        map.set(`${p.row},${p.col}`, p);
      }
    }
    return Array.from(map.values());
  }

  private _expandEliminationWithBombsAndSplash(
    lineCells: Point[],
  ): { allCells: Point[]; explosionCells: Point[] } {
    if (lineCells.length === 0) return { allCells: [], explosionCells: [] };

    const lineSet = new Set<string>(lineCells.map(p => `${p.row},${p.col}`));
    const resultSet = new Set<string>(lineSet);
    const explosionSet = new Set<string>();
    const toCheck: Point[] = [...lineCells];

    // B-line level mode: orthogonally adjacent blocks next to any eliminated line cell take splash damage!
    if (this._isLevelMode && this._enableSynthesis) {
      for (const p of lineCells) {
        for (const [dr, dc] of ORTHO_DIRS) {
          const nr = p.row + dr;
          const nc = p.col + dc;
          if (nr < 0 || nr >= this._boardSize || nc < 0 || nc >= this._boardSize) continue;
          const neighbor = this._grid[nr][nc];
          if (isBlockPiece(neighbor)) {
            const key = `${nr},${nc}`;
            if (!resultSet.has(key)) {
              resultSet.add(key);
              explosionSet.add(key);
            }
          }
        }
      }
    }

    // Chain-expand bomb 3x3 explosions
    while (toCheck.length > 0) {
      const p = toCheck.pop()!;
      if (!isBombPiece(this._grid[p.row][p.col])) continue;

      for (let dr = -1; dr <= 1; dr++) {
        for (let dc = -1; dc <= 1; dc++) {
          const nr = p.row + dr;
          const nc = p.col + dc;
          if (nr < 0 || nr >= this._boardSize || nc < 0 || nc >= this._boardSize) continue;
          if (this._grid[nr][nc] === null) continue;
          const key = `${nr},${nc}`;
          if (!lineSet.has(key)) {
            explosionSet.add(key);
          }
          if (!resultSet.has(key)) {
            resultSet.add(key);
            toCheck.push({ row: nr, col: nc });
          }
        }
      }
    }

    const toPoints = (set: Set<string>): Point[] =>
      Array.from(set).map(key => {
        const [r, c] = key.split(',').map(Number);
        return { row: r, col: c };
      });

    return {
      allCells: toPoints(resultSet),
      explosionCells: toPoints(explosionSet),
    };
  }

  /**
   * B-Line synthesis reward:
   * - 2+ intersecting lines OR any line of length >= 6 -> Wild rainbow ball
   * - Any line of length === 5 -> Bomb ball (3x3 blast)
   */
  private _maybeSynthesizeBonusPiece(
    lines: DetectedLine[],
    anchor: Point,
  ): SynthesizedPieceInfo | undefined {
    if (!this._enableSynthesis || lines.length === 0) return undefined;

    const maxLen = Math.max(...lines.map(l => l.cells.length));
    const isSuperCross = lines.length >= 2 || maxLen >= 6;
    const isFiveLine = !isSuperCross && maxLen === 5;
    if (!isSuperCross && !isFiveLine) return undefined;

    // Prefer placing the bonus piece right at the player's drop cell if it became empty
    let spawnPos: Point | null = null;
    if (this._grid[anchor.row]?.[anchor.col] === null) {
      spawnPos = { row: anchor.row, col: anchor.col };
    } else {
      for (const line of lines) {
        for (const p of line.cells) {
          if (this._grid[p.row]?.[p.col] === null) {
            spawnPos = { row: p.row, col: p.col };
            break;
          }
        }
        if (spawnPos) break;
      }
    }
    if (!spawnPos) return undefined;

    const dominantLine = lines.find(l => l.color >= 0) ?? lines[0];
    const bombColor = dominantLine.color >= 0 ? dominantLine.color : Math.floor(this._rng() * this._colorCount);
    const piece: Piece = isSuperCross
      ? { kind: 'wild' }
      : { kind: 'bomb', color: bombColor };

    this._grid[spawnPos.row][spawnPos.col] = piece;
    return {
      position: spawnPos,
      piece: clonePiece(piece),
      reason: isSuperCross ? 'superCross' : 'fiveLine',
    };
  }

  /** Undo the single immediate previous move without re-rolling next balls/positions. */
  undoLastMove(): boolean {
    if (!this._undoSnapshot || this._gameOver) return false;
    const snap = this._undoSnapshot;
    this._undoSnapshot = null;
    this._grid = snap.grid.map(row => row.map(cloneCell));
    this._nextPieces = snap.nextPieces.map(clonePiece);
    this._nextPositions = snap.nextPositions ? snap.nextPositions.map(p => ({ ...p })) : null;
    this._score = snap.score;
    this._stepsUsed = snap.stepsUsed;
    this._comboCount = snap.comboCount;
    this._gameOver = false;
    EventBus.emit('board:nextColors', this._nextPieces);
    EventBus.emit('ui:scoreChanged', this._score, 0);
    return true;
  }

  // ─── Prop Actions ────────────────────────────────────────

  /** Clear every ball of the chosen ball's color and award score (+2 per cleared ball). */
  clearColorAt(pos: Point): PropClearResult {
    const piece = this._grid[pos.row]?.[pos.col] ?? null;
    const targetColor = getPieceColor(piece);
    if (targetColor === null) return { positions: [], score: 0 };
    const positions = this._collectCells((p) => getPieceColor(p) === targetColor);
    return { ...this._clearCellsForProp(positions, 'prop_colorBlast', targetColor), targetColor };
  }

  /** Randomly remove every ball of one existing color (fallback helper). */
  clearRandomColor(): PropClearResult {
    const colors = new Set<number>();
    for (let r = 0; r < this._boardSize; r++) {
      for (let c = 0; c < this._boardSize; c++) {
        const color = getPieceColor(this._grid[r][c]);
        if (color !== null) colors.add(color);
      }
    }

    const colorList = Array.from(colors);
    if (colorList.length === 0) return { positions: [], score: 0 };

    const targetColor = colorList[Math.floor(this._rng() * colorList.length)];
    const positions = this._collectCells((piece) => getPieceColor(piece) === targetColor);
    return { ...this._clearCellsForProp(positions, 'prop_colorBlast', targetColor), targetColor };
  }

  /** Remove all occupied cells in the selected row and column (including ice/chain/blocks) and score. */
  clearCrossAt(pos: Point): PropClearResult {
    const positions = this._collectCells((_piece, row, col) => row === pos.row || col === pos.col);
    return this._clearCellsForProp(positions, 'prop_crossClear');
  }

  /** Turn a selected board piece directly into a Wild rainbow ball and immediately detect lines! */
  convertToWildAt(pos: Point): WildConvertResult {
    const piece = this._grid[pos.row]?.[pos.col] ?? null;
    if (!piece || piece.kind === 'wild' || piece.kind === 'block') {
      return { converted: false, position: pos, eliminated: [], score: 0 };
    }

    this._undoSnapshot = null;
    const wasFrozen = piece.kind === 'frozen';
    const wasChain = piece.kind === 'chain';
    this._grid[pos.row][pos.col] = { kind: 'wild' };

    const detectedLines = detectLineGroups(this._grid, [pos], this._minLineLength);
    const eliminated = this._flattenLineCells(detectedLines);
    const { allCells, explosionCells } = this._expandEliminationWithBombsAndSplash(eliminated);

    if (allCells.length > 0) {
      this._comboCount = Math.max(1, this._comboCount + 1);
      const turnResult = this._processElimination(
        allCells,
        explosionCells,
        detectedLines,
        'prop_wildPick',
        this._comboCount,
      );
      if (wasFrozen) turnResult.summary.iceBroken += 1;
      if (wasChain) turnResult.summary.chainsBroken += 1;
      const synthesized = this._maybeSynthesizeBonusPiece(detectedLines, pos);
      return {
        converted: true,
        position: pos,
        eliminated: allCells,
        detectedLines,
        bombCells: explosionCells.length > 0 ? explosionCells : undefined,
        changedPieces: turnResult.changedPieces,
        synthesizedPiece: synthesized,
        eliminationSummary: turnResult.summary,
        score: turnResult.score,
      };
    }

    // Even if no immediate line formed, converting an ice/chain ball into wild counts as breaking its shell
    if (wasFrozen || wasChain) {
      const summary: EliminationSummary = {
        lines: [],
        clearedByColor: {},
        iceBroken: wasFrozen ? 1 : 0,
        chainsBroken: wasChain ? 1 : 0,
        blocksBroken: 0,
        combo: 0,
        source: 'prop_wildPick',
      };
      return { converted: true, position: pos, eliminated: [], score: 0, eliminationSummary: summary };
    }

    return { converted: true, position: pos, eliminated: [], score: 0 };
  }

  /** Turn the whole next queue into wild balls. */
  makeNextPiecesWild(): void {
    this._nextPieces = this._nextPieces.map(() => ({ kind: 'wild' as const }));
    this._nextPositions = null;
    EventBus.emit('board:nextColors', this._nextPieces);
  }

  /** Get or compute positions where next balls will land (for landing preview & anti-SL undo) */
  getNextPositions(): Point[] {
    if (this._nextPositions) return this._nextPositions;

    const empty = this.getEmptyCells();
    const positions: Point[] = [];
    const tempEmpty = [...empty];

    const spawnLimit = this._effectiveSpawnCount(tempEmpty.length);
    for (let i = 0; i < spawnLimit && tempEmpty.length > 0; i++) {
      const idx = Math.floor(this._rng() * tempEmpty.length);
      positions.push(tempEmpty.splice(idx, 1)[0]);
    }

    this._nextPositions = positions;
    return positions;
  }

  /** Level-mode soft mercy cushion using noSpawnThreshold when board gets tight */
  private _effectiveSpawnCount(emptyCount: number): number {
    const base = Math.min(this._nextPieces.length, emptyCount);
    if (!this._isLevelMode) return base;
    if (this._enableSynthesis && emptyCount > 1 && emptyCount <= 5) {
      return Math.min(base, 1);
    }
    if (emptyCount > 2 && emptyCount <= this._noSpawnThreshold) {
      return Math.min(base, 2);
    }
    return base;
  }

  // ─── Internal ────────────────────────────────────────────

  private _checkGameOver(): boolean {
    const gameOver = this.getEmptyCells().length === 0;
    if (gameOver) {
      this._gameOver = true;
      if (!this._isDailyMode && this._score > this._bestScore) {
        this._bestScore = this._score;
      }
      EventBus.emit('game:over', this._score);
    }
    return gameOver;
  }

  private _processElimination(
    eliminated: Point[],
    explosionCells: Point[],
    detectedLines: DetectedLine[],
    source: EliminationSummary['source'],
    combo: number,
  ): EliminationResult {
    const baseScore = scoreForLine(eliminated.length, this._minLineLength);
    const comboMultiplier = this._enableSynthesis && combo >= 2 ? (1 + Math.min(combo - 1, 3) * 0.25) : 1;
    const totalScore = Math.round(baseScore * comboMultiplier);
    const explosionSet = new Set(explosionCells.map(p => `${p.row},${p.col}`));
    const changedPieces: ChangedPiece[] = [];
    const clearedByColor: Record<number, number> = {};
    let iceBroken = 0;
    let chainsBroken = 0;
    let blocksBroken = 0;

    for (const p of eliminated) {
      const piece = this._grid[p.row][p.col];
      if (!piece) continue;

      if (piece.kind === 'frozen') iceBroken += 1;
      const pieceColor = getPieceColor(piece);

      const next = explosionSet.has(`${p.row},${p.col}`)
        ? damagePieceByExplosion(piece)
        : damagePieceByLine(piece);

      if (piece.kind === 'chain' && next?.kind !== 'chain') {
        chainsBroken += 1;
      }
      if (piece.kind === 'block' && next === null) {
        blocksBroken += 1;
      }
      if (next === null && pieceColor !== null) {
        clearedByColor[pieceColor] = (clearedByColor[pieceColor] ?? 0) + 1;
      }

      this._grid[p.row][p.col] = next;
      if (next) {
        changedPieces.push({ position: p, piece: clonePiece(next) });
      }
    }

    const summary: EliminationSummary = {
      lines: detectedLines,
      clearedByColor,
      iceBroken,
      chainsBroken,
      blocksBroken,
      combo,
      source,
    };

    this._score += totalScore;
    EventBus.emit('board:eliminated', eliminated, totalScore, summary);
    return { score: totalScore, changedPieces, summary };
  }

  private _collectCells(predicate: (piece: Piece, row: number, col: number) => boolean): Point[] {
    const result: Point[] = [];
    for (let r = 0; r < this._boardSize; r++) {
      for (let c = 0; c < this._boardSize; c++) {
        const piece = this._grid[r][c];
        if (piece && predicate(piece, r, c)) {
          result.push({ row: r, col: c });
        }
      }
    }
    return result;
  }

  private _clearCellsForProp(
    positions: Point[],
    source: 'prop_colorBlast' | 'prop_crossClear',
    propTargetColor?: number,
  ): PropClearResult {
    if (positions.length === 0) return { positions: [], score: 0 };

    const clearedByColor: Record<number, number> = {};
    let iceBroken = 0;
    let chainsBroken = 0;
    let blocksBroken = 0;

    for (const pos of positions) {
      const piece = this._grid[pos.row][pos.col];
      if (!piece) continue;
      if (piece.kind === 'frozen') iceBroken += 1;
      if (piece.kind === 'chain') chainsBroken += 1;
      if (piece.kind === 'block') blocksBroken += 1;
      const color = getPieceColor(piece);
      if (color !== null) {
        clearedByColor[color] = (clearedByColor[color] ?? 0) + 1;
      }
      this._grid[pos.row][pos.col] = null;
    }

    const score = positions.length * 2;
    this._score += score;
    if (!this._isLevelMode && !this._isDailyMode && this._score > this._bestScore) {
      this._bestScore = this._score;
    }
    this._nextPositions = null;
    this._undoSnapshot = null;

    const summary: EliminationSummary = {
      lines: [],
      clearedByColor,
      iceBroken,
      chainsBroken,
      blocksBroken,
      combo: 0,
      source,
      propTargetColor,
    };

    EventBus.emit('board:eliminated', positions, score, summary);
    return { positions, score, summary };
  }

  private _spawnNextBalls(): NewBall[] {
    const empty = this.getEmptyCells();
    const spawned: NewBall[] = [];
    const count = this._effectiveSpawnCount(empty.length);

    const previewPositions = this._nextPositions;
    this._nextPositions = null;

    for (let i = 0; i < count; i++) {
      let pos: Point;
      if (previewPositions && i < previewPositions.length) {
        const pp = previewPositions[i];
        if (this._grid[pp.row]?.[pp.col] === null) {
          pos = pp;
          const emptyIdx = empty.findIndex(e => e.row === pp.row && e.col === pp.col);
          if (emptyIdx !== -1) empty.splice(emptyIdx, 1);
        } else {
          const idx = Math.floor(this._rng() * empty.length);
          pos = empty.splice(idx, 1)[0];
        }
      } else {
        const idx = Math.floor(this._rng() * empty.length);
        pos = empty.splice(idx, 1)[0];
      }

      const piece = clonePiece(this._nextPieces[i]);
      this._grid[pos.row][pos.col] = piece;
      spawned.push({ position: pos, piece });
    }

    EventBus.emit('board:spawned', spawned);
    return spawned;
  }

  private _spawnInitialBalls(): void {
    const empty = this.getEmptyCells();
    const spawned: NewBall[] = [];

    const guaranteed = this._guaranteedInitialPieces.map(kind => createSpecialPiece(kind, this._colorCount, this._rng));
    for (let i = 0; i < this._initialBalls && empty.length > 0; i++) {
      const idx = Math.floor(this._rng() * empty.length);
      const pos = empty.splice(idx, 1)[0];
      const piece = guaranteed[i] ? clonePiece(guaranteed[i]) : this._rollPiece();
      this._grid[pos.row][pos.col] = piece;
      spawned.push({ position: pos, piece });
    }

    EventBus.emit('board:spawned', spawned);
  }

  private _generateNextPieces(guaranteedKinds: readonly PieceSpawnKind[] = []): void {
    this._nextPieces = [];
    for (let i = 0; i < this._ballsPerTurn; i++) {
      const kind = guaranteedKinds[i];
      this._nextPieces.push(kind && kind !== 'block'
        ? createSpecialPiece(kind, this._colorCount, this._rng)
        : this._rollNextPiece()
      );
    }
    this._nextPositions = null;
    EventBus.emit('board:nextColors', this._nextPieces);
  }

  /** Roll a piece, with chance for special pieces in level mode. */
  private _rollPiece(): Piece {
    return rollSpawnPiece(this._colorCount, this._isLevelMode ? this._specialChances : {}, this._rng);
  }

  /** Blocks are board obstacles, so they should only enter through initial setup. */
  private _rollNextPiece(): Piece {
    if (!this._isLevelMode) return rollSpawnPiece(this._colorCount, {}, this._rng);

    const rolled = rollSpawnPiece(this._colorCount, { ...this._specialChances, blockChance: 0 }, this._rng);
    if (rolled.kind !== 'normal' || !this._enableSynthesis) return rolled;

    // Soft DDA: gently nudge normal spawns toward active order colors or existing board clusters
    const preferred = this._collectPreferredColors();
    if (preferred.length === 0) return rolled;

    const emptyCount = this.getEmptyCells().length;
    let affinity = 0.22;
    if (this._turnsWithoutClear >= 3 || emptyCount <= 10) affinity += 0.16;
    affinity += this._mercyBoost * 0.18;

    if (this._rng() < Math.min(0.62, affinity)) {
      const pick = preferred[Math.floor(this._rng() * preferred.length)];
      return createNormalPiece(pick);
    }
    return rolled;
  }

  private _collectPreferredColors(): number[] {
    const pool: number[] = [];
    const orderColors = this._preferredColorsProvider?.() ?? [];
    for (const c of orderColors) {
      if (c >= 0 && c < this._colorCount) {
        pool.push(c, c); // double weight for direct order need
      }
    }

    // Count existing movable/line balls per color to help complete near-lines (3+ of same color on board)
    const counts = new Map<number, number>();
    for (let r = 0; r < this._boardSize; r++) {
      for (let c = 0; c < this._boardSize; c++) {
        const col = getPieceColor(this._grid[r][c]);
        if (col !== null && col < this._colorCount) {
          counts.set(col, (counts.get(col) ?? 0) + 1);
        }
      }
    }
    for (const [col, cnt] of counts.entries()) {
      if (cnt >= 3) pool.push(col);
    }
    return pool;
  }

  /**
   * Clear clutter cells to revive a full/tight board.
   * Classic mode: clears ~1/3 of non-block balls (or explicit maxClear).
   */
  revive(maxClear?: number): Point[] {
    const nonBlock: Point[] = [];
    const allFilled: Point[] = [];
    for (let r = 0; r < this._boardSize; r++) {
      for (let c = 0; c < this._boardSize; c++) {
        const piece = this._grid[r][c];
        if (piece !== null) {
          allFilled.push({ row: r, col: c });
          if (piece.kind !== 'block') nonBlock.push({ row: r, col: c });
        }
      }
    }
    const pool = nonBlock.length >= 6 ? nonBlock : allFilled;
    const clearCount = maxClear !== undefined
      ? Math.min(maxClear, pool.length)
      : Math.max(1, Math.ceil(pool.length / 3));
    const cleared: Point[] = [];
    for (let i = 0; i < clearCount && pool.length > 0; i++) {
      const idx = Math.floor(this._rng() * pool.length);
      const pos = pool.splice(idx, 1)[0];
      this._grid[pos.row][pos.col] = null;
      cleared.push(pos);
    }
    this._gameOver = false;
    this._nextPositions = null;
    this._undoSnapshot = null;
    this._generateNextPieces();
    EventBus.emit('board:revived', cleared);
    return cleared;
  }

  /**
   * B-line level revive: safely removes up to 8 normal clutter balls (preserving ice/chain/block order targets)
   * AND drops 1 bonus rainbow Wild ball onto the board for immediate comeback thrill!
   */
  reviveForLevel(): { cleared: Point[]; wildPos: Point | null } {
    const normalPool: Point[] = [];
    const fallbackPool: Point[] = [];
    for (let r = 0; r < this._boardSize; r++) {
      for (let c = 0; c < this._boardSize; c++) {
        const piece = this._grid[r][c];
        if (!piece) continue;
        if (piece.kind === 'normal') {
          normalPool.push({ row: r, col: c });
        } else if (piece.kind !== 'block' && piece.kind !== 'frozen' && piece.kind !== 'chain') {
          fallbackPool.push({ row: r, col: c });
        }
      }
    }

    const pool = normalPool.length >= 4 ? normalPool : [...normalPool, ...fallbackPool];
    const targetClear = Math.min(8, Math.max(4, Math.ceil(pool.length * 0.45)));
    const cleared: Point[] = [];
    for (let i = 0; i < targetClear && pool.length > 0; i++) {
      const idx = Math.floor(this._rng() * pool.length);
      const pos = pool.splice(idx, 1)[0];
      this._grid[pos.row][pos.col] = null;
      cleared.push(pos);
    }

    // Place 1 bonus rainbow wild ball on an empty cell (prefer center area)
    const empty = this.getEmptyCells();
    let wildPos: Point | null = null;
    if (empty.length > 0) {
      const mid = (this._boardSize - 1) / 2;
      empty.sort((a, b) =>
        (Math.abs(a.row - mid) + Math.abs(a.col - mid)) - (Math.abs(b.row - mid) + Math.abs(b.col - mid))
      );
      wildPos = empty[0];
      this._grid[wildPos.row][wildPos.col] = { kind: 'wild' };
    }

    this._gameOver = false;
    this._nextPositions = null;
    this._undoSnapshot = null;
    this._generateNextPieces();
    EventBus.emit('board:revived', cleared);
    return { cleared, wildPos };
  }

  exportState() {
    return {
      grid: this._grid.map(row => row.map(cloneCell)),
      nextPieces: this._nextPieces.map(clonePiece),
      score: this._score,
      bestScore: this._bestScore,
    };
  }

  loadState(state: ReturnType<typeof this.exportState>): void {
    this._boardSize = state.grid.length || BOARD_SIZE;
    this._grid = state.grid.map(row => row.map(cloneCell));
    this._nextPieces = state.nextPieces.map(clonePiece);
    this._score = state.score;
    this._bestScore = state.bestScore;
    this._gameOver = false;
  }

  /** Restore classic mode from a saved in-progress game. */
  loadClassicState(state: ReturnType<typeof this.exportState>): void {
    this._isLevelMode = false;
    this._isDailyMode = false;
    this._dailySeed = null;
    this._rng = Math.random;
    this._boardSize = BOARD_SIZE;
    this._minLineLength = MIN_LINE_LENGTH;
    this._enableSynthesis = false;
    this._mercyBoost = 0;
    this._preferredColorsProvider = null;
    this._colorCount = CLASSIC_COLOR_COUNT;
    this._initialBalls = INITIAL_BALLS;
    this._ballsPerTurn = BALLS_PER_TURN;
    this._noSpawnThreshold = 99;
    this._specialChances = {};
    this._guaranteedInitialPieces = [];
    this._guaranteedNextPieces = [];
    this._stepsUsed = 0;
    this._comboCount = 0;
    this._turnsWithoutClear = 0;
    this._nextPositions = null;
    this._undoSnapshot = null;
    this.loadState(state);
    EventBus.emit('board:nextColors', this._nextPieces);
    EventBus.emit('ui:scoreChanged', this._score, 0);
  }
}

export interface NewBall {
  position: Point;
  piece: Piece;
}

export interface ChangedPiece {
  position: Point;
  piece: Piece;
}

interface EliminationResult {
  score: number;
  changedPieces: ChangedPiece[];
  summary: EliminationSummary;
}

export interface PropClearResult {
  positions: Point[];
  score: number;
  targetColor?: number;
  summary?: EliminationSummary;
}

export interface WildConvertResult {
  converted: boolean;
  position: Point;
  eliminated: Point[];
  detectedLines?: DetectedLine[];
  bombCells?: Point[];
  changedPieces?: ChangedPiece[];
  synthesizedPiece?: SynthesizedPieceInfo;
  eliminationSummary?: EliminationSummary;
  score: number;
}

export interface MoveResult {
  moved: boolean;
  path?: Point[];
  eliminated: Point[];
  detectedLines?: DetectedLine[];
  autoEliminated?: Point[];
  autoDetectedLines?: DetectedLine[];
  /** Extra cells cleared by bomb explosions or block splash */
  bombCells?: Point[];
  autoBombCells?: Point[];
  changedPieces?: ChangedPiece[];
  autoChangedPieces?: ChangedPiece[];
  synthesizedPiece?: SynthesizedPieceInfo;
  eliminationSummary?: EliminationSummary;
  autoEliminationSummary?: EliminationSummary;
  displacedPreview?: boolean;
  comboCount?: number;
  score: number;
  newBalls: NewBall[];
  gameOver: boolean;
  stepsUsed: number;
}

export const BoardManager = new BoardManagerClass();
