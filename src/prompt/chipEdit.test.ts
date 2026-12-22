import { describe, expect, it } from 'vitest';
import type { PromptPieceKind } from '../ipc/promptDesign';
import {
  allHave,
  backPlan,
  breakPlan,
  colorPlan,
  copyText,
  cutPlan,
  landed,
  pastePlan,
  placeAfterSplit,
  pointingOf,
  selectionOf,
  stylePlan,
  typePlan,
  unitsOf,
  whenPlan,
  wholeUnits,
  wordAt,
  wordEnd,
  wordStart,
  type ChipPiece,
} from './chipEdit';

function piece(
  index: number,
  kind: PromptPieceKind,
  text: string,
  more: Partial<ChipPiece> = {},
): ChipPiece {
  return {
    piece: index,
    kind,
    text,
    literal: kind === 'text' ? text.replace(/%%/g, '%') : null,
    pair: null,
    shows: kind !== 'codes' && kind !== 'nl' && kind !== 'if' && kind !== 'end',
    bold: false,
    italic: false,
    underline: false,
    ...more,
  };
}

// H , a value, " %", a line break, then [tank] in a group that waits on
// the tank, and codes that end the design.
const PIECES: ChipPiece[] = [
  piece(0, 'text', 'H '),
  piece(1, 'value', '%{hp}'),
  piece(2, 'text', ' %%'),
  piece(3, 'nl', '%nl'),
  piece(4, 'if', '%{if:tank}', { pair: 8 }),
  piece(5, 'text', '['),
  piece(6, 'value', '%{tank}'),
  piece(7, 'text', ']'),
  piece(8, 'end', '%{end}', { pair: 4 }),
  piece(9, 'codes', '%c_reset'),
];
const UNITS = unitsOf(PIECES);
const caret = (at: number) => ({ anchor: at, focus: at });

describe('the units of a design', () => {
  it('makes a unit of each character, value, tag and break, and none of codes', () => {
    expect(UNITS.map((u) => u.kind)).toEqual([
      'char',
      'char',
      'chip',
      'char',
      'char',
      'nl',
      'open',
      'char',
      'chip',
      'char',
      'end',
    ]);
    expect(UNITS[4].ch).toBe('%');
  });
});

describe('typing', () => {
  it('joins the text on the left of the caret', () => {
    expect(typePlan(UNITS, PIECES, caret(2), 'x')).toEqual({
      ops: [{ op: 'set_text', piece: 0, text: 'H x' }],
      fromEnd: 9,
    });
  });

  it('joins the text on the right when a value is on the left', () => {
    expect(typePlan(UNITS, PIECES, caret(3), 'x')?.ops).toEqual([
      { op: 'set_text', piece: 2, text: 'x %' },
    ]);
  });

  it('starts a text part of its own between a break and a tag', () => {
    expect(typePlan(UNITS, PIECES, caret(6), 'x')?.ops).toEqual([
      { op: 'insert_text', at: 4, text: 'x' },
    ]);
  });

  it('types over a selection in one batch', () => {
    expect(typePlan(UNITS, PIECES, { anchor: 4, focus: 1 }, 'y')?.ops).toEqual([
      {
        op: 'batch',
        split: [
          { piece: 0, offset: 1 },
          { piece: 2, offset: 1 },
        ],
        ops: [
          { op: 'cut', from: 1, to: 3 },
          { op: 'insert_text', at: 1, text: 'y' },
        ],
      },
    ]);
  });
});

describe('places once text splits', () => {
  it('counts every split before a spot', () => {
    const spots = [
      { piece: 0, offset: 1 },
      { piece: 2, offset: 1 },
    ];
    expect(placeAfterSplit(PIECES, spots, spots[0])).toBe(1);
    expect(placeAfterSplit(PIECES, spots, spots[1])).toBe(4);
    expect(placeAfterSplit(PIECES, spots, { piece: 4, offset: 0 })).toBe(6);
    // The end of a text needs no split.
    expect(placeAfterSplit(PIECES, [], { piece: 0, offset: 2 })).toBe(1);
  });
});

describe('taking out', () => {
  it('cuts a span through two texts and a value', () => {
    expect(cutPlan(UNITS, PIECES, 1, 4)).toEqual({
      ops: [
        {
          op: 'batch',
          split: [
            { piece: 0, offset: 1 },
            { piece: 2, offset: 1 },
          ],
          ops: [{ op: 'cut', from: 1, to: 3 }],
        },
      ],
      fromEnd: 7,
    });
  });

  it('takes the unit, the word or the line before the caret', () => {
    expect(backPlan(UNITS, PIECES, caret(3), 'unit')?.ops).toEqual([
      {
        op: 'batch',
        split: [
          { piece: 1, offset: 0 },
          { piece: 2, offset: 0 },
        ],
        ops: [{ op: 'cut', from: 1, to: 1 }],
      },
    ]);
    expect(backPlan(UNITS, PIECES, caret(0), 'unit')).toBeNull();
    expect(backPlan(UNITS, PIECES, caret(5), 'line')?.fromEnd).toBe(6);
  });
});

describe('breaks and values at the caret', () => {
  it('splits text for a line break inside it', () => {
    expect(breakPlan(UNITS, PIECES, caret(1), 'nl')).toEqual({
      ops: [
        {
          op: 'batch',
          split: [{ piece: 0, offset: 1 }],
          ops: [{ op: 'insert_nl', at: 1 }],
        },
      ],
      fromEnd: 10,
    });
  });

  it('turns lines of pasted text into line breaks', () => {
    const plan = pastePlan(UNITS, PIECES, caret(11), 'a\nb');
    expect(plan?.ops[0]).toMatchObject({ ops: [{ op: 'paste', template: 'a%{nl}b' }] });
  });
});

