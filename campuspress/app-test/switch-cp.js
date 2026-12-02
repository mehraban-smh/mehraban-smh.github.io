/* HomePulse on the University's CampusPress site (sites.swansea.ac.uk/homepulse): the check-in app's data layer.
 * Loaded after switch-api.js. It keeps window.SWITCH as the app knows it and replaces the calls that need a database
 * of the study's own:
 *
 *   Saving. Joining, every check-in, changes to the profile, signing in on another phone and the chosen reminder times
 *   are each sent as one entry of the site's HomePulse form (Formidable), posted to the form's page (cp.store) the
 *   way the form itself submits it. Only the site's administrators (the research team) can read the entries. The
 *   answers go into the form's "data" field as base64 of their JSON: WordPress removes backslashes and tags from
 *   what is posted, which would break the JSON.
 *
 *   Reading. Nothing personal comes back from the site. The participant's own check-ins, profile and points are
 *   kept on the phone, and go to another phone with a move link (moveLink, protected by the PIN). The one thing
 *   read back is the anonymous race board (cp.race): runner names and points, nothing else.
 *
 *   The participant ID is made from the number of the joining entry (codeOf): numbers never repeat, so neither do
 *   IDs (for the first 9000 entries of the form). The runner name comes from the same number (aliasOf). */
