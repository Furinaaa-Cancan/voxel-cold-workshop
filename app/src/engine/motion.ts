/** Motion is sampled from scene time, never integrated frame by frame.
 * Pausing, reverse scrubbing and half-speed therefore preserve identical poses.
 */
export type Vec3 = [number, number, number];
export const clamp01 = (x: number): number => Math.max(0, Math.min(1, x));
export function easeC2(x: number): number {
  const u = clamp01(x);
  return u * u * u * (u * (u * 6 - 15) + 10);
}
export const ramp = (t: number, a: number, b: number): number => easeC2((t - a) / (b - a));
export interface PathKey { t: number; p: Vec3; v?: Vec3 }
/** Quintic Hermite track. Interior keys share velocity and zero acceleration.
 * Unlike a sequence of point-to-point eases, passing a key need not mean stopping.
 * Explicit tangents let a path curve around the rim without overshooting blindly.
 */
export function pathAt(t: number, keys: readonly PathKey[]): Vec3 {
  if (t <= keys[0].t) return [...keys[0].p];
  if (t >= keys[keys.length - 1].t) return [...keys[keys.length - 1].p];
  let i = 0; while (t > keys[i + 1].t) i++;
  const a = keys[i], b = keys[i + 1], dt = b.t - a.t, u = (t - a.t) / dt;
  return a.p.map((x, axis) => {
    const d = b.p[axis] - x, va = (a.v?.[axis] ?? 0) * dt, vb = (b.v?.[axis] ?? 0) * dt;
    const c3 = 10 * d - 6 * va - 4 * vb;
    const c4 = -15 * d + 8 * va + 7 * vb;
    const c5 = 6 * d - 3 * va - 3 * vb;
    return x + va * u + u * u * u * (c3 + u * (c4 + u * c5));
  }) as Vec3;
}
/** Small, strictly non-negative landing response; cannot push a base through a table. */
export function settleUp(t: number, at: number, duration: number, height: number): number {
  const u = (t - at) / duration;
  if (u <= 0 || u >= 1) return 0;
  return height * Math.sin(Math.PI * 2 * u) ** 2 * Math.exp(-3.8 * u) * (1 - ramp(u, .76, 1));
}
export function ring(t: number, at: number, duration: number, amplitude: number, cycles = 2): number {
  const u = (t - at) / duration;
  if (u <= 0 || u >= 1) return 0;
  return amplitude * Math.sin(2 * Math.PI * cycles * u) * Math.exp(-4.0 * u)
    * ramp(u, 0, .08) * (1 - ramp(u, .76, 1));
}
export const motorEnvelope = (t: number): number => ramp(t, 21.08, 21.65) * (1 - ramp(t, 23.70, 24.25));
function motorVector(u: number, envelope: number): { p: Vec3; r: Vec3; envelope: number; phase: number } {
  const phase = 2 * Math.PI * (5.8 * u + .55 * u * u / (1 + u));
  const load = .91 + .09 * Math.sin(u * 3.1), e = envelope * load;
  return {
    p: [e * (.028 * Math.sin(phase) + .007 * Math.sin(phase * 1.93)),
        e * .006 * (1 - Math.cos(phase * 2)), e * .016 * Math.sin(phase * .91 + .5)],
    r: [e * .007 * Math.sin(phase * .91 + .5), 0, -e * .014 * Math.sin(phase + .45)],
    envelope, phase
  };
}
export function motorMotion(t: number, intensity = 1): { p: Vec3; r: Vec3; envelope: number; phase: number } {
  const u = Math.max(0, t - 21.08);
  return motorVector(u, motorEnvelope(t) * intensity);
}
/** Manual workstation hold. Scene time stays fixed at the safe work-speed pose while
 * this independent deterministic clock advances the motor phase. `gain` is used
 * for the explicit stop decay, so the rig can settle without advancing production.
 */
export function motorMotionHold(clock: number, intensity = 1, gain = 1): { p: Vec3; r: Vec3; envelope: number; phase: number } {
  const u = 23.60 - 21.08 + Math.max(0, clock);
  return motorVector(u, clamp01(gain) * intensity);
}
