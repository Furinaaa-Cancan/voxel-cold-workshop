import { Group, Mesh, Vector3 } from 'three';
import { poseLeg } from '../scene/legPose.ts';
import { HIP_OFFSET, WALK_SPEED } from './gait.ts';
import { KnifePress, peelResistance } from './knifePress.ts';
import { DrinkFlow, PlateLift } from './drinkFlow.ts';
import { plateLanding, type PlateFootprint } from './fruitPlate.ts';
import { orientedCell, diceFruit, canDice, volume, turnPiece, type Piece, type V } from './fruitCuts.ts';
import {describeTexture,encodeMixToParams,decodeMixFromParams} from '../simulation/engine.ts';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import type { AtlasIndex } from '../types.ts';
import {
  commandChefToTile,
  commandChefToWorldPoint,
  createKitchenGame,
  getGroundHeight,
  getTile,
  interactAction,
  interactPrimary,
  setDynamicColliders,
  setWorldColliders,
  sitOnBench,
  standUpFromBench,
  stepKitchen,
  throwHeldItem,
  takeCutPieces,
  buildBlenderMixConfig,
  blenderTextureKey,
  triggerDash,
  triggerJump,
} from './kitchenSim.ts';

const here = path.dirname(fileURLToPath(import.meta.url));
const atlas: AtlasIndex = JSON.parse(
  fs.readFileSync(path.resolve(here, '../../public/atlas/catalog-index.json'), 'utf8'),
);

function block(id:string): Piece {
  const p:V[]=[[-1,-1,-1],[1,-1,-1],[1,1,-1],[-1,1,-1],[-1,-1,1],[1,-1,1],[1,1,1],[-1,1,1]];
  const faces=[[0,1,2,3],[4,5,6,7],[0,1,5,4],[2,3,7,6],[1,2,6,5],[0,3,7,4]];
  const cells=[];
  for(let ix=0;ix<4;ix++) for(let iy=0;iy<4;iy++) for(let iz=0;iz<4;iz++) {
    const corners=p.map(([x,y,z]):V=>[x*.25+ix*.5-.75,y*.25+iy*.5-.75,z*.25+iz*.5-.75]);
    cells.push(orientedCell(faces.map(f=>f.map(i=>corners[i])),'red'));
  }
  return {cells,fruitId:id,flesh:'yellow',rinsed:true,fraction:1,cuts:0,x:0,y:0};
}

test('one chop produces four visible sizes of rectangular fruit with the finest dice near the strike',()=>{
  const whole=block('pear');
  const dice=diceFruit(whole,[.6,.6]);
  assert.deepEqual(dice.map(p=>Math.round(p.fraction*27)).sort((a,b)=>a-b),[1,2,2,2,4,4,4,8]);
  const fine=dice.find(p=>!canDice(p))!;
  assert.ok(fine.x>0 && fine.y>0);
  const otherSide=diceFruit(whole,[-.6,-.6]).find(p=>!canDice(p))!;
  assert.ok(otherSide.x<0 && otherSide.y<0);
  for(const die of dice) {
    assert.equal(die.cuts,1);assert.equal(die.fruitId,whole.fruitId);assert.equal(die.rinsed,whole.rinsed);
    assert.equal(die.cells.length,1);assert.equal(die.cells[0].length,6);
    assert.equal(die.cells[0].filter(face=>face.color===whole.flesh).length,3);
    assert.ok(Math.abs(volume(die.cells)-8*die.fraction)<1e-8);
    for(const face of die.cells[0]) {
      assert.equal(face.vertices.length,4);assert.equal(face.texels?.length,9);
      const [a,b,,d]=face.vertices;
      const du=b.map((n,k)=>n-a[k]),dv=d.map((n,k)=>n-a[k]);
      assert.ok(Math.abs(du.reduce((sum,x,k)=>sum+x*dv[k],0))<1e-7);
      assert.ok(face.texels!.every(t=>t==='red' || t==='yellow'));
    }
  }
  assert.equal(whole.cuts,0);
});

test('each fresh cut halves a chosen chunk, retaining exterior pixels and exposing flesh on the new seam',()=>{
  let [piece]=diceFruit(block('pear')).sort((a,b)=>b.fraction-a.fraction);
  for(const expected of [4,2,1]) {
    const original=turnPiece(piece,[.2,.7,.1],.47);
    // Distinct colours on every face catch transferring peel from the wrong side.
    original.cells[0].forEach((f,i)=>{f.color='face'+i;f.texels=Array.from({length:9},(_,j)=>f.color+j);});
    assert.ok(canDice(original));
    const parts=diceFruit(original);
    assert.equal(parts.length,2);
    for(const part of parts) {
      assert.equal(part.cuts,original.cuts+1);
      assert.ok(Math.abs(part.fraction-expected/27)<1e-8);
      assert.ok(Math.abs(volume(part.cells)*2-volume(original.cells))<1e-8);
      const flesh=part.cells[0].filter(f=>f.color===original.flesh);
      assert.equal(flesh.length,1);
      for(const f of part.cells[0].filter(f=>f!==flesh[0])) {
        const source=original.cells[0].find(face=>face.color===f.color)!;
        assert.ok(source && f.texels!.every(t=>source.texels!.includes(t)));
      }
    }
    [piece]=parts;
  }
  assert.equal(canDice(piece),false);
  assert.deepEqual(diceFruit(piece),[]);
});

