import { describe, expect, it } from 'vitest';
import { Terminal } from '@xterm/xterm';
import { RegionWriter } from '../terminalRegion';
import { MarkTracker, layoutMarkBars, type MarkExtent } from './lineMarkBars';
import { markColor, markLabel, parseLineMark } from '../lineMarks';

// The line marks against a real xterm with no page around it, through the
// same writer the terminal uses, so region marks and line marks share the
// parser as they do in the app. The marks are the bytes
// line_mark_start and line_mark_end write (crates/prompt/src/stage/marks.rs).

const start = (color: string, kind: string, name: string, place: string) =>
  `\x1b]7717;m;${color};${kind};${name};${place}\x07`;
const end = '\x1b]7717;n\x07';

function setup(cols = 40, rows = 10, cap?: number) {
  const term = new Terminal({ cols, rows, scrollback: 100, allowProposedApi: true });
  const writer = new RegionWriter(term);
  const marks = new MarkTracker(term, cap);
  return { term, writer, marks };
}

function parsed(writer: RegionWriter): Promise<void> {
  return new Promise((resolve) => writer.whenParsed(resolve));
}

/** Each marked line as (top, bottom, end column, name), top first. */
function lines(term: Terminal, marks: MarkTracker): [number, number, number, string][] {
  return marks
    .extents(0, term.buffer.active.length)
    .sort((a, b) => a.top - b.top)
    .map((e: MarkExtent) => [e.top, e.bottom, e.endCol, e.info.name]);
}

describe('MarkTracker', () => {
  it('reads each marked line from its marks and leaves the rest plain', async () => {
    const { term, writer, marks } = setup();
    writer.output({
      text: `plain\r\n${start('magenta', 't', 'says', 'chat')}Tolliver says 'The day has begun.'${end}\r\n${start('cyan', 'p', 'cure.less_sick', 'healing_basics')}You feel less sick.${end}\r\nafter\r\n`,
    });
    await parsed(writer);
    expect(lines(term, marks)).toEqual([
      [1, 1, 34, 'says'],
      [2, 2, 19, 'cure.less_sick'],
    ]);
  });

  it('spans the rows a long line wraps onto, at any width', async () => {
    const { term, writer, marks } = setup(20);
    writer.output({
      text: `${start('green', 't', 'parry', '')}${'x'.repeat(45)}${end}\r\nafter\r\n`,
    });
    await parsed(writer);
    expect(lines(term, marks)).toEqual([[0, 2, 5, 'parry']]);
    term.resize(30, 10);
    expect(lines(term, marks)).toEqual([[0, 1, 15, 'parry']]);
  });

  it('keeps the newest marked lines past its cap', async () => {
    const { term, writer, marks } = setup(40, 10, 2);
    for (const name of ['one', 'two', 'three']) {
      writer.output({ text: `${start('red', 't', name, '')}${name}${end}\r\n` });
    }
    await parsed(writer);
    expect(marks.size).toBe(2);
    expect(lines(term, marks).map((line) => line[3])).toEqual(['two', 'three']);
  });
});

describe('line mark bars', () => {
  it('runs one bar beside every row of a line, 2 px short of each end', () => {
    const info = { color: 'red', kind: 't', name: 'x', place: '' };
    expect(layoutMarkBars([{ id: 1, info, top: 11, bottom: 12, endCol: 4 }], 10, 20)).toEqual([
      { id: 1, top: 22, height: 36 },
    ]);
  });

  it('reads a payload back, a field with a semicolon in it too', () => {
    expect(parseLineMark('#e0a0ff;s;my%3Bplugin;')).toEqual({
      color: '#e0a0ff',
      kind: 's',
      name: 'my;plugin',
      place: '',
    });
    expect(parseLineMark('red;t')).toBeNull();
  });

  it('names what marked the line', () => {
    const at = (kind: string, name: string, place: string) =>
      Object.values(markLabel({ color: 'red', kind, name, place })).join(', ');
    expect(at('t', 'says', 'chat')).toBe('says, a trigger in chat');
    expect(at('t', 'says', '')).toBe('says, a trigger');
    expect(at('p', 'cure.less_sick', 'healing_basics')).toBe(
      'cure.less_sick, a preset trigger, Cures and heals',
    );
    expect(at('l', 'food', 'eat')).toBe('food, the Lua of a trigger in eat');
    expect(at('s', 'tidy', '')).toBe('tidy, a plugin');
    expect(at('c', 'main', '')).toBe('main, a script');
    expect(at('y', '', '')).toBe('#lua, Lua you typed');
  });

  it('colors a bar from the theme by name or by its hex', () => {
    const theme = { cyan: '#11a8cd', brightMagenta: '#d670d6' };
    expect(markColor('cyan', theme)).toBe('#11a8cd');
    expect(markColor('bright_magenta', theme)).toBe('#d670d6');
    expect(markColor('#e0a0ff', theme)).toBe('#e0a0ff');
  });
});
