import { useState } from 'react';
import { colours, css } from '../colours';

/** All beads to choose from; the standard ones first, the rest on request. */
export function Palette({ value, onChoose }: { value: string; onChoose: (id: string) => void }) {
  const [all, setAll] = useState(false);
  return (
    <>
      <div className="palette">
        {colours
          .filter((c) => all || c.group === 'standard' || c.id === value)
          .map((c) => (
            <button
              key={c.id}
              style={{ background: css(c.id), color: c.lab[0] > 60 ? '#000' : '#fff' }}
              aria-label={`${c.id} ${c.name}`}
              aria-pressed={c.id === value}
              title={c.name}
              onClick={() => {
                onChoose(c.id);
              }}
            >
              {c.id}
            </button>
          ))}
      </div>
      <button
        className="quiet"
        onClick={() => {
          setAll(!all);
        }}
      >
        {all ? 'Vis kun standardfarver' : `Vis alle ${String(colours.length)} farver`}
      </button>
    </>
  );
}
