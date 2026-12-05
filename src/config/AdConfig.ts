/**
 * 微信小游戏广告位集中配置（按高/中/低意图分 5 组，兼顾 eCPM 隔离与日展示冷启门槛）
 *
 * 分组原则：
 * - 组 1（复活续命 · 激励视频）：高紧迫感/高完播黄金位，【建议新建 1 个独立广告位 ID】替换 rewardRevive
 * - 组 2（局内道具与容错 · 激励视频）：复用既有道具位 adunit-fab969e9ff8cd7d7
 * - 组 3（局外挑战与皮肤 · 激励视频）：复用既有皮肤位 adunit-d75361ec8061cdff（可选将每日挑战再拆 1 个独立 ID）
 * - 组 4（自然断点插屏 · 插屏广告）：复用既有插屏位 adunit-225146e790793e74（插屏受全局频控，合一最优）
 * - 组 5（经典底栏原生 · 原生模板）：复用既有原生位 adunit-d00b51d63418091a（已降频至 120s）
 *
 * 建好新微信广告位 ID 后，只需修改本文件对应字段并重新构建即可，无需改动业务场景。
 */
export const AD_UNITS = {
  /**
   * 【组 1 · 复活续命位（激励视频）—— 独立广告位】
   * 覆盖 scene：classic_revive（经典单局复活）、level_revive（关卡失败续命）
   */
  rewardRevive: 'adunit-31937f3928b8d187',

  /**
   * 【组 2 · 局内道具与容错位（激励视频）—— 复用现有】
   * 覆盖 scene：level_prop_colorBlast、level_prop_crossClear、level_prop_wildNext、classic_undo
   */
  rewardAssist: 'adunit-fab969e9ff8cd7d7',

  /**
   * 【组 3 · 局外成长与皮肤位（激励视频）—— 复用现有】
   * 覆盖 scene：skin_unlock（皮肤免费解锁）、level_reward_triple（闯关 3 倍匠心币）、daily_challenge_retry（每日同种子重挑）
   */
  rewardMeta: 'adunit-d75361ec8061cdff',

  /**
   * 【可选拆分 · 每日挑战重挑（激励视频）】
   * 默认归入组 3（rewardMeta）；如后续每日挑战日均曝光 > 100 或希望在流量主后台单独盯盘，
   * 可再建 1 个独立激励视频 ID 填在此处。
   */
  rewardDailyChallenge: 'adunit-d75361ec8061cdff',

  /**
   * 【组 4 · 自然断点插屏位（插屏广告）—— 复用现有】
   * 覆盖 scene：classic_game_over、classic_restart、daily_game_over
   */
  interstitialBreak: 'adunit-225146e790793e74',

  /**
   * 【组 5 · 经典底栏原生位（原生模板广告）—— 复用现有】
   * 覆盖 scene：classic_native_template（120s 刷新周期）
   */
  customClassicBottom: 'adunit-d00b51d63418091a',
} as const;

export type AdUnitGroupKey = keyof typeof AD_UNITS;
