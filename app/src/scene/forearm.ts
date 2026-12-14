import * as THREE from 'three';

const BOARD_Y=1.008;
// The garment is cut wider than the forearm. The last column controls how
// much slack each panel has, from the fitted cuff to the back of the elbow.
// Distances along the arm and both half-widths are millimetres.
const pattern:[number,number,number,string,number][]=[
  [-10,16,14,'#272841',0],[0,19,15,'#272841',0],
  [27,28,24,'#433e51',0],[39,30,26,'#6f7694',0],
  [42,34,29,'#afaabb',.06],[50,40,35,'#e3e1e4',.4],
  [63,46,40,'#faf8f3',.68],[82,47,42,'#f6f4f4',.6],
  [102,48,43,'#e6e4e5',.38],[125,53,46,'#f4f1ed',.42],
  [145,57,49,'#f8f5f2',.46],[162,59,52,'#eeeae9',.54],
  [176,60,53,'#b7acb5',.34],[179,59,53,'#87859f',.20],
  [181,63,56,'#b9bcd2',.20],[184,65,57,'#f5f3e9',.21],
  [190,65,57,'#ebe8e3',.24],[191,65,57,'#596a90',.24],
  [203,65,58,'#5f7199',.26],[205,65,58,'#3d4567',.26],
  [211,66,59,'#434e74',.36],[225,65,58,'#4c587b',.52],
  [238,62,56,'#434d71',.55],[248,61,54,'#414a68',.46],
  [262,63,56,'#505a80',.45],[279,67,60,'#485276',.50],
  [295,72,64,'#434d6c',.53],[317,77,68,'#505b7e',.48],
  [348,82,72,'#536085',.58],[389,86,76,'#4b5674',.41],
  [454,90,80,'#434f71',.36],[506,99,88,'#475172',.32],
  [528,102,90,'#4b5677',.28],[536,104,92,'#394463',.20],
  [541,105,93,'#3c4868',.22],[548,109,95,'#455374',.24],
  // The shoulder seam joins the broad side of the uniform. This panel
  // only comes into frame when the player reaches across the board.
  [593,127,111,'#40506d',.20],[642,152,139,'#384663',.13],
  [712,190,176,'#353e5a',.07],[810,252,231,'#303951',0],
];
const slices=32;
const ring=Array.from({length:slices},(_,j)=>{
  const a=j*Math.PI*2/slices,c=Math.cos(a),s=Math.sin(a);
  // A slightly squared section under the linen and two opposing box pleats.
  const r=Math.pow(c**4+s**4,-.116);
  return {x:c*r,y:s*r,a};
});

// A small bias weave in fabric space. It stays attached to the cloth when
// the wrist turns. Two dotted rows follow the side seam.
function weave() {
  const size=128;
  const pixels=new Uint8Array(size*size*4);
  for(let y=0;y<size;y++) for(let x=0;x<size;x++) {
    const k=(y*size+x)*4;
    const stitch=(x%64===4 || x%64===8) && y%5<3;
    const twill=(x+y*3)%8<3?184:201;
    const thread=twill+((x*37+y*13+x*y*19)&15);
    const v=stitch?255:x%64===6?139:thread;
    pixels[k]=v; pixels[k+1]=v; pixels[k+2]=v; pixels[k+3]=255;
  }
  const cloth=new THREE.DataTexture(pixels,size,size);
  cloth.wrapS=cloth.wrapT=THREE.RepeatWrapping;
  cloth.magFilter=THREE.LinearFilter;
  cloth.minFilter=THREE.LinearMipmapLinearFilter;
  cloth.generateMipmaps=true;
  cloth.needsUpdate=true;
  return cloth;
}
const fabric=new THREE.MeshStandardMaterial({map:weave(),vertexColors:true,roughness:1,metalness:0});

