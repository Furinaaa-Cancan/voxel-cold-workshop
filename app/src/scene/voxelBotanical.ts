import * as THREE from 'three';
import {
  VOXEL_PALETTES as P,
  VOXEL_SOLID_MAT,
  VoxelLattice,
  voxelHash,
} from './voxelEngine.ts';

function seededRandom(seed: number): () => number {
  let s = (seed >>> 0) || 1;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

function buildPot(L: VoxelLattice, radius: number, height: number): { soilY: number } {
  const u = L.unit;
  const ny = Math.max(3, Math.round(height / u));
  const n = Math.ceil(radius / u) + 1;
  const profile = (t: number) => radius * (0.68 + 0.32 * Math.min(1, t * 1.55));
  const footTop = Math.max(0, Math.round(0.055 / u));

  for (let y = 0; y < ny; y++) {
    const t = y / Math.max(1, ny - 1);
    const r = profile(t);
    const pal = y === ny - 1 ? P.coping : y <= footTop ? P.terracotta : P.pot;
    for (let x = -n; x <= n; x++) {
      for (let z = -n; z <= n; z++) {
        const d = Math.hypot(x, z) * u;
        if (d > r + u * 0.45) continue;
        if (y === 0 || d >= r - u * 1.25) L.set(x, y, z, pal);
      }
    }
  }
  const soilY = ny - 2;
  const rs = profile(soilY / Math.max(1, ny - 1)) - u * 1.2;
  for (let x = -n; x <= n; x++) {
    for (let z = -n; z <= n; z++) {
      if (Math.hypot(x, z) * u <= rs) L.set(x, soilY, z, P.soil);
    }
  }
  return { soilY: (soilY + 0.5) * u };
}

function fillPlantMass(
  L: VoxelLattice,
  cy: number,
  halfW: number,
  halfD: number,
  height: number,
  seed: number,
  flowerKind: 'lavender' | 'blossom' | 'none' = 'lavender',
): void {
  const u = L.unit;
  const rnd = seededRandom(seed);
  const gx = Math.max(1, Math.round(halfW / u));
  const gz = Math.max(1, Math.round(halfD / u));
  const maxH = Math.max(2, Math.round(height / u));
  const base = Math.round(cy / u - 0.5);
  const tips: Array<[number, number, number]> = [];

  for (let x = -gx; x <= gx; x++) {
    for (let z = -gz; z <= gz; z++) {
      const fx = gx ? x / gx : 0;
      const fz = gz ? z / gz : 0;
      const dome = 1 - Math.max(fx * fx, fz * fz) * 0.42;
      const n = voxelHash(x * 13 + 7, z * 29 + 3, Math.round(seed));
      const top = Math.max(1, Math.round(maxH * dome * (0.48 + n * 0.68)));
      for (let k = 0; k < top; k++) {
        L.set(x, base + k, z, P.grass, (k / Math.max(1, top - 1)) * 0.72 + 0.14);
      }
      tips.push([x, base + top, z]);
    }
  }

  if (flowerKind === 'none' || !tips.length) return;
  const stemH = Math.max(1, Math.round(0.06 / u));
  const headH = Math.max(1, Math.round(0.055 / u));
  const flowerPal = flowerKind === 'blossom' ? P.blossom : P.lavender;
  const spikes = Math.max(3, Math.round(tips.length * 0.085));
  for (let i = 0; i < spikes; i++) {
    const t = tips[Math.floor(rnd() * tips.length)]!;
    for (let k = 0; k < stemH; k++) L.set(t[0], t[1] + k, t[2], P.stem);
    for (let k = 0; k < headH; k++) L.set(t[0], t[1] + stemH + k, t[2], flowerPal);
  }
}

/**
 * Multi-branch fine-voxel street tree: buttress roots, curved tapering bark trunk,
 * 7 primary branches, 14 secondary limbs, irregular sunlit-to-shaded leaf voxel clusters.
 */
export function buildVoxelStreetTree(height = 6.2, seed = 41): THREE.Group {
  const g = new THREE.Group();
  const k = height / 6.2;
  const rnd = seededRandom(seed);
  const u = Math.max(0.11, height / 48);
  const L = new VoxelLattice(u);
  const crownBase = height * 0.45;
  const shade = (y: number) => Math.min(1, Math.max(0, (y - crownBase) / (height * 0.56)));

  const trunk = height * 0.032;
  L.fillLimb([0, 0, 0], [0.04 * k, height * 0.25, 0.02 * k], trunk * 1.24, trunk, P.bark);
  L.fillLimb([0.04 * k, height * 0.25, 0.02 * k], [-0.03 * k, height * 0.48, 0.05 * k], trunk, trunk * 0.76, P.bark);
  L.fillLimb([-0.03 * k, height * 0.48, 0.05 * k], [0.06 * k, height * 0.67, 0.02 * k], trunk * 0.76, trunk * 0.44, P.bark);

  // Buttress roots grounding the trunk into the planter soil
  for (let i = 0; i < 5; i++) {
    const a = i * 2.513;
    L.fillLimb(
      [0, height * 0.032, 0],
      [Math.cos(a) * trunk * 1.8, 0.02, Math.sin(a) * trunk * 1.8],
      trunk * 0.58,
      trunk * 0.28,
      P.bark,
    );
  }

  // Primary & secondary branches + irregular voxel canopy clouds
  for (let i = 0; i < 7; i++) {
    const a = i * 2.399 + seed * 0.13;
    const level = height * (0.40 + i * 0.028);
    const spread = height * (0.16 + rnd() * 0.11);
    const tip: [number, number, number] = [
      Math.cos(a) * spread,
      height * (0.65 + rnd() * 0.15),
      Math.sin(a) * spread,
    ];
    const mid: [number, number, number] = [tip[0] * 0.36, level + height * 0.10, tip[2] * 0.36];
    L.fillLimb([0, level, 0.02 * k], mid, trunk * 0.42, trunk * 0.28, P.bark);
    L.fillLimb(mid, tip, trunk * 0.28, trunk * 0.16, P.bark);

    for (let j = 0; j < 2; j++) {
      const aa = a + (j ? 1 : -1) * (0.68 + rnd() * 0.42);
      const reach = height * (0.06 + rnd() * 0.052);
      const end: [number, number, number] = [
        tip[0] + Math.cos(aa) * reach,
        tip[1] + height * (0.03 + rnd() * 0.055),
        tip[2] + Math.sin(aa) * reach,
      ];
      L.fillLimb(tip, end, trunk * 0.16, trunk * 0.10, P.bark);
      L.fillEllipsoid(
        end[0],
        end[1],
        end[2],
        (0.46 + rnd() * 0.22) * k,
        (0.36 + rnd() * 0.15) * k,
        (0.46 + rnd() * 0.22) * k,
        P.leaf,
        0.30,
        shade,
      );
    }
    L.fillEllipsoid(
      tip[0] * 0.88,
      tip[1] + 0.14 * k,
      tip[2] * 0.88,
      (0.62 + rnd() * 0.20) * k,
      (0.46 + rnd() * 0.14) * k,
      (0.62 + rnd() * 0.20) * k,
      P.leaf,
      0.28,
      shade,
    );
  }
  L.fillEllipsoid(0.04 * k, height * 0.75, 0.02 * k, 0.82 * k, 0.56 * k, 0.82 * k, P.leaf, 0.26, shade);

  g.add(L.buildMesh(VOXEL_SOLID_MAT, { name: 'voxel_street_tree', dropBottomAtZero: true }));
  return g;
}

/**
 * Fine-voxel potted Monstera with real cut-slit leaves & rolled-rim terracotta-foot pot.
 */
export function buildVoxelMonstera(scale = 1.0): THREE.Group {
  const g = new THREE.Group();
  const L = new VoxelLattice(0.044);
  const base = buildPot(L, 0.25, 0.43);

  const width = (t: number) => Math.pow(Math.sin(Math.PI * (0.10 + 0.90 * t)), 0.70) * (1 - 0.22 * t);
  const cut = (t: number) => {
    let c = 1;
    for (const k of [0.34, 0.58, 0.80]) {
      c = Math.min(c, 1 - 0.44 * Math.exp(-Math.pow((t - k) / 0.085, 2)));
    }
    return c;
  };
  const shape = (t: number, s: number) => t >= 0.05 && t <= 1 && Math.abs(s) <= width(t) * cut(t);
  const curve = (t: number, s: number) => 0.18 * Math.sin(t * Math.PI) - 0.32 * t * t + 0.15 * s * s;

  const placements: Array<[number, number, number, number]> = [
    [-2.55, 0.52, 0.50, 0.22],
    [-0.35, 0.56, 0.50, 0.25],
    [1.15, 0.68, 0.54, 0.24],
    [2.45, 0.81, 0.55, 0.20],
    [-1.35, 0.82, 0.55, 0.21],
    [0.18, 1.04, 0.51, 0.18],
    [2.90, 1.14, 0.46, 0.15],
    [1.78, 1.24, 0.44, 0.10],
    [-0.88, 1.18, 0.42, 0.13],
    [0.76, 0.42, 0.41, 0.28],
  ];

  placements.forEach(([a, yy, len, spread], i) => {
    const tip: [number, number, number] = [Math.cos(a) * spread, base.soilY + (yy - 0.22), Math.sin(a) * spread];
    const foot: [number, number, number] = [Math.cos(a) * 0.04, base.soilY - 0.02, Math.sin(a) * 0.04];
    const mid: [number, number, number] = [tip[0] * 0.36, tip[1] - 0.18, tip[2] * 0.36];
    L.fillLimb(foot, mid, 0.012, 0.010, P.stem);
    L.fillLimb(mid, tip, 0.010, 0.008, P.stem);
    L.fillPlate(
      tip,
      [Math.cos(a), -0.36 + (i > 5 ? 0.24 : 0), Math.sin(a)],
      len * 1.16,
      len * 0.48,
      P.leaf,
      shape,
      curve,
      ((i % 3) - 1) * 0.14,
    );
  });

  g.add(L.buildMesh(VOXEL_SOLID_MAT, { name: 'voxel_monstera', dropBottomAtZero: true }));
  g.scale.setScalar(scale);
  return g;
}

/**
 * Fine-voxel stone trough planter with stone coping rim, mounded soil,
 * uneven fine-grass clumps & lavender or blush-blossom spikes.
 */
export function buildVoxelPlanter(
  w: number,
  d: number,
  h: number,
  seed = 71,
  flowerKind: 'lavender' | 'blossom' | 'none' = 'lavender',
  plantHeight?: number,
): THREE.Group {
  const g = new THREE.Group();
  const span = Math.max(w, d, h);
  let u = span > 5 ? 0.095 : span > 2.8 ? 0.072 : span > 1.2 ? 0.055 : 0.045;
  u = Math.max(0.036, Math.min(u, Math.max(h / 3, 0.036)));

  const L = new VoxelLattice(u);
  const nx = Math.max(1, Math.round(w / 2 / u));
  const nz = Math.max(1, Math.round(d / 2 / u));
  const ny = Math.max(3, Math.round(h / u));
  const wall = Math.max(1, Math.round(0.06 / u));

  for (let y = 0; y < ny; y++) {
    for (let x = -nx; x <= nx; x++) {
      for (let z = -nz; z <= nz; z++) {
        const edge = Math.min(nx - Math.abs(x), nz - Math.abs(z));
        if (y === 0 || edge < wall) {
          L.set(x, y, z, y === ny - 1 ? P.coping : P.trough);
        }
      }
    }
  }

  const inX = Math.max(0, nx - wall);
  const inZ = Math.max(0, nz - wall);
  for (let x = -inX; x <= inX; x++) {
    for (let z = -inZ; z <= inZ; z++) {
      const fx = inX ? x / inX : 0;
      const fz = inZ ? z / inZ : 0;
      const mound = Math.round((1 - fx * fx * 0.55 - fz * fz * 0.55) * Math.max(1, Math.round(0.05 / u)));
      for (let k = 0; k <= mound; k++) {
        L.set(x, ny - 2 + k, z, P.soil);
      }
    }
  }

  fillPlantMass(
    L,
    (ny - 1 + Math.max(1, Math.round(0.05 / u))) * u,
    Math.max(u, (w - 0.14) / 2),
    Math.max(u, (d - 0.14) / 2),
    plantHeight ?? Math.min(0.32, h * 0.72),
    seed,
    flowerKind,
  );

  g.add(L.buildMesh(VOXEL_SOLID_MAT, { name: 'voxel_planter', dropBottomAtZero: true }));
  return g;
}

/**
 * Signature COOL CORNER Curved Corner Stone Planter + Inward-Facing Timber Bench
 * wrapping the rounded street corner!
 */
export function buildVoxelCurvedCornerPlanter(
  cx: number,
  cz: number,
  radius: number,
  a0: number,
  a1: number,
): THREE.Group {
  const g = new THREE.Group();
  const L = new VoxelLattice(0.08);
  const u = L.unit;

  // Outer curved stone planter wall + coping rim
  L.fillArcBand(cx, cz, radius + 0.55, 0.58, a0, a1, 0, 0.44, P.trough);
  L.fillArcBand(cx, cz, radius + 0.55, 0.62, a0, a1, 0.44, 0.08, P.coping, true);
  // Soil fill inside curved planter
  L.fillArcBand(cx, cz, radius + 0.55, 0.40, a0 + 0.02, a1 - 0.02, 0.42, 0.08, P.soil, true);

  // Inner curved plaster bench base + warm blonde-oak slatted bench seat
  L.fillArcBand(cx, cz, radius, 0.42, a0 + 0.04, a1 - 0.04, 0, 0.36, P.wall);
  L.fillArcBand(cx, cz, radius, 0.48, a0 + 0.04, a1 - 0.04, 0.36, 0.08, P.wood, true);

  // Lush organic voxel grass & lavender/pink blossoms crowning the curved planter
  const steps = 22;
  for (let i = 0; i <= steps; i++) {
    const t = i / steps;
    const ang = a0 + 0.04 + t * (a1 - a0 - 0.08);
    const px = cx + Math.cos(ang) * (radius + 0.55);
    const pz = cz + Math.sin(ang) * (radius + 0.55);
    const h = 0.24 + voxelHash(i * 19, 7, 13) * 0.22;
    L.fillEllipsoid(px, 0.56 + h * 0.35, pz, 0.24, h * 0.65, 0.24, P.grass, 0.25, (wy) => (wy - 0.48) / 0.36);
    if (i % 3 === 1) {
      const gx = Math.round(px / u);
      const gz = Math.round(pz / u);
      const topY = Math.round((0.52 + h) / u);
      L.set(gx, topY, gz, P.stem, undefined, true);
      L.set(gx, topY + 1, gz, i % 6 === 1 ? P.blossom : P.lavender, undefined, true);
      L.set(gx, topY + 2, gz, i % 6 === 1 ? P.blossom : P.lavender, undefined, true);
    }
  }

  g.add(L.buildMesh(VOXEL_SOLID_MAT, { name: 'voxel_curved_corner_planter', dropBottomAtZero: true }));
  return g;
}
