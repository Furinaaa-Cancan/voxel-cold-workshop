import * as THREE from 'three';
import { loadNormalizedFruitModel } from '../catalog/atlas.js';
import { mixHex } from '../simulation/engine.ts';
import type { SimulationResult } from '../types.js';
import { makePitcherGrip, pitcherArmScale } from './basePitcher.js';
import { Forearm } from './forearm.js';
import { VoxelLattice, VOXEL_PALETTES as P, VOXEL_SOLID_MAT, voxelHash } from './voxelEngine.ts';

// The pitcher, glass and stream share a 16 mm grid.
const CELL = .016, GRAVITY = 9.81 / CELL;
const CUP_X = 6.5, FLOOR = 5, DEPTH = 25.5;
const SLIDE_START = .23;
const WIDTH = 20, HEIGHT = 24, JUG_DEPTH = 21, SPOUT = 2;
const HANDLE_X = -16.5, HANDLE_Y = 12;
const glass = new THREE.MeshStandardMaterial({
  color: '#edffff', vertexColors: true, roughness: .2, transparent: true, opacity: .15, depthWrite: false,
  emissive: '#92d6f2', emissiveIntensity: .24,
});
const porcelain = new THREE.MeshStandardMaterial({
  vertexColors: true, roughness: .44, emissive: '#d2f4ff', emissiveIntensity: .22,
});
const aqua = ['#b1dfdb', '#d0ede4', '#e8fffc'];
const jade = ['#255854', '#336965', '#447971'];
const white = ['#fffdf5', '#fffae6'];
const honey = ['#ffde93', '#edb757', '#e8a850'];
const clamp = (t: number) => Math.max(0, Math.min(1, t));
const ease = (t: number) => t <= 0 ? 0 : t >= 1 ? 1 : t * t * (3 - 2 * t);

function cloth(): THREE.Mesh {
  const mat = new VoxelLattice(1);
  for (let x = -22; x <= 22; x++) for (let z = -18; z <= 18; z++) {
    if (x < -14 && z > 12 || Math.abs(x) + Math.abs(z) > 38) continue;
    const check = (Math.floor((x + 22) / 4) & 1) + (Math.floor((z + 18) / 4) & 1);
    const hem = Math.abs(x) === 21 || Math.abs(z) === 17;
    mat.set(x, 0, z, hem ? P.blushDeep : [P.linen, P.blush, ['#db8472', '#e48c77']][check]);
    if (z === 18 && !(x & 1)) mat.set(x, 0, 19, P.linen);
  }
  return mat.buildMesh(VOXEL_SOLID_MAT, { name: 'gingham', dropBottomAtZero: true });
}

function tumbler(): THREE.Group {
  const cup = new THREE.Group();
  const solid = new VoxelLattice(1), clear = new VoxelLattice(1), glints = new VoxelLattice(1);
  solid.fillCylinder(0, 1, 0, 14, 14, 1, jade);
  solid.fillCylinder(0, 2, 0, 14, 14, 1, P.sage);
  solid.fillCylinder(0, 2, 0, 12, 12, 1, jade, { overwrite: true });
  solid.fillCylinder(0, 3, 0, 11, 11, 1, honey);
  clear.fillCylinder(0, 4, 0, 11, 11, 28, aqua, { hollow: true });
  for (let x = -12; x <= 12; x++) for (let z = -12; z <= 12; z++) {
    const d = Math.hypot(x, z);
    if (d >= 10 && d <= 11.6) glints.set(x, 32, z, d > 10.9 ? aqua : white);
    if (d >= 10 && d <= 11.32) {
      // A few hard glints read as reflections even against a bright kitchen window.
      for (let y = 5; y < 32; y++) {
        if ((x === -7 && z > 0 && (y > 21 || y > 8 && y < 13)) ||
            (x === 9 && z > 0 && y > 11 && y < 26) ||
            (x === -5 && z > 0 && y > 25 && y < 30)) {
          clear.del(x, y, z);
          glints.set(x, y, z, white);
        }
      }
    }
  }
  cup.add(clear.buildMesh(glass, { castShadow: false }), solid.buildMesh(), glints.buildMesh(porcelain));

  // Enamel version of the shop's C-and-cube mark.
  const badge = new VoxelLattice(.69, true);
  const mark = [
    '   ccccc  ', '  cc   cc ', ' cc       ', ' c    t   ', ' c   ttt  ',
    ' c  ltttr ', ' c  lltrr ', ' cc llrrr ', '  cc lr   ', '   cccc   ',
  ];
  for (let x = -8; x <= 8; x++) for (let y = -8; y <= 8; y++) {
    const d = Math.hypot(x, y);
    if (d <= 8) badge.set(x, y, 0, d > 7 ? honey : jade[0]);
    const pixel = mark[4 - y]?.[x + 4];
    if (pixel && pixel !== ' ') badge.set(x, y, 1, pixel === 'c' ? white : pixel === 't' ? '#ffe89d' : pixel === 'l' ? '#f8ba54' : '#e58248');
  }
  const logo = badge.buildMesh();
  logo.position.set(.2, 17.5, 11.55);
  cup.add(logo);
  return cup;
}

