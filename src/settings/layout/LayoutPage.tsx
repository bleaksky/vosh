import { useEffect, useState } from 'react';
import { AFFECTS_MARKER_LABELS, AFFECTS_STYLE_LABELS } from '../../panel/affects/affectsDisplay';
import APP_SHORTCUTS from '../../lib/appShortcuts.json';
import { PANEL_WIDTH_MAX, panelWidthFloor } from '../../panel/paneLayout';
import { showVitalsPane } from '../../panel/paneActions';
import { statusFollows } from '../../panel/vitalsView';
import { ariaKeyshortcuts, isMacPlatform, shortcutKeys, shortcutLabel } from '../../lib/shortcuts';
import { profileDisplayName } from '../../lib/characterProfiles';
import {
  AFFECTS_HOURS_MAX,
  AFFECTS_MARKERS,
  AFFECTS_STYLES,
  isChipsStyle,
  normalizeAffectsStyle,
  type AffectsMarker,
} from '../../ipc/affects';
import {
  profilesList,
  subscribeProfileSwitched,
  subscribeProfilesChanged,
} from '../../ipc/profiles';
import { normalizeStatusStyle, type UiConfig } from '../../ipc/uiConfig';
import { shownStyle, type VitalsPlace } from '../../ipc/uiConfigVitals';
import { useTauriEvent } from '../../ipc/useTauriEvent';
import {
  panelWidthOf,
  setPanelOpen,
  setPanelWidth,
  usePanelLayout,
} from '../../panel/panelLayoutStore';
import { useSettingsAutoSave } from '../useSettingsAutoSave';
import type { SettingsPageProps } from '../pageTypes';
import { GameTimeRow } from './GameTimeRow';
import { TickCountRow } from './TickCountRow';
import { StatusStyleRow } from './StatusStyleRow';
import { STATUS_STYLE_OPTIONS } from './statusStyleLabels';
import { PanelSideRow } from './PanelSideRow';
import { GroupStyleRow } from './GroupStyleRow';
import { StatsStyleRow } from './StatsStyleRow';
import { TickTimeStyleRow } from './TickTimeStyleRow';
import { VitalsGallery } from './VitalsGallery';
import {
  ColorField,
  Keycap,
  LinkRow,
  NumberField,
  Row,
  Section,
  Segmented,
  Select,
  Toggle,
  type SegmentedOption,
  type SelectOption,
} from '../../ui';

// Settings, Layout. How the window is arranged. The Panel card edits
// the panel of the character you are playing, named in its heading, and
// follows a profile switch live. Show the panel and Width write that
// profile's pane layout through the panel layout store, so the main
// window follows at once. What each character keeps, its panes and
// tracked affects, stays in Characters, which the last Panel row opens.
// Status line and Split terminal save with the rest of the config. The
// Panes page (PanesPage below) holds how the Affects and Stats panes
// show. Each profile keeps its own, but they say how a pane shows, not
// what a character tracks. Vitals has a page of its own, which draws
// VitalsSection and What shows.

// The keycaps read the shortcut table the menu bar and the palette
// read, so every place shows the same keys.
const PANEL_KEYS = APP_SHORTCUTS.panel;
const SPLIT_KEYS = APP_SHORTCUTS.split;

/** The live profile's name, or null until it loads. Follows a switch
 *  and a rename. */
function useActiveProfile(): string | null {
  const [active, setActive] = useState<string | null>(null);
  const reload = () => {
    profilesList()
      .then((list) => setActive(list.active))
      .catch(() => {});
  };
  useEffect(() => reload(), []);
  useTauriEvent(subscribeProfileSwitched, setActive);
  useTauriEvent(subscribeProfilesChanged, reload);
  return active;
}

