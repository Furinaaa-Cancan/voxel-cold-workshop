import { HIP_OFFSET } from '../game/gait.ts';
import { HandModel, wristSocket, type Section } from './handModel.js';
import * as THREE from 'three';
import {
  VOXEL_GLASS_MAT,
  VOXEL_PALETTES as P,
  VOXEL_SOLID_MAT,
  VoxelLattice,
  type VoxelPalette,
} from './voxelEngine.ts';

function fillCabinetBase(L: VoxelLattice, topPal: VoxelPalette = P.cream, doorPal: VoxelPalette = P.wood): void {
  // Recessed dark toe-kick plinth
  L.fillBox(0, 0.055, 0, 0.84, 0.11, 0.84, P.charcoal);
  // Warm fluted oak main cabinet body
  L.fillBox(0, 0.47, 0, 0.94, 0.72, 0.92, doorPal);
  // Subtle vertical fluting ribs on front (+Z) & back (-Z) faces
  for (let i = -3; i <= 3; i++) {
    const rx = i * 0.12;
    L.fillBox(rx, 0.44, 0.465, 0.05, 0.56, 0.03, i % 2 === 0 ? P.woodDark : doorPal, { overwrite: true });
    L.fillBox(rx, 0.44, -0.465, 0.05, 0.56, 0.03, i % 2 === 0 ? P.woodDark : doorPal, { overwrite: true });
  }
  // Upper drawer seam + horizontal matte bronze handles on front & back
  L.fillBox(0, 0.67, 0.475, 0.86, 0.025, 0.02, P.charcoal, { overwrite: true });
  L.fillBox(0, 0.75, 0.485, 0.22, 0.035, 0.04, P.bronze, { overwrite: true });
  L.fillBox(0, 0.75, -0.485, 0.22, 0.035, 0.04, P.bronze, { overwrite: true });
  // Overhanging honed stone countertop slab
  L.fillBox(0, 0.875, 0, 0.99, 0.09, 0.99, topPal, { overwrite: true });
}

const protoCache = new Map<string, THREE.Group>();

function cachedGroup(key: string, builder: () => THREE.Group): THREE.Group {
  let proto = protoCache.get(key);
  if (!proto) {
    proto = builder();
    protoCache.set(key, proto);
  }
  return proto.clone(true);
}

export function buildVoxelCounter(style: 'cream' | 'sage' = 'cream'): THREE.Group {
  return cachedGroup(`counter_${style}`, () => {
    const g = new THREE.Group();
    const L = new VoxelLattice(0.045);
    fillCabinetBase(L, style === 'sage' ? P.sage : P.cream, P.wood);
    g.add(L.buildMesh(VOXEL_SOLID_MAT, { name: 'voxel_counter', dropBottomAtZero: true }));
    return g;
  });
}

export function buildVoxelCrateStation(): THREE.Group {
  return cachedGroup('crate', () => {
    const g = new THREE.Group();
    const L = new VoxelLattice(0.042);
    fillCabinetBase(L, P.cream, P.wood);

    // Open slatted wooden produce crate resting on the counter
    const yBase = 0.92;
    L.fillBox(0, yBase + 0.025, 0, 0.82, 0.05, 0.78, P.woodDark, { overwrite: true });
    // Four corner posts
    for (const sx of [-0.38, 0.38]) {
      for (const sz of [-0.36, 0.36]) {
        L.fillBox(sx, yBase + 0.16, sz, 0.06, 0.30, 0.06, P.woodDark, { overwrite: true });
      }
    }
    // Horizontal ventilated side & back slats (front slightly lower so fruits display clearly!)
    for (const dy of [0.09, 0.19, 0.28]) {
      L.fillBox(0, yBase + dy, -0.37, 0.82, 0.055, 0.045, P.wood, { overwrite: true });
      L.fillBox(-0.39, yBase + dy, 0, 0.045, 0.055, 0.76, P.wood, { overwrite: true });
      L.fillBox(0.39, yBase + dy, 0, 0.045, 0.055, 0.76, P.wood, { overwrite: true });
      if (dy < 0.24) {
        L.fillBox(0, yBase + dy, 0.37, 0.82, 0.055, 0.045, P.wood, { overwrite: true });
      }
    }
    // Sage ceramic cultivar label badge on front of crate
    L.fillBox(0, yBase + 0.13, 0.40, 0.46, 0.10, 0.03, P.sage, { overwrite: true });
    L.fillBox(0, yBase + 0.13, 0.415, 0.38, 0.06, 0.02, P.cream, { overwrite: true });

    g.add(L.buildMesh(VOXEL_SOLID_MAT, { name: 'voxel_crate', dropBottomAtZero: true }));
    return g;
  });
}

