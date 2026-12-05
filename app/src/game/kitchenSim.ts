import {
  BASE_LIQUIDS,
  simulateMix,
} from '../simulation/engine.ts';
import type {
  AtlasIndex,
  BaseLiquidId,
  FruitSelection,
  MixConfig,
  SimulationResult,
  TextureSummary,
} from '../types.ts';

export type TileKind =
  | 'floor'
  | 'counter'
  | 'crate'
  | 'sink'
  | 'chop'
  | 'dispenser'
  | 'blender'
  | 'cups'
  | 'pass'
  | 'trash';

export type HoldItem =
  | { kind: 'whole_fruit'; fruitId: string; rinsed: boolean; chopProgress: number }
  | { kind: 'chopped_fruit'; fruitId: string; rinsed: boolean }
  | { kind: 'base_pitcher'; baseId: BaseLiquidId }
  | { kind: 'cup_empty' }
  | {
      kind: 'cup_filled';
      config: MixConfig;
      sim: SimulationResult;
      rinsedBonus: boolean;
      overblended: boolean;
    };

export interface BlenderState {
  fruits: FruitSelection[];
  base: BaseLiquidId | null;
  rinsedCount: number;
  blendProgress: number; // 0..120 (>100 = overblended)
  running: boolean;
  overblended: boolean;
}

export interface KitchenTile {
  x: number;
  z: number;
  kind: TileKind;
  crateSlot?: number; // 0..3 for 'crate'
  baseId?: BaseLiquidId; // for 'dispenser'
  item: HoldItem | null;
  blender?: BlenderState;
  rinseTimer?: number;
}

export interface KitchenOrder {
  id: string;
  fruitIds: string[]; // 1..2 required fruit IDs (from stocked crates!)
  base: BaseLiquidId;
  texture: TextureSummary['key'];
  timeLeft: number;
  maxTime: number;
  reward: number;
}

export interface KitchenEvent {
  type:
    | 'pickup'
    | 'place'
    | 'chop'
    | 'chop_done'
    | 'rinse_done'
    | 'blend_start'
    | 'blend_stop'
    | 'blend_warn'
    | 'pour_cup'
    | 'serve_ok'
    | 'serve_miss'
    | 'order_expired'
    | 'trash'
    | 'dash';
  x: number;
  z: number;
  color?: string;
  score?: number;
  combo?: number;
  label?: string;
}

export interface ChefState {
  x: number;
  z: number;
  vx: number;
  vz: number;
  facing: number; // radians, 0 = +Z, PI/2 = +X
  holding: HoldItem | null;
  dashTimer: number;
  dashCooldown: number;
  walkCycle: number;
  choppingTileKey: string | null;
  targetTile: { x: number; z: number; interactOnArrive: boolean } | null;
}

export interface KitchenGameState {
  width: number;
  height: number;
  mode: 'rush' | 'free';
  tiles: KitchenTile[];
  crateFruits: [string, string, string, string];
  chef: ChefState;
  orders: KitchenOrder[];
  score: number;
  coins: number;
  combo: number;
  servedCount: number;
  shiftTimeLeft: number; // seconds in rush mode
  shiftDuration: number;
  shiftOver: boolean;
  lastServed: {
    sim: SimulationResult;
    score: number;
    matched: boolean;
    rank: 'S' | 'A' | 'B' | 'C';
  } | null;
  unlockedFamilies: string[];
  events: KitchenEvent[];
}

export const GRID_W = 11;
export const GRID_H = 8;

const DEFAULT_CRATES: [string, string, string, string] = [
  'ST-01_florida_brilliance',
  'MG-01_tommy_atkins',
  'AV-01_hass',
  'BB-05_pink_lemonade',
];

export const DISPENSER_CYCLE: BaseLiquidId[] = ['milk', 'oat', 'yogurt', 'coconut', 'ice'];

function emptyBlender(): BlenderState {
  return {
    fruits: [],
    base: null,
    rinsedCount: 0,
    blendProgress: 0,
    running: false,
    overblended: false,
  };
}

