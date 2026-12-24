import type { ScriptCompare, ScriptExpr, ScriptTest } from '../../ipc/promptScript';

// A test on one value, and how the fields change it.

export type TestOp = 'has' | 'empty' | Exclude<ScriptCompare, 'has'> | 'contains';

const ORDERED: readonly TestOp[] = ['<', '>', '<=', '>='];

export type NameExpr = Extract<ScriptExpr, { k: 'name' }>;

/** A test the fields can show: one value, and a number or words. */
interface Simple {
  op: TestOp;
  e: NameExpr;
  b?: Extract<ScriptExpr, { k: 'num' | 'str' }>;
}

export function simpleTest(c: ScriptTest): Simple | null {
  if (c.k === 'has' && c.e.k === 'name') return { op: 'has', e: c.e };
  if (c.k === 'not' && c.c.k === 'has' && c.c.e.k === 'name') return { op: 'empty', e: c.c.e };
  if (c.k !== 'cmp' || c.a.k !== 'name' || (c.b.k !== 'num' && c.b.k !== 'str')) return null;
  return { op: c.o === 'has' ? 'contains' : c.o, e: c.a, b: c.b };
}

/** The test with its value changed. A test that is on or off has nothing
 *  to compare with. */
export function withValue(c: ScriptTest, e: NameExpr, onOff: boolean): ScriptTest {
  if (c.k === 'cmp' && !onOff) return { ...c, a: e };
  const plain: ScriptTest = { k: 'has', e };
  return c.k === 'not' ? { k: 'not', c: plain } : plain;
}

/** The test done another way. `reads` is what the value says now, which
 *  a test on words starts with. */
export function withOp(now: Simple, op: TestOp, reads: string): ScriptTest {
  const { e, b } = now;
  if (op === 'has') return { k: 'has', e };
  if (op === 'empty') return { k: 'not', c: { k: 'has', e } };
  const number = ORDERED.includes(op);
  const other: ScriptExpr =
    b && (!number || b.k === 'num') ? b : number ? { k: 'num', v: 30 } : { k: 'str', s: reads };
  return { k: 'cmp', o: op === 'contains' ? 'has' : op, a: e, b: other };
}
