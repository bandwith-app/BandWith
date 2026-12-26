/* The band pages wait and take a finger as the best ones do (Dec 26: no section weaker than another). */
import { describe, expect, it } from 'vitest';

const FILES = import.meta.glob<string>(['../*.tsx', '../../components/{band,deputy,residency,rehearsal,event/rider}/*.tsx'], { query: '?raw', import: 'default', eager: true });
const read = (p: string) => {
  const src = FILES[p.startsWith('views/') ? `../${p.slice(6)}` : `../../${p}`];
  if (!src) throw new Error(`no such file: ${p}`);
  return src;
};

describe('a page that is loading shows its rows, not a spinner', () => {
  it.each([
    'views/BandMembersView.tsx',
    'views/BandTodosView.tsx',
    'views/TaskTemplatesView.tsx',
    'views/InventoryView.tsx',
    'views/RidersView.tsx',
    'components/band/DeputiesSection.tsx',
  ])('%s', (file) => {
    const src = read(file);
    expect(src).toContain('<SkeletonRows');
    // A page's spinner stands alone in the middle of its own block.
    expect(src).not.toMatch(/justify-center[^>]*>\s*<Loader2/);
    expect(src).not.toMatch(/>\{t\('Loading…'\)\}</);
  });
  it('the nights of a residency too', () => {
    expect(read('components/residency/ResidencyAnswerBar.tsx')).not.toMatch(/\{t\('Loading…'\)\}</);
  });
});

describe('rider and stage: a finger finds every button', () => {
  const dir = 'components/event/rider';
  const files = Object.keys(FILES).filter((f) => f.startsWith(`../../${dir}/`)).map((f) => f.split('/').pop()!);
  it('there are some', () => expect(files.length).toBeGreaterThan(3));
  it.each(files)('%s', (file) => {
    // A small one (h-7, h-8, h-9) says how its tap grows to 44 px.
    // Up to the tag's own first class list; "=>" in a handler is not its end.
    const small = (read(`${dir}/${file}`).match(/<(?:button|input|select)\b(?:=>|[^>])*?className=(?:"[^"]*"|\{(?:[^{}]|\{[^{}]*\})*\})/g) ?? [])
      .filter((tag) => /\bh-(?:6|7|8|9|10)\b/.test(tag) && !/TAP_44|min-h-11|after:-inset/.test(tag));
    expect(small).toEqual([]);
  });
});

it('Propose rehearsal: with large text the days go on more lines, none lies on the next', () => {
  const src = read('components/rehearsal/ProposeRehearsalModal.tsx');
  const days = src.slice(src.indexOf('Preferred days (optional)'), src.indexOf('Optional Notes'));
  expect(days).toContain('flex flex-wrap');
  expect(days).toContain('min-w-fit');
});

it('Rider & stage: Back and Share as big, and as far from the title, as on the other pages', () => {
  const src = read('components/event/rider/RiderStage.tsx');
  const controls = src.slice(src.indexOf('const controls = ('), src.indexOf('const head = ('));
  expect(controls).not.toContain('size="sm"');
  expect(src).toContain("paddingTop: 'calc(var(--safe-top) + 8px)'");
});

it('a stage that is only a suggestion says so in one plain line, not in a dashed box', () => {
  const src = read('components/event/rider/RiderStage.tsx');
  const note = src.slice(src.indexOf('const suggestionNote'), src.indexOf('const feedback'));
  expect(note).not.toContain('border-dashed');
  expect(note).toContain('A suggestion from your lineup, not saved yet.');
});

it.each([
  'components/deputy/DeputyGigsList.tsx',
  'components/residency/ResidencyScreen.tsx',
  'components/event/rider/RiderStage.tsx',
  'components/band/AskDeputySheet.tsx',
  'components/rehearsal/RehearsalSubsSection.tsx',
])('%s: not read says so the shared way, with Try again', (file) => {
  expect(read(file)).toMatch(/<LoadFailed\b[^>]*onRetry=/);
});
