import { createContext, useContext } from 'react';
import type { EditorKind } from '../promptWindowLink';

// Your prompt and your vitals text share one editor. These are the words
// that differ.

const WORDS = {
  prompt: {
    edit: 'Edit the prompt',
    blocks: 'Your prompt in blocks',
    keys: 'Type into your prompt',
    script: 'The prompt script',
    inYours: 'In your prompt',
    clickElse: 'Click it on the prompt to edit it.',
    hint: 'Type { to add a value. A line that has only if, else or end does not show in your prompt.',
  },
  vitals: {
    edit: 'Edit your vitals text',
    blocks: 'Your vitals text in blocks',
    keys: 'Type into your vitals text',
    script: 'The script of your vitals text',
    inYours: 'In your text',
    clickElse: 'Click it in the blocks to edit it.',
    hint: 'Type { to add a value. A line that has only if, else or end does not show in your text.',
  },
} as const satisfies Record<EditorKind, Record<string, string>>;

const Kind = createContext<EditorKind>('prompt');

export const EditorKindProvider = Kind.Provider;

export function useEditorWords() {
  return WORDS[useContext(Kind)];
}
