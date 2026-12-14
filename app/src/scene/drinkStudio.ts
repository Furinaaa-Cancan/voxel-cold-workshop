import * as THREE from 'three';
import { RinseStation } from './rinseStation.js';
import { PourTable } from './pourTable.js';
import { BasePitcher } from './basePitcher.js';
import { TransferPlate } from './transferPlate.js';
import type { BaseLiquidId } from '../types.js';
import type { DrinkFlow, DrinkStage } from '../game/drinkFlow.js';
import type { Piece } from '../game/fruitCuts.js';
import type { KitchenTile } from '../game/kitchenSim.js';
export class DrinkStudio extends THREE.Group {
  readonly sink=new RinseStation();
  readonly serving=new PourTable();
  private readonly tray=new TransferPlate();
  readonly keyLight=new THREE.PointLight('#ffeccf',0,3.3,1.4);
  private readonly bottle=new BasePitcher();
  pouring?:BaseLiquidId;
  baseLevel=0;
  private stage:DrinkStage|null=null;
  private lift=0;
  private lean=0;
  private jarX=0;
  private jarZ=0;
  private activeJar?:KitchenTile;
  private fruitSlot=-1;
  private angle=.24;
  private height=.58;
  private orbitTarget?:{angle:number;height:number};
  constructor() {
    super();
    this.add(this.sink,this.serving,this.tray,this.bottle);
    this.focus(null);
  }

  focus(flow:DrinkFlow|null) {
    this.visible=!!flow;
    this.pouring=flow?.stage==='milk'?flow.pitcher:undefined;
    this.baseLevel=flow?.stage==='milk' ? flow.baseAmount : 0;
    if(this.pouring) this.bottle.reset(this.baseLevel);
    if(flow && this.stage===null && (flow.stage==='pour' || flow.stage==='finish')) this.serving.settle(flow.fill);
    this.stage=flow?.stage??null;
    this.activeJar=flow?.jar;
    this.lean=0;
    this.orbitTarget=undefined;
    if(this.stage==='finish') {this.angle=.24;this.height=.58;}
    this.fruitSlot=-1;
    this.serving.visible=this.stage==='pour'||this.stage==='finish';
    this.sink.visible=this.stage==='rinse';
    this.tray.visible=this.stage==='load';
    this.bottle.visible=!!this.pouring;
    // Keep the same light types across shots. Changing the light counts
    // recompiles every visible material on the first frame of a gesture.
    this.keyLight.intensity=(!flow || this.stage==='cut') ? 0 : this.pouring ? .39 : this.loading ? .76 : 1.6;
    this.sink.light.intensity=this.rinsing?2.2:0;
    this.sink.light.shadow.autoUpdate=this.rinsing;
    if(!flow) return;
    const pos=(tile:KitchenTile)=>[tile.x+.5-flow.game.width/2,tile.z+.5-flow.game.height/2];
    const [sx,sz]=pos(flow.sink),[px,pz]=pos(flow.pass);
    [this.jarX,this.jarZ]=pos(flow.jar);
    this.sink.position.set(sx,0,sz);
    this.sink.light.position.set(sx-.44,1.89,sz+.54);
    this.sink.light.target.position.set(sx,.94,sz+.035);
    this.serving.position.set(px,.955,pz);
    this.bottle.position.set(this.jarX,0,this.jarZ);
    this.tray.position.set(this.jarX,0,this.jarZ);
    const held=flow.game.chef.holding;
    if(this.stage==='load' && held?.kind==='chopped_fruit') {
      this.lift=0;
      this.tray.load(held.pieces,flow.jar.blender!.pieces);
    }
  }

