import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import type { PromptPiece, PromptPieceKind } from '../ipc/promptDesign';
import type { BandEnv } from '../terminal/bandCells';
import { PromptGroupBody } from './PromptGroup';
import { groupCaption, groupLine, groupWaits, whenOptions } from './promptGroups';
import { PromptParts } from './PromptParts';
import { PromptPieceBody } from './PromptPiece';

const ENV: BandEnv = {
  palette: [
    '#3b4252',
    '#bf616a',
    '#a3be8c',
    '#ebcb8b',
    '#81a1c1',
    '#b48ead',
    '#88c0d0',
    '#e5e9f0',
    '#4c566a',
    '#bf616a',
    '#a3be8c',
    '#ebcb8b',
    '#81a1c1',
    '#b48ead',
    '#8fbcbb',
    '#eceff4',
  ],
  fg: '#e5e9f0',
  bg: '#2e3440',
  selection: '#4c566a',
  selectionText: '#eceff4',
  renderer: 'xterm',
  brightBold: false,
};

function part(index: number, kind: PromptPieceKind, extra: Partial<PromptPiece> = {}): PromptPiece {
  return {
    piece: index,
    kind,
    text: '',
    field: null,
    label: kind === 'text' ? 'Text' : '',
    format: null,
    width: null,
    glyphs: null,
    when: 'always',
    when_field: null,
    when_fixed: false,
    group: null,
    own: null,
    pair: null,
    inner: [],
    drawn: '',
    ink: { kind: 'default' },
    ground: { kind: 'default' },
    color: { kind: 'default' },
    background: { kind: 'default' },
    bold: false,
    dim: false,
    italic: false,
    underline: false,
    underline_style: null,
    underline_color: { kind: 'default' },
    inverse: false,
    strike: false,
    blink: false,
    literal: null,
    meta: null,
    forms: [],
    by_value: false,
    shows: kind !== 'codes' && kind !== 'if' && kind !== 'if_not' && kind !== 'end',
    ...extra,
  };
}

const WIZI = { field: 'wizi', label: 'Wizi' };

/** `(Wizi 60)` and a space in a group that waits on wizi, then the hp
 *  value alone in its own condition, a space and `>`. */
const DESIGN: PromptPiece[] = [
  part(0, 'if', {
    pair: 5,
    when: 'has',
    when_field: 'wizi',
    label: 'Wizi',
    inner: [WIZI],
    text: '%{if:wizi}',
  }),
  part(1, 'codes', { group: 0 }),
  part(2, 'text', {
    group: 0,
    literal: '(Wizi ',
    drawn: '(Wizi ',
    ink: { kind: 'index', index: 8 },
  }),
  part(3, 'value', { group: 0, field: 'wizi', label: 'Wizi', drawn: '60' }),
  part(4, 'text', { group: 0, literal: ') ', drawn: ') ' }),
  part(5, 'end', { pair: 0, text: '%{end}' }),
  part(6, 'if', { pair: 8, when: 'has', when_field: 'hp', label: 'Health' }),
  part(7, 'value', {
    own: 6,
    field: 'hp',
    label: 'Health',
    drawn: '1020',
    when: 'has',
    when_field: 'hp',
  }),
  part(8, 'end', { pair: 6 }),
  part(9, 'text', { literal: ' ', drawn: ' ' }),
  part(10, 'nl', { label: 'Line break' }),
];

const parts = (
  pointing = { picked: null, caret: null } as Parameters<typeof PromptParts>[0]['pointing'],
) =>
  renderToStaticMarkup(
    <PromptParts
      pieces={DESIGN}
      pointing={pointing}
      env={ENV}
      onPoint={() => {}}
      onEdit={() => {}}
      onAdd={() => {}}
    />,
  );

