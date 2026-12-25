import { describe, expect, it } from 'vitest';
import type { Script, ScriptUnit } from '../../ipc/promptScript';
import {
  between,
  change,
  eachUnit,
  erase,
  insert,
  listAt,
  move,
  nudge,
  remove,
  step,
  text,
  type,
  type Tree,
} from './tree';

const val = (n: string): ScriptUnit => ({ t: 'val', e: { k: 'name', n }, fns: [], st: {} });
const when = (n: string, l: ScriptUnit[], other?: ScriptUnit[]): ScriptUnit => ({
  t: 'if',
  arms: [{ c: { k: 'has', e: { k: 'name', n } }, l }],
  ...(other ? { other } : {}),
});
const NL: ScriptUnit = { t: 'nl' };

/** `{hp}/{maxhp}` as a short line, with an `if` as its arms in braces. */
function show(units: ScriptUnit[]): string {
  return units
    .map((unit) => {
      if (unit.t === 'text') return `'${unit.s}'`;
      if (unit.t === 'val') return unit.e.k === 'name' ? unit.e.n : '?';
      if (unit.t === 'if') {
        const lists = unit.arms.map((arm) => arm.l);
        return `{${[...lists, ...(unit.other ? [unit.other] : [])].map(show).join('|')}}`;
      }
      return unit.t;
    })
    .join(' ');
}

const script = (...l: ScriptUnit[]): Script => ({ l });
const tree = (s: Script, sel: Tree['sel'] = null, car: Tree['car'] = null): Tree => ({
  script: s,
  sel,
  car,
});
const typeAll = (from: Tree, keys: string) => [...keys].reduce((t, key) => type(t, key), from);

const VITALS = script(val('hp'), text('/'), val('maxhp'), text('hp '), val('mana'));
const FIGHT = script(
  when('fight', [val('tank'), text(': '), val('tank_hp'), NL], [text('calm')]),
  val('hp'),
);

describe('moving blocks', () => {
  it('drops a block between two others and keeps it selected', () => {
    const moved = move(tree(VITALS), { path: [], a: 4, b: 5 }, { path: [], i: 0 });
    expect(show(moved.script.l)).toBe("mana hp '/' maxhp 'hp '");
    expect(moved.sel).toEqual({ path: [], a: 0, b: 1 });
  });

  it('joins the text a move leaves side by side', () => {
    const moved = move(tree(VITALS), { path: [], a: 2, b: 3 }, { path: [], i: 0 });
    expect(show(moved.script.l)).toBe("maxhp hp '/hp ' mana");
    expect(moved.sel).toEqual({ path: [], a: 0, b: 1 });
  });

  it('moves a block into and out of a group', () => {
    const into = move(tree(FIGHT), { path: [], a: 1, b: 2 }, { path: [[0, 0]], i: 0 });
    expect(show(into.script.l)).toBe("{hp tank ': ' tank_hp nl|'calm'}");
    expect(into.sel).toEqual({ path: [[0, 0]], a: 0, b: 1 });
    const out = nudge(into, -1);
    expect(show(out.script.l)).toBe("hp {tank ': ' tank_hp nl|'calm'}");
    expect(out.sel).toEqual({ path: [], a: 0, b: 1 });
  });

  it('keeps the selection on its block when units before the group go', () => {
    const start = tree(script(val('gold'), ...FIGHT.l));
    const moved = move(start, { path: [], a: 0, b: 1 }, { path: [[1, 1]], i: 1 });
    expect(show(moved.script.l)).toBe("{tank ': ' tank_hp nl|'calm' gold} hp");
    expect(moved.sel).toEqual({ path: [[0, 1]], a: 1, b: 2 });
  });

  it('never moves a group into itself, and a drop at home changes nothing', () => {
    const start = tree(FIGHT);
    expect(move(start, { path: [], a: 0, b: 1 }, { path: [[0, 1]], i: 0 })).toBe(start);
    expect(move(start, { path: [], a: 1, b: 2 }, { path: [], i: 2 })).toBe(start);
  });

  it('steps left and right, and stops at the ends of the prompt', () => {
    const start = tree(VITALS, { path: [], a: 0, b: 1 });
    expect(show(nudge(start, 1).script.l)).toBe("'/' hp maxhp 'hp ' mana");
    expect(nudge(start, -1)).toBe(start);
  });
});

