import * as THREE from 'three';
import { BASE_LIQUIDS } from '../simulation/engine.js';
import type { BaseLiquidId } from '../types.js';
import { VoxelLattice } from './voxelEngine.js';
import { HandModel, wristSocket } from './handModel.js';
import { Forearm } from './forearm.js';

const cell = .015;
const neck = 5, lip = 33;
const cream = ['#fffcf2', '#fff9e8', '#f7f0d9'];
const gold = ['#e7a844', '#f6bf5b', '#ffd576'];
const print: Record<string, string> = {
  w: '#fffef2', b: '#663321', c: '#a35330', h: '#df8851', a: '#ffd05d',
  g: '#397139', l: '#94d748', p: '#ff6865', m: '#9bdef4', s: '#e2f9ff',
};
const labels: Record<BaseLiquidId, { ink: string; word: string[]; icon: string[] }> = {
  coconut: {
    ink: '#13736a',
    word: ['www.www.www.www','w...w.w.w...w.w','w...w.w.w...w.w','w...w.w.w...w.w','www.www.www.www'],
    icon: [
      '...lll.....ll..',
      '..lggll...llgl.',
      '.gg..gll.ll..g.',
      '......gglg.....',
      '....bbbbbbb..a.',
      '..bbwwwwwwwbb..',
      '.bcwwwssswwwcb.',
      '.bhcwwwwwwwchb.',
      '.bchccccccchcb.',
      '..bcchccchccb..',
      '...bbccccbbb...',
      '.....bbbb......',
    ],
  },
  milk: {
    ink: '#3871a3',
    word: ['w...w.w.w...w.w','ww.ww.w.w...ww.','w.w.w.w.w...w..','w...w.w.w...ww.','w...w.w.www.w.w'],
    icon: [
      '....b.....b....','..wwwwwwwwwww..','.bbwwwwwwwbbbb.','..wwwbwwwbwww..',
      '..wwwwwwwwwww..','..wwpppppppww..','...wpbpppbpw...','....ppppppp....',
    ],
  },
  oat: {
    ink: '#9e5d28',
    word: ['www.www.www','w.w.w.w..w.','w.w.www..w.','w.w.w.w..w.','www.w.w..w.'],
    icon: [
      '.....aa....','..aa.aa.aa.','..waa.awaa.','...aa.aa...','.....a.....',
      '..wa.a.aa..','...wa.aa...','....aaa....','.....a.....','.....a.....',
    ],
  },
  yogurt: {
    ink: '#ae4c68',
    word: ['w.w.www.www','w.w.w.w.w..','.w..w.w.w.w','.w..w.w.w.w','.w..www.www'],
    icon: [
      '...ll....a...','....gp..aa...','...pppp.a....','..wwppwww....',
      '.wwwwwwwwwww.','.msssssssssm.','..msssssssm..','...mmmmmmm...','....wwwww....',
    ],
  },
  ice: {
    ink: '#207c9d',
    word: ['www.www.www','.w..w...w..','.w..w...www','.w..w...w..','www.www.www'],
    icon: [
      '.....w.....','.w.w.w.w.w.','..w.www.w..','...wwwww...','.w..www..w.',
      'wwwwwwwwwww','.w..www..w.','...wwwww...','..w.www.w..','.w.w.w.w.w.','.....w.....',
    ],
  },
};

