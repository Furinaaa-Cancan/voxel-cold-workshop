import { DrinkFlow, PlateLift, type DrinkStage } from '../game/drinkFlow.js';
import { BASE_LIQUIDS } from '../simulation/engine.ts';
import { blenderTextureKey, type KitchenGameState, type KitchenTile } from '../game/kitchenSim.js';
import type { KitchenScene } from '../scene/kitchenScene.js';
import type { WorkbenchSynth } from '../audio/synth.js';
import type { AtlasIndex } from '../types.js';
import type { CraftStepKind, ProcessStepPhoto } from './craftBooklet.js';
import type { kitchenKnife } from './kitchenKnife.js';
import './handcraft.css';

const chapters:Record<DrinkStage,[number,string,string]> = {
  fruit:[1,'选果','Pick fruit'], rinse:[2,'洗果','Rinse'], cut:[3,'切果装盘','Cut & plate'],
  load:[4,'倒入果肉','Add fruit'],base:[4,'挑选基底','Choose a base'],milk:[4,'加基底','Add base'],blend:[4,'搅打','Blend'],
  pour:[5,'装杯','Pour'],finish:[5,'今日特调','Your drink'],
};
const ui=(id:string)=>document.getElementById(id)!;
const clamp=(v:number)=>Math.min(1,Math.max(0,v));

