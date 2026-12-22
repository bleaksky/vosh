import {
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type CSSProperties,
  type KeyboardEvent,
  type MouseEvent as ReactMouseEvent,
  type ReactNode,
} from 'react';
import type { BandEnv } from '../terminal/bandCells';
import { indexedRgb, toHex } from '../theme/color';
import type { PromptFieldState, PromptState } from '../ipc/prompt';
import type {
  PromptColorChoice,
  PromptPiece,
  PromptSpanColor,
  PromptWhen,
} from '../ipc/promptDesign';
import { useEscape } from '../lib/escapeStack';
import { scrollWithin } from '../lib/scrollWithin';
import { cx, PlusIcon } from '../ui';
import { MenuItem, MenuSeparator } from '../ui/MenuSurface';
import { CardMenu } from './CardMenu';
import {
  allHave,
  backPlan,
  breakPlan,
  caretAt,
  chipName,
  colorPlan,
  copyText,
  cutPlan,
  forwardPlan,
  groupUnits,
  lineEnd,
  lineStart,
  pastePlan,
  rangeOf,
  stylePlan,
  typePlan,
  valuePlan,
  whenPlan,
  wordAt,
  wordEnd,
  wordStart,
  type ChipSelection,
  type Plan,
  type Unit,
} from './chipEdit';
import { fieldName, flatRows, pickerGroups, rowStatus } from './pickerRows';
import { groupWaits, tagText } from './promptGroups';
import { THEME_SWATCHES } from './promptPieces';
import type { ChipModel } from './useChipEditor';

// The prompt card's editor: your design as text you type into. Words
// draw in their own colors and styles, each value is a chip that reads
// its name, and a group shows as a tag before it, Only with Tank or Only
// in a fight, and End after it. Click to put the caret, drag or Shift
// click to select, click a value or a tag to select it or its group, and
// type. Typing % opens a list of values to add, the toolbar colors,
// styles or groups what you select, and Command C and V copy and paste
// parts as design text. A hidden field takes the keys, so the editor
// works the same with any input method, and holds the text of what you
// select so a copy reads it. Every change goes to the engine and comes
// back as the new design, which the card saves.

interface PromptChipsProps {
  pieces: readonly PromptPiece[];
  units: readonly Unit[];
  sel: ChipSelection | null;
  env: BandEnv;
  state: PromptState | null;
  onSelect: (sel: ChipSelection | null) => void;
  run: (make: (model: ChipModel) => Plan | null) => void;
  onUndo: () => void;
}

/** A span color as CSS, through the theme's palette. */
function spanCss(color: PromptSpanColor, palette: readonly string[], own: string): string {
  switch (color.kind) {
    case 'index':
      return toHex(indexedRgb(color.index, palette));
    case 'rgb':
      return toHex(color);
    default:
      return own;
  }
}

/** How the words of a part draw: its colors and styles. */
function wordStyle(p: PromptPiece, env: BandEnv): CSSProperties {
  const line = p.underline_style;
  return {
    color: spanCss(p.ink, env.palette, env.fg),
    background: p.ground.kind === 'default' ? undefined : spanCss(p.ground, env.palette, env.bg),
    fontWeight: p.bold ? 700 : undefined,
    fontStyle: p.italic ? 'italic' : undefined,
    opacity: p.dim ? 0.6 : undefined,
    textDecorationLine:
      [p.underline || line ? 'underline' : '', p.strike ? 'line-through' : '']
        .filter(Boolean)
        .join(' ') || undefined,
    textDecorationStyle:
      line === 'double' || line === 'dotted' || line === 'dashed'
        ? line
        : line === 'curly'
          ? 'wavy'
          : undefined,
  };
}

/** A row of the list that typing % opens. */
interface ValueRow {
  field: PromptFieldState;
  status: string;
}

/** The values whose name, other names or codes hold what you typed
 *  after %. What follows a colon is the name a value such as Affect
 *  takes. */
