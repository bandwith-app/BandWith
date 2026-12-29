/**
 * Who follows whom now: one answer for Live's button and its status line, so neither says "following" while nobody
 * leads. `cut`: no signal here, nor the leader over Bluetooth. `leaderHere`: somebody is in Live and leads (left out:
 * as if they were).
 */
export const followsNow = (s: { leads: boolean; cut?: boolean; leaderHere?: boolean }): 'leading' | 'cut' | 'waiting' | 'following' =>
  s.leads ? 'leading' : s.cut ? 'cut' : s.leaderHere === false ? 'waiting' : 'following';
