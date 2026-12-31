import { useSyncExternalStore } from 'react';
import type { GroupStyle } from '../../ipc/uiConfig';
import { useGroupStyle } from '../../stores/config/groupStyleStore';
import {
  getGroupState,
  memberKey,
  subscribeGroupState,
  type GroupInfo,
  type GroupMember,
} from '../../stores/gmcp/groupStore';
import { thirdsTone } from '../vitalsView';
import { PaneHeader, PaneMeta } from '../PaneHeader';
import { asPct } from './groupView';

// Your group at a glance. One dense row per member: the name,
// a `lead` tag on the leader, a 48 by 3 health meter, and the percent.
// The meter and percent stay quiet until a member drops into the
// middle third (warn) or the bottom third (danger). Your own vitals
// read the same thirds while Warn before you run low is on.
//
// Dotted tails, a look from the pane menu, gives each member a line
// with the name, the level and class, then health, mana and moves each
// as a thin line for what is left and a dotted tail for what is gone,
// with the percent. Each line takes the same thirds.
//
// While the game hides your group (Group.Info with the hidden flag,
// under lamented tears) the pane says so in place of the roster. The
// store keeps no roster from before, so no stale health shows.

export function GroupPane() {
  const { group } = useSyncExternalStore(subscribeGroupState, getGroupState);
  const style = useGroupStyle();
  return <GroupPaneView group={group} style={style} />;
}

/** The pane drawn from a plain Group.Info, so each state renders in a
 *  test. */
export function GroupPaneView({
  group,
  style = 'meters',
}: {
  group: GroupInfo;
  style?: GroupStyle;
}) {
  const hidden = group.hidden === true;
  const members = !hidden && group.leader && Array.isArray(group.members) ? group.members : [];

  let empty: string | null = null;
  if (hidden) empty = 'The game hides your group right now.';
  else if (members.length === 0) empty = 'Your group shows here when you join one.';

  return (
    <>
      <PaneHeader
        meta={members.length > 0 ? <PaneMeta tone="quiet">{members.length}</PaneMeta> : null}
      />
      <div className="pane-body">
        {empty !== null ? (
          <p className="pane-empty">{empty}</p>
        ) : (
          <ul className={style === 'tails' ? 'pane-rows pane-tails' : 'pane-rows'}>
            {members.map((m) => {
              const Row = style === 'tails' ? TailsRow : MemberRow;
              return (
                <Row key={memberKey(m)} member={m} leader={!!m.name && m.name === group.leader} />
              );
            })}
          </ul>
        )}
      </div>
    </>
  );
}

function MemberRow({ member, leader }: { member: GroupMember; leader: boolean }) {
  const hp = asPct(member.hp_pct);
  const third = hp === null ? 'quiet' : thirdsTone(hp);
  const tone = third === 'quiet' ? '' : third;
  return (
    <li className={`pane-row pane-member${tone ? ` pane-member-${tone}` : ''}`}>
      <span className="pane-row-name">
        {member.name ?? 'Someone'}
        {leader && <span className="pane-member-lead">lead</span>}
      </span>
      <span className="pane-member-meter" aria-hidden="true">
        {hp !== null && <span className="pane-member-fill" style={{ width: `${hp}%` }} />}
      </span>
      <span className="pane-member-pct">{hp === null ? '' : `${hp}%`}</span>
    </li>
  );
}

/** The three lines Dotted tails draws, each with its short tag. */
const TAILS = [
  ['hp', 'hp_pct'],
  ['mn', 'mana_pct'],
  ['mv', 'move_pct'],
] as const;

function TailsRow({ member, leader }: { member: GroupMember; leader: boolean }) {
  const about = [member.level, member.class].filter((v) => v !== undefined && v !== '').join(' ');
  return (
    <li className="pane-tails-member">
      <span className="pane-tails-head">
        <span className="pane-row-name">
          {member.name ?? 'Someone'}
          {leader && <span className="pane-member-lead">lead</span>}
        </span>
        {about && <span className="pane-tails-about">{about}</span>}
      </span>
      {TAILS.map(([tag, key]) => {
        const pct = asPct(member[key]);
        if (pct === null) return null;
        const third = thirdsTone(pct);
        return (
          <span key={tag} className={`pane-tails-line${third === 'quiet' ? '' : ` is-${third}`}`}>
            <span className="pane-tails-tag">{tag}</span>
            <span className="pane-tails-track" aria-hidden="true">
              <span className="pane-tails-solid" style={{ width: `${pct}%` }} />
              <span className="pane-tails-dots" />
            </span>
            <span className="pane-tails-pct">{pct}%</span>
          </span>
        );
      })}
    </li>
  );
}
