# The check-in app on CampusPress (test version)

A test of running the HomePulse check-in app on the University's CampusPress site, with the answers stored in the
site's own HomePulse form (Formidable) instead of the study database. Nothing here changes the website.

- `switch-cp.js`: the app's data layer on CampusPress (joining, check-ins, profile, the race board).
- `cp-app.js`: put into the app just before it starts: hourly calendar reminders in Settings (the site cannot send notifications).
- `team.js`: the research team's page (private), reading the form's entries.
- `race.js`: the public race board (anonymous runner names and points only).
- `make_cpapp.py`: builds `app-page.html`, `team-page.html` and `race-page.html` from `switch/` and the files above.

    python campuspress/app-test/make_cpapp.py switch https://sites.swansea.ac.uk/homepulse/ campuspress/app-test

Pages on the site (https://homepulse.swansea.ac.uk/): `app-test/` (the app), `app-test-store/` (the form), `app-test-race/` (the race board),
`app-test-remind/` (the locked reminder records), `app-test-mine/` (two Formidable Views the app reads back from) and
`app-test-team/` (private, the team page).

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
