/** From a picked photo to a design. Everything happens on the device. */
import { type Design, emptyDesign, placeRows } from './design';
import type { Pattern } from './vision/analyze';
import type { Photo } from './vision/image';
import type { Reply } from './vision/worker';

const LARGEST = 2500;

async function readPhoto(file: Blob): Promise<Photo> {
  const url = URL.createObjectURL(file);
  try {
    // An <img> element reads every format the device can show and turns the photo the right way up.
    const img = new Image();
    img.src = url;
    await img.decode();
    const k = Math.min(1, LARGEST / Math.max(img.naturalWidth, img.naturalHeight));
    const canvas = document.createElement('canvas');
    canvas.width = Math.round(img.naturalWidth * k);
    canvas.height = Math.round(img.naturalHeight * k);
    const c = canvas.getContext('2d', { willReadFrequently: true });
    if (!c) throw new Error('no-canvas');
    c.imageSmoothingQuality = 'high';
    c.drawImage(img, 0, 0, canvas.width, canvas.height);
    const { data } = c.getImageData(0, 0, canvas.width, canvas.height);
    return { w: canvas.width, h: canvas.height, data };
  } finally {
    URL.revokeObjectURL(url);
  }
}

function toUrl({ w, h, data }: Photo): string {
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  canvas.getContext('2d')?.putImageData(new ImageData(new Uint8ClampedArray(data), w, h), 0, 0);
  return canvas.toDataURL('image/jpeg', 0.8);
}

export function designFrom(pattern: Pattern, photoUrl: string): Design {
  const { board, beads, peg, x, y, width, height } = placeRows(pattern.rows);
  return {
    ...emptyDesign(board, 'Fra foto'),
    beads,
    doubtful: pattern.doubtful.map(([r, c]) => peg(r, c)),
    photo: { url: photoUrl, x, y, width, height },
  };
}

export async function designFromPhoto(
  file: Blob,
  onProgress: (share: number) => void,
): Promise<Design> {
  const photo = await readPhoto(file);
  const worker = new Worker(new URL('./vision/worker.ts', import.meta.url), { type: 'module' });
  try {
    const pattern = await new Promise<Pattern>((resolve, reject) => {
      worker.onmessage = ({ data }: MessageEvent<Reply>) => {
        if (data.type === 'progress') onProgress(data.share);
        else if (data.type === 'done') resolve(data.pattern);
        else reject(new Error(data.reason));
      };
      worker.onerror = (e) => {
        reject(new Error(e.message));
      };
      worker.postMessage(photo, [photo.data.buffer]);
    });
    return designFrom(pattern, toUrl(pattern.photo));
  } finally {
    worker.terminate();
  }
}
