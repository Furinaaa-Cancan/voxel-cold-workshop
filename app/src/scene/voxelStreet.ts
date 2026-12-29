import * as THREE from 'three';
import type { WorldCollider } from '../game/kitchenSim.ts';
import {
  buildVoxelCurvedCornerPlanter,
  buildVoxelMonstera,
  buildVoxelPlanter,
  buildVoxelStreetTree,
} from './voxelBotanical.ts';
import {
  VOXEL_GLOW_MAT,
  VOXEL_PALETTES as P,
  VOXEL_SOLID_MAT,
  VoxelLattice,
  createSignPlane,
} from './voxelEngine.ts';

function buildVoxelParasol(): THREE.Group {
  const g = new THREE.Group();
  const L = new VoxelLattice(0.055);
  // Weighted stone base & bronze sleeve
  L.fillCylinder(0, 0, 0, 0.28, 0.24, 0.08, P.charcoal);
  L.fillCylinder(0, 0.08, 0, 0.055, 0.045, 2.38, P.wood);
  L.fillCylinder(0, 1.85, 0, 0.075, 0.075, 0.12, P.brass, { overwrite: true });

  // Scalloped octagonal blush-pink voxel parasol canopy
  const u = L.unit;
  const maxR = 1.24;
  const n = Math.ceil(maxR / u);
  for (let ix = -n; ix <= n; ix++) {
    for (let iz = -n; iz <= n; iz++) {
      const wx = ix * u;
      const wz = iz * u;
      const r = Math.hypot(wx, wz);
      const oct = Math.max(Math.abs(wx), Math.abs(wz), (Math.abs(wx) + Math.abs(wz)) * 0.72);
      if (oct > maxR) continue;
      const slope = 2.48 - (r / maxR) * 0.42;
      const gy = Math.round(slope / u);
      const rib = Math.abs(Math.sin(Math.atan2(wz, wx) * 4)) < 0.12;
      const isEdge = oct > maxR - u * 1.6;
      const pal = isEdge ? P.cream : rib ? P.blushDeep : P.blush;
      L.set(ix, gy, iz, pal, undefined, true);
      if (isEdge) {
        L.set(ix, gy - 1, iz, P.blush, undefined, true);
      }
    }
  }
  // Turned oak finial at peak
  L.fillCylinder(0, 2.52, 0, 0.06, 0.03, 0.14, P.wood, { overwrite: true });
  g.add(L.buildMesh(VOXEL_SOLID_MAT, { name: 'voxel_parasol', dropBottomAtZero: true }));
  return g;
}

export function buildVoxelBistroTable(radius = 0.44): THREE.Group {
  const g = new THREE.Group();
  const L = new VoxelLattice(0.036);
  // Cast-bronze pedestal base + column
  L.fillCylinder(0, 0, 0, 0.24, 0.18, 0.05, P.bronze);
  L.fillCylinder(0, 0.05, 0, 0.045, 0.04, 0.66, P.bronze);
  // Timber under-collar + honed cream stone round tabletop
  L.fillCylinder(0, 0.69, 0, radius - 0.05, radius - 0.05, 0.04, P.wood, { overwrite: true });
  L.fillCylinder(0, 0.73, 0, radius, radius, 0.05, P.cream, { overwrite: true });
  // Tiny ceramic cup & saucer + mini menu card on the table!
  L.fillCylinder(-0.14, 0.78, 0.06, 0.075, 0.075, 0.02, P.linen, { overwrite: true });
  L.fillCylinder(-0.14, 0.80, 0.06, 0.045, 0.052, 0.085, P.blush, { overwrite: true });
  L.fillCylinder(0.13, 0.78, -0.04, 0.042, 0.048, 0.10, P.sage, { overwrite: true });
  L.fillBox(0.05, 0.84, -0.14, 0.09, 0.11, 0.025, P.cream, { overwrite: true });
  g.add(L.buildMesh(VOXEL_SOLID_MAT, { name: 'voxel_bistro_table', dropBottomAtZero: true }));
  return g;
}

export function buildVoxelChair(outdoor = true): THREE.Group {
  const g = new THREE.Group();
  const L = new VoxelLattice(0.032);
  const frame = outdoor ? P.bronze : P.woodDark;
  // Four splayed tapered legs
  for (const sx of [-1, 1]) {
    for (const sz of [-1, 1]) {
      L.fillLimb([sx * 0.20, 0.02, sz * 0.20], [sx * 0.16, 0.44, sz * 0.16], 0.022, 0.024, frame);
    }
  }
  // Seat rails & wooden seat
  L.fillBox(0, 0.45, 0, 0.42, 0.05, 0.40, outdoor ? P.wood : P.linen, { overwrite: true });
  // Continuous curved wrap-around bentwood backrest
  L.fillLimb([-0.17, 0.45, -0.17], [-0.18, 0.76, -0.19], 0.022, 0.022, frame);
  L.fillLimb([0.17, 0.45, -0.17], [0.18, 0.76, -0.19], 0.022, 0.022, frame);
  L.fillArcBand(0, 0.02, 0.23, 0.045, Math.PI * 1.15, Math.PI * 1.85, 0.67, 0.14, P.wood, true);
  g.add(L.buildMesh(VOXEL_SOLID_MAT, { name: 'voxel_chair', dropBottomAtZero: true }));
  return g;
}

