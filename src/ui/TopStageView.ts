import * as PIXI from 'pixi.js';
import { SkinManager } from '@/managers/SkinManager';
import { EventBus } from '@/core/EventBus';
import { TweenManager, Ease } from '@/core/TweenManager';
import { BallSprite } from '@/gameobjects/BallSprite';
import { addImageSprite, loadImageTexture } from '@/utils/imageTexture';
import { createCandyTextStyle, createCreamTextStyle, getHeavyFont } from '@/utils/fontLoader';
import { AudioManager } from '@/core/AudioManager';
import { Game } from '@/core/Game';
import { toyshopFrame } from '@/utils/boardPerspective';
import type { Piece } from '@/config/PieceConfig';

export type MascotMood = 'idle' | 'cheer' | 'nervous';

export interface TopStageConfig {
  width: number;
  height: number;
  /** Full logical screen height (1334 on 9:16) so 1:1 master plate coordinates register with ±1px accuracy! */
  screenHeight?: number;
  mode: 'level' | 'classic' | 'daily';
  leftTitle: string;
  leftValue: string;
  rightTitle: string;
  rightValue: string;
  /** Pure starless golden progress bar (0..100% toward targetScore) */
  showProgressBar?: boolean;
  showStarBar?: boolean;
  starThresholds?: readonly [number, number, number];
  /** Active win-streak count for subtle flame badge on left plaque (level mode) */
  clearStreak?: number;
  /** Whether to display the champagne-gold Gacha Fever Meter beneath the tube (level 3+) */
  showFeverBar?: boolean;
}

const SHIBA_PATHS: Record<'front' | 'cheer' | 'tilt_l' | 'tilt_r', string> = {
  front: 'subpkg_assets/images/themes/toyshop/mascot_shiba_front.png',
  cheer: 'subpkg_assets/images/themes/toyshop/mascot_shiba_cheer.png',
  tilt_l: 'subpkg_assets/images/themes/toyshop/mascot_shiba_tilt_l.png',
  tilt_r: 'subpkg_assets/images/themes/toyshop/mascot_shiba_tilt_r.png',
};

const SHIBA_ANIM_SHEET_PATH = 'subpkg_assets/images/themes/toyshop/mascot_shiba_anim_sheet.png';
const SHIBA_ANIM_FRAME_COUNT = 10;

interface ShibaAnimStep {
  frame: number;
  dur: number;
  lift: number;
  sx: number;
  sy: number;
  rot: number;
  shScale: number;
  shAlpha: number;
}

/**
 * 12-beat seamless Pixar Shiba cheer arc (zero hard cuts!):
 * crouch anticipation -> push-off (rear paws grounded!) -> launch -> peak cheer ->
 * double mid-air paw wave (left/right + tail wag!) -> smooth descent -> cushioned soft landing -> sit!
 */
const SHIBA_CHEER_STEPS: readonly ShibaAnimStep[] = [
  { frame: 3, dur: 0.068, lift: 0,  sx: 1.07, sy: 0.92, rot:  0.00, shScale: 1.08, shAlpha: 1.05 }, // crouch
  { frame: 4, dur: 0.068, lift: 5,  sx: 0.97, sy: 1.04, rot:  0.01, shScale: 0.96, shAlpha: 0.92 }, // push_off
  { frame: 5, dur: 0.068, lift: 15, sx: 0.96, sy: 1.05, rot:  0.00, shScale: 0.80, shAlpha: 0.72 }, // launch
  { frame: 6, dur: 0.095, lift: 24, sx: 1.02, sy: 1.02, rot:  0.00, shScale: 0.68, shAlpha: 0.56 }, // cheer_peak
  { frame: 7, dur: 0.115, lift: 27, sx: 1.02, sy: 1.01, rot: -0.035, shScale: 0.65, shAlpha: 0.52 }, // wave_left
  { frame: 8, dur: 0.115, lift: 27, sx: 1.02, sy: 1.01, rot:  0.035, shScale: 0.65, shAlpha: 0.52 }, // wave_right
  { frame: 7, dur: 0.100, lift: 23, sx: 1.01, sy: 1.01, rot: -0.025, shScale: 0.69, shAlpha: 0.58 }, // wave_left
  { frame: 6, dur: 0.075, lift: 17, sx: 1.00, sy: 1.01, rot:  0.00, shScale: 0.76, shAlpha: 0.68 }, // descend_top
  { frame: 5, dur: 0.068, lift: 10, sx: 0.98, sy: 1.03, rot:  0.00, shScale: 0.86, shAlpha: 0.80 }, // descend_mid
  { frame: 4, dur: 0.068, lift: 3,  sx: 1.00, sy: 1.00, rot:  0.00, shScale: 0.98, shAlpha: 0.94 }, // descend_low
  { frame: 9, dur: 0.115, lift: 0,  sx: 1.09, sy: 0.90, rot:  0.00, shScale: 1.10, shAlpha: 1.08 }, // land_soft
  { frame: 0, dur: 0.090, lift: 0,  sx: 1.00, sy: 1.00, rot:  0.00, shScale: 1.00, shAlpha: 1.00 }, // settle_front
];

/**
 * 1:1 Prototype-Faithful Living Top Stage across ALL 3 ThemePacks:
 *  - toyshop_mascot: 1:1 Toyshop cubby shelf + Pixar turquoise ceramic HUD plaques + fluffy sitting/cheering Shiba + 2-layer brass glass gacha tube
 *  - oak_chute:      1:1 Registered directly onto oak/game_bg.jpg's ivory stone double HUD + coral header tab + chrome horizontal glass marble chute
 *  - harbor_pier:    1:1 Registered directly onto harbor/game_bg.jpg's wooden pier + carved star groove + stitched hanging canvas plaques + wooden rowboat
 */
export class TopStageView extends PIXI.Container {
  private _cfg: TopStageConfig;
  private _leftTitleText!: PIXI.Text;
  private _leftValueText!: PIXI.Text;
  private _rightTitleText!: PIXI.Text;
  private _rightValueText!: PIXI.Text;
  private _headerTabText: PIXI.Text | null = null;

  private _starFillGfx: PIXI.Graphics | null = null;
  private _starBarMaxW = 140;
  private _starBarH = 10;
  private _starIcons: PIXI.Sprite[] = [];
  private _starGoldTex: PIXI.Texture | null = null;
  private _starEmptyTex: PIXI.Texture | null = null;
  private _earnedStars = 0;

  private _mascotWrap: PIXI.Container | null = null;
  private _mascotShadow: PIXI.Container | null = null;
  private _mascotSprite: PIXI.Sprite | null = null;
  private _mascotBaseScale = 1;
  private _mascotTextures: Partial<Record<'front' | 'cheer' | 'tilt_l' | 'tilt_r', PIXI.Texture>> = {};
  private _shibaFrames: PIXI.Texture[] = [];
  private _shibaAnimActive = false;
  private _shibaStepIdx = 0;
  private _shibaStepElapsed = 0;
  private _shibaPendingExtraWave = false;
  private _idleMicroTimer = 2.6;
  private _idleMicroFrame = 0;
  private _idleMicroHold = 0;
  private _mood: MascotMood = 'idle';
  private _moodTimer = 0;
  private _animClock = 0;

