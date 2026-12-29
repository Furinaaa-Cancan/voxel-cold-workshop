import * as THREE from 'three';
import type { WorldCollider } from '../game/kitchenSim.ts';
import { buildVoxelMonstera, buildVoxelPlanter } from './voxelBotanical.ts';
import {
  VOXEL_GLASS_MAT,
  VOXEL_GLOW_MAT,
  VOXEL_PALETTES as P,
  VOXEL_SOLID_MAT,
  VoxelLattice,
  createSignPlane,
} from './voxelEngine.ts';
import { buildVoxelBistroTable, buildVoxelChair } from './voxelStreet.ts';

function buildVoxelIceCreamLandmark(): THREE.Group {
  const g = new THREE.Group();
  const L = new VoxelLattice(0.055, true);
  const u = L.unit;

  // Voxel waffle cone tapering downward (-0.85 .. 0)
  for (let iy = -15; iy <= 0; iy++) {
    const t = (iy + 15) / 15;
    const halfW = 0.04 + t * 0.34;
    const nx = Math.ceil(halfW / u);
    for (let ix = -nx; ix <= nx; ix++) {
      for (let iz = -2; iz <= 2; iz++) {
        const checker = (ix + iy) % 3 === 0;
        L.set(ix, iy, iz, checker ? P.woodDark : P.waffle);
      }
    }
  }
  // Plump blush-pink ice cream scoop sitting on top of the cone!
  L.fillEllipsoid(0, 0.42, 0.04, 0.48, 0.56, 0.24, P.blush, 0.06, undefined, true);
  // Melting cream glaze drip wave across the scoop!
  for (let ix = -9; ix <= 9; ix++) {
    const wx = ix * u;
    const wave = 0.06 + Math.sin(wx * 12) * 0.12;
    const topY = Math.round((0.28 + Math.cos(wx * 4) * 0.06) / u);
    const botY = Math.round(wave / u);
    for (let iy = botY; iy <= topY; iy++) {
      for (let iz = 1; iz <= 4; iz++) {
        L.set(ix, iy, iz, P.cream, undefined, true);
      }
    }
  }
  // Cute cherry/berry pixel dot on top
  L.fillEllipsoid(0.06, 0.96, 0.06, 0.13, 0.12, 0.12, P.blushDeep, 0, undefined, true);

  g.add(L.buildMesh(VOXEL_SOLID_MAT, { name: 'voxel_icecream_landmark' }));
  return g;
}

function buildVoxelMenuBoard(title: string, items: string[]): THREE.Group {
  const g = new THREE.Group();
  const L = new VoxelLattice(0.032, true);
  L.fillBox(0, 0, 0, 1.04, 0.86, 0.05, P.wood);
  L.fillBox(0, 0, 0.02, 0.94, 0.76, 0.03, P.cream, { overwrite: true });
  g.add(L.buildMesh(VOXEL_SOLID_MAT, { name: 'voxel_menu_frame' }));

  const text = createSignPlane([title, ...items], 0.88, 0.70, {
    color: '#344137',
    subColor: '#6f7769',
    fontSize: 105,
    serif: true,
  });
  text.position.set(0, 0, 0.042);
  g.add(text);
  return g;
}

function buildVoxelBanquette(length: number): THREE.Group {
  const g = new THREE.Group();
  const L = new VoxelLattice(0.048);
  // Oak base with recessed dark toe-kick
  L.fillBox(0, 0.06, 0, length - 0.12, 0.12, 0.56, P.charcoal);
  L.fillBox(0, 0.24, 0, length, 0.26, 0.66, P.wood);
  // Cushioned linen seat pads divided into bays
  const bays = Math.max(2, Math.round(length / 1.1));
  const bayW = length / bays;
  for (let i = 0; i < bays; i++) {
    const bx = -length / 2 + (i + 0.5) * bayW;
    L.fillBox(bx, 0.44, 0.02, bayW - 0.05, 0.14, 0.60, P.linen, { overwrite: true });
    L.fillBox(bx, 0.78, -0.24, bayW - 0.05, 0.52, 0.16, P.linen, { overwrite: true });
  }
  g.add(L.buildMesh(VOXEL_SOLID_MAT, { name: 'voxel_banquette', dropBottomAtZero: true }));
  return g;
}