function buildVoxelPatioSet(): THREE.Group {
  const g = new THREE.Group();
  g.add(buildVoxelParasol());
  g.add(buildVoxelBistroTable(0.45));
  const c1 = buildVoxelChair(true);
  c1.position.set(0, 0, 0.78);
  c1.rotation.y = Math.PI;
  const c2 = buildVoxelChair(true);
  c2.position.set(0, 0, -0.78);
  g.add(c1, c2);
  return g;
}

function buildVoxelBicycle(): THREE.Group {
  const g = new THREE.Group();
  const L = new VoxelLattice(0.032);
  // Front & rear voxel rubber tires + pale rims
  for (const wx of [-0.50, 0.50]) {
    const rOut = 0.30;
    const rIn = 0.21;
    const n = Math.ceil(rOut / L.unit);
    for (let dx = -n; dx <= n; dx++) {
      for (let dy = -n; dy <= n; dy++) {
        const d = Math.hypot(dx * L.unit, dy * L.unit);
        if (d > rOut || d < rIn - 0.03) continue;
        const pal = d > rIn ? P.charcoal : P.cream;
        L.at(wx + dx * L.unit, 0.31 + dy * L.unit, 0, pal, undefined, true);
      }
    }
    L.fillBox(wx, 0.31, 0, 0.06, 0.06, 0.10, P.steel, { overwrite: true });
  }
  // Sage pastel tubular frame
  L.fillLimb([-0.50, 0.31, 0], [-0.08, 0.34, 0], 0.024, 0.024, P.sage);
  L.fillLimb([-0.08, 0.34, 0], [0.35, 0.68, 0], 0.024, 0.024, P.sage);
  L.fillLimb([0.35, 0.68, 0], [-0.18, 0.66, 0], 0.024, 0.024, P.sage);
  L.fillLimb([-0.18, 0.66, 0], [-0.50, 0.31, 0], 0.022, 0.022, P.sage);
  L.fillLimb([0.50, 0.31, 0], [0.30, 0.88, 0], 0.024, 0.022, P.sage);
  // Handlebars & saddle
  L.fillLimb([0.28, 0.88, -0.24], [0.28, 0.88, 0.24], 0.022, 0.022, P.steel);
  L.fillBox(-0.20, 0.77, 0, 0.22, 0.06, 0.12, P.bark, { overwrite: true });
  // Wicker front basket overflowing with pink & cream voxel flowers!
  L.fillBox(0.47, 0.76, 0, 0.20, 0.20, 0.26, P.wood, { overwrite: true });
  L.fillEllipsoid(0.47, 0.89, -0.05, 0.075, 0.065, 0.075, P.blossom, 0.2, undefined, true);
  L.fillEllipsoid(0.49, 0.90, 0.06, 0.07, 0.065, 0.07, P.cream, 0.2, undefined, true);
  L.fillEllipsoid(0.44, 0.88, 0.01, 0.065, 0.055, 0.065, P.grass, 0.2, undefined, true);
  g.add(L.buildMesh(VOXEL_SOLID_MAT, { name: 'voxel_bicycle', dropBottomAtZero: true }));
  return g;
}

function buildVoxelStreetSign(): THREE.Group {
  const g = new THREE.Group();
  const L = new VoxelLattice(0.045);
  L.fillCylinder(0, 0, 0, 0.09, 0.07, 0.22, P.charcoal);
  L.fillCylinder(0, 0.22, 0, 0.045, 0.045, 3.65, P.charcoal);
  L.fillCylinder(0, 3.85, 0, 0.07, 0.05, 0.10, P.brass, { overwrite: true });
  // Two iconic Shanghai-style blue-white street sign plates
  L.fillBox(0.46, 3.40, 0, 1.18, 0.40, 0.06, P.blueSign, { overwrite: true });
  L.fillBox(0.46, 2.90, 0, 1.18, 0.36, 0.06, P.blueSign, { overwrite: true });
  g.add(L.buildMesh(VOXEL_SOLID_MAT, { name: 'voxel_street_sign', dropBottomAtZero: true }));

  const s1 = createSignPlane(['甜果街  Sweet St.'], 1.12, 0.32, {
    color: '#fff8ec',
    fontSize: 96,
    weight: '700',
  });
  s1.position.set(0.46, 3.40, 0.038);
  const s2 = createSignPlane(['好日子巷  Good Days Ln.'], 1.12, 0.28, {
    color: '#f4efe2',
    fontSize: 82,
    weight: '600',
  });
  s2.position.set(0.46, 2.90, 0.038);
  g.add(s1, s2);
  return g;
}

