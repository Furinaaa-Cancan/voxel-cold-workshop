import { renderBookletPage, type BookletOptions } from './craftBooklet.js';

type Page = 0 | 1 | 2 | 3;
type Direction = -1 | 1;
interface Turn {
  page:Page; direction:Direction; ready:boolean; progress:number; settle?:0|1;
}

const offset=(page:Page,delta:Direction)=>(page+delta+4)%4 as Page;

// The lower sheet is the next actual print. Clip the outgoing leaf along
// a slanted crease, then reflect its print faintly through the reverse side.
function drawFold(ctx:CanvasRenderingContext2D, front:HTMLCanvasElement, next:HTMLCanvasElement, turn:Turn) {
  const {width:w,height:h}=ctx.canvas;
  const t=turn.progress, lift=Math.sin(t*Math.PI);
  const edge=w*(1-t), band=.16*w*lift, slant=.075*w*lift;
  ctx.drawImage(next,0,0,w,h);
  ctx.save();
  if(turn.direction<0) {ctx.translate(w,0);ctx.scale(-1,1);}
  const sheet=(start:number,end:number)=>{
    ctx.beginPath();
    ctx.moveTo(start+slant,0);ctx.lineTo(end+slant,0);
    ctx.lineTo(end-slant,h);ctx.lineTo(start-slant,h);ctx.closePath();
  };
  const ramp=(a:number,b:number,colors:string[])=>{
    const g=ctx.createLinearGradient(a,0,b,2*slant*(b-a)/h);
    colors.forEach((c,i)=>g.addColorStop(i/(colors.length-1),c));
    ctx.fillStyle=g;
    ctx.fillRect(0,0,w,h);
  };
  ctx.save();
  sheet(-w,edge);ctx.clip();
  if(turn.direction<0) {ctx.translate(w,0);ctx.scale(-1,1);}
  ctx.drawImage(front,0,0,w,h);
  ctx.restore();
  ctx.save();
  sheet(edge,edge+band);ctx.clip();
  ramp(edge+slant,edge+slant+band,['#241d194d','#241d1917','#241d1900']);
  ctx.restore();
  ctx.save();
  sheet(edge-band,edge);ctx.clip();
  ramp(edge+slant-band,edge+slant,['#d1c4af','#f9f2e5','#fffcf3','#d9cbb7']);
  ctx.globalAlpha=.10;
  ctx.transform(-1,0,-4*slant/h,1,2*(edge+slant),0);
  if(turn.direction<0) {ctx.translate(w,0);ctx.scale(-1,1);}
  ctx.drawImage(front,0,0,w,h);
  ctx.restore();
  ctx.restore();
}

