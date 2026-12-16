import * as PIXI from 'pixi.js';
import { Game } from '@/core/Game';
import type { Scene } from '@/core/SceneManager';
import { HEALTH_GAME_ADVISORY } from '@/config/GameConfig';
import { createBgSprite } from '@/utils/bgHelper';
import { addImageSprite } from '@/utils/imageTexture';
import { createCandyTextStyle, getHeavyFont } from '@/utils/fontLoader';

const MAIN_BG_PATH = 'images/loading_screen.jpg';
const MAIN_LOGO_PATH = 'images/logo_cz5.png';
const MAIN_SHIBA_PATH = 'images/home_shiba_hero_3d.png';
const MAIN_SHADOW_PATH = 'images/contact_shadow_soft.png';

interface DustMote {
  node: PIXI.Graphics;
  baseX: number;
  baseY: number;
  ampY: number;
  ampX: number;
  phase: number;
  speed: number;
}

export class LoadingScene implements Scene {
  readonly name = 'loading';
  readonly container = new PIXI.Container();

  private _animClock = 0;
  private _logoHolder: PIXI.Container | null = null;
  private _logoBaseY = 0;
  private _shibaHolder: PIXI.Container | null = null;
  private _shibaShadow: PIXI.Container | null = null;
  private _motes: DustMote[] = [];
  private _glints: { node: PIXI.Graphics; phase: number }[] = [];

  private _barFill: PIXI.Graphics | null = null;
  private _barSheen: PIXI.Graphics | null = null;
  private _barFillMask: PIXI.Graphics | null = null;
  private _starCursor: PIXI.Container | null = null;
  private _loadingLabel: PIXI.Text | null = null;
  private _loadedText: PIXI.Text | null = null;
  private _healthAdvisory: PIXI.Text | null = null;

  private _barWidth = 486;
  private _barHeight = 36;
  private _barX = 0;
  private _barY = 0;

  /**
   * Called by main.ts once subpkg_assets fonts finish loading — refreshes fonts smoothly
   * (Logo & 3D Shiba are already live from Frame 1 / 0% via main-package images!).
   */
  addGameTitle(): void {
    const heavy = getHeavyFont();
    const updateFont = (t: PIXI.Text | null) => {
      if (!t || t.destroyed) return;
      t.style.fontFamily = heavy;
    };
    updateFont(this._loadingLabel);
    updateFont(this._loadedText);
    updateFont(this._healthAdvisory);
  }

