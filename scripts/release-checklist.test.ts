/**
 * docs/release-checklist.md + supabase/checks/release_migrations.sql: what is
 * applied is read from the objects each migration creates, never from
 * supabase_migrations.schema_migrations (on prod it stops at 038; everything
 * since was applied by hand), and nothing runs db push against prod.
 */
import { describe, expect, it } from 'vitest';
import { definedFunctions } from './sql-functions.mjs';

const fs = (await import(/* @vite-ignore */ 'node:fs')) as {
  readFileSync: (p: string, e: 'utf8') => string;
  readdirSync: (p: string) => string[];
  existsSync: (p: string) => boolean;
};
const { process } = globalThis as unknown as { process: { cwd(): string } };
const read = (p: string) => fs.readFileSync(`${process.cwd()}/${p}`, 'utf8');
const existsSync = (p: string) => fs.existsSync(`${process.cwd()}/${p}`);
const readdirSync = (p: string) => fs.readdirSync(`${process.cwd()}/${p}`);
const checklist = read('docs/release-checklist.md');
/** Why each migration is where it is; the order itself is release-sources.txt. */
const orderDoc = read('docs/migration-order.md');
/** release-sources.txt: the release before this one, then this release's two halves. */
const sourceParts = read('supabase/checks/release-sources.txt')
  .split(/^# == (?:first|second) half.*$/m)
  .map((part) => [...part.matchAll(/^(\d{3})\s+#/gm)].map((m) => m[1]));
const check = read('supabase/checks/release_migrations.sql');
const checkSql = check.replace(/--.*$/gm, '');
const section = (from: RegExp, to: RegExp) => {
  const start = checklist.search(from);
  if (start < 0) return '';
  const body = checklist.indexOf('\n', start) + 1; // after the heading line
  const end = checklist.slice(body).search(to);
  return checklist.slice(start, end < 0 ? undefined : body + end);
};
const applyStep = section(/^## 2 · Release/m, /^## 3 /m);
const step = (n: number) => section(new RegExp(`^### Step ${n} ·`, 'm'), /^### |^## /m);
const sunset = section(/^### Sunset list/m, /^## |(?![\s\S])/m);

describe('release migrations: checked by their objects', () => {
  it('the check file has a row for every migration of the release order', () => {
    const rows = [...checkSql.matchAll(/^\s*\('(\d{3})', (?!')/gm)].map((m) => m[1]);
    // 172 was live before the release that had 173; 177 waits in the sunset list (expected false).
    const order = [...sourceParts.flat(), '172', '177'];
    for (const n of order) expect(rows, n).toContain(n);
    expect(new Set(rows).size).toBe(rows.length);
  });

  it('no row is decided by schema_migrations', () => {
    expect(checkSql).not.toMatch(/schema_migrations/);
  });

  it('the checklist never records into or reads schema_migrations as the truth, and warns off db push', () => {
    expect(checklist).not.toMatch(/INSERT INTO supabase_migrations\.schema_migrations/);
    expect(checklist).not.toMatch(/FROM supabase_migrations\.schema_migrations/);
    expect(checklist).toMatch(/Never `supabase db push`, `supabase migration list` or `supabase migration repair` against prod/);
    expect(checklist).toMatch(/supabase\/checks\/release_migrations\.sql/);
    // The only db push / migration list mentions are the warning.
    const mentions = checklist.split('\n').filter((l) => /db push|migration list|migration repair/.test(l));
    expect(mentions.every((l) => /Never/.test(l))).toBe(true);
  });
});

describe('release checklist, round 6 (review #278)', () => {
  it('never rolls 177 back: once it is in, the web is not rolled back past it, the fix goes forward', () => {
    expect(checklist).not.toMatch(/public = true/);
    expect(checklist).not.toMatch(/roll 177 back/);
    expect(sunset).toMatch(/Never roll the web back past 177/);
    expect(sunset).toMatch(/fix forward/);
  });

  it('supabase db reset only on the local database, never as a prod step', () => {
    const lines = checklist.split('\n').filter((l) => /db reset/.test(l));
    expect(lines.length).toBeGreaterThan(0);
    for (const l of lines) expect(l).toMatch(/Local only|Don't test the release with `supabase db reset` on a local database/);
    expect(checklist).toMatch(/never reset or drop anything on prod/);
  });

  it('the Android code encodes the version', () => {
    expect(checklist).toMatch(/1\.0\.14 → 41001400, 1\.0\.14\.1 → 41001401/);
  });

  it('170 is frozen (main\'s file, one version): its objects; this round (partial, newer-only guard, keep) is 198 (Codex round 2)', () => {
    const rowOf = (n: string) => {
      const lines = checkSql.split('\n');
      const i = lines.findIndex((l) => new RegExp(`^\\s*\\('${n}', (?!')`).test(l));
      return lines.slice(i, i + 4).join(' ');
    };
    expect(rowOf('170')).toMatch(/live_pack_status/);
    expect(rowOf('170')).toMatch(/bw_live_pack_queue/);
    expect(rowOf('170')).not.toMatch(/partial/);
    expect(rowOf('198')).toMatch(/c = 'partial'/);
    expect(rowOf('198')).toMatch(/bw_live_pack_status_newer_only/);
    expect(rowOf('198')).toMatch(/bw_live_pack_keep/);
    expect(markers.filter((k) => k.m === '170')).toEqual([]);
    expect(markers.filter((k) => k.m === '198').map((k) => k.fn)).toEqual(expect.arrayContaining(['bw_live_pack_can_hold', 'bw_live_pack_refresh_flush', 'bw_live_pack_on', 'bw_live_pack_keep']));
  });
});

describe('release order with 192–197, 177 out of this release (main, 11-22)', () => {
  it('the checklist lists the release’s two halves as release-sources.txt has them, once each', () => {
    const [, first, second] = sourceParts;
    expect(sourceParts).toHaveLength(3);
    const list = (text: string, title: string) => text.split('\n').find((l) => l.includes(`**${title}**`))?.match(/\d{3}/g) ?? [];
    expect(list(step(1), 'First half')).toEqual(first);
    expect(list(step(5), 'Second half of the database')).toEqual(second);
    const all = sourceParts.flat();
    expect(new Set(all).size).toBe(all.length);
  });

  it('the order keeps the dependencies', () => {
    const listed = sourceParts.flat();
    const before = (a: string, b: string) => expect(listed.indexOf(a), `${a} before ${b}`).toBeLessThan(listed.indexOf(b));
    before('175', '178');
    before('178', '193');
    before('193', '181');
    before('194', '192');
    before('192', '193');
    before('183', '185');
    before('185', '186');
    before('186', '187');
    before('178', '182');
    before('175', '193');
    before('180', '197');
    before('178', '191');
    before('194', '175');
    before('184', '175');
    before('171', '201');
    before('201', '202');
    before('202', '203');
    // 289's guard raises without 263's bw_series_answer.
    before('263', '289');
    // 206 re-creates bw_rider_view returning 205's input_details: it raises without it.
    before('205', '206');
    // 207's bw_event_member_payouts reads 178's bw_event_quote_hidden.
    before('178', '207');
    // 208's copy into a new gig carries 205's input_details and 206's plot_extras (soft: plpgsql, nothing raises when it is created).
    before('205', '208');
    before('206', '208');
    // 209 adds a column to 208's band_stage: it raises without the table.
    before('208', '209');
    // 209 re-creates 206's bw_rider_view: 206 after 209 would leave a view without the mixes.
    before('206', '209');
    // 212's bw_money_overview reads 207's paid_on and paid_method on event_members (soft: it is plpgsql, nothing raises when it is created).
    before('207', '212');
    // 212's trigger on events calls 211's bw_money_today (212 stops without it).
    before('211', '212');
    // 213's bw_set_w9_on_file calls 211's bw_money_today (213 stops without it).
    before('211', '213');
    expect(orderDoc).toMatch(/\*\*211 → 213\*\*, \*\*hard\*\*/);
    // 215 re-creates the bw_live_pack_song trigger with 203's tempo_map in it (it raises without it).
    before('203', '215');
    expect(orderDoc).toMatch(/\*\*203 → 215\*\*, \*\*hard\*\*/);
    expect(orderDoc).toMatch(/\*\*211 → 212\*\*, \*\*hard\*\*/);
    // 221 widens 207's paid_method check and follows its payout columns (it stops without 207).
    before('207', '221');
    expect(orderDoc).toMatch(/\*\*207 → 221\*\*, \*\*hard\*\*/);
    // 217's bw_client_sends (plain SQL) reads 183's quote_link_retired (it raises without it).
    before('183', '217');
    expect(orderDoc).toMatch(/\*\*183 → 217\*\*, \*\*hard\*\*/);
    // 218 re-creates 217's counts without the unlimited keys (soft: 217 after 218 would leave them counted).
    before('217', '218');
    // 219 re-creates 190's and 191's Live functions for the gig's stage manager (soft: before them, theirs would win).
    before('190', '219');
    before('191', '219');
    // ... and 180's guard on events with its new column (soft: without 180 it leaves the trigger alone).
    before('180', '219');
    expect(orderDoc).toMatch(/\*\*190 → 219\*\* and \*\*191 → 219\*\*, soft/);
    // 223's bw_member_stats is plain SQL over 178's bw_event_quote_private and 221's payout_receipts (it raises without either).
    before('178', '223');
    before('221', '223');
    expect(orderDoc).toMatch(/\*\*178 → 223\*\* and \*\*221 → 223\*\*, \*\*hard\*\*/);
    // 229's rows go into 173's app_flags and bw_store_banner is plain SQL over it
    // (173 is step 1, before the list: the checklist line says so).
    expect(orderDoc).toMatch(/\*\*173 → 229\*\*, \*\*hard\*\*/);
    // 240 builds on 224/225 (live): no order here, but its webhook goes out in the same session and the owner says yes first.
    expect(orderDoc).toMatch(/\*\*240\*\*[^\n]*owner's OK[^\n]*`paddle-webhook` and `paddle-portal` are deployed right after it/);
    // 242 re-creates 217's send guards (soft) and changes a rule: the owner says yes first.
    expect(orderDoc).toMatch(/\*\*217 → 242\*\*, soft[^\n]*owner's OK/);
    // 231 re-creates 221's bw_event_payout_prefs, plain SQL over 221's member_payout_prefs.
    before('221', '231');
    expect(orderDoc).toMatch(/\*\*221 → 231\*\*, \*\*hard\*\*/);
    // 232 masks the Invited list's addresses: invite-member (Send again by id) goes out first.
    expect(orderDoc).toMatch(/\*\*232 after `invite-member`\*\*/);
    // 233's lineup update policy calls 178's bw_event_quote_hidden; it re-creates 182's and 210's readers.
    before('178', '233');
    before('182', '233');
    before('210', '233');
    before('178', '246');
    before('178', '248');
    before('221', '254');
    expect(orderDoc).toMatch(/\*\*221 → 254\*\*, \*\*hard\*\*/);
    expect(orderDoc).toMatch(/\*\*178 → 233\*\*, \*\*hard\*\*/);
    // 235 marks 198's partial column, and goes in with the builds that carry the apps' half.
    expect(orderDoc).toMatch(/\*\*198 → 235\*\*, \*\*hard\*\*[^\n]*goes in with the release/);
    // 241 builds on 240's writer and needs the owner's yes too.
    expect(orderDoc).toMatch(/\*\*240 → 241\*\*[^\n]*owner's OK/);
    // 243 builds on 241's writer; its webhook goes out right after it.
    expect(orderDoc).toMatch(/\*\*241 → 243\*\*[^\n]*owner's OK[^\n]*`revenuecat-webhook` is deployed right after it/);
    // 244 builds on 243's writer and 241's job; its webhook and portal go out right after it.
    expect(orderDoc).toMatch(/\*\*243 → 244\*\* and \*\*241 → 244\*\*[^\n]*owner's OK[^\n]*`paddle-webhook` and `paddle-portal` are deployed right after it/);
    // 246 needs 178's hold helpers (and 168's bw_quote_gig_id, already live): its guard raises.
    expect(orderDoc).toMatch(/\*\*178 → 246\*\*, \*\*hard\*\*[^\n]*bw_quote_gig_id/);
    // 248 re-creates 178's free slots (its hold rule kept) with the days members marked busy.
    expect(orderDoc).toMatch(/\*\*178 → 248\*\*, \*\*hard\*\*[^\n]*owner's OK/);
    // 250 needs nothing of this release; its quiet trigger acts inside its own RPCs only.
    expect(orderDoc).toMatch(/\*\*250\*\*, on its own[^\n]*only acts inside its own RPCs/);
    // 253 re-creates 233's sub reply and reads 182's view (audit 12-15 D-13 D-16).
    before('233', '253');
    before('182', '253');
    expect(orderDoc).toMatch(/\*\*233 → 253\*\* and \*\*182 → 253\*\*, soft/);
    // 265's guard needs 258's bw_reask_skips (and 178, 182, 216, 250, all before 258).
    before('258', '265');
    expect(orderDoc).toMatch(/\*\*258 → 265\*\*, \*\*hard\*\*/);
    // 268 re-creates 246's reminder RPC (final audit 12-18 #10): its guard raises without 246.
    before('246', '268');
    expect(orderDoc).toMatch(/\*\*246 → 268\*\*, \*\*hard\*\*/);
    // 269 re-creates 265's answer RPC (final total audit 12-18 #9): its guard raises without 265.
    before('265', '269');
    expect(orderDoc).toMatch(/\*\*265 → 269\*\*, \*\*hard\*\*/);
    // 270 re-creates 253's sub reply (urgent 12-20 #296): its guard raises without 253.
    before('253', '270');
    expect(orderDoc).toMatch(/\*\*253 → 270\*\*, \*\*hard\*\*/);
    // 271 re-creates 185's lineup save (urgent 12-20 #294): its guard raises without 185.
    before('185', '271');
    expect(orderDoc).toMatch(/\*\*185 → 271\*\*, \*\*hard\*\*/);
    // 280 re-creates 244's billing functions and 241's Bandleader sync (12-20 #174): soft, owner's OK.
    before('244', '280');
    before('241', '280');
    expect(orderDoc).toMatch(/\*\*244 → 280\*\* and \*\*241 → 280\*\*, soft[^\n]*owner's OK/);
    // 311 re-creates 280's billing functions (the App Store review window): hard, owner's OK.
    before('280', '311');
    expect(orderDoc).toMatch(/\*\*280 → 311\*\* and \*\*227 → 311\*\*, \*\*hard\*\*[^\n]*owner's OK/);
    // 313 re-creates 311's entitlements (Pro free for early accounts, the start date): hard, owner's OK.
    before('311', '313');
    expect(orderDoc).toMatch(/\*\*311 → 313\*\*, \*\*hard\*\*[^\n]*owner's OK/);
    // 315 re-creates 311's billing writer (a subscription bought again after it ended): hard.
    before('311', '315');
    expect(orderDoc).toMatch(/\*\*311 → 315\*\*, \*\*hard\*\*/);
    // 281 adds the member's undo of "Received" over 221's receipts (12-20 #176): its guard raises without 221.
    before('221', '281');
    expect(orderDoc).toMatch(/\*\*221 → 281\*\*, \*\*hard\*\*/);
    // 300 re-creates 210's venue answer (block 8, 259): its guard raises without 210.
    before('210', '300');
    expect(orderDoc).toMatch(/\*\*210 → 300\*\*, \*\*hard\*\*/);
    // 210 run again after 300 would bring its six-argument bw_rider_answer back next to the new one.
    expect(orderDoc).toMatch(/never run 210 again alone\*\* after 300/);
    expect(read('supabase/checks/redefined_functions.sql')).toMatch(/\('bw_rider_answer', '300', '210', /);
    // 290 re-creates 178's event trigger function (Dec 20 feedback #74, #75): its guard raises without 178.
    before('178', '290');
    // And 298's subs trigger, from 298's own body: applied before it, 298's would replace it.
    before('298', '290');
    // 305 (final audit A1): an older app's edit never puts a cancelled gig back on: its guard raises without 290.
    before('290', '305');
    expect(orderDoc).toMatch(/\*\*290 → 305\*\*, \*\*hard\*\*/);
    // 308 (Dec 22): the to-dos given to someone are one notice: its guard raises without 291, 298 and 301.
    for (const n of ['291', '298', '301']) before(n, '308');
    expect(orderDoc).toMatch(/\*\*291 → 308\*\*, \*\*298 → 308\*\* and \*\*301 → 308\*\*, \*\*hard\*\*/);
    // 306 (final audit S1) re-creates 071's guard; S2 is a line of 298's extras.
    expect(read('supabase/checks/redefined_functions.sql')).toMatch(/\('bw_guard_rehearsal_task_update', '306', '071', /);
    expect(read('supabase/checks/redefined_functions.sql')).toMatch(/\('bw_deputy_request_extras', '298', '253', 'JOIN public\.songs s ON s\.id = ss\.song_id AND s\.band_id = v_row\.band_id'\)/);
    expect(orderDoc).toMatch(/\*\*071 → 306\*\*, soft \(no order to keep: 071 is live\)/);
    // 302 re-creates 183's deposit received: its guard raises without 183.
    before('183', '302');
    expect(orderDoc).toMatch(/\*\*183 → 302\*\*, \*\*hard\*\*/);
    expect(orderDoc).toMatch(/\*\*178 → 290\*\* and \*\*298 → 290\*\*, \*\*hard\*\*/);
    expect(read('supabase/checks/redefined_functions.sql')).toMatch(/\('bw_rider_answer_view', '300', '210', /);
    // 303 (audit of block 8): who may join a chat whose creator is gone; 104 is live.
    expect(read('supabase/checks/redefined_functions.sql')).toMatch(/\('bw_can_add_chat_participant', '303', '104', /);
    expect(orderDoc).toMatch(/\*\*104 → 303\*\*, soft \(no order to keep: 104 is live\)/);
    // 294 re-creates 246's acceptance trigger and 268's reminder RPC (12-20 #142): its guard raises without them.
    before('246', '294');
    before('268', '294');
    expect(orderDoc).toMatch(/\*\*246 → 294\*\* and \*\*268 → 294\*\*, \*\*hard\*\*/);
    // 295 takes back a quote's email send recorded by 242's bw_quote_link_mark_sent (12-20 #139): its guard raises without 242.
    before('242', '295');
    expect(orderDoc).toMatch(/\*\*242 → 295\*\*, \*\*hard\*\*/);
    // 297 adds contracts.gig_date_kept ("Keep this date", 12-20 review M3): soft, 006 is live.
    expect(orderDoc).toMatch(/\*\*006 → 297\*\*, soft \(no order to keep: 006 is live\)/);
    // 282 adds the fee sheet's guarded save over live tables (12-20 #118(b)): hard, both live.
    expect(orderDoc).toMatch(/\*\*events, event_members → 282\*\*, \*\*hard\*\*/);
    // 292 re-creates 178's request open and needs 270's delete trigger (block 5 H2): its guard raises without them.
    before('178', '292');
    before('182', '292');
    before('270', '292');
    expect(orderDoc).toMatch(/\*\*270 → 292\*\*, \*\*hard\*\*/);
    // 298 and 301 (b8 12-20): 298's guard raises without 250, 301's without 298, 182 and 255's table.
    before('250', '298');
    before('253', '298');
    before('292', '298');
    expect(orderDoc).toMatch(/\*\*292 → 298\*\*, \*\*hard\*\*/);
    expect(orderDoc).toMatch(/\*\*253 → 298\*\*, \*\*hard\*\*/);
    before('182', '298');
    before('258', '298');
    expect(orderDoc).toMatch(/\*\*182 → 298\*\* and \*\*258 → 298\*\*, \*\*hard\*\*/);
    before('298', '301');
    before('182', '301');
    before('255', '301');
    for (const n of ['194', '299', '309']) before(n, '314');
    expect(orderDoc).toMatch(/\*\*309 → 314\*\*, \*\*299 → 314\*\* and \*\*194 → 314\*\*, \*\*hard\*\*/);
    expect(orderDoc).toMatch(/\*\*250 → 298\*\*, \*\*hard\*\*/);
    expect(orderDoc).toMatch(/\*\*298 → 301\*\*, \*\*hard\*\*/);
  });

  // Security review of #736, M5: 292's emails carry a "Stop these emails" link to a page the web app serves.
  // Final audit 12-22 (B2, B4, B6): each function in one step, and send-email only there.
  it('release day: the second half (here none), the web app, then the last functions, then the stores; the check files are read in step 1', () => {
    const day = step(5);
    const at = ['release-dry-run-second-half.sql', '**Second half of the database**', 'scripts/deploy-web.sh', '**Functions**:', 'secrets set INVITE_PATH=/invite', 'Publish changes', '**Amici**'].map((w) => day.indexOf(w));
    expect(at.every((x) => x >= 0), String(at)).toBe(true);
    expect([...at].sort((a, b) => a - b)).toEqual(at);
    const first = step(1);
    // Audit 12-21: 292 again brings back two triggers 298 dropped, so every cancel would send two emails.
    expect(first).toMatch(/\*\*Never run 292 again alone\*\*[^\n]*run 298 again right after it, then 290/);
    // Dec 26, tried: 325, 326 or 327 alone bring back a body that 333-336 changed. The others change nothing.
    expect(first).toMatch(/325, 326 and 327 write functions that a later one changes/);
    expect(first).toMatch(/every row is `true` but 177/);
    expect(first).toMatch(/every row `ok = true`/);
  });

  it('the first half has its functions, each after its migration, and goes in before the builds go to the stores', () => {
    const half = step(1);
    for (const [n, fn] of [['325', 'owner-stats'], ['336', 'delete-account']]) {
      expect(half).toContain(`after ${n}: \`${fn}\``);
      expect([...sourceParts[0], ...sourceParts[1]], fn).toContain(n); // in already, or in this half
    }
    expect(checklist.indexOf('### Step 1 ·')).toBeLessThan(checklist.indexOf('### Step 3 · To the stores'));
    expect(step(3)).toMatch(/Managed publishing on first/);
  });

  it('a release with one half: the checklist says so, and step 1 names the check of each migration that has one', () => {
    const [, first, second] = sourceParts;
    if (second.length) return;
    expect(step(5)).toMatch(/\*\*Second half of the database\*\*: nothing in this release/);
    const checks = readdirSync('supabase/checks').filter((f) => first.includes(f.slice(0, 3)));
    expect(checks.length).toBeGreaterThan(0);
    for (const f of checks) expect(step(1), f).toContain(`\`${f}\``);
  });

  it('what the new app asks for before the first half is listed under its line, so the dry run looks', () => {
    const first = read('supabase/checks/release-sources.txt').split(/^# == (?:first|second) half.*$/m)[1];
    const listed = [...first.matchAll(/^# until then: (.+)$/gm)].flatMap((m) => m[1].split(',').map((x) => x.trim()));
    expect(listed.length).toBeGreaterThan(0);
    for (const x of listed) expect(x).toMatch(/^(rpc \w+|col ~?\w+\.\w*)$/);
    expect(new Set(listed).size).toBe(listed.length);
    expect(read('scripts/release-dry-run.mjs')).toMatch(/knownBefore = untilThen\(halves\[1\]\)/);
  });

  // Dec 26: a grant on the whole bands table (Supabase's own) reaches the column 325 adds; its triggers refuse it.
  // Read as "somebody can write it", both checks would have said no on the evening.
  it('325 is proven by what an app can read and by the two triggers, not by who may write the bands table', () => {
    const own = read('supabase/checks/325_my_songs.sql');
    expect(own).toMatch(/privilege_type = 'SELECT'\)/);
    expect(own).toMatch(/'aa_bw_personal_owner', 'aa_bw_personal_owner_new'/);
    const row = checkSql.slice(checkSql.indexOf("('325', EXISTS"), checkSql.indexOf("('326', EXISTS"));
    expect(row).toMatch(/has_column_privilege\('authenticated', a\.attrelid, a\.attnum, 'SELECT'\)/);
    expect(row).not.toMatch(/'SELECT, INSERT, UPDATE'/);
    expect(row).toMatch(/'aa_bw_personal_owner'/);
  });

  it('nothing goes out alone, and only on the owner’s word: before the first half, and on release day', () => {
    expect(checklist).toMatch(/\*\*The owner says yes twice\*\*/);
    expect(checklist).toMatch(/\*\*Web, Google Play and TestFlight go out together\.\*\*/);
    expect(step(0)).toMatch(/scripts\/release-dry-run\.mjs/);
    expect(step(0)).toMatch(/\*\*Backup\.\*\*/);
    expect(step(0)).toMatch(/SET LOCAL lock_timeout = '3s'/);
  });

  it('nothing of the Nov 22 release is left to run again (final audit B1: it turned the live pack off for everybody)', () => {
    for (const old of [/live_pack/, /170_live_pack/, /172/, /`?quote-pdf/, /--prerelease/, /android-promote-check/]) expect(checklist).not.toMatch(old);
  });

  it('177 is not applied in this release: not in its steps, but in the sunset list', () => {
    expect(sourceParts.flat()).not.toContain('177');
    expect(checkSql).toMatch(/^\s*\('177', /m);
    expect(sunset).toMatch(/177/);
    expect(sunset).toMatch(/min_version/);
    expect(sunset).toMatch(/Update the app to share quote PDFs\./);
    expect(checklist.split('## 5')[0]).not.toMatch(/Update the app to share quote PDFs/);
  });

  it('each new migration has its proof row', () => {
    expect(checkSql).toMatch(/\('195',[^)]*bw_publish_rehearsal_proposal/);
    expect(markers.some((k) => k.m === '196' && k.fn === 'bw_trg_rehearsal_session_guard')).toBe(true);
    expect(checkSql).toMatch(/\('197', to_regclass\('public\.song_file_adoptions'\)/);
    // 199 (approved 11-29, #340): a column and its check, no function.
    expect(checkSql).toMatch(/\('199', EXISTS \(SELECT 1 FROM col WHERE t = 'songs' AND c = 'source'\)/);
    // 202 (S3, #365): the arrangement columns, their checks and the trigger that follows them.
    expect(checkSql).toMatch(/\('202', EXISTS \(SELECT 1 FROM col WHERE t = 'songs' AND c = 'arrangement'\)/);
    expect(checkSql).toMatch(/'202'[\s\S]*strpos\(pg_get_triggerdef\(tg\.oid\), 'arrangement'\)/);
    // 203 (T, #367): songs.tempo_map, its 32 KB check and the trigger that follows it.
    expect(checkSql).toMatch(/\('203', EXISTS \(SELECT 1 FROM col WHERE t = 'songs' AND c = 'tempo_map'\)/);
    expect(checkSql).toMatch(/'203'[\s\S]*strpos\(pg_get_triggerdef\(tg\.oid\), 'tempo_map'\)/);
    // 215 (live-ready songs, part 4, D4): songs.track_arrangement, its 8 KB check and the trigger that follows it.
    expect(checkSql).toMatch(/\('215', EXISTS \(SELECT 1 FROM col WHERE t = 'songs' AND c = 'track_arrangement'\)/);
    expect(checkSql).toMatch(/'215'[\s\S]*songs_track_arrangement_shape[\s\S]*strpos\(pg_get_triggerdef\(tg\.oid\), 'track_arrangement'\)/);
    // 204 (F2, #417): mileage on transactions. 205 (R2, #418): input details. 206 (R4/R3, #424, which carried #421): plot extras and show info.
    expect(checkSql).toMatch(/\('204', EXISTS \(SELECT 1 FROM col WHERE t = 'transactions' AND c = 'distance'\)/);
    expect(checkSql).toMatch(/\('205', EXISTS \(SELECT 1 FROM col WHERE t = 'event_stage' AND c = 'input_details'\)/);
    expect(checkSql).toMatch(/\('206', EXISTS \(SELECT 1 FROM col WHERE t = 'event_stage' AND c = 'plot_extras'\)/);
    // 207 (F3, #422): payout method, date and note, the four functions and the trigger that clears them.
    expect(checkSql).toMatch(/\('207', EXISTS \(SELECT 1 FROM col WHERE t = 'event_members' AND c = 'paid_method'\)/);
    expect(checkSql).toMatch(/'207'[\s\S]*bw_member_statement[\s\S]*bw_paid_details_follow_paid_at/);
    // 221 (M1, #475): receipts, the payout preference, the pay / confirm / admin-close functions and the trigger that drops a receipt with its payout.
    expect(checkSql).toMatch(/\('221', to_regclass\('public\.payout_receipts'\) IS NOT NULL/);
    expect(checkSql).toMatch(/'221'[\s\S]*member_payout_prefs_select_own[\s\S]*bw_confirm_payout_received[\s\S]*bw_close_unconfirmed_payout[\s\S]*bw_payout_receipt_follows_payout/);
    // 211 (F5, #432): the invoice series, the number on the quote link, the function that gives it and the trigger that stamps it.
    expect(checkSql).toMatch(/\('211', to_regclass\('public\.band_invoice_counters'\) IS NOT NULL/);
    expect(checkSql).toMatch(/'211'[\s\S]*bw_quote_invoice_assign[\s\S]*bw_quote_balance_stamp_invoice/);
    // 211's day helpers (212 and 213 call them): the moment-to-day one is part of its proof.
    expect(checkSql).toMatch(/\('211', to_regclass(?:(?!\n {2}\(')[\s\S])*FROM fn WHERE n = 'bw_money_day'/);
    // 211: fixed after review, so its earlier versions must read as not in: a line of the final bw_quote_invoice_assign.
    expect(markers.some((k) => k.m === '211' && k.fn === 'bw_quote_invoice_assign')).toBe(true);
    // 210 (R8): the venue's answers, the page and app functions and the trigger that follows a new rider version.
    expect(checkSql).toMatch(/\('210', to_regclass\('public\.rider_answers'\) IS NOT NULL/);
    expect(checkSql).toMatch(/'210'[\s\S]*bw_rider_answer_view[\s\S]*bw_event_rider_answer[\s\S]*bw_contracts_rider_version_reset/);
    // 208 (R6): the band rider table, its policies and the trigger that copies it into a new gig.
    expect(checkSql).toMatch(/\('208', to_regclass\('public\.band_stage'\) IS NOT NULL/);
    expect(checkSql).toMatch(/'208'[\s\S]*events_copy_band_stage[\s\S]*band_stage_update/);
    // Its hospitality text is admin-only: its own table and SELECT policy, never a band_stage column.
    expect(checkSql).toMatch(/'208'[\s\S]*to_regclass\('public\.band_stage_terms'\) IS NOT NULL[\s\S]*band_stage_terms_select/);
    expect(checkSql).toMatch(/NOT EXISTS \(SELECT 1 FROM col WHERE t = 'band_stage' AND c = 'terms'\)/);
    // 209 (R7): monitor mixes on the gig and on the band rider, proven by its columns and by the bodies it re-creates.
    expect(checkSql).toMatch(/\('209', EXISTS \(SELECT 1 FROM col WHERE t = 'event_stage' AND c = 'monitor_mixes'\)/);
    expect(checkSql).toMatch(/\('209', 'bw_rider_view', '''monitor_mixes'', s\.monitor_mixes,'\)/);
    expect(checkSql).toMatch(/\('209', 'bw_trg_event_copy_band_stage', /);
    // 212 (F6, #435): the payment days on events, the trigger that keeps them and the overview function.
    expect(checkSql).toMatch(/\('212', EXISTS \(SELECT 1 FROM col WHERE t = 'events' AND c = 'paid_on'\)/);
    expect(checkSql).toMatch(/'212'[\s\S]*bw_money_overview[\s\S]*bw_event_payment_days/);
    // 213 (F7, #437): the W-9 flag table, admin-only behind RLS, and the function that writes it.
    expect(checkSql).toMatch(/\('213', to_regclass\('public\.band_payee_tax'\) IS NOT NULL/);
    expect(checkSql).toMatch(/'213'[\s\S]*band_payee_tax_admin_select[\s\S]*bw_set_w9_on_file/);
    // 212: fixed after review, so its earlier versions must read as not in: a line of the final bw_event_payment_days.
    expect(markers.some((k) => k.m === '212' && k.fn === 'bw_event_payment_days')).toBe(true);
    // 212's overview reads undated payments on the admin's day (bw_money_day), fixed after review too.
    expect(markers.some((k) => k.m === '212' && k.fn === 'bw_money_overview')).toBe(true);
    // 213: fixed after review, so its earlier versions must read as not in: a line of the final bw_set_w9_on_file.
    expect(markers.some((k) => k.m === '213' && k.fn === 'bw_set_w9_on_file')).toBe(true);
    // 240 (payments F1 + F2): the price-to-sku function, and a line of its bw_billing_apply.
    expect(checkSql).toMatch(/\('240', EXISTS \(SELECT 1 FROM fn WHERE n = 'bw_billing_sku_for_price'\)/);
    expect(markers.some((k) => k.m === '240' && k.fn === 'bw_billing_apply')).toBe(true);
    // 242 (payments F11 + F16 + R8): the contract check, and the lock in both of 217's send guards.
    expect(checkSql).toMatch(/\('242', EXISTS \(SELECT 1 FROM fn WHERE n = 'bw_contract_send_check'\)/);
    expect(markers.some((k) => k.m === '242' && k.fn === 'bw_trg_plan_contracts')).toBe(true);
    expect(markers.some((k) => k.m === '242' && k.fn === 'bw_quote_link_mark_sent')).toBe(true);
    // 235 (offline A9): its marker function and a line of the song trigger.
    expect(checkSql).toMatch(/\('235', EXISTS \(SELECT 1 FROM fn WHERE n = 'bw_live_pack_mark_stale'\)/);
    expect(markers.some((k) => k.m === '235' && k.fn === 'bw_trg_live_pack_stale_song')).toBe(true);
    // 241 (payments R7 + F7 + F10 + R6): the reconcile job, a line of its writer and of its resolver.
    expect(checkSql).toMatch(/\('241', EXISTS \(SELECT 1 FROM fn WHERE n = 'bw_billing_reconcile'\)/);
    expect(markers.some((k) => k.m === '241' && k.fn === 'bw_billing_apply')).toBe(true);
    expect(markers.some((k) => k.m === '241' && k.fn === 'bw_band_effective_plan')).toBe(true);
    // 243 (payments F3 + F4 + F13 + F8/F9): a line of its writer, and its proof reads the body.
    expect(markers.some((k) => k.m === '243' && k.fn === 'bw_billing_apply')).toBe(true);
    expect(checkSql).toMatch(/\('243', EXISTS \(SELECT 1 FROM body WHERE n = 'bw_billing_apply' AND strpos\(src, 'transfer_from'\) > 0\)/);
    // 244 (payments F5 + F6 + F14 + F15 + F12): the attach helper, and a line of each function it re-creates.
    expect(checkSql).toMatch(/\('244', EXISTS \(SELECT 1 FROM fn WHERE n = 'bw_billing_attach_waiting'\)/);
    for (const fn of ['bw_billing_apply', 'bw_billing_reconcile', 'bw_checkout_offer']) expect(markers.some((k) => k.m === '244' && k.fn === fn)).toBe(true);
    // 245 (point 8): the option helper, and a line of its respond.
    expect(checkSql).toMatch(/\('245', EXISTS \(SELECT 1 FROM fn WHERE n = 'bw_quote_snapshot_choosable'\)/);
    expect(markers.some((k) => k.m === '245' && k.fn === 'bw_quote_link_respond')).toBe(true);
    // 246 (quote list 12-15, point 2): the RPC and the table, and a line of the trigger and of the RPC.
    expect(checkSql).toMatch(/\('246', EXISTS \(SELECT 1 FROM fn WHERE n = 'bw_my_quote_reminders'\)/);
    for (const fn of ['bw_trg_quote_accepted_notify', 'bw_my_quote_reminders']) expect(markers.some((k) => k.m === '246' && k.fn === fn)).toBe(true);
    // 247 (ux-gigs 12-15): no function, its two columns on events.
    expect(checkSql).toMatch(/\('247', EXISTS \(SELECT 1 FROM col WHERE t = 'events' AND c = 'estimated_guests'\)/);
    // 307 (owner, Dec 22): no function, its column on events with its check.
    expect(checkSql).toMatch(/\('307', EXISTS \(SELECT 1 FROM col WHERE t = 'events' AND c = 'not_needed'\)/);
    expect(checkSql).toMatch(/conname = 'events_not_needed_check'/);
    // 310 (owner, Dec 22): the packed gear, its table and the function that writes it.
    expect(checkSql).toMatch(/\('310', to_regprocedure\('public\.bw_gear_packed\(uuid\)'\) IS NOT NULL/);
    expect(checkSql).toMatch(/to_regclass\('public\.event_gear_packed'\)/);
    // 311 (Dec 23): the App Store review window, a line of each function it re-creates; its helpers closed to the app.
    for (const fn of ['bw_checkout_offer', 'bw_band_entitlements', 'bw_billing_apply', 'bw_bandleader_sync', 'bw_bandleader_offer'])
      expect(markers.some((k) => k.m === '311' && k.fn === fn)).toBe(true);
    expect(checkSql).toMatch(/\('public\.bw_ios_review_payer\(uuid\)'\), \('public\.bw_billing_sandbox_bands\(uuid\)'\)\) AS h\(sig\)/);
    // 312 (Dec 23): a hidden Apple address is never a name.
    expect(markers.some((k) => k.m === '312' && k.fn === 'bw_display_name')).toBe(true);
    // 313 (Dec 23): Pro free for early accounts, a line of each function it re-creates; its trigger, reason and closed helpers.
    for (const fn of ['bw_band_entitlements', 'bw_founding_grant', 'bw_founder_status', 'bw_plan_ending_notices'])
      expect(markers.some((k) => k.m === '313' && k.fn === fn)).toBe(true);
    expect(checkSql).toMatch(/\('313', EXISTS \(SELECT 1 FROM pg_trigger t[^\n]*'bw_early_months_new_band'/);
    // And its rules, written by hand: forgotten, their own row reads as not in. No band's id in the repository.
    expect(checkSql).toMatch(/\('313 rules', EXISTS \(SELECT 1 FROM public\.plan_settings s WHERE s\.key = 'founding_rules'/);
    expect(checklist).toMatch(/Right after 313, by hand[\s\S]*'launch_date', '2027-01-01', 'window_months', 3, 'free_months', 'all'/);
    expect(checklist.slice(checklist.indexOf('Right after 313, by hand'), checklist.indexOf('every row is `true` but 177'))).not.toMatch(/[0-9a-f]{8}-[0-9a-f]{4}/);
    // 314 (Dec 23, App Store 1.2): its tables closed to users, and its line of 309's count.
    expect(checkSql).toMatch(/\('314', to_regprocedure\('public\.bw_my_blocks\(\)'\) IS NOT NULL/);
    expect(markers.some((k) => k.m === '314' && k.fn === 'bw_icon_unread')).toBe(true);
    // 315 (Dec 23): a subscription bought again after it ended, a line of the billing writer.
    expect(markers.some((k) => k.m === '315' && k.fn === 'bw_billing_apply')).toBe(true);
    // 248 (owner L2): the busy days table, and a line of its final free slots.
    expect(checkSql).toMatch(/\('248', EXISTS \(SELECT 1 FROM col WHERE t = 'member_busy_days'/);
    expect(markers.some((k) => k.m === '248' && k.fn === 'bw_band_free_slots')).toBe(true);
    // 250 (gig residencies): the create RPC, events.series_id, and a line of the create and update RPCs.
    expect(checkSql).toMatch(/\('250', EXISTS \(SELECT 1 FROM fn WHERE n = 'bw_create_gig_series'\)/);
    for (const fn of ['bw_create_gig_series', 'bw_update_gig_series']) expect(markers.some((k) => k.m === '250' && k.fn === fn)).toBe(true);
    // 253 (audit 12-15 D-13 D-16 D-17): the RPC and the column, and a line of the reply and of the extras reader.
    expect(checkSql).toMatch(/\('253', EXISTS \(SELECT 1 FROM fn WHERE n = 'bw_event_booked_subs'\)/);
    for (const fn of ['bw_deputy_request_reply', 'bw_deputy_request_extras']) expect(markers.some((k) => k.m === '253' && k.fn === fn)).toBe(true);
    // 254 (UX audit 12-15, D-3 D-4 D-9 E-1): the hand-over RPC and the notes table, a line of the flag and of 161's admins guard.
    expect(checkSql).toMatch(/\('254', EXISTS \(SELECT 1 FROM fn WHERE n = 'bw_hand_over_admin'\)/);
    for (const fn of ['bw_flag_payout', 'bw_trg_plan_admins']) expect(markers.some((k) => k.m === '254' && k.fn === fn)).toBe(true);
    // 255 (audit 12-15 D-20): the table and a line of its rename trigger.
    expect(checkSql).toMatch(/\('255', EXISTS \(SELECT 1 FROM fn WHERE n = 'bw_trg_touch_band_file'\)/);
    expect(markers.some((k) => k.m === '255' && k.fn === 'bw_trg_touch_band_file')).toBe(true);
    // 257 (audit 12-15 C-5): a line of the stage manager trigger.
    expect(checkSql).toMatch(/\('257', EXISTS \(SELECT 1 FROM fn WHERE n = 'bw_trg_stage_manager_notify'\)/);
    expect(markers.some((k) => k.m === '257' && k.fn === 'bw_trg_stage_manager_notify')).toBe(true);
    // 258 (owner 12-16): a line of the trigger that asks the lineup again.
    expect(checkSql).toMatch(/\('258', EXISTS \(SELECT 1 FROM fn WHERE n = 'bw_trg_event_reask'\)/);
    expect(markers.some((k) => k.m === '258' && k.fn === 'bw_reask_lineup')).toBe(true);
    // 262 (Codex audit 12-17, 01 #7): 254's payout notices skip the translator, read from the trigger's WHEN.
    expect(checkSql).toMatch(/\('262', EXISTS \(SELECT 1 FROM pg_trigger tg WHERE tg\.tgname = 'bw_notifications_server_text'/);
    // 259 (audit 12-17): the band's today, and a residency's nights for active members only.
    expect(checkSql).toMatch(/\('259', EXISTS \(SELECT 1 FROM body WHERE n = 'bw_trg_event_reask_moved'/);
    expect(markers.some((k) => k.m === '259' && k.fn === 'bw_trg_event_reask')).toBe(true);
    expect(markers.some((k) => k.m === '259' && k.fn === 'bw_series_add_nights')).toBe(true);
    // 260 (audit 12-17): the requests table, the request id in both RPCs, and one signature each.
    expect(checkSql).toMatch(/\('260', to_regclass\('public\.gig_series_requests'\) IS NOT NULL/);
    expect(checkSql).toMatch(/proname IN \('bw_create_gig_series', 'bw_extend_gig_series'\)\) = 2/);
    for (const fn of ['bw_create_gig_series', 'bw_extend_gig_series']) expect(markers.some((k) => k.m === '260' && k.fn === fn)).toBe(true);
    // 261 (Codex audit 12-17): function bodies only, a line of each of the four.
    expect(checkSql).toMatch(/\('261', EXISTS \(SELECT 1 FROM body WHERE n = 'bw_close_unconfirmed_payout' AND strpos\(src, 'BW223'\) > 0\)/);
    for (const fn of ['bw_quote_link_respond', 'bw_close_unconfirmed_payout', 'bw_quote_confirm_gig', 'bw_band_free_slots', 'bw_trg_event_band_currency']) expect(markers.some((k) => k.m === '261' && k.fn === fn)).toBe(true);
    expect(checkSql).toMatch(/tg\.tgname = 'bw_event_band_currency' AND tg\.tgrelid = to_regclass\('public\.events'\)/);
    // 263 (Codex delta 12-17): a line of each residency function it re-creates or adds, and its trigger.
    for (const fn of ['bw_series_notify', 'bw_update_gig_series', 'bw_answer_gig_series', 'bw_answer_gig_series_invite', 'bw_series_answer', 'bw_end_gig_series', 'bw_end_gig_series_preview', 'bw_extend_gig_series', 'bw_trg_event_series_band', 'bw_gig_series_defaults', 'bw_extend_gig_series_from', 'bw_series_labels', 'bw_series_defaults_text', 'bw_series_end_plan_key']) expect(markers.some((k) => k.m === '263' && k.fn === fn)).toBe(true);
    expect(checkSql).toMatch(/tg\.tgname = 'bw_event_series_band' AND tg\.tgrelid = to_regclass\('public\.events'\)/);
    // 268 (final audit 12-18 #10): 246's reminder RPC re-created, its trigger on events, after 246.
    // Re-audit #7: and the insert trigger that keeps a new quote (a duplicate too) from starting retired.
    for (const fn of ['bw_my_quote_reminders', 'bw_trg_quote_gig_retired', 'bw_trg_quote_new_not_retired']) expect(markers.some((k) => k.m === '268' && k.fn === fn)).toBe(true);
    expect(checkSql).toMatch(/tgname = 'bw_quote_new_not_retired' AND tg\.tgrelid = to_regclass\('public\.quotes'\)/);
    expect(checkSql).toMatch(/tg\.tgname = 'bw_quote_gig_retired' AND tg\.tgrelid = to_regclass\('public\.events'\)/);
    // 269 (final total audit 12-18 #9): 265's answer RPC re-created, a cancelled event answers cancelled.
    expect(markers.some((k) => k.m === '269' && k.fn === 'bw_answer_own_invite')).toBe(true);
    expect(checkSql).toMatch(/\('269', EXISTS \(SELECT 1 FROM body WHERE n = 'bw_answer_own_invite' AND strpos\(src, 'final total audit 12-18 #9'\) > 0\)/);
    // 270 (urgent 12-20 #296): a deleted sub frees their spots; only a sub who exists holds one.
    for (const fn of ['bw_deputy_request_reply', 'bw_trg_deputy_deleted_free_spots']) expect(markers.some((k) => k.m === '270' && k.fn === fn)).toBe(true);
    expect(checkSql).toMatch(/tg\.tgname = 'bw_band_deputy_delete_free_spots' AND tg\.tgrelid = to_regclass\('public\.band_deputies'\)/);
    // 271 (urgent 12-20 #294): 185's lineup save re-created, a band member stored once.
    expect(markers.some((k) => k.m === '271' && k.fn === 'bw_quote_save_musicians')).toBe(true);
    // 280 (12-20 #174): a line of each function it re-creates, and its helpers.
    for (const fn of ['bw_checkout_offer', 'bw_billing_apply', 'bw_billing_attach_waiting', 'bw_bandleader_sync', 'bw_billing_reconcile', 'bw_bandleader_offer'])
      expect(markers.some((k) => k.m === '280' && k.fn === fn)).toBe(true);
    expect(checkSql).toMatch(/\('280', EXISTS \(SELECT 1 FROM fn WHERE n = 'bw_founding_window_open'\)/);
    // Review 12-21: its SECURITY DEFINER helpers stay closed to signed-in and anonymous users.
    expect(checkSql).toMatch(/\('public\.bw_founding_sole_admin\(uuid,uuid\)'\)\) AS h\(sig\), \(VALUES \('anon'\), \('authenticated'\)\) AS r\(role\)/);
    expect(checkSql).toMatch(/\('271', EXISTS \(SELECT 1 FROM body WHERE n = 'bw_quote_save_musicians' AND strpos\(src, 'urgent 12-20 #294'\) > 0\)/);
    // 273 (urgent 12-20 #73): 090's text trigger re-created, an invite with no start time gives the day only.
    expect(markers.some((k) => k.m === '273' && k.fn === 'bw_trg_app_notification_text')).toBe(true);
    expect(checkSql).toMatch(/\('273', EXISTS \(SELECT 1 FROM body WHERE n = 'bw_trg_app_notification_text' AND strpos\(src, 'urgent 12-20 #73'\) > 0\)/);
    // 288 (Dec 20 feedback 72, 104): the same trigger says "(time TBD)"; rehearsal_polls.carry for the poll's tasks and repeat.
    expect(markers.some((k) => k.m === '288' && k.fn === 'bw_trg_app_notification_text')).toBe(true);
    expect(checkSql).toMatch(/\('288', EXISTS \(SELECT 1 FROM body WHERE n = 'bw_trg_app_notification_text' AND strpos\(src, 'v_tbd := CASE v_lang'\) > 0\)/);
    expect(checkSql).toMatch(/c\.table_name = 'rehearsal_polls'\s+AND c\.column_name = 'carry'/);
    // 289 (Dec 20 feedback #103): a residency answer saved only for the nights as the member saw them.
    expect(markers.some((k) => k.m === '289' && k.fn === 'bw_answer_gig_series_seen')).toBe(true);
    expect(checkSql).toMatch(/\('289', EXISTS \(SELECT 1 FROM body WHERE n = 'bw_answer_gig_series_seen' AND strpos\(src, 'Dec 20 feedback #103'\) > 0\)/);
    // 281 (12-20 #176): the member's undo of their own "Received", signed-in users only.
    expect(markers.some((k) => k.m === '281' && k.fn === 'bw_undo_payout_received')).toBe(true);
    expect(checkSql).toMatch(/\('281', EXISTS \(SELECT 1 FROM body WHERE n = 'bw_undo_payout_received' AND strpos\(src, '12-20 #176'\) > 0\)/);
    // 294 (12-20 #142 #144 #161): a line of each function it re-creates or adds, and its trigger.
    for (const fn of ['bw_trg_quote_accepted_notify', 'bw_my_quote_reminders', 'bw_trg_quote_gig_confirmed_notify', 'bw_quote_mark_outcome', 'bw_quote_outcome_undo', 'bw_event_revert_to_quote'])
      expect(markers.some((k) => k.m === '294' && k.fn === fn), fn).toBe(true);
    expect(checkSql).toMatch(/\('294', EXISTS \(SELECT 1 FROM body WHERE n = 'bw_quote_mark_outcome' AND strpos\(src, '12-20 #142 #144'\) > 0\)/);
    // 295 (12-20 #139): an email that did not go out takes back its send, signed-in users only.
    expect(markers.some((k) => k.m === '295' && k.fn === 'bw_quote_link_send_failed')).toBe(true);
    expect(checkSql).toMatch(/\('295', EXISTS \(SELECT 1 FROM body WHERE n = 'bw_quote_link_send_failed' AND strpos\(src, '12-20 #139'\) > 0\)/);
    expect(checkSql).toMatch(/NOT has_function_privilege\('anon', to_regprocedure\('public\.bw_undo_payout_received\(uuid\)'\), 'EXECUTE'\)/);
    // 284 (Dec 20 feedback case 55): Copy to my bands, a new function granted to authenticated.
    expect(markers.some((k) => k.m === '284' && k.fn === 'bw_copy_song_to_band')).toBe(true);
    expect(checkSql).toMatch(/\('284', EXISTS \(SELECT 1 FROM body WHERE n = 'bw_copy_song_to_band' AND strpos\(src, 'Copy to my bands \(case 55\)'\) > 0\)/);
    // 304 (audit of #725, M5): a suggestion never accepted over changes the admin hasn't seen; 267 stays the reviewer.
    expect(markers.some((k) => k.m === '304' && k.fn === 'bw_review_song_suggestion_seen')).toBe(true);
    expect(orderDoc).toMatch(/\*\*267 → 304\*\*, \*\*hard\*\*/);
    // 285 (12-20 feedback #251): who saved a song last, written by its trigger.
    expect(markers.some((k) => k.m === '285' && k.fn === 'bw_trg_song_updated_by')).toBe(true);
    expect(checkSql).toMatch(/tg\.tgname = 'bw_song_updated_by' AND tg\.tgrelid = to_regclass\('public\.songs'\)/);
    // 299 (feedback 12-20 #223, #225): files in the chat; the message trigger checks a file against its stored object.
    expect(markers.some((k) => k.m === '299' && k.fn === 'bw_trg_message_file')).toBe(true);
    expect(checkSql).toMatch(/b\.id = 'chat-files' AND NOT b\.public AND b\.file_size_limit = 26214400/);
    for (const fn of ['bw_chat_files_orphans', 'bw_chat_files_cleanup_dispatch']) expect(markers.some((k) => k.m === '299' && k.fn === fn)).toBe(true);
    // 297 (12-20 review M3 and M1): its column and grant, and a line of each new contract-link function.
    for (const fn of ['bw_contract_share_link', 'bw_contract_view', 'bw_contract_email_begin', 'bw_contract_email_release', 'bw_contract_email_done', 'bw_plan_guard_core', 'bw_trg_contract_server_cols']) {
      expect(markers.some((k) => k.m === '297' && k.fn === fn), fn).toBe(true);
    }
    // Review 4 M1 and L1: begin counts first sends in flight; done answers a reason (jsonb), not a bare boolean.
    expect(markers.some((k) => k.m === '297' && k.fn === 'bw_contract_email_begin' && k.txt.includes('1 + v_inflight'))).toBe(true);
    expect(markers.some((k) => k.m === '297' && k.fn === 'bw_contract_email_done' && k.txt.includes("'plan_limit'"))).toBe(true);
    // Review 2 H1: the contract email's limits live in the database, for the service role only; emailed_at is the server's.
    expect(checkSql).toMatch(/AND EXISTS \(SELECT 1 FROM pg_trigger WHERE tgname = 'bw_contract_server_cols'/);
    expect(checkSql).toMatch(/has_function_privilege\('service_role', to_regprocedure\('public\.bw_contract_email_begin\(uuid,uuid\)'\), 'EXECUTE'\)/);
    expect(checkSql).toMatch(/NOT has_function_privilege\('authenticated', to_regprocedure\('public\.bw_contract_email_begin\(uuid,uuid\)'\), 'EXECUTE'\)/);
    expect(checkSql).toMatch(/NOT has_table_privilege\('authenticated', 'public\.contract_email_daily', 'SELECT'\)/);
    // Review 3: the person's daily cap table, and the plan check the service role can reach (internal, no grants).
    expect(checkSql).toMatch(/NOT has_table_privilege\('authenticated', 'public\.contract_email_user_daily', 'SELECT'\)/);
    for (const role of ['authenticated', 'anon', 'service_role']) {
      expect(checkSql, role).toMatch(new RegExp(`NOT has_function_privilege\\('${role}', to_regprocedure\\('public\\.bw_plan_guard_core\\(uuid,text,integer\\)'\\), 'EXECUTE'\\)`));
    }
    expect(checkSql).toMatch(/\('297', EXISTS \(SELECT 1 FROM col WHERE t = 'contracts' AND c = 'gig_date_kept'\)/);
    expect(checkSql).toMatch(/has_function_privilege\('anon', to_regprocedure\('public\.bw_contract_view\(text,boolean\)'\), 'EXECUTE'\)/);
    expect(checkSql).toMatch(/NOT has_function_privilege\('anon', to_regprocedure\('public\.bw_contract_share_link\(uuid\)'\), 'EXECUTE'\)/);
    expect(checkSql).toMatch(/has_column_privilege\('authenticated', 'public\.contracts', 'gig_date_kept', 'UPDATE'\)/);
    // 282 (12-20 #118(b)): fees are saved only over the ones the sheet loaded, signed-in users only, its table closed to them.
    expect(markers.some((k) => k.m === '282' && k.fn === 'bw_save_event_fees')).toBe(true);
    expect(checkSql).toMatch(/\('282', EXISTS \(SELECT 1 FROM body WHERE n = 'bw_save_event_fees' AND strpos\(src, '12-20 #118\(b\)'\) > 0\)/);
    expect(checkSql).toMatch(/has_function_privilege\('authenticated', to_regprocedure\('public\.bw_save_event_fees\(uuid,uuid,jsonb\)'\), 'EXECUTE'\)/);
    expect(checkSql).toMatch(/NOT has_table_privilege\('authenticated', to_regclass\('public\.event_fee_saves'\), 'SELECT, INSERT, UPDATE, DELETE'\)/);
    // 292 (block 5 H2): lineup spots; 178's request open re-created, a sub's yes keeps its fee.
    for (const fn of ['bw_deputy_request_open', 'bw_deputy_request_move', 'bw_trg_band_member_left_spots', 'bw_trg_deputy_withdrawn_email', 'bw_sub_email_gate', 'bw_sub_email_claim', 'bw_sub_email_flush', 'bw_sub_email_results', 'bw_sub_email_stop', 'bw_sub_email_text', 'bw_sub_email_withdrawn', 'bw_trg_event_off_sub_email', 'bw_deputy_request_reply', 'bw_trg_deputy_answer_guard', 'bw_trg_deputy_deleted_free_spots', 'bw_sub_email_moot', 'bw_sub_email_unsent']) expect(markers.some((k) => k.m === '292' && k.fn === fn)).toBe(true);
    expect(checkSql).toMatch(/tg\.tgname = 'bw_band_member_left_spots' AND tg\.tgrelid = to_regclass\('public\.band_members'\)/);
    expect(checkSql).toMatch(/tg\.tgname = 'bw_event_deleted_sub_email' AND tg\.tgrelid = to_regclass\('public\.events'\)/);
    expect(checkSql).toMatch(/FROM cron\.job j WHERE j\.jobname = 'bw-sub-email-flush'/);
    // 298 and 301 (b8 12-20): every change told once; the day before, a poll's end, new band files.
    for (const fn of ['bw_trg_notification_merge', 'bw_sub_email_enqueue', 'bw_trg_event_details_notice']) expect(markers.some((k) => k.m === '298' && k.fn === fn)).toBe(true);
    for (const fn of ['bw_event_reminder_sweep', 'bw_trg_poll_gone', 'bw_trg_band_file_added']) expect(markers.some((k) => k.m === '301' && k.fn === fn)).toBe(true);
    expect(checkSql).toMatch(/tg\.tgname = 'bw_notifications_0_merge' AND tg\.tgrelid = to_regclass\('public\.notifications'\)/);
    expect(checkSql).toMatch(/tg\.tgname = 'bw_band_files_added_notify' AND tg\.tgrelid = to_regclass\('public\.band_files'\)/);
    expect(checkSql).toMatch(/strpos\(pg_get_expr\(pl\.polqual, pl\.polrelid\), 'sub_not_emailed'\) > 0/);
    // 302 (follow-up of 12-20 #118): a deposit given back comes off a cancelled gig.
    expect(markers.some((k) => k.m === '302' && k.fn === 'bw_quote_deposit_received')).toBe(true);
    expect(checkSql).toMatch(/\('302', EXISTS \(SELECT 1 FROM body WHERE n = 'bw_quote_deposit_received' AND strpos\(src, '12-20 #118 \(302\)'\) > 0\)/);
    expect(markers.some((k) => k.m === '305' && k.fn === 'bw_trg_event_stays_cancelled')).toBe(true);
    expect(checkSql).toMatch(/tg\.tgname = 'bw_event_0000_stays_cancelled' AND tg\.tgrelid = to_regclass\('public\.events'\)/);
    // Final audit: S1 (306 and 291), S2 (291), S5 (297).
    for (const [m, fn, txt] of [['306', 'bw_guard_rehearsal_task_update', 'NEW.event_id'], ['291', 'bw_guard_task_people', 'NEW.event_id'], ['291', 'bw_deputy_request_rehearsal', 's.band_id = v_ev.band_id'], ['298', 'bw_deputy_request_extras', 's.band_id = v_row.band_id'], ['297', 'bw_contract_view', 'view_token_email <>'], ['297', 'bw_contract_share_link', 'v_emailed <> v_email']])
      expect(markers.some((k) => k.m === m && k.fn === fn && k.txt.includes(txt)), `${m} ${fn}`).toBe(true);
    // 290 (Dec 20 feedback #74, #75): 178's event trigger and 298's subs trigger re-created.
    // Audit of #760: put back on another day, everyone is asked again.
    for (const fn of ['bw_trg_event_changed', 'bw_trg_deputy_gig_changed', 'bw_event_over', 'bw_trg_event_back_on']) expect(markers.some((k) => k.m === '290' && k.fn === fn)).toBe(true);
    expect(checkSql).toMatch(/tg\.tgname = 'bw_event_00_back_on' AND tg\.tgrelid = to_regclass\('public\.events'\)/);
    expect(checkSql).toMatch(/\('290', EXISTS \(SELECT 1 FROM body WHERE n = 'bw_trg_event_changed' AND strpos\(src, 'Dec 20 feedback #74'\) > 0\)/);
    // 263 round 3, 4: end early takes the confirmed plan; its two-argument signature is gone.
    expect(checkSql).toMatch(/to_regprocedure\('public\.bw_end_gig_series\(uuid, date, text\)'\) IS NOT NULL/);
    // 264 (Codex delta 12-17): five function bodies, the read policy and 262's trigger re-created.
    for (const fn of ['bw_quote_link_respond', 'bw_event_booked_subs', 'bw_trg_payout_sent', 'bw_trg_payout_received', 'bw_flag_payout', 'bw_payout_note_money', 'bw_event_confirm_as_gig', 'bw_event_unconfirm_gig', 'bw_trg_join_requests_follow_invite', 'bw_decide_join_request', 'bw_email_invite_sweep']) expect(markers.some((k) => k.m === '264' && k.fn === fn)).toBe(true);
    expect(checkSql).toMatch(/\('264', EXISTS \(SELECT 1 FROM pg_policy pl WHERE pl\.polname = 'notifications_select_own'/);
    // Rev 2: the notifications UPDATE grant and quotes.vat_rate's scale are proven from the catalog.
    expect(checkSql).toMatch(/NOT has_column_privilege\('authenticated', 'public\.notifications', 'data', 'UPDATE'\)/);
    expect(checkSql).toMatch(/c\.column_name = 'vat_rate' AND c\.numeric_scale = 3/);
    // Round 3: the deposit's two decimals, the open-choice refusal, the delete trigger.
    expect(checkSql).toMatch(/c\.column_name = 'deposit_percentage' AND c\.numeric_scale >= 2/);
    expect(checkSql).toMatch(/n = 'bw_event_confirm_as_gig' AND strpos\(src, 'BWQ10'\) > 0/);
    expect(checkSql).toMatch(/tg\.tgname = 'band_invitations_join_requests_gone'/);
    // Round 4: a booked gig's price, and the follow trigger's columns.
    expect(checkSql).toMatch(/strpos\(src, 'This date is already booked at other terms'\) > 0/);
    expect(checkSql).toMatch(/strpos\(pg_get_triggerdef\(tg\.oid\), 'expiry_notified_at'\) > 0/);
    // Run-4: the option's rates against the quote's, and the Undo in one step (signed-in users only).
    expect(checkSql).toMatch(/strpos\(src, 'round\(q\.deposit_percentage, 2\)'\) > 0/);
    expect(checkSql).toMatch(/NOT has_function_privilege\('anon', to_regprocedure\('public\.bw_event_unconfirm_gig\(uuid,jsonb\)'\), 'EXECUTE'\)/);
    // r7: the checked balance publish (new, signed-in users only) and the confirm's undo record.
    expect(checkSql).toMatch(/to_regprocedure\('public\.bw_quote_balance_publish_checked\(uuid,jsonb,jsonb,jsonb\)'\) IS NOT NULL/);
    expect(checkSql).toMatch(/n = 'bw_event_confirm_as_gig' AND strpos\(src, '''undo'''\) > 0/);
    expect(markers.some((k) => k.m === '264' && k.fn === 'bw_quote_balance_publish_checked')).toBe(true);
    // r8: the send recorded in the same transaction.
    expect(checkSql).toMatch(/n = 'bw_quote_balance_publish_checked' AND strpos\(src, 'public\.bw_quote_balance_mark_sent\('\) > 0/);
    // r9: the gig's fee only on the basis the sheet picked; every acceptance without a choice against the quote.
    expect(checkSql).toMatch(/n = 'bw_quote_balance_publish_checked' AND strpos\(src, 'p_expect ->> ''basis'''\) > 0/);
    expect(checkSql).toMatch(/n = 'bw_quote_link_respond' AND strpos\(src, 'Codex r9 #2'\) > 0/);
    // r10: a page with no total (or, taxed, no rate) is behind.
    expect(checkSql).toMatch(/n = 'bw_quote_link_respond' AND strpos\(src, 'Codex r10 #2'\) > 0/);
    expect(checkSql).toMatch(/n = 'bw_quote_link_respond' AND strpos\(src, 'Codex r10 #3'\) > 0/);
    expect(orderDoc).toMatch(/and `bw_event_unconfirm_gig`/);
    expect(orderDoc).toMatch(/264 goes before the web build that calls `bw_event_confirm_as_gig`/);
    // 266 (final audit #1): 264's respond with the page's date and times checked against the quote.
    expect(markers.some((k) => k.m === '266' && k.fn === 'bw_quote_link_respond')).toBe(true);
    expect(checkSql).toMatch(/\('266', EXISTS \(SELECT 1 FROM body WHERE n = 'bw_quote_link_respond' AND strpos\(src, 'final audit #1'\) > 0\)/);
    // Re-audit #1 (round 3): and stale while the quote's gig disagrees with it.
    expect(checkSql).toMatch(/strpos\(src, 'coalesce\(e\.event_date, e\.date\) <> q\.event_date'\) > 0/);
    expect(orderDoc).toMatch(/\*\*264 → 266\*\*, \*\*hard\*\*/);
  });

});

// ── Codex round (review #278, 11-22) ────────────────────────────────────────
const MIGRATIONS = 'supabase/migrations';
const migrationFile = (n: string) => fs.readdirSync(`${process.cwd()}/${MIGRATIONS}`).find((f) => f.startsWith(`${n}_`));
const noComments = (sql: string) => sql.split('\n').filter((l) => !/^\s*--/.test(l)).join('\n');
/** Body of the last CREATE [OR REPLACE] FUNCTION public.<fn>(...) in a migration file, or null. */
const fnBody = (sql: string, fn: string) => {
  const re = new RegExp(`CREATE\\s+(?:OR\\s+REPLACE\\s+)?FUNCTION\\s+(?:public\\.)?${fn}\\s*\\([\\s\\S]*?\\)\\s*RETURNS[\\s\\S]*?AS\\s+(\\$\\w*\\$)([\\s\\S]*?)\\1`, 'gi');
  let body: string | null = null;
  for (const m of noComments(sql).matchAll(re)) body = m[2];
  return body;
};
/** The same body with its comments: what pg_get_functiondef shows, so where markers are looked for (B5). */
const markerBody = (sql: string, fn: string) => {
  const re = new RegExp(`CREATE\\s+(?:OR\\s+REPLACE\\s+)?FUNCTION\\s+(?:public\\.)?${fn}\\s*\\([\\s\\S]*?\\)\\s*RETURNS[\\s\\S]*?AS\\s+(\\$\\w*\\$)([\\s\\S]*?)\\1`, 'gi');
  let body: string | null = null;
  for (const m of sql.matchAll(re)) body = m[2];
  return body;
};
/** What a migration leaves in a function, to look for a marker: its body, or, when it changes a line of the live one (patched), the file that writes that line. */
const writes = (sql: string, fn: string) => markerBody(sql, fn) ?? (definedFns(sql).get(fn)?.how === 'patched' ? sql.split('\n').filter((l) => !/^--/.test(l)).join('\n') : '');
/** What a migration defines, EXECUTE / DO definitions included (scripts/sql-functions.mjs). */
const definedFns = (sql: string) => definedFunctions(sql) as Map<string, { how: string; conditional: boolean }>;
const unquote = (s: string) => s.replace(/''/g, "'");
/** marker(m, fn, txt) rows of release_migrations.sql. */
const markers = [...checkSql.matchAll(/^\s*\('(\d{3})', '(\w+)', '((?:[^']|'')*)'\)/gm)].map((m) => ({ m: m[1], fn: m[2], txt: unquote(m[3]) }));
// The apply order: 173, then 170 + 198 in one transaction, then the rest one at a time.
const releaseOrder = () => sourceParts.flat();

describe('every proof takes a marker from the final body (Codex, review #278)', () => {
  it('each migration with a function is proven by at least one body marker, not by its objects alone', () => {
    // 172: already live. 173 and 170 (frozen on main): one version only, their tables. 177: no function (a bucket flag). 171: its trigger (below). 262: no function, 090's trigger re-created (its WHEN, read with pg_get_triggerdef). 360 and 330 (lines in live bodies, read in their row) and 340 (lines in 188's live body, read in its row), 331, 332, 363 and 364: no function of their own.
    const objectsOnly = new Set(['170', '171', '172', '173', '177', '199', '200', '201', '202', '203', '204', '205', '206', '207', '208', '210', '215', '221', '247', '262', '307', '330', '331', '332', '340', '360', '363', '364']);
    for (const n of releaseOrder().filter((x) => !objectsOnly.has(x))) {
      expect(markers.filter((k) => k.m === n).length, `${n} has a body marker`).toBeGreaterThan(0);
    }
    expect(checkSql).toMatch(/strpos\(/);
  });

  it('every marker is in that function in the migration file as it is now (checked once the file is on main)', () => {
    // 170 is frozen: main's file is the release's (#273 round 8).
    const replacedByOpenPr = new Set<string>();
    for (const k of markers) {
      const f = migrationFile(k.m);
      if (!f || replacedByOpenPr.has(k.m)) continue; // the file is on its own branch until it merges
      // With its comments, as pg_get_functiondef shows it: 184's marker is a
      // comment line (its only change drops an updated_at bump).
      const body = writes(read(`${MIGRATIONS}/${f}`), k.fn) || null;
      expect(body, `${k.m} defines ${k.fn}`).not.toBeNull();
      expect(body ?? '', `${k.m} ${k.fn}: ${k.txt}`).toContain(k.txt);
    }
  });

  it('194 is proven by bw_write_chat_notices and a marker from its final body, not by the index', () => {
    const row = checkSql.split('\n').find((l) => /^\s*\('194', (?!')/.test(l)) ?? '';
    expect(row).not.toMatch(/notifications_chat_message_once/);
    expect(markers.some((k) => k.m === '194' && k.fn === 'bw_write_chat_notices' && /push_claimed_at/.test(k.txt))).toBe(true);
  });

  it('175 is proven by its final dropped_out rule, in a function no later migration redefines', () => {
    const k = markers.find((x) => x.m === '175' && /'dropped_out'/.test(x.txt));
    expect(k).toBeDefined();
    // 178 redefines bw_chat_scope_ok and get_user_chats (redefined_functions.sql), so 175's own body is not the live one there.
    expect(['bw_chat_scope_ok', 'get_user_chats']).not.toContain(k?.fn);
  });

  it('171 is proven by its final trigger (the live pack follows line_timing)', () => {
    const row = checkSql.split('\n').slice(checkSql.split('\n').findIndex((l) => /^\s*\('171', (?!')/.test(l))).slice(0, 4).join(' ');
    expect(row).toMatch(/pg_get_triggerdef/);
    expect(row).toMatch(/bw_live_pack_song/);
    expect(row).toMatch(/line_timing/);
  });

  it('the markers are matched as text (strpos), never with LIKE wildcards', () => {
    expect(checkSql).not.toMatch(/LIKE '%/);
  });
});

/** Re-declared unchanged by a later migration of the release (identical live bodies on the 11-22 heads). */
const SAME_BODY = new Set(['bw_chat_preview', 'bw_js_left']);
const squash = (b: string | null) => (b ?? '').replace(/--[^\n]*/g, '').replace(/\s+/g, ' ').trim();
describe('functions redefined by more than one migration: post-apply check (main, 11-22)', () => {
  const redef = read('supabase/checks/redefined_functions.sql');
  const redefSql = noComments(redef);
  const rows = [...redefSql.matchAll(/^\s*\('(\w+)', '(\d{3})', '([\d, ]+)', '((?:[^']|'')*)'\)/gm)].map((m) => ({
    fn: m[1],
    final: m[2],
    replaces: m[3].split(',').map((x) => x.trim()),
    mark: unquote(m[4]),
  }));

  it('is read only and compares pg_get_functiondef with a marker of the intended final body', () => {
    expect(redefSql).not.toMatch(/\b(INSERT|UPDATE|DELETE|ALTER|CREATE|DROP|GRANT|REVOKE|TRUNCATE)\b/i);
    expect(redefSql).toMatch(/pg_get_functiondef\(p\.oid\)/);
    expect(redefSql).toMatch(/strpos\(/);
    expect(rows.length).toBeGreaterThanOrEqual(12);
  });

  it('matches by name over every overload, never by a signature that may still change (main, 11-22)', () => {
    expect(redefSql).toMatch(/p\.proname = v\.fn/);
    expect(redefSql).toMatch(/bool_and\(/);
    // Outside the markers' text (a marker may quote a signature the body contains).
    const code = redefSql.replace(/'(?:[^']|'')*'/g, "''");
    expect(code).not.toMatch(/to_regprocedure\(/);
    expect(redefSql).not.toMatch(/\('public\.\w+\(/);
  });

  it('bw_chat_scope_ok: 175\'s stamp and its lineup rule (Claude review #278)', () => {
    const marks = rows.filter((r) => r.fn === 'bw_chat_scope_ok').map((r) => r.mark);
    expect(marks).toEqual(expect.arrayContaining(['bw:175-r4', 'bw_is_event_participant']));
    expect(rows.filter((r) => r.fn === 'bw_chat_scope_ok').every((r) => r.final === '175' && r.replaces.includes('178'))).toBe(true);
  });

  it('a definition inside a DO block that returns first counts as conditional (the exception below)', () => {
    const sql = `DO $do$ BEGIN
  IF strpos(pg_get_functiondef('public.bw_x(text)'::regprocedure), 'bw:175-r4') > 0 THEN RETURN; END IF;
  EXECUTE $f$CREATE OR REPLACE FUNCTION public.bw_x(p text) RETURNS boolean LANGUAGE sql AS $b$ SELECT public.bw_is_event_participant() $b$$f$;
END $do$;`;
    expect(definedFns(sql).get('bw_x')?.conditional).toBe(true);
  });

  it('the overlaps of the 11-22 evening heads have rows: 182 over 178, the free slots of 178 kept by 195, two identical copies (fn-redefinitions --check)', () => {
    const final = (fn: string) => rows.find((r) => r.fn === fn)?.final;
    expect(final('bw_deputy_feed')).toBe('182');
    // 291 (audit of #743) re-creates 182's view for a repeating rehearsal.
    // 350 (walk, second round) puts "the time changed" in 291's lines, which stay.
    expect(final('bw_deputy_request_view')).toBe('350');
    // 248's is the final one (178's hold rule plus the busy days, owner L2);
    // 195 redefines it from 095 only when the live body doesn't read
    // skip_dates yet, so after 178 it is skipped (Codex triage, 11-23: the
    // two bodies are NOT the same).
    // 261 (Codex audit 12-17) re-creates 248's with the night before a marked day; 355 adds a line to it (who can't make that one date).
    expect(final('bw_band_free_slots')).toBe('355');
    expect(rows.find((r) => r.fn === 'bw_band_free_slots')?.replaces).toEqual(['178', '195', '248', '261']);
    expect(rows.find((r) => r.fn === 'bw_band_free_slots' && r.final === '261')?.mark).toContain('member_busy_days');
    expect(SAME_BODY.has('bw_band_free_slots')).toBe(false);
    expect(final('bw_chat_preview')).toBe('192');
    expect(final('bw_js_left')).toBe('192');
  });

  it('lists the known groups with the right final migration', () => {
    const final = (fn: string) => rows.find((r) => r.fn === fn)?.final;
    expect(final('bw_withdraw_song_suggestion')).toBe('197');
    expect(final('bw_mark_chat_read')).toBe('180');
    expect(final('bw_mark_chats_delivered')).toBe('180');
    // 178 keeps a live 175 body (its DO block returns), so 175's must be live.
    expect(final('bw_chat_scope_ok')).toBe('175');
    expect(final('get_user_chats')).toBe('178');
    // 342 changes one line of the page's (the deposit an admin said was less); 344 adds one after it (the gig was called off). 352 more (a change asked, who recorded the yes, what was paid besides the deposit; the balance's own line: a balance to ask again isn't on the page).
    for (const [fn, m] of [['bw_quote_link_view', '352'], ['bw_quote_link_message', '187']]) expect(final(fn), fn).toBe(m);
    // 245 (point 8) re-creates 187's respond with the client's option; 261 (Codex audit 12-17) re-creates 245's two; 264 (Codex delta 12-17) 261's;
    // 266 (final audit #1) 264's, with the page's date checked; 342's line is in one of its two forms (its row in release_migrations.sql).
    expect(final('bw_quote_link_respond')).toBe('266');
    expect(checkSql).toMatch(/\('342', EXISTS \(SELECT 1 FROM body WHERE n = 'bw_quote_link_respond' AND strpos\(src, 'PERFORM public\.bw_quote_tell_apart/);
    expect(final('bw_close_unconfirmed_payout')).toBe('261');
    // 264 (Codex r3) re-creates 256's join-request decision (the invitation locked first).
    expect(final('bw_decide_join_request')).toBe('368'); // the band's link: a line on top of 264's
    // Loop r3: 230's invite sweep (live) re-created by 264.
    expect(final('bw_email_invite_sweep')).toBe('264');
    // 339 (a rehearsal that repeats) changes lines of 178's.
    expect(final('bw_live_pack_window_events')).toBe('339');
    // 341 (a notice says the next night) changes a line of each function that writes an event's day.
    for (const fn of ['bw_trg_event_changed', 'bw_deputy_request_reply']) expect(final(fn), fn).toBe('341');
    // 358 changes the English head of the playback notice, which 341 had changed a line of; 369 lets a draft confirmed through.
    expect(final('bw_trg_stage_manager_notify')).toBe('369');
    // 355 ("I can't" on one date) adds its own to the server's words.
    expect(final('bw_trg_server_notification_text')).toBe('355');
    // 301 (b8 12-20 #286 #287) re-creates 178's with the two poll notices pushed; 308 301's with the to-dos.
    // 337 adds the new songs; 351 "Gig confirmed", at the end of the save.
    expect(final('bw_trg_dispatch_push')).toBe('351');
    expect(final('bw_trg_task_assignees_notify')).toBe('308');
    expect(final('bw_stage_key')).toBe('191');
    // 219 (the stage manager of one event) re-creates 191's and 190's.
    expect(final('bw_stage_topic_allowed')).toBe('219');
    expect(final('bw_stage_admin_band')).toBe('219');
    expect(final('bw_stage_set_signer')).toBe('219');
    expect(redefSql).toMatch(/bw_live_pack_song[\s\S]*pg_get_triggerdef/);
  });

  it('each marker is in the final body and in none of the bodies it replaces (files on main)', () => {
    for (const r of rows) {
      const f = migrationFile(r.final);
      if (f) expect(writes(read(`${MIGRATIONS}/${f}`), r.fn), `${r.final} ${r.fn}`).toContain(r.mark);
      for (const old of r.replaces) {
        const o = migrationFile(old);
        if (!o) continue;
        // A DO block that defines it only when the final body isn't live (178
        // keeps 175's bw_chat_scope_ok; its fallback is a copy of 175's, #294)
        // may hold the same text: the live body decides, not the file.
        if (definedFns(read(`${MIGRATIONS}/${o}`)).get(r.fn)?.conditional) continue;
        // A later migration that re-declares the same body (a copy): either one
        // being live is right; the two must then really be the same.
        if (SAME_BODY.has(r.fn)) {
          if (f) expect(squash(fnBody(read(`${MIGRATIONS}/${f}`), r.fn)), `${r.fn}: ${r.final} = ${old}`).toBe(squash(fnBody(read(`${MIGRATIONS}/${o}`), r.fn)));
          continue;
        }
        expect(writes(read(`${MIGRATIONS}/${o}`), r.fn), `${old} ${r.fn}`).not.toContain(r.mark);
      }
    }
  });

  it("no marker is in the body main has today (the last definition before the release)", () => {
    const release = new Set(releaseOrder());
    const before = fs.readdirSync(`${process.cwd()}/${MIGRATIONS}`).filter((f) => /^\d{3}_.*\.sql$/.test(f) && !release.has(f.slice(0, 3)) && f.slice(0, 3) !== '177').sort();
    for (const r of rows) {
      let body: string | null = null;
      for (const f of before) body = markerBody(read(`${MIGRATIONS}/${f}`), r.fn) ?? body;
      if (body) expect(body, `${r.fn}: the marker of ${r.final} is already in main's body`).not.toContain(r.mark);
    }
    // Reads every file before the release once per row: slow on a busy machine.
  }, 60_000);

  it('every function defined by two or more release migrations has a row, final = the last in the apply order', () => {
    const seen = new Map<string, Array<{ n: string; conditional: boolean }>>();
    for (const n of releaseOrder()) {
      const f = migrationFile(n);
      if (!f) continue;
      for (const [fn, d] of definedFns(read(`${MIGRATIONS}/${f}`))) seen.set(fn, [...(seen.get(fn) ?? []), { n, conditional: d.conditional }]);
    }
    for (const [fn, migs] of seen) {
      if (migs.length < 2) continue;
      const r = rows.find((x) => x.fn === fn);
      expect(r, `${fn} (${migs.map((m) => m.n).join(' → ')}) has a row`).toBeDefined();
      // The last definition, unless every later one can be skipped (a live body kept).
      const at = migs.findIndex((m) => m.n === r?.final);
      expect(at, `${fn}: ${r?.final} defines it`).toBeGreaterThanOrEqual(0);
      for (const later of migs.slice(at + 1)) expect(later.conditional, `${fn}: ${later.n} redefines it after ${r?.final} for sure`).toBe(true);
    }
  });

  it('178 keeps a live 175 bw_chat_scope_ok, and that body carries the bw:175-r4 marker 181 looks for (once on main)', () => {
    const f178 = migrationFile('178');
    if (f178) {
      const d = definedFns(read(`${MIGRATIONS}/${f178}`)).get('bw_chat_scope_ok');
      expect(d?.conditional).toBe(true);
    }
    const f175 = migrationFile('175');
    if (f175) expect(read(`${MIGRATIONS}/${f175}`)).toMatch(/-- bw:175-r4/);
    expect(rows.find((r) => r.fn === 'bw_chat_scope_ok')?.mark).toBe('bw:175-r4');
  });

  it('the checklist runs it after the last migration, and every row must be ok', () => {
    expect(applyStep).toMatch(/supabase\/checks\/redefined_functions\.sql/);
    expect(applyStep).toMatch(/every row `ok = true`/);
  });
});

describe('checklist, Codex round (review #278)', () => {
  const candidate = section(/^## 1 · Candidate ready/m, /^## 2 /m);

  it('177 waits for the strict check in its own header (#281): no live link of any status created or shared before :t', () => {
    expect(sunset).toMatch(/177_quotes_bucket_private\.sql/);
    expect(sunset).toMatch(/not revoked, not expired/);
    expect(sunset).toMatch(/every status, drafts included/);
    expect(sunset).toMatch(/created or shared before `:t`/);
  });

  it('a PGlite integration run on main is a prerequisite: every migration in release order, all security suites, green', () => {
    expect(candidate).toMatch(/PGlite integration run on `main`/);
    expect(candidate).toMatch(/every migration of the release, in the apply order/);
    expect(candidate).toMatch(/every `supabase\/tests\/\*\.pglite\.mjs` suite/);
    expect(candidate).toMatch(/Nothing goes to prod until it is green/);
  });

  it('the run is the CI job PGlite suites, green means strict, and is a required check (main, 11-22)', () => {
    expect(candidate).toMatch(/CI job \*\*PGlite suites\*\*/);
    expect(candidate).toMatch(/ends in `\(strict\)`/);
    expect(candidate).toMatch(/\*\*required check\*\* on `main`/);
  });

  it('the release run is integration-chain: one database, 001 → latest, then the release, both checks true (Codex, #278)', () => {
    expect(candidate).toMatch(/supabase\/tests\/integration-chain\.pglite\.mjs/);
    expect(candidate).toMatch(/from `001`/);
    expect(candidate).toMatch(/replay-bridge\.sql/);
    expect(candidate).toMatch(/BW_RELEASE_HEADS/);
    expect(candidate).toMatch(/BW_CHAIN_PICK=1/);
    expect(candidate).not.toMatch(/release_integration|base_schema/);
    expect(existsSync('supabase/tests/integration-chain.pglite.mjs')).toBe(true);
    expect(existsSync('supabase/tests/release_integration.pglite.mjs')).toBe(false);
  });

  it('no local-reset procedure: main\'s files alone don\'t rebuild prod; the replay is the chain runner (Codex MINOR)', () => {
    expect(checklist).not.toMatch(/`supabase db reset` rebuilds/);
    expect(candidate).toMatch(/Don't test the release with `supabase db reset`/);
  });
});

describe('170 + 198: one transaction, so 170 never runs without the switch (Codex round 2, #273)', () => {
  it('the integration run applies them the same way', () => {
    const suite = read('supabase/tests/integration-chain.pglite.mjs');
    expect(suite).toMatch(/oneTransaction\(/);
  });
});

describe('the replay bridge names real files and real text (supabase/tests/fixtures/replay-bridge.sql)', () => {
  const bridge = read('supabase/tests/fixtures/replay-bridge.sql');
  const files = new Set(readdirSync(MIGRATIONS));
  it('every file it orders, skips, patches or prefixes is on the checkout', () => {
    const named = [
      ...(bridge.match(/^-- @order (.+)$/m)?.[1] ?? '').split(/\s+/),
      ...[...bridge.matchAll(/^-- @(?:skip|sub|before) (\S+)/gm)].map((m) => m[1]),
    ].filter(Boolean);
    expect(named.length).toBeGreaterThan(5);
    for (const f of named) expect(files.has(f), f).toBe(true);
  });
  it('each @sub replaces text that is in its file exactly once', () => {
    for (const m of bridge.matchAll(/^-- @sub (\S+) (.+?) => (.+)$/gm)) {
      expect(read(`${MIGRATIONS}/${m[1]}`).split(m[2]).length - 1, `${m[1]}: ${m[2]}`).toBe(1);
    }
  });
  it('every block says why (a comment line right after the directive)', () => {
    for (const m of bridge.matchAll(/^-- @(?:before|skip) \S+(.*)\n(.*)$/gm)) expect(m[1].trim() || m[2], m[0]).toMatch(/\S/);
    for (const m of bridge.matchAll(/^-- @before \S+\n(.*)$/gm)) expect(m[1], m[0]).toMatch(/^-- /);
  });
});

describe('release sources: the PR and branch behind each migration (main, 11-22)', () => {
  const sources = read('supabase/checks/release-sources.txt')
    .split('\n')
    .filter((l) => /^\d{3}\s/.test(l))
    .map((l) => l.trim().split(/\s+/));

  it('lists every migration of the apply order, in that order, each with its PR and branch', () => {
    expect(sources.map((x) => x[0])).toEqual(releaseOrder());
    for (const [n, pr, branch, verified] of sources) {
      expect(pr, n).toMatch(/^#\d+$/);
      expect(branch, n).toMatch(/^[\w./-]+$/);
      // The branch head the proofs were checked at: fn-redefinitions.mjs says
      // when the migration changed on its branch since (heads keep moving).
      expect(verified, n).toMatch(/^[0-9a-f]{8}$/);
    }
  });

  it('every proof of release_migrations.sql names its source', () => {
    const named = new Map([...check.matchAll(/^\s*\('(\d{3})', '(#\d+)'\)/gm)].map((m) => [m[1], m[2]]));
    for (const [n, pr] of sources) expect(named.get(n), n).toBe(pr);
  });
});


describe('constraints: stated once, kept by the order and by the SQL checks (main, 11-22)', () => {
  const constraints = orderDoc;
  const pairs = [...constraints.matchAll(/^\s*- \*\*(hard)?\*?\*?\s*([\d →]+)\*\*/gm)];
  const chains = constraints
    .split('\n')
    .filter((l) => /^\s*- /.test(l))
    .map((l) => [...l.replace(/\(.*?\)/g, '').matchAll(/\b(1\d\d)\b/g)].map((m) => m[1]))
    .filter((c) => c.length >= 2);

  const HARD = ['178 → 182', '175 → 193', '175 → 181', '193 → 181', '183 → 187', '185 → 187', '175 → 192', '194 → 192', '170 → 198', '170 → 171'];
  it('lists every order the release depends on, the hard ones marked as such', () => {
    expect(constraints).not.toBe('');
    // The soft chains read word for word as on the Soft line of release_migrations.sql (Claude review of 046e2af8).
    const soft = check.match(/^-- Soft[^:]*:([\s\S]*?)(?=\n-- [A-Z]|\n[A-Z])/m)?.[1].replace(/\n-- /g, ' ') ?? '';
    for (const chain of soft.replace(/\.[\s\S]*$/, '').split(',').map((x) => x.trim()).filter(Boolean)) expect(constraints, chain).toContain(`**${chain}**`);
    for (const want of ['178 → 182', '175 → 193', '180 → 197', '192 → 193', '183 → 185 → 186 → 187', '175 → 178 → 193', '178 → 191'])
      expect(constraints, want).toContain(want);
    // Hard = the later migration raises without the earlier one (Claude review
    // of 8a83933e: 178 → 191 and 180 → 197 don't raise, they are soft).
    for (const hard of HARD) expect(constraints, hard).toMatch(new RegExp(`\\*\\*${hard}\\*\\*, \\*\\*hard\\*\\*`));
    for (const soft of ['180 → 197', '178 → 191']) expect(constraints, soft).not.toMatch(new RegExp(`${soft}[^\\n]*hard`));
    expect(pairs).toBeDefined();
  });

  it('the apply order keeps every constraint listed', () => {
    const order = releaseOrder();
    for (const c of chains) for (let i = 1; i < c.length; i++) expect(order.indexOf(c[i - 1]), c.join('→')).toBeLessThan(order.indexOf(c[i]));
  });

  it('the function checks state the hard constraints too', () => {
    const redef = read('supabase/checks/redefined_functions.sql');
    for (const sql of [check, redef]) {
      const hardLine = sql.match(/^-- Hard[^:]*:([\s\S]*?)(?=\n-- [A-Z]|\n[A-Z])/m)?.[1] ?? '';
      for (const c of HARD) expect(hardLine, c).toContain(c);
      for (const soft of ['180 → 197', '178 → 191']) expect(hardLine, soft).not.toContain(soft);
      // No hard pair hides in a chain on the Soft line (Claude delta review of 9c2a90bc).
      const softLine = sql.match(/^-- Soft[^:]*:([\s\S]*?)(?=\n-- [A-Z]|\n[A-Z])/m)?.[1] ?? '';
      for (const chain of softLine.split(/[,(]/)) {
        const ns = [...chain.matchAll(/\b(1\d\d)\b/g)].map((m) => m[1]);
        for (let i = 1; i < ns.length; i++) expect(HARD, `soft line has ${ns[i - 1]} → ${ns[i]}`).not.toContain(`${ns[i - 1]} → ${ns[i]}`);
      }
    }
  });

  it('the deploy waits are in the constraints: calendars before 182, auth.ts users after 175, delete-account after 180', () => {
    expect(constraints).toMatch(/`member-calendar` and `deputy-calendar` → 182/);
    expect(constraints).toMatch(/175 → `send-push`/);
    expect(constraints).toMatch(/180 → `delete-account`/);
  });
});

// ── Codex review of 72ce8148 (11-22) ────────────────────────────────────────
describe('Codex review of 72ce8148', () => {
  const doc = read('docs/release-checklist.md');
  const section = (title: string) => {
    const from = doc.indexOf(title);
    const next = doc.slice(from + title.length).search(/\n#{2,3} /);
    return from < 0 ? '' : doc.slice(from, next < 0 ? undefined : from + title.length + next);
  };

  it('B1: rolling send-push back after 175 goes to a post-175 build (bw_chat_recipient_ids), never a pre-175 one', () => {
    const fn = section('### Edge function: redeploy the previous version');
    expect(fn).toMatch(/`send-push`[\s\S]*after 175/);
    expect(fn).toMatch(/bw_chat_recipient_ids/);
    expect(fn).toMatch(/never[^\n]*before 175/i);
    // 383f15b is the release on prod today: its send-push reads chat_participants
    // directly, so a former member would get chat previews again.
    expect(fn).not.toMatch(/383f15b/);
  });

  it('B2: the local release run is strict (BW_PGLITE_STRICT=1): a missing piece fails it', () => {
    expect(section('## 1 · Candidate ready')).toMatch(/BW_PGLITE_STRICT=1 [^\n`]*integration-chain\.pglite\.mjs/);
  });

  it('B4: the release run has a combined RLS pass on its one database, which must fail right before the release', () => {
    const chain = read('supabase/tests/integration-chain.pglite.mjs');
    expect(chain).toMatch(/export const rlsPass = async/);
    expect(chain).toMatch(/const preRelease = await db\.clone\(\)/);
    expect(chain).toMatch(/await rlsPass\(preRelease\)/);
    for (const area of ['former member', 'push recipients', 'RESTRICTIVE', 'quote', 'hold']) expect(chain, area).toMatch(new RegExp(`check\\(true, '[^']*${area}`));
    expect(section('## 1 · Candidate ready')).toMatch(/combined RLS pass/);
  });

  it('B5: a marker in a comment line of the body counts (pg_get_functiondef keeps comments)', () => {
    const sql = `CREATE OR REPLACE FUNCTION public.bw_x(p text) RETURNS boolean LANGUAGE plpgsql AS $$\nBEGIN\n  -- bw:175-r4\n  RETURN true;\nEND;\n$$;`;
    expect(markerBody(sql, 'bw_x')).toContain('bw:175-r4');
    // The body comparison of identical copies still ignores comments.
    expect(squash(fnBody(sql, 'bw_x'))).not.toContain('bw:175-r4');
  });
});

describe('send-email waits for the last of what it reads', () => {
  it('187, 297 and 292 are constraints of its deploy, and the web app goes first', () => {
    expect(orderDoc).toMatch(/^- 187 → `send-email`[^\n]*recipient_email[^\n]*balance_version/m);
    expect(orderDoc).toMatch(/^- 297 → `send-email`[^\n]*`contract` type[^\n]*292 → `send-email`, after the web app/m);
    for (const [n, fn] of [['293', 'invite-member'], ['280', 'revenuecat-webhook'], ['291', 'deputy-calendar'], ['299', 'delete-account']]) expect(orderDoc).toMatch(new RegExp(`^- ${n} → \`${fn}\``, 'm'));
    expect(checklist).toMatch(/\/contract\.html/);
  });
});

describe('history check: versions told apart like the markers are (Claude review of 8a83933e, NIT 6)', () => {
  it('dedups on the raw body (comments kept), skips a comment-only change unless it drops a comment marker', () => {
    const chain = read('supabase/tests/integration-chain.pglite.mjs');
    const fn = chain.slice(chain.indexOf('const earlierVersions = '), chain.indexOf('};', chain.indexOf('const earlierVersions = ')));
    expect(fn).toMatch(/rawKey\(/);
    expect(fn).not.toMatch(/const k = code\(/);
    expect(fn).toMatch(/commentMarkers/);
  });
});

describe('the history check skips what no check can tell apart (Claude review of 046e2af8)', () => {
  it('an earlier version leaving the same live database as the head is reported, not counted', () => {
    const chain = read('supabase/tests/integration-chain.pglite.mjs');
    expect(chain).toMatch(/if \(\(await schemaOf\(c\)\) === headSchema\)/);
    // The comparison covers more than function bodies: columns, policies, triggers, indexes.
    for (const k of ["'f ' || pg_get_functiondef", "'c ' || table_name", "'p ' || tablename", "'t ' || pg_get_triggerdef", "'i ' || indexdef"]) expect(chain, k).toContain(k);
    expect(chain).toMatch(/same live database as the head, not distinguishable/);
  });
});

describe('bw_rider_view: 206 re-creates 205\'s body with plot extras and show info, 209 keeps them', () => {
  it('has one row, 209 final over 205 and 206; 206\'s show info is still in 209\'s body', () => {
    const redef = read('supabase/checks/redefined_functions.sql');
    const row = redef.match(/\('bw_rider_view', '209', '205, 206', '((?:[^']|'')*)'\)/);
    expect(row, 'row').not.toBeNull();
    const f205 = migrationFile('205');
    expect(f205).toBeDefined();
    const body205 = markerBody(read(`${MIGRATIONS}/${f205}`), 'bw_rider_view');
    expect(body205, '205 defines bw_rider_view').not.toBeNull();
    expect(body205).not.toContain(unquote(row![1]));
    const body209 = markerBody(read(`${MIGRATIONS}/${migrationFile('209')}`), 'bw_rider_view') ?? '';
    expect(body209).toContain("'show_info', s.show_info,");
  });
});

describe('a row that replaces a body on main (099 → 183, bw_quote_link_rotate)', () => {
  it("099 defines it, and the row's marker is not in 099's body", () => {
    const redef = read('supabase/checks/redefined_functions.sql');
    const row = redef.match(/\('bw_quote_link_rotate', '183', '099', '((?:[^']|'')*)'\)/);
    expect(row, 'row').not.toBeNull();
    const f099 = migrationFile('099');
    expect(f099).toBeDefined();
    const body = markerBody(read(`${MIGRATIONS}/${f099}`), 'bw_quote_link_rotate');
    expect(body, '099 defines bw_quote_link_rotate').not.toBeNull();
    expect(body).not.toContain(unquote(row![1]));
  });
});

describe("209 re-creates bw_rider_view (206's body) and 208's copy trigger function, with the monitor mixes", () => {
  const redef = read('supabase/checks/redefined_functions.sql');
  it("bw_rider_view: a row with 209 final over 205 and 206, marked by a line 206's body lacks", () => {
    const row = redef.match(/\('bw_rider_view', '209', '205, 206', '((?:[^']|'')*)'\)/);
    expect(row, 'row').not.toBeNull();
    const f209 = migrationFile('209');
    expect(f209).toBeDefined();
    expect(markerBody(read(`${MIGRATIONS}/${f209}`), 'bw_rider_view')).toContain(unquote(row![1]));
    const f206 = migrationFile('206');
    if (f206) expect(markerBody(read(`${MIGRATIONS}/${f206}`), 'bw_rider_view')).not.toContain(unquote(row![1]));
  });

  it("bw_trg_event_copy_band_stage: a row with 209 final over 208, marked by a line 208's body lacks", () => {
    const row = redef.match(/\('bw_trg_event_copy_band_stage', '209', '208', '((?:[^']|'')*)'\)/);
    expect(row, 'row').not.toBeNull();
    const body = (n: string) => markerBody(read(`${MIGRATIONS}/${migrationFile(n)}`), 'bw_trg_event_copy_band_stage');
    expect(body('209')).toContain(unquote(row![1]));
    expect(body('208')).not.toBeNull();
    expect(body('208')).not.toContain(unquote(row![1]));
  });

  it("209's view still returns everything 206's did, plus the mixes and the band's units", () => {
    const body = markerBody(read(`${MIGRATIONS}/${migrationFile('209')}`), 'bw_rider_view') ?? '';
    for (const key of ['plots', 'inputs', 'input_details', 'plot_extras', 'show_info', 'monitor_mixes', 'mixer', 'band_brings', 'venue_provides', 'venue_agreed', 'stage_units']) {
      expect(body, key).toContain(`'${key}'`);
    }
    expect(body).not.toMatch(/'pricing_settings'|client_|fee/);
  });
});


// Audit 12-17 (01 #14): 257 checked the same function twice and 258 only its
// functions, so a release without their triggers still read as applied.
describe('257 and 258 are proven by their triggers, not only by the functions they call', () => {
  const rowOf = (m: string) => {
    const lines = checkSql.split('\n');
    const start = lines.findIndex((l) => new RegExp(`^\\s*\\('${m}', (?!')`).test(l));
    const end = lines.findIndex((l, i) => i > start && /^\s*\('\d{3}', (?!')/.test(l));
    return lines.slice(start, end < 0 ? undefined : end).join(' ');
  };
  const triggers = (m: string, table: string) =>
    [...noComments(read(`${MIGRATIONS}/${migrationFile(m)}`)).matchAll(new RegExp(`CREATE TRIGGER (\\w+)[\\s\\S]*?ON public\\.${table}\\b`, 'g'))].map((x) => x[1]);

  it.each([
    ['257', ['bw_stage_manager_notify']],
    ['258', ['bw_event_00_reask', 'bw_event_00_reask_moved']],
  ])('%s: every trigger it makes on events is in its proof row', (m, expected) => {
    expect(triggers(m, 'events')).toEqual(expected);
    const row = rowOf(m);
    for (const tg of expected) {
      expect(row).toContain(`tg.tgname = '${tg}' AND tg.tgrelid = to_regclass('public.events')`);
    }
  });

  it('257 does not repeat the same lookup', () => {
    const row = rowOf('257');
    expect(row.split("n = 'bw_trg_stage_manager_notify'").length - 1).toBe(1);
  });
});