test('a fresh cut on the largest cube opens sideways even after it tips over',()=>{
  const [large]=diceFruit(block('pear')).sort((a,b)=>b.fraction-a.fraction);
  for(const axis of [[0,1,0],[1,0,0],[1,1,1]] as V[]) {
    const [a,b]=diceFruit(turnPiece(large,axis,Math.PI/2));
    assert.ok(Math.hypot(a.x-b.x,a.y-b.y)>Math.abs(a.originZ!-b.originZ!));
  }
});

test('a carried and turned fruit releases all sizes around its centre of mass and above the board',()=>{
  const fruit=turnPiece(block('apple'),[.3,1,.2],.74);
  fruit.x=2;fruit.y=-1;
  const dice=diceFruit(fruit);
  const centroid=(f:(p:Piece)=>number)=>dice.reduce((s,p)=>s+p.fraction*f(p),0);
  assert.ok(Math.abs(centroid(p=>p.x)-2)<1e-7 && Math.abs(centroid(p=>p.y)+1)<1e-7);
  for(const p of dice) for(const face of p.cells[0]) for(const v of face.vertices)
    assert.ok(p.originZ!+v[2]>=0);
  fruit.originZ=4;
  assert.ok(diceFruit(fruit).every(p=>p.originZ!>2));
});

test('repeated drops at the centre use open spots, including pending landings',()=>{
  const occupied:PlateFootprint[]=[];
  for(let i=0;i<8;i++) {
    const [x,y]=plateLanding([0,0],.24,.24,occupied);
    assert.ok(Math.hypot(x,y)<1.4);
    assert.ok(!occupied.some(p=>Math.abs(p.x-x)<.48 && Math.abs(p.y-y)<.48));
    occupied.push({x,y,halfX:.24,halfY:.24,top:.5});
  }
  assert.deepEqual(plateLanding([-.7,.3],.24,.24,[]),[-.7,.3]);
});

test('a tap breaks the peel, divides the fruit and lands once at different frame rates',()=>{
  const times=[30,60,120].map(hz=>{
    const hand=new KnifePress(),events:string[]=[];
    let cutAt=0;
    for(let i=1;i<=hz;i++) {
      hand.step(1/hz,1,1.65,peelResistance.berry,0,true);
      if(hand.brokeSkin) events.push('peel');
      if(hand.cutThrough) {events.push('cut');cutAt=i/hz;}
      if(hand.impact) events.push('board');
    }
    assert.deepEqual(events,['peel','cut','board']);
    assert.ok(cutAt>0 && cutAt<.3);
    return cutAt;
  });
  assert.ok(Math.max(...times)-Math.min(...times)<.04);
});

test('a stationary press must actually break the skin and signals once per contact',()=>{
  const press=new KnifePress();
  for(let i=0;i<120;i++){press.step(1/120,1,0);assert.equal(press.brokeSkin,false);}
  for(let i=0;i<120;i++){press.step(1/120,0,1.4);assert.equal(press.brokeSkin,false);}
  let events=0;
  for(let i=0;i<240;i++) {
    press.step(1/120,1,1.4,peelResistance.berry);
    if(press.brokeSkin) {events++;assert.ok(press.height<=1.4);}
  }
  assert.equal(events,1);
});

test('the visible edge travels into the flesh after the peel yields, and lifting cancels a shallow cut',()=>{
  const press=new KnifePress();
  const top=1.6;
  for(let stroke=0;stroke<2;stroke++) {
    let peelAt:number|undefined, divided=0;
    for(let i=0;i<240;i++) {
      press.step(1/120,1,top,peelResistance.berry);
      if(press.brokeSkin) {
        peelAt=press.height;
        if(stroke===0) break;
      }
      if(press.cutThrough) {
        assert.ok(peelAt!==undefined && press.height<peelAt-.1);
        assert.ok(press.height<=top-.55);
        divided++;
      }
    }
    assert.ok(peelAt!==undefined);
    assert.equal(divided,stroke);
    for(let i=0;i<120;i++){press.step(1/120,0,top);assert.equal(press.cutThrough,false);}
  }
});

test('fruit drag slows the blade, the board stops it and releasing the grip unloads the fruit',()=>{
  const air=new KnifePress(),fruit=new KnifePress();
  let resistance=false,impact=false;
  for(let i=0;i<120;i++) {
    air.step(1/120,1,0);fruit.step(1/120,1,1.55);
    resistance ||= fruit.height>air.height+.06 && fruit.compression>.01;
    impact ||= fruit.impact>0;
    assert.ok(fruit.height>=0);
  }
  assert.ok(resistance && impact);
  for(let i=0;i<150;i++) fruit.step(1/120,0,1.55);
  assert.ok(Math.abs(fruit.height-fruit.raised)<.002 && fruit.compression<.001);
});

test('a draw stroke breaks a peel sooner than a stationary press and citrus resists longer than a berry',()=>{
  function breakthrough(toughness:number,speed:number,hz:number) {
    const blade=new KnifePress();
    for(let i=0;i<3*hz;i++) {
      blade.step(1/hz,1,1.5,toughness,speed);
      if(blade.brokeSkin) return i/hz;
    }
    throw new Error('skin did not yield');
  }
  const berry=breakthrough(peelResistance.berry,0,120);
  const citrus=breakthrough(peelResistance.citrus,0,120);
  assert.ok(citrus-berry>.35);
  assert.ok(citrus-breakthrough(peelResistance.citrus,2,120)>.5);
  assert.ok(Math.abs(breakthrough(peelResistance.citrus,2,30)-breakthrough(peelResistance.citrus,2,120))<.04);
  const blade=new KnifePress();
  for(let i=0;i<180;i++) {
    blade.step(1/120,.54,1.5,peelResistance.citrus,0);
    assert.equal(blade.brokeSkin,false);
  }
  assert.ok(blade.height>1 && blade.compression>0);
});

