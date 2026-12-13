import { useEffect, useRef } from 'react';
import { type BoardChoice, layoutOf } from '../boards';
import { drawBeads } from '../draw';

/** A small picture of a board with its beads. */
export function Picture({ board, beads }: { board: BoardChoice; beads?: readonly string[] }) {
  const ref = useRef<HTMLCanvasElement>(null);
  const { sku, nx, ny } = board;
  useEffect(() => {
    const canvas = ref.current;
    const c = canvas?.getContext('2d');
    if (!canvas || !c) return;
    const layout = layoutOf({ sku, nx, ny });
    const size = canvas.width;
    const scale = size / Math.max(layout.width, layout.height);
    c.clearRect(0, 0, size, size);
    drawBeads(
      c,
      layout,
      beads ?? [],
      { scale, x: (size - layout.width * scale) / 2, y: (size - layout.height * scale) / 2 },
      { pegs: !beads, pegSize: 0.32 },
    );
  }, [sku, nx, ny, beads]);
  return <canvas ref={ref} className="picture" width={360} height={360} aria-hidden="true" />;
}
