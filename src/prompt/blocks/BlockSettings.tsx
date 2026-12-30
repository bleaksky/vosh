import { useMemo, useRef, useState, type ReactNode } from 'react';
import type { PromptState } from '../../ipc/prompt';
import {
  promptScriptRead,
  type PromptBlock,
  type ScriptIf,
  type ScriptJoin,
  type ScriptUnit,
  type ScriptValue,
} from '../../ipc/promptScript';
import { scrollWithin } from '../../lib/scrollWithin';
import { cx } from '../../ui';
import type { BandEnv } from '../../terminal/bandCells';
import { Draft } from './Draft';
import { Drawn } from './Drawn';
import { useUnitsDrawn, type UnitsFrom } from './drawing';
import {
  armOf,
  aroundOf,
  formIsOn,
  isFlipped,
  formsOf,
  freeName,
  kindOf,
  newTest,
  ownerOf,
  blockCall,
  blockName,
  ownBlockOf,
  ownBlocks,
  rulesOf,
  saveAsBlock,
  selectGroup,
  setAround,
  setElse,
  setInk,
  setInkTo,
  setLook,
  setTest,
  setTrunc,
  setUnderlineInk,
  setValue,
  setWhen,
  setWidth,
  setWords,
  sharedLook,
  splitBlock,
  throughBlock,
  toggleFlag,
  toggleFlip,
  toggleGameColor,
  toggleGlow,
  toggleUnderline,
  wideFun,
  withForm,
  WIDTH,
  type WhenKind,
} from './edits';
import { useEditorWords } from './editorKind';
import { CopyButton } from './CopyButton';
import { commandOf } from './notSent';
import { firstTo } from './inks';
import { codeExpr, nameOf, sayWhen } from './say';
import { StylesMenu } from './StylesMenu';
import { Swatches, type InkTools } from './Swatches';
import { TestFields } from './TestFields';
import { nudge, remove, Work, type Tree } from './tree';
import { answerReads, askedName, valueInfo, withAsked } from './values';

// The settings of the blocks you pick, on the right: how a value shows
// and the text beside it, its look, and when it shows.

/** The looks a bar can have, each as six cells of it. */
const BAR_LOOKS: readonly (readonly [name: string, sample: string])[] = [
  ['blocks', '████░░'],
  ['ticks', '||||··'],
  ['dashes', '------'],
  ['braille', '⠿⠿⠿⠿⠤⠤'],
  ['slats', '▰▰▰▰▱▱'],
  ['line', '━━━━──'],
  ['smooth', '███▌  '],
  ['shade', '▓▓▓▓░░'],
  ['medium', '████▒▒'],
  ['braille-thick', '⣿⣿⣿⣿⣀⣀'],
];

const STYLES = [
  ['bold', <b key="b">B</b>],
  ['italic', <i key="i">I</i>],
  ['underline', <u key="u">U</u>],
  ['strike', <s key="s">S</s>],
] as const;

const JOINS: readonly ScriptJoin[] = ['and', 'or', 'xor'];

/** The most of a block's script the title shows. */
const CODE_MAX = 56;

export type Edit = (fn: (tree: Tree) => Tree, merge?: string) => void;

interface BlockSettingsProps {
  tree: Tree;
  drawn: ReadonlyMap<ScriptUnit, PromptBlock>;
  state: PromptState | null;
  from: UnitsFrom;
  env: BandEnv;
  inks: InkTools;
  naming: boolean;
  setNaming: (on: boolean) => void;
  /** Change the prompt. Changes with one `merge` name in a row are one
   *  step for Undo. */
  edit: Edit;
}

function Field({ label, children }: { label?: string; children: ReactNode }) {
  return (
    <div className="pb-field">
      {label && <em>{label}</em>}
      {children}
    </div>
  );
}

