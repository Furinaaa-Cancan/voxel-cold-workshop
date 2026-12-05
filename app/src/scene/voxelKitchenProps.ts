import * as THREE from 'three';
import {
  VOXEL_GLASS_MAT,
  VOXEL_PALETTES as P,
  VOXEL_SOLID_MAT,
  VoxelLattice,
  type VoxelPalette,
} from './voxelEngine.ts';

function fillCabinetBase(L: VoxelLattice, topPal: VoxelPalette = P.cream, doorPal: VoxelPalette = P.wood): void {
  // Recessed dark toe-kick plinth
  L.fillBox(0, 0.055, 0, 0.84, 0.11, 0.84, P.charcoal);
  // Warm fluted oak main cabinet body
  L.fillBox(0, 0.47, 0, 0.94, 0.72, 0.92, doorPal);
  // Subtle vertical fluting ribs on front (+Z) & back (-Z) faces
  for (let i = -3; i <= 3; i++) {
    const rx = i * 0.12;
    L.fillBox(rx, 0.44, 0.465, 0.05, 0.56, 0.03, i % 2 === 0 ? P.woodDark : doorPal, { overwrite: true });
    L.fillBox(rx, 0.44, -0.465, 0.05, 0.56, 0.03, i % 2 === 0 ? P.woodDark : doorPal, { overwrite: true });
  }
  // Upper drawer seam + horizontal matte bronze handles on front & back
  L.fillBox(0, 0.67, 0.475, 0.86, 0.025, 0.02, P.charcoal, { overwrite: true });
  L.fillBox(0, 0.75, 0.485, 0.22, 0.035, 0.04, P.bronze, { overwrite: true });
  L.fillBox(0, 0.75, -0.485, 0.22, 0.035, 0.04, P.bronze, { overwrite: true });
  // Overhanging honed stone countertop slab
  L.fillBox(0, 0.875, 0, 0.99, 0.09, 0.99, topPal, { overwrite: true });
}

const protoCache = new Map<string, THREE.Group>();

function cachedGroup(key: string, builder: () => THREE.Group): THREE.Group {
  let proto = protoCache.get(key);
  if (!proto) {
    proto = builder();
    protoCache.set(key, proto);
  }
  return proto.clone(true);
}

export function buildVoxelCounter(style: 'cream' | 'sage' = 'cream'): THREE.Group {
  return cachedGroup(`counter_${style}`, () => {
    const g = new THREE.Group();
    const L = new VoxelLattice(0.045);
    fillCabinetBase(L, style === 'sage' ? P.sage : P.cream, P.wood);
    g.add(L.buildMesh(VOXEL_SOLID_MAT, { name: 'voxel_counter', dropBottomAtZero: true }));
    return g;
  });
}

export function buildVoxelCrateStation(): THREE.Group {
  return cachedGroup('crate', () => {
    const g = new THREE.Group();
    const L = new VoxelLattice(0.042);
    fillCabinetBase(L, P.cream, P.wood);

    // Open slatted wooden produce crate resting on the counter
    const yBase = 0.92;
    L.fillBox(0, yBase + 0.025, 0, 0.82, 0.05, 0.78, P.woodDark, { overwrite: true });
    // Four corner posts
    for (const sx of [-0.38, 0.38]) {
      for (const sz of [-0.36, 0.36]) {
        L.fillBox(sx, yBase + 0.16, sz, 0.06, 0.30, 0.06, P.woodDark, { overwrite: true });
      }
    }
    // Horizontal ventilated side & back slats (front slightly lower so fruits display clearly!)
    for (const dy of [0.09, 0.19, 0.28]) {
      L.fillBox(0, yBase + dy, -0.37, 0.82, 0.055, 0.045, P.wood, { overwrite: true });
      L.fillBox(-0.39, yBase + dy, 0, 0.045, 0.055, 0.76, P.wood, { overwrite: true });
      L.fillBox(0.39, yBase + dy, 0, 0.045, 0.055, 0.76, P.wood, { overwrite: true });
      if (dy < 0.24) {
        L.fillBox(0, yBase + dy, 0.37, 0.82, 0.055, 0.045, P.wood, { overwrite: true });
      }
    }
    // Sage ceramic cultivar label badge on front of crate
    L.fillBox(0, yBase + 0.13, 0.40, 0.46, 0.10, 0.03, P.sage, { overwrite: true });
    L.fillBox(0, yBase + 0.13, 0.415, 0.38, 0.06, 0.02, P.cream, { overwrite: true });

    g.add(L.buildMesh(VOXEL_SOLID_MAT, { name: 'voxel_crate', dropBottomAtZero: true }));
    return g;
  });
}

