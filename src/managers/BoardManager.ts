import {
  BOARD_SIZE, CLASSIC_COLOR_COUNT, BALLS_PER_TURN, INITIAL_BALLS, scoreForLine,
} from '@/config/GameConfig';
import {
  cloneCell,
  clonePiece,
  createSpecialPiece,
  damagePieceByExplosion,
  damagePieceByLine,
  getPieceColor,
  isBombPiece,
  isMovablePiece,
  rollSpawnPiece,
  type CellValue,
  type Piece,
  type PieceSpawnKind,
  type SpecialPieceChances,
} from '@/config/PieceConfig';
import { findPath, type Point } from '@/systems/PathFinder';
import { detectLines } from '@/systems/LineDetector';
import { EventBus } from '@/core/EventBus';

export type { CellValue, Piece } from '@/config/PieceConfig';

export interface LevelModeConfig extends SpecialPieceChances {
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
  gameOver: boolean;
}

class BoardManagerClass {
  private _grid: CellValue[][] = [];
  private _nextPieces: Piece[] = [];
  private _score = 0;
  private _bestScore = 0;
  private _gameOver = false;
  private _stepsUsed = 0;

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
  get isLevelMode(): boolean { return this._isLevelMode; }
  get isDailyMode(): boolean { return this._isDailyMode; }
  get canUndo(): boolean { return this._undoSnapshot !== null && !this._gameOver; }

  /** Classic mode init */
  init(): void {
    this._isLevelMode = false;
    this._isDailyMode = false;
    this._dailySeed = null;
    this._rng = Math.random;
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
    this._colorCount = CLASSIC_COLOR_COUNT;
    this._initialBalls = INITIAL_BALLS;
    this._ballsPerTurn = BALLS_PER_TURN;
    this._noSpawnThreshold = 99;
    this._specialChances = {};
    this._guaranteedInitialPieces = [];
    this._guaranteedNextPieces = [];
    this._commonInit();
  }

  /** Level mode init with custom parameters */
  initLevel(config: LevelModeConfig): void {
    this._isLevelMode = true;
    this._isDailyMode = false;
    this._dailySeed = null;
    this._rng = Math.random;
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
    this._guaranteedInitialPieces = config.guaranteedInitialPieces ?? [];
    this._guaranteedNextPieces = config.guaranteedNextPieces ?? [];
    this._commonInit();
  }

  /** Level mode init with a deterministic board for forced tutorials. */
  initLevelWithLayout(config: LevelModeConfig, layout: FixedLevelLayout): void {
    this._isLevelMode = true;
    this._isDailyMode = false;
    this._dailySeed = null;
    this._rng = Math.random;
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
    this._guaranteedInitialPieces = [];
    this._guaranteedNextPieces = [];
    this._commonInit(layout);
  }

  private _commonInit(layout?: FixedLevelLayout): void {
    this._grid = Array.from({ length: BOARD_SIZE }, () =>
      Array(BOARD_SIZE).fill(null)
    );
    this._score = 0;
    this._stepsUsed = 0;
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
      if (cell.row < 0 || cell.row >= BOARD_SIZE || cell.col < 0 || cell.col >= BOARD_SIZE) {
        continue;
      }
      const piece = clonePiece(cell.piece);
      this._grid[cell.row][cell.col] = piece;
      spawned.push({ position: { row: cell.row, col: cell.col }, piece });
    }

