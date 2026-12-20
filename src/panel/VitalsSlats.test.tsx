import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { VitalsSlats } from './VitalsSlats';
import type { ShownVital } from './vitalsView';

const row = (key: ShownVital['key'], current: number, max: number): ShownVital => ({
  key,
  current,
  max,
  value: `${current} / ${max}`,
  widest: `${max} / ${max}`,
  pct: (current * 100) / max,
  tone: 'quiet',
});

const draw = (combat: Parameters<typeof VitalsSlats>[0]['combat'] = null) =>
  renderToStaticMarkup(
    <VitalsSlats
      rows={[row('hp', 620, 1240), row('mana', 950, 950)]}
      waiting={false}
      combat={combat}
      place="top"
      inks={{}}
      hits={{}}
      values="current-max"
    />,
  );

describe('Slats', () => {
  it('stands each vital as a column, its value over it and its name under it', () => {
    const html = draw();
    expect(html.match(/class="vitals-slats"/g)).toHaveLength(2);
    expect(html).toContain('<span class="vitals-slats-value">620</span>');
    expect(html).toContain('<span class="vitals-slats-label">Health</span>');
    expect(html.match(/vitals-slat is-lit/g)).toHaveLength(9 + 18);
  });

  it('sets the cap on the slat of the value while nothing hit', () => {
    expect(draw()).toContain('class="vitals-slats-cap" style="bottom:24px"');
  });

  it('gives your opponent a column at the end, its health as a percent', () => {
    const html = draw({
      name: 'a Blackwatch guard',
      hp_pct: 64,
      condition: null,
      hidden: false,
      tank: null,
    });
    expect(html.match(/class="vitals-slats"/g)).toHaveLength(3);
    expect(html).toContain('a Blackwatch guard');
    expect(html.indexOf('Mana')).toBeLessThan(html.indexOf('a Blackwatch guard'));
  });
});
