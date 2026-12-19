import * as PIXI from 'pixi.js';
import { Game } from '@/core/Game';
import { loadImageTexture } from '@/utils/imageTexture';
import { getHeavyFont } from '@/utils/fontLoader';
import type { Point } from '@/systems/PathFinder';

export type LevelTutorialStep = 'select' | 'move' | 'complete';

export interface LevelTutorialTargets {
  preview: PIXI.Point;
  source: PIXI.Point;
  target: PIXI.Point;
  cellSize: number;
  ballRadius: number;
  boardTop: number;
  previewBanner: { width: number; height: number };
}

const hints: Record<LevelTutorialStep, string> = {
  select: '按住红珠，拖到亮格！',
  move: '落入亮格，连成五颗！',
  complete: '没消除时，这三颗会落下',
};

/**
 * Dual-Mode First-Move Tutorial Overlay (v2.4.0):
 *  - Visually demonstrates modern press-and-drag (hand smoothly glides from `source` -> `target`
 *    along golden guide dots while both rings pulse), AND seamlessly accepts BOTH 1-stroke drag
 *    and traditional 2-tap (`tap source` -> `tap target`)!
 */
export class LevelTutorialOverlay extends PIXI.Container {
  private readonly _bubble = new PIXI.Container();
  private readonly _plate = new PIXI.Graphics();
  private readonly _text = new PIXI.Text('', {
    fontFamily: getHeavyFont(), fontSize: 28, fill: 0xffffff, fontWeight: 'bold',
  });
  private readonly _guideTrail = new PIXI.Graphics();
  private readonly _sourceRing = new PIXI.Graphics();
  private readonly _targetRing = new PIXI.Graphics();
  private readonly _hand = new PIXI.Container();
  private _targets: LevelTutorialTargets | null = null;
  private _step: LevelTutorialStep = 'select';
  private _onDone: (() => void) | null = null;
  private _time = 0;
  private _shake = 0;

  constructor() {
    super();
    this.visible = false;
    this.eventMode = 'none';
    this.interactiveChildren = false;
    this.hitArea = new PIXI.Rectangle(0, 0, Game.logicWidth, Game.logicHeight);
    this._text.anchor.set(0.5);
    this._bubble.addChild(this._plate, this._text);
    this.addChild(this._guideTrail, this._sourceRing, this._targetRing, this._bubble, this._hand);
    loadImageTexture('subpkg_assets/images/tutorial_hand_pointer.png').then((tex) => {
      if (!tex || this.destroyed) return;
      const sp = new PIXI.Sprite(tex);
      sp.anchor.set(0.10, 0.90);
      sp.scale.set(98 / tex.width, -98 / tex.width);
      this._hand.addChild(sp);
    });
    this.on('pointertap', () => {
      if (this._step === 'complete') this._finish();
    });
  }

  show(targets: LevelTutorialTargets, onDone: () => void): void {
    this._targets = targets;
    this._onDone = onDone;
    this.visible = true;
    this.setStep('select');
  }

  get currentStep(): LevelTutorialStep { return this._step; }

  allowsCell(cell: Point, source: Point, target: Point): boolean {
    const allowed = this._step === 'select' ? source : target;
    return this._step !== 'complete' && cell.row === allowed.row && cell.col === allowed.col;
  }

  flashRejected(): void { this._shake = 0.25; }