export function buildKitchenLayout(crateFruits: [string, string, string, string]): KitchenTile[] {
  const tiles: KitchenTile[] = [];
  for (let z = 0; z < GRID_H; z++) {
    for (let x = 0; x < GRID_W; x++) {
      let kind: TileKind = 'floor';
      let crateSlot: number | undefined;
      let baseId: BaseLiquidId | undefined;
      let blender: BlenderState | undefined;

      // Perimeter counters around an open runnable kitchen
      if (z === 0) {
        if (x === 1) { kind = 'crate'; crateSlot = 0; }
        else if (x === 2) { kind = 'crate'; crateSlot = 1; }
        else if (x === 3) { kind = 'crate'; crateSlot = 2; }
        else if (x === 4) { kind = 'crate'; crateSlot = 3; }
        else if (x === 6) { kind = 'sink'; }
        else if (x === 8) { kind = 'dispenser'; baseId = 'milk'; }
        else if (x === 9) { kind = 'dispenser'; baseId = 'coconut'; }
        else kind = 'counter';
      } else if (z === GRID_H - 1) {
        if (x === 2 || x === 3) kind = 'chop';
        else if (x === 5) kind = 'cups';
        else if (x === 7 || x === 8) kind = 'pass';
        else if (x === 9) kind = 'trash';
        else kind = 'counter';
      } else if (x === 0) {
        if (z === 2 || z === 4) {
          kind = 'blender';
          blender = emptyBlender();
        } else {
          kind = 'counter';
        }
      } else if (x === GRID_W - 1) {
        if (z === 3) { kind = 'dispenser'; baseId = 'yogurt'; }
        else if (z === 4) { kind = 'dispenser'; baseId = 'ice'; }
        else kind = 'counter';
      } else if ((x === 4 || x === 5 || x === 6) && z === 3) {
        // Central island: chop + staging counters so chef loops freely like Overcooked!
        kind = x === 5 ? 'chop' : 'counter';
      }

      tiles.push({ x, z, kind, crateSlot, baseId, item: null, blender, rinseTimer: 0 });
    }
  }
  void crateFruits;
  return tiles;
}

export function getTile(state: KitchenGameState, x: number, z: number): KitchenTile | null {
  if (x < 0 || z < 0 || x >= state.width || z >= state.height) return null;
  return state.tiles[z * state.width + x] ?? null;
}

export function createKitchenGame(
  atlas: AtlasIndex,
  mode: 'rush' | 'free' = 'rush',
  customCrates?: [string, string, string, string],
  unlockedFamilies: string[] = [],
): KitchenGameState {
  const validIds = new Set(atlas.fruits.map((f) => f.id));
  const crates: [string, string, string, string] = [0, 1, 2, 3].map((i) => {
    const pick = customCrates?.[i] ?? DEFAULT_CRATES[i];
    return validIds.has(pick) ? pick : atlas.fruits[i % atlas.fruits.length].id;
  }) as [string, string, string, string];

  const state: KitchenGameState = {
    width: GRID_W,
    height: GRID_H,
    mode,
    tiles: buildKitchenLayout(crates),
    crateFruits: crates,
    chef: {
      x: 5.5,
      z: 5.2,
      vx: 0,
      vz: 0,
      facing: Math.PI,
      holding: null,
      dashTimer: 0,
      dashCooldown: 0,
      walkCycle: 0,
      choppingTileKey: null,
      targetTile: null,
    },
    orders: [],
    score: 0,
    coins: 0,
    combo: 0,
    servedCount: 0,
    shiftTimeLeft: 180,
    shiftDuration: 180,
    shiftOver: false,
    lastServed: null,
    unlockedFamilies: [...unlockedFamilies],
    events: [],
  };

  if (mode === 'rush') {
    state.orders.push(spawnKitchenOrder(state, 1, Math.random));
    state.orders.push(spawnKitchenOrder(state, 2, Math.random));
  }
  return state;
}

