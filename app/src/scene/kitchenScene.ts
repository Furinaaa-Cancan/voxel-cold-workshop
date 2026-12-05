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
} from '../game/kitchenSim.js';
import type { AtlasIndex, BaseLiquidId } from '../types.js';

export type LightingMood = 'day' | 'golden';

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
  blades: THREE.Group;
  chunks: THREE.Group;
  chunkMats: THREE.MeshStandardMaterial[];
  liquid: THREE.Mesh;
  liquidMat: THREE.MeshStandardMaterial;
  foam: THREE.Mesh;
  lid: THREE.Group;
  ledMat: THREE.MeshStandardMaterial;
}

const BOX_GEO = new THREE.BoxGeometry(1, 1, 1);
const CYL_GEO = new THREE.CylinderGeometry(0.5, 0.5, 1, 16);
const SPH_GEO = new THREE.SphereGeometry(0.5, 14, 10);
const CONE_GEO = new THREE.ConeGeometry(0.5, 1, 14);

function makeBox(
  w: number,
  h: number,
  d: number,
  color: string,
  opts: {
    x?: number;
    y?: number;
    z?: number;
    transparent?: boolean;
    opacity?: number;
    roughness?: number;
    metalness?: number;
    map?: THREE.Texture | null;
    castShadow?: boolean;
  } = {},
): THREE.Mesh {
  const mat = new THREE.MeshStandardMaterial({
    color,
    map: opts.map ?? null,
    roughness: opts.roughness ?? 0.78,
    metalness: opts.metalness ?? 0.03,
    transparent: opts.transparent ?? false,
    opacity: opts.opacity ?? 1,
  });
  const mesh = new THREE.Mesh(BOX_GEO, mat);
  mesh.scale.set(w, h, d);
  mesh.position.set(opts.x ?? 0, opts.y ?? 0, opts.z ?? 0);
  mesh.castShadow = opts.castShadow ?? !(opts.transparent ?? false);
  mesh.receiveShadow = true;
  return mesh;
}

function makeCyl(
  r: number,
  h: number,
  color: string,
  opts: {
    x?: number;
    y?: number;
    z?: number;
    transparent?: boolean;
    opacity?: number;
    roughness?: number;
    metalness?: number;
  } = {},
): THREE.Mesh {
  const mat = new THREE.MeshStandardMaterial({
    color,
    roughness: opts.roughness ?? 0.65,
    metalness: opts.metalness ?? 0.06,
    transparent: opts.transparent ?? false,
    opacity: opts.opacity ?? 1,
  });
  const mesh = new THREE.Mesh(CYL_GEO, mat);
  mesh.scale.set(r * 2, h, r * 2);
  mesh.position.set(opts.x ?? 0, opts.y ?? 0, opts.z ?? 0);
  mesh.castShadow = !(opts.transparent ?? false);
  mesh.receiveShadow = true;
  return mesh;
}

function gridToWorld(gx: number, gz: number): [number, number] {
  return [gx - GRID_W / 2, gz - GRID_H / 2];
}

// ==================== PROCEDURAL ARCHITECTURAL TEXTURES (COOL CORNER PALETTE) ====================

