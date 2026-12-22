import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';
import { STATS_STYLES, type StatsStyle } from '../../ipc/uiConfig';
import { parseStats, type Stats } from '../../stores/gmcp/statsStore';
import { aabahranPacket } from '../../test/aabahranGmcp';
import { StatsBody } from './StatsPane';

vi.mock('@tauri-apps/api/core', () => ({ invoke: vi.fn(() => Promise.resolve()) }));
vi.mock('@tauri-apps/api/event', () => ({
  listen: vi.fn(() => Promise.resolve(() => undefined)),
}));

const STATS = parseStats(aabahranPacket('char-stats.gmcp').data) as Stats;
const draw = (style: StatsStyle, stats: Stats = STATS) =>
  renderToStaticMarkup(<StatsBody stats={stats} style={style} />);

describe('the Stats pane', () => {
  for (const style of STATS_STYLES) {
    describe(style, () => {
      it('shows every number on the score sheet', () => {
        const html = draw(style);
        for (const text of ['22', '31', '27', '−865', '−820', '−12', '+2']) {
          expect(html, text).toContain(text);
        }
        expect(html).toContain('aria-label="Luck 4 of 6"');
        expect(html).toContain('Armor');
        expect(html).toContain('Saves');
      });

      it('colors the stats, the armor and the saves as the score sheet does', () => {
        const html = draw(style);
        expect(html).toMatch(/is-up">22</);
        expect(html).toMatch(/is-down">15</);
        expect(html).toMatch(/is-danger">\+2</);
        expect(html).toMatch(/is-quiet">0</);
      });

      it('leaves out a part the game did not send', () => {
        const html = draw(style, parseStats({ str: { cur: 18, perm: 18, max: 20 } }) as Stats);
        expect(html).toContain('18');
        expect(html).not.toContain('Armor');
        expect(html).not.toContain('Saves');
        expect(html).not.toContain('Luck');
      });
    });
  }
});

describe('Rows', () => {
  it('draws a split bar for each stat, with a notch where you trained it', () => {
    const html = draw('rows');
    expect(html.match(/class="pane-stats-meter is-split"/g)).toHaveLength(5);
    expect(html).toContain('class="pane-stats-part is-trained"');
    expect(html.match(/class="pane-stats-mark"/g)).toHaveLength(5);
  });

  it('follows each value with how far spells and gear move it, or the max', () => {
    const html = draw('rows');
    // Str 22 trained to 20 with 1 past the max, Wis 15 trained to 17,
    // Int 18 as trained.
    expect(html).toMatch(/is-up">22<\/span><span class="pane-stats-row-aux">\+3</);
    expect(html).toMatch(/is-down">15<\/span><span class="pane-stats-row-aux">−2</);
    expect(html).toContain('>18</span><span class="pane-stats-row-aux">/ 20<');
  });

  it('marks what spells lower in yellow stripes and the points past the max in yellow', () => {
    const stats: Stats = {
      ...STATS,
      stats: {
        ...STATS.stats,
        str: { cur: 25, perm: 24, max: 25, over: 3 },
        wis: { cur: 18, perm: 22, max: 25, over: 0 },
      },
    };
    const html = draw('rows', stats);
    expect(html).toContain('class="pane-stats-part is-over" style="left:88.0%;width:12.0%"');
    expect(html).toContain('class="pane-stats-part is-lowered" style="left:68.2%;width:18.2%"');
  });

  it('draws saves from the center, left as they help and right as they hurt', () => {
    const html = draw('rows');
    // Saves draw against 15 at least, so Spell at −12 fills most of the
    // left half, as the mockup drew it.
    expect(html).toContain('class="pane-stats-part is-for" style="left:10.0%;width:40.0%"');
    expect(html).toContain('class="pane-stats-part is-against" style="left:50.0%;width:6.7%"');
    expect(html.match(/class="pane-stats-center"/g)).toHaveLength(5);
  });
});

describe('Readout', () => {
  it('draws each point of a stat from 3 to its max as a segment', () => {
    const html = draw('readout');
    // Str 22 of 23, trained to 20: 17 lit, 2 raised, 1 empty, and the
    // twentieth point is the tall one, then 1 past the max.
    const str = /title="Strength[^"]*"[\s\S]*?<\/li>/.exec(html)?.[0] ?? '';
    expect(str.match(/<i/g)).toHaveLength(21);
    expect(str.match(/class="is-over"/g)).toHaveLength(1);
    expect(str.match(/class="is-lit"/g)).toHaveLength(16);
    expect(str).toContain('class="is-lit is-trained"');
    expect(str.match(/class="is-raised"/g)).toHaveLength(2);
    expect(str).toContain('▲3');
    // Wis 15 trained to 17: two segments outlined as taken away.
    const wis = /title="Wisdom[^"]*"[\s\S]*?<\/li>/.exec(html)?.[0] ?? '';
    expect(wis.match(/is-lowered/g)).toHaveLength(2);
    expect(wis).toContain('▼2');
  });

  it('gives every stat bar the column count of the longest, past its max too', () => {
    // Str and Con reach 23, so 20 segments, and Con has 2 past its max.
    expect(draw('readout')).toContain('style="--segs-most:22"');
    const one = parseStats({ int: { cur: 12, perm: 12, max: 18 } }) as Stats;
    expect(draw('readout', one)).toContain('style="--segs-most:15"');
  });

  it('marks a maxed stat with a wasted point as raised by one, in every style', () => {
    const dex = parseStats({ dex: { cur: 25, perm: 25, max: 25, over: 1 } }) as Stats;
    expect(draw('readout', dex)).toMatch(/<span class="pane-stats-readout-move is-up">▲1<\/span>/);
    expect(draw('rows', dex)).toMatch(/<span class="pane-stats-row-aux">\+1<\/span>/);
    expect(draw('tiles', dex)).toContain('▲1 /25');
  });

  it('puts the points past a max after the bar in yellow, with no line under the stats', () => {
    const html = draw('readout');
    expect(html.match(/class="is-over"/g)).toHaveLength(3);
    expect(html).not.toContain('readout-note');
    expect(html).not.toContain('maxed');
  });

  it('draws armor as ten segments for the share of each hit it takes off', () => {
    const html = draw('readout');
    expect(html.match(/class="pane-stats-segs is-share is-soak"/g)).toHaveLength(4);
    expect(html).toContain('Takes off');
    expect(html).toContain('Vs hit');
    expect(html).toContain('<span class="pane-stats-readout-pct">41%</span>');
    expect(html).toContain('<span class="pane-stats-readout-hit">−460</span>');
  });
});

describe('Rows, as the mockup drew it', () => {
  it('puts the stats under a caption and the luck as pips with its value', () => {
    const html = draw('rows');
    expect(html).toContain('<h3 class="pane-stats-caption">Attributes</h3>');
    expect(html).toContain('class="pane-stats-luck is-pips"');
    expect(html).toContain(
      '<span class="pane-stats-row-value">4</span><span class="pane-stats-row-aux">of 6</span>',
    );
  });

  it('leaves the pointer text off while every number shows, but on armor', () => {
    const html = draw('rows');
    expect(html.match(/title=/g)).toHaveLength(4);
    expect(html).toContain(
      'title="Slash −865. It takes off 41% of each hit, and −460 of it counts against being hit."',
    );
  });

  it('draws armor as the share of each hit it takes off, with the half notch', () => {
    const html = draw('rows');
    expect(html).toContain('style="width:41%"');
    expect(html.match(/class="pane-stats-mark is-half" style="left:28%"/g)).toHaveLength(4);
    expect(html).toContain('<span class="pane-stats-row-aux">41%</span>');
  });
});

describe('Tiles', () => {
  it('puts each stat in a tile with a line and armor in a ring', () => {
    const html = draw('tiles');
    expect(html.match(/class="pane-stats-line"/g)).toHaveLength(5);
    expect(html).toContain('▲3 /23');
    expect(html).toContain('style="--pct:41%"');
    expect(html).toContain('<span class="pane-stats-ring-text">41%</span>');
    expect(html).toContain('−460 vs hit');
    // Con 23 of 23 trained to 21, with 2 more past the max, reads as
    // raised by 4.
    expect(html).toContain('▲4 /23');
    expect(html).not.toContain('maxed');
    expect(html).toContain('class="pane-stats-luck is-diamonds"');
    expect(html).toContain('<i class="is-lit">◆</i>');
  });
});
