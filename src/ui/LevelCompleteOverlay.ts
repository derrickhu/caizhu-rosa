import * as PIXI from 'pixi.js';
import { Game } from '@/core/Game';
import { TweenManager, Ease } from '@/core/TweenManager';
import { EventBus } from '@/core/EventBus';
import { AudioManager } from '@/core/AudioManager';
import { addImageSprite } from '@/utils/imageTexture';

const PANEL_W = 430;
const PANEL_H = 560;

export interface LevelCompleteShowOptions {
  score: number;
  stars: number;
  isLastLevel: boolean;
  coinsEarned: number;
  onTripleCoins?: () => Promise<boolean>;
}

export class LevelCompleteOverlay extends PIXI.Container {
  private _panel: PIXI.Container;
  private _coinText: PIXI.Text;
  private _subText: PIXI.Text;
  private _tripleBtn: PIXI.Container;
  private _tripleBg: PIXI.Graphics;
  private _tripleText: PIXI.Text;
  private _nextText: PIXI.Text;
  private _starNodes: PIXI.Container[] = [];
  private _starSprites: Array<PIXI.Sprite | null> = [];
  private _shownStars = 0;
  private _tripleClaimed = false;
  private _tripleBusy = false;
  private _onTripleCoins: (() => Promise<boolean>) | null = null;

