// Closed convex cells retain their original faces and all later knife faces.
// Board coordinates are in the XY plane. The finite blade sweep cuts through Z.
import { ShapeUtils, Vector2 } from 'three';

export type V = [number, number, number];
export type P = [number, number];
export interface Face { vertices: V[]; color: string; hidden?: boolean }
export type Cell = Face[];
export interface Piece {
  cells: Cell[]; fruitId: string; flesh: string; rinsed: boolean;
  fraction: number; cuts: number; x: number; y: number; originZ?: number;
}
export interface CutBoard { pieces: Piece[]; revision: number }
const EPS = 1e-7;
const sub = (a: V,b: V): V => [a[0]-b[0],a[1]-b[1],a[2]-b[2]];
const dot = (a: V,b: V) => a[0]*b[0]+a[1]*b[1]+a[2]*b[2];
export const cross = (a: V,b: V): V => [a[1]*b[2]-a[2]*b[1],a[2]*b[0]-a[0]*b[2],a[0]*b[1]-a[1]*b[0]];
const turn = (a: P,b: P,c: P) => (b[0]-a[0])*(c[1]-a[1])-(b[1]-a[1])*(c[0]-a[0]);
const near = (a: P,b: P) => Math.hypot(a[0]-b[0],a[1]-b[1]) < EPS;
const allVertices = (cells: Cell[]) => cells.flatMap(cell=>cell.flatMap(face=>face.vertices));

export function volume(cells: Cell[]): number {
  let sum = 0;
  for (const cell of cells) {
    for (const {vertices:v} of cell) {
      for (let i=1;i+1<v.length;i++) sum += dot(v[0],cross(v[i],v[i+1]))/6;
    }
  }
  return Math.abs(sum);
}

const portionCache = new WeakMap<Cell[],number>();
export function portionAmount(piece: Piece): number {
  const stored = portionCache.get(piece.cells);
  if (stored !== undefined) return stored;
  // The same volume unit is used for every fruit on the board. One 2×2×2 solid is one unit.
  const amount = volume(piece.cells) / 8;
  portionCache.set(piece.cells, amount);
  return amount;
}

export function orientedCell(quads: V[][], color: string): Cell {
  const points = quads.flat();
  const center: V = [0,0,0];
  for (const p of points) for(let i=0;i<3;i++) center[i]+=p[i]/points.length;
  return quads.map(v => {
    const normal = cross(sub(v[1],v[0]),sub(v[2],v[0]));
    return {vertices:dot(normal,sub(v[0],center))<0 ? [...v].reverse() : v,color};
  });
}

// Keep the positive half of a cell and seal its newly exposed face.
function clip(cell: Cell, a: P, b: P, flesh: string, hidden: boolean): Cell | null {
  const dist = ([x,y]:V) => turn(a,b,[x,y]);
  let positive=false, negative=false;
  for (const face of cell) for(const p of face.vertices) {
    const d=dist(p); if(d>EPS) positive=true; if(d < -EPS) negative=true;
  }
  if(!positive) return null;
  if(!negative) return hidden ? cell : cell.map(f=>f.vertices.every(p=>Math.abs(dist(p))<=EPS) ? {...f,color:flesh,hidden} : f);
  const result: Cell=[], cap: V[]=[];
  const remember=(p:V) => {
    if(!cap.some(q=>Math.hypot(...sub(q,p))<EPS)) cap.push(p);
  };
  for(const face of cell) {
    const v=face.vertices, out:V[]=[];
    for(let i=0;i<v.length;i++) {
      const p=v[i], q=v[(i+1)%v.length], dp=dist(p), dq=dist(q);
      if(dp>=-EPS) { out.push(p); if(Math.abs(dp)<=EPS) remember(p); }
      if((dp>EPS && dq < -EPS)||(dp < -EPS && dq>EPS)) {
        const k=dp/(dp-dq);
        const hit:V=[p[0]+k*(q[0]-p[0]),p[1]+k*(q[1]-p[1]),p[2]+k*(q[2]-p[2])];
        out.push(hit); remember(hit);
      }
    }
    if(out.length>=3) result.push({...face,vertices:out});
  }
  if(cap.length>=3) {
    const dx=b[0]-a[0],dy=b[1]-a[1], len=Math.hypot(dx,dy);
    const u=(p:V)=>(p[0]*dx+p[1]*dy)/len;
    const cu=cap.reduce((s,p)=>s+u(p),0)/cap.length, cz=cap.reduce((s,p)=>s+p[2],0)/cap.length;
    // (edge direction × depth) is the outward normal of the retained half.
    cap.sort((p,q)=>Math.atan2(p[2]-cz,u(p)-cu)-Math.atan2(q[2]-cz,u(q)-cu));
    result.push({vertices:cap,color:flesh,hidden});
  }
  return result;
}