export function buildVoxelSinkStation(): THREE.Group {
  return cachedGroup('sink', () => {
    const g = new THREE.Group();
    const L = new VoxelLattice(0.042);
    fillCabinetBase(L, P.sage, P.wood);

    // Carve out a deep recessed stainless basin!
    L.clearBox(0, 0.78, 0.04, 0.68, 0.30, 0.56);
    // Steel basin walls & floor
    L.fillBox(0, 0.64, 0.04, 0.72, 0.05, 0.60, P.steel, { overwrite: true });
    L.fillBox(0, 0.78, 0.04, 0.74, 0.26, 0.62, P.steel, { hollow: true, wall: 1 });
    // Clear inner basin air again
    L.clearBox(0, 0.81, 0.04, 0.64, 0.28, 0.52);
    // Dark drain ring at basin center
    L.fillBox(0, 0.66, 0.04, 0.10, 0.03, 0.10, P.charcoal, { overwrite: true });
    // Raised chrome rim lip
    L.fillBox(0, 0.925, -0.26, 0.78, 0.035, 0.05, P.steel, { overwrite: true });
    L.fillBox(0, 0.925, 0.34, 0.78, 0.035, 0.05, P.steel, { overwrite: true });
    L.fillBox(-0.37, 0.925, 0.04, 0.05, 0.035, 0.64, P.steel, { overwrite: true });
    L.fillBox(0.37, 0.925, 0.04, 0.05, 0.035, 0.64, P.steel, { overwrite: true });

    // Gooseneck curved chrome voxel faucet at back edge
    L.fillCylinder(0, 0.92, -0.34, 0.055, 0.05, 0.08, P.steel, { overwrite: true });
    L.fillLimb([0, 0.98, -0.34], [0, 1.32, -0.34], 0.032, 0.03, P.steel, true);
    L.fillLimb([0, 1.32, -0.34], [0, 1.44, -0.22], 0.03, 0.028, P.steel, true);
    L.fillLimb([0, 1.44, -0.22], [0, 1.42, -0.08], 0.028, 0.028, P.steel, true);
    L.fillLimb([0, 1.42, -0.08], [0, 1.30, -0.04], 0.028, 0.026, P.steel, true);
    // Brass mixer lever
    L.fillLimb([0.05, 1.02, -0.34], [0.16, 1.10, -0.30], 0.018, 0.016, P.brass, true);

    g.add(L.buildMesh(VOXEL_SOLID_MAT, { name: 'voxel_sink', dropBottomAtZero: true }));
    return g;
  });
}

export function buildVoxelChopStation(): THREE.Group {
  return cachedGroup('chop', () => {
    const g = new THREE.Group();
    const L = new VoxelLattice(0.042);
    fillCabinetBase(L, P.cream, P.wood);

    // Narrow maple strips keep the edge and fruit silhouettes legible at counter distance.
    const maple=['#c19870','#bd9168','#c79d75','#b98e68','#c39a73'];
    const u = L.unit;
    const y0 = Math.round(0.92 / u);
    for (let ix = -8; ix <= 8; ix++) {
      for (let iz = -7; iz <= 7; iz++) {
        const strip=Math.floor((iz+7)/2);
        const joint=Math.floor((ix+8+(strip%3)*4)/13);
        const grain=maple[(strip*3+joint)%maple.length];
        L.set(ix,y0,iz,'#9b7556',undefined,true);
        L.set(ix,y0+1,iz,grain,undefined,true);
      }
    }
    // Cute ceramic prep ramekin bowl in corner
    L.fillCylinder(-0.34, 0.92, -0.32, 0.09, 0.11, 0.10, P.blush, { overwrite: true, hollow: true, wall: 1 });

    g.add(L.buildMesh(VOXEL_SOLID_MAT, { name: 'voxel_chop', dropBottomAtZero: true }));
    return g;
  });
}

type Point3 = [number, number, number];

