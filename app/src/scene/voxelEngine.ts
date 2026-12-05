import * as THREE from 'three';

export type VoxelPalette = readonly string[];

export const VOXEL_PALETTES = {
  wall: ['#fff5e4', '#fdf2df', '#f8ecda', '#fff8eb'],
  wallShade: ['#f3e7d4', '#ede0cb', '#f7ecda'],
  wood: ['#ddb178', '#e5bd87', '#edc894', '#dcb47e', '#e7c08b'],
  woodDark: ['#b68a57', '#c29662', '#aa7e4d', '#be915c'],
  sage: ['#9ec5a2', '#acd2af', '#a4caa7', '#b6dab8'],
  sageDark: ['#6a8f71', '#779d7e', '#5f8366'],
  blush: ['#f4baa8', '#fac7b5', '#f6c0b0', '#f0b19e'],
  blushDeep: ['#e3948a', '#ea9f95', '#dc8a80'],
  cream: ['#fffaf0', '#f7efdf', '#fcf5e6', '#fffcf5'],
  floor: ['#ebe1cc', '#f2e8d6', '#e6ddc8', '#f5ecdb'],
  tile: ['#fffdf8', '#f8f3e9', '#fdf9f1'],
  sidewalk: ['#e5dfd3', '#ece6da', '#dfd9cc', '#f0eae0'],
  curb: ['#f4efe6', '#ede7dc', '#f8f4ec'],
  road: ['#c7ccd1', '#cfd4d9', '#c1c6cb', '#d4d9de'],
  marking: ['#fbf9f3', '#f5f2ea'],
  bark: ['#5f4a36', '#6d553e', '#7b6248', '#8a7053'],
  stem: ['#4e6a3a', '#587544', '#62804e'],
  leaf: ['#35592a', '#3e6831', '#477539', '#508243', '#5b904d', '#679d57', '#78ac62'],
  grass: ['#5c7a43', '#6a8a4d', '#779857', '#84a663'],
  lavender: ['#867399', '#9783ab', '#a692b8', '#b7a4c7'],
  blossom: ['#f5c5c0', '#fae0dc', '#eeada7'],
  soil: ['#6b5a45', '#7a6750', '#89755c'],
  trough: ['#ece2cd', '#f3ead8', '#f8f0df', '#fbf4e4'],
  coping: ['#e2d8c2', '#ebe1cc'],
  pot: ['#e8ddc9', '#f1e7d4', '#f7eedb'],
  terracotta: ['#bb8067', '#c78c71', '#d1987d'],
  steel: ['#d3e2df', '#c2d6d2', '#e2edeb'],
  bronze: ['#96764d', '#a6865b', '#b59468'],
  brass: ['#d8b366', '#e4c279', '#cca557'],
  charcoal: ['#3b453f', '#47524b', '#323b36'],
  linen: ['#f5efe3', '#efe8da', '#faf5eb'],
  blueSign: ['#365d70', '#3f687c', '#2f5364'],
  backdrop: ['#e8e4db', '#eeeae1', '#e2ddd3', '#f2eee6'],
  backdropWarm: ['#ece1d4', '#f2e8dc', '#e5d8c9'],
  windowGlass: ['#b9d2d9', '#c7dfe6', '#aec9d1'],
  lamp: ['#fff3cf', '#ffefc2', '#fff7df'],
  skin: ['#f8d8c4', '#f4cfb9', '#fce0ce'],
  waffle: ['#d9a66b', '#e3b277', '#cf9b60'],
} as const;

export function voxelHash(x: number, y: number, z: number): number {
  let h = ((x * 374761393) + (y * 668265263) + (z * 1442695041)) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}

export function pickVoxelColor(
  pal: string | VoxelPalette,
  x: number,
  y: number,
  z: number,
  bias?: number,
): string {
  if (typeof pal === 'string') return pal;
  const n = voxelHash(x, y, z);
  const f = bias === undefined ? n : Math.min(0.999, Math.max(0, bias * 0.62 + n * 0.48));
  return pal[Math.floor(f * pal.length)]!;
}

