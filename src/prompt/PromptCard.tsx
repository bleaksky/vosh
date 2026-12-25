import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { moveTriggerToPrompts } from '../automation/automationTriggers';
import type { SessionIdentity } from '../ipc/characters';
import {
  promptCodeReaderSet,
  promptCompile,
  promptDesignsList,
  type PromptDesign,
  type PromptPreset,
  type PromptShowState,
  type PromptState,
} from '../ipc/prompt';
import { promptPreviewSet } from '../ipc/promptDesign';
import { useEscape } from '../lib/escapeStack';
import { keepFocus, type FocusKeeper } from '../lib/focusKeeper';
import { useCellWidth, useLabelMeasure } from '../lib/useCellWidth';
import { useGamePrompt } from '../stores/gmcp/gamePromptStore';
import type { TerminalHandle } from '../terminal/terminalHandle';
import { Button, CloseIcon, IconButton, MoreIcon } from '../ui';
import { ConfirmDialog } from '../ui/ConfirmDialog';
import { MenuItem, MenuSeparator } from '../ui/MenuSurface';
import { CardMenu } from './CardMenu';
import {
  moreItems,
  savedForName,
  withStart,
  type CardRequest,
  type CardStep,
  type MoreItemId,
  type StartRow,
} from './cardRules';
import type { CellSize } from './pinnedDock';
import { LineTriggers } from './PromptCodes';
import { PromptMarks } from './PromptMarks';
import { Starts } from './PromptStarts';
import { useBandEnv } from './useBandEnv';
import { useCaptureSteps } from './useCaptureSteps';
import { useCardOpen } from './useCardOpen';
import { useCardPlace } from './useCardPlace';
import { usePromptTable } from './usePromptTable';

// The prompt card. It opens from the terminal menu on any row, the
// palette, or Customize… in Settings, over your prompt: 4 px above the
// row right above it in the text and lifted, 4 px above the band while
// it is pinned, and over the last row while no prompt is open. It is
// saved for the character that owns the profile.
//
// With no capture it walks you through the capture steps: the codes the
// game sent, your setting when the game sent none, or the line another
// game prints. While it reads your codes your prompt shows the line the
// game sent with the values it reads marked. Then it offers designs to
// start from, once for a profile, and the one you pick opens in the
// editor, in a window of its own (blocks/BlocksEditor.tsx). A capture you
// change later goes straight back to the editor.
//
// The card works on one session's prompt, the selected session's, and
// names that session on every call, so a save still under way when you
// select another session lands on the session it began in. MainWindow
// mounts the card again for each session a selection brings to the
// front.

/** Where the card reaches the terminal it sits over. */
export interface PromptCardHost {
  terminal: () => TerminalHandle | null;
  /** The terminal area, which the card keeps inside. */
  area: () => HTMLElement | null;
  /** The pinned band's dock, while your prompt shows pinned. */
  dock: () => HTMLElement | null;
}

interface PromptCardProps {
  /** The session whose prompt the card works on. */
  session: number;
  host: PromptCardHost;
  show: PromptShowState | null;
  cell: CellSize | null;
  /** The terminal's face, which the card sets prompts in. */
  monoFamily: string;
  themeTerminalColors: boolean;
  brightBold: boolean;
  renderer: 'xterm' | 'native';
  /** What the card was asked to open on: your prompt, or a step such as
   *  pointing at the line your game prints, as Point at your prompt
   *  again… in Settings asks. A request that comes while the card is open
   *  takes it there. */
  opening: CardRequest;
  /** Vosh reads your prompt, and the editor takes it from here. */
  onEdit: () => void;
  onClose: () => void;
}