function buildVoxelAFrameSign(): THREE.Group {
  const g = new THREE.Group();
  const L = new VoxelLattice(0.032);
  L.fillLimb([-0.28, 0.02, 0.22], [-0.28, 0.88, 0.02], 0.024, 0.024, P.wood);
  L.fillLimb([0.28, 0.02, 0.22], [0.28, 0.88, 0.02], 0.024, 0.024, P.wood);
  L.fillLimb([-0.28, 0.02, -0.22], [-0.28, 0.88, -0.02], 0.024, 0.024, P.wood);
  L.fillLimb([0.28, 0.02, -0.22], [0.28, 0.88, -0.02], 0.024, 0.024, P.wood);
  L.fillBox(0, 0.54, 0.10, 0.56, 0.68, 0.04, P.charcoal, { overwrite: true });
  L.fillBox(0, 0.54, -0.10, 0.56, 0.68, 0.04, P.woodDark, { overwrite: true });
  g.add(L.buildMesh(VOXEL_SOLID_MAT, { name: 'voxel_aframe', dropBottomAtZero: true }));

  const text = createSignPlane(['COOL CORNER', '456 VOXEL FRUITS', 'FRESH MILKSHAKES'], 0.48, 0.58, {
    color: '#fff6e8',
    subColor: '#f4baa8',
    fontSize: 96,
    serif: true,
  });
  text.position.set(0, 0.54, 0.13);
  g.add(text);
  return g;
}

function buildVoxelStreetLamp(): { group: THREE.Group; light: THREE.PointLight } {
  const g = new THREE.Group();
  const L = new VoxelLattice(0.05);
  L.fillCylinder(0, 0, 0, 0.16, 0.11, 0.34, P.charcoal);
  L.fillCylinder(0, 0.34, 0, 0.055, 0.048, 3.05, P.charcoal);
  L.fillCylinder(0, 3.36, 0, 0.10, 0.10, 0.08, P.brass, { overwrite: true });
  L.fillCylinder(0, 3.84, 0, 0.14, 0.04, 0.09, P.charcoal, { overwrite: true });
  g.add(L.buildMesh(VOXEL_SOLID_MAT, { name: 'voxel_lamp_post', dropBottomAtZero: true }));

  const B = new VoxelLattice(0.05);
  B.fillEllipsoid(0, 3.63, 0, 0.22, 0.22, 0.22, P.lamp);
  g.add(B.buildMesh(VOXEL_GLOW_MAT, { name: 'voxel_lamp_globe', castShadow: false }));

  const light = new THREE.PointLight('#ffdca0', 0.22, 10, 1.5);
  light.position.set(0, 3.6, 0);
  g.add(light);
  return { group: g, light };
}

function buildVoxelNeighborBuilding(
  w: number,
  h: number,
  d: number,
  warmTone: boolean,
  awningColor: 'blush' | 'sage',
  windowMat: THREE.MeshStandardMaterial,
): THREE.Group {
  const g = new THREE.Group();
  const u = 0.24;
  const L = new VoxelLattice(u);
  const bodyPal = warmTone ? P.backdropWarm : P.backdrop;

  // Main stepped stone building facade
  L.fillBox(0, h / 2, 0, w, h, d, bodyPal);
  // Ground floor stone plinth & recessed cornice bands
  L.fillBox(0, 0.36, 0, w + 0.18, 0.72, d + 0.18, P.coping, { overwrite: true });
  L.fillBox(0, h - 0.24, 0, w + 0.24, 0.42, d + 0.24, P.wall, { overwrite: true });
  L.fillBox(0, 3.1, 0, w + 0.16, 0.24, d + 0.16, P.wall, { overwrite: true });

  // Ground-floor striped voxel cafe/boutique awning along +Z front
  const awnPal = awningColor === 'blush' ? P.blush : P.sage;
  for (let ix = -Math.floor((w * 0.42) / u); ix <= Math.floor((w * 0.42) / u); ix++) {
    const stripe = Math.abs(ix) % 2 === 0 ? awnPal : P.cream;
    L.set(ix, Math.round(2.65 / u), Math.round((d / 2 + 0.24) / u), stripe, undefined, true);
    L.set(ix, Math.round(2.48 / u), Math.round((d / 2 + 0.46) / u), stripe, undefined, true);
  }

  // Separate glowing-capable window panes (cool sky-blue in Daylight, warm glowing amber in Golden Dusk!)
  const winGeo = new THREE.BoxGeometry(1, 1, 1);
  const groundWin = new THREE.Mesh(winGeo, windowMat);
  groundWin.scale.set(w * 0.72, 1.65, 0.16);
  groundWin.position.set(0, 1.45, d / 2 + 0.02);
  g.add(groundWin);

  // Upper-floor gridded recessed windows with timber frames & tiny planter sills!
  const cols = Math.max(2, Math.floor((w - 1.2) / 1.8));
  const rows = Math.max(1, Math.floor((h - 4.0) / 2.4));
  for (let r = 0; r < rows; r++) {
    const wy = 4.5 + r * 2.35;
    for (let c = 0; c < cols; c++) {
      const wx = -((cols - 1) * 1.7) / 2 + c * 1.7;
      const pane = new THREE.Mesh(winGeo, windowMat);
      pane.scale.set(0.96, 1.42, 0.16);
      pane.position.set(wx, wy, d / 2 + 0.02);
      g.add(pane);
      L.fillBox(wx, wy - 0.82, d / 2 + 0.12, 1.15, 0.18, 0.28, P.wall, { overwrite: true });
      if ((r + c) % 2 === 0) {
        L.fillBox(wx, wy - 0.58, d / 2 + 0.16, 0.65, 0.24, 0.20, P.grass, { overwrite: true });
      }
    }
  }

  g.add(L.buildMesh(VOXEL_SOLID_MAT, { name: 'voxel_neighbor_building', dropBottomAtZero: true }));
  return g;
}

