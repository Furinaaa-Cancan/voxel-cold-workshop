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
    const u = .005;
    const steel = new VoxelLattice(u);
    // A petty knife: a low heel, a long bevel and a stepped point.
    for (let z = -60; z <= 1; z++) {
      const tip = Math.max(0, (-z - 44) / 16);
      const edge = Math.round(5 * tip * tip);
      const spine = Math.round(13 - 8 * tip * tip);
      for (let y = edge; y <= spine; y++) {
        const band = y - edge;
        const color = band === 0 ? '#ecf2ed' : band < 3 ? '#bdcfcb' : y === spine ? '#859a9a' : '#a6bab9';
        steel.set(0, y, z, color);
        if (band > 2) steel.set(1, y, z, color);
      }
    }
    const wood = new VoxelLattice(u);
    for (let z = 2; z <= 34; z++) {
      const t = (z - 2) / 32;
      const radius = .8 + .18 * Math.sin(t * Math.PI) - .22 * Math.max(0,(t-.86)/.14);
      for (let x = -4; x <= 4; x++) for (let y = 5; y <= 14; y++) {
        if ((x / (3.6*radius))**2 + ((y-9.5) / (4.2*radius))**2 > 1) continue;
        const rivet=(z===11 || z===27) && y===10;
        const grain=(y + Math.floor(z/13))%4 === 0;
        wood.set(x,y,z,z<5?'#a7aaa0':rivet?'#d7b97e':grain?'#664631':'#81593d');
      }
    }
    g.add(steel.buildMesh(new THREE.MeshStandardMaterial({vertexColors:true,metalness:.22,roughness:.46}),{name:'steel'}));
    g.add(wood.buildMesh(VOXEL_SOLID_MAT,{name:'walnut'}));
    return g;
  });
}

