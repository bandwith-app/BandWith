import React, { useState, useEffect, useRef, useId } from 'react';
import { HintField } from '@/app/components/bw/HintField';
import { MapPin, Loader2 } from '@/app/components/icons';
import { cn } from './utils';
import { searchVenues, getGooglePlaceDetails, rememberPickedPlace, venueFields, type VenuePlace } from '@/lib/services/location';
import { useT } from '@/lib/i18n';

/** A field the user types text into (not a checkbox, radio or button). */
const NO_TEXT = new Set(['button', 'checkbox', 'color', 'file', 'hidden', 'image', 'radio', 'range', 'reset', 'submit']);
const typesText = (el: Element): boolean =>
  el instanceof HTMLTextAreaElement ||
  (el instanceof HTMLInputElement && !NO_TEXT.has(el.type)) ||
  (el instanceof HTMLElement && el.isContentEditable);

const newSessionToken = (): string | undefined => {
  try {
    return crypto.randomUUID();
  } catch {
    return undefined;
  }
};

export interface VenueAutocompleteProps {
  value: string;
  onChange: (value: string) => void;
  onSelect: (place: VenuePlace) => void;
  placeholder?: string;
  className?: string;
  containerClassName?: string;
  disabled?: boolean;
  autoFocus?: boolean;
  required?: boolean;
  /** Title of the suggestion list (default "Suggested venues"). */
  heading?: string;
  /** id for the input, so an external <label htmlFor> can point at it. */
  inputId?: string;
  /** What is looked for is a person's own address: not kept as the place picked last. */
  ownAddress?: boolean;
  /** Under the field and over the places found (the "Keep" offer): read and tapped while typing. A tap closes the list. */
  below?: React.ReactNode;
}

