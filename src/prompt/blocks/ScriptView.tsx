import {
  memo,
  useCallback,
  useEffect,
  useId,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type ClipboardEvent,
  type CSSProperties,
  type KeyboardEvent,
  type ReactNode,
  type RefObject,
} from 'react';
import type { PromptState } from '../../ipc/prompt';
import { mayHoldCodes, promptScriptPasted, type ScriptUnit } from '../../ipc/promptScript';
import { useEscape } from '../../lib/escapeStack';
import { scrollWithin } from '../../lib/scrollWithin';
import type { BandEnv } from '../../terminal/bandCells';
import { cx } from '../../ui';
import { CopyButton } from './CopyButton';
import { Drawn } from './Drawn';
import { NOTHING, useUnitsDrawn, type UnitsFrom } from './drawing';
import { useEditorWords } from './editorKind';
import { commandToSend } from './notSent';
import { sayWhen } from './say';
import {
  lineOf,
  namesOf,
  offersAt,
  sayWord,
  scriptRuns,
  stillWriting,
  wordAt,
  type Offers,
  type Run,
} from './scriptText';
import type { BlocksState } from './useBlocks';
import { askedName, valueInfo, valueList, type ValueInfo } from './values';

// Your prompt as script. The text has its colors under a plain field, so
// the caret, the selection, accents and input methods are the system's
// own. A list offers the words that can come next, and the line at the
// foot says what the word at the cursor does or what does not read.

interface ScriptViewProps {
  blocks: BlocksState;
  text: string;
  state: PromptState | null;
  from: UnitsFrom;
  env: BandEnv;
  field: RefObject<HTMLTextAreaElement>;
}

