import type { KitchenScene } from '../scene/kitchenScene.js';
import type { KnifeBench } from '../scene/knifeBench.js';
import { fruitForBoard } from '../scene/cutFruitMesh.js';
import { KnifeContact } from '../game/knifeContact.js';
import { portionAmount, turnPiece, type Piece, type P } from '../game/fruitCuts.js';
import { takeCutPieces, type KitchenGameState, type KitchenTile } from '../game/kitchenSim.js';
import type { AtlasIndex, Locale } from '../types.js';

type Gesture =
  | { kind:'lower'; id:number; x:number; y:number; manual:boolean; idle:number; approaching:boolean; pressure:number; contact:KnifeContact; cut:boolean; lastEdge?:number[]; skin:boolean }
  | { kind:'rotate'; id:number; x:number; y:number; yaw:number; bank:number }
  | { kind:'fruit'; id:number; x:number; y:number; start:P; origin:P; piece:Piece; flip:boolean; moved:boolean; started:number };

export function kitchenKnife(scene:KitchenScene, host:HTMLElement, atlas:AtlasIndex, locale:()=>Locale,
  contactSound:(material:'fruit'|'wood',strength:number)=>void, pickupSound:()=>void, onTake:(n:number,photo:string)=>void) {
  let bench:KnifeBench|null=null, tile:KitchenTile, game:KitchenGameState;
  let gesture:Gesture|null=null, loading=false, token=0;
  let mouseTwist:{x:number;y:number;yaw:number;bank:number}|null=null;
  let secondFinger:{id:number;x:number;y:number;yaw:number;bank:number}|null=null;
  let pendingPhoto:Piece[]=[];
  let currentHint='', lastMessage='', messageUntil=0;
  let undoState:Piece[]|null=null;
  const cutPhotos=new WeakMap<Piece,string>();
  const touch=window.matchMedia('(pointer: coarse)');
  const tr=(cn:string,en:string)=>locale()==='zh'?cn:en;
  const hint=document.getElementById('action-hint') as HTMLButtonElement;
  const leave=document.getElementById('bench-leave') as HTMLButtonElement;
  const release=document.getElementById('bench-release') as HTMLButtonElement;
  const serve=document.getElementById('bench-serve') as HTMLButtonElement;
  function message(text:string):void { lastMessage=text;messageUntil=performance.now()+1900;renderHint(); }
  function renderHint():void {
    if(!bench) return;
    let text=tr('点右侧刀柄拿刀 · 拖动水果 · 点切块装盘','Pick up the handle · drag fruit · tap cut pieces to plate');
    if(bench.held) text=touch.matches
      ? tr('按住下压，拖动拉切 · 加一指转动或倾斜刀身','Hold to press and drag to slice · use a second finger to turn or lean')
      : tr('按住下压，拖动拉切 · 右键拖动转腕 · Shift＋拖动控制深浅','Hold to press, drag to slice · right-drag to turn or lean · Shift-drag for depth');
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
    serve.hidden=bench.held || !bench.plated.size;
    const label=tr('端盘','Take plate')+` (${bench.plated.size})`;
    if(serve.textContent!==label) serve.textContent=label;
  }

  function finishGesture(cancel=false):void {
    if(!bench || !gesture) return;
    const g=gesture;gesture=null;
    if(cancel && g.kind==='fruit' && g.moved) {
      [g.piece.x,g.piece.y]=g.origin;bench.placeMeshes(tile,true);
    }
    if (g.kind==='fruit') {bench.holdPiece(null);bench.placeMeshes(tile,true);}
    if (secondFinger && host.hasPointerCapture(secondFinger.id)) host.releasePointerCapture(secondFinger.id);
    secondFinger=null;mouseTwist=null;
    if(host.hasPointerCapture(g.id)) host.releasePointerCapture(g.id);
  }

  function rack():void {
    if(!bench) return;
    finishGesture();bench.rack();pickupSound();messageUntil=0;renderHint();
  }
  function close():void {
    if(!bench) return;
    finishGesture(true);bench.rack();bench.plated.clear();bench.placeMeshes(tile,true);
    token++;pendingPhoto=[];loading=false;scene.focusBench(null);bench=null;undoState=null;
    host.style.cursor='';document.body.classList.remove('at-bench');hint.hidden=true;currentHint='';
  }
  function take():void {
    if(!bench || bench.held || !bench.plated.size) return;
    const n=bench.plated.size, photo=cutPhotos.get([...bench.plated][0])??scene.captureSnapshot();
    if(takeCutPieces(game,tile,bench.plated)) { onTake(n,photo);close(); }
  }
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
    if(!bench || loading || (e.button!==0 && e.button!==2)) return;
    if (gesture) {
      if(bench.held && gesture.kind==='lower' && e.pointerType==='touch' && e.pointerId!==gesture.id && !secondFinger) {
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
        bench.aimAt(p);
        gesture={kind:'lower',id:e.pointerId,x:e.clientX,y:e.clientY,manual:e.shiftKey,idle:0,
          contact:new KnifeContact(),pressure:e.shiftKey?0:1,approaching:bench.distanceTo(p)>.5,cut:false,skin:false};
        if (e.pointerType==='pen') gesture.pressure=Math.min(1,.2+e.pressure*.95);
      }
    } else {
      const target=bench.target(ray);
      if(target?.kind==='knife') {bench.takeKnife();pickupSound();messageUntil=0;renderHint();return;}
      if(target?.kind==='dish') {take();return;}
      if(target?.kind!=='fruit') return;
      let piece=target.piece;
      if(bench.plated.delete(piece)) {bench.placeMeshes(tile,true);renderHint();return;}
      const baked=bench.baked(piece);
      if (baked!==piece) {
        const photo=cutPhotos.get(piece);
        if (photo) cutPhotos.set(baked,photo);
        tile.board!.pieces[tile.board!.pieces.indexOf(piece)]=baked;piece=baked;
      }
      bench.holdPiece(piece);bench.placeMeshes(tile,true);
      gesture={kind:'fruit',id:e.pointerId,x:e.clientX,y:e.clientY,start:p,origin:[piece.x,piece.y],piece,
        flip:e.button===2 || e.shiftKey,moved:false,started:e.timeStamp};
    }
    host.setPointerCapture(e.pointerId);
  }

  function pointerMove(e:PointerEvent):void {
    if(!bench) return;
    if (secondFinger?.id===e.pointerId) {
      rotate(secondFinger,e);return;
    }
    if (gesture && gesture.id!==e.pointerId) return;
    const ray=scene.pointerRay(e.clientX,e.clientY);
    const p=bench.boardPoint(ray);
    if(!p) return;
    const g=gesture;
    if(!g) {
      if(bench.held) { host.style.cursor="grabbing";bench.aimAt(p); }
      else host.style.cursor=bench.target(ray)?"grab":"";
      return;
    }
    const dx=e.clientX-g.x;
    if(g.kind==='rotate') {
      rotate(g,e);return;
    }
    if(g.kind==='fruit') {
      if(Math.hypot(dx,e.clientY-g.y)<4 && !g.moved) return;
      if(!g.moved && e.pointerType==='touch' && e.timeStamp-g.started>=400) g.flip=true;
      g.moved=true;
      if(!g.flip) {
        g.piece.x=Math.max(-3,Math.min(3,g.origin[0]+p[0]-g.start[0]));
        g.piece.y=Math.max(-2.5,Math.min(2.5,g.origin[1]+p[1]-g.start[1]));
        bench.placeMeshes(tile,true);
      } else bench.turnInHand(g.piece,dx*.014,(e.clientY-g.y)*.014);
      return;
    }
    if(e.pointerType==='mouse' && (e.buttons&2)) {
      mouseTwist??={x:e.clientX,y:e.clientY,yaw:bench.yaw,bank:bench.bank};
      rotate(mouseTwist,e);return;
    }
    mouseTwist=null;
    if (g.manual) {
      g.pressure=Math.max(0,Math.min(1,(e.clientY-g.y)/Math.max(55,host.clientHeight*.18)));
      const atStartHeight=bench.boardPoint(scene.pointerRay(e.clientX,g.y));
      if (atStartHeight) bench.aimAt(atStartHeight);
    } else {
      bench.aimAt(p);
      if (e.pointerType==='pen' && e.buttons) g.pressure=Math.min(1,.2+e.pressure*.95);
    }
  }

  function rotate(origin:{x:number;y:number;yaw:number;bank:number},e:PointerEvent):void {
    if(!bench) return;
    bench.yaw=origin.yaw+(e.clientX-origin.x)*.012;
    bench.bank=Math.max(-.85,Math.min(.85,origin.bank+(e.clientY-origin.y)*.009));
  }

  function tick(dt:number):void {
    if(!bench?.held) return;
    const g=gesture?.kind==='lower'?gesture:null;
    if(g?.approaching && bench.readyToLower) g.approaching=false;
    bench.updateHand(dt,g && !g.approaching?g.pressure:0);
    if(!g || g.approaching || g.pressure<=0 || bench.press.velocity>0) return;
    if (!g.skin && bench.press.compression>.012) {
      g.skin=true;contactSound('fruit',Math.min(1,.15+Math.abs(bench.press.velocity)/9));
    }
    if (bench.press.impact) contactSound('wood',Math.min(1,.16+bench.press.impact/9));
    const edge=bench.edge();
    const signature=[...edge.a,...edge.b,edge.height,edge.slope??0];
    g.idle+=dt;
    if (g.idle<.14 && g.lastEdge && signature.every((n,i)=>Math.abs(n-g.lastEdge![i])<.003)) return;
    g.idle=0;g.lastEdge=signature;
    const pieces=tile.board!.pieces;
    const result=g.contact.advance(pieces,edge,bench.plated,p=>bench!.baked(p));
    if(!result) return;
    if(!g.cut) undoState=pieces.map(p=>bench!.baked(p));
    g.cut=true;
    tile.board!.pieces=result;tile.board!.revision++;
    bench.placeMeshes(tile);
    const parts=result.filter(p=>!pieces.includes(p));
    bench.split(parts,edge,Math.max(bench.press.impact,-bench.press.velocity));
    pendingPhoto=parts;
    message(tr('切开了 · 案板上有 '+result.length+' 块','Cut · '+result.length+' pieces on board'));
  }

  function afterRender():void {
    if (!pendingPhoto.length) return;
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
      if(g.moved) delete g.piece.originZ;
      if(g.flip && g.moved) {
        const pieces=tile.board!.pieces,idx=pieces.indexOf(g.piece);
        if(idx!==-1) {
          const turned=turnPiece(turnPiece(g.piece,[0,1,0],(e.clientX-g.x)*.014),[1,0,0],(e.clientY-g.y)*.014);
          const photo=cutPhotos.get(g.piece);
          if(photo) cutPhotos.set(turned,photo);
          pieces[idx]=turned;
        }
      } else if(g.piece.cuts && (!g.moved || bench.aboveDish([g.piece.x,g.piece.y]))) {
        bench.plated.add(g.piece);pickupSound();
      } else if(!g.moved && !g.piece.cuts) {
        message(tr('点刀柄拿起刀，移动到想切的位置。','Pick up the handle and place the knife where you want to cut.'));
      }
      tile.board!.revision++;bench.placeMeshes(tile,true);
    }
    finishGesture();renderHint();
  }

  function key(e:KeyboardEvent):void {
    if(!bench) return;
    if(e.code==='Escape') {e.preventDefault();if(bench.held) rack();else close();}
    else if(!e.repeat && e.code==='KeyF' && bench.held) rack();
    else if(bench.held && (e.code==='KeyQ'||e.code==='KeyE')) {
      bench.yaw+=(e.code==='KeyQ'?-1:1)*.10;
    } else if(!gesture && !bench.held && e.code==='KeyZ' && undoState) {
      tile.board!.pieces=undoState;undoState=null;tile.board!.revision++;
      bench.plated.clear();bench.placeMeshes(tile,true);renderHint();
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
