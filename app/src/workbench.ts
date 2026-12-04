import { VoxelWorld, CAMERA_FOV, PUBLIC_URL, cube, transformed, add, point, rotate, phase, clamp, mix, choose, noise, vMix, makeStage, makeFruit, makeKnife, makeBlender, makeCarton, makeDrink, aabb, stream, JAR, CUP_X, CUP_Z, C, vesselFootprint, extrudeFootprint, type Cube, type V3, type Transform } from './world.js';
import { getRecipe, type Recipe } from './recipes.js';
import { createOutroPlan, sampleOutro, outroProgress, outroCamera, type OutroPlan } from './outro.js';
import { motorMotion, ramp, settleUp, pathAt } from './motion.js';
import { WASH, PITCHER_SCALE, buildWashProfile, makePitcher, washScene, washMouth, pitcherTransform, washWet, type WashProfile, type WashImpact } from './wash.js';
declare const THREE: any;

/** All bench geometry is separate from the demonstrated food preparation.
 * The square working insert is also the final code surface; no finder patterns
 * are present in the opening. Equipment and stock live outside the motion aisle.
 */
function wbStage(): {base:Cube[];tiles:Cube[];decor:Cube[]} {
  const original=makeStage(); const base:Cube[]=[],decor:Cube[]=[];
  // A broad butcher-block island. Top remains at .05, preserving v4 clearances.
  for(let x=-11;x<=11;x++)for(let z=-9;z<=9;z++){
    const px=x*.4,pz=z*.4;
    if(Math.abs(px)<3.21&&Math.abs(pz)<3.21)continue;
    base.push(cube([px,-.06,pz],[.401,.22,.401],choose(['#caa577','#d2b083','#d9b990'],x*17+z*5),{role:'base'}));
  }
  base.push(cube([0,-.64,0],[9.2,.97,7.5],'#819185',{role:'base'}));
  for(const x of [-3,0,3]){
    base.push(cube([x,-.58,3.80],[2.78,.71,.10],'#91a08e',{role:'base'}));
    base.push(cube([x,-.41,3.88],[.72,.08,.12],'#d5c18e',{role:'base'}));
  }
  for(const x of [-3.93,3.93])for(const z of [-3.08,3.08])base.push(cube([x,-1.40,z],[.46,.76,.46],'#9b7650',{role:'base'}));
  base.push(...original.base);
  // Tool rail where the bench's own tools live between uses: the knife hangs blade-down
  // beside a wooden spoon, the rinse pitcher stands on the plinth next to a cup of straws.
  // Kept out of the back corner so it is not hidden behind the fruit from the resting camera.
  const rail:Cube[]=[];
  rail.push(cube([0,.11,0],[1.70,.12,.56],'#b2895f',{role:'decor'}));
  for(const dx of [-.78,.78])rail.push(cube([dx,1.20,0],[.14,2.06,.14],'#9c7a52',{role:'decor'}));
  rail.push(cube([0,2.22,0],[1.70,.12,.16],'#b2895f',{role:'decor'}));
  for(const dx of [-.26,.04])rail.push(cube([dx,2.10,.06],[.06,.12,.06],'#5f6a63',{role:'decor'}));
  rail.push(cube([.04,1.78,.06],[.07,.60,.07],'#c8a26a',{role:'decor'}));
  rail.push(cube([.04,1.42,.08],[.18,.14,.10],'#c8a26a',{role:'decor'}));
  rail.push(cube([-.54,.32,.06],[.28,.30,.28],'#e3e6da',{role:'decor'}));
  [['#e0b7ae',-.07,.10],['#f3e5c8',.02,-.06],['#a9c9c0',.08,.08]].forEach(([col,dx,tilt])=>rail.push(cube([-.54+(dx as number),.62,.06],[.05,.56,.05],col as string,{role:'decor',r:[0,0,tilt as number]})));
  // The knife (first hook) and the rinse pitcher (right end of the plinth) are live tools,
  // placed every frame by WorkbenchWorld: RACK_KNIFE / RACK_PITCHER are their home poses.
  add(decor,rail,{p:[-3.60,0,3.40]},'decor');
  // A tiny potted herb and towels, not flowers scattered through a machine path.
  // Herb pot sits forward of the soft-serve cup's entry lane (x from 3.8 at z 1.9).
  decor.push(cube([4.15,.23,2.95],[.62,.35,.60],'#c19b78',{role:'decor'}));
  for(let i=0;i<7;i++)decor.push(cube([4.15+(i%3-1)*.2,.51+Math.floor(i/3)*.18,2.95+(i%2)*.15],.23,choose(C.grass,i),{role:'decor'}));
  for(let i=0;i<3;i++)decor.push(cube([-4,.14+i*.12,1.68],[.83,.12,.83],i%2?'#dadbc6':'#f0ebdc',{role:'decor'}));
  return {base,tiles:original.tiles,decor};
}
interface WBProduce {body:Cube[]; top:Cube[]; pit:Cube[];}
function wbProduce(kind:string): WBProduce {
  const body:Cube[]=[],top:Cube[]=[],pit:Cube[]=[]; const u=.255;
  if(kind==='strawberry'){
    for(let y=0;y<10;y++){
      const ry=.30+y*u,rad=.29+.073*y-(Math.max(0,y-7)*.13);
      for(let x=-4;x<=4;x++)for(let z=-4;z<=4;z++){
        const px=x*u,pz=z*u,d=Math.hypot(px,pz); if(d>rad)continue;
        const skin=d>rad-u*.9||y===0||y===9;
        body.push(cube([px,ry,pz],u*1.004,skin?choose(['#ad4f4c','#c6675e','#d47868'],x*9+z*3+y):choose(['#efbcb0','#eaaa9f','#f5cabe'],x*12+y+z),{part:skin?'produce-skin':'produce-flesh'}));
        if(skin&&z>=0&&(x+y+z)%5===0)body.push(cube([px,ry,pz+.137],[.066,.091,.019],'#efd095',{part:'seed'}));
      }
    }
    for(const [x,z]of [[0,0],[-.3,0],[.3,0],[0,-.3],[0,.3],[-.48,.12],[.48,-.12]])top.push(cube([x,2.83,z],[.35,.14,.31],choose(C.green,Math.floor(x*30+z*22)),{part:'calyx'}));
    top.push(cube([0,3.04,0],[.17,.33,.17],'#728553'));
  }else{
    for(let y=0;y<12;y++)for(let x=-5;x<=5;x++)for(let z=-3;z<=3;z++){
      const px=x*u,pz=z*u,py=.32+y*u;
      const d=(px+.11*Math.sin(y*.3))**2/1.02**2+(pz/.68)**2+((py-1.72)/1.56)**2;
      if(d>1)continue;
      const coat=d>.59||y<1||y>10;
      const color=coat?choose(['#c29a43','#d3aa47','#dca956','#c48a49'],x*8+z*3+y):choose(['#f2c35d','#f4ce74','#eab044'],x+y*5+z),part=coat?'produce-skin':'produce-flesh';
      // The stone is a flat lens one voxel thick, parallel to the two cuts. It leaves with its
      // own centre slice (flesh rim and skin edge), so both cheeks keep flat, matching faces.
      if(x===0){
        const stone=((py-1.70)/1.02)**2+(pz/.53)**2<=1;
        pit.push(cube([px,py,pz],u*1.004,stone?choose(['#d9c48f','#cbb076','#e0cd9c'],y*5+z):color,{part:stone?'mango-pit':part}));
        continue;
      }
      body.push(cube([px,py,pz],u*1.004,color,{part}));
    }
    top.push(cube([-.12,3.39,0],[.18,.33,.16],'#86613e'));
  }
  return {body,top,pit};
}
function wbIceMachine(): {body:Cube[];cover:Cube[];lever:Cube[]} {
  const body:Cube[]=[],cover:Cube[]=[],lever:Cube[]=[];
  body.push(cube([0,.14,0],[2.21,.18,1.83],'#52625a',{role:'freezer-body'}));
  body.push(cube([0,1.35,0],[2.02,2.21,1.54],'#e1dfce',{role:'freezer-body'}));
  body.push(cube([0,.79,.80],[1.76,.74,.08],'#94a89e',{role:'freezer-body'}));
  for(let i=0;i<5;i++)body.push(cube([0,.5+i*.13,.862],[1.24,.035,.037],'#6f8177',{role:'freezer-body'}));
  body.push(cube([0,2.55,0],[2.15,.25,1.68],'#9aafa7',{role:'freezer-body'}));
  // An overhead front outlet: cup paths clear the cabinet, even at widest orbit.
  body.push(cube([0,2.56,1.35],[.43,.31,1.07],'#8d9f95',{role:'nozzle'}));
  body.push(cube([0,2.43,1.90],[.31,.30,.31],'#72867d',{role:'nozzle'}));
  body.push(cube([0,2.235,1.90],[.20,.10,.20],'#4d6155',{role:'nozzle'}));
  body.push(cube([.62,2.01,.821],[.43,.30,.05],'#63786b',{role:'freezer-body'}));
  for(let i=0;i<4;i++)body.push(cube([-.67+i*.15,1.97,.83],[.085,.10,.045],'#c1d7cf',{role:'cold-led',part:String(i)}));
  body.push(cube([0,2.80,0],[1.46,.17,1.19],'#afbdb0',{role:'hopper'}));
  for(const x of [-.76,.76])body.push(cube([x,3.19,0],[.06,.63,1.22],'#cbdcd0',{role:'hopper',glass:true}));
  for(const z of [-.61,.61])body.push(cube([0,3.19,z],[1.52,.63,.06],'#cbdcd0',{role:'hopper',glass:true}));
  for(const x of [-.76,.76])body.push(cube([x,3.53,0],[.10,.10,1.30],'#b4c4b6',{role:'hopper'}));
  for(const z of [-.61,.61])body.push(cube([0,3.53,z],[1.56,.10,.10],'#b4c4b6',{role:'hopper'}));
  cover.push(cube([0,3.69,0],[1.73,.18,1.50],'#6d8376',{role:'freezer-cover'}));
  cover.push(cube([0,3.86,0],[.39,.19,.36],'#4f6257',{role:'freezer-cover'}));
  lever.push(cube([.43,2.89,1.31],[.15,.74,.15],'#738579',{role:'lever'}));
  lever.push(cube([.43,3.30,1.31],[.25,.16,.25],'#40584c',{role:'lever'}));
  return {body,cover,lever};
}
function wbIceCup(): Cube[] {
  const out:Cube[]=[],f=vesselFootprint(.19,3);
  // One common cavity on every level. The previous radius-threshold rings
  // were diagonally disconnected and cut through the deposited ice voxels.
  out.push(...extrudeFootprint(f.outer,f.unit,f.offset,.087,.227,'#ded5bf',{role:'ice-cup',part:'sealed-bottom'}));
  const bands:[number,number,string][]=[[.227,.49,'#efe8d6'],[.49,.635,'#a8b6a0'],[.635,.915,'#efe8d6'],[.915,.962,'#f5efdf']];
  for(const [low,high,color]of bands)out.push(...extrudeFootprint(f.wall,f.unit,f.offset,low,high,color,{role:'ice-cup',part:low===.915?'sealed-rim':'sealed-wall'}));
  return out;
}
// Ordered helix deposition, plus inner core. Analytic positions allow reverse seek.
function wbIceVoxels(recipe:Recipe): Cube[] {
  const cells=new Map<string,Cube>(),u=.16;
  const put=(x:number,y:number,z:number,born:number):void=>{
    const key=`${x},${y},${z}`;const old=cells.get(key);
    if(old&&Number(old.part)<=born)return;
    cells.set(key,cube([x*u,.32+y*u,z*u],[u*1.001,u*1.001,u*1.001],choose(recipe.colors,x*11+z*3+y*7),{role:'ice-cream',part:String(born)}));
  };
  for(let y=0;y<4;y++)for(let x=-2;x<=2;x++)for(let z=-2;z<=2;z++)if(Math.hypot(x,z)<=2)put(x,y,z,y*.024);
  // Voxelise the swept extrusion on one lattice. No dense overlapping boxes:
  // the former curve samples produced coplanar flickering and fine stripes.
  for(let i=0;i<150;i++){
    const v=i/149,a=v*Math.PI*2*3.1,rad=.32*(1-v)+.018;
    const pos:V3=[rad*Math.cos(a),.91+v*1.02,rad*Math.sin(a)];
    const ix=Math.round(pos[0]/u),iy=Math.round((pos[1]-.32)/u),iz=Math.round(pos[2]/u);
    for(let dx=-1;dx<=1;dx++)for(let dy=-1;dy<=1;dy++)for(let dz=-1;dz<=1;dz++){
      const d=Math.hypot((ix+dx)*u-pos[0],.32+(iy+dy)*u-pos[1],(iz+dz)*u-pos[2]);
      if(d<=.148*(1-v*.28))put(ix+dx,iy+dy,iz+dz,.10+v*.865);
    }
  }
  for(let y=4;y<=9;y++)put(0,y,0,.10+(y-4)/6*.85);
  return [...cells.values()];
}


