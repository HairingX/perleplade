import { describe, expect, it } from 'vitest';
import { colour } from '../colours';
import santa from '../patterns/julemand.json';
import { analyze, AnalysisError } from './analyze';
import type { Photo } from './image';

/** Draws shaded beads on a soft background, tilted, with a cast shadow: a stand-in for a photo. */
function fakePhoto(rows: string[][], pitch: number, degrees: number): Photo {
  const t = (degrees * Math.PI) / 180;
  const w = Math.round((rows[0]?.length ?? 0) * pitch * 1.35);
  const h = Math.round(rows.length * pitch * 1.35);
  const data = new Uint8ClampedArray(w * h * 4);
  const noise = (i: number) => ((Math.imul(i + 1, 2654435761) >>> 24) % 7) - 3;
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      const dx = (x - w / 2) / pitch;
      const dy = (y - h / 2) / pitch;
      const u = Math.cos(t) * dx + Math.sin(t) * dy + (rows[0]?.length ?? 0) / 2;
      const v = -Math.sin(t) * dx + Math.cos(t) * dy + rows.length / 2;
      const id = rows[Math.floor(v)]?.[Math.floor(u)];
      const fx = u - Math.floor(u) - 0.5;
      const fy = v - Math.floor(v) - 0.5;
      const r = Math.hypot(fx, fy);
      let rgb = [120 + (60 * x) / w, 112 + (55 * x) / w, 105 + (50 * y) / h];
      if (id && r < 0.49) {
        const light = (1 - 0.25 * (x / w)) * (1 - 2.2 * Math.max(0, r - 0.36)) - 0.25 * (fx + fy);
        rgb = r < 0.17 ? rgb.map((c) => c * 0.45) : colour(id).rgb.map((c) => c * light + 6);
      }
      const n = noise(y * w + x);
      data.set([...rgb.map((c) => c + n), 255], 4 * (y * w + x));
    }
  return { w, h, data };
}

const upper = santa.rows.slice(8, 36).map((r) =>
  r
    .split(' ')
    .slice(14, 42)
    .map((v) => (v === '.' ? '' : v)),
);

describe('reading a photo', () => {
  it.each([
    [24, 0],
    [30, 6],
  ])(
    'finds every bead at %i pixels per bead, tilted %i degrees',
    (pitch, tilt) => {
      const { rows, doubtful } = analyze(fakePhoto(upper, pitch, tilt));
      expect([rows[0]?.length, rows.length]).toEqual([28, 28]);
      // A bead close to the background colour may be missed, but then it must be pointed out.
      const unsure = new Set(doubtful.map(String));
      const missed = upper.flatMap((row, r) =>
        row.flatMap((v, c) => (Boolean(v) === Boolean(rows[r]?.[c]) ? [] : [String([r, c])])),
      );
      expect(missed.length).toBeLessThanOrEqual(1);
      expect(missed.filter((m) => !unsure.has(m))).toEqual([]);
      const wrong = rows.flat().filter((v, i) => v !== upper.flat()[i]);
      expect(wrong.length).toBeLessThan(0.05 * 28 * 28);
    },
    60000,
  );

  it('says so when there are no beads', () => {
    const photo = fakePhoto(
      [new Array<string>(20).fill('')].concat(Array.from({ length: 19 }, () => [])),
      24,
      0,
    );
    expect(() => analyze(photo)).toThrow(AnalysisError);
  }, 60000);
});