  private _previewSlots: PIXI.Container[] = [];
  private _previewRadius = 24;
  private _previewContainer!: PIXI.Container;
  private _leftPlaqueWrap: PIXI.Container | null = null;
  private _remainingText?: PIXI.Text;
  private _rightPlaqueWrap: PIXI.Container | null = null;
  private _streakBadge: PIXI.Container | null = null;
  private _streakText: PIXI.Text | null = null;
  private _feverMeterWrap: PIXI.Container | null = null;
  private _feverFillGfx: PIXI.Graphics | null = null;
  private _feverTrackW = 92;
  private _feverTrackH = 12;
  private _feverDisplayVal = 0;
  private _feverAnim = { val: 0 };
  private _displayedLeftScore = 0;
  private _scoreRollState = { val: 0 };

  constructor(cfg: TopStageConfig) {
    super();
    this._cfg = cfg;
    this._build();
    EventBus.on('board:nextColors', this._onNextColors);
    EventBus.on('mascot:react', this._onMascotReact);
    EventBus.on('fever:changed', this._onFeverChanged);
  }

  private _build(): void {
    const theme = SkinManager.getSelectedTheme();
    const W = this._cfg.width;
    const SH = this._cfg.screenHeight ?? Math.round(this._cfg.height / 0.305);
    const kind = theme.topStageKind;

    if (kind === 'toyshop_mascot') {
      this._buildToyshopStage(W, SH);
    } else if (kind === 'harbor_pier') {
      this._buildHarborStage(W, SH);
    } else {
      this._buildOakStage(W, SH);
    }
  }

  // ─── Theme 1: Toyshop (1:1 Match to toy_counter_gachapon_puzzle_ui) ────────

  private _buildToyshopStage(W: number, SH: number): void {
    // 1. Fluffy sitting Pixar Shiba resting squarely on the sunlit white-marble shelf (aligned across 16:9 & 19.5:9!)
    const frame = toyshopFrame(W, SH);
    const shelfY = Math.round(frame.y + frame.height * 0.289);
    const mascotWrap = new PIXI.Container();
    mascotWrap.x = W * 0.386;
    mascotWrap.y = shelfY;
    this.addChild(mascotWrap);
    this._mascotWrap = mascotWrap;

    const shWrap = new PIXI.Container();
    shWrap.position.set(2, 6);
    mascotWrap.addChild(shWrap);
    this._mascotShadow = shWrap;

    const shFallback = new PIXI.Graphics();
    shFallback.beginFill(0x245C88, 0.20);
    shFallback.drawEllipse(0, 0, 78, 17);
    shFallback.endFill();
    shWrap.addChild(shFallback);

    loadImageTexture('subpkg_assets/images/pieces/contact_shadow.png').then((tex) => {
      if (!tex || shWrap.destroyed) return;
      const shSp = new PIXI.Sprite(tex);
      shSp.anchor.set(0.5, 0.5);
      shSp.width = 210;
      shSp.height = 64;
      shSp.alpha = 0.54;
      shSp.tint = 0x2A6691;
      shWrap.addChild(shSp);
      shFallback.visible = false;
    });

    const sp = new PIXI.Sprite();
    sp.anchor.set(0.5, 0.88);
    mascotWrap.addChild(sp);
    this._mascotSprite = sp;

    const targetSize = Math.min(252, Math.round(W * 0.336));
    // Load 10-frame Pixar Shiba seamless animation sheet (320x320 per frame; 1.16x container matches exact seated dog height!)
    loadImageTexture(SHIBA_ANIM_SHEET_PATH).then((tex) => {
      if (!tex || !tex.baseTexture || !tex.baseTexture.valid || this.destroyed) return;
      const base = tex.baseTexture;
      const fw = Math.floor((base.realWidth || base.width) / SHIBA_ANIM_FRAME_COUNT);
      const fh = base.realHeight || base.height;
      if (fw <= 0 || fh <= 0) return;
      const frames: PIXI.Texture[] = [];
      for (let i = 0; i < SHIBA_ANIM_FRAME_COUNT; i++) {
        frames.push(new PIXI.Texture(base, new PIXI.Rectangle(i * fw, 0, fw, fh)));
      }
      this._shibaFrames = frames;
      if (this._mascotSprite && !this._mascotSprite.destroyed) {
        const animDisplaySz = Math.round(targetSize * 1.16);
        this._mascotSprite.texture = frames[0];
        this._mascotSprite.anchor.set(0.5, 0.885);
        this._mascotSprite.width = animDisplaySz;
        this._mascotSprite.height = animDisplaySz;
        this._mascotBaseScale = Math.abs(this._mascotSprite.scale.x) || 1;
      }
    });

    (Object.keys(SHIBA_PATHS) as Array<keyof typeof SHIBA_PATHS>).forEach((key) => {
      loadImageTexture(SHIBA_PATHS[key]).then((tex) => {
        if (!tex || this.destroyed) return;
        this._mascotTextures[key] = tex;
        if (key === 'front' && this._mascotSprite && this._shibaFrames.length === 0) {
          this._mascotSprite.texture = tex;
          this._mascotSprite.width = targetSize;
          this._mascotSprite.height = targetSize;
          this._mascotBaseScale = Math.abs(this._mascotSprite.scale.x) || 1;
        }
      });
    });

    // 2. 2-Layer Champagne-Gold & Crystal Glass Preview Tube resting squarely on the white marble shelf
    const tubeH = Math.min(282, Math.round(frame.height * 0.211));
    const tubeW = Math.round(tubeH * (298 / 536) * 0.85);
    const tubeWrap = new PIXI.Container();
    tubeWrap.x = W * 0.574;
    tubeWrap.y = shelfY - tubeH * 0.448;
    this.addChild(tubeWrap);
    this._previewContainer = tubeWrap;

    const tubeSh = new PIXI.Graphics();
    tubeSh.beginFill(0x245C88, 0.22);
    tubeSh.drawEllipse(2, tubeH * 0.46, tubeW * 0.42, 11);
    tubeSh.endFill();
    tubeWrap.addChild(tubeSh);

    const backLayer = new PIXI.Container();
    const ballsLayer = new PIXI.Container();
    const glassLayer = new PIXI.Container();
    tubeWrap.addChild(backLayer, ballsLayer, glassLayer);

    // Hard clip mask locked strictly to the clear crystal chamber [17.5%..79.5% of tubeH]
    const chamberTop = -tubeH * 0.325;
    const chamberBot = tubeH * 0.295;
    const chamberH = chamberBot - chamberTop;
    const chamberMask = new PIXI.Graphics();
    chamberMask.beginFill(0xFFFFFF, 1);
    chamberMask.drawRoundedRect(-tubeW * 0.34, chamberTop, tubeW * 0.68, chamberH, 12);
    chamberMask.endFill();
    chamberMask.renderable = false;
    tubeWrap.addChild(chamberMask);
    ballsLayer.mask = chamberMask;

    loadImageTexture('subpkg_assets/images/themes/toyshop/gacha_tube_back.png').then((tex) => {
      if (!tex || backLayer.destroyed) return;
      const b = new PIXI.Sprite(tex);
      b.anchor.set(0.5, 0.5);
      b.width = tubeW;
      b.height = tubeH;
      backLayer.addChild(b);
    });
    loadImageTexture('subpkg_assets/images/themes/toyshop/gacha_tube_glass.png').then((tex) => {
      if (!tex || glassLayer.destroyed) return;
      const g = new PIXI.Sprite(tex);
      g.anchor.set(0.5, 0.5);
      g.width = tubeW;
      g.height = tubeH;
      glassLayer.addChild(g);
    });

    // 3 chunky live toys gravity-stacked gently on the bottom glass floor
    this._previewRadius = Math.max(22, Math.min(25, Math.floor(chamberH / 6.9)));
    const stepY = Math.round(this._previewRadius * 1.98);
    const bottomBallY = chamberBot - this._previewRadius - 4;
    for (let i = 0; i < 3; i++) {
      const slot = new PIXI.Container();
      slot.x = 0;
      slot.y = bottomBallY - (2 - i) * stepY;
      ballsLayer.addChild(slot);
      this._previewSlots.push(slot);
    }

    // 3. Left & Right Pearl-White & Sky-Blue Tab HUD Plaques flanking the sunlit boutique arch (zero tube overlap!)
    const plaqueW = Math.min(198, Math.round(W * 0.264));
    const plaqueH = Math.round(plaqueW * (265 / 360));
    const plaqueY = Math.max(Game.safeTop + 76, Math.round(shelfY - 266));
    this._buildToyshopPlaque(14, plaqueY, plaqueW, plaqueH, true);
    this._buildToyshopPlaque(W - plaqueW - 14, plaqueY, plaqueW, plaqueH, false);

    // 4. Compact Champagne-Gold Gacha Fever Meter resting neatly on the marble ledge beneath the tube!
    if (this._cfg.mode === 'level') {
      this._buildFeverMeter(tubeWrap.x, Math.round(shelfY + 26), 148, 28);
      this._buildStreakBadge(14 + plaqueW * 0.5, plaqueY + plaqueH + 18);
      this.setStreak(this._cfg.clearStreak ?? 0);
    }
  }

