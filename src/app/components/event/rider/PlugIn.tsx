/**
 * "How everyone plugs in": what the input list is made from. Each musician
 * picks their own setup; an admin picks for who hasn't answered, or asks them.
 * An answer given by its musician is theirs: the admin reads it, and still
 * edits the list by hand below. Rules in src/lib/plugIn.ts.
 */
import React, { useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { InstrumentIcon } from '@/app/components/icons/brand-icons';
import { Check, ChevronDown, Plus } from '@/app/components/icons';
import { FormError, PillButton } from '@/app/components/bw/Form';
import { cn } from '@/app/components/ui/utils';
import { haptic } from '@/lib/haptics';
import { useT } from '@/lib/i18n';
import { presetName, type InputChannel, type StageData } from '@/lib/stagePlot';
import { channelsOf, EXTRAS, extrasIn, leftBehind, notOnList, partPrefix, rewriteList, toggleExtra, writtenByHand, type MadeList, type Part } from '@/lib/plugIn';
import { playersOf } from '@/lib/stagePlot';
import type { PlugIns } from './usePlugIns';
import { listWords } from '@/lib/services/plugIns';
import { tickWords } from '@/lib/tickWords';

type T = ReturnType<typeof useT>;
const instrumentName = (key: string, t: T) => {
  const name = presetName(key, t);
  return name === key ? key.charAt(0).toUpperCase() + key.slice(1) : name;
};

const question = (p: Part, me: boolean, t: T): string => {
  const name = p.who;
  if (p.key === 'vocals') return me ? t('What do you sing?') : t('What does {name} sing?', { name });
  if (p.many) return me ? t('What do you play?') : t('What does {name} play?', { name });
  if (p.key === 'drums') return me ? t('What is your kit?') : t("What is {name}'s kit?", { name });
  return me ? t('How do you plug in?') : t('How does {name} plug in?', { name });
};

/** One instrument of one musician: what they said, and the choices when it can be changed from here. */
const Person: React.FC<{
  part: Part;
  /** Whose phone: their own row, the admin's view of it, or somebody else's. */
  as: 'me' | 'admin' | 'other';
  open: boolean;
  onToggle: () => void;
  onPick: (picks: string[]) => void;
  asked: boolean;
  onAsk: () => Promise<unknown>;
  /** Admin: their channels aren't on the list. */
  missing: boolean;
}> = ({ part: p, as, open, onToggle, onPick, asked, onAsk, missing }) => {
  const t = useT();
  const [asking, setAsking] = useState(false);
  const me = as === 'me';
  const theirs = as === 'admin' && p.by === 'self';
  const count = channelsOf(p).length;
  const now = p.options.filter((o) => p.picks.includes(o.id)).map((o) => t(o.label)).join(', ') || t('Not chosen yet');
  const inside = (
    <>
      {/* Where the words don't fit beside the pill (large text), the pill goes under. */}
      <span className="flex-[1_1_11em] min-w-0 flex items-center gap-3">
        <span className="w-11 h-11 rounded-full bg-black text-white flex items-center justify-center shrink-0" aria-hidden>
          <InstrumentIcon instrumentId={p.key} size={22} />
        </span>
        <span className="flex-1 min-w-0">
          <span className="block bw-body-md font-medium [overflow-wrap:anywhere]">{`${me ? t('You') : p.who} · ${instrumentName(p.key, t)}`}</span>
          <span className="block bw-body-sm text-muted-foreground [overflow-wrap:anywhere]">{[now, !me && p.by === 'self' ? t("{name}'s choice", { name: p.who }) : ''].filter(Boolean).join(' · ')}</span>
        </span>
      </span>
      <span className="ml-auto flex items-center gap-3">
        {!p.sure && as !== 'other' ? (
          <span className="h-7 px-2.5 rounded-full border-[1.5px] border-foreground inline-flex items-center bw-label-sm shrink-0">{me ? t('CHOOSE', { context: 'plug in' }) : t('CHECK', { context: 'plug in' })}</span>
        ) : missing ? (
          <span className="h-7 px-2.5 rounded-full border-[1.5px] border-foreground inline-flex items-center bw-label-sm shrink-0">{t('NOT ON THE LIST')}</span>
        ) : (
          <span className="bw-label-sm text-muted-foreground tabular-nums shrink-0">{t('{count} CH', { count })}</span>
        )}
        {as !== 'other' && <ChevronDown className={cn('w-5 h-5 shrink-0 text-muted-foreground transition-transform motion-reduce:transition-none', open && 'rotate-180')} aria-hidden />}
      </span>
    </>
  );
  const row = 'w-full min-h-[64px] py-2.5 flex flex-wrap items-center gap-x-3 gap-y-2 text-left';
  return (
    <li className="border-t border-border first:border-t-0" data-plug={`${p.tag}:${p.key}`}>
      {as === 'other' ? (
        <div className={row}>{inside}</div>
      ) : (
        <button type="button" aria-expanded={open} onClick={onToggle} className={cn(row, 'cursor-pointer focus-visible:outline-2 focus-visible:outline-foreground')}>
          {inside}
        </button>
      )}
      <AnimatePresence initial={false}>
        {open && as !== 'other' && (
          <motion.div initial={{ height: 0, opacity: 0 }} animate={{ height: 'auto', opacity: 1 }} exit={{ height: 0, opacity: 0 }} transition={{ duration: 0.2, ease: 'easeOut' }} className="overflow-hidden">
            <div className="pb-4 px-px pt-px flex flex-col gap-2">
              {theirs ? (
                <p className="bw-body-sm text-muted-foreground">{t('{name} chose this and can change it. You can still edit the list below.', { name: p.who })}</p>
              ) : (
                <>
                  {!me && !p.sure && (
                    <div className="flex items-center gap-3 flex-wrap">
                      <span className="flex-1 min-w-[180px] bw-body-sm text-muted-foreground" role="status">
                        {asked ? t('Asked. You can still choose for {name}.', { name: p.who }) : t("{name} hasn't answered. Ask, or choose for {name}.", { name: p.who })}
                      </span>
                      {!asked && (
                        <PillButton
                          size="sm"
                          variant="outline"
                          fullWidth={false}
                          loading={asking}
                          onClick={() => {
                            setAsking(true);
                            void onAsk().finally(() => setAsking(false));
                          }}
                        >
                          {t('Ask {name}', { name: p.who })}
                        </PillButton>
                      )}
                    </div>
                  )}
                  <div role={p.many ? 'group' : 'radiogroup'} aria-label={question(p, me, t)} className="flex flex-col gap-2">
                    <span className="bw-body-sm" aria-hidden>{[question(p, me, t), p.many ? t('Pick all that apply.') : ''].filter(Boolean).join(' ')}</span>
                    {p.options.map((o) => {
                      const on = p.picks.includes(o.id);
                      return (
                        <button
                          key={o.id}
                          type="button"
                          role={p.many ? 'checkbox' : 'radio'}
                          aria-checked={on}
                          onClick={() => {
                            // Something is always chosen: the last one can't be taken off.
                            const next = p.many ? (on ? p.picks.filter((x) => x !== o.id) : [...p.picks, o.id]) : [o.id];
                            if (!next.length) return;
                            haptic.tap();
                            onPick(next);
                          }}
                          className={cn('min-h-12 px-4 py-2 rounded-[24px] flex items-center gap-3 text-left bw-body-md cursor-pointer border-[1.5px] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-foreground', on ? 'bg-foreground text-background border-foreground' : 'border-foreground/25')}
                        >
                          <span className={cn('flex-1 min-w-0', p.many && tickWords(on))}>{t(o.label)}</span>
                          <span className={cn('bw-label-sm shrink-0', !on && 'text-muted-foreground', p.many && tickWords(on))}>{t('{count} CH', { count: o.channels.length })}</span>
                          <Check className={cn('w-4 h-4 shrink-0', !on && 'invisible')} aria-hidden />
                        </button>
                      );
                    })}
                  </div>
                </>
              )}
              {missing && p.sure && (
                <button type="button" onClick={() => onPick(p.picks)} className="self-end min-h-11 px-1 bw-button-sm cursor-pointer">
                  {t('Add to the list')}
                </button>
              )}
              {!theirs && !(missing && p.sure) && (
                <button
                  type="button"
                  onClick={() => {
                    // What the app guessed, confirmed.
                    if (!p.sure && p.picks.length) onPick(p.picks);
                    onToggle();
                  }}
                  className="self-end min-h-11 min-w-11 px-1 bw-button-sm cursor-pointer"
                >
                  {p.sure || !p.picks.length ? t('DONE') : t("THAT'S RIGHT")}
                </button>
              )}
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </li>
  );
};

export const PlugInCard: React.FC<{
  plug: PlugIns;
  stage: StageData | null;
  userId?: string;
  isAdmin: boolean;
  /** Admins: saves the list as changed here (extras, written again, someone who left). */
  onList?: (list: MadeList) => Promise<boolean>;
  /** The person whose row opens at once ("How do you plug in?" from its notice). */
  openMine?: boolean;
  /** Inside a card already: none of its own. */
  bare?: boolean;
}> = ({ plug, stage, userId, isAdmin, onList, openMine = false, bare = false }) => {
  const card = bare ? '' : 'rounded-[24px] bg-card text-card-foreground';
  const t = useT();
  const inputs: InputChannel[] = stage?.inputs ?? [];
  const mine = (p: Part) => !!userId && p.userId === userId;
  const as = (p: Part) => (mine(p) ? 'me' : isAdmin && p.userId ? 'admin' : 'other') as 'me' | 'admin' | 'other';
  const key = (p: Part) => partPrefix(p);
  // Members read their own first.
  const shown = isAdmin ? plug.parts : [...plug.parts.filter(mine), ...plug.parts.filter((p) => !mine(p))];
  const [open, setOpen] = useState<string | null>(() => {
    const first = openMine ? plug.parts.filter(mine) : [];
    const at = first.find((p) => !p.sure) ?? first[0];
    return at ? key(at) : null;
  });
  const [said, setSaid] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [replacing, setReplacing] = useState(false);
  const toChoose = plug.parts.filter((p) => !p.sure && as(p) !== 'other' && (isAdmin || mine(p))).length;
  const byHand = writtenByHand(inputs);
  const was = { inputs, inputDetails: stage?.inputDetails, players: playersOf(stage?.plots[0]) };
  const left = isAdmin && onList ? leftBehind(inputs, plug.lineup) : [];
  const extras = extrasIn(inputs);

  const pick = async (p: Part, picks: string[]) => {
    setSaid(null);
    const res = await plug.pick(p, picks);
    if (res === 'failed') setSaid(`${t('Could not save the changes.')} ${t('Check your connection and try again.')}`);
    if (res === 'theirs') setSaid(t('{name} answered in the meantime: their choice stays.', { name: p.who }));
  };
  const write = async (what: string, list: MadeList) => {
    if (busy || !onList) return;
    setBusy(what);
    setSaid(null);
    const ok = await onList(list).catch(() => false);
    setBusy(null);
    if (!ok) setSaid(`${t('Could not save the changes.')} ${t('Check your connection and try again.')}`);
  };
  if (!plug.parts.length) return null;
  const line = isAdmin
    ? toChoose
      ? toChoose === 1 ? t('1 still to choose. Each musician picks their own, or you do.') : t('{count} still to choose. Each musician picks their own, or you do.', { count: toChoose })
      : t('All chosen. Every new gig starts from here.')
    : !plug.parts.some(mine)
      ? null
      : byHand
        ? t('The band’s list was made before these choices. An admin can write it again from them.')
        : toChoose
        ? t('Choose once: every new gig starts from here.')
        : t('You’re all set. Change it here whenever your setup changes.');
  return (
    <div className="flex flex-col gap-3">
      <section className={cn(card, !bare && 'px-4 pt-4 pb-1')} aria-label={t('How everyone plugs in')} data-testid="plug-ins">
        <h3 className="bw-h3">{t('How everyone plugs in')}</h3>
        {line && <p role="status" className="bw-body-sm text-muted-foreground mt-1 mb-2">{line}</p>}
        <ul>
          {shown.map((p) => (
            <Person
              key={key(p)}
              part={p}
              as={as(p)}
              open={open === key(p)}
              onToggle={() => setOpen(open === key(p) ? null : key(p))}
              onPick={(picks) => void pick(p, picks)}
              asked={!!p.userId && plug.asked.has(p.userId)}
              onAsk={async () => {
                setSaid(null);
                if ((await plug.ask(p.userId!)) === 'failed') setSaid(t('Could not send it. Try again.'));
              }}
              missing={isAdmin && notOnList(inputs, p)}
            />
          ))}
        </ul>
        {said && <div className="pb-3"><FormError>{said}</FormError></div>}
      </section>
      {isAdmin && onList && byHand && (
        <section className={cn(card, !bare && 'p-4', 'flex items-center gap-3 flex-wrap')} data-testid="list-by-hand">
          <p role="status" className="flex-1 min-w-[180px] bw-body-sm text-muted-foreground">
            {replacing ? t('Replace it with a new list? What you wrote on it is lost.') : t('This list was made before these choices, so they don’t change it.')}
          </p>
          {replacing ? (
            <div className="flex gap-2 flex-wrap">
              <PillButton size="sm" variant="outline" fullWidth={false} onClick={() => setReplacing(false)}>
                {t('Keep it')}
              </PillButton>
              <PillButton size="sm" variant="dark" fullWidth={false} loading={busy === 'again'} onClick={() => void write('again', rewriteList(was, plug.lineup, t))}>
                {t('Replace the list')}
              </PillButton>
            </div>
          ) : (
            <PillButton size="sm" variant="dark" fullWidth={false} onClick={() => setReplacing(true)}>
              {t('Write it again')}
            </PillButton>
          )}
        </section>
      )}
      {left.length > 0 && (
        <section className={cn(card, !bare && 'p-4', 'flex items-center gap-3 flex-wrap')}>
          <p className="flex-1 min-w-[180px] bw-body-sm text-muted-foreground">{t('No longer in the band: {names}.', { names: [...new Set(left.map((c) => c.who).filter(Boolean))].join(', ') })}</p>
          <PillButton size="sm" variant="outline" fullWidth={false} loading={busy === 'left'} onClick={() => void write('left', { inputs: inputs.filter((c) => !left.includes(c)), details: Object.fromEntries(Object.entries(stage?.inputDetails ?? {}).filter(([id]) => !left.some((c) => c.id === id))) })}>
            {left.length === 1 ? t('Remove 1 channel') : t('Remove {count} channels', { count: left.length })}
          </PillButton>
        </section>
      )}
      {isAdmin && onList && (
        <div className="flex flex-wrap gap-2" role="group" aria-label={t('More channels')}>
          {EXTRAS.map((x) => {
            const on = extras.includes(x.id);
            return (
              <button
                key={x.id}
                type="button"
                aria-pressed={on}
                disabled={!!busy}
                onClick={() => {
                  haptic.tap();
                  void listWords(inputs).then((words) => write(x.id, toggleExtra(was, x.id, words)));
                }}
                className={cn('min-h-11 px-4 rounded-full bw-label-sm uppercase inline-flex items-center gap-2 cursor-pointer border-[1.5px] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-foreground', on ? 'bg-foreground text-background border-foreground' : 'border-foreground/30', busy === x.id && 'opacity-60')}
              >
                {on ? <Check className="w-4 h-4" aria-hidden /> : <Plus className="w-4 h-4" aria-hidden />}
                {t(x.label)}
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
};