// Cross-sections run from the heel to the point. Each has a narrow cutting
// bevel, two broad ground faces and a flat back. Coordinates are in knife space.
function pettyBlade(): THREE.Mesh {
  const sections = [
    // z, cutting edge, spine, half thickness
    [.005, .004, .061, .0028], [-.004, 0, .062, .0028],
    [-.100, 0, .062, .0026], [-.157, .002, .061, .0023],
    [-.198, .007, .059, .0019], [-.233, .016, .055, .0014],
    [-.256, .026, .050, .0009], [-.271, .039, .040, .0003],
  ];
  const rings = sections.map(([z, edge, spine, half]) => {
    const bevel = edge + (spine - edge) * .17;
    return [[0, edge, z], [half * .67, bevel, z], [half, spine, z],
      [-half, spine, z], [-half * .67, bevel, z]] as Point3[];
  });
  const positions: number[] = [], normals: number[] = [], colors: number[] = [];
  function triangle(a: Point3, b: Point3, c: Point3, tint: string) {
    const ab = new THREE.Vector3(b[0] - a[0], b[1] - a[1], b[2] - a[2]);
    const ac = new THREE.Vector3(c[0] - a[0], c[1] - a[1], c[2] - a[2]);
    const n = new THREE.Vector3().crossVectors(ab, ac).normalize();
    const color = new THREE.Color(tint);
    positions.push(...a, ...b, ...c);
    for (let i = 0; i < 3; i++) {
      normals.push(n.x, n.y, n.z);
      colors.push(color.r, color.g, color.b);
    }
  }
  const facets = ['#eaf1ed', '#b4c5c5', '#dde8e3', '#a9bdbd', '#edf5ef'];
  for (let i = 1; i < rings.length; i++) {
    const heel = rings[i - 1], tip = rings[i];
    for (let j = 0; j < heel.length; j++) {
      const k = (j + 1) % heel.length;
      triangle(heel[j], tip[j], tip[k], facets[j]);
      triangle(heel[j], tip[k], heel[k], facets[j]);
    }
  }
  const heel = rings[0], tip = rings[rings.length - 1];
  for (let j = 1; j < heel.length - 1; j++) {
    triangle(heel[0], heel[j], heel[j + 1], '#93a5a4');
    triangle(tip[0], tip[j + 1], tip[j], '#ccd7d4');
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geometry.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3));
  geometry.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  geometry.computeBoundingBox();
  geometry.computeBoundingSphere();
  const blade = new THREE.Mesh(geometry, new THREE.MeshStandardMaterial({
    vertexColors: true, metalness: .27, roughness: .36,
  }));
  blade.name = 'steel';
  blade.castShadow = blade.receiveShadow = true;
  return blade;
}

// Eight supporting planes per cross section. Include the voxel corners
// so that the stepped edges stay inside the contact envelope.
type GripBand={bottom:number;top:number;halfWidth:number;lowBevel:number;highBevel:number};
type GripProfile={surface:GripBand[];unit:number};

export function buildVoxelKnife(): THREE.Group {
  return cachedGroup('knife', () => {
    const knife = new THREE.Group();
    const u = .0035;
    const surface:GripBand[]=[];
    const handle = new VoxelLattice(u);
    for (let iz = 2; iz <= 45; iz++) {
      const t = (iz - 2) / 43;
      const swell = Math.sin(t * Math.PI);
      const cap = Math.max(0, (t - .93) / .07);
      const width = .014 + .004 * swell - .003 * cap;
      const depth = .0155 + .0025 * swell - .002 * cap;
      const centerY = .048 - .0035 * t;
      for (let ix = -6; ix <= 6; ix++) for (let iy = 6; iy <= 20; iy++) {
        const x = ix * u, y = (iy + .5) * u - centerY;
        // Chamfer the long edges of the scales, leaving broad cheeks for the pins.
        if ((Math.abs(x / width) ** 3 + Math.abs(y / depth) ** 3) > 1) continue;
        const grain = Math.floor(iy + 1.35 * Math.sin(iz * .11 + iy * .3)) % 5;
        const dz = Math.min(Math.abs(iz - 11), Math.abs(iz - 40));
        const pin = dz ** 2 + (y / u) ** 2 < 2.1;
        const wood = grain === 1 ? '#815437' : grain === 4 ? '#976b47' : '#8d603f';
        const tint = iz <= 5 ? '#818e89' : ix === 0 ? '#9ba6a1' : pin ? '#dcb77a' : wood;
        handle.set(ix, iy, iz, tint);
        const side=Math.abs(x)+u*.5,low=iy*u,high=low+u;
        const band=surface[iz]??={bottom:low,top:high,halfWidth:side,lowBevel:low-side,highBevel:high+side};
        band.bottom=Math.min(band.bottom,low);
        band.top=Math.max(band.top,high);
        band.halfWidth=Math.max(band.halfWidth,side);
        band.lowBevel=Math.min(band.lowBevel,low-side);
        band.highBevel=Math.max(band.highBevel,high+side);
      }
    }
    knife.userData.profile={surface,unit:u};
    knife.add(pettyBlade(), handle.buildMesh(VOXEL_SOLID_MAT, { name: 'walnut' }));
    return knife;
  });
}

export const GRIP_ANGLE=.32, GRIP_CENTER=.047;
// Author supported poses in millimetres relative to the walnut, then
// transform them once into the same local hand frame as the closed fist.
function gripOffset(x:number,y:number,z:number):[number,number,number] {
  const c=Math.cos(GRIP_ANGLE),s=Math.sin(GRIP_ANGLE);
  return [c*x-s*y,s*x+c*y,z];
}
function gripSection(x:number,y:number,z:number,r:number,u:number,v:number):Section {
  const h=GRIP_CENTER*1000;
  const p=gripOffset(x,y-h,z);
  p[1]+=h;
  return [...p,0,0,r,...gripOffset(u,v,0)];
}

