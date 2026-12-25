import { describe, expect, it } from 'vitest';
import { Saver } from './saver';

const turn = () => new Promise((done) => setTimeout(done, 0));

describe('saving as you change the prompt', () => {
  it('runs one save at a time and skips to the last change', async () => {
    const wrote: string[] = [];
    let finish = () => {};
    const saver = new Saver<string>((text) => {
      wrote.push(text);
      return new Promise((done) => (finish = done));
    });
    expect(saver.idle).toBe(true);
    for (const text of ['a', 'ab', 'abc']) saver.put(text);
    expect(wrote).toEqual(['a']);
    expect(saver.idle).toBe(false);
    finish();
    await turn();
    expect(wrote).toEqual(['a', 'abc']);
    finish();
    await turn();
    expect(saver.idle).toBe(true);
  });

  it('forgets a save that waits once you leave its profile', async () => {
    const wrote: string[] = [];
    const saver = new Saver<string>((text) => {
      wrote.push(text);
      return Promise.resolve();
    });
    saver.put('a');
    saver.put('ab');
    saver.drop();
    await turn();
    expect(wrote).toEqual(['a']);
    saver.put('b');
    expect(wrote).toEqual(['a', 'b']);
  });
});
