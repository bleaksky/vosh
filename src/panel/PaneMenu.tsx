import { useEffect, useRef, useState, type ReactNode } from 'react';
import {
  affectsMarkerChoices,
  affectsStyleChoices,
  markerApplies,
  openPaneSubmenu,
  type MenuChoice,
  type PaneSubmenu,
  type PaneSubmenuState,
} from './affects/affectsDisplay';
import {
  CHAT_CHANNELS,
  chatChannelColor,
  chatColorChoices,
  type ChatColorChoice,
  type ChatColors,
} from './chat/chatColors';
import { setAffectsDisplay } from '../ipc/affects';
import { setGroupStyle, setStatsStyle } from '../ipc/stats';
import { profilesList } from '../ipc/profiles';
import { openVitalsTextWindow } from '../ipc/windows';
import { resetChatColors, setChatColor } from '../ipc/uiConfig';
import { useAffectsDisplay } from '../stores/config/affectsDisplayStore';
import { useChatColors } from '../stores/config/chatColorsStore';
import { useGroupStyle } from '../stores/config/groupStyleStore';
import { useStatsStyle } from '../stores/config/statsStyleStore';
import { useVitalsOptions } from '../stores/config/vitalsOptionsStore';
import { usePlayPalette } from '../theme/fitGameColors';
import type { XtermPalette } from '../theme/themes';
import { LUA_PANE, type PaneLeaf } from './paneLayout';
import { openSettingsTab } from '../lib/settingsLink';
import { formatSettingsTarget } from '../lib/settingsNav';
import { MenuItem, MenuSeparator, MenuSurface, type MenuCloseReason } from '../ui/MenuSurface';
import { closeWithUndo, returnToCommandLine, toggleFold, updateLeafProps } from './paneActions';
import { submenuAt } from '../ui/menuPlacement';
import { CheckIcon, ChevronRightIcon } from '../ui/icons';
import { groupStyleChoices } from './group/groupView';
import { statsStyleChoices } from './stats/statsView';
import { paneLabel } from './paneTypes';
import { VitalsSubmenuItems } from './VitalsMenu';
import { openVitalsSettings, VITALS_SUBMENU_LABELS } from './vitalsPicks';
import { enterArrangeMode } from './arrange/arrangeActions';

// The more menu on every pane header: Fold the pane or Unfold the pane, then
// Arrange panes, which turns on arrange mode to move, add and put away
// panes, then Glow and Scan lines, each a check the pane keeps in its
// props, then what the pane itself offers, and Close the pane, which a
// toast can undo.
// The Affects pane adds Style and Marker, each a submenu with a check
// on the current pick, Change when affects warn, which opens Settings
// on the hours under Layout, Affects, and Edit tracked affects, which
// opens Settings on that profile's Tracked affects in Characters.
// Marker goes quiet while either chip style is chosen, since chips draw
// no marker. The hours are numbers, typed in Settings and never picked
// in a menu. The Stats pane adds Style, its three styles with a check
// on the current pick. The Vitals pane adds the rows of the menu a right
// click on your vitals opens (VitalsMenu.tsx). The Chat pane adds Channel colors, a submenu of the eleven
// channels the game sends, each opening Default and the theme's 16 ANSI
// colors with a check on the current pick, then Reset all. A Lua pane
// adds Edit with its plugin's name, which opens that plugin under
// Scripts in Settings. A pick saves
// alone for the profile and the pane follows at once. Closing a pane
// loses nothing, so it carries no destructive color.

interface Props {
  leaf: PaneLeaf;
  /** The more button. The menu hangs 12 px under it. */
  anchor: HTMLButtonElement;
  onClose: () => void;
}

// Gap between the more button and the menu, like the session popover.
const DROP = 12;