  onEnter(): void {
    this.container.removeChildren();
    this._animClock = 0;
    this._motes = [];
    this._glints = [];

    const W = Game.logicWidth;
    const H = Game.logicHeight;
    const stageScale = Math.min(1.16, Math.max(1.0, (H / 1334) * 0.96));

    // 1. Uniform aspect-cover sunlit empty toy boutique room (ZERO vertical distortion on 19.5:9 tall phones!)
    const bg = createBgSprite(MAIN_BG_PATH, W, H, 0xDDF2EF);
    this.container.addChild(bg);

    // 2. Instant Frame-1 (0%) Floating 3D Title Logo cleanly clear of WeChat capsule
    const logoHolder = new PIXI.Container();
    logoHolder.x = W / 2;
    this._logoBaseY = Math.max(Game.safeTop + 150, H * 0.162);
    logoHolder.y = this._logoBaseY;
    this.container.addChild(logoHolder);
    this._logoHolder = logoHolder;

    addImageSprite(logoHolder, MAIN_LOGO_PATH, (sprite) => {
      sprite.anchor.set(0.5, 0.5);
      const targetWidth = Math.min(596, W * 0.80);
      sprite.width = targetWidth;
      sprite.height = targetWidth * (sprite.texture.height / Math.max(1, sprite.texture.width));
    });

    // Subtle twinkling 4-point star glints around the 3D Logo
    const glintPos = [
      { x: -245, y: -56, s: 12, phase: 0.4 },
      { x: 248, y: -44, s: 14, phase: 1.8 },
      { x: -162, y: 68, s: 10, phase: 3.1 },
      { x: 184, y: 64, s: 11, phase: 4.5 },
    ];
    for (const gp of glintPos) {
      const g = this._drawSparkleStar(gp.s, 0xFFF9D2);
      g.x = gp.x;
      g.y = gp.y;
      logoHolder.addChild(g);
      this._glints.push({ node: g, phase: gp.phase });
    }

    // 3. Instant Frame-1 (0%) Standalone Waving Pixar 3D Shiba grounded right on the sunlit oak countertop!
    const counterRestY = Math.round(H * 0.652);
    const shibaHeight = Math.round(415 * stageScale);

    // Soft Gaussian-feathered oak ambient-occlusion contact shadow (ZERO hard oval rim!)
    const shadow = new PIXI.Container();
    shadow.x = W / 2 - 8;
    shadow.y = counterRestY - 2;
    this.container.addChild(shadow);
    this._shibaShadow = shadow;
    addImageSprite(shadow, MAIN_SHADOW_PATH, (sp) => {
      sp.anchor.set(0.5, 0.5);
      sp.width = Math.round(284 * stageScale);
      sp.height = Math.round(64 * stageScale);
    });

    const shibaHolder = new PIXI.Container();
    shibaHolder.x = W / 2;
    shibaHolder.y = counterRestY;
    this.container.addChild(shibaHolder);
    this._shibaHolder = shibaHolder;

    addImageSprite(shibaHolder, MAIN_SHIBA_PATH, (sprite) => {
      sprite.anchor.set(0.5, 1.0);
      const scale = shibaHeight / Math.max(1, sprite.texture.height);
      sprite.scale.set(scale, scale);
    });

    // Floating sunlit dust motes across upper boutique stage
    const moteConfigs = [
      { x: W * 0.16, y: H * 0.34, r: 5.0, phase: 0.3, speed: 1.5 },
      { x: W * 0.31, y: H * 0.44, r: 3.6, phase: 1.7, speed: 1.9 },
      { x: W * 0.69, y: H * 0.36, r: 4.6, phase: 2.8, speed: 1.4 },
      { x: W * 0.84, y: H * 0.46, r: 3.8, phase: 4.1, speed: 2.1 },
      { x: W * 0.22, y: H * 0.54, r: 3.2, phase: 5.0, speed: 1.7 },
      { x: W * 0.77, y: H * 0.56, r: 4.2, phase: 0.9, speed: 1.6 },
    ];
    for (const m of moteConfigs) {
      const g = new PIXI.Graphics();
      g.beginFill(0xFFF6C2, 0.52);
      g.drawCircle(0, 0, m.r * 1.6);
      g.endFill();
      g.beginFill(0xFFFFFF, 0.92);
      g.drawCircle(0, 0, m.r * 0.65);
      g.endFill();
      g.x = m.x;
      g.y = m.y;
      this.container.addChild(g);
      this._motes.push({
        node: g,
        baseX: m.x,
        baseY: m.y,
        ampY: 9 + (m.r * 1.4),
        ampX: 5,
        phase: m.phase,
        speed: m.speed,
      });
    }

    // 5. Commercial 3D Glossy Pill Progress Bar positioned harmoniously on the coastal-turquoise counter front!
    const apronTop = Math.round(H * 0.690);
    const apronH = H - apronTop;
    this._barWidth = Math.min(510, Math.round(W * 0.68));
    this._barHeight = 38;
    this._barX = Math.round((W - this._barWidth) / 2);
    this._barY = Math.round(apronTop + apronH * 0.30);

    this._loadingLabel = new PIXI.Text('彩珠工坊准备中', createCandyTextStyle({
      fontSize: 34,
      fill: '#FFFFFF',
      stroke: 0x0E4A59,
      strokeThickness: 6.5,
      shadowColor: 0x072A34,
      shadowDistance: 2.5,
    }));
    this._loadingLabel.anchor.set(0.5);
    this._loadingLabel.x = W / 2;
    this._loadingLabel.y = this._barY - 40;
    this.container.addChild(this._loadingLabel);

    // Outer elevation cast shadow
    const barShadow = new PIXI.Graphics();
    barShadow.beginFill(0x062A34, 0.34);
    barShadow.drawRoundedRect(this._barX + 2, this._barY + 7, this._barWidth, this._barHeight, this._barHeight / 2);
    barShadow.endFill();
    this.container.addChild(barShadow);

    // Glossy snow-white outer rim + recessed deep coastal-teal glass trough
    const barBg = new PIXI.Graphics();
    barBg.lineStyle(5, 0xFFFFFF, 0.98);
    barBg.beginFill(0x0F4B5C, 0.96);
    barBg.drawRoundedRect(this._barX, this._barY, this._barWidth, this._barHeight, this._barHeight / 2);
    barBg.endFill();
    // Subtle inner top bevel shadow inside trough
    barBg.lineStyle(0);
    barBg.beginFill(0x072D38, 0.45);
    barBg.drawRoundedRect(this._barX + 6, this._barY + 5, this._barWidth - 12, 10, 5);
    barBg.endFill();
    this.container.addChild(barBg);

    this._barFill = new PIXI.Graphics();
    this.container.addChild(this._barFill);

    // Sweeping diagonal sheen clipped strictly to the active emerald progress fill
    const fillMask = new PIXI.Graphics();
    this.container.addChild(fillMask);
    this._barFillMask = fillMask;

    const sheen = new PIXI.Graphics();
    sheen.blendMode = PIXI.BLEND_MODES.ADD;
    sheen.beginFill(0xFFFFFF, 0.42);
    sheen.moveTo(-18, -24);
    sheen.lineTo(14, -24);
    sheen.lineTo(-4, 24);
    sheen.lineTo(-36, 24);
    sheen.closePath();
    sheen.endFill();
    sheen.y = this._barY + this._barHeight / 2;
    sheen.x = this._barX - 40;
    sheen.mask = fillMask;
    this.container.addChild(sheen);
    this._barSheen = sheen;

    // Gleaming sculpted golden 3D star cursor riding the leading edge of the progress bar
    const starCursor = new PIXI.Container();
    const starGlow = new PIXI.Graphics();
    starGlow.beginFill(0xFFE066, 0.42);
    starGlow.drawCircle(0, 0, 24);
    starGlow.endFill();
    starCursor.addChild(starGlow);

    const starBody = this._drawFivePointStar(18, 8.5, 0xFFD028, 0xFFFDF0, 3);
    starCursor.addChild(starBody);
    const starHighlight = new PIXI.Graphics();
    starHighlight.beginFill(0xFFFFFF, 0.85);
    starHighlight.drawCircle(-4, -5, 3.5);
    starHighlight.endFill();
    starCursor.addChild(starHighlight);
    starCursor.y = this._barY + this._barHeight / 2;
    this.container.addChild(starCursor);
    this._starCursor = starCursor;

    this._loadedText = new PIXI.Text('正在打开彩珠工坊 · 0%', createCandyTextStyle({
      fontSize: 22,
      fill: 0xF0FFF9,
      stroke: 0x0D4554,
      strokeThickness: 4.5,
      shadowColor: 0x072630,
      shadowDistance: 1.5,
    }));
    this._loadedText.anchor.set(0.5);
    this._loadedText.x = W / 2;
    this._loadedText.y = this._barY + this._barHeight + 30;
    this.container.addChild(this._loadedText);

    this._healthAdvisory = new PIXI.Text(HEALTH_GAME_ADVISORY, new PIXI.TextStyle({
      fontFamily: getHeavyFont(),
      fontSize: 15,
      fill: 0xD2F4F2,
      align: 'center',
      wordWrap: true,
      wordWrapWidth: W - 96,
      lineHeight: 23,
      dropShadow: true,
      dropShadowColor: 0x082C36,
      dropShadowBlur: 3,
      dropShadowDistance: 1.5,
      dropShadowAlpha: 0.72,
    }));
    this._healthAdvisory.anchor.set(0.5, 1);
    this._healthAdvisory.x = W / 2;
    this._healthAdvisory.y = H - Math.max(26, Math.round(H * 0.024));
    this.container.addChild(this._healthAdvisory);

    this.setProgress(0, 1);
  }

