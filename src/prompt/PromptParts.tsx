import {
  useEffect,
  useRef,
  useState,
  type PointerEvent as ReactPointerEvent,
  type ReactNode,
} from 'react';
import type { BandEnv } from '../terminal/bandCells';
import { indexedRgb, toHex } from '../theme/color';
import type { PromptEditOp, PromptPiece, PromptSpanColor } from '../ipc/promptDesign';
import { cx } from '../ui';
import { MenuItem } from '../ui/MenuSurface';
import { CardMenu } from './CardMenu';
import { groupCaption, groupWaits } from './promptGroups';
import {
  dropOp,
  isGroup,
  pickedSeveral,
  pickedSpan,
  UNDERLINE_KINDS,
  wholeGroups,
  type Pointing,
} from './promptPieces';

// The Parts row of the prompt card. Every part of your design shows in
// order, in the colors it draws in, those a condition hides now too. A
// space shows as a dot, a line break as ↵ and a push to the right edge
// as ⇥. A group shows boxed, with what it waits on above it, and a part
// alone in a condition shows boxed the same way.
//
// Click a part to pick it, or a group's box to pick the group. Shift
// click picks every part from the one you picked to the one you click,
// with whole groups. Drag a part, a group or what you picked to move it.
// Between parts a + adds a value, text, a line break or a push to the
// right edge there, and the caret shows where typing adds text.

/** A part, or a group with what it holds. */
type Node =
  | { kind: 'part'; piece: PromptPiece }
  | { kind: 'group'; open: PromptPiece; close: number; children: Node[] };

/** The parts of `pieces[from..to)` as a tree of groups. Codes alone take
 *  no cells, so they do not show. */
function tree(pieces: readonly PromptPiece[], from: number, to: number): Node[] {
  const out: Node[] = [];
  let i = from;
  while (i < to) {
    const piece = pieces[i];
    if ((piece.kind === 'if' || piece.kind === 'if_not') && piece.pair !== null) {
      const close = Math.min(piece.pair, pieces.length);
      out.push({ kind: 'group', open: piece, close, children: tree(pieces, i + 1, close) });
      i = close + 1;
      continue;
    }
    if (piece.kind !== 'codes' && piece.kind !== 'end') out.push({ kind: 'part', piece });
    i += 1;
  }
  return out;
}

