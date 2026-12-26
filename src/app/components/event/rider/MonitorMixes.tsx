/**
 * Plan R7: monitor mixes on the Rider & stage page. Who hears what: mix #
 * (its place in the list), wedge or IEM, who, what they want ("More vox,
 * kick"), and which wedges / IEM packs on the plot carry it (their badge
 * shows the number). Admins edit them; the whole band, the tech pack PDF and
 * the venue's page read them.
 */
import React, { useEffect, useState } from 'react';
import { Plus, Trash2 } from '@/app/components/icons';
import { BwSheet } from '@/app/components/bw/Screen';
import { PillButton } from '@/app/components/bw/Form';
import { cn } from '@/app/components/ui/utils';
import { haptic } from '@/lib/haptics';
import { useT } from '@/lib/i18n';
import { LIMITS, mixesFromPlot, monitorsOf, newId, type InputChannel, type MixKind, type MonitorMix, type StagePlot } from '@/lib/stagePlot';

/** The list; null for members when there is none. */
export const MonitorMixesCard: React.FC<{ mixes: MonitorMix[]; isAdmin: boolean }> = ({ mixes, isAdmin }) => {
  const t = useT();
  if (mixes.length === 0) {
    return isAdmin ? <p className="bw-body-sm text-muted-foreground py-2">{t('Who hears what: one line per wedge mix or in-ear mix.')}</p> : null;
  }
  return (
    <table className="w-full border-collapse">
      <thead>
        <tr className="bw-label-xs text-muted-foreground text-left">
          <th scope="col" className="font-normal py-2 pr-2 w-9">{t('MIX')}</th>
          <th scope="col" className="font-normal py-2 pr-2">{t('WHO')}</th>
          <th scope="col" className="font-normal py-2">{t('WANTS')}</th>
        </tr>
      </thead>
      <tbody>
        {mixes.map((m, i) => (
          <tr key={m.id} className="border-t border-border align-top">
            <td className="bw-label-sm text-muted-foreground py-2.5 pr-2 tabular-nums">{i + 1}</td>
            <td className="py-2.5 pr-2 [overflow-wrap:anywhere]">
              <span className="flex flex-col gap-0.5">
                {m.who && <span className="bw-label-md normal-case">{m.who}</span>}
                <span className="bw-label-xs text-muted-foreground">{m.kind === 'iem' ? t('IEM') : t('WEDGE')}</span>
              </span>
            </td>
            <td className="bw-body-sm py-2.5 [overflow-wrap:anywhere]">{m.wants}</td>
          </tr>
        ))}
      </tbody>
    </table>
  );
};

interface Monitor {
  id: string;
  kind: MixKind;
  name: string;
}

/** Every wedge and IEM pack of the plots, named for the chips: "Wedge 2", "IEM · Leo" (and the layout when there are several). */
function monitorChoices(plots: StagePlot[], t: ReturnType<typeof useT>): Monitor[] {
  const many = plots.filter((p) => monitorsOf(p).length > 0).length > 1;
  return plots.flatMap((p) => {
    let w = 0;
    let e = 0;
    return monitorsOf(p).map((m) => {
      const kind: MixKind = m.kind === 'iem' ? 'iem' : 'wedge';
      const base = kind === 'iem' ? (m.label ? `${t('IEM')} · ${m.label}` : t('IEM {n}', { n: ++e })) : t('Wedge {n}', { n: ++w });
      return { id: m.id, kind, name: many ? `${base} · ${p.name}` : base };
    });
  });
}

