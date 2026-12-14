import * as PIXI from 'pixi.js';
import { SkinManager } from '@/managers/SkinManager';
import { EventBus } from '@/core/EventBus';
import { TweenManager, Ease } from '@/core/TweenManager';
import { BallSprite } from '@/gameobjects/BallSprite';
import { loadImageTexture } from '@/utils/imageTexture';
import { createCandyTextStyle, createCreamTextStyle } from '@/utils/fontLoader';
import { createNineSliceBox } from '@/ui/NineSliceUi';
import { AudioManager } from '@/core/AudioManager';
import type { Piece } from '@/config/PieceConfig';

export type MascotMood = 'idle' | 'cheer' | 'nervous';

export interface TopStageConfig {
  width: number;
  height: number;
  mode: 'level' | 'classic' | 'daily';
  leftTitle: string;
  leftValue: string;
  rightTitle: string;
  rightValue: string;
  /** Optional subtitle/star bar under left plaque */
  showStarBar?: boolean;
  starThresholds?: readonly [number, number, number];
}

const SHIBA_PATHS: Record<'front' | 'cheer' | 'tilt_l' | 'tilt_r', string> = {
  front: 'subpkg_assets/images/themes/toyshop/mascot_shiba_front.png',
  cheer: 'subpkg_assets/images/themes/toyshop/mascot_shiba_cheer.png',
  tilt_l: 'subpkg_assets/images/themes/toyshop/mascot_shiba_tilt_l.png',
  tilt_r: 'subpkg_assets/images/themes/toyshop/mascot_shiba_tilt_r.png',
};

/**
 * Overseas T0 Living Top 24% Stage (Tail Team / Folding Blocks / Harbor Pier adaptive!).
 * Houses the left & right chunky ceramic HUD plaques, reactive 3D Shiba mascot (Toyshop theme),
 * and the theme-native 3-piece upcoming preview dispenser (Glass Tube / Marble Chute / Wooden Boat).
 */
export class TopStageView extends PIXI.Container {
  private _cfg: TopStageConfig;
  private _leftTitleText!: PIXI.Text;
  private _leftValueText!: PIXI.Text;
  private _rightTitleText!: PIXI.Text;
  private _rightValueText!: PIXI.Text;

  private _starFillGfx: PIXI.Graphics | null = null;
  private _starIcons: PIXI.Sprite[] = [];
  private _starGoldTex: PIXI.Texture | null = null;
  private _starEmptyTex: PIXI.Texture | null = null;
  private _earnedStars = 0;

  private _mascotWrap: PIXI.Container | null = null;
  private _mascotSprite: PIXI.Sprite | null = null;
  private _mascotTextures: Partial<Record<'front' | 'cheer' | 'tilt_l' | 'tilt_r', PIXI.Texture>> = {};
  private _mood: MascotMood = 'idle';
  private _moodTimer = 0;
  private _animClock = 0;

  private _previewSlots: PIXI.Container[] = [];
  private _previewRadius = 25;
  private _previewContainer!: PIXI.Container;

  constructor(cfg: TopStageConfig) {
    super();
    this._cfg = cfg;
    this._build();
    EventBus.on('board:nextColors', this._onNextColors);
    EventBus.on('mascot:react', this._onMascotReact);
  }

  private _build(): void {
    const theme = SkinManager.getSelectedTheme();
    const W = this._cfg.width;
    const H = this._cfg.height;
    const kind = theme.topStageKind;

    // 1. Center living diorama / dispenser according to active ThemePack
    if (kind === 'toyshop_mascot') {
      this._buildToyshopCenter(W, H);
    } else if (kind === 'harbor_pier') {
      this._buildHarborCenter(W, H);
    } else {
      this._buildOakChuteCenter(W, H);
    }

    // 2. Flanking tactile cream-ceramic HUD plaques (Left: Score/Goal, Right: Steps/Best)
    const plaqueW = Math.min(204, Math.round(W * 0.275));
    const plaqueH = this._cfg.showStarBar ? 136 : 114;
    const plaqueY = Math.round(H * 0.24);
    this._buildLeftPlaque(22, plaqueY, plaqueW, plaqueH);
    this._buildRightPlaque(W - plaqueW - 22, plaqueY, plaqueW, plaqueH);
  }