  private _buildToyshopPlaque(x: number, y: number, w: number, h: number, isLeft: boolean): void {
    const box = new PIXI.Container();
    box.x = x + w / 2;
    box.y = y + h / 2;
    box.pivot.set(w / 2, h / 2);
    this.addChild(box);
    if (isLeft) {
      this._leftPlaqueWrap = box;
    } else {
      this._rightPlaqueWrap = box;
    }

    const shadow = new PIXI.Graphics();
    shadow.beginFill(0x1C5A8A, 0.18).drawRoundedRect(6, 22, w - 12, h - 18, 30).endFill();
    const art = new PIXI.Container();
    box.addChild(shadow, art);
    addImageSprite(art, 'subpkg_assets/images/ui/hud_plaque_cream.png', sp => {
      sp.width = w;
      sp.height = h;
    });

    const titleStr = isLeft ? this._cfg.leftTitle : this._cfg.rightTitle;
    const title = new PIXI.Text(titleStr, createCandyTextStyle({
      fontSize: titleStr.length <= 2 ? 27 : 24,
      stroke: 0x0D5799,
      strokeThickness: 4.5,
      shadowColor: 0x0A3E70,
      shadowDistance: 1.5,
    }));
    title.anchor.set(0.5, 0.5);
    title.x = w / 2;
    title.y = Math.round(h * 0.165);
    title.scale.set(Math.min(1, 108 / title.width));
    box.addChild(title);

    const showStars = isLeft && !!this._cfg.showStarBar;
    const showBar = isLeft && !!(this._cfg.showProgressBar || this._cfg.showStarBar);
    const valStr = isLeft ? this._cfg.leftValue : this._cfg.rightValue;
    const goal = !isLeft && this._cfg.mode === 'level';
    const val = new PIXI.Text(isLeft ? this._scoreLabel(valStr) : valStr, new PIXI.TextStyle({
      fontFamily: getHeavyFont(),
      fontSize: showBar ? 46 : 56,
      fontWeight: 'bold',
      fill: 0x1A3E6E,
      dropShadow: true,
      dropShadowAngle: Math.PI / 2,
      dropShadowDistance: 1.5,
      dropShadowBlur: 0,
      dropShadowColor: 0xDDECF8,
      padding: 4,
    }));
    val.anchor.set(0.5, 0.5);
    val.x = w / 2;
    const valueY = goal ? 0.50 : showBar ? 0.52 : 0.60;
    val.y = Math.round(h * valueY);
    this._fitScore(val, isLeft);
    box.addChild(val);

    if (goal) {
      const gap = new PIXI.Text('', {
        fontFamily: getHeavyFont(), fontSize: 22, fill: 0x1F568F, align: 'center', fontWeight: 'bold',
      });
      gap.anchor.set(0.5);
      gap.position.set(w / 2, Math.round(h * 0.748));
      this._remainingText = box.addChild(gap);
      this.setTargetProgress(0);
    }

    if (isLeft) {
      this._leftTitleText = title;
      this._leftValueText = val;
      if (showBar) {
        this._buildProgressTrack(
          box,
          Math.round(w * 0.14),
          Math.round(h * 0.72),
          Math.round(w * 0.72),
          12,
          showStars ? 27 : 0,
        );
      }
    } else {
      this._rightTitleText = title;
      this._rightValueText = val;
    }
  }

  // ─── Theme 2: Oak Tabletop (1:1 Registered onto oak/game_bg.jpg!) ─────────

  private _buildOakStage(W: number, SH: number): void {
    // Coral top tab @ (375, 96) in 750x1334 plate!
    const headerLabel = this._cfg.mode === 'level'
      ? this._cfg.leftTitle
      : this._cfg.mode === 'daily' ? '每日巅峰赛' : '经典模式';
    this._headerTabText = new PIXI.Text(headerLabel, createCandyTextStyle({
      fontSize: 27,
      stroke: 0x8C3128,
      strokeThickness: 4.5,
      shadowDistance: 1.5,
    }));
    this._headerTabText.anchor.set(0.5, 0.5);
    this._headerTabText.x = W * 0.50;
    this._headerTabText.y = SH * 0.072;
    this.addChild(this._headerTabText);

    // Left cream stone dish @ (262, 182)
    this._leftTitleText = new PIXI.Text(
      this._cfg.mode === 'level' ? '得分' : this._cfg.leftTitle,
      createCreamTextStyle({ fontSize: 22, fill: 0x7A6552, heavy: true }),
    );
    this._leftTitleText.anchor.set(0.5, 0.5);
    this._leftTitleText.x = W * 0.35;
    this._leftTitleText.y = SH * 0.114;
    this.addChild(this._leftTitleText);

    this._leftValueText = new PIXI.Text(this._cfg.leftValue, createCreamTextStyle({
      fontSize: 40,
      fill: 0xC65A48,
      heavy: true,
    }));
    this._leftValueText.anchor.set(0.5, 0.5);
    this._leftValueText.x = W * 0.35;
    this._leftValueText.y = SH * 0.150;
    this.addChild(this._leftValueText);

    // Right cream stone dish @ (488, 182)
    this._rightTitleText = new PIXI.Text(this._cfg.rightTitle, createCreamTextStyle({
      fontSize: 22,
      fill: 0x7A6552,
      heavy: true,
    }));
    this._rightTitleText.anchor.set(0.5, 0.5);
    this._rightTitleText.x = W * 0.65;
    this._rightTitleText.y = SH * 0.114;
    this.addChild(this._rightTitleText);

    this._rightValueText = new PIXI.Text(this._cfg.rightValue, createCreamTextStyle({
      fontSize: 40,
      fill: 0xC65A48,
      heavy: true,
    }));
    this._rightValueText.anchor.set(0.5, 0.5);
    this._rightValueText.x = W * 0.65;
    this._rightValueText.y = SH * 0.150;
    this.addChild(this._rightValueText);

    if (this._cfg.showProgressBar || this._cfg.showStarBar) {
      // Compact pure golden progress bar neatly under left score on Oak plate
      this._buildProgressTrack(
        this,
        Math.round(W * 0.255),
        Math.round(SH * 0.173),
        Math.round(W * 0.19),
        8,
        this._cfg.showStarBar ? 20 : 0,
      );
    }

    // Horizontal Chrome Glass Marble Chute @ (375, 314)
    const chuteWrap = new PIXI.Container();
    chuteWrap.x = W * 0.50;
    chuteWrap.y = SH * 0.235;
    this.addChild(chuteWrap);
    this._previewContainer = chuteWrap;

    const ballsLayer = new PIXI.Container();
    chuteWrap.addChild(ballsLayer);

    this._previewRadius = 23;
    for (let i = 0; i < 3; i++) {
      const slot = new PIXI.Container();
      slot.x = (i - 1) * 52;
      slot.y = 0;
      ballsLayer.addChild(slot);
      this._previewSlots.push(slot);
    }

    // Crisp horizontal glass reflection highlight band right across the 3 marbles!
    const sheen = new PIXI.Graphics();
    sheen.beginFill(0xFFFFFF, 0.34);
    sheen.drawRoundedRect(-76, -16, 152, 8, 4);
    sheen.endFill();
    sheen.beginFill(0xFFFFFF, 0.16);
    sheen.drawRoundedRect(-72, 12, 144, 4, 2);
    sheen.endFill();
    chuteWrap.addChild(sheen);

    // Built-in small ivory tag directly below chrome chute @ (375, 366)
    const lbl = new PIXI.Text('下回合', createCreamTextStyle({
      fontSize: 20,
      fill: 0x6A533E,
      heavy: true,
    }));
    lbl.anchor.set(0.5, 0.5);
    lbl.x = W * 0.50;
    lbl.y = SH * 0.274;
    this.addChild(lbl);

    if (this._cfg.mode === 'level') {
      this._buildFeverMeter(W * 0.695, Math.round(SH * 0.274), 138, 26);
      this._buildStreakBadge(W * 0.145, Math.round(SH * 0.150));
      this.setStreak(this._cfg.clearStreak ?? 0);
    }
  }