function valueRows(state: PromptState | null, query: string): ValueRow[] {
  if (!state) return [];
  const base = query.split(':')[0];
  return flatRows(pickerGroups(state.catalog, state.packages, base))
    .flatMap((r) => (r.kind === 'field' ? [{ field: r.field, status: rowStatus(r.field) }] : []))
    .slice(0, 8);
}

/** A character typed after % that is part of a value's name. */
const NAME_CHAR = /[\p{L}\p{N}_:.-]/u;

export function PromptChips({
  pieces,
  units,
  sel,
  env,
  state,
  onSelect,
  run,
  onUndo,
}: PromptChipsProps) {
  const fieldRef = useRef<HTMLDivElement>(null);
  const taRef = useRef<HTMLTextAreaElement>(null);
  const queryRef = useRef<HTMLSpanElement>(null);
  const menuRef = useRef<HTMLDivElement>(null);
  const [focused, setFocused] = useState(false);
  const [query, setQueryState] = useState<string | null>(null);
  // What you typed after %, as of the last key, which keys that come
  // before a render read too.
  const queryNow = useRef<string | null>(null);
  const setQuery = (next: string | null) => {
    queryNow.current = next;
    setQueryState(next);
  };
  const [hi, setHi] = useState(0);
  const [menuAt, setMenuAt] = useState<{ left: number; top: number } | null>(null);
  const [lit, setLit] = useState<[number, number] | null>(null);
  const [open, setOpen] = useState<{ kind: 'when' | 'color'; anchor: HTMLElement } | null>(null);
  const drag = useRef<{ anchor: number; chip: boolean } | null>(null);

  const cur = sel ?? caretAt(units.length);
  const [a, b] = rangeOf(cur);
  const some = sel !== null && a < b;
  const rows = useMemo(() => (query === null ? [] : valueRows(state, query)), [state, query]);
  const looks = useMemo(
    () => new Map(pieces.map((p) => [p.piece, wordStyle(p, env)])),
    [pieces, env],
  );

  const focus = () => taRef.current?.focus({ preventScroll: true });

  // ---------------------------------------------------------------
  // Where a point in the field falls
  // ---------------------------------------------------------------

  const rects = () =>
    Array.from(fieldRef.current?.querySelectorAll<HTMLElement>('[data-u]') ?? []).map((el) => ({
      i: Number(el.dataset.u),
      r: el.getBoundingClientRect(),
    }));

  /** The caret place nearest a point: before the unit whose left half
   *  it is on, after the last one of its row past them. */
  const hitAt = (x: number, y: number): number => {
    const all = rects();
    if (all.length === 0) return 0;
    let near = all[0];
    let best = Infinity;
    for (const it of all) {
      const d = y < it.r.top ? it.r.top - y : y > it.r.bottom ? y - it.r.bottom : 0;
      if (d < best) {
        best = d;
        near = it;
      }
    }
    const mid = (near.r.top + near.r.bottom) / 2;
    const row = all
      .filter((it) => it.r.top <= mid && it.r.bottom >= mid)
      .sort((p, q) => p.r.left - q.r.left);
    for (const it of row) if (x < it.r.left + it.r.width / 2) return it.i;
    const last = row[row.length - 1];
    return units[last.i]?.kind === 'nl' ? last.i : last.i + 1;
  };

  /** The caret one row up or down from where it is. */
  const vertical = (dir: -1 | 1): number => {
    const all = rects();
    const here = all.find((it) => it.i === cur.focus) ?? all.find((it) => it.i === cur.focus - 1);
    if (!here) return cur.focus;
    const x = here.i === cur.focus ? here.r.left : here.r.right;
    const y = (here.r.top + here.r.bottom) / 2 + dir * here.r.height;
    const any = all.some((it) => it.r.top <= y && it.r.bottom >= y);
    if (!any) return dir < 0 ? 0 : units.length;
    return hitAt(x, y);
  };

  // ---------------------------------------------------------------
  // Edits
  // ---------------------------------------------------------------

  const type = (text: string) => run((m) => typePlan(m.units, m.pieces, m.sel, text));

  const closeQuery = (keep: string | null) => {
    setQuery(null);
    setMenuAt(null);
    if (keep) type(keep);
  };

  const pick = (row: ValueRow) => {
    const typed = query ?? '';
    const param = typed.includes(':') ? typed.slice(typed.indexOf(':') + 1) : '';
    if (row.field.param && param.trim() === '') {
      // A value such as Affect needs its name, typed after the colon.
      setQuery(`${row.field.name}:`);
      setHi(0);
      return;
    }
    const field = fieldName(row.field, param);
    if (!field) return;
    setQuery(null);
    setMenuAt(null);
    run((m) => valuePlan(m.units, m.pieces, m.sel, field));
  };

  /** What you typed, from the hidden field. */
  const take = (text: string) => {
    if (text === '') return;
    const typing = queryNow.current;
    if (typing !== null) {
      let q = typing;
      for (const ch of Array.from(text)) {
        if (ch === '%' && q === '') {
          closeQuery('%');
          return;
        }
        if (!NAME_CHAR.test(ch)) {
          closeQuery(`%${q}${ch}`);
          return;
        }
        q += ch;
      }
      setQuery(q);
      setHi(0);
      return;
    }
    if (text === '%') {
      setQuery('');
      setHi(0);
      return;
    }
    type(text);
  };

  // ---------------------------------------------------------------
  // Keys
  // ---------------------------------------------------------------

  const onKeyDown = (e: KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.nativeEvent.isComposing) return;
    const mod = e.metaKey || e.ctrlKey;
    if (query !== null) {
      if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
        e.preventDefault();
        const n = Math.max(rows.length, 1);
        setHi((h) => (h + (e.key === 'ArrowDown' ? 1 : n - 1)) % n);
        return;
      }
      if (e.key === 'Enter' || e.key === 'Tab') {
        e.preventDefault();
        const row = rows[hi];
        if (row) pick(row);
        else closeQuery(`%${query}`);
        return;
      }
      if (e.key === 'Backspace') {
        e.preventDefault();
        if (query === '') closeQuery(null);
        else setQuery(query.slice(0, -1));
        return;
      }
      if (e.key.startsWith('Arrow') || e.key === 'Home' || e.key === 'End') {
        closeQuery(`%${query}`);
      }
    }
    const move = (to: number) => {
      e.preventDefault();
      onSelect(e.shiftKey ? { anchor: cur.anchor, focus: to } : caretAt(to));
    };
    const alt = e.altKey;
    const meta = e.metaKey;
    switch (e.key) {
      case 'ArrowLeft':
        if (meta) return move(lineStart(units, cur.focus));
        if (alt) return move(wordStart(units, cur.focus));
        if (!e.shiftKey && a < b) return move(a);
        return move(Math.max(0, cur.focus - 1));
      case 'ArrowRight':
        if (meta) return move(lineEnd(units, cur.focus));
        if (alt) return move(wordEnd(units, cur.focus));
        if (!e.shiftKey && a < b) return move(b);
        return move(Math.min(units.length, cur.focus + 1));
      case 'ArrowUp':
        return move(meta ? 0 : vertical(-1));
      case 'ArrowDown':
        return move(meta ? units.length : vertical(1));
      case 'Home':
        return move(lineStart(units, cur.focus));
      case 'End':
        return move(lineEnd(units, cur.focus));
      case 'Backspace':
        e.preventDefault();
        run((m) => backPlan(m.units, m.pieces, m.sel, alt ? 'word' : meta ? 'line' : 'unit'));
        return;
      case 'Delete':
        e.preventDefault();
        run((m) => forwardPlan(m.units, m.pieces, m.sel, alt ? 'word' : meta ? 'line' : 'unit'));
        return;
      case 'Enter':
        e.preventDefault();
        run((m) => breakPlan(m.units, m.pieces, m.sel, 'nl'));
        return;
    }
    if (mod && !e.shiftKey && e.key.toLowerCase() === 'a') {
      e.preventDefault();
      onSelect({ anchor: 0, focus: units.length });
    } else if (mod && !e.shiftKey && e.key.toLowerCase() === 'z') {
      e.preventDefault();
      onUndo();
    }
  };

  // Esc closes the list of values and keeps what you typed, or takes a
  // selection back to a caret, before it closes the card.
  useEscape(query !== null || some, () => {
    if (query !== null) closeQuery(`%${query}`);
    else onSelect(caretAt(cur.focus));
  });

  // ---------------------------------------------------------------
  // The pointer
  // ---------------------------------------------------------------

  const onMouseDown = (e: ReactMouseEvent<HTMLDivElement>) => {
    if (e.button !== 0) return;
    e.preventDefault();
    focus();
    if (query !== null) closeQuery(`%${query}`);
    const target = (e.target as HTMLElement).closest<HTMLElement>('[data-u]');
    const at = target ? Number(target.dataset.u) : null;
    const u = at === null ? undefined : units[at];
    if (at !== null && u && !e.shiftKey) {
      if (u.kind === 'open' || u.kind === 'end') {
        const group = groupUnits(units, pieces, at);
        if (group) onSelect({ anchor: group[0], focus: group[1] });
        return;
      }
      if (u.kind === 'chip' || u.kind === 'right') {
        onSelect({ anchor: at, focus: at + 1 });
        drag.current = { anchor: at, chip: true };
        follow();
        return;
      }
      if (u.kind === 'char' && e.detail === 2) {
        const [from, to] = wordAt(units, at);
        onSelect({ anchor: from, focus: to });
        return;
      }
      if (e.detail >= 3) {
        onSelect({ anchor: lineStart(units, at), focus: lineEnd(units, at) });
        return;
      }
    }
    const place = hitAt(e.clientX, e.clientY);
    if (e.shiftKey && sel) {
      onSelect({ anchor: sel.anchor, focus: place });
      return;
    }
    onSelect(caretAt(place));
    drag.current = { anchor: place, chip: false };
    follow();
  };

  /** Select as the pointer drags, until the button comes up. The card
   *  stops a mouseup from bubbling past it, so the window listens in
   *  the capture phase. A move with the button up ends the drag too,
   *  for a button let go outside the window. */
  const follow = () => {
    const onMove = (ev: MouseEvent) => {
      const from = drag.current;
      if (!from) return;
      if ((ev.buttons & 1) === 0) {
        onUp();
        return;
      }
      const to = hitAt(ev.clientX, ev.clientY);
      if (from.chip) {
        onSelect(
          to > from.anchor
            ? { anchor: from.anchor, focus: Math.max(to, from.anchor + 1) }
            : { anchor: from.anchor + 1, focus: to },
        );
      } else {
        onSelect({ anchor: from.anchor, focus: to });
      }
    };
    function onUp() {
      drag.current = null;
      window.removeEventListener('mousemove', onMove, true);
      window.removeEventListener('mouseup', onUp, true);
    }
    window.addEventListener('mousemove', onMove, true);
    window.addEventListener('mouseup', onUp, true);
  };

  // ---------------------------------------------------------------
  // The hidden field holds what you select, for a copy
  // ---------------------------------------------------------------

  useEffect(() => {
    const ta = taRef.current;
    if (!ta) return;
    if (some) {
      ta.value = copyText(units, pieces, cur);
      if (document.activeElement === ta) ta.select();
    } else {
      ta.value = '';
    }
    // Only a new selection or design sets it.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sel, units, pieces]);

  // The caret, a selection or the list of values stays in view.
  useLayoutEffect(() => {
    const field = fieldRef.current;
    const at = field?.querySelector('.pc-chips-caret, .pc-chips-query, .is-sel');
    if (at instanceof HTMLElement) scrollWithin(at, { block: 'nearest' });
    const q = queryRef.current;
    const box = field?.parentElement;
    if (q && box) {
      const r = q.getBoundingClientRect();
      const o = box.getBoundingClientRect();
      // Near the right edge the list opens to the left, so the card does
      // not cut it off.
      const wide = menuRef.current?.offsetWidth ?? 0;
      const left = Math.max(0, Math.min(r.left - o.left, o.width - wide));
      setMenuAt({ left, top: r.bottom - o.top + 4 });
    } else {
      setMenuAt(null);
    }
  }, [sel, query, units]);

  // ---------------------------------------------------------------
  // The toolbar
  // ---------------------------------------------------------------

  /** The values the selection holds, for Show only. */
  const values = useMemo(() => {
    const seen = new Map<string, string>();
    for (const u of units.slice(a, b)) {
      const p = pieces[u.piece];
      if (u.kind !== 'chip' || !p?.field || seen.has(p.field)) continue;
      const known = state?.catalog.find((f) => f.name === p.field?.split(':')[0]);
      seen.set(p.field, known?.label ?? p.label);
    }
    return [...seen].map(([field, label]) => ({ field, label }));
  }, [units, pieces, a, b, state]);

  const groupWhen = (when: PromptWhen, field?: string) => {
    setOpen(null);
    focus();
    run((m) => whenPlan(m.units, m.pieces, m.sel, when, field));
  };

  const colorWith = (color: PromptColorChoice) => {
    setOpen(null);
    focus();
    run((m) => colorPlan(m.units, m.pieces, m.sel, color));
  };

  const keep = (e: ReactMouseEvent) => e.preventDefault();

  const tool = (
    label: string,
    face: ReactNode,
    onClick: (el: HTMLButtonElement) => void,
    opts: { disabled?: boolean; pressed?: boolean; wide?: boolean; menu?: boolean } = {},
  ) => (
    <button
      type="button"
      className={cx('pc-tool', opts.wide && 'is-wide')}
      aria-label={opts.wide ? undefined : label}
      title={label}
      aria-pressed={opts.pressed}
      aria-haspopup={opts.menu ? 'menu' : undefined}
      disabled={opts.disabled}
      onMouseDown={keep}
      onClick={(e) => onClick(e.currentTarget)}
    >
      {face}
    </button>
  );

  const startValue = () => {
    focus();
    if (!sel) onSelect(caretAt(units.length));
    setQuery('');
    setHi(0);
  };

  // ---------------------------------------------------------------
  // The field
  // ---------------------------------------------------------------

  const caret = focused && sel && a === b ? a : null;
  const caretNode = (key: string) =>
    query !== null ? (
      <span key={key} ref={queryRef} className="pc-chips-query">
        %{query}
        <span className="pc-chips-caret" />
      </span>
    ) : (
      <span key={key} className="pc-chips-caret" aria-hidden="true" />
    );

  const nodes: ReactNode[] = [];
  units.forEach((u, i) => {
    if (caret === i) nodes.push(caretNode('caret'));
    const p = pieces[u.piece];
    const chosen = sel !== null && i >= a && i < b;
    const shine = lit !== null && i >= lit[0] && i < lit[1];
    const cls = (base: string, more?: string | false) =>
      cx(base, more, chosen && 'is-sel', shine && 'is-lit');
    switch (u.kind) {
      case 'char':
        nodes.push(
          <span
            key={i}
            data-u={i}
            className={cls('pc-ed-ch', /\s/u.test(u.ch) && 'is-space')}
            style={looks.get(u.piece)}
          >
            {u.ch}
          </span>,
        );
        break;
      case 'chip':
        nodes.push(
          <span
            key={i}
            data-u={i}
            className={cls('pc-ed-chip', p?.kind === 'unknown' && 'is-unknown')}
            style={{ color: looks.get(u.piece)?.color }}
            title={p?.drawn ? `${p.label}. It shows ${p.drawn} now.` : p?.label}
          >
            {!p ? '' : p.kind === 'unknown' ? p.text : chipName(p)}
          </span>,
        );
        break;
      case 'right':
        nodes.push(
          <span
            key={i}
            data-u={i}
            className={cls('pc-ed-chip', 'is-mark')}
            title="The rest of this line goes to the right edge."
          >
            ⇥ Right edge
          </span>,
        );
        break;
      case 'open':
      case 'end': {
        const openPiece = u.kind === 'open' ? p : pieces[p?.pair ?? -1];
        const waits = openPiece ? groupWaits(openPiece) : '';
        nodes.push(
          <span
            key={i}
            data-u={i}
            className={cls('pc-ed-tag', u.kind === 'end' && 'is-end')}
            title={u.kind === 'open' ? waits : `The group ends here. ${waits}.`}
            onMouseEnter={() => setLit(groupUnits(units, pieces, i))}
            onMouseLeave={() => setLit(null)}
          >
            {u.kind === 'open' && openPiece ? tagText(openPiece) : 'End'}
          </span>,
        );
        break;
      }
      case 'nl':
        nodes.push(
          <span key={i} data-u={i} className={cls('pc-ed-nl')} title="Line break">
            ↵
          </span>,
          <br key={`br-${i}`} />,
        );
        break;
    }
  });
  if (caret === units.length) nodes.push(caretNode('caret'));

  return (
    <div className="pc-chips">
      <div className="pc-tools" role="toolbar" aria-label="Edit your prompt">
        {tool('Add value', <>{<PlusIcon />} Add value</>, startValue, { wide: true })}
        {tool('Show only…', <>Show only…</>, (el) => setOpen({ kind: 'when', anchor: el }), {
          wide: true,
          disabled: !some,
          menu: true,
        })}
        <span className="pc-tools-gap" />
        {tool(
          'Color',
          <span
            className="pc-tool-swatch"
            style={{
              background: `conic-gradient(${[1, 3, 2, 4, 5, 1].map((i) => env.palette[i]).join(', ')})`,
            }}
          />,
          (el) => setOpen({ kind: 'color', anchor: el }),
          {
            disabled: !some,
            menu: true,
          },
        )}
        {tool('Bold', <b>B</b>, () => run((m) => stylePlan(m.units, m.pieces, m.sel, 'bold')), {
          disabled: !some,
          pressed: some && allHave(units, pieces, cur, 'bold'),
        })}
        {tool('Italic', <i>I</i>, () => run((m) => stylePlan(m.units, m.pieces, m.sel, 'italic')), {
          disabled: !some,
          pressed: some && allHave(units, pieces, cur, 'italic'),
        })}
        {tool(
          'Underline',
          <u>U</u>,
          () => run((m) => stylePlan(m.units, m.pieces, m.sel, 'underline')),
          { disabled: !some, pressed: some && allHave(units, pieces, cur, 'underline') },
        )}
        <span className="pc-tools-gap" />
        {tool(
          'New line',
          <>↵ New line</>,
          () => {
            focus();
            run((m) => breakPlan(m.units, m.pieces, m.sel, 'nl'));
          },
          { wide: true },
        )}
        {tool(
          'Right edge',
          <>⇥ Right edge</>,
          () => {
            focus();
            run((m) => breakPlan(m.units, m.pieces, m.sel, 'right'));
          },
          { wide: true },
        )}
        <span className="pc-tools-hint">
          Type <kbd>%</kbd> to add a value
        </span>
      </div>
      <div className={cx('pc-chips-box', focused && 'is-focused')}>
        <div
          ref={fieldRef}
          className="pc-chips-field"
          role="textbox"
          aria-multiline="true"
          aria-label="Your prompt"
          style={{ background: env.bg, color: env.fg }}
          onMouseDown={onMouseDown}
        >
          {nodes}
          {units.length === 0 && caret === null && (
            <span className="pc-chips-empty">Type here. Type % to add a value.</span>
          )}
        </div>
        <textarea
          ref={taRef}
          className="pc-chips-keys"
          aria-label="Type into your prompt"
          autoComplete="off"
          autoCorrect="off"
          autoCapitalize="off"
          spellCheck={false}
          onFocus={() => {
            setFocused(true);
            if (!sel) onSelect(caretAt(units.length));
          }}
          onBlur={() => {
            setFocused(false);
            if (query !== null) closeQuery(`%${query}`);
          }}
          onKeyDown={onKeyDown}
          onInput={(e) => {
            const ta = e.currentTarget;
            if ((e.nativeEvent as InputEvent).isComposing) return;
            const text = ta.value;
            ta.value = '';
            take(text);
          }}
          onCompositionEnd={(e) => {
            e.currentTarget.value = '';
            take(e.data);
          }}
          onCopy={(e) => {
            if (!some) return;
            e.preventDefault();
            e.clipboardData.setData('text/plain', copyText(units, pieces, cur));
          }}
          onCut={(e) => {
            if (!some) return;
            e.preventDefault();
            e.clipboardData.setData('text/plain', copyText(units, pieces, cur));
            run((m) => cutPlan(m.units, m.pieces, ...rangeOf(m.sel)));
          }}
          onPaste={(e) => {
            e.preventDefault();
            const text = e.clipboardData.getData('text/plain');
            run((m) => pastePlan(m.units, m.pieces, m.sel, text));
          }}
        />
        {query !== null && (
          <div
            ref={menuRef}
            className="pc-chips-menu"
            role="listbox"
            aria-label="Values"
            style={menuAt ?? undefined}
          >
            <div className="pc-chips-menu-head">
              {query === '' ? 'Values' : `Values for “${query}”`}
            </div>
            {rows.map((row, i) => (
              <div
                key={row.field.name}
                role="option"
                aria-selected={i === hi}
                className={cx('pc-chips-menu-row', i === hi && 'is-hi')}
                onMouseDown={(e) => {
                  e.preventDefault();
                  pick(row);
                }}
                onMouseEnter={() => setHi(i)}
              >
                <span>{row.field.param ? `${row.field.label}…` : row.field.label}</span>
                <span className="pc-chips-menu-now">{row.status}</span>
              </div>
            ))}
            {rows.length === 0 && (
              <div className="pc-chips-menu-none">
                No value has that name. Press Esc to keep it as text.
              </div>
            )}
            {query.includes(':') && (
              <div className="pc-chips-menu-none">
                Type the name after the colon, then press Return.
              </div>
            )}
          </div>
        )}
      </div>
      {open?.kind === 'when' && (
        <CardMenu
          anchor={open.anchor}
          place="below-start"
          label="Show only"
          onClose={() => setOpen(null)}
        >
          {values.map((v) => (
            <MenuItem key={v.field} onSelect={() => groupWhen('has', v.field)}>
              {`While ${v.label} has a value`}
            </MenuItem>
          ))}
          {values.length > 0 && <MenuSeparator />}
          <MenuItem onSelect={() => groupWhen('fight')}>In a fight</MenuItem>
          <MenuItem onSelect={() => groupWhen('not_fight')}>Out of a fight</MenuItem>
        </CardMenu>
      )}
      {open?.kind === 'color' && (
        <CardMenu
          anchor={open.anchor}
          place="below-start"
          label="Color"
          onClose={() => setOpen(null)}
        >
          <MenuItem onSelect={() => colorWith({ kind: 'default' })}>
            <span className="pc-tool-dot" style={{ background: env.fg }} />
            Normal color
          </MenuItem>
          {THEME_SWATCHES.map((s) => (
            <MenuItem key={s.index} onSelect={() => colorWith({ kind: 'named', index: s.index })}>
              <span className="pc-tool-dot" style={{ background: env.palette[s.index] }} />
              {s.label.replace(/^Theme /, '').replace(/^\w/, (c) => c.toUpperCase())}
            </MenuItem>
          ))}
        </CardMenu>
      )}
    </div>
  );
}
