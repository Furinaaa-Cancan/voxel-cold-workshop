import * as THREE from 'three';
import { getGroundHeight, type WorldCollider } from '../game/kitchenSim.ts';
import { VOXEL_PALETTES as P, VOXEL_SOLID_MAT, VoxelLattice, type VoxelPalette } from './voxelEngine.ts';

interface NpcStyle {
  top: VoxelPalette;
  bottom: VoxelPalette;
  hair: VoxelPalette;
  hat?: VoxelPalette;
  cupColor?: string;
}

interface StrollerNpc {
  root: THREE.Group;
  body: THREE.Group;
  leftArm: THREE.Group;
  rightArm: THREE.Group;
  leftLeg: THREE.Group;
  rightLeg: THREE.Group;
  waypoints: Array<[number, number]>;
  segIdx: number;
  segT: number;
  speed: number;
  phase: number;
  walkBlend: number;
  curY: number;
}

interface SeatedGuest {
  root: THREE.Group;
  body: THREE.Group;
  rightArm: THREE.Group;
  heartGroup: THREE.Group;
  celebrateTimer: number;
  phase: number;
}

interface FountainDrop {
  mesh: THREE.Mesh;
  angle: number;
  phase: number;
  speed: number;
  radius: number;
  height: number;
}

interface Mote {
  mesh: THREE.Mesh;
  baseX: number;
  baseY: number;
  baseZ: number;
  phase: number;
  ampX: number;
  ampY: number;
}

const BOX_GEO = new THREE.BoxGeometry(1, 1, 1);

function buildVoxelCloud(scale: number, seed: number): THREE.Group {
  const g = new THREE.Group();
  const L = new VoxelLattice(0.28, true);
  L.fillEllipsoid(0, 0, 0, 1.8 * scale, 0.55 * scale, 1.0 * scale, P.cream, 0.15);
  L.fillEllipsoid(-1.1 * scale, -0.1 * scale, 0.2 * scale, 1.1 * scale, 0.42 * scale, 0.8 * scale, P.wall, 0.15);
  L.fillEllipsoid(1.2 * scale, -0.05 * scale, -0.15 * scale, 1.2 * scale, 0.46 * scale, 0.85 * scale, P.cream, 0.15);
  L.fillEllipsoid(0.2 * scale, 0.32 * scale, 0.05 * scale, 1.0 * scale, 0.42 * scale, 0.72 * scale, ['#ffffff', '#fffcf5'], 0.12);
  g.add(L.buildMesh(VOXEL_SOLID_MAT, { name: `voxel_cloud_${seed}`, castShadow: false, receiveShadow: false }));
  return g;
}

