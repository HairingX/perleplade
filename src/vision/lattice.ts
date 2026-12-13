/**
 * Finds the peg grid in a photo of beads.
 * A bead is round around its hole, so edges vote for the point they curve around. The distance
 * between those points gives the pitch, and the grid is then grown bead by bead from one good
 * spot, which lets it follow perspective and beads that moved when ironed.
 */
import { autocorrelation } from './fft';
import { at, px, blur, crop, gradients, median, type Plane, plane, quantile } from './image';

export type Vec = [x: number, y: number];
export interface Node {
  c: number;
  r: number;
  x: number;
  y: number;
}
const cell = (c: number, r: number) => (r + 2048) * 4096 + c + 2048;

/** How strongly the surroundings of every pixel look like a ring of the size a bead has. */
export function symmetry(grey: Plane, pitch: number): Plane {
  const { w, h } = grey;
  const { gx, gy } = gradients(blur(grey, Math.max(0.3, pitch * 0.03)));
  const mag = plane(w, h);
  for (let i = 0; i < mag.d.length; i++) mag.d[i] = Math.hypot(px(gx.d, i), px(gy.d, i));
  const around = blur(mag, pitch * 0.8);
  const votes = plane(w, h);
  const radii = [0.16, 0.2, 0.24, 0.42, 0.47].map((r) => r * pitch);
  for (let y = 0, i = 0; y < h; y++)
    for (let x = 0; x < w; x++, i++) {
      const m = px(mag.d, i);
      const v = m < 6 ? 0 : Math.min(2, m / (px(around.d, i) + 4));
      if (v <= 0.5) continue;
      const ux = px(gx.d, i) / m;
      const uy = px(gy.d, i) / m;
      for (const r of radii)
        for (const s of [r, -r]) {
          const tx = Math.round(x + s * ux);
          const ty = Math.round(y + s * uy);
          if (tx >= 0 && ty >= 0 && tx < w && ty < h) {
            const k = ty * w + tx;
            votes.d[k] = px(votes.d, k) + v / r;
          }
        }
    }
  return blur(votes, pitch * 0.07);
}

export interface Tile {
  /** Centre and side of the part of the photo with the most detail. */
  x: number;
  y: number;
  size: number;
}

export function detailedTile(grey: Plane): { tile: Tile; detail: Plane } {
  const short = Math.min(grey.w, grey.h);
  const soft = blur(grey, short / 60);
  const t = Math.floor(short / 4);
  const step = Math.floor(t / 2);
  let best = -1;
  let detail = plane(1, 1);
  let tile: Tile = { x: 0, y: 0, size: t };
  for (let y = 0; y < grey.h - t; y += step)
    for (let x = 0; x < grey.w - t; x += step) {
      const a = crop(grey, x, y, t, t);
      const b = crop(soft, x, y, t, t);
      let sum = 0;
      let sq = 0;
      for (let i = 0; i < a.d.length; i++) {
        const v = (a.d[i] = px(a.d, i) - px(b.d, i));
        sum += v;
        sq += v * v;
      }
      const spread = sq / a.d.length - (sum / a.d.length) ** 2;
      if (spread > best) {
        best = spread;
        detail = a;
        tile = { x: x + (t >> 1), y: y + (t >> 1), size: t };
      }
    }
  return { tile, detail };
}

function repeats(detail: Plane): Vec[] {
  const { w, h } = detail;
  const hann = (i: number, n: number) => 0.5 - 0.5 * Math.cos((2 * Math.PI * i) / (n - 1));
  const win = plane(w, h);
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++)
      win.d[y * w + x] = px(detail.d, y * w + x) * hann(x, w) * hann(y, h);
  const ac = autocorrelation(win);
  const c = ac.w / 2;
  const reach = Math.min(c - 4, w);
  const peaks: Vec[] = [];
  for (let y = 0; y <= reach; y++)
    for (let x = -reach; x <= reach; x++) {
      if ((y === 0 && x <= 0) || Math.hypot(x, y) <= 6) continue;
      const i = (y + c) * ac.w + x + c;
      const v = px(ac.d, i);
      if (v <= 0.12) continue;
      let top = true;
      for (let dy = -3; dy <= 3 && top; dy++)
        for (let dx = -3; dx <= 3; dx++)
          if (px(ac.d, i + dy * ac.w + dx) > v) {
            top = false;
            break;
          }
      if (top) peaks.push([x, y]);
    }
  return peaks.sort((a, b) => Math.hypot(...a) - Math.hypot(...b));
}

