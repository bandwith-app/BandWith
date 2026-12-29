import React from 'react';
import { cn } from '@/app/components/ui/utils';
import { useLargeText } from '@/lib/textScale';

/**
 * A field and its example ("Client full name"). A field shows one line of its example, so with the phone's text
 * enlarged a long one was kept small, less than the label over it. There the example is drawn by us, as large as
 * the label or more, on as many lines as it needs; it goes when something is typed. At the normal size it is the
 * field alone. src/styles/large-text.css has its sizes.
 */
export const HintField: React.FC<{ hint?: string; className?: string; children: React.ReactElement<{ className?: string }> }> = ({ hint, className, children }) => {
  const large = useLargeText();
  // Once typed in, the example's lines stay the field's: given back as the focus left, what was under the
  // field moved away from the finger, and the first tap there was lost.
  const [touched, setTouched] = React.useState(false);
  if (!large || !hint) return children;
  // "3:30" is one thing: never "3:" over "30".
  const number = /^[\d:.,/]+$/.test(hint);
  return (
    <span data-hint-field="" data-hint-touched={touched ? '' : undefined} onFocus={() => setTouched(true)} className={cn('grid min-w-0', className)}>
      {children}
      {/* The field's own letters and padding, without its box. The same words are its placeholder: read once. */}
      <span aria-hidden data-field-hint="" className={cn(children.props.className, '!text-muted-foreground')} style={number ? { whiteSpace: 'nowrap' } : undefined}>
        {hint}
      </span>
    </span>
  );
};
