/**
 * Labels and titles are in capitals (text-transform), and capitals turn Em into EM and B♭m7 into B♭M7: other chords.
 * Every place that writes in capitals a text that can hold a chord keeps the chord as it is.
 */
import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { AccText, NoteText } from '@/app/components/ui/Accidentals';

const code = import.meta.glob('../**/*.tsx', { query: '?raw', import: 'default' }) as Record<string, () => Promise<string>>;

/** Where, its file, and how it is written there. */
const PLACES: [where: string, file: string, how: string][] = [
  ['Live: the chord being played', 'components/dashboard/StageFollow', 'bw-display-xl normal-case'],
  ['Live: "Vamp Em7 in 4"', 'components/dashboard/StageFollow', '<NoteText text={big} />'],
  ['Live: "Vamp Em7 · Bar 2"', 'components/dashboard/StageV2Wide', '<NoteText text={where.here} />'],
  ['Live: what comes next', 'components/dashboard/StageV2Wide', '<NoteText text={where.then} />'],
  ['Live: the map of the sections', 'components/dashboard/StageV2Wide', '<NoteText text={s.label ? sectionLabel(s.label, t) : \'\'} />'],
  ['Live: "Next song", its cue', 'components/dashboard/StageV2Wide', 'bw-label-xs normal-case text-white/70'],
  ['Live: "Resume", from where', 'components/dashboard/StageV2', '<NoteText text={place} />'],
  ['Live: the arrangement', 'components/dashboard/StageV2', '<NoteText text={p.arrangement.words} />'],
  ['the bar being edited', 'components/songs/editor/useBars', 'bw-label-sm text-muted-foreground"><NoteText text={text} />'],
  ['Practice: the place in the song', 'components/ui/PracticeFollow', '<NoteText text={placeName(place)} />'],
  ['a rehearsal note', 'components/dashboard/RehearsalNotes', '!note.preset && \'normal-case\')}><NoteText text={headline} />'],
  ['"Set on the song: Key: Em"', 'components/songs/FromRehearsalStrip', 'bw-label-sm normal-case'],
  ['the song: "Pages in Em"', 'components/songs/reading/SongReading', 'data-printed-key className="normal-case'],
  ['a section over the words', 'components/ui/LyricsViewer', '<NoteText text={sectionLabel(s.name, tr)} />'],
  ['a section over the chords', 'components/ui/SongViews', '<NoteText text={sectionLabel(s.name, t)} />'],
  ['a section on the chart', 'components/ui/ChordChartPage', '<NoteText text={name} />'],
  ['a section on the score', 'components/score/DressedScore', '<NoteText text={v.label.length'],
  ['a section where nobody sings', 'components/ui/SongOver', '<NoteText text={[p.wait.name'],
  ['a section under the music', 'components/strong/MusicDots', '<NoteText text={pieces[i].label} />'],
  ['a section in the chord editor', 'components/songs/ChordEditor', '<NoteText text={s.name ?'],
  ['the first to-do, large', 'views/BandTodosView', '<NoteText text={first.title} />'],
  ['the inbox', 'components/notifications/InboxRow', '<NoteText text={typeLine} />'],
  ['a notice, opened', 'components/notifications/NotificationDetailModal', '<NoteText text={shownTitle(detailNotif)} />'],
  ['an urgent notice', 'components/notifications/UrgentNotificationPopup', '<NoteText text={title} />'],
  ['"Deleted" and what', 'components/ui/UndoDeleteToast', '<NoteText text={latest.message ??'],
];

describe('a chord in capitals', () => {
  it.each(PLACES)('%s', async (_where, file, how) => {
    expect(await code[`../${file}.tsx`]()).toContain(how);
  });

  it('the words go in capitals, the chord does not', () => {
    render(<p style={{ textTransform: 'uppercase' }}><NoteText text="Vamp Em7 to Bbm" /></p>);
    expect(screen.getByText('Em7')).toHaveClass('normal-case');
    expect(screen.getByText((_, el) => el?.tagName === 'P')).toHaveTextContent('Vamp Em7 to B♭m');
    expect(screen.queryByText(/Vamp/)).not.toHaveClass('normal-case');
  });

  it('a key with its sign neither', () => {
    const { container } = render(<AccText text="Key E♭m" />);
    expect(container.querySelector('.normal-case')).toHaveTextContent('E♭m');
  });
});