export function PaneMenu({ leaf, anchor, onClose }: Props) {
  const [profile, setProfile] = useState<string | null>(null);
  const [subOpen, setSubOpen] = useState<PaneSubmenuState | null>(null);
  // The channel whose colors show beside Channel colors.
  const [chanOpen, setChanOpen] = useState<PaneSubmenuState<string> | null>(null);
  const rowRefs = useRef<Partial<Record<PaneSubmenu, HTMLButtonElement | null>>>({});
  const chanRefs = useRef<Partial<Record<string, HTMLButtonElement | null>>>({});
  const display = useAffectsDisplay();
  const statsStyle = useStatsStyle();
  const groupStyle = useGroupStyle();
  // Your vitals text writes its own values.
  const vitalsText = useVitalsOptions().style === 'text';
  const chatColors = useChatColors();
  const palette = usePlayPalette();
  const menuId = `pane-menu-${leaf.id}`;
  const subId = (which: PaneSubmenu) => `${menuId}-${which}`;
  const chanId = (channel: string) => `${menuId}-colors-${channel}`;

  useEffect(() => {
    if (leaf.pane !== 'affects') return;
    let live = true;
    profilesList()
      .then((list) => {
        if (live) setProfile(list.active);
      })
      .catch(() => undefined);
    return () => {
      live = false;
    };
  }, [leaf.pane]);

  // The menu hangs from the button you pressed, its right edge on the
  // button's right edge, so it opens where you look. It moves right of
  // the button only when the window has no room to its left.
  const button = anchor.getBoundingClientRect();
  const at = {
    x: button.left,
    y: button.bottom + DROP,
    flipX: button.right,
    preferFlip: true,
    flipY: button.top - DROP,
  };

  // Like the title band's menus, closing hands the caret back to the
  // command line, unless you clicked somewhere else on purpose.
  const close = (reason: MenuCloseReason | 'select') => {
    onClose();
    if (reason !== 'outside') returnToCommandLine();
  };
  const run = (action: () => void) => () => {
    close('select');
    action();
  };

  // Each choice list checks the current pick. A pick saves it alone,
  // so the pane and Settings follow at once.
  const choices = <T extends string>(list: MenuChoice<T>[], pick: (value: T) => void) =>
    list.map((choice) => (
      <MenuItem
        key={choice.value}
        onSelect={run(() => pick(choice.value))}
        trailing={choice.checked ? <CheckIcon className="menu-check" /> : null}
      >
        {choice.label}
      </MenuItem>
    ));
  const pickDisplay = (patch: Parameters<typeof setAffectsDisplay>[0]) => {
    void setAffectsDisplay(patch).catch(() => undefined);
  };
  const vitalsItems = (which: keyof typeof VITALS_SUBMENU_LABELS) => (
    <VitalsSubmenuItems which={which} done={() => close('select')} />
  );
  const submenus: Record<PaneSubmenu, { label: string; items: () => ReactNode }> = {
    number: { label: VITALS_SUBMENU_LABELS.number, items: () => vitalsItems('number') },
    opponent: { label: VITALS_SUBMENU_LABELS.opponent, items: () => vitalsItems('opponent') },
    design: { label: VITALS_SUBMENU_LABELS.design, items: () => vitalsItems('design') },
    style: {
      label: 'Style',
      items: () =>
        leaf.pane === 'stats'
          ? choices(statsStyleChoices(statsStyle), (style) => {
              void setStatsStyle(style).catch(() => undefined);
            })
          : leaf.pane === 'group'
            ? choices(groupStyleChoices(groupStyle), (style) => {
                void setGroupStyle(style).catch(() => undefined);
              })
            : choices(affectsStyleChoices(display), (style) => pickDisplay({ style })),
    },
    marker: {
      label: 'Marker',
      items: () => choices(affectsMarkerChoices(display), (marker) => pickDisplay({ marker })),
    },
    colors: {
      label: 'Channel colors',
      items: () => (
        <ChannelColorRows
          colors={chatColors}
          palette={palette}
          open={chanOpen?.which ?? null}
          listId={chanId}
          rowRef={(channel, el) => {
            chanRefs.current[channel] = el;
          }}
          onOpen={(channel, focus) => setChanOpen((prev) => openPaneSubmenu(prev, channel, focus))}
          onLeave={(channel) =>
            setChanOpen((prev) => (prev && prev.which !== channel ? null : prev))
          }
          done={() => close('select')}
        />
      ),
    },
  };

  let sub: ReactNode = null;
  const row = subOpen ? rowRefs.current[subOpen.which] : null;
  if (subOpen && row) {
    const which = subOpen.which;
    const r = row.getBoundingClientRect();
    const menu = row.closest('menu')?.getBoundingClientRect() ?? r;
    sub = (
      <MenuSurface
        key={which}
        id={subId(which)}
        label={submenus[which].label}
        nested
        autoFocus={subOpen.focus}
        className="menu-sub"
        at={submenuAt(r, menu)}
        onClose={() => {
          // Escape or ArrowLeft: back to the row that opened it.
          setSubOpen(null);
          setChanOpen(null);
          rowRefs.current[which]?.focus();
        }}
      >
        {submenus[which].items()}
      </MenuSurface>
    );
  }

  // A channel's colors, beside Channel colors.
  let chanSub: ReactNode = null;
  const chanRow = subOpen?.which === 'colors' && chanOpen ? chanRefs.current[chanOpen.which] : null;
  if (chanOpen && chanRow) {
    const channel = chanOpen.which;
    const r = chanRow.getBoundingClientRect();
    const menu = chanRow.closest('menu')?.getBoundingClientRect() ?? r;
    // With the panel at the window's right edge, Channel colors opens to
    // the left of the pane menu, so a channel's colors keep going left
    // instead of opening back over the pane menu.
    const pane = rowRefs.current.colors?.closest('menu')?.getBoundingClientRect();
    const leftward = pane !== undefined && menu.left < pane.left;
    chanSub = (
      <MenuSurface
        key={channel}
        id={chanId(channel)}
        label={`Color for ${channel}`}
        nested
        autoFocus={chanOpen.focus}
        className="menu-sub"
        at={submenuAt(r, menu, leftward)}
        onClose={() => {
          setChanOpen(null);
          chanRefs.current[channel]?.focus();
        }}
      >
        <ChannelColorItems
          channel={channel}
          colors={chatColors}
          palette={palette}
          done={() => close('select')}
        />
      </MenuSurface>
    );
  }

  const closeSub = () => {
    setSubOpen(null);
    setChanOpen(null);
  };
  /** A row that opens `which`. Pointing at it or opening it from the
   *  keyboard opens its submenu and closes any other, and the arrow keys
   *  landing on it close any other too. */
  const submenuRow = (which: PaneSubmenu, disabled: boolean) => (
    <MenuItem
      itemRef={(el) => {
        rowRefs.current[which] = el;
      }}
      disabled={disabled}
      onFocus={() => {
        setSubOpen((prev) => (prev && prev.which !== which ? null : prev));
        if (which !== 'colors') setChanOpen(null);
      }}
      submenu={{
        open: subOpen?.which === which,
        controls: subId(which),
        onOpen: (focus) => {
          setSubOpen((prev) => openPaneSubmenu(prev, which, focus));
          if (which !== 'colors') setChanOpen(null);
        },
      }}
      trailing={<ChevronRightIcon className="menu-chevron" />}
    >
      {submenus[which].label}
    </MenuItem>
  );

  return (
    <>
      <MenuSurface
        id={menuId}
        label={`${paneLabel(leaf)} options`}
        anchor={anchor}
        at={at}
        onClose={close}
      >
        <MenuItem onHover={closeSub} onFocus={closeSub} onSelect={run(() => toggleFold(leaf.id))}>
          {leaf.folded ? 'Unfold the pane' : 'Fold the pane'}
        </MenuItem>
        <MenuItem
          onHover={closeSub}
          onFocus={closeSub}
          onSelect={() => {
            onClose();
            void enterArrangeMode();
          }}
        >
          Arrange panes
        </MenuItem>
        <MenuSeparator />
        {(
          [
            ['glow', 'Glow'],
            ['scan', 'Scan lines'],
          ] as const
        ).map(([prop, label]) => {
          const on = leaf.props[prop] === 'on';
          return (
            <MenuItem
              key={prop}
              checked={on}
              trailing={on ? <CheckIcon className="menu-check" /> : null}
              onHover={closeSub}
              onFocus={closeSub}
              onSelect={run(() => updateLeafProps(leaf.id, { [prop]: on ? '' : 'on' }))}
            >
              {label}
            </MenuItem>
          );
        })}
        {(leaf.pane === 'stats' || leaf.pane === 'group') && (
          <>
            <MenuSeparator />
            {submenuRow('style', false)}
          </>
        )}
        {leaf.pane === 'vitals' && (
          <>
            <MenuSeparator />
            {submenuRow('design', false)}
            {submenuRow('number', vitalsText)}
            {submenuRow('opponent', vitalsText)}
            <MenuItem
              onHover={closeSub}
              onFocus={closeSub}
              onSelect={() => {
                onClose();
                openVitalsTextWindow();
              }}
            >
              Edit vitals…
            </MenuItem>
            <MenuItem onHover={closeSub} onFocus={closeSub} onSelect={run(openVitalsSettings)}>
              Vitals settings…
            </MenuItem>
          </>
        )}
        {leaf.pane === 'affects' && (
          <>
            <MenuSeparator />
            {submenuRow('style', false)}
            {submenuRow('marker', !markerApplies(display))}
            <MenuItem
              onHover={closeSub}
              onFocus={closeSub}
              onSelect={run(() =>
                openSettingsTab(
                  formatSettingsTarget({
                    group: 'panes',
                    section: 'affects',
                    anchor: 'affects-running-out',
                  }),
                ),
              )}
            >
              Change when affects warn…
            </MenuItem>
            <MenuItem
              onHover={closeSub}
              onFocus={closeSub}
              onSelect={run(() =>
                openSettingsTab(
                  formatSettingsTarget(
                    profile
                      ? { group: 'characters', section: profile, anchor: 'tracked' }
                      : { group: 'characters', anchor: 'tracked' },
                  ),
                ),
              )}
            >
              {profile ? `Edit tracked affects for ${profile}…` : 'Edit tracked affects…'}
            </MenuItem>
          </>
        )}
        {leaf.pane === 'chat' && (
          <>
            <MenuSeparator />
            {submenuRow('colors', false)}
          </>
        )}
        {leaf.pane === LUA_PANE && leaf.props.plugin && (
          <>
            <MenuSeparator />
            <MenuItem
              onHover={closeSub}
              onFocus={closeSub}
              onSelect={run(() =>
                openSettingsTab(
                  formatSettingsTarget({ group: 'scripts', section: leaf.props.plugin }),
                ),
              )}
            >
              {`Edit ${leaf.props.plugin} in Scripts…`}
            </MenuItem>
          </>
        )}
        <MenuSeparator />
        <MenuItem
          onHover={closeSub}
          onFocus={closeSub}
          onSelect={run(() => closeWithUndo(leaf.id, paneLabel(leaf)))}
        >
          Close the pane
        </MenuItem>
      </MenuSurface>
      {sub}
      {chanSub}
    </>
  );
}

