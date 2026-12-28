import React from 'react';
import { linkParts } from '@/lib/chatFiles';
import { openLinkInApp } from '@/lib/openLink';
import { cn } from './utils';

/**
 * Somebody's own words (a message, notes, a plan) with their web links tappable (223, last walk Y6): a link
 * opens inside the app, one of our invite links in the app itself (openLinkInApp). Never on the stage.
 * The link is underlined in the words' own color; `linkClassName` says another.
 */
export function LinkedText({ text, linkClassName }: { text: string | null | undefined; linkClassName?: string }) {
  if (!text) return null;
  const parts = linkParts(text);
  if (parts.length === 1 && !parts[0].href) return <>{text}</>;
  return (
    <>
      {parts.map((p, i) =>
        p.href ? (
          <a
            key={i}
            href={p.href}
            target="_blank"
            rel="noopener noreferrer"
            onClick={(e) => {
              e.preventDefault();
              e.stopPropagation();
              void openLinkInApp(p.href!);
            }}
            className={cn('underline underline-offset-2 break-all', linkClassName)}
          >
            {p.text}
          </a>
        ) : (
          <React.Fragment key={i}>{p.text}</React.Fragment>
        ),
      )}
    </>
  );
}
