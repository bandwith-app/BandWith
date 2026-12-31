import { describe, expect, it } from 'vitest';
import {
  DETAIL_IDS,
  HUB_IDS,
  HUB_SECTION,
  backOf,
  openedSince,
  backPlace,
  columnsOf,
  initialNav,
  litSection,
  navReducer,
  openLayer,
  placeName,
  topOf,
  type DetailId,
  type HubId,
  type NavAction,
  type NavState,
  type Section,
} from '../navModel';

const run = (s: NavState, ...actions: NavAction[]) => actions.reduce(navReducer, s);
const TABS = ['Home', 'Events', 'Chat'] as const;
const SECTIONS: Section[] = ['Home', 'Events', 'Chat', 'Settings'];

/** Every starting layer the app can be in: a tab, a hub on a tab, a detail on a hub or a tab, a detail from a detail. */
function startingPlaces(): Array<{ name: string; s: NavState }> {
  const out: Array<{ name: string; s: NavState }> = [];
  for (const tab of TABS) {
    out.push({ name: `tab ${tab}`, s: initialNav(tab) });
    for (const d of DETAIL_IDS) out.push({ name: `${tab} › ${d}`, s: run(initialNav(tab), { type: 'openDetail', id: d, arg: 1 }) });
    for (const h of HUB_IDS) {
      const onHub = run(initialNav(tab), { type: 'openHub', id: h });
      out.push({ name: `${tab} › ${h}`, s: onHub });
      out.push({ name: `${tab} › ${h} › event`, s: run(onHub, { type: 'openDetail', id: 'event', arg: 'g1' }) });
    }
    out.push({
      name: `${tab} › event › chat`,
      s: run(initialNav(tab), { type: 'openDetail', id: 'event', arg: 'g1' }, { type: 'openDetail', id: 'chat', arg: 'c1', from: 'detail' }),
    });
  }
  return out;
}

/** Every way to move: a menu item, a hub, a detail (from the list and from a detail). */
function targets(): Array<{ name: string; a: NavAction; expectLit?: Section; expectOpen?: HubId | DetailId }> {
  return [
    ...SECTIONS.map((section) => ({ name: `go ${section}`, a: { type: 'go', section } as NavAction, expectLit: section })),
    ...HUB_IDS.map((id) => ({ name: `hub ${id}`, a: { type: 'openHub', id, arg: 'x' } as NavAction, expectOpen: id })),
    ...DETAIL_IDS.map((id) => ({ name: `detail ${id}`, a: { type: 'openDetail', id, arg: 'new' } as NavAction, expectOpen: id })),
    ...DETAIL_IDS.map((id) => ({ name: `detail ${id} from detail`, a: { type: 'openDetail', id, arg: 'new', from: 'detail' } as NavAction, expectOpen: id })),
  ];
}

describe('navigation model: every layer × every nav target', () => {
  const starts = startingPlaces();
  const moves = targets();

  it('covers the whole matrix', () => {
    expect(starts.length).toBeGreaterThan(90);
    expect(starts.length * moves.length).toBeGreaterThan(2000);
  });

  for (const { name, s } of starts) {
    describe(`from ${name}`, () => {
      for (const m of moves) {
        it(`${m.name}: in front, ≤ 2 columns, menu right, Back returns`, () => {
          const after = navReducer(s, m.a);
          const top = topOf(after);
          // What I open comes to the front (4–8, 15–17, 28).
          if (m.expectOpen) expect(openLayer(after, m.expectOpen)).not.toBeNull();
          if (m.expectOpen && m.a.type === 'openDetail') expect(top.detail?.id).toBe(m.expectOpen);
          // One place says "you are here" (3, 20): a menu item lights its own section.
          if (m.expectLit) expect(litSection(after)).toBe(m.expectLit);
          if (m.a.type === 'openHub') {
            const own = HUB_SECTION[m.a.id];
            if (own) expect(litSection(after)).toBe(own);
          }
          // At most two columns, on any device (2).
          expect(columnsOf(top, true).length).toBeLessThanOrEqual(2);
          expect(columnsOf(top, false).length).toBe(1);
          // A menu item closes everything (11, 12, 13).
          if (m.a.type === 'go' && m.a.section !== 'Settings') {
            expect(after.stack).toHaveLength(1);
            expect(top.hub).toBeNull();
            expect(top.detail).toBeNull();
          }
          // Closing what I opened returns where I was (4–10, 18, 29, 30, 32).
          if (m.a.type === 'openHub' || m.a.type === 'openDetail') {
            const opened = openLayer(after, m.a.id)!;
            const sameAsBefore = opened.key <= s.seq; // the same page again: nothing new opened
            if (!sameAsBefore) {
              const closed = navReducer(after, { type: 'close', id: m.a.id });
              const before = topOf(s);
              const was = topOf(closed);
              // A detail that replaced another one (one detail per hub) returns to the list.
              // It returns where Back from that detail went: the list, or the
              // detail the replaced one was opened from.
              if (m.a.type === 'openDetail' && m.a.from !== 'detail' && before.detail) {
                expect(was).toEqual(topOf(backOf(s)!));
                expect(was.hub).toEqual(before.hub);
              } else {
                expect(was).toEqual(before);
              }
            }
          }
        });
      }
    });
  }
});

