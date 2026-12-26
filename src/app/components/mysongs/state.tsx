import { cn } from '@/app/components/ui/utils';
import React from 'react';
import { AlertCircle, Check, Clock, Lock, RefreshCw, Users } from '@/app/components/icons';
import { useT } from '@/lib/i18n';
import { stateOfLink, type SongLink } from '@/lib/services/mySongs';
import type { LinkState, SongFields } from '@/lib/mySongs/versions';

/** What needs me first: something to answer, then to send, then to wait for. */
export const ORDER: LinkState[] = ['news', 'refused', 'declined', 'mine', 'gone', 'waiting', 'accepted', 'same', 'left'];

export const mainLink = (links: SongLink[], mine: SongFields): { link: SongLink; state: LinkState } | null =>
  links.map((link) => ({ link, state: stateOfLink(link, mine) })).sort((a, b) => ORDER.indexOf(a.state) - ORDER.indexOf(b.state))[0] ?? null;

export const stateText = (state: LinkState, band: string, t: ReturnType<typeof useT>): string =>
  ({
    news: t('{band} changed it', { band }),
    refused: t('{band} said not this time', { band }),
    declined: t('{band} kept theirs', { band }),
    waiting: t('Waiting for {band}', { band }),
    mine: t('Changed by you · {band}', { band }),
    accepted: t('{band} has your version', { band }),
    gone: t('No longer in {band}', { band }),
    same: t('Same as {band}', { band }),
    left: t('From {band}', { band }),
  })[state];

/** The same beside the band's name. */
export const bandStateText = (state: LinkState, t: ReturnType<typeof useT>): string =>
  ({
    news: t('Changed its song'),
    refused: t('Not this time'),
    declined: t('Kept theirs'),
    waiting: t('Waiting for an answer'),
    mine: t('You changed yours'),
    accepted: t('Has your version'),
    gone: t('No longer has it'),
    same: t('Same as yours'),
    left: t('You’re no longer in this band'),
  })[state];

export const StateIcon: React.FC<{ state: LinkState | null; className?: string }> = ({ state, className }) => {
  const Icon = state === null ? Lock : state === 'news' ? RefreshCw : state === 'waiting' ? Clock : state === 'accepted' ? Check : state === 'declined' || state === 'refused' || state === 'gone' ? AlertCircle : Users;
  return <Icon className={className} aria-hidden />;
};

/** A song's line in the list: where it stands, in a few words. `on`: in the row open now, on the inverse color. */
export const SongStateLine: React.FC<{ links: SongLink[]; song: SongFields; on?: boolean }> = ({ links, song, on = false }) => {
  const t = useT();
  const main = mainLink(links, song);
  return (
    <span className={cn('flex items-start gap-1.5 bw-label-xs min-w-0', on ? 'opacity-70' : 'text-muted-foreground')}>
      <StateIcon state={main?.state ?? null} className="w-3.5 h-3.5 shrink-0" />
      {/* Two lines before it is cut: the band's name is what it is about. */}
      <span className="min-w-0 line-clamp-2 break-words">
        {main ? stateText(main.state, main.link.band_name, t) : t('Only you')}
        {links.length > 1 && <span className="whitespace-nowrap"> · {t('{count} bands', { count: links.length })}</span>}
      </span>
    </span>
  );
};
