import React from 'react';
import { ChangedLines, LyricsText } from '@/app/components/ui/LyricsViewer';
import { cn } from '@/app/components/ui/utils';
import { useT } from '@/lib/i18n';
import { parseLyrics } from '@/lib/lyrics';
import { changedInLine, sameLines, type Changed } from '@/lib/songChanges';
import { normalizeLyrics } from '@/lib/songFormat';
import { diffLines, type DiffLine } from '@/lib/songSuggestions';
import { stripVoiceMarkers } from '@/lib/voiceParts';

const isSection = (line: string) => /^#{1,6}\s/.test(line.trim());
type Block = { op: DiffLine['op'] | 'gap'; lines: string[] };

/**
 * The changed lines with one line around them and the name of their section;
 * what is in between is a gap. Lines that stand together come together.
 */
export function diffBlocks(diff: DiffLine[], context = 1): Block[] {
  const keep = diff.map((_, i) => diff.slice(Math.max(0, i - context), i + context + 1).some((d) => d.op !== 'same'));
  keep.forEach((k, i) => {
    if (!k) return;
    for (let j = i; j >= 0; j--) if (diff[j].op !== 'del' && isSection(diff[j].text)) return void (keep[j] = true);
  });
  const out: Block[] = [];
  diff.forEach((d, i) => {
    const op = keep[i] ? d.op : 'gap';
    // An empty line alone is no gap, nor a line to mark.
    if (!d.text.trim() && op !== 'same') return;
    const last = out[out.length - 1];
    if (last?.op === op) last.lines.push(d.text);
    else out.push({ op, lines: [d.text] });
  });
  return out.filter((b) => b.lines.some((l) => l.trim()));
}

/**
 * What changed inside the lines that changed, by line as the block is drawn ("section:line"). A line
 * taken away and the one that takes its place say what isn't the same; a line that is only new, or
 * only gone, is marked whole by its block.
 */
export function blockChanges(blocks: Block[]): (Map<string, Changed> | undefined)[] {
  const out: (Map<string, Changed> | undefined)[] = blocks.map(() => undefined);
  const places = (b: Block) => {
    const at: string[] = [];
    let i = 0;
    parseLyrics(b.lines.join('\n')).forEach((s, k) =>
      s.lines.forEach((line, j) => {
        if (!line.trim()) return;
        while (i < b.lines.length && (isSection(b.lines[i]) || !b.lines[i].trim())) i++;
        at[i++] = `${k}:${j}`;
      }),
    );
    return at;
  };
  blocks.forEach((b, i) => {
    const next = blocks[i + 1];
    if (b.op !== 'del' || next?.op !== 'add') return;
    const [was, now] = [places(b), places(next)];
    const [from, to] = [new Map<string, Changed>(), new Map<string, Changed>()];
    for (const [x, y] of sameLines(b.lines, next.lines)) {
      if (was[x] === undefined || now[y] === undefined) continue;
      const c = changedInLine(b.lines[x], next.lines[y]);
      from.set(was[x], c.from);
      to.set(now[y], c.to);
    }
    [out[i], out[i + 1]] = [from, to];
  });
  return out;
}

/** What changes in a song's words and chords, drawn as its page draws them: sections by name, chords over their words. */
export const SongDiff: React.FC<{ from: string | null | undefined; to: string | null | undefined }> = ({ from, to }) => {
  const t = useT();
  const read = (x: string | null | undefined) => normalizeLyrics(stripVoiceMarkers(x ?? ''));
  const blocks = React.useMemo(() => diffBlocks(diffLines(read(from), read(to))), [from, to]);
  const changes = React.useMemo(() => blockChanges(blocks), [blocks]);
  if (!blocks.some((b) => b.op === 'add' || b.op === 'del')) return <p className="bw-body-md text-muted-foreground">{t('No differences from the current version.')}</p>;
  return (
    <div className="flex flex-col gap-1" role="group" aria-label={t('Changes')} data-testid="song-diff">
      {blocks.map((b, i) =>
        b.op === 'gap' ? (
          <div key={i} className="px-2 text-muted-foreground select-none" aria-hidden>
            ⋯
          </div>
        ) : (
          <div key={i} data-change={b.op === 'same' ? undefined : b.op} className={cn('flex gap-2 px-2 py-1 rounded-[12px]', b.op === 'add' && 'bg-foreground/10', b.op === 'del' && 'text-muted-foreground')}>
            <span className="w-3 shrink-0 select-none bw-label-md self-center" role={b.op === 'same' ? undefined : 'img'} aria-label={b.op === 'add' ? t('Added') : b.op === 'del' ? t('Removed') : undefined}>
              {b.op === 'add' ? '+' : b.op === 'del' ? '−' : ''}
            </span>
            <ChangedLines.Provider value={changes[i]}>
              <LyricsText lyrics={b.lines.join('\n')} size={18} showLegend={false} className="flex-1 min-w-0 flex flex-col gap-3" />
            </ChangedLines.Provider>
          </div>
        ),
      )}
    </div>
  );
};