// Build around the open mouth, so the outlet remains the pivot throughout the pour.
function enamelJug() {
  const ink = labels.coconut.ink;
  const vox = new VoxelLattice(cell);
  for (let y = 0; y < 29; y++) {
    const step = Math.max(0, y - 23);
    const width = (y === 0 ? 10 : 11) - step;
    const depth = (y === 0 ? 8 : 9) - step;
    const color = y === 2 || y === 23 ? gold : y <= 1 || y === 24 ? ink : cream;
    for (let x = -width; x <= width; x++) for (let z = -depth; z <= depth; z++) {
      if (Math.abs(x) + Math.abs(z) <= width + depth - 3) vox.set(x + step, y, z, color);
    }
  }
  for (let x = -4; x <= 4; x++) for (let z = -4; z <= 4; z++) {
    const d = Math.hypot(x, z);
    if (d > 4.5) continue;
    if (d < 3.1) vox.set(x + neck, 28, z, '#493927', undefined, true);
    else for (let y = 28; y < lip; y++) vox.set(x + neck, y, z, y === 30 ? gold : cream);
  }
  for (let y = 6; y <= 20; y++) {
    const edge = Math.min(y - 6, 20 - y);
    for (let x = -18; x < -11; x++) {
      if ((edge > 1 && x > -16) || (edge === 0 && x === -18)) continue;
      const color = x === -13 ? gold : edge >= 3 ? ink : cream;
      for (let z = -1; z <= 1; z++) {
        if (edge <= 1 || x === -17 || z === 0) vox.set(x, y, z, color);
      }
    }
  }
  const mesh = vox.buildMesh(undefined, { name: 'enamel' });
  mesh.position.set(-neck * cell, -lip * cell, 0);
  return mesh;
}

// Anatomical millimetres about the centre of the three-cell handle.
// Scale the palm, cuff and sleeve together for both pitchers.
export const pitcherArmScale=1.76;
export function makePitcherGrip() {
  const hand=new HandModel().palm([
    [-62,-31,89,  0,-27,-8,   -20,0,-8],
    [-54,-25,71,  0,-27,-8,   -19,0,-8],
    [-44,-17,49,  0,-34,-7,   -20,0,-8],
    [-35,-8,25,   0,-41,-3,   -19,0,-6],
    [-29,-2,4,    0,-42,0,    -16,0,-3],
    [-24,0,-15,   2,-41,-3,   -12,0,-5],
  ],3);
  // Height, half-width, and X/Z pairs for the two joints and fingertip.
  // The proximal phalanx crosses the far side. The pads close against +X.
  const fingers=[
    [31,10.1, 12,-25, 23,-5, 21,14],
    [10,10.2, 15,-25, 23,-1, 19,20],
    [-11,9.6, 13,-24, 23,-2, 20,18],
    [-30,8.8,  9,-23, 21,-8, 20,8],
  ];
  fingers.forEach(([y,r,px,pz,dx,dz,x,z],i)=>{
    hand.finger(i,[
      [-15,y,-21, 0,-r,0,     -4,0,-r],
      [px,y,pz,   0,-r,0,      5,0,-r],
      [dx,y,dz,   0,-r*.94,0,  r*.89,0,-2],
      [x,y,z,     0,-r*.8,0,   r*.74,0,(dx-x)*.4],
    ]);
  });
  // The thumb rises out of the thenar pad and opposes the fingers on +Z.
  hand.finger(4,[
    [-9,15,47,    -4,14,-2,  2,1,13],
    [-4,29,33,    -6,10,-1,  3,1,11],
    [0,42,24,     -7,10,0,   2,2,11],
    [19,47,22,    -2,9,0,    1,0,9],
  ]);
  const grip=hand.mesh('left-pitcher-hand',true);
  grip.rotation.y=-.23;
  grip.scale.multiplyScalar(pitcherArmScale);
  grip.position.set(-17*cell,13.5*cell,0);
  const socket=wristSocket('pitcher-wrist',1);
  socket.position.set(-54,-25,71);
  socket.rotation.set(.29,-.38,Math.PI/2);
  grip.add(socket);
  return grip;
}

