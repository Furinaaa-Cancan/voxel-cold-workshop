import { encodeQR } from './qr.js';
import { easeC2, pathAt, settleUp, ring, motorMotion, motorMotionHold, motorEnvelope, type PathKey } from './motion.js';

// THREE is supplied by the bundled offline runtime, or by src/vite-entry.ts.
declare const THREE: any;
export type V3 = [number, number, number];
interface Cube { p: V3; s: V3; color: string; r?: V3; q?: [number, number, number, number]; glass?: boolean; role?: string; part?: string; }
interface Transform { p?: V3; r?: V3; s?: number | V3; }
const C = {
  green: ['#364e28', '#435e2d', '#557334', '#637d39', '#789043'],
  flesh: ['#d0db83', '#dfe59a', '#c1d176', '#e2e8a1'],
  milk: ['#f5efd6', '#ece6c9', '#fffae8'],
  wood: ['#cda775', '#d6b584', '#e0c298', '#caab80', '#dab98a'],
  brown: ['#86562f', '#a26e3c', '#734728', '#b4824b'],
  grass: ['#67814a', '#829957', '#506d3b'],
  metal: ['#b4c5bd', '#a1b5af', '#d1d9cc'],
};
const clamp = (x: number, a = 0, b = 1) => Math.max(a, Math.min(b, x));
const mix = (a: number, b: number, t: number) => a + (b - a) * t;
// Zero endpoint acceleration keeps adjacent stages from snapping into motion.
const smooth = easeC2;
const phase = (t: number, a: number, b: number) => smooth((t - a) / (b - a));
const noise = (n: number) => { const a = Math.sin(n * 127.1 + 311.7) * 43758.5453123; return a - Math.floor(a); };
const choose = (arr: string[], seed: number) => arr[Math.floor(noise(seed) * arr.length)];
const vMix = (a: V3, b: V3, p: number): V3 => [mix(a[0], b[0], p), mix(a[1], b[1], p), mix(a[2], b[2], p)];
function cube(p: V3, s: number | V3, color: string, extra: Partial<Cube> = {}): Cube {
  return { p, s: typeof s === 'number' ? [s, s, s] : s, color, ...extra };
}
// Same XYZ Euler convention as Three.js: apply Z, then Y, then X to points.
// The old implementation used the reverse order and discarded child rotations.
function rotate(p: V3, r: V3): V3 {
  let [x, y, z] = p; const [a, b, c] = r;
  if(a===0 && b===0 && c===0) return [x,y,z];
  [x, y] = [x * Math.cos(c) - y * Math.sin(c), x * Math.sin(c) + y * Math.cos(c)];
  [x, z] = [x * Math.cos(b) + z * Math.sin(b), -x * Math.sin(b) + z * Math.cos(b)];
  [y, z] = [y * Math.cos(a) - z * Math.sin(a), y * Math.sin(a) + z * Math.cos(a)];
  return [x, y, z];
}
function transformed(c: Cube, tr: Transform = {}): Cube {
  const ss = tr.s ?? 1, s: V3 = typeof ss === 'number' ? [ss, ss, ss] : ss;
  const r = tr.r ?? [0, 0, 0], p = tr.p ?? [0, 0, 0];
  const pos = rotate([c.p[0] * s[0], c.p[1] * s[1], c.p[2] * s[2]], r);
  let q: Cube['q'];
  let resultR=r;
  if (r.every(v=>v===0)) { q=c.q; resultR=c.r??r; }
  else if (c.q || c.r?.some(v=>v!==0)) {
    const parent = new THREE.Quaternion().setFromEuler(new THREE.Euler(...r));
    const child = c.q ? new THREE.Quaternion(...c.q) : new THREE.Quaternion().setFromEuler(new THREE.Euler(...(c.r ?? [0, 0, 0])));
    parent.multiply(child); q = [parent.x, parent.y, parent.z, parent.w];
  }
  return { ...c, p: [pos[0] + p[0], pos[1] + p[1], pos[2] + p[2]], s: [c.s[0] * s[0], c.s[1] * s[1], c.s[2] * s[2]], r:resultR, q };
}
function point(p: V3, tr: Transform): V3 { return transformed(cube(p, .01, '#ffffff'), tr).p; }
function add(out: Cube[], source: Cube[], tr: Transform = {}, role?: string): void {
  if (typeof tr.s === 'number' && tr.s < .002) return;
  const identity=(!tr.p || tr.p.every(v=>v===0)) && (!tr.r || tr.r.every(v=>v===0))
    && (tr.s===undefined || tr.s===1 || (Array.isArray(tr.s) && tr.s.every(v=>v===1)));
  if(identity) { source.forEach(c=>out.push(role?{...c,role}:c)); return; }
  source.forEach(c => { const item = transformed(c, tr); if (role) item.role = role; out.push(item); });
}
function aabb(c: Cube): {min: V3; max: V3} {
  const q = c.q ? new THREE.Quaternion(...c.q) : new THREE.Quaternion().setFromEuler(new THREE.Euler(...(c.r ?? [0,0,0])));
  const m = new THREE.Matrix4().makeRotationFromQuaternion(q).elements;
  const half: V3 = [0,1,2].map(i => (Math.abs(m[i])*c.s[0]+Math.abs(m[i+4])*c.s[1]+Math.abs(m[i+8])*c.s[2])/2) as V3;
  return { min: c.p.map((v,i) => v-half[i]) as V3, max: c.p.map((v,i) => v+half[i]) as V3 };
}
function easeFall(t: number, a: number, b: number): number { const u = clamp((t-a)/(b-a)); return u*u; }
const POUR = { start: 27.6, stop: 29.55, gravity: 9.0 };
// The vessel has one structural axis: the handle is +X, the open spout is -X.
// Derive the receiving side and pour rotation from that same axis.
const POUR_SIDE = -1;
const JAR = {
  bottom: 1.11, top: 3.17, x: .57, z: .51,
  pourSide: POUR_SIDE, handleSide: -POUR_SIDE,
  spout: [POUR_SIDE * 1.08, 3.25, 0] as V3,
  handleGrip: [-POUR_SIDE * 1.32, 2.26, 0] as V3,
  pivot: [0, .94, 0] as V3,
};
const CUP_X = JAR.pourSide * 2.4, CUP_Z = -.28, CUP_SCALE = .75, CUP_Y = -.0625;
const LID_CLOSE: PathKey[] = [
  // Keep the original clear patch of table; rise outside the spout before closing.
  {t:20.0,p:[-2.15,-3.15,-.55]},
  {t:20.34,p:[-2.0,1.25,-.49],v:[1.8,3.0,.40]},
  {t:20.62,p:[-.32,1.15,-.03],v:[3.5,-2.8,.30]},
  {t:20.82,p:[0,.40,0],v:[0,-3.2,0]},
  {t:21.05,p:[0,0,0]}
];
const LID_OPEN: PathKey[] = [
  {t:24.3,p:[0,0,0]},
  {t:24.75,p:[.12,1.22,-.02],v:[1.25,1.0,-.18]},
  {t:25.15,p:[2.65,1.35,-1.65]}
];
const LID_RETURN: PathKey[] = [
  {t:32.2,p:[2.65,1.35,-1.65]},
  {t:32.52,p:[.13,.94,-.015],v:[-1.6,-2.0,.15]},
  {t:32.87,p:[0,0,0]}
];
function lidOffset(t: number, intensity = 1): V3 {
  let p: V3;
  if (t < 24.3) p = pathAt(t, LID_CLOSE);
  else if (t < 32.2) p = pathAt(t, LID_OPEN);
  else p = pathAt(t, LID_RETURN);
  p[1] += intensity * (settleUp(t, 21.05, .28, .045) + settleUp(t, 32.87, .20, .030));
  return p;
}
function pivotTransform(pivot: V3, delta: V3, r: V3): Transform {
  const offset = rotate(pivot, r);
  return {p:pivot.map((v,i)=>v + delta[i] - offset[i]) as V3, r};
}

