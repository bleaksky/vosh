// Drawing a prompt design and editing it piece by piece.

import { invoke } from '@tauri-apps/api/core';

/** A color in a span. Palette indexes resolve through the active theme. */
export type PromptSpanColor =
  | { kind: 'default' }
  | { kind: 'index'; index: number }
  | { kind: 'rgb'; r: number; g: number; b: number };

/** Where a piece of a design landed: `row` is the line from `%nl`, `col`
 *  the cell in it before any wrap, and `width` the cells it takes, a wide
 *  character two and a combining mark none (`cellWidth` in sgrCells.ts).
 *  The look is the one at the piece's first cell. */
export interface PromptSpan {
  piece: number;
  row: number;
  col: number;
  width: number;
  fg: PromptSpanColor;
  bg: PromptSpanColor;
  bold: boolean;
  italic: boolean;
  underline: boolean;
  /** The spaces a `%{right}` put in, so the pinned band knows which gap
   *  to close first when the row is too wide for it. Left out on every
   *  other span. */
  push?: boolean;
}

/** A drawn design. */
export interface PromptRendered {
  ansi: string;
  plain: string;
  rows: number;
  spans: PromptSpan[];
}

/** Values a preview draws in place of the live ones, by field in the
 *  form the samples take. `"?"` draws a value hidden and `null` absent.
 *  `lament` hides every value the song hides. */
export interface PromptOverrides {
  values?: Record<string, string | number | boolean | null>;
  lament?: boolean;
}

/** The previews the card's footer offers. */
export type PromptPreviewName = 'now' | 'low_health' | 'fight' | 'lament';

/** One design to draw, with live or sample values. `preview` draws one
 *  of the card's previews, and `overrides` go on top of it. */
export interface PromptRenderRequest {
  template: string;
  /** The design as a script, which draws in place of `template`. Only
   *  promptRenderMany sends it. */
  script?: string | null;
  values?: 'live' | 'sample';
  preview?: PromptPreviewName | null;
  overrides?: PromptOverrides | null;
  /** Draw each value with nothing to show as its label, as the open
   *  card does. */
  placeholders?: boolean;
  /** The cells `%{right}` pushes the rest of its row against, such as a
   *  vitals footer's width. Left out, it pushes by one space. Only
   *  promptRenderMany sends it. */
  cols?: number;
}

/** Draw a design, with the values of a session, the selected one when
 *  it names none. */
export async function promptRender(
  request: PromptRenderRequest,
  session?: number,
): Promise<PromptRendered> {
  return invoke('prompt_render', {
    template: request.template,
    values: request.values ?? 'live',
    preview: request.preview ?? null,
    overrides: request.overrides ?? null,
    placeholders: request.placeholders ?? false,
    session,
  });
}

/** Draw several designs at once, such as the start list. */
export async function promptRenderMany(
  requests: PromptRenderRequest[],
  session?: number,
): Promise<PromptRendered[]> {
  return invoke('prompt_render_many', { requests, session });
}

/** What the open card shows on your prompt in place of the live render:
 *  one of its previews with values on top, the labels of values with
 *  nothing to show (`placeholders`), or the line the game sent while it
 *  reads your codes (`raw`). */
export interface PromptPreview {
  preview?: PromptPreviewName | null;
  overrides?: PromptOverrides | null;
  placeholders?: boolean;
  raw?: boolean;
}

/** Show a preview on your prompt in a session, or the live render again
 *  with null. The open row carries the live render as its restore, so
 *  only live renders reach history. Nothing saves or goes to the game. */
export async function promptPreviewSet(
  preview: PromptPreview | null,
  session?: number,
): Promise<void> {
  await invoke('prompt_preview_set', { preview, session });
}

/** One piece of a design in the older codes: the value it reads, a max as
 *  its gauge's field, and whether it takes cells. */
export interface PromptPiece {
  piece: number;
  field: string | null;
  shows: boolean;
}

/** One token of a design: the piece it belongs to, and whether Vosh knows
 *  the name it reads. */
export interface PromptToken {
  piece: number;
  known: boolean;
}

/** Which value each piece of a design reads, and which names in it Vosh
 *  does not know. */
export async function promptDescribe(
  template: string,
  session?: number,
): Promise<{ pieces: PromptPiece[]; tokens: PromptToken[] }> {
  return invoke('prompt_describe', { template, session });
}