export function handcraft(scene:KitchenScene,atlas:AtlasIndex,knife:ReturnType<typeof kitchenKnife>,
  synth:WorkbenchSynth, zh:()=>boolean,label:(tile:KitchenTile)=>string,
  capture:(step:CraftStepKind,cn:string,en:string,detail:string,detailEn:string,fruitId?:string,snapshot?:string)=>void,
  toast:(str:string)=>void,repeat:()=>void,openBook:(reshoot:boolean)=>void) {
  let flow:DrinkFlow|null=null;
  const root=ui('craft'),targets=ui('craft-targets'),hint=ui('craft-hint'),meter=ui('craft-meter');
  const next=ui('craft-next'),extra=ui('craft-add'),roam=ui('craft-roam'),stock=ui('craft-atlas');
  const overlay=ui('dissolve') as HTMLCanvasElement;
  const text=(cn:string,en:string)=>zh()?cn:en;
  let shot:DrinkStage|undefined;
  let time=0;
  let down:{id:number;x:number;y:number}|null=null;
  let x=0,y=0,ready=false,bound=false,rinsePhoto=false;
  let plate=new PlateLift();
  let chosen:KitchenTile|null=null;
  let pouredPhoto=false,reframed=false,swirlPhoto='';
  let previousView:Animation|undefined;

  function transition() {
    // Cut between separated counters under a brief photographic dissolve.
    // Only movements on one work surface use the live camera dolly.
    if(!matchMedia('(prefers-reduced-motion: reduce)').matches) {
      previousView?.cancel();
      scene.freezeView(overlay);
      overlay.hidden=false;
      previousView=overlay.animate([{opacity:1},{opacity:0}],{duration:270,easing:'ease-in-out',fill:'forwards'});
      previousView.onfinish=()=>{overlay.hidden=true;};
    }
    scene.changeShot();
  }

  function end() {
    if(!flow) return;
    release();
    if(knife.active()) knife.close();
    flow=null;shot=undefined;
    scene.studio.focus(null);
    transition();
    root.hidden=true;
    document.body.classList.remove('making');
    ui('canvas-host').style.cursor='';
  }
  function showPhoto(photo:ProcessStepPhoto,index:number) {
    const film=ui('craft-film');
    const still=document.createElement('img');
    still.src=photo.snapshotUrl;
    still.alt=text(photo.labelZh,photo.labelEn);
    if(film.children[index]) film.children[index].replaceWith(still);
    else film.append(still);
  }
  function start(game:KitchenGameState,photos:ProcessStepPhoto[]=[]) {
    const session=new DrinkFlow(game,atlas);
    if(!session.start()) {toast(text('先把手里的东西放在空台面上','Set your item on an empty counter first'));return;}
    flow=session;
    bound=reframed=false;
    document.body.classList.add('making');
    root.hidden=false;
    ui('craft-film').replaceChildren();
    photos.forEach(showPhoto);
    showShot();
    if(session.stage==='milk' && session.baseAmount>0) pouredPhoto=photos.some(p=>p.step==='base');
    if(session.stage==='pour' && session.fill>0) pouredPhoto=photos.some(p=>p.step==='pour');
    if(session.stage==='cut') knife.open(game,session.board);
  }

  function showShot() {
    if(!flow) return;
    const stage=flow.stage;
    const sameCounter=stage==='finish'&&shot==='pour' || stage==='blend'&&(shot==='milk'||shot==='load');
    if(shot && !sameCounter) transition();
    else if(!shot) scene.changeShot();
    shot=stage;
    time=0;chosen=null;ready=true;rinsePhoto=false;swirlPhoto='';
    if(stage==='load') plate=new PlateLift();
    down=null;x=y=0;pouredPhoto=false;
    scene.studio.focus(flow);
    if(stage==='fruit') scene.warmBench(flow.board);
    root.dataset.stage=stage;
    targets.replaceChildren();
    if(stage==='rinse') {
      const item=flow.sink.item;
      if(item?.kind==='whole_fruit') {
        const fruit=atlas.fruits.find(f=>f.id===item.fruitId)!;
        ready=false;
        const session=flow;
        void scene.studio.sink.prepare(fruit).then(()=>{
          if(session===flow && shot==='rinse') ready=true;
        }).catch(()=>{
          if(session===flow && shot==='rinse') {
            end();
            toast(text('水果未能载入，已留在水池。','Unable to load the fruit. It is in the sink.'));
          }
        });
      }
    }
    if(stage==='fruit'||stage==='base') {
      const row=stage==='fruit'?flow.crates:flow.taps;
      row.forEach((tile,i)=>{
        const tag=document.createElement('button');
        tag.type='button';tag.dataset.slot=String(i);
        tag.onclick=()=>select(tile);
        targets.append(tag);
      });
    }
    update();
  }

  function select(tile:KitchenTile) {
    if(!flow || chosen || time<.25) return;
    chosen=tile;
    time=0;
    scene.studio.select((shot==='fruit'?flow.crates:flow.taps).indexOf(tile));
    synth.playPickup();
    update();
  }

  function update() {
    if(!flow || !shot) return;
    const stage=shot;
    const [number,cn,en]=chapters[stage];
    const write=(node:HTMLElement,str:string)=>{if(node.textContent!==str)node.textContent=str;};
    write(ui('craft-no'),'0'+number+' / 05');
    write(ui('craft-name'),text(cn,en));
    write(stock,text('换水果','Fruit atlas'));
    write(roam,text('自由逛店','Explore'));
    stock.hidden=stage!=='fruit'||!!chosen;
    roam.hidden=stage==='cut';
    const b=flow.jar.blender!;
    const resting=!chosen && !down && !scene.studio.addingBase;
    extra.hidden=!((stage==='base'||stage==='blend') && resting && b.fruits.length<3 || bound);
    next.hidden=!(stage==='blend' && b.blendProgress>=15 && resting || bound);
    write(extra,bound?text('再做一杯','Make another'):text('再加一种水果','Another fruit'));
    write(next,bound ? (reframed ? text('拍下新封面','Use this cover') : text('翻开小册子','View booklet')) : text('去装杯','Pour now'));
    let line='',amount=-1;
    targets.hidden=!!chosen || time<.23;
    if(stage==='fruit'||stage==='base') {
      const row=stage==='fruit'?flow.crates:flow.taps;
      row.forEach((tile,i)=>{
        const button=targets.children[i] as HTMLElement;
        write(button,label(tile));
        const at=scene.projectTileTop(tile.x,tile.z,.88);
        button.style.left=at.x+'px';button.style.top=at.y+'px';
      });
      line=chosen?label(chosen):(stage==='fruit'?text('点一颗水果，开始今天的特调','Pick a fruit to start your drink'):text('点选基底，给果肉添一点风味','Choose a base to go with your fruit'));
    } else if(stage==='rinse') {
      amount=(flow.sink.rinseTimer??0)/1.3;
      line=!ready?text('取出水果…','Picking fruit…'):amount>=1?text('洗好了，去案板','Clean and ready to cut'):text('按住冲洗，左右轻拖转动水果','Hold to rinse · drag to turn the fruit');
    } else if(stage==='load') {
      line=plate.tipping?text('果块滑入壶中','Fruit sliding in'):text('向壶口抬起盘子 · 轻点也可倒入','Lift towards the rim or tap to tip');
    } else if(stage==='milk') {
      amount=flow.baseAmount;
      const liquid=label(flow.taps.find(t=>t.baseId===flow!.pitcher)!);
      write(ui('craft-name'),text('倒入','Pour ')+liquid);
      line=amount===1?text('盖好壶盖','Closing the lid'):text('按住倒入 · 左右调流速 · 上下调高度','Hold to tip · drag sideways for flow, up to lift');
    } else if(stage==='blend') {
      amount=b.blendProgress/100;
      const texture=blenderTextureKey(b.blendProgress);
      const feel=texture==='chunky'?text('有果粒','Chunky'):texture==='velvety'?text('绵密','Velvety'):text('轻盈奶泡','Frothy');
      line=amount<.15
        ?text('按住搅拌机，松手暂停','Hold to blend · release to pause')
        :feel+'   ·   '+text('继续按住会更细腻','Keep holding for a finer texture');
    } else if(stage==='pour') {
      amount=flow.fill;
      line=text('按住装杯 · 向右拖加快 · 松手停','Hold to pour · drag right for more · release to pause');
    } else if(stage==='finish') {
      line=bound?text('拖动镜头，为这一杯选个角度','Drag to frame your drink'):text('正在装订手作小册子…','Binding your booklet…');
    }
    write(hint,line);
    meter.hidden=amount<0;
    if(amount>=0) (meter.firstElementChild as HTMLElement).style.transform='scaleX('+clamp(amount)+')';
    root.classList.toggle('pressing',!!down || stage==='load' && plate.tipping);
  }

  function press(id:number,px:number,py:number) {
    if(!flow || !ready || down || chosen || time<.25) return;
    if(shot==='fruit'||shot==='base') {
      const row=shot==='fruit'?flow.crates:flow.taps;
      let dist=Infinity,nearest:KitchenTile|undefined;
      for(const tile of row) {
        const at=scene.projectTileTop(tile.x,tile.z,1.25);
        const d=Math.abs(at.x-px);
        if(d<dist && Math.abs(at.y-py)<Math.min(innerHeight*.27,innerWidth*.24)) {nearest=tile;dist=d;}
      }
      if(nearest && dist<Math.max(46,innerWidth*.135)) select(nearest);
      return;
    }
    if(shot==='cut'||(shot==='finish' && !bound)||shot==='load' && plate.tipping) return;
    down={id,x:px,y:py};x=y=0;
    if(shot==='load') {plate.reach(0,0);synth.playPickup();}
  }
  function move(e:PointerEvent) {
    if(!down || e.pointerId!==down.id) return;
    if(bound) {
      scene.studio.orbit((down.x-e.clientX)/innerWidth,(e.clientY-down.y)/innerHeight);
      down.x=e.clientX;down.y=e.clientY;
      reframed=true;
      return;
    }
    x=clamp(.5+(e.clientX-down.x)/(innerWidth*.55))*2-1;
    y=clamp(.5+(down.y-e.clientY)/(innerHeight*.55))*2-1;
    if(shot==='load') plate.reach(x,y);
  }
  function release(cancel=true,id=down?.id) {
    if(!down || down.id!==id) return;
    if(shot==='load') plate.release(cancel);
    if(shot==='blend') flow?.motor(false);
    down=null;
    x=y=0;
  }

  function before(dt:number) {
    if(!flow) return;
    if(flow.stage!==shot) showShot();
    time+=dt;
    if(shot==='load') {
      plate.advance(dt);
      if(plate.progress>=1) {
        if(flow.tipPlate()) showShot();
        else {down=null;plate=new PlateLift();toast(text('搅拌壶里已有三种水果','The blender holds three kinds of fruit'));}
      }
    } else if(shot==='milk') {
      flow.pourBase(dt,down?clamp(.85+x*.24):0);
      if(flow.stage==='blend') showShot();
    } else if(shot==='blend') {
      flow.motor(!!down);
      if(flow.jar.blender!.blendProgress>=100) takeJug();
    } else if(shot==='pour') {
      flow.pour(dt,down?clamp(.83+x*.22):0);
      if(flow.stage==='finish') showShot();
    }
    scene.studio.animate(flow,dt,!!down,x,y,plate.progress);
    if(scene.studio.landings) synth.playFruitDrop(Math.min(1,.43+.18*scene.studio.landings));
    return {rinseRate:shot==='rinse' && ready && down ? .72+Math.abs(x)*.45:0,handBlender:flow.jar};
  }

  function takeJug() {
    if(!flow || shot!=='blend') return;
    const b=flow.jar.blender!;
    if(b.blendProgress<15) return;
    capture('blend','搅打','Blend',label(flow.taps.find(t=>t.baseId===b.base)!)+' · '+b.fruits.map(f=>atlas.fruits.find(a=>a.id===f.id)?.name).join(' / '),
      'Blended with '+b.base,undefined,swirlPhoto||scene.captureCraftFrame());
    flow.takeJug();
    showShot();
  }

  function after() {
    if(!flow) return;
    if(shot==='cut' && !knife.active()) {
      if(flow.stage==='load') showShot();
      else {end();return;}
    }
    if(chosen && time>.60) {
      const tile=chosen;
      if(shot==='fruit') {
        const id=flow.game.crateFruits[tile.crateSlot!];
        capture('harvest','选果','Harvest',label(tile)+' · '+atlas.fruits.find(f=>f.id===id)?.name,label(tile),id,scene.captureCraftFrame());
      }
      flow.choose(tile);
      showShot();
    } else if(shot==='rinse' && ready) {
      if(!rinsePhoto && (flow.sink.rinseTimer??0)>.79) {
        capture('rinse','净洗','Rinse','轻轻转动，让水流洗净果皮','Turned under a cool stream',undefined,scene.captureCraftFrame());
        rinsePhoto=true;
      }
      if(flow.sink.item?.kind==='whole_fruit'&&flow.sink.item.rinsed) {
        flow.cut();
        showShot();
      }
    } else if(shot==='milk' && flow.baseAmount>=.41 && flow.baseTilt>.56 && !pouredPhoto) {
      pouredPhoto=true;
      const liquid=BASE_LIQUIDS[flow.pitcher!];
      capture('base','注入','Base',liquid.zh+'顺着果块的边缘缓缓流下',liquid.en+' trickles over the fruit',undefined,scene.captureCraftFrame());
    } else if(shot==='blend' && !swirlPhoto && flow.jar.blender!.running && flow.jar.blender!.blendProgress>=29) {
      swirlPhoto=scene.captureCraftFrame();
    } else if(shot==='pour' && flow.fill>=.53 && !pouredPhoto) {
      pouredPhoto=true;
      capture('pour','装杯','Pour','缓缓倾入杯中，留下最后一层奶泡','A slow pour, finished with foam',undefined,scene.captureCraftFrame());
    } else if(shot==='finish' && time>1.14 && !bound) {
      bound=true;
      flow.serve();
    }
    update();
  }
  next.onclick=()=>{
    if(!bound) {takeJug();return;}
    openBook(reframed);
    reframed=false;
  };
  extra.onclick=()=>{
    if(bound) {end();repeat();return;}
    if(!flow) return;
    flow.addFruit();showShot();
  };
  roam.onclick=end;
  stock.onclick=()=>ui('crates-btn').click();
  return {start,end,before,after,press,move,release,showPhoto,active:()=>!!flow, stage:()=>shot,
    flowStrength:()=>shot==='rinse' ? .68+Math.abs(x)*.32 :
      clamp((((shot==='milk'?flow?.baseTilt:flow?.tilt)??0)-.45)/.55),
    water:()=>shot==='rinse' && !!down ? 'rinse' : shot==='pour' && (flow?.tilt??0)>.45?'pour':
      shot==='milk' && flow && flow.baseTilt>.45 && flow.baseAmount<1 ? 'milk' : null,
    plate:()=>flow?.plateReady(), choose:(index:number)=>{
      if(!flow)return;
      const tile=(shot==='fruit'?flow.crates:flow.taps)[index];
      if(tile && (shot==='fruit'||shot==='base')) select(tile);
    }};
}
