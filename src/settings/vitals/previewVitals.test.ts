import { describe, expect, it, vi } from 'vitest';
import { PREVIEW_STATES, previewVitals } from './previewVitals';
import { nearestVital } from './vitalPlaces';
import { OFFLINE } from './vitalsStyles';

vi.mock('@tauri-apps/api/core', () => ({ invoke: vi.fn(() => Promise.resolve()) }));
vi.mock('@tauri-apps/api/event', () => ({
  emit: vi.fn(() => Promise.resolve()),
  listen: vi.fn(() => Promise.resolve(() => undefined)),
}));

describe('the states of the preview', () => {
  it('are Now, Low health and In a fight', () => {
    expect(PREVIEW_STATES.map((s) => s.label)).toEqual(['Now', 'Low health', 'In a fight']);
  });

  it('draw your own vitals now, with no opponent', () => {
    const now = previewVitals('now', OFFLINE);
    expect(now.vitals).toBe(OFFLINE.vitals);
    expect(now.history).toBe(OFFLINE.history);
    expect(now.combat).toBeNull();
  });

  it('run your health under a fifth of your own max', () => {
    const low = previewVitals('low', OFFLINE);
    expect(low.vitals.maxhp).toBe(OFFLINE.vitals.maxhp);
    expect(low.vitals.hp / low.vitals.maxhp).toBeLessThan(0.2);
    expect(low.vitals.low).toEqual({ hp: true, mana: false, move: false });
    expect(low.combat).toBeNull();
    // The chart ends on the numbers beside it.
    expect(low.history[low.history.length - 1].values.hp).toBe(low.vitals.hp);
  });

  it('bring an opponent and a round for each sample in a fight', () => {
    const fight = previewVitals('fight', OFFLINE);
    expect(fight.combat).toMatchObject({ name: 'a kelp farmer', hp_pct: 14 });
    expect(fight.rounds).toHaveLength(fight.history.length);
    expect(fight.rounds[fight.rounds.length - 1]).toEqual({ you: 18, foe: 14 });
  });
});

describe('the vital nearest to a point', () => {
  const at = (vital: 'hp' | 'mana' | 'move' | 'opponent', left: number, top: number) => ({
    vital,
    left,
    top,
    width: 100,
    height: 40,
  });
  // Your opponent over your health, then mana and moves side by side.
  const places = [
    at('opponent', 0, 0),
    { ...at('hp', 0, 40), width: 200 },
    at('mana', 0, 80),
    at('move', 100, 80),
  ];

  it('is the one under it', () => {
    expect(nearestVital(places, 20, 60)).toBe('hp');
    expect(nearestVital(places, 40, 100)).toBe('mana');
    expect(nearestVital(places, 160, 100)).toBe('move');
  });

  it('is the closest one outside them, and never your opponent', () => {
    expect(nearestVital(places, 50, 10)).toBe('hp');
    expect(nearestVital(places, 400, 300)).toBe('move');
    expect(nearestVital([], 0, 0)).toBeNull();
  });
});
