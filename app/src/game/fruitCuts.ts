export type V = [number, number, number];
export type P = [number, number];
export interface Face { vertices: V[]; color: string; texels?: string[] }
export type Cell = Face[];
export interface Piece {
  cells: Cell[]; fruitId: string; flesh: string; fleshPalette?: string[]; rinsed: boolean;
  fraction: number; cuts: number; x: number; y: number; originZ?: number;
}
export interface CutBoard { pieces: Piece[]; revision: number }
const sub = (a: V,b: V): V => [a[0]-b[0],a[1]-b[1],a[2]-b[2]];
const dot = (a: V,b: V) => a[0]*b[0]+a[1]*b[1]+a[2]*b[2];
export const cross = (a: V,b: V): V => [a[1]*b[2]-a[2]*b[1],a[2]*b[0]-a[0]*b[2],a[0]*b[1]-a[1]*b[0]];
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

function unit(v:V):V {
  const length=Math.hypot(...v);
  return [v[0]/length,v[1]/length,v[2]/length];
}

interface SkinVoxel { low:V; high:V; color:string }

function skinAt(voxels:SkinVoxel[],sample:V):string {
  let nearest=Infinity, color=voxels[0].color;
  for(const voxel of voxels) {
    let distance=0;
    for(let k=0;k<3;k++) {
      const gap=Math.max(0,voxel.low[k]-sample[k],sample[k]-voxel.high[k]);
      distance+=gap*gap;
    }
    if(distance<nearest) {nearest=distance;color=voxel.color;}
  }
  return color;
}

// A fine die is one unit of the original fruit. Only pieces with two or more
// units can be divided, so repeated presses cannot produce crumbs.
const FINE_FRACTION=1/27;
export function canDice(piece:Piece):boolean {
  return piece.cells.length>0 && (piece.cuts===0 || piece.fraction+1e-8>=2*FINE_FRACTION);
}

interface DiceBox { low:V; high:V; shift:V; share:number }

function divide(box:DiceBox,impact:V,refining:boolean,axes:V[]):DiceBox[] {
  const span=box.high.map((x,k)=>x-box.low[k]);
  let axis=0;
  for(let k=1;k<3;k++) if(span[k]>span[axis]+1e-6) axis=k;
  if(refining) {
    // On a cube, open the seam across the board instead of stacking two halves.
    const longest=span[axis];
    for(let k=0;k<3;k++) {
      if(span[k]>=longest*.98 && Math.abs(axes[k][2])+1e-5<Math.abs(axes[axis][2])) axis=k;
    }
  }
  const nearLow=impact[axis]<(box.low[axis]+box.high[axis])/2;
  const t=refining?.5:(nearLow?1/3:2/3);
  const seam=box.low[axis]+span[axis]*t;
  return [0,1].map(i=>{
    const low:V=[...box.low],high:V=[...box.high],shift:V=[...box.shift];
    if(i===0) high[axis]=seam; else low[axis]=seam;
    // Open a hairline between colliders without shifting the centre of mass.
    shift[axis]+=.019*(i===0?t-1:t);
    return {low,high,shift,share:box.share*(i===0?t:1-t)};
  });
}

function faceTint(face:Face,point:V):string {
  if(!face.texels) return face.color;
  const [origin,b,,d]=face.vertices;
  const at=sub(point,origin),u=sub(b,origin),v=sub(d,origin);
  const pixel=(axis:V)=>Math.max(0,Math.min(2,Math.floor(3*dot(at,axis)/dot(axis,axis))));
  return face.texels[pixel(u)+3*pixel(v)];
}

