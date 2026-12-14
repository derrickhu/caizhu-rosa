import * as PIXI from 'pixi.js';
import { Game } from '@/core/Game';
import { TweenManager, Ease } from '@/core/TweenManager';
import { EventBus } from '@/core/EventBus';
import { loadImageTexture } from '@/utils/imageTexture';
import { createCandyTextStyle, createCreamTextStyle, getHeavyFont } from '@/utils/fontLoader';
import { createCreamModalPanel, createJellyButton } from '@/ui/NineSliceUi';

const PANEL_W = 500;
const PANEL_H = 580;

export class LevelCompleteOverlay extends PIXI.Container {
  private _panel: PIXI.Container;
  private _scoreText: PIXI.Text;
  private _starHolders: PIXI.Container[] = [];
  private _btnLayer: PIXI.Container;
  private _goldStarTex: PIXI.Texture | null = null;
  private _emptyStarTex: PIXI.Texture | null = null;
  private _shownStars = 0;

  constructor() {
    super();
    this.visible = false;
    this.eventMode = 'static';

    const backdrop = new PIXI.Graphics();
    backdrop.beginFill(0x0E1F2A, 0.62);
    backdrop.drawRect(0, 0, Game.logicWidth, Game.logicHeight);
    backdrop.endFill();
    backdrop.eventMode = 'static';
    this.addChild(backdrop);

    this._panel = new PIXI.Container();
    this._panel.eventMode = 'static';
    this._panel.on('pointerdown', (e) => e.stopPropagation());
    this.addChild(this._panel);

    const shell = createCreamModalPanel({
      width: PANEL_W,
      height: PANEL_H,
      title: '通关成功',
      ribbonVariant: 'gold',
    });
    this._panel.addChild(shell);

    // Warm inset stage card for stars & score
    const stageCard = new PIXI.Graphics();
    stageCard.lineStyle(2.5, 0xE7D5B7, 0.9);
    stageCard.beginFill(0xF6EAD3, 0.94);
    stageCard.drawRoundedRect(-206, -214, 412, 232, 26);
    stageCard.endFill();
    this._panel.addChild(stageCard);

    for (let i = 0; i < 3; i++) {
      const starNode = new PIXI.Container();
      starNode.x = (i - 1) * 102;
      starNode.y = i === 1 ? -156 : -140;
      this._panel.addChild(starNode);
      this._starHolders.push(starNode);
    }

    const scoreCaption = new PIXI.Text('本关得分', createCreamTextStyle({
      fontSize: 22,
      fill: 0x8A633C,
    }));
    scoreCaption.anchor.set(0.5, 0.5);
    scoreCaption.y = -76;
    this._panel.addChild(scoreCaption);

    this._scoreText = new PIXI.Text('0 分', createCandyTextStyle({
      fontSize: 56,
      fill: 0xFFCB2F,
      stroke: 0x7A3D04,
      strokeThickness: 7,
      shadowDistance: 3,
    }));
    this._scoreText.anchor.set(0.5, 0.5);
    this._scoreText.y = -24;
    this._panel.addChild(this._scoreText);

    this._btnLayer = new PIXI.Container();
    this._panel.addChild(this._btnLayer);

    void Promise.all([
      loadImageTexture('subpkg_assets/images/ui/star_3d_gold.png'),
      loadImageTexture('subpkg_assets/images/ui/star_3d_empty.png'),
    ]).then(([gold, empty]) => {
      this._goldStarTex = gold;
      this._emptyStarTex = empty;
      if (this.visible) this._renderStars(this._shownStars, false);
    });
  }

  private _renderStars(stars: number, animate: boolean): void {
    for (let i = 0; i < 3; i++) {
      const holder = this._starHolders[i];
      holder.removeChildren();
      const earned = i < stars;
      const size = i === 1 ? 104 : 84;
      const tex = earned ? this._goldStarTex : this._emptyStarTex;
      if (tex) {
        const sp = new PIXI.Sprite(tex);
        sp.anchor.set(0.5, 0.5);
        sp.width = size;
        sp.height = size;
        holder.addChild(sp);
      } else {
        const fb = new PIXI.Text('★', new PIXI.TextStyle({
          fontFamily: getHeavyFont(),
          fontSize: i === 1 ? 66 : 54,
          fill: earned ? 0xFBBF24 : 0xD4C5AA,
        }));
        fb.anchor.set(0.5, 0.5);
        holder.addChild(fb);
      }

      if (animate && earned) {
        holder.scale.set(0.25);
        TweenManager.to({
          target: holder.scale,
          props: { x: 1, y: 1 },
          duration: 0.34,
          delay: 0.28 + i * 0.16,
          ease: Ease.easeOutBack,
        });
      } else {
        holder.scale.set(1);
      }
    }
  }

  private _rebuildButtons(isLastLevel: boolean): void {
    this._btnLayer.removeChildren();

    const nextBtn = createJellyButton({
      label: isLastLevel ? '通关完成' : '下一关',
      variant: 'green',
      width: 348,
      height: 78,
      fontSize: 30,
      onTap: () => {
        this.hide();
        EventBus.emit('level:next');
      },
    });
    nextBtn.y = 90;
    this._btnLayer.addChild(nextBtn);

    const retryBtn = createJellyButton({
      label: '重玩本关',
      variant: 'blue',
      width: 164,
      height: 68,
      fontSize: 24,
      onTap: () => {
        this.hide();
        EventBus.emit('level:retry');
      },
    });
    retryBtn.x = -92;
    retryBtn.y = 190;
    this._btnLayer.addChild(retryBtn);

    const backBtn = createJellyButton({
      label: '返回选关',
      variant: 'gold',
      width: 164,
      height: 68,
      fontSize: 24,
      onTap: () => {
        this.hide();
        EventBus.emit('level:back');
      },
    });
    backBtn.x = 92;
    backBtn.y = 190;
    this._btnLayer.addChild(backBtn);
  }

  show(score: number, stars: number, isLastLevel: boolean): void {
    this._scoreText.text = `${score} 分`;
    this._shownStars = stars;
    this._renderStars(stars, true);
    this._rebuildButtons(isLastLevel);

    this._panel.x = Game.logicWidth / 2;
    this._panel.y = Game.logicHeight / 2;
    this._panel.scale.set(0.55);
    this._panel.alpha = 0;
    this.visible = true;

    TweenManager.to({ target: this._panel.scale, props: { x: 1, y: 1 }, duration: 0.32, ease: Ease.easeOutBack });
    TweenManager.to({ target: this._panel, props: { alpha: 1 }, duration: 0.22 });
  }

  hide(): void {
    this.visible = false;
  }
}