function buildVoxelNpc(style: NpcStyle, seated: boolean): {
  root: THREE.Group;
  body: THREE.Group;
  leftArm: THREE.Group;
  rightArm: THREE.Group;
  leftLeg: THREE.Group;
  rightLeg: THREE.Group;
  heartGroup: THREE.Group;
} {
  const root = new THREE.Group();
  const body = new THREE.Group();
  root.add(body);

  const L = new VoxelLattice(0.036);
  // Cozy sweater/coat torso
  L.fillCylinder(0, 0.30, 0, 0.22, 0.19, 0.50, style.top);
  // Scarf / collar accent
  L.fillCylinder(0, 0.78, 0, 0.20, 0.20, 0.07, P.cream, { overwrite: true });
  // Head + hair + eyes + rosy cheeks
  L.fillEllipsoid(0, 1.05, 0, 0.22, 0.21, 0.21, P.skin, 0, undefined, true);
  L.fillEllipsoid(0, 1.11, -0.05, 0.23, 0.19, 0.21, style.hair, 0, undefined, true);
  L.fillBox(-0.08, 1.05, 0.20, 0.042, 0.05, 0.04, P.charcoal, { overwrite: true });
  L.fillBox(0.08, 1.05, 0.20, 0.042, 0.05, 0.04, P.charcoal, { overwrite: true });
  L.fillBox(-0.14, 0.99, 0.18, 0.055, 0.038, 0.04, P.blushDeep, { overwrite: true });
  L.fillBox(0.14, 0.99, 0.18, 0.055, 0.038, 0.04, P.blushDeep, { overwrite: true });
  // Optional sun hat or beret
  if (style.hat) {
    L.fillCylinder(0, 1.24, 0, 0.31, 0.30, 0.045, style.hat, { overwrite: true });
    L.fillCylinder(0, 1.28, 0, 0.19, 0.17, 0.12, style.hat, { overwrite: true });
  }
  body.add(L.buildMesh(VOXEL_SOLID_MAT, { name: 'voxel_npc_body' }));

  const makeArm = (side: number) => {
    const g = new THREE.Group();
    g.position.set(side * 0.25, 0.68, 0.02);
    const A = new VoxelLattice(0.036, true);
    A.fillBox(0, -0.07, 0, 0.10, 0.22, 0.10, style.top);
    A.fillBox(0, -0.20, 0, 0.088, 0.09, 0.088, P.skin);
    g.add(A.buildMesh(VOXEL_SOLID_MAT, { name: 'voxel_npc_arm' }));
    body.add(g);
    return g;
  };
  const leftArm = makeArm(-1);
  const rightArm = makeArm(1);

  if (seated && style.cupColor) {
    // Tiny voxel milkshake cup held happily in seated guest's hand!
    const C = new VoxelLattice(0.025, true);
    C.fillBox(0, -0.22, 0.12, 0.11, 0.16, 0.11, [style.cupColor]);
    C.fillBox(0, -0.13, 0.12, 0.12, 0.04, 0.12, P.cream, { overwrite: true });
    C.fillBox(0.02, -0.08, 0.12, 0.025, 0.10, 0.025, P.blushDeep, { overwrite: true });
    rightArm.add(C.buildMesh(VOXEL_SOLID_MAT, { name: 'voxel_npc_cup' }));
  }

  const makeLeg = (side: number) => {
    const g = new THREE.Group();
    g.position.set(side * 0.10, 0.28, 0);
    const LG = new VoxelLattice(0.036, true);
    if (seated) {
      LG.fillBox(0, -0.04, 0.10, 0.11, 0.11, 0.22, style.bottom);
      LG.fillBox(0, -0.14, 0.20, 0.11, 0.18, 0.10, style.bottom);
    } else {
      LG.fillBox(0, -0.11, 0, 0.11, 0.22, 0.11, style.bottom);
      LG.fillBox(0, -0.24, 0.02, 0.12, 0.075, 0.15, P.bark);
    }
    g.add(LG.buildMesh(VOXEL_SOLID_MAT, { name: 'voxel_npc_leg' }));
    root.add(g);
    return g;
  };
  const leftLeg = makeLeg(-1);
  const rightLeg = makeLeg(1);

  // Cute pixel heart floating above seated guest when a milkshake is served!
  const heartGroup = new THREE.Group();
  heartGroup.position.set(0, 1.72, 0);
  const H = new VoxelLattice(0.042, true);
  H.fillBox(-0.06, 0.08, 0, 0.09, 0.09, 0.06, P.blushDeep);
  H.fillBox(0.06, 0.08, 0, 0.09, 0.09, 0.06, P.blushDeep);
  H.fillBox(0, 0.01, 0, 0.17, 0.09, 0.06, P.blushDeep);
  H.fillBox(0, -0.06, 0, 0.09, 0.07, 0.06, P.blushDeep);
  heartGroup.add(H.buildMesh(VOXEL_SOLID_MAT, { name: 'voxel_heart', castShadow: false }));
  heartGroup.visible = false;
  root.add(heartGroup);

  return { root, body, leftArm, rightArm, leftLeg, rightLeg, heartGroup };
}

export class LivingNeighborhood {
  readonly group = new THREE.Group();
  private clouds: Array<{ mesh: THREE.Group; speed: number; minX: number; maxX: number }> = [];
  private strollers: StrollerNpc[] = [];
  private seatedGuests: SeatedGuest[] = [];
  private fountainDrops: FountainDrop[] = [];
  private motes: Mote[] = [];
  private npcColliders: Array<{ kind: 'circle'; cx: number; cz: number; r: number }> = [];

