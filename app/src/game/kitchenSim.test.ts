import { KnifeContact } from './knifeContact.ts';
import { KnifePress } from './knifePress.ts';
import { orientedCell, slicePiece, volume, mapVertices, type Piece, type V } from './fruitCuts.ts';
import {encodeMixToParams,decodeMixFromParams} from '../simulation/engine.ts';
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
  return {cells:[orientedCell(faces.map(f=>f.map(i=>p[i])),'red')],fruitId:id,flesh:'yellow',rinsed:true,fraction:1,cuts:0,x:0,y:0};
}

test('finite knife sweep conserves solid volume and follows the actual offset, angle and bent path',()=>{
  const fruit=block('test');
  assert.equal(volume(fruit.cells),8);
  assert.equal(slicePiece(fruit,[[-2,0],[0,0]]),null);
  assert.equal(slicePiece(fruit,[[-2,2],[2,2]]),null);
  const compare=(path:[number,number][],fraction:number)=>{
    const parts=slicePiece(fruit,path)!;
    assert.equal(parts.length,2);
    assert.ok(Math.abs(Math.min(...parts.map(p=>p.fraction))-fraction)<1e-5);
    assert.ok(Math.abs(parts.reduce((n,p)=>n+volume(p.cells),0)-8)<1e-5);
    assert.ok(parts.every(p=>p.cells.some(c=>c.some(f=>f.color==='yellow' && !f.hidden))));
    return parts;
  };
  compare([[-2,.5],[2,.5]],.25);
  compare([[-2,-1.5],[2,2.5]],.28125);
  compare([[-2,0],[-1,0],[0,.6],[1,0],[2,0]],.35);
  compare([[-.5,2],[-.5,0],[.5,0],[.5,2]],.25);
  compare([[-.5,-.5],[.5,-.5],[.5,.5],[-.5,.5],[-.5,-.5]],.25);
  const strips=slicePiece(fruit,[[-2,.45],[2,.45],[2,-.45],[-2,-.45]])!;
  assert.equal(strips.length,3);
  assert.ok(Math.abs(strips.reduce((sum,p)=>sum+volume(p.cells),0)-8)<1e-6);
  const half=compare([[-2,0],[2,0]],.5)[0];
  const quarter=slicePiece(half,[[0,-2],[0,2]])!;
  assert.ok(Math.abs(quarter[0].fraction-.25)<1e-6);
});

test('held blade must reach the wood and span the fruit to release only the intersected pieces', () => {
  const fruit = block('pear');
  const plated = block('apple');
  const pieces = [fruit, plated];
  const plate = new Set([plated]);
  const knife = new KnifeContact();
  const edge = (left:number, right:number, height:number) => ({
    a:[left,.5] as [number,number], b:[right,.5] as [number,number], height,
  });
  assert.equal(knife.advance(pieces, edge(-2,2,2.2), plate), null);
  assert.equal(knife.advance(pieces, edge(-2,2,.01), plate), null);
  assert.equal(knife.advance(pieces, edge(-2,.2,0), plate), null);
  knife.advance(pieces, edge(-2,.2,.12), plate);
  assert.equal(knife.advance(pieces, edge(.1,2,0), plate), null);
  const cut = knife.advance(pieces, edge(-2,.2,0), plate)!;
  assert.deepEqual(cut.filter(p=>p!==plated).map(p=>Math.round(p.fraction*100)).sort(), [25,75]);
  assert.equal(cut.filter(p=>p===plated).length, 1);
  assert.equal(knife.advance(cut, edge(-2,2,0), plate), null);
});

test('a tilted blade releases an upper corner above the wood only after traversing the last material',()=>{
  const piece=block('pear'), knife=new KnifeContact();
  // x = 1.5 - z intersects this cube only above z=0.5.
  const pose=(h:number)=>({a:[1.5-h,-3] as [number,number],b:[1.5-h,3] as [number,number],slope:1,height:h});
  for(const h of [2.2,1.5,1,.55]) assert.equal(knife.advance([piece],pose(h),new Set()),null);
  const parts=knife.advance([piece],pose(.48),new Set())!;
  assert.equal(parts.length,2);
  assert.ok(Math.abs(parts.reduce((v,p)=>v+volume(p.cells),0)-8)<1e-5);
  // This plane takes a right triangular prism of volume 2.25 from a cube of volume 8.
  assert.ok(Math.abs(Math.min(...parts.map(p=>p.fraction))-.28125)<1e-6);
  assert.equal(new KnifeContact().advance([piece],pose(.1),new Set()),null);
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

test('one stroke across both arms of a solid releases independent tips', () => {
  const shape=block('u');
  const cube=(x:number,y:number)=>mapVertices(shape.cells,p=>[p[0]*.5+x,p[1]*.5+y,p[2]*.5]);
  shape.cells=[...cube(-1,0),...cube(0,0),...cube(1,0),...cube(-1,1),...cube(1,1)];
  const pieces=slicePiece(shape,[[-2,.75],[2,.75]])!;
  assert.equal(pieces.length,3);
  assert.deepEqual(pieces.map(p=>Math.round(p.fraction*100)).sort((a,b)=>a-b),[15,15,70]);
});

test('mixed plate preserves selected geometry and relative volume through blender and share link',()=>{
  const g=createKitchenGame(atlas,'free'), board=getTile(g,2,3)!, blender=getTile(g,6,3)!;
  const a=slicePiece(block(g.crateFruits[0]),[[-2,.5],[2,.5]])!, b=slicePiece(block(g.crateFruits[1]),[[-2,0],[2,0]])!;
  board.board={pieces:[...a,...b],revision:0};
  assert.ok(takeCutPieces(g,board,new Set([a[0],b[0]])));
  assert.equal(board.board.pieces.length,2);
  interactPrimary(g,atlas,blender);
  assert.deepEqual(blender.blender!.pieces,[a[0],b[0]]);
  const mix=buildBlenderMixConfig(blender.blender!);
  assert.ok(Math.abs(mix.fruits[0].parts/mix.fruits[1].parts-.5)<.002);
  assert.deepEqual(decodeMixFromParams(encodeMixToParams(mix,'zh',atlas),atlas),mix);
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

  const pieces=slicePiece(block(chop.item!.fruitId),[[-2,0],[2,0]])!;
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
  for (let i = 0; i < 40; i++) {
    stepKitchen(game, atlas, 0.04, { moveX: 0, moveZ: 1 });
    if (game.chef.y < minStreetY) minStreetY = game.chef.y;
  }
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
  for (let i = 0; i < 60; i++) {
    stepKitchen(game, atlas, 0.04, { moveX: 0, moveZ: 0 });
  }
  const wx = game.chef.x - game.width / 2;
  const wz = game.chef.z - game.height / 2;
  assert.ok(Math.hypot(wx - 2.5, wz - 9.5) < 0.35, `Expected chef near outdoor target (2.5, 9.5), got (${wx}, ${wz})`);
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
