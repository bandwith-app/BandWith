/**
 * How far a gig is, where somebody is asked if they can play it (review of 2.0, point 19).
 *
 * Where they start from is theirs alone: it stays on this device, under their
 * account, and no one in the band sees it. It goes out only to work out the
 * route (Google, through the `places` function). A sign-out takes it away.
 * Nothing is said that isn't known: no start or no real place, no number; with
 * no route, only about how far, never a time.
 */
import { useEffect, useMemo, useState, useSyncExternalStore } from 'react';
import { deviceAccount, onDeviceAccountChange } from '@/lib/deviceAccount';
import { durationLabel } from '@/lib/gigDuration';
import { useT } from '@/lib/i18n';
import { calculateTravelDistance } from '@/lib/services/location';
import { isDemoMode } from '@/lib/supabase';
import { formatDistance, KM_PER_MILE, useDistanceUnit, type DistanceUnit } from '@/lib/units';

export interface TravelStart {
  /** As the person wrote or picked it. */
  label: string;
  lat?: number;
  lng?: number;
}
export interface Travel {
  km: number;
  /** By car, without traffic. Absent: no route, only about how far. */
  minutes?: number;
}

// `bw:` keys: a sign-out and an account deletion take them with the rest of the offline cache (clearOfflineCache).
const START = 'bw:travel_start:';
const ROUTES = 'bw:travel_routes:';
const SPARE = 'bw:travel_spare:';
const CHANGED = 'bw:travel-start';
const KEEP = 40;
const FRESH_MS = 30 * 86_400_000;

const read = <T,>(key: string): T | null => {
  try {
    return JSON.parse(localStorage.getItem(key) ?? 'null') as T | null;
  } catch {
    return null;
  }
};
const write = (key: string, value: unknown) => {
  try {
    if (value == null) localStorage.removeItem(key);
    else localStorage.setItem(key, JSON.stringify(value));
  } catch {
    /* storage blocked: asked again next time */
  }
};

export function travelStart(userId: string | null | undefined = deviceAccount()): TravelStart | null {
  const v = userId ? read<TravelStart>(START + userId) : null;
  return v && typeof v.label === 'string' && v.label.trim() ? v : null;
}

export function setTravelStart(start: TravelStart | null, userId: string | null | undefined = deviceAccount()): void {
  if (!userId) return;
  write(START + userId, start);
  write(ROUTES + userId, null);
  if (!start) write(SPARE + userId, null);
  asked.clear();
  if (typeof window !== 'undefined') window.dispatchEvent(new Event(CHANGED));
}

/** Minutes to be there early, as this person likes it. */
export const SPARE_MINUTES = [0, 15, 30] as const;
const SPARE_USUAL = 15;
export function travelSpare(userId: string | null | undefined = deviceAccount()): number {
  const v = userId ? read<number>(SPARE + userId) : null;
  return SPARE_MINUTES.some((m) => m === v) ? (v as number) : SPARE_USUAL;
}
export function setTravelSpare(minutes: number, userId: string | null | undefined = deviceAccount()): void {
  if (!userId) return;
  write(SPARE + userId, minutes);
  window.dispatchEvent(new Event(CHANGED));
}
export const useTravelSpare = (): number => useSyncExternalStore(subscribe, () => travelSpare(), () => SPARE_USUAL);

type Kept = Record<string, Travel & { at: number }>;
/** One request per place, however many rows ask for it. */
const asked = new Map<string, Promise<Travel | null>>();

const keptRoute = (userId: string, to: string): Travel | null => {
  const r = read<Kept>(ROUTES + userId)?.[to];
  return r && Date.now() - r.at < FRESH_MS && Number.isFinite(r.km) ? { km: r.km, ...(r.minutes ? { minutes: r.minutes } : {}) } : null;
};

