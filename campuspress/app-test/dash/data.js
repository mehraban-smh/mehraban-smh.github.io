/* HomePulse research dashboard on the University's CampusPress site: the data. The study's records are the HomePulse
 * form's entries, read from the private data page named by the page root's data-src with cp-entries.js (which keeps
 * one copy in the browser for this page and the team page, so a visit reads only the entries that are new). This
 * file turns them into what the dashboard shows, in the study database's shapes, so the downloads keep the columns
 * they have always had.
 *
 * window.hpDash:
 *   load(root, note)  the study data (below). note(text) is told how far the reading has got
 *                     ("Reading entries… 1,200 of 32,015"). Rejects with an Error whose message says what to do.
 *   probe(root, have) true when the data page has entries the last load did not have (one small request: the
 *                     entries after the newest one read, and the form's entry count), for the automatic refresh
 *   reason(error)     the words for a failed reading
 *
 * The data:
 *   people    one per participant ID with entries: the answers given when joining (the joining entry, which the "pin"
 *             entry ties to the ID), then every change in order (profile entries, and the full copy of the answers
 *             some entries carry). The runner name and colour come from the "pin" entry (from the joining entry's
 *             number before 4 Dec 2026, as in the app). created_at: when the phone joined; updated_at: the last
 *             change of answers; tz: the phone's time zone when joining. Every participant takes part as soon as
 *             they join (approved is always true).
 *   rows      every check-in, once per client_id (the first one sent), with the database's columns; id is the entry
 *             number, created_at the time the phone sent it (as the app counts it for the points) and device the
 *             phone that sent it
 *   phones    one per phone with reminder entries (the newest decides): on or off, paused until, the home hours, the
 *             time zone, iPhone or Android/computer, and the phone's newest check-in
 *   pins      per participant: PIN set, the PIN itself (kept in the "pin" entry since 4 Dec 2026), the phones that
 *             sent entries for them, when they were last seen, and their sign-ins on other phones (with whether the
 *             PIN matched the one chosen when joining)
 *   contacts  the emails of the contact entries (the separate list, with no participant ID)
 *   joining   joining entries no "pin" entry has claimed yet (someone who started joining and has not finished)
 *   score(code)  the participant's points worked out once (switch-api.js score, the app's own rules)
 *   total, maxId, count  the entries read, the newest entry's number, and the form's entry count at the reading */
