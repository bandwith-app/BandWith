import React from 'react';
import { IconButton } from '@/app/components/bw/Screen';
import { PillButton, PillField } from '@/app/components/bw/Form';
import { SegmentedTabs } from '@/app/components/bw/SegmentedTabs';
import { RotateCcw } from '@/app/components/icons';
import { cn } from '@/app/components/ui/utils';
import { useT } from '@/lib/i18n';
import { MARKS_MAX, RANGE, TEXT_MAX, type Kind } from '@/lib/songPage/pencil';
import { COLORS, colorOf, EraserIcon, Stroke } from './ink';
import { useToolName } from './toolName';
import type { Pencil } from './usePencil';

/** The one line that says what a finger does now, or what needs a look; `act`: what to do about it, right there. */
type Act = { label: string; go: () => void };
type Help = { text: string; bad?: boolean; act?: Act; also?: Act };
const useHelp = (p: Pencil): Help => {
  const t = useT();
  const help = useToolHelp(p);
  // While it is for the band, always: whose eyes it is for.
  return p.forBand && !help.bad ? { ...help, text: `${help.text} ${t('Everyone in the band sees it.')}` } : help;
};
const useToolHelp = (p: Pencil): Help => {
  const t = useT();
  const u = p.under;
  const { tool } = p;
  if (p.no === 'full') return { bad: true, text: t('This device has no room left, so that wasn’t kept. Free some space, then try again.') };
  if (p.no === 'many') return { bad: true, text: t('A song holds {n} marks. Rub some out to write more.', { n: MARKS_MAX }) };
  if (p.no === 'gone') return { bad: true, text: t('Somebody rubbed that word out. Write puts yours back.') };
  if (p.ask) return { text: t('A word or two. Tap the page when it’s done.') };
  const paper = u?.on === 'pages';
  if (p.rub) return { text: u?.drawn ? (paper ? t('Tap a mark, or pull over several. Two fingers move the page.') : t('Tap a mark, or pull over several.')) : t('Nothing left to rub out here.') };
  if (p.unsent) {
    return {
      text: p.unsent === 1 ? t('1 mark wasn’t sent to the band: only an admin writes for it.') : t('{n} marks weren’t sent to the band: only an admin writes for it.', { n: p.unsent }),
      act: { label: t('Copy to mine'), go: p.toMine },
      also: { label: t('Remove'), go: p.dropUnsent },
    };
  }
  // Not taken by the account: said, and never taken off the page.
  if (p.onlyHere) return { text: p.onlyHere === 1 ? t('1 mark is only on this device: your account didn’t take it.') : t('{n} marks are only on this device: your account didn’t take them.', { n: p.onlyHere }), act: { label: t('Try again'), go: p.again } };
  if (!u || (!u.places && !u.notes)) return { text: t('Nothing to write on here. Try the lyrics, the chart, or one part.') };
  if (u.lost.length) {
    const n = u.lost.length;
    const ids = new Set(u.lost.map((m) => m.id));
    return {
      text: paper ? (n === 1 ? t('1 on a page that isn’t here now.') : t('{n} on pages that aren’t here now.', { n })) : u.on === 'words' ? (n === 1 ? t('1 on a word that changed.') : t('{n} on words that changed.', { n })) : n === 1 ? t('1 on a bar that changed.') : t('{n} on bars that changed.', { n }),
      act: { label: t('Rub out'), go: () => p.change(p.marks.filter((m) => !ids.has(m.id))) },
    };
  }
  const later = u.once ? ` ${t('{n} more with Repeat signs off.', { n: u.once })}` : '';
  if (u.moved) return { text: t('{n} on the whole bar: the note under it changed.', { n: u.moved }) + later };
  if (tool === 'draw') return { text: t('One finger draws, two move the page.') + later };
  if (tool === 'text') return { text: t('Tap anywhere, pull to move it.') + later };
  const pulled = RANGE.includes(tool);
  // The first time on a song: whose eyes it is for.
  const more = `${p.marks.length || p.forBand ? '' : ` ${t('Only you see it.')}`}${later}`;
  if (paper) return { text: (pulled ? t('Pull over it. Two fingers move the page.') : t('Tap where it goes.')) + more };
  if (u.on === 'words') return { text: (pulled ? t('Tap a word, or pull over several.') : t('Tap a word.')) + more };
  if (u.on === 'score') {
    if (u.notes && !(p.whole && u.places)) return { text: (pulled ? t('Tap a note, or pull over several. It stays on this part.') : t('Tap a note. It stays on this part.')) + more };
    return { text: t('Tap a bar. It shows on the chart and on every part.') + more };
  }
  return { text: (pulled ? t('Tap a bar, or pull over several.') : t('Tap a bar.')) + more };
};

