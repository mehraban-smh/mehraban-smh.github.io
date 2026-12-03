# HomePulse — the SWITCH home comfort study (Swansea University) — web pages

HomePulse is the participant app of the SWITCH personal
thermal comfort study, EPSRC SWITCH to Net Zero Buildings, Swansea University. Version 1.0 (October 2026)
replaced the 0.4.0 "SWITCH comfort check-in". The name is `appName` in `config.js`; the folder and the URLs stay
`switch/`. The study runs for one month, 15 December 2026 to 15 January 2027 (`studyStart` / `studyEnd` in
`config.js`; reminders stop once 15 January is over in the UK, and the dashboard offers a "Study period" range).
It is a separate project from Home Comfort NY (`homecomfort-ny/`): its own Supabase project, look,
reminder workflow, secrets and browser storage (`switch_` keys). Never share code, data or keys between them.

Three pages, all unlisted (no links from the main site, `noindex` on every page):

| Page | URL | Who |
|---|---|---|
| Study page | `https://mehraban.uk/switch/` | Participants and partners: the study, "Join the study", "Sign in" |
| Check-in app | `https://mehraban.uk/switch/checkin/` | Participants (one link for everyone) |
| Dashboard | `https://mehraban.uk/switch/dashboard/` | Research team (sign-in) |

