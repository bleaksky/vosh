import { forwardRef } from 'react';
import { sessionLabel } from '../lib/sessionLabel';
import { useWaitingElsewhere } from '../stores/session/sessionRowStore';
import { useSelected, useSessions } from '../stores/session/sessionsStore';
import type { Connection } from '../stores/session/useConnection';
import { ChevronDownIcon } from '../ui/icons';
import { WaitingCount } from './SessionRowBody';
import { useWindowTitle, windowTitle } from './windowTitle';

// The session control centered in the title band: a status dot, the
// selected session in the title tone, by the name you gave it or your
// character, where it plays in the tertiary tone, and a chevron. No
// chrome at rest. It opens the session menu. The world takes its port
// when the port is not the world's own, as the session's row does
// (sessionLabel.ts), so Orla reads The Forsaken Lands 1825. While the
// sessions sidebar is folded, the count of what waits on the other
// sessions follows the chevron in the rows' accent pill, and goes once
// you have looked at each. A session in trouble adds nothing, since its
// mark says so.

interface Props {
  connection: Connection;
  open: boolean;
  /** The sessions sidebar is folded, so the button totals what waits on
   *  the other sessions. */
  folded: boolean;
  onToggle: () => void;
}

type DotKind = 'connected' | 'connecting' | 'idle' | 'error';

/** The dot for each state: full when connected, a ring otherwise. */
const DOT_TONE: Record<DotKind, string> = {
  connected: 'is-success',
  connecting: 'is-off is-success',
  idle: 'is-off',
  error: 'is-off is-danger',
};

export const TitleButton = forwardRef<HTMLButtonElement, Props>(function TitleButton(
  { connection, open, folded, onToggle },
  ref,
) {
  const { status, character, world, lost } = connection;
  const rows = useSessions();
  const selected = useSelected();
  const live = status.kind === 'connected' || status.kind === 'connecting' ? status : null;
  const row = rows.find((r) => r.id === selected);
  // After a drop the row still names the character you played, so the
  // title keeps the name through every try of a redial. Once a try
  // reaches the game, nobody is logged in until the game says who.
  const down = lost && status.kind !== 'connected';
  const { who, place } = sessionLabel(
    {
      id: selected,
      name: row?.name ?? null,
      character: character ?? (down ? (row?.character ?? null) : null),
      host: live?.host ?? null,
      port: live?.port ?? null,
    },
    rows,
  );
  const where = place ?? world;
  /** Who you played as the link stopped. */
  const left = down ? who : null;
  const elsewhere = useWaitingElsewhere(rows, selected);
  const waiting = folded ? elsewhere : 0;
  useWindowTitle(windowTitle(status, who, where));
  let dot: DotKind;
  let primary: string;
  let secondary: string | null = null;
  let label: string;
  switch (status.kind) {
    case 'connected':
      dot = 'connected';
      primary = who ?? where;
      secondary = who ? where : null;
      label = who ? `${who}, connected to ${where}` : `Connected to ${where}`;
      break;
    case 'connecting':
      dot = 'connecting';
      primary = left ?? 'Connecting';
      secondary = left ? 'Connecting' : where;
      label = left ? `${left}, connecting to ${where}` : `Connecting to ${where}`;
      break;
    case 'error':
      dot = 'error';
      primary = left ?? 'Not connected';
      secondary = left && 'Not connected';
      label = `${left ? `${left}, not connected` : 'Not connected'}. ${status.message}`;
      break;
    default:
      dot = 'idle';
      primary = left ?? 'Not connected';
      secondary = left && 'Not connected';
      label = left ? `${left}, not connected` : 'Not connected';
  }

  return (
    <button
      ref={ref}
      type="button"
      className={`shell-title-button${open ? ' is-open' : ''}`}
      aria-haspopup="menu"
      aria-expanded={open}
      aria-label={waiting > 0 ? `${label}, ${waiting} waiting on other sessions` : label}
      title={status.kind === 'error' ? status.message : undefined}
      onClick={onToggle}
    >
      <span className={`dot ${DOT_TONE[dot]}`} aria-hidden="true" />
      <span className="shell-title-name">{primary}</span>
      {secondary && <span className="shell-title-world">{secondary}</span>}
      <span className="shell-title-chevron">
        <ChevronDownIcon size={12} />
      </span>
      {waiting > 0 && <WaitingCount count={waiting} />}
    </button>
  );
});
