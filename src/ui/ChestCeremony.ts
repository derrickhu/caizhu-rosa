import * as PIXI from 'pixi.js';
import { Game } from '@/core/Game';
import { Ease } from '@/core/TweenManager';
import { AudioManager } from '@/core/AudioManager';
import { Platform } from '@/core/PlatformService';
import { getPropIconTexture } from '@/utils/iconLoader';
import { addImageSprite, loadImageTexture } from '@/utils/imageTexture';
import { stageRibbon } from './StageRibbon';
import { createCandyTextStyle } from '@/utils/fontLoader';
import { createJellyButton, createTheaterBackdrop } from './NineSliceUi';
import { getMilestoneChestProgress } from '@/config/LevelConfig';
import type { MilestoneRewardInfo } from './LevelCompleteOverlay';

const UI = 'subpkg_assets/images/ui/';
const GLOW = 'subpkg_assets/images/vfx/vfx_soft_glow.png';
const READY = 2.42;
const part = (time: number, start: number, end: number) =>
  Math.min(1, Math.max(0, (time - start) / (end - start)));

function label(text: string, size: number, color = 0xffffff, stroke = 0x0E3A85) {
  const node = new PIXI.Text(text, createCandyTextStyle({
    fontSize: size,
    fill: color,
    stroke,
    strokeThickness: Math.max(4, size * 0.13),
    shadowColor: 0x081C4D,
    shadowDistance: 2,
  }));
  node.anchor.set(0.5);
  return node;
}

function glow(parent: PIXI.Container, width: number, height: number, tint: number) {
  const holder = new PIXI.Container();
  parent.addChild(holder);
  addImageSprite(holder, GLOW, sp => {
    sp.anchor.set(0.5);
    sp.blendMode = PIXI.BLEND_MODES.ADD;
    sp.width = width;
    sp.height = height;
    sp.tint = tint;
  });
  return holder;
}

/**
 * Bright Toy Boutique Luxury Tiffany-Mint, Pearl-White & Champagne-Gold Blindbox Chest:
 * Normalized to ~960px local width so BOTH compact progress-bar badge (scale 0.11)
 * and hero ceremony chest (scale 0.34..0.44) share the exact same luxury blindbox identity!
 */
export class WorkshopChest extends PIXI.Container {
  private readonly _closedWrap = new PIXI.Container();
  private readonly _openWrap = new PIXI.Container();
  private readonly _mouth: PIXI.Container;

  constructor() {
    super();
    this._mouth = glow(this, 1080, 620, 0xFFE38A);
    this._mouth.y = -48;
    this.addChild(this._closedWrap, this._openWrap);
    this._openWrap.visible = false;
    this.openTo(0);

    void loadImageTexture(UI + 'boutique_chest_closed.png').then(tex => {
      if (!tex || this.destroyed) return;
      const sp = new PIXI.Sprite(tex);
      sp.anchor.set(0.5, 0.52);
      const w = 960;
      sp.width = w;
      sp.height = Math.round(w * (tex.height / Math.max(1, tex.width)));
      this._closedWrap.addChild(sp);
    });

    void loadImageTexture(UI + 'boutique_chest_open.png').then(tex => {
      if (!tex || this.destroyed) return;
      const sp = new PIXI.Sprite(tex);
      sp.anchor.set(0.5, 0.62);
      const w = 980;
      sp.width = w;
      sp.height = Math.round(w * (tex.height / Math.max(1, tex.width)));
      this._openWrap.addChild(sp);
    });
  }

  openTo(amount: number): void {
    const isOpen = amount >= 0.35;
    this._closedWrap.visible = !isOpen;
    this._openWrap.visible = isOpen;
    if (!isOpen) {
      const squash = amount / 0.35;
      this._closedWrap.scale.set(1 + squash * 0.08, 1 - squash * 0.10);
      this._closedWrap.y = squash * 24;
    } else {
      const pop = Math.min(1, (amount - 0.35) / 0.65);
      const overshoot = 1 + Math.sin(pop * Math.PI) * 0.08;
      this._openWrap.scale.set(overshoot, overshoot);
      this._openWrap.y = -18 * Math.sin(pop * Math.PI);
    }
    this._mouth.alpha = 0.22 * amount + 0.65 * Math.sin(amount * Math.PI);
  }
}

/** Starry Cobalt Spotlight Luxury Blindbox Chest Opening Ceremony with in-place ×1 -> ×2 double claim. */
export class ChestCeremony extends PIXI.Container {
  private readonly _chest = new WorkshopChest();
  private readonly _intro = new PIXI.Container();
  private readonly _title = new PIXI.Container();
  private readonly _reward = new PIXI.Container();
  private readonly _actions = new PIXI.Container();
  private readonly _progress = new PIXI.Graphics();
  private readonly _backdropRoot: PIXI.Container;
  private readonly _spotLeft: PIXI.Graphics;
  private readonly _spotRight: PIXI.Graphics;
  private readonly _shadow = new PIXI.Container();
  private readonly _cycleTotal: number;
  private readonly _ratio: PIXI.Text;
  private readonly _qty = label('× 1', 54, 0xFFE56E, 0x8F4908);
  private readonly _skip = new PIXI.Container();
  private readonly _claim: PIXI.Container;
  private readonly _next: PIXI.Container;
  private readonly _light: PIXI.Container;
  private readonly _flare: PIXI.Container;
  private _time = 0;
  private _busy = false;
  private _claimed = false;

