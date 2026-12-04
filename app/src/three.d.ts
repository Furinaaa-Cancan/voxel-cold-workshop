declare module 'three' {
  export class Vector3 {
    x: number;
    y: number;
    z: number;
    constructor(x?: number, y?: number, z?: number);
    set(x: number, y: number, z: number): this;
    setScalar(s: number): this;
  }
  export class Euler {
    x: number;
    y: number;
    z: number;
    constructor(x?: number, y?: number, z?: number);
  }
  export class Color {
    constructor(value?: string | number | Color);
    clone(): Color;
    copy(c: Color): this;
    lerp(c: Color, alpha: number): this;
    convertSRGBToLinear(): this;
  }
  export class Material {
    clone(): Material;
    dispose(): void;
  }
  export class MeshStandardMaterial extends Material {
    color?: Color;
    roughness: number;
    metalness: number;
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
  }
  export class Group extends Object3D {}
  export class Mesh extends Object3D {
    isMesh: boolean;
    castShadow: boolean;
    receiveShadow: boolean;
    material: Material | Material[];
  }
  export class Box3 {
    min: Vector3;
    max: Vector3;
    setFromObject(object: Object3D): this;
    getSize(target: Vector3): Vector3;
    getCenter(target: Vector3): Vector3;
  }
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
