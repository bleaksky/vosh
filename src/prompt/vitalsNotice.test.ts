import { beforeEach, describe, expect, it, vi } from 'vitest';
import { invoke } from '@tauri-apps/api/core';
import { vitalsNotice } from './vitalsNotice';

vi.mock('@tauri-apps/api/core', () => ({ invoke: vi.fn(() => Promise.resolve(null)) }));
vi.mock('@tauri-apps/api/event', () => ({
  emit: vi.fn(() => Promise.resolve()),
  listen: vi.fn(() => Promise.resolve(() => undefined)),
}));

beforeEach(() => vi.mocked(invoke).mockClear());

describe('the notice over the blocks of your vitals text', () => {
  it('names the style that shows in place of the text', () => {
    const says = (style: 'gauges' | 'line' | 'classic') => vitalsNotice(style, false)?.says;
    expect(says('gauges')).toBe(
      'Your vitals show as gauges now, so this text does not show in the game.',
    );
    expect(says('line')).toContain('as one line');
    expect(says('classic')).toContain('in the Classic style');
  });

  it('is quiet while the game shows the whole text', () => {
    expect(vitalsNotice('text', false)).toBeNull();
  });

  it('says when a pinned prompt hides your vitals, and its button keeps them', async () => {
    const notice = vitalsNotice('text', true);
    expect(notice?.says).toBe(
      'While your prompt is pinned, your panel hides your vitals. Only the lines about your fight stay.',
    );
    await notice?.onPress();
    expect(invoke).toHaveBeenCalledWith(
      'ui_set_fields',
      expect.objectContaining({ fields: [{ field: 'vitals_hide_when_pinned', value: false }] }),
    );
  });

  it('names the style first, since the text shows nowhere then', () => {
    expect(vitalsNotice('gauges', true)?.button).toBe('Show this text');
  });
});