  setStep(step: LevelTutorialStep): void {
    const t = this._targets;
    if (!t) return;
    this._time = this._shake = 0;
    this._step = step;
    const done = step === 'complete';
    this.eventMode = done ? 'static' : 'none';
    this._text.text = hints[step];
    const w = this._text.width + 60;
    this._plate.clear().lineStyle(4, 0xA6E0FF).beginFill(0x1652B8, 0.96)
      .drawRoundedRect(-w / 2, -32, w, 64, 32).endFill();
    this._bubble.position.set(Game.logicWidth / 2, t.boardTop - 9);

    this._guideTrail.clear();
    this._sourceRing.clear();
    this._targetRing.clear();

    if (done) {
      this._sourceRing.visible = false;
      this._guideTrail.visible = false;
      this._targetRing.visible = true;
      this._targetRing.position.copyFrom(t.preview);
      const { width, height } = t.previewBanner;
      this._targetRing.lineStyle(6, 0xffde54).drawRoundedRect(-width / 2, -height / 2, width, height, 44);
    } else {
      const r = t.ballRadius + 7;
      // Source ring (active in 'select', subtle anchor in 'move')
      this._sourceRing.visible = step === 'select';
      this._sourceRing.position.copyFrom(t.source);
      this._sourceRing.lineStyle(10, 0x934315, 0.50).drawCircle(0, 0, r);
      this._sourceRing.lineStyle(6.5, 0xffcf28).drawCircle(0, 0, r);
      this._sourceRing.lineStyle(2.5, 0xfffee6).drawCircle(0, 0, r - 3);

      // Glowing target landing ring (visible in BOTH 'select' and 'move' so drag destination is obvious!)
      this._targetRing.visible = true;
      this._targetRing.position.copyFrom(t.target);
      this._targetRing.lineStyle(10, 0x934315, 0.45).drawCircle(0, 0, r);
      this._targetRing.lineStyle(6.5, 0xffcf28).drawCircle(0, 0, r);
      this._targetRing.lineStyle(2.5, 0xfffee6).drawCircle(0, 0, r - 3);
      this._targetRing.lineStyle(0).beginFill(0xffcf28, step === 'move' ? 0.45 : 0.30).drawCircle(0, 0, r - 4).endFill();

      // Static golden guide dots between source & target (drawn ONCE per step, zero per-frame clear!)
      this._guideTrail.visible = step === 'select';
      if (step === 'select') {
        const dots = 4;
        for (let i = 1; i <= dots; i++) {
          const k = i / (dots + 1);
          const gx = t.source.x + (t.target.x - t.source.x) * k;
          const gy = t.source.y + (t.target.y - t.source.y) * k;
          this._guideTrail.lineStyle(2.5, 0xffffff, 0.90);
          this._guideTrail.beginFill(0xffcf28, 0.92);
          this._guideTrail.drawCircle(gx, gy, 6.5);
          this._guideTrail.endFill();
        }
      }
    }

    this._hand.visible = !done;
    this.update(0);
  }

  update(dt: number): void {
    if (!this.visible || !this._targets) return;
    this._time += dt;
    this._shake = Math.max(0, this._shake - dt);
    this._bubble.x = Game.logicWidth / 2 + this._shake * 42 * Math.sin(this._shake * 56);

    const pulse = (1 - Math.cos(this._time * 8)) / 2;
    this._sourceRing.scale.set(1 + pulse * 0.06);
    this._targetRing.scale.set(1 + pulse * 0.06);
    this._guideTrail.alpha = 0.65 + pulse * 0.35;

    if (this._step === 'select') {
      // Smoothly demonstrate press-and-drag glide from source -> target -> brief hold -> loop!
      const cycle = (this._time % 1.45) / 1.45;
      const slideT = cycle < 0.16
        ? 0
        : cycle < 0.76
          ? 0.5 - 0.5 * Math.cos(((cycle - 0.16) / 0.60) * Math.PI)
          : 1;
      const hx = this._targets.source.x + (this._targets.target.x - this._targets.source.x) * slideT;
      const hy = this._targets.source.y + (this._targets.target.y - this._targets.source.y) * slideT;
      const pressScale = cycle < 0.84 ? 0.93 : 1.0;
      this._hand.scale.set(pressScale);
      this._hand.position.set(hx + 10, hy + 12);
    } else if (this._step === 'move') {
      this._hand.scale.set(1);
      this._hand.position.set(
        this._targetRing.x + 8 + pulse * 11,
        this._targetRing.y + 10 + pulse * 14,
      );
    }

    if (this._step === 'complete' && this._time >= 1.85) this._finish();
  }

  private _finish(): void {
    const done = this._onDone;
    this.hide();
    done?.();
  }

  hide(): void {
    this.visible = false;
    this.eventMode = 'none';
    this._targets = null;
    this._onDone = null;
  }
}