describe('the Parts row', () => {
  it('shows each part in order, a group boxed with what it waits on', () => {
    const html = parts();
    expect(html).toContain('>if Wizi<');
    expect(html).toContain('title="Shows while Health has a value"');
    // Codes take no cells and do not show.
    expect(html.match(/pc-parts-chip/g)).toHaveLength(6);
    // The gray the game gives Wizi shows on the terminal ground.
    expect(html).toContain('color:#4c566a');
    expect(html).toContain('background:#2e3440');
  });

  it('shows a space as a dot and a line break as ↵', () => {
    const html = parts();
    expect(html).toContain('>·</span>');
    expect(html).toContain('>↵</span>');
  });

  it('has a place to add between every two parts, and the caret at one', () => {
    const html = parts({ picked: null, caret: 9 });
    expect(html).toContain('data-place="9"');
    expect(html).toMatch(/class="pc-parts-place is-caret" data-place="9"/);
    expect(html.match(/data-place=/g)?.length).toBeGreaterThan(8);
  });

  it('marks a picked group and the parts you picked', () => {
    expect(parts({ picked: 0, caret: null, last: 5 })).toContain('pc-parts-group is-picked');
    const several = parts({ picked: 7, caret: null, last: 9 });
    expect(several.match(/is-picked/g)).toHaveLength(2);
    expect(several).toContain('Shift click to pick more');
  });
});

describe('the words for a group', () => {
  it('says what a group waits on', () => {
    expect(groupCaption({ when: 'fight', label: '' })).toBe('in a fight');
    expect(groupCaption({ when: 'not_fight', label: '' })).toBe('out of a fight');
    expect(groupCaption({ when: 'has', label: 'Wizi' })).toBe('if Wizi');
    expect(groupWaits({ when: 'has', label: 'Wizi' })).toBe('Shows while Wizi has a value');
    expect(groupLine({ when: 'has', label: 'Incog' })).toBe(
      'This part is in a group that shows while Incog has a value.',
    );
  });

  it('offers Has a value only where there is a value, and Is empty only in use', () => {
    const values = (has: boolean, now: Parameters<typeof whenOptions>[1]) =>
      whenOptions(has, now).map((o) => o.value);
    expect(values(true, 'always')).toEqual(['always', 'has', 'fight', 'not_fight']);
    expect(values(false, 'always')).toEqual(['always', 'fight', 'not_fight']);
    expect(values(true, 'empty')).toEqual(['always', 'has', 'empty', 'fight', 'not_fight']);
  });
});

const group = (from: number, to: number, pieces = DESIGN) =>
  renderToStaticMarkup(
    <PromptGroupBody
      pieces={pieces}
      from={from}
      to={to}
      env={ENV}
      onEdit={() => {}}
      onInsertValue={() => {}}
      onMove={() => {}}
      canMove={{ left: false, right: true }}
    />,
  );

describe('the panel of a group', () => {
  it('names the group, says when it shows, and colors it whole', () => {
    const html = group(0, 5);
    expect(html).toContain('Group of 3 parts');
    expect(html).toContain('(Wizi 60)');
    expect(html).toContain('Shows only while Wizi has a value. Always takes the group apart');
    expect(html).toContain(
      'One color for every part in the group, in place of the colors they had.',
    );
    expect(html).toContain('Remove the group');
    // One value inside: nothing to pick it from.
    expect(html).not.toContain('Waits on');
  });

  it('lets a group with two values pick the one it waits on', () => {
    const two = DESIGN.map((p) =>
      p.piece === 0 ? { ...p, inner: [WIZI, { field: 'incog', label: 'Incog' }] } : p,
    );
    expect(group(0, 5, two)).toContain('Waits on');
  });

  it('offers Has a value to several parts with a value among them', () => {
    const html = group(7, 9);
    expect(html).toContain('2 parts picked');
    expect(html).toContain('Has a value makes them one group');
    expect(html).toContain('Remove them');
  });
});

describe('a part in a group', () => {
  it('names its group and lets you pick it, with no When of its own', () => {
    const html = renderToStaticMarkup(
      <PromptPieceBody
        piece={DESIGN[3]}
        env={ENV}
        onEdit={() => {}}
        onInsertValue={() => {}}
        group={DESIGN[0]}
        onPickGroup={() => {}}
        onMove={() => {}}
        canMove={{ left: true, right: true }}
      />,
    );
    expect(html).toContain('This part is in a group that shows while Wizi has a value.');
    expect(html).toContain('Pick the group');
    expect(html).not.toContain('>When<');
    expect(html).toContain('>Move<');
  });

  it('gives a value alone Has a value in its When', () => {
    const html = renderToStaticMarkup(
      <PromptPieceBody piece={DESIGN[7]} env={ENV} onEdit={() => {}} onInsertValue={() => {}} />,
    );
    expect(html).toContain('Has a value');
    expect(html).toContain('Shows only while it has something to show.');
  });
});
