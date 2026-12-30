import { describe, expect, it } from 'vitest';
import type { Script, ScriptTest, ScriptUnit, ScriptValue } from '../../ipc/promptScript';
import {
  aroundOf,
  formIsOn,
  formsOf,
  freeName,
  kindOf,
  newGroup,
  newTest,
  ownerOf,
  blockName,
  paste,
  pickedScript,
  saveAsBlock,
  setAround,
  setElse,
  setInk,
  setInkTo,
  setTest,
  setUnderlineInk,
  setWhen,
  setWidth,
  setLook,
  setWords,
  sharedLook,
  splitBlock,
  throughBlock,
  toggleFlag,
  toggleFlip,
  toggleGameColor,
  toggleGlow,
  toggleUnderline,
  withForm,
  ownBlocks,
  valueUnit,
} from './edits';
import { one, picked, text, Work, type Tree } from './tree';

const at = (l: ScriptUnit[], a = 0, b = a + 1, defs?: Script['defs']): Tree => ({
  script: { ...(defs ? { defs } : {}), l },
  sel: { path: [], a, b },
  car: null,
});
const val = (n: string): ScriptValue => valueUnit(n);
const hasValue = (n: string): ScriptTest => ({ k: 'has', e: { k: 'name', n } });
const owner = (tree: Tree) => ownerOf(new Work(tree, false));

describe('how a value shows', () => {
  const labels = (n: string) => formsOf(val(n)).map((f) => f.label);

  it('offers the ways that fit the value', () => {
    expect(labels('hp')).toEqual([
      'Number',
      'Of max',
      'Percent',
      'Bar',
      'Inset',
      'Classic',
      'Last minute',
    ]);
    expect(labels('tnl')).toEqual(['Number', 'Of max', 'Percent', 'Bar', 'Short']);
    expect(labels('tank_hp')).toEqual(['Percent', 'Bar', 'Inset', 'Classic', 'Words of the game']);
    expect(labels('gold')).toEqual(['Number', 'Commas', 'Short', 'Thousands']);
    expect(labels('wizi')).toEqual(['Number', 'Words of the game']);
    expect(labels('time')).toEqual(['As it is', 'Seconds']);
    expect(labels('exits')).toEqual(['As it is', 'Capital first', 'Capitals', 'Words of the game']);
    expect(labels('honor')).toEqual([]);
  });

  it('knows the one in use and keeps the rest of the value', () => {
    const forms = formsOf(val('hp'));
    const [number, , percent, bar] = forms;
    expect(forms.filter((f) => formIsOn(val('hp'), f))).toEqual([number]);
    const plain: ScriptValue = { ...val('hp'), fns: [{ n: 'pad', v: 4 }], st: { fg: 'red' } };
    const drawn = withForm(plain, bar);
    expect(drawn).toMatchObject({
      fns: [
        { n: 'bar', width: 10 },
        { n: 'pad', v: 4 },
      ],
    });
    expect(drawn.st).toEqual({ fg: 'red' });
    expect(formIsOn(drawn, bar)).toBe(true);
    const shared = withForm(drawn, percent);
    expect(shared.e).toEqual({ k: 'name', n: 'hp', pct: true });
    expect(shared.fns).toEqual([{ n: 'pad', v: 4 }]);
    expect(withForm(shared, number).e).toEqual({ k: 'name', n: 'hp' });
  });

  it('keeps a width and a look, and holds the width to what a bar can be', () => {
    let tree = at([withForm(val('hp'), formsOf(val('hp'))[3])]);
    tree = setLook(setWidth(tree, 500), 'ticks');
    expect(one(tree)).toMatchObject({ fns: [{ n: 'bar', width: 60, look: 'ticks' }] });
    expect(one(setLook(tree, 'blocks'))).toMatchObject({ fns: [{ n: 'bar', width: 60 }] });
  });

  it('turns a bar around and back, and starts the bar of the next level turned', () => {
    const named = (name: string, label: string) => {
      const plain = val(name);
      return withForm(plain, formsOf(plain).find((f) => f.label === label)!);
    };
    const turned = toggleFlip(at([named('hp', 'Bar')]));
    expect(one(turned)).toMatchObject({ fns: [{ n: 'bar', width: 10 }, { n: 'flip' }] });
    const [, , , bar, inset] = formsOf(val('hp'));
    expect(formIsOn(one(turned) as ScriptValue, bar)).toBe(true);
    expect(withForm(one(turned) as ScriptValue, inset).fns.map((f) => f.n)).toEqual([
      'inset',
      'flip',
    ]);
    expect(one(toggleFlip(turned))).toMatchObject({ fns: [{ n: 'bar', width: 10 }] });
    const level = named('tnl', 'Bar');
    expect(level.fns.map((f) => f.n)).toEqual(['bar', 'flip']);
    // Turned back, it stays so.
    const back = one(toggleFlip(at([level]))) as ScriptValue;
    expect(withForm(back, formsOf(back)[3]).fns.map((f) => f.n)).toEqual(['bar']);
    expect(named('tnl', 'Short').fns.map((f) => f.n)).toEqual(['short']);
  });

  it('takes the color of the game in its words, or yours', () => {
    const tree = setInk(at([val('exits')]), 'fg', 'red');
    const game = toggleGameColor(tree);
    expect(one(game)).toMatchObject({ fns: [{ n: 'game' }, { n: 'game-color' }], st: {} });
    expect(one(setInk(game, 'fg', 'blue'))).toMatchObject({
      fns: [{ n: 'game' }],
      st: { fg: 'blue' },
    });
  });
});

