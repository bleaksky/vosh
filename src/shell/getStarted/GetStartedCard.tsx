import {
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type CSSProperties,
  type KeyboardEvent,
  type ReactNode,
} from 'react';
import { enabledPresetIds } from '../../automation/automationRecords';
import { PRESETS, type Preset } from '../../automation/presets';
import type { PromptShowState } from '../../ipc/prompt';
import { useEscape } from '../../lib/escapeStack';
import { APP_SHORTCUTS } from '../../lib/appMenu';
import { ariaKeyshortcuts, shortcutKeys } from '../../lib/shortcuts';
import type { PromptCardHost } from '../../prompt/PromptCard';
import type { CellSize } from '../../prompt/pinnedDock';
import { useCardPlace } from '../../prompt/useCardPlace';
import {
  Button,
  CheckIcon,
  ChevronRightIcon,
  CloseIcon,
  IconButton,
  Keycap,
  RingIcon,
  Toggle,
  cx,
} from '../../ui';
import { openNewSession } from '../newSession';
import { end, fold, showPage, type GetStartedView } from './getStartedStore';
import {
  doneCount,
  onForsakenLands,
  progress,
  stepMeta,
  stepsFor,
  suggestedPresets,
  suggestionsOn,
  type GetStartedFacts,
  type Step,
  type StepId,
} from './steps';
import { OpenPresets, PresetsStep } from './PresetsStep';
import { switchPresets } from './switchPresets';
import { TellSample } from './TellSample';

// The Get started card, on the prompt card's recipe. While you are not
// connected it stands in the middle of the terminal, and until your
// first connect it welcomes you with Connect at its top and the other
// steps under it. While you play it sits where the prompt card does, off
// the game's text, since the two never show together. It is a region with no
// scrim and no focus trap, so the name you type at the login prompt
// still goes to the command line. Inside, the arrows move through
// the steps, Enter opens one, Space flips a switch, and Esc folds the
// card to its notice and hands the caret back.

/** What the card reads of the selected session's link. */
export interface GetStartedPlay {
  /** Connecting or connected. */
  live: boolean;
  /** The character the game named, once you log in. */
  character: string | null;
  /** Dial the saved world, as Connect and Cmd+R do. */
  connect: () => void;
}

interface Props {
  view: GetStartedView;
  facts: GetStartedFacts;
  play: GetStartedPlay;
  /** The terminal the card sits over, as the prompt card reaches it. */
  host: PromptCardHost;
  cell: CellSize | null;
  show: PromptShowState | null;
  /** The card opened with no link, so it stands in the middle. */
  centered: boolean;
  /** Fold the card and open what a step is about. */
  onShowMe: (step: StepId) => void;
  focusInput: () => void;
  /** The card slides away after a fold, out of reach. */
  folding: boolean;
  /** The slide ended. */
  onFolded: () => void;
}

/** Tells you send, which the Chat step suggests. */
const SENT_TELLS = PRESETS.find((p) => p.id === 'sent_tells') as Preset;

/** The steps a Show me opens something for. Connect dials, and the
 *  presets step holds its own switches. */
const SHOWS: readonly StepId[] = ['panes', 'affects', 'prompt'];

/** What the hint under the header says. */
function hint(host: string, all: boolean): string {
  if (all) return 'You did all the steps. You can change all of this in Settings.';
  if (onForsakenLands(host)) {
    return 'Vosh starts with all presets off. Each step adds one thing. You can do the steps at any time.';
  }
  return `The presets and the Affects, Chat, and Group panes are for The Forsaken Lands. For ${host.trim()}, this list has two steps.`;
}

/** The terminal area, from the window's left and top, which the card in
 *  the middle stands in. Null until it is measured. */
function useAreaBox(host: PromptCardHost, on: boolean): CSSProperties | null {
  const [box, setBox] = useState<CSSProperties | null>(null);
  useLayoutEffect(() => {
    const area = on ? host.area() : null;
    if (!area) return;
    const measure = () => {
      const { left, top, width, height } = area.getBoundingClientRect();
      setBox({ left, top, width, height });
    };
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(area);
    window.addEventListener('resize', measure);
    return () => {
      observer.disconnect();
      window.removeEventListener('resize', measure);
    };
  }, [host, on]);
  return box;
}

