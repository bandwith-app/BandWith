import React from 'react';

/** A text field that hands its text over when it is left, not at every letter: so Undo takes back a word. */
export const LateInput: React.FC<
  Omit<React.InputHTMLAttributes<HTMLInputElement>, 'value' | 'defaultValue' | 'onChange'> & {
    value: string;
    /** false: the text can't be used, it stays in the field as typed. */
    onCommit: (text: string) => boolean | void;
  }
> = ({ value, onCommit, onKeyDown, ...rest }) => {
  const [text, setText] = React.useState(value);
  const now = React.useRef({ text, value, onCommit });
  now.current = { text, value, onCommit };
  const [taken, setTaken] = React.useState(0);
  // Taken: the field shows it as it was understood ("bb7" → "Bb7").
  React.useEffect(() => setText(value), [value, taken]);
  /** The last text couldn't be used: what comes next is handed over even when it is the old one again. */
  const refused = React.useRef(false);
  const commit = () => {
    const { text: typed, value: was, onCommit: hand } = now.current;
    if (typed.trim() === was && !refused.current) return;
    refused.current = hand(typed.trim()) === false;
    if (!refused.current) setTaken((n) => n + 1);
  };
  // Closed with a swipe or the phone's Back: the field was never left, its text counts all the same.
  React.useEffect(() => () => commit(), []);
  return (
    <input
      type="text"
      autoComplete="off"
      autoCorrect="off"
      spellCheck={false}
      value={text}
      onChange={(e) => setText(e.target.value)}
      onBlur={commit}
      onKeyDown={(e) => {
        if (e.key === 'Enter') e.currentTarget.blur();
        onKeyDown?.(e);
      }}
      {...rest}
    />
  );
};