export function buildVoxelSinkStation(): THREE.Group {
  return cachedGroup('sink', () => {
    const g = new THREE.Group();
    const L = new VoxelLattice(0.042);
    fillCabinetBase(L, P.sage, P.wood);

    // Carve out a deep recessed stainless basin!
    L.clearBox(0, 0.78, 0.04, 0.68, 0.30, 0.56);
    // Steel basin walls & floor
    L.fillBox(0, 0.64, 0.04, 0.72, 0.05, 0.60, P.steel, { overwrite: true });
    L.fillBox(0, 0.78, 0.04, 0.74, 0.26, 0.62, P.steel, { hollow: true, wall: 1 });
    // Clear inner basin air again
    L.clearBox(0, 0.81, 0.04, 0.64, 0.28, 0.52);
    // Dark drain ring at basin center
    L.fillBox(0, 0.66, 0.04, 0.10, 0.03, 0.10, P.charcoal, { overwrite: true });
    // Raised chrome rim lip
    L.fillBox(0, 0.925, -0.26, 0.78, 0.035, 0.05, P.steel, { overwrite: true });
    L.fillBox(0, 0.925, 0.34, 0.78, 0.035, 0.05, P.steel, { overwrite: true });
    L.fillBox(-0.37, 0.925, 0.04, 0.05, 0.035, 0.64, P.steel, { overwrite: true });
    L.fillBox(0.37, 0.925, 0.04, 0.05, 0.035, 0.64, P.steel, { overwrite: true });

    // Gooseneck curved chrome voxel faucet at back edge
    L.fillCylinder(0, 0.92, -0.34, 0.055, 0.05, 0.08, P.steel, { overwrite: true });
    L.fillLimb([0, 0.98, -0.34], [0, 1.32, -0.34], 0.032, 0.03, P.steel, true);
    L.fillLimb([0, 1.32, -0.34], [0, 1.44, -0.22], 0.03, 0.028, P.steel, true);
    L.fillLimb([0, 1.44, -0.22], [0, 1.42, -0.08], 0.028, 0.028, P.steel, true);
    L.fillLimb([0, 1.42, -0.08], [0, 1.30, -0.04], 0.028, 0.026, P.steel, true);
    // Brass mixer lever
    L.fillLimb([0.05, 1.02, -0.34], [0.16, 1.10, -0.30], 0.018, 0.016, P.brass, true);

    g.add(L.buildMesh(VOXEL_SOLID_MAT, { name: 'voxel_sink', dropBottomAtZero: true }));
    return g;
  });
}

export function buildVoxelChopStation(): THREE.Group {
  return cachedGroup('chop', () => {
    const g = new THREE.Group();
    const L = new VoxelLattice(0.042);
    fillCabinetBase(L, P.cream, P.wood);

    // End-grain checkered butcher block chopping board
    const u = L.unit;
    const y0 = Math.round(0.92 / u);
    for (let ix = -8; ix <= 8; ix++) {
      for (let iz = -7; iz <= 7; iz++) {
        const checker = ((Math.floor((ix + 10) / 2) + Math.floor((iz + 10) / 2)) % 2) === 0;
        L.set(ix, y0, iz, checker ? P.wood : P.woodDark, undefined, true);
        L.set(ix, y0 + 1, iz, checker ? P.wood : P.woodDark, undefined, true);
      }
    }
    // Cute ceramic prep ramekin bowl in corner
    L.fillCylinder(-0.34, 0.92, -0.32, 0.09, 0.11, 0.10, P.blush, { overwrite: true, hollow: true, wall: 1 });

    g.add(L.buildMesh(VOXEL_SOLID_MAT, { name: 'voxel_chop', dropBottomAtZero: true }));
    return g;
  });
}

