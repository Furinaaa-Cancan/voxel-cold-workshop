import * as THREE from 'three';

const sectors=20, rows=6, rings=6, count=42;
const circle=Array.from({length:sectors},(_,i)=>{
  const a=Math.PI*2*i/sectors;
  return {a,x:Math.cos(a),z:Math.sin(a)};
});

// A common rim for the liquid column and the turning surface keeps the
// silhouette closed as the vortex rises along the glass.
function jarVolume() {
  const g=new THREE.BufferGeometry(),indices:number[]=[];
  const center=(rows+rings)*sectors;
  for(let j=0;j<center;j+=sectors) {
    for(let i=0;i<sectors;i++) {
      const a=j+i,b=j+(i+1)%sectors;
      if(j===center-sectors) indices.push(a,center,b);
      else indices.push(a,a+sectors,b,b,a+sectors,b+sectors);
    }
  }
  for(let i=1;i<sectors-1;i++) indices.push(0,i,i+1);
  g.setIndex(indices);
  for(const name of ['position','color']) g.setAttribute(name,new THREE.Float32BufferAttribute(new Float32Array((center+1)*3),3));
  return g;
}

export class BlenderLiquid extends THREE.Group {
  private readonly volume=jarVolume();
  private readonly liquid=new THREE.MeshStandardMaterial({vertexColors:true,transparent:true,roughness:.42,flatShading:true});
  private readonly pulp=new THREE.InstancedMesh(new THREE.BoxGeometry(),new THREE.MeshStandardMaterial({roughness:.8}),count);
  private readonly particle=new THREE.Object3D();
  private readonly base=new THREE.Color();
  private readonly juice=new THREE.Color();
  private readonly foam=new THREE.Color('#fff5df');
  private readonly tint=new THREE.Color();

  constructor() {
    super();
    this.add(new THREE.Mesh(this.volume,this.liquid),this.pulp);
    this.visible=false;
  }

  pose(fill:number,base:string,fruit:string,progress:number,speed:number,spin:number,impact:number,hitX:number) {
    this.visible=fill>.004;
    if(!this.visible) return;
    this.base.set(base);
    this.juice.set(fruit);
    const mixed=Math.min(1,progress/53),air=Math.min(1,progress/90);
    this.liquid.opacity=.58+.34*mixed;
    const vertices=this.volume.getAttribute('position'),colors=this.volume.getAttribute('color');
    const whirl=Math.min(.17,fill*.72)*speed*speed;
    // The area mean of 1/(1+8r²) over a unit disk is ln(9)/8.
    // Return the displaced volume to the rim instead of inflating the fill.
    const top=(r:number,a:number)=>{
      const funnel=whirl*(.27465-1/(1+8*r*r));
      const wave=.013*r*speed*Math.sin(2*a+1.48*spin-3*r);
      const dx=.188*r*Math.cos(a)-hitX,dz=.188*r*Math.sin(a);
      const dent=impact*Math.min(.027,.65*fill)*Math.exp(-(dx*dx+dz*dz)*215);
      return .04+fill+funnel+wave-dent;
    };
    for(let j=0;j<rows+rings;j++) {
      const h=Math.min(1,j/rows),r=1-Math.max(0,j-rows)/rings;
      const radius=r*(.181+.007*h);
      for(let i=0;i<sectors;i++) {
        const {a,x,z}=circle[i],k=j*sectors+i;
        const y=top(r,a);
        vertices.setXYZ(k,radius*x,.04+h*(y-.04),radius*z);
        const strand=Math.sin(a*2+1.34*spin+6*h-4*r);
        const dye=Math.min(1,Math.max(0,mixed+mixed*(1-mixed)*(.95*strand+1.6*(.5-h))));
        const froth=air*Math.max(0,1-(1-h)*5.6)*(.48+.2*strand+.3*air)*r;
        this.tint.copy(this.base).lerp(this.juice,dye).lerp(this.foam,froth);
        colors.setXYZ(k,this.tint.r,this.tint.g,this.tint.b);
      }
    }
    vertices.setXYZ(vertices.count-1,0,top(0,0),0);
    this.tint.copy(this.base).lerp(this.juice,mixed);
    colors.setXYZ(colors.count-1,this.tint.r,this.tint.g,this.tint.b);
    vertices.needsUpdate=colors.needsUpdate=true;
    this.volume.computeVertexNormals();
    this.volume.computeBoundingSphere();

    this.pulp.visible=progress>2;
    if(!this.pulp.visible) return;
    for(let i=0;i<count;i++) {
      const angle=i*2.40-spin*(.62+i%4*.11);
      const bubbles=i%3!==0;
      const r=bubbles?.69+.22*Math.sin(i*34+spin*.54):.94;
      const y=top(r,angle);
      const p=this.particle;
      const size=(.008+.004*(i%4))*Math.min(1,progress/16)*(.7+.38*speed);
      p.position.set(Math.cos(angle)*r*.188,bubbles?y+.002:.04+(y-.04)*(.48+.41*Math.sin(i+spin*.8)),Math.sin(angle)*r*.188);
      p.rotation.set(i,angle,spin);
      p.scale.set(size,bubbles?.56*size:size,size);
      p.updateMatrix();
      this.pulp.setMatrixAt(i,p.matrix);
      this.pulp.setColorAt(i,bubbles?this.foam:this.juice);
    }
    this.pulp.instanceMatrix.needsUpdate=true;
    this.pulp.instanceColor!.needsUpdate=true;
    this.pulp.computeBoundingSphere();
  }
}
