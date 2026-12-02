/**
 * Partner feedback 12-02 (#6), the rule for every form: a likely value is
 * offered (placeholder + an accept button on the right: bw/SuggestInput),
 * never typed into a new record for the user to delete.
 *
 * This guards the places that used to do it. A new one should use
 * SuggestInput / SuggestionAccept instead of adding itself here.
 */
import { describe, it, expect } from 'vitest';

const NODE_FS = 'node:fs';
const { readFileSync } = (await import(/* @vite-ignore */ NODE_FS)) as { readFileSync: (path: string, enc: 'utf8') => string };
const { process } = globalThis as unknown as { process: { cwd(): string } };
const read = (path: string) => readFileSync(`${process.cwd()}/${path}`, 'utf8');

const CASES: { file: string; bad: RegExp; what: string }[] = [
  { file: 'src/app/components/event/rider/InputListEditor.tsx', bad: /mic:\s*'SM58'/, what: 'a new channel typed "SM58" in MIC / DI' },
  { file: 'src/app/components/event/rider/StagePlotView.tsx', bad: /code:\s*'\?\?'/, what: 'a new musician typed "??" in Code' },
  { file: 'src/app/components/quotes/QuoteCreationWizard.tsx', bad: /name:\s*t\('Custom Line Item'\)|price:\s*150\b/, what: 'a new quote line typed "Custom Line Item" at 150' },
  { file: 'src/app/components/rehearsal/RehearsalSetlistEditorModal.tsx', bad: /setName\(t\('New Setlist'\)\)/, what: 'a new setlist typed "New Setlist"' },
  {
    file: 'src/app/components/rehearsal/RehearsalPollModal.tsx',
    bad: /title:\s*initialProposal\s*\?[^\n]*t\('Upcoming Rehearsal Availability'\)/,
    what: 'a new poll typed "Upcoming Rehearsal Availability"',
  },
];

describe('no guessed values typed into new records', () => {
  it.each(CASES)('$file', ({ file, bad, what }) => {
    expect(read(file), what).not.toMatch(bad);
  });

  it('those fields offer their suggestion with the accept button', () => {
    expect(read('src/app/components/event/rider/InputListEditor.tsx')).toMatch(/<SuggestInput[\s\S]*suggestion=/);
    expect(read('src/app/components/rehearsal/RehearsalPollModal.tsx')).toMatch(/<SuggestionAccept/);
    expect(read('src/app/components/rehearsal/RehearsalSetlistEditorModal.tsx')).toMatch(/<SuggestionAccept/);
  });
});