function badge(base: BaseLiquidId) {
  const { ink, word, icon } = labels[base];
  const vox = new VoxelLattice(cell);
  for (let x = -8; x <= 8; x++) for (let y = 3; y <= 22; y++) {
    if (Math.abs(x) === 8 && (y === 3 || y === 22)) continue;
    vox.set(x, y, 10, ink);
  }
  function stamp(rows: string[], top: number) {
    rows.forEach((row, j) => {
      for (let i = 0; i < row.length; i++) {
        if (row[i] !== '.') vox.set(i - (row.length - 1) / 2, top - j, 10, print[row[i]], undefined, true);
      }
    });
  }
  stamp(word, 21);
  stamp(icon, 15 - Math.floor((12 - icon.length) / 2));
  return vox.buildMesh(undefined, { name: 'base-' + base });
}

const clamp = (n: number) => Math.min(1, Math.max(0, n));
const ease = (n: number) => n * n * (3 - 2 * n);
const sides = 8, rings = 40, stepTime = .01;
const spoutX = (power: number, time: number) => -.16 - .025 * power + .006 * Math.sin(time * 2.4);
const spoutY = (power: number, time: number) => 2.05 - .02 * power + .008 * Math.sin(time * 3);
const angle = (power: number) => 1.5 + .33 * power;
const bead = [.8, 1.5, .8, 0, 0, .55];
const circle = Array.from({ length: sides }, (_, i) => {
  const a = (i + .5) * Math.PI * 2 / sides;
  return { x: Math.cos(a), z: Math.sin(a) };
});

function jetGeometry() {
  const geo = new THREE.BufferGeometry(), faces: number[] = [];
  // The first section stays inside the enamel neck.
  for (let j = 0; j < rings; j++) for (let i = 0; i < sides; i++) {
    const a = j * sides + i, b = j * sides + (i + 1) % sides;
    faces.push(a, b, a + sides, b, b + sides, a + sides);
  }
  geo.setIndex(faces);
  geo.setAttribute('position', new THREE.Float32BufferAttribute(new Float32Array((rings + 1) * sides * 3), 3));
  return geo;
}

function rippleGeometry() {
  const vox = new VoxelLattice(1);
  for (let x = -10; x <= 10; x++) for (let z = -10; z <= 10; z++) {
    const d = Math.hypot(x, z);
    if (d > 8.8 && d < 10.2 && Math.abs(x + z) > 1) vox.set(x, 0, z, '#ffffff');
  }
  return vox.buildMesh().geometry;
}

export class BasePitcher extends THREE.Group {
  private readonly jug = new THREE.Group();
  private readonly body = enamelJug();
  private readonly grip = makePitcherGrip();
  private readonly socket = this.grip.getObjectByName('pitcher-wrist')!;
  private readonly arm = new Forearm('left',pitcherArmScale);
  private readonly milk = new THREE.MeshStandardMaterial({ roughness: .33, flatShading: true, emissiveIntensity: .18 });
  private readonly stream = new THREE.Mesh(jetGeometry(), this.milk);
  private readonly spray: THREE.Mesh[] = [];
  private readonly ripples: THREE.Mesh[] = [];
  private readonly trail = new Float32Array(rings);
  private readonly heights = new Float32Array(rings);
  private readonly amounts = new Float64Array(rings);
  private raise = 0;
  private base?: BaseLiquidId;
  private label?: THREE.Mesh;
  private elapsed = 0;
  private carry = 0;
  private previousTilt = 0;
  private previousAmount = 0;
  private exit = 0;
  private hit = 0;
  private hitX = 0;
  private landed = 0;
  private quiet = 0;
  private waveTime = 0;

  constructor() {
    super();
    const foam = new THREE.MeshStandardMaterial({ color: '#fffdf0', emissive: '#fffdf0', emissiveIntensity: .3 });
    const box = new THREE.BoxGeometry(), ring = rippleGeometry();
    for (let i = 0; i < 6; i++) this.spray.push(new THREE.Mesh(box, i % 3 ? this.milk : foam));
    for (let i = 0; i < 2; i++) this.ripples.push(new THREE.Mesh(ring, foam));
    this.stream.visible = false;
    this.splash(0);
    this.body.add(this.grip);
    this.jug.add(this.body);
    this.add(this.jug, this.arm, this.stream, ...this.spray, ...this.ripples);
  }