/** Pitch in pixels and tilt in degrees of the square peg grid, or null when there is none. */
export function pitchAndTilt(
  grey: Plane,
  { tile, detail }: { tile: Tile; detail: Plane },
): { pitch: number; tilt: number } | null {
  // A repeat may be one pitch, two pitches or a diagonal of the grid, so each gives several guesses.
  const guesses = new Map<string, { pitch: number; tilt: number }>();
  for (const [x, y] of repeats(detail).slice(0, 14)) {
    const d = Math.hypot(x, y);
    const angle = (Math.atan2(y, x) * 180) / Math.PI;
    for (const [pitch, turn] of [
      [d, 0],
      [d / 2, 0],
      [d / Math.SQRT2, 45],
      [d / Math.sqrt(5), 26.565],
      [d / Math.sqrt(5), -26.565],
    ] as const) {
      const tilt = ((((angle + turn + 45) % 90) + 90) % 90) - 45;
      const key = `${String(Math.round(Math.log(pitch) * 12))}/${String(Math.round(tilt / 3))}`;
      if (Math.abs(tilt) < 25 && pitch > 8 && !guesses.has(key)) guesses.set(key, { pitch, tilt });
    }
  }
  const half = tile.size >> 1;
  const part = crop(grey, tile.x - half, tile.y - half, 2 * half, 2 * half);
  let best: { pitch: number; tilt: number } | null = null;
  let top = -Infinity;
  for (const guess of guesses.values()) {
    const score = latticeScore(blur(symmetry(part, guess.pitch), guess.pitch * 0.08), guess);
    if (score > top) [best, top] = [guess, score];
  }
  return best;
}

/** How much an ideal grid stands out when placed as well as possible on the response. */
function latticeScore(resp: Plane, { pitch, tilt }: { pitch: number; tilt: number }): number {
  const ax = pitch * Math.cos((tilt * Math.PI) / 180);
  const ay = pitch * Math.sin((tilt * Math.PI) / 180);
  const scores: number[] = [];
  const clamp = (v: number) => Math.min(resp.w - 1, Math.max(0, Math.round(v)));
  for (let u = -5; u < 5; u++)
    for (let v = -5; v < 5; v++) {
      const values: number[] = [];
      for (let i = -4; i <= 4; i++)
        for (let j = -4; j <= 4; j++) {
          const a = i + u / 10;
          const b = j + v / 10;
          const x = clamp(a * ax - b * ay + resp.w / 2);
          const y = clamp(a * ay + b * ax + resp.h / 2);
          values.push(px(resp.d, y * resp.w + x));
        }
      scores.push(median(values));
    }
  let sum = 0;
  let sq = 0;
  for (const v of resp.d) {
    sum += v;
    sq += v * v;
  }
  const n = resp.d.length;
  return (Math.max(...scores) - median(scores)) / (Math.sqrt(sq / n - (sum / n) ** 2) + 1e-6);
}

function snap(resp: Plane, x: number, y: number, reach: number) {
  const x0 = Math.round(x - reach);
  const y0 = Math.round(y - reach);
  const n = Math.floor(2 * reach + 1);
  if (!(x0 >= 0 && y0 >= 0 && x0 + n < resp.w && y0 + n < resp.h)) return null;
  let v = -Infinity;
  let bx = 0;
  let by = 0;
  for (let yy = y0; yy < y0 + n; yy++)
    for (let xx = x0; xx < x0 + n; xx++)
      if (px(resp.d, yy * resp.w + xx) > v) {
        v = px(resp.d, yy * resp.w + xx);
        bx = xx;
        by = yy;
      }
  return { x: bx, y: by, v };
}

/** Grows the grid from the strongest spot near the tile centre, optionally half a cell away from it. */
export function growLattice(resp: Plane, tile: Tile, pitch: number, shift = 0): Node[] {
  const threshold = quantile(resp.d, 0.97) * 0.6;
  let seed = snap(resp, tile.x, tile.y, 1.5 * pitch);
  if (seed && shift) seed = snap(resp, seed.x + shift * pitch, seed.y + shift * pitch, 0.2 * pitch);
  if (!seed) return [];
  const nodes = new Map<number, Node>([[cell(0, 0), { c: 0, r: 0, x: seed.x, y: seed.y }]]);
  const queue: Node[] = [...nodes.values()];
  const tried = new Map<number, number>();
  for (let head = 0; head < queue.length && head < 40000; head++) {
    const from = queue[head] as Node;
    for (const [dc, dr] of [
      [1, 0],
      [-1, 0],
      [0, 1],
      [0, -1],
    ] as const) {
      const c = from.c + dc;
      const r = from.r + dr;
      const k = cell(c, r);
      if (nodes.has(k) || (tried.get(k) ?? 0) > 3) continue;
      const xs: number[] = [];
      const ys: number[] = [];
      for (let i = -3; i <= 3; i++)
        for (let j = -3; j <= 3; j++) {
          const n = nodes.get(cell(c + i, r + j));
          if (!n) continue;
          xs.push(n.x - i * pitch);
          ys.push(n.y - j * pitch);
        }
      tried.set(k, (tried.get(k) ?? 0) + 1);
      const hit = snap(resp, median(xs), median(ys), 0.22 * pitch);
      if (hit && hit.v > threshold) {
        const node = { c, r, x: hit.x, y: hit.y };
        nodes.set(k, node);
        queue.push(node);
      }
    }
  }
  return [...nodes.values()];
}

