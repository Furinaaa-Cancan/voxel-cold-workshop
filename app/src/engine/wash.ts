import { cube, rotate, phase, mix, noise, choose, clamp, stream, vMix, type Cube, type V3, type Transform } from './world.js';
import { ring, settleUp, pathAt } from './motion.js';

/** Rinse under a small enamel pitcher, before the cut. Everything is sampled from
 * scene time: pitcher pose, falling stream, rivulets riding the fruit's own
 * silhouette, the film pooling on the counter and its retreat. No per-frame
 * integration, so pause, half speed and reverse scrubbing stay exact.
 */
export const WASH = { start: 1.50, end: 4.55, pour: [1.55, 2.65] as const };
export const PITCHER_SCALE = .70;
const TAU = Math.PI * 2;
const WATER = ['#8ccbd6', '#a3d8e0', '#bce4ea'], FILM = ['#a4d4dc', '#b1dce3', '#98cbd4'];
export interface WashProfile { y0: number; dy: number; levels: number; sectors: number; radius: number[]; bottom: number; top: number; crown: number; }
export interface WashImpact { heading: number; radius: number; }
const angleDiff = (a: number, b: number): number => { const d = ((a - b) % TAU + TAU) % TAU; return d > Math.PI ? TAU - d : d; };

/** Height x heading silhouette taken from the fruit's resting voxels: per sector the
 * farthest box extent along that heading, so water rides just outside the skin
 * of whichever fruit is on the bench. `top` (stem, calyx) only raises the crown. */
export function buildWashProfile(body: readonly Cube[], top: readonly Cube[] = []): WashProfile {
  const dy = .12, sectors = 24;
  let yMin = Infinity, yMax = -Infinity;
  for (const c of body) { yMin = Math.min(yMin, c.p[1] - c.s[1] / 2); yMax = Math.max(yMax, c.p[1] + c.s[1] / 2); }
  let crown = yMax; for (const c of top) crown = Math.max(crown, c.p[1] + c.s[1] / 2);
  const levels = Math.max(2, Math.ceil((yMax - yMin) / dy) + 1), radius: number[] = new Array(levels * sectors).fill(0);
  for (const c of body) {
    const [px, , pz] = c.p, hx = c.s[0] / 2, hz = c.s[2] / 2, centre = Math.atan2(pz, px);
    const onAxis = Math.abs(px) < hx && Math.abs(pz) < hz;
    let span = 0; for (const sx of [-1, 1]) for (const sz of [-1, 1]) span = Math.max(span, angleDiff(Math.atan2(pz + sz * hz, px + sx * hx), centre));
    const l0 = Math.max(0, Math.ceil((c.p[1] - c.s[1] / 2 - yMin) / dy - .5)), l1 = Math.min(levels - 1, Math.floor((c.p[1] + c.s[1] / 2 - yMin) / dy + .5));
    for (let k = 0; k < sectors; k++) {
      const heading = (k + .5) / sectors * TAU;
      if (!onAxis && angleDiff(heading, centre) > span + Math.PI / sectors) continue;
      const reach = px * Math.cos(heading) + pz * Math.sin(heading) + hx * Math.abs(Math.cos(heading)) + hz * Math.abs(Math.sin(heading));
      for (let l = l0; l <= l1; l++) radius[l * sectors + k] = Math.max(radius[l * sectors + k], reach);
    }
  }
  return { y0: yMin, dy, levels, sectors, radius, bottom: yMin, top: yMax, crown };
}
export function washRadius(pr: WashProfile, y: number, a: number): number {
  const fy = clamp((y - pr.y0) / pr.dy, 0, pr.levels - 1), l = Math.min(pr.levels - 2, Math.floor(fy)), u = fy - l;
  let fa = (((a % TAU) + TAU) % TAU) / TAU * pr.sectors - .5; if (fa < 0) fa += pr.sectors;
  const k = Math.floor(fa) % pr.sectors, v = fa - Math.floor(fa), k2 = (k + 1) % pr.sectors, at = (ll: number, kk: number) => pr.radius[ll * pr.sectors + kk];
  return mix(mix(at(l, k), at(l, k2), v), mix(at(l + 1, k), at(l + 1, k2), v), u);
}
/** Highest point where the silhouette on heading `a` is at least `r` wide: where water
 * arriving from above at that radius comes to rest. */
export function washSurface(pr: WashProfile, a: number, r: number): number {
  for (let l = pr.levels - 1; l >= 0; l--) { const y = pr.y0 + l * pr.dy; if (washRadius(pr, y, a) >= r) return Math.min(pr.top, y + pr.dy / 2); }
  return pr.top;
}

