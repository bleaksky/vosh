import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';
import { parseGroupInfo, type GroupInfo } from '../../stores/gmcp/groupStore';
import type { PaneLeaf } from '../paneLayout';
import { aabahranPacket } from '../../test/aabahranGmcp';
import { GroupPaneView } from './GroupPane';
import { PaneLeafContext } from '../paneActions';

// The stores behind GroupPane reach the Tauri bridge. GroupPaneView,
// under test, draws from plain values and never calls it.
vi.mock('@tauri-apps/api/core', () => ({ invoke: vi.fn(() => Promise.resolve()) }));
vi.mock('@tauri-apps/api/event', () => ({
  emit: vi.fn(() => Promise.resolve()),
  listen: vi.fn(() => Promise.resolve(() => undefined)),
}));

const LEAF: PaneLeaf = { id: 'group-1', pane: 'group', weight: 1, props: {} };

function draw(group: GroupInfo, style: 'meters' | 'tails' = 'meters'): string {
  return renderToStaticMarkup(
    <PaneLeafContext.Provider value={LEAF}>
      <GroupPaneView group={group} style={style} />
    </PaneLeafContext.Provider>,
  );
}

const packet = (name: string) => parseGroupInfo(aabahranPacket(name).data);

describe('GroupPaneView', () => {
  it('draws one row per member with health', () => {
    const html = draw(packet('group-info.gmcp'));
    expect(html.match(/class="pane-row pane-member/g)).toHaveLength(2);
    expect(html).toContain('78%');
    expect(html).toContain('<span class="pane-meta pane-meta-quiet">2</span>');
  });

  it('waits for a group while you are solo', () => {
    expect(draw(packet('group-info-solo.gmcp'))).toContain(
      'Your group shows here when you join one.',
    );
  });

  it('says the game hides your group and shows no health from before', () => {
    const html = draw(packet('group-info-hidden.gmcp'));
    expect(html).toContain('<p class="pane-empty">The game hides your group right now.</p>');
    expect(html).not.toContain('Your group shows here when you join one.');
    expect(html).not.toContain('pane-member');
    expect(html).not.toContain('%');
    expect(html).not.toContain('pane-meta');
    // Even a roster that rode along never shows.
    const stale = draw({
      hidden: true,
      leader: 'Tester',
      members: [{ name: 'Tester', hp_pct: 5 }],
    });
    expect(stale).toContain('The game hides your group right now.');
    expect(stale).not.toContain('5%');
  });

  it('draws the roster again on the next Group.Info without the flag', () => {
    expect(draw(packet('group-info.gmcp'))).not.toContain('The game hides your group');
  });
});

describe('Dotted tails', () => {
  it('gives each member a line each for health, mana and moves', () => {
    const html = draw(packet('group-info.gmcp'), 'tails');
    expect(html).toContain('<ul class="pane-rows pane-tails">');
    expect(html.match(/class="pane-tails-member"/g)).toHaveLength(2);
    expect(html.match(/class="pane-tails-line/g)).toHaveLength(6);
    expect(html).toContain('<span class="pane-tails-about">50 Dkn</span>');
    expect(html).toContain('<span class="pane-tails-solid" style="width:55%"></span>');
    expect(html).toContain('<span class="pane-tails-pct">93%</span>');
  });

  it('turns a line warn in the middle third and danger in the bottom third', () => {
    const group: GroupInfo = {
      leader: 'Maren',
      members: [{ name: 'Maren', hp_pct: 31, mana_pct: 55, move_pct: 90 }],
    };
    const html = draw(group, 'tails');
    expect(html).toContain('pane-tails-line is-danger');
    expect(html).toContain('pane-tails-line is-warn');
    expect(html).toContain('<span class="pane-member-lead">lead</span>');
  });

  it('draws no line for a value the game does not send', () => {
    const html = draw({ leader: 'Orla', members: [{ name: 'Orla', hp_pct: 80 }] }, 'tails');
    expect(html.match(/class="pane-tails-line/g)).toHaveLength(1);
  });
});
