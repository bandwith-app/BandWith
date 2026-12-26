import type { AreaModule } from './types';

/**
 * Area "together": rehearsals, rehearsal proposals and availability polls,
 * band / event / direct chat, and the notifications they send.
 * Source of truth: src/app/components/rehearsal/**, src/lib/services/rehearsalPolls.ts,
 * src/app/views/ChatView.tsx, src/app/components/chat/**, src/lib/services/chats.ts,
 * supabase/migrations 038, 058, 068, 073, 097, 098, 102, 104.
 */
const together: AreaModule = {
  area: {
    id: 'together',
    title: 'Rehearsals, polls & chat',
    intro: 'Schedule rehearsals, find a date the whole band can make, and talk to each other in band, event and direct chats.',
    icon: 'chat',
  },

  articles: [
    // ───────────────────────────── Rehearsals ─────────────────────────────
    {
      id: 'create-a-rehearsal',
      title: 'Create a rehearsal',
      summary: 'Schedule a rehearsal directly: who comes, when, where, what it costs and what to work on.',
      roles: ['admin'],
      kind: 'task',
      keywords: ['new rehearsal', 'schedule rehearsal', 'practice', 'band practice', 'session'],
      related: ['rehearsal-songs-and-prep-tasks', 'create-a-rehearsal-poll', 'propose-a-rehearsal', 'recurring-rehearsals', 'rehearsal-drafts'],
      body: [
        {
          type: 'p',
          text: 'Admins schedule a rehearsal directly when they already know the date. If you first want to find out when people are free, run an availability poll instead: see [[create-a-rehearsal-poll]].',
        },
        {
          type: 'steps',
          title: 'On a phone',
          items: [
            'Tap **Create** (the + button in the bottom bar) and choose **New rehearsal**. You can also open the **Calendar**, tap an empty day and choose **Rehearsal**.',
            'The wizard asks in the same order as a new gig: **What**, **When and where**, **Who and fees**, then **Check and create**.',
            'On **What**, leave **Scheduling mode** on **Schedule directly**.',
            'Optionally type a **Rehearsal title (optional)**. Without one, the rehearsal is named after its session type, for example "Full Band Rehearsal".',
            'Pick a **Session type**: **Full Band**, **Vocals**, **Rhythm**, **Acoustic** or **Other**. Vocals, Rhythm and Acoustic preselect the members whose instrument matches; Other opens the full roster. Tap **Next**.',
            'On **When and where**, under **Search venue or studio…** type the place, or tap one of the places your band rehearsed at lately. Tap **Not booked yet** if you have not booked a room yet.',
            'Set the **Rehearsal date**, **Start time** and **End time**.',
            'Choose a **Recurrence**: **One time**, **Weekly**, **Biweekly** or **Monthly**. Tap **Next**.',
            'On **Who and fees**, check the **Band roster**. Tap a member to add or remove them, or tap **Select all**. If nobody fits the session (no singer for Vocals, say), nobody is picked and the roster says so: pick people one by one.',
            'Under **Venue cost** choose **Free** or **Paid**. For a paid room, enter the **Total studio cost**: the card shows the amount **Per person**. Tap **Next**.',
            'On **Check and create**, optionally add songs and prep to-dos (see [[rehearsal-songs-and-prep-tasks]]).',
            'Last comes the summary. Tap **Band roster** or **Date & studio** to go back and change something.',
            'Above the button, a line says how many members get a notification. Tap **Create rehearsal**.',
          ],
        },
        {
          type: 'note',
          tone: 'tip',
          text: '**Next** on the second step stays disabled until the rehearsal has a place and a date, and a line under the place says so. Pick **Not booked yet** if you have not booked a room yet: the rehearsal page asks for the place later.',
        },
        {
          type: 'note',
          tone: 'tip',
          text: 'Without a connection the rehearsal is kept on your device ("Saved offline · Will sync when connected") and sent when you are back online.',
        },
        {
          type: 'p',
          text: 'Every member on the roster gets a "New Rehearsal" notification and a push, and the rehearsal appears in their calendar with an **Are you coming?** card (see [[answer-a-rehearsal-invite]]). You are marked as going, unless you took yourself off the roster: you still manage the rehearsal.',
        },
        {
          type: 'devices',
          rows: [
            {
              devices: ['tablet'],
              text: 'On a tablet the wizard is one screen with four cards: **Session**, **Date & time**, **Place & cost** and **Focus, note & to-dos**, plus a **Live preview** "As the band sees it". The date strip shows **Next 7 days** with how many members are free each day **From band calendars**. You can also write a **Goal / notes (optional)** for the band. Tap **Schedule rehearsal** when the card counter is complete.',
            },
            {
              devices: ['duoClosed', 'duoBook', 'duoLaptop', 'duoLand'],
              text: 'On a dual-screen phone the phone wizard is used. Close and back controls move to the side rail when the rail is shown.',
            },
          ],
        },
        { type: 'shot', id: 'shot-rehearsal-wizard', caption: 'Step 1 of the rehearsal wizard: the session type.' },
        {
          type: 'roles',
          rows: [
            { role: 'admin', text: 'Creates, edits and deletes rehearsals.' },
            { role: 'member', text: 'Cannot create a rehearsal. The same **Create** menu shows **Propose rehearsal** instead: see [[propose-a-rehearsal]].' },
            { role: 'deputy', text: 'Subs are not band members and never see the rehearsal wizard. Subs booked for a gig are asked from it: **For a gig (optional)** and **Subs**.' },
          ],
        },
      ],
    },
    {
      id: 'rehearsal-songs-and-prep-tasks',
      title: 'Add songs and prep to-dos to a rehearsal',
      summary: 'Pick the songs to work on and the things people should prepare before the rehearsal.',
      roles: ['admin'],
      kind: 'task',
      keywords: ['focus songs', 'rehearsal setlist', 'to-dos', 'tasks', 'to do', 'prepare', 'bring'],
      related: ['create-a-rehearsal', 'edit-a-rehearsal', 'the-rehearsal-page', 'todo-and-task-templates'],
      body: [
        {
          type: 'p',
          text: 'Songs and to-dos are added on the last wizard step (**Check and create**) or later from [[edit-a-rehearsal]]. The songs become the rehearsal setlist, which members see as **FOCUS SONGS** on the rehearsal page.',
        },
        {
          type: 'steps',
          title: 'Songs',
          items: [
            'In the **Setlist** card, tap **Add songs** and pick songs from your repertoire.',
            'Or tap **Setlist template** to start from one of the band\'s saved setlists. In the setlist editor you can search the library, add a song by hand (**New song** opens the same sheet as **Add song**: **Song title \***, **Original artist**, key, BPM and length), then tap **Done**. A new setlist\'s **Setlist name** starts empty, with “New Setlist” in gray: tap :check: at the right of the field to use it, or type your own.',
            'To remove a song, tap the X next to it under **Selected songs**.',
          ],
        },
        {
          type: 'steps',
          title: 'Prep to-dos',
          items: [
            'In the **Prep to-dos** card, type in **Add a to-do** and tap **+**, or tap a list under **Or use a list**. On a phone there are also **Quick add** suggestions such as **Bring chord charts** or **Record audio**.',
            'Under the one you just added, pick **Who** does it and **When**. Both can stay empty.',
            'Tap the arrow on a to-do to change it or remove it.',
          ],
        },
        {
          type: 'p',
          text: 'On a scheduled rehearsal, write to-dos right on its page, under **TO-DOS**: they are saved as you add them. See [[event-tasks]].',
        },
        {
          type: 'note',
          tone: 'privacy',
          text: 'Only admins choose and change the rehearsal setlist. Members can open it from **FOCUS SONGS** but cannot edit it.',
        },
      ],
    },
    {
      id: 'edit-a-rehearsal',
      title: 'Edit a rehearsal',
      summary: 'Change the date, times, room, roster, cost, focus songs, notes or to-dos of a scheduled rehearsal, right on its page.',
      roles: ['admin'],
      kind: 'task',
      keywords: ['change rehearsal', 'move rehearsal', 'reschedule', 'update rehearsal'],
      related: ['create-a-rehearsal', 'delete-a-rehearsal', 'rehearsal-and-chat-notifications'],
      body: [
        {
          type: 'steps',
          items: [
            'Open the rehearsal from the **Calendar** or from Home.',
            'Tap what you want to change: **Options** (…) → **Edit title, date & times** the **START**, **END** and **LENGTH** tiles, the pencil next to the place, or **EDIT** next to **ATTENDANCE**, **FOCUS SONGS**, **NOTES FOR THE BAND** or **STUDIO COST**. To-dos are written right on the page, under **TO-DOS**.',
            'A sheet opens with only that part. **Title, date & times** also has **Recurrence**; **Band roster** has **Select all**.',
            'Tap **Save**. It stays off until something changed.',
          ],
        },
        {
          type: 'p',
          text: 'Closing the sheet with **Cancel**, :x:, Back or a swipe down keeps the rehearsal as it was. If you changed something, **Save your changes?** (for the lineup, **Save the lineup?**) asks first: **Save**, **Discard** or **Keep editing**. Opening another part of the rehearsal asks the same. Focus songs are saved with **Save** in the setlist sheet.',
        },
        {
          type: 'list',
          title: 'Who is told',
          items: [
            'A new date or start time asks again: everyone who said yes goes back to not answered and gets "Rehearsal moved" with the question. Who declined is only told the new date.',
            'A repeating rehearsal has one answer per member for the whole series: moving the series (another day or start time) asks everyone again; moving **Only this date** asks again only for that date, and the series keeps its answers.',
            'A new end time or a new place sends a "Rehearsal updated" notification and push to the people on the rehearsal.',
            'Members you add to the roster get the "New Rehearsal" invite.',
          ],
        },
        {
          type: 'note',
          tone: 'tip',
          text: 'Past rehearsals are edited the same way, also on a tablet. Members see the page without the pencils and **EDIT**.',
        },
      ],
    },
    {
      id: 'delete-a-rehearsal',
      title: 'Delete (cancel) a rehearsal',
      summary: 'Remove a rehearsal from the calendar; everyone on it is told.',
      roles: ['admin'],
      kind: 'task',
      keywords: ['cancel rehearsal', 'remove rehearsal'],
      related: ['edit-a-rehearsal', 'recurring-rehearsals'],
      body: [
        {
          type: 'steps',
          items: [
            'Open the rehearsal.',
            'Tap **Options** (the … button at the top), then **Delete this rehearsal**.',
            'Tap **Confirm delete**, or **Cancel** to keep it. A rehearsal that repeats asks which dates instead: **Delete this date** removes only the date you opened, **Delete the whole series** removes every date with its notes. Subs with no account who were asked to that date and get no email about it are listed at once, with the message ready to send.',
          ],
        },
        {
          type: 'note',
          tone: 'warning',
          text: 'Deleting a rehearsal or a whole series cannot be undone. One deleted date can come back: an admin opens the series and taps **RESTORE** next to it under **Deleted dates**. Subs who knew it was off are then told it is on again, or listed with the message ready.',
        },
        {
          type: 'p',
          text: 'Members on the rehearsal get a notification and a push that it is called off. If they open it from an old notification, they see **Rehearsal canceled** and a note that an admin removed it.',
        },
      ],
    },
    {
      id: 'rehearsal-drafts',
      title: 'Save a rehearsal as a draft',
      summary: 'Leave the wizard halfway and finish the rehearsal later.',
      roles: ['admin'],
      kind: 'task',
      keywords: ['draft', 'unfinished', 'save for later'],
      related: ['create-a-rehearsal'],
      body: [
        {
          type: 'steps',
          items: [
            'In the wizard, tap **Cancel** or the close button after you have typed something.',
            'In **Save this rehearsal as a draft?**, tap **Save draft**. **Discard** throws it away, the :x: (**Keep editing**) goes back.',
            'To finish it, open the draft from Drafts on the Home screen, or from its day in the calendar.',
            'To throw away a draft you reopened, close the wizard and tap **Delete draft**.',
          ],
        },
        {
          type: 'note',
          tone: 'privacy',
          text: 'Only you can see your drafts. Members get nothing until you create the rehearsal.',
        },
        {
          type: 'p',
          text: 'If saving fails, the wizard stays open and the rehearsal is also kept as a draft, so nothing you typed is lost.',
        },
        {
          type: 'devices',
          rows: [{ devices: ['tablet'], text: 'On a tablet the one-screen composer has its own save-as-draft button in the header.' }],
        },
      ],
    },
    {
      id: 'recurring-rehearsals',
      title: 'Recurring rehearsals',
      summary: 'How weekly, biweekly and monthly rehearsals appear and behave.',
      roles: ['admin', 'member'],
      kind: 'reference',
      keywords: ['weekly rehearsal', 'repeat', 'every week', 'series', 'biweekly', 'monthly'],
      related: ['create-a-rehearsal', 'delete-a-rehearsal', 'answer-a-rehearsal-invite'],
      body: [
        {
          type: 'p',
          text: 'When you set a **Recurrence** other than **One time**, BandWith saves one rehearsal with a repeat rule. The **Upcoming** list shows the series once: one card with :refresh: and how often it repeats, the **NEXT** date big and the two after it. A date moved on its own (**MOVED TO …**) or canceled (**DATE CANCELED**) has its own card. Home shows only the next date. The month grid shows every date, up to two years ahead: the next one in the rehearsal color, the later ones outlined with :refresh: (**repeat** in the legend). On the rehearsal page, **UPCOMING DATES** lists the next 8 (**SHOW MORE** for the rest); tap a date to open it. Admins tap ⋯ on a date to **Move this date** or **Cancel this date** alone, or tap **EDIT THE WHOLE SERIES**. Under **Recurrence**, **Ends** sets when the series stops: **Never**, **On a date**, or **After…** a number of times. A new series ends after 3 months, and the line under it says what that makes, for example 13 rehearsals · EVERY TUESDAY · Dec 22 – Mar 16. Two weeks before a series ends, admins see “This series ends …” on Home: **Extend** adds 3 months.',
        },
        {
          type: 'table',
          head: ['Recurrence', 'Shown on the rehearsal'],
          rows: [
            ['One time', 'no cadence chip: just REHEARSAL'],
            ['Weekly', 'EVERY {day}, for example EVERY TUESDAY'],
            ['Biweekly', 'EVERY OTHER {day}'],
            ['Monthly', 'MONTHLY'],
          ],
        },
        {
          type: 'note',
          tone: 'warning',
          text: 'All dates of a series share the same rehearsal: one roster, one answer per member, one setlist. Editing it changes every date. Two things can be done to one date alone: deleting it (**Delete this date**, see [[delete-a-rehearsal]]) and moving it: when you change the date, **Move which dates?** offers **Only this date** or **The whole series**.',
        },
      ],
    },
    {
      id: 'the-rehearsal-page',
      title: 'The rehearsal page',
      summary: 'What a rehearsal shows to admins and to members.',
      roles: ['admin', 'member'],
      kind: 'reference',
      keywords: ['rehearsal detail', 'attendance', 'studio cost', 'focus songs', 'Live'],
      related: ['answer-a-rehearsal-invite', 'edit-a-rehearsal', 'event-and-rehearsal-chats', 'rehearsal-songs-and-prep-tasks', 'stage-mode'],
      body: [
        {
          type: 'p',
          text: 'Open a rehearsal from the **Calendar** or Home. Its page is blue, the rehearsal color, and has these parts:',
        },
        {
          type: 'list',
          items: [
            '**Are you coming?**: the answer card for invited members (see [[answer-a-rehearsal-invite]]).',
            '**Open Live**, the play button at the top right (in the side rail on a dual-screen device), on upcoming rehearsals (on the rehearsal day it is the big button at the bottom instead): the focus songs with lyrics, chords and the beat light, the admin leading. See [[stage-mode]].',
            'Time tiles: **START**, **END** and **LENGTH** (how many hours). The place is under the title, with **MAP**.',
            '**Stage manager**, under the focus songs (admins): let one member play the songs\' audio and move everyone\'s screen for this rehearsal only. See [[stage-manager]].',
            '**ATTENDANCE**: who is invited and what they answered.',
            '**FOCUS SONGS**: up to eight songs, with **+ {count} MORE** and **SETLIST** to see the whole list.',
            '**NOTES FOR THE BAND**: the rehearsal\'s goal or note, when there is one (the per-song notes are under **REHEARSAL NOTES**).',
            '**TO-DOS**: what to prepare, who does it, and how many are done. Tap a to-do to tick it.',
            '**STUDIO COST**: the room, the hours, the total and **Split between {count} going**, with the amount **EACH**.',
            'At the bottom: **REHEARSAL CHAT** for admins, and for members who answered going. In **Options** (…): **Add to calendar**, plus **Delete this rehearsal** for admins (who change everything else with **EDIT** on each part) or **Drop out of this rehearsal** for members.',
          ],
        },
        {
          type: 'roles',
          rows: [
            { role: 'admin', text: 'Sees everything above, including **STUDIO COST**, and can edit or delete the rehearsal.' },
            { role: 'member', text: 'Sees the rehearsal only when the admin put them on the roster. Sees times, room, attendance, focus songs, notes and to-dos. The studio cost section is not shown to members. Leaving is in **Options**.' },
            { role: 'deputy', text: 'A sub booked for the gig sees the rehearsals made for it: the invite, a new date, time or place and a cancellation, in the app or by email. If the rehearsal repeats, they see how often and until when, and every date goes in their calendar. The songs are on their page; new songs reach subs on BandWith as a notification, with no email. They answer **I’ll be there** or **Can’t make it**. If they said no and the date changes, the band can ask them again. If the gig is canceled, its rehearsals are off for them too; when it is put back, they are asked again for the rehearsals still to come before it. Other band rehearsals stay hidden.' },
          ],
        },
        {
          type: 'note',
          tone: 'privacy',
          text: 'The room\'s total cost is band money and stays with admins. During a poll, members see only their share ("$12 each").',
        },
      ],
    },
    {
      id: 'answer-a-rehearsal-invite',
      title: 'Answer a rehearsal invite or drop out',
      summary: 'Tell the admin whether you are coming, change your answer, or drop out later.',
      roles: ['member'],
      kind: 'task',
      keywords: ['rsvp', 'going', "can't", 'decline rehearsal', 'drop out'],
      related: ['the-rehearsal-page', 'rehearsal-and-chat-notifications'],
      body: [
        {
          type: 'steps',
          title: 'Answer',
          items: [
            'Open the rehearsal from the "New Rehearsal" notification or from the **Calendar**.',
            'On the **Are you coming?** card, tap **GOING** or **CAN\'T**. The card says by when to answer ("Answer by … so the admin can confirm the room.").',
            'To change it later, tap **Change** on the **Your RSVP** card and pick again. If the app says the admins weren’t told yet, your answer is saved: tap **Try again** to send the notice.',
            'If you answered maybe before, the card says "Your answer was Maybe. Choose GOING or CAN\'T.": pick one.',
          ],
        },
        {
          type: 'steps',
          title: 'Drop out',
          items: [
            'Open the rehearsal and tap **Options** (the … button at the top).',
            'Tap **Drop out of this rehearsal**.',
            'At **Drop out?**, tap **Confirm drop**. The band’s admins are notified.',
          ],
        },
        { type: 'note', tone: 'tip', text: 'After you answer **CAN\'T** or drop out, the date stays in your Calendar, in gray, with **You can\'t make it**. If you can come after all, tap **I can make it** there: the band\'s admins are told.' },
        {
          type: 'devices',
          rows: [{ devices: ['duoClosed', 'duoBook', 'duoLand'], text: 'On a dual-screen phone, **Options** sits in the side rail with the other header actions.' }],
        },
      ],
    },
    {
      id: 'propose-a-rehearsal',
      title: 'Propose a rehearsal (members)',
      summary: 'Ask the admin for a rehearsal on a topic, with the days that suit you.',
      roles: ['member'],
      kind: 'task',
      keywords: ['request rehearsal', 'suggest rehearsal', 'member proposal', 'ask for rehearsal'],
      related: ['handle-a-rehearsal-proposal', 'rehearsal-polls-explained'],
      body: [
        {
          type: 'steps',
          items: [
            'Tap **Create** (the + in the bottom bar) and choose **Propose rehearsal**. In an empty **Calendar** you can also tap **Propose rehearsal**.',
            'If you are in several bands, pick the band in **Choose band**.',
            'Type a **Topic**, for example "Practice new setlist transitions". It is required.',
            'Optionally tap the **Preferred days (optional)** that suit you.',
            'Optionally add **Notes or songs (optional)**.',
            'Tap **Submit to admin**.',
          ],
        },
        {
          type: 'p',
          text: 'The band admins get a "New Rehearsal Proposal" notification and push. In the **Calendar**, the proposal shows as **Your rehearsal proposal** with **Pending admin** and **Open until** its last day: the last of your preferred days in the coming week, or 7 days without one. It stays until an admin turns it into a poll or declines it, or that day passes: then it leaves every list. If the notice couldn’t go out, the app says so: tap **Send it again**. It never makes a second proposal.',
        },
        {
          type: 'note',
          tone: 'warning',
          text: 'You can send one proposal every 7 days per band. When you have used it, the screen shows **Weekly limit reached** and the **Next available proposal** date. The limit is also checked by the server.',
        },
        {
          type: 'list',
          title: 'Edge cases',
          items: [
            'Not in a band yet: you see **Band required**, with **Create a band**.',
            'If an admin declines your proposal, you get "Rehearsal proposal declined" (a notification and a push), with the reason if they gave one, and it leaves your list.',
            'Changed your mind? Tap **Withdraw** on your proposal, then **Withdraw** again on "Withdraw your proposal?". The admins no longer see it.',
          ],
        },
        { type: 'roles', rows: [{ role: 'admin', text: 'Admins do not propose: they create the rehearsal or a poll directly. See [[create-a-rehearsal]].' }] },
      ],
    },
    {
      id: 'handle-a-rehearsal-proposal',
      title: 'Handle a member\'s rehearsal proposal',
      summary: 'Turn a member\'s proposal into an availability poll, or decline it.',
      roles: ['admin'],
      kind: 'task',
      keywords: ['proposal', 'build poll', 'decline proposal', 'dismiss proposal', 'member request'],
      related: ['propose-a-rehearsal', 'create-a-rehearsal-poll'],
      body: [
        {
          type: 'steps',
          items: [
            'Find the proposal on Home under **Your turn** (**Rehearsal proposal**) or in the **Calendar** under **Rehearsal scheduling**. Its card in the Calendar shows **Member rehearsal proposal**, **Proposed by**, the **Preferred days** and the note. You can also open it from the "New Rehearsal Proposal" notification.',
            'Tap the proposal card, or **Build poll** on it (in the notification sheet: **Build poll from proposal**). The poll builder opens with the topic as title, the note, and the preferred days preselected.',
            'Add date slots and publish as in [[create-a-rehearsal-poll]].',
            'Or tap **Decline** to close the proposal without a poll. In **Decline this proposal?**, optionally type a **Reason (optional, … will see it)**, then tap **Decline**. The member who proposed it gets "Rehearsal proposal declined" (a notification and a push) with your reason.',
            'If you do nothing, the proposal leaves the list after the day shown in **Open until**.',
          ],
        },
        {
          type: 'note',
          tone: 'tip',
          text: 'A member proposal carries no songs, place or cost. Add them in the builder before you publish.',
        },
      ],
    },

    // ───────────────────────────── Polls ─────────────────────────────
    {
      id: 'create-a-rehearsal-poll',
      title: 'Create an availability poll',
      summary: 'Offer the band a few dates and let members vote on the ones that work.',
      roles: ['admin'],
      kind: 'task',
      keywords: ['poll', 'vote', 'availability', 'find a date', 'doodle', 'date poll'],
      related: ['poll-who-votes-and-deadline', 'vote-in-a-rehearsal-poll', 'lock-in-a-poll-date', 'rehearsal-polls-explained'],
      body: [
        {
          type: 'steps',
          title: 'On a phone',
          items: [
            'Tap **Create** and choose **New rehearsal**, then switch **Scheduling mode** to **Poll availability**. The **Availability poll** builder opens.',
            'Type a **Poll title**: the field starts empty and shows a suggested title in gray, and :check: at its right uses it. Left empty, the poll gets the suggested title. If you like, add a **Goal / notes (optional)**.',
            'Under **Who votes**, tap a member to leave them out. You always vote. If the rehearsal is for a gig, pick it in **For a gig (optional)**: the subs booked for it are asked for dates too.',
            'Under **Place, cost & songs**, fill in **Location / studio** (type a few letters and pick a suggestion, or keep what you typed), the **Room cost** (the **Split** shows each person\'s share) and the **Focus songs** (tap **Add**).',
            'Add dates. With **Days of a week**, choose **This week** or **Next week**: Monday to Thursday still ahead start picked (with fewer than two left, the builder opens on next week). Change the **Include days**, set **Start** and **End**, and tap **Add selected days to poll**. Each day shows how many members are free. With **One date**, pick a **Candidate date**, **Start** and **End**, and tap **Add slot to poll**.',
            'Check the **Candidate slots**. Remove one with **Remove slot**, or tap **Clear all**.',
            'Optionally set **Vote by**: a day and a time (see [[poll-who-votes-and-deadline]]). :x: beside the day removes it.',
            'A line over **Publish poll** says how many members get a notification to vote. Tap **Publish poll**. If no slot was added yet, the days picked are offered: the empty list says which.',
          ],
        },
        {
          type: 'p',
          text: 'Every member asked to vote gets a "Vote on Rehearsal Times" notification and push. The poll appears on Home under **Your turn** as **Pick a rehearsal date**, and in the **Calendar** under **Rehearsal scheduling** as **Poll · Active**.',
        },
        {
          type: 'p',
          text: 'Started from **New rehearsal**? The poll keeps what you set there: the title, place, notes, the day and times (as the first slot), the people picked, the songs and the room cost. **Already set** at the top lists them. Changed your mind? **Back** (at the top or bottom, or your phone\'s Back) returns to the rehearsal form with all of it, and with the to-dos, repeat and session type you had set. **Close** leaves the builder. If you changed anything, you are asked first (Back asks too when more dates than the first would be lost): **Discard this poll?** Tap **Keep editing** or **Discard**. With no changes it simply closes. Polls have no drafts.',
        },
        {
          type: 'list',
          title: 'What stops publishing',
          items: [
            'No slot: "Add at least one candidate time slot for members to vote on."',
            'A vote-by day after the first slot: "Pick a day before the first slot".',
            'Adding the same day and start time twice: "This slot is already added."',
          ],
        },
        { type: 'p', text: 'If the notice couldn’t go out, the app says so: tap **Send it again**. It never makes a second poll.' },
        {
          type: 'devices',
          rows: [
            {
              devices: ['tablet'],
              text: 'On a tablet the poll is a one-screen composer, **New rehearsal** with "Poll · members vote on dates". Cards: **Session & roster**, **Candidate slots** (a week strip colored by how many members are free; tap a day to add it with the chosen times), **Place, cost & songs** and **Vote deadline & note**. A **Live preview** shows the slots "As members vote", with the **Top pick**.',
            },
          ],
        },
        { type: 'shot', id: 'shot-poll-builder', caption: 'The availability poll builder.' },
        {
          type: 'note',
          tone: 'privacy',
          text: 'The free counts come from everyone\'s calendars, but only the number is shown ("4 of 5 free"), never who is busy or why. **Who\'s free** in the Calendar adds only the days members marked busy themselves and the band\'s own dates.',
        },
      ],
    },
    {
      id: 'poll-who-votes-and-deadline',
      title: 'Who votes and the vote-by deadline',
      summary: 'Limit a poll to some members and tell them when to answer.',
      roles: ['admin', 'member'],
      kind: 'reference',
      keywords: ['invite list', 'invitees', 'deadline', 'vote by', 'who votes'],
      related: ['create-a-rehearsal-poll', 'vote-in-a-rehearsal-poll'],
      body: [
        {
          type: 'p',
          text: 'By default every active member is asked to vote. When you leave someone out under **Who votes**, the poll has an invite list.',
        },
        {
          type: 'list',
          items: [
            'Only invited members get the poll and can vote. Members you leave out don’t receive it and can’t open it: the server keeps it from them.',
            'Admins of the band always see the poll. An admin who is not on the list opens it read-only, marked **Not invited**. The admin who publishes it is always on the list.',
            'When you lock in a date, only the invited members are put on the rehearsal: you too if you were invited or voted. Either way you manage it.',
            'The share of the room cost is divided by the number of people asked to vote.',
          ],
        },
        {
          type: 'p',
          text: '**Vote by** is a day between today and the first candidate slot, plus a time (6 PM unless you change it). Members see "Vote by Fri, Dec 11, 6 PM" in the poll.',
        },
        {
          type: 'note',
          tone: 'warning',
          text: 'At the vote-by time voting closes: the poll shows **Voting closed** and "Voting has closed. An admin will lock in a date." The server refuses later votes. Admins can still lock in a date.',
        },
      ],
    },
    {
      id: 'vote-in-a-rehearsal-poll',
      title: 'Vote in an availability poll',
      summary: 'Tap the dates that work for you, or say that none do.',
      roles: ['member', 'admin'],
      kind: 'task',
      keywords: ['vote', 'availability', 'pick dates', 'none of these work', 'poll'],
      related: ['poll-who-votes-and-deadline', 'lock-in-a-poll-date', 'rehearsal-polls-explained'],
      body: [
        {
          type: 'steps',
          title: 'From the poll card',
          items: [
            'On Home, under **Your turn**, tap **Pick a rehearsal date** (or its **Vote** button); or find the **Poll · Active** card in the **Calendar** and tap **Vote now**: the vote opens. A badge says **Voted** or **None work** once you answered.',
            'Tap each date pad that works for you. Tap it again to take the vote back. You can pick several dates.',
            'Tap **Details** to see every date with "{count}/{total} available", the **Top pick** and who voted. After you vote, the details close by themselves ("Closing in …s"); tap **Keep open** to stop that.',
            'If you voted and no date works after all, tap **None work** in the details.',
          ],
        },
        {
          type: 'steps',
          title: 'From the notification',
          items: [
            'Tap the "Vote on Rehearsal Times" push, or the notification in the bell, and tap **Vote now**.',
            'In **Rehearsal availability**, under **Select the dates that work for you**, tap the dates you can make.',
            'Tap **Done**. If none of the dates work, tap **None work** instead.',
          ],
        },
        {
          type: 'p',
          text: '**None work** clears your votes and tells the admin that no date suits you: admins see "No date works for …". Voting for a date later replaces that answer. If it can’t be sent, your votes stay as they were: "Not sent. Your votes are still here." with **Try again**.',
        },
        {
          type: 'list',
          title: 'What you see while voting',
          items: [
            'If the rehearsal repeats, how: for example "Repeats every week until Mar 16". Your vote is for the first date only.',
            'Place and your share of the room ("Blackbox Studios · $12 each") and the focus songs.',
            '"{answered} of {total} answered", and the vote-by date when there is one.',
            'Under **Responses**, who voted for which date, once someone has voted.',
          ],
        },
        {
          type: 'note',
          tone: 'tip',
          text: 'Votes update live for everyone. With no signal your vote stays on your device (**Saved on this device, sent when you’re back online.**) and is sent when the connection is back. If the vote has closed meanwhile, it doesn’t count and the app tells you.',
        },
        { type: 'shot', id: 'shot-poll-card', caption: 'An active poll with its date pads and details.' },
        {
          type: 'devices',
          rows: [
            {
              devices: ['duoLaptop'],
              text: 'In Laptop pose the vote sheet puts members and days on the top screen, and your day pads with **Lock {day}** / **Lock a date** and **Done** on the bottom screen.',
            },
          ],
        },
      ],
    },
    {
      id: 'lock-in-a-poll-date',
      title: 'Lock in a date and create the rehearsal',
      summary: 'Pick the winning date of a poll; BandWith creates the rehearsal and tells the band.',
      roles: ['admin'],
      kind: 'task',
      keywords: ['finalize poll', 'confirm date', 'close poll', 'lock in', 'winner'],
      related: ['vote-in-a-rehearsal-poll', 'the-rehearsal-page', 'answer-a-rehearsal-invite'],
      body: [
        {
          type: 'steps',
          items: [
            'On the poll card, tap **Details · Lock in**. In the notification sheet, look under **Responses · Lock in a date**.',
            'Next to the date you want (often the **Top pick**), tap **Lock in**.',
            'Check the **Rehearsal location**. It starts with the place set in the poll, or empty: left empty, the rehearsal\'s place is TBD and its page asks for it later.',
            'Tap **Confirm rehearsal**. The line under it says how many invited members get the rehearsal in their calendar.',
          ],
        },
        {
          type: 'list',
          title: 'What happens',
          items: [
            'A confirmed rehearsal is created on that date and time, with the poll title, place and note.',
            'The room cost becomes the rehearsal\'s studio cost, and the focus songs become its setlist. If the songs couldn’t be saved, the rehearsal’s page says how many are missing, with **Try again**.',
            'The invited members are put on the rehearsal. Who voted for the date you picked is already marked as going and is not asked again; the others answer as usual ([[answer-a-rehearsal-invite]]). You are marked as going. If the poll was for a gig, the rehearsal is for that gig and its booked subs are invited.',
            'If the rehearsal repeats, a vote is not a yes for the whole series: everyone but you is asked once for all its dates, and the notification says how often it repeats and until when.',
            'The poll is closed and leaves Home and the Calendar. Everyone on the rehearsal gets a "Rehearsal Confirmed!" notification and a push.',
          ],
        },
        {
          type: 'note',
          tone: 'tip',
          text: 'If another admin locked the poll in a moment before you, you see "This poll was already locked in or closed." and no second rehearsal is created.',
        },
      ],
    },
    {
      id: 'delete-a-rehearsal-poll',
      title: 'Delete a poll',
      summary: 'Remove a poll and all its dates and votes.',
      roles: ['admin'],
      kind: 'task',
      keywords: ['remove poll', 'cancel poll', 'poll canceled'],
      related: ['create-a-rehearsal-poll', 'handle-a-rehearsal-proposal'],
      body: [
        {
          type: 'steps',
          items: [
            'Open the poll\'s **Details · Lock in**, or open it from its notification.',
            'Tap **Delete poll**.',
            'In **Delete rehearsal poll?**, tap **Delete poll** again, or **Cancel**.',
            'If it can’t be deleted (no connection), nothing is lost: "Not deleted. Votes are safe." The dates and votes stay; try again.',
          ],
        },
        {
          type: 'note',
          tone: 'warning',
          text: 'All proposed dates and member votes are deleted for good. This cannot be undone.',
        },
        {
          type: 'p',
          text: 'If the poll was still open, everyone who voted or was asked to vote gets "Poll cancelled: {title}" as a push, and the old "Vote on Rehearsal Times" notification leaves their inbox.',
        },
        {
          type: 'p',
          text: 'To close a member\'s proposal that has no poll yet, use **Decline** instead (see [[handle-a-rehearsal-proposal]]).',
        },
      ],
    },
    {
      id: 'rehearsal-polls-explained',
      title: 'How proposals and polls work',
      summary: 'The life of a rehearsal request, from a member\'s idea to a date in the calendar.',
      roles: ['admin', 'member'],
      kind: 'reference',
      keywords: ['poll status', 'proposal status', 'rehearsal scheduling', 'your turn'],
      related: ['propose-a-rehearsal', 'create-a-rehearsal-poll', 'vote-in-a-rehearsal-poll', 'lock-in-a-poll-date'],
      body: [
        {
          type: 'table',
          head: ['Stage', 'What it means', 'Who sees it'],
          rows: [
            ['Proposal (**Pending admin**)', 'A member asked for a rehearsal.', 'The member who proposed it and the admins.'],
            ['Poll (**Poll · Active**)', 'An admin published dates to vote on.', 'Invited members and the admins.'],
            ['Confirmed (**Rehearsal · Confirmed**)', 'A date was locked in; the rehearsal is in the calendar.', 'Everyone on the rehearsal.'],
            ['Declined, expired or deleted', 'Closed without a rehearsal (a proposal expires after the day in **Open until**).', 'Nobody: it leaves the lists.'],
          ],
        },
        {
          type: 'p',
          text: 'Polls you still have to vote on appear on Home under **Your turn**; admins also see there the proposals members sent. Your own proposal is not on Home: find it in the **Calendar**. Every open proposal and poll is at the top of the **Calendar** under **Rehearsal scheduling ({count})**. In the **Calendar** they follow the band filter.',
        },
        {
          type: 'roles',
          rows: [
            { role: 'admin', text: 'Publishes polls, turns proposals into polls, locks in dates, declines and deletes. Any admin of the band can do it, not only the one who published.' },
            { role: 'member', text: 'Proposes (one per week), votes, answers **None work**, and sees who voted for what.' },
            { role: 'deputy', text: 'Not in the band’s vote. When a poll is for a gig, the subs booked for it are asked for dates too.' },
          ],
        },
        {
          type: 'devices',
          rows: [
            {
              devices: ['duoLaptop'],
              text: 'In Laptop pose, the Home "Band desk" lists polls you have not voted on and proposals waiting for a poll; tap one to open it.',
            },
          ],
        },
      ],
    },

    // ───────────────────────────── Chat ─────────────────────────────
    {
      id: 'the-chat-inbox',
      title: 'The chat inbox',
      summary: 'All your band, event and direct chats in one list.',
      roles: ['admin', 'member'],
      kind: 'reference',
      keywords: ['messages', 'inbox', 'chat list', 'unread', 'search messages'],
      related: ['start-a-chat', 'send-and-reply-to-messages', 'delete-a-chat', 'who-can-message-whom'],
      body: [
        {
          type: 'p',
          text: 'Tap **Chat** in the bottom bar. The badge on the tab counts unread messages.',
        },
        {
          type: 'list',
          items: [
            'Filter with **ALL**, **DIRECT**, **BANDS** or **EVENTS**. Each filter shows its own unread count.',
            'Chats with unread messages come first. A row shows the name (" · Band" for the band chat), the time, the last message, and either the unread count or the ticks of your own last message.',
            'Each band you are in has its band chat in the list from the start, even before anyone writes ("Say hi to the band"): tap it to open it.',
            'If you are in two or more bands, a row also shows which band it belongs to.',
            'A green dot on a direct chat means that person is online.',
            'Type at least two letters in **Search chats…** to find chats, people and words in messages: results are grouped as **CHATS**, **PEOPLE** and **MESSAGES**. Tap a message to open its chat at that message, highlighted, even if it is far back. Tap **Clear search** to go back.',
            'Swipe a chat to the left and tap **Remove** to take it off your list. Everyone else keeps the conversation ([[delete-a-chat]]).',
            'Start a new chat with the pencil button (**New chat**) at the top ([[start-a-chat]]).',
          ],
        },
        { type: 'shot', id: 'shot-chat-inbox', caption: 'The chat inbox with the type filters.' },
        {
          type: 'devices',
          rows: [
            { devices: ['tablet', 'duoBook', 'duoLand'], text: 'The list and the open conversation sit side by side; the open chat is highlighted in the list.' },
            { devices: ['duoClosed', 'duoBook', 'duoLand'], text: 'On a dual-screen phone the search field lives in the side rail.' },
          ],
        },
        {
          type: 'note',
          tone: 'tip',
          text: 'In solo mode (no band) there is no band chat: the **Chat** tab shows only while you still have a chat, for example a direct chat kept after leaving a band.',
        },
      ],
    },
    {
      id: 'start-a-chat',
      title: 'Start a chat',
      summary: 'Open the band chat, an event chat, or a direct message.',
      roles: ['admin', 'member'],
      kind: 'task',
      keywords: ['new chat', 'message someone', 'dm', 'direct message', 'band chat'],
      related: ['who-can-message-whom', 'event-and-rehearsal-chats', 'the-chat-inbox'],
      body: [
        {
          type: 'steps',
          items: [
            'In **Chat**, tap the pencil button (**New chat**) at the top.',
            'Pick the **Chat type**: **DIRECT**, **BAND** or **EVENT**. The sheet opens on **BAND**.',
            'Search and select a person (**Search admins…** or **Search members…**), a band (**Search bands…**) or an event (**Search events…**).',
            'Tap the button at the bottom: **Message {name}** or **Open {name} chat**.',
          ],
        },
        {
          type: 'p',
          text: 'If the chat already exists, BandWith opens it instead of making a second one. A band has one band chat with every active member; an event has one chat with its lineup.',
        },
        {
          type: 'p',
          text: 'You can also message someone from the band\'s member list: open the member and tap the message button. It appears only when one of you is an admin.',
        },
        {
          type: 'roles',
          rows: [
            { role: 'admin', text: '**DIRECT** lists every member of your bands. **EVENT** lists the events of the bands you run: upcoming ones first (the soonest on top), then a button that shows the past ones.' },
            { role: 'member', text: '**DIRECT** lists the band **Admins**: to reach another member, write in the band chat (**Open band chat**). **EVENT** lists only the events you are on and did not decline.' },
          ],
        },
      ],
    },
    {
      id: 'send-and-reply-to-messages',
      title: 'Send, reply and mention',
      summary: 'Write messages, answer a specific message, mention someone, and read older messages.',
      roles: ['admin', 'member'],
      kind: 'task',
      keywords: ['send message', 'reply', 'quote', 'mention', '@', 'older messages', 'offline', 'file', 'attachment', 'pdf', 'link'],
      related: ['message-receipts-and-online-status', 'the-chat-inbox'],
      body: [
        {
          type: 'steps',
          title: 'Send',
          items: [
            'Open a chat and tap **Write a message…** at the bottom.',
            'Type your message and tap **Send message**. The box grows as you write and keeps line breaks, so a pasted address or set list stays as it is. On a keyboard, Enter sends and Shift+Enter starts a new line; on a touch screen, Return starts a new line.',
          ],
        },
        {
          type: 'steps',
          title: 'Send a file or a link',
          items: [
            'Tap **Attach a file** (the paper clip next to the message box) and pick a PDF, Word, Excel, PowerPoint or text file, a picture, a recording or a video. Documents can be up to 5 MB, audio and video up to 25 MB.',
            'The message shows the file with its name, its size and **Open** (**Play** for audio and video). Tap it: the file opens inside the app, over the chat, and **Close** brings you back to the same message. A PDF shows its pages right there; on many phones and tablets, **Zoom in** and **Zoom out** change their size. Where you see an **Open** button instead, it opens in a preview. Word, Excel and PowerPoint files open in a preview or in the app that reads them; in a browser, **Download** them.',
            'A file too large says so before anything is sent, for example "Stage plan.pptx is 8 MB. The limit is 5 MB." Tap **Send a link instead** and paste a link to it (Dropbox, Google Drive…).',
            'A link that starts with https:// in a message can be tapped: on a phone or tablet it opens inside the app, and closing it brings you back; on a computer, in a new tab. Maps, WhatsApp and payment links open in their own app.',
          ],
        },
        {
          type: 'steps',
          title: 'Reply to one message',
          items: [
            'On a phone or tablet, swipe the message to the right, or hold its bubble and tap **Reply**. With a mouse, hover over it and click **Reply to message**.',
            'The composer shows **Replying to {name}**. Type and send. Tap **Cancel reply** to stop.',
          ],
        },
        {
          type: 'steps',
          title: 'Mention someone',
          items: [
            'Type @ and the start of a name.',
            'Tap the person in the suggestions (Enter picks the first one). The name is shown in bold.',
          ],
        },
        {
          type: 'list',
          title: 'Good to know',
          items: [
            'In band and event chats each message shows the sender\'s name, with " · Admin" for admins.',
            'The chat loads the latest 50 messages. Scroll up and tap **Load earlier messages** for more.',
            'There are no reactions or editing yet. To delete one of your own messages for everyone, hold it (with a mouse, hover over it and click the … button), tap **Delete for everyone** and confirm. Everyone then sees **Message deleted** in its place.',
            'To report somebody else\'s message or file to us, hold it (with a mouse, right-click it) and tap **Report**: nobody in the band is told who reported it. To stop getting a person\'s messages, open their card in **Members** and tap **Block**. To undo it: Settings › **Privacy & account** › **Blocked people**.',
            'Without a connection, messages, photos and files stay in the chat marked **Waiting for connection** and are sent by themselves when you are back online, also if you close the chat or the app. Something that could not be sent says **Not sent**: tap **Try again** or **Delete**. The latest messages of a chat you have opened can be read again with no signal.',
            'The person you mention gets a "{name} mentioned you" notification.',
          ],
        },
        {
          type: 'devices',
          rows: [{ devices: ['duoLaptop'], text: 'In Laptop pose the messages fill the top screen and the composer opens on the bottom screen.' }],
        },
      ],
    },
    {
      id: 'event-and-rehearsal-chats',
      title: 'Event and rehearsal chats',
      summary: 'A chat for the people on one gig or rehearsal, with its times pinned at the top.',
      roles: ['admin', 'member'],
      kind: 'reference',
      keywords: ['event chat', 'gig chat', 'rehearsal chat', 'lineup chat', 'event strip'],
      related: ['start-a-chat', 'gig-workspace', 'the-rehearsal-page'],
      body: [
        {
          type: 'steps',
          title: 'Open it',
          items: [
            'Open the gig or rehearsal.',
            'Tap **EVENT CHAT** (on a gig) or **REHEARSAL CHAT** (on a rehearsal).',
          ],
        },
        {
          type: 'p',
          text: 'The chat includes the event\'s lineup (everyone who did not decline) and the band admins. People added to the lineup later join it when the next message is sent.',
        },
        {
          type: 'p',
          text: 'A strip at the top shows the event: title, **Today** / **Tomorrow** or the date, **Load-in {time}** (or **Start {time}**) and the place, plus **Canceled** or **Past event** when that applies. Tap it to open the event.',
        },
        {
          type: 'note',
          tone: 'privacy',
          text: 'The strip and the side pane show logistics only: times, place and status. Never the fee or the client.',
        },
        {
          type: 'roles',
          rows: [
            { role: 'admin', text: 'Can open the chat of any event of the band.' },
            { role: 'member', text: 'Sees the chat button only after answering going. Members who decline lose access: "You can only message in events you are participating in."' },
          ],
        },
        {
          type: 'devices',
          rows: [
            {
              devices: ['tablet', 'duoBook', 'duoLand'],
              text: 'With two panes (a tablet in landscape, or a dual-screen phone open), a context pane beside the thread shows the times (**Load in**, **Soundcheck**, **Show**, **Out**), the place, the status, **In this chat · Lineup {count}/{total}** and who is online, with **Open gig**.',
            },
          ],
        },
        { type: 'shot', id: 'shot-event-chat', caption: 'An event chat with the event strip. On a tablet, the context pane is beside it.' },
        {
          type: 'note',
          tone: 'tip',
          text: 'Personal gigs have no chat: "Event chats are available for band events."',
        },
      ],
    },
    {
      id: 'who-can-message-whom',
      title: 'Who can message whom',
      summary: 'The chat rules for admins, members and subs.',
      roles: ['admin', 'member', 'deputy'],
      kind: 'reference',
      keywords: ['chat rules', 'permissions', 'messaging restricted', 'cannot message'],
      related: ['start-a-chat', 'event-and-rehearsal-chats'],
      body: [
        {
          type: 'table',
          head: ['Chat', 'Admin', 'Member'],
          rows: [
            ['Band chat', 'Yes, in bands you are active in', 'Yes, in bands you are active in'],
            ['Event chat', 'Any event of your band', 'Only events you are on and did not decline'],
            ['Direct message', 'Anyone in your bands', 'Only admins of a band you share'],
          ],
        },
        {
          type: 'p',
          text: 'Two members cannot message each other directly; they talk in the band or event chat. The rules are checked when you start a chat and each time you send.',
        },
        {
          type: 'p',
          text: 'When a rule stops you, the composer is replaced by a lock with the reason, for example "Direct messaging is only available with band admins." or "You no longer have access to this chat." (after you left the band or were taken off the gig).',
        },
        {
          type: 'roles',
          rows: [
            { role: 'deputy', text: 'Subs are not band members, so they are in no band, event or direct chat. The band reaches them through sub requests ("Ask in the app"), and they answer in Sub gigs. See [[deputy-in-the-app]].' },
          ],
        },
        {
          type: 'note',
          tone: 'privacy',
          text: 'A direct chat stays between its two people. BandWith never reuses it for a conversation with someone else, so nobody else can read that history.',
        },
      ],
    },
    {
      id: 'message-receipts-and-online-status',
      title: 'Ticks, read receipts and online status',
      summary: 'What the clock, single tick and double ticks mean.',
      roles: ['admin', 'member'],
      kind: 'reference',
      keywords: ['ticks', 'read receipt', 'delivered', 'seen', 'online'],
      related: ['send-and-reply-to-messages', 'the-chat-inbox'],
      body: [
        {
          type: 'table',
          head: ['Mark', 'Meaning'],
          rows: [
            ['Clock (**Sending**)', 'Your message is on its way.'],
            ['One tick (**Sent**)', 'Saved on the server.'],
            ['Two gray ticks (**Delivered**)', 'It reached the other people\'s phones.'],
            ['Two colored ticks (**Read**)', 'They opened the chat after your message.'],
          ],
        },
        {
          type: 'p',
          text: 'In band and event chats the ticks change only when everyone has received or read the message. People who joined after it was sent do not count.',
        },
        {
          type: 'steps',
          title: 'See who read your message',
          items: [
            'In a band or event chat, hold your own message (with a mouse, hover over it and click the … button).',
            'The menu shows **Message info** with "Read by {count} of {total}". Tap it.',
            'The sheet lists who it was **Read by**, who it was **Delivered to**, and who it is **Not delivered yet**.',
          ],
        },
        {
          type: 'p',
          text: 'The header of a direct chat shows **Online** or **Offline**. Group chats show "{count} members · {count} online": tap it (or **Options**, then **People in this chat**) to see everyone in the chat, who is an admin and who is online. In an event chat each person also shows their answer to the gig.',
        },
      ],
    },
    {
      id: 'delete-a-chat',
      title: 'Remove a chat from your list',
      summary: 'Tidy your chat list without touching anyone else\'s messages.',
      roles: ['admin', 'member'],
      kind: 'task',
      keywords: ['delete conversation', 'clear chat', 'remove chat', 'hide chat', 'delete message', 'erase messages'],
      related: ['the-chat-inbox'],
      body: [
        {
          type: 'steps',
          items: [
            'In the chat list, swipe the chat to the left and tap **Remove**. Or open the chat, tap **Options** (…) at the top right, then **Remove from my list**.',
            'Confirm with **Remove**, or tap **Cancel**.',
          ],
        },
        {
          type: 'table',
          head: ['What you do', 'What happens'],
          rows: [
            ['Remove a chat from your list', 'Only your list changes. Everyone else keeps every message, yours included.'],
            ['Delete one of your own messages for everyone', 'Everyone in the chat sees "Message deleted" in its place. Only your own messages can be deleted ([[send-and-reply-to-messages]]).'],
          ],
        },
        {
          type: 'note',
          tone: 'tip',
          text: 'A removed chat comes back when someone writes, with only the new messages. Deleting a message for everyone cannot be undone.',
        },
      ],
    },
    {
      id: 'rehearsal-and-chat-notifications',
      title: 'Notifications for rehearsals, polls and chat',
      summary: 'Which actions notify whom, and which ones also send a push.',
      roles: ['admin', 'member'],
      kind: 'reference',
      keywords: ['push', 'notification', 'alerts', 'bell', 'badge', 'reminder', 'day before', 'poll canceled'],
      related: ['answer-a-rehearsal-invite', 'vote-in-a-rehearsal-poll', 'send-and-reply-to-messages'],
      body: [
        {
          type: 'table',
          head: ['When', 'Who is told', 'Push'],
          rows: [
            ['A member proposes a rehearsal', 'The band admins', 'Yes'],
            ['An admin publishes a poll', 'The members asked to vote', 'Yes'],
            ['A date is locked in', 'The people put on the rehearsal', 'Yes'],
            ['An open poll is deleted', 'Who voted or was asked to vote', 'Yes'],
            ['A rehearsal is created, or you are added to one', 'The invited members', 'Yes'],
            ['Date, time or place changes', 'The people on the rehearsal, and the band’s admins', 'Yes'],
            ['Only the name or the notes change', 'The people on the rehearsal, and the band’s admins', 'No, inbox only'],
            ['A rehearsal is deleted', 'The people on the rehearsal, and the band’s admins', 'Yes'],
            ['The day before, from 10 AM in the band’s time zone: "Rehearsal tomorrow: {title}" with the start time and place', 'Who did not say no (with no roster, the whole band); a repeating rehearsal, for each date', 'Yes'],
            ['A member drops out or answers', 'The band’s admins', 'Yes for dropping out'],
            ['A new chat message', 'Everyone else in the chat', 'Yes'],
          ],
        },
        {
          type: 'list',
          items: [
            'Tapping a poll notification opens the vote sheet; a rehearsal notification opens the rehearsal; a chat notification opens the chat.',
            'When you open the app with a poll or proposal you haven\'t answered, BandWith shows it once in a small pop-up.',
            'No push arrives for a chat you have open on screen. Opening a chat marks its notifications as read.',
            'To quiet one busy chat, open it, tap **Options** and **Mute this chat**: its messages still reach the bell, but your phone doesn\'t ring, except when someone mentions you. **Unmute this chat** turns it back on.',
            'If the notification belongs to another of your bands, the app asks whether to switch band first.',
            'Turn all pushes off in **Settings** with **Push notifications** ("Gig invites, polls, chat messages"). The bell keeps every notification: opening one marks it read, only **Delete** or **Clear** remove it.',
          ],
        },
      ],
    },
  ],

  faq: [
    {
      q: 'Can a member create a rehearsal?',
      a: 'No. Members tap **Propose rehearsal** and the admins decide. Admins schedule it directly or run a poll.',
      roles: ['member'],
    },
    {
      q: 'Why can I send only one rehearsal proposal a week?',
      a: 'To keep band scheduling focused, each member can propose once every 7 days per band. The screen shows the next date you can propose.',
      roles: ['member'],
    },
    {
      q: 'Why does a poll say Not invited?',
      a: 'You are an admin of the band, and the admin who published the poll left you out under **Who votes**. You can read the poll, but only invited members vote on it. Members who were left out don’t see the poll at all.',
      roles: ['admin'],
    },
    {
      q: 'Does the poll close at the vote-by time?',
      a: 'Yes, for voting: after the vote-by time the poll shows **Voting closed** and no one can vote. An admin then locks in a date or deletes the poll.',
    },
    {
      q: 'Can members see what the rehearsal room costs?',
      a: 'During a poll they see only their share ("$12 each"). The total studio cost on the rehearsal page is shown to admins only.',
    },
    {
      q: 'Can I message another member directly?',
      a: 'Only if one of you is an admin of a band you share. Otherwise use the band chat or the event chat.',
      roles: ['member'],
    },
    {
      q: 'Why can I not open the rehearsal chat?',
      a: 'Members see **REHEARSAL CHAT** after answering **GOING**. If you declined, you no longer have access.',
      roles: ['member'],
    },
    {
      q: 'Can I edit or delete one message, or send a photo?',
      a: 'You can delete your own messages for everyone: hold the message, then tap Delete for everyone. To send a photo or another file, tap **Attach a file** (the paper clip next to the message box). Editing a message is not available.',
    },
    {
      q: 'If I remove a chat from my list, do the others lose the conversation?',
      a: 'No. Removing a chat only takes it off your list. Everyone else keeps every message, yours included.',
    },
    {
      q: 'What happens to messages I send without a connection?',
      a: 'They wait in the chat, marked Waiting for connection, and are sent by themselves when the connection is back. A message the server refuses says Not sent, with a way to try again.',
    },
    {
      q: 'Can subs use the chat?',
      a: 'No. Subs are not band members. The band contacts them through sub requests in the app.',
      roles: ['deputy'],
    },
  ],

  glossary: [
    { term: 'Rehearsal proposal', definition: 'A member\'s request for a rehearsal, with a topic and preferred days. It waits for an admin until its last preferred day.', see: 'propose-a-rehearsal' },
    { term: 'Availability poll', definition: 'A list of candidate dates the band votes on before an admin picks one.', see: 'create-a-rehearsal-poll' },
    { term: 'Candidate slot', definition: 'One date with a start and end time offered in a poll.', see: 'create-a-rehearsal-poll' },
    { term: 'Scheduling mode', definition: 'The switch between **Schedule directly** and **Poll availability** when an admin starts a new rehearsal.', see: 'create-a-rehearsal' },
    { term: 'Who votes', definition: 'The members asked to vote on a poll. Leaving someone out makes an invite list.', see: 'poll-who-votes-and-deadline' },
    { term: 'Vote by', definition: 'The day and time a poll stops taking votes. After it the poll shows Voting closed.', see: 'poll-who-votes-and-deadline' },
    { term: 'Top pick', definition: 'The poll date with the most votes so far.', see: 'vote-in-a-rehearsal-poll' },
    { term: 'None work', definition: 'A poll answer meaning no offered date suits you. It clears your votes and tells the admin.', see: 'vote-in-a-rehearsal-poll' },
    { term: 'Lock in', definition: 'Choosing the winning date of a poll, which creates the rehearsal.', see: 'lock-in-a-poll-date' },
    { term: 'Free count', definition: 'How many members have nothing else in their calendars at a time, for example "4 of 5 free". Only the number is shown.', see: 'create-a-rehearsal-poll' },
    { term: 'Focus songs', definition: 'The songs to work on at a rehearsal. They become the rehearsal setlist.', see: 'rehearsal-songs-and-prep-tasks' },
    { term: 'Session type', definition: 'Full Band, Vocals, Rhythm, Acoustic or Other: it names the rehearsal and preselects the roster.', see: 'create-a-rehearsal' },
    { term: 'Band chat', definition: 'The one chat every active member of a band is in.', see: 'start-a-chat' },
    { term: 'Event chat', definition: 'The chat of one gig or rehearsal, for its lineup and the admins.', see: 'event-and-rehearsal-chats' },
    { term: 'Event strip', definition: 'The bar at the top of an event chat with the date, load-in or start time and the place.', see: 'event-and-rehearsal-chats' },
    { term: 'Receipt ticks', definition: 'The marks next to your messages: sending, sent, delivered, read.', see: 'message-receipts-and-online-status' },
  ],

  shots: [
    {
      id: 'shot-rehearsal-wizard',
      how: 'Home. Tap Create (the + in the bottom bar), then New rehearsal. Stay on step 1 (SESSION & ROSTER) with Full Band selected.',
      role: 'admin',
      viewport: 'phone',
    },
    {
      id: 'shot-poll-builder',
      how: 'Home. Tap Create (the + in the bottom bar), then New rehearsal. In Scheduling mode tap Poll availability. In Days of a week tap Add selected days to poll, then scroll so Candidate slots is visible.',
      role: 'admin',
      viewport: 'phone',
    },
    {
      id: 'shot-poll-card',
      how: 'Calendar. Under Rehearsal scheduling, find the poll "Extra rehearsal next week". Tap Details · Lock in to expand the dates.',
      role: 'admin',
      viewport: 'phone',
    },
    {
      id: 'shot-chat-inbox',
      how: 'Tap Chat in the bottom bar. Leave the ALL filter on.',
      role: 'admin',
      viewport: 'phone',
    },
    {
      id: 'shot-event-chat',
      how: 'Tap Chat, then the event chat "Rooftop Session". Landscape 1180x820 so the context pane shows beside the thread.',
      role: 'admin',
      viewport: 'tablet',
    },
  ],
};

export default together;