test('mixed plate preserves selected geometry and relative volume through blender and share link',()=>{
  const g=createKitchenGame(atlas,'free'), board=getTile(g,2,3)!, blender=getTile(g,6,3)!;
  const a=diceFruit(block(g.crateFruits[0])), b=diceFruit(block(g.crateFruits[1]));
  board.board={pieces:[...a,...b],revision:0};
  const portions=[a.find(p=>Math.round(p.fraction*27)===8)!,...b.filter(p=>Math.round(p.fraction*27)===4).slice(0,2)];
  assert.ok(takeCutPieces(g,board,new Set(portions)));
  assert.equal(board.board.pieces.length,13);
  interactPrimary(g,atlas,blender);
  assert.deepEqual(blender.blender!.pieces,portions);
  const mix=buildBlenderMixConfig(blender.blender!);
  assert.ok(Math.abs(mix.fruits[0].parts/mix.fruits[1].parts-1)<.002);
  assert.deepEqual(decodeMixFromParams(encodeMixToParams(mix,'zh',atlas),atlas),mix);
});

test('a half lift can be put down without triggering a tap, including touch cancellation',()=>{
  for(const cancel of [false,true]) {
    const lift=new PlateLift();
    lift.reach(.38,.31);
    for(let i=0;i<25;i++) lift.advance(1/60);
    assert.ok(lift.progress>.28 && lift.progress<.5);
    if(!cancel) lift.reach(0,0);
    lift.release(cancel);
    for(let i=0;i<45;i++) lift.advance(1/60);
    assert.equal(lift.progress,0);
    assert.equal(lift.tipping,false);
  }
});

test('lifting to the rim tips without a release, taps and short assisted lifts finish once',()=>{
  for(const hz of [20,60,120]) for(const gesture of ['held','tap','short']) {
    const lift=new PlateLift();
    lift.reach(0,0);
    if(gesture==='held') lift.reach(.52,.7);
    if(gesture==='short') lift.reach(.38,.36);
    if(gesture!=='held') lift.release(false);
    let time=0;
    for(;time<2 && lift.progress<1;time+=1/hz) {
      const last=lift.progress;
      lift.advance(1/hz);
      if(lift.progress>.5) lift.reach(-1,-1);
      assert.ok(lift.progress>=last && lift.progress<=1);
    }
    assert.equal(lift.progress,1);
    assert.ok(time>1.25 && time<1.6);
    lift.release(true);
    lift.advance(.1);
    assert.equal(lift.progress,1);
  }
});

test('handcraft keeps the picked pieces through two fruit trips, pauses, pours and serves once',()=>{
  const game=createKitchenGame(atlas,'free');
  let flow=new DrinkFlow(game,atlas);
  assert.ok(flow.start());
  function step(n:number,rinseRate=0) {
    for(let i=0;i<n;i++) stepKitchen(game,atlas,.05,{moveX:0,moveZ:0,rinseRate,handBlender:flow.jar});
  }
  function fruit(index:number) {
    flow.choose(flow.crates[index]);
    assert.equal(flow.stage,'rinse');
    step(9,1);
    const before=flow.sink.rinseTimer!;
    step(40);
    assert.equal(flow.sink.rinseTimer,before);
    flow.cut();
    assert.equal(flow.stage,'rinse');
    step(20,1);
    flow.cut();
    assert.equal(game.events.at(-1)?.type,'open_board');
    const item=flow.board.item;
    assert.ok(item?.kind==='whole_fruit' && item.rinsed);
    const pieces=diceFruit(block(item.fruitId));
    flow.board.item=null;
    flow.board.board??={pieces:[],revision:0};
    flow.board.board.pieces.push(...pieces);
    const picked=pieces[0];
    assert.ok(takeCutPieces(game,flow.board,new Set([picked])));
    flow.plateReady();
    assert.ok(flow.tipPlate());
    assert.ok(!flow.tipPlate());
    assert.equal(flow.jar.blender!.pieces.at(-1),picked);
    return item.fruitId;
  }
  const first=fruit(0);
  flow.choose(flow.taps[1]);
  assert.equal(flow.stage,'milk');
  assert.equal(flow.jar.blender!.base,null);
  for(let i=0;i<16;i++) flow.pourBase(.05,.92);
  for(let i=0;i<6;i++) flow.pourBase(.05,0);
  const partial=flow.baseAmount;
  for(let i=0;i<20;i++) flow.pourBase(.05,0);
  assert.ok(partial>0 && partial<1 && partial===flow.baseAmount);
  flow=new DrinkFlow(game,atlas);
  assert.ok(flow.start());
  assert.equal(flow.stage,'milk');
  assert.equal(flow.baseAmount,partial);
  assert.equal(flow.baseTilt,0);
  assert.equal(flow.pitcher,'coconut');
  for(let i=0;i<50;i++) flow.pourBase(.05,1);
  assert.equal(flow.baseAmount,1);
  assert.equal(flow.jar.blender!.basePour,undefined);
  flow.addFruit();
  const second=fruit(1);
  assert.equal(flow.stage,'blend');
  const b=flow.jar.blender!;
  assert.equal(b.base,'coconut');
  assert.deepEqual(b.fruits.map(f=>f.id),[first,second]);
  flow.motor(true);step(17);flow.motor(false);
  const paused=b.blendProgress;
  step(32);
  assert.equal(b.blendProgress,paused);
  flow.motor(true);step(140);
  assert.equal(b.blendProgress,100);
  assert.ok(!b.running && !b.overblended);
  flow.takeJug();
  assert.equal(flow.stage,'pour');
  for(let i=0;i<16;i++) flow.pour(.05,.9);
  flow.serve();
  assert.equal(game.servedCount,0);
  for(let i=0;i<15;i++) flow.pour(.05,0);
  const level=flow.fill;
  for(let i=0;i<10;i++) flow.pour(.05,0);
  assert.ok(level>0 && level<1 && level===flow.fill);
  flow=new DrinkFlow(game,atlas);
  assert.ok(flow.start());
  assert.equal(flow.stage,'pour');
  assert.equal(flow.fill,level);
  assert.equal(flow.tilt,0);
  flow.serve();
  assert.equal(game.chef.holding?.kind,'cup_filled');
  for(let i=0;i<55;i++) flow.pour(.05,1);
  assert.equal(flow.fill,1);
  flow.serve();flow.serve();
  assert.equal(game.servedCount,1);
  assert.deepEqual(game.lastServed?.config.fruits.map(f=>f.id),[first,second]);
});