function createTerrazzoTexture(): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 256;
  const ctx = c.getContext('2d')!;
  ctx.fillStyle = '#f8f4ec';
  ctx.fillRect(0, 0, 256, 256);

  // Subtle architectural tile grout lines
  ctx.strokeStyle = 'rgba(205, 194, 176, 0.42)';
  ctx.lineWidth = 2;
  ctx.strokeRect(1, 1, 254, 254);

  // Soft pastel terrazzo mineral chips (blush pink, warm oak, sage, cream stone)
  const chips = ['#e8cfc1', '#f0c6c2', '#d7e0cb', '#e4d6be', '#cfc7b8'];
  let s = 42;
  const rnd = () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 0x100000000;
  };
  for (let i = 0; i < 85; i++) {
    ctx.fillStyle = chips[Math.floor(rnd() * chips.length)];
    const x = rnd() * 244 + 6;
    const y = rnd() * 244 + 6;
    const w = 3 + rnd() * 6;
    const h = 2 + rnd() * 5;
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(rnd() * Math.PI);
    ctx.fillRect(-w / 2, -h / 2, w, h);
    ctx.restore();
  }

  const tex = new THREE.CanvasTexture(c);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function createFlutedOakTexture(): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 128;
  c.height = 128;
  const ctx = c.getContext('2d')!;
  ctx.fillStyle = '#e6cda9';
  ctx.fillRect(0, 0, 128, 128);
  // Warm Japanese/Nordic vertical fluted timber slats
  for (let x = 0; x < 128; x += 16) {
    ctx.fillStyle = '#ecd5b5';
    ctx.fillRect(x + 2, 0, 9, 128);
    ctx.fillStyle = '#d3b48b';
    ctx.fillRect(x, 0, 2, 128);
    ctx.fillStyle = '#dcbf97';
    ctx.fillRect(x + 11, 0, 5, 128);
  }
  const tex = new THREE.CanvasTexture(c);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function createMenuSignTexture(): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 512;
  c.height = 160;
  const ctx = c.getContext('2d')!;
  ctx.fillStyle = '#fbf7ef';
  ctx.fillRect(0, 0, 512, 160);
  ctx.strokeStyle = '#dfcfb8';
  ctx.lineWidth = 6;
  ctx.strokeRect(8, 8, 496, 144);

  // Cute blush-pink ice-cream / fruit dot accents
  ctx.fillStyle = '#f2b8b5';
  ctx.beginPath();
  ctx.arc(58, 80, 26, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#89ad72';
  ctx.beginPath();
  ctx.arc(76, 56, 11, 0, Math.PI * 2);
  ctx.fill();

  ctx.fillStyle = '#33463a';
  ctx.font = '700 42px Georgia, serif';
  ctx.fillText('COOL CORNER', 106, 76);

  ctx.fillStyle = '#8d9685';
  ctx.font = '600 18px -apple-system, BlinkMacSystemFont, sans-serif';
  ctx.fillText('FRESH VOXEL MILKSHAKES · 456 FRUITS', 108, 114);

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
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

  private ambientLight: THREE.AmbientLight;
  private hemiLight: THREE.HemisphereLight;
  private sunLight: THREE.DirectionalLight;
  private warmLights: THREE.PointLight[] = [];
  private bulbMats: THREE.MeshStandardMaterial[] = [];
  private sunbeams: THREE.Mesh[] = [];
  private mood: LightingMood = 'day';

  private terrazzoTex: THREE.CanvasTexture;
  private flutedOakTex: THREE.CanvasTexture;
  private menuSignTex: THREE.CanvasTexture;

  private chefGroup: THREE.Group;
  private chefBody: THREE.Group;
  private chefHat: THREE.Group;
  private chefLeftArm: THREE.Mesh;
  private chefRightArm: THREE.Mesh;
  private chefLeftLeg: THREE.Mesh;
  private chefRightLeg: THREE.Mesh;
  private chefHoldAnchor: THREE.Group;
  private lastChefHoldSig = '';

  private highlightGroup: THREE.Group;
  private waypointRing: THREE.Mesh;
  private crateAnchors: THREE.Group[] = [];
  private crateLoadedIds: string[] = ['', '', '', ''];
  private tileItemAnchors = new Map<string, { group: THREE.Group; sig: string }>();
  private chopKnives = new Map<string, THREE.Group>();
  private sinkWaterStream: THREE.Mesh | null = null;
  private blenderVisuals = new Map<string, BlenderVisual>();
  private passSlats: THREE.Mesh[] = [];
  private passBell: THREE.Group | null = null;
  private bellBounce = 0;

  private projectileMeshes = new Map<string, THREE.Group>();
  private servedMeshes = new Map<string, THREE.Group>();
  private particles: Particle[] = [];
  private particleGroup = new THREE.Group();
  private dynamicGroup = new THREE.Group();

  private width = 1;
  private height = 1;
  private camOrbit = 0;
  private camZoom = 1;
  private shakeIntensity = 0;

  constructor(host: HTMLElement, atlas: AtlasIndex) {
    this.host = host;
    this.atlas = atlas;
    this.fruitMap = new Map(atlas.fruits.map((f) => [f.id, { flesh: f.flesh, skin: f.skin }]));

    this.terrazzoTex = createTerrazzoTexture();
    this.flutedOakTex = createFlutedOakTexture();
    this.menuSignTex = createMenuSignTexture();

    this.renderer = new THREE.WebGLRenderer({
      antialias: true,
      alpha: false,
      powerPreference: 'high-performance',
      preserveDrawingBuffer: true,
    });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.06;
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.host.appendChild(this.renderer.domElement);

    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color('#eef4f6');
    this.scene.fog = new THREE.Fog('#eef4f6', 32, 68);

    this.camera = new THREE.PerspectiveCamera(26, 1, 0.5, 140);

    // Bright, sunlit architectural Cool Corner lighting rig
    this.ambientLight = new THREE.AmbientLight('#fffcf5', 0.45);
    this.scene.add(this.ambientLight);

    this.hemiLight = new THREE.HemisphereLight('#e8f4fc', '#e6d8c3', 0.72);
    this.scene.add(this.hemiLight);

    this.sunLight = new THREE.DirectionalLight('#fff6e5', 1.32);
    this.sunLight.position.set(-9, 17, 11);
    this.sunLight.castShadow = true;
    this.sunLight.shadow.mapSize.set(2048, 2048);
    this.sunLight.shadow.camera.left = -13;
    this.sunLight.shadow.camera.right = 13;
    this.sunLight.shadow.camera.top = 13;
    this.sunLight.shadow.camera.bottom = -13;
    this.sunLight.shadow.bias = -0.0004;
    this.scene.add(this.sunLight);

    // Subtle cool sky fill from opposite street corner
    const fill = new THREE.DirectionalLight('#d8ebf8', 0.32);
    fill.position.set(10, 9, -8);
    this.scene.add(fill);

    this.scene.add(this.particleGroup);
    this.scene.add(this.dynamicGroup);

    // Build upgraded cute voxel chef
    const chefBuilt = this.buildChef();
    this.chefGroup = chefBuilt.root;
    this.chefBody = chefBuilt.body;
    this.chefHat = chefBuilt.hat;
    this.chefLeftArm = chefBuilt.leftArm;
    this.chefRightArm = chefBuilt.rightArm;
    this.chefLeftLeg = chefBuilt.leftLeg;
    this.chefRightLeg = chefBuilt.rightLeg;
    this.chefHoldAnchor = chefBuilt.holdAnchor;
    this.scene.add(this.chefGroup);

    // Crisp 4-corner architectural targeting bracket (no ugly filled green slab!)
    this.highlightGroup = this.buildCornerBracket('#e89993');
    this.highlightGroup.visible = false;
    this.scene.add(this.highlightGroup);

    // Subtle click-to-move waypoint ring
    const wpMat = new THREE.MeshBasicMaterial({ color: '#e89993', transparent: true, opacity: 0.55 });
    this.waypointRing = new THREE.Mesh(CYL_GEO, wpMat);
    this.waypointRing.scale.set(0.55, 0.02, 0.55);
    this.waypointRing.visible = false;
    this.scene.add(this.waypointRing);

    this.resize();
  }

  private buildCornerBracket(color: string): THREE.Group {
    const g = new THREE.Group();
    const mat = new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.9 });
    const L = 0.24;
    const T = 0.045;
    const H = 0.03;
    for (const sx of [-1, 1]) {
      for (const sz of [-1, 1]) {
        const a = new THREE.Mesh(BOX_GEO, mat);
        a.scale.set(L, H, T);
        a.position.set(sx * (0.5 - L / 2), 0, sz * 0.5);
        const b = new THREE.Mesh(BOX_GEO, mat);
        b.scale.set(T, H, L);
        b.position.set(sx * 0.5, 0, sz * (0.5 - L / 2));
        g.add(a, b);
      }
    }
    return g;
  }

  buildRoom(state: KitchenGameState): void {
    // 1. COOL CORNER Street-Corner Architectural Context!
    this.buildStreetCornerEnvironment();

    // 2. Interior Terrazzo Floor & Kitchen Stations
    for (const tile of state.tiles) {
      const [wx, wz] = gridToWorld(tile.x + 0.5, tile.z + 0.5);

      const floorTile = makeBox(0.995, 0.16, 0.995, '#ffffff', {
        x: wx,
        y: -0.08,
        z: wz,
        map: this.terrazzoTex,
        roughness: 0.72,
        castShadow: false,
      });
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
        this.buildPass(station, tile.x === 7);
      } else if (tile.kind === 'trash') {
        this.buildTrash(station);
      } else {
        this.buildDesignerCabinet(station);
      }

      if (tile.kind === 'counter' || tile.kind === 'sink' || tile.kind === 'chop') {
        const anchor = new THREE.Group();
        anchor.position.set(wx, tile.kind === 'sink' ? 0.74 : 0.93, wz);
        this.scene.add(anchor);
        this.tileItemAnchors.set(`${tile.x},${tile.z}`, { group: anchor, sig: '' });
      }
    }

    this.syncCrates(state.crateFruits);
  }

  private buildStreetCornerEnvironment(): void {
    const env = new THREE.Group();
    this.scene.add(env);

    // Wide sunlit limestone sidewalk terrace surrounding the shop
    const sidewalk = makeBox(28, 0.18, 22, '#ebe5da', { x: 0.5, y: -0.22, z: 1.0, roughness: 0.92, castShadow: false });
    env.add(sidewalk);

    // Subtle street asphalt along far right & front edge with crisp white crosswalk stripes
    const roadFront = makeBox(32, 0.12, 5.5, '#d5d8dc', { x: 0.5, y: -0.27, z: 8.6, roughness: 0.95, castShadow: false });
    env.add(roadFront);
    const curb = makeBox(28, 0.12, 0.24, '#f4f0e8', { x: 0.5, y: -0.17, z: 5.9, castShadow: false });
    env.add(curb);
    for (let i = -3; i <= 3; i++) {
      env.add(makeBox(1.2, 0.02, 0.42, '#fbf9f4', { x: i * 2.1, y: -0.2, z: 7.4, castShadow: false }));
    }

    // Shop foundation plinth & thin cream architectural base rim
    env.add(makeBox(GRID_W + 0.5, 0.14, GRID_H + 0.5, '#f6f1e7', { y: -0.11, castShadow: false }));

    // ---- BACK ARCHITECTURAL WALL (Cream Plaster + Blonde Oak Trim + COOL CORNER Sign + Glass Window) ----
    const backZ = -GRID_H / 2 - 0.16;
    // Lower wainscoting in warm cream plaster
    env.add(makeBox(GRID_W + 0.4, 2.75, 0.24, '#faf5ec', { x: 0, y: 1.37, z: backZ, roughness: 0.88 }));
    // Continuous thin architectural roof canopy fascia (Cool Corner signature horizontal eaves!)
    env.add(makeBox(GRID_W + 1.3, 0.22, 1.35, '#fbf7f0', { x: 0.1, y: 2.86, z: backZ + 0.42, roughness: 0.78 }));
    // Soft blush-pink accent trim under the canopy edge
    env.add(makeBox(GRID_W + 1.32, 0.06, 0.08, '#f1bab6', { x: 0.1, y: 2.74, z: backZ + 1.07, castShadow: false }));

    // COOL CORNER Sign Board mounted on back plaster wall
    const signMat = new THREE.MeshStandardMaterial({ map: this.menuSignTex, roughness: 0.65 });
    const signMesh = new THREE.Mesh(BOX_GEO, signMat);
    signMesh.scale.set(3.5, 1.05, 0.08);
    signMesh.position.set(-1.3, 1.92, backZ + 0.15);
    env.add(signMesh);

    // Tall sunlit cafe window on right half of back wall
    env.add(makeBox(3.4, 1.48, 0.14, '#d9eef8', { x: 2.6, y: 1.88, z: backZ + 0.08, transparent: true, opacity: 0.52, roughness: 0.15 }));
    // Slim blonde-oak window mullions
    for (const dx of [-1.7, -0.55, 0.55, 1.7]) {
      env.add(makeBox(0.06, 1.52, 0.18, '#d8bc95', { x: 2.6 + dx, y: 1.88, z: backZ + 0.09 }));
    }
    env.add(makeBox(3.46, 0.07, 0.18, '#d8bc95', { x: 2.6, y: 1.14, z: backZ + 0.09 }));
    env.add(makeBox(3.46, 0.07, 0.18, '#d8bc95', { x: 2.6, y: 2.62, z: backZ + 0.09 }));

    // ---- LEFT GLASS STOREFRONT WALL (Transparent Floor-to-Ceiling Cool Corner Glazing) ----
    const leftX = -GRID_W / 2 - 0.16;
    env.add(makeBox(0.24, 1.05, GRID_H + 0.2, '#faf5ec', { x: leftX, y: 0.52, z: 0 }));
    env.add(makeBox(0.1, 1.72, GRID_H - 0.4, '#ddf0f8', { x: leftX + 0.02, y: 1.9, z: 0, transparent: true, opacity: 0.24, roughness: 0.1 }));
    env.add(makeBox(0.42, 0.22, GRID_H + 0.9, '#fbf7f0', { x: leftX + 0.1, y: 2.86, z: 0.1 }));
    for (let z = -3; z <= 3; z += 2) {
      env.add(makeBox(0.08, 2.75, 0.08, '#d8bc95', { x: leftX + 0.04, y: 1.38, z }));
    }

    // ---- HANGING WARM BRASS GLOBE PENDANT LAMPS (over the bar & serving pass) ----
    const lampPositions: Array<[number, number]> = [
      [-1.5, -3.2],
      [1.8, -3.2],
      [2.2, 3.1],
    ];
    for (const [lx, lz] of lampPositions) {
      env.add(makeCyl(0.02, 0.55, '#c9ae7a', { x: lx, y: 2.55, z: lz }));
      const bulbMat = new THREE.MeshStandardMaterial({
        color: '#fff6dc',
        emissive: new THREE.Color('#ffda96'),
        emissiveIntensity: 0.35,
        roughness: 0.25,
      });
      this.bulbMats.push(bulbMat);
      const globe = new THREE.Mesh(SPH_GEO, bulbMat);
      globe.scale.setScalar(0.28);
      globe.position.set(lx, 2.22, lz);
      env.add(globe);

      const pt = new THREE.PointLight('#ffdfaa', 0.35, 7, 1.8);
      pt.position.set(lx, 2.1, lz);
      env.add(pt);
      this.warmLights.push(pt);
    }

    // ---- SUBTLE DIAGONAL SUNBEAMS ON INTERIOR FLOOR ----
    const beamMat = new THREE.MeshBasicMaterial({
      color: '#fff7e0',
      transparent: true,
      opacity: 0.16,
      depthWrite: false,
    });
    for (let i = 0; i < 3; i++) {
      const beam = new THREE.Mesh(new THREE.PlaneGeometry(1.15, 2.9), beamMat);
      beam.rotation.x = -Math.PI / 2;
      beam.rotation.z = -0.25;
      beam.position.set(1.4 + i * 1.35, 0.015, -1.6 + i * 0.25);
      env.add(beam);
      this.sunbeams.push(beam);
    }

    // ---- OUTDOOR COOL CORNER TERRACE: PASTEL PINK UMBRELLAS, CAFE TABLES, TREES & PLANTERS ----
    this.buildPatioSet(env, 7.6, -1.6);
    this.buildPatioSet(env, 7.5, 2.4);
    this.buildPatioSet(env, -7.5, 1.2);

    // Lush sunlit corner street trees (casting airy botanical vibe!)
    this.buildStreetTree(env, -7.4, -4.6, 1.15);
    this.buildStreetTree(env, 7.8, -4.5, 1.05);
    this.buildStreetTree(env, -7.8, 4.4, 0.92);

    // Cream architectural planter boxes with fresh herbs & greenery along sidewalk
    this.buildPlanterBox(env, -2.5, 4.95, 2.4);
    this.buildPlanterBox(env, 6.45, -3.4, 1.4);

    // Soft woven interior floor mat near central chopping island
    env.add(makeBox(3.4, 0.02, 1.4, '#efe4d4', { x: 0, y: 0.01, z: 1.0, castShadow: false }));
    env.add(makeBox(3.2, 0.022, 1.2, '#f5ece0', { x: 0, y: 0.012, z: 1.0, castShadow: false }));
  }

  private buildPatioSet(parent: THREE.Group, x: number, z: number): void {
    const g = new THREE.Group();
    g.position.set(x, -0.13, z);
    parent.add(g);

    // Round blonde-wood cafe table
    g.add(makeCyl(0.06, 0.72, '#d3b58d', { y: 0.36 }));
    g.add(makeCyl(0.56, 0.06, '#f6efe3', { y: 0.74 }));

    // 2 cute blush-pink stools around table
    for (const [dx, dz] of [[-0.78, 0.2], [0.76, -0.22]]) {
      g.add(makeCyl(0.04, 0.44, '#c9ab82', { x: dx, y: 0.22, z: dz }));
      g.add(makeCyl(0.24, 0.08, '#f3c1bd', { x: dx, y: 0.46, z: dz }));
    }

    // Iconic COOL CORNER Pastel-Pink Patio Umbrella!
    g.add(makeCyl(0.04, 2.25, '#e8d9c0', { y: 1.15 }));
    const canopyMat = new THREE.MeshStandardMaterial({ color: '#f3b7b5', roughness: 0.72 });
    const canopy = new THREE.Mesh(CONE_GEO, canopyMat);
    canopy.scale.set(2.35, 0.56, 2.35);
    canopy.position.set(0, 2.38, 0);
    canopy.castShadow = true;
    canopy.receiveShadow = true;
    g.add(canopy);
    // Scalloped cream rim under umbrella
    g.add(makeCyl(1.14, 0.05, '#fbf5ee', { y: 2.1 }));
  }

  private buildStreetTree(parent: THREE.Group, x: number, z: number, scale: number): void {
    const g = new THREE.Group();
    g.position.set(x, -0.13, z);
    g.scale.setScalar(scale);
    parent.add(g);

    // Cream square tree pit
    g.add(makeBox(1.3, 0.24, 1.3, '#f4eee3', { y: 0.12 }));
    g.add(makeBox(1.05, 0.26, 1.05, '#8c775c', { y: 0.13 }));
    // Slender warm timber trunk
    g.add(makeCyl(0.14, 1.9, '#b89470', { y: 1.0 }));
    // Layered soft botanical green foliage puffs (inspired by Cool Corner drawings)
    const greens = ['#7fa368', '#91b377', '#6c9157', '#a2c187'];
    const puffs: Array<[number, number, number, number]> = [
      [0, 2.5, 0, 1.55],
      [-0.65, 2.15, 0.4, 1.15],
      [0.68, 2.25, -0.25, 1.2],
      [0.15, 2.95, 0.35, 1.05],
      [-0.35, 2.7, -0.5, 1.0],
    ];
    puffs.forEach(([px, py, pz, r], i) => {
      const m = new THREE.Mesh(SPH_GEO, new THREE.MeshStandardMaterial({ color: greens[i % greens.length], roughness: 0.85 }));
      m.scale.set(r, r * 0.82, r);
      m.position.set(px, py, pz);
      m.castShadow = true;
      m.receiveShadow = true;
      g.add(m);
    });
  }

  private buildPlanterBox(parent: THREE.Group, x: number, z: number, width: number): void {
    const g = new THREE.Group();
    g.position.set(x, -0.13, z);
    parent.add(g);
    g.add(makeBox(width, 0.44, 0.56, '#faf5ec', { y: 0.22 }));
    const count = Math.max(3, Math.round(width * 2.5));
    for (let i = 0; i < count; i++) {
      const ox = -width * 0.38 + (i / (count - 1)) * width * 0.76;
      const m = new THREE.Mesh(
        SPH_GEO,
        new THREE.MeshStandardMaterial({ color: i % 2 ? '#83a86b' : '#9cc082', roughness: 0.85 }),
      );
      m.scale.set(0.42, 0.36, 0.42);
      m.position.set(ox, 0.52 + (i % 2) * 0.08, (i % 3 - 1) * 0.06);
      m.castShadow = true;
      g.add(m);
    }
  }

  // ==================== DESIGNER CAFE STATIONS ====================

  private buildDesignerCabinet(parent: THREE.Group, topColor = '#fcf9f3'): void {
    // Fluted blonde oak lower cabinet + thin crisp white marble counter top + recessed toe-kick
    parent.add(makeBox(0.92, 0.1, 0.92, '#c8b69b', { y: 0.05 }));
    parent.add(makeBox(0.96, 0.7, 0.96, '#ffffff', { y: 0.45, map: this.flutedOakTex, roughness: 0.78 }));
    parent.add(makeBox(1.0, 0.1, 1.0, topColor, { y: 0.85, roughness: 0.45 }));
    // Delicate champagne brass pull
    parent.add(makeBox(0.28, 0.035, 0.04, '#d9bf86', { y: 0.62, z: 0.49, metalness: 0.4, roughness: 0.35 }));
  }

  private buildCrate(parent: THREE.Group, slot: number): void {
    this.buildDesignerCabinet(parent, '#f7f1e6');
    // Sunlit slatted market basket resting on counter
    parent.add(makeBox(0.84, 0.18, 0.84, '#d4af7e', { y: 0.97 }));
    parent.add(makeBox(0.74, 0.12, 0.74, '#b89162', { y: 1.0 }));
    // Cute pastel front tag plaque
    parent.add(makeBox(0.44, 0.14, 0.04, '#fbf7ef', { y: 0.98, z: 0.43 }));

    const anchor = new THREE.Group();
    anchor.position.set(0, 1.03, 0);
    parent.add(anchor);
    this.crateAnchors[slot] = anchor;
  }

  private buildSink(parent: THREE.Group): void {
    this.buildDesignerCabinet(parent, '#faf7f1');
    // White ceramic farmhouse apron basin
    parent.add(makeBox(0.78, 0.14, 0.7, '#eef3f2', { y: 0.86, roughness: 0.35 }));
    parent.add(makeBox(0.68, 0.08, 0.6, '#9ad7e6', { y: 0.88, transparent: true, opacity: 0.72, roughness: 0.15 }));
    // Curved champagne-brass gooseneck faucet
    parent.add(makeCyl(0.035, 0.44, '#d8bc82', { y: 1.12, z: -0.34, metalness: 0.5, roughness: 0.3 }));
    parent.add(makeBox(0.06, 0.06, 0.28, '#d8bc82', { y: 1.32, z: -0.22, metalness: 0.5, roughness: 0.3 }));
    parent.add(makeCyl(0.035, 0.12, '#d8bc82', { y: 1.24, z: -0.09, metalness: 0.5, roughness: 0.3 }));

    // Live animated water stream (toggled on whenever fruit rinses!)
    const stream = makeCyl(0.045, 0.46, '#9de3f5', { y: 1.02, z: -0.09, transparent: true, opacity: 0.75, roughness: 0.1 });
    stream.visible = false;
    parent.add(stream);
    this.sinkWaterStream = stream;
  }

  private buildChopStation(parent: THREE.Group, key: string): void {
    this.buildDesignerCabinet(parent);
    // Thick end-grain warm maple chopping block
    parent.add(makeBox(0.76, 0.07, 0.64, '#e7c99d', { y: 0.935 }));
    parent.add(makeBox(0.72, 0.015, 0.04, '#d7b585', { y: 0.972, z: -0.18 }));
    parent.add(makeBox(0.72, 0.015, 0.04, '#d7b585', { y: 0.972, z: 0.18 }));

    // Proper metallic voxel chef's cleaver
    const knife = new THREE.Group();
    knife.position.set(0.3, 1.02, 0);
    knife.add(makeBox(0.03, 0.14, 0.28, '#e3e8ea', { z: -0.07, metalness: 0.65, roughness: 0.25 }));
    knife.add(makeBox(0.055, 0.055, 0.18, '#7a5538', { y: 0.03, z: 0.15 }));
    parent.add(knife);
    this.chopKnives.set(key, knife);
  }

  private buildDispenser(parent: THREE.Group, baseId: BaseLiquidId): void {
    const base = BASE_LIQUIDS[baseId];
    this.buildDesignerCabinet(parent);
    // Stylish cafe beverage jar on brass stand
    parent.add(makeCyl(0.26, 0.14, '#e5d4b8', { y: 0.97 }));
    parent.add(makeCyl(0.24, 0.46, base.color, { y: 1.28, roughness: 0.45 }));
    parent.add(makeCyl(0.27, 0.52, '#e6f4f7', { y: 1.28, transparent: true, opacity: 0.28, roughness: 0.1 }));
    // Pastel-pink or sage wooden lid
    const lidCol = baseId === 'yogurt' ? '#f2b8b5' : baseId === 'ice' ? '#a5d6e6' : '#d8bc95';
    parent.add(makeCyl(0.28, 0.07, lidCol, { y: 1.56 }));
    parent.add(makeCyl(0.06, 0.06, '#d9bf86', { y: 1.62, metalness: 0.4 }));
    // Little brass spigot
    parent.add(makeBox(0.05, 0.05, 0.14, '#d9bf86', { y: 1.06, z: 0.27, metalness: 0.5 }));
  }

  private buildBlender(parent: THREE.Group, key: string): void {
    this.buildDesignerCabinet(parent);
    const root = new THREE.Group();
    root.position.set(0, 0.9, 0);
    parent.add(root);

    // Cream pastel motor base + brushed brass dial
    root.add(makeCyl(0.28, 0.28, '#faf4e8', { y: 0.14, roughness: 0.45 }));
    root.add(makeCyl(0.29, 0.05, '#e8c4be', { y: 0.03 }));
    const dial = makeCyl(0.06, 0.05, '#d9bf86', { y: 0.14, z: 0.26, metalness: 0.5 });
    dial.rotation.x = Math.PI / 2;
    root.add(dial);

    const ledMat = new THREE.MeshStandardMaterial({
      color: '#a3c99b',
      emissive: new THREE.Color('#a3c99b'),
      emissiveIntensity: 0.5,
      roughness: 0.3,
    });
    const led = new THREE.Mesh(SPH_GEO, ledMat);
    led.scale.setScalar(0.07);
    led.position.set(0.14, 0.18, 0.24);
    root.add(led);

    // Glass jar assembly (vibrates when blending!)
    const jar = new THREE.Group();
    jar.position.set(0, 0.28, 0);
    root.add(jar);

    // Spinning stainless-steel cross blades
    const blades = new THREE.Group();
    blades.position.set(0, 0.06, 0);
    blades.add(makeBox(0.32, 0.025, 0.06, '#cfd7da', { metalness: 0.8, roughness: 0.2 }));
    blades.add(makeBox(0.06, 0.025, 0.32, '#cfd7da', { metalness: 0.8, roughness: 0.2 }));
    jar.add(blades);

    // Orbiting multi-fruit chunks visible inside jar!
    const chunks = new THREE.Group();
    const chunkMats: THREE.MeshStandardMaterial[] = [];
    for (let i = 0; i < 6; i++) {
      const cm = new THREE.MeshStandardMaterial({ color: '#e8a87c', roughness: 0.72 });
      chunkMats.push(cm);
      const m = new THREE.Mesh(BOX_GEO, cm);
      m.scale.setScalar(0.11);
      const a = (i / 6) * Math.PI * 2;
      m.position.set(Math.cos(a) * 0.11, 0.14 + (i % 3) * 0.09, Math.sin(a) * 0.11);
      chunks.add(m);
    }
    chunks.visible = false;
    jar.add(chunks);

    // Swirling cylindrical liquid vortex
    const liquidMat = new THREE.MeshStandardMaterial({ color: '#f3d9a4', roughness: 0.45 });
    const liquid = new THREE.Mesh(CYL_GEO, liquidMat);
    liquid.scale.set(0.38, 0.02, 0.38);
    liquid.position.set(0, 0.06, 0);
    liquid.visible = false;
    jar.add(liquid);

    // Fluffy foam cap when blended high
    const foam = makeCyl(0.19, 0.07, '#fffdf7', { y: 0.42, roughness: 0.85 });
    foam.visible = false;
    jar.add(foam);

    // Translucent glass carafe + handle
    jar.add(makeCyl(0.24, 0.58, '#e4f2f4', { y: 0.3, transparent: true, opacity: 0.28, roughness: 0.1 }));
    jar.add(makeBox(0.06, 0.32, 0.09, '#d6e3e0', { x: 0.26, y: 0.31 }));

    // Cream & blush lid
    const lid = new THREE.Group();
    lid.position.set(0, 0.62, 0);
    lid.add(makeCyl(0.25, 0.07, '#4f6859', { y: 0 }));
    lid.add(makeCyl(0.08, 0.07, '#f2b8b5', { y: 0.06 }));
    jar.add(lid);

    this.blenderVisuals.set(key, { root, jar, blades, chunks, chunkMats, liquid, liquidMat, foam, lid, ledMat });
  }

  private buildCupStack(parent: THREE.Group): void {
    this.buildDesignerCabinet(parent);
    // Frosted chilled glasses + cute pink ceramic straw holder!
    for (let i = 0; i < 3; i++) {
      parent.add(makeCyl(0.13, 0.32, '#e6f5f7', { x: -0.2 + i * 0.18, y: 1.06, z: -0.05, transparent: true, opacity: 0.52, roughness: 0.12 }));
      parent.add(makeCyl(0.135, 0.025, '#ffffff', { x: -0.2 + i * 0.18, y: 1.22, z: -0.05 }));
    }
    parent.add(makeCyl(0.09, 0.2, '#f2c1be', { x: 0.26, y: 1.0, z: 0.24 }));
    for (const [dx, col] of [[-0.03, '#f7e5c8'], [0.02, '#e88d8b'], [0.04, '#8db580']] as Array<[number, string]>) {
      parent.add(makeCyl(0.015, 0.32, col, { x: 0.26 + dx, y: 1.16, z: 0.24 }));
    }
  }

  private buildPass(parent: THREE.Group, hasBell: boolean): void {
    // Signature blush-accented serving pass with moving wooden conveyor slats!
    this.buildDesignerCabinet(parent, '#f4d9d5');
    for (let i = 0; i < 4; i++) {
      const slat = makeBox(0.84, 0.03, 0.14, i % 2 ? '#e9cca2' : '#dfc092', {
        y: 0.915,
        z: -0.35 + i * 0.24,
      });
      parent.add(slat);
      this.passSlats.push(slat);
    }
    if (hasBell) {
      const bell = new THREE.Group();
      bell.position.set(-0.36, 0.94, -0.34);
      bell.add(makeCyl(0.11, 0.04, '#59483b', { y: 0.02 }));
      const dome = new THREE.Mesh(SPH_GEO, new THREE.MeshStandardMaterial({ color: '#e6c57a', metalness: 0.72, roughness: 0.22 }));
      dome.scale.set(0.18, 0.13, 0.18);
      dome.position.set(0, 0.07, 0);
      bell.add(dome);
      bell.add(makeCyl(0.03, 0.04, '#f5de9f', { y: 0.14, metalness: 0.7 }));
      parent.add(bell);
      this.passBell = bell;
    }
  }

  private buildTrash(parent: THREE.Group): void {
    parent.add(makeCyl(0.36, 0.74, '#8a958d', { y: 0.37, roughness: 0.55 }));
    parent.add(makeCyl(0.39, 0.08, '#f5f1e8', { y: 0.76 }));
    parent.add(makeBox(0.24, 0.05, 0.07, '#c7b89c', { y: 0.83 }));
  }

  // ==================== CHARMING STYLIZED CHEF ====================

  private buildChef(): {
    root: THREE.Group;
    body: THREE.Group;
    hat: THREE.Group;
    leftArm: THREE.Mesh;
    rightArm: THREE.Mesh;
    leftLeg: THREE.Mesh;
    rightLeg: THREE.Mesh;
    holdAnchor: THREE.Group;
  } {
    const root = new THREE.Group();

    // Soft grounded contact shadow disc
    const shadowMat = new THREE.MeshBasicMaterial({ color: '#3b4a3e', transparent: true, opacity: 0.16, depthWrite: false });
    const shadowDisc = new THREE.Mesh(CYL_GEO, shadowMat);
    shadowDisc.scale.set(0.74, 0.01, 0.74);
    shadowDisc.position.set(0, 0.015, 0);
    root.add(shadowDisc);

    const body = new THREE.Group();
    root.add(body);

    const leftLeg = makeCyl(0.08, 0.26, '#506458', { x: -0.13, y: 0.14 });
    const rightLeg = makeCyl(0.08, 0.26, '#506458', { x: 0.13, y: 0.14 });
    body.add(leftLeg, rightLeg);

    // Warm cream chef apron + soft blush-pink pocket & sage scarf
    body.add(makeBox(0.5, 0.54, 0.36, '#fffbf4', { y: 0.54, roughness: 0.85 }));
    body.add(makeBox(0.26, 0.18, 0.04, '#f3c1bd', { y: 0.46, z: 0.19 }));
    body.add(makeBox(0.52, 0.1, 0.39, '#85a670', { y: 0.8 }));

    // Rounded cute head + warm hair bangs + eyes + rosy cheeks
    const head = new THREE.Mesh(SPH_GEO, new THREE.MeshStandardMaterial({ color: '#f8dac0', roughness: 0.82 }));
    head.scale.set(0.52, 0.46, 0.48);
    head.position.set(0, 1.08, 0);
    head.castShadow = true;
    body.add(head);

    body.add(makeBox(0.055, 0.075, 0.04, '#2c3830', { x: -0.1, y: 1.09, z: 0.22 }));
    body.add(makeBox(0.055, 0.075, 0.04, '#2c3830', { x: 0.1, y: 1.09, z: 0.22 }));
    body.add(makeBox(0.075, 0.038, 0.03, '#f0a5a0', { x: -0.16, y: 1.02, z: 0.21 }));
    body.add(makeBox(0.075, 0.038, 0.03, '#f0a5a0', { x: 0.16, y: 1.02, z: 0.21 }));

    // Fluffy multi-puff chef toque hat!
    const hat = new THREE.Group();
    hat.position.set(0, 1.27, 0);
    hat.add(makeCyl(0.24, 0.14, '#ffffff', { y: 0.07 }));
    for (const [hx, hy, hz, hr] of [[0, 0.25, 0, 0.34], [-0.14, 0.22, 0.06, 0.24], [0.14, 0.22, -0.05, 0.24]] as Array<[number, number, number, number]>) {
      const puff = new THREE.Mesh(SPH_GEO, new THREE.MeshStandardMaterial({ color: '#ffffff', roughness: 0.78 }));
      puff.scale.setScalar(hr);
      puff.position.set(hx, hy, hz);
      puff.castShadow = true;
      hat.add(puff);
    }
    body.add(hat);

    const leftArm = makeCyl(0.07, 0.34, '#fffbf4', { x: -0.32, y: 0.58 });
    const rightArm = makeCyl(0.07, 0.34, '#fffbf4', { x: 0.32, y: 0.58 });
    body.add(leftArm, rightArm);

    const holdAnchor = new THREE.Group();
    holdAnchor.position.set(0, 0.74, 0.5);
    body.add(holdAnchor);

    return { root, body, hat, leftArm, rightArm, leftLeg, rightLeg, holdAnchor };
  }

  setMood(mood: LightingMood): void {
    this.mood = mood;
    if (mood === 'day') {
      this.scene.background = new THREE.Color('#eef4f6');
      if (this.scene.fog) this.scene.fog.color.set('#eef4f6');
      this.ambientLight.color.set('#fffcf5');
      this.ambientLight.intensity = 0.45;
      this.hemiLight.color.set('#e8f4fc');
      this.hemiLight.groundColor.set('#e6d8c3');
      this.hemiLight.intensity = 0.72;
      this.sunLight.color.set('#fff6e5');
      this.sunLight.intensity = 1.32;
      this.warmLights.forEach((l) => (l.intensity = 0.35));
      this.bulbMats.forEach((m) => (m.emissiveIntensity = 0.35));
      this.sunbeams.forEach((b) => (b.visible = true));
    } else {
      // Cozy Warm Golden-Hour / Dusk Cafe Mood (Cool Corner Nighttime Reference!)
      this.scene.background = new THREE.Color('#e6d6c8');
      if (this.scene.fog) this.scene.fog.color.set('#e6d6c8');
      this.ambientLight.color.set('#ffd9b3');
      this.ambientLight.intensity = 0.34;
      this.hemiLight.color.set('#b8c6e0');
      this.hemiLight.groundColor.set('#c49e7c');
      this.hemiLight.intensity = 0.42;
      this.sunLight.color.set('#ffbe82');
      this.sunLight.intensity = 0.95;
      this.warmLights.forEach((l) => (l.intensity = 2.1));
      this.bulbMats.forEach((m) => (m.emissiveIntensity = 1.6));
      this.sunbeams.forEach((b) => (b.visible = false));
    }
  }

  getMood(): LightingMood {
    return this.mood;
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
      parent.add(makeBox(scale * 0.7, scale * 0.7, scale * 0.7, f?.skin[0] ?? '#e68c8c', { y: scale * 0.35 }));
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
    return `cup:${item.sim.colors.join(',')}:${item.overblended}`;
  }

  private populateItemMesh(parent: THREE.Group, item: HoldItem | null): void {
    this.clearGroup(parent);
    if (!item) return;

    if (item.kind === 'whole_fruit') {
      void this.attachFruitGlb(parent, item.fruitId, 0.56);
      if (item.rinsed) {
        const drop = new THREE.Mesh(SPH_GEO, new THREE.MeshStandardMaterial({ color: '#9de3f5', roughness: 0.15 }));
        drop.scale.setScalar(0.12);
        drop.position.set(0.2, 0.5, 0.16);
        parent.add(drop);
      }
      return;
    }

    if (item.kind === 'chopped_fruit') {
      const f = this.fruitMap.get(item.fruitId);
      const pal = f?.flesh ?? ['#f0a58b', '#f5c0a8', '#e08970'];
      parent.add(makeCyl(0.26, 0.06, '#faf5ec', { y: 0.03 }));
      const coords: Array<[number, number, number]> = [
        [-0.1, 0.12, -0.07],
        [0.1, 0.12, -0.06],
        [-0.08, 0.12, 0.09],
        [0.1, 0.12, 0.09],
        [0, 0.22, 0.01],
      ];
      coords.forEach(([x, y, z], i) => {
        parent.add(makeBox(0.13, 0.13, 0.13, pal[i % pal.length], { x, y, z, roughness: 0.6 }));
      });
      return;
    }

    if (item.kind === 'base_pitcher') {
      const base = BASE_LIQUIDS[item.baseId];
      parent.add(makeCyl(0.16, 0.42, '#fffcf6', { y: 0.21 }));
      parent.add(makeCyl(0.17, 0.15, base.color, { y: 0.24 }));
      parent.add(makeCyl(0.08, 0.09, '#d8bc95', { y: 0.45 }));
      return;
    }

    if (item.kind === 'cup_empty') {
      parent.add(makeCyl(0.15, 0.44, '#e6f5f7', { y: 0.22, transparent: true, opacity: 0.48, roughness: 0.1 }));
      parent.add(makeCyl(0.155, 0.03, '#ffffff', { y: 0.44 }));
      return;
    }

    if (item.kind === 'cup_filled') {
      const cols = item.sim.colors;
      // Layered pastel milkshake glass + frothy dome + striped straw + fruit garnish!
      parent.add(makeCyl(0.165, 0.46, '#e6f5f7', { y: 0.23, transparent: true, opacity: 0.3, roughness: 0.1 }));
      for (let i = 0; i < 4; i++) {
        parent.add(makeCyl(0.145, 0.095, cols[i % cols.length], { y: 0.08 + i * 0.095, roughness: 0.5 }));
      }
      // Fluffy cream/froth dome
      const dome = new THREE.Mesh(SPH_GEO, new THREE.MeshStandardMaterial({ color: '#fffdf7', roughness: 0.8 }));
      dome.scale.set(0.28, 0.14, 0.28);
      dome.position.set(0, 0.47, 0);
      parent.add(dome);
      // Striped pink straw
      const straw = makeCyl(0.022, 0.28, '#e88b88', { x: 0.06, y: 0.56, z: -0.04 });
      straw.rotation.z = -0.18;
      parent.add(straw);
      // Garnish
      parent.add(makeBox(0.1, 0.1, 0.1, item.sim.garnishColor, { x: -0.07, y: 0.54, z: 0.06 }));
    }
  }

  private spawnParticles(wx: number, wy: number, wz: number, color: string, count: number, burstSpeed = 2.4): void {
    for (let i = 0; i < count; i++) {
      const angle = Math.random() * Math.PI * 2;
      const spd = burstSpeed * (0.4 + Math.random() * 0.85);
      const mesh = makeBox(0.085, 0.085, 0.085, color, { x: wx, y: wy, z: wz, roughness: 0.55 });
      this.particleGroup.add(mesh);
      this.particles.push({
        mesh,
        vx: Math.cos(angle) * spd,
        vy: 1.7 + Math.random() * 2.3,
        vz: Math.sin(angle) * spd,
        life: 0,
        maxLife: 0.45 + Math.random() * 0.35,
        gravity: 8.8,
      });
    }
  }

  consumeEvents(events: KitchenEvent[]): void {
    for (const ev of events) {
      if (ev.shake) this.shakeIntensity = Math.max(this.shakeIntensity, ev.shake);
      const [wx, wz] = gridToWorld(ev.x, ev.z);
      if (ev.type === 'chop' || ev.type === 'chop_done') {
        this.spawnParticles(wx, 1.12, wz, ev.color ?? '#f2a28c', ev.type === 'chop_done' ? 14 : 7, 2.5);
      } else if (ev.type === 'rinse_done') {
        this.spawnParticles(wx, 1.08, wz, '#96dff2', 12, 2.2);
      } else if (ev.type === 'dash') {
        this.spawnParticles(wx, 0.16, wz, '#f6efe4', 7, 1.3);
      } else if (ev.type === 'serve_ok') {
        this.bellBounce = 1;
        this.spawnParticles(wx, 1.25, wz, ev.color ?? '#f2b8b5', 16, 3.3);
        this.spawnParticles(wx, 1.25, wz, '#f5d07a', 12, 3.0);
        this.spawnParticles(wx, 1.25, wz, '#8cb87a', 10, 2.6);
      } else if (ev.type === 'blend_warn') {
        this.spawnParticles(wx, 1.85, wz, '#e67e6a', 12, 2.0);
      } else if (ev.type === 'pour_cup' || ev.type === 'land') {
        this.spawnParticles(wx, 1.22, wz, ev.color ?? '#f8f2e4', 8, 1.9);
      }
    }
  }

  render(state: KitchenGameState, dt: number, nowSec: number): void {
    this.syncCrates(state.crateFruits);

    // 1. Chef locomotion, squash-and-stretch bounce, turn lean!
    const [cx, cz] = gridToWorld(state.chef.x, state.chef.z);
    const speedMag = Math.hypot(state.chef.vx, state.chef.vz);
    const moving = speedMag > 0.2;
    const bob = moving ? Math.abs(Math.sin(state.chef.walkCycle)) * 0.085 : Math.sin(nowSec * 2.6) * 0.014;
    this.chefGroup.position.set(cx, 0, cz);
    this.chefBody.position.y = bob;
    this.chefBody.rotation.y = state.chef.facing;
    this.chefBody.rotation.x = state.chef.dashTimer > 0 ? 0.22 : moving ? 0.07 : 0;

    const bounce = state.chef.actionBounce;
    const sy = 1 + Math.sin(bounce * Math.PI) * 0.14;
    const sxz = 1 - Math.sin(bounce * Math.PI) * 0.07;
    this.chefBody.scale.set(sxz, sy, sxz);

    this.chefHat.rotation.x = moving ? -0.14 + Math.sin(state.chef.walkCycle) * 0.12 : 0;

    const swing = moving ? Math.sin(state.chef.walkCycle) * 0.48 : 0;
    this.chefLeftLeg.rotation.x = swing;
    this.chefRightLeg.rotation.x = -swing;
    const holdLift = state.chef.holding ? -1.12 : 0;
    this.chefLeftArm.rotation.x = state.chef.holding ? holdLift : -swing * 0.72;
    this.chefRightArm.rotation.x = state.chef.holding ? holdLift : swing * 0.72;

    const holdSig = this.itemSignature(state.chef.holding);
    if (holdSig !== this.lastChefHoldSig) {
      this.lastChefHoldSig = holdSig;
      this.populateItemMesh(this.chefHoldAnchor, state.chef.holding);
    }

    // 2. Facing 4-corner bracket highlight
    const facingTile = getFacingTile(state);
    if (facingTile) {
      const [fx, fz] = gridToWorld(facingTile.x + 0.5, facingTile.z + 0.5);
      this.highlightGroup.position.set(fx, 0.92 + Math.sin(nowSec * 6) * 0.015, fz);
      this.highlightGroup.visible = true;
    } else {
      this.highlightGroup.visible = false;
    }

    // Click-to-move waypoint ring
    if (state.chef.path.length > 0) {
      const dest = state.chef.path[state.chef.path.length - 1];
      const [wx, wz] = gridToWorld(dest.x, dest.z);
      this.waypointRing.position.set(wx, 0.02, wz);
      const pulse = 0.5 + Math.sin(nowSec * 9) * 0.1;
      this.waypointRing.scale.set(pulse, 0.02, pulse);
      this.waypointRing.visible = true;
    } else {
      this.waypointRing.visible = false;
    }

    // 3. Crate gentle hero rotation
    this.crateAnchors.forEach((a, idx) => {
      if (a) {
        a.rotation.y = nowSec * 0.55 + idx * 0.9;
        a.position.y = 1.03 + Math.sin(nowSec * 2 + idx) * 0.025;
      }
    });

    // 4. Sync tiles, pop springs, water faucet stream, knives & blenders
    let anyRinsing = false;
    for (const tile of state.tiles) {
      const key = `${tile.x},${tile.z}`;
      const holder = this.tileItemAnchors.get(key);
      if (holder) {
        const sig = this.itemSignature(tile.item);
        if (sig !== holder.sig) {
          holder.sig = sig;
          this.populateItemMesh(holder.group, tile.item);
        }
        const pop = tile.popTimer ?? 0;
        const sc = 1 + Math.sin(pop * Math.PI) * 0.22;
        holder.group.scale.set(sc, 1 + Math.sin(pop * Math.PI) * 0.16, sc);

        if (tile.kind === 'sink' && tile.item?.kind === 'whole_fruit' && !tile.item.rinsed) {
          anyRinsing = true;
          holder.group.rotation.y = nowSec * 5;
          if (Math.random() < 0.25) {
            const [sx, sz] = gridToWorld(tile.x + 0.5, tile.z + 0.5);
            this.spawnParticles(sx, 0.96, sz, '#a3e4f5', 1, 1.0);
          }
        } else {
          holder.group.rotation.y = 0;
        }
      }

      const knife = this.chopKnives.get(key);
      if (knife) {
        const isChopping = state.chef.choppingTileKey === key || (tile.popTimer ?? 0) > 0.25;
        knife.position.y = isChopping ? 1.08 + Math.abs(Math.sin(nowSec * 24)) * 0.24 : 1.01;
        knife.position.x = isChopping ? 0.02 : 0.3;
        knife.rotation.x = isChopping ? Math.sin(nowSec * 24) * 0.35 : 0;
      }

      if (tile.kind === 'blender' && tile.blender) {
        const vis = this.blenderVisuals.get(key);
        const b = tile.blender;
        if (vis) {
          const hasContents = b.fruits.length > 0 || b.base !== null;
          vis.liquid.visible = hasContents && (b.base !== null || b.blendProgress > 12);
          vis.chunks.visible = b.fruits.length > 0 && b.blendProgress < 65;

          if (b.fruits.length > 0) {
            const mix = simulateMix(this.atlas, buildBlenderMixConfig(b));
            vis.chunkMats.forEach((cm, ci) => {
              const pal = mix.chunkPalettes[ci % mix.chunkPalettes.length];
              cm.color.set(pal[ci % pal.length]);
            });
            const fillH = Math.min(0.46, 0.14 + b.fruits.length * 0.09 + (b.base ? 0.1 : 0));
            vis.liquid.scale.set(0.38, fillH, 0.38);
            vis.liquid.position.y = 0.04 + fillH / 2;
            vis.liquidMat.color.set(b.blendProgress > 15 ? mix.colors[1] : mix.chunkPalettes[0][0]);
            vis.foam.visible = b.blendProgress >= 72;
            vis.foam.position.y = 0.06 + fillH;
          } else if (b.base) {
            vis.liquid.scale.set(0.38, 0.18, 0.38);
            vis.liquid.position.y = 0.13;
            vis.liquidMat.color.set(BASE_LIQUIDS[b.base].color);
            vis.foam.visible = false;
          } else {
            vis.foam.visible = false;
          }

          vis.lid.position.y = b.running ? 0.61 : 0.72;
          if (b.running) {
            const amp = b.blendProgress > 90 ? 0.04 : 0.018;
            vis.jar.position.x = Math.sin(nowSec * 52) * amp;
            vis.jar.position.z = Math.cos(nowSec * 47) * amp;
            vis.blades.rotation.y = nowSec * 28;
            vis.chunks.rotation.y = nowSec * 14;
            vis.liquid.rotation.y = nowSec * 12;
            if (b.blendProgress > 90 && Math.random() < 0.28) {
              const [bx, bz] = gridToWorld(tile.x + 0.5, tile.z + 0.5);
              this.spawnParticles(bx, 1.65, bz, b.overblended ? '#e06c58' : '#fff8ec', 1, 0.9);
            }
          } else {
            vis.jar.position.x = 0;
            vis.jar.position.z = 0;
          }

          const ledHex = b.overblended
            ? '#e05a4d'
            : b.running
              ? b.blendProgress > 88
                ? '#f0ae4c'
                : '#72bf6a'
              : b.blendProgress >= 15
                ? '#6bb5d8'
                : '#a9c2a4';
          vis.ledMat.color.set(ledHex);
          vis.ledMat.emissive.set(ledHex);
        }
      }
    }

    if (this.sinkWaterStream) {
      this.sinkWaterStream.visible = anyRinsing;
      if (anyRinsing) {
        const s = 0.08 + Math.sin(nowSec * 30) * 0.015;
        this.sinkWaterStream.scale.set(s, 0.46, s);
      }
    }

    // 5. Render Parabolic Flying Projectiles!
    const activeProjIds = new Set(state.projectiles.map((p) => p.id));
    for (const [id, mesh] of this.projectileMeshes) {
      if (!activeProjIds.has(id)) {
        this.dynamicGroup.remove(mesh);
        this.projectileMeshes.delete(id);
      }
    }
    for (const p of state.projectiles) {
      let g = this.projectileMeshes.get(p.id);
      if (!g) {
        g = new THREE.Group();
        this.populateItemMesh(g, p.item);
        this.dynamicGroup.add(g);
        this.projectileMeshes.set(p.id, g);
      }
      const u = Math.min(1, p.elapsed / p.duration);
      const [sx, sz] = gridToWorld(p.startX, p.startZ);
      const [tx, tz] = gridToWorld(p.targetX, p.targetZ);
      g.position.set(sx + (tx - sx) * u, 0.95 + Math.sin(u * Math.PI) * 1.45, sz + (tz - sz) * u);
      g.rotation.y = u * Math.PI * 2.5;
    }

    // 6. Render Served Cups gliding down the Serving Pass conveyor + bell bounce!
    const activeServedIds = new Set(state.servedCups.map((s) => s.id));
    for (const [id, mesh] of this.servedMeshes) {
      if (!activeServedIds.has(id)) {
        this.dynamicGroup.remove(mesh);
        this.servedMeshes.delete(id);
      }
    }
    for (const sc of state.servedCups) {
      let g = this.servedMeshes.get(sc.id);
      if (!g) {
        g = new THREE.Group();
        this.populateItemMesh(g, sc.item);
        this.dynamicGroup.add(g);
        this.servedMeshes.set(sc.id, g);
      }
      const [wx, wz] = gridToWorld(sc.x, sc.z);
      g.position.set(wx, 0.94, wz + sc.progress * 1.15);
      const fade = sc.progress > 0.7 ? 1 - (sc.progress - 0.7) / 0.3 : 1;
      g.scale.setScalar(Math.max(0.01, fade));
    }

    // Scroll conveyor slats subtly toward outdoor terrace
    this.passSlats.forEach((slat, i) => {
      const offset = ((nowSec * 0.45 + (i % 4) * 0.25) % 1) - 0.5;
      slat.position.z = offset * 0.86;
    });

    if (this.passBell) {
      if (this.bellBounce > 0.01) {
        this.bellBounce = Math.max(0, this.bellBounce - dt * 4.5);
        const s = 1 + Math.sin(this.bellBounce * Math.PI * 3) * 0.16 * this.bellBounce;
        this.passBell.scale.set(s, s, s);
      } else {
        this.passBell.scale.setScalar(1);
      }
    }

    // 7. Particles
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
      p.mesh.position.y = Math.max(0.06, p.mesh.position.y + p.vy * dt);
      p.mesh.position.z += p.vz * dt;
      p.mesh.rotation.x += dt * 7;
      p.mesh.rotation.y += dt * 5;
      const s = 0.09 * (1 - p.life / p.maxLife);
      p.mesh.scale.setScalar(Math.max(0.005, s));
    }

    // 8. Architectural Isometric Camera + Micro-Shake Juice
    if (this.shakeIntensity > 0.002) {
      this.shakeIntensity = Math.max(0, this.shakeIntensity - dt * 1.4);
    } else {
      this.shakeIntensity = 0;
    }
    const sx = (Math.random() - 0.5) * this.shakeIntensity;
    const syShake = (Math.random() - 0.5) * this.shakeIntensity;

    const targetX = cx * 0.22;
    const targetZ = cz * 0.16 + 0.15;
    const baseDist = (this.width / Math.max(1, this.height) < 1.1 ? 23.5 : 19.6) * this.camZoom;
    const az = this.camOrbit;
    this.camera.position.set(
      targetX + Math.sin(az) * baseDist * 0.72 + sx,
      14.2 * this.camZoom + syShake,
      targetZ + Math.cos(az) * baseDist * 0.72,
    );
    this.camera.lookAt(targetX, 0.5, targetZ);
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

  adjustZoom(delta: number): void {
    this.camZoom = Math.max(0.75, Math.min(1.28, this.camZoom + delta));
  }

  setOrbit(delta: number): void {
    this.camOrbit = Math.max(-0.55, Math.min(0.55, delta));
  }

  resize(): void {
    const rect = this.host.getBoundingClientRect();
    this.width = Math.max(1, Math.floor(rect.width));
    this.height = Math.max(1, Math.floor(rect.height));
    this.camera.aspect = this.width / this.height;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(this.width, this.height, false);
  }
}