(function () {
  'use strict';
  const S = window.SWITCH, E = window.hpEntries;
  if (!S || !E) return;
  const HOUR_FIELDS = ['weekday_start', 'weekday_end', 'weekend_start', 'weekend_end', 'weekday2_start', 'weekday2_end', 'weekend2_start', 'weekend2_end'];
  const ANSWERS = ['gender', 'age_band', 'height_band', 'weight_band', 'sensitivity', 'email', 'lang'];
  const NOT_COLUMNS = new Set(['v', 'sent', 'queued', 'refused']);   // what the app adds to each entry's data

  function reason(e) {
    const m = String((e && e.message) || e || 'unknown error').trim().replace(/[\s.]+$/, '');
    if (/expired|\b40[13]\b|JWT/i.test(m)) return 'The site did not let this browser read the entries. Sign in to the site as an administrator again, then reload this page.';
    if (/no entries list/i.test(m)) return 'The data page shows no entries. Sign in to the site as an administrator, then reload this page.';
    if (/\b404\b/.test(m)) return 'The data page was not found (404). Check that the private data page is published, then reload this page.';
    if (/failed to fetch|network|load failed/i.test(m)) return 'The site could not be reached. Check the connection, then try again.';
    return 'The form entries could not be read: ' + m.replace(/^The /, 'the ') + '.';
  }

  const when = d => (d && (d.queued || d.sent)) || '';             // when the phone made it (it may wait on the phone before it is sent)
  const newer = (a, b) => !!a && (!b || Date.parse(a) > Date.parse(b));
  const isObj = v => !!v && typeof v === 'object' && !Array.isArray(v);

  function build(entries) {
    const joinById = new Map(), joinByToken = new Map(), claimed = new Set();
    entries.forEach(e => { if (e.kind === 'join' && isObj(e.data)) { if (e.id != null) joinById.set(e.id, e); if (e.data.join) joinByToken.set(e.data.join, e); } });
    const P = new Map(), rows = new Map(), phones = new Map(), contacts = new Map();
    let maxId = 0;
    const person = code => {
      if (!P.has(code)) P.set(code, { code, answers: {}, home: null, tz: null, pinSet: false, pinCheck: null, pin: null, alias: null, colour: null, joinEntry: null,
        joinedAt: '', firstAt: '', changedAt: '', lastSeen: '', devices: new Set(), joined: false, signins: [] });
      return P.get(code);
    };
    // answers given or changed (only the keys present change); the home profile only when there is one
    const take = (p, d) => {
      if (!isObj(d)) return;
      ANSWERS.forEach(k => { if (Object.prototype.hasOwnProperty.call(d, k)) p.answers[k] = d[k]; });
      if (isObj(d.home) && Object.keys(d.home).length) p.home = Object.assign({}, d.home);
    };
    entries.forEach(e => {
      if (e.id > maxId) maxId = e.id;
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
        if (d.pin_check) { p.pinSet = true; p.pinCheck = d.pin_check; }
        if (d.pin != null && d.pin !== '') p.pin = String(d.pin);
        if (typeof d.alias === 'string' && d.alias) { p.alias = d.alias; p.colour = d.colour != null && !isNaN(d.colour) ? Number(d.colour) : 0; }
        if (d.join_entry != null && !isNaN(d.join_entry)) p.joinEntry = Number(d.join_entry);
        // the joining entry: the one the "pin" entry names by its number, or by the token the phone made when joining
        const j = (p.joinEntry != null && joinById.get(p.joinEntry)) || (d.join && joinByToken.get(d.join));
        if (j) claimed.add(j.id);
        if (j && !p.joined) { p.joined = true; take(p, j.data); if (j.data.tz) p.tz = j.data.tz; p.joinedAt = j.data.sent || p.joinedAt; }
        take(p, d.full);
        if (!p.joinedAt && isObj(d.full) && d.full.joined) p.joinedAt = d.full.joined;
      } else if (e.kind === 'profile') {
        if (isObj(d.full)) take(p, d.full); else { take(p, d.fields); take(p, { home: d.home }); }
        // a copy of the answers alone (sent once by phones that joined with an earlier app) is not a change
        if ((isObj(d.fields) && Object.keys(d.fields).length) || isObj(d.home)) p.changedAt = at || p.changedAt;
      } else if (e.kind === 'signin') {
        p.signins.push({ at: d.sent || '', device: e.device || '', check: d.pin_check || null, back: isObj(d.brought_back) ? d.brought_back : null });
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
      // the same columns as the study database's participants table (the downloads list them)
      return { code: p.code, alias: p.alias || E.aliasOf(id), alias_colour: p.alias ? p.colour : E.colourOf(id), lang: a.lang || null, approved: true,
        gender: a.gender || null, age_band: a.age_band || null, height_band: a.height_band || null, weight_band: a.weight_band || null,
        birth_year: null, height_cm: null, weight_kg: null, sensitivity: a.sensitivity || null, email: a.email || null, home: p.home,
        race_hidden: false, tz: p.tz || null, created_at: created, updated_at: p.changedAt || created, notified_at: null };
    });
    const pins = new Map(Array.from(P.values()).map(p => [p.code, {
      code: p.code, pin_set: p.pinSet, pin: p.pin, locked: false, devices: p.devices.size, last_seen: p.lastSeen || null, reset_pending: false,
      signins: p.signins.map(s => ({ at: s.at, device: s.device, back: s.back, ok: p.pinCheck && s.check ? s.check === p.pinCheck : null }))
    }]));
    let joining = 0, joiningAt = '';
    joinById.forEach((j, id) => { if (!claimed.has(id)) { joining++; if (newer(j.data.sent, joiningAt)) joiningAt = j.data.sent; } });
    const scores = new Map();
    return {
      people, rows: all, rowsBy, pins,
      phones: Array.from(phones.values()).sort((a, b) => a.participant.localeCompare(b.participant)),
      contacts: Array.from(contacts.values()).sort((a, b) => a.email.localeCompare(b.email)),
      joining, joiningAt, total: entries.length, maxId,
      // each participant's points are worked out once per reading, for every period
      score: code => { if (!scores.has(code)) scores.set(code, S.score(rowsBy.get(code) || [])); return scores.get(code); }
    };
  }

  async function load(root, note) {
    let entries;
    try { entries = await E.load(root, note || (() => {})); } catch (e) { throw new Error(reason(e)); }
    if (!entries) throw new Error('This page names no data page to read the entries from.');
    const D = build(entries);
    // the form's entry count the data page gave (cp-entries.js keeps it), for the next probe
    try { const c = localStorage.getItem('homepulse-team-count ' + new URL(root.dataset.src, location.href).pathname); D.count = c == null ? null : Number(c); } catch (e) { D.count = null; }
    return D;
  }

  /* Anything new since the last reading? The data page lists the entries after ?after=, and says how many the form
   * has: a new entry shows in the list, a deleted one in the count. */
  async function probe(root, have) {
    const src = root && root.dataset.src;
    if (!src || !have) return true;
    const r = await fetch(src + (src.includes('?') ? '&' : '?') + 'after=' + have.maxId + '&hp=' + Date.now(), { credentials: 'same-origin', cache: 'no-store' });
    if (!r.ok) throw new Error(reason(new Error('The data page answered ' + r.status)));
    const txt = (await r.text()).replace(/<[^>]*>/g, '');
    if (!/HPTSTART|HPTEND0/.test(txt)) throw new Error(reason(new Error('no entries list')));
    const c = /HPTCOUNT\s*([\d,]+)\s*HPTCOUNTEND/.exec(txt);
    return /HPT\|\d+\|/.test(txt) || (c != null && Number(c[1].replace(/,/g, '')) !== (have.count != null ? have.count : have.total));
  }

  window.hpDash = { load, probe, reason, build };
})();
