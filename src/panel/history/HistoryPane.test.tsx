import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';
import {
  EMPTY_HISTORY,
  HISTORY_SPAN_MS,
  withHealth,
  withOpponent,
  type History,
} from '../../stores/gmcp/historyStore';
import type { PaneLeaf } from '../paneLayout';
import { PaneLeafContext } from '../paneActions';
import { HistoryView } from './HistoryPane';
import { fightBands, historyPaths, historyX } from './historyView';

vi.mock('@tauri-apps/api/core', () => ({ invoke: vi.fn(() => Promise.resolve()) }));
vi.mock('@tauri-apps/api/event', () => ({
  emit: vi.fn(() => Promise.resolve()),
  listen: vi.fn(() => Promise.resolve(() => undefined)),
}));

const LEAF: PaneLeaf = { id: 'history-1', pane: 'history', weight: 1, props: {} };
const NOW = 1_800_000_000_000;
const MIN = 60_000;

function draw(history: History, now = NOW): string {
  return renderToStaticMarkup(
    <PaneLeafContext.Provider value={LEAF}>
      <HistoryView history={history} now={now} />
    </PaneLeafContext.Provider>,
  );
}

describe('the history store', () => {
  it('keeps the lowest health of each five seconds', () => {
    let h = withHealth(EMPTY_HISTORY, 90, NOW);
    h = withHealth(h, 70, NOW + 1000);
    h = withHealth(h, 85, NOW + 2000);
    expect(h.points).toEqual([{ at: NOW, hp: 70 }]);
    h = withHealth(h, 85, NOW + 5000);
    expect(h.points).toHaveLength(2);
  });

  it('lets go of what is older than half an hour', () => {
    let h = withHealth(EMPTY_HISTORY, 90, NOW);
    h = withOpponent(h, 'a hill troll', NOW);
    h = withOpponent(h, null, NOW + 10_000);
    h = withHealth(h, 80, NOW + HISTORY_SPAN_MS + 60_000);
    expect(h.points).toEqual([{ at: NOW + HISTORY_SPAN_MS + 60_000, hp: 80 }]);
    expect(h.fights).toEqual([]);
  });

  it('starts a fight with an opponent and ends it when none shows or another comes', () => {
    let h = withOpponent(EMPTY_HISTORY, 'a hill troll', NOW);
    expect(withOpponent(h, 'a hill troll', NOW + 1000)).toBe(h);
    h = withOpponent(h, 'a cave bear', NOW + 4000);
    h = withOpponent(h, null, NOW + 9000);
    expect(h.fights).toEqual([
      { name: 'a hill troll', start: NOW, end: NOW + 4000 },
      { name: 'a cave bear', start: NOW + 4000, end: NOW + 9000 },
    ]);
    expect(withOpponent(h, null, NOW + 10_000)).toBe(h);
  });
});

describe('the History chart', () => {
  it('puts half an hour ago at the left edge and now at the right', () => {
    expect(historyX(NOW - HISTORY_SPAN_MS, NOW)).toBe(0);
    expect(historyX(NOW - HISTORY_SPAN_MS / 2, NOW)).toBe(500);
    expect(historyX(NOW, NOW)).toBe(1000);
  });

  it('holds the last health to now and breaks the line across a long gap', () => {
    const points = [
      { at: NOW - 20 * MIN, hp: 100 },
      { at: NOW - 19 * MIN, hp: 60 },
      { at: NOW - 3 * MIN, hp: 80 },
      { at: NOW - 1 * MIN, hp: 90 },
    ];
    const paths = historyPaths(points, NOW);
    expect(paths.line.match(/M/g)).toHaveLength(2);
    expect(paths.line.endsWith('L1000 10')).toBe(true);
    expect(paths.now).toEqual({ x: 1000, y: 10 });
    expect(historyPaths([{ at: NOW - 10 * MIN, hp: 50 }], NOW).now).toBeNull();
  });

  it('shades each fight in view and leaves out one that ended before it', () => {
    const bands = fightBands(
      [
        { name: 'a wolf', start: NOW - 40 * MIN, end: NOW - 35 * MIN },
        { name: 'a hill troll', start: NOW - 15 * MIN, end: NOW - 12 * MIN },
        { name: 'a cave bear', start: NOW - 3 * MIN, end: null },
      ],
      NOW,
    );
    expect(bands).toEqual([
      { key: `${NOW - 15 * MIN}`, name: 'a hill troll', left: 50, width: 10 },
      { key: `${NOW - 3 * MIN}`, name: 'a cave bear', left: 90, width: 10 },
    ]);
  });
});

describe('HistoryView', () => {
  it('says what it shows before any health comes', () => {
    expect(draw(EMPTY_HISTORY)).toContain('Your health shows here as you play.');
  });

  it('draws the line, the dither and each fight, and says when you fight', () => {
    let h = withHealth(EMPTY_HISTORY, 100, NOW - 4 * MIN);
    h = withOpponent(h, 'a hill troll', NOW - 2 * MIN);
    h = withHealth(h, 40, NOW - MIN);
    const html = draw(h);
    expect(html).toContain('class="history-line"');
    expect(html).toContain('class="history-dither"');
    expect(html).toContain('title="Fight with a hill troll"');
    expect(html).toContain('<span class="pane-meta pane-meta-danger">in a fight</span>');
    expect(html).toContain('aria-label="Your health over the last half hour, with 1 fight"');
  });
});
