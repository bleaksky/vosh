// What the prompt card says about groups: what a group's box reads,
// the line a part in one shows, When's choices, and the line under a
// group's When.

import type { PromptPiece, PromptWhen } from '../ipc/promptDesign';
import type { SegmentedOption } from '../ui';

/** What a group's box says it waits on, short to fit over the box. */
export function groupCaption(open: Pick<PromptPiece, 'when' | 'label'>): string {
  switch (open.when) {
    case 'has':
      return `if ${open.label}`;
    case 'empty':
      return `if no ${open.label}`;
    case 'fight':
      return 'in a fight';
    case 'not_fight':
      return 'out of a fight';
    default:
      return 'always';
  }
}

/** What a group waits on, in full, for a box's tooltip and a reader. */
export function groupWaits(open: Pick<PromptPiece, 'when' | 'label'>): string {
  switch (open.when) {
    case 'has':
      return `Shows while ${open.label} has a value`;
    case 'empty':
      return `Shows while ${open.label} is empty`;
    case 'fight':
      return 'Shows in a fight';
    case 'not_fight':
      return 'Shows out of a fight';
    default:
      return 'Always shows';
  }
}

/** When's choices: Has a value only where there is a value to wait on,
 *  and Empty only while a design already uses it. */
export function whenOptions(hasValue: boolean, now: PromptWhen): SegmentedOption<PromptWhen>[] {
  return [
    { value: 'always', label: 'Always' },
    ...(hasValue ? [{ value: 'has' as const, label: 'Has a value' }] : []),
    ...(now === 'empty' ? [{ value: 'empty' as const, label: 'Is empty' }] : []),
    { value: 'fight', label: 'In a fight' },
    { value: 'not_fight', label: 'Out of a fight' },
  ];
}

/** The line that says which group a part sits in. */
export function groupLine(group: Pick<PromptPiece, 'when' | 'label'>): string {
  switch (group.when) {
    case 'has':
      return `This part is in a group that shows while ${group.label} has a value.`;
    case 'empty':
      return `This part is in a group that shows while ${group.label} is empty.`;
    case 'fight':
      return 'This part is in a group that shows only in a fight.';
    case 'not_fight':
      return 'This part is in a group that shows only out of a fight.';
    default:
      return 'This part is in a group.';
  }
}

/** The line under a group's When. */
export function groupHint(open: PromptPiece): string {
  const apart = 'Always takes the group apart and keeps its parts.';
  switch (open.when) {
    case 'has':
      return `Shows only while ${open.label} has a value. ${apart}`;
    case 'empty':
      return `Shows only while ${open.label} is empty. ${apart}`;
    case 'fight':
      return `Shows only in a fight. ${apart}`;
    case 'not_fight':
      return `Shows only out of a fight. ${apart}`;
    default:
      return apart;
  }
}

/** What the tag before a group says. */
export function tagText(open: Pick<PromptPiece, 'when' | 'label'>): string {
  switch (open.when) {
    case 'has':
      return `Only with ${open.label}`;
    case 'empty':
      return `Only without ${open.label}`;
    case 'fight':
      return 'Only in a fight';
    case 'not_fight':
      return 'Only out of a fight';
    default:
      return 'Group';
  }
}
