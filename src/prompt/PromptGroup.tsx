import type { BandEnv } from '../terminal/bandCells';
import { indexedRgb, toHex } from '../theme/color';
import type { PromptEditOp, PromptPiece, PromptWhen } from '../ipc/promptDesign';
import { Button, PlusIcon, Segmented, Select } from '../ui';
import { groupHint, whenOptions } from './promptGroups';
import { ColorRow, MoveRow, PieceRow } from './PromptPiece';
import { isGroup } from './promptPieces';

// Several parts you picked together, or a group. A group is a condition
// in your design: When says what it waits on, Has a value, In a fight
// or Out of a fight, and Always takes it apart and keeps its parts. With
// several values in it, Waits on picks the one Has a value watches. Its
// Color gives every part one color in place of the colors they had, so
// the gray Same as the game gives Wizi and Incog no longer wins. Move
// steps it past a whole part or group, and Remove takes it out with its
// parts. Several parts that are not a group take When, Color and Move
// together, and Has a value makes them one group.

interface PromptGroupProps {
  pieces: readonly PromptPiece[];
  from: number;
  to: number;
  env: BandEnv;
  onEdit: (op: PromptEditOp) => void;
  onInsertValue: () => void;
  onMove: (dir: -1 | 1) => void;
  canMove: { left: boolean; right: boolean };
}

/** "1 part", "4 parts". */
function parts(n: number): string {
  return n === 1 ? '1 part' : `${n} parts`;
}

export function PromptGroupBody({
  pieces,
  from,
  to,
  env,
  onEdit,
  onInsertValue,
  onMove,
  canMove,
}: PromptGroupProps) {
  const group = isGroup(pieces, from, to);
  const open = group ? pieces[from] : null;
  const inside = pieces.slice(from, to + 1).filter((p) => p.shows);
  const count = inside.length;
  const drawn = inside
    .map((p) => p.drawn)
    .join('')
    .trim();
  // The values Has a value can wait on, each once.
  const values: { field: string; label: string }[] = open
    ? open.inner
    : inside
        .filter((p) => p.field !== null)
        .map((p) => ({ field: p.field as string, label: p.label }))
        .filter((v, i, all) => all.findIndex((w) => w.field === v.field) === i);
  const when: PromptWhen = open ? open.when : 'always';
  const waits = open?.when_field ?? values[0]?.field ?? null;
  const setWhen = (next: PromptWhen, field: string | null = null) =>
    onEdit({
      op: 'set_when_all',
      from,
      to,
      when: next,
      ...(field ? { field } : {}),
    });
  const color = open ? open.color : (inside[0]?.color ?? { kind: 'default' as const });
  const palette = (index: number) => toHex(indexedRgb(index, env.palette));
  const label = group ? `Group of ${parts(count)}` : `${parts(count)} picked`;
  return (
    <div className="pc-body pc-piece">
      <p className="pc-piece-name">
        <span className="pc-piece-title">{label}</span>
        {drawn && <span className="pc-piece-meta">{drawn}</span>}
        <span className="pc-spacer" />
        {open && (
          <code className="pc-piece-code">
            {open.text}…{pieces[to]?.text ?? ''}
          </code>
        )}
      </p>
      <PieceRow label="When" first>
        <Segmented
          label="When"
          className="pc-seg"
          options={whenOptions(values.length > 0, when)}
          value={when}
          onChange={(next) => setWhen(next, next === 'has' || next === 'empty' ? waits : null)}
        />
      </PieceRow>
      {(when === 'has' || when === 'empty') && values.length > 1 && (
        <PieceRow label="Waits on" htmlFor={`pc-waits-${from}`}>
          <Select
            id={`pc-waits-${from}`}
            value={waits ?? ''}
            options={values.map((v) => ({ value: v.field, label: v.label }))}
            width={208}
            onChange={(field) => setWhen(when, field)}
          />
        </PieceRow>
      )}
      <p className="pc-piece-hint">
        {open
          ? groupHint(open)
          : values.length > 0
            ? 'Has a value makes them one group that hides while the value is empty.'
            : 'In a fight or Out of a fight makes them one group.'}
      </p>
      <ColorRow
        label="Color"
        color={color}
        byValue={false}
        own={{ label: 'Terminal text', color: env.fg }}
        field={{ label: 'Custom color', picker: 'Choose a custom color' }}
        env={env}
        palette={palette}
        onColor={(next) => onEdit({ op: 'set_color_all', from, to, color: next })}
      />
      <p className="pc-piece-hint">
        {group
          ? 'One color for every part in the group, in place of the colors they had.'
          : 'One color for all of them, in place of their own.'}
      </p>
      <MoveRow onMove={onMove} canMove={canMove} />
      <div className="pc-piece-actions">
        <Button icon={<PlusIcon />} onClick={onInsertValue}>
          Insert value…
        </Button>
        <Button variant="danger" onClick={() => onEdit({ op: 'remove_all', from, to })}>
          {group ? 'Remove the group' : 'Remove them'}
        </Button>
      </div>
    </div>
  );
}
