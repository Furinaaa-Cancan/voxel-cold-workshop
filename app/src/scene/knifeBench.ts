import * as THREE from 'three';
import { cutMesh, releaseCuts } from './cutFruitMesh.js';
import { createFruitDynamics, type FruitDynamics } from './fruitDynamics.js';
import { KnifePress, peelResistance } from '../game/knifePress.js';
import { buildKnifeHand, buildVoxelKnife, poseKnifeHand, GRIP_CENTER, GRIP_ANGLE, hasGripContact } from './voxelKitchenProps.js';
import { PINCH } from './handModel.js';
import { Forearm } from './forearm.js';
import { KnifeBlade } from './knifeBlade.js';
import type { PrepStyle } from '../types.js';
import type { KitchenTile } from '../game/kitchenSim.js';
import { canDice, type Piece, type P } from '../game/fruitCuts.js';
import { plateLanding, type PlateFootprint } from '../game/fruitPlate.js';

const UNIT = .088;
const BOARD_Y = (Math.round(.92 / .042) + 2) * .042;

const REST={x:.287/UNIT,y:-.005/UNIT,yaw:.22,lift:.001};
const DISH: P = [-.25, -.205];
const PLATE_X=DISH[0]/UNIT, PLATE_Y=-DISH[1]/UNIT;
const PROFILE=[[0,.002],[.161,.002],[.161,.005],[.152,.013],[.137,.022],[.129,.022],
  [.113,.013],[.093,.009],[0,.009]];
interface Transfer {
  start:P; from:number; end:PlateFootprint; to:number; duration:number; elapsed:number;
}
type Target = { kind: 'knife' | 'dish' } | { kind: 'fruit'; piece: Piece };

interface Handoff {
  taking:boolean; elapsed:number; x:number; y:number; height:number;
  yaw:number; roll:number; pitch:number; fingers:number;
}
const SEATED=.205;
const mix=(a:number,b:number,t:number)=>a+(b-a)*t;
function ease(t:number):number {t=Math.max(0,Math.min(1,t));return t*t*(3-2*t);}
const turn=(a:number,b:number,t:number)=>a+t*Math.atan2(Math.sin(b-a),Math.cos(b-a));

export class KnifeBench {
  private tool = new THREE.Group();
  private grip = new THREE.Group();
  private wrist:THREE.Group;
  private sleeve=new Forearm('right');
  private socket:THREE.Object3D;
  private blade:KnifeBlade;
  private handoff:Handoff|null=null;
  handoffSound:'grip'|'rest'|null=null;
  // Seconds along the reversible reach while the prop is supported.
  // Only an airborne prop follows the hand.
  private approach:number|null=0;
  private padsTouching=false;
  private fingers=0;
  private pitch=0;
  private recoil=0;
  private recoilSpeed=0;
  private rest=REST;
  private followVelocity:P=[0,0];
  private sample=new THREE.Vector3();
  private handMeshes:THREE.Mesh[]=[];
  readonly fill=new THREE.SpotLight('#fff0d9',2.24,2.35,.70,.56,1.35);
  private dish = new THREE.Group();
  private glaze = new THREE.MeshStandardMaterial({vertexColors:true,roughness:.42,emissive:'#ffd087',emissiveIntensity:0});
  private dishTriangles:Float32Array;
  dishLanded=false;
  impactSurface:'wood'|'plate'|'fruit'='wood';
  private landingGlow=0;
  private inFlight=new Map<Piece,Transfer>();
  private settling=new Map<Piece,number>();
  private justSplit:Piece[]=[];
  private splitAt:P=[0,0];
  private cuttingYaw=0;
  private meshes = new Map<Piece, THREE.Mesh>();
  private targets = new Map<THREE.Object3D, Target>();
  private knifeModel: THREE.Group;
  private ready?: Promise<void>;
  private bodies?: FruitDynamics;
  private grabbed:Piece|null=null;
  private pressed:Piece|null=null;
  private hovered:Piece|null=null;
  blockedAim=false;
  private strike:P=[0,0];
  private strikeHeight=0;
  private probe=new THREE.Raycaster();
  private smoothedYaw=0;
  private smoothedBank=0;
  private handRoll=0;
  private position:P=[0,0];
  readonly press=new KnifePress();
  bank=-.16;
  sweeping=false;
  private scoopTarget:Piece|null=null;
  private collecting=false;
  private carried=new Map<Piece,{along:number;bottom:number;from:number;rise:number}>();
  private depositing=new Set<Piece>();
  drawSpeed=0;
  slideSpeed=0;
  private dishContactTime=new Map<Piece,number>();
  private strainPiece:Piece|null=null;
  // Static friction inside a cut resists a small sideways wobble. A deliberate
  // change of direction or wrist angle releases the edge.
  private groove:{x:number;y:number;yaw:number;bank:number}|null=null;
  private topPlane: THREE.Plane;
  private localHit = new THREE.Vector3();
  private lastBoard?: KitchenTile['board'];
  private revision = -1;
  held = false;
  yaw = Math.PI * .33;
  aim: P = [0, 0];
  readonly plated = new Set<Piece>();

