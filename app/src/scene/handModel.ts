import * as THREE from 'three';

// Millimetres in the local frame of the held prop. Each cross section stores
// the centre, then two half axes (across the fingers and towards the knuckles).
export type Section=[number,number,number,number,number,number,number,number,number];
type Quad=[number,number,number,number];
type PalmRow={back:number[];inside:number[]};
type Offset=[number,number,number];
type GripPose={pinch:Section[];axis:Offset;open:[number,number];arc:Offset};
interface DigitMotion {
  start:number; pinch:number[]; arc:Offset; delay:number;
  root:THREE.Vector3; joint:THREE.Vector3; axis:THREE.Vector3; open:[number,number];
}
// A supported handle can only be pinched at its sides. Once it clears
// the counter, the distal joints can curl underneath it.
export const PINCH=.5;
const smooth=(t:number)=>t<=0?0:t>=1?1:t*t*(3-2*t);
const skin=new THREE.MeshStandardMaterial({
  vertexColors:true,roughness:.88,emissive:'#ffb6a4',emissiveIntensity:.074,
});
const tone=new THREE.Color('#ffdac5'), rose=new THREE.Color('#ee9786');
const nail=new THREE.Color('#ffece3');

// Build a single closed hand. Four adjacent openings on the last row form
// the finger roots. The thumb grows from a face on the palm, so even with
// the fingers extended the web and the knuckles cannot come apart.
export class HandModel {
  private points:number[]=[];
  private colors:number[]=[];
  private faces:Quad[]=[];
  private last?:PalmRow;
  private thumbRoot?:Quad;
  private grips:DigitMotion[]=[];
  private nails:number[]=[];

  private corner(s:Section,u:number,v:number,warmth:number) {
    const index=this.points.length/3;
    this.points.push(s[0]+s[3]*u+s[6]*v,s[1]+s[4]*u+s[7]*v,s[2]+s[5]*u+s[8]*v);
    const c=tone.clone().lerp(rose,warmth);
    this.colors.push(c.r,c.g,c.b);
    return index;
  }

  palm(rows:Section[],thumbAt:number) {
    rows.forEach((s,j)=>{
      const row:PalmRow={back:[],inside:[]};
      // The thumb pad is broad at its root. Divide the distal row evenly
      // so that the clefts end between the fingers, not across the palm.
      const widths=(j===thumbAt || j===thumbAt-1)
        ? [-1,.12,.4,.72,1] : [-1,-.48,.04,.54,1];
      for(const u of widths) {
        const v=1.05-.24*u*u;
        const cleft=j===rows.length-1 && Math.abs(u)<.9;
        row.back.push(this.corner(s,u,v,cleft?.48:j<=1?.23:.05));
        row.inside.push(this.corner(s,u,-v,cleft?.54:j<=1?.25:.15));
      }
      const a=this.last;
      this.last=row;
      const {back:b,inside:p}=row;
      if(!a) {
        for(let i=0;i<4;i++) this.faces.push([p[i],p[i+1],b[i+1],b[i]]);
        return;
      }
      for(let i=0;i<4;i++) {
        this.faces.push([a.back[i],a.back[i+1],b[i+1],b[i]]);
        const inner:Quad=[a.inside[i+1],a.inside[i],p[i],p[i+1]];
        if(j===thumbAt && i===0) this.thumbRoot=inner;
        else this.faces.push(inner);
      }
      this.faces.push([a.inside[0],a.back[0],b[0],p[0]]);
      this.faces.push([a.back[4],a.inside[4],p[4],b[4]]);
    });
    return this;
  }

  finger(i:number,sections:Section[],grip?:GripPose) {
    const {back:b,inside:p}=this.last!;
    const opening:Quad=i===4 ? this.thumbRoot! : [b[i],b[i+1],p[i+1],p[i]];
    let base=opening;
    const start=this.points.length;
    sections.forEach((s,k)=>{
      const blush=k===sections.length-1?.51:k===0?.13:k%2===1?.32:.08;
      const next:Quad=[this.corner(s,-1,1,blush),this.corner(s,1,1,blush),
        this.corner(s,1,-1,blush),this.corner(s,-1,-1,blush)];
      for(let j=0;j<4;j++) this.faces.push([base[j],base[(j+1)%4],next[(j+1)%4],next[j]]);
      base=next;
    });
    this.nails.push(this.faces.length-4);
    this.faces.push(base);
    if(grip) {
      if(grip.pinch.length!==sections.length) throw Error('Inconsistent hand pose sections');
      const pinch:number[]=[];
      for(const s of grip.pinch) for(const [u,v] of [[-1,1],[1,1],[1,-1],[-1,-1]]) {
        for(let k=0;k<3;k++) pinch.push(s[k]+s[k+3]*u+s[k+6]*v);
      }
      const root=new THREE.Vector3();
      for(const j of opening) {
        root.x+=this.points[3*j]*.25;
        root.y+=this.points[3*j+1]*.25;
        root.z+=this.points[3*j+2]*.25;
      }
      const [x,y,z]=grip.pinch[1];
      this.grips.push({start,pinch,root,joint:new THREE.Vector3(x,y,z),
        axis:new THREE.Vector3(...grip.axis).normalize(),open:grip.open,
        arc:grip.arc,delay:[0,.025,.07,.12,.04][i]});
    }
  }