  update(dt: number): void {
    this._animClock += dt;

    // Gentle floating 3D Logo
    if (this._logoHolder) {
      this._logoHolder.y = this._logoBaseY + Math.sin(this._animClock * 2.0) * 5;
    }

    // Alive breathing & cheerful welcoming sway on the 3D Shiba mascot
    if (this._shibaHolder) {
      const breathe = Math.sin(this._animClock * 2.8);
      this._shibaHolder.scale.set(1 - breathe * 0.014, 1 + breathe * 0.022);
      this._shibaHolder.rotation = Math.sin(this._animClock * 1.9) * 0.026;
      if (this._shibaShadow) {
        this._shibaShadow.scale.set(1 - breathe * 0.025, 1);
      }
    }

    // Drifting golden sunlit motes
    for (const m of this._motes) {
      m.node.y = m.baseY + Math.sin(this._animClock * m.speed + m.phase) * m.ampY;
      m.node.x = m.baseX + Math.cos(this._animClock * m.speed * 0.7 + m.phase) * m.ampX;
      m.node.alpha = 0.55 + Math.sin(this._animClock * 2.4 + m.phase) * 0.35;
    }

    // Twinkling golden logo glints
    for (const gl of this._glints) {
      const tw = 0.5 + 0.5 * Math.sin(this._animClock * 3.4 + gl.phase);
      gl.node.scale.set(0.6 + tw * 0.65);
      gl.node.alpha = 0.35 + tw * 0.65;
    }

    // Sweeping gloss sheen across emerald loading bar
    if (this._barSheen && !this._barSheen.destroyed) {
      const cycle = (this._animClock % 1.8) / 1.8;
      this._barSheen.x = this._barX - 40 + cycle * (this._barWidth + 110);
    }

    // Gentle lively bob & sparkle pulse on the golden star cursor
    if (this._starCursor && !this._starCursor.destroyed) {
      const pulse = 1 + Math.sin(this._animClock * 5.2) * 0.09;
      this._starCursor.scale.set(pulse, pulse);
      this._starCursor.rotation = Math.sin(this._animClock * 2.6) * 0.16;
    }
  }

