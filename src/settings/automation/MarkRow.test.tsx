import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { normalizeTrigger } from '../../automation/automationTriggers';
import { applyRows, triggerRows } from '../../automation/presetEdits';
import { markWords } from '../../automation/markColors';
import { MarkRow } from './MarkRow';

function draw(mark: string | undefined, disabled = false): string {
  return renderToStaticMarkup(
    <MarkRow mark={mark} disabled={disabled} onChange={() => undefined} />,
  );
}

describe('MarkRow', () => {
  it('starts on None and says what a mark does', () => {
    const html = draw(undefined);
    expect(html).toContain('Line mark');
    expect(html).toContain('A bar beside each line this trigger catches.');
    expect(html).not.toContain('st-select-swatch');
    expect(html).not.toContain('type="color"');
  });

  it('shows a theme color with its swatch and a hex color as your own', () => {
    expect(draw('cyan')).toContain('st-select-swatch');
    expect(draw('cyan')).toMatch(/<option value="cyan" selected="">/);
    expect(draw('#e0a0ff')).toMatch(/<option value="own" selected="">/);
    const own = draw('#e0a0ff');
    expect(own).toContain('type="color"');
    expect(own).toContain('#e0a0ff');
    // A trigger you cannot change shows its color and no field to type in.
    expect(draw('#e0a0ff', true)).not.toContain('type="color"');
  });

  it('keeps a mark Vosh can draw and drops any other', () => {
    const base = { name: 't', patterns: [{ pattern: 'x' }], actions: [] };
    expect(normalizeTrigger({ ...base, mark: ' Cyan ' }).mark).toBe('cyan');
    expect(normalizeTrigger({ ...base, mark: '#E0A0FF' }).mark).toBe('#e0a0ff');
    expect(normalizeTrigger({ ...base, mark: 'bright_magenta' }).mark).toBe('bright_magenta');
    expect(normalizeTrigger({ ...base, mark: 'sparkly' }).mark).toBeUndefined();
    expect(normalizeTrigger({ ...base, mark: 7 }).mark).toBeUndefined();
  });

  it('keeps a mark you give a preset trigger as a row of its own', () => {
    const shipped = { name: 'cure', patterns: [{ pattern: 'x' }], actions: [] };
    expect(triggerRows(shipped as never).mark).toBe('');
    const marked = applyRows(shipped as never, { mark: 'green' }) as unknown as { mark?: string };
    expect(marked.mark).toBe('green');
    const cleared = applyRows(marked as never, { mark: '' }) as unknown as { mark?: string };
    expect(cleared.mark).toBeUndefined();
    expect(markWords('green')).toBe('Green');
    expect(markWords('')).toBe('no mark');
  });
});
