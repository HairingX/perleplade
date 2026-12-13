import { type PointerEvent, useCallback, useEffect, useMemo, useRef } from 'react';
import { type Layout, neighbours } from '../boards';
import type { DesignPhoto } from '../design';
import { drawBeads, type View } from '../draw';

export type Tool = 'move' | 'paint' | 'fill' | 'erase';
interface Props {
  layout: Layout;
  beads: readonly string[];
  tool: Tool;
  colour: string;
  highlight: string | null;
  plate: number | null;
  marked: ReadonlySet<number>;
  photo: DesignPhoto | null;
  onChange: (beads: string[]) => void;
  onPick: (id: string | null) => void;
}

/** Room below the board for the zoom buttons. */
const BUTTONS = 52;

/** The board: draw with one finger, move and zoom with two (or with the hand tool or wheel). */
export function Stage(props: Props) {
  const { layout, beads, plate, photo } = props;
  const canvas = useRef<HTMLCanvasElement>(null);
  const view = useRef<View>({ scale: 10, x: 0, y: 0 });
  const image = useRef<HTMLImageElement | null>(null);
  const pointers = useRef(new Map<number, { x: number; y: number }>());
  const stroke = useRef<string[] | null>(null);
  const moved = useRef(false);
  const latest = useRef(props);
  const near = useMemo(() => neighbours(layout), [layout]);

  const paint = useCallback(() => {
    const el = canvas.current;
    const c = el?.getContext('2d');
    if (!el || !c) return;
    const p = latest.current;
    const ratio = Math.min(devicePixelRatio || 1, 3);
    const v = view.current;
    const s = v.scale * ratio;
    const at = { scale: s, x: v.x * ratio, y: v.y * ratio };
    c.clearRect(0, 0, el.width, el.height);
    const img = image.current;
    if (p.photo && img) {
      const f = p.photo;
      c.drawImage(img, at.x + f.x * s, at.y + f.y * s, f.width * s, f.height * s);
      return;
    }
    drawBeads(c, p.layout, stroke.current ?? p.beads, at, {
      pegs: true,
      highlight: p.highlight,
      plate: p.plate,
      marked: p.marked,
    });
    const n = p.layout.board.joins;
    if (!n) return;
    c.strokeStyle = getComputedStyle(el).getPropertyValue('--acc');
    c.lineWidth = 2 * ratio;
    const nx = Math.round(p.layout.width / n);
    for (let i = 0; i < nx * Math.round(p.layout.height / n); i++)
      if (p.plate === null || p.plate === i)
        c.strokeRect(at.x + (i % nx) * n * s, at.y + Math.floor(i / nx) * n * s, n * s, n * s);
  }, []);

  const fit = useCallback(() => {
    const el = canvas.current;
    if (!el) return;
    const ratio = Math.min(devicePixelRatio || 1, 3);
    el.width = Math.round(el.clientWidth * ratio);
    el.height = Math.round(el.clientHeight * ratio);
    const n = layout.board.joins;
    const single = plate !== null && n !== null;
    const nx = n ? Math.round(layout.width / n) : 1;
    const w = single ? n : layout.width;
    const h = single ? n : layout.height;
    const x0 = single ? (plate % nx) * n : 0;
    const y0 = single ? Math.floor(plate / nx) * n : 0;
    const scale = Math.max(
      1,
      Math.min((el.clientWidth - 16) / w, (el.clientHeight - 16 - BUTTONS) / h),
    );
    view.current = {
      scale,
      x: (el.clientWidth - w * scale) / 2 - x0 * scale,
      y: (el.clientHeight - BUTTONS - h * scale) / 2 - y0 * scale,
    };
    paint();
  }, [layout, plate, paint]);

  useEffect(() => {
    latest.current = props;
    paint();
  });
  useEffect(() => {
    fit();
    const el = canvas.current;
    if (!el || typeof ResizeObserver === 'undefined') return;
    const watch = new ResizeObserver(fit);
    watch.observe(el);
    return () => {
      watch.disconnect();
    };
  }, [fit]);
  const url = photo?.url;
  useEffect(() => {
    image.current = null;
    if (!url) return;
    const img = new Image();
    img.onload = () => {
      image.current = img;
      paint();
    };
    img.src = url;
  }, [url, paint]);

  const zoom = useCallback(
    (factor: number, cx: number, cy: number) => {
      const v = view.current;
      const scale = Math.min(80, Math.max(2, v.scale * factor));
      const k = scale / v.scale;
      view.current = { scale, x: cx - (cx - v.x) * k, y: cy - (cy - v.y) * k };
      paint();
    },
    [paint],
  );
  useEffect(() => {
    const el = canvas.current;
    if (!el) return;
    // React's wheel listener is passive, so the page would scroll along.
    const wheel = (e: WheelEvent) => {
      e.preventDefault();
      zoom(Math.exp(-e.deltaY * 0.0015), e.offsetX, e.offsetY);
    };
    el.addEventListener('wheel', wheel, { passive: false });
    return () => {
      el.removeEventListener('wheel', wheel);
    };
  }, [zoom]);

  const spot = (e: PointerEvent<HTMLCanvasElement>) => {
    const box = e.currentTarget.getBoundingClientRect();
    return { x: e.clientX - box.left, y: e.clientY - box.top };
  };
  const pegAt = ({ x, y }: { x: number; y: number }) => {
    const v = view.current;
    const px = (x - v.x) / v.scale - 0.5;
    const py = (y - v.y) / v.scale - 0.5;
    let best = -1;
    let least = 0.71;
    layout.pegs.forEach((p, i) => {
      if (plate !== null && layout.plate[i] !== plate) return;
      const d = Math.hypot(p[0] - px, p[1] - py);
      if (d < least) [best, least] = [i, d];
    });
    return best;
  };
  const apply = (peg: number) => {
    const { tool, colour } = latest.current;
    const now = stroke.current;
    if (!now || peg < 0) return;
    const to = tool === 'erase' ? '' : colour;
    const from = now[peg];
    if (from === to) return;
    const todo = [peg];
    now[peg] = to;
    if (tool === 'fill')
      for (const i of todo)
        for (const j of near[i] ?? [])
          if (now[j] === from && (plate === null || layout.plate[j] === plate)) {
            now[j] = to;
            todo.push(j);
          }
    paint();
  };

  const down = (e: PointerEvent<HTMLCanvasElement>) => {
    if (e.button > 0) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    pointers.current.set(e.pointerId, spot(e));
    if (pointers.current.size > 1) {
      // A second finger means zooming, so whatever the first one drew is taken back.
      stroke.current = null;
      moved.current = true;
      paint();
      return;
    }
    moved.current = false;
    if (props.tool !== 'move' && !photo) {
      stroke.current = [...beads];
      apply(pegAt(spot(e)));
    }
  };
  const move = (e: PointerEvent<HTMLCanvasElement>) => {
    const before = pointers.current.get(e.pointerId);
    if (!before) return;
    const now = spot(e);
    const others = [...pointers.current].filter(([id]) => id !== e.pointerId).map(([, p]) => p);
    const other = others[0];
    if (stroke.current) {
      if (props.tool !== 'fill') {
        // Fast strokes skip pegs between two events, so walk along the line.
        const steps = Math.ceil(
          Math.hypot(now.x - before.x, now.y - before.y) / (view.current.scale / 2),
        );
        for (let i = 1; i <= steps; i++)
          apply(
            pegAt({
              x: before.x + ((now.x - before.x) * i) / steps,
              y: before.y + ((now.y - before.y) * i) / steps,
            }),
          );
      }
    } else if (other) {
      const was = Math.hypot(before.x - other.x, before.y - other.y);
      const is = Math.hypot(now.x - other.x, now.y - other.y);
      view.current.x += (now.x - before.x) / 2;
      view.current.y += (now.y - before.y) / 2;
      zoom(was > 0 ? is / was : 1, (now.x + other.x) / 2, (now.y + other.y) / 2);
    } else {
      if (!moved.current && Math.hypot(now.x - before.x, now.y - before.y) < 5) return;
      moved.current = true;
      view.current.x += now.x - before.x;
      view.current.y += now.y - before.y;
      paint();
    }
    pointers.current.set(e.pointerId, now);
  };
  const up = (e: PointerEvent<HTMLCanvasElement>) => {
    if (!pointers.current.delete(e.pointerId)) return;
    const drawn = stroke.current;
    stroke.current = null;
    if (drawn) {
      if (drawn.some((v, i) => v !== beads[i])) props.onChange(drawn);
    } else if (!moved.current && e.type === 'pointerup' && !photo) {
      const peg = pegAt(spot(e));
      props.onPick((peg >= 0 && beads[peg]) || null);
    }
  };
  const middle = (factor: number) => () => {
    const el = canvas.current;
    if (el) zoom(factor, el.clientWidth / 2, el.clientHeight / 2);
  };
  return (
    <div className="stage">
      <canvas
        ref={canvas}
        data-testid="board"
        onPointerDown={down}
        onPointerMove={move}
        onPointerUp={up}
        onPointerCancel={up}
      />
      <div className="zoom">
        <button aria-label="Zoom ind" onClick={middle(1.4)}>
          +
        </button>
        <button aria-label="Zoom ud" onClick={middle(1 / 1.4)}>
          −
        </button>
        <button onClick={fit}>Tilpas</button>
      </div>
    </div>
  );
}
