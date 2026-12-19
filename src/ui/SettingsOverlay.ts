import { workshopSurface } from './WorkshopControls';
import * as PIXI from 'pixi.js';
import { Game } from '@/core/Game';
import { Platform } from '@/core/PlatformService';
import { AudioManager } from '@/core/AudioManager';
import { BackendService } from '@/core/BackendService';
import { UserProfileManager } from '@/managers/UserProfileManager';
import { TweenManager, Ease } from '@/core/TweenManager';
import { createCandyTextStyle, getHeavyFont } from '@/utils/fontLoader';
import {
  createCreamModalPanel,
  createDividerLine,
  createJellyButton,
} from '@/ui/NineSliceUi';

const PANEL_W = 548;
const PANEL_H = 528;
const ROW_W = 446;

interface ToggleParts {
  bgOn: PIXI.Container;
  bgOff: PIXI.Container;
  knob: PIXI.Container;
  text: PIXI.Text;
}

/**
 * Bright Toy Boutique Settings Modal (v2.2.0 — Frameless Porcelain Standard):
 * ZERO nested procedural card boxes and ZERO explanatory prose clutter.
 */
export class SettingsOverlay extends PIXI.Container {
  private _panel: PIXI.Container;
  private _userIdText!: PIXI.Text;
  private _musicToggle: ToggleParts;
  private _sfxToggle: ToggleParts;
  private _onClose: (() => void) | null = null;

  constructor(onClose?: () => void) {
    super();
    this._onClose = onClose || null;
    this.visible = false;
    this.eventMode = 'static';

    const backdrop = new PIXI.Graphics();
    backdrop.beginFill(0x0B265C, 0.64);
    backdrop.drawRect(0, 0, Game.logicWidth, Game.logicHeight);
    backdrop.endFill();
    backdrop.eventMode = 'static';
    backdrop.on('pointerdown', () => this.hide());
    this.addChild(backdrop);

    this._panel = new PIXI.Container();
    this._panel.eventMode = 'static';
    this._panel.on('pointerdown', (e) => e.stopPropagation());
    this.addChild(this._panel);

    const shell = createCreamModalPanel({
      width: PANEL_W,
      height: PANEL_H,
      title: '游戏设置',
      onClose: () => this.hide(),
    });
    this._panel.addChild(shell);

    // 3 Clean Frameless Rows directly on Pearl Porcelain separated by delicate hairlines
    this._musicToggle = this._createSettingRow(-142, '背景音乐', !AudioManager.musicMuted, (enabled) => {
      AudioManager.musicMuted = !enabled;
    });
    const d1 = createDividerLine(ROW_W);
    d1.y = -94;
    this._panel.addChild(d1);

    this._sfxToggle = this._createSettingRow(-46, '互动音效', !AudioManager.sfxMuted, (enabled) => {
      AudioManager.sfxMuted = !enabled;
      if (enabled) AudioManager.play('select');
    });
    const d2 = createDividerLine(ROW_W);
    d2.y = 4;
    this._panel.addChild(d2);

    this._createUserIdBlock(66);

    const closeBtn = createJellyButton({
      label: '完 成',
      variant: 'jade',
      width: 286,
      height: 76,
      fontSize: 30,
      onTap: () => this.hide(),
    });
    closeBtn.y = 186;
    this._panel.addChild(closeBtn);
  }