describe('the look', () => {
  const both = () => at([text('a', { bold: true }), val('hp')], 0, 2);
  const looks = (tree: Tree) => picked(tree).map((u) => ('st' in u ? u.st : null));

  it('turns a style on for all of them, and off once all have it', () => {
    const on = toggleFlag(both(), 'bold');
    expect(looks(on)).toEqual([{ bold: true }, { bold: true }]);
    expect(looks(toggleFlag(on, 'bold'))).toEqual([{}, {}]);
  });

  it('underlines with a kind and a color', () => {
    const curly = setUnderlineInk(toggleUnderline(both(), 'curly'), 'red');
    expect(looks(curly)[1]).toEqual({ underline: { kind: 'curly', ink: 'red' } });
    expect(looks(toggleUnderline(curly, 'curly'))[1]).toEqual({});
    expect(looks(toggleFlag(at([val('hp')]), 'underline'))).toEqual([{ underline: {} }]);
  });

  it('has one of reverse, tint and pill, and one glow, in any mix', () => {
    const one = () => at([text('a', { reverse: true })]);
    const pill = toggleFlag(toggleFlag(one(), 'tint'), 'pill');
    expect(looks(pill)).toEqual([{ pill: true }]);
    const soft = toggleGlow(pill, 'soft');
    expect(looks(soft)).toEqual([{ pill: true, glow: 'soft' }]);
    const strong = toggleGlow(toggleFlag(soft, 'flash'), 'strong');
    expect(looks(strong)).toEqual([{ pill: true, flash: true, glow: 'strong' }]);
    expect(looks(toggleGlow(strong, 'strong'))).toEqual([{ pill: true, flash: true }]);
  });

  it('runs a color to a second one, and stops with the color', () => {
    const plain = setInkTo(both(), 'fg', 'purple');
    expect(looks(plain)[1]).toEqual({ fg: 'plain', fg_to: 'purple' });
    const hex = setInkTo(setInk(plain, 'fg', '#9abbf8'), 'fg', '#dda9d8');
    expect(looks(hex)[1]).toEqual({ fg: '#9abbf8', fg_to: '#dda9d8' });
    expect(sharedLook(picked(hex))).toMatchObject({ fg: '#9abbf8', fgTo: '#dda9d8', bgTo: '' });
    expect(looks(setInkTo(hex, 'fg', ''))[1]).toEqual({ fg: '#9abbf8' });
    expect(looks(setInk(hex, 'fg', ''))[1]).toEqual({});
  });

  it('keeps two pills side by side apart', () => {
    const pills = at([text('a', { pill: true }), text('b', { pill: true })], 0, 2);
    expect(looks(toggleFlag(pills, 'bold'))).toEqual([
      { pill: true, bold: true },
      { pill: true, bold: true },
    ]);
    const plain = at([text('a', { dim: true }), text('b', { dim: true })], 0, 2);
    expect(toggleFlag(plain, 'bold').script.l).toHaveLength(1);
  });
});

