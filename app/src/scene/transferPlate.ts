import * as THREE from 'three';
import type { Piece } from '../game/fruitCuts.js';
import { cutMesh, releaseCuts } from './cutFruitMesh.js';
import { VoxelLattice, VOXEL_PALETTES } from './voxelEngine.js';
import { HandModel, PINCH, wristSocket, type Section } from './handModel.js';
import { Forearm } from './forearm.js';

// KnifeBench bakes the body's orientation into its vertices. Its board uses
// +Z up, in .088 m units. Keep that scale from the board all the way to the jar.
const UNIT=.088, JAR_Y=1.26, BORE=.17, G=8.6;
const EDGE=.145, LIP_X=-.089, LIP_Y=1.944, RETRACT=.57;
const DISH=[[0,.002],[.161,.002],[.161,.005],[.152,.013],[.137,.022],[.129,.022],
  [.113,.013],[.093,.009],[0,.009]];
const clamp=(n:number)=>Math.max(0,Math.min(1,n));
function ease(t:number) {t=clamp(t);return t*t*(3-2*t);}
function incline(t:number) {return .15+1.04*ease(t/.37)+.055*ease((t-.37)/.13);}

function turned(profile:number[][],segments:number,tint:(h:number)=>string,roughness=.48) {
  const lathe=new THREE.LatheGeometry(profile.map(([r,h])=>new THREE.Vector2(r,h)),segments);
  const geo=lathe.toNonIndexed();
  lathe.dispose();
  const p=geo.getAttribute('position'),color=new THREE.Color(),colors:number[]=[];
  for(let i=0;i<p.count;i++) {
    color.set(tint(p.getY(i)));
    colors.push(color.r,color.g,color.b);
  }
  geo.setAttribute('color',new THREE.Float32BufferAttribute(colors,3));
  const mesh=new THREE.Mesh(geo,new THREE.MeshStandardMaterial({vertexColors:true,roughness,flatShading:roughness>.8}));
  mesh.castShadow=mesh.receiveShadow=true;
  return mesh;
}

// A pull-out shelf across the aisle, with a folded checked cloth and a low
// trivet. The rim overhangs the trivet so the fingers fit underneath.
function shelf() {
  const wood=new VoxelLattice(.02);
  wood.fillBox(0,.020,0,.84,.04,.60,VOXEL_PALETTES.woodDark);
  wood.fillBox(0,.050,0,.84,.02,.60,VOXEL_PALETTES.wood);
  for(let x=-13;x<=13;x++) for(let z=-11;z<=11;z++) {
    const a=Math.abs(x)%6>3,b=Math.abs(z)%6>3;
    wood.set(x,3,z,a&&b?'#93aa96':a||b?'#c6d2b9':'#eee6cb');
  }
  wood.fillCylinder(0,.08,0,.043,.043,.04,VOXEL_PALETTES.woodDark);
  const board=wood.buildMesh();
  board.position.set(-.54,.89,.16);
  return board;
}

// Palm up, fingers under the rim, thumb over the glaze. A separate sleeve
// pivots about the wrist as the plate turns, keeping the forearm out of the jar.
const GRIP=.63, PLATE_HAND_SCALE=1.43;
function supportingHand() {
  const palm=new HandModel().palm([
    [-277,-4,2,    0,0,-28,    0,-22,0],
    [-255,-5,0,    0,0,-28,    0,-21,0],
    [-220,-7,0,    0,0,-33,    0,-20,0],
    [-194,-10,0,   0,0,-41,    0,-18,0],
    [-177,-12,0,   0,0,-43,    0,-14,0],
    [-162,-12,0,   0,0,-42,    0,-11,0],
  ],3);
  [33,11,-12,-33].forEach((z,i)=>{
    const end=[-86,-81,-87,-100][i];
    const w=10.8-.25*i;
    const pads:Section[]=[
      [-148,-9,z,       0,0,-w,    0,-11,0],
      [-135,-6,z,       0,0,-w,    0,-10,0],
      [end-15,-5,z*1.06,0,0,-w,    0,-10,0],
      [end,-3,z*1.1,    0,0,-w*.8, 0,-8,0],
    ];
    // The fingers uncurl below the dish and fan slightly toward each side.
    palm.finger(i,pads,{pinch:pads,axis:[0,z*.006,1],open:[-.035,-.026],arc:[0,0,0]});
  });
  const thumb:Section[]=[
    [-201,18,22,   -1,1,14,   -12,-5,-1],
    [-190,28,28,    0,0,14,   -8,12,1],
    [-178,33,31,    0,0,13,   -4,12,1],
    [-162,32,30,    0,0,12,    1,11,1],
    [-148,28,27,    0,0,11,    2,11,1],
    [-135,26,24,    0,0,9,     2,9,1],
  ];
  palm.finger(4,thumb,{pinch:thumb,axis:[.08,-.3,1],open:[.086,.04],arc:[0,0,0]});
  const hand=palm.mesh('left-plate-hand');
  // Scale about the lip, keeping the pad of the thumb on the glaze.
  hand.scale.multiplyScalar(PLATE_HAND_SCALE);
  hand.rotation.y=GRIP;
  const shift=.154*(PLATE_HAND_SCALE-1);
  hand.position.set(shift*Math.cos(GRIP),.012*(1-PLATE_HAND_SCALE),-shift*Math.sin(GRIP));
  const socket=wristSocket('saucer-wrist',1);
  socket.position.set(-255,-5,0);
  socket.rotation.y=-Math.PI/2;
  hand.add(socket);
  return hand;
}

