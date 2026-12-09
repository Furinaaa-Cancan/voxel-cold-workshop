import * as THREE from 'three';
import { cutMesh, releaseCuts } from './cutFruitMesh.js';
import { createFruitDynamics, type FruitDynamics } from './fruitDynamics.js';
import type { BladeEdge } from '../game/knifeContact.js';
import { KnifePress } from '../game/knifePress.js';
import { buildKnifeHand, buildVoxelKnife } from './voxelKitchenProps.js';
import type { KitchenTile } from '../game/kitchenSim.js';
import type { Piece, P } from '../game/fruitCuts.js';

const UNIT = .088;
const BOARD_Y = (Math.round(.92 / .042) + 2) * .042;

const REST: P = [.287, .005];
const DISH: P = [-.25, -.205];
type Target = { kind: 'knife' | 'dish' } | { kind: 'fruit'; piece: Piece };

export class KnifeBench {
  private tool = new THREE.Group();
  private grip = new THREE.Group();
  private wrist = buildKnifeHand();
  private sleeve = new THREE.Group();
  private cuff:THREE.Mesh;
  readonly fill=new THREE.PointLight('#fff3df',1.05,2.2,1.7);
  private dish = new THREE.Group();
  private meshes = new Map<Piece, THREE.Mesh>();
  private targets = new Map<THREE.Object3D, Target>();
  private edgeHalf: number;
  private knifeModel: THREE.Group;
  private ready?: Promise<void>;
  private bodies?: FruitDynamics;
  private grabbed:Piece|null=null;
  private pressed:Piece|null=null;
  private probe=new THREE.Raycaster();
  private smoothedYaw=0;
  private smoothedBank=0;
  private handRoll=0;
  private position:P=[0,0];
  readonly press=new KnifePress();
  bank=0;
  private topPlane: THREE.Plane;
  private localHit = new THREE.Vector3();
  private lastBoard?: KitchenTile['board'];
  private revision = -1;
  held = false;
  yaw = Math.PI * .43;
  aim: P = [0, 0];
  readonly plated = new Set<Piece>();

  constructor(private station: THREE.Group) {
    const knife = this.knifeModel = buildVoxelKnife();
    // Locate the steel cutting edge on the actual voxel prop, excluding the handle.
    const bladePoints: THREE.Vector3[] = [];
    knife.traverse(node => {
      if (!(node instanceof THREE.Mesh)) return;
      const pos = node.geometry.getAttribute('position');
      for(let i = 0; i < pos.count; i++) {
        const p = new THREE.Vector3().fromBufferAttribute(pos, i);
        if (p.z < .002) bladePoints.push(p);
      }
    });
    const low = bladePoints.reduce((min,p)=>Math.min(min,p.y),Infinity);
    const edge = bladePoints.filter(p => p.y < low + .0001);
    const tip = Math.min(...edge.map(p => p.z)), heel = Math.max(...edge.map(p => p.z));
    const center = (tip + heel) / 2;
    this.edgeHalf = (heel - tip) / 2;
    knife.position.set(0, -low, -center);
    this.grip.add(knife);
    this.wrist.position.set(0,-low,-center);
    this.grip.add(this.wrist);
    this.tool.add(this.grip);
    this.fill.position.set(.21,BOARD_Y+.65,.54);this.fill.visible=false;
    this.station.add(this.tool,this.dish,this.sleeve,this.fill);
    const cloth=new THREE.MeshStandardMaterial({color:'#738c82',roughness:.94,flatShading:true});
    const linen=new THREE.MeshStandardMaterial({color:'#d8cbbb',roughness:.91,flatShading:true});
    const tube=new THREE.Mesh(new THREE.CylinderGeometry(.048,.036,1,8),cloth);
    tube.rotation.x=Math.PI/2;tube.position.z=.5;tube.castShadow=true;this.sleeve.add(tube);
    this.cuff=new THREE.Mesh(new THREE.CylinderGeometry(.040,.036,.034,8),linen);
    this.cuff.rotation.x=Math.PI/2;this.sleeve.add(this.cuff);
    this.dish.position.set(DISH[0],BOARD_Y+.002,DISH[1]);
    const dishMat = new THREE.MeshStandardMaterial({color:'#f3e6cd', roughness:.55});
    const lip = new THREE.Mesh(new THREE.CylinderGeometry(.133,.115,.019,16),dishMat);
    lip.position.y=.010;lip.receiveShadow=true;this.dish.add(lip);
    const glaze = new THREE.Mesh(new THREE.CylinderGeometry(.113,.113,.002,16),new THREE.MeshStandardMaterial({color:'#cbd6bc'}));
    glaze.position.y=.020;this.dish.add(glaze);
    this.targets.set(this.tool,{kind:'knife'});
    this.targets.set(this.dish,{kind:'dish'});
    this.topPlane=new THREE.Plane(new THREE.Vector3(0,1,0),-BOARD_Y);
    this.rack();
  }

