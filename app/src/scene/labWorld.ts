import * as THREE from 'three';
import { WorkbenchWorld } from '../engine/workbench.js';
import { add, choose, cube, phase, vMix, type Cube, type V3 } from '../engine/world.js';
import { washWet } from '../engine/wash.js';
import { loadNormalizedFruitModel } from '../catalog/atlas.js';
import type { ShelfCup, SimulationResult } from '../types.js';

const SHELF_SLOTS: V3[] = [
  [3.28, 0.3, -3.3],
  [4.05, 0.3, -3.3],
  [3.28, 0.3, -2.56],
  [4.05, 0.3, -2.56],
];

function buildCustomShelfCup(cup: ShelfCup, slot: number): Cube[] {
  const [x, y, z] = SHELF_SLOTS[Math.max(0, Math.min(SHELF_SLOTS.length - 1, slot))];
  const out: Cube[] = [];
  out.push(cube([x, y + 0.05, z], [0.5, 0.1, 0.5], '#aab8ad', { role: 'shelf-product' }));
  for (let k = 0; k < 5; k++) {
    out.push(
      cube(
        [x, y + 0.1825 + k * 0.16, z],
        [0.43, 0.155, 0.43],
        choose(cup.colors, k + 2),
        { role: 'shelf-product' },
      ),
    );
  }
  out.push(cube([x, y + 0.96, z], [0.43, 0.1, 0.43], cup.colors[3] ?? '#f5f0e2', { role: 'shelf-product' }));
  for (let k = 0; k < 4; k++) {
    out.push(
      cube(
        [x + 0.12 + k * 0.018, y + 0.98 + k * 0.15, z - 0.08],
        [0.065, 0.155, 0.065],
        k % 2 ? '#f3e5c8' : '#ad654d',
        { role: 'shelf-product' },
      ),
    );
  }
  for (const side of [-1, 1]) {
    out.push(cube([x + side * 0.24, y + 0.57, z], [0.025, 0.94, 0.505], '#bdcec5', { glass: true, role: 'shelf-product' }));
    out.push(cube([x, y + 0.57, z + side * 0.24], [0.455, 0.94, 0.025], '#bdcec5', { glass: true, role: 'shelf-product' }));
    out.push(cube([x + side * 0.24, y + 1.05, z], [0.025, 0.03, 0.505], '#d8e2d5', { role: 'shelf-product' }));
    out.push(cube([x, y + 1.05, z + side * 0.24], [0.455, 0.03, 0.025], '#d8e2d5', { role: 'shelf-product' }));
  }
  return out;
}

/**
 * Extended 3D voxel workbench that dynamically loads real GLB fruit models from
 * fruit-atlas/models/ and simulates multi-fruit color blending, liquid bases,
 * ice cubes, and custom serving shelf cups.
 */
export class MilkshakeLabWorld extends WorkbenchWorld {
  private sim: SimulationResult | null = null;
  private customShelf: ShelfCup[] = [];
  private fruitGroup: THREE.Group;
  private loadedGlbCount = 0;
  private glbLoadToken = 0;
  private onGlbLoadingChange?: (loading: boolean) => void;
  private wetColorScratch = new THREE.Color('#23302f');
  private chopPulse = 0;
  private liveBlendOverride: number | null = null;

  constructor(host: HTMLElement, onGlbLoadingChange?: (loading: boolean) => void) {
    super(host);
    this.onGlbLoadingChange = onGlbLoadingChange;
    this.fruitGroup = new THREE.Group();
    this.fruitGroup.name = 'atlas-glb-fruits';
    this.scene.add(this.fruitGroup);
  }

  triggerChopPulse(): void {
    this.chopPulse = 1;
  }

  setLiveBlendProgress(progress: number | null): void {
    this.liveBlendOverride = progress;
  }

