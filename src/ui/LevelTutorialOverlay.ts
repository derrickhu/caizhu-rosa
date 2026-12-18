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

const hints = {
  select: '点一下这颗红珠',
  move: '点亮格，连成五颗！',
  complete: '没消除时，这三颗会落下',
};

/** The board owns input during both moves. Only the short, dismissible preview owns a hit area. */
export class LevelTutorialOverlay extends PIXI.Container {
  private readonly _bubble = new PIXI.Container();
  private readonly _plate = new PIXI.Graphics();
  private readonly _text = new PIXI.Text('', {
    fontFamily: getHeavyFont(), fontSize: 29, fill: 0xffffff, fontWeight: 'bold',
  });
  private readonly _ring = new PIXI.Graphics();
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
    this.addChild(this._ring, this._bubble, this._hand);
    loadImageTexture('subpkg_assets/images/tutorial_hand_pointer.png').then(tex => {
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
    const p = done ? t.preview : step === 'move' ? t.target : t.source;
    this._ring.position.copyFrom(p);
    const g = this._ring.clear();
    if (done) {
      const { width, height } = t.previewBanner;
      g.lineStyle(6, 0xffde54).drawRoundedRect(-width / 2, -height / 2, width, height, 44);
    } else {
      const r = t.ballRadius + 7;
      g.lineStyle(11, 0x934315, 0.55).drawCircle(0, 0, r);
      g.lineStyle(7, 0xffcf28).drawCircle(0, 0, r);
      g.lineStyle(3, 0xfffee6).drawCircle(0, 0, r - 3);
      if (step === 'move') {
        g.lineStyle(0).beginFill(0xffcf28, 0.45).drawCircle(0, 0, r - 4).endFill();
      }
    }
    this._hand.visible = !done;
    this.update(0);
  }

  update(dt: number): void {
    if (!this.visible) return;
    this._time += dt;
    this._shake = Math.max(0, this._shake - dt);
    this._bubble.x = Game.logicWidth / 2 + this._shake * 42 * Math.sin(this._shake * 56);
    const pulse = (1 - Math.cos(this._time * 8)) / 2;
    this._ring.scale.set(1 + pulse * 0.06);
    this._hand.position.set(this._ring.x + 8 + pulse * 11, this._ring.y + 10 + pulse * 14);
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
