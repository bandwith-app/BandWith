import type { SeriesEnd } from '@/lib/seriesEnds';
export type RehearsalType = 'full_band' | 'vocals' | 'rhythm' | 'acoustic' | 'custom';
export type RecurrenceType = 'once' | 'weekly' | 'biweekly' | 'monthly' | 'custom';
export type VenueType = 'free' | 'paid';
export type SongPriority = 'high' | 'medium' | 'low';

export interface RehearsalMember {
  id: string;
  name: string;
  role: string;
  initials: string;
  fee: string;
  status: 'confirmed' | 'pending' | 'declined';
  arrivedAt?: string; // For live mode
}

export interface RehearsalSong {
  id: string;
  title: string;
  artist: string;
  /** The song's key, said in its row. */
  key?: string | null;
  /** The key the setlist it came from plays it in, when that isn't the song's (330): the rehearsal's too. */
  setKey?: string | null;
  duration: string; // "MM:SS"
  notes?: string;
  category?: string; // e.g., "Rock 70", "Italian", "Jazz"
  priority: SongPriority;
  type: 'song' | 'break';
  status?: 'played' | 'playing' | 'pending' | 'skipped'; // For live mode
  links?: string[];
  scoreUploaded?: boolean;
}

export interface SetlistTemplate {
  id: string;
  name: string;
  songIds: string[]; // Order preserved
  /** Its songs can't be read now and aren't on this device. */
  unread?: boolean;
  /** Its songs as kept on this device then (ms), older than the rest. */
  savedAt?: number;
  /** By song: the key this setlist plays it in, when it has its own (330). */
  keys?: Record<string, string>;
  version: number;
  updatedAt: string;
  updatedBy: string;
  derivedFromId?: string;
  lastChangeSummary?: {
    added: number;
    removed: number;
    editedAt?: string;
  };
}

export interface RehearsalSetlistSnapshotFinal {
  id: string;
  name: string; // e.g. "Weekly Band Practice — Setlist"
  createdAt: string;
  createdBy?: string;
  
  sources: Array<{
    templateId: string;
    templateName: string;
    templateVersion: number;
  }>;

  songs: Array<{
    songId: string;
    titleAtSnapshot?: string;
    artistAtSnapshot?: string;
    keyAtSnapshot?: string | null;
    /** As RehearsalSong.setKey. */
    setKey?: string | null;
    durationAtSnapshot?: string;
    sourceTemplateId: string;
  }>;

  mergeReport: {
    totalImportedTemplates: number;
    totalSongsBeforeDedupe: number;
    totalDuplicatesSkipped: number;
    duplicatesSkippedSongIds: string[];
  };
}

export interface RehearsalTask {
  id: string;
  text: string;
  type: 'study' | 'bring' | 'fix' | 'prepare' | 'other';
  assignedTo: string[]; // Array of member IDs or ['all']
  relatedSongId?: string;
  notes?: string;
  isRecurring?: boolean;
  completed: boolean;
  /** Days from the event it is due: they follow its date. */
  dueOffset?: number;
  /** Due on this very day, picked by hand. */
  dueDate?: string | null;
  /** A to-do list task marked Required (239): saved with it. */
  required?: boolean;
}

export interface RehearsalState {
  /**
   * Note for the band (iPad composer card 4, Figma "Focus & note"); saved to
   * events.notes. Undefined in the phone wizard, so editing leaves notes as they are.
   */
  notes?: string;
  // Essentials
  type: RehearsalType;
  title: string;
  location: string;
  address: string;
  date: string;
  time: string;
  duration: string;
  
  // Cost & Venue
  venueType: VenueType;
  showCost: boolean;
  totalCost: string;
  splitMethod: 'equal' | 'custom' | 'admin';
  
  // Recurrence
  recurrence: RecurrenceType;
  /** When a series ends (owner request Dec 15); unset on a new one = 3 months from its date. */
  seriesEnd?: SeriesEnd;
  // Legacy fields kept for compatibility during migration if needed, but primary is recurrence above
  recurrenceType?: 'one_time' | 'recurring';
  recurrenceFrequency?: 'weekly' | 'biweekly' | 'monthly' | 'custom';

  // Audience
  audienceIds: string[]; // If empty/all members included by default
  /** The gig this rehearsal prepares (events.for_event_id, migration 291). */
  forEventId?: string;
  /** The gig's subs to ask (band_deputies ids); unset = every sub booked for the gig. */
  subIds?: string[];
  /** Nobody picked (the last one unticked, or no one fits the session): not everyone (106). */
  audienceNone?: boolean;

  members: RehearsalMember[];
  
  // Runlist (ex-Setlist)
  setlist: RehearsalSong[]; // Legacy/Current working setlist for UI display
  setlistSnapshotFinal?: RehearsalSetlistSnapshotFinal;
  selectedTemplateIdsInOrder?: string[]; // Queue for merging
  
  // Prep
  tasks: RehearsalTask[];
  defaultChecklist: string[]; // Admin defined
  personalChecklist: string[]; // Legacy/User defined
  bandChecklist?: string[]; // Admin-only editable band defaults
  reminderTime: string; // '1_day', etc.
  
  // Meta
  status: 'draft' | 'scheduled' | 'live' | 'completed';
}

/**
 * What "Schedule directly" and "Poll availability" hand each other (owner
 * L1, Dec 15): switching keeps what was typed. Every field optional.
 */
export interface RehearsalCarry {
  title?: string;
  location?: string;
  notes?: string;
  /** YYYY-MM-DD */
  date?: string;
  /** HH:MM */
  start?: string;
  /** HH:MM */
  end?: string;
  // Dec 20 feedback 104: the rest of what was set comes along too.
  /** People picked one by one (absent: everyone). */
  audienceIds?: string[];
  /** Nobody picked yet (106). */
  audienceNone?: boolean;
  /** The songs to work on. */
  setlist?: RehearsalSong[];
  tasks?: RehearsalTask[];
  /** The room: what it costs and how it is split. */
  cost?: Pick<RehearsalState, 'venueType' | 'showCost' | 'totalCost' | 'splitMethod'>;
  recurrence?: RecurrenceType;
  seriesEnd?: SeriesEnd;
  type?: RehearsalType;
  /** The gig it prepares and the subs picked there (285). */
  forEventId?: string;
  subIds?: string[];
}
