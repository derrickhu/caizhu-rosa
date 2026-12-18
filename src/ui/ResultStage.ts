import * as PIXI from 'pixi.js';
import { loadImageTexture } from '@/utils/imageTexture';

const UI = 'subpkg_assets/images/ui/';
const poses = {
  seated: { file: 'fail_hero_shiba.png', height: 248, feet: 46, width: 344 },
  jump: { file: 'victory_hero_shiba.png', height: 240, feet: 36, width: 344 },
  cup: { file: 'trophy_coins_3d.png', height: 256, feet: 54, width: 372 },
};

/**
 * Bright Toy Boutique Celebration & Fail Pedestal Stage:
 * Fluted Pearl-White Marble & Champagne-Gold Pedestal (`stage_pedestal_3d.png`)
 * carrying animated 3D Shiba / Trophy with cool marble contact shadows & warm golden aura.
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
    const above = this.pose === 'cup' ? 246 : 212;
    const below = this.pose === 'cup' ? 166 : 158;
    const scale = Math.min(1.16, Math.max(0, bottom - top) / (above + below));
    this.art.scale.set(scale);
    return Math.round((top + bottom + (above - below) * scale) / 2);
  }

  private async load(): Promise<void> {
    const layout = poses[this.pose];
    const [base, hero, shade, glow, accent] = await Promise.all([
      loadImageTexture(UI + 'stage_pedestal_3d.png'),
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
      light.scale.set(520 / Math.max(1, glow.width));
      light.tint = this.pose === 'seated' ? 0x7BC6FF : 0xFFE38A;
      light.y = -48;
      this.halo = this.art.addChild(light);
    }

    if (base) {
      const plinth = new PIXI.Sprite(base);
      plinth.anchor.set(0.5, 0.28);
      plinth.scale.set(layout.width / Math.max(1, base.width));
      plinth.y = 32;
      this.art.addChild(plinth);
    }

    if (base && hero && shade) {
      const contact = new PIXI.Sprite(shade);
      contact.anchor.set(0.5);
      contact.position.set(0, 34);
      contact.tint = 0x24588A;
      contact.alpha = 0.46;
      contact.width = this.pose === 'cup' ? 256 : 214;
      contact.height = 72;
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
      icon.scale.set(87 / Math.max(1, accent.width));
      this.crown.addChild(icon);
      this.art.addChild(this.crown);
    }
    this.animate(0);
  }

  animate(t: number): void {
    if (this.halo) this.halo.alpha = 0.42 + Math.sin(3 * t) * 0.06;
    if (this.pose === 'seated') {
      if (this.subject) this.subject.rotation = Math.sin(t * 2.7) * 0.021;
    } else if (this.pose === 'jump' && this.subject) {
      const lift = Math.abs(Math.sin(t * 2.55));
      this.subject.y = poses.jump.feet - 18 * lift;
      this.subject.rotation = Math.sin(t * 2.55) * 0.035;
      if (this.contact) {
        this.contact.alpha = 0.46 - lift * 0.22;
        this.contact.width = 196 - lift * 36;
      }
    } else if (this.pose === 'cup') {
      this.crown.y = -202 + Math.sin(t * 3.4) * 6;
      this.crown.rotation = -0.06 + Math.sin(t * 2.2) * 0.06;
    }
  }
}
