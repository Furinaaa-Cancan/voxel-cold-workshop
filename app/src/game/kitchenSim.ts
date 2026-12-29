import { advanceGait, WALK_SPEED, type Gait } from './gait.ts';
import { portionAmount, type Piece, type CutBoard } from './fruitCuts.ts';
import {
  BASE_LIQUIDS,
  describeTexture,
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
  | { kind: 'whole_fruit'; fruitId: string; rinsed: boolean }
  | { kind: 'chopped_fruit'; pieces: Piece[] }
  | { kind: 'base_pitcher'; baseId: BaseLiquidId }
  | { kind: 'cup_empty' }
  | {
      kind: 'cup_filled';
      fill?:number;
      config: MixConfig;
      sim: SimulationResult;
      rinsedBonus: boolean;
      overblended: boolean;
    };

export interface BlenderState {
  pieces: Piece[];
  fruits: FruitSelection[];
  base: BaseLiquidId | null;
  basePour?: {id:BaseLiquidId; amount:number};
  rinsedCount: number;
  blendProgress: number; // 0..125 (>102 = overblended)
  running: boolean;
  overblended: boolean;
}

export interface KitchenTile {
  x: number;
  z: number;
  kind: TileKind;
  crateSlot?: number;
  baseId?: BaseLiquidId;
  item: HoldItem | null;
  blender?: BlenderState;
  board?: CutBoard;
  rinseTimer?: number;
  popTimer?: number; // visual bounce timer when item placed/modified
}

export interface FlyingProjectile {
  id: string;
  item: HoldItem;
  startX: number;
  startZ: number;
  targetX: number;
  targetZ: number;
  landTileX: number;
  landTileZ: number;
  elapsed: number;
  duration: number;
}

export interface ServedConveyorCup {
  id: string;
  x: number;
  z: number;
  item: Extract<HoldItem, { kind: 'cup_filled' }>;
  progress: number; // 0..1 sliding out
}

export interface KitchenOrder {
  id: string;
  fruitIds: string[];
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
    | 'throw'
    | 'land'
    | 'chop'
    | 'open_board'
    | 'rinse_done'
    | 'blend_start'
    | 'blend_stop'
    | 'blend_warn'
    | 'pour_cup'
    | 'serve_ok'
    | 'serve_miss'
    | 'order_expired'
    | 'trash'
    | 'dash'
    | 'jump'
    | 'chef_land'
    | 'footstep'
    | 'hint';
  x: number;
  z: number;
  color?: string;
  score?: number;
  combo?: number;
  label?: string;
  shake?: number;
}

export interface ChefState {
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  facing: number;
  grounded: boolean;
  coyoteTimer: number;
  jumpBuffer: number;
  landSquash: number;
  turnBank: number;
  holding: HoldItem | null;
  dashTimer: number;
  dashCooldown: number;
  gait: Gait | null;
  actionBounce: number;
  path: WalkPoint[];
  interactGoal: WalkPoint | null;
  seated: {
    wx: number;
    wz: number;
    seatY: number;
    facing: number;
    standX: number;
    standZ: number;
    sipPhase: number;
  } | null;
}

export interface KitchenGameState {
  width: number;
  height: number;
  mode: 'rush' | 'free';
  tiles: KitchenTile[];
  crateFruits: [string, string, string, string];
  chef: ChefState;
  projectiles: FlyingProjectile[];
  servedCups: ServedConveyorCup[];
  orders: KitchenOrder[];
  score: number;
  coins: number;
  combo: number;
  servedCount: number;
  shiftTimeLeft: number;
  shiftDuration: number;
  shiftOver: boolean;
  lastServed: {
    config: MixConfig;
    sim: SimulationResult;
    score: number;
    matched: boolean;
    rank: 'S' | 'A' | 'B' | 'C';
  } | null;
  unlockedFamilies: string[];
  events: KitchenEvent[];
}

export const GRID_W = 12;
export const GRID_H = 7;
export const MAX_FRAME_TIME = 0.125; // discard long stalls, never replay a background tab

const DEFAULT_CRATES: [string, string, string, string] = [
  'ST-01_florida_brilliance',
  'MG-01_tommy_atkins',
  'AV-01_hass',
  'BB-05_pink_lemonade',
];

function emptyBlender(): BlenderState {
  return {
    pieces: [],
    fruits: [],
    base: null,
    rinsedCount: 0,
    blendProgress: 0,
    running: false,
    overblended: false,
  };
}

/**
 * Redesigned COOL CORNER 12x7 Open Boutique Bar Layout:
 * - Back Wall (z=0): 4 Fruit Crates (1..4) | Rinse Sink (5) | Counter (6) | 4 Liquid Dispensers (7..10) | Trash (11)
 * - Center Split Island (z=3): 2 Chopping Boards (2,3) | Counter (4) | OPEN AISLE (5) | 2 Hero Blenders (6,7) | Cups (8)
 * - Front Open Customer Pass (z=6): Open Corner View (0..3) | Counter (4) | 3-Tile Pass Conveyor (5..7) | Counter (8) | Open Seating (9..11)
 */
export function buildKitchenLayout(): KitchenTile[] {
  const tiles: KitchenTile[] = [];
  for (let z = 0; z < GRID_H; z++) {
    for (let x = 0; x < GRID_W; x++) {
      let kind: TileKind = 'floor';
      let crateSlot: number | undefined;
      let baseId: BaseLiquidId | undefined;
      let blender: BlenderState | undefined;

      if (z === 0) {
        if (x === 1) { kind = 'crate'; crateSlot = 0; }
        else if (x === 2) { kind = 'crate'; crateSlot = 1; }
        else if (x === 3) { kind = 'crate'; crateSlot = 2; }
        else if (x === 4) { kind = 'crate'; crateSlot = 3; }
        else if (x === 5) { kind = 'sink'; }
        else if (x === 7) { kind = 'dispenser'; baseId = 'milk'; }
        else if (x === 8) { kind = 'dispenser'; baseId = 'coconut'; }
        else if (x === 9) { kind = 'dispenser'; baseId = 'yogurt'; }
        else if (x === 10) { kind = 'dispenser'; baseId = 'ice'; }
        else if (x === 11) { kind = 'trash'; }
        else kind = 'counter';
      } else if (z === 3) {
        if (x === 2 || x === 3) kind = 'chop';
        else if (x === 4) kind = 'counter';
        else if (x === 6 || x === 7) {
          kind = 'blender';
          blender = emptyBlender();
        } else if (x === 8) {
          kind = 'cups';
        }
      } else if (z === GRID_H - 1) {
        if (x === 4 || x === 8) kind = 'counter';
        else if (x === 5 || x === 6 || x === 7) kind = 'pass';
      }

      tiles.push({ x, z, kind, crateSlot, baseId, item: null, blender, rinseTimer: 0, popTimer: 0 });
    }
  }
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
    tiles: buildKitchenLayout(),
    crateFruits: crates,
    chef: {
      x: 5.5,
      y: 0,
      z: 4.8,
      vx: 0,
      vy: 0,
      vz: 0,
      facing: Math.PI,
      grounded: true,
      coyoteTimer: 0.11,
      jumpBuffer: 0,
      landSquash: 0,
      turnBank: 0,
      holding: null,
      dashTimer: 0,
      dashCooldown: 0,
      gait: null,
      actionBounce: 0,
      path: [],
      interactGoal: null,
      seated: null,
    },
    projectiles: [],
    servedCups: [],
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

type WalkPoint = { x: number; z: number };
const NEIGHBORS = [[0, 1], [0, -1], [1, 0], [-1, 0]];

function clearSegment(state: KitchenGameState, from: WalkPoint, to: WalkPoint): boolean {
  const dx = to.x - from.x, dz = to.z - from.z;
  const steps = Math.ceil(Math.hypot(dx, dz) / 0.2);
  for (let i = 1; i <= steps; i++) {
    if (!isWalkable(state, from.x + dx * i / steps, from.z + dz * i / steps)) return false;
  }
  return true;
}

// Use the same footprint on both sides of the entrance. A straight outdoor
// target can be behind the serving counter, a glass wall or a café table.
function walkTo(state: KitchenGameState, goals: WalkPoint[], station: KitchenTile | null): void {
  const chef = state.chef;
  chef.path = [];
  chef.interactGoal = null;
  const targets = goals.filter(p => isWalkable(state, p.x, p.z));
  if (!targets.length) return;
  if (chef.seated) standUpFromBench(state);
  const distance = (p: WalkPoint) => Math.hypot(p.x - chef.x, p.z - chef.z);
  targets.sort((a, b) => distance(a) - distance(b));
  const start = {x: chef.x, z: chef.z};
  const queue = [start];
  const parent = new Map<WalkPoint, WalkPoint>();
  const seen = new Set<string>([`${Math.floor(start.x)},${Math.floor(start.z)}`]);
  for (let i = 0; i < queue.length; i++) {
    const point = queue[i];
    const goal = targets.find(t =>
      (i === 0 || Math.hypot(t.x - point.x, t.z - point.z) <= 1.5) && clearSegment(state, point, t));
    if (goal) {
      // Only keep bends. Test every shortcut with the same collision footprint.
      const path = [goal];
      let cursor = point;
      while (cursor !== start) {
        const prev = parent.get(cursor)!;
        if (!clearSegment(state, prev, path[0])) path.unshift(cursor);
        cursor = prev;
      }
      chef.path = path;
      chef.interactGoal = station ? {x: station.x, z: station.z} : null;
      return;
    }

    for (const [dx, dz] of NEIGHBORS) {
      const x = Math.floor(point.x) + dx, z = Math.floor(point.z) + dz;
      const key = `${x},${z}`;
      if (seen.has(key)) continue;
      const next = { x: x + 0.5, z: z + 0.5 };
      // isWalkable also bounds the search to the playable street block.
      if (!clearSegment(state, point, next)) continue;
      seen.add(key);
      parent.set(next, point);
      queue.push(next);
    }
  }
}

export function commandChefToTile(state: KitchenGameState, gx: number, gz: number): void {
  const tile = getTile(state, gx, gz);
  if (!tile) return;
  if (tile.kind === 'floor') {
    walkTo(state, [{x: gx + 0.5, z: gz + 0.5}], null);
    return;
  }
  const goals = NEIGHBORS
    .map(([dx, dz]) => ({x: gx + dx, z: gz + dz}))
    .filter(p => getTile(state, p.x, p.z)?.kind === 'floor')
    .map(p => ({x: p.x + 0.5, z: p.z + 0.5}));
  walkTo(state, goals, tile);
}

export function commandChefToWorldPoint(state: KitchenGameState, wx: number, wz: number): void {
  const ix = Math.floor(wx + state.width / 2);
  const iz = Math.floor(wz + state.height / 2);
  if (getTile(state, ix, iz)) {
    commandChefToTile(state, ix, iz);
    return;
  }
  const x = Math.max(-17.8, Math.min(14.8, wx)) + state.width / 2;
  const z = Math.max(-8.2, Math.min(18.2, wz)) + state.height / 2;
  // A tap on clear ground next to a bollard can still overlap it by a few
  // centimetres. Allow a small adjustment, never a jump across a barrier.
  let goals = [{ x, z }];
  for (const offset of [0.1, 0.2, 0.3]) {
    if (goals.some(p => isWalkable(state, p.x, p.z))) break;
    goals = NEIGHBORS.map(([dx, dz]) => ({x: x + dx * offset, z: z + dz * offset}));
  }
  walkTo(state, goals, null);
}

export function getFacingTile(state: KitchenGameState): KitchenTile | null {
  const { x, z, facing } = state.chef;
  const dirX = Math.sin(facing);
  const dirZ = Math.cos(facing);

  // 1. Direct ray directly ahead
  for (const dist of [0.78, 1.08]) {
    const tx = Math.floor(x + dirX * dist);
    const tz = Math.floor(z + dirZ * dist);
    const t = getTile(state, tx, tz);
    if (t && t.kind !== 'floor') return t;
  }

  // 2. Magnetic Overcooked cone fallback: nearest non-floor station within 1.2 tiles in front 120° arc
  let best: KitchenTile | null = null;
  let bestScore = -Infinity;
  const cx = Math.floor(x);
  const cz = Math.floor(z);
  for (let dz = -1; dz <= 1; dz++) {
    for (let dx = -1; dx <= 1; dx++) {
      const t = getTile(state, cx + dx, cz + dz);
      if (!t || t.kind === 'floor') continue;
      const vx = t.x + 0.5 - x;
      const vz = t.z + 0.5 - z;
      const d = Math.hypot(vx, vz);
      if (d > 1.28 || d < 0.01) continue;
      const dot = (vx * dirX + vz * dirZ) / d;
      if (dot < 0.25) continue;
      // Prefer functional appliances slightly over plain empty counters when at a corner
      const funcBonus = t.kind === 'counter' ? 0 : 0.15;
      const score = dot - d * 0.45 + funcBonus;
      if (score > bestScore) {
        bestScore = score;
        best = t;
      }
    }
  }
  return best;
}

export type WorldCollider =
  | { kind: 'box'; cx: number; cz: number; hw: number; hd: number; blocksCam?: boolean }
  | { kind: 'circle'; cx: number; cz: number; r: number; blocksCam?: boolean }
  | { kind: 'arc'; cx: number; cz: number; rIn: number; rOut: number; a0: number; a1: number; blocksCam?: boolean };

let activeWorldColliders: WorldCollider[] = [];
let dynamicWorldColliders: WorldCollider[] = [];

export function setWorldColliders(colliders: WorldCollider[]): void {
  activeWorldColliders = colliders;
}

export function setDynamicColliders(colliders: WorldCollider[]): void {
  dynamicWorldColliders = colliders;
}

export function getWorldColliders(): readonly WorldCollider[] {
  return activeWorldColliders;
}

/**
 * Exact elevation map matching COOL CORNER's architectural terrace, sidewalks,
 * pocket park, west boulevard, and recessed asphalt city streets (-0.16m).
 */
export function getGroundHeight(wx: number, wz: number): number {
  // 1. COOL CORNER curved limestone sidewalk terrace & interior floor
  if (wx >= -10.45 && wx <= 14.40 && wz >= -5.22 && wz <= 7.45) {
    if (wx < -5.95 && wz > 2.95) {
      if (Math.hypot(wx + 5.95, wz - 2.95) <= 4.55) return 0;
    } else {
      return 0;
    }
  }
  // 2. South Pocket Park Plaza
  if (wx >= -11.45 && wx <= 16.05 && wz >= 11.35 && wz <= 19.25) return 0;
  // 3. West Tree-Lined Boulevard Promenade
  if (wx >= -21.55 && wx <= -14.35 && wz >= -8.55 && wz <= 19.25) return 0;
  // 4. Recessed city asphalt streets & zebra crosswalks
  return -0.16;
}

function hitsColliderList(list: WorldCollider[], wx: number, wz: number): boolean {
  for (let i = 0; i < list.length; i++) {
    const c = list[i]!;
    if (c.kind === 'box') {
      if (Math.abs(wx - c.cx) < c.hw && Math.abs(wz - c.cz) < c.hd) return true;
    } else if (c.kind === 'circle') {
      const dx = wx - c.cx;
      const dz = wz - c.cz;
      if (dx * dx + dz * dz < c.r * c.r) return true;
    } else {
      const dx = wx - c.cx;
      const dz = wz - c.cz;
      const d = Math.hypot(dx, dz);
      if (d >= c.rIn && d <= c.rOut) {
        let ang = Math.atan2(dz, dx);
        if (ang < c.a0 - 0.001) ang += Math.PI * 2;
        if (ang >= c.a0 && ang <= c.a1) return true;
      }
    }
  }
  return false;
}

function hitsWorldCollider(wx: number, wz: number): boolean {
  return hitsColliderList(activeWorldColliders, wx, wz) || hitsColliderList(dynamicWorldColliders, wx, wz);
}

function isPointWalkable(state: KitchenGameState, gx: number, gz: number): boolean {
  // 1. Inside the 12x7 kitchen grid, solid station tiles always block movement
  if (gx >= 0 && gx < state.width && gz >= 0 && gz < state.height) {
    const t = getTile(state, Math.floor(gx), Math.floor(gz));
    if (!t || t.kind !== 'floor') return false;
  }

  // 2. Expanded COOL CORNER City-Corner Block (world coordinates!)
  const wx = gx - state.width / 2;
  const wz = gz - state.height / 2;

  // Outer explorable neighborhood bounds (aligned cleanly to sidewalks, buildings & park edges!)
  if (wx < -18.2 || wx > 15.2 || wz < -8.6 || wz > 18.6) return false;

  // Solid architectural walls & every indoor/outdoor prop + NPC collider!
  if (hitsWorldCollider(wx, wz)) return false;

  return true;
}

function isWalkable(state: KitchenGameState, gx: number, gz: number): boolean {
  const radius = 0.27;
  // 8-point octagonal footprint gives silky-smooth circular/curved collision without square corner snags!
  const diag = radius * 0.72;
  for (const [cx, cz] of [
    [gx - radius, gz],
    [gx + radius, gz],
    [gx, gz - radius],
    [gx, gz + radius],
    [gx - diag, gz - diag],
    [gx + diag, gz - diag],
    [gx - diag, gz + diag],
    [gx + diag, gz + diag],
  ]) {
    if (!isPointWalkable(state, cx, cz)) return false;
  }
  return true;
}

/**
 * Smooth multi-direction collision resolver: tries full step, then axis-aligned slides,
 * then tangential deflection angles so the chef glides effortlessly around circular
 * tables, parasols, fountain rims, and curved glass walls without ever snagging.
 */
function resolveWalkableMove(
  state: KitchenGameState,
  x: number,
  z: number,
  dx: number,
  dz: number,
): [number, number, boolean] {
  const tx = x + dx;
  const tz = z + dz;
  if (isWalkable(state, tx, tz)) return [tx, tz, false];

  // Try pure X / pure Z slide first (crisp along kitchen counters & straight walls)
  let outX = x;
  let outZ = z;
  let moved = false;
  if (Math.abs(dx) > 1e-5 && isWalkable(state, tx, outZ)) {
    outX = tx;
    moved = true;
  }
  if (Math.abs(dz) > 1e-5 && isWalkable(state, outX, tz)) {
    outZ = tz;
    moved = true;
  }
  // Tiny residual sideways velocity must not mask a viable tangent around a curve.
  const stepLen = Math.hypot(dx, dz);
  if (moved && Math.hypot(outX - x, outZ - z) >= stepLen * 0.4) return [outX, outZ, true];

  // Curved / circular tangential deflection (±28°, ±52°, ±72°):
  // Only slide tangentially when grazing an edge or curve (one side open, opposite blocked),
  // so dead-center head-on impacts stop solidly instead of veering arbitrarily!
  if (stepLen > 1e-5) {
    const baseAng = Math.atan2(dz, dx);
    for (const deg of [28, 52, 72]) {
      const rad = (deg * Math.PI) / 180;
      const scale = Math.max(0.45, Math.cos(rad));
      const lx = x + Math.cos(baseAng + rad) * stepLen * scale;
      const lz = z + Math.sin(baseAng + rad) * stepLen * scale;
      const rx = x + Math.cos(baseAng - rad) * stepLen * scale;
      const rz = z + Math.sin(baseAng - rad) * stepLen * scale;
      const leftOk = isWalkable(state, lx, lz);
      const rightOk = isWalkable(state, rx, rz);
      if (leftOk && !rightOk) return [lx, lz, true];
      if (rightOk && !leftOk) return [rx, rz, true];
    }
  }
  return [outX, outZ, true];
}

function blendLevel(progress: number): number {
  return Math.max(20, Math.min(100, Math.round(20 + progress * 0.8)));
}

export function blenderTextureKey(progress: number): TextureSummary['key'] {
  // Ice changes the description, but the texture key only depends on blend level.
  return describeTexture(blendLevel(progress), 0).key;
}

// Store volume on the blender, then encode relative quantities to one part in a thousand.
function recipeWeights(fruits: FruitSelection[]): FruitSelection[] {
  const total = fruits.reduce((sum,f)=>sum+f.parts,0);
  const weights = fruits.map(f=>Math.max(1,Math.round(f.parts/total*1000)));
  const gcd = (a:number,b:number):number => b ? gcd(b,a%b) : a;
  const divisor = weights.reduce(gcd,0) || 1;
  return fruits.map((f,i)=>({id:f.id,parts:weights[i]/divisor}));
}

function fitsBlender(b: BlenderState, pieces: Piece[]): boolean {
  return new Set([...b.fruits.map(f=>f.id), ...pieces.map(p=>p.fruitId)]).size <= 3;
}

function addPlate(b: BlenderState, pieces: Piece[]): void {
  b.pieces=[...b.pieces,...pieces];
  for (const p of pieces) {
    const f=b.fruits.find(f=>f.id===p.fruitId);
    const amount=portionAmount(p);
    if (f) f.parts+=amount;
    else b.fruits.push({id:p.fruitId,parts:amount});
    if(p.rinsed) b.rinsedCount+=amount;
  }
}

export function takeCutPieces(state:KitchenGameState,tile:KitchenTile,selected:Set<Piece>):boolean {
  if(state.chef.holding || !tile.board) return false;
  const picked=tile.board.pieces.filter(p=>selected.has(p) && p.cuts>0);
  if(!picked.length || picked.length!==selected.size) return false;
  state.chef.holding={kind:'chopped_fruit',pieces:picked};
  tile.board.pieces=tile.board.pieces.filter(p=>!selected.has(p));
  tile.board.revision++;
  return true;
}

export function buildBlenderMixConfig(b: BlenderState): MixConfig {
  const blend = blendLevel(b.blendProgress);
  const base=b.base??b.basePour?.id??'milk';
  return {
    fruits: recipeWeights(b.fruits),
    base,
    ice: base === 'ice' ? 75 : 25,
    blend,
  };
}

export function triggerDash(state: KitchenGameState): void {
  if (state.shiftOver) return;
  if (state.chef.dashCooldown <= 0) {
    state.chef.dashTimer = 0.2;
    state.chef.dashCooldown = 0.52;
    state.chef.actionBounce = 1;
    state.events.push({ type: 'dash', x: state.chef.x, z: state.chef.z, shake: 0.12 });
  }
}

/**
 * Buffers a cozy responsive jump (with coyote-time & jump-buffering so hopping
 * off sidewalk curbs or chaining hops feels effortless and Nintendo-crisp).
 */
export function triggerJump(state: KitchenGameState): void {
  if (state.shiftOver) return;
  if (state.chef.seated) {
    standUpFromBench(state);
  }
  state.chef.jumpBuffer = 0.13;
}

/** Smoothly seats the barista on a park bench or curved corner planter bench! */
export function sitOnBench(
  state: KitchenGameState,
  seatWx: number,
  seatWz: number,
  seatY: number,
  facing: number,
): void {
  const chef = state.chef;
  chef.path = [];
  chef.interactGoal = null;
  chef.vx = 0;
  chef.vy = 0;
  chef.vz = 0;
  chef.grounded = true;
  chef.actionBounce = 0.75;
  chef.gait = null;
  chef.seated = {
    wx: seatWx,
    wz: seatWz,
    seatY,
    facing,
    standX: chef.x,
    standZ: chef.z,
    sipPhase: 0,
  };
  chef.x = seatWx + state.width / 2;
  chef.z = seatWz + state.height / 2;
  chef.y = seatY;
  chef.facing = facing;
}

/** Hops gracefully back off a bench onto the remembered safe standing spot. */
export function standUpFromBench(state: KitchenGameState): void {
  const chef = state.chef;
  if (!chef.seated) return;
  const s = chef.seated;
  chef.seated = null;
  chef.x = s.standX;
  chef.z = s.standZ;
  chef.y = getGroundHeight(chef.x - state.width / 2, chef.z - state.height / 2);
  chef.vy = 0;
  chef.grounded = true;
  chef.actionBounce = 0.7;
}

/**
 * Overcooked-style parabolic throw (Q key or right-click):
 * Toss whole or chopped fruit across counters directly onto a board, sink, counter, or into a blender!
 */
export function throwHeldItem(state: KitchenGameState): boolean {
  if (state.shiftOver) return false;
  const chef = state.chef;
  const item = chef.holding;
  if (!item || (item.kind !== 'whole_fruit' && item.kind !== 'chopped_fruit')) return false;

  const dirX = Math.sin(chef.facing);
  const dirZ = Math.cos(chef.facing);

  // Ray-step up to 4.2 tiles ahead to find a clean landing counter / board / blender
  let bestTile: KitchenTile | null = null;
  for (let d = 1.2; d <= 4.6; d += 0.35) {
    const tx = Math.floor(chef.x + dirX * d);
    const tz = Math.floor(chef.z + dirZ * d);
    const tile = getTile(state, tx, tz);
    if (!tile || tile.kind === 'floor') continue;

    const canAcceptBlender =
      tile.kind === 'blender' &&
      item.kind === 'chopped_fruit' &&
      tile.blender &&
      !tile.blender.running &&
      tile.blender.blendProgress === 0 &&
      fitsBlender(tile.blender, item.pieces);
    const canAcceptSurface =
      (tile.kind === 'chop' || tile.kind === 'counter' || (tile.kind === 'sink' && item.kind === 'whole_fruit')) &&
      !tile.item;

    if (canAcceptBlender || canAcceptSurface) {
      bestTile = tile;
      break;
    }
  }

  if (!bestTile) return false;

  chef.holding = null;
  chef.actionBounce = 1;
  const dist = Math.hypot(bestTile.x + 0.5 - chef.x, bestTile.z + 0.5 - chef.z);
  state.projectiles.push({
    id: `proj-${Date.now()}-${Math.random()}`,
    item,
    startX: chef.x,
    startZ: chef.z,
    targetX: bestTile.x + 0.5,
    targetZ: bestTile.z + 0.5,
    landTileX: bestTile.x,
    landTileZ: bestTile.z,
    elapsed: 0,
    duration: Math.max(0.24, Math.min(0.45, dist * 0.1)),
  });
  state.events.push({ type: 'throw', x: chef.x, z: chef.z });
  return true;
}

export function interactPrimary(state: KitchenGameState, atlas: AtlasIndex, explicitTile?: KitchenTile): void {
  if (state.shiftOver) return;
  const tile = explicitTile ?? getFacingTile(state);
  if (!tile) return;

  const chef = state.chef;
  const holding = chef.holding;

  if (tile.kind === 'trash') {
    if (holding) {
      chef.holding = null;
      chef.actionBounce = 1;
      tile.popTimer = 1;
      state.events.push({ type: 'trash', x: tile.x + 0.5, z: tile.z + 0.5 });
    }
    return;
  }

  if (tile.kind === 'crate' && tile.crateSlot !== undefined) {
    if (!holding) {
      const fruitId = state.crateFruits[tile.crateSlot];
      chef.holding = { kind: 'whole_fruit', fruitId, rinsed: false };
      chef.actionBounce = 1;
      tile.popTimer = 1;
      state.events.push({ type: 'pickup', x: tile.x + 0.5, z: tile.z + 0.5 });
    }
    return;
  }

  if (tile.kind === 'cups') {
    if (!holding) {
      chef.holding = { kind: 'cup_empty' };
      chef.actionBounce = 1;
      tile.popTimer = 1;
      state.events.push({ type: 'pickup', x: tile.x + 0.5, z: tile.z + 0.5 });
    }
    return;
  }

  if (tile.kind === 'dispenser' && tile.baseId) {
    if (!holding) {
      chef.holding = { kind: 'base_pitcher', baseId: tile.baseId };
      chef.actionBounce = 1;
      tile.popTimer = 1;
      state.events.push({ type: 'pickup', x: tile.x + 0.5, z: tile.z + 0.5 });
    } else if (holding.kind === 'base_pitcher') {
      chef.holding = holding.baseId === tile.baseId ? null : { kind: 'base_pitcher', baseId: tile.baseId };
      chef.actionBounce = 1;
      tile.popTimer = 1;
      state.events.push({ type: chef.holding ? 'pickup' : 'place', x: tile.x + 0.5, z: tile.z + 0.5 });
    }
    return;
  }

  if (tile.kind === 'blender' && tile.blender) {
    const b = tile.blender;

    // Clear feedback if player tries to put an unchopped whole fruit straight into the blender
    if (holding && holding.kind === 'whole_fruit') {
      state.events.push({
        type: 'hint',
        x: tile.x + 0.5,
        z: tile.z + 0.5,
        label: 'CHOP_FIRST',
      });
      return;
    }

    // Add chopped fruit (allowed before blending finishes, up to 3 fruits!)
    if (holding && holding.kind === 'chopped_fruit') {
      if (b.overblended) {
        state.events.push({ type: 'hint', x: tile.x + 0.5, z: tile.z + 0.5, label: 'CLEAR_BLENDER' });
        return;
      }
      if (fitsBlender(b, holding.pieces)) {
        b.running = false;
        addPlate(b,holding.pieces);
        // Adding fresh fruit resets progress slightly so it gets mixed cleanly
        if (b.blendProgress > 15) b.blendProgress = Math.max(0, b.blendProgress - 25);
        chef.holding = null;
        chef.actionBounce = 1;
        tile.popTimer = 1;
        state.events.push({ type: 'place', x: tile.x + 0.5, z: tile.z + 0.5 });
      } else {
        state.events.push({ type: 'hint', x: tile.x + 0.5, z: tile.z + 0.5, label: 'BLENDER_FULL' });
      }
      return;
    }

    // Pour base pitcher into blender (allowed anytime unless overblended!)
    if (holding && holding.kind === 'base_pitcher') {
      if (b.overblended) {
        state.events.push({ type: 'hint', x: tile.x + 0.5, z: tile.z + 0.5, label: 'CLEAR_BLENDER' });
        return;
      }
      b.base = holding.baseId;
      delete b.basePour;
      chef.holding = null;
      chef.actionBounce = 1;
      tile.popTimer = 1;
      state.events.push({
        type: 'place',
        x: tile.x + 0.5,
        z: tile.z + 0.5,
        color: BASE_LIQUIDS[holding.baseId].color,
      });
      return;
    }

    // Pour blended smoothie into an empty cup!
    if (holding && holding.kind === 'cup_empty') {
      if (b.fruits.length === 0) {
        state.events.push({ type: 'hint', x: tile.x + 0.5, z: tile.z + 0.5, label: 'ADD_FRUIT_FIRST' });
        return;
      }
      if (b.blendProgress < 15) {
        state.events.push({ type: 'hint', x: tile.x + 0.5, z: tile.z + 0.5, label: 'BLEND_FIRST' });
        return;
      }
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
      chef.actionBounce = 1;
      tile.popTimer = 1;
      tile.blender = emptyBlender();
      state.events.push({
        type: 'pour_cup',
        x: tile.x + 0.5,
        z: tile.z + 0.5,
        color: sim.colors[1],
      });
      return;
    }

    // Empty hands on blender:
    if (!holding) {
      if (b.overblended) {
        // Instantly dump & clean ruined overblended jar so blender never jams!
        tile.blender = emptyBlender();
        tile.popTimer = 1;
        state.events.push({ type: 'trash', x: tile.x + 0.5, z: tile.z + 0.5, label: 'CLEARED' });
        return;
      }
      if (b.fruits.length > 0) {
        toggleBlender(state, tile);
      } else {
        state.events.push({ type: 'hint', x: tile.x + 0.5, z: tile.z + 0.5, label: 'ADD_FRUIT_FIRST' });
      }
      return;
    }
    return;
  }

  if (tile.kind === 'pass') {
    if (holding && holding.kind === 'cup_filled') {
      serveCup(state, atlas, holding, tile);
      chef.holding = null;
      chef.actionBounce = 1;
      tile.popTimer = 1;
    }
    return;
  }

  if (tile.kind==='chop' && holding?.kind==='chopped_fruit' && !tile.item) {
    tile.board??={pieces:[],revision:0};
    tile.board.pieces.push(...holding.pieces);tile.board.revision++;
    chef.holding=null;
    state.events.push({type:'open_board',x:tile.x+.5,z:tile.z+.5});
    return;
  }
  if (tile.kind === 'chop' && (!holding || holding.kind === 'whole_fruit') &&
      (!tile.item || tile.item.kind === 'whole_fruit')) {
    if(holding && tile.item) return;
    if(holding) { tile.item=holding; chef.holding=null; }
    state.events.push({type:'open_board',x:tile.x+.5,z:tile.z+.5});
    return;
  }
  if (tile.kind === 'sink' || tile.kind === 'chop' || tile.kind === 'counter') {
    if (holding && !tile.item) {
      if (tile.kind === 'sink' && holding.kind !== 'whole_fruit') return;
      tile.item = holding;
      tile.rinseTimer = 0;
      tile.popTimer = 1;
      chef.holding = null;
      chef.actionBounce = 1;
      state.events.push({ type: 'place', x: tile.x + 0.5, z: tile.z + 0.5 });
    } else if (!holding && tile.item) {
      chef.holding = tile.item;
      chef.actionBounce = 1;
      tile.item = null;
      tile.rinseTimer = 0;
      state.events.push({ type: 'pickup', x: tile.x + 0.5, z: tile.z + 0.5 });
    } else if (holding && tile.item) {
      if (tile.kind === 'sink' && holding.kind !== 'whole_fruit') return;
      const tmp = tile.item;
      tile.item = holding;
      chef.holding = tmp;
      chef.actionBounce = 1;
      tile.popTimer = 1;
      tile.rinseTimer = 0;
      state.events.push({ type: 'place', x: tile.x + 0.5, z: tile.z + 0.5 });
    }
  }
}

export function toggleBlender(state: KitchenGameState, tile: KitchenTile): void {
  const b = tile.blender;
  if (!b || b.fruits.length === 0) return;
  b.running = !b.running;
  tile.popTimer = 1;
  state.events.push({
    type: b.running ? 'blend_start' : 'blend_stop',
    x: tile.x + 0.5,
    z: tile.z + 0.5,
  });
}

export function interactAction(state: KitchenGameState, atlas: AtlasIndex, explicitTile?: KitchenTile): void {
  if (state.shiftOver) return;
  const tile = explicitTile ?? getFacingTile(state);
  if (!tile) return;

  if (tile.kind === 'chop') {
    interactPrimary(state,atlas,tile);
    return;
  }

  if (tile.kind === 'blender' && tile.blender) {
    if (tile.blender.overblended) {
      tile.blender = emptyBlender();
      tile.popTimer = 1;
      state.events.push({ type: 'trash', x: tile.x + 0.5, z: tile.z + 0.5, label: 'CLEARED' });
    } else if (tile.blender.fruits.length > 0) {
      toggleBlender(state, tile);
    } else {
      state.events.push({ type: 'hint', x: tile.x + 0.5, z: tile.z + 0.5, label: 'ADD_FRUIT_FIRST' });
    }
  }
}

function serveCup(
  state: KitchenGameState,
  atlas: AtlasIndex,
  cup: Extract<HoldItem, { kind: 'cup_filled' }>,
  tile: KitchenTile,
): void {
  // Slide the freshly served cup down the glowing pass conveyor!
  state.servedCups.push({
    id: `served-${Date.now()}-${Math.random()}`,
    x: tile.x + 0.5,
    z: tile.z + 0.5,
    item: cup,
    progress: 0,
  });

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
    state.lastServed = { config: cup.config, sim: cup.sim, score: basePts, matched: true, rank };
    state.events.push({
      type: 'serve_ok',
      x: tile.x + 0.5,
      z: tile.z + 0.5,
      color: cup.sim.colors[1],
      score: basePts,
      combo: state.combo,
      label: `${rank} +${basePts}`,
      shake: 0.22,
    });
    return;
  }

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
    state.lastServed = { config: cup.config, sim: cup.sim, score: pts, matched: true, rank };
    state.events.push({
      type: 'serve_ok',
      x: tile.x + 0.5,
      z: tile.z + 0.5,
      color: cup.sim.colors[1],
      score: pts,
      combo: state.combo,
      label: `${rank} +${pts}`,
      shake: 0.24,
    });

    state.orders.push(spawnKitchenOrder(state, state.servedCount + state.orders.length + 1));
  } else {
    state.combo = 0;
    state.lastServed = { config: cup.config, sim: cup.sim, score: 0, matched: false, rank: 'C' };
    state.events.push({
      type: 'serve_miss',
      x: tile.x + 0.5,
      z: tile.z + 0.5,
      label: 'WRONG ORDER',
      shake: 0.16,
    });
  }
  void atlas;
}

