import { describe, expect, it } from 'vitest';
import type { Script, ScriptPaint, ScriptUnit } from '../../ipc/promptScript';
import type { BandEnv } from '../../terminal/bandCells';
import { inkHex, newRun, sayInk, usedInks } from './inks';
import { PALETTE } from './scriptWords';

const env: BandEnv = {
  palette: Array.from({ length: 16 }, (_, i) => `#0000${i.toString(16).padStart(2, '0')}`),
  fg: '#d8dee9',
  bg: '#2e3440',
  selection: '#444444',
  selectionText: '#ffffff',
  renderer: 'xterm',
  brightBold: false,
};
const words = (st: ScriptPaint): ScriptUnit => ({ t: 'text', s: 'x', st });

describe('the name of a color', () => {
  it('says what you have', () => {
    expect(sayInk('', 'fg')).toBe('Your terminal text');
    expect(sayInk('', 'bg')).toBe('None');
    expect(sayInk('', 'line')).toBe('Same as the text');
    expect(sayInk('cyan', 'fg')).toBe('Cyan, from your theme');
    expect(sayInk('bright-red', 'fg')).toBe('Bright red, from your theme');
    expect(sayInk('#12abcd', 'fg')).toBe('Your own');
    expect(sayInk('by-fullness', 'fg')).toBe('By how full, 5 steps');
    expect(sayInk('by-tenths mana', 'fg')).toBe('By how full, 10 steps');
    expect(sayInk(null, 'fg')).toBe('More than one');
  });
});

describe('the hex of a color', () => {
  it('is what it draws in now', () => {
    expect(inkHex('#12abcd', 'fg', env)).toBe('#12abcd');
    expect(inkHex('orange', 'fg', env)).toBe('#d7875f');
    for (const [name, slot] of Object.entries(PALETTE)) {
      expect(inkHex(name, 'fg', env)).toBe(env.palette[slot]);
    }
  });

  it('is the terminal for none, for one a value picks and for blocks that differ', () => {
    for (const ink of ['', 'plain', 'by-fullness', null]) {
      expect(inkHex(ink, 'fg', env)).toBe(env.fg);
      expect(inkHex(ink, 'line', env)).toBe(env.fg);
      expect(inkHex(ink, 'bg', env)).toBe(env.bg);
    }
  });
});

describe('the colors in your prompt', () => {
  it('are the hex ones, the most used first, from groups and saved blocks too', () => {
    const script: Script = {
      defs: [{ d: 'block', name: 'tag', inputs: ['x'], l: [words({ fg: '#222222' })] }],
      l: [
        words({ fg: '#111111', bg: 'red' }),
        {
          t: 'if',
          arms: [
            {
              c: { k: 'has', e: { k: 'name', n: 'tank' } },
              l: [words({ bg: '#222222' }), words({ underline: { ink: '#222222' } })],
            },
          ],
        },
        words({ fg: 'by-fullness' }),
      ],
    };
    expect(usedInks(script)).toEqual(['#222222', '#111111']);
  });

  it('are twelve at most', () => {
    const l = Array.from({ length: 20 }, (_, i) => words({ fg: `#0000${10 + i}` }));
    expect(usedInks({ l })).toHaveLength(12);
  });
});

it('names each drag apart, so each is a step to undo', () => {
  expect(newRun()).not.toBe(newRun());
});
