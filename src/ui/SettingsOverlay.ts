import * as PIXI from 'pixi.js';
import { Game } from '@/core/Game';
import { Platform } from '@/core/PlatformService';
import { AudioManager } from '@/core/AudioManager';
import { BackendService } from '@/core/BackendService';
import { UserProfileManager } from '@/managers/UserProfileManager';
import { TweenManager, Ease } from '@/core/TweenManager';
import { createCandyTextStyle, createCreamTextStyle, getHeavyFont } from '@/utils/fontLoader';
import { createCreamModalPanel, createJellyButton } from '@/ui/NineSliceUi';

const PANEL_W = 596;
const PANEL_H = 650;
const CARD_W = 496;

interface ToggleParts {
  track: PIXI.Graphics;
  knob: PIXI.Graphics;
  text: PIXI.Text;
}

export class SettingsOverlay extends PIXI.Container {
  private _panel: PIXI.Container;
  private _userIdText!: PIXI.Text;
  private _hintText!: PIXI.Text;
  private _musicToggle: ToggleParts;
  private _sfxToggle: ToggleParts;
  private _onClose: (() => void) | null = null;

  constructor(onClose?: () => void) {
    super();
    this._onClose = onClose || null;
    this.visible = false;
    this.eventMode = 'static';

    const backdrop = new PIXI.Graphics();
    backdrop.beginFill(0x0E1F2A, 0.58);
    backdrop.drawRect(0, 0, Game.logicWidth, Game.logicHeight);
    backdrop.endFill();
    backdrop.eventMode = 'static';
    backdrop.on('pointerdown', () => this.hide());
    this.addChild(backdrop);

    this._panel = new PIXI.Container();
    this._panel.eventMode = 'static';
    this._panel.on('pointerdown', (e) => e.stopPropagation());
    this.addChild(this._panel);

    this._drawPanel();
    this._musicToggle = this._createSettingRow(-166, '背景音乐', '轻快阳光场景配乐', !AudioManager.musicMuted, (enabled) => {
      AudioManager.musicMuted = !enabled;
    });
    this._sfxToggle = this._createSettingRow(-46, '互动音效', '拟物点击、落珠与消除音效', !AudioManager.sfxMuted, (enabled) => {
      AudioManager.sfxMuted = !enabled;
      if (enabled) AudioManager.play('select');
    });
    this._createUserIdBlock(122);

    const closeBtn = createJellyButton({
      label: '完 成',
      variant: 'green',
      width: 248,
      height: 68,
      fontSize: 27,
      onTap: () => this.hide(),
    });
    closeBtn.y = 266;
    this._panel.addChild(closeBtn);
  }

  show(): void {
    this._refreshToggles();
    this._refreshUserId();
    this._hintText.text = '联系客服或反馈问题时，可一键复制上方 usrid';
    this._panel.x = Game.logicWidth / 2;
    this._panel.y = Game.logicHeight / 2;
    this._panel.scale.set(0.62);
    this._panel.alpha = 0;
    this.visible = true;

    TweenManager.to({ target: this._panel.scale, props: { x: 1, y: 1 }, duration: 0.28, ease: Ease.easeOutBack });
    TweenManager.to({ target: this._panel, props: { alpha: 1 }, duration: 0.2 });

    void BackendService.ensureToken()
      .then(() => {
        UserProfileManager.setUserId(BackendService.userId);
        if (this.visible) this._refreshUserId();
      })
      .catch(() => {
        if (this.visible) this._refreshUserId();
      });
  }

  hide(): void {
    if (!this.visible) return;
    this.visible = false;
    this._onClose?.();
  }

  private _drawPanel(): void {
    const shell = createCreamModalPanel({
      width: PANEL_W,
      height: PANEL_H,
      title: '游 戏 设 置',
      ribbonVariant: 'teal',
    });
    this._panel.addChild(shell);

    // Sculpted round coral close button at top-right corner
    const close = new PIXI.Container();
    close.x = PANEL_W / 2 - 22;
    close.y = -PANEL_H / 2 + 22;
    close.eventMode = 'static';
    close.cursor = 'pointer';
    close.hitArea = new PIXI.Circle(0, 0, 32);

    const cg = new PIXI.Graphics();
    cg.lineStyle(4, 0xFFF7E4, 0.96);
    cg.beginFill(0xEF4444, 1);
    cg.drawCircle(0, 0, 26);
    cg.endFill();
    close.addChild(cg);

    const closeX = new PIXI.Text('×', createCandyTextStyle({
      fontSize: 34,
      stroke: 0x7F1D1D,
      strokeThickness: 4,
      shadowDistance: 1,
    }));
    closeX.anchor.set(0.5, 0.54);
    close.addChild(closeX);

    close.on('pointerdown', () => {
      AudioManager.play('button');
      this.hide();
    });
    this._panel.addChild(close);
  }