/** Admins: the whole list, saved with the stage. */
export const MonitorMixesSheet: React.FC<{
  open: boolean;
  mixes: MonitorMix[];
  plots: StagePlot[];
  inputs: InputChannel[];
  /** First names on the lineup (WHO suggestions). */
  people: string[];
  onClose: () => void;
  onSave: (mixes: MonitorMix[]) => Promise<boolean>;
}> = ({ open, mixes, plots, inputs, people, onClose, onSave }) => {
  const t = useT();
  const [list, setList] = useState<MonitorMix[]>([]);
  // What the sheet opened with: a change from it asks before it is lost (Dec 20 feedback 23).
  const [opened, setOpened] = useState<MonitorMix[]>([]);
  const [saving, setSaving] = useState(false);
  const listId = React.useId();
  useEffect(() => {
    if (!open) return;
    const start = mixes.map((m) => ({ ...m, itemIds: [...m.itemIds] }));
    setList(start);
    setOpened(start);
    // Only when it opens: a save in the background must not reset what is being typed.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);
  const monitors = monitorChoices(plots, t);
  const patch = (id: string, p: Partial<MonitorMix>) => setList((l) => l.map((m) => (m.id === id ? { ...m, ...p } : m)));
  /** A monitor carries one mix: picking it here takes it from any other. */
  const toggle = (mixId: string, itemId: string) =>
    setList((l) =>
      l.map((m) => {
        const has = m.itemIds.includes(itemId);
        if (m.id === mixId) return { ...m, itemIds: has ? m.itemIds.filter((x) => x !== itemId) : [...m.itemIds, itemId] };
        return has ? { ...m, itemIds: m.itemIds.filter((x) => x !== itemId) } : m;
      }),
    );
  const cleaned = () => list.filter((m) => m.who.trim() || m.wants.trim() || m.itemIds.length > 0).map((m) => ({ ...m, who: m.who.trim(), wants: m.wants.trim() }));
  const dirty = open && JSON.stringify(list) !== JSON.stringify(opened);
  const fromPlot = plots.flatMap((p) => mixesFromPlot(p, inputs)).slice(0, LIMITS.mixes);
  const field = 'h-11 rounded-full bg-sheet-foreground/[0.08] text-sheet-foreground px-4 bw-body-md outline-none focus:ring-2 focus:ring-foreground/60 min-w-0 w-full';
  const chip = (on: boolean) =>
    cn('min-h-11 min-w-11 px-3 rounded-full bw-label-sm cursor-pointer whitespace-nowrap', on ? 'bg-foreground text-background' : 'border border-sheet-foreground/40 text-sheet-foreground');
  return (
    <BwSheet
      open={open}
      onClose={onClose}
      closeLabel={t('Close')}
      zIndex={130}
      leaveGuard={{ dirty, busy: saving, onSave: () => onSave(cleaned()) }}
      overline={t('Rider & stage')}
      title={t('Monitor mixes')}
      footer={
        <PillButton
          loading={saving}
          onClick={async () => {
            setSaving(true);
            const ok = await onSave(cleaned());
            setSaving(false);
            if (ok) haptic.confirm();
          }}
        >
          {t('SAVE')}
        </PillButton>
      }
    >
      <div className="flex flex-col gap-4">
        <p className="bw-body-sm text-sheet-foreground/70">{t('Who hears what: one line per wedge mix or in-ear mix.')}</p>
        <datalist id={listId}>
          {people.map((p) => (
            <option key={p} value={p} />
          ))}
        </datalist>
        {list.map((m, i) => {
          const n = i + 1;
          const choices = monitors.filter((x) => x.kind === m.kind);
          return (
            <div key={m.id} role="group" aria-label={t('Mix {n}', { n })} className="rounded-[20px] border border-sheet-foreground/20 p-3 flex flex-col gap-3">
              <div className="flex items-center gap-2 flex-wrap">
                <span className="bw-label-sm text-sheet-foreground mr-auto">{t('MIX {n}', { n })}</span>
                {(['wedge', 'iem'] as const).map((k) => (
                  <button
                    key={k}
                    type="button"
                    aria-label={t('Mix {n}: {kind}', { n, kind: k === 'iem' ? t('IEM') : t('Wedge') })}
                    aria-pressed={m.kind === k}
                    // Its monitors are of the other kind now: the links go with the change.
                    onClick={() => m.kind !== k && patch(m.id, { kind: k, itemIds: [] })}
                    className={chip(m.kind === k)}
                  >
                    {k === 'iem' ? t('IEM') : t('WEDGE')}
                  </button>
                ))}
                <button
                  type="button"
                  aria-label={t('Remove mix {n}', { n })}
                  onClick={() => setList((l) => l.filter((x) => x.id !== m.id))}
                  className="w-11 h-11 rounded-full inline-flex items-center justify-center text-sheet-foreground/70 hover:text-sheet-foreground cursor-pointer"
                >
                  <Trash2 className="w-4 h-4" />
                </button>
              </div>
              <div className="grid grid-cols-1 min-[420px]:grid-cols-[1fr_1.6fr] gap-2">
                <input
                  aria-label={t('Mix {n}: who', { n })}
                  placeholder={t('Who')}
                  className={field}
                  list={listId}
                  maxLength={30}
                  value={m.who}
                  onChange={(e) => patch(m.id, { who: e.target.value })}
                />
                <input
                  aria-label={t('Mix {n}: what they want', { n })}
                  placeholder={t('More vox, kick…')}
                  className={field}
                  maxLength={80}
                  value={m.wants}
                  onChange={(e) => patch(m.id, { wants: e.target.value })}
                />
              </div>
              {choices.length > 0 && (
                <div className="flex items-center gap-2 flex-wrap">
                  <span className="bw-label-xs text-sheet-foreground/70">{t('ON THE PLOT')}</span>
                  {choices.map((c) => (
                    <button key={c.id} type="button" aria-pressed={m.itemIds.includes(c.id)} onClick={() => toggle(m.id, c.id)} className={chip(m.itemIds.includes(c.id))}>
                      {c.name}
                    </button>
                  ))}
                </div>
              )}
            </div>
          );
        })}
        <div className="flex flex-wrap gap-2">
          {list.length < LIMITS.mixes && (
            <PillButton
              size="sm"
              fullWidth={false}
              variant="outline"
              className="border-sheet-foreground text-sheet-foreground"
              onClick={() => setList((l) => [...l, { id: newId(), kind: 'wedge', who: '', wants: '', itemIds: [] }])}
            >
              <Plus className="w-4 h-4" />
              {t('ADD MIX')}
            </PillButton>
          )}
          {list.length === 0 && fromPlot.length > 0 && (
            <PillButton size="sm" fullWidth={false} variant="outline" className="border-sheet-foreground text-sheet-foreground" onClick={() => setList(fromPlot)}>
              {t('BUILD FROM THE PLOT')}
            </PillButton>
          )}
        </div>
      </div>
    </BwSheet>
  );
};