// Shared warm matte voxel materials matching the 456 GLB voxel fruit art style!
export const VOXEL_SOLID_MAT = new THREE.MeshStandardMaterial({
  color: 0xffffff,
  roughness: 0.96,
  metalness: 0.0,
  vertexColors: true,
});

export const VOXEL_GLASS_MAT = new THREE.MeshStandardMaterial({
  color: 0xe3f1ec,
  roughness: 0.45,
  metalness: 0.0,
  transparent: true,
  opacity: 0.28,
  vertexColors: true,
  depthWrite: false,
});

export const VOXEL_GLOW_MAT = new THREE.MeshStandardMaterial({
  color: 0xffffff,
  roughness: 0.85,
  metalness: 0.0,
  emissive: new THREE.Color('#ffdca4'),
  emissiveIntensity: 0.26,
  vertexColors: true,
});

interface Cell {
  x: number;
  y: number;
  z: number;
  color: string;
}

const DIRS: ReadonlyArray<[number, number, number]> = [
  [-1, 0, 0],
  [1, 0, 0],
  [0, -1, 0],
  [0, 1, 0],
  [0, 0, -1],
  [0, 0, 1],
];

const FACES: ReadonlyArray<ReadonlyArray<[number, number, number]>> = [
  [[0, 0, 0], [0, 0, 1], [0, 1, 1], [0, 1, 0]],
  [[1, 0, 1], [1, 0, 0], [1, 1, 0], [1, 1, 1]],
  [[0, 0, 1], [0, 0, 0], [1, 0, 0], [1, 0, 1]],
  [[0, 1, 0], [0, 1, 1], [1, 1, 1], [1, 1, 0]],
  [[1, 0, 0], [0, 0, 0], [0, 1, 0], [1, 1, 0]],
  [[0, 0, 1], [1, 0, 1], [1, 1, 1], [0, 1, 1]],
];

const _tmpColor = new THREE.Color();

export class VoxelLattice {
  readonly unit: number;
  private cells = new Map<string, Cell>();
  private allowNegativeY: boolean;

  constructor(unit: number, allowNegativeY = false) {
    this.unit = unit;
    this.allowNegativeY = allowNegativeY;
  }

  private key(x: number, y: number, z: number): string {
    return `${x}|${y}|${z}`;
  }

  set(
    x: number,
    y: number,
    z: number,
    pal: string | VoxelPalette,
    bias?: number,
    overwrite = false,
  ): void {
    const gx = Math.round(x);
    const gy = Math.round(y);
    const gz = Math.round(z);
    if (!this.allowNegativeY && gy < 0) return;
    const k = this.key(gx, gy, gz);
    if (!overwrite && this.cells.has(k)) return;
    this.cells.set(k, { x: gx, y: gy, z: gz, color: pickVoxelColor(pal, gx, gy, gz, bias) });
  }

  del(x: number, y: number, z: number): void {
    this.cells.delete(this.key(Math.round(x), Math.round(y), Math.round(z)));
  }

  at(
    wx: number,
    wy: number,
    wz: number,
    pal: string | VoxelPalette,
    bias?: number,
    overwrite = false,
  ): void {
    this.set(wx / this.unit, wy / this.unit - 0.5, wz / this.unit, pal, bias, overwrite);
  }

  fillBox(
    cx: number,
    cy: number,
    cz: number,
    w: number,
    h: number,
    d: number,
    pal: string | VoxelPalette,
    opts?: { overwrite?: boolean; hollow?: boolean; wall?: number; biasFn?: (x: number, y: number, z: number) => number },
  ): void {
    const u = this.unit;
    const x0 = Math.round((cx - w / 2) / u);
    const x1 = Math.round((cx + w / 2) / u - 1);
    const y0 = Math.round((cy - h / 2) / u);
    const y1 = Math.round((cy + h / 2) / u - 1);
    const z0 = Math.round((cz - d / 2) / u);
    const z1 = Math.round((cz + d / 2) / u - 1);
    const wall = opts?.wall ?? 1;
    const gx1 = Math.max(x0, x1);
    const gy1 = Math.max(y0, y1);
    const gz1 = Math.max(z0, z1);
    for (let x = x0; x <= gx1; x++) {
      for (let y = y0; y <= gy1; y++) {
        for (let z = z0; z <= gz1; z++) {
          if (opts?.hollow) {
            const onEdge =
              x < x0 + wall ||
              x > gx1 - wall ||
              y < y0 + wall ||
              y > gy1 - wall ||
              z < z0 + wall ||
              z > gz1 - wall;
            if (!onEdge) continue;
          }
          const bias = opts?.biasFn ? opts.biasFn(x * u, (y + 0.5) * u, z * u) : undefined;
          this.set(x, y, z, pal, bias, opts?.overwrite ?? false);
        }
      }
    }
  }

