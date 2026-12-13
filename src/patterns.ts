/** Patterns that come with the app. */
import { type Design, emptyDesign, placeRows } from './design';
import julemand from './patterns/julemand.json';

export const patterns: readonly Design[] = [julemand].map(({ id, title, rows }) => {
  const placed = placeRows(rows.map((r) => r.split(' ').map((v) => (v === '.' ? '' : v))));
  return { ...emptyDesign(placed.board, title), id, beads: placed.beads, updated: 0 };
});
