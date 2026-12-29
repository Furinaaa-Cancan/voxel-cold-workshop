import type { Mesh } from 'three';
import { WALK_SPEED, type Foot } from '../game/gait.ts';
import type { ChefState } from '../game/kitchenSim.ts';
import type { VoxelLeg } from './voxelKitchenProps.ts';

const SEGMENT = 0.27;
const ANKLE = 0.06;

// Stocking meshes extend up their local Y axis. Overlap by half a voxel at the joint.
function connect(mesh: Mesh, x: number, y: number, z: number, dx: number, dy: number, dz: number): void {
  const yz = Math.hypot(dy, dz);
  mesh.position.set(x, y, z);
  mesh.rotation.set(Math.atan2(dz, dy), 0, -Math.atan2(dx, yz));
  mesh.scale.y = (Math.hypot(dx, yz) + 0.015) / SEGMENT;
}

export function poseLeg(leg: VoxelLeg, chef: ChefState, foot: Foot | undefined, bob: number): void {
  const { shoe, hipX } = leg;
  let x = hipX, y = 0, z = 0, pitch = 0, yaw = 0;
  if (foot) {
    // Undo the root transform, including turns. Both heel and toe stay in
    // place until lift-off, even when facing differs from travel direction.
    const sin = Math.sin(chef.facing), cos = Math.cos(chef.facing);
    x = (foot.x - chef.x) * cos - (foot.z - chef.z) * sin;
    z = (foot.x - chef.x) * sin + (foot.z - chef.z) * cos;
    y = foot.y - chef.y;
    yaw = foot.yaw - chef.facing;
    pitch = foot.lift * 2 * (1 - 2 * (chef.gait?.phase ?? 0));
  } else if (chef.seated) {
    y = 0.15;
    z = 0.24;
  } else if (!chef.grounded || chef.dashTimer > 0) {
    y = 0.07;
    z = hipX < 0 ? 0.16 : -0.16;
    pitch = hipX < 0 ? -0.12 : 0.23;
  }
  shoe.position.set(x, y, z);
  shoe.rotation.set(pitch, yaw, 0);

  // Closed-form two-link IK. Project local forward onto the plane normal to
  // the hip–ankle vector to keep the knee bending forward during turns.
  const pace = Math.min(1, Math.hypot(chef.vx, chef.vz) / WALK_SPEED);
  const hipY = 0.59 - 0.09 * pace + bob;
  const dx = x - hipX, dy = y + ANKLE - hipY;
  const xy = Math.hypot(dx, dy), span = Math.hypot(xy, z);
  const bend = Math.sqrt(Math.max(0, SEGMENT ** 2 - span ** 2 / 4));
  const along = 0.5 - bend * z / Math.max(1e-6, span * xy);
  const kneeX = hipX + dx * along;
  const kneeY = hipY + dy * along;
  const kneeZ = z / 2 + bend * xy / Math.max(1e-6, span);
  connect(leg.thigh, kneeX, kneeY, kneeZ, hipX - kneeX, hipY - kneeY, -kneeZ);
  connect(leg.shin, x, y + ANKLE, z, kneeX - x, kneeY - y - ANKLE, kneeZ - z);
}