/** Right hand in the knife's own coordinates, with the thumb opposing the index finger. */
export function buildKnifeHand(): THREE.Group {
  return cachedGroup('paring-hand', () => {
    const hand = new THREE.Group();
    const skin = new VoxelLattice(.0045, true);
    const warm = '#dcaa86', light = '#e9ba96', crease = '#ca9476';
    skin.fillEllipsoid(.028,.066,.084,.031,.027,.056,warm);
    skin.fillLimb([.029,.066,.089],[.051,.078,.142],.026,.023,warm);
    for (let i=0;i<4;i++) {
      const z=.036+i*.023, r=.0115-i*.00065;
      skin.fillLimb([.020,.070,z],[.023,.039,z-.004],r*1.12,r,warm);
      skin.fillLimb([.023,.039,z-.004],[.008,.030,z-.006],r,r*.88,crease);
      skin.fillLimb([.008,.030,z-.006],[-.008,.038,z-.007],r*.88,r*.8,light);
      skin.fillEllipsoid(.023,.081,z+.003,.012,.009,.014,light);
    }
    skin.fillLimb([.019,.082,.085],[-.016,.074,.054],.014,.012,light);
    skin.fillLimb([-.016,.074,.054],[-.016,.055,.026],.012,.010,warm);
    skin.fillEllipsoid(-.022,.061,.032,.005,.009,.009,'#efd0ad');
    hand.add(skin.buildMesh(VOXEL_SOLID_MAT,{name:'paring-hand'}));
    return hand;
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

const REM_PAL = {
  hair: ['#7ec4f6', '#72baf0', '#8ad0ff', '#69b0ea'] as const,
  hairShade: ['#5a9fd8', '#5094ce', '#63a8e0'] as const,
  dress: ['#1e212b', '#252936', '#1a1d26'] as const,
  apron: ['#fcfdff', '#f4f7fc', '#eef3fa'] as const,
  ribbon: ['#7ebcf2', '#8cc8fa', '#6eb0ea'] as const,
  pink: ['#f07aa6', '#f68cb4', '#e56c98'] as const,
  eye: ['#2c6cd6', '#3a7be6'] as const,
  skin: ['#fde4d6', '#fae0d0', '#ffe9dc'] as const,
  blush: ['#f5a9b4', '#f7b4be'] as const,
};

export function buildVoxelChef(): VoxelChefRig {
  const root = new THREE.Group();
  const body = new THREE.Group();
  root.add(body);

  // Fine-voxel Rem (蕾姆) in classic maid uniform & signature asymmetrical sky-blue bob!
  const L = new VoxelLattice(0.030);

  // Flared black maid skirt + delicate white lace hem
  L.fillCylinder(0, 0.27, 0, 0.295, 0.27, 0.055, REM_PAL.apron);
  L.fillCylinder(0, 0.32, 0, 0.28, 0.165, 0.30, REM_PAL.dress, { overwrite: true });

  // Fitted dark maid bodice
  L.fillCylinder(0, 0.60, 0, 0.165, 0.175, 0.22, REM_PAL.dress, { overwrite: true });

  // Crisp white maid apron (front skirt panel, waist sash, chest bib & back bow)
  L.fillBox(0, 0.45, 0.20, 0.27, 0.27, 0.09, REM_PAL.apron, { overwrite: true });
  L.fillBox(0, 0.69, 0.155, 0.16, 0.15, 0.06, REM_PAL.apron, { overwrite: true });
  L.fillCylinder(0, 0.585, 0, 0.185, 0.185, 0.05, REM_PAL.apron, { overwrite: true });
  // Cute white maid waist bow at the back (-Z)
  L.fillBox(-0.07, 0.59, -0.21, 0.10, 0.08, 0.06, REM_PAL.apron, { overwrite: true });
  L.fillBox(0.07, 0.59, -0.21, 0.10, 0.08, 0.06, REM_PAL.apron, { overwrite: true });
  L.fillBox(0, 0.58, -0.20, 0.06, 0.06, 0.06, REM_PAL.apron, { overwrite: true });

  // Crisp white collar & signature sky-blue neck ribbon bow
  L.fillCylinder(0, 0.80, 0, 0.185, 0.16, 0.06, REM_PAL.apron, { overwrite: true });
  L.fillBox(0, 0.78, 0.175, 0.13, 0.06, 0.05, REM_PAL.ribbon, { overwrite: true });
  L.fillBox(0, 0.72, 0.185, 0.05, 0.09, 0.04, REM_PAL.ribbon, { overwrite: true });

  // Fair rounded voxel head
  L.fillEllipsoid(0, 1.07, 0, 0.215, 0.205, 0.205, REM_PAL.skin, 0, undefined, true);

  // Signature sky-blue short bob hair (crown, rounded back & cheek-framing side locks)
  L.fillEllipsoid(0, 1.135, -0.04, 0.245, 0.22, 0.225, REM_PAL.hair, 0, undefined, true);
  L.fillEllipsoid(0, 0.98, -0.08, 0.23, 0.12, 0.17, REM_PAL.hairShade, 0, undefined, true);
  // Left & right bob side-locks curving gently around the jaw
  L.fillBox(-0.205, 1.02, 0.03, 0.08, 0.24, 0.16, REM_PAL.hair, { overwrite: true });
  L.fillBox(0.205, 1.02, 0.03, 0.08, 0.24, 0.16, REM_PAL.hair, { overwrite: true });

  // Upper forehead fringe + iconic asymmetrical bangs covering her right eye (-X side facing +Z)
  L.fillBox(0, 1.21, 0.155, 0.36, 0.095, 0.12, REM_PAL.hair, { overwrite: true });
  L.fillBox(-0.095, 1.11, 0.195, 0.18, 0.15, 0.07, REM_PAL.hair, { overwrite: true });
  L.fillBox(-0.125, 1.04, 0.195, 0.11, 0.08, 0.06, REM_PAL.hair, { overwrite: true });
  // Soft wispy strand on the +X forehead edge
  L.fillBox(0.155, 1.14, 0.185, 0.07, 0.09, 0.06, REM_PAL.hair, { overwrite: true });

  // Expressive visible left eye (+X side, deep blue with crisp white specular highlight)
  L.fillBox(0.088, 1.06, 0.205, 0.062, 0.068, 0.035, REM_PAL.eye, { overwrite: true });
  L.fillBox(0.088, 1.095, 0.208, 0.068, 0.025, 0.035, REM_PAL.dress, { overwrite: true });
  L.fillBox(0.105, 1.078, 0.214, 0.028, 0.028, 0.028, '#ffffff', { overwrite: true });
  // Soft rosy cheeks
  L.fillBox(0.135, 1.005, 0.188, 0.055, 0.032, 0.035, REM_PAL.blush, { overwrite: true });
  L.fillBox(-0.135, 1.005, 0.182, 0.05, 0.03, 0.03, REM_PAL.blush, { overwrite: true });

  // Iconic pink hairclip & tiny pink floral ornament on the left side (+X)
  L.fillBox(0.155, 1.175, 0.185, 0.075, 0.04, 0.045, REM_PAL.pink, { overwrite: true });
  L.fillBox(0.205, 1.135, 0.145, 0.065, 0.065, 0.05, REM_PAL.pink, { overwrite: true });
  L.fillBox(0.215, 1.135, 0.165, 0.028, 0.028, 0.03, '#ffffff', { overwrite: true });

  body.add(L.buildMesh(VOXEL_SOLID_MAT, { name: 'voxel_rem_body' }));

  // Separate bouncy white ruffled maid headdress (replaces chef toque, keeps hat bounce!)
  const hat = new THREE.Group();
  const H = new VoxelLattice(0.030);
  // Arched white lace maid headband across the crown
  for (let i = -6; i <= 6; i++) {
    const t = i / 6;
    const x = t * 0.215;
    const y = 1.355 - t * t * 0.115;
    const z = 0.035 - Math.abs(t) * 0.035;
    H.fillBox(x, y, z, 0.05, 0.065, 0.075, REM_PAL.apron, { overwrite: true });
    // Scalloped lace frill along the top edge
    if (i % 2 === 0) {
      H.fillBox(x, y + 0.042, z + 0.01, 0.036, 0.032, 0.045, REM_PAL.apron, { overwrite: true });
    }
  }
  // Tiny dark velvet inner band & pink side accents on headdress tips
  H.fillBox(-0.22, 1.23, 0.01, 0.045, 0.045, 0.055, REM_PAL.pink, { overwrite: true });
  H.fillBox(0.22, 1.23, 0.01, 0.045, 0.045, 0.055, REM_PAL.pink, { overwrite: true });
  hat.add(H.buildMesh(VOXEL_SOLID_MAT, { name: 'voxel_rem_headdress' }));
  body.add(hat);

  // Articulated voxel arms (puffed black maid sleeve + white ruffled cuff + fair hand)
  const makeArm = (side: number) => {
    const g = new THREE.Group();
    g.position.set(side * 0.25, 0.72, 0.02);
    const A = new VoxelLattice(0.030, true);
    A.fillBox(0, -0.02, 0, 0.125, 0.12, 0.125, REM_PAL.dress);
    A.fillBox(0, -0.10, 0, 0.11, 0.06, 0.11, REM_PAL.apron, { overwrite: true });
    A.fillBox(0, -0.17, 0, 0.088, 0.10, 0.088, REM_PAL.skin, { overwrite: true });
    g.add(A.buildMesh(VOXEL_SOLID_MAT, { name: 'voxel_rem_arm' }));
    body.add(g);
    return g;
  };
  const leftArm = makeArm(-1);
  const rightArm = makeArm(1);

  // Articulated voxel legs (white knee-high stockings + black Mary Jane shoes)
  const makeLeg = (side: number) => {
    const g = new THREE.Group();
    g.position.set(side * 0.095, 0.28, 0);
    const LG = new VoxelLattice(0.030, true);
    LG.fillBox(0, -0.10, 0, 0.098, 0.21, 0.098, REM_PAL.apron);
    LG.fillBox(0, -0.23, 0.02, 0.11, 0.075, 0.145, REM_PAL.dress, { overwrite: true });
    g.add(LG.buildMesh(VOXEL_SOLID_MAT, { name: 'voxel_rem_leg' }));
    root.add(g);
    return g;
  };
  const leftLeg = makeLeg(-1);
  const rightLeg = makeLeg(1);

  const holdAnchor = new THREE.Group();
  holdAnchor.position.set(0, 0.86, 0.42);
  body.add(holdAnchor);

  return { root, body, hat, leftArm, rightArm, leftLeg, rightLeg, holdAnchor };
}
