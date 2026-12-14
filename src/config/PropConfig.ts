import { AD_UNITS } from '@/config/AdConfig';

/** Prop types available in-game */
export enum PropType {
  ColorBlast = 'colorBlast',
  CrossClear = 'crossClear',
  WildNext = 'wildNext',
}

/** 局内道具激励视频位（组 2） */
export const PROP_REWARDED_AD_UNIT_ID = AD_UNITS.rewardAssist;
/** 复活续命激励视频位（组 1：经典复活 + 关卡复活） */
export const REVIVE_REWARDED_AD_UNIT_ID = AD_UNITS.rewardRevive;
/** 经典悔棋容错激励视频位（组 2） */
export const CLASSIC_ASSIST_REWARDED_AD_UNIT_ID = AD_UNITS.rewardAssist;

export interface PropDef {
  type: PropType;
  name: string;
  icon: string;
  description: string;
  /** Max uses per game session */
  maxPerGame: number;
  /** WeChat rewarded ad unit ID */
  adUnitId: string;
}

export const PROP_DEFS: Record<PropType, PropDef> = {
  [PropType.ColorBlast]: {
    type: PropType.ColorBlast,
    name: '定点吸色',
    icon: '💥',
    description: '点选一颗彩珠，消除全盘该颜色的全部珠子（每颗 +2 分）',
    maxPerGame: 2,
    adUnitId: PROP_REWARDED_AD_UNIT_ID,
  },
  [PropType.CrossClear]: {
    type: PropType.CrossClear,
    name: '十字清障',
    icon: '✚',
    description: '点选任意格子，清空整行整列并破冰炸石（每颗 +2 分）',
    maxPerGame: 2,
    adUnitId: PROP_REWARDED_AD_UNIT_ID,
  },
  [PropType.WildNext]: {
    type: PropType.WildNext,
    name: '彩虹点金',
    icon: '🌈',
    description: '点选棋盘任意珠子，立即变为万能彩虹珠并触发连线',
    maxPerGame: 2,
    adUnitId: PROP_REWARDED_AD_UNIT_ID,
  },
};

export const ALL_PROPS = Object.values(PROP_DEFS);
