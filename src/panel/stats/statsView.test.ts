import { describe, expect, it } from 'vitest';
import {
  armorHalfShare,
  armorTitle,
  onBar,
  saveTitle,
  saveTone,
  signed,
  statFill,
  statTitle,
  statTone,
  splitParts,
  statsStyleChoices,
  trainedAt,
} from './statsView';

describe('the Stats pane tones', () => {
  it('colors a stat as the score sheet does, green above what you trained and yellow below', () => {
    expect(statTone({ cur: 22, perm: 20, max: 23, over: 1 })).toBe('up');
    expect(statTone({ cur: 15, perm: 17, max: 19, over: 0 })).toBe('down');
    expect(statTone({ cur: 18, perm: 18, max: 20, over: 0 })).toBe('');
  });

  it('puts the armor notch where armor_soak halves each point', () => {
    // Past 450 from level 16, out of 1600, and past 150 below it.
    expect(armorHalfShare(50)).toBe(28);
    expect(armorHalfShare(16)).toBe(28);
    expect(armorHalfShare(null)).toBe(28);
    expect(armorHalfShare(15)).toBe(9);
  });

  it('keeps a share on its bar', () => {
    expect(onBar(41)).toBe(41);
    expect(onBar(-5)).toBe(0);
    expect(onBar(130)).toBe(100);
  });

  it('reads a save above zero as against you and zero as quiet', () => {
    expect(saveTone(2)).toBe('danger');
    expect(saveTone(0)).toBe('quiet');
    expect(saveTone(-12)).toBe('');
  });
});

describe('the Stats pane numbers', () => {
  it('fills a stat from 3, the lowest a stat goes, to its max, and marks what you trained', () => {
    const s = { cur: 15, perm: 17, max: 19, over: 0 };
    expect(statFill(s)).toBe(75);
    expect(trainedAt(s)).toBe(87.5);
    expect(statFill({ cur: 3, perm: 3, max: 3, over: 0 })).toBe(100);
  });

  it('signs armor and saves with a true minus', () => {
    expect(signed(-310)).toBe('−310');
    expect(signed(2)).toBe('+2');
    expect(signed(0)).toBe('0');
  });

  it('says every number on the pointer', () => {
    expect(statTitle('str', { cur: 22, perm: 20, max: 23, over: 1 })).toBe(
      'Strength 22 of 23, trained to 20, and 1 more from gear or spells is wasted',
    );
    expect(statTitle('int', { cur: 18, perm: 18, max: 20, over: 0 })).toBe(
      'Intelligence 18 of 20, trained to 18',
    );
    expect(armorTitle('slash', { ac: -865, hit: -460, soak: 41 })).toBe(
      'Slash −865. It takes off 41% of each hit, and −460 of it counts against being hit.',
    );
    expect(armorTitle('magic', { ac: 40, hit: 40, soak: -2 })).toBe(
      'Magic +40. It adds 2% to each hit, and +40 of it counts against being hit.',
    );
    expect(armorTitle('blunt', { ac: -905, hit: null, soak: null })).toBe('Blunt −905');
    expect(saveTitle('breath', 2)).toBe('Breath save +2, against you');
  });

  it('checks the style you picked in the pane menu', () => {
    expect(statsStyleChoices('readout')).toEqual([
      { value: 'rows', label: 'Rows', checked: false },
      { value: 'readout', label: 'Readout', checked: true },
      { value: 'tiles', label: 'Tiles', checked: false },
    ]);
  });

  it('splits a bar into trained, raised or lowered, and past the max', () => {
    const near = (p: ReturnType<typeof splitParts>) =>
      Object.fromEntries(Object.entries(p).map(([k, v]) => [k, Math.round(v * 10) / 10]));
    // Trained to 20 of 25, spells raise it to 23.
    expect(near(splitParts({ cur: 23, perm: 20, max: 25, over: 0 }))).toEqual({
      trained: 77.3,
      raised: 13.6,
      lowered: 0,
      maxAt: 100,
      over: 0,
    });
    // Trained to 22, a curse lowers it to 18.
    expect(near(splitParts({ cur: 18, perm: 22, max: 25, over: 0 }))).toEqual({
      trained: 68.2,
      raised: 0,
      lowered: 18.2,
      maxAt: 100,
      over: 0,
    });
    // At the max with 3 points past it.
    expect(near(splitParts({ cur: 25, perm: 24, max: 25, over: 3 }))).toEqual({
      trained: 84,
      raised: 4,
      lowered: 0,
      maxAt: 88,
      over: 12,
    });
    expect(splitParts({ cur: 3, perm: 3, max: 3, over: 0 }).trained).toBe(100);
  });
});