  get worldX(): number { return this.station.position.x; }
  get worldZ(): number { return this.station.position.z; }

  boardPoint(ray: THREE.Raycaster): P | null {
    if (!ray.ray.intersectPlane(this.topPlane,this.localHit)) return null;
    return [(this.localHit.x-this.worldX)/UNIT,(this.worldZ-this.localHit.z)/UNIT];
  }

  target(ray: THREE.Raycaster): Target | undefined {
    this.station.updateMatrixWorld(true);
    const roots:THREE.Object3D[]=[this.dish,...this.meshes.values()];
    if (!this.held) roots.push(this.knifeModel);
    const hit=ray.intersectObjects(roots,true)[0];
    for (let obj: THREE.Object3D | null = hit?.object ?? null; obj; obj=obj.parent) {
      const result=this.targets.get(obj);
      if(result?.kind==='knife' && this.knifeModel.worldToLocal(hit.point.clone()).z < .011) return;
      if(result) return result;
    }
    return undefined;
  }

  rack(): void {
    this.held=false;this.pressed=null;this.grabbed=null;
    this.wrist.visible=this.sleeve.visible=false;
    this.grip.rotation.z=Math.PI/2;
    this.tool.rotation.y=.22;
    this.tool.position.set(REST[0],BOARD_Y+.019,REST[1]);
  }

  takeKnife(): void {
    this.held=true;
    this.wrist.visible=this.sleeve.visible=true;
    this.aim=[REST[0]/UNIT,-REST[1]/UNIT];
    this.position=[...this.aim];
    this.smoothedYaw=.22;
    this.handRoll=Math.PI/2;
    this.press.height=.38;this.press.velocity=0;this.press.compression=0;
  }

  prepare():Promise<void> {
    return this.ready??=createFruitDynamics().then(world=>{
      this.bodies=world;
      this.revision=-1;
    }).catch(error=>{this.ready=undefined;throw error;});
  }

  aimAt(p:P):void {
    this.aim=[Math.max(-4.9,Math.min(4.9,p[0])),Math.max(-4.6,Math.min(4.6,p[1]))];
  }

  distanceTo(point:P):number { return Math.hypot(this.position[0]-point[0],this.position[1]-point[1]); }
  get readyToLower():boolean {
    return this.distanceTo(this.aim)<.18 && this.press.height>this.press.raised*.85;
  }

  updateHand(dt:number,pressure:number):void {
    if (!this.held) { this.pressed=null; return; }
    const follow=1-Math.exp(-29*dt);
    const previous=this.position;
    this.position=this.position.map((v,i)=>v+(this.aim[i]-v)*follow) as P;
    this.smoothedYaw+=Math.atan2(Math.sin(this.yaw-this.smoothedYaw),Math.cos(this.yaw-this.smoothedYaw))*follow;
    this.smoothedBank+=(this.bank-this.smoothedBank)*follow;
    this.handRoll+=(this.smoothedBank-this.handRoll)*(1-Math.exp(-19*dt));
    const sine=Math.sin(this.smoothedYaw), cosine=Math.cos(this.smoothedYaw);
    const previousFruit=this.pressed;
    this.pressed=null;
    let surface=0;
    if (pressure>0) {
      const meshes=[...this.meshes].filter(([p])=>!this.plated.has(p)).map(([,m])=>m);
      this.probe.ray.direction.set(0,-1,0);
      for (let i=-3;i<=3 && meshes.length;i++) {
        const along=i/3*this.edgeHalf;
        this.probe.ray.origin.set(this.worldX+this.position[0]*UNIT+along*sine,BOARD_Y+.65,
          this.worldZ-this.position[1]*UNIT+along*cosine);
        const hit=this.probe.intersectObjects(meshes,false)[0];
        const height=hit?(hit.point.y-BOARD_Y)/UNIT:0;
        if (height>surface) {
          surface=height;
          const target=this.targets.get(hit.object);
          this.pressed=target?.kind==='fruit'?target.piece:null;
        }
      }
    }
    this.press.step(dt,pressure,surface);
    if (this.pressed && this.press.height<surface && pressure>0) {
      const sideways=(this.position[0]-previous[0])*cosine+(this.position[1]-previous[1])*sine;
      if(Math.abs(sideways)>.0001) this.bodies?.nudge(this.pressed,cosine,sine,sideways,this.press.height);
    }
    if(!this.pressed && this.press.compression>.001) this.pressed=previousFruit;
    this.tool.rotation.y=this.smoothedYaw;
    this.grip.rotation.z=this.handRoll;
    const height=this.press.height*UNIT, shift=-Math.tan(this.smoothedBank)*height;
    this.tool.position.set(this.position[0]*UNIT+cosine*shift,BOARD_Y+height,-this.position[1]*UNIT-sine*shift);
    this.tool.updateMatrixWorld(true);
    const wrist=new THREE.Vector3(.051,.078,.147).applyMatrix4(this.wrist.matrixWorld);
    this.sleeve.position.set(wrist.x-this.worldX,wrist.y,wrist.z-this.worldZ);
    const elbow=[.63,BOARD_Y+.21,.64];
    this.sleeve.scale.z=Math.hypot(this.sleeve.position.x-elbow[0],wrist.y-elbow[1],this.sleeve.position.z-elbow[2]);
    this.cuff.scale.y=1/this.sleeve.scale.z;
    this.cuff.position.z=.014/this.sleeve.scale.z;
    this.sleeve.lookAt(this.worldX+elbow[0],elbow[1],this.worldZ+elbow[2]);
  }