export function spawnKitchenOrder(
  state: KitchenGameState,
  seq: number,
  rng: () => number = Math.random,
): KitchenOrder {
  const count = seq >= 3 && rng() < 0.5 ? 2 : 1;
  const picks: string[] = [];
  const pool = [...state.crateFruits];
  while (picks.length < count && pool.length > 0) {
    const idx = Math.floor(rng() * pool.length);
    picks.push(pool.splice(idx, 1)[0]);
  }
  const bases: BaseLiquidId[] = ['milk', 'coconut', 'yogurt', 'ice'];
  const base = bases[Math.floor(rng() * bases.length)];
  const textures: TextureSummary['key'][] = ['chunky', 'velvety', 'frothy'];
  const texture = textures[Math.floor(rng() * textures.length)];
  const maxTime = count === 2 ? 78 : 62;

  return {
    id: `ko-${seq}-${Math.floor(rng() * 9999)}`,
    fruitIds: picks,
    base,
    texture,
    timeLeft: maxTime,
    maxTime,
    reward: count === 2 ? 85 : 55,
  };
}

export function getFacingTile(state: KitchenGameState): KitchenTile | null {
  const { x, z, facing } = state.chef;
  const fx = x + Math.sin(facing) * 0.85;
  const fz = z + Math.cos(facing) * 0.85;
  const tx = Math.floor(fx);
  const tz = Math.floor(fz);
  const direct = getTile(state, tx, tz);
  if (direct && direct.kind !== 'floor') return direct;

  // Fallback: check slightly farther forward so corner grabs feel generous
  const tx2 = Math.floor(x + Math.sin(facing) * 1.15);
  const tz2 = Math.floor(z + Math.cos(facing) * 1.15);
  const far = getTile(state, tx2, tz2);
  if (far && far.kind !== 'floor') return far;

  return null;
}

function isWalkable(state: KitchenGameState, wx: number, wz: number): boolean {
  const radius = 0.28;
  const checks = [
    [wx - radius, wz - radius],
    [wx + radius, wz - radius],
    [wx - radius, wz + radius],
    [wx + radius, wz + radius],
  ];
  for (const [cx, cz] of checks) {
    const t = getTile(state, Math.floor(cx), Math.floor(cz));
    if (!t || t.kind !== 'floor') return false;
  }
  return true;
}

export function blenderTextureKey(progress: number): TextureSummary['key'] {
  if (progress < 38) return 'chunky';
  if (progress < 78) return 'velvety';
  return 'frothy';
}

export function buildBlenderMixConfig(b: BlenderState): MixConfig {
  const blend = Math.max(20, Math.min(100, Math.round(20 + Math.min(100, b.blendProgress) * 0.8)));
  return {
    fruits: b.fruits.map((f) => ({ ...f })),
    base: b.base ?? 'milk',
    ice: b.base === 'ice' ? 75 : 25,
    blend,
  };
}

export function triggerDash(state: KitchenGameState): void {
  if (state.shiftOver) return;
  if (state.chef.dashCooldown <= 0) {
    state.chef.dashTimer = 0.18;
    state.chef.dashCooldown = 0.55;
    state.events.push({ type: 'dash', x: state.chef.x, z: state.chef.z });
  }
}

/**
 * Primary Spacebar / Click interaction: Pick up, Place, Add to Blender, Fill Cup, Serve, or Trash.
 */
