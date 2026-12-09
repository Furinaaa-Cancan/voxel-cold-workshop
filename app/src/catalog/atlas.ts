import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import type { AtlasIndex, FruitEntry, FruitFamily } from '../types.js';

const loader = new GLTFLoader();
const modelCache = new Map<string, Promise<THREE.Group | null>>();

let cachedIndex: AtlasIndex | null = null;

export async function loadAtlasIndex(): Promise<AtlasIndex> {
  if (cachedIndex) return cachedIndex;
  const resp = await fetch('./atlas/catalog-index.json');
  if (!resp.ok) {
    throw new Error(`Failed to load fruit atlas index (${resp.status})`);
  }
  cachedIndex = (await resp.json()) as AtlasIndex;
  return cachedIndex;
}

export function thumbUrl(fruitId: string): string {
  return `./atlas/thumbs/${fruitId}.webp`;
}

export function modelUrl(fruitId: string): string {
  return `./atlas/models/${fruitId}.glb`;
}

/**
 * Loads a voxel fruit GLB on demand, normalizes its bounding box so it rests
 * squarely on y = 0 centered at (0, 0), and scales its largest dimension to 1 unit.
 */
export function loadNormalizedFruitModel(fruitId: string): Promise<THREE.Group | null> {
  const existing = modelCache.get(fruitId);
  if (existing) {
    return existing.then((proto) => (proto ? cloneWithFreshMaterials(proto) : null));
  }

  const promise = new Promise<THREE.Group | null>((resolve) => {
    loader.load(
      modelUrl(fruitId),
      (gltf) => {
        const root = new THREE.Group();
        const raw = gltf.scene;
        raw.updateMatrixWorld(true);

        const box = new THREE.Box3().setFromObject(raw);
        const size = new THREE.Vector3();
        const center = new THREE.Vector3();
        box.getSize(size);
        box.getCenter(center);

        const maxDim = Math.max(size.x, size.y, size.z, 0.001);
        const scale = 1 / maxDim;

        raw.position.set(-center.x * scale, -box.min.y * scale, -center.z * scale);
        raw.scale.setScalar(scale);

        raw.traverse((obj) => {
          if ((obj as THREE.Mesh).isMesh) {
            const mesh = obj as THREE.Mesh;
            mesh.castShadow = true;
            mesh.receiveShadow = true;
            const mat = mesh.material;
            if (Array.isArray(mat)) {
              mesh.material = mat.map((m) => normalizeMaterial(m));
            } else if (mat) {
              mesh.material = normalizeMaterial(mat);
            }
          }
        });

        root.add(raw);
        resolve(root);
      },
      undefined,
      () => resolve(null),
    );
  });

  modelCache.set(fruitId, promise);
  void promise.then(model => {
    if (!model && modelCache.get(fruitId) === promise) modelCache.delete(fruitId);
  });
  return promise.then((proto) => (proto ? cloneWithFreshMaterials(proto) : null));
}

function normalizeMaterial(mat: THREE.Material): THREE.Material {
  const cloned = mat.clone();
  if ('roughness' in cloned) {
    (cloned as THREE.MeshStandardMaterial).roughness = 0.86;
    (cloned as THREE.MeshStandardMaterial).metalness = 0.02;
  }
  return cloned;
}

function cloneWithFreshMaterials(source: THREE.Group): THREE.Group {
  const clone = source.clone(true);
  clone.traverse((obj) => {
    if ((obj as THREE.Mesh).isMesh) {
      const mesh = obj as THREE.Mesh;
      if (Array.isArray(mesh.material)) {
        mesh.material = mesh.material.map((m) => m.clone());
      } else if (mesh.material) {
        mesh.material = mesh.material.clone();
      }
      mesh.userData.baseColors = collectBaseColors(mesh.material);
    }
  });
  return clone;
}

function collectBaseColors(mat: THREE.Material | THREE.Material[]): THREE.Color[] {
  const list = Array.isArray(mat) ? mat : [mat];
  return list.map((m) => {
    const std = m as THREE.MeshStandardMaterial;
    return std.color ? std.color.clone() : new THREE.Color(0xffffff);
  });
}

export function searchFruits(
  atlas: AtlasIndex,
  query: string,
  familyFilter: string,
): FruitEntry[] {
  const q = query.trim().toLowerCase();
  const famMap = new Map<string, FruitFamily>();
  for (const g of atlas.groups) famMap.set(g.id, g);

  return atlas.fruits.filter((fruit) => {
    if (familyFilter !== 'all' && fruit.family !== familyFilter) return false;
    if (!q) return true;
    const fam = famMap.get(fruit.family);
    return (
      fruit.id.toLowerCase().includes(q) ||
      fruit.name.toLowerCase().includes(q) ||
      fruit.note.toLowerCase().includes(q) ||
      (fam ? fam.en.toLowerCase().includes(q) || fam.zh.toLowerCase().includes(q) || fam.scientific.toLowerCase().includes(q) : false)
    );
  });
}
