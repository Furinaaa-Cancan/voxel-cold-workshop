import * as THREE from 'three';

// Geometry stays in the same frame as the held prop. Probe the sharpened
// contour and limit the entire knife (including the handle) against the board.
export class KnifeBlade {
  readonly probes:THREE.Vector3[];
  readonly steel:THREE.Vector3[];
  readonly restingPitch:number;
  private hull:number[]=[];
  constructor(model:THREE.Group) {
    model.updateMatrixWorld(true);
    const slices=new Map<number,THREE.Vector3>();
    const points=new Map<string,THREE.Vector3>();
    const steel:THREE.Vector3[]=[],handle:THREE.Vector3[]=[];
    model.traverse(mesh=>{
      if(!(mesh instanceof THREE.Mesh)) return;
      const attr=mesh.geometry.getAttribute('position');
      for(let i=0;i<attr.count;i++) {
        const p=new THREE.Vector3().fromBufferAttribute(attr,i).applyMatrix4(mesh.matrixWorld);
        const key=[p.x,p.y,p.z].join(',');
        if(!points.has(key)) {
          points.set(key,p);
          (mesh.name==='steel'?steel:handle).push(p);
        }
        if(mesh.name!=='steel') continue;
        const edge=slices.get(p.z);
        if(!edge || p.y<edge.y || (p.y===edge.y && Math.abs(p.x)<Math.abs(edge.x))) slices.set(p.z,p);
      }
    });
    const edge=[...slices.values()].sort((a,b)=>a.z-b.z);
    if(edge.length<2) throw new Error('The kitchen knife has no cutting edge');
    const first=edge[0],last=edge[edge.length-1];
    const length=last.z-first.z;
    const centerZ=first.z+.57*length;
    const low=Math.min(...edge.map(p=>p.y));
    model.position.set(0,-low,-centerZ);
    this.steel=steel.map(p=>new THREE.Vector3(p.x,p.y-low,p.z-centerZ));
    for(const p of points.values()) this.hull.push(p.x,p.y-low,p.z-centerZ);
    // When laid on its side the steel and the thicker grip both meet the wood.
    // Their support heights change monotonically relative to each other in this range.
    const lowest=(points:THREE.Vector3[],pitch:number)=>{
      const c=Math.cos(pitch),s=Math.sin(pitch);
      let result=Infinity;
      for(const p of points) result=Math.min(result,c*p.x-s*p.z);
      return result;
    };
    let lo=-.24,hi=0;
    for(let i=0;i<14;i++) {
      const pitch=(lo+hi)/2;
      if(lowest(steel,pitch)>lowest(handle,pitch)) hi=pitch; else lo=pitch;
    }
    this.restingPitch=(lo+hi)/2;
    // Sample by distance: a long straight bevel may have no mesh vertex near the cursor.
    const sample=(z:number)=>{
      const i=edge.findIndex(p=>p.z>=z);
      const b=i<0?last:edge[i],a=i>0?edge[i-1]:b;
      const t=b.z>a.z?(z-a.z)/(b.z-a.z):0;
      return new THREE.Vector3(a.x+t*(b.x-a.x),a.y+t*(b.y-a.y)-low,z-centerZ);
    };
    const pointsOnEdge=Array.from({length:13},(_,i)=>sample(first.z+length*i/12));
    this.probes=[sample(centerZ),...pointsOnEdge.sort((a,b)=>Math.abs(a.z)-Math.abs(b.z))];
  }

  support(pitch:number,roll:number):number {
    const a=Math.cos(pitch)*Math.sin(roll),b=Math.cos(pitch)*Math.cos(roll),c=-Math.sin(pitch);
    let lowest=Infinity;
    for(let i=0;i<this.hull.length;i+=3) lowest=Math.min(lowest,this.hull[i]*a+this.hull[i+1]*b+this.hull[i+2]*c);
    return -lowest;
  }
}
