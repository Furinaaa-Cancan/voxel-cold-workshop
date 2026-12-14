import * as THREE from 'three';
import { loadNormalizedFruitModel } from '../catalog/atlas.js';
import { centerPiece, cross, orientedCell, turnPiece, type Cell, type Piece, type V } from '../game/fruitCuts.ts';
import type { FruitEntry } from '../types.js';

// All 456 atlas models store the six quads of each original fruit voxel together.
export async function fruitForBoard(fruit:FruitEntry,rinsed:boolean):Promise<Piece> {
  const root=await loadNormalizedFruitModel(fruit.id);
  if(!root) throw new Error('Fruit model unavailable');
  root.updateMatrixWorld(true);
  const cells:Cell[]=[];
  root.traverse(obj=>{
    if(!(obj instanceof THREE.Mesh)) return;
    const attr=obj.geometry.getAttribute('position');
    if(!attr || attr.count%24!==0) throw new Error('Unsupported fruit mesh');
    const mat=Array.isArray(obj.material)?obj.material[0]:obj.material;
    const color=mat instanceof THREE.MeshStandardMaterial && mat.color ? '#'+mat.color.getHexString() : fruit.skin[0];
    for(let i=0;i<attr.count;i+=24) {
      const quads:V[][]=[];
      for(let j=0;j<6;j++) {
        const points:V[]=[];
        for(let k=0;k<4;k++) {
          const v=new THREE.Vector3().fromBufferAttribute(attr,i+j*4+k).applyMatrix4(obj.matrixWorld);
          points.push([v.x*2.55,v.y*2.55,v.z*2.55]);
        }
        quads.push(points);
      }
      cells.push(orientedCell(quads,color));
    }
  });
  if(!cells.length) throw new Error('Empty fruit mesh');
  const piece=centerPiece({fruitId:fruit.id,flesh:fruit.flesh[0]??'#eeba82',fleshPalette:fruit.flesh,rinsed,cells,fraction:1,cuts:0,x:0,y:0});
  piece.x=piece.y=0;
  return turnPiece(turnPiece(piece,[0,1,0],.43),[1,0,0],.18);
}

export function cutMesh(piece:Piece):THREE.Mesh {
  const pos:number[]=[], colors:number[]=[], normals:number[]=[];
  const palette=new Map<string,THREE.Color>();
  for(const cell of piece.cells) for(const face of cell) {
    const v=face.vertices;
    const a=v[0],b=v[1],d=v[3];
    const du:V=[b[0]-a[0],b[1]-a[1],b[2]-a[2]],dv:V=[d[0]-a[0],d[1]-a[1],d[2]-a[2]];
    const n=cross(du,dv),length=Math.hypot(...n);
    if(length<1e-10) continue;
    const emit=(quad:V[],tint:string)=>{
      let c=palette.get(tint);
      if(!c) {c=new THREE.Color(tint);palette.set(tint,c);}
      for(const i of [0,1,2,0,2,3]) {
        pos.push(...quad[i]);normals.push(n[0]/length,n[1]/length,n[2]/length);colors.push(c.r,c.g,c.b);
      }
    };
    if(!face.texels) {emit(v,face.color);continue;}
    const point=(x:number,y:number):V=>[a[0]+du[0]*x+dv[0]*y,a[1]+du[1]*x+dv[1]*y,a[2]+du[2]*x+dv[2]*y];
    for(let row=0;row<3;row++) for(let col=0;col<3;col++) {
      emit([point(col/3,row/3),point((col+1)/3,row/3),point((col+1)/3,(row+1)/3),point(col/3,(row+1)/3)],face.texels[row*3+col]);
    }
  }
  const g=new THREE.BufferGeometry();
  g.setAttribute('position',new THREE.Float32BufferAttribute(pos,3));
  g.setAttribute('color',new THREE.Float32BufferAttribute(colors,3));
  g.setAttribute('normal',new THREE.Float32BufferAttribute(normals,3));
  // Quads already have independent face normals. Reuse the standard voxel
  // material program instead of compiling a derivative-based one on first cut.
  const mesh=new THREE.Mesh(g,new THREE.MeshStandardMaterial({vertexColors:true,roughness:.78}));
  mesh.userData.cutDisposables=true;
  return mesh;
}

export function releaseCuts(obj:THREE.Object3D):void {
  obj.traverse(child=>{
    if(child instanceof THREE.Mesh && child.userData.cutDisposables) {
      child.geometry.dispose();
      for(const m of Array.isArray(child.material)?child.material:[child.material]) m.dispose();
    }
  });
}

export function displayPlate(pieces:Piece[]):THREE.Group {
  const group=new THREE.Group();
  for(const p of pieces) {
    const m=cutMesh(p);
    m.position.set(p.x,p.y,0);
    group.add(m);
  }
  const box=new THREE.Box3().setFromObject(group);
  const size=box.getSize(new THREE.Vector3()),center=box.getCenter(new THREE.Vector3());
  const scale=Math.min(.17,.43/Math.max(size.x,size.y,size.z,.01));
  for(const m of group.children) {
    m.position.set((m.position.x-center.x)*scale,(m.position.y-center.y)*scale,-center.z*scale);
    m.scale.setScalar(scale);
  }
  group.rotation.x=-Math.PI/2;
  group.position.y=.06+size.z*scale/2;
  return group;
}
