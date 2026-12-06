<p align="center">
  <img src="docs/logo-banner.svg" alt="COOL Corner — Voxel Cold Workshop" width="100%" />
</p>

<p align="center">
  <a href="https://furinaaa-cancan.github.io/voxel-cold-workshop/"><img src="https://img.shields.io/badge/▶_Play_Live-COOL_Corner-4a3846?style=for-the-badge&logoColor=white" alt="Play Live" /></a>
  <a href="fruit-atlas/CATALOG.md"><img src="https://img.shields.io/badge/Botanical_Atlas-456_Voxel_Fruits-c97a74?style=for-the-badge" alt="456 Voxel Fruits" /></a>
  <a href="#copyright-non-commercial--anti-plagiarism-notice"><img src="https://img.shields.io/badge/License-Non--Commercial_·_No_Plagiarism-2e4236?style=for-the-badge" alt="Non-Commercial · No Plagiarism" /></a>
</p>

<p align="center">
  <em>A golden-hour 3D voxel street-corner café where unhurried cold-drink craftsmanship is bound automatically into a 4-page keepsake zine you can flip through and share.</em>
</p>

---

## Overview

**COOL Corner (Voxel Cold Workshop)** is an interactive 3D cozy barista & living street-corner stroll experience built with Three.js and TypeScript—zero timers, zero fail states, pure unhurried joy. Set at 17:45 on a sunlit-to-amber neighborhood corner, you step behind a curved-glass voxel counter stocked with **456 real fruit cultivars across 75 botanical families**—rinse, slice, blend, pour, and step outside to pet the resident café cat, startle street sparrows, sit on a fountain-side park bench sipping your drink, or slide the sun gently into blue-hour twilight.

Every step of your making process is quietly photographed in 3D and bound inside the **Craft Process Zine Studio**: a 4-page archival booklet (*Cover*, *Botanical Specimens & Flavor Radar*, *Making-Of 35mm Contact Sheet*, and *QR Colophon*) exportable as a single-page or full vertical editorial zine PNG, complete with a **scannable QR code & URL** that lets anyone replay your exact recipe in 3D.

> **Play directly in your browser:** https://furinaaa-cancan.github.io/voxel-cold-workshop/

---

## Crafted Highlights

### Golden-Hour Sunset Cinema & Unified Fine-Voxel World
- **Exposed-Face Voxel Architecture (`app/src/scene/voxelEngine.ts`)** — Hand-tuned spatial palettes and face-culled voxel lattices unifying the curved bronze-mullioned storefront, fluted oak bar, terrazzo flooring, rooftop lavender planters, and surrounding street block with the 456 voxel fruit models.
- **HDR Post-Processing Pipeline (`app/src/scene/kitchenScene.ts`)** — Real `EffectComposer + RenderPass + UnrealBloomPass + OutputPass` rendering a multi-band painted dusk sky dome, setting sun halo, slanting god rays, warm interior pendant glow, and dusk-lit neighborhood windows (with a Daylight toggle inside Settings).
- **Living Street-Corner Neighborhood (`app/src/scene/voxelStreet.ts`, `livingWorld.ts`)** — Walk freely beyond the café door across limestone sidewalks, pink-parasol patios, zebra crosswalks, and a pocket park plaza with a tiered voxel fountain, swaying street trees, strolling neighbors, seated café guests, and solid `WorldCollider` geometry.

### Cozy Barista Craft & Three Camera Perspectives
- **Tactile Unhurried Workflow (`app/src/game/kitchenSim.ts`)** — Zero countdowns, zero pressure: open `12 × 7` boutique bar with universal indoor/outdoor click-to-walk, smooth `WASD` steering & curb-hopping jump physics, parabolic fruit tossing (`Q` / Right-Click) with live 3D trajectory preview, dual blenders, auto-rinse sink, and cozy bench sitting & sipping.
- **Seamless 3-Mode Free Camera (`V`)** — Switch effortlessly between **360° Isometric Orbit**, **3rd-Person Chase**, and **1st-Person Barista View** (with handheld viewmodel), plus distraction-free **Photo Mode (`P`)**.
- **456-Fruit 3D Turntable Atlas (`app/src/scene/fruitPreview.ts`)** — Browse all 75 botanical families and 456 cultivars via lightweight WebP thumbnails, spin any fruit in a live studio-lit 3D inspector, and stock any cultivar onto the 4 kitchen crates.

### Shareable 4-Page Craft Process Zine & Living Trophy Shelf
- **Automatic Making-Of Booklet (`app/src/ui/craftBooklet.ts`)** — Silently captures candid 3D snapshots as you harvest, rinse, slice, blend, and pour, then binds them into an interactive 4-page archival zine across 4 curated paper stocks (*Archival Cream*, *Botanical Sage*, *Dusk Rose*, *Midnight Espresso*), exportable as single spreads or a full vertical editorial zine PNG with an embedded scannable QR code + lossless URL recipe codec.
- **Window-Bar Trophy Gallery** — Every drink you serve is saved locally and displayed as a live 3D voxel cup lining the sunlit oak window counter.
- **Procedural Lo-Fi Soundscape (`app/src/audio/synth.ts`)** — Zero-sample Web Audio foley (water rinse, knife chops, ice clinks, blender harmonics) paired with gentle Rhodes chords that filter softly as you step outdoors.