/** The last piece a node takes. */
function lastOf(node: Node): number {
  return node.kind === 'part' ? node.piece.piece : node.close;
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

/** What a part's chip reads: its text with each space of a blank one as
 *  a dot, ↵ for a line break, ⇥ for a push, or its name when it draws
 *  nothing. */
function chipText(piece: PromptPiece): { text: string; blank: boolean; name: boolean } {
  if (piece.kind === 'nl') return { text: '↵', blank: false, name: true };
  if (piece.kind === 'right') return { text: '⇥', blank: false, name: true };
  if (piece.drawn === '') return { text: piece.label, blank: false, name: true };
  if (piece.drawn.trim() === '')
    return { text: piece.drawn.replace(/ /g, '·'), blank: true, name: false };
  return { text: piece.drawn, blank: false, name: false };
}

/** What can be added between parts. */
export type AddKind = 'value' | 'text' | 'nl' | 'right';

const ADD_ITEMS: readonly { kind: AddKind; label: string }[] = [
  { kind: 'value', label: 'A value…' },
  { kind: 'text', label: 'Text' },
  { kind: 'nl', label: 'A line break' },
  { kind: 'right', label: 'Push to the right edge' },
];

interface PromptPartsProps {
  pieces: readonly PromptPiece[];
  pointing: Pointing;
  env: BandEnv;
  onPoint: (next: Pointing) => void;
  onEdit: (op: PromptEditOp) => void;
  /** Add `kind` at place `at`. */
  onAdd: (kind: AddKind, at: number) => void;
}

/** A drag under way: what moves, and the place it would land. */
interface Drag {
  span: [number, number];
  x: number;
  y: number;
  started: boolean;
  dest: number | null;
}

export function PromptParts({ pieces, pointing, env, onPoint, onEdit, onAdd }: PromptPartsProps) {
  const strip = useRef<HTMLDivElement | null>(null);
  const [drag, setDrag] = useState<Drag | null>(null);
  const dragRef = useRef<Drag | null>(null);
  const [adding, setAdding] = useState<{ at: number; anchor: HTMLElement } | null>(null);
  const span = pickedSpan(pointing);
  const several = pickedSeveral(pointing);
  const nodes = tree(pieces, 0, pieces.length);

  const inSpan = (index: number) => span !== null && index >= span[0] && index <= span[1];

  /** A click picks what it hit, and Shift click everything from what you
   *  picked to it, with whole groups. */
  const pick = (from: number, to: number, shift: boolean) => {
    if (shift && span !== null) {
      const [a, b] = wholeGroups(pieces, Math.min(span[0], from), Math.max(span[1], to));
      onPoint(a === b ? { picked: a, caret: null } : { picked: a, caret: null, last: b });
      return;
    }
    onPoint(from === to ? { picked: from, caret: null } : { picked: from, caret: null, last: to });
  };

  // What you picked, here or on your prompt, scrolls into the row's view.
  const first = span?.[0] ?? null;
  useEffect(() => {
    const host = strip.current;
    if (!host || first === null) return;
    const el = host.querySelector<HTMLElement>(`[data-piece="${first}"], [data-group="${first}"]`);
    if (!el) return;
    const box = el.getBoundingClientRect();
    const view = host.getBoundingClientRect();
    // The caption of a group sits 15 above its box.
    const top = box.top - view.top - 18;
    const bottom = box.bottom - view.bottom + 4;
    if (top < 0) host.scrollTop += top;
    else if (bottom > 0) host.scrollTop += Math.min(bottom, top);
  }, [first]);

  /** The place nearest the pointer, from the places between parts. */
  const placeAt = (x: number, y: number): number | null => {
    const host = strip.current;
    if (!host) return null;
    let best: { at: number; d: number } | null = null;
    for (const el of host.querySelectorAll<HTMLElement>('[data-place]')) {
      const r = el.getBoundingClientRect();
      const dx = Math.abs(x - (r.left + r.width / 2));
      const dy = y < r.top ? r.top - y : y > r.bottom ? y - r.bottom : 0;
      const d = dx + dy * 4;
      if (!best || d < best.d) best = { at: Number(el.dataset.place), d };
    }
    return best?.at ?? null;
  };

  const startDrag = (e: ReactPointerEvent, from: number, to: number) => {
    if (e.button !== 0 || e.shiftKey) return;
    // Dragging what you picked moves all of it.
    const moving: [number, number] =
      span !== null && from >= span[0] && to <= span[1] ? span : [from, to];
    const next = { span: moving, x: e.clientX, y: e.clientY, started: false, dest: null };
    dragRef.current = next;
    setDrag(next);
  };

  const onPointerMove = (e: ReactPointerEvent) => {
    const now = dragRef.current;
    if (!now) return;
    const started = now.started || Math.hypot(e.clientX - now.x, e.clientY - now.y) > 4;
    if (!started) return;
    if (!now.started) strip.current?.setPointerCapture(e.pointerId);
    const next = { ...now, started, dest: placeAt(e.clientX, e.clientY) };
    dragRef.current = next;
    setDrag(next);
  };

  const endDrag = () => {
    const now = dragRef.current;
    dragRef.current = null;
    setDrag(null);
    if (!now?.started || now.dest === null) return false;
    const op = dropOp(pieces, now.span, now.dest);
    if (op) onEdit(op);
    return true;
  };

  const dropAt = drag?.started ? drag.dest : null;

  /** A place between parts: a + to add there, the caret, or where a drag
   *  would land. */
  const place = (at: number, key: string): ReactNode => (
    <button
      key={key}
      type="button"
      className={cx(
        'pc-parts-place',
        pointing.caret === at && 'is-caret',
        dropAt === at && 'is-drop',
        adding?.at === at && 'is-open',
      )}
      data-place={at}
      aria-label="Add here"
      title="Add here"
      tabIndex={-1}
      onClick={(e) => setAdding({ at, anchor: e.currentTarget })}
    >
      <span aria-hidden="true">+</span>
    </button>
  );

  const chip = (piece: PromptPiece): ReactNode => {
    const { text, blank, name } = chipText(piece);
    const underline = piece.underline_style
      ? UNDERLINE_KINDS.find((k) => k.style === piece.underline_style)?.line
      : undefined;
    // Each part on the terminal's own ground, so its colors read as they
    // do in your prompt.
    const ground = spanCss(piece.ground, env.palette, env.bg);
    const moving = drag?.started && piece.piece >= drag.span[0] && piece.piece <= drag.span[1];
    return (
      <span
        key={`p${piece.piece}`}
        data-piece={piece.piece}
        role="button"
        tabIndex={-1}
        className={cx(
          'pc-parts-chip',
          blank && 'is-blank',
          name && 'is-name',
          inSpan(piece.piece) && !isGroup(pieces, span?.[0] ?? -1, span?.[1] ?? -1) && 'is-picked',
          moving && 'is-moving',
        )}
        aria-label={piece.label === 'Text' ? (piece.literal ?? text) : piece.label}
        aria-pressed={inSpan(piece.piece)}
        style={{
          color: name ? undefined : spanCss(piece.ink, env.palette, env.fg),
          background: ground,
          fontWeight: piece.bold ? 700 : undefined,
          fontStyle: piece.italic ? 'italic' : undefined,
          textDecorationLine: underline ? 'underline' : undefined,
          textDecorationStyle: underline,
        }}
        onPointerDown={(e) => startDrag(e, piece.piece, piece.piece)}
        onClick={(e) => {
          e.stopPropagation();
          pick(piece.piece, piece.piece, e.shiftKey);
        }}
      >
        {text}
      </span>
    );
  };

  /** The nodes of one level, a place before each and after the last. */
  const level = (list: Node[], start: number, key: string): ReactNode[] => {
    const out: ReactNode[] = [place(start, `${key}-s`)];
    for (const node of list) {
      if (node.kind === 'part') {
        out.push(chip(node.piece));
      } else {
        const open = node.open.piece;
        // A part alone in its condition: its box picks the part.
        const alone =
          node.children.length === 1 &&
          node.children[0].kind === 'part' &&
          node.children[0].piece.own === open;
        const target: [number, number] = alone ? [open + 1, open + 1] : [open, node.close];
        const lone =
          alone && node.children[0].kind === 'part' ? node.children[0].piece.piece : null;
        const picked = span !== null && span[0] === open && span[1] === node.close;
        const moving = drag?.started && open >= drag.span[0] && node.close <= drag.span[1];
        out.push(
          <span
            key={`g${open}`}
            data-group={open}
            className={cx('pc-parts-group', picked && 'is-picked', moving && 'is-moving')}
            role="group"
            aria-label={`Group. ${groupWaits(node.open)}`}
            title={groupWaits(node.open)}
            onPointerDown={(e) => {
              if ((e.target as HTMLElement).closest('.pc-parts-chip, .pc-parts-place')) return;
              startDrag(e, lone ?? open, lone ?? node.close);
            }}
            onClick={(e) => {
              if ((e.target as HTMLElement).closest('.pc-parts-chip, .pc-parts-place')) return;
              pick(lone ?? target[0], lone ?? target[1], e.shiftKey);
            }}
          >
            <span className="pc-parts-caption">{groupCaption(node.open)}</span>
            <span className="pc-parts-box">{level(node.children, open + 1, `g${open}`)}</span>
          </span>,
        );
      }
      out.push(place(lastOf(node) + 1, `${key}-${lastOf(node)}`));
    }
    return out;
  };

  return (
    <div className="pc-parts">
      <div className="pc-parts-head">
        <span className="pc-parts-title">Parts</span>
        <span className="pc-spacer" />
        <span className="pc-parts-tip">
          {several ? 'Shift click to pick more' : 'Shift click to pick several, drag to move'}
        </span>
      </div>
      <div
        ref={strip}
        className={cx('pc-parts-strip', drag?.started && 'is-dragging')}
        onPointerMove={onPointerMove}
        onPointerUp={(e) => {
          if (endDrag()) e.preventDefault();
        }}
        onPointerCancel={() => {
          dragRef.current = null;
          setDrag(null);
        }}
        onClickCapture={(e) => {
          // The click that ends a drag picks nothing.
          if (drag?.started) e.stopPropagation();
        }}
      >
        {level(nodes, 0, 'top')}
      </div>
      {adding && (
        <CardMenu
          anchor={adding.anchor}
          place="below-start"
          label="Add here"
          onClose={() => setAdding(null)}
        >
          {ADD_ITEMS.map((item) => (
            <MenuItem
              key={item.kind}
              onSelect={() => {
                const at = adding.at;
                setAdding(null);
                onAdd(item.kind, at);
              }}
            >
              {item.label}
            </MenuItem>
          ))}
        </CardMenu>
      )}
    </div>
  );
}
