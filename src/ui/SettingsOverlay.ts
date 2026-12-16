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
  createJellyButton,
  createPillSliceBox,
} from '@/ui/NineSliceUi';

const PANEL_W = 596;
const PANEL_H = 656;
const CARD_W = 498;
const UI = 'subpkg_assets/images/ui/';

interface ToggleParts {
  bgOn: PIXI.Container;
  bgOff: PIXI.Container;
  knob: PIXI.Container;
  text: PIXI.Text;
}

/**
 * Modern 2026 Glossy Sky-Cerulean & Snow-White 3D Settings Modal:
 *   - ZERO muddy brown wood frame, ZERO flat beige procedural boxes, ZERO flat drawn close X!
 *   - Baked 3D coral close button, soft recessed sky-ice rows & elastic animated 3D pill toggles!
 */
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
    backdrop.beginFill(0x111E42, 0.72);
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
      title: '游 戏 设 置',
      ribbonVariant: 'violet',
      onClose: () => this.hide(),
    });
    this._panel.addChild(shell);

    this._musicToggle = this._createSettingRow(-162, '背景音乐', '轻快阳光场景配乐', !AudioManager.musicMuted, (enabled) => {
      AudioManager.musicMuted = !enabled;
    });
    this._sfxToggle = this._createSettingRow(-48, '互动音效', '拟物点击、落珠与消除音效', !AudioManager.sfxMuted, (enabled) => {
      AudioManager.sfxMuted = !enabled;
      if (enabled) AudioManager.play('select');
    });
    this._createUserIdBlock(116);

    const closeBtn = createJellyButton({
      label: '完 成',
      variant: 'green',
      width: 264,
      height: 74,
      fontSize: 28,
      onTap: () => this.hide(),
    });
    closeBtn.y = 258;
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

    // Clean borderless soft periwinkle recessed capsule (ZERO muddy beige box!)
    const bg = new PIXI.Graphics();
    bg.beginFill(0xEBF3FF, 1);
    bg.drawRoundedRect(-CARD_W / 2, -48, CARD_W, 96, 26);
    bg.endFill();
    row.addChild(bg);

    const titleText = new PIXI.Text(title, new PIXI.TextStyle({
      fontFamily: getHeavyFont(),
      fontSize: 27,
      fontWeight: 'bold',
      fill: 0x1E3A6E,
    }));
    titleText.x = -CARD_W / 2 + 28;
    titleText.y = -32;
    row.addChild(titleText);

    const subText = new PIXI.Text(subtitle, new PIXI.TextStyle({
      fontFamily: getHeavyFont(),
      fontSize: 17,
      fontWeight: 'bold',
      fill: 0x6280B5,
    }));
    subText.x = -CARD_W / 2 + 28;
    subText.y = 6;
    row.addChild(subText);

    // Glossy 3D Pill Toggle Switch with elastic sliding pearl knob!
    const toggle = new PIXI.Container();
    toggle.x = CARD_W / 2 - 74;
    toggle.eventMode = 'static';
    toggle.cursor = 'pointer';
    toggle.hitArea = new PIXI.RoundedRectangle(-56, -28, 112, 56, 28);
    row.addChild(toggle);

    const bgOff = createPillSliceBox(`${UI}ui_pill_row_white.png`, 108, 48, 0xDCE6F7);
    bgOff.x = -54;
    bgOff.y = -24;
    toggle.addChild(bgOff);

    const bgOn = createPillSliceBox(`${UI}ui_pill_row_lime.png`, 108, 48, 0x45D91A);
    bgOn.x = -54;
    bgOn.y = -24;
    toggle.addChild(bgOn);

    const text = new PIXI.Text('', createCandyTextStyle({
      fontSize: 19,
      fill: '#FFFFFF',
      stroke: 0x155E09,
      strokeThickness: 3.5,
      shadowDistance: 1,
    }));
    text.anchor.set(0.5);
    toggle.addChild(text);

    const knob = new PIXI.Container();
    const kg = new PIXI.Graphics();
    kg.beginFill(0x1E3A6E, 0.18);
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

    const bg = new PIXI.Graphics();
    bg.beginFill(0xEBF3FF, 1);
    bg.drawRoundedRect(-CARD_W / 2, -92, CARD_W, 184, 26);
    bg.endFill();
    block.addChild(bg);

    const title = new PIXI.Text('游戏 usrid', new PIXI.TextStyle({
      fontFamily: getHeavyFont(),
      fontSize: 24,
      fontWeight: 'bold',
      fill: 0x1E3A6E,
    }));
    title.x = -CARD_W / 2 + 28;
    title.y = -68;
    block.addChild(title);

    this._userIdText = new PIXI.Text('', new PIXI.TextStyle({
      fontSize: 18,
      fill: 0x25539C,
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
      width: 108,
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
    copy.x = CARD_W / 2 - 76;
    copy.y = -52;
    block.addChild(copy);

    this._hintText = new PIXI.Text('', new PIXI.TextStyle({
      fontFamily: getHeavyFont(),
      fontSize: 16,
      fontWeight: 'bold',
      fill: 0x6280B5,
    }));
    this._hintText.x = -CARD_W / 2 + 28;
    this._hintText.y = 48;
    block.addChild(this._hintText);
  }

  private _syncToggle(parts: ToggleParts, enabled: boolean, animate: boolean): void {
    parts.bgOn.visible = enabled;
    parts.bgOff.visible = !enabled;
    parts.text.text = enabled ? '开' : '关';
    parts.text.x = enabled ? -18 : 18;
    parts.text.style = enabled
      ? createCandyTextStyle({ fontSize: 19, fill: '#FFFFFF', stroke: 0x155E09, strokeThickness: 3.5, shadowDistance: 1 })
      : new PIXI.TextStyle({ fontFamily: getHeavyFont(), fontSize: 19, fontWeight: 'bold', fill: 0x6280B5 });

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
    this._userIdText.text = uid || '获取中...';
  }
}