// Project any penetrating skin vertex onto its nearest support plane
// after subdivision. The rendered pads also drive the pickup test.
function projectGrip(points:Float32Array,{surface,unit}:GripProfile) {
  const c=Math.cos(GRIP_ANGLE),s=Math.sin(GRIP_ANGLE);
  for(let j=0;j<points.length;j+=3) {
    const band=surface[Math.round(points[j+2]*.001/unit)];
    if(!band) continue;
    const px=points[j]*.001,py=points[j+1]*.001-GRIP_CENTER;
    const x=c*px+s*py,y=c*py-s*px+GRIP_CENTER;
    const side=Math.abs(x);
    if(side>=band.halfWidth || y<=band.bottom || y>=band.top) continue;
    const lower=(y-side-band.lowBevel)*Math.SQRT1_2;
    const upper=(band.highBevel-side-y)*Math.SQRT1_2;
    const bottom=y-band.bottom,top=band.top-y,edge=band.halfWidth-side;
    const depth=Math.min(lower,upper,bottom,top,edge);
    if(depth<=0) continue;
    const sign=x<0?-1:1;
    let nx=0,ny=0;
    if(depth===edge) nx=sign;
    else if(depth===bottom || depth===top) ny=depth===bottom?-1:1;
    else {
      nx=sign*Math.SQRT1_2;
      ny=depth===lower?-Math.SQRT1_2:Math.SQRT1_2;
    }
    points[j]+=1000*depth*(c*nx-s*ny);
    points[j+1]+=1000*depth*(s*nx+c*ny);
  }
}

// The heel sits on the far side of the handle. The knuckle line wraps
// around it, running from the leading index finger to the shorter pinky.
export function buildKnifeHand(prop:THREE.Group):THREE.Group {
  const hand=new THREE.Group();
  const model=new HandModel().palm([
    [79,111,147, -5,-22,16,  17,-10,-11],
    [68,102,132, -5,-22,16,  17,-10,-11],
    [49,91,117,  -6,-21,23,  21,-10,-5],
    [35,79,101,  -4,-16,34,  22,-9,-3],
    [29,64,89,   0,-10,41,  16,-6,-2],
    [30,49,84,   0,-4,43,   12,-1,0],
  ],3);

  // Stagger the knuckles and let the fingertips finish at different
  // heights. Each row gives the middle joint, end joint and pad in mm.
  const fingers=[
    [52,10.7, 15,19, -14,19, -25,41],
    [74,10.8, 14,17, -17,19, -27,45],
    [96,10.4, 13,17, -15,19, -26,43],
    [116,9.3, 13,18, -9,17,  -22,35],
  ];
  fingers.forEach(([z,r,px,py,dx,dy,x,y],i)=>{
    const tip=r*.81;
    model.finger(i,[
      [28,34,z,     0,0,r,     r,-2,0],
      [px,py,z,     0,0,r,     4,-r,0],
      [1,py-1,z,    0,0,r*.93, 0,-r*.93,0],
      [dx,dy,z,     0,0,r*.96, -4,-r*.93,0],
      [x,dy+9,z,    0,0,r*.88, -r*.88,-4,0],
      [x,y,z,       0,0,tip,   -tip,1,0],
    ],{
      pinch:[
        gripSection(31,25,z,r,r,-1),
        gripSection(29,8+i,z,r,6,-r),
        gripSection(17,5+i,z,r*.93,0,-r*.93),
        gripSection(5,8+i,z,r*.96,-4,-r*.85),
        gripSection(-4,16.5,z,r*.88,-4,-r*.82),
        gripSection(-9,23,z,tip,-3,-tip),
      ],
      axis:[0,0,1],
      open:[.38-.018*i,.16+.012*i],
      arc:gripOffset(-8,-6,0),
    });
  });

  // The thumb opposes the index on the near face, with the pad stopping
  // above the first two fingertips instead of spanning the whole fist.
  model.finger(4,[
    [0,90,86,     -1,13,-3,  -3,2,11],
    [-10,82,84,   -2,13,-3,  -5,3,10],
    [-19,74,81,   -3,12,-4,  -8,2,7],
    [-26,67,71,   -3,11,-3,  -9,2,3],
    [-26,61,62,   -2,9,-2,   -8,1,0],
  ],{
    pinch:[
      [0,90,86,     -1,13,-3,  -3,2,11],
      [-8,84,83,    -2,13,-3,  -5,3,10],
      [-13,80,78,   -3,12,-4,  -8,2,7],
      [-16,74,68,   -3,11,-3,  -9,2,3],
      [-15,69,59,   -2,9,-2,   -8,1,0],
    ],
    axis:[1,-.28,0],
    open:[.33,0],
    arc:gripOffset(0,2,0),
  });
  const profile=prop.userData.profile as GripProfile;
  const palm=model.mesh('palm',false,points=>projectGrip(points,profile));
  const socket=wristSocket('wrist-socket',.001);
  socket.position.set(.068,.102,.132);
  socket.rotation.set(-.44,.61,-.29);
  hand.add(palm,socket);
  hand.userData.pose=palm.userData.setGrip;
  return hand;
}