function buildVoxelWindowStool(): THREE.Group {
  const g = new THREE.Group();
  const L = new VoxelLattice(0.032);
  for (const sx of [-1, 1]) {
    for (const sz of [-1, 1]) {
      L.fillLimb([sx * 0.16, 0.02, sz * 0.16], [sx * 0.12, 0.60, sz * 0.12], 0.022, 0.024, P.woodDark);
    }
  }
  // Bronze circular foot-ring + concave wooden stool seat
  L.fillArcBand(0, 0, 0.17, 0.035, 0, Math.PI * 2, 0.22, 0.035, P.bronze, true);
  L.fillCylinder(0, 0.60, 0, 0.20, 0.21, 0.055, P.wood, { overwrite: true });
  g.add(L.buildMesh(VOXEL_SOLID_MAT, { name: 'voxel_window_stool', dropBottomAtZero: true }));
  return g;
}

export interface ArchitectureResult {
  group: THREE.Group;
  fullRoofGroup: THREE.Group;
  interiorLights: THREE.PointLight[];
  sunbeams: THREE.Mesh[];
  bounds: { minX: number; maxX: number; minZ: number; maxZ: number };
  colliders: WorldCollider[];
}

/**
 * Builds the COOL CORNER architectural pavilion in matching fine voxels:
 * - Rounded-corner terrazzo interior floor (generous clearance around the 12x7 open kitchen!)
 * - Back blush-pink feature wall with ceramic subway tiles, floating oak jar shelf & 4 menu boards
 * - West window oak counter bar & bar stools looking out onto the sunlit street terrace
 * - Cozy right-side indoor banquette & bistro seating zone
 * - Curved bronze-mullioned glass storefront wrapping the street corner
 * - Always-visible architectural cantilevered eaves + rooftop planters + COOL CORNER sign + Ice Cream landmark
 * - Toggleable full skylight planted roof for full exterior architectural inspection!
 */
