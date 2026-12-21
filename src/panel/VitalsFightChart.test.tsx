import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import type { CombatOpponent } from '../stores/gmcp/combatStore';
import { nextRounds } from '../stores/gmcp/roundsStore';
import { VitalsFightChart } from './VitalsFightChart';

const troll = (hp_pct: number | null, hidden = false): CombatOpponent => ({
  name: 'a hill troll',
  hp_pct,
  condition: '',
  hidden,
  tank: null,
});

describe('the rounds of a fight', () => {
  it('adds a round at each Char.Combat and starts over with a new opponent', () => {
    let r = nextRounds(null, troll(100), 95);
    r = nextRounds(r, troll(82), 88);
    r = nextRounds(r, troll(null, true), 80);
    expect(r).toEqual({
      name: 'a hill troll',
      rounds: [
        { you: 95, foe: 100 },
        { you: 88, foe: 82 },
        { you: 80, foe: null },
      ],
    });
    const bear = nextRounds(r, { ...troll(70), name: 'a cave bear' }, 80);
    expect(bear?.rounds).toEqual([{ you: 80, foe: 70 }]);
    expect(nextRounds(bear, null, 80)).toBeNull();
  });
});

describe('VitalsFightChart', () => {
  it('stands your health above the line and hangs your opponent below, the newest round glowing', () => {
    const html = renderToStaticMarkup(
      <VitalsFightChart
        combat={troll(41)}
        rounds={[
          { you: 100, foe: 100 },
          { you: 50, foe: 41 },
        ]}
      />,
    );
    expect(html).toContain('aria-label="Fight with a hill troll"');
    expect(html.match(/class="vitals-fight-round/g)).toHaveLength(2);
    expect(html).toContain('<i class="vitals-fight-you" style="height:22px"></i>');
    expect(html).toContain(
      '<span class="vitals-fight-round is-now"><i class="vitals-fight-you is-warn" style="height:11px"></i><i class="vitals-fight-foe" style="height:9px"></i></span>',
    );
    expect(html).toContain('<span class="vitals-fight-pct">50%</span>');
    expect(html).toContain('<span class="vitals-fight-pct is-foe">41%</span>');
  });

  it('leaves the half of a hidden health empty and turns you red under a third', () => {
    const html = renderToStaticMarkup(
      <VitalsFightChart combat={troll(null, true)} rounds={[{ you: 20, foe: null }]} />,
    );
    expect(html).toContain('<i class="vitals-fight-you is-danger" style="height:4px"></i>');
    expect(html).toContain('<i class="vitals-fight-foe" style="height:0px"></i>');
    expect(html).toContain('<span class="vitals-fight-pct is-foe">?</span>');
  });
});