/** Enamel pitcher, origin at the body centre so a tilt reads as a wrist turn. */
export function makePitcher(): Cube[] {
  const a: Cube[] = [], u = .30;
  for (let x = -1; x <= 1; x++) for (let z = -1; z <= 1; z++) for (let y = -1; y <= 1; y++) {
    if (Math.abs(x) !== 1 && Math.abs(z) !== 1 && y !== -1) continue;
    a.push(cube([x * u, y * u, z * u], u * 1.004, y === 1 ? '#7ea9b3' : (x + z) % 2 ? '#f3f5f0' : '#e7ede8'));
  }
  a.push(cube([0, .51, 0], [.66, .12, .66], '#eef2ec'));
  a.push(cube([0, .62, 0], [.18, .12, .18], '#5f8790'));
  a.push(cube([-.56, .30, 0], [.26, .18, .24], '#7ea9b3'));
  a.push(cube([-.77, .36, 0], [.20, .13, .18], '#8fb6bf'));
  a.push(cube([.55, .32, 0], [.16, .10, .14], '#c9d7cf'));
  a.push(cube([.63, .02, 0], [.10, .54, .14], '#c9d7cf'));
  a.push(cube([.55, -.28, 0], [.16, .10, .14], '#c9d7cf'));
  return a;
}
const PITCHER_MOUTH: V3 = [-.94, .31, 0];
/** Where the stream lands and where the lip must therefore hover. */
export function washMouth(pr: WashProfile, impact: WashImpact): V3 {
  const ix = Math.cos(impact.heading) * impact.radius, iz = Math.sin(impact.heading) * impact.radius;
  const iy = washSurface(pr, impact.heading, impact.radius - .05);
  // Drop height and the -x drift of the stream put the landing point back under the lip.
  return [ix + .30, iy + 1.25, iz];
}
/** The pitcher lives on the tool rail (`home`). It is fetched at .85 s, arrives with its lip
 * over the fruit at 1.40 s, and from then on the lip is the anchor: it holds still while the
 * body swings to pour, exactly as the jar spout tracks the cup. After the pour it flies back
 * along the same arc and settles on the plinth. Outside the wash it simply stands at home. */
export function pitcherTransform(t: number, mouth: V3, home: Transform, intensity: number): Transform {
  const go = phase(t, .85, 1.40), back = phase(t, 2.98, 3.72), s = PITCHER_SCALE;
  const homeP = home.p ?? [0, 0, 0], homeR = home.r ?? [0, 0, 0];
  if (t < .85 || t >= 3.72) return { p: [homeP[0], homeP[1] + intensity * settleUp(t, 3.72, .30, .05), homeP[2]], r: homeR, s };
  const tilt = .98 * phase(t, 1.40, 1.72) * (1 - phase(t, 2.66, 2.98)) + intensity * ring(t, 1.40, .36, .045);
  const off = rotate([PITCHER_MOUTH[0] * s, PITCHER_MOUTH[1] * s, PITCHER_MOUTH[2] * s], [0, 0, tilt]);
  const work: V3 = [mouth[0] - off[0], mouth[1] - off[1], mouth[2] - off[2]];
  // Up off the plinth (still under the rail), out toward the counter, then across and up.
  const dock: V3 = [homeP[0], homeP[1] + .95, homeP[2] - 1.25];
  const lead = (a: V3, b: V3, k: number): V3 => [(b[0] - a[0]) * k, (b[1] - a[1]) * k + 1.0, (b[2] - a[2]) * k];
  if (t < 1.40) { const p = pathAt(go, [{ t: 0, p: homeP }, { t: .3, p: dock, v: lead(dock, work, 1.2) }, { t: 1, p: work }]); p[1] += .6 * Math.sin(Math.PI * go); const yaw = 1 - phase(go, .35, 1); return { p, r: [homeR[0] * yaw, homeR[1] * yaw, 0], s }; }
  if (t < 2.98) return { p: work, r: [0, 0, tilt], s };
  const p = pathAt(back, [{ t: 0, p: work }, { t: .7, p: dock, v: lead(work, dock, .0).map((v, i) => i === 1 ? -1.0 : (homeP[i] - dock[i]) * 1.2) as V3 }, { t: 1, p: homeP }]); p[1] += .6 * Math.sin(Math.PI * back);
  const yaw = phase(back, 0, .62);
  return { p, r: [homeR[0] * yaw, homeR[1] * yaw, 0], s };
}

