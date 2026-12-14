import type { ReactNode } from 'react';
import {
  AppearanceIcon,
  BoltIcon,
  BookIcon,
  LayoutIcon,
  LifebuoyIcon,
  PlugIcon,
  TerminalIcon,
  TickIcon,
  UserIcon,
} from '../ui';

/** Each section's icon, in the stroke style every glyph shares. */
export const HELP_SECTION_ICONS: Record<string, () => ReactNode> = {
  Connections: () => <PlugIcon />,
  Play: () => <TerminalIcon />,
  Automation: () => <BoltIcon />,
  Layout: () => <LayoutIcon />,
  'Tick and target': () => <TickIcon />,
  'Appearance and accessibility': () => <AppearanceIcon />,
  'Profiles and logs': () => <UserIcon />,
  Problems: () => <LifebuoyIcon />,
  Reference: () => <BookIcon />,
};

/** The icon of `section`, the book for one it does not know. */
export function sectionIcon(section: string): ReactNode {
  return HELP_SECTION_ICONS[section]?.() ?? <BookIcon />;
}
