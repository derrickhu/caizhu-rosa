import { SKIN_STATE_KEY } from '@/config/CloudConfig';
import { Platform } from '@/core/PlatformService';
import { PersistService } from '@/core/PersistService';
import { showRewardedAd } from '@/utils/rewardedAd';
import { LevelManager } from './LevelManager';
import { RankManager } from './RankManager';
import {
  BACKGROUND_SKINS,
  DEFAULT_BACKGROUND_SKIN_ID,
  DEFAULT_ORB_SKIN_ID,
  ORB_SKINS,
  type BackgroundSkinDef,
  type OrbSkinDef,
  type SkinDef,
  type UnlockCondition,
  getSkinById,
} from '@/config/SkinConfig';
import {
  PIECE_PACKS,
  THEME_PACKS,
  getThemePackById,
  type PiecePackDef,
  type PieceSfxStyle,
  type ThemePackDef,
} from '@/config/ThemeConfig';

interface SkinState {
  selectedOrbSkinId: string;
  selectedBackgroundSkinId: string;
  adUnlockedIds: string[];
  visualV2Migrated?: boolean;
}

const GM_SKIN_UNLOCK_KEY = 'caizhu_gm_skin_unlock';

class SkinManagerClass {
  private _state: SkinState = {
    selectedOrbSkinId: DEFAULT_ORB_SKIN_ID,
    selectedBackgroundSkinId: DEFAULT_BACKGROUND_SKIN_ID,
    adUnlockedIds: [],
    visualV2Migrated: true,
  };

  private _gmAllUnlocked = false;
  returnScene = 'home';

  constructor() {
    PersistService.subscribeCloudImport((info) => {
      if (info.changedKeys.includes(SKIN_STATE_KEY)) {
        this._load();
        this._repairSelection();
      }
    });
  }

  init(): void {
    this._load();
    this._loadGmFlag();
    this._repairSelection();
  }

  get selectedOrbSkinId(): string {
    return this._state.selectedOrbSkinId;
  }

  get selectedBackgroundSkinId(): string {
    return this._state.selectedBackgroundSkinId;
  }

  getOrbSkins(): readonly OrbSkinDef[] {
    return ORB_SKINS;
  }

  getBackgroundSkins(): readonly BackgroundSkinDef[] {
    return BACKGROUND_SKINS;
  }

  getSelectedOrbSkin(): OrbSkinDef {
    return ORB_SKINS.find((skin) => skin.id === this._state.selectedOrbSkinId)
      ?? ORB_SKINS[0];
  }

  getSelectedBackgroundSkin(): BackgroundSkinDef {
    return BACKGROUND_SKINS.find((skin) => skin.id === this._state.selectedBackgroundSkinId)
      ?? BACKGROUND_SKINS[0];
  }

  getSelectedTheme(): ThemePackDef {
    const bgSkin = this.getSelectedBackgroundSkin();
    return bgSkin.themePack ?? getThemePackById(this._state.selectedBackgroundSkinId) ?? THEME_PACKS[0];
  }

  getSelectedPiecePack(): PiecePackDef {
    const orbSkin = this.getSelectedOrbSkin();
    return orbSkin.piecePack ?? PIECE_PACKS[0];
  }

  getActiveSfxStyle(): PieceSfxStyle {
    return this.getSelectedPiecePack().sfxStyle;
  }

  getActiveShardColor(colorIndex: number): number {
    const palette = this.getSelectedPiecePack().shardColors;
    return palette[colorIndex % palette.length] ?? 0xFFD029;
  }

  getHomeBackground(): string {
    return this.getSelectedTheme().homeBg;
  }

  getGameplayBackground(_mode: 'classic' | 'level'): string {
    return this.getSelectedTheme().gameBg;
  }

  isSelected(skin: SkinDef): boolean {
    return skin.category === 'orb'
      ? skin.id === this._state.selectedOrbSkinId
      : skin.id === this._state.selectedBackgroundSkinId;
  }

  isUnlocked(skin: SkinDef): boolean {
    if (this._gmAllUnlocked) return true;
    const condition = skin.unlock;
    switch (condition.type) {
      case 'default':
        return true;
      case 'classicScore':
        return RankManager.getBestClassicScore() >= condition.score;
      case 'levelReached':
        return LevelManager.maxUnlocked >= condition.level;
      case 'levelOrAd':
        return LevelManager.maxUnlocked >= condition.level || this._state.adUnlockedIds.includes(skin.id);
      case 'ad':
        return this._state.adUnlockedIds.includes(skin.id);
      case 'future':
        return false;
    }
  }

  gmSetAllUnlocked(enabled: boolean): void {
    this._gmAllUnlocked = !!enabled;
    if (this._gmAllUnlocked) {
      Platform.setStorageSync(GM_SKIN_UNLOCK_KEY, '1');
    } else {
      Platform.removeStorageSync(GM_SKIN_UNLOCK_KEY);
    }
  }

  isGmAllUnlocked(): boolean {
    return this._gmAllUnlocked;
  }

  private _loadGmFlag(): void {
    this._gmAllUnlocked = Platform.getStorageSync(GM_SKIN_UNLOCK_KEY) === '1';
  }

  hasLockedAdSkins(): boolean {
    return [...ORB_SKINS, ...BACKGROUND_SKINS].some(
      (skin) => (skin.unlock.type === 'ad' || skin.unlock.type === 'levelOrAd') && !this.isUnlocked(skin),
    );
  }