  mesh(name:string,mirror=false,project?:(points:Float32Array)=>void) {
    // One bevel pass on the control cage. Reuse shared edge midpoints and
    // the same weights for position and colour throughout the animation.
    const n=this.points.length/3, faces=this.faces;
    const neighbors=Array.from({length:n},()=>new Set<number>());
    const edges=new Map<number,{a:number;b:number;index:number;adjacent:number[]}>();
    const indices:number[]=[];
    faces.forEach((face,j)=>{
      const mid=face.map((a,i)=>{
        const b=face[(i+1)%4],key=Math.min(a,b)*n+Math.max(a,b);
        let e=edges.get(key);
        if(!e) {
          edges.set(key,e={a,b,index:n+faces.length+edges.size,adjacent:[]});
          neighbors[a].add(b);neighbors[b].add(a);
        }
        e.adjacent.push(n+j);
        return e.index;
      });
      for(let i=0;i<4;i++) {
        const a=face[i],b=mid[i],c=n+j,d=mid[(i+3)%4];
        if(mirror) indices.push(a,d,c,a,c,b);
        else indices.push(a,b,c,a,c,d);
      }
    });
    const length=(n+faces.length+edges.size)*3;
    const relax=(values:Float32Array,target:Float32Array)=>{
      for(let i=0;i<n;i++) {
        const near=neighbors[i],w=.39/near.size;
        for(let k=0;k<3;k++) {
          let v=.61*values[3*i+k];
          for(const j of near) v+=w*values[3*j+k];
          target[3*i+k]=v;
        }
      }
      for(let j=0;j<faces.length;j++) {
        const [a,b,c,d]=faces[j];
        for(let k=0;k<3;k++) target[(n+j)*3+k]=.25*(values[3*a+k]+values[3*b+k]+values[3*c+k]+values[3*d+k]);
      }
      for(const e of edges.values()) {
        const [l,r]=e.adjacent;
        for(let k=0;k<3;k++) target[3*e.index+k]=.32*(values[3*e.a+k]+values[3*e.b+k])+.18*(target[3*l+k]+target[3*r+k]);
      }
    };
    const geo=new THREE.BufferGeometry(),xyz=new Float32Array(length),colors=new Float32Array(length);
    const rest=new Float32Array(this.points),posed=rest.slice();
    relax(new Float32Array(this.colors),colors);
    // The pale nail bed follows the last dorsal face and its free edge.
    // It remains part of the finger when the end joint bends.
    for(const face of this.nails) {
      const [,,a,b]=faces[face];
      const tip=edges.get(Math.min(a,b)*n+Math.max(a,b))!;
      for(const index of [n+face,tip.index]) colors.set([nail.r,nail.g,nail.b],index*3);
    }
    const position=new THREE.Float32BufferAttribute(xyz,3);
    geo.setAttribute('position',position);
    geo.setAttribute('color',new THREE.Float32BufferAttribute(colors,3));
    geo.setIndex(indices);
    const hand=new THREE.Mesh(geo,skin);
    const point=new THREE.Vector3(),baseTurn=new THREE.Quaternion(),bend=new THREE.Quaternion();
    let previous=-1;
    const pose=(closure:number)=>{
      if(Math.abs(closure-previous)<.001) return;
      previous=closure;
      for(const {start,pinch,root,joint,axis,open,arc,delay} of this.grips) {
        const release=1-smooth((closure/PINCH-delay)/(1-delay));
        // Opening is a two-joint rotation about the web and middle joint.
        // Move entire rings together to preserve pad width and bone length.
        if(release>0) {
          baseTurn.setFromAxisAngle(axis,open[0]*release);
          bend.setFromAxisAngle(axis,open[1]*release);
          for(let k=0;k<pinch.length;k+=3) {
            point.set(pinch[k],pinch[k+1],pinch[k+2]);
            if(k>=24 && open[1]) point.addScaledVector(joint,-1).applyQuaternion(bend).addScaledVector(joint,1);
            point.addScaledVector(root,-1).applyQuaternion(baseTurn).addScaledVector(root,1);
            posed[start+k]=point.x;posed[start+k+1]=point.y;posed[start+k+2]=point.z;
          }
          continue;
        }
        // The knuckles lead and the pads follow around the solid.
        const progress=((closure-PINCH)/.46-delay)/(1-delay);
        for(let j=0;j<pinch.length;j+=12) {
          const lever=(j+12)/pinch.length;
          const lag=.09*lever*lever;
          const curl=smooth((progress-lag)/(1-lag));
          const bow=4*curl*(1-curl);
          for(let k=0;k<12;k++) {
            const p=start+j+k, base=pinch[j+k];
            posed[p]=base+(rest[p]-base)*curl+arc[k%3]*bow*lever*lever;
          }
        }
      }
      relax(posed,xyz);
      project?.(xyz);
      position.copyArray(xyz);
      position.needsUpdate=true;
      geo.computeVertexNormals();
      geo.computeBoundingBox();
      geo.computeBoundingSphere();
    };
    pose(1);
    if(this.grips.length) {
      hand.userData.setGrip=pose;
      // Last two rings and the inner face of each fingertip, after
      // deformation. Preserve their indices instead of duplicating bones.
      hand.userData.pads=this.grips.map(({start,pinch},i)=>{
        const end=(start+pinch.length)/3;
        return [end-6,end-5,end-2,end-1,n+this.nails[i]+2];
      });
    }
    hand.name=name;hand.castShadow=true;
    hand.scale.setScalar(.001);
    return hand;
  }
}

