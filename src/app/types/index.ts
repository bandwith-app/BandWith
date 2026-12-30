// App-wide type definitions

// Tab types
export type TabName = 'Home' | 'Events' | 'Chat' | 'More';

// View modes
export type EventViewMode = 'list' | 'calendar';

// Card types for expanded state
export type ExpandedCardType = 'finance' | 'quotes' | 'fee' | null;

// Event creation types
export type CreateEventType = 'gig' | 'quote' | 'rehearsal' | 'personal' | 'away' | 'song' | null;

// Quote modal types
export type QuoteModalType = 'create' | 'detail' | 'edit' | null;

// Re-export Quote types
export type { Quote, QuoteLineItem, QuoteStatus } from '../data/quotes';

// Re-export rehearsal types
export * from '../components/rehearsal/types';
