import { centerPiece, mapVertices, slicePiece, type P, type Piece } from './fruitCuts.ts';

export interface BladeEdge { a:P; b:P; height:number; slope?:number; bladeDepth?:number }

/** Shear into the blade's plane, then restore both closed cut solids to board coordinates. */
export function sliceAtIncline(piece:Piece, path:[P,P], slope:number):Piece[]|null {
  if (Math.abs(slope)<1e-5) return slicePiece(piece,path);
  const dx=path[1][0]-path[0][0], dy=path[1][1]-path[0][1], len=Math.hypot(dx,dy);
  const sx=-dy/len*slope, sy=dx/len*slope;
  let bottom=Infinity;
  if (piece.originZ===undefined) for (const c of piece.cells) for (const f of c) for (const v of f.vertices) bottom=Math.min(bottom,v[2]);
  const z=piece.originZ ?? -bottom;
  const flat={...piece,originZ:z,x:piece.x-sx*z,y:piece.y-sy*z,
    cells:mapVertices(piece.cells,([x,y,h])=>[x-sx*h,y-sy*h,h])};
  return slicePiece(flat,path)?.map(p=>centerPiece({...p,x:p.x+sx*p.originZ!,y:p.y+sy*p.originZ!,
    cells:mapVertices(p.cells,([x,y,h])=>[x+sx*h,y+sy*h,h])})) ?? null;
}

const boundsCache=new WeakMap<Piece['cells'],[number,number]>();
function zBounds(piece:Piece):[number,number] {
  const saved=boundsCache.get(piece.cells);
  if(saved) return saved;
  let low=Infinity,high=-Infinity;
  for(const cell of piece.cells) for(const face of cell) for(const v of face.vertices) {
    low=Math.min(v[2],low);high=Math.max(v[2],high);
  }
  const bounds:[number,number]=[low,high];boundsCache.set(piece.cells,bounds);return bounds;
}

// Lowest point where the actual inclined blade plane crosses material.
// A corner can come free above the wood while a deeper bridge must stay intact.
function sectionCleared(piece:Piece,a:P,nx:number,ny:number,slope:number,height:number,reach:number):boolean {
  const [lo,hi]=zBounds(piece), z=piece.originZ??-lo;
  if(height>hi+z || reach<lo+z) return false;
  if(height<=lo+z+.001 && reach>=hi+z-.001) return true;
  const offset=nx*(piece.x-a[0])+ny*(piece.y-a[1])-slope*z;
  let intersects=false;
  for(const c of piece.cells) for(const f of c) {
    const vertices=f.vertices;
    let u=vertices[vertices.length-1];
    let du=nx*u[0]+ny*u[1]-slope*u[2]+offset;
    for(const v of vertices) {
      const dv=nx*v[0]+ny*v[1]-slope*v[2]+offset;
      if(Math.abs(dv)<1e-7 || du*dv<0) {
        intersects=true;
        const where=Math.abs(dv)<1e-7?v[2]:u[2]+(v[2]-u[2])*du/(du-dv);
        if(where+z<height-.001 || where+z>reach+.001) return false;
      }
      u=v;du=dv;
    }
  }
  return intersects;
}

export class KnifeContact {
  private span: [P,P] | null = null;
  private height=Infinity;
  private slope=0;
  private reach=0;
  private finished = new Set<Piece>();

  advance(pieces:Piece[], input:BladeEdge, plated:ReadonlySet<Piece>, posed:(p:Piece)=>Piece=p=>p):Piece[]|null {
    const dx=input.b[0]-input.a[0],dy=input.b[1]-input.a[1], length=Math.hypot(dx,dy);
    if(length<1e-6) return null;
    const slope=input.slope??0, nx=-dy/length,ny=dx/length;
    // Express the edge on its plane's intersection with the wood.
    const down=(p:P):P=>[p[0]-nx*slope*input.height,p[1]-ny*slope*input.height];
    const edge={a:down(input.a),b:down(input.b)};
    const project=(p:P)=>((p[0]-edge.a[0])*dx+(p[1]-edge.a[1])*dy)/length;
    const top=input.height+(input.bladeDepth??.76);
    const continuous=this.span && Math.abs(slope-this.slope)<.1 &&
      this.span.every(p=>Math.abs((p[0]-edge.a[0])*nx+(p[1]-edge.a[1])*ny)<.12) &&
      Math.min(...this.span.map(project))<=length+.002 && Math.max(...this.span.map(project))>=-.002;
    this.reach=continuous?Math.max(this.reach,top):top;
    if(Math.abs(input.height-this.height)>.002 || Math.abs(slope-this.slope)>.002) this.span=null;
    this.height=input.height;this.slope=slope;
    const samePlane=(p:P)=>Math.abs((p[0]-edge.a[0])*dy-(p[1]-edge.a[1])*dx)/length<.002;
    let from=0,to=length;
    if(this.span && this.span.every(samePlane)) {
      const old=this.span.map(project);
      if(Math.max(...old)>=-.001 && Math.min(...old)<=length+.001) {
        from=Math.min(from,...old);to=Math.max(to,...old);
      }
    }
    const at=(s:number):P=>[edge.a[0]+dx*s/length,edge.a[1]+dy*s/length];
    this.span=[at(from),at(to)];
    const path=this.span;
    let changed=false;
    const next=pieces.flatMap(piece=>{
      if(this.finished.has(piece) || plated.has(piece)) return [piece];
      const solid=posed(piece);
      if(!sectionCleared(solid,path[0],nx,ny,slope,input.height,this.reach)) return [piece];
      const cut=sliceAtIncline(solid,path,slope);
      if(!cut) return [piece];
      changed=true;
      for(const part of cut) this.finished.add(part);
      return cut;
    });
    return changed?next:null;
  }
}