function gravityTime(y: number, endY: number, vy = -.12): number {
  return (vy + Math.sqrt(vy*vy + 2*POUR.gravity*Math.max(0,y-endY)))/POUR.gravity;
}
// Emit from the actual moving mouth, not from a hard-coded point in space.
function stream(out: Cube[], t: number, start: number, stop: number, origin: V3 | ((born: number) => V3), vx: number, surface: number, color: string, role: string, size = .13): void {
  const interval = .045;
  for (let i = 0; i <= Math.ceil((stop-start)/interval); i++) {
    const born = start+i*interval; if (born>stop) break;
    const age=t-born; if (age<0) continue;
    // Already-emitted droplets follow gravity, not the vessel's current pose.
    const mouth = typeof origin === 'function' ? origin(born) : origin;
    const hit=gravityTime(mouth[1],surface+size/2);
    if (age>hit) continue;
    const p: V3=[mouth[0]+vx*age,mouth[1]-.12*age-.5*POUR.gravity*age*age,mouth[2]];
    const visible=phase(age,0,.038)*(1-phase(age,Math.max(.04,hit-.048),hit));
    out.push(cube(p,[size*visible,size*1.12*visible,size*visible],color,{role}));
  }
}

function makeStage(): { base: Cube[]; tiles: Cube[]; decor: Cube[] } {
  const base: Cube[] = [], tiles: Cube[] = [], decor: Cube[] = [];
  for (let x = 0; x < 16; x++) for (let z = 0; z < 16; z++) {
    const px = (x - 7.5) * .4, pz = (z - 7.5) * .4;
    tiles.push(cube([px, -.04, pz], [.401, .18, .401], choose(C.wood, x * 23 + z * 5), { role: 'tile' }));
    if (x === 0 || z === 0 || x === 15 || z === 15) base.push(cube([px, -.30, pz], [.401, .34, .401], choose(['#bd925d', '#c79d6a', '#b48b60', '#cea371'], x + 32 * z), { role: 'base' }));
  }
  base.push(cube([0, -.36, 0], [5.7, .19, 5.7], '#bd976c', { role: 'base' }));
  const tufts = [[-2.65, -2.4], [-2.8, .7], [-1.9, 2.6], [.55, 2.65], [2.7, .9], [2.75, -2.5], [1.45, -2.8]];
  tufts.forEach(([x, z], k) => {
    decor.push(cube([x, .11, z], [.44, .13, .4], '#8c9b5b'));
    for (let i = 0; i < 3; i++) {
      const h = .20 + .13 * noise(k * 8 + i);
      decor.push(cube([x + (i - 1) * .16, .17 + h / 2, z + (i % 2) * .13], [.17, h, .17], choose(C.grass, i + k * 4)));
    }
  });
  // A single short fence and two flowers: the object remains the focal point.
  [-.0, .65, 1.3].forEach(x => {
    decor.push(cube([x + 1.1, .50, -2.6], [.19, .87, .19], '#966735'));
    decor.push(cube([x + 1.1, .97, -2.6], [.23, .12, .24], '#bb8953'));
  });
  decor.push(cube([1.74, .65, -2.6], [1.53, .16, .15], '#b3844e'));
  decor.push(cube([1.74, .29, -2.6], [1.53, .15, .15], '#a57541'));
  [[-2.7, 1.9], [2.6, -.9]].forEach(([x, z]) => {
    decor.push(cube([x, .26, z], [.12, .42, .12], '#668448'));
    decor.push(cube([x, .5, z], .18, '#d9ad54'));
    [[-.18, 0], [.18, 0], [0, -.18], [0, .18]].forEach(([dx, dz]) => decor.push(cube([x + dx, .49, z + dz], [.2, .12, .2], '#f6f0d7')));
    decor.push(cube([x + .16, .21, z], [.25, .1, .17], '#819653'));
  });
  [[-2, -2.5], [2.5, 2.1]].forEach(([x, z], i) => {
    decor.push(cube([x, .17, z], [.43, .25, .37], i ? '#a0a494' : '#b7baa6'));
    decor.push(cube([x - .13, .35, z], [.23, .13, .27], '#c5c7b5'));
  });
  // The timber border stays outside the QR's full four-module quiet zone.
  for (const z of [-3.28, 3.28]) base.push(cube([0, -.04, z], [6.72, .18, .16], '#bb996e', {role: 'base'}));
  for (const x of [-3.28, 3.28]) base.push(cube([x, -.04, 0], [.16, .18, 6.40], '#c7a67b', {role: 'base'}));
  return { base, tiles, decor };
}
function makeFruit(): { shell: Cube[][]; flesh: Cube[][]; pit: Cube[]; stem: Cube[] } {
  const shell: Cube[][] = [[], []], flesh: Cube[][] = [[], []], pit: Cube[] = [], stem: Cube[] = [];
  const s = .30;
  for (let yi = 0; yi < 12; yi++) {
    const t = (yi + .5) / 12, y = .24 + yi * s;
    const r = Math.pow(Math.sin(Math.PI * t), .64) * (1.43 - .61 * t);
    for (let xi = -5; xi < 5; xi++) for (let zi = -5; zi < 5; zi++) {
      const x = (xi + .5) * s, z = (zi + .5) * s, d = Math.hypot(x, z);
      if (d > r) continue;
      const side = z > 0 ? 0 : 1, seed = xi * 23 + zi * 13 + yi * 7;
      const occupied = (xx: number, yy: number, zz: number): boolean => {
        if (yy < 0 || yy >= 12) return false;
        const tt = (yy + .5) / 12, rr = Math.pow(Math.sin(Math.PI * tt), .64) * (1.43 - .61 * tt);
        return Math.hypot(xx, zz) <= rr;
      };
      const outer = !occupied(x + s, yi, z) || !occupied(x - s, yi, z) || !occupied(x, yi, z + s) || !occupied(x, yi, z - s) || !occupied(x, yi - 1, z) || !occupied(x, yi + 1, z);
      if (!outer && Math.hypot(x, y - 1.37, z) < .84) continue;
      (outer ? shell[side] : flesh[side]).push(cube([x, y, z], .302, choose(outer ? C.green : C.flesh, seed)));
    }
  }
  for (let x = -2; x <= 2; x++) for (let y = -2; y <= 2; y++) for (let z = -2; z <= 2; z++) {
    if (x * x + y * y + z * z > 5.3) continue;
    pit.push(cube([x * .23, 1.37 + y * .23, z * .23], .234, choose(C.brown, x * 11 + y * 5 + z)));
  }
  stem.push(cube([.0, 3.86, 0], [.26, .4, .26], '#84552e'));
  const leaf = [[.20, 3.82, .0], [.42, 3.86, 0], [.62, 3.79, 0], [.82, 3.73, 0], [.42, 3.86, .23], [.64, 3.79, .23]];
  leaf.forEach((p, i) => stem.push(cube(p as V3, [.26, .14, .25], choose(C.green.slice(2), i))));
  return { shell, flesh, pit, stem };
}
function makeKnife(): Cube[] {
  const a: Cube[] = [];
  for (let x = -5; x <= 2; x++) {
    a.push(cube([x * .27, 0, 0], [.273, x === -5 ? .20 : .38, .10], x % 2 ? '#d1d9d2' : '#b6c2bc'));
    if (x > -4) a.push(cube([x * .27, -.23, 0], [.273, .09, .08], '#e9e9dc'));
  }
  for (let x = 3; x < 7; x++) a.push(cube([x * .27, 0, 0], [.272, .30, .25], choose(C.brown, x)));
  return a;
}
function makeBlender(): { base: Cube[]; jar: Cube[]; lid: Cube[]; fluid: Cube[] } {
  const base: Cube[] = [], jar: Cube[] = [], lid: Cube[] = [], fluid: Cube[] = [];
  base.push(cube([0, .18, 0], [1.52, .18, 1.45], '#46504b'));
  for (let x = -2; x <= 2; x++) for (let z = -2; z <= 2; z++) for (let y = 0; y < 2; y++) {
    if (Math.abs(x) === 2 && Math.abs(z) === 2) continue;
    base.push(cube([x * .29, .38 + y * .28, z * .29], [.292, .282, .292], choose(['#ece6d5', '#dfd9c6', '#f2ecdb'], x * 2 + y + z * 3)));
  }
  base.push(cube([0, .56, .742], [.33, .33, .13], '#3f4c43'));
  base.push(cube([-.1, .64, .82], [.05, .12, .03], '#d0d4b5'));
  // Power indicator on the control panel, beside the switch; lit only while the motor runs
  // (colour is applied per frame in sceneAt). It used to be a stray green voxel half sunk
  // into the foot plate at the corner of the base.
  base.push(cube([.09, .66, .815], [.06, .06, .03], '#6f7d73', { part: 'power-led' }));
  jar.push(cube([0, .94, 0], [1.34, .18, 1.28], '#a7b7aa'));
  jar.push(cube([0, 1.07, 0], [1.34, .08, 1.28], '#d8dfca', {part:'sealed-jar-bottom'}));
  for (const x of [-.65, .65]) for (const z of [-.60, .60]) jar.push(cube([x, 2.185, z], [.11, 2.15, .11], (x + z) > 0 ? '#d3ded2' : '#9cafaa', {part:'sealed-jar-corner'}));
  for (const z of [-.62, .62]) jar.push(cube([0, 2.16, z], [1.24, 2.1, .035], '#c4d9d0', { glass: true }));
  // Leave a genuine notch at the pouring side; do not pour through a glass wall.
  jar.push(cube([JAR.handleSide * .67, 2.16, 0], [.035, 2.1, 1.18], '#c4d9d0', { glass: true }));
  jar.push(cube([JAR.pourSide * .67, 2.125, 0], [.035, 2.03, .44], '#c4d9d0', { glass: true }));
  for (const z of [-.405, .405]) jar.push(cube([JAR.pourSide * .67, 2.16, z], [.035, 2.1, .37], '#c4d9d0', { glass: true }));
  jar.push(cube([0, 3.25, -.62], [1.44, .13, .13], '#d0d9ce'));
  jar.push(cube([0, 3.25, .62], [1.44, .13, .13], '#e1e6d5'));
  jar.push(cube([JAR.handleSide * .66, 3.25, 0], [.13, .13, 1.18], '#bdcbbf'));
  for (const z of [-.42, .42]) jar.push(cube([JAR.pourSide * .66, 3.25, z], [.13, .13, .34], '#bdcbbf'));
  // The spout, its real lip and the emission anchor are defined together.
  const lipLength = Math.abs(JAR.spout[0]) - .60;
  const lipCenter = JAR.pourSide * (.60 + lipLength / 2);
  jar.push(cube([lipCenter, 3.17, 0], [lipLength, .08, .48], '#d2dbcc', { part: 'jar-spout' }));
  for (const z of [-.22, .22]) jar.push(cube([lipCenter, 3.25, z], [lipLength, .12, .09], '#d2dbcc', { part: 'jar-spout' }));
  // Preserve the original square handle, diametrically opposite the spout.
  jar.push(cube([JAR.handleSide * 1.02, 2.83, 0], [.70, .18, .21], '#8fa29a', { part: 'jar-handle' }));
  jar.push(cube([...JAR.handleGrip], [.18, 1.25, .21], '#8fa29a', { part: 'jar-handle' }));
  jar.push(cube([JAR.handleSide * 1.02, 1.69, 0], [.70, .18, .21], '#8fa29a', { part: 'jar-handle' }));
  lid.push(cube([0, 3.37, 0], [1.55, .22, 1.48], '#46524d'));
  lid.push(cube([0, 3.53, 0], [1.23, .11, 1.16], '#56635a'));
  lid.push(cube([0, 3.72, 0], [.44, .32, .42], '#39463e'));
  for (let x = -2; x <= 2; x++) for (let z = -2; z <= 2; z++) for (let y = 0; y < 7; y++) fluid.push(cube([x * .23, 1.16 + y * .25, z * .22], [.232, .252, .222], choose(['#becf7b', '#cbd888', '#d5de97', '#b7c776'], x * 12 + y * 3 + z)));
  lid.forEach(c => c.p[1] += .07);
  // A small cover over the spout lifts away with the entire lid before pouring.
  lid.push(cube([JAR.pourSide * .91, 3.41, 0], [.43, .14, .54], '#46524d', { part: 'spout-cover' }));
  return { base, jar, lid, fluid };
}
function makeCarton(): Cube[] {
  const a: Cube[] = [];
  for (let x = -1; x <= 1; x++) for (let z = -1; z <= 1; z++) for (let y = -2; y <= 2; y++) {
    if (Math.abs(x) !== 1 && Math.abs(z) !== 1 && Math.abs(y) !== 2) continue;
    a.push(cube([x * .25, y * .24, z * .25], [.252, .242, .252], y < -1 || y === 1 ? '#7eabb7' : '#f4efdf'));
  }
  a.push(cube([0, .70, 0], [.77, .15, .6], '#b7c9c5'));
  a.push(cube([0, .83, 0], [.76, .12, .24], '#e9ecdf'));
  a.push(cube([-.43, .55, 0], [.25, .21, .26], '#f9f3e2'));
  a.push(cube([0, -.02, .385], [.44, .35, .024], '#8dafb6'));
  a.push(cube([-.10, .00, .405], [.08, .19, .023], '#f9f3e2'));
  a.push(cube([.10, .00, .405], [.08, .19, .023], '#f9f3e2'));
  return a;
}
/** A closed stepped footprint, not four disconnected flat panes.
 * Subdivide only to form wall thickness; greedy rectangles preserve the coarse
 * .26 / .17 silhouette. Eight-neighbour erosion seals diagonal corner joints.
 */
