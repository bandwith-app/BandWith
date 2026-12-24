/**
 * Text that reads the same in English, Italian and Spanish: names of people,
 * the band, products, places used as names, song titles. The translator
 * leaves these alone and the completeness test doesn't ask for them.
 */
export const SAME: string[] = [
  'BandWith', 'BANDWITH', 'BandWith Academy', 'iOS', 'Android', 'iPhone', 'iPad', 'Web', 'TestFlight', 'Google Play', 'Surface Duo',
  'iReal Pro', 'Google', 'Google Calendar', 'Apple', 'Unsplash', 'Bluetooth',
  // The app's gig-day mode (U2.3): a product name, never translated.
  'Live',
  // The plans' names (docs/plans/paid-plans.md §0): the app keeps them in every language.
  'Free', 'Pro', 'Bandleader', '1 GB', '10 GB',
  'Leo M.', 'Sara', 'Nico', 'Tom', 'Lena P.', 'Ivo M.', 'Luca T.', 'Ale', 'Velvet Static', 'Glenwood Manor',
  // Names and styles printed on the hero pads, one line each (content/homeData.ts, look3d/features.ts).
  'Gold Street', 'Night Shift', 'Late Trains', 'Uptown', 'Hudson', 'Valley', 'Glenwood', 'Manor', 'Ivo', 'Soul,', 'Motown', '50 mi',
  'Set 2', 'Set 4', 'Set 5', 'Set 6', 'Set 7', 'Set 8',
  // The setlist maker's example: titles made up for it (content/guides/setlistSongs.ts).
  'Porch Light Season', 'Left at the Bodega', 'Paper Umbrella', 'Slow Ferry Home', 'Nobody Calls It Main Street', 'Second Avenue Rain', 'Borrowed Amp', 'Exit 14', 'Everyone Left Their Coats', 'Last One Out Gets the Lights', 'Long Way to Montauk',
  // Microphones and channel names on the stage plot's input list.
  'Beta 52', 'SM57', 'OH L', 'OH R',
  // The new site's examples (12-11): people, bands, songs and lyrics that read the same everywhere.
  'Lena', 'Leo', 'Velvet', 'Static', 'My Girl', 'Sir Duke', 'Valerie', 'September', 'Superstition', 'Gold Street Social', 'The Night Shift', 'The Late Trains', 'Uptown Parade', 'Harbor Trio', 'Second Avenue', 'The Paper Kings', 'Gianluca Boccia', 'Antonio Iandolo', 'bandwith.fun/velvet-static', 'Academy', 'Wi-Fi', 'Kim R.', 'Andre P.', 'Lou V.', 'Dre W.', 'Grace W.', 'Dre', 'Grace', 'Ferry Lights', 'Paper Boats', 'Harbor Lights', 'Ferry lights across the water', 'Staten Island fading slow', 'Every horn a little louder', 'Calling everyone I know', 'Paper boats along the gutter', 'Summer rain on Grove Street', 'You said wait a little longer', 'So I waited on my feet', 'Harbor lights are coming on', 'One by one, the way you do', 'All the boats are sleeping now', 'All of them but me and you',
  // The band apps compared on /compare/ and what is the same in each language there.
  'App', 'BandHelper', 'Back On Stage', 'Band Pencil', 'Band Central', 'Bandloop', 'BandCalendar', 'BandMGT', 'Band Mule', 'BandRoadie', 'Apple, Android, web', 'Apple, Android, web, Mac', 'min', 'Set 3',
  'OnSong', '48V', 'Dana R.', '27 Sample St, Brooklyn, NY', '9 Example Ave, Beacon, NY',
  'backonstageapp.com', 'bandcalendar.app', 'bandcentral.com', 'bandhelper.com', 'bandloop.net', 'bandmgt.com', 'bandmule.com', 'bandpencil.com', 'bandroadie.com',
  'English', 'Italiano', 'Español', 'Français', 'Deutsch', 'Português', 'EN', 'IT', 'ES',
];