export function BlockSettings(props: BlockSettingsProps) {
  const { tree, drawn, state, env, edit } = props;
  const view = useMemo(() => new Work(tree, false), [tree]);
  const units = view.picked;
  const only = view.one;
  if (units.length === 0) return null;
  const val = only?.t === 'val' ? only : null;
  const group = only?.t === 'if' ? only : null;
  const layout = only?.t === 'nl' || only?.t === 'right';
  const words = units.every((unit) => unit.t === 'text');

  let title = `${units.length} blocks`;
  if (val) title = nameOf(val);
  else if (group) title = `Shown ${sayWhen(group.arms[0].c)}`;
  else if (words) title = 'Text';
  else if (only) title = only.t === 'nl' ? 'New line' : 'Right edge';
  const code = val || group ? (drawn.get(units[0])?.code ?? '') : '';
  const command = val && commandOf(val, state);

  return (
    <>
      <div className="pb-title">
        <b>{title}</b>
        {code && (
          <span className="pb-mono">
            {code.length > CODE_MAX ? `${code.slice(0, CODE_MAX - 1)}…` : code}
          </span>
        )}
        <span className="pb-space" />
        <button
          type="button"
          className="pb-btn is-quiet"
          aria-label="Move left"
          onClick={() => edit((t) => nudge(t, -1))}
        >
          ←
        </button>
        <button
          type="button"
          className="pb-btn is-quiet"
          aria-label="Move right"
          onClick={() => edit((t) => nudge(t, 1))}
        >
          →
        </button>
        <button type="button" className="pb-btn is-danger" onClick={() => edit(remove)}>
          Remove
        </button>
      </div>
      {command && <NotSent key={command} command={command} />}
      <div className="pb-fields">
        <div>
          {val && <ValueFields {...props} val={val} view={view} />}
          {words && !val && (
            <Field label="Words">
              <Draft
                className="pb-input pb-mono pb-grow"
                aria-label="Words"
                value={units.map((unit) => (unit.t === 'text' ? unit.s : '')).join('')}
                onValue={(typed) => edit((t) => setWords(t, typed), 'words')}
              />
            </Field>
          )}
          {group && (
            <Field label="Contents">
              <div className="pb-forms">
                <span>
                  <Contents group={group} drawn={drawn} env={env} />
                </span>
              </div>
            </Field>
          )}
          {!layout && <SaveBlock {...props} />}
        </div>
        {!layout && (
          <>
            <LookFields units={units} val={val} inks={props.inks} edit={edit} />
            <WhenFields tree={tree} view={view} val={val} state={state} edit={edit} />
          </>
        )}
      </div>
    </>
  );
}

/** Why a value stays empty, with the command that makes the game send it. */
function NotSent({ command }: { command: string }) {
  return (
    <div className="pb-missing">
      <p>
        <i className="pb-warn dot is-warn" aria-hidden="true" />
        <span>Your game does not send this value. To show it, type this command in the game.</span>
      </p>
      <div className="pb-command">
        <code>{command}</code>
        <CopyButton text={command} />
      </div>
    </div>
  );
}

function Contents({
  group,
  drawn,
  env,
}: {
  group: ScriptIf;
  drawn: BlockSettingsProps['drawn'];
  env: BandEnv;
}) {
  const inside = group.arms[0].l;
  if (inside.length === 0) return <>nothing yet</>;
  return (
    <>
      {inside.map((unit, i) => {
        if (unit.t === 'text') return unit.s;
        if (unit.t === 'val') return <Drawn key={i} ansi={drawn.get(unit)?.ansi ?? ''} env={env} />;
        return unit.t === 'if' ? '…' : ' ';
      })}
    </>
  );
}