  private _buildToyshopCenter(W: number, H: number): void {
    // 3D Shiba Shopkeeper standing on the warm wood shelf (center-left)
    const mascotWrap = new PIXI.Container();
    mascotWrap.x = W * 0.435;
    mascotWrap.y = H * 0.62;
    this.addChild(mascotWrap);
    this._mascotWrap = mascotWrap;

    // Ground contact shadow under Shiba
    const sh = new PIXI.Graphics();
    sh.beginFill(0x4A2B16, 0.24);
    sh.drawEllipse(0, H * 0.28, 66, 16);
    sh.endFill();
    mascotWrap.addChild(sh);

    const sp = new PIXI.Sprite();
    sp.anchor.set(0.5, 0.56);
    mascotWrap.addChild(sp);
    this._mascotSprite = sp;

    const targetSize = Math.min(184, Math.round(H * 0.78));
    (Object.keys(SHIBA_PATHS) as Array<keyof typeof SHIBA_PATHS>).forEach((key) => {
      loadImageTexture(SHIBA_PATHS[key]).then((tex) => {
        if (!tex || this.destroyed) return;
        this._mascotTextures[key] = tex;
        if (key === 'front' && this._mascotSprite && !this._mascotSprite.texture?.valid) {
          this._mascotSprite.texture = tex;
          this._mascotSprite.width = targetSize;
          this._mascotSprite.height = targetSize;
        } else if (key === 'front' && this._mascotSprite) {
          this._mascotSprite.texture = tex;
          this._mascotSprite.width = targetSize;
          this._mascotSprite.height = targetSize;
        }
      });
    });

    // Retro transparent glass dispenser tube right next to Shiba (center-right)
    const tubeWrap = new PIXI.Container();
    tubeWrap.x = W * 0.615;
    tubeWrap.y = H * 0.53;
    this.addChild(tubeWrap);
    this._previewContainer = tubeWrap;

    const tubeH = Math.min(204, Math.round(H * 0.84));
    const tubeW = Math.round(tubeH * (160 / 360));
    this._previewRadius = Math.max(19, Math.round(tubeW * 0.285));

    const backLayer = new PIXI.Container();
    const ballsLayer = new PIXI.Container();
    const glassLayer = new PIXI.Container();
    tubeWrap.addChild(backLayer, ballsLayer, glassLayer);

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

    const stepY = this._previewRadius * 2.02;
    for (let i = 0; i < 3; i++) {
      const slot = new PIXI.Container();
      slot.x = 0;
      slot.y = -stepY + i * stepY - 6;
      ballsLayer.addChild(slot);
      this._previewSlots.push(slot);
    }
  }

  private _buildOakChuteCenter(W: number, H: number): void {
    // Sleek Scandinavian horizontal glass chute in center
    const wrap = new PIXI.Container();
    wrap.x = W * 0.50;
    wrap.y = H * 0.56;
    this.addChild(wrap);
    this._previewContainer = wrap;

    const chuteW = 210;
    const chuteH = 74;
    const bg = createNineSliceBox('subpkg_assets/images/ui/hud_plaque_cream.png', chuteW, chuteH, 40, 26, 0xF7F2E7, 26);
    bg.x = -chuteW / 2;
    bg.y = -chuteH / 2;
    wrap.addChild(bg);

    const lbl = new PIXI.Text('下回合', createCandyTextStyle({
      fontSize: 18,
      stroke: 0x26414B,
      strokeThickness: 4,
      shadowDistance: 1,
    }));
    lbl.anchor.set(0.5, 0);
    lbl.y = chuteH / 2 + 6;
    wrap.addChild(lbl);

    this._previewRadius = 24;
    for (let i = 0; i < 3; i++) {
      const slot = new PIXI.Container();
      slot.x = (i - 1) * 58;
      slot.y = 0;
      wrap.addChild(slot);
      this._previewSlots.push(slot);
    }
  }

  private _buildHarborCenter(W: number, H: number): void {
    // Miniature 3D wooden harbor rowboat floating gently in the sunlit turquoise water below the pier!
    const wrap = new PIXI.Container();
    wrap.x = W * 0.50;
    wrap.y = H * 0.78;
    this.addChild(wrap);
    this._previewContainer = wrap;

    const boatW = 248;
    const boatH = 152;
    const backBoat = new PIXI.Container();
    const ballsLayer = new PIXI.Container();
    wrap.addChild(backBoat, ballsLayer);

    loadImageTexture('subpkg_skins/images/themes/harbor/preview_boat.png').then((tex) => {
      if (!tex || backBoat.destroyed) return;
      const sp = new PIXI.Sprite(tex);
      sp.anchor.set(0.5, 0.5);
      const sc = Math.min(boatW / tex.width, boatH / tex.height);
      sp.width = tex.width * sc;
      sp.height = tex.height * sc;
      sp.y = 16;
      backBoat.addChild(sp);
    });

    const lbl = new PIXI.Text('下回合', createCandyTextStyle({
      fontSize: 18,
      stroke: 0x134E6B,
      strokeThickness: 4,
      shadowDistance: 1,
    }));
    lbl.anchor.set(0.5, 0.5);
    lbl.y = 66;
    wrap.addChild(lbl);

    this._previewRadius = 22;
    for (let i = 0; i < 3; i++) {
      const slot = new PIXI.Container();
      slot.x = (i - 1) * 52;
      slot.y = -2;
      ballsLayer.addChild(slot);
      this._previewSlots.push(slot);
    }
  }

