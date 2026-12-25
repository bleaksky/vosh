import { useEffect, useState } from 'react';
import { cx } from '../../ui';

/** How long Copy says Copied. */
const COPIED_MS = 1400;

/** Copies `text`, and says so for a moment. A press leaves the keys where
 *  they are, so the text field you came from keeps its cursor. */
export function CopyButton({ text, className }: { text: string; className?: string }) {
  const [copied, setCopied] = useState(false);
  useEffect(() => {
    if (!copied) return;
    const timer = setTimeout(() => setCopied(false), COPIED_MS);
    return () => clearTimeout(timer);
  }, [copied]);
  return (
    <button
      type="button"
      className={cx('pb-btn', className)}
      onMouseDown={(e) => e.preventDefault()}
      onClick={() => {
        void navigator.clipboard
          .writeText(text)
          .then(() => setCopied(true))
          .catch((e: unknown) => console.error('[prompt blocks] copying failed', e));
      }}
    >
      {copied ? 'Copied' : 'Copy'}
    </button>
  );
}
