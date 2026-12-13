import { useEffect, useMemo, useRef, useState } from 'react';
import { layoutOf } from '../boards';
import { colour as colourOf, css, shade } from '../colours';
import { countColours, type Design, extent, toFile } from '../design';
import { designImage } from '../draw';
import { deleteDesign, loadDesign, saveDesign } from '../store';
import { Palette } from './Palette';
import { go } from './route';
import { Stage, type Tool } from './Stage';

const tools: [Tool, string][] = [
  ['move', 'Flyt'],
  ['paint', 'Mal'],
  ['fill', 'Fyld'],
  ['erase', 'Slet'],
];

function download(url: string, name: string) {
  const a = document.createElement('a');
  a.href = url;
  a.download = name;
  a.click();
}

export function EditorPage({ id }: { id: string }) {
  const [design, setDesign] = useState<Design | null | undefined>(null);
  useEffect(() => {
    loadDesign(id).then(setDesign, () => {
      setDesign(undefined);
    });
  }, [id]);
  if (design === null) return null;
  if (!design)
    return (
      <main className="home">
        <a href="#/">‹ Perleplader</a>
        <p>Pladen findes ikke på denne enhed.</p>
      </main>
    );
  return <Editor key={design.id} start={design} />;
}

function Editor({ start }: { start: Design }) {
  const [design, setDesign] = useState(start);
  const [history, setHistory] = useState<string[][]>([]);
  const [tool, setTool] = useState<Tool>(start.beads.some(Boolean) ? 'move' : 'paint');
  const [colour, setColour] = useState(countColours(start.beads)[0]?.[0] ?? '05');
  const [picked, setPicked] = useState<string | null>(null);
  const [plate, setPlate] = useState<number | null>(null);
  const [showPhoto, setShowPhoto] = useState(false);
  const [unsaved, setUnsaved] = useState(false);
  const { board, beads, title } = design;
  const layout = layoutOf(board);
  const marked = useMemo(() => new Set(design.doubtful), [design.doubtful]);
  const shown = useMemo(
    () => (plate === null ? beads : beads.filter((_, i) => layout.plate[i] === plate)),
    [beads, plate, layout],
  );
  const counts = countColours(shown);
  const size = extent(design);
  const total = shown.filter(Boolean).length;
  const selected = tool === 'move' && counts.some(([c]) => c === picked) ? picked : null;

  const first = useRef(true);
  useEffect(() => {
    if (first.current) {
      first.current = false;
      return;
    }
    saveDesign(design).then(
      () => {
        setUnsaved(false);
      },
      () => {
        setUnsaved(true);
      },
    );
  }, [design]);

  const update = (part: Partial<Design>) => {
    setDesign((d) => ({ ...d, ...part }));
  };
  const change = (next: string[]) => {
    setHistory((h) => [...h.slice(-59), beads]);
    const doubtful = design.doubtful?.filter((i) => next[i] === beads[i]);
    update({ beads: next, ...(doubtful ? { doubtful } : {}) });
  };
  const undo = () => {
    const last = history.at(-1);
    if (!last) return;
    setHistory(history.slice(0, -1));
    update({ beads: last });
  };
  const recolour = (to: string) => {
    if (!selected || to === selected) return;
    change(
      beads.map((b, i) =>
        b === selected && (plate === null || layout.plate[i] === plate) ? to : b,
      ),
    );
    setPicked(to);
  };
  const remove = () => {
    if (!confirm(`Slet "${title}"? Det kan ikke fortrydes.`)) return;
    deleteDesign(design.id).then(
      () => {
        go('/');
      },
      () => {
        setUnsaved(true);
      },
    );
  };
  const darker = selected && shade(selected, -1);
  const lighter = selected && shade(selected, 1);
  const plates = board.nx * board.ny;
  const fileName = title.trim() || 'perleplade';

  return (
    <main className="editor">
      <header>
        <a href="#/" aria-label="Tilbage til alle plader">
          ‹
        </a>
        <input
          aria-label="Navn"
          value={title}
          onChange={(e) => {
            update({ title: e.target.value });
          }}
        />
        <button disabled={!history.length} onClick={undo}>
          Fortryd
        </button>
      </header>
      <div className="work">
        <Stage
          layout={layout}
          beads={beads}
          tool={tool}
          colour={colour}
          highlight={selected}
          plate={plate}
          marked={marked}
          photo={showPhoto ? (design.photo ?? null) : null}
          onChange={change}
          onPick={(c) => {
            setPicked(c === picked ? null : c);
          }}
        />
        <div className="tools" role="group" aria-label="Værktøj">
          {tools.map(([t, name]) => (
            <button
              key={t}
              aria-pressed={tool === t}
              onClick={() => {
                setTool(t);
                setShowPhoto(false);
              }}
            >
              {(t === 'paint' || t === 'fill') && (
                <span className="dot" style={{ background: css(colour) }} />
              )}
              {name}
            </button>
          ))}
          {design.photo && (
            <button
              aria-pressed={showPhoto}
              onClick={() => {
                setShowPhoto(!showPhoto);
              }}
            >
              Foto
            </button>
          )}
        </div>
      </div>
      <aside>
        {unsaved && (
          <p role="alert" className="note">
            Ændringen kunne ikke gemmes på denne enhed.
          </p>
        )}
        {(tool === 'paint' || tool === 'fill') && (
          <section>
            <h2>
              {colour} {colourOf(colour).name}
            </h2>
            <Palette value={colour} onChoose={setColour} />
          </section>
        )}
        <section>
          <h2>Farver, du skal bruge</h2>
          <p className="mute">
            {total} perler{counts.length > 0 && ` i ${String(counts.length)} farver`}
            {marked.size > 0 &&
              ` · ${marked.size === 1 ? '1 usikker' : `${String(marked.size)} usikre`} er markeret`}
          </p>
          {counts.map(([c, n]) => (
            <button
              key={c}
              className="row"
              aria-pressed={tool === 'move' ? selected === c : colour === c}
              onClick={() => {
                if (tool === 'move') setPicked(picked === c ? null : c);
                else setColour(c);
              }}
            >
              <span className="dot" style={{ background: css(c) }} />
              <span className="mute">{c}</span>
              <span>{colourOf(c).name}</span>
              <span>{n}</span>
            </button>
          ))}
          {selected && (
            <div className="swap">
              <h3>Skift {colourOf(selected).name.toLowerCase()} til en anden farve</h3>
              <div className="actions">
                {darker && (
                  <button
                    onClick={() => {
                      recolour(darker);
                    }}
                  >
                    Mørkere: {colourOf(darker).name}
                  </button>
                )}
                {lighter && (
                  <button
                    onClick={() => {
                      recolour(lighter);
                    }}
                  >
                    Lysere: {colourOf(lighter).name}
                  </button>
                )}
              </div>
              <Palette value={selected} onChoose={recolour} />
            </div>
          )}
        </section>
        <section>
          <h2>Perleplade</h2>
          <p>
            {plates > 1 ? `${String(plates)} × ` : ''}Hama {board.sku},{' '}
            {layout.board.name.toLowerCase()}
            {plates > 1 && `, sat sammen ${String(board.nx)} × ${String(board.ny)}`}
          </p>
          {size && (
            <p className="mute">
              {layout.board.lattice === 'square' &&
                `Motivet er ${String(size.width)} perler bredt og ${String(size.height)} højt, `}
              ca. {Math.round(size.width / 2)} × {Math.round(size.height / 2)} cm
            </p>
          )}
          {plates > 1 && (
            <>
              <p className="mute">Vis én plade ad gangen:</p>
              <div
                className="plates"
                style={{ gridTemplateColumns: `repeat(${String(board.nx)}, 3rem)` }}
              >
                {Array.from({ length: plates }, (_, i) => (
                  <button
                    key={i}
                    aria-label={`Plade ${String(i + 1)}`}
                    aria-pressed={plate === i}
                    onClick={() => {
                      setPlate(plate === i ? null : i);
                    }}
                  >
                    {i + 1}
                  </button>
                ))}
              </div>
            </>
          )}
        </section>
        <section className="actions">
          <button
            disabled={!size}
            onClick={() => {
              download(designImage(design, 32).toDataURL('image/png'), `${fileName}.png`);
            }}
          >
            Hent billede
          </button>
          <button
            onClick={() => {
              const url = URL.createObjectURL(
                new Blob([toFile(design)], { type: 'application/json' }),
              );
              download(url, `${fileName}.json`);
              setTimeout(() => {
                URL.revokeObjectURL(url);
              }, 10000);
            }}
          >
            Hent fil til deling
          </button>
          <button className="danger" onClick={remove}>
            Slet pladen
          </button>
        </section>
      </aside>
    </main>
  );
}
