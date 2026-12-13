import { useState } from 'react';
import { boardBySku, boards, layoutOf, MAX_JOINED } from '../boards';
import { emptyDesign } from '../design';
import { saveDesign } from '../store';
import { Picture } from './Picture';
import { go } from './route';

const sizes = Array.from({ length: MAX_JOINED }, (_, i) => i + 1);

function Count({ label, value, set }: { label: string; value: number; set: (n: number) => void }) {
  return (
    <label>
      {label}{' '}
      <select
        value={value}
        onChange={(e) => {
          set(Number(e.target.value));
        }}
      >
        {sizes.map((n) => (
          <option key={n}>{n}</option>
        ))}
      </select>
    </label>
  );
}

/** Choose a pegboard shape, and for boards that can be joined, how many. */
export function NewBoard() {
  const [sku, setSku] = useState('234');
  const [nx, setNx] = useState(1);
  const [ny, setNy] = useState(1);
  const [failed, setFailed] = useState(false);
  const board = boardBySku(sku);
  const choice = board.joins ? { sku, nx, ny } : { sku, nx: 1, ny: 1 };
  const layout = layoutOf(choice);
  const start = async () => {
    const design = emptyDesign(choice, board.name);
    await saveDesign(design);
    go(`/plade/${design.id}`);
  };
  return (
    <main className="home">
      <a href="#/">‹ Perleplader</a>
      <h1>Vælg perleplade</h1>
      <div className="cards" role="group" aria-label="Perleplader">
        {boards.map((b) => (
          <button
            key={b.sku}
            className="card"
            aria-pressed={b.sku === sku}
            onClick={() => {
              setSku(b.sku);
            }}
          >
            <Picture board={{ sku: b.sku, nx: 1, ny: 1 }} />
            <strong>{b.name}</strong>
            <span className="mute">
              Hama {b.sku} · {b.count} dutter
            </span>
          </button>
        ))}
      </div>
      <div className="confirm">
        <div>
          <strong>{board.name}</strong>
          <div className="mute">
            {layout.pegs.length} dutter · ca. {Math.round(layout.width / 2)} ×{' '}
            {Math.round(layout.height / 2)} cm
          </div>
        </div>
        {board.joins !== null && (
          <div className="joins">
            <Count label="Plader i bredden" value={nx} set={setNx} />
            <Count label="i højden" value={ny} set={setNy} />
          </div>
        )}
        <button
          className="main"
          onClick={() => {
            start().catch(() => {
              setFailed(true);
            });
          }}
        >
          Begynd
        </button>
      </div>
      {failed && (
        <p role="alert" className="note">
          Pladen kunne ikke gemmes i denne browser.
        </p>
      )}
    </main>
  );
}
