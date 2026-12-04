# The check-in app on CampusPress (test version)

A test of running the HomePulse check-in app on the University's CampusPress site, with the answers stored in the
site's own HomePulse form (Formidable) instead of the study database. Nothing here changes the website.

- `switch-cp.js`: the app's data layer on CampusPress (joining, check-ins, profile, the race board).
- `cp-app.js`: put into the app just before it starts: hourly calendar reminders in Settings (the site cannot send notifications).
- `team.js`: the research team's page (private), reading the form's entries.
- `race.js`: the public race board (anonymous runner names and points only).
- `make_cpapp.py`: builds `app-page.html`, `team-page.html`, `team-data-page.html`, `race-page.html` and
  `remind-page.html` from `switch/` and the files above.

    python campuspress/app-test/make_cpapp.py switch https://homepulse.swansea.ac.uk/ campuspress/app-test

Pages on the site (https://homepulse.swansea.ac.uk/): `app-test/` (the app), `app-test-store/` (the form), `app-test-race/` (the race board),
`app-test-remind/` (the locked reminder records), `app-test-mine/` (two Formidable Views the app reads back from),
`app-test-team/` (private, the team page) and `app-test-team-data/` (private, the entries for the team page).

## Sized for the study (60 participants, hourly check-ins 7 am–10 pm, 31 days: about 32,000 entries)

No page lists every entry at once. Formidable Views of the HomePulse form (form 3):

| View | Shows | Used by |
|---|---|---|
| 87 team data | `HPT|entry|kind|participant|device|data|HPE` for the entries after `?after=`, oldest first, 1,000 a page (`frm-page-87=`) | `app-test-team-data/` (private) |
| 88 race board | each participant's newest race figures (race not empty, participant "unique: newest") | `app-test-race/` |
| 89 reminder records | the reminder column of the "reminder" entries | `app-test-remind/` |
| 90 newest check-in per phone | the reminder column of each device's newest check-in | `app-test-remind/` |
| 118 reminder records, last 3 hours | the reminder column of every entry made in the last 3 hours (entry creation date, no field filter) | `app-test-remind/` |
| 91 joining order | a `j` for every joining entry before `before=` (between `HPR` and `HPRE`) | the form's success message |
| 48 read-back | a participant's own entries for the right lock, after `?after=` | `app-test-mine/` |
| 49 participant check | whether an ID has locked entries (at most one row) | `app-test-mine/` |

- The team page reads the data page a page at a time (the first, then four at once: the site takes 3–9 seconds for
  1,000 entries) and keeps a copy in the browser (IndexedDB), so a later visit reads only the new entries. The data
  page also says how many entries the form has (`[frm-stats id=10 type=count]`); when the form has fewer than at the
  last visit (entries were deleted), the page reads everything again.
- **Views can be a few minutes behind.** Formidable keeps each field filter's result in the site's object cache for
  5 minutes, and on this site a new entry does not clear it (seen on 4 December 2026: a new entry showed up in a
  View filtered on a field only when that cache ran out). Views filtered on the entry number or the creation date
  are always current. So the reminder page also lists every record of the last 3 hours (View 118): the sender sees
  a check-in made just before the hour. Signing in on another phone and the race board can lag by up to 5 minutes.
- The form's success message is `HPOK [id] HPEND[if 10 equals="join"] [display-frm-data id=91 before="[id]"][/if 10]`:
  a joining participant's runner name comes from how many joined before them. **Do not delete joining entries during
  the study**: a later participant could then get the same runner name as an earlier one.
- Participant IDs come from the entry number and repeat every 9,000 entries (entry numbers count every form on the
  site). After joining, the app checks with View 49 that the ID is free, and joins again if it is not.
- The PIN is kept in each participant's "pin" entry (from 4 December 2026), and the team page shows it on request,
  so the team can tell a participant who forgot it.

Signing in on another phone: every entry for a participant carries a lock made from their ID and PIN (the form's
"lock" field, 19). `app-test-mine/` shows a participant's own entries only for the right lock (View 48: lock is
`L[get param=k]`, sorted by entry ID; it shows nothing without it) and says whether an ID has locked entries at all
(View 49: participant is `[get param=who]` and lock starts with `L`; not `p`, which WordPress keeps for itself), so the app can bring back the answers,
check-ins and home hours, and tell a wrong PIN.

The "data" field (13) holds `x:` and the hex of the answers' JSON in UTF-8 (in Python:
`json.loads(bytes.fromhex(v[2:]).decode('utf-8'))`). Entries from before 3 December 2026 hold `b64:` and base64
instead (`json.loads(base64.b64decode(v[4:]))`). Hex, because Formidable's spam check ("Check denylist" in Global
Settings) refuses an entry that holds any of about 66,000 short spam words anywhere in it ("Your entry appears to be
blocked spam!"), and long base64 text holds one by chance in about one check-in in four. None of those words can be
made of 0-9 and a-f.
