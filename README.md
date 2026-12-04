# Voxel Cold Workshop · 体素冷饮工坊

![Voxel Fruit Atlas](fruit-atlas/docs/banner.jpg)

A voxel fruit milkshake simulation platform & open-source 3D fruit library — combining an interactive Three.js cold-drink workbench ([`app/`](app)) with **456 chunky voxel fruit models across 75 families** ([`fruit-atlas/`](fruit-atlas)).

一个体素风格的水果奶昔仿真制作平台与开源 3D 水果素材库：将可交互的 Three.js 冷饮工作台（[`app/`](app)）与 **75 类、456 款体素水果模型及图鉴数据**（[`fruit-atlas/`](fruit-atlas)）整合在同一仓库中。

---

## Repository Structure · 仓库结构

| Folder | Description · 说明 | License · 协议 |
| --- | --- | --- |
| [`app/`](app) | Fruit milkshake simulation workbench (TypeScript + Vite + Three.js, evolved from `little-cold-lab` v0.14.1) · 水果奶昔仿真工作台前端源码 | See [License](#license) |
| [`fruit-atlas/`](fruit-atlas) | **Voxel Fruit Atlas**: 456 GLB models, 456 transparent workbench standees, 456 portrait cards, 76 overview sheets, `catalog.json` & `CATALOG.md` · 456 款开源水果素材库 | [CC BY 4.0](fruit-atlas/LICENSE) |
| [`legacy/coldlab/`](legacy/coldlab) | Archived standalone single-file HTML release & original commit history of `coldlab` · 原 `coldlab` 仓库单文件成品与历史归档 | See [Third-Party Notices](app/THIRD_PARTY_NOTICES.txt) |
| [`.github/workflows/`](.github/workflows/deploy-pages.yml) | GitHub Actions workflow deploying only `app/dist` to GitHub Pages (keeps 560 MB assets out of Pages deploys) · 仅构建并部署网页端到 GitHub Pages | — |

---

## Quick Start · 快速开始

### 1. Run the Milkshake Workbench (`app/`) · 运行工作台

Requires Node.js `>= 22.12.0`:

```bash
cd app
npm install
npm run dev           # Local dev server · 启动本地开发服务
npm run check         # TypeScript type check · 类型检查
npm run build         # Production web build (app/dist) · Web 构建
npm run build:offline # Single-file offline HTML (app/dist-offline/) · 离线单文件构建
```

### 2. Use the Voxel Fruit Models (`fruit-atlas/`) · 使用水果素材

All 456 models are colour-only glTF 2.0 binaries (`.glb`, Y-up, no textures required). See [`fruit-atlas/README.md`](fruit-atlas/README.md) and [`fruit-atlas/CATALOG.md`](fruit-atlas/CATALOG.md) for full specifications and previews.

```js
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
new GLTFLoader().load("fruit-atlas/models/ST-01_florida_brilliance.glb", (gltf) => {
  scene.add(gltf.scene);
});
```

---

## Platform Roadmap · 仿真平台演进方向

- [x] **Workbench v0.14 (`app/`)**: 8-step fruit milkshake simulation flow (whole fruit → wash → trim/slice → prep flesh → load & pour milk → blend → pour → serve) with procedural voxel avocado, strawberry, mango, and soft-serve recipes.
- [x] **Fruit Asset Library (`fruit-atlas/`)**: 75 fruit families, 456 cultivar GLB models, portrait cards, and structured `catalog.json` metadata & colour palettes.
- [ ] **Catalog-Driven Fruit Picker**: Load `fruit-atlas/catalog.json` and `previews/` into the workbench UI so users can browse and combine any of the 456 fruits.
- [ ] **Dynamic GLB Loading & Prep Templates**: Load whole-fruit `.glb` models on demand via `GLTFLoader`, map fruit families to prep animations (berry hulling, stone-fruit pitting, citrus peeling, melon cubing), and mix milkshake liquid colours dynamically from each fruit's palette.
- [ ] **Custom Recipe & Physics Simulation**: Support multi-fruit ratios, ice/milk/yogurt bases, blending viscosity/colour transitions, and shareable recipe cards.

---

## License

This repository separates asset licensing from application code:

- **`fruit-atlas/` (models, renders & catalog data)**: **[Creative Commons Attribution 4.0 International](fruit-atlas/LICENSE)** (CC BY 4.0). Free to copy, modify, and use commercially with attribution:
  > Voxel Fruit Atlas by Furinaaa-Cancan — https://github.com/Furinaaa-Cancan/voxel-cold-workshop — CC BY 4.0
- **`app/` & `legacy/coldlab/`**: Third-party runtime (Three.js r140) is MIT-licensed (see [`app/THIRD_PARTY_NOTICES.txt`](app/THIRD_PARTY_NOTICES.txt)). Application source code license to be finalized by the author.
- Inspiration for the original cold-drink workbench: ICQR Magic Tree (<https://tree.icqr.com>). Independent implementation; no third-party code or assets are reused.
