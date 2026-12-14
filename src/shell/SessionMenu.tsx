import { useRef, useState, type PointerEvent as ReactPointerEvent } from 'react';
import type { SessionRow } from '../ipc/session';
import APP_SHORTCUTS from '../lib/appShortcuts.json';
import type { SessionMenuRequest } from '../lib/appMenu';
import { ariaKeyshortcuts, shortcutLabel } from '../lib/shortcuts';
import { worldName } from '../lib/knownWorlds';
import { rowLook, useSessionRow } from '../stores/session/sessionRowStore';
import { returnToCommandLine } from '../panel/paneActions';
import { goTo, useSelected, useSessions } from '../stores/session/sessionsStore';
import type { Connection } from '../stores/session/useConnection';
import { CheckIcon, CloseIcon } from '../ui/icons';
import { ConnectionForm } from './ConnectionForm';
import { openNewSession } from './newSession';
import { NewSessionForm } from './NewSessionForm';
import { RenameSessionForm } from './RenameSessionForm';
import { SessionRowBody, WaitingCount } from './SessionRowBody';
import { MenuItem, MenuSeparator } from '../ui/MenuSurface';
import { pointAt, pointerLeft } from '../ui/menuAim';
import { ShellMenu } from './ShellMenu';

// The session popover under the title button: Connect to the selected
// session's world or Disconnect, Edit connection, Rename session, and
// New session. Edit connection swaps the list for a host, port and TLS
// form in the same popover. Rename session turns the selected row's
// name into a field while the sessions sidebar shows, and swaps in a
// form with one Name field while it does not, as with one session. New
// session opens a session and comes back on that session's own form.
// Disconnect is destructive, so it sits last in the danger tone and is
// never the row focus lands on. While a redial waits after a drop the
// popover offers both, Connect to dial now and Disconnect to end the
// tries.
//
// While the sidebar is folded with two or more sessions open, in a
// narrow window or after Hide the sessions, the popover lists every session
// at its top under SESSIONS, in the sidebar's two line rows. The
// selected one wears the check in the right column, a session behind
// the count of what waits there, and any other one the key that brings
// it to the front. A click brings that session to the front. The list
// takes the sidebar's place, so under the pointer each row shows the
// close button in the right column, which closes that session as the
// sidebar's does. A list too long for the window scrolls, and the rows
// under it stay put.

const MENU_WIDTH = 272;

interface Props {
  connection: Connection;
  anchor: HTMLElement | null;
  /** What the popover opens on. The macOS menu bar's Edit connection
   *  opens it on its form, and Cancel there closes it instead of
   *  stepping back to a list you never saw. Rename the session… from the
   *  menu bar or the palette with no sidebar does the same with its
   *  form. New session… opens it on the form of the session it
   *  opened. */
  request?: SessionMenuRequest;
  /** Turn the selected session's name into a field in its row, while
   *  the sessions sidebar shows. */
  renameInRow?: (() => void) | undefined;
  /** List every session at the top, while the sidebar is folded. */
  listSessions?: boolean;
  /** Close a session from the list, asking first while it is
   *  connected. */
  onCloseSession?: ((session: number) => void) | undefined;
  onClose: () => void;
}