interface Landing {
  body:THREE.Group; edges:THREE.Vector3[]; radius:number; hit:number; exit:number; minHeight:number;
  x:number; z:number; halfX:number; halfZ:number; top:number;
}

// Try the centres of previous supports as well as bare spots on the floor.
// Penalise landing with the centre of mass past the edge of a lower piece.
function landing(stack:Landing[],goalX:number,goalZ:number,hx:number,hy:number,hz:number) {
  let score=Infinity, x=0,z=0,floor=0;
  for(let i=-stack.length;i<128;i++) {
    const r=.014*Math.sqrt(Math.max(0,i-1)),a=i*2.399963;
    const u=i<0?stack[-i-1].x:i===0?goalX:r*Math.cos(a);
    const v=i<0?stack[-i-1].z:i===0?goalZ:r*Math.sin(a);
    if(i!==1 && Math.hypot(Math.abs(u)+hx,Math.abs(v)+hz)>BORE) continue;
    let y=JAR_Y+((Math.abs(u)<hx+.0275 || Math.abs(v)<hz+.0275)?.075:.04);
    let overhang=0;
    for(const other of stack) {
      const dx=Math.abs(u-other.x),dz=Math.abs(v-other.z);
      if(dx>=hx+other.halfX || dz>=hz+other.halfZ || other.top<y) continue;
      y=other.top;
      overhang=Math.max(0,dx-other.halfX*.78,dz-other.halfZ*.78);
    }
    const cost=y+.55*Math.hypot(u-goalX,v-goalZ)+overhang*4;
    if(cost<score) {score=cost;x=u;z=v;floor=y;}
  }
  return {x,z,floor};
}

// The front corners start climbing before the centre reaches the raised
// rim. Keep the support at the crest until the piece tips over it.
function ceramic(r:number) {
  for(let i=DISH.length-1;i>5;i--) {
    const [x,y]=DISH[i],[next,top]=DISH[i-1];
    if(r<=next) return y+(top-y)*(r-x)/(next-x);
  }
  return DISH[5][1];
}

