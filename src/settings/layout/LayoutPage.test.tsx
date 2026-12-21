import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';
import { normalizeUiConfig, type UiConfig } from '../../ipc/uiConfig';
import { SETTINGS_ROWS } from '../settingsSearch';
import { AffectsSection, VitalsSection } from './LayoutPage';

// LayoutPage's stores reach the Tauri bridge. VitalsSection, under
// test, draws from the config it is handed and never calls it.
vi.mock('@tauri-apps/api/core', () => ({ invoke: vi.fn(() => Promise.resolve()) }));
vi.mock('@tauri-apps/api/event', () => ({
  emit: vi.fn(() => Promise.resolve()),
  listen: vi.fn(() => Promise.resolve(() => undefined)),
}));
// The gallery reads the window's stores and has tests of its own
// (VitalsGallery.test.tsx). Here it stands in as its anchor.
vi.mock('./VitalsGallery', () => ({
  VitalsGallery: () => <fieldset data-st-anchor="style" />,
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

function draw(patch: Partial<UiConfig> = {}): string {
  return renderToStaticMarkup(<VitalsSection config={config(patch)} update={() => undefined} />);
}

/** The pressed segment labels, in order. */
const pressed = (html: string) =>
  [...html.matchAll(/aria-pressed="true"[^>]*>([^<]*)</g)].map((m) => m[1]);

/** Whether each switch is on, in order. */
const switches = (html: string) =>
  [...html.matchAll(/<input[^>]*role="switch"[^>]*>/g)].map((m) => m[0].includes('checked=""'));

describe('VitalsSection', () => {
  it('draws the gallery, then Show your vitals in and the pinned switch', () => {
    const html = draw();
    expect(html.indexOf('data-st-anchor="style"')).toBeLessThan(html.indexOf('st-row-label'));
    const labels = [...html.matchAll(/class="st-row-label"[^>]*>([^<]*)</g)].map((m) => m[1]);
    expect(labels).toEqual(['Show your vitals in', 'Hide vitals while your prompt is pinned']);
    expect(html).not.toContain('Density');
    expect(html).toContain(
      'Status line moves them under the terminal, in the style of the status line. The panes then use the room of the footer.',
    );
    expect(html).toContain(
      'The panes use their room, and your opponent keeps its row in a fight. Turn this off if your prompt does not show your vitals.',
    );
    // Values, Meter and the warning sit under What shows.
    expect(html).not.toContain('Current does not show the maximum.');
  });

  it('says under Text that only the rows reading your fight stay while your prompt is pinned', () => {
    const html = draw({ vitals_style: 'text' });
    expect(html).toContain(
      'While your prompt is pinned, only the rows of your text that show your fight stay, and the panes use the rest. Turn this off if your prompt does not show your vitals.',
    );
  });

  it('presses the defaults, the panel you had before these rows', () => {
    const html = draw();
    expect(pressed(html)).toEqual(['Panel']);
    // Hiding the vitals under a pinned prompt starts on, as the
    // recommended choice you can turn off.
    expect(switches(html)).toEqual([true]);
  });

  it('shows the saved choices', () => {
    const html = draw({ vitals_place: 'status', vitals_hide_when_pinned: false });
    expect(pressed(html)).toEqual(['Status line']);
    expect(switches(html)).toEqual([false]);
  });

  it('saves the place and the pinned switch alone', () => {
    const update = vi.fn();
    const element = VitalsSection({ config: config(), update });
    // The Style section with the gallery comes first, then Where with
    // Show your vitals in and the switch.
    const sections = (element.props as { children: { props: { children: unknown } }[] }).children;
    const rows = sections[1].props.children as { props: { children: unknown } }[];
    const place = rows[0].props.children as { props: { onChange: (place: string) => void } };
    place.props.onChange('status');
    expect(update).toHaveBeenLastCalledWith({ vitals_place: 'status' });
    // The status line style row, absent while your vitals sit in the
    // panel, comes before the switch.
    expect(rows[1]).toBe(false);
    const toggle = rows[2].props.children as { props: { onChange: (on: boolean) => void } };
    toggle.props.onChange(false);
    expect(update).toHaveBeenLastCalledWith({ vitals_hide_when_pinned: false });
  });

  it('carries Classic and Inset to the status line when your vitals move there', () => {
    const update = vi.fn();
    type PlaceRow = { props: { children: { props: { onChange: (place: string) => void } } } };
    const rowsOf = (patch: Partial<UiConfig>) =>
      (
        VitalsSection({ config: config(patch), update }).props as {
          children: { props: { children: PlaceRow[] } }[];
        }
      ).children[1].props.children;
    rowsOf({ vitals_style: 'inset' })[0].props.children.props.onChange('status');
    expect(update).toHaveBeenLastCalledWith({ vitals_place: 'status', status_style: 'inset' });
    rowsOf({ vitals_style: 'gauges' })[0].props.children.props.onChange('status');
    expect(update).toHaveBeenLastCalledWith({ vitals_place: 'status' });
  });

  it('shows the status line style while your vitals sit in the status line', () => {
    const html = draw({ vitals_place: 'status', status_style: 'classic' });
    const labels = [...html.matchAll(/class="st-row-label"[^>]*>([^<]*)</g)].map((m) => m[1]);
    expect(labels).toEqual([
      'Show your vitals in',
      'Status line style',
      'Hide vitals while your prompt is pinned',
    ]);
    expect(html).toContain('When you pick Classic or Inset in the gallery, this changes too.');
  });

  it('renders every search anchor the Vitals page lists outside What shows and Color', () => {
    const html = draw();
    const anchors = SETTINGS_ROWS.filter(
      (r) =>
        r.target.group === 'vitals' &&
        (r.target.section === undefined || r.target.section === 'where'),
    ).map((r) => r.target.anchor);
    expect(anchors).toEqual(['style', 'place', 'hide-pinned']);
    for (const anchor of anchors) {
      expect(html).toContain(`data-st-anchor="${anchor}"`);
    }
  });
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