/** Water only; the pitcher itself is placed by the caller through pitcherTransform. */
export function washScene(out: Cube[], t: number, pr: WashProfile, impact: WashImpact): void {
  if (t < WASH.start || t >= WASH.end) return;
  const ix = Math.cos(impact.heading) * impact.radius, iz = Math.sin(impact.heading) * impact.radius;
  const mouth = washMouth(pr, impact), iy = mouth[1] - 1.25;
  if (t >= WASH.pour[0] && t < 3.3) stream(out, t, WASH.pour[0], WASH.pour[1], mouth, -.64, iy, WATER[0], 'wash-stream', .12);
  // Splash only while the stream is actually landing (about half a second after the lip).
  const hitting = phase(t, 2.02, 2.16) * (1 - phase(t, 3.06, 3.20));
  if (hitting > .001) for (let k = 0; k < 6; k++) {
    const u = (((t - 2.02) / .30 + k / 6) % 1 + 1) % 1, dir = impact.heading + (k / 5 - .5) * Math.PI * .95, rr = .16 + .36 * u;
    const s = (.09 - .035 * u) * hitting * phase(u, 0, .12) * (1 - phase(u, .7, 1));
    if (s > .004) out.push(cube([ix + Math.cos(dir) * rr, iy + .06 + .62 * u * (1 - u), iz + Math.sin(dir) * rr], s, choose(WATER, k + 9), { role: 'wash-splash' }));
  }
  // Rivulets: born on the shoulder, accelerate down the skin, leave the base and drop.
  const floorY = .05 + .075;
  for (let i = 0; i < 26; i++) {
    const a0 = impact.heading + (i / 26 - .5) * Math.PI * 1.9 + .11 * (noise(i) - .5), born = 1.66 + (i % 7) * .162 + .14 * noise(i + 40);
    if (t <= born) continue;
    const yStart = washSurface(pr, a0, .34) - .03;
    for (let k = 0; k < 3; k++) {
      const tau = t - born - k * .055; if (tau <= 0) continue;
      const y = yStart - (.75 * tau + 2.3 * tau * tau); if (y < floorY) continue;
      const a = a0 + .16 * Math.sin(tau * 4.2 + i), r = washRadius(pr, y, a) + .09;
      const s = [.15, .12, .09][k] * phase(tau, 0, .06) * clamp((y - floorY) / .10);
      if (s > .004) out.push(cube([Math.cos(a) * r, y, Math.sin(a) * r], s, WATER[k], { role: 'wash-drop' }));
    }
  }
  // A thin film on the counter grid: lobed, grows from the base outward, then recedes inward.
  const film = phase(t, 2.72, 3.40) * (1 - phase(t, 3.58, 4.18));
  if (film > .002) { const g = .20;
    for (let gx = -9; gx <= 9; gx++) for (let gz = -9; gz <= 9; gz++) {
      const px = gx * g, pz = gz * g, rr = Math.hypot(px, pz), a = Math.atan2(pz, px);
      const inner = washRadius(pr, pr.bottom, a) + .14;
      const outer = inner + film * (.66 + .30 * Math.sin(a * 3 + 1.3) ** 2 + .20 * Math.sin(a * 5 - .7) ** 2);
      const s = g * Math.min(clamp((outer - rr) / g + .5), clamp((rr - inner) / g + .5));
      if (s < .01) continue;
      out.push(cube([px, .067, pz], [s * .98, .034, s * .98], choose(FILM, gx * 31 + gz * 7), { role: 'wash-film' }));
    }
  }
  // Clean: a few highlights wink on the rinsed skin before the blade arrives.
  for (let k = 0; k < 7; k++) {
    const u = clamp((t - 3.28 - k * .11) / .42); if (u <= 0 || u >= 1) continue;
    const a = impact.heading + (noise(k + 70) - .5) * 2.6, y = pr.bottom + (.25 + .6 * noise(k + 80)) * (pr.top - pr.bottom), r = washRadius(pr, y, a) + .10;
    out.push(cube([Math.cos(a) * r, y, Math.sin(a) * r], .16 * Math.sin(Math.PI * u), k % 2 ? '#ffffff' : '#e4f6f7', { r: [.6, .8, .5], role: 'wash-shine' }));
  }
}
/** Damp skin reads darker; the same C2 envelope as the pour, fading before the cut. */
export const washWet = (t: number): number => phase(t, 1.75, 2.45) * (1 - phase(t, 3.65, 4.45));