// Precompute the gather lines. They run diagonally from different points
// on the cuff and flatten separately as the sleeve widens.
const sections=pattern.map(([mm,w,h,hex,slack])=>{
  const tint=new THREE.Color(hex);
  const knots=ring.map(({x,y,a})=>{
    const twist=a+.38*Math.sin(mm*.012)+.0018*mm;
    const valley=Math.max(0,Math.cos(6*twist+.82*Math.sin(3*a)))**2;
    const gathers=(3.8*Math.sin(4*twist-.6)-7.8*valley+1.4*Math.sin(9*a))*slack;
    const tuck=mm-101-18*x+12*y;
    const seam=Math.exp(-(tuck*tuck)/62)*Math.max(0,.2+y);
    const bias=mm-120+19*y-15*x;
    const tuckDepth=seam+.85*Math.exp(-bias*bias/104)*Math.max(0,-x);
    const radius=(gathers-6.4*tuckDepth)*.001;
    const along=(mm>=175&&mm<=205?.41:slack)*(.008*x+.006*y+.003*Math.sin(3*a));
    const shadow=1-.31*slack*valley-.32*tuckDepth;
    const fold=Math.sin((mm*.001-.235)*113+2.8*x-2*y);
    return {x,y,radius,along,fold,color:[tint.r*shadow,tint.g*shadow,tint.b*shadow]};
  });
  return {distance:mm*.001,width:w*.001,depth:h*.001,knots};
});
const FOREARM=.245, UPPER_ARM=.303;
// View axis of the preparation counter. The uniform below the shoulder
// spreads across the picture plane rather than running into the lens.
const counterAxis=new THREE.Vector3(.045,.84,.68).normalize();
const dot = (a: THREE.Vector3, b: THREE.Vector3) => a.x*b.x + a.y*b.y + a.z*b.z;
function ease(start: number, end: number, distance: number): number {
  const t = Math.max(0, Math.min(1, (distance - start) / (end - start)));
  return t*t*(3 - 2*t);
}

/** +Z on the palm socket points towards the elbow. The cuff and cloth
 * use the same centreline even as the elbow moves around an obstacle. */
export class Forearm extends THREE.Group {
  private readonly geometry = new THREE.BufferGeometry();
  private readonly fruitBounds: THREE.Box3[] = [];
  private readonly vertices = new THREE.Float32BufferAttribute(new Float32Array(sections.length * (slices+1) * 3), 3);
  private readonly origin = new THREE.Vector3();
  private readonly wrist = new THREE.Vector3();
  private readonly side = new THREE.Vector3();
  private readonly up = new THREE.Vector3();
  private readonly fore = new THREE.Vector3();
  private readonly upper = new THREE.Vector3();
  private readonly tangent = new THREE.Vector3();
  private readonly elbow = new THREE.Vector3();
  private readonly shoulder = new THREE.Vector3();
  private readonly torso = new THREE.Vector3();
  private readonly center = new THREE.Vector3();
  private readonly normal = new THREE.Vector3();
  private readonly previousCenter = new THREE.Vector3();
  private readonly previousTangent = new THREE.Vector3();
  private readonly reflection = new THREE.Vector3();

  // Wang et al., ACM TOG 2008, Table I. Both reflections are in the
  // sleeve's local frame. Transport from the cuff afresh each frame:
  // scrubbing a gesture backwards then gives exactly the same seams.
  private transportFrame(first:boolean):void {
    const {center,tangent,previousCenter,previousTangent,reflection:v,side,up}=this;
    if(!first) {
      v.copy(center).addScaledVector(previousCenter,-1);
      const d=v.lengthSq();
      if(d>1e-12) {
        side.addScaledVector(v,-2*dot(v,side)/d);
        previousTangent.addScaledVector(v,-2*dot(v,previousTangent)/d);
        v.copy(tangent).addScaledVector(previousTangent,-1);
        const n=v.lengthSq();
        if(n>1e-12) side.addScaledVector(v,-2*dot(v,side)/n);
      }
    }
    up.crossVectors(tangent,side).normalize();
    side.crossVectors(up,tangent).normalize();
    previousCenter.copy(center);
    previousTangent.copy(tangent);
  }

