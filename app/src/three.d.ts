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
    clone(): Vector3;
    copy(v: Vector3): this;
    dot(v: Vector3): number;
    applyQuaternion(q: Quaternion): this;
    fromBufferAttribute(attr: Float32BufferAttribute, index: number): this;
    applyMatrix4(matrix: Matrix4): this;
    lengthSq(): number;
    normalize(): this;
    multiplyScalar(s: number): this;
    addScaledVector(v: Vector3, s: number): this;
    crossVectors(a: Vector3, b: Vector3): this;
    project(camera: Camera): this;
  }
  export class Matrix4 {
    elements:number[];
    makeBasis(x:Vector3,y:Vector3,z:Vector3):this;
    transpose():this;
  }
  export class Quaternion {
    set(x:number,y:number,z:number,w:number):this;
    copy(q:Quaternion):this;
    slerp(q:Quaternion,t:number):this;
    setFromAxisAngle(axis:Vector3,angle:number):this;
    setFromRotationMatrix(matrix:Matrix4):this;
  }
  export const ShapeUtils: {triangulateShape(contour: Vector2[], holes: Vector2[][]): number[][]};
  export class Euler {
    x: number;
    y: number;
    z: number;
    constructor(x?: number, y?: number, z?: number);
    set(x: number, y: number, z: number): this;
  }
  export class Plane {
    normal:Vector3;
    constant:number;
    constructor(normal?: Vector3, constant?: number);
  }
  export class Ray {
    origin: Vector3;
    direction: Vector3;
    intersectBox(box:Box3,target:Vector3):Vector3|null;
    intersectPlane(plane: Plane, target: Vector3): Vector3 | null;
  }
  export interface Intersection {
    object: Object3D;
    distance: number;
    point: Vector3;
  }
  export class Raycaster {
    ray: Ray;
    setFromCamera(coords: Vector2, camera: Camera): void;
    intersectObjects(objects: Object3D[], recursive?: boolean): Intersection[];
  }
  export class Color {
    r: number;
    g: number;
    b: number;
    constructor(value?: string | number | Color);
    set(value: string | number | Color): this;
    clone(): Color;
    copy(c: Color): this;
    lerp(c: Color, alpha: number): this;
    getHexString(): string;
    convertSRGBToLinear(): this;
  }
  export class Texture {
    wrapS: number;
    wrapT: number;
    repeat: Vector2;
    colorSpace: string;
    needsUpdate: boolean;
    dispose(): void;
  }
  export class DataTexture extends Texture {
    constructor(data:Uint8Array,width:number,height:number);
    magFilter:number;
    minFilter:number;
    generateMipmaps:boolean;
  }
  export class DepthTexture extends Texture { constructor(width:number,height:number); }
  export class CanvasTexture extends Texture {
    constructor(canvas: HTMLCanvasElement);
  }
  export class Float32BufferAttribute {
    copyArray(array:ArrayLike<number>):this;
    getX(index:number):number;
    getY(index:number):number;
    getZ(index:number):number;
    setXYZ(index:number,x:number,y:number,z:number):this;
    needsUpdate:boolean;
    count: number;
    constructor(array: ArrayLike<number>, itemSize: number);
  }
  export class BufferGeometry {
    boundingBox: Box3 | null;
    getAttribute(name: string): Float32BufferAttribute;
    setAttribute(name: string, attribute: Float32BufferAttribute): this;
    setIndex(index: number[]): this;
    computeBoundingBox(): void;
    computeBoundingSphere(): void;
    computeVertexNormals(): void;
    dispose(): void;
  }
  export class LatheGeometry extends BufferGeometry {
    constructor(points:Vector2[],segments:number);
    toNonIndexed():BufferGeometry;
  }
  export class BoxGeometry extends BufferGeometry {
    constructor(w?: number, h?: number, d?: number);
  }
  export class CylinderGeometry extends BufferGeometry {
    constructor(rt?: number, rb?: number, h?: number, segs?: number);
  }
  export class SphereGeometry extends BufferGeometry {
    constructor(r?: number, ws?: number, hs?: number);
  }
  export class ConeGeometry extends BufferGeometry {
    constructor(r?: number, h?: number, segs?: number);
  }
  export class PlaneGeometry extends BufferGeometry {
    constructor(w?: number, h?: number);
  }
  export class Material {
    onBeforeCompile:(shader:{vertexShader:string;fragmentShader:string;uniforms:Record<string,{value:unknown}>})=>void;
    clippingPlanes:Plane[]|null;
    transparent?: boolean;
    opacity?: number;
    side?: number;
    depthWrite?: boolean;
    needsUpdate?: boolean;
    clone(): Material;
    dispose(): void;
  }
  export class MeshBasicMaterial extends Material {
    color: Color;
    map?: Texture | null;
    constructor(params?: Record<string, unknown>);
  }
  export class MeshStandardMaterial extends Material {
    color: Color;
    map?: Texture | null;
    roughness: number;
    metalness: number;
    emissive: Color;
    emissiveIntensity: number;
    constructor(params?: Record<string, unknown>);
  }
  export class ShadowMaterial extends Material {
    constructor(params?: Record<string, unknown>);
  }
  export class Fog {
    color: Color;
    near: number;
    far: number;
    constructor(color: string | number, near?: number, far?: number);
  }
  export class Object3D {
    matrix: Matrix4;
    updateMatrix(): void;
    parent: Object3D | null;
    quaternion: Quaternion;
    matrixWorld: Matrix4;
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
    getObjectByName(name:string):Object3D|undefined;
    updateMatrixWorld(force?: boolean): void;
    updateWorldMatrix(updateParents: boolean, updateChildren: boolean): void;
    worldToLocal(v: Vector3): Vector3;
    lookAt(x: number, y: number, z: number): void;
  }
  export class Group extends Object3D {}
  export class Scene extends Object3D {
    background: Color | null;
    environment: Texture | null;
    environmentIntensity: number;
    fog: Fog | null;
  }
  export class Camera extends Object3D {}
  export class OrthographicCamera extends Camera {
    constructor(left:number,right:number,top:number,bottom:number,near?:number,far?:number);
  }
  export class PerspectiveCamera extends Camera {
    far:number;
    near:number;
    fov: number;
    aspect: number;
    constructor(fov?: number, aspect?: number, near?: number, far?: number);
    updateProjectionMatrix(): void;
  }
  export class Light extends Object3D {
    color: Color;
    intensity: number;
    castShadow: boolean;
    shadow: {
      autoUpdate:boolean;
      needsUpdate:boolean;
      intensity: number;
      mapSize: { set(w: number, h: number): void };
      camera: { left: number; right: number; top: number; bottom: number; near: number; far: number };
      bias: number;
      normalBias: number;
    };
  }
  export class AmbientLight extends Light {
    constructor(color?: string | number, intensity?: number);
  }
  export class HemisphereLight extends Light {
    groundColor: Color;
    constructor(sky?: string | number, ground?: string | number, intensity?: number);
  }
  export class DirectionalLight extends Light {
    constructor(color?: string | number, intensity?: number);
  }
  export class SpotLight extends Light {
    target: Object3D;
    constructor(color?: string | number, intensity?: number, distance?: number, angle?: number, penumbra?:number, decay?:number);
  }
  export class PointLight extends Light {
    distance: number;
    decay: number;
    constructor(color?: string | number, intensity?: number, distance?: number, decay?: number);
  }
  export class InstancedMesh extends Mesh {
    constructor(geometry:BufferGeometry,material:Material,count:number);
    instanceMatrix:{needsUpdate:boolean};
    instanceColor:{needsUpdate:boolean}|null;
    setMatrixAt(index:number,matrix:Matrix4):void;
    setColorAt(index:number,color:Color):void;
    computeBoundingSphere():void;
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
    expandByScalar(scalar:number):this;
    min: Vector3;
    max: Vector3;
    setFromObject(object: Object3D): this;
    getSize(target: Vector3): Vector3;
    getCenter(target: Vector3): Vector3;
  }
  export class WebGLRenderTarget {
    depthTexture:DepthTexture;
    constructor(width?: number, height?: number, options?: Record<string, unknown>);
    setSize(width: number, height: number): void;
    dispose(): void;
  }
  export class WebGLRenderer {
    localClippingEnabled:boolean;
    domElement: HTMLCanvasElement;
    outputColorSpace: string;
    toneMapping: number;
    toneMappingExposure: number;
    shadowMap: { enabled: boolean; type: number };
    capabilities: { isWebGL2: boolean; maxSamples?: number };
    constructor(params?: Record<string, unknown>);
    setPixelRatio(r: number): void;
    setSize(w: number, h: number, updateStyle?: boolean): void;
    setClearColor(color: string | number, alpha?: number): void;
    render(scene: Scene, camera: Camera): void;
    dispose(): void;
  }
  export class PMREMGenerator {
    constructor(renderer: WebGLRenderer);
    fromScene(scene: Scene, sigma?: number): { texture: Texture; dispose(): void };
    dispose(): void;
  }
  export const SRGBColorSpace: string;
  export const PCFSoftShadowMap: number;
  export const ACESFilmicToneMapping: number;
  export const NoToneMapping: number;
  export const LinearFilter:number;
  export const LinearMipmapLinearFilter:number;
  export const RepeatWrapping: number;
  export const DoubleSide: number;
  export const AdditiveBlending: number;
  export const HalfFloatType: number;
  export const REVISION: string;
  const _default: Record<string, unknown>;
  export default _default;
}

