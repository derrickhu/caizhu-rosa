import {
  BOARD_SIZE, CLASSIC_COLOR_COUNT, BALLS_PER_TURN, INITIAL_BALLS, scoreForLine,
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
  isMysteryPiece,
  isPillarPiece,
  isRocketPiece,
  rollSpawnPiece,
  type CellValue,
  type Piece,
  type PieceSpawnKind,
  type SpecialPieceChances,
} from '@/config/PieceConfig';
import { findPath, type Point } from '@/systems/PathFinder';
import { detectLineDetails, type LineDetectDetails } from '@/systems/LineDetector';
import { EventBus } from '@/core/EventBus';

export type { CellValue, Piece } from '@/config/PieceConfig';

export interface LevelModeConfig extends SpecialPieceChances {
  colorCount: number;
  initialBalls: number;
  ballsPerTurn: number;
  noSpawnThreshold: number;
  guaranteedInitialPieces?: readonly PieceSpawnKind[];
  guaranteedNextPieces?: readonly PieceSpawnKind[];
  /** Gold ×2 double-score ceramic tile coordinates */
  goldTiles?: readonly Point[];
  /** Whether 6-in-a-row synthesizes a Rocket and 7+/cross synthesizes a Wild ball (true from Level 4+) */
  enableSynthesis?: boolean;
  /** Whether Gacha Fever Meter charges during level eliminations (true from Level 3+) */
  enableFever?: boolean;
  /** Level-only anti-frustration color assist probability (0..0.55). Classic/Daily stay 0. */
  mercyBias?: number;
  /** Deterministic RNG seed for reproducible handcrafted/generated level boards */
  rngSeed?: number;
}

export interface FixedLevelLayout {
  initialCells: readonly { row: number; col: number; piece: Piece }[];
  nextPieces: readonly Piece[];
  nextLandingPositions?: readonly Point[];
}

export interface RocketBeam {
  row: number;
  col: number;
  axis: 'h' | 'v';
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
  comboStreak: number;
  gameOver: boolean;
}

const ORTHO_DIRS: readonly [number, number][] = [
  [-1, 0],
  [1, 0],
  [0, -1],
  [0, 1],
];

class BoardManagerClass {
  private _grid: CellValue[][] = [];
  private _nextPieces: Piece[] = [];
  private _score = 0;
  private _bestScore = 0;
  private _gameOver = false;
  private _stepsUsed = 0;
  private _comboStreak = 0;

  private _colorCount = CLASSIC_COLOR_COUNT;
  private _initialBalls = INITIAL_BALLS;
  private _ballsPerTurn = BALLS_PER_TURN;

  private _isLevelMode = false;
  private _isDailyMode = false;
  private _dailySeed: number | null = null;
  private _rng: () => number = Math.random;
  private _noSpawnThreshold = 8;
  private _enableSynthesis = false;
  private _enableFever = false;
  private _mercyBias = 0;
  private _feverGauge = 0;
  private _goldTiles = new Set<string>();
  private _goldTileList: Point[] = [];
  private _specialChances: SpecialPieceChances = {};
  private _guaranteedInitialPieces: readonly PieceSpawnKind[] = [];
  private _guaranteedNextPieces: readonly PieceSpawnKind[] = [];
  private _lastReviveWildPos: Point | null = null;

  /** Pre-computed next ball positions for position preview & anti-SL undo */
  private _nextPositions: Point[] | null = null;
  private _undoSnapshot: UndoSnapshot | null = null;

  get grid(): CellValue[][] { return this._grid; }
  get nextColors(): Piece[] { return this._nextPieces; }
  get score(): number { return this._score; }
  get bestScore(): number { return this._bestScore; }
  get gameOver(): boolean { return this._gameOver; }
  get stepsUsed(): number { return this._stepsUsed; }
  get comboStreak(): number { return this._comboStreak; }
  get isLevelMode(): boolean { return this._isLevelMode; }
  get isDailyMode(): boolean { return this._isDailyMode; }
  get enableFever(): boolean { return this._enableFever; }
  get feverGauge(): number { return this._feverGauge; }
  get lastReviveWildPos(): Point | null { return this._lastReviveWildPos; }
  get goldTiles(): readonly Point[] { return this._goldTileList; }
  get canUndo(): boolean { return this._undoSnapshot !== null && !this._gameOver; }

  isGoldTile(row: number, col: number): boolean {
    return this._goldTiles.has(`${row},${col}`);
  }