  constructor(private readonly sideOfBody:'left'|'right', scale=1) {
    super();
    this.scale.setScalar(scale);
    const indices:number[]=[],colors:number[]=[],uv:number[]=[];
    sections.forEach(({distance,knots},i)=>{
      for(let j=0;j<=slices;j++) {
        colors.push(...knots[j%slices].color);
        uv.push(j/slices,distance/.29);
        if(i===sections.length-1||j===slices) continue;
        const a=i*(slices+1)+j,b=a+slices+1;
        indices.push(a,a+1,b,b,a+1,b+1);
      }
    });
    this.geometry.setAttribute('position',this.vertices);
    this.geometry.setAttribute('uv',new THREE.Float32BufferAttribute(uv,2));
    this.geometry.setAttribute('color',new THREE.Float32BufferAttribute(colors,3));
    this.geometry.setIndex(indices);
    const sleeve=new THREE.Mesh(this.geometry,fabric);
    sleeve.name = this.sideOfBody+'-shirt-sleeve';
    sleeve.castShadow = sleeve.receiveShadow = true;
    this.add(sleeve);
  }

  // Resolve the wrist before the board test, so the trim's actual pose
  // participates in clearance just like the finger pads.
  alignCuff(socket: THREE.Object3D): void {
    const {origin,wrist,side,up,fore}=this;
    socket.updateWorldMatrix(true,false);
    origin.set(0,0,0).applyMatrix4(socket.matrixWorld);
    wrist.set(0,0,1).applyMatrix4(socket.matrixWorld).addScaledVector(origin,-1).normalize();
    side.set(1,0,0).applyMatrix4(socket.matrixWorld).addScaledVector(origin,-1).normalize();
    up.crossVectors(wrist,side).normalize();
    const right=this.sideOfBody==='right';
    // The hand follows its prop. Limit wrist flexion in the plane of
    // the reach, then aim the upper arm back towards the seated shoulder.
    if(right) fore.set(.58,.38,.81).normalize();
    else fore.set(-.85,-.51,.49).normalize();
    fore.addScaledVector(wrist,-dot(fore,wrist));
    fore.multiplyScalar(right?.49:.75).addScaledVector(wrist,1).normalize();
    if(right) {
      const minY=Math.min(.50,(BOARD_Y+.124-origin.y)/FOREARM);
      if(fore.y<minY) {
        const h=Math.sqrt((1-minY*minY)/Math.max(.0001,1-fore.y*fore.y));
        fore.set(fore.x*h,minY,fore.z*h);
      }
    }
    // Shortest rotation from local +Z onto the forearm. The ruffle pivots
    // at the wrist crease without carrying a bend up the linen.
    const x=-dot(fore,up),y=dot(fore,side),w=1+dot(fore,wrist);
    const inv=1/Math.hypot(x,y,w);
    const cuff=socket.getObjectByName('pleated-cuff')!;
    cuff.quaternion.set(x*inv,y*inv,0,w*inv);
    cuff.updateMatrixWorld(true);
  }

