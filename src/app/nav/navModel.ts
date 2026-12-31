/**
 * Where the signed-in app is: ONE model for the menu, the two columns and Back.
 *
 * Before this, about 45 independent open flags lived in AuthenticatedApp and
 * each screen stacked by its own fixed z-index, so the menu lit the wrong
 * item, three columns could show, a page opened under the one on screen and
 * closing landed somewhere else (Dec 20 feedback, cases 1–32, 297, 302, 315).
 *
 * The model is a stack of places. A place is what the screen shows:
 *
 *   - `tab`: the menu section underneath (Home, Calendar, Chat);
 *   - `hub`: one page that takes the list column (Settings, Members,
 *     Repertoire, the Inbox, a Home card, a residency…), or none;
 *   - `detail`: one thing open in the detail column (a gig, a chat, a
 *     notification, the profile), or none;
 *   - `aside`: on two panes only, the detail this one was opened from (a gig
 *     beside its chat), shown in the list column instead of the hub.
 *
 * So at most two columns show (list + detail), there is one detail per hub,
 * and the menu item lit follows the place on top. Opening something pushes a
 * place; closing it (or Back) returns to the place it was opened from.
 *
 * Pure functions only: the React side is `useNav` (./useNav.tsx).
 */
import type { TabName } from '@/app/types';

/** The menu's items, as lit. `More` (the old grid) counts as Settings. */
export type Section = 'Home' | 'Events' | 'Chat' | 'Settings';

/** Pages that take the list column. Add new ones here and to HUB_SECTION. */
export type HubId =
  | 'identity' // the Settings hub (account, band, library)
  | 'settings' // App settings and its sections (arg: the section, e.g. 'plan')
  | 'members'
  | 'repertoire'
  | 'analytics'
  | 'gear'
  | 'contracts'
  | 'templates'
  | 'todos' // every to-do of the coming gigs (2.0)
  | 'riders' // the band's rider and each gig's (2.0)
  | 'deputy'
  | 'pricing' // arg: the first tab
  | 'past' // past events
  | 'residency' // arg: { seriesId, bandId }
  | 'card' // a Home card (arg: 'finance' | 'quotes' | …)
  | 'inbox'; // the notifications list

/** Things that open in the detail column. */
export type DetailId = 'event' | 'chat' | 'notification' | 'profile';

export type LayerId = HubId | DetailId;

export interface Layer<I extends LayerId = LayerId> {
  id: I;
  /** What is open (the gig, the chat, the settings section…). */
  arg?: unknown;
  /** Unique per opening: tells two openings of the same kind apart. */
  key: number;
  /** Shown by the app itself (Home's next gig), not opened by the user: part of its place, never a step of Back. */
  own?: true;
}

export type CarriedPage = 'bandFiles' | 'newGig';

export interface Place {
  tab: TabName;
  hub: Layer<HubId> | null;
  detail: Layer<DetailId> | null;
  aside: Layer<DetailId> | null;
  /**
   * A hub opened over this place from inside it (the plan from a quote's
   * share sheet, pricing from a gig): in front of it, full screen, while the
   * place beneath stays as it was, with its sheets and unsaved edits. Closing
   * it shows that place again (12-20 case 17, review H1/H2).
   */
  over?: Layer<HubId> | null;
  /** The page that was over this place when another opened over it (the plan over pricing over a gig): kept mounted too. */
  under?: Layer<HubId> | null;
  /** A tab opened only to carry this page, drawn over it outside the model: it leaves with that page. */
  carries?: CarriedPage;
}

export interface NavState {
  /** Bottom first; the last place is on screen. Never empty. */
  stack: Place[];
  /** The last key handed out. */
  seq: number;
}

/** The section each hub belongs to; null = the one of the tab beneath (the Inbox). */
export const HUB_SECTION: Record<HubId, Section | null> = {
  identity: 'Settings',
  settings: 'Settings',
  members: 'Settings',
  repertoire: 'Settings',
  analytics: 'Settings',
  gear: 'Settings',
  contracts: 'Settings',
  templates: 'Settings',
  todos: 'Settings',
  riders: 'Settings',
  deputy: 'Settings',
  pricing: 'Settings',
  past: 'Events',
  residency: 'Events',
  card: 'Home',
  inbox: null,
};

/** Details that belong to a section whatever is beneath them. */
const DETAIL_SECTION: Partial<Record<DetailId, Section>> = { profile: 'Settings' };