  edge(): BladeEdge {
    const point=(z:number)=>new THREE.Vector3(0,0,z).applyMatrix4(this.grip.matrixWorld);
    const a=point(-this.edgeHalf),b=point(this.edgeHalf);
    const local=(p:THREE.Vector3):P=>[(p.x-this.worldX)/UNIT,(this.worldZ-p.z)/UNIT];
    return {a:local(a),b:local(b),height:Math.max(0,(Math.max(a.y,b.y)-BOARD_Y)/UNIT),slope:-Math.tan(this.handRoll),bladeDepth:.065/UNIT*Math.cos(this.handRoll)};
  }

  baked(p:Piece):Piece { return this.bodies?.baked(p)??p; }
  holdPiece(p:Piece|null):void { this.grabbed=p;this.revision=-1; }

  split(parts:Piece[],edge:BladeEdge,speed:number):void {
    for (const part of parts) this.bodies?.separate(part,edge,speed);
    this.pressed=null;
  }

  advanceBodies(dt:number):void {
    if (!this.bodies) return;
    this.bodies.step(dt);
    const c=Math.SQRT1_2;
    for (const [piece,mesh] of this.meshes) {
      const t=this.bodies.transform(piece);
      if (!t) continue;
      const strain=piece===this.pressed ? this.press.compression : 0;
      // Compose the Bullet orientation with the board's Z-up to Three Y-up rotation.
      mesh.quaternion.set(c*(t.qx-t.qw),c*(t.qy+t.qz),c*(t.qz-t.qy),c*(t.qw+t.qx));
      mesh.scale.set(UNIT*(1+strain*.45),UNIT*(1+strain*.45),UNIT*(1-strain));
      mesh.position.set(t.x*UNIT,BOARD_Y+t.z*UNIT*(1-strain),-t.y*UNIT);
      piece.x=t.x;piece.y=t.y;
    }
  }

  turnInHand(piece:Piece, horizontal:number, vertical:number):void {
    const mesh=this.meshes.get(piece);
    if(!mesh) return;
    mesh.rotation.set(-Math.PI/2+vertical,horizontal,0);
    const bounds=mesh.geometry.boundingBox!;
    const extent=Math.max(Math.abs(bounds.min.z),Math.abs(bounds.max.z));
    mesh.position.y=BOARD_Y+UNIT*(extent+.25*Math.abs(Math.sin(horizontal)));
  }

  aboveDish(p:P):boolean {
    return Math.hypot(p[0]*UNIT-DISH[0],-p[1]*UNIT-DISH[1])<.145;
  }

  placeMeshes(tile:KitchenTile,force=false):void {
    const board=tile.board;
    if(!force && board===this.lastBoard && (board?.revision??0)===this.revision) return;
    this.lastBoard=board;this.revision=board?.revision??0;
    const pieces=board?.pieces??[];
    const present=new Set(pieces);
    const excluded=new Set(this.plated);
    if (this.grabbed) excluded.add(this.grabbed);
    this.bodies?.sync(pieces,excluded);
    for(const [p,m] of this.meshes) if(!present.has(p)) {
      this.station.remove(m);releaseCuts(m);this.targets.delete(m);this.meshes.delete(p);this.plated.delete(p);
    }
    let stack=.022;
    for(const p of pieces) {
      let m=this.meshes.get(p);
      if(!m) {
        m=cutMesh(p);m.castShadow=m.receiveShadow=true;
        m.geometry.computeBoundingBox();
        this.meshes.set(p,m);this.targets.set(m,{kind:'fruit',piece:p});this.station.add(m);
      }
      const bounds=m.geometry.boundingBox!;
      m.rotation.set(-Math.PI/2,0,0);m.scale.setScalar(UNIT);
      if(this.plated.has(p)) {
        m.position.set(DISH[0],BOARD_Y+stack-bounds.min.z*UNIT,DISH[1]);
        stack+=(bounds.max.z-bounds.min.z)*UNIT*.8;
      } else m.position.set(p.x*UNIT,BOARD_Y-bounds.min.z*UNIT,-p.y*UNIT);
    }
  }
}
