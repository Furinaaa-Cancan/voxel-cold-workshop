# Voxel Cold Workshop · 体素冷饮工坊

[![Live Demo](https://img.shields.io/badge/▶_Live_Demo-GitHub_Pages-4d6b5a?style=for-the-badge)](https://furinaaa-cancan.github.io/voxel-cold-workshop/)
[![Assets: 456 GLB](https://img.shields.io/badge/3D_Fruit_Models-456_GLB_(CC_BY_4.0)-d97a7e?style=for-the-badge)](fruit-atlas/CATALOG.md)
[![App License: MIT](https://img.shields.io/badge/App_Code-MIT-e7b353?style=for-the-badge)](app/LICENSE)

![Voxel Fruit Atlas — 456 Voxel Fruits](fruit-atlas/docs/banner.jpg)

**An interactive 3D voxel fruit milkshake simulation lab powered by 456 free, open-source voxel fruit GLB models across 75 botanical families.**

Pick **1–3 real fruit cultivars** (from Florida Brilliance strawberries and Hass avocados to Kan Yao durian and Moon & Stars watermelon), choose a liquid base, dial in ice & blend texture, watch real 3D GLB fruits get rinsed, diced, vortex-blended into a dynamically mixed voxel milkshake, and morph your finished cup into a **scannable 3D voxel QR recipe card** that replays your exact creation anywhere.

一个基于 **75 类、456 款开源体素水果 GLB 模型**打造的 3D 水果奶昔仿真制作实验室：自由混搭 1–3 种水果、切换乳基底与冰块/搅打细腻度、实时计算风味与配色、支持 360° 环视与手动搅拌工位、程序化 Web Audio 音效，并可将成品一键变形为可扫码复现配方的 3D 体素二维码。

---

## Highlights · 核心特性

- **456 Real Cultivars On Demand (`fruit-atlas/`)** — Browse and search 75 fruit families with lightweight WebP thumbnails (0.8 MB total) and lazy-loaded glTF 2.0 `.glb` models (colour-only PBR, no external textures).
- **Dynamic Multi-Fruit Simulation (`app/src/simulation/`)** — Pure, zero-DOM TypeScript simulation engine computing 4-stop milkshake color ramps, 5 sensory flavor metrics (Sweet / Tart / Creamy / Fresh / Exotic), texture tiers (*Chunky → Velvety → Frothy*), and lossless URL recipe encoding (`?f=...&b=...&i=...&t=...`).
- **Tactile 3D Voxel Workbench (`app/src/scene/`)** — Combines live Three.js `GLTFLoader` fruit staging with instanced voxel washing, slicing, ice cubes, spinning blender vortex, liquid pouring, a 4-slot serving shelf, and a 6-step **Manual Blender Safety Mode**.
- **Procedural Web Audio Foley (`app/src/audio/`)** — Zero-asset synthesized water rinse, knife chop, harmonic blender motor, pour bubbling, and serve chime.
- **Bilingual EN / 中文 UI & Shareable 3D QR** — Instant English/Chinese switching, PNG workbench snapshot, and a 3D voxel QR morph encoding your exact recipe URL.

---

## Repository Layout · 仓库结构

| Path | What's Inside | License |
| --- | --- | --- |
| [`app/`](app) | **Voxel Cold Workshop Web App** — modular TypeScript + Vite + Three.js simulation platform, unit tests, and 456 WebP thumbnails | [MIT](app/LICENSE) |
| [`fruit-atlas/`](fruit-atlas) | **Voxel Fruit Atlas** — 456 GLB models (`models/`), 456 workbench standees, 456 portrait cards, 76 family sheets, `catalog.json` & `CATALOG.md` | [CC BY 4.0](fruit-atlas/LICENSE) |
| [`legacy/coldlab/`](legacy/coldlab) | Original standalone single-file HTML `coldlab` release and preserved commit history | See [Third-Party Notices](app/THIRD_PARTY_NOTICES.txt) |
| [`.github/workflows/deploy-pages.yml`](.github/workflows/deploy-pages.yml) | Sparse-checkout CI that tests, builds `app/`, bundles `fruit-atlas/models/*.glb` (~107 MB), and deploys to GitHub Pages | — |

```text
app/src/
├── catalog/      # 456-fruit search + on-demand GLTFLoader with bounding-box normalization
├── simulation/   # Pure TS color mixing, flavor & texture model, URL codec + unit tests
├── scene/        # MilkshakeLabWorld bridging real GLB fruits with the instanced voxel bench
├── audio/        # Procedural Web Audio foley synthesizer
├── i18n/         # English / Chinese bilingual strings
├── engine/       # Instanced voxel workbench geometry, wash, motion, QR morph core
└── main.ts       # Studio UI controller
```

---

## Quick Start · 本地开发

Requires **Node.js `>= 22.12.0`**:

```bash
cd app
npm install
npm run dev     # Starts Vite dev server & streams ../fruit-atlas/models/*.glb on demand
```

Run checks & unit tests:

```bash
npm run check   # TypeScript strict type-check
npm test        # Node native unit tests for the simulation engine & URL codec
npm run build   # Production bundle -> app/dist
```

If you update `fruit-atlas/catalog.json` or previews, regenerate the web index & WebP thumbnails with:

```bash
npm run prepare:atlas
```

---

## Using the 456 Free 3D Fruit Models · 单独复用开源水果模型

Every fruit in [`fruit-atlas/models/`](fruit-atlas/models) is a standalone colour-only glTF 2.0 binary (`.glb`, Y-up, 17–583 KB, median 153 KB) ready for Three.js, Godot 4, or Blender. See [`fruit-atlas/README.md`](fruit-atlas/README.md) and [`fruit-atlas/CATALOG.md`](fruit-atlas/CATALOG.md).

```js
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';

new GLTFLoader().load('fruit-atlas/models/ST-01_florida_brilliance.glb', (gltf) => {
  scene.add(gltf.scene);
});
```

---

## License · 开源协议

- **Application Source Code (`app/`)**: **[MIT License](app/LICENSE)**
- **3D Fruit Models, Renders & Catalog Data (`fruit-atlas/`)**: **[CC BY 4.0](fruit-atlas/LICENSE)** — free for commercial & non-commercial use with attribution:
  > Voxel Fruit Atlas by Furinaaa-Cancan — https://github.com/Furinaaa-Cancan/voxel-cold-workshop — CC BY 4.0
- Inspiration for the original cold-drink workbench: ICQR Magic Tree (<https://tree.icqr.com>). Independent implementation; no third-party code or assets are reused.