export function GetStartedCard({
  view,
  facts,
  play,
  host,
  cell,
  show,
  centered,
  onShowMe,
  focusInput,
  folding,
  onFolded,
}: Props) {
  // The prompt card keeps the row over your prompt in view. Get started
  // points at no prompt, so it sits one row lower, its foot one row and
  // 4 px above the command line.
  const anchor = useCardPlace(host, cell, show);
  const row = cell?.height ?? 17.5;
  const world = view.target.host;
  const box = useAreaBox(host, centered);
  const steps = stepsFor(view.target, facts.panes);
  const done = view.saved?.done ?? [];
  const page = steps.find((step) => step.id === view.page) ?? null;
  const welcome = centered && !done.includes('connect');

  // A reader hears the card once it is up, and where to find it again.
  const [said, setSaid] = useState('');
  useEffect(() => {
    setSaid('Get started is open. You can open it again in Help or the command palette.');
  }, []);

  // React 18 has no inert prop, so the ref sets it.
  const section = useRef<HTMLElement>(null);
  useEffect(() => {
    if (section.current) section.current.inert = folding;
  }, [folding]);

  useEscape(!folding, () => {
    fold();
    focusInput();
  });

  const close = () => {
    end();
    focusInput();
  };
  // A step after the login waits for the game to name you, and the
  // prompt on another game for the link.
  const ready = (step: Step) => {
    if (step.afterLogin) return play.character !== null;
    return step.id !== 'prompt' || play.live;
  };
  const showMe = (step: Step) => (
    <Button
      variant={steps.indexOf(step) === steps.length - 1 ? 'primary' : 'secondary'}
      disabled={!ready(step)}
      onClick={() => onShowMe(step.id)}
    >
      Show me
    </Button>
  );
  const connect = (
    <Button
      variant="primary"
      aria-keyshortcuts={ariaKeyshortcuts(APP_SHORTCUTS.connect)}
      onClick={play.connect}
    >
      Connect
    </Button>
  );
  const another = <Button onClick={() => void openNewSession()}>Play another game…</Button>;
  const connectButtons = (
    <>
      {another}
      <span className="pc-spacer" />
      {connect}
    </>
  );

  const card = (
    <section
      ref={section}
      className={cx('pc-card st-controls', folding && 'is-folding')}
      role="region"
      aria-label="Get started"
      aria-hidden={folding || undefined}
      onAnimationEnd={(event) => {
        if (folding && event.target === event.currentTarget) onFolded();
      }}
      style={
        centered
          ? undefined
          : {
              left: anchor?.left ?? 12,
              bottom: anchor ? anchor.bottom - row : 0,
              maxHeight: anchor ? anchor.maxHeight + row : undefined,
              visibility: anchor ? 'visible' : 'hidden',
            }
      }
    >
      {page ? (
        <StepPage
          step={page}
          next={steps[steps.indexOf(page) + 1] ?? null}
          world={world}
          facts={facts}
          play={play}
          ready={ready(page)}
          showMe={SHOWS.includes(page.id) ? showMe(page) : null}
          connectButtons={connectButtons}
          onClose={close}
        />
      ) : (
        <StepList
          steps={steps}
          done={done}
          world={world}
          facts={facts}
          play={play}
          showMe={showMe}
          connectButtons={connectButtons}
          welcome={
            welcome && (
              <Welcome world={steps[0].title} onClose={close}>
                {connect}
                {another}
              </Welcome>
            )
          }
          onClose={close}
        />
      )}
      <p className="visually-hidden" aria-live="polite">
        {said}
      </p>
    </section>
  );
  if (!centered) return card;
  return (
    <div className="gs-center" style={box ?? { visibility: 'hidden' }}>
      {card}
    </div>
  );
}

/** The top of the card until your first connect. */
function Welcome({
  world,
  onClose,
  children,
}: {
  /** The connect step's title, which names the world. */
  world: string;
  onClose: () => void;
  children: ReactNode;
}) {
  return (
    <>
      <div className="gs-welcome">
        <h2>Welcome to Vosh</h2>
        <p>{world}. Then log in, or make a character.</p>
        <div className="gs-welcome-buttons">{children}</div>
        <IconButton label="Close" icon={<CloseIcon />} onClick={onClose} />
      </div>
      <div className="pc-rule" aria-hidden="true" />
    </>
  );
}