  constructor() {
    this.group.name = 'cool_corner_living_world';

    // 1. Drifting fluffy voxel clouds overhead
    const cloudSpecs: Array<[number, number, number, number, number]> = [
      [-18, 15.5, -14, 1.35, 0.32],
      [2, 17.2, -18, 1.6, 0.24],
      [18, 16.0, -8, 1.25, 0.36],
      [-10, 16.8, 12, 1.4, 0.28],
      [14, 15.8, 16, 1.15, 0.34],
    ];
    cloudSpecs.forEach(([x, y, z, sc, spd], i) => {
      const c = buildVoxelCloud(sc, i);
      c.position.set(x, y, z);
      this.group.add(c);
      this.clouds.push({ mesh: c, speed: spd, minX: -32, maxX: 32 });
    });

    // 2. Sparkling pocket-park fountain water droplets at (1.2, 1.72, 15.2)
    const dropMat = new THREE.MeshStandardMaterial({
      color: '#d4f5ff',
      roughness: 0.4,
      emissive: new THREE.Color('#9ce4f7'),
      emissiveIntensity: 0.2,
    });
    for (let i = 0; i < 20; i++) {
      const mesh = new THREE.Mesh(BOX_GEO, dropMat);
      mesh.scale.setScalar(0.09);
      mesh.castShadow = false;
      this.group.add(mesh);
      this.fountainDrops.push({
        mesh,
        angle: (i / 20) * Math.PI * 2 + (i % 3) * 0.3,
        phase: (i / 20),
        speed: 0.55 + (i % 4) * 0.08,
        radius: 0.65 + (i % 3) * 0.32,
        height: 0.55 + (i % 2) * 0.25,
      });
    }

    // 3. Lazily floating sunlit blossom petals / dust motes
    const moteColors = ['#fff7dc', '#f9d2cc', '#e5f0d8'];
    for (let i = 0; i < 22; i++) {
      const mat = new THREE.MeshBasicMaterial({
        color: moteColors[i % moteColors.length],
        transparent: true,
        opacity: 0.72,
      });
      const mesh = new THREE.Mesh(BOX_GEO, mat);
      mesh.scale.setScalar(0.055);
      const bx = -10 + ((i * 7.3) % 24);
      const by = 1.1 + ((i * 1.9) % 3.4);
      const bz = -3 + ((i * 5.1) % 18);
      mesh.position.set(bx, by, bz);
      this.group.add(mesh);
      this.motes.push({
        mesh,
        baseX: bx,
        baseY: by,
        baseZ: bz,
        phase: i * 0.9,
        ampX: 0.45 + (i % 3) * 0.25,
        ampY: 0.28 + (i % 2) * 0.2,
      });
    }

    // 4. Three Seated Cozy Café Guests sipping pastel milkshakes!
    const guestPlacements: Array<{ x: number; y: number; z: number; rotY: number; style: NpcStyle }> = [
      // Seated at South terrace pink umbrella table
      {
        x: 4.8,
        y: 0.22,
        z: 5.18,
        rotY: 0,
        style: { top: P.blush, bottom: P.charcoal, hair: P.bark, hat: P.wood, cupColor: '#f3b7b5' },
      },
      // Seated at West street pink umbrella table
      {
        x: -8.95,
        y: 0.22,
        z: 0.16,
        rotY: Math.PI,
        style: { top: P.sage, bottom: P.woodDark, hair: P.charcoal, cupColor: '#d7e39c' },
      },
      // Seated inside COOL CORNER banquette seating bay!
      {
        x: 8.65,
        y: 0.22,
        z: -1.25,
        rotY: -Math.PI / 2,
        style: { top: P.lavender, bottom: P.charcoal, hair: P.bark, hat: P.cream, cupColor: '#f6d290' },
      },
    ];
    guestPlacements.forEach((gp, idx) => {
      const npc = buildVoxelNpc(gp.style, true);
      npc.root.position.set(gp.x, gp.y, gp.z);
      npc.root.rotation.y = gp.rotY;
      npc.rightArm.rotation.x = -0.85;
      npc.leftArm.rotation.x = -0.45;
      this.group.add(npc.root);
      this.seatedGuests.push({
        root: npc.root,
        body: npc.body,
        rightArm: npc.rightArm,
        heartGroup: npc.heartGroup,
        celebrateTimer: 0,
        phase: idx * 2.1,
      });
    });

    // 5. Three Peaceful Neighborhood Strollers looping cleanly along verified obstacle-free lanes!
    const strollerDefs: Array<{ waypoints: Array<[number, number]>; speed: number; style: NpcStyle }> = [
      // Strolling around the South Pocket Park Fountain Plaza (100% clear of fountain, benches & lamps)
      {
        waypoints: [
          [-4.6, 13.6],
          [3.6, 13.6],
          [6.8, 13.6],
          [6.8, 16.9],
          [1.2, 17.4],
          [-4.6, 16.9],
        ],
        speed: 1.05,
        style: { top: P.cream, bottom: P.sageDark, hair: P.bark, hat: P.blush },
      },
      // Strolling along the East terrace, main street crosswalk & park edge (steps cleanly off curbs!)
      {
        waypoints: [
          [10.2, 5.8],
          [10.2, 9.5],
          [-2.8, 9.5],
          [-2.8, 11.9],
          [4.6, 11.9],
          [10.2, 11.9],
          [10.2, 9.5],
        ],
        speed: 1.12,
        style: { top: P.sage, bottom: P.charcoal, hair: P.charcoal },
      },
      // Strolling peacefully along the open West street & boulevard promenade
      {
        waypoints: [
          [-15.8, 7.2],
          [-15.8, 11.2],
          [-12.4, 11.2],
          [-12.4, 3.8],
          [-14.6, 3.8],
        ],
        speed: 0.95,
        style: { top: P.blush, bottom: P.woodDark, hair: P.bark, hat: P.cream },
      },
    ];

    strollerDefs.forEach((def, idx) => {
      const npc = buildVoxelNpc(def.style, false);
      const start = def.waypoints[0]!;
      const startY = getGroundHeight(start[0], start[1]);
      npc.root.position.set(start[0], startY, start[1]);
      this.group.add(npc.root);
      this.strollers.push({
        root: npc.root,
        body: npc.body,
        leftArm: npc.leftArm,
        rightArm: npc.rightArm,
        leftLeg: npc.leftLeg,
        rightLeg: npc.rightLeg,
        waypoints: def.waypoints,
        segIdx: 0,
        segT: 0,
        speed: def.speed,
        phase: idx * 1.7,
        walkBlend: 1,
        curY: startY,
      });
    });
    // Pre-allocate zero-GC reusable dynamic collider pool (strollers + seated guests)
    for (const s of this.strollers) {
      this.npcColliders.push({ kind: 'circle', cx: s.root.position.x, cz: s.root.position.z, r: 0.34 });
    }
    for (const g of this.seatedGuests) {
      this.npcColliders.push({ kind: 'circle', cx: g.root.position.x, cz: g.root.position.z, r: 0.32 });
    }
  }

