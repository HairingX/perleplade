import { type Layout, layoutOf } from './boards';
import { colour, css } from './colours';
import { type Design, extent } from './design';

export interface View {
  /** Pixels per peg, and where peg 0,0's cell starts. */
  scale: number;
  x: number;
  y: number;
}
export interface DrawOptions {
  pegs?: boolean;
  /** Peg radius as a share of the pitch. */
  pegSize?: number;
  /** Only this colour is shown in full. */
  highlight?: string | null;
  /** Only this physical board is shown. */
  plate?: number | null;
  marked?: ReadonlySet<number>;
}

const TAU = Math.PI * 2;
const isDark = (id: string) => colour(id).lab[0] < 30;

function bead(c: CanvasRenderingContext2D, x: number, y: number, s: number, id: string) {
  const r = s * 0.485;
  c.beginPath();
  c.arc(x, y, r, 0, TAU);
  c.moveTo(x + s * 0.17, y);
  c.arc(x, y, s * 0.17, 0, TAU, true);
  c.fillStyle = css(id);
  c.fill();
  if (s < 9) return;
  c.strokeStyle = isDark(id) ? '#ffffff30' : '#00000038';
  c.lineWidth = s * 0.05;
  for (const ring of [r - s * 0.025, s * 0.19]) {
    c.beginPath();
    c.arc(x, y, ring, 0, TAU);
    c.stroke();
  }
  c.strokeStyle = isDark(id) ? '#ffffff40' : '#ffffff75';
  c.lineWidth = s * 0.06;
  c.lineCap = 'round';
  c.beginPath();
  c.arc(x, y, s * 0.34, 3.5, 4.6);
  c.stroke();
}

export function drawBeads(
  c: CanvasRenderingContext2D,
  layout: Layout,
  beads: readonly string[],
  { scale: s, x, y }: View,
  { pegs = false, pegSize = 0.15, highlight = null, plate = null, marked }: DrawOptions = {},
) {
  layout.pegs.forEach(([px, py], i) => {
    if (plate !== null && layout.plate[i] !== plate) return;
    const cx = x + (px + 0.5) * s;
    const cy = y + (py + 0.5) * s;
    if (cx < -s || cy < -s || cx > c.canvas.width + s || cy > c.canvas.height + s) return;
    const id = beads[i];
    if (id) {
      c.globalAlpha = highlight && highlight !== id ? 0.13 : 1;
      bead(c, cx, cy, s, id);
      c.globalAlpha = 1;
    } else if (pegs) {
      c.beginPath();
      c.arc(cx, cy, s * pegSize, 0, TAU);
      c.fillStyle = '#7f8c88a0';
      c.fill();
    }
    if (marked?.has(i)) {
      c.strokeStyle = '#e0218a';
      c.lineWidth = Math.max(1.5, s * 0.08);
      c.strokeRect(cx - s / 2, cy - s / 2, s, s);
    }
  });
}

/** The beads alone on a transparent background. */
export function designImage(design: Design, beadSize: number): HTMLCanvasElement {
  const box = extent(design) ?? { x: 0, y: 0, width: 1, height: 1 };
  const canvas = document.createElement('canvas');
  canvas.width = Math.ceil(box.width * beadSize);
  canvas.height = Math.ceil(box.height * beadSize);
  const c = canvas.getContext('2d');
  if (c)
    drawBeads(c, layoutOf(design.board), design.beads, {
      scale: beadSize,
      x: -box.x * beadSize,
      y: -box.y * beadSize,
    });
  return canvas;
}
