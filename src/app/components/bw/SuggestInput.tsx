import React from 'react';
import { HintField } from '@/app/components/bw/HintField';
import { Check } from '@/app/components/icons';
import { useT } from '@/lib/i18n';
import { cn } from '@/app/components/ui/utils';

/**
 * A text field with a suggestion that is never its value on its own.
 *
 * The suggestion shows as the placeholder (greyed) while the field is
 * empty, with an accept button on the right of the field: only a tap there
 * (or typing it) makes it the value. Otherwise the field stays empty.
 *
 * Partner feedback 12-02 (#6): a new rider channel came with "SM58" already
 * typed in MIC / DI, to delete by hand whenever it wasn't an SM58. Use this
 * wherever the app has a likely value to offer.
 */
export interface SuggestInputProps extends Omit<React.InputHTMLAttributes<HTMLInputElement>, 'value' | 'onChange' | 'placeholder'> {
  value: string;
  onValueChange: (value: string) => void;
  /** The likely value: placeholder plus the accept button. Nothing when empty. */
  suggestion?: string | null;
  /** Placeholder when there is no suggestion. */
  placeholder?: string;
  /** Classes of the input (the field's look); the accept button sits inside it, on the right. */
  inputClassName?: string;
  /** Accessible name of the accept button ("Use SM58" by default). */
  acceptLabel?: string;
}

export const SuggestInput = React.forwardRef<HTMLInputElement, SuggestInputProps>(
  ({ value, onValueChange, suggestion, placeholder, inputClassName, acceptLabel, className, ...rest }, ref) => {
    const t = useT();
    const inner = React.useRef<HTMLInputElement | null>(null);
    React.useImperativeHandle(ref, () => inner.current as HTMLInputElement);
    const offer = !value && !!suggestion?.trim();
    return (
      <span className={cn('relative flex items-center min-w-0 w-full', className)}>
        <HintField hint={suggestion?.trim() || placeholder} className="flex-1">
        <input
          ref={inner}
          value={value}
          placeholder={suggestion?.trim() || placeholder}
          onChange={(e) => onValueChange(e.target.value)}
          data-suggestion={offer ? suggestion!.trim() : undefined}
          className={cn(inputClassName, 'placeholder:text-muted-foreground/60', offer && 'pr-12')}
          {...rest}
        />
        </HintField>
        {offer && (
          <button
            type="button"
            aria-label={acceptLabel || t('Use {name}', { name: suggestion!.trim() })}
            title={acceptLabel || t('Use {name}', { name: suggestion!.trim() })}
            data-testid="suggestion-accept"
            // Keep the keyboard up: the tap fills the field, focus stays in it.
            onMouseDown={(e) => e.preventDefault()}
            onClick={() => {
              onValueChange(suggestion!.trim());
              inner.current?.focus();
            }}
            className="absolute right-1.5 top-1/2 -translate-y-1/2 w-9 h-9 after:absolute after:-inset-1 after:content-[''] rounded-full flex items-center justify-center bg-foreground/[0.08] text-foreground cursor-pointer active:scale-90 transition-transform"
          >
            <Check className="w-4 h-4" aria-hidden />
          </button>
        )}
      </span>
    );
  },
);
SuggestInput.displayName = 'SuggestInput';

/**
 * The accept button alone, for fields that draw their own box (PillField's
 * `trailing`): shown while the field is empty, a tap makes the suggestion
 * the value.
 */
export const SuggestionAccept: React.FC<{ value: string; suggestion?: string | null; onAccept: (value: string) => void }> = ({
  value,
  suggestion,
  onAccept,
}) => {
  const t = useT();
  const s = suggestion?.trim();
  if (value || !s) return null;
  return (
    <button
      type="button"
      aria-label={t('Use {name}', { name: s })}
      title={t('Use {name}', { name: s })}
      data-testid="suggestion-accept"
      onMouseDown={(e) => e.preventDefault()}
      onClick={() => onAccept(s)}
      className="relative -mr-2 w-9 h-9 after:absolute after:-inset-1 after:content-[''] shrink-0 rounded-full flex items-center justify-center bg-foreground/[0.08] text-foreground cursor-pointer active:scale-90 transition-transform"
    >
      <Check className="w-4 h-4" aria-hidden />
    </button>
  );
};
