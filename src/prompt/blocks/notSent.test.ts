import { describe, expect, it } from 'vitest';
import type { PromptFieldState, PromptState } from '../../ipc/prompt';
import type { ScriptUnit } from '../../ipc/promptScript';
import { commandOf, commandToSend } from './notSent';

const field = (name: string, more: Partial<PromptFieldState> = {}) =>
  ({
    name,
    codes: ['%i'],
    package: null,
    new_build: false,
    state: 'missing',
    in_prompt: false,
    ...more,
  }) as PromptFieldState;
const stateOf = (catalog: PromptFieldState[], more: Partial<PromptState> = {}) =>
  ({
    catalog,
    new_build: true,
    packages: ['Char.Vitals'],
    setting: '%n%P%C<%hhp %mm %vmv> ',
    ...more,
  }) as PromptState;

describe('a value the game does not send', () => {
  const state = stateOf([field('stallion')]);

  it('comes once your prompt in the game has its code', () => {
    expect(commandToSend('stallion', state)).toBe('prompt %n%P%C<%hhp %mm %vmv> %i');
    expect(commandToSend('stallion', stateOf([field('stallion', { in_prompt: true })]))).toBeNull();
  });

  it('goes before the new line your prompt ends on', () => {
    const on = (setting: string) => commandToSend('stallion', { ...state, setting });
    expect(on('<%hhp> %c')).toBe('prompt <%hhp> %i%c');
    expect(on('%c<%hhp>%c%c')).toBe('prompt %c<%hhp> %i%c%c');
    expect(on('')).toBe('prompt %i');
  });

  it('has a value from your scripts too', () => {
    expect(commandToSend('stallion', stateOf([field('stallion', { state: 'value' })]))).toBeNull();
  });

  it('is none of what a package brings later, as your tank in a fight', () => {
    const tank = field('tank', { codes: ['%n'], package: 'Char.Combat', new_build: true });
    expect(commandToSend('tank', stateOf([tank]))).toBeNull();
    // An older build sends it only in your prompt.
    expect(commandToSend('tank', stateOf([tank], { new_build: false }))).toMatch(/ %n$/);
    // And before the first package, Vosh cannot tell the build.
    expect(commandToSend('tank', stateOf([tank], { new_build: false, packages: [] }))).toBeNull();
  });

  it('offers a code for staff to staff only', () => {
    const olc = field('olc', { codes: ['%o'], group: 'building' });
    const area = field('area_num', { codes: ['%b'], group: 'room' });
    const catalog = [olc, area];
    expect(commandToSend('olc', stateOf(catalog))).toBeNull();
    expect(commandToSend('area_num', stateOf(catalog))).toBeNull();
    const staff = stateOf(catalog, { packages: ['Imm.Queues'] });
    expect(commandToSend('olc', staff)).toMatch(/ %o$/);
    expect(commandToSend('area_num', staff)).toMatch(/ %b$/);
  });

  it('needs a game with these codes', () => {
    expect(commandToSend('stallion', { ...state, setting: null })).toBeNull();
    expect(commandToSend('stallion', null)).toBeNull();
    expect(commandToSend('worry', state)).toBeNull();
  });

  it('is found in the block that shows it', () => {
    const val = (n: string): ScriptUnit => ({ t: 'val', e: { k: 'name', n }, fns: [], st: {} });
    expect(commandOf(val('stallion'), state)).not.toBeNull();
    expect(commandOf(val('hp'), state)).toBeNull();
    expect(commandOf({ t: 'nl' }, state)).toBeNull();
  });
});
