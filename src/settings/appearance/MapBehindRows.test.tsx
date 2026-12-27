import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { normalizeUiConfig, type RawUiConfig } from '../../ipc/uiConfig';
import { MapBehindSection } from './MapBehindRows';

const html = (on: boolean) =>
  renderToStaticMarkup(
    <MapBehindSection
      config={{ ...normalizeUiConfig({} as RawUiConfig), map_behind: on }}
      update={() => undefined}
    />,
  );

describe('the Map behind the text rows', () => {
  it('waits with the brightness and the fight rows until the map is on', () => {
    expect(html(false).match(/is-disabled/g)).toHaveLength(2);
    expect(html(false).match(/disabled=""/g)).toHaveLength(2);
    expect(html(true)).not.toContain('is-disabled');
    expect(html(true)).not.toContain('disabled=""');
  });

  it('offers 10 to 100 percent in steps of 5, 60 at first', () => {
    expect(html(true)).toMatch(/min="10" max="100" step="5"[^>]*value="60"/);
    expect(html(true)).toContain('60%');
  });
});
