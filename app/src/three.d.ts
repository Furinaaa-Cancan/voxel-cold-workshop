declare module 'three' {
  export class Vector2 {
    x: number;
    y: number;
    constructor(x?: number, y?: number);
    set(x: number, y: number): this;
  }
  export class Vector3 {
    x: number;
    y: number;
    z: number;
    constructor(x?: number, y?: number, z?: number);
    set(x: number, y: number, z: number): this;
    setScalar(s: number): this;
    project(camera: Camera): this;
  }
  export class Euler {
    x: number;
    y: number;
    z: number;
    constructor(x?: number, y?: number, z?: number);
  }
  export class Plane {
    constructor(normal?: Vector3, constant?: number);
  }
  export class Ray {
    intersectPlane(plane: Plane, target: Vector3): Vector3 | null;
  }
  export class Raycaster {
    ray: Ray;
    setFromCamera(coords: Vector2, camera: Camera): void;
  }
  export class Color {
    constructor(value?: string | number | Color);
    set(value: string | number | Color): this;
    clone(): Color;
    copy(c: Color): this;
    lerp(c: Color, alpha: number): this;
    convertSRGBToLinear(): this;
  }
  export class BufferGeometry {
    dispose(): void;
  }
  export class BoxGeometry extends BufferGeometry {
    constructor(w?: number, h?: number, d?: number);
  }
  export class CylinderGeometry extends BufferGeometry {
    constructor(rt?: number, rb?: number, h?: number, segs?: number);
  }
  export class PlaneGeometry extends BufferGeometry {
    constructor(w?: number, h?: number);
  }
  export class Material {
    transparent?: boolean;
    opacity?: number;
    side?: number;
    depthWrite?: boolean;
    clone(): Material;
    dispose(): void;
  }
  export class MeshBasicMaterial extends Material {
    color: Color;
    constructor(params?: Record<string, unknown>);
  }
  export class MeshStandardMaterial extends Material {
    color: Color;
    roughness: number;
    metalness: number;
    emissive?: Color;
    emissiveIntensity?: number;
    constructor(params?: Record<string, unknown>);
  }
  export class ShadowMaterial extends Material {
    constructor(params?: Record<string, unknown>);
  }
  export class Object3D {
    name: string;
    visible: boolean;
    position: Vector3;
    scale: Vector3;
    rotation: Euler;
    children: Object3D[];
    userData: Record<string, unknown>;
    add(...objects: Object3D[]): this;
    remove(...objects: Object3D[]): this;
    clone(recursive?: boolean): this;
    traverse(callback: (object: Object3D) => void): void;
    updateMatrixWorld(force?: boolean): void;
    lookAt(x: number, y: number, z: number): void;
  }
  export class Group extends Object3D {}
  export class Scene extends Object3D {
    background: Color | null;
  }
  export class Camera extends Object3D {}
  export class PerspectiveCamera extends Camera {
    fov: number;
    aspect: number;
    constructor(fov?: number, aspect?: number, near?: number, far?: number);
    updateProjectionMatrix(): void;
  }
  export class Light extends Object3D {
    castShadow: boolean;
    shadow: {
      mapSize: { set(w: number, h: number): void };
      camera: { left: number; right: number; top: number; bottom: number; near: number; far: number };
      bias: number;
    };
  }
  export class AmbientLight extends Light {
    constructor(color?: string | number, intensity?: number);
  }
  export class HemisphereLight extends Light {
    constructor(sky?: string | number, ground?: string | number, intensity?: number);
  }
  export class DirectionalLight extends Light {
    constructor(color?: string | number, intensity?: number);
  }
  export class Mesh extends Object3D {
    isMesh: boolean;
    castShadow: boolean;
    receiveShadow: boolean;
    geometry: BufferGeometry;
    material: Material | Material[];
    constructor(geometry?: BufferGeometry, material?: Material | Material[]);
  }
  export class Box3 {
    min: Vector3;
    max: Vector3;
    setFromObject(object: Object3D): this;
    getSize(target: Vector3): Vector3;
    getCenter(target: Vector3): Vector3;
  }
  export class WebGLRenderer {
    domElement: HTMLCanvasElement;
    outputColorSpace: string;
    toneMapping: number;
    shadowMap: { enabled: boolean; type: number };
    constructor(params?: Record<string, unknown>);
    setPixelRatio(r: number): void;
    setSize(w: number, h: number, updateStyle?: boolean): void;
    setClearColor(color: string | number, alpha?: number): void;
    render(scene: Scene, camera: Camera): void;
    dispose(): void;
  }
  export const SRGBColorSpace: string;
  export const PCFSoftShadowMap: number;
  export const NoToneMapping: number;
  export const DoubleSide: number;
  export const REVISION: string;
  const _default: Record<string, unknown>;
  export default _default;
}

declare module 'three/examples/jsm/loaders/GLTFLoader.js' {
  import type { Group } from 'three';
  export interface GLTF {
    scene: Group;
  }
  export class GLTFLoader {
    load(
      url: string,
      onLoad: (gltf: GLTF) => void,
      onProgress?: (event: ProgressEvent) => void,
      onError?: (error: unknown) => void,
    ): void;
  }
}
