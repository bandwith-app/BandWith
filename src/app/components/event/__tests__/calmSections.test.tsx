import React from 'react';
import { describe, it, expect, afterEach, vi } from 'vitest';
import { render, screen, cleanup } from '@testing-library/react';
import { setLocalePref as setLocale } from '@/lib/i18n';
import { PaidBadge, SectionTitle, StatusWord } from '../parts';
import { FeePayoutsContent } from '../FeePayoutsContent';
import { RsvpChoiceCard } from '../RsvpChoiceCard';
import { SetlistPreviewCard, SetlistReadOnly } from '../SetlistPreview';
import { RehearsalSongs } from '../RehearsalSongs';

afterEach(cleanup);
const PILL = /rounded-full|\bh-5\b|\bbg-/;

// ASPETTO.md: facts are words (4), prices never in dots (2), black only for music (3).
describe('the calm sections of the gig and rehearsal pages', () => {
  it('a status is a dot and its word, never a pill', () => {
    render(<><PaidBadge paid /><PaidBadge paid={false} sent /><PaidBadge paid={false} /></>);
    for (const [word, tone] of [['RECEIVED', 'yes'], ['SENT', 'wait'], ['OWED', 'wait']]) {
      const said = screen.getByText(word).parentElement!;
      expect(said.className, word).not.toMatch(PILL);
      expect(said.querySelector('[data-status]')!.getAttribute('data-status'), word).toBe(tone);
    }
  });
  it('a fee not paid yet is to pay for the admin, to receive for the musician', async () => {
    await setLocale('it');
    render(<><PaidBadge paid={false} toPay /><PaidBadge paid={false} /></>);
    expect(screen.getByText('DA PAGARE')).toBeTruthy();
    expect(screen.getByText('DA RICEVERE')).toBeTruthy();
    await setLocale('en');
  });
  it('the dot is not read out: the word says it', () => {
    render(<StatusWord tone="wait">TO DO</StatusWord>);
    expect(document.querySelector('[data-status]')!.getAttribute('aria-hidden')).toBe('true');
  });
  it('the fee is written, not drawn in dots', () => {
    render(<FeePayoutsContent isAdmin feeLabel="Band fee" feeValue="$1,800" members={[]} bandFund={0} bandFundPct={null} formatMoney={(n) => String(n)} paidSupported />);
    expect(screen.getByText('$1,800').className).toMatch(/bw-h1/);
  });
  it('my answer is on an ordinary card', () => {
    render(<RsvpChoiceCard title="Are you coming?" current="accepted" onChoose={vi.fn(async () => {})} />);
    expect(screen.getByRole('region', { name: 'Your RSVP' }).className).not.toMatch(/\bdark\b|bg-sheet/);
  });
  it('beside a title: a pencil and its word change it, an arrow opens it, a button does something', () => {
    render(<>
      <SectionTitle title="SETLIST" action="edit" actionLabel="EDIT" onAction={() => {}} />
      <SectionTitle title="NOTES" action="open" actionLabel="DETAILS" onAction={() => {}} />
      <SectionTitle title="GEAR" actionLabel="CHANGE" onAction={() => {}} />
    </>);
    const edit = screen.getByRole('button', { name: 'EDIT: SETLIST' });
    expect(edit.textContent).toBe('EDIT');
    expect(edit.className).toMatch(/\bmin-h-11\b/);
    expect(edit.className).not.toMatch(/text-muted-foreground/);
    expect(edit.querySelector('svg')).toBeTruthy();
    const open = screen.getByRole('button', { name: 'DETAILS: NOTES' });
    expect(open.textContent).toBe('DETAILS');
    expect(open.querySelector('svg')).toBeTruthy();
    expect(open.className).not.toMatch(/\bborder/);
    expect(screen.getByRole('button', { name: 'CHANGE: GEAR' }).className).toMatch(/\bborder/);
  });
  it('the setlist to read says which songs have their words, as a word beside the artist', () => {
    render(<SetlistReadOnly songs={[
      { title: 'Valerie', artist: 'The Zutons', reads: 'lyrics' },
      { title: 'Night Ferry', reads: 'chart' },
      { title: 'Sunnyside Jam', artist: 'Velvet Static' },
    ]} />);
    for (const name of ['Valerie', 'The Zutons']) expect(screen.getByText(name).className, name).not.toMatch(/truncate|line-clamp/);
    const row = (title: string) => screen.getByText(title).closest('.min-h-14')!;
    expect(row('Valerie').textContent).toMatch(/The Zutons.*Lyrics/);
    expect(row('Night Ferry').textContent).toContain('Chart');
    expect(row('Sunnyside Jam').textContent).not.toMatch(/Lyrics|Chart/);
    expect(screen.getByText('Lyrics').className).not.toMatch(PILL);
  });
  it('a song played in another key says by how much, on the setlist to read and on a rehearsal', () => {
    const songs = [{ id: 'a', title: 'Valerie', key: 'D', ownKey: 'E♭' }, { id: 'b', title: 'Night Ferry', key: 'G' }];
    for (const page of [<SetlistReadOnly key="1" songs={songs} />, <RehearsalSongs key="2" songs={songs as never} onOpenSong={() => {}} onMore={() => {}} />]) {
      const { container } = render(page);
      expect(container.querySelectorAll('[data-moved]')).toHaveLength(1);
      expect(container.querySelector('[data-moved="-1"]')!.textContent).toContain('D \u22121');
      cleanup();
    }
  });
  it('a song reads title, artist, then its key, wherever a gig or a rehearsal lists it (owner, Dec 26)', () => {
    const songs = [{ id: 'a', title: 'Avenue C', artist: 'June Calloway', key: 'Bb', ownKey: 'Ab', duration: '3:35' }];
    const lines = (page: React.ReactElement) => {
      const { container } = render(page);
      const said = [...container.querySelector('[data-song-lines]')!.children].map((l) => l.textContent!.replace(/\s+/g, ''));
      cleanup();
      return said;
    };
    for (const page of [<SetlistPreviewCard songs={songs} onMore={() => {}} />, <SetlistReadOnly songs={songs} />, <RehearsalSongs songs={songs as never} onOpenSong={() => {}} onMore={() => {}} />]) {
      // Nothing else to say: the key is by the artist, never alone on a line.
      const [title, facts, ...more] = lines(page);
      expect(title).toBe('AvenueC');
      expect(facts).toMatch(/^JuneCalloway·B♭\+2/);
      expect(more).toEqual([]);
    }
  });
});