export function poseKnifeHand(hand:THREE.Group,closure:number):void {
  (hand.userData.pose as (closure:number)=>void)(closure);
}

// Sample opposing pad patches in the held object's frame. Only the flat
// central strip is eligible for the initial pinch, not the bevel at the sides.
export function hasGripContact(hand:THREE.Group,prop:THREE.Group,point:THREE.Vector3):boolean {
  const palm=hand.children[0] as THREE.Mesh;
  const positions=palm.geometry.getAttribute('position');
  const pads=palm.userData.pads as number[][];
  const {unit,surface}=prop.userData.profile as GripProfile;
  let fingers=0;
  for(let i=0;i<pads.length;i++) {
    let touching=false;
    for(const j of pads[i]) {
      point.fromBufferAttribute(positions,j).applyMatrix4(palm.matrix)
        .applyMatrix4(hand.matrix).addScaledVector(prop.position,-1);
      const band=surface[Math.round(point.z/unit)];
      if(!band || Math.abs(point.x)>2.5*unit) continue;
      const gap=i===4 ? point.y-band.top : band.bottom-point.y;
      if(Math.abs(gap)<.0025) {touching=true;break;}
    }
    if(i===4) return touching && fingers>=2;
    if(touching) fingers++;
  }
  return false;
}

export function buildVoxelBlenderStation(): THREE.Group {
  return cachedGroup('blender_base', () => {
    const g = new THREE.Group();
    const L = new VoxelLattice(0.04);
    fillCabinetBase(L, P.sage, P.wood);

    // Sculpted voxel blender motor plinth (retro-boutique sage & cream!)
    L.fillCylinder(0, 0.92, 0, 0.29, 0.26, 0.10, P.charcoal, { overwrite: true });
    L.fillCylinder(0, 1.00, 0, 0.27, 0.23, 0.24, P.cream, { overwrite: true });
    // Sage accent collar & brass rotary dial
    L.fillCylinder(0, 1.22, 0, 0.24, 0.24, 0.05, P.sageDark, { overwrite: true });
    L.fillBox(0, 1.11, 0.25, 0.12, 0.12, 0.06, P.brass, { overwrite: true });
    L.fillBox(-0.14, 1.11, 0.24, 0.05, 0.05, 0.05, P.blush, { overwrite: true });

    g.add(L.buildMesh(VOXEL_SOLID_MAT, { name: 'voxel_blender_base', dropBottomAtZero: true }));
    return g;
  });
}

export function buildVoxelDispenserStation(liquidHex: string, isIce = false): THREE.Group {
  return cachedGroup(`dispenser_${liquidHex}_${isIce}`, () => {
    const g = new THREE.Group();
    const L = new VoxelLattice(0.038);
    fillCabinetBase(L, P.cream, P.wood);

    // Oak apothecary riser stand
    L.fillCylinder(0, 0.92, 0, 0.27, 0.25, 0.14, P.woodDark, { overwrite: true });
    // Oak lid with turned brass finial
    L.fillCylinder(0, 1.56, 0, 0.29, 0.28, 0.065, P.wood, { overwrite: true });
    L.fillEllipsoid(0, 1.66, 0, 0.065, 0.065, 0.065, P.brass, 0, undefined, true);
    // Protruding brass tap spigot on front (+Z)
    L.fillBox(0, 1.12, 0.30, 0.06, 0.06, 0.14, P.brass, { overwrite: true });
    L.fillBox(0, 1.07, 0.36, 0.05, 0.10, 0.05, P.brass, { overwrite: true });
    L.fillBox(0, 1.17, 0.32, 0.12, 0.035, 0.035, P.charcoal, { overwrite: true });

    // Liquid or ice cubes inside!
    if (isIce) {
      for (let i = 0; i < 16; i++) {
        const ang = i * 1.618;
        const rad = (i % 3) * 0.065;
        const iy = 1.12 + Math.floor(i / 4) * 0.10;
        L.fillBox(
          Math.cos(ang) * rad,
          iy,
          Math.sin(ang) * rad,
          0.11,
          0.10,
          0.11,
          i % 2 === 0 ? '#e4f6fc' : '#ccecf8',
          { overwrite: true },
        );
      }
    } else {
      L.fillCylinder(0, 1.07, 0, 0.22, 0.22, 0.44, [liquidHex], { overwrite: true });
    }
    g.add(L.buildMesh(VOXEL_SOLID_MAT, { name: 'voxel_dispenser', dropBottomAtZero: true }));

    // Translucent voxel glass vessel cylinder
    const G = new VoxelLattice(0.038);
    G.fillCylinder(0, 1.06, 0, 0.27, 0.27, 0.50, ['#eef8f7'], { hollow: true, wall: 1 });
    g.add(G.buildMesh(VOXEL_GLASS_MAT, { name: 'voxel_dispenser_glass', castShadow: false }));
    return g;
  });
}

