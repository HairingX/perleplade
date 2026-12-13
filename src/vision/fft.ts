import { at, type Plane, plane } from './image';

/** In-place radix-2 transform of one line; length must be a power of two. */
function transform(re: Float64Array, im: Float64Array, inverse: boolean) {
  const n = re.length;
  for (let i = 1, j = 0; i < n; i++) {
    let bit = n >> 1;
    for (; j & bit; bit >>= 1) j ^= bit;
    j ^= bit;
    if (i < j) {
      [re[i], re[j]] = [at(re, j), at(re, i)];
      [im[i], im[j]] = [at(im, j), at(im, i)];
    }
  }
  for (let len = 2; len <= n; len <<= 1) {
    const t = ((inverse ? 2 : -2) * Math.PI) / len;
    for (let k = 0; k < len / 2; k++) {
      const c = Math.cos(t * k);
      const s = Math.sin(t * k);
      for (let i = k; i < n; i += len) {
        const j = i + len / 2;
        const r = at(re, j) * c - at(im, j) * s;
        const m = at(re, j) * s + at(im, j) * c;
        re[j] = at(re, i) - r;
        im[j] = at(im, i) - m;
        re[i] = at(re, i) + r;
        im[i] = at(im, i) + m;
      }
    }
  }
}

/** Autocorrelation, centred in the result and scaled so the centre is 1. */
export function autocorrelation(p: Plane): Plane {
  let n = 1;
  while (n < 2 * Math.max(p.w, p.h)) n <<= 1;
  const re = new Float64Array(n * n);
  const im = new Float64Array(n * n);
  for (let y = 0; y < p.h; y++) for (let x = 0; x < p.w; x++) re[y * n + x] = at(p.d, y * p.w + x);
  const lr = new Float64Array(n);
  const li = new Float64Array(n);
  const both = (inverse: boolean) => {
    for (const [line, step] of [
      [n, 1],
      [1, n],
    ] as const)
      for (let a = 0; a < n; a++) {
        for (let b = 0; b < n; b++) {
          lr[b] = at(re, a * line + b * step);
          li[b] = at(im, a * line + b * step);
        }
        transform(lr, li, inverse);
        for (let b = 0; b < n; b++) {
          re[a * line + b * step] = at(lr, b);
          im[a * line + b * step] = at(li, b);
        }
      }
  };
  both(false);
  for (let i = 0; i < re.length; i++) {
    re[i] = at(re, i) ** 2 + at(im, i) ** 2;
    im[i] = 0;
  }
  both(true);
  const out = plane(n, n);
  const top = at(re, 0) || 1;
  for (let y = 0; y < n; y++)
    for (let x = 0; x < n; x++)
      out.d[((y + n / 2) % n) * n + ((x + n / 2) % n)] = at(re, y * n + x) / top;
  return out;
}
