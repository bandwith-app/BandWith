/**
 * Who follows whom now: one answer for Live and for the event's page over it, so neither says "following" or
 * "in sync" while nobody leads (R1). `cut`: no signal here, nor the leader over Bluetooth. `leaderHere`: somebody is in Live
 * and leads (left out: as if they were).
 */
export const followsNow = (s: { leads: boolean; cut?: boolean; leaderHere?: boolean }): 'leading' | 'cut' | 'waiting' | 'following' =>
  s.leads ? 'leading' : s.cut ? 'cut' : s.leaderHere === false ? 'waiting' : 'following';