export function interactPrimary(state: KitchenGameState, atlas: AtlasIndex, explicitTile?: KitchenTile): void {
  if (state.shiftOver) return;
  const tile = explicitTile ?? getFacingTile(state);
  if (!tile) return;

  const chef = state.chef;
  const holding = chef.holding;

  // 1. TRASH BIN
  if (tile.kind === 'trash') {
    if (holding) {
      chef.holding = null;
      state.events.push({ type: 'trash', x: tile.x + 0.5, z: tile.z + 0.5 });
    }
    return;
  }

  // 2. FRUIT CRATE
  if (tile.kind === 'crate' && tile.crateSlot !== undefined) {
    if (!holding) {
      const fruitId = state.crateFruits[tile.crateSlot];
      chef.holding = { kind: 'whole_fruit', fruitId, rinsed: false, chopProgress: 0 };
      state.events.push({ type: 'pickup', x: tile.x + 0.5, z: tile.z + 0.5 });
    }
    return;
  }

  // 3. CUP STACK
  if (tile.kind === 'cups') {
    if (!holding) {
      chef.holding = { kind: 'cup_empty' };
      state.events.push({ type: 'pickup', x: tile.x + 0.5, z: tile.z + 0.5 });
    }
    return;
  }

  // 4. BASE LIQUID DISPENSER
  if (tile.kind === 'dispenser' && tile.baseId) {
    if (!holding) {
      chef.holding = { kind: 'base_pitcher', baseId: tile.baseId };
      state.events.push({ type: 'pickup', x: tile.x + 0.5, z: tile.z + 0.5 });
    } else if (holding.kind === 'base_pitcher') {
      // Return pitcher or switch base
      if (holding.baseId === tile.baseId) {
        chef.holding = null;
        state.events.push({ type: 'place', x: tile.x + 0.5, z: tile.z + 0.5 });
      } else {
        chef.holding = { kind: 'base_pitcher', baseId: tile.baseId };
        state.events.push({ type: 'pickup', x: tile.x + 0.5, z: tile.z + 0.5 });
      }
    }
    return;
  }

  // 5. BLENDER STATION
  if (tile.kind === 'blender' && tile.blender) {
    const b = tile.blender;

    // A) Holding chopped fruit -> drop into blender (up to 3 fruits!)
    if (holding && holding.kind === 'chopped_fruit' && !b.running && b.blendProgress === 0) {
      if (b.fruits.length < 3) {
        const existing = b.fruits.find((f) => f.id === holding.fruitId);
        if (existing) existing.parts = Math.min(3, existing.parts + 1);
        else b.fruits.push({ id: holding.fruitId, parts: 1 });
        if (holding.rinsed) b.rinsedCount += 1;
        chef.holding = null;
        state.events.push({ type: 'place', x: tile.x + 0.5, z: tile.z + 0.5 });
      }
      return;
    }

    // B) Holding base pitcher -> pour base into blender
    if (holding && holding.kind === 'base_pitcher' && !b.running) {
      b.base = holding.baseId;
      chef.holding = null;
      state.events.push({
        type: 'place',
        x: tile.x + 0.5,
        z: tile.z + 0.5,
        color: BASE_LIQUIDS[holding.baseId].color,
      });
      return;
    }

    // C) Holding empty cup + blender has blended smoothie (>=15%) -> POUR INTO CUP!
    if (holding && holding.kind === 'cup_empty' && b.fruits.length > 0 && b.blendProgress >= 15) {
      b.running = false;
      const mixCfg = buildBlenderMixConfig(b);
      const sim = simulateMix(atlas, mixCfg);
      const rinsedBonus = b.rinsedCount > 0;
      chef.holding = {
        kind: 'cup_filled',
        config: mixCfg,
        sim,
        rinsedBonus,
        overblended: b.overblended,
      };
      // Reset blender jar ready for next mix!
      tile.blender = emptyBlender();
      state.events.push({
        type: 'pour_cup',
        x: tile.x + 0.5,
        z: tile.z + 0.5,
        color: sim.colors[1],
      });
      return;
    }

    // D) Empty hands + blender has fruits ready -> toggle blending on/off!
    if (!holding && b.fruits.length > 0) {
      toggleBlender(state, tile);
      return;
    }
    return;
  }

  // 6. SERVING PASS
  if (tile.kind === 'pass') {
    if (holding && holding.kind === 'cup_filled') {
      serveCup(state, atlas, holding, tile);
      chef.holding = null;
    }
    return;
  }

  // 7. SINK / CHOP / COUNTER: standard Overcooked pick-up / put-down / swap!
  if (tile.kind === 'sink' || tile.kind === 'chop' || tile.kind === 'counter') {
    if (holding && !tile.item) {
      // Sink only accepts whole fruits
      if (tile.kind === 'sink' && holding.kind !== 'whole_fruit') return;
      tile.item = holding;
      tile.rinseTimer = 0;
      chef.holding = null;
      state.events.push({ type: 'place', x: tile.x + 0.5, z: tile.z + 0.5 });
    } else if (!holding && tile.item) {
      chef.holding = tile.item;
      tile.item = null;
      tile.rinseTimer = 0;
      state.events.push({ type: 'pickup', x: tile.x + 0.5, z: tile.z + 0.5 });
    } else if (holding && tile.item) {
      // Convenient swap on counters!
      if (tile.kind === 'sink' && holding.kind !== 'whole_fruit') return;
      const tmp = tile.item;
      tile.item = holding;
      chef.holding = tmp;
      tile.rinseTimer = 0;
      state.events.push({ type: 'place', x: tile.x + 0.5, z: tile.z + 0.5 });
    }
  }
}