  celebrateGuests(): void {
    for (const g of this.seatedGuests) {
      g.celebrateTimer = 3.2;
    }
  }

  /** Lets the player greet or toast a nearby seated café guest for cozy neighborhood charm! */
  greetNearestGuest(chefWx: number, chefWz: number): boolean {
    for (const g of this.seatedGuests) {
      const d = Math.hypot(g.root.position.x - chefWx, g.root.position.z - chefWz);
      if (d < 2.15) {
        g.celebrateTimer = 2.8;
        return true;
      }
    }
    return false;
  }

  /** Zero-GC live circular colliders for all strolling & seated neighbors. */
  getNpcColliders(): WorldCollider[] {
    for (let i = 0; i < this.strollers.length; i++) {
      const s = this.strollers[i]!;
      const c = this.npcColliders[i]!;
      c.cx = s.root.position.x;
      c.cz = s.root.position.z;
    }
    return this.npcColliders;
  }

  update(dt: number, nowSec: number, chefWx = 999, chefWz = 999): void {
    // 1. Drift voxel clouds gently across the sky
    for (const c of this.clouds) {
      c.mesh.position.x += c.speed * dt;
      if (c.mesh.position.x > c.maxX) c.mesh.position.x = c.minX;
    }

    // 2. Animate pocket park fountain droplets in sparkling parabolic arcs
    for (const d of this.fountainDrops) {
      d.phase = (d.phase + dt * d.speed) % 1;
      const t = d.phase;
      const r = t * d.radius;
      const y = 1.66 + Math.sin(t * Math.PI) * d.height - t * 1.15;
      d.mesh.position.set(
        1.2 + Math.cos(d.angle) * r,
        Math.max(0.45, y),
        15.2 + Math.sin(d.angle) * r,
      );
      const sc = 0.095 * (1 - t * 0.45);
      d.mesh.scale.setScalar(sc);
    }

    // 3. Float gentle golden afternoon motes
    for (const m of this.motes) {
      m.mesh.position.set(
        m.baseX + Math.sin(nowSec * 0.45 + m.phase) * m.ampX,
        m.baseY + Math.cos(nowSec * 0.65 + m.phase) * m.ampY,
        m.baseZ + Math.cos(nowSec * 0.38 + m.phase) * m.ampX * 0.6,
      );
      m.mesh.rotation.y = nowSec + m.phase;
    }

    // 4. Animate seated café guests (peaceful sipping + joyful celebration hearts!)
    for (const g of this.seatedGuests) {
      g.body.position.y = Math.sin(nowSec * 1.9 + g.phase) * 0.015;
      g.rightArm.rotation.x = -0.85 + Math.sin(nowSec * 1.4 + g.phase) * 0.16;
      if (g.celebrateTimer > 0) {
        g.celebrateTimer = Math.max(0, g.celebrateTimer - dt);
        g.heartGroup.visible = true;
        g.heartGroup.position.y = 1.72 + Math.sin(nowSec * 5 + g.phase) * 0.12;
        g.heartGroup.rotation.y = nowSec * 2.4;
        g.body.position.y += Math.abs(Math.sin(nowSec * 8)) * 0.05;
      } else {
        g.heartGroup.visible = false;
      }
    }

    // 5. Animate peaceful neighborhood strollers (with curb elevation & polite player yield!)
    for (const s of this.strollers) {
      const curX = s.root.position.x;
      const curZ = s.root.position.z;
      const distToChef = Math.hypot(chefWx - curX, chefWz - curZ);
      const yielding = distToChef < 1.35;
      const targetWalk = yielding ? 0 : 1;
      s.walkBlend += (targetWalk - s.walkBlend) * (1 - Math.exp(-8 * dt));

      const a = s.waypoints[s.segIdx]!;
      const nextIdx = (s.segIdx + 1) % s.waypoints.length;
      const b = s.waypoints[nextIdx]!;
      const dist = Math.max(0.01, Math.hypot(b[0] - a[0], b[1] - a[1]));
      s.segT += (s.speed * s.walkBlend * dt) / dist;
      if (s.segT >= 1) {
        s.segT -= 1;
        s.segIdx = nextIdx;
      }
      const curA = s.waypoints[s.segIdx]!;
      const curB = s.waypoints[(s.segIdx + 1) % s.waypoints.length]!;
      const wx = curA[0] + (curB[0] - curA[0]) * s.segT;
      const wz = curA[1] + (curB[1] - curA[1]) * s.segT;
      const targetY = getGroundHeight(wx, wz);
      s.curY += (targetY - s.curY) * (1 - Math.exp(-16 * dt));
      s.root.position.set(wx, s.curY, wz);

      const targetAng = yielding
        ? Math.atan2(chefWx - wx, chefWz - wz)
        : Math.atan2(curB[0] - curA[0], curB[1] - curA[1]);
      let diff = targetAng - s.root.rotation.y;
      while (diff > Math.PI) diff -= Math.PI * 2;
      while (diff < -Math.PI) diff += Math.PI * 2;
      s.root.rotation.y += diff * Math.min(1, dt * 6.5);

      const cycle = nowSec * 6.2 + s.phase;
      const swing = Math.sin(cycle) * 0.36 * s.walkBlend;
      s.body.position.y = Math.abs(Math.sin(cycle)) * 0.04 * s.walkBlend + Math.sin(nowSec * 2 + s.phase) * 0.008;
      s.leftLeg.rotation.x = swing;
      s.rightLeg.rotation.x = -swing;
      s.leftArm.rotation.x = -swing * 0.6;
      s.rightArm.rotation.x = swing * 0.6;
    }
  }
}
