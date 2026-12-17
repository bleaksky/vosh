import type { ReactNode } from 'react';
import type { Draft, KindNoun, SavedWrite, SaveProblem } from '../../automation/automationDraft';
import type { ListEntry } from '../../automation/automationList';
import type { GroupList } from '../../ipc/automation';

/** The kinds on the Automation switcher. Loadouts shows in loadout
 *  mode only. */
export type AutomationKind = 'triggers' | 'aliases' | 'macros' | 'timers' | 'presets' | 'loadouts';

export const AUTOMATION_KINDS: readonly AutomationKind[] = [
  'triggers',
  'aliases',
  'macros',
  'timers',
  'presets',
  'loadouts',
];

export function isAutomationKind(value: string | undefined): value is AutomationKind {
  return AUTOMATION_KINDS.includes(value as AutomationKind);
}

/** The kinds that edit a list you can also write as JSON. */
export type ListKind = 'triggers' | 'aliases' | 'macros' | 'timers';

export function isListKind(kind: AutomationKind): kind is ListKind {
  return kind === 'triggers' || kind === 'aliases' || kind === 'macros' || kind === 'timers';
}

/** What an editor tells the page while it holds unsaved changes: the
 *  discard dialog's title and body. Null when it is clean. */
export interface DirtyReport {
  title: string;
  body: string;
}

/** The props a detail card gets for the selected item. */
export interface DetailProps<T> {
  uid: string;
  value: T;
  /** Replace the item's value in the draft. */
  update: (fn: (value: T) => T) => void;
  /** True right after New made this item, so the card can focus its
   *  first field. */
  fresh: boolean;
  /** Call after a Group change lands, so the list shows the row under
   *  its new heading. */
  revealInList: () => void;
  /** What the list ring on this item says, like an alias another group's
   *  alias of its name covers. Undefined for an item with none. */
  note?: string | undefined;
  /** The groups the Group field offers: every group in the four lists,
   *  and the ones this list's draft names. */
  groups: readonly string[];
}

/** Everything one kind's editor needs. Keep a spec stable across
 *  renders (module scope or useMemo), since the editor loads again
 *  when it changes. */
export interface KindSpec<T> {
  /** `triggers`, the name the list keeps its folds under on this
   *  computer. Never shown, so a reworded noun keeps your folds. */
  id: string;
  noun: KindNoun;
  /** `Filter triggers`, the filter field's placeholder and label. */
  filterLabel: string;
  /** `New trigger`. Leave out for kinds you cannot add to. */
  newLabel?: string;
  /** `Delete trigger`. Leave out for kinds you cannot delete from. */
  deleteLabel?: string;
  /** Whether this item can be deleted, when the kind allows it. */
  canDelete?: (value: T) => boolean;
  /** `Make a copy`. Leave out for kinds you cannot copy. */
  duplicateLabel?: string;
  /** The items Copy to other profiles… sends, as JSON in the form Save
   *  writes them. Leave out for a kind that does not copy. */
  copy?: (values: T[]) => string;
  /** A copy of `value` to add below it, given every value, named so it
   *  saves beside the original as it is. */
  duplicate?: (value: T, values: readonly T[]) => T;
  /** `Choose a trigger to edit it.` */
  emptyDetail: string;
  /** `You have no triggers yet.` */
  emptyList: string;
  /** Read the list of `profile`, the profile Settings shows, or of the
   *  selected session's profile while Settings knows none yet. */
  load: (profile: string | undefined) => Promise<T[]>;
  /** Write the draft to `profile` through the kind's API. A kind that
   *  writes one call per item reports each call the store took to
   *  `written`, so a Save that fails partway marks those items saved and
   *  the next Save does not send them again. */
  save: (
    draft: Draft<T>,
    written: (write: SavedWrite<T>) => void,
    profile: string | undefined,
  ) => Promise<void>;
  /** Why the draft cannot save yet, and which items, or null. */
  validate?: (values: T[]) => SaveProblem | null;
  /** A note for each item the list rings in warn, or null, given every
   *  value and whether a group is on now. The detail card shows it too.
   *  Aliases note the one another group's alias of its name covers. */
  rowNotes?: (values: readonly T[], groupOn: (group: string) => boolean) => (string | null)[];
  /** The list row for a value, less its uid. */
  entry: (value: T) => Omit<ListEntry, 'uid'>;
  /** A stable name for an item across a reload, like a trigger's group
   *  and name. */
  keyOf: (value: T) => string;
  /** What a deep link names an item by, when that is not its key, like
   *  a trigger's name, which a preset's card links to. */
  linkKeyOf?: (value: T) => string;
  blank?: () => T;
  /** JSON editing. Leave out for kinds with no JSON view. */
  json?: {
    toText: (values: T[]) => string;
    /** The values, or null when the text does not read. `current` is
     *  the draft as it stands, for a kind whose text leaves some items
     *  out, as Triggers leaves out the preset triggers. */
    fromText: (text: string, current: readonly T[]) => T[] | null;
  };
  /** Reload when the store changes elsewhere while the draft is clean. */
  subscribe?: (onChange: () => void) => Promise<() => void>;
  renderDetail: (props: DetailProps<T>) => ReactNode;
  /** The list whose groups the switch on each heading turns. Leave out
   *  for kinds whose headings have no switch, like Presets. */
  groups?: GroupList;
  /** `value` filed under `group`, blank for none. A kind that sets it
   *  lets you pick several rows and move, turn, copy or delete them at
   *  once, from the card for the picked rows or from a row's menu. */
  regroup?: (value: T, group: string) => T;
  /** `value` turned on or off. */
  turn?: (value: T, on: boolean) => T;
  /** Whether you can turn this item on or off here, when the kind can.
   *  A preset macro takes only a new group. */
  canTurn?: (value: T) => boolean;
  /** Mono list rows for MUD text, like alias names and macro keys. */
  monoName?: boolean;
  monoMeta?: boolean;
}

/** What the page hands a kind's editor. */
export interface EditorProps {
  /** The JSON view is open. */
  json: boolean;
  onJson: (open: boolean) => void;
  onDirty: (report: DirtyReport | null) => void;
  onError: (message: string | null) => void;
  /** Every character shares this list, as triggers, aliases and macros
   *  are in loadout mode. Copy to other profiles… then stays out, and
   *  each card says how to keep an item to one character. */
  shared?: boolean;
}

/** Where a link on a preset's card opens Triggers: on one trigger, by
 *  name, or with the filter set, as to a preset's name. `seq` goes up
 *  with each link, so the same one opens again. */
export interface TriggersLink {
  select?: string;
  filter?: string;
  seq: number;
}