test('a rinsed fruit can use another board without replacing the fruit waiting on the first',()=>{
  const game=createKitchenGame(atlas,'free');
  const first=getTile(game,2,3)!;
  first.item={kind:'whole_fruit',fruitId:game.crateFruits[0],rinsed:false};
  const flow=new DrinkFlow(game,atlas);
  assert.ok(flow.start());
  assert.equal(flow.stage,'cut');
  game.chef.holding={kind:'whole_fruit',fruitId:game.crateFruits[1],rinsed:true};
  const resumed=new DrinkFlow(game,atlas);
  assert.ok(resumed.start());
  resumed.cut();
  assert.equal(first.item.fruitId,game.crateFruits[0]);
  const other=resumed.board.item;
  assert.ok(other?.kind==='whole_fruit' && other.fruitId===game.crateFruits[1]);
});

test('full Overcooked kitchen workflow: crate -> sink -> chop -> blender -> cup -> serve', () => {
  const game = createKitchenGame(atlas, 'free');
  const crate = getTile(game, 1, 0)!;
  const sink = getTile(game, 5, 0)!;
  const chop = getTile(game, 2, 3)!;
  const dispenser = getTile(game, 7, 0)!;
  const blender = getTile(game, 6, 3)!;
  const cups = getTile(game, 8, 3)!;
  const pass = getTile(game, 6, 6)!;

  // 1. Grab whole strawberry from crate 0
  interactPrimary(game, atlas, crate);
  assert.equal(game.chef.holding?.kind, 'whole_fruit');

  // 2. Drop into sink and let it auto-rinse for 1.5s
  interactPrimary(game, atlas, sink);
  assert.equal(game.chef.holding, null);
  for (let i = 0; i < 35; i++) {
    stepKitchen(game, atlas, 0.05, { moveX: 0, moveZ: 0 });
  }
  assert.equal(sink.item?.kind, 'whole_fruit');
  assert.equal(sink.item?.rinsed, true);

  // 3. Pick up rinsed fruit and place on chopping board
  interactPrimary(game, atlas, sink);
  interactPrimary(game, atlas, chop);
  assert.equal(chop.item?.kind, 'whole_fruit');

  const pieces=diceFruit(block(chop.item!.fruitId));
  chop.item=null;chop.board={pieces,revision:1};
  assert.ok(takeCutPieces(game,chop,new Set(pieces)));
  interactPrimary(game, atlas, blender);
  assert.equal(blender.blender?.fruits.length, 1);

  // 6. Grab milk pitcher & pour into blender #1
  interactPrimary(game, atlas, dispenser);
  assert.equal(game.chef.holding?.kind, 'base_pitcher');
  interactPrimary(game, atlas, blender);
  assert.equal(blender.blender?.base, 'milk');

  // 7. Start blender and let it run autonomously to ~55% (velvety)
  interactAction(game, atlas, blender);
  assert.equal(blender.blender?.running, true);
  for (let i = 0; i < 46; i++) {
    stepKitchen(game, atlas, 0.05, { moveX: 0, moveZ: 0 });
  }
  assert.ok((blender.blender?.blendProgress ?? 0) >= 45);
  assert.equal(blender.blender?.overblended, false);

  // 8. Grab empty cup and pour from blender -> filled milkshake cup!
  interactPrimary(game, atlas, cups);
  assert.equal(game.chef.holding?.kind, 'cup_empty');
  interactPrimary(game, atlas, blender);
  assert.equal(game.chef.holding?.kind, 'cup_filled');
  assert.equal(blender.blender?.fruits.length, 0);

  // 9. Serve at the pass -> score increases & fruit family unlocked!
  interactPrimary(game, atlas, pass);
  assert.equal(game.chef.holding, null);
  assert.equal(game.servedCount, 1);
  assert.ok(game.score >= 90);
  assert.ok(game.unlockedFamilies.includes('strawberry'));
});

test('walking and release cover the same distance at 10–120 Hz, including diagonals', () => {
  const distances: number[] = [];
  for (const hz of [10, 20, 30, 60, 120]) {
    for (const moveX of [0, 1]) {
      const game = createKitchenGame(atlas, 'free');
      const c = game.chef;
      c.x = 6;
      c.z = 8;
      for (let i = 0; i < hz; i++) stepKitchen(game, atlas, 1 / hz, { moveX, moveZ: 1 });
      const distance = Math.hypot(c.x - 6, c.z - 8);
      distances.push(distance);
      assert.ok(distance > 1.66 && distance < 1.68);
      assert.equal(game.events.filter(e => e.type === 'footstep').length, 3);
      for (let i = 0; i < hz; i++) stepKitchen(game, atlas, 1 / hz, { moveX: 0, moveZ: 0 });
      assert.equal(Math.hypot(c.vx, c.vz), 0);
      assert.ok(Math.hypot(c.x - 6, c.z - 8) - distance < 0.15);
    }
  }
  assert.ok(Math.max(...distances) - Math.min(...distances) < 0.005);
});

