import * as PIXI from 'pixi.js';
import { Game } from './Game';
import { TweenManager, Ease } from './TweenManager';

export interface Scene {
  readonly name: string;
  readonly container: PIXI.Container;
  onEnter?(): void;
  onExit?(): void;
  update?(dt: number): void;
}

class SceneManagerClass {
  private _scenes: Map<string, Scene> = new Map();
  private _currentScene: Scene | null = null;
  private _curtain: PIXI.Graphics | null = null;

  register(scene: Scene): void {
    this._scenes.set(scene.name, scene);
  }

  switchTo(name: string, opts?: { immediate?: boolean }): void {
    const nextScene = this._scenes.get(name);
    if (!nextScene) {
      console.error(`[SceneManager] 场景 "${name}" 未注册`);
      return;
    }
    if (!Game.stage) {
      console.error('[SceneManager] Game.stage 未初始化');
      return;
    }

    const hadScene = this._currentScene !== null;
    if (this._currentScene) {
      TweenManager.cancelTarget(this._currentScene.container);
      this._currentScene.onExit?.();
      Game.stage.removeChild(this._currentScene.container);
    }

    Game.stage.pivot.set(0, 0);
    TweenManager.cancelTarget(nextScene.container);

    this._currentScene = nextScene;
    Game.stage.addChild(nextScene.container);
    nextScene.onEnter?.();

    // Silky synchronous pearl-white velvet curtain fade (zero input lag, zero E2E race!)
    if (hadScene && !opts?.immediate && name !== 'loading') {
      this._playPearlCurtainFade();
    }
  }

  private _playPearlCurtainFade(): void {
    if (!Game.stage) return;
    if (!this._curtain || this._curtain.destroyed) {
      const g = new PIXI.Graphics();
      g.eventMode = 'none';
      this._curtain = g;
    }
    const c = this._curtain;
    c.clear();
    c.beginFill(0xF5FBFF, 1);
    c.drawRect(0, 0, Game.logicWidth, Game.logicHeight);
    c.endFill();
    c.alpha = 0.68;
    TweenManager.cancelTarget(c);
    Game.stage.addChild(c);
    TweenManager.to({
      target: c,
      props: { alpha: 0 },
      duration: 0.24,
      ease: Ease.easeOutQuad,
      onComplete: () => {
        if (c.parent) c.parent.removeChild(c);
      },
    });
  }

  get current(): Scene | null {
    return this._currentScene;
  }
}

export const SceneManager = new SceneManagerClass();