  select(slot:number) {this.fruitSlot=slot; }
  get orbiting() {return !!this.orbitTarget;}
  orbit(dx:number,dy:number) {
    // Stay on the open side of the counter, above its lip and below the lamps.
    const goal=this.orbitTarget??={angle:this.angle,height:this.height};
    goal.angle=Math.max(-.86,Math.min(.86,goal.angle+dx*2.6));
    goal.height=Math.max(.29,Math.min(1.15,goal.height+dy*1.75));
  }
  animate(flow:DrinkFlow,dt:number,pressed:boolean,x:number,y:number,plate:number) {
    // Ease the angles on the serving shot's sphere. The cover and the live
    // view both use the displayed pose, even if the drag just ended.
    if(this.orbitTarget) {
      const k=1-Math.exp(-14*dt);
      this.angle+=(this.orbitTarget.angle-this.angle)*k;
      this.height+=(this.orbitTarget.height-this.height)*k;
    }
    const forward=flow.stage==='pour' ? flow.tilt : flow.stage==='milk' ? flow.baseTilt : pressed?1:0;
    this.lean+=(forward-this.lean)*(1-Math.exp(-7*dt));
    if(flow.stage==='rinse') this.sink.pose((flow.sink.rinseTimer??0)/1.3,pressed,x,y,dt);
    if(flow.stage==='load') {
      this.tray.pose(plate);
      this.lift=this.tray.lift;
    }
    if(this.serving.visible && flow.mix) this.serving.pose(flow.mix,flow.fill,flow.tilt,dt);
    if(this.pouring) {
      const amount=flow.jar.blender!.fruits.reduce((sum,f)=>sum+f.parts,0);
      this.bottle.pose(this.pouring,flow.baseTilt,flow.baseAmount,dt,1.3,y,.18+Math.min(.08,amount*.06));
      this.baseLevel=this.bottle.level;
    }
  }

  get addingBase() {return this.visible && this.bottle.visible;}
  get atBlender() {return this.loading || this.addingBase || this.stage==='blend';}
  get milkImpact() {return this.bottle.impact;}
  get splashX() {return this.bottle.impactX;}
  get lidClosure() {
    if(this.loading) return 0;
    return this.addingBase ? Math.min(1,Math.max(0,(this.bottle.stowing-.36)/.6)) : 1;
  }
  get landings() {return this.loading?this.tray.landings:0;}
  takeContents(pieces:Piece[]) {return this.tray.takeContents(pieces);}
  usesJar(tile:KitchenTile) {return this.activeJar===tile;}
  get rinsing() {return this.stage==='rinse';}
  get loading() {return this.stage==='load';}
  get servingDrink() {return this.serving.visible && this.visible;}
  get slot() {return this.fruitSlot;}
  // Aim in world space at the actual counters, preserving the street lighting.
  camera(aspect:number,pos:THREE.Vector3,target:THREE.Vector3):number {
    const shot=(x:number,y:number,z:number,dx:number,dy:number,dz:number,width:number)=>{
      const f=Math.max(1,width/aspect);
      target.set(x,y,z);pos.set(x+dx*f,y+dy*f,z+dz*f);
      this.keyLight.position.set(x-(this.pouring?.12:.45),y+1.08,z+(this.pouring?1.16:.65));
    };
    switch(this.stage) {
      case 'fruit':
      case 'base': {
        const fruit=this.stage==='fruit';
        const x=fruit?-3:3;
        if(this.fruitSlot>=0) shot(x+this.fruitSlot-1.5,fruit?1.52:1.32,-3,.15,.62,1.77,1.05);
        else {
          // Back away vertically on narrow screens so the front island never
          // obscures the fruit labels. The four crates fit edge to edge.
          const d=Math.max(1,1.43/aspect);
          shot(x,1.23,-3,0,2.06*d,4.16*d,0);
        }
        break;
      }
      case 'rinse': shot(this.sink.position.x,1.065,this.sink.position.z+.015,.39,.595,.895,.86);break;
      // The left wrist rises before it reaches across. Keep the horizontal
      // frame still so the grip stays in view throughout a reversible lift.
      case 'load': shot(this.jarX-.14,1.40+.31*this.lift,this.jarZ,.62,1.04,2.08,1.15);break;
      case 'milk': shot(this.jarX-.08,1.83+.08*this.lean,this.jarZ,.56-.09*this.lean,.87,2.43-.08*this.lean,1.15);break;
      case 'blend': shot(this.jarX,1.49,this.jarZ,.41,1.13+.16*this.lean,1.75-.23*this.lean,.95);break;
      case 'pour': shot(this.serving.position.x-.085,1.46,this.serving.position.z,.31-.08*this.lean,.75,2.31-.10*this.lean,1.12);break;
      case 'finish': {
        const r=Math.sqrt(1.71**2-this.height**2);
        shot(this.serving.position.x,1.37,this.serving.position.z,r*Math.sin(this.angle),this.height,r*Math.cos(this.angle),.85);
        break;
      }
    }
    return 35;
  }
}