describe('when it shows', () => {
  it('puts a value in a group of its own and keeps it selected', () => {
    const tree = setWhen(at([val('hp'), val('tank')], 1), 'has');
    expect(tree.script.l[1]).toMatchObject({ t: 'if', arms: [{ c: hasValue('tank') }] });
    expect(tree.sel).toEqual({ path: [[1, 0]], a: 0, b: 1 });
    const fight = setWhen(tree, 'fight');
    expect(fight.script.l[1]).toMatchObject({ arms: [{ c: hasValue('fight') }] });
    expect(kindOf(owner(fight)?.n.arms[0].c ?? null, [])).toBe('fight');
    const always = setWhen(fight, 'always');
    expect(always.script.l).toEqual([val('hp'), val('tank')]);
    expect(always.sel).toEqual({ path: [], a: 1, b: 2 });
  });

  it('puts several blocks in one group and selects the group', () => {
    const tree = setWhen(at([text('['), val('tank'), text(']')], 0, 3), 'has');
    expect(tree.script.l).toHaveLength(1);
    expect(one(tree)).toMatchObject({ t: 'if', arms: [{ c: hasValue('tank') }] });
  });

  it('tells the kinds of test apart', () => {
    expect(kindOf(null, [])).toBe('always');
    expect(kindOf({ k: 'not', c: hasValue('fight') }, [])).toBe('calm');
    expect(kindOf(hasValue('honor'), [])).toBe('has');
    expect(kindOf(hasValue('hurt'), [{ d: 'rule', name: 'hurt', c: hasValue('hp') }])).toBe('own');
    expect(kindOf({ k: 'or', l: [newTest(), newTest()] }, [])).toBe('own');
  });

  it('joins tests, and a join left with one test is that test', () => {
    let tree = setWhen(at([val('hp')]), 'fight');
    tree = setTest(tree, [], (c) => ({ k: 'and', l: [c, newTest()] }));
    tree = setTest(tree, [], (c) => (c.k === 'and' ? { ...c, l: [...c.l, newGroup(c)] } : c));
    expect(owner(tree)?.n.arms[0].c).toMatchObject({ l: [{}, {}, { k: 'or' }] });
    tree = setTest(tree, [2, 0], () => null);
    expect(owner(tree)?.n.arms[0].c).toMatchObject({ l: [{}, {}, hasValue('opponent')] });
    tree = setTest(
      setTest(tree, [2], () => null),
      [0],
      () => null,
    );
    expect(owner(tree)?.n.arms[0].c).toEqual(hasValue('tank'));
  });

  it('shows other words while the test is not true', () => {
    const tree = setElse(setWhen(at([val('tank')]), 'has'), 'nobody');
    expect(tree.script.l[0]).toMatchObject({ other: [{ s: 'nobody' }] });
    expect(setElse(tree, '').script.l[0]).not.toHaveProperty('other');
  });
});

describe('the text before and after a value', () => {
  it('puts the value in a group that shows only while it has one', () => {
    let tree = setAround(at([val('hp'), val('tank')], 1), 'before', '[');
    tree = setAround(tree, 'after', ']');
    expect(tree.script.l[1]).toMatchObject({
      arms: [{ c: hasValue('tank'), l: [{ s: '[' }, {}, { s: ']' }] }],
    });
    const view = new Work(tree, false);
    expect([aroundOf(view, 'before'), aroundOf(view, 'after')]).toEqual(['[', ']']);
    expect(one(setAround(tree, 'before', ''))).toEqual(val('tank'));
  });

  it('keeps the look of the text and a new line beside it', () => {
    const group: ScriptUnit = {
      t: 'if',
      arms: [{ c: hasValue('tank'), l: [val('tank'), text(':', { fg: 'gray' }), { t: 'nl' }] }],
    };
    const tree = setAround(
      { script: { l: [group] }, sel: { path: [[0, 0]], a: 0, b: 1 }, car: null },
      'after',
      ' -',
    );
    expect(tree.script.l[0]).toMatchObject({
      arms: [{ l: [val('tank'), { s: ' -', st: { fg: 'gray' } }, { t: 'nl' }] }],
    });
  });

  it('changes words and keeps their look', () => {
    const tree = setWords(at([text('hp', { fg: 'gray' })]), 'health');
    expect(one(tree)).toEqual(text('health', { fg: 'gray' }));
    expect(setWords(tree, '')).toBe(tree);
  });
});