describe('navigation model: the cases', () => {
  it('3: Settings stays lit on all its pages, the plan included', () => {
    const s = run(initialNav('Chat'), { type: 'go', section: 'Settings' }, { type: 'openHub', id: 'settings', arg: 'plan' });
    expect(litSection(s)).toBe('Settings');
    // One click on any item goes there.
    expect(topOf(run(s, { type: 'go', section: 'Events' }))).toEqual({ tab: 'Events', hub: null, detail: null, aside: null });
  });

  it('4: a gig opened from Home keeps Home beneath, and closing it shows Home', () => {
    const s = run(initialNav('Home'), { type: 'openDetail', id: 'event', arg: 'rooftop' });
    expect(topOf(s).tab).toBe('Home');
    expect(litSection(s)).toBe('Home');
    expect(placeName(backPlace(s)!)).toEqual({ kind: 'section', section: 'Home' });
    expect(topOf(run(s, { type: 'close', id: 'event' }))).toEqual({ tab: 'Home', hub: null, detail: null, aside: null });
  });

  it('6: Back from a gig’s chat returns to the gig', () => {
    const s = run(
      initialNav('Events'),
      { type: 'openDetail', id: 'event', arg: 'rooftop' },
      { type: 'openDetail', id: 'chat', arg: 'c', from: 'detail' },
    );
    expect(columnsOf(topOf(s), true)).toEqual([
      { kind: 'detail', id: 'event' },
      { kind: 'detail', id: 'chat' },
    ]);
    const back = run(s, { type: 'back' });
    expect(topOf(back).detail).toMatchObject({ id: 'event', arg: 'rooftop' });
  });

  it('9: every Settings page closes back to Settings', () => {
    for (const id of ['settings', 'members', 'gear', 'pricing', 'analytics'] as HubId[]) {
      const s = run(initialNav('Home'), { type: 'go', section: 'Settings' }, { type: 'openHub', id });
      expect(topOf(run(s, { type: 'close', id })).hub?.id).toBe('identity');
    }
  });

  it('10: a night opened from a residency closes back to the residency', () => {
    const s = run(
      initialNav('Events'),
      { type: 'openHub', id: 'residency', arg: { seriesId: 'blue' } },
      { type: 'openDetail', id: 'event', arg: 'jan15' },
    );
    expect(topOf(run(s, { type: 'close', id: 'event' })).hub).toMatchObject({ id: 'residency', arg: { seriesId: 'blue' } });
  });

  it('1: picking another item replaces the detail, Back goes to the list', () => {
    const s = run(
      initialNav('Home'),
      { type: 'openHub', id: 'repertoire' },
      { type: 'openDetail', id: 'event', arg: 'a' },
      { type: 'openDetail', id: 'event', arg: 'b' },
    );
    expect(topOf(s).detail?.arg).toBe('b');
    expect(topOf(run(s, { type: 'back' }))).toMatchObject({ hub: { id: 'repertoire' }, detail: null });
  });

  it('18: answering from the Inbox returns to the Inbox', () => {
    const s = run(initialNav('Home'), { type: 'openHub', id: 'inbox' }, { type: 'openDetail', id: 'notification', arg: 'n1' });
    expect(topOf(run(s, { type: 'close', id: 'notification' })).hub?.id).toBe('inbox');
  });

  it('28: Settings already open on Notifications, "See your plan" opens the plan', () => {
    const s = run(initialNav('Home'), { type: 'openHub', id: 'settings', arg: 'notifications' }, { type: 'openHub', id: 'settings', arg: 'plan' });
    expect(topOf(s).hub).toMatchObject({ id: 'settings', arg: 'plan' });
  });

  it('29: Back closes the page in front, not the one hidden beneath', () => {
    const s = run(initialNav('Home'), { type: 'openHub', id: 'repertoire' }, { type: 'openDetail', id: 'chat', arg: 'c' });
    expect(topOf(run(s, { type: 'back' }))).toMatchObject({ hub: { id: 'repertoire' }, detail: null });
  });

  it('a page over a page over a gig keeps both beneath it (the plan over pricing over a gig, review 2 M2)', () => {
    const gig = run(initialNav('Events'), { type: 'openDetail', id: 'event', arg: 'g1' });
    const pricing = run(gig, { type: 'openHub', id: 'pricing', over: true });
    const plan = run(pricing, { type: 'openHub', id: 'settings', arg: 'plan', over: true });
    expect(openLayer(plan, 'settings')?.arg).toBe('plan');
    expect(openLayer(plan, 'pricing')).not.toBeNull(); // still mounted
    expect(openLayer(plan, 'event')?.arg).toBe('g1');
    expect(litSection(plan)).toBe('Settings');
    expect(run(plan, { type: 'close', id: 'settings' }).stack).toEqual(pricing.stack);
    expect(run(plan, { type: 'back' }, { type: 'back' }).stack).toEqual(gig.stack);
  });

  it('every nav target from a place with a page over it leaves a valid screen', () => {
    const base = run(initialNav('Home'), { type: 'openHub', id: 'card', arg: 'quotes' }, { type: 'openDetail', id: 'event', arg: 'g' });
    const over = run(base, { type: 'openHub', id: 'residency', arg: { seriesId: 's' }, over: true });
    const targets: NavAction[] = [
      ...SECTIONS.map((section) => ({ type: 'go', section }) as NavAction),
      ...HUB_IDS.map((id) => ({ type: 'openHub', id }) as NavAction),
      ...HUB_IDS.map((id) => ({ type: 'openHub', id, over: true }) as NavAction),
      ...DETAIL_IDS.map((id) => ({ type: 'openDetail', id, arg: 'x' }) as NavAction),
      { type: 'back' },
      { type: 'close', id: 'residency' },
    ];
    for (const a of targets) {
      const next = run(over, a);
      expect(next.stack.length, JSON.stringify(a)).toBeGreaterThan(0);
      expect(columnsOf(topOf(next), true).length, JSON.stringify(a)).toBeLessThanOrEqual(2);
      // Back from there always gets back to the residency over the gig, or below it.
      let b: NavState | null = next;
      let steps = 0;
      while (b && steps++ < 10) b = backOf(b);
      expect(steps, JSON.stringify(a)).toBeLessThan(10);
    }
  });

  it('17: the plan opened over a quote keeps the quote beneath, and closing it shows the quote as it was', () => {
    const quote = run(initialNav('Home'), { type: 'openHub', id: 'card', arg: 'quotes' });
    const over = run(quote, { type: 'openHub', id: 'settings', arg: 'plan', over: true });
    expect(openLayer(over, 'settings')?.arg).toBe('plan');
    expect(openLayer(over, 'card')?.arg).toBe('quotes'); // still mounted
    expect(litSection(over)).toBe('Settings');
    expect(placeName(topOf(over))).toMatchObject({ kind: 'hub', id: 'settings' });
    expect(run(over, { type: 'close', id: 'settings' }).stack).toEqual(quote.stack);
    expect(backOf(over)!.stack).toEqual(quote.stack);
    // Another section asked for while it is over: the same page, its arg changes.
    const plan2 = run(over, { type: 'openHub', id: 'settings', arg: 'notifications', over: true });
    expect(plan2.stack.length).toBe(over.stack.length);
    expect(openLayer(plan2, 'settings')?.arg).toBe('notifications');
  });

  it('pricing opened over a gig keeps the gig (and its edits) beneath (review H2)', () => {
    const gig = run(initialNav('Events'), { type: 'openDetail', id: 'event', arg: 'g1' });
    const over = run(gig, { type: 'openHub', id: 'pricing', over: true });
    expect(openLayer(over, 'event')?.arg).toBe('g1');
    expect(run(over, { type: 'back' }).stack).toEqual(gig.stack);
    // At the root: Back takes the page over away first.
    const root = { ...gig, stack: [{ ...topOf(gig), over: { id: 'pricing' as const, key: 99 } }] };
    expect(topOf(backOf(root)!).over).toBeNull();
    expect(topOf(backOf(root)!).detail?.arg).toBe('g1');
    // A detail opened from the page over: a page of its own, in front.
    const chat = run(over, { type: 'openDetail', id: 'chat', arg: 'c1' });
    expect(topOf(chat).over ?? null).toBeNull();
    expect(topOf(chat).detail?.id).toBe('chat');
    expect(run(chat, { type: 'back' }).stack).toEqual(over.stack);
  });

  it('an over on the same hub as the page is that hub on another page (28)', () => {
    const settings = run(initialNav('Home'), { type: 'openHub', id: 'settings', arg: 'notifications' });
    const plan = run(settings, { type: 'openHub', id: 'settings', arg: 'plan', over: true });
    expect(plan.stack.length).toBe(settings.stack.length);
    expect(topOf(plan).over ?? null).toBeNull();
    expect(openLayer(plan, 'settings')?.arg).toBe('plan');
  });

  it('closing a layer that is not on screen changes nothing', () => {
    const s = run(initialNav('Home'), { type: 'openDetail', id: 'event', arg: 'a' }, { type: 'openHub', id: 'members' });
    expect(run(s, { type: 'close', id: 'event' })).toBe(s);
    // …and it is still there when the hub closes.
    expect(topOf(run(s, { type: 'close', id: 'members' })).detail?.arg).toBe('a');
  });

  it('the same hub again, from a gig over it: in front, and Back returns to the gig (12-20 case 248)', () => {
    const gig = run(initialNav('Home'), { type: 'openHub', id: 'repertoire' }, { type: 'openDetail', id: 'event', arg: 'gig' });
    const again = run(gig, { type: 'openHub', id: 'repertoire', again: true });
    expect(topOf(again)).toMatchObject({ hub: { id: 'repertoire' }, detail: null });
    expect(topOf(run(again, { type: 'back' })).detail?.arg).toBe('gig');
    expect(topOf(run(again, { type: 'close', id: 'repertoire' })).detail?.arg).toBe('gig');
    // Nothing over it: it is already there, no second copy to go back through.
    const alone = run(initialNav('Home'), { type: 'openHub', id: 'repertoire' });
    expect(run(alone, { type: 'openHub', id: 'repertoire', again: true })).toBe(alone);
  });

  it('another page of the same hub takes its place, or is a step of its own when a notification opens it over a quote', () => {
    const quotes = run(initialNav('Home'), { type: 'openHub', id: 'card', arg: 'quotes' });
    expect(run(quotes, { type: 'openHub', id: 'card', arg: 'finance', again: true }).stack).toHaveLength(quotes.stack.length);
    const money = run(quotes, { type: 'openHub', id: 'card', arg: 'finance', again: true, step: true });
    expect(topOf(money).hub?.arg).toBe('finance');
    expect(topOf(run(money, { type: 'back' })).hub?.arg).toBe('quotes');
    // The list itself, over a quote open in it: a new visit, and Back returns to the first one.
    const list = run(quotes, { type: 'openHub', id: 'card', arg: 'quotes', step: true });
    expect(topOf(list).hub?.key).not.toBe(topOf(quotes).hub?.key);
    expect(topOf(run(list, { type: 'back' })).hub?.key).toBe(topOf(quotes).hub?.key);
  });

  it('openedSince: a page the user opened meanwhile, not Home showing its next gig nor a page closed', () => {
    const home = initialNav('Home');
    expect(openedSince(home, home.seq)).toBe(false);
    expect(openedSince(run(home, { type: 'openDetail', id: 'event', arg: 'next', own: true }), home.seq)).toBe(false);
    const chat = run(home, { type: 'openDetail', id: 'chat', arg: 'c' });
    expect(openedSince(chat, home.seq)).toBe(true);
    expect(openedSince(chat, chat.seq)).toBe(false);
    expect(openedSince(run(chat, { type: 'back' }), home.seq)).toBe(false);
    expect(openedSince(run(home, { type: 'openHub', id: 'members' }), home.seq)).toBe(true);
  });

  it('update changes the data of an open layer everywhere it shows', () => {
    const s = run(
      initialNav('Events'),
      { type: 'openDetail', id: 'event', arg: { v: 1 } },
      { type: 'openDetail', id: 'chat', arg: 'c', from: 'detail' },
    );
    const u = run(s, { type: 'update', id: 'event', arg: (p: unknown) => ({ ...(p as object), v: 2 }) });
    expect(topOf(u).aside?.arg).toEqual({ v: 2 });
    expect(u.stack[1].detail?.arg).toEqual({ v: 2 });
  });

  it('Back ends on Home, then has nowhere to go', () => {
    let s = run(initialNav('Chat'), { type: 'openHub', id: 'members' }, { type: 'openDetail', id: 'event', arg: 1 });
    const seen: string[] = [];
    for (let i = 0; i < 10 && backOf(s); i++) {
      s = run(s, { type: 'back' });
      seen.push(JSON.stringify(placeName(topOf(s))));
    }
    expect(seen).toEqual([
      JSON.stringify({ kind: 'hub', id: 'members' }),
      JSON.stringify({ kind: 'section', section: 'Chat' }),
      JSON.stringify({ kind: 'section', section: 'Home' }),
    ]);
    expect(backOf(s)).toBeNull();
  });
});