// Chopping creates a centred cuboid. The board bakes its rotation into the
// vertices, so recover the three half-edges before deciding which side lands.
function onPlate(piece:Piece) {
  const mesh=cutMesh(piece),body=new THREE.Group();
  mesh.rotation.x=-Math.PI/2;
  mesh.scale.setScalar(UNIT);
  mesh.castShadow=mesh.receiveShadow=true;
  body.add(mesh);
  const [a,b,c,d]=piece.cells[0][0].vertices.map(([x,y,z])=>
    new THREE.Vector3(x,z,-y).multiplyScalar(UNIT*.5));
  const edges=[b.addScaledVector(a,-1),d.addScaledVector(a,-1),c.addScaledVector(a,1)];
  const hx=span(edges,'x'),hy=span(edges,'y');
  const u=piece.x*UNIT+.25,v=piece.originZ===undefined?hy+.009:piece.originZ*UNIT,w=.205-piece.y*UNIT;
  const rimX=Math.max(u+.005,Math.sqrt(Math.max(0,EDGE*EDGE-w*w)));
  const corners:THREE.Vector3[]=[];
  for(const i of [-1,1]) for(const j of [-1,1]) for(const k of [-1,1]) {
    const p=edges[0].clone().multiplyScalar(i).addScaledVector(edges[1],j).addScaledVector(edges[2],k);
    if(p.y<=.013-hy) corners.push(p);
  }
  const support=(x:number)=>{
    let height=0;
    for(const p of corners) height=Math.max(height,ceramic(Math.hypot(x+p.x,w+p.z))-p.y);
    return height;
  };
  // Integrate once per load. A broad, flat cut holds longer than a tall
  // one. Pieces on the exposed upper layer can slip on the wet fruit below.
  const above=v-support(u);
  const friction=.31+.32*hx/(hx+hy)-.16*clamp(above/.045);
  const rate=120,path=[u];
  let speed=0,exit=0;
  while(path.length<=RETRACT*rate) {
    const angle=incline((path.length-.5)/rate);
    const acceleration=speed>0 || Math.tan(angle)>friction
      ? G*(Math.sin(angle)-.64*friction*Math.cos(angle)) : 0;
    const x=path[path.length-1],step=(speed+.5*acceleration/rate)/rate;
    const fraction=step>0?Math.min(1,(rimX-x)/step):1;
    speed+=fraction*acceleration/rate;
    exit=(path.length-1+fraction)/rate;
    path.push(x+step);
    if(x+step>=rimX) break;
  }
  const height=(x:number)=>{
    const f=(x-u)/(rimX-u);
    return support(x)+above*(1-ease(f/.8));
  };
  const along=(t:number)=>{
    const i=Math.floor(t*rate);
    return path[i]+(path[i+1]-path[i])*(t*rate-i);
  };
  return {body,edges,w,hx,hy,rimX,exit,speed,height,along};
}

function span(edges:THREE.Vector3[],axis:'x'|'y'|'z') {
  return Math.abs(edges[0][axis])+Math.abs(edges[1][axis])+Math.abs(edges[2][axis]);
}

const spinAxis=new THREE.Vector3(0,0,-1);
// Choose the flat face nearest to the intended tumble, keeping each piece's
// own dimensions. A rotated bounding box would leave gaps under slanted dice.
function restPose(edges:THREE.Vector3[],turn:number) {
  const desired=new THREE.Quaternion().setFromAxisAngle(spinAxis,turn);
  const axes=edges.map(e=>{
    const axis=e.clone().normalize();
    return {axis,direction:axis.clone().applyQuaternion(desired)};
  });
  const closest=(component:'x'|'y')=>{
    axes.sort((a,b)=>Math.abs(b.direction[component])-Math.abs(a.direction[component]));
    const {axis,direction}=axes.shift()!;
    return axis.multiplyScalar(Math.sign(direction[component]));
  };
  const y=closest('y'),x=closest('x'),z=new THREE.Vector3().crossVectors(x,y);
  return new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().makeBasis(x,y,z).transpose());
}

function slide(chunk:ReturnType<typeof onPlate>,stack:Landing[]) {
  const {body,edges,w,rimX,exit,speed,height,along}=chunk;
  const angle=incline(exit),c=Math.cos(angle),s=Math.sin(angle);
  const level=height(rimX)-.022;
  const x0=LIP_X+(rimX-EDGE)*c+level*s,y0=LIP_Y-(rimX-EDGE)*s+level*c;
  const vx=speed*c,vy=speed*s;
  const turn=angle+Math.min(2.1,.05*speed/(chunk.hx+chunk.hy));
  const rest=restPose(edges,turn),rotated=edges.map(e=>e.clone().applyQuaternion(rest));
  const hx=span(rotated,'x'),hy=span(rotated,'y'),hz=span(rotated,'z');
  const {x,z,floor}=landing(stack,x0+vx*.115,w,hx,hy,hz);
  const impact=Math.sqrt(vy*vy+2*G*Math.max(.001,y0-floor-hy));
  const flight=(impact-vy)/G,hit=exit+flight;
  const launch=new THREE.Quaternion().setFromAxisAngle(spinAxis,angle);
  const spin=body.quaternion;
  const placed={body,x,z,halfX:hx,halfZ:hz,top:floor+2*hy,edges:rotated,exit,hit,
    radius:Math.hypot(hx,hy,hz),minHeight:0};
  stack.push(placed);
  const pose=(t:number,plate:THREE.Group,tilt:number)=>{
    if(t<exit) {
      const x=along(t),y=height(x);
      const cos=Math.cos(tilt),sin=Math.sin(tilt);
      body.position.set(plate.position.x+x*cos+y*sin,plate.position.y-x*sin+y*cos,plate.position.z+w);
      placed.minHeight=body.position.dot(plateNormal);
      spin.setFromAxisAngle(spinAxis,tilt);
    } else {
      const fall=t-exit,f=clamp(fall/flight);
      let bounce=t-hit,rebound=impact*.10;
      if(bounce>2*rebound/G) {
        bounce-=2*rebound/G;
        rebound*=.29;
      }
      const lift=Math.max(0,bounce*(rebound-G*bounce/2));
      // Finish crossing the pile before touching down on a support.
      const drift=ease((f-.12)/.72);
      const y=Math.max(floor+hy+lift,y0-fall*(vy+.5*G*fall));
      body.position.set(x0+(x-x0)*drift+vx*fall*(1-drift),y,w+(z-w)*drift);
      spin.copy(launch).slerp(rest,ease(f/.88));
    }
    for(let k=0;k<3;k++) rotated[k].copy(edges[k]).applyQuaternion(spin);
  };
  return {pose,hit};
}

