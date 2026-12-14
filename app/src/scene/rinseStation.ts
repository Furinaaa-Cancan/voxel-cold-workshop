import * as THREE from 'three';
import { loadNormalizedFruitModel } from '../catalog/atlas.js';
import type { FruitEntry } from '../types.js';

// The existing sink uses a .042 m lattice. These are the *faces* of its last
// faucet voxel and basin, in station space.
const TAP_Y = 1.248, TAP_Z = -.042, POOL_Y = .873, SLOPE = .21;
const cube = new THREE.BoxGeometry();
const water = (color: string, opacity: number) =>
  new THREE.MeshBasicMaterial({ color, opacity, transparent: true, depthWrite: false });
const foam = water('#f5ffff', .95), drop = water('#6ddbff', .82), dew = water('#c4f3ff', .65);

function block(parent: THREE.Object3D, material: THREE.Material, x=0, y=0, z=0) {
  const mesh = new THREE.Mesh(cube, material);
  mesh.position.set(x,y,z);
  parent.add(mesh);
  return mesh;
}

// Fit every rotation between the basin walls, which are .504 apart.
function fitFruit(model: THREE.Group) {
  // The center of the bounding box can be empty on fruit with a cutaway slice.
  // As in fruitForBoard, the atlas stores each voxel as six quads.
  model.updateMatrixWorld(true);
  const mean = new THREE.Vector3(), point = new THREE.Vector3();
  const cells: THREE.Vector3[] = [];
  model.traverse(obj => {
    if (!(obj instanceof THREE.Mesh)) return;
    const pos = obj.geometry.getAttribute('position');
    for (let i=0; i<pos.count; i+=24) {
      const cell = new THREE.Vector3();
      for (let j=0; j<24; j++) cell.addScaledVector(point.fromBufferAttribute(pos,i+j),1/24);
      cell.applyMatrix4(obj.matrixWorld);
      cells.push(cell);
      mean.addScaledVector(cell,1);
    }
  });
  mean.multiplyScalar(1/cells.length);
  // Find a solid pivot even when the fruit's mass is split across two pieces.
  const distance = (v: THREE.Vector3) => (v.x-mean.x)**2 + (v.y-mean.y)**2 + (v.z-mean.z)**2;
  const center = cells.reduce((a,b) => distance(a)<distance(b) ? a : b);
  let radiusSq = 0;
  model.traverse(obj => {
    if (!(obj instanceof THREE.Mesh)) return;
    const pos = obj.geometry.getAttribute('position');
    for (let i=0; i<pos.count; i++) {
      point.fromBufferAttribute(pos,i).applyMatrix4(obj.matrixWorld).addScaledVector(center,-1);
      radiusSq = Math.max(radiusSq,point.lengthSq());
    }
  });
  const scale = Math.min(.46,.245/Math.sqrt(radiusSq));
  model.scale.setScalar(scale);
  model.position.set(-center.x*scale,-center.y*scale,-center.z*scale);
  model.updateMatrixWorld(true);
}

// Broken, low-poly reflections of the jet as waves spread across the basin.
function ripple() {
  const geometry = new THREE.BufferGeometry();
  const positions: number[] = [], indices: number[] = [];
  for (let i=0; i<=16; i++) {
    const angle = i*Math.PI/8;
    for (const radius of [.977,1]) {
      positions.push(Math.cos(angle)*radius,0,Math.sin(angle)*radius);
    }
    if (i<16 && i%4!==0) {
      const j = i*2;
      indices.push(j,j+2,j+1, j+1,j+2,j+3);
    }
  }
  geometry.setAttribute('position',new THREE.Float32BufferAttribute(positions,3));
  geometry.setIndex(indices);
  const material = water('#d7fdff',.6);
  const mesh = new THREE.Mesh(geometry,material);
  mesh.position.set(0,POOL_Y+.002,.021);
  return { mesh, material };
}

// Use the actual rotating GLB for the point of impact, including leaves,
// gaps between grapes and the inside curve of a banana.
const probe = new THREE.Raycaster();
function contact(model: THREE.Group, from: THREE.Vector3, to: THREE.Vector3) {
  const { origin, direction } = probe.ray as THREE.Ray & { direction: THREE.Vector3 };
  origin.set(from.x,from.y,from.z);
  direction.set(to.x-from.x, to.y-from.y, to.z-from.z).normalize();
  return probe.intersectObjects([model],true)[0]?.point;
}

