import { describe, expect, it } from 'vitest';
import {
  colour,
  colours,
  difference,
  labToLinear,
  linearToByte,
  rank,
  rgbToLab,
  shade,
} from './colours';

describe('colours', () => {
  it('matches published CIEDE2000 reference values', () => {
    expect(difference([50, 2.6772, -79.7751], [50, 0, -82.7485])).toBeCloseTo(2.0425, 3);
    expect(difference([50, 2.5, 0], [73, 25, -18])).toBeCloseTo(27.1492, 3);
    expect(difference([2.0776, 0.0795, -1.135], [0.9033, -0.0636, -0.5514])).toBeCloseTo(0.9082, 3);
  });
  it('converts to Lab and back', () => {
    for (const c of colours)
      expect(labToLinear(rgbToLab(...c.rgb)).map(linearToByte)).toEqual([...c.rgb]);
  });
  it('turns slightly lighter and darker reds into the standard red', () => {
    const [r, g, b] = colour('05').rgb;
    for (const k of [0.85, 1, 1.12])
      expect(rank(rgbToLab(Math.round(r * k), Math.round(g * k), Math.round(b * k)))[0]?.id).toBe(
        '05',
      );
  });
  it('steps to darker and lighter beads', () => {
    expect([shade('05', -1), shade('05', 1), shade('17', 1), shade('18', -1)]).toEqual([
      '22',
      '04',
      '70',
      null,
    ]);
  });
});