  get impact() {return this.hit;}
  get impactX() {return this.hitX;}
  get level() {return this.landed;}
  get stowing() {return this.exit;}

  reset(amount = 0) {
    this.exit = this.hit = this.carry = this.raise = this.previousTilt = 0;
    this.quiet = this.waveTime = this.hitX = 0;
    this.previousAmount = this.landed = amount;
    this.amounts.fill(amount);
    this.heights.fill(0);
    this.trail.fill(0);
    this.stream.visible = false;
    this.splash(0);
  }

  pose(base: BaseLiquidId, tilt: number, amount: number, dt: number, floor: number, height: number, rise = 0): void {
    if (base !== this.base || amount < this.previousAmount) {
      this.reset(amount);
      this.previousTilt = tilt;
    }
    if (base !== this.base) {
      if (this.label) {
        this.body.remove(this.label);
        this.label.geometry.dispose();
      }
      this.label = badge(base);
      this.body.add(this.label);
      this.base = base;
      this.milk.color.set(BASE_LIQUIDS[base].color);
      this.milk.emissive.copy(this.milk.color);
    }
    this.previousAmount = amount;
    this.elapsed += dt;
    if (amount < 1) this.previousTilt = tilt;
    else this.exit = clamp(this.exit + dt / .55);
    const wrist = this.previousTilt * (1 - ease(clamp(this.exit * 1.25)));
    const reach = ease(clamp(wrist / .45));
    const power = clamp((wrist - .45) / .55);
    const retreat = this.exit * this.exit;
    // Leave clearance over the glass rim even with a full downward drag.
    const target = height * (height < 0 ? .063 : .148);
    this.raise += (target - this.raise) * (1 - Math.exp(-10 * dt));
    this.jug.rotation.z = -angle(power) + 1.36 * (1 - reach);
    // Reach forward as the handle turns under the wrist. A straight lip
    // path makes the knuckles recoil before they move towards the jar.
    this.jug.position.set(
      spoutX(power, this.elapsed) - (.21 - .28 * reach) * (1 - reach) - retreat * 2.1,
      spoutY(power, this.elapsed) + this.raise + .22 * (1 - reach) + .57 * retreat, 0,
    );
    this.arm.pose(this.socket);
    this.arm.visible = this.jug.visible = this.exit < 1;
    this.pour(amount < 1 ? power : 0, BASE_LIQUIDS[base].viscosity, dt, floor, rise, amount);
    this.splash(floor + rise * this.landed);
  }