export function setCrateFruit(state: KitchenGameState, slot: number, fruitId: string): void {
  if (slot < 0 || slot > 3) return;
  state.crateFruits[slot] = fruitId;
}

type KitchenInput = {
  moveX: number;
  moveZ: number;
  lockFacing?: number;
  rinseRate?: number;
  handBlender?: KitchenTile;
};

export function stepKitchen(state: KitchenGameState, atlas: AtlasIndex, dt: number, input: KitchenInput): void {
  // Keep the full elapsed time on slow frames, but sweep collisions in small steps.
  const elapsed = Math.min(MAX_FRAME_TIME, dt);
  const slices = Math.ceil(elapsed * 60);
  for (let i = 0; i < slices && !state.shiftOver; i++) {
    stepKitchenSlice(state, atlas, elapsed / slices, input);
  }
}

function footGround(x: number, z: number): number {
  return getGroundHeight(x - GRID_W / 2, z - GRID_H / 2);
}

function stepKitchenSlice(state: KitchenGameState, atlas: AtlasIndex, clampedDt: number, input: KitchenInput): void {
  const chef = state.chef;

  if (chef.actionBounce > 0) chef.actionBounce = Math.max(0, chef.actionBounce - clampedDt * 5);

  // If currently relaxing on a bench, any directional key stands cleanly back up!
  if (chef.seated) {
    if (Math.abs(input.moveX) > 0.05 || Math.abs(input.moveZ) > 0.05 || chef.dashTimer > 0) {
      standUpFromBench(state);
    } else {
      chef.seated.sipPhase += clampedDt;
      chef.vx = 0;
      chef.vz = 0;
      chef.x = chef.seated.wx + state.width / 2;
      chef.z = chef.seated.wz + state.height / 2;
      chef.y = chef.seated.seatY;
      chef.facing = chef.seated.facing;
      // Continue advancing autonomous stations & rush timers while relaxing!
      for (const tile of state.tiles) {
        if (tile.popTimer && tile.popTimer > 0) tile.popTimer = Math.max(0, tile.popTimer - clampedDt * 5.5);
      }
      return;
    }
  }

  // 1. Movement (Keyboard overrides BFS path)
  let mx = input.moveX;
  let mz = input.moveZ;
  if (Math.abs(mx) > 0.05 || Math.abs(mz) > 0.05) {
    chef.path = [];
    chef.interactGoal = null;
  }
  // Cross intermediate grid cells without a frame of braking at each centre.
  let arrivalSpeed = Infinity;
  while (chef.path.length) {
    const dx = chef.path[0].x - chef.x;
    const dz = chef.path[0].z - chef.z;
    const dist = Math.hypot(dx, dz);
    const final = chef.path.length === 1;
    if (dist > (final ? 0.045 : 0.16)) {
      mx = dx / dist;
      mz = dz / dist;
      if (final) arrivalSpeed = dist * 8;
      break;
    }
    chef.path.shift();
    if (final) chef.vx = chef.vz = 0;
  }
  if (!chef.path.length && chef.interactGoal) {
    const goal = chef.interactGoal;
    chef.interactGoal = null;
    const tile = getTile(state, goal.x, goal.z);
    if (tile) {
      chef.facing = Math.atan2(goal.x + 0.5 - chef.x, goal.z + 0.5 - chef.z);
      if (
        tile.kind === 'blender' &&
        !chef.holding &&
        tile.blender &&
        (tile.blender.fruits.length > 0 || tile.blender.overblended)
      ) {
        interactAction(state, atlas, tile);
      } else {
        interactPrimary(state, atlas, tile);
      }
    }
  }

  if (chef.dashCooldown > 0) chef.dashCooldown = Math.max(0, chef.dashCooldown - clampedDt);
  if (chef.dashTimer > 0) chef.dashTimer = Math.max(0, chef.dashTimer - clampedDt);
  if (chef.landSquash > 0) chef.landSquash = Math.max(0, chef.landSquash - clampedDt * 5.2);
  if (chef.jumpBuffer > 0) chef.jumpBuffer = Math.max(0, chef.jumpBuffer - clampedDt);

  const len = Math.hypot(mx, mz);
  // A stick can request a slow walk. Diagonal keys and paths never exceed full speed.
  const topSpeed = Math.min(chef.dashTimer > 0 ? 6.8 : WALK_SPEED * Math.min(1, len), arrivalSpeed);
  const targetVx = len > 0.01 ? (mx / len) * topSpeed : 0;
  const targetVz = len > 0.01 ? (mz / len) * topSpeed : 0;

  // Integrate the exponential response over the interval, including short taps.
  const accelRate = !chef.grounded ? (len > 0.01 ? 12 : 6)
    : chef.dashTimer > 0 ? 26 : len > 0.01 ? 14 : 18;
  const blend = 1 - Math.exp(-accelRate * clampedDt);
  const dvx = (targetVx - chef.vx) * blend;
  const dvz = (targetVz - chef.vz) * blend;
  const dx = targetVx * clampedDt - dvx / accelRate;
  const dz = targetVz * clampedDt - dvz / accelRate;
  chef.vx += dvx;
  chef.vz += dvz;
  if (len <= 0.01 && Math.hypot(chef.vx, chef.vz) < 0.08) {
    chef.vx = 0;
    chef.vz = 0;
  }

  let turnDelta = 0;
  if (len > 0.01 && input.lockFacing === undefined) {
    const targetAng = Math.atan2(mx / len, mz / len);
    let diff = targetAng - chef.facing;
    while (diff > Math.PI) diff -= Math.PI * 2;
    while (diff < -Math.PI) diff += Math.PI * 2;
    turnDelta = diff;
    chef.facing += diff * (1 - Math.exp(-16 * clampedDt));
  }
  const targetBank = Math.max(-0.22, Math.min(0.22, turnDelta * 0.25));
  chef.turnBank += (targetBank - chef.turnBank) * (1 - Math.exp(-12 * clampedDt));

  // Anti-stuck safety nudge: if a dynamic NPC or tight corner ever clips into the chef footprint,
  // gently push outward along the shortest clear vector so the player can NEVER get wedged.
  if (!isWalkable(state, chef.x, chef.z)) {
    let freed = false;
    for (const r of [0.12, 0.24, 0.40, 0.58, 0.72]) {
      for (let i = 0; i < 12; i++) {
        const a = (i / 12) * Math.PI * 2;
        const nx = chef.x + Math.cos(a) * r;
        const nz = chef.z + Math.sin(a) * r;
        if (isWalkable(state, nx, nz)) {
          chef.gait = null;
          chef.x = nx;
          chef.z = nz;
          freed = true;
          break;
        }
      }
      if (freed) break;
    }
  }

  let gaitSpeed = topSpeed;
  const startX = chef.x, startZ = chef.z;
  if (dx || dz) {
    const [newX, newZ, blocked] = resolveWalkableMove(state, chef.x, chef.z, dx, dz);
    const movedX = newX - chef.x;
    const movedZ = newZ - chef.z;
    const travelled = Math.hypot(movedX, movedZ);
    chef.x = newX;
    chef.z = newZ;
    if (blocked) {
      gaitSpeed = Math.min(topSpeed, travelled / clampedDt);
      chef.vx = movedX / clampedDt;
      chef.vz = movedZ / clampedDt;
      if (travelled < 1e-6) {
        chef.path = [];
        chef.interactGoal = null;
      }
    }
  }

  // Vertical ground elevation, coyote time, buffered jump & gravity physics!
  const wxNow = chef.x - state.width / 2;
  const wzNow = chef.z - state.height / 2;
  const groundY = getGroundHeight(wxNow, wzNow);

  if (chef.grounded) {
    chef.coyoteTimer = 0.11;
    // Smoothly step down/up low street curbs (0.16m) when walking across sidewalks & crosswalks
    const curbDiff = groundY - chef.y;
    if (Math.abs(curbDiff) < 0.008) {
      chef.y = groundY;
    } else {
      chef.y += curbDiff * (1 - Math.exp(-22 * clampedDt));
    }
  } else {
    chef.coyoteTimer = Math.max(0, chef.coyoteTimer - clampedDt);
  }

  if (chef.jumpBuffer > 0 && (chef.grounded || chef.coyoteTimer > 0)) {
    chef.vy = 5.45;
    chef.grounded = false;
    chef.coyoteTimer = 0;
    chef.jumpBuffer = 0;
    chef.landSquash = 0;
    state.events.push({ type: 'jump', x: chef.x, z: chef.z });
  }

  if (!chef.grounded) {
    chef.vy -= 17.2 * clampedDt;
    chef.y += chef.vy * clampedDt;
    if (chef.y <= groundY) {
      const impact = Math.abs(chef.vy);
      chef.y = groundY;
      chef.vy = 0;
      chef.grounded = true;
      chef.landSquash = Math.min(1, impact / 5.4);
      state.events.push({ type: 'chef_land', x: chef.x, z: chef.z, shake: impact > 4.2 ? 0.04 : 0 });
    }
  }

  if (input.lockFacing !== undefined) {
    chef.facing = input.lockFacing;
  }

  const contact = advanceGait(chef, chef.x - startX, chef.z - startZ, clampedDt, gaitSpeed, footGround);
  if (contact) state.events.push({ type: 'footstep', x: contact.x, z: contact.z });

  // 3. Flying Thrown Projectiles!
  for (let i = state.projectiles.length - 1; i >= 0; i--) {
    const p = state.projectiles[i];
    p.elapsed += clampedDt;
    if (p.elapsed >= p.duration) {
      state.projectiles.splice(i, 1);
      const tile = getTile(state, p.landTileX, p.landTileZ);
      if (tile) {
        if (tile.kind === 'blender' && tile.blender && p.item.kind === 'chopped_fruit' &&
            !tile.blender.running && !tile.blender.overblended && fitsBlender(tile.blender,p.item.pieces)) {
          addPlate(tile.blender,p.item.pieces);
          tile.popTimer = 1;
        } else if (tile.kind === 'blender' || tile.item) {
          if (!state.chef.holding) state.chef.holding = p.item;
          else {
            const free = state.tiles.find(t=>t.kind==='counter' && !t.item);
            if (free) free.item=p.item;
            else { state.projectiles.push({...p,elapsed:0}); continue; }
          }
        } else {
          tile.item = p.item;
          tile.rinseTimer = 0;
          tile.popTimer = 1;
        }
        state.events.push({ type: 'land', x: p.targetX, z: p.targetZ });
      }
    }
  }

  // 4. Served Conveyor Cups sliding out
  for (let i = state.servedCups.length - 1; i >= 0; i--) {
    state.servedCups[i].progress += clampedDt * 1.15;
    if (state.servedCups[i].progress >= 1) state.servedCups.splice(i, 1);
  }

  // 5. Autonomous stations & visual pop timers
  for (const tile of state.tiles) {
    if (tile.popTimer && tile.popTimer > 0) {
      tile.popTimer = Math.max(0, tile.popTimer - clampedDt * 5.5);
    }
    if (tile.kind === 'sink' && tile.item?.kind === 'whole_fruit' && !tile.item.rinsed) {
      tile.rinseTimer = (tile.rinseTimer ?? 0) + clampedDt*(input.rinseRate ?? 1);
      if (tile.rinseTimer >= 1.3) {
        tile.item.rinsed = true;
        tile.rinseTimer = 1.3;
        tile.popTimer = 1;
        state.events.push({ type: 'rinse_done', x: tile.x + 0.5, z: tile.z + 0.5 });
      }
    }

    if (tile.kind === 'blender' && tile.blender && tile.blender.running) {
      const b = tile.blender;
      const prev = b.blendProgress;
      if(tile===input.handBlender) {
        b.blendProgress=Math.min(100,prev+clampedDt*30);
        if(b.blendProgress>=100) toggleBlender(state,tile);
        continue;
      }
      b.blendProgress = Math.min(125, b.blendProgress + clampedDt * 24);
      if (b.blendProgress >= 102 && !b.overblended) b.overblended = true;
      if (prev < 92 && b.blendProgress >= 92) {
        state.events.push({ type: 'blend_warn', x: tile.x + 0.5, z: tile.z + 0.5, shake: 0.15 });
      }
      if (b.blendProgress >= 125) b.running = false;
    }
  }

  // 6. Rush Mode Timers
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

    const desired = state.shiftTimeLeft < 130 ? 3 : 2;
    if (state.orders.length < desired) {
      state.orders.push(spawnKitchenOrder(state, state.servedCount + state.orders.length + 1));
    }
  }
}