const plateNormal=new THREE.Vector3();
function contain(chunk:Landing,t:number) {
  const {edges,body}=chunk;
  // A neighbouring piece may press this one against the ceramic.
  const lift=chunk.minHeight-body.position.dot(plateNormal);
  const onDish=t<chunk.exit && lift>.00001;
  if(onDish) body.position.addScaledVector(plateNormal,lift);
  const halfWidth=span(edges,'x'),halfHeight=span(edges,'y'),depth=span(edges,'z');
  const {x:px,y,z:pz}=body.position;
  // Guide the leading corner into the mouth before it passes the glass.
  // A wider allowance above the rim keeps this projection continuous.
  const bore=BORE+Math.max(0,y-halfHeight-1.926)+2*Math.max(0,chunk.exit-t);
  if(Math.hypot(Math.abs(px)+halfWidth,Math.abs(pz)+depth)>bore+.00001) {
    const d=Math.abs(px)*halfWidth+Math.abs(pz)*depth;
    const delta=bore*bore-halfWidth*halfWidth-depth*depth;
    const limit=delta>0?delta/(d+Math.sqrt(d*d+delta*(px*px+pz*pz))):0;
    body.position.set(px*limit,y,pz*limit);
    return true;
  }
  return onDish;
}

function radius(edges:THREE.Vector3[],n:THREE.Vector3) {
  return Math.abs(edges[0].dot(n))+Math.abs(edges[1].dot(n))+Math.abs(edges[2].dot(n));
}

// Project the two boxes onto both sets of face normals. Blend corrections
// toward the shallowest overlap so the push does not jump when faces swap.
// A piece progressively stops yielding as it reaches its reserved support.
const delta=new THREE.Vector3(),push=new THREE.Vector3();
function contact(a:Landing,b:Landing,t:number) {
  const u=a.body.position,v=b.body.position;
  const movingA=clamp((a.hit-t)/.044),movingB=clamp((b.hit-t)/.044);
  if(!movingA&&!movingB) return;
  delta.copy(u).addScaledVector(v,-1);
  if(delta.lengthSq()>(a.radius+b.radius)**2) return;
  let total=0;
  push.set(0,0,0);
  for(const edges of [a.edges,b.edges]) for(const n of edges) {
    const gap=delta.dot(n);
    const overlap=radius(a.edges,n)+radius(b.edges,n)-Math.abs(gap);
    if(overlap<=1e-9) return;
    // The normals are half-edges. Divide out their lengths, and fade the
    // sign change across 12 mm when centres line up along one axis.
    const len2=n.lengthSq();
    const weight=(len2/(overlap*overlap))**2;
    const side=gap/Math.max(Math.abs(gap),.012*Math.sqrt(len2));
    push.addScaledVector(n,weight*side*overlap/len2);
    total+=weight;
  }
  const scale=ease(t/.09)/(total*Math.max(.45,movingA+movingB));
  if(movingA) u.addScaledVector(push,scale*movingA);
  if(movingB) v.addScaledVector(push,-scale*movingB);
  return true;
}