  private _buildLeftPlaque(x: number, y: number, w: number, h: number): void {
    const theme = SkinManager.getSelectedTheme();
    const box = new PIXI.Container();
    box.x = x;
    box.y = y;
    this.addChild(box);

    const card = createNineSliceBox('subpkg_assets/images/ui/hud_plaque_cream.png', w, h, 42, 30, 0xFDF6E8, 24);
    box.addChild(card);

    // Top teal pill tab header
    const tabW = Math.min(w - 28, 126);
    const tab = new PIXI.Graphics();
    tab.lineStyle(2.5, theme.palette.accentPillBorder, 0.96);
    tab.beginFill(theme.palette.accentPillBg, 1);
    tab.drawRoundedRect((w - tabW) / 2, -16, tabW, 34, 17);
    tab.endFill();
    box.addChild(tab);

    this._leftTitleText = new PIXI.Text(this._cfg.leftTitle, createCandyTextStyle({
      fontSize: 20,
      stroke: theme.palette.hudStroke,
      strokeThickness: 4,
      shadowDistance: 1,
    }));
    this._leftTitleText.anchor.set(0.5, 0.5);
    this._leftTitleText.x = w / 2;
    this._leftTitleText.y = 1;
    box.addChild(this._leftTitleText);

    this._leftValueText = new PIXI.Text(this._cfg.leftValue, createCreamTextStyle({
      fontSize: this._cfg.showStarBar ? 34 : 38,
      fill: theme.palette.hudNumberFill,
      heavy: true,
    }));
    this._leftValueText.anchor.set(0.5, 0.5);
    this._leftValueText.x = w / 2;
    this._leftValueText.y = this._cfg.showStarBar ? 42 : Math.round(h * 0.57);
    box.addChild(this._leftValueText);

    if (this._cfg.showStarBar) {
      const barW = w - 54;
      const barH = 11;
      const bx = 27;
      const by = h - 50;
      const track = new PIXI.Graphics();
      track.beginFill(0xDDD5C5, 1);
      track.drawRoundedRect(bx, by, barW, barH, barH / 2);
      track.endFill();
      box.addChild(track);

      this._starFillGfx = new PIXI.Graphics();
      this._starFillGfx.x = bx;
      this._starFillGfx.y = by;
      box.addChild(this._starFillGfx);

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
          sp.width = 24;
          sp.height = 24;
          sp.x = bx + barW * ((i + 1) / 3);
          sp.y = by + barH / 2;
          box.addChild(sp);
          this._starIcons.push(sp);
        }
        this._refreshStars(this._earnedStars);
      });
    }
  }

  private _buildRightPlaque(x: number, y: number, w: number, h: number): void {
    const theme = SkinManager.getSelectedTheme();
    const box = new PIXI.Container();
    box.x = x;
    box.y = y;
    this.addChild(box);

    const card = createNineSliceBox('subpkg_assets/images/ui/hud_plaque_cream.png', w, h, 42, 30, 0xFDF6E8, 24);
    box.addChild(card);

    const tabW = Math.min(w - 28, 126);
    const tab = new PIXI.Graphics();
    tab.lineStyle(2.5, theme.palette.accentPillBorder, 0.96);
    tab.beginFill(theme.palette.accentPillBg, 1);
    tab.drawRoundedRect((w - tabW) / 2, -16, tabW, 34, 17);
    tab.endFill();
    box.addChild(tab);

    this._rightTitleText = new PIXI.Text(this._cfg.rightTitle, createCandyTextStyle({
      fontSize: 20,
      stroke: theme.palette.hudStroke,
      strokeThickness: 4,
      shadowDistance: 1,
    }));
    this._rightTitleText.anchor.set(0.5, 0.5);
    this._rightTitleText.x = w / 2;
    this._rightTitleText.y = 1;
    box.addChild(this._rightTitleText);

    this._rightValueText = new PIXI.Text(this._cfg.rightValue, createCreamTextStyle({
      fontSize: 42,
      fill: theme.palette.hudNumberFill,
      heavy: true,
    }));
    this._rightValueText.anchor.set(0.5, 0.5);
    this._rightValueText.x = w / 2;
    this._rightValueText.y = Math.round(h * 0.57);
    box.addChild(this._rightValueText);
  }

  setLeft(title: string | null, value: string): void {
    if (title !== null) this._leftTitleText.text = title;
    this._leftValueText.text = value;
  }

  setRight(title: string | null, value: string, dangerLevel: 0 | 1 | 2 = 0): void {
    if (title !== null) this._rightTitleText.text = title;
    this._rightValueText.text = value;
    const theme = SkinManager.getSelectedTheme();
    this._rightValueText.style.fill =
      dangerLevel === 2 ? 0xDC2626 :
      dangerLevel === 1 ? 0xEA580C :
      theme.palette.hudNumberFill;
  }

  setStarProgress(ratio: number, stars: number): void {
    if (this._starFillGfx) {
      const plaqueW = Math.min(204, Math.round(this._cfg.width * 0.275));
      const barW = plaqueW - 36;
      const barH = 14;
      const clamped = Math.max(0, Math.min(1, ratio));
      this._starFillGfx.clear();
      if (clamped > 0.01) {
        const fw = Math.max(barH, Math.round(barW * clamped));
        this._starFillGfx.beginFill(clamped >= 1 ? 0x22C55E : 0xF59E0B, 1);
        this._starFillGfx.drawRoundedRect(0, 0, fw, barH, barH / 2);
        this._starFillGfx.endFill();
        this._starFillGfx.beginFill(0xFFFBEB, 0.45);
        this._starFillGfx.drawRoundedRect(4, 2, Math.max(0, fw - 8), 4, 2);
        this._starFillGfx.endFill();
      }
    }
    this._refreshStars(stars);
  }

  private _refreshStars(stars: number): void {
    const prev = this._earnedStars;
    this._earnedStars = stars;
    this._starIcons.forEach((sp, i) => {
      const earned = i < stars;
      if (earned && this._starGoldTex) {
        sp.texture = this._starGoldTex;
      } else if (!earned && this._starEmptyTex) {
        sp.texture = this._starEmptyTex;
      }
      if (earned && i + 1 > prev) {
        sp.scale.set(1.45);
        TweenManager.to({
          target: sp.scale,
          props: { x: 1, y: 1 },
          duration: 0.28,
          ease: Ease.easeOutBack,
        });
      }
    });
  }

  setColors(pieces: Piece[]): void {
    for (let i = 0; i < this._previewSlots.length; i++) {
      const slot = this._previewSlots[i];
      slot.removeChildren();
      if (i >= pieces.length) continue;
      const ball = new BallSprite(pieces[i], this._previewRadius);
      ball.scale.set(0.1);
      slot.addChild(ball);
      TweenManager.to({
        target: ball.scale,
        props: { x: 1, y: 1 },
        duration: 0.24,
        delay: i * 0.06,
        ease: Ease.easeOutBack,
      });
    }
  }

  setMood(mood: MascotMood): void {
    this._mood = mood;
    if (mood === 'cheer') {
      this._moodTimer = 1.45;
      AudioManager.play('mascotCheer');
      if (this._mascotSprite && this._mascotTextures.cheer) {
        this._mascotSprite.texture = this._mascotTextures.cheer;
      }
      if (this._mascotWrap) {
        const baseY = this._cfg.height * 0.62;
        TweenManager.to({
          target: this._mascotWrap,
          props: { y: baseY - 16 },
          duration: 0.16,
          ease: Ease.easeOutQuad,
          onComplete: () => {
            if (!this._mascotWrap || this.destroyed) return;
            TweenManager.to({
              target: this._mascotWrap,
              props: { y: baseY },
              duration: 0.22,
              ease: Ease.easeOutBounce,
            });
          },
        });
      }
    } else if (mood === 'idle' && this._mascotSprite && this._mascotTextures.front) {
      this._mascotSprite.texture = this._mascotTextures.front;
    }
  }

  update(dt: number): void {
    this._animClock += dt;
    if (this._mood === 'cheer') {
      this._moodTimer -= dt;
      if (this._moodTimer <= 0) {
        this.setMood('idle');
      }
    }

    if (this._mascotSprite) {
      if (this._mood === 'nervous') {
        const wob = Math.sin(this._animClock * 12) * 0.05;
        this._mascotSprite.rotation = wob;
        const t = wob > 0 ? this._mascotTextures.tilt_r : this._mascotTextures.tilt_l;
        if (t) this._mascotSprite.texture = t;
      } else {
        this._mascotSprite.rotation = Math.sin(this._animClock * 2.1) * 0.025;
        const breathe = 1 + Math.sin(this._animClock * 3.0) * 0.022;
        this._mascotSprite.scale.y = Math.abs(this._mascotSprite.scale.x) * breathe;
      }
    }
  }

  private _onNextColors = (pieces: Piece[]) => {
    this.setColors(pieces);
  };

  private _onMascotReact = (mood: MascotMood) => {
    this.setMood(mood);
  };

  destroy(options?: Parameters<PIXI.Container['destroy']>[0]): void {
    EventBus.off('board:nextColors', this._onNextColors);
    EventBus.off('mascot:react', this._onMascotReact);
    super.destroy(options);
  }
}
