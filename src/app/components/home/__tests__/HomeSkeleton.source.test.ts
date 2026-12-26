import { describe, expect, it } from 'vitest';
import app from '@/app/AuthenticatedApp.tsx?raw';
import home from '@/app/views/HomeView.tsx?raw';

/** 2.0: before the dates are read Home never says "You're all caught up" or "No upcoming dates". */
describe('Home while its dates are read for the first time', () => {
  it('shows the placeholder, not an empty Home, and goes on when they fail', () => {
    expect(app).toMatch(/datesWaiting=\{\(datesUnread === 'waiting' && !eventsError\) \|\|/);
    expect(home).toMatch(/if \(\(datesWaiting && upcomingGigsAndRehearsals\.length === 0\) \|\|[\s\S]{0,400}<HomeSkeleton \/>/);
  });
});
