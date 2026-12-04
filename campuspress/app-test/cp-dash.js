/* HomePulse on the University's CampusPress site: the research dashboard's data layer (a private page, so only the
 * site's administrators can open it). The study's dashboard (dashboard.js, used as it is) gets all its data through
 * window.SWITCH. This file is loaded after switch-api.js and cp-entries.js and before dashboard.js; it keeps
 * window.SWITCH as the dashboard knows it and replaces the calls that need the study's database with what the
 * HomePulse form's entries hold. The entries are read from the private data page named by the root's data-src (the
 * team page's), with cp-entries.js, which keeps one copy in the browser for both pages.
 *
 *   fetchParticipants  one row per participant ID that has entries. The answers are those given when joining (the
 *                      joining entry, which the "pin" entry ties to the ID), then every change in order (profile
 *                      entries, and the full copy of the answers some entries carry). The runner name and colour come
 *                      from the "pin" entry (from the joining entry's number before 4 Dec 2026, as in the app).
 *                      approved is always true: there is no approval step here. created_at: when the phone joined;
 *                      updated_at: the participant's last change of answers; tz: the phone's time zone when joining.
 *   fetchAll           every check-in, once per client_id (the first one sent), with the database's columns; id is the
 *                      entry number, created_at the time the phone sent it (as the app counts it for the points) and
 *                      device the phone that sent it (an extra column in the downloads)
 *   fetchPush          one row per phone with reminder entries (the newest decides): on or off, paused until, the
 *                      home hours, the time zone, iPhone or Android/computer, and its newest check-in. When the
 *                      sender last sent a reminder is not in the entries.
 *   signInInfo         per participant: PIN set (a "pin" entry), devices (the phones that sent entries for them) and
 *                      last seen (their newest entry). Wrong-PIN pauses are kept on each phone, so locked is false.
 *   pointsTable        each participant's Bay Race points in the period, from their check-ins on the site with the
 *                      app's own rules (switch-api.js score and pointsIn), as the app counts them
 *   fetchContacts      the emails of the contact entries (the separate list, with no participant ID)
 *
 * No sign-in of its own: WordPress lets only the site's administrators open this page and its data page, so the
 * dashboard starts signed in (the session it keeps in this tab is set before it runs), and login, refresh and logout
 * change nothing. Changing the study's data is not possible from here (approve, remove, resetPin, signOutDevices,
 * changePassword answer "Not available on the University site"), and their buttons are hidden. A participant's PIN
 * is on the team page (Show PIN). */