GitHub Pages only serves files, so the check-ins need a small database. The pages are written for
[Supabase](https://supabase.com) (Postgres, London region, project `kysovekezjdoxerykkmj`) and talk to it with plain
`fetch`, no library (`switch-api.js`, `window.SWITCH`, used by the app and the dashboard). Until `config.js` is
filled in, both apps run in **local mode**: check-ins stay in the participant's browser, and the dashboard shows only
the browser it is opened in.

## Upgrading the live study to 1.6: ranges for age, height and weight, and a separate email list (once)

1. Supabase → **SQL Editor → New query** → paste the whole of `supabase-setup.sql` → **Run**. It adds `age_band`,
   `height_band` and `weight_band` to `participants`, the `study_contacts` table and `add_study_contact`, and joining
   and My home switch to the ranges. Running it again also succeeds.
2. Then push the 1.6 pages to `main`. Phones still on 1.5 keep working: what they send as exact numbers is kept
   as its range only.
3. The email asked on the last joining step is kept with the participant (`participants.email`, from 1.6.1; 1.6.0 sent
   it to the separate `study_contacts` list, which stays only for phones still on 1.6.0). It is used only to contact
   that person about the study and to share the results: it shows on the participant's dashboard page, the search
   finds a participant by email, "Copy all emails" fills a Bcc line, and it is never in the downloads. Participants
   can change it in My home. Re-run `supabase-setup.sql` for 1.6.1 before pushing its pages.

## Upgrading the live study to 1.5: participant ID and PIN, no name or email (once)

1. Supabase → **SQL Editor → New query** → paste the whole of `supabase-setup.sql` → **Run**. It keeps every
   participant, check-in and phone: `participants.email` and `name` only become optional (what earlier participants
   gave stays in the table, but the app and the dashboard no longer show it), every code already used is recorded in
   `participant_ids`, and joining, signing in and Reset PIN switch to participant IDs. It also accepts the new 1.5
   check-in answers (sunlight from 1 to 5, the fifth outfit), which a 1.5 phone would otherwise have refused.
   Running it again also succeeds.
2. Straight away, push the 1.5 pages to `main`. In between, joining and signing in on a phone still on 1.4 fail with
   "Joining is not switched on yet"; phones already signed in keep working throughout.
3. Participants who joined before keep their P code as their participant ID (P07) and sign in with it and their PIN.

## Upgrading the live study from 0.4.0 to HomePulse 1.0 (once)

1. Optional safety copy: on the old dashboard, **Download Excel**.
2. Supabase → **SQL Editor → New query** → paste the whole of `supabase-setup.sql` → **Run** ("Success. No rows
   returned"). It keeps every participant, approval, check-in and phone; running it a second time also succeeds.
3. Check, in the same editor:
   `select code, alias, alias_colour, approved, home is null as no_home from participants order by code;` (every row
   has an alias) and
   `select pg_get_function_identity_arguments(oid) from pg_proc where proname = 'save_push_subscription';` (one row,
   starting `p_key text`).
4. Straight away, push the HomePulse 1.0 pages to `main` (Pages deploys in about two minutes). In between, a phone still
   on 0.4.0 has its check-ins refused: they stay on the phone, and 1.0 sends them once the participant has signed in.
5. Close by hand any old open issue titled "N new participant(s) waiting for approval" (without "HomePulse:").
6. Tell the participants to open the app: "One more step" (in 1.0 their email and a new 4-digit PIN), then "Tell us about
   your home".

## One-time setup (a new project; about 15 minutes)

1. Create a Supabase project in the **London (eu-west-2)** region with a strong database password.
2. In the project, open **SQL Editor → New query**, paste the whole of `supabase-setup.sql`, and click **Run**. This
   creates the `participants`, `participant_pins`, `participant_devices`, `comfort_votes` and `push_subscriptions`
   tables, a `sensor_readings` table for later, the joining, sign-in, check-in, points and approval functions, and
   the row-level security policies and table permissions. Run it again whenever the file changes; it is safe to
   re-run on the live project (nothing is deleted).
3. **Authentication → Sign In / Providers → Email**: keep Email enabled and turn **off** "Confirm email". Then under
   **Authentication → Sign In / Up** turn **off** "Allow new users to sign up" (and keep anonymous sign-ins off), so
   nobody else can create a dashboard login: every research login can read and change everything.
4. **Authentication → Users → Add user → Create new user**: the research team login (email + password, tick "Auto
   confirm user").
5. **Settings → API Keys**: copy the **Publishable key** (`sb_publishable_...`) into `supabaseAnonKey` in
   `config.js`, and the **Project URL** from **Settings → Data API** into `supabaseUrl`. Commit and push. The
   publishable key is meant to be public; the functions from step 2 limit it to joining and signing in (participant
   ID and PIN), checking approval and, with a signed-in device's key, sending that participant's check-ins, reading their
   own check-ins, profile, points and the anonymous Bay Race, and registering a phone for reminders. It cannot read
   or write any table directly. A phone's reminder row can be changed only through its own push endpoint, which only
   that phone knows.

## Participants, PINs and devices

Everyone opens the same link, `https://mehraban.uk/switch/checkin/` (the study page links to it with `?start=join`
and `?start=signin`). On an iPhone in Safari the app first asks for the Home Screen copy, because only that copy can
get reminders and it keeps its own storage.

Joining asks for the participant's details and their home (nine short steps, see "The home profile") and a 4-digit
PIN, never a name or an email (since 1.5), and calls `register_participant`, which stores the profile in
`participants`, gives the participant a random 4-digit **participant ID** (`4827`: 1000 to 9999, never one given out
before, also not one of a participant removed since; every ID ever issued is kept in `participant_ids`), a random
anonymous alias for the Bay Race (Welsh wildlife: "Puffin", "Red Kite", ...; never derived from the ID) and gives the
device a key. Participants who joined before 1.5 keep their code (`P01`, `P02`, ... `P99`, `P100`, ...) as their ID.
The ID is the participant's only identity in the study: the check-ins are filed under it, the waiting screen after
joining shows it in large digits (and a toast repeats it) so they can write it down, Settings shows it as
"Participant ID", and the researcher writes it on the paper questionnaire. Every question needs an answer ("Not
sure" counts); the draft is kept on the phone (never the PIN), so "Later" carries on where it stopped. The draft also
holds a join token, so tapping Join again after a lost answer signs in to the participant the first tap made instead
of making a second one.

On another phone or tablet, or in the iPhone home-screen copy, the participant signs in with their participant ID and
PIN; every device then shows the same check-ins, points and badges. (On a phone's number pad an old code can be typed
without its P: 7 or 07 means P07.) Only hashes of the PIN and of the device keys are stored. Five wrong tries lock
signing in for 15 minutes; five more after that, an hour; then 24 hours (only a successful sign-in resets this).
PINs that are easy to guess (four equal digits, 1234, 4321, 0123, 9876, 1212, 2580) are refused whenever a PIN is
set. On the dashboard, **Reset PIN** clears a forgotten PIN and **Sign out devices** stops all of a participant's
device keys (a lost phone). Participants ask for a reset by email, at s.mehraban2@swansea.ac.uk (the study contact
in the app and on the study page).

Reset PIN shows the researcher a 6-digit **reset code**, once (only its hash is stored). Give it to the participant in
person or on the phone: in the app they choose "I have registered before", enter their participant ID and a new PIN,
and the app then asks for the reset code. It works for 7 days and only until a PIN is chosen with it; Reset PIN again
gives a new one. A wrong or expired code counts as a wrong try. The ID alone is never enough to choose a PIN. The same
applies to anyone who joined before HomePulse 1.0 and never chose a PIN. After a first PIN, "Tell us about your home"
(the same steps, with what is already known filled in) if the profile is not complete. Nobody can check in before
their profile is complete. Settings → My home shows the profile and edits it section by section.

Signing in never reveals whether an ID is registered without a PIN attempt, but IDs are short: anyone can try them,
and "We could not find that participant ID" tells them which do not exist. What protects an account is the PIN and the
lock after five wrong tries (per participant: roughly 20 guesses in the first hours, then 5 a day, out of about 9,990
PINs). If you suspect misuse (a participant locked out who did not try, or "Locked after wrong PINs" on the
dashboard), sign the participant out on all devices and reset their PIN while you are in touch with them.

### Approval

The link is public, so a registration has to be approved before it counts:

1. A new participant starts as **awaiting approval** (`approved = false`). The database refuses their check-ins and
   reminder sign-up until then, and the app shows a waiting screen that checks every minute.
2. Within the hour the reminders workflow (`switch/push/notify.js`) opens one **issue in this repository** titled
   "HomePulse: 1 new participant waiting for approval" (or "HomePulse: 3 new participants ..."), assigned to you, so GitHub
   emails you. It contains only the participant IDs, the registration times and the dashboard link (the repository is
   public). The issue closes itself once everyone it lists has been approved or removed. Only issues starting
   "HomePulse:" opened by the workflow itself are ever read or closed.
3. Open the **dashboard**: everyone waiting is listed at the top with their participant ID, when they signed up and a
   home summary. Check the ID against the one the participant has (on their waiting screen, or the one you wrote on
   their paper questionnaire), then click **Approve** to let them in or **Remove** to delete the registration (with
   their PIN, device keys and phones; their check-ins are kept, and the ID is never given out again). Anyone you do not
   recognise, remove.

## The home profile

Stored as one JSON object in `participants.home`, metric. Null for participants who joined before 1.0 until they
fill it in. Only the first half of the postcode is stored: the database refuses anything else.

| Key | Values |
|---|---|
| `postcode_area` | first half of the postcode, upper case (`SA1`, `CF10`): matches check-ins to local weather |
| `home_type` | `detached`, `semi`, `end_terrace`, `mid_terrace`, `bungalow`, `flat` (flat or maisonette), `other` (1.3, with `home_type_other` as typed) |
| `main_road` | 1.3: `on`, `near`, `no`, `unsure` (on or near a main road) |
| `flat_position` | flats only: `basement`, `ground`, `middle`, `top` |
| `tenure` | not asked from 1.3; older profiles: `own`, `housing_association`, `council`, `private_rent`, `shared_ownership`, `other` |
| `year_built` | `pre1919`, `1919_1944`, `1945_1964`, `1965_1982`, `1983_2002`, `2003_plus`, `unsure` |
| `floors` | 1–3 from 1.3 (3 means 3 or more); 4 (4 or more) in older profiles |
| `bedrooms` | 0–4 from 1.3 (4 means 4 or more); up to 6 in older profiles |
| `floor_area_m2` | number (the EPC's "Total floor area"), or null when not sure; can be typed in square feet (1.3), stored in m² |
| `epc` | `A`–`G` or `unsure` |
| `adults`, `children`, `pets` | counts |
| `bedroom_share` | others sleeping in the participant's bedroom: 0, 1, 2, 3 (3 or more) |
| `changes`, `changes_note` | 1.3: `no` / `yes` (changes at home expected during the study), and what, as typed |
| `pet_door` | 1.3, homes with pets: `no` / `yes` (opens an outside door for them regularly) |
| `drying`, `drying_room` | 1.3: `no` / `yes` (dries clothes indoors), and the room, as typed |
| `tariff` | 1.3: `standard`, `prepay`, `time_of_use` (cheaper at certain times, e.g. Economy 7), `unsure` |
| `main_heating` | a list from 1.5 (every kind of heating the home has; one value until 1.4), with `wood_burner` from 1.5 (`solid` is then coal or another solid fuel); from 1.3: `gas`, `oil_lpg`, `heat_pump`, `storage`, `electric`, `infrared`, `communal`, `solid`, `none`, `unsure`; older profiles also `gas_combi` (no hot water tank), `gas_tank`, `oil`, `lpg`, `ashp` (air source heat pump), `gshp`, `storage` (storage heaters), `electric` (radiators or panel heaters), `communal`, `solid`, `none`, `unsure` |
| `other_heaters` | anything else used to keep warm, from 1.3: list of `plugin`, `fire` (fire or stove), `electric_blanket`, `hot_water_bottle`, `blankets`, `curtains` (closing them), `other` (with `other_heaters_other` as typed), or `none`; older profiles: `plugin`, `gas_fire`, `electric_fire`, `stove` (wood burner or multi-fuel), `open_fire`, `electric_blanket`, or `none` |
| `heating_pattern` | `always_on` (the thermostat turns it on and off; added 1.1), `timer`, `when_needed`, `most_day`, `rarely`, `unsure` (1.3), `not_me` (someone else controls it; until 1.2) |
| `heating_times` | 1.3: `set` (with `heating_wd_start`, `heating_wd_end`, `heating_we_start`, `heating_we_end` as HH:MM, weekdays and weekends), `varies` or `unsure` |
| `payment` | no longer asked since 1.1; older profiles: `prepay`, `bill`, `in_rent`, `unsure`, `prefer_not` |
| `controls` | list of `room_stat`, `smart`, `programmer`, `trvs`, or `none` / `unsure` |
| `stat_display` | no longer asked since 1.1; older profiles: `yes`, `no`, `no_stat` |
| `setpoint_c` | usual thermostat setting in °C, or null |
| `bedroom_trv` | no longer asked since 1.1; older profiles: `yes`, `no`, `no_radiator`, `unsure` |
| `wall_insulation` | a list from 1.5 (one value until 1.4): `cavity`, `external`, `internal`, or `none` / `unsure` |
| `gender_identity` | 1.6.2, gender as well as sex (Prof. Walker): `woman`, `man`, `non_binary`, `another`, `prefer_not` |
| `control_warmth`, `control_air` | 1.5, how much control they feel they have over how warm or cool the home is, and over its fresh air and air quality: 1 (no control at all) to 5 (complete control) |
| `loft` | not asked from 1.3; older profiles: `yes`, `no`, `no_loft`, `unsure` |
| `glazing`, `glazing_notes` | `single`, `double`, `triple`, `unsure` (`mixed` until 1.2), and from 1.3 optional notes as typed (rooms with another type) |
| `windows_open` | not asked from 1.3; older profiles: `yes`, `some`, `no` |
| `damp` | not asked from 1.3; older profiles, damp or mould seen in the last year: list of `bedroom`, `living`, `kitchen`, `bathroom`, `elsewhere`, or `none` / `unsure` |
| `bedroom_facing`, `bedroom_side` | `N` … `NW` or `unsure`: the way the bedroom window faces, and the side of the home the bedroom is on, read from the phone's own compass app |
| `bedroom_facing_deg`, `bedroom_side_deg` | the compass number typed (0–359), when typed |
| `window_short`, `window_long`, `window_night` | 1.3, in winter, how often a window is opened for a few minutes / for an hour or more in the day / overnight in the bedroom: `often`, `sometimes`, `rarely` |
| `window_putoff`, `window_putoff_other` | 1.3, what puts them off opening windows: list of `noise`, `fumes`, `security`, `heat`, `other` (as typed), or `none` |
| `vent_kitchen`, `vent_bathroom`, `vent_trickle`, `vent_whole_house` | 1.3, kitchen and bathroom extractor fans, trickle vents, whole-house ventilation: `use` (has it and uses it), `rarely`, `no` (doesn't have it), `unsure` |
| `overheat` | 1.3, the home gets uncomfortably warm: `often`, `sometimes`, `rarely` |
| `cool_down`, `cool_down_other` | 1.3, how they cool down: list of `windows`, `fan`, `ac`, `blinds`, `lighter` (clothes), `room` (a cooler room), `other` (as typed), or `none` |
| `feel_cold`, `feel_warm` | 1.3, compared with most people, how easily they feel cold / too warm: `more`, `same`, `less` |
| `prefer_not` | 1.3, list of `birth_year`, `height`, `weight` answered "Prefer not to say" (those columns are then empty) |
| `consent`, `consent_at` | 1.3, the five consent statements ticked when joining (`info`, `choice`, `link`, `skip`, `agree`) and when |

Sex (in the `gender` column: `female`, `male`, `prefer_not` from 1.5; gender answers until 1.4), age, height and weight as ranges from 1.6 (`age_band`: `18_24` ... `65_74`, `75plus`; `height_band`: `lt150`, `150_159` ... `180_189`, `190plus`; `weight_band`: `lt50`, `50_59` ... `100_109`, `110plus`; each also `prefer_not`; year of birth, height (cm) and weight (kg) until 1.5) and thermal sensitivity (`cold`, `average`, `warm`) stay in their
own `participants` columns. From 1.3 the sensitivity is made from `feel_cold` and `feel_warm`: `cold` when only the cold comes
more easily than to most people, `warm` when only the warmth does, otherwise `average`. Height and weight can be typed in ft/in and st/lb; they are stored metric.

## The check-in

From 1.5 a check-in starts with "Are you able to do a check-in now?". "Yes, I can" goes on to "Where are you right now?"
(a room, `room`), "How long have you been in this room?" (`room_time`) and the questions; "Not right now" asks "When would
you be able to do it?": in one, three or five hours, when they open the app again (12 hours at most), or not today (until their
reminder hours start tomorrow). The app never asks whether anyone is at home (1.4 started with "Where are you right now?"
and an "I'm not at home" answer; the reminder's buttons read "I'm home" / "Not home" until 1.4, "Check in now" / "Later"
from 1.5, with the same ids). Until 1.3 it started with "Are you at home right now?" (`at_home` `long` or `recent`), and
asked the room sixth and, with the heating on, how long it had been on (`heating_for`); 1.4 asks neither of those.

Every check-in asks the same questions in the same order, all starting unanswered (there is no "still the same"
shortcut since 1.0; `same_as_last` is always false). Since 1.3 (the questions agreed after the November 2026 review)
preference has five points, clothing is one tap on one of four ready-made outfits, the wall has "Hot", and the two
last-30-minutes questions are shorter:

| Step | Column | Answers |
|---|---|---|
| Where are you right now? (1.4; "Which room are you in?", asked sixth, until 1.3) | `room` | `living`, `bedroom`, `kitchen`, `bathroom`, `other` (somewhere else at home); `office` until 1.3 |
| How long have you been in this room? (1.4) | `room_time` | `lt15`, `15_60`, `gt60` |
| How warm or cool do you feel right now? | `tsv` | −3 cold … +3 hot |
| Would you like to be… | `preference` | `much_cooler` (1.3), `cooler`, `same`, `warmer`, `much_warmer` (1.3); from 1.3 `cooler` and `warmer` read "A bit cooler" and "A bit warmer" |
| Is the temperature here acceptable to you right now? ("Are these conditions acceptable to you?" before 1.3) | `acceptability` | `acceptable`, `unacceptable` (older rows: the four-point ids) |
| How warmly are you dressed right now? (1.3) | `garments`, `clo` | one outfit, five from 1.5: `outfit_vlight` (0.30), `outfit_light` (0.50), `outfit_medium` (0.70), `outfit_warm` (0.90), `outfit_vwarm` (1.20); 1.3 and 1.4 had four (0.35, 0.55, 0.75, 1.00); clo is the outfit's |
| What are you wearing? (before 1.3) | `garments`, `clo` | `tshirt`, `long`, `jumper`, `hoodie`, `shorts`, `trousers`, `joggers`, `skirt`, `pyjamas` (0.57), `coat_light` (0.25), `coat_winter` (0.60), `socks`, `slippers`, `blanket`, `duvet`; clo summed (ASHRAE 55 / ISO 7730) |
| What have you been doing for the last 15 minutes? | `activity`, `met` | `sleep`, `lying`, `sit`, `desk`, `stand`, `house`, `walk`, `exercise` |
| Can you feel air moving around you? | `air` | `still`, `slight`, `draughty` |
| How much sunlight is falling on you right now? (1.5; "Is direct sunlight falling on you right now?" in 1.4) | `sun` | `1` (none) to `5` (bright, direct sunshine); `no`, `yes` in 1.4; `dark` until 1.3 |
| Is your heating on right now? (1.0) | `heating_on` | `on`, `off`, `unsure` |
| Which heating is on? (1.0–1.1 only, when on and the home had more than one system; empty from 1.2) | `heating_src` | the home's `main_heating` / `other_heaters` ids, `other` |
| How long has it been on? (1.0 to 1.3 only, when on; empty from 1.4) | `heating_for` | `always` (the thermostat switches it on and off; added 1.1), `30_60`, `1_2h`, `2_4h`, `gt4h`, `unsure` (`lt30` in 1.0 check-ins only) |
| Touch the nearest outside wall… how does it feel? (1.0) | `wall` | `no_reach` (listed first), `cold`, `cool`, `neutral`, `warm`, `hot` (1.3) |

The thermostat reading ("What does your thermostat show?", `stat_temp_c`) was asked in 1.0 only; from 1.1 the column stays
empty.
| In the last 30 minutes, did you do any of these? | `actions` | `win_open`, `win_close`, `door_open`, `door_close`, `heat_up`, `heat_down`, `layer_on`, `layer_off`, `blanket`, `fan`, `curtains`, `moved` (opened/closed and up/down exclude each other). From 1.3 only `win_open`, `win_close`, `heat_up`, `heat_down`, `layer_on` ("more clothes or a blanket"), `layer_off` ("some clothes"), `fan` and `curtains` ("closed the curtains or blinds") are offered |
| In the last 30 minutes, did you have or feel any of these? | `notes` | `hot_drink`, `cold_drink`, `ate`, `hungry`, `tired`, `unwell` (`hungry` and `tired` not offered in 1.3 only) |

Fields of steps that were not asked are null. A review page lets any answer be changed; after "Save check-in" a
toast offers Undo for 6 seconds, then the check-in is sent, or waits in the queue when offline. Check-ins reach the
database only through `submit_checkin`, with the device's key: the database files the row under that participant,
answers "duplicate" for a retry it already has, and keeps only the app's own answer values (anything else becomes
empty, numbers are kept in range). A row the database calls invalid stays in the queue for the team to look at.
A new check-in opens 55 minutes after the last one on any device (`checkinGapMin`; 45 until December 2026); reminders
never come sooner.
The answers dropped in 0.4.0 stay in the `comfort`, `comfort_score`, `humidity` and `air_pref` columns.

The app has four tabs: **Today** (Check in now, the daily goal of 4 and the weekly goal of 7 goal days, the week,
reminders, points, the Bay Race and the latest badge), **Race**, **My check-ins** (charts and every check-in; tap one
for the details) and **Settings** (Language / Iaith, reminder hours, My home, account, sign out). Since 1.2 the app
is in English and Welsh: the language is the first choice on the welcome screen, can be changed any time in
Settings, and is kept on the device (`switch_lang`) and on the account (`participants.lang`, `en` or `cy`), so other
devices and the reminders follow it; `?lang=cy` from the Welsh study page shows the app in Welsh. The Welsh text is
in `checkin/i18n.js` and should be checked by a fluent speaker before it is promoted. The
service worker caches the app's files (network first), so it opens without a connection. When changing JS or CSS,
bump `?v=` in `checkin/index.html` and the cache name in `checkin/sw.js` (and `?v=` in `dashboard/index.html` when
`switch-api.js` or `config.js` change).

## Points, badges and the Bay Race

Points are computed in the database by one function (`sw_points` in `supabase-setup.sql`), which the Bay Race and
the dashboard use; the app (`checkin/game.js`) computes the same for instant feedback. A check-in counts when it is
at least 55 minutes after the participant's previous one, not in the future, and among the first 15 counted that UK
day: 10 points each, 20 more for a day with 4 (a goal day), 50 more for a Monday-to-Sunday week of goal days
(counted in the period that holds its Sunday). A check-in that reached the server more than 48 hours after its own
time (or claims a time in the future) is kept as data but scores nothing, so points cannot be collected by
back-dating. These numbers are also in `config.js` (`checkinGapMin`, `dailyGoal`, `points`): change both together. In December
2026 `checkinGapMin` went from 45 to 55 minutes for the University version (CampusPress), which counts points in the
app; `sw_points` in the database still says 45 and needs the same change before the website version is used again.
Participants waiting for approval see only themselves in the race.

The Bay Race runs from Swansea Marina to Mumbles lighthouse, this week, last week (final standings) or this month;
the lighthouse is the daily
goal every day plus the full-week bonus (470 points a week). Taking part in the race is not optional (since 1.2;
`race_hidden` is ignored): every approved participant appears, but only as their alias and its animal picture, shown
in Welsh in the Welsh app; nobody sees another participant's name, code or answers. Badges are private (36 in nine groups since 1.2: getting started; 10 to 200 check-ins; 5 to 31 goal days; streaks of 3 to 31
days; 2 to 4 full weeks; times of day; check-ins started from a reminder; taking part (10 and 14 different days, the
outside-wall question); and the season: 21 December, Christmas Day, New Year's Day and the last day). They are worked
out on the phone from the participant's own check-ins and reward taking part only, never particular answers (the list
and rules are in `checkin/game.js`). No prizes are promised; the points are stored so the team can run
a reward scheme later (the dashboard lists them by code).

Every Monday the week's race and goals start again from zero. So that a new week never looks like lost data, the
points chip on Today shows all-time points (with the week's place only once the week has points), and while the new
week is still empty the race and Today say "A new race started on Monday" with the participant's finish last week.

## Testing

Add `?debug=1` to the check-in URL to see a "What gets stored" panel with every row, a copy-as-CSV button, and
controls to seed or clear example data. Example rows are never synced. `?p=` in the URL no longer gets anyone in:
check-ins and reminder sign-ups need a signed-in device of an approved participant, so for an end-to-end test join
normally and approve yourself on the dashboard. Without a database configured (local mode, participant P00) nothing
needs approving. The local test bench (`Documents/switch-dev/mock/server.js`, not in this repository) fakes the whole
database, including `/__seedswitch?n=12` for a realistic study.

## Reminders (push notifications) and approval emails

Every hour, on the hour, the Supabase database starts a GitHub Actions workflow (`.github/workflows/push-reminders.yml`;
see "The reminder clock" below), which runs two scripts in `switch/push/`:

- `send.js` reads the registered phones from `push_subscriptions` and sends a web push to each one that is due. A
  phone is sent to when the study has not ended (`studyEnd` in `config.js`, when set, is the last day, UK time), its
  participant is still registered and approved, reminders are on and not paused, at least 55 minutes
  (`checkinGapMin`) have passed since the participant's last check-in on **any** of their devices (each check-in
  moves `last_vote_at` on all their phones), it has not had a reminder yet in this clock hour (nor in the last 45
  minutes), and the phone's local time is inside the participant's home hours (07:00–22:00 every day unless they
  change it in the app; 1.0 used weekdays 17:00–22:30 and weekends 09:00–22:30, and phones still on those were moved
  to the new default once in 1.2), with an optional **second window** for weekdays and for weekends,
  stored in `weekday2_start/end` and `weekend2_start/end`). The gap is 55 minutes rather than an hour because the
  clock runs on the hour: a check-in up to five minutes after a reminder still gets the next one, which a 60-minute
  gap would always miss. Every window must end after it starts (for "until midnight" the app asks for 23:59). A run in
  the first few minutes of the hour is judged at the top of the hour. Local time is read in the phone's own time
  zone (`tz`, reported every time the app opens), else `timeZone` from `config.js` (`Europe/London`). The push
  expires after 25 minutes, so an offline phone never receives a backlog. The notification reads "HomePulse: how does
  your home feel?" (the name comes from `appName`).
- `notify.js` opens one "HomePulse: ..." issue listing every newly registered participant who is still waiting for
  approval, at most 25 per run, records in `participants.notified_at` that you have been told once the issue
  exists, and closes the issues whose participants have all been approved or removed.

The app never writes `push_subscriptions` directly. Turning reminders on calls `save_push_subscription` with the
device's key, so only a signed-in, approved participant can register a phone, and only under their own code (at most
ten phones each); everything after that ("No, I'm out", new home hours, turning reminders off, the time zone, and the
notification's "Not home" button) calls `update_push_schedule` with the phone's push address (its "endpoint", which
only that phone knows), and changes only that phone's row. Only endpoints at the browser push services are accepted
(`push_endpoint_ok()` in `supabase-setup.sql` and `PUSH_SERVICE` in `send.js`). When the app opens it checks that
the reminder service still knows the phone and subscribes again by itself if the subscription expired; if the phone
will not allow that, Today says reminders have stopped.

On Android the notification has "I'm home" and "Not home" buttons; "Not home" pauses reminders for two hours
without opening the app. On iPhone the notification opens the app, which asks "Are you at home?" first.

One-time setup, after the database setup above:

1. In the GitHub repository open **Settings → Secrets and variables → Actions** and add two repository secrets:
   - `SUPABASE_SERVICE_ROLE_KEY`: a **secret key** from Settings → API Keys → Secret keys (`sb_secret_...`). It
     bypasses row-level security, so it must only ever live in this secret, never in the site.
   - `VAPID_PRIVATE_KEY`: the whole content of `Documents\switch-vapid-private-key.txt` on the machine where the
     pages were built (one 43-character line). The matching public key is already in `config.js`.
   The approval issues need no extra secret: the workflow's own `GITHUB_TOKEN` has `issues: write`.
2. Test it: **Actions → Comfort check-in reminders → Run workflow**, type a participant code that has turned
   reminders on, and the phone should buzz within a minute. Tick "dry run" to only see the decisions in the log.
   On your own machine, `SELFTEST=1 node send.js` (Git Bash) or `$env:SELFTEST=1; node send.js` (PowerShell) in
   `switch/push` checks the decision rules (home hours, the second window, pauses, time zones and the clocks
   changing, one reminder per hour, the check-in gap, approval, and the end of the study) with no secrets and no
   network.
3. Start the reminder clock (next section).

Participants turn reminders on from the "Turn on notifications" card on Today (or when they first tap "Check in
now"). On iPhone this only works inside the home-screen copy of the app, and the app says so. Since 1.1, phones and
tablets cannot check in until notifications are on (the study relies on reminders at different times of day): there
is no "Check in without them" there, a blocked permission gets the steps to allow it, and a phone that cannot get
web push is told to update or to check in from a computer. Laptops and desktops can still check in without them.

### The reminder clock

GitHub's own schedule is best effort (in September 2026 the hourly schedule ran only five or six times a day), so
the workflow keeps it only as a backup (at 7 and 37 minutes past the hour) and the Supabase database starts it at
the top of every hour instead: `supabase-reminder-clock.sql` sets up a `pg_cron` job that calls GitHub's "workflow
dispatch" API through `pg_net`. The sender reminds a phone at most once per clock hour, so the clock and the backup
never double up. Once, about five minutes:

1. On GitHub: **Settings → Developer settings → Personal access tokens → Fine-grained tokens → Generate new
   token**. Repository access: **Only select repositories → mehraban-smh.github.io**. Repository permissions:
   **Actions → Read and write** (nothing else). Pick an expiry date after the end of the study, and note it: when
   the token expires the clock stops and only the backup schedule is left.
2. In Supabase: **SQL Editor → New query**, paste this one line with the token in it, **Run**, then delete the
   query without saving it (the token is kept encrypted in Supabase Vault, never in this repository):
   `select vault.create_secret('github_pat_...', 'switch_github_token');`
3. Paste the whole of `supabase-reminder-clock.sql` into a new query and **Run**.
4. Test it: run `select public.switch_start_reminders();`. A new "Comfort check-in reminders" run appears under
   **Actions** within seconds, and `select status_code, content, created from net._http_response order by created desc limit 5;`
   shows `204` (or `200`). `401` means the token is wrong or has expired; `403` or `404` that it lacks "Actions:
   Read and write" on this repository.

A new token later: `select vault.update_secret((select id from vault.secrets where name = 'switch_github_token'), 'github_pat_...');`.
To stop the reminders at the end of the study: `select cron.unschedule('switch-reminders');` and, under **Actions →
Comfort check-in reminders**, "Disable workflow". GitHub also disables a scheduled workflow by itself in a public
repository after 60 days without any commit; if the Actions page says so, click "Enable workflow". The workflow
file name `push-reminders.yml` must not change: the clock calls it by name.

## Research dashboard (`/switch/dashboard/`)

Sign in with a research login (Supabase Auth, email and password). The sign-in lasts while the tab is open and
renews itself; if it cannot, the page says so and keeps what is on screen. The key button changes your password.

- **Overview**: tiles for check-ins, active participants, check-ins per person per day against the daily goal of 4,
  the share opened from a reminder, and this week's points. Choose 7 days, 30 days, Study period (when `studyStart`
  is set) or All time (from the first real check-in). Days and hours are the UK time of the check-in's timestamp.
  Check-ins with impossible dates (a phone clock far off) are left out of the charts but kept in the table and
  downloads. Once `studyEnd` has passed, the windows stop at the last day of the study.
- **Waiting for approval**: new sign-ups with their home summary, Approve or Remove.
- **Charts** (each with a Table view): thermal sensation, check-ins per day, a weekday × hour map, preference and
  acceptability, the outside wall by touch, heating on/off and which heating, the thermostat reading against how
  people feel, clothing over time, rooms and activity, and actions and notes.
- **Points and the Bay Race**: this week, this month or all time, with participant IDs, aliases, counted check-ins,
  goal days, full weeks, points and rank (participants only ever see aliases).
- **Home profiles**: a tally of every home question.
- **A participant**: participant ID, profile, PIN and devices (with "PIN reset" while a reset code is waiting to be
  used), reminders, Bay Race setting, points, the home profile, their charts and every check-in, with **Reset PIN**
  (shows the reset code), **Sign out devices** and **Remove** (deletes the profile, PIN, devices and reminder phones;
  check-ins already submitted stay under the ID). Since 1.5 the dashboard shows no names or emails, also not the ones
  participants gave before (they stay in the `participants` table).

**Downloads** contain every check-in for the selection and every stored column: `participant, local_time, ts,
prompt, at_home, tsv, preference, clo, garments, met, activity, room, acceptability, air, sun, actions, notes,
same_as_last, seconds, app_version, client_id` (the 0.4 order), then `tz_offset_min, heating_on, heating_src,
heating_for, stat_temp_c, wall, id, created_at`, then the legacy `comfort, comfort_score, humidity, air_pref`. `ts`
is the phone's clock; `created_at` is when the server received the check-in (a large gap means it waited offline).
Lists are joined with `|`, and stored ids are kept (the Labels sheet translates them).

- **CSV**: check-ins only (no names or emails), UTF-8 with BOM; text Excel would treat as a formula starts with an
  apostrophe.
- **Excel**: *Participants* (participant ID, profile, alias, race setting, `updated_at`, `notified_at`, PIN and
  devices, phones, points, and every home answer as its own column; never a name or email), *All*, *Points*, one sheet per participant, and *Labels*.
  Numbers are real numbers. SheetJS 0.18.5 is loaded from cdnjs with an integrity hash; if it cannot load, use
  Download CSV.

## Room sensor data

Each home has one or two Tapo sensors, in the living room and (where there are two) the bedroom. Their readings are
not sent to the database: the research team exports them from the Tapo app and aligns them with the check-ins
afterwards, by participant, room (each check-in records which room the participant is in: `room`, `living` or
`bedroom` for the sensor rooms) and time. The `sensor_readings` table in `supabase-setup.sql` is unused. Live readings from a smart thermostat or a Zigbee hub cannot reach a phone web app directly (no browser on
iPhone can talk to those devices); that would need the hub's own cloud service and a server-side import.

## The app on the University's CampusPress site: reminders

The check-in app also runs, as a test, on the University's CampusPress site (https://homepulse.swansea.ac.uk/app-test/),
where all of its data is kept in the site's own form (built from the `campuspress-app-test` branch). That site cannot
have a service worker or run anything on a timer, so two small parts of its reminders live here; neither stores any data:

- `switch/remind/` (index.html, sw.js): on Android and computers, the app's "Turn on notifications" comes here. After one
  tap it asks for notifications, subscribes with `vapidPublicKey` and goes straight back to the app (`#push=...`).
  iPhones need none of this: the app added to the Home Screen subscribes itself (Declarative Web Push, iOS 18.4+).
- `switch/push/cp-send.js` with `.github/workflows/homepulse-campuspress-reminders.yml`: a minute or two past each hour
  (it starts when `push-reminders.yml` or `homecomfort-ny-reminders.yml`, which the Supabase clocks start on the hour,
  finishes; GitHub's own schedule, every 5 minutes, is only a backup and did not run once in the first day), at most
  once per UK clock hour, it reads the locked reminder records from the site's public page `app-test-remind/`, opens them
  with a key derived from `VAPID_PRIVATE_KEY` (`switch/push/remkey.js`; no other secret), and sends the reminders with
  the same rules as `send.js` (home hours, not paused, until `studyEnd`), and none for an hour when the last check-in
  was less than `checkinGapMin` (55) minutes before that o'clock time: a check-in at 17:53 means no 18:00 reminder, the
  next one at 19:00; one at 18:06 means none at 19:00 (54 minutes), the next at 20:00. The app's "Next reminder" says the same.
  `SELFTEST=1 node cp-send.js` checks the rules. "Run workflow" with a participant ID sends that participant a test
  reminder now (untick "Only log").