function vesselFootprint(step:number, subdivisions=4): {outer:Set<string>;wall:Set<string>;unit:number;offset:number} {
  const outer=new Set<string>(),wall=new Set<string>();
  for(let x=-3;x<=3;x++)for(let z=-3;z<=3;z++)if(x*x+z*z<=10){
    for(let i=0;i<subdivisions;i++)for(let j=0;j<subdivisions;j++)outer.add(`${x*subdivisions+i},${z*subdivisions+j}`);
  }
  for(const key of outer){const [x,z]=key.split(',').map(Number);let edge=false;
    for(let dx=-1;dx<=1;dx++)for(let dz=-1;dz<=1;dz++)if(!outer.has(`${x+dx},${z+dz}`))edge=true;
    if(edge)wall.add(key);
  }
  return {outer,wall,unit:step/subdivisions,offset:(subdivisions-1)/2};
}
function extrudeFootprint(mask:Set<string>,unit:number,offset:number,bottom:number,top:number,color:string,extra:Partial<Cube>={}):Cube[]{
  const out:Cube[]=[],pending=new Set(mask);
  const cells=[...mask].map(k=>k.split(',').map(Number)).sort((a,b)=>a[1]-b[1]||a[0]-b[0]);
  for(const [x,z] of cells){if(!pending.has(`${x},${z}`))continue;
    let width=1,height=1;while(pending.has(`${x+width},${z}`))width++;
    next:while(true){for(let i=0;i<width;i++)if(!pending.has(`${x+i},${z+height}`))break next;height++;}
    for(let i=0;i<width;i++)for(let j=0;j<height;j++)pending.delete(`${x+i},${z+j}`);
    out.push(cube([(x+(width-1)/2-offset)*unit,(bottom+top)/2,(z+(height-1)/2-offset)*unit],[width*unit,top-bottom,height*unit],color,extra));
  }
  return out;
}
const DRINK={bottom:.15,baseTop:.29,liquidBottom:.31,liquidTop:2.59,glassTop:2.81,rimTop:2.89};
function makeDrink(): Cube[] {
  const a:Cube[]=[],f=vesselFootprint(.26,4);
  // Matching closed bottom, continuous annular side wall, and uninterrupted rim.
  a.push(...extrudeFootprint(f.outer,f.unit,f.offset,DRINK.bottom,DRINK.baseTop,'#afc1b5',{role:'cup-base',part:'closed-bottom'}));
  a.push(...extrudeFootprint(f.wall,f.unit,f.offset,DRINK.baseTop,DRINK.glassTop,'#bdcec5',{role:'cup-wall',glass:true,part:'sealed-wall'}));
  a.push(...extrudeFootprint(f.wall,f.unit,f.offset,.29,.35,'#b6c8bc',{role:'cup-wall',part:'lower-bead'}));
  a.push(...extrudeFootprint(f.wall,f.unit,f.offset,DRINK.glassTop,DRINK.rimTop,'#d8e2d5',{role:'cup-wall',part:'closed-rim'}));
  for(let x=-3;x<=3;x++)for(let z=-3;z<=3;z++){
    if(x*x+z*z>10)continue;
    const h=(DRINK.liquidTop-DRINK.liquidBottom)/9;
    for(let y=0;y<9;y++)a.push(cube([x*.215,DRINK.liquidBottom+(y+.5)*h,z*.215],[.215,h,.215],choose(['#bccc7f','#cad88d','#c3d183','#d1db98'],x*8+z*4+y*2),{role:'drink-fluid'}));
    // Foam begins at the liquid surface, with a footprint inside the inner wall.
    a.push(cube([x*.215,2.69,z*.215],[.215,.20,.215],choose(C.milk,x*5+z),{role:'foam'}));
    if(Math.abs(x)+Math.abs(z)<4)a.push(cube([x*.215,2.875,z*.215],[.215,.17,.215],choose(C.milk,x*5+z+2),{role:'foam'}));
  }
  for(let y=0;y<9;y++)a.push(cube([.31+y*.034,2.57+y*.185,-.20],[.14,.19,.14],y%2===0?'#b66546':'#f5e8cb',{role:'straw'}));
  [[-.35,3.12,0],[-.55,3.24,0],[-.75,3.36,0],[-.55,3.26,.20],[-.37,3.16,.21]].forEach((p,i)=>a.push(cube(p as V3,[.25,.14,.24],choose(C.green.slice(1,4),i),{role:'garnish'})));
  [[.03,3.09,.37],[-.10,3.10,-.32],[.39,3.10,.13]].forEach(p=>a.push(cube(p as V3,[.13,.07,.14],'#789054',{role:'garnish'})));
  return a;
}