export function diceFruit(piece:Piece,strike?:P):Piece[] {
  if(!canDice(piece)) return [];
  const refining=piece.cuts>0;
  let largest=0,core=piece.cells[0],mass=0;
  for(const cell of piece.cells) {
    const amount=volume([cell]);
    mass+=amount;
    if(amount>largest) {largest=amount;core=cell;}
  }
  if(mass<=0) return [];
  const [a,b,,d]=core[0].vertices;
  const u=unit(sub(b,a)),v=unit(sub(d,a));
  const axes=[u,v,unit(cross(u,v))];
  const world=(local:number[]):V=>[0,1,2].map(k=>
    local[0]*axes[0][k]+local[1]*axes[1][k]+local[2]*axes[2][k]) as V;
  const low:V=[Infinity,Infinity,Infinity],high:V=[-Infinity,-Infinity,-Infinity];
  let bottom=Infinity;
  const skin=piece.cells.map(cell=>{
    const lo:V=[Infinity,Infinity,Infinity],hi:V=[-Infinity,-Infinity,-Infinity];
    for(const face of cell) for(const point of face.vertices) {
      bottom=Math.min(bottom,point[2]);
      for(let k=0;k<3;k++) {
        const x=dot(point,axes[k]);
        lo[k]=Math.min(lo[k],x);hi[k]=Math.max(hi[k],x);
      }
    }
    for(let k=0;k<3;k++) {low[k]=Math.min(low[k],lo[k]);high[k]=Math.max(high[k],hi[k]);}
    return {low:lo,high:hi,color:cell[0].color};
  });

  const span=high.map((x,k)=>x-low[k]);
  const parent=refining && piece.cells.length===1?core:undefined;
  // Start a whole fruit from a compact block of its actual volume and approximate
  // proportions. A second chop uses the existing chunk's exact posed dimensions.
  let size=span;
  if(!parent) {
    const counts=[1,1,1];
    for(let pass=0;pass<3;pass++) {
      let axis=0;
      for(let k=1;k<3;k++) if(span[k]/counts[k]>span[axis]/counts[axis]+1e-6) axis=k;
      counts[axis]*=2;
    }
    size=counts.map(n=>n*Math.cbrt(mass/8));
  }
  const center=world(low.map((x,k)=>(x+high[k])/2));
  const dx=strike?strike[0]-piece.x-center[0]:0, dy=strike?strike[1]-piece.y-center[1]:0;
  const impact=axes.map(axis=>axis[0]*dx+axis[1]*dy) as V;
  const block:DiceBox={low:size.map(x=>-x/2) as V,high:size.map(x=>x/2) as V,shift:[0,0,0],share:1};
  let boxes=[block];
  // Three 2:1 divisions produce 8-, 4-, 2- and 1-unit chunks in one chop.
  // Each subsequent chop halves only the selected chunk along its longest edge.
  for(let pass=0;pass<(refining?1:3);pass++) boxes=boxes.flatMap(box=>divide(box,impact,refining,axes));
  const originZ=(piece.originZ??-bottom)+center[2];
  const palette=piece.fleshPalette?.length?piece.fleshPalette:[piece.flesh];
  const parts:(Piece & {originZ:number})[]=[];
  let lift=0;
  for(const box of boxes) {
    const extent=box.high.map((x,k)=>x-box.low[k]);
    const mid=box.low.map((x,k)=>(x+box.high[k])/2);
    const offset=world(mid.map((x,k)=>x+box.shift[k]));
    const depth=axes.reduce((sum,axis,k)=>sum+Math.abs(axis[2])*extent[k]/2,0);
    lift=Math.max(lift,.009-(originZ+offset[2]-depth));
    const faces:Cell=[];
    for(let axis=0;axis<3;axis++) for(const sign of [-1,1]) {
      const h=(axis+1)%3,w=(axis+2)%3;
      const exterior=sign<0?box.low[axis]===block.low[axis]:box.high[axis]===block.high[axis];
      const inherited=exterior && parent?parent.find(face=>{
        const [a,b,c]=face.vertices;
        return sign*dot(unit(cross(sub(b,a),sub(c,a))),axes[axis])>.99;
      }):undefined;
      const local=(x:number,y:number):V=>{
        const p:V=[0,0,0];
        p[axis]=sign*extent[axis]/2;p[h]=sign*x*extent[h];p[w]=y*extent[w];
        return p;
      };
      const vertices=[[-.5,-.5],[.5,-.5],[.5,.5],[-.5,.5]].map(([x,y])=>world(local(x,y)));
      const texels:string[]=[];
      for(let row=0;row<3;row++) for(let col=0;col<3;col++) {
        if(exterior) {
          const onFace=local((col-1)/3,(row-1)/3);
          const sample=onFace.map((x,k)=>low[k]+((mid[k]+x)/size[k]+.5)*span[k]) as V;
          texels.push(inherited?faceTint(inherited,world(sample)):skinAt(skin,sample));
        } else {
          const seed=(parts.length*13+axis*7+sign+row*11+col*19)%17;
          texels.push(seed===1 || seed===6?palette[(row+col)%palette.length]:piece.flesh);
        }
      }
      faces.push({vertices,color:inherited?.color??(exterior?texels[4]:piece.flesh),texels});
    }
    parts.push({...piece,cells:[faces],cuts:piece.cuts+1,fraction:piece.fraction*box.share,
      x:piece.x+center[0]+offset[0],y:piece.y+center[1]+offset[1],originZ:originZ+offset[2]});
  }
  for(const part of parts) part.originZ+=lift;
  return parts;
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