/** The pencil's own bar, in the place of the menu: eight tools, Eraser, Undo, Done. */
export const PencilBar: React.FC<{
  pencil: Pencil;
  voice: boolean;
  /** A phone on its side: one row, the tools without their names. */
  short: boolean;
  /** The words outgrew the page: they go on in a note. */
  onNote?: (text: string) => void;
}> = ({ pencil: p, voice, short, onNote }) => {
  const t = useT();
  const nameOf = useToolName();
  const help = useHelp(p);
  const tools: Kind[] = ['marker', voice ? 'breath' : 'stop', 'circle', 'hold', 'louder', 'softer', 'text', 'draw'];
  const colorName = { y: t('Yellow'), b: t('Blue'), v: t('Violet') };
  const u = p.under;
  const where = !!u && u.on === 'score' && u.notes && u.places && !p.ask && !p.rub && p.tool !== 'draw' && (
    <SegmentedTabs
      label={t('Write on')}
      value={p.whole ? 'bar' : 'note'}
      onChange={(v) => p.setWhole(v === 'bar')}
      tabs={[
        { value: 'note', label: t('Note', { context: 'music' }) },
        { value: 'bar', label: t('Bar', { context: 'music' }) },
      ]}
    />
  );
  const said = (
    <div data-pencil-said className="flex-1 min-w-0 flex flex-wrap items-center gap-x-1">
      <p role={help.bad ? 'alert' : 'status'} data-pencil-help className={cn('bw-body-sm', help.bad ? 'text-destructive' : 'text-muted-foreground')}>
        {help.text}
      </p>
      {[help.act, help.also].map((act) => act && (
        <button key={act.label} type="button" className="min-h-11 px-2 bw-body-sm underline underline-offset-2 text-foreground" onClick={act.go}>
          {act.label}
        </button>
      ))}
    </div>
  );
  // Admins only: for everyone, or for me. A plain dot of the color it is written in; lighter or darker on the chosen pill, to show there.
  const dot = (ink: string, on: boolean) => <span aria-hidden data-dot className="inline-block w-2.5 h-2.5 mr-2 rounded-full" style={{ verticalAlign: 'calc(0.355em - 0.3125rem)', background: `var(--accent-${ink}-ink${on ? '-inverse' : ''})` }} />;
  const whose = p.canBand && !p.ask && (
    <SegmentedTabs
      label={t('Who sees it')}
      value={p.who}
      onChange={p.setWho}
      // On a phone on its side the two share a row with other things: each is as wide as its words, never cut.
      className={short ? '[&>button]:flex-auto [&>button]:shrink-0' : undefined}
      tabs={[
        { value: 'band', label: <>{dot('rehearsal', p.who === 'band')}{t('For the band')}</> },
        { value: 'me', label: <>{dot('personal', p.who === 'me')}{t('Only me')}</> },
      ]}
    />
  );
  const buttons = (
    <span className="shrink-0 flex items-center gap-3">
      <IconButton label={t('Eraser')} size="sm" icon={<EraserIcon />} variant={p.rub ? 'filled' : 'outline'} aria-pressed={p.rub} disabled={!p.rub && !u?.drawn} onClick={() => p.setRub(!p.rub)} />
      <IconButton label={t('Undo')} size="sm" icon={<RotateCcw />} disabled={!p.canUndo} onClick={p.undo} />
      <PillButton size="sm" fullWidth={false} onClick={p.stop}>
        {t('Done')}
      </PillButton>
    </span>
  );
  const colors = p.tool === 'marker' && !p.rub && (
    <div role="group" aria-label={t('Color')} className="flex gap-2">
      {COLORS.map((c) => (
        <button
          key={c}
          type="button"
          aria-pressed={p.color === c}
          aria-label={colorName[c]}
          onClick={() => p.setColor(c)}
          className={cn('h-11 rounded-full border-2 bw-label-sm normal-case text-black', short ? 'w-11' : 'flex-1', p.color === c ? 'border-foreground' : 'border-transparent')}
          style={{ background: colorOf(c) }}
        >
          {!short && colorName[c]}
        </button>
      ))}
    </div>
  );
  // Two rows of four where eight names side by side would need a size nobody reads: by the bar's own width, which is
  // half the window beside a list or on an open Duo.
  const grid = (
    <div role="group" aria-label={p.forBand ? t('The pencil for the band') : t('My pencil')} data-pencil-tools={short ? 'short' : 'named'} className={cn('grid gap-0.5', short ? 'grid-cols-8 flex-1 min-w-[338px]' : 'grid-cols-4 @[560px]/pencil:grid-cols-8')}>
      {tools.map((k) => {
        const is = p.tool === k && !p.rub;
        return (
          <button
            key={k}
            type="button"
            data-tool={k}
            aria-label={nameOf(k)}
            aria-pressed={is}
            onClick={() => p.pick(k)}
            className={cn('min-w-0 rounded-[12px] flex flex-col items-center justify-center gap-1.5', short ? 'h-11' : 'h-12 @[560px]/pencil:h-14', is && 'bg-surface-inverse text-surface-inverse-foreground')}
          >
            <span className="h-4 flex items-center" aria-hidden>
              {k === 'marker' ? (
                <span data-tool-letter className="block w-6 h-4 rounded-[4px] text-black text-[13px] leading-4 font-semibold text-center" style={{ background: colorOf(p.color) }}>
                  A
                </span>
              ) : k === 'text' ? (
                <span data-tool-letter className="text-[16px] leading-none font-semibold italic">Aa</span>
              ) : (
                <Stroke k={k} w={k === 'breath' || k === 'stop' ? 12 : 24} h={k === 'louder' || k === 'softer' ? 10 : 14} />
              )}
            </span>
            {!short && <span data-tool-name className="text-[12px] leading-3 font-medium max-w-full truncate">{nameOf(k)}</span>}
          </button>
        );
      })}
    </div>
  );
  const typing = p.ask && (
    <div className="flex-1 min-w-0 flex items-start gap-2">
      <div className="flex-1 min-w-0">
        <PillField
          label={t('What to write')}
          hideLabel
          autoFocus
          maxLength={TEXT_MAX}
          value={p.typed}
          onChange={(e) => p.setTyped(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter') p.write();
            if (e.key === 'Escape') {
              e.stopPropagation();
              p.dropAsk();
            }
          }}
          placeholder={t('e.g. head voice')}
          autoComplete="off"
          enterKeyHint="done"
        />
      </div>
      <PillButton size="lg" variant="outline" fullWidth={false} onClick={p.write}>
        {p.typed.trim() || !p.ask.was ? t('Write') : t('Rub out')}
      </PillButton>
    </div>
  );
  // Close to the end of the field: the words go on in a note, whole under their line.
  const longer = !!p.ask && onNote && p.typed.length > TEXT_MAX - 8 && (
    <button type="button" className="self-start min-h-11 bw-body-sm underline underline-offset-2 text-foreground" onClick={() => onNote(p.typed)}>
      {t('More to say? Make it a note')}
    </button>
  );
  return (
    <div data-pencil-bar data-song-foot className={cn('px-4 pt-2 flex flex-col gap-2', !short && 'w-full')}>
      {short ? (
        <>
          <div className="flex items-center gap-2">
            {typing || grid}
            {buttons}
          </div>
          {/* Under the tools: a phone on its side has no room beside them. */}
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
            {whose && <div className="shrink-0 min-w-[240px]">{whose}</div>}
            {said}
            {where && <div className="shrink-0">{where}</div>}
            {!p.ask && colors}
          </div>
          {longer}
        </>
      ) : (
        <>
          <div data-pencil-head className="flex items-center gap-3 min-h-11">
            {where && !whose ? <div className="flex-1 min-w-0">{where}</div> : said}
            {buttons}
          </div>
          {/* As wide as the words are at most; Done stays where Play is. */}
          <div className="w-full max-w-3xl flex flex-col gap-2 [[data-whole-window]_&]:mx-auto">
            {where && !whose && said}
            {whose}
            {whose && where}
            {typing}
            {longer}
            {!p.ask && colors}
            {!p.ask && <div className="@container/pencil w-full">{grid}</div>}
          </div>
        </>
      )}
    </div>
  );
};
