import { describe, expect, it } from 'vitest';
import blocksCss from './promptBlocks.css?raw';

// The Script view draws its colors in a pre that lies over a plain text
// field, and the field does the typing.

describe('the Script view', () => {
  it('lets the mouse through the colors to the field', () => {
    const at = blocksCss.indexOf('.pb .pb-code pre {');
    expect(at).toBeGreaterThanOrEqual(0);
    expect(blocksCss.slice(at, blocksCss.indexOf('}', at))).toContain('pointer-events: none;');
  });
});