function hull(points:P[]):P[] {
  const sorted=points.sort((a,b)=>a[0]-b[0]||a[1]-b[1]).filter((p,i,a)=>!i||!near(p,a[i-1]));
  const chain=(seq:P[])=>{
    const out:P[]=[];
    for(const p of seq) {
      while(out.length>=2 && turn(out[out.length-2],out[out.length-1],p)<=EPS) out.pop();
      out.push(p);
    }
    return out.slice(0,-1);
  };
  return [...chain(sorted),...chain(sorted.reverse())];
}

function crossing(a:P,b:P,c:P,d:P):number|null {
  const den=(b[0]-a[0])*(d[1]-c[1])-(b[1]-a[1])*(d[0]-c[0]);
  if(Math.abs(den)<EPS) return null;
  const u=turn(a,b,c)/-den, t=turn(c,d,a)/den;
  return u>=-EPS && u<=1+EPS && t>=-EPS && t<=1+EPS ? Math.max(0,Math.min(1,t)) : null;
}

export function simplifyStroke(input:P[], tolerance=.009):P[] {
  if(input.length<3) return input;
  const a=input[0], b=input[input.length-1], dx=b[0]-a[0],dy=b[1]-a[1];
  let max=tolerance, index=0;
  for(let i=1;i<input.length-1;i++) {
    const p=input[i], k=Math.max(0,Math.min(1,((p[0]-a[0])*dx+(p[1]-a[1])*dy)/(dx*dx+dy*dy||1)));
    const d=Math.hypot(p[0]-a[0]-k*dx,p[1]-a[1]-k*dy);
    if(d>max) { max=d;index=i; }
  }
  if(!index) return [a,b];
  return [...simplifyStroke(input.slice(0,index+1),tolerance).slice(0,-1),...simplifyStroke(input.slice(index),tolerance)];
}