export function LayoutPage({ config, setConfig, onError, navigate }: SettingsPageProps) {
  const { update } = useSettingsAutoSave(setConfig, onError);
  const mac = isMacPlatform();
  const profile = useActiveProfile();
  const layout = usePanelLayout();
  const name = profile === null ? null : profileDisplayName(profile);
  // The narrowest panel the main window draws here. On Windows and
  // Linux the title band's window controls need it wider.
  const panelFloor = panelWidthFloor(mac);

  return (
    <>
      <Section id="panel" title={name === null ? 'Panel' : `Panel for ${name}`}>
        <Row
          label="Show the panel"
          description="When you hide it, your vitals move to the status line."
          anchor="show-panel"
        >
          <span className="st-control-group">
            <span className="keys" aria-hidden="true">
              {shortcutKeys(PANEL_KEYS, mac).map((key) => (
                <Keycap key={key}>{key}</Keycap>
              ))}
            </span>
            <Toggle
              checked={layout?.panel_open ?? true}
              disabled={layout === null}
              aria-keyshortcuts={ariaKeyshortcuts(PANEL_KEYS, mac)}
              onChange={setPanelOpen}
            />
          </span>
        </Row>
        <Row
          label="Width"
          description="You can also drag the edge of the panel."
          anchor="panel-width"
        >
          <NumberField
            value={Math.max(panelFloor, panelWidthOf(layout))}
            disabled={layout === null}
            onChange={setPanelWidth}
            min={panelFloor}
            max={PANEL_WIDTH_MAX}
            step={10}
            unit="pt"
            unitName="points"
          />
        </Row>
        <PanelSideRow config={config} setConfig={setConfig} onError={onError} />
        <LinkRow
          label="Panes and the affects you track"
          description={
            name === null
              ? 'Vosh saves these for each character. Open Characters to change them.'
              : `Vosh saves these for each character. Open Characters to change them for ${name}.`
          }
          anchor="panes"
          onClick={() =>
            navigate(
              profile === null
                ? { group: 'characters' }
                : { group: 'characters', section: profile },
            )
          }
        />
      </Section>

      <StatusLineSection config={config} setConfig={setConfig} onError={onError} />

      {config && (
        <Section id="split" title="Split terminal">
          <Row
            label="Divider color"
            description={`Scroll up or press ${shortcutLabel(SPLIT_KEYS, mac)} to split the terminal.`}
            anchor="divider-color"
          >
            <ColorField
              value={config.split_divider_color ?? ''}
              onChange={(color) => update({ split_divider_color: color || null })}
              allowEmpty
              // The native divider reads only hex and rgb (parse_css_color
              // in src-tauri/src/color.rs), so the field saves #rrggbb.
              hexOnly
              placeholder="Theme default"
              // The divider the terminal draws while no color is set:
              // the native grid's hairline on macOS, the tertiary tone
              // in the web terminal elsewhere.
              emptySwatch={mac ? 'var(--sep)' : 'var(--tertiary)'}
              pickerLabel="Choose a divider color"
            />
          </Row>
        </Section>
      )}
    </>
  );
}

/** Settings, Panes: how the Affects pane and the Stats pane show. */
export function PanesPage({ config, setConfig, onError }: SettingsPageProps) {
  const { update } = useSettingsAutoSave(setConfig, onError);
  return (
    <>
      {config && <AffectsSection config={config} update={update} />}

      <Section
        id="group"
        title="Group"
        help={{ topic: 'shape.group-affects', subject: 'the group pane' }}
      >
        <GroupStyleRow config={config} setConfig={setConfig} onError={onError} />
      </Section>

      <Section id="stats" title="Stats" help={{ topic: 'shape.stats', subject: 'the stats pane' }}>
        <StatsStyleRow config={config} setConfig={setConfig} onError={onError} />
      </Section>
    </>
  );
}

/** The Status line card: how the tick, the time, and the moons show,
 *  then the clock the game time reads on, and under them which way the
 *  tick counts. Exported for its test. */
export function StatusLineSection({
  config,
  setConfig,
  onError,
}: Pick<SettingsPageProps, 'config' | 'setConfig' | 'onError'>) {
  return (
    <Section
      id="status"
      title="Status line"
      help={{ topic: 'tick.tick-timer', subject: 'the tick timer' }}
    >
      <StatusStyleRow config={config} setConfig={setConfig} onError={onError} />
      <TickTimeStyleRow config={config} setConfig={setConfig} onError={onError} />
      <GameTimeRow config={config} setConfig={setConfig} onError={onError} />
      <TickCountRow config={config} setConfig={setConfig} onError={onError} />
    </Section>
  );
}

// Four names do not fit beside the row's words as segments in the
// narrowest Settings window, so the styles sit in a select.
const AFFECTS_STYLE_OPTIONS: readonly SelectOption[] = AFFECTS_STYLES.map((value) => ({
  value,
  label: AFFECTS_STYLE_LABELS[value],
}));

/** A Marker segment's picture: the mark of an affect you have, then
 *  the mark of one you are missing, the pane's own 8 px shapes 4 px
 *  apart, in the segment's text color. */
function MarkerPicture({ marker }: { marker: AffectsMarker }) {
  return (
    <span className="st-marker" data-affects-marker={marker} aria-hidden="true">
      <span className="pane-affect-mark is-up" />
      <span className="pane-affect-mark is-missing" />
    </span>
  );
}

const MARKER_OPTIONS: readonly SegmentedOption<AffectsMarker>[] = AFFECTS_MARKERS.map((id) =>
  id === 'none'
    ? { value: id, label: AFFECTS_MARKER_LABELS[id] }
    : { value: id, name: AFFECTS_MARKER_LABELS[id], label: <MarkerPicture marker={id} /> },
);

/** How the Affects pane draws: one of the three styles or Draining
 *  chips, the mark beside each tracked affect, the wash behind what to
 *  recast, and the hours at which an affect runs out and is almost
 *  gone. Both chip styles show the state on each chip and always mark
 *  what to recast, so Marker and Tint go quiet while one is chosen and
 *  keep your picks for the other two. The hours apply to every style.
 *  Almost gone never goes over running out. Its field stops at running
 *  out, and running out set below it takes it down too, the way the
 *  backend coerces a hand edit. Exported for its test. */
