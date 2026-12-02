# The check-in app on CampusPress (test version)

A test of running the HomePulse check-in app on the University's CampusPress site, with the answers stored in the
site's own HomePulse form (Formidable) instead of the study database. Nothing here changes the website.

- `switch-cp.js`: the app's data layer on CampusPress (joining, check-ins, profile, the race board, the move link).
- `cp-app.js`: put into the app just before it starts: calendar reminders and the move link in Settings.
- `team.js`: the research team's page (private), reading the form's entries.
- `make_cpapp.py`: builds `app-page.html` and `team-page.html` from `switch/` and the files above.

    python campuspress/app-test/make_cpapp.py switch https://sites.swansea.ac.uk/homepulse/ campuspress/app-test

Pages on the site (https://homepulse.swansea.ac.uk/): `app-test/` (the app), `app-test-store/` (the form), `app-test-race/` (the race board),
`app-test-team/` (private, the team page).
