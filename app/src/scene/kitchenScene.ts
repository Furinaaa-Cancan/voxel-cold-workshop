import * as THREE from 'three';
import { loadNormalizedFruitModel } from '../catalog/atlas.js';
import { BASE_LIQUIDS, simulateMix } from '../simulation/engine.js';
import {
  buildBlenderMixConfig,
  getFacingTile,
  GRID_H,
  GRID_W,
  type HoldItem,
  type KitchenEvent,
  type KitchenGameState,
  type KitchenTile,
} from '../game/kitchenSim.js';
import type { AtlasIndex, BaseLiquidId } from '../types.js';

interface Particle {
  mesh: THREE.Mesh;
  vx: number;
  vy: number;
  vz: number;
  life: number;
  maxLife: number;
  gravity: number;
}

interface BlenderVisual {
  root: THREE.Group;
  jar: THREE.Group;
  liquid: THREE.Mesh;
  liquidMat: THREE.MeshStandardMaterial;
  lid: THREE.Mesh;
  ledMat: THREE.MeshStandardMaterial;
}

const BOX_GEO = new THREE.BoxGeometry(1, 1, 1);

function makeBox(
  w: number,
  h: number,
  d: number,
  color: string,
  opts: { x?: number; y?: number; z?: number; transparent?: boolean; opacity?: number; roughness?: number } = {},
): THREE.Mesh {
  const mat = new THREE.MeshStandardMaterial({
    color,
    roughness: opts.roughness ?? 0.86,
    metalness: 0.04,
    transparent: opts.transparent ?? false,
    opacity: opts.opacity ?? 1,
  });
  const mesh = new THREE.Mesh(BOX_GEO, mat);
  mesh.scale.set(w, h, d);
  mesh.position.set(opts.x ?? 0, opts.y ?? 0, opts.z ?? 0);
  mesh.castShadow = !(opts.transparent ?? false);
  mesh.receiveShadow = true;
  return mesh;
}

function gridToWorld(gx: number, gz: number): [number, number] {
  return [gx - GRID_W / 2, gz - GRID_H / 2];
}

export class KitchenScene {
  private host: HTMLElement;
  private atlas: AtlasIndex;
  private fruitMap: Map<string, { flesh: string[]; skin: string[] }>;