  /** Classic mode init (100% pure original fair rules) */
  init(): void {
    this._isLevelMode = false;
    this._isDailyMode = false;
    this._dailySeed = null;
    this._rng = Math.random;
    this._colorCount = CLASSIC_COLOR_COUNT;
    this._initialBalls = INITIAL_BALLS;
    this._ballsPerTurn = BALLS_PER_TURN;
    this._noSpawnThreshold = 99;
    this._enableSynthesis = false;
    this._enableFever = false;
    this._mercyBias = 0;
    this._setGoldTiles([]);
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
    this._enableSynthesis = false;
    this._enableFever = false;
    this._mercyBias = 0;
    this._setGoldTiles([]);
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
    this._rng = config.rngSeed !== undefined ? createMulberry32(config.rngSeed) : Math.random;
    this._colorCount = config.colorCount;
    this._initialBalls = config.initialBalls;
    this._ballsPerTurn = config.ballsPerTurn;
    this._noSpawnThreshold = config.noSpawnThreshold;
    this._enableSynthesis = Boolean(config.enableSynthesis);
    this._enableFever = Boolean(config.enableFever);
    this._mercyBias = Math.max(0, Math.min(0.6, config.mercyBias ?? 0));
    this._setGoldTiles(config.goldTiles ?? []);
    this._specialChances = {
      wildBallChance: config.wildBallChance ?? 0,
      bombBallChance: config.bombBallChance ?? 0,
      rocketBallChance: config.rocketBallChance ?? 0,
      frozenBallChance: config.frozenBallChance ?? 0,
      chainBallChance: config.chainBallChance ?? 0,
      blockChance: config.blockChance ?? 0,
      mysteryChance: config.mysteryChance ?? 0,
    };
    this._guaranteedInitialPieces = config.guaranteedInitialPieces ?? [];
    this._guaranteedNextPieces = config.guaranteedNextPieces ?? [];
    this._commonInit();
  }

  /** Level mode init with a deterministic board layout (handcrafted or seeded blueprint). */
  initLevelWithLayout(config: LevelModeConfig, layout: FixedLevelLayout): void {
    this._isLevelMode = true;
    this._isDailyMode = false;
    this._dailySeed = null;
    this._rng = config.rngSeed !== undefined ? createMulberry32(config.rngSeed) : Math.random;
    this._colorCount = config.colorCount;
    this._initialBalls = config.initialBalls;
    this._ballsPerTurn = config.ballsPerTurn;
    this._noSpawnThreshold = config.noSpawnThreshold;
    this._enableSynthesis = Boolean(config.enableSynthesis);
    this._enableFever = Boolean(config.enableFever);
    this._mercyBias = Math.max(0, Math.min(0.6, config.mercyBias ?? 0));
    this._setGoldTiles(config.goldTiles ?? []);
    this._specialChances = {
      wildBallChance: config.wildBallChance ?? 0,
      bombBallChance: config.bombBallChance ?? 0,
      rocketBallChance: config.rocketBallChance ?? 0,
      frozenBallChance: config.frozenBallChance ?? 0,
      chainBallChance: config.chainBallChance ?? 0,
      blockChance: config.blockChance ?? 0,
      mysteryChance: config.mysteryChance ?? 0,
    };
    this._guaranteedInitialPieces = [];
    this._guaranteedNextPieces = [];
    this._commonInit(layout);
  }

  private _setGoldTiles(tiles: readonly Point[]): void {
    this._goldTiles.clear();
    this._goldTileList = [];
    for (const p of tiles) {
      if (p.row >= 0 && p.row < BOARD_SIZE && p.col >= 0 && p.col < BOARD_SIZE) {
        const key = `${p.row},${p.col}`;
        if (!this._goldTiles.has(key)) {
          this._goldTiles.add(key);
          this._goldTileList.push({ row: p.row, col: p.col });
        }
      }
    }
  }

