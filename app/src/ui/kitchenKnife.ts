import type { KitchenScene } from '../scene/kitchenScene.js';
import type { KnifeBench } from '../scene/knifeBench.js';
import { fruitForBoard } from '../scene/cutFruitMesh.js';
import { canDice, diceFruit, portionAmount, turnPiece, type Piece, type P } from '../game/fruitCuts.js';
import { takeCutPieces, type KitchenGameState, type KitchenTile } from '../game/kitchenSim.js';
import type { AtlasIndex, Locale } from '../types.js';

interface Stroke {
  kind:'lower'; id:number; x:number; y:number;
  tapEligible:boolean; manual:boolean; approaching:boolean;
  pressure:number; aimed:Piece|null; cut:boolean; skin:boolean;
  sweepTo?:P;
}
type Gesture =
  | Stroke
  | { kind:'rotate'; id:number; x:number; y:number; yaw:number; bank:number }
  | { kind:'fruit'; id:number; x:number; y:number; start:P; origin:P; originalHeight:number|undefined; vx:number; vy:number; lastMotion:number; piece:Piece; wasPlated:boolean; flip:boolean; moved:boolean };

export function kitchenKnife(scene:KitchenScene, host:HTMLElement, atlas:AtlasIndex, locale:()=>Locale,
  contactSound:(material:'fruit'|'wood'|'peel'|'draw'|'scrape'|'plate',strength:number)=>void, pickupSound:()=>void, onTake:(n:number,photo:string)=>void) {
  let bench:KnifeBench|null=null, tile:KitchenTile, game:KitchenGameState;
  let gesture:Gesture|null=null, loading=false, token=0;
  // A tap finishes its one physical stroke after pointer capture has ended.
  let chop:Stroke|null=null;
  let chopTime=0;
  let takeWhenSettled=false;
  let hover:P|null=null;
  let mouseTwist:{x:number;y:number;yaw:number;bank:number}|null=null;
  let secondFinger:{id:number;x:number;y:number;yaw:number;bank:number}|null=null;
  let pendingPhoto:Piece[]=[];
  let photoAt=0;
  const fruitPrep=new Map(atlas.fruits.map(f=>[f.id,f.prep]));
  const prepOf=(p:Piece)=>fruitPrep.get(p.fruitId)??'slice';
  let soundDistance=0, soundWait=0;
  let currentHint='', lastMessage='', messageUntil=0;
  let undoState:{pieces:Piece[];plated:Set<Piece>}|null=null;
  const cutPhotos=new WeakMap<Piece,string>();
  const touch=window.matchMedia('(pointer: coarse)');
  const tr=(cn:string,en:string)=>locale()==='zh'?cn:en;
  const hint=document.getElementById('action-hint') as HTMLButtonElement;
  const leave=document.getElementById('bench-leave') as HTMLButtonElement;
  const release=document.getElementById('bench-release') as HTMLButtonElement;
  const sweep=document.getElementById('bench-sweep') as HTMLButtonElement;
  const serve=document.getElementById('bench-serve') as HTMLButtonElement;
  function message(text:string):void { lastMessage=text;messageUntil=performance.now()+1900;renderHint(); }
  function renderHint():void {
    if(!bench) return;
    let text=tr('点右侧刀柄拿刀 · 拖动水果 · 点果块装盘','Pick up the handle · drag fruit · tap pieces to plate');
    if(bench.held) text=touch.matches
      ? tr('轻点切一刀 · 按住拖动拉切 · 双指转腕','Tap to chop · hold and draw to slice · two fingers to turn')
      : tr('单击切一刀 · 按住拖动拉切 · 右键转腕 · 空格换刀面','Click to chop · hold and draw to slice · right-drag to turn · Space for blade face');
    if(tile.board?.pieces.some(p=>p.cuts && !bench!.plated.has(p))) {
      text=bench.held
        ? tr('点大块再切 · 用刀面往左上推 · 放下刀可逐块挑选','Recut chunks · sweep up left · put the knife down to pick pieces')
        : tr('点果块或拖到左上盘里 · 拖出可放回','Tap fruit or drag it onto the dish · drag out to return');
    }
    if(bench.sweeping) text=bench.scooped
      ? tr('铲起 '+bench.scooped+' 块 · 移到盘子上方松手','On the blade · release over the plate')
      : tr('按住果块，拖到左上盘里松手','Hold a piece and slide it onto the plate');
    if(loading) text=tr('把水果放上案板…','Placing fruit on the board…');
    if(performance.now()<messageUntil) text=lastMessage;
    if(!bench.held && bench.plated.size && performance.now()>=messageUntil) {
      const mass=new Map<string,number>();
      for(const p of bench.plated) mass.set(p.fruitId,(mass.get(p.fruitId)??0)+portionAmount(p));
      const total=[...mass.values()].reduce((n,v)=>n+v,0);
      text=tr('盘中','Plated')+' · '+[...mass].map(([id,v])=>(atlas.fruits.find(f=>f.id===id)?.name??id)+' '+Math.round(v/total*100)+'%').join(' / ');
    }
    if(text!==currentHint){hint.textContent=text;currentHint=text;}
    hint.hidden=false;
    release.hidden=!bench.held;
    sweep.hidden=!bench.held;
    if(sweep.getAttribute('aria-pressed')!==String(bench.sweeping)) sweep.setAttribute('aria-pressed',String(bench.sweeping));
    const action=bench.sweeping?tr('换回刀刃','Use edge'):tr('刀面装盘','Sweep to plate');
    if(sweep.textContent!==action) sweep.textContent=action;
    serve.hidden=!bench.plated.size && !bench.plating;
    const label=takeWhenSettled ? tr('装盘中…','Plating…') : tr('端盘','Take plate')+(bench.plated.size?` (${bench.plated.size})`:'');
    if(serve.textContent!==label) serve.textContent=label;
  }

  function finishGesture(cancel=false):void {
    if(cancel) bench?.endSweep();
    chop=null;hover=null;
    if(!bench || !gesture) return;
    const g=gesture;gesture=null;
    if(cancel && g.kind==='fruit') {
      if(g.wasPlated) bench.plated.add(g.piece);
      [g.piece.x,g.piece.y]=g.origin;g.piece.originZ=g.originalHeight;bench.placeMeshes(tile,true);
    }
    if (g.kind==='fruit') {bench.holdPiece(null);bench.placeMeshes(tile,true);}
    if (secondFinger && host.hasPointerCapture(secondFinger.id)) host.releasePointerCapture(secondFinger.id);
    secondFinger=null;mouseTwist=null;
    if(host.hasPointerCapture(g.id)) host.releasePointerCapture(g.id);
  }

  function rack():void {
    if(!bench) return;
    finishGesture();bench.rack(true);messageUntil=0;renderHint();
  }
  function close():void {
    if(!bench) return;
    finishGesture(true);bench.rack();bench.placeMeshes(tile,true);
    token++;pendingPhoto=[];loading=false;takeWhenSettled=false;scene.focusBench(null);bench=null;undoState=null;
    host.style.cursor='';document.body.classList.remove('at-bench');hint.hidden=true;currentHint='';
  }
  function take():void {
    if(!bench || game.chef.holding || gesture) return;
    if(bench.plating) {takeWhenSettled=true;renderHint();return;}
    if(!bench.plated.size) return;
    const n=bench.plated.size, photo=cutPhotos.get([...bench.plated][0])??scene.captureCraftFrame();
    const selected=new Set<Piece>();
    tile.board!.pieces=tile.board!.pieces.map(p=>{
      if(!bench!.plated.has(p)) return p;
      const baked=bench!.baked(p);selected.add(baked);return baked;
    });
    if(takeCutPieces(game,tile,selected)) { onTake(n,photo);close(); }
  }
  function switchFace():void {
    if(!bench?.held) return;
    finishGesture();
    bench.switchFace();soundDistance=0;messageUntil=0;
    renderHint();
  }
  sweep.onclick=switchFace;
  leave.onclick=close;release.onclick=rack;serve.onclick=take;

  async function loadFruit(session:number):Promise<void> {
    const item=tile.item;
    if(item?.kind!=='whole_fruit') return;
    const fruit=atlas.fruits.find(f=>f.id===item.fruitId);
    if(!fruit) return;
    loading=true;renderHint();
    try {
      const piece=await fruitForBoard(fruit,item.rinsed);
      if(!bench || token!==session || tile.item!==item) return;
      const pieces=tile.board!.pieces;
      const spots:P[]=[[0,0],[-1.6,.35],[1.45,-.4],[-.8,-1.4]];
      const distance=([x,y]:P)=>Math.min(...pieces.map(p=>Math.hypot(x-p.x,y-p.y)));
      [piece.x,piece.y]=spots.reduce((best,p)=>distance(p)>distance(best)?p:best);
      pieces.push(piece);tile.item=null;tile.board!.revision++;bench.placeMeshes(tile);
    } catch {
      if(token===session) message(tr('水果未载入。退后再靠近案板可重试。','Step back and approach the board to reload this fruit.'));
    } finally {if(token===session){loading=false;renderHint();}}
  }

  function open(state:KitchenGameState,station:KitchenTile):void {
    if(bench) return;
    bench=scene.focusBench(station);
    if(!bench) return;
    state.chef.path=[];state.chef.interactGoal=null;
    tile=station;game=state;tile.board??={pieces:[],revision:0};token++;
    bench.rack();undoState=null;messageUntil=0;currentHint='';
    leave.textContent=tr('退后','Step back');release.textContent=tr('放下刀','Put knife down');
    document.body.classList.add('at-bench');renderHint();bench.placeMeshes(tile,true);
    const session=token;
    loading=true;renderHint();
    void bench.prepare().then(async ()=>{
      if (!bench || token!==session) return;
      loading=false;await loadFruit(session);renderHint();
    }).catch(()=>{if (session===token) {loading=false;message(tr('案板未载入，退后再试。','Step back and try the workbench again.'));}});
  }

  function pointerDown(e:PointerEvent):void {
    if(!bench || loading || takeWhenSettled || (e.button!==0 && e.button!==2)) return;
    if(chop) {
      if(!chop.cut && !chop.sweepTo && e.button===0) return;
      bench.endSweep();
      chop=null;hover=null;
    }
    if (gesture) {
      if(bench.held && gesture.kind==='lower' && e.pointerType==='touch' && e.pointerId!==gesture.id && !secondFinger) {
        gesture.tapEligible=false;
        secondFinger={id:e.pointerId,x:e.clientX,y:e.clientY,yaw:bench.yaw,bank:bench.bank};
        host.setPointerCapture(e.pointerId);
      }
      return;
    }
    e.preventDefault();
    const ray=scene.pointerRay(e.clientX,e.clientY), p=bench.boardPoint(ray);
    if(!p) return;
    if(bench.held) {
      if(e.button===2) gesture={kind:'rotate',id:e.pointerId,x:e.clientX,y:e.clientY,yaw:bench.yaw,bank:bench.bank};
      else {
        const aimed=bench.aimBlade(ray,p,true);
        if(bench.sweeping) bench.beginSweep(ray,p);
        if(bench.blockedAim) {
          message(tr('这块上面压着果肉，先把挡住的那块移开','Move the piece on top to clear a path for the blade'));
          return;
        }
        messageUntil=0;
        gesture={kind:'lower',id:e.pointerId,x:e.clientX,y:e.clientY,manual:e.shiftKey,
          tapEligible:!bench.sweeping && !e.shiftKey && e.pointerType!=='pen' && !!aimed && canDice(aimed),
          pressure:e.shiftKey?0:1,approaching:!bench.readyToLower,aimed,cut:false,skin:false};
        if(aimed && !canDice(aimed)) message(tr('这颗已经是细丁，可以装盘了','This piece is finely diced and ready to plate'));
        if (e.pointerType==='pen') gesture.pressure=Math.min(1,.2+e.pressure*.95);
      }
    } else {
      const target=bench.target(ray);
      if(target?.kind==='knife') {bench.takeKnife();messageUntil=0;renderHint();return;}
      if(target?.kind==='dish') {take();return;}
      if(target?.kind!=='fruit') return;
      let piece=target.piece;
      const wasPlated=bench.plated.delete(piece);
      const baked=bench.baked(piece);
      if (baked!==piece) {
        const photo=cutPhotos.get(piece);
        if (photo) cutPhotos.set(baked,photo);
        tile.board!.pieces[tile.board!.pieces.indexOf(piece)]=baked;piece=baked;
      }
      bench.holdPiece(piece);bench.placeMeshes(tile,true);
      gesture={kind:'fruit',id:e.pointerId,x:e.clientX,y:e.clientY,start:p,origin:[piece.x,piece.y],originalHeight:piece.originZ,vx:0,vy:0,lastMotion:e.timeStamp,piece,wasPlated,
        flip:e.button===2 || e.shiftKey,moved:false};
    }
    host.setPointerCapture(e.pointerId);
  }

  function pointerMove(e:PointerEvent):void {
    if(!bench) return;
    if (secondFinger?.id===e.pointerId) {
      rotate(secondFinger,e);return;
    }
    if (gesture && gesture.id!==e.pointerId) return;
    if (!gesture && e.target instanceof Node && !host.contains(e.target)) return;
    if(chop) {
      if(e.pointerType==='mouse') hover=[e.clientX,e.clientY];
      return;
    }
    const ray=scene.pointerRay(e.clientX,e.clientY);
    const p=bench.boardPoint(ray);
    if(!p) return;
    const g=gesture;
    if(!g) {
      if(bench.held) { host.style.cursor="crosshair";bench.aimBlade(ray,p); }
      else host.style.cursor=bench.target(ray)?"grab":"";
      return;
    }
    const dx=e.clientX-g.x;
    if(g.kind==='rotate') {
      rotate(g,e);return;
    }
    if(g.kind==='fruit') {
      if(Math.hypot(dx,e.clientY-g.y)<4 && !g.moved) return;
      g.moved=true;
      if(!g.flip) {
        const x=Math.max(-4.9,Math.min(4.9,g.origin[0]+p[0]-g.start[0]));
        const y=Math.max(-4.6,Math.min(4.6,g.origin[1]+p[1]-g.start[1]));
        const dt=Math.max(.001,(e.timeStamp-g.lastMotion)/1000);
        const weight=1-Math.exp(-18*dt);
        const dx=x-g.piece.x,dy=y-g.piece.y;
        if(Math.abs(dx)+Math.abs(dy)>.001) {
          g.vx+=(dx/dt-g.vx)*weight;g.vy+=(dy/dt-g.vy)*weight;
          g.lastMotion=e.timeStamp;
        }
        g.piece.x=x;g.piece.y=y;
        const travel=Math.hypot(x-g.origin[0],y-g.origin[1]);
        g.piece.originZ=(g.originalHeight??0)+Math.min(.62,travel*.85);
        bench.placeMeshes(tile,true);
      } else bench.turnInHand(g.piece,dx*.014,(e.clientY-g.y)*.014);
      return;
    }
    const dragged=Math.hypot(dx,e.clientY-g.y)>(e.pointerType==='touch'?9:5);
    if(dragged || (e.buttons&2)) g.tapEligible=false;
    if(g.tapEligible) return;
    if(e.pointerType==='mouse' && (e.buttons&2)) {
      mouseTwist??={x:e.clientX,y:e.clientY,yaw:bench.yaw,bank:bench.bank};
      rotate(mouseTwist,e);return;
    }
    mouseTwist=null;
    if(bench.sweeping && !g.manual) {
      if(dragged) g.sweepTo=p;
      return;
    }
    if (g.manual) {
      g.pressure=Math.max(0,Math.min(1,(e.clientY-g.y)/Math.max(55,host.clientHeight*.18)));
      const startRay=scene.pointerRay(e.clientX,g.y);
      const atStartHeight=bench.boardPoint(startRay);
      if (atStartHeight) bench.aimBlade(startRay,atStartHeight,!g.cut);
    } else {
      bench.aimBlade(ray,p,!g.cut);
      if (e.pointerType==='pen' && e.buttons) g.pressure=Math.min(1,.2+e.pressure*.95);
    }
  }

  function rotate(origin:{x:number;y:number;yaw:number;bank:number},e:PointerEvent):void {
    if(!bench) return;
    bench.yaw=origin.yaw+(e.clientX-origin.x)*.012;
    bench.bank=Math.max(-.85,Math.min(.85,origin.bank+(e.clientY-origin.y)*.009));
  }

  function tick(dt:number):void {
    if(!bench) return;
    const g=gesture?.kind==='lower'?gesture:chop;
    if(g?.approaching && bench.readyToLower) g.approaching=false;
    if(g?.sweepTo && !g.approaching && bench.press.height<.36) bench.aimAt(g.sweepTo);
    bench.updateHand(dt,g && !g.approaching?g.pressure:0,prepOf,g && !g.cut ? g.aimed : null,!!chop && !bench.sweeping);
    if(bench.handoffSound==='grip') pickupSound();
    if(bench.handoffSound==='rest') contactSound('wood',.34);
    if(!bench.held) return;
    if(chop) {
      chopTime+=dt;
      const done=chop.sweepTo
        ? bench.sweepArrived(chop.sweepTo)
        : bench.press.height<=0;
      if(chopTime>1.45 || (!chop.approaching && done)) {
        if(chop.sweepTo) bench.endSweep();
        chop=null;
        if(hover) {
          const ray=scene.pointerRay(hover[0],hover[1]);
          const point=bench.boardPoint(ray);
          if(point) bench.aimBlade(ray,point);
          hover=null;
        }
      }
    }
    soundWait=Math.max(0,soundWait-dt);
    const scraping=bench.sweeping && bench.press.height<.15;
    const drawing=!bench.sweeping && bench.press.compression>.02;
    if (g && !g.approaching && (scraping || drawing)) {
      const speed=scraping?bench.slideSpeed:bench.drawSpeed;
      soundDistance+=speed*dt;
      if(soundDistance>.36 && soundWait===0) {
        contactSound(scraping?'scrape':'draw',Math.min(1,speed/5));
        soundDistance=0;soundWait=.085;
      }
    } else soundDistance=0;
    if(bench.sweeping) {renderHint();return;}
    if(!g || g.approaching || g.pressure<=0) return;
    if (!g.skin && bench.press.compression>.012) {
      g.skin=true;contactSound('fruit',Math.min(1,.15+Math.abs(bench.press.velocity)/9));
    }
    if(bench.press.brokeSkin && g.aimed && !g.aimed.cuts) contactSound('peel',Math.min(1,.42+bench.drawSpeed*.12));
    const hit=bench.piercedFruit;
    if(g.cut || !hit || !tile.board) return;
    const index=tile.board.pieces.indexOf(hit.piece);
    if(index<0) return;
    const pose=bench.baked(hit.piece);
    const parts=diceFruit(pose,hit.point);
    if(!parts.length) return;

    const plated=new Set<Piece>();
    const pieces=tile.board.pieces.map(p=>{
      const snapshot=p===hit.piece?pose:bench!.baked(p);
      if(bench!.plated.has(p)) plated.add(snapshot);
      const photo=cutPhotos.get(p);
      if(photo) cutPhotos.set(snapshot,photo);
      return snapshot;
    });
    undoState={pieces,plated};
    g.cut=true;
    tile.board.pieces.splice(index,1,...parts);tile.board.revision++;
    contactSound('fruit',Math.min(.78,.30+Math.max(0,-bench.press.velocity)*.05));
    bench.placeMeshes(tile);
    const speed=Math.max(bench.press.impact,-bench.press.velocity);
    bench.split(parts,speed);
    scene.splashJuice(hit.contact,pose.flesh,pose.cuts>0,speed);
    pendingPhoto=parts;photoAt=performance.now()+210;
    if(!pose.cuts) message(tr('切出 '+parts.length+' 块 · 点大块再切，放下刀挑果块装盘','Cut into '+parts.length+' · recut chunks or put the knife down to plate'));
    else if(parts.some(canDice)) message(tr('这块切成了两半，还可以再切','Halved this chunk · each half can be cut again'));
    else message(tr('这块切成了两颗细丁，可以装盘了','Cut this chunk into two fine dice, ready to plate'));
  }

  function afterRender():void {
    if(bench?.held && bench.press.impact) contactSound(bench.impactSurface,Math.min(1,.16+bench.press.impact/9));
    if(bench?.dishLanded) {contactSound('plate',.48);renderHint();}
    if(bench && takeWhenSettled && !bench.plating) {takeWhenSettled=false;take();}
    if (!pendingPhoto.length || performance.now()<photoAt) return;
    const photo=scene.captureCraftFrame();
    for (const p of pendingPhoto) cutPhotos.set(p,photo);
    pendingPhoto=[];
  }

  function pointerUp(e:PointerEvent):void {
    if (secondFinger?.id===e.pointerId) {
      if (host.hasPointerCapture(e.pointerId)) host.releasePointerCapture(e.pointerId);
      secondFinger=null;return;
    }
    const g=gesture;
    if(!bench || !g || e.pointerId!==g.id) return;
    pointerMove(e);
    if(g.kind==='fruit') {
      if(g.flip && g.moved) delete g.piece.originZ;
      if(g.flip && g.moved) {
        const pieces=tile.board!.pieces,idx=pieces.indexOf(g.piece);
        if(idx!==-1) {
          const turned=turnPiece(turnPiece(g.piece,[0,1,0],(e.clientX-g.x)*.014),[1,0,0],(e.clientY-g.y)*.014);
          const photo=cutPhotos.get(g.piece);
          if(photo) cutPhotos.set(turned,photo);
          pieces[idx]=turned;
        }
      } else if(!g.moved && g.wasPlated) {
        bench.plated.add(g.piece);
      } else if(g.piece.cuts && (!g.moved || bench.aboveDish([g.piece.x,g.piece.y])
        || bench.target(scene.pointerRay(e.clientX,e.clientY))?.kind==='dish')) {
        bench.putOnDish(g.piece,g.moved);pickupSound();
      } else if(!g.moved && !g.piece.cuts) {
        message(tr('点刀柄拿起刀，移动到想切的位置。','Pick up the handle and place the knife where you want to cut.'));
      }
      tile.board!.revision++;bench.placeMeshes(tile,true);
    }
    finishGesture();
    if(g.kind==='lower' && (g.tapEligible && !g.cut || g.sweepTo && !bench.sweepArrived(g.sweepTo))) {
      chop=g;chopTime=0;
    } else if(g.kind==='lower' && bench.sweeping) bench.endSweep();
    if(g.kind==='fruit' && g.moved && !g.flip) {
      const age=Math.max(0,e.timeStamp-g.lastMotion)/1000;
      const speed=Math.hypot(g.vx,g.vy);
      const scale=Math.min(1,5/Math.max(.001,speed))*Math.exp(-16*age);
      bench.drop(g.piece,g.vx*scale,g.vy*scale);
    }
    renderHint();
  }

  function key(e:KeyboardEvent):void {
    if(!bench) return;
    if (e.code==='Space' && bench.held && !(e.target instanceof HTMLButtonElement && e.target!==sweep)) {
      e.preventDefault();if(!e.repeat) switchFace();return;
    }
    if(e.code==='Escape') {e.preventDefault();if(bench.held) rack();else close();}
    else if(!e.repeat && e.code==='KeyF' && bench.held) rack();
    else if(bench.held && (e.code==='KeyQ'||e.code==='KeyE')) {
      bench.yaw+=(e.code==='KeyQ'?-1:1)*.10;
    } else if(!gesture && (!chop || chop.cut) && !bench.sweeping && !bench.plating && e.code==='KeyZ' && undoState) {
      e.preventDefault();finishGesture();
      tile.board!.pieces=undoState.pieces;tile.board!.revision++;
      bench.plated.clear();for(const p of undoState.plated) bench.plated.add(p);
      undoState=null;pendingPhoto=[];messageUntil=0;bench.placeMeshes(tile,true);renderHint();
    }
  }
  function wheel(delta:number,incline:boolean):void {
    if(!bench?.held) return;
    const change=Math.max(-.25,Math.min(.25,delta*.003));
    if(incline) bench.bank=Math.max(-.85,Math.min(.85,bench.bank+change));
    else bench.yaw+=change;
  }
  return {open,close,active:()=>!!bench,pointerDown,pointerMove,pointerUp,tick,afterRender,
    cancel:()=>finishGesture(true),key,wheel,renderHint};
}
