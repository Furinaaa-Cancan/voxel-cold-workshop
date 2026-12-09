import { KnifeBench } from './knifeBench.js';
import { displayPlate, releaseCuts } from './cutFruitMesh.js';
import * as THREE from 'three';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import { loadNormalizedFruitModel } from '../catalog/atlas.ts';
import {
  GRID_H,
  GRID_W,
  buildBlenderMixConfig,
  getFacingTile,
  getGroundHeight,
  getWorldColliders,
  setDynamicColliders,
  setWorldColliders,
  type HoldItem,
  type KitchenEvent,
  type KitchenGameState,
  type KitchenTile,
} from '../game/kitchenSim.ts';
import { BASE_LIQUIDS, simulateMix } from '../simulation/engine.ts';
import type { AtlasIndex, BaseLiquidId, SimulationResult } from '../types.ts';
import { buildCoolCornerArchitecture } from './voxelArchitecture.ts';
import { LivingNeighborhood, type WorldInteractiveSpot } from './livingWorld.ts';
import {
  VOXEL_GLASS_MAT,
  VOXEL_GLOW_MAT,
  VOXEL_PALETTES as P,
  VOXEL_SOLID_MAT,
  VoxelLattice,
} from './voxelEngine.ts';
import {
  buildVoxelBlenderStation,
  buildVoxelChef,
  buildVoxelChopStation,
  buildVoxelCounter,
  buildVoxelCrateStation,
  buildVoxelCupStation,
  buildVoxelDispenserStation,
  buildVoxelPassStation,
  buildVoxelSinkStation,
  buildVoxelTrashStation,
  type VoxelChefRig,
} from './voxelKitchenProps.ts';
import { buildCoolCornerStreetWorld } from './voxelStreet.ts';

export type LightingMood = 'day' | 'golden' | 'twilight';
export type CameraMode = 'iso' | 'third' | 'first';

interface Particle {
  active: boolean;
  mesh: THREE.Mesh;
  mat: THREE.MeshStandardMaterial;
  vx: number;
  vy: number;
  vz: number;
  life: number;
  maxLife: number;
  gravity: number;
  baseScale: number;
}

interface BlenderVisual {
  root: THREE.Group;
  jar: THREE.Group;
  blades: THREE.Group;
  chunks: THREE.Group;
  servedPieces?: import('../game/fruitCuts.js').Piece[];
  liquid: THREE.Mesh;
  liquidMat: THREE.MeshStandardMaterial;
  foam: THREE.Mesh;
  lid: THREE.Group;
  ledMat: THREE.MeshStandardMaterial;
  lastMixSig?: string;
  cachedMix?: SimulationResult;
}

const BOX_GEO = new THREE.BoxGeometry(1, 1, 1);

function createSkyTexture(mood: LightingMood): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 512;
  c.height = 256;
  const ctx = c.getContext('2d')!;
  const grad = ctx.createLinearGradient(0, 0, 0, 256);
  if (mood === 'day') {
    grad.addColorStop(0.0, '#96cae8');
    grad.addColorStop(0.32, '#c8e6f4');
    grad.addColorStop(0.50, '#eef5f4');
    grad.addColorStop(0.62, '#faf2e4');
    grad.addColorStop(1.0, '#e8dfd2');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, 512, 256);
  } else if (mood === 'twilight') {
    // 19:15 Deep Blue-Hour Twilight with subtle twinkling zenith stars & rose horizon!
    grad.addColorStop(0.0, '#121833');
    grad.addColorStop(0.22, '#222b52');
    grad.addColorStop(0.42, '#4a436e');
    grad.addColorStop(0.56, '#8e5768');
    grad.addColorStop(0.66, '#c77c6e');
    grad.addColorStop(0.80, '#6a4b5d');
    grad.addColorStop(1.0, '#2a2233');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, 512, 256);
    for (let i = 0; i < 42; i++) {
      const sx = (i * 97 + 19) % 512;
      const sy = 12 + ((i * 53) % 78);
      ctx.fillStyle = i % 3 === 0 ? 'rgba(255, 244, 214, 0.85)' : 'rgba(220, 232, 255, 0.6)';
      ctx.fillRect(sx, sy, i % 5 === 0 ? 2 : 1.4, i % 5 === 0 ? 2 : 1.4);
    }
  } else {
    // Makoto Shinkai / Firewatch Golden-Hour Sunset Sky!
    grad.addColorStop(0.0, '#1e2b4d');
    grad.addColorStop(0.18, '#464572');
    grad.addColorStop(0.33, '#a45e73');
    grad.addColorStop(0.45, '#e88d67');
    grad.addColorStop(0.53, '#ffbe7d');
    grad.addColorStop(0.59, '#ffe6b8');
    grad.addColorStop(0.72, '#d89a7c');
    grad.addColorStop(1.0, '#a6766a');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, 512, 256);

    // Subtle painted backlit sunset cirrus cloud ribbons across the twilight horizon
    for (let i = 0; i < 16; i++) {
      const cx = ((i * 73) % 512);
      const cy = 84 + (i % 5) * 11;
      const rw = 52 + (i % 4) * 28;
      const rh = 4 + (i % 3) * 3;
      const g = ctx.createRadialGradient(cx, cy, 1, cx, cy, rw);
      g.addColorStop(0, i % 2 === 0 ? 'rgba(255, 218, 168, 0.34)' : 'rgba(255, 166, 134, 0.24)');
      g.addColorStop(1, 'rgba(255, 175, 130, 0)');
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.ellipse(cx, cy, rw, rh, 0, 0, Math.PI * 2);
      ctx.fill();
    }
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function createRadialGlowTexture(innerHex: string, midHex: string): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 256;
  const ctx = c.getContext('2d')!;
  const g = ctx.createRadialGradient(128, 128, 4, 128, 128, 126);
  g.addColorStop(0, innerHex);
  g.addColorStop(0.28, midHex);
  g.addColorStop(0.65, 'rgba(255, 168, 102, 0.12)');
  g.addColorStop(1, 'rgba(255, 140, 82, 0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 256, 256);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function makeVoxelCube(
  w: number,
  h: number,
  d: number,
  color: string,
  opts?: {
    x?: number;
    y?: number;
    z?: number;
    roughness?: number;
    transparent?: boolean;
    opacity?: number;
    castShadow?: boolean;
    emissive?: string;
    emissiveIntensity?: number;
  },
): THREE.Mesh {
  const mat = new THREE.MeshStandardMaterial({
    color,
    roughness: opts?.roughness ?? 0.94,
    metalness: 0.0,
    transparent: opts?.transparent ?? false,
    opacity: opts?.opacity ?? 1,
    emissive: opts?.emissive ? new THREE.Color(opts.emissive) : undefined,
    emissiveIntensity: opts?.emissiveIntensity ?? 0,
  });
  const m = new THREE.Mesh(BOX_GEO, mat);
  m.scale.set(w, h, d);
  m.position.set(opts?.x ?? 0, opts?.y ?? 0, opts?.z ?? 0);
  m.castShadow = opts?.castShadow ?? !opts?.transparent;
  m.receiveShadow = true;
  return m;
}

export function gridToWorld(gx: number, gz: number): [number, number] {
  return [gx - GRID_W / 2, gz - GRID_H / 2];
}

export class KitchenScene {
  private host: HTMLElement;
  private atlas: AtlasIndex;
  private fruitMap: Map<string, { flesh: string[]; skin: string[] }>;

  private renderer: THREE.WebGLRenderer;
  private composer: EffectComposer;
  private bloomPass: UnrealBloomPass;
  private scene: THREE.Scene;
  private camera: THREE.PerspectiveCamera;
  private raycaster = new THREE.Raycaster();

  private ambientLight: THREE.AmbientLight;
  private hemiLight: THREE.HemisphereLight;
  private sunLight: THREE.DirectionalLight;
  private fillLight: THREE.DirectionalLight;
  private interiorLanternLight: THREE.PointLight;
  private warmLights: THREE.PointLight[] = [];
  private sunbeams: THREE.Mesh[] = [];
  private sunsetGroup = new THREE.Group();
  private fullRoofGroup: THREE.Group | null = null;
  private living: LivingNeighborhood;
  private skyMat: THREE.MeshBasicMaterial;
  private skyDayTex: THREE.CanvasTexture;
  private skyDuskTex: THREE.CanvasTexture;
  private skyTwilightTex: THREE.CanvasTexture;
  private swayNodes: THREE.Object3D[] = [];
  private treeRustles: number[] = [];
  private duskWindowMat: THREE.MeshStandardMaterial | null = null;
  private duskGroundGlows: THREE.Group | null = null;
  private landRing!: THREE.Mesh;
  private landRingMat!: THREE.MeshBasicMaterial;
  private landRingLife = 0;
  private galleryGroup = new THREE.Group();
  private throwArcGroup = new THREE.Group();
  private throwArcBeads: THREE.Mesh[] = [];
  private throwArcRing: THREE.Mesh;
  private showThrowPreview = false;
  private mood: LightingMood = 'golden';
  private timeOfDay = 0.74; // 0 = Noon/Afternoon, 0.74 = 17:45 Golden Sunset (Default), 1.0 = 19:15 Blue-Hour Twilight

  private chefRig: VoxelChefRig;
  private fpHandAnchor: THREE.Group;
  private lastChefHoldSig = '';

  private highlightGroup: THREE.Group;
  private hoverGroup: THREE.Group;
  private waypointRing: THREE.Mesh;
  private stationHitboxes: THREE.Mesh[] = [];
  private crateAnchors: THREE.Group[] = [];
  private crateLoadedIds: string[] = ['', '', '', ''];
  private benches = new Map<string, KnifeBench>();
  private workingBench: KnifeBench | null = null;
  private tileItemAnchors = new Map<string, { group: THREE.Group; sig: string }>();
  private sinkWaterStream: THREE.Mesh | null = null;
  private blenderVisuals = new Map<string, BlenderVisual>();
  private passSlats: THREE.Mesh[] = [];
  private passBell: THREE.Group | null = null;
  private bellBounce = 0;

  private projectileMeshes = new Map<string, THREE.Group>();
  private servedMeshes = new Map<string, THREE.Group>();
  private particlePool: Particle[] = [];
  private particleCursor = 0;
  private particleGroup = new THREE.Group();
  private dynamicGroup = new THREE.Group();

