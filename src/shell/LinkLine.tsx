import { useEffect, useState, type MouseEvent, type ReactNode } from 'react';
import { reconnectCancel, reconnectNow } from '../ipc/session';
import { closeLinkNotice, useLostLink, type LinkNotice } from '../stores/session/lostLinkStore';
import { useReconnect, type Reconnect } from '../stores/session/reconnectStore';
import { useSelectedRow } from '../stores/session/sessionsStore';

// The line that takes the place of the status line while the link of the
// selected session is down. It says what happened and what Vosh does
// about it, and nothing covers the game's text. While a try waits it
// counts down with Cancel and Connect now. While a try dials it keeps
// Cancel. Once Vosh dials no more, Close brings your status line back
// and Connect now dials as Connect does.
//
// A session you or the game ended for good says so in a quiet ring, and
// a link that dropped in the danger tone.

// A press on the line's buttons leaves the caret on the command line, as
// on the notices.
const keepCaret = (event: MouseEvent) => event.preventDefault();

/** Whole seconds left until `until`, never under 1, as the count holds
 *  there until the try's dialing step lands. */
const secondsLeft = (until: number, now: number): number =>
  Math.max(1, Math.ceil((until - now) / 1000));

/** What happened. */
function happened(notice: LinkNotice, character: string | null): string {
  switch (notice) {
    case 'stopped':
      return 'The connection stopped.';
    case 'failed':
      return 'Vosh could not connect.';
    case 'quit':
      return 'You quit.';
    case 'banned':
      return 'The game banned this account.';
    case 'taken':
      return `Another session took ${character ?? 'your character'}.`;
    case 'ended':
      return 'The game ended the session.';
  }
}

/** What Vosh does about it, or null when it does nothing more. */
function next(notice: LinkNotice, redial: Reconnect, now: number): string | null {
  if (notice === 'failed') return null;
  if (notice !== 'stopped') return 'Vosh does not connect again';
  switch (redial.kind) {
    case 'waiting':
      return `Vosh connects again in ${secondsLeft(redial.until, now)}s`;
    case 'dialing':
      return 'Vosh connects now';
    case 'stopped':
      return `Vosh stopped after ${redial.tries} tries`;
    case 'none':
      return null;
  }
}

interface Props {
  /** The selected session, whose link the line shows. */
  session: number;
  /** Connect now with no try to wait for, which dials as Connect does. */
  onConnect: () => void;
  /** Cancel or Connect now failed in `session`. */
  onError: (message: string, session: number) => void;
  /** The status line, which shows while the link has nothing to say. */
  children: ReactNode;
}

export function LinkLine({ session, onConnect, onError, children }: Props) {
  const { notice, reason } = useLostLink();
  const redial = useReconnect();
  const character = useSelectedRow()?.character ?? null;
  const [now, setNow] = useState(Date.now);
  const waiting = notice !== null && redial.kind === 'waiting';

  useEffect(() => {
    if (!waiting) return;
    setNow(Date.now());
    const timer = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(timer);
  }, [waiting, redial]);

  if (notice === null) return <>{children}</>;

  const act = (run: (session: number) => Promise<void>) => () => {
    run(session).catch((e: unknown) => onError(String(e), session));
  };
  const dialing = redial.kind === 'dialing';
  const runs = waiting || dialing;
  const dropped = notice === 'stopped' || notice === 'failed';
  const does = next(notice, redial, now);
  // A narrow line keeps what Vosh does while it dials, and otherwise what
  // happened, since the other sentence then says less.
  const series = notice === 'stopped' && does !== null;

  return (
    <div className="shell-statusline shell-linkline" role="status" aria-live="polite">
      <span
        className={`dot ${dialing ? 'is-off is-success' : dropped ? 'is-danger' : 'is-off'}`}
        aria-hidden="true"
      />
      <span
        className={`shell-linkline-what${series ? ' shell-linkline-spare' : ''}`}
        title={reason ?? undefined}
      >
        {happened(notice, character)}
      </span>
      {does && (
        // The count moves each second, so a screen reader hears the line
        // once a try and not at every step of it.
        <span
          className={`shell-linkline-next${series ? '' : ' shell-linkline-spare'}`}
          aria-live={waiting ? 'off' : undefined}
        >
          {does}
        </span>
      )}
      {(redial.kind === 'waiting' || redial.kind === 'dialing') && (
        <span className="shell-linkline-try">{`Try ${redial.try} of ${redial.tries}`}</span>
      )}
      <span className="shell-linkline-actions">
        <button
          type="button"
          onMouseDown={keepCaret}
          onClick={runs ? act(reconnectCancel) : () => closeLinkNotice(session)}
        >
          {runs ? 'Cancel' : 'Close'}
        </button>
        {/* Hidden and not gone while a try dials, so Cancel never moves
            under a second click on Connect now. */}
        <button
          type="button"
          className={dialing ? 'is-go is-away' : 'is-go'}
          onMouseDown={keepCaret}
          onClick={waiting ? act(reconnectNow) : onConnect}
        >
          Connect now
        </button>
      </span>
    </div>
  );
}