(function () {
  const S = window.SWITCH, cfg = S && S.cfg, E = window.hpEntries;
  if (!S || !cfg || !cfg.cp || !E) return;
  const ROOT_ID = 'hp-dash';
  const TOKEN = 'campuspress', WHO = 'Private page · site administrators only';
  const NOT_HERE = 'Not available on the University site';
  const HOUR_FIELDS = ['weekday_start', 'weekday_end', 'weekend_start', 'weekend_end', 'weekday2_start', 'weekday2_end', 'weekend2_start', 'weekend2_end'];
  const ANSWERS = ['gender', 'age_band', 'height_band', 'weight_band', 'sensitivity', 'email', 'lang'];
  const NOT_COLUMNS = new Set(['v', 'sent', 'queued', 'refused']);   // what the app adds to each entry's data

  /* ---- signed in from the start, with the buttons for what this site cannot do hidden ---- */
  try {
    sessionStorage.setItem('switch_token', TOKEN); sessionStorage.setItem('switch_email', WHO);
    sessionStorage.removeItem('switch_token_exp'); sessionStorage.removeItem('switch_refresh');
  } catch (e) {}   // a browser that blocks site storage shows the sign-in form instead; any email and password open the page
  const session = email => ({ access_token: TOKEN, token_type: 'bearer', expires_in: 86400, refresh_token: TOKEN, user: { email: email || WHO } });
  const hide = document.createElement('style');
  hide.textContent = '#who [data-act="pw"], #who [data-act="pw"] ~ [data-act="signout"], .pbtns [data-act="signout"], .profile .pact { display: none !important; }';
  (document.getElementById(ROOT_ID) || document.head).appendChild(hide);

  /* ---- reading the entries ----
   * The dashboard asks for everything at once (check-ins, participants, phones, PINs, three periods of points,
   * emails), so all of its calls find the same reading under way; a call after it has finished (Refresh, Try again)
   * reads again, and then only the entries that are new. While the page says "Loading", it shows how far the reading
   * has got. */
  const note = m => { const el = document.querySelector('#' + ROOT_ID + ' #app > .empty'); if (el) el.textContent = m; };
  // what went wrong, in words the dashboard shows as they are ("expired" or 401 would send it to its own sign-in form)
  function reason(e) {
    const m = String((e && e.message) || e || 'unknown error').trim().replace(/[\s.]+$/, '');
    if (/expired|\b401\b|JWT/i.test(m)) return 'The site did not let this browser read the entries: sign in to the site as an administrator again, then reload this page';
    if (/no entries list/i.test(m)) return 'The data page shows no entries: sign in to the site as an administrator, then reload this page';
    return 'The form entries could not be read: ' + m.replace(/^The /, 'the ');
  }
  let reading = null;
  function data() {
    if (reading) return reading;
    const p = reading = (async () => {
      const root = document.getElementById(ROOT_ID);
      let entries;
      try { entries = root ? await E.load(root, note) : null; } catch (e) { throw new Error(reason(e)); }
      if (!entries) throw new Error('This page names no data page to read the entries from');
      return build(entries);
    })();
    p.then(() => { reading = null; }, () => { reading = null; });
    return p;
  }

  /* ---- what the entries hold, in the database's shapes ---- */
  const when = d => (d && (d.queued || d.sent)) || '';             // when the phone made it (it may wait on the phone before it is sent)
  const newer = (a, b) => !!a && (!b || Date.parse(a) > Date.parse(b));
  const isObj = v => !!v && typeof v === 'object' && !Array.isArray(v);
  function build(entries) {
    const joinById = new Map(), joinByToken = new Map();
    entries.forEach(e => { if (e.kind === 'join' && isObj(e.data)) { if (e.id != null) joinById.set(e.id, e); if (e.data.join) joinByToken.set(e.data.join, e); } });
    const P = new Map(), rows = new Map(), phones = new Map(), contacts = new Map();
    const person = code => {
      if (!P.has(code)) P.set(code, { code, answers: {}, home: null, tz: null, pinSet: false, alias: null, colour: null, joinEntry: null,
        joinedAt: '', firstAt: '', changedAt: '', lastSeen: '', devices: new Set(), joined: false });
      return P.get(code);
    };
    // answers given or changed (only the keys present change); the home profile only when there is one
    const take = (p, d) => {
      if (!isObj(d)) return;
      ANSWERS.forEach(k => { if (Object.prototype.hasOwnProperty.call(d, k)) p.answers[k] = d[k]; });
      if (isObj(d.home) && Object.keys(d.home).length) p.home = Object.assign({}, d.home);
    };
    entries.forEach(e => {
      const d = isObj(e.data) ? e.data : {}, at = when(d);
      if (!e.participant) {
        if (e.kind === 'contact' && d.email) { const m = String(d.email).trim().toLowerCase(); if (m && !contacts.has(m)) contacts.set(m, { email: m, lang: d.lang === 'cy' ? 'cy' : 'en' }); }
        return;
      }
      const code = e.participant, p = person(code);
      if (e.device) p.devices.add(e.device);
      if (newer(d.sent, p.lastSeen)) p.lastSeen = d.sent;
      if (!p.firstAt && at) p.firstAt = at;
      if (e.kind === 'pin') {
        if (d.pin_check) p.pinSet = true;
        if (typeof d.alias === 'string' && d.alias) { p.alias = d.alias; p.colour = d.colour != null && !isNaN(d.colour) ? Number(d.colour) : 0; }
        if (d.join_entry != null && !isNaN(d.join_entry)) p.joinEntry = Number(d.join_entry);
        // the joining entry: the one the "pin" entry names by its number, or by the token the phone made when joining
        const j = (p.joinEntry != null && joinById.get(p.joinEntry)) || (d.join && joinByToken.get(d.join));
        if (j && !p.joined) { p.joined = true; take(p, j.data); if (j.data.tz) p.tz = j.data.tz; p.joinedAt = j.data.sent || p.joinedAt; }
        take(p, d.full);
        if (!p.joinedAt && isObj(d.full) && d.full.joined) p.joinedAt = d.full.joined;
      } else if (e.kind === 'profile') {
        if (isObj(d.full)) take(p, d.full); else { take(p, d.fields); take(p, { home: d.home }); }
        // a copy of the answers alone (sent once by phones that joined with an earlier app) is not a change
        if ((isObj(d.fields) && Object.keys(d.fields).length) || isObj(d.home)) p.changedAt = at || p.changedAt;
      } else if (e.kind === 'checkin' && d.client_id) {
        if (!rows.has(d.client_id)) {
          const r = {};
          Object.keys(d).forEach(k => { if (!NOT_COLUMNS.has(k)) r[k] = d[k]; });
          rows.set(d.client_id, Object.assign(r, { participant: code, id: e.id != null ? e.id : null, created_at: d.sent || d.ts || null, device: e.device || null }));
        }
      } else if (e.kind === 'reminder') {
        const k = code + '|' + (e.device || '');
        if (!phones.has(k)) {
          const ph = { participant: code, enabled: true, paused_until: null, settled_at: null, last_prompt_at: null, last_vote_at: null, tz: null };
          HOUR_FIELDS.forEach(f => { ph[f] = null; });
          phones.set(k, Object.assign(ph, { user_agent: null, created_at: at || null, updated_at: at || null }));
        }
        const ph = phones.get(k);
        ph.enabled = d.reminders !== 'off';
        ph.paused_until = d.paused_until || null;      // a new subscription starts unpaused
        if (d.tz) ph.tz = d.tz;
        if (isObj(d.hours)) HOUR_FIELDS.forEach(f => { ph[f] = d.hours[f] || null; });
        if (d.plat) ph.user_agent = d.plat === 'ios' ? 'iPhone (Home Screen app)' : 'Android or computer (reminders page)';
        if (at) ph.updated_at = at;
      }
    });

    const all = Array.from(rows.values()).sort((a, b) => String(b.ts).localeCompare(String(a.ts)) || (b.id || 0) - (a.id || 0));
    const rowsBy = new Map();
    all.forEach(r => {
      if (!rowsBy.has(r.participant)) rowsBy.set(r.participant, []);
      rowsBy.get(r.participant).push(r);
      const ph = phones.get(r.participant + '|' + (r.device || ''));   // the phone's newest check-in
      if (ph && newer(r.ts, ph.last_vote_at)) ph.last_vote_at = r.ts;
    });
    const people = Array.from(P.values()).sort((a, b) => a.code.localeCompare(b.code)).map(p => {
      const id = p.joinEntry != null ? p.joinEntry : E.entryOf(p.code), a = p.answers;
      const created = p.joinedAt || p.firstAt || null;
      return { code: p.code, alias: p.alias || E.aliasOf(id), alias_colour: p.alias ? p.colour : E.colourOf(id), lang: a.lang || null, approved: true,
        gender: a.gender || null, age_band: a.age_band || null, height_band: a.height_band || null, weight_band: a.weight_band || null,
        birth_year: null, height_cm: null, weight_kg: null, sensitivity: a.sensitivity || null, email: a.email || null, home: p.home,
        race_hidden: false, tz: p.tz || null, created_at: created, updated_at: p.changedAt || created, notified_at: null };
    });
    const pins = new Map(Array.from(P.values()).map(p => [p.code, { code: p.code, pin_set: p.pinSet, locked: false, devices: p.devices.size,
      last_seen: p.lastSeen || null, reset_pending: false }]));
    const scores = new Map();
    return {
      people, rows: all, rowsBy, pins,
      phones: Array.from(phones.values()).sort((a, b) => a.participant.localeCompare(b.participant)),
      contacts: Array.from(contacts.values()).sort((a, b) => a.email.localeCompare(b.email)),
      // each participant's points are worked out once per reading, for all three periods
      score: code => { if (!scores.has(code)) scores.set(code, S.score(rowsBy.get(code) || [])); return scores.get(code); }
    };
  }

  /* ---- the calls the dashboard makes ---- */
  const notHere = why => Promise.reject(new Error(NOT_HERE + ': ' + why));
  Object.assign(S, {
    async login(email) { return session(email); },
    async refresh() { return session(); },
    async logout() {},
    changePassword() { return notHere('this page has no password of its own (only the site’s administrators can open it)'); },
    async fetchAll() { return (await data()).rows.slice(); },
    async fetchParticipants() { return (await data()).people.map(p => Object.assign({}, p)); },
    async fetchContacts() { return (await data()).contacts.slice(); },
    async fetchPush() { return (await data()).phones.map(p => Object.assign({}, p)); },
    async signInInfo() { return new Map((await data()).pins); },
    async pointsTable(token, from, to) {
      const D = await data(), byCode = new Map(D.people.map(p => [p.code, p]));
      const codes = Array.from(new Set([...D.people.map(p => p.code), ...D.rowsBy.keys()])).sort();
      return codes.map(code => {
        const p = byCode.get(code), x = S.pointsIn(D.score(code), from || null, to || null);
        return { code, alias: p ? p.alias : E.aliasOf(E.entryOf(code)), race_hidden: false, approved: !!p,
          checkins: x.checkins, counted: x.counted, goal_days: x.goal_days, full_weeks: x.full_weeks, points: x.points };
      });
    },
    researcherRpc() { return notHere('this page only reads the form’s entries'); },
    setApproval() { return notHere('every participant takes part as soon as they join'); },
    approve() { return notHere('every participant takes part as soon as they join'); },
    removeParticipant() { return notHere('this page only reads the form’s entries'); },
    remove() { return notHere('this page only reads the form’s entries'); },
    resetPin() { return notHere('the team page shows a participant’s PIN (Show PIN), to tell them if they forget it'); },
    signOutDevices() { return notHere('a phone stays signed in until the participant signs out on it'); }
  });
})();