function buildVoxelParkBench(): THREE.Group {
  const g = new THREE.Group();
  const L = new VoxelLattice(0.045);
  // Cast-bronze side legs & armrests
  for (const sx of [-0.72, 0.72]) {
    L.fillBox(sx, 0.22, 0.16, 0.09, 0.44, 0.09, P.charcoal);
    L.fillBox(sx, 0.22, -0.18, 0.09, 0.44, 0.09, P.charcoal);
    L.fillBox(sx, 0.62, -0.22, 0.09, 0.42, 0.09, P.charcoal);
    L.fillBox(sx, 0.56, 0.0, 0.08, 0.06, 0.46, P.bronze, { overwrite: true });
  }
  // Warm blonde-oak slatted seat & backrest
  L.fillBox(0, 0.44, 0.02, 1.66, 0.08, 0.44, P.wood, { overwrite: true });
  L.fillBox(0, 0.72, -0.22, 1.66, 0.26, 0.08, P.wood, { overwrite: true });
  g.add(L.buildMesh(VOXEL_SOLID_MAT, { name: 'voxel_park_bench', dropBottomAtZero: true }));
  return g;
}

function buildVoxelFountain(): THREE.Group {
  const g = new THREE.Group();
  const L = new VoxelLattice(0.085);
  // Outer octagonal-round limestone fountain basin rim
  L.fillCylinder(0, 0, 0, 1.85, 1.88, 0.52, P.trough, { hollow: true, wall: 2 });
  L.fillCylinder(0, 0.50, 0, 1.92, 1.92, 0.10, P.coping, { overwrite: true, hollow: true, wall: 2 });
  // Sparkling sunlit aqua voxel water pool
  L.fillCylinder(0, 0.14, 0, 1.64, 1.64, 0.28, ['#9ed9e8', '#b2e3ef', '#8ecfe0'], { overwrite: true });
  // Tiered limestone pedestal + top water bowl + rising water jet
  L.fillCylinder(0, 0.16, 0, 0.44, 0.34, 0.96, P.trough, { overwrite: true });
  L.fillCylinder(0, 1.04, 0, 0.88, 0.96, 0.20, P.coping, { overwrite: true });
  L.fillCylinder(0, 1.18, 0, 0.74, 0.74, 0.10, ['#b6e6f2', '#d2f2fa'], { overwrite: true });
  L.fillCylinder(0, 1.24, 0, 0.18, 0.12, 0.44, ['#d4f4fc', '#eefbff'], { overwrite: true });
  L.fillEllipsoid(0, 1.72, 0, 0.28, 0.18, 0.28, ['#e8faff', '#c4edf8'], 0.2, undefined, true);
  g.add(L.buildMesh(VOXEL_SOLID_MAT, { name: 'voxel_fountain', dropBottomAtZero: true }));
  return g;
}

export interface StreetEnvironmentResult {
  group: THREE.Group;
  streetLights: THREE.PointLight[];
  colliders: WorldCollider[];
  swayNodes: THREE.Object3D[];
  duskWindowMat: THREE.MeshStandardMaterial;
  duskGroundGlows: THREE.Group;
}

/**
 * Builds the complete, expanded, fully-collidable COOL CORNER urban street-corner world:
 * - Rounded limestone sidewalk terrace & 2 intersecting city streets with zebra crosswalks
 * - Opposite South Pocket Park Plaza (tiered voxel fountain, park benches, trees, lampposts)
 * - Opposite West Tree-Lined Boulevard promenade & East garden terrace
 * - Every outdoor prop & building registers an exact WorldCollider so the chef never clips!
 */