export function toggleBlender(state: KitchenGameState, tile: KitchenTile): void {
  const b = tile.blender;
  if (!b || b.fruits.length === 0) return;
  b.running = !b.running;
  state.events.push({
    type: b.running ? 'blend_start' : 'blend_stop',
    x: tile.x + 0.5,
    z: tile.z + 0.5,
  });
}

/**
 * Secondary E-key / Action interaction: Chop fruit on chopping board, OR start/stop blender!
 */
export function interactAction(state: KitchenGameState, atlas: AtlasIndex, explicitTile?: KitchenTile): void {
  if (state.shiftOver) return;
  const tile = explicitTile ?? getFacingTile(state);
  if (!tile) return;

  if (tile.kind === 'chop' && tile.item && tile.item.kind === 'whole_fruit') {
    const fruit = atlas.fruits.find((f) => f.id === tile.item!.kind && false) ??
      atlas.fruits.find((f) => f.id === (tile.item as { fruitId: string }).fruitId);
    tile.item.chopProgress = Math.min(100, tile.item.chopProgress + 34);
    state.events.push({
      type: 'chop',
      x: tile.x + 0.5,
      z: tile.z + 0.5,
      color: fruit?.flesh[0] ?? '#e8a87c',
    });
    if (tile.item.chopProgress >= 100) {
      tile.item = {
        kind: 'chopped_fruit',
        fruitId: tile.item.fruitId,
        rinsed: tile.item.rinsed,
      };
      state.events.push({
        type: 'chop_done',
        x: tile.x + 0.5,
        z: tile.z + 0.5,
        color: fruit?.flesh[0] ?? '#e8a87c',
      });
    }
    return;
  }

  if (tile.kind === 'blender' && tile.blender) {
    if (tile.blender.fruits.length > 0) {
      toggleBlender(state, tile);
    }
  }
}

function serveCup(
  state: KitchenGameState,
  atlas: AtlasIndex,
  cup: Extract<HoldItem, { kind: 'cup_filled' }>,
  tile: KitchenTile,
): void {
  // Unlock every fruit family used in this cup!
  for (const rf of cup.sim.resolvedFruits) {
    if (!state.unlockedFamilies.includes(rf.family.id)) {
      state.unlockedFamilies.push(rf.family.id);
    }
  }

  state.servedCount += 1;

  if (state.mode === 'free') {
    const basePts = cup.overblended ? 62 : 88 + (cup.rinsedBonus ? 12 : 0);
    const rank = basePts >= 92 ? 'S' : basePts >= 80 ? 'A' : 'B';
    state.score += basePts;
    state.coins += Math.round(basePts * 0.5);
    state.combo += 1;
    state.lastServed = { sim: cup.sim, score: basePts, matched: true, rank };
    state.events.push({
      type: 'serve_ok',
      x: tile.x + 0.5,
      z: tile.z + 0.5,
      color: cup.sim.colors[1],
      score: basePts,
      combo: state.combo,
      label: `${rank} · +${basePts}`,
    });
    return;
  }

  // Rush Mode: find the best matching active order!
  const cupFruitSet = new Set(cup.config.fruits.map((f) => f.id));
  let bestIdx = -1;
  let bestMatch = -1;

  state.orders.forEach((ord, idx) => {
    const allFruitsMatch = ord.fruitIds.every((id) => cupFruitSet.has(id));
    if (!allFruitsMatch) return;
    let score = 60;
    if (ord.base === cup.config.base) score += 20;
    if (ord.texture === cup.sim.texture.key) score += 20;
    if (score > bestMatch) {
      bestMatch = score;
      bestIdx = idx;
    }
  });

  if (bestIdx >= 0) {
    const ord = state.orders[bestIdx];
    state.orders.splice(bestIdx, 1);

    let quality = bestMatch;
    if (cup.rinsedBonus) quality = Math.min(100, quality + 8);
    if (cup.overblended) quality = Math.max(40, quality - 28);

    const rank: 'S' | 'A' | 'B' | 'C' =
      quality >= 92 ? 'S' : quality >= 78 ? 'A' : quality >= 60 ? 'B' : 'C';

    state.combo = rank === 'S' || rank === 'A' ? state.combo + 1 : 0;
    const mult = 1 + Math.min(3, state.combo) * 0.25;
    const pts = Math.round(ord.reward * (quality / 100) * mult);
    const coins = Math.round(pts * 0.6);

    state.score += pts;
    state.coins += coins;
    state.lastServed = { sim: cup.sim, score: pts, matched: true, rank };
    state.events.push({
      type: 'serve_ok',
      x: tile.x + 0.5,
      z: tile.z + 0.5,
      color: cup.sim.colors[1],
      score: pts,
      combo: state.combo,
      label: `${rank} +${pts}`,
    });

    // Immediately queue a fresh order!
    state.orders.push(spawnKitchenOrder(state, state.servedCount + state.orders.length + 1));
  } else {
    // Wrong order served -> breaks combo, tiny consolation points
    state.combo = 0;
    state.lastServed = { sim: cup.sim, score: 0, matched: false, rank: 'C' };
    state.events.push({
      type: 'serve_miss',
      x: tile.x + 0.5,
      z: tile.z + 0.5,
      label: 'WRONG ORDER',
    });
  }
  void atlas;
}

