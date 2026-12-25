import { useEffect, useRef, type KeyboardEvent } from 'react';
import {
  promptBlocks,
  promptScriptPasted,
  promptScriptRead,
  type Script,
  type ScriptUnit,
} from '../../ipc/promptScript';
import type { StyleFlag } from './edits';
import { paste, pickedScript, toggleFlag } from './edits';
import { erase, insert, listAt, remove, step, text, type, type Tree } from './tree';
import type { BlocksState } from './useBlocks';

// The keys that work on the blocks: typing, the arrows, Delete, the
// styles, Undo, and copy and paste, which carry a piece of script.

interface KeysArgs {
  blocks: BlocksState;
  session: number;
  /** Go to the search for a value. */
  onFind: () => void;
  /** Bring the picked block into view after the next render. */
  reveal: () => void;
}

const STYLE_KEYS: Record<string, StyleFlag | 'underline'> = {
  b: 'bold',
  i: 'italic',
  u: 'underline',
};

/** Text that is no script, a block for each line and a new line between. */
export function plainScript(words: string): Script {
  const l = words
    .split('\n')
    .flatMap((line, i): ScriptUnit[] => [
      ...(i > 0 ? [{ t: 'nl' } as const] : []),
      ...(line ? [text(line)] : []),
    ]);
  return { l };
}

export function useBlockKeys({ blocks, session, onFind, reveal }: KeysArgs) {
  const { tree } = blocks;
  // The selection as script, ready before you copy it, since a copy
  // cannot wait for the backend.
  const copied = useRef<{ of: Tree; text: string } | null>(null);
  useEffect(() => {
    if (!tree?.sel) return;
    let alive = true;
    promptBlocks({ script: pickedScript(tree), preview: 'now' }, session)
      .then(({ text: script }) => {
        if (alive) copied.current = { of: tree, text: script };
      })
      .catch(() => {});
    return () => {
      alive = false;
    };
  }, [tree, session]);

  const typed = (words: string) => {
    if (!words) return;
    blocks.edit((t) => type(t, words), 'type');
    reveal();
  };

  /** Run the key on the blocks. True when it was one of theirs. */
  const press = (e: KeyboardEvent): boolean => {
    // The key that ends an accent or an input method is not one of ours.
    // WebKit sends it after the end, as key 229.
    if (!tree || e.nativeEvent.isComposing || e.nativeEvent.keyCode === 229) return false;
    const key = e.key.toLowerCase();
    if (e.metaKey || e.ctrlKey) {
      if (key === 'z') {
        if (e.shiftKey) blocks.redo();
        else blocks.undo();
        reveal();
        return true;
      }
      const style = STYLE_KEYS[key];
      if (style) {
        if (tree.sel) blocks.edit((t) => toggleFlag(t, style));
        return true;
      }
      if (key === 'a') {
        const all = listAt(tree.script, [])?.length ?? 0;
        blocks.select({ sel: all > 0 ? { path: [], a: 0, b: all } : null, car: null });
        return true;
      }
      return false;
    }
    switch (e.key) {
      case 'Backspace':
      case 'Delete':
        blocks.edit((t) => erase(t, e.key === 'Delete'), 'erase');
        reveal();
        return true;
      case 'ArrowLeft':
      case 'ArrowRight':
        blocks.select(step(tree, e.key === 'ArrowLeft' ? -1 : 1, e.shiftKey));
        reveal();
        return true;
      case 'Home':
      case 'End':
        blocks.select({
          sel: null,
          car: { path: [], i: e.key === 'Home' ? 0 : tree.script.l.length },
        });
        return true;
      case 'Enter':
        blocks.edit((t) => insert(t, [{ t: 'nl' }]));
        reveal();
        return true;
      case '{':
      case '%':
        onFind();
        return true;
      default:
        return false;
    }
  };

  const copy = (data: DataTransfer | null) => {
    const { current } = copied;
    if (!data || !tree?.sel || current?.of !== tree) return false;
    data.setData('text/plain', current.text.replace(/\n$/, ''));
    return true;
  };

  const put = (from: string) => {
    const words = from.replace(/\r\n?/g, '\n');
    if (!words) return;
    promptScriptPasted(words)
      .then((old) => old ?? promptScriptRead(words, { session }))
      .then((read) => {
        const script = 'script' in read ? read.script : plainScript(words);
        blocks.edit((t) => paste(t, script));
        blocks.repick();
        reveal();
      })
      .catch((e: unknown) => console.error('[prompt blocks] pasting failed', e));
  };

  return {
    press,
    typed,
    copy,
    cut: (data: DataTransfer | null) => {
      if (!copy(data)) return false;
      blocks.edit(remove);
      return true;
    },
    paste: put,
  };
}

export type BlockKeys = ReturnType<typeof useBlockKeys>;
