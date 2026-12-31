import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';
import { normalizeUiConfig, type UiConfig } from '../../ipc/uiConfig';
import { SETTINGS_ROWS } from '../settingsSearch';
import { AffectsSection } from './LayoutPage';

// LayoutPage's stores reach the Tauri bridge. AffectsSection, under
// test, draws from the config it is handed and never calls it.
vi.mock('@tauri-apps/api/core', () => ({ invoke: vi.fn(() => Promise.resolve()) }));
vi.mock('@tauri-apps/api/event', () => ({
  emit: vi.fn(() => Promise.resolve()),
  listen: vi.fn(() => Promise.resolve(() => undefined)),
}));

const config = (patch: Partial<UiConfig> = {}): UiConfig => ({
  ...normalizeUiConfig({
    theme: 'nord',
    auto_update: false,
    font_family: 'Menlo',
    font_size: 14,
    tracked_affects: [],
    enabled_presets: [],
  }),
  ...patch,
});

function drawAffects(patch: Partial<UiConfig> = {}): string {
  return renderToStaticMarkup(<AffectsSection config={config(patch)} update={() => undefined} />);
}

/** Each segment of each row as `name pressed disabled`, in order. */
const segments = (html: string) =>
  [...html.matchAll(/<button type="button" class="st-seg-item"([^>]*)>(.*?)<\/button>/g)].map(
    ([, attrs, inner]) => {
      const name = /aria-label="([^"]*)"/.exec(attrs)?.[1] ?? inner;
      const on = attrs.includes('aria-pressed="true"') ? ' pressed' : '';
      const off = attrs.includes('disabled') ? ' disabled' : '';
      return `${name}${on}${off}`;
    },
  );

/** Each option of the Style select as `label selected`, in order. */
const styles = (html: string) =>
  [...html.matchAll(/<option value="([^"]*)"( selected="")?>([^<]*)<\/option>/g)].map(
    ([, , selected, label]) => `${label}${selected ? ' selected' : ''}`,
  );