// Intersect the actual pointer path with the projected solid. Both entry and exit
// must exist. A short swipe that stops inside never becomes an infinite cut.
export function slicePiece(piece:Piece, worldPath:P[]):Piece[] | null {
  if(worldPath.length<2) return null;
  const path=worldPath.map(([x,y]):P=>[x-piece.x,y-piece.y]);
  const boundary=hull(allVertices(piece.cells).map(([x,y]):P=>[x,y]));
  const hits:Array<{p:P; edge:number; at:number}>=[];
  for(let i=0;i<path.length-1;i++) for(let j=0;j<boundary.length;j++) {
    const t=crossing(path[i],path[i+1],boundary[j],boundary[(j+1)%boundary.length]);
    if(t===null) continue;
    const at=i+t;
    if(!hits.some(h=>Math.abs(h.at-at)<EPS)) {
      hits.push({at,edge:j,p:[path[i][0]+t*(path[i+1][0]-path[i][0]),path[i][1]+t*(path[i+1][1]-path[i][1])]});
    }
  }
  hits.sort((a,b)=>a.at-b.at);
  if(!hits.length && path.length>=4 && Math.hypot(path[0][0]-path[path.length-1][0],path[0][1]-path[path.length-1][1])<.024) {
    const loop=path.slice(0,-1);
    if(!loop.every(p=>boundary.every((a,i)=>turn(a,boundary[(i+1)%boundary.length],p)>EPS))) return null;
    const blade=[...loop,loop[0]];
    for(let i=0;i<loop.length;i++) for(let j=i+2;j<loop.length;j++) {
      if(i===0 && j===loop.length-1) continue;
      if(crossing(blade[i],blade[i+1],blade[j],blade[j+1])!==null) return null;
    }
    return cutResult(piece,[regionCells(piece,loop,[],blade),regionCells(piece,boundary,[loop],blade)]);
  }
  if(hits.length>2) {
    // Re-entry into a fruit is another physical passage. Process each fully traversed
    // interval in the original coordinate frame before separating any pieces on screen.
    let chunks=[piece];
    for(let i=0;i+1<hits.length;i++) {
      const first=hits[i],last=hits[i+1];
      const middle=(first.at+last.at)/2, k=Math.floor(middle), t=middle-k;
      const mid:P=[path[k][0]+t*(path[k+1][0]-path[k][0]),path[k][1]+t*(path[k+1][1]-path[k][1])];
      if(!boundary.every((a,j)=>turn(a,boundary[(j+1)%boundary.length],mid)>=-EPS)) continue;
      const stroke=[first.p,...path.filter((_,j)=>j>first.at+EPS && j<last.at-EPS),last.p];
      const world=stroke.map(([x,y]):P=>[x+piece.x,y+piece.y]);
      chunks=chunks.flatMap(c=>slicePiece(c,world)??[c]);
    }
    return chunks.length>1?chunks:null;
  }
  if(hits.length!==2) return null;
  const [start,end]=hits;
  const cut=simplifyStroke([start.p,...path.filter((_,i)=>i>start.at+EPS && i<end.at-EPS),end.p],.002);
  if(cut.length<2 || near(cut[0],cut[cut.length-1])) return null;
  for(let i=0;i<cut.length-1;i++) for(let j=i+2;j<cut.length-1;j++) {
    if(crossing(cut[i],cut[i+1],cut[j],cut[j+1])!==null) return null;
  }
  let sides: Cell[][];
  if(cut.length===2) {
    sides=[[cut[0],cut[1]],[cut[1],cut[0]]].map(([a,b])=>piece.cells.flatMap(c=>{const v=clip(c,a,b,piece.flesh,false);return v?[v]:[];}));
  } else {
    const arc=(from:number,to:number):P[]=>{
      const out:P[]=[];
      for(let i=from;i!==to;i=(i+1)%boundary.length) out.push(boundary[(i+1)%boundary.length]);
      return out;
    };
    // If the knife enters and exits through the same rim, one side contains the entire rim.
    let back=arc(end.edge,start.edge), front=arc(start.edge,end.edge);
    if(start.edge===end.edge) {
      const full=[...boundary.slice(start.edge+1),...boundary.slice(0,start.edge+1)];
      const a=boundary[start.edge],b=boundary[(start.edge+1)%boundary.length];
      if ((end.p[0]-start.p[0])*(b[0]-a[0])+(end.p[1]-start.p[1])*(b[1]-a[1])>0) back=full;
      else front=full;
    }
    const regions=[[...cut,...back],[...[...cut].reverse(),...front]];
    sides=regions.map(region=>regionCells(piece,region,[],cut));
  }
  return cutResult(piece,sides);
}

function regionCells(piece:Piece,region:P[],holes:P[][],cut:P[]):Cell[] {
  const clean=(ring:P[])=>ring.filter((p,i)=>!near(p,ring[(i+ring.length-1)%ring.length]));
  const outer=clean(region), inner=holes.map(clean);
  const vec=(ring:P[])=>ring.map(p=>new Vector2(...p));
  const triangles=ShapeUtils.triangulateShape(vec(outer),inner.map(vec));
  const vertices=[...outer,...inner.flat()], output:Cell[]=[];
  for(const indices of triangles) {
    const tri=indices.map(i=>vertices[i]);
    if(turn(tri[0],tri[1],tri[2])<0) tri.reverse();
    let cells=piece.cells;
    for(let i=0;i<3;i++) {
      const a=tri[i],b=tri[(i+1)%3];
      const onBlade=cut.some((p,j)=>j>0 && ((near(p,a)&&near(cut[j-1],b))||(near(p,b)&&near(cut[j-1],a))));
      cells=cells.flatMap(c=>{const v=clip(c,a,b,piece.flesh,!onBlade);return v?[v]:[];});
    }
    output.push(...cells);
  }
  return output;
}

