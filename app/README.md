# Voxel Cold Workshop · App (冷饮奶昔仿真工作台)

基于 Three.js + TypeScript + Vite 的体素冷饮/水果奶昔制作工作台源码（演进自 `little-cold-lab` v0.14.1）。

当前版本包含完整的 8 步水果奶昔制作流水线（原果 → 清洗 → 去蒂/切开 → 整理果肉 → 投料加奶 → 搅打 → 倒杯 → 成品），内置牛油果、草莓、芒果奶昔与香草、巧克力冰淇淋，后续将接入 [`../fruit-atlas/`](../fruit-atlas/) 的 75 类、456 款水果品种模型与目录数据。

## 本地开发与构建

需要 Node.js 22.12 或更新版本：

```bash
npm install
npm run dev           # 启动本地开发服务器
npm run check         # TypeScript 类型检查
npm run build         # 构建 Web 生产产物到 dist/（用于 GitHub Pages）
npm run build:offline # 生成单文件离线 HTML 到 dist-offline/coldlab-offline.html
```

## 目录说明

- `src/`：工作台 3D 场景（`world.ts`）、工位流水线（`workbench.ts`）、配方与步骤（`recipes.ts`）、清洗与动画（`wash.ts`、`motion.ts`）、应用主控（`app.ts`）及收尾变形（`outro.ts`、`qr.ts`）。
- `template.html` / `index.html`：离线模板与 Vite 开发入口。
- `scripts/build-offline.mjs`：生成单文件离线 HTML 并同步 `index.html`。
- `vendor/three.r140.min.js`：离线单文件打包使用的 Three.js r140（MIT 协议，见 [`THIRD_PARTY_NOTICES.txt`](THIRD_PARTY_NOTICES.txt)）。