(function () {
  const S = window.SWITCH, cfg = S && S.cfg, CP0 = cfg && cfg.cp;
  if (!CP0) return;
  /* the form's and the race board's pages, next to the app's own page on whichever address the site is opened at
   * (homepulse.swansea.ac.uk for visitors, sites.swansea.ac.uk/homepulse for a signed-in editor) */
  const here = location.origin + (location.pathname.endsWith('/') ? location.pathname : location.pathname + '/');
  const CP = Object.assign({}, CP0, { store: new URL(CP0.store, here).href, race: new URL(CP0.race, here).href });
  const LS = {
    get(k) { try { return localStorage.getItem(k); } catch (e) { return null; } },
    set(k, v) { try { localStorage.setItem(k, v); } catch (e) {} },
    del(k) { try { localStorage.removeItem(k); } catch (e) {} },
    json(k) { try { return JSON.parse(localStorage.getItem(k) || 'null'); } catch (e) { return null; } },
    put(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) {} }
  };
  const F = CP.fields;                              // the form's field numbers: kind, participant, device, data, race
  const K = { profile: 'switch_cp_profile', sent: 'switch_cp_sent', rows: 'switch_cp_rows', outbox: 'switch_cp_outbox',
    pin: 'switch_cp_pin', device: 'switch_cp_device', move: 'switch_cp_move', join: 'switch_cp_join', tries: 'switch_cp_tries',
    cal: 'switch_cp_cal' };
  const STORE_KEY = 'switch_comfort_proto_v1';      // the app's own check-ins on this phone

  /* ---- participant ID and runner name from the joining entry's number ---- */
  const MOD = 9000, MUL = 4973, ADD = 2711;
  const INV = (() => { let [a, b, x0, x1] = [MUL, MOD, 1, 0]; while (b) { const q = Math.floor(a / b); [a, b] = [b, a - q * b]; [x0, x1] = [x1, x0 - q * x1]; } return ((x0 % MOD) + MOD) % MOD; })();
  const codeOf = id => String(1000 + (((id % MOD) * MUL + ADD) % MOD));
  const entryOf = code => ((((Number(code) - 1000 - ADD) % MOD + MOD) % MOD) * INV) % MOD;
  const NAMES = ['Red Kite', 'Puffin', 'Otter', 'Grey Seal', 'Dolphin', 'Curlew', 'Kingfisher', 'Badger', 'Brown Hare', 'Heron',
    'Oystercatcher', 'Barn Owl', 'Pine Marten', 'Red Fox', 'Wren', 'Robin', 'Gannet', 'Peregrine', 'Salmon', 'Dragonfly',
    'Chough', 'Shearwater', 'Hedgehog', 'Red Squirrel', 'Gower Pony', 'Lapwing', 'Skylark', 'Mute Swan', 'Seahorse', 'Cormorant',
    'Kestrel', 'Buzzard', 'Dipper', 'Stoat', 'Osprey', 'Merlin', 'Swallow', 'Dormouse', 'Porpoise', 'Razorbill'];
  const aliasOf = id => NAMES[id % NAMES.length] + (id >= NAMES.length ? ' ' + (Math.floor(id / NAMES.length) + 1) : '');
  const colourOf = id => id % 8;

  /* ---- small helpers ---- */
  const now = () => new Date().toISOString();
  const rnd = n => { const a = new Uint8Array(n); crypto.getRandomValues(a); return Array.from(a, b => b.toString(16).padStart(2, '0')).join(''); };
  const device = () => { let d = LS.get(K.device); if (!d) { d = 'd' + rnd(6); LS.set(K.device, d); } return d; };
  const utf8b64 = s => { const b = new TextEncoder().encode(s); let bin = ''; for (let i = 0; i < b.length; i += 0x8000) bin += String.fromCharCode.apply(null, b.subarray(i, i + 0x8000)); return btoa(bin); };
  const b64url = bytes => { let bin = ''; for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode.apply(null, bytes.subarray(i, i + 0x8000)); return btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, ''); };
  const unb64url = s => Uint8Array.from(atob(s.replace(/-/g, '+').replace(/_/g, '/') + '='.repeat((4 - s.length % 4) % 4)), c => c.charCodeAt(0));
  async function sha256(s) { const h = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(s)); return Array.from(new Uint8Array(h), b => b.toString(16).padStart(2, '0')).join(''); }
  const pinCheck = (code, pin) => sha256('homepulse|' + code + '|' + pin);
  const weakPin = p => /^(\d)\1{3}$/.test(p) || ['1234', '4321', '0123', '9876', '1212', '2580'].includes(p);
  const notSignedIn = () => Object.assign(new Error('Please sign in again'), { notSignedIn: true });
  const offline = () => Object.assign(new Error('Failed to fetch'), { offline: true });

  /* ---- sending one entry to the form ---- */
  let rcLoad = null;
  function recaptcha(key) {
    if (!rcLoad) rcLoad = new Promise((res, rej) => {
      if (window.grecaptcha && window.grecaptcha.execute) return res();
      const s = document.createElement('script');
      s.src = 'https://www.google.com/recaptcha/api.js?render=' + encodeURIComponent(key);
      s.async = true; s.onload = () => res(); s.onerror = () => { rcLoad = null; rej(offline()); };
      document.head.appendChild(s);
    }).then(() => new Promise(res => window.grecaptcha.ready(() => res(window.grecaptcha))));
    return rcLoad;
  }
  /* A fresh copy of the form for every entry: its hidden fields (the form's own security values) are filled in by the
   * site each time the page is made. A visitor's copy asks for a reCAPTCHA token too; a signed-in editor's does not. */
  async function freshForm() {
    let r;
    try { r = await fetch(CP.store + (CP.store.includes('?') ? '&' : '?') + 'hp=' + Date.now(), { credentials: 'same-origin', cache: 'no-store' }); }
    catch (e) { throw offline(); }
    if (!r.ok) throw Object.assign(new Error('The study site did not answer (' + r.status + ')'), { status: r.status });
    const html = await r.text();
    const doc = new DOMParser().parseFromString(html, 'text/html');
    const f = doc.querySelector('form.frm-show-form');
    if (!f) throw new Error('The study form is not available');
    const fields = [];
    f.querySelectorAll('input, textarea').forEach(i => { if (i.name) fields.push([i.name, i.type === 'hidden' ? i.value : '']); });
    const m = /recaptcha\/api\.js\?render=([\w-]+)/.exec(html);
    return { fields, token: f.getAttribute('data-token'), sitekey: m ? m[1] : null,
      captcha: !!f.querySelector('[name="item_meta[cp-recaptcha]"]') };
  }
  async function send(kind, participant, data, race, again) {
    const f = await freshForm();
    const fd = new FormData();
    f.fields.forEach(([n, v]) => fd.append(n, v));
    if (f.token) fd.set('antispam_token', f.token);
    fd.set('unique_id', Date.now().toString(36) + rnd(4));
    fd.set('item_meta[' + F.kind + ']', kind);
    fd.set('item_meta[' + F.participant + ']', participant || '');
    fd.set('item_meta[' + F.device + ']', device());
    fd.set('item_meta[' + F.data + ']', 'b64:' + utf8b64(JSON.stringify(Object.assign({ v: cfg.appVersion || '', sent: now() }, data || {}))));
    fd.set('item_meta[' + F.race + ']', race ? JSON.stringify(race) : '');
    if (f.captcha) {
      if (!f.sitekey) throw new Error('The study form could not be checked');
      const g = await recaptcha(f.sitekey);
      fd.set('item_meta[cp-recaptcha]', await g.execute(f.sitekey, { action: 'formidable' }));
    }
    let r;
    try { r = await fetch(CP.store, { method: 'POST', body: fd, credentials: 'same-origin' }); } catch (e) { throw offline(); }
    const html = await r.text();
    const m = /HPOK\s*(\d+)\s*HPEND/.exec(html);
    if (m) return { ok: true, id: Number(m[1]) };
    const doc = new DOMParser().parseFromString(html, 'text/html');
    const err = Array.from(doc.querySelectorAll('.frm_error_style, .frm_error')).map(e => e.textContent.trim()).filter(Boolean).join(' ')
      .replace(/^There was a problem with your submission\.\s*Errors are marked below\.\s*/i, '');
    if (!again && r.ok) return send(kind, participant, data, race, true);   // once more with a new copy of the form
    return { ok: false, status: r.status || 400, text: err || 'The study site did not accept this (' + r.status + ')' };
  }

  /* ---- what this phone holds ---- */
  const profile = () => LS.json(K.profile);
  function localVotes(code) {
    const st = LS.json(STORE_KEY) || {};
    return (st.votes || []).filter(v => v && v.p === code && !v.example && v.ts && v.id);
  }
  /* this participant's check-ins as the database would give them: the ones sent from this phone (with the time they
   * were sent), and the ones brought from another phone; unsent ones too when withUnsent */
  function rowsFor(code, withUnsent) {
    const sent = LS.json(K.sent) || {}, out = new Map();
    ((LS.json(K.rows) || {})[code] || []).forEach(r => { if (r && r.client_id) out.set(r.client_id, r); });
    localVotes(code).forEach(v => {
      if (sent[v.id]) out.set(v.id, Object.assign(S.toRecord(v, code), { created_at: sent[v.id] }));
      else if (withUnsent && !out.has(v.id)) out.set(v.id, S.toRecord(v, code));
    });
    return Array.from(out.values()).sort((a, b) => String(b.ts).localeCompare(String(a.ts)));
  }
  function meRow(code) {
    const p = profile();
    if (p && p.code === code) return Object.assign({ name: null, approved: true, race_hidden: false }, p);
    const id = entryOf(code);
    return { code, name: null, approved: true, race_hidden: false, alias: aliasOf(id), alias_colour: colourOf(id), lang: null, home: null };
  }
  function raceSnap(code, extra) {
    const me = meRow(code), rows = rowsFor(code, true);
    if (extra && !rows.some(r => r.client_id === extra.client_id)) rows.push(Object.assign({}, extra, { created_at: now() }));
    const sc = S.score(rows), w = S.period('week'), m = S.period('month');
    const pw = S.pointsIn(sc, w.from, w.to), pm = S.pointsIn(sc, m.from, m.to);
    return { a: me.alias, c: me.alias_colour, t: Date.now(), w: w.from, wp: pw.points, wc: pw.checkins, wg: pw.goal_days,
      m: m.from, mp: pm.points, mc: pm.checkins, mg: pm.goal_days };
  }

  /* ---- entries that wait on the phone until they are sent (everything but check-ins, which have the app's queue) ---- */
  function queueOut(kind, participant, data, race) {
    const q = LS.json(K.outbox) || [];
    q.push({ kind, participant, data, race: race || null, at: now() });
    LS.put(K.outbox, q);
    quietFlush();
  }
  let outBusy = null;
  function flushOutbox() {
    if (outBusy) return outBusy;
    outBusy = (async () => {
      for (;;) {
        const q = LS.json(K.outbox) || [];
        if (!q.length) return true;
        const it = q[0];
        let r; try { r = await send(it.kind, it.participant, Object.assign({ queued: it.at }, it.data), it.race); } catch (e) { return false; }
        if (!r.ok) return false;
        LS.put(K.outbox, (LS.json(K.outbox) || []).slice(1));
      }
    })().finally(() => { outBusy = null; });
    return outBusy;
  }
  const quietFlush = () => { flushOutbox().catch(() => {}); };

  /* ---- the race board: the newest figures of each runner, from the public race page ---- */
  let board = null, boardAt = 0;
  async function raceBoard() {
    if (board && Date.now() - boardAt < 60000) return board;
    const r = await fetch(CP.race + (CP.race.includes('?') ? '&' : '?') + 'hp=' + Date.now(), { credentials: 'same-origin', cache: 'no-store' });
    if (!r.ok) throw new Error('race ' + r.status);
    const doc = new DOMParser().parseFromString(await r.text(), 'text/html');
    const t = doc.querySelector('table.form_results');
    const latest = new Map();
    (t ? t.textContent : '').replace(/\{"a":"[^"{}]*"[^{}]*\}/g, s => {
      try { const x = JSON.parse(s); if (x && x.a && (!latest.has(x.a) || (x.t || 0) >= (latest.get(x.a).t || 0))) latest.set(x.a, x); } catch (e) {}
      return s;
    });
    board = Array.from(latest.values()); boardAt = Date.now();
    return board;
  }

  /* ---- the move link: everything of this participant on this phone, locked with their PIN ---- */
  async function keyFrom(pin, salt) {
    const base = await crypto.subtle.importKey('raw', new TextEncoder().encode('homepulse-move|' + pin), 'PBKDF2', false, ['deriveKey']);
    return crypto.subtle.deriveKey({ name: 'PBKDF2', salt, iterations: 200000, hash: 'SHA-256' }, base, { name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt']);
  }
  async function squeeze(bytes, how) {
    const stream = new Blob([bytes]).stream().pipeThrough(how === 'in' ? new CompressionStream('deflate-raw') : new DecompressionStream('deflate-raw'));
    return new Uint8Array(await new Response(stream).arrayBuffer());
  }
  async function moveLink(pin) {
    const code = S.participant();
    if (!code || !S.key()) throw notSignedIn();
    const pr = LS.json(K.pin), chk = await pinCheck(code, pin);
    if (pr && pr.code === code && pr.h !== chk) return { ok: false, wrong: true };
    const pending = S.pending().filter(r => r.participant === code).map(r => { const c = Object.assign({}, r); delete c.hold_until; return c; });
    const payload = { v: 1, code, profile: meRow(code), rows: rowsFor(code, false), pending,
      hours: LS.get('switch_hours'), cal: LS.json(K.cal), idSaved: LS.get('switch_id_saved') === code };
    const salt = crypto.getRandomValues(new Uint8Array(16)), iv = crypto.getRandomValues(new Uint8Array(12));
    const packed = await squeeze(new TextEncoder().encode(JSON.stringify(payload)), 'in');
    const ct = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, await keyFrom(pin, salt), packed));
    const all = new Uint8Array(salt.length + iv.length + ct.length); all.set(salt, 0); all.set(iv, 16); all.set(ct, 28);
    if (!pr || pr.code !== code) LS.put(K.pin, { code, h: chk });
    return { ok: true, link: location.origin + location.pathname + '#move=' + code + '.' + b64url(all), rows: payload.rows.length + pending.length };
  }
  async function openMove(blob, pin) {
    const all = unb64url(blob);
    const pt = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: all.slice(16, 28) }, await keyFrom(pin, all.slice(0, 16)), all.slice(28));
    return JSON.parse(new TextDecoder().decode(await squeeze(new Uint8Array(pt), 'out')));
  }
  /* a move link opened on this phone: kept until the participant signs in with the PIN; the app opens at Sign in */
  (function takeMoveLink() {
    const m = /^#move=(\d{4})\.([\w-]+)$/.exec(location.hash || '');
    if (!m) return;
    LS.put(K.move, { code: m[1], blob: m[2], at: now() });
    try { history.replaceState(null, '', location.pathname + '?start=signin'); } catch (e) {}
  })();

  /* ---- wrong PINs on this phone: five in a row, then a pause (15 minutes, then an hour, then a day) ---- */
  function triesFor(code) { const t = LS.json(K.tries); return t && t.code === code ? t : { code, n: 0, locks: 0, until: 0 }; }
  function wrongPin(code) {
    const t = triesFor(code); t.n++;
    if (t.n >= 5) { const wait = [15, 60, 1440][Math.min(t.locks, 2)]; t.locks++; t.n = 0; t.until = Date.now() + wait * 60000; LS.put(K.tries, t); return { status: 'locked', wait_min: wait, tries_left: 0 }; }
    LS.put(K.tries, t); return { status: 'wrong', tries_left: 5 - t.n };
  }
  function lockedFor(code) { const t = triesFor(code); return t.until > Date.now() ? Math.ceil((t.until - Date.now()) / 60000) : 0; }
  const signedRow = (code, extra) => Object.assign({ status: 'ok', tries_left: null, wait_min: null, code, name: null, is_new: false, approved: true,
    home: null, device_key: 'k' + rnd(16), pin_set: false, alias: meRow(code).alias, lang: null }, extra || {});

  /* ---- the calls the app makes ---- */
  Object.assign(S, {
    cp: { codeOf, entryOf, aliasOf, moveLink, flushOutbox, queueOut, pendingMove: () => LS.json(K.move), dropMove: () => LS.del(K.move),
      calendar: () => LS.json(K.cal), setCalendar(c) { LS.put(K.cal, c); const code = S.participant(); if (code && S.key()) queueOut('reminders', code, { times: c.times, how: c.how }); } },

    async register(fields) {
      const prev = LS.json(K.join);
      if (prev && prev.join && prev.join === fields.join && prev.code) {
        const pr = LS.json(K.pin);
        if (pr && pr.code === prev.code && pr.h !== await pinCheck(prev.code, fields.pin)) return { status: 'wrong', tries_left: 4 };
        return signedRow(prev.code, { is_new: true, home: fields.home || null, pin_set: true, lang: fields.lang || 'en', device_key: prev.key });
      }
      if (!/^\d{4}$/.test(fields.pin || '')) return { status: 'pin_needed' };
      if (weakPin(fields.pin)) return { status: 'weak_pin' };
      let tz = null; try { tz = Intl.DateTimeFormat().resolvedOptions().timeZone || null; } catch (e) {}
      const data = { gender: fields.gender || null, age_band: fields.age_band || null, height_band: fields.height_band || null,
        weight_band: fields.weight_band || null, sensitivity: fields.sensitivity || null, email: fields.email ? String(fields.email).trim().toLowerCase() : null,
        home: fields.home || null, lang: fields.lang === 'cy' ? 'cy' : 'en', join: fields.join || null, tz };
      const r = await send('join', '', data, null);
      if (!r.ok) throw new Error(r.text || 'Could not join');
      const code = codeOf(r.id), key = 'k' + rnd(16);
      LS.put(K.profile, { code, entry: r.id, approved: true, gender: data.gender, age_band: data.age_band, height_band: data.height_band,
        weight_band: data.weight_band, sensitivity: data.sensitivity, email: data.email, home: data.home, alias: aliasOf(r.id),
        alias_colour: colourOf(r.id), lang: data.lang, joined: now() });
      const chk = await pinCheck(code, fields.pin);
      LS.put(K.pin, { code, h: chk });
      LS.put(K.join, { join: data.join, code, key });
      queueOut('pin', code, { pin_check: chk, join_entry: r.id, join: data.join });   // ties the joining entry to the ID
      return signedRow(code, { is_new: true, home: data.home, pin_set: true, lang: data.lang, alias: aliasOf(r.id), device_key: key });
    },

    async signIn(code, pin) {
      code = String(code || '').replace(/\s+/g, '').toUpperCase();
      if (!/^\d{4}$/.test(pin || '')) return { status: 'pin_needed' };
      if (!/^\d{4}$/.test(code)) return { status: 'not_found' };
      const wait = lockedFor(code); if (wait) return { status: 'locked', wait_min: wait, tries_left: 0 };
      const chk = await pinCheck(code, pin), mv = LS.json(K.move);
      if (mv && mv.code === code) {                           // a move link from another phone: everything comes along
        let p; try { p = await openMove(mv.blob, pin); } catch (e) { return wrongPin(code); }
        LS.del(K.move); LS.del(K.tries);
        const prof = Object.assign({}, p.profile || {}, { code });
        LS.put(K.profile, prof);
        const rows = LS.json(K.rows) || {}; rows[code] = Array.isArray(p.rows) ? p.rows : []; LS.put(K.rows, rows);
        const queued = new Set(S.pending().map(r => r.client_id));
        (p.pending || []).forEach(r => { if (r && r.client_id && !queued.has(r.client_id)) S.queue(r); });
        if (p.hours) LS.set('switch_hours', p.hours);
        if (p.cal) LS.put(K.cal, p.cal);
        if (p.idSaved) LS.set('switch_id_saved', code);
        LS.put(K.pin, { code, h: chk });
        queueOut('signin', code, { moved: true, pin_check: chk, rows: rows[code].length });
        return signedRow(code, { home: prof.home || null, alias: prof.alias || meRow(code).alias, lang: prof.lang || null });
      }
      const pr = LS.json(K.pin);
      if (pr && pr.code === code) {                           // this phone knew this participant before
        if (pr.h !== chk) return wrongPin(code);
        LS.del(K.tries);
        const prof = profile();
        return signedRow(code, { home: prof && prof.code === code ? prof.home || null : null, lang: prof && prof.code === code ? prof.lang || null : null });
      }
      /* A phone without this participant's check-ins and no move link: it carries on under the ID. The PIN cannot be
       * checked here; the entry below lets the research team check it against the one chosen when joining. */
      const id = entryOf(code);
      LS.put(K.profile, { code, entry: id, approved: true, alias: aliasOf(id), alias_colour: colourOf(id), home: null, lang: null });
      LS.put(K.pin, { code, h: chk });
      queueOut('signin', code, { moved: false, pin_check: chk });
      return signedRow(code);
    },

    async myProfile() { const code = S.participant(); if (!code || !S.key()) throw notSignedIn(); return meRow(code); },
    async updateMyProfile(fields, home) {
      const code = S.participant(); if (!code || !S.key()) throw notSignedIn();
      const p = meRow(code);
      Object.keys(fields || {}).forEach(k => { p[k] = fields[k]; });
      if (home && typeof home === 'object') p.home = home;
      LS.put(K.profile, p);
      queueOut('profile', code, { fields: fields || {}, home: home || null });
      return p;
    },
    async addContact(email, lang) { queueOut('contact', '', { email, lang }); return true; },
    async myCheckins() { const code = S.participant(); if (!code || !S.key()) throw notSignedIn(); return rowsFor(code, false); },
    async myPoints() { const code = S.participant(); if (!code || !S.key()) throw notSignedIn(); return S.myPointsLocal(rowsFor(code, true)); },
    async race(period) {
      const code = S.participant(); if (!code || !S.key()) throw notSignedIn();
      const p = S.period(period), me = meRow(code), key = period === 'month' ? 'm' : 'w';
      const mine = S.pointsIn(S.score(rowsFor(code, true)), p.from, p.to);
      let runners = [];
      try {
        runners = (await raceBoard()).filter(x => x.a !== me.alias && x[key] === p.from)
          .map(x => ({ alias: x.a, colour: Number(x.c) || 0, points: Number(x[key + 'p']) || 0, checkins: Number(x[key + 'c']) || 0, goal_days: Number(x[key + 'g']) || 0, is_me: false }));
      } catch (e) {}
      runners.push({ alias: me.alias, colour: me.alias_colour || 0, points: mine.points, checkins: mine.checkins, goal_days: mine.goal_days, is_me: true });
      runners.forEach(r => { r.rank = 1 + runners.filter(o => o.points > r.points).length; });
      runners.sort((a, b) => a.rank - b.rank || (b.is_me ? 1 : 0) - (a.is_me ? 1 : 0) || a.alias.localeCompare(b.alias));
      const mr = runners.find(r => r.is_me);
      return { period: p.period, from: p.from, to: p.to, target: p.target, total: runners.length,
        me: { alias: me.alias, colour: me.alias_colour || 0, points: mr.points, rank: mr.rank, hidden: false }, runners };
    },
    async setRaceHidden() { return false; },
    async forgetDevice() { quietFlush(); },
    async approval(code) { return /^\d{4}$/.test(String(code || '')) ? { approved: true } : null; },
    async saveSubscription() { return false; },
    async updateSchedule() { return null; },
    async insert(record) {
      if (!S.key()) return { ok: false, status: 0, verdict: 'not_signed_in' };
      const rec = Object.assign({}, record);
      ['comfort', 'comfort_score', 'humidity', 'air_pref', 'hold_until'].forEach(k => { delete rec[k]; });
      let r;
      try { r = await send('checkin', rec.participant, rec, raceSnap(rec.participant, rec)); }
      catch (e) { if (e.offline) throw e; return { ok: false, status: e.status || 500, text: e.message }; }
      if (!r.ok) return { ok: false, status: r.status, text: r.text };
      const sent = LS.json(K.sent) || {}; sent[rec.client_id] = now(); LS.put(K.sent, sent);
      board = null;
      quietFlush();
      return { ok: true, status: 200, verdict: 'ok' };
    },
    async keyed() { throw notSignedIn(); },
    async rpcRow() { throw new Error('Not available on this site'); }
  });

  window.addEventListener('online', quietFlush);
  setTimeout(quietFlush, 4000);
})();