  show(): void {
    this._refreshToggles();
    this._refreshUserId();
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

  private _createSettingRow(
    y: number,
    title: string,
    enabled: boolean,
    onToggle: (enabled: boolean) => void,
  ): ToggleParts {
    const row = new PIXI.Container();
    row.y = y;
    this._panel.addChild(row);

    const titleText = new PIXI.Text(title, new PIXI.TextStyle({
      fontFamily: getHeavyFont(),
      fontSize: 28,
      fontWeight: 'bold',
      fill: 0x1A3D6B,
    }));
    titleText.anchor.set(0, 0.5);
    titleText.x = -ROW_W / 2 + 8;
    row.addChild(titleText);

    const toggle = new PIXI.Container();
    toggle.x = ROW_W / 2 - 58;
    toggle.eventMode = 'static';
    toggle.cursor = 'pointer';
    toggle.hitArea = new PIXI.RoundedRectangle(-56, -28, 112, 56, 28);
    row.addChild(toggle);

    const bgOff = workshopSurface('linen', 108, 48);
    bgOff.x = -54;
    bgOff.y = -24;
    toggle.addChild(bgOff);

    const bgOn = workshopSurface('jade', 108, 48);
    bgOn.x = -54;
    bgOn.y = -24;
    toggle.addChild(bgOn);

    const text = new PIXI.Text('', createCandyTextStyle({
      fontSize: 19,
      fill: '#FFFFFF',
      stroke: 0x0E6B20,
      strokeThickness: 3.5,
      shadowDistance: 1,
    }));
    text.anchor.set(0.5);
    toggle.addChild(text);

    const knob = new PIXI.Container();
    const kg = new PIXI.Graphics();
    kg.beginFill(0x1A3D6B, 0.18);
    kg.drawCircle(0, 3, 20);
    kg.endFill();
    kg.beginFill(0xFFFFFF, 1);
    kg.drawCircle(0, 0, 19);
    kg.endFill();
    knob.addChild(kg);
    toggle.addChild(knob);

    const parts: ToggleParts = { bgOn, bgOff, knob, text };
    this._syncToggle(parts, enabled, false);

    toggle.on('pointerdown', () => {
      AudioManager.play('button');
      const nextEnabled = !parts.bgOn.visible;
      onToggle(nextEnabled);
      this._syncToggle(parts, nextEnabled, true);
    });

    return parts;
  }

  private _createUserIdBlock(y: number): void {
    const block = new PIXI.Container();
    block.y = y;
    this._panel.addChild(block);

    const title = new PIXI.Text('玩家 ID', new PIXI.TextStyle({
      fontFamily: getHeavyFont(),
      fontSize: 25,
      fontWeight: 'bold',
      fill: 0x1A3D6B,
    }));
    title.anchor.set(0, 0.5);
    title.x = -ROW_W / 2 + 8;
    title.y = -18;
    block.addChild(title);

    this._userIdText = new PIXI.Text('', new PIXI.TextStyle({
      fontSize: 19,
      fill: 0x35699E,
      fontWeight: 'bold',
      fontFamily: getHeavyFont(),
    }));
    this._userIdText.anchor.set(0, 0.5);
    this._userIdText.x = -ROW_W / 2 + 8;
    this._userIdText.y = 18;
    block.addChild(this._userIdText);

    const copy = createJellyButton({
      label: '复制',
      variant: 'blue',
      width: 108,
      height: 48,
      fontSize: 21,
      onTap: () => {
        const userId = this._getUserId();
        if (!userId) {
          Platform.showToast('正在获取玩家 ID');
          return;
        }
        void Platform.setClipboardData(userId).then((ok) => {
          Platform.showToast(ok ? '已复制' : '复制失败', ok ? 'success' : 'none');
        });
      },
    });
    copy.x = ROW_W / 2 - 58;
    copy.y = 0;
    block.addChild(copy);
  }

  private _syncToggle(parts: ToggleParts, enabled: boolean, animate: boolean): void {
    parts.bgOn.visible = enabled;
    parts.bgOff.visible = !enabled;
    parts.text.text = enabled ? '开' : '关';
    parts.text.x = enabled ? -18 : 18;
    parts.text.style = enabled
      ? createCandyTextStyle({ fontSize: 19, fill: '#FFFFFF', stroke: 0x0E6B20, strokeThickness: 3.5, shadowDistance: 1 })
      : new PIXI.TextStyle({ fontFamily: getHeavyFont(), fontSize: 19, fontWeight: 'bold', fill: 0x4E7299 });

    const targetX = enabled ? 28 : -28;
    if (animate) {
      TweenManager.to({ target: parts.knob, props: { x: targetX }, duration: 0.16, ease: Ease.easeOutBack });
    } else {
      parts.knob.x = targetX;
    }
  }

  private _refreshToggles(): void {
    this._syncToggle(this._musicToggle, !AudioManager.musicMuted, false);
    this._syncToggle(this._sfxToggle, !AudioManager.sfxMuted, false);
  }

  private _getUserId(): string {
    return BackendService.userId || UserProfileManager.userId || '';
  }

  private _refreshUserId(): void {
    const uid = this._getUserId();
    if (!uid) {
      this._userIdText.text = '获取中...';
      return;
    }
    const clean = uid.startsWith('anon:anon_')
      ? `访客 · ${uid.slice('anon:anon_'.length)}`
      : uid.startsWith('anon:')
        ? `访客 · ${uid.slice('anon:'.length)}`
        : uid;
    this._userIdText.text = clean.length > 22 ? clean.slice(0, 22) + '…' : clean;
  }
}
