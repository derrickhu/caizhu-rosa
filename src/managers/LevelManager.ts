import { LEVEL_PROGRESS_KEY } from '@/config/CloudConfig';
import { TOTAL_LEVELS, getLevelStars } from '@/config/LevelConfig';
import { PersistService } from '@/core/PersistService';
import { LeaderboardManager } from './LeaderboardManager';

const CURRENT_LEVEL_SCHEMA_VERSION = 2;

interface LevelRecord {
  stars: number;
  bestScore: number;
}

interface LevelProgress {
  schemaVersion?: number;
  legacyTotalStars?: number;
  levels: Record<number, LevelRecord>;
  maxUnlocked: number;
}

class LevelManagerClass {
  private _progress: LevelProgress = {
    schemaVersion: CURRENT_LEVEL_SCHEMA_VERSION,
    levels: {},
    maxUnlocked: 1,
  };
  private _currentLevelId = 1;
  private _pendingV2MigrationNotice = false;

  constructor() {
    PersistService.subscribeCloudImport((info) => {
      if (info.changedKeys.includes(LEVEL_PROGRESS_KEY)) {
        this._load();
        this._migrateIfNeeded();
        this._unlockNextIfCurrentCleared();
      }
    });
  }

  get currentLevelId(): number { return this._currentLevelId; }
  set currentLevelId(id: number) { this._currentLevelId = id; }

  get maxUnlocked(): number { return this._progress.maxUnlocked; }
  get legacyTotalStars(): number { return this._progress.legacyTotalStars ?? 0; }

  /** True if an existing v1 player was just migrated to B-line 2.0 and deserves the welcome gift */
  consumeV2MigrationNotice(): boolean {
    if (!this._pendingV2MigrationNotice) return false;
    this._pendingV2MigrationNotice = false;
    return true;
  }

  init(): void {
    this._load();
    this._migrateIfNeeded();
    this._unlockNextIfCurrentCleared();
  }

  /**
   * When new chapters/levels are added in an update, players who already beat the
   * previous final level (e.g. Lv.30) automatically unlock the next level (Lv.31).
   */
  private _unlockNextIfCurrentCleared(): void {
    const cur = this._progress.maxUnlocked;
    if (cur < TOTAL_LEVELS && (this._progress.levels[cur]?.stars ?? 0) > 0) {
      this._progress.maxUnlocked = cur + 1;
      this._save();
    }
  }

  private _migrateIfNeeded(): void {
    if (this._progress.schemaVersion === CURRENT_LEVEL_SCHEMA_VERSION) return;

    // Detect legacy v1 player with existing level progress (maxUnlocked >= 2 or any stars)
    const oldStars = this.getTotalStars();
    const hadLegacyProgress = this._progress.maxUnlocked >= 2 || oldStars > 0;
    this._progress = {
      schemaVersion: CURRENT_LEVEL_SCHEMA_VERSION,
      legacyTotalStars: Math.max(this._progress.legacyTotalStars ?? 0, oldStars),
      levels: {},
      maxUnlocked: 1,
    };
    this._save();

    if (hadLegacyProgress) {
      this._pendingV2MigrationNotice = true;
    }
  }

  getLevelRecord(id: number): LevelRecord | null {
    return this._progress.levels[id] || null;
  }

  getStars(id: number): number {
    return this._progress.levels[id]?.stars ?? 0;
  }

  isUnlocked(id: number): boolean {
    return id <= this._progress.maxUnlocked;
  }

  /** Record a level completion with explicit stars (B-line 2.0 order levels) */
  recordOrderCompletion(levelId: number, score: number, earnedStars: number): number {
    const stars = Math.max(1, Math.min(3, Math.floor(earnedStars)));
    const existing = this._progress.levels[levelId];
    const prevStars = existing?.stars ?? 0;
    const prevBest = existing?.bestScore ?? 0;

    this._progress.levels[levelId] = {
      stars: Math.max(prevStars, stars),
      bestScore: Math.max(prevBest, score),
    };

    if (levelId >= this._progress.maxUnlocked && levelId < TOTAL_LEVELS) {
      this._progress.maxUnlocked = levelId + 1;
    }

    this._save();
    void LeaderboardManager.submitLevelProgress({
      totalStars: this.getTotalStars(),
      totalScore: this.getTotalBestScore(),
      maxUnlocked: this._progress.maxUnlocked,
    });
    return stars;
  }

  /** Legacy score-based recordCompletion kept for backwards compatibility */
  recordCompletion(levelId: number, score: number, starScores: readonly [number, number, number]): number {
    const stars = getLevelStars(score, starScores);
    if (stars === 0) return 0;
    return this.recordOrderCompletion(levelId, score, stars);
  }

  getTotalStars(): number {
    let total = 0;
    for (const key in this._progress.levels) {
      total += this._progress.levels[key].stars;
    }
    return total;
  }

  getTotalBestScore(): number {
    let total = 0;
    for (const key in this._progress.levels) {
      total += Number(this._progress.levels[key].bestScore || 0);
    }
    return total;
  }

  /** GM：一键解锁全部关卡（仅供模拟器使用）。 */
  gmUnlockAllLevels(): void {
    if (this._progress.maxUnlocked < TOTAL_LEVELS) {
      this._progress.maxUnlocked = TOTAL_LEVELS;
      this._save();
    }
  }

  private _load(): void {
    const loaded = PersistService.readJSON<LevelProgress>(LEVEL_PROGRESS_KEY);
    if (loaded) {
      this._progress = loaded;
    } else {
      this._progress = {
        schemaVersion: CURRENT_LEVEL_SCHEMA_VERSION,
        levels: {},
        maxUnlocked: 1,
      };
    }
  }

  private _save(): void {
    PersistService.writeJSON(LEVEL_PROGRESS_KEY, this._progress);
  }
}

export const LevelManager = new LevelManagerClass();
