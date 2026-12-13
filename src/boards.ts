/** Hama Midi pegboards as exact peg coordinates. The unit is one peg pitch, about 5 mm. */
export type Lattice = 'square' | 'hex' | 'ring' | 'heart';
export interface Board {
  sku: string;
  name: string;
  lattice: Lattice;
  /** Peg count published by Hama; the generated pegs are tested against it. */
  count: number;
  /** Pegs per side for square boards that can be joined into larger ones. */
  joins: number | null;
  pegs: () => Point[];
}
export type Point = readonly [x: number, y: number];
export interface BoardChoice {
  sku: string;
  nx: number;
  ny: number;
}
export interface Layout {
  board: Board;
  pegs: Point[];
  /** Which physical board (0-based, row by row) each peg sits on. */
  plate: number[];
  width: number;
  height: number;
}

function square(n: number): Point[] {
  return Array.from({ length: n * n }, (_, i) => [i % n, Math.floor(i / n)]);
}

function hexLattice(size: number, inside: (q: number, r: number, s: number) => boolean): Point[] {
  const pegs: Point[] = [];
  for (let r = -size; r <= size; r++)
    for (let q = -size; q <= size; q++)
      if (inside(q, r, -q - r)) pegs.push([q + r / 2, (r * Math.sqrt(3)) / 2]);
  return pegs;
}

function hexagon(side: number): Point[] {
  const m = side - 1;
  return hexLattice(m, (_q, _r, s) => Math.abs(s) <= m);
}

/** A six-pointed star is the union of two large triangles. */
function star(side: number): Point[] {
  const m = side - 1;
  return hexLattice(2 * m, (q, r, s) => Math.max(q, r, s) <= m || Math.min(q, r, s) >= -m);
}

/** Ring k of a round board holds 6k pegs. */
function round(rings: number): Point[] {
  const pegs: Point[] = [[0, 0]];
  for (let k = 1; k <= rings; k++)
    for (let i = 0; i < 6 * k; i++) {
      const t = (Math.PI * i) / (3 * k);
      pegs.push([k * Math.cos(t), k * Math.sin(t)]);
    }
  return pegs;
}

/** A square standing on its corner; each upper side continues three rows and ends in half a round board. */
function heart(side: number): Point[] {
  const rows = 3;
  const mid = (side - 1) / 2;
  const flat: Point[] = [...square(side)];
  const lobe: Point[] = [];
  for (let e = 1; e <= rows; e++) for (let i = 0; i < side; i++) lobe.push([i, e]);
  for (let k = 1; k <= mid; k++)
    for (let i = 1; i < 3 * k; i++) {
      const t = (Math.PI * i) / (3 * k);
      lobe.push([mid + k * Math.cos(t), rows + k * Math.sin(t)]);
    }
  for (const [along, out] of lobe) flat.push([along, -out], [side - 1 + out, along]);
  return flat.map(([x, y]) => [(x + y) * Math.SQRT1_2, (y - x) * Math.SQRT1_2]);
}

const make = (
  sku: string,
  name: string,
  lattice: Lattice,
  count: number,
  pegs: () => Point[],
  joins: number | null = null,
): Board => ({ sku, name, lattice, count, pegs, joins });

export const boards: readonly Board[] = [
  make('234', 'Stor kvadrat', 'square', 841, () => square(29), 29),
  make('220', 'Lille kvadrat', 'square', 196, () => square(14)),
  make('276', 'Stor sekskant', 'hex', 721, () => hexagon(16)),
  make('329', 'Mellem sekskant', 'hex', 469, () => hexagon(13)),
  make('223', 'Lille sekskant', 'hex', 169, () => hexagon(8)),
  make('269', 'Stor stjerne', 'hex', 541, () => star(10)),
  make('270', 'Lille stjerne', 'hex', 181, () => star(6)),
  make('221', 'Stor rund', 'ring', 631, () => round(14)),
  make('316', 'Mellem rund', 'ring', 397, () => round(11)),
  make('222', 'Lille rund', 'ring', 169, () => round(7)),
  make('233', 'Stort hjerte', 'heart', 591, () => heart(17)),
  make('236', 'Lille hjerte', 'heart', 121, () => heart(7)),
];

export const MAX_JOINED = 4;

export function boardBySku(sku: string): Board {
  const board = boards.find((b) => b.sku === sku);
  if (!board) throw new Error(`Unknown pegboard ${sku}`);
  return board;
}

const layouts = new Map<string, Layout>();

/** All pegs of the chosen boards, moved so the smallest coordinate is 0. Peg order is stable: designs index into it. */
export function layoutOf({ sku, nx, ny }: BoardChoice): Layout {
  const key = `${sku}/${String(nx)}/${String(ny)}`;
  const known = layouts.get(key);
  if (known) return known;
  const board = boardBySku(sku);
  let pegs: Point[];
  let plate: number[];
  if (board.joins && nx * ny > 1) {
    const n = board.joins;
    pegs = Array.from({ length: nx * ny * n * n }, (_, i) => [
      i % (nx * n),
      Math.floor(i / (nx * n)),
    ]);
    plate = pegs.map(([x, y]) => Math.floor(y / n) * nx + Math.floor(x / n));
  } else {
    const raw = board.pegs();
    const x0 = Math.min(...raw.map((p) => p[0]));
    const y0 = Math.min(...raw.map((p) => p[1]));
    pegs = raw.map(([x, y]) => [x - x0, y - y0]);
    plate = pegs.map(() => 0);
  }
  const layout: Layout = {
    board,
    pegs,
    plate,
    width: Math.max(...pegs.map((p) => p[0])) + 1,
    height: Math.max(...pegs.map((p) => p[1])) + 1,
  };
  layouts.set(key, layout);
  return layout;
}

/** The fewest square boards that hold a design of this many pegs. */
export function boardsFor(width: number, height: number): BoardChoice {
  if (width <= 14 && height <= 14) return { sku: '220', nx: 1, ny: 1 };
  return { sku: '234', nx: Math.ceil(width / 29), ny: Math.ceil(height / 29) };
}

/** Peg indices that touch each peg, for filling areas. */
export function neighbours(layout: Layout): number[][] {
  const cells = new Map<string, number[]>();
  const key = (x: number, y: number) => `${String(Math.floor(x))},${String(Math.floor(y))}`;
  layout.pegs.forEach(([x, y], i) => {
    const k = key(x, y);
    const list = cells.get(k);
    if (list) list.push(i);
    else cells.set(k, [i]);
  });
  return layout.pegs.map(([x, y], i) => {
    const near: number[] = [];
    for (let dx = -1; dx <= 1; dx++)
      for (let dy = -1; dy <= 1; dy++)
        for (const j of cells.get(key(x + dx, y + dy)) ?? []) {
          const p = layout.pegs[j];
          if (j !== i && p && Math.hypot(p[0] - x, p[1] - y) < 1.2) near.push(j);
        }
    return near;
  });
}
