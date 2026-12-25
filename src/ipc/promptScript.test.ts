import { afterEach, describe, expect, it, vi } from 'vitest';
import { invoke } from '@tauri-apps/api/core';
import { mayHoldCodes, promptScriptPasted } from './promptScript';

vi.mock('@tauri-apps/api/core', () => ({ invoke: vi.fn(() => Promise.resolve(null)) }));

afterEach(() => vi.mocked(invoke).mockClear());

describe('a paste in the old codes', () => {
  it('finds the codes by their percent sign', () => {
    expect(mayHoldCodes('<%hp/%maxhp>')).toBe(true);
    expect(mayHoldCodes('%{tnl:bar:10}')).toBe(true);
    expect(mayHoldCodes('{hp percent}%')).toBe(false);
    expect(mayHoldCodes('94% of 900')).toBe(false);
  });

  it('asks Vosh only for text that can hold a code', async () => {
    expect(await promptScriptPasted('{hp}/{maxhp}')).toBeNull();
    expect(invoke).not.toHaveBeenCalled();
    const opened = { script: { l: [] }, text: '{hp}' };
    vi.mocked(invoke).mockResolvedValueOnce(opened);
    expect(await promptScriptPasted('%hp')).toBe(opened);
    expect(invoke).toHaveBeenCalledWith('prompt_script_pasted', { source: '%hp' });
  });
});
