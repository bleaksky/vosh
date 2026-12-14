import { describe, expect, it } from 'vitest';
import cases from '../../fixtures/color-tokens/cases.json';
import { colorize, decolorize } from './colorTokens';

// The #trigger command reads the same cases (crates/automation/src/trigger/tokens.rs),
// so a trigger saves the same colors whichever way you make it.
describe('color tokens', () => {
  it('turns each token into its code', () => {
    for (const [template, raw] of cases.colorize) {
      expect(colorize(template), template).toBe(raw);
    }
  });

  it('turns each code back into its token', () => {
    for (const [raw, template] of cases.decolorize) {
      expect(decolorize(raw), raw).toBe(template);
    }
  });
});