export function buildVoxelCupStation(): THREE.Group {
  return cachedGroup('cups', () => {
    const g = new THREE.Group();
    const L = new VoxelLattice(0.038);
    fillCabinetBase(L, P.cream, P.wood);

    // Two nested voxel takeaway cup stacks
    for (const [cx, cz, h] of [[-0.22, -0.06, 0.34], [0.05, -0.10, 0.26]] as Array<[number, number, number]>) {
      L.fillCylinder(cx, 0.92, cz, 0.11, 0.135, h, P.linen, { overwrite: true });
      L.fillCylinder(cx, 0.92 + h, cz, 0.145, 0.145, 0.035, P.blush, { overwrite: true });
      // Subtle rim stripes for stacked cups
      for (let ry = 0.08; ry < h - 0.04; ry += 0.08) {
        L.fillCylinder(cx, 0.92 + ry, cz, 0.132, 0.132, 0.02, P.coping, { overwrite: true });
      }
    }
    // Blush ceramic tumbler with colorful striped voxel straws
    L.fillCylinder(0.28, 0.92, 0.20, 0.09, 0.10, 0.20, P.blush, { overwrite: true });
    L.fillLimb([0.26, 1.10, 0.18], [0.22, 1.36, 0.14], 0.02, 0.02, P.sage, true);
    L.fillLimb([0.30, 1.10, 0.21], [0.34, 1.38, 0.24], 0.02, 0.02, P.blushDeep, true);
    L.fillLimb([0.28, 1.10, 0.20], [0.28, 1.34, 0.20], 0.02, 0.02, P.brass, true);

    g.add(L.buildMesh(VOXEL_SOLID_MAT, { name: 'voxel_cups', dropBottomAtZero: true }));
    return g;
  });
}

export function buildVoxelPassStation(): THREE.Group {
  return cachedGroup('pass', () => {
    const g = new THREE.Group();
    const L = new VoxelLattice(0.042);
    fillCabinetBase(L, P.sage, P.wood);
    // Low brushed-bronze conveyor rail guides along left & right edges
    L.fillBox(-0.44, 0.94, 0, 0.06, 0.07, 0.96, P.bronze, { overwrite: true });
    L.fillBox(0.44, 0.94, 0, 0.06, 0.07, 0.96, P.bronze, { overwrite: true });
    // Blush-pink architectural accent stripe on the customer-facing front panel!
    L.fillBox(0, 0.50, 0.48, 0.96, 0.14, 0.04, P.blush, { overwrite: true });
    g.add(L.buildMesh(VOXEL_SOLID_MAT, { name: 'voxel_pass', dropBottomAtZero: true }));
    return g;
  });
}

export function buildVoxelTrashStation(): THREE.Group {
  return cachedGroup('trash', () => {
    const g = new THREE.Group();
    const L = new VoxelLattice(0.04);
    // Rounded sage-charcoal pedal bin
    L.fillCylinder(0, 0.0, 0, 0.30, 0.33, 0.74, P.charcoal);
    L.fillCylinder(0, 0.74, 0, 0.34, 0.30, 0.08, P.sageDark, { overwrite: true });
    L.fillBox(0, 0.82, 0, 0.24, 0.04, 0.10, P.steel, { overwrite: true });
    // Foot pedal
    L.fillBox(0, 0.06, 0.34, 0.18, 0.05, 0.10, P.steel, { overwrite: true });
    g.add(L.buildMesh(VOXEL_SOLID_MAT, { name: 'voxel_trash', dropBottomAtZero: true }));
    return g;
  });
}

export interface VoxelLeg {
  hipX: number;
  thigh: THREE.Mesh;
  shin: THREE.Mesh;
  shoe: THREE.Mesh;
}

export interface VoxelChefRig {
  root: THREE.Group;
  body: THREE.Group;
  hat: THREE.Group;
  leftArm: THREE.Group;
  rightArm: THREE.Group;
  leftLeg: VoxelLeg;
  rightLeg: VoxelLeg;
  holdAnchor: THREE.Group;
}

