import type { UiConfig } from '../../ipc/uiConfig';
import type { PromptBandBackground } from '../../ipc/uiConfigInput';
import { ColorField, Row, Segmented, type SegmentedOption } from '../../ui';
import type { NoBand } from '../input/InputPrompt';

// The fill of your prompt's band, under Where your prompt shows on the
// Prompt page. Only a lifted or a pinned prompt has a band, so while
// your prompt shows in the text, or Where your prompt shows is off, the
// row turns off and says why, as Where your prompt shows does. It saves to the UI config, beside the look of
// the command line, so the band and the line change together.

const FILLS: readonly SegmentedOption<PromptBandBackground>[] = [
  { value: 'theme', label: 'Theme' },
  { value: 'tint', label: 'Slight tint' },
  { value: 'own', label: 'Your own' },
  { value: 'none', label: 'None' },
];

const NOTES: Record<PromptBandBackground, string | undefined> = {
  theme: undefined,
  tint: 'A touch of your theme’s accent over the band.',
  own: undefined,
  none: 'Your prompt sits on the terminal with no band under it.',
};

interface PromptBandRowProps {
  config: UiConfig;
  update: (patch: Partial<UiConfig>) => void;
  /** Why your prompt has no band, or null while it has one. */
  noBand: NoBand;
}

export function PromptBandRow({ config, update, noBand }: PromptBandRowProps) {
  const pick = config.prompt_band_background;
  const banded = noBand === null;
  return (
    <Row
      label="Background of the band"
      description={banded ? NOTES[pick] : (noBand.why ?? undefined)}
      anchor="prompt-band"
      {...(banded ? {} : { className: 'is-disabled' })}
    >
      <Segmented
        options={banded ? FILLS : FILLS.map((o) => ({ ...o, disabled: true }))}
        value={pick}
        onChange={(next) => update({ prompt_band_background: next })}
      />
      {banded && pick === 'own' && (
        <ColorField
          value={config.prompt_band_background_color ?? ''}
          onChange={(color) => update({ prompt_band_background_color: color || null })}
          allowEmpty
          width={110}
          emptySwatch="var(--selrow)"
          pickerLabel="Choose a band color"
          aria-label="Your own band color"
        />
      )}
    </Row>
  );
}
