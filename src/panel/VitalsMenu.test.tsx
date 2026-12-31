import { invoke } from '@tauri-apps/api/core';
import { emit } from '@tauri-apps/api/event';
import { isValidElement, type ReactNode } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { STATUS_STYLE_CHANGED, VITALS_OPTIONS_CHANGED } from '../ipc/events';
import { DEFAULT_VITALS_OPTIONS, VITALS_STYLES, type VitalsOptions } from '../ipc/uiConfigVitals';
import { openSettingsTab } from '../lib/settingsLink';
import { getStatusStyle } from '../stores/config/statusStyleStore';
import { pushToast } from '../stores/toasts';
import { VitalsChoiceItems, VitalsMenu } from './VitalsMenu';
import {
  pickVitalsDesign,
  pickVitalsValues,
  vitalsDesignFamilies,
  vitalsValuesChoices,
} from './vitalsPicks';

vi.mock('@tauri-apps/api/core', () => ({ invoke: vi.fn(() => Promise.resolve()) }));
vi.mock('@tauri-apps/api/event', () => ({
  emit: vi.fn(() => Promise.resolve()),
  listen: vi.fn(() => Promise.resolve(() => undefined)),
}));
vi.mock('../lib/settingsLink', () => ({ openSettingsTab: vi.fn() }));
vi.mock('./paneActions', () => ({ returnToCommandLine: vi.fn() }));
// The menu draws in place, with no page to portal into, and each row
// it draws lands in `drawn` with what it does.
interface Row {
  children: ReactNode;
  disabled?: boolean;
  trailing?: ReactNode;
  onSelect?: () => void;
}
const drawn = vi.hoisted(() => ({ rows: [] as Row[] }));
vi.mock('../ui/MenuSurface', async (actual) => ({
  ...(await actual<typeof import('../ui/MenuSurface')>()),
  MenuSurface: ({ label, children }: { label: string; children: ReactNode }) => (
    <menu aria-label={label}>{children}</menu>
  ),
  MenuItem: (row: Row) => {
    drawn.rows.push(row);
    return <li>{row.children}</li>;
  },
}));
const front = vi.hoisted(() => ({ profile: 'default' }));
vi.mock('../stores/session/sessionsStore', async (actual) => ({
  ...(await actual<typeof import('../stores/session/sessionsStore')>()),
  profileInFront: () => front.profile,
}));
vi.mock('../stores/toasts', () => ({ pushToast: vi.fn() }));
// The options the menu reads, the defaults unless a test picks others.
const shown = vi.hoisted(() => ({ options: null as VitalsOptions | null }));
vi.mock('../stores/config/vitalsOptionsStore', async () => {
  const { DEFAULT_VITALS_OPTIONS: defaults } = await import('../ipc/uiConfigVitals');
  const get = () => shown.options ?? defaults;
  return { useVitalsOptions: get, getVitalsOptions: get };
});

beforeEach(() => {
  shown.options = null;
  front.profile = 'default';
  drawn.rows = [];
  vi.mocked(pushToast).mockClear();
  vi.mocked(invoke).mockClear();
  vi.mocked(emit).mockClear();
  vi.mocked(openSettingsTab).mockClear();
});

/** The rows `node` draws. */
function rowsOf(node: ReactNode): Row[] {
  drawn.rows = [];
  renderToStaticMarkup(<>{node}</>);
  return drawn.rows;
}

/** The menu's rows for `options`. */
const menuRows = (options: VitalsOptions) => {
  shown.options = options;
  return rowsOf(<VitalsMenu x={10} y={10} onClose={() => {}} />);
};

/** Each row's text, `(off)` after a disabled one. */
const labels = (rows: Row[]) =>
  rows.map((row) => `${String(row.children)}${row.disabled ? ' (off)' : ''}`);

/** A submenu's rows for `options`, picking with `pick`. */
const designRows = (options: VitalsOptions, done = () => {}) =>
  rowsOf(
    <VitalsChoiceItems
      choices={vitalsDesignFamilies(options).flat()}
      pick={pickVitalsDesign}
      done={done}
    />,
  );