  private _createSettingRow(
    y: number,
    title: string,
    subtitle: string,
    enabled: boolean,
    onToggle: (enabled: boolean) => void,
  ): ToggleParts {
    const row = new PIXI.Container();
    row.y = y;
    this._panel.addChild(row);

    const bg = new PIXI.Graphics();
    this._drawWarmCard(bg, CARD_W, 96, 24);
    row.addChild(bg);

    const titleText = new PIXI.Text(title, createCreamTextStyle({
      fontSize: 28,
      fill: 0x3D2512,
    }));
    titleText.x = -CARD_W / 2 + 28;
    titleText.y = -30;
    row.addChild(titleText);

    const subText = new PIXI.Text(subtitle, new PIXI.TextStyle({
      fontFamily: getHeavyFont(),
      fontSize: 18,
      fill: 0x8A6642,
    }));
    subText.x = -CARD_W / 2 + 28;
    subText.y = 8;
    row.addChild(subText);

    const toggle = new PIXI.Container();
    toggle.x = CARD_W / 2 - 74;
    toggle.eventMode = 'static';
    toggle.cursor = 'pointer';
    toggle.hitArea = new PIXI.RoundedRectangle(-56, -28, 112, 56, 28);
    row.addChild(toggle);

    const track = new PIXI.Graphics();
    const knob = new PIXI.Graphics();
    const text = new PIXI.Text('', new PIXI.TextStyle({
      fontSize: 20,
      fill: 0xFFFFFF,
      fontWeight: 'bold',
      fontFamily: getHeavyFont(),
    }));
    text.anchor.set(0.5);
    toggle.addChild(track, knob, text);

    const parts = { track, knob, text };
    this._drawToggle(parts, enabled);

    toggle.on('pointerdown', () => {
      AudioManager.play('button');
      const nextEnabled = parts.text.text !== '开';
      onToggle(nextEnabled);
      this._drawToggle(parts, nextEnabled);
    });

    return parts;
  }

  private _createUserIdBlock(y: number): void {
    const block = new PIXI.Container();
    block.y = y;
    this._panel.addChild(block);

    const bg = new PIXI.Graphics();
    this._drawWarmCard(bg, CARD_W, 184, 24);
    block.addChild(bg);

    const title = new PIXI.Text('游戏 usrid', createCreamTextStyle({
      fontSize: 25,
      fill: 0x3D2512,
    }));
    title.x = -CARD_W / 2 + 28;
    title.y = -68;
    block.addChild(title);

    this._userIdText = new PIXI.Text('', new PIXI.TextStyle({
      fontSize: 18,
      fill: 0x16687A,
      fontWeight: 'bold',
      fontFamily: getHeavyFont(),
      wordWrap: true,
      wordWrapWidth: 440,
      breakWords: true,
      lineHeight: 24,
    }));
    this._userIdText.x = -CARD_W / 2 + 28;
    this._userIdText.y = -12;
    block.addChild(this._userIdText);

    const copy = createJellyButton({
      label: '复制',
      variant: 'blue',
      width: 102,
      height: 46,
      fontSize: 20,
      onTap: () => {
        const userId = this._getUserId();
        if (!userId) {
          Platform.showToast('usrid 获取中');
          return;
        }
        void Platform.setClipboardData(userId).then((ok) => {
          Platform.showToast(ok ? 'usrid 已复制' : '复制失败，请长按选择', ok ? 'success' : 'none');
        });
      },
    });
    copy.x = CARD_W / 2 - 74;
    copy.y = -52;
    block.addChild(copy);

    this._hintText = new PIXI.Text('', new PIXI.TextStyle({
      fontSize: 18,
      fill: 0x8A6642,
      fontFamily: getHeavyFont(),
      align: 'center',
      wordWrap: true,
      wordWrapWidth: 440,
    }));
    this._hintText.anchor.set(0.5);
    this._hintText.y = 58;
    block.addChild(this._hintText);
  }

  private _drawWarmCard(g: PIXI.Graphics, w: number, h: number, radius: number): void {
    g.lineStyle(2.5, 0xE5D2B2, 0.95);
    g.beginFill(0xF6EAD3, 0.96);
    g.drawRoundedRect(-w / 2, -h / 2, w, h, radius);
    g.endFill();

    g.lineStyle(1.5, 0xFFFDF8, 0.85);
    g.drawRoundedRect(-w / 2 + 4, -h / 2 + 4, w - 8, h - 8, Math.max(10, radius - 4));
  }

  private _refreshToggles(): void {
    this._drawToggle(this._musicToggle, !AudioManager.musicMuted);
    this._drawToggle(this._sfxToggle, !AudioManager.sfxMuted);
  }

  private _refreshUserId(): void {
    const userId = this._getUserId();
    this._userIdText.text = userId || '获取中...';
  }

  private _getUserId(): string {
    return BackendService.userId || UserProfileManager.userId || '';
  }

  private _drawToggle(parts: ToggleParts, enabled: boolean): void {
    parts.track.clear();
    parts.track.lineStyle(3, enabled ? 0xBBF7D0 : 0xD6C4A8, 1);
    parts.track.beginFill(enabled ? 0x22C55E : 0xA89680, 1);
    parts.track.drawRoundedRect(-52, -24, 104, 48, 24);
    parts.track.endFill();

    parts.knob.clear();
    parts.knob.lineStyle(3, enabled ? 0x15803D : 0x7A6A58, 0.95);
    parts.knob.beginFill(0xFFFDF9, 1);
    parts.knob.drawCircle(enabled ? 26 : -26, 0, 21);
    parts.knob.endFill();

    parts.text.text = enabled ? '开' : '关';
    parts.text.x = enabled ? -20 : 20;
  }
}