declare module 'three/examples/jsm/environments/RoomEnvironment.js' {
  import type { Scene } from 'three';
  export class RoomEnvironment extends Scene {}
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

declare module 'three/examples/jsm/postprocessing/EffectComposer.js' {
  import type { WebGLRenderer, WebGLRenderTarget } from 'three';
  export class EffectComposer {
    readBuffer:WebGLRenderTarget;
    constructor(renderer: WebGLRenderer, renderTarget?: WebGLRenderTarget);
    addPass(pass: unknown): void;
    setSize(w: number, h: number): void;
    setPixelRatio(r: number): void;
    render(): void;
    dispose(): void;
  }
}

declare module 'three/examples/jsm/postprocessing/RenderPass.js' {
  import type { Camera, Scene } from 'three';
  export class RenderPass {
    constructor(scene: Scene, camera: Camera);
  }
}
declare module 'three/examples/jsm/shaders/BokehShader.js' {
  export const BokehShader:{defines:Record<string,number>};
}

declare module 'three/examples/jsm/postprocessing/ShaderPass.js' {
  import type { Texture } from 'three';
  export class ShaderPass {
    enabled:boolean;
    uniforms:Record<string,{value:number|Texture}>;
    constructor(shader:object,textureID?:string);
  }
}

declare module 'three/examples/jsm/postprocessing/UnrealBloomPass.js' {
  import type { Vector2 } from 'three';
  export class UnrealBloomPass {
    strength: number;
    radius: number;
    threshold: number;
    constructor(resolution: Vector2, strength: number, radius: number, threshold: number);
    setSize(w: number, h: number): void;
  }
}

declare module 'three/examples/jsm/postprocessing/OutputPass.js' {
  export class OutputPass {
    constructor();
  }
}
