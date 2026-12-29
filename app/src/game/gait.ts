import type { ChefState } from './kitchenSim.ts';

export const WALK_SPEED = 1.8; // tiles per second
export const HIP_OFFSET = 0.095;
type Side = 'left' | 'right';
type Floor = (x: number, z: number) => number;

// Grid coordinates, independent of the root's translation, yaw and body bounce.
export interface Foot {
  x: number;
  y: number;
  z: number;
  yaw: number;
  lift: number;
}

export interface Gait {
  left: Foot;
  right: Foot;
  support: Side;
  phase: number;
  length: number;
  lead: number;
  dirX: number;
  dirZ: number;
  from: Foot;
  settling: number;
}

function other(side: Side): Side {
  return side === 'left' ? 'right' : 'left';
}

function place(foot: Foot, side: Side, x: number, z: number, yaw: number, floor: Floor): void {
  const offset = side === 'left' ? -HIP_OFFSET : HIP_OFFSET;
  foot.x = x + Math.cos(yaw) * offset;
  foot.z = z - Math.sin(yaw) * offset;
  foot.y = floor(foot.x, foot.z);
  foot.yaw = yaw;
  foot.lift = 0;
}

function swing(foot: Foot, from: Foot, t: number, height: number): void {
  // Both horizontal speed and lift vanish at contact.
  const u = t * t * (3 - 2 * t);
  const angle = foot.yaw - from.yaw;
  foot.x = from.x + (foot.x - from.x) * u;
  foot.z = from.z + (foot.z - from.z) * u;
  foot.yaw = from.yaw + Math.atan2(Math.sin(angle), Math.cos(angle)) * u;
  foot.lift = 16 * t * t * (1 - t) * (1 - t) * height;
  foot.y = from.y + (foot.y - from.y) * u + foot.lift;
}

function transfer(gait: Gait): void {
  Object.assign(gait.from, gait[gait.support]);
  gait.support = other(gait.support);
  gait.phase = 0;
}

// One shoe stays fixed until the other lands. Starting from parallel feet
// needs only half a step. Shorter stick throws take smaller, slower steps.
export function advanceGait(
  chef: ChefState, dx: number, dz: number, dt: number, requestedSpeed: number, floor: Floor,
): Foot | undefined {
  let gait = chef.gait;
  const distance = Math.hypot(dx, dz);
  if (!chef.grounded || chef.seated || chef.dashTimer > 0) {
    chef.gait = null;
    return;
  }
  if (distance < 1e-7 || requestedSpeed <= 0.01 * WALK_SPEED) {
    if (!gait) return;
    // Finish the airborne step, then collect the trailing foot separately.
    const side = other(gait.support);
    const foot = gait[side];
    if (!gait.settling) {
      Object.assign(gait.from, foot);
      gait.phase = 0;
      gait.settling = 2;
    }
    gait.phase = Math.min(1, gait.phase + dt / 0.12);
    place(foot, side, chef.x, chef.z, chef.facing, floor);
    swing(foot, gait.from, gait.phase, gait.settling === 2 ? 0.018 : 0.044);
    if (gait.phase === 1) {
      transfer(gait);
      if (--gait.settling === 0) chef.gait = null;
    }
    return;
  }

  // At full and half speed, cover 0.66 and 0.48 tiles per step. Cap the
  // interval at 0.68 s so a gentle stick input still finishes each step.
  const speed = Math.min(WALK_SPEED, Math.max(requestedSpeed, distance / dt));
  const step = Math.min(0.30 + 0.36 * speed / WALK_SPEED, speed * 0.68);
  const ux = dx / distance, uz = dz / distance;
  const lead = step / 2;
  if (!gait) {
    const left = {x: 0, y: 0, z: 0, yaw: 0, lift: 0};
    const right = {...left};
    place(left, 'left', chef.x - dx, chef.z - dz, chef.facing, floor);
    place(right, 'right', chef.x - dx, chef.z - dz, chef.facing, floor);
    chef.gait = gait = {
      left, right, support: 'left', phase: 0, length: step / 2, lead,
      dirX: ux, dirZ: uz, from: {...right}, settling: 0,
    };
  } else if (gait.settling || ux * gait.dirX + uz * gait.dirZ < 0.65) {
    // On a reversal, redirect the lifted shoe from its current position.
    // Only use the reach still available to the planted leg.
    const anchor = gait[gait.support];
    const ahead = (anchor.x - chef.x) * ux + (anchor.z - chef.z) * uz;
    Object.assign(gait.from, gait[other(gait.support)]);
    gait.phase = gait.settling = 0;
    gait.length = Math.max(0.10, ahead + lead);
    gait.lead = Math.min(lead, gait.length);
    gait.dirX = ux;
    gait.dirZ = uz;
  }

  gait.length = Math.min(gait.length, step);
  gait.lead = Math.min(gait.lead, lead);
  let landed: Foot | undefined;
  let remaining = (1 - gait.phase) * gait.length - distance;
  if (remaining <= 0) {
    // Interpolate the exact contact within the physics step. Keep the excess
    // distance for the next leg so cadence does not depend on frame rate.
    transfer(gait);
    landed = gait[gait.support];
    const offset = gait.lead + remaining;
    place(landed, gait.support, chef.x + ux * offset, chef.z + uz * offset, chef.facing, floor);
    gait.length = gait.lead + lead;
    gait.lead = lead;
    gait.dirX = ux;
    gait.dirZ = uz;
    remaining += gait.length;
  }
  gait.phase = 1 - remaining / gait.length;
  const side = other(gait.support);
  const foot = gait[side];
  const offset = gait.lead + remaining;
  place(foot, side, chef.x + ux * offset, chef.z + uz * offset, chef.facing, floor);
  swing(foot, gait.from, gait.phase, Math.min(gait.lead * 0.50, 0.025 + step * 0.09));
  return landed;
}