  // ─── Theme 3: Sunny Harbor (1:1 Registered onto harbor/game_bg.jpg!) ──────

  private _buildHarborStage(W: number, SH: number): void {
    // 1. Carved wooden recessed progress slot @ x=312..614, y=124 in 750x1334 plate!
    if (this._cfg.showProgressBar || this._cfg.showStarBar) {
      this._buildProgressTrack(
        this,
        Math.round(W * 0.42),
        Math.round(SH * 0.088),
        Math.round(W * 0.38),
        16,
        this._cfg.showStarBar ? 38 : 0,
      );
    } else {
      // Classic mode: show 3 gleaming ambient nautical stars neatly inside the carved wood track!
      this._buildProgressTrack(this, Math.round(W * 0.42), Math.round(SH * 0.088), Math.round(W * 0.38), 16, 36);
      this._refreshStars(3);
    }

    // 2. Orange wooden ribbon @ (186, 174)
    const headerLabel = this._cfg.mode === 'level'
      ? this._cfg.leftTitle
      : this._cfg.mode === 'daily' ? '每日巅峰' : '经典模式';
    this._headerTabText = new PIXI.Text(headerLabel, createCandyTextStyle({
      fontSize: 24,
      stroke: 0x8C3D0C,
      strokeThickness: 4.5,
      shadowDistance: 1.5,
    }));
    this._headerTabText.anchor.set(0.5, 0.5);
    this._headerTabText.x = W * 0.248;
    this._headerTabText.y = SH * 0.130;
    this.addChild(this._headerTabText);

    // 3. Left stitched cream canvas plaque @ (186, 244)
    this._leftTitleText = new PIXI.Text(
      this._cfg.mode === 'level' ? '得分' : this._cfg.leftTitle,
      createCreamTextStyle({ fontSize: 20, fill: 0x4E6470, heavy: true }),
    );
    this._leftTitleText.anchor.set(0.5, 0.5);
    this._leftTitleText.x = W * 0.248;
    this._leftTitleText.y = SH * 0.166;
    this.addChild(this._leftTitleText);

    this._leftValueText = new PIXI.Text(this._cfg.leftValue, createCreamTextStyle({
      fontSize: 34,
      fill: 0x1D4A66,
      heavy: true,
    }));
    this._leftValueText.anchor.set(0.5, 0.5);
    this._leftValueText.x = W * 0.248;
    this._leftValueText.y = SH * 0.194;
    this.addChild(this._leftValueText);

    // 4. Right stitched cream canvas plaque @ (364, 244)
    this._rightTitleText = new PIXI.Text(
      this._cfg.rightTitle,
      createCreamTextStyle({ fontSize: 20, fill: 0x4E6470, heavy: true }),
    );
    this._rightTitleText.anchor.set(0.5, 0.5);
    this._rightTitleText.x = W * 0.484;
    this._rightTitleText.y = SH * 0.166;
    this.addChild(this._rightTitleText);

    this._rightValueText = new PIXI.Text(this._cfg.rightValue, createCreamTextStyle({
      fontSize: 34,
      fill: 0x1D4A66,
      heavy: true,
    }));
    this._rightValueText.anchor.set(0.5, 0.5);
    this._rightValueText.x = W * 0.484;
    this._rightValueText.y = SH * 0.194;
    this.addChild(this._rightValueText);

    // 5. Built-in Wooden Rowboat @ x=468..658, y=248 -> 3 live Harbor pieces nestled INSIDE the hull!
    const boatWrap = new PIXI.Container();
    boatWrap.x = W * 0.752;
    boatWrap.y = SH * 0.178;
    this.addChild(boatWrap);
    this._previewContainer = boatWrap;

    this._previewRadius = 24;
    for (let i = 0; i < 3; i++) {
      const slot = new PIXI.Container();
      slot.x = (i - 1) * 52;
      slot.y = 0;
      boatWrap.addChild(slot);
      this._previewSlots.push(slot);
    }

    // Crisp cream tag underneath the wooden rowboat ("下回合")
    const tagBg = new PIXI.Graphics();
    tagBg.lineStyle(2, 0xA88D6B, 0.85);
    tagBg.beginFill(0xFAF2DF, 0.96);
    tagBg.drawRoundedRect(-44, 46, 88, 28, 12);
    tagBg.endFill();
    boatWrap.addChild(tagBg);

    const lbl = new PIXI.Text('下回合', new PIXI.TextStyle({
      fontFamily: getHeavyFont(),
      fontSize: 17,
      fontWeight: 'bold',
      fill: 0x4E3824,
    }));
    lbl.anchor.set(0.5, 0.5);
    lbl.y = 60;
    boatWrap.addChild(lbl);

    if (this._cfg.mode === 'level') {
      this._buildFeverMeter(W * 0.484, Math.round(SH * 0.238), 136, 26);
      this._buildStreakBadge(W * 0.248, Math.round(SH * 0.238));
      this.setStreak(this._cfg.clearStreak ?? 0);
    }
  }

