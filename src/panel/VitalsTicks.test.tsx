import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { DashBar, TickBar } from './VitalsTicks';

describe('the Ticks mark', () => {
  it('draws the floor of ticks before it is measured, lit to the value', () => {
    const html = renderToStaticMarkup(<TickBar pct={50} hit={undefined} />);
    expect(html.match(/vitals-tick /g)).toHaveLength(8);
    expect(html.match(/is-lit/g)).toHaveLength(4);
    expect(html.match(/is-now/g)).toHaveLength(1);
    expect(html).toContain('--tick-a:1.00');
  });

  it('draws the part a hit took pale until the drain starts', () => {
    const hit = { fill: 25, ghost: 75, draining: false, peak: null };
    const html = renderToStaticMarkup(<TickBar pct={25} hit={hit} />);
    expect(html.match(/is-gone/g)).toHaveLength(4);
    const draining = renderToStaticMarkup(<TickBar pct={25} hit={{ ...hit, draining: true }} />);
    expect(draining).not.toContain('is-gone');
  });
});

describe('the Dashes mark', () => {
  it('fills whole dashes and the last one part of the way', () => {
    const html = renderToStaticMarkup(<DashBar pct={52} hit={undefined} />);
    expect(html.match(/vitals-dash[ "]/g)).toHaveLength(18);
    expect(html.match(/is-lit/g)).toHaveLength(9);
    expect(html).toContain('is-part');
    expect(html).toContain('--dash-fill:36%');
  });

  it('runs your opponent across the footer in 36', () => {
    const html = renderToStaticMarkup(<DashBar pct={100} hit={undefined} foe />);
    expect(html.match(/is-lit/g)).toHaveLength(36);
  });
});