describe('blocks of your own', () => {
  const tagged = () => setAround(setAround(at([val('tank')]), 'before', '['), 'after', ']');

  it('keeps a value and its text as a block that works on others', () => {
    const tree = saveAsBlock(tagged(), 'tag');
    expect(tree.script.l).toEqual([
      { ...val('tank'), fns: [{ n: 'block', name: 'tag', args: [] }] },
    ]);
    const [own] = ownBlocks(tree.script);
    expect(own.inputs).toEqual(['x']);
    expect(own.l[0]).toMatchObject({ arms: [{ c: hasValue('x'), l: [{}, val('x'), {}] }] });
    // On another value, and in blocks again.
    const other = { ...tree, script: { ...tree.script, l: [throughBlock(val('hp'), own)] } };
    expect(splitBlock(other).script.l[0]).toMatchObject({
      arms: [{ c: hasValue('hp'), l: [{ s: '[' }, val('hp'), { s: ']' }] }],
    });
    expect(splitBlock(tree).script.l).toEqual(tagged().script.l);
  });

  it('keeps blocks with two values as they are', () => {
    const tree = saveAsBlock(at([val('hp'), text('/'), val('maxhp')], 0, 3), 'health');
    expect(tree.script.l).toEqual([val('health')]);
    expect(ownBlocks(tree.script)[0]).toMatchObject({ inputs: [], l: [{}, {}, {}] });
    expect(splitBlock(tree).script.l).toHaveLength(3);
  });

  it('turns the words a block was given into text', () => {
    const vital: Script['defs'] = [
      {
        d: 'block',
        name: 'vital',
        inputs: ['v', 'mark'],
        l: [{ ...val('mark'), st: { fg: 'orange' } }, val('v')],
      },
    ];
    const call: ScriptValue = {
      ...val('hp'),
      fns: [{ n: 'block', name: 'vital', args: [{ k: 'str', s: 'H' }] }],
    };
    expect(splitBlock(at([call], 0, 1, vital)).script.l).toEqual([
      text('H', { fg: 'orange' }),
      val('hp'),
    ]);
  });

  it('makes a name a script can use, and one that is free', () => {
    expect(blockName('  My Tag! ')).toBe('my-tag-');
    expect(blockName('2nd')).toBe('nd');
    const script = saveAsBlock(tagged(), 'tag').script;
    expect(freeName(script, 'tag')).toBe('tag2');
    expect(freeName(script, 'bar-of-hp')).toBe('bar-of-hp');
  });
});

describe('copy and paste', () => {
  it('takes the saved blocks a selection uses, and pastes them once', () => {
    const tree = saveAsBlock(setAround(at([val('tank')]), 'before', '['), 'tag');
    const copy = pickedScript(tree);
    expect(copy.defs).toHaveLength(1);
    const twice = paste({ ...tree, car: { path: [], i: 1 } }, copy);
    expect(twice.script.defs).toHaveLength(1);
    expect(twice.script.l).toHaveLength(2);
  });

  it('gives a block of theirs with a name of yours a new name', () => {
    const tree = saveAsBlock(setAround(at([val('tank')]), 'before', '['), 'tag');
    const theirs = saveAsBlock(setAround(at([val('hp')]), 'before', '<'), 'tag').script;
    const next = paste({ ...tree, sel: null }, theirs);
    expect(ownBlocks(next.script).map(({ name }) => name)).toEqual(['tag', 'tag2']);
    expect(next.script.l[1]).toMatchObject({ fns: [{ n: 'block', name: 'tag2' }] });
  });

  it('puts what you paste in the place of the selection', () => {
    const next = paste(at([val('hp'), text(' '), val('mana')], 0), { l: [val('gold')] });
    expect(next.script.l).toEqual([val('gold'), text(' '), val('mana')]);
    expect(next.sel).toEqual({ path: [], a: 0, b: 1 });
  });
});