  constructor(private station: THREE.Group) {
    const knife = this.knifeModel = buildVoxelKnife();
    this.blade=new KnifeBlade(knife);
    this.wrist=buildKnifeHand(knife);
    this.grip.add(knife,this.wrist);
    const socket=this.wrist.getObjectByName('wrist-socket');
    if(!socket) throw new Error('The knife hand has no wrist socket');
    this.socket=socket;
    this.wrist.traverse(part=>{
      if(part instanceof THREE.Mesh) {
        if(!part.geometry.boundingBox) part.geometry.computeBoundingBox();
        this.handMeshes.push(part);
      }
    });
    this.tool.add(this.grip);
    // A small light over the board resolves the moving shadow at fingertip scale.
    this.fill.position.set(-.32,BOARD_Y+1.04,.22);
    this.fill.target.position.set(0,BOARD_Y,0);
    this.fill.castShadow=true;
    this.fill.shadow.mapSize.set(512,512);
    this.fill.shadow.intensity=.67;
    this.fill.shadow.camera.near=.16;
    this.fill.shadow.normalBias=.0012;
    this.fill.shadow.bias=-.00013;
    this.fill.visible=false;
    this.station.add(this.tool,this.dish,this.sleeve,this.fill,this.fill.target);
    this.dish.position.set(DISH[0],BOARD_Y,DISH[1]);
    // Use the same faceted, concave profile for the ceramic and its contact surface.
    const profile=PROFILE.map(([r,h])=>new THREE.Vector2(r,h));
    const lathe=new THREE.LatheGeometry(profile,24);
    const saucer=lathe.toNonIndexed();lathe.dispose();
    const vertices=saucer.getAttribute('position');
    const colors:number[]=[];
    this.dishTriangles=new Float32Array(vertices.count*3);
    for(let i=0;i<vertices.count;i++) {
      const v=new THREE.Vector3().fromBufferAttribute(vertices,i);
      this.dishTriangles.set([v.x/UNIT,-v.z/UNIT,v.y/UNIT],i*3);
      const glaze=new THREE.Color(v.y>.021?'#849888':v.y>.012?'#ede0c8':'#e0dfc8');
      colors.push(glaze.r,glaze.g,glaze.b);
    }
    saucer.setAttribute('color',new THREE.Float32BufferAttribute(colors,3));
    const ceramic=new THREE.Mesh(saucer,this.glaze);
    ceramic.castShadow=ceramic.receiveShadow=true;this.dish.add(ceramic);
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

  private pointerHit(ray: THREE.Raycaster): THREE.Intersection | undefined {
    this.station.updateMatrixWorld(true);
    const roots:THREE.Object3D[]=[this.dish];
    for(const [p,m] of this.meshes) if(!this.inFlight.has(p)) roots.push(m);
    if (!this.held) roots.push(this.knifeModel);
    return ray.intersectObjects(roots,true)[0];
  }

  target(ray: THREE.Raycaster): Target | undefined {
    const hit=this.pointerHit(ray);
    if(!hit) return;
    for (let obj: THREE.Object3D | null = hit.object; obj; obj=obj.parent) {
      const result=this.targets.get(obj);
      if(result?.kind==='knife' && this.knifeModel.worldToLocal(hit.point.clone()).z < .011) return;
      if(result) return result;
    }
    return undefined;
  }

  // Aim at the visible surface. Projecting the cursor onto bare wood puts the
  // edge behind a raised chunk in this oblique camera view.
  aimBlade(ray:THREE.Raycaster, boardPoint:P,checkPath=false):Piece|null {
    this.hovered=null;
    this.blockedAim=false;
    const hit=this.sweeping?undefined:this.pointerHit(ray);
    const target=hit && this.targets.get(hit.object);
    if (!hit || target?.kind!=='fruit' || this.plated.has(target.piece) || this.aboveDish([target.piece.x,target.piece.y])) {
      this.aimAt(boardPoint);
      return null;
    }
    const x=(hit.point.x-this.worldX)/UNIT,y=(this.worldZ-hit.point.z)/UNIT;
    // A side-face tap lands exactly on a silhouette in the top-down probe.
    // Place the belly a couple of millimetres inside the picked surface.
    const dx=target.piece.x-x,dy=target.piece.y-y;
    const inset=Math.min(.08,.035/Math.max(.001,Math.hypot(dx,dy)));
    const at:P=[x+dx*inset,y+dy*inset];
    if(checkPath && target.piece.cuts && !this.sweeping) {
      // From this oblique camera a chunk's side may be visible under its neighbour.
      // Choose the nearest open path on that same chunk for the physical blade.
      const mesh=this.meshes.get(target.piece)!;
      const obstacles=[this.dish,...this.meshes.values()];
      const accessible=(x:number,y:number)=>{
        this.probe.ray.origin.set(this.worldX+x*UNIT,BOARD_Y+.65,this.worldZ-y*UNIT);
        this.probe.ray.direction.set(0,-1,0);
        return this.probe.intersectObjects(obstacles,true)[0]?.object===mesh;
      };
      if(!accessible(at[0],at[1])) {
        const toward=Math.atan2(dy,dx);
        let open=false;
        for(const radius of [.075,.18,.32,.50,.70]) {
          for(const eighth of [0,1,-1,2,-2,3,-3,4]) {
            const angle=toward+eighth*Math.PI/4;
            const px=at[0]+radius*Math.cos(angle),py=at[1]+radius*Math.sin(angle);
            if(accessible(px,py)) {at[0]=px;at[1]=py;open=true;break;}
          }
          if(open) break;
        }
        if(!open) {this.blockedAim=true;this.aimAt(at);return null;}
      }
    }
    this.aimAt(at);
    if(canDice(target.piece)) this.hovered=target.piece;
    return target.piece;
  }

  private transfer(taking:boolean):Handoff {
    // A constrained body can trail the pointer goal. Start a new movement
    // at the last rendered transform, including any lift from contacts.
    const {x,y,z}=this.tool.position;
    const height=y-BOARD_Y-this.blade.support(this.pitch,this.handRoll);
    return {taking,elapsed:0,x:x/UNIT,y:-z/UNIT,height,
      yaw:this.smoothedYaw,roll:this.handRoll,pitch:this.pitch,fingers:this.fingers};
  }

  private findRest() {
    // Reserve the footprint of both the flat blade and the handle. Prefer
    // the familiar spot, then move along the right side of the board.
    const fruit=Array.from(this.meshes.values(),m=>new THREE.Box3().setFromObject(m));
    let best=REST,lowest=Infinity;
    for(const candidate of [REST,{x:3.85,y:0,yaw:.015},{x:3.57,y:-.23,yaw:-.14},
      {x:3.74,y:1.05,yaw:.04},{x:2.79,y:.82,yaw:.14},{x:2.1,y:.12,yaw:0}]) {
      const {x,y,yaw}=candidate;
      const c=Math.cos(yaw),s=Math.sin(yaw);
      let lift=.001;
      for(let i=0;i<16;i++) {
        const z=-.15+i*.028;
        const px=this.worldX+x*UNIT+s*z-c*.033, pz=this.worldZ-y*UNIT+c*z+s*.033;
        for(const b of fruit) if(px>b.min.x-.039 && px<b.max.x+.039 && pz>b.min.z-.039 && pz<b.max.z+.039)
          lift=Math.max(lift,b.max.y-BOARD_Y+.002);
      }
      if(lift<lowest) {best={x,y,yaw,lift};lowest=lift;}
      if(lift===.001) break;
    }
    return best;
  }

  private steelPose() {
    const t=this.tool.position;
    return {x:t.x/UNIT,y:-t.z/UNIT,z:(t.y-BOARD_Y)/UNIT,
      yaw:this.smoothedYaw,pitch:this.pitch,roll:this.handRoll};
  }

  rack(animated=false):void {
    if(animated && !this.held) return;
    this.groove=null;
    if(this.sweeping) this.switchFace();
    this.bodies?.moveSteel(null);this.justSplit=[];
    if(this.approach===null || !this.meshes.size) this.rest=this.findRest();
    this.handoff=animated && this.held?this.transfer(false):null;
    this.held=false;this.pressed=null;this.grabbed=null;
    this.hovered=null;this.recoil=this.recoilSpeed=0;
    if(this.handoff) return;
    this.approach=0;
    this.padsTouching=false;
    this.position=[this.rest.x,this.rest.y];this.aim=[...this.position];
    this.smoothedYaw=this.rest.yaw;this.handRoll=Math.PI/2;this.pitch=this.blade.restingPitch;
    this.placeTool(this.rest.lift);
    this.bodies?.restSteel(this.steelPose());
    this.poseHand(0,0);
  }

  takeKnife():void {
    if(this.held) return;
    this.press.impact=0;
    this.handoff=this.transfer(true);
    this.held=true;this.aim=[...this.position];this.followVelocity=[0,0];
    this.press.releaseSkin();this.strainPiece=null;this.press.velocity=0;this.press.compression=0;
  }

  switchFace():void {
    this.endSweep();
    this.sweeping=!this.sweeping;
    if(this.sweeping) {
      this.cuttingYaw=this.yaw;
      // Present the face across the board with the handle to the right.
      // Aiming straight at the dish forces the forearm back over the food.
      this.yaw=Math.PI*.56;
    } else this.yaw=this.cuttingYaw;
    this.press.releaseSkin();
  }

  beginSweep(ray:THREE.Raycaster,point:P):void {
    this.endSweep();
    this.collecting=true;
    const target=this.target(ray);
    if(target?.kind!=='fruit' || !target.piece.cuts || this.plated.has(target.piece)) {
      this.aimAt(point);return;
    }
    // Let a drag that starts on the fruit put the face behind it. Starting on
    // clear wood leaves the player's exact placement and wrist angle alone.
    const {x,y}=target.piece;
    this.scoopTarget=target.piece;
    // Approach along the actual face normal. Keep the player's wrist angle
    // (including right-drag / two-finger adjustments) across pickups.
    this.aimAt([x-Math.cos(this.yaw)*.43,y-Math.sin(this.yaw)*.43]);
  }

  get scooped() {return this.carried.size;}

  // The spring target can arrive several frames before the constrained
  // rigid body, especially on a fast diagonal sweep across other pieces.
  sweepArrived(point:P):boolean {
    const steel=this.bodies?.steelPosition();
    return !!steel && this.distanceTo(point)<.16 && Math.hypot(steel.x-point[0],steel.y-point[1])<.30;
  }

  endSweep():void {
    this.collecting=false;
    this.scoopTarget=null;
    for(const p of this.carried.keys()) {
      const dx=PLATE_X-p.x,dy=PLATE_Y-p.y;
      const over=this.aboveDish([p.x,p.y]);
      if(over) this.settling.set(p,.85);
      this.depositing.add(p);
      this.bodies?.release(p,over ? dx*1.65 : 0,over ? dy*1.65 : 0);
    }
    this.carried.clear();
  }

  private scoop(dt:number,contacts:Set<Piece>):void {
    if(!this.bodies || !this.collecting || this.press.height>.48) return;
    const edge=this.steelPose(),nx=Math.cos(edge.yaw),ny=Math.sin(edge.yaw);
    const load=(p:Piece)=>{
      if(!p.cuts || this.plated.has(p) || this.carried.has(p) || this.depositing.has(p)) return;
      const t=this.bodies!.transform(p);
      if(!t) return;
      const dx=t.x-edge.x,dy=t.y-edge.y,along=dx*ny-dy*nx;
      const front=dx*nx+dy*ny;
      if(front<-.52 || front>.75 || Math.abs(along)>1.12) return;
      const mesh=this.meshes.get(p)!;
      const box=new THREE.Box3().setFromObject(mesh);
      const bottom=t.z-(box.min.y-BOARD_Y)/UNIT;
      if(t.z-bottom>edge.z+.31) return;
      for(const held of this.carried.values()) if(Math.abs(held.along-along)<.74) return;
      this.carried.set(p,{along,bottom,from:t.z,rise:0});
      if(p===this.scoopTarget) this.scoopTarget=null;
    };
    if(this.scoopTarget) load(this.scoopTarget);
    for(const p of contacts) load(p);
    for(const [p,rest] of this.carried) {
      rest.rise=Math.min(1,rest.rise+dt*9);
      const t=ease(rest.rise);
      const back=mix(-.45,.32,t);
      const top=edge.z+.085+Math.cos(edge.roll)*.32+rest.bottom;
      this.bodies.carry(p,edge.x+ny*rest.along-nx*back,edge.y-nx*rest.along-ny*back,mix(rest.from,top,t));
    }
  }

  // Height is clearance above the wood, measured at the lowest oriented vertex.
  private placeTool(clearance:number):void {
    this.tool.rotation.y=this.smoothedYaw;this.grip.rotation.set(this.pitch,0,this.handRoll);
    this.tool.position.set(this.position[0]*UNIT,BOARD_Y+this.blade.support(this.pitch,this.handRoll)+clearance,-this.position[1]*UNIT);
    this.tool.updateMatrixWorld(true);
  }

  private poseHand(reach:number,fingers:number):void {
    this.fingers=fingers;
    this.wrist.visible=this.sleeve.visible=reach>.001;
    if(!this.wrist.visible) return;
    const base=this.knifeModel.position;
    // Seat the palm on the side of the grip. This brings the pads onto
    // the opposite face without stretching the finger bones.
    const handleY=GRIP_CENTER, roll=-GRIP_ANGLE;
    this.wrist.rotation.z=roll;
    this.sample.set(base.x+handleY*Math.sin(roll),base.y+handleY*(1-Math.cos(roll)),base.z)
      .applyMatrix4(this.grip.matrixWorld);
    // The hand arrives from the near edge of the counter while the knife is still resting.
    const away=1-reach;
    // Complete the lateral reach before the pads descend around the grip.
    const across=away*away*(2-away);
    this.sample.x+=across*.36;
    this.sample.y+=away*(.105+.22*reach);
    this.sample.z+=across*.52;
    this.grip.worldToLocal(this.sample);
    this.wrist.position.set(this.sample.x,this.sample.y,this.sample.z);
    poseKnifeHand(this.wrist,fingers);
    this.wrist.updateMatrixWorld(true);
    this.sleeve.alignCuff(this.socket);
  }

  private handLift():number {
    let floor=BOARD_Y+.001;
    const board=floor;
    for(const mesh of this.handMeshes) {
      const e=mesh.matrixWorld.elements, bounds=mesh.geometry.boundingBox!;
      const a=e[1],b=e[5],c=e[9],y=e[13];
      const min=y+a*(a<0?bounds.max.x:bounds.min.x)+b*(b<0?bounds.max.y:bounds.min.y)+c*(c<0?bounds.max.z:bounds.min.z);
      if(min>=floor) continue;
      // Check the animated vertices only if the bounds cross the wood.
      const pos=mesh.geometry.getAttribute('position');
      for(let i=0;i<pos.count;i++) floor=Math.min(floor,y+a*pos.getX(i)+b*pos.getY(i)+c*pos.getZ(i));
    }
    return board-floor;
  }

  private handOver(dt:number,h:Handoff):void {
    if(dt<=0) return;
    if(this.approach!==null) {
      // Both directions follow the same path. A cancelled reach or a
      // second pickup can reverse on any frame without a fresh wind-up.
      if(!h.taking || this.approach<SEATED) {
        const phase=Math.max(0,Math.min(SEATED,this.approach+(h.taking?dt:-dt)));
        this.poseHand(ease(phase/.165),PINCH*ease((phase-.09)/(SEATED-.09)));
        if(this.wrist.visible) this.sleeve.pose(this.socket,this.meshes.values());
        if(phase===SEATED && h.taking) {
          if(!hasGripContact(this.wrist,this.knifeModel,this.sample)) return;
          if(!this.padsTouching) this.handoffSound='grip';
          this.padsTouching=true;
          h.fingers=this.fingers;
        } else if(!h.taking && this.padsTouching) {
          // A reversal while the pads are still touching is one contact.
          this.padsTouching=this.wrist.visible && hasGripContact(this.wrist,this.knifeModel,this.sample);
        }
        this.approach=phase;
        if(!h.taking && !phase) {
          this.handoff=null;
          this.aim=[...this.position];
        }
        return;
      }
      // Keep the static collider through the actual frame of contact.
      this.bodies?.restSteel(null);
      this.approach=null;
    }
    h.elapsed+=dt;
    const destination:P=h.taking?this.aim:[this.rest.x,this.rest.y];
    // Reversing just after lift-off should only put back the distance
    // already travelled. Avoid a full return arc for a millimetre of lift.
    const span=Math.hypot((h.x-this.rest.x)*UNIT,(h.y-this.rest.y)*UNIT,
      h.height-this.rest.lift,.08*(h.roll-Math.PI/2));
    const arc=Math.min(1,span/.14);
    const travel=ease(h.elapsed/(h.taking?.225:mix(.08,.30,arc)));
    this.position=[mix(h.x,destination[0],travel),mix(h.y,destination[1],travel)];
    this.smoothedYaw=turn(h.yaw,h.taking?this.yaw:this.rest.yaw,travel);
    this.handRoll=mix(h.roll,h.taking?this.bank:Math.PI/2,travel);
    this.pitch=mix(h.pitch,h.taking?.21:this.blade.restingPitch,travel);
    const height=mix(h.height,h.taking?this.press.raised*UNIT:this.rest.lift,travel)+Math.sin(travel*Math.PI)*(h.taking?.042:.094*arc);
    this.placeTool(height);
    // Start from the current curl, even when reversing in mid-air.
    const curl=h.taking?ease((travel-.025)/.38):ease((travel-.60)/.40);
    this.poseHand(1,mix(h.fingers,h.taking?.90:PINCH,curl));
    const lift=this.handLift();
    if(lift>0) {
      this.tool.position.y+=lift;
      this.tool.updateMatrixWorld(true);
    }
    this.sleeve.pose(this.socket,this.meshes.values());
    this.press.height=(height+lift)/UNIT;
    if(travel>=1) {
      if(h.taking) {
        this.handoff=null;
        this.smoothedBank=this.bank;
      } else {
        // Touch down with the pads still opposed. Opening starts next frame.
        this.approach=SEATED;
        this.bodies?.restSteel(this.steelPose());
        this.handoffSound='rest';
      }
    }
  }

  prepare():Promise<void> {
    if(this.ready) return this.ready;
    const hull=new Float32Array(this.blade.steel.flatMap(p=>[p.x/UNIT,-p.z/UNIT,p.y/UNIT]));
    return this.ready??=createFruitDynamics({x:DISH[0]/UNIT,y:-DISH[1]/UNIT,triangles:this.dishTriangles},hull).then(world=>{
      this.bodies=world;
      if(this.approach!==null) world.restSteel(this.steelPose());
      this.revision=-1;
    }).catch(error=>{this.ready=undefined;throw error;});
  }

  aimAt(p:P):void {
    this.aim=[Math.max(-4.9,Math.min(4.9,p[0])),Math.max(-4.6,Math.min(4.6,p[1]))];
  }

  distanceTo(point:P):number { return Math.hypot(this.position[0]-point[0],this.position[1]-point[1]); }
  get readyToLower():boolean {
    return !this.handoff && this.distanceTo(this.aim)<.18 && this.press.height>this.press.raised*.85;
  }

  get piercedFruit() {
    if(!this.press.cutThrough || !this.pressed || !canDice(this.pressed)) return null;
    const contact=new THREE.Vector3(this.worldX+this.strike[0]*UNIT,
      this.strikeHeight,this.worldZ-this.strike[1]*UNIT);
    return {piece:this.pressed,point:this.strike,contact};
  }

  updateHand(dt:number,pressure:number,prepOf:(p:Piece)=>PrepStyle,aimed:Piece|null,quickChop=false):void {
    this.handoffSound=null;
    if(this.handoff) {this.handOver(dt,this.handoff);return;}
    if (!this.held) { this.pressed=null; return; }
    const follow=1-Math.exp(-29*dt);
    const previous=this.position;
    let [aimX,aimY]=this.aim;
    if(this.groove) {
      const g=this.groove,nx=Math.cos(g.yaw),ny=Math.sin(g.yaw);
      const slip=(aimX-g.x)*nx+(aimY-g.y)*ny;
      if(!pressure || this.sweeping || Math.abs(slip)>.20 || Math.abs(Math.sin(this.yaw-g.yaw))>.045 || Math.abs(this.bank-g.bank)>.05) {
        this.groove=null;
      } else {aimX-=slip*nx;aimY-=slip*ny;}
    }
    const loaded=this.press.height<1.15 && pressure>0;
    const rate=loaded ? (this.sweeping?26:35) : 50,decay=Math.exp(-rate*dt);
    this.position=[aimX,aimY];
    for(let i=0;i<2;i++) {
      const gap=previous[i]-this.position[i], drive=this.followVelocity[i]+rate*gap;
      this.position[i]+=(gap+drive*dt)*decay;
      this.followVelocity[i]=(this.followVelocity[i]-rate*drive*dt)*decay;
    }
    // A grounded blade cannot jump straight across a pile on a single mouse event.
    const travel=Math.hypot(this.position[0]-previous[0],this.position[1]-previous[1]);
    const budget=dt*(this.sweeping?13:12);
    if(loaded && travel>budget) for(let i=0;i<2;i++) {
      this.position[i]=mix(previous[i],this.position[i],budget/travel);
      this.followVelocity[i]*=budget/travel;
    }
    this.smoothedYaw+=Math.atan2(Math.sin(this.yaw-this.smoothedYaw),Math.cos(this.yaw-this.smoothedYaw))*follow;
    this.smoothedBank+=(this.bank-this.smoothedBank)*follow;
    // At the wood the right wrist runs out of inward roll before the steel does.
    const inwardLimit=-.55-.30*Math.min(1,this.press.height/.8);
    const targetRoll=this.sweeping ? (this.scooped?1.51:1.28) : Math.max(inwardLimit,this.smoothedBank);
    this.handRoll+=(targetRoll-this.handRoll)*(1-Math.exp(-19*dt));
    const sine=Math.sin(this.smoothedYaw), cosine=Math.cos(this.smoothedYaw);
    const alongSpeed=this.followVelocity[0]*sine-this.followVelocity[1]*cosine;
    const swing=this.sweeping?-.045:mix(.21,-.085,pressure)+Math.max(-.065,Math.min(.065,alongSpeed*.007));
    // Let the wrist rebound around the planted edge on a board impact.
    const release=Math.exp(-27*dt),drive=this.recoilSpeed+27*this.recoil;
    this.recoil=(this.recoil+drive*dt)*release;
    this.recoilSpeed=(this.recoilSpeed-27*drive*dt)*release;
    this.pitch+=(swing+this.recoil-this.pitch)*(1-Math.exp(-(quickChop?23:16)*dt));
    this.placeTool(0);
    const tension=.88+pressure*.07+Math.min(.05,this.press.compression);
    this.poseHand(1,mix(this.fingers,tension,1-Math.exp(-22*dt)));
    const ceramic=this.dishClearance();
    const gripClearance=Math.max(ceramic,this.handLift());
    if(gripClearance>0) {this.tool.position.y+=gripClearance;this.tool.updateMatrixWorld(true);}
    this.pressed=null;
    let surface=0;
    if (pressure>0 && aimed && this.meshes.has(aimed) && !this.sweeping && !this.plated.has(aimed) && !this.aboveDish([aimed.x,aimed.y])) {
      const obstacles=[this.dish,...this.meshes.values()];
      this.probe.ray.direction.set(0,-1,0);
      for(const p of this.blade.probes) {
        this.sample.set(p.x,p.y,p.z).applyMatrix4(this.grip.matrixWorld);
        this.probe.ray.origin.set(this.sample.x,BOARD_Y+.65,this.sample.z);
        const hit=this.probe.intersectObjects(obstacles,true)[0];
        if(!hit || hit.object!==this.meshes.get(aimed) || hit.point.y<=this.sample.y) continue;
        surface=(hit.point.y-this.sample.y)/UNIT;
        this.strike=[(hit.point.x-this.worldX)/UNIT,(this.worldZ-hit.point.z)/UNIT];
        this.strikeHeight=hit.point.y;
        this.pressed=aimed;
        break;
      }
    }
    const dx=this.position[0]-previous[0],dy=this.position[1]-previous[1];
    const along=dx*sine-dy*cosine;
    this.drawSpeed=Math.abs(along)/Math.max(1e-4,dt);
    this.slideSpeed=Math.hypot(dx,dy)/Math.max(1e-4,dt);
    if (this.strainPiece!==this.pressed || this.press.height>surface+.035) this.press.releaseSkin();
    this.strainPiece=this.pressed;
    const toughness=this.pressed?(this.pressed.cuts ? .28 : peelResistance[prepOf(this.pressed)]):1;
    this.press.step(dt,pressure,surface,toughness,this.drawSpeed,quickChop);
    this.impactSurface=ceramic>0?'plate':'wood';
    if(this.press.impact && !this.sweeping) this.recoilSpeed=-Math.min(6,this.press.impact*1.5);
    if (this.pressed && this.press.height<surface && pressure>0) {
      if (!this.groove && this.distanceTo(this.aim)<.12) {
        this.groove={x:this.position[0],y:this.position[1],yaw:this.smoothedYaw,bank:this.smoothedBank};
      }
      const sideways=(this.position[0]-previous[0])*cosine+(this.position[1]-previous[1])*sine;
      if(Math.abs(sideways)>.0001) this.bodies?.nudge(this.pressed,cosine,sine,sideways,this.press.height);
    }
    const lag=this.scooped && this.bodies?.steelPosition();
    const trailing=lag ? Math.hypot(lag.x-this.position[0],lag.y-this.position[1]) : 0;
    const lift=this.scooped ? .18+.30*ease((this.slideSpeed-1)/5)+.54*ease((trailing-.24)/.67) : .025;
    const height=(this.press.height+(this.sweeping?lift:0))*UNIT;
    this.tool.position.y+=height;this.tool.updateMatrixWorld(true);
    if(this.justSplit.length && (this.press.height>1.9 || this.sweeping || this.distanceTo(this.splitAt)>.28)) this.justSplit=[];
    if(this.press.height<this.press.raised*.99 || pressure) {
      const exempt=[...this.justSplit];
      if(this.scoopTarget) exempt.push(this.scoopTarget);
      for(const p of this.depositing) exempt.push(p);
      if(aimed && canDice(aimed) && !this.sweeping) exempt.push(aimed);
      this.bodies?.moveSteel(this.steelPose(),exempt);
    } else {
      this.depositing.clear();
      this.bodies?.moveSteel(null);
    }

  }

  baked(p:Piece):Piece { return this.bodies?.baked(p)??p; }
  holdPiece(p:Piece|null):void { this.grabbed=p;this.revision=-1; }

  split(parts:Piece[],speed:number):void {
    this.justSplit=parts;
    this.splitAt=this.position;
    this.bodies?.scatter(parts,this.smoothedYaw-Math.PI/2,speed);
    this.pressed=null;this.hovered=null;
  }

  // Project the actual edge and both sides of the prop onto the same ceramic
  // profile that Bullet uses. The whole wrist rides up the rim with the steel.
  private dishClearance():number {
    if(Math.hypot(this.position[0]-PLATE_X,this.position[1]-PLATE_Y)>4.6) return 0;
    let lift=0;
    for(const points of [this.blade.probes,this.blade.steel]) for(const v of points) {
      const s=this.sample.set(v.x,v.y,v.z).applyMatrix4(this.grip.matrixWorld);
      const r=Math.hypot(s.x-this.worldX-DISH[0],s.z-this.worldZ-DISH[1]);
      if(r>PROFILE[2][0]) continue;
      for(let i=3;i<PROFILE.length;i++) {
        const [a,h]=PROFILE[i-1], [b,k]=PROFILE[i];
        if(r<b) continue;
        lift=Math.max(lift,BOARD_Y+mix(h,k,(a-r)/(a-b))-s.y);
        break;
      }
    }
    return lift;
  }

  advanceBodies(dt:number):void {
    if (!this.bodies) return;
    for(const [piece,flight] of this.inFlight) {
      const {start,from,end,to,duration}=flight;
      const t=Math.min(1,(flight.elapsed+=dt)/duration);
      piece.x=mix(start[0],PLATE_X+end.x,ease(t));
      piece.y=mix(start[1],PLATE_Y+end.y,ease(t));
      piece.originZ=mix(from,to,ease(t))+Math.sin(Math.PI*t)*duration*2.65;
      const mesh=this.meshes.get(piece)!;
      mesh.position.set(piece.x*UNIT,BOARD_Y+piece.originZ*UNIT,-piece.y*UNIT);
      if(t>=1) {
        this.inFlight.delete(piece);
        this.settling.set(piece,.8);
        this.syncBodies();
        this.bodies.wake(piece);
      }
    }
    this.bodies.setPlated(this.plated);
    this.bodies.step(dt);
    this.dishLanded=false;
    const contacts=this.bodies.contacts();
    if(this.held && !this.handoff) {
      // The mouse drives a goal. When fruit pushes back the wrist, fingers,
      // and prop must be drawn at the constrained body, not at the goal.
      const steel=this.bodies.steelPosition();
      if(steel) {
        const height=BOARD_Y+steel.z*UNIT;
        if(height>this.tool.position.y+.005 && contacts.swept.size) this.impactSurface='fruit';
        const floor=this.tool.position.y-this.press.height*UNIT;
        this.tool.position.set(steel.x*UNIT,Math.max(floor,height),-steel.y*UNIT);
        this.tool.updateMatrixWorld(true);
      }
      this.scoop(dt,contacts.swept);
      this.sleeve.pose(this.socket,this.meshes.values());
    }
    this.landingGlow*=Math.exp(-10*dt);
    const over=this.grabbed?.cuts && this.aboveDish([this.grabbed.x,this.grabbed.y]);
    const hint=over || this.inFlight.size || this.scooped && this.aboveDish(this.position) ? .24 : (this.grabbed?.cuts || this.sweeping) ? .095 : 0;
    this.glaze.emissiveIntensity=mix(this.glaze.emissiveIntensity,hint+this.landingGlow,1-Math.exp(-26*dt));
    const c=Math.SQRT1_2;
    for (const [piece,mesh] of this.meshes) {
      const t=this.bodies.transform(piece);
      if (!t) continue;
      const strain=piece===this.pressed ? this.press.compression : 0;
      // The lit face is the piece the next press can actually pick out.
      if(mesh.material instanceof THREE.MeshStandardMaterial) {
        const selected=this.held && !this.sweeping && !this.plated.has(piece) && piece===this.hovered;
        const light=selected ? .105+strain*.45 : 0;
        mesh.material.emissiveIntensity=mix(mesh.material.emissiveIntensity,light,1-Math.exp(-28*dt));
      }
      // Compose the Bullet orientation with the board's Z-up to Three Y-up rotation.
      mesh.quaternion.set(c*(t.qx-t.qw),c*(t.qy+t.qz),c*(t.qz-t.qy),c*(t.qw+t.qx));
      mesh.scale.set(UNIT*(1+strain*.45),UNIT*(1+strain*.45),UNIT*(1-strain));
      mesh.position.set(t.x*UNIT,BOARD_Y+t.z*UNIT*(1-strain),-t.y*UNIT);
      piece.x=t.x;piece.y=t.y;
      const distance=Math.hypot(t.x-PLATE_X,t.y-PLATE_Y);
      const supported=piece.cuts>0 && distance<1.67 && contacts.onDish.has(piece);
      const dwell=supported?(this.dishContactTime.get(piece)??0)+dt:0;
      if (dwell) this.dishContactTime.set(piece,dwell);
      else this.dishContactTime.delete(piece);
      if (dwell>.065 && !this.plated.has(piece)) {
        this.plated.add(piece);
        this.landingGlow=.25;
        this.dishLanded=true;
      }
      if (distance>1.8 && !contacts.onDish.has(piece)) this.plated.delete(piece);
      const wait=this.settling.get(piece);
      if(wait!==undefined) {
        if(this.plated.has(piece) || wait<=dt) this.settling.delete(piece);
        else this.settling.set(piece,wait-dt);
      }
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
    return Math.hypot(p[0]-PLATE_X,p[1]-PLATE_Y)<1.79;
  }

  get plating():boolean {return this.inFlight.size>0 || this.settling.size>0;}
  drop(piece:Piece,vx:number,vy:number):void {this.bodies?.release(piece,vx,vy);}

  putOnDish(piece:Piece,atPointer:boolean):void {
    const bounds=this.meshes.get(piece)?.geometry.boundingBox;
    if (!bounds) return;
    const occupied=Array.from(this.inFlight.values(),f=>f.end);
    for(const [other,m] of this.meshes) {
      if(other===piece || this.inFlight.has(other) || !this.aboveDish([other.x,other.y])) continue;
      const box=new THREE.Box3().setFromObject(m);
      occupied.push({x:other.x-PLATE_X,y:other.y-PLATE_Y,top:(box.max.y-BOARD_Y)/UNIT,
        halfX:(box.max.x-box.min.x)/(2*UNIT),halfY:(box.max.z-box.min.z)/(2*UNIT)});
    }
    const halfX=(bounds.max.x-bounds.min.x)/2,halfY=(bounds.max.y-bounds.min.y)/2;
    const preferred:P=atPointer?[piece.x-PLATE_X,piece.y-PLATE_Y]:[0,0];
    const [x,y]=plateLanding(preferred,halfX,halfY,occupied);
    let surface=.25;
    for(const o of occupied) {
      if(Math.abs(o.x-x)<halfX+o.halfX+.025 && Math.abs(o.y-y)<halfY+o.halfY+.025) surface=Math.max(surface,o.top);
    }
    const to=surface+.07-bounds.min.z;
    const travel=Math.hypot(piece.x-x-PLATE_X,piece.y-y-PLATE_Y);
    this.inFlight.set(piece,{start:[piece.x,piece.y],from:piece.originZ??-bounds.min.z,
      end:{x,y,halfX,halfY,top:to+bounds.max.z},to,duration:Math.min(.34,.10+travel*.045),elapsed:0});
  }

  private syncBodies():void {
    const excluded=new Set(this.inFlight.keys());
    if(this.grabbed) excluded.add(this.grabbed);
    this.bodies?.sync(this.lastBoard?.pieces??[],excluded);
  }

  placeMeshes(tile:KitchenTile,force=false):void {
    const board=tile.board;
    if(!force && board===this.lastBoard && (board?.revision??0)===this.revision) return;
    this.lastBoard=board;this.revision=board?.revision??0;
    const pieces=board?.pieces??[];
    const present=new Set(pieces);
    for(const [p,m] of this.meshes) if(!present.has(p)) {
      this.station.remove(m);releaseCuts(m);this.targets.delete(m);this.meshes.delete(p);this.plated.delete(p);
      this.inFlight.delete(p);this.settling.delete(p);this.dishContactTime.delete(p);
    }
    this.syncBodies();
    for(const p of pieces) {
      let m=this.meshes.get(p);
      if(!m) {
        m=cutMesh(p);m.castShadow=m.receiveShadow=true;
        if(m.material instanceof THREE.MeshStandardMaterial) {
          m.material.emissive.set('#ffca80');
          m.material.emissiveIntensity=0;
        }
        m.geometry.computeBoundingBox();
        this.meshes.set(p,m);this.targets.set(m,{kind:'fruit',piece:p});this.station.add(m);
      }
      const bounds=m.geometry.boundingBox!;
      m.rotation.set(-Math.PI/2,0,0);m.scale.setScalar(UNIT);
      m.position.set(p.x*UNIT,BOARD_Y+UNIT*(p.originZ??-bounds.min.z),-p.y*UNIT);
    }
  }
}