export function buildVoxelKnife(): THREE.Group {
  return cachedGroup('knife', () => {
    const g = new THREE.Group();
    const L = new VoxelLattice(0.024);
    // Steel tapered chef blade
    L.fillBox(0, 0.04, -0.11, 0.024, 0.09, 0.24, P.steel, { overwrite: true });
    L.fillBox(0, 0.025, -0.24, 0.024, 0.055, 0.06, P.steel, { overwrite: true });
    // Riveted sage-wood handle
    L.fillBox(0, 0.055, 0.09, 0.044, 0.055, 0.16, P.sageDark, { overwrite: true });
    L.fillBox(0, 0.055, 0.05, 0.052, 0.024, 0.024, P.brass, { overwrite: true });
    L.fillBox(0, 0.055, 0.13, 0.052, 0.024, 0.024, P.brass, { overwrite: true });
    g.add(L.buildMesh(VOXEL_SOLID_MAT, { name: 'voxel_knife' }));
    return g;
  });
}

export function buildVoxelBlenderStation(): THREE.Group {
  return cachedGroup('blender_base', () => {
    const g = new THREE.Group();
    const L = new VoxelLattice(0.04);
    fillCabinetBase(L, P.sage, P.wood);

    // Sculpted voxel blender motor plinth (retro-boutique sage & cream!)
    L.fillCylinder(0, 0.92, 0, 0.29, 0.26, 0.10, P.charcoal, { overwrite: true });
    L.fillCylinder(0, 1.00, 0, 0.27, 0.23, 0.24, P.cream, { overwrite: true });
    // Sage accent collar & brass rotary dial
    L.fillCylinder(0, 1.22, 0, 0.24, 0.24, 0.05, P.sageDark, { overwrite: true });
    L.fillBox(0, 1.11, 0.25, 0.12, 0.12, 0.06, P.brass, { overwrite: true });
    L.fillBox(-0.14, 1.11, 0.24, 0.05, 0.05, 0.05, P.blush, { overwrite: true });

    g.add(L.buildMesh(VOXEL_SOLID_MAT, { name: 'voxel_blender_base', dropBottomAtZero: true }));
    return g;
  });
}

export function buildVoxelDispenserStation(liquidHex: string, isIce = false): THREE.Group {
  return cachedGroup(`dispenser_${liquidHex}_${isIce}`, () => {
    const g = new THREE.Group();
    const L = new VoxelLattice(0.038);
    fillCabinetBase(L, P.cream, P.wood);

    // Oak apothecary riser stand
    L.fillCylinder(0, 0.92, 0, 0.27, 0.25, 0.14, P.woodDark, { overwrite: true });
    // Oak lid with turned brass finial
    L.fillCylinder(0, 1.56, 0, 0.29, 0.28, 0.065, P.wood, { overwrite: true });
    L.fillEllipsoid(0, 1.66, 0, 0.065, 0.065, 0.065, P.brass, 0, undefined, true);
    // Protruding brass tap spigot on front (+Z)
    L.fillBox(0, 1.12, 0.30, 0.06, 0.06, 0.14, P.brass, { overwrite: true });
    L.fillBox(0, 1.07, 0.36, 0.05, 0.10, 0.05, P.brass, { overwrite: true });
    L.fillBox(0, 1.17, 0.32, 0.12, 0.035, 0.035, P.charcoal, { overwrite: true });

    // Liquid or ice cubes inside!
    if (isIce) {
      for (let i = 0; i < 16; i++) {
        const ang = i * 1.618;
        const rad = (i % 3) * 0.065;
        const iy = 1.12 + Math.floor(i / 4) * 0.10;
        L.fillBox(
          Math.cos(ang) * rad,
          iy,
          Math.sin(ang) * rad,
          0.11,
          0.10,
          0.11,
          i % 2 === 0 ? '#e4f6fc' : '#ccecf8',
          { overwrite: true },
        );
      }
    } else {
      L.fillCylinder(0, 1.07, 0, 0.22, 0.22, 0.44, [liquidHex], { overwrite: true });
    }
    g.add(L.buildMesh(VOXEL_SOLID_MAT, { name: 'voxel_dispenser', dropBottomAtZero: true }));

    // Translucent voxel glass vessel cylinder
    const G = new VoxelLattice(0.038);
    G.fillCylinder(0, 1.06, 0, 0.27, 0.27, 0.50, ['#eef8f7'], { hollow: true, wall: 1 });
    g.add(G.buildMesh(VOXEL_GLASS_MAT, { name: 'voxel_dispenser_glass', castShadow: false }));
    return g;
  });
}