export class RinseStation extends THREE.Group {
  readonly light = new THREE.SpotLight('#fff6e6',2.2,2.4,.64,.60,1.35);
  private readonly grip = new THREE.Group();
  private readonly flow = new THREE.Group();
  private readonly nozzle = new THREE.Vector3();
  private readonly end = new THREE.Vector3();
  private readonly surfaces: THREE.MeshStandardMaterial[] = [];
  private readonly beads = Array.from({length: 24}, (_,i) => {
    const bead = block(this.grip, i%4 ? dew : foam);
    if (i%4===0) {
      block(bead,foam).scale.set(3.1,.44,.5);
      block(bead,foam).scale.set(.44,3.1,.5);
    }
    return bead;
  });
  private readonly ripples = [ripple(),ripple()];
  private readonly spray = Array.from({length: 21}, (_,i) => ({
    mesh: block(this.flow, i%3 ? drop : foam), start: 0, elapsed: 0, turn: 0,
  }));
  private readonly dashes = Array.from({length: 8}, () => block(this.flow, foam));
  private readonly jet = new THREE.Mesh(new THREE.CylinderGeometry(.017, .012, 1, 7), water('#38bfed',.82));
  private model?: THREE.Group;
  private generation = 0;
  private time = 0;
  private lift = 0;
  private dragX = 0;
  private dragY = 0;
  private yaw = 0;
  private tilt = 0;
  private startYaw = 0;
  private startTilt = 0;

  constructor() {
    super();
    this.name = 'rinse-station';
    this.add(this.grip, this.flow, ...this.ripples.map(r => r.mesh));
    this.flow.visible = this.grip.visible = false;
    this.flow.add(this.jet);
    this.jet.rotation.x = -Math.atan(SLOPE);

    // A small aerator under the existing tap, with a recessed opening.
    const collar = new THREE.MeshStandardMaterial({color:'#aac4c2', roughness:.33, metalness:.2});
    const lip = new THREE.MeshStandardMaterial({color:'#354e51', roughness:.42});
    block(this,collar,0,1.257,TAP_Z).scale.set(.050,.018,.050);
    block(this,lip,0,TAP_Y,TAP_Z).scale.set(.038,.004,.038);
    block(this,water('#2aafc2',.4),0,POOL_Y-.004,.021).scale.set(.63,.008,.504);

    const light=this.light;
    light.position.set(-.44,1.89,.54);
    light.target.position.set(0,.94,.035);
    light.castShadow = true;
    light.shadow.mapSize.set(512,512);
    light.shadow.camera.near = .2;
    light.shadow.normalBias = .001;
    light.shadow.bias = -.00015;
    light.shadow.intensity = .6;
  }

  async prepare(fruit: FruitEntry): Promise<void> {
    const request = ++this.generation;
    this.flow.visible = this.grip.visible = false;
    const model = await loadNormalizedFruitModel(fruit.id);
    if (request !== this.generation) return;
    if (!model) throw new Error('Fruit model unavailable');
    if (this.model) this.grip.remove(this.model);
    // The atlas shares geometry and gives each caller fresh materials.
    for (const material of this.surfaces) material.dispose();
    this.surfaces.length = 0;
    model.traverse(obj => {
      if (!(obj instanceof THREE.Mesh)) return;
      const materials = Array.isArray(obj.material) ? obj.material : [obj.material];
      for (const material of materials) {
        if (!(material instanceof THREE.MeshStandardMaterial)) continue;
        material.emissive.copy(material.color);
        this.surfaces.push(material);
      }
    });

    fitFruit(model);
    // Sample attached drops once in fruit-local space, before parenting it.
    const from = new THREE.Vector3(), center = new THREE.Vector3();
    this.beads.forEach((bead,i) => {
      const y = 2*(i+.5)/this.beads.length - 1;
      const r = Math.sqrt(1-y*y), a = i*2.4;
      from.set(Math.cos(a)*r,y,Math.sin(a)*r);
      const hit = contact(model,from,center);
      if (hit) bead.position.set(hit.x,hit.y,hit.z);
      else bead.position.set(0,0,0);
    });
    this.model = model;
    this.grip.add(model);
    this.grip.visible = true;
    this.lift = this.time = this.tilt = this.dragX = this.dragY = 0;
    this.yaw = .72;
    this.pose(0,false,0,0,0);
  }

