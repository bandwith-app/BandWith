import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import path from 'node:path';

// The web app shell worker's kill switch (Codex review 12-13 B6) must reach
// Vercel's remote build: a local variable alone never does.
const script = readFileSync(path.resolve(__dirname, 'deploy-web.sh'), 'utf8');

describe('deploy-web.sh and the shell worker kill switch', () => {
  it('passes VITE_SHELL_WORKER to the remote build', () => {
    expect(script).toMatch(/--build-env "VITE_SHELL_WORKER=\$VITE_SHELL_WORKER"/);
  });

  it('the kill switch is documented where releases are run', () => {
    const checklist = readFileSync(path.resolve(__dirname, '../docs/release-checklist.md'), 'utf8');
    expect(checklist).toContain('VITE_SHELL_WORKER=off scripts/deploy-web.sh');
  });
});
