/* HomePulse research dashboard on the University's CampusPress site: the private page "dashboard/", which only the
 * site's administrators can open. It follows the study (who is checking in and who has gone quiet, how people feel,
 * heating, clothing, rooms, the Bay Race points, the home profiles) and downloads every check-in as CSV or Excel.
 *
 * Layout: a sidebar with the participants (the "n of 60" card, search, filters and one row per participant with their
 * last seven days) and a main column with key-figure tiles and numbered sections of chart cards. Every chart has a
 * Table view of its numbers. Colours: brand.css (HomePulse teal; the seven comfort colours only for thermal sensation).
 *
 * Data: window.hpDash (data.js), which reads the HomePulse form's entries from the private data page named by the
 * page root's data-src (cp-entries.js keeps one copy in the browser, shared with the team page, so only new entries
 * are read). The first reading shows a progress bar. Refresh reads the new entries; while the page is in view it
 * checks for new entries every 10 minutes by itself. Nothing here changes the study's data.
 *
 * Days and hours are UK time (config.js timeZone) from the check-in's `ts`, the rule the points use. The points are
 * worked out here with the app's own rules (switch-api.js score and pointsIn).
 *
 * Browser storage: localStorage homepulse_dash_range and homepulse_dash_sort (display choices only). */
(function () {
  'use strict';
  const S = window.SWITCH, HCI = window.HCI, DATA = window.hpDash;
  const app = document.getElementById('app');
  const root = document.getElementById('hp-dash') || document.body;
  if (!app) return;
  if (!S || !HCI || !DATA) { app.innerHTML = '<div class="state" role="alert">The dashboard could not load all of its parts. Reload the page.</div>'; return; }
  const cfg = S.cfg || window.SWITCH_CONFIG || {};

  /* ---------------------------------------------------------------- study constants */
  const TZ = cfg.timeZone || 'Europe/London';
  const GOAL = Number(cfg.dailyGoal) || 4;
  const PTS = Object.assign({ checkin: 10, goalDay: 20, fullWeek: 50, dailyCap: 15 }, cfg.points || {});
  const TARGET = 60;             // participants the study recruits
  const QUIET_DAYS = 2;          // "Quiet" once a participant has not checked in for this many days
  const TABLE_CAP = 400;         // rows in the on-screen table (the downloads have everything)
  const MATRIX_DAYS = 62;        // days in the "day by day" grid (the latest ones of the range)
  const SANE_FROM = '2026-09-01';  // the first release was 8 Sep 2026: anything earlier is a bad clock
  const AUTO_MIN = 10;           // minutes between the automatic checks for new entries, while the page is in view
  const TEAM = (root.dataset && root.dataset.team) || '';
  // the eight runner colours of the Bay Race (alias_colour 0-7), brand.css --r0 ... --r7
  const RUNNER = [0, 1, 2, 3, 4, 5, 6, 7].map(i => 'var(--r' + i + ')');

  /* Every stored check-in column, in download order. The 0.4 columns keep their old order (scripts that read
   * the old files by position still work), the 1.0 columns follow, then the legacy columns no version since 0.4
   * writes; any column the database adds later is appended automatically. */
  const COLS = ['participant', 'local_time', 'ts', 'prompt', 'at_home', 'room_time', 'tsv', 'preference', 'clo', 'garments', 'met', 'activity', 'room', 'acceptability', 'air', 'sun', 'actions', 'notes', 'same_as_last', 'seconds', 'app_version', 'client_id',
    'tz_offset_min', 'heating_on', 'heating_src', 'heating_for', 'stat_temp_c', 'wall', 'id', 'created_at'];
  const LEGACY_COLS = ['comfort', 'comfort_score', 'humidity', 'air_pref'];
  const NUM_COLS = new Set(['tsv', 'clo', 'met', 'seconds', 'tz_offset_min', 'stat_temp_c', 'comfort_score']);
  // the on-screen table: question order, legacy columns left out
  const TABLE_COLS = ['participant', 'local_time', 'prompt', 'at_home', 'room_time', 'tsv', 'preference', 'acceptability', 'clo', 'garments', 'met', 'activity', 'room', 'air', 'sun', 'heating_on', 'heating_src', 'heating_for', 'stat_temp_c', 'wall', 'actions', 'notes', 'same_as_last', 'seconds', 'app_version', 'ts', 'tz_offset_min', 'created_at', 'client_id', 'id'];
  const PCOLS = ['code', 'alias', 'alias_colour', 'lang', 'approved', 'gender', 'age_band', 'height_band', 'weight_band', 'birth_year', 'height_cm', 'weight_kg', 'sensitivity', 'created_at', 'updated_at', 'notified_at'];
  const PNUM = new Set(['birth_year', 'height_cm', 'weight_kg', 'alias_colour']);
  const PRIVATE_COLS = new Set(['name', 'email']);   // never downloaded; the email (1.6.1) shows only on the participant's own page
  const HOME_KEYS = ['gender_identity', 'postcode_area', 'home_type', 'flat_position', 'tenure', 'year_built', 'floors', 'bedrooms', 'floor_area_m2', 'epc', 'adults', 'children', 'pets', 'bedroom_share',
    'main_heating', 'other_heaters', 'heating_pattern', 'payment', 'controls', 'stat_display', 'setpoint_c', 'bedroom_trv', 'wall_insulation', 'loft', 'glazing', 'windows_open', 'damp',
    'bedroom_facing', 'bedroom_facing_deg', 'bedroom_side', 'bedroom_side_deg',
    // 1.3: the Home Visit Questionnaire v2
    'feel_cold', 'feel_warm', 'prefer_not', 'main_road', 'home_type_other', 'glazing_notes', 'changes', 'changes_note', 'pet_door', 'drying', 'drying_room', 'tariff',
    'heating_times', 'heating_wd_start', 'heating_wd_end', 'heating_we_start', 'heating_we_end', 'other_heaters_other', 'window_short', 'window_long', 'window_night',
    'window_putoff', 'window_putoff_other', 'vent_kitchen', 'vent_bathroom', 'vent_trickle', 'vent_whole_house', 'overheat', 'cool_down', 'cool_down_other', 'consent', 'consent_at', 'control_warmth', 'control_air'];
  const HOME_NUM = new Set(['floors', 'bedrooms', 'floor_area_m2', 'adults', 'children', 'pets', 'bedroom_share', 'setpoint_c', 'bedroom_facing_deg', 'bedroom_side_deg']);

  /* ---------------------------------------------------------------- words for stored values (spec 3 and 4) */
  const CONTROL5 = { 1: '1 No control at all', 2: '2 A little', 3: '3 Some', 4: '4 A lot', 5: '5 Complete control' };
  const FREQ = { often: 'Often', sometimes: 'Sometimes', rarely: 'Rarely or never' };
  const VENT = { use: 'Has it and uses it', rarely: 'Has it, rarely uses it', no: 'Doesn’t have it', unsure: 'Not sure' };
  const FACING = { N: 'North', NE: 'North-east', E: 'East', SE: 'South-east', S: 'South', SW: 'South-west', W: 'West', NW: 'North-west', unsure: 'Not sure' };
  const L = {
    tsv: { '-3': 'Cold', '-2': 'Cool', '-1': 'Slightly cool', 0: 'Neutral', 1: 'Slightly warm', 2: 'Warm', 3: 'Hot' },
    prompt: { scheduled: 'From a reminder', self: 'Self-started' },
    at_home: { long: 'Home for over an hour', recent: 'Just got in', out: 'Out' },   // until 1.3
    room_time: { lt15: 'In the room less than 15 minutes', '15_60': 'In the room 15 minutes to an hour', gt60: 'In the room more than an hour' },   // 1.4
    preference: { much_cooler: 'Much cooler', cooler: 'Cooler', same: 'No change', warmer: 'Warmer', much_warmer: 'Much warmer' },   // much_*: from 1.3 (cooler / warmer read "a bit" there)
    acceptability: { acceptable: 'Acceptable', unacceptable: 'Not acceptable', clearly_acc: 'Clearly acceptable (older scale)', just_acc: 'Just acceptable (older scale)', just_unacc: 'Just unacceptable (older scale)', clearly_unacc: 'Clearly unacceptable (older scale)' },
    garments: { tshirt: 'T-shirt', long: 'Long sleeves', jumper: 'Thick jumper', hoodie: 'Hoodie or fleece', shorts: 'Shorts', trousers: 'Jeans or trousers', joggers: 'Joggers', skirt: 'Skirt or dress', pyjamas: 'Pyjamas', coat_light: 'Light jacket or summer coat', coat_winter: 'Winter coat', socks: 'Socks', slippers: 'Slippers', blanket: 'Blanket', duvet: 'Duvet',
      outfit_vlight: 'Very light outfit (0.35 clo)', outfit_light: 'Light outfit (0.55 clo)', outfit_medium: 'Medium outfit (0.75 clo)', outfit_warm: 'Warm outfit (0.90 clo; 1.00 until 1.4)', outfit_vwarm: 'Very warm outfit (1.20 clo)' },
    activity: { sleep: 'Sleeping', lying: 'Lying down', sit: 'Sitting relaxed', desk: 'Desk work', stand: 'Standing', house: 'Cooking or housework', walk: 'Walking about', exercise: 'Exercising' },
    room: { living: 'Living room', bedroom: 'Bedroom', kitchen: 'Kitchen', office: 'Home office (until 1.3)', bathroom: 'Bathroom', other: 'Somewhere else at home' },
    air: { still: 'Still', slight: 'A little air movement', draughty: 'Clearly draughty', drafty: 'Clearly draughty' },
    sun: { 1: '1 No sun', 2: '2 A little sun', 3: '3 Some sun', 4: '4 A lot of sun', 5: '5 Bright direct sun', yes: 'Sun on me (1.4)', no: 'No direct sun (1.4)', dark: 'It’s dark (until 1.3)' },
    heating_on: { on: 'On', off: 'Off', unsure: 'Not sure' },
    heating_for: { lt30: 'Less than 30 minutes (no longer offered)', '30_60': '30 minutes to an hour', '1_2h': '1 to 2 hours', '2_4h': '2 to 4 hours', gt4h: 'More than 4 hours', always: 'Always on (the thermostat switches it on and off)', unsure: 'Not sure' },
    wall: { cold: 'Cold', cool: 'Cool', neutral: 'Neither cold nor warm', warm: 'Warm', hot: 'Hot', no_reach: 'Can’t reach one' },
    actions: { win_open: 'Opened a window', win_close: 'Closed a window', door_open: 'Opened a door', door_close: 'Closed a door', heat_up: 'Turned the heating up', heat_down: 'Turned the heating down or off', layer_on: 'Put on a layer or more clothes', layer_off: 'Took off a layer or some clothes', blanket: 'Got a blanket', fan: 'Turned a fan on', curtains: 'Drew or closed the curtains or blinds', moved: 'Moved to another room', none: 'None of these' },
    notes: { hot_drink: 'Hot drink', cold_drink: 'Cold drink', ate: 'Ate something', hungry: 'Felt hungry', tired: 'Felt tired', unwell: 'Felt unwell', none: 'None of these' },
    gender: { female: 'Female', male: 'Male', woman: 'Woman', man: 'Man', non_binary: 'Non-binary', self_describe: 'Another identity', prefer_not: 'Prefer not to say' },
    gender_identity: { woman: 'Woman', man: 'Man', non_binary: 'Non-binary', another: 'Another identity', prefer_not: 'Prefer not to say' },
    age_band: { '18_24': '18–24', '25_34': '25–34', '35_44': '35–44', '45_54': '45–54', '55_64': '55–64', '65_74': '65–74', '75plus': '75 or over', prefer_not: 'Prefer not to say' },
    height_band: { lt150: 'Under 150 cm', '150_159': '150–159 cm', '160_169': '160–169 cm', '170_179': '170–179 cm', '180_189': '180–189 cm', '190plus': '190 cm or over', prefer_not: 'Prefer not to say' },
    weight_band: { lt50: 'Under 50 kg', '50_59': '50–59 kg', '60_69': '60–69 kg', '70_79': '70–79 kg', '80_89': '80–89 kg', '90_99': '90–99 kg', '100_109': '100–109 kg', '110plus': '110 kg or over', prefer_not: 'Prefer not to say' },
    sensitivity: { cold: 'Feels the cold easily', average: 'About average', warm: 'Feels the heat easily' },
    lang: { en: 'English', cy: 'Cymraeg (Welsh)' },
    age: { a18: '18–24', a25: '25–34', a35: '35–44', a45: '45–54', a55: '55–64', a65: '65–74', a75: '75 or older' },
    home_type: { detached: 'Detached', semi: 'Semi-detached', end_terrace: 'End of terrace', mid_terrace: 'Terraced (mid-terrace)', bungalow: 'Bungalow', flat: 'Flat or maisonette', other: 'Something else' },
    flat_position: { basement: 'Basement', ground: 'Ground floor', middle: 'Middle floor', top: 'Top floor' },
    tenure: { own: 'Owns it (outright or mortgage)', housing_association: 'Rents from a housing association', council: 'Rents from the council', private_rent: 'Rents privately', shared_ownership: 'Shared ownership', other: 'Something else (e.g. with family)' },
    year_built: { pre1919: 'Before 1919', '1919_1944': '1919–1944', '1945_1964': '1945–1964', '1965_1982': '1965–1982', '1983_2002': '1983–2002', '2003_plus': '2003 or later', unsure: 'Not sure' },
    floors: { 1: '1 floor', 2: '2 floors', 3: '3 floors (3 or more from 1.3)', 4: '4 or more floors' },
    bedrooms: { 0: 'No separate bedroom', 1: '1 bedroom', 2: '2 bedrooms', 3: '3 bedrooms', 4: '4 bedrooms', 5: '5 bedrooms', 6: '6 or more bedrooms' },
    floor_area: { lt50: 'Under 50 m²', a50: '50–79 m²', a80: '80–109 m²', a110: '110–149 m²', a150: '150 m² or more' },
    epc: { A: 'A', B: 'B', C: 'C', D: 'D', E: 'E', F: 'F', G: 'G', unsure: 'Doesn’t know' },
    adults: { 1: '1 adult', 2: '2 adults', 3: '3 adults', 4: '4 adults', 5: '5 adults', 6: '6 adults', 7: '7 adults', 8: '8 or more adults' },
    children: { 0: 'No children', 1: '1 child', 2: '2 children', 3: '3 children', 4: '4 children', 5: '5 children', 6: '6 children', 7: '7 children', 8: '8 or more children' },
    pets: { 0: 'No pets', 1: '1 pet', 2: '2 pets', 3: '3 pets', 4: '4 pets', 5: '5 pets', 6: '6 pets', 7: '7 pets', 8: '8 or more pets' },
    bedroom_share: { 0: 'Just me', 1: 'With 1 other person', 2: 'With 2 others', 3: 'With 3 or more others' },
    main_heating: { gas_combi: 'Gas combi boiler (no tank)', gas_tank: 'Gas boiler with a hot water tank', oil: 'Oil boiler', lpg: 'LPG boiler', ashp: 'Air source heat pump', gshp: 'Ground source heat pump', storage: 'Electric storage heaters', electric: 'Electric radiators or panel heaters', communal: 'Communal or district heating', solid: 'Solid fuel (wood, coal or another)', none: 'No central heating', unsure: 'Not sure',
      gas: 'Gas boiler', wood_burner: 'Wood burner or stove', oil_lpg: 'Oil or LPG boiler', heat_pump: 'Heat pump (air or ground source)', infrared: 'Infrared heating panels' },
    other_heaters: { plugin: 'Plug-in electric heater', gas_fire: 'Gas fire', electric_fire: 'Electric fire', stove: 'Wood burner or multi-fuel stove', open_fire: 'Open fire', electric_blanket: 'Electric blanket', none: 'None of these',
      fire: 'Fire (gas or electric from 1.5)', wood_burner: 'Wood burner or stove', hot_water_bottle: 'Hot water bottle', blankets: 'Extra blankets or throws', curtains: 'Closing curtains or blinds', other: 'Something else' },
    heating_pattern: { timer: 'On a timer at set times', when_needed: 'Switched on when needed', most_day: 'On most of the day', always_on: 'Always on (the thermostat switches it on and off)', rarely: 'Rarely used', unsure: 'Not sure', not_me: 'Someone else controls it' },
    payment: { prepay: 'Prepayment meter', bill: 'Bill or Direct Debit', in_rent: 'Included in the rent', unsure: 'Not sure', prefer_not: 'Prefer not to say' },
    controls: { room_stat: 'Wall thermostat', smart: 'Smart thermostat', programmer: 'Timer or programmer', trvs: 'Radiator dials (TRVs)', none: 'None of these', unsure: 'Not sure' },
    stat_display: { yes: 'Shows the room temperature', no: 'No temperature on screen', no_stat: 'No thermostat' },
    setpoint: { le17: '17 °C or lower', 18: '18 °C', 19: '19 °C', 20: '20 °C', 21: '21 °C', 22: '22 °C', 23: '23 °C', ge24: '24 °C or higher' },
    bedroom_trv: { yes: 'Yes', no: 'No', no_radiator: 'No radiator in the bedroom', unsure: 'Not sure' },
    wall_insulation: { cavity: 'Filled cavity walls', external: 'External insulation (render or cladding)', internal: 'Internal insulation', none: 'No insulation', unsure: 'Not sure' },
    loft: { yes: 'Insulated loft', no: 'Loft not insulated', no_loft: 'No loft', unsure: 'Not sure' },
    glazing: { single: 'Single', double: 'Double', triple: 'Triple', mixed: 'A mix (until 1.2)', unsure: 'Not sure' },
    windows_open: { yes: 'All can be opened', some: 'Some can be opened', no: 'None can be opened' },
    damp: { bedroom: 'Bedroom', living: 'Living room', kitchen: 'Kitchen', bathroom: 'Bathroom', elsewhere: 'Elsewhere', none: 'No damp or mould', unsure: 'Not sure' },
    bedroom_facing: FACING, bedroom_side: FACING,
    // 1.3
    control_warmth: CONTROL5, control_air: CONTROL5,
    feel_cold: { more: 'More easily than most', same: 'About the same', less: 'Less easily' },
    feel_warm: { more: 'More easily than most', same: 'About the same', less: 'Less easily' },
    main_road: { on: 'On a main road', near: 'Near a main road', no: 'No', unsure: 'Not sure' },
    changes: { no: 'No', yes: 'Yes' }, pet_door: { no: 'No', yes: 'Yes' }, drying: { no: 'No', yes: 'Yes' },
    tariff: { standard: 'Standard', prepay: 'Prepayment', time_of_use: 'Cheaper at certain times (e.g. Economy 7)', unsure: 'Not sure' },
    heating_times: { set: 'Set times', varies: 'It varies', unsure: 'Not sure' },
    window_short: FREQ, window_long: FREQ, window_night: FREQ, overheat: FREQ,
    window_putoff: { noise: 'Noise from outside', fumes: 'Traffic fumes or poor outside air', security: 'Security', heat: 'Lets the heat out or makes the room cold', other: 'Something else', none: 'Nothing' },
    vent_kitchen: VENT, vent_bathroom: VENT, vent_trickle: VENT, vent_whole_house: VENT,
    cool_down: { windows: 'Opens windows', fan: 'Uses a fan', ac: 'Uses air conditioning', blinds: 'Closes blinds or curtains in the day', lighter: 'Wears lighter clothes', room: 'Moves to a cooler room', other: 'Something else', none: 'Nothing' }
  };
  L.heating_src = Object.assign({}, L.main_heating, L.other_heaters, { other: 'Something else', main: 'The main heating (not named)', unsure: 'Not sure' });
  delete L.heating_src.none;
  const NOT_SURE = '__unsure', NOT_ANSWERED = '__na';
  // Home questions the app no longer asks (dropped after 1.0): older answers are kept, shown only where someone gave
  // one, marked as no longer asked, and still exported.
  const RETIRED = new Set(['payment', 'stat_display', 'bedroom_trv', 'tenure', 'loft', 'windows_open', 'damp']);   // tenure to damp: until 1.2
  /* asked only for some homes: a flat's floor, the pet door with pets */
  const notAsked = (key, h) => (key === 'flat_position' && h.home_type !== 'flat') || (key === 'pet_door' && !(num(h.pets) > 0));
  const RETIRED_NOTE = ' (no longer asked)';
  const answeredHome = (p, key) => { const h = homeOf(p) || {}; const v = h[key]; return Object.prototype.hasOwnProperty.call(h, key) && v !== null && v !== undefined && v !== '' && !(Array.isArray(v) && !v.length); };

  /* ---------------------------------------------------------------- small helpers */
  const $ = (s, el) => (el || document).querySelector(s);
  const $$ = (s, el) => Array.from((el || document).querySelectorAll(s));
  const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const num = v => { if (v === null || v === undefined || v === '' || typeof v === 'boolean') return null; const n = Number(v); return Number.isFinite(n) ? n : null; };
  const fmtN = n => Number(n).toLocaleString('en-GB');
  const pct = (a, b) => b ? Math.round(100 * a / b) + '%' : '–';
  const plural = (n, one, many) => fmtN(n) + ' ' + (n === 1 ? one : (many || one + 's'));
  const median = a => { if (!a.length) return null; const s = a.slice().sort((x, y) => x - y), m = s.length >> 1; return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2; };
  const mean = a => a.length ? a.reduce((s, x) => s + x, 0) / a.length : null;
  const round1 = x => Math.round(x * 10) / 10;
  const signed = v => { if (v === null || v === undefined || !isFinite(v)) return '–'; const r = Math.round(v * 10) / 10; return (r > 0 ? '+' : r < 0 ? '−' : '') + Math.abs(r).toFixed(Number.isInteger(v) ? 0 : 1); };
  const listOf = v => Array.isArray(v) ? v.filter(x => x !== null && x !== undefined && x !== '') : (v === null || v === undefined || v === '' ? [] : [v]);
  const minDn = list => list.reduce((m, x) => x.dn !== null && x.sane && x.dn < m ? x.dn : m, Infinity);   // a loop: no spread over every row
  const pretty = v => { const s = String(v == null ? '' : v).replace(/[_-]+/g, ' ').trim(); return s ? s[0].toUpperCase() + s.slice(1) : ''; };
  const lab = (group, v) => {
    if (v === null || v === undefined || v === '') return '';
    if (v === NOT_SURE) return 'Not sure';
    if (v === NOT_ANSWERED) return 'Not answered';
    const m = L[group];
    return (m && Object.prototype.hasOwnProperty.call(m, String(v))) ? m[String(v)] : pretty(v);
  };
  const icon = (n, c) => HCI.icon(n, c);
  const SENSE = HCI.sense;                                      // the seven steps, -3 ... +3 (icons.js)
  const senseOf = v => SENSE[Math.max(-3, Math.min(3, v)) + 3];
  const stepOf = m => senseOf(Math.sign(m) * Math.round(Math.abs(m)));   // halves away from neutral
  const fcls = s => s.cls.replace('sv-', 'f-');                 // SVG fill class of a step
  const shortWord = s => s.word.replace('Slightly ', 'Sl. ');
  const tsvWord = v => L.tsv[String(v)] || '';
  const initials = s => String(s || '').split(/\s+/).filter(Boolean).map(w => w[0]).join('').slice(0, 2).toUpperCase();
  const runner = p => p && num(p.alias_colour) !== null ? RUNNER[num(p.alias_colour) % RUNNER.length] : 'var(--ink-3)';
  const codeCmp = (a, b) => a.localeCompare(b, undefined, { numeric: true });
  const ordinal = n => n + (n % 100 >= 11 && n % 100 <= 13 ? 'th' : ['th', 'st', 'nd', 'rd'][n % 10] || 'th');
  const homeOf = p => (p && p.home && typeof p.home === 'object' && !Array.isArray(p.home)) ? p.home : null;
  const langWord = l => l === 'en' || l === 'cy' ? L.lang[l] : '–';
  const anyStat = () => st.anyStat;
  const tableCols = () => anyStat() ? TABLE_COLS : TABLE_COLS.filter(c => c !== 'stat_temp_c');
  const LS = {
    get(k) { try { return localStorage.getItem(k); } catch (e) { return null; } },
    set(k, v) { try { localStorage.setItem(k, v); } catch (e) { /* storage blocked: the choice lasts until reload */ } }
  };

  /* The home profile answers drawn as the picture tiles of icons.js (the drawings have their own names) */
  const ART = {
    home_type: { detached: 'home_type:detached', semi: 'home_type:duplex', end_terrace: 'home_type:townhouse', mid_terrace: 'home_type:townhouse', bungalow: 'floors:1', flat: 'home_type:apartment', other: 'home_type:other' },
    main_heating: { gas_combi: 'heating:boiler', gas_tank: 'heating:boiler', oil: 'heating:boiler', lpg: 'heating:boiler', gas: 'heating:boiler', oil_lpg: 'heating:boiler', communal: 'heating:boiler',
      ashp: 'heating:heat_pump', gshp: 'heating:heat_pump', heat_pump: 'heating:heat_pump', storage: 'heating:baseboard', electric: 'heating:baseboard', infrared: 'heating:baseboard',
      solid: 'heating:stove', wood_burner: 'heating:stove', none: 'none', unsure: 'unsure' },
    tenure: { own: 'tenure:own', shared_ownership: 'tenure:own', housing_association: 'tenure:subsidized', council: 'tenure:subsidized', private_rent: 'tenure:rent', other: 'tenure:other' },
    year_built: { pre1919: 'year_built:pre1940', '1919_1944': 'year_built:pre1940', '1945_1964': 'year_built:1940_1969', '1965_1982': 'year_built:1970_1989', '1983_2002': 'year_built:1990_2009', '2003_plus': 'year_built:2010_plus', unsure: 'year_built:unsure' },
    glazing: { single: 'windows:single', double: 'windows:double', triple: 'windows:triple', mixed: 'windows:double', unsure: 'windows:unsure' },
    controls: { room_stat: 'thermostat:manual', smart: 'thermostat:smart', programmer: 'thermostat:programmable', trvs: 'thermostat:manual', none: 'none', unsure: 'unsure' },
    floors: { 1: 'floors:1', 2: 'floors:2', 3: 'floors:3', 4: 'floors:4' },
    windows_open: { yes: 'windows_open:yes', some: 'windows_open:some', no: 'windows_open:no' },
    adults: 'people:adult', children: 'people:child', pets: 'people:pet', bedrooms: 'bedrooms', bedroom_share: 'people:adult', floor_area_m2: 'floor_area', setpoint_c: 'setpoint',
    bedroom_facing: 'facing', bedroom_side: 'facing', postcode_area: 'zip'
  };
  const hasArt = key => !!ART[key];
  function artOf(key, v, cls) {
    const m = ART[key];
    if (!m) return '';
    if (typeof m === 'string') return HCI.art(m, cls);
    return HCI.art(v === NOT_SURE || v === NOT_ANSWERED ? 'unsure' : (m[String(v)] || 'other'), cls);
  }
  const HOME_SHORT = { detached: 'Detached', semi: 'Semi-detached', end_terrace: 'End terrace', mid_terrace: 'Terraced', bungalow: 'Bungalow', flat: 'Flat', other: 'Other home' };

  /* ---------------------------------------------------------------- UK days (dn = days since 1970-01-01) */
  const MS_DAY = 864e5;
  const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  const WD = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
  const WD_LONG = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'];
  const fmtOpts = { year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' };
  let tzFmt;
  try { tzFmt = new Intl.DateTimeFormat('en-GB', Object.assign({ timeZone: TZ }, fmtOpts)); }
  catch (e) { tzFmt = new Intl.DateTimeFormat('en-GB', Object.assign({ timeZone: 'Europe/London' }, fmtOpts)); }
  /* UK clock offsets are whole hours, so the day and hour are worked out once per hour of time and kept: 30,000
   * check-ins need a few hundred date formattings instead of 30,000. */
  const hourCache = new Map();
  function ukParts(t) {
    const b = Math.floor(t / 36e5);
    let h = hourCache.get(b);
    if (!h) {
      const o = {}; tzFmt.formatToParts(new Date(b * 36e5)).forEach(p => { o[p.type] = p.value; });
      h = { key: o.year + '-' + o.month + '-' + o.day, hour: Number(o.hour) % 24 };
      if (hourCache.size > 100000) hourCache.clear();
      hourCache.set(b, h);
    }
    return { key: h.key, hour: h.hour, min: Math.floor((t - b * 36e5) / 6e4) };
  }
  const keyToDn = k => { const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(k || '')); return m ? Math.floor(Date.UTC(+m[1], +m[2] - 1, +m[3]) / MS_DAY) : null; };
  const dnDate = dn => new Date(dn * MS_DAY);
  const dnDow = dn => (dnDate(dn).getUTCDay() + 6) % 7;     // Monday = 0
  const dnKey = dn => dnDate(dn).toISOString().slice(0, 10);
  const dnShort = dn => { const d = dnDate(dn); return d.getUTCDate() + ' ' + MONTHS[d.getUTCMonth()]; };
  const dnLong = dn => WD[dnDow(dn)] + ' ' + dnShort(dn);
  const dnYear = dn => dnDate(dn).getUTCFullYear();
  const dnFull = dn => dnShort(dn) + ' ' + dnYear(dn);
  const hhmm = (h, m) => String(h).padStart(2, '0') + ':' + String(m).padStart(2, '0');
  let todayCache = { at: 0, dn: 0 };
  const todayDn = () => { const n = Date.now(); if (n - todayCache.at > 30000) todayCache = { at: n, dn: keyToDn(ukParts(n).key) }; return todayCache.dn; };
  const dayOfIso = s => { const t = Date.parse(s); return isFinite(t) ? keyToDn(ukParts(t).key) : null; };
  const fmtStamp = s => { const t = Date.parse(s); if (!isFinite(t)) return ''; const p = ukParts(t); return dnFull(keyToDn(p.key)) + ', ' + hhmm(p.hour, p.min); };
  const clockOf = t => { const p = ukParts(t); return hhmm(p.hour, p.min); };
  function ago(t) {
    if (t == null || !isFinite(t)) return '';
    const m = Math.max(0, Math.round((Date.now() - t) / 60000));
    if (m < 1) return 'just now';
    if (m < 60) return m + ' min ago';
    const h = Math.floor(m / 60);
    if (h < 24) return h + ' h ago';
    const d = Math.floor(m / 1440);
    return d === 1 ? 'yesterday' : d + ' days ago';
  }
  const SANE_DN = keyToDn(SANE_FROM);
  const START_DN = keyToDn(cfg.studyStart), END_DN = keyToDn(cfg.studyEnd);
  /* The last day the figures run to: today, or the last day of the study once it is over (so rates, "quiet"
   * flags and the 7 and 30 day windows stop moving after the study ends). */
  const refDn = () => END_DN !== null ? Math.min(todayDn(), END_DN) : todayDn();
  const studyOver = () => END_DN !== null && todayDn() > END_DN;
  const refTime = () => studyOver() ? (END_DN + 1) * MS_DAY + 3 * 3600e3 : Date.now();   // just after midnight UK time on the day after the end
  function studyPeriod() {
    if (START_DN === null && END_DN === null) return '';
    if (START_DN !== null && END_DN !== null) return 'Study period ' + dnShort(START_DN) + (dnYear(START_DN) !== dnYear(END_DN) ? ' ' + dnYear(START_DN) : '') + ' – ' + dnFull(END_DN) + (studyOver() ? ' (ended)' : todayDn() < START_DN ? ' (starts in ' + plural(START_DN - todayDn(), 'day') + ')' : ' · day ' + (todayDn() - START_DN + 1) + ' of ' + (END_DN - START_DN + 1));
    if (START_DN !== null) return 'Study started ' + dnFull(START_DN) + (todayDn() < START_DN ? ' (not started yet)' : '');
    return 'Study ends ' + dnFull(END_DN) + (studyOver() ? ' (ended)' : '');
  }

  /* ---------------------------------------------------------------- state */
  const RANGES = ['7', '30', 'study', 'all'];
  const st = {
    D: null, R: [], people: [], byCode: new Map(), rowsBy: new Map(), phonesBy: new Map(), pins: new Map(), entries: [], byEntry: new Map(), contacts: [],
    anyStat: false, points: {},
    sel: 'ALL', pf: 'all', q: '', pp: 'week', mx: 'code', tables: new Set(), shown: new Set(), closed: new Set(['Who lives here', 'Heating controls', 'Walls, roof and windows', 'Windows and fresh air', 'Keeping cool', 'The bedroom']),
    sort: LS.get('homepulse_dash_sort') === 'quiet' ? 'quiet' : 'code',
    range: (() => { const r = LS.get('homepulse_dash_range'); if (RANGES.includes(r) && (r !== 'study' || START_DN !== null)) return r; return START_DN !== null && todayDn() >= START_DN ? 'study' : '30'; })(),
    loadedAt: 0, checkedAt: 0, busy: false
  };
  const person = code => st.byCode.get(code) || null;

  /* One prepared row per check-in: the record and when it happened in UK time. `sane` is false for a date before
   * the first release or after tomorrow (a phone clock far off): such rows stay in the downloads and the table
   * but are left out of the day charts, so one bad clock can never stretch "All time" over decades. */
  function prep(r) {
    const t = Date.parse(r.ts);
    let dn = null, hour = null, min = null;
    if (isFinite(t)) { const p = ukParts(t); dn = keyToDn(p.key); hour = p.hour; min = p.min; }
    const v = num(r.tsv);
    return { r, code: String(r.participant || '').trim().toUpperCase() || '(none)', t: isFinite(t) ? t : null, dn, hour, min,
      dow: dn === null ? null : dnDow(dn), tsv: v !== null && v >= -3 && v <= 3 ? Math.round(v) : null,
      sane: dn !== null && dn >= SANE_DN && dn <= todayDn() + 1 };
  }
  function setData(D) {
    st.D = D;
    st.people = D.people;
    st.byCode = new Map(D.people.map(p => [String(p.code).toUpperCase(), p]));
    const seen = new Set();
    st.R = D.rows.map(prep).sort((a, b) => (b.t || 0) - (a.t || 0) || String(b.r.id || b.r.client_id || '').localeCompare(String(a.r.id || a.r.client_id || '')))
      .filter(x => { const k = x.r.client_id; if (!k) return true; if (seen.has(k)) return false; seen.add(k); return true; });
    st.anyStat = D.rows.some(r => r && r.stat_temp_c !== null && r.stat_temp_c !== undefined && r.stat_temp_c !== '');
    st.rowsBy = new Map();
    st.R.forEach(x => { let a = st.rowsBy.get(x.code); if (!a) st.rowsBy.set(x.code, a = []); a.push(x); });
    st.phonesBy = new Map();
    D.phones.forEach(ph => { const c = String(ph.participant || '').toUpperCase(); let a = st.phonesBy.get(c); if (!a) st.phonesBy.set(c, a = []); a.push(ph); });
    st.pins = new Map();
    D.pins.forEach((v, k) => st.pins.set(String(k).toUpperCase(), v));
    st.contacts = D.contacts.map(c => c.email).filter(Boolean);
    st.points = {};
    const codes = new Set([...st.byCode.keys(), ...st.rowsBy.keys()]);
    st.entries = [...codes].sort(codeCmp).map(code => {
      const rows = st.rowsBy.get(code) || [], p = person(code);
      const e = { code, p, rows, last: rows[0] || null, days: new Map() };
      rows.forEach(x => { if (x.sane) e.days.set(x.dn, (e.days.get(x.dn) || 0) + 1); });
      const first = minDn(rows), joined = p ? dayOfIso(p.created_at) : null;
      e.joinDn = Math.min(first, joined === null ? Infinity : joined);
      e.quiet = quietDays(e);
      e.paused = pausedOf(code);
      const ph = st.phonesBy.get(code) || [];
      e.remOff = ph.length > 0 && !ph.some(x => x.enabled !== false);
      e.noPhone = !ph.length;
      return e;
    });
    st.byEntry = new Map(st.entries.map(e => [e.code, e]));
    st.loadedAt = Date.now();
    if (st.sel !== 'ALL' && !codes.has(st.sel)) st.sel = 'ALL';
  }
  /* The window every tile and chart uses: {start, end} in day numbers. */
  function span(all) {
    const ref = refDn();
    if (st.range === '7' || st.range === '30') { const N = +st.range; return { start: ref - N + 1, end: ref, N }; }
    if (st.range === 'study' && START_DN !== null) return { start: START_DN, end: Math.max(START_DN, ref), study: true };
    const first = minDn(all);
    const end = todayDn();
    return { start: first === Infinity ? end : Math.min(first, end), end, all: true };
  }
  const rangeWords = () => st.range === 'all' ? 'all dates' : st.range === 'study' ? 'the study period' : 'the last ' + st.range + ' days' + (studyOver() ? ' of the study' : '');
  const inSpan = (x, sp) => x.sane && x.dn >= sp.start && x.dn <= sp.end;
  function pausedOf(code) {
    const list = st.phonesBy.get(code) || [], now = Date.now();
    let until = null;
    list.forEach(ph => { const t = Date.parse(ph.paused_until); if (isFinite(t) && t > now && (!until || t > until)) until = t; });
    // paused only when every phone that is on is paused
    const on = list.filter(ph => ph.enabled !== false);
    if (!until || !on.length) return null;
    return on.every(ph => { const t = Date.parse(ph.paused_until); return isFinite(t) && t > now; }) ? until : null;
  }
  /* Whole days without a check-in, counted to now (or to the end of the study once it is over). For a participant
   * with none at all, days since joining. */
  function quietDays(e) {
    if (!e.p) return null;
    const ref = refTime();
    if (e.last && e.last.t) return Math.max(0, Math.floor((ref - e.last.t) / MS_DAY));
    const t = Date.parse(e.p.created_at);
    return isFinite(t) ? Math.max(0, Math.floor((ref - t) / MS_DAY)) : null;
  }
  const isQuiet = e => e.quiet !== null && e.quiet >= QUIET_DAYS;
  const allMails = () => [...new Set([...st.people.map(p => p.email), ...st.contacts].filter(Boolean).map(m => String(m).toLowerCase()))].sort();

  /* ---------------------------------------------------------------- the Bay Race points (the app's rules) */
  function pointsPeriods() {
    const t = todayDn(), dow = dnDow(t);
    const d = dnDate(t), m0 = keyToDn(d.toISOString().slice(0, 8) + '01');
    const m1 = keyToDn(new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, 1)).toISOString().slice(0, 10)) - 1;
    return {
      week: { from: t - dow, to: t - dow + 6 },
      month: { from: m0, to: m1 },
      all: { from: Math.min(SANE_DN, START_DN === null ? SANE_DN : START_DN), to: t }
    };
  }
  /* Every participant on the table, ranked (ties share a rank), with their check-ins, counted check-ins, goal days
   * and full weeks in the period. Worked out once per reading and period. */
  function pointsRows(key) {
    if (st.points[key]) return st.points[key];
    const per = pointsPeriods()[key], from = dnKey(per.from), to = dnKey(per.to);
    const rows = st.people.map(p => {
      const code = String(p.code).toUpperCase(), x = S.pointsIn(st.D.score(p.code), from, to);
      return { code, alias: p.alias, race_hidden: false, approved: true, checkins: x.checkins, counted: x.counted, goal_days: x.goal_days, full_weeks: x.full_weeks, points: num(x.points) || 0 };
    });
    rows.sort((a, b) => b.points - a.points || codeCmp(a.code, b.code));
    let rank = 0, prev = null;
    rows.forEach((r, i) => { if (r.points !== prev) { rank = i + 1; prev = r.points; } r.rank = rank; });
    return (st.points[key] = rows);
  }
  function periodWords(key) {
    const per = pointsPeriods()[key];
    if (key === 'week') return 'Monday ' + dnShort(per.from) + ' to Sunday ' + dnFull(per.to);
    if (key === 'month') return dnShort(per.from) + ' to ' + dnFull(per.to);
    return 'every check-in since ' + dnFull(per.from);
  }
  function targetOf(key) {
    const day = GOAL * PTS.checkin + PTS.goalDay;
    const per = pointsPeriods()[key];
    if (key === 'week') return 7 * day + PTS.fullWeek;
    if (key === 'month') { let sundays = 0; for (let d = per.from; d <= per.to; d++) if (dnDow(d) === 6) sundays++; return (per.to - per.from + 1) * day + sundays * PTS.fullWeek; }
    return null;
  }

  /* ================================================================ tooltip (one, shared) */
  const tip = $('#tip') || (() => { const t = document.createElement('div'); t.className = 'tooltip'; t.id = 'tip'; t.hidden = true; t.setAttribute('role', 'tooltip'); (root || document.body).appendChild(t); return t; })();
  let tipFor = null;
  function showTip(el, x, y) {
    const html = el.getAttribute('data-tip');
    if (!html) return;
    if (tipFor !== el) { tip.innerHTML = html; tipFor = el; }
    tip.hidden = false;
    const w = tip.offsetWidth, h = tip.offsetHeight, vw = document.documentElement.clientWidth;
    let left = x + 14, top = y - h - 12;
    if (left + w > window.scrollX + vw - 8) left = x - w - 14;
    if (left < window.scrollX + 8) left = window.scrollX + 8;
    if (top < window.scrollY + 8) top = y + 18;
    tip.style.left = left + 'px'; tip.style.top = top + 'px';
  }
  function hideTip() { tip.hidden = true; tipFor = null; }
  document.addEventListener('pointermove', e => {
    if (e.pointerType === 'touch') return;
    const el = e.target.closest && e.target.closest('[data-tip]');
    if (el && app.contains(el)) showTip(el, e.pageX, e.pageY); else if (!tip.hidden) hideTip();
  });
  window.addEventListener('scroll', () => { if (!tip.hidden) hideTip(); }, { passive: true });
  document.addEventListener('keydown', e => { if (e.key === 'Escape') hideTip(); });
  // the tooltip's text is HTML made here from escaped words: <span>main</span><small>more</small>
  const tipAttr = (main, ...subs) => ' data-tip="' + esc('<span>' + esc(main) + '</span>' + subs.filter(Boolean).map(s => '<small>' + esc(s) + '</small>').join('')) + '"';

  /* ================================================================ toast */
  let toastTimer;
  function toast(title, sub, kind) {
    const t = $('#toast');
    if (!t) return;
    t.classList.remove('toast-error', 'toast-info');
    if (kind) t.classList.add('toast-' + kind);
    t.classList.add('is-open');
    const ic = $('#toastIc'); if (ic) ic.innerHTML = icon(kind === 'error' ? 'alert' : kind === 'info' ? 'info' : 'check');
    $('#toastTitle').textContent = title;
    $('#toastSub').textContent = sub || '';
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => t.classList.remove('is-open'), 4200);
  }

  /* ================================================================ the WordPress admin bar */
  // fixed at the top for a signed-in administrator (32 px, 46 px on narrow screens; it scrolls away below 600 px):
  // the sticky sidebar and the section links keep clear of it
  function setTop() {
    const bar = document.getElementById('wpadminbar');
    let h = 0;
    try { if (bar && getComputedStyle(bar).position === 'fixed') h = bar.offsetHeight || 0; } catch (e) { h = 0; }
    document.documentElement.style.setProperty('--hp-top', h + 'px');
  }

  /* ================================================================ loading */
  const LOGO = `<div class="logo"><span class="logo-mark">${icon('home')}</span><span><span class="logo-name">HomePulse</span><span class="logo-sub">Research dashboard</span></span></div>`;
  let prog = null;
  function loadingView() {
    prog = null;
    app.innerHTML = `<div class="state"><div class="card card-raised load-card" role="status" aria-live="polite">${LOGO}
      <div class="load-h"><span style="color:var(--ink);font-size:15px;font-weight:800">Reading the study&rsquo;s entries</span><span id="loadPct"></span></div>
      <div class="load-bar is-unknown" id="loadBar" role="progressbar" aria-label="Entries read" aria-valuemin="0" aria-valuemax="100"><i></i></div>
      <small class="caption" id="loadSub">Opening the copy kept in this browser&hellip;</small>
      <small class="caption">The first visit on a browser reads every entry from the site (about a minute and a half for 30,000 entries); later visits read only the new ones.</small>
    </div></div>`;
  }
  // cp-entries.js says "Reading entries… 1,200 of 32,015" (the "of" once the data page has said how many there are)
  function progress(text) {
    const m = /([\d,]+)(?:\s+of\s+([\d,]+))?/.exec(String(text || ''));
    const bar = $('#loadBar'), sub = $('#loadSub');
    if (!bar || !sub || !m) return;
    const n = Number(m[1].replace(/,/g, '')), of = m[2] ? Number(m[2].replace(/,/g, '')) : null, now = Date.now();
    if (!prog) prog = { t0: now, n0: n };
    if (of) {
      const f = Math.max(0, Math.min(1, n / Math.max(1, of)));
      bar.classList.remove('is-unknown');
      bar.style.setProperty('--value', (100 * f).toFixed(1) + '%');
      bar.setAttribute('aria-valuenow', String(Math.round(100 * f)));
      $('#loadPct').textContent = Math.round(100 * f) + '%';
      let eta = '';
      const rate = (n - prog.n0) / Math.max(1, now - prog.t0);    // entries a millisecond
      if (rate > 0 && n < of && now - prog.t0 > 4000) {
        const s = (of - n) / rate / 1000;
        eta = s < 50 ? ' · under a minute left' : ' · about ' + plural(Math.max(1, Math.round(s / 60)), 'minute') + ' left';
      }
      sub.textContent = fmtN(n) + ' of ' + fmtN(of) + ' entries read' + eta;
    } else sub.textContent = fmtN(n) + ' entries in this browser’s copy · asking the site for new ones…';
  }
  function errorView(msg) {
    app.innerHTML = `<div class="state"><div class="card card-raised state-card stack stack-4" role="alert">${LOGO}
      <div class="note note-crit">${icon('alert')}<div><b>The study&rsquo;s entries could not be read.</b><br>${esc(msg)}</div></div>
      <div class="cluster"><button class="btn btn-primary btn-sm" type="button" data-act="retry">${icon('refresh')}Try again</button>${TEAM ? `<a class="btn btn-ghost btn-sm" href="${esc(TEAM)}">${icon('users')}Team page</a>` : ''}</div></div></div>`;
  }
  async function start() {
    setTop();
    loadingView();
    let D;
    try { D = await DATA.load(root, progress); }
    catch (e) { errorView((e && e.message) || 'Unknown error.'); return; }
    const sub = $('#loadSub'); if (sub) sub.textContent = 'Working out the figures…';
    await new Promise(r => setTimeout(r, 20));      // lets the browser show it
    setData(D);
    st.checkedAt = Date.now();
    dataView({ focusMain: false });
  }

  /* ================================================================ refreshing */
  function live(text, busy) {
    const el = $('#live');
    if (!el) return;
    el.classList.toggle('is-busy', !!busy);
    el.textContent = text || liveWords();
  }
  const liveWords = () => 'Read at ' + clockOf(st.loadedAt) + (st.checkedAt - st.loadedAt > 60000 ? ' · checked at ' + clockOf(st.checkedAt) : '') + ' · checks for new entries every ' + AUTO_MIN + ' minutes';
  /* Refresh: reads the entries that are new since the last reading (cp-entries.js), then draws the page again
   * where it was. auto: the automatic check found new entries. */
  async function refresh(auto) {
    if (st.busy || !st.D) return;
    st.busy = true;
    const btn = $('[data-act="refresh"]');
    if (btn) { btn.disabled = true; btn.setAttribute('aria-busy', 'true'); }
    live('Reading new entries…', true);
    const before = st.R.length, peopleBefore = st.people.length;
    try {
      const D = await DATA.load(root, t => { const m = /([\d,]+)(?:\s+of\s+([\d,]+))?/.exec(t || ''); live(m && m[2] ? 'Reading entries… ' + m[1] + ' of ' + m[2] : 'Reading new entries…', true); });
      st.busy = false;
      setData(D);
      st.checkedAt = Date.now();
      dataView({ keep: true });
      const k = st.R.length - before, j = st.people.length - peopleBefore;
      if (!auto) toast(k > 0 || j > 0 ? 'Up to date' : 'No new check-ins', [k > 0 ? plural(k, 'new check-in') : '', j > 0 ? plural(j, 'new participant') : ''].filter(Boolean).join(' · ') || 'Read at ' + clockOf(st.loadedAt));
      else if (k > 0 || j > 0) toast('New entries', [k > 0 ? plural(k, 'new check-in') : '', j > 0 ? plural(j, 'new participant') : ''].filter(Boolean).join(' · '), 'info');
    } catch (e) {
      st.busy = false;
      if (btn && document.contains(btn)) { btn.disabled = false; btn.removeAttribute('aria-busy'); }
      live();
      toast('The new entries could not be read', (e && e.message) || '', 'error');
    }
  }
  /* Every 10 minutes while the page is in view: one small request asks the data page for entries after the newest
   * one read (and the form's count); only when there are any is the reading done again. */
  async function autoCheck() {
    if (!st.D || st.busy || document.visibilityState === 'hidden' || Date.now() - st.checkedAt < AUTO_MIN * 60000) return;
    st.busy = true;
    live('Checking for new entries…', true);
    let fresh = false;
    try { fresh = await DATA.probe(root, st.D); }
    catch (e) { st.busy = false; st.checkedAt = Date.now(); live('Could not check for new entries at ' + clockOf(Date.now()) + ' · tries again in ' + AUTO_MIN + ' minutes'); return; }
    st.busy = false;
    st.checkedAt = Date.now();
    if (fresh) refresh(true); else live();
  }
  setInterval(autoCheck, 30000);
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') autoCheck(); });

  /* ================================================================ the data view */
  let charts = [];          // [{id, draw(width) -> html}] drawn after each render, and again on resize
  const addChart = (id, draw) => { charts.push({ id, draw }); return id; };
  function dataView(opt) {
    opt = opt || {};
    hideTip();
    const active = document.activeElement, fk = active && active.getAttribute && active.getAttribute('data-fk');
    const oldSide = $('.side'), oldList = $('#plist');
    const keep = oldSide ? { side: oldSide.scrollTop, list: oldList ? oldList.scrollTop : 0, y: window.scrollY } : null;
    charts = [];
    try {
      app.innerHTML = `<div class="dash">
        <aside class="side" aria-label="Participants">
          ${LOGO}
          <div id="sideCards" class="stack stack-3">${sideCards()}</div>
          <div class="side-search">${icon('search')}<label class="sr-only" for="psearch">Search participants by ID, runner name or email</label><input id="psearch" type="search" placeholder="ID, runner name or email" autocomplete="off" value="${esc(st.q)}" data-fk="search"></div>
          <div id="pfilter"></div>
          <div class="plist-h"><span>Participants</span>${sortBtn()}</div>
          <ul class="plist" id="plist" role="list"></ul>
          <div class="side-foot"><span class="avatar" aria-hidden="true">${icon('lock', 'ic-sm')}</span><span class="side-foot-text"><b>Research team</b><small>Private page · site administrators only</small></span>${TEAM ? `<a class="btn btn-icon" href="${esc(TEAM)}" title="Team page" aria-label="Open the team page">${icon('users')}</a>` : ''}</div>
        </aside>
        <main class="main" id="main" tabindex="-1">${mainHtml()}</main>
      </div>`;
      renderList();
      if (keep) { $('.side').scrollTop = keep.side; $('#plist').scrollTop = keep.list; if (opt.keep) window.scrollTo(window.scrollX, keep.y); }
      drawCharts();
    } catch (e) {
      if (window.console) console.error(e);
      app.innerHTML = `<div class="state"><div class="card card-raised state-card stack stack-4" role="alert">${LOGO}<div class="note note-crit">${icon('alert')}<div><b>Something went wrong drawing this page.</b><br>${esc(e && e.message)}. The entries were read; try another range or participant, or reload the page.</div></div><div class="cluster"><button class="btn btn-primary btn-sm" type="button" data-act="home">Back to the overview</button></div></div></div>`;
      return;
    }
    if (fk) { const el = $('[data-fk="' + fk.replace(/["\\]/g, '') + '"]'); if (el) { el.focus({ preventScroll: true }); return; } }
    if (opt.focusMain) { const h = $('#mainTitle'); if (h) h.focus({ preventScroll: true }); }
  }
  /* one card drawn again in place (the points period, the order of the day-by-day rows) */
  function swapCard(id, make) {
    const head = $('#t-' + id), el = head && head.closest('.dcard');
    if (!el) { rerenderMain(); return; }
    hideTip();
    const active = document.activeElement, fk = active && active.getAttribute && active.getAttribute('data-fk');
    const before = charts; charts = [];
    let html;
    try { html = make(); } catch (e) { charts = before; if (window.console) console.error(e); rerenderMain(); return; }
    const fresh = charts, ids = new Set(fresh.map(c => c.id));
    charts = before.filter(c => !ids.has(c.id)).concat(fresh);
    el.outerHTML = html;
    if (ids.size) drawCharts(false, ids);
    if (fk) { const f = $('[data-fk="' + fk.replace(/["\\]/g, '') + '"]'); if (f) f.focus({ preventScroll: true }); }
  }
  function rerenderMain(focusTitle) {
    hideTip();
    const active = document.activeElement, fk = active && active.getAttribute && active.getAttribute('data-fk');
    charts = [];
    try { $('#main').innerHTML = mainHtml(); $('#sideCards').innerHTML = sideCards(); renderList(); drawCharts(); }
    catch (e) { if (window.console) console.error(e); $('#main').innerHTML = `<div class="note note-crit" role="alert">${icon('alert')}<div><b>Something went wrong drawing this view.</b><br>${esc(e && e.message)}.<br><button class="btn btn-primary btn-sm" type="button" data-act="home">Back to the overview</button></div></div>`; return; }
    if (focusTitle) { const h = $('#mainTitle'); if (h) h.focus({ preventScroll: true }); }
    else if (fk) { const el = $('[data-fk="' + fk.replace(/["\\]/g, '') + '"]'); if (el) el.focus({ preventScroll: true }); }
  }

  /* ---------------------------------------------------------------- sidebar */
  const sortBtn = () => `<button class="plist-sort" type="button" data-act="sort" data-fk="sort" title="${st.sort === 'quiet' ? 'Sorted with the longest without a check-in first: sort by ID' : 'Sorted by participant ID: show the longest without a check-in first'}">${icon(st.sort === 'quiet' ? 'clock' : 'list')}${st.sort === 'quiet' ? 'Quietest first' : 'By ID'}</button>`;
  function sideCards() {
    const ents = st.entries.filter(e => e.p), n = ents.length;
    const act = ents.filter(e => e.last && !isQuiet(e)), quiet = ents.filter(e => e.last && isQuiet(e)), none = ents.filter(e => !e.last);
    const cells = [];
    const total = Math.max(TARGET, n);
    act.forEach(e => cells.push(`<i class="is-on"${tipAttr(e.code + ' · ' + (e.p.alias || ''), 'Last check-in ' + ago(e.last.t))}></i>`));
    quiet.forEach(e => cells.push(`<i class="is-quiet"${tipAttr(e.code + ' · ' + (e.p.alias || ''), 'Quiet ' + plural(e.quiet, 'day'))}></i>`));
    none.forEach(e => cells.push(`<i class="is-none"${tipAttr(e.code + ' · ' + (e.p.alias || ''), 'No check-ins yet · joined ' + ago(Date.parse(e.p.created_at)))}></i>`));
    while (cells.length < total) cells.push('<i></i>');
    const homes = ents.filter(e => homeOf(e.p) && Object.keys(homeOf(e.p)).length).length;
    const week = st.people.filter(p => { const t = Date.parse(p.created_at); return isFinite(t) && Date.now() - t < 7 * MS_DAY; }).length;
    const per = studyPeriod(), mails = allMails();
    return `<div class="side-card" role="group" aria-label="Participants">
        <div class="side-card-h">Participants <span>${fmtN(n)} of ${fmtN(TARGET)}</span></div>
        <div class="sqgrid" style="--cols:12" role="img" aria-label="${esc(n + ' participants of the target of ' + TARGET + ': ' + act.length + ' checking in, ' + quiet.length + ' quiet for ' + QUIET_DAYS + ' days or more, ' + none.length + ' with no check-ins yet')}">${cells.join('')}</div>
        <div class="sq-legend" aria-hidden="true"><span><i class="is-on"></i>Checking in ${act.length}</span><span><i class="is-quiet"></i>Quiet ${quiet.length}</span>${none.length ? `<span><i class="is-none"></i>None yet ${none.length}</span>` : ''}<span>${pct(n, TARGET)} of target</span></div>
        <small class="caption">${fmtN(week)} joined in the last 7 days · ${fmtN(homes)} of ${fmtN(n)} with a home profile${st.D.joining ? ` · <span title="Joining entries whose phone has not sent its PIN entry: started joining, not finished">${plural(st.D.joining, 'started joining', 'started joining')}, no PIN yet</span>` : ''}</small>
        ${per ? `<div class="side-period">${icon('calendar')}<span>${esc(per)}</span></div>` : ''}
      </div>
      ${mails.length ? `<div class="side-card" role="group" aria-label="Contact emails"><div class="side-card-h">Contact emails <span>${fmtN(mails.length)}</span></div>
        <button class="btn btn-secondary btn-sm" type="button" data-act="copy-contacts" data-fk="copy" title="Every participant&rsquo;s email and the separate list, each once, for the Bcc line">${icon('copy')}Copy all emails</button>
        <small class="caption">Only for news of the study and its results. Search finds a participant by email.</small></div>` : ''}`;
  }
  function renderList() {
    const sp = span(st.R);
    const act = new Set(); st.R.forEach(x => { if (inSpan(x, sp)) act.add(x.code); });
    const isAct = e => act.has(e.code) && !!e.p;
    const n = { all: st.entries.length, active: st.entries.filter(isAct).length, quiet: st.entries.filter(isQuiet).length };
    const fb = (k, label, hint) => `<button class="seg-btn" type="button" data-act="pf" data-v="${k}" data-fk="pf-${k}" aria-pressed="${st.pf === k}" title="${esc(hint)}">${label}<span class="n">${n[k]}</span></button>`;
    $('#pfilter').innerHTML = `<div class="seg seg-on-white" role="group" aria-label="Show participants">${fb('all', 'All', 'Everyone')}${fb('active', 'Active', 'Checked in during ' + rangeWords())}${fb('quiet', 'Quiet&nbsp;' + QUIET_DAYS + '+', 'No check-in for ' + QUIET_DAYS + ' days or more')}</div>`;
    const q = st.q.trim().toLowerCase();
    let list = st.entries.filter(e => {
      if (st.pf === 'active' && !isAct(e)) return false;
      if (st.pf === 'quiet' && !isQuiet(e)) return false;
      if (!q) return true;
      const p = e.p || {};
      return [e.code, p.alias, p.email].some(v => String(v || '').toLowerCase().includes(q));
    });
    if (st.sort === 'quiet') list = list.slice().sort((a, b) => (b.quiet === null ? -1 : b.quiet) - (a.quiet === null ? -1 : a.quiet) || codeCmp(a.code, b.code));
    const allRow = `<li><button class="prow prow-all" type="button" data-act="sel" data-code="ALL" data-fk="p-ALL"${st.sel === 'ALL' ? ' aria-current="true"' : ''}>
      <span class="prow-art">${icon('users')}</span><span class="prow-text"><span class="prow-top"><span class="prow-code">All participants</span></span><span class="prow-sub">${plural(st.entries.length, 'participant')} · ${plural(st.R.length, 'check-in')}</span></span></button></li>`;
    $('#plist').innerHTML = allRow + (list.length ? list.map(prowHtml).join('') : `<li class="plist-empty">${q ? 'Nobody matches “' + esc(st.q) + '”.' : st.pf === 'quiet' ? 'Nobody has gone quiet.' : 'Nobody here yet.'}</li>`);
  }
  function pipsHtml(e) {
    const ref = refDn(), out = [], words = [];
    for (let d = ref - 6; d <= ref; d++) {
      const c = e.days.get(d) || 0;
      out.push(`<i class="${d < e.joinDn ? 'pout' : c >= GOAL ? 'p2' : c ? 'p1' : ''}"></i>`);
      words.push(WD[dnDow(d)] + ' ' + (d < e.joinDn ? '–' : c));
    }
    return `<span class="pips"${tipAttr('Check-ins in the last 7 days', words.join(' · '), 'Dark: the daily goal of ' + GOAL)} aria-hidden="true">${out.join('')}</span>`;
  }
  function prowHtml(e) {
    const p = e.p, h = homeOf(p) || {};
    const flags = [];
    if (!p) flags.push('<span class="badge">No profile</span>');
    if (e.paused) flags.push(`<span class="badge badge-warn" title="Reminders paused until ${esc(fmtStamp(new Date(e.paused).toISOString()))}">${icon('pause', 'ic-xs')}Paused</span>`);
    if (isQuiet(e)) flags.push(e.last ? `<span class="badge badge-warn">${icon('clock', 'ic-xs')}Quiet ${e.quiet} days</span>` : `<span class="badge badge-warn" title="No check-in in the ${e.quiet} days since joining">${icon('clock', 'ic-xs')}No check-ins · ${e.quiet} days</span>`);
    if (p && e.remOff) flags.push(`<span class="badge" title="Every phone has reminders turned off">${icon('bell-off', 'ic-xs')}Reminders off</span>`);
    if (p && p.lang === 'cy') flags.push('<span class="badge badge-accent" title="Uses the app in Welsh">Cymraeg</span>');
    const sub = [plural(e.rows.length, 'check-in'), h.home_type ? HOME_SHORT[h.home_type] || lab('home_type', h.home_type) : (p ? 'no home profile' : '')].filter(Boolean).join(' · ');
    const last = e.last, sv = last && last.tsv !== null ? senseOf(last.tsv) : null;
    const end = last ? `${sv ? `<span class="prow-sv"><i class="sdot ${sv.cls}" aria-hidden="true"></i>${sv.sign}<span class="sr-only"> ${esc(sv.word)}</span></span>` : ''}<span>${esc(ago(last.t))}</span>` : '<span>no check-ins</span>';
    const pic = h.home_type ? artOf('home_type', h.home_type) : icon(p ? 'home' : 'help');
    return `<li><button class="prow" type="button" data-act="sel" data-code="${esc(e.code)}" data-fk="p-${esc(e.code)}"${st.sel === e.code ? ' aria-current="true"' : ''}>
      <span class="prow-art">${pic}</span>
      <span class="prow-text"><span class="prow-top"><span class="prow-code">${esc(e.code)}</span>${p && p.alias ? `<span class="prow-name"><i class="rdot" style="background:${runner(p)}" aria-hidden="true"></i>${esc(p.alias)}</span>` : ''}</span><span class="prow-sub">${esc(sub)}</span>${p ? pipsHtml(e) : ''}${flags.length ? `<span class="prow-flags">${flags.join('')}</span>` : ''}</span>
      <span class="prow-end">${end}</span></button></li>`;
  }

  /* ---------------------------------------------------------------- main column */
  function mainHtml() {
    const sel = st.sel, p = sel === 'ALL' ? null : person(sel);
    const all = sel === 'ALL' ? st.R : (st.rowsBy.get(sel) || []);
    const sp = span(all);
    const V = all.filter(x => inSpan(x, sp));
    const odd = all.filter(x => !x.sane).length;
    const notes = [];
    if (odd) notes.push(`<div class="note">${icon('info')}<div>${plural(odd, 'check-in')} ${odd === 1 ? 'has' : 'have'} a date before ${esc(dnFull(SANE_DN))} or in the future (a phone clock far off). ${odd === 1 ? 'It is' : 'They are'} left out of the tiles and charts but ${odd === 1 ? 'is' : 'are'} in the table&rsquo;s &ldquo;All time&rdquo; view and the downloads.</div></div>`);
    const e = sel === 'ALL' ? null : st.byEntry.get(sel);
    const title = sel === 'ALL' ? 'Study overview' : `Participant ${esc(sel)}${p && p.alias ? ` <span class="dh-code">· ${esc(p.alias)}</span>` : ''}`;
    const subBits = sel === 'ALL'
      ? [plural(st.entries.filter(x => x.p).length, 'participant'), plural(V.length, 'check-in') + ' in ' + rangeWords()]
      : [p ? (e && e.last ? 'Last check-in ' + ago(e.last.t) : 'No check-ins yet') : 'No profile stored', plural(V.length, 'check-in') + ' in ' + rangeWords()];
    const rb = (k, label) => `<button class="seg-btn" type="button" data-act="range" data-v="${k}" data-fk="range-${k}" aria-pressed="${st.range === k}">${label}</button>`;
    const spanTxt = V.length || !sp.all ? dnFull(sp.start) + ' to ' + dnFull(sp.end) + (studyOver() && !sp.all ? ' (the study ended on ' + dnFull(END_DN) + ')' : '') : 'No check-ins yet';
    const xlsTitle = sel === 'ALL' ? 'Every check-in, all dates: Participants, All, Points and Labels sheets and one sheet per participant' : 'Every check-in of ' + sel + ', all dates, with the profile';
    const head = `${notes.length ? `<div class="notes">${notes.join('')}</div>` : ''}
      <header class="dh">
        <div><span class="eyebrow">${sel === 'ALL' ? 'Research dashboard' : 'Participant'}</span><h1 class="dh-title" id="mainTitle" tabindex="-1">${title}</h1>
          <p class="dh-sub">${subBits.map(esc).join(' · ')} · <span class="live${st.busy ? ' is-busy' : ''}" id="live" role="status">${esc(liveWords())}</span></p></div>
        <div class="dh-actions">
          ${sel === 'ALL' ? '' : `<button class="btn btn-ghost btn-sm" type="button" data-act="home" data-fk="home">${icon('arrow-left')}Overview</button>`}
          <button class="btn btn-ghost btn-sm" type="button" data-act="refresh" data-fk="refresh" title="Read the entries that are new since ${esc(clockOf(st.loadedAt))}"${st.busy ? ' disabled' : ''}>${icon('refresh')}Refresh</button>
          <button class="btn btn-ghost btn-sm" type="button" data-act="csv" data-fk="csv" title="Every check-in${sel === 'ALL' ? '' : ' of ' + esc(sel)}, all dates, every stored column">${icon('download')}Download CSV</button>
          <button class="btn btn-primary btn-sm" type="button" data-act="xlsx" data-fk="xlsx" title="${esc(xlsTitle)}">${icon('table')}Download Excel</button>
        </div>
      </header>
      <div class="dfilters">
        <div class="seg seg-on-white" role="group" aria-label="Time range for every tile and chart">${rb('7', '7 days')}${rb('30', '30 days')}${START_DN !== null ? rb('study', 'Study period') : ''}${rb('all', 'All time')}</div>
        <span class="dspan">${icon('calendar')}${esc(spanTxt)}</span>
        ${studyPeriod() ? `<span class="dperiod">${esc(studyPeriod())} · UK time</span>` : ''}
      </div>`;
    const ctx = { V, all, p, e, sel, sp, many: sel === 'ALL' };
    return head + (sel === 'ALL' ? overviewHtml(ctx) : personHtml(ctx));
  }
  function emptyState(ctx) {
    const any = ctx.all.length > 0;
    return `<div class="card empty">${HCI.art('unsure')}<b>${any ? 'No check-ins in ' + esc(rangeWords()) : 'No check-ins yet'}</b><p>${any ? 'Choose “All time” above to see the earlier check-ins.' : ctx.sel === 'ALL' ? 'Check-ins appear here as soon as participants start using the app.' : 'This participant has not checked in yet.'}</p></div>`;
  }
  const sec = (n, id, title, sub, inner) => inner ? `<section class="sec" id="${id}" aria-labelledby="${id}-h"><div class="sec-h"><span class="sec-n" aria-hidden="true">${n}</span><div><h2 id="${id}-h">${esc(title)}</h2>${sub ? `<p>${sub}</p>` : ''}</div></div>${inner}</section>` : '';
  const grid = (...cards) => { const c = cards.filter(Boolean).join(''); return c ? `<div class="dgrid">${c}</div>` : ''; };
  function overviewHtml(ctx) {
    let h = kpiHtml(ctx);
    const nav = [['sec-part', 'Participation'], ['sec-feel', 'Comfort'], ['sec-heat', 'Heating and clothing'], ['sec-rooms', 'Rooms and actions'], ['sec-points', 'Bay Race points'], ['sec-homes', 'Homes'], ['sec-table', 'Check-ins']];
    h += `<nav class="secnav" aria-label="Sections">${nav.map(([id, t], i) => `<a href="#${id}"><span>${i + 1}</span>${t}</a>`).join('')}</nav>`;
    const has = ctx.V.length > 0;
    h += sec(1, 'sec-part', 'Participation', 'Who is checking in, and when · ' + esc(rangeWords()), attentionHtml() + grid(has ? dailyCard(ctx) : '', matrixCard(ctx), has ? heatCard(ctx, 'n') : '', remindersCard()));
    if (!has) h += emptyState(ctx);
    else {
      h += sec(2, 'sec-feel', 'How people feel', 'Thermal sensation, preference and acceptability · ' + esc(rangeWords()), grid(distCard(ctx), heatCard(ctx, 'tsv'), warmCard(ctx), prefCard(ctx), wallCard(ctx)));
      h += sec(3, 'sec-heat', 'Heating and clothing', 'What was on and what people wore · ' + esc(rangeWords()), grid(heatingCard(ctx), statCard(ctx), cloCard(ctx)));
      h += sec(4, 'sec-rooms', 'Rooms and actions', 'Where people were, what they did and noticed · ' + esc(rangeWords()), grid(whereCard(ctx), actionsCard(ctx)));
    }
    h += sec(5, 'sec-points', 'Bay Race points', 'The points as the app counts them', grid(pointsCard()));
    h += sec(6, 'sec-homes', 'Homes', 'The home profiles of every participant', grid(homesCard(), has ? divCard(ctx, 'main_heating') : '', has ? divCard(ctx, 'home_type') : ''));
    if (ctx.V.length || ctx.all.length) h += sec(7, 'sec-table', 'Check-ins', '', tableHtml(ctx));
    return h;
  }
  function personHtml(ctx) {
    let h = profileHtml(ctx) + kpiHtml(ctx);
    if (!ctx.V.length) return h + emptyState(ctx) + (ctx.all.length ? sec(2, 'sec-table', 'Check-ins', '', tableHtml(ctx)) : '');
    h += sec(1, 'sec-votes', 'Check-ins and votes', esc(rangeWords()), grid(lineCard(ctx), dailyCard(ctx), distCard(ctx), recentCard(ctx)));
    h += sec(2, 'sec-feel', 'When and how they feel', esc(rangeWords()), grid(heatCard(ctx, 'tsv'), heatCard(ctx, 'n'), prefCard(ctx), wallCard(ctx)));
    h += sec(3, 'sec-heat', 'Heating and clothing', esc(rangeWords()), grid(heatingCard(ctx), statCard(ctx), cloCard(ctx)));
    h += sec(4, 'sec-rooms', 'Rooms and actions', esc(rangeWords()), grid(whereCard(ctx), actionsCard(ctx)));
    h += sec(5, 'sec-table', 'Check-ins', '', tableHtml(ctx));
    return h;
  }

  /* ---------------------------------------------------------------- who needs a nudge */
  function attentionHtml() {
    const quiet = st.entries.filter(e => e.p && e.last && isQuiet(e)).sort((a, b) => b.quiet - a.quiet);
    const none = st.entries.filter(e => e.p && !e.last).sort((a, b) => (b.quiet || 0) - (a.quiet || 0));
    const off = st.entries.filter(e => e.p && e.remOff);
    if (!quiet.length && !none.length && !off.length) return '';
    const chip = (e, words) => `<button class="pill pick" type="button" data-act="sel" data-code="${esc(e.code)}"${tipAttr(e.code + (e.p.alias ? ' · ' + e.p.alias : ''), words)}><i class="rdot" style="background:${runner(e.p)}" aria-hidden="true"></i>${esc(e.code)}${words ? ` <span class="subtle">${esc(words)}</span>` : ''}</button>`;
    const row = (title, list, words) => list.length ? `<div class="attn-row"><b>${title}</b><div class="picks">${list.map(e => chip(e, words(e))).join('')}</div></div>` : '';
    return `<div class="note note-warn attn">${icon('alert')}<div class="stack stack-3">
      ${row('Gone quiet (no check-in for ' + QUIET_DAYS + ' days or more)', quiet, e => plural(e.quiet, 'day'))}
      ${row('Joined, no check-ins yet', none, e => 'joined ' + ago(Date.parse(e.p.created_at)))}
      ${row('Reminders turned off on every phone', off, () => '')}
    </div></div>`;
  }

  /* ---------------------------------------------------------------- tiles */
  /* Per person per day: each participant's check-ins in the window divided by the days they were taking part in it
   * (from the later of the window start and their first check-in, or the day they joined when they have none, up
   * to yesterday: today is not over yet), so days without a check-in count as 0; the median across people. */
  function perPersonDay(entries, sp) {
    const today = todayDn(), rates = [], onDays = [];
    let goalDays = 0, personDays = 0;
    entries.forEach(e => {
      if (!e.p) return;
      const first = minDn(e.rows);
      const joined = first !== Infinity ? first : dayOfIso(e.p.created_at);
      if (joined === null) return;
      const from = Math.max(sp.start, joined);
      let end = sp.end;
      if (end >= today) end = from < today ? today - 1 : today;
      const days = end - from + 1;
      if (days <= 0) return;
      let k = 0, on = 0;
      e.days.forEach((c, d) => { if (d >= from && d <= end) { k += c; on++; if (c >= GOAL) goalDays++; } });
      personDays += days;
      rates.push(k / days);
      if (on) onDays.push(k / on);
    });
    return { med: median(rates), medOn: median(onDays), n: rates.length, goalDays, personDays };
  }
  function sparkSvg(pts) {
    if (pts.length < 2) return '';
    const w = 84, h = 30; let mx = 1; pts.forEach(v => { if (v > mx) mx = v; });
    const xy = pts.map((v, i) => [3 + i * (w - 6) / (pts.length - 1), h - 3 - (v / mx) * (h - 6)]);
    const d = 'M' + xy.map(p => p[0].toFixed(1) + ',' + p[1].toFixed(1)).join('L');
    const l = xy[xy.length - 1];
    return `<svg class="kpi-spark" viewBox="0 0 ${w} ${h}" aria-hidden="true" focusable="false"><path d="${d}"/><circle cx="${l[0].toFixed(1)}" cy="${l[1].toFixed(1)}" r="3"/></svg>`;
  }
  function tile(o) {
    return `<div class="stat${o.hero ? ' is-hero' : ''}"${o.tip ? tipAttr(o.label, o.tip) : ''}><span class="stat-label"><span class="icon-tile it-sm${o.it ? ' ' + o.it : ''}">${icon(o.ic)}</span>${esc(o.label)}</span>
      <span class="stat-value">${o.value}${o.unit ? `<span class="stat-unit">${o.unit}</span>` : ''}</span><span class="stat-sub">${o.sub || '&nbsp;'}</span>${o.extra || ''}</div>`;
  }
  const meter = f => `<div class="meter" aria-hidden="true"><span class="meter-fill" style="--value:${(100 * Math.max(0, Math.min(1, f || 0))).toFixed(1)}%"></span></div>`;
  function kpiHtml(ctx) {
    const { V, all, sel, sp } = ctx;
    const n = V.length;
    let delta = '';
    if (sp.N) {
      const prev = all.filter(x => x.sane && x.dn >= sp.start - sp.N && x.dn < sp.start).length;
      // a percentage only means something against a fair number of check-ins (not the first days of the study)
      if (prev >= 20) { const d = Math.round(100 * (n - prev) / prev); delta = `<span class="delta ${d >= 0 ? 'delta-up' : 'delta-down'}">${icon(d >= 0 ? 'arrow-up' : 'arrow-down', 'ic-xs')}${Math.abs(d)}%</span> vs the ${sp.N} days before`; }
      else delta = (prev ? fmtN(prev) : 'none') + ' in the ' + sp.N + ' days before';
    } else if (n) delta = 'since ' + dnFull(sp.start);
    const per = new Map(); V.forEach(x => per.set(x.dn, (per.get(x.dn) || 0) + 1));
    const pts = []; for (let d = Math.max(sp.start, sp.end - 59); d <= sp.end; d++) pts.push(per.get(d) || 0);
    const ents = sel === 'ALL' ? st.entries : st.entries.filter(e => e.code === sel);
    const ppd = perPersonDay(ents, sp);
    const sched = V.filter(x => x.r.prompt === 'scheduled').length;
    const ref = refDn(), over = studyOver();
    const out = [tile({ hero: true, ic: 'check-circle', label: 'Check-ins', value: fmtN(n), sub: delta, extra: sparkSvg(pts) })];
    if (sel === 'ALL') {
      const inStudy = st.entries.filter(e => e.p), codes = new Set(V.map(x => x.code));
      const a = inStudy.filter(e => codes.has(e.code)).length;
      out.push(tile({ ic: 'users', it: 'it-blue', label: 'Active participants', value: fmtN(a), unit: 'of ' + fmtN(inStudy.length), sub: 'checked in during ' + esc(rangeWords()), extra: meter(inStudy.length ? a / inStudy.length : 0) }));
    } else {
      const days = new Set(V.map(x => x.dn)).size, len = sp.end - sp.start + 1;
      out.push(tile({ ic: 'calendar', it: 'it-blue', label: 'Days with check-ins', value: fmtN(days), unit: 'of ' + fmtN(len), sub: 'in ' + esc(rangeWords()), extra: meter(len ? days / len : 0) }));
    }
    out.push(tile({ ic: 'trend', it: 'it-good', label: 'Per person per day', value: ppd.med === null ? '–' : String(round1(ppd.med)), unit: sel === 'ALL' ? 'median' : 'a day',
      sub: `goal ${GOAL} a day${ppd.medOn === null ? '' : ' · ' + round1(ppd.medOn) + ' on days with a check-in'}`, extra: meter(ppd.med === null ? 0 : ppd.med / GOAL),
      tip: 'Check-ins per day of taking part, days without a check-in counted as 0, median across ' + plural(ppd.n, 'participant') + '. Today counts once it is over. ' + plural(ppd.goalDays, 'day') + ' reached the goal of ' + GOAL + '.' }));
    const todayLabel = over ? 'On the last day' : 'Checked in today';
    if (sel === 'ALL') {
      const inStudy = st.entries.filter(e => e.p);
      let people = 0, k = 0, goal = 0;
      inStudy.forEach(e => { const c = e.days.get(ref) || 0; if (c) { people++; k += c; if (c >= GOAL) goal++; } });
      out.push(tile({ ic: 'clock', it: 'it-gold', label: todayLabel, value: fmtN(people), unit: 'of ' + fmtN(inStudy.length), sub: plural(k, 'check-in') + ' · ' + fmtN(goal) + ' reached the goal', extra: meter(inStudy.length ? people / inStudy.length : 0) }));
    } else {
      const c = ctx.e ? ctx.e.days.get(ref) || 0 : 0;
      out.push(tile({ ic: 'clock', it: 'it-gold', label: todayLabel, value: fmtN(c), unit: 'of ' + GOAL, sub: c >= GOAL ? 'daily goal reached' : (GOAL - c) + ' more for the daily goal', extra: meter(c / GOAL) }));
    }
    out.push(tile({ ic: 'bell', it: 'it-warn', label: 'From a reminder', value: pct(sched, n), sub: fmtN(sched) + ' of ' + fmtN(n) + ' opened from a reminder' }));
    const wk = pointsRows('week');
    if (sel === 'ALL') {
      const tot = wk.reduce((s, r) => s + r.points, 0), lead = wk[0];
      out.push(tile({ ic: 'trophy', it: 'it-gold', label: 'Points this week', value: fmtN(tot), unit: 'in all', sub: lead && lead.points ? 'leader ' + esc(lead.code) + (lead.alias ? ' ' + esc(lead.alias) : '') + ' · ' + fmtN(lead.points) : 'nobody has scored yet' }));
    } else {
      const me = wk.find(r => r.code === sel), t = targetOf('week');
      if (me) out.push(tile({ ic: 'trophy', it: 'it-gold', label: 'Points this week', value: fmtN(me.points), unit: t ? 'of ' + fmtN(t) : '', sub: me.points ? ordinal(me.rank) + ' of ' + wk.length : 'no points yet this week', extra: t ? meter(me.points / t) : '' }));
    }
    return `<section class="kpis" aria-label="Key figures for ${esc(rangeWords())}">${out.join('')}</section>`;
  }

  /* ---------------------------------------------------------------- chart card shell */
  function card(id, title, sub, body, opts) {
    opts = opts || {};
    const open = st.tables.has(id);
    const link = opts.table ? `<button class="chart-link" type="button" data-act="table" data-id="${id}" data-fk="tbl-${id}" aria-controls="tb-${id}">${icon(open ? 'chart' : 'table')}<span>${open ? 'Chart' : 'Table'}</span></button>` : '';
    return `<section class="card chart-card dcard${opts.span ? ' span-2' : ''}" aria-labelledby="t-${id}">
      <div class="card-head"><div><h3 class="card-title" id="t-${id}">${esc(title)}</h3>${sub ? `<p class="card-sub">${sub}</p>` : ''}</div>${opts.tools || link ? `<div class="card-tools">${opts.tools || ''}${link}</div>` : ''}</div>
      <div class="dview stack stack-3" id="cv-${id}"${open ? ' hidden' : ''}>${body}</div>
      ${opts.table ? `<div class="chart-table" id="tb-${id}" tabindex="0" role="region" aria-label="${esc(title)}: table"${open ? '' : ' hidden'}>${opts.table}</div>` : ''}
    </section>`;
  }
  const chartBox = (id, label) => `<div class="chart-box" data-chart="${id}" role="img" aria-label="${esc(label)}"></div>`;
  // rows hold ready (escaped) cells; the first is the row's heading; columns from numFrom on are right-aligned numbers
  const tbl = (head, rows, numFrom) => { const nf = numFrom == null ? 1 : numFrom; return `<table class="data-table"><thead><tr>${head.map((h, i) => `<th scope="col"${i >= nf ? ' class="n"' : ''}>${esc(h)}</th>`).join('')}</tr></thead><tbody>${rows.map(r => `<tr>${r.map((c, i) => i === 0 ? `<th scope="row">${c}</th>` : `<td${i >= nf ? ' class="n"' : ''}>${c}</td>`).join('')}</tr>`).join('')}</tbody></table>`; };
  const legendSteps = () => `<span class="legend-steps">${SENSE.map(s => `<span><i class="sdot ${s.cls}" aria-hidden="true"></i>${s.sign} ${esc(tsvWord(s.v))}</span>`).join('')}</span>`;
  const legendThermal = () => `<span class="legend-thermal">Cold <span class="bar" aria-hidden="true"><i></i><i></i><i></i><i></i><i></i><i></i><i></i></span> Hot</span>`;
  const legendRamp = (lo, hi) => `<span class="legend-ramp">${esc(lo)} <span class="bar" aria-hidden="true">${[1, 2, 3, 4, 5].map(i => `<i style="background:var(--heat-${i})"></i>`).join('')}</span> ${esc(hi)}</span>`;
  const voteCounts = list => { const c = [0, 0, 0, 0, 0, 0, 0]; list.forEach(x => { if (x.tsv !== null) c[x.tsv + 3]++; }); return c; };
  const countsMean = c => { const n = c.reduce((a, b) => a + b, 0); return n ? c.reduce((s, k, i) => s + k * (i - 3), 0) / n : null; };
  const meanTsv = list => { let k = 0, s = 0; list.forEach(x => { if (x.tsv !== null) { k++; s += x.tsv; } }); return k ? s / k : null; };
  const answered = (V, field) => V.filter(x => { const v = x.r[field]; return Array.isArray(v) ? true : v !== null && v !== undefined && v !== ''; });
  function dayDomain(sp) { const out = []; for (let d = sp.start; d <= sp.end; d++) out.push(d); return out; }
  /* the days of the window, or its weeks (Monday to Sunday) once it is longer than about four months */
  function dayBins(sp) {
    const days = dayDomain(sp), weekly = days.length > 120;
    if (!weekly) return { weekly, bins: days.map(d => ({ a: d, b: d })) };
    const m = new Map();
    days.forEach(d => { const w = d - dnDow(d); if (!m.has(w)) m.set(w, { a: Math.max(w, days[0]), b: Math.min(w + 6, days[days.length - 1]) }); });
    return { weekly, bins: [...m.values()] };
  }
  const binOf = (bins, weekly) => { const first = bins.length ? bins[0].a : 0; return dn => weekly ? Math.floor((dn - (first - dnDow(first))) / 7) : dn - first; };
  /* horizontal bars: items [{k, label, n, colour?, tip?}], shares of `of` */
  function hbars(items, of, opts) {
    opts = opts || {};
    if (!items.length) return `<p class="fnote">${opts.empty || 'No answers yet.'}</p>`;
    let mx = 1; items.forEach(x => { if (x.n > mx) mx = x.n; });
    return `<div class="hbars">${items.map(x => `<div class="hb"${tipAttr(x.label, plural(x.n, opts.unit || 'check-in') + ' · ' + pct(x.n, of) + (opts.ofWords ? ' of ' + opts.ofWords : ''), x.tip)}><span class="lb">${esc(x.label)}</span><span class="vv">${fmtN(x.n)}<small>${pct(x.n, of)}</small></span><span class="tr"><i style="width:${(100 * x.n / mx).toFixed(1)}%${x.colour ? ';background:' + x.colour : ''}"></i></span></div>`).join('')}</div>`;
  }
  /* counts of one stored field: in label-map order when `ordered`, otherwise most common first */
  function countBy(V, field, group, multi, ordered) {
    const m = new Map(), add = k => { if (k === null || k === undefined || k === '') return; k = String(k); m.set(k, (m.get(k) || 0) + 1); };
    for (let i = 0; i < V.length; i++) {           // a plain loop: this runs over every check-in for each chart
      const v = V[i].r[field];
      if (!multi || !Array.isArray(v)) add(v);
      else if (v.length === 1) add(v[0]);
      else for (let j = 0; j < v.length; j++) if (v.indexOf(v[j]) === j) add(v[j]);
    }
    const list = [...m.entries()].map(([k, n]) => ({ k, n, label: lab(group, k) }));
    if (ordered && L[group]) { const order = Object.keys(L[group]); list.sort((a, b) => (order.indexOf(a.k) + 1 || 999) - (order.indexOf(b.k) + 1 || 999)); }
    else list.sort((a, b) => b.n - a.n);
    return list;
  }
  function splitRow(title, parts, of, extra) {
    return `<div class="srow"><div class="srow-h">${esc(title)}<span>${plural(of, 'answer')}${extra ? ' · ' + esc(extra) : ''}</span></div>
      <div class="strack">${parts.filter(x => x.n).map(x => `<i style="width:${(100 * x.n / of).toFixed(2)}%;background:${x.colour}"${tipAttr(title + ': ' + x.label, plural(x.n, x.unit || 'check-in') + ' · ' + pct(x.n, of))}></i>`).join('')}</div>
      <div class="slegend">${parts.map(x => `<span><i style="background:${x.colour}"></i>${esc(x.label)} <b>${pct(x.n, of)}</b></span>`).join('')}</div></div>`;
  }

  /* ---------------------------------------------------------------- Participation */
  function dailyCard(ctx) {
    const { weekly, bins } = dayBins(ctx.sp), today = todayDn(), idx = binOf(bins, weekly), many = ctx.many;
    bins.forEach(b => { b.n = 0; b.who = many ? new Set() : null; });
    ctx.V.forEach(x => { const b = bins[idx(x.dn)]; if (!b) return; b.n++; if (many) b.who.add(x.code); });
    let mx = 0, at = null; bins.forEach(b => { if (b.n > mx) { mx = b.n; at = b; } });
    const goal = many ? 0 : GOAL;
    addChart('daily', w => barsSvg(w, bins, today, weekly, many, goal));
    const label = b => weekly ? 'Week of ' + dnShort(b.a) : dnLong(b.a);
    const sub = (mx ? `Peak ${fmtN(mx)} ${weekly ? 'in the week of ' + dnShort(at.a) : 'on ' + dnLong(at.a)}` : 'None yet') + (weekly ? ' · one bar per week' : '') + (ctx.sp.end >= today ? ' · today is still going' : '');
    return card('daily', many ? 'Check-ins per day' : 'Their check-ins per day', esc(sub),
      chartBox('daily', `Check-ins per ${weekly ? 'week' : 'day'} from ${dnShort(bins[0].a)} to ${dnShort(bins[bins.length - 1].b)}; peak ${mx}.`) + (goal ? `<div class="chart-foot"><span class="legend-line">The daily goal of ${GOAL}</span></div>` : ''),
      { span: many, table: tbl([weekly ? 'Week of' : 'Day', 'Check-ins', ...(many ? ['Participants'] : [])], bins.slice().reverse().map(b => [esc(weekly ? dnFull(b.a) : dnLong(b.a) + ' ' + dnYear(b.a)), fmtN(b.n), ...(many ? [fmtN(b.who.size)] : [])])) });
  }
  function barsSvg(w, bins, today, weekly, many, goal) {
    const H = 220, pl = 38, pr = 6, pt = 12, pb = 28, pw = w - pl - pr, ph = H - pt - pb;
    let mx = 1; bins.forEach(b => { if (b.n > mx) mx = b.n; }); if (goal) mx = Math.max(mx, goal);
    const tk = ticks(mx), top = tk[tk.length - 1];
    const slot = pw / bins.length, bw = Math.max(2, Math.min(22, slot * .66));
    let s = svgOpen(w, H);
    tk.forEach(v => { const y = pt + ph - v / top * ph, yl = (v ? y : y + .5).toFixed(1); s += `<line class="${v ? 'gl' : 'bl'}" x1="${pl}" x2="${w - pr}" y1="${yl}" y2="${yl}"/><text class="ax" x="${pl - 8}" y="${(y + 4).toFixed(1)}" text-anchor="end">${fmtN(v)}</text>`; });
    const every = Math.max(1, Math.ceil(64 / slot));
    bins.forEach((b, i) => {
      const k = b.n, h = k ? Math.max(2, k / top * ph) : 0, x = pl + i * slot + (slot - bw) / 2, y = pt + ph - h, isT = b.a <= today && b.b >= today;
      const sub = plural(k, 'check-in') + (many && k ? ' · ' + plural(b.who.size, 'participant') : '') + (isT ? ' · today is still going' : '');
      s += `<g class="col"${tipAttr(weekly ? 'Week of ' + dnShort(b.a) : dnLong(b.a), sub)}><rect class="hit" x="${(pl + i * slot).toFixed(1)}" y="${pt}" width="${slot.toFixed(1)}" height="${ph + pb}"/>`;
      if (h) s += `<path class="${isT ? 'bar-today' : 'bar'}" d="${barPath(x, y, bw, h, Math.min(4, bw / 2))}"/>`;
      s += '</g>';
      if ((bins.length - 1 - i) % every === 0) s += `<text class="${isT ? 'ax-today' : 'ax'}" x="${(pl + i * slot + slot / 2).toFixed(1)}" y="${H - 8}" text-anchor="${i === bins.length - 1 ? 'end' : 'middle'}">${isT && !weekly ? 'Today' : (bins.length <= 7 ? WD[dnDow(b.a)] + ' ' : '') + dnShort(b.a)}</text>`;
    });
    if (goal) { const y = (pt + ph - goal / top * ph).toFixed(1); s += `<line class="sp-med" x1="${pl}" x2="${w - pr}" y1="${y}" y2="${y}"/>`; }
    return s + '</svg>';
  }
  /* Who checked in day by day: one row per participant, one square per day (the latest days of the window) */
  function matrixCard(ctx) {
    const ents = st.entries.filter(e => e.p);
    if (!ents.length) return '';
    let days = dayDomain(ctx.sp);
    const cut = days.length > MATRIX_DAYS;
    if (cut) days = days.slice(-MATRIX_DAYS);
    const rows = ents.map(e => {
      let n = 0, on = 0, goal = 0;
      days.forEach(d => { const c = e.days.get(d) || 0; if (c) { n += c; on++; if (c >= GOAL) goal++; } });
      return { e, n, on, goal };
    });
    if (st.mx === 'quiet') rows.sort((a, b) => (b.e.quiet === null ? -1 : b.e.quiet) - (a.e.quiet === null ? -1 : a.e.quiet) || a.n - b.n || codeCmp(a.e.code, b.e.code));
    else rows.sort((a, b) => codeCmp(a.e.code, b.e.code));
    const today = todayDn();
    addChart('mx', w => matrixSvg(w, rows, days, today));
    const mb = (k, label) => `<button class="seg-btn" type="button" data-act="mx" data-v="${k}" data-fk="mx-${k}" aria-pressed="${st.mx === k}">${label}</button>`;
    const tools = `<div class="seg seg-on-white" role="group" aria-label="Order of the rows">${mb('code', 'By ID')}${mb('quiet', 'Quietest first')}</div>`;
    const sub = `One row per participant, one square per day${cut ? ' (the last ' + MATRIX_DAYS + ' days of the range)' : ''} · darker for more check-ins · click an ID for their page`;
    const table = tbl(['Participant', 'Runner', 'Days with check-ins', 'Check-ins', 'Goal days', 'Last check-in'], rows.map(r => [`<button class="lnk" type="button" data-act="sel" data-code="${esc(r.e.code)}">${esc(r.e.code)}</button>`, esc(r.e.p.alias || ''), fmtN(r.on) + ' of ' + fmtN(days.length), fmtN(r.n), fmtN(r.goal), esc(r.e.last ? ago(r.e.last.t) : 'none yet')]), 2);
    return card('mx', 'Who checked in, day by day', sub,
      `<div class="chart-scroll">${chartBox('mx', 'A grid of participants by day, coloured by the number of check-ins. Open the table for the numbers.')}</div>
      <div class="chart-foot">${legendRamp('1', (GOAL + 2) + '+ check-ins')}<span>Dark from the daily goal of ${GOAL}</span><span class="legend-empty">None</span><span class="legend-out">Before joining</span></div>`,
      { span: true, tools, table });
  }
  function matrixSvg(w, rows, days, today) {
    const lw = 62, gap = 2, n = days.length;
    const cell = Math.max(9, Math.min(22, Math.floor((w - lw) / n) - gap)), step = cell + gap;
    const ch = Math.max(14, Math.min(cell, 18)), vstep = ch + gap, top = 22;
    const W = Math.max(w, lw + n * step), H = top + rows.length * vstep + 2;
    const lvl = c => c >= GOAL + 2 ? 5 : c >= GOAL ? 4 : Math.min(3, c);
    let s = svgOpen(W, H);
    const every = Math.max(1, Math.ceil(46 / step));
    days.forEach((d, i) => { if ((n - 1 - i) % every === 0) s += `<text class="${d === today ? 'ax-today' : 'ax'}" x="${(lw + i * step + cell / 2).toFixed(1)}" y="14" text-anchor="${i === n - 1 ? 'end' : 'middle'}">${d === today ? 'Today' : dnShort(d)}</text>`; });
    rows.forEach((r, ri) => {
      const y = top + ri * vstep, e = r.e, name = e.code + (e.p.alias ? ' · ' + e.p.alias : '');
      s += `<g class="mx-row"><circle cx="4" cy="${(y + ch / 2).toFixed(1)}" r="4" style="fill:${runner(e.p)}"/><text class="ax-link mx-lab" x="13" y="${(y + ch / 2 + 4).toFixed(1)}" data-act="sel" data-code="${esc(e.code)}">${esc(e.code)}</text>`;
      days.forEach((d, i) => {
        const c = e.days.get(d) || 0, x = lw + i * step;
        let cls, t;
        if (d < e.joinDn) { cls = 'hm-out'; t = tipAttr(name, dnLong(d) + ': before joining'); }
        else if (!c) { cls = 'hm-none'; t = tipAttr(name, dnLong(d) + ': no check-ins'); }
        else { cls = 'h-' + lvl(c); t = tipAttr(name, dnLong(d) + ': ' + plural(c, 'check-in'), c >= GOAL ? 'Daily goal reached' : ''); }
        s += `<rect class="hm-cell ${cls}" x="${x}" y="${y}" width="${cell}" height="${ch}" rx="${cell >= 14 ? 4 : 2}"${t}/>`;
      });
      s += '</g>';
    });
    return s + '</svg>';
  }
  /* weekday by hour: when people check in (mode n) or how they feel then (mode tsv) */
  function heatCells(ctx) {
    if (ctx.cells) return ctx.cells;
    const cells = []; for (let d = 0; d < 7; d++) { cells.push([]); for (let h = 0; h < 24; h++) cells[d].push({ n: 0, k: 0, sum: 0, homes: new Set() }); }
    ctx.V.forEach(x => { if (x.dow === null || x.hour === null) return; const c = cells[x.dow][x.hour]; c.n++; if (ctx.many) c.homes.add(x.code); if (x.tsv !== null) { c.k++; c.sum += x.tsv; } });
    return (ctx.cells = cells);
  }
  function heatCard(ctx, mode) {
    const cells = heatCells(ctx), isN = mode === 'n', id = isN ? 'hmn' : 'hmt', many = ctx.many;
    addChart(id, w => heatSvg(w, cells, mode, many));
    const bands = [];
    let total = 0;
    for (let b = 0; b < 8; b++) {
      let n = 0, k = 0, sum = 0;
      for (let d = 0; d < 7; d++) for (let h = b * 3; h < b * 3 + 3; h++) { n += cells[d][h].n; k += cells[d][h].k; sum += cells[d][h].sum; }
      total += n; bands.push({ b, n, k, m: k ? sum / k : null });
    }
    const nm = b => hhmm(b.b * 3, 0) + '–' + hhmm((b.b * 3 + 3) % 24, 0);
    let insight = '';
    if (isN && total >= 10) {
      const top = bands.reduce((a, b) => b.n > a.n ? b : a), low = bands.filter(b => b.b >= 2 && b.b <= 7).reduce((a, b) => b.n < a.n ? b : a);
      insight = `<p class="insight">${icon('sparkle')}<span>Busiest from <b>${nm(top)}</b> (${pct(top.n, total)} of check-ins); quietest daytime hours <b>${nm(low)}</b> (${pct(low.n, total)}).</span></p>`;
    } else if (!isN) {
      const ok = bands.filter(b => b.k >= 10);
      if (ok.length >= 2) {
        const lo = ok.reduce((a, b) => b.m < a.m ? b : a), hi = ok.reduce((a, b) => b.m > a.m ? b : a);
        if (hi.m - lo.m >= .3) insight = `<p class="insight">${icon('sparkle')}<span>Coolest from <b>${nm(lo)}</b> (mean ${signed(lo.m)}, ${fmtN(lo.k)} answers); warmest from <b>${nm(hi)}</b> (mean ${signed(hi.m)}, ${fmtN(hi.k)} answers).</span></p>`;
      }
    }
    const rows = [];
    for (let h = 0; h < 24; h++) rows.push([hhmm(h, 0), ...WD.map((_, d) => { const c = cells[d][h]; return isN ? (c.n ? fmtN(c.n) : '–') : (c.k ? signed(c.sum / c.k) + ' <span class="subtle">(' + c.k + ')</span>' : '–'); })]);
    const foot = isN ? `${legendRamp('Fewer', 'More check-ins')}<span class="legend-empty">None</span>` : `${legendThermal()}<span class="legend-na">Fewer than 3 answers</span><span class="legend-empty">No check-ins</span>`;
    const title = isN ? (many ? 'When people check in' : 'When they check in') : 'Sensation through the day';
    const sub = isN ? 'Check-ins by weekday and hour, UK time' : 'Mean thermal sensation by weekday and hour, UK time, shown as the nearest step';
    return card(id, title, sub, chartBox(id, (isN ? 'Check-ins' : 'Mean thermal sensation') + ' by weekday and hour. ' + (insight ? insight.replace(/<[^>]+>/g, '') : 'Open the table for the numbers.')) + `<div class="chart-foot">${foot}</div>${insight}`,
      { table: tbl(['Hour', ...WD], rows) });
  }
  let patSeq = 0;
  function heatSvg(w, cells, mode, many) {
    const isN = mode === 'n', lw = 36, gap = 2, cell = Math.max(8, Math.min(26, Math.floor((w - lw) / 24) - gap)), step = cell + gap;
    const ch = Math.max(cell, 20), vstep = ch + gap, H = 7 * vstep + 24, pid = 'hpHatch' + (++patSeq);
    let mx = 0; cells.forEach(r => r.forEach(c => { if (c.n > mx) mx = c.n; }));
    let s = svgOpen(Math.min(w, lw + 24 * step), H) + (isN ? '' : `<defs><pattern id="${pid}" width="5" height="5" patternUnits="userSpaceOnUse" patternTransform="rotate(45)"><rect class="hatch-a" width="5" height="5"/><line class="hatch-b" x1="1" y1="0" x2="1" y2="5" stroke-width="2"/></pattern></defs>`);
    for (let d = 0; d < 7; d++) {
      const y = d * vstep;
      s += `<text class="ax" x="0" y="${(y + ch / 2 + 4).toFixed(1)}">${WD[d]}</text>`;
      for (let h = 0; h < 24; h++) {
        const c = cells[d][h], x = lw + h * step, when = WD_LONG[d] + ' ' + hhmm(h, 0) + '–' + hhmm((h + 1) % 24, 0);
        const from = many && c.n ? ' from ' + plural(c.homes.size, 'home') : '';
        let fill, t;
        if (!c.n) { fill = 'class="hm-cell hm-none"'; t = tipAttr(when, 'No check-ins'); }
        else if (isN) { fill = `class="hm-cell h-${Math.max(1, Math.ceil(5 * c.n / mx))}"`; t = tipAttr(when, plural(c.n, 'check-in') + from, c.k ? 'Mean feeling ' + signed(c.sum / c.k) : ''); }
        else if (c.k < 3) { fill = `class="hm-cell hm-few" fill="url(#${pid})"`; t = tipAttr(when, plural(c.k, 'answer') + from + ', too few for a colour', c.k ? 'Mean ' + signed(c.sum / c.k) : ''); }
        else { const m = c.sum / c.k, sv = stepOf(m); fill = `class="hm-cell ${fcls(sv)}"`; t = tipAttr(when, 'Mean ' + signed(m) + ' · nearest ' + tsvWord(sv.v), plural(c.k, 'answer') + from); }
        s += `<rect ${fill} x="${x}" y="${y}" width="${cell}" height="${ch}" rx="${cell >= 14 ? 4 : 3}"${t}/>`;
      }
    }
    [0, 6, 12, 18].forEach(h => { s += `<text class="ax" x="${lw + h * step}" y="${7 * vstep + 15}">${hhmm(h, 0)}</text>`; });
    if (6 * step >= 44) s += `<text class="ax" x="${lw + 24 * step - gap}" y="${7 * vstep + 15}" text-anchor="end">24:00</text>`;     // room for it after 18:00
    return s + '</svg>';
  }
  /* reminders: the phones, and who is not getting any */
  function remindersCard() {
    const ents = st.entries.filter(e => e.p);
    if (!ents.length) return '';
    const now = Date.now();
    let on = 0, paused = 0, off = 0;
    const plat = new Map();
    st.D.phones.forEach(ph => {
      const pu = Date.parse(ph.paused_until);
      if (ph.enabled === false) off++; else if (isFinite(pu) && pu > now) paused++; else on++;
      const k = ph.user_agent || 'Not known'; plat.set(k, (plat.get(k) || 0) + 1);
    });
    const total = on + paused + off;
    const parts = [{ label: 'On', n: on, colour: 'var(--accent)', unit: 'phone' }, { label: 'Paused', n: paused, colour: 'var(--gold)', unit: 'phone' }, { label: 'Off', n: off, colour: 'var(--ink-4)', unit: 'phone' }];
    const noPhone = ents.filter(e => e.noPhone), offL = ents.filter(e => e.remOff), pausedL = ents.filter(e => e.paused);
    const chips = (list, words) => `<div class="picks">${list.map(e => `<button class="pill pick" type="button" data-act="sel" data-code="${esc(e.code)}"${tipAttr(e.code + (e.p.alias ? ' · ' + e.p.alias : ''), words(e))}><i class="rdot" style="background:${runner(e.p)}" aria-hidden="true"></i>${esc(e.code)}</button>`).join('')}</div>`;
    const body = (total ? `<div class="split">${splitRow('Phones with reminders', parts, total)}</div>
      <div class="sub-h">Kind of phone</div>${hbars([...plat.entries()].sort((a, b) => b[1] - a[1]).map(([k, n]) => ({ k, label: k, n })), total, { unit: 'phone', ofWords: 'phones' })}` : '<p class="fnote">No phone has turned reminders on yet.</p>') +
      (noPhone.length ? `<div class="sub-h">No phone with reminders (${fmtN(noPhone.length)})</div>${chips(noPhone, () => 'No phone registered for reminders')}` : '') +
      (offL.length ? `<div class="sub-h">Turned off (${fmtN(offL.length)})</div>${chips(offL, () => 'Reminders off on every phone')}` : '') +
      (pausedL.length ? `<div class="sub-h">Paused now (${fmtN(pausedL.length)})</div>${chips(pausedL, e => 'Paused until ' + fmtStamp(new Date(e.paused).toISOString()))}` : '');
    const tRows = ents.map(e => { const list = st.phonesBy.get(e.code) || []; return [`<button class="lnk" type="button" data-act="sel" data-code="${esc(e.code)}">${esc(e.code)}</button>`, fmtN(list.length), fmtN(list.filter(x => x.enabled !== false).length), esc(e.paused ? fmtStamp(new Date(e.paused).toISOString()) : '–'), esc(list.map(x => x.user_agent || '').filter(Boolean).join('; ') || '–')]; });
    return card('rem', 'Reminders and phones', `${plural(total, 'phone')} from ${plural(ents.length - noPhone.length, 'participant')} · the newest setting on each phone`, body,
      { table: tbl(['Participant', 'Phones', 'On', 'Paused until', 'Kind'], tRows, 1) });
  }

  /* ---------------------------------------------------------------- How people feel */
  function distCard(ctx) {
    const c = voteCounts(ctx.V), n = c.reduce((a, b) => a + b, 0), m = countsMean(c);
    addChart('dist', w => distSvg(w, c, n));
    const top = c.indexOf(Math.max(...c));
    return card('dist', ctx.many ? 'How people feel' : 'How they feel', `ASHRAE seven-point scale · ${plural(n, 'answer')}${m === null ? '' : ' · mean ' + signed(m)}`,
      chartBox('dist', n ? `Thermal sensation: most often ${tsvWord(top - 3)} (${pct(c[top], n)}). ` + SENSE.map((s, i) => tsvWord(s.v) + ' ' + pct(c[i], n)).join(', ') : 'No answers'),
      { table: tbl(['Answer', 'Check-ins', 'Share'], SENSE.map((s, i) => [`<span class="sdot ${s.cls}" aria-hidden="true"></span> ${s.sign} ${esc(tsvWord(s.v))}`, fmtN(c[i]), pct(c[i], n)])) });
  }
  function distSvg(w, c, n) {
    const H = 230, pt = 26, pb = 46, ph = H - pt - pb, slot = w / 7, bw = Math.min(34, slot * .56);
    const mx = Math.max(1, ...c);
    let s = svgOpen(w, H) + `<line class="bl" x1="0" x2="${w}" y1="${pt + ph + .5}" y2="${pt + ph + .5}"/>`;
    const words = slot >= 56;
    SENSE.forEach((sv, i) => {
      const k = c[i], h = k ? Math.max(3, k / mx * ph) : 0, x = i * slot + (slot - bw) / 2, y = pt + ph - h;
      s += `<g class="col"${tipAttr(sv.sign + ' ' + tsvWord(sv.v), plural(k, 'check-in') + ' · ' + pct(k, n))}><rect class="hit" x="${(i * slot).toFixed(1)}" y="0" width="${slot.toFixed(1)}" height="${H}"/>`;
      if (h) s += `<path class="${fcls(sv)}" d="${barPath(x, y, bw, h)}"/>`;
      if (k) s += `<text class="vlab" x="${(x + bw / 2).toFixed(1)}" y="${(y - 8).toFixed(1)}" text-anchor="middle">${pct(k, n)}</text>`;
      s += `<text class="ax-b" x="${(i * slot + slot / 2).toFixed(1)}" y="${pt + ph + 19}" text-anchor="middle">${sv.sign}</text>`;
      if (words || i === 0 || i === 3 || i === 6) s += `<text class="ax" x="${(i * slot + slot / 2).toFixed(1)}" y="${pt + ph + 35}" text-anchor="middle">${esc(words ? shortWord({ word: tsvWord(sv.v) }) : tsvWord(sv.v))}</text>`;
      s += '</g>';
    });
    return s + '</svg>';
  }
  function warmCard(ctx) {
    const { weekly, bins } = dayBins(ctx.sp), idx = binOf(bins, weekly), today = todayDn();
    bins.forEach(b => { b.c = null; });
    ctx.V.forEach(x => { if (x.tsv === null) return; const b = bins[idx(x.dn)]; if (!b) return; if (!b.c) b.c = [0, 0, 0, 0, 0, 0, 0]; b.c[x.tsv + 3]++; });
    addChart('warm', w => warmSvg(w, bins, today, weekly));
    const rows = bins.slice().reverse().filter(b => b.c).map(b => [esc(weekly ? 'Week of ' + dnFull(b.a) : dnLong(b.a) + ' ' + dnYear(b.a)), ...b.c.map(fmtN), signed(countsMean(b.c))]);
    return card('warm', 'Warm-up and cool-down by day', `Each column is one ${weekly ? 'week' : 'day'}: warm answers stack up, cool answers stack down, neutral sits on the line`,
      chartBox('warm', 'Stacked answers per day, warm above and cool below the neutral line. Open the table for the numbers.') + `<div class="chart-foot">${legendSteps()}</div>`,
      { span: true, table: tbl([weekly ? 'Week' : 'Day', ...SENSE.map(s => s.sign), 'Mean'], rows) });
  }
  function warmSvg(w, bins, today, weekly) {
    const H = 280, pl = 44, pr = 6, pt = 30, pb = 34, pw = w - pl - pr, ph = H - pt - pb, mid = pt + ph / 2;
    let mx = 1;
    bins.forEach(b => { const c = b.c; if (!c) return; const half = c[3] / 2; mx = Math.max(mx, half + c[4] + c[5] + c[6], half + c[0] + c[1] + c[2]); });
    const tk = ticks(mx, 3), top = tk[tk.length - 1], k = (ph / 2) / top;
    const slot = pw / bins.length, bw = Math.max(2, Math.min(22, slot * .66)), gap = bw >= 6 ? 2 : 1;
    let s = svgOpen(w, H);
    tk.forEach(v => { if (!v) return; [mid - v * k, mid + v * k].forEach(y => { s += `<line class="gl" x1="${pl}" x2="${w - pr}" y1="${y.toFixed(1)}" y2="${y.toFixed(1)}"/><text class="ax" x="${pl - 8}" y="${(y + 4).toFixed(1)}" text-anchor="end">${fmtN(v)}</text>`; }); });
    s += `<text class="ax-b" x="0" y="12">▲ Warmer</text><text class="ax-b" x="0" y="${H - 2}">▼ Cooler</text>`;
    const every = Math.max(1, Math.ceil(64 / slot));
    bins.forEach((b, i) => {
      const c = b.c, x = pl + i * slot + (slot - bw) / 2, isT = b.a <= today && b.b >= today;
      if (c) {
        const n = c.reduce((a, q) => a + q, 0), warm = c[4] + c[5] + c[6], cool = c[0] + c[1] + c[2];
        const t = tipAttr((weekly ? 'Week of ' + dnShort(b.a) : dnLong(b.a)) + ' · ' + plural(n, 'answer'), 'Warm side ' + warm + (warm ? ' (+3: ' + c[6] + ', +2: ' + c[5] + ', +1: ' + c[4] + ')' : ''), 'Neutral ' + c[3], 'Cool side ' + cool + (cool ? ' (−1: ' + c[2] + ', −2: ' + c[1] + ', −3: ' + c[0] + ')' : ''), 'Mean ' + signed(countsMean(c)) + (isT ? ' · today is still going' : ''));
        s += `<g class="stack-col"${t}><rect class="hit" x="${(pl + i * slot).toFixed(1)}" y="${pt}" width="${slot.toFixed(1)}" height="${ph}"/>`;
        const segs = [], half = c[3] / 2 * k;
        if (c[3]) segs.push({ y0: mid - half, y1: mid + half, cls: fcls(SENSE[3]), end: '' });
        let y = mid - half; const lastW = c[6] ? 6 : c[5] ? 5 : 4;
        for (let j = 4; j <= 6; j++) if (c[j]) { const h = c[j] * k; segs.push({ y0: y - h, y1: y, cls: fcls(SENSE[j]), end: j === lastW ? 'up' : '' }); y -= h; }
        y = mid + half; const lastC = c[0] ? 0 : c[1] ? 1 : 2;
        for (let j = 2; j >= 0; j--) if (c[j]) { const h = c[j] * k; segs.push({ y0: y, y1: y + h, cls: fcls(SENSE[j]), end: j === lastC ? 'down' : '' }); y += h; }
        segs.forEach(g => {
          let y0 = g.y0 + gap / 2, y1 = g.y1 - gap / 2;
          if (y1 - y0 < 1) { y0 = g.y0; y1 = g.y1; }
          s += g.end ? `<path class="seg-mark ${g.cls}" d="${barPath(x, y0, bw, y1 - y0, Math.min(4, bw / 2), g.end === 'up')}"/>` : `<rect class="seg-mark ${g.cls}" x="${x.toFixed(1)}" y="${y0.toFixed(1)}" width="${bw.toFixed(1)}" height="${Math.max(.5, y1 - y0).toFixed(1)}"/>`;
        });
        s += '</g>';
      }
      if ((bins.length - 1 - i) % every === 0) s += `<text class="${isT ? 'ax-today' : 'ax'}" x="${(pl + i * slot + slot / 2).toFixed(1)}" y="${H - 17}" text-anchor="${i === bins.length - 1 ? 'end' : 'middle'}">${isT && !weekly ? 'Today' : dnShort(b.a)}</text>`;
    });
    s += `<line class="bl-0" x1="${pl}" x2="${w - pr}" y1="${mid}" y2="${mid}"/>`;
    return s + '</svg>';
  }
  const ACC_OF = { acceptable: 'acceptable', unacceptable: 'unacceptable', clearly_acc: 'acceptable', just_acc: 'acceptable', just_unacc: 'unacceptable', clearly_unacc: 'unacceptable' };
  function prefCard(ctx) {
    const P = { much_cooler: 0, cooler: 0, same: 0, warmer: 0, much_warmer: 0 }, A = { acceptable: 0, unacceptable: 0 };
    let nP = 0, nA = 0, old = 0;
    const by = SENSE.map(() => ({ n: 0, p: { much_cooler: 0, cooler: 0, same: 0, warmer: 0, much_warmer: 0 }, nP: 0, nA: 0, un: 0 }));
    ctx.V.forEach(x => {
      const g = x.tsv !== null ? by[x.tsv + 3] : null;
      if (g) g.n++;
      if (Object.prototype.hasOwnProperty.call(P, x.r.preference)) { P[x.r.preference]++; nP++; if (g) { g.p[x.r.preference]++; g.nP++; } }
      const a = ACC_OF[x.r.acceptability];
      if (a) { A[a]++; nA++; if (a !== x.r.acceptability) old++; if (g) { g.nA++; if (a === 'unacceptable') g.un++; } }
    });
    const PREF_COL = { much_cooler: 'var(--s-3)', cooler: 'var(--s-2)', same: 'var(--s0)', warmer: 'var(--s2)', much_warmer: 'var(--s3)' };
    const pref = Object.keys(P).map(k => ({ k, label: L.preference[k], n: P[k], colour: PREF_COL[k] })).filter(x => x.n || !x.k.startsWith('much_'));
    const acc = [{ k: 'acceptable', label: 'Acceptable', n: A.acceptable, colour: 'var(--accent)' }, { k: 'unacceptable', label: 'Not acceptable', n: A.unacceptable, colour: 'var(--crit)' }];
    // how acceptability and preference move with sensation (in the table view)
    const bySense = SENSE.map((s, i) => { const g = by[i]; return [`<span class="sdot ${s.cls}" aria-hidden="true"></span> ${s.sign} ${esc(tsvWord(s.v))}`, fmtN(g.n), ...Object.keys(P).map(k => pct(g.p[k], g.nP)), pct(g.un, g.nA)]; });
    let insight = '';
    const cold = by[0].nA + by[1].nA, coldUn = by[0].un + by[1].un;
    if (cold >= 10) insight = `<p class="insight">${icon('sparkle')}<span>When people feel cool or cold, <b>${pct(coldUn, cold)}</b> say the conditions are not acceptable (${fmtN(cold)} answers).</span></p>`;
    const body = nP || nA ? `<div class="split">${nP ? splitRow('Would like to be', pref, nP) : ''}${nA ? splitRow('Conditions are', acc, nA, old ? plural(old, 'older four-point answer') + ' grouped in' : '') : ''}</div>${insight}` : '<p class="fnote">No answers yet.</p>';
    return card('pref', 'Preference and acceptability', 'Share of check-ins · the table shows both by thermal sensation', body,
      { table: tbl(['Sensation', 'Check-ins', ...Object.keys(P).map(k => L.preference[k]), 'Not acceptable'], bySense) });
  }
  const WALL_COL = { cold: 'var(--s-2)', cool: 'var(--s-1)', neutral: 'var(--s0)', warm: 'var(--s1)', hot: 'var(--s2)', no_reach: 'var(--ink-4)' };
  function wallCard(ctx) {
    const asked = answered(ctx.V, 'wall');
    const g = new Map();
    asked.forEach(x => { const k = String(x.r.wall); let a = g.get(k); if (!a) g.set(k, a = []); a.push(x); });
    const list = countBy(asked, 'wall', 'wall', false, true).map(x => Object.assign(x, { colour: WALL_COL[x.k], tip: 'Mean feeling ' + signed(meanTsv(g.get(x.k) || [])) }));
    const reach = asked.filter(x => x.r.wall !== 'no_reach').length;
    const body = asked.length ? hbars(list, asked.length) + `<p class="fnote">${plural(reach, 'touch')} of a wall · ${pct(asked.filter(x => x.r.wall === 'cold' || x.r.wall === 'cool').length, reach)} felt cold or cool${ctx.V.length - asked.length ? ' · ' + plural(ctx.V.length - asked.length, 'older check-in') + ' did not ask' : ''}</p>`
      : '<p class="fnote">No wall answers in this view (asked from version 1.0).</p>';
    return card('wall', 'Nearest outside wall, by touch', `${plural(asked.length, 'answer')} · back of the hand on the wall`, body,
      { table: tbl(['Wall feels', 'Check-ins', 'Share', 'Mean sensation'], list.map(x => [esc(x.label), fmtN(x.n), pct(x.n, asked.length), signed(meanTsv(g.get(x.k) || []))])) });
  }

  /* ---------------------------------------------------------------- Heating and clothing */
  function heatingCard(ctx) {
    const asked = answered(ctx.V, 'heating_on');
    const on = asked.filter(x => x.r.heating_on === 'on'), off = asked.filter(x => x.r.heating_on === 'off'), un = asked.filter(x => x.r.heating_on === 'unsure');
    const parts = [{ label: 'On', n: on.length, colour: 'var(--s2)' }, { label: 'Off', n: off.length, colour: 'var(--s-2)' }, { label: 'Not sure', n: un.length, colour: 'var(--ink-4)' }];
    const src = countBy(on, 'heating_src', 'heating_src', true);
    const dur = countBy(on, 'heating_for', 'heating_for', false, true);
    const mOn = meanTsv(on), mOff = meanTsv(off);
    const notAsked = ctx.V.length - asked.length;
    const body = asked.length ? `<div class="split">${splitRow('Heating', parts, asked.length)}</div>
      <p class="fnote">Mean feeling with the heating on <b>${signed(mOn)}</b> (${fmtN(on.length)}) · off <b>${signed(mOff)}</b> (${fmtN(off.length)})${notAsked ? ' · ' + plural(notAsked, 'older check-in') + ' did not ask' : ''}</p>
      <div class="sub-h">Heating in use, when on</div>${hbars(src, on.length, { ofWords: 'check-ins with the heating on', empty: 'No heating on yet.' })}
      <div class="sub-h">On for</div>${hbars(dur, on.length, { ofWords: 'check-ins with the heating on', empty: 'No heating on yet.' })}`
      : `<p class="fnote">No check-in in this view answered the heating question (it is asked from version 1.0).</p>`;
    const rows = [...parts.map(x => ['Heating ' + esc(x.label.toLowerCase()), fmtN(x.n), pct(x.n, asked.length)]), ...src.map(x => ['In use: ' + esc(x.label), fmtN(x.n), pct(x.n, on.length)]), ...dur.map(x => ['On for: ' + esc(x.label), fmtN(x.n), pct(x.n, on.length)])];
    return card('heat', 'Heating', `${plural(asked.length, 'answer')} · several heaters can be on at once`, body, { table: tbl(['Answer', 'Check-ins', 'Share'], rows) });
  }
  const jit = (s, k) => { let h = 2166136261; s = String(s) + k; for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); } return ((h >>> 0) % 1000) / 1000 - 0.5; };
  function statCard(ctx) {
    if (!anyStat()) return '';              // the question is no longer asked: no chart without any reading
    const pts = ctx.V.filter(x => x.tsv !== null && num(x.r.stat_temp_c) !== null).map(x => ({ x, t: num(x.r.stat_temp_c) }));
    const homes = new Set(pts.map(p => p.x.code)).size;
    let r = null;
    if (pts.length >= 5) {
      const mt = mean(pts.map(p => p.t)), mv = mean(pts.map(p => p.x.tsv));
      let sxy = 0, sxx = 0, syy = 0; pts.forEach(p => { sxy += (p.t - mt) * (p.x.tsv - mv); sxx += (p.t - mt) ** 2; syy += (p.x.tsv - mv) ** 2; });
      r = sxx && syy ? sxy / Math.sqrt(sxx * syy) : null;
    }
    const bins = new Map(); pts.forEach(p => { const b = Math.round(p.t); if (!bins.has(b)) bins.set(b, []); bins.get(b).push(p.x.tsv); });
    const binRows = [...bins.entries()].sort((a, b) => a[0] - b[0]);
    addChart('stat', w => statSvg(w, pts, binRows, ctx.many));
    const sub = (pts.length ? `${plural(pts.length, 'reading')}${ctx.many ? ' from ' + plural(homes, 'home') : ''}${r === null ? '' : ' · correlation r = ' + r.toFixed(2)}` : 'No readings in this view') + ' · no longer asked';
    const body = pts.length ? chartBox('stat', 'Thermostat room temperature against thermal sensation, ' + (pts.length > 600 ? 'one dot for each half degree and answer, larger for more readings' : 'one dot per check-in') + '. Open the table for the means.') + `<div class="chart-foot"><span class="legend-line">Mean sensation per °C (3 or more readings)</span></div><p class="fnote">Asked only in homes whose thermostat shows the room temperature; “I can’t see it” is left out.</p>`
      : `<p class="fnote">No thermostat readings in this view. Version 1.0 asked for the reading when the home profile said the thermostat shows the room temperature; the question is no longer asked.</p>`;
    return card('stat', 'Thermostat reading and how people feel', esc(sub), body,
      { table: tbl(['Thermostat shows', 'Readings', 'Mean sensation'], binRows.map(([b, a]) => [esc((b - 0.5) + '–' + (b + 0.4) + ' °C'), fmtN(a.length), signed(mean(a))])) });
  }
  function statSvg(w, pts, binRows, many) {
    const H = 260, words = w >= 440, pl = words ? 96 : 34, pr = 10, pt = 10, pb = 30, pw = w - pl - pr, ph = H - pt - pb;
    let lo = Infinity, hi = -Infinity; pts.forEach(p => { lo = Math.min(lo, Math.floor(p.t)); hi = Math.max(hi, Math.ceil(p.t)); });
    lo -= 1; hi += 1;
    if (hi - lo < 6) { const c = (hi + lo) / 2; lo = Math.floor(c - 3); hi = lo + 6; }
    lo = Math.max(5, lo); hi = Math.min(35, hi);
    const X = t => pl + (t - lo) / (hi - lo) * pw, Y = v => pt + (3 - v) / 6 * ph;
    let s = svgOpen(w, H);
    for (let v = 3; v >= -3; v--) { const y = Y(v).toFixed(1); s += `<line class="${v === 0 ? 'bl' : 'gl'}" x1="${pl}" x2="${w - pr}" y1="${y}" y2="${y}"/><text class="ax" x="${pl - 8}" y="${(+y + 4).toFixed(1)}" text-anchor="end">${esc(signed(v) + (words ? ' ' + tsvWord(v) : ''))}</text>`; }
    const stepT = (hi - lo) > 14 ? 2 : 1;
    for (let t = Math.ceil(lo); t <= hi; t += stepT) s += `<line class="gl" x1="${X(t).toFixed(1)}" x2="${X(t).toFixed(1)}" y1="${pt + ph}" y2="${pt + ph + 4}"/><text class="ax" x="${X(t).toFixed(1)}" y="${H - 10}" text-anchor="middle">${t}°</text>`;
    if (pts.length > 600) {
      const cells = new Map();
      pts.forEach(p => { const t = Math.round(p.t * 2) / 2, k = t + '|' + p.x.tsv; const c = cells.get(k); if (c) c.n++; else cells.set(k, { t, v: p.x.tsv, n: 1 }); });
      let mx = 1; cells.forEach(c => { if (c.n > mx) mx = c.n; });
      const rMax = Math.max(3, Math.min(9, pw / (hi - lo) / 4.5));
      cells.forEach(c => { s += `<circle class="vote-dot ${fcls(senseOf(c.v))}" cx="${X(c.t).toFixed(1)}" cy="${Y(c.v).toFixed(1)}" r="${(1.5 + (rMax - 1.5) * Math.sqrt(c.n / mx)).toFixed(1)}"${tipAttr(c.t.toFixed(1) + ' °C · ' + signed(c.v) + ' ' + tsvWord(c.v), plural(c.n, 'reading'))}/>`; });
    } else {
    const r = pts.length > 400 ? 3 : 4;
    pts.forEach(p => {
      const cx = X(p.t + jit(p.x.r.client_id || p.x.t, 'x') * 0.3), cy = Y(p.x.tsv + jit(p.x.r.client_id || p.x.t, 'y') * 0.5);
      s += `<circle class="vote-dot ${fcls(senseOf(p.x.tsv))}" cx="${cx.toFixed(1)}" cy="${cy.toFixed(1)}" r="${r}"${tipAttr(p.t.toFixed(1) + ' °C · ' + signed(p.x.tsv) + ' ' + tsvWord(p.x.tsv), (many ? p.x.code + ' · ' : '') + dnLong(p.x.dn) + ' ' + hhmm(p.x.hour, p.x.min), lab('room', p.x.r.room))}/>`;
    });
    }
    const line = binRows.filter(([, a]) => a.length >= 3).map(([b, a]) => [X(b), Y(mean(a)), b, a]);
    if (line.length > 1) s += `<path class="mean-line" d="M${line.map(q => q[0].toFixed(1) + ',' + q[1].toFixed(1)).join('L')}"/>`;
    line.forEach(q => { s += `<circle class="mean-dot" cx="${q[0].toFixed(1)}" cy="${q[1].toFixed(1)}" r="4"${tipAttr('About ' + q[2] + ' °C', 'Mean ' + signed(mean(q[3])) + ' from ' + plural(q[3].length, 'reading'))}/>`; });
    return s + '</svg>';
  }
  function cloCard(ctx) {
    const days = dayDomain(ctx.sp);
    const by = new Map(), all = [];
    ctx.V.forEach(x => { const c = num(x.r.clo); if (c === null) return; all.push(c); let a = by.get(x.dn); if (!a) by.set(x.dn, a = []); a.push(c); });
    const stats = days.filter(d => by.has(d)).map(d => { const a = by.get(d); let lo = Infinity, hi = -Infinity; a.forEach(v => { if (v < lo) lo = v; if (v > hi) hi = v; }); return { d, n: a.length, m: mean(a), lo, hi }; });
    const g = countBy(ctx.V, 'garments', 'garments', true);
    addChart('clo', w => cloSvg(w, days, stats));
    const body = stats.length ? chartBox('clo', 'Mean clothing insulation per day, with the range of the day shaded. Open the table for the numbers.') + `<div class="chart-foot"><span class="legend-line">Daily mean</span><span class="legend-band">Lowest to highest that day</span></div>
      <div class="sub-h">What people wore</div>${hbars(g.slice(0, 15), ctx.V.length, { ofWords: 'check-ins' })}`
      : '<p class="fnote">No clothing answers in this view.</p>';
    return card('clo', 'Clothing insulation over time', all.length ? `Mean ${mean(all).toFixed(2)} clo · median ${median(all).toFixed(2)} · blankets and duvets included` : 'No answers yet', body,
      { span: true, table: tbl(['Day', 'Check-ins', 'Mean clo', 'Lowest', 'Highest'], stats.slice().reverse().map(o => [esc(dnLong(o.d) + ' ' + dnYear(o.d)), fmtN(o.n), o.m.toFixed(2), o.lo.toFixed(2), o.hi.toFixed(2)])) });
  }
  function cloSvg(w, days, stats) {
    const H = 220, pl = 40, pr = 10, pt = 10, pb = 28, pw = w - pl - pr, ph = H - pt - pb;
    let top = 1.5; stats.forEach(o => { top = Math.max(top, o.hi); });
    top = Math.ceil(top * 2) / 2;
    const n = days.length, d0 = days[0], slot = pw / Math.max(1, n);
    const X = d => pl + (d - d0 + 0.5) * slot, Y = v => pt + ph - v / top * ph;
    let s = svgOpen(w, H);
    ticks(top, 4).forEach(v => { if (v > top + 1e-9) return; const y = Y(v).toFixed(1); s += `<line class="${v ? 'gl' : 'bl'}" x1="${pl}" x2="${w - pr}" y1="${y}" y2="${y}"/><text class="ax" x="${pl - 6}" y="${(+y + 4).toFixed(1)}" text-anchor="end">${v.toFixed(v % 1 ? 1 : 0)}</text>`; });
    stats.forEach(o => { const y1 = Y(o.hi), y0 = Y(o.lo); s += `<rect class="band" x="${(X(o.d) - Math.min(8, slot * .35)).toFixed(1)}" y="${y1.toFixed(1)}" width="${(Math.min(16, slot * .7)).toFixed(1)}" height="${Math.max(1, y0 - y1).toFixed(1)}" rx="2"/>`; });
    if (stats.length > 1) s += `<path class="mean-line" d="M${stats.map(o => X(o.d).toFixed(1) + ',' + Y(o.m).toFixed(1)).join('L')}"/>`;
    stats.forEach(o => { s += `<circle class="mean-dot" cx="${X(o.d).toFixed(1)}" cy="${Y(o.m).toFixed(1)}" r="3.5"/><rect class="hit" x="${(X(o.d) - slot / 2).toFixed(1)}" y="${pt}" width="${Math.max(6, slot).toFixed(1)}" height="${ph}"${tipAttr(dnLong(o.d), 'Mean ' + o.m.toFixed(2) + ' clo · ' + plural(o.n, 'check-in'), 'From ' + o.lo.toFixed(2) + ' to ' + o.hi.toFixed(2))}/>`; });
    const every = Math.max(1, Math.ceil(70 / slot));
    days.forEach((d, i) => { if ((n - 1 - i) % every === 0) s += `<text class="ax" x="${X(d).toFixed(1)}" y="${H - 8}" text-anchor="${i === n - 1 ? 'end' : 'middle'}">${esc(dnShort(d))}</text>`; });
    return s + '</svg>';
  }

  /* ---------------------------------------------------------------- Rooms and actions */
  function whereCard(ctx) {
    const rooms = countBy(ctx.V, 'room', 'room', false, true), acts = countBy(ctx.V, 'activity', 'activity', false, true);
    const air = countBy(ctx.V, 'air', 'air', false, true), sun = countBy(ctx.V, 'sun', 'sun', false, true);
    const n = ctx.V.length;
    return card('where', 'Rooms, activity, air and sun', 'Share of check-ins', `<div class="sub-h">Room</div>${hbars(rooms, n)}<div class="sub-h">Last 15 minutes</div>${hbars(acts, n)}<div class="sub-h">Air movement</div>${hbars(air, n)}<div class="sub-h">Sun</div>${hbars(sun, n)}`,
      { table: tbl(['Answer', 'Check-ins', 'Share'], [...rooms.map(x => ['Room: ' + esc(x.label), fmtN(x.n), pct(x.n, n)]), ...acts.map(x => ['Activity: ' + esc(x.label), fmtN(x.n), pct(x.n, n)]), ...air.map(x => ['Air: ' + esc(x.label), fmtN(x.n), pct(x.n, n)]), ...sun.map(x => ['Sun: ' + esc(x.label), fmtN(x.n), pct(x.n, n)])]) });
  }
  function actionsCard(ctx) {
    const n = ctx.V.length;
    const acts = countBy(ctx.V, 'actions', 'actions', true).filter(x => x.k !== 'none'), notes = countBy(ctx.V, 'notes', 'notes', true).filter(x => x.k !== 'none');
    const noneA = ctx.V.filter(x => Array.isArray(x.r.actions) && !x.r.actions.filter(a => a !== 'none').length).length;
    return card('acts', 'What people did and noticed', 'In the 30 minutes before a check-in · several answers allowed', `<div class="sub-h">Did</div>${hbars(acts, n, { ofWords: 'check-ins', empty: 'Nothing recorded.' })}<p class="fnote">${pct(noneA, n)} of check-ins: none of these</p><div class="sub-h">Had or felt</div>${hbars(notes, n, { ofWords: 'check-ins', empty: 'Nothing recorded.' })}`,
      { table: tbl(['Answer', 'Check-ins', 'Share'], [...acts.map(x => ['Did: ' + esc(x.label), fmtN(x.n), pct(x.n, n)]), ...notes.map(x => ['Had or felt: ' + esc(x.label), fmtN(x.n), pct(x.n, n)])]) });
  }

  /* ---------------------------------------------------------------- Bay Race points */
  function pointsCard() {
    const key = st.pp, rows = pointsRows(key), target = targetOf(key);
    const pb = (k, label) => `<button class="seg-btn" type="button" data-act="pp" data-v="${k}" data-fk="pp-${k}" aria-pressed="${st.pp === k}">${label}</button>`;
    const tools = `<div class="seg seg-on-white" role="group" aria-label="Points period">${pb('week', 'This week')}${pb('month', 'This month')}${pb('all', 'All time')}</div>`;
    const sub = esc(periodWords(key)) + (target ? ' · target ' + fmtN(target) + ' points (the daily goal every day and the full-week bonus)' : '');
    let body;
    if (!rows.length) body = '<p class="fnote">Nobody has joined yet.</p>';
    else {
      body = `<div class="chart-table" style="max-height:480px" tabindex="0" role="region" aria-label="Points table"><table class="data-table ptable"><thead><tr><th scope="col">Rank</th><th scope="col">Participant</th><th scope="col">Runner</th><th scope="col">Language</th><th scope="col" class="n">Check-ins</th><th scope="col" class="n">Counted</th><th scope="col" class="n">Goal days</th><th scope="col" class="n">Full weeks</th><th scope="col" class="n">Points</th>${target ? '<th scope="col" class="n">Of target</th>' : ''}</tr></thead><tbody>
        ${rows.map(r => { const p = person(r.code); const ratio = target ? Math.min(1, r.points / target) : 0;
          return `<tr><td class="rank">${r.points && r.rank <= 3 ? `<span class="medal m${r.rank}" aria-label="${ordinal(r.rank)}">${r.rank}</span>` : esc(ordinal(r.rank))}</td><td><button class="lnk" type="button" data-act="sel" data-code="${esc(r.code)}">${esc(r.code)}</button></td><td><i class="rdot" style="background:${runner(p)}" aria-hidden="true"></i> ${esc(r.alias || (p && p.alias) || '–')}</td><td>${esc(langWord(p && p.lang))}</td><td class="n">${fmtN(num(r.checkins) || 0)}</td><td class="n">${fmtN(num(r.counted) || 0)}</td><td class="n">${fmtN(num(r.goal_days) || 0)}</td><td class="n">${fmtN(num(r.full_weeks) || 0)}</td><td class="n"><b>${fmtN(r.points)}</b></td>${target ? `<td><div class="prog"${tipAttr(pct(r.points, target) + ' of ' + fmtN(target))}>${meter(ratio)}<small>${pct(r.points, target)}</small></div></td>` : ''}</tr>`; }).join('')}
        </tbody></table></div>
        <p class="fnote">${PTS.checkin} points a counted check-in (at least ${Number(cfg.checkinGapMin) || 45} minutes after the one before, up to ${PTS.dailyCap} a day), +${PTS.goalDay} for each day with ${GOAL} or more (a goal day), +${PTS.fullWeek} for a Monday–Sunday week of goal days, counted in the period that holds its Sunday. Every participant is in the race; participants see runner names only, never participant IDs.</p>`;
    }
    return card('pts', 'Points and the Bay Race', sub, body, { span: true, tools });
  }

  /* ---------------------------------------------------------------- Homes */
  const ageBand = by => { const y = num(by); if (y === null) return null; const a = new Date().getFullYear() - y; return a < 18 ? null : a < 25 ? 'a18' : a < 35 ? 'a25' : a < 45 ? 'a35' : a < 55 ? 'a45' : a < 65 ? 'a55' : a < 75 ? 'a65' : 'a75'; };
  const areaBand = v => v < 50 ? 'lt50' : v < 80 ? 'a50' : v < 110 ? 'a80' : v < 150 ? 'a110' : 'a150';
  const setBand = v => { const r = Math.round(v); return r <= 17 ? 'le17' : r >= 24 ? 'ge24' : String(r); };
  // [key, title, kind]: kind p = participant column, multi = several answers, area / setp = binned numbers
  const HOME_GROUPS = [
    ['The people', [['gender', 'Sex (gender until 1.4)', 'p'], ['gender_identity', 'Gender (from 1.6.2)'], ['feel_cold', 'Feels the cold'], ['feel_warm', 'Feels too warm'], ['sensitivity', 'Thermal sensitivity (from the two above since 1.3)', 'p'], ['age', 'Age (a range from 1.6)', 'age'], ['height_band', 'Height (a range, 1.6)', 'p'], ['weight_band', 'Weight (a range, 1.6)', 'p'], ['lang', 'App language', 'p']]],
    ['Area and home', [['postcode_area', 'Postcode area', 'free'], ['main_road', 'On or near a main road'], ['home_type', 'Home type'], ['flat_position', 'Flat position (flats only)'], ['tenure', 'Tenure']]],
    ['Age and size', [['year_built', 'Year built'], ['floors', 'Floors'], ['bedrooms', 'Bedrooms'], ['floor_area_m2', 'Floor area', 'area'], ['epc', 'EPC rating']]],
    ['Who lives here', [['adults', 'Adults'], ['children', 'Children'], ['pets', 'Pets'], ['bedroom_share', 'Sharing the bedroom'], ['changes', 'Expects changes during the study'],
      ['pet_door', 'Opens an outside door for pets'], ['drying', 'Dries clothes indoors'], ['tariff', 'Energy tariff']]],
    ['Heating', [['main_heating', 'Heating (several from 1.5)', 'multi'], ['heating_pattern', 'How the heating is used'], ['heating_times', 'Heating times'], ['control_warmth', 'Control over warmth (1–5)'], ['other_heaters', 'Other ways to keep warm', 'multi'], ['payment', 'How the heating is paid for']]],
    ['Heating controls', [['controls', 'Controls', 'multi'], ['stat_display', 'Thermostat screen'], ['setpoint_c', 'Usual thermostat setting', 'setp'], ['bedroom_trv', 'Dial on the bedroom radiator']]],
    ['Walls, roof and windows', [['wall_insulation', 'Wall insulation', 'multi'], ['loft', 'Loft'], ['glazing', 'Glazing'], ['windows_open', 'Windows that open'], ['damp', 'Damp or mould in the last year', 'multi']]],
    ['Windows and fresh air', [['window_short', 'Opens a window for a few minutes'], ['window_long', 'Opens a window for an hour or more'], ['window_night', 'Window open overnight in the bedroom'],
      ['window_putoff', 'Put off opening windows by', 'multi'], ['vent_kitchen', 'Kitchen extractor fan'], ['vent_bathroom', 'Bathroom extractor fan'], ['vent_trickle', 'Trickle vents'], ['vent_whole_house', 'Whole-house ventilation'], ['control_air', 'Control over fresh air (1–5)']]],
    ['Keeping cool', [['overheat', 'Home gets uncomfortably warm'], ['cool_down', 'Cools down by', 'multi']]],
    ['The bedroom', [['bedroom_facing', 'Bedroom window faces'], ['bedroom_side', 'Bedroom side of the home']]]
  ];
  function tallyHome(list, key, kind) {
    const m = new Map(), add = k => m.set(k, (m.get(k) || 0) + 1);
    let med = null;
    const vals = [];
    list.forEach(p => {
      const h = homeOf(p) || {};
      if (kind === 'p') { const v = p[key]; if (v === null || v === undefined || v === '') add(NOT_ANSWERED); else add(String(v)); return; }
      if (kind === 'age') { const b = p.age_band ? lab('age_band', p.age_band) : ageBand(p.birth_year); add(b || NOT_ANSWERED); return; }
      if (!Object.prototype.hasOwnProperty.call(h, key)) { if (notAsked(key, h)) return; if (RETIRED.has(key)) return; add(NOT_ANSWERED); return; }
      const v = h[key];
      if (kind === 'multi') { const a = [...new Set(listOf(v))]; if (!a.length) add(NOT_ANSWERED); a.forEach(x => add(String(x))); return; }
      if (kind === 'area' || kind === 'setp') { const n = num(v); if (n === null) { add(NOT_SURE); return; } vals.push(n); add(kind === 'area' ? areaBand(n) : setBand(n)); return; }
      if (v === null || v === undefined || v === '') { if ((notAsked(key, h)) || RETIRED.has(key)) return; add(NOT_ANSWERED); return; }
      add(String(v));   // 0 counts (bedroom_share 0 = "Just me")
    });
    if (vals.length) med = median(vals);
    const group = kind === 'area' ? 'floor_area' : kind === 'setp' ? 'setpoint' : key;
    let out = [...m.entries()].map(([k, n]) => ({ k, n, label: lab(group, k) }));
    const order = L[group] ? Object.keys(L[group]) : null;
    const rank = k => k === NOT_SURE ? 1e4 : k === NOT_ANSWERED ? 1e5 : order ? (order.indexOf(k) + 1 || 999) : 0;
    out.sort((a, b) => rank(a.k) - rank(b.k) || (order ? 0 : b.n - a.n));
    return { out, med, nVals: vals.length };
  }
  function homesCard() {
    const list = st.people;
    const withHome = list.filter(p => homeOf(p) && Object.keys(homeOf(p)).length).length;
    const sub = `${plural(list.length, 'participant')} · ${fmtN(withHome)} with a home profile · shares are of participants; where several answers are allowed they add up to more than 100%`;
    if (!list.length) return card('homes', 'Home profiles', esc(sub), '<p class="fnote">Nobody has joined yet.</p>', { span: true });
    const tRows = [];
    const groups = HOME_GROUPS.map(([gt, keys]) => {
      let qs = 0;
      const blocks = keys.map(([key, title, kind]) => {
        if (RETIRED.has(key) && !list.some(p => answeredHome(p, key))) return '';      // no longer asked, and nobody answered it
        if (RETIRED.has(key)) title += RETIRED_NOTE;
        const t = tallyHome(list, key, kind);
        const of = key === 'flat_position' || RETIRED.has(key) ? t.out.reduce((s, x) => s + x.n, 0) : list.length;
        t.out.forEach(x => tRows.push([esc(gt), esc(title), esc(x.label), fmtN(x.n), pct(x.n, of)]));
        qs++;
        const unit = kind === 'p' || kind === 'age' ? 'person' : 'home', art = hasArt(key);
        let mx = 1; t.out.forEach(x => { if (x.n > mx) mx = x.n; });
        const rows = t.out.map(x => { const na = x.k === NOT_ANSWERED || x.k === NOT_SURE;
          return `<div class="hb-row${art ? '' : ' no-art'}${na ? ' is-na' : ''}"${tipAttr(title + ': ' + x.label, plural(x.n, unit, unit === 'person' ? 'people' : 'homes') + ' · ' + pct(x.n, of))}>${art ? artOf(key, x.k) : ''}<span class="lb">${esc(x.label)}</span><span class="vv">${fmtN(x.n)}<small>${pct(x.n, of)}</small></span><span class="bt"><i style="width:${(100 * x.n / mx).toFixed(1)}%"></i></span></div>`; }).join('');
        const medTxt = t.med !== null ? `<p class="hp-med">Median ${kind === 'area' ? fmtN(Math.round(t.med)) + ' m²' : round1(t.med) + ' °C'} · ${fmtN(t.nVals)} answered</p>` : '';
        return `<div class="hp-q"><h4 class="hp-h">${esc(title)}<small>${kind === 'multi' ? 'several answers' : unit === 'person' ? 'people' : 'homes'}</small></h4>${t.out.length ? rows : '<p class="fnote">Not asked</p>'}${medTxt}</div>`;
      }).join('');
      return `<details class="hgroup" data-g="${esc(gt)}"${st.closed.has(gt) ? '' : ' open'}><summary>${esc(gt)}<span class="subtle" style="margin-left:auto;margin-right:8px;font-weight:700;letter-spacing:0;text-transform:none">${plural(qs, 'question')}</span></summary><div class="hp-cols">${blocks}</div></details>`;
    }).join('');
    // a few numbers at a glance, and the usual thermostat settings
    const homes = list.map(homeOf).filter(Boolean);
    const areas = homes.map(h => num(h.floor_area_m2)).filter(v => v !== null && v > 0);
    const beds = homes.map(h => num(h.bedrooms)).filter(v => v !== null);
    const ppl = homes.map(h => { const a = num(h.adults), c = num(h.children); return a === null && c === null ? null : (a || 0) + (c || 0); }).filter(v => v !== null);
    const petsAns = homes.filter(h => num(h.pets) !== null), pets = petsAns.filter(h => num(h.pets) > 0).length;
    const med = (ic, big, small) => `<div class="med"><span class="icon-tile">${icon(ic)}</span><span><b>${big}</b><small>${small}</small></span></div>`;
    const setp = list.map(p => ({ code: p.code, c: num((homeOf(p) || {}).setpoint_c) })).filter(x => x.c !== null);
    if (setp.length) addChart('setp', w => setpointSvg(w, setp));
    const body = `<div class="medians">
        ${med('ruler', areas.length ? fmtN(Math.round(median(areas))) + ' m²' : '–', 'median floor area · ' + fmtN(areas.length) + ' answered')}
        ${med('layers', beds.length ? round1(median(beds)) + ' bedrooms' : '–', 'median · ' + fmtN(beds.length) + ' answered')}
        ${med('users', ppl.length ? round1(mean(ppl)) + ' people' : '–', 'mean per home')}
        ${med('heart', petsAns.length ? pct(pets, petsAns.length) : '–', 'of homes have pets')}
      </div>
      ${setp.length ? `<div class="hp-setp stack stack-3"><h4 class="hp-h">Usual thermostat setting<small>one dot per home</small></h4>${chartBox('setp', 'Usual thermostat settings, one dot per home. Open the table for the numbers.')}</div>` : ''}
      ${groups}`;
    return card('homes', 'Home profiles', esc(sub), body, { span: true, table: tbl(['Section', 'Question', 'Answer', 'Count', 'Share'], tRows, 3) });
  }
  function setpointSvg(w, vals) {
    let lo = 16, hi = 26;
    vals.forEach(x => { lo = Math.min(lo, Math.floor(x.c)); hi = Math.max(hi, Math.ceil(x.c)); });
    const pl = 92, pr = 16, pw = w - pl - pr, X = t => pl + (t - lo) / (hi - lo) * pw;
    const m = new Map(); vals.forEach(x => { const b = Math.round(x.c * 2) / 2; if (!m.has(b)) m.set(b, []); m.get(b).push(x); });
    let tallest = 1; m.forEach(a => { if (a.length > tallest) tallest = a.length; });
    const r = tallest > 8 ? 4 : 5, dy = tallest > 8 ? 9 : 11, base = tallest * dy + 16, H = base + 28;
    const md = median(vals.map(x => x.c));
    let s = svgOpen(w, H) + `<text class="ax-b" x="0" y="${base - 4}">Setting</text><text class="ax" x="0" y="${base + 12}">median ${round1(md)} °C</text><line class="bl" x1="${pl}" x2="${w - pr}" y1="${base + .5}" y2="${base + .5}"/>`;
    m.forEach((arr, b) => arr.forEach((x, j) => { s += `<circle class="sp-dot" cx="${X(b).toFixed(1)}" cy="${(base - r - 2 - j * dy).toFixed(1)}" r="${r}"${tipAttr(x.code, 'Usual setting ' + (Math.round(x.c * 2) / 2).toFixed(1) + ' °C')}/>`; }));
    const mx = X(md); s += `<line class="sp-med" x1="${mx.toFixed(1)}" x2="${mx.toFixed(1)}" y1="4" y2="${base}"/>`;
    for (let t = lo; t <= hi; t++) { const x = X(t); s += `<line class="gl" x1="${x.toFixed(1)}" x2="${x.toFixed(1)}" y1="${base + 2}" y2="${base + 6}"/>`; if (t % 2 === 0) s += `<text class="ax" x="${x.toFixed(1)}" y="${base + 20}" text-anchor="middle">${t}°</text>`; }
    return s + '</svg>';
  }
  /* thermal sensation by heating system and by home type, as 100% bars centred on neutral */
  function divCard(ctx, key) {
    const m = new Map();
    const g = k => { if (!m.has(k)) m.set(k, { k, c: [0, 0, 0, 0, 0, 0, 0], homes: new Set() }); return m.get(k); };
    ctx.V.forEach(x => {
      if (x.tsv === null) return;
      const h = homeOf(person(x.code)); if (!h) return;
      (key === 'main_heating' ? [...new Set(listOf(h.main_heating))] : (h[key] ? [h[key]] : [])).forEach(v => { const q = g(String(v)); q.c[x.tsv + 3]++; q.homes.add(x.code); });
    });
    const list = [...m.values()].map(q => Object.assign(q, { n: q.c.reduce((a, b) => a + b, 0) })).sort((a, b) => b.n - a.n);
    const heat = key === 'main_heating', id = heat ? 'byheat' : 'bytype';
    const body = list.length ? divHtml(list, key) : `<p class="fnote">No ${heat ? 'heating systems' : 'home types'} recorded for the homes in this view yet.</p>`;
    return card(id, heat ? 'Sensation by heating system' : 'Sensation by home type', 'Share of answers, centred on neutral' + (heat ? ' · a home with several systems counts in each' : ''), body,
      { table: tbl([heat ? 'Heating' : 'Home type', 'Homes', 'Answers', ...SENSE.map(s => s.sign), 'Mean'], list.map(q => [esc(lab(key, q.k)), fmtN(q.homes.size), fmtN(q.n), ...q.c.map(k => pct(k, q.n)), signed(countsMean(q.c))])) });
  }
  function divHtml(list, key) {
    let ext = .01;
    list.forEach(g => { const n = g.n || 1, half = g.c[3] / n / 2; ext = Math.max(ext, half + (g.c[0] + g.c[1] + g.c[2]) / n, half + (g.c[4] + g.c[5] + g.c[6]) / n); });
    const k = 50 / ext;     // percent of the track per unit share, so the longest side just fits
    const rows = list.map(g => {
      const n = g.n || 1, sh = g.c.map(v => v / n), segs = [];
      const x = 50 - sh[3] / 2 * k;
      if (sh[3]) segs.push({ i: 3, l: x, w: sh[3] * k });
      let r = x + sh[3] * k;
      for (let i = 4; i <= 6; i++) if (sh[i]) { segs.push({ i, l: r, w: sh[i] * k }); r += sh[i] * k; }
      let l = x;
      for (let i = 2; i >= 0; i--) if (sh[i]) { l -= sh[i] * k; segs.push({ i, l, w: sh[i] * k }); }
      const minL = Math.min(...segs.map(s => s.l)), maxR = Math.max(...segs.map(s => s.l + s.w));
      const cool = g.c[0] + g.c[1] + g.c[2], warm = g.c[4] + g.c[5] + g.c[6], name = lab(key, g.k);
      return `<div class="div-row${g.n < 10 ? ' div-few' : ''}">
        <span class="div-lab">${artOf(key, g.k)}<span><b>${esc(name)}</b><small>${plural(g.homes.size, 'home')} · ${plural(g.n, 'answer')}${g.n < 10 ? ' · too few to compare' : ''}</small></span></span>
        <span class="div-stat"><b>${pct(cool, g.n)}</b> cool · <b>${pct(warm, g.n)}</b> warm</span>
        <span class="div-track">${segs.map(s => `<i class="${SENSE[s.i].cls}${Math.abs(s.l - minL) < 1e-6 ? ' l-end' : ''}${Math.abs(s.l + s.w - maxR) < 1e-6 ? ' r-end' : ''}" style="left:${s.l.toFixed(2)}%;width:${s.w.toFixed(2)}%"${tipAttr(name + ' · ' + SENSE[s.i].sign + ' ' + tsvWord(s.i - 3), pct(g.c[s.i], g.n) + ' of ' + plural(g.n, 'answer'))}></i>`).join('')}</span>
      </div>`;
    }).join('');
    return `<div class="div-list" role="img" aria-label="${esc(list.map(g => lab(key, g.k) + ': ' + pct(g.c[0] + g.c[1] + g.c[2], g.n) + ' cool, ' + pct(g.c[4] + g.c[5] + g.c[6], g.n) + ' warm').join('; '))}">${rows}</div>
      <div class="div-axis" aria-hidden="true"><span>◀ Cooler</span><span>Neutral</span><span>Warmer ▶</span></div>
      <div class="chart-foot">${legendThermal()}<span>Pale bars: fewer than 10 answers</span></div>`;
  }

  /* ---------------------------------------------------------------- participant page */
  function hoursWords(ph) {
    const pair = (a, b) => a && b ? a + '–' + b : '';
    const wd = [pair(ph.weekday_start, ph.weekday_end), pair(ph.weekday2_start, ph.weekday2_end)].filter(Boolean).join(' and ');
    const we = [pair(ph.weekend_start, ph.weekend_end), pair(ph.weekend2_start, ph.weekend2_end)].filter(Boolean).join(' and ');
    return [wd ? 'Weekdays ' + wd : '', we ? 'weekends ' + we : ''].filter(Boolean).join(' · ') || 'No home hours given';
  }
  function phonesHtml(code) {
    const list = st.phonesBy.get(code) || [], now = Date.now();
    if (!list.length) return '<p class="fnote">No phone has turned reminders on. They can do it in the app (Reminders).</p>';
    return `<div class="phones">${list.map(ph => {
      const on = ph.enabled !== false, pu = Date.parse(ph.paused_until), paused = on && isFinite(pu) && pu > now;
      const state = !on ? 'reminders off' : paused ? 'paused until ' + fmtStamp(ph.paused_until) : 'reminders on';
      const lastVote = Date.parse(ph.last_vote_at);
      return `<div class="phone"><span class="icon-tile${!on ? ' it-warn' : paused ? ' it-gold' : ''}">${icon(!on ? 'bell-off' : paused ? 'pause' : 'bell')}</span><span class="phone-text"><b>${esc(ph.user_agent || 'A phone')} · ${esc(state)}</b>
        <small>${esc(hoursWords(ph))}${ph.tz ? ' · ' + esc(ph.tz) : ''}</small><small>${isFinite(lastVote) ? 'Last check-in from it ' + esc(ago(lastVote)) : 'No check-in from it yet'} · set ${esc(fmtStamp(ph.updated_at) || '–')}</small></span></div>`;
    }).join('')}</div>`;
  }
  function pinHtml(code) {
    const x = st.pins.get(code);
    if (!x) return '';
    const shown = st.shown.has(code);
    const last = Date.parse(x.last_seen);
    const backOf = b => b ? [b.answers ? 'their answers' : '', num(b.checkins) ? plural(num(b.checkins), 'check-in') : ''].filter(Boolean).join(' and ') : '';
    const others = (x.signins || []).map(s => `${esc(fmtStamp(s.at) || 'a sign-in')}${s.ok === false ? ' <span class="badge badge-crit">PIN differs</span>' : ''}${backOf(s.back) ? ' <span class="subtle">(brought back ' + backOf(s.back) + ')</span>' : ''}`);
    const pinV = x.pin ? `<span class="pin-v" id="pinv" aria-live="polite">${shown ? esc(x.pin) : '••••'}</span><button class="btn btn-secondary btn-sm" type="button" data-act="pin" data-code="${esc(code)}" data-fk="pin" aria-pressed="${shown}">${icon(shown ? 'lock' : 'eye')}${shown ? 'Hide PIN' : 'Show PIN'}</button>`
      : `<span class="caption">${x.pin_set ? 'No PIN kept (joined before 4 Dec 2026)' : 'No PIN yet'}</span>`;
    return `<div class="pinbox"><span class="icon-tile">${icon('key')}</span>${pinV}
      <small class="caption">${x.pin ? 'To tell them if they forget it. ' : ''}${plural(num(x.devices) || 0, 'phone')} sent entries${isFinite(last) ? ' · last seen ' + esc(ago(last)) : ''}${others.length ? '<br>Signed in again: ' + others.join('; ') : ''}</small></div>`;
  }
  function homeValue(h, key, kind) {
    if (!h || !Object.prototype.hasOwnProperty.call(h, key)) return '';
    const v = h[key];
    if (kind === 'multi') { const a = listOf(v); return a.length ? a.map(x => lab(key, x)).join(', ') : ''; }
    if (kind === 'area') { const n = num(v); return n === null ? 'Not sure' : fmtN(Math.round(n)) + ' m²'; }
    if (kind === 'setp') { const n = num(v); return n === null ? 'Not sure / no thermostat' : (Math.round(n * 2) / 2).toFixed(1) + ' °C'; }
    if (v === null || v === undefined || v === '') return '';
    const deg = num(h[key + '_deg']);
    return lab(key, v) + (deg !== null ? ' (' + deg + '°)' : '');
  }
  function glanceHtml(h) {
    if (!h || !Object.keys(h).length) return '';
    const g = (pic, k, v) => v ? `<div class="glance-item">${pic}<span class="glance-text"><span class="glance-k">${esc(k)}</span><span class="glance-v">${esc(v)}</span></span></div>` : '';
    const it = n => `<span class="icon-tile">${icon(n)}</span>`;
    const heat = listOf(h.main_heating), ctl = listOf(h.controls), floors = num(h.floors);
    const ppl = [num(h.adults) !== null ? plural(num(h.adults), 'adult') : '', num(h.children) ? plural(num(h.children), 'child', 'children') : '', num(h.pets) ? plural(num(h.pets), 'pet') : ''].filter(Boolean).join(', ');
    return [
      g(artOf('home_type', h.home_type), 'Home', [lab('home_type', h.home_type), h.home_type === 'flat' && h.flat_position ? lab('flat_position', h.flat_position).toLowerCase() : ''].filter(Boolean).join(', ')),
      g(artOf('year_built', h.year_built), 'Built', lab('year_built', h.year_built)),
      g(HCI.art(floors ? 'floors:' + Math.max(1, Math.min(4, floors)) : 'bedrooms'), 'Size', [floors !== null ? lab('floors', floors) : '', num(h.bedrooms) !== null ? lab('bedrooms', num(h.bedrooms)) : '', num(h.floor_area_m2) !== null ? fmtN(Math.round(num(h.floor_area_m2))) + ' m²' : ''].filter(Boolean).join(' · ')),
      g(HCI.art('people:adult'), 'People', ppl),
      g(heat.length ? artOf('main_heating', heat[0]) : HCI.art('none'), 'Heating', [heat.map(v => lab('main_heating', v)).join(', '), h.heating_pattern ? lab('heating_pattern', h.heating_pattern).toLowerCase() : ''].filter(Boolean).join(' · ')),
      g(ctl.length ? artOf('controls', ctl[0]) : HCI.art('setpoint'), 'Controls', [ctl.map(v => lab('controls', v)).join(', '), num(h.setpoint_c) !== null ? 'usually ' + (Math.round(num(h.setpoint_c) * 2) / 2).toFixed(1) + ' °C' : ''].filter(Boolean).join(' · ')),
      g(artOf('glazing', h.glazing), 'Glazing', h.glazing ? lab('glazing', h.glazing) : ''),
      g(it('layers'), 'Wall insulation', listOf(h.wall_insulation).map(v => lab('wall_insulation', v)).join(', ')),
      g(HCI.art('facing'), 'Bedroom window faces', homeValue(h, 'bedroom_facing')),
      g(HCI.art('zip'), 'Area', [h.postcode_area ? String(h.postcode_area) : '', h.main_road ? lab('main_road', h.main_road).toLowerCase() : ''].filter(Boolean).join(' · ')),
      g(it('sun'), 'Gets uncomfortably warm', h.overheat ? lab('overheat', h.overheat) : ''),
      g(artOf('tenure', h.tenure), 'Tenure (no longer asked)', h.tenure ? lab('tenure', h.tenure) : '')
    ].filter(Boolean).join('');
  }
  function profileHtml(ctx) {
    const code = ctx.sel, p = ctx.p, e = ctx.e;
    if (!p) return `<section class="card"><div class="note">${icon('info')}<div>No profile is stored for <b>${esc(code)}</b>: there are check-ins under this ID but no joining entry for it.</div></div></section>`;
    const f = (k, v, wide) => `<div${wide ? ' class="wide"' : ''}><dt>${esc(k)}</dt><dd>${v === '' || v === null || v === undefined ? '–' : v}</dd></div>`;
    const last = e && e.last;
    const badges = [`<span class="badge badge-ink">${esc(code)}</span>`, `<span class="badge badge-good">${icon('check', 'ic-xs')}Taking part</span>`];
    if (e && e.paused) badges.push(`<span class="badge badge-warn">${icon('pause', 'ic-xs')}Reminders paused</span>`);
    if (e && e.remOff) badges.push(`<span class="badge">${icon('bell-off', 'ic-xs')}Reminders off</span>`);
    if (e && isQuiet(e)) badges.push(`<span class="badge badge-warn">${icon('clock', 'ic-xs')}${e.last ? 'Quiet ' + e.quiet + ' days' : 'No check-ins · ' + e.quiet + ' days'}</span>`);
    if (p.lang === 'cy') badges.push('<span class="badge badge-accent">Cymraeg</span>');
    const h = homeOf(p);
    const facts = [
      f('Registered', esc(fmtStamp(p.created_at))), f('Profile updated', esc(fmtStamp(p.updated_at))), f('Last check-in', last ? esc(ago(last.t) + ' (' + fmtStamp(last.r.ts) + ')') : 'None yet'),
      f('Language', esc(langWord(p.lang))), f('Time zone', esc(p.tz || '')), f('Thermal sensitivity', esc(lab('sensitivity', p.sensitivity))),
      f('Sex', esc(lab('gender', p.gender))), f('Gender', esc(lab('gender_identity', (h || {}).gender_identity))), f('Age', esc(lab('age_band', p.age_band))),
      f('Height', esc(lab('height_band', p.height_band))), f('Weight', esc(lab('weight_band', p.weight_band))), f('Feels the cold', esc(lab('feel_cold', (h || {}).feel_cold)))
    ].join('');
    const pts = ['week', 'month', 'all'].map(k => { const rows = pointsRows(k); const me = rows.find(r => r.code === code); const t = targetOf(k);
      return `<div><span>${k === 'week' ? 'This week' : k === 'month' ? 'This month' : 'All time'}</span><b>${me ? fmtN(me.points) : '–'}</b><small>${me ? (me.points ? ordinal(me.rank) + ' of ' + rows.length + ' · ' : '') + plural(num(me.goal_days) || 0, 'goal day') + (t ? ' · ' + pct(me.points, t) + ' of target' : '') : 'not in the table'}</small></div>`; }).join('');
    const glance = glanceHtml(h);
    const every = h && Object.keys(h).length ? `<details class="more"><summary>Every home answer</summary><div class="homedl">${HOME_GROUPS.slice(1).map(([gt, keys]) => { const items = keys.map(([key, title, kind]) => { const v = homeValue(h, key, kind); return v ? `<dt>${esc(title + (RETIRED.has(key) ? RETIRED_NOTE : ''))}</dt><dd>${esc(v)}</dd>` : ''; }).join(''); return items ? `<section><h4>${esc(gt)}</h4><dl>${items}</dl></section>` : ''; }).join('')}</div>${Object.keys(h).filter(k => !HOME_KEYS.includes(k)).length ? `<p class="fnote">Other stored answers: ${esc(Object.keys(h).filter(k => !HOME_KEYS.includes(k)).map(k => k + ' = ' + (Array.isArray(h[k]) ? h[k].join('|') : typeof h[k] === 'object' ? JSON.stringify(h[k]) : h[k])).join(' · '))}</p>` : ''}</details>` : '';
    return `<section class="card card-raised pcard" aria-label="Profile of ${esc(code)}">
      <div class="stack stack-5">
        <div class="p-head"><span class="avatar" style="background:${runner(p)}" aria-hidden="true">${esc(initials(p.alias) || '?')}</span><div style="min-width:0"><h2 class="p-name">${esc(p.alias || 'Participant ' + code)}</h2>${p.email ? `<a class="p-mail" href="mailto:${esc(p.email)}">${esc(p.email)}</a>` : '<span class="caption">No email given</span>'}<div class="p-badges">${badges.join('')}</div></div></div>
        <dl class="facts">${facts}</dl>
        <div class="stack stack-2"><h3 class="glance-h">PIN and phones</h3>${pinHtml(code)}</div>
        <div class="stack stack-2"><h3 class="glance-h">Reminders</h3>${phonesHtml(code)}</div>
        <div class="stack stack-2"><h3 class="glance-h">Bay Race points</h3><div class="pts3">${pts}</div></div>
      </div>
      <div class="stack stack-3"><h3 class="glance-h">The home, at a glance</h3>${glance ? `<div class="glance">${glance}</div>` : '<p class="fnote">No home profile yet. The app asks for it before their next check-in.</p>'}${every}</div>
    </section>`;
  }
  function lineCard(ctx) {
    const days = dayDomain(ctx.sp);
    const pts = ctx.V.filter(x => x.tsv !== null);
    const byDay = new Map(); pts.forEach(x => { let a = byDay.get(x.dn); if (!a) byDay.set(x.dn, a = []); a.push(x.tsv); });
    addChart('pline', w => lineSvg(w, days, pts, byDay, todayDn()));
    const m = meanTsv(pts);
    const rows = days.slice().reverse().filter(d => byDay.has(d)).map(d => { const a = byDay.get(d); return [esc(dnLong(d) + ' ' + dnYear(d)), fmtN(a.length), signed(mean(a)), signed(Math.min(...a)), signed(Math.max(...a))]; });
    return card('pline', 'Thermal sensation, day by day', `${plural(pts.length, 'answer')}${m === null ? '' : ' · mean ' + signed(m)} · each dot is one check-in`,
      chartBox('pline', `Daily mean thermal sensation with every answer as a dot. Overall mean ${m === null ? 'not available' : signed(m)}.`) + `<div class="chart-foot"><span class="legend-line">Daily mean</span>${legendThermal()}</div>`,
      { span: true, table: tbl(['Day', 'Answers', 'Mean', 'Lowest', 'Highest'], rows) });
  }
  function lineSvg(w, days, pts, byDay, today) {
    const H = 250, words = w >= 440, pl = words ? 96 : 40, pr = 10, pt = 10, pb = 28, pw = w - pl - pr, ph = H - pt - pb;
    const d0 = days[0], span = days.length;
    const X = v => pl + (v - d0) / span * pw, Y = v => pt + (3 - v) / 6 * ph;
    let s = svgOpen(w, H);
    SENSE.slice().reverse().forEach(sv => {
      const y = Y(sv.v);
      s += `<line class="${sv.v === 0 ? 'bl' : 'gl'}" x1="${pl}" x2="${w - pr}" y1="${y.toFixed(1)}" y2="${y.toFixed(1)}"/>`;
      s += `<text class="${sv.v % 3 === 0 ? 'ax-b' : 'ax'}" x="${pl - 10}" y="${(y + 4).toFixed(1)}" text-anchor="end">${sv.sign}${words ? ' ' + esc(sv.v % 3 === 0 ? tsvWord(sv.v) : shortWord({ word: tsvWord(sv.v) })) : ''}</text>`;
    });
    const slot = pw / span, every = Math.max(1, Math.ceil(70 / slot));
    days.forEach((d, i) => { if ((span - 1 - i) % every === 0) s += `<text class="${d === today ? 'ax-today' : 'ax'}" x="${(X(d) + slot / 2).toFixed(1)}" y="${H - 6}" text-anchor="${i === span - 1 ? 'end' : 'middle'}">${d === today ? 'Today' : dnShort(d)}</text>`; });
    const means = days.filter(d => byDay.has(d)).map(d => ({ d, m: mean(byDay.get(d)), n: byDay.get(d).length }));
    if (means.length > 1) s += `<path class="mean-line" d="M${means.map(o => X(o.d + .5).toFixed(1) + ',' + Y(o.m).toFixed(1)).join('L')}"/>`;
    const r = slot >= 24 ? 6 : slot >= 10 ? 5 : 4;
    pts.forEach(x => {
      const fx = x.dn + ((x.hour || 0) + (x.min || 0) / 60) / 24, sv = senseOf(x.tsv);
      s += `<circle class="vote-dot ${fcls(sv)}" cx="${X(fx).toFixed(1)}" cy="${Y(x.tsv).toFixed(1)}" r="${r}"${tipAttr(dnLong(x.dn) + ' ' + hhmm(x.hour || 0, x.min || 0), sv.sign + ' ' + tsvWord(sv.v), lab('room', x.r.room))}/>`;
    });
    means.forEach(o => { s += `<circle class="mean-dot" cx="${X(o.d + .5).toFixed(1)}" cy="${Y(o.m).toFixed(1)}" r="3.5"${tipAttr(dnLong(o.d) + ' · daily mean ' + signed(o.m), plural(o.n, 'answer'))}/>`; });
    return s + '</svg>';
  }
  function recentCard(ctx) {
    const list = ctx.V.slice(0, 8);
    const pill = (ic, t) => t ? `<span class="pill">${ic ? icon(ic) : ''}${esc(t)}</span>` : '';
    const items = list.map(x => {
      const r = x.r, sv = x.tsv !== null ? senseOf(x.tsv) : null;
      const meta = [x.dn !== null ? dnLong(x.dn) + ', ' + hhmm(x.hour || 0, x.min || 0) : '', lab('prompt', r.prompt), lab('room_time', r.room_time) || lab('at_home', r.at_home), num(r.seconds) !== null ? num(r.seconds) + ' s' : ''].filter(Boolean).join(' · ');
      const garments = listOf(r.garments).map(g => lab('garments', g)).join(', ');
      const tags = [pill('home', lab('room', r.room)), pill('walk', [lab('activity', r.activity), num(r.met) !== null ? num(r.met) + ' met' : ''].filter(Boolean).join(' · ')), pill('tshirt', (num(r.clo) !== null ? num(r.clo) + ' clo' : '') + (garments ? (num(r.clo) !== null ? ': ' : '') + garments : '')),
        pill('radiator', r.heating_on ? 'Heating ' + lab('heating_on', r.heating_on).toLowerCase() + (listOf(r.heating_src).length ? ': ' + listOf(r.heating_src).map(v => lab('heating_src', v)).join(', ') : '') : ''),
        pill('thermometer', r.preference ? 'Would like: ' + lab('preference', r.preference).toLowerCase() : ''), pill('wind', lab('air', r.air)), pill(r.sun === 'dark' ? 'moon' : 'sun-small', lab('sun', r.sun)),
        ...listOf(r.actions).filter(a => a !== 'none').map(a => pill('refresh', lab('actions', a))), ...listOf(r.notes).filter(a => a !== 'none').map(a => pill('info', lab('notes', a)))].join('');
      return `<div class="rc">${sv ? `<span class="orb ${sv.cls}" aria-hidden="true">${icon(sv.icon)}</span>` : `<span class="orb" aria-hidden="true">${icon('help')}</span>`}
        <div class="rc-body"><div class="rc-top"><b>${sv ? esc(tsvWord(sv.v)) : 'No answer'}</b>${sv ? `<span class="num">${sv.sign}</span>` : ''}${r.same_as_last ? '<span class="badge badge-accent">Same as last</span>' : ''}${ACC_OF[r.acceptability] === 'unacceptable' ? '<span class="badge badge-crit">Not acceptable</span>' : ''}</div>
        <div class="rc-meta">${esc(meta)}</div>${tags ? `<div class="rc-tags">${tags}</div>` : ''}</div></div>`;
    }).join('');
    return card('recent', 'Recent check-ins', `The latest ${list.length} in ${esc(rangeWords())}`, `<div class="rc-list">${items}</div>`, { span: true });
  }

  /* ---------------------------------------------------------------- check-ins table */
  const cell = v => Array.isArray(v) ? v.join('|') : v === null || v === undefined ? '' : typeof v === 'boolean' ? (v ? 'yes' : 'no') : typeof v === 'object' ? JSON.stringify(v) : String(v);
  function tableHtml(ctx) {
    const list = ctx.V.length ? ctx.V : ctx.all;
    const shown = list.slice(0, TABLE_CAP);
    const cols = tableCols();
    const body = shown.map(x => '<tr>' + cols.map(c => {
      if (c === 'tsv' && x.tsv !== null) { const sv = senseOf(x.tsv); return `<td class="n"><span class="sdot ${sv.cls}" aria-hidden="true"></span>${esc(cell(x.r.tsv))}<span class="sr-only"> ${esc(tsvWord(x.tsv))}</span></td>`; }
      if (c === 'participant' && ctx.many) return `<td><button class="lnk" type="button" data-act="sel" data-code="${esc(x.code)}">${esc(cell(x.r[c]))}</button></td>`;
      return `<td${NUM_COLS.has(c) ? ' class="n"' : ''}${x.sane || c !== 'ts' ? '' : ' class="odd-ts"'}>${esc(cell(x.r[c]))}</td>`;
    }).join('') + '</tr>').join('');
    const words = ctx.V.length ? rangeWords() : 'all dates';
    return `<div class="stack stack-3"><p class="tnote">${list.length > shown.length ? `Showing the latest ${fmtN(shown.length)} of ${fmtN(list.length)} in ${esc(words)}.` : plural(list.length, 'check-in') + ' in ' + esc(words) + ', newest first.'} Stored values as in the downloads; the downloads have every check-in and every column.</p>
      <div class="ctable-wrap" tabindex="0" role="region" aria-label="Check-ins table"><table class="data-table ctable"><thead><tr>${cols.map(c => `<th scope="col"${NUM_COLS.has(c) ? ' class="n"' : ''}>${c}</th>`).join('')}</tr></thead><tbody>${body}</tbody></table></div></div>`;
  }

  /* ---------------------------------------------------------------- SVG helpers */
  function svgOpen(w, h) { return `<svg width="${Math.max(10, Math.floor(w))}" height="${h}" viewBox="0 0 ${Math.max(10, Math.floor(w))} ${h}" aria-hidden="true" focusable="false">`; }
  /* A bar with a rounded data end and a square baseline; up = the data end is at the top. */
  function barPath(x, y, w, h, r, up) {
    if (up === undefined) up = true;
    r = Math.max(0, Math.min(r == null ? 4 : r, w / 2, h));
    const X = v => v.toFixed(1);
    if (up) return `M${X(x)},${X(y + h)}V${X(y + r)}Q${X(x)},${X(y)} ${X(x + r)},${X(y)}H${X(x + w - r)}Q${X(x + w)},${X(y)} ${X(x + w)},${X(y + r)}V${X(y + h)}Z`;
    return `M${X(x)},${X(y)}V${X(y + h - r)}Q${X(x)},${X(y + h)} ${X(x + r)},${X(y + h)}H${X(x + w - r)}Q${X(x + w)},${X(y + h)} ${X(x + w)},${X(y + h - r)}V${X(y)}Z`;
  }
  function ticks(max, n) {
    n = n || 4;
    if (max <= 0) return [0, 1];
    const p = Math.pow(10, Math.floor(Math.log10(max / n)));
    let step = 10 * p;
    for (const m of [1, 2, 2.5, 5, 10]) { const sp = Math.max(1, m * p); if (Math.ceil(max / sp - 1e-9) <= n + 1) { step = sp; break; } }
    const out = []; for (let v = 0; v < max + step - 1e-9; v += step) out.push(Math.round(v * 100) / 100);
    if (out.length < 2) out.push(step);
    return out;
  }
  let lastW = 0;
  function drawCharts(onlyPending, only) {
    // read every width first, then write: one layout instead of one per chart
    const jobs = [], byId = new Map(charts.map(c => [c.id, c]));
    $$('[data-chart]').forEach(el => { const c = byId.get(el.getAttribute('data-chart')); if (c && (!onlyPending || el.dataset.pending) && (!only || only.has(c.id))) jobs.push({ c, el, w: el.clientWidth }); });
    jobs.forEach(j => {
      if (!j.w) { j.el.dataset.pending = '1'; return; }     // hidden (table view): drawn when shown
      delete j.el.dataset.pending;
      j.el.innerHTML = j.c.draw(j.w);
    });
    lastW = document.documentElement.clientWidth;
  }
  let rz;
  window.addEventListener('resize', () => {
    cancelAnimationFrame(rz);
    rz = requestAnimationFrame(() => { setTop(); if (document.documentElement.clientWidth !== lastW && $('#main') && charts.length) { hideTip(); drawCharts(); } });
  });

  /* ================================================================ downloads (the columns the study has always had) */
  const fileBase = () => 'switch-comfort-' + (st.sel === 'ALL' ? 'all' : st.sel) + '-' + dnKey(todayDn());
  function saveBlob(blob, name) { const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = name; document.body.appendChild(a); a.click(); setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 1500); }
  const exportRows = () => st.sel === 'ALL' ? st.R : (st.rowsBy.get(st.sel) || []);
  /* every column the rows carry: the known ones in order, then anything new */
  function colsOf(list) {
    const extra = new Set();
    list.forEach(x => Object.keys(x.r || {}).forEach(k => { if (!COLS.includes(k) && !LEGACY_COLS.includes(k)) extra.add(k); }));
    return [...COLS, ...LEGACY_COLS, ...[...extra].sort()];
  }
  /* CSV: RFC 4180 quoting, a BOM so Excel reads UTF-8, and text that Excel would run as a formula (= + - @, tab,
   * carriage return at the start) is prefixed with an apostrophe. Real numbers are written as they are. */
  function csvCell(v) {
    if (v === null || v === undefined) return '';
    if (typeof v === 'number') return Number.isFinite(v) ? String(v) : '';
    let s = cell(v);
    if (/^[\s]*[=+\-@\t\r]/.test(s) && !/^[+-]?\d+(\.\d+)?$/.test(s.trim())) s = "'" + s;
    return /[",\r\n]/.test(s) || /^\s|\s$/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s;
  }
  function downloadCsv() {
    const list = exportRows(), cols = colsOf(list);
    const lines = [cols.join(','), ...list.map(x => cols.map(c => csvCell(x.r[c])).join(','))];
    saveBlob(new Blob(['\uFEFF' + lines.join('\r\n') + '\r\n'], { type: 'text/csv;charset=utf-8' }), fileBase() + '.csv');
    toast('CSV downloaded', plural(list.length, 'check-in') + ', all dates, ' + cols.length + ' columns');
  }
  /* Excel cells: numbers stay numbers (so they sum and sort), lists joined with "|", yes/no for true/false */
  const xv = (v, isNum) => {
    if (Array.isArray(v)) return v.join('|');
    if (v === null || v === undefined || v === '') return undefined;
    if (typeof v === 'boolean') return v ? 'yes' : 'no';
    if (isNum) { const n = num(v); return n === null ? String(v) : n; }
    if (typeof v === 'object') return JSON.stringify(v);
    return v;
  };
  const voteObj = (x, cols) => { const o = {}; cols.forEach(c => { o[c] = xv(x.r[c], NUM_COLS.has(c)); }); return o; };
  const DERIVED = ['check_ins', 'last_check_in', 'pin_set', 'pin_locked', 'devices', 'devices_last_seen', 'phones', 'phones_on', 'paused_until', 'points_week', 'points_month', 'points_all_time'];
  function personObj(p, extraP, extraH) {
    const o = {}, code = String(p.code).toUpperCase();
    PCOLS.forEach(c => { o[c] = xv(p[c], PNUM.has(c)); });
    extraP.forEach(c => { o[c] = xv(p[c], typeof p[c] === 'number'); });
    const rows = st.rowsBy.get(code) || [];
    o.check_ins = rows.length;
    o.last_check_in = rows[0] ? rows[0].r.ts : undefined;
    const pin = st.pins.get(code);
    o.pin_set = pin ? (pin.pin_set ? 'yes' : 'no') : 'no'; o.pin_locked = pin && pin.locked ? 'yes' : 'no'; o.devices = pin ? num(pin.devices) || 0 : 0; o.devices_last_seen = pin && pin.last_seen ? pin.last_seen : undefined;
    const ph = st.phonesBy.get(code) || []; o.phones = ph.length; o.phones_on = ph.filter(x => x.enabled !== false).length; const pu = pausedOf(code); o.paused_until = pu ? new Date(pu).toISOString() : undefined;
    ['week', 'month', 'all'].forEach(k => { const me = pointsRows(k).find(r => r.code === code); o['points_' + (k === 'all' ? 'all_time' : k)] = me ? me.points : undefined; });
    const h = homeOf(p) || {};
    HOME_KEYS.forEach(k => { o[k] = k === 'postcode_area' ? (h[k] == null || h[k] === '' ? undefined : String(h[k])) : xv(h[k], HOME_NUM.has(k)); });
    extraH.forEach(k => { o[k] = xv(h[k], typeof h[k] === 'number'); });
    return o;
  }
  function sheet(objs, header) {
    const ws = window.XLSX.utils.json_to_sheet(objs, { header });
    ws['!cols'] = header.map(c => ({ wch: Math.max(10, Math.min(40, c.length + 2)) }));
    return ws;
  }
  function labelsSheet() {
    const out = [];
    Object.keys(L).forEach(g => { if (['age', 'floor_area', 'setpoint'].includes(g)) return; Object.keys(L[g]).forEach(k => out.push({ field: g, id: k, label: L[g][k] })); });
    return out;
  }
  function downloadXlsx() {
    if (!window.XLSX) { toast('Excel is not available', 'The spreadsheet library did not load. Check the connection and reload the page, or use Download CSV.', 'error'); return; }
    const X = window.XLSX, wb = X.utils.book_new();
    const used = new Set();
    const name = n => { let s = String(n).replace(/[\\/?*[\]:]/g, '_').slice(0, 31) || 'Sheet'; let i = 2; while (used.has(s.toLowerCase())) s = String(n).slice(0, 28) + '_' + i++; used.add(s.toLowerCase()); return s; };
    const list = exportRows(), cols = colsOf(list);
    const extraP = new Set(), extraH = new Set();
    st.people.forEach(p => { Object.keys(p).forEach(k => { if (!PCOLS.includes(k) && k !== 'home' && !DERIVED.includes(k) && !PRIVATE_COLS.has(k)) extraP.add(k); }); Object.keys(homeOf(p) || {}).forEach(k => { if (!HOME_KEYS.includes(k)) extraH.add(k); }); });
    const pHeader = [...PCOLS, ...extraP, ...DERIVED, ...HOME_KEYS, ...extraH];
    const pointsSheet = () => {
      const keys = ['week', 'month', 'all'], byCode = new Map();
      keys.forEach(k => { pointsRows(k).forEach(r => { if (!byCode.has(r.code)) byCode.set(r.code, { code: r.code, alias: r.alias || (person(r.code) || {}).alias, lang: (person(r.code) || {}).lang || '' }); const o = byCode.get(r.code), s = k === 'all' ? 'all_time' : k; o[s + '_rank'] = r.rank; o[s + '_points'] = r.points; o[s + '_checkins'] = num(r.checkins); o[s + '_counted'] = num(r.counted); o[s + '_goal_days'] = num(r.goal_days); o[s + '_full_weeks'] = num(r.full_weeks); }); });
      const per = pointsPeriods();
      const header = ['code', 'alias', 'lang']; keys.forEach(k => { const s = k === 'all' ? 'all_time' : k; header.push(s + '_rank', s + '_points', s + '_checkins', s + '_counted', s + '_goal_days', s + '_full_weeks'); });
      return { rows: [...byCode.values()].sort((a, b) => codeCmp(a.code, b.code)), header, note: 'week ' + dnKey(per.week.from) + ' to ' + dnKey(per.week.to) + '; month ' + dnKey(per.month.from) + ' to ' + dnKey(per.month.to) + '; all time from ' + dnKey(per.all.from) };
    };
    if (st.sel === 'ALL') {
      if (st.people.length) X.utils.book_append_sheet(wb, sheet(st.people.map(p => personObj(p, [...extraP], [...extraH])), pHeader), name('Participants'));
      X.utils.book_append_sheet(wb, sheet(list.map(x => voteObj(x, cols)), cols), name('All'));
      const ps = pointsSheet(); if (ps.rows.length) { const ws = sheet(ps.rows, ps.header); X.utils.sheet_add_aoa(ws, [['Periods: ' + ps.note]], { origin: -1 }); X.utils.book_append_sheet(wb, ws, name('Points')); }
      st.entries.forEach(e => { if (e.rows.length) X.utils.book_append_sheet(wb, sheet(e.rows.map(x => voteObj(x, cols)), cols), name(e.code)); });
    } else {
      const p = person(st.sel);
      if (p) X.utils.book_append_sheet(wb, sheet([personObj(p, [...extraP], [...extraH])], pHeader), name('Profile'));
      X.utils.book_append_sheet(wb, sheet(list.map(x => voteObj(x, cols)), cols), name(st.sel));
    }
    X.utils.book_append_sheet(wb, sheet(labelsSheet(), ['field', 'id', 'label']), name('Labels'));
    X.writeFile(wb, fileBase() + '.xlsx');
    toast('Excel workbook downloaded', plural(list.length, 'check-in') + ', all dates');
  }

  /* ================================================================ events */
  app.addEventListener('click', e => {
    const b = e.target.closest && e.target.closest('[data-act]');
    if (!b) return;
    const act = b.getAttribute('data-act'), code = b.getAttribute('data-code');
    if (act === 'sel') {
      hideTip();
      if (code !== st.sel) { st.sel = code; rerenderMain(true); }
      const m = $('#main');
      if (m && (window.innerWidth <= 960 || !b.closest('.side'))) { const y = m.getBoundingClientRect().top + window.scrollY - (parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--hp-top')) || 0); window.scrollTo(0, Math.max(0, y)); }
      else window.scrollTo(0, 0);
      return;
    }
    if (act === 'home') { st.sel = 'ALL'; rerenderMain(true); window.scrollTo(0, 0); return; }
    if (act === 'pf') { st.pf = b.getAttribute('data-v'); renderList(); const el = $('[data-fk="pf-' + st.pf + '"]'); if (el) el.focus({ preventScroll: true }); return; }
    if (act === 'sort') { st.sort = st.sort === 'quiet' ? 'code' : 'quiet'; LS.set('homepulse_dash_sort', st.sort); b.outerHTML = sortBtn(); renderList(); const f = $('[data-fk="sort"]'); if (f) f.focus({ preventScroll: true }); return; }
    if (act === 'range') { st.range = b.getAttribute('data-v'); LS.set('homepulse_dash_range', st.range); rerenderMain(); return; }
    if (act === 'pp') { st.pp = b.getAttribute('data-v'); swapCard('pts', pointsCard); return; }
    if (act === 'mx') { st.mx = b.getAttribute('data-v') === 'quiet' ? 'quiet' : 'code'; swapCard('mx', () => matrixCard({ sp: span(st.R) })); return; }
    if (act === 'table') {
      const id = b.getAttribute('data-id'), open = !st.tables.has(id);
      if (open) st.tables.add(id); else st.tables.delete(id);
      $('#cv-' + id).hidden = open; $('#tb-' + id).hidden = !open;
      b.innerHTML = icon(open ? 'chart' : 'table') + '<span>' + (open ? 'Chart' : 'Table') + '</span>';
      if (!open) drawCharts(true);
      hideTip(); return;
    }
    if (act === 'pin') {
      const x = st.pins.get(code); if (!x || !x.pin) return;
      const show = !st.shown.has(code);
      if (show) st.shown.add(code); else st.shown.delete(code);
      const v = $('#pinv'); if (v) v.textContent = show ? x.pin : '••••';
      b.setAttribute('aria-pressed', String(show));
      b.innerHTML = icon(show ? 'lock' : 'eye') + (show ? 'Hide PIN' : 'Show PIN');
      return;
    }
    if (act === 'refresh') { refresh(false); return; }
    if (act === 'retry') { start(); return; }
    if (act === 'copy-contacts') {            // for the Bcc line of an email
      const list = allMails(), all = list.join('; ');
      const done = () => toast('Copied ' + plural(list.length, 'email'), 'Paste them into the Bcc line of an email.');
      (navigator.clipboard && navigator.clipboard.writeText ? navigator.clipboard.writeText(all) : Promise.reject()).then(done, () => { window.prompt('Copy the emails:', all); });
      return;
    }
    if (act === 'csv') { downloadCsv(); return; }
    if (act === 'xlsx') { downloadXlsx(); return; }
  });
  // a tap shows a chart's tooltip on a touch screen
  app.addEventListener('click', e => {
    const el = e.target.closest && e.target.closest('[data-tip]');
    if (el && !el.closest('button')) { const r = el.getBoundingClientRect(); showTip(el, r.left + r.width / 2 + window.scrollX, r.top + window.scrollY); }
    else if (!e.target.closest || !e.target.closest('[data-act]')) hideTip();
  });
  app.addEventListener('input', e => { if (e.target && e.target.id === 'psearch') { st.q = e.target.value; renderList(); } });
  app.addEventListener('toggle', e => { const d = e.target; if (d && d.matches && d.matches('details.hgroup')) { const g = d.getAttribute('data-g'); if (d.open) st.closed.delete(g); else st.closed.add(g); } }, true);

  /* ================================================================ start */
  start();
})();
