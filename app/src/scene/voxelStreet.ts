import * as THREE from 'three';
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
  // Shopfront ground window glass
  L.fillBox(0, 1.45, d / 2 - 0.04, w * 0.72, 1.65, 0.20, P.windowGlass, { overwrite: true });

  // Upper-floor gridded recessed windows with timber frames & tiny planter sills!
  const cols = Math.max(2, Math.floor((w - 1.2) / 1.8));
  const rows = Math.max(1, Math.floor((h - 4.0) / 2.4));
  for (let r = 0; r < rows; r++) {
    const wy = 4.5 + r * 2.35;
    for (let c = 0; c < cols; c++) {
      const wx = -((cols - 1) * 1.7) / 2 + c * 1.7;
      L.fillBox(wx, wy, d / 2 - 0.04, 0.96, 1.44, 0.20, P.windowGlass, { overwrite: true });
      L.fillBox(wx, wy - 0.82, d / 2 + 0.12, 1.15, 0.18, 0.28, P.wall, { overwrite: true });
      if ((r + c) % 2 === 0) {
        L.fillBox(wx, wy - 0.58, d / 2 + 0.16, 0.65, 0.24, 0.20, P.grass, { overwrite: true });
      }
    }
  }

  g.add(L.buildMesh(VOXEL_SOLID_MAT, { name: 'voxel_neighbor_building', dropBottomAtZero: true }));
  return g;
}

export interface StreetEnvironmentResult {
  group: THREE.Group;
  streetLights: THREE.PointLight[];
}