  clearBox(cx: number, cy: number, cz: number, w: number, h: number, d: number): void {
    const u = this.unit;
    const x0 = Math.round((cx - w / 2) / u);
    const x1 = Math.round((cx + w / 2) / u - 1);
    const y0 = Math.round((cy - h / 2) / u);
    const y1 = Math.round((cy + h / 2) / u - 1);
    const z0 = Math.round((cz - d / 2) / u);
    const z1 = Math.round((cz + d / 2) / u - 1);
    for (let x = x0; x <= x1; x++) {
      for (let y = y0; y <= y1; y++) {
        for (let z = z0; z <= z1; z++) {
          this.del(x, y, z);
        }
      }
    }
  }

  fillCylinder(
    cx: number,
    yBottom: number,
    cz: number,
    rBottom: number,
    rTop: number,
    height: number,
    pal: string | VoxelPalette,
    opts?: { overwrite?: boolean; hollow?: boolean; wall?: number },
  ): void {
    const u = this.unit;
    const rMax = Math.max(rBottom, rTop);
    const nr = Math.ceil(rMax / u) + 1;
    const bx = Math.round(cx / u);
    const bz = Math.round(cz / u);
    const y0 = Math.round(yBottom / u);
    const ny = Math.max(1, Math.round(height / u));
    const wallThick = (opts?.wall ?? 1.15) * u;
    for (let iy = 0; iy < ny; iy++) {
      const t = ny <= 1 ? 0 : iy / (ny - 1);
      const r = rBottom + (rTop - rBottom) * t;
      for (let dx = -nr; dx <= nr; dx++) {
        for (let dz = -nr; dz <= nr; dz++) {
          const dist = Math.hypot(dx * u, dz * u);
          if (dist > r + u * 0.32) continue;
          if (opts?.hollow && iy > 0 && dist < r - wallThick) continue;
          this.set(bx + dx, y0 + iy, bz + dz, pal, undefined, opts?.overwrite ?? false);
        }
      }
    }
  }

  fillEllipsoid(
    cx: number,
    cy: number,
    cz: number,
    rx: number,
    ry: number,
    rz: number,
    pal: string | VoxelPalette,
    rough = 0,
    biasFn?: (wy: number) => number,
    overwrite = false,
  ): void {
    const u = this.unit;
    const nx = Math.ceil(rx / u);
    const ny = Math.ceil(ry / u);
    const nz = Math.ceil(rz / u);
    const bx = Math.round(cx / u);
    const by = Math.round(cy / u - 0.5);
    const bz = Math.round(cz / u);
    for (let x = -nx; x <= nx; x++) {
      for (let y = -ny; y <= ny; y++) {
        for (let z = -nz; z <= nz; z++) {
          const gx = bx + x;
          const gy = by + y;
          const gz = bz + z;
          const d = ((x * u) / rx) ** 2 + ((y * u) / ry) ** 2 + ((z * u) / rz) ** 2;
          if (d > 1 - rough * (1 - voxelHash(gx + 91, gy + 17, gz + 53) * 2)) continue;
          this.set(gx, gy, gz, pal, biasFn ? biasFn((gy + 0.5) * u) : undefined, overwrite);
        }
      }
    }
  }

