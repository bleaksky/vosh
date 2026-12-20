import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { normalizeUiConfig, type UiConfig } from '../../ipc/uiConfig';
import { PromptBandRow } from './PromptBandRow';

function draw(fields: Partial<UiConfig>, noBand: Parameters<typeof PromptBandRow>[0]['noBand']) {
  const config = {
    ...normalizeUiConfig({
      theme: 'nord',
      auto_update: false,
      font_family: 'Menlo',
      font_size: 14,
      tracked_affects: [],
      enabled_presets: [],
    }),
    ...fields,
  };
  return renderToStaticMarkup(
    <PromptBandRow config={config} update={() => undefined} noBand={noBand} />,
  );
}

describe('Background of the band', () => {
  it('offers four fills, with a color field only for your own', () => {
    const theme = draw({}, null);
    for (const label of ['Theme', 'Slight tint', 'Your own', 'None']) {
      expect(theme).toContain(`>${label}<`);
    }
    expect(theme).not.toContain('Your own band color');
    expect(theme).not.toContain('is-disabled');
    const own = draw(
      { prompt_band_background: 'own', prompt_band_background_color: '#2b303b' },
      null,
    );
    expect(own).toContain('Your own band color');
    expect(draw({ prompt_band_background: 'none' }, null)).toContain(
      'Your prompt sits on the terminal with no band under it.',
    );
  });

  it('turns off and says why while your prompt has no band', () => {
    const text = draw(
      { prompt_band_background: 'own', prompt_band_background_color: '#2b303b' },
      { locked: true, why: 'Your prompt shows in the text, so it has no band.' },
    );
    expect(text).toContain('is-disabled');
    expect(text).toContain('Your prompt shows in the text, so it has no band.');
    expect(text).not.toContain('Your own band color');
  });
});