  pose(progress: number, pressed: boolean, x: number, y: number, dt: number): void {
    if (!this.model || !this.grip.visible) return;
    const active = pressed && progress < 1;
    const follow = progress >= 1 ? 0 : 1 - Math.exp(-20*dt);
    if (active && !this.flow.visible) {
      this.startYaw = this.yaw;
      this.startTilt = this.tilt;
      this.spray.forEach((p,i) => { p.elapsed = -.012*i; p.start = 0; });
    }
    this.flow.visible = active;
    if (active) {
      this.time += dt;
      this.startYaw += dt*.65;
      this.yaw += (this.startYaw + x*3.1 - this.yaw)*follow;
      this.tilt += (Math.max(-1.4,Math.min(1.4,this.startTilt-y*1.65))-this.tilt)*follow;
    }
    this.lift += (Number(active)-this.lift)*follow;
    this.dragX += ((active ? x : 0)-this.dragX)*follow;
    this.dragY += ((active ? y : 0)-this.dragY)*follow;
    const bob = this.lift*Math.sin(10*this.time);
    this.grip.rotation.set(.1+this.tilt+.07*bob,this.yaw,-.09+.06*bob);
    const height = .938+.021*this.lift+.007*bob+.015*this.dragY;
    this.grip.position.set(.010*this.dragX,height,TAP_Z+(TAP_Y-height)*SLOPE);

    const wet = Math.min(1,progress+.2*this.lift);
    for (const surface of this.surfaces) {
      surface.roughness = .84-.57*wet;
      surface.emissiveIntensity = .08+.17*wet;
    }
    this.beads.forEach((bead,i) => {
      const glint = i%4===0 ? 1+.48*Math.sin(this.time*7+i) : 1;
      const size = (.007+.002*(i%4))*wet*glint;
      bead.visible = size>0 && bead.position.lengthSq()>0;
      bead.scale.set(size,size*1.22,size);
    });
    this.ripples.forEach(({mesh,material},i) => {
      const phase = (this.time*1.26 + .5*i)%1;
      const radius = .115+.13*phase;
      mesh.scale.set(1.22*radius,1,radius);
      material.opacity = (.18+.52*this.lift)*Math.sin(phase*Math.PI);
    });
    if (active) this.pour(this.model,dt);
  }

  private pour(model: THREE.Group, dt: number): void {
    this.updateMatrixWorld(true);
    // Sample the part of the stream passing through the gripped voxel.
    // Lateral travel (.010) stays inside even the narrow end of the jet (.012).
    const x = this.grip.position.x;
    this.nozzle.set(x,TAP_Y,TAP_Z).applyMatrix4(this.matrixWorld);
    this.end.set(x,POOL_Y,TAP_Z+(TAP_Y-POOL_Y)*SLOPE).applyMatrix4(this.matrixWorld);
    const hit = contact(model,this.nozzle,this.end);
    const top = hit ? Math.max(POOL_Y,this.worldToLocal(hit).y) : POOL_Y;
    const length = TAP_Y - top;
    this.jet.position.set(0,TAP_Y-length*.5,TAP_Z+length*SLOPE*.5);
    this.jet.scale.y = length*Math.hypot(1,SLOPE);
    this.dashes.forEach((mesh,i) => {
      const a = i*2.4+this.time*3;
      const d = (this.time*(1.1+i*.038)+i*.073)%.38;
      mesh.visible = d>.012 && d<length-.009;
      mesh.position.set(.014*Math.cos(a),TAP_Y-d,TAP_Z+SLOPE*d+.014*Math.sin(a));
      mesh.scale.set(.004,.012+.006*(i%3),.004);
      mesh.rotation.x = this.jet.rotation.x;
    });

    // Each droplet leaves the moving impact point with its own trajectory.
    this.spray.forEach((p,i) => {
      const {mesh} = p;
      p.elapsed += dt;
      mesh.visible = p.elapsed>=0;
      if (!mesh.visible) return;
      if (!p.start || p.elapsed>.29+.026*(i%5)) {
        p.elapsed = 0;
        p.start = top;
        p.turn = i*2.4+this.time*2;
      }
      const t = p.elapsed, a = p.turn, r = .012+t*(.48+.085*(i%4));
      const h = p.start+t*(.52+.108*(i%6))-4.4*t*t;
      mesh.visible = h>POOL_Y && r<.26;
      const size = .007+.003*(i%3);
      mesh.position.set(r*Math.cos(a),h,TAP_Z+(TAP_Y-p.start)*SLOPE+r*Math.sin(a));
      mesh.rotation.set(a,t*8,a*2);
      mesh.scale.set(size,size*(1+3*t),size);
    });
  }
}
