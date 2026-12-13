/** Small image toolbox: single-channel float planes and the filters the bead finder needs. */
export interface Plane {
  w: number;
  h: number;
  d: Float32Array;
}
export interface Photo {
  w: number;
  h: number;
  /** RGBA, as in ImageData. */
  data: Uint8ClampedArray;
}
export const plane = (w: number, h: number): Plane => ({ w, h, d: new Float32Array(w * h) });
/** Array read for indices known to be in range. */
export const at = (a: ArrayLike<number>, i: number) => a[i] as number;
/** The same for planes only: keeping the array type fixed lets the browser compile it well. */
export const px = (a: Float32Array, i: number) => a[i] as number;

function kernelPass(src: Float32Array, w: number, h: number, kernel: Float32Array): Float32Array {
  // Filters along x and writes transposed, so two passes give a full 2-D blur.
  const out = new Float32Array(w * h);
  const r = (kernel.length - 1) / 2;
  const line = new Float32Array(w + 2 * r);
  for (let y = 0; y < h; y++) {
    const o = y * w;
    for (let x = -r; x < w + r; x++) line[x + r] = px(src, o + Math.min(w - 1, Math.max(0, x)));
    for (let x = 0; x < w; x++) {
      let s = 0;
      for (let k = 0; k < kernel.length; k++) s += px(line, x + k) * px(kernel, k);
      out[x * h + y] = s;
    }
  }
  return out;
}
function boxPass(src: Float32Array, w: number, h: number, r: number): Float32Array {
  const out = new Float32Array(w * h);
  const n = 2 * r + 1;
  for (let y = 0; y < h; y++) {
    const o = y * w;
    const get = (x: number) => px(src, o + Math.min(w - 1, Math.max(0, x)));
    let s = 0;
    for (let x = -r; x <= r; x++) s += get(x);
    for (let x = 0; x < w; x++) {
      out[x * h + y] = s / n;
      s += get(x + r + 1) - get(x - r);
    }
  }
  return out;
}
export function blur(p: Plane, sigma: number): Plane {
  let d = p.d;
  if (sigma < 4) {
    const r = Math.max(1, Math.ceil(3 * sigma));
    const k = Float32Array.from({ length: 2 * r + 1 }, (_, i) =>
      Math.exp(-((i - r) ** 2) / (2 * sigma * sigma)),
    );
    const sum = k.reduce((a, b) => a + b, 0);
    for (let i = 0; i < k.length; i++) k[i] = at(k, i) / sum;
    d = kernelPass(kernelPass(d, p.w, p.h, k), p.h, p.w, k);
  } else {
    // Three box filters are a close and much faster stand-in for a wide Gaussian.
    const r = Math.max(1, Math.round((Math.sqrt(4 * sigma * sigma + 1) - 1) / 2));
    for (let i = 0; i < 3; i++) d = boxPass(boxPass(d, p.w, p.h, r), p.h, p.w, r);
  }
  return { w: p.w, h: p.h, d };
}

/** Horizontal and vertical Sobel gradients. */
export function gradients({ w, h, d }: Plane): { gx: Plane; gy: Plane } {
  const gx = plane(w, h);
  const gy = plane(w, h);
  for (let y = 0; y < h; y++) {
    const u = Math.max(0, y - 1) * w;
    const m = y * w;
    const l = Math.min(h - 1, y + 1) * w;
    for (let x = 0; x < w; x++) {
      const a = Math.max(0, x - 1);
      const b = Math.min(w - 1, x + 1);
      const ul = px(d, u + a);
      const ur = px(d, u + b);
      const ll = px(d, l + a);
      const lr = px(d, l + b);
      gx.d[m + x] = ur + 2 * px(d, m + b) + lr - ul - 2 * px(d, m + a) - ll;
      gy.d[m + x] = ll + 2 * px(d, l + x) + lr - ul - 2 * px(d, u + x) - ur;
    }
  }
  return { gx, gy };
}

export function grey({ w, h, data }: Photo): Plane {
  const out = plane(w, h);
  for (let i = 0; i < out.d.length; i++)
    out.d[i] = 0.299 * at(data, 4 * i) + 0.587 * at(data, 4 * i + 1) + 0.114 * at(data, 4 * i + 2);
  return out;
}