/** A dot in a color, before a row's name. */
function Swatch({ color }: { color: string }) {
  return <span className="menu-swatch" style={{ background: color }} aria-hidden="true" />;
}

/** The rows of Channel colors: each channel the pane knows, with a dot
 *  in the color it shows now, each opening its color list, then Reset
 *  all, which waits until you recolor a channel. */
export function ChannelColorRows({
  colors,
  palette,
  open,
  listId,
  rowRef,
  onOpen,
  onLeave,
  done,
}: {
  colors: ChatColors;
  palette: XtermPalette;
  /** The channel whose color list shows, or null. */
  open: string | null;
  /** The id of a channel's color list. */
  listId: (channel: string) => string;
  rowRef: (channel: string, el: HTMLButtonElement | null) => void;
  onOpen: (channel: string, focus: boolean) => void;
  /** The pointer or the caret reached `channel`'s row, or Reset all for
   *  null. Any other channel's list closes. */
  onLeave: (channel: string | null) => void;
  /** Closes the menu after Reset all. */
  done: () => void;
}) {
  return (
    <>
      {CHAT_CHANNELS.map((channel) => (
        <MenuItem
          key={channel}
          itemRef={(el) => rowRef(channel, el)}
          submenu={{
            open: open === channel,
            controls: listId(channel),
            onOpen: (focus) => onOpen(channel, focus),
          }}
          onFocus={() => onLeave(channel)}
          trailing={<ChevronRightIcon className="menu-chevron" />}
        >
          <Swatch color={chatChannelColor(channel, palette, colors)} />
          {channel}
        </MenuItem>
      ))}
      <MenuSeparator />
      <MenuItem
        disabled={colors.size === 0}
        onHover={() => onLeave(null)}
        onFocus={() => onLeave(null)}
        onSelect={() => {
          done();
          void resetChatColors().catch(() => undefined);
        }}
      >
        Reset all
      </MenuItem>
    </>
  );
}

/** Default, set apart, then the theme's 16 ANSI colors, each with its
 *  swatch and a check on what the channel shows now. A pick saves that
 *  channel's color alone for the profile and closes the menu. */
export function ChannelColorItems({
  channel,
  colors,
  palette,
  done,
}: {
  channel: string;
  colors: ChatColors;
  palette: XtermPalette;
  done: () => void;
}) {
  const [fallback, ...slots] = chatColorChoices(channel, colors, palette);
  const item = (choice: ChatColorChoice) => (
    <MenuItem
      key={choice.value ?? 'default'}
      onSelect={() => {
        done();
        void setChatColor(channel, choice.value).catch(() => undefined);
      }}
      trailing={choice.checked ? <CheckIcon className="menu-check" /> : null}
    >
      <Swatch color={choice.swatch} />
      {choice.label}
    </MenuItem>
  );
  return (
    <>
      {fallback && item(fallback)}
      <MenuSeparator />
      {slots.map(item)}
    </>
  );
}