    this._nextPieces = layout.nextPieces.slice(0, this._ballsPerTurn).map(clonePiece);
    this._nextPositions = layout.nextLandingPositions
      ? layout.nextLandingPositions.slice(0, this._ballsPerTurn).map(pos => ({ ...pos }))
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
    for (let r = 0; r < BOARD_SIZE; r++) {
      for (let c = 0; c < BOARD_SIZE; c++) {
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
    const piece = this._grid[from.row][from.col];
    if (!piece || !isMovablePiece(piece)) return { moved: false, eliminated: [], score: 0, newBalls: [], gameOver: false, stepsUsed: 0 };

    this._grid[from.row][from.col] = null;
    const path = findPath(this._grid, from, to);

    if (!path) {
      this._grid[from.row][from.col] = piece;
      return { moved: false, eliminated: [], score: 0, newBalls: [], gameOver: false, stepsUsed: 0 };
    }

    // Lock nextPositions & capture 1-step undo snapshot before mutating (prevents SL reroll cheating)
    const lockedNextPositions = this.getNextPositions().map(p => ({ ...p }));
    const undoSnapshot: UndoSnapshot = {
      grid: this._grid.map(row => row.map(cloneCell)),
      nextPieces: this._nextPieces.map(clonePiece),
      nextPositions: lockedNextPositions,
      score: this._score,
      stepsUsed: this._stepsUsed,
      gameOver: this._gameOver,
    };
    // Put moved piece back into snapshot at 'from' since we temporarily cleared it below
    undoSnapshot.grid[from.row][from.col] = clonePiece(piece);
    this._undoSnapshot = undoSnapshot;

    this._grid[to.row][to.col] = piece;
    this._stepsUsed++;

    const eliminated = detectLines(this._grid, [to]);

    // Expand elimination with bomb ball chain
    const bombExpanded = this._expandBombElimination(eliminated);
    const allEliminated = bombExpanded.length > eliminated.length ? bombExpanded : eliminated;

    if (allEliminated.length > 0) {
      const bombCells = bombExpanded.length > eliminated.length
        ? bombExpanded.filter(p => !eliminated.some(e => e.row === p.row && e.col === p.col))
        : [];
      const turnResult = this._processElimination(allEliminated, bombCells);

      return {
        moved: true, path, eliminated: allEliminated, score: turnResult.score,
        newBalls: [], gameOver: false, stepsUsed: this._stepsUsed, changedPieces: turnResult.changedPieces,
        bombCells: bombCells.length > 0 ? bombCells : undefined,
      };
    }

    // No elimination - spawn new balls
    const newBalls = this._spawnNextBalls();

    const newBallPositions = newBalls.map(b => b.position);
    const autoEliminated = detectLines(this._grid, newBallPositions);
    const autoExpanded = this._expandBombElimination(autoEliminated);
    const autoBombCells = autoExpanded.length > autoEliminated.length
      ? autoExpanded.filter(p => !autoEliminated.some(e => e.row === p.row && e.col === p.col))
      : [];
    let autoResult: EliminationResult = { score: 0, changedPieces: [] };
    if (autoExpanded.length > 0) {
      autoResult = this._processElimination(autoExpanded, autoBombCells);
    }

    this._generateNextPieces();

    const gameOver = this._checkGameOver();

    return {
      moved: true, path,
      eliminated: [],
      score: autoResult.score, newBalls, gameOver, stepsUsed: this._stepsUsed,
      autoEliminated: autoExpanded.length > 0 ? autoExpanded : undefined,
      autoBombCells: autoBombCells.length > 0 ? autoBombCells : undefined,
      autoChangedPieces: autoResult.changedPieces,
    };
  }

  // ─── Bomb Expansion ──────────────────────────────────────

  private _expandBombElimination(eliminated: Point[]): Point[] {
    if (eliminated.length === 0) return eliminated;

    const resultSet = new Set<string>();
    for (const p of eliminated) resultSet.add(`${p.row},${p.col}`);

    // Find bomb balls in eliminated set and expand 3x3
    const toCheck = [...eliminated];
    while (toCheck.length > 0) {
      const p = toCheck.pop()!;
      if (!isBombPiece(this._grid[p.row][p.col])) continue;

      for (let dr = -1; dr <= 1; dr++) {
        for (let dc = -1; dc <= 1; dc++) {
          const nr = p.row + dr;
          const nc = p.col + dc;
          if (nr < 0 || nr >= BOARD_SIZE || nc < 0 || nc >= BOARD_SIZE) continue;
          if (this._grid[nr][nc] === null) continue;
          const key = `${nr},${nc}`;
          if (!resultSet.has(key)) {
            resultSet.add(key);
            toCheck.push({ row: nr, col: nc });
          }
        }
      }
    }

    return Array.from(resultSet).map(key => {
      const [r, c] = key.split(',').map(Number);
      return { row: r, col: c };
    });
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
    return { ...this._clearCellsForProp(positions), targetColor };
  }

  /** Randomly remove every ball of one existing color (fallback helper). */
  clearRandomColor(): PropClearResult {
    const colors = new Set<number>();
    for (let r = 0; r < BOARD_SIZE; r++) {
      for (let c = 0; c < BOARD_SIZE; c++) {
        const color = getPieceColor(this._grid[r][c]);
        if (color !== null) colors.add(color);
      }
    }

    const colorList = Array.from(colors);
    if (colorList.length === 0) return { positions: [], score: 0 };

    const targetColor = colorList[Math.floor(this._rng() * colorList.length)];
    const positions = this._collectCells((piece) => getPieceColor(piece) === targetColor);
    return { ...this._clearCellsForProp(positions), targetColor };
  }

  /** Remove all occupied cells in the selected row and column (including ice/chain/blocks) and score. */
  clearCrossAt(pos: Point): PropClearResult {
    const positions = this._collectCells((_piece, row, col) => row === pos.row || col === pos.col);
    return this._clearCellsForProp(positions);
  }

  /** Turn a selected board piece directly into a Wild rainbow ball and immediately detect lines! */
  convertToWildAt(pos: Point): WildConvertResult {
    const piece = this._grid[pos.row]?.[pos.col] ?? null;
    if (!piece || piece.kind === 'wild' || piece.kind === 'block') {
      return { converted: false, position: pos, eliminated: [], score: 0 };
    }

    this._undoSnapshot = null;
    this._grid[pos.row][pos.col] = { kind: 'wild' };

    const eliminated = detectLines(this._grid, [pos]);
    const bombExpanded = this._expandBombElimination(eliminated);
    const allEliminated = bombExpanded.length > eliminated.length ? bombExpanded : eliminated;
    if (allEliminated.length > 0) {
      const bombCells = bombExpanded.length > eliminated.length
        ? bombExpanded.filter(p => !eliminated.some(e => e.row === p.row && e.col === p.col))
        : [];
      const turnResult = this._processElimination(allEliminated, bombCells);
      return {
        converted: true,
        position: pos,
        eliminated: allEliminated,
        bombCells: bombCells.length > 0 ? bombCells : undefined,
        changedPieces: turnResult.changedPieces,
        score: turnResult.score,
      };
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
    if (this._isLevelMode && emptyCount > 2 && emptyCount <= this._noSpawnThreshold) {
      return Math.min(base, 2);
    }
    return base;
  }

  // ─── Internal ────────────────────────────────────────────

  private _checkGameOver(): boolean {
    const gameOver = this.getEmptyCells().length === 0;
    if (gameOver) {
      this._gameOver = true;
      if (this._score > this._bestScore) {
        this._bestScore = this._score;
      }
      EventBus.emit('game:over', this._score);
    }
    return gameOver;
  }

  private _processElimination(eliminated: Point[], explosionCells: Point[] = []): EliminationResult {
    const totalScore = scoreForLine(eliminated.length);
    const explosionSet = new Set(explosionCells.map(p => `${p.row},${p.col}`));
    const changedPieces: ChangedPiece[] = [];

    for (const p of eliminated) {
      const piece = this._grid[p.row][p.col];
      if (!piece) continue;
      const next = explosionSet.has(`${p.row},${p.col}`)
        ? damagePieceByExplosion(piece)
        : damagePieceByLine(piece);
      this._grid[p.row][p.col] = next;
      if (next) {
        changedPieces.push({ position: p, piece: clonePiece(next) });
      }
    }
    this._score += totalScore;
    EventBus.emit('board:eliminated', eliminated, totalScore);
    return { score: totalScore, changedPieces };
  }

  private _collectCells(predicate: (piece: Piece, row: number, col: number) => boolean): Point[] {
    const result: Point[] = [];
    for (let r = 0; r < BOARD_SIZE; r++) {
      for (let c = 0; c < BOARD_SIZE; c++) {
        const piece = this._grid[r][c];
        if (piece && predicate(piece, r, c)) {
          result.push({ row: r, col: c });
        }
      }
    }
    return result;
  }

  private _clearCellsForProp(positions: Point[]): PropClearResult {
    if (positions.length === 0) return { positions: [], score: 0 };

    for (const pos of positions) {
      this._grid[pos.row][pos.col] = null;
    }
    const score = positions.length * 2;
    this._score += score;
    if (!this._isLevelMode && !this._isDailyMode && this._score > this._bestScore) {
      this._bestScore = this._score;
    }
    this._nextPositions = null;
    this._undoSnapshot = null;
    EventBus.emit('board:eliminated', positions, score);
    return { positions, score };
  }

  private _spawnNextBalls(): NewBall[] {
    const empty = this.getEmptyCells();
    const spawned: NewBall[] = [];
    const count = this._effectiveSpawnCount(empty.length);

    // Use pre-computed positions if available (from preview)
    const previewPositions = this._nextPositions;
    this._nextPositions = null;

    for (let i = 0; i < count; i++) {
      let pos: Point;
      if (previewPositions && i < previewPositions.length) {
        // Verify the pre-computed position is still empty
        const pp = previewPositions[i];
        if (this._grid[pp.row][pp.col] === null) {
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
    return rollSpawnPiece(this._colorCount, { ...this._specialChances, blockChance: 0 }, this._rng);
  }

  /** Clear ~1/3 of cluttered cells to revive a full/tight board; returns cleared positions for VFX. */
  revive(): Point[] {
    const nonBlock: Point[] = [];
    const allFilled: Point[] = [];
    for (let r = 0; r < BOARD_SIZE; r++) {
      for (let c = 0; c < BOARD_SIZE; c++) {
        const piece = this._grid[r][c];
        if (piece !== null) {
          allFilled.push({ row: r, col: c });
          if (piece.kind !== 'block') nonBlock.push({ row: r, col: c });
        }
      }
    }
    const pool = nonBlock.length >= 9 ? nonBlock : allFilled;
    const clearCount = Math.max(1, Math.ceil(pool.length / 3));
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

  exportState() {
    return {
      grid: this._grid.map(row => row.map(cloneCell)),
      nextPieces: this._nextPieces.map(clonePiece),
      score: this._score,
      bestScore: this._bestScore,
    };
  }

  loadState(state: ReturnType<typeof this.exportState>): void {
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
    this._colorCount = CLASSIC_COLOR_COUNT;
    this._initialBalls = INITIAL_BALLS;
    this._ballsPerTurn = BALLS_PER_TURN;
    this._noSpawnThreshold = 99;
    this._specialChances = {};
    this._guaranteedInitialPieces = [];
    this._guaranteedNextPieces = [];
    this._stepsUsed = 0;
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
}

export interface PropClearResult {
  positions: Point[];
  score: number;
  targetColor?: number;
}

export interface WildConvertResult {
  converted: boolean;
  position: Point;
  eliminated: Point[];
  bombCells?: Point[];
  changedPieces?: ChangedPiece[];
  score: number;
}

export interface MoveResult {
  moved: boolean;
  path?: Point[];
  eliminated: Point[];
  autoEliminated?: Point[];
  /** Extra cells cleared by bomb explosions (subset of eliminated not in the line) */
  bombCells?: Point[];
  /** Extra cells cleared by bomb explosions during automatic next-ball elimination */
  autoBombCells?: Point[];
  changedPieces?: ChangedPiece[];
  autoChangedPieces?: ChangedPiece[];
  score: number;
  newBalls: NewBall[];
  gameOver: boolean;
  stepsUsed: number;
}

export const BoardManager = new BoardManagerClass();