export function AffectsSection({
  config,
  update,
}: {
  config: UiConfig;
  update: (patch: Partial<UiConfig>) => void;
}) {
  const chips = isChipsStyle(config.affects_style);
  const chipsName = AFFECTS_STYLE_LABELS[config.affects_style];
  const markers = chips
    ? MARKER_OPTIONS.map((option) => ({ ...option, disabled: true }))
    : MARKER_OPTIONS;
  return (
    <Section
      id="affects"
      title="Affects"
      help={{ topic: 'shape.group-affects', subject: 'the affects pane' }}
    >
      <Row
        label="Style"
        description="Timers first keeps your slots. Countdown sorts by the hours left. Grouped chips puts what to cast again first. Draining chips colors only the hours that are left. Dashes and Dotted tails sort as Countdown does and show the time that is left as dashes or a dotted tail."
        anchor="affects-style"
      >
        <Select
          options={AFFECTS_STYLE_OPTIONS}
          value={config.affects_style}
          onChange={(style) => update({ affects_style: normalizeAffectsStyle(style) })}
        />
      </Row>
      <Row
        label="Marker"
        description={
          chips
            ? `${chipsName} show the state on each chip, so they show no marker.`
            : 'It is next to each affect you track. Its color shows if the affect is up, low or missing.'
        }
        anchor="affects-marker"
      >
        <Segmented
          options={markers}
          value={config.affects_marker}
          onChange={(marker) => update({ affects_marker: marker })}
        />
      </Row>
      <Row
        label="Color the affects to cast again"
        description={
          chips
            ? `${chipsName} always mark what to cast again.`
            : 'A missing affect has a red background. An affect that is almost gone has a yellow or red background.'
        }
        anchor="affects-tint"
      >
        <Toggle
          checked={config.affects_tint}
          disabled={chips}
          onChange={(on) => update({ affects_tint: on })}
        />
      </Row>
      <Row
        label="Low at"
        description="At this many hours or fewer, the hours of an affect turn yellow. An affect you track then counts as low."
        anchor="affects-running-out"
      >
        <NumberField
          value={config.affects_running_out_hours}
          onChange={(hours) =>
            update({
              affects_running_out_hours: hours,
              ...(hours < config.affects_almost_gone_hours
                ? { affects_almost_gone_hours: hours }
                : {}),
            })
          }
          min={0}
          max={AFFECTS_HOURS_MAX}
          unit="h"
          unitName="hours"
        />
      </Row>
      <Row
        label="Very low at"
        description="At this many hours or fewer, the hours turn bold red. The affects bar of the game turns red at 1."
        anchor="affects-almost-gone"
      >
        <NumberField
          value={config.affects_almost_gone_hours}
          onChange={(hours) => update({ affects_almost_gone_hours: hours })}
          min={0}
          max={config.affects_running_out_hours}
          unit="h"
          unitName="hours"
        />
      </Row>
    </Section>
  );
}

const PLACES: readonly SegmentedOption<VitalsPlace>[] = [
  { value: 'panel', label: 'Panel' },
  { value: 'status', label: 'Status line' },
];

/** Your vitals. The Style gallery draws each style with your numbers
 *  and picks one, and Where moves them to the status line.
 *  Each default is the panel you had before these rows, so nothing
 *  changes until you pick something, except the pinned switch. It starts
 *  on and drops the vitals while your prompt is pinned above the command
 *  line, which usually shows them, and you can turn it off. What every
 *  style shares sits under What shows and Color below it. The Vitals tab
 *  draws it (VitalsPage.tsx), and it stays here beside its test. */
export function VitalsSection({
  config,
  update,
}: {
  config: UiConfig;
  update: (patch: Partial<UiConfig>) => void;
}) {
  const style = shownStyle(config);
  const text = style === 'text';
  return (
    <>
      <Section id="vitals" title="Style">
        <VitalsGallery config={config} onPick={update} />
      </Section>
      <Section id="where" title="Where">
        <Row
          label="Show your vitals in"
          description="Status line moves them under the terminal, in the style of the status line. The panes then use the room of the footer."
          anchor="place"
        >
          <Segmented
            options={PLACES}
            value={config.vitals_place}
            onChange={(place) => {
              update({ vitals_place: place, ...statusFollows(style, place) });
              if (place === 'panel') showVitalsPane();
            }}
          />
        </Row>
        {config.vitals_place === 'status' && (
          <Row
            label="Status line style"
            description="How the status line shows your vitals. When you pick Classic or Inset in the gallery, this changes too."
            anchor="status-style"
          >
            <Select
              options={STATUS_STYLE_OPTIONS}
              value={config.status_style}
              onChange={(value) => update({ status_style: normalizeStatusStyle(value) })}
            />
          </Row>
        )}
        <Row
          label="Hide vitals while your prompt is pinned"
          description={
            text
              ? 'While your prompt is pinned, only the rows of your text that show your fight stay, and the panes use the rest. Turn this off if your prompt does not show your vitals.'
              : 'The panes use their room, and your opponent keeps its row in a fight. Turn this off if your prompt does not show your vitals.'
          }
          anchor="hide-pinned"
        >
          <Toggle
            checked={config.vitals_hide_when_pinned}
            onChange={(on) => update({ vitals_hide_when_pinned: on })}
          />
        </Row>
      </Section>
    </>
  );
}
