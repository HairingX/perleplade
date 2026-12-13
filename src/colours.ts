/** The Hama Midi palette. RGB is read from Hama's printed colour chart, so it is approximate. */
import raw from './palette.json';

export type Rgb = readonly [number, number, number];
export type Lab = readonly [number, number, number];
export interface Colour {
  id: string;
  name: string;
  rgb: Rgb;
  lab: Lab;
  /** standard = the colours in Hama's own basic and pastel mixes; special = translucent, neon, metal, glow. */
  group: 'standard' | 'extra' | 'special';
}

const linear = (v: number) => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4);
const gamma = (v: number) => (v <= 0.0031308 ? v * 12.92 : 1.055 * v ** (1 / 2.4) - 0.055);
const f = (t: number) => (t > 0.008856 ? Math.cbrt(t) : 7.787 * t + 16 / 116);
const finv = (t: number) => (t > 0.206893 ? t ** 3 : (t - 16 / 116) / 7.787);
const toLinear = Float32Array.from({ length: 256 }, (_, i) => linear(i / 255));

export function linearToLab(r: number, g: number, b: number): Lab {
  const x = f((0.412453 * r + 0.35758 * g + 0.180423 * b) / 0.950456);
  const y = f(0.212671 * r + 0.71516 * g + 0.072169 * b);
  const z = f((0.019334 * r + 0.119193 * g + 0.950227 * b) / 1.088754);
  return [116 * y - 16, 500 * (x - y), 200 * (y - z)];
}
export function labToLinear([L, a, b]: Lab): [number, number, number] {
  const fy = (L + 16) / 116;
  const x = finv(fy + a / 500) * 0.950456;
  const y = finv(fy);
  const z = finv(fy - b / 200) * 1.088754;
  return [
    3.240479 * x - 1.53715 * y - 0.498535 * z,
    -0.969256 * x + 1.875991 * y + 0.041556 * z,
    0.055648 * x - 0.204043 * y + 1.057311 * z,
  ];
}
/** Channels are 0-255. */
export function rgbToLab(r: number, g: number, b: number): Lab {
  return linearToLab(toLinear[r] ?? 0, toLinear[g] ?? 0, toLinear[b] ?? 0);
}
export const linearToByte = (v: number) => Math.round(255 * gamma(Math.min(1, Math.max(0, v))));

export const colours: readonly Colour[] = raw.map((c) => {
  const [r = 0, g = 0, b = 0] = c.rgb;
  return {
    id: c.id,
    name: c.name,
    rgb: [r, g, b],
    lab: rgbToLab(r, g, b),
    group: c.group as Colour['group'],
  };
});
const byId = new Map(colours.map((c) => [c.id, c]));
export function colour(id: string): Colour {
  const c = byId.get(id);
  if (!c) throw new Error(`Unknown Hama colour ${id}`);
  return c;
}
export const isColour = (id: string) => byId.has(id);
export const css = (id: string) => `rgb(${colour(id).rgb.join(' ')})`;

/** CIEDE2000 colour difference; kL above 1 makes lightness count less. */
export function difference([L1, a1, b1]: Lab, [L2, a2, b2]: Lab, kL = 1): number {
  const deg = 180 / Math.PI;
  const sin = (d: number) => Math.sin(d / deg);
  const cos = (d: number) => Math.cos(d / deg);
  const cb = ((Math.hypot(a1, b1) + Math.hypot(a2, b2)) / 2) ** 7;
  const G = 0.5 * (1 - Math.sqrt(cb / (cb + 25 ** 7)));
  const A1 = a1 * (1 + G);
  const A2 = a2 * (1 + G);
  const C1 = Math.hypot(A1, b1);
  const C2 = Math.hypot(A2, b2);
  const h1 = (Math.atan2(b1, A1) * deg + 360) % 360;
  const h2 = (Math.atan2(b2, A2) * deg + 360) % 360;
  const grey = C1 * C2 === 0;
  const dh = grey ? 0 : ((h2 - h1 + 540) % 360) - 180;
  const hm = grey ? h1 + h2 : (h1 + dh / 2 + 360) % 360;
  const dH = 2 * Math.sqrt(C1 * C2) * sin(dh / 2);
  const Lm = ((L1 + L2) / 2 - 50) ** 2;
  const Cm = (C1 + C2) / 2;
  const T =
    1 - 0.17 * cos(hm - 30) + 0.24 * cos(2 * hm) + 0.32 * cos(3 * hm + 6) - 0.2 * cos(4 * hm - 63);
  const l = (L2 - L1) / (kL * (1 + (0.015 * Lm) / Math.sqrt(20 + Lm)));
  const c = (C2 - C1) / (1 + 0.045 * Cm);
  const h = dH / (1 + 0.015 * Cm * T);
  const Rc = 2 * Math.sqrt(Cm ** 7 / (Cm ** 7 + 25 ** 7));
  const Rt = -Rc * sin(60 * Math.exp(-(((hm - 275) / 25) ** 2)));
  return Math.sqrt(l * l + c * c + h * h + Rt * c * h);
}

/** Hama colours ranked by likeness. Photos hold shadow, so lightness counts half; rarer colours must fit clearly better. */
export function rank(lab: Lab, extraPenalty = 5): { id: string; distance: number }[] {
  return colours
    .filter((c) => c.group !== 'special')
    .map((c) => ({
      id: c.id,
      distance: difference(lab, c.lab, 2) + (c.group === 'standard' ? 0 : extraPenalty),
    }))
    .sort((a, b) => a.distance - b.distance);
}

/** The nearest darker (-1) or lighter (1) bead of the same kind of colour. */
export function shade(id: string, direction: 1 | -1): string | null {
  const from = colour(id).lab;
  const chroma = Math.hypot(from[1], from[2]);
  const hue = Math.atan2(from[2], from[1]);
  let best: string | null = null;
  let cost = Infinity;
  for (const c of colours) {
    if (c.group === 'special' || c.id === id) continue;
    const step = (c.lab[0] - from[0]) * direction;
    const ch = Math.hypot(c.lab[1], c.lab[2]);
    let dh = Math.abs(Math.atan2(c.lab[2], c.lab[1]) - hue) * (180 / Math.PI);
    dh = Math.min(dh, 360 - dh);
    if (step <= 2 || (chroma < 12 ? ch >= 12 : ch < 12 || dh >= 28)) continue;
    const price =
      step +
      (chroma < 12 ? 0 : 0.6 * dh) +
      0.7 * Math.abs(ch - chroma) +
      (c.group === 'standard' ? 0 : 8);
    if (price < cost) [best, cost] = [c.id, price];
  }
  return best;
}
