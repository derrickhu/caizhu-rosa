import * as PIXI from 'pixi.js';
import { loadImageTexture } from '@/utils/imageTexture';

const UI = 'subpkg_assets/images/ui/';
const poses = {
  seated: { file: 'fail_hero_shiba.png', height: 292, feet: 102 },
  jump: { file: 'victory_hero_shiba.png', height: 312, feet: 98 },
  cup: { file: 'trophy_coins_3d.png', height: 286, feet: 106 },
};

/**
 * Clean Hero-First Luminous Celebration Stage (NO bulky column dwarfing the mascot!):
 * Features a large, expressive 3D Shiba / Trophy framed by a soft warm sunburst halo,
 * subtle frosted light floor pool, and feathered contact shadow.
 */
export class ResultStage extends PIXI.Container {
  private readonly art = new PIXI.Container();
  private readonly crown = new PIXI.Container();
  private subject?: PIXI.Sprite;
  private contact?: PIXI.Sprite;
  private halo?: PIXI.Sprite;

  constructor(private readonly pose: keyof typeof poses) {
    super();
    this.eventMode = 'none';
    this.addChild(this.art);
    void this.load();
  }

  setRecord(enabled: boolean): void {
    this.crown.visible = enabled;
  }

  fitBetween(top: number, bottom: number): number {
    const above = this.pose === 'cup' ? 210 : 216;
    const below = 132;
    const scale = Math.min(1.12, Math.max(0.55, (bottom - top) / (above + below)));
    this.art.scale.set(scale);
    return Math.round((top + bottom + (above - below) * scale) / 2);
  }

  private async load(): Promise<void> {
    const layout = poses[this.pose];
    const [hero, shade, glow, accent] = await Promise.all([
      loadImageTexture(UI + layout.file),
      loadImageTexture('subpkg_assets/images/pieces/contact_shadow.png'),
      loadImageTexture('subpkg_assets/images/vfx/vfx_soft_glow.png'),
      this.pose === 'cup' ? loadImageTexture(UI + 'icon_crown_3d.png') : null,
    ]);
    if (this.destroyed) return;

    if (glow) {
      const light = new PIXI.Sprite(glow);
      light.anchor.set(0.5);
      light.blendMode = PIXI.BLEND_MODES.ADD;
      light.scale.set(470 / Math.max(1, glow.width));
      light.tint = this.pose === 'seated' ? 0x7BC6FF : 0xFFF0A6;
      light.y = -40;
      this.halo = this.art.addChild(light);
    }

    if (hero && shade) {
      const contact = new PIXI.Sprite(shade);
      contact.anchor.set(0.5);
      contact.position.set(0, 98);
      contact.tint = 0x0A245E;
      contact.alpha = 0.48;
      contact.width = this.pose === 'cup' ? 256 : 214;
      contact.height = 58;
      this.contact = this.art.addChild(contact);
    }

    if (hero) {
      const subject = new PIXI.Sprite(hero);
      subject.anchor.set(0.5, 0.98);
      subject.scale.set(layout.height / Math.max(1, hero.height));
      subject.position.set(this.pose === 'seated' ? -4 : 0, layout.feet);
      this.subject = this.art.addChild(subject);
    }

    if (accent && this.pose === 'cup') {
      const icon = new PIXI.Sprite(accent);
      icon.anchor.set(0.5);
      icon.scale.set(84 / Math.max(1, accent.width));
      this.crown.addChild(icon);
      this.art.addChild(this.crown);
    }
    this.animate(0);
  }

  animate(t: number): void {
    if (this.halo) this.halo.alpha = 0.46 + Math.sin(2.8 * t) * 0.06;
    if (this.pose === 'seated') {
      if (this.subject) this.subject.rotation = Math.sin(t * 2.5) * 0.020;
    } else if (this.pose === 'jump' && this.subject) {
      const lift = Math.abs(Math.sin(t * 2.55));
      this.subject.y = poses.jump.feet - 16 * lift;
      this.subject.rotation = Math.sin(t * 2.55) * 0.032;
      if (this.contact) {
        this.contact.alpha = 0.44 - lift * 0.20;
        this.contact.width = 192 - lift * 34;
      }
    } else if (this.pose === 'cup') {
      this.crown.y = -172 + Math.sin(t * 3.2) * 5;
      this.crown.rotation = -0.05 + Math.sin(t * 2.2) * 0.05;
    }
  }
}