  setSimulation(sim: SimulationResult, shareUrl: string): void {
    this.sim = sim;
    // Drive the base workbench through the strawberry/mango cutting pipeline depending on prep style
    const baseRecipeId = sim.prepStyle === 'stone' ? 'mango' : 'strawberry';
    this.setRecipe(baseRecipeId);
    // Override recipe palette so every voxel cue aligns with our simulated milkshake
    this.recipe = {
      ...this.recipe,
      id: `sim:${sim.resolvedFruits.map((f) => f.entry.id).join('+')}`,
      name: sim.titleZh,
      english: sim.subtitleEn,
      accent: sim.accent,
      pale: sim.pale,
      colors: sim.colors,
      description: sim.tastingNoteZh,
    };
    try {
      this.setUrl(shareUrl);
    } catch {
      this.setUrl('https://furinaaa-cancan.github.io/voxel-cold-workshop/');
    }
    void this.loadActiveFruitModels(sim);
  }

  setCustomShelf(cups: ShelfCup[]): void {
    this.customShelf = cups.slice(-4);
    this.setUrl(this.url);
  }

  private async loadActiveFruitModels(sim: SimulationResult): Promise<void> {
    const token = ++this.glbLoadToken;
    this.onGlbLoadingChange?.(true);
    const ids = sim.resolvedFruits.map((f) => f.entry.id);
    const models = await Promise.all(ids.map((id) => loadNormalizedFruitModel(id)));
    if (token !== this.glbLoadToken) return;

    this.clearFruitGroup();
    const valid = models.filter((m): m is THREE.Group => m !== null);
    this.loadedGlbCount = valid.length;

    const layouts: Array<Array<{ x: number; z: number; scale: number; rotY: number }>> = [
      [{ x: 0, z: 0, scale: 2.38, rotY: 0.28 }],
      [
        { x: -0.82, z: 0.14, scale: 1.85, rotY: 0.45 },
        { x: 0.82, z: -0.14, scale: 1.78, rotY: -0.52 },
      ],
      [
        { x: 0, z: -0.66, scale: 1.62, rotY: 0.18 },
        { x: -0.92, z: 0.48, scale: 1.54, rotY: 0.72 },
        { x: 0.92, z: 0.48, scale: 1.54, rotY: -0.68 },
      ],
    ];

    const plan = layouts[Math.min(valid.length, 3) - 1] ?? layouts[0];
    valid.forEach((group, idx) => {
      const slot = plan[idx] ?? plan[0];
      group.position.set(slot.x, 0.05, slot.z);
      group.scale.setScalar(slot.scale);
      group.rotation.y = slot.rotY;
      group.userData.homeScale = slot.scale;
      group.userData.homeX = slot.x;
      group.userData.homeZ = slot.z;
      this.fruitGroup.add(group);
    });

    this.onGlbLoadingChange?.(false);
  }

  private clearFruitGroup(): void {
    while (this.fruitGroup.children.length > 0) {
      const child = this.fruitGroup.children.pop()!;
      this.fruitGroup.remove(child);
    }
    this.loadedGlbCount = 0;
  }

  protected override addServingShelf(out: Cube[]): void {
    add(out, this.servingRack, {}, 'serving-rack');
    if (this.customShelf) {
      this.customShelf.forEach((cup, i) => add(out, buildCustomShelfCup(cup, i)));
    }
  }

  private pickFruitChunkColor(seed: number): string {
    if (!this.sim) return '#d4d88c';
    const palettes = this.sim.chunkPalettes;
    const fruitIdx = Math.abs(seed) % palettes.length;
    const pal = palettes[fruitIdx] ?? this.sim.colors;
    return choose(pal, seed * 7 + fruitIdx * 13);
  }

