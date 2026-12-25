import { useEffect, useState } from 'react';
import type { PromptShow } from '../../ipc/prompt';
import { useCellWidth, CARD_MONO_PX } from '../../lib/useCellWidth';
import { openSettingsTab } from '../../lib/settingsLink';
import { formatSettingsTarget } from '../../lib/settingsNav';
import type { BandEnv } from '../../terminal/bandCells';
import { cx } from '../../ui';
import { CHANGE_CODES, FORGET, POINT, USE_CODES, type StepView } from '../cardRules';
import { DrawnLines } from './Drawn';
import { readStarts, type Start } from './starts';
import type { BlocksState } from './useBlocks';
import { useMenu } from './useMenu';

// The ⋯ menu of the editor: whether Vosh draws your prompt, where it
// shows, the designs to start from, and what tells Vosh what your game's
// prompt holds.

const SHOWS: readonly (readonly [PromptShow, string])[] = [
  ['text', 'In the text'],
  ['lifted', 'Lifted'],
  ['pinned', 'Pinned'],
];

/** The text of a sample and the room it has, as the sheet sets them. */
const SAMPLE_PX = 12.5;
const SAMPLE_WIDTH = 424;

interface MoreMenuProps {
  blocks: BlocksState;
  session: number;
  /** The game is The Forsaken Lands, whose prompt has codes. */
  forsaken: boolean;
  env: BandEnv;
  monoFamily: string;
  onSteps: (view: StepView) => void;
  onRemove: () => void;
  /** You picked a design to start from. */
  onStart: () => void;
}

export function MoreMenu({
  blocks,
  session,
  forsaken,
  env,
  monoFamily,
  onSteps,
  onRemove,
  onStart,
}: MoreMenuProps) {
  const { open, setOpen, close, button, menu, onKeyDown } = useMenu();
  const [starts, setStarts] = useState(false);
  const { config } = blocks;
  const item = (label: string, act: () => void, danger = false) => (
    <button
      type="button"
      className={cx('pb-item', danger && 'is-danger')}
      role="menuitem"
      onClick={act}
    >
      <i className="pb-tick" />
      {label}
    </button>
  );
  const leave = (act: () => void) => () => {
    close();
    act();
  };
  return (
    <>
      <button
        ref={button}
        type="button"
        className={cx('pb-btn', open && 'is-on')}
        aria-label="More"
        aria-haspopup="menu"
        aria-expanded={open}
        disabled={!config}
        onKeyDown={onKeyDown}
        onClick={() => {
          setStarts(false);
          setOpen(!open);
        }}
      >
        ⋯
      </button>
      {open && config && (
        <div
          ref={menu}
          className={cx('pb-menu', starts ? 'is-starts' : 'is-more')}
          role="menu"
          aria-label={starts ? 'Start from a design' : 'More'}
          onKeyDown={onKeyDown}
        >
          {starts ? (
            <Starts
              {...{ blocks, session, env, monoFamily }}
              onBack={() => setStarts(false)}
              onStart={(start) => {
                setOpen(false);
                blocks.start(start.doc);
                onStart();
              }}
            />
          ) : (
            <>
              <button
                type="button"
                className="pb-item"
                role="menuitemcheckbox"
                aria-checked={config.draw}
                onClick={() => void blocks.change({ draw: !config.draw })}
              >
                <i className="pb-tick">{config.draw ? '✓' : ''}</i>
                Draw your prompt
              </button>
              <hr />
              <p>Show it</p>
              {SHOWS.map(([show, label]) => (
                <button
                  key={show}
                  type="button"
                  className="pb-item"
                  role="menuitemradio"
                  aria-checked={config.show === show}
                  onClick={() => void blocks.change({ show })}
                >
                  <i className="pb-tick">{config.show === show ? '✓' : ''}</i>
                  {label}
                </button>
              ))}
              <hr />
              <button
                type="button"
                className="pb-item"
                role="menuitem"
                onClick={() => setStarts(true)}
              >
                <i className="pb-tick" />
                Start from a design
                <span className="pb-arrow">›</span>
              </button>
              <hr />
              {forsaken
                ? item(CHANGE_CODES.label, () => onSteps('codes'))
                : item(USE_CODES.label, () => onSteps('use-codes'))}
              {item(forsaken ? POINT.label : 'Point at your prompt again…', () => onSteps('point'))}
              {item(
                'Edit the vitals…',
                leave(() =>
                  openSettingsTab(
                    formatSettingsTarget({ group: 'vitals', section: 'customize-vitals' }),
                  ),
                ),
              )}
              {item(FORGET.label, leave(onRemove), true)}
            </>
          )}
        </div>
      )}
    </>
  );
}

interface StartsProps {
  blocks: BlocksState;
  session: number;
  env: BandEnv;
  monoFamily: string;
  onBack: () => void;
  onStart: (start: Start) => void;
}

/** The designs to start from, each as it draws now. */
function Starts({ blocks, session, env, monoFamily, onBack, onStart }: StartsProps) {
  const cellW = (useCellWidth(monoFamily) * SAMPLE_PX) / CARD_MONO_PX;
  const cols = Math.floor(SAMPLE_WIDTH / cellW);
  const [starts, setStarts] = useState<Start[]>([]);
  const { config, refresh } = blocks;
  useEffect(() => {
    if (!config) return;
    let alive = true;
    readStarts(config, session, cols)
      .then((next) => alive && setStarts(next))
      .catch((e: unknown) => console.error('[prompt blocks] reading the designs failed', e));
    return () => {
      alive = false;
    };
  }, [config, session, cols, refresh]);
  return (
    <>
      <button type="button" className="pb-item is-back" onClick={onBack}>
        ← Start from a design
      </button>
      <hr />
      {starts.map((start) => (
        <button
          key={start.id}
          type="button"
          className="pb-item is-start"
          role="menuitem"
          onClick={() => onStart(start)}
        >
          <span>{start.label}</span>
          <div className="pb-sample">
            {start.doc.script.l.length > 0 ? (
              <DrawnLines ansi={start.ansi} env={env} />
            ) : (
              <span className="pb-dim">Nothing yet</span>
            )}
          </div>
        </button>
      ))}
    </>
  );
}
