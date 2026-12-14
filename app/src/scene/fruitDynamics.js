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

export async function createFruitDynamics(tray, bladeHull) {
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
  const FRUIT=1, SURFACE=2, STEEL=4;
  function rigid(shape, mass, x, y, z, group=mass?FRUIT:SURFACE,mask=mass?FRUIT|SURFACE|STEEL:FRUIT) {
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
    if(group!==STEEL) world.addRigidBody(body,group,mask);
    return {body, motion, shape, mass};
  }
  function box(x,y,z,hx,hy,hz,mask=FRUIT) {
    v.setValue(hx,hy,hz);
    rigid(new A.btBoxShape(v),0,x,y,z,SURFACE,mask);
  }
  // The butcher block stands above the surrounding countertop.
  box(0,0,-.24,4.06,3.58,.24,FRUIT|STEEL);
  box(0,0,-1.18,5.6,5.2,.24);
  // Keep stray garnish within the reachable work surface.
  box(-5.55,0,0,.08,5.25,2); box(5.55,0,0,.08,5.25,2);
  box(0,-5.18,0,5.6,.08,2); box(0,5.18,0,5.6,.08,2);

  const ceramicMesh=new A.btTriangleMesh(true,true);
  const corners=Array.from({length:3},()=>new A.btVector3(0,0,0));
  const points=tray.triangles;
  for(let i=0;i<points.length;i+=9) {
    corners.forEach((corner,j)=>corner.setValue(points[i+j*3],points[i+j*3+1],points[i+j*3+2]));
    ceramicMesh.addTriangle(...corners,false);
  }
  corners.forEach(corner=>A.destroy(corner));
  const ceramicShape=new A.btBvhTriangleMeshShape(ceramicMesh,true,true);
  ceramicShape.setMargin(.008);
  const ceramic=rigid(ceramicShape,0,tray.x,tray.y,0,SURFACE,FRUIT|STEEL);
  ceramic.body.setFriction(.86);
  ceramic.body.setRestitution(.065);
  // The held steel follows the visible mesh in the board's Z-up coordinates.
  const bladeShape=new A.btConvexHullShape();
  let bladeRadius=0;
  for(let i=0;i<bladeHull.length;i+=3) {
    v.setValue(bladeHull[i],bladeHull[i+1],bladeHull[i+2]);
    bladeRadius=Math.max(bladeRadius,v.length());
    bladeShape.addPoint(v,i+3===bladeHull.length);
  }
  bladeShape.setMargin(.006);
  // A finite mass lets a supported piece resist the descending hand. An
  // infinitely heavy kinematic body can squeeze a small cube through the wood.
  const steel=rigid(bladeShape,.018,0,0,0,STEEL);
  const resting=rigid(bladeShape,0,0,0,0,STEEL);
  let parked=false;
  steel.body.setActivationState(4);
  steel.body.setFriction(.34);
  steel.body.setRestitution(0);
  steel.body.setDamping(0,0);
  v.setValue(0,0,0);steel.body.setAngularFactor(v);
  const orient = new A.btQuaternion(0,0,0,1);
  const trace=new A.ClosestConvexResultCallback(v,lever);
  trace.set_m_collisionFilterGroup(STEEL);
  trace.set_m_collisionFilterMask(FRUIT);
  const owners = new Map();
  const cutting=new Set();
  let plated=new Set();
  function setPlated(pieces) { plated=pieces; }
  let lastBlade=null, goalBlade=null;
  function steelPosition() {
    if(!lastBlade) return null;
    const p=steel.body.getWorldTransform().getOrigin();
    return {x:p.x(),y:p.y(),z:p.z()};
  }
  function restSteel(blade) {
    if(parked) world.removeRigidBody(resting.body);
    parked=!!blade;
    if(blade) {
      resting.body.setCenterOfMassTransform(steelPose(blade));
      world.addRigidBody(resting.body,STEEL,FRUIT);
    }
  }
  function moveSteel(blade, pieces=[]) {
    goalBlade=blade;
    cutting.clear();
    if(blade) for(const p of pieces) cutting.add(p);
    if(!blade && lastBlade) {
      world.removeRigidBody(steel.body);
      touched.swept.clear();
      lastBlade=null;
    } else if(blade && !lastBlade) {
      steel.body.setCenterOfMassTransform(steelPose(blade));
      world.addRigidBody(steel.body,STEEL,FRUIT|SURFACE);
      v.setValue(0,0,0);steel.body.setGravity(v);
      steel.body.setLinearVelocity(v);
      lastBlade=blade;
    }
  }
  function updateBodyProperties() {
    for(const [piece,e] of entries) {
      if(e.carried) continue;
      const served=plated.has(piece);
      if(e.plated!==served) {
        e.plated=served;
        e.body.setFriction(e.plated?1.2:.62);
        e.body.setRollingFriction(e.plated?.32:.065);
        e.body.setRestitution(e.plated?0:.17);
        if(e.plated) e.body.setDamping(.96,.97);
        else if(piece.cuts) e.body.setDamping(.48,.58);
        else e.body.setDamping(.16,.26);
      }
      const masked=cutting.has(piece);
      if(e.masked===masked) continue;
      // Reinsert only on a mask change to invalidate cached blade pairs while
      // preserving weight, support and collisions with other fruit.
      world.removeRigidBody(e.body);
      world.addRigidBody(e.body,FRUIT,masked ? FRUIT|SURFACE : FRUIT|SURFACE|STEEL);
      e.masked=masked;
    }
  }
  function retainPlated() {
    for(const p of plated) {
      const body=entries.get(p)?.body;
      if(!body?.isActive()) continue;
      const pos=body.getWorldTransform().getOrigin();
      const dx=pos.x()-tray.x,dy=pos.y()-tray.y,r=Math.hypot(dx,dy);
      if(r<=1.1) continue;
      const vel=body.getLinearVelocity(),outward=(vel.x()*dx+vel.y()*dy)/r;
      if(outward<=0) continue;
      // The rim redirects outward motion while leaving the drop and tangent free.
      const correction=(outward+Math.min(.65,2*(r-1.1)))/r;
      v.setValue(vel.x()-dx*correction,vel.y()-dy*correction,vel.z());
      body.setLinearVelocity(v);
    }
  }
  function steelPose(blade) {
    pose.setIdentity();
    v.setValue(blade.x,blade.y,blade.z);pose.setOrigin(v);
    // Three's local yaw/pitch/roll become Z, X and negative Y on the board.
    const y=blade.yaw/2,p=blade.pitch/2,b=-blade.roll/2;
    const x=Math.sin(p)*Math.cos(b),l=Math.cos(p)*Math.sin(b);
    const z=Math.sin(p)*Math.sin(b),w=Math.cos(p)*Math.cos(b);
    orient.setValue(Math.cos(y)*x-Math.sin(y)*l,Math.sin(y)*x+Math.cos(y)*l,
      Math.cos(y)*z+Math.sin(y)*w,Math.cos(y)*w-Math.sin(y)*z);
    pose.setRotation(orient);
    return pose;
  }
  const touched={swept:new Set(),onDish:new Set()};
  function contacts() {
    const above=new Map();
    touched.onDish.clear();
    for (let i=0;i<dispatcher.getNumManifolds();i++) {
      const manifold=dispatcher.getManifoldByIndexInternal(i);
      const a=manifold.getBody0(),b=manifold.getBody1();
      const pa=owners.get(A.getPointer(a)),pb=owners.get(A.getPointer(b));
      if(!(pa && pb) && !A.compare(a,ceramic.body) && !A.compare(b,ceramic.body)) continue;
      for (let j=0;j<manifold.getNumContacts();j++) {
        const point=manifold.getContactPoint(j);
        if(point.getDistance()>.025) continue;
        const nz=point.get_m_normalWorldOnB().z();
        if(Math.abs(nz)<.52) continue;
        const upper=nz>0 ? pa : pb, lower=nz>0 ? pb : pa;
        if(!upper) continue;
        if(!lower) touched.onDish.add(upper);
        else {
          if(!above.has(lower)) above.set(lower,[]);
          above.get(lower).push(upper);
        }
        break;
      }
    }
    // Set iteration also visits newly added supports, independent of pair order.
    for(const lower of touched.onDish) {
      for(const upper of above.get(lower)??[]) touched.onDish.add(upper);
    }
    return touched;
  }
  function remove(piece) {
    const entry = entries.get(piece);
    if (!entry) return;
    touched.swept.delete(piece);
    owners.delete(A.getPointer(entry.body));
    if(!entry.carried) world.removeRigidBody(entry.body);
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
    e.masked=e.plated=false;
    if (piece.cuts) e.body.setDamping(.48,.58);
    e.body.setSleepingThresholds(.085,.09);
    e.body.setActivationState(2);
    entries.set(piece,e);
    owners.set(A.getPointer(e.body),piece);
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
  function scatter(parts, bladeAngle, speed) {
    if(goalBlade) for(const piece of parts) cutting.add(piece);
    const pressureSpeed=Math.min(8,Math.max(0,speed));
    if(parts.length===2) {
      const [a,b]=parts;
      const dx=b.x-a.x,dy=b.y-a.y;
      const horizontal=Math.hypot(dx,dy);
      const stacked=Math.abs(b.originZ-a.originZ)>horizontal*1.4;
      // Open the new seam. When the cut is nearly horizontal, a sideways slip
      // carries the upper half off its support instead of leaving a stack.
      const axis=horizontal>.10?Math.atan2(dy,dx):bladeAngle+Math.PI/2;
      const outward=(stacked?4.2:3.65)+.08*pressureSpeed;
      for(const [i,piece] of parts.entries()) {
        const entry=entries.get(piece);
        if(!entry) continue;
        const sign=i===0?-1:1,ux=sign*Math.cos(axis),uy=sign*Math.sin(axis);
        entry.body.activate();
        v.setValue(ux*outward,uy*outward,stacked?2.4:2.05);
        entry.body.setLinearVelocity(v);
        v.setValue(-uy*.85,ux*.85,0);
        entry.body.setAngularVelocity(v);
      }
      return;
    }
    let mass=0, centerX=0, centerY=0;
    for (const piece of parts) {
      const entry=entries.get(piece);
      if (!entry) continue;
      mass+=entry.mass;
      centerX+=piece.x*entry.mass;
      centerY+=piece.y*entry.mass;
    }
    if (!mass) return;
    centerX/=mass;
    centerY/=mass;
    const strength=2.8+.12*pressureSpeed;
    const goldenAngle=Math.PI*(3-Math.sqrt(5));
    parts.forEach((piece,index)=>{
      const entry=entries.get(piece);
      if (!entry) return;
      const dx=piece.x-centerX, dy=piece.y-centerY;
      // Pieces in one vertical column need different paths as their stack falls.
      const phase=(index+.5)*goldenAngle;
      const angle=Math.hypot(dx,dy)<.16 ? phase+bladeAngle : Math.atan2(dy,dx)+.55*Math.sin(phase);
      const ux=Math.cos(angle), uy=Math.sin(angle);
      const mobility=Math.min(1.25,Math.max(.72,Math.pow(mass/(parts.length*entry.mass),.25)));
      const outward=strength*mobility*(.88+.12*Math.cos(phase)+.10*Math.abs(Math.sin(angle-bladeAngle)));
      entry.body.activate();
      v.setValue(ux*outward,uy*outward,.65+.25*Math.sin(phase));
      entry.body.setLinearVelocity(v);
      const tumble=2.8+1.2*Math.cos(phase);
      v.setValue(-uy*tumble,ux*tumble,1.4*Math.sin(phase));
      entry.body.setAngularVelocity(v);
    });
  }
  function nudge(piece,nx,ny,displacement,height) {
    const e=entries.get(piece);
    if(!e) return;
    const impulse=Math.max(-.65,Math.min(.65,displacement*7))*e.mass;
    v.setValue(nx*impulse,ny*impulse,0);
    lever.setValue(0,0,height-e.body.getWorldTransform().getOrigin().z());
    e.body.activate();e.body.applyImpulse(v,lever);
  }
  function transferMotion(vx,vy,h) {
    for(let i=0;i<dispatcher.getNumManifolds();i++) {
      const manifold=dispatcher.getManifoldByIndexInternal(i);
      const a=manifold.getBody0(),b=manifold.getBody1();
      if(!A.compare(a,steel.body) && !A.compare(b,steel.body)) continue;
      const p=owners.get(A.getPointer(a))??owners.get(A.getPointer(b));
      const e=entries.get(p);
      if(!e) continue;
      for(let j=0;j<manifold.getNumContacts();j++) {
        if(manifold.getContactPoint(j).getDistance()>.025) continue;
        touched.swept.add(p);
        if(e.plated) break;
        e.body.activate();
        const vel=e.body.getLinearVelocity();
        const speed=Math.hypot(vx,vy);
        const scooping=goalBlade.roll>.94 && speed>.3 && p.cuts && !e.plated;
        let lift=0,assistX=0,assistY=0;
        if(scooping) {
          // The wide face entrains a block in contact. The leading lip can
          // lift it over the shallow bevel only while actually moving inward.
          const point=e.body.getWorldTransform().getOrigin();
          const x=tray.x-point.x(),y=tray.y-point.y(),r=Math.hypot(x,y);
          const inward=(vx*x+vy*y)/Math.max(.01,r);
          if(r<2.45 && r>1.36 && inward>speed*.4) {
            if(point.z()<.95) lift=Math.max(0,Math.min(1.4,Math.min(4.7,inward*.8)-vel.z()));
            assistX=(speed*x/r-vx)*.68;
            assistY=(speed*y/r-vy)*.68;
          }
        }
        const factor=scooping?Math.min(1.12,7/speed):1;
        const dx=(vx+assistX)*factor-vel.x(),dy=(vy+assistY)*factor-vel.y();
        const limit=Math.min(scooping?.87:.32,(scooping?335:40)*h/Math.max(.001,Math.hypot(dx,dy)));
        v.setValue(e.mass*dx*limit,e.mass*dy*limit,e.mass*lift);
        e.body.applyCentralImpulse(v);
        break;
      }
    }
  }
  let remainder=0;
  function step(dt) {
    const fixed=1/120;
    remainder+=Math.max(0,Math.min(.08,dt));
    const steps=Math.floor(remainder/fixed);
    if (!steps) return;
    const duration=steps*fixed;
    remainder-=duration;
    touched.swept.clear();
    updateBodyProperties();
    const end=goalBlade;
    const start=lastBlade;
    const motion=end && planSteel(start,end,duration);
    for(let i=1;i<=steps;i++) {
      let vx=0,vy=0;
      if(motion) {
        const t=i/steps;
        const pos=steel.body.getWorldTransform().getOrigin();
        const dx=end.x-pos.x(),dy=end.y-pos.y(),dz=end.z-pos.z();
        const rate=Math.min(1/((steps+1-i)*fixed),12/Math.hypot(dx,dy,dz));
        vx=dx*rate;vy=dy*rate;
        steel.body.setCenterOfMassTransform(steelPose({x:pos.x(),y:pos.y(),z:pos.z(),
          yaw:start.yaw+motion.yaw*t,pitch:start.pitch+motion.pitch*t,roll:start.roll+motion.roll*t}));
        v.setValue(vx,vy,Math.max(-4,dz*rate));
        steel.body.setLinearVelocity(v);
      }
      world.stepSimulation(fixed,0);
      if(end) transferMotion(vx,vy,fixed);
      retainPlated();
    }
    if(motion) lastBlade={yaw:start.yaw+motion.yaw,pitch:start.pitch+motion.pitch,roll:start.roll+motion.roll};
  }
  function planSteel(start,end,duration) {
    const yaw=Math.atan2(Math.sin(end.yaw-start.yaw),Math.cos(end.yaw-start.yaw));
    const pitch=end.pitch-start.pitch,roll=end.roll-start.roll;
    const rotation=bladeRadius*(Math.abs(yaw)+Math.abs(pitch)+Math.abs(roll));
    const rotationScale=Math.min(1,12*duration/rotation);
    // A convex sweep lets fast movements in empty air match the hand instantly.
    // At a possible impact, interpolate and bound the speed delivered to fruit.
    const origin=steelPosition();
    const travel=Math.hypot(end.x-origin.x,end.y-origin.y,end.z-origin.z);
    // Bullet's translational sweep can miss the tip during a pure turn.
    if(travel>4*duration && rotationScale===1) {
      const from=steel.body.getWorldTransform(),to=steelPose(end);
      trace.set_m_convexFromWorld(from.getOrigin());
      trace.set_m_convexToWorld(to.getOrigin());
      trace.set_m_closestHitFraction(1);
      world.convexSweepTest(bladeShape,from,to,trace,0);
      if(!trace.hasHit()) {
        steel.body.setCenterOfMassTransform(to);
        v.setValue(0,0,0);steel.body.setLinearVelocity(v);
        lastBlade=end;
        return null;
      }
    }
    return {yaw:yaw*rotationScale,pitch:pitch*rotationScale,roll:roll*rotationScale};
  }
  // A piece supported on the face keeps its exact shape and orientation.
  // Resume simulation at the release point, with no interpenetrating steel.
  function carry(p,x,y,z) {
    const e=entries.get(p);
    if(!e) return;
    if(!e.carried) {
      world.removeRigidBody(e.body);
      e.carried=true;
      v.setValue(0,0,0);
      e.body.setAngularVelocity(v);
      e.body.setLinearVelocity(v);
    }
    const tr=e.body.getWorldTransform();
    v.setValue(x,y,z);
    tr.setOrigin(v);
    e.body.setCenterOfMassTransform(tr);
  }
  function release(p,vx,vy) {
    const entry=entries.get(p);
    if(!entry) return;
    if(entry.carried) {
      entry.carried=false;
      entry.masked=true;
      world.addRigidBody(entry.body,FRUIT,FRUIT|SURFACE);
    }
    entry.body.activate();
    v.setValue(vx,vy,0);entry.body.setLinearVelocity(v);
  }
  function wake(p) { entries.get(p)?.body.activate(); }
  return {sync,transform,baked,scatter,nudge,step,moveSteel,restSteel,steelPosition,setPlated,contacts,wake,carry,release};
}
