import type { ScoreProblem } from '@/lib/services/songScores';

/** Why a digital score wasn't read or saved, in words. */
export const scoreProblemText = (p: ScoreProblem, t: (key: string) => string): string =>
  ({
    'not-musicxml': t('This isn’t a MusicXML file. Open the score in your notation app, export it as MusicXML, then choose that file.'),
    'too-large': t('This file is too big: max 20 MB.'),
    'no-parts': t('There are no parts in this file.'),
    offline: t('You’re offline. Try again when you have signal.'),
    refused: t('Only the band’s admins can change this.'),
    failed: t('It didn’t save. Try again.'),
  })[p];
