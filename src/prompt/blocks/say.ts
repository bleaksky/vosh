// A test and a value in plain words, for a block's label and the heads of
// the groups, and as the script writes them.

import type {
  ScriptCompare,
  ScriptExpr,
  ScriptTest,
  ScriptUnit,
  ScriptValue,
} from '../../ipc/promptScript';
import { askedName, valueInfo } from './values';

const label = (name: string) => valueInfo(name)?.label ?? name;

const COMPARE: Record<ScriptCompare, string> = {
  '<': 'is under',
  '>': 'is over',
  '<=': 'is at most',
  '>=': 'is at least',
  is: 'is',
  'is not': 'is not',
  has: 'contains',
};

export function sayExpr(e: ScriptExpr): string {
  switch (e.k) {
    case 'str':
      return e.s;
    case 'num':
      return String(e.v);
    case 'name':
      return label(e.n) + (e.pct ? ' %' : '');
    case 'math':
      return `${sayExpr(e.a)} ${e.o} ${sayExpr(e.b)}`;
  }
}

/** A test in words, "Health % is under 30". `inner` puts a joined test in
 *  brackets. */
export function sayTest(c: ScriptTest, inner = false): string {
  switch (c.k) {
    case 'has':
      if (c.e.k === 'name' && c.e.n === 'fight') return 'in a fight';
      // A rule of yours says itself.
      if (c.e.k === 'name' && !valueInfo(c.e.n)) return c.e.n;
      return `${sayExpr(c.e)} has a value`;
    case 'not':
      if (c.c.k !== 'has') return `not (${sayTest(c.c)})`;
      return c.c.e.k === 'name' && c.c.e.n === 'fight'
        ? 'out of a fight'
        : `${sayExpr(c.c.e)} is empty`;
    case 'cmp':
      return `${sayExpr(c.a)} ${COMPARE[c.o]} ${sayExpr(c.b)}`;
    default: {
      const said = c.l.map((x) => sayTest(x, true));
      const all = c.k === 'xor' ? `just one of ${said.join(', ')}` : said.join(` ${c.k} `);
      return inner ? `(${all})` : all;
    }
  }
}

/** "in a fight", "when Tank has a value". */
export function sayWhen(c: ScriptTest): string {
  const said = sayTest(c);
  return /^(in|out of) a fight/.test(said) ? said : `when ${said}`;
}

/** The label of a value's block: your part, the value, or the sum. */
export function nameOf(val: ScriptValue): string {
  const part = val.fns.find((f) => f.n === 'part');
  if (part) return part.name;
  if (val.e.k !== 'name') return sayExpr(val.e);
  const info = valueInfo(val.e.n);
  return info?.ask ? `${info.label} ${askedName(val.e.n)}` : label(val.e.n);
}

const quoted = (s: string) => `"${s.replace(/(["\\])/g, '\\$1')}"`;

export function codeExpr(e: ScriptExpr): string {
  switch (e.k) {
    case 'str':
      return quoted(e.s);
    case 'num':
      return String(e.v);
    case 'name':
      return e.n + (e.pct ? '%' : '');
    case 'math':
      return `(${codeExpr(e.a)} ${e.o} ${codeExpr(e.b)})`;
  }
}

/** A test as the script writes it, for a test too long for the fields. */
export function codeTest(c: ScriptTest, inner = false): string {
  switch (c.k) {
    case 'has':
      return codeExpr(c.e);
    case 'not':
      return c.c.k === 'has' || c.c.k === 'not' ? `not ${codeTest(c.c)}` : `not (${codeTest(c.c)})`;
    case 'cmp':
      return `${codeExpr(c.a)} ${c.o} ${codeExpr(c.b)}`;
    default: {
      const all = c.l.map((x) => codeTest(x, true)).join(` ${c.k} `);
      return inner ? `(${all})` : all;
    }
  }
}

/** What a dragged unit reads as beside the pointer, or null for one that
 *  draws. */
export function sayUnit(unit: ScriptUnit): string | null {
  switch (unit.t) {
    case 'text':
      return unit.s;
    case 'if':
      return `if ${sayTest(unit.arms[0].c)}`;
    case 'val':
      return null;
    default:
      return '↵';
  }
}
