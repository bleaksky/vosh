import { describe, expect, it } from 'vitest';
import codes from '../../fixtures/prompt/looks.json';
import { bandRuns, type BandEnv, type BandRun } from './bandCells';
import { nextSeen, type Seen } from './cellFx';
import { groundFx, letterClass, runKeys } from './runLook';
import { parseSgrCells, type Cell } from './sgrCells';

const env: BandEnv = {
  palette: Array.from({ length: 16 }, (_, i) => `#0000${i.toString(16).padStart(2, '0')}`),
  fg: '#d8dee9',
  bg: '#101010',
  selection: '#444444',
  selectionText: '#ffffff',
  renderer: 'xterm',
  brightBold: false,
};
const light = { ...env, bg: '#f0f0f0' };
/** What the engine sent for a script of the shared codes. */
const sent = (starts: string) => {
  const found = codes.find(({ script }) => script.startsWith(starts));
  if (!found) throw new Error(`no code for ${starts}`);
  return parseSgrCells(found.ansi)[0];
};
const runs = (starts: string, on = env): BandRun[] => bandRuns(sent(starts), on, Infinity);

describe('the looks the engine sends', () => {
  it('end with their piece', () => {
    const [hp, x] = runs('{"HP"');
    expect(hp).toMatchObject({ text: 'HP', look: { bold: true, fx: { glow: 'soft' } } });
    expect(x.text).toBe('x');
    expect(x.look.fx).toBeUndefined();
  });

  it('outlast a reset, which words of the game can hold', () => {
    const [row] = parseSgrCells('\x1b[31m\x1b[7717:1:5:0ma\x1b[0mb\x1b[mc\x1b[7717md');
    expect(row.map(({ attrs }) => attrs.fx?.id)).toEqual([5, 5, 5, undefined]);
    expect(row[1].attrs.fg).toBeNull();
  });

  it('light the filled cells of a bar and not the rest', () => {
    const [fill, rest] = runs('{hp inset');
    expect(groundFx(fill).className).toBe('fx-lit is-strong');
    expect(letterClass(fill.look)).toBeUndefined();
    expect(groundFx(rest).className).toBeUndefined();
    expect(letterClass(rest.look)).toBeUndefined();
  });

  it('run a gradient over the whole of a bar, filled or not', () => {
    const [fill] = runs('{hp inset');
    // 11 of the 12 cells are full, so blue does not come in whole.
    expect(fill.cols).toBe(11);
    expect(fill.look.background).toBe(
      'linear-gradient(90deg, #000002, color-mix(in srgb, #000004 91.7%, #000002))',
    );
  });

  it('run a gradient of a background under letters of one color', () => {
    const [abc] = runs('{"abc"');
    expect(abc.look.background).toBe('linear-gradient(90deg, #000000, #ffffff)');
    expect(abc.glyphs.some((glyph) => glyph.color)).toBe(false);
  });

  it('run a gradient through letters, the ends in the two colors', () => {
    const [row] = parseSgrCells('\x1b[38;2;255;0;0m\x1b[7717:0:1:0;7718:2:0:0:255mabc');
    const [abc] = bandRuns(row, env, Infinity);
    expect(abc.glyphs.map((glyph) => glyph.color)).toEqual([
      '#ff0000',
      'color-mix(in srgb, #0000ff 50%, #ff0000)',
      '#0000ff',
    ]);
  });

  it('tint in the color of the piece, see through', () => {
    expect(runs('{terrain')[0].look).toMatchObject({
      color: '#ffaa00',
      background: 'rgba(255, 170, 0, 0.24)',
    });
    expect(runs('{terrain', light)[0].look.background).toBe('rgba(255, 170, 0, 0.18)');
  });

  it('round the ends of each of two pills side by side', () => {
    const pills = runs('{" ON "');
    expect(pills.map((run) => run.text)).toEqual([' ON ', ' ON ']);
    for (const run of pills) expect(run.ends).toEqual({ left: true, right: true });
    expect(groundFx(pills[0]).style).toEqual({ borderRadius: '0.72em 0.72em 0.72em 0.72em' });
  });
});

describe('a flash', () => {
  const cells = (flags: number, value: number, id = 1): Cell[][] =>
    parseSgrCells(`\x1b[7717:${flags}:${id}:${value}m12`);
  const seen = (before: Seen | null, rows: Cell[][], now: number, all = false) =>
    nextSeen(before, rows, now, all);

  it('lights a value as it changes, and goes on through the next drawing', () => {
    const first = seen(null, cells(16, 7), 0);
    expect(first.lit.size).toBe(0);
    const same = seen(first, cells(16, 7), 100);
    expect(same.lit.size).toBe(0);
    const hit = seen(same, cells(16, 8), 200);
    expect([...hit.lit]).toEqual([[1, 200]]);
    const next = seen(hit, cells(16, 8), 600);
    expect([...next.lit]).toEqual([[1, 200]]);
    expect(seen(next, cells(16, 8), 1200).lit.size).toBe(0);
  });

  it('lights text as it first shows, and a value only when asked to', () => {
    const none = seen(null, [], 0);
    expect(seen(none, cells(16, 7), 100).lit.size).toBe(0);
    expect(seen(none, cells(16, 7), 100, true).lit.size).toBe(1);
    expect(seen(none, cells(48, 7), 100).lit.size).toBe(1);
    expect(seen(null, cells(48, 7), 100).lit.size).toBe(0);
  });

  it('keeps its key while the piece moves, and takes a new one to start', () => {
    const [row] = cells(16, 7);
    const moved = [...parseSgrCells('ab')[0], ...row];
    const key = (list: Cell[], lit?: Map<number, number>) =>
      runKeys(bandRuns(list, env, Infinity), lit).at(-1);
    expect(key(moved)).toBe(key(row));
    expect(key(row, new Map([[1, 200]]))).not.toBe(key(row));
  });

  it('is white on a dark ground and black on a light one, and the color of the piece elsewhere', () => {
    const [fill, rest] = runs('{hp inset');
    const lit = new Map([[1, 0]]);
    expect(groundFx(fill, lit).style).toMatchObject({ '--fx-flash': 'rgba(255, 255, 255, 0.6)' });
    expect(groundFx(rest, lit).style).toMatchObject({ '--fx-flash': 'rgba(0, 0, 2, 0.62)' });
    expect(groundFx(runs('{hp inset', light)[0], lit).style).toMatchObject({
      '--fx-flash': 'rgba(0, 0, 0, 0.45)',
    });
    expect(groundFx(fill).className).not.toContain('fx-flash');
  });
});