export const HUB_IDS = Object.keys(HUB_SECTION) as HubId[];
export const DETAIL_IDS: DetailId[] = ['event', 'chat', 'notification', 'profile'];

export const isHubId = (id: LayerId): id is HubId => id in HUB_SECTION;

const emptyPlace = (tab: TabName): Place => ({ tab, hub: null, detail: null, aside: null });

export function initialNav(tab: TabName = 'Home'): NavState {
  return { stack: [emptyPlace(tab)], seq: 0 };
}

export const topOf = (s: NavState): Place => s.stack[s.stack.length - 1];

const tabSection = (tab: TabName): Section => (tab === 'More' ? 'Settings' : tab);

/** The menu item lit for this place. */
export function sectionOf(p: Place): Section {
  if (p.over) return HUB_SECTION[p.over.id] ?? sectionOf({ ...p, over: null });
  if (p.hub) return HUB_SECTION[p.hub.id] ?? (p.detail && DETAIL_SECTION[p.detail.id]) ?? tabSection(p.tab);
  if (p.detail && DETAIL_SECTION[p.detail.id]) return DETAIL_SECTION[p.detail.id]!;
  return tabSection(p.tab);
}

export const litSection = (s: NavState): Section => sectionOf(topOf(s));

/** Is this layer open in the place on screen? (Hub, detail, or a detail kept aside.) */
export function layerIn(p: Place, id: LayerId): Layer | null {
  if (p.over?.id === id) return p.over;
  if (p.under?.id === id) return p.under;
  if (p.hub?.id === id) return p.hub;
  if (p.detail?.id === id) return p.detail;
  if (p.aside?.id === id) return p.aside;
  return null;
}

/** The open layer with this id on screen, or null. */
export const openLayer = (s: NavState, id: LayerId): Layer | null => layerIn(topOf(s), id);

/**
 * What the screen shows, column by column: the list column (a detail kept
 * aside on two panes, else the hub, else the tab) and the detail column.
 * One pane shows the last of them only. Never more than two.
 */
export function columnsOf(p: Place, twoPane: boolean): Array<{ kind: 'tab' | 'hub' | 'detail'; id: string }> {
  const list =
    twoPane && p.aside
      ? { kind: 'detail' as const, id: p.aside.id }
      : p.hub
        ? { kind: 'hub' as const, id: p.hub.id }
        : { kind: 'tab' as const, id: p.tab };
  const cols = p.detail ? [list, { kind: 'detail' as const, id: p.detail.id }] : [list];
  return twoPane ? cols : cols.slice(-1);
}

const hasKey = (p: Place, key: number) =>
  p.over?.key === key ||
  p.under?.key === key || p.hub?.key === key || p.detail?.key === key || p.aside?.key === key;

const withoutKey = (p: Place, key: number): Place => ({
  ...p,
  over: p.over?.key === key ? null : p.over ?? null,
  under: p.under?.key === key || p.over?.key === key ? null : p.under ?? null,
  hub: p.hub?.key === key ? null : p.hub,
  // A detail opened from a closed one goes with it.
  detail: p.detail?.key === key || p.aside?.key === key ? null : p.detail,
  aside: p.aside?.key === key ? null : p.aside,
});

const push = (s: NavState, p: Place): NavState => ({ ...s, stack: [...s.stack, p] });
const replaceTop = (s: NavState, p: Place): NavState => ({ ...s, stack: [...s.stack.slice(0, -1), p] });