export function bookletReader(canvas:HTMLCanvasElement, options:()=>BookletOptions|null, rustle:()=>void) {
  const next=document.createElement('canvas');
  const layer=document.createElement('canvas');
  const ctx=layer.getContext('2d')!;
  const reduced=matchMedia('(prefers-reduced-motion: reduce)');
  const tabs=Array.from(document.querySelectorAll<HTMLButtonElement>('.pager-tab'));
  layer.className='page-fold';
  layer.setAttribute('aria-hidden','true');
  layer.hidden=true;
  canvas.after(layer);
  let page:Page=0, turn:Turn|undefined, frame=0;
  let drag:{id:number;x:number;y:number;width:number}|undefined;
  function select(p:Page) {
    page=p;
    for(const tab of tabs) {
      const active=Number(tab.dataset.page)===p;
      tab.classList.toggle('active',active);
      tab.setAttribute('aria-selected',String(active));
      tab.tabIndex=active?0:-1;
    }
  }
  function reset() {
    cancelAnimationFrame(frame);
    turn=drag=undefined;
    layer.hidden=true;
  }
  function present() {
    if(canvas.width!==next.width || canvas.height!==next.height) {
      canvas.width=next.width;canvas.height=next.height;
    }
    canvas.getContext('2d')!.drawImage(next,0,0);
    reset();
  }
  function animate(t:Turn) {
    if(!t.ready || t.settle===undefined) return;
    const end=t.settle, start=t.progress, then=performance.now();
    const duration=140+240*Math.abs(end-start);
    function tick(now:number) {
      if(turn!==t) return;
      const s=Math.max(0,Math.min(1,(now-then)/duration));
      if(s>=1 || reduced.matches) {if(end) present();else reset();return;}
      t.progress=start+(end-start)*(1-(1-s)**3);
      layer.hidden=false;
      drawFold(ctx,canvas,next,t);
      frame=requestAnimationFrame(tick);
    }
    frame=requestAnimationFrame(tick);
  }
  function finish(t:Turn,commit:boolean) {
    t.settle=commit?1:0;
    if(commit) {select(t.page);rustle();}
    if(!commit && !t.ready) reset();
    else animate(t);
  }
  function begin(p:Page,direction:Direction,instant=false) {
    const opts=options();
    if(!opts) return;
    if(turn?.ready && turn.settle===1) present();
    else reset();
    const t:Turn={page:p,direction,ready:false,progress:0,settle:instant?1:undefined};
    turn=t;
    if(!instant) {
      const width=Math.min(canvas.width,Math.ceil(canvas.clientWidth*Math.min(devicePixelRatio,2)));
      if(layer.width!==width) {
        layer.width=width;
        layer.height=Math.round(width*canvas.height/canvas.width);
      }
    }
    void renderBookletPage(next,opts,p).then(()=>{
      if(turn!==t) return;
      if(instant) {present();return;}
      t.ready=true;
      if(t.settle!==undefined) animate(t);
      else {layer.hidden=false;drawFold(ctx,canvas,next,t);}
    });
    return t;
  }
  function change(p:Page,direction:Direction) {
    if(page===p) return;
    const t=begin(p,direction);
    if(t) finish(t,true);
  }
  function step(delta:Direction) {change(offset(page,delta),delta);}
  function refresh(p:Page=page) {
    select(p);
    begin(p,1,true);
  }
  function close() {
    reset();
    layer.width=next.width=0;
  }

  for(const tab of tabs) {
    tab.setAttribute('role','tab');
    tab.addEventListener('click',()=>{
      const p=Number(tab.dataset.page) as Page;
      change(p,p>page?1:-1);
    });
  }
  canvas.addEventListener('pointerdown',e=>{
    if(!e.isPrimary || e.button!==0) return;
    drag={id:e.pointerId,x:e.clientX,y:e.clientY,width:canvas.clientWidth};
    canvas.setPointerCapture(e.pointerId);
  });
  canvas.addEventListener('pointermove',e=>{
    if(!drag || e.pointerId!==drag.id || reduced.matches) return;
    const start=drag;
    const dx=start.x-e.clientX;
    if(Math.abs(dx)<6) {
      if(turn && turn.settle===undefined) {
        reset();
        drag=start;
      }
      return;
    }
    if(Math.abs(dx)<Math.abs(start.y-e.clientY)) return;
    const direction=dx>0?1:-1;
    if(!turn || turn.settle!==undefined || turn.direction!==direction) {
      begin(offset(page,direction),direction);
      drag=start;
    }
    if(!turn) return;
    turn.progress=Math.min(.96,Math.abs(dx)/start.width);
    if(turn.ready) drawFold(ctx,canvas,next,turn);
  });
  canvas.addEventListener('pointerup',e=>{
    if(!drag || drag.id!==e.pointerId) return;
    const dx=drag.x-e.clientX;
    const commit=Math.abs(dx)>Math.max(Math.min(42,drag.width*.15),Math.abs(drag.y-e.clientY)*1.4);
    drag=undefined;
    if(turn && turn.settle===undefined) finish(turn,commit && dx*turn.direction>0);
    else if(commit) step(dx>0?1:-1);
  });
  canvas.addEventListener('lostpointercapture',()=>{
    if(drag && turn && turn.settle===undefined) finish(turn,false);
    drag=undefined;
  });
  return {step,refresh,close,get page(){return page;}};
}