function ValueFields({
  tree,
  from,
  env,
  edit,
  val,
  view,
}: BlockSettingsProps & { val: ScriptValue; view: Work }) {
  const { script } = tree;
  const info = val.e.k === 'name' ? valueInfo(val.e.n) : undefined;
  const call = blockCall(val);
  const saved = ownBlockOf(script, val);
  const forms = formsOf(val).map((form) => ({ form, unit: withForm(val, form) }));
  const mine =
    forms.length > 0 || call
      ? ownBlocks(script)
          .filter(({ inputs }) => inputs.length > 0)
          .map((own) => ({ own, unit: throughBlock(val, own) }))
      : [];
  const drawn = useUnitsDrawn(
    [...forms, ...mine].map(({ unit }) => unit),
    from,
  );
  const wide = wideFun(val);
  const width = wide?.width ?? WIDTH.stock;
  const trunc = val.fns.find((f) => f.n === 'trunc');
  const shows = (unit: ScriptValue, label: string) => {
    const { ansi } = drawn(unit);
    return ansi ? <Drawn ansi={ansi} env={env} /> : label;
  };
  const beside = (side: 'before' | 'after', label: string, placeholder: string) => (
    <Draft
      className="pb-input pb-mono"
      size={7}
      placeholder={placeholder}
      aria-label={label}
      value={aroundOf(view, side)}
      onValue={(typed) => edit((t) => setAround(t, side, typed), side)}
    />
  );
  const split = (quiet: boolean) => (
    <button
      type="button"
      className={cx('pb-btn', quiet && 'is-quiet')}
      onClick={() => edit(splitBlock)}
    >
      Split into blocks
    </button>
  );
  return (
    <>
      {info?.ask && val.e.k === 'name' && (
        <Field label={info.ask[0]}>
          <Draft
            className="pb-input pb-mono pb-grow"
            aria-label={info.ask[0]}
            value={askedName(val.e.n)}
            onValue={(typed) => {
              if (!answerReads(typed)) return;
              edit(
                (t) =>
                  setValue(t, (now) =>
                    now.e.k === 'name'
                      ? { ...now, e: { ...now.e, n: withAsked(now.e.n, typed) } }
                      : now,
                  ),
                'ask',
              );
            }}
          />
        </Field>
      )}
      {forms.length + mine.length > 0 && (
        <Field label="Show as">
          <div className="pb-forms">
            {forms.map(({ form, unit }) => (
              <button
                key={form.label}
                type="button"
                title={form.label}
                aria-label={form.label}
                aria-pressed={formIsOn(val, form)}
                onClick={() => edit((t) => setValue(t, (now) => withForm(now, form)))}
              >
                {shows(unit, form.label)}
              </button>
            ))}
            {mine.map(({ own, unit }) => (
              <button
                key={`block ${own.name}`}
                type="button"
                title={`Your block ${own.name}`}
                aria-pressed={call?.name === own.name}
                onClick={() => edit((t) => setValue(t, (now) => throughBlock(now, own)))}
              >
                {shows(unit, own.name)}
              </button>
            ))}
          </div>
        </Field>
      )}
      {call && saved && (
        <Field label={call.name}>
          <div className="pb-row">
            {saved.inputs.slice(1).map((input, i) => {
              const arg = call.args[i];
              return (
                <label key={input} className="pb-row">
                  {input}{' '}
                  <Draft
                    className="pb-input pb-mono"
                    size={8}
                    value={arg?.k === 'str' ? arg.s : arg ? codeExpr(arg) : ''}
                    onValue={(typed) =>
                      edit(
                        (t) =>
                          setValue(t, (now) => ({
                            ...now,
                            fns: now.fns.map((f) => {
                              if (f.n !== 'block') return f;
                              const args = [...f.args];
                              args[i] = { k: 'str', s: typed };
                              return { ...f, args };
                            }),
                          })),
                        `input ${input}`,
                      )
                    }
                  />
                </label>
              );
            })}
            {split(true)}
          </div>
        </Field>
      )}
      {!call && saved && <Field label="One of your blocks">{split(false)}</Field>}
      {wide && (
        <Field label="Width">
          <div className="pb-row">
            <button
              type="button"
              className="pb-btn"
              aria-label="Narrower"
              onClick={() => edit((t) => setWidth(t, width - 1), 'width')}
            >
              −
            </button>
            <Draft
              className="pb-input is-number"
              inputMode="numeric"
              aria-label="Width in characters"
              late
              value={String(width)}
              onValue={(typed) => {
                const next = parseInt(typed, 10);
                if (next) edit((t) => setWidth(t, next));
              }}
            />
            <button
              type="button"
              className="pb-btn"
              aria-label="Wider"
              onClick={() => edit((t) => setWidth(t, width + 1), 'width')}
            >
              +
            </button>
            {wide.n === 'bar' && (
              <select
                className="pb-select"
                aria-label="Look of the bar"
                value={wide.look ?? 'blocks'}
                onChange={(e) => {
                  const look = e.target.value;
                  edit((t) => setLook(t, look));
                }}
              >
                {BAR_LOOKS.map(([look, sample]) => (
                  <option key={look} value={look}>
                    {sample} {look}
                  </option>
                ))}
              </select>
            )}
            <div className="pb-seg">
              <button
                type="button"
                title="The bar gets longer as the number goes down"
                aria-pressed={isFlipped(val)}
                onClick={() => edit(toggleFlip)}
              >
                Flip
              </button>
            </div>
          </div>
        </Field>
      )}
      {!wide && info?.type === 'text' && !call && (
        <Field label="Maximum length">
          <div className="pb-row">
            <Draft
              className="pb-input is-number"
              inputMode="numeric"
              placeholder="Any"
              aria-label="Maximum length"
              value={trunc && 'v' in trunc ? String(trunc.v) : ''}
              onValue={(typed) => edit((t) => setTrunc(t, parseInt(typed, 10) || null), 'trunc')}
            />{' '}
            characters
          </div>
        </Field>
      )}
      <Field label="Text before and after">
        <div className="pb-row">
          {beside('before', 'Text before', '[')}
          <span className="pb-mono">{nameOf(val)}</span>
          {beside('after', 'Text after', ']')}
        </div>
        <small>Vosh hides this text when the value is empty.</small>
      </Field>
    </>
  );
}