export function ScriptView({ blocks, text, state, from, env, field }: ScriptViewProps) {
  const { problem, tree } = blocks;
  const script = tree?.script ?? null;
  const words = useEditorWords();
  const names = useMemo(() => namesOf(script), [script]);
  const values = useMemo(() => valueList(state), [state]);
  const notSent = useCallback((name: string) => commandToSend(name, state) !== null, [state]);
  const code = useRef<HTMLPreElement | null>(null);
  const foot = useRef<HTMLDivElement | null>(null);
  // Where the caret is while the field has the keys.
  const [caret, setCaret] = useState<number | null>(null);
  const [open, setOpen] = useState<(Offers & { at: number }) | null>(null);
  const [picked, setPicked] = useState(0);
  const listId = useId();
  // Where the caret goes once the next text shows.
  const caretTo = useRef<number | null>(null);
  const shown = useRef(text);

  // A text that did not come from the keys, such as an earlier one from
  // Undo, puts the caret after what changed in it.
  useLayoutEffect(() => {
    const el = field.current;
    const before = shown.current;
    shown.current = text;
    if (!el) return;
    if (caretTo.current !== null) {
      el.setSelectionRange(caretTo.current, caretTo.current);
      caretTo.current = null;
    } else if (before !== text) {
      const at = changeEnd(before, text);
      el.setSelectionRange(at, at);
      setOpen(null);
    }
  }, [text, field]);

  useEffect(() => {
    const el = field.current;
    if (!el) return;
    const doc = el.ownerDocument;
    const says = foot.current;
    const follow = (e?: Event) => {
      // As the keys go from one to the other, the event says where to.
      const to =
        e instanceof FocusEvent && e.type !== 'focus' ? e.relatedTarget : doc.activeElement;
      // The Copy button under the script keeps the line it is in.
      if (to instanceof Node && says?.contains(to)) return;
      const on = to === el;
      setCaret(on ? el.selectionEnd : null);
      setOpen((now) => (now && (!on || now.at !== el.selectionEnd) ? null : now));
    };
    doc.addEventListener('selectionchange', follow);
    el.addEventListener('focus', follow);
    el.addEventListener('blur', follow);
    says?.addEventListener('focusout', follow);
    follow();
    return () => {
      doc.removeEventListener('selectionchange', follow);
      el.removeEventListener('focus', follow);
      el.removeEventListener('blur', follow);
      says?.removeEventListener('focusout', follow);
    };
  }, [field]);

  const put = (next: string, at: number) => {
    shown.current = next;
    blocks.write(next);
    setCaret(at);
  };

  const onType = (el: HTMLTextAreaElement) => {
    const at = el.selectionStart;
    put(el.value, at);
    const offers = el.selectionEnd === at ? offersAt(el.value, at, names, values, notSent) : null;
    setOpen(offers && { ...offers, at });
    setPicked(0);
  };

  /** A design in the old codes pastes as its script. Anything else pastes
   *  as in any field. */
  const onPaste = (e: ClipboardEvent<HTMLTextAreaElement>) => {
    const words = e.clipboardData.getData('text/plain').replace(/\r\n?/g, '\n');
    if (!mayHoldCodes(words)) return;
    e.preventDefault();
    const el = e.currentTarget;
    const place = (puts: string) => {
      const { value, selectionStart, selectionEnd } = el;
      const at = selectionStart + puts.length;
      const next = value.slice(0, selectionStart) + puts + value.slice(selectionEnd);
      if (next === value) el.setSelectionRange(at, at);
      else {
        caretTo.current = at;
        put(next, at);
      }
      setOpen(null);
    };
    promptScriptPasted(words)
      .then((old) => place(old?.text ?? words))
      .catch(() => place(words));
  };

  const accept = (index: number) => {
    const offer = open?.list[index];
    if (!open || !offer) return;
    const rest = text.slice(open.to);
    const word = offer.puts ?? offer.word;
    // The brace that closes is there already.
    const puts = word.endsWith('}') && rest.startsWith('}') ? word.slice(0, -1) : word;
    caretTo.current = open.from + puts.length;
    put(text.slice(0, open.from) + puts + rest, caretTo.current);
    setOpen(null);
    field.current?.focus({ preventScroll: true });
  };

  useEscape(open !== null, () => setOpen(null));

  const onKeyDown = (e: KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.nativeEvent.isComposing || e.nativeEvent.keyCode === 229) return;
    if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'z') {
      e.preventDefault();
      if (e.shiftKey) blocks.redo();
      else blocks.undo();
      return;
    }
    if (!open || e.metaKey || e.ctrlKey || e.altKey) return;
    const last = open.list.length - 1;
    switch (e.key) {
      case 'ArrowDown':
        setPicked(picked >= last ? 0 : picked + 1);
        break;
      case 'ArrowUp':
        setPicked(picked <= 0 ? last : picked - 1);
        break;
      case 'Enter':
      case 'Tab':
        if (e.shiftKey) return;
        accept(picked);
        break;
      default:
        return;
    }
    e.preventDefault();
  };

  const bad = problem && !stillWriting(problem, caret) ? problem : null;
  const lines = useMemo(() => scriptRuns(text, names, bad, notSent), [text, names, bad, notSent]);
  const at = caret === null ? null : valueAt(text, caret, values);
  const command = !bad && at?.info && !at.says ? commandToSend(at.name, state) : null;

  return (
    <div className="pb-script">
      <div className="pb-code" onScroll={() => setOpen(null)}>
        <pre ref={code} aria-hidden="true">
          {lines.map((runs, i) => (
            <CodeLine key={i} runs={runs} />
          ))}
        </pre>
        <textarea
          ref={field}
          value={text}
          aria-label={words.script}
          aria-autocomplete="list"
          aria-controls={open ? listId : undefined}
          aria-activedescendant={open ? `${listId}-${picked}` : undefined}
          aria-describedby={`${listId}-says`}
          autoCapitalize="off"
          autoComplete="off"
          autoCorrect="off"
          spellCheck={false}
          onChange={(e) => onType(e.currentTarget)}
          onKeyDown={onKeyDown}
          onPaste={onPaste}
          onPointerDown={() => setOpen(null)}
        />
      </div>
      <div
        ref={foot}
        id={`${listId}-says`}
        className={cx('pb-says', bad && 'is-bad', command && 'is-missing')}
        role="status"
      >
        {bad ? (
          `Line ${lineOf(text, bad.at)}. ${bad.msg}`
        ) : command ? (
          <NotSent key={command} command={command} />
        ) : (
          <Says {...{ blocks, at, from, env }} />
        )}
      </div>
      {open && (
        <OfferList
          id={listId}
          offers={open}
          picked={picked}
          code={code}
          text={text}
          onPick={accept}
        />
      )}
    </div>
  );
}

/** The end of what is new in `after`. */
function changeEnd(before: string, after: string): number {
  const most = Math.min(before.length, after.length);
  let start = 0;
  while (start < most && before[start] === after[start]) start += 1;
  let end = 0;
  while (end < most - start && before.at(-1 - end) === after.at(-1 - end)) end += 1;
  return after.length - end;
}

const CodeLine = memo(
  function CodeLine({ runs }: { runs: Run[] }) {
    return (
      <div className="pb-code-line">
        {runs.length === 0 ? (
          <br />
        ) : (
          runs.map((run, i) => (
            <span
              key={i}
              className={cx(
                run.tone && `is-${run.tone}`,
                run.ink && 'is-ink',
                run.bad && 'is-bad',
                run.missing && 'is-missing',
              )}
              style={run.ink ? ({ '--pb-ink': inkColor(run.ink) } as CSSProperties) : undefined}
            >
              {run.text}
              {run.missing && <i className="pb-warn dot is-warn" />}
            </span>
          ))
        )}
      </div>
    );
  },
  (a, b) => JSON.stringify(a.runs) === JSON.stringify(b.runs),
);

const inkColor = (ink: string) =>
  ink.startsWith('#') ? ink : ink === 'plain' ? 'var(--pb-fg)' : `var(--pb-c-${ink})`;

/** The word at the cursor, the value it names, and what it does when it
 *  is a word of the language. */