/** A long lens: near-isometric at rest, but orbiting and the finale tilt now read as a
 * turning 3D bench instead of a shearing drawing. `h` remains the visible height at the
 * target depth, so all existing framing math carries over unchanged. */
export const CAMERA_FOV = 18;
/** Where the published page lives. The code targets the page itself when served from a real
 * host (see app.ts); opened from disk it falls back to this address, so scanning always works. */
export const PUBLIC_URL = 'https://furinaaa-cancan.github.io/coldlab/';
export const cameraDistance = (h: number): number => h / (2 * Math.tan(CAMERA_FOV * Math.PI / 360));
export class VoxelWorld {
  protected renderer: any; protected scene: any; protected camera: any;
  protected solid: any; protected glass: any; protected flat: any; protected floor: any;
  protected scratch: any; protected color: any;
  protected width = 1; protected height = 1;
  protected stage = makeStage(); protected fruit = makeFruit(); protected knife = makeKnife();
  protected blender = makeBlender(); protected carton = makeCarton(); protected drink = makeDrink();
  protected matrix: boolean[][] = []; protected qrCells: V3[] = [];
  protected finalSources: Cube[] = []; protected finalTiles: Cube[] = [];
  protected colorCache = new Map<string, any>();
  protected paletteCache = new Map<string, string>();
  public url = PUBLIC_URL;
  public error: string | null = null;
  protected max = 6000;
  protected motionIntensity = 1;
  protected manualMotor: { clock:number; gain:number } | null = null;
  setMotion(enabled: boolean): void { this.motionIntensity = enabled ? 1 : 0; }
  setManualBlendMotor(clock:number|null,gain=1):void { this.manualMotor=clock===null?null:{clock:Math.max(0,clock),gain:clamp(gain)}; }
  constructor(protected host: HTMLElement) {
    this.renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true, powerPreference: 'high-performance', preserveDrawingBuffer: true });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.8));
    // r140 uses outputEncoding; contemporary Three.js uses outputColorSpace.
    if ('outputColorSpace' in this.renderer) this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    else this.renderer.outputEncoding = THREE.sRGBEncoding;
    this.renderer.toneMapping = THREE.NoToneMapping;
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.renderer.setClearColor('#f5f1e8', 0);
    this.renderer.domElement.setAttribute('aria-label', '牛油果制作过程的三维交互场景');
    this.host.appendChild(this.renderer.domElement);
    this.scene = new THREE.Scene();
    this.camera = new THREE.PerspectiveCamera(CAMERA_FOV, 1, .1, 400);
    this.scene.add(new THREE.AmbientLight('#fffaf0', .35));
    const hemi = new THREE.HemisphereLight('#fffef8', '#b1a894', .50); this.scene.add(hemi);
    const light = new THREE.DirectionalLight('#fffaf0', .72);
    light.position.set(-3.8, 12, 6); light.castShadow = true;
    light.shadow.mapSize.set(1024, 1024);
    light.shadow.camera.left = -6; light.shadow.camera.right = 6;
    light.shadow.camera.top = 7; light.shadow.camera.bottom = -6;
    light.shadow.camera.near = .1; light.shadow.camera.far = 30;
    light.shadow.bias = -.0004; light.shadow.normalBias = .025; light.shadow.radius = 3;
    this.scene.add(light);
    const geom = new THREE.BoxGeometry(1, 1, 1);
    const material = new THREE.MeshStandardMaterial({ roughness: 1, metalness: 0, color: '#ffffff' });
    this.solid = new THREE.InstancedMesh(geom, material, this.max);
    this.solid.instanceMatrix.setUsage(THREE.DynamicDrawUsage); this.solid.castShadow = true; this.solid.receiveShadow = true; this.solid.frustumCulled = false;
    this.glass = new THREE.InstancedMesh(geom, new THREE.MeshStandardMaterial({ color: '#e1eee3', roughness: .64, transparent: true, opacity: .32, depthWrite: false }), 256);
    this.glass.frustumCulled = false;
    this.flat = new THREE.InstancedMesh(geom, new THREE.MeshBasicMaterial({ color: '#ffffff' }), this.max);
    this.flat.frustumCulled = false; this.flat.visible = false;
    this.scene.add(this.solid, this.glass, this.flat);
    this.floor = new THREE.Mesh(new THREE.PlaneGeometry(200, 200), new THREE.ShadowMaterial({ opacity: .12 }));
    this.floor.rotation.x = -Math.PI / 2; this.floor.position.y = -.49; this.floor.receiveShadow = true; this.scene.add(this.floor);
    this.scratch = new THREE.Object3D(); this.color = new THREE.Color();
    this.setUrl(this.url); this.resize();
    this.renderer.domElement.addEventListener('webglcontextlost', (e: Event) => { e.preventDefault(); this.error = '图形上下文已暂停，请重新载入页面。'; });
  }
  setUrl(url: string): void {
    const parsed = new URL(url);
    if (!['https:', 'http:'].includes(parsed.protocol)) throw new Error('仅支持 http 或 https 网址。');
    // Preserve the supplied ASCII URL; URL normalization is not silently encoded.
    const data = encodeQR(url);
    this.url = url; this.matrix = data; this.qrCells = [];
    const n = data.length, unit = 6.4 / (n + 8);
    for (let r = 0; r < n; r++) for (let c = 0; c < n; c++) if (data[r][c]) this.qrCells.push([(c - (n - 1) / 2) * unit, .115, (r - (n - 1) / 2) * unit]);
    // Shuffle destination order to avoid forming finder patterns before the reveal.
    this.qrCells.sort((a, b) => noise(a[0] * 53 + a[2] * 23) - noise(b[0] * 53 + b[2] * 23));
    const snapshot = this.sceneAt(35.9, 0);
    this.finalSources = snapshot.filter(c => c.role !== 'base' && c.role !== 'tile' && !c.glass);
    this.finalTiles = snapshot.filter(c => c.role === 'tile');
  }
  resize(): void {
    this.width = Math.max(1, this.host.clientWidth); this.height = Math.max(1, this.host.clientHeight);
    this.renderer.setSize(this.width, this.height);
  }
  getCanvas(): HTMLCanvasElement { return this.renderer.domElement; }
  getMatrix(): boolean[][] { return this.matrix.map(row => [...row]); }
  protected splitTransform(side: number, t: number): Transform {
    // Separate the cut planes first. Rotation starts only after the halves clear.
    const separate=phase(t,8.3,8.7), normalGap=phase(t,8.0,8.27), turn=phase(t,8.7,9.4);
    const lift=1.55*phase(t,4.2,4.9)*(1-phase(t,7.75,8.5));
    const leave=phase(t,12.25,13.0);
    return {p:[(side===0?-1:1)*(1.45*separate+2.6*leave),lift+2.2*leave,(side===0?1:-1)*(.90*normalGap*(1-separate)+(side===0?.48:.38)*separate)],r:[0,(side===0?-2.30:.40)*turn,0],s:1-phase(t,12.7,13.1)};
  }
  /** The stem cap is plucked as the fruit rises (carried with the lift, then lifted clear with a
   * twist), set down on the near-left corner of the insert with its leaves toward the front, and
   * discarded together with the shells. Model origin is the stem base (y 3.66 in fruit space). */
  protected capTransform(t: number): Transform {
    const pluck=phase(t,4.2,4.5), fly=phase(t,4.5,4.92);
    const carried=3.66+1.55*phase(t,4.2,4.9)+.9*pluck;
    const p=vMix([0,carried,0],[-2.35,.05,1.95],fly);
    // Discard: lift first, then out to the left, so the leaves clear the pitcher standing on the rail.
    p[1]+=1.2*Math.sin(Math.PI*fly)+this.motionIntensity*settleUp(t,4.92,.30,.06)+2.6*phase(t,12.25,12.7);
    p[0]-=2.6*phase(t,12.40,13.0);
    return {p,r:[0,-Math.PI/2*phase(t,4.2,4.92),0],s:1-phase(t,12.7,13.1)};
  }
  protected jarTransform(t: number): Transform {
    const lift=phase(t,25.15,26.08), returnLift=phase(t,31.4,32.05);
    const tilt=phase(t,26.15,27.4)*(1-phase(t,30.35,31.2));
    const drain=phase(t,POUR.start,POUR.stop);
    const angle=-JAR.pourSide*(1.10+.80*drain)*tilt;
    const mouthOffset=rotate([JAR.spout[0],JAR.spout[1]-JAR.pivot[1],0],[0,0,-JAR.pourSide*1.10]);
    const finalX=CUP_X-mouthOffset[0];
    const move=phase(t,25.75,26.55)*(1-phase(t,30.95,31.75));
    const pivotWorld: V3=[mix(-JAR.pourSide*.75*move,finalX,tilt),JAR.pivot[1]+2.31*lift*(1-returnLift),0];
    const pivotRot=rotate(JAR.pivot,[0,0,angle]);
    const result:Transform={p:[pivotWorld[0]-pivotRot[0],pivotWorld[1]-pivotRot[1],0],r:[0,0,angle]};
    const spout=point(JAR.spout,result); result.p=[result.p![0]+tilt*(CUP_X-spout[0]),result.p![1]+tilt*(3.50-spout[1]),CUP_Z*tilt];
    return result;
  }
  protected jarSpoutAt(t: number): V3 {
    return point(point(JAR.spout, this.jarTransform(t)), this.applianceTransform(t));
  }
  protected pourOriginAt(t: number): V3 {
    // A droplet has volume: place its centre outside the lip, not half in the rim.
    // .115 is just beyond the maximum support radius of a .15 x .168 voxel.
    const centre: V3 = [JAR.spout[0] + JAR.pourSide * .115, JAR.spout[1], 0];
    return point(point(centre, this.jarTransform(t)), this.applianceTransform(t));
  }
  protected applianceTransform(t: number): Transform {
    const entry=phase(t,13.1,14.15), depart=phase(t,33.0,33.8);
    const vibration=this.manualMotor?motorMotionHold(this.manualMotor.clock,this.motionIntensity,this.manualMotor.gain):motorMotion(t,this.motionIntensity);
    const touch=this.motionIntensity*(settleUp(t,14.15,.36,.065)+settleUp(t,21.05,.24,.012));
    return {p:[vibration.p[0], .7*(1-entry)+.8*phase(t,32.75,33.0)+vibration.p[1]+touch,
      -5.3*(1-entry)-5.3*depart+vibration.p[2]],r:vibration.r,
      s:phase(t,13.1,13.38)*(1-phase(t,33.6,33.85))};
  }
  protected sceneAt(t: number, idle: number): Cube[] {
    const out: Cube[]=[];
    const applianceTr=this.applianceTransform(t);
    add(out,this.stage.base); add(out,this.stage.tiles); add(out,this.stage.decor,{},'decor');
    // Cut fruit: no object is scaled through the table, no idle-time deformation.
    for(let side=0;side<2;side++) {
      if(t<13.1) add(out,this.fruit.shell[side],this.splitTransform(side,t),'shell-'+side);
    }
    // Stem cap: rides on the fruit until the pluck, then has its own life (capTransform).
    if(t<4.2) add(out,this.fruit.stem,this.splitTransform(1,t),'stem');
    else if(t<13.1) add(out,this.fruit.stem.map(c=>({...c,p:[c.p[0],c.p[1]-3.66,c.p[2]] as V3})),this.capTransform(t),'stem');
    if(t<11.6) {
      const tr=this.splitTransform(1,Math.min(t,9.4)), base=tr.p??[0,0,0];
      const exit=phase(t,9.55,10.1), lift=phase(t,10.1,10.75), leave=phase(t,10.85,11.55);
      tr.p=[base[0]+Math.sin(.4)*1.35*exit+2.9*leave,base[1]+2.7*lift,base[2]+Math.cos(.4)*1.35*exit];
      tr.s=1-phase(t,11.2,11.6);add(out,this.fruit.pit,tr,'pit');
    }
    const count=this.fruit.flesh[0].length+this.fruit.flesh[1].length;
    const groups=Math.ceil(count/8);
    for(let side=0;side<2;side++) this.fruit.flesh[side].forEach((f,index)=>{
      if(t>22.4) return;
      const ci=index+side*this.fruit.flesh[0].length, group=Math.floor(ci/8), local=ci%8;
      const start=transformed(f,this.splitTransform(side,Math.min(t,9.4)));
      const normal:V3=side===0?[Math.sin(2.30),0,-Math.cos(2.30)]:[Math.sin(.4),0,Math.cos(.4)];
      const extract=phase(t,10.85,11.55), dice=phase(t,11.6,12.3);
      const extracted:V3=[start.p[0]+normal[0]*1.36*extract,start.p[1],start.p[2]+normal[2]*1.36*extract];
      const localP:V3=[(local%2-.5)*.174,(Math.floor(local/2)%2-.5)*.174,(Math.floor(local/4)-.5)*.174];
      const parked:V3=[(group%4-1.5)*.62,4.25+Math.floor(group/12)*.58,1.1+Math.floor(group%12/4)*.59];
      const target:V3=[(group%2-.5)*.40,1.31+Math.floor(group/4)*.37,(Math.floor(group/2)%2-.5)*.40];
      const at=14.45+group*.33+.025*Math.sin(group*.9), align=phase(t,at,at+.28), fall=easeFall(t,at+.32,at+.69);
      const above:V3=[target[0],3.75,target[2]];
      let center=vMix(parked,above,align);
      center[1]+=.21*Math.sin(Math.PI*align);
      center=vMix(center,target,fall);
      center[1]+=this.motionIntensity*settleUp(t,at+.69,.26,.032);
      const diced:V3=center.map((v,i)=>v+localP[i]) as V3;
      const p=vMix(extracted,diced,dice), size=mix(.302,.170,dice)*(1-phase(t,21.1,22.4));
      const c=cube(p,size,f.color,{r:vMix(start.r??[0,0,0],[0,0,0],dice),role:t<12.3?'flesh-'+side:'chunk-'+group});
      // Settled ingredients belong to the same rigid rig as the glass, not world space.
      out.push(t>=20 ? transformed(c,applianceTr) : c);
    });
    if(t>=4.9 && t<7.8) {
      const enter=phase(t,4.9,5.35), cut=phase(t,5.35,7.10), exit=phase(t,7.1,7.75);
      const a=cut*Math.PI*2, radius=1.55+.75*Math.pow(Math.max(0,Math.cos(a)),2);
      const p:V3=[radius*Math.sin(a)+3.4*(1-enter)+2.5*exit,2.92+radius*Math.cos(a)+.8*exit,0];
      add(out,this.knife,{p,r:[0,0,Math.PI/2-a],s:.55*enter*(1-phase(t,7.55,7.8))},'knife');
    }
    const applianceVisible=t>=13.1 && t<33.85;
    if(applianceVisible) {
      const running=this.manualMotor?clamp(this.manualMotor.gain):motorEnvelope(t);
      add(out,this.blender.base.map(c=>c.part==='power-led'?{...c,color:this.blendColor('#6f7d73','#b9e86a',running)}:c),applianceTr,'blender-base');
      const jarPose=this.jarTransform(t);
      const jarItems:Cube[]=[]; add(jarItems,this.blender.jar,jarPose,'jar');
      add(out,jarItems,applianceTr);
      const lidP=lidOffset(t,this.motionIntensity);
      // Tip only while well clear of the rim; land upright on a positive clearance.
      const lidTilt=this.motionIntensity*(.095*phase(t,20,20.23)*(1-phase(t,20.40,20.75))
        -.07*phase(t,24.8,25.15)*(1-phase(t,32.2,32.52)));
      const lidItems:Cube[]=[];
      add(lidItems,this.blender.lid,pivotTransform([0,3.54,0],lidP,[0,0,lidTilt]),'lid');
      add(out,lidItems,applianceTr);
      // Gravity-aligned volume: select lower world-space voxels after tilting.
      // This is a kinematic voxel liquid, not a fluid-dynamics simulation.
      const milkFill=phase(t,18.30,19.70), homogenize=phase(t,21.1,22.4);
      const input=milkFill*mix(.65,1,homogenize), drained=clamp((t-POUR.start)/(POUR.stop-POUR.start));
      const amount=input*(1-drained);
      if(amount>.001) {
        const cells:Cube[]=[], upright=Math.abs(jarPose.r?.[2]??0)<.00001;
        const spin=this.manualMotor?motorMotionHold(this.manualMotor.clock,this.motionIntensity,this.manualMotor.gain):motorMotion(t,this.motionIntensity), swirl=spin.envelope;
        for(let x=0;x<6;x++) for(let z=0;z<6;z++) for(let y=0;y<10;y++) {
          const px=(x-2.5)*.171, pz=(z-2.5)*.153;
          const c=cube([px,1.205+y*.157,pz],[.17,.154,.152],choose(['#becf7b','#cbd888','#d5de97','#b7c776'],x*12+y*3+z),{role:'blender-fluid'});
          if(upright) {
            // A continuously clipped top row, not rows suddenly appearing/disappearing.
            // The animated height field stays inside the original jar's x/z bounds.
            const radius2=px*px+pz*pz, theta=Math.atan2(pz,px);
            const wave=swirl*(.28*(radius2-.15)+.027*Math.sin(theta-spin.phase*.29));
            const top=1.128+1.57*amount+wave, bottom=c.p[1]-.077;
            const height=clamp(top-bottom,0,.154); if(height<.001)continue;
            c.p[1]=bottom+height/2;c.s[1]=height;
            const ribbon=swirl*(.5+.5*Math.sin(theta-spin.phase*.28+y*.16));
            c.color=this.blendColor(c.color,'#d9e49e',ribbon*.40);
          }
          cells.push(transformed(c,jarPose));
        }
        if(upright) add(out,cells,applianceTr);
        else {
          // For tipping, keep all remaining cells inside the tilted container.
          cells.sort((a,b)=>a.p[1]-b.p[1]);
          const quantity=amount*cells.length;
          cells.slice(0,Math.ceil(quantity)).forEach((c,i)=>{
            const scale=Math.min(1,quantity-i);if(scale<.001)return;
            out.push(transformed({...c,s:c.s.map(v=>v*Math.cbrt(scale)) as V3},applianceTr));
          });
        }
      }
    }
    // Milk carton: park, tip, drain the last drop, then retreat. Lid waits for it.
    const cartonPour:Transform={p:[1.46,4.65,.08],r:[0,-.08,.90],s:.82};
    const milkOrigin=point([-.55,.55,0],cartonPour);
    if(t>=17.05 && t<20.0) {
      const enter=phase(t,17.05,17.6), exit=phase(t,19.72,20.0);
      add(out,this.carton,{p:[1.46+2.5*(1-enter)+2.8*exit,4.65+.45*(1-enter)+.3*exit,.08],r:[0,-.08,.90*enter*(1-exit)],s:.82*phase(t,17.05,17.2)*(1-exit)},'carton');
    }
    if(t>=17.65 && t<19.75) stream(out,t,17.65,19.0,milkOrigin,-1.05,mix(1.20,2.54,phase(t,18.3,19.70)),'#f6f0dc','milk-stream');
    if(t>=24.2) {
      const arrive=phase(t,24.2,25.05), center=phase(t,34.0,34.8);
      const drinkScale=mix(CUP_SCALE,1,center)*phase(t,24.2,24.42);
      const cupLift=this.motionIntensity*(.11*Math.sin(Math.PI*center)+settleUp(t,25.05,.32,.055)+settleUp(t,34.8,.28,.035));
      const tr:Transform={p:[CUP_X+JAR.pourSide*2.3*(1-arrive)-CUP_X*center,mix(CUP_Y,-.10,center)+.42*(1-arrive)+cupLift,mix(CUP_Z,.02,center)],s:drinkScale};
      const spout=this.pourOriginAt(POUR.start);
      const arriveDelay=gravityTime(spout[1],CUP_Y+.33*CUP_SCALE);
      let received=0;
      // Solve arrival time against the rising surface, including the airborne tail.
      for(let i=0;i<16;i++) received=clamp((t-POUR.start-gravityTime(spout[1],CUP_Y+CUP_SCALE*(DRINK.liquidBottom+(DRINK.liquidTop-DRINK.liquidBottom)*received)+.075))/(POUR.stop-POUR.start));
      this.drink.forEach(c=>{
        let f={...c,p:[...c.p] as V3,s:[...c.s] as V3};
        if(c.role==='drink-fluid') {
          if(received<=0)return;
          f.p[1]=DRINK.liquidBottom+(c.p[1]-DRINK.liquidBottom)*received;f.s[1]*=received;
        } else if(c.role==='foam') {
          const foam=phase(t,34.85,35.15);if(foam<=0)return;
          f.p[1]+=(1-foam)*.6;f.s=f.s.map(v=>v*foam) as V3;
        } else if(c.role==='straw' || c.role==='garnish') {
          const start=c.role==='straw'?35.05:35.20, settle=phase(t,start,start+.34);
          if(t<start)return;f.p[1]+=1.8*(1-settle)+this.motionIntensity*settleUp(t,start+.34,.30,.075);
          f.s=f.s.map(v=>v*phase(t,start,start+.08)) as V3;
        }
        if(c.role==='straw') {
          const tilt=this.motionIntensity*(.11*(1-phase(t,35.05,35.39)) + ring(t,35.39,.36,.035));
          f=transformed(f,pivotTransform([.45,3.30,-.20],[0,0,0],[0,0,tilt]));
        }
        out.push(transformed(f,tr));
      });
      if(t>=POUR.start && t<30.5) stream(out,t,POUR.start,POUR.stop,born=>this.pourOriginAt(born),0,CUP_Y+CUP_SCALE*(DRINK.liquidBottom+(DRINK.liquidTop-DRINK.liquidBottom)*received),'#c8d58b','shake-stream',.15);
    }
    return out;
  }
  /** Deterministic geometry for regression tests; independent of WebGL state. */
  debugFrame(t: number): object {
    const cubes=t<36?this.sceneAt(t,0):this.morphAt(t-12);
    const motor=this.manualMotor?motorMotionHold(this.manualMotor.clock,this.motionIntensity,this.manualMotor.gain).envelope:motorEnvelope(t)*this.motionIntensity;
    return {t,jar:this.jarTransform(t),machine:this.applianceTransform(t),lid:lidOffset(t,this.motionIntensity),motor,
      pour:{side:JAR.pourSide,cupX:CUP_X,cupZ:CUP_Z,spout:this.jarSpoutAt(t),outlet:this.pourOriginAt(t),localSpout:[...JAR.spout],localHandle:[...JAR.handleGrip],
        handle:point(point(JAR.handleGrip,this.jarTransform(t)),this.applianceTransform(t))},
      cubes:cubes.filter(c=>c.s.every(v=>v>.002)).map(c=>({...c,bounds:aabb(c)})) };
  }
  protected morphAt(t: number): Cube[] {
    const out: Cube[] = [];
    add(out, this.stage.base);
    const flatten = phase(t, 24.7, 27.6), flight = phase(t, 24.05, 27.9);
    this.finalTiles.forEach((c, i) => {
      const p = phase(t, 24.65 + noise(i) * .20, 27.2 + noise(i) * .15);
      const y = -.04 + Math.sin(p * Math.PI) * (.17 + .12 * noise(i));
      out.push(cube([c.p[0], y, c.p[2]], c.s, this.blendColor(c.color, '#f7f1df', p), { role: 'tile' }));
    });
    const n = Math.max(this.finalSources.length, this.qrCells.length), unit = 6.4 / (this.matrix.length + 8);
    for (let i = 0; i < n; i++) {
      const source = this.finalSources[i % this.finalSources.length], destination = this.qrCells[i % this.qrCells.length];
      const extra = i >= this.qrCells.length;
      const startScale = i < this.finalSources.length ? source.s : source.s.map(s => s * .02) as V3;
      const release=24.02+clamp(4.2-source.p[1],0,4.2)*.065+noise(i)*.08;
      const p = phase(t, release, 27.75 + noise(i) * .22);
      const lift = Math.sin(p * Math.PI) * (1.2 + noise(i + 11) * 1.4);
      const radial = Math.sin(p * Math.PI) * .34;
      const pos = vMix(source.p, destination, p);
      pos[0] += (noise(i + 5) - .5) * radial * 2;
      pos[1] += lift;
      pos[2] += (noise(i + 32) - .5) * radial * 2;
      const endScale: V3 = extra ? [.001, .001, .001] : [unit * 1.001, .055, unit * 1.001];
      const s = vMix(startScale, endScale, p);
      const r: V3 = [Math.sin(p * Math.PI) * .40 * noise(i), Math.sin(p * Math.PI) * .85 * noise(i + 9), Math.sin(p * Math.PI) * .28];
      out.push(cube(pos, s, this.blendColor(source.color, '#294532', phase(t, 26.0 + noise(i) * .4, 27.95)), { r }));
    }
    return out;
  }
  protected blendColor(a: string, b: string, p: number): string {
    const q = Math.round(clamp(p) * 64), key = `${a}/${b}/${q}`;
    let value = this.paletteCache.get(key);
    if (!value) {
      const av = parseInt(a.slice(1), 16), bv = parseInt(b.slice(1), 16);
      const r = Math.round(mix((av >>> 16) & 255, (bv >>> 16) & 255, q / 64));
      const g = Math.round(mix((av >>> 8) & 255, (bv >>> 8) & 255, q / 64));
      const bb = Math.round(mix(av & 255, bv & 255, q / 64));
      value = '#' + ((r << 16) | (g << 8) | bb).toString(16).padStart(6, '0'); this.paletteCache.set(key, value);
    }
    return value;
  }
  protected write(mesh: any, list: Cube[]): void {
    mesh.count = list.length;
    if (list.length > mesh.instanceMatrix.count) throw new Error('体素实例数量超过预算。');
    list.forEach((c, i) => {
      this.scratch.position.set(...c.p); this.scratch.scale.set(...c.s);
      if(c.q) this.scratch.quaternion.set(...c.q); else this.scratch.rotation.set(...(c.r ?? [0, 0, 0])); this.scratch.updateMatrix(); mesh.setMatrixAt(i, this.scratch.matrix);
      let color = this.colorCache.get(c.color);
      if (!color) {
        color = new THREE.Color(c.color);
        // In older releases, Color(hex) does not decode sRGB automatically.
        if (Number(THREE.REVISION) < 152) color.convertSRGBToLinear();
        this.colorCache.set(c.color, color);
      }
      mesh.setColorAt(i, color);
    });
    mesh.instanceMatrix.needsUpdate = true;
    if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
  }
  protected writeGlass(list:Cube[]):void {
    // InstancedMesh does not sort its individual instances for transparency.
    // Reorder the small pane set back-to-front for the current camera, including
    // tilted vessels. Opaque contents retain depth testing; walls never hide holes.
    this.camera.updateMatrixWorld();
    const m=this.camera.matrixWorldInverse.elements;
    const depth=(c:Cube)=>m[2]*c.p[0]+m[6]*c.p[1]+m[10]*c.p[2]+m[14];
    this.write(this.glass,[...list].sort((a,b)=>depth(a)-depth(b)));
  }
  render(t: number, idle: number, orbit = 0): void {
    const reveal = phase(t, 36.6, 40.05), done = t >= 40.08;
    const cubes = t < 36 ? this.sceneAt(t, idle) : this.morphAt(t-12);
    const solid = cubes.filter(c => !c.glass && c.s[0] > .002 && c.s[1] > .002), glass = cubes.filter(c => c.glass);
    this.solid.visible = !done; this.flat.visible = done; this.glass.visible = !done;
    this.floor.visible = !done;
    this.write(done ? this.flat : this.solid, solid);
    const aspect = this.width / this.height;
    const cutting=phase(t,4.15,4.9)*(1-phase(t,7.8,8.6));
    const viewHeight = Math.max(mix(9.2+1.8*cutting, 8.2, reveal), mix(10.35, 8.2, reveal) / aspect);
    this.camera.fov = CAMERA_FOV; this.camera.aspect = aspect; this.camera.updateProjectionMatrix();
    const home = Math.PI / 4 + orbit, az = mix(Math.atan2(Math.sin(home), Math.cos(home)), 0, reveal), el = mix(.65, Math.PI / 2 - .000001, reveal);
    const targetY = mix(1.30+.55*cutting, 0, reveal), radius = cameraDistance(viewHeight);
    this.camera.position.set(Math.sin(az) * Math.cos(el) * radius, targetY + Math.sin(el) * radius, Math.cos(az) * Math.cos(el) * radius);
    this.camera.lookAt(0, targetY, 0);
    this.writeGlass(glass);
    this.renderer.render(this.scene, this.camera);
  }
  dispose(): void {
    this.solid.geometry.dispose(); this.solid.material.dispose(); this.glass.material.dispose(); this.flat.material.dispose();
    this.floor.geometry.dispose(); this.floor.material.dispose(); this.renderer.dispose(); this.renderer.domElement.remove();
  }
}

/** Test-only factory: the same geometry and timeline without allocating a GPU. */
export function createGeometryTestWorld(): VoxelWorld {
  const w = Object.create(VoxelWorld.prototype) as any;
  Object.assign(w,{motionIntensity:1,stage:makeStage(),fruit:makeFruit(),knife:makeKnife(),blender:makeBlender(),carton:makeCarton(),drink:makeDrink(),matrix:[],qrCells:[],finalSources:[],finalTiles:[],colorCache:new Map(),paletteCache:new Map()});
  w.setUrl(PUBLIC_URL); return w as VoxelWorld;
}

export { cube, transformed, add, point, rotate, phase, clamp, mix, choose, noise, vMix, makeStage, makeFruit, makeKnife, makeBlender, makeCarton, makeDrink, aabb, stream, JAR, CUP_X, CUP_Z, C, DRINK, vesselFootprint, extrudeFootprint };
export type { Cube, Transform };