  protected override prepareProduce(out: Cube[], t: number): void {
    if (!this.sim) {
      super.prepareProduce(out, t);
      return;
    }

    // While the real GLB model(s) are displayed whole/washing (t < 6.1), keep procedural produce hidden
    // so there is zero z-fighting or double-fruit silhouette.
    if (this.loadedGlbCount > 0 && t < 5.95) {
      return;
    }

    const revealChunks = this.loadedGlbCount > 0 ? phase(t, 5.95, 6.75) : 1;
    const cut = phase(t, 6.4, 8.9);
    const dice = phase(t, 10.6, 12.3);
    const targets = super.sceneAt(12.3, 0).filter((c) => c.role?.startsWith('chunk'));
    const bodies = this.produce.body;
    const count = Math.max(bodies.length, targets.length);

    for (let i = 0; i < count; i++) {
      const src = bodies[i % bodies.length];
      const side = src.p[0] < 0 ? -1 : 1;
      const start: V3 = [src.p[0] + side * 0.84 * cut, src.p[1], src.p[2]];
      if (dice === 0 && i >= bodies.length) continue;

      const dst = targets[i % targets.length];
      const extra = i >= targets.length;
      const fruitChunkColor = this.pickFruitChunkColor(i);
      const skinPalette = this.sim.resolvedFruits[i % this.sim.resolvedFruits.length].entry.skin;
      const skinColor = choose(skinPalette, i * 5);
      const rawColor = src.part === 'produce-skin' ? skinColor : fruitChunkColor;

      const targetScale: V3 = extra ? [0.001, 0.001, 0.001] : [...dst.s];
      const initScale: V3 =
        i < bodies.length
          ? (src.s.map((v) => v * revealChunks) as V3)
          : (src.s.map((v) => v * 0.001) as V3);
      const pos = vMix(start, dst.p, dice);
      pos[1] += 0.24 * Math.sin(Math.PI * dice);

      const finalColor = this.blendColor(rawColor, fruitChunkColor, dice);
      out.push(
        cube(pos, vMix(initScale, targetScale, dice), finalColor, {
          role: 'produce',
          part: src.part,
        }),
      );
    }
  }

  protected override sceneAt(t: number, idle: number): Cube[] {
    let out = super.sceneAt(t, idle);
    if (!this.sim) return out;

    const sim = this.sim;
    const blendProgress = this.liveBlendOverride !== null ? this.liveBlendOverride : phase(t, 20.8, 24.0);
    const smoothness = (sim.config.blend - 20) / 80; // 0 = chunky, 1 = frothy

    out = out.map((c, idx) => {
      const role = c.role ?? '';
      // Multi-fruit chunks keep their own fruit flesh colors until blended
      if (role.startsWith('chunk')) {
        return { ...c, color: this.pickFruitChunkColor(idx) };
      }
      // Liquid base carton stream reflects Whole Milk / Oat / Yogurt / Coconut / Sparkling Ice
      if (role === 'milk-stream' || role === 'milk') {
        return { ...c, color: sim.liquidBaseColor };
      }
      // Blender fluid merges from multi-fruit speckles -> smooth simulated milkshake shade
      if (role === 'blender-fluid') {
        const seed = Math.floor(c.p[0] * 31 + c.p[1] * 11 + c.p[2] * 7);
        const mixed = choose(sim.colors, seed);
        const rawChunk = this.pickFruitChunkColor(idx);
        const mergeAmount = Math.min(1, blendProgress * (0.65 + smoothness * 0.45));
        return { ...c, color: this.blendColor(rawChunk, mixed, mergeAmount) };
      }
      // Poured stream & served glass fluid
      if (role === 'drink-fluid' || role === 'shake-stream') {
        const seed = Math.floor(c.p[0] * 31 + c.p[1] * 11 + c.p[2] * 7);
        // Chunky texture preserves occasional fruit-bit accent cubes inside the glass!
        if (role === 'drink-fluid' && smoothness < 0.35 && idx % 6 === 0) {
          return { ...c, color: this.pickFruitChunkColor(idx) };
        }
        return { ...c, color: choose(sim.colors, seed) };
      }
      if (role === 'garnish') {
        return { ...c, color: sim.garnishColor };
      }
      return c;
    });

    // Translucent voxel ice cubes tumbling into the blender jar when ice > 15%
    if (sim.config.ice >= 15 && t >= 15.2 && t < 22.8) {
      const iceCount = Math.min(10, Math.max(3, Math.round(sim.config.ice / 11)));
      const melt = phase(t, 21.0, 22.6);
      for (let i = 0; i < iceCount; i++) {
        const dropStart = 15.4 + i * 0.22;
        if (t < dropStart) continue;
        const fall = phase(t, dropStart, dropStart + 0.52);
        const angle = (i / iceCount) * Math.PI * 2 + Math.max(0, t - 20.5) * 3.8;
        const rad = 0.22 + (i % 3) * 0.1;
        const y = 4.6 * (1 - fall) + (1.45 + (i % 3) * 0.22) * fall;
        const s = 0.21 * (1 - melt * 0.85);
        if (s > 0.02) {
          out.push(
            cube(
              [Math.cos(angle) * rad, y, Math.sin(angle) * rad],
              [s, s, s],
              '#dff3f8',
              { glass: true, role: 'ice-cube', r: [i * 0.6, angle, i * 0.4] },
            ),
          );
        }
      }
    }

    return out;
  }

