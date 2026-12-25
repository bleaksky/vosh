// The `[prompt]` table the prompt card works on, saved as the card
// changes it.

import { useCallback, useRef, useState } from 'react';
import { promptConfigSet, type PromptConfig } from '../ipc/prompt';
import { pushToast } from '../stores/toasts';

/** The table of `session`. The card puts one it reads in with take, bumps
 *  opens each time it opens, and calls forget as it opens again for
 *  another profile, so nothing saves until it reads that one's table. */
export function usePromptTable(session: number) {
  const [config, setConfig] = useState<PromptConfig | null>(null);
  const latest = useRef<PromptConfig | null>(null);
  // Counts each time the card opens, for the profile active then. A read
  // or a save begun for an earlier one never lands on this one.
  const opens = useRef(0);

  // take and forget keep one identity, so the card's open effect can list
  // them and still run only as the card mounts.
  const take = useCallback((next: PromptConfig) => {
    latest.current = next;
    setConfig(next);
  }, []);
  const forget = useCallback(() => {
    latest.current = null;
    setConfig(null);
  }, []);

  /** Save `next`, and say whether it saved while the card still shows the
   *  same profile. `asIs` keeps an empty design empty. */
  const save = async (next: PromptConfig, asIs = false): Promise<boolean> => {
    const before = latest.current;
    if (!before) return false;
    const at = opens.current;
    take(next);
    try {
      await promptConfigSet(next, { asIs, session });
      return at === opens.current;
    } catch (e) {
      if (at === opens.current) take(before);
      pushToast({ kind: 'error', message: String(e) });
      return false;
    }
  };

  return { config, opens, take, forget, save };
}
