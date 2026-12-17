import { useCallback, useEffect, useId, useMemo, useRef, useState, type ReactNode } from 'react';
import {
  addDraftItem,
  insertDraftItemAfter,
  countPhrase,
  createDraft,
  discardDraft,
  discardTitle,
  draftChangeCount,
  draftValues,
  findDraftItem,
  isDraftDirty,
  listChangedNote,
  markAllWritten,
  nextDraftUid,
  removeDraftItem,
  replaceDraftValues,
  saveListThenPinned,
  storeChangeAction,
  updateDraftItem,
  type Draft,
  type KindNoun,
  type SavedWrite,
  type SaveProblem,
} from '../../automation/automationDraft';
import {
  buildSections,
  filterSections,
  isFiltering,
  neighborUid,
  sectionKeyOf,
  sectionOrder,
  visibleOrder,
  type ListEntry,
} from '../../automation/automationList';
import { automationSaveError } from '../../automation/automationRecords';
import { moveClashes, moveClashNote, sharedGroup } from '../../automation/groupMoves';
import {
  allPick,
  groupPick,
  NO_PICK,
  prunePick,
  rangePick,
  startPick,
  togglePick,
  type ListPick,
} from '../../automation/listPick';
import { copyTargets, copyToProfiles, renameGroup, type CopyTarget } from '../../ipc/automation';
import { profileDisplayName } from '../../lib/characterProfiles';
import { useEscape } from '../../lib/escapeStack';
import { scrollWithin } from '../../lib/scrollWithin';
import { Button } from '../../ui';
import { ConfirmDialog } from '../../ui/ConfirmDialog';
import type { MenuPlacement } from '../../ui/MenuSurface';
import { getShownProfile, isShownHeld, subscribeShownMoves, useProfileHold } from '../shownProfile';
import { BatchCard } from './BatchCard';
import { CopyDialog } from './CopyDialog';
import { GroupNameField } from './GroupNameField';
import { HeadingMenu } from './HeadingMenu';
import { ItemList, type ListPicking, type PinnedEntry } from './ItemList';
import { JsonPanel } from './JsonPanel';
import { RowMenu } from './RowMenu';
import { SaveBar, type SaveStatus } from './SaveBar';
import type { DirtyReport, KindSpec } from './types';
import { useGroupChoices } from './useGroupChoices';
import { useGroupSwitches } from './useGroupSwitches';
import { useListFolds } from './useListFolds';

/** A block pinned above the list with its own detail and its own
 *  draft, like the Tick in Timers. Save and Discard cover it too. */
export interface PinnedPart extends PinnedEntry {
  dirty: boolean;
  /** How the discard dialog names it, like `the tick`. */
  phrase: string;
  validate?: () => string | null;
  save: () => Promise<void>;
  discard: () => void;
  render: () => ReactNode;
}

interface DraftEditorProps<T> {
  spec: KindSpec<T>;
  /** The JSON view is open. */
  json: boolean;
  onJson: (open: boolean) => void;
  onDirty: (report: DirtyReport | null) => void;
  onError: (message: string | null) => void;
  pinned?: PinnedPart | null;
  /** Select the pinned block each time this goes up. */
  pinnedSeq?: number;
  /** Select the item with this key, by linkKeyOf or else keyOf, and
   *  bring its row into view each time `seq` goes up, as a deep link
   *  asks. */
  selectKey?: { key: string; seq: number } | null;
  /** Set the filter to `text` each time `seq` goes up, as a link asks. */
  filterTo?: { text: string; seq: number } | null;
  /** More on the left of the save bar, given the draft and its setter. */
  barExtra?: (draft: Draft<T>, setDraft: (next: Draft<T>) => void) => ReactNode;
  /** The list rows that carry the warn ring while they are on, by name,
   *  each with why, for a reader. */
  warnNotes?: ReadonlyMap<string, string>;
  /** Every character shares this list, see `EditorProps.shared`. */
  shared?: boolean;
}

const SAVED_MS = 2000;
const JSON_PARSE_MS = 150;

/** What stopped the last Save, as the save bar shows it. `uids` are the
 *  rows the list marks. `check` is set for a problem the list itself
 *  has, which goes away as you fix it. */
interface SaveError {
  message: string;
  uids: readonly string[];
  check: boolean;
}

const NO_UIDS: readonly string[] = [];

/** The lists a group's name reaches, by their `KindSpec.id`. */
const GROUP_LISTS = ['triggers', 'aliases', 'macros', 'timers'];

/** How many of `entries` name `group` as a word in their text, like a
 *  command that says `#group Maren off`. */
function mentionsOf(entries: readonly ListEntry[], group: string): number {
  const word = group.toLowerCase().replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const re = new RegExp(`(^|[^\\p{L}\\p{N}_])${word}($|[^\\p{L}\\p{N}_])`, 'u');
  return entries.filter((e) => re.test(e.text)).length;
}

/** `pick` over a draft loaded again: each checked row by its key, so a
 *  Save keeps what you checked. */
function remapPick<T>(
  pick: ListPick,
  before: Draft<T> | null,
  after: Draft<T>,
  keyOf: (value: T) => string,
): ListPick {
  if (!pick.on || !before) return pick;
  const byKey = new Map(after.items.map((item) => [keyOf(item.value), item.uid]));
  const follow = (uid: string): string | undefined => {
    const item = findDraftItem(before, uid);
    return item ? byKey.get(keyOf(item.value)) : undefined;
  };
  const uids = pick.uids.flatMap((uid) => follow(uid) ?? []);
  const anchor = (pick.anchor !== null ? follow(pick.anchor) : undefined) ?? uids[0] ?? null;
  return { on: true, uids, anchor };
}

/** `problem` about the draft values, with the uids of the items it
 *  names, in list order. */
function errorOf<T>(problem: SaveProblem, draft: Draft<T>): SaveError {
  const uids = problem.at.flatMap((at) => {
    const item = draft.items[at];
    return item ? [item.uid] : [];
  });
  return { message: problem.message, uids, check: true };
}