  fillLimb(
    from: [number, number, number],
    to: [number, number, number],
    r0: number,
    r1: number,
    pal: string | VoxelPalette,
    overwrite = false,
  ): void {
    const dx = to[0] - from[0];
    const dy = to[1] - from[1];
    const dz = to[2] - from[2];
    const len = Math.hypot(dx, dy, dz);
    const steps = Math.max(1, Math.ceil((len / this.unit) * 1.55));
    for (let i = 0; i <= steps; i++) {
      const t = i / steps;
      const r = r0 + (r1 - r0) * t;
      this.fillEllipsoid(
        from[0] + dx * t,
        from[1] + dy * t,
        from[2] + dz * t,
        r,
        r,
        r,
        pal,
        0,
        undefined,
        overwrite,
      );
    }
  }

  fillArcBand(
    cx: number,
    cz: number,
    radius: number,
    thickness: number,
    a0: number,
    a1: number,
    yBottom: number,
    height: number,
    pal: string | VoxelPalette,
    overwrite = false,
  ): void {
    const u = this.unit;
    const rOut = radius + thickness / 2;
    const rIn = Math.max(0, radius - thickness / 2);
    const nr = Math.ceil(rOut / u) + 1;
    const bx = Math.round(cx / u);
    const bz = Math.round(cz / u);
    const y0 = Math.round(yBottom / u);
    const ny = Math.max(1, Math.round(height / u));

    for (let dx = -nr; dx <= nr; dx++) {
      for (let dz = -nr; dz <= nr; dz++) {
        const wx = dx * u;
        const wz = dz * u;
        const dist = Math.hypot(wx, wz);
        if (dist < rIn - u * 0.25 || dist > rOut + u * 0.25) continue;
        let ang = Math.atan2(wz, wx);
        if (ang < a0 - 0.001) ang += Math.PI * 2;
        if (ang < a0 - 0.001 || ang > a1 + 0.001) continue;
        for (let iy = 0; iy < ny; iy++) {
          this.set(bx + dx, y0 + iy, bz + dz, pal, undefined, overwrite);
        }
      }
    }
  }

  fillPlate(
    origin: [number, number, number],
    dir: [number, number, number],
    len: number,
    halfW: number,
    pal: string | VoxelPalette,
    shape: (t: number, s: number) => boolean,
    curve?: (t: number, s: number) => number,
    roll = 0,
  ): void {
    const axis = new THREE.Vector3(dir[0], dir[1], dir[2]).normalize();
    let side = new THREE.Vector3().crossVectors(axis, new THREE.Vector3(0, 1, 0));
    if (side.lengthSq() < 1e-4) side.set(1, 0, 0);
    side.normalize();
    let normal = new THREE.Vector3().crossVectors(side, axis).normalize();
    if (roll) {
      const c = Math.cos(roll);
      const s = Math.sin(roll);
      const sx = side.clone().multiplyScalar(c).addScaledVector(normal, s);
      const nx = normal.clone().multiplyScalar(c).addScaledVector(side, -s);
      side = sx;
      normal = nx;
    }
    const u = this.unit;
    const nv = Math.max(4, Math.ceil((len / u) * 2.8));
    const nu = Math.max(4, Math.ceil(((halfW * 2) / u) * 2.8));
    for (let i = 0; i <= nv; i++) {
      const t = i / nv;
      for (let j = 0; j <= nu; j++) {
        const s = (j / nu) * 2 - 1;
        if (!shape(t, s)) continue;
        const bend = curve ? curve(t, s) * len : 0;
        for (const off of [0, -u * 0.62]) {
          const b = bend + off;
          this.at(
            origin[0] + axis.x * t * len + side.x * s * halfW + normal.x * b,
            origin[1] + axis.y * t * len + side.y * s * halfW + normal.y * b,
            origin[2] + axis.z * t * len + side.z * s * halfW + normal.z * b,
            pal,
            t * 0.55 + 0.2,
          );
        }
      }
    }
  }