function Header({
  title,
  meta,
  back,
  onClose,
}: {
  title: string;
  meta: string | null;
  back: boolean;
  onClose: () => void;
}) {
  return (
    <>
      <div className="pc-head">
        {back && <Button onClick={() => showPage(null)}>Back</Button>}
        <h2 className={cx('pc-title', back && 'is-picker')}>{title}</h2>
        {meta && <span className="pc-saved">{meta}</span>}
        <span className="pc-spacer" />
        <IconButton label="Close" icon={<CloseIcon />} onClick={onClose} />
      </div>
      <div className="pc-rule" aria-hidden="true" />
    </>
  );
}

function Foot({ children }: { children: ReactNode }) {
  return (
    <>
      <div className="pc-rule" aria-hidden="true" />
      <div className="pc-foot">{children}</div>
    </>
  );
}

/** The list of steps, and with every step done the summary, each meta
 *  read live. Under the welcome it holds the steps after Connect, and a
 *  click on one opens its page, so it needs no foot. */
function StepList({
  steps,
  done,
  world,
  facts,
  play,
  showMe,
  connectButtons,
  welcome,
  onClose,
}: {
  steps: Step[];
  done: readonly string[];
  world: string;
  facts: GetStartedFacts;
  play: GetStartedPlay;
  showMe: (step: Step) => ReactNode;
  connectButtons: ReactNode;
  /** The top of the card before your first connect, or false. */
  welcome: ReactNode;
  onClose: () => void;
}) {
  const listed = welcome ? steps.filter((s) => s.id !== 'connect') : steps;
  const all = doneCount(steps, done) === steps.length;
  const first = steps.find((step) => !done.includes(step.id)) ?? steps[0];
  // Under the welcome no row stands out until you reach one.
  const [current, setCurrent] = useState<StepId | null>(welcome ? null : first.id);
  const step = steps.find((s) => s.id === current) ?? first;
  const rows = useRef(new Map<StepId, HTMLButtonElement>());

  const onKeyDown = (event: KeyboardEvent) => {
    if (event.key !== 'ArrowDown' && event.key !== 'ArrowUp') return;
    event.preventDefault();
    const down = event.key === 'ArrowDown';
    const was = listed.findIndex((s) => s.id === current);
    const at = was < 0 ? 0 : was + (down ? 1 : -1);
    const next = listed[Math.min(listed.length - 1, Math.max(0, at))];
    setCurrent(next.id);
    rows.current.get(next.id)?.focus();
  };

  const row = (s: Step) => {
    const isDone = done.includes(s.id);
    const dials = s.id === 'connect' && !isDone;
    let meta = isDone ? stepMeta(s.id, world, facts) : null;
    if (!isDone && s.id === 'presets') meta = `${suggestedPresets(world).length} suggested`;
    return (
      <li key={s.id}>
        <button
          type="button"
          ref={(el) => {
            if (el) rows.current.set(s.id, el);
            else rows.current.delete(s.id);
          }}
          className={cx('gs-step', isDone && 'is-done', !all && s.id === current && 'is-current')}
          aria-keyshortcuts={dials ? ariaKeyshortcuts(APP_SHORTCUTS.connect) : undefined}
          onFocus={() => setCurrent(s.id)}
          onClick={() => (dials ? play.connect() : showPage(s.id))}
        >
          {isDone ? <CheckIcon className="gs-mark" /> : <RingIcon className="gs-mark" />}
          <span className="gs-name">{s.title}</span>
          {meta && <span className="gs-meta">{meta}</span>}
          {dials ? (
            <span className="keys gs-keys" aria-hidden="true">
              {shortcutKeys(APP_SHORTCUTS.connect).map((key) => (
                <Keycap key={key}>{key}</Keycap>
              ))}
            </span>
          ) : (
            <ChevronRightIcon size={12} className="gs-chev" />
          )}
        </button>
      </li>
    );
  };

  if (welcome) {
    return (
      <>
        {welcome}
        <div className="pc-body is-list" onKeyDown={onKeyDown}>
          <p className="gs-ready">
            {listed.length === 1
              ? 'Do this step when you are ready. You can also find it in Help.'
              : 'Do these steps when you are ready. You can also find them in Help.'}
          </p>
          <ul className="gs-steps">{listed.map(row)}</ul>
        </div>
      </>
    );
  }

  const now = steps.filter((s) => all || !s.afterLogin);
  const later = all ? [] : steps.filter((s) => s.afterLogin);
  let foot: ReactNode;
  if (all) {
    foot = (
      <>
        <span className="pc-foot-note">You can open Get started again in Help.</span>
        <span className="pc-spacer" />
        <Button variant="primary" onClick={onClose}>
          Done
        </Button>
      </>
    );
  } else if (step.id === 'connect' && !play.live) {
    foot = connectButtons;
  } else {
    foot = (
      <>
        {!onForsakenLands(world) && <OpenPresets host={world} facts={facts} />}
        <span className="pc-spacer" />
        {SHOWS.includes(step.id) ? (
          showMe(step)
        ) : (
          <Button variant="primary" onClick={() => showPage(step.id)}>
            Open
          </Button>
        )}
      </>
    );
  }

  return (
    <>
      <Header title="Get started" meta={progress(steps, done)} back={false} onClose={onClose} />
      <div className="pc-body is-list" onKeyDown={onKeyDown}>
        <p className="pc-hint">{hint(world, all)}</p>
        <ul className="gs-steps">{now.map(row)}</ul>
        {later.length > 0 && (
          <>
            <p className="gs-caps">After you log in</p>
            <ul className="gs-steps is-after">{later.map(row)}</ul>
          </>
        )}
      </div>
      <Foot>{foot}</Foot>
    </>
  );
}