export function spacing(nodes: Node[]): number {
  const map = new Map(nodes.map((n) => [cell(n.c, n.r), n]));
  const d: number[] = [];
  for (const n of nodes)
    for (const m of [map.get(cell(n.c + 1, n.r)), map.get(cell(n.c, n.r + 1))])
      if (m) d.push(Math.hypot(m.x - n.x, m.y - n.y));
  return median(d);
}

/** Solves the normal equations by Gaussian elimination; returns one solution per right-hand side. */
function leastSquares(rows: number[][], rhs: number[][]): number[][] {
  const n = at([rows[0]?.length ?? 0], 0);
  const m = rhs[0]?.length ?? 0;
  const a = Array.from({ length: n }, () => new Float64Array(n + m));
  rows.forEach((row, k) => {
    const y = rhs[k] as number[];
    for (let i = 0; i < n; i++) {
      const line = a[i] as Float64Array;
      for (let j = 0; j < n; j++) line[j] = at(line, j) + at(row, i) * at(row, j);
      for (let j = 0; j < m; j++) line[n + j] = at(line, n + j) + at(row, i) * at(y, j);
    }
  });
  for (let i = 0; i < n; i++) {
    const own = a[i] as Float64Array;
    own[i] = at(own, i) + 1e-9;
  }
  for (let i = 0; i < n; i++) {
    let p = i;
    for (let j = i + 1; j < n; j++)
      if (Math.abs(at(a[j] as Float64Array, i)) > Math.abs(at(a[p] as Float64Array, i))) p = j;
    const swap = a[i] as (typeof a)[number];
    a[i] = a[p] as (typeof a)[number];
    a[p] = swap;
    const pivot = a[i] as Float64Array;
    for (let j = 0; j < n; j++) {
      if (j === i) continue;
      const line = a[j] as Float64Array;
      const q = at(line, i) / at(pivot, i);
      if (q) for (let k = i; k < n + m; k++) line[k] = at(line, k) - q * at(pivot, k);
    }
  }
  return Array.from({ length: m }, (_, j) => a.map((line, i) => at(line, n + j) / at(line, i)));
}

const DEGREE = 4;
function terms(c: number, r: number): number[] {
  const out: number[] = [];
  for (let i = 0; i <= DEGREE; i++)
    for (let j = 0; j <= DEGREE - i; j++) out.push((c / 30) ** i * (r / 30) ** j);
  return out;
}
const dot = (a: number[], b: number[]) => a.reduce((s, v, i) => s + v * at(b, i), 0);

/** A smooth map from grid cell to photo position: a polynomial plus the local offset of nearby beads. */
export function fitWarp(nodes: Node[]): (c: number, r: number) => Vec {
  const mc = nodes.reduce((s, n) => s + n.c, 0) / nodes.length;
  const mr = nodes.reduce((s, n) => s + n.r, 0) / nodes.length;
  const A = nodes.map((n) => terms(n.c - mc, n.r - mr));
  let ok = nodes.map(() => true);
  let fx: number[] = [];
  let fy: number[] = [];
  for (let it = 0; it < 8; it++) {
    const kept = nodes.flatMap((n, i) => (ok[i] ? [[n, A[i] as number[]] as const] : []));
    const fit = leastSquares(
      kept.map(([, a]) => a),
      kept.map(([n]) => [n.x, n.y]),
    );
    fx = fit[0] as number[];
    fy = fit[1] as number[];
    const error = nodes.map((n, i) => {
      const a = A[i] as number[];
      return Math.hypot(dot(a, fx) - n.x, dot(a, fy) - n.y);
    });
    const limit = Math.max(3 * median(error.filter((_, i) => ok[i])), 4);
    ok = error.map((e) => e < limit);
  }
  const offsets = new Map<number, Vec>();
  nodes.forEach((n, i) => {
    const a = A[i] as number[];
    if (ok[i]) offsets.set(cell(n.c, n.r), [n.x - dot(a, fx), n.y - dot(a, fy)]);
  });
  return (c, r) => {
    const t = terms(c - mc, r - mr);
    let sw = 1;
    let sx = 0;
    let sy = 0;
    for (let i = -5; i <= 5; i++)
      for (let j = -5; j <= 5; j++) {
        const o = offsets.get(cell(c + i, r + j));
        if (!o) continue;
        const w = Math.exp(-(i * i + j * j) / 4.5);
        sw += w;
        sx += w * o[0];
        sy += w * o[1];
      }
    return [dot(t, fx) + sx / sw, dot(t, fy) + sy / sw];
  };
}
