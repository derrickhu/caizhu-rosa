import * as PIXI from 'pixi.js';
import { Game } from '@/core/Game';
import type { Scene } from '@/core/SceneManager';
import { HEALTH_GAME_ADVISORY } from '@/config/GameConfig';
import { createBgSprite } from '@/utils/bgHelper';
import { addImageSprite } from '@/utils/imageTexture';
import { createCandyTextStyle, getHeavyFont } from '@/utils/fontLoader';

const MAIN_BG_PATH = 'images/loading_screen.jpg';
const MAIN_LOGO_PATH = 'images/logo_cz5.png';
const MAIN_BUBBLE_PATH = 'images/bubble_iridescent_3d.png';

interface FloatingBubble {
  node: PIXI.Container;
  baseX: number;
  y: number;
  speedY: number;
  ampX: number;
  phase: number;
  maxH: number;
}

interface TwinkleStar {
  node: PIXI.Graphics;
  phase: number;
  speed: number;
}

export class LoadingScene implements Scene {
  readonly name = 'loading';
  readonly container = new PIXI.Container();

  private _animClock = 0;
  private _logoHolder: PIXI.Container | null = null;
  private _logoBaseY = 0;
  private _bubbles: FloatingBubble[] = [];
  private _stars: TwinkleStar[] = [];

  private _barFill: PIXI.Graphics | null = null;
  private _barSheen: PIXI.Graphics | null = null;
  private _barFillMask: PIXI.Graphics | null = null;
  private _starCursor: PIXI.Container | null = null;
  private _loadedText: PIXI.Text | null = null;
  private _healthAdvisory: PIXI.Text | null = null;

  private _barWidth = 500;
  private _barHeight = 36;
  private _barX = 0;
  private _barY = 0;

  /**
   * Called by main.ts once subpkg_assets fonts finish loading — refreshes fonts smoothly
   * (Cinematic splash key art + Candy Crown Logo + floating bubbles are live from 0% Frame 1!).
   */
  addGameTitle(): void {
    const heavy = getHeavyFont();
    if (this._loadedText && !this._loadedText.destroyed) {
      this._loadedText.style.fontFamily = heavy;
    }
    if (this._healthAdvisory && !this._healthAdvisory.destroyed) {
      this._healthAdvisory.style.fontFamily = heavy;
    }
  }

