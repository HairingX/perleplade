import { describe, expect, it, test } from 'vitest';
import { boards, boardsFor, layoutOf, neighbours } from './boards';

describe('pegboards', () => {
  test.each(boards.map((b) => [b.name, b] as const))(
    '%s has the peg count Hama publishes',
    (_, b) => {
      expect(b.pegs()).toHaveLength(b.count);
    },
  );
  test.each(boards.map((b) => [b.name, b] as const))(
    '%s has no pegs closer than a bead',
    (_, b) => {
      const pegs = b.pegs();
      let least = Infinity;
      pegs.forEach((p, i) => {
        pegs.slice(i + 1).forEach((q) => {
          least = Math.min(least, Math.hypot(p[0] - q[0], p[1] - q[1]));
        });
      });
      expect(least).toBeGreaterThan(0.95);
    },
  );
  it('joins large squares into one grid', () => {
    const l = layoutOf({ sku: '234', nx: 2, ny: 2 });
    expect([l.width, l.height, l.pegs.length]).toEqual([58, 58, 3364]);
    expect([l.plate[0], l.plate[29], l.plate[29 * 58], l.plate.at(-1)]).toEqual([0, 1, 2, 3]);
  });
  it('finds the fewest boards for a size', () => {
    expect(boardsFor(14, 9)).toEqual({ sku: '220', nx: 1, ny: 1 });
    expect(boardsFor(56, 58)).toEqual({ sku: '234', nx: 2, ny: 2 });
    expect(boardsFor(30, 10)).toEqual({ sku: '234', nx: 2, ny: 1 });
  });
  it('knows which pegs touch', () => {
    const count = (sku: string) =>
      Math.max(...neighbours(layoutOf({ sku, nx: 1, ny: 1 })).map((n) => n.length));
    expect(count('220')).toBe(4);
    expect(count('223')).toBe(6);
  });
});