export function buildVoxelCupStation(): THREE.Group {
  return cachedGroup('cups', () => {
    const g = new THREE.Group();
    const L = new VoxelLattice(0.038);
    fillCabinetBase(L, P.cream, P.wood);

    // Two nested voxel takeaway cup stacks
    for (const [cx, cz, h] of [[-0.22, -0.06, 0.34], [0.05, -0.10, 0.26]] as Array<[number, number, number]>) {
      L.fillCylinder(cx, 0.92, cz, 0.11, 0.135, h, P.linen, { overwrite: true });
      L.fillCylinder(cx, 0.92 + h, cz, 0.145, 0.145, 0.035, P.blush, { overwrite: true });
      // Subtle rim stripes for stacked cups
      for (let ry = 0.08; ry < h - 0.04; ry += 0.08) {
        L.fillCylinder(cx, 0.92 + ry, cz, 0.132, 0.132, 0.02, P.coping, { overwrite: true });
      }
    }
    // Blush ceramic tumbler with colorful striped voxel straws
    L.fillCylinder(0.28, 0.92, 0.20, 0.09, 0.10, 0.20, P.blush, { overwrite: true });
    L.fillLimb([0.26, 1.10, 0.18], [0.22, 1.36, 0.14], 0.02, 0.02, P.sage, true);
    L.fillLimb([0.30, 1.10, 0.21], [0.34, 1.38, 0.24], 0.02, 0.02, P.blushDeep, true);
    L.fillLimb([0.28, 1.10, 0.20], [0.28, 1.34, 0.20], 0.02, 0.02, P.brass, true);

    g.add(L.buildMesh(VOXEL_SOLID_MAT, { name: 'voxel_cups', dropBottomAtZero: true }));
    return g;
  });
}

export function buildVoxelPassStation(): THREE.Group {
  return cachedGroup('pass', () => {
    const g = new THREE.Group();
    const L = new VoxelLattice(0.042);
    fillCabinetBase(L, P.sage, P.wood);
    // Low brushed-bronze conveyor rail guides along left & right edges
    L.fillBox(-0.44, 0.94, 0, 0.06, 0.07, 0.96, P.bronze, { overwrite: true });
    L.fillBox(0.44, 0.94, 0, 0.06, 0.07, 0.96, P.bronze, { overwrite: true });
    // Blush-pink architectural accent stripe on the customer-facing front panel!
    L.fillBox(0, 0.50, 0.48, 0.96, 0.14, 0.04, P.blush, { overwrite: true });
    g.add(L.buildMesh(VOXEL_SOLID_MAT, { name: 'voxel_pass', dropBottomAtZero: true }));
    return g;
  });
}

export function buildVoxelTrashStation(): THREE.Group {
  return cachedGroup('trash', () => {
    const g = new THREE.Group();
    const L = new VoxelLattice(0.04);
    // Rounded sage-charcoal pedal bin
    L.fillCylinder(0, 0.0, 0, 0.30, 0.33, 0.74, P.charcoal);
    L.fillCylinder(0, 0.74, 0, 0.34, 0.30, 0.08, P.sageDark, { overwrite: true });
    L.fillBox(0, 0.82, 0, 0.24, 0.04, 0.10, P.steel, { overwrite: true });
    // Foot pedal
    L.fillBox(0, 0.06, 0.34, 0.18, 0.05, 0.10, P.steel, { overwrite: true });
    g.add(L.buildMesh(VOXEL_SOLID_MAT, { name: 'voxel_trash', dropBottomAtZero: true }));
    return g;
  });
}

export interface VoxelChefRig {
  root: THREE.Group;
  body: THREE.Group;
  hat: THREE.Group;
  leftArm: THREE.Group;
  rightArm: THREE.Group;
  leftLeg: THREE.Group;
  rightLeg: THREE.Group;
  holdAnchor: THREE.Group;
}