export function buildCoolCornerStreetWorld(
  shopMinX: number,
  shopMaxX: number,
  shopMinZ: number,
  shopMaxZ: number,
): StreetEnvironmentResult {
  const group = new THREE.Group();
  group.name = 'cool_corner_street_world';
  const streetLights: THREE.PointLight[] = [];
  const colliders: WorldCollider[] = [];
  const swayNodes: THREE.Object3D[] = [];
  const duskWindowMat = new THREE.MeshStandardMaterial({
    color: '#bcd4dc',
    roughness: 0.45,
    metalness: 0.05,
    emissive: new THREE.Color('#ffcf8a'),
    emissiveIntensity: 0.0,
  });

  // ---- 1. VAST SUNLIT URBAN GROUND & ROUNDED-CORNER LIMESTONE SIDEWALK ----
  const roadGeo = new THREE.BoxGeometry(140, 0.28, 140);
  const roadMat = new THREE.MeshStandardMaterial({ color: '#c8cfd4', roughness: 0.96 });
  const road = new THREE.Mesh(roadGeo, roadMat);
  const roadY = -0.16;
  road.position.set(0, roadY - 0.14, 0);
  road.receiveShadow = true;
  group.add(road);

  // Rounded-corner limestone sidewalk terrace wrapping the entire COOL CORNER pavilion!
  const terraceOffset = 3.0;
  const swMinX = shopMinX - terraceOffset; // -10.45
  const swMaxX = shopMaxX + 5.2;           // +14.40 (wider East garden terrace!)
  const swMinZ = shopMinZ - 1.5;           // -5.22
  const swMaxZ = shopMaxZ + terraceOffset; // +7.45
  const cornerR = 4.5;
  const cornerCx = swMinX + cornerR;       // -5.95
  const cornerCz = swMaxZ - cornerR;       // +2.95

  const S = new VoxelLattice(0.24, true);
  const u = S.unit;
  const gx0 = Math.round(swMinX / u);
  const gx1 = Math.round(swMaxX / u);
  const gz0 = Math.round(swMinZ / u);
  const gz1 = Math.round(swMaxZ / u);

  for (let ix = gx0; ix <= gx1; ix++) {
    for (let iz = gz0; iz <= gz1; iz++) {
      const wx = ix * u;
      const wz = iz * u;
      if (wx < cornerCx && wz > cornerCz) {
        const d = Math.hypot(wx - cornerCx, wz - cornerCz);
        if (d > cornerR) continue;
        const isCurb = d > cornerR - u * 1.4;
        S.set(ix, -1, iz, isCurb ? P.curb : P.sidewalk);
        continue;
      }
      const isEdge = ix === gx0 || ix === gx1 || iz === gz0 || iz === gz1;
      const seam = (Math.abs(ix) % 5 === 0 || Math.abs(iz) % 5 === 0);
      S.set(ix, -1, iz, isEdge ? P.curb : seam ? P.coping : P.sidewalk);
    }
  }

  // ---- EXPANDED OPPOSITE SOUTH POCKET PARK PLAZA (z = +11.6 .. +19.2) ----
  const pkMinX = -11.4;
  const pkMaxX = 16.0;
  const pkMinZ = 11.4;
  const pkMaxZ = 19.2;
  for (let ix = Math.round(pkMinX / u); ix <= Math.round(pkMaxX / u); ix++) {
    for (let iz = Math.round(pkMinZ / u); iz <= Math.round(pkMaxZ / u); iz++) {
      const isEdge =
        ix === Math.round(pkMinX / u) ||
        ix === Math.round(pkMaxX / u) ||
        iz === Math.round(pkMinZ / u) ||
        iz === Math.round(pkMaxZ / u);
      const checker = (Math.floor((ix + 200) / 4) + Math.floor((iz + 200) / 4)) % 2 === 0;
      S.set(ix, -1, iz, isEdge ? P.curb : checker ? P.sidewalk : P.floor);
    }
  }

  // ---- EXPANDED OPPOSITE WEST BOULEVARD PROMENADE (x = -21.5 .. -14.4) ----
  const wbMinX = -21.5;
  const wbMaxX = -14.4;
  const wbMinZ = -8.5;
  const wbMaxZ = 19.2;
  for (let ix = Math.round(wbMinX / u); ix <= Math.round(wbMaxX / u); ix++) {
    for (let iz = Math.round(wbMinZ / u); iz <= Math.round(wbMaxZ / u); iz++) {
      const isEdge =
        ix === Math.round(wbMinX / u) ||
        ix === Math.round(wbMaxX / u) ||
        iz === Math.round(wbMinZ / u) ||
        iz === Math.round(wbMaxZ / u);
      const seam = (Math.abs(ix) % 5 === 0 || Math.abs(iz) % 5 === 0);
      S.set(ix, -1, iz, isEdge ? P.curb : seam ? P.coping : P.sidewalk);
    }
  }

  const sidewalkMesh = S.buildMesh(VOXEL_SOLID_MAT, { name: 'voxel_sidewalk', castShadow: false, receiveShadow: true });
  group.add(sidewalkMesh);

  // ---- 2. VOXEL ZEBRA CROSSWALKS (BOTH MAIN STREET & SIDE STREET!) ----
  const Z = new VoxelLattice(0.16, true);
  // Main street crosswalk connecting COOL CORNER to the South Pocket Park!
  for (let i = 0; i < 9; i++) {
    Z.fillBox(-4.6 + i * 0.96, -0.15, swMaxZ + 1.95, 0.48, 0.04, 3.0, P.marking);
  }
  // Side street crosswalk connecting COOL CORNER to the West Boulevard!
  for (let i = 0; i < 7; i++) {
    Z.fillBox(swMinX - 1.95, -0.15, -2.8 + i * 0.96, 3.0, 0.04, 0.48, P.marking);
  }
  // Dashed street centerlines along both avenues
  for (let x = -22; x <= 20; x += 3.2) {
    if (x > -15 && x < 5.5) continue;
    Z.fillBox(x, -0.15, swMaxZ + 1.95, 1.5, 0.03, 0.18, P.marking);
  }
  // Keep the paint flush with the asphalt. A full marking voxel at -0.15
  // otherwise rises to sidewalk height and hides the shoes on every stripe.
  const paint = Z.buildMesh(VOXEL_SOLID_MAT, { name: 'voxel_crosswalks', castShadow: false, receiveShadow: true });
  paint.position.y = roadY + 0.001;
  group.add(paint);

  const bollards = new VoxelLattice(0.16, true);
  // Bronze-collared street bollards framing the curved sidewalk corner (with exact colliders!)
  const bollardCoords: Array<[number, number]> = [
    [swMinX + 0.45, -1.8],
    [swMinX + 0.50, 1.5],
    [cornerCx - cornerR * 0.72, cornerCz + cornerR * 0.72],
    [-2.5, swMaxZ - 0.45],
    [2.6, swMaxZ - 0.45],
    [7.2, swMaxZ - 0.45],
    [11.8, swMaxZ - 0.45],
  ];
  for (const [bx, bz] of bollardCoords) {
    bollards.fillCylinder(bx, -0.02, bz, 0.08, 0.075, 0.82, P.charcoal);
    bollards.fillCylinder(bx, 0.62, bz, 0.085, 0.085, 0.12, P.brass, { overwrite: true });
    colliders.push({ kind: 'circle', cx: bx, cz: bz, r: 0.24 });
  }
  group.add(bollards.buildMesh(VOXEL_SOLID_MAT, { name: 'voxel_bollards', castShadow: true, receiveShadow: true }));

  // ---- 3. SIGNATURE CURVED CORNER PLANTER & TIMBER BENCH (WITH EXACT ARC COLLIDER!) ----
  const cpRadius = cornerR - 1.35;
  const curvedPlanter = buildVoxelCurvedCornerPlanter(
    cornerCx,
    cornerCz,
    cpRadius,
    Math.PI * 0.56,
    Math.PI * 0.94,
  );
  group.add(curvedPlanter);
  colliders.push({
    kind: 'arc',
    cx: cornerCx,
    cz: cornerCz,
    rIn: cpRadius - 0.36,
    rOut: cpRadius + 0.96,
    a0: Math.PI * 0.55,
    a1: Math.PI * 0.95,
  });

  // Additional stone trough planters framing the terrace & pocket park (all with exact box colliders!)
  const planters: Array<[number, number, number, number, number, 'lavender' | 'blossom']> = [
    [1.2, swMaxZ - 0.72, 2.4, 0.62, 101, 'lavender'],
    [swMaxX - 0.75, 1.0, 0.65, 2.8, 203, 'blossom'],
    [-8.6, -4.4, 2.2, 0.65, 307, 'lavender'],
    [-6.2, 12.2, 3.0, 0.68, 317, 'lavender'],
    [8.2, 12.2, 3.0, 0.68, 331, 'blossom'],
    [-15.3, 1.2, 0.68, 3.0, 347, 'lavender'],
  ];
  for (const [px, pz, pw, pd, seed, fl] of planters) {
    const p = buildVoxelPlanter(pw, pd, 0.48, seed, fl);
    p.position.set(px, 0, pz);
    group.add(p);
    colliders.push({ kind: 'box', cx: px, cz: pz, hw: pw / 2 + 0.12, hd: pd / 2 + 0.12 });
  }

  // ---- 4. OUTDOOR TERRACE PASTEL PARASOLS & BISTRO SEATING (WITH SOLID COLLIDERS!) ----
  const patioCoords: Array<[number, number, number]> = [
    [-8.95, -0.6, 0.25],
    [4.8, swMaxZ - 1.55, -0.35],
    [-1.4, swMaxZ - 1.55, 0.22],
    [11.9, 1.6, -0.18],
    [11.9, -1.8, 0.32],
  ];
  for (const [px, pz, rot] of patioCoords) {
    const set = buildVoxelPatioSet();
    set.position.set(px, 0, pz);
    set.rotation.y = rot;
    group.add(set);
    // Solid collider covering the bistro table & chairs under each parasol
    colliders.push({ kind: 'circle', cx: px, cz: pz, r: 0.96 });
  }

  // ---- 5. SOUTH POCKET PARK FOUNTAIN & PARK BENCHES (WITH SOLID COLLIDERS!) ----
  const fountain = buildVoxelFountain();
  fountain.position.set(1.2, 0, 15.2);
  group.add(fountain);
  colliders.push({ kind: 'circle', cx: 1.2, cz: 15.2, r: 2.02 });

  const benchSpecs: Array<[number, number, number]> = [
    [-2.8, 15.2, Math.PI / 2],
    [5.2, 15.2, -Math.PI / 2],
    [1.2, 12.5, 0],
    [-16.4, 5.2, Math.PI / 2],
    [-16.4, -2.0, Math.PI / 2],
  ];
  for (const [bx, bz, rot] of benchSpecs) {
    const bench = buildVoxelParkBench();
    bench.position.set(bx, 0, bz);
    bench.rotation.y = rot;
    group.add(bench);
    const rotated = Math.abs(Math.sin(rot)) > 0.7;
    colliders.push({
      kind: 'box',
      cx: bx,
      cz: bz,
      hw: rotated ? 0.42 : 0.92,
      hd: rotated ? 0.92 : 0.42,
    });
  }

  // ---- 6. LUSH MULTI-BRANCH VOXEL STREET & PARK TREES (WITH SOLID TREE-PIT COLLIDERS!) ----
  const treeSpecs: Array<[number, number, number, number]> = [
    [-9.1, -3.8, 6.4, 11],
    [13.1, 5.6, 6.6, 29],
    [13.2, -3.9, 6.1, 47],
    [-17.4, 1.4, 6.1, 63],
    [2.4, -6.2, 6.5, 83],
    // Opposite South Pocket Park & West Boulevard trees (clear of opening street-corner sightline!)
    [-9.2, 19.2, 6.4, 97],
    [11.8, 13.8, 6.5, 109],
    [-3.8, 17.8, 6.2, 127],
    [6.6, 17.6, 6.4, 139],
    [-15.6, -5.6, 6.3, 151],
  ];
  for (const [tx, tz, th, seed] of treeSpecs) {
    const pit = buildVoxelPlanter(1.25, 1.25, 0.34, seed + 5, 'none', 0.14);
    pit.position.set(tx, 0, tz);
    const tree = buildVoxelStreetTree(th, seed);
    tree.position.set(tx, 0.32, tz);
    group.add(pit, tree);
    swayNodes.push(tree);
    colliders.push({ kind: 'box', cx: tx, cz: tz, hw: 0.72, hd: 0.72 });
  }

  // ---- 7. CHARMING STREET LIFE: SHANGHAI SIGN, A-FRAME, BICYCLES, LAMPS, MONSTERAS ----
  const streetSign = buildVoxelStreetSign();
  streetSign.position.set(8.4, 0, swMaxZ - 0.85);
  streetSign.rotation.y = -0.18;
  group.add(streetSign);
  colliders.push({ kind: 'circle', cx: 8.4, cz: swMaxZ - 0.85, r: 0.30 });

  const aFrame = buildVoxelAFrameSign();
  aFrame.position.set(-3.9, 0, swMaxZ - 1.75);
  aFrame.rotation.y = -0.22;
  group.add(aFrame);
  colliders.push({ kind: 'circle', cx: -3.9, cz: swMaxZ - 1.75, r: 0.42 });

  const bikeSpecs: Array<[number, number, number]> = [
    [-8.9, 2.45, 0.72],
    [-15.6, 12.8, -0.35],
  ];
  for (const [bx, bz, rot] of bikeSpecs) {
    const bike = buildVoxelBicycle();
    bike.position.set(bx, 0, bz);
    bike.rotation.y = rot;
    group.add(bike);
    colliders.push({ kind: 'circle', cx: bx, cz: bz, r: 0.65 });
  }

  const lampCoords: Array<[number, number]> = [
    [swMinX + 0.90, 3.0],
    [13.2, swMaxZ - 0.90],
    [-6.0, 15.2],
    [8.6, 15.2],
    [-15.4, 2.8],
  ];

  // Warm Golden-Hour ground glow pools beneath streetlamps & COOL CORNER storefront (zero shadow cost!)
  const duskGroundGlows = new THREE.Group();
  duskGroundGlows.name = 'golden_hour_ground_glows';
  const glowCanvas = document.createElement('canvas');
  glowCanvas.width = 128;
  glowCanvas.height = 128;
  const gCtx = glowCanvas.getContext('2d')!;
  const rad = gCtx.createRadialGradient(64, 64, 4, 64, 64, 62);
  rad.addColorStop(0, 'rgba(255, 206, 134, 0.34)');
  rad.addColorStop(0.5, 'rgba(255, 174, 102, 0.14)');
  rad.addColorStop(1, 'rgba(255, 160, 90, 0)');
  gCtx.fillStyle = rad;
  gCtx.fillRect(0, 0, 128, 128);
  const glowTex = new THREE.CanvasTexture(glowCanvas);
  glowTex.colorSpace = THREE.SRGBColorSpace;
  const glowMat = new THREE.MeshBasicMaterial({
    map: glowTex,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
  });
  const glowPlaneGeo = new THREE.PlaneGeometry(1, 1);

  for (const [lx, lz] of lampCoords) {
    const lamp = buildVoxelStreetLamp();
    lamp.group.position.set(lx, 0, lz);
    group.add(lamp.group);
    streetLights.push(lamp.light);
    colliders.push({ kind: 'circle', cx: lx, cz: lz, r: 0.28 });

    const pool = new THREE.Mesh(glowPlaneGeo, glowMat);
    pool.rotation.x = -Math.PI / 2;
    pool.scale.set(5.4, 5.4, 1);
    pool.position.set(lx, 0.048, lz);
    duskGroundGlows.add(pool);
  }
  // Soft warm amber light spilling onto the sidewalk outside COOL CORNER's curved front pass
  const shopSpill = new THREE.Mesh(glowPlaneGeo, glowMat);
  shopSpill.rotation.x = -Math.PI / 2;
  shopSpill.scale.set(11.5, 7.6, 1);
  shopSpill.position.set(-0.6, 0.048, 4.9);
  duskGroundGlows.add(shopSpill);
  group.add(duskGroundGlows);

  for (const [mx, mz, sc] of [[-5.6, 5.1, 1.05], [8.6, 5.0, 1.1]] as Array<[number, number, number]>) {
    const m = buildVoxelMonstera(sc);
    m.position.set(mx, 0, mz);
    group.add(m);
    colliders.push({ kind: 'circle', cx: mx, cz: mz, r: 0.44 });
  }

  // ---- 8. WARM SHANGHAI-STYLE NEIGHBORING CITY CORNER BUILDINGS (ALL COLLIDABLE!) ----
  const neighbors: Array<[number, number, number, number, number, boolean, 'blush' | 'sage', number]> = [
    [-9.2, -11.4, 6.4, 9.6, 4.4, false, 'blush', 0],
    [-1.2, -12.2, 7.8, 11.8, 4.6, true, 'sage', 0],
    [7.0, -11.6, 6.6, 8.8, 4.4, false, 'blush', 0],
    [17.8, -3.5, 4.8, 10.2, 9.6, true, 'sage', -Math.PI / 2],
    // West boulevard corner shopfronts facing East toward COOL CORNER!
    [-20.6, -2.5, 6.8, 9.2, 4.6, true, 'blush', Math.PI / 2],
    [-20.6, 7.2, 7.2, 10.4, 4.6, false, 'sage', Math.PI / 2],
  ];
  for (const [nx, nz, nw, nh, nd, warm, awn, rotY] of neighbors) {
    const b = buildVoxelNeighborBuilding(nw, nh, nd, warm, awn, duskWindowMat);
    b.position.set(nx, -0.14, nz);
    b.rotation.y = rotY;
    group.add(b);
    const rotated = Math.abs(Math.sin(rotY)) > 0.7;
    colliders.push({
      kind: 'box',
      cx: nx,
      cz: nz,
      hw: (rotated ? nd : nw) / 2 + 0.25,
      hd: (rotated ? nw : nd) / 2 + 0.25,
      blocksCam: true,
    });
  }

  // ---- 9. MERGED DISTANT TWILIGHT SKYLINE (2 DRAW CALLS TOTAL INSTEAD OF 52!) ----
  const towers: Array<[number, number, number, number, number]> = [
    [-28, -26, 9, 18, 8],
    [-16, -28, 11, 24, 9],
    [-3, -30, 10, 16, 9],
    [10, -29, 12, 27, 9],
    [24, -26, 10, 20, 8],
    [32, -14, 9, 22, 10],
    [33, 2, 10, 17, 11],
    [30, 18, 9, 15, 9],
    [16, 30, 11, 19, 8],
    [-2, 32, 12, 14, 8],
    [-22, 28, 10, 18, 9],
    [-32, 14, 9, 21, 10],
    [-33, -6, 10, 16, 10],
  ];
  const SKY_L = new VoxelLattice(1.4, true);
  const WIN_L = new VoxelLattice(0.95, true);
  for (const [tx, tz, tw, th, td] of towers) {
    SKY_L.fillBox(tx, th / 2 - 0.2, tz, tw, th, td, ['#c4b8bc', '#beb3b8', '#c9bec1']);
    for (let r = 0; r < 3; r++) {
      WIN_L.fillBox(tx, th * (0.42 + r * 0.18), tz, tw * 0.56, 0.85, td + 0.35, ['#fff2d6']);
    }
  }
  group.add(SKY_L.buildMesh(VOXEL_SOLID_MAT, { name: 'merged_skyline_towers', castShadow: false, receiveShadow: false }));
  group.add(WIN_L.buildMesh(duskWindowMat, { name: 'merged_skyline_windows', castShadow: false, receiveShadow: false }));

  return { group, streetLights, colliders, swayNodes, duskWindowMat, duskGroundGlows };
}
