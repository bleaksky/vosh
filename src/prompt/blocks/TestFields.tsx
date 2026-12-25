import type { PromptState } from '../../ipc/prompt';
import type { Script, ScriptExpr, ScriptJoin, ScriptTest } from '../../ipc/promptScript';
import { cx } from '../../ui';
import { Draft } from './Draft';
import { newGroup, newTest, rulesOf, type RuleDef, type TestPath } from './edits';
import { codeTest } from './say';
import { simpleTest, withOp, withValue, type TestOp } from './simpleTest';
import {
  answerReads,
  askedName,
  firstName,
  grouped,
  valueInfo,
  valueList,
  withAsked,
} from './values';

// The test a block shows under, as fields: a value, how to test it, and
// what to test it with. Several tests join with and, or and xor.

const OPS: readonly (readonly [TestOp, string])[] = [
  ['has', 'has a value'],
  ['empty', 'is empty'],
  ['<', 'is under'],
  ['>', 'is over'],
  ['<=', 'is at most'],
  ['>=', 'is at least'],
  ['is', 'is'],
  ['is not', 'is not'],
  ['contains', 'contains'],
];

const JOINS: readonly (readonly [ScriptJoin, string])[] = [
  ['and', 'all of these (and)'],
  ['or', 'any of these (or)'],
  ['xor', 'only one of these (xor)'],
];

interface TestFieldsProps {
  c: ScriptTest;
  path?: TestPath;
  script: Script;
  state: PromptState | null;
  /** Change the test at a path, or with null take it out. `field` names
   *  the field you type in. */
  onTest: (path: TestPath, fn: (c: ScriptTest) => ScriptTest | null, field?: string) => void;
}

export function TestFields({ c, path = [], script, state, onTest }: TestFieldsProps) {
  const inner = path.length > 0;
  const remove = (label: string) =>
    inner && (
      <button
        type="button"
        className="pb-x"
        aria-label={label}
        onClick={() => onTest(path, () => null)}
      >
        ✕
      </button>
    );
  if (c.k === 'and' || c.k === 'or' || c.k === 'xor') {
    const more = (made: ScriptTest) =>
      onTest(path, (now) => ('l' in now ? { ...now, l: [...now.l, made] } : now));
    return (
      <div className="pb-tests">
        <div className="pb-test">
          When{' '}
          <select
            className="pb-select"
            aria-label="How the tests join"
            value={c.k}
            onChange={(e) => {
              const k = e.target.value as ScriptJoin;
              onTest(path, (now) => ('l' in now ? { k, l: now.l } : now));
            }}
          >
            {JOINS.map(([k, label]) => (
              <option key={k} value={k}>
                {label}
              </option>
            ))}
          </select>
          {remove('Remove this group')}
        </div>
        {c.l.map((one, i) => (
          <TestFields key={i} c={one} path={[...path, i]} {...{ script, state, onTest }} />
        ))}
        <div className="pb-test">
          <button type="button" className="pb-btn is-quiet" onClick={() => more(newTest())}>
            + Test
          </button>
          {!inner && (
            <button type="button" className="pb-btn is-quiet" onClick={() => more(newGroup(c))}>
              + Group
            </button>
          )}
        </div>
      </div>
    );
  }
  const now = simpleTest(c);
  if (!now) {
    return (
      <div className="pb-test">
        <code className="pb-mono">{codeTest(c)}</code>
        {remove('Remove this test')}
      </div>
    );
  }
  const { op, e, b } = now;
  const rules = rulesOf(script);
  const onOff = (name: string) => name === 'fight' || rules.some((rule) => rule.name === name);
  const fight = e.n === 'fight';
  const ops = onOff(e.n)
    ? ([
        ['has', fight ? 'is on' : 'is true'],
        ['empty', fight ? 'is off' : 'is not true'],
      ] as const)
    : OPS;
  const ask = valueInfo(e.n)?.ask;
  const field = path.join('.');
  return (
    <div className="pb-test">
      <ValueSelect
        name={e.n + (e.pct ? '%' : '')}
        rules={rules}
        state={state}
        onName={(name) => {
          const pct = name.endsWith('%');
          const n = pct ? name.slice(0, -1) : name;
          onTest(path, (test) =>
            withValue(test, { k: 'name', n, ...(pct ? { pct } : {}) }, onOff(n)),
          );
        }}
      />
      {ask && (
        <Draft
          className="pb-input pb-mono"
          style={{ flex: '0 1 92px' }}
          aria-label={ask[0]}
          value={askedName(e.n)}
          onValue={(typed) => {
            if (!answerReads(typed)) return;
            const next = { ...e, n: withAsked(e.n, typed) };
            onTest(path, (test) => withValue(test, next, false), `ask${field}`);
          }}
        />
      )}
      <select
        className="pb-select"
        aria-label="Test"
        value={op}
        onChange={(event) => {
          const reads = state?.catalog.find((known) => known.name === e.n)?.value ?? '';
          onTest(path, () => withOp(now, event.target.value as TestOp, reads));
        }}
      >
        {ops.map(([value, label]) => (
          <option key={value} value={value}>
            {label}
          </option>
        ))}
      </select>
      {b && (
        <Draft
          className="pb-input"
          style={{ flex: '0 1 84px' }}
          aria-label="Compare with"
          value={String(b.k === 'num' ? b.v : b.s)}
          onValue={(typed) => {
            const other: ScriptExpr = /^\d+$/.test(typed)
              ? { k: 'num', v: Number(typed) }
              : { k: 'str', s: typed };
            onTest(path, (test) => (test.k === 'cmp' ? { ...test, b: other } : test), `b${field}`);
          }}
        />
      )}
      {remove('Remove this test')}
    </div>
  );
}

function ValueSelect({
  name,
  rules,
  state,
  onName,
}: {
  name: string;
  rules: readonly RuleDef[];
  state: PromptState | null;
  onName: (name: string) => void;
}) {
  const groups = grouped(valueList(state)).map(([group, members]) => ({
    group,
    options: members.flatMap((info) => {
      const mine = valueInfo(name) === info && info.ask ? name : firstName(info);
      const plain = [mine, info.label] as const;
      return info.type === 'gauge' ? [plain, [`${mine}%`, `${info.label} %`] as const] : [plain];
    }),
  }));
  const known =
    rules.some((rule) => rule.name === name) ||
    groups.some(({ options }) => options.some(([value]) => value === name));
  return (
    <select
      className={cx('pb-select')}
      style={{ flex: '1 1 120px' }}
      aria-label="Value"
      value={name}
      onChange={(e) => onName(e.target.value)}
    >
      {!known && <option value={name}>{name}</option>}
      {rules.length > 0 && (
        <optgroup label="Your rules">
          {rules.map((rule) => (
            <option key={rule.name} value={rule.name}>
              {rule.name}
            </option>
          ))}
        </optgroup>
      )}
      {groups.map(({ group, options }) => (
        <optgroup key={group} label={group}>
          {options.map(([value, label]) => (
            <option key={value} value={value}>
              {label}
            </option>
          ))}
        </optgroup>
      ))}
    </select>
  );
}