export function SessionMenu({
  connection,
  anchor,
  request = { mode: 'menu' },
  renameInRow,
  listSessions = false,
  onCloseSession,
  onClose,
}: Props) {
  const [mode, setMode] = useState(request.mode);
  const { live, redialing, target } = connection;
  const rows = useSessions();
  const selected = useSelected();

  const run = (action: () => Promise<void> | void) => {
    onClose();
    void action();
  };
  // Picking a session puts you back on its command line, once the
  // popover has handed focus back.
  const pick = (id: number) => {
    goTo(id);
    setTimeout(returnToCommandLine, 0);
  };

  if (request.mode === 'new') {
    return (
      <ShellMenu
        anchor={anchor}
        align="center"
        width={MENU_WIDTH}
        label="New session"
        kind="dialog"
        onClose={onClose}
      >
        <NewSessionForm opened={request.opened} connection={connection} onClose={onClose} />
      </ShellMenu>
    );
  }

  // Cancel steps back to the list the form came from, or closes a form
  // the popover opened on.
  const cancel = () => (request.mode === 'menu' ? setMode('menu') : onClose());

  if (mode === 'rename') {
    return (
      <ShellMenu
        anchor={anchor}
        align="center"
        width={MENU_WIDTH}
        label="Rename session"
        kind="dialog"
        onClose={onClose}
      >
        <RenameSessionForm onCancel={cancel} onClose={onClose} />
      </ShellMenu>
    );
  }

  if (mode === 'edit') {
    return (
      <ShellMenu
        anchor={anchor}
        align="center"
        width={MENU_WIDTH}
        label="Edit connection"
        kind="dialog"
        onClose={onClose}
      >
        <ConnectionForm
          title="Edit connection"
          submitLabel="Save"
          initial={target}
          onCancel={cancel}
          onSubmit={(next) => {
            connection.saveTarget(next);
            onClose();
          }}
        />
      </ShellMenu>
    );
  }

  return (
    <ShellMenu
      anchor={anchor}
      align="center"
      width={MENU_WIDTH}
      label="Session"
      listed={listSessions}
      onClose={onClose}
    >
      {listSessions && (
        <>
          <li role="none" className="menu-head">
            Sessions
          </li>
          <li role="none" className="shell-menu-sessions">
            {rows.map((row, i) => (
              <SessionItem
                key={row.id}
                row={row}
                rows={rows}
                place={i + 1}
                current={row.id === selected}
                onSelect={() => run(() => pick(row.id))}
                onCloseSession={() => run(() => onCloseSession?.(row.id))}
              />
            ))}
          </li>
          <MenuSeparator />
        </>
      )}
      {!live && (
        <MenuItem keys={APP_SHORTCUTS.connect} onSelect={() => run(connection.connect)}>
          Connect to {worldName(target.host)}
        </MenuItem>
      )}
      <MenuItem onSelect={() => setMode('edit')}>Edit the connection…</MenuItem>
      <MenuItem onSelect={() => (renameInRow ? run(renameInRow) : setMode('rename'))}>
        Rename the session…
      </MenuItem>
      {/* No line here while the list sits above, so
        five rows fit whole at 720 by 450. */}
      {!listSessions && <MenuSeparator />}
      <MenuItem keys={APP_SHORTCUTS['session-new']} onSelect={() => run(openNewSession)}>
        New session…
      </MenuItem>
      {(live || redialing) && (
        <>
          <MenuSeparator />
          <MenuItem danger onSelect={() => run(connection.disconnect)}>
            Disconnect
          </MenuItem>
        </>
      )}
    </ShellMenu>
  );
}

interface ItemProps {
  row: SessionRow;
  rows: SessionRow[];
  /** Its place in the list, from 1. */
  place: number;
  current: boolean;
  onSelect: () => void;
  onCloseSession: () => void;
}

/** One session in the popover's list, as its row in the sidebar draws
 *  it, 44 high on the menu's recipe, with its close button beside it. */
function SessionItem({ row, rows, place, current, onSelect, onCloseSession }: ItemProps) {
  const look = rowLook(useSessionRow(row.id), row, current);
  const keys = place <= 9 ? `Mod+${place}` : null;
  const end = current ? (
    <CheckIcon className="menu-check" />
  ) : look.count > 0 ? (
    <WaitingCount count={look.count} />
  ) : (
    keys && (
      <kbd className="menu-keys" aria-hidden="true">
        {shortcutLabel(keys)}
      </kbd>
    )
  );
  // The pointer on the row gives it the focus, so the pointer and the
  // arrow keys share one highlight.
  const point = (e: ReactPointerEvent<HTMLButtonElement>) => {
    const el = e.currentTarget;
    pointAt(el, () => {
      if (document.activeElement !== el) el.focus();
    });
  };
  const rowRef = useRef<HTMLButtonElement>(null);
  const focusRow = () => {
    const el = rowRef.current;
    if (el && document.activeElement !== el) el.focus();
  };
  return (
    <div className="shell-menu-session-slot">
      <button
        ref={rowRef}
        type="button"
        role="menuitem"
        className="shell-menu-session"
        aria-current={current ? 'true' : undefined}
        aria-keyshortcuts={keys ? ariaKeyshortcuts(keys) : undefined}
        tabIndex={-1}
        onPointerEnter={point}
        onPointerMove={point}
        onPointerLeave={(e) => pointerLeft(e.currentTarget)}
        onClick={onSelect}
      >
        <SessionRowBody row={row} rows={rows} mark={look.mark} end={end} />
      </button>
      {/* A sibling of the row, since a button holds no button. It shows
        only under the pointer, so the arrow keys pass it by, and ⌘W
        closes the session in front from the keyboard. Pointing at it
        lights its row. */}
      <button
        type="button"
        className="shell-menu-session-close"
        aria-label="Close the session"
        tabIndex={-1}
        onPointerEnter={focusRow}
        onClick={onCloseSession}
      >
        <CloseIcon />
      </button>
    </div>
  );
}
