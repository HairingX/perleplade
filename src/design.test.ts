import { describe, expect, it } from 'vitest';
import { countColours, emptyDesign, extent, fromFile, placeRows, toFile } from './design';
import { patterns } from './patterns';

describe('designs', () => {
  it('centres rows on the smallest boards', () => {
    const p = placeRows([
      ['05', ''],
      ['', '01'],
    ]);
    expect(p.board.sku).toBe('220');
    expect(p.beads[6 * 14 + 6]).toBe('05');
    expect(p.beads[7 * 14 + 7]).toBe('01');
  });
  it('contains the Santa pattern', () => {
    const santa = patterns[0];
    if (!santa) throw new Error('missing');
    expect(santa.board).toEqual({ sku: '234', nx: 2, ny: 2 });
    expect(extent(santa)).toMatchObject({ width: 56, height: 58 });
    expect(santa.beads.filter(Boolean)).toHaveLength(1946);
    expect(countColours(santa.beads)[0]).toEqual(['05', 534]);
  });
  it('survives being saved to a file, without the photo', () => {
    const d = emptyDesign({ sku: '236', nx: 1, ny: 1 }, 'Hjerte');
    d.beads[3] = '05';
    d.photo = { url: 'data:private', x: 0, y: 0, width: 1, height: 1 };
    expect(toFile(d)).not.toContain('private');
    expect(fromFile(toFile(d))).toMatchObject({ title: 'Hjerte', board: d.board, beads: d.beads });
  });
  it.each([
    'no json',
    'null',
    '{}',
    '{"app":"perleplade","board":{"sku":"x","nx":1,"ny":1},"beads":""}',
    '{"app":"perleplade","board":{"sku":"236","nx":3,"ny":1},"beads":""}',
    '{"app":"perleplade","board":{"sku":"234","nx":1e9,"ny":1},"beads":""}',
    '{"app":"perleplade","board":{"sku":"236","nx":1,"ny":1},"beads":"05"}',
  ])('refuses a file that is not a pattern: %s', (text) => {
    expect(fromFile(text)).toBeNull();
  });
});