  onEnter(): void {
    this.container.removeChildren();
    this._animClock = 0;
    this._bubbles = [];
    this._stars = [];

    const W = Game.logicWidth;
    const H = Game.logicHeight;

    // 1. Full-bleed Pixar Movie-Poster Splash Key Art (750x1560 tall-safe uniform aspect-cover — ZERO distortion!)
    const bg = createBgSprite(MAIN_BG_PATH, W, H, 0x24A8FF);
    this.container.addChild(bg);

    // 2. Live Foreground Parallax Iridescent Soap Bubbles drifting upward across sunny edges
    const bubbleSpecs = [
      { x: W * 0.11, y: H * 0.78, size: 54, speedY: 28, ampX: 12, phase: 0.4 },
      { x: W * 0.89, y: H * 0.66, size: 60, speedY: 24, ampX: 14, phase: 1.9 },
      { x: W * 0.08, y: H * 0.36, size: 38, speedY: 32, ampX: 10, phase: 3.1 },
      { x: W * 0.91, y: H * 0.28, size: 42, speedY: 26, ampX: 11, phase: 4.5 },
      { x: W * 0.20, y: H * 0.22, size: 30, speedY: 22, ampX: 8, phase: 2.3 },
      { x: W * 0.80, y: H * 0.82, size: 34, speedY: 30, ampX: 9, phase: 5.2 },
    ];
    for (const bs of bubbleSpecs) {
      const holder = new PIXI.Container();
      holder.x = bs.x;
      holder.y = bs.y;
      holder.alpha = 0.82;
      this.container.addChild(holder);
      addImageSprite(holder, MAIN_BUBBLE_PATH, (sp) => {
        sp.anchor.set(0.5, 0.5);
        sp.width = bs.size;
        sp.height = bs.size;
      });
      this._bubbles.push({
        node: holder,
        baseX: bs.x,
        y: bs.y,
        speedY: bs.speedY,
        ampX: bs.ampX,
        phase: bs.phase,
        maxH: H,
      });
    }

    // 3. Brand-New Candy-Crown 3D Title Logo floating gracefully in the sunlit cerulean sky!
    const logoHolder = new PIXI.Container();
    logoHolder.x = W / 2;
    this._logoBaseY = Math.max(Game.safeTop + 144, H * 0.146);
    logoHolder.y = this._logoBaseY;
    this.container.addChild(logoHolder);
    this._logoHolder = logoHolder;

    addImageSprite(logoHolder, MAIN_LOGO_PATH, (sprite) => {
      sprite.anchor.set(0.5, 0.5);
      const targetWidth = Math.min(610, W * 0.82);
      sprite.width = targetWidth;
      sprite.height = targetWidth * (sprite.texture.height / Math.max(1, sprite.texture.width));
    });

    // Shimmering 4-point golden star glints orbiting the Crown Logo & rainbow sky
    const starSpecs = [
      { x: -252, y: -52, s: 13, phase: 0.3, speed: 3.4, parent: logoHolder },
      { x: 256, y: -42, s: 15, phase: 1.7, speed: 3.1, parent: logoHolder },
      { x: -168, y: 82, s: 11, phase: 3.0, speed: 3.8, parent: logoHolder },
      { x: 186, y: 78, s: 12, phase: 4.4, speed: 3.2, parent: logoHolder },
      { x: W * 0.14, y: H * 0.52, s: 11, phase: 0.9, speed: 2.9, parent: this.container },
      { x: W * 0.87, y: H * 0.46, s: 12, phase: 2.4, speed: 3.3, parent: this.container },
    ];
    for (const ss of starSpecs) {
      const g = this._drawSparkleStar(ss.s, 0xFFFBE0);
      g.x = ss.x;
      g.y = ss.y;
      ss.parent.addChild(g);
      this._stars.push({ node: g, phase: ss.phase, speed: ss.speed });
    }

    // 4. Royal-Match-Grade Glossy Jewel 3D Loading Bar floating over the bright aqua cloud cushion!
    this._barWidth = Math.min(510, Math.round(W * 0.68));
    this._barHeight = 36;
    this._barX = Math.round((W - this._barWidth) / 2);
    this._barY = H - Math.round(Math.max(206, H * 0.145));

    // Soft bright cobalt drop shadow beneath bar
    const barShadow = new PIXI.Graphics();
    barShadow.beginFill(0x093D85, 0.34);
    barShadow.drawRoundedRect(this._barX + 2, this._barY + 7, this._barWidth, this._barHeight, this._barHeight / 2);
    barShadow.endFill();
    this.container.addChild(barShadow);

    // Thick luminous snow-white rim + vibrant royal-cobalt crystal glass trough
    const barBg = new PIXI.Graphics();
    barBg.lineStyle(5, 0xFFFFFF, 0.99);
    barBg.beginFill(0x1455B8, 0.96);
    barBg.drawRoundedRect(this._barX, this._barY, this._barWidth, this._barHeight, this._barHeight / 2);
    barBg.endFill();
    // Subtle deep inner top bevel
    barBg.lineStyle(0);
    barBg.beginFill(0x0B3278, 0.46);
    barBg.drawRoundedRect(this._barX + 6, this._barY + 5, this._barWidth - 12, 10, 5);
    barBg.endFill();
    this.container.addChild(barBg);

    this._barFill = new PIXI.Graphics();
    this.container.addChild(this._barFill);

    // Sweeping glossy sheen clipped strictly inside active bar fill
    const fillMask = new PIXI.Graphics();
    this.container.addChild(fillMask);
    this._barFillMask = fillMask;

    const sheen = new PIXI.Graphics();
    sheen.blendMode = PIXI.BLEND_MODES.ADD;
    sheen.beginFill(0xFFFFFF, 0.46);
    sheen.moveTo(-18, -24);
    sheen.lineTo(16, -24);
    sheen.lineTo(-4, 24);
    sheen.lineTo(-38, 24);
    sheen.closePath();
    sheen.endFill();
    sheen.y = this._barY + this._barHeight / 2;
    sheen.x = this._barX - 40;
    sheen.mask = fillMask;
    this.container.addChild(sheen);
    this._barSheen = sheen;

    // Gleaming sculpted golden 3D star riding the bar's leading tip
    const starCursor = new PIXI.Container();
    const starGlow = new PIXI.Graphics();
    starGlow.beginFill(0xFFE566, 0.50);
    starGlow.drawCircle(0, 0, 24);
    starGlow.endFill();
    starCursor.addChild(starGlow);
    starCursor.addChild(this._drawFivePointStar(18, 8.5, 0xFFD224, 0xFFFFFF, 3.2));
    const starDot = new PIXI.Graphics();
    starDot.beginFill(0xFFFFFF, 0.90);
    starDot.drawCircle(-4, -5, 3.5);
    starDot.endFill();
    starCursor.addChild(starDot);
    starCursor.y = this._barY + this._barHeight / 2;
    this.container.addChild(starCursor);
    this._starCursor = starCursor;

    // Crisp unobstructed royal-blue candy status readout below the bar
    this._loadedText = new PIXI.Text('正在进入潮玩乐园 · 0%', createCandyTextStyle({
      fontSize: 23,
      fill: '#FFFFFF',
      stroke: 0x104A9E,
      strokeThickness: 5,
      shadowColor: 0x082B66,
      shadowDistance: 2,
    }));
    this._loadedText.anchor.set(0.5);
    this._loadedText.x = W / 2;
    this._loadedText.y = this._barY + this._barHeight + 28;
    this.container.addChild(this._loadedText);

    // Clean, legible health game advisory anchored at bottom with safe iPhone home-indicator margin
    this._healthAdvisory = new PIXI.Text(HEALTH_GAME_ADVISORY, new PIXI.TextStyle({
      fontFamily: getHeavyFont(),
      fontSize: 15,
      fill: 0xFFFFFF,
      stroke: 0x114B96,
      strokeThickness: 3,
      align: 'center',
      wordWrap: true,
      wordWrapWidth: W - 96,
      lineHeight: 22,
      dropShadow: true,
      dropShadowColor: 0x0A2E66,
      dropShadowBlur: 3,
      dropShadowDistance: 1.5,
      dropShadowAlpha: 0.65,
    }));
    this._healthAdvisory.anchor.set(0.5, 1);
    this._healthAdvisory.x = W / 2;
    this._healthAdvisory.y = H - Math.max(22, Math.round(H * 0.022));
    this.container.addChild(this._healthAdvisory);

    this.setProgress(0, 1);
  }

