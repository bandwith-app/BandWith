import type { AreaModule } from './types';

/**
 * Members, subs & gear. Derived from BandMembersView, components/band/**,
 * components/deputy/**, deputyClaim.ts, sub.html, InventoryView,
 * components/gear/**, gearKits.ts, assetStatus.ts, permissions.ts and the
 * row-level security in supabase/migrations (073 baseline and later).
 */
const people: AreaModule = {
  area: {
    id: 'people',
    title: 'Members, subs & gear',
    intro: 'Who is in the band, who stands in when someone can’t play, the gear you take to gigs, and who can see what.',
    icon: 'people',
  },

  articles: [
    // ── Members ──────────────────────────────────────────────────────────
    {
      id: 'band-members',
      title: 'The Members screen',
      summary: 'Everyone in the band, their role and instrument, with the invite button and the subs list for admins.',
      roles: ['admin', 'member'],
      kind: 'reference',
      keywords: ['members', 'lineup', 'roster', 'band list', 'people'],
      related: ['invite-members', 'member-detail', 'member-roles', 'deputies', 'who-sees-what'],
      body: [
        { type: 'p', text: "**Members** lists everyone in the band you have selected. The band's name sits above the title." },
        {
          type: 'steps',
          title: 'Open it',
          items: [
            'On Home, under **Band tools**, tap **Members**.',
            'Or, on the **Band** page, tap **Members**.',
          ],
        },
        {
          type: 'list',
          title: 'What you see',
          items: [
            'A line under the title with the size of the band, such as “5 members · 1 admin”. A dual-screen phone folded like a laptop shows three counters instead: **Total**, **Admins** and **Members**.',
            'One row per person: photo or initials, name (the stage name when one is set), instrument and role (**Admin** or **Member**).',
            'Tap a row to open that person’s page: **Message**, their email, and **Leave band** on your own. Admins also have **⋯** (**Actions for {name}**) on each row, which opens **Options**: **Email**; on your own row **Leave band**; on other people’s rows, **Make admin** or **Make member** and **Remove from band**. See [[member-detail]].',
            'Admins also see the **Invite the band** button at the bottom and, under the list, the **Subs** section. See [[deputies]].',
          ],
        },
        {
          type: 'roles',
          rows: [
            { role: 'admin', text: 'Sees everyone, invites people, changes roles, removes members and manages subs.' },
            { role: 'member', text: 'Sees everyone and their contact details, and can email them. No invite button, no role changes, no subs list.' },
          ],
        },
        { type: 'shot', id: 'people-band-members', caption: 'Members as an admin: the size of the band, the lineup and the Invite the band button.' },
        {
          type: 'devices',
          rows: [
            { devices: ['duoLaptop'], text: 'The three counters sit on the top half; the list of people is on the bottom half.' },
            { devices: ['tablet'], text: 'In landscape a column on the left holds the title, the search (**Name, instrument…**), the tabs **Everyone**, **Band**, **Subs** and **Admins** with their counts (**Everyone** and **Subs** for admins only), the list and **Invite the band** at its foot. A person’s page is always open beside it. In portrait the tabs run across the top and the person’s page slides over the list from the right. The open person’s row is highlighted with a check.' },
            { devices: ['duoBook', 'duoLand'], text: 'The list is the left page, with the search, **Invite the band** beside it and the same tabs. A person’s page is open on the right from the start; tap a row to change it.' },
            { devices: ['android'], text: 'The Back gesture closes a person’s page first, then Members.' },
          ],
        },
        { type: 'note', tone: 'tip', text: 'An empty band shows **No members yet** and, for admins, **Invite the band**.' },
      ],
    },
    {
      id: 'invite-members',
      title: 'Invite someone to the band',
      summary: 'Find a BandWith user by name or email, or invite a new person by email, link or code.',
      roles: ['admin'],
      kind: 'task',
      keywords: ['invite', 'add member', 'invite code', 'invite link', 'join'],
      related: ['accept-an-invite', 'member-roles', 'band-members'],
      body: [
        { type: 'p', text: 'Nobody is added to a band without saying yes. One link brings in everyone: they ask to join, and an admin lets them in. Or you invite one person by email.' },
        {
          type: 'steps',
          title: 'One link for everyone',
          items: [
            'On **Members**, tap **Invite the band** at the bottom. The band’s link is ready.',
            'Tap **Share** and pick the band’s chat. Where the device can’t share, the button is **Copy**.',
            'Each person opens the link in the browser, signs up with any email, says their name and what they play, and asks to join. Whoever is already on BandWith taps **Sign in** and uses the same email: the band appears in their app too once an admin says yes. The app can come later.',
            'You get a notification and a **Join request** card. Tap **Approve** and they’re in, as a member. The requests also wait on **Members**, under **Asked to join**.',
          ],
        },
        {
          type: 'list',
          title: 'Good to know about the link',
          items: [
            'It works for 30 days, and the sheet says until when. Before an admin says yes, people only see the band’s name, its logo and who shared the link.',
            'One link lets 20 people ask in a day. When it is full, the sheet says so and you get a notification: **Make a new link** and it starts again.',
            '**Make a new link** and **Turn off the link** stop the one you shared. Whoever opens it is told that it no longer works; who has already asked stays on the list.',
            'Someone you decline can’t ask again for 30 days. Someone who was in the band before is marked in the request.',
            'Nobody becomes an admin with the link: for that, use **One person by email**.',
            'Members see **Someone missing?** at the end of the list, with the admin to ask.',
          ],
        },
        {
          type: 'steps',
          title: 'One person by email',
          items: [
            'On **Members**, tap **Invite the band**, then **One person by email**.',
            'First pick their access under **Access**: **Member** (“Sees gigs, rehearsals and songs, and only their own fee”) or **Admin** (“Edits everything, sees clients and money”). Member is selected by default.',
            'Type at least 3 characters of a name or an email address in the search field.',
            'If the person is already on BandWith, they appear under **Found in BandWith**. Tap their name if there is more than one, then **Invite {name}** at the bottom.',
            'If nobody is found, type their full email address: the button at the bottom becomes **Invite {email}**. Until it knows who to invite, it stays pale and says what is missing.',
            'For someone new to BandWith, the sheet then shows the **Invite code**. Tap **Share invite** to send the link through any app, or **Copy code**.',
          ],
        },
        {
          type: 'list',
          title: 'What happens next',
          items: [
            'Existing user: they get a notification, a **Band invite** card the next time they open BandWith, and the invite by email. You see “Invite sent to {name}, in the app and by email”. If the email could not go, the sheet says so and shows the invite code to share: they still see the invite in the app.',
            'New person: BandWith emails the invite. You see “Invite emailed to {name}”, or “Email not sent to {name}. Share the invite so they can join.” with the code to share. The sheet stays open for the next person, and each new sheet starts on **Member**.',
            'An invite is valid for 7 days. On day 7, if it is still open, BandWith renews it once by itself for 7 more days and sends the invited address one reminder email. If it runs out after that, on day 14, you get an email.',
            'Inviting the same address again renews the invite for another 7 days.',
            'When they join, everyone in the band gets “{name} joined {band}”. If they decline, you get “{name} declined”, with **Invite someone else** and **Send again**.',
          ],
        },
        {
          type: 'list',
          title: 'See who hasn’t joined yet',
          items: [
            'Admins see open invites on **Members** under **Invited**: the person’s name with a partly hidden email when they already use BandWith (the full email for someone new), the role and **Not accepted yet**, **Expired** or **Declined**. An invite whose email never went says **Email not sent**.',
            'Tap the ⋯ next to an invite, then **Send again**: the invite gets 7 more days and goes out again. For an expired or declined invite the button is **Invite again**. If the email can’t go, a card says “Email not sent to {name}” with **Share the link** and **Try again**.',
            '**Copy link** copies the invite link, so you can send it yourself to someone new to BandWith.',
            '**Cancel invite**, then **Yes, cancel it**: the link and the code stop working.',
          ],
        },
        { type: 'note', tone: 'privacy', text: 'Search results show emails partly hidden (for example gi•••@…) unless you type the exact address. People already in the band don’t appear.' },
        { type: 'shot', id: 'people-invite', caption: 'The One person by email sheet with search, results and the role choice.' },
        { type: 'note', tone: 'tip', text: 'The invite is tied to the email address. Someone who opens it signed in with another address can only ask to join: every admin of the band gets a **Join request** card with that address, and taps **Approve** or **Decline**. Declined, the invite stays open for the invited address. Not answered yet, the request waits on **Members** under **Asked to join**.' },
      ],
    },
    {
      id: 'accept-an-invite',
      title: 'Join a band from an invite',
      summary: 'Accept an invitation in the app, from the invite link, or by pasting the invite code.',
      roles: ['admin', 'member'],
      kind: 'task',
      keywords: ['join band', 'accept invite', 'invite code', 'decline invite'],
      related: ['invite-members', 'member-roles'],
      body: [
        {
          type: 'steps',
          title: 'You already use BandWith',
          items: [
            'Open BandWith. A **Band invite** card shows who invited you, the band, its size and your role (**as member** or **as admin**).',
            'Tap **Join**. You see “You joined {band}” and the band appears in your band switcher.',
            'Or tap **Decline**: the card asks first, then **Decline invite** or **Keep the invite**; whoever invited you is told. To decide later, tap the X (**Decide later**); the card comes back next time.',
          ],
        },
        {
          type: 'steps',
          title: 'You are new to BandWith',
          items: [
            'Open the invite link from the message or email. Or, on the welcome screen, tap **Join a band**, paste the code or link in **Invite code or link** and tap **Join**.',
            'Check the band card and tap **Accept** (or **Decline invitation**).',
            'Create your account or sign in with the email address the invite was sent to. You are in the band as soon as the account is ready.',
          ],
        },
        { type: 'p', text: 'Signed up without the link? On **How do you start?**, tap **I have an invite**: paste the code under **Invite code or link**, or tap **Ask my bandleader** to send them a ready message. An invite sent to your email shows up there by itself; **Check again** looks for it.' },
        {
          type: 'list',
          title: 'If it doesn’t work',
          items: [
            '“This invite was sent to a different email” means you are signed in with another address. Ask to join with the address you use: you see **Waiting for an admin to approve** until an admin answers, and **Check again** looks at once. Or sign out and use the invited address.',
            '“This invite has expired” or “isn’t valid any more”: ask an admin to invite you again.',
            '“That doesn’t look like an invite code”: paste the full code or the whole link.',
          ],
        },
      ],
    },
    {
      id: 'member-roles',
      title: 'Admin and member roles',
      summary: 'What an admin can do that a member can’t, and the rule that every band keeps at least one admin.',
      roles: ['admin', 'member'],
      kind: 'reference',
      keywords: ['admin', 'member', 'permissions', 'role', 'co-manage', 'owner'],
      related: ['make-admin', 'who-sees-what', 'remove-a-member'],
      body: [
        { type: 'p', text: 'Every person in a band is either an **Admin** or a **Member**. A band can have several admins. The person who creates a band is its first admin.' },
        {
          type: 'roles',
          rows: [
            { role: 'admin', text: 'Creates and edits gigs, rehearsals and quotes; sets fees and marks payouts; edits setlists, songs, contracts, to-do lists and gear kits; invites and removes people; changes roles; manages subs; edits the band details and pricing; sees the band’s finances and analytics.' },
            { role: 'member', text: 'Sees the band’s gigs and logistics, answers invitations to play, reads setlists and songs, suggests songs and changes, keeps private song notes, chats, adds and edits their own personal gear, and sees only their own fee.' },
          ],
        },
        { type: 'note', tone: 'warning', text: 'A band needs at least one admin. The app won’t let you remove the last admin or turn them into a member: “A band needs at least one admin. Make someone else admin first.” The same rule blocks deleting your account while you are the only admin of a band.' },
        { type: 'p', text: 'An admin can make anyone in the band admin.' },
        { type: 'p', text: 'For the full list of data each role can read, see [[who-sees-what]].' },
      ],
    },
    {
      id: 'make-admin',
      title: 'Make someone admin, or turn an admin back into a member',
      summary: 'Change a person’s role from the Members list or their page.',
      roles: ['admin'],
      kind: 'task',
      keywords: ['make admin', 'remove admin', 'demote', 'promote', 'change role'],
      related: ['member-roles', 'band-members'],
      body: [
        {
          type: 'steps',
          items: [
            'On **Members**, tap **⋯** on the person’s row. Or tap the row to open their page.',
            'Tap **Make admin** to give them admin rights, or **Make member** to take them away.',
          ],
        },
        { type: 'p', text: 'The change is saved at once; there is no confirmation. The person gets a notification (“You’re an admin now” or “You’re a member now”, with what they can see) and their band list reloads. Their phone then drops the band data it kept for offline use and loads it again for the new role: a new admin sees the client and prices, a former admin no longer keeps them on the phone.' },
        { type: 'note', tone: 'warning', text: 'You can’t turn the last admin into a member. Make someone else admin first.' },
        { type: 'p', text: 'To hand the band over in one step, open the member’s page and tap **Make admin and step down**, then confirm: they become the admin and you a member. It works on every plan, Free included, where a band has room for one admin.' },
        { type: 'note', tone: 'tip', text: 'You can’t change your own role: your page and the **⋯** menu on your own row show no role buttons. Ask another admin to make you a member.' },
      ],
    },
    {
      id: 'remove-a-member',
      title: 'Remove a member from the band',
      summary: 'Take someone out of the band; they lose access to its events, chats and repertoire.',
      roles: ['admin'],
      kind: 'task',
      keywords: ['remove member', 'kick', 'delete member'],
      related: ['leave-a-band', 'invite-members', 'member-roles'],
      body: [
        {
          type: 'steps',
          items: [
            'On **Members**, tap **⋯** on the person’s row and tap **Remove from band**. Or open their page and tap **Remove from band** at the bottom.',
            'Read the sheet **Remove from band?**: it lists the gigs still to come that lose them (“Gigs that lose …”). Tap **Remove**, or **Cancel** to keep them. After it, each of those gigs has **Find a sub**, and the other admins get a notification with the list.',
          ],
        },
        {
          type: 'list',
          title: 'What happens',
          items: [
            'They lose access to the band’s events, chats and repertoire right away.',
            'They get a notification “Removed from {band}”. The rest of the band gets “{name} left {band}”.',
            'Their past gigs, answers and payouts stay in the band’s records.',
            'You can invite them again later.',
          ],
        },
        { type: 'note', tone: 'warning', text: 'There is no undo. To bring the person back, send a new invite and wait for them to accept it.' },
      ],
    },
    {
      id: 'leave-a-band',
      title: 'Leave a band',
      summary: 'How leaving works for admins and for members.',
      roles: ['admin', 'member'],
      kind: 'task',
      keywords: ['leave band', 'quit band', 'exit band'],
      related: ['remove-a-member', 'member-roles'],
      body: [
        {
          type: 'roles',
          rows: [
            { role: 'member', text: 'You can leave any band you are in, whenever you want.' },
            { role: 'admin', text: 'You can leave while the band has another admin. If you are the only one, the app opens **Hand over the band**: pick who becomes the admin, you become a member, then leave ([[make-admin]]). If you are the only person in the band, **Leave band** becomes **Delete band**: type the band’s name to confirm; its gigs, songs and quotes go too. A band with a paid plan is deleted only after its plan ends.' },
          ],
        },
        {
          type: 'steps',
          items: [
            'Open **Members** for that band.',
            'Tap your own row, then **Leave band** at the bottom. (An admin can also use **⋯** on the row.)',
            'The sheet asks “Leave {band}?”: you lose access to the band’s events, chats and repertoire. Tap **Leave band** to confirm, or **Cancel**.',
          ],
        },
        { type: 'p', text: 'When you leave, the others get “{name} left {band}”. The app moves you to your other band, or to your own Home if you have none. One line there says what stayed: your own songs are still yours, the band’s songs, gigs, recordings and scores are gone. You can join again only with a new invite. Your spots on gigs still to come are marked as declined, and the admins are told which gigs need someone.' },
        { type: 'note', tone: 'warning', text: 'Deleting your account (**Band › You & settings › Privacy & account › Delete account**) also takes you out of every band. If you are the only admin of a band, hand it over first: the app offers it.' },
      ],
    },
    {
      id: 'member-detail',
      title: 'A member’s page',
      summary: 'Who they are, this year’s gigs and pay, their next events, their contacts and the role buttons.',
      roles: ['admin', 'member'],
      kind: 'reference',
      keywords: ['member profile', 'member stats', 'paid this year', 'contact', 'phone', 'email'],
      related: ['band-members', 'my-money', 'who-sees-what', 'make-admin'],
      body: [
        { type: 'p', text: 'Tap a person on **Members** to open their page.' },
        {
          type: 'list',
          items: [
            'At the top: photo, name, instrument and role.',
            '**Gigs this year**: gigs played plus gigs coming up, with a dot meter. **Received · {year}**: what they were paid, and how much is still owed. On your own page, **My money** under it opens your gigs, your fees and your statement ([[my-money]]).',
            '**Next for {name}**: their upcoming events in this band, each with their answer (confirmed, pending, declined).',
            '**Contacts**: email and phone, each with a copy button. Tap one to write or call.',
            '**Message**, at the bottom, opens a direct chat. For admins, on other people’s pages: **In the band** has the instrument and the default fee, **Access** has **Make admin** or **Make member**, and **More** has **Remove from band**.',
          ],
        },
        {
          type: 'roles',
          rows: [
            { role: 'admin', text: 'Sees the gigs and pay counters for everyone, and every action except on their own page.' },
            { role: 'member', text: 'Sees the gigs and pay counters only on their own page. On someone else’s page: name, instrument, next events and contacts. **Message** appears only on an admin’s page, because members can start a direct chat only with admins.' },
          ],
        },
        { type: 'note', tone: 'privacy', text: 'A member never sees what another member is paid. The counters come from a server function that returns all members to admins and only your own row to you.' },
        {
          type: 'devices',
          rows: [
            { devices: ['phone', 'duoClosed'], text: 'Opens full screen.' },
            { devices: ['duoBook', 'duoLand'], text: 'Opens on the second screen, next to the list.' },
            { devices: ['tablet'], text: 'Opens beside the list in landscape; in portrait it slides over the list from the right.' },
          ],
        },
      ],
    },
    {
      id: 'default-fees-and-instruments',
      title: 'Default fees and instruments',
      summary: 'Where a member’s instrument and pre-filled fee come from, and where you change them.',
      roles: ['admin', 'member'],
      kind: 'reference',
      keywords: ['default fee', 'usual fee', 'rate', 'instrument', 'role', 'pay'],
      related: ['who-sees-what', 'deputies', 'gig-workspace'],
      body: [
        { type: 'p', text: 'Each person in a band can have a default fee. When an admin adds them to a new gig or quote, their fee is pre-filled with it (rehearsals carry no fee); without one, the band’s member rate from **Prices & quotes** is used. If the band has not saved its rates, a new gig starts with no fee. The admin can change the fee on each gig.' },
        {
          type: 'steps',
          title: 'Admins: change a member’s instrument or default fee',
          items: [
            'On **Members**, tap the person’s row.',
            'Under **In the band**, type the **Instrument in this band** (empty: their profile instrument is shown) and the **Default fee** (optional, a number like 150).',
            'Tap **Save**. The default fee is used for new gigs.',
          ],
        },
        { type: 'p', text: 'A member who opens their own row sees “Your default fee in this band: {fee}” when they have one.' },
        { type: 'p', text: 'Your own primary instrument is on your profile: on the **Band** page, tap your name under **You & settings**, then pick it under **Instruments / roles**. The page shows it next to your name.' },
        { type: 'p', text: 'The instrument next to each name on **Members** is the one stored for that person in this band. The subs’ **Who covers what** card groups the band by these instruments. A small icon shows each instrument (guitar, bass, drums, vocals, keys, sax, trumpet, violin, cello, percussion, and a note for anything else) on member rows, member pages, the sub lists and **Find a sub**.' },
        { type: 'note', tone: 'privacy', text: 'Default fees follow the money rule: admins see everyone’s, a member sees only their own.' },
      ],
    },
    {
      id: 'band-details',
      title: 'Change the band’s name, logo, city and bio',
      summary: 'Edit the band’s details on the Band page; the logo also goes on quote PDFs.',
      roles: ['admin'],
      kind: 'task',
      keywords: ['band name', 'logo', 'band photo', 'home base', 'city', 'tagline', 'bio', 'rename band'],
      related: ['member-roles', 'band-members'],
      body: [
        {
          type: 'steps',
          items: [
            'Open the **Band** page.',
            'Under **The band**, tap **Band details**.',
            'Under **Band logo**, tap **Upload** (or **Change**) and pick an image. Tap the bin (**Remove logo**) to take it off.',
            'Change **Band name**, **Home base city** (pick one of the **Suggested places** so travel fees can use its location) and **Band bio / tagline (optional)**.',
            'Tap **Save**. If you go back with changes not saved, **Save your changes?** asks first.',
          ],
        },
        { type: 'p', text: 'The logo shows on the band card, in the band switcher and on quote PDFs. The home base city also becomes the starting point for travel fees in your pricing. If another admin changes the same details while you edit, the form tells you.' },
        { type: 'p', text: '**Prices & quotes**, on the same page, holds the band’s rates, bank account and quote style: see [[pricing-sheet]]. Its **Edit band details** brings you back here: this is the one place to change the name, the tagline and the logo.' },
        { type: 'note', tone: 'privacy', text: 'Members see the band’s name, logo, city and bio, never its bank, tax or pricing details.' },
      ],
    },

    // ── Subs ─────────────────────────────────────────────────────────
    {
      id: 'deputies',
      title: 'Subs: stand-in musicians',
      summary: 'The band’s list of session players, how requests reach them, and what they can and can’t see.',
      roles: ['admin', 'deputy'],
      kind: 'reference',
      keywords: ['deputy', 'dep', 'deputy', 'substitute', 'stand-in', 'session musician', 'replacement'],
      related: ['add-a-deputy', 'ask-a-deputy', 'deputy-reply-page', 'deputy-gigs', 'unlink-a-deputy', 'deputy-notifications', 'who-sees-what'],
      body: [
        { type: 'p', text: 'A sub is a musician outside the band who plays when a member can’t. The band keeps a list of subs with their instrument, contacts and usual fee. Subs don’t need a BandWith account.' },
        {
          type: 'list',
          title: 'How it works',
          items: [
            'An admin adds subs on **Members**, under **Subs** ([[add-a-deputy]]).',
            'When a member declines a gig, the admin taps **Find a sub** in the gig’s lineup and sends a request by WhatsApp, SMS or email ([[ask-a-deputy]]).',
            'The message carries a private link to a reply page. The sub answers there in one tap, without an account ([[deputy-reply-page]]).',
            'The admins get a notification with the answer.',
            'If the sub opens BandWith from that link and signs in, their account is linked to the band’s entry. From then on the band can **Ask in the app** and the sub answers in **Sub gigs** ([[deputy-gigs]]).',
          ],
        },
        {
          type: 'roles',
          rows: [
            { role: 'admin', text: 'Adds, edits and deletes subs; sees their phone, email, usual fee and notes; sends, follows and cancels requests; unlinks a sub’s account.' },
            { role: 'member', text: 'Doesn’t see the subs list or the requests. A member who opens a sub link of their own band is told “You’re already in {band}”.' },
            { role: 'deputy', text: 'Sees only their own requests: band name, gig title, date, load-in, soundcheck and show times, venue and city, the role and the fee offered. The street address appears only after they say yes. Once booked: that gig’s setlist and the rehearsals made for the gig.' },
          ],
        },
        { type: 'note', tone: 'privacy', text: 'A sub never sees the client, the gig price, the other musicians’ fees, the chat or anything else in the band. The exceptions: once booked, they see the setlist of that gig and the rehearsals made for it.' },
        { type: 'note', tone: 'tip', text: 'A sub who says yes is not added to the gig’s lineup. The admins follow them under **Subs asked** in the lineup sheet.' },
      ],
    },
    {
      id: 'add-a-deputy',
      title: 'Add, edit or delete a sub',
      summary: 'Keep the band’s list of stand-ins, and see which instruments still have nobody.',
      roles: ['admin'],
      kind: 'task',
      keywords: ['add sub', 'new sub', 'who covers what', 'session player'],
      related: ['deputies', 'ask-a-deputy', 'unlink-a-deputy'],
      body: [
        {
          type: 'steps',
          items: [
            'On **Members**, scroll down to **Subs**.',
            'Tap **Add sub** (the + next to the title). In **Who covers what**, the + next to an instrument with “No sub yet” opens the form with that instrument filled in.',
            'Fill in **Name** (required), **Instrument**, **Phone (WhatsApp)**, **Email**, **Usual fee** and **Notes** (for example “Reads charts, has own gear”).',
            'Tap **Add sub**.',
          ],
        },
        {
          type: 'steps',
          title: 'Edit or delete',
          items: [
            'Tap the sub in the list.',
            'Change the fields and tap **Save**.',
            'To delete, tap **Delete sub**. The sheet lists the gigs they are booked or asked for and who tells them: the app for a sub on BandWith, our email for one with only an email who answered; for one with only a phone, BandWith gets the message ready. Tap **Delete and tell …** (or **Keep**). If that email can’t be sent, BandWith says so and gets the message ready.',
          ],
        },
        {
          type: 'list',
          title: 'Who covers what',
          items: [
            'Lists each instrument the band plays, the members who play it and its subs.',
            'The line above says “Every instrument in the band has a sub.” or how many have none.',
          ],
        },
        { type: 'p', text: 'A sub with a BandWith account shows the **On BandWith** tag, and their sheet says they answer in the app.' },
        { type: 'note', tone: 'warning', text: 'Deleting a sub removes them from the band’s list. Past requests keep their name and answer. You can add them again later.' },
        { type: 'note', tone: 'privacy', text: 'Only admins see this list (“Only admins see this list.”).' },
        { type: 'devices', rows: [{ devices: ['tablet', 'duoLand'], text: 'Subs are shown in two columns when the screen is wide.' }] },
      ],
    },
    {
      id: 'ask-a-deputy',
      title: 'Ask a sub to cover a gig',
      summary: 'From the gig’s lineup, send a request by message or in the app and follow the answer.',
      roles: ['admin'],
      kind: 'task',
      keywords: ['find a sub', 'ask sub', 'replace member', 'cover gig', 'deputy', 'WhatsApp'],
      related: ['deputies', 'deputy-reply-page', 'deputy-notifications', 'gig-workspace'],
      body: [
        { type: 'p', text: 'You can ask a sub when a member has declined an upcoming band gig. Rehearsals, personal gigs and past gigs don’t offer it. Subs booked for a gig are asked to its rehearsals from the rehearsal form instead (**Subs**). Later, an admin can ask those not asked yet from the rehearsal’s page (**Subs for this rehearsal**). A sub who said no is back in that list when the rehearsal gets a new date, with **Said no to the old date**: tap **Ask** to ask again. While the gig is canceled, nobody can be asked.' },
        {
          type: 'steps',
          items: [
            'Open the gig and, in the **LINEUP** section, tap the list of names (not **EDIT**) to open the **Lineup** sheet.',
            'Next to the member who declined, tap **Find a sub**. The sheet shows “Replacing {name}” and the band’s subs, those who play the same instrument first. Type the **Fee offered**, or leave it empty to offer each sub their usual fee.',
            'For a sub on BandWith, tap **Ask in the app**. They get a notification.',
            'Otherwise tap **WhatsApp**, **SMS** or **Email**. Your messaging app opens with the gig details and the reply link filled in. Send it from your phone.',
            'Come back to BandWith. The sub’s answer appears under their name: **Asked · no answer yet**, **Accepted**, **Will confirm later** or **Can’t make it**, with their note.',
          ],
        },
        {
          type: 'list',
          title: 'After the answer',
          items: [
            'The first sub to say yes is booked. The others asked for the same spot read “Already covered, thanks.” and show **Covered by another sub** here.',
            'After a yes, the buttons send the recap instead (**Send recap**, **Recap in the app**) with the full address and the calendar link.',
            'If you change the date, times or venue after they answered, the sub is flagged “The gig changed after their answer: send them the update.” The buttons send the update (**Send update**, **Update in the app**).',
            'BandWith also tells subs by itself. A sub on BandWith gets a push when the date, times or venue change, also before answering. A sub without an account gets an email, at the address saved for them, when the date, times or venue change, when the gig is canceled, and the day before the gig if they said yes. After a yes or “not sure yet”, their link also shows the band’s notes.',
            '**Copy link** copies the reply link. **Cancel request** withdraws it: a linked sub gets a notification, and a sub with only an email who answered gets our email. For a sub who said yes or will confirm later, BandWith asks first (**Cancel …’s booking?**); for one with only a phone, the message is then ready to send. Their agreed fee stays as it was until you cancel. If that email can’t be sent, BandWith says so and gets the message ready.',
            'The lineup sheet lists every open request under **Subs asked**.',
            'Asked a sub for the wrong spot? Open **Find a sub** on the right one and tap **Ask for this spot instead**: the request moves in one step. If they already said yes, cancel that request first.',
          ],
        },
        {
          type: 'list',
          title: 'What the request says',
          items: [
            'Band name, gig title, date and time, venue and city, the role, and the fee.',
            'The fee is the **Fee offered** you typed, or the sub’s usual fee when you left it empty. The replaced member’s fee is never sent.',
            'The street address goes only into the recap and the update, after a yes.',
          ],
        },
        { type: 'shot', id: 'people-find-deputy', caption: 'Find a sub, replacing a member who declined: each sub with the ways to reach them (Ask in the app, WhatsApp, SMS or Email).' },
        { type: 'note', tone: 'tip', text: '“Already sent a moment ago.” means you tapped twice: the same in-app request goes out at most once every 2 minutes.' },
        { type: 'note', tone: 'tip', text: 'No subs yet? The sheet offers **Add a sub**, without leaving the gig.' },
      ],
    },
    {
      id: 'deputy-reply-page',
      title: 'The sub reply page',
      summary: 'What a sub sees when they open the link in a request, and how they answer without an account.',
      roles: ['deputy', 'admin'],
      kind: 'reference',
      keywords: ['sub link', 'reply link', 'sub.html', 'answer request', 'no account'],
      related: ['ask-a-deputy', 'deputy-gigs', 'deputies'],
      body: [
        { type: 'p', text: 'The link in a request opens a small web page in the sub’s browser. No app or account is needed. It shows in the sub’s language when available.' },
        {
          type: 'list',
          title: 'What the sub sees',
          items: [
            '“{band} is looking for a sub for this gig.” with the date, load-in, soundcheck, show times, venue, city, role and fee offered, and “The first sub to say yes gets the gig.”',
            'Three answers: **I\'m in**, **Not sure yet**, **I can\'t**, and **Message to the band (optional)**.',
            'After a yes: “You’re booked.”, the setlist of that gig, the address, **Open in Maps** and **Add to your calendar** (**Apple Calendar · Outlook**, **Google Calendar**, or **Subscribe · updates by itself**).',
            '**Change your answer** stays available until the gig.',
            'If the band changes the gig after the answer: **Something changed** with the old and new values, and **Still OK** or **I can\'t anymore**.',
            'After a yes or a “not sure yet”: the band’s notes for the gig, under **Notes from the band**.',
            '**Get BandWith** opens the app and links the account. See [[deputy-gigs]].',
          ],
        },
        {
          type: 'list',
          title: 'When the link stops working',
          items: [
            '“This request is closed.” The band withdrew the request.',
            '“The gig was canceled.”',
            '“This gig is over.” from the day after the gig.',
            '“This link doesn’t work.” The band unlinked the sub or the link is wrong. Ask the band to send the request again.',
          ],
        },
        { type: 'p', text: 'A sub without an account also gets emails from BandWith, at the address the band saved for them: when the date, times or venue change (two minutes after the change, so several edits arrive as one email), when the gig is canceled, and the day before the gig if they said yes. Each email opens this page. At the bottom of each email, **Stop these emails** opens a page where they can all be turned off; the same page also has **Turn back on**.' },
        { type: 'note', tone: 'privacy', text: 'The link is the key: anyone who has it can answer. If it reached the wrong person, an admin can unlink the sub, which replaces every link ([[unlink-a-deputy]]). For a sub with no BandWith account, the admin opens the sub and taps **Revoke sent links**.' },
      ],
    },
    {
      id: 'deputy-in-the-app',
      title: 'Answer sub requests in the app',
      summary: 'Link your BandWith account to a band’s sub list from the reply link, then answer in Sub gigs.',
      roles: ['deputy'],
      kind: 'task',
      keywords: ['sub account', 'claim', 'link account', 'get BandWith', 'sub app'],
      related: ['deputy-gigs', 'deputy-reply-page', 'unlink-a-deputy'],
      body: [
        {
          type: 'steps',
          items: [
            'Open the reply link a band sent you and tap **Get BandWith**.',
            'In the app, create an account or sign in. The welcome screen says “{band} calls you as a sub.”',
            'Wait for “Linking your account to the band…”. Then you see “You’re on {band}’s sub list”.',
            'Tap **Close**. Your requests from that band are listed in **Sub gigs**.',
          ],
        },
        {
          type: 'list',
          title: 'Other messages',
          items: [
            '“This link belongs to another account”: the band linked it to someone else. Ask them for a new request.',
            '“You’re already in {band}”: you are a member of that band, so you can’t be its sub.',
            '“Couldn’t link your account to the band. Check your connection.”: tap **Try again**. The app also retries when you are back online.',
          ],
        },
        { type: 'p', text: 'From then on the band’s admins can ask you in the app and you get notifications. They are told “{deputy} is on BandWith”.' },
        { type: 'note', tone: 'tip', text: 'The link waits for you even if you need to sign up first or the app restarts.' },
      ],
    },
    {
      id: 'deputy-gigs',
      title: 'Sub gigs',
      summary: 'Every request bands sent you as a sub, with your answers, the address after a yes and calendar links.',
      roles: ['deputy'],
      kind: 'reference',
      keywords: ['sub gigs', 'my sub requests', 'calendar feed', 'subscribe', 'webcal'],
      related: ['deputy-in-the-app', 'deputy-notifications', 'deputy-reply-page'],
      body: [
        {
          type: 'list',
          title: 'Where to find it',
          items: [
            'No band, and no songs or dates of your own yet: **Sub gigs** is your home screen. **Playing in a band too?** offers **Set up your band** and **Sign out**.',
            'On your own Home, a request is the first line of **Your turn**: **Answer** opens it here. A gig you said yes to is in **Next up** and **Coming up**. Your **Calendar** has both too, with the band’s name and your fee: a gig or rehearsal you said yes to, and a request you haven’t answered yet, with **Answer**. A day you said yes to counts as taken when you look at other dates; only you are told.',
            'With a band: on the **Band** page, **Sub gigs** is under **You & settings**, with how many bands asked (“Requests from {count} bands”).',
            'Tapping a sub notification opens it at that request.',
          ],
        },
        {
          type: 'list',
          title: 'Each request',
          items: [
            'The gig title and band, with a status: **Waiting for your answer**, **You\'re booked**, **You\'ll confirm later**, **You said you can\'t**, **Already covered**, **Request withdrawn**, **Gig canceled** or **Gig over**.',
            'The facts, one per row: **When** (the times, the load-in and the soundcheck), **Where**, **You play** and **Fee offered**. The street address appears after a yes. **How far is it?**, in the **Where** row, asks once where you start from, then says the time and the distance by car. That address stays on your device.',
            'To answer: **I\'m in**, **Not sure yet** or **I can\'t**, with an optional message. Later, **Change your answer**.',
            'If the gig changed: **Something changed**, then **Still OK** or **I can\'t anymore**.',
            'After a yes: **Directions**, **Add to calendar**, **Google Calendar** and **Subscribe to my gigs**.',
          ],
        },
        { type: 'p', text: 'The groups, from the top: **Waiting for your answer**, **Booked**, **Other answers** and **Past and closed**. The first request waiting stands whole on top, so you can answer at once. The others are rows: a tap opens the request’s own page. A row also says when the band needs you: **Something changed** or **When can you rehearse?**. Requests show from 30 days ago on. One line lists the “Bands that call you as a sub”.' },
        { type: 'p', text: '**Subscribe to my gigs** adds a calendar feed of your confirmed gigs with that band. It follows every change and marks canceled gigs, so your calendar stays right without opening BandWith.' },
        { type: 'shot', id: 'people-deputy-gigs', caption: 'Sub gigs: a request from another band waiting for an answer.' },
        {
          type: 'devices',
          rows: [
            { devices: ['duoBook', 'duoLand'], text: 'As a home screen, the BandWith brand page sits on the first screen and your gigs on the second, like sign-in.' },
            { devices: ['tablet', 'web', 'duoBook', 'duoLand'], text: 'With a band, the requests are rows on the left and one is open on the right, the first one waiting for you to begin with. A tablet held upright shows one page at a time, as a phone does.' },
            { devices: ['duoLaptop'], text: 'As a home screen in Laptop pose, the header stays on the upper half and your requests on the lower half. While you type a message, the box stays in sight, above the keyboard or just above the fold.' },
          ],
        },
      ],
    },
    {
      id: 'unlink-a-deputy',
      title: 'Unlink a sub’s BandWith account',
      summary: 'When the wrong person opened the link, or the sub changed account.',
      roles: ['admin'],
      kind: 'task',
      keywords: ['unlink', 'wrong account', 'forwarded link', 'new link', 'rotate'],
      related: ['deputies', 'deputy-in-the-app', 'ask-a-deputy'],
      body: [
        {
          type: 'steps',
          items: [
            'On **Members**, under **Subs**, tap the sub with the **On BandWith** tag.',
            'In the **On BandWith** box, tap **Unlink account**.',
            'Read “Unlink BandWith account?” and tap **Unlink**.',
          ],
        },
        {
          type: 'list',
          title: 'What happens',
          items: [
            'That account stops getting requests in the app and no longer sees this band’s gigs in **Sub gigs**.',
            'Every link already sent to this sub gets replaced. Old reply pages, calendar feeds and app links stop working.',
            'Their answers stay as they were.',
            'Send the next request by message. Opening its new link from the app links the right account again.',
          ],
        },
        { type: 'note', tone: 'warning', text: 'This can’t be undone: the old links never work again.' },
      ],
    },
    {
      id: 'deputy-notifications',
      title: 'Sub notifications',
      summary: 'Which notifications admins and subs get during a request.',
      roles: ['admin', 'deputy'],
      kind: 'reference',
      keywords: ['sub push', 'sub notification', 'sub answered', 'sub email', 'reminder', 'day before'],
      related: ['ask-a-deputy', 'deputy-gigs', 'notifications-inbox'],
      body: [
        {
          type: 'table',
          head: ['When', 'Who', 'Notification'],
          rows: [
            ['The sub answers or changes the answer', 'All active admins', '“{deputy} is available”, “will confirm later” or “can’t make it”, with the gig and their note'],
            ['The sub confirms after a change', 'All active admins', '“{deputy} is OK with the changes”'],
            ['A sub links their account', 'All active admins', '“{deputy} is on BandWith”'],
            ['A new request, or **Ask in the app** again', 'Linked sub', '“{band}: can you play?”'],
            ['**Recap in the app** after a yes', 'Linked sub', '“You’re confirmed: {gig}”'],
            ['Date, times or venue change', 'Linked sub, also one who has not answered yet', '“{gig} has changed”, with what changed and “Still OK?”. A second change within two minutes replaces the first notice with both changes.'],
            ['Date, times or venue change', 'Sub without an account, with an email saved', 'An email “{gig} has changed”, sent two minutes after the change, so several edits arrive as one email'],
            ['Only the title or the notes change', 'Sub who said yes or “not sure yet”', 'A linked sub gets a quiet line in the inbox, no push. A sub without an account reads the notes on the reply link, under **Notes from the band**'],
            ['The gig is canceled', 'Linked sub', '“{gig} is cancelled”'],
            ['The gig is canceled', 'Sub without an account, with an email saved', 'An email “{gig} is cancelled”'],
            ['The day before the gig, from 10 AM', 'Sub who said yes', '“Tomorrow: {gig}” with load-in, start time and place. A push, or an email without an account'],
            ['The admin cancels the request', 'Linked sub', '“{band} no longer needs you”'],
            ['A request they answered is withdrawn, or they are taken off the gig', 'Sub without an account, with an email saved', 'An email that says the band no longer needs them'],
            ['Our email to a sub can’t be sent', 'All active admins', '“We couldn’t email {name}”, with the message ready for you to send'],
          ],
        },
        { type: 'p', text: 'Admin notifications open the gig. Sub notifications open **Sub gigs** at that request. Emails to a sub without an account open their reply page. For anything else, send it yourself from **Find a sub**.' },
        { type: 'note', tone: 'tip', text: 'Bursts are merged: the same request, recap or change notice reaches a sub at most once every 2 minutes.' },
      ],
    },

    {
      id: "band-files",
      title: "Band files",
      summary: "One shared list for the band's documents: load-in sheets, stage plots, the W-9, press photos. Admins add them, every member opens them.",
      roles: ["admin", "member"],
      kind: "reference",
      keywords: ["band files", "shared files", "documents", "load-in", "stage plot", "w-9", "press photos", "pdf", "upload", "download", "new files", "notification"],
      related: ["contracts-and-docs", "who-sees-what"],
      body: [
        { type: "p", text: "On the **Band** page, tap **Band files**. Tap a file to open it; it downloads only then, never just because the list is open." },
        { type: "list", items: ["Admins tap **Add files** and pick one or more: a PDF, a picture, a recording, a text file or a Word document, up to 25 MB each.", "When files are added, the rest of the band gets one line in the inbox, such as \"2 new band files\" with the file names. Files added within 30 minutes join the same unread line. No push. Tapping it opens **Band files** for that band.", "Admins can rename a file (the pencil) or **Delete** it. Deleting takes it away for the whole band and can't be undone.", "Offline, the page shows the last list seen on this device; files open and upload again when you're back online."] },
        {
          type: "roles",
          rows: [
            { role: "admin", text: "Adds, renames and deletes the band's files, and opens them." },
            { role: "member", text: "Opens and downloads the band's files. Can't add, rename or delete." },
            { role: "deputy", text: "No access: subs see only their gig." },
          ],
        },
      ],
    },

    // ── Gear ─────────────────────────────────────────────────────────────
    {
      id: 'gear-inventory',
      title: 'Gear',
      summary: 'The band’s equipment list with categories, status, location and who owns each item.',
      roles: ['admin', 'member'],
      kind: 'reference',
      keywords: ['gear', 'inventory', 'equipment', 'backline', 'PA', 'gear list'],
      related: ['add-gear', 'gear-status', 'gear-kits', 'kit-for-a-gig'],
      body: [
        {
          type: 'steps',
          title: 'Open it',
          items: [
            'On Home, under **Band tools**, tap **Gear**.',
            'Or, on the **Band** page, tap **Gear**.',
          ],
        },
        {
          type: 'list',
          title: 'What you see',
          items: [
            'Three tabs: **Next gig**, **Items** and **Kits** ([[gear-kits]]). **Next gig** shows what to take: while that gig has no kit, admins have **Pick a kit** at the bottom.',
            'A search field (**Search**) that finds a name, a category or a place, and chips with counts: **All**, **Needs a look** when something is in repair or missing, then the categories the band has gear in, its own included.',
            'Each item: name, how many, and a line with “Personal · {name}” for someone’s own gear, the category and the location. Only what is **In use**, **In repair** or **Missing** says so.',
            'Tap an item you may change to edit it; **Delete item** is inside. Items you can’t change show a lock: tap one to read it (**Where**, **Notes**, quantity, status, who it belongs to). A note under the list says who can change them.',
          ],
        },
        {
          type: 'roles',
          rows: [
            { role: 'admin', text: 'Adds, edits and deletes any item, the band’s and the members’ personal gear, and manages kits.' },
            { role: 'member', text: 'Sees all the band’s gear and kits. Adds their own gear with **Add gear** and changes or deletes only that.' },
          ],
        },
        { type: 'p', text: 'On the **Band** page, the **Gear** row says how things are: “{count} in repair”, “{count} missing” or “All in order”.' },
        { type: 'shot', id: 'people-gear', caption: 'The band’s gear: the kits and the items.' },
        {
          type: 'devices',
          rows: [
            { devices: ['tablet'], text: '**Next gig**, **Items** and **Kits** are tabs. In landscape a column on the left holds them with the search, the category chips, the status counts and one button at its foot: **Add gear**, or **New kit** on **Kits**. A kit, or the form to add or edit an item, is always open beside the list; in portrait it slides over the list from the right. On **Next gig**, in landscape, the gig opens there with its kit.' },
            { devices: ['duoBook', 'duoLand'], text: 'The gear list is the left page, with the search and the main button beside it, then the **Next gig**, **Items** and **Kits** tabs. The right page is never empty: the next gig’s kit, an item or a kit is open there from the start, as on a tablet on its side.' },
          ],
        },
      ],
    },
    {
      id: 'add-gear',
      title: 'Add, edit or delete an item of gear',
      summary: 'Add gear as the band’s or as your own, and keep its details up to date.',
      roles: ['admin', 'member'],
      kind: 'task',
      keywords: ['add gear', 'add my gear', 'paste a list', 'personal gear', 'edit item', 'delete item', 'serial number'],
      related: ['gear-inventory', 'gear-status', 'who-sees-what'],
      body: [
        {
          type: 'steps',
          items: [
            'On **Gear**, tap **Add gear**.',
            'Under **What is it?**, type the name and press Enter, or tap **Add**. The field is ready for the next item right away.',
            'More than one? Write how many after the name, like “Shure SM58 x4”. A line under the field says how it was read, and **Keep as typed** puts it back.',
            'Have a list already? Paste it, one item per line. Check the lines, leave out what you don’t want, then tap **Add**.',
            '**Details** is already filled in: whose it is, the category taken from the name, how many. Open it to change them, or to add **Status**, **Location / who has it**, **Serial number**, **Purchase date**, **Purchase price** and **Notes**. Admins also choose **The band** or **Me (personal)** there. Members’ items are always theirs.',
            'No category fits? In **Details**, tap **Custom** and type a **Category name** (up to 40 characters). It then shows as a chip for the whole band.',
            'What you added is listed under the field, each with **Undo**. Tap **Done** when you have finished.',
            'If a chip or the search would hide the new item, the list goes back to **All** and shows it selected. With no signal nothing is added, and what you typed stays there to try again.',
          ],
        },
        {
          type: 'steps',
          title: 'Edit or delete',
          items: [
            'Tap the item (**Edit {name}**), change it and tap **Save**.',
            'To delete, tap **Delete item** in the sheet, or **…** on the item’s row, then **Delete item**.',
          ],
        },
        {
          type: 'roles',
          rows: [
            { role: 'admin', text: 'Can edit every item, change who it belongs to, and delete anything.' },
            { role: 'member', text: 'Can edit and delete only items marked as theirs. The sheet says “Personal gear: the band sees it, only you and the admins can change it.” Other items show a lock and open to read only.' },
          ],
        },
        { type: 'note', tone: 'warning', text: 'The item leaves the list at once, with **Undo** at the bottom for 10 seconds. Deleting an item also takes it out of every kit. An item in a kit for an upcoming gig asks first instead, naming the gigs, and that delete can’t be undone.' },
        { type: 'note', tone: 'privacy', text: 'Everyone in the band sees every item, its status and where it is. The **Serial number**, **Purchase date** and **Purchase price** are shown only to admins, and to the owner of personal gear.' },
      ],
    },
    {
      id: 'gear-status',
      title: 'Gear status and location',
      summary: 'What Available, In use, In repair and Missing mean, and how they show in the kits and on the Band page.',
      roles: ['admin', 'member'],
      kind: 'reference',
      keywords: ['status', 'in repair', 'broken', 'lost', 'missing', 'location', 'who has it'],
      related: ['gear-inventory', 'gear-kits'],
      body: [
        {
          type: 'table',
          head: ['Status', 'Meaning', 'Ready for a gig?'],
          rows: [
            ['**Available**', 'In its place, free to take', 'Yes'],
            ['**In use**', 'Out with someone', 'Yes'],
            ['**In repair**', 'Being repaired', 'No: it needs a look'],
            ['**Missing**', 'Nobody knows where it is', 'No: it needs a look'],
          ],
        },
        { type: 'p', text: 'You pick **Available**, **In use**, **In repair** or **Missing** when you edit an item.' },
        { type: 'p', text: '**Location / who has it** is free text: a room, a case, a van or a person’s name. Use it to find gear before a gig.' },
        { type: 'p', text: 'Kits count their ready items (“{ready}/{total} ready”) and warn about the rest (“{count} items need a look · check it before {gig}.”).' },
      ],
    },
    {
      id: 'gear-kits',
      title: 'Create and edit a gear kit',
      summary: 'Bundle the gear you take to one kind of gig, like a club PA or an acoustic duo set.',
      roles: ['admin'],
      kind: 'task',
      keywords: ['kit', 'gear kit', 'bundle', 'packing list', 'PA kit'],
      related: ['kit-for-a-gig', 'gear-inventory', 'gear-status'],
      body: [
        {
          type: 'steps',
          items: [
            'On **Gear**, open the **Kits** tab and tap **New kit**.',
            'Type the **Kit name** (up to 80 characters).',
            'Under **What goes in it**, type in **Find or add gear** and tick what the band already has. What it doesn’t have yet you add right there: it goes in the gear list and in the kit together.',
            '**Details** has room for **Notes**, such as how it packs.',
            'Tap **Create kit**.',
          ],
        },
        {
          type: 'steps',
          title: 'Edit or delete',
          items: [
            'Tap the kit to open it, then tap **Edit**.',
            'Change the name, notes or items and tap **Save**.',
            'To delete, tap **Delete kit**. When upcoming gigs use the kit, **Delete {name}?** lists them with their dates first: tap **Delete**, or **Keep** to leave it. The kit then leaves the list, with **Undo** for 10 seconds. The items stay in the inventory.',
          ],
        },
        {
          type: 'list',
          title: 'The kit page',
          items: [
            'Counters: **Items**, **Cases** and **Ready**.',
            '**Next gig with this kit**, and a warning when items are in repair or missing.',
            'The list of items with their status.',
            '**Choose gig** ([[kit-for-a-gig]]).',
          ],
        },
        {
          type: 'roles',
          rows: [
            { role: 'admin', text: 'Creates, edits, deletes and uses kits.' },
            { role: 'member', text: 'Sees the kits, their items and readiness, without edit buttons.' },
          ],
        },
      ],
    },
    {
      id: 'kit-for-a-gig',
      title: 'Use a kit for a gig',
      summary: 'Attach a kit to a gig so the band knows what goes on the van.',
      roles: ['admin', 'member'],
      kind: 'task',
      keywords: ['pack', 'packed', 'load the van', 'assign gear', 'gear for gig', 'kit for gig', 'pick a kit'],
      related: ['gear-kits', 'gig-workspace', 'gear-status'],
      body: [
        {
          type: 'steps',
          title: 'From the gig',
          items: [
            'Open the gig and tap the **Gear kit** tile. With a kit on it, the tile says **You bring** or **The band brings**: open it and tap **Change the kit**.',
            'In **Kit for this gig**, tap **Add kit** next to each kit you need. Tap **Kit added** to take one off.',
            'Tap **Done**.',
            'No kit in the band yet? The tile opens a new one: type or tick what you take and tap **Create kit**. It goes on this gig.',
          ],
        },
        {
          type: 'steps',
          title: 'From the kit',
          items: [
            'Open the kit and tap **Choose gig**.',
            'Tap **Add kit** next to each upcoming gig. Tap **Done**.',
          ],
        },
        { type: 'p', text: 'The gig then shows the kit with its items and “All ready” or how many need a look. The kit shows its next gig.' },
        {
          type: 'steps',
          title: 'Pack the van',
          items: [
            'Open the gig and tap its gear: **You bring**, **The band brings** or **Gear kit**. What is in repair or missing comes first.',
            'Tap an item when it is loaded: it says **Packed**, who packed it and when. Tap it again to take the tick off.',
            'Something in repair can go too: it then says **Packed anyway**.',
            'The count at the top says how far you are, up to “All 13 packed”.',
          ],
        },
        { type: 'p', text: 'The people on the gig’s lineup and the band’s admins tick the same list and see each other’s ticks. With no signal the ticks stay on your device, marked **Waiting for signal**, and go out when it is back.' },
        {
          type: 'roles',
          rows: [
            { role: 'admin', text: 'Picks and changes the kits on upcoming band gigs, and ticks what is packed.' },
            { role: 'member', text: 'Sees the gig’s kit, once it has one, and ticks what is packed on the gigs they play.' },
          ],
        },
        { type: 'note', tone: 'tip', text: 'Kits are for band gigs: rehearsals, quotes and personal gigs have no gear kit. Using a kit doesn’t change the items’ status.' },
        { type: 'devices', rows: [{ devices: ['tablet', 'web'], text: 'On a tablet or a computer the kit is a section of the gig’s page: in the rider tab, or in **OVERVIEW** when the rider is not needed and its tab isn’t there. **Pick a kit** adds the first one, **EDIT** beside its title changes it.' }] },
      ],
    },

    // ── Privacy reference ────────────────────────────────────────────────
    {
      id: 'who-sees-what',
      title: 'Who sees what',
      summary: 'Every kind of band data, and what admins, members and subs can read or change.',
      roles: ['admin', 'member', 'deputy'],
      kind: 'reference',
      keywords: ['privacy', 'permissions', 'visibility', 'fees', 'who can see', 'roles'],
      related: ['member-roles', 'deputies', 'member-detail', 'add-gear'],
      body: [
        { type: 'p', text: 'Money, quote prices, contracts and other people’s fees are protected by the server, not only hidden in the app: a member’s phone never receives them.' },
        {
          type: 'table',
          head: ['Data', 'Admin', 'Member'],
          rows: [
            ['Gig details (date, times, venue, address, dress code, notes, rider and stage plan)', 'Everything, plus client, gig price, deposit, payment status, internal notes and contract', 'The logistics of the gigs they play and haven’t declined. Never the client, price, deposit, internal notes or contract'],
            ['Gig lineup and answers', 'Everyone, with fees and payouts', 'Who plays and their answers, without fees'],
            ['Own fee', 'Yes', 'Yes: their fee per gig, paid or not, their default fee, and their own **Received · {year}**'],
            ['Other people’s fees', 'Yes, for every member and sub', 'No'],
            ['Quotes and quote totals', 'Yes: create, send and see all', 'No. A quote only asks them to keep the date free, showing the day, the time and the place'],
            ['Band finances, payments and analytics', 'Yes', 'No. Only their own earnings'],
            ['Pricing, bank and tax details', 'Yes', 'No'],
            ['Setlists', 'Create, edit, attach to gigs', 'Read only'],
            ['Repertoire (songs, lyrics, chords)', 'Add, edit, delete, import', 'Read; suggest songs and changes; private notes and files only they see'],
            ['Contracts and riders', 'Yes', 'No contracts. The gig shows the rider’s version and the stage plan'],
            ['Chat', 'Band chat, gig chats, direct chats with anyone in the band', 'Band chat, chats of gigs they play, direct chats only with admins'],
            ['Gear and kits', 'See and change everything', 'See every item, its status and location; serial number, purchase date and price only on their own personal gear; change only their own personal gear'],
            ['Member contact details', 'Email and phone of everyone in the band', 'Email and phone of everyone in the band'],
            ['Sub list and requests', 'Yes: contacts, usual fees, notes, answers', 'No'],
            ['Personal gigs and private song notes', 'Only their own', 'Only their own'],
          ],
        },
        {
          type: 'table',
          head: ['Data', 'Sub'],
          rows: [
            ['Gig details', 'Only for gigs they were asked to play: band name, title, date, load-in, soundcheck and show times, venue and city. The street address only after a yes'],
            ['Own fee', 'The fee offered in each request'],
            ['Other fees, quotes, finances, pricing', 'No'],
            ['Lineup, other setlists, repertoire, contracts, chat, gear', 'No. Once booked: that gig’s setlist and the rehearsals made for the gig'],
            ['Member contact details', 'No'],
            ['Sub info', 'Their own requests and the name the band saved for them'],
          ],
        },
        { type: 'note', tone: 'privacy', text: 'Members and subs see only their own fee and the logistics. They never see other people’s fees, quote totals or the band’s finances.' },
        { type: 'note', tone: 'tip', text: 'A member’s personal gigs (the ones outside any band) are private: only they can see them. Bands never see their title, venue or time.' },
      ],
    },
  ],

  faq: [
    { q: 'Can members see what the others are paid?', a: 'No. A member sees only their own fee on each gig and their own yearly totals. Admins see everyone’s.' },
    { q: 'How do I leave a band?', a: 'On **Members**, tap your own row, then **Leave band** at the bottom and confirm. An admin can leave while the band has another admin. See [[leave-a-band]].', roles: ['admin', 'member'] },
    { q: 'Why can’t I remove the last admin?', a: 'Every band needs at least one admin. Make someone else admin first, then change or remove the first one.', roles: ['admin'] },
    { q: 'How long is an invite valid?', a: '7 days. On day 7 it is renewed once by itself for 7 more days, with one reminder to the invited address. Inviting the same address again renews it too.', roles: ['admin'] },
    { q: 'The person I invited says the invite doesn’t work.', a: 'They must sign in with the exact email address you invited. If it expired, invite them again.', roles: ['admin'] },
    { q: 'Does a sub need the app?', a: 'No. The request link opens a web page where they answer in one tap. With the app they get notifications and see all their requests in Sub gigs. Without it, BandWith emails them when the date, times or venue change or the gig is canceled, and the day before if they said yes.' },
    { q: 'Can a sub see the gig price or the client?', a: 'No. A sub sees only the logistics, their role and the fee offered to them. The street address appears after they say yes.' },
    { q: 'The wrong person opened a sub link. What do I do?', a: 'Open the sub on Members, tap Unlink account and confirm (for a sub with no account, Revoke sent links). All old links stop working; send the next request by message.', roles: ['admin'] },
    { q: 'Can members add gear?', a: 'Yes, their own personal gear with Add gear. They can change or delete only that. The band’s gear is managed by admins.', roles: ['member'] },
    { q: 'Do members see subs?', a: 'No. The subs list and the requests are admin-only.' },
    { q: 'Where do I change the band logo?', a: 'On the Band page, tap Band details, then Band logo. It also goes on your quote PDFs.', roles: ['admin'] },
    { q: 'Where do I set a member’s default fee?', a: 'On **Members**, tap the person, then **In the band**: **Default fee** and **Save**. It is used for new gigs.', roles: ['admin'] },
    { q: "Who can see the band's files?", a: "Every member of the band can open them; only admins add, rename or delete them. Subs and other bands see nothing. See [[band-files]].", roles: ["admin", "member"] },
  ],

  glossary: [
    { term: 'Admin', definition: 'A person who manages the band: gigs, money, setlists, members and settings. A band can have several and needs at least one.', see: 'member-roles' },
    { term: 'Member', definition: 'A person in the band who sees its gigs and logistics and their own fee, but doesn’t manage it.', see: 'member-roles' },
    { term: 'Invite code', definition: 'The code in a band invitation. Paste it, or open the invite link, to join the band.', see: 'accept-an-invite' },
    { term: 'Sub', definition: 'A musician outside the band who stands in when a member can’t play. Also called a dep or sub.', see: 'deputies' },
    { term: 'Reply link', definition: 'The private link in a sub request. It opens a web page where the sub answers without an account.', see: 'deputy-reply-page' },
    { term: 'On BandWith', definition: 'A sub whose BandWith account is linked to the band’s entry. The band can ask them in the app.', see: 'deputy-in-the-app' },
    { term: 'Sub gigs', definition: 'The screen where a sub sees and answers every request from the bands that call them.', see: 'deputy-gigs' },
    { term: 'Unlink', definition: 'Clearing a sub’s linked account. All their old links stop working.', see: 'unlink-a-deputy' },
    { term: 'Who covers what', definition: 'The card on the subs list that shows, for each instrument, the members and subs who play it.', see: 'add-a-deputy' },
    { term: 'Personal gear', definition: 'Equipment a member adds as their own. The whole band sees it; only the owner and admins change it.', see: 'add-gear' },
    { term: 'Kit', definition: 'A named set of inventory items you take to a kind of gig, like a club PA.', see: 'gear-kits' },
    { term: 'Ready', definition: 'A kit item that can go to a gig: available or in use, not in repair or missing.', see: 'gear-status' },
  ],

  shots: [
    {
      id: 'people-band-members',
      how: 'Enter demo. On Home, scroll to Band tools and tap Members.',
      role: 'admin',
      viewport: 'phone',
    },
    {
      id: 'people-invite',
      how: 'Enter demo. Home → Band tools → Members → tap Invite the band at the bottom, then One person by email. Type "ma" plus one more letter in the search field.',
      role: 'admin',
      viewport: 'phone',
    },
    {
      id: 'people-find-deputy',
      how: 'Enter demo. Tap Calendar, open the gig "Jazz Club Night", tap the names in the LINEUP section, then Find a sub next to Lena P. (declined).',
      role: 'admin',
      viewport: 'phone',
    },
    {
      id: 'people-gear',
      how: 'Enter demo. On Home, under Band tools, tap Gear.',
      role: 'admin',
      viewport: 'tablet',
    },
    {
      id: 'people-deputy-gigs',
      how: 'Enter demo. Tap the last tab, then You & settings, then Sub gigs (the request from The Late Shift).',
      role: 'admin',
      viewport: 'phone',
    },
  ],
};

export default people;