/**
 * Builds the complete, lush, voxel-crafted COOL CORNER street-corner neighborhood:
 * rounded limestone sidewalk, 2 intersecting streets with zebra crosswalks, curved corner
 * planter & bench, 5 multi-branch voxel street trees, pink parasols & bistro tables,
 * Shanghai corner street sign, A-frame menu, vintage bicycle, lampposts, and warm city backdrop!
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

  // ---- 1. SUNLIT URBAN ASPHALT & ROUNDED-CORNER LIMESTONE SIDEWALK ----
  const roadGeo = new THREE.BoxGeometry(46, 0.28, 38);
  const roadMat = new THREE.MeshStandardMaterial({ color: '#cfd4d8', roughness: 0.96 });
  const road = new THREE.Mesh(roadGeo, roadMat);
  road.position.set(1.0, -0.30, 1.5);
  road.receiveShadow = true;
  group.add(road);

  // Rounded-corner limestone sidewalk terrace wrapping the entire COOL CORNER pavilion!
  const terraceOffset = 3.0;
  const swMinX = shopMinX - terraceOffset; // -10.45
  const swMaxX = shopMaxX + 2.4;           // +11.60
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
      // Clip front-left corner into a smooth voxel curve!
      if (wx < cornerCx && wz > cornerCz) {
        const d = Math.hypot(wx - cornerCx, wz - cornerCz);
        if (d > cornerR) continue;
        const isCurb = d > cornerR - u * 1.4;
        S.set(ix, -1, iz, isCurb ? P.curb : P.sidewalk);
        continue;
      }
      const isEdge = ix === gx0 || ix === gx1 || iz === gz0 || iz === gz1;
      // Subtle 1.2m paver tile seam variation
      const seam = (Math.abs(ix) % 5 === 0 || Math.abs(iz) % 5 === 0);
      S.set(ix, -1, iz, isEdge ? P.curb : seam ? P.coping : P.sidewalk);
    }
  }
  const sidewalkMesh = S.buildMesh(VOXEL_SOLID_MAT, { name: 'voxel_sidewalk', castShadow: false, receiveShadow: true });
  sidewalkMesh.position.y = 0.04;
  group.add(sidewalkMesh);

  // ---- 2. VOXEL ZEBRA CROSSWALKS (BOTH MAIN STREET & SIDE STREET!) ----
  const Z = new VoxelLattice(0.16, true);
  // Main street crosswalk along South (+Z)
  for (let i = 0; i < 8; i++) {
    Z.fillBox(-4.4 + i * 0.96, -0.15, swMaxZ + 2.0, 0.48, 0.04, 2.8, P.marking);
  }
  // Side street crosswalk along West (-X)
  for (let i = 0; i < 6; i++) {
    Z.fillBox(swMinX - 2.0, -0.15, -2.4 + i * 0.96, 2.6, 0.04, 0.48, P.marking);
  }
  // Bronze-collared street bollards framing the curved sidewalk corner
  const bollardCoords: Array<[number, number]> = [
    [swMinX + 0.45, -1.8],
    [swMinX + 0.50, 1.5],
    [cornerCx - cornerR * 0.72, cornerCz + cornerR * 0.72],
    [-2.5, swMaxZ - 0.45],
    [2.6, swMaxZ - 0.45],
    [7.2, swMaxZ - 0.45],
  ];
  for (const [bx, bz] of bollardCoords) {
    Z.fillCylinder(bx, -0.02, bz, 0.08, 0.075, 0.82, P.charcoal);
    Z.fillCylinder(bx, 0.62, bz, 0.085, 0.085, 0.12, P.brass, { overwrite: true });
  }
  group.add(Z.buildMesh(VOXEL_SOLID_MAT, { name: 'voxel_crosswalks_bollards', castShadow: true, receiveShadow: true }));

  // ---- 3. SIGNATURE CURVED CORNER PLANTER & TIMBER BENCH (ZERO OVERLAP WITH GLASS CORNER!) ----
  const curvedPlanter = buildVoxelCurvedCornerPlanter(
    cornerCx,
    cornerCz,
    cornerR - 1.35,
    Math.PI * 0.56,
    Math.PI * 0.94,
  );
  group.add(curvedPlanter);

  // Additional stone trough planters framing the terrace
  const pFront = buildVoxelPlanter(2.4, 0.62, 0.48, 101, 'lavender');
  pFront.position.set(1.2, 0, swMaxZ - 0.72);
  const pRight = buildVoxelPlanter(0.65, 2.8, 0.48, 203, 'blossom');
  pRight.position.set(swMaxX - 0.75, 0, 1.0);
  const pBack = buildVoxelPlanter(2.2, 0.65, 0.48, 307, 'lavender');
  pBack.position.set(-8.6, 0, -4.4);
  group.add(pFront, pRight, pBack);

  // ---- 4. OUTDOOR TERRACE PASTEL PARASOLS & BISTRO SEATING ----
  const patioCoords: Array<[number, number, number]> = [
    [-8.95, -0.6, 0.25],
    [4.8, swMaxZ - 1.55, -0.35],
    [-1.4, swMaxZ - 1.55, 0.22],
  ];
  for (const [px, pz, rot] of patioCoords) {
    const set = buildVoxelPatioSet();
    set.position.set(px, 0, pz);
    set.rotation.y = rot;
    group.add(set);
  }

  // ---- 5. LUSH MULTI-BRANCH VOXEL STREET TREES (CASTING DAPPLED SUNLIGHT!) ----
  const treeSpecs: Array<[number, number, number, number]> = [
    [-9.1, -3.8, 6.4, 11],
    [10.4, 5.4, 6.6, 29],
    [10.5, -3.9, 6.1, 47],
    [-11.8, 5.4, 5.8, 63],
    [2.4, -6.2, 6.5, 83],
  ];
  for (const [tx, tz, th, seed] of treeSpecs) {
    const pit = buildVoxelPlanter(1.25, 1.25, 0.34, seed + 5, 'none', 0.14);
    pit.position.set(tx, 0, tz);
    const tree = buildVoxelStreetTree(th, seed);
    tree.position.set(tx, 0.32, tz);
    group.add(pit, tree);
  }

  // ---- 6. CHARMING STREET LIFE: SHANGHAI STREET SIGN, A-FRAME, BICYCLE, LAMPS, MONSTERA ----
  const streetSign = buildVoxelStreetSign();
  streetSign.position.set(8.4, 0, swMaxZ - 0.85);
  streetSign.rotation.y = -0.18;
  group.add(streetSign);

  const aFrame = buildVoxelAFrameSign();
  aFrame.position.set(-3.9, 0, swMaxZ - 1.75);
  aFrame.rotation.y = -0.22;
  group.add(aFrame);

  const bike = buildVoxelBicycle();
  bike.position.set(-8.9, 0, 2.45);
  bike.rotation.y = 0.72;
  group.add(bike);

  for (const [lx, lz] of [[swMinX + 0.90, 3.0], [10.4, swMaxZ - 0.90]] as Array<[number, number]>) {
    const lamp = buildVoxelStreetLamp();
    lamp.group.position.set(lx, 0, lz);
    group.add(lamp.group);
    streetLights.push(lamp.light);
  }

  // Potted voxel monsteras welcoming guests at the terrace doorway
  for (const [mx, mz, sc] of [[-5.6, 5.1, 1.05], [8.6, 5.0, 1.1]] as Array<[number, number, number]>) {
    const m = buildVoxelMonstera(sc);
    m.position.set(mx, 0, mz);
    group.add(m);
  }

  // ---- 7. WARM SHANGHAI-STYLE NEIGHBORING CITY CORNER BUILDINGS (BACKGROUND HORIZON) ----
  const neighbors: Array<[number, number, number, number, number, boolean, 'blush' | 'sage']> = [
    [-8.8, -11.4, 6.2, 9.6, 4.4, false, 'blush'],
    [-1.2, -12.2, 7.6, 11.8, 4.6, true, 'sage'],
    [6.8, -11.6, 6.4, 8.8, 4.4, false, 'blush'],
    [15.4, -3.5, 4.8, 10.2, 9.6, true, 'sage'],
  ];
  for (const [nx, nz, nw, nh, nd, warm, awn] of neighbors) {
    const b = buildVoxelNeighborBuilding(nw, nh, nd, warm, awn);
    b.position.set(nx, -0.14, nz);
    group.add(b);
  }

  return { group, streetLights };
}