interface AtCaret {
  word: string;
  name: string;
  info: ValueInfo | undefined;
  says: string | null;
}

function valueAt(text: string, caret: number, values: readonly ValueInfo[]): AtCaret | null {
  const at = wordAt(text, caret);
  if (!at) return null;
  const name = at.word.replace(/%$/, '');
  const info = valueInfo(name) ?? values.find((value) => value.name === name);
  return { word: at.word, name, info, says: at.value && info ? null : sayWord(at.word) };
}

/** Why the value at the cursor stays empty, with the command that makes
 *  the game send it. */
function NotSent({ command }: { command: string }) {
  return (
    <>
      <i className="pb-warn dot is-warn" aria-hidden="true" />
      <span>Your game does not send this value. To show it, type</span>
      <code>{command}</code>
      <span>in the game.</span>
      <CopyButton text={command} />
    </>
  );
}

/** What the word at the cursor does, or how to start. */
function Says({
  blocks,
  at,
  from,
  env,
}: {
  blocks: BlocksState;
  at: AtCaret | null;
  from: UnitsFrom;
  env: BandEnv;
}) {
  const { name = '', info, says } = at ?? {};
  const pct = !!at?.word.endsWith('%');
  const unit: ScriptUnit | null =
    at && info && !says && (!info.ask || askedName(name))
      ? { t: 'val', e: { k: 'name', n: name, ...(pct ? { pct } : {}) }, fns: [], st: {} }
      : null;
  const units = useMemo(
    () => (unit ? [unit] : []),
    // The unit comes new on each render, and only its name counts.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [unit ? at?.word : null],
  );
  const draw = useUnitsDrawn(units, from);
  const { hint } = useEditorWords();
  if (!at?.word) return hint;
  const word = <b>{at.word}</b>;
  const said = (rest: ReactNode) => (
    <>
      {word} {rest}.
    </>
  );
  if (says) return said(says);
  if (unit && info) {
    const drawn = draw(unit);
    const label = info.ask ? `${info.label} ${askedName(name)}` : info.label;
    const now = drawn.off || !drawn.ansi ? 'empty' : <Drawn ansi={drawn.ansi} env={env} />;
    // Until the first drawing comes, the name alone.
    if (drawn === NOTHING) return said(label);
    return said(
      <>
        {label}, now {now === 'empty' ? now : <b>{now}</b>}
      </>,
    );
  }
  const def = blocks.tree?.script.defs?.find((d) => 'name' in d && d.name === at.word);
  if (def?.d === 'block') return said('is one of your blocks');
  if (def?.d === 'rule') return said(`is true ${sayWhen(def.c)}`);
  return hint;
}

/** The words that can finish what you type, under the caret, or over it
 *  with no room there. */
function OfferList({
  id,
  offers,
  picked,
  code,
  text,
  onPick,
}: {
  id: string;
  offers: Offers;
  picked: number;
  code: RefObject<HTMLPreElement>;
  text: string;
  onPick: (index: number) => void;
}) {
  const list = useRef<HTMLDivElement | null>(null);
  useLayoutEffect(() => {
    const el = list.current;
    const at = code.current && caretBox(code.current, text, offers.to);
    if (!el || !at) return;
    const { offsetWidth: w, offsetHeight: h } = el;
    const under = at.bottom + 4;
    el.style.left = `${Math.max(6, Math.min(window.innerWidth - w - 10, at.left - 8))}px`;
    el.style.top = `${under + h + 4 > window.innerHeight ? at.top - h - 6 : under}px`;
  }, [code, text, offers]);
  useLayoutEffect(() => {
    scrollWithin(list.current?.children[picked] ?? null, { block: 'nearest' });
  }, [picked, offers]);
  return (
    <div ref={list} id={id} className="pb-offers" role="listbox" aria-label="Words">
      {offers.list.map((offer, i) => (
        <button
          key={`${offer.word}-${i}`}
          id={`${id}-${i}`}
          type="button"
          role="option"
          aria-selected={i === picked}
          tabIndex={-1}
          onMouseDown={(e) => e.preventDefault()}
          onClick={() => onPick(i)}
        >
          <code>{offer.word}</code>
          <span>{offer.says}</span>
        </button>
      ))}
    </div>
  );
}

/** Where the caret at `at` is on screen, from the colored text. */
function caretBox(pre: HTMLElement, text: string, at: number): DOMRect | null {
  const before = text.slice(0, at);
  const line = pre.children[before.split('\n').length - 1];
  if (!line) return null;
  let left = before.length - (before.lastIndexOf('\n') + 1);
  const walk = document.createTreeWalker(line, NodeFilter.SHOW_TEXT);
  for (let node = walk.nextNode(); node; node = walk.nextNode()) {
    const { length } = node.textContent ?? '';
    if (left <= length) {
      const range = document.createRange();
      range.setStart(node, left);
      range.collapse(true);
      return range.getBoundingClientRect();
    }
    left -= length;
  }
  return line.getBoundingClientRect();
}
