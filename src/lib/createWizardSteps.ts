/**
 * Dec 20 feedback 96: a new rehearsal asks what, when and where, who and fees,
 * then check and create (the summary last). Since 2.0 a new gig is one page and
 * has no steps. Drafts of both keep `wizard: 4`; a rehearsal's older drafts are
 * mapped to the step that holds what they were on.
 */
export const CREATE_WIZARD_LAYOUT = 4;

export const REHEARSAL_STEPS = [
  { id: 'what', title: 'What' },
  { id: 'datetime', title: 'When and where' },
  { id: 'who', title: 'Who and fees' },
  { id: 'review', title: 'Check and create' },
];

type DraftStep = { step?: unknown; wizard?: unknown } | null | undefined;
const LAST = CREATE_WIZARD_LAYOUT - 1;
const clamp = (n: number) => Math.min(Math.max(n, 0), LAST);

/** Rehearsal drafts of the three-step wizard: session & roster, date & place, review. */
export function rehearsalStepOfDraft(state: DraftStep): number {
  if (!state || typeof state.step !== 'number') return 0;
  if (state.wizard === CREATE_WIZARD_LAYOUT) return clamp(state.step);
  return state.step <= 0 ? 0 : state.step === 1 ? 1 : LAST;
}