export function buildVoxelChef(): VoxelChefRig {
  const root = new THREE.Group();
  const body = new THREE.Group();
  root.add(body);

  // Torso, neckerchief, cute pixel head with eyes & blush cheeks
  const L = new VoxelLattice(0.036);
  // Crisp white chef apron & tunic
  L.fillCylinder(0, 0.28, 0, 0.24, 0.20, 0.52, P.cream);
  // Blush apron front pocket
  L.fillBox(0, 0.46, 0.22, 0.22, 0.15, 0.05, P.blush, { overwrite: true });
  // Sage neckerchief collar
  L.fillCylinder(0, 0.78, 0, 0.21, 0.21, 0.09, P.sage, { overwrite: true });
  // Warm rounded voxel head
  L.fillEllipsoid(0, 1.07, 0, 0.23, 0.22, 0.22, P.skin, 0, undefined, true);
  // Warm chestnut voxel hair back & bangs
  L.fillEllipsoid(0, 1.12, -0.05, 0.23, 0.19, 0.20, P.bark, 0, undefined, true);
  // Expressive pixel eyes & rosy cheeks facing +Z
  L.fillBox(-0.085, 1.07, 0.21, 0.045, 0.055, 0.04, P.charcoal, { overwrite: true });
  L.fillBox(0.085, 1.07, 0.21, 0.045, 0.055, 0.04, P.charcoal, { overwrite: true });
  L.fillBox(-0.145, 1.01, 0.19, 0.06, 0.04, 0.04, P.blushDeep, { overwrite: true });
  L.fillBox(0.145, 1.01, 0.19, 0.06, 0.04, 0.04, P.blushDeep, { overwrite: true });
  body.add(L.buildMesh(VOXEL_SOLID_MAT, { name: 'voxel_chef_body' }));

  // Separate bouncy pleated voxel chef toque!
  const hat = new THREE.Group();
  const H = new VoxelLattice(0.036);
  H.fillCylinder(0, 1.25, 0, 0.21, 0.22, 0.14, P.cream);
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * Math.PI * 2;
    H.fillEllipsoid(Math.cos(a) * 0.12, 1.44, Math.sin(a) * 0.12, 0.13, 0.13, 0.13, P.cream);
  }
  H.fillEllipsoid(0, 1.49, 0, 0.18, 0.13, 0.18, P.cream);
  hat.add(H.buildMesh(VOXEL_SOLID_MAT, { name: 'voxel_chef_hat' }));
  body.add(hat);

  // Articulated voxel arms
  const makeArm = (side: number) => {
    const g = new THREE.Group();
    g.position.set(side * 0.28, 0.68, 0.02);
    const A = new VoxelLattice(0.036, true);
    A.fillBox(0, -0.06, 0, 0.11, 0.22, 0.11, P.cream);
    A.fillBox(0, -0.19, 0, 0.095, 0.10, 0.095, P.skin);
    g.add(A.buildMesh(VOXEL_SOLID_MAT, { name: 'voxel_chef_arm' }));
    body.add(g);
    return g;
  };
  const leftArm = makeArm(-1);
  const rightArm = makeArm(1);

  // Articulated voxel legs
  const makeLeg = (side: number) => {
    const g = new THREE.Group();
    g.position.set(side * 0.11, 0.28, 0);
    const LG = new VoxelLattice(0.036, true);
    LG.fillBox(0, -0.10, 0, 0.12, 0.22, 0.12, P.charcoal);
    LG.fillBox(0, -0.23, 0.02, 0.13, 0.08, 0.16, P.bark);
    g.add(LG.buildMesh(VOXEL_SOLID_MAT, { name: 'voxel_chef_leg' }));
    root.add(g);
    return g;
  };
  const leftLeg = makeLeg(-1);
  const rightLeg = makeLeg(1);

  const holdAnchor = new THREE.Group();
  holdAnchor.position.set(0, 0.88, 0.44);
  body.add(holdAnchor);

  return { root, body, hat, leftArm, rightArm, leftLeg, rightLeg, holdAnchor };
}