  getUnlockText(skin: SkinDef): string {
    const condition = skin.unlock;
    switch (condition.type) {
      case 'default':
        return '已解锁';
      case 'classicScore':
        return `经典 ${condition.score} 分解锁`;
      case 'levelReached':
        return `到达第 ${condition.level} 关解锁`;
      case 'levelOrAd':
        return `第${condition.level}关或看视频`;
      case 'ad':
        return '看广告解锁';
      case 'future':
        return condition.label;
    }
  }

  selectSkin(id: string): boolean {
    const skin = getSkinById(id);
    if (!skin || !this.isUnlocked(skin)) return false;

    if (skin.category === 'orb') {
      this._state.selectedOrbSkinId = skin.id;
    } else {
      this._state.selectedBackgroundSkinId = skin.id;
    }
    this._save();
    return true;
  }

  async unlockByAd(id: string): Promise<boolean> {
    const skin = getSkinById(id);
    if (!skin || (skin.unlock.type !== 'ad' && skin.unlock.type !== 'levelOrAd')) return false;
    if (this.isUnlocked(skin)) return true;

    const granted = await this._showRewardedAd(skin, skin.unlock);
    if (!granted) return false;

    this._state.adUnlockedIds = Array.from(new Set([...this._state.adUnlockedIds, id]));
    this._save();
    return true;
  }

  private _repairSelection(): void {
    // One-time clean migration from legacy V1 defaults ('glass' / 'default-bg') -> new 3D flagship ('blindbox' / 'toyshop')
    if (!this._state.visualV2Migrated) {
      if (this._state.selectedOrbSkinId === 'glass' || !getSkinById(this._state.selectedOrbSkinId)) {
        this._state.selectedOrbSkinId = DEFAULT_ORB_SKIN_ID;
      }
      if (this._state.selectedBackgroundSkinId === 'default-bg' || !getSkinById(this._state.selectedBackgroundSkinId)) {
        this._state.selectedBackgroundSkinId = DEFAULT_BACKGROUND_SKIN_ID;
      }
      this._state.visualV2Migrated = true;
    }

    const orbSkin = getSkinById(this._state.selectedOrbSkinId);
    if (!orbSkin || orbSkin.category !== 'orb' || !this.isUnlocked(orbSkin)) {
      this._state.selectedOrbSkinId = DEFAULT_ORB_SKIN_ID;
    }

    const bgSkin = getSkinById(this._state.selectedBackgroundSkinId);
    if (!bgSkin || bgSkin.category !== 'background' || !this.isUnlocked(bgSkin)) {
      this._state.selectedBackgroundSkinId = DEFAULT_BACKGROUND_SKIN_ID;
    }
    this._save();
  }

  private _load(): void {
    const parsed = PersistService.readJSON<Partial<SkinState>>(SKIN_STATE_KEY);
    if (!parsed) return;
    try {
      this._state = {
        selectedOrbSkinId: parsed.selectedOrbSkinId || DEFAULT_ORB_SKIN_ID,
        selectedBackgroundSkinId: parsed.selectedBackgroundSkinId || DEFAULT_BACKGROUND_SKIN_ID,
        adUnlockedIds: Array.isArray(parsed.adUnlockedIds) ? [...parsed.adUnlockedIds] : [],
        visualV2Migrated: !!parsed.visualV2Migrated,
      };
      // Grandfathered protection: never lock a skin a returning player already equipped!
      if (this._state.selectedOrbSkinId && !this._state.adUnlockedIds.includes(this._state.selectedOrbSkinId)) {
        const os = getSkinById(this._state.selectedOrbSkinId);
        if (os && os.unlock.type === 'levelOrAd') {
          this._state.adUnlockedIds.push(this._state.selectedOrbSkinId);
        }
      }
      if (this._state.selectedBackgroundSkinId && !this._state.adUnlockedIds.includes(this._state.selectedBackgroundSkinId)) {
        const bs = getSkinById(this._state.selectedBackgroundSkinId);
        if (bs && bs.unlock.type === 'levelOrAd') {
          this._state.adUnlockedIds.push(this._state.selectedBackgroundSkinId);
        }
      }
    } catch {
      this._state = {
        selectedOrbSkinId: DEFAULT_ORB_SKIN_ID,
        selectedBackgroundSkinId: DEFAULT_BACKGROUND_SKIN_ID,
        adUnlockedIds: [],
        visualV2Migrated: true,
      };
    }
  }

  private _save(): void {
    PersistService.writeJSON(SKIN_STATE_KEY, this._state);
  }

  private async _showRewardedAd(
    skin: SkinDef,
    condition: Extract<UnlockCondition, { type: 'ad' | 'levelOrAd' }>,
  ): Promise<boolean> {
    const result = await showRewardedAd(condition.adUnitId, {
      scene: 'skin_unlock',
      extra: {
        skin_id: skin.id,
        skin_category: skin.category,
      },
    });
    if (result === 'completed') return true;
    if (result === 'unavailable' && Platform.isSimulator) {
      Platform.showToast('开发模式：已解锁皮肤');
      return true;
    }
    if (result === 'skipped') {
      Platform.showToast('需要看完广告才能解锁皮肤');
    } else {
      Platform.showToast('广告暂时不可用');
    }
    return false;
  }
}

const _global: any = typeof GameGlobal !== 'undefined' ? (globalThis as any).GameGlobal
  : typeof globalThis !== 'undefined' ? globalThis : {};
declare const GameGlobal: any;

if (!_global.__skinManager) { _global.__skinManager = new SkinManagerClass(); }
export const SkinManager: SkinManagerClass = _global.__skinManager;