function SaveBlock({ tree, naming, setNaming, edit }: BlockSettingsProps) {
  const several = tree.sel !== null && tree.sel.b - tree.sel.a > 1;
  const [name, setName] = useState('');
  const [problem, setProblem] = useState<string | null>(null);
  const asked = useRef(0);
  if (!naming) {
    return (
      <Field>
        <button
          type="button"
          className="pb-btn"
          onClick={() => {
            setName('');
            setProblem(null);
            setNaming(true);
          }}
        >
          {several ? 'Save as one block' : 'Save this block'}
        </button>
        <small>Use it again for other values.</small>
      </Field>
    );
  }
  const save = async () => {
    const next = blockName(name);
    if (!next) return;
    // The script reader knows which names are free for a block.
    const at = ++asked.current;
    const read = await promptScriptRead(`block ${next} = x\n`).catch(() => null);
    if (at !== asked.current || !read) return;
    if (!('script' in read)) {
      setProblem(read.problem.msg);
      return;
    }
    setNaming(false);
    edit((t) => saveAsBlock(t, freeName(t.script, next)));
  };
  return (
    <Field label="Name of your block">
      <div className="pb-row">
        <input
          className="pb-input pb-mono"
          size={12}
          autoFocus
          autoCapitalize="off"
          autoComplete="off"
          spellCheck={false}
          placeholder="tag"
          aria-label="Name of your block"
          value={name}
          onChange={(e) => {
            asked.current += 1;
            setName(e.target.value);
            setProblem(null);
          }}
          onKeyDown={(e) => {
            if (e.key === 'Enter') void save();
          }}
        />
        <button type="button" className="pb-btn" onClick={() => void save()}>
          Save
        </button>
      </div>
      {problem && <small role="alert">{problem}</small>}
    </Field>
  );
}

function LookFields({
  units,
  val,
  inks,
  edit,
}: {
  units: ScriptUnit[];
  val: ScriptValue | null;
  inks: InkTools;
  edit: Edit;
}) {
  const { st, fg, bg, fgTo, bgTo } = sharedLook(units);
  const info = val?.e.k === 'name' ? valueInfo(val.e.n) : undefined;
  const byGame = val?.fns.some((f) => f.n === 'game-color') ?? false;
  const ink = (side: 'fg' | 'bg') => (color: string, run?: string) =>
    edit((t) => setInk(t, side, color), run);
  // The second color comes into view as you add it.
  const added = useRef(false);
  const showAdded = (el: HTMLElement | null) => {
    if (!el || !added.current) return;
    added.current = false;
    scrollWithin(el, { block: 'nearest' });
  };
  /** The switch that adds a second color. A background has no color of its
   *  own to start from. */
  const gradient = (side: 'fg' | 'bg', from: string | null, to: string | null) =>
    (to !== '' || side === 'fg' || from !== '') && (
      <div className="pb-own">
        <button
          type="button"
          className={cx('pb-btn', to !== '' && 'is-on')}
          aria-pressed={to !== ''}
          onClick={() => {
            added.current = to === '';
            edit((t) => setInkTo(t, side, to === '' ? firstTo(from) : ''));
          }}
        >
          Gradient
        </button>
      </div>
    );
  const second = (side: 'fg' | 'bg', to: string | null) =>
    to !== '' && (
      <div ref={(el) => showAdded(el)}>
        <Swatches
          label="Second color"
          side={`${side}To`}
          ink={to}
          tools={inks}
          onInk={(color, run) => edit((t) => setInkTo(t, side, color), run)}
        />
      </div>
    );
  return (
    <div>
      <Swatches
        label="Color"
        side="fg"
        ink={fg}
        full={info?.type === 'gauge' || info?.type === 'share'}
        tools={inks}
        onInk={ink('fg')}
      >
        {!byGame && gradient('fg', fg, fgTo)}
        {info?.game && (
          <small>
            {byGame
              ? 'Vosh uses the game color.'
              : 'The game has its own color for this value. Vosh does not use it.'}{' '}
            <button
              type="button"
              className="pb-btn is-quiet is-inline"
              onClick={() => edit(toggleGameColor)}
            >
              {byGame ? 'Use my color' : 'Use the game color'}
            </button>
          </small>
        )}
      </Swatches>
      {!byGame && second('fg', fgTo)}
      <Swatches label="Background" side="bg" ink={bg} tools={inks} onInk={ink('bg')}>
        {gradient('bg', bg, bgTo)}
      </Swatches>
      {second('bg', bgTo)}
      <Field label="Style">
        <div className="pb-row">
          {STYLES.map(([flag, letter]) => (
            <button
              key={flag}
              type="button"
              className={cx('pb-btn', st[flag] && 'is-on')}
              aria-pressed={!!st[flag]}
              aria-label={flag}
              onClick={() => edit((t) => toggleFlag(t, flag))}
            >
              {letter}
            </button>
          ))}
          <StylesMenu
            st={st}
            onFlag={(flag) => edit((t) => toggleFlag(t, flag))}
            onGlow={(glow) => edit((t) => toggleGlow(t, glow))}
            onLine={(kind) => edit((t) => toggleUnderline(t, kind))}
            inks={inks}
            onLineInk={(color, run) => edit((t) => setUnderlineInk(t, color), run)}
          />
        </div>
      </Field>
    </div>
  );
}

