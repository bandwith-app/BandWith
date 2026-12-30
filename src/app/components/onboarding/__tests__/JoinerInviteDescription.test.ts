/** The invited person couldn't read the whole of the band's description (walk 12-30, C9). */
import { expect, it } from 'vitest';
import page from '../JoinerInviteLanding.tsx?raw';

it('the band’s description is not cut', () => {
  const line = page.split('\n').find((l) => l.includes('{inviteData.band.description}'))!;
  expect(line).not.toMatch(/line-clamp|truncate/);
});