  private _buildStreakBadge(cx: number, cy: number): void {
    const wrap = new PIXI.Container();
    wrap.position.set(cx, cy);
    wrap.visible = false;

    const pill = new PIXI.Graphics();
    pill.lineStyle(2, 0xFFF3B0, 0.96);
    pill.beginFill(0xFF6B35, 0.96);
    pill.drawRoundedRect(-58, -15, 116, 30, 15);
    pill.endFill();
    wrap.addChild(pill);

    const flame = new PIXI.Sprite();
    flame.anchor.set(0.5);
    flame.position.set(-38, -1);
    wrap.addChild(flame);
    void loadImageTexture('subpkg_assets/images/ui/icon_streak_flame_3d.png').then((tex) => {
      if (!tex || flame.destroyed) return;
      flame.texture = tex;
      flame.width = 24;
      flame.height = 24;
    });

    const txt = new PIXI.Text('', new PIXI.TextStyle({
      fontFamily: getHeavyFont(),
      fontSize: 16,
      fontWeight: 'bold',
      fill: 0xFFFFFF,
      stroke: 0x9A3412,
      strokeThickness: 3,
      lineJoin: 'round',
    }));
    txt.anchor.set(0.5, 0.5);
    txt.position.set(10, 0);
    wrap.addChild(txt);

    this.addChild(wrap);
    this._streakBadge = wrap;
    this._streakText = txt;
  }

  private _buildFeverMeter(cx: number, cy: number, width: number, height: number): void {
    const wrap = new PIXI.Container();
    wrap.position.set(cx, cy);
    wrap.visible = !!this._cfg.showFeverBar;

    // Champagne-gold rimmed pearl capsule
    const sh = new PIXI.Graphics();
    sh.beginFill(0x164E7A, 0.22);
    sh.drawRoundedRect(-width / 2, -height / 2 + 3, width, height, height / 2);
    sh.endFill();
    wrap.addChild(sh);

    const shell = new PIXI.Graphics();
    shell.lineStyle(2.2, 0xF5C656, 0.98);
    shell.beginFill(0x173A69, 0.90);
    shell.drawRoundedRect(-width / 2, -height / 2, width, height, height / 2);
    shell.endFill();
    wrap.addChild(shell);

    const lbl = new PIXI.Text('狂热', new PIXI.TextStyle({
      fontFamily: getHeavyFont(),
      fontSize: 14,
      fontWeight: 'bold',
      fill: 0xFFF3B0,
      stroke: 0x6B3404,
      strokeThickness: 3,
      lineJoin: 'round',
    }));
    lbl.anchor.set(0, 0.5);
    lbl.position.set(-width / 2 + 10, 0);
    wrap.addChild(lbl);

    const barX = -width / 2 + 46;
    const barW = Math.max(54, width - 56);
    const barH = Math.max(10, height - 14);
    this._feverTrackW = barW;
    this._feverTrackH = barH;

    const track = new PIXI.Graphics();
    track.beginFill(0x0B2142, 0.85);
    track.drawRoundedRect(barX, -barH / 2, barW, barH, barH / 2);
    track.endFill();
    wrap.addChild(track);

    const fill = new PIXI.Graphics();
    fill.position.set(barX, -barH / 2);
    wrap.addChild(fill);

    this.addChild(wrap);
    this._feverMeterWrap = wrap;
    this._feverFillGfx = fill;
    this._drawFeverFill(0);
  }

  private _drawFeverFill(val: number): void {
    if (!this._feverFillGfx || this._feverFillGfx.destroyed) return;
    const ratio = Math.max(0, Math.min(1, val / 100));
    const fw = Math.round(this._feverTrackW * ratio);
    const g = this._feverFillGfx;
    g.clear();
    if (fw < 2) return;
    const col = ratio >= 0.72 ? 0xFF9F1C : 0xFACC15;
    const hi = ratio >= 0.72 ? 0xFFF6CC : 0xFEF9C3;
    g.beginFill(col, 1);
    g.drawRoundedRect(0, 0, fw, this._feverTrackH, this._feverTrackH / 2);
    g.endFill();
    g.beginFill(hi, 0.8);
    g.drawRoundedRect(2, 1.5, Math.max(0, fw - 4), Math.max(2, this._feverTrackH * 0.36), 2);
    g.endFill();
  }

  setStreak(streak: number): void {
    if (!this._streakBadge || !this._streakText) return;
    const count = Math.max(0, Math.floor(streak));
    if (count < 1 || this._cfg.mode !== 'level') {
      this._streakBadge.visible = false;
      return;
    }
    this._streakBadge.visible = true;
    this._streakText.text = `${count}连胜`;
    this._streakText.scale.set(1);
    this._streakText.scale.set(Math.min(1, 70 / Math.max(1, this._streakText.width)));
  }

  setFeverGauge(val: number, triggered = false): void {
    if (!this._feverMeterWrap || this._feverMeterWrap.destroyed) return;
    if (!this._feverMeterWrap.visible && this._cfg.mode === 'level') {
      this._feverMeterWrap.visible = true;
    }
    const clamped = Math.max(0, Math.min(100, val));
    TweenManager.cancelTarget(this._feverAnim);
    if (triggered) {
      // Flash full gold first, then settle down to overflow residual value
      this._drawFeverFill(100);
      this._feverDisplayVal = 100;
      this._feverAnim.val = 100;
      TweenManager.cancelTarget(this._feverMeterWrap.scale);
      this._feverMeterWrap.scale.set(1.20, 1.20);
      TweenManager.to({
        target: this._feverMeterWrap.scale,
        props: { x: 1, y: 1 },
        duration: 0.36,
        ease: Ease.easeOutBack,
      });
      this.animateTubeDispense();
      TweenManager.to({
        target: this._feverAnim,
        props: { val: clamped },
        duration: 0.42,
        delay: 0.28,
        ease: Ease.easeOutQuad,
        onUpdate: () => {
          this._feverDisplayVal = this._feverAnim.val;
          this._drawFeverFill(this._feverAnim.val);
        },
      });
      return;
    }
    this._feverAnim.val = this._feverDisplayVal;
    TweenManager.to({
      target: this._feverAnim,
      props: { val: clamped },
      duration: 0.30,
      ease: Ease.easeOutQuad,
      onUpdate: () => {
        this._feverDisplayVal = this._feverAnim.val;
        this._drawFeverFill(this._feverAnim.val);
      },
    });
  }

  // ─── Shared Pixar 3D Progress Track (starless by default for linear level mode!) ──

  private _buildProgressTrack(
    parent: PIXI.Container,
    bx: number,
    by: number,
    barW: number,
    barH: number,
    starSize: number,
  ): void {
    this._starBarMaxW = barW;
    this._starBarH = barH;

    const track = new PIXI.Graphics();
    track.lineStyle(1.5, 0x9BC7E3, 0.80);
    track.beginFill(0xDCEBF7, 0.94);
    track.drawRoundedRect(bx, by, barW, barH, barH / 2);
    track.endFill();
    parent.addChild(track);

    this._starFillGfx = new PIXI.Graphics();
    this._starFillGfx.x = bx;
    this._starFillGfx.y = by;
    parent.addChild(this._starFillGfx);

    if (starSize > 0) {
      Promise.all([
        loadImageTexture('subpkg_assets/images/ui/star_3d_gold.png'),
        loadImageTexture('subpkg_assets/images/ui/star_3d_empty.png'),
      ]).then(([goldTex, emptyTex]) => {
        if (this.destroyed) return;
        this._starGoldTex = goldTex;
        this._starEmptyTex = emptyTex;
        for (let i = 0; i < 3; i++) {
          const sp = new PIXI.Sprite(emptyTex ?? PIXI.Texture.EMPTY);
          sp.anchor.set(0.5, 0.5);
          sp.width = starSize;
          sp.height = starSize;
          sp.x = bx + barW * ((i + 1) / 3);
          sp.y = by + barH / 2;
          parent.addChild(sp);
          this._starIcons.push(sp);
        }
        this._refreshStars(this._earnedStars);
      });
    }
  }