/** The demo has no server to ask: the same made-up drive every time for a place. */
const demoTravel = (to: string): Travel => {
  let n = 7;
  for (let i = 0; i < to.length; i++) n = (n * 31 + to.charCodeAt(i)) % 9973;
  const minutes = 20 + (n % 10) * 5;
  return { minutes, km: Math.round(minutes * 0.6) };
};

export function travelTo(to: string, userId: string | null | undefined = deviceAccount()): Promise<Travel | null> {
  const start = travelStart(userId);
  if (!userId || !start || !to) return Promise.resolve(null);
  if (isDemoMode) return Promise.resolve(demoTravel(to));
  const kept = keptRoute(userId, to);
  if (kept) return Promise.resolve(kept);
  const key = `${userId}|${start.label}|${to}`;
  const waiting = asked.get(key);
  if (waiting) return waiting;
  const p = calculateTravelDistance({ address: start.label, latitude: start.lat, longitude: start.lng }, { address: to })
    .then((r) => {
      if (!r) {
        asked.delete(key); // no signal, or no such place: asked again when the screen opens again
        return null;
      }
      // Without a route the minutes would be a guess (a straight line at 75 km/h): only how far.
      const travel: Travel = { km: r.distanceKm, ...(r.provider === 'google' && r.durationMinutes ? { minutes: Math.max(1, Math.round(r.durationMinutes)) } : {}) };
      // Changed or signed out meanwhile: another start's route is not kept.
      if (travel.minutes && travelStart(userId)?.label === start.label) {
        const all = Object.entries({ ...(read<Kept>(ROUTES + userId) ?? {}), [to]: { ...travel, at: Date.now() } });
        write(ROUTES + userId, Object.fromEntries(all.sort((a, b) => b[1].at - a[1].at).slice(0, KEEP)));
      }
      return travel;
    })
    .catch(() => {
      asked.delete(key);
      return null;
    });
  asked.set(key, p);
  return p;
}

/** "45 min by car · 38 km", or "About 38 km away" with no route. */
export function travelWords(x: Travel, unit: DistanceUnit, t: (s: string, v?: Record<string, string | number>) => string): string {
  const one = unit === 'mi' ? KM_PER_MILE : 1;
  const far = formatDistance(Math.max(x.km, one), unit);
  return x.minutes ? `${t('{time} by car', { time: durationLabel(x.minutes, t) })} · ${far}` : t('About {distance} away', { distance: far });
}

const subscribe = (l: () => void) => {
  window.addEventListener(CHANGED, l);
  const off = onDeviceAccountChange(l);
  return () => {
    window.removeEventListener(CHANGED, l);
    off();
  };
};
const startNow = () => {
  const id = deviceAccount();
  const s = travelStart(id);
  return id ? (s ? JSON.stringify([id, s]) : id) : '';
};

/** Where this person starts from; `signedIn`: there is somebody to ask it to. */
export function useTravelStart(): { start: TravelStart | null; signedIn: boolean } {
  const raw = useSyncExternalStore(subscribe, startNow, () => '');
  return useMemo(() => ({ start: raw.startsWith('[') ? (JSON.parse(raw) as [string, TravelStart])[1] : null, signedIn: !!raw }), [raw]);
}

/** The travel to a place: undefined while it is asked (or there is nothing to ask), null when it can't be known. */
export function useTravelTo(to: string | null | undefined): Travel | null | undefined {
  const { start } = useTravelStart();
  const [found, setFound] = useState<{ to: string; from: string; travel: Travel | null } | null>(null);
  const from = start?.label ?? '';
  useEffect(() => {
    if (!to || !from) return;
    let alive = true;
    void travelTo(to).then((travel) => {
      if (alive) setFound({ to, from, travel });
    });
    return () => {
      alive = false;
    };
  }, [to, from]);
  return found && found.to === to && found.from === from ? found.travel : undefined;
}

/** The same in words; '' until it is known, or when it can't be. */
export function useTravel(to: string | null | undefined): string {
  const t = useT();
  const unit = useDistanceUnit();
  const travel = useTravelTo(to);
  return travel ? travelWords(travel, unit, t) : '';
}