  pose(socket: THREE.Object3D, fruit?: Iterable<THREE.Mesh>): void {
    const {origin,side,up,fore,upper,tangent,elbow,shoulder,torso,center,normal}=this;
    const right=this.sideOfBody==='right';
    if(right) {
      // A board contact may have translated the whole grip since the
      // clearance test. Keep its solved angle and refresh position only.
      socket.updateWorldMatrix(true,false);
      origin.set(0,0,0).applyMatrix4(socket.matrixWorld);
    } else this.alignCuff(socket);
    const cuff=socket.getObjectByName('pleated-cuff')!;
    cuff.updateWorldMatrix(false,false);
    side.set(1,0,0).applyMatrix4(cuff.matrixWorld).addScaledVector(origin,-1).normalize();
    this.position.copy(origin);
    this.parent?.worldToLocal(this.position);
    elbow.copy(fore).multiplyScalar(FOREARM);
    if(right) {
      // The body follows the direction of reach. Reversing the utensil
      // must never fold the forearm back through the upper arm.
      upper.set(.17,.12,1.18).addScaledVector(fore,1.35).normalize();
    } else {
      upper.set(-1.02,-.48,.32).addScaledVector(elbow,-1).normalize();
    }
    shoulder.copy(elbow).addScaledVector(upper,UPPER_ARM);
    if(right) {
      torso.copy(upper).addScaledVector(fore,.5);
      torso.addScaledVector(counterAxis,-dot(torso,counterAxis)).normalize();
    } else torso.set(-1,-.24,0).normalize();

    let count = 0;
    if (fruit) for (const piece of fruit) {
      const bounds = this.fruitBounds[count] ??= new THREE.Box3();
      bounds.setFromObject(piece);
      count++;
    }
    this.fruitBounds.length = count;

    sections.forEach(({distance,width,depth,knots},i) => {
      // Each segment is rigid. Blend only in the bend of the elbow.
      const flex = ease(FOREARM-.10,FOREARM+.10,distance);
      const beyond=Math.max(0,distance-FOREARM-UPPER_ARM);
      const armWeight=flex*(distance-beyond-FOREARM)/UPPER_ARM;
      center.copy(shoulder).multiplyScalar(armWeight)
        .addScaledVector(elbow,distance*(1-flex)/FOREARM + flex-armWeight);
      tangent.copy(fore).multiplyScalar(1-flex).addScaledVector(upper,flex).normalize();
      if(beyond>0) {
        const turn=ease(0,.18,beyond);
        center.addScaledVector(upper,beyond*(1-turn)).addScaledVector(torso,beyond*turn*3.1);
        tangent.multiplyScalar(1-turn).addScaledVector(torso,turn).normalize();
      }
      this.transportFrame(i===0);

      // Lift the fleshy underside away from the board as the hand tilts low.
      // The first row stays buried inside the hand so the wrist can roll freely.
      const bottom = width*Math.abs(side.y) + depth*Math.abs(up.y);
      const clearance = .002 + .008*ease(.034,.078,distance);
      let lift = right ? Math.max(0,BOARD_Y+bottom+clearance-this.position.y-center.y)*ease(-.010,.025,distance) : 0;
      // A neighbouring piece can sit under the forearm even when the blade is
      // on bare wood. Blend the lift across the width of the approaching fold.
      const x = origin.x + center.x, z = origin.z + center.z;
      const sleeveWeight = ease(.030,.139,distance);
      for (const {min,max} of this.fruitBounds) {
        const dx = Math.max(min.x-x,0,x-max.x), dz = Math.max(min.z-z,0,z-max.z);
        const margin = width + .012;
        if (dx > margin+.13 || dz > margin+.13) continue;
        const near = 1-ease(margin,margin+.13,Math.hypot(dx,dz));
        const overFruit = max.y + bottom + .009 - origin.y - center.y;
        lift = Math.max(lift,near * sleeveWeight * overFruit);
      }
      // The outer elbow stretches. On the inside cloth bunches into two
      // oblique folds on either side of the joint.
      const tx=dot(side,upper)-dot(side,fore),ty=dot(up,upper)-dot(up,fore);
      const soft=ease(.040,.110,distance);
      const crease=ease(.180,.240,distance)*(1-ease(.308,.388,distance));
      const sag=soft*(.002+.003*(1-Math.abs(tangent.y)))+.003*crease;
      for(let j=0;j<=slices;j++) {
        const {x,y,radius,along,fold}=knots[j%slices];
        const inside=Math.min(1,Math.max(0,x*tx+y*ty))*crease;
        const r=radius+inside*(.007*fold-.003);
        const u=x*(width+r),v=y*(depth+r),z=along+inside*.004*fold;
        this.vertices.setXYZ(i*(slices+1)+j,
          center.x+u*side.x+v*up.x+z*tangent.x,
          center.y+lift-sag+u*side.y+v*up.y+z*tangent.y,
          center.z+u*side.z+v*up.z+z*tangent.z);
      }
    });
    this.vertices.needsUpdate=true;
    this.geometry.computeVertexNormals();
    // The texture seam shares normals across its duplicate UV vertices.
    const normals=this.geometry.getAttribute('normal');
    for(let i=0;i<sections.length;i++) {
      const a=i*(slices+1),b=a+slices;
      normal.set(normals.getX(a)+normals.getX(b),normals.getY(a)+normals.getY(b),normals.getZ(a)+normals.getZ(b)).normalize();
      normals.setXYZ(a,normal.x,normal.y,normal.z);
      normals.setXYZ(b,normal.x,normal.y,normal.z);
    }
    this.geometry.computeBoundingSphere();
  }
}