export function crop(p: Plane, x0: number, y0: number, w: number, h: number): Plane {
  const out = plane(w, h);
  for (let y = 0; y < h; y++)
    out.d.set(p.d.subarray((y + y0) * p.w + x0, (y + y0) * p.w + x0 + w), y * w);
  return out;
}

/** Builds a photo by looking up, for every output pixel, a (fractional) position in the source. */
export function warpPhoto(
  src: Photo,
  w: number,
  h: number,
  from: (x: number, y: number) => readonly [number, number],
): Photo {
  const data = new Uint8ClampedArray(w * h * 4);
  for (let y = 0, o = 0; y < h; y++)
    for (let x = 0; x < w; x++, o += 4) {
      const [fx, fy] = from(x, y);
      const sx = Math.min(src.w - 1.001, Math.max(0, fx));
      const sy = Math.min(src.h - 1.001, Math.max(0, fy));
      const ix = Math.floor(sx);
      const iy = Math.floor(sy);
      const ax = sx - ix;
      const ay = sy - iy;
      const i = 4 * (iy * src.w + ix);
      const j = i + 4 * src.w;
      for (let c = 0; c < 3; c++)
        data[o + c] =
          (1 - ay) * ((1 - ax) * at(src.data, i + c) + ax * at(src.data, i + 4 + c)) +
          ay * ((1 - ax) * at(src.data, j + c) + ax * at(src.data, j + 4 + c));
      data[o + 3] = 255;
    }
  return { w, h, data };
}

/** Resizes by any factor; shrinking averages so fine detail does not turn into noise. */
export function resize(src: Photo, factor: number): Photo {
  const w = Math.round(src.w * factor);
  const h = Math.round(src.h * factor);
  if (factor >= 1)
    return warpPhoto(src, w, h, (x, y) => [(x + 0.5) / factor - 0.5, (y + 0.5) / factor - 0.5]);
  const data = new Uint8ClampedArray(w * h * 4);
  const rows = (n: number, size: number) =>
    Array.from({ length: n }, (_, i) => {
      const a = (i * size) / n;
      const b = ((i + 1) * size) / n;
      const list: [number, number][] = [];
      for (let k = Math.floor(a); k < Math.min(size, Math.ceil(b)); k++)
        list.push([k, (Math.min(b, k + 1) - Math.max(a, k)) / (b - a)]);
      return list;
    });
  const xs = rows(w, src.w);
  const ys = rows(h, src.h);
  ys.forEach((yl, y) => {
    xs.forEach((xl, x) => {
      let r = 0;
      let g = 0;
      let b = 0;
      for (const [sy, wy] of yl)
        for (const [sx, wx] of xl) {
          const i = 4 * (sy * src.w + sx);
          r += wy * wx * at(src.data, i);
          g += wy * wx * at(src.data, i + 1);
          b += wy * wx * at(src.data, i + 2);
        }
      data.set([r, g, b, 255], 4 * (y * w + x));
    });
  });
  return { w, h, data };
}

/** Turns the photo by an angle in degrees, growing the canvas so nothing is cut off. */
export function rotate(src: Photo, degrees: number): Photo {
  const t = (degrees * Math.PI) / 180;
  const c = Math.cos(t);
  const s = Math.sin(t);
  const w = Math.floor(src.w * Math.abs(c) + src.h * Math.abs(s));
  const h = Math.floor(src.h * Math.abs(c) + src.w * Math.abs(s));
  return warpPhoto(src, w, h, (x, y) => {
    const dx = x - w / 2;
    const dy = y - h / 2;
    return [c * dx - s * dy + src.w / 2, s * dx + c * dy + src.h / 2];
  });
}

export function median(values: number[]): number {
  if (!values.length) return 0;
  const v = values.sort((a, b) => a - b);
  const m = v.length >> 1;
  return v.length % 2 ? at(v, m) : (at(v, m - 1) + at(v, m)) / 2;
}
export function quantile(values: ArrayLike<number>, q: number, limit = 60000): number {
  const step = Math.max(1, Math.floor(values.length / limit));
  const v: number[] = [];
  for (let i = 0; i < values.length; i += step) v.push(at(values, i));
  v.sort((a, b) => a - b);
  return at(v, Math.min(v.length - 1, Math.floor(q * v.length)));
}