  private updateGlbFruits(t: number, idle: number): void {
    if (!this.fruitGroup) return;
    const showGlb = this.loadedGlbCount > 0 && t < 6.85;
    this.fruitGroup.visible = showGlb;
    if (!showGlb) return;

    const wet = washWet(t);
    const shrink = phase(t, 5.95, 6.75);
    const split = phase(t, 6.0, 6.75);

    this.fruitGroup.children.forEach((child, idx) => {
      const homeScale = (child.userData.homeScale as number) || 2.1;
      const homeX = (child.userData.homeX as number) || 0;
      const homeZ = (child.userData.homeZ as number) || 0;
      const scale = Math.max(0.001, homeScale * (1 - shrink));
      const bob = Math.sin(idle * 1.4 + idx * 1.8) * 0.025 * (1 - shrink);
      const squash = this.chopPulse > 0.01 ? 1 - this.chopPulse * 0.16 : 1;
      const spreadX = this.fruitGroup.children.length > 1 ? Math.sign(homeX || (idx % 2 ? 1 : -1)) * 0.35 * split : 0;

      child.position.set(homeX + spreadX, 0.05 + bob + this.chopPulse * 0.12, homeZ);
      child.scale.set(scale * (2 - squash), scale * squash, scale * (2 - squash));

      // Subtle wet darkening while the water pitcher rinses the fruit skin
      child.traverse((obj) => {
        if ((obj as THREE.Mesh).isMesh) {
          const mesh = obj as THREE.Mesh;
          const bases = mesh.userData.baseColors as THREE.Color[] | undefined;
          if (!bases) return;
          const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
          mats.forEach((m, mi) => {
            const std = m as THREE.MeshStandardMaterial;
            if (std.color && bases[mi]) {
              std.color.copy(bases[mi]).lerp(this.wetColorScratch, wet * 0.22);
              std.roughness = 0.86 - wet * 0.32;
            }
          });
        }
      });
    });
  }

  override render(t: number, idle: number, orbit = 0): void {
    if (this.chopPulse > 0.005) this.chopPulse *= 0.84;
    else this.chopPulse = 0;
    this.updateGlbFruits(t, idle);
    super.render(t, idle, orbit);
  }

  capturePng(t: number, idle: number, orbit: number): string {
    this.render(t, idle, orbit);
    return this.renderer.domElement.toDataURL('image/png');
  }

  exportQrPng(label: string): string {
    const m = this.matrix;
    const n = m.length || 21;
    const cell = 14;
    const pad = 4;
    const w = (n + pad * 2) * cell;
    const h = w + 52;
    const canvas = document.createElement('canvas');
    canvas.width = w;
    canvas.height = h;
    const ctx = canvas.getContext('2d')!;
    ctx.fillStyle = '#f7f1df';
    ctx.fillRect(0, 0, w, h);
    ctx.fillStyle = '#294532';
    for (let r = 0; r < n; r++) {
      for (let c = 0; c < n; c++) {
        if (m[r]?.[c]) {
          ctx.fillRect((c + pad) * cell, (r + pad) * cell, cell, cell);
        }
      }
    }
    ctx.fillStyle = '#24332b';
    ctx.font = '600 15px -apple-system, BlinkMacSystemFont, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText(label.slice(0, 42), w / 2, w + 26);
    return canvas.toDataURL('image/png');
  }
}
