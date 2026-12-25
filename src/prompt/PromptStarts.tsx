import { useEffect, useMemo, useState, type ReactNode } from 'react';
import type { BandEnv } from '../terminal/bandCells';
import { startRows, type StartRow } from './cardRules';
import { useLabelMeasure } from '../lib/useCellWidth';
import { type PromptConfig, type PromptDesign, type PromptPreset } from '../ipc/prompt';
import { promptRenderMany } from '../ipc/promptDesign';
import { parseSgrCells, shownColumns, type Cell } from '../terminal/sgrCells';
import { ChevronRightIcon } from '../ui';
import { MenuItem } from '../ui/MenuSurface';
import { CardMenu } from './CardMenu';
import { CellLine } from './PromptCells';

// The designs to start from, each drawn with your live values in its
// real colors, after Vosh reads your prompt for the first time. The one
// you pick opens in the editor.

/** A design drawn as a sample: its lines out of a fight, after the lines
 *  it draws only in a fight, which carry the tag. */
interface Sample {
  lines: { cells: Cell[]; fight: boolean }[];
}

/** The lines of a sample: the rows a fight adds above the rows the
 *  design draws now, tagged, then those rows, with empty rows at the end
 *  left off. */
function sampleOf(live: string, fight: string): Sample {
  const trim = (rows: Cell[][]) => {
    const out = [...rows];
    while (out.length > 0 && shownColumns(out[out.length - 1]) === 0) out.pop();
    return out;
  };
  const now = trim(parseSgrCells(live));
  const fought = trim(parseSgrCells(fight));
  const extra = Math.max(0, fought.length - now.length);
  return {
    lines: [
      ...fought.slice(0, extra).map((cells) => ({ cells, fight: true })),
      ...now.map((cells) => ({ cells, fight: false })),
    ],
  };
}

/** Each design drawn, by its row, with the live values of `session` or
 *  samples. Detailed adds the lines it draws only in a fight, with a
 *  sample opponent, so you see what it adds. */
function useSamples(
  session: number,
  rows: readonly StartRow[],
  values: 'live' | 'sample',
  refresh: number,
): Map<string, Sample> {
  const [samples, setSamples] = useState<Map<string, Sample>>(new Map());
  useEffect(() => {
    let alive = true;
    const drawn = rows.filter((row) => row.text !== '');
    if (drawn.length === 0) return;
    const draw = (preview?: 'fight') =>
      promptRenderMany(
        drawn.map(({ text, codes }) => ({
          ...(codes ? { template: text } : { template: '', script: text }),
          values,
          ...(preview && { preview }),
        })),
        session,
      );
    void Promise.all([draw(), draw('fight')])
      .then(([live, fight]) => {
        if (!alive) return;
        const next = new Map<string, Sample>();
        drawn.forEach(({ id }, i) => {
          const inFight = id === 'detailed' ? (fight[i]?.ansi ?? '') : '';
          next.set(id, sampleOf(live[i]?.ansi ?? '', inFight));
        });
        setSamples(next);
      })
      .catch(() => {});
    return () => {
      alive = false;
    };
  }, [rows, values, refresh, session]);
  return samples;
}

/** The column a sample is cut to, in px. A wider one ends on an ellipsis
 *  inside it. */
const SAMPLE_PX = 429;
/** The row's text column, where a fight line and its tag may run past the
 *  sample column. */
const ROW_PX = 498;

interface StartsProps {
  /** The session whose prompt the card works on. */
  session: number;
  config: PromptConfig;
  presets: readonly PromptPreset[];
  designs: readonly PromptDesign[];
  values: 'live' | 'sample';
  refresh: number;
  env: BandEnv;
  cellW: number;
  onPick: (row: StartRow) => void;
  /** What goes between the hint and the list: the Line triggers that
   *  matched your prompt, since they no longer see it. */
  children?: ReactNode;
}

export function Starts({
  session,
  config,
  presets,
  designs,
  values,
  refresh,
  env,
  cellW,
  onPick,
  children,
}: StartsProps) {
  const { rows, others, empty } = useMemo(
    () => startRows(presets, config, designs),
    [presets, config, designs],
  );
  const samples = useSamples(session, rows, values, refresh);
  // A fight line leaves room for its tag, 8 px after it.
  const measure = useLabelMeasure(11);
  const fightPx = ROW_PX - 8 - measure('in a fight');
  const [othersAt, setOthersAt] = useState<HTMLElement | null>(null);
  return (
    <div className="pc-body is-list">
      <p className="pc-hint">
        Pick a design to start from. It opens in the editor, where you can change all of it.
      </p>
      {children}
      <ul className="pc-starts" role="menu" aria-label="Starts">
        {rows.map((row) => (
          <li key={row.id} role="none">
            <button type="button" role="menuitem" className="pc-start" onClick={() => onPick(row)}>
              <span className="pc-start-name">{row.label}</span>
              {(samples.get(row.id)?.lines ?? []).map((line, i) => (
                <span key={i} className="pc-start-sample" aria-hidden="true">
                  <CellLine
                    cells={line.cells}
                    env={env}
                    cellW={cellW}
                    column={line.fight ? fightPx : SAMPLE_PX}
                  />
                  {line.fight && <span className="pc-start-tag">in a fight</span>}
                </span>
              ))}
            </button>
          </li>
        ))}
        {others.length > 0 && (
          <li role="none">
            <button
              type="button"
              role="menuitem"
              aria-haspopup="menu"
              aria-expanded={othersAt !== null}
              className="pc-start is-single"
              onClick={(e) => setOthersAt(othersAt ? null : e.currentTarget)}
            >
              <span className="pc-start-name">From another profile</span>
              <ChevronRightIcon className="pc-start-chevron" />
            </button>
            {othersAt && (
              <CardMenu
                anchor={othersAt}
                place="beside"
                label="From another profile"
                onClose={() => setOthersAt(null)}
              >
                {others.map((row) => (
                  <MenuItem
                    key={row.id}
                    onSelect={() => {
                      setOthersAt(null);
                      onPick(row);
                    }}
                  >
                    {row.label}
                  </MenuItem>
                ))}
              </CardMenu>
            )}
          </li>
        )}
        {empty && (
          <>
            <li role="separator" className="pc-starts-sep" />
            <li role="none">
              <button
                type="button"
                role="menuitem"
                className="pc-start is-single"
                onClick={() => onPick(empty)}
              >
                <span className="pc-start-name">{empty.label}</span>
              </button>
            </li>
          </>
        )}
      </ul>
    </div>
  );
}
