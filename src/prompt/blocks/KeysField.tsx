import type { RefObject } from 'react';
import { useEditorWords } from './editorKind';
import type { BlockKeys } from './useBlockKeys';

/** The field your keys go to while you work on the blocks. A field alone
 *  takes accents, input methods, copy and paste on every system. */
export function KeysField({
  field,
  keys,
}: {
  field: RefObject<HTMLTextAreaElement>;
  keys: BlockKeys;
}) {
  return (
    <textarea
      ref={field}
      className="pb-keys"
      aria-label={useEditorWords().keys}
      autoCapitalize="off"
      autoComplete="off"
      autoCorrect="off"
      spellCheck={false}
      onInput={(e) => {
        if ((e.nativeEvent as InputEvent).isComposing) return;
        const words = e.currentTarget.value;
        e.currentTarget.value = '';
        keys.typed(words);
      }}
      onCompositionEnd={(e) => {
        e.currentTarget.value = '';
        keys.typed(e.data);
      }}
      onCopy={(e) => {
        if (keys.copy(e.clipboardData)) e.preventDefault();
      }}
      onCut={(e) => {
        if (keys.cut(e.clipboardData)) e.preventDefault();
      }}
      onPaste={(e) => {
        e.preventDefault();
        keys.paste(e.clipboardData.getData('text/plain'));
      }}
    />
  );
}