test('planted heel and toe stay fixed through straight walks, slow steps and turns', () => {
  const root = new Group();
  const leg = {hipX: 0, shoe: new Mesh(), shin: new Mesh(), thigh: new Mesh()};
  root.add(leg.shoe);
  for (const speed of [1, 0.5]) {
    for (const turn of [false, true]) {
      const game = createKitchenGame(atlas, 'free');
      const c = game.chef;
      Object.assign(c, { x: 2, z: 12.15, y: -0.16, facing: Math.PI / 2 });
      let support = '', contacts = 0, maxLift = 0, lastContact = -1;
      let heel = new Vector3(), toe = new Vector3();
      for (let i = 0; i < 120; i++) {
        const angle = turn ? 0.55 * Math.sin(i / 18) : 0;
        stepKitchen(game, atlas, 1 / 60, { moveX: speed * Math.cos(angle), moveZ: speed * Math.sin(angle) });
        const g = c.gait!;
        assert.ok(g && !g.settling);
        const planted = g[g.support];
        maxLift = Math.max(maxLift, g.left.lift, g.right.lift);
        root.position.set(c.x, c.y, c.z);
        root.rotation.y = c.facing;
        leg.hipX = g.support === 'left' ? -HIP_OFFSET : HIP_OFFSET;
        poseLeg(leg, c, planted, 0);
        root.updateMatrixWorld(true);
        const at = (z: number) => new Vector3(0, 0, z).applyMatrix4(leg.shoe.matrixWorld);
        const sounds = game.events.splice(0).filter(e => e.type === 'footstep');
        if (g.support !== support) {
          if (support) {
            // At 60 Hz, full and half speed take 22 and 32 frames per step.
            if (lastContact >= 0) {
              assert.ok(Math.abs(i - lastContact - (speed === 1 ? 22 : 32)) <= 1);
            }
            lastContact = i;
            contacts++;
            assert.deepEqual(sounds, [{type: 'footstep', x: planted.x, z: planted.z}]);
          }
          support = g.support;
          heel = at(-0.045);
          toe = at(0.105);
          assert.ok(Math.abs(heel.y + 0.16) < 1e-8);
        } else {
          assert.equal(sounds.length, 0);
          assert.ok(heel.distanceTo(at(-0.045)) < 1e-8 && toe.distanceTo(at(0.105)) < 1e-8);
        }
      }
      assert.ok(maxLift > 0.06 && maxLift < 0.09);
      assert.equal(contacts, speed === 1 ? 5 : 4);
    }
  }
});

test('reversing and braking mid-stride bring the shoes in without a snap', () => {
  for (const offset of [0, 4, 8, 12]) {
    const game = createKitchenGame(atlas, 'free');
    const c = game.chef;
    Object.assign(c, { x: 3, z: 12.15, y: -0.16, facing: Math.PI / 2 });
    for (let i = 0; i < 130; i++) {
      const previous = c.gait && { left: {...c.gait.left}, right: {...c.gait.right} };
      const moveX = i < 60 + offset ? 1 : i < 92 ? -1 : 0;
      stepKitchen(game, atlas, 1 / 60, { moveX, moveZ: 0 });
      if (previous && c.gait) {
        for (const side of ['left', 'right'] as const) {
          const a = previous[side], b = c.gait[side];
          assert.ok(Math.hypot(a.x - b.x, a.z - b.z, a.y - b.y) < 0.18);
        }
      }
    }
    assert.equal(c.gait, null);
  }
});

test('easing off to a tiny stick input shortens the stride without leaving a shoe suspended', () => {
  const game = createKitchenGame(atlas, 'free');
  const c = game.chef;
  Object.assign(c, {x: 2, z: 12.15, y: -0.16, facing: Math.PI / 2});
  let sinceContact = 0;
  for (let i = 0; i < 180; i++) {
    stepKitchen(game, atlas, 1 / 60, {moveX: i < 60 ? 1 : 0.03, moveZ: 0});
    if (game.events.splice(0).some(e => e.type === 'footstep')) sinceContact = 0;
    assert.ok(++sinceContact <= 41); // 0.68 seconds at 60 Hz, rounded up
    if (i >= 120) assert.ok(c.gait && Math.max(c.gait.left.lift, c.gait.right.lift) < 0.015);
  }
  triggerJump(game);
  stepKitchen(game, atlas, 1 / 60, {moveX: 1, moveZ: 0});
  assert.equal(c.gait, null);
  assert.ok(!game.events.some(e => e.type === 'footstep'));
});

test('half stick input moves at half pace, while a dash is still distinct', () => {
  const game = createKitchenGame(atlas, 'free');
  game.chef.z = 8;
  const half = { moveX: 0, moveZ: 0.5 };
  for (let i = 0; i < 60; i++) stepKitchen(game, atlas, 1 / 60, half);
  assert.ok(Math.abs(game.chef.vz - 0.9) < 0.01);
  triggerDash(game);
  stepKitchen(game, atlas, 0.1, half);
  assert.ok(game.chef.vz > 5);
  assert.equal(game.chef.gait, null);
});