  // Retain the outlet motion at fixed intervals. Each section is ballistic from
  // its own release point, including when the player lets go and tips again.
  private pour(power: number, viscosity: number, dt: number, floor: number, rise: number, amount: number) {
    this.waveTime = this.hit ? this.waveTime + dt : 0;
    this.quiet += dt;
    this.hit = Math.max(0, this.hit - dt * 4);
    if (!power && !this.stream.visible && this.landed === amount) {
      this.heights[0] = this.raise;
      return;
    }
    const trail = this.trail;
    this.carry += Math.min(dt, rings * stepTime);
    while (this.carry >= stepTime) {
      this.carry -= stepTime;
      trail.copyWithin(2, 1);
      this.heights.copyWithin(2, 1);
      this.amounts.copyWithin(2, 1);
      this.amounts[1] = amount + (this.amounts[0] - amount) * (this.carry / dt);
      this.heights[1] = this.raise + (this.heights[0] - this.raise) * (this.carry / dt);
      // A full jug can stop in one frame. Don't invent a slow segment
      // between the last fast section and the air that follows it.
      trail[1] = power ? power + (trail[0] - power) * (this.carry / dt) : 0;
    }
    trail[0] = power;
    this.amounts[0] = amount;
    this.heights[0] = this.raise;
    const vertices = this.stream.geometry.getAttribute('position');
    let visible = false, strand = rings, lastGap = 0, lastX = 0;
    for (let i = 0; i < rings; i++) {
      const t = i ? this.carry + (i - 1) * stepTime : 0;
      const then = this.elapsed - t;
      // Close each end on the same trajectory as its neighbouring fluid.
      const flow = trail[i] || trail[i - 1] || trail[i + 1] || 0;
      const vx = .46 + .31 * flow, vy = vx / Math.tan(angle(flow));
      const x = spoutX(flow, then) + vx * t;
      const y = spoutY(flow, then) + this.heights[i] + vy * t - 7 * t * t;
      const vertical = vy - 14 * t, speed = Math.hypot(vx, vertical);
      let r = (.035 + .013 * viscosity) * Math.sqrt(trail[i] * vx / speed) * (1 + .08 * Math.sin(then * 34));
      // Intersect the falling stream with the surface that this amount
      // would fill. Until that instant the milk is still in flight.
      const gap = y - (floor + rise * this.amounts[i]);
      if (lastGap > 0 && gap <= 0) {
        const u = lastGap / (lastGap - gap);
        const landed = this.amounts[i-1] + (this.amounts[i] - this.amounts[i-1]) * u;
        this.landed = Math.max(this.landed, landed);
        const pressure = trail[i-1] + (trail[i] - trail[i-1]) * u;
        if (pressure > 0) {
          this.hit = Math.max(this.hit, Math.sqrt(pressure));
          this.hitX = lastX + (x - lastX) * u;
          this.quiet = 0;
        }
      }
      lastGap = gap;
      lastX = x;
      // BlenderLiquid depresses the surface by up to 27 mm under the jet.
      if (gap < -.035) r = 0;
      // The very end of a released strand pinches off into a final pearl.
      if (r === 0) strand = 0;
      else {
        if (strand < bead.length) r *= bead[strand];
        strand++;
        visible = true;
      }
      const bottom = floor + rise * this.landed - .04;
      for (let k = 0; k < sides; k++) {
        const p = circle[k], offset = r * p.x / speed;
        if (!i) {
          const along = power ? 4 * cell / speed : 0;
          vertices.setXYZ(k, x - vx * along - vy * offset, y - vy * along + vx * offset, r * p.z);
        }
        vertices.setXYZ((i + 1) * sides + k, x - vertical * offset, Math.max(bottom, y) + vx * offset, r * p.z);
      }
    }
    this.stream.visible = visible;
    if (visible) {
      vertices.needsUpdate = true;
      this.stream.geometry.computeBoundingSphere();
    } else if (this.landed === amount) {
      this.trail.fill(0);
      this.amounts.fill(amount);
    }
  }

  private splash(surface: number) {
    for (let i = 0; i < this.spray.length; i++) {
      const drop = this.spray[i];
      const age = this.waveTime - i * .038, rate = 3.7 + i * .15;
      const t = age * rate % 1;
      drop.visible = this.hit > 0 && age >= 0 && t >= this.quiet * rate;
      if (!drop.visible) continue;
      const a = i * 2.4 + this.elapsed * 1.75, r = .025 + .076 * t;
      drop.position.set(this.hitX + r * Math.cos(a), surface + .31 * t * (1 - t) * this.hit, r * Math.sin(a));
      drop.scale.setScalar(.022 * this.hit * Math.sin(t * Math.PI));
      drop.rotation.z = a + t * 4;
    }
    for (let i = 0; i < this.ripples.length; i++) {
      const ring = this.ripples[i];
      const age = this.waveTime - i * .19, t = age * 2.6 % 1;
      ring.visible = this.hit > 0 && age >= 0 && t >= this.quiet * 2.6;
      if (!ring.visible) continue;
      const r = .002 + t * Math.min(.011, (.18 - Math.abs(this.hitX)) / 11 - .002);
      ring.position.set(this.hitX, surface, 0);
      ring.scale.set(r, .015 * (1 - t) * this.hit, r);
    }
  }
}
