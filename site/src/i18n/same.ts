/**
 * Text that reads the same in English, Italian and Spanish: names of people,
 * the band, products, places used as names, song titles. The translator
 * leaves these alone and the completeness test doesn't ask for them.
 */
export const SAME: string[] = [
  'BandWith', 'BANDWITH', 'BandWith Academy', 'iOS', 'Android', 'iPhone', 'iPad', 'Web', 'TestFlight', 'Google Play', 'App Store', 'Surface Duo',
  'iReal Pro', 'Google', 'Apple', 'Unsplash', 'Bluetooth',
  // The app's gig-day mode (U2.3): a product name, never translated.
  'Live',
  // The plans' names (docs/plans/paid-plans.md §0): the app keeps them in every language.
  'Free', 'Pro', 'Bandleader', '1 GB', '10 GB',
  'Leo M.', 'Sara', 'Nico', 'Tom', 'Lena P.', 'Ivo M.', 'Luca T.', 'Ale', 'Velvet Static', 'Glenwood Manor',
  // Microphones and channel names on the stage plot's input list.
  'Beta 52', 'SM57', 'OH L', 'OH R',
  'English', 'Italiano', 'Español', 'Français', 'Deutsch', 'Português', 'EN', 'IT', 'ES',
];