  setProgress(loaded: number, total: number): void {
    const progress = total > 0 ? Math.min(1, Math.max(0, loaded / total)) : 0;

    const inset = 5;
    const fillH = this._barHeight - inset * 2;
    const usableW = this._barWidth - inset * 2;
    const fillW = Math.max(fillH, Math.round(usableW * progress));
    const fx = this._barX + inset;
    const fy = this._barY + inset;

    if (this._barFill) {
      this._barFill.clear();
      // Deep emerald lower bevel
      this._barFill.beginFill(0x16A34A, 1);
      this._barFill.drawRoundedRect(fx, fy, fillW, fillH, fillH / 2);
      this._barFill.endFill();
      // Vivid bright spring-lime upper body
      this._barFill.beginFill(0x34D859, 1);
      this._barFill.drawRoundedRect(fx, fy, fillW, Math.max(10, fillH - 4), fillH / 2);
      this._barFill.endFill();
      // Crisp glossy white-mint top specular highlight strip
      this._barFill.beginFill(0xD8FFDF, 0.68);
      this._barFill.drawRoundedRect(fx + 8, fy + 3, Math.max(0, fillW - 16), 7, 3.5);
      this._barFill.endFill();
    }

    if (this._barFillMask) {
      this._barFillMask.clear();
      this._barFillMask.beginFill(0xFFFFFF, 1);
      this._barFillMask.drawRoundedRect(fx, fy, fillW, fillH, fillH / 2);
      this._barFillMask.endFill();
    }

    if (this._starCursor) {
      this._starCursor.x = fx + fillW - fillH * 0.45;
    }

    const pct = Math.round(progress * 100);
    if (this._loadedText) {
      if (loaded <= 0) {
        this._loadedText.text = `正在打开彩珠工坊 · ${pct}%`;
      } else if (loaded >= total) {
        this._loadedText.text = `准备完成，马上进店 · ${pct}%`;
      } else {
        this._loadedText.text = `正在加载潮玩素材 · ${pct}%`;
      }
    }
  }

  private _drawSparkleStar(size: number, color: number): PIXI.Graphics {
    const g = new PIXI.Graphics();
    g.beginFill(color, 1);
    const inner = size * 0.24;
    const pts = [
      0, -size, inner, -inner,
      size, 0, inner, inner,
      0, size, -inner, inner,
      -size, 0, -inner, -inner,
    ];
    g.drawPolygon(pts);
    g.endFill();
    return g;
  }

  private _drawFivePointStar(
    outerR: number,
    innerR: number,
    fillColor: number,
    strokeColor: number,
    strokeW: number,
  ): PIXI.Graphics {
    const g = new PIXI.Graphics();
    const pts: number[] = [];
    for (let i = 0; i < 10; i++) {
      const r = i % 2 === 0 ? outerR : innerR;
      const ang = -Math.PI / 2 + (i * Math.PI) / 5;
      pts.push(Math.cos(ang) * r, Math.sin(ang) * r);
    }
    g.lineStyle(strokeW, strokeColor, 1);
    g.beginFill(fillColor, 1);
    g.drawPolygon(pts);
    g.endFill();
    return g;
  }
}
