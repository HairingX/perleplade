/** Photo of a finished square-grid bead design -> which Hama colour sits on which peg. */
import { type Lab, labToLinear, linearToLab, rank, rgbToLab } from '../colours';
import { at, px, blur, gradients, grey, median, type Photo, type Plane, plane } from './image';
import { quantile, resize, rotate, warpPhoto } from './image';
import { detailedTile, fitWarp, growLattice, type Node, type Vec } from './lattice';
import { pitchAndTilt, spacing, symmetry } from './lattice';

export interface Pattern {
  /** Rows of colour numbers; '' is an empty peg. */
  rows: string[][];
  /** [row, column] of beads worth a second look. */
  doubtful: [number, number][];
  /** Colours where another Hama colour was nearly as good a match. */
  close: Record<string, string>;
  /** The photo straightened so every bead is `cell` pixels wide. */
  photo: Photo;
  cell: number;
}
export type Failure = 'no-grid' | 'too-few-beads';
export class AnalysisError extends Error {
  constructor(readonly reason: Failure) {
    super(reason);
  }
}

/** Every bead is brought to this many pixels, so the thresholds below always mean the same. */
const BEAD = 34;
const LARGEST = 2500;
const PHOTO_CELL = 20;

function labPlanes({ w, h, data }: Photo): [Plane, Plane, Plane] {
  const L = plane(w, h);
  const a = plane(w, h);
  const b = plane(w, h);
  for (let i = 0; i < L.d.length; i++) {
    const c = rgbToLab(at(data, 4 * i), at(data, 4 * i + 1), at(data, 4 * i + 2));
    [L.d[i], a.d[i], b.d[i]] = c;
  }
  return [L, a, b];
}
const distance = (p: Lab, q: Lab, kL = 1) =>
  Math.hypot(kL * (p[0] - q[0]), p[1] - q[1], p[2] - q[2]);
const middle = (list: Lab[]): Lab => [
  median(list.map((c) => c[0])),
  median(list.map((c) => c[1])),
  median(list.map((c) => c[2])),
];

/** Holes and the gaps between four beads look alike, but only around a hole is the ring one colour. */
function ringSpread([L, a, b]: Plane[], nodes: Node[], pitch: number): number {
  if (nodes.length < 30) return Infinity;
  let total = 0;
  for (const n of nodes) {
    let v = 0;
    for (const [p, k] of [
      [L, 2.55],
      [a, 1],
      [b, 1],
    ] as [Plane, number][]) {
      let s = 0;
      let q = 0;
      for (let t = 0; t < 12; t++) {
        const x = Math.round(n.x + 0.33 * pitch * Math.cos((t * Math.PI) / 6));
        const y = Math.round(n.y + 0.33 * pitch * Math.sin((t * Math.PI) / 6));
        const c = Math.min(p.h - 1, Math.max(0, y)) * p.w + Math.min(p.w - 1, Math.max(0, x));
        const value = k * px(p.d, c);
        s += value;
        q += value * value;
      }
      v += Math.max(0, q / 12 - (s / 12) ** 2);
    }
    total += Math.sqrt(v);
  }
  return total / nodes.length;
}

interface Site {
  c: number;
  r: number;
  p: Vec;
  /** Texture running in all directions in every part of the bead; low on background and straight edges. */
  texture: number;
  ring: Lab;
  centre: Lab;
}