  // Pre-allocated scratch objects to guarantee zero per-frame heap allocations!
  private readonly tmpDesiredPos = new THREE.Vector3();
  private readonly tmpDesiredTarget = new THREE.Vector3();
  private readonly tmpProjVec = new THREE.Vector3();
  private readonly tmpNdc = new THREE.Vector2();
  private readonly tmpFloorHit = new THREE.Vector3();
  private readonly tmpFloorPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);

  private width = 1;
  private height = 1;
  // Unrestricted 360-degree camera state across Iso / Third-Person / First-Person!
  private cameraMode: CameraMode = 'iso';
  // camYaw = direction camera is looking in radians (Math.PI = looking North -Z, matching chef.facing!)
  private camYaw = Math.PI - 0.26;
  private targetCamYaw = Math.PI - 0.26;
  private camPitch = 0.64; // iso/third elevation angle above horizon
  private targetCamPitch = 0.64;
  private fpPitch = -0.10; // first-person look up/down pitch
  private targetFpPitch = -0.10;
  private camZoom = 1.02;
  private targetCamZoom = 1.02;
  private thirdDist = 4.6;
  private targetThirdDist = 4.6;
  private smoothThirdDist = 4.6;
  private manualRoofOverride: boolean | null = null;
  private chefShadow!: THREE.Mesh;
  private chefShadowMat!: THREE.MeshBasicMaterial;
  private curCamPos = new THREE.Vector3(-4, 14, 17);
  private curCamTarget = new THREE.Vector3(0.5, 0.75, 0.15);
  private camInitialized = false;
  private shakeIntensity = 0;
  private titleShowcase = false;
  private titleParallaxX = 0;
  private titleParallaxY = 0;

  constructor(host: HTMLElement, atlas: AtlasIndex) {
    this.host = host;
    this.atlas = atlas;
    this.fruitMap = new Map(atlas.fruits.map((f) => [f.id, { flesh: f.flesh, skin: f.skin }]));

    this.renderer = new THREE.WebGLRenderer({ antialias: true, alpha: false, preserveDrawingBuffer: true });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.06;
    this.host.appendChild(this.renderer.domElement);

    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color('#df9d7e');
    this.scene.fog = new THREE.Fog('#e4a686', 44, 112);

    // Procedural atmospheric gradient sky dome (Daylight / Golden-Hour Sunset / Blue-Hour Twilight!)
    this.skyDayTex = createSkyTexture('day');
    this.skyDuskTex = createSkyTexture('golden');
    this.skyTwilightTex = createSkyTexture('twilight');
    this.skyMat = new THREE.MeshBasicMaterial({
      map: this.skyDuskTex,
      side: THREE.DoubleSide,
      depthWrite: false,
      fog: false,
    });
    const skyDome = new THREE.Mesh(new THREE.SphereGeometry(96, 32, 20), this.skyMat);
    skyDome.name = 'cool_corner_sky_dome';
    this.scene.add(skyDome);

    // ---- GLOWING GOLDEN-HOUR SETTING SUN DISC, VOLUMETRIC HALO & SLANTING GOD RAYS ----
    const sunCoreMat = new THREE.MeshBasicMaterial({
      color: '#fff9e6',
      fog: false,
    });
    const sunCore = new THREE.Mesh(new THREE.SphereGeometry(3.2, 20, 14), sunCoreMat);
    sunCore.position.set(25, 13.8, -38);
    this.sunsetGroup.add(sunCore);

    const haloTex = createRadialGlowTexture('rgba(255, 246, 214, 0.92)', 'rgba(255, 186, 118, 0.44)');
    const haloMat = new THREE.MeshBasicMaterial({
      map: haloTex,
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      side: THREE.DoubleSide,
      fog: false,
    });
    const sunHalo = new THREE.Mesh(new THREE.PlaneGeometry(34, 34), haloMat);
    sunHalo.position.set(24.5, 13.6, -37.2);
    sunHalo.lookAt(-13, 5, 14);
    this.sunsetGroup.add(sunHalo);

    // Soft diagonal golden-hour god-ray light shafts streaming across the street corner
    const rayTex = createRadialGlowTexture('rgba(255, 204, 138, 0.16)', 'rgba(255, 162, 102, 0.06)');
    const rayMat = new THREE.MeshBasicMaterial({
      map: rayTex,
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      side: THREE.DoubleSide,
      fog: false,
    });
    for (const [rx, ry, rz, rw, rh] of [
      [8, 7.5, -10, 18, 28],
      [-2, 6.2, -3, 16, 26],
      [-10, 5.5, 5, 15, 24],
    ] as Array<[number, number, number, number, number]>) {
      const ray = new THREE.Mesh(new THREE.PlaneGeometry(rw, rh), rayMat);
      ray.position.set(rx, ry, rz);
      ray.rotation.set(0.32, -0.74, -0.44);
      this.sunsetGroup.add(ray);
    }
    this.scene.add(this.sunsetGroup);

    this.camera = new THREE.PerspectiveCamera(35, 1, 0.12, 180);
    this.scene.add(this.camera);

    // Real Three.js HDR Post-Processing Composer with WebGL2 4x Hardware MSAA + Cinematic UnrealBloomPass!
    if (this.renderer.capabilities?.isWebGL2) {
      const msaaSamples = Math.min(4, this.renderer.capabilities.maxSamples ?? 4);
      const hdrTarget = new THREE.WebGLRenderTarget(1, 1, {
        type: THREE.HalfFloatType,
        samples: msaaSamples,
      });
      this.composer = new EffectComposer(this.renderer, hdrTarget);
    } else {
      this.composer = new EffectComposer(this.renderer);
    }
    this.composer.addPass(new RenderPass(this.scene, this.camera));
    this.bloomPass = new UnrealBloomPass(new THREE.Vector2(1, 1), 0.36, 0.68, 0.80);
    this.composer.addPass(this.bloomPass);
    this.composer.addPass(new OutputPass());

    // First-person held-item hand viewmodel attached to camera
    this.fpHandAnchor = new THREE.Group();
    this.fpHandAnchor.position.set(0.36, -0.34, -0.72);
    this.fpHandAnchor.scale.setScalar(0.68);
    this.fpHandAnchor.visible = false;
    this.camera.add(this.fpHandAnchor);

    // ---- CRISP WARM DAYLIGHT LIGHTING (NO PLASTIC GLARE, RICH SOFT VOXEL SHADOWS) ----
    this.ambientLight = new THREE.AmbientLight('#fffaf2', 0.34);
    this.scene.add(this.ambientLight);

    this.hemiLight = new THREE.HemisphereLight('#fffbf3', '#d5e2de', 0.72);
    this.scene.add(this.hemiLight);

    this.sunLight = new THREE.DirectionalLight('#fff8eb', 1.18);
    this.sunLight.position.set(-14, 24, 16);
    this.sunLight.castShadow = true;
    this.sunLight.shadow.mapSize.set(2048, 2048);
    this.sunLight.shadow.camera.left = -24;
    this.sunLight.shadow.camera.right = 24;
    this.sunLight.shadow.camera.top = 24;
    this.sunLight.shadow.camera.bottom = -22;
    this.sunLight.shadow.camera.near = 2;
    this.sunLight.shadow.camera.far = 76;
    this.sunLight.shadow.bias = -0.0002;
    this.sunLight.shadow.normalBias = 0.025;
    this.scene.add(this.sunLight);

    this.fillLight = new THREE.DirectionalLight('#b7c8f5', 0.34);
    this.fillLight.position.set(-16, 12, 14);
    this.scene.add(this.fillLight);

    // Cozy amber jewel-box interior lantern light making COOL CORNER glow warmly at sunset!
    this.interiorLanternLight = new THREE.PointLight('#ffc878', 2.8, 17, 1.35);
    this.interiorLanternLight.position.set(0.2, 2.55, 0.4);
    this.scene.add(this.interiorLanternLight);

    // ---- BUILD THE COMPLETE FINE-VOXEL COOL CORNER WORLD + REGISTER SOLID COLLIDERS ----
    const arch = buildCoolCornerArchitecture(GRID_W, GRID_H);
    this.scene.add(arch.group);
    this.fullRoofGroup = arch.fullRoofGroup;
    this.warmLights.push(...arch.interiorLights);
    this.sunbeams.push(...arch.sunbeams);

    const street = buildCoolCornerStreetWorld(
      arch.bounds.minX,
      arch.bounds.maxX,
      arch.bounds.minZ,
      arch.bounds.maxZ,
    );
    this.scene.add(street.group);
    this.warmLights.push(...street.streetLights);
    this.swayNodes.push(...street.swayNodes);
    this.treeRustles = this.swayNodes.map(() => 0);
    this.duskWindowMat = street.duskWindowMat;
    this.duskGroundGlows = street.duskGroundGlows;
    setWorldColliders([...arch.colliders, ...street.colliders]);

    this.living = new LivingNeighborhood();
    this.scene.add(this.living.group);

    // Physical 3D "My Signature Creations" trophy display group along West sunlit window bar!
    this.galleryGroup.name = 'signature_gallery_cups';
    this.scene.add(this.galleryGroup);

    // 3D Parabolic Throw Aim Arc Preview (10 floating voxel beads + target lock-on ring!)
    for (let i = 0; i < 10; i++) {
      const bead = makeVoxelCube(0.11, 0.11, 0.11, '#79a87c', {
        transparent: true,
        opacity: 0.85,
        castShadow: false,
      });
      this.throwArcGroup.add(bead);
      this.throwArcBeads.push(bead);
    }
    this.throwArcRing = makeVoxelCube(0.76, 0.04, 0.76, '#79a87c', {
      transparent: true,
      opacity: 0.45,
      castShadow: false,
    });
    this.throwArcGroup.add(this.throwArcRing);
    this.throwArcGroup.visible = false;
    this.scene.add(this.throwArcGroup);

    // Subtle matte voxel corner brackets for facing & hover feedback
    this.highlightGroup = this.createBracketHighlight('#79a87c', 0.88);
    this.highlightGroup.visible = false;
    this.scene.add(this.highlightGroup);

    this.hoverGroup = this.createBracketHighlight('#e59890', 0.72);
    this.hoverGroup.visible = false;
    this.scene.add(this.hoverGroup);

    this.waypointRing = makeVoxelCube(0.46, 0.03, 0.46, '#90b992', {
      transparent: true,
      opacity: 0.48,
      castShadow: false,
    });
    this.waypointRing.visible = false;
    this.scene.add(this.waypointRing);

    // Fine-voxel chef character + grounded dynamic contact shadow disc!
    this.chefRig = buildVoxelChef();
    this.chefShadowMat = new THREE.MeshBasicMaterial({
      color: '#1b2620',
      transparent: true,
      opacity: 0.24,
      depthWrite: false,
    });
    const shadowGeo = new THREE.CylinderGeometry(0.34, 0.34, 0.012, 16);
    this.chefShadow = new THREE.Mesh(shadowGeo, this.chefShadowMat);
    this.chefShadow.position.set(0, 0.015, 0);
    this.scene.add(this.chefShadow);

    // Subtle expanding pale-gold ground ring on jump landing
    this.landRingMat = new THREE.MeshBasicMaterial({
      color: '#fff2d8',
      transparent: true,
      opacity: 0,
      depthWrite: false,
    });
    this.landRing = new THREE.Mesh(new THREE.CylinderGeometry(0.42, 0.42, 0.01, 20), this.landRingMat);
    this.landRing.visible = false;
    this.scene.add(this.landRing);

    this.scene.add(this.chefRig.root);

    this.scene.add(this.dynamicGroup);
    this.scene.add(this.particleGroup);

    // Pre-allocate 96-slot Zero-GC Voxel Particle Ring Buffer (zero material leaks!)
    for (let i = 0; i < 96; i++) {
      const mat = new THREE.MeshStandardMaterial({ color: '#ffffff', roughness: 0.78, metalness: 0.04 });
      const mesh = new THREE.Mesh(BOX_GEO, mat);
      mesh.visible = false;
      mesh.castShadow = false;
      mesh.receiveShadow = false;
      this.particleGroup.add(mesh);
      this.particlePool.push({
        active: false,
        mesh,
        mat,
        vx: 0,
        vy: 0,
        vz: 0,
        life: 0,
        maxLife: 0.5,
        gravity: 8.8,
        baseScale: 0.085,
      });
    }

    // Default to Cinematic Golden-Hour Sunset!
    this.setMood('golden');
    this.resize();
  }

  buildRoom(state: KitchenGameState): void {
    this.buildStations(state);
  }

  private createBracketHighlight(color: string, opacity: number): THREE.Group {
    const g = new THREE.Group();
    const mat = new THREE.MeshBasicMaterial({ color, transparent: true, opacity, depthWrite: false });
    const d = 0.49;
    const arm = 0.24;
    const thick = 0.045;
    for (const sx of [-1, 1]) {
      for (const sz of [-1, 1]) {
        const bx = new THREE.Mesh(BOX_GEO, mat);
        bx.scale.set(arm, 0.03, thick);
        bx.position.set(sx * (d - arm / 2), 0, sz * d);
        const bz = new THREE.Mesh(BOX_GEO, mat);
        bz.scale.set(thick, 0.03, arm);
        bz.position.set(sx * d, 0, sz * (d - arm / 2));
        g.add(bx, bz);
      }
    }
    return g;
  }

  private buildStations(state: KitchenGameState): void {
    const hitMat = new THREE.MeshBasicMaterial({ visible: false });
    for (const tile of state.tiles) {
      if (tile.kind === 'floor') continue;
      const [wx, wz] = gridToWorld(tile.x + 0.5, tile.z + 0.5);
      const station = new THREE.Group();
      station.position.set(wx, 0, wz);
      this.scene.add(station);

      // Exact 3D station hitbox for zero-offset pointer clicks from any angle!
      const isTall = tile.kind === 'blender' || tile.kind === 'dispenser' || tile.kind === 'crate' || tile.kind === 'sink';
      const hitH = isTall ? 1.85 : 1.25;
      const hitMesh = new THREE.Mesh(BOX_GEO, hitMat);
      hitMesh.scale.set(0.98, hitH, 0.98);
      hitMesh.position.set(wx, hitH * 0.5, wz);
      hitMesh.userData = { gx: tile.x, gz: tile.z };
      this.scene.add(hitMesh);
      this.stationHitboxes.push(hitMesh);

      if (tile.kind === 'crate' && tile.crateSlot !== undefined) {
        station.add(buildVoxelCrateStation());
        const anchor = new THREE.Group();
        anchor.position.set(0, 1.04, 0);
        station.add(anchor);
        this.crateAnchors[tile.crateSlot] = anchor;
      } else if (tile.kind === 'sink') {
        station.add(buildVoxelSinkStation());
        const stream = makeVoxelCube(0.06, 0.52, 0.06, '#9ce4f7', {
          y: 1.02,
          z: -0.04,
          transparent: true,
          opacity: 0.78,
          castShadow: false,
        });
        stream.visible = false;
        station.add(stream);
        this.sinkWaterStream = stream;
      } else if (tile.kind === 'chop') {
        station.add(buildVoxelChopStation());
        this.benches.set(`${tile.x},${tile.z}`,new KnifeBench(station));
      } else if (tile.kind === 'dispenser' && tile.baseId) {
        const base = BASE_LIQUIDS[tile.baseId];
        station.add(buildVoxelDispenserStation(base.color, tile.baseId === 'ice'));
      } else if (tile.kind === 'blender') {
        this.buildBlender(station, `${tile.x},${tile.z}`);
      } else if (tile.kind === 'cups') {
        station.add(buildVoxelCupStation());
      } else if (tile.kind === 'pass') {
        this.buildPass(station, tile.x === 5);
      } else if (tile.kind === 'trash') {
        station.add(buildVoxelTrashStation());
      } else {
        station.add(buildVoxelCounter(tile.z === 3 ? 'sage' : 'cream'));
      }

      if (tile.kind === 'counter' || tile.kind === 'sink' || tile.kind === 'chop') {
        const anchor = new THREE.Group();
        anchor.position.set(wx, tile.kind === 'sink' ? 0.72 : 0.94, wz);
        this.scene.add(anchor);
        this.tileItemAnchors.set(`${tile.x},${tile.z}`, { group: anchor, sig: '' });
      }
    }

    this.syncCrates(state.crateFruits);
  }

  private buildBlender(parent: THREE.Group, key: string): void {
    parent.add(buildVoxelBlenderStation());

    const root = new THREE.Group();
    root.position.set(0, 1.24, 0);
    parent.add(root);

    // Status LED pixel cube on front of motor plinth
    const ledMat = new THREE.MeshStandardMaterial({
      color: '#a3c99b',
      emissive: new THREE.Color('#a3c99b'),
      emissiveIntensity: 0.65,
      roughness: 0.4,
    });
    const led = new THREE.Mesh(BOX_GEO, ledMat);
    led.scale.set(0.065, 0.065, 0.05);
    led.position.set(0.14, -0.11, 0.25);
    root.add(led);

    // Vibrating voxel glass pitcher assembly
    const jar = new THREE.Group();
    jar.position.set(0, 0.02, 0);
    root.add(jar);

    const blades = new THREE.Group();
    blades.position.set(0, 0.06, 0);
    blades.add(makeVoxelCube(0.28, 0.03, 0.055, '#cfd8da', { roughness: 0.55 }));
    blades.add(makeVoxelCube(0.055, 0.03, 0.28, '#cfd8da', { roughness: 0.55 }));
    jar.add(blades);

    const chunks = new THREE.Group();
    chunks.visible = false;
    jar.add(chunks);

    const liquidMat = new THREE.MeshStandardMaterial({ color: '#f3d9a4', roughness: 0.88 });
    const liquid = new THREE.Mesh(BOX_GEO, liquidMat);
    liquid.scale.set(0.34, 0.02, 0.34);
    liquid.position.set(0, 0.06, 0);
    liquid.visible = false;
    jar.add(liquid);

    const foam = makeVoxelCube(0.35, 0.075, 0.35, '#fffdf7', { y: 0.42, roughness: 0.95 });
    foam.visible = false;
    jar.add(foam);

    // Translucent voxel pitcher shell + side handle
    const GL = new VoxelLattice(0.04);
    GL.fillCylinder(0, 0.0, 0, 0.23, 0.24, 0.58, ['#e8f5f6'], { hollow: true, wall: 1 });
    jar.add(GL.buildMesh(VOXEL_GLASS_MAT, { name: 'voxel_blender_jar', castShadow: false }));

    const H = new VoxelLattice(0.036);
    H.fillBox(0.27, 0.30, 0, 0.06, 0.34, 0.08, P.cream);
    H.fillBox(0.24, 0.45, 0, 0.08, 0.06, 0.08, P.cream);
    H.fillBox(0.24, 0.15, 0, 0.08, 0.06, 0.08, P.cream);
    jar.add(H.buildMesh(VOXEL_SOLID_MAT, { name: 'voxel_blender_handle' }));

    // Pop-up voxel blender lid
    const lid = new THREE.Group();
    lid.position.set(0, 0.59, 0);
    const LD = new VoxelLattice(0.038);
    LD.fillCylinder(0, 0, 0, 0.25, 0.24, 0.075, P.sageDark);
    LD.fillCylinder(0, 0.075, 0, 0.085, 0.075, 0.065, P.blush, { overwrite: true });
    lid.add(LD.buildMesh(VOXEL_SOLID_MAT, { name: 'voxel_blender_lid' }));
    jar.add(lid);

    this.blenderVisuals.set(key, { root, jar, blades, chunks, liquid, liquidMat, foam, lid, ledMat });
  }

  private buildPass(parent: THREE.Group, hasBell: boolean): void {
    parent.add(buildVoxelPassStation());
    for (let i = 0; i < 4; i++) {
      const slat = makeVoxelCube(0.76, 0.035, 0.14, i % 2 ? '#e8c796' : '#ddb984', {
        y: 0.935,
        z: -0.35 + i * 0.24,
      });
      parent.add(slat);
      this.passSlats.push(slat);
    }
    if (hasBell) {
      const bell = new THREE.Group();
      bell.position.set(-0.34, 0.94, 0.34);
      const BL = new VoxelLattice(0.025);
      BL.fillCylinder(0, 0, 0, 0.11, 0.11, 0.03, P.charcoal);
      BL.fillEllipsoid(0, 0.06, 0, 0.095, 0.065, 0.095, P.brass, 0, undefined, true);
      BL.fillBox(0, 0.13, 0, 0.04, 0.04, 0.04, P.cream, { overwrite: true });
      bell.add(BL.buildMesh(VOXEL_SOLID_MAT, { name: 'voxel_service_bell' }));
      parent.add(bell);
      this.passBell = bell;
    }
  }

  setMood(mood: LightingMood): void {
    const t = mood === 'day' ? 0.12 : mood === 'twilight' ? 0.98 : 0.74;
    this.setTimeOfDay(t);
  }

  /**
   * Smooth Tiny-Glade-style continuous Time-of-Day lighting control (0 = Sunlit Afternoon,
   * 0.74 = Default 17:45 Golden-Hour Sunset, 1.0 = 19:15 Blue-Hour Twilight).
   */
  setTimeOfDay(rawT: number): void {
    const t = Math.max(0, Math.min(1, rawT));
    this.timeOfDay = t;
    this.mood = t < 0.42 ? 'day' : t > 0.87 ? 'twilight' : 'golden';

    // Select painted sky dome matching time band
    const desiredTex = t < 0.42 ? this.skyDayTex : t > 0.87 ? this.skyTwilightTex : this.skyDuskTex;
    if (this.skyMat.map !== desiredTex) {
      this.skyMat.map = desiredTex;
      this.skyMat.needsUpdate = true;
    }
    this.sunsetGroup.visible = t >= 0.42 && t <= 0.92;

    const cDayBg = new THREE.Color('#dceef5');
    const cGoldBg = new THREE.Color('#df9c7e');
    const cTwiBg = new THREE.Color('#2b2844');
    const bg = t < 0.74
      ? cDayBg.clone().lerp(cGoldBg, t / 0.74)
      : cGoldBg.clone().lerp(cTwiBg, (t - 0.74) / 0.26);
    this.scene.background = bg;

    if (this.scene.fog) {
      const fDay = new THREE.Color('#e8f1f3');
      const fGold = new THREE.Color('#e6a886');
      const fTwi = new THREE.Color('#3b3252');
      this.scene.fog.color.copy(
        t < 0.74 ? fDay.lerp(fGold, t / 0.74) : fGold.lerp(fTwi, (t - 0.74) / 0.26),
      );
      this.scene.fog.near = t < 0.74 ? 52 - (t / 0.74) * 14 : 38 - ((t - 0.74) / 0.26) * 6;
      this.scene.fog.far = t < 0.74 ? 122 - (t / 0.74) * 18 : 104 - ((t - 0.74) / 0.26) * 14;
    }

    // Authentic sun arc sweeping smoothly across the street-corner sky!
    const arc = t * Math.PI * 0.72;
    this.sunLight.position.set(
      -14 + Math.sin(arc) * 37,
      Math.max(4.5, 24 - t * 17.5),
      16 - t * 36,
    );

    const sDay = new THREE.Color('#fff8eb');
    const sGold = new THREE.Color('#ffa95e');
    const sTwi = new THREE.Color('#9e7ec2');
    this.sunLight.color.copy(
      t < 0.74 ? sDay.lerp(sGold, t / 0.74) : sGold.lerp(sTwi, (t - 0.74) / 0.26),
    );
    this.sunLight.intensity = t < 0.74 ? 1.18 + (t / 0.74) * 0.47 : 1.65 - ((t - 0.74) / 0.26) * 1.18;

    const aDay = new THREE.Color('#fffaf2');
    const aGold = new THREE.Color('#ffd2b0');
    const aTwi = new THREE.Color('#6f79b8');
    this.ambientLight.color.copy(
      t < 0.74 ? aDay.lerp(aGold, t / 0.74) : aGold.lerp(aTwi, (t - 0.74) / 0.26),
    );
    this.ambientLight.intensity = t < 0.74 ? 0.34 - (t / 0.74) * 0.12 : 0.22 - ((t - 0.74) / 0.26) * 0.04;

    const hSkyDay = new THREE.Color('#fffbf3');
    const hSkyGold = new THREE.Color('#8f95cc');
    const hSkyTwi = new THREE.Color('#475394');
    this.hemiLight.color.copy(
      t < 0.74 ? hSkyDay.lerp(hSkyGold, t / 0.74) : hSkyGold.lerp(hSkyTwi, (t - 0.74) / 0.26),
    );
    const hGndDay = new THREE.Color('#d5e2de');
    const hGndGold = new THREE.Color('#c98664');
    const hGndTwi = new THREE.Color('#3d3247');
    this.hemiLight.groundColor.copy(
      t < 0.74 ? hGndDay.lerp(hGndGold, t / 0.74) : hGndGold.lerp(hGndTwi, (t - 0.74) / 0.26),
    );
    this.hemiLight.intensity = t < 0.74 ? 0.72 - (t / 0.74) * 0.16 : 0.56 - ((t - 0.74) / 0.26) * 0.16;

    this.fillLight.color.set(t < 0.42 ? '#eef7ff' : t > 0.87 ? '#7b99e8' : '#9ab4f2');
    this.fillLight.intensity = t < 0.74 ? 0.26 + (t / 0.74) * 0.12 : 0.38 + ((t - 0.74) / 0.26) * 0.14;

    // Warm jewel-box café interior, streetlamps, glowing windows & bloom ramp up seamlessly toward dusk!
    const duskRamp = Math.max(0, Math.min(1, (t - 0.32) / 0.52));
    this.renderer.toneMappingExposure = 1.02 + duskRamp * 0.06;
    this.interiorLanternLight.intensity = 0.35 + duskRamp * 3.15;
    this.warmLights.forEach((l) => (l.intensity = 0.24 + duskRamp * 2.55));
    VOXEL_GLOW_MAT.emissiveIntensity = 0.26 + duskRamp * 2.15;
    this.bloomPass.strength = 0.14 + duskRamp * 0.24;
    this.bloomPass.radius = 0.68;
    this.bloomPass.threshold = 0.92 - duskRamp * 0.16;
    if (this.duskWindowMat) {
      const wDay = new THREE.Color('#bcd4dc');
      const wWarm = new THREE.Color('#ffe0a8');
      this.duskWindowMat.color.copy(wDay.lerp(wWarm, duskRamp));
      this.duskWindowMat.emissiveIntensity = duskRamp * 1.55;
    }
    if (this.duskGroundGlows) this.duskGroundGlows.visible = duskRamp > 0.35;
    this.sunbeams.forEach((b) => (b.visible = t < 0.42));
  }

  getTimeOfDay(): number {
    return this.timeOfDay;
  }

  getMood(): LightingMood {
    return this.mood;
  }

  setFullRoof(on: boolean): void {
    this.manualRoofOverride = on;
    if (this.fullRoofGroup) this.fullRoofGroup.visible = on;
  }

  getFullRoof(): boolean {
    return this.fullRoofGroup?.visible ?? false;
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
    const generation = parent.userData.itemGeneration;
    const model = await loadNormalizedFruitModel(fruitId);
    if (parent.userData.itemGeneration !== generation) return;
    if (!model) {
      const f = this.fruitMap.get(fruitId);
      parent.add(makeVoxelCube(scale * 0.7, scale * 0.7, scale * 0.7, f?.skin[0] ?? '#e68c8c', { y: scale * 0.35 }));
      return;
    }
    model.scale.setScalar(scale);
    parent.add(model);
  }

  private clearGroup(g: THREE.Group): void {
    g.userData.itemGeneration = Number(g.userData.itemGeneration ?? 0) + 1;
    while (g.children.length > 0) { releaseCuts(g.children[0]); g.remove(g.children[0]); }
  }

  private itemSignature(item: HoldItem | null): string {
    if (!item) return '';
    if (item.kind === 'whole_fruit') return `wf:${item.fruitId}:${item.rinsed}`;
    if (item.kind === 'chopped_fruit') return `cf:${item.pieces.map(p=>[p.fruitId,p.fraction,p.x,p.y,p.cuts].join(',')).join(';')}`;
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
        parent.add(makeVoxelCube(0.11, 0.11, 0.11, '#9ce4f7', { x: 0.20, y: 0.48, z: 0.16, roughness: 0.3 }));
      }
      return;
    }

    if (item.kind === 'chopped_fruit') {
      parent.add(makeVoxelCube(0.49, 0.035, 0.49, '#faf5ec', { y: 0.018 }));
      parent.add(displayPlate(item.pieces));
      return;
    }

    if (item.kind === 'base_pitcher') {
      const base = BASE_LIQUIDS[item.baseId];
      parent.add(makeVoxelCube(0.28, 0.40, 0.28, '#fffcf6', { y: 0.20 }));
      parent.add(makeVoxelCube(0.30, 0.15, 0.30, base.color, { y: 0.22 }));
      parent.add(makeVoxelCube(0.16, 0.08, 0.16, '#d8bc95', { y: 0.44 }));
      return;
    }

    if (item.kind === 'cup_empty') {
      parent.add(makeVoxelCube(0.26, 0.42, 0.26, '#e6f5f7', { y: 0.21, transparent: true, opacity: 0.52 }));
      parent.add(makeVoxelCube(0.29, 0.04, 0.29, '#fffcf6', { y: 0.43 }));
      return;
    }

    if (item.kind === 'cup_filled') {
      const cols = item.sim.colors;
      for (let i = 0; i < 4; i++) {
        parent.add(makeVoxelCube(0.26, 0.095, 0.26, cols[i % cols.length]!, { y: 0.06 + i * 0.095 }));
      }
      parent.add(makeVoxelCube(0.30, 0.44, 0.30, '#e6f5f7', { y: 0.22, transparent: true, opacity: 0.28 }));
      // Frothy voxel cream cap + striped blush straw + fruit cube garnish
      parent.add(makeVoxelCube(0.28, 0.08, 0.28, '#fffdf7', { y: 0.46 }));
      parent.add(makeVoxelCube(0.18, 0.06, 0.18, '#fffdf7', { y: 0.52 }));
      const straw = makeVoxelCube(0.04, 0.28, 0.04, '#e88b88', { x: 0.06, y: 0.58, z: -0.04 });
      straw.rotation.z = -0.18;
      parent.add(straw);
      parent.add(makeVoxelCube(0.10, 0.10, 0.10, item.sim.garnishColor, { x: -0.07, y: 0.55, z: 0.06 }));
    }
  }

  private spawnParticles(
    wx: number,
    wy: number,
    wz: number,
    color: string,
    count: number,
    burstSpeed = 2.4,
    gravity = 8.8,
    baseScale = 0.085,
  ): void {
    const poolLen = this.particlePool.length;
    if (poolLen === 0) return;
    for (let i = 0; i < count; i++) {
      const p = this.particlePool[this.particleCursor]!;
      this.particleCursor = (this.particleCursor + 1) % poolLen;
      const angle = Math.random() * Math.PI * 2;
      const spd = burstSpeed * (0.4 + Math.random() * 0.85);
      p.active = true;
      p.mat.color.set(color);
      p.mesh.position.set(wx, wy, wz);
      p.mesh.rotation.set(0, 0, 0);
      p.mesh.scale.setScalar(baseScale);
      p.mesh.visible = true;
      p.vx = Math.cos(angle) * spd;
      p.vy = gravity < 0 ? 0.45 + Math.random() * 0.45 : 1.7 + Math.random() * 2.3;
      p.vz = Math.sin(angle) * spd;
      p.life = 0;
      p.maxLife = gravity < 0 ? 0.75 + Math.random() * 0.4 : 0.45 + Math.random() * 0.35;
      p.gravity = gravity;
      p.baseScale = baseScale;
    }
  }

  consumeEvents(events: KitchenEvent[]): void {
    for (const ev of events) {
      if (ev.shake) this.shakeIntensity = Math.max(this.shakeIntensity, ev.shake);
      const [wx, wz] = gridToWorld(ev.x, ev.z);
      if (ev.type === 'chop') {
        this.spawnParticles(wx, 1.12, wz, ev.color ?? '#f2a28c', 7, 2.5);
      } else if (ev.type === 'rinse_done') {
        this.spawnParticles(wx, 1.08, wz, '#96dff2', 12, 2.2);
      } else if (ev.type === 'dash') {
        const gy = getGroundHeight(wx, wz);
        this.spawnParticles(wx, gy + 0.14, wz, '#f6efe4', 7, 1.35);
      } else if (ev.type === 'jump') {
        const gy = getGroundHeight(wx, wz);
        this.spawnParticles(wx, gy + 0.08, wz, '#f6efe4', 5, 1.15);
      } else if (ev.type === 'chef_land') {
        const gy = getGroundHeight(wx, wz);
        this.spawnParticles(wx, gy + 0.08, wz, '#f2e8da', 8, 1.45);
        this.landRing.position.set(wx, gy + 0.025, wz);
        this.landRing.scale.set(0.6, 1, 0.6);
        this.landRing.visible = true;
        this.landRingLife = 1.0;
      } else if (ev.type === 'footstep') {
        const gy = getGroundHeight(wx, wz);
        if (Math.random() < 0.45) {
          this.spawnParticles(wx, gy + 0.06, wz, gy < -0.05 ? '#d8d2cb' : '#f4eee2', 1, 0.55);
        }
      } else if (ev.type === 'serve_ok') {
        this.bellBounce = 1;
        this.living.celebrateGuests();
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

  render(state: KitchenGameState, dt: number, nowSec: number): { birdStartled: boolean } {
    this.syncCrates(state.crateFruits);
    const [cx, cz] = gridToWorld(state.chef.x, state.chef.z);
    const liveRes = this.living.update(dt, nowSec, cx, cz, this.timeOfDay);
    setDynamicColliders(this.living.getNpcColliders());

    // Velvet exponential damping for orbit, pitch, and zoom controls
    const camEase = 1 - Math.exp(-16 * dt);
    this.camYaw += (this.targetCamYaw - this.camYaw) * camEase;
    this.camPitch += (this.targetCamPitch - this.camPitch) * camEase;
    this.fpPitch += (this.targetFpPitch - this.fpPitch) * camEase;
    this.camZoom += (this.targetCamZoom - this.camZoom) * camEase;
    this.thirdDist += (this.targetThirdDist - this.thirdDist) * camEase;

    // Smart Auto-Roof Cutaway in isometric mode: show complete planted skylight roof when strolling outdoors!
    if (!this.titleShowcase && this.cameraMode === 'iso' && this.manualRoofOverride === null) {
      const outsideShop = cx < -7.75 || cz > 4.85 || cx > 9.35 || cz < -4.0;
      if (this.fullRoofGroup) this.fullRoofGroup.visible = outsideShop;
    }

    // Gentle breeze sway + tactile rustle & falling leaves when the barista brushes near any street tree!
    const chefSpd = Math.hypot(state.chef.vx, state.chef.vz);
    this.swayNodes.forEach((node, idx) => {
      const d = Math.hypot(cx - node.position.x, cz - node.position.z);
      if (d < 1.85 && (chefSpd > 0.4 || !state.chef.grounded)) {
        if ((this.treeRustles[idx] ?? 0) < 0.35) {
          this.spawnParticles(
            node.position.x + (Math.random() - 0.5) * 1.4,
            3.2 + Math.random() * 1.1,
            node.position.z + (Math.random() - 0.5) * 1.4,
            this.timeOfDay > 0.5 ? '#e8b578' : '#9dbd7a',
            3,
            0.7,
            1.1,
            0.095,
          );
        }
        this.treeRustles[idx] = 1.0;
      }
      const rustle = this.treeRustles[idx] ?? 0;
      if (rustle > 0.005) {
        this.treeRustles[idx] = Math.max(0, rustle - dt * 1.9);
      }
      const rustleWave = Math.sin(nowSec * 14 + idx) * rustle * 0.055;
      node.rotation.z = Math.sin(nowSec * 1.15 + idx * 1.3) * 0.018 + rustleWave;
      node.rotation.x = Math.cos(nowSec * 0.92 + idx * 0.9) * 0.012 + rustleWave * 0.6;
    });

    // Expanding soft pale-gold landing ring
    if (this.landRingLife > 0) {
      this.landRingLife = Math.max(0, this.landRingLife - dt * 2.8);
      const prog = 1 - this.landRingLife;
      const sc = 0.65 + prog * 1.35;
      this.landRing.scale.set(sc, 1, sc);
      this.landRingMat.opacity = this.landRingLife * 0.42;
      if (this.landRingLife <= 0) this.landRing.visible = false;
    }

    // Update 3D Parabolic Throw Arc Preview while player aims with Q!
    const hold = state.chef.holding;
    const canThrow = !!hold && (hold.kind === 'whole_fruit' || hold.kind === 'chopped_fruit');
    if (this.showThrowPreview && canThrow && !this.titleShowcase) {
      const dirX = Math.sin(state.chef.facing);
      const dirZ = Math.cos(state.chef.facing);
      let targetX = state.chef.x + dirX * 3.0;
      let targetZ = state.chef.z + dirZ * 3.0;
      let locked = false;
      for (let d = 1.2; d <= 4.6; d += 0.35) {
        const tx = Math.floor(state.chef.x + dirX * d);
        const tz = Math.floor(state.chef.z + dirZ * d);
        const tile = state.tiles[tz * state.width + tx];
        if (!tile) break;
        if (
          tile.kind === 'blender' ||
          tile.kind === 'chop' ||
          tile.kind === 'sink' ||
          tile.kind === 'counter'
        ) {
          targetX = tile.x + 0.5;
          targetZ = tile.z + 0.5;
          locked = tile.kind === 'blender' || tile.kind === 'chop';
          break;
        }
      }
      const [sx, sz] = gridToWorld(state.chef.x, state.chef.z);
      const [txW, tzW] = gridToWorld(targetX, targetZ);
      const col = locked ? '#6aa86e' : '#e6a096';
      this.throwArcBeads.forEach((bead, idx) => {
        const u = (idx + 1) / (this.throwArcBeads.length + 1);
        bead.position.set(
          sx + (txW - sx) * u,
          0.98 + Math.sin(u * Math.PI) * 1.48,
          sz + (tzW - sz) * u,
        );
        (bead.material as THREE.MeshStandardMaterial).color.set(col);
      });
      this.throwArcRing.position.set(txW, 0.96, tzW);
      (this.throwArcRing.material as THREE.MeshStandardMaterial).color.set(col);
      this.throwArcGroup.visible = true;
    } else {
      this.throwArcGroup.visible = false;
    }

    // 1. Voxel Chef locomotion, jump squash/stretch, contact shadow, bouncy toque & holding pose
    const speedMag = Math.hypot(state.chef.vx, state.chef.vz);
    const speedRatio = Math.min(1.4, speedMag / 5.3);
    const moving = speedMag > 0.16;
    const groundY = getGroundHeight(cx, cz);
    const airHeight = Math.max(0, state.chef.y - groundY);
    const walkBob =
      state.chef.grounded && moving
        ? Math.abs(Math.sin(state.chef.walkCycle)) * 0.08 * Math.min(1, speedRatio)
        : 0;
    const idleBreath = state.chef.grounded && !moving ? Math.sin(nowSec * 2.5) * 0.011 : 0;

    this.chefRig.root.position.set(cx, state.chef.y, cz);
    this.chefRig.body.position.y = walkBob + idleBreath;
    this.chefRig.root.rotation.y = state.chef.facing;

    // Expressive forward lean + turn banking roll
    const targetPitchLean =
      state.chef.dashTimer > 0
        ? 0.22
        : !state.chef.grounded
          ? Math.max(-0.14, Math.min(0.14, -state.chef.vy * 0.025))
          : 0.07 * Math.min(1, speedRatio);
    this.chefRig.body.rotation.x += (targetPitchLean - this.chefRig.body.rotation.x) * (1 - Math.exp(-16 * dt));
    this.chefRig.body.rotation.z = -state.chef.turnBank;

    // Combine action bounce + jump stretch + landing squash cleanly
    const bounce = state.chef.actionBounce;
    const jumpStretch = !state.chef.grounded ? Math.max(-0.08, Math.min(0.16, state.chef.vy * 0.032)) : 0;
    const landSquashAmt = Math.sin(state.chef.landSquash * Math.PI) * 0.16;
    const sy = 1 + Math.sin(bounce * Math.PI) * 0.12 + jumpStretch - landSquashAmt;
    const sxz = 1 - Math.sin(bounce * Math.PI) * 0.055 - jumpStretch * 0.45 + landSquashAmt * 0.6;
    this.chefRig.body.scale.set(sxz, sy, sxz);

    this.chefRig.hat.rotation.x =
      !state.chef.grounded
        ? -0.14 + Math.max(-0.12, Math.min(0.12, state.chef.vy * 0.03))
        : (-0.09 + Math.sin(state.chef.walkCycle) * 0.09) * Math.min(1, speedRatio);

    // Smooth stride limb swing (cozy seated pose on benches, tucked mid-air pose when jumping!)
    const isSeated = state.chef.seated !== null;
    const targetSwing = !state.chef.grounded
      ? 0.28
      : Math.sin(state.chef.walkCycle) * 0.46 * Math.min(1.15, speedRatio);
    const limbEase = 1 - Math.exp(-18 * dt);
    const targetLegL = isSeated ? -1.28 : targetSwing;
    const targetLegR = isSeated ? -1.28 : -targetSwing;
    this.chefRig.leftLeg.rotation.x += (targetLegL - this.chefRig.leftLeg.rotation.x) * limbEase;
    this.chefRig.rightLeg.rotation.x += (targetLegR - this.chefRig.rightLeg.rotation.x) * limbEase;

    const sipLift =
      isSeated && state.chef.holding?.kind === 'cup_filled'
        ? -1.10 - Math.max(0, Math.sin((state.chef.seated?.sipPhase ?? 0) * 1.35)) * 0.36
        : -1.10;
    const holdLift = state.chef.holding ? sipLift : 0;
    const targetLeftArm = state.chef.holding ? holdLift : isSeated ? -0.35 : !state.chef.grounded ? -0.55 : -targetSwing * 0.72;
    const targetRightArm = state.chef.holding ? holdLift : isSeated ? -0.35 : !state.chef.grounded ? -0.55 : targetSwing * 0.72;
    this.chefRig.leftArm.rotation.x += (targetLeftArm - this.chefRig.leftArm.rotation.x) * limbEase;
    this.chefRig.rightArm.rotation.x += (targetRightArm - this.chefRig.rightArm.rotation.x) * limbEase;

    // Grounded contact shadow disc (stays on groundY and softens/shrinks dynamically as chef jumps!)
    const isFP = !!this.workingBench || (!this.titleShowcase && this.cameraMode === 'first');
    this.chefShadow.visible = !isFP && !isSeated;
    this.chefShadow.position.set(cx, groundY + 0.015, cz);
    const shadowScale = 1 / (1 + airHeight * 0.58);
    this.chefShadow.scale.set(shadowScale, 1, shadowScale);
    this.chefShadowMat.opacity = 0.24 / (1 + airHeight * 0.9);

    const holdSig = this.itemSignature(state.chef.holding);
    if (holdSig !== this.lastChefHoldSig) {
      this.lastChefHoldSig = holdSig;
      this.populateItemMesh(this.chefRig.holdAnchor, state.chef.holding);
      this.populateItemMesh(this.fpHandAnchor, state.chef.holding);
    }

    // Hide chef body in First-Person and animate subtle hand viewmodel sway
    this.chefRig.root.visible = !isFP;
    this.fpHandAnchor.visible = isFP && state.chef.holding !== null;
    if (this.fpHandAnchor.visible) {
      this.fpHandAnchor.position.set(
        0.36 + (moving ? Math.cos(state.chef.walkCycle * 0.5) * 0.022 * Math.min(1, speedRatio) : 0),
        -0.34 + walkBob * 0.35 + Math.sin(bounce * Math.PI) * 0.08 - landSquashAmt * 0.22,
        -0.72 + Math.sin(bounce * Math.PI) * 0.06,
      );
      this.fpHandAnchor.rotation.y = Math.sin(nowSec * 1.6) * 0.10;
    }

    // 2. Facing 4-corner bracket highlight
    const facingTile = getFacingTile(state);
    if (facingTile && !this.workingBench) {
      const [fx, fz] = gridToWorld(facingTile.x + 0.5, facingTile.z + 0.5);
      this.highlightGroup.position.set(fx, 0.94 + Math.sin(nowSec * 6) * 0.015, fz);
      this.highlightGroup.visible = true;
    } else {
      this.highlightGroup.visible = false;
    }

    // Click-to-move waypoint marker (pinned cleanly to real groundY both indoors & on asphalt streets!)
    if (state.chef.path.length > 0) {
      const dest = state.chef.path[state.chef.path.length - 1]!;
      const [wx, wz] = gridToWorld(dest.x, dest.z);
      const destY = getGroundHeight(wx, wz);
      this.waypointRing.position.set(wx, destY + 0.04, wz);
      const pulse = 0.46 + Math.sin(nowSec * 9) * 0.08;
      this.waypointRing.scale.set(pulse, 0.03, pulse);
      this.waypointRing.visible = true;
    } else {
      this.waypointRing.visible = false;
    }

    // Subtle rising chilled mist when the chef carries a fresh cold milkshake!
    if (state.chef.holding?.kind === 'cup_filled' && Math.random() < 0.09) {
      const hx = cx + Math.sin(state.chef.facing) * 0.42;
      const hz = cz + Math.cos(state.chef.facing) * 0.42;
      this.spawnParticles(hx, state.chef.y + 1.15, hz, '#f6fbfd', 1, 0.22, -0.55, 0.06);
    }

    // 3. Crate fruit gentle showcase spin
    this.crateAnchors.forEach((a, idx) => {
      if (a) {
        a.rotation.y = nowSec * 0.55 + idx * 0.9;
        a.position.y = 1.04 + Math.sin(nowSec * 2 + idx) * 0.025;
      }
    });

    // 4. Sync tiles, pop springs, water faucet stream, knives & blenders
    let anyRinsing = false;
    for (const tile of state.tiles) {
      const key = `${tile.x},${tile.z}`;
      const bench=this.benches.get(key);
      if (bench) { bench.placeMeshes(tile); bench.advanceBodies(dt); }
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

      if (tile.kind === 'blender' && tile.blender) {
        const vis = this.blenderVisuals.get(key);
        const b = tile.blender;
        if (vis) {
          const hasContents = b.fruits.length > 0 || b.base !== null;
          vis.liquid.visible = hasContents && (b.base !== null || b.blendProgress > 12);
          if (vis.servedPieces!==b.pieces) {
            this.clearGroup(vis.chunks);
            if(b.pieces.length) vis.chunks.add(displayPlate(b.pieces));
            vis.servedPieces=b.pieces;
          }
          vis.chunks.visible = b.fruits.length > 0 && b.blendProgress < 65;

          if (b.fruits.length > 0) {
            const mixSig = `${b.fruits.map((f) => `${f.id}:${f.parts}`).join(',')}|${b.base ?? ''}|${Math.floor(b.blendProgress / 5)}`;
            if (vis.lastMixSig !== mixSig || !vis.cachedMix) {
              vis.lastMixSig = mixSig;
              vis.cachedMix = simulateMix(this.atlas, buildBlenderMixConfig(b));
            }
            const mix = vis.cachedMix;
            const quantity = b.fruits.reduce((sum, f) => sum + f.parts, 0);
            const fillH = Math.min(0.46, 0.14 + quantity * 0.09 + (b.base ? 0.10 : 0));
            vis.liquid.scale.set(0.34, fillH, 0.34);
            vis.liquid.position.y = 0.04 + fillH / 2;
            vis.liquidMat.color.set(b.blendProgress > 15 ? mix.colors[1]! : mix.chunkPalettes[0]![0]!);
            vis.foam.visible = b.blendProgress >= 72;
            vis.foam.position.y = 0.06 + fillH;
          } else if (b.base) {
            vis.liquid.scale.set(0.34, 0.18, 0.34);
            vis.liquid.position.y = 0.13;
            vis.liquidMat.color.set(BASE_LIQUIDS[b.base].color);
            vis.foam.visible = false;
          } else {
            vis.foam.visible = false;
          }

          vis.lid.position.y = b.running ? 0.59 : 0.70;
          if (b.running) {
            const amp = b.blendProgress > 90 ? 0.04 : 0.018;
            vis.jar.position.x = Math.sin(nowSec * 52) * amp;
            vis.jar.position.z = Math.cos(nowSec * 47) * amp;
            vis.blades.rotation.y = nowSec * 28;
            vis.chunks.rotation.y = nowSec * 14;
            vis.liquid.rotation.y = nowSec * 12;
            if (b.blendProgress > 90 && Math.random() < 0.28) {
              const [bx, bz] = gridToWorld(tile.x + 0.5, tile.z + 0.5);
              this.spawnParticles(bx, 1.95, bz, b.overblended ? '#e06c58' : '#fff8ec', 1, 0.9);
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
        const s = 0.065 + Math.sin(nowSec * 30) * 0.012;
        this.sinkWaterStream.scale.set(s, 0.52, s);
      }
    }

    // 5. Render Parabolic Flying Projectiles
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
      g.position.set(sx + (tx - sx) * u, 0.98 + Math.sin(u * Math.PI) * 1.48, sz + (tz - sz) * u);
      g.rotation.y = u * Math.PI * 2.5;
    }

    // 6. Render Served Cups gliding down the Serving Pass conveyor + bell bounce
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
      g.position.set(wx, 0.96, wz + sc.progress * 1.15);
      const fade = sc.progress > 0.7 ? 1 - (sc.progress - 0.7) / 0.3 : 1;
      g.scale.setScalar(Math.max(0.01, fade));
    }

    this.passSlats.forEach((slat, i) => {
      const offset = ((nowSec * 0.45 + (i % 4) * 0.25) % 1) - 0.5;
      slat.position.z = offset * 0.84;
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

    // 7. Zero-GC Pooled Voxel Particles
    for (let i = 0; i < this.particlePool.length; i++) {
      const p = this.particlePool[i]!;
      if (!p.active) continue;
      p.life += dt;
      if (p.life >= p.maxLife) {
        p.active = false;
        p.mesh.visible = false;
        continue;
      }
      p.vy -= p.gravity * dt;
      p.mesh.position.x += p.vx * dt;
      const floorY = getGroundHeight(p.mesh.position.x, p.mesh.position.z) + 0.04;
      p.mesh.position.y = p.gravity < 0 ? p.mesh.position.y + p.vy * dt : Math.max(floorY, p.mesh.position.y + p.vy * dt);
      p.mesh.position.z += p.vz * dt;
      p.mesh.rotation.x += dt * 7;
      p.mesh.rotation.y += dt * 5;
      const s = p.baseScale * (1 - p.life / p.maxLife);
      p.mesh.scale.setScalar(Math.max(0.005, s));
    }

    // 8. Smooth Multi-Mode Camera (Frame-Rate-Independent Exponential Damping!)
    if (this.shakeIntensity > 0.002) {
      this.shakeIntensity = Math.max(0, this.shakeIntensity - dt * 1.4);
    } else {
      this.shakeIntensity = 0;
    }
    const sx = (Math.random() - 0.5) * this.shakeIntensity;
    const syShake = (Math.random() - 0.5) * this.shakeIntensity;

    const desiredPos = this.tmpDesiredPos;
    const desiredTarget = this.tmpDesiredTarget;
    let desiredFov = 35;

    const dashFovBoost = state.chef.dashTimer > 0 ? 2.4 : 0;

    if (this.workingBench) {
      const bench=this.workingBench;
      const distance=Math.max(1,1.18/this.camera.aspect);
      desiredFov=40;
      desiredTarget.set(bench.worldX,1.06,bench.worldZ);
      desiredPos.set(bench.worldX+.045*distance,1.06+.84*distance,bench.worldZ+.68*distance);
    } else if (this.titleShowcase) {
      // Centered cinema widescreen sunset framing of COOL CORNER, pink parasols, trees & glowing apricot sun!
      desiredFov = 34;
      const driftX = Math.sin(nowSec * 0.16) * 1.05 + this.titleParallaxX * 0.75;
      const driftY = Math.cos(nowSec * 0.12) * 0.24 - this.titleParallaxY * 0.4;
      const distBoost = this.width / Math.max(1, this.height) < 1.1 ? 3.2 : 0;
      desiredPos.set(-12.6 + driftX - distBoost * 0.55, 4.65 + driftY + distBoost * 0.22, 13.8 + distBoost * 0.65);
      desiredTarget.set(0.15 + this.titleParallaxX * 0.35, 2.45 - this.titleParallaxY * 0.2, -0.35);
    } else if (this.cameraMode === 'first') {
      desiredFov = 68 + dashFovBoost;
      const eyeY = state.chef.y + 1.50 + walkBob * 0.45 - landSquashAmt * 0.18;
      desiredPos.set(cx + sx * 0.35, eyeY + syShake * 0.35, cz);
      const cosP = Math.cos(this.fpPitch);
      desiredTarget.set(
        cx + Math.sin(this.camYaw) * cosP * 4.0,
        eyeY + Math.sin(this.fpPitch) * 4.0,
        cz + Math.cos(this.camYaw) * cosP * 4.0,
      );
    } else if (this.cameraMode === 'third') {
      desiredFov = 52 + dashFovBoost;
      const pitch = Math.max(0.18, Math.min(1.05, this.camPitch));
      const targetY = state.chef.y + 1.32;
      desiredTarget.set(cx + Math.sin(this.camYaw) * 0.55, targetY, cz + Math.cos(this.camYaw) * 0.55);

      // True multi-collider spring-arm obstacle sweep against all solid walls & neighbor buildings!
      const armDirX = -Math.sin(this.camYaw) * Math.cos(pitch);
      const armDirY = Math.sin(pitch);
      const armDirZ = -Math.cos(this.camYaw) * Math.cos(pitch);
      const maxDist = this.thirdDist;
      const safeDist = this.computeSpringArmDist(desiredTarget.x, desiredTarget.y, desiredTarget.z, armDirX, armDirY, armDirZ, maxDist);
      // Fast pull-in when hitting a wall (zero clip!), gentle smooth recovery when clear
      const armRate = safeDist < this.smoothThirdDist ? 18 : 6.5;
      this.smoothThirdDist += (safeDist - this.smoothThirdDist) * (1 - Math.exp(-armRate * dt));

      const dist = this.smoothThirdDist;
      desiredPos.set(
        desiredTarget.x + armDirX * dist + sx * 0.5,
        Math.max(groundY + 0.65, desiredTarget.y + armDirY * dist) + syShake * 0.5,
        desiredTarget.z + armDirZ * dist,
      );
    } else {
      desiredFov = 35 + dashFovBoost * 0.6;
      const pitch = Math.max(0.24, Math.min(1.22, this.camPitch));
      const seatZoom = state.chef.seated ? 0.80 : 1.0;
      const dist = (this.width / Math.max(1, this.height) < 1.1 ? 25.0 : 21.4) * this.camZoom * seatZoom;
      // Gently follow chef further when exploring the outer street & pocket park (or centered when seated!)
      const followW = state.chef.seated ? 0.92 : cx < -7.5 || cz > 4.6 || cx > 9.0 ? 0.68 : 0.36;
      desiredTarget.set(cx * followW + (state.chef.seated ? 0 : 0.4), Math.max(0.55, state.chef.y + 0.78), cz * followW + (state.chef.seated ? 0 : 0.2));
      desiredPos.set(
        desiredTarget.x - Math.sin(this.camYaw) * dist * Math.cos(pitch) + sx,
        desiredTarget.y + Math.sin(pitch) * dist + syShake,
        desiredTarget.z - Math.cos(this.camYaw) * dist * Math.cos(pitch),
      );
    }

    if (Math.abs(this.camera.fov - desiredFov) > 0.04) {
      this.camera.fov += (desiredFov - this.camera.fov) * (1 - Math.exp(-10 * dt));
      this.camera.updateProjectionMatrix();
    }

    if (!this.camInitialized || this.cameraMode === 'first') {
      this.curCamPos.set(desiredPos.x, desiredPos.y, desiredPos.z);
      this.curCamTarget.set(desiredTarget.x, desiredTarget.y, desiredTarget.z);
      this.camInitialized = true;
    } else {
      const k = 1 - Math.exp(-11 * dt);
      this.curCamPos.x += (desiredPos.x - this.curCamPos.x) * k;
      this.curCamPos.y += (desiredPos.y - this.curCamPos.y) * k;
      this.curCamPos.z += (desiredPos.z - this.curCamPos.z) * k;
      this.curCamTarget.x += (desiredTarget.x - this.curCamTarget.x) * k;
      this.curCamTarget.y += (desiredTarget.y - this.curCamTarget.y) * k;
      this.curCamTarget.z += (desiredTarget.z - this.curCamTarget.z) * k;
    }

    this.camera.position.set(this.curCamPos.x, this.curCamPos.y, this.curCamPos.z);
    this.camera.lookAt(this.curCamTarget.x, this.curCamTarget.y, this.curCamTarget.z);
    this.composer.render();
    return liveRes;
  }

  /**
   * Sweeps the 3rd-person camera arm against all solid wall & building colliders
   * (with a 0.36m cushion) so rotating near glass walls or alley buildings never clips.
   */
  private computeSpringArmDist(
    ox: number,
    oy: number,
    oz: number,
    dx: number,
    dy: number,
    dz: number,
    maxDist: number,
  ): number {
    const colliders = getWorldColliders();
    const pad = 0.36;
    const steps = 16;
    for (let i = 1; i <= steps; i++) {
      const d = (i / steps) * maxDist;
      const px = ox + dx * d;
      const py = oy + dy * d;
      const pz = oz + dz * d;
      // Above roof parapet height (3.7m), walls no longer obstruct the camera
      const checkShopWalls = py < 3.65;
      for (let j = 0; j < colliders.length; j++) {
        const c = colliders[j]!;
        if (!c.blocksCam) continue;
        // Neighboring buildings are tall (~9-11m), shop walls are ~3.5m
        const isTallNeighbor = c.kind === 'box' && (c.cz < -7 || c.cx > 14 || c.cx < -16);
        if (!isTallNeighbor && !checkShopWalls) continue;
        if (c.kind === 'box') {
          if (Math.abs(px - c.cx) < c.hw + pad && Math.abs(pz - c.cz) < c.hd + pad) {
            return Math.max(1.45, ((i - 1) / steps) * maxDist);
          }
        } else if (c.kind === 'arc') {
          const dist = Math.hypot(px - c.cx, pz - c.cz);
          if (dist >= c.rIn - pad && dist <= c.rOut + pad) {
            let ang = Math.atan2(pz - c.cz, px - c.cx);
            if (ang < c.a0 - 0.001) ang += Math.PI * 2;
            if (ang >= c.a0 && ang <= c.a1) {
              return Math.max(1.45, ((i - 1) / steps) * maxDist);
            }
          }
        }
      }
    }
    return maxDist;
  }

  setTitleShowcase(on: boolean): void {
    this.titleShowcase = on;
    // Show the complete planted skylight roof on the title screen;
    // reset manual roof override so smart auto-roof cutaway activates cleanly in gameplay!
    if (on) {
      if (this.fullRoofGroup) this.fullRoofGroup.visible = true;
    } else if (this.cameraMode === 'iso') {
      this.manualRoofOverride = null;
      if (this.fullRoofGroup) this.fullRoofGroup.visible = false;
    }
  }

  setTitleParallax(nx: number, ny: number): void {
    this.titleParallaxX = Math.max(-1, Math.min(1, nx));
    this.titleParallaxY = Math.max(-1, Math.min(1, ny));
  }

  setCameraMode(mode: CameraMode, chefFacing?: number): void {
    this.cameraMode = mode;
    if (mode === 'third') {
      if (chefFacing !== undefined) {
        this.camYaw = chefFacing;
        this.targetCamYaw = chefFacing;
      }
      this.targetCamPitch = 0.34;
      this.targetThirdDist = 4.6;
      this.smoothThirdDist = 4.6;
      if (this.fullRoofGroup) this.fullRoofGroup.visible = true;
    } else if (mode === 'first') {
      if (chefFacing !== undefined) {
        this.camYaw = chefFacing;
        this.targetCamYaw = chefFacing;
      }
      this.fpPitch = -0.10;
      this.targetFpPitch = -0.10;
      if (this.fullRoofGroup) this.fullRoofGroup.visible = true;
    } else {
      this.targetCamPitch = 0.64;
      this.manualRoofOverride = null;
      if (this.fullRoofGroup) this.fullRoofGroup.visible = false;
    }
  }

  getCameraMode(): CameraMode {
    return this.cameraMode;
  }

  getCameraYaw(): number {
    return this.camYaw;
  }

  rotateCamera(deltaYaw: number, deltaPitch: number): void {
    this.targetCamYaw += deltaYaw;
    if (this.cameraMode === 'first') {
      this.targetFpPitch = Math.max(-0.78, Math.min(0.72, this.targetFpPitch + deltaPitch));
    } else if (this.cameraMode === 'third') {
      this.targetCamPitch = Math.max(0.18, Math.min(1.05, this.targetCamPitch + deltaPitch));
    } else {
      this.targetCamPitch = Math.max(0.24, Math.min(1.22, this.targetCamPitch + deltaPitch));
    }
  }

  setHoveredTile(tile: { x: number; z: number } | null): void {
    if (!tile) {
      this.hoverGroup.visible = false;
      return;
    }
    const [hx, hz] = gridToWorld(tile.x + 0.5, tile.z + 0.5);
    this.hoverGroup.position.set(hx, 0.96, hz);
    this.hoverGroup.visible = true;
  }

  focusBench(tile:KitchenTile|null): KnifeBench|null {
    if(this.workingBench) this.workingBench.fill.visible=false;
    this.workingBench=tile ? this.benches.get(`${tile.x},${tile.z}`)??null : null;
    if(this.workingBench) this.workingBench.fill.visible=true;
    this.setHoveredTile(null);
    if (!tile) this.camInitialized=false;
    return this.workingBench;
  }

  pointerRay(clientX:number,clientY:number):THREE.Raycaster {
    const rect=this.renderer.domElement.getBoundingClientRect();
    this.tmpNdc.set((clientX-rect.left)/rect.width*2-1,1-(clientY-rect.top)/rect.height*2);
    this.raycaster.setFromCamera(this.tmpNdc,this.camera);
    return this.raycaster;
  }

  pickTileAt(clientX: number, clientY: number): { x: number; z: number } | null {
    const rect = this.renderer.domElement.getBoundingClientRect();
    this.tmpNdc.set(
      ((clientX - rect.left) / rect.width) * 2 - 1,
      -((clientY - rect.top) / rect.height) * 2 + 1,
    );
    this.raycaster.setFromCamera(this.tmpNdc, this.camera);

    const hits = this.raycaster.intersectObjects(this.stationHitboxes, false);
    if (hits.length > 0) {
      const ud = hits[0]!.object.userData as { gx?: number; gz?: number };
      if (typeof ud.gx === 'number' && typeof ud.gz === 'number') {
        return { x: ud.gx, z: ud.gz };
      }
    }

    if (!this.raycaster.ray.intersectPlane(this.tmpFloorPlane, this.tmpFloorHit)) return null;
    const gx = Math.floor(this.tmpFloorHit.x + GRID_W / 2);
    const gz = Math.floor(this.tmpFloorHit.z + GRID_H / 2);
    if (gx < 0 || gz < 0 || gx >= GRID_W || gz >= GRID_H) return null;
    return { x: gx, z: gz };
  }

  /** Picks either an exact indoor station tile OR any outdoor ground point for universal click-to-walk! */
  pickWorldTargetAt(clientX: number, clientY: number): { kind: 'tile'; x: number; z: number } | { kind: 'world'; wx: number; wz: number } | null {
    const rect = this.renderer.domElement.getBoundingClientRect();
    this.tmpNdc.set(
      ((clientX - rect.left) / rect.width) * 2 - 1,
      -((clientY - rect.top) / rect.height) * 2 + 1,
    );
    this.raycaster.setFromCamera(this.tmpNdc, this.camera);

    const hits = this.raycaster.intersectObjects(this.stationHitboxes, false);
    if (hits.length > 0) {
      const ud = hits[0]!.object.userData as { gx?: number; gz?: number };
      if (typeof ud.gx === 'number' && typeof ud.gz === 'number') {
        return { kind: 'tile', x: ud.gx, z: ud.gz };
      }
    }

    if (!this.raycaster.ray.intersectPlane(this.tmpFloorPlane, this.tmpFloorHit)) return null;
    const gx = Math.floor(this.tmpFloorHit.x + GRID_W / 2);
    const gz = Math.floor(this.tmpFloorHit.z + GRID_H / 2);
    if (gx >= 0 && gz >= 0 && gx < GRID_W && gz < GRID_H) {
      return { kind: 'tile', x: gx, z: gz };
    }
    return { kind: 'world', wx: this.tmpFloorHit.x, wz: this.tmpFloorHit.z };
  }

  /** Finds the nearest cozy outdoor interactive landmark (café cat, bench, bicycle, seated guest). */
  findNearbyInteractive(state: KitchenGameState): WorldInteractiveSpot | null {
    const [cx, cz] = gridToWorld(state.chef.x, state.chef.z);
    return this.living.findNearbyInteractive(cx, cz);
  }

  /** Pets the resident ginger-cream café cat on the curved corner bench! */
  petCafeCat(): boolean {
    return this.living.petCat();
  }

  /** Smoothly glides camera orbit/zoom back to default framing (hotkey R). */
  recenterCamera(chefFacing: number): void {
    if (this.cameraMode === 'iso') {
      this.targetCamYaw = Math.PI - 0.26;
      this.targetCamPitch = 0.64;
      this.targetCamZoom = 1.02;
    } else if (this.cameraMode === 'third') {
      this.targetCamYaw = chefFacing;
      this.targetCamPitch = 0.34;
      this.targetThirdDist = 4.6;
    } else {
      this.targetFpPitch = -0.10;
    }
  }

  /** Greets the nearest seated café guest if the chef is standing nearby! */
  greetNearbyGuest(state: KitchenGameState): boolean {
    const [cx, cz] = gridToWorld(state.chef.x, state.chef.z);
    return this.living.greetNearestGuest(cx, cz);
  }

  projectTileTop(tx: number, tz: number, y = 1.9): { x: number; y: number; visible: boolean } {
    const [wx, wz] = gridToWorld(tx + 0.5, tz + 0.5);
    const v = this.tmpProjVec.set(wx, y, wz);
    v.project(this.camera);
    const visible = v.z >= -1 && v.z <= 1 && v.x >= -1.1 && v.x <= 1.1 && v.y >= -1.1 && v.y <= 1.1;
    return {
      x: Math.round(((v.x + 1) * 0.5) * this.width * 2) / 2,
      y: Math.round(((1 - v.y) * 0.5) * this.height * 2) / 2,
      visible,
    };
  }

  adjustZoom(delta: number): void {
    if (this.cameraMode === 'third') {
      this.targetThirdDist = Math.max(2.3, Math.min(9.5, this.targetThirdDist + delta * 5.2));
    } else if (this.cameraMode === 'iso') {
      this.targetCamZoom = Math.max(0.52, Math.min(1.75, this.targetCamZoom + delta));
    }
  }

  setThrowPreview(on: boolean): void {
    this.showThrowPreview = on;
  }

  /**
   * Physically displays the player's latest 5 handcrafted creations as 3D voxel
   * milkshake cups lined up along COOL CORNER's sunlit West window oak bar!
   */
  syncGalleryCups(creations: Array<{ colors: string[]; garnishColor: string }>): void {
    this.clearGroup(this.galleryGroup);
    const slots: Array<[number, number, number]> = [
      [-7.12, 0.94, -1.62],
      [-7.12, 0.94, -1.18],
      [-7.12, 0.94, -0.74],
      [-7.12, 0.94, -0.30],
      [-7.12, 0.94, 0.14],
    ];
    creations.slice(0, slots.length).forEach((c, idx) => {
      const [x, y, z] = slots[idx]!;
      const cup = new THREE.Group();
      cup.position.set(x, y, z);
      cup.scale.setScalar(0.82);
      for (let i = 0; i < 4; i++) {
        cup.add(makeVoxelCube(0.24, 0.09, 0.24, c.colors[i % c.colors.length]!, { y: 0.05 + i * 0.09 }));
      }
      cup.add(makeVoxelCube(0.28, 0.42, 0.28, '#e6f5f7', { y: 0.21, transparent: true, opacity: 0.28 }));
      cup.add(makeVoxelCube(0.26, 0.075, 0.26, '#fffdf7', { y: 0.44 }));
      const straw = makeVoxelCube(0.036, 0.24, 0.036, '#e88b88', { x: 0.05, y: 0.54, z: -0.03 });
      straw.rotation.z = -0.18;
      cup.add(straw);
      cup.add(makeVoxelCube(0.09, 0.09, 0.09, c.garnishColor, { x: -0.06, y: 0.51, z: 0.05 }));
      this.galleryGroup.add(cup);
    });
  }

  captureCraftFrame():string {
    const source=this.renderer.domElement;
    const small=document.createElement('canvas');
    const scale=Math.min(1,640/source.width);
    small.width=Math.round(source.width*scale);small.height=Math.round(source.height*scale);
    small.getContext('2d')!.drawImage(source,0,0,small.width,small.height);
    return small.toDataURL('image/jpeg',.87);
  }

  captureSnapshot(): string {
    this.composer.render();
    return this.renderer.domElement.toDataURL('image/png');
  }

  resize(): void {
    const rect = this.host.getBoundingClientRect();
    this.width = Math.max(1, Math.floor(rect.width));
    this.height = Math.max(1, Math.floor(rect.height));
    this.camera.aspect = this.width / this.height;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(this.width, this.height, false);
    this.composer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    this.composer.setSize(this.width, this.height);
    this.bloomPass.setSize(this.width, this.height);
  }
}