test('clicking along a straight aisle maintains pace through cells and stops on target', () => {
  for (const hz of [10, 30, 60, 120]) {
    const game = createKitchenGame(atlas, 'free');
    const c = game.chef;
    c.x = 1.5;
    c.z = 5.5;
    commandChefToTile(game, 10, 5);
    const walkTime = 9 / WALK_SPEED + 0.5; // allow for starting and braking
    for (let i = 0; i < walkTime * hz; i++) {
      const x = c.x;
      stepKitchen(game, atlas, 1 / hz, { moveX: 0, moveZ: 0 });
      if (x > 2.3 && x < 9.7) assert.ok(Math.abs((c.x - x) * hz - WALK_SPEED) < 0.01);
      assert.ok(c.x <= 10.51);
    }
    assert.ok(Math.abs(c.x - 10.5) < 0.05);
    assert.equal(c.path.length, 0);
    assert.equal(c.vx, 0);
  }
});

test('a blocked chef neither walks in place nor interacts through a barrier', () => {
  const game = createKitchenGame(atlas, 'free');
  const c = game.chef;
  c.x = 1.5;
  c.z = 1.5;
  const north = { moveX: 0, moveZ: -1 };
  for (let i = 0; i < 20; i++) stepKitchen(game, atlas, 0.05, north);
  assert.equal(c.gait, null);
  game.events.length = 0;
  for (let i = 0; i < 40; i++) stepKitchen(game, atlas, 0.05, north);
  assert.equal(c.gait, null);
  assert.equal(c.vz, 0);
  assert.ok(!game.events.some(e => e.type === 'footstep'));
  c.z = 2.5;
  commandChefToTile(game, 1, 0);
  setWorldColliders([{kind:'box', cx:-4.5, cz:-1.5, hw:0.75, hd:0.1}]);
  try {
    for (let i = 0; i < 30; i++) stepKitchen(game, atlas, 0.05, { moveX: 0, moveZ: 0 });
    assert.equal(c.path.length, 0);
    assert.equal(c.interactGoal, null);
    assert.equal(c.holding, null);
  } finally {
    setWorldColliders([]);
  }
});

test('chef movement slides cleanly and respects counter collisions + dash', () => {
  const game = createKitchenGame(atlas, 'free');
  const startX = game.chef.x;
  triggerDash(game);
  stepKitchen(game, atlas, 0.05, { moveX: 1, moveZ: 0 });
  assert.ok(game.chef.x > startX);

  // Attempt to walk straight north into top counter row (z = 0)
  for (let i = 0; i < 80; i++) {
    stepKitchen(game, atlas, 0.05, { moveX: 0, moveZ: -1 });
  }
  assert.ok(game.chef.z >= 1.25, `Chef walked into wall: z=${game.chef.z}`);
});

test('the texture shown while blending matches the served recipe at every threshold', () => {
  const b = getTile(createKitchenGame(atlas, 'free'), 6, 3)!.blender!;
  b.fruits.push({id:'AV-01_hass', parts:1});
  for (const base of ['ice', 'milk'] as const) {
    b.base = base;
    for (let progress = 15; progress <= 100; progress += 0.25) {
      b.blendProgress = progress;
      const {blend, ice} = buildBlenderMixConfig(b);
      assert.equal(blenderTextureKey(progress), describeTexture(blend, ice).key);
    }
  }
});

test('blender flags overblended if left running unattended', () => {
  const game = createKitchenGame(atlas, 'free');
  const blender = getTile(game, 6, 3)!;
  blender.blender!.fruits.push({ id: 'AV-01_hass', parts: 1 });
  blender.blender!.running = true;
  for (let i = 0; i < 100; i++) {
    stepKitchen(game, atlas, 0.05, { moveX: 0, moveZ: 0 });
  }
  assert.equal(blender.blender?.overblended, true);
});

test('BFS pathfinding routes around central island cleanly to back fruit crates', () => {
  const game = createKitchenGame(atlas, 'free');
  // Chef starts south of the central split island (5.5, 4.8); click crate at (2, 0) on the far north side
  commandChefToTile(game, 2, 0);
  assert.ok(game.chef.path.length > 0);
  for (let i = 0; i < 120; i++) {
    stepKitchen(game, atlas, 0.05, { moveX: 0, moveZ: 0 });
  }
  assert.equal(game.chef.holding?.kind, 'whole_fruit');
});

test('parabolic throw launches chopped fruit straight into an open blender across the aisle', () => {
  const game = createKitchenGame(atlas, 'free');
  game.chef.x = 4.5;
  game.chef.z = 3.5;
  game.chef.facing = Math.PI / 2; // facing east across the center aisle toward blender at (6, 3)
  game.chef.holding = { kind: 'chopped_fruit', pieces: [Object.assign(block('MG-01_tommy_atkins'),{cuts:1})] };
  const threw = throwHeldItem(game);
  assert.equal(threw, true);
  assert.equal(game.chef.holding, null);
  assert.equal(game.projectiles.length, 1);

  for (let i = 0; i < 20; i++) {
    stepKitchen(game, atlas, 0.05, { moveX: 0, moveZ: 0 });
  }
  const blender = getTile(game, 6, 3)!;
  assert.equal(game.projectiles.length, 0);
  assert.equal(blender.blender?.fruits.length, 1);
  assert.equal(blender.blender?.fruits[0].id, 'MG-01_tommy_atkins');
});

