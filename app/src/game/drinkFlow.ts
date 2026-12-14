import type { AtlasIndex, SimulationResult } from '../types.ts';
import { getTile, interactPrimary, toggleBlender, type KitchenGameState, type KitchenTile } from './kitchenSim.ts';

export type DrinkStage = 'fruit'|'rinse'|'cut'|'load'|'base'|'milk'|'blend'|'pour'|'finish';

// The wrist can cut the stream quickly, then takes its time returning a
// heavy jug upright. Integrate just the part of the stroke above the lip.
function tipPitcher(tilt:number,pressure:number,dt:number) {
  const lip=.45, turn=2.05, cut=3.8;
  const speed=pressure>tilt ? turn : cut;
  let next=Math.max(tilt-speed*dt,Math.min(tilt+speed*dt,pressure));
  if(pressure<tilt && next<lip) {
    const closing=Math.max(0,tilt-lip)/cut;
    next=Math.max(pressure,Math.min(tilt,lip)-turn*(dt-closing));
  }
  const start=Math.max(0,tilt-lip), end=Math.max(0,next-lip);
  const ramp=Math.abs(end-start)/speed;
  const hold=Math.max(0,dt-Math.abs(pressure-tilt)/speed);
  return {tilt:next,volume:((start+end)*.5*ramp+end*hold)/(1-lip)};
}

// Before the rim, the wrist can take the plate back at any time. Once it
// rolls over the opening the fruit falls on its own, even with a finger down.
export class PlateLift {
  progress=0;
  tipping=false;
  private target=0;
  private travelled=false;

  reach(x:number,y:number) {
    if(this.tipping) return;
    if(Math.hypot(x,y)>.09) this.travelled=true;
    this.target=.045+.455*Math.max(0,Math.min(1,.76*x+1.03*y));
  }

  release(cancel:boolean) {
    if(!cancel && (!this.travelled || this.target>=.31)) this.tipping=true;
    this.target=0;
    this.travelled=false;
  }

  advance(dt:number) {
    if(this.tipping) {
      const liftTime=Math.max(0,.5-this.progress)/1.32;
      this.progress=Math.min(1,this.progress+Math.min(dt,liftTime)*1.32+Math.max(0,dt-liftTime)*.5);
    } else {
      const delta=(this.target-this.progress)*(1-Math.exp(-17*dt));
      this.progress+=Math.max(-1.32*dt,Math.min(1.55*dt,delta));
      if(this.progress>.488) this.tipping=true;
      if(this.progress<.0001 && !this.target) this.progress=0;
    }
  }
}

// A close-up follows the same objects and actions as roaming the shop. Only
// the in-progress gestures belong here. Inventory never gets copied.
export class DrinkFlow {
  readonly game:KitchenGameState;
  private readonly atlas:AtlasIndex;
  stage:DrinkStage='fruit';
  readonly sink:KitchenTile;
  readonly board:KitchenTile;
  readonly jar:KitchenTile;
  readonly pass:KitchenTile;
  readonly crates:KitchenTile[];
  readonly taps:KitchenTile[];
  tilt=0;
  baseTilt=0;
  private stow=0;
  // Liquid belongs to the container. Changing cameras or taking a walk
  // should release the wrist, not empty the jar or finish the drink.
  get fill() {
    const cup=this.game.chef.holding;
    return cup?.kind==='cup_filled' ? cup.fill??1 : this.stage==='finish'?1:0;
  }
  get baseAmount() {
    const b=this.jar.blender!;
    return b.base ? 1 : b.basePour && b.basePour.id===this.pitcher ? b.basePour.amount : 0;
  }
  get pitcher() {
    const held=this.game.chef.holding;
    return held?.kind==='base_pitcher' ? held.baseId : undefined;
  }
  get mix():SimulationResult|undefined {
    const cup=this.game.chef.holding;
    return cup?.kind==='cup_filled'?cup.sim:undefined;
  }
  constructor(game:KitchenGameState,atlas:AtlasIndex) {
    this.game=game;
    this.atlas=atlas;
    const tiles=game.tiles;
    this.sink=tiles.find(t=>t.kind==='sink')!;
    const boards=tiles.filter(t=>t.kind==='chop');
    const waiting=!game.chef.holding && !this.sink.item && boards.find(t=>t.item?.kind==='whole_fruit');
    this.board=waiting || boards.find(t=>!t.item)!;
    this.jar=tiles.find(t=>t.blender?.fruits.length)??tiles.find(t=>t.blender)!;
    this.pass=getTile(game,6,6)!;
    this.crates=tiles.filter(t=>t.kind==='crate');
    this.taps=tiles.filter(t=>t.kind==='dispenser');
  }
  private use(tile:KitchenTile) { interactPrimary(this.game,this.atlas,tile); }

