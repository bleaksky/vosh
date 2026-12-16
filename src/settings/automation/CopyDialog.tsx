import { useState } from 'react';
import { countPhrase, type KindNoun } from '../../automation/automationDraft';
import type { CopyTarget } from '../../ipc/automation';
import { profileDisplayName } from '../../lib/characterProfiles';
import { CheckIcon, cx, Segmented } from '../../ui';
import { ConfirmDialog } from '../../ui/ConfirmDialog';

// Copy to other profiles…: the confirm recipe in the primary tone, with a row
// for each other profile, all off, its check column first as Restore
// from a backup… draws it. A profile that has an item of the same name
// in the same group says so under its name, and once you pick one of
// those, a choice asks whether the copy replaces theirs.

interface Props {
  noun: KindNoun;
  /** What the list shows for each item you copy. */
  labels: readonly string[];
  targets: readonly CopyTarget[];
  onCopy: (profiles: string[], replace: boolean) => void;
  onCancel: () => void;
}

type Taken = 'keep' | 'replace';

/** What a profile already has of the items, under its name. */
function takenNote(taken: readonly number[], labels: readonly string[]): string | null {
  if (taken.length === 0) return null;
  if (labels.length === 1) return 'Has one with this name';
  const only = taken.length === 1 ? labels[taken[0] ?? -1] : undefined;
  if (only !== undefined) return `Has ${only} already`;
  return `Has ${taken.length} of them already`;
}

export function CopyDialog({ noun, labels, targets, onCopy, onCancel }: Props) {
  const [picked, setPicked] = useState<readonly string[]>([]);
  const [taken, setTaken] = useState<Taken>('keep');
  const count = labels.length;
  const what = count === 1 ? labels[0] : countPhrase(count, noun);
  const clash = targets.some((t) => picked.includes(t.name) && t.taken.length > 0);
  const toggle = (name: string) =>
    setPicked((prev) => (prev.includes(name) ? prev.filter((p) => p !== name) : [...prev, name]));
  return (
    <ConfirmDialog
      title={`Copy ${what} to other profiles?`}
      body={`The ${count === 1 ? 'copy goes' : 'copies go'} in the same group, as you see ${count === 1 ? 'it' : 'them'} here.`}
      confirmLabel={picked.length > 1 ? `Copy to ${picked.length}` : 'Copy'}
      tone="primary"
      confirmDisabled={picked.length === 0}
      onConfirm={() =>
        onCopy(
          targets.filter((t) => picked.includes(t.name)).map((t) => t.name),
          taken === 'replace',
        )
      }
      onCancel={onCancel}
    >
      <div className="ov-pick-list" role="group" aria-label="Profiles">
        {targets.map((t) => {
          const on = picked.includes(t.name);
          const note = takenNote(t.taken, labels);
          return (
            <button
              key={t.name}
              type="button"
              role="checkbox"
              aria-checked={on}
              className={cx('ov-pick-row', on && 'is-on')}
              onClick={() => toggle(t.name)}
            >
              <span className="ov-pick-check" aria-hidden="true">
                {on && <CheckIcon size={12} />}
              </span>
              <span className="ov-pick-text">
                <span className="ov-pick-name">{profileDisplayName(t.name)}</span>
                {note && <span className="ov-pick-detail">{note}</span>}
              </span>
            </button>
          );
        })}
      </div>
      {clash && (
        <div className="ov-copy-taken">
          <span>When a profile has {count === 1 ? 'it' : 'one'} already</span>
          <Segmented<Taken>
            label="When a profile has one already"
            value={taken}
            onChange={setTaken}
            options={[
              { value: 'keep', label: 'Keep the one it has' },
              { value: 'replace', label: 'Use the copy' },
            ]}
          />
        </div>
      )}
    </ConfirmDialog>
  );
}