function WhenFields({
  tree,
  view,
  val,
  state,
  edit,
}: {
  tree: Tree;
  view: Work;
  val: ScriptValue | null;
  state: PromptState | null;
  edit: Edit;
}) {
  const { clickElse } = useEditorWords();
  const owner = ownerOf(view);
  const test = armOf(owner)?.c ?? null;
  const kind = kindOf(test, rulesOf(tree.script));
  const hasOne = val ? val.e.k === 'name' : test !== null && kind === 'has';
  const kinds: (readonly [WhenKind, string])[] = [
    ['always', 'Always'],
    ...(hasOne ? ([['has', 'Has a value']] as const) : []),
    ['fight', 'In a fight'],
    ['calm', 'Out of a fight'],
    ['own', 'Your own test'],
  ];
  const other = owner?.n.other;
  const words = !other || other.every((unit) => unit.t === 'text');
  const up = view.sel && !owner ? view.parent(view.sel.l) : null;
  const above = up?.l[up.i];
  const joined = test?.k === 'and' || test?.k === 'or' || test?.k === 'xor';
  return (
    <div>
      <Field label="Show when">
        <div className="pb-seg">
          {kinds.map(([to, label]) => (
            <button
              key={to}
              type="button"
              aria-pressed={kind === to}
              onClick={() => {
                if (kind !== to) edit((t) => setWhen(t, to));
              }}
            >
              {label}
            </button>
          ))}
        </div>
      </Field>
      {test && (
        <>
          <Field>
            <TestFields
              c={test}
              script={tree.script}
              state={state}
              onTest={(path, fn, field) => edit((t) => setTest(t, path, fn), field)}
            />
            {!joined && (
              <div className="pb-row is-under">
                {JOINS.map((k) => (
                  <button
                    key={k}
                    type="button"
                    className="pb-btn is-quiet"
                    onClick={() => edit((t) => setTest(t, [], (c) => ({ k, l: [c, newTest()] })))}
                  >
                    + {k}
                  </button>
                ))}
              </div>
            )}
          </Field>
          <Field label="If not, show">
            <div className="pb-row">
              {words ? (
                <Draft
                  className="pb-input pb-mono pb-grow"
                  placeholder="Nothing"
                  aria-label="If not, show"
                  value={(other ?? []).map((unit) => (unit.t === 'text' ? unit.s : '')).join('')}
                  onValue={(typed) => edit((t) => setElse(t, typed), 'else')}
                />
              ) : (
                <span className="pb-dim">{clickElse}</span>
              )}
            </div>
          </Field>
        </>
      )}
      {up && above?.t === 'if' && (
        <Field>
          <small className="is-only">
            This is in a group. The group shows{' '}
            {sayWhen(above.arms[Math.min(up.arm, above.arms.length - 1)].c)}.{' '}
            <button
              type="button"
              className="pb-btn is-quiet is-inline"
              onClick={() => edit(selectGroup)}
            >
              Select the group
            </button>
          </small>
        </Field>
      )}
    </div>
  );
}
