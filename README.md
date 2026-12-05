# COOL CORNER · Voxel Cold Workshop (体素冷饮工坊)

[![Live Demo](https://img.shields.io/badge/▶_Live_Demo-GitHub_Pages-4d6b5a?style=for-the-badge)](https://furinaaa-cancan.github.io/voxel-cold-workshop/)
[![Assets: 456 GLB](https://img.shields.io/badge/3D_Fruit_Models-456_GLB_(CC_BY_4.0)-d97a7e?style=for-the-badge)](fruit-atlas/CATALOG.md)
[![Blender PBR Props](https://img.shields.io/badge/Kitchen_Assets-17_Blender_GLB-e2c49a?style=for-the-badge)](app/scripts/build-blender-assets.py)
[![App License: MIT](https://img.shields.io/badge/App_Code-MIT-5b7868?style=for-the-badge)](app/LICENSE)

![Voxel Fruit Atlas — 456 Voxel Fruits](fruit-atlas/docs/banner.jpg)

**An Overcooked-style 3D fruit milkshake kitchen game & interactive 3D atlas powered by 456 open-source voxel fruit GLB models across 75 botanical families and 17 Blender-crafted architectural & kitchen PBR assets.**

Run the sunlit corner cold-drink shop **COOL CORNER**: grab any of **456 real fruit cultivars** from your 4 kitchen crates, wash at the auto-rinse sink, dice on 3 chopping boards, toss ingredients parabolically across the aisle into 2 autonomous blenders, pour into cups, and serve combo orders down the pass before the timer ticks out — or explore and download all 456 3D fruit GLB models in the built-in **Studio 3D Turntable Inspector**.

基于 **75 大类、456 款开源体素水果 GLB 模型** 与 **17 套 Blender PBR 建筑/厨电模型** 打造的「胡闹厨房」风 3D 水果奶昔冷饮店互动平台：支持键盘/点击全自由走位与抛物线投料、双搅拌机并行打奶昔、连击出餐评分、白昼/黄金黄昏双光影切换，以及内置的 456 水果 3D 转盘图鉴与 GLB 一键下载。

---

## Highlights · 核心特性

- **Overcooked-Style 3D Kitchen Gameplay (`app/src/game/`)** — Full chef movement (`WASD`/Arrows + `Shift` dash), BFS obstacle pathfinding for click-to-move, `Space` interact/grab/pour/serve, `E` chop & toggle blenders, `Q`/Right-click parabolic throwing directly into blenders, auto-rinse sink, overblend alarm & recovery, and both **Rush Shift (营业狂潮)** and **Free Kitchen (自由厨房)** modes.
- **COOL CORNER Architectural Pavilion & Studio IBL (`app/src/scene/`)** — 17 custom Blender 5.2 beveled PBR `.glb` assets (curved-corner cream plaster pavilion, thin cantilevered eaves with blush fascia, fluted blonde-oak cabinetry, apothecary glass dispensers, sculpted chef, patio umbrellas, street trees, vintage bicycle, lampposts, potted monstera) lit with Three.js `RoomEnvironment` PMREM reflections and Day / Golden Dusk mood toggle.
- **456-Fruit 3D Turntable Atlas (`app/src/scene/fruitPreview.ts`)** — Search and filter all 75 botanical families / 456 cultivars with lightweight WebP thumbnails (0.8 MB total), drag-to-inspect any fruit in a live studio-lit 3D GLB viewer, stock any fruit straight onto the 4 kitchen crates, or download the standalone CC BY 4.0 `.glb` model directly.
- **Dynamic Flavor & Color Simulation (`app/src/simulation/`)** — Pure, zero-DOM TypeScript simulation engine computing multi-fruit milkshake color ramps, 5-axis sensory flavor stats, and lossless compact recipe URL codecs.
- **Procedural Web Audio Foley (`app/src/audio/`)** — Zero-asset synthesized water rinse, knife slice, ice clink, harmonic blender motor, warning beep, trash thud, and combo serve arpeggios.
- **Blender + Tripo CLI 3D Pipeline (`app/scripts/`)** — Reproducible headless Blender 5.2 asset generator (`npm run blender:assets`) plus optional Tripo CLI hero-prop AI upgrade workflow (`npm run tripo:assets`).

---

## Controls · 操作方式

| Input | Action |
| --- | --- |
| `W A S D` / `↑ ↓ ← →` | Move chef around the kitchen |
| `Shift` | Speed dash burst |
| `Space` / Left-click station | Grab, place, pour base/cup, serve at pass (clicking a station auto-routes with BFS) |
| `E` | Chop on board / Start or stop blender |
| `Q` / Right-click | Parabolic throw held fruit across the aisle (lands straight into open blenders!) |
| `456 水果` button | Open 456-Fruit 3D Turntable Inspector & customize the 4 kitchen crates |

---

## Repository Layout · 仓库结构

| Path | What's Inside | License |
| --- | --- | --- |
| [`app/`](app) | **COOL CORNER Web Platform** — TypeScript + Vite + Three.js 3D kitchen game, 3D fruit inspector, 17 Blender GLBs, 456 WebP thumbnails, and 15 unit tests | [MIT](app/LICENSE) |
| [`fruit-atlas/`](fruit-atlas) | **Voxel Fruit Atlas** — 456 GLB models (`models/`), 456 workbench standees, 456 portrait cards, 76 family sheets, `catalog.json` & `CATALOG.md` | [CC BY 4.0](fruit-atlas/LICENSE) |
| [`legacy/coldlab/`](legacy/coldlab) | Original standalone single-file HTML `coldlab` release and preserved commit history | See [Third-Party Notices](app/THIRD_PARTY_NOTICES.txt) |
| [`.github/workflows/deploy-pages.yml`](.github/workflows/deploy-pages.yml) | Sparse-checkout CI that type-checks, runs unit tests, builds `app/`, bundles all 456 `fruit-atlas/models/*.glb` (~107 MB), and deploys to GitHub Pages | — |

```text
app/
├── scripts/
│   ├── prepare-atlas.mjs        # Builds catalog-index.json + 456 WebP thumbnails
│   ├── build-blender-assets.py  # Generates all 17 COOL CORNER architectural & kitchen GLBs in Blender
│   └── tripo-upgrade.mjs        # Optional Tripo CLI pipeline to upgrade hero props
└── src/
    ├── game/                    # Overcooked kitchen simulation (BFS, throw physics, blenders, orders) + tests
    ├── scene/                   # KitchenScene (RoomEnvironment PBR + 17 GLBs) & FruitInspectorViewer (3D turntable)
    ├── simulation/              # Pure TS multi-fruit color & flavor engine + URL codec + tests
    ├── catalog/                 # 456-fruit search & lazy GLTFLoader with bounding-box normalization
    ├── audio/                   # Procedural Web Audio foley synthesizer
    └── main.ts                  # Editorial UI, title showcase, HUD, and 456-fruit 3D atlas modal
```

---

## Quick Start · 本地开发

Requires **Node.js `>= 22.12.0`**:

```bash
cd app
npm install
npm run dev     # Starts Vite dev server & streams ../fruit-atlas/models/*.glb on demand
```

Run checks, unit tests, and production build:

```bash
npm run check   # TypeScript strict type-check
npm test        # 15 Node native unit tests (kitchen sim, orders, flavor simulation, URL codec)
npm run build   # Production bundle -> app/dist
```

Asset generation scripts:

```bash
npm run prepare:atlas   # Regenerate catalog-index.json & 456 WebP thumbnails from fruit-atlas/
npm run blender:assets  # Rebuild all 17 COOL CORNER architectural & kitchen GLBs via local Blender
npm run tripo:assets    # Optional: upgrade hero props using authenticated Tripo CLI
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