export function PromptCard({
  session,
  host,
  show,
  cell,
  monoFamily,
  themeTerminalColors,
  brightBold,
  renderer,
  opening,
  onEdit,
  onClose,
}: PromptCardProps) {
  const cardRef = useRef<HTMLDivElement | null>(null);
  const [state, setState] = useState<PromptState | null>(null);
  const [identity, setIdentity] = useState<SessionIdentity | null>(null);
  const [active, setActive] = useState('default');
  const [knownHost, setKnownHost] = useState(false);
  const [step, setStep] = useState<CardStep | null>(null);
  const [refresh, setRefresh] = useState(0);
  const [moreAt, setMoreAt] = useState<HTMLElement | null>(null);
  const [confirmForget, setConfirmForget] = useState(false);
  const [starts, setStarts] = useState<{ presets: PromptPreset[]; designs: PromptDesign[] }>({
    presets: [],
    designs: [],
  });
  const table = usePromptTable(session);
  const { config, save } = table;
  const game = useGamePrompt();
  const env = useBandEnv(themeTerminalColors, brightBold, renderer);
  const cellW = useCellWidth(monoFamily);
  const measure = useLabelMeasure(11);
  const {
    forsaken,
    gameSent,
    codesChosen,
    openRow,
    screen,
    raw,
    body: stepBody,
    lineTriggers,
    setLineTriggers,
    resetSteps,
    changeCodes,
    chooseCodeReader,
    forget,
  } = useCaptureSteps({
    opening: opening.view,
    session,
    step,
    setStep,
    state,
    knownHost,
    game,
    config,
    save,
    setConfirmForget,
    refresh,
    env,
    cellW,
    measure,
  });

  // Open, and open again for another profile.
  useCardOpen({
    session,
    opening,
    opens: table.opens,
    take: table.take,
    forget: table.forget,
    resetSteps,
    setStep,
    setMoreAt,
    setConfirmForget,
    setState,
    setIdentity,
    setActive,
    setKnownHost,
    setRefresh,
  });

  // Point at your prompt again… in Settings, while the card is open.
  const firstRequest = useRef(opening.at);
  const asked = opening.view;
  useEffect(() => {
    if (opening.at === firstRequest.current || asked !== 'point') return;
    setStep((now) => (now === null ? now : 'point'));
  }, [opening.at, asked]);

  // The code reader you chose on another host gives it the Forsaken
  // Lands rules while the card stays open, so the game's reply to
  // prompt fills the setting's fields. Closing the card lets it go.
  useEffect(() => {
    void promptCodeReaderSet(codesChosen, session).catch(() => {});
  }, [codesChosen, session]);
  useEffect(() => () => void promptCodeReaderSet(false, session).catch(() => {}), [session]);

  // While the card reads your codes your prompt shows the line the game
  // sent, so its marks sit on it.
  const reading = step === 'codes-entry' || step === 'codes' || step === 'point' || step === 'name';
  useEffect(() => {
    if (step === null) return;
    void promptPreviewSet(reading ? { raw: true } : null, session).catch(() => {});
  }, [step, reading, session]);

  // Vosh reads your prompt and you picked a design, so the editor opens.
  const edit = useRef(onEdit);
  edit.current = onEdit;
  useEffect(() => {
    if (step === 'rest') edit.current();
  }, [step]);

  // The designs to start from, for the capture the profile holds.
  const capture = config?.capture;
  useEffect(() => {
    if (!capture || step !== 'start') return;
    let alive = true;
    const request =
      capture.kind === 'aabahran'
        ? promptCompile(
            { kind: 'aabahran', prompt: capture.prompt, fprompt: capture.fprompt },
            session,
          )
        : promptCompile(
            {
              kind: 'regex',
              lines: capture.kind === 'regex' ? capture.lines : [],
              names: capture.kind === 'regex' ? (capture.names ?? {}) : {},
            },
            session,
          );
    void Promise.all([request, promptDesignsList().catch(() => [])])
      .then(([{ presets }, designs]) => alive && setStarts({ presets, designs }))
      .catch(() => {});
    return () => {
      alive = false;
    };
  }, [capture, step, session]);

  const anchor = useCardPlace(host, cell, show, { step, refresh });

  // Focus moves into the card so the keyboard reaches it, unless a field
  // in it took focus first.
  useEffect(() => {
    const card = cardRef.current;
    if (step !== null && card && !card.contains(document.activeElement)) {
      card.focus({ preventScroll: true });
    }
  }, [step === null]); // eslint-disable-line react-hooks/exhaustive-deps

  // And stays there when the control that had it goes away, as a step
  // gives way to the next.
  const keeper = useRef<FocusKeeper | null>(null);
  useEffect(() => {
    const card = cardRef.current;
    if (!card) return;
    const kept = keepFocus(card);
    keeper.current = kept;
    return () => {
      kept.stop();
      keeper.current = null;
    };
  }, []);
  useLayoutEffect(() => keeper.current?.check());

  // Escape closes the card. A menu and the confirm dialog take it first
  // through their own handlers.
  useEscape(true, onClose);

  const more =
    config && step ? moreItems({ step, forsaken, gameSent, capture: config.capture }) : [];
  const saved = savedForName(identity, active);
  const owner = saved.replace(/^Saved for /, '');

  const runMore = (id: MoreItemId) => {
    // Focus goes back to More first, so the dialog Forget opens hands it
    // back there, and a step that keeps More keeps it.
    moreAt?.focus({ preventScroll: true });
    setMoreAt(null);
    switch (id) {
      case 'change-codes':
        changeCodes();
        return;
      case 'point':
        setStep('point');
        return;
      case 'use-codes':
        chooseCodeReader();
        return;
      case 'forget':
        setConfirmForget(true);
        return;
    }
  };

  /** The design saves first, since the editor reads the table as it
   *  opens. */
  const pick = (row: StartRow) => {
    if (!config) return;
    void save(withStart(config, row), row.text === '').then((done) => done && setStep('rest'));
  };

  return (
    <>
      {step && (
        <PromptMarks
          host={host}
          show={show}
          cell={cell}
          openRow={openRow}
          raw={raw}
          screen={screen}
          refresh={refresh}
        />
      )}
      <div
        ref={cardRef}
        className="pc-card st-controls"
        role="dialog"
        aria-label={TITLE}
        tabIndex={-1}
        style={{
          left: anchor?.left ?? 12,
          bottom: anchor?.bottom ?? 0,
          maxHeight: anchor?.maxHeight,
          visibility: anchor && step && step !== 'rest' ? 'visible' : 'hidden',
        }}
        onMouseUp={(e) => e.stopPropagation()}
      >
        <div className="pc-head">
          <h2 className="pc-title">{TITLE}</h2>
          <span className="pc-saved">{saved}</span>
          <span className="pc-spacer" />
          {more.length > 0 && (
            <IconButton
              label={OPTIONS}
              icon={<MoreIcon />}
              aria-haspopup="menu"
              aria-expanded={moreAt !== null}
              onClick={(e) => setMoreAt(moreAt ? null : e.currentTarget)}
            />
          )}
          <IconButton label="Close" icon={<CloseIcon />} onClick={onClose} />
        </div>
        <div className="pc-rule" aria-hidden="true" />
        {reading && stepBody}
        {config && step === 'start' && (
          <>
            <Starts
              {...starts}
              session={session}
              config={config}
              values={(state?.packages.length ?? 0) > 0 ? 'live' : 'sample'}
              refresh={refresh}
              env={env}
              cellW={cellW}
              onPick={pick}
            >
              <LineTriggers
                triggers={lineTriggers}
                onMove={async (moved) => {
                  await moveTriggerToPrompts(moved.name, moved.group ?? null);
                  setLineTriggers((list) =>
                    list.filter((t) => t.name !== moved.name || t.group !== moved.group),
                  );
                }}
              />
            </Starts>
            <div className="pc-rule" aria-hidden="true" />
            <div className="pc-foot">
              <span className="pc-foot-note">Until you pick one, your prompt stays as it is.</span>
              <div className="pc-foot-end">
                <Button onClick={onClose}>Not now</Button>
              </div>
            </div>
          </>
        )}
      </div>
      {moreAt && more.length > 0 && (
        <CardMenu anchor={moreAt} place="below-end" label={OPTIONS} onClose={() => setMoreAt(null)}>
          {more.map((item, i) =>
            item === 'separator' ? (
              <MenuSeparator key={`sep-${i}`} />
            ) : (
              <MenuItem
                key={item.id}
                danger={item.danger === true}
                onSelect={() => runMore(item.id)}
              >
                {item.label}
              </MenuItem>
            ),
          )}
        </CardMenu>
      )}
      {confirmForget && (
        <ConfirmDialog
          title="Remove your game's prompt?"
          body={`Vosh no longer reads your prompt for ${owner}, and the game's own prompt shows again. Vosh keeps your design.`}
          confirmLabel="Remove"
          onConfirm={forget}
          onCancel={() => setConfirmForget(false)}
        />
      )}
    </>
  );
}

const TITLE = 'Edit the prompt';
const OPTIONS = 'Prompt options';