function pitcher(): THREE.Group {
  const group = new THREE.Group();
  const clear = new VoxelLattice(1), trim = new VoxelLattice(1, true), glints = new VoxelLattice(1);
  const side = (JUG_DEPTH + 1) / 2;
  // Glass walls surround the rectangular liquid volume. Leave the pouring channel open.
  for (let x = -11; x <= 10; x++) for (let z = -side; z <= side; z++) {
    if (x !== -11 && x !== 10 && Math.abs(z) !== side) continue;
    for (let y = 0; y < HEIGHT; y++) {
      const edge = (x === -11 || x === 10) && Math.abs(z) === side;
      if (edge || y === HEIGHT - 1 && (x !== 10 || Math.abs(z) > 2)) glints.set(x, y, z, aqua);
      else clear.set(x, y, z, aqua);
    }
  }
  for (let z = -3; z <= 3; z++) {
    for (let i = 0; i < SPOUT; i++) glints.set(10, HEIGHT + i, z, aqua);
    if (Math.abs(z) === 3) glints.set(9, HEIGHT, z, aqua);
  }
  trim.fillBox(0, -1, .5, 22, 2, JUG_DEPTH + 2, jade);
  trim.fillBox(0, -2.5, .5, 20, 1, JUG_DEPTH, P.brass);
  trim.fillBox(0, -3.5, .5, 16, 1, JUG_DEPTH - 4, P.charcoal);
  for (const y of [6, 18]) {
    trim.fillBox(-14.5, y, .5, 7, 2, 3, P.cream);
    trim.fillBox(-12, y, 1, 2, 4, 4, jade, { overwrite: true });
    trim.set(-13, y, 2, honey, undefined, true);
  }
  for (const [w,d] of [[3,1],[1,3]]) {
    trim.fillBox(HANDLE_X, HANDLE_Y, .5, w, 12, d, P.cream);
    trim.fillBox(HANDLE_X, HANDLE_Y, .5, w, 8, d, P.sage, { overwrite: true });
  }
  for (let y = 3; y < HEIGHT - 1; y += 3) {
    glints.fillBox(-5, y + .5, side + 1, y % 6 ? 2 : 4, 1, 1, white);
  }
  glints.fillBox(7, 15, side + 1, 1, 12, 1, white);
  glints.fillBox(7, 5, side + 1, 1, 3, 1, aqua);
  group.add(clear.buildMesh(glass, { castShadow: false }), trim.buildMesh(), glints.buildMesh(porcelain));
  for (const part of group.children) part.position.x = .5;
  const grip = makePitcherGrip();
  grip.position.set(HANDLE_X, HANDLE_Y, 0);
  grip.scale.multiplyScalar(1/CELL);
  group.add(grip);
  return group;
}