describe('vitals menu', () => {
  it('offers Design, Number, Opponent, Edit vitals and the settings', () => {
    expect(labels(menuRows(DEFAULT_VITALS_OPTIONS))).toEqual([
      'Design',
      'Number',
      'Opponent',
      'Edit vitals…',
      'Vitals settings…',
    ]);
  });

  it('opens Vitals settings in Settings', () => {
    menuRows(DEFAULT_VITALS_OPTIONS)
      .find((row) => row.children === 'Vitals settings…')
      ?.onSelect?.();
    expect(openSettingsTab).toHaveBeenCalledWith('vitals');
  });

  it('opens the editor of your text with any style', () => {
    for (const style of ['ticks', 'gauges', 'text'] as const) {
      vi.mocked(invoke).mockClear();
      const rows = menuRows({ ...DEFAULT_VITALS_OPTIONS, style });
      rows.find((row) => row.children === 'Edit vitals…')?.onSelect?.();
      expect(invoke).toHaveBeenCalledWith('open_vitals_text_window');
    }
    expect(openSettingsTab).not.toHaveBeenCalled();
  });

  it('makes Number go quiet under Text', () => {
    const rows = menuRows({ ...DEFAULT_VITALS_OPTIONS, style: 'text' });
    expect(labels(rows)).toEqual([
      'Design',
      'Number (off)',
      'Opponent (off)',
      'Edit vitals…',
      'Vitals settings…',
    ]);
  });

  it('sets the twelve designs apart by family, as Settings lists them', () => {
    const families = vitalsDesignFamilies(DEFAULT_VITALS_OPTIONS).map((family) =>
      family.map((choice) => choice.label),
    );
    expect(families).toEqual([
      ['Health first', 'Full bars', 'One chart'],
      ['Rows', 'Gauges', 'One line', 'Ledger', 'Classic', 'Inset'],
      ['Dials', 'Rings'],
      ['Text'],
    ]);
    // Each one is a style Vosh draws. A style with no design here, such
    // as Orbs, is a meter you pick for a vital.
    for (const choice of vitalsDesignFamilies(DEFAULT_VITALS_OPTIONS).flat()) {
      expect(VITALS_STYLES).toContain(choice.value);
    }
  });

  it('checks your design and the form of your numbers', () => {
    const options: VitalsOptions = {
      ...DEFAULT_VITALS_OPTIONS,
      style: 'gauges',
      values: 'percent',
    };
    const rows = designRows(options);
    expect(rows.filter((row) => isValidElement(row.trailing)).map((row) => row.children)).toEqual([
      'Gauges',
    ]);
    const values = vitalsValuesChoices(options);
    expect(values.map((c) => c.label)).toEqual(['Current and max', 'Current', 'Percent']);
    expect(values.filter((c) => c.checked).map((c) => c.value)).toEqual(['percent']);
  });

  it('saves a pick alone, then sends one broadcast', async () => {
    const done = vi.fn();
    designRows(DEFAULT_VITALS_OPTIONS, done)
      .find((row) => row.children === 'Dials')
      ?.onSelect?.();
    await vi.waitFor(() => expect(emit).toHaveBeenCalledTimes(1));
    expect(done).toHaveBeenCalledTimes(1);
    expect(invoke).toHaveBeenCalledTimes(1);
    expect(invoke).toHaveBeenCalledWith('ui_set_fields', {
      fields: [{ field: 'vitals_style', value: 'dials' }],
      profile: null,
    });
    expect(emit).toHaveBeenCalledWith(VITALS_OPTIONS_CHANGED, {
      ...DEFAULT_VITALS_OPTIONS,
      style: 'dials',
    });
  });

  it('sets the status line style too when Classic or Inset is picked there', async () => {
    shown.options = { ...DEFAULT_VITALS_OPTIONS, place: 'status' };
    await pickVitalsDesign('classic');
    expect(invoke).toHaveBeenCalledWith('ui_set_fields', {
      fields: [
        { field: 'vitals_style', value: 'classic' },
        { field: 'status_style', value: 'classic' },
      ],
      profile: null,
    });
    expect(emit).toHaveBeenCalledWith(STATUS_STYLE_CHANGED, 'classic');
  });

  it('puts Rows back in the density and clears the style', async () => {
    shown.options = { ...DEFAULT_VITALS_OPTIONS, style: 'ledger' };
    await pickVitalsDesign('rows');
    expect(invoke).toHaveBeenCalledWith('ui_set_fields', {
      fields: [
        { field: 'vitals_density', value: 'rows' },
        { field: 'vitals_style', value: null },
      ],
      profile: null,
    });
    expect(emit).toHaveBeenCalledWith(VITALS_OPTIONS_CHANGED, {
      ...DEFAULT_VITALS_OPTIONS,
      style: 'rows',
    });
  });

  it('saves the form of your numbers the same way', async () => {
    await pickVitalsValues('current');
    expect(invoke).toHaveBeenCalledTimes(1);
    expect(invoke).toHaveBeenCalledWith('ui_set_fields', {
      fields: [{ field: 'vitals_values', value: 'current' }],
      profile: null,
    });
    expect(emit).toHaveBeenCalledTimes(1);
    expect(emit).toHaveBeenCalledWith(VITALS_OPTIONS_CHANGED, {
      ...DEFAULT_VITALS_OPTIONS,
      values: 'current',
    });
  });

  it('drops the number of your own on one vital, so all of them change', async () => {
    const each = { hp: { values: 'percent', meter: 'orb' } } as const;
    shown.options = { ...DEFAULT_VITALS_OPTIONS, each };
    await pickVitalsValues('current');
    expect(invoke).toHaveBeenCalledWith('ui_set_fields', {
      fields: [
        { field: 'vitals_values', value: 'current' },
        { field: 'vitals_each', value: { hp: { meter: 'orb' } } },
      ],
      profile: null,
    });
  });
});