function measureSites(lab: Plane[], nodes: Node[], pitch: number): Site[] {
  const warp = fitWarp(nodes);
  const { w, h } = lab[0] as Plane;
  const detail = plane(w, h);
  const xx = plane(w, h);
  const xy = plane(w, h);
  const yy = plane(w, h);
  lab.forEach((channel, k) => {
    const scale = k === 0 ? 2.55 : 1;
    const soft = blur(channel, pitch * 0.037);
    const softer = blur(soft, pitch * 0.12);
    const { gx, gy } = gradients(soft);
    for (let i = 0; i < detail.d.length; i++) {
      detail.d[i] = px(detail.d, i) + (scale * (px(soft.d, i) - px(softer.d, i))) ** 2;
      const x = (scale * px(gx.d, i)) / 8;
      const y = (scale * px(gy.d, i)) / 8;
      xx.d[i] = px(xx.d, i) + x * x;
      xy.d[i] = px(xy.d, i) + x * y;
      yy.d[i] = px(yy.d, i) + y * y;
    }
  });
  for (let i = 0; i < detail.d.length; i++) detail.d[i] = Math.sqrt(px(detail.d, i));

  const n = Math.floor(pitch * 0.5);
  const spots: { o: number; rad: number; sector: number }[] = [];
  for (let y = -n; y <= n; y++)
    for (let x = -n; x <= n; x++) {
      const rad = Math.hypot(x, y) / pitch;
      const sector = Math.floor(((Math.atan2(y, x) + Math.PI) / (2 * Math.PI)) * 8) % 8;
      if (rad < 0.4) spots.push({ o: y * w + x, rad, sector });
    }
  const [L, A, B] = lab as [Plane, Plane, Plane];
  const pick = (i: number): Lab => [px(L.d, i), px(A.d, i), px(B.d, i)];
  const cs = nodes.map((m) => m.c);
  const rs = nodes.map((m) => m.r);
  const sites: Site[] = [];
  for (let r = Math.min(...rs) - 4; r <= Math.max(...rs) + 4; r++)
    for (let c = Math.min(...cs) - 4; c <= Math.max(...cs) + 4; c++) {
      const p = warp(c, r);
      const x = Math.round(p[0]);
      const y = Math.round(p[1]);
      if (!(x >= n && y >= n && x + n < w && y + n < h)) continue;
      const i = y * w + x;
      const sum = new Float64Array(8);
      const num = new Float64Array(8);
      let [a, b, d, k] = [0, 0, 0, 0];
      const ring: Lab[] = [];
      const centre: Lab[] = [];
      for (const { o, rad, sector } of spots) {
        const j = i + o;
        if (rad > 0.08) {
          sum[sector] = at(sum, sector) + px(detail.d, j);
          num[sector] = at(num, sector) + 1;
        }
        if (rad < 0.36) {
          a += px(xx.d, j);
          b += px(xy.d, j);
          d += px(yy.d, j);
          k++;
        }
        if (rad > 0.25) ring.push(pick(j));
        if (rad < 0.27) centre.push(pick(j));
      }
      [a, b, d] = [a / k, b / k, d / k];
      const round = Math.sqrt(Math.max(0, (a + d) / 2 - Math.hypot((a - d) / 2, b)));
      const quiet = Array.from(sum, (v, s) => v / at(num, s)).sort((u, v) => u - v);
      // The hole's shadow is the darkest part of the ring and glare the lightest; skip both.
      const light = ring.map((v) => v[0]);
      const lo = quantile(light, 0.3);
      const hi = quantile(light, 0.8);
      sites.push({
        c,
        r,
        p,
        texture: Math.min(round, (at(quiet, 0) + at(quiet, 1)) / 2),
        ring: middle(ring.filter((v) => v[0] >= lo && v[0] <= hi)),
        centre: middle(centre),
      });
    }
  return sites;
}

const EMPTY = 0.55;
const CLEAR = 2;

/**
 * Decides which sites hold a bead, and keeps the largest connected group. `gaps` are places
 * inside the design that look like background but could be a bead of nearly the same colour.
 */
function findBeads(sites: Site[]): { beads: { site: Site; doubtful: boolean }[]; gaps: Site[] } {
  const byCell = new Map(sites.map((s) => [`${String(s.c)},${String(s.r)}`, s]));
  const around = (s: Site, reach: number) => {
    const list: Site[] = [];
    for (let dr = -reach; dr <= reach; dr++)
      for (let dc = -reach; dc <= reach; dc++) {
        const o = byCell.get(`${String(s.c + dc)},${String(s.r + dr)}`);
        if (o && o !== s) list.push(o);
      }
    return list;
  };
  const beads = new Map<Site, boolean>();
  for (const s of sites) {
    if (s.texture < EMPTY) continue;
    const clear = s.texture >= CLEAR;
    // A wide hole shows the background, so a clear bead is judged by its ring.
    const own = clear ? s.ring : s.centre;
    const near = around(s, 4);
    const ground = near.filter((o) => o.texture < EMPTY).map((o) => distance(o.centre, own));
    const toGround = ground.length ? Math.min(...ground) : 99;
    const [d0 = 99, d1 = 99] = near
      .filter((o) => o.texture >= CLEAR)
      .map((o) => distance(o.ring, own))
      .sort((a, b) => a - b);
    const toBead = (d0 + d1) / 2;
    const isBead = clear
      ? !(toGround < 8 && toGround < 0.4 * toBead)
      : toBead < toGround && toGround > 7;
    if (isBead) beads.set(s, !clear && Math.abs(toBead - toGround) < 0.35 * (toBead + toGround));
  }
  let largest: Site[] = [];
  const seen = new Set<Site>();
  for (const s of beads.keys()) {
    if (seen.has(s)) continue;
    const group = [s];
    seen.add(s);
    for (const member of group)
      for (const o of around(member, 1))
        if (beads.has(o) && !seen.has(o)) {
          seen.add(o);
          group.push(o);
        }
    if (group.length > largest.length) largest = group;
  }
  const kept = new Set(largest);
  return {
    beads: largest.map((site) => ({ site, doubtful: beads.get(site) === true })),
    gaps: sites.filter(
      (s) =>
        !kept.has(s) && s.texture >= EMPTY && around(s, 1).filter((o) => kept.has(o)).length >= 7,
    ),
  };
}