export function buildCoolCornerArchitecture(
  kitchenW: number,
  kitchenH: number,
): ArchitectureResult {
  const group = new THREE.Group();
  group.name = 'cool_corner_architecture';
  const interiorLights: THREE.PointLight[] = [];
  const sunbeams: THREE.Mesh[] = [];
  const colliders: WorldCollider[] = [];

  // Generous architectural footprint enclosing the 12x7 kitchen ([-6..6, -3.5..3.5])
  // PLUS West window bar & East indoor banquette seating!
  const minX = -kitchenW / 2 - 1.45; // -7.45
  const maxX = kitchenW / 2 + 3.20;  // +9.20
  const minZ = -kitchenH / 2 - 0.22; // -3.72
  const maxZ = kitchenH / 2 + 0.95;  // +4.45
  const cornerR = 2.85;
  const cornerCx = minX + cornerR;   // -4.60
  const cornerCz = maxZ - cornerR;   // +1.60
  const wallH = 3.22;

  // ---- 1. INTERIOR FLOOR SLAB (ROUNDED CORNER TERRAZZO VOXELS) ----
  const FL = new VoxelLattice(0.20, true);
  const fu = FL.unit;
  for (let ix = Math.round(minX / fu); ix <= Math.round(maxX / fu); ix++) {
    for (let iz = Math.round(minZ / fu); iz <= Math.round(maxZ / fu); iz++) {
      const wx = ix * fu;
      const wz = iz * fu;
      if (wx < cornerCx && wz > cornerCz && Math.hypot(wx - cornerCx, wz - cornerCz) > cornerR) {
        continue;
      }
      // Subtle checkered warm cream-oat interior tile pattern matching the fruit atlas floor!
      const checker = (Math.floor((ix + 100) / 2) + Math.floor((iz + 100) / 2)) % 2 === 0;
      const inSeating = wx > kitchenW / 2 + 0.1;
      FL.set(ix, -1, iz, inSeating ? P.wood : checker ? P.floor : P.cream);
    }
  }
  const floorMesh = FL.buildMesh(VOXEL_SOLID_MAT, { name: 'voxel_interior_floor', castShadow: false, receiveShadow: true });
  floorMesh.position.y = 0.002; // Just clear the sidewalk at the simulation's ground plane.
  group.add(floorMesh);

  // ---- 2. BACK FEATURE WALL, BLUSH SERVICE PANEL, SUBWAY TILES & RIGHT SEATING WALL ----
  const W = new VoxelLattice(0.11);
  // Outer cream plaster back wall & right wall
  W.fillBox((minX + maxX) / 2, wallH / 2, minZ - 0.10, maxX - minX + 0.25, wallH, 0.24, P.wall);
  W.fillBox(maxX + 0.08, wallH / 2, (minZ + maxZ) / 2, 0.24, wallH, maxZ - minZ + 0.25, P.wall);

  // Signature COOL CORNER Blush-Pink interior feature wall behind the kitchen prep bar!
  W.fillBox(0.0, wallH / 2, minZ + 0.04, kitchenW - 0.3, wallH - 0.14, 0.08, P.blush, { overwrite: true });
  // Warm vertical ceramic subway tile splashback behind the back counter (y = 0.90..1.55)
  W.fillBox(0.0, 1.24, minZ + 0.08, kitchenW - 0.5, 0.64, 0.06, P.tile, { overwrite: true });

  // Vertical blonde-oak architectural timber louvers at the back-left corner
  for (let i = 0; i < 9; i++) {
    W.fillBox(minX + 0.35 + i * 0.20, wallH / 2, minZ + 0.08, 0.08, wallH - 0.18, 0.10, P.wood, { overwrite: true });
  }

  // Blonde-oak wainscoting wall paneling along the right indoor seating wall
  W.fillBox(maxX - 0.05, 0.62, 0.0, 0.10, 1.24, maxZ - minZ - 0.6, P.wood, { overwrite: true });
  W.fillBox(maxX - 0.07, 1.26, 0.0, 0.12, 0.08, maxZ - minZ - 0.5, P.bronze, { overwrite: true });

  // Floating blonde-oak display shelf stocked with colorful apothecary ingredient jars!
  W.fillBox(-1.1, 1.72, minZ + 0.22, 4.4, 0.08, 0.28, P.wood, { overwrite: true });
  const jarPals = [P.sage, P.blushDeep, P.cream, P.woodDark, P.lavender, P.sage, P.blush, P.cream, P.brass];
  for (let i = 0; i < 9; i++) {
    const jx = -2.9 + i * 0.45;
    const jh = 0.22 + (i % 3) * 0.08;
    W.fillCylinder(jx, 1.76, minZ + 0.22, 0.08, 0.08, jh, jarPals[i]!, { overwrite: true });
    W.fillCylinder(jx, 1.76 + jh, minZ + 0.22, 0.09, 0.09, 0.05, P.woodDark, { overwrite: true });
  }

  // Low perimeter cream curb along West glass storefront & rounded front-left corner
  W.fillBox(minX, 0.12, (minZ + cornerCz) / 2, 0.16, 0.24, cornerCz - minZ + 0.2, P.wall);
  W.fillArcBand(cornerCx, cornerCz, cornerR, 0.16, Math.PI * 0.5, Math.PI, 0, 0.24, P.wall);
  // Slender bronze vertical storefront mullions along West wall & curved corner
  for (const mz of [minZ + 0.2, -1.6, 0.0, cornerCz]) {
    W.fillBox(minX, wallH / 2, mz, 0.10, wallH, 0.10, P.bronze, { overwrite: true });
  }
  for (let i = 1; i <= 4; i++) {
    const a = Math.PI * 0.5 + (i / 5) * (Math.PI * 0.5);
    W.fillBox(
      cornerCx + Math.cos(a) * cornerR,
      wallH / 2,
      cornerCz + Math.sin(a) * cornerR,
      0.10,
      wallH,
      0.10,
      P.bronze,
      { overwrite: true },
    );
  }
  // Slender exterior corner support column near the right-front terrace
  W.fillBox(maxX - 0.1, wallH / 2, maxZ + 0.85, 0.14, wallH, 0.14, P.bronze, { overwrite: true });
  group.add(W.buildMesh(VOXEL_SOLID_MAT, { name: 'voxel_shop_walls', dropBottomAtZero: true }));

  // Curved transparent voxel storefront glazing (very subtle so kitchen view stays crystal clear!)
  const GL = new VoxelLattice(0.14);
  GL.fillBox(minX, 1.65, (minZ + cornerCz) / 2, 0.08, 2.85, cornerCz - minZ - 0.2, ['#eef8f6']);
  GL.fillArcBand(cornerCx, cornerCz, cornerR, 0.08, Math.PI * 0.52, Math.PI * 0.98, 0.28, 2.85, ['#eef8f6']);
  group.add(GL.buildMesh(VOXEL_GLASS_MAT, { name: 'voxel_storefront_glass', castShadow: false, receiveShadow: false }));

  // ---- 3. 4 FRAMED MINIMALIST COOL CORNER MENU BOARDS ON BACK WALL ----
  const menus: Array<[string, string[]]> = [
    ['MILKSHAKES', ['Strawberry Velvet', 'Avocado Silk', 'Mango Cloud']],
    ['456 FRUITS', ['75 Botanical', 'Families Live', 'Pick Any Crate']],
    ['BASES & ICE', ['Fresh Milk', 'Coconut Cream', 'Greek Yogurt']],
    ['GOOD DAYS', ['Cool Corner', 'Voxel Workshop', 'Made Fresh']],
  ];
  menus.forEach(([title, lines], i) => {
    const mb = buildVoxelMenuBoard(title, lines);
    mb.position.set(-2.6 + i * 2.1, 2.48, minZ + 0.10);
    group.add(mb);
  });

  // ---- 4. COZY INDOOR SEATING ZONE (RIGHT BAY: BANQUETTE, TABLES, CHAIRS, MONSTERA) ----
  const banq = buildVoxelBanquette(5.2);
  banq.position.set(maxX - 0.45, 0, 0.25);
  banq.rotation.y = -Math.PI / 2;
  group.add(banq);

  for (const tz of [-1.25, 1.45]) {
    const tbl = buildVoxelBistroTable(0.46);
    tbl.position.set(maxX - 1.38, 0, tz);
    const ch = buildVoxelChair(false);
    ch.position.set(maxX - 2.18, 0, tz);
    ch.rotation.y = -Math.PI / 2;
    group.add(tbl, ch);
  }
  // Cozy West window oak bar + 2 bar stools facing the side street (COOL CORNER signature!)
  const WB = new VoxelLattice(0.05);
  WB.fillBox(minX + 0.32, 0.90, -0.75, 0.44, 0.08, 2.3, P.wood);
  WB.fillBox(minX + 0.32, 0.45, -1.75, 0.08, 0.88, 0.08, P.bronze);
  WB.fillBox(minX + 0.32, 0.45, 0.25, 0.08, 0.88, 0.08, P.bronze);
  group.add(WB.buildMesh(VOXEL_SOLID_MAT, { name: 'voxel_window_bar', dropBottomAtZero: true }));
  for (const sz of [-1.25, -0.25]) {
    const stool = buildVoxelWindowStool();
    stool.position.set(minX + 0.84, 0, sz);
    group.add(stool);
  }
  const cornerMonstera = buildVoxelMonstera(0.92);
  cornerMonstera.position.set(minX + 0.65, 0, minZ + 0.72);
  group.add(cornerMonstera);

  const indoorMonstera = buildVoxelMonstera(0.95);
  indoorMonstera.position.set(maxX - 0.65, 0, minZ + 0.72);
  group.add(indoorMonstera);

  // ---- 5. ALWAYS-VISIBLE ARCHITECTURAL CANTILEVERED EAVES, SIGN PARAPET & ICE CREAM LANDMARK ----
  const E = new VoxelLattice(0.14);
  const overhang = 1.05;
  const eMinX = minX - overhang;
  const eMaxX = maxX + overhang * 0.7;
  const eMinZ = minZ - overhang * 0.6;
  const eMaxZ = maxZ + overhang;
  const eCornerR = cornerR + overhang;

  // Back cantilevered thin cream eaves + blush fascia lip
  E.fillBox((eMinX + eMaxX) / 2, wallH + 0.14, minZ + 0.25, eMaxX - eMinX, 0.26, 2.0, P.wall);
  E.fillBox((eMinX + eMaxX) / 2, wallH - 0.02, minZ + 1.24, eMaxX - eMinX - 0.2, 0.08, 0.14, P.blush, { overwrite: true });
  // West cantilevered eaves curving smoothly into the iconic COOL CORNER rounded fascia!
  E.fillBox(minX - 0.25, wallH + 0.14, (eMinZ + cornerCz) / 2, 1.65, 0.26, cornerCz - eMinZ + 0.5, P.wall);
  E.fillArcBand(cornerCx, cornerCz, cornerR + 0.45, 1.35, Math.PI * 0.5, Math.PI, wallH + 0.01, 0.26, P.wall);
  // Raised sculptural parapet ribbon crowning the back & front-left curved corner!
  E.fillBox(0.3, wallH + 0.58, minZ + 0.35, 5.2, 0.68, 0.24, P.wall, { overwrite: true });
  E.fillArcBand(cornerCx, cornerCz, eCornerR - 0.14, 0.22, Math.PI * 0.54, Math.PI * 0.96, wallH + 0.14, 0.62, P.wall, true);
  // Right rim eaves
  E.fillBox(maxX + 0.1, wallH + 0.14, (minZ + maxZ) / 2, 1.25, 0.26, maxZ - minZ + 1.4, P.wall);
  group.add(E.buildMesh(VOXEL_SOLID_MAT, { name: 'voxel_cantilever_eaves' }));

  // Crisp COOL CORNER rooftop parapet sign!
  const roofBrand = createSignPlane(['COOL CORNER', 'VOXEL MILKSHAKE BAR · 456 FRUITS'], 4.6, 0.58, {
    color: '#2e3c33',
    subColor: '#8d9685',
    fontSize: 120,
    serif: true,
  });
  roofBrand.position.set(0.3, wallH + 0.58, minZ + 0.50);
  group.add(roofBrand);

  // Iconic sculpted voxel Ice Cream Cone Landmark perched at the back-right parapet!
  const iceCream = buildVoxelIceCreamLandmark();
  iceCream.position.set(4.1, wallH + 0.95, minZ + 0.55);
  iceCream.rotation.z = -0.14;
  iceCream.scale.setScalar(1.15);
  group.add(iceCream);

  // Lush voxel rooftop planter troughs lining the cantilevered back & right eaves!
  const rpBackL = buildVoxelPlanter(4.6, 0.92, 0.26, 401, 'lavender', 0.32);
  rpBackL.position.set(-4.3, wallH + 0.26, minZ + 0.32);
  const rpBackR = buildVoxelPlanter(3.8, 0.92, 0.26, 409, 'blossom', 0.30);
  rpBackR.position.set(6.4, wallH + 0.26, minZ + 0.32);
  const rpSide = buildVoxelPlanter(0.82, 4.4, 0.24, 419, 'lavender', 0.28);
  rpSide.position.set(maxX + 0.15, wallH + 0.26, 0.4);
  group.add(rpBackL, rpBackR, rpSide);

  // ---- 6. HANGING MILK-GLASS GLOBE PENDANT LAMPS + DIAGONAL SUNBEAMS ----
  const lampCoords: Array<[number, number]> = [
    [-2.5, -2.6],
    [1.8, -2.6],
    [maxX - 1.38, -1.25],
    [maxX - 1.38, 1.45],
  ];
  const PND = new VoxelLattice(0.05);
  const PND_G = new VoxelLattice(0.05);
  for (const [lx, lz] of lampCoords) {
    PND.fillCylinder(lx, 2.60, lz, 0.025, 0.025, 0.65, P.bronze);
    PND.fillCylinder(lx, 2.55, lz, 0.07, 0.05, 0.08, P.brass, { overwrite: true });
    PND_G.fillEllipsoid(lx, 2.38, lz, 0.19, 0.19, 0.19, P.lamp);
    const pt = new THREE.PointLight('#ffdfaa', 0.32, 7.5, 1.6);
    pt.position.set(lx, 2.25, lz);
    group.add(pt);
    interiorLights.push(pt);
  }
  group.add(PND.buildMesh(VOXEL_SOLID_MAT, { name: 'voxel_pendant_stems', castShadow: false }));
  group.add(PND_G.buildMesh(VOXEL_GLOW_MAT, { name: 'voxel_pendant_globes', castShadow: false }));

  // Subtle sunlit window sunbeams across the kitchen & seating floor
  const beamMat = new THREE.MeshBasicMaterial({
    color: '#fff6de',
    transparent: true,
    opacity: 0.14,
    depthWrite: false,
  });
  for (let i = 0; i < 3; i++) {
    const beam = new THREE.Mesh(new THREE.PlaneGeometry(1.3, 3.2), beamMat);
    beam.rotation.x = -Math.PI / 2;
    beam.rotation.z = -0.35;
    beam.position.set(-2.5 + i * 2.4, 0.03, 0.2 + i * 0.2);
    group.add(beam);
    sunbeams.push(beam);
  }

  // ---- 7. TOGGLEABLE FULL ARCHITECTURAL ROOF WITH CIRCULAR & RECTANGULAR SKYLIGHTS! ----
  const fullRoofGroup = new THREE.Group();
  fullRoofGroup.name = 'cool_corner_full_roof';
  const RF = new VoxelLattice(0.20);
  const ru = RF.unit;
  const skyCircX = -3.4;
  const skyCircZ = 1.4;
  const skyCircR = 1.15;

  for (let ix = Math.round(eMinX / ru); ix <= Math.round(eMaxX / ru); ix++) {
    for (let iz = Math.round(eMinZ / ru); iz <= Math.round(eMaxZ / ru); iz++) {
      const wx = ix * ru;
      const wz = iz * ru;
      if (wx < cornerCx && wz > cornerCz && Math.hypot(wx - cornerCx, wz - cornerCz) > eCornerR) {
        continue;
      }
      // Circular skylight opening over corner!
      if (Math.hypot(wx - skyCircX, wz - skyCircZ) < skyCircR) continue;
      // Rectangular skylight opening over the central blender/prep island!
      if (wx > -0.4 && wx < 4.2 && wz > -1.3 && wz < 1.3) continue;

      const gy = Math.round((wallH + 0.10) / ru);
      RF.set(ix, gy, iz, P.wall);
      // Warm peach-blush ceiling underside!
      if (wx > minX && wx < maxX && wz > minZ && wz < maxZ) {
        RF.set(ix, gy - 1, iz, P.blush);
      }
    }
  }
  // Bronze skylight curb frames
  RF.fillArcBand(skyCircX, skyCircZ, skyCircR + 0.08, 0.16, 0, Math.PI * 2, wallH + 0.14, 0.26, P.bronze, true);
  RF.fillBox(1.9, wallH + 0.26, -1.35, 4.8, 0.26, 0.16, P.bronze, { overwrite: true });
  RF.fillBox(1.9, wallH + 0.26, 1.35, 4.8, 0.26, 0.16, P.bronze, { overwrite: true });
  RF.fillBox(-0.45, wallH + 0.26, 0, 0.16, 0.26, 2.8, P.bronze, { overwrite: true });
  RF.fillBox(4.25, wallH + 0.26, 0, 0.16, 0.26, 2.8, P.bronze, { overwrite: true });
  fullRoofGroup.add(RF.buildMesh(VOXEL_SOLID_MAT, { name: 'voxel_full_roof_slab' }));

  // Front rooftop planter strip
  const rpFront = buildVoxelPlanter(4.2, 0.72, 0.22, 433, 'blossom', 0.26);
  rpFront.position.set(1.6, wallH + 0.30, maxZ + 0.15);
  fullRoofGroup.add(rpFront);

  // Hidden by default during kitchen gameplay so you have a clear cutaway view;
  // toggleable anytime with the "完整屋顶" button!
  fullRoofGroup.visible = false;
  group.add(fullRoofGroup);

  // Register exact solid architectural wall & indoor furniture colliders!
  colliders.push(
    // Back plaster wall
    { kind: 'box', cx: (minX + maxX) / 2, cz: minZ - 0.10, hw: (maxX - minX) / 2 + 0.18, hd: 0.22, blocksCam: true },
    // East plaster wall + upholstered banquette
    { kind: 'box', cx: maxX - 0.18, cz: (minZ + maxZ) / 2, hw: 0.58, hd: (maxZ - minZ) / 2 + 0.15, blocksCam: true },
    // West glass storefront wall
    { kind: 'box', cx: minX, cz: (minZ + cornerCz) / 2, hw: 0.18, hd: (cornerCz - minZ) / 2 + 0.15, blocksCam: true },
    // Curved corner glass wall arc
    { kind: 'arc', cx: cornerCx, cz: cornerCz, rIn: cornerR - 0.18, rOut: cornerR + 0.18, a0: Math.PI * 0.5, a1: Math.PI, blocksCam: true },
    // Exterior bronze support column
    { kind: 'circle', cx: maxX - 0.1, cz: maxZ + 0.85, r: 0.22 },
    // West window oak bar + 2 stools
    { kind: 'box', cx: minX + 0.52, cz: -0.75, hw: 0.52, hd: 1.25 },
    // Indoor bistro tables & chairs
    { kind: 'circle', cx: maxX - 1.38, cz: -1.25, r: 0.55 },
    { kind: 'circle', cx: maxX - 2.18, cz: -1.25, r: 0.34 },
    { kind: 'circle', cx: maxX - 1.38, cz: 1.45, r: 0.55 },
    { kind: 'circle', cx: maxX - 2.18, cz: 1.45, r: 0.34 },
    // Indoor potted monsteras
    { kind: 'circle', cx: minX + 0.65, cz: minZ + 0.72, r: 0.42 },
    { kind: 'circle', cx: maxX - 0.65, cz: minZ + 0.72, r: 0.42 },
  );

  return {
    group,
    fullRoofGroup,
    interiorLights,
    sunbeams,
    bounds: { minX, maxX, minZ, maxZ },
    colliders,
  };
}
