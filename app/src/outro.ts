import { cameraDistance, type Cube, type V3 } from './world.js';
import { ramp } from './motion.js';
declare const THREE:any;

/** One reversible scene-time track. No DOM resize, material swap or random runtime
 * forces at the finale boundaries. The production timeline remains unchanged. */
export const OUTRO={start:36,release:36.16,land:39.86,cameraEnd:40.04,uiStart:40.12,uiEnd:40.86,end:41};
const lerp=(a:number,b:number,u:number)=>a+(b-a)*u;
export function outroProgress(t:number){return {
 camera:ramp(t,36.35,OUTRO.cameraEnd), flat:ramp(t,38.25,40.04),
 glass:1-ramp(t,36.15,37.20), ui:ramp(t,OUTRO.uiStart,OUTRO.uiEnd),
 furniture:ramp(t,37.25,40.0), shadow:1-ramp(t,37.1,40.0),
 peripheral:1-.7*ramp(t,36.12,37.12),
};}
export function outroColor(a:string,b:string,u:number):string {
 if(u<=0)return a;if(u>=1)return b;
 const aa=parseInt(a.slice(1),16),bb=parseInt(b.slice(1),16);
 const v=[16,8,0].map(k=>Math.round(lerp((aa>>k)&255,(bb>>k)&255,u)));
 return '#'+((v[0]<<16)|(v[1]<<8)|v[2]).toString(16).padStart(6,'0');
}
type Q=[number,number,number,number];
interface Track {source:Cube; to:V3; size:V3; color:string; release:number; land:number; q:Q; generated:boolean;}
export interface OutroPlan {tracks:Track[]; glass:Cube[]; tiles:Cube[]; base:Cube[]; sourceCount:number;}
function orientation(c:Cube):Q{
 if(c.q)return [...c.q];
 const q=new THREE.Quaternion().setFromEuler(new THREE.Euler(...(c.r??[0,0,0])));return [q.x,q.y,q.z,q.w];
}
/** Exact subdivision of opaque long slats, with no cracks/no scale change at t=36.
 * It prevents an entire shelf plank from becoming one stretching QR rectangle. */