const REM_PAL = {
  hair: ['#7ec4f6', '#72baf0', '#8ad0ff', '#69b0ea'] as const,
  hairShade: ['#5a9fd8', '#5094ce', '#63a8e0'] as const,
  dress: ['#1e212b', '#252936', '#1a1d26'] as const,
  apron: ['#fcfdff', '#f4f7fc', '#eef3fa'] as const,
  ribbon: ['#7ebcf2', '#8cc8fa', '#6eb0ea'] as const,
  pink: ['#f07aa6', '#f68cb4', '#e56c98'] as const,
  eye: ['#2c6cd6', '#3a7be6'] as const,
  skin: ['#fde4d6', '#fae0d0', '#ffe9dc'] as const,
  blush: ['#f5a9b4', '#f7b4be'] as const,
};

export function buildVoxelChef(): VoxelChefRig {
  const root = new THREE.Group();
  const body = new THREE.Group();
  root.add(body);

  // Fine-voxel Rem (蕾姆) in classic maid uniform & signature asymmetrical sky-blue bob!
  const L = new VoxelLattice(0.030);

  // Flared black maid skirt + delicate white lace hem
  L.fillCylinder(0, 0.27, 0, 0.295, 0.27, 0.055, REM_PAL.apron);
  L.fillCylinder(0, 0.32, 0, 0.28, 0.165, 0.30, REM_PAL.dress, { overwrite: true });

  // Fitted dark maid bodice
  L.fillCylinder(0, 0.60, 0, 0.165, 0.175, 0.22, REM_PAL.dress, { overwrite: true });

  // Crisp white maid apron (front skirt panel, waist sash, chest bib & back bow)
  L.fillBox(0, 0.45, 0.20, 0.27, 0.27, 0.09, REM_PAL.apron, { overwrite: true });
  L.fillBox(0, 0.69, 0.155, 0.16, 0.15, 0.06, REM_PAL.apron, { overwrite: true });
  L.fillCylinder(0, 0.585, 0, 0.185, 0.185, 0.05, REM_PAL.apron, { overwrite: true });
  // Cute white maid waist bow at the back (-Z)
  L.fillBox(-0.07, 0.59, -0.21, 0.10, 0.08, 0.06, REM_PAL.apron, { overwrite: true });
  L.fillBox(0.07, 0.59, -0.21, 0.10, 0.08, 0.06, REM_PAL.apron, { overwrite: true });
  L.fillBox(0, 0.58, -0.20, 0.06, 0.06, 0.06, REM_PAL.apron, { overwrite: true });

  // Crisp white collar & signature sky-blue neck ribbon bow
  L.fillCylinder(0, 0.80, 0, 0.185, 0.16, 0.06, REM_PAL.apron, { overwrite: true });
  L.fillBox(0, 0.78, 0.175, 0.13, 0.06, 0.05, REM_PAL.ribbon, { overwrite: true });
  L.fillBox(0, 0.72, 0.185, 0.05, 0.09, 0.04, REM_PAL.ribbon, { overwrite: true });

  // Fair rounded voxel head
  L.fillEllipsoid(0, 1.07, 0, 0.215, 0.205, 0.205, REM_PAL.skin, 0, undefined, true);

  // Signature sky-blue short bob hair (crown, rounded back & cheek-framing side locks)
  L.fillEllipsoid(0, 1.135, -0.04, 0.245, 0.22, 0.225, REM_PAL.hair, 0, undefined, true);
  L.fillEllipsoid(0, 0.98, -0.08, 0.23, 0.12, 0.17, REM_PAL.hairShade, 0, undefined, true);
  // Left & right bob side-locks curving gently around the jaw
  L.fillBox(-0.205, 1.02, 0.03, 0.08, 0.24, 0.16, REM_PAL.hair, { overwrite: true });
  L.fillBox(0.205, 1.02, 0.03, 0.08, 0.24, 0.16, REM_PAL.hair, { overwrite: true });

  // Upper forehead fringe + iconic asymmetrical bangs covering her right eye (-X side facing +Z)
  L.fillBox(0, 1.21, 0.155, 0.36, 0.095, 0.12, REM_PAL.hair, { overwrite: true });
  L.fillBox(-0.095, 1.11, 0.195, 0.18, 0.15, 0.07, REM_PAL.hair, { overwrite: true });
  L.fillBox(-0.125, 1.04, 0.195, 0.11, 0.08, 0.06, REM_PAL.hair, { overwrite: true });
  // Soft wispy strand on the +X forehead edge
  L.fillBox(0.155, 1.14, 0.185, 0.07, 0.09, 0.06, REM_PAL.hair, { overwrite: true });

  // Expressive visible left eye (+X side, deep blue with crisp white specular highlight)
  L.fillBox(0.088, 1.06, 0.205, 0.062, 0.068, 0.035, REM_PAL.eye, { overwrite: true });
  L.fillBox(0.088, 1.095, 0.208, 0.068, 0.025, 0.035, REM_PAL.dress, { overwrite: true });
  L.fillBox(0.105, 1.078, 0.214, 0.028, 0.028, 0.028, '#ffffff', { overwrite: true });
  // Soft rosy cheeks
  L.fillBox(0.135, 1.005, 0.188, 0.055, 0.032, 0.035, REM_PAL.blush, { overwrite: true });
  L.fillBox(-0.135, 1.005, 0.182, 0.05, 0.03, 0.03, REM_PAL.blush, { overwrite: true });

  // Iconic pink hairclip & tiny pink floral ornament on the left side (+X)
  L.fillBox(0.155, 1.175, 0.185, 0.075, 0.04, 0.045, REM_PAL.pink, { overwrite: true });
  L.fillBox(0.205, 1.135, 0.145, 0.065, 0.065, 0.05, REM_PAL.pink, { overwrite: true });
  L.fillBox(0.215, 1.135, 0.165, 0.028, 0.028, 0.03, '#ffffff', { overwrite: true });

  body.add(L.buildMesh(VOXEL_SOLID_MAT, { name: 'voxel_rem_body' }));

  // Separate bouncy white ruffled maid headdress (replaces chef toque, keeps hat bounce!)
  const hat = new THREE.Group();
  const H = new VoxelLattice(0.030);
  // Arched white lace maid headband across the crown
  for (let i = -6; i <= 6; i++) {
    const t = i / 6;
    const x = t * 0.215;
    const y = 1.355 - t * t * 0.115;
    const z = 0.035 - Math.abs(t) * 0.035;
    H.fillBox(x, y, z, 0.05, 0.065, 0.075, REM_PAL.apron, { overwrite: true });
    // Scalloped lace frill along the top edge
    if (i % 2 === 0) {
      H.fillBox(x, y + 0.042, z + 0.01, 0.036, 0.032, 0.045, REM_PAL.apron, { overwrite: true });
    }
  }
  // Tiny dark velvet inner band & pink side accents on headdress tips
  H.fillBox(-0.22, 1.23, 0.01, 0.045, 0.045, 0.055, REM_PAL.pink, { overwrite: true });
  H.fillBox(0.22, 1.23, 0.01, 0.045, 0.045, 0.055, REM_PAL.pink, { overwrite: true });
  hat.add(H.buildMesh(VOXEL_SOLID_MAT, { name: 'voxel_rem_headdress' }));
  body.add(hat);

  // Articulated voxel arms (puffed black maid sleeve + white ruffled cuff + fair hand)
  const makeArm = (side: number) => {
    const g = new THREE.Group();
    g.position.set(side * 0.25, 0.72, 0.02);
    const A = new VoxelLattice(0.030, true);
    A.fillBox(0, -0.02, 0, 0.125, 0.12, 0.125, REM_PAL.dress);
    A.fillBox(0, -0.10, 0, 0.11, 0.06, 0.11, REM_PAL.apron, { overwrite: true });
    A.fillBox(0, -0.17, 0, 0.088, 0.10, 0.088, REM_PAL.skin, { overwrite: true });
    g.add(A.buildMesh(VOXEL_SOLID_MAT, { name: 'voxel_rem_arm' }));
    body.add(g);
    return g;
  };
  const leftArm = makeArm(-1);
  const rightArm = makeArm(1);

  // Separate shoe with its origin on the sole. The stocking segments meet
  // at the knee, with the upper joint hidden inside the skirt.
  const makeLeg = (side: number): VoxelLeg => {
    const stocking = new VoxelLattice(0.030);
    stocking.fillBox(0.015, 0.135, 0.015, 0.09, 0.27, 0.09, REM_PAL.apron);
    const shin = stocking.buildMesh(VOXEL_SOLID_MAT, { name: 'shin' });
    const thigh = new THREE.Mesh(shin.geometry, VOXEL_SOLID_MAT);
    const footwear = new VoxelLattice(0.030);
    footwear.fillBox(0, 0.045, 0.045, 0.12, 0.09, 0.15, REM_PAL.dress);
    const shoe = footwear.buildMesh(VOXEL_SOLID_MAT, { name: 'shoe' });
    root.add(thigh, shin, shoe);
    return { hipX: side * HIP_OFFSET, thigh, shin, shoe };
  };
  const leftLeg = makeLeg(-1);
  const rightLeg = makeLeg(1);

  const holdAnchor = new THREE.Group();
  holdAnchor.position.set(0, 0.86, 0.42);
  body.add(holdAnchor);

  return { root, body, hat, leftArm, rightArm, leftLeg, rightLeg, holdAnchor };
}