/** One kind's list, detail card, and save bar over a draft. The draft
 *  loads when the editor mounts, from the profile Settings shows. Save
 *  validates, writes it through the kind's API to that profile, and
 *  loads it again, so the page shows what the store kept. Discard puts
 *  the last load back, or the list as the store holds it now when it
 *  changed elsewhere while you edited. Unsaved changes hold the profile
 *  (shownProfile.ts), so a selection that brings another profile to the
 *  front waits for Save or Discard, and the list loads that profile's
 *  once Settings moves. */
export function DraftEditor<T>({
  spec,
  json,
  onJson,
  onDirty,
  onError,
  pinned = null,
  pinnedSeq = 0,
  selectKey = null,
  filterTo = null,
  barExtra,
  warnNotes,
  shared = false,
}: DraftEditorProps<T>) {
  const [draft, setDraftState] = useState<Draft<T> | null>(null);
  const [selected, setSelected] = useState<string | null>(null);
  const [fresh, setFresh] = useState<string | null>(null);
  const [filter, setFilter] = useState('');
  const [busy, setBusy] = useState(false);
  const [justSaved, setJustSaved] = useState(false);
  const [revealSeq, setRevealSeq] = useState(0);
  const [jsonText, setJsonText] = useState('');
  const [jsonBad, setJsonBad] = useState(false);
  const [saveError, setSaveError] = useState<SaveError | null>(null);
  /** The rows checked for one change to them all, while picking is on. */
  const [pick, setPick] = useState<ListPick>(NO_PICK);
  /** A row's menu, on the row it opened on. */
  const [menu, setMenu] = useState<{ uid: string; at: MenuPlacement } | null>(null);
  /** The items Copy to other profiles… asks about, as the JSON view writes
   *  them, and the profiles that can take them. */
  const [copying, setCopying] = useState<{
    /** The rows you asked to copy, joined, which the line after names. */
    key: string;
    /** The rows that copy, which leaves out what a preset added. */
    uids: readonly string[];
    json: string;
    targets: CopyTarget[];
  } | null>(null);
  /** What the last copy did, under the card of the items it copied. */
  const [copied, setCopied] = useState<{ key: string; text: string } | null>(null);
  /** Goes up when a row's menu asks for New group…, so the Group field
   *  of the card takes focus once it shows. */
  const [groupFocusSeq, setGroupFocusSeq] = useState(0);
  /** A group heading's menu, on the group it opened on. */
  const [headingMenu, setHeadingMenu] = useState<{ group: string; at: MenuPlacement } | null>(null);
  /** The group whose heading shows a name field. */
  const [renaming, setRenaming] = useState<string | null>(null);
  /** A rename onto a group you have, waiting for you to confirm it. */
  const [mergeAsk, setMergeAsk] = useState<{ from: string; to: string } | null>(null);
  /** The last rename, which leaves a note under the group's heading. */
  const [renamed, setRenamed] = useState<{ from: string; to: string } | null>(null);
  /** The heading a rename just named, which takes focus once it shows. */
  const [focusHeading, setFocusHeading] = useState<{ group: string; seq: number } | null>(null);
  const canPick = spec.regroup !== undefined;
  const errorId = useId();
  const draftRef = useRef<Draft<T> | null>(null);
  const selectedRef = useRef<string | null>(null);
  const pinnedUid = pinned?.uid ?? null;
  const pinnedUidRef = useRef<string | null>(pinnedUid);
  const jsonTimer = useRef<number | undefined>(undefined);
  /** A save is writing. Store changes wait for the load that ends it. */
  const savingRef = useRef(false);
  /** Counts each load, so only the newest lands. */
  const loadsRef = useRef(0);
  /** The store changed while the draft held unsaved edits, so the last
   *  load no longer matches it. */
  const staleRef = useRef(false);
  const bodyRef = useRef<HTMLDivElement | null>(null);
  /** Goes up after each delete, so focus moves once the list redraws. */
  const [deleteSeq, setDeleteSeq] = useState(0);
  const afterDeleteRef = useRef<string | null>(null);
  const folds = useListFolds(spec.id, filter);
  const groupSwitches = useGroupSwitches(spec.groups ?? null, draft?.saved, onError);
  /** The selection when the filter took its first letter. */
  const filterFromRef = useRef<string | null>(null);

  const setDraft = useCallback((next: Draft<T> | null) => {
    draftRef.current = next;
    setDraftState(next);
  }, []);

  useEffect(() => {
    selectedRef.current = selected;
  }, [selected]);

  useEffect(() => {
    pinnedUidRef.current = pinnedUid;
  }, [pinnedUid]);

  const selectedKey = useCallback((): string | null => {
    const d = draftRef.current;
    const uid = selectedRef.current;
    if (!d || uid === null) return null;
    const item = findDraftItem(d, uid);
    return item ? spec.keyOf(item.value) : null;
  }, [spec]);

  // Load `profile`'s list, the profile Settings shows unless named, and
  // keep the selection on the same item by its natural key.
  const load = useCallback(
    async (keepKey: string | null, profile: string | undefined = getShownProfile()) => {
      const mine = ++loadsRef.current;
      const values = await spec.load(profile);
      if (mine !== loadsRef.current) return;
      const next = createDraft(values);
      const before = draftRef.current;
      staleRef.current = false;
      setDraft(next);
      setPick((p) => remapPick(p, before, next, spec.keyOf));
      if (spec.json) setJsonText(spec.json.toText(values));
      setJsonBad(false);
      setSelected((prev) => {
        if (prev !== null && prev === pinnedUidRef.current) return prev;
        if (keepKey === null) return null;
        return next.items.find((item) => spec.keyOf(item.value) === keepKey)?.uid ?? null;
      });
    },
    [spec, setDraft],
  );

  useEffect(() => {
    let cancelled = false;
    load(null).catch((e) => {
      if (!cancelled) onError(automationSaveError(e));
    });
    return () => {
      cancelled = true;
    };
  }, [load, onError]);

  // Settings moved to another profile, so load its list. Unsaved
  // changes held the profile until now, so the draft is clean.
  useEffect(
    () =>
      subscribeShownMoves(() => {
        // What you checked was another profile's.
        setPick(NO_PICK);
        void load(selectedKey()).catch((e) => onError(automationSaveError(e)));
      }),
    [load, selectedKey, onError],
  );

  // The store changed outside the page, like #trigger in the main
  // window or a script. Follow it while the draft is clean. With unsaved
  // changes, keep them and say so. Save applies them over the new list.
  // While Settings holds its profile the change is to the profile in
  // front, another one.
  useEffect(() => {
    if (!spec.subscribe) return;
    let cancelled = false;
    let unsub: (() => void) | undefined;
    void spec
      .subscribe(() => {
        const d = draftRef.current;
        if (cancelled || !d || isShownHeld()) return;
        const action = storeChangeAction({ dirty: isDraftDirty(d), saving: savingRef.current });
        if (action === 'reload') {
          void load(selectedKey()).catch(() => {});
        } else if (action === 'warn') {
          staleRef.current = true;
          onError(listChangedNote(spec.noun));
        }
      })
      .then((fn) => {
        if (cancelled) fn();
        else unsub = fn;
      })
      .catch(() => {});
    return () => {
      cancelled = true;
      unsub?.();
    };
  }, [spec, load, selectedKey, onError]);

  const entryCache = useMemo(() => new WeakMap<object, Omit<ListEntry, 'uid'>>(), []);
  const entries = useMemo<ListEntry[]>(() => {
    if (!draft) return [];
    return draft.items.map((item) => {
      const key = item.value as unknown as object;
      let entry = entryCache.get(key);
      if (!entry) {
        entry = spec.entry(item.value);
        entryCache.set(key, entry);
      }
      return { uid: item.uid, ...entry };
    });
  }, [draft, spec, entryCache]);
  // The warn notes of the rows, by uid, like an alias another group's
  // alias of its name covers.
  const byName = groupSwitches?.byName;
  const rowNotes = useMemo(() => {
    const notes = new Map<string, string>();
    if (!draft || !spec.rowNotes) return notes;
    const values = draft.items.map((item) => item.value);
    const groupOn = (group: string) => byName?.get(group)?.enabled ?? true;
    spec.rowNotes(values, groupOn).forEach((note, at) => {
      if (note) notes.set(draft.items[at].uid, note);
    });
    return notes;
  }, [draft, spec, byName]);
  const errorUids = useMemo(() => new Set(saveError?.uids ?? NO_UIDS), [saveError]);

  // A problem the list has stays in the save bar while you fix it, and
  // follows your edits: it names what is still wrong, and goes once
  // nothing is.
  useEffect(() => {
    if (!draft || !saveError?.check) return;
    const problem = spec.validate?.(draftValues(draft)) ?? null;
    if (!problem) {
      setSaveError(null);
      return;
    }
    const next = errorOf(problem, draft);
    if (
      next.message !== saveError.message ||
      next.uids.length !== saveError.uids.length ||
      next.uids.some((uid, i) => uid !== saveError.uids[i])
    ) {
      setSaveError(next);
    }
  }, [draft, saveError, spec]);

  const allSections = useMemo(() => buildSections(entries), [entries]);
  const sections = useMemo(() => filterSections(allSections, filter), [allSections, filter]);
  // The rows you can see. A folded group's rows leave it.
  const order = useMemo(
    () => [...(pinned ? [pinned.uid] : []), ...visibleOrder(sections, folds.folded)],
    [pinned, sections, folds.folded],
  );

  // Keep a selection when none is set or the selected item is gone: the
  // first row you can see, else the first row a folded group hides. A
  // selection then exists whenever a row does, so opening a group never
  // picks one, and the heading that hides it takes Tab.
  useEffect(() => {
    if (!draft) return;
    const exists =
      selected !== null &&
      ((pinned !== null && selected === pinned.uid) || findDraftItem(draft, selected));
    if (!exists) setSelected(order[0] ?? sectionOrder(sections)[0] ?? null);
  }, [draft, selected, order, pinned, sections]);

  // Select the pinned block once per request, as soon as it has loaded.
  const pinnedSeqDone = useRef(0);
  useEffect(() => {
    if (!pinnedSeq || pinnedUid === null || pinnedSeqDone.current === pinnedSeq) return;
    pinnedSeqDone.current = pinnedSeq;
    setPick(NO_PICK);
    setSelected(pinnedUid);
  }, [pinnedSeq, pinnedUid]);

  // Select the item a link names once per request, as soon as the list
  // has loaded.
  const selectSeqDone = useRef(0);
  useEffect(() => {
    if (!selectKey || !draft || selectSeqDone.current === selectKey.seq) return;
    selectSeqDone.current = selectKey.seq;
    const linkKey = spec.linkKeyOf ?? spec.keyOf;
    const item = draft.items.find((i) => linkKey(i.value) === selectKey.key);
    if (!item) return;
    setFilter('');
    setPick(NO_PICK);
    setSelected(item.uid);
    reveal(item.uid);
    // reveal reads the draft through its ref.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selectKey, draft, spec]);

  // Set the filter a link names once per request.
  const filterSeqDone = useRef(0);
  useEffect(() => {
    if (!filterTo || filterSeqDone.current === filterTo.seq) return;
    filterSeqDone.current = filterTo.seq;
    setFilter(filterTo.text);
  }, [filterTo]);

  const count = draft ? draftChangeCount(draft) : 0;

  // The list went clean while it was behind the store, after Discard or
  // after you undid your edits. Catch up with the store now.
  useEffect(() => {
    if (count > 0 || !staleRef.current) return;
    staleRef.current = false;
    onError(null);
    void load(selectedKey()).catch((e) => onError(automationSaveError(e)));
  }, [count, load, selectedKey, onError]);

  const pinnedDirty = pinned?.dirty ?? false;
  const dirty = count > 0 || pinnedDirty;
  useProfileHold(dirty);
  const title = dirty
    ? discardTitle([
        count > 0 ? countPhrase(count, spec.noun) : '',
        pinnedDirty && pinned ? pinned.phrase : '',
      ])
    : null;

  useEffect(() => {
    onDirty(title ? { title, body: 'Vosh keeps what you saved last.' } : null);
  }, [title, onDirty]);
  useEffect(() => () => onDirty(null), [onDirty]);

  useEffect(() => {
    if (dirty) setJustSaved(false);
  }, [dirty]);
  useEffect(() => {
    if (!justSaved) return;
    const id = window.setTimeout(() => setJustSaved(false), SAVED_MS);
    return () => window.clearTimeout(id);
  }, [justSaved]);

  useEffect(() => () => window.clearTimeout(jsonTimer.current), []);

  // The pinned block never picks, so moving to it stops picking.
  const onSelect = useCallback((uid: string) => {
    setSelected(uid);
    if (uid === pinnedUidRef.current) setPick(NO_PICK);
  }, []);

  // A row that left the draft leaves what you checked.
  useEffect(() => {
    if (!draft) return;
    setPick((p) => prunePick(p, (uid) => findDraftItem(draft, uid) !== undefined));
  }, [draft]);

  useEscape(
    pick.on,
    () => setPick(NO_PICK),
    // An open list of groups closes before picking stops.
    () => document.querySelector('.st-combo-input[aria-expanded="true"]'),
  );

  // The rows you can check: the ones you can see, less the pinned block.
  const rowOrder = useMemo(() => order.filter((uid) => uid !== pinnedUid), [order, pinnedUid]);
  const checked = useMemo(() => new Set(pick.uids), [pick.uids]);
  const picking = useMemo<ListPicking | null>(() => {
    if (!canPick) return null;
    /** The row you were on, while you can see it. A row the filter or
     *  a folded group hides never joins what you pick unseen. */
    const leadRow = (): string | null =>
      selectedRef.current !== null && rowOrder.includes(selectedRef.current)
        ? selectedRef.current
        : null;
    return {
      on: pick.on,
      checked,
      row: (uid, how) => {
        const lead = leadRow();
        setPick((p) =>
          how === 'range' ? rangePick(p, uid, rowOrder, lead) : togglePick(p, uid, lead),
        );
        setSelected(uid);
      },
      group: (uids, check) => setPick((p) => groupPick(p, uids, check)),
      all: () => setPick(allPick(rowOrder)),
      start: () => setPick(startPick(leadRow())),
      end: () => setPick(NO_PICK),
    };
  }, [canPick, pick.on, checked, rowOrder]);

  // The Group field of the card, once New group… asks for it.
  useEffect(() => {
    if (groupFocusSeq === 0) return;
    bodyRef.current?.querySelector<HTMLElement>('.st-auto-detail [data-group-field]')?.focus();
  }, [groupFocusSeq]);

  const update = (uid: string) => (fn: (value: T) => T) => {
    const d = draftRef.current;
    if (d) setDraft(updateDraftItem(d, uid, fn));
  };

  /** Open the group that holds an item, as the draft has it now. */
  const openGroupOf = (uid: string) => {
    const d = draftRef.current;
    const item = d ? findDraftItem(d, uid) : undefined;
    if (item) folds.open(sectionKeyOf(spec.entry(item.value)));
  };

  /** Bring an item's row into view, opening its group when folded. */
  const reveal = (uid: string) => {
    openGroupOf(uid);
    setRevealSeq((n) => n + 1);
  };

  // While the filter has text every group with a match shows open.
  // Clearing it folds them again, all but the group of a row you picked
  // from the matches, which stays open so its row still shows.
  const onFilter = (value: string) => {
    const was = isFiltering(filter);
    const now = isFiltering(value);
    if (!was && now) filterFromRef.current = selected;
    if (was && !now && selected !== null && selected !== filterFromRef.current) {
      openGroupOf(selected);
    }
    setFilter(value);
  };

  const onNew = () => {
    const d = draftRef.current;
    if (!d || !spec.blank) return;
    const uid = nextDraftUid();
    setDraft(addDraftItem(d, spec.blank(), uid));
    setFilter('');
    // The new item's card shows in place of the card for picked rows.
    setPick(NO_PICK);
    setSelected(uid);
    setFresh(uid);
    reveal(uid);
  };

  // The copy lands right below the original, selected and open, to
  // change before you save.
  const onDuplicate = (uid: string) => {
    const d = draftRef.current;
    const item = d ? findDraftItem(d, uid) : undefined;
    if (!d || !item || !spec.duplicate) return;
    const copy = spec.duplicate(
      item.value,
      d.items.map((i) => i.value),
    );
    const next = nextDraftUid();
    setDraft(insertDraftItemAfter(d, uid, copy, next));
    setFilter('');
    setSelected(next);
    setFresh(next);
    reveal(next);
  };

  const onDelete = (uid: string) => {
    const d = draftRef.current;
    if (!d) return;
    const rows = order.filter((u) => !pinned || u !== pinned.uid);
    // With no row left beside it, the pinned block takes the selection.
    const next = neighborUid(rows, uid) ?? pinned?.uid ?? null;
    setSelected(next);
    setDraft(removeDraftItem(d, uid));
    afterDeleteRef.current = next;
    setDeleteSeq((n) => n + 1);
  };

  /** `uids` in the order the list keeps them. */
  const inListOrder = (uids: readonly string[]): string[] => {
    const d = draftRef.current;
    if (!d) return [];
    const want = new Set(uids);
    return d.items.filter((item) => want.has(item.uid)).map((item) => item.uid);
  };

  /** Apply `fn` to each of `uids` that `can` allows, as one draft change. */
  const updateEach = (
    uids: readonly string[],
    fn: (value: T) => T,
    can?: (value: T) => boolean,
  ) => {
    const d = draftRef.current;
    if (!d) return;
    let next = d;
    for (const uid of uids) {
      next = updateDraftItem(next, uid, (v) => (can && !can(v) ? v : fn(v)));
    }
    setDraft(next);
  };

  // A move opens the group the items went to and shows the row you
  // were on, or the first that moved.
  const moveItems = (uids: readonly string[], group: string) => {
    const regroup = spec.regroup;
    if (!regroup || uids.length === 0) return;
    updateEach(uids, (v) => regroup(v, group));
    const lead = selectedRef.current;
    const shown = lead !== null && uids.includes(lead) ? lead : uids[0];
    setSelected(shown);
    reveal(shown);
  };

  const turnItems = (uids: readonly string[], on: boolean) => {
    const turn = spec.turn;
    if (turn) updateEach(uids, (v) => turn(v, on), spec.canTurn);
  };

  /** Whether `uids` are the rows you checked, as from the card or a
   *  checked row's menu, and not one row outside them. */
  const arePicked = (uids: readonly string[]) => pick.on && uids.every((uid) => checked.has(uid));

  // Each copy lands right below its original. Copies of the rows you
  // checked are what you have checked after, and the copy of one row
  // opens, leaving your checks as they were while you pick.
  const copyJson = shared ? undefined : spec.copy;
  /** Whether `value` copies. What a preset added is what you can't
   *  delete, and its preset brings it to any profile that turns it on. */
  const copies = (value: T) => spec.canDelete?.(value) ?? true;
  /** Ask which profiles take copies of `uids`, as the draft has them. */
  const copyItems = (uids: readonly string[]) => {
    const d = draftRef.current;
    if (!d || !copyJson) return;
    const picked = uids.flatMap((uid) => {
      const item = findDraftItem(d, uid);
      return item && copies(item.value) ? [item] : [];
    });
    if (picked.length === 0) return;
    const json = copyJson(picked.map((item) => item.value));
    copyTargets(spec.id, json, getShownProfile()).then(
      (targets) =>
        setCopying({ key: uids.join(' '), uids: picked.map((i) => i.uid), json, targets }),
      (e: unknown) => onError(`Vosh couldn't read your other profiles. ${String(e)}`),
    );
  };
  const finishCopy = (profiles: string[], replace: boolean) => {
    const ask = copying;
    if (!ask) return;
    setCopying(null);
    copyToProfiles(spec.id, ask.json, profiles, replace).then(
      (counts) =>
        setCopied({
          key: ask.key,
          text: copiedLine(profiles, counts, ask.uids.length),
        }),
      (e: unknown) => onError(`Vosh couldn't copy them. ${String(e)}`),
    );
  };
  const duplicateItems = (uids: readonly string[]) => {
    const d = draftRef.current;
    if (!d || !spec.duplicate) return;
    let next = d;
    const copies: string[] = [];
    for (const uid of inListOrder(uids)) {
      const item = findDraftItem(next, uid);
      if (!item) continue;
      const copy = spec.duplicate(
        item.value,
        next.items.map((i) => i.value),
      );
      const copyUid = nextDraftUid();
      next = insertDraftItemAfter(next, uid, copy, copyUid);
      copies.push(copyUid);
    }
    if (copies.length === 0) return;
    setDraft(next);
    setFilter('');
    if (arePicked(uids)) setPick({ on: true, uids: copies, anchor: copies[0] });
    else if (!pick.on) setFresh(copies[0]);
    setSelected(copies[0]);
    reveal(copies[0]);
  };

  // Deleting the rows you checked stops picking, and the row after the
  // last one deleted opens. Deleting one row outside them keeps your
  // checks.
  const deleteItems = (uids: readonly string[]) => {
    const d = draftRef.current;
    if (!d) return;
    const gone = inListOrder(uids).filter((uid) => {
      const item = findDraftItem(d, uid);
      return (
        item !== undefined &&
        spec.deleteLabel !== undefined &&
        (spec.canDelete?.(item.value) ?? true)
      );
    });
    if (gone.length === 0) return;
    const goneSet = new Set(gone);
    const last = Math.max(...gone.map((uid) => rowOrder.indexOf(uid)));
    const after = rowOrder.slice(last + 1).find((uid) => !goneSet.has(uid));
    const before = [...rowOrder.slice(0, Math.max(0, last))]
      .reverse()
      .find((uid) => !goneSet.has(uid));
    const next = after ?? before ?? pinned?.uid ?? null;
    let draftAfter = d;
    for (const uid of gone) draftAfter = removeDraftItem(draftAfter, uid);
    if (arePicked(uids)) setPick(NO_PICK);
    setSelected(next);
    setDraft(draftAfter);
    afterDeleteRef.current = next;
    setDeleteSeq((n) => n + 1);
  };

  /** The rows a menu or the card acts on: what you checked, when the
   *  row is one of them, else the row alone. */
  const targetsOf = (uid: string): string[] =>
    pick.on && checked.has(uid) ? inListOrder(pick.uids) : [uid];

  const onRowMenu = useCallback(
    (uid: string, at: MenuPlacement) => {
      // A right click on a row you did not pick opens it, as a plain
      // click would, so its card shows what the menu acts on.
      if (!pick.on) setSelected(uid);
      setMenu({ uid, at });
    },
    [pick.on],
  );

  // A rename acts on the store at once, as a group's switch does, and
  // reaches every list. The list loads again after it, keeping the row
  // you were on under the group's new name. A new name that is a group
  // already asks first.
  const renameTo = async (from: string, to: string, merge: boolean): Promise<boolean> => {
    const d = draftRef.current;
    const uid = selectedRef.current;
    const item = d && uid !== null ? findDraftItem(d, uid) : undefined;
    const regroup = spec.regroup;
    const keep = item
      ? spec.keyOf(
          regroup && spec.entry(item.value).group === from ? regroup(item.value, to) : item.value,
        )
      : null;
    try {
      const done = await renameGroup(from, to, merge, getShownProfile());
      if (done.outcome === 'exists') {
        // The field keeps the name you typed while the dialog asks.
        setMergeAsk({ from, to });
        return false;
      }
      const others = GROUP_LISTS.filter((list) => list !== spec.id);
      folds.rename(sectionKeyOf({ group: from }), sectionKeyOf({ group: to }), merge, others);
      onError(null);
      setRenamed(done.items > 0 ? { from, to } : null);
      await load(keep);
      setRenaming(null);
      setFocusHeading((prev) => ({ group: to, seq: (prev?.seq ?? 0) + 1 }));
      return true;
    } catch (e) {
      onError(automationSaveError(e));
      return false;
    }
  };

  const onHeadingMenu = useCallback((group: string, at: MenuPlacement) => {
    setHeadingMenu({ group, at });
  }, []);

  // The renamed heading takes the focus the field had.
  useEffect(() => {
    if (!focusHeading) return;
    const key = sectionKeyOf({ group: focusHeading.group });
    const el = bodyRef.current?.querySelector<HTMLElement>(`[data-fold="${CSS.escape(key)}"]`);
    el?.focus({ preventScroll: true });
    scrollWithin(el, { block: 'nearest' });
  }, [focusHeading]);

  // An edit ends the note a rename left, since the list it counted moved on.
  useEffect(() => {
    if (count > 0) setRenamed(null);
  }, [count]);

  // Delete removes the card that held focus, the button included. Put
  // focus on the row that took the deleted one's place, else the row
  // that is selected, else the filter, so it never drops to the page.
  useEffect(() => {
    if (deleteSeq === 0) return;
    const body = bodyRef.current;
    if (!body) return;
    const uid = afterDeleteRef.current;
    const row =
      (uid !== null
        ? body.querySelector<HTMLElement>(`.st-auto-row[data-uid="${CSS.escape(uid)}"]`)
        : null) ?? body.querySelector<HTMLElement>('.st-auto-row[aria-current]');
    const target = row ?? body.querySelector<HTMLElement>('.st-auto-filter input');
    // Focus alone would scroll every box above the target. Move only
    // the box that holds it.
    target?.focus({ preventScroll: true });
    scrollWithin(target, { block: 'nearest' });
  }, [deleteSeq]);

  // JSON edits reach the draft after a short pause. Take the text
  // still waiting now, or say it does not read.
  const jsonPending = useRef<string | null>(null);
  const applyJson = (text: string): boolean => {
    jsonPending.current = null;
    window.clearTimeout(jsonTimer.current);
    const d = draftRef.current;
    const values = d ? (spec.json?.fromText(text, draftValues(d)) ?? null) : null;
    if (!values || !d) {
      setJsonBad(true);
      return false;
    }
    setJsonBad(false);
    setDraft(replaceDraftValues(d, values, spec.keyOf));
    return true;
  };

  const onDiscard = () => {
    jsonPending.current = null;
    window.clearTimeout(jsonTimer.current);
    const d = draftRef.current;
    if (d) {
      const restored = discardDraft(d);
      setDraft(restored);
      if (spec.json) setJsonText(spec.json.toText(draftValues(restored)));
    }
    setJsonBad(false);
    pinned?.discard();
    setSaveError(null);
    onError(null);
  };

  const onSave = async () => {
    if (jsonPending.current !== null && !applyJson(jsonPending.current)) return;
    const d = draftRef.current;
    if (!d || busy) return;
    const listProblem = spec.validate?.(draftValues(d)) ?? null;
    if (listProblem) {
      // Mark the rows it names and select the first, so its card shows
      // what to fix.
      const error = errorOf(listProblem, d);
      setSaveError(error);
      const first = error.uids[0];
      if (first !== undefined) {
        setFilter('');
        setPick(NO_PICK);
        setSelected(first);
        reveal(first);
      }
      return;
    }
    const pinnedProblem = pinned?.validate?.() ?? null;
    if (pinnedProblem) {
      setSaveError({ message: pinnedProblem, uids: NO_UIDS, check: false });
      return;
    }
    setSaveError(null);
    onError(null);
    setBusy(true);
    savingRef.current = true;
    // The profile Settings shows, which the unsaved changes hold, so the
    // save and the load after it reach it whatever the selection is now.
    const profile = getShownProfile();
    // Each item the store took, for a Save that fails before the list
    // loads again.
    const writes: SavedWrite<T>[] = [];
    let reloaded = false;
    try {
      await saveListThenPinned({
        list: isDraftDirty(d) ? () => spec.save(d, (write) => writes.push(write), profile) : null,
        pinned: pinned?.dirty ? () => pinned.save() : null,
        reload: async () => {
          await load(selectedKey(), profile);
          reloaded = true;
        },
      });
      setJustSaved(true);
    } catch (e) {
      // Keep your unsaved changes, and mark what the store took as saved
      // so the next Save sends only the rest and makes nothing twice.
      const current = draftRef.current;
      if (!reloaded && current && writes.length > 0) setDraft(markAllWritten(current, writes));
      setSaveError({ message: automationSaveError(e), uids: NO_UIDS, check: false });
    } finally {
      savingRef.current = false;
      setBusy(false);
    }
  };

  const onJsonText = (text: string) => {
    setJsonText(text);
    jsonPending.current = text;
    window.clearTimeout(jsonTimer.current);
    jsonTimer.current = window.setTimeout(() => applyJson(text), JSON_PARSE_MS);
  };

  const openJson = () => {
    const d = draftRef.current;
    if (d && spec.json) setJsonText(spec.json.toText(draftValues(d)));
    setJsonBad(false);
    onJson(true);
  };

  const status: SaveStatus = dirty ? 'dirty' : justSaved ? 'saved' : 'clean';
  const selectedItem = draft && selected !== null ? findDraftItem(draft, selected) : undefined;
  const showingPinned = pinned !== null && selected === pinned.uid;
  const jsonOpen = json && spec.json !== undefined;

  const entryByUid = useMemo(() => new Map(entries.map((e) => [e.uid, e])), [entries]);
  const draftGroups = useMemo(() => entries.map((e) => e.group), [entries]);
  const groups = useGroupChoices(draft?.saved, draftGroups);

  /** What the card and the menu say and can do for `uids`. */
  const facts = (uids: readonly string[]) => {
    const items = draft ? draft.items.filter((item) => uids.includes(item.uid)) : [];
    const turnable = items.filter((i) => spec.turn && (spec.canTurn?.(i.value) ?? true));
    const isOn = (uid: string) => entryByUid.get(uid)?.enabled ?? false;
    return {
      count: items.length,
      on: items.filter((i) => isOn(i.uid)).length,
      turnable: turnable.length,
      turnableOn: turnable.filter((i) => isOn(i.uid)).length,
      deletable:
        spec.deleteLabel === undefined
          ? 0
          : items.filter((i) => spec.canDelete?.(i.value) ?? true).length,
      copyable: copyJson ? items.filter((i) => copies(i.value)).length : 0,
      shared: sharedGroup(items.map((i) => entryByUid.get(i.uid)?.group ?? '')),
    };
  };

  /** What a move of `uids` to `group` would leave two of in one group. */
  const clashNoteFor = (uids: readonly string[]) => (group: string) => {
    const regroup = spec.regroup;
    if (!draft || !regroup) return null;
    const moved = new Set<number>();
    draft.items.forEach((item, i) => {
      if (uids.includes(item.uid)) moved.add(i);
    });
    const clashes = moveClashes(
      draftValues(draft),
      moved,
      group,
      regroup,
      spec.keyOf,
      (v) => spec.entry(v).name || `Untitled ${spec.noun.one}`,
    );
    return moveClashNote(spec.noun, clashes, group);
  };

  let detail: ReactNode = null;
  if (canPick && pick.on) {
    const uids = inListOrder(pick.uids);
    const f = facts(uids);
    detail = (
      <BatchCard
        noun={spec.noun}
        count={f.count}
        on={f.on}
        turnable={f.turnable}
        turnableOn={f.turnableOn}
        deletable={f.deletable}
        hidden={uids.filter((uid) => !rowOrder.includes(uid)).length}
        shared={f.shared}
        groups={groups}
        clashNote={clashNoteFor(uids)}
        onMove={(group) => moveItems(uids, group)}
        onTurn={(on) => turnItems(uids, on)}
        onDuplicate={spec.duplicate ? () => duplicateItems(uids) : null}
        onCopy={f.copyable > 0 ? () => copyItems(uids) : null}
        copied={copied?.key === uids.join(' ') ? copied.text : null}
        footnote={shared ? sharedLine(spec.noun, f.count) : null}
        onDelete={() => deleteItems(uids)}
        onDone={() => setPick(NO_PICK)}
      />
    );
  } else if (showingPinned) {
    detail = pinned.render();
  } else if (selectedItem) {
    const uid = selectedItem.uid;
    const canDelete =
      spec.deleteLabel !== undefined && (spec.canDelete?.(selectedItem.value) ?? true);
    const canDuplicate = spec.duplicateLabel !== undefined && spec.duplicate !== undefined;
    const canCopyItem = copyJson !== undefined && copies(selectedItem.value);
    detail = (
      <div key={uid} className="st-auto-detail-inner">
        {spec.renderDetail({
          uid,
          value: selectedItem.value,
          update: update(uid),
          fresh: fresh === uid,
          revealInList: () => reveal(uid),
          note: rowNotes.get(uid),
          groups,
        })}
        {(canDelete || canDuplicate || canCopyItem) && (
          <div className="st-auto-detail-actions">
            {canDuplicate && (
              <Button onClick={() => onDuplicate(uid)}>{spec.duplicateLabel}</Button>
            )}
            {canCopyItem && (
              <Button onClick={() => copyItems([uid])}>Copy to other profiles…</Button>
            )}
            {canDelete && (
              <Button variant="danger" onClick={() => onDelete(uid)}>
                {spec.deleteLabel}
              </Button>
            )}
          </div>
        )}
        {copied?.key === uid && (
          <p className="st-auto-batch-hint" role="status">
            {copied.text}
          </p>
        )}
        {shared && <p className="st-auto-batch-hint">{sharedLine(spec.noun, 1)}</p>}
      </div>
    );
  } else if (draft && (draft.items.length > 0 || pinned)) {
    detail = <p className="st-auto-empty">{spec.emptyDetail}</p>;
  }

  return (
    <>
      <div ref={bodyRef} className="st-auto-body">
        {jsonOpen ? (
          <JsonPanel
            noun={spec.noun}
            text={jsonText}
            bad={jsonBad}
            onChange={onJsonText}
            onDone={() => {
              if (jsonPending.current !== null) applyJson(jsonPending.current);
              onJson(false);
            }}
          />
        ) : (
          <>
            <ItemList
              noun={spec.noun}
              filterLabel={spec.filterLabel}
              filter={filter}
              onFilter={onFilter}
              sections={sections}
              hasItems={(draft?.items.length ?? 0) > 0}
              emptyText={spec.emptyList}
              pinned={pinned}
              selected={selected}
              onSelect={onSelect}
              revealSeq={revealSeq}
              monoName={spec.monoName ?? false}
              monoMeta={spec.monoMeta ?? false}
              warnNotes={warnNotes}
              rowNotes={rowNotes}
              errorUids={errorUids}
              errorId={saveError ? errorId : undefined}
              folded={folds.folded}
              onFold={folds.setFold}
              groupSwitches={groupSwitches}
              picking={picking}
              onRowMenu={canPick ? onRowMenu : undefined}
              onHeadingMenu={canPick ? onHeadingMenu : undefined}
              renaming={
                renaming === null
                  ? null
                  : {
                      group: renaming,
                      field: (
                        <GroupNameField
                          group={renaming}
                          // While the merge dialog asks, the field
                          // losing focus to it renames nothing.
                          onCommit={async (to) =>
                            mergeAsk ? false : renameTo(renaming, to, false)
                          }
                          onCancel={() => setRenaming(null)}
                        />
                      ),
                    }
              }
              headingNote={renamed ? { group: renamed.to, note: renamedNote(renamed) } : null}
              footer={
                spec.json ? (
                  <Button
                    className="st-auto-quiet"
                    data-st-anchor="json"
                    data-st-flash=""
                    onClick={openJson}
                  >
                    Edit all as JSON…
                  </Button>
                ) : undefined
              }
            />
            <div className="st-auto-detail">{detail}</div>
          </>
        )}
      </div>
      <SaveBar
        newLabel={jsonOpen ? undefined : spec.newLabel}
        onNew={onNew}
        extra={draft && barExtra ? barExtra(draft, setDraft) : undefined}
        status={status}
        error={saveError?.message}
        errorId={errorId}
        canSave={!(jsonOpen && jsonBad)}
        busy={busy || !draft}
        onDiscard={onDiscard}
        onSave={() => void onSave()}
      />
      {menu && draft && findDraftItem(draft, menu.uid) && rowMenu(menu)}
      {headingMenu && (
        <HeadingMenu
          group={headingMenu.group}
          at={headingMenu.at}
          dirty={dirty}
          onRename={() => setRenaming(headingMenu.group)}
          onSelectAll={() => {
            const section = sections.find((sec) => sec.heading === headingMenu.group);
            if (section)
              setPick((p) =>
                groupPick(
                  p,
                  section.entries.map((e) => e.uid),
                  true,
                ),
              );
          }}
          onUngroup={() => {
            const section = allSections.find((sec) => sec.heading === headingMenu.group);
            if (section)
              moveItems(
                section.entries.map((e) => e.uid),
                '',
              );
          }}
          onClose={() => setHeadingMenu(null)}
        />
      )}
      {copying && (
        <CopyDialog
          noun={spec.noun}
          labels={copying.uids.map(
            (uid) => entryByUid.get(uid)?.name || `Untitled ${spec.noun.one}`,
          )}
          targets={copying.targets}
          onCopy={finishCopy}
          onCancel={() => setCopying(null)}
        />
      )}
      {mergeAsk && (
        <ConfirmDialog
          title={`Merge ${mergeAsk.from} into ${mergeAsk.to}?`}
          body={`${mergeAsk.to} is already a group. The triggers, aliases, macros and timers of ${mergeAsk.from} join it, and ${mergeAsk.to} stays on or off as it is now.`}
          confirmLabel="Merge"
          tone="primary"
          onConfirm={() => {
            const { from, to } = mergeAsk;
            setMergeAsk(null);
            void renameTo(from, to, true);
          }}
          onCancel={() => setMergeAsk(null)}
        />
      )}
    </>
  );

  /** The note under a renamed group's heading: where it came from, and
   *  how many items here still name the old group in their text, with a
   *  way to see them. */
  function renamedNote({ from }: { from: string; to: string }): ReactNode {
    const n = mentionsOf(entries, from);
    if (n === 0) return `Renamed from ${from}.`;
    return (
      <>
        Renamed from {from}. {countPhrase(n, spec.noun)} still {n === 1 ? 'says' : 'say'} {from}.{' '}
        <button type="button" className="st-auto-link" onClick={() => setFilter(from)}>
          {n === 1 ? 'Show it' : 'Show them'}
        </button>
      </>
    );
  }

  function rowMenu(open: { uid: string; at: MenuPlacement }) {
    const uids = targetsOf(open.uid);
    const f = facts(uids);
    return (
      <RowMenu
        noun={spec.noun}
        at={open.at}
        count={f.count}
        groups={groups}
        shared={f.shared}
        rowGroup={entryByUid.get(open.uid)?.group ?? ''}
        canTurnOn={f.turnableOn < f.turnable}
        canTurnOff={f.turnableOn > 0}
        canDuplicate={spec.duplicate !== undefined}
        canCopy={f.copyable > 0}
        deletable={f.deletable}
        picking={pick.on}
        onMove={(group) => moveItems(uids, group)}
        onNewGroup={() => {
          // The checked rows type their group on the card for them. One
          // row types it on its own card, so picking stops for it.
          if (!arePicked(uids)) {
            setPick(NO_PICK);
            setSelected(open.uid);
          }
          setGroupFocusSeq((n) => n + 1);
        }}
        onTurn={(on) => turnItems(uids, on)}
        onDuplicate={() => duplicateItems(uids)}
        onCopy={() => copyItems(uids)}
        onDelete={() => deleteItems(uids)}
        onSelectGroup={() => {
          const group = entryByUid.get(open.uid)?.group ?? '';
          const section = sections.find((sec) => sec.heading === group);
          if (section)
            setPick((p) =>
              groupPick(
                p,
                section.entries.map((e) => e.uid),
                true,
              ),
            );
        }}
        onSelectSeveral={() => {
          setSelected(open.uid);
          setPick(startPick(open.uid));
        }}
        onClose={() => setMenu(null)}
      />
    );
  }
}

/** The line on a card while every character shares the list, which
 *  says how to keep `count` items to one character. */
function sharedLine(noun: KindNoun, count: number): string {
  return count === 1
    ? `Every character shares this ${noun.one}. To keep it to one character, put it in a group only that character's loadout turns on.`
    : `Every character shares these ${noun.many}. To keep them to one character, put them in a group only that character's loadout turns on.`;
}

/** `A`, `A and B`, `A, B and C`. */
function nameList(names: readonly string[]): string {
  if (names.length < 2) return names.join('');
  return `${names.slice(0, -1).join(', ')} and ${names[names.length - 1]}`;
}

/** What a copy of `total` items to `profiles` did, given how many each
 *  took, like `Copied to Healer. Invoker kept its own.` */
function copiedLine(profiles: readonly string[], counts: readonly number[], total: number): string {
  const names = profiles.map(profileDisplayName);
  const took = names.filter((_, i) => (counts[i] ?? 0) > 0);
  const kept = names.filter((_, i) => (counts[i] ?? 0) < total);
  const head = took.length > 0 ? `Copied to ${nameList(took)}.` : 'Nothing copied.';
  if (kept.length === 0) return head;
  return `${head} ${nameList(kept)} kept ${kept.length === 1 ? 'its' : 'their'} own.`;
}
