import { normalizeStatusStyle, type UiConfig, type UiFields } from '../../ipc/uiConfig';
import { shownStyle, type VitalsPlace } from '../../ipc/uiConfigVitals';
import { showVitalsPane } from '../../panel/paneActions';
import { statusFollows } from '../../panel/vitalsView';
import { Row, Section, Segmented, Select, Toggle, type SegmentedOption } from '../../ui';
import { STATUS_STYLE_OPTIONS } from '../layout/statusStyleLabels';

// The rows that hold for all your vitals. Under Text your text sets the
// colors and draws no hit, so only where your vitals show is left.

const PLACES: readonly SegmentedOption<VitalsPlace>[] = [
  { value: 'panel', label: 'Panel' },
  { value: 'status', label: 'Status line' },
];

export function AllVitals({
  config,
  update,
}: {
  config: UiConfig;
  update: (patch: UiFields) => void;
}) {
  const style = shownStyle(config);
  const text = style === 'text';
  const status = config.vitals_place === 'status';
  const compact = status && config.status_style === 'compact';
  return (
    <Section id="where" title="All vitals">
      {!text && (
        <Row
          label="Show each hit"
          description={
            status
              ? 'The status line does not show hits.'
              : 'After a hit, the lost part stays pale for a short time.'
          }
          anchor="show-each-hit"
        >
          <Toggle
            checked={config.vitals_hit}
            disabled={status}
            onChange={(on) => update({ vitals_hit: on })}
          />
        </Row>
      )}
      <Row
        label="Show your vitals in"
        description="The status line is below the terminal."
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
      {status && (
        <Row
          label="Status line style"
          description="How the status line shows your vitals."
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
            ? 'Only the lines that show your fight stay. The other panes then use the space.'
            : 'The other panes then use the space.'
        }
        anchor="hide-pinned"
      >
        <Toggle
          checked={config.vitals_hide_when_pinned}
          onChange={(on) => update({ vitals_hide_when_pinned: on })}
        />
      </Row>
      {!text && (
        <>
          <Row
            label="Color by how full"
            description={
              compact
                ? 'The Compact status line does not show this.'
                : 'Each vital goes from green to yellow, orange and red as it goes down.'
            }
            anchor="color-by-fill"
          >
            <Toggle
              checked={config.vitals_by_fill}
              disabled={compact}
              onChange={(on) => update({ vitals_by_fill: on })}
            />
          </Row>
          <Row
            label="Theme colors only"
            description={
              Object.keys(config.vitals_hex).length > 0 && config.vitals_theme_only
                ? 'Your own colors come back when you turn this off.'
                : 'Your vitals use only the 16 colors of your theme, so they change with the theme.'
            }
            anchor="vitals-theme-only"
          >
            <Toggle
              checked={config.vitals_theme_only}
              onChange={(on) => update({ vitals_theme_only: on })}
            />
          </Row>
        </>
      )}
    </Section>
  );
}
