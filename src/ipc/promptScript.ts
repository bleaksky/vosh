// The prompt script as the page holds it: the tree of
// `crates/prompt/src/script.rs`, with the two calls the Blocks editor
// makes. Rust alone reads, writes and draws a script.

import { invoke } from '@tauri-apps/api/core';
import type { PromptPreviewName, PromptRendered } from './promptDesign';

export type ScriptOp = '+' | '-' | '*' | '/';

/** What a value is worked out from. `pct` is the percent of a name. */
export type ScriptExpr =
  | { k: 'str'; s: string }
  | { k: 'num'; v: number }
  | { k: 'name'; n: string; pct?: boolean }
  | { k: 'math'; o: ScriptOp; a: ScriptExpr; b: ScriptExpr };

/** The comparisons of a test. `has` looks for words inside a value. */
export type ScriptCompare = '<' | '>' | '<=' | '>=' | 'is' | 'is not' | 'has';

export type ScriptJoin = 'and' | 'or' | 'xor';

export type ScriptTest =
  | { k: 'has'; e: ScriptExpr }
  | { k: 'not'; c: ScriptTest }
  | { k: ScriptJoin; l: ScriptTest[] }
  | { k: 'cmp'; o: ScriptCompare; a: ScriptExpr; b: ScriptExpr };

export type ScriptUnderline = 'single' | 'double' | 'curly' | 'dotted' | 'dashed';

/** The look of a unit. An ink is a color word, `#d75f5f`, or a color by
 *  how full a value is, `by-fullness` or `by-tenths hp`. */
export interface ScriptPaint {
  fg?: string;
  /** The color a gradient of the text runs to. */
  fg_to?: string;
  bg?: string;
  bg_to?: string;
  bold?: boolean;
  italic?: boolean;
  underline?: { kind?: Exclude<ScriptUnderline, 'single'>; ink?: string };
  strike?: boolean;
  blink?: boolean;
  dim?: boolean;
  reverse?: boolean;
  tint?: boolean;
  pill?: boolean;
  glow?: 'soft' | 'strong';
  flash?: boolean;
}

/** A word after a value that changes how it draws. */
export type ScriptFun =
  | { n: 'bar'; width?: number; look?: string }
  | { n: 'spark' | 'inset' | 'classic'; width?: number }
  | { n: 'numbers'; ink: string }
  | { n: 'trunc' | 'pad'; v: number }
  | { n: 'or'; s: string }
  | { n: 'block'; name: string; args: ScriptExpr[] }
  | {
      n:
        | 'flip'
        | 'of-max'
        | 'max'
        | 'short'
        | 'thousands'
        | 'grouped'
        | 'rounded'
        | 'no-sign'
        | 'upper'
        | 'cap'
        | 'names'
        | 'seconds'
        | 'full'
        | 'unit'
        | 'since'
        | 'word'
        | 'ampm'
        | 'name'
        | 'icon'
        | 'game'
        | 'game-color'
        | 'label'
        | 'off'
        | 'zero'
        | 'plus-minus';
    };

export interface ScriptText {
  t: 'text';
  s: string;
  st: ScriptPaint;
}

export interface ScriptValue {
  t: 'val';
  e: ScriptExpr;
  fns: ScriptFun[];
  st: ScriptPaint;
}

export interface ScriptArm {
  c: ScriptTest;
  l: ScriptUnit[];
}

export interface ScriptIf {
  t: 'if';
  arms: ScriptArm[];
  other?: ScriptUnit[];
}

/** One thing on a line of the prompt. */
export type ScriptUnit =
  | ScriptText
  | ScriptValue
  | ScriptIf
  | { t: 'nl' }
  | { t: 'right'; st: ScriptPaint }
  | { t: 'note'; s: string; own?: boolean };

/** A name above the prompt: a block of your own, a rule, or a note. */
export type ScriptDef =
  | { d: 'block'; name: string; inputs: string[]; l: ScriptUnit[] }
  | { d: 'rule'; name: string; c: ScriptTest }
  | { d: 'note'; s: string };

export interface Script {
  defs?: ScriptDef[];
  l: ScriptUnit[];
}

/** Why a script does not read, and where, in UTF-16 units. */
export interface ScriptProblem {
  msg: string;
  at: number;
  len: number;
}

export type ScriptRead = { script: Script; text: string } | { problem: ScriptProblem };

/** Read a design as a tree: a script, or with `codes` a design in the old
 *  codes. With `strict` a name nothing supplies is a problem. */
export async function promptScriptRead(
  source: string,
  options: { codes?: boolean; strict?: boolean; session?: number | undefined } = {},
): Promise<ScriptRead> {
  const { codes = false, strict = false, session } = options;
  return invoke('prompt_script_read', { source, codes, strict, session });
}

/** Text that can hold the old codes, which each start with a percent sign. */
export const mayHoldCodes = (text: string) => /%[a-z{]/i.test(text);

/** The text you paste as a script, where it is a design in the old codes.
 *  Null for a script and for plain words, which paste as they are. */
export async function promptScriptPasted(
  source: string,
): Promise<{ script: Script; text: string } | null> {
  if (!mayHoldCodes(source)) return null;
  return invoke('prompt_script_pasted', { source });
}

/** The moments the editor draws. */
export type PromptMoment = PromptPreviewName | 'building' | 'after_login';

/** One unit drawn on its own. */
export interface PromptBlock {
  ansi: string;
  /** Nothing to show at this moment, so `ansi` is how it draws at another
   *  one, or empty. */
  off: boolean;
  /** The arm of an `if` that shows, with `else` after the last. */
  arm?: number;
  /** The value or the test as the script writes it. */
  code?: string;
}

export interface PromptBlocksRequest {
  script: Script;
  preview: PromptMoment;
  /** More units to draw, such as the forms a value takes. */
  draw?: ScriptUnit[];
  /** The columns `{right}` pushes against. With none it draws as one
   *  space. */
  cols?: number;
  /** The script is your vitals text, which a panel wraps. */
  vitals?: boolean;
}

/** Your vitals text with each vital at its max, which the panel wraps it
 *  from. Mirrors VitalsRoom in crates/prompt/src/card/blocks.rs. */
export interface VitalsRoom {
  /** At the moment the editor shows. */
  full: PromptRendered;
  /** At every moment the editor offers. */
  moments: PromptRendered[];
}

export interface PromptBlocks {
  /** The script as text, which the profile saves. */
  text: string;
  prompt: PromptRendered;
  /** The most rows the prompt takes at any moment. */
  most_rows: number;
  /** The columns of the game window. */
  game_cols: number;
  /** Every unit, each before the units inside it. */
  blocks: PromptBlock[];
  /** What `draw` asked for, in its order. */
  drawn: PromptBlock[];
  /** For your vitals text. */
  vitals?: VitalsRoom | undefined;
}

/** Draw the script the editor holds. */
export async function promptBlocks(
  request: PromptBlocksRequest,
  session?: number,
): Promise<PromptBlocks> {
  return invoke('prompt_blocks', { request, session });
}