  start():boolean {
    const {chef}=this.game;
    const held=chef.holding, jar=this.jar.blender!;
    if(!this.board || jar.overblended) return false;
    if(held?.kind==='chopped_fruit') this.stage='load';
    else if(held?.kind==='cup_filled') this.stage=this.fill===1?'finish':'pour';
    else if(held?.kind==='whole_fruit') {
      if(this.sink.item) return false;
      this.use(this.sink);
      this.stage='rinse';
    } else if(this.pitcher && jar.fruits.length && !jar.base) this.stage='milk';
    else if(held) return false;
    else if(this.sink.item?.kind==='whole_fruit') this.stage='rinse';
    else if(this.board.item?.kind==='whole_fruit') this.stage='cut';
    else if(jar.fruits.length) this.stage=jar.base?'blend':'base';
    else if(this.board.board?.pieces.length) this.stage='cut';
    if(jar.running) this.motor(false);
    chef.interactGoal=null;
    chef.path=[];
    chef.vx=chef.vz=0;
    return true;
  }

  choose(tile:KitchenTile):void {
    if(this.stage==='fruit' && this.crates.includes(tile) && !this.sink.item) {
      this.use(tile);
      this.use(this.sink);
      this.stage='rinse';
    } else if(this.stage==='base' && this.taps.includes(tile)) {
      this.use(tile);
      if(this.pitcher) this.stage='milk';
    }
  }
  pourBase(dt:number,pressure:number) {
    const id=this.pitcher;
    if(this.stage!=='milk' || !id) return;
    if(this.baseAmount===1) {
      this.stow+=dt;
      if(this.stow>=.56) {
        this.use(this.jar);
        this.stage='blend';
      }
      return;
    }
    const stroke=tipPitcher(this.baseTilt,pressure,dt);
    this.baseTilt=stroke.tilt;
    if(stroke.volume>0) {
      const b=this.jar.blender!;
      if(b.basePour?.id!==id) b.basePour={id,amount:0};
      b.basePour.amount=Math.min(1,b.basePour.amount+.85*stroke.volume);
    }
  }
  cut():void {
    if(this.stage!=='rinse'||this.sink.item?.kind!=='whole_fruit'||!this.sink.item.rinsed) return;
    this.use(this.sink);
    this.use(this.board);
    this.stage='cut';
  }
  plateReady():void {
    if(this.stage==='cut' && this.game.chef.holding?.kind==='chopped_fruit') this.stage='load';
  }
  tipPlate():boolean {
    if(this.stage!=='load' || this.game.chef.holding?.kind!=='chopped_fruit') return false;
    this.use(this.jar);
    if(this.game.chef.holding) return false;
    this.stage=this.jar.blender!.base?'blend':'base';
    return true;
  }
  addFruit():void {
    if((this.stage==='base'||this.stage==='blend') && this.jar.blender!.fruits.length<3) {
      this.motor(false);
      this.stage='fruit';
    }
  }
  motor(on:boolean):void {
    const b=this.jar.blender!;
    if(b.running!==on && (!on || this.stage==='blend' && b.blendProgress<100)) toggleBlender(this.game,this.jar);
  }
  takeJug():void {
    if(this.stage!=='blend' || this.jar.blender!.blendProgress<15) return;
    this.motor(false);
    this.use(this.game.tiles.find(t=>t.kind==='cups')!);
    this.use(this.jar);
    const cup=this.game.chef.holding;
    if(cup?.kind==='cup_filled') {cup.fill=0;this.stage='pour';}
  }
  pour(dt:number,pressure:number):void {
    const cup=this.game.chef.holding;
    if(this.stage!=='pour' || cup?.kind!=='cup_filled') return;
    const stroke=tipPitcher(this.tilt,pressure,dt);
    this.tilt=stroke.tilt;
    cup.fill=Math.min(1,this.fill+.53*stroke.volume);
    if(this.fill===1) {this.tilt=0;this.stage='finish';}
  }
  serve():void {
    if(this.stage==='finish' && this.mix) this.use(this.pass);
  }
}