const W: Lab = [0.6, 1, 1];
/** Shadow and glare scale lightness and colour together; that is allowed, at a price. */
function shaded(m: Lab, c: Lab): number {
  let best = Infinity;
  for (let i = 0; i < 12; i++) {
    const k = 0.45 * (1.25 / 0.45) ** (i / 11);
    const d = distance(m, [k * c[0], k * c[1], k * c[2]], W[0]) + 10 * Math.abs(Math.log(k));
    if (d < best) best = d;
  }
  return best;
}

/**
 * Groups beads by colour in spite of shading: a shadow changes little from bead to bead, a new
 * colour changes a lot. Returns a group number per bead and the size that counts as a real colour.
 */
function groupColours(sites: Site[]): { group: number[]; floor: number } {
  const index = new Map(sites.map((s, i) => [`${String(s.c)},${String(s.r)}`, i]));
  const parent = sites.map((_, i) => i);
  const root = (i: number): number => {
    let k = i;
    while (at(parent, k) !== k) k = parent[k] = at(parent, at(parent, k));
    return k;
  };
  sites.forEach((s, i) => {
    for (let dr = 0; dr <= 2; dr++)
      for (let dc = -2; dc <= 2; dc++) {
        const j = index.get(`${String(s.c + dc)},${String(s.r + dr)}`);
        if (j !== undefined && j !== i && distance(s.ring, (sites[j] as Site).ring, 0.8) < 8)
          parent[root(j)] = root(i);
      }
  });
  const regions = new Map<number, number[]>();
  sites.forEach((_, i) => {
    const k = root(i);
    const list = regions.get(k);
    if (list) list.push(i);
    else regions.set(k, [i]);
  });
  const floor = Math.max(6, 0.003 * sites.length);
  const centres: Lab[] = [];
  const group = new Array<number>(sites.length).fill(0);
  for (const members of [...regions.values()].sort((a, b) => b.length - a.length)) {
    const own = middle(members.map((i) => (sites[i] as Site).ring));
    let to = -1;
    let least = 13;
    centres.forEach((c, k) => {
      const d = members.length >= floor ? distance(own, c, W[0]) : shaded(own, c);
      if (d < least) [to, least] = [k, d];
    });
    if (to < 0) to = centres.push(own) - 1;
    for (const i of members) group[i] = to;
  }
  return { group, floor };
}

/** Uses the white beads as a reference for both the colour and the strength of the light. */
function lightCorrection(groups: { lab: Lab; size: number }[], beads: number): (c: Lab) => Lab {
  const white = groups
    .filter(
      ({ lab: [L, a, b], size }) => size > 0.01 * beads && L > 55 && Math.hypot(a, b) < 0.45 * L,
    )
    .sort(
      (p, q) =>
        q.lab[0] -
        Math.hypot(q.lab[1], q.lab[2]) / 2 -
        p.lab[0] +
        Math.hypot(p.lab[1], p.lab[2]) / 2,
    )[0];
  if (!white) return (c) => c;
  const gain = labToLinear(white.lab).map((v) =>
    Math.min(4, Math.max(0.5, 0.76 / Math.max(v, 1e-3))),
  );
  return (c) => {
    const [r, g, b] = labToLinear(c).map((v, i) => Math.min(1, Math.max(0, v * at(gain, i))));
    return linearToLab(r ?? 0, g ?? 0, b ?? 0);
  };
}

export type Progress = (share: number) => void;