const SHELF_CAPACITY=4;
// Where the stream lands, per fruit: clear of the avocado leaves and the strawberry calyx,
// on the mango's wide camera-side shoulder.
const WASH_IMPACT:Record<string,WashImpact>={avocado:{heading:1.70,radius:.38},strawberry:{heading:1.70,radius:.56},mango:{heading:.35,radius:.45}};
// Tool rail home poses (rail origin -3.60,0,3.40): knife hanging blade-down from the first
// hook, pitcher standing at the right end with its spout toward the counter.
const KNIFE_SCALE=.55;
const RACK_KNIFE:Transform={p:[-3.86,1.18,3.46],r:[0,0,Math.PI/2],s:KNIFE_SCALE};
const RACK_PITCHER:Transform={p:[-3.24,.17+.45*PITCHER_SCALE,3.42],r:[0,-Math.PI/2,0],s:PITCHER_SCALE};
type Q=[number,number,number,number];
const qEuler=(r:V3):Q=>{const q=new THREE.Quaternion().setFromEuler(new THREE.Euler(...r));return [q.x,q.y,q.z,q.w];};
const qSlerp=(a:Q,b:Q,u:number):Q=>{const q=new THREE.Quaternion(...a).slerp(new THREE.Quaternion(...b),clamp(u));return [q.x,q.y,q.z,q.w];};
/** Rigid placement with a quaternion, for tool flights that turn between two Euler poses. */
function placeQ(out:Cube[],source:Cube[],p:V3,q:Q,s:number,role:string,part?:string):void{
  const rot=new THREE.Quaternion(...q),v=new THREE.Vector3();
  for(const c of source){v.set(c.p[0]*s,c.p[1]*s,c.p[2]*s).applyQuaternion(rot);out.push({...c,p:[v.x+p[0],v.y+p[1],v.z+p[2]],s:[c.s[0]*s,c.s[1]*s,c.s[2]*s],r:undefined,q,role,part:part??c.part});}
}
function wbServingRack(): Cube[] {
  const out:Cube[]=[];
  // A compact two-by-two serving rack occupies the right rear corner. It replaces
  // the former decorative stock there and stays clear of the centre machine lane.
  out.push(cube([3.67,.13,-2.93],[1.62,.12,1.74],'#9d7957',{role:'serving-rack'}));
  out.push(cube([3.67,.22,-2.93],[1.46,.08,1.58],'#d0ad7e',{role:'serving-rack'}));
  for(const [x,z] of [[2.95,-3.72],[4.39,-3.72],[2.95,-2.14],[4.39,-2.14]]){
    out.push(cube([x,.07,z],[.10,.35,.10],'#7c6f5c',{role:'serving-rack'}));
  }
  return out;
}
function wbServingProduct(recipe:Recipe,slot:number):Cube[]{
  const slots:V3[]=[[3.28,.30,-3.30],[4.05,.30,-3.30],[3.28,.30,-2.56],[4.05,.30,-2.56]];
  const [x,y,z]=slots[Math.max(0,Math.min(SHELF_CAPACITY-1,slot))];
  const out:Cube[]=[];
  if(recipe.family==='shake'){
    const fluid=recipe.colors[1]??recipe.accent;
    out.push(cube([x,y+.05,z],[.50,.10,.50],'#aab8ad',{role:'shelf-product',part:`${slot}:${recipe.id}:cup-base`}));
    for(let k=0;k<5;k++)out.push(cube([x,y+.1825+k*.16,z],[.43,.155,.43],choose(recipe.colors,k+2),{role:'shelf-product',part:`${slot}:${recipe.id}:drink`}));
    out.push(cube([x,y+.96,z],[.43,.10,.43],recipe.pale,{role:'shelf-product',part:`${slot}:${recipe.id}:foam`}));
    for(let k=0;k<4;k++)out.push(cube([x+.12+k*.018,y+.98+k*.15,z-.08],[.065,.155,.065],k%2?'#f3e5c8':'#ad654d',{role:'shelf-product',part:`${slot}:${recipe.id}:straw`}));
    // Miniature display servings also have walls, not naked stacks of liquid.
    for(const side of [-1,1]){
      out.push(cube([x+side*.24,y+.57,z],[.025,.94,.505],'#bdcec5',{glass:true,role:'shelf-product',part:`${slot}:${recipe.id}:wall`}));
      out.push(cube([x,y+.57,z+side*.24],[.455,.94,.025],'#bdcec5',{glass:true,role:'shelf-product',part:`${slot}:${recipe.id}:wall`}));
      out.push(cube([x+side*.24,y+1.05,z],[.025,.03,.505],'#d8e2d5',{role:'shelf-product',part:`${slot}:${recipe.id}:rim`}));
      out.push(cube([x,y+1.05,z+side*.24],[.455,.03,.025],'#d8e2d5',{role:'shelf-product',part:`${slot}:${recipe.id}:rim`}));
    }
  }else{
    out.push(cube([x,y+.08,z],[.50,.10,.50],'#ded5bf',{role:'shelf-product',part:`${slot}:${recipe.id}:cup-base`}));
    for(let k=0;k<3;k++)for(const side of [-1,1]){
      const color=k===1?'#a7b59e':'#eee7d4',extra={role:'shelf-product',part:`${slot}:${recipe.id}:cup-wall`};
      out.push(cube([x+side*.225,y+.20+k*.14,z],[.05,.14,.50],color,extra));
      out.push(cube([x,y+.20+k*.14,z+side*.225],[.40,.14,.05],color,extra));
    }
    // A half-scale copy of the served soft-serve: a tight helix rope that starts inside the
    // rim and tapers to a tip, plus its wafer. The former six offset blocks read as a leaning
    // stack of boxes rather than a swirl.
    for(let k=0;k<=15;k++){
      const v=k/15,a=v*Math.PI*2*2.6,rad=.15*(1-v)+.02,size=.13*(1-.28*v);
      out.push(cube([x+Math.cos(a)*rad,y+.50+v*.56,z+Math.sin(a)*rad],[size,size*1.15,size],choose(recipe.colors,k),{role:'shelf-product',part:`${slot}:${recipe.id}:ice`}));
    }
    out.push(cube([x+.10,y+1.02,z-.02],[.09,.30,.04],recipe.id==='chocolate'?'#624237':'#bf995e',{role:'shelf-product',part:`${slot}:${recipe.id}:wafer`,r:[0,.2,-.24]}));
  }
  return out;
}