test('blender gives helpful hint on whole fruit and clears cleanly when overblended', () => {
  const game = createKitchenGame(atlas, 'free');
  const blender = getTile(game, 6, 3)!;

  // Trying to put unchopped whole fruit into blender emits CHOP_FIRST hint
  game.chef.holding = { kind: 'whole_fruit', fruitId: 'AV-01_hass', rinsed: false };
  interactPrimary(game, atlas, blender);
  assert.ok(game.events.some((e) => e.type === 'hint' && e.label === 'CHOP_FIRST'));

  // Overblended blender can be cleared with empty hands instead of getting jammed
  game.chef.holding = null;
  blender.blender!.fruits.push({ id: 'AV-01_hass', parts: 1 });
  blender.blender!.overblended = true;
  interactPrimary(game, atlas, blender);
  assert.equal(blender.blender?.fruits.length, 0);
  assert.equal(blender.blender?.overblended, false);
});

test('walking to the board opens manual cutting and waiting never cuts the fruit', () => {
  const game = createKitchenGame(atlas, 'free');
  game.chef.holding = { kind: 'whole_fruit', fruitId: 'ST-01_florida_brilliance', rinsed: false };
  commandChefToTile(game, 2, 3);
  for (let i = 0; i < 120; i++) {
    stepKitchen(game, atlas, 0.05, { moveX: 0, moveZ: 0 });
  }
  const board = getTile(game, 2, 3)!;
  assert.equal(board.item?.kind, 'whole_fruit');
  assert.ok(game.events.some(ev=>ev.type==='open_board'));
});

test('outdoor terrace exploration respects solid WorldColliders (parasols, trees, planters)', () => {
  const game = createKitchenGame(atlas, 'free');
  // Place a solid parasol collider at world (0, 6.0) -> grid (6.0, 9.5)
  setWorldColliders([{ kind: 'circle', cx: 0, cz: 6.0, r: 1.0 }]);
  game.chef.x = 6.0;
  game.chef.z = 7.6;
  // Walk south toward the parasol at grid z = 9.5
  for (let i = 0; i < 60; i++) {
    stepKitchen(game, atlas, 0.05, { moveX: 0, moveZ: 1 });
  }
  // Chef moved freely onto the terrace (z > 7.6), but stopped solidly before entering the parasol radius!
  assert.ok(game.chef.z > 7.8, `Chef should walk onto terrace: z=${game.chef.z}`);
  assert.ok(game.chef.z < 8.5, `Chef clipped into outdoor parasol collider: z=${game.chef.z}`);
  setWorldColliders([]);
});

test('chef jumping launches smoothly, peaks cleanly, and lands with squash event', () => {
  const game = createKitchenGame(atlas, 'free');
  assert.equal(game.chef.grounded, true);
  assert.equal(game.chef.y, 0);

  triggerJump(game);
  let maxY = 0;
  let sawJump = false;
  let sawLand = false;
  for (let i = 0; i < 40; i++) {
    stepKitchen(game, atlas, 0.03, { moveX: 0, moveZ: 0 });
    if (game.chef.y > maxY) maxY = game.chef.y;
    for (const ev of game.events.splice(0)) {
      if (ev.type === 'jump') sawJump = true;
      if (ev.type === 'chef_land') sawLand = true;
    }
  }

  assert.equal(sawJump, true);
  assert.equal(sawLand, true);
  assert.ok(maxY > 0.7 && maxY < 1.1, `Expected crisp hop peak around 0.85m, got ${maxY}`);
  assert.equal(game.chef.grounded, true);
  assert.equal(game.chef.y, 0);
});

test('ground elevation steps cleanly off sidewalk curb onto asphalt crosswalk and back up', () => {
  assert.equal(getGroundHeight(0, 6.0), 0); // COOL CORNER terrace sidewalk
  assert.equal(getGroundHeight(0, 9.5), -0.16); // Main street crosswalk asphalt
  assert.equal(getGroundHeight(0, 14.0), 0); // South Pocket Park plaza

  const game = createKitchenGame(atlas, 'free');
  setWorldColliders([]);
  game.chef.x = 6.0; // world x = 0
  game.chef.z = 10.2; // world z = 6.7 (on sidewalk)
  let minStreetY = 0;
  // Cross the full street at walking pace, including room to settle on the far curb.
  for (let i = 0; i < 80 && game.chef.z - game.height / 2 < 12; i++) {
    stepKitchen(game, atlas, 0.04, { moveX: 0, moveZ: 1 });
    const g = game.chef.gait!;
    const foot = g[g.support];
    assert.equal(foot.y, getGroundHeight(foot.x - game.width / 2, foot.z - game.height / 2));
    if (game.chef.y < minStreetY) minStreetY = game.chef.y;
  }
  assert.ok(game.chef.z - game.height / 2 >= 12, 'Chef never reached the opposite sidewalk');
  assert.ok(minStreetY < -0.12, `Chef should step down onto asphalt street (-0.16) while crossing, got minY=${minStreetY}`);
  assert.ok(Math.abs(game.chef.y) < 0.02, `Chef should step cleanly back up onto South Pocket Park sidewalk, got y=${game.chef.y}`);
});

test('grazing a circular obstacle glides smoothly around its curve without snagging', () => {
  const game = createKitchenGame(atlas, 'free');
  setWorldColliders([{ kind: 'circle', cx: 0, cz: 6.0, r: 1.0 }]);
  // Approach slightly off-center (x = 6.55 -> world +0.55) walking straight south
  game.chef.x = 6.55;
  game.chef.z = 7.6;
  for (let i = 0; i < 60; i++) {
    stepKitchen(game, atlas, 0.04, { moveX: 0, moveZ: 1 });
  }
  const wx = game.chef.x - game.width / 2;
  const wz = game.chef.z - game.height / 2;
  assert.ok(game.chef.z > 9.6, `Chef should glide smoothly around parasol edge: z=${game.chef.z}`);
  assert.ok(Math.hypot(wx, wz - 6.0) >= 1.24, `Chef should never penetrate parasol radius`);
  setWorldColliders([]);
});