export function analyze(source: Photo, progress: Progress = () => undefined): Pattern {
  const longest = Math.max(source.w, source.h);
  let photo = longest > LARGEST ? resize(source, LARGEST / longest) : source;
  let light = grey(photo);
  let found = detailedTile(light);
  const grid = pitchAndTilt(light, found);
  if (!grid) throw new AnalysisError('no-grid');
  progress(0.3);

  if (Math.abs(grid.tilt) > 1) {
    photo = rotate(photo, grid.tilt);
    light = grey(photo);
    found = detailedTile(light);
  }
  let pitch = grid.pitch;
  const { tile } = found;
  const factor = BEAD / pitch;
  if (Math.abs(factor - 1) > 0.12) {
    photo = resize(photo, factor);
    light = grey(photo);
    tile.x *= factor;
    tile.y *= factor;
    pitch *= factor;
  }
  for (let i = 0; i < 2; i++)
    pitch = spacing(growLattice(symmetry(light, pitch), tile, pitch)) || pitch;
  progress(0.5);
  const response = symmetry(light, pitch);
  const lab = labPlanes(photo);
  const soft = lab.map((p) => blur(p, pitch * 0.05));
  const options = [0, 0.5].map((shift) => growLattice(response, tile, pitch, shift));
  const spread = options.map((nodes) => ringSpread(soft, nodes, pitch));
  const nodes = options[at(spread, 1) < at(spread, 0) ? 1 : 0] as Node[];
  if (nodes.length < 30) throw new AnalysisError('no-grid');
  progress(0.6);

  const { beads, gaps } = findBeads(measureSites(lab, nodes, pitch));
  if (beads.length < 30) throw new AnalysisError('too-few-beads');
  progress(0.9);

  const sites = beads.map((b) => b.site);
  const { group, floor } = groupColours(sites);
  const count = Math.max(...group) + 1;
  const groups = Array.from({ length: count }, (_, k) => {
    const members = sites.filter((_s, i) => group[i] === k);
    return { lab: middle(members.map((s) => s.ring)), size: members.length };
  });
  const correct = lightCorrection(groups, sites.length);
  const main = groups.filter((g) => g.size >= floor);
  const close: Record<string, string> = {};
  const names = groups.map((g) => {
    const real = main.includes(g) || !main.length;
    const from = real
      ? g
      : main.reduce((a, b) => (distance(a.lab, g.lab, 0.3) <= distance(b.lab, g.lab, 0.3) ? a : b));
    const [first, second] = rank(correct(from.lab));
    if (!first || !second) return '01';
    if (real && second.distance - first.distance < 2.5) close[first.id] = second.id;
    return first.id;
  });

  const c0 = Math.min(...sites.map((s) => s.c));
  const r0 = Math.min(...sites.map((s) => s.r));
  const width = Math.max(...sites.map((s) => s.c)) - c0 + 1;
  const height = Math.max(...sites.map((s) => s.r)) - r0 + 1;
  const rows = Array.from({ length: height }, () => new Array<string>(width).fill(''));
  const doubtful = gaps.map((s): [number, number] => [s.r - r0, s.c - c0]);
  beads.forEach(({ site, doubtful: unsure }, i) => {
    const k = at(group, i);
    (rows[site.r - r0] as string[])[site.c - c0] = names[k] as string;
    if (unsure || (groups[k] as { size: number }).size < floor)
      doubtful.push([site.r - r0, site.c - c0]);
  });

  const warp = fitWarp(nodes);
  const corners = Array.from({ length: height + 2 }, (_, r) =>
    Array.from({ length: width + 2 }, (_c, c) => warp(c + c0 - 1, r + r0 - 1)),
  );
  const straight = warpPhoto(photo, width * PHOTO_CELL, height * PHOTO_CELL, (x, y) => {
    const u = (x + 0.5) / PHOTO_CELL + 0.5;
    const v = (y + 0.5) / PHOTO_CELL + 0.5;
    const c = Math.floor(u);
    const r = Math.floor(v);
    const top = corners[r] as Vec[];
    const low = corners[r + 1] as Vec[];
    const mix = (i: 0 | 1) =>
      (1 - v + r) * ((1 - u + c) * (top[c] as Vec)[i] + (u - c) * (top[c + 1] as Vec)[i]) +
      (v - r) * ((1 - u + c) * (low[c] as Vec)[i] + (u - c) * (low[c + 1] as Vec)[i]);
    return [mix(0), mix(1)];
  });
  progress(1);
  return { rows, doubtful, close, photo: straight, cell: PHOTO_CELL };
}