function drink(sim: SimulationResult, mat: THREE.Material): THREE.Mesh {
  const mix = new VoxelLattice(1);
  const pulp = sim.chunkPalettes.flat();
  const colors = [sim.accent, mixHex(sim.accent, sim.colors[0], .62), ...sim.colors.slice(1)];
  for (let x = -9; x <= 9; x++) for (let z = -9; z <= 9; z++) {
    if (Math.hypot(x, z) >= 10) continue;
    for (let y = 0; y < 26; y++) {
      const p = voxelHash(x, y, z);
      const level = (y + Math.sin(x * .43 + z * .21) * 1.7 + p * 3) / 6;
      const tone = colors[Math.max(0, Math.min(4, Math.floor(level)))];
      mix.set(x, y, z, p < .018 ? sim.garnishColor : p < .11 ? pulp : p > .94 ? sim.pale : tone);
    }
  }
  const mesh = mix.buildMesh(mat);
  mesh.scale.set(.995, 1, .995);
  mesh.position.y = FLOOR;
  return mesh;
}

function garnish(tint: THREE.Material): THREE.Group {
  const top = new THREE.Group();
  const cream = new VoxelLattice(.72);
  // Spiral of whipped foam and a sprig of mint.
  for (let i = 0; i <= 44; i++) {
    const t = i / 44, r = 6.4 * (1 - t), a = t * Math.PI * 4;
    const size = 3.3 - t * 1.65;
    cream.fillEllipsoid(Math.cos(a) * r, 1 + 7 * t, Math.sin(a) * r, size, size, size, white);
  }
  const mint = new VoxelLattice(.72);
  for (const side of [-1, 1]) for (let i = 0; i < 10; i++) {
    const width = Math.round(Math.sin(i / 9 * Math.PI) * 2);
    for (let j = -width; j <= width; j++) {
      mint.set(side * (4 + i), 3 + i + j, 2 - j, j === 0 ? P.leaf[2] : ['#7fbd54', '#94cc63']);
    }
  }
  const fruitBits = new VoxelLattice(.68);
  for (const [x,y,z,size] of [[4,3,7,2],[-1,2,8,1.5],[-3,2,7,1.5],[1,6,4,1.4],[6,2,4,1.4]]) {
    fruitBits.fillBox(x,y,z,size,size,size,white);
  }
  top.add(cream.buildMesh(porcelain), mint.buildMesh(), fruitBits.buildMesh(tint));
  const straw = new VoxelLattice(.72, true);
  for (let y = -9; y < 30; y++) for (let x = -1; x <= 1; x++) for (let z = -1; z <= 1; z++) {
    if (x || z) straw.set(x, y, z, ((y - x + 32) % 7) < 3 ? '#eb5c54' : white);
  }
  const tube = straw.buildMesh();
  tube.position.set(6, 0, -4);
  tube.rotation.z = -.34;
  top.add(tube);
  top.position.y = FLOOR + DEPTH;
  return top;
}

// Half a second covers the longest flight, into an empty glass.
const RINGS = 42, SIDES = 8, STEP = .0125;
const circle = Array.from({ length: SIDES }, (_, i) => {
  const a = i * 2 * Math.PI / SIDES;
  return { x: Math.cos(a), z: Math.sin(a) };
});

// In a tilted rectangular pitcher the remaining section is first a trapezoid,
// then a triangle. Invert its area for the angle where liquid meets the lip.
const lipAngle = (fraction: number) => fraction > .5
  ? Math.atan(2 * HEIGHT * (1 - fraction) / WIDTH)
  : Math.atan2(HEIGHT, 2 * WIDTH * fraction);
const lipX = (power: number) => -2.6 - .8 * power;
const lipY = (fill: number, power: number, time: number) =>
  47 - 1.75 * power - 5 * fill + Math.sin(time * 2.6) * .24;

