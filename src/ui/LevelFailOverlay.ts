import * as PIXI from 'pixi.js';
import { Game } from '@/core/Game';
import { TweenManager, Ease } from '@/core/TweenManager';
import { EventBus } from '@/core/EventBus';
import { AudioManager } from '@/core/AudioManager';
import { addImageSprite } from '@/utils/imageTexture';

const PANEL_W = 430;
const PANEL_H = 560;

export interface LevelFailShowOptions {
  score: number;
  passScore: number;
  failReason: string;
  canRevive: boolean;
  onRevive?: () => void;
}

export class LevelFailOverlay extends PIXI.Container {
  private _panel: PIXI.Container;
  private _scoreText: PIXI.Text;
  private _targetText: PIXI.Text;
  private _gapText: PIXI.Text;
  private _topBtnText: PIXI.Text;
  private _midBtnText: PIXI.Text;
  private _botBtnText: PIXI.Text;

  private _canRevive = false;
  private _onRevive: (() => void) | null = null;

  constructor() {
    super();
    this.visible = false;

    const backdrop = new PIXI.Graphics();
    backdrop.beginFill(0x000000, 0.56);
    backdrop.drawRect(0, 0, Game.logicWidth, Game.logicHeight);
    backdrop.endFill();
    backdrop.eventMode = 'static';
    this.addChild(backdrop);

    this._panel = new PIXI.Container();
    this.addChild(this._panel);

    const imageLayer = new PIXI.Container();
    this._panel.addChild(imageLayer);
    addImageSprite(imageLayer, 'subpkg_level/images/level_complete_panel.png', (sprite) => {
      sprite.anchor.set(0.5, 0.5);
      sprite.width = PANEL_W;
      sprite.height = PANEL_H;
    });

    const title = new PIXI.Text('惜败一步', new PIXI.TextStyle({
      fontSize: 40,
      fill: 0xFFFFFF,
      stroke: 0x7A1233,
      strokeThickness: 5,
      fontWeight: 'bold',
      fontFamily: 'PingFang SC, Microsoft YaHei, Arial',
      dropShadow: true,
      dropShadowColor: 0x000000,
      dropShadowBlur: 3,
      dropShadowDistance: 2,
      dropShadowAlpha: 0.35,
    }));
    title.anchor.set(0.5, 0.5);
    title.y = -224;
    this._panel.addChild(title);

    this._scoreText = new PIXI.Text('当前: 0分', new PIXI.TextStyle({
      fontSize: 42,
      fill: 0xFFE082,
      stroke: 0x8A3A00,
      strokeThickness: 5,
      fontFamily: 'Arial',
      fontWeight: 'bold',
      dropShadow: true,
      dropShadowColor: 0x000000,
      dropShadowBlur: 3,
      dropShadowDistance: 2,
      dropShadowAlpha: 0.3,
    }));
    this._scoreText.anchor.set(0.5, 0.5);
    this._scoreText.y = -104;
    this._panel.addChild(this._scoreText);

    this._targetText = new PIXI.Text('一星目标: 0分', new PIXI.TextStyle({
      fontSize: 25,
      fill: 0xE0F2FE,
      stroke: 0x174078,
      strokeThickness: 4,
      fontWeight: 'bold',
      fontFamily: 'PingFang SC, Microsoft YaHei, Arial',
      align: 'center',
    }));
    this._targetText.anchor.set(0.5, 0.5);
    this._targetText.y = -46;
    this._panel.addChild(this._targetText);

    this._gapText = new PIXI.Text('', new PIXI.TextStyle({
      fontSize: 23,
      fill: 0xFEF08A,
      stroke: 0x7C2D12,
      strokeThickness: 4,
      fontWeight: 'bold',
      fontFamily: 'PingFang SC, Microsoft YaHei, Arial',
      wordWrap: true,
      wordWrapWidth: 320,
      align: 'center',
    }));
    this._gapText.anchor.set(0.5, 0.5);
    this._gapText.y = 8;
    this._panel.addChild(this._gapText);

    // 精确对齐 level_complete_panel.png 烘焙的三枚按钮位置（绿 92 / 蓝 158 / 灰 224），消灭空按钮
    this._topBtnText = this._createButtonHitArea('▶ 看广告复活', 92, () => {
      AudioManager.play('button');
      if (this._canRevive && this._onRevive) {
        const cb = this._onRevive;
        this.hide();
        cb();
      } else {
        this.hide();
        EventBus.emit('level:retry');
      }
    });

    this._midBtnText = this._createButtonHitArea('重新挑战', 158, () => {
      AudioManager.play('button');
      if (this._canRevive) {
        this.hide();
        EventBus.emit('level:retry');
      } else {
        this.hide();
        EventBus.emit('level:back');
      }
    });

    this._botBtnText = this._createButtonHitArea('返回选关', 224, () => {
      AudioManager.play('button');
      this.hide();
      if (this._canRevive) {
        EventBus.emit('level:back');
      } else {
        EventBus.emit('level:home');
      }
    });
  }