  // ─── Public Update API ────────────────────────────────────────────────────

  private _scoreLabel(value: string): string {
    return this._leftPlaqueWrap && this._cfg.mode === 'level' ? value + ' 分' : value;
  }

  // Fit before the score pop, so an animation can still own the scale.
  private _fitScore(label: PIXI.Text, left: boolean): void {
    if (!(left ? this._leftPlaqueWrap : this._rightPlaqueWrap)) return;
    const showBar = left && (this._cfg.showProgressBar || this._cfg.showStarBar);
    const cap = this._cfg.mode === 'level' ? (showBar ? 46 : 42) : (showBar ? 49 : 56);
    const fontSize = Math.min(cap, Math.floor(236 / Math.max(1, label.text.length)));
    if (fontSize !== label.style.fontSize) label.style.fontSize = fontSize;
  }

  setLeft(title: string | null, value: string): void {
    if (title !== null) {
      if (this._headerTabText && this._cfg.mode === 'level') {
        this._headerTabText.text = title;
      } else if (this._leftTitleText && this._leftTitleText.text !== title) {
        this._leftTitleText.text = title;
        if (this._leftPlaqueWrap && this._cfg.mode === 'level') {
          this._leftTitleText.scale.set(1);
          this._leftTitleText.scale.set(Math.min(1, 104 / this._leftTitleText.width));
        }
      }
    }
    if (this._leftValueText) {
      TweenManager.cancelTarget(this._scoreRollState);
      const parsed = Number(value);
      if (Number.isFinite(parsed)) {
        this._displayedLeftScore = parsed;
        this._scoreRollState.val = parsed;
      }
      this._leftValueText.text = this._scoreLabel(value);
      this._fitScore(this._leftValueText, true);
    }
  }

  /** Returns the exact global screen point of the top-left score value for flying score-star targeting! */
  getLeftScoreGlobalCenter(): PIXI.Point {
    if (this._leftValueText && !this._leftValueText.destroyed) {
      return this._leftValueText.toGlobal(new PIXI.Point(0, 0));
    }
    return this.toGlobal(new PIXI.Point(this._cfg.width * 0.16, 175));
  }

  /**
   * Commercial HUD arrival feedback when flying score stars land in the top-left score plaque:
   *  - Elastic plaque & number bounce
   *  - Smooth rolling odometer counter up to targetScore
   *  - Warm golden flash shimmer inside the plaque
   *  - Crisp floating `+N` candy micro-popup right under the score plaque
   */
  pulseLeftScore(targetScore: number, popupDelta?: number): void {
    if (this.destroyed) return;

    // 1. Smooth rolling score counter
    if (this._leftValueText && !this._leftValueText.destroyed) {
      // A late star must not restart the roll or move the meter backwards.
      if (targetScore < this._displayedLeftScore) return;
      const from = this._scoreRollState.val;
      const to = Math.max(from, targetScore);
      this._displayedLeftScore = to;
      TweenManager.cancelTarget(this._scoreRollState);
      this._scoreRollState.val = from;
      TweenManager.to({
        target: this._scoreRollState,
        props: { val: to },
        duration: 0.24,
        ease: Ease.easeOutQuad,
        onUpdate: () => {
          if (this._leftValueText && !this._leftValueText.destroyed) {
            const score = Math.round(this._scoreRollState.val);
            this._leftValueText.text = this._scoreLabel(String(score));
            if (this._cfg.mode === 'level') this.setTargetProgress(score / Math.max(1, Number(this._cfg.rightValue)));
            this._fitScore(this._leftValueText, true);
          }
        },
        onComplete: () => {
          if (this._leftValueText && !this._leftValueText.destroyed) {
            this._leftValueText.text = this._scoreLabel(String(to));
          }
        },
      });

      // Number micro-pop
      TweenManager.cancelTarget(this._leftValueText.scale);
      this._leftValueText.scale.set(this._leftPlaqueWrap ? 1.11 : 1.26);
      TweenManager.to({
        target: this._leftValueText.scale,
        props: { x: 1, y: 1 },
        duration: 0.24,
        ease: Ease.easeOutBack,
      });
    }

    // 2. Plaque elastic pop + warm golden shimmer flash
    if (this._leftPlaqueWrap && !this._leftPlaqueWrap.destroyed) {
      TweenManager.cancelTarget(this._leftPlaqueWrap.scale);
      this._leftPlaqueWrap.scale.set(1.12, 1.12);
      TweenManager.to({
        target: this._leftPlaqueWrap.scale,
        props: { x: 1, y: 1 },
        duration: 0.26,
        ease: Ease.easeOutBack,
      });
    }

    const localTarget = this.toLocal(this.getLeftScoreGlobalCenter());
    loadImageTexture('subpkg_assets/images/vfx/vfx_soft_glow.png').then((tex) => {
      if (!tex || this.destroyed) return;
      const flash = new PIXI.Sprite(tex);
      flash.anchor.set(0.5, 0.5);
      flash.blendMode = PIXI.BLEND_MODES.ADD;
      flash.x = localTarget.x;
      flash.y = localTarget.y;
      flash.width = 160;
      flash.height = 120;
      flash.alpha = 0.85;
      this.addChild(flash);
      TweenManager.to({
        target: flash,
        props: { alpha: 0, width: 220, height: 165 },
        duration: 0.26,
        ease: Ease.easeOutQuad,
        onComplete: () => {
          if (!flash.destroyed) {
            this.removeChild(flash);
            flash.destroy();
          }
        },
      });
    });

    // 3. Optional crisp `+N` candy popup directly below score plaque (diegetic currency-to-HUD closure!)
    if (popupDelta && popupDelta > 0) {
      const pop = new PIXI.Text(`+${popupDelta}`, createCandyTextStyle({
        fontSize: 30,
        fill: ['#FFFDF4', '#FFE047'],
        stroke: 0xB05E08,
        strokeThickness: 5.5,
        shadowColor: 0x1A3E6E,
        shadowDistance: 2,
      }));
      pop.anchor.set(0.5, 0.5);
      // Place cleanly below/right of the plaque rim so it never overlaps the big rolling score digits
      pop.x = localTarget.x + 56;
      pop.y = localTarget.y + 66;
      pop.scale.set(0.4);
      this.addChild(pop);

      TweenManager.to({
        target: pop.scale,
        props: { x: 1.05, y: 1.05 },
        duration: 0.16,
        ease: Ease.easeOutBack,
      });
      TweenManager.to({
        target: pop,
        props: { y: pop.y - 24 },
        duration: 0.56,
        ease: Ease.easeOutQuad,
      });
      TweenManager.to({
        target: pop,
        props: { alpha: 0 },
        duration: 0.24,
        delay: 0.36,
        onComplete: () => {
          if (!pop.destroyed) {
            this.removeChild(pop);
            pop.destroy();
          }
        },
      });
    }
  }

  /** Tactile recoil jiggle on the gacha tube / chute / boat when dispensing 3 new pieces onto the board! */
  animateTubeDispense(): void {
    if (!this._previewContainer || this._previewContainer.destroyed) return;
    TweenManager.cancelTarget(this._previewContainer.scale);
    this._previewContainer.scale.set(1.09, 0.92);
    TweenManager.to({
      target: this._previewContainer.scale,
      props: { x: 1, y: 1 },
      duration: 0.28,
      ease: Ease.easeOutBack,
    });
  }

