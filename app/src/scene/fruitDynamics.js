// The Bullet build shipped with Three. Both resources are served from the game itself.
import loaderUrl from 'three/examples/jsm/libs/ammo.wasm.js?url';
import wasmUrl from 'three/examples/jsm/libs/ammo.wasm.wasm?url';
import { mapVertices, volume } from '../game/fruitCuts.ts';

let engine;
async function loadEngine() {
  if (!window.Ammo) {
    await new Promise((resolve, reject) => {
      const script = document.createElement('script');
      script.src = loaderUrl;
      script.onload = resolve;
      script.onerror = () => reject(new Error('Could not load board physics'));
      document.head.append(script);
    });
  }
  return window.Ammo({ locateFile: () => wasmUrl });
}

export async function createFruitDynamics() {
  engine ??= loadEngine().catch(error => { engine = undefined; throw error; });
  const A = await engine;
  const config = new A.btDefaultCollisionConfiguration();
  const dispatcher = new A.btCollisionDispatcher(config);
  const broadphase = new A.btDbvtBroadphase();
  const solver = new A.btSequentialImpulseConstraintSolver();
  const world = new A.btDiscreteDynamicsWorld(dispatcher, broadphase, solver, config);
  const v = new A.btVector3(0, 0, -72), lever = new A.btVector3(0,0,0);
  world.setGravity(v);
  const pose = new A.btTransform();
  const entries = new Map();
  function rigid(shape, mass, x, y, z) {
    pose.setIdentity();
    v.setValue(x, y, z);
    pose.setOrigin(v);
    const motion = new A.btDefaultMotionState(pose);
    v.setValue(0, 0, 0);
    if (mass) shape.calculateLocalInertia(mass, v);
    const info = new A.btRigidBodyConstructionInfo(mass, motion, shape, v);
    const body = new A.btRigidBody(info);
    A.destroy(info);
    body.setFriction(.62);
    body.setRestitution(.17);
    body.setRollingFriction(.065);
    body.setDamping(.16,.26);
    world.addRigidBody(body);
    return {body, motion, shape, mass};
  }
  function box(x,y,z,hx,hy,hz) {
    v.setValue(hx,hy,hz);
    rigid(new A.btBoxShape(v),0,x,y,z);
  }
  // The butcher block stands above the surrounding countertop.
  box(0,0,-.24,4.06,3.58,.24);
  box(0,0,-1.18,5.6,5.2,.24);
  // Keep stray garnish within the reachable work surface.
  box(-5.55,0,0,.08,5.25,2); box(5.55,0,0,.08,5.25,2);
  box(0,-5.18,0,5.6,.08,2); box(0,5.18,0,5.6,.08,2);

  function remove(piece) {
    const entry = entries.get(piece);
    if (!entry) return;
    world.removeRigidBody(entry.body);
    for (const handle of [entry.body,entry.motion,entry.shape]) A.destroy(handle);
    entries.delete(piece);
  }
  function add(piece) {
    const shape = new A.btConvexHullShape();
    const vertices = new Map();
    let bottom = Infinity;
    for (const cell of piece.cells) for (const face of cell) for (const point of face.vertices) {
      vertices.set(point.join(','),point);
      bottom = Math.min(bottom,point[2]);
    }
    const points = [...vertices.values()];
    points.forEach(([x,y,z],i) => {
      v.setValue(x,y,z);
      shape.addPoint(v,i===points.length-1);
    });
    shape.setMargin(.008);
    const e = rigid(shape,Math.max(.018,volume(piece.cells)),piece.x,piece.y,piece.originZ ?? -bottom+.009);
    e.body.setSleepingThresholds(.085,.09);
    e.body.setActivationState(2);
    entries.set(piece,e);
  }
  function sync(pieces, excluded) {
    const active = new Set(pieces.filter(p=>!excluded.has(p)));
    for (const p of entries.keys()) if (!active.has(p)) remove(p);
    for (const p of active) if (!entries.has(p)) add(p);
  }
  function transform(p) {
    const e=entries.get(p);
    if (!e) return;
    const tr=e.body.getWorldTransform(), pos=tr.getOrigin(), q=tr.getRotation();
    return {x:pos.x(),y:pos.y(),z:pos.z(),qx:q.x(),qy:q.y(),qz:q.z(),qw:q.w()};
  }
  function baked(p) {
    const t=transform(p);
    if (!t) return p;
    const placed={...p,x:t.x,y:t.y,originZ:t.z};
    const {qx,qy,qz,qw}=t;
    if (Math.abs(qx)+Math.abs(qy)+Math.abs(qz)<1e-6) return placed;
    const e=entries.get(p);
    const key=[qx,qy,qz,qw].join(',');
    if(e.rotationKey===key) return {...placed,cells:e.rotatedCells};
    placed.cells=mapVertices(p.cells,([x,y,z])=>{
      const ax=2*(qy*z-qz*y), ay=2*(qz*x-qx*z), az=2*(qx*y-qy*x);
      return [x+qw*ax+qy*az-qz*ay,y+qw*ay+qz*ax-qx*az,z+qw*az+qx*ay-qy*ax];
    });
    e.rotationKey=key;e.rotatedCells=placed.cells;
    return placed;
  }
  function separate(piece, edge, speed) {
    const e=entries.get(piece);
    if (!e) return;
    const dx=edge.b[0]-edge.a[0],dy=edge.b[1]-edge.a[1],len=Math.hypot(dx,dy);
    const nx=-dy/len, ny=dx/len;
    const signed=(piece.x-edge.a[0])*nx+(piece.y-edge.a[1])*ny-(edge.slope??0)*((piece.originZ??0)-edge.height);
    const side=Math.sign(signed)||1;
    const impulse=(1.35+Math.min(9,speed)*.37)*Math.min(e.mass,Math.sqrt(e.mass));
    v.setValue(nx*side*impulse,ny*side*impulse,.28*impulse);
    // Apply the wedge load at the face below the centre. Eccentric slices tip over.
    lever.setValue(-nx*signed,-ny*signed,-.32);
    e.body.activate();
    e.body.applyImpulse(v,lever);
  }
  function nudge(piece,nx,ny,displacement,height) {
    const e=entries.get(piece);
    if(!e) return;
    const impulse=Math.max(-.65,Math.min(.65,displacement*7))*e.mass;
    v.setValue(nx*impulse,ny*impulse,0);
    lever.setValue(0,0,height-e.body.getWorldTransform().getOrigin().z());
    e.body.activate();e.body.applyImpulse(v,lever);
  }
  function step(dt) { world.stepSimulation(Math.min(dt,.08),10,1/120); }
  return {sync,transform,baked,separate,nudge,step};
}
