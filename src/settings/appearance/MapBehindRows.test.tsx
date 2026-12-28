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
  // Explore mode does not wait, since the Map pane shows it too.
  it('waits with the rows for the map until the map is on', () => {
    expect(html(false).match(/is-disabled/g)).toHaveLength(3);
    expect(html(false).match(/disabled=""/g)).toHaveLength(3);
    expect(html(true)).not.toContain('is-disabled');
    expect(html(true)).not.toContain('disabled=""');
  });

  it('offers 10 to 100 percent in steps of 5, 100 at first', () => {
    expect(html(true)).toMatch(/min="10" max="100" step="5"[^>]*value="100"/);
    expect(html(true)).toContain('100%');
  });

  it('zooms from 100 to 300 percent in steps of 25, as the Map pane does', () => {
    expect(html(true)).toMatch(/min="100" max="300" step="25"[^>]*value="100"/);
    expect(html(true)).toContain('100%');
  });
});
