import { useEffect, useId, useState } from 'react';
import type { UiConfig } from '../../ipc/uiConfig';
import type { SettingsTarget } from '../../lib/settingsNav';
import { resolveThemeTerminalColors } from '../../theme/themes';
import type { UpdateConfig } from '../useSettingsAutoSave';
import { Disclosure, DisclosurePanel, Row, Section, Toggle } from '../../ui';
import { BasePaletteRows } from './BasePaletteRows';

interface ThemeColorsProps {
  config: UiConfig;
  update: UpdateConfig;
  target: SettingsTarget;
  navSeq: number;
}

/** The Colors section of Theme: whether game text takes the theme's
 *  colors, bright text in bold, and the 16 basic colors game text uses
 *  while the theme's colors are off. The 16 colors stay closed until
 *  you open them, or a link or search lands on them. */
export function ThemeColorsSection({ config, update, target, navSeq }: ThemeColorsProps) {
  const lands = target.anchor === 'base-palette';
  const [open, setOpen] = useState(lands);
  const panelId = useId();
  useEffect(() => {
    if (lands) setOpen(true);
    // navSeq marks each navigation, even to the same target.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [navSeq]);
  return (
    <Section id="colors" title="Colors">
      <Row
        anchor="theme-colors"
        label="Use theme colors for game text"
        description="Turn this off to show the exact colors that the game sends."
      >
        <Toggle
          checked={resolveThemeTerminalColors(config.theme_terminal_colors)}
          onChange={(on) => update({ theme_terminal_colors: on }, { now: true })}
        />
      </Row>
      <Row
        anchor="bright-bold"
        label="Bright text in bold"
        description="On macOS, bright colors show in the bold weight of your font."
      >
        <Toggle
          checked={config.bright_bold}
          onChange={(on) => update({ bright_bold: on }, { now: true })}
        />
      </Row>
      <Disclosure
        anchor="base-palette"
        label="The 16 basic colors"
        description="Game text uses these colors when you turn off theme colors."
        expanded={open}
        aria-controls={open ? panelId : undefined}
        onClick={() => setOpen((was) => !was)}
      />
      {open && (
        <DisclosurePanel id={panelId}>
          <BasePaletteRows config={config} update={update} />
        </DisclosurePanel>
      )}
    </Section>
  );
}
