/**
 * Words with a count in them are never cut: the offline bar, the payout row's
 * role and the Practice button wrap instead (two-people pictures, Dec 25).
 */
import { describe, it, expect } from 'vitest';
import banner from '@/app/components/ui/OfflineBanner.tsx?raw';
import songPage from '@/app/components/songs/SongPage.tsx?raw';
import payouts from '@/app/components/event/FeePayoutsContent.tsx?raw';
import parts from '@/app/components/event/parts.tsx?raw';

const lineOf = (source: string, marker: string, before = 0) => {
  const lines = source.split('\n');
  const i = lines.findIndex((l) => l.includes(marker));
  expect(i, marker).toBeGreaterThan(-1);
  return lines.slice(i - before, i + 1).join(' ');
};

describe('words that are never cut', () => {
  it('the offline bar', () => {
    expect(banner).not.toContain('truncate');
  });
  it('the Practice button’s tempo', () => {
    expect(lineOf(songPage, "t('Full screen · {bpm} BPM'")).not.toContain('truncate');
  });
  it('the role on a payout row and on the lineup', () => {
    expect(lineOf(payouts, '{m.name} · {memberRoleLabel(m.role, t)}', 1)).not.toContain('truncate');
    expect(lineOf(parts, '{memberRoleLabel(member.role, t)}')).not.toContain('truncate');
  });
});
