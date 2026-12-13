import { type BoardChoice, boardBySku, boardsFor, layoutOf, MAX_JOINED } from './boards';
import { isColour } from './colours';

export interface DesignPhoto {
  /** The straightened photo as a data URL; it never leaves the device. */
  url: string;
  /** Where the photo lies on the board, in pegs. */
  x: number;
  y: number;
  width: number;
  height: number;
}
export interface Design {
  id: string;
  title: string;
  board: BoardChoice;
  /** One colour number per peg in the board's peg order; '' is empty. */
  beads: string[];
  updated: number;
  /** Pegs the photo analysis was unsure about. */
  doubtful?: number[];
  photo?: DesignPhoto;
}

/** crypto.randomUUID only exists on https; this also works when the app is tried on the home network. */
export const newId = () =>
  Array.from(crypto.getRandomValues(new Uint8Array(16)), (b) =>
    b.toString(16).padStart(2, '0'),
  ).join('');

export function emptyDesign(board: BoardChoice, title: string): Design {
  return {
    id: newId(),
    title,
    board,
    beads: layoutOf(board).pegs.map(() => ''),
    updated: Date.now(),
  };
}

/** Puts rows of colours in the middle of the smallest square boards that hold them. */
export function placeRows(rows: string[][]) {
  const height = rows.length;
  const width = Math.max(...rows.map((r) => r.length));
  const board = boardsFor(width, height);
  const layout = layoutOf(board);
  const x = Math.floor((layout.width - width) / 2);
  const y = Math.floor((layout.height - height) / 2);
  const peg = (r: number, c: number) => (r + y) * layout.width + c + x;
  const beads = layout.pegs.map(() => '');
  rows.forEach((row, r) => {
    row.forEach((v, c) => {
      beads[peg(r, c)] = v;
    });
  });
  return { board, beads, peg, x, y, width, height };
}

export function countColours(beads: readonly string[]): [id: string, count: number][] {
  const counts = new Map<string, number>();
  for (const b of beads) if (b) counts.set(b, (counts.get(b) ?? 0) + 1);
  return [...counts].sort((a, b) => b[1] - a[1]);
}

/** Size of the beads themselves, in pegs; null for an empty board. */
export function extent({ board, beads }: Pick<Design, 'board' | 'beads'>) {
  const used = layoutOf(board).pegs.filter((_, i) => beads[i]);
  if (!used.length) return null;
  const xs = used.map((p) => p[0]);
  const ys = used.map((p) => p[1]);
  const x = Math.min(...xs);
  const y = Math.min(...ys);
  return { x, y, width: Math.max(...xs) - x + 1, height: Math.max(...ys) - y + 1 };
}

export function toFile({ title, board, beads }: Design): string {
  return JSON.stringify({ app: 'perleplade', version: 1, title, board, beads: beads.join(',') });
}

/** Reads a saved pattern file, or null when it is not one. */
export function fromFile(text: string): Design | null {
  try {
    const raw = JSON.parse(text) as Record<string, unknown>;
    const board = raw.board as Partial<BoardChoice> | undefined;
    if (raw.app !== 'perleplade' || typeof raw.beads !== 'string' || !board) return null;
    const { sku, nx, ny } = board;
    const whole = (v: unknown): v is number => Number.isInteger(v) && (v as number) >= 1;
    if (typeof sku !== 'string' || !whole(nx) || !whole(ny)) return null;
    if (nx > 2 * MAX_JOINED || ny > 2 * MAX_JOINED) return null;
    const joined = boardBySku(sku).joins !== null;
    if (!joined && nx * ny > 1) return null;
    const design = emptyDesign(
      { sku, nx, ny },
      typeof raw.title === 'string' ? raw.title : 'Mønster',
    );
    const beads = raw.beads.split(',');
    if (beads.length !== design.beads.length || !beads.every((b) => b === '' || isColour(b)))
      return null;
    return { ...design, beads };
  } catch {
    return null;
  }
}