  constructor() {
    super();
    this.visible = false;

    const backdrop = new PIXI.Graphics();
    backdrop.beginFill(0x000000, 0.54);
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

    const title = new PIXI.Text('订单完工！', new PIXI.TextStyle({
      fontSize: 38,
      fill: 0xFFFFFF,
      stroke: 0x0B3A88,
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

    for (let i = 0; i < 3; i++) {
      const starNode = new PIXI.Container();
      starNode.x = (i - 1) * 76;
      starNode.y = -114;
      this._panel.addChild(starNode);
      this._starNodes.push(starNode);
      this._starSprites.push(null);

      addImageSprite(starNode, 'subpkg_level/images/level_select_star.png', (sprite) => {
        sprite.anchor.set(0.5, 0.5);
        sprite.width = 68;
        sprite.height = 68;
        sprite.tint = i < this._shownStars ? 0xFFFFFF : 0x7B8AAE;
        this._starSprites[i] = sprite;
      });
    }

    this._coinText = new PIXI.Text('+60 匠心币', new PIXI.TextStyle({
      fontSize: 38,
      fill: 0xFFE082,
      stroke: 0x8A3A00,
      strokeThickness: 5,
      fontWeight: 'bold',
      fontFamily: 'PingFang SC, Microsoft YaHei, Arial',
      dropShadow: true,
      dropShadowColor: 0x000000,
      dropShadowBlur: 3,
      dropShadowDistance: 2,
      dropShadowAlpha: 0.3,
    }));
    this._coinText.anchor.set(0.5, 0.5);
    this._coinText.y = -48;
    this._panel.addChild(this._coinText);

    this._subText = new PIXI.Text('可用于解锁手链图鉴屋与限定彩珠皮肤', new PIXI.TextStyle({
      fontSize: 17,
      fill: 0xE0F2FE,
      stroke: 0x103B66,
      strokeThickness: 3,
      fontWeight: 'bold',
      fontFamily: 'PingFang SC, Microsoft YaHei, Arial',
    }));
    this._subText.anchor.set(0.5, 0.5);
    this._subText.y = -12;
    this._panel.addChild(this._subText);

    // Optional voluntary 3x coins rewarded button (Group 3 rewardMeta)
    this._tripleBtn = new PIXI.Container();
    this._tripleBtn.y = 32;
    this._tripleBtn.eventMode = 'static';
    this._tripleBtn.cursor = 'pointer';
    this._tripleBtn.hitArea = new PIXI.RoundedRectangle(-146, -24, 292, 48, 24);

    this._tripleBg = new PIXI.Graphics();
    this._tripleBtn.addChild(this._tripleBg);
    this._drawTripleBtn(false);

    this._tripleText = new PIXI.Text('▶ 看广告领 3 倍币', new PIXI.TextStyle({
      fontSize: 21,
      fill: 0xFFFBEB,
      stroke: 0x7C2D12,
      strokeThickness: 4,
      fontWeight: 'bold',
      fontFamily: 'PingFang SC, Microsoft YaHei, Arial',
    }));
    this._tripleText.anchor.set(0.5, 0.5);
    this._tripleBtn.addChild(this._tripleText);

    this._tripleBtn.on('pointerdown', () => {
      if (this._tripleClaimed || this._tripleBusy || !this._onTripleCoins) return;
      AudioManager.play('button');
      this._tripleBusy = true;
      void this._onTripleCoins().then((ok) => {
        this._tripleBusy = false;
        if (ok) {
          this._tripleClaimed = true;
          this._drawTripleBtn(true);
          this._tripleText.text = '✓ 已领取 3 倍匠心币';
          this._tripleText.style.fill = 0xD1FAE5;
          this._tripleText.style.stroke = 0x064E3B;
        }
      });
    });
    this._panel.addChild(this._tripleBtn);

    this._nextText = this._createButtonHitArea('下一关', 92, () => {
      AudioManager.play('button');
      this.hide();
      EventBus.emit('level:next');
    });
    this._createButtonHitArea('重玩', 158, () => {
      AudioManager.play('button');
      this.hide();
      EventBus.emit('level:retry');
    });
    this._createButtonHitArea('返回选关', 224, () => {
      AudioManager.play('button');
      this.hide();
      EventBus.emit('level:back');
    });
  }

  private _drawTripleBtn(claimed: boolean): void {
    const g = this._tripleBg;
    g.clear();
    g.lineStyle(2.5, claimed ? 0x6EE7B7 : 0xFEF08A, 0.95);
    g.beginFill(claimed ? 0x065F46 : 0xD97706, 0.95);
    g.drawRoundedRect(-146, -22, 292, 44, 22);
    g.endFill();
  }

  private _createButtonHitArea(label: string, yOff: number, onClick: () => void): PIXI.Text {
    const btn = new PIXI.Container();
    btn.y = yOff;
    btn.eventMode = 'static';
    btn.cursor = 'pointer';

    const hit = new PIXI.Graphics();
    hit.beginFill(0xFFFFFF, 0.001);
    hit.drawRoundedRect(-132, -24, 264, 48, 24);
    hit.endFill();
    btn.addChild(hit);

    const text = new PIXI.Text(label, new PIXI.TextStyle({
      fontSize: 25,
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

  show(opts: LevelCompleteShowOptions): void {
    this._coinText.text = `+${opts.coinsEarned} 匠心币`;
    this._nextText.text = opts.isLastLevel ? '回工坊地图' : '下一关';
    this._shownStars = opts.stars;
    this._tripleClaimed = false;
    this._tripleBusy = false;
    this._onTripleCoins = opts.onTripleCoins ?? null;

    this._tripleBtn.visible = !!opts.onTripleCoins && opts.coinsEarned > 0;
    this._drawTripleBtn(false);
    this._tripleText.text = `▶ 看广告领 3 倍 (+${opts.coinsEarned * 2})`;
    this._tripleText.style.fill = 0xFFFBEB;
    this._tripleText.style.stroke = 0x7C2D12;

    for (let i = 0; i < 3; i++) {
      const earned = i < opts.stars;
      this._starNodes[i].alpha = earned ? 1 : 0.45;
      this._starNodes[i].scale.set(earned ? 0.35 : 0.9);
      if (this._starSprites[i]) {
        this._starSprites[i]!.tint = earned ? 0xFFFFFF : 0x7B8AAE;
      }
    }

    this._panel.x = Game.logicWidth / 2;
    this._panel.y = Game.logicHeight / 2;
    this._panel.scale.set(0.5);
    this._panel.alpha = 0;
    this.visible = true;

    TweenManager.to({ target: this._panel.scale, props: { x: 1, y: 1 }, duration: 0.35, ease: Ease.easeOutBack });
    TweenManager.to({ target: this._panel, props: { alpha: 1 }, duration: 0.25 });

    for (let i = 0; i < 3; i++) {
      if (i < opts.stars) {
        TweenManager.to({
          target: this._starNodes[i].scale,
          props: { x: 1, y: 1 },
          duration: 0.3,
          delay: 0.36 + i * 0.18,
          ease: Ease.easeOutBack,
        });
      }
    }
  }

  hide(): void {
    this.visible = false;
    this._onTripleCoins = null;
  }
}
