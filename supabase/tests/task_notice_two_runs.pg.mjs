// Migration 308: two runs of the job at the same moment never send twice, and
// neither waits for someone saving a to-do. PGlite has one connection, so this
// one needs a real, empty Postgres (15+) and psql. Not part of CI's PGlite job.
//
//   PGHOST=… PGUSER=… PGDATABASE=<an empty one> node supabase/tests/task_notice_two_runs.pg.mjs <repo>
import { spawn } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { schema, seed, ids } from './fixtures/task_notice.mjs';

const REPO = resolve(process.argv[2] ?? '.');
let fails = 0;
const ok = (cond, msg) => { if (!cond) { fails++; console.log('FAIL', msg); } else console.log('ok  ', msg); };
const psql = (sql) => new Promise((done) => {
  const p = spawn('psql', ['-X', '-q', '-A', '-t', '-v', 'ON_ERROR_STOP=1'], { stdio: ['pipe', 'pipe', 'pipe'] });
  let out = ''; let err = '';
  p.stdout.on('data', (d) => { out += d; }); p.stderr.on('data', (d) => { err += d; });
  p.on('close', (code) => { if (code) { console.log('ERROR', err); process.exit(2); } done(out.trim()); });
  p.stdin.end(sql);
});
const pause = (ms) => new Promise((r) => { setTimeout(r, ms); });
const { GIG, MARTA, LEO, n } = ids;
await psql(schema(REPO)); await psql(seed);
await psql(readFileSync(`${REPO}/supabase/migrations/308_task_notice_grouped.sql`, 'utf8'));
const give = (task, people) => psql(`INSERT INTO rehearsal_tasks (id, event_id, title, assignee_ids) VALUES ('${n(task)}', '${GIG}', 'Task ${task}', '{${people.join(',')}}');`);
const quiet = () => psql(`UPDATE task_notice_queue SET first_at = first_at - interval '3 minutes', queued_at = queued_at - interval '3 minutes';`);
const count = async () => Number(await psql(`SELECT count(*) FROM notifications WHERE type = 'task_assigned';`));
const pushes = async () => Number(await psql(`SELECT count(*) FROM test_pushes;`));

await give(100, [MARTA, LEO]); await give(101, [MARTA]); await quiet();
const slow = psql(`BEGIN; SELECT public.bw_task_notice_flush(); SELECT pg_sleep(3); COMMIT;`);
await pause(1000);
const t0 = Date.now();
const second = await psql(`SELECT public.bw_task_notice_flush();`);
ok(second === '0' && Date.now() - t0 < 1500, `a second run while the first is still going sends nothing and doesn't wait (${second}, ${Date.now() - t0} ms)`);
ok((await slow).split('\n')[0] === '2', 'the first one tells both people');
ok((await count()) === 2 && (await pushes()) === 2, `one notice and one push each (${await count()}, ${await pushes()})`);

// Ten at once, over and over.
for (let round = 0; round < 5; round++) {
  await give(200 + round, [MARTA, LEO]); await quiet();
  await Promise.all(Array.from({ length: 10 }, () => psql(`SELECT public.bw_task_notice_flush();`)));
}
ok((await count()) === 12 && (await pushes()) === 12, `ten runs at once, five times: still one each (${await count()}, ${await pushes()})`);

// An admin is saving one of the to-dos right now.
await give(300, [MARTA]); await give(301, [MARTA]); await quiet();
const saving = psql(`BEGIN; UPDATE rehearsal_tasks SET assignee_ids = '{${LEO}}' WHERE id = '${n(300)}'; SELECT pg_sleep(3); COMMIT;`);
await pause(1000);
const t1 = Date.now();
const during = await psql(`SELECT public.bw_task_notice_flush();`);
ok(during === '1' && Date.now() - t1 < 1500, `the job doesn't wait for a to-do being saved (${during}, ${Date.now() - t1} ms)`);
await saving; await quiet();
await psql(`SELECT public.bw_task_notice_flush();`);
const marta = await psql(`SELECT string_agg(body, ' | ' ORDER BY created_at) FROM notifications WHERE user_id = '${MARTA}' AND data -> 'task_ids' ?| ARRAY['${n(300)}', '${n(301)}'];`);
ok(marta === 'Task 301 · Rooftop Session', `and the one taken from Marta meanwhile isn't told to them (${marta})`);
console.log(fails ? `${fails} FAILED` : 'ALL OK');
process.exit(fails ? 1 : 0);