export function setCrateFruit(state: KitchenGameState, slot: number, fruitId: string): void {
  if (slot < 0 || slot > 3) return;
  state.crateFruits[slot] = fruitId;
}

/**
 * Main fixed/variable simulation tick. Handles chef movement, click-to-move autopilot,
 * automatic sink rinsing, autonomous blender spinning + overflow alarms, and rush timers!
 */
export function stepKitchen(
  state: KitchenGameState,
  atlas: AtlasIndex,
  dt: number,
  input: { moveX: number; moveZ: number; holdingChop: boolean },
): void {
  if (state.shiftOver) return;
  const clampedDt = Math.min(0.05, Math.max(0, dt));
  const chef = state.chef;

  // 1. Movement (Keyboard overrides click-to-move waypoint)
  let mx = input.moveX;
  let mz = input.moveZ;
  if (Math.abs(mx) > 0.05 || Math.abs(mz) > 0.05) {
    chef.targetTile = null;
  } else if (chef.targetTile) {
    // Compute nearest walkable spot next to clicked station
    const tx = chef.targetTile.x + 0.5;
    const tz = chef.targetTile.z + 0.5;
    const dx = tx - chef.x;
    const dz = tz - chef.z;
    const dist = Math.hypot(dx, dz);
    if (dist <= 1.12) {
      chef.facing = Math.atan2(dx, dz);
      const clicked = getTile(state, chef.targetTile.x, chef.targetTile.z);
      const shouldInteract = chef.targetTile.interactOnArrive;
      chef.targetTile = null;
      if (shouldInteract && clicked) {
        // Smart auto-action on click!
        if (clicked.kind === 'chop' && !chef.holding && clicked.item?.kind === 'whole_fruit') {
          interactAction(state, atlas, clicked);
        } else if (
          clicked.kind === 'blender' &&
          !chef.holding &&
          clicked.blender &&
          clicked.blender.fruits.length > 0
        ) {
          interactAction(state, atlas, clicked);
        } else {
          interactPrimary(state, atlas, clicked);
        }
      }
    } else {
      mx = dx / dist;
      mz = dz / dist;
    }
  }

  if (chef.dashCooldown > 0) chef.dashCooldown = Math.max(0, chef.dashCooldown - clampedDt);
  if (chef.dashTimer > 0) chef.dashTimer = Math.max(0, chef.dashTimer - clampedDt);

  const len = Math.hypot(mx, mz);
  const speed = chef.dashTimer > 0 ? 9.6 : 4.9;
  if (len > 0.01) {
    const nx = mx / len;
    const nz = mz / len;
    chef.vx = nx * speed;
    chef.vz = nz * speed;
    chef.facing = Math.atan2(nx, nz);
    chef.walkCycle += clampedDt * (chef.dashTimer > 0 ? 18 : 11);

    // Axis-separated smooth wall sliding!
    const nextX = chef.x + chef.vx * clampedDt;
    if (isWalkable(state, nextX, chef.z)) chef.x = nextX;
    const nextZ = chef.z + chef.vz * clampedDt;
    if (isWalkable(state, chef.x, nextZ)) chef.z = nextZ;
  } else {
    chef.vx = 0;
    chef.vz = 0;
  }

  // 2. Continuous hold-to-chop on facing chopping board
  if (input.holdingChop) {
    const facing = getFacingTile(state);
    if (facing && facing.kind === 'chop' && facing.item?.kind === 'whole_fruit') {
      const whole = facing.item;
      const prev = Math.floor(whole.chopProgress / 34);
      whole.chopProgress = Math.min(100, whole.chopProgress + clampedDt * 88);
      const next = Math.floor(whole.chopProgress / 34);
      chef.choppingTileKey = `${facing.x},${facing.z}`;
      if (next > prev) {
        const fruit = atlas.fruits.find((f) => f.id === whole.fruitId);
        state.events.push({
          type: 'chop',
          x: facing.x + 0.5,
          z: facing.z + 0.5,
          color: fruit?.flesh[0] ?? '#e8a87c',
        });
      }
      if (whole.chopProgress >= 100) {
        const fruit = atlas.fruits.find((f) => f.id === whole.fruitId);
        facing.item = {
          kind: 'chopped_fruit',
          fruitId: whole.fruitId,
          rinsed: whole.rinsed,
        };
        chef.choppingTileKey = null;
        state.events.push({
          type: 'chop_done',
          x: facing.x + 0.5,
          z: facing.z + 0.5,
          color: fruit?.flesh[0] ?? '#e8a87c',
        });
      }
    } else {
      chef.choppingTileKey = null;
    }
  } else {
    chef.choppingTileKey = null;
  }

  // 3. Autonomous stations: Sink auto-rinse & Blenders spinning independently!
  for (const tile of state.tiles) {
    if (tile.kind === 'sink' && tile.item?.kind === 'whole_fruit' && !tile.item.rinsed) {
      tile.rinseTimer = (tile.rinseTimer ?? 0) + clampedDt;
      if (tile.rinseTimer >= 1.35) {
        tile.item.rinsed = true;
        tile.rinseTimer = 1.35;
        state.events.push({ type: 'rinse_done', x: tile.x + 0.5, z: tile.z + 0.5 });
      }
    }

    if (tile.kind === 'blender' && tile.blender && tile.blender.running) {
      const b = tile.blender;
      const prev = b.blendProgress;
      b.blendProgress = Math.min(125, b.blendProgress + clampedDt * 24);
      if (b.blendProgress >= 102 && !b.overblended) {
        b.overblended = true;
      }
      // Periodic warning beep once above 92%
      if (prev < 92 && b.blendProgress >= 92) {
        state.events.push({ type: 'blend_warn', x: tile.x + 0.5, z: tile.z + 0.5 });
      }
      if (b.blendProgress >= 125) {
        b.running = false;
      }
    }
  }

  // 4. Rush Mode Timers & Order Spawning
  if (state.mode === 'rush') {
    state.shiftTimeLeft = Math.max(0, state.shiftTimeLeft - clampedDt);
    if (state.shiftTimeLeft <= 0) {
      state.shiftOver = true;
      return;
    }

    for (let i = state.orders.length - 1; i >= 0; i--) {
      state.orders[i].timeLeft -= clampedDt;
      if (state.orders[i].timeLeft <= 0) {
        state.orders.splice(i, 1);
        state.combo = 0;
        state.events.push({ type: 'order_expired', x: 7.5, z: 7.5 });
      }
    }

    // Keep 2–3 orders flowing
    const desired = state.shiftTimeLeft < 130 ? 3 : 2;
    if (state.orders.length < desired) {
      state.orders.push(spawnKitchenOrder(state, state.servedCount + state.orders.length + 1));
    }
  }
}