describe('restore (Resume, after the music stopped)', () => {
  for (const { name, s: was } of startingPlaces()) {
    it(`${name}: back on screen as it was, with its own Back`, () => {
      const away = run(was, { type: 'go', section: 'Events' }, { type: 'openDetail', id: 'event', arg: 'other' });
      const again = run(away, { type: 'restore', to: was });
      expect(topOf(again)).toEqual(topOf(was));
      expect(placeName(backPlace(again) ?? topOf(again))).toEqual(placeName(backPlace(was) ?? topOf(was)));
      // A key given after this one is new: no page takes another's place on screen.
      expect(again.seq).toBeGreaterThan(Math.max(away.seq, was.seq));
    });
  }
  it('still there: nothing changes', () => {
    const s = initialNav('Chat');
    expect(navReducer(s, { type: 'restore', to: s })).toBe(s);
  });
});

describe('swapHub (the tablet turned: Money flow is a page of Money, or a page over it)', () => {
  const gig: NavAction = { type: 'openDetail', id: 'event', arg: 'g1' };
  const flow: NavAction = { type: 'openHub', id: 'card', arg: 'finance' };
  const toMoney: NavAction = { type: 'swapHub', from: 'card', to: { id: 'analytics' } };
  const toFlow: NavAction = { type: 'swapHub', from: 'analytics', to: { id: 'card', arg: 'finance' }, over: true };
  const names = (s: NavState) => s.stack.map((p) => [p.hub?.id, p.detail?.id].filter(Boolean).join('+') || p.tab);

  it('opened in front of a gig: Money takes its place, and Back is the gig', () => {
    const s = run(initialNav(), gig, flow, toMoney);
    expect(names(s)).toEqual(['Home', 'event', 'analytics']);
  });
  it('sideways: Money flow over Money is one page, with the gig open on it', () => {
    expect(names(run(initialNav(), { type: 'openHub', id: 'analytics' }, flow, toMoney))).toEqual(['Home', 'analytics']);
    expect(names(run(initialNav(), { type: 'openHub', id: 'analytics' }, flow, gig, toMoney))).toEqual(['Home', 'analytics', 'analytics+event']);
  });
  it('upright: Money flow stands over Money, with the gig open on it', () => {
    const money = run(initialNav(), { type: 'openHub', id: 'analytics' });
    expect(names(run(money, toFlow))).toEqual(['Home', 'analytics', 'card']);
    const s = run(money, gig, toFlow);
    expect(names(s)).toEqual(['Home', 'analytics', 'card', 'card+event']);
    expect(names(run(s, toMoney))).toEqual(['Home', 'analytics', 'analytics+event']);
    expect(topOf(s).hub!.key).toBeGreaterThan(topOf(money).hub!.key);
  });
  it('another page in front: nothing changes', () => {
    const s = run(initialNav(), flow, { type: 'openHub', id: 'members' });
    expect(run(s, toMoney)).toBe(s);
  });
});
