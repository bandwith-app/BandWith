# Site analytics: events and UTM links

The product site (bandwith.fun, `site/`) sends to Google Analytics 4
(property `bandwith-79115`, web stream `G-GCWSEQRZ2E`) only after the visitor
accepts analytics in the consent card. Without a yes nothing is loaded,
queued or sent, and the site works the same. No event carries personal data:
no name, email, IP-derived field, free text or app account id.

## Events

Sent by `site/src/core/track.ts`.

| Event | When | Own parameters |
|---|---|---|
| `demo_start` | First tap on a control of the page's "Try it" demo (`#try-demo`), once per page view | `demo_type` |
| `demo_complete` | The demo reached its point, once per page view: a rehearsal date locked in, the leader moved the song and the band followed (Live) | `demo_type` |
| `platform_click` | A click on a way into the app: the web sign-up, the App Store or Google Play | `platform`, `link_spot` |
| `tool_cta_show` | A free tool's way to the app was on the screen (`site/src/ui/maker/invite.ts`), once per page view and spot | `tool`, `spot` |
| `tool_cta_click` | Its button was pressed. A `platform_click` goes too, with the link's `src` | `tool`, `spot` |

Every event also carries:

- `site_page`: the path without the language prefix (`/features/stage/`,
  `/get/`), so one page reads as one row across languages.
- `site_language`: `en`, `it` or `es`, the page's language (not the
  browser's: that is GA4's own "Language" dimension).

Values:

- `demo_type`: the channel's slug, `stage`, `rehearsals-polls`, `money`, …
- `platform`: `web`, `ios`, `android`.
- `link_spot`: for the web sign-up the link's `src` (`site-hero`, `site-nav`,
  `site-menu`, `site-get-web`, `site-footer`, `site-poll`; the list is
  `SIGNUP_SPOTS` in `site/src/content/site.ts`); for the App Store and
  Google Play the Get page's door (`ios-store`, `android`), the banner (`store_banner`) or the nearest section id. The free
  tools have a `src` each: `tool-setlist`, `tool-stage-plot`, `tool-rider`,
  `tool-contract`, `tool-invoice` (the card) and `tool-setlist-link`,
  `tool-stage-plot-link` (the strip).
- `tool`: `setlist`, `stage-plot`, `rider`, `contract`, `invoice`.
- `spot`: `done`, the card under the sheet after a file or a copy, counted once
  it can really be seen (its title and its two buttons between the header and
  the bar, with nothing over them and no cookie question open); `bubble`, only for `tool_cta_show`, the button over the bar that
  leads to the card when the card came off the screen; `link`, the strip over a
  setlist or a stage plot opened from somebody else's link. Of the people with a
  `bubble`, the ones who also have a `done` went to the card or scrolled to it.

What is made in a free tool never reaches analytics. A shared link holds it
after the `#`: the page's first script takes it off the address before gtag.js
can read it (`ownLink`, `site/src/content/render.ts`), so `page_location` is the
plain page. GA4's own outbound `click` event reads the address of the link
pressed: no link on the page holds the code. With `SETLIST_HANDOFF_LIVE` on,
the button adds it on the way out, after the click has been counted.

### One-time setup in GA4

Custom parameters show up in reports only once registered. In GA4 → Admin →
Data display → Custom definitions → Create custom dimension, scope **Event**:

| Dimension name | Event parameter |
|---|---|
| Site page | `site_page` |
| Site language | `site_language` |
| Demo type | `demo_type` |
| Platform | `platform` |
| Link spot | `link_spot` |
| Tool | `tool` |
| Tool spot | `spot` |

Then mark `platform_click` (and, if useful, `demo_complete`) as a key event.
Registered dimensions only collect from the day they are created.

To check events live: open any page with `?ga_debug=1`, accept analytics, and
watch GA4 → Admin → DebugView.

## UTM links for QR codes and partners

Use UTM parameters on every link that leaves our hands: printed QR codes,
partner emails and posts, social bios. GA4 reads them into Session source,
medium and campaign; the site ignores them, so they never change the page.

Rules:

- Always the three: `utm_source`, `utm_medium`, `utm_campaign`. Add
  `utm_content` only to tell two links of the same campaign apart.
- Lowercase, words joined with hyphens, no spaces, no accents.
- Never a person's name, email or phone number. A partner is named by its
  business (`hudson-music-school`, `riverside-studios`), never by a contact.
- Point at the page that answers the reason someone scans or clicks: `/get/`
  to install, a feature page for that feature, the home page otherwise. Use
  the language's URL (`/it/…`, `/es/…`) for Italian or Spanish material.
- Keep each link in the table below (or in the campaign's own folder), so
  the next one reuses the same spelling.

| Where | utm_source | utm_medium | utm_campaign | utm_content (optional) |
|---|---|---|---|---|
| QR on a poster or flyer | `qr` | `print` | `print-kit-2026` | `poster`, `flyer`, `bifold` |
| QR shown in a video or on a screen | `qr` | `video` | the video or event, e.g. `install-guide` | |
| A partner's email or newsletter | the partner, e.g. `riverside-studios` | `partner` | `partner-wave-1` | `email`, `newsletter` |
| A partner's post or website | the partner | `referral` | `partner-wave-1` | `post`, `site` |
| Our own social posts | `facebook`, `instagram`, `youtube` | `social` | the post's theme, e.g. `fb-launch` | `group-post`, `bio` |

Examples:

```text
https://bandwith.fun/get/?utm_source=qr&utm_medium=print&utm_campaign=print-kit-2026&utm_content=poster
https://bandwith.fun/it/features/rehearsals-polls/?utm_source=riverside-studios&utm_medium=partner&utm_campaign=partner-wave-1&utm_content=email
https://bandwith.fun/?utm_source=youtube&utm_medium=video&utm_campaign=install-guide
```

For a QR code, encode the full URL (no link shortener: it hides where the
code goes and can expire). Test every printed code with an iPhone and an
Android phone before the print run.

The app's own sign-up keeps its `?start=signup&src=<spot>` links; UTM
parameters on the site don't follow the visitor into the app.