  setRight(title: string | null, value: string, urgent: boolean | 0 | 1 | 2 = false): void {
    if (title !== null && this._rightTitleText) {
      this._rightTitleText.text = title;
    }
    if (this._rightValueText) {
      this._cfg.rightValue = value;
      this._rightValueText.text = value;
      this._fitScore(this._rightValueText, false);
      const lvl = urgent === true ? 2 : urgent === false ? 0 : urgent;
      if (lvl === 2) {
        this._rightValueText.style.fill = 0xE11D48;
      } else if (lvl === 1) {
        this._rightValueText.style.fill = 0xF59E0B;
      }
    }
  }

  /** Smooth starless 0→100% golden-orange progress bar fill (shifts to luminous emerald-gold at 100%) */
  setTargetProgress(ratioRaw: number): void {
    const ratio = Math.min(1, Math.max(0, ratioRaw));
    if (this._remainingText) {
      const gap = Math.max(0, Math.round(Number(this._cfg.rightValue) * (1 - ratio)));
      const label = gap ? `还差 ${gap} 分` : '已达标';
      if (this._remainingText.text !== label) {
        this._remainingText.text = label;
        this._remainingText.scale.set(1);
        this._remainingText.scale.set(Math.min(1, 156 / this._remainingText.width));
      }
    }
    if (!this._starFillGfx) return;
    this._starFillGfx.clear();
    const fw = Math.round(this._starBarMaxW * ratio);
    if (fw > 3) {
      const fillColor = ratio >= 1 ? 0x22C55E : ratio >= 0.85 ? 0xFFAE1F : 0x2ED658;
      const hiColor = ratio >= 0.85 && ratio < 1 ? 0xFFF3C4 : 0xC6FBD2;
      this._starFillGfx.beginFill(fillColor, 1);
      this._starFillGfx.drawRoundedRect(0, 0, fw, this._starBarH, this._starBarH / 2);
      this._starFillGfx.endFill();
      this._starFillGfx.beginFill(hiColor, 0.72);
      this._starFillGfx.drawRoundedRect(3, 1.5, Math.max(0, fw - 6), Math.max(2, this._starBarH * 0.36), 2);
      this._starFillGfx.endFill();
    }
  }

  /** Gentle warm anticipation pulse on the right "目标" plaque when player is within 1 line of clearing! */
  pulseRightTarget(): void {
    if (!this._rightPlaqueWrap || this._rightPlaqueWrap.destroyed) return;
    TweenManager.cancelTarget(this._rightPlaqueWrap.scale);
    this._rightPlaqueWrap.scale.set(1.09, 1.09);
    TweenManager.to({
      target: this._rightPlaqueWrap.scale,
      props: { x: 1, y: 1 },
      duration: 0.32,
      ease: Ease.easeOutBack,
    });
  }

  setStarProgress(ratioOrScore: number, starsOrThresholds: number | readonly [number, number, number]): void {
    let ratio = 0;
    let earned = 0;
    if (Array.isArray(starsOrThresholds)) {
      const thresholds = starsOrThresholds as readonly [number, number, number];
      const maxScore = Math.max(1, thresholds[2]);
      ratio = Math.min(1, Math.max(0, ratioOrScore / maxScore));
      if (ratioOrScore >= thresholds[0]) earned = 1;
      if (ratioOrScore >= thresholds[1]) earned = 2;
      if (ratioOrScore >= thresholds[2]) earned = 3;
    } else {
      ratio = Math.min(1, Math.max(0, ratioOrScore));
      earned = Math.max(0, Math.min(3, starsOrThresholds as number));
    }

    if (this._starFillGfx) {
      this._starFillGfx.clear();
      const fw = Math.round(this._starBarMaxW * ratio);
      if (fw > 4) {
        this._starFillGfx.beginFill(0xFBBF24, 1);
        this._starFillGfx.drawRoundedRect(0, 0, fw, this._starBarH, this._starBarH / 2);
        this._starFillGfx.endFill();
        this._starFillGfx.beginFill(0xFEF3C7, 0.65);
        this._starFillGfx.drawRoundedRect(3, 1.5, Math.max(0, fw - 6), Math.max(2, this._starBarH * 0.35), 2);
        this._starFillGfx.endFill();
      }
    }

    if (earned !== this._earnedStars) {
      this._earnedStars = earned;
      this._refreshStars(earned);
    }
  }

  setMood(mood: MascotMood, durationSec = 1.6): void {
    this.setMascotMood(mood, durationSec);
  }

  private _refreshStars(earned: number): void {
    this._starIcons.forEach((sp, idx) => {
      const lit = idx < earned;
      const targetTex = lit ? this._starGoldTex : this._starEmptyTex;
      if (targetTex) sp.texture = targetTex;
      if (lit) {
        const baseScale = sp.scale.x || 1;
        TweenManager.to({
          target: sp.scale,
          props: { x: baseScale * 1.24, y: baseScale * 1.24 },
          duration: 0.16,
          ease: Ease.easeOutBack,
          onComplete: () => {
            if (!sp.destroyed) {
              TweenManager.to({ target: sp.scale, props: { x: baseScale, y: baseScale }, duration: 0.14 });
            }
          },
        });
      }
    });
  }

  setMascotMood(mood: MascotMood, durationSec = 1.6): void {
    this._mood = mood;
    this._moodTimer = mood === 'idle' ? 0 : durationSec;
    if (!this._mascotSprite || !this._mascotWrap) return;

    if (mood === 'cheer') {
      AudioManager.play('mascotCheer', { throttleMs: 280 });
      if (this._shibaFrames.length === SHIBA_ANIM_FRAME_COUNT) {
        if (this._shibaAnimActive) {
          // Already cheering mid-air (e.g. flying stars arriving right after match charge) -> extend 1 joyful wave seamlessly!
          this._shibaPendingExtraWave = true;
          return;
        }
        this._shibaAnimActive = true;
        this._shibaStepIdx = 0;
        this._shibaStepElapsed = 0;
        this._shibaPendingExtraWave = false;
        this._applyShibaAnimPose(SHIBA_CHEER_STEPS[0]);
        return;
      }

      // Fallback if 10-frame strip hasn't finished loading yet
      if (this._mascotTextures.cheer) this._mascotSprite.texture = this._mascotTextures.cheer;
      const sprite = this._mascotSprite;
      TweenManager.cancelTarget(sprite);
      TweenManager.to({
        target: sprite,
        props: { y: -22 },
        duration: 0.16,
        ease: Ease.easeOutQuad,
        onComplete: () => {
          if (!sprite.destroyed) {
            TweenManager.to({ target: sprite, props: { y: 0 }, duration: 0.24, ease: Ease.easeOutBounce });
          }
        },
      });
    } else if (mood === 'nervous') {
      this._shibaAnimActive = false;
      this._resetShibaTransform();
      if (this._shibaFrames.length === SHIBA_ANIM_FRAME_COUNT) {
        this._mascotSprite.texture = this._shibaFrames[3]; // crouched nervous posture
      } else if (this._mascotTextures.tilt_l) {
        this._mascotSprite.texture = this._mascotTextures.tilt_l;
      }
    } else {
      if (this._shibaAnimActive) return; // let active cheer sequence land & settle naturally!
      this._resetShibaTransform();
      if (this._shibaFrames.length === SHIBA_ANIM_FRAME_COUNT) {
        this._mascotSprite.texture = this._shibaFrames[0];
      } else if (this._mascotTextures.front) {
        this._mascotSprite.texture = this._mascotTextures.front;
      }
    }
  }