  private renderer: THREE.WebGLRenderer;
  private scene: THREE.Scene;
  private camera: THREE.PerspectiveCamera;
  private raycaster = new THREE.Raycaster();
  private floorPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), -0.5);

  private chefGroup: THREE.Group;
  private chefHat: THREE.Group;
  private chefLeftArm: THREE.Mesh;
  private chefRightArm: THREE.Mesh;
  private chefLeftLeg: THREE.Mesh;
  private chefRightLeg: THREE.Mesh;
  private chefHoldAnchor: THREE.Group;
  private lastChefHoldSig = '';

  private highlightRing: THREE.Mesh;
  private crateAnchors: THREE.Group[] = [];
  private crateLoadedIds: string[] = ['', '', '', ''];
  private tileItemAnchors = new Map<string, { group: THREE.Group; sig: string }>();
  private chopKnives = new Map<string, THREE.Group>();
  private blenderVisuals = new Map<string, BlenderVisual>();
  private passChevrons: THREE.Mesh[] = [];

  private particles: Particle[] = [];
  private particleGroup = new THREE.Group();

  private width = 1;
  private height = 1;
  private camOrbit = 0;

  constructor(host: HTMLElement, atlas: AtlasIndex) {
    this.host = host;
    this.atlas = atlas;
    this.fruitMap = new Map(atlas.fruits.map((f) => [f.id, { flesh: f.flesh, skin: f.skin }]));

    this.renderer = new THREE.WebGLRenderer({
      antialias: true,
      alpha: false,
      powerPreference: 'high-performance',
      preserveDrawingBuffer: true,
    });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.8));
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.NoToneMapping;
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.renderer.setClearColor('#f3ede0', 1);
    this.host.appendChild(this.renderer.domElement);

    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color('#f3ede0');

    this.camera = new THREE.PerspectiveCamera(27, 1, 0.5, 120);

    // Warm sunlit studio lighting
    this.scene.add(new THREE.AmbientLight('#fffaf0', 0.48));
    this.scene.add(new THREE.HemisphereLight('#fffdf6', '#c2b9a2', 0.55));
    const sun = new THREE.DirectionalLight('#fff8eb', 0.85);
    sun.position.set(-7, 16, 10);
    sun.castShadow = true;
    sun.shadow.mapSize.set(2048, 2048);
    sun.shadow.camera.left = -10;
    sun.shadow.camera.right = 10;
    sun.shadow.camera.top = 10;
    sun.shadow.camera.bottom = -10;
    sun.shadow.bias = -0.0005;
    this.scene.add(sun);

    this.scene.add(this.particleGroup);

    // Build chef character
    const chefBuilt = this.buildChef();
    this.chefGroup = chefBuilt.root;
    this.chefHat = chefBuilt.hat;
    this.chefLeftArm = chefBuilt.leftArm;
    this.chefRightArm = chefBuilt.rightArm;
    this.chefLeftLeg = chefBuilt.leftLeg;
    this.chefRightLeg = chefBuilt.rightLeg;
    this.chefHoldAnchor = chefBuilt.holdAnchor;
    this.scene.add(this.chefGroup);

    // Subtle facing tile highlight frame
    const ringMat = new THREE.MeshBasicMaterial({
      color: '#6e8450',
      transparent: true,
      opacity: 0.35,
    });
    this.highlightRing = new THREE.Mesh(BOX_GEO, ringMat);
    this.highlightRing.scale.set(1.02, 0.04, 1.02);
    this.highlightRing.visible = false;
    this.scene.add(this.highlightRing);

    this.resize();
  }

  buildRoom(state: KitchenGameState): void {
    // Ground apron outside the kitchen floor
    const ground = makeBox(24, 0.2, 20, '#ebe4d5', { y: -0.18 });
    ground.castShadow = false;
    this.scene.add(ground);

    for (const tile of state.tiles) {
      const [wx, wz] = gridToWorld(tile.x + 0.5, tile.z + 0.5);
      const isEven = (tile.x + tile.z) % 2 === 0;
      const floorTile = makeBox(0.99, 0.14, 0.99, isEven ? '#f6f1e4' : '#ece4d2', {
        x: wx,
        y: -0.07,
        z: wz,
      });
      floorTile.castShadow = false;
      this.scene.add(floorTile);

      if (tile.kind === 'floor') continue;

      const station = new THREE.Group();
      station.position.set(wx, 0, wz);
      this.scene.add(station);

      if (tile.kind === 'crate' && tile.crateSlot !== undefined) {
        this.buildCrate(station, tile.crateSlot);
      } else if (tile.kind === 'sink') {
        this.buildSink(station);
      } else if (tile.kind === 'chop') {
        this.buildChopStation(station, `${tile.x},${tile.z}`);
      } else if (tile.kind === 'dispenser' && tile.baseId) {
        this.buildDispenser(station, tile.baseId);
      } else if (tile.kind === 'blender') {
        this.buildBlender(station, `${tile.x},${tile.z}`);
      } else if (tile.kind === 'cups') {
        this.buildCupStack(station);
      } else if (tile.kind === 'pass') {
        this.buildPass(station);
      } else if (tile.kind === 'trash') {
        this.buildTrash(station);
      } else {
        this.buildBaseCabinet(station);
      }

      // Dynamic item anchor on top of counters/sink/chop
      if (tile.kind === 'counter' || tile.kind === 'sink' || tile.kind === 'chop') {
        const anchor = new THREE.Group();
        anchor.position.set(wx, tile.kind === 'sink' ? 0.72 : 0.92, wz);
        this.scene.add(anchor);
        this.tileItemAnchors.set(`${tile.x},${tile.z}`, { group: anchor, sig: '' });
      }
    }

    this.syncCrates(state.crateFruits);
  }

  private buildBaseCabinet(parent: THREE.Group, topColor = '#d4b284', bodyColor = '#7d8f82'): void {
    parent.add(makeBox(0.96, 0.78, 0.96, bodyColor, { y: 0.39 }));
    parent.add(makeBox(1.0, 0.12, 1.0, topColor, { y: 0.84 }));
    // Subtle front brass drawer handle
    parent.add(makeBox(0.32, 0.05, 0.05, '#d9c18a', { y: 0.56, z: 0.49 }));
  }

  private buildCrate(parent: THREE.Group, slot: number): void {
    // Wooden fruit crate
    parent.add(makeBox(0.94, 0.74, 0.94, '#b58d5e', { y: 0.37 }));
    parent.add(makeBox(0.82, 0.14, 0.82, '#8e6b43', { y: 0.78 }));
    // Rim slats
    parent.add(makeBox(0.96, 0.12, 0.08, '#c8a070', { y: 0.82, z: 0.44 }));
    parent.add(makeBox(0.96, 0.12, 0.08, '#c8a070', { y: 0.82, z: -0.44 }));
    parent.add(makeBox(0.08, 0.12, 0.96, '#c8a070', { y: 0.82, x: 0.44 }));
    parent.add(makeBox(0.08, 0.12, 0.96, '#c8a070', { y: 0.82, x: -0.44 }));

    const anchor = new THREE.Group();
    anchor.position.set(0, 0.84, 0);
    parent.add(anchor);
    this.crateAnchors[slot] = anchor;
  }

  private buildSink(parent: THREE.Group): void {
    this.buildBaseCabinet(parent, '#dfe3d8', '#6f857a');
    // Basin recess & shimmering water
    parent.add(makeBox(0.76, 0.14, 0.68, '#b9c9c4', { y: 0.85 }));
    parent.add(makeBox(0.68, 0.08, 0.60, '#8cc8d4', { y: 0.88, transparent: true, opacity: 0.78 }));
    // Brass faucet arch
    parent.add(makeBox(0.08, 0.36, 0.08, '#c9b37d', { y: 1.08, z: -0.34 }));
    parent.add(makeBox(0.08, 0.08, 0.24, '#c9b37d', { y: 1.24, z: -0.24 }));
    parent.add(makeBox(0.07, 0.1, 0.07, '#c9b37d', { y: 1.18, z: -0.14 }));
  }

  private buildChopStation(parent: THREE.Group, key: string): void {
    this.buildBaseCabinet(parent);
    // Warm thick cutting board
    parent.add(makeBox(0.76, 0.06, 0.64, '#e7cfb0', { y: 0.92 }));
    // Resting chef knife beside board
    const knife = new THREE.Group();
    knife.position.set(0.28, 0.98, 0);
    knife.add(makeBox(0.06, 0.03, 0.26, '#d9e0dc', { z: -0.06 }));
    knife.add(makeBox(0.07, 0.05, 0.16, '#6e4e35', { z: 0.15 }));
    parent.add(knife);
    this.chopKnives.set(key, knife);
  }

  private buildDispenser(parent: THREE.Group, baseId: BaseLiquidId): void {
    const base = BASE_LIQUIDS[baseId];
    this.buildBaseCabinet(parent, '#e2e5da', '#72867c');
    // Beverage dispenser base + glass tank filled with base color!
    parent.add(makeBox(0.56, 0.14, 0.56, '#586960', { y: 0.97 }));
    parent.add(makeBox(0.46, 0.48, 0.46, base.color, { y: 1.28 }));
    parent.add(makeBox(0.52, 0.54, 0.52, '#d5e4df', { y: 1.28, transparent: true, opacity: 0.32 }));
    parent.add(makeBox(0.56, 0.08, 0.56, '#4c5e54', { y: 1.58 }));
  }

  private buildBlender(parent: THREE.Group, key: string): void {
    this.buildBaseCabinet(parent, '#d8ddcf', '#6c8076');
    const root = new THREE.Group();
    root.position.set(0, 0.9, 0);
    parent.add(root);

    // Motor housing
    root.add(makeBox(0.56, 0.28, 0.56, '#e5e2d3', { y: 0.14 }));
    const ledMat = new THREE.MeshStandardMaterial({ color: '#a9bfa8', roughness: 0.4 });
    const led = new THREE.Mesh(BOX_GEO, ledMat);
    led.scale.set(0.12, 0.08, 0.05);
    led.position.set(0, 0.14, 0.28);
    root.add(led);

    // Jar group (vibrates when running)
    const jar = new THREE.Group();
    jar.position.set(0, 0.28, 0);
    root.add(jar);

    // Clear glass jar
    jar.add(makeBox(0.48, 0.58, 0.48, '#d2e4de', { y: 0.3, transparent: true, opacity: 0.34 }));
    // Handle
    jar.add(makeBox(0.08, 0.34, 0.12, '#a7b8ae', { x: 0.28, y: 0.32 }));

    // Dynamic interior liquid mesh
    const liquidMat = new THREE.MeshStandardMaterial({ color: '#e8d7a8', roughness: 0.7 });
    const liquid = new THREE.Mesh(BOX_GEO, liquidMat);
    liquid.scale.set(0.38, 0.01, 0.38);
    liquid.position.set(0, 0.06, 0);
    liquid.visible = false;
    jar.add(liquid);

    const lid = makeBox(0.52, 0.09, 0.52, '#4c6356', { y: 0.63 });
    jar.add(lid);

    this.blenderVisuals.set(key, { root, jar, liquid, liquidMat, lid, ledMat });
  }

  private buildCupStack(parent: THREE.Group): void {
    this.buildBaseCabinet(parent, '#e1d7c4', '#7a8e82');
    for (let i = 0; i < 3; i++) {
      parent.add(makeBox(0.32, 0.34, 0.32, '#d8eae4', { x: -0.18 + i * 0.18, y: 1.07, transparent: true, opacity: 0.58 }));
      parent.add(makeBox(0.34, 0.04, 0.34, '#f0f4ee', { x: -0.18 + i * 0.18, y: 1.24 }));
    }
  }

  private buildPass(parent: THREE.Group): void {
    this.buildBaseCabinet(parent, '#dfbd79', '#5a6e61');
    // Subtle glowing golden chevron tiles on pass
    for (let i = 0; i < 2; i++) {
      const chev = makeBox(0.44, 0.03, 0.14, '#fff4d4', { y: 0.92, z: -0.16 + i * 0.32 });
      parent.add(chev);
      this.passChevrons.push(chev);
    }
  }

  private buildTrash(parent: THREE.Group): void {
    parent.add(makeBox(0.74, 0.72, 0.74, '#4b5752', { y: 0.36 }));
    parent.add(makeBox(0.82, 0.1, 0.82, '#3a4540', { y: 0.76 }));
    parent.add(makeBox(0.24, 0.06, 0.08, '#b5b8aa', { y: 0.84 }));
  }

  private buildChef(): {
    root: THREE.Group;
    hat: THREE.Group;
    leftArm: THREE.Mesh;
    rightArm: THREE.Mesh;
    leftLeg: THREE.Mesh;
    rightLeg: THREE.Mesh;
    holdAnchor: THREE.Group;
  } {
    const root = new THREE.Group();

    const leftLeg = makeBox(0.16, 0.28, 0.16, '#43584b', { x: -0.13, y: 0.14 });
    const rightLeg = makeBox(0.16, 0.28, 0.16, '#43584b', { x: 0.13, y: 0.14 });
    root.add(leftLeg, rightLeg);

    // Apron torso
    root.add(makeBox(0.52, 0.56, 0.38, '#fbf7ee', { y: 0.55 }));
    // Sage neckerchief
    root.add(makeBox(0.54, 0.11, 0.40, '#6e8450', { y: 0.82 }));
    // Head
    root.add(makeBox(0.46, 0.42, 0.44, '#f5d4b4', { y: 1.08 }));
    // Cute eyes on +Z front face
    root.add(makeBox(0.06, 0.08, 0.04, '#29372f', { x: -0.11, y: 1.1, z: 0.22 }));
    root.add(makeBox(0.06, 0.08, 0.04, '#29372f', { x: 0.11, y: 1.1, z: 0.22 }));
    // Rosy cheeks
    root.add(makeBox(0.07, 0.04, 0.03, '#e69d94', { x: -0.17, y: 1.03, z: 0.22 }));
    root.add(makeBox(0.07, 0.04, 0.03, '#e69d94', { x: 0.17, y: 1.03, z: 0.22 }));

    // Pleated voxel chef toque hat!
    const hat = new THREE.Group();
    hat.position.set(0, 1.3, 0);
    hat.add(makeBox(0.50, 0.12, 0.48, '#ffffff', { y: 0.06 }));
    hat.add(makeBox(0.58, 0.32, 0.54, '#fffdf7', { y: 0.28 }));
    root.add(hat);

    const leftArm = makeBox(0.14, 0.38, 0.16, '#fbf7ee', { x: -0.33, y: 0.58 });
    const rightArm = makeBox(0.14, 0.38, 0.16, '#fbf7ee', { x: 0.33, y: 0.58 });
    root.add(leftArm, rightArm);

    const holdAnchor = new THREE.Group();
    holdAnchor.position.set(0, 0.72, 0.48);
    root.add(holdAnchor);

    return { root, hat, leftArm, rightArm, leftLeg, rightLeg, holdAnchor };
  }

  syncCrates(crateFruits: [string, string, string, string]): void {
    crateFruits.forEach((fruitId, slot) => {
      if (this.crateLoadedIds[slot] === fruitId) return;
      this.crateLoadedIds[slot] = fruitId;
      const anchor = this.crateAnchors[slot];
      if (!anchor) return;
      this.clearGroup(anchor);
      void this.attachFruitGlb(anchor, fruitId, 0.62);
    });
  }

  private async attachFruitGlb(parent: THREE.Group, fruitId: string, scale: number): Promise<void> {
    const model = await loadNormalizedFruitModel(fruitId);
    if (!model) {
      const f = this.fruitMap.get(fruitId);
      parent.add(makeBox(scale * 0.7, scale * 0.7, scale * 0.7, f?.skin[0] ?? '#d97a7e', { y: scale * 0.35 }));
      return;
    }
    model.scale.setScalar(scale);
    parent.add(model);
  }

  private clearGroup(g: THREE.Group): void {
    while (g.children.length > 0) g.remove(g.children[0]);
  }

  private itemSignature(item: HoldItem | null): string {
    if (!item) return '';
    if (item.kind === 'whole_fruit') return `wf:${item.fruitId}:${item.rinsed}:${Math.floor(item.chopProgress / 34)}`;
    if (item.kind === 'chopped_fruit') return `cf:${item.fruitId}:${item.rinsed}`;
    if (item.kind === 'base_pitcher') return `bp:${item.baseId}`;
    if (item.kind === 'cup_empty') return 'ce';
    return `cup:${item.sim.colors[1]}:${item.overblended}`;
  }

  private populateItemMesh(parent: THREE.Group, item: HoldItem | null): void {
    this.clearGroup(parent);
    if (!item) return;

    if (item.kind === 'whole_fruit') {
      void this.attachFruitGlb(parent, item.fruitId, 0.56);
      if (item.rinsed) {
        // Tiny glistening water sparkle cube!
        parent.add(makeBox(0.11, 0.11, 0.11, '#8fd4e6', { x: 0.2, y: 0.48, z: 0.18 }));
      }
      return;
    }

    if (item.kind === 'chopped_fruit') {
      const f = this.fruitMap.get(item.fruitId);
      const pal = f?.flesh ?? ['#e8a87c', '#f2c09e', '#d6906a'];
      // Small wooden prep bowl + vibrant chopped fruit voxel cubes
      parent.add(makeBox(0.46, 0.08, 0.46, '#e5d5bc', { y: 0.04 }));
      const coords: Array<[number, number, number]> = [
        [-0.1, 0.14, -0.08],
        [0.1, 0.14, -0.06],
        [-0.08, 0.14, 0.1],
        [0.11, 0.14, 0.1],
        [0, 0.25, 0.01],
      ];
      coords.forEach(([x, y, z], i) => {
        parent.add(makeBox(0.14, 0.14, 0.14, pal[i % pal.length], { x, y, z }));
      });
      return;
    }

    if (item.kind === 'base_pitcher') {
      const base = BASE_LIQUIDS[item.baseId];
      parent.add(makeBox(0.32, 0.44, 0.26, '#fbf8f1', { y: 0.22 }));
      parent.add(makeBox(0.34, 0.14, 0.28, base.color, { y: 0.24 }));
      parent.add(makeBox(0.14, 0.1, 0.14, '#7d9286', { y: 0.48 }));
      return;
    }

    if (item.kind === 'cup_empty') {
      parent.add(makeBox(0.32, 0.46, 0.32, '#d8eae4', { y: 0.23, transparent: true, opacity: 0.56 }));
      parent.add(makeBox(0.34, 0.04, 0.34, '#f5f8f2', { y: 0.46 }));
      return;
    }

    if (item.kind === 'cup_filled') {
      const cols = item.sim.colors;
      // Layered voxel milkshake cup + striped straw + garnish!
      parent.add(makeBox(0.34, 0.48, 0.34, '#d8eae4', { y: 0.24, transparent: true, opacity: 0.36 }));
      for (let i = 0; i < 4; i++) {
        parent.add(makeBox(0.28, 0.095, 0.28, cols[i % cols.length], { y: 0.09 + i * 0.095 }));
      }
      // Froth cap
      parent.add(makeBox(0.30, 0.07, 0.30, item.overblended ? '#f7f2e3' : cols[3], { y: 0.48 }));
      // Striped straw
      parent.add(makeBox(0.05, 0.26, 0.05, '#c6735d', { x: 0.08, y: 0.58, z: -0.06 }));
      // Garnish voxel
      parent.add(makeBox(0.11, 0.11, 0.11, item.sim.garnishColor, { x: -0.09, y: 0.54, z: 0.07 }));
    }
  }

  private spawnParticles(wx: number, wy: number, wz: number, color: string, count: number, burstSpeed = 2.4): void {
    for (let i = 0; i < count; i++) {
      const angle = Math.random() * Math.PI * 2;
      const spd = burstSpeed * (0.4 + Math.random() * 0.8);
      const mesh = makeBox(0.09, 0.09, 0.09, color, { x: wx, y: wy, z: wz });
      this.particleGroup.add(mesh);
      this.particles.push({
        mesh,
        vx: Math.cos(angle) * spd,
        vy: 1.6 + Math.random() * 2.1,
        vz: Math.sin(angle) * spd,
        life: 0,
        maxLife: 0.45 + Math.random() * 0.3,
        gravity: 8.5,
      });
    }
  }

  consumeEvents(events: KitchenEvent[]): void {
    for (const ev of events) {
      const [wx, wz] = gridToWorld(ev.x, ev.z);
      if (ev.type === 'chop' || ev.type === 'chop_done') {
        this.spawnParticles(wx, 1.08, wz, ev.color ?? '#e8a87c', ev.type === 'chop_done' ? 12 : 6, 2.3);
      } else if (ev.type === 'rinse_done') {
        this.spawnParticles(wx, 1.05, wz, '#8fd4e6', 10, 2.0);
      } else if (ev.type === 'dash') {
        this.spawnParticles(wx, 0.15, wz, '#ebe3d0', 6, 1.2);
      } else if (ev.type === 'serve_ok') {
        this.spawnParticles(wx, 1.2, wz, ev.color ?? '#e7b353', 16, 3.2);
        this.spawnParticles(wx, 1.2, wz, '#81a969', 10, 2.8);
      } else if (ev.type === 'blend_warn') {
        this.spawnParticles(wx, 1.85, wz, '#e07a5f', 10, 1.8);
      } else if (ev.type === 'pour_cup') {
        this.spawnParticles(wx, 1.3, wz, ev.color ?? '#f5efd6', 8, 1.8);
      }
    }
  }

  render(state: KitchenGameState, dt: number, nowSec: number): void {
    this.syncCrates(state.crateFruits);

    // 1. Update Chef transform & lively walk bounce
    const [cx, cz] = gridToWorld(state.chef.x, state.chef.z);
    const moving = Math.hypot(state.chef.vx, state.chef.vz) > 0.2;
    const bob = moving ? Math.abs(Math.sin(state.chef.walkCycle)) * 0.08 : Math.sin(nowSec * 2.5) * 0.015;
    this.chefGroup.position.set(cx, bob, cz);
    this.chefGroup.rotation.y = state.chef.facing;
    this.chefHat.rotation.x = moving ? Math.sin(state.chef.walkCycle) * 0.14 : 0;

    const swing = moving ? Math.sin(state.chef.walkCycle) * 0.45 : 0;
    this.chefLeftLeg.rotation.x = swing;
    this.chefRightLeg.rotation.x = -swing;
    const holdLift = state.chef.holding ? -1.1 : 0;
    this.chefLeftArm.rotation.x = state.chef.holding ? holdLift : -swing * 0.7;
    this.chefRightArm.rotation.x = state.chef.holding ? holdLift : swing * 0.7;

    const holdSig = this.itemSignature(state.chef.holding);
    if (holdSig !== this.lastChefHoldSig) {
      this.lastChefHoldSig = holdSig;
      this.populateItemMesh(this.chefHoldAnchor, state.chef.holding);
    }

    // 2. Facing counter highlight ring
    const facingTile = getFacingTile(state);
    if (facingTile) {
      const [fx, fz] = gridToWorld(facingTile.x + 0.5, facingTile.z + 0.5);
      this.highlightRing.position.set(fx, 0.915, fz);
      this.highlightRing.visible = true;
    } else {
      this.highlightRing.visible = false;
    }

    // 3. Crate gentle bob
    this.crateAnchors.forEach((a, idx) => {
      if (a) a.rotation.y = nowSec * 0.55 + idx * 0.9;
    });

    // 4. Sync items placed on counters/sink/chop boards + chop knife motion
    for (const tile of state.tiles) {
      const key = `${tile.x},${tile.z}`;
      const holder = this.tileItemAnchors.get(key);
      if (holder) {
        const sig = this.itemSignature(tile.item);
        if (sig !== holder.sig) {
          holder.sig = sig;
          this.populateItemMesh(holder.group, tile.item);
        }
        // Sink rinse wiggle
        if (tile.kind === 'sink' && tile.item?.kind === 'whole_fruit' && !tile.item.rinsed) {
          holder.group.rotation.y = nowSec * 4.5;
        } else {
          holder.group.rotation.y = 0;
        }
      }

      const knife = this.chopKnives.get(key);
      if (knife) {
        const isChopping = state.chef.choppingTileKey === key;
        knife.position.y = isChopping ? 1.05 + Math.abs(Math.sin(nowSec * 22)) * 0.22 : 0.98;
        knife.position.x = isChopping ? 0.04 : 0.28;
      }

      // 5. Update autonomous Blenders
      if (tile.kind === 'blender' && tile.blender) {
        const vis = this.blenderVisuals.get(key);
        const b = tile.blender;
        if (vis) {
          const hasContents = b.fruits.length > 0 || b.base !== null;
          vis.liquid.visible = hasContents;
          if (hasContents) {
            const fillH = Math.min(0.46, 0.14 + b.fruits.length * 0.09 + (b.base ? 0.1 : 0));
            vis.liquid.scale.set(0.38, fillH, 0.38);
            vis.liquid.position.y = 0.04 + fillH / 2;
            if (b.fruits.length > 0) {
              const mix = simulateMix(this.atlas, buildBlenderMixConfig(b));
              vis.liquidMat.color.set(b.blendProgress > 15 ? mix.colors[1] : mix.chunkPalettes[0][0]);
            } else if (b.base) {
              vis.liquidMat.color.set(BASE_LIQUIDS[b.base].color);
            }
          }
          // Lid pops slightly when open vs sealed when running
          vis.lid.position.y = b.running ? 0.61 : 0.68;
          if (b.running) {
            const amp = b.blendProgress > 90 ? 0.045 : 0.022;
            vis.jar.position.x = Math.sin(nowSec * 52) * amp;
            vis.jar.position.z = Math.cos(nowSec * 47) * amp;
            vis.liquid.rotation.y = nowSec * 14;
            if (b.blendProgress > 90 && Math.random() < 0.22) {
              const [bx, bz] = gridToWorld(tile.x + 0.5, tile.z + 0.5);
              this.spawnParticles(bx, 1.65, bz, b.overblended ? '#c95c48' : '#f2ede0', 1, 0.9);
            }
          } else {
            vis.jar.position.x = 0;
            vis.jar.position.z = 0;
          }
          // Status LED
          if (b.overblended) vis.ledMat.color.set('#d9534f');
          else if (b.running) vis.ledMat.color.set(b.blendProgress > 88 ? '#e6a23c' : '#67c23a');
          else if (b.blendProgress >= 15) vis.ledMat.color.set('#5fa8d3');
          else vis.ledMat.color.set('#a9bfa8');
        }
      }
    }

    // 6. Animate serving pass chevrons
    this.passChevrons.forEach((m, i) => {
      m.position.y = 0.92 + Math.sin(nowSec * 3.5 + i) * 0.012;
    });

    // 7. Update particles
    for (let i = this.particles.length - 1; i >= 0; i--) {
      const p = this.particles[i];
      p.life += dt;
      if (p.life >= p.maxLife) {
        this.particleGroup.remove(p.mesh);
        this.particles.splice(i, 1);
        continue;
      }
      p.vy -= p.gravity * dt;
      p.mesh.position.x += p.vx * dt;
      p.mesh.position.y = Math.max(0.05, p.mesh.position.y + p.vy * dt);
      p.mesh.position.z += p.vz * dt;
      const s = 0.09 * (1 - p.life / p.maxLife);
      p.mesh.scale.setScalar(Math.max(0.005, s));
    }

    // 8. Cozy isometric follow-cam (gently tracks chef so kitchen stays centered & legible)
    const targetX = cx * 0.22;
    const targetZ = cz * 0.18 + 0.25;
    const dist = this.width / Math.max(1, this.height) < 1.1 ? 22.5 : 19.2;
    const az = this.camOrbit;
    this.camera.position.set(
      targetX + Math.sin(az) * dist * 0.72,
      14.8,
      targetZ + Math.cos(az) * dist * 0.72,
    );
    this.camera.lookAt(targetX, 0.35, targetZ);
    this.renderer.render(this.scene, this.camera);
  }

  pickTileAt(clientX: number, clientY: number): { x: number; z: number } | null {
    const rect = this.renderer.domElement.getBoundingClientRect();
    const ndc = new THREE.Vector2(
      ((clientX - rect.left) / rect.width) * 2 - 1,
      -((clientY - rect.top) / rect.height) * 2 + 1,
    );
    this.raycaster.setFromCamera(ndc, this.camera);
    const hit = new THREE.Vector3();
    if (!this.raycaster.ray.intersectPlane(this.floorPlane, hit)) return null;
    const gx = Math.floor(hit.x + GRID_W / 2);
    const gz = Math.floor(hit.z + GRID_H / 2);
    if (gx < 0 || gz < 0 || gx >= GRID_W || gz >= GRID_H) return null;
    return { x: gx, z: gz };
  }

  projectTileTop(tx: number, tz: number, y = 1.85): { x: number; y: number } {
    const [wx, wz] = gridToWorld(tx + 0.5, tz + 0.5);
    const v = new THREE.Vector3(wx, y, wz);
    v.project(this.camera);
    return {
      x: ((v.x + 1) * 0.5) * this.width,
      y: ((1 - v.y) * 0.5) * this.height,
    };
  }

  setOrbit(delta: number): void {
    this.camOrbit = Math.max(-0.55, Math.min(0.55, delta));
  }

  setQuality(low: boolean): void {
    this.renderer.setPixelRatio(low ? 1 : Math.min(window.devicePixelRatio || 1, 1.8));
    this.renderer.shadowMap.enabled = !low;
    this.resize();
  }

  resize(): void {
    const rect = this.host.getBoundingClientRect();
    this.width = Math.max(1, Math.floor(rect.width));
    this.height = Math.max(1, Math.floor(rect.height));
    this.camera.aspect = this.width / this.height;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(this.width, this.height, false);
  }

  capturePng(): string {
    return this.renderer.domElement.toDataURL('image/png');
  }
}