  constructor(
    level: number,
    score: number,
    private readonly prize: MilestoneRewardInfo,
    private readonly navigate: (next: boolean) => void,
    private readonly burst: () => void,
  ) {
    super();
    const W = Game.logicWidth;
    const H = Game.logicHeight;
    const cx = W / 2;
    this._cycleTotal = getMilestoneChestProgress(level).cycleTotal;
    this._ratio = label(`${this._cycleTotal - 1} / ${this._cycleTotal}`, 28, 0xffffff, 0x0E468F);
    this.eventMode = 'static';
    this.hitArea = new PIXI.Rectangle(0, 0, W, H);

    const theater = createTheaterBackdrop(W, H, 'chest');
    this._backdropRoot = theater.root;
    this._spotLeft = theater.spotLeft;
    this._spotRight = theater.spotRight;
    this.addChild(this._backdropRoot);

    this._light = glow(this, 1080, 1080, 0x62C8FF);
    this._light.x = cx;
    this._shadow.x = cx;
    addImageSprite(this._shadow, 'subpkg_assets/images/pieces/contact_shadow.png', sp => {
      sp.anchor.set(0.5);
      sp.width = 480;
      sp.height = 104;
      sp.tint = 0x06194D;
      sp.alpha = 0.64;
    });
    this.addChild(this._shadow, this._intro, this._chest);

    this._intro.position.set(cx, H * 0.22);
    this._intro.addChild(label('第 ' + level + ' 关通过！', 58, 0xFFE878, 0x0E3A85));
    const points = label(score + ' 分', 32, 0xFFFFFF, 0x0E3A85);
    points.y = 70;
    this._intro.addChild(points);

    const track = new PIXI.Graphics();
    track.lineStyle(4, 0xA8D8FF, 0.92).beginFill(0x11367D, 0.96).drawRoundedRect(-215, -24, 430, 48, 24).endFill();
    this._progress.beginFill(0x2ED658).drawRoundedRect(0, -19, 420, 38, 19).endFill();
    this._progress.x = -210;
    this._intro.addChild(track, this._progress, this._ratio);
    track.y = this._progress.y = this._ratio.y = H * 0.452;

    this._chest.x = cx;
    this._flare = glow(this, 760, 680, 0xFFE27A);
    this._flare.x = cx;

    this.addChild(this._title, this._reward, this._actions, this._skip);
    this._title.position.set(cx, Math.max(Game.safeTop + 124, H * 0.134));
    this._title.addChild(stageRibbon('已获得', true, 520));

    this._reward.x = cx;
    glow(this._reward, 560, 380, 0xFFE382).alpha = 0.36;
    const texture = prize.propType ? getPropIconTexture(prize.propType) : null;
    if (texture) {
      const icon = new PIXI.Sprite(texture);
      icon.anchor.set(0.5);
      icon.scale.set(176 / Math.max(texture.width, texture.height));
      icon.x = -108;
      this._reward.addChild(icon);
    }
    this._qty.position.set(texture ? 86 : 0, 31);
    const name = label(prize.propName, 37, 0xFFFFFF, 0x0E3A85);
    name.position.set(texture ? 86 : 0, -39);
    this._reward.addChild(this._qty, name);

    this._actions.position.set(cx, H * 0.775);
    this._claim = createJellyButton({
      label: '看视频再领 1 个',
      variant: 'honey',
      width: 424,
      height: 94,
      fontSize: 33,
      adTicket: true,
      onTap: () => void this._double(),
    });
    this._next = createJellyButton({
      label: '下一关',
      variant: 'jade',
      width: 460,
      height: 104,
      onTap: () => this._leave(true),
    });
    this._next.y = 108;
    const home = new PIXI.Container();
    home.y = 192;
    home.eventMode = 'static';
    home.cursor = 'pointer';
    home.hitArea = new PIXI.Rectangle(-100, -28, 200, 56);
    const htxt = new PIXI.Text('返回首页', new PIXI.TextStyle({
      fontFamily: 'CaizhuRoundedHeavy, PingFang SC, Microsoft YaHei, sans-serif',
      fontSize: 24,
      fontWeight: 'bold',
      fill: 0xD4EBFF,
      dropShadow: true,
      dropShadowColor: 0x071C4F,
      dropShadowDistance: 2,
    }));
    htxt.anchor.set(0.5);
    htxt.alpha = 0.88;
    home.addChild(htxt);
    home.on('pointerdown', () => home.scale.set(0.94));
    home.on('pointerup', () => home.scale.set(1));
    home.on('pointerupoutside', () => home.scale.set(1));
    home.on('pointertap', () => {
      AudioManager.play('button');
      this._leave(false);
    });
    this._actions.addChild(this._claim, this._next, home);

    this._skip.eventMode = 'static';
    this._skip.hitArea = this.hitArea;
    const tip = label('点按跳过', 24, 0xD6EEFF, 0x0E3A85);
    tip.position.set(cx, H * 0.87);
    this._skip.addChild(tip);
    this._skip.on('pointertap', () => {
      if (this._time < READY) {
        this._time = READY;
        this.update(0);
      }
    });
    this.update(0);
  }