// A cut through both arms of a U-shaped piece releases two separate tips.
// Keep cells together only when the resulting solids still touch.
function connectedSolids(cells: Cell[]): Cell[][] {
  const records = cells.map((cell, id) => {
    const vertices = [...new Set(cell.flatMap(face => face.vertices))];
    const lo: V = [Infinity, Infinity, Infinity], hi: V = [-Infinity, -Infinity, -Infinity];
    for (const v of vertices) for (let k = 0; k < 3; k++) {
      lo[k] = Math.min(lo[k], v[k]);
      hi[k] = Math.max(hi[k], v[k]);
    }
    const normals: V[] = [], edges: V[] = [];
    function direction(d: V, list: V[]): void {
      const length = Math.hypot(...d);
      if (length < EPS) return;
      const unit: V = [d[0] / length, d[1] / length, d[2] / length];
      if (list.every(old => Math.abs(dot(old, unit)) < 1 - EPS)) list.push(unit);
    }
    for (const face of cell) {
      const v = face.vertices;
      for (let k = 0; k < v.length; k++) {
        const a = sub(v[(k+1) % v.length], v[k]);
        direction(a, edges);
        direction(cross(a, sub(v[(k+2) % v.length], v[k])), normals);
      }
    }
    return { cell, id, vertices, lo, hi, edges, normals };
  }).sort((a,b) => a.lo[0] - b.lo[0]);
  const parent = cells.map((_, i) => i);
  function root(i: number): number {
    while (parent[i] !== i) { parent[i] = parent[parent[i]]; i = parent[i]; }
    return i;
  }
  const margin = .00001;
  for (let i = 0; i < records.length; i++) {
    const a = records[i];
    for (let j = i+1; j < records.length; j++) {
      const b = records[j];
      if (b.lo[0] > a.hi[0] + margin) break;
      if (root(a.id) === root(b.id) || [1,2].some(k => b.lo[k] > a.hi[k]+margin || a.lo[k] > b.hi[k]+margin)) continue;
      const separated = (axis: V) => {
        const length = Math.hypot(...axis);
        if (length < EPS) return false;
        let amin = Infinity, amax = -Infinity, bmin = Infinity, bmax = -Infinity;
        for (const v of a.vertices) { const n = dot(v, axis); amin = Math.min(amin,n); amax = Math.max(amax,n); }
        for (const v of b.vertices) { const n = dot(v, axis); bmin = Math.min(bmin,n); bmax = Math.max(bmax,n); }
        return bmin > amax + margin*length || amin > bmax + margin*length;
      };
      if (a.normals.some(separated) || b.normals.some(separated)) continue;
      if (a.edges.some(e => b.edges.some(f => separated(cross(e,f))))) continue;
      parent[root(b.id)] = root(a.id);
    }
  }
  const groups = new Map<number, Cell[]>();
  for (const record of records) {
    const key = root(record.id);
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key)!.push(record.cell);
  }
  return [...groups.values()];
}

function cutResult(piece:Piece,sides:Cell[][]):Piece[]|null {
  const masses=sides.map(volume), total=volume(piece.cells);
  if(Math.min(...masses)<EPS || Math.abs(masses[0]+masses[1]-total)>total*.0001) return null;
  return sides.flatMap(connectedSolids).map(cells => centerPiece({
    ...piece, cells, cuts: piece.cuts+1, fraction: piece.fraction * volume(cells) / total,
  }));
}

export function centerPiece(piece:Piece):Piece {
  const vertices=allVertices(piece.cells);
  const lo:V=[Infinity,Infinity,Infinity],hi:V=[-Infinity,-Infinity,-Infinity];
  for(const p of vertices) for(let i=0;i<3;i++){lo[i]=Math.min(lo[i],p[i]);hi[i]=Math.max(hi[i],p[i]);}
  const center:V=[(lo[0]+hi[0])/2,(lo[1]+hi[1])/2,(lo[2]+hi[2])/2];
  return {...piece,x:piece.x+center[0],y:piece.y+center[1],
    ...(piece.originZ === undefined ? {} : {originZ:piece.originZ+center[2]}),cells:mapVertices(piece.cells,p=>sub(p,center))};
}

export function mapVertices(cells:Cell[],fn:(p:V)=>V):Cell[] {
  return cells.map(c=>c.map(f=>({...f,vertices:f.vertices.map(fn)})));
}

export function turnPiece(piece:Piece,axis:V,angle:number):Piece {
  const length=Math.hypot(...axis);
  if(!length) return piece;
  const n:V=[axis[0]/length,axis[1]/length,axis[2]/length], c=Math.cos(angle),s=Math.sin(angle);
  const cells=mapVertices(piece.cells,p=>{
    const tangent=cross(n,p), projection=dot(n,p)*(1-c);
    return [p[0]*c+tangent[0]*s+n[0]*projection,p[1]*c+tangent[1]*s+n[1]*projection,p[2]*c+tangent[2]*s+n[2]*projection];
  });
  return {...piece,cells};
}
