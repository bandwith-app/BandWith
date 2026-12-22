/**
 * Dec 20 feedback 96: a new gig and a new rehearsal ask in the same natural
 * order. What, when and where, who and fees, then check and create (the
 * summary last). Drafts mark the four-step layout with `wizard: 4`; older
 * drafts are mapped to the step that holds what they were on.
 */
export const CREATE_WIZARD_LAYOUT = 4;

export const GIG_STEPS = [
  { id: 'what', title: 'What' },
  { id: 'where', title: 'When and where' },
  { id: 'lineup', title: 'Who and fees' },
  { id: 'check', title: 'Check and create' },
];

export const REHEARSAL_STEPS = [
  { id: 'what', title: 'What' },
  { id: 'datetime', title: 'When and where' },
  { id: 'who', title: 'Who and fees' },
  { id: 'review', title: 'Check and create' },
];

type DraftStep = { step?: unknown; wizard?: unknown } | null | undefined;
const LAST = CREATE_WIZARD_LAYOUT - 1;
const clamp = (n: number) => Math.min(Math.max(n, 0), LAST);

/**
 * Where a gig draft opens. Before Dec 20 the phone wizard had two steps
 * ("where", then "lineup" with the extras and Create gig), and earlier three:
 * the first opens on When and where, any later one on Check and create.
 */
export function gigStepOfDraft(state: DraftStep): number {
  if (!state || typeof state.step !== 'number') return 0;
  if (state.wizard === CREATE_WIZARD_LAYOUT) return clamp(state.step);
  return state.step <= 0 ? 1 : LAST;
}

/** Rehearsal drafts of the three-step wizard: session & roster, date & place, review. */
export function rehearsalStepOfDraft(state: DraftStep): number {
  if (!state || typeof state.step !== 'number') return 0;
  if (state.wizard === CREATE_WIZARD_LAYOUT) return clamp(state.step);
  return state.step <= 0 ? 0 : state.step === 1 ? 1 : LAST;
}
