import * as PIXI from 'pixi.js';
import { Game } from '@/core/Game';
import { TweenManager, Ease } from '@/core/TweenManager';
import { EventBus } from '@/core/EventBus';
import { loadImageTexture } from '@/utils/imageTexture';
import { createCandyTextStyle, createCreamTextStyle, getHeavyFont } from '@/utils/fontLoader';
import { createCreamModalPanel, createJellyButton } from '@/ui/NineSliceUi';

const PANEL_W = 526;
const PANEL_H = 652;

export interface MilestoneRewardInfo {
  propName: string;
  onDoubleClaim: () => Promise<boolean>;
}

export interface LevelCompleteShowOptions {
  levelId: number;
  chapterName: string;
  score: number;
  targetScore: number;
  clearStreak: number;
  nextGoalTeaser: string;
  milestoneReward?: MilestoneRewardInfo;
}

export class LevelCompleteOverlay extends PIXI.Container {
  private _panel: PIXI.Container;
  private _heroLayer: PIXI.Container;
  private _scoreText: PIXI.Text;
  private _metaText: PIXI.Text;
  private _teaserText: PIXI.Text;
  private _btnLayer: PIXI.Container;
  private _shibaTex: PIXI.Texture | null = null;
  private _chestTex: PIXI.Texture | null = null;
  private _glowTex: PIXI.Texture | null = null;
  private _lastOpts: LevelCompleteShowOptions | null = null;

  constructor() {
    super();
    this.visible = false;
    this.eventMode = 'static';

    const backdrop = new PIXI.Graphics();
    backdrop.beginFill(0x0E1F2A, 0.64);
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

    // Top Hero Stage Card (Cheering Shiba OR Every-5-Levels Milestone Gift Chest!)
    const heroCard = new PIXI.Graphics();
    heroCard.lineStyle(2.5, 0xE7D5B7, 0.92);
    heroCard.beginFill(0xF6EAD3, 0.95);
    heroCard.drawRoundedRect(-198, -244, 396, 178, 24);
    heroCard.endFill();
    this._panel.addChild(heroCard);

    this._heroLayer = new PIXI.Container();
    this._panel.addChild(this._heroLayer);

    // Middle Score & Next-Goal Teaser Card
    const scoreCard = new PIXI.Graphics();
    scoreCard.lineStyle(2, 0xE7D5B7, 0.9);
    scoreCard.beginFill(0xFFFDF6, 0.96);
    scoreCard.drawRoundedRect(-198, -52, 396, 130, 22);
    scoreCard.endFill();
    this._panel.addChild(scoreCard);

    this._scoreText = new PIXI.Text('0 分', createCandyTextStyle({
      fontSize: 48,
      fill: ['#FFFDF5', '#FDE047'],
      stroke: 0x7A3D04,
      strokeThickness: 6.5,
      shadowDistance: 2.5,
    }));
    this._scoreText.anchor.set(0.5, 0.5);
    this._scoreText.y = -16;
    this._panel.addChild(this._scoreText);

    this._metaText = new PIXI.Text('', createCreamTextStyle({
      fontSize: 20,
      fill: 0x6F5134,
    }));
    this._metaText.anchor.set(0.5, 0.5);
    this._metaText.y = 22;
    this._panel.addChild(this._metaText);

    const teaserPill = new PIXI.Graphics();
    teaserPill.beginFill(0xFEF3C7, 0.95);
    teaserPill.lineStyle(1.5, 0xF59E0B, 0.5);
    teaserPill.drawRoundedRect(-182, 40, 364, 30, 14);
    teaserPill.endFill();
    this._panel.addChild(teaserPill);

    this._teaserText = new PIXI.Text('', new PIXI.TextStyle({
      fontFamily: getHeavyFont(),
      fontSize: 18,
      fontWeight: 'bold',
      fill: 0xB45309,
    }));
    this._teaserText.anchor.set(0.5, 0.5);
    this._teaserText.y = 55;
    this._panel.addChild(this._teaserText);

    this._btnLayer = new PIXI.Container();
    this._panel.addChild(this._btnLayer);

    void Promise.all([
      loadImageTexture('subpkg_assets/images/themes/toyshop/mascot_shiba_cheer.png'),
      loadImageTexture('subpkg_assets/images/ui/icon_milestone_chest.png'),
      loadImageTexture('subpkg_assets/images/vfx/vfx_soft_glow.png'),
    ]).then(([shiba, chest, glow]) => {
      this._shibaTex = shiba;
      this._chestTex = chest;
      this._glowTex = glow;
      if (this.visible && this._lastOpts) {
        this._renderHero(this._lastOpts);
      }
    });
  }