describe('a design over vitals you changed', () => {
  const each = { hp: { meter: 'orb', warn: 50 }, mana: { size: 'large' } } as const;

  /** The fields of the last save, by name. */
  const saved = () => {
    const [, args] = vi.mocked(invoke).mock.lastCall ?? [];
    const { fields } = args as { fields: { field: string; value: unknown }[] };
    return Object.fromEntries(fields.map(({ field, value }) => [field, value]));
  };
  const undo = () => vi.mocked(pushToast).mock.lastCall?.[0].action?.run();

  it('replaces them, keeps your limits, and Undo brings them back', async () => {
    shown.options = { ...DEFAULT_VITALS_OPTIONS, style: 'gauges', each };
    await pickVitalsDesign('dials');
    expect(saved()).toEqual({ vitals_style: 'dials', vitals_each: { hp: { warn: 50 } } });
    expect(vi.mocked(pushToast).mock.lastCall?.[0].message).toBe('Dials changed all your vitals.');
    undo();
    await vi.waitFor(() => expect(emit).toHaveBeenCalledTimes(2));
    expect(saved()).toEqual({ vitals_style: 'gauges', vitals_each: each });
  });

  it('puts the status line style back too', async () => {
    shown.options = { ...DEFAULT_VITALS_OPTIONS, style: 'gauges', place: 'status', each };
    await pickVitalsDesign('classic');
    expect(saved().status_style).toBe('classic');
    undo();
    await vi.waitFor(() => expect(saved().vitals_style).toBe('gauges'));
    expect(saved().status_style).toBe(getStatusStyle());
  });

  it('leaves another profile alone once you change to it', async () => {
    shown.options = { ...DEFAULT_VITALS_OPTIONS, style: 'gauges', each };
    await pickVitalsDesign('dials');
    vi.mocked(invoke).mockClear();
    front.profile = 'ilsabet';
    undo();
    expect(invoke).not.toHaveBeenCalled();
  });

  it('says nothing when it replaces nothing', async () => {
    shown.options = { ...DEFAULT_VITALS_OPTIONS, each: { hp: { warn: 50 } } };
    await pickVitalsDesign('dials');
    expect(saved()).toEqual({ vitals_style: 'dials' });
    expect(pushToast).not.toHaveBeenCalled();
  });
});
