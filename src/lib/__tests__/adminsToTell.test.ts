import { describe, it, expect } from 'vitest';
import { adminsToTell, adminsToldText } from '@/lib/adminsToTell';
import { t } from '@/lib/i18n';

const bands = [
  { id: 'solo', members: [{ user_id: 'me', role: 'admin' }, { user_id: 'ann', role: 'member' }, { user_id: 'old', role: 'admin', is_active: false }] },
  { id: 'two', members: [{ user_id: 'me', role: 'admin' }, { user_id: 'mike', role: 'admin' }] },
  { id: 'theirs', members: [{ user_id: 'me', role: 'member' }, { user_id: 'mike', role: 'admin' }] },
];

describe('I3: who is told of what I ask the admins', () => {
  it('nobody for the only admin, the others for one of several, else the admins', () => {
    expect(['solo', 'two', 'theirs', 'unread'].map((id) => adminsToTell(bands, id, 'me'))).toEqual(['nobody', 'others', 'admins', 'admins']);
  });
  it('the words after a saved answer', () => {
    expect(adminsToldText(t, 'nobody', 'none')).toBe('none');
    expect(adminsToldText(t, 'others', 'none')).toBe('Done. The other admins were told.');
    expect(adminsToldText(t, 'admins', 'none')).toBe('Done. The band’s admins were told.');
  });
});