describe('AffectsSection', () => {
  it('draws Style and Marker, Timers first and the dot by default', () => {
    const html = drawAffects();
    const labels = [...html.matchAll(/class="st-row-label"[^>]*>([^<]*)</g)].map((m) => m[1]);
    expect(labels).toEqual([
      'Style',
      'Marker',
      'Color the affects to cast again',
      'Low at',
      'Very low at',
    ]);
    expect(html).toMatch(/<h2[^>]*>Affects<\/h2>/);
    expect(html).toContain(
      'Timers first keeps your slots. Countdown sorts by the hours left. Grouped chips puts what to cast again first. Draining chips colors only the hours that are left.',
    );
    expect(html).toContain(
      'It is next to each affect you track. Its color shows if the affect is up, low or missing.',
    );
    // Six styles do not fit as segments beside the words, so they sit
    // in a select.
    expect(styles(html)).toEqual([
      'Timers first selected',
      'Countdown',
      'Grouped chips',
      'Draining chips',
      'Dashes',
      'Dotted tails',
    ]);
    expect(segments(html)).toEqual(['Dot pressed', 'Square', 'Plus and minus', 'None']);
    expect(html).toContain(
      'A missing affect has a red background. An affect that is almost gone has a yellow or red background.',
    );
    expect(html).not.toMatch(/role="switch"[^>]*checked/);
  });

  it('shows the tint at its saved value, and quiet while Grouped chips are chosen', () => {
    const on = drawAffects({ affects_tint: true });
    expect(on).toMatch(/<input[^>]*checked=""[^>]*role="switch"|role="switch"[^>]*checked/);
    expect(on).not.toMatch(/role="switch"[^>]*disabled|disabled=""[^>]*role="switch"/);
    // Chips mark what to recast on their own, and the toggle keeps the
    // value your other styles use.
    const chips = drawAffects({ affects_style: 'chips', affects_tint: false });
    expect(chips).toContain('Grouped chips always mark what to cast again.');
    expect(chips).toMatch(/<input disabled=""[^>]*role="switch"/);
    expect(chips).not.toMatch(/<input[^>]*checked=""[^>]*role="switch"|role="switch"[^>]*checked/);
    // Draining chips the same way.
    const drain = drawAffects({ affects_style: 'chips_drain', affects_tint: true });
    expect(drain).toContain('Draining chips always mark what to cast again.');
    expect(drain).toMatch(/<input[^>]*disabled=""[^>]*role="switch"/);
  });

  it('draws each marker as the pane draws it, the mark you have and the one you miss', () => {
    const html = drawAffects();
    for (const marker of ['dot', 'square', 'plus_minus']) {
      expect(html).toContain(
        `<span class="st-marker" data-affects-marker="${marker}" aria-hidden="true"><span class="pane-affect-mark is-up"></span><span class="pane-affect-mark is-missing"></span></span>`,
      );
    }
    expect(html).not.toContain('data-affects-marker="none"');
  });

  it('keeps your marker but quiets the row while Grouped chips are chosen', () => {
    const html = drawAffects({ affects_style: 'chips', affects_marker: 'square' });
    expect(styles(html)).toContain('Grouped chips selected');
    expect(segments(html)).toEqual([
      'Dot disabled',
      'Square pressed disabled',
      'Plus and minus disabled',
      'None disabled',
    ]);
    expect(html).toContain('Grouped chips show the state on each chip, so they show no marker.');
    const drain = drawAffects({ affects_style: 'chips_drain', affects_marker: 'square' });
    expect(styles(drain)).toContain('Draining chips selected');
    expect(segments(drain)).toEqual([
      'Dot disabled',
      'Square pressed disabled',
      'Plus and minus disabled',
      'None disabled',
    ]);
    expect(drain).toContain('Draining chips show the state on each chip, so they show no marker.');
  });

  it('shows the saved style and marker', () => {
    const html = drawAffects({ affects_style: 'countdown', affects_marker: 'none' });
    expect(styles(html)).toContain('Countdown selected');
    expect(segments(html)).toContain('None pressed');
  });

  /** Each number field as its value and the unit a screen reader
   *  hears, in order. */
  const hours = (html: string) =>
    [
      ...html.matchAll(
        /<span class="st-number"[^>]*><input[^>]*value="([^"]*)"[^>]*>.*?<span id="[^"]*" hidden="">([^<]*)<\/span><\/span>/g,
      ),
    ].map(([, value, unit]) => `${value} ${unit}`);

  it('shows when affects warn and turn red, two and one hours by default', () => {
    const html = drawAffects();
    expect(hours(html)).toEqual(['2 hours', '1 hours']);
    expect(html).toContain(
      'At this many hours or fewer, the hours of an affect turn yellow. An affect you track then counts as low.',
    );
    expect(html).toContain(
      'At this many hours or fewer, the hours turn bold red. The affects bar of the game turns red at 1.',
    );
    expect(
      hours(drawAffects({ affects_running_out_hours: 5, affects_almost_gone_hours: 2 })),
    ).toEqual(['5 hours', '2 hours']);
    // The hours apply to every style, so the rows never go quiet.
    const chips = drawAffects({ affects_style: 'chips_drain' });
    const rowsFrom = chips.slice(chips.indexOf('data-st-anchor="affects-running-out"'));
    expect(rowsFrom).toContain('data-st-anchor="affects-almost-gone"');
    expect(rowsFrom).not.toContain('disabled');
    expect(hours(chips)).toEqual(['2 hours', '1 hours']);
  });

  it('keeps almost gone at or under running out, running out winning as the backend does', () => {
    type Field = { props: { min: number; max: number; onChange: (n: number) => void } };
    const fields = (runningOut: number, almostGone: number) => {
      const update = vi.fn();
      const element = AffectsSection({
        config: config({
          affects_running_out_hours: runningOut,
          affects_almost_gone_hours: almostGone,
        }),
        update,
      });
      const rows = (element.props as { children: { props: { children: unknown } }[] }).children;
      return {
        update,
        runningOut: rows[3].props.children as Field,
        almostGone: rows[4].props.children as Field,
      };
    };
    const { update, runningOut, almostGone } = fields(5, 2);
    // Running out takes any hours. Almost gone stops at running out.
    expect([runningOut.props.min, runningOut.props.max]).toEqual([0, 99]);
    expect([almostGone.props.min, almostGone.props.max]).toEqual([0, 5]);
    runningOut.props.onChange(7);
    expect(update).toHaveBeenLastCalledWith({ affects_running_out_hours: 7 });
    // Down to almost gone, almost gone stays.
    runningOut.props.onChange(2);
    expect(update).toHaveBeenLastCalledWith({ affects_running_out_hours: 2 });
    // Under almost gone, running out takes almost gone down with it.
    runningOut.props.onChange(1);
    expect(update).toHaveBeenLastCalledWith({
      affects_running_out_hours: 1,
      affects_almost_gone_hours: 1,
    });
    almostGone.props.onChange(0);
    expect(update).toHaveBeenLastCalledWith({ affects_almost_gone_hours: 0 });
    // At the defaults, 0 in Running out saves 0 for both, and no
    // longer snaps back up to 1.
    const defaults = fields(2, 1);
    expect(defaults.runningOut.props.min).toBe(0);
    defaults.runningOut.props.onChange(0);
    expect(defaults.update).toHaveBeenLastCalledWith({
      affects_running_out_hours: 0,
      affects_almost_gone_hours: 0,
    });
  });

  it('renders every search anchor Panes, Affects lists', () => {
    const html = drawAffects();
    const anchors = SETTINGS_ROWS.filter(
      (r) => r.target.group === 'panes' && r.target.section === 'affects',
    ).map((r) => r.target.anchor);
    expect(anchors).toEqual([
      'affects-style',
      'affects-marker',
      'affects-tint',
      'affects-running-out',
      'affects-almost-gone',
    ]);
    for (const anchor of anchors) {
      expect(html).toContain(`data-st-anchor="${anchor}"`);
    }
    expect(html).toContain('data-st-anchor="affects"');
  });
});
