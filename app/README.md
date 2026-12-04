# Voxel Cold Workshop · Web App (`app/`)

Interactive 3D voxel fruit milkshake simulation lab built with **TypeScript + Vite + Three.js**, powered by the 456 open-source fruit GLB models in [`../fruit-atlas/`](../fruit-atlas).

## Commands

```bash
npm install
npm run dev           # Local Vite dev server (serves ../fruit-atlas/models/*.glb directly)
npm run check         # TypeScript strict type-check
npm test              # Unit tests for simulation engine, flavor math & URL codec
npm run build         # Production build -> dist/
npm run prepare:atlas # Regenerate public/atlas/catalog-index.json & WebP thumbnails
```

## Module Map

- `src/catalog/atlas.ts` — 456-fruit search, WebP thumbnail URLs, and cached `GLTFLoader` with automatic bounding-box grounding.
- `src/simulation/engine.ts` — Pure simulation logic (multi-fruit color blending, 5 liquid bases, ice & blend texture, flavor scores, URL recipe codec) covered by `src/simulation/engine.test.ts`.
- `src/scene/labWorld.ts` — `MilkshakeLabWorld` extending the instanced voxel workbench to stage live GLB fruit models, multi-fruit chunks, ice cubes, dynamic blender vortexes, custom serving shelf cups, PNG snapshots, and scannable recipe QR PNGs.
- `src/audio/synth.ts` — Zero-asset Web Audio foley synthesizer (water rinse, knife chop, blender motor, liquid pour, serve chime).
- `src/i18n/translations.ts` — Bilingual English / Chinese strings (`EN` / `中文`).
- `src/engine/` — Handcrafted instanced voxel workbench geometry, wash physics, camera choreography, and voxel QR morphing core.

## License

Application source code is licensed under [MIT](LICENSE). See [`THIRD_PARTY_NOTICES.txt`](THIRD_PARTY_NOTICES.txt) for bundled library notices.