test('outdoor click-to-walk routes smoothly onto the patio and street crosswalk', () => {
  const game = createKitchenGame(atlas, 'free');
  setWorldColliders([]);
  setDynamicColliders([]);
  game.chef.x = 6.0;
  game.chef.z = 8.0; // world (0, 4.5)
  commandChefToWorldPoint(game, 2.5, 9.5); // world (2.5, 9.5) -> grid (8.5, 13.0)
  const walkTime = Math.hypot(2.5, 5) / WALK_SPEED + 0.5;
  for (let i = 0; i < walkTime / 0.04; i++) {
    stepKitchen(game, atlas, 0.04, { moveX: 0, moveZ: 0 });
  }
  const wx = game.chef.x - game.width / 2;
  const wz = game.chef.z - game.height / 2;
  assert.ok(Math.hypot(wx - 2.5, wz - 9.5) < 0.05, `Expected chef near outdoor target (2.5, 9.5), got (${wx}, ${wz})`);
});

test('walking out from spawn routes around the pass and back to the selected crate', () => {
  setWorldColliders([{kind: 'circle', cx: -2.5, cz: 5.5, r: 0.65}]);
  try {
    for (const hz of [10, 60, 120]) {
      const game = createKitchenGame(atlas, 'free');
      const c = game.chef;
      commandChefToWorldPoint(game, 0, 8);
      for (let i = 0; i < hz * 6; i++) {
        stepKitchen(game, atlas, 1 / hz, { moveX: 0, moveZ: 0 });
        assert.ok(c.z < 6 || c.z >= 7 || c.x < 4 || c.x >= 9, 'Crossed the serving counter');
      }
      assert.ok(Math.hypot(c.x - 6, c.z - 11.5) < 0.05);
      commandChefToTile(game, 2, 0);
      for (let i = 0; i < hz * 8; i++) stepKitchen(game, atlas, 1 / hz, { moveX: 0, moveZ: 0 });
      assert.equal(c.holding?.kind, 'whole_fruit');
      assert.equal(game.events.filter(e => e.type === 'pickup').length, 1);
    }
  } finally {
    setWorldColliders([]);
  }
});

test('a tap at a bollard edge adjusts the destination, a blocked tap cancels stale interactions', () => {
  setWorldColliders([{kind: 'circle', cx: -2.5, cz: 7, r: 0.24}]);
  try {
    const game = createKitchenGame(atlas, 'free');
    commandChefToWorldPoint(game, -3, 7);
    for (let i = 0; i < 150; i++) stepKitchen(game, atlas, 0.04, { moveX: 0, moveZ: 0 });
    assert.ok(Math.hypot(game.chef.x - 3, game.chef.z - 10.5) < 0.15);
    commandChefToTile(game, 1, 0);
    assert.ok(game.chef.interactGoal);
    commandChefToWorldPoint(game, -2.5, 7);
    assert.equal(game.chef.path.length, 0);
    assert.equal(game.chef.interactGoal, null);
  } finally {
    setWorldColliders([]);
  }
});

test('anti-stuck safety push-out frees chef if a dynamic NPC brushes into their footprint', () => {
  const game = createKitchenGame(atlas, 'free');
  setWorldColliders([]);
  game.chef.x = 6.0;
  game.chef.z = 9.0; // world (0, 5.5)
  setDynamicColliders([{ kind: 'circle', cx: 0, cz: 5.5, r: 0.34 }]);
  stepKitchen(game, atlas, 0.04, { moveX: 0, moveZ: 0 });
  const wx = game.chef.x - game.width / 2;
  const wz = game.chef.z - game.height / 2;
  assert.ok(Math.hypot(wx, wz - 5.5) >= 0.34, `Chef should be pushed cleanly clear of dynamic collider`);
  setDynamicColliders([]);
});

test('clicking an indoor fruit crate while outdoors routes cleanly through the open doorway', () => {
  const game = createKitchenGame(atlas, 'free');
  setWorldColliders([]);
  setDynamicColliders([]);
  game.chef.x = 2.5;
  game.chef.z = 9.0; // outdoors on the terrace
  commandChefToTile(game, 1, 0); // indoor Strawberry Crate
  for (let i = 0; i < 160; i++) {
    stepKitchen(game, atlas, 0.04, { moveX: 0, moveZ: 0 });
  }
  assert.equal(game.chef.holding?.kind, 'whole_fruit');
});

test('barista can sit on a park bench to relax and stands cleanly back up on WASD or standUp', () => {
  const game = createKitchenGame(atlas, 'free');
  setWorldColliders([]);
  game.chef.x = 7.2;
  game.chef.z = 15.0; // standing near bench at (1.2, 12.5)
  sitOnBench(game, 1.2, 12.5, 0.46, 0);
  assert.ok(game.chef.seated !== null);
  assert.equal(game.chef.y, 0.46);
  stepKitchen(game, atlas, 0.05, { moveX: 0, moveZ: 0 });
  assert.ok((game.chef.seated?.sipPhase ?? 0) > 0);
  // Pressing WASD stands cleanly back up at the saved safe standing spot
  stepKitchen(game, atlas, 0.05, { moveX: 1, moveZ: 0 });
  assert.equal(game.chef.seated, null);
  // Explicit standUpFromBench works cleanly too
  sitOnBench(game, 1.2, 12.5, 0.46, 0);
  standUpFromBench(game);
  assert.equal(game.chef.seated, null);
});