export class WorkbenchWorld extends VoxelWorld {
  protected outroPlan:OutroPlan|null=null;
  private flatUniform={value:0};
  recipe: Recipe = getRecipe('avocado');
  protected produce:WBProduce=wbProduce('strawberry');
  protected iceRig=wbIceMachine(); protected iceCup=wbIceCup(); protected iceFood:Cube[]=[];
  protected servingRack=wbServingRack(); protected shelfIds:string[]=[];
  protected pitcher=makePitcher(); protected washProfile:WashProfile|null=null;
  constructor(host:HTMLElement){super(host);this.stage=wbStage();this.floor.position.y=-1.81;
    // Keep one material/mesh from lit 3D to a scannable, unlit code. No last-frame swap.
    const uniform=this.flatUniform;
    this.solid.material.onBeforeCompile=(shader:any)=>{
      shader.uniforms.uOutroFlat=uniform;
      shader.fragmentShader='uniform float uOutroFlat;\n'+shader.fragmentShader;
      shader.fragmentShader=shader.fragmentShader.replace('#include <output_fragment>',
        'outgoingLight = mix(outgoingLight, diffuseColor.rgb, uOutroFlat);\n#include <output_fragment>');
    };
    this.solid.material.customProgramCacheKey=()=> 'workbench-continuous-outro-v14';
    this.setRecipe('avocado');
  }
  setUrl(url:string):void{
    super.setUrl(url);
    if(this.recipe)this.outroPlan=createOutroPlan(this.sceneAt(35.9,0),this.matrix);
  }
  protected morphAt(legacyTime:number):Cube[]{
    if(!this.outroPlan)return super.morphAt(legacyTime);
    return sampleOutro(this.outroPlan,legacyTime+12);
  }
  setRecipe(id:string):void {
    this.recipe=getRecipe(id);this.produce=wbProduce(this.recipe.ingredient);
    this.washProfile=this.recipe.id==='avocado'?buildWashProfile([...this.fruit.shell[0],...this.fruit.shell[1]],this.fruit.stem):buildWashProfile([...this.produce.body,...this.produce.pit],this.produce.top);
    this.iceFood=wbIceVoxels(this.recipe);this.setUrl(this.url);
    this.renderer?.domElement.setAttribute('aria-label',this.recipe.name+'制作工作台，可拖动查看');
  }
  setQuality(low:boolean):void {this.renderer.setPixelRatio(low?1:Math.min(window.devicePixelRatio||1,1.6));this.renderer.shadowMap.enabled=!low;this.resize();}
  setShelf(ids:string[]):void {
    this.shelfIds=ids.slice(-SHELF_CAPACITY).map(id=>getRecipe(id).id);
    // Refresh the morph snapshot so the currently displayed servings become
    // source voxels if the user explicitly chooses the QR reveal.
    this.setUrl(this.url);
  }
  getShelf():string[]{return [...this.shelfIds];}
  protected addServingShelf(out:Cube[]):void{
    add(out,this.servingRack,{},'serving-rack');
    this.shelfIds.forEach((id,i)=>add(out,wbServingProduct(getRecipe(id),i)));
  }
  protected sceneAt(t:number,idle:number):Cube[]{
    // super() prepares its snapshot before subclass fields have initialised.
    if(!this.recipe)return super.sceneAt(t,idle);
    if(this.recipe.family==='ice')return this.iceScene(t);
    const original=super.sceneAt(t,idle);
    const newFruit=this.recipe.id!=='avocado';
    // The knife is drawn here for every recipe (it lives on the tool rail); the base scene's own is dropped.
    let out=original.filter(c=>c.role!=='knife'&&(!newFruit||!(c.role?.startsWith('shell')||c.role?.startsWith('flesh')||['stem','pit'].includes(c.role??''))));
    if(newFruit&&t<12.3)this.prepareProduce(out,t);
    if(newFruit)out=out.map(c=>{
      const role=c.role??'';
      if(role==='blender-fluid'||role==='drink-fluid'||role==='shake-stream'||role.startsWith('chunk'))return {...c,color:choose(this.recipe.colors,Math.floor(c.p[0]*31+c.p[1]*11+c.p[2]*7))};
      if(role==='garnish')return {...c,color:this.recipe.id==='mango'?'#d8a24a':'#b66760'};
      return c;
    });
    const impact=WASH_IMPACT[this.recipe.id]??WASH_IMPACT.avocado;
    if(this.washProfile){
      add(out,this.pitcher,pitcherTransform(t,washMouth(this.washProfile,impact),RACK_PITCHER,this.motionIntensity),'tool-pitcher');
      const wet=washWet(t);
      if(wet>0)out=out.map(c=>{const role=c.role??'';return role.startsWith('shell')||role==='stem'||role==='produce-top'||(role==='produce'&&c.part==='produce-skin')?{...c,color:this.blendColor(c.color,'#1f2a2c',.24*wet)}:c;});
      washScene(out,t,this.washProfile,impact);
    }
    this.knifeTool(out,t);
    this.addServingShelf(out);
    return out;
  }
  protected prepareProduce(out:Cube[],t:number):void{
    const isMango=this.recipe.id==='mango';
    // Mango cheeks do not separate until both parallel cuts are complete and the blade has cleared.
    const cut=phase(t,isMango?7.62:7.0,9.15),dice=isMango?phase(t,11.45,12.3):phase(t,10.85,12.3);
    // Strawberries are blended with their skin. Mango cheeks are peeled first, so only
    // their flesh is diced; the skin goes through peelMango below.
    const bodies=isMango?this.produce.body.filter(c=>c.part!=='produce-skin'):this.produce.body;
    // Use the proven v4 chunk landing layout, but start from this actual fruit.
    const targets=super.sceneAt(12.3,0).filter(c=>c.role?.startsWith('chunk'));
    const count=Math.max(bodies.length,targets.length);
    for(let i=0;i<count;i++){
      const src=bodies[i%bodies.length],side=src.p[0]<0?-1:1;
      const start:V3=[src.p[0]+side*.86*cut,src.p[1],src.p[2]];
      if(dice===0&&i>=bodies.length)continue;
      const dst=targets[i%targets.length],extra=i>=targets.length;
      const targetScale:V3=extra?[.001,.001,.001]:[...dst.s];
      const initialScale=i<bodies.length?src.s:src.s.map(s=>s*.001) as V3;
      const p=vMix(start,dst.p,dice);p[1]+=.24*Math.sin(Math.PI*dice);
      out.push(cube(p,vMix(initialScale,targetScale,dice),this.blendColor(src.color,choose(this.recipe.colors,i),dice),{role:'produce',part:src.part}));
    }
    if(isMango)this.peelMango(out,t,cut);
    const topLift=phase(t,4.2,5.35),leave=phase(t,5.55,6.55);
    add(out,this.produce.top,{p:[2.7*leave,1.2*topLift+.8*leave,0],s:1-phase(t,6.2,6.6)},'produce-top');
    if(isMango){
      const pitLift=phase(t,9.4,10.2),pitLeave=phase(t,10.3,11.1);
      add(out,this.produce.pit,{p:[0,1.4*pitLift,-3.5*pitLeave],s:1-phase(t,10.8,11.15)},'produce-pit');
    }
  }
  /** The one knife of the bench. It hangs on the tool rail, is fetched for the cut and flies
   * back to its hook afterwards; the cutting choreography itself is unchanged per fruit.
   * Flights slerp between the hanging pose and the working pose along a raised arc. */
  protected knifeTool(out:Cube[],t:number):void{
    const home=RACK_KNIFE.p as V3,homeQ=qEuler(RACK_KNIFE.r as V3),s=KNIFE_SCALE,id=this.recipe.id;
    const role=id==='avocado'?'knife':'produce-knife';
    // Off the hook forward first (clear of the rail), then up and across; the working pose is
    // entered from directly above, and left the same way.
    // Dock: level with the hook, in front of the rail. Leaving it the climb starts gently, so the
    // quintic never dips the tip toward the plinth; arriving, the last leg is a level slide onto the hook.
    const dock:V3=[home[0],home[1]+.02,home[2]-.85];
    const lead=(a:V3,b:V3,k:number):V3=>[(b[0]-a[0])*k,(b[1]-a[1])*k,(b[2]-a[2])*k];
    const fetch=(above:V3,target:V3,u:number):V3=>pathAt(u,[{t:0,p:home,v:lead(home,dock,1.2)},{t:.25,p:dock,v:[(above[0]-dock[0])*.4,.25,(above[2]-dock[2])*.4]},{t:.78,p:above,v:[0,-1.2,0]},{t:1,p:target}]);
    const stow=(from:V3,above:V3,u:number):V3=>pathAt(u,[{t:0,p:from,v:[0,1.2,0]},{t:.22,p:above,v:lead(above,dock,.6)},{t:.75,p:dock,v:lead(dock,home,1.3)},{t:1,p:home}]);
    let p:V3=home,q:Q=homeQ,part:string|undefined;
    if(id==='avocado'){
      // Circle cut: the blade tip touches the raised fruit's crown at 6.07, plunges to the
      // 5.22 start pose, circles once, withdraws along the same line and flies home.
      const go=phase(t,4.55,5.20),plunge=phase(t,5.20,5.35),cut=phase(t,5.35,7.10),draw=phase(t,7.10,7.25),back=phase(t,7.25,8.0);
      const a=cut*Math.PI*2,radius=1.55+.75*Math.pow(Math.max(0,Math.cos(a)),2);
      const cz=.32,touch:V3=[0,6.07,cz],above:V3=[0,6.6,cz];
      if(t>=4.55&&t<5.20)p=fetch(above,touch,go);
      else if(t>=5.20&&t<5.35)p=[0,mix(6.07,5.22,plunge),cz];
      else if(t>=5.35&&t<7.10){p=[radius*Math.sin(a),2.92+radius*Math.cos(a),cz];q=qEuler([0,0,Math.PI/2-a]);}
      else if(t>=7.10&&t<7.25)p=[0,mix(5.22,6.07,draw),cz];
      else if(t>=7.25&&t<8.0)p=stow(touch,above,back);
    }else if(id==='mango'){
      const go=phase(t,4.55,5.28),back=phase(t,7.42,8.15),workQ=qEuler([0,-Math.PI/2,0]);
      const leftDown=phase(t,5.28,5.93),leftUp=phase(t,5.93,6.20),transfer=phase(t,6.20,6.48),rightDown=phase(t,6.48,7.11),rightUp=phase(t,7.11,7.42);
      let x=-.52,y=mix(4.25,.38,leftDown);
      if(t>=5.93)y=mix(.38,4.25,leftUp);
      if(t>=6.20){x=mix(-.52,.52,transfer);y=4.25;}
      if(t>=6.48){x=.52;y=mix(4.25,.38,rightDown);}
      if(t>=7.11)y=mix(.38,4.25,rightUp);
      if(t>=4.55&&t<5.28){p=fetch([-.52,6.0,0],[-.52,4.25,0],go);q=qSlerp(homeQ,workQ,phase(go,.3,.9));}
      else if(t>=5.28&&t<7.42){p=[x,y,0];q=workQ;part=t<6.34?'mango-left-pass':'mango-right-pass';}
      else if(t>=7.42&&t<8.15){p=stow([.52,4.25,0],[.52,6.0,0],back);q=qSlerp(workQ,homeQ,phase(back,.05,.65));}
    }else{
      const go=phase(t,4.85,5.55),slice=phase(t,5.85,6.5),back=phase(t,6.5,7.4),workQ=qEuler([0,Math.PI/2,0]);
      if(t>=4.85&&t<5.55){p=fetch([0,5.9,0],[0,4.62,0],go);q=qSlerp(homeQ,workQ,phase(go,.3,.85));}
      else if(t>=5.55&&t<6.5){p=[0,4.62-4.02*slice,0];q=workQ;}
      else if(t>=6.5&&t<7.4){p=stow([0,.6,0],[0,5.6,0],back);q=qSlerp(workQ,homeQ,phase(back,.25,.65));}
    }
    placeQ(out,this.knife,p,q,s,role,part);
  }
  /** Mango skin: intact until both cheeks stand apart, then peeled in vertical strips, top to
   * bottom, six per cheek. Each piece lifts off along the fruit's outward normal, curls over,
   * settles on the counter and is cleared, all sampled from scene time. */
  protected peelMango(out:Cube[],t:number,cut:number):void{
    this.produce.body.forEach((c,i)=>{
      if(c.part!=='produce-skin')return;
      const side=c.p[0]<0?-1:1,[px,py,pz]=c.p;
      const start:V3=[px+side*.86*cut,py,pz];
      const row=Math.round((py-.32)/.255),strip=Math.min(5,Math.max(0,Math.floor((Math.atan2(pz,px*side)+Math.PI/2)/Math.PI*6)));
      const t0=9.72+strip*.14+(11-row)*.03,u=phase(t,t0,t0+.55),v=phase(t,t0+.55,t0+.82);
      if(u<=0){out.push({...c,p:start,role:'produce'});return;}
      if(v>=1)return;
      const g:V3=[px/(1.02*1.02),(py-1.72)/(1.56*1.56),pz/(.68*.68)],len=Math.hypot(...g)||1,n:V3=[g[0]/len,g[1]/len,g[2]/len];
      const lift=.40*u+.55*v,sag=.95*u*u+.9*v,s=c.s.map(x=>x*(1-v)) as V3;
      // A tumbling cube's lowest corner sits up to half its diagonal below its centre.
      const p:V3=[start[0]+n[0]*lift,Math.max(start[1]+n[1]*lift-sag,.05+s[1]*.87),start[2]+n[2]*lift];
      // Curl about the horizontal tangent; caps (normal nearly vertical) tumble about x instead.
      let ax:V3=[n[2],0,-n[0]];const al=Math.hypot(ax[0],ax[2]);ax=al<.05?[1,0,0]:[ax[0]/al,0,ax[2]/al];
      const angle=(1.1+.6*noise(i))*u+.8*v,h=Math.sin(angle/2);
      out.push(cube(p,s,c.color,{q:[ax[0]*h,0,ax[2]*h,Math.cos(angle/2)],role:'produce-peel'}));
    });
  }
  /** Independent chilled/extrusion path; no avocado blender recoloured as ice. */
  protected iceScene(t:number):Cube[]{
    const out:Cube[]=[]; add(out,this.stage.base);add(out,this.stage.tiles);add(out,this.stage.decor,{},'decor');
    const cold=phase(t,13,15)*(1-phase(t,20.6,22.0));
    const vib=motorMotion(21.08+clamp((t-13)/9)*3.17,this.motionIntensity);
    const depart=phase(t,32.1,33.7);
    const rig:Transform={p:[vib.p[0]*cold,(Math.max(0,vib.p[1])+.014*this.motionIntensity)*cold+.18*phase(t,31.6,32.1),-5.6*depart],r:[vib.r[0]*cold,0,vib.r[2]*cold],s:1-phase(t,33.2,33.8)};
    if(t<33.8){
      for(const c of this.iceRig.body){let cc=c;
        if(c.role==='cold-led')cc={...c,color:t>=13+Number(c.part)*1.2?'#81bdc4':'#c1d1c1'};
        out.push(transformed(cc,rig));
      }
      const open=phase(t,2.7,3.9)*(1-phase(t,11.3,12.6));
      const coverPath:Transform={p:[1.88*open,.90*open,-1.65*open]}; // park behind the carton lane, not inside it
      const cover:Cube[]=[];add(cover,this.iceRig.cover,coverPath);add(out,cover,rig);
      const leverAngle=-.58*phase(t,24.5,25)*(1-phase(t,30.7,31.2));
      const pivot:V3=[.43,2.54,1.31];const rp=rotate(pivot,[leverAngle,0,0]);
      const lever:Cube[]=[];add(lever,this.iceRig.lever,{p:pivot.map((v,i)=>v-rp[i]) as V3,r:[leverAngle,0,0]});add(out,lever,rig);
      // A visible reservoir; the lower freezing chamber is enclosed by the cabinet.
      const filled=phase(t,6.0,10.9),fed=phase(t,14,21),extrude=phase(t,25,30.8);
      const level=filled*(1-.53*fed-.40*extrude);
      for(let x=-2;x<=2;x++)for(let z=-2;z<=2;z++)if(level>.002){
        const h=.45*level;out.push(transformed(cube([x*.25,2.88+h/2,z*.20],[.253,h,.204],this.recipe.colors[1],{role:'ice-base'}),rig));
      }
      const spin=t<13?0:(t-13)*5.8*phase(t,13,14);
      if(t>=13&&t<22)for(let i=0;i<4;i++){
        const a=i*Math.PI/2+spin;out.push(transformed(cube([Math.cos(a)*.36,3.16,Math.sin(a)*.30],[.12,.06,.11],this.recipe.colors[(i+2)%4],{role:'churn'}),rig));
      }
    }
    // Cream carton lifts, pours into the open hopper, then returns to the counter.
    if(t<11.3){
      const lift=phase(t,4,5.7),ret=phase(t,10.55,11.3);
      const cartonPose=(at:number):Transform=>{const l=phase(at,4,5.7),r=phase(at,10.55,11.3);return{p:[mix(2.80,1.16,l)+2.8*r,mix(.53,4.36,l),0],r:[0,0,.90*l*(1-r)],s:.78*(1-r)};};
      add(out,this.carton,cartonPose(t),'cream-carton');
      stream(out,t,5.9,10.05,born=>point([-.55,.55,0],cartonPose(born)),-.55,3.13,'#f2e8d0','cream-stream',.12);
    }
    if(t>=8.0&&t<11.2){
      for(let i=0;i<18;i++){
        const born=8.05+i*.095,u=clamp((t-born)/.62);if(t<born||u>=1)continue;
        out.push(cube([.12*Math.sin(i*2),4.55-1.31*u*u,.22*Math.cos(i)],this.recipe.id==='chocolate'?.115:.064,this.recipe.id==='chocolate'?'#6d4839':'#785b39',{role:'flavour'}));
      }
    }
    if(t>=22.5){
      const entry=phase(t,22.5,24.1),p=clamp((t-25)/5.8),v=clamp((p-.1)/.9),theta=v*Math.PI*2*3.1;
      const rad=.32*(1-v)+.018;
      // Local helix deposition point is brought exactly below the fixed nozzle.
      const engage=phase(t,24.4,25.0),release=phase(t,30.8,31.45),show=phase(t,33.8,34.75);
      const servingScale=.96; // keep the actual cup/product size constant; presentation is translation only.
      const px=-servingScale*rad*Math.cos(theta)*engage*(1-release);
      const pz=1.90-servingScale*rad*Math.sin(theta)*engage*(1-release);
      const tr:Transform={p:[mix(px+3.8*(1-entry),0,show),.05-.087*servingScale+.15*(1-entry),mix(pz,0,show)],s:servingScale};
      add(out,this.iceCup,tr);
      for(const c of this.iceFood){
        const born=Number(c.part),appear=phase(p,born,Math.min(1,born+.030));if(appear<=.001)continue;
        // Fresh extrusion grows upward from its contact patch instead of popping as a full cube.
        const lateral=Math.sqrt(appear);
        const cc={...c,p:[c.p[0],c.p[1]-c.s[1]*(1-appear)/2,c.p[2]] as V3,s:[c.s[0]*lateral,c.s[1]*appear,c.s[2]*lateral] as V3};
        out.push(transformed(cc,tr));
      }
      // Continuous clipped column: upper face touches the nozzle outlet and the final segment
      // is shortened to the rising soft-serve, so no full voxel flashes through either end.
      if(t>=25&&t<30.92){
        const localTop=p<.1?(.32+3*.16+.08)+(p/.1)*.08:(.91+v*1.02+.145);
        const top=tr.p![1]+servingScale*localTop,minY=top+.018,hi=2.185;
        const gate=phase(t,25,25.18)*(1-phase(t,30.68,30.92)),unit=.12;
        if(gate>.001&&hi>minY+.003)for(let y=minY;y<hi-.002;y+=unit){
          const segHi=Math.min(hi,y+unit),h=segHi-y;
          out.push(cube([0,y+h/2,1.90],[.11*gate,Math.max(.003,h),.11*gate],this.recipe.colors[1],{role:'ice-stream'}));
        }
      }
      const garnish=phase(t,35.0,35.65);
      if(garnish>0){const item=cube([.30,1.63+.68*(1-garnish),-.02],[.26,.83,.11],this.recipe.id==='chocolate'?'#624237':'#bf995e',{role:'ice-garnish',r:[0,.2,-.24]});out.push(transformed(item,tr));}
    }
    add(out,this.pitcher,RACK_PITCHER,'tool-pitcher');placeQ(out,this.knife,RACK_KNIFE.p as V3,qEuler(RACK_KNIFE.r as V3),KNIFE_SCALE,'tool-knife');
    this.addServingShelf(out);
    return out;
  }
  render(t:number,idle:number,orbit=0):void{
    const f=outroProgress(t),cubes=t<36?this.sceneAt(t,idle):this.morphAt(t-12);
    const solid=cubes.filter(c=>!c.glass&&c.s.every(v=>v>.002)),glass=cubes.filter(c=>c.glass&&c.s.every(v=>v>.002));
    this.flat.visible=false;this.solid.visible=true;this.glass.visible=f.glass>0;this.floor.visible=f.shadow>0;
    this.flatUniform.value=f.flat;this.glass.material.opacity=.32*f.glass;this.floor.material.opacity=.12*f.shadow;
    this.write(this.solid,solid);
    const cut=this.recipe.family==='shake'?phase(t,4.15,4.9)*(1-phase(t,7.8,8.6)):0;
    const view=outroCamera(t,this.width,this.height,orbit,cut,window.innerWidth<=800);
    this.camera.fov=CAMERA_FOV;this.camera.aspect=view.aspect;this.camera.updateProjectionMatrix();
    this.camera.position.set(...view.position);this.camera.lookAt(...view.target);
    this.writeGlass(glass);this.renderer.render(this.scene,this.camera);
  }
}
/** No WebGL needed for numeric tests. */
export function createBenchTestWorld(id='avocado'):WorkbenchWorld{
  const w=Object.create(WorkbenchWorld.prototype) as any;
  Object.assign(w,{url:PUBLIC_URL,motionIntensity:1,manualMotor:null,stage:wbStage(),fruit:makeFruit(),knife:makeKnife(),blender:makeBlender(),carton:makeCarton(),drink:makeDrink(),iceRig:wbIceMachine(),iceCup:wbIceCup(),servingRack:wbServingRack(),shelfIds:[],pitcher:makePitcher(),washProfile:null,matrix:[],qrCells:[],finalSources:[],finalTiles:[],colorCache:new Map(),paletteCache:new Map()});
  w.setRecipe(id);return w;
}
