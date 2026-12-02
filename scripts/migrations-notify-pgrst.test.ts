import { describe, expect, it } from 'vitest';

const fs = (await import(/* @vite-ignore */ 'node:fs')) as {
  readFileSync: (p: string, e: 'utf8') => string;
  readdirSync: (p: string) => string[];
};
const { process } = globalThis as unknown as { process: { cwd(): string } };
const DIR = `${process.cwd()}/supabase/migrations`;

/**
 * Wave 3 (208–213): every migration tells PostgREST to reload its schema
 * cache, so new tables, columns and functions answer right after it is
 * applied (as 183, 185, 187 do). Each branch carries the same file; the
 * check runs on the migrations that branch has.
 */
const WAVE3 = ['208', '209', '210', '211', '212', '213'];

describe('Wave 3 migrations reload the PostgREST schema', () => {
  const files = fs.readdirSync(DIR).filter((f) => WAVE3.some((n) => f.startsWith(`${n}_`)));

  it('has at least one of them on this branch', () => {
    expect(files.length).toBeGreaterThan(0);
  });

  for (const n of WAVE3) {
    it(`${n}: NOTIFY pgrst, 'reload schema' before its COMMIT`, () => {
      const f = files.find((x) => x.startsWith(`${n}_`));
      if (!f) return;
      const sql = fs.readFileSync(`${DIR}/${f}`, 'utf8');
      const notify = sql.lastIndexOf("NOTIFY pgrst, 'reload schema';");
      expect(notify, f).toBeGreaterThan(-1);
      expect(sql.lastIndexOf('COMMIT;'), f).toBeGreaterThan(notify);
    });
  }
});