/** A step's page: Back, what the step does in a line, and
 *  Show me or what the step holds. */
function StepPage({
  step,
  next,
  world,
  facts,
  play,
  ready,
  showMe,
  connectButtons,
  onClose,
}: {
  step: Step;
  next: Step | null;
  world: string;
  facts: GetStartedFacts;
  play: GetStartedPlay;
  ready: boolean;
  showMe: ReactNode;
  connectButtons: ReactNode;
  onClose: () => void;
}) {
  const nextButton = next && (
    <Button variant="primary" onClick={() => showPage(next.id)}>
      Next step
    </Button>
  );
  let foot: ReactNode;
  if (step.id === 'connect' && !play.live) foot = connectButtons;
  else if (step.id === 'presets') {
    foot = (
      <>
        <OpenPresets host={world} facts={facts} />
        <span className="pc-spacer" />
        {nextButton}
      </>
    );
  } else {
    foot = (
      <>
        {next && showMe}
        <span className="pc-spacer" />
        {nextButton ?? showMe}
      </>
    );
  }
  const waits = onForsakenLands(world)
    ? 'You can click Show me after you log in.'
    : 'You can click Show me after you connect.';

  return (
    <>
      <Header
        title={step.title}
        meta={step.id === 'presets' ? `${suggestionsOn(world, facts)} on` : null}
        back
        onClose={onClose}
      />
      <div className="pc-body">
        <p className="pc-question">{step.line}</p>
        {step.id === 'presets' && <PresetsStep host={world} facts={facts} />}
        {step.id === 'panes' && (
          <>
            <p className="pc-copy">
              Drag a pane to its place in the panel. With the menu of a pane, you can split it, swap
              it, or close it. Vosh keeps the layout for each character.
            </p>
            <SentTells facts={facts} />
          </>
        )}
        {showMe !== null && !ready && <p className="pc-copy">{waits}</p>}
      </div>
      <Foot>{foot}</Foot>
    </>
  );
}

/** Tells you send, which the Chat step suggests, since it shows nothing
 *  until a Chat pane does. */
function SentTells({ facts }: { facts: GetStartedFacts }) {
  const stored = facts.enabledPresets;
  const on = stored !== null && enabledPresetIds(stored).includes(SENT_TELLS.id);
  return (
    <ul className="gs-sugs">
      <li className="gs-sug is-only">
        <div className="gs-sug-top">
          <span className="gs-sug-name">{SENT_TELLS.name}</span>
          <Toggle
            checked={on}
            aria-label={SENT_TELLS.name}
            disabled={stored === null}
            onChange={(next) => void switchPresets([{ id: SENT_TELLS.id, on: next }])}
          />
        </div>
        <p className="gs-sug-line">{SENT_TELLS.description}</p>
        <TellSample />
      </li>
    </ul>
  );
}