  private _renderHero(opts: LevelCompleteShowOptions): void {
    this._heroLayer.removeChildren();

    if (opts.milestoneReward) {
      const reward = opts.milestoneReward;
      if (this._glowTex) {
        const halo = new PIXI.Sprite(this._glowTex);
        halo.anchor.set(0.5, 0.5);
        halo.blendMode = PIXI.BLEND_MODES.ADD;
        halo.x = -126;
        halo.y = -154;
        halo.width = 166;
        halo.height = 166;
        halo.alpha = 0.72;
        this._heroLayer.addChild(halo);
      }
      if (this._chestTex) {
        const chest = new PIXI.Sprite(this._chestTex);
        chest.anchor.set(0.5, 0.5);
        chest.x = -126;
        chest.y = -154;
        chest.width = 122;
        chest.height = 122;
        this._heroLayer.addChild(chest);
      }

      const tag = new PIXI.Text(`第 ${opts.levelId} 关 · 逢五宝箱`, createCreamTextStyle({
        fontSize: 20,
        fill: 0xB45309,
        heavy: true,
      }));
      tag.anchor.set(0.5, 0.5);
      tag.x = 56;
      tag.y = -204;
      this._heroLayer.addChild(tag);

      const grantText = new PIXI.Text(`已免费领 ${reward.propName} ×1`, createCreamTextStyle({
        fontSize: 21,
        fill: 0x3D2512,
        heavy: true,
      }));
      grantText.anchor.set(0.5, 0.5);
      grantText.x = 56;
      grantText.y = -168;
      this._heroLayer.addChild(grantText);

      let doubleClaimed = false;
      const doubleBtn = createJellyButton({
        label: '▶ 广告双倍领 +1',
        variant: 'gold',
        width: 224,
        height: 54,
        fontSize: 20,
        onTap: () => {
          if (doubleClaimed) return;
          void reward.onDoubleClaim().then((ok) => {
            if (ok && !doubleBtn.destroyed) {
              doubleClaimed = true;
              doubleBtn.visible = false;
              grantText.text = `已双倍领 ${reward.propName} ×2！`;
            }
          });
        },
      });
      doubleBtn.x = 56;
      doubleBtn.y = -110;
      this._heroLayer.addChild(doubleBtn);
      return;
    }

    // Standard linear pass hero: cheering Shiba + crisp level title
    if (this._glowTex) {
      const halo = new PIXI.Sprite(this._glowTex);
      halo.anchor.set(0.5, 0.5);
      halo.blendMode = PIXI.BLEND_MODES.ADD;
      halo.x = -112;
      halo.y = -156;
      halo.width = 186;
      halo.height = 186;
      halo.alpha = 0.65;
      this._heroLayer.addChild(halo);
    }
    if (this._shibaTex) {
      const shiba = new PIXI.Sprite(this._shibaTex);
      shiba.anchor.set(0.5, 0.5);
      shiba.x = -112;
      shiba.y = -156;
      shiba.width = 148;
      shiba.height = 148;
      this._heroLayer.addChild(shiba);
    }

    const lvlTitle = new PIXI.Text(`第 ${opts.levelId} 关 通关！`, createCandyTextStyle({
      fontSize: 31,
      fill: ['#FFFDF4', '#FDE047'],
      stroke: 0x7A3D04,
      strokeThickness: 5.5,
      shadowDistance: 2,
    }));
    lvlTitle.anchor.set(0.5, 0.5);
    lvlTitle.x = 62;
    lvlTitle.y = -176;
    this._heroLayer.addChild(lvlTitle);

    const chapSub = new PIXI.Text(
      opts.clearStreak >= 2 ? `${opts.chapterName} · 连胜 ×${opts.clearStreak}` : opts.chapterName,
      createCreamTextStyle({
        fontSize: 21,
        fill: opts.clearStreak >= 2 ? 0xC2410C : 0x6F5134,
        heavy: true,
      }),
    );
    chapSub.anchor.set(0.5, 0.5);
    chapSub.x = 62;
    chapSub.y = -124;
    this._heroLayer.addChild(chapSub);
  }

  private _rebuildButtons(levelId: number): void {
    this._btnLayer.removeChildren();

    const nextBtn = createJellyButton({
      label: '下一关',
      subLabel: `挑战第 ${levelId + 1} 关`,
      variant: 'green',
      width: 378,
      height: 88,
      fontSize: 33,
      onTap: () => {
        this.hide();
        EventBus.emit('level:next');
      },
    });
    nextBtn.y = 144;
    this._btnLayer.addChild(nextBtn);

    const homeBtn = createJellyButton({
      label: '返回首页',
      variant: 'blue',
      width: 248,
      height: 66,
      fontSize: 25,
      onTap: () => {
        this.hide();
        EventBus.emit('level:home');
      },
    });
    homeBtn.y = 244;
    this._btnLayer.addChild(homeBtn);
  }

  show(opts: LevelCompleteShowOptions): void {
    this._lastOpts = opts;
    this._scoreText.text = `${opts.score} 分`;
    this._metaText.text = opts.clearStreak >= 2
      ? `达成目标 ${opts.targetScore} 分 · 连胜 ×${opts.clearStreak}`
      : `已达成目标 ${opts.targetScore} 分`;
    this._teaserText.text = opts.nextGoalTeaser;

    this._renderHero(opts);
    this._rebuildButtons(opts.levelId);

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
