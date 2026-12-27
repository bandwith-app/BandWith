import React from 'react';
import { describe, it, expect, afterEach, vi } from 'vitest';
import { render, screen, cleanup, fireEvent } from '@testing-library/react';
import { setLocalePref as setLocale } from '@/lib/i18n';
import { PaidBadge, SectionTitle, StatusWord } from '../parts';
import { FeePayoutsContent } from '../FeePayoutsContent';
import { RsvpChoiceCard } from '../RsvpChoiceCard';
import { SetlistPreviewCard } from '../SetlistPreview';
import { SetlistSongs } from '@/app/components/setlist/SetlistSongs';
import { RehearsalSongs } from '../RehearsalSongs';

afterEach(cleanup);
const PILL = /rounded-full|\bh-5\b|\bbg-/;
/** The setlist to read, as a gig and Setlists draw it. */
const Read = ({ songs }: { songs: { title: string; artist?: string; key?: string; ownKey?: string; duration?: string; reads?: 'lyrics' | 'chart' }[] }) => (
  <SetlistSongs
    sets={[{ uid: 'set-1', songs: songs.map((song, i) => ({ uid: String(i), song })) }]}
    canEdit={false}
    keyAtEnd
    facts={({ song }) => ({ title: song.title, artist: song.artist, own: song.ownKey ?? song.key, inSet: song.ownKey ? song.key : null })}
  />
);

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
  it('a song played in another key says by how much, on the setlist to read and on a rehearsal', () => {
    const songs = [{ id: 'a', title: 'Valerie', key: 'D', ownKey: 'E♭' }, { id: 'b', title: 'Night Ferry', key: 'G' }];
    for (const page of [<Read key="1" songs={songs} />, <RehearsalSongs key="2" songs={songs as never} onOpenSong={() => {}} onMore={() => {}} />]) {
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
    for (const page of [<SetlistPreviewCard songs={songs} onMore={() => {}} />, <RehearsalSongs songs={songs as never} onOpenSong={() => {}} onMore={() => {}} />]) {
      // Nothing else to say: the key is by the artist, never alone on a line.
      const [title, facts, ...more] = lines(page);
      expect(title).toBe('AvenueC');
      expect(facts).toMatch(/^JuneCalloway·B♭\+2/);
      expect(more).toEqual([]);
    }
    // The setlist itself, as in Setlists: title, artist, then the key at the end of the row, and the length.
    const { container } = render(<Read songs={songs} />);
    expect(container.querySelector('li')!.textContent).toMatch(/Avenue C.*June Calloway.*B♭.*\+2/);
  });

  // With every song in sight there was no way in: a member had no Play setlist and no PDF.
  it.each([[1, 'See songs'], [5, 'See songs'], [6, '+ 1 more song'], [9, '+ 4 more songs']])('a gig with %i songs always opens its whole setlist', (count, name) => {
    let opened = 0;
    render(<SetlistPreviewCard songs={Array.from({ length: count }, (_, i) => ({ title: `Song ${i + 1}` }))} onMore={() => { opened += 1; }} />);
    fireEvent.click(screen.getByRole('button', { name }));
    expect(opened).toBe(1);
  });
});