export type NavAction =
  /** A menu item: a fresh section, everything else closed. */
  | { type: 'go'; section: Section | TabName }
  /**
   * A tab opened by a notification: in front of the place on screen, and Back returns there.
   * `again`: also when that tab is the place (a page drawn over it was in front).
   */
  | { type: 'openTab'; tab: TabName; again?: boolean; carries?: CarriedPage }
  /**
   * A page in the list column, in front; Back returns here. Same hub: only its arg changes.
   * `again`: opened from inside a thing that is over that same hub (a song from a gig opened over
   * the Repertoire): in front too, and Back returns to that thing.
   * `step`: a page of the same hub (Money flow, or the list of quotes, over an open quote) is a place of its own too.
   */
  | { type: 'openHub'; id: HubId; arg?: unknown; over?: boolean; again?: boolean; step?: boolean }
  /**
   * A thing in the detail column. From the list (default) it replaces the
   * detail open (one detail per hub); `from: 'detail'` opens it from inside
   * the detail on screen (a gig's chat), and Back returns to that one.
   * `again`: the same thing, in front of a page drawn over it: a step of its own, so Back returns to that page.
   * `own`: the app shows it by itself, beside the place on screen: no step of its own.
   */
  | { type: 'openDetail'; id: DetailId; arg?: unknown; from?: 'list' | 'detail'; again?: boolean; own?: boolean }
  /** Closes the layer on screen with this id: back to where it was opened from. No-op when not on screen. */
  | { type: 'close'; id: LayerId }
  /**
   * The page in the list column is shown as another one from now on (the tablet turned: Money flow is a page of Money's
   * list, or a page over Money), with what is open on it and its way back. `over`: `to` stands over the page it was in,
   * and Back shows that one; without it a bare copy of `to` right beneath is the same page, no step of its own.
   */
  | { type: 'swapHub'; from: HubId; to: { id: HubId; arg?: unknown }; over?: boolean }
  /** One step back (Android Back, Escape, the ← button). */
  | { type: 'back' }
  /** Back to a place left (Resume, after the music stopped): on screen again as it was, with its own Back. */
  | { type: 'restore'; to: NavState }
  /** New data for an open layer (the gig reloaded), wherever it is in the stack. */
  | { type: 'update'; id: LayerId; arg: unknown | ((prev: unknown) => unknown) };

export function navReducer(s: NavState, a: NavAction): NavState {
  const top = topOf(s);
  switch (a.type) {
    case 'go': {
      if (a.section === 'Settings') {
        // The Settings hub over the tab that was there: closing it shows that tab.
        const seq = s.seq + 1;
        return { seq, stack: [emptyPlace(top.tab), { ...emptyPlace(top.tab), hub: { id: 'identity', key: seq } }] };
      }
      return { ...s, stack: [emptyPlace(a.section)] };
    }
    case 'openTab':
      if (!a.again && top.tab === a.tab && !top.hub && !top.detail && !top.over) return s;
      return { ...push(s, a.carries ? { ...emptyPlace(a.tab), carries: a.carries } : emptyPlace(a.tab)), seq: s.seq + 1 };
    case 'openHub': {
      if (top.over?.id === a.id) {
        if (top.over.arg === a.arg) return s;
        return replaceTop(s, { ...top, over: { ...top.over, arg: a.arg } });
      }
      if (a.over && top.hub?.id !== a.id) {
        // Over the place on screen, which stays as it is beneath.
        const seq = s.seq + 1;
        // Over a page that is itself over it: that one stays mounted beneath (review 2 M2).
        return { seq, stack: [...s.stack, { ...top, over: { id: a.id, arg: a.arg, key: seq }, under: top.over ?? top.under ?? null }] };
      }
      if (top.hub?.id === a.id && !top.over && !(a.again && top.detail) && !a.step) {
        if (top.hub.arg === a.arg && !top.detail) return s;
        // The same hub on another page (Settings → the plan): it replaces the
        // page and leaves its detail.
        return replaceTop(s, { ...top, hub: { ...top.hub, arg: a.arg }, detail: null, aside: null });
      }
      const seq = s.seq + 1;
      return { seq, stack: [...s.stack, { tab: top.tab, hub: { id: a.id, arg: a.arg, key: seq }, detail: null, aside: null }] };
    }
    case 'openDetail': {
      const seq = s.seq + 1;
      const layer: Layer<DetailId> = { id: a.id, arg: a.arg, key: seq };
      if (top.over) {
        // From a page over another (a notification over the plan): a page of its own, in front.
        return { ...push(s, { tab: top.tab, hub: null, detail: layer, aside: null }), seq };
      }
      // Over something the user has open (a chat from a push at a cold start) it never shows.
      if (a.own && top.detail) return s;
      if (a.own) return { ...replaceTop(s, { ...top, detail: { ...layer, own: true }, aside: null }), seq };
      if (a.again && top.detail) return { ...push(s, { ...top, detail: layer }), seq };
      if (a.from === 'detail' && top.detail) {
        return { ...push(s, { ...top, detail: layer, aside: top.detail }), seq };
      }
      if (top.detail) {
        // The one the app showed, or another in its place: this one is the user's, a step over that place.
        if (top.detail.own) return { ...push(replaceTop(s, { ...top, detail: null, aside: null }), { ...top, detail: layer, aside: null }), seq };
        // The same thing again (a reload, a second tap): only its data.
        if (top.detail.id === a.id && top.detail.arg === a.arg) return s;
        return { ...replaceTop(s, { ...top, detail: layer, aside: null }), seq };
      }
      return { ...push(s, { ...top, detail: layer, aside: null }), seq };
    }
    case 'close': {
      const layer = layerIn(top, a.id);
      if (!layer) return s;
      // Back to the place before the one that opened it.
      let i = s.stack.length - 1;
      while (i > 0 && hasKey(s.stack[i - 1], layer.key)) i--;
      if (i > 0) return { ...s, stack: s.stack.slice(0, i) };
      return { ...s, stack: [withoutKey(s.stack[0], layer.key)] };
    }
    case 'swapHub': {
      const was = top.hub;
      if (!was || was.id !== a.from) return s;
      let i = s.stack.length - 1;
      while (i > 0 && s.stack[i - 1].hub?.key === was.key) i--;
      const seq = a.over ? s.seq + 1 : s.seq;
      const hub: Layer<HubId> = { ...a.to, key: a.over ? seq : was.key };
      const beneath = s.stack.slice(0, i);
      const under = beneath[beneath.length - 1];
      if (a.over) beneath.push({ ...emptyPlace(top.tab), hub: was });
      else if (under?.hub?.id === hub.id && !under.detail && !under.over) beneath.pop();
      return { seq, stack: [...beneath, ...s.stack.slice(i).map((x) => ({ ...x, hub }))] };
    }
    case 'back': {
      const next = backOf(s);
      return next ?? s;
    }
    case 'restore':
      if (a.to.stack === s.stack) return s;
      return { seq: Math.max(s.seq, a.to.seq) + 1, stack: a.to.stack };
    case 'update': {
      const layer = layerIn(top, a.id);
      if (!layer) return s;
      const nextArg = typeof a.arg === 'function' ? (a.arg as (prev: unknown) => unknown)(layer.arg) : a.arg;
      if (nextArg === layer.arg) return s;
      const fix = (l: Layer | null) => (l && l.key === layer.key ? { ...l, arg: nextArg } : l);
      return {
        ...s,
        stack: s.stack.map((p) => ({
          ...p,
          ...(p.over ? { over: fix(p.over) as Place['over'] } : {}),
          ...(p.under ? { under: fix(p.under) as Place['under'] } : {}),
          hub: fix(p.hub) as Place['hub'],
          detail: fix(p.detail) as Place['detail'],
          aside: fix(p.aside) as Place['aside'],
        })),
      };
    }
  }
}

