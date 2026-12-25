import { openPromptSteps } from '../ipc/prompt';
import { emitPromptWindowDone } from '../ipc/windows';
import { BlocksEditor } from './blocks/BlocksEditor';
import { PROMPT_DESK } from './blocks/desks';
import { EditorWindow } from './EditorWindow';

// Edit the prompt, in a window of its own that stays in front of the
// game, so you see your real prompt change as you edit it. The steps
// that tell Vosh your game's prompt stay in the older card over the
// terminal, so the window closes for them, and the card opens it again.

export function PromptWindow() {
  return (
    <EditorWindow title="Edit the prompt">
      {({ session, look, close }) => (
        <BlocksEditor
          key={session}
          desk={PROMPT_DESK}
          session={session}
          {...look}
          onSteps={(step) => {
            void openPromptSteps(step ?? 'first');
            close();
          }}
          onDone={() => {
            void emitPromptWindowDone();
            close();
          }}
        />
      )}
    </EditorWindow>
  );
}
