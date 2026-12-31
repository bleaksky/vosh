import { Fragment, useRef, useState, type ReactNode } from 'react';
import { openVitalsTextWindow } from '../ipc/windows';
import { useVitalsOptions } from '../stores/config/vitalsOptionsStore';
import { submenuAt } from '../ui/menuPlacement';
import { MenuItem, MenuSeparator, MenuSurface, type MenuCloseReason } from '../ui/MenuSurface';
import { CheckIcon, ChevronRightIcon } from '../ui/icons';
import { openPaneSubmenu, type MenuChoice, type PaneSubmenuState } from './affects/affectsDisplay';
import { returnToCommandLine } from './paneActions';
import {
  VITALS_SUBMENU_LABELS,
  openVitalsSettings,
  pickVitalsStyle,
  pickVitalsValues,
  vitalsStyleFamilies,
  vitalsValuesChoices,
  vitalsFightChoices,
  pickVitalsFight,
  type VitalsSubmenu,
} from './vitalsPicks';

// The menu a right click on your vitals opens, in the Vitals pane or on
// the status line. It opens at the pointer, as the
// terminal's menu does, with Style, Values and Opponent, each a submenu
// with a check on your pick, Style's with a line between families of
// styles. Edit vitals… opens the editor of your vitals text with any style,
// which says when the text does not show, and Vitals settings… opens
// Settings at What shows. Under Text, Values goes quiet, since your text
// writes its own values. Colors stay in Settings. A pick saves alone for
// the profile, then tells every window, so the pane, the status line
// and Settings follow at once. The more menu of the Vitals pane holds the
// same rows (PaneMenu.tsx), which the keyboard reaches.

const MENU_ID = 'vitals-menu';
const subId = (which: VitalsSubmenu) => `${MENU_ID}-${which}`;

/** A submenu's choices, a check on the pick. A pick closes the menu. */
export function VitalsChoiceItems<T extends string>({
  choices,
  pick,
  done,
}: {
  choices: MenuChoice<T>[];
  pick: (value: T) => Promise<void>;
  done: () => void;
}) {
  return (
    <>
      {choices.map((choice) => (
        <MenuItem
          key={choice.value}
          onSelect={() => {
            done();
            void pick(choice.value).catch(() => undefined);
          }}
          trailing={choice.checked ? <CheckIcon className="menu-check" /> : null}
        >
          {choice.label}
        </MenuItem>
      ))}
    </>
  );
}

/** The choices of the submenu `which`, with a check on your pick. A line
 *  sets each family of styles apart. */
export function VitalsSubmenuItems({ which, done }: { which: VitalsSubmenu; done: () => void }) {
  const options = useVitalsOptions();
  if (which === 'values') {
    return (
      <VitalsChoiceItems
        choices={vitalsValuesChoices(options)}
        pick={pickVitalsValues}
        done={done}
      />
    );
  }
  if (which === 'opponent') {
    return (
      <VitalsChoiceItems choices={vitalsFightChoices(options)} pick={pickVitalsFight} done={done} />
    );
  }
  return vitalsStyleFamilies(options).map((family, i) => (
    <Fragment key={family[0]?.value}>
      {i > 0 && <MenuSeparator />}
      <VitalsChoiceItems choices={family} pick={pickVitalsStyle} done={done} />
    </Fragment>
  ));
}

interface Props {
  /** The pointer, where the menu opens. */
  x: number;
  y: number;
  onClose: () => void;
}

export function VitalsMenu({ x, y, onClose }: Props) {
  const options = useVitalsOptions();
  const [subOpen, setSubOpen] = useState<PaneSubmenuState<VitalsSubmenu> | null>(null);
  const rowRefs = useRef<Partial<Record<VitalsSubmenu, HTMLButtonElement | null>>>({});
  const text = options.style === 'text';

  // Closing hands the caret back to the command line, unless you
  // clicked somewhere else on purpose.
  const close = (reason: MenuCloseReason | 'select') => {
    onClose();
    if (reason !== 'outside') returnToCommandLine();
  };
  const done = () => close('select');
  const closeSub = () => setSubOpen(null);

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
        label={VITALS_SUBMENU_LABELS[which]}
        nested
        autoFocus={subOpen.focus}
        className="menu-sub"
        at={submenuAt(r, menu)}
        onClose={() => {
          // Escape or ArrowLeft: back to the row that opened it.
          setSubOpen(null);
          rowRefs.current[which]?.focus();
        }}
      >
        <VitalsSubmenuItems which={which} done={done} />
      </MenuSurface>
    );
  }

  const submenuRow = (which: VitalsSubmenu, disabled: boolean) => (
    <MenuItem
      itemRef={(el) => {
        rowRefs.current[which] = el;
      }}
      disabled={disabled}
      onFocus={() => setSubOpen((prev) => (prev && prev.which !== which ? null : prev))}
      submenu={{
        open: subOpen?.which === which,
        controls: subId(which),
        onOpen: (focus) => setSubOpen((prev) => openPaneSubmenu(prev, which, focus)),
      }}
      trailing={<ChevronRightIcon className="menu-chevron" />}
    >
      {VITALS_SUBMENU_LABELS[which]}
    </MenuItem>
  );

  return (
    <>
      <MenuSurface id={MENU_ID} label="Vitals" at={{ x, y }} onClose={close}>
        {submenuRow('style', false)}
        {submenuRow('values', text)}
        {submenuRow('opponent', text)}
        <MenuSeparator />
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
        <MenuItem
          onHover={closeSub}
          onFocus={closeSub}
          onSelect={() => {
            done();
            openVitalsSettings();
          }}
        >
          Vitals settings…
        </MenuItem>
      </MenuSurface>
      {sub}
    </>
  );
}
