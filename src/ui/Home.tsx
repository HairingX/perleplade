import { type ChangeEvent, useEffect, useState } from 'react';
import { boardBySku } from '../boards';
import { type Design, fromFile } from '../design';
import { patterns } from '../patterns';
import { designFromPhoto } from '../photo';
import { allDesigns, saveDesign } from '../store';
import { go } from './route';
import { Picture } from './Picture';

const problems: Record<string, string> = {
  'no-grid':
    'Jeg kunne ikke finde perlerne. Tag billedet lige ovenfra, tæt på og skarpt. Foreløbig virker det kun med perler lagt på kvadratiske plader.',
  'too-few-beads': 'Jeg fandt for få perler. Prøv tættere på og med en rolig baggrund.',
};

function Card({ design, onOpen }: { design: Design; onOpen: () => void }) {
  const { board, beads, title } = design;
  const boardName = boardBySku(board.sku).name;
  const n = board.nx * board.ny;
  return (
    <button className="card" onClick={onOpen}>
      <Picture board={board} beads={beads} />
      <strong>{title}</strong>
      <span className="mute">
        {n > 1 ? `${String(n)} × ` : ''}
        {boardName} · {beads.filter(Boolean).length} perler
      </span>
    </button>
  );
}

export function Home() {
  const [designs, setDesigns] = useState<Design[] | null>(null);
  const [progress, setProgress] = useState<number | null>(null);
  const [problem, setProblem] = useState('');
  useEffect(() => {
    allDesigns().then(setDesigns, () => {
      setDesigns([]);
      setProblem('Samlingen kan ikke gemmes i denne browser. Er privat browsing slået til?');
    });
  }, []);

  const openNew = async (design: Design) => {
    await saveDesign(design);
    go(`/plade/${design.id}`);
  };
  const pick = (read: (file: File) => Promise<void>) => (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setProblem('');
    read(file).catch((error: unknown) => {
      const reason = error instanceof Error ? error.message : '';
      setProblem(problems[reason] ?? 'Billedet kunne ikke læses. Prøv et andet.');
      setProgress(null);
    });
  };
  const readPhoto = pick(async (file) => {
    setProgress(0);
    await openNew(await designFromPhoto(file, setProgress));
  });
  const readFile = pick(async (file) => {
    const design = fromFile(await file.text());
    if (design) await openNew(design);
    else setProblem('Filen er ikke et mønster fra denne app.');
  });
  // Bundled patterns are opened as your own copy; the copy keeps the same id, so it is only made once.
  const openPattern = async (pattern: Design) => {
    if (!designs?.some((d) => d.id === pattern.id)) await saveDesign(pattern);
    go(`/plade/${pattern.id}`);
  };
  const untouched = patterns.filter((p) => !designs?.some((d) => d.id === p.id));
  const busy = progress !== null;

  return (
    <main className="home">
      <h1>Perleplader</h1>
      <div className="actions">
        <button
          className="main"
          disabled={busy}
          onClick={() => {
            go('/ny');
          }}
        >
          Ny plade
        </button>
        <label className={busy ? 'button busy' : 'button'}>
          Fra foto
          <input type="file" accept="image/*" disabled={busy} onChange={readPhoto} />
        </label>
        <label className={busy ? 'button busy' : 'button'}>
          Åbn fil
          <input type="file" accept=".json,application/json" disabled={busy} onChange={readFile} />
        </label>
      </div>
      {busy && (
        <div role="status" className="note">
          Finder perlerne i billedet …
          <progress value={progress} />
        </div>
      )}
      {problem && (
        <p role="alert" className="note">
          {problem}
        </p>
      )}
      {designs && designs.length > 0 && (
        <section>
          <h2>Mine plader</h2>
          <div className="cards">
            {designs.map((d) => (
              <Card
                key={d.id}
                design={d}
                onOpen={() => {
                  go(`/plade/${d.id}`);
                }}
              />
            ))}
          </div>
        </section>
      )}
      {designs && untouched.length > 0 && (
        <section>
          <h2>Færdige mønstre</h2>
          <div className="cards">
            {untouched.map((p) => (
              <Card key={p.id} design={p} onOpen={() => void openPattern(p)} />
            ))}
          </div>
        </section>
      )}
    </main>
  );
}