  private _commonInit(layout?: FixedLevelLayout): void {
    this._grid = Array.from({ length: BOARD_SIZE }, () =>
      Array(BOARD_SIZE).fill(null)
    );
    this._score = 0;
    this._stepsUsed = 0;
    this._comboStreak = 0;
    this._feverGauge = 0;
    this._lastReviveWildPos = null;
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

  /**
   * Pure zero-side-effect lookahead: returns true if moving the piece at `from` to empty cell `to`
   * would immediately form a 5+ match elimination!
   */
  wouldMoveTriggerMatch(from: Point, to: Point): boolean {
    const piece = this._grid[from.row]?.[from.col] ?? null;
    if (!piece || !isMovablePiece(piece)) return false;
    if ((from.row === to.row && from.col === to.col) || this._grid[to.row]?.[to.col] !== null) {
      return false;
    }
    this._grid[from.row][from.col] = null;
    this._grid[to.row][to.col] = piece;
    try {
      return detectLineDetails(this._grid, [to]).cells.length > 0;
    } finally {
      this._grid[to.row][to.col] = null;
      this._grid[from.row][from.col] = piece;
    }
  }

  // ─── Core Move ───────────────────────────────────────────

  moveBall(from: Point, to: Point): MoveResult {
    const piece = this._grid[from.row][from.col];
    if (!piece || !isMovablePiece(piece)) {
      return { moved: false, eliminated: [], score: 0, newBalls: [], gameOver: false, stepsUsed: this._stepsUsed };
    }

    this._grid[from.row][from.col] = null;
    const path = findPath(this._grid, from, to);

    if (!path) {
      this._grid[from.row][from.col] = piece;
      return { moved: false, eliminated: [], score: 0, newBalls: [], gameOver: false, stepsUsed: this._stepsUsed };
    }

    // Lock nextPositions & capture 1-step undo snapshot before mutating
    const lockedNextPositions = this.getNextPositions().map(p => ({ ...p }));
    const undoSnapshot: UndoSnapshot = {
      grid: this._grid.map(row => row.map(cloneCell)),
      nextPieces: this._nextPieces.map(clonePiece),
      nextPositions: lockedNextPositions,
      score: this._score,
      stepsUsed: this._stepsUsed,
      comboStreak: this._comboStreak,
      gameOver: this._gameOver,
    };
    undoSnapshot.grid[from.row][from.col] = clonePiece(piece);
    this._undoSnapshot = undoSnapshot;

    this._grid[to.row][to.col] = piece;
    this._stepsUsed++;

    const lineDetails = detectLineDetails(this._grid, [to]);
    if (lineDetails.cells.length > 0) {
      this._comboStreak = this._isLevelMode ? this._comboStreak + 1 : 1;
      const expanded = this._expandSpecialEffects(lineDetails.cells);
      const turnResult = this._processElimination(
        lineDetails.cells,
        expanded.allCells,
        expanded.blastCells,
        lineDetails,
        to,
      );
      const feverDrop = this._chargeFever(turnResult.clearedCells.length, this._comboStreak);
      // Anti-softlock: if a glorious match/rocket wipes every movable piece off the board, spawn next wave!
      let autoRefill: NewBall[] = [];
      if (!this._hasMovablePiece()) {
        autoRefill = this._spawnNextBalls();
        this._generateNextPieces();
      }

      return {
        moved: true,
        path,
        eliminated: turnResult.clearedCells,
        score: turnResult.score,
        newBalls: autoRefill,
        gameOver: false,
        stepsUsed: this._stepsUsed,
        changedPieces: turnResult.changedPieces,
        bombCells: expanded.blastCells.length > 0 ? expanded.blastCells : undefined,
        rocketBeams: expanded.rocketBeams.length > 0 ? expanded.rocketBeams : undefined,
        synthesizedPiece: turnResult.synthesizedPiece,
        comboStreak: this._comboStreak,
        goldMultiplier: turnResult.goldMultiplier,
        revealedMysteries: turnResult.revealedMysteries,
        feverDrop,
      };
    }

    // No direct elimination -> reset streak and spawn new balls
    this._comboStreak = 0;
    const newBalls = this._spawnNextBalls();

    const newBallPositions = newBalls.map(b => b.position);
    const autoDetails = detectLineDetails(this._grid, newBallPositions);
    let autoEliminated: Point[] | undefined;
    let autoBombCells: Point[] | undefined;
    let autoRocketBeams: RocketBeam[] | undefined;
    let autoChangedPieces: ChangedPiece[] | undefined;
    let autoRevealedMysteries: Point[] | undefined;
    let autoScore = 0;
    let autoGoldMul = 1;

    if (autoDetails.cells.length > 0) {
      this._comboStreak = this._isLevelMode ? 1 : 0;
      const expanded = this._expandSpecialEffects(autoDetails.cells);
      const autoResult = this._processElimination(
        autoDetails.cells,
        expanded.allCells,
        expanded.blastCells,
        autoDetails,
        null,
      );
      autoScore = autoResult.score;
      autoEliminated = autoResult.clearedCells;
      autoBombCells = expanded.blastCells.length > 0 ? expanded.blastCells : undefined;
      autoRocketBeams = expanded.rocketBeams.length > 0 ? expanded.rocketBeams : undefined;
      autoChangedPieces = autoResult.changedPieces;
      autoGoldMul = autoResult.goldMultiplier;
      autoRevealedMysteries = autoResult.revealedMysteries;
    }

    const feverDrop = autoScore > 0 ? this._chargeFever(autoEliminated?.length ?? 0, this._comboStreak) : undefined;
    this._generateNextPieces();
    const gameOver = this._checkGameOver();

    return {
      moved: true,
      path,
      eliminated: [],
      score: autoScore,
      newBalls,
      gameOver,
      stepsUsed: this._stepsUsed,
      autoEliminated,
      autoBombCells,
      autoRocketBeams,
      autoChangedPieces,
      comboStreak: this._comboStreak,
      goldMultiplier: autoGoldMul > 1 ? autoGoldMul : undefined,
      revealedMysteries: autoRevealedMysteries,
      feverDrop,
    };
  }

  /**
   * Double-tap an active Rocket piece on the board to launch its row/col laser beam immediately!
   * Chain-detonates any bombs or other rockets in its path, cracks crates/mystery boxes, and
   * does NOT spawn 3 penalty balls.
   */
  activateRocketAt(pos: Point): RocketActivateResult {
    const piece = this._grid[pos.row]?.[pos.col] ?? null;
    if (!isRocketPiece(piece)) {
      return { activated: false, eliminated: [], score: 0 };
    }

    this._undoSnapshot = null;
    this._stepsUsed++;
    this._comboStreak = this._isLevelMode ? this._comboStreak + 1 : 1;

    const expanded = this._expandSpecialEffects([pos]);
    const blastSet = new Set(expanded.allCells.map((p) => `${p.row},${p.col}`));
    const blastList = expanded.allCells;
    const hitGold = blastList.some((p) => this.isGoldTile(p.row, p.col));
    const goldMultiplier = hitGold ? 2 : 1;

    const changedPieces: ChangedPiece[] = [];
    const revealedMysteries: Point[] = [];
    const clearedCells: Point[] = [];
    let bonusScore = 0;

    for (const p of blastList) {
      const cell = this._grid[p.row][p.col];
      if (!cell || isPillarPiece(cell)) continue;
      clearedCells.push(p);
      if (isMysteryPiece(cell)) {
        const revealed = this._rollMysteryReveal();
        this._grid[p.row][p.col] = revealed;
        changedPieces.push({ position: p, piece: clonePiece(revealed) });
        revealedMysteries.push(p);
        bonusScore += 8;
        continue;
      }
      if (isBlockPiece(cell)) {
        const next = damagePieceByExplosion(cell);
        this._grid[p.row][p.col] = next;
        if (next) changedPieces.push({ position: p, piece: clonePiece(next) });
        else bonusScore += 6;
        continue;
      }
      if (cell.kind === 'chain') {
        const next = damagePieceByExplosion(cell);
        this._grid[p.row][p.col] = next;
        if (next) changedPieces.push({ position: p, piece: clonePiece(next) });
        bonusScore += 8;
        continue;
      }
      const next = damagePieceByExplosion(cell);
      this._grid[p.row][p.col] = next;
      if (next) {
        changedPieces.push({ position: p, piece: clonePiece(next) });
      }
    }

    const baseScore = Math.max(8, clearedCells.length * 2) + bonusScore;
    const streakMul = this._getStreakMultiplier();
    const totalScore = Math.round(baseScore * goldMultiplier * streakMul);

    this._score += totalScore;
    this._nextPositions = null;
    const feverDrop = this._chargeFever(clearedCells.length, this._comboStreak);
    let autoRefill: NewBall[] = [];
    if (!this._hasMovablePiece()) {
      autoRefill = this._spawnNextBalls();
      this._generateNextPieces();
    }
    EventBus.emit('board:eliminated', clearedCells, totalScore);

    return {
      activated: true,
      eliminated: clearedCells,
      bombCells: blastList.filter((p) => p.row !== pos.row || p.col !== pos.col),
      rocketBeams: expanded.rocketBeams,
      changedPieces,
      revealedMysteries: revealedMysteries.length > 0 ? revealedMysteries : undefined,
      feverDrop,
      newBalls: autoRefill.length > 0 ? autoRefill : undefined,
      score: totalScore,
      comboStreak: this._comboStreak,
      goldMultiplier: goldMultiplier > 1 ? goldMultiplier : undefined,
      // Ensure unused set ref stays tidy
      _blastCount: blastSet.size,
    };
  }

  // ─── Special Chain Reaction Expansion (Bombs + Rockets!) ─

  private _expandSpecialEffects(seedCells: Point[]): {
    allCells: Point[];
    blastCells: Point[];
    rocketBeams: RocketBeam[];
  } {
    if (seedCells.length === 0) return { allCells: [], blastCells: [], rocketBeams: [] };

    const seedSet = new Set(seedCells.map((p) => `${p.row},${p.col}`));
    const resultSet = new Set<string>(seedSet);
    const triggeredSpecials = new Set<string>();
    const rocketBeams: RocketBeam[] = [];
    const queue = [...seedCells];

    while (queue.length > 0) {
      const p = queue.pop()!;
      const key = `${p.row},${p.col}`;
      if (triggeredSpecials.has(key)) continue;
      const cell = this._grid[p.row]?.[p.col];
      if (!cell) continue;

      if (isBombPiece(cell)) {
        triggeredSpecials.add(key);
        for (let dr = -1; dr <= 1; dr++) {
          for (let dc = -1; dc <= 1; dc++) {
            const nr = p.row + dr;
            const nc = p.col + dc;
            if (nr < 0 || nr >= BOARD_SIZE || nc < 0 || nc >= BOARD_SIZE) continue;
            const target = this._grid[nr][nc];
            if (!target || isPillarPiece(target)) continue;
            const nKey = `${nr},${nc}`;
            if (!resultSet.has(nKey)) {
              resultSet.add(nKey);
              queue.push({ row: nr, col: nc });
            }
          }
        }
      } else if (isRocketPiece(cell)) {
        triggeredSpecials.add(key);
        rocketBeams.push({ row: p.row, col: p.col, axis: cell.axis });
        for (let i = 0; i < BOARD_SIZE; i++) {
          const nr = cell.axis === 'h' ? p.row : i;
          const nc = cell.axis === 'h' ? i : p.col;
          const target = this._grid[nr][nc];
          if (!target || isPillarPiece(target)) continue;
          const nKey = `${nr},${nc}`;
          if (!resultSet.has(nKey)) {
            resultSet.add(nKey);
            queue.push({ row: nr, col: nc });
          }
        }
      }
    }

    const allCells = Array.from(resultSet).map((key) => {
      const [r, c] = key.split(',').map(Number);
      return { row: r, col: c };
    });
    const blastCells = allCells.filter((p) => !seedSet.has(`${p.row},${p.col}`));
    return { allCells, blastCells, rocketBeams };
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
    this._comboStreak = snap.comboStreak;
    this._gameOver = false;
    EventBus.emit('board:nextColors', this._nextPieces);
    EventBus.emit('ui:scoreChanged', this._score, 0);
    return true;
  }

  // ─── Prop Actions (Upgraded with Match-3 Synergies!) ─────

  /** Clear every ball of the chosen ball's color (including frozen/chained of that color!). */
  clearColorAt(pos: Point): PropClearResult {
    const piece = this._grid[pos.row]?.[pos.col] ?? null;
    const targetColor = getPieceColor(piece);
    if (targetColor === null) return { positions: [], score: 0 };
    const positions = this._collectCells((p) => getPieceColor(p) === targetColor);
    return { ...this._clearCellsForProp(positions, false), targetColor };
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
    return { ...this._clearCellsForProp(positions, false), targetColor };
  }

  /** Remove all non-pillar cells in selected row + col, chain-detonating rockets/bombs & cracking mystery boxes! */
  clearCrossAt(pos: Point): PropClearResult {
    const seed = this._collectCells(
      (piece, row, col) => !isPillarPiece(piece) && (row === pos.row || col === pos.col),
    );
    return this._clearCellsForProp(seed, true);
  }

  /** Turn a selected board piece directly into a Wild rainbow ball and immediately detect lines! */
  convertToWildAt(pos: Point): WildConvertResult {
    const piece = this._grid[pos.row]?.[pos.col] ?? null;
    if (!piece || piece.kind === 'wild' || piece.kind === 'block' || piece.kind === 'mystery' || piece.kind === 'pillar') {
      return { converted: false, position: pos, eliminated: [], score: 0 };
    }

    this._undoSnapshot = null;
    this._grid[pos.row][pos.col] = { kind: 'wild' };

    const lineDetails = detectLineDetails(this._grid, [pos]);
    if (lineDetails.cells.length > 0) {
      this._comboStreak = this._isLevelMode ? this._comboStreak + 1 : 1;
      const expanded = this._expandSpecialEffects(lineDetails.cells);
      const turnResult = this._processElimination(
        lineDetails.cells,
        expanded.allCells,
        expanded.blastCells,
        lineDetails,
        pos,
      );
      return {
        converted: true,
        position: pos,
        eliminated: turnResult.clearedCells,
        bombCells: expanded.blastCells.length > 0 ? expanded.blastCells : undefined,
        rocketBeams: expanded.rocketBeams.length > 0 ? expanded.rocketBeams : undefined,
        changedPieces: turnResult.changedPieces,
        synthesizedPiece: turnResult.synthesizedPiece,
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

  /** Classic rescue: re-roll the 3 upcoming preview pieces and landing positions. */
  rerollNextPieces(): Piece[] {
    this._generateNextPieces();
    return this._nextPieces.map(clonePiece);
  }

  /** Place pre-level Win-Streak airdrop boosters cleanly onto safe empty outer/open tiles. */
  spawnStreakBoosters(boosters: readonly Piece[]): ChangedPiece[] {
    if (!boosters || boosters.length === 0) return [];
    const empty = this.getEmptyCells().filter((p) => !this.isGoldTile(p.row, p.col));
    const pool = empty.length >= boosters.length ? empty : this.getEmptyCells();
    // Prefer rows 1..7 & cols 1..7 away from tight dead-end corners
    pool.sort((a, b) => {
      const da = Math.abs(a.row - 4) + Math.abs(a.col - 4);
      const db = Math.abs(b.row - 4) + Math.abs(b.col - 4);
      return da - db;
    });
    const drops: ChangedPiece[] = [];
    for (const raw of boosters) {
      if (pool.length === 0) break;
      const idx = Math.min(pool.length - 1, Math.floor(pool.length * 0.28 + this._rng() * pool.length * 0.44));
      const pos = pool.splice(idx, 1)[0];
      const piece = clonePiece(raw);
      if (piece.kind === 'bomb') {
        piece.color = this._pickMostPopulousColor();
      }
      this._grid[pos.row][pos.col] = piece;
      drops.push({ position: pos, piece: clonePiece(piece) });
    }
    this._nextPositions = null;
    return drops;
  }

  /** Charge the Gacha Fever Meter after a match; auto-triggers an airdrop powerup at 100! */
  private _chargeFever(clearedCount: number, comboStreak: number): ChangedPiece | undefined {
    if (!this._isLevelMode || !this._enableFever || clearedCount <= 0) return undefined;
    const gain = 34 + Math.max(0, clearedCount - 5) * 7 + (comboStreak >= 2 ? 14 : 0);
    this._feverGauge += gain;
    let dropped: ChangedPiece | undefined;
    if (this._feverGauge >= 100) {
      this._feverGauge = Math.min(25, this._feverGauge - 100);
      dropped = this.triggerFeverDrop() ?? undefined;
    }
    EventBus.emit('fever:changed', this._feverGauge, !!dropped);
    return dropped;
  }

  /** Upgrade a normal non-critical piece (or fill an empty cell) into a surprise powerup! */
  triggerFeverDrop(): ChangedPiece | null {
    const r = this._rng();
    const piece: Piece =
      r < 0.50 ? { kind: 'rocket', axis: this._rng() < 0.5 ? 'h' : 'v' }
        : r < 0.85 ? { kind: 'wild' }
        : { kind: 'bomb', color: this._pickMostPopulousColor() };

    const normals: Point[] = [];
    for (let row = 0; row < BOARD_SIZE; row++) {
      for (let col = 0; col < BOARD_SIZE; col++) {
        const cell = this._grid[row][col];
        if (cell && cell.kind === 'normal') {
          normals.push({ row, col });
        }
      }
    }
    let target: Point | null = null;
    if (normals.length > 0) {
      target = normals[Math.floor(this._rng() * normals.length)];
    } else {
      const empties = this.getEmptyCells();
      if (empties.length > 0) target = empties[Math.floor(this._rng() * empties.length)];
    }
    if (!target) return null;
    this._grid[target.row][target.col] = piece;
    this._nextPositions = null;
    return { position: target, piece: clonePiece(piece) };
  }

  /** Lightweight idle smart hint: finds any 1-move 5-in-a-row match (zero board mutation!). */
  findOneMoveHint(): { from: Point; to: Point } | null {
    const movables: Point[] = [];
    const empties: Point[] = [];
    for (let r = 0; r < BOARD_SIZE; r++) {
      for (let c = 0; c < BOARD_SIZE; c++) {
        const cell = this._grid[r][c];
        if (!cell) empties.push({ row: r, col: c });
        else if (isMovablePiece(cell)) movables.push({ row: r, col: c });
      }
    }
    if (movables.length === 0 || empties.length === 0) return null;
    for (const from of movables) {
      const piece = this._grid[from.row][from.col]!;
      this._grid[from.row][from.col] = null;
      for (const to of empties) {
        this._grid[to.row][to.col] = piece;
        const det = detectLineDetails(this._grid, [to]);
        this._grid[to.row][to.col] = null;
        if (det.cells.length > 0) {
          this._grid[from.row][from.col] = piece;
          if (findPath(this._grid, from, to)) {
            return { from, to };
          }
          this._grid[from.row][from.col] = null;
        }
      }
      this._grid[from.row][from.col] = piece;
    }
    return null;
  }

  private _pickMostPopulousColor(): number {
    const counts = new Array<number>(this._colorCount).fill(0);
    for (let r = 0; r < BOARD_SIZE; r++) {
      for (let c = 0; c < BOARD_SIZE; c++) {
        const col = getPieceColor(this._grid[r][c]);
        if (col !== null && col >= 0 && col < this._colorCount) counts[col]++;
      }
    }
    let bestColor = 0;
    let bestCount = -1;
    for (let i = 0; i < this._colorCount; i++) {
      if (counts[i] > bestCount) { bestCount = counts[i]; bestColor = i; }
    }
    return bestColor;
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

  private _getStreakMultiplier(): number {
    if (!this._isLevelMode) return 1;
    if (this._comboStreak >= 3) return 2.0;
    if (this._comboStreak === 2) return 1.5;
    return 1.0;
  }

  /** Smart Blindbox Mystery reveal: picks the board's most populous color (70%) or surprise bomb (18%) / wild (12%)! */
  private _rollMysteryReveal(): Piece {
    const counts = new Array<number>(this._colorCount).fill(0);
    for (let r = 0; r < BOARD_SIZE; r++) {
      for (let c = 0; c < BOARD_SIZE; c++) {
        const col = getPieceColor(this._grid[r][c]);
        if (col !== null && col >= 0 && col < this._colorCount) {
          counts[col]++;
        }
      }
    }
    let bestColor = 0;
    let bestCount = -1;
    for (let i = 0; i < this._colorCount; i++) {
      if (counts[i] > bestCount) {
        bestCount = counts[i];
        bestColor = i;
      }
    }
    const r = this._rng();
    if (r < 0.12) return { kind: 'wild' };
    if (r < 0.30) return { kind: 'bomb', color: bestColor };
    return createNormalPiece(bestColor);
  }

  private _hasMovablePiece(): boolean {
    for (let r = 0; r < BOARD_SIZE; r++) {
      for (let c = 0; c < BOARD_SIZE; c++) {
        if (isMovablePiece(this._grid[r][c])) return true;
      }
    }
    return false;
  }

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

  private _processElimination(
    lineCells: Point[],
    allEliminated: Point[],
    explosionCells: Point[],
    lineDetails: LineDetectDetails,
    synthesisOrigin: Point | null,
  ): EliminationResult {
    const explosionSet = new Set(explosionCells.map((p) => `${p.row},${p.col}`));
    const elimSet = new Set(allEliminated.map((p) => `${p.row},${p.col}`));
    const changedPieces: ChangedPiece[] = [];
    const revealedMysteries: Point[] = [];
    const clearedCells: Point[] = [...allEliminated];
    let bonusScore = 0;

    // 1. Apply damage to every cell directly in lineCells or blastCells
    for (const p of allEliminated) {
      const piece = this._grid[p.row][p.col];
      if (!piece || isPillarPiece(piece)) continue;

      if (isMysteryPiece(piece)) {
        const revealed = this._rollMysteryReveal();
        this._grid[p.row][p.col] = revealed;
        changedPieces.push({ position: p, piece: clonePiece(revealed) });
        revealedMysteries.push(p);
        bonusScore += 8;
        continue;
      }

      const wasChain = piece.kind === 'chain';
      const wasBlock = piece.kind === 'block';
      const next = explosionSet.has(`${p.row},${p.col}`)
        ? damagePieceByExplosion(piece)
        : damagePieceByLine(piece);
      this._grid[p.row][p.col] = next;
      if (next) {
        changedPieces.push({ position: p, piece: clonePiece(next) });
      } else if (wasBlock) {
        bonusScore += 6;
      }
      if (wasChain && (!next || next.kind === 'normal')) {
        bonusScore += 8;
      }
    }

    // 2. Match-3 Adjacent Crate & Blindbox Mystery Crack (orthogonally adjacent to matched lineCells!)
    if (this._isLevelMode) {
      const adjHit = new Set<string>();
      for (const lp of lineCells) {
        for (const [dr, dc] of ORTHO_DIRS) {
          const nr = lp.row + dr;
          const nc = lp.col + dc;
          if (nr < 0 || nr >= BOARD_SIZE || nc < 0 || nc >= BOARD_SIZE) continue;
          const nKey = `${nr},${nc}`;
          if (elimSet.has(nKey) || adjHit.has(nKey)) continue;
          const adj = this._grid[nr][nc];
          if (!adj) continue;

          if (isBlockPiece(adj)) {
            adjHit.add(nKey);
            const pt = { row: nr, col: nc };
            const next = damagePieceByExplosion(adj);
            this._grid[nr][nc] = next;
            clearedCells.push(pt);
            if (next) {
              changedPieces.push({ position: pt, piece: clonePiece(next) });
            } else {
              bonusScore += 6;
            }
          } else if (isMysteryPiece(adj)) {
            adjHit.add(nKey);
            const pt = { row: nr, col: nc };
            const revealed = this._rollMysteryReveal();
            this._grid[nr][nc] = revealed;
            clearedCells.push(pt);
            changedPieces.push({ position: pt, piece: clonePiece(revealed) });
            revealedMysteries.push(pt);
            bonusScore += 8;
          }
        }
      }
    }

    // 3. Match-3 Super-Line Synthesis (6-in-a-row -> Candy Rocket; 7+ or Cross-Line -> Wild Rainbow Ball!)
    let synthesizedPiece: ChangedPiece | undefined;
    if (this._isLevelMode && this._enableSynthesis && synthesisOrigin) {
      const spot = this._grid[synthesisOrigin.row][synthesisOrigin.col];
      if (spot === null) {
        let synth: Piece | null = null;
        if (lineDetails.maxLineLength >= 7 || lineDetails.lineCount >= 2) {
          synth = { kind: 'wild' };
        } else if (lineDetails.maxLineLength === 6) {
          synth = { kind: 'rocket', axis: lineDetails.primaryAxis };
        }
        if (synth) {
          this._grid[synthesisOrigin.row][synthesisOrigin.col] = synth;
          synthesizedPiece = { position: { ...synthesisOrigin }, piece: clonePiece(synth) };
          changedPieces.push(synthesizedPiece);
        }
      }
    }

    // 4. Calculate Score (Base Line + Blast Extras + Obstacle Bonus) × Gold Tile ×2 × Combo Streak!
    const lineScore = scoreForLine(lineCells.length);
    const blastExtraScore = explosionCells.length * 2;
    const hitGold = this._isLevelMode && allEliminated.some((p) => this.isGoldTile(p.row, p.col));
    const goldMultiplier = hitGold ? 2 : 1;
    const streakMul = this._getStreakMultiplier();
    const totalScore = Math.round((lineScore + blastExtraScore + bonusScore) * goldMultiplier * streakMul);

    this._score += totalScore;
    EventBus.emit('board:eliminated', clearedCells, totalScore);

    return {
      score: totalScore,
      changedPieces,
      clearedCells,
      synthesizedPiece,
      goldMultiplier,
      revealedMysteries: revealedMysteries.length > 0 ? revealedMysteries : undefined,
    };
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

  private _clearCellsForProp(seedPositions: Point[], chainSpecials: boolean): PropClearResult {
    if (seedPositions.length === 0) return { positions: [], score: 0 };

    const expanded = chainSpecials
      ? this._expandSpecialEffects(seedPositions)
      : { allCells: seedPositions, blastCells: [], rocketBeams: [] };

    const changedPieces: ChangedPiece[] = [];
    const clearedPositions: Point[] = [];
    for (const pos of expanded.allCells) {
      const cell = this._grid[pos.row][pos.col];
      if (!cell || isPillarPiece(cell)) continue;
      clearedPositions.push(pos);
      if (isMysteryPiece(cell)) {
        const revealed = this._rollMysteryReveal();
        this._grid[pos.row][pos.col] = revealed;
        changedPieces.push({ position: pos, piece: clonePiece(revealed) });
      } else {
        this._grid[pos.row][pos.col] = null;
      }
    }
    const score = clearedPositions.length * 2;
    this._score += score;
    if (!this._isLevelMode && !this._isDailyMode && this._score > this._bestScore) {
      this._bestScore = this._score;
    }
    this._nextPositions = null;
    this._undoSnapshot = null;
    EventBus.emit('board:eliminated', clearedPositions, score);
    return {
      positions: clearedPositions,
      score,
      changedPieces: changedPieces.length > 0 ? changedPieces : undefined,
      rocketBeams: expanded.rocketBeams.length > 0 ? expanded.rocketBeams : undefined,
    };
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
      if (kind && kind !== 'block') {
        this._nextPieces.push(createSpecialPiece(kind, this._colorCount, this._rng));
      } else if (i === 0 && this._isLevelMode && this._mercyBias > 0 && this._rng() < this._mercyBias) {
        const activeColor = this._pickMercyColor();
        this._nextPieces.push(createNormalPiece(activeColor));
      } else {
        this._nextPieces.push(this._rollNextPiece());
      }
    }
    this._nextPositions = null;
    EventBus.emit('board:nextColors', this._nextPieces);
  }

  private _pickMercyColor(): number {
    const counts = new Array<number>(this._colorCount).fill(0);
    for (let r = 0; r < BOARD_SIZE; r++) {
      for (let c = 0; c < BOARD_SIZE; c++) {
        const col = getPieceColor(this._grid[r][c]);
        if (col !== null && col >= 0 && col < this._colorCount) counts[col]++;
      }
    }
    const candidates: number[] = [];
    for (let i = 0; i < this._colorCount; i++) {
      if (counts[i] >= 3) candidates.push(i);
    }
    if (candidates.length > 0) {
      return candidates[Math.floor(this._rng() * candidates.length)];
    }
    return this._pickMostPopulousColor();
  }

  private _rollPiece(): Piece {
    return rollSpawnPiece(this._colorCount, this._isLevelMode ? this._specialChances : {}, this._rng);
  }

  /** Blocks only enter through initial layout; mystery boxes/rockets/bombs/wilds/frozen/chains can spawn during play! */
  private _rollNextPiece(): Piece {
    if (!this._isLevelMode) return rollSpawnPiece(this._colorCount, {}, this._rng);
    return rollSpawnPiece(this._colorCount, { ...this._specialChances, blockChance: 0 }, this._rng);
  }

  /** Clear ~38% of non-pillar occupied cells to revive a full board; optionally grant 1 bonus Wild ball (Level mode!). */
  revive(grantBonusWild = false): Point[] {
    const obstacles: Point[] = [];
    const normals: Point[] = [];
    for (let r = 0; r < BOARD_SIZE; r++) {
      for (let c = 0; c < BOARD_SIZE; c++) {
        const piece = this._grid[r][c];
        if (!piece || isPillarPiece(piece)) continue;
        if (piece.kind === 'block' || piece.kind === 'frozen' || piece.kind === 'chain' || piece.kind === 'mystery') {
          obstacles.push({ row: r, col: c });
        } else {
          normals.push({ row: r, col: c });
        }
      }
    }
    const totalNonPillar = obstacles.length + normals.length;
    const clearCount = Math.max(10, Math.ceil(totalNonPillar * 0.38));
    const cleared: Point[] = [];

    // Clear up to half of the clutter obstacles first so the board truly breathes again!
    const maxObsClear = Math.min(obstacles.length, Math.ceil(clearCount * 0.45));
    for (let i = 0; i < maxObsClear && obstacles.length > 0; i++) {
      const idx = Math.floor(this._rng() * obstacles.length);
      const pos = obstacles.splice(idx, 1)[0];
      this._grid[pos.row][pos.col] = null;
      cleared.push(pos);
    }
    const remainingPool = [...normals, ...obstacles];
    while (cleared.length < clearCount && remainingPool.length > 0) {
      const idx = Math.floor(this._rng() * remainingPool.length);
      const pos = remainingPool.splice(idx, 1)[0];
      this._grid[pos.row][pos.col] = null;
      cleared.push(pos);
    }

    this._lastReviveWildPos = null;
    if (grantBonusWild) {
      const empty = this.getEmptyCells();
      if (empty.length > 0) {
        const spot = empty[Math.floor(empty.length / 2)];
        this._grid[spot.row][spot.col] = { kind: 'wild' };
        this._lastReviveWildPos = spot;
      }
    }

    this._gameOver = false;
    this._comboStreak = 0;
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
    this._enableSynthesis = false;
    this._enableFever = false;
    this._mercyBias = 0;
    this._setGoldTiles([]);
    this._specialChances = {};
    this._guaranteedInitialPieces = [];
    this._guaranteedNextPieces = [];
    this._stepsUsed = 0;
    this._comboStreak = 0;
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
  clearedCells: Point[];
  synthesizedPiece?: ChangedPiece;
  goldMultiplier: number;
  revealedMysteries?: Point[];
}

export interface PropClearResult {
  positions: Point[];
  score: number;
  targetColor?: number;
  changedPieces?: ChangedPiece[];
  rocketBeams?: RocketBeam[];
}

export interface WildConvertResult {
  converted: boolean;
  position: Point;
  eliminated: Point[];
  bombCells?: Point[];
  rocketBeams?: RocketBeam[];
  changedPieces?: ChangedPiece[];
  synthesizedPiece?: ChangedPiece;
  score: number;
}

export interface RocketActivateResult {
  activated: boolean;
  eliminated: Point[];
  bombCells?: Point[];
  rocketBeams?: RocketBeam[];
  changedPieces?: ChangedPiece[];
  revealedMysteries?: Point[];
  feverDrop?: ChangedPiece;
  newBalls?: NewBall[];
  score: number;
  comboStreak?: number;
  goldMultiplier?: number;
  _blastCount?: number;
}

export interface MoveResult {
  moved: boolean;
  path?: Point[];
  eliminated: Point[];
  autoEliminated?: Point[];
  bombCells?: Point[];
  autoBombCells?: Point[];
  rocketBeams?: RocketBeam[];
  autoRocketBeams?: RocketBeam[];
  changedPieces?: ChangedPiece[];
  autoChangedPieces?: ChangedPiece[];
  synthesizedPiece?: ChangedPiece;
  comboStreak?: number;
  goldMultiplier?: number;
  revealedMysteries?: Point[];
  feverDrop?: ChangedPiece;
  score: number;
  newBalls: NewBall[];
  gameOver: boolean;
  stepsUsed: number;
}

export const BoardManager = new BoardManagerClass();