  private _createButtonHitArea(label: string, yOff: number, onClick: () => void): PIXI.Text {
    const btn = new PIXI.Container();
    btn.y = yOff;
    btn.eventMode = 'static';
    btn.cursor = 'pointer';

    const hit = new PIXI.Graphics();
    hit.beginFill(0xFFFFFF, 0.001);
    hit.drawRoundedRect(-136, -25, 272, 50, 25);
    hit.endFill();
    btn.addChild(hit);

    const text = new PIXI.Text(label, new PIXI.TextStyle({
      fontSize: 24,
      fill: 0xFFFFFF,
      stroke: 0x174078,
      strokeThickness: 4,
      fontWeight: 'bold',
      fontFamily: 'PingFang SC, Microsoft YaHei, Arial',
    }));
    text.anchor.set(0.5, 0.5);
    btn.addChild(text);

    btn.on('pointerdown', onClick);
    this._panel.addChild(btn);
    return text;
  }

  show(opts: LevelFailShowOptions): void {
    this._canRevive = opts.canRevive;
    this._onRevive = opts.onRevive ?? null;

    const gap = Math.max(1, opts.passScore - opts.score);
    this._scoreText.text = `当前: ${opts.score}分`;
    this._targetText.text = `一星目标: ${opts.passScore}分`;

    if (opts.canRevive) {
      if (opts.failReason === 'step_limit') {
        this._gapText.text = `仅差 ${gap} 分过关！加 10 步直接拿下`;
        this._topBtnText.text = '▶ 看广告 +10 步';
      } else if (opts.failReason === 'time_out') {
        this._gapText.text = `仅差 ${gap} 分过关！加 60 秒继续冲`;
        this._topBtnText.text = '▶ 看广告 +60 秒';
      } else {
        this._gapText.text = `仅差 ${gap} 分过关！清空 1/3 棋盘续命`;
        this._topBtnText.text = '▶ 看广告清盘复活';
      }
      this._midBtnText.text = '重新挑战';
      this._botBtnText.text = '返回选关';
    } else {
      this._gapText.text = `差 ${gap} 分过关，换个起手再来一把！`;
      this._topBtnText.text = '重新挑战';
      this._midBtnText.text = '返回选关';
      this._botBtnText.text = '返回首页';
    }

    this._panel.x = Game.logicWidth / 2;
    this._panel.y = Game.logicHeight / 2;
    this._panel.scale.set(0.5);
    this._panel.alpha = 0;
    this.visible = true;

    TweenManager.to({ target: this._panel.scale, props: { x: 1, y: 1 }, duration: 0.35, ease: Ease.easeOutBack });
    TweenManager.to({ target: this._panel, props: { alpha: 1 }, duration: 0.25 });
  }

  hide(): void {
    this.visible = false;
    this._onRevive = null;
  }
}