---

## Controls

| Input | Action |
| --- | --- |
| `W A S D` / `↑ ↓ ← →` | Stroll around the café & street corner (camera-relative) |
| Drag mouse / Scroll | 360° orbit & zoom camera |
| `Space` / Click station | Grab, rinse, place, pour, or serve at a station — or **Jump** when strolling freely |
| `J` / `C` | Jump anytime (with coyote-time & curb-hopping physics) |
| `E` | Chop fruit / Start or stop blender |
| Hold & release `Q` / Right-click | Aim parabolic arc & toss fruit into a counter or blender |
| `Shift` | Quick dash |
| `V` | Cycle camera (Isometric → 3rd Person → 1st Person) |
| `P` | Toggle pure Photo Mode |
| `Esc` | Open / close Settings |

---

## Project Architecture

```text
.
├── docs/
│   └── logo-banner.svg          # Bespoke COOL Corner golden-hour brand banner
├── app/                         # COOL Corner Web Application (All Rights Reserved · Non-Commercial)
│   ├── public/logo-mark.svg     # Standalone Voxel Arch & Coupe brand emblem
│   └── src/
│       ├── scene/               # Voxel engine, architecture, street block, botanicals, living NPCs, HDR sunset camera
│       ├── game/                # Cozy barista & rush simulation, BFS pathfinding, throw physics, solid WorldColliders
│       ├── simulation/          # Pure TypeScript multi-fruit color, flavor & lossless URL recipe engine
│       ├── ui/                  # 900×1240 Creation Postcard Studio & local trophy gallery
│       ├── catalog/             # 456-fruit search index & lazy GLTFLoader normalization
│       ├── audio/               # Procedural Web Audio foley & Lo-Fi Rhodes ambience
│       └── main.ts              # Minimalist UI, Settings sheet, and input orchestration
├── fruit-atlas/                 # 456 Voxel Fruit GLB models, thumbnails & botanical metadata
└── .github/workflows/           # Automated type-check, unit test, build & GitHub Pages deployment
```

---

## Local Development

Requires **Node.js `>= 22.12.0`**:

```bash
cd app
npm install
npm run dev      # Start local Vite dev server (streams ../fruit-atlas/models/*.glb on demand)
```

Verify types, unit tests, and production bundle:

```bash
npm run check    # TypeScript strict type-check
npm test         # 16 unit tests (kitchen workflow, colliders, flavor simulation, URL codec)
npm run build    # Production build -> app/dist
```

---

## Copyright, Non-Commercial & Anti-Plagiarism Notice

> **Important — Please Read Before Cloning or Referencing This Repository**

**COOL Corner (Voxel Cold Workshop)** is published on GitHub for **open viewing, personal enjoyment, and non-commercial technical learning only**.

- **No Commercial Use**: Any commercial use, monetization, paid distribution, ad-supported hosting, client delivery, or commercial derivative of the **COOL Corner** application (`app/`), its 3D voxel architecture & street-corner design, visual direction, logo/brand identity, UI/UX, or Creation Postcard Studio is **strictly prohibited** without prior written authorization from the author.
- **No Plagiarism, Reskinning, or Misrepresentation**: Copying, cloning, reskinning, rebranding, re-uploading, or presenting this project, its source code, scene composition, gameplay presentation, or visual design as your own original work (including in portfolios, academic submissions, competitions, game jams, or storefronts) is **strictly prohibited**.
- **Attribution Required**: Screenshots, video showcases, and exported Creation Postcards shared for non-commercial purposes must retain clear credit to **COOL Corner by Furinaaa-Cancan**.

### License Summary

| Scope | Terms |
| --- | --- |
| **Game Application, Code, 3D Scenes, UI & Brand (`app/`, `docs/`)** | **All Rights Reserved — Source-Available, Non-Commercial Only** (see [`app/LICENSE`](app/LICENSE)). Strictly no plagiarism and no commercial use. |
| **Botanical Fruit Dataset (`fruit-atlas/`)** | Originally curated as standalone voxel fruit references (see [`fruit-atlas/LICENSE`](fruit-atlas/LICENSE)). Any non-commercial reference must include full attribution and must never be plagiarized or claimed as original authorship. |

For collaboration or licensing inquiries, please reach out via GitHub: [@Furinaaa-Cancan](https://github.com/Furinaaa-Cancan).

---

<p align="center">
  <sub>Crafted with care by <strong>Furinaaa-Cancan</strong> · Original concept & independent implementation.</sub>
</p>