describe('typing', () => {
  it('goes after a selected value and stays one block', () => {
    const typed = typeAll(tree(script(val('hp')), { path: [], a: 0, b: 1 }), 'hp ');
    expect(show(typed.script.l)).toBe("hp 'hp '");
    expect(typed.sel).toEqual({ path: [], a: 1, b: 2 });
  });

  it('replaces a selected text with the first key and then adds', () => {
    const start = tree(script(val('hp'), text('/', { fg: 'gray' })), { path: [], a: 1, b: 2 });
    const typed = typeAll(start, ' of ');
    expect(show(typed.script.l)).toBe("hp ' of '");
    expect(typed.script.l[1]).toMatchObject({ st: { fg: 'gray' } });
  });

  it('adds at the end with nothing selected', () => {
    expect(show(typeAll(tree(VITALS), '> ').script.l)).toBe("hp '/' maxhp 'hp ' mana '> '");
  });

  it('writes in a group at the caret', () => {
    const typed = typeAll(tree(FIGHT, null, { path: [[0, 1]], i: 0 }), 'so ');
    expect(show(typed.script.l)).toBe("{tank ': ' tank_hp nl|'so calm'} hp");
    expect(typed.car).toEqual({ path: [[0, 1]], i: 0, o: 3 });
  });

  it('takes back what you typed, one key at a time', () => {
    let at = typeAll(tree(script(val('hp')), { path: [], a: 0, b: 1 }), 'ab');
    at = erase(at, false);
    expect(show(at.script.l)).toBe("hp 'a'");
    at = erase(at, false);
    expect(show(at.script.l)).toBe('hp');
    expect(at.sel).toBeNull();
    at = erase(at, false);
    expect(show(at.script.l)).toBe('');
  });
});

describe('deleting', () => {
  it('takes the selection out and leaves the caret there', () => {
    const gone = remove(tree(VITALS, { path: [], a: 2, b: 3 }));
    expect(show(gone.script.l)).toBe("hp '/hp ' mana");
    // Between the two texts that joined.
    expect(gone.car).toEqual({ path: [], i: 1, o: 1 });
    expect(show(type(gone, '!').script.l)).toBe("hp '/!hp ' mana");
  });

  it('selects a group before it takes it out', () => {
    const start = tree(FIGHT, null, { path: [], i: 1 });
    const once = erase(start, false);
    expect(once.sel).toEqual({ path: [], a: 0, b: 1 });
    expect(show(once.script.l)).toBe(show(FIGHT.l));
    expect(show(erase(once, false).script.l)).toBe('hp');
  });

  it('selects the group from inside its start', () => {
    const start = tree(FIGHT, null, { path: [[0, 0]], i: 0 });
    expect(erase(start, false).sel).toEqual({ path: [], a: 0, b: 1 });
  });
});

describe('selecting', () => {
  it('goes from block to block, in and out of groups', () => {
    let at = tree(FIGHT, { path: [], a: 0, b: 1 });
    const seen: string[] = [];
    for (let i = 0; i < 6; i++) {
      at = step(at, 1, false);
      seen.push(JSON.stringify([at.sel?.path, at.sel?.a]));
    }
    expect(seen).toEqual([
      '[[[0,0]],0]',
      '[[[0,0]],1]',
      '[[[0,0]],2]',
      '[[[0,0]],3]',
      '[[[0,1]],0]',
      '[[],1]',
    ]);
    expect(step(at, 1, false).sel).toEqual(at.sel);
  });

  it('grows over the blocks beside it', () => {
    const grown = step(tree(VITALS, { path: [], a: 1, b: 2 }), 1, true);
    expect(grown.sel).toEqual({ path: [], a: 1, b: 3 });
  });

  it('makes one range of two places, whole groups at a time', () => {
    expect(between({ path: [], i: 3 }, { path: [], i: 1 })).toEqual({ path: [], a: 1, b: 3 });
    expect(between({ path: [[0, 0]], i: 2 }, { path: [], i: 2 })).toEqual({
      path: [],
      a: 0,
      b: 2,
    });
    expect(between({ path: [], i: 2 }, { path: [], i: 2 })).toBeNull();
  });
});

describe('a change', () => {
  it('leaves the tree it started from alone', () => {
    const before = JSON.stringify(VITALS);
    insert(tree(VITALS), [val('gold')], { path: [], i: 1 });
    typeAll(tree(VITALS), 'x');
    expect(JSON.stringify(VITALS)).toBe(before);
  });

  it('splits a text to put a value in it', () => {
    const at = { path: [], i: 3, o: 2 };
    const put = insert(tree(VITALS), [val('gold')], at);
    expect(show(put.script.l)).toBe("hp '/' maxhp 'hp' gold ' ' mana");
    expect(put.sel).toEqual({ path: [], a: 4, b: 5 });
  });

  it('drops text left empty and keeps the selection on its block', () => {
    const next = change(tree(VITALS, { path: [], a: 2, b: 3 }), (w) => {
      const slash = w.script.l[1];
      if (slash.t === 'text') slash.s = '';
    });
    expect(show(next.script.l)).toBe("hp maxhp 'hp ' mana");
    expect(next.sel).toEqual({ path: [], a: 1, b: 2 });
  });

  it('keeps text with two looks apart', () => {
    const next = insert(tree(script(text('a'))), [text('b', { bold: true })]);
    expect(show(next.script.l)).toBe("'a' 'b'");
  });
});

it('counts the units as the backend does, each before the ones inside it', () => {
  const counts: string[] = [];
  eachUnit(FIGHT, (unit, path, i, n) => {
    counts.push(`${n}:${unit.t}`);
    expect(listAt(FIGHT, path)?.[i]).toBe(unit);
  });
  expect(counts).toEqual(['0:if', '1:val', '2:text', '3:val', '4:nl', '5:text', '6:val']);
});
