import { describe, expect, it } from 'vitest';
import { hiddenBy } from './vitalsHiddenBy';

describe('the notice that your text does not show', () => {
  it('names the style that shows in its place', () => {
    expect(hiddenBy('text')).toBeNull();
    expect(hiddenBy('gauges')).toBe('as gauges');
    expect(hiddenBy('line')).toBe('as one line');
    expect(hiddenBy('classic')).toBe('in the Classic style');
  });
});