/** The user opened a page after `seq` was handed out, and it is still in front (Home's own next gig is not one). */
export function openedSince(s: NavState, seq: number): boolean {
  const { over, detail, hub } = topOf(s);
  const front = over ?? (detail && !detail.own ? detail : hub);
  return !!front && front.key > seq;
}

/** Tells a place from another, whatever its data: the tab and the layers the user opened there. */
export const placeKey = (p: Place): string => [p.tab, p.hub?.key, p.detail?.own ? undefined : p.detail?.key, p.aside?.key, p.over?.key].join('|');

/** Where one Back goes, or null at the very start (Home, nothing open). */
export function backOf(s: NavState): NavState | null {
  if (s.stack.length > 1) return { ...s, stack: s.stack.slice(0, -1) };
  const root = s.stack[0];
  if (root.over) return { ...s, stack: [{ ...root, over: root.under ?? null, under: null }] };
  if (root.detail) return { ...s, stack: [{ ...root, detail: null, aside: null }] };
  if (root.hub) return { ...s, stack: [{ ...root, hub: null }] };
  if (root.tab !== 'Home') return { ...s, stack: [emptyPlace('Home')] };
  return null;
}

/** The place Back returns to (for the "← Section" button), or null. */
export function backPlace(s: NavState): Place | null {
  const b = backOf(s);
  return b ? topOf(b) : null;
}

/** A short name for a place, for "← {name}": the detail open there, else its hub, else its section. */
export function placeName(p: Place): { kind: 'detail'; id: DetailId; arg?: unknown } | { kind: 'hub'; id: HubId; arg?: unknown } | { kind: 'section'; section: Section } {
  if (p.over) return { kind: 'hub', id: p.over.id, arg: p.over.arg };
  if (p.detail) return { kind: 'detail', id: p.detail.id, arg: p.detail.arg };
  if (p.hub) return { kind: 'hub', id: p.hub.id, arg: p.hub.arg };
  return { kind: 'section', section: tabSection(p.tab) };
}