  private _resetShibaTransform(): void {
    if (this._mascotSprite && !this._mascotSprite.destroyed) {
      this._mascotSprite.y = 0;
      this._mascotSprite.rotation = 0;
      this._mascotSprite.scale.set(this._mascotBaseScale, this._mascotBaseScale);
    }
    if (this._mascotShadow && !this._mascotShadow.destroyed) {
      this._mascotShadow.scale.set(1, 1);
      this._mascotShadow.alpha = 1;
    }
  }

  private _applyShibaAnimPose(step: ShibaAnimStep, next?: ShibaAnimStep, blend = 0): void {
    if (!this._mascotSprite || this._mascotSprite.destroyed) return;
    const tex = this._shibaFrames[step.frame];
    if (tex && this._mascotSprite.texture !== tex) {
      this._mascotSprite.texture = tex;
    }
    // Smoothly interpolate vertical arc, squash/stretch, tilt & shelf contact shadow between keyframes!
    const t = Math.max(0, Math.min(1, blend));
    const lerp = (a: number, b: number) => a + (b - a) * t;
    const lift = next ? lerp(step.lift, next.lift) : step.lift;
    const sx = next ? lerp(step.sx, next.sx) : step.sx;
    const sy = next ? lerp(step.sy, next.sy) : step.sy;
    const rot = next ? lerp(step.rot, next.rot) : step.rot;
    const shScale = next ? lerp(step.shScale, next.shScale) : step.shScale;
    const shAlpha = next ? lerp(step.shAlpha, next.shAlpha) : step.shAlpha;

    this._mascotSprite.y = -lift;
    this._mascotSprite.scale.set(this._mascotBaseScale * sx, this._mascotBaseScale * sy);
    this._mascotSprite.rotation = rot;
    if (this._mascotShadow && !this._mascotShadow.destroyed) {
      this._mascotShadow.scale.set(shScale, shScale);
      this._mascotShadow.alpha = Math.max(0.35, Math.min(1.15, shAlpha));
    }
  }

  setNextPieces(pieces: Piece[]): void {
    const isTube = SkinManager.getSelectedTheme().topStageKind === 'toyshop_mascot';
    for (let i = 0; i < this._previewSlots.length; i++) {
      const slot = this._previewSlots[i];
      slot.removeChildren();
      const piece = pieces[i];
      if (!piece) continue;
      const ball = new BallSprite(piece, this._previewRadius, false, !isTube);
      ball.scale.set(0.35);
      slot.addChild(ball);
      TweenManager.to({
        target: ball.scale,
        props: { x: 1, y: 1 },
        duration: 0.26,
        delay: i * 0.055,
        ease: Ease.easeOutBack,
      });
    }
    if (pieces.length > 0 && SkinManager.getSelectedTheme().topStageKind === 'toyshop_mascot') {
      AudioManager.play('gachaRoll');
    }
  }

  getPreviewGlobalCenter(): PIXI.Point {
    return this._previewContainer.toGlobal(new PIXI.Point(0, 0));
  }

  getPreviewBannerSize(): { width: number; height: number } {
    const kind = SkinManager.getSelectedTheme().topStageKind;
    return kind === 'toyshop_mascot' ? { width: 112, height: 224 } : { width: 200, height: 84 };
  }

  update(dt: number): void {
    this._animClock += dt;

    // 1. Seamless 12-beat Pixar Shiba cheer animation state machine
    if (this._shibaAnimActive && this._shibaFrames.length === SHIBA_ANIM_FRAME_COUNT) {
      this._shibaStepElapsed += dt;
      let cur = SHIBA_CHEER_STEPS[this._shibaStepIdx];
      while (cur && this._shibaStepElapsed >= cur.dur) {
        this._shibaStepElapsed -= cur.dur;
        // If another cheer event arrived mid-air, repeat one joyful wave cycle (indices 4..6) before descending!
        if (this._shibaStepIdx === 6 && this._shibaPendingExtraWave) {
          this._shibaPendingExtraWave = false;
          this._shibaStepIdx = 4;
        } else {
          this._shibaStepIdx++;
        }
        if (this._shibaStepIdx >= SHIBA_CHEER_STEPS.length) {
          this._shibaAnimActive = false;
          this._mood = 'idle';
          this._moodTimer = 0;
          this._resetShibaTransform();
          if (this._mascotSprite && !this._mascotSprite.destroyed) {
            this._mascotSprite.texture = this._shibaFrames[0];
          }
          break;
        }
        cur = SHIBA_CHEER_STEPS[this._shibaStepIdx];
      }
      if (this._shibaAnimActive && cur) {
        const next = SHIBA_CHEER_STEPS[Math.min(SHIBA_CHEER_STEPS.length - 1, this._shibaStepIdx + 1)];
        const blend = Math.min(1, this._shibaStepElapsed / Math.max(0.001, cur.dur));
        this._applyShibaAnimPose(cur, next, blend);
      }
      return;
    }

    if (this._moodTimer > 0) {
      this._moodTimer -= dt;
      if (this._moodTimer <= 0 && this._mood !== 'idle') {
        this.setMascotMood('idle', 0);
      }
    }

    // 2. Living idle micro-behaviors (gentle breathing + natural blink & cute head-tilt wag!)
    if (this._mascotSprite && !this._mascotSprite.destroyed) {
      const baseScale = this._mascotBaseScale || Math.abs(this._mascotSprite.scale.x) || 1;
      if (this._mood === 'nervous') {
        this._mascotSprite.rotation = Math.sin(this._animClock * 12) * 0.05;
        this._mascotSprite.scale.set(baseScale, baseScale);
      } else {
        if (this._shibaFrames.length === SHIBA_ANIM_FRAME_COUNT) {
          if (this._idleMicroHold > 0) {
            this._idleMicroHold -= dt;
            if (this._idleMicroHold <= 0) {
              this._idleMicroFrame = 0;
              this._mascotSprite.texture = this._shibaFrames[0];
            }
          } else {
            this._idleMicroTimer -= dt;
            if (this._idleMicroTimer <= 0) {
              const doWag = Math.random() < 0.34;
              this._idleMicroFrame = doWag ? 2 : 1; // 1=happy blink (150ms), 2=cute head-tilt wag (520ms)
              this._idleMicroHold = doWag ? 0.52 : 0.15;
              this._idleMicroTimer = 2.8 + Math.random() * 2.4;
              this._mascotSprite.texture = this._shibaFrames[this._idleMicroFrame];
            }
          }
        }
        const breath = 1 + Math.sin(this._animClock * 3.0) * 0.016;
        this._mascotSprite.rotation = Math.sin(this._animClock * 1.8) * 0.018;
        this._mascotSprite.scale.set(baseScale * (2 - breath) * 0.5 + baseScale * 0.5, baseScale * breath);
      }
    }
  }

  private _onNextColors = (pieces: Piece[]) => {
    this.setNextPieces(pieces);
  };

  private _onMascotReact = (mood: MascotMood) => {
    this.setMascotMood(mood);
  };

  private _onFeverChanged = (val: number, triggered?: boolean) => {
    if (this._cfg.mode !== 'level' || !this._cfg.showFeverBar) return;
    this.setFeverGauge(val, !!triggered);
  };

  destroy(): void {
    EventBus.off('board:nextColors', this._onNextColors);
    EventBus.off('mascot:react', this._onMascotReact);
    EventBus.off('fever:changed', this._onFeverChanged);
    TweenManager.cancelTarget(this._scoreRollState);
    TweenManager.cancelTarget(this._feverAnim);
    super.destroy();
  }
}
