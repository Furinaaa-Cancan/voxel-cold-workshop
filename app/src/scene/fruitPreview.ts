import * as THREE from 'three';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { loadNormalizedFruitModel } from '../catalog/atlas.js';

/**
 * Lightweight interactive 3D studio turntable for inspecting any of the
 * 456 CC BY 4.0 voxel fruit GLB models right inside the Atlas modal.
 */
export class FruitInspectorViewer {
  private host: HTMLElement;
  private renderer: THREE.WebGLRenderer;
  private scene: THREE.Scene;
  private camera: THREE.PerspectiveCamera;
  private pedestal: THREE.Group;
  private currentModel: THREE.Group | null = null;
  private loadToken = 0;
  private raf = 0;
  private rotY = 0.4;
  private dragging = false;
  private lastX = 0;

  constructor(host: HTMLElement) {
    this.host = host;
    this.renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.08;
    this.host.appendChild(this.renderer.domElement);

    this.scene = new THREE.Scene();
    const pmrem = new THREE.PMREMGenerator(this.renderer);
    this.scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
    this.scene.environmentIntensity = 0.55;
    pmrem.dispose();

    this.camera = new THREE.PerspectiveCamera(28, 1, 0.1, 40);
    this.camera.position.set(0, 1.35, 3.35);
    this.camera.lookAt(0, 0.55, 0);

    this.scene.add(new THREE.AmbientLight('#fffcf5', 0.5));
    const key = new THREE.DirectionalLight('#fff6e5', 1.15);
    key.position.set(-3, 5, 4);
    this.scene.add(key);

    this.pedestal = new THREE.Group();
    const base = new THREE.Mesh(
      new THREE.CylinderGeometry(0.65, 0.72, 0.12, 32),
      new THREE.MeshStandardMaterial({ color: '#f4ece0', roughness: 0.55 }),
    );
    base.position.set(0, -0.06, 0);
    this.pedestal.add(base);
    this.scene.add(this.pedestal);

    host.addEventListener('pointerdown', (e) => {
      this.dragging = true;
      this.lastX = e.clientX;
      host.setPointerCapture(e.pointerId);
    });
    host.addEventListener('pointermove', (e) => {
      if (!this.dragging) return;
      this.rotY += (e.clientX - this.lastX) * 0.014;
      this.lastX = e.clientX;
    });
    const end = () => {
      this.dragging = false;
    };
    host.addEventListener('pointerup', end);
    host.addEventListener('pointercancel', end);

    this.resize();
    this.loop();
  }

  async showFruit(fruitId: string): Promise<void> {
    const token = ++this.loadToken;
    const model = await loadNormalizedFruitModel(fruitId);
    if (token !== this.loadToken) return;
    if (this.currentModel) {
      this.pedestal.remove(this.currentModel);
      this.currentModel = null;
    }
    if (model) {
      model.scale.setScalar(1.22);
      this.pedestal.add(model);
      this.currentModel = model;
    }
  }

  resize(): void {
    const r = this.host.getBoundingClientRect();
    const w = Math.max(120, Math.floor(r.width));
    const h = Math.max(120, Math.floor(r.height));
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(w, h, false);
  }

  private loop = (): void => {
    this.raf = requestAnimationFrame(this.loop);
    if (!this.dragging) this.rotY += 0.008;
    this.pedestal.rotation.y = this.rotY;
    this.renderer.render(this.scene, this.camera);
  };

  dispose(): void {
    cancelAnimationFrame(this.raf);
    this.renderer.dispose();
  }
}
