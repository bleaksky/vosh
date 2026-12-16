import { describe, expect, it } from 'vitest';
import { applyPromptBandLook, nativeBandFill, promptBandFill } from './promptBandLook';

describe('the fill of your prompt band', () => {
  it('leaves the theme fill alone and names each other one', () => {
    expect(promptBandFill({ band: 'theme', bandColor: '#2b303b' })).toBeNull();
    expect(promptBandFill({ band: 'tint', bandColor: null })).toBe(
      'color-mix(in srgb, var(--accent) 7%, var(--selrow))',
    );
    expect(promptBandFill({ band: 'own', bandColor: '#2b303b' })).toBe('#2b303b');
    // Your own with no color yet keeps the theme fill.
    expect(promptBandFill({ band: 'own', bandColor: null })).toBeNull();
    expect(promptBandFill({ band: 'none', bandColor: null })).toBe('transparent');
  });

  it('puts the fill and the look on the root, and takes them off again', () => {
    // The tests run with no DOM, so the root is a stand in with the parts
    // applyPromptBandLook touches.
    const props = new Map<string, string>();
    const root = {
      dataset: {} as DOMStringMap,
      style: {
        setProperty: (name: string, value: string) => void props.set(name, value),
        removeProperty: (name: string) => void props.delete(name),
        getPropertyValue: (name: string) => props.get(name) ?? '',
      },
    } as unknown as HTMLElement;
    applyPromptBandLook({ band: 'none', bandColor: null, shape: 'outline' }, root);
    expect(root.style.getPropertyValue('--prompt-band')).toBe('transparent');
    expect(root.dataset.promptBand).toBe('none');
    expect(root.dataset.lineLook).toBe('outline');
    applyPromptBandLook({ band: 'theme', bandColor: null, shape: 'band' }, root);
    expect(root.style.getPropertyValue('--prompt-band')).toBe('');
    expect(root.dataset.promptBand).toBeUndefined();
    expect(root.dataset.lineLook).toBeUndefined();
  });

  it('gives the native grid a color it can read', () => {
    const tokens = { selrow: '#3b4252', accent: '#88c0d0' };
    expect(nativeBandFill({ band: 'theme', bandColor: null }, tokens)).toBe('#3b4252');
    expect(nativeBandFill({ band: 'own', bandColor: '#2b303b' }, tokens)).toBe('#2b303b');
    expect(nativeBandFill({ band: 'none', bandColor: null }, tokens)).toBe('rgba(0, 0, 0, 0)');
    // Seven percent of the accent over the selected row.
    expect(nativeBandFill({ band: 'tint', bandColor: null }, tokens)).toBe('#404b5b');
  });
});