export const VenueAutocomplete: React.FC<VenueAutocompleteProps> = ({
  value,
  onChange,
  onSelect,
  placeholder,
  className,
  containerClassName,
  disabled = false,
  autoFocus = false,
  required = false,
  heading,
  inputId,
  ownAddress = false,
  below,
}) => {
  const t = useT();
  const [isOpen, setIsOpen] = useState(false);
  const [suggestions, setSuggestions] = useState<VenuePlace[]>([]);
  const [isLoading, setIsLoading] = useState(false);
  const [highlightedIndex, setHighlightedIndex] = useState(-1);
  // Read out by screen readers when a venue is picked (the list closes).
  const [announce, setAnnounce] = useState('');
  const containerRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const debounceTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const abortControllerRef = useRef<AbortController | null>(null);
  // One Google session from the first keystroke to the pick (billed as one search).
  const sessionTokenRef = useRef<string | undefined>(undefined);
  const listboxId = useId();
  const optionId = (idx: number) => `${listboxId}-option-${idx}`;
  const activeOption = isOpen && highlightedIndex >= 0 && highlightedIndex < suggestions.length ? highlightedIndex : -1;
  // The highlighted suggestion stays in view as the arrows move it.
  useEffect(() => {
    if (activeOption < 0) return;
    document.getElementById(optionId(activeOption))?.scrollIntoView?.({ block: 'nearest' });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeOption]);
  /** At least half of the option shows in the list (no layout: it counts as shown). */
  const optionInView = (idx: number): boolean => {
    const el = document.getElementById(optionId(idx));
    const list = el?.closest('[role="listbox"]');
    if (!el || !list) return false;
    const r = el.getBoundingClientRect();
    const l = list.getBoundingClientRect();
    if (!r.height || !l.height) return true;
    const shown = Math.min(r.bottom, l.bottom) - Math.max(r.top, l.top);
    return shown >= r.height / 2;
  };
  // Where a touch on a suggestion started: a tap picks it, a scroll doesn't.
  const touchStartRef = useRef<{ x: number; y: number } | null>(null);

  // The field was left (98): places found after that wait for it, never opening over what the user went on to.
  const leftRef = useRef(false);

  // The page closes: a search still waiting or on its way is called off.
  useEffect(
    () => () => {
      if (debounceTimerRef.current) clearTimeout(debounceTimerRef.current);
      abortControllerRef.current?.abort();
    },
    [],
  );

  // Close dropdown when clicking outside
  useEffect(() => {
    const handleClickOutside = (e: MouseEvent | TouchEvent) => {
      // In a sheet the list holds its foot down: gone at the press, Save would move from under the finger. It goes with the tap.
      if (e.type !== 'click' && containerRef.current?.closest('.bw-sheet')) return;
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        leftRef.current = true;
        setIsOpen(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    document.addEventListener('touchstart', handleClickOutside);
    document.addEventListener('click', handleClickOutside, true);
    return () => {
      document.removeEventListener('mousedown', handleClickOutside);
      document.removeEventListener('touchstart', handleClickOutside);
      document.removeEventListener('click', handleClickOutside, true);
    };
  }, []);

  // Debounced search when user types
  const handleInputChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const query = e.target.value;
    onChange(query);
    leftRef.current = false;
    setHighlightedIndex(-1);

    if (debounceTimerRef.current) {
      clearTimeout(debounceTimerRef.current);
    }
    if (abortControllerRef.current) {
      abortControllerRef.current.abort();
    }

    if (!query || query.trim().length < 2) {
      setSuggestions([]);
      setIsLoading(false);
      setIsOpen(false);
      return;
    }

    sessionTokenRef.current ??= newSessionToken();
    const sessionToken = sessionTokenRef.current;
    setIsLoading(true);
    debounceTimerRef.current = setTimeout(async () => {
      const controller = new AbortController();
      abortControllerRef.current = controller;

      try {
        const results = await searchVenues(query, controller.signal, { sessionToken });
        setSuggestions(results);
        setIsOpen(results.length > 0 && !leftRef.current);
      } catch (err: any) {
        if (err.name !== 'AbortError') {
          console.warn('[VenueAutocomplete] Error fetching suggestions:', err);
          setSuggestions([]);
        }
      } finally {
        setIsLoading(false);
      }
    }, 280);
  };

  // The latest pick: a slower, older one never lands over it.
  const pickRef = useRef(0);
  const handleSelectPlace = async (place: VenuePlace) => {
    const pick = ++pickRef.current;
    let selectedPlace = place;
    // While the details load (after Tab focus has moved on), what the user
    // types is theirs: in the venue field it replaces the pick, and in
    // another field (Address) it is never overwritten by the late details.
    let typedHere = false;
    let typedElsewhere = false;
    // Only text typed in the same form, dialog or page (its Address, city…):
    // not a checkbox there, nor a field on another layer (the chat on the
    // other Duo page). A host with none of those (the pricing sheet, the band
    // edit) counts the whole page.
    const scope = inputRef.current?.closest('form, [role=dialog], .bw-pane-detail') ?? document.body;
    const onInput = (e: Event) => {
      const target = e.target as Element | null;
      if (target === inputRef.current) typedHere = true;
      else if (target && scope.contains(target) && typesText(target)) typedElsewhere = true;
    };
    if (place.provider === 'google' && place.placeId && (!place.latitude || !place.city || !place.address)) {
      document.addEventListener('input', onInput, true);
      document.addEventListener('change', onInput, true);
      try {
        const details = await getGooglePlaceDetails(place.placeId, undefined, sessionTokenRef.current);
        if (details) {
          selectedPlace = {
            ...place,
            ...details,
            // Keep user-friendly display name if details name is available
            name: details.name || place.name,
          };
        }
      } catch (err) {
        console.warn('[VenueAutocomplete] Could not fetch place details:', err);
      } finally {
        document.removeEventListener('input', onInput, true);
        document.removeEventListener('change', onInput, true);
      }
    }
    if (pick !== pickRef.current || typedHere) return;
    sessionTokenRef.current = undefined;
    if (!ownAddress) rememberPickedPlace(selectedPlace);
    onChange(venueFields(selectedPlace).location);
    setAnnounce(t('Venue chosen: {name}', { name: venueFields(selectedPlace).location }));
    // The form fills its other fields from the pick (Address, city…): not
    // once the user has started typing in them.
    if (!typedElsewhere) onSelect(selectedPlace);
    setIsOpen(false);
    setSuggestions([]);
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (!isOpen || suggestions.length === 0) {
      if (e.key === 'Escape' && isOpen) {
        e.preventDefault();
        setIsOpen(false);
      }
      return;
    }

    switch (e.key) {
      case 'ArrowDown':
        e.preventDefault();
        setHighlightedIndex(prev => (prev < suggestions.length - 1 ? prev + 1 : 0));
        break;
      case 'ArrowUp':
        e.preventDefault();
        setHighlightedIndex(prev => (prev > 0 ? prev - 1 : suggestions.length - 1));
        break;
      case 'Enter':
        e.preventDefault();
        if (highlightedIndex >= 0 && highlightedIndex < suggestions.length) {
          handleSelectPlace(suggestions[highlightedIndex]);
        } else {
          // What was typed is kept as it is: the list leaves, so what it covers (Save) can be reached.
          setIsOpen(false);
        }
        break;
      case 'Escape':
        e.preventDefault();
        setIsOpen(false);
        break;
      case 'Tab':
        // Leaving the field picks the highlighted venue (ARIA 1.2 combobox),
        // or just closes the list; focus moves on as usual.
        // A highlighted venue scrolled out of the list is not picked unseen.
        if (activeOption >= 0 && optionInView(activeOption)) handleSelectPlace(suggestions[activeOption]);
        else setIsOpen(false);
        break;
    }
  };

  // In a sheet the list is part of it, and the sheet grows: over it, its foot cut the places below the first.
  const inSheet = isOpen && !!containerRef.current?.closest('.bw-sheet');
  return (
    <div ref={containerRef} className={cn('relative w-full', containerClassName)}>
      <span role="status" aria-live="polite" className="sr-only">
        {announce}
      </span>
      <div className="relative flex items-center">
        <HintField hint={placeholder ?? t('Venue name')} className="flex-1">
        <input
          ref={inputRef}
          id={inputId}
          type="text"
          value={value}
          onChange={handleInputChange}
          onKeyDown={handleKeyDown}
          onBlur={() => {
            leftRef.current = true;
          }}
          onFocus={() => {
            leftRef.current = false;
            if (suggestions.length > 0) setIsOpen(true);
          }}
          placeholder={placeholder ?? t('Venue name')}
          autoCorrect="off"
          spellCheck={false}
          disabled={disabled}
          autoFocus={autoFocus}
          required={required}
          role="combobox"
          aria-autocomplete="list"
          aria-expanded={isOpen}
          aria-controls={isOpen ? listboxId : undefined}
          aria-activedescendant={activeOption >= 0 ? optionId(activeOption) : undefined}
          className={cn(
            'w-full bg-transparent bw-body-lg text-foreground focus:outline-none placeholder:text-muted-foreground/60 transition-colors pr-8',
            className
          )}
        />
        </HintField>

        {/* Loading or Clear action indicator */}
        <div className="absolute right-1 top-1/2 -translate-y-1/2 flex items-center gap-1.5 pointer-events-none">
          {isLoading && (
            <Loader2 className="w-4 h-4 text-muted-foreground animate-spin" aria-label={t('Searching')} />
          )}
        </div>
      </div>

      {below && (
        <div
          className="flex flex-col [&:not(:empty)]:pt-2"
          onClick={() => {
            leftRef.current = true;
            setIsOpen(false);
          }}
        >
          {below}
        </div>
      )}

      {/* Suggestions, as light or dark as the form */}
      {isOpen && suggestions.length > 0 && (
        <div
          id={listboxId}
          role="listbox"
          className={cn(
            'mt-2 p-2 bg-popover text-popover-foreground border border-border rounded-3xl max-h-72 overflow-y-auto animate-in fade-in slide-in-from-top-1 duration-150',
            inSheet ? 'relative' : 'absolute z-50 left-0 right-0 top-full shadow-[0_12px_32px_rgba(0,0,0,0.14)]',
          )}
        >
          <div className="px-3 pt-2 pb-2 flex items-center justify-between gap-3">
            <span className="bw-label-sm text-muted-foreground">{heading ?? t('Suggested venues')}</span>
            <span className="bw-label-xs text-muted-foreground">
              {suggestions[0]?.provider === 'google' ? 'Google Maps' : 'OpenStreetMap'}
            </span>
          </div>
          <div className="flex flex-col gap-1">
            {suggestions.map((item, idx) => {
              const isSelected = idx === highlightedIndex;
              // Same split the form gets: title = Location, subtext = Address.
              const { location: title, address: subtext } = venueFields(item);

              return (
                <button
                  key={`${item.placeId || item.name}-${idx}`}
                  type="button"
                  id={optionId(idx)}
                  role="option"
                  aria-selected={isSelected}
                  // The field keeps focus; arrows move the highlight (aria-activedescendant).
                  tabIndex={-1}
                  onMouseEnter={() => setHighlightedIndex(idx)}
                  onClick={() => handleSelectPlace(item)}
                  // iOS with the keyboard up: the tap only blurs the field (the
                  // keyboard closes, no click follows), so a tap picks on touchend.
                  // preventDefault there also stops the click that would follow.
                  onTouchStart={(e) => {
                    const p = e.touches[0];
                    touchStartRef.current = p ? { x: p.clientX, y: p.clientY } : null;
                  }}
                  onTouchEnd={(e) => {
                    const start = touchStartRef.current;
                    const p = e.changedTouches[0];
                    touchStartRef.current = null;
                    if (!start || !p || Math.abs(p.clientX - start.x) > 10 || Math.abs(p.clientY - start.y) > 10) return;
                    e.preventDefault();
                    handleSelectPlace(item);
                  }}
                  className={cn(
                    'w-full text-left p-3 rounded-full flex items-center gap-3 transition-colors',
                    isSelected ? 'bg-foreground/[0.06]' : 'hover:bg-foreground/[0.06]'
                  )}
                >
                  <MapPin className="w-5 h-5 shrink-0 text-muted-foreground" aria-hidden />
                  <span className="flex-1 min-w-0 flex flex-col">
                    <span className="bw-label-md text-foreground truncate">{title}</span>
                    {subtext && <span className="bw-body-sm text-muted-foreground truncate">{subtext}</span>}
                  </span>
                  {/* Google asks for its name on each; the others' is at the top of the list. */}
                  {item.provider === 'google' && <span className="bw-label-xs text-muted-foreground shrink-0">Google</span>}
                </button>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
};