export class TransferPlate extends THREE.Group {
  private readonly plate=new THREE.Group();
  private readonly hand=supportingHand();
  private readonly socket=this.hand.getObjectByName('saucer-wrist')!;
  private readonly wrist=new Forearm('left',PLATE_HAND_SCALE);
  private readonly fruit=new THREE.Group();
  private readonly settled=new WeakMap<Piece,Landing>();
  private pieces:Piece[]=[];
  private slides:ReturnType<typeof slide>[]=[];
  private stack:Landing[]=[];
  private progress=-1;
  private rise=0;
  private impacts=0;
  get lift() {return this.rise;}
  get landings() {return this.impacts;}

  constructor() {
    super();
    const dish=turned(DISH,24,h=>h>.021?'#849888':h>.012?'#ede0c8':'#e0dfc8');
    this.plate.add(dish,this.hand);
    this.add(shelf(),this.plate,this.wrist,this.fruit);
  }

  load(pieces:Piece[],prior:Piece[]=[]):void {
    releaseCuts(this.fruit);
    this.fruit.remove(...this.fruit.children);
    this.pieces=[...prior,...pieces];
    const stack:Landing[]=[];
    for(const piece of prior) {
      const placed=this.settled.get(piece);
      if(placed) {placed.hit=0;stack.push(placed);}
    }
    // Reserve the floor in departure order, regardless of selection order.
    const chunks=pieces.map(piece=>({piece,...onPlate(piece)}));
    chunks.sort((a,b)=>a.exit-b.exit || a.w-b.w);
    this.slides=chunks.map(chunk=>{
      this.fruit.add(chunk.body);
      const animate=slide(chunk,stack);
      this.settled.set(chunk.piece,stack[stack.length-1]);
      return animate;
    });
    this.stack=stack;
    this.progress=-1;
    this.pose(0);
  }

  pose(amount:number):void {
    this.impacts=0;
    if(amount===this.progress) return;
    const last=clamp(2*this.progress-1);
    this.progress=amount;
    const t=clamp(2*amount-1);
    const up=ease((amount-.035)/.34),reach=ease((amount-.29)/.21),away=ease((t-RETRACT)/(1-RETRACT));
    (this.hand.userData.setGrip as (closure:number)=>void)(PINCH*ease(amount/.065));
    this.rise=up-.34*away;
    const tilt=incline(t)*reach-.045*Math.sin(Math.PI*up)-1.29*away;
    const x=LIP_X-EDGE*Math.cos(tilt)-.022*Math.sin(tilt);
    const y=LIP_Y+EDGE*Math.sin(tilt)-.022*Math.cos(tilt);
    const startX=-.54+.065*up;
    this.plate.position.set(startX+(x-startX)*reach-1.31*away,
      1.008+(y-1.008)*up+.038*Math.sin(Math.PI*up)-.29*away,.16*(1-reach)+.43*away);
    this.plate.rotation.z=-tilt;
    this.wrist.pose(this.socket);
    plateNormal.set(Math.sin(tilt),Math.cos(tilt),0);
    for(const slide of this.slides) {
      slide.pose(t,this.plate,tilt);
      if(last<slide.hit && t>=slide.hit) this.impacts++;
    }
    if(t<=0 || t>=1) return;
    // Rebuild from the requested pose, never the last rendered frame. Only
    // pieces on this plate move. Previous loads stay fixed in the pitcher.
    const first=this.stack.length-this.slides.length;
    for(let pass=0;pass<8;pass++) {
      let adjusted=false;
      for(let i=first;i<this.stack.length;i++) {
        const chunk=this.stack[i];
        for(let j=0;j<i;j++) if(contact(chunk,this.stack[j],t)) adjusted=true;
      }
      // Later pairs can push an earlier piece back out of the jar.
      for(let i=first;i<this.stack.length;i++) {
        const chunk=this.stack[i];
        if(t<chunk.hit && contain(chunk,t)) adjusted=true;
      }
      if(!adjusted) break;
    }
  }

  // Reparent the very same meshes before the old jar contents are cleared.
  // BlenderVisual applies the jar origin and its .78 pre-blend scale outside.
  takeContents(pieces:Piece[]):THREE.Group|null {
    if(!this.slides.length || pieces.length!==this.pieces.length ||
      pieces.some((p,i)=>p!==this.pieces[i] || !this.settled.has(p))) return null;
    this.pose(1);
    const contents=new THREE.Group();
    contents.scale.setScalar(1/.78);
    contents.position.y=-JAR_Y/.78;
    for(const piece of pieces) contents.add(this.settled.get(piece)!.body);
    this.slides=[];
    this.stack=[];
    this.pieces=[];
    return contents;
  }
}