  buildMesh(
    material: THREE.Material = VOXEL_SOLID_MAT,
    opts?: { name?: string; castShadow?: boolean; receiveShadow?: boolean; dropBottomAtZero?: boolean },
  ): THREE.Mesh {
    const positions: number[] = [];
    const normals: number[] = [];
    const colors: number[] = [];
    const indices: number[] = [];
    const u = this.unit;
    const dropZero = opts?.dropBottomAtZero ?? false;

    for (const c of this.cells.values()) {
      _tmpColor.set(c.color);
      // Slight subtle ambient occlusion shading by face orientation (gives crisp pixel-art readability!)
      for (let f = 0; f < 6; f++) {
        if (dropZero && f === 2 && c.y === 0) continue;
        const d = DIRS[f]!;
        if (this.cells.has(this.key(c.x + d[0], c.y + d[1], c.z + d[2]))) continue;

        const shade = f === 3 ? 1.03 : f === 2 ? 0.86 : f === 0 || f === 1 ? 0.96 : 0.99;
        const cr = Math.min(1, _tmpColor.r * shade);
        const cg = Math.min(1, _tmpColor.g * shade);
        const cb = Math.min(1, _tmpColor.b * shade);

        const offset = positions.length / 3;
        const face = FACES[f]!;
        const px = c.x * u;
        const py = (c.y + 0.5) * u;
        const pz = c.z * u;
        for (let v = 0; v < 4; v++) {
          const corner = face[v]!;
          positions.push(
            px + (corner[0] - 0.5) * u,
            py + (corner[1] - 0.5) * u,
            pz + (corner[2] - 0.5) * u,
          );
          normals.push(d[0], d[1], d[2]);
          colors.push(cr, cg, cb);
        }
        indices.push(offset, offset + 1, offset + 2, offset, offset + 2, offset + 3);
      }
    }

    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
    geometry.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3));
    geometry.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
    geometry.setIndex(indices);
    geometry.computeBoundingBox();
    geometry.computeBoundingSphere();

    const mesh = new THREE.Mesh(geometry, material);
    if (opts?.name) mesh.name = opts.name;
    mesh.castShadow = opts?.castShadow ?? (material !== VOXEL_GLASS_MAT);
    mesh.receiveShadow = opts?.receiveShadow ?? true;
    return mesh;
  }
}

export function createSignPlane(
  lines: string[],
  width: number,
  height: number,
  opts?: {
    background?: string;
    border?: string;
    color?: string;
    subColor?: string;
    fontSize?: number;
    weight?: string;
    serif?: boolean;
  },
): THREE.Mesh {
  const canvas = document.createElement('canvas');
  canvas.width = 768;
  canvas.height = Math.max(96, Math.round((768 * height) / width));
  const ctx = canvas.getContext('2d')!;
  if (opts?.background) {
    ctx.fillStyle = opts.background;
    ctx.fillRect(0, 0, canvas.width, canvas.height);
  }
  if (opts?.border) {
    ctx.strokeStyle = opts.border;
    ctx.lineWidth = 10;
    ctx.strokeRect(10, 10, canvas.width - 20, canvas.height - 20);
  }
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  const family = opts?.serif
    ? 'Georgia, "Songti SC", "Noto Serif SC", serif'
    : '-apple-system, BlinkMacSystemFont, "PingFang SC", sans-serif';
  const baseSize = Math.min(canvas.height / (lines.length + 0.45), opts?.fontSize ?? 130);
  lines.forEach((line, idx) => {
    const size = idx === 0 ? baseSize : baseSize * 0.62;
    ctx.font = `${opts?.weight ?? '700'} ${size}px ${family}`;
    const measured = ctx.measureText(line).width;
    const finalSize = measured > canvas.width - 64 ? (size * (canvas.width - 64)) / measured : size;
    ctx.font = `${opts?.weight ?? '700'} ${finalSize}px ${family}`;
    ctx.fillStyle = idx === 0 ? (opts?.color ?? '#30392f') : (opts?.subColor ?? opts?.color ?? '#6d7567');
    ctx.fillText(line, canvas.width / 2, ((idx + 0.52) * canvas.height) / lines.length);
  });

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  const mat = new THREE.MeshBasicMaterial({
    map: tex,
    transparent: !opts?.background,
    side: THREE.DoubleSide,
  });
  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(width, height), mat);
  mesh.castShadow = false;
  return mesh;
}
