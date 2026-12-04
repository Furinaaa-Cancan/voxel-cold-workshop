import { WorkbenchWorld } from './workbench.js';
import { RECIPES, getRecipe, recipeSteps, type Recipe, type BenchStep } from './recipes.js';
import { outroProgress, OUTRO } from './outro.js';
import { easeC2, motorEnvelope, ramp } from './motion.js';
import { PUBLIC_URL } from './world.js';
/** Default code target: this page's own address when served from a real host, so a scan opens
 * the page wherever it is deployed; from disk, localhost or a test harness, the published URL. */
function selfUrl():string{
 const l=window.location;
 if(!/^https?:$/.test(l.protocol)||/^(localhost|127\.|0\.0\.0\.0|\[::1\])/.test(l.hostname))return PUBLIC_URL;
 return l.origin+l.pathname.replace(/index\.html?$/,'');
}
interface BenchWindow extends Window {__avocado?:any;__workbench?:any;}
type ManualPhase='idle'|'closed'|'open'|'loaded'|'sealed'|'churned'|'arriving'|'blending'|'stopped'|'poured';
type ManualKind='none'|'cold'|'blend';
const win=window as BenchWindow;
function el<T extends HTMLElement=HTMLElement>(id:string):T{const x=document.getElementById(id);if(!x)throw new Error('Missing '+id);return x as T;}
const host=el('stage'),slider=el<HTMLInputElement>('timeline');
const reduced=window.matchMedia('(prefers-reduced-motion: reduce)');
let recipe=getRecipe('avocado'),steps=recipeSteps(recipe),filter='all',world:WorkbenchWorld;
const state={t:0,running:false,recipe:'avocado',speed:1,motion:!reduced.matches,sound:false,lowQuality:false,orbit:0,targetOrbit:0,revealing:false,completed:0,manualStation:false,manualKind:'none' as ManualKind,manualPhase:'idle' as ManualPhase};
// One small icon set (16-unit grid, round caps); the static buttons carry the same drawings in template.html.
const ICON={
 play:'<svg class="icon" viewBox="0 0 16 16" aria-hidden="true" focusable="false"><path d="M5.2 3.3v9.4L12.6 8z" fill="currentColor" stroke="none"/></svg>',
 pause:'<svg class="icon" viewBox="0 0 16 16" aria-hidden="true" focusable="false"><path d="M5.6 3.6v8.8M10.4 3.6v8.8"/></svg>',
 restart:'<svg class="icon" viewBox="0 0 16 16" aria-hidden="true" focusable="false"><path d="M12.9 6.6A5.1 5.1 0 1 0 13.1 9.2"/><path d="M13.2 3.2v3.4H9.8"/></svg>',
 arrow:'<svg class="icon" viewBox="0 0 16 16" aria-hidden="true" focusable="false"><path d="M3 8h9.4M8.6 4.2 12.4 8l-3.8 3.8"/></svg>',
};
const READY=35.9,END=OUTRO.end;let endAt=READY,lastTime=performance.now(),lastStep=-1,dirty=true,lastUI=0,counted=false;
let dragging=false,startX=0,startOrbit=0,motionOverride=false,audio:AudioContext|null=null,osc:OscillatorNode|null=null,gain:GainNode|null=null;
let audioMotorTarget=0;
let manualTarget:number|null=null,manualNext:ManualPhase|null=null;
let manualHoldActive=false,manualHoldClock=0,manualStopping=false;
// Scripted frame mode for deterministic video capture: the clock is driven from outside
// (api.record.frame), the UI keeps its 'running' appearance, and the rAF loop does not advance time.
let scripted=false;
const TRAY_CAPACITY=4;const batches:{id:string,name:string}[]=[];let toastTimer:number|undefined;
function toast(s:string):void{el('toast').textContent=s;el('toast').classList.add('visible');window.clearTimeout(toastTimer);toastTimer=window.setTimeout(()=>el('toast').classList.remove('visible'),2200);}
function recipeIcon(r:Recipe):string{
 const grid=r.family==='ice'?['  1   ',' 111  ','11111 ',' 222  ',' 222  ',' 222  ']:r.id==='strawberry'?[' 333  ','11111 ','11111 ',' 111  ',' 111  ','  1   ']:r.id==='mango'?[' 3    ',' 111  ','11111 ','11111 ',' 1111 ','  11  ']:[' 33   ',' 111  ','11111 ','11211 ','11211 ',' 111  '];
 const colors:{[k:string]:string}={'1':r.family==='ice'?r.colors[1]:r.accent,'2':r.family==='ice'?'#d4bea0':'#b5c184','3':'#668451'};
 return '<svg viewBox="0 0 30 30" aria-hidden="true">'+grid.flatMap((row,y)=>[...row].flatMap((a,x)=>a===' '?[]:[`<rect x="${x*5}" y="${y*5}" width="5" height="5" fill="${colors[a]}"/>`])).join('')+'</svg>';
}
function keepSelectedRecipeVisible():void{
 const wrap=el('recipes'),selected=wrap.querySelector<HTMLElement>('.selected');
 if(selected&&wrap.clientWidth>0&&wrap.scrollWidth>wrap.clientWidth){const a=selected.getBoundingClientRect(),b=wrap.getBoundingClientRect();wrap.scrollLeft+=a.left-b.left-(wrap.clientWidth-a.width)/2;}
}
function drawRecipes():void{
 el('recipes').innerHTML=RECIPES.filter(r=>filter==='all'||r.family===filter).map(r=>`<button class="recipe-card${r.id===recipe.id?' selected':''}" data-recipe="${r.id}" aria-pressed="${r.id===recipe.id}" style="--accent:${r.accent};--pale:${r.pale}">${recipeIcon(r)}<span><span class="recipe-title">${r.name}</span><span class="recipe-sub">${r.family==='ice'?'CHURNED & SWIRLED':'FRESHLY BLENDED'}</span></span></button>`).join('');
 document.querySelectorAll<HTMLButtonElement>('[data-recipe]').forEach(b=>b.addEventListener('click',()=>selectRecipe(b.dataset.recipe!)));
 keepSelectedRecipeVisible();
}
function rebuildSteps():void{
 steps=recipeSteps(recipe);lastStep=-1;el('steps').innerHTML=steps.map((s,i)=>`<button class="step" data-step="${i}" title="${s.name}" aria-label="转到${s.name}"><span></span></button>`).join('');
 document.querySelectorAll<HTMLButtonElement>('[data-step]').forEach((b,i)=>b.addEventListener('click',()=>seek(steps[i].view)));
 // Station tabs jump to that station's first step; a station this recipe never visits stays dimmed.
 document.querySelectorAll<HTMLButtonElement>('[data-station]').forEach(b=>{const n=Number(b.dataset.station),first=steps.find(s=>s.station===n);b.dataset.available=first?'1':'0';b.title=first?`跳到「${first.name}」`:'本配方不经过这个工位';});
}
function initAudio():void{if(audio)return;try{audio=new AudioContext();osc=audio.createOscillator();gain=audio.createGain();gain.gain.value=0;osc.type='sine';osc.frequency.value=65;osc.connect(gain);gain.connect(audio.destination);osc.start();}catch{state.sound=false;}}
const COLD_TIME={closed:2.65,open:3.95,loaded:11.20,sealed:12.65,churned:22.05} as const;
const BLEND_TIME={arriving:13.10,open:14.30,loaded:19.95,sealed:21.05,blending:23.60,stopped:24.30,poured:32.10} as const;
function manualBlendGain():number{
 if(!manualHoldActive)return 0;
 if(!manualStopping)return 1;
 const p=Math.max(0,Math.min(1,(state.t-BLEND_TIME.blending)/(BLEND_TIME.stopped-BLEND_TIME.blending)));
 return 1-easeC2(p);
}
function syncManualControls():void{
 const active=state.manualStation,activeCold=active&&state.manualKind==='cold',activeBlend=active&&state.manualKind==='blend';
 const coldPanel=el('station-panel'),blendPanel=el('blend-panel');coldPanel.hidden=!activeCold;blendPanel.hidden=!activeBlend;document.body.classList.toggle('manual-mode',active);
 const openPanel=activeCold?coldPanel:activeBlend?blendPanel:null;
 if(openPanel){const w=host.parentElement!.getBoundingClientRect(),p=openPanel.getBoundingClientRect();document.body.style.setProperty('--manual-panel-bottom',`${Math.round(p.bottom-w.top)+8}px`);}
 if(activeCold){
  const notes:Record<string,string>={closed:'上盖关闭。先打开料槽，才能加入原料。',open:'上盖已经完全移开。现在可以加入乳基底与风味原料。',loaded:'原料已经进入料槽。先合上上盖，机器才允许启动。',sealed:'上盖已合稳。安全条件满足，可以启动制冷搅拌。',churned:'制冷搅拌已经停稳。把流程交回工作台，继续接料与出品。'};
  el('manual-note').textContent=state.running?'动作进行中，请等器具停稳。':notes[state.manualPhase]??'';
 }
 const coldOrder:[string,ManualPhase][]=[['manual-open','closed'],['manual-load','open'],['manual-close','loaded'],['manual-start','sealed']];
 const coldSeq:ManualPhase[]=['closed','open','loaded','sealed','churned'];
 coldOrder.forEach(([id,phase],i)=>{const b=el<HTMLButtonElement>(id);b.disabled=!activeCold||state.running||state.manualPhase!==phase;b.classList.toggle('done',activeCold&&coldSeq.indexOf(state.manualPhase)>i);});
 el<HTMLButtonElement>('manual-continue').hidden=!activeCold||state.manualPhase!=='churned';
 if(activeBlend){
  const notes:Record<string,string>={arriving:'搅拌杯正在进入工位；先让杯体与已移开的杯盖完全就位。',open:'杯体已稳，杯盖停在侧边。现在可以让果块和牛奶依次进入杯中。',loaded:'原料已全部进入杯中。先合盖，禁止敞口启动。',sealed:'杯盖已经压稳。现在才允许启动搅打。',blending:'机器已经达到工作转速。先执行停机，让震动与旋涡完全衰减。',stopped:'电机已停稳，杯盖开始移开。现在可以提壶并从真实壶嘴倒出。',poured:'搅拌壶已经回到底座，接杯完成。把流程交回工作台做最后装饰。'};
  el('blend-note').textContent=state.running?'动作进行中，请等器具完成这一段运动。':notes[state.manualPhase]??'';
 }
 const blendOrder:[string,ManualPhase][]=[['blend-open','arriving'],['blend-load','open'],['blend-close','loaded'],['blend-start','sealed'],['blend-stop','blending'],['blend-pour','stopped']];
 const blendSeq:ManualPhase[]=['arriving','open','loaded','sealed','blending','stopped','poured'];
 blendOrder.forEach(([id,phase],i)=>{const b=el<HTMLButtonElement>(id);b.disabled=!activeBlend||state.running||state.manualPhase!==phase;b.classList.toggle('done',activeBlend&&blendSeq.indexOf(state.manualPhase)>i);});
 el<HTMLButtonElement>('blend-continue').hidden=!activeBlend||state.manualPhase!=='poured';
 document.querySelectorAll<HTMLButtonElement>('[data-recipe],[data-filter],[data-step]').forEach(b=>b.disabled=active);
 document.querySelectorAll<HTMLButtonElement>('[data-station]').forEach(b=>b.disabled=active||b.dataset.available!=='1');
 slider.disabled=active;el<HTMLButtonElement>('play').disabled=active;el<HTMLButtonElement>('preview').disabled=active;el<HTMLButtonElement>('surprise').disabled=active;
 const cold=el<HTMLButtonElement>('cold-station');cold.hidden=recipe.family!=='ice';cold.disabled=active||recipe.family!=='ice'||state.revealing||state.t>=READY;cold.classList.toggle('available',!cold.disabled);
 const blend=el<HTMLButtonElement>('blend-station');blend.hidden=recipe.family!=='shake';blend.disabled=active||recipe.family!=='shake'||state.revealing||state.t>=READY;blend.classList.toggle('available',!blend.disabled);
}
function enterColdStation():void{
 if(recipe.family!=='ice'||state.revealing||state.t>=READY)return;pause();dragging=false;world.setManualBlendMotor(null);manualHoldActive=false;manualHoldClock=0;manualStopping=false;state.manualStation=true;state.manualKind='cold';state.manualPhase='closed';manualTarget=null;manualNext=null;state.t=COLD_TIME.closed;endAt=READY;lastStep=-1;dirty=true;updateUI();world.render(state.t,0,state.orbit);toast('制冷机手动工位已接管。');
}
function enterBlendStation():void{
 if(recipe.family!=='shake'||state.revealing||state.t>=READY)return;pause();dragging=false;world.setManualBlendMotor(null);manualHoldActive=false;manualHoldClock=0;manualStopping=false;state.manualStation=true;state.manualKind='blend';state.manualPhase='arriving';manualTarget=null;manualNext=null;state.t=BLEND_TIME.arriving;endAt=READY;lastStep=-1;dirty=true;updateUI();world.render(state.t,0,state.orbit);toast('搅拌机手动工位已接管。');
}
function manualAction(action:'open'|'load'|'close'|'start'):void{
 if(!state.manualStation||state.manualKind!=='cold'||recipe.family!=='ice')throw new Error('手动制冷工位未启用');
 const map={open:{from:'closed',to:'open',target:COLD_TIME.open},load:{from:'open',to:'loaded',target:COLD_TIME.loaded},close:{from:'loaded',to:'sealed',target:COLD_TIME.sealed},start:{from:'sealed',to:'churned',target:COLD_TIME.churned}} as const;const m=map[action];
 if(state.running)throw new Error('上一动作尚未完成');if(state.manualPhase!==m.from)throw new Error(`当前状态不能执行 ${action}`);
 manualTarget=m.target;manualNext=m.to;state.running=true;lastTime=performance.now();dirty=true;updateUI();
}
function blendAction(action:'open'|'load'|'close'|'start'|'stop'|'pour'):void{
 if(!state.manualStation||state.manualKind!=='blend'||recipe.family!=='shake')throw new Error('手动搅拌工位未启用');
 const map={open:{from:'arriving',to:'open',target:BLEND_TIME.open},load:{from:'open',to:'loaded',target:BLEND_TIME.loaded},close:{from:'loaded',to:'sealed',target:BLEND_TIME.sealed},start:{from:'sealed',to:'blending',target:BLEND_TIME.blending},stop:{from:'blending',to:'stopped',target:BLEND_TIME.stopped},pour:{from:'stopped',to:'poured',target:BLEND_TIME.poured}} as const;const m=map[action];
 if(state.running)throw new Error('上一动作尚未完成');if(state.manualPhase!==m.from)throw new Error(`当前状态不能执行 ${action}`);
 if(action==='stop'){manualStopping=true;}
 manualTarget=m.target;manualNext=m.to;state.running=true;lastTime=performance.now();dirty=true;updateUI();
}
function leaveManual(continueOutput=false):void{
 const kind=state.manualKind,phase=state.manualPhase;const canContinue=continueOutput&&((kind==='cold'&&phase==='churned')||(kind==='blend'&&phase==='poured'));
 state.running=false;manualTarget=null;manualNext=null;manualHoldActive=false;manualHoldClock=0;manualStopping=false;world.setManualBlendMotor(null);state.manualStation=false;state.manualKind='none';state.manualPhase='idle';document.body.classList.remove('manual-mode');syncManualControls();
 if(canContinue){state.running=true;lastTime=performance.now();dirty=true;updateUI();toast(kind==='blend'?'搅拌工位完成，继续自动收尾。':'制冷工位完成，继续自动出品。');}else{updateUI();}
}
function pause():void{state.running=false;audioMotorTarget=0;updateUI();if(gain&&audio)gain.gain.setTargetAtTime(0,audio.currentTime,.03);}
function play():void{
 if(state.manualStation){toast('手动工位中，请按顺序完成当前操作。');return;}
 if(state.running){pause();return;}
 if(state.t>=endAt-.001){state.t=0;state.revealing=false;endAt=READY;counted=false;}
 if(state.sound){initAudio();void audio?.resume();}
 state.running=true;lastTime=performance.now();dirty=true;updateUI();
}
function seek(t:number):void{
 if(!Number.isFinite(t))throw new Error('时间必须为有限数值');
 if(state.manualStation)leaveManual(false);
 pause();state.t=Math.max(0,Math.min(END,t));state.revealing=state.t>=36;endAt=state.revealing?END:READY;
 lastStep=-1;dirty=true;updateUI();world.render(state.t,0,state.orbit);
}
function selectRecipe(id:string):void{
 const next=getRecipe(id); // Validate before interrupting an active workflow.
 if(filter!=='all'&&filter!==next.family){filter='all';document.querySelectorAll<HTMLButtonElement>('[data-filter]').forEach(x=>{const on=x.dataset.filter==='all';x.classList.toggle('active',on);x.setAttribute('aria-pressed',String(on));});}
 pause();dragging=false;if(state.manualStation)leaveManual(false);world.setManualBlendMotor(null);manualHoldActive=false;manualHoldClock=0;manualStopping=false;recipe=next;state.recipe=id;state.t=0;state.revealing=false;endAt=READY;state.orbit=state.targetOrbit=0;counted=false;state.manualStation=false;state.manualKind='none';state.manualPhase='idle';manualTarget=null;manualNext=null;
 world.setRecipe(id);document.documentElement.style.setProperty('--accent',recipe.accent);document.documentElement.style.setProperty('--pale',recipe.pale);
 el('recipe-name').textContent=recipe.name;el('recipe-english').textContent=recipe.english;
 el('ingredients').innerHTML=recipe.ingredients.map(s=>`<span>${s}</span>`).join('');
 el('url-error').textContent='';drawRecipes();rebuildSteps();dirty=true;updateUI();world.resize();world.render(0,0,0);
}
function paintOutroUI():void{
 const p=outroProgress(state.t),body=document.body;
 body.style.setProperty('--outro-ui',String(p.ui));body.style.setProperty('--outro-offset',`${10*(1-p.ui)}px`);
 body.style.setProperty('--outro-peripheral',String(p.peripheral));
 body.style.setProperty('--outro-copy',String(1-ramp(state.t,39.85,40.08)+ramp(state.t,40.08,40.42)));
 body.style.setProperty('--ready-action',state.t>=READY-.001&&state.t<36?'1':'0');
 const form=el<HTMLFormElement>('url-form');form.hidden=p.ui<=0;form.inert=p.ui<.999;form.setAttribute('aria-hidden',String(p.ui<=0));
}
function beginReveal():void{
 if(state.manualStation||state.revealing||state.t<READY-.001)return;
 pause();dragging=false;state.revealing=true;endAt=END;state.t=36;
 if(reduced.matches){seek(END);}else{state.running=true;lastTime=performance.now();dirty=true;updateUI();}
}
function updateUI():void{
 const code=state.t>=40.08,ready=state.t>=READY-.001&&state.t<36;
 const old=document.body.classList.contains('code-mode');document.body.classList.toggle('code-mode',code);
 if(old!==code){if(!code)keepSelectedRecipeVisible();dirty=true;}
 paintOutroUI();el('surprise').hidden=!ready;el('preview').hidden=ready||state.revealing;
 el('play-label').textContent=state.running?'暂停片刻':state.t>=endAt-.001?'再做一份':state.t>.01?'继续制作':'开始制作';
 el('play-icon').innerHTML=state.running?ICON.pause:state.t>=endAt-.001?ICON.restart:ICON.play;
 el('play').setAttribute('aria-label',state.running?'暂停制作':'开始或继续制作');
 slider.max=String(END);slider.value=String(state.t);slider.style.setProperty('--progress',`${state.t/END*100}%`);
 el('clock').textContent=`${String(Math.floor(state.t)).padStart(2,'0')} / ${END}s`;
 let index=steps.length-1;while(index>0&&state.t<steps[index].start)index--;
 if(index!==lastStep||state.revealing){
  if(state.revealing)el('stage-number').innerHTML=ICON.arrow;else el('stage-number').textContent=String(index+1).padStart(2,'0');
  el('stage-name').textContent=code?'新的入口':state.revealing?'再换个角度':steps[index].name;
  el('stage-note').textContent=code?'刚才的食材和器具方块，组成了一个真正的二维码。':state.revealing?'那些小方块，正在去往新的位置。':steps[index].note;
  document.querySelectorAll<HTMLElement>('[data-station]').forEach(e=>e.classList.toggle('on',Number(e.dataset.station)===steps[index].station&&!state.revealing));
  document.querySelectorAll<HTMLElement>('.step').forEach((e,i)=>{e.classList.toggle('active',i===index&&!state.revealing);e.classList.toggle('past',i<index);e.setAttribute('aria-current',i===index?'step':'false');});lastStep=index;
 }
 el('run-state').textContent=code?'等待扫码':ready?'出品完成':state.running?'制作中':state.t>.01?'已暂停':'等待开工';
 el('open-status').textContent=state.manualStation?'手动工位':state.running?'制作中':'随时开工';
 el('world-caption').textContent=code?'拿起手机，扫一扫':state.revealing?'换个角度，看见不同':dragging?'轻轻转动这个小世界':'拖动工作台 · 360° 环视';
 el('motion-state').textContent=state.motion?'开':'关';el('motion').setAttribute('aria-pressed',String(state.motion));
 el('sound-state').textContent=state.sound?'开':'关';el('sound').setAttribute('aria-pressed',String(state.sound));
 syncManualControls();
}
function setDestination(url:string):void{const clean=url.trim();world.setUrl(clean);el<HTMLInputElement>('destination').value=clean;el('demo-note').textContent='入口已更新。';el('url-error').textContent='';seek(END);}
function syncCollection():void{
 const shelf=batches.slice(-TRAY_CAPACITY);state.completed=batches.length;
 el('batch-count').textContent=String(state.completed).padStart(2,'0');el('tray-count').textContent=`${shelf.length} / ${TRAY_CAPACITY}`;
 el('batch-list').innerHTML=batches.length?batches.slice(-5).map((r,i)=>`<button class="batch-item" data-batch="${i}">${r.name}${ICON.arrow}</button>`).join(''):'<p>展示架还空着。先做第一份吧。</p>';
 document.querySelectorAll<HTMLButtonElement>('[data-batch]').forEach((b,i)=>b.addEventListener('click',()=>{selectRecipe(batches.slice(-5)[i].id);seek(READY);}));
 world.setShelf(shelf.map(x=>x.id));dirty=true;
}
function recordBatch():void{
 if(counted)return;counted=true;const wasFull=batches.length>=TRAY_CAPACITY;batches.push({id:recipe.id,name:recipe.name});syncCollection();
 toast(wasFull?recipe.name+'上架；最早一份已从四格展示架取走。':recipe.name+'，做好并放上展示架了。');
}
try{
 world=new WorkbenchWorld(host);world.setMotion(state.motion);el('loading').remove();
 const home=selfUrl();world.setUrl(home);el<HTMLInputElement>('destination').value=home;
 selectRecipe('avocado');
 el('play').addEventListener('click',play);el('preview').addEventListener('click',()=>seek(READY));
 el('cold-station').addEventListener('click',enterColdStation);el('blend-station').addEventListener('click',enterBlendStation);
 el('manual-open').addEventListener('click',()=>manualAction('open'));el('manual-load').addEventListener('click',()=>manualAction('load'));el('manual-close').addEventListener('click',()=>manualAction('close'));el('manual-start').addEventListener('click',()=>manualAction('start'));
 el('manual-exit').addEventListener('click',()=>leaveManual(false));el('manual-continue').addEventListener('click',()=>leaveManual(true));
 el('blend-open').addEventListener('click',()=>blendAction('open'));el('blend-load').addEventListener('click',()=>blendAction('load'));el('blend-close').addEventListener('click',()=>blendAction('close'));el('blend-start').addEventListener('click',()=>blendAction('start'));el('blend-stop').addEventListener('click',()=>blendAction('stop'));el('blend-pour').addEventListener('click',()=>blendAction('pour'));el('blend-exit').addEventListener('click',()=>leaveManual(false));el('blend-continue').addEventListener('click',()=>leaveManual(true));
 el('reset').addEventListener('click',()=>selectRecipe(recipe.id));el('brand').addEventListener('click',e=>{e.preventDefault();selectRecipe(recipe.id);});
 document.querySelectorAll<HTMLButtonElement>('[data-station]').forEach(b=>b.addEventListener('click',()=>{const first=steps.find(s=>s.station===Number(b.dataset.station));if(first)seek(first.view);}));
 el('surprise').addEventListener('click',beginReveal);
 el('speed').addEventListener('click',()=>{state.speed=state.speed===1?.5:1;el('speed').textContent=state.speed===1?'0.5× 慢放':'1× 正常';el('speed').setAttribute('aria-pressed',String(state.speed===.5));});
 el('motion').addEventListener('click',()=>{motionOverride=true;state.motion=!state.motion;world.setMotion(state.motion);dirty=true;updateUI();});
 reduced.addEventListener('change',e=>{if(!motionOverride){state.motion=!e.matches;world.setMotion(state.motion);dirty=true;updateUI();}});
 el('sound').addEventListener('click',()=>{state.sound=!state.sound;if(state.sound){initAudio();void audio?.resume();}updateUI();});
 el('quality').addEventListener('click',()=>{state.lowQuality=!state.lowQuality;world.setQuality(state.lowQuality);el('quality').textContent=state.lowQuality?'画质 轻量':'画质 标准';el('quality').setAttribute('aria-pressed',String(state.lowQuality));dirty=true;});
 document.querySelectorAll<HTMLButtonElement>('[data-filter]').forEach(b=>b.addEventListener('click',()=>{filter=b.dataset.filter!;document.querySelectorAll<HTMLButtonElement>('[data-filter]').forEach(x=>{x.classList.toggle('active',x===b);x.setAttribute('aria-pressed',String(x===b));});drawRecipes();}));
 slider.addEventListener('input',()=>seek(Number(slider.value)));
 el('url-form').addEventListener('submit',e=>{e.preventDefault();try{setDestination(el<HTMLInputElement>('destination').value);}catch(error){el('url-error').textContent=error instanceof Error?error.message:'链接无效';}});
 el('save-code').addEventListener('click',()=>{const m=world.getMatrix(),n=m.length,s=18,canvas=document.createElement('canvas');canvas.width=canvas.height=(n+8)*s;const ctx=canvas.getContext('2d');if(!ctx)return;ctx.fillStyle='#f7f1df';ctx.fillRect(0,0,canvas.width,canvas.height);ctx.fillStyle='#294532';m.forEach((row,y)=>row.forEach((v,x)=>{if(v)ctx.fillRect((x+4)*s,(y+4)*s,s,s);}));const a=document.createElement('a');a.download='cold-lab-code.png';a.href=canvas.toDataURL();a.click();});
 const canvas=world.getCanvas();canvas.addEventListener('pointerdown',e=>{if(state.revealing)return;dragging=true;startX=e.clientX;startOrbit=state.targetOrbit;canvas.setPointerCapture(e.pointerId);});canvas.addEventListener('pointermove',e=>{if(dragging)state.targetOrbit=startOrbit-(e.clientX-startX)*.0065;});canvas.addEventListener('pointerup',e=>{dragging=false;if(canvas.hasPointerCapture(e.pointerId))canvas.releasePointerCapture(e.pointerId);updateUI();});canvas.addEventListener('pointercancel',()=>dragging=false);
 window.addEventListener('resize',()=>{world.resize();keepSelectedRecipeVisible();dirty=true;});
 // The stage box also changes without a window resize (manual panels on phones, side panel on
 // desktop). Re-fit the renderer whenever it does, instead of letting CSS stretch the canvas.
 if('ResizeObserver' in window)new ResizeObserver(()=>{world.resize();dirty=true;}).observe(host);window.addEventListener('keydown',e=>{if(['INPUT','TEXTAREA','BUTTON','SELECT'].includes((e.target as HTMLElement)?.tagName))return;if(e.code==='Space'){e.preventDefault();play();}if(e.code==='ArrowRight'){e.preventDefault();seek(Math.min(endAt,state.t+1));}if(e.code==='ArrowLeft'){e.preventDefault();seek(state.t-1);}});
 document.addEventListener('visibilitychange',()=>{if(document.hidden)pause();lastTime=performance.now();});
 // Both the old API alias and the workbench API are retained for repeatable tests.
 const api={seek,play,pause,beginReveal,selectRecipe,enterColdStation,enterBlendStation,manualAction,blendAction,leaveManual,state:()=>({...state,url:world.url,step:lastStep,version:'workbench-v14',endAt,manualTarget,manualHoldActive,manualHoldClock,manualStopping,manualMotorGain:manualBlendGain(),audioMotorTarget,shelf:world.getShelf(),history:batches.map(x=>x.id)}),matrix:()=>world.getMatrix(),setUrl:setDestination,frame:(t:number)=>world.debugFrame(t),recipes:()=>RECIPES.map(r=>({id:r.id,family:r.family})),motion:(enabled:boolean)=>{state.motion=enabled;world.setMotion(enabled);dirty=true;updateUI();},debugShelf:(ids:string[])=>{world.setShelf(ids);dirty=true;},renderBenchmark:(t:number,orbit=0)=>world.render(t,0,orbit),
  setOrbit:(v:number)=>{state.orbit=state.targetOrbit=v;dirty=true;},
  record:{
   begin:()=>{scripted=true;state.running=true;lastTime=performance.now();updateUI();},
   frame:(t:number)=>{
    if(!scripted)return;
    const limit=endAt;state.t=Math.max(0,Math.min(limit,t));
    if(state.t>=limit-.0001){state.t=limit;state.running=false;if(endAt===READY)recordBatch();}
    paintOutroUI();world.render(state.t,0,state.orbit);paintedT=state.t;paintedOrbit=state.orbit;dirty=false;updateUI();
   },
   end:()=>{scripted=false;state.running=false;updateUI();}
  }};
 win.__workbench=api;win.__avocado=api;
 let paintedT=-1,paintedOrbit=NaN;
 function tick(now:number):void{
   const dt=Math.min((now-lastTime)/1000,.08);lastTime=now;
   if(!document.hidden){
     if(state.running){
       const limit=manualTarget??endAt;const rate=manualTarget!==null?1.8:1;if(!scripted)state.t=Math.min(limit,state.t+dt*state.speed*rate);
       if(state.t>=limit-.0001){state.running=false;
         if(manualTarget!==null){
           const arrived=manualNext??state.manualPhase;state.t=limit;state.manualPhase=arrived;manualTarget=null;manualNext=null;
           if(state.manualKind==='blend'&&arrived==='blending'){manualHoldActive=true;manualHoldClock=0;manualStopping=false;world.setManualBlendMotor(0,1);}
           if(state.manualKind==='blend'&&arrived==='stopped'){manualHoldActive=false;manualStopping=false;world.setManualBlendMotor(null);}
           dirty=true;updateUI();
         } else{if(endAt===READY)recordBatch();updateUI();}
       }
     }
     if(state.manualStation&&state.manualKind==='blend'&&manualHoldActive){
       manualHoldClock+=dt;
       const motorGain=manualBlendGain();
       world.setManualBlendMotor(manualHoldClock,motorGain);
       if(state.motion&&motorGain>.0001)dirty=true;
     }
     state.orbit+=(state.targetOrbit-state.orbit)*(1-Math.exp(-11*dt));if(Math.abs(state.targetOrbit-state.orbit)<.000015)state.orbit=state.targetOrbit;
     if(dirty||state.t!==paintedT||state.orbit!==paintedOrbit){paintOutroUI();world.render(state.t,0,state.orbit);paintedT=state.t;paintedOrbit=state.orbit;dirty=false;}
     if(now-lastUI>90){updateUI();lastUI=now;}
     if(gain&&osc&&audio){const mt=recipe.family==='ice'?21.08+Math.max(0,Math.min(1,(state.t-13)/9))*3.17:state.t;const holdAudio=state.manualStation&&state.manualKind==='blend'&&manualHoldActive;const v=state.sound?(holdAudio?manualBlendGain():state.running?motorEnvelope(mt):0):0;audioMotorTarget=v;/* Same C2 control envelope as the visual rig; Web Audio keeps only a short anti-click smoothing. */gain.gain.setTargetAtTime(.019*v,audio.currentTime,.025);osc.frequency.setTargetAtTime(43+39*v,audio.currentTime,.045);}else{audioMotorTarget=0;}
   }
   requestAnimationFrame(tick);
 }
 requestAnimationFrame(tick);
}catch(error){console.error(error);const loading=document.getElementById('loading');if(loading)loading.textContent='场景未能打开。请检查浏览器的硬件加速设置。';el<HTMLButtonElement>('play').disabled=true;}