describe('groups', () => {
  it('makes brackets and a value one group', () => {
    expect(whenPlan(UNITS, PIECES, { anchor: 7, focus: 10 }, 'has', 'tank')?.ops).toEqual([
      {
        op: 'batch',
        split: [
          { piece: 5, offset: 0 },
          { piece: 7, offset: 1 },
        ],
        ops: [{ op: 'set_when_all', from: 5, to: 7, when: 'has', field: 'tank' }],
      },
    ]);
  });

  it('widens a selection that holds a tag to its whole group', () => {
    expect(wholeUnits(UNITS, PIECES, 6, 9)).toEqual([6, 11]);
    expect(wholeUnits(UNITS, PIECES, 8, 9)).toEqual([8, 9]);
  });

  it('widens only over the units there are when a selection runs past them', () => {
    expect(wholeUnits(UNITS, PIECES, 6, UNITS.length + 4)).toEqual([6, UNITS.length]);
    expect(wholeUnits(UNITS, PIECES, UNITS.length + 2, UNITS.length + 4)).toEqual([
      UNITS.length + 2,
      UNITS.length,
    ]);
  });
});

describe('colors and styles on a selection', () => {
  const wizi = [piece(0, 'text', '(Wizi 60)')];
  const units = unitsOf(wizi);

  it('colors only the words selected', () => {
    expect(colorPlan(units, wizi, { anchor: 1, focus: 5 }, { kind: 'named', index: 1 })).toEqual({
      ops: [
        {
          op: 'batch',
          split: [
            { piece: 0, offset: 1 },
            { piece: 0, offset: 5 },
          ],
          ops: [{ op: 'set_color', piece: 1, color: { kind: 'named', index: 1 } }],
        },
      ],
      start: 1,
      fromEnd: 4,
    });
  });

  it('turns bold off only when every part has it', () => {
    const bold = PIECES.map((p) => (p.piece === 1 ? { ...p, bold: true } : p));
    expect(allHave(UNITS, bold, { anchor: 2, focus: 3 }, 'bold')).toBe(true);
    expect(allHave(UNITS, bold, { anchor: 1, focus: 3 }, 'bold')).toBe(false);
    expect(stylePlan(UNITS, bold, { anchor: 2, focus: 3 }, 'bold')?.ops[0]).toMatchObject({
      ops: [{ op: 'set_style_all', from: 1, to: 1, style: 'bold', on: false }],
    });
  });
});

describe('the pick and the selection', () => {
  it('picks the part at the caret, the one selected, or whole groups', () => {
    expect(pointingOf(UNITS, PIECES, caret(2))).toEqual({ picked: 0, caret: null });
    expect(pointingOf(UNITS, PIECES, { anchor: 2, focus: 3 })).toEqual({ picked: 1, caret: null });
    expect(pointingOf(UNITS, PIECES, { anchor: 7, focus: 11 })).toEqual({
      picked: 4,
      caret: null,
      last: 8,
    });
  });

  it('selects a part picked on your prompt', () => {
    expect(selectionOf(UNITS, { picked: 6, caret: null })).toEqual({ anchor: 8, focus: 9 });
    expect(selectionOf(UNITS, { picked: 4, caret: null, last: 8 })).toEqual({
      anchor: 6,
      focus: 11,
    });
    expect(selectionOf(UNITS, { picked: 9, caret: null })).toEqual(caret(11));
    expect(selectionOf(UNITS, { picked: null, caret: null })).toBeNull();
  });

  it('lands the caret counted from the end', () => {
    expect(landed({ ops: [], fromEnd: 3, start: 2 }, 12)).toEqual({ anchor: 2, focus: 9 });
    expect(landed({ ops: [], fromEnd: 3 }, 12)).toEqual(caret(9));
  });
});

describe('copy', () => {
  it('copies whole parts as written and part of a text as its words', () => {
    expect(copyText(UNITS, PIECES, { anchor: 0, focus: 3 })).toBe('H %{hp}');
    expect(copyText(UNITS, PIECES, { anchor: 4, focus: 5 })).toBe('%%');
  });

  it('copies a group start and end only together', () => {
    expect(copyText(UNITS, PIECES, { anchor: 6, focus: 9 })).toBe('[%{tank}');
    expect(copyText(UNITS, PIECES, { anchor: 6, focus: 11 })).toBe('%{if:tank}[%{tank}]%{end}');
  });

  it('copies what is there of a selection that runs past the design', () => {
    const n = UNITS.length;
    expect(copyText(UNITS, PIECES, { anchor: 0, focus: n + 5 })).toBe(
      copyText(UNITS, PIECES, { anchor: 0, focus: n }),
    );
    expect(copyText(UNITS, PIECES, { anchor: n + 1, focus: n + 5 })).toBe('');
  });
});

describe('words', () => {
  const text = [piece(0, 'text', 'tank Brask'), piece(1, 'value', '%{hp}')];
  const units = unitsOf(text);

  it('steps over a word and over a value as one word', () => {
    expect(wordStart(units, 10)).toBe(5);
    expect(wordStart(units, 11)).toBe(10);
    expect(wordEnd(units, 0)).toBe(4);
    expect(wordEnd(units, 10)).toBe(11);
  });

  it('selects the word under a double click', () => {
    expect(wordAt(units, 6)).toEqual([5, 10]);
    expect(wordAt(units, 4)).toEqual([4, 5]);
  });
});