  update(dt: number): void {
    const safeDt = Math.min(0.05, Math.max(0, dt));
    this._animClock += safeDt;

    if (this._logoHolder) {
      this._logoHolder.y = this._logoBaseY + Math.sin(this._animClock * 2.1) * 5;
      const breath = 1 + Math.sin(this._animClock * 2.1) * 0.012;
      this._logoHolder.scale.set(breath, breath);
    }

    for (const b of this._bubbles) {
      b.y -= b.speedY * safeDt;
      if (b.y < -60) b.y = b.maxH + 60;
      b.node.y = b.y;
      b.node.x = b.baseX + Math.sin(this._animClock * 1.4 + b.phase) * b.ampX;
    }

    for (const st of this._stars) {
      const tw = 0.5 + 0.5 * Math.sin(this._animClock * st.speed + st.phase);
      st.node.scale.set(0.55 + tw * 0.7);
      st.node.alpha = 0.35 + tw * 0.65;
    }

    if (this._barSheen && !this._barSheen.destroyed) {
      const cycle = (this._animClock % 1.7) / 1.7;
      this._barSheen.x = this._barX - 40 + cycle * (this._barWidth + 110);
    }

    if (this._starCursor && !this._starCursor.destroyed) {
      const pulse = 1 + Math.sin(this._animClock * 5.2) * 0.1;
      this._starCursor.scale.set(pulse, pulse);
      this._starCursor.rotation = Math.sin(this._animClock * 2.8) * 0.18;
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
      // Juicy electric-emerald lower bevel
      this._barFill.beginFill(0x16B84E, 1);
      this._barFill.drawRoundedRect(fx, fy, fillW, fillH, fillH / 2);
      this._barFill.endFill();
      // Fresh bright candy-lime upper liquid
      this._barFill.beginFill(0x42EB62, 1);
      this._barFill.drawRoundedRect(fx, fy, fillW, Math.max(10, fillH - 4), fillH / 2);
      this._barFill.endFill();
      // Bright sun-mint glossy top specular ribbon
      this._barFill.beginFill(0xE0FFE6, 0.74);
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
        this._loadedText.text = `正在进入潮玩乐园 · ${pct}%`;
      } else if (loaded >= total) {
        this._loadedText.text = `乐园已就绪，马上出发 · ${pct}%`;
      } else {
        this._loadedText.text = `正在加载潮玩素材 · ${pct}%`;
      }
    }
  }

  private _drawSparkleStar(size: number, color: number): PIXI.Graphics {
    const g = new PIXI.Graphics();
    g.beginFill(color, 1);
    const inner = size * 0.24;
    g.drawPolygon([
      0, -size, inner, -inner,
      size, 0, inner, inner,
      0, size, -inner, inner,
      -size, 0, -inner, -inner,
    ]);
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