  private _leave(next: boolean): void {
    if (!this._busy && !this.destroyed && this._time >= READY) this.navigate(next);
  }

  private async _double(): Promise<void> {
    if (this._time < READY || this._busy || this._claimed || this.destroyed) return;
    this._busy = true;
    this._actions.interactiveChildren = false;
    this._actions.alpha = 0.62;
    try {
      const granted = await this.prize.onDoubleClaim();
      if (!granted || this.destroyed) return;
      this._claimed = true;
      this._qty.text = '× 2';
      this._claim.visible = false;
      this._next.y = 95;
      this.burst();
    } catch {
      if (!this.destroyed) Platform.showToast('视频暂时不可用');
    } finally {
      this._busy = false;
      if (!this.destroyed) {
        this._actions.alpha = 1;
        this._actions.interactiveChildren = true;
      }
    }
  }

  update(dt: number): void {
    const prev = this._time;
    const t = this._time += dt;
    const H = Game.logicHeight;

    if (!this._spotLeft.destroyed) this._spotLeft.rotation = Math.sin(t * 0.9) * 0.08;
    if (!this._spotRight.destroyed) this._spotRight.rotation = -Math.sin(t * 0.85 + 0.8) * 0.08;

    if (prev >= READY && dt > 0) {
      this._reward.y = H * 0.326 + Math.sin(t * 3.7) * 6;
      return;
    }

    const lift = part(t, 0.68, 1.38);
    const settle = Ease.easeInOutQuad(part(t, 1.38, 1.96));
    const jump = 4 * lift * (1 - lift);
    const squash = Math.sin(Math.PI * part(t, 1.38, 1.57));
    const charge = part(t, 1.49, 1.88);
    const opening = Ease.easeOutQuad(part(t, 1.83, 2.09));
    const pop = Ease.easeOutBack(part(t, 1.9, 2.3));

    const y = H * (0.48 + 0.085 * settle - 0.140 * jump);
    const size = (0.31 + 0.085 * Ease.easeOutQuad(lift) + 0.042 * jump)
      * (0.66 + 0.34 * Ease.easeOutBack(part(t, 0, 0.29)));
    this._chest.y = y + squash * 24;
    this._chest.scale.set(size * (1 + squash * 0.09), size * (1 - squash * 0.14));
    this._chest.rotation = -0.20 * jump + Math.sin(t * 61) * 0.060 * Math.sin(charge * Math.PI);
    this._chest.openTo(opening);

    this._shadow.y = H * (0.48 + 0.085 * settle) + 390 * (0.31 + 0.085 * Ease.easeOutQuad(lift));
    this._shadow.scale.set(0.83 + settle * 0.17 - 0.5 * jump);
    this._backdropRoot.alpha = Math.max(0.75, part(t, 0.2, 0.7));
    this._light.y = y;
    this._light.alpha = 0.32 + 0.28 * lift;
    this._flare.y = y - 62;
    this._flare.alpha = 0.45 * charge * (1 - part(t, 1.94, 2.27));

    this._intro.alpha = 1 - part(t, 0.57, 0.8);
    if (this._intro.alpha > 0) {
      const fill = part(t, 0.22, 0.56);
      const base = (this._cycleTotal - 1) / this._cycleTotal;
      this._progress.scale.x = base + fill * (1 - base);
      if (fill === 1) this._ratio.text = `${this._cycleTotal} / ${this._cycleTotal}`;
    }

    if (prev < 0.68 && t >= 0.68) { AudioManager.play('gachaRoll'); this.burst(); }
    if (prev < 1.38 && t >= 1.38) { AudioManager.play('woodTap'); Platform.vibrateShort('light'); }
    if (prev < 1.85 && t >= 1.85) { AudioManager.play('propSuccess'); this.burst(); }

    this._reward.y = y - 28 - pop * (H * 0.232 - 28) + Math.sin(t * 3.7) * 6;
    this._reward.scale.set(pop);
    this._title.scale.set(Ease.easeOutBack(part(t, 2.05, 2.38)));
    this._skip.visible = t < READY;
    this._skip.alpha = 1 - part(t, 1.8, 2.07);
    this._actions.visible = t >= 2.17;
    this._actions.interactiveChildren = t >= READY && !this._busy;
    if (!this._busy) this._actions.alpha = part(t, 2.17, READY);
    this._actions.y = Math.min(H * 0.765, H - 288) + 54 * (1 - Ease.easeOutQuad(part(t, 2.17, READY)));
  }
}