// The wrist is the origin. Positive Z runs up the sleeve. The tucked
// white edge, blue grosgrain and little brass fastener are one rigid cuff.
const cloth=new THREE.MeshStandardMaterial({vertexColors:true,flatShading:true,roughness:.93});
function cuffGeometry() {
  const positions:number[]=[], colors:number[]=[], indices:number[]=[];
  const n=32;
  // z, half widths, depth of the pleats, fabric
  const rings:[number,number,number,number,string][]=[
    [5,15,12,0,'#ddccd2'],[-3,32,27,.65,'#fff6eb'],[4,34,29,.65,'#fffaf4'],
    [13,32,28,.45,'#faf5fd'],[16,31,27,0,'#b2b6d3'],[17,34,30,0,'#fcf8f2'],
    [22,35,31,0,'#fafaff'],[23,36,32,0,'#5c7199'],[36,37,33,0,'#50638f'],
    [37,36,32,0,'#fdf8ee'],[42,36,32,0,'#dddcef'],[43,32,28,0,'#acaac9'],
  ];
  for(const [j,[z,w,h,pleat,hex]] of rings.entries()) {
    const tint=new THREE.Color(hex);
    for(let i=0;i<n;i++) {
      const t=(i+.5)*2*Math.PI/n;
      const x=Math.cos(t), y=Math.sin(t);
      const r=1/Math.pow(x**4+y**4,.25);
      const fold=i%4===0 || i%4===3 ? pleat : -pleat;
      const a=positions.length/3,b=j*n+(i+1)%n;
      positions.push(x*r*(w+fold*2),y*r*(h+fold*2),z-2.5*fold);
      colors.push(tint.r,tint.g,tint.b);
      if(j) indices.push(a-n,b-n,a,a,b-n,b);
    }
  }
  // Stepped enamel flower with a pixel of gold at its centre.
  const petal=new THREE.Color();
  for(const [x,y,w,h,z,hex] of [
    [0,0,18,6,32,'#a3cefa'],[0,0,6,18,32.5,'#b7d6ff'],
    [0,0,8,8,33,'#ffe4a5'],[0,0,5,5,35,'#db993a'],
  ] as const) {
    petal.set(hex);
    const from=positions.length/3;
    for(let i=0;i<8;i++) {
      positions.push(x+(i&1?w:-w)/2,z+(i&4?2:-2),30+y+(i&2?h:-h)/2);
      colors.push(petal.r,petal.g,petal.b);
    }
    for(const [a,b,c,d] of [[4,6,7,5],[0,4,5,1],[1,5,7,3],[3,7,6,2],[2,6,4,0]]) {
      indices.push(from+a,from+b,from+c,from+c,from+d,from+a);
    }
  }
  const g=new THREE.BufferGeometry();
  g.setAttribute('position',new THREE.Float32BufferAttribute(positions,3));
  g.setAttribute('color',new THREE.Float32BufferAttribute(colors,3));
  g.setIndex(indices);g.computeVertexNormals();
  return g;
}
const trim=cuffGeometry();
// Keep the trim in the hand's clearance hierarchy. The forearm supplies
// its orientation and the hand supplies the wrist crease position.
export function wristSocket(name:string, unitsPerMillimetre:number) {
  const socket=new THREE.Object3D();
  socket.name=name;
  const mesh=new THREE.Mesh(trim,cloth);
  mesh.name='pleated-cuff';
  mesh.scale.setScalar(.94*unitsPerMillimetre);
  mesh.castShadow=true;
  socket.add(mesh);
  return socket;
}
