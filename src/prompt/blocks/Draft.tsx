import { useState, type InputHTMLAttributes } from 'react';

type Own = 'value' | 'onChange' | 'onBlur' | 'onKeyDown';

interface DraftProps extends Omit<InputHTMLAttributes<HTMLInputElement>, Own> {
  value: string;
  /** Take what you typed. False leaves the prompt as it is, and the field
   *  goes back to `value` as you leave it. */
  onValue: (typed: string) => boolean | void;
  /** Take it only as you leave the field or press Return. */
  late?: boolean;
}

/** A field that shows what you type until you leave it, and then what
 *  the prompt holds. */
export function Draft({ value, onValue, late = false, ...rest }: DraftProps) {
  const [typed, setTyped] = useState<string | null>(null);
  const settle = () => {
    if (late && typed !== null && typed !== value) onValue(typed);
    setTyped(null);
  };
  return (
    <input
      autoCapitalize="off"
      autoComplete="off"
      spellCheck={false}
      {...rest}
      value={typed ?? value}
      onChange={(e) => {
        setTyped(e.target.value);
        if (!late) onValue(e.target.value);
      }}
      onBlur={settle}
      onKeyDown={(e) => {
        if (e.key === 'Enter') settle();
      }}
    />
  );
}