function streamGeometry(): THREE.BufferGeometry {
  const g = new THREE.BufferGeometry(), indices: number[] = [];
  for (let j = 0; j < RINGS - 1; j++) for (let i = 0; i < SIDES; i++) {
    const a = j * SIDES + i, b = j * SIDES + (i + 1) % SIDES;
    indices.push(a, b, a + SIDES, b, b + SIDES, a + SIDES);
  }
  g.setIndex(indices);
  g.setAttribute('position', new THREE.Float32BufferAttribute(new Float32Array(RINGS * SIDES * 3), 3));
  return g;
}

function ring(verts: THREE.Float32BufferAttribute, index: number, x: number, y: number,
              vx: number, vy: number, radius: number): void {
  const width = radius / Math.hypot(vx, vy);
  for (let i = 0; i < SIDES; i++) {
    const p = circle[i], offset = p.x * width;
    verts.setXYZ(index * SIDES + i, x - vy * offset, y + vx * offset, -1 + radius * p.z);
  }
}

export class PourTable extends THREE.Group {
  private readonly stage = new THREE.Group();
  private readonly cup = tumbler();
  private readonly jar = pitcher();
  private readonly socket = this.jar.getObjectByName('pitcher-wrist')!;
  private readonly arm = new Forearm('left',pitcherArmScale/CELL);
  private readonly tint = new THREE.MeshStandardMaterial({ roughness: .65, emissiveIntensity: .24 });
  private readonly topping = garnish(this.tint);
  private readonly blend = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: .47, emissiveIntensity: .11 });
  private readonly mix = new THREE.MeshStandardMaterial({ roughness: .4, flatShading: true, emissiveIntensity: .19 });
  private readonly contents = new THREE.Mesh(new THREE.BoxGeometry(WIDTH, HEIGHT, JUG_DEPTH), this.mix);
  private readonly corners = this.contents.geometry.getAttribute('position');
  private readonly stream = new THREE.Mesh(streamGeometry(), this.mix);
  private readonly amounts = new Float64Array(RINGS - 1);
  private readonly powers = new Float64Array(RINGS - 1);
  private readonly foam = new THREE.MeshStandardMaterial({ roughness: .86, flatShading: true, emissive: '#fce9d4', emissiveIntensity: .19 });
  private readonly surface: THREE.Mesh;
  private readonly crests: number[][] = [];
  private readonly drops: THREE.Mesh[] = [];
  private recipe?: SimulationResult;
  private juice?: THREE.Mesh;
  private fruit?: THREE.Group;
  private time = 0;
  private reveal = 1;
  private lastTilt = 0;
  private carry = 0;
  private landed = 0;
  private impact = 0;
  private waveTime = 0;
  private quiet = 0;

  constructor() {
    super();
    this.name = 'pour_table';
    this.stage.visible = false;
    this.stage.scale.setScalar(CELL);
    this.add(this.stage);
    this.stage.add(cloth(), this.cup, this.jar, this.arm, this.stream);
    this.jar.add(this.contents);
    // Keep the original corners for whenever a drained side opens up again.
    this.contents.geometry.setAttribute('position', new THREE.Float32BufferAttribute(new Float32Array(this.corners.count * 3), 3));

    const cap = new VoxelLattice(1);
    cap.fillCylinder(0, 0, 0, 9.6, 9.6, 1, white);
    for (let i = 0; i < 32; i++) {
      const a = i * Math.PI / 16, r = 7 + voxelHash(i, 1, 2);
      cap.set(Math.cos(a) * r, 1, Math.sin(a) * r, P.cream);
    }
    this.surface = cap.buildMesh(this.foam);
    // Bucket the top vertices by distance from the jet. Move shared corners
    // together so a travelling ripple cannot tear seams in the voxel cap.
    const verts = this.surface.geometry.getAttribute('position');
    for (let i = 0; i < verts.count; i++) {
      if (verts.getY(i) !== 1) continue;
      const r = Math.round(Math.hypot(verts.getX(i), verts.getZ(i) + 1));
      (this.crests[r] ??= []).push(i);
    }
    this.cup.add(this.surface, this.topping);

    const box = new THREE.BoxGeometry();
    for (let i = 0; i < 8; i++) {
      const drop = new THREE.Mesh(box, i % 3 ? this.mix : this.tint);
      drop.visible = false;
      this.drops.push(drop);
      this.cup.add(drop);
    }
  }

  private setRecipe(sim: SimulationResult): THREE.Mesh {
    if (sim === this.recipe && this.juice) return this.juice;
    this.recipe = sim;
    if (this.juice) {
      this.cup.remove(this.juice);
      this.juice.geometry.dispose();
    }
    const juice = drink(sim, this.blend);
    this.juice = juice;
    this.cup.add(juice);
    this.mix.color.set(mixHex(sim.colors[1], sim.colors[0], .43));
    this.mix.emissive.copy(this.mix.color);
    this.blend.emissive.set(sim.colors[0]);
    this.tint.color.set(mixHex(sim.accent, sim.garnishColor, .54));
    this.tint.emissive.copy(this.tint.color);
    this.foam.color.set(sim.pale);

    // The atlas owns the shared geometry. Only the clone's materials belong to us.
    if (this.fruit) {
      this.topping.remove(this.fruit);
      this.fruit.traverse(o => {
        if (o instanceof THREE.Mesh) for (const m of Array.isArray(o.material) ? o.material : [o.material]) m.dispose();
      });
      this.fruit = undefined;
    }
    void loadNormalizedFruitModel(sim.resolvedFruits[0].entry.id).then(fruit => {
      if (!fruit || juice !== this.juice) return;
      this.fruit = fruit;
      fruit.traverse(o => {
        if (o instanceof THREE.Mesh && o.material instanceof THREE.MeshStandardMaterial) {
          o.material.emissive.copy(o.material.color);
          o.material.emissiveIntensity = .18;
        }
      });
      fruit.position.set(-5.3, 3.5, 3);
      fruit.scale.setScalar(10.8);
      fruit.rotation.set(.06, -.4, .35);
      this.topping.add(fruit);
    });
    return juice;
  }

  settle(fill:number):void {
    this.time = this.lastTilt = this.carry = this.waveTime = this.quiet = 0;
    this.reveal = fill >= 1 ? 1 : 0;
    this.landed = fill;
    this.amounts.fill(fill);
    this.powers.fill(0);
    this.stream.visible = false;
    if (this.impact) this.ripple(0);
    for (const drop of this.drops) drop.visible = false;
    this.impact = 0;
  }

  pose(sim: SimulationResult, fill: number, tilt: number, dt: number): void {
    dt = clamp(dt);
    const full = fill >= 1;
    if (sim !== this.recipe || fill < this.amounts[0]) this.settle(fill);
    const juice = this.setRecipe(sim);
    this.stage.visible = true;
    this.time += dt;
    if (!full) this.lastTilt = tilt;
    const power = full ? 0 : clamp((tilt - .45) / .55);
    const hit = this.pour(fill, power, dt);
    this.reveal = full ? Math.min(this.landed === 1 ? 1 : SLIDE_START, this.reveal + dt) : 0;
    this.tip(fill);
    const level = FLOOR + DEPTH * this.landed;
    juice.visible = this.surface.visible = this.landed > 0;
    juice.scale.y = this.landed * DEPTH / 26;
    this.surface.position.y = Math.max(FLOOR, level - .1);
    this.surface.scale.y = Math.min(1, this.landed * 18);
    this.splash(hit, dt);

    // Let the last of the stream land before sliding the coaster to centre.
    this.cup.position.x = CUP_X * (1 - ease((this.reveal - SLIDE_START) / .53));
    const crown = ease((this.reveal - .29) / .4);
    this.topping.visible = crown > 0;
    this.topping.scale.setScalar(crown);
    this.topping.position.y = FLOOR + DEPTH + Math.sin(crown * Math.PI) * 1.6;
  }

  private tip(fill: number): void {
    this.arm.visible = this.jar.visible = this.reveal < .57;
    if (!this.jar.visible) return;

    const reach = ease(this.lastTilt / .45);
    const power = clamp((this.lastTilt - .45) / .55);
    const fraction = .77 * (1 - fill);
    const retreat = ease(this.reveal / .57);
    const tip = lipAngle(fraction);
    const angle = reach * tip * (1 - retreat * .83);
    const c = Math.cos(angle), s = Math.sin(angle);
    // As the pitcher empties the handle sweeps a longer arc. Advance the
    // lip earlier to keep the wrist moving forward throughout the lift.
    const lead = (HEIGHT - HANDLE_Y) * tip * .5;
    const x = lipX(power) - (9.4 - lead * reach) * (1 - reach) - 83 * retreat;
    const y = lipY(fill, power, this.time) + 11 * (1 - reach) + 40 * retreat;
    this.jar.rotation.z = -angle;
    this.jar.position.set(x - WIDTH / 2 * c - HEIGHT * s, y + WIDTH / 2 * s - HEIGHT * c, -1);

    this.arm.pose(this.socket);

    this.contents.visible = fraction > 0;
    if (!this.contents.visible) return;
    const slope = s / c, mean = fraction * HEIGHT;
    const left = Math.max(0, mean - slope * WIDTH / 2);
    const right = left > 0 ? mean + slope * WIDTH / 2 : Math.sqrt(2 * slope * WIDTH * mean);
    const start = left > 0 ? 0 : WIDTH - right / slope;
    const verts = this.contents.geometry.getAttribute('position');
    for (let i = 0; i < verts.count; i++) {
      const nearLip = this.corners.getX(i) > 0;
      const top = this.corners.getY(i) > 0;
      verts.setXYZ(i, nearLip ? WIDTH / 2 : start - WIDTH / 2, top ? nearLip ? right : left : 0, this.corners.getZ(i));
    }
    verts.needsUpdate = true;
    this.contents.geometry.computeBoundingSphere();
  }

  private pour(fill: number, power: number, dt: number): number {
    if (!power && !this.stream.visible && this.landed === fill) return 0;

    // Sample the lip at a fixed cadence, independent of render rate. A zero
    // pressure sample leaves a gap that falls with the rest of the stream.
    const amounts = this.amounts, powers = this.powers;
    this.carry += dt;
    while (this.carry >= STEP) {
      this.carry -= STEP;
      const t = this.carry / dt;
      amounts.copyWithin(2, 1);
      powers.copyWithin(2, 1);
      amounts[1] = fill + (amounts[0] - fill) * t;
      powers[1] = power + (powers[0] - power) * t;
    }
    amounts[0] = fill;
    powers[0] = power;

    const verts = this.stream.geometry.getAttribute('position');
    let visible = false, hit = 0, remaining = 0;
    for (let i = 0; i < amounts.length; i++) {
      const age = i ? this.carry + (i - 1) * STEP : 0;
      const fraction = .77 * (1 - amounts[i]), p = powers[i];
      // A zero-width tip belongs to the adjacent parcel of liquid. Follow
      // its path even when the player has already drawn the glass jug back.
      const flow = p || powers[i - 1] || powers[i + 1] || 0;
      const angle = lipAngle(fraction), c = Math.cos(angle), s = Math.sin(angle);
      const width = Math.min(1.85 * Math.sqrt(flow), .32 + fraction * WIDTH);
      const r = p ? width : 0;
      const x = lipX(flow) - c * width + s * SPOUT;
      const y = lipY(amounts[i], flow, this.time - age) + s * width + c * SPOUT;
      const dx = CUP_X - x, rise = dx * c / s;
      const fall = y + rise - (FLOOR + DEPTH * amounts[i]);
      const flight = Math.sqrt(2 * fall / GRAVITY);
      const t = Math.min(1, age / flight);
      // Area times speed is constant along a strand. It thickens slightly
      // at the crest, then narrows as gravity accelerates the falling drink.
      const vy = rise - 2 * fall * t;
      const taper = Math.sqrt(Math.hypot(dx, rise) / Math.hypot(dx, vy));

      if (!i) {
        // Put the inlet four cells inside the jug. Keep its highest edge
        // submerged as the shrinking wedge of liquid reaches the spout.
        const inlet = Math.min(r, 2 * c / s);
        ring(verts, 0, x + c * (r - inlet) - s * (SPOUT + 4),
          y - s * (r - inlet) - c * (SPOUT + 4), s, c, inlet);
      }
      if (age >= flight) {
        // Find the intersection between samples so the level rises smoothly
        // even on fast displays. Only this fraction has reached the glass.
        const u = remaining / (remaining + (age - flight));
        const amount = amounts[i - 1] + (amounts[i] - amounts[i - 1]) * u;
        this.landed = Math.max(this.landed, amount);
        hit = Math.sqrt(powers[i - 1] + (p - powers[i - 1]) * u);
        const level = FLOOR + DEPTH * this.landed;
        const radius = Math.min(1.85 * hit, .32 + .77 * (1 - amount) * WIDTH);
        ring(verts, i + 1, CUP_X, level, dx, vy, radius * taper);
        for (let j = i + 2; j < RINGS; j++) ring(verts, j, CUP_X, level, 1, 0, 0);
        break;
      }
      remaining = flight - age;
      const radius = r * taper * (1 + .05 * Math.sin((this.time - age) * 22));
      ring(verts, i + 1, x + dx * t, y + t * (rise - fall * t), dx, vy, radius);
      if (r > 0) visible = true;
    }
    this.stream.visible = visible;
    if (visible) {
      verts.needsUpdate = true;
      this.stream.geometry.computeBoundingSphere();
    } else if (this.landed === fill) {
      this.powers.fill(0);
      this.amounts.fill(fill);
    }
    return hit;
  }

  private ripple(strength: number): void {
    const verts = this.surface.geometry.getAttribute('position');
    for (let r = 1; r < this.crests.length; r++) {
      const crest = Math.sin(1.18 * r - 23 * this.waveTime);
      const height = 1 + strength * (r < 2 ? -.61 : (.62 + .5 * crest) * (1 - r / 12));
      for (const i of this.crests[r]) verts.setXYZ(i, verts.getX(i), height, verts.getZ(i));
    }
    verts.needsUpdate = true;
  }

  private splash(hit: number, dt: number): void {
    if (!hit && !this.impact) return;
    this.waveTime = this.impact ? this.waveTime + dt : 0;
    this.quiet = hit ? 0 : this.quiet + dt;
    this.impact = Math.max(hit, this.impact * Math.exp(-10 * dt));
    if (this.impact < .015) this.impact = 0;
    this.ripple(this.impact);
    const foamTop = this.surface.position.y + this.surface.scale.y;
    for (let i = 0; i < this.drops.length; i++) {
      const drop = this.drops[i];
      const age = this.waveTime - i * .033;
      const rate = 3.5 + .15 * i, t = age * rate % 1;
      // Finish droplets that are still airborne, but do not launch new ones.
      drop.visible = this.impact > 0 && age >= 0 && t >= this.quiet * rate;
      if (!drop.visible) continue;
      const a = i * 2.4 + this.waveTime * 1.7;
      const r = 1.1 + 5.5 * t;
      drop.position.set(Math.cos(a) * r, foamTop + t * (1 - t) * (8 + 10 * this.impact), -1 + Math.sin(a) * r);
      drop.scale.setScalar(1.16 * Math.sqrt(this.impact) * Math.sin(Math.PI * t));
      drop.rotation.z = a + t * 3;
    }
  }
}
