import type { UiConfig } from '../../ipc/uiConfig';
import type { UpdateConfig } from '../useSettingsAutoSave';
import { Row, Section, Toggle } from '../../ui';
import { Percent } from './Percent';

interface MapBehindProps {
  config: UiConfig;
  update: UpdateConfig;
}

/** The Map behind the text section of Theme. */
export function MapBehindSection({ config, update }: MapBehindProps) {
  const off = !config.map_behind;
  const waits = off ? { className: 'is-disabled' } : {};
  return (
    <Section id="map-behind" title="Map behind the text">
      <Row
        anchor="map-behind"
        label="Map behind the text"
        description="Draws the map at the right side of the terminal. It shows when there is room to the right of column 80."
      >
        <Toggle
          checked={config.map_behind}
          onChange={(on) => update({ map_behind: on }, { now: true })}
        />
      </Row>
      <Row
        anchor="map-behind-brightness"
        label="Brightness"
        description="How bright the map is. At 100% it is as bright as the Map pane."
        {...waits}
      >
        <Percent
          label="Brightness"
          value={config.map_behind_brightness}
          min={10}
          disabled={off}
          onChange={(value) => update({ map_behind_brightness: value }, { now: true })}
        />
      </Row>
      <Row
        anchor="map-behind-zoom"
        label="Zoom"
        description="Makes the rooms larger, so you see fewer of them. The map stays centered on your room."
        {...waits}
      >
        <Percent
          label="Zoom"
          value={config.map_behind_zoom}
          min={100}
          max={300}
          step={25}
          disabled={off}
          onChange={(value) => update({ map_behind_zoom: value }, { now: true })}
        />
      </Row>
      <Row
        anchor="map-behind-dim"
        label="Dim in a fight"
        description="Makes the map less bright while you fight."
        {...waits}
      >
        <Toggle
          checked={config.map_behind_dim}
          disabled={off}
          onChange={(on) => update({ map_behind_dim: on }, { now: true })}
        />
      </Row>
      <Row
        anchor="map-explore"
        label="Explore mode"
        description="Fills each room you explored with its color. The empty rooms are the ones left. The Map pane shows it too, in the Squares style."
      >
        <Toggle
          checked={config.map_explore}
          onChange={(on) => update({ map_explore: on }, { now: true })}
        />
      </Row>
    </Section>
  );
}