function subdivide(c:Cube):Cube[]{
 const parts=c.s.map(s=>Math.max(1,Math.ceil(s/.38))),s=c.s.map((v,i)=>v/parts[i]) as V3;
 const q=orientation(c),qq=new THREE.Quaternion(...q),out:Cube[]=[];
 for(let x=0;x<parts[0];x++)for(let y=0;y<parts[1];y++)for(let z=0;z<parts[2];z++){
  const offset=new THREE.Vector3((x+.5)*s[0]-c.s[0]/2,(y+.5)*s[1]-c.s[1]/2,(z+.5)*s[2]-c.s[2]/2).applyQuaternion(qq);
  out.push({...c,p:[c.p[0]+offset.x,c.p[1]+offset.y,c.p[2]+offset.z],s:[...s],q});
 }return out;
}
export function createOutroPlan(snapshot:Cube[],matrix:boolean[][]):OutroPlan{
 const base=snapshot.filter(c=>c.role==='base'),tiles=snapshot.filter(c=>c.role==='tile');
 const glass=snapshot.filter(c=>c.glass);
 const sources=snapshot.filter(c=>c.role!=='base'&&c.role!=='tile'&&!c.glass).flatMap(subdivide);
 const n=matrix.length,side=n+8,unit=6.4/side;
 const cells:{p:V3;dark:boolean}[]=[];
 for(let z=0;z<side;z++)for(let x=0;x<side;x++)cells.push({p:[(x-(side-1)/2)*unit,.115,(z-(side-1)/2)*unit],dark:x>=4&&z>=4&&x<n+4&&z<n+4&&matrix[z-4][x-4]});
 // Local, one-to-one assignment. Dark modules get real source geometry first;
 // remaining sources become the cream field. No random crossing of every pair.
 const unclaimed=new Set(sources.map((_,i)=>i)),tracks:Track[]=[];
 const ordered=[...cells.filter(c=>c.dark),...cells.filter(c=>!c.dark)];
 ordered.forEach((dst,i)=>{
  let selected=-1,best=Infinity;
  for(const k of unclaimed){const p=sources[k].p,d=(p[0]*.78-dst.p[0])**2+(p[2]*.78-dst.p[2])**2+.012*p[1];if(d<best){best=d;selected=k;}}
  const generated=selected<0;
  if(!generated)unclaimed.delete(selected);
  const c=generated?{p:[dst.p[0],.0551,dst.p[2]] as V3,s:[.0001,.0001,.0001] as V3,color:'#f7f1df'}:sources[selected];
  const topDown=Math.max(0,Math.min(1,(3.5-c.p[1])/4));
  tracks.push({source:c,to:dst.p,size:[unit*1.001,.055,unit*1.001],color:dst.dark?'#294532':'#f7f1df',q:orientation(c),generated,
   release:generated?37.0:OUTRO.release+.27*topDown,land:OUTRO.land-.16*(1-Math.min(1,Math.hypot(dst.p[0],dst.p[2])/4.6))});
 });
 // Large stock collections may exceed the code-cell budget. Retire these pieces
 // into the pale insert gradually; never stack multiple dark modules in one slot.
 for(const k of unclaimed){const c=sources[k];tracks.push({source:c,to:[Math.max(-3,Math.min(3,c.p[0]*.7)),.035,Math.max(-3,Math.min(3,c.p[2]*.7))],size:[.0001,.0001,.0001],color:'#f7f1df',q:orientation(c),generated:false,release:36.2,land:39.15});}
 return {tracks,glass,base,tiles,sourceCount:sources.length};
}
function qToIdentity(q:Q,u:number):Q{
 if(u<=0)return [...q];if(u>=1)return [0,0,0,1];
 const sign=q[3]<0?-1:1,theta=Math.acos(Math.min(1,Math.abs(q[3])));
 if(theta<1e-8)return [0,0,0,1];
 const k=Math.sin((1-u)*theta)/Math.sin(theta)*sign;
 return [q[0]*k,q[1]*k,q[2]*k,Math.cos((1-u)*theta)];
}
export function sampleOutro(plan:OutroPlan,t:number):Cube[]{
 const progress=outroProgress(t),out:Cube[]=[];
 for(const c of plan.base)out.push({...c,color:outroColor(c.color,'#f5f1e8',progress.furniture)});
 for(const c of plan.tiles)out.push({...c,color:outroColor(c.color,'#f7f1df',ramp(t,36.45,39.3))});
 for(const c of plan.glass)if(progress.glass>0)out.push({...c,p:[c.p[0],c.p[1]+.12*ramp(t,36.25,37.2),c.p[2]]});
 plan.tracks.forEach((a,i)=>{
  const u=ramp(t,a.release,a.land),h=a.generated?.07:.42+Math.min(2.7,a.source.p[1])*.12;
  const p=a.source.p.map((v,k)=>lerp(v,a.to[k],u)) as V3;p[1]+=4*u*(1-u)*h;
  const compact=ramp(t,a.release+.22,a.land-.12),s=a.source.s.map((v,k)=>lerp(v,a.size[k],compact)) as V3;
  out.push({p,s,color:outroColor(a.source.color,a.color,ramp(t,37.18,a.land)),q:qToIdentity(a.q,u),role:'reveal-voxel',part:String(i)});
 });return out;
}
/** Pixel-space framing reserve is introduced with camera motion, never by resizing
 * the canvas. Mobile keeps the recipe strip; the code settles below its form.
 * Perspective distance follows `h`; the finale looks straight down, so the code plane
 * projects without distortion and stays scannable. */
export function outroCamera(t:number,width:number,height:number,orbit=0,cut=0,mobile=width<=700){
 const p=outroProgress(t).camera,aspect=width/height;
 const reserve=mobile?0:Math.min(290,width*.31);
 const side=Math.max(80,Math.min(mobile?height-126:height-56,width-reserve-36));
 const finalH=6.4*height/side;
 const initialH=Math.max(10.3+.65*cut,14.8/aspect);
 const zoom=ramp(t,38.35,OUTRO.cameraEnd);
 // Rise with enough room for the whole counter first; only push in after the
 // surrounding furniture is nearly pale. This avoids clipping its corners mid-flight.
 const h=lerp(initialH,finalH,zoom)+1.10*Math.sin(Math.PI*p)**2;
 const target:V3=[mobile?0:reserve*.5*finalH/height*p,lerp(.65+.25*cut,0,p),mobile?-45*finalH/height*p:0];
 const home=Math.PI/4+orbit,az=lerp(Math.atan2(Math.sin(home),Math.cos(home)),0,p),el=lerp(.64,Math.PI/2-.000001,p),radius=cameraDistance(h);
 return {h,aspect,target,position:[target[0]+Math.sin(az)*Math.cos(el)*radius,target[1]+Math.sin(el)*radius,target[2]+Math.cos(az)*Math.cos(el)*radius] as V3,progress:p};
}
