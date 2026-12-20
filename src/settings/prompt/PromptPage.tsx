import { renderFontStack, withMarks } from '../../lib/fontLoader';
import { resolveThemeTerminalColors } from '../../theme/themes';
import { PromptSection } from '../input/InputPrompt';
import type { SettingsPageProps } from '../pageTypes';
import { useSettingsAutoSave } from '../useSettingsAutoSave';
import { PromptBandRow } from './PromptBandRow';

// Prompt: the Prompt section, moved whole from Input with its anchors
// so old links still land. Your game's prompt,
// Draw your own prompt, Where your prompt shows and the preview, saved
// for the profile Settings shows. Background of the band follows Where your
// prompt shows and saves with the UI config.

export function PromptPage({ config, setConfig, onError }: SettingsPageProps) {
  const { update } = useSettingsAutoSave(setConfig, onError);
  if (!config) return null;
  return (
    <PromptSection
      fontFamily={withMarks(renderFontStack(config.font_family))}
      themeTerminalColors={resolveThemeTerminalColors(config.theme_terminal_colors)}
      brightBold={config.bright_bold}
      onError={onError}
      bandRow={(noBand) => <PromptBandRow config={config} update={update} noBand={noBand} />}
    />
  );
}
