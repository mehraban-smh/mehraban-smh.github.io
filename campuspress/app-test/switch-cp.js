/* HomePulse on the University's CampusPress site (sites.swansea.ac.uk/homepulse): the check-in app's data layer.
 * Loaded after switch-api.js. It keeps window.SWITCH as the app knows it and replaces the calls that need a database
 * of the study's own:
 *
 *   Saving. Joining, every check-in, changes to the profile, signing in again and the reminder settings are each
 *   sent as one entry of the site's HomePulse form (Formidable), posted to the form's page (cp.store) the way the
 *   form itself submits it. Only the site's administrators (the research team) can read the entries. The answers go
 *   into the form's "data" field as "x:" and the hex of their JSON (UTF-8): WordPress removes backslashes and tags
 *   from what is posted, which would break the JSON, and the form's spam check (Formidable's denylist) refuses an
 *   entry holding any of some 66,000 short spam words anywhere in it, which long base64 text holds by chance (one
 *   check-in in four); none of those words can be made of 0-9 and a-f. Entries from before 3 Dec 2026 have "b64:" and
 *   base64 instead.
 *
 *   Reminders. What the hourly reminder sender needs (the phone's push subscription, home hours, time zone, pause,
 *   and the time of each check-in) also goes into the form's "reminder" field, locked so that only the sender can
 *   read it (seal() below); the sender reads that column from a public page (cp.remind) and keeps nothing itself.
 *
 *   Reading. Every entry sent for a participant carries a lock made from their participant ID and PIN (lockOf). The
 *   page cp.mine shows a participant's own entries only to an address with that lock, so signing in on another
 *   phone (or after the app was removed) brings back their answers, check-ins and home hours, and the check-ins of
 *   their other devices come in on every pull (readMine). The anonymous race board (cp.race) is read as well:
 *   runner names and points, nothing else.
 *
 *   The participant ID is made from the number of the joining entry (codeOf). Entry numbers never repeat, but IDs
 *   repeat every 9000 entries, so from entry 9000 on a new ID is first checked against the IDs in use (idTaken), and
 *   the app joins again with a new entry if it is taken. The runner name comes from the joining order: the form's
 *   answer to a joining entry counts the joining entries before it (HPR...HPRE), so names stay short ("Otter",
 *   then "Otter 2" after the first 40) however many check-ins there are. The name and the PIN go into the "pin"
 *   entry, so the research team can tell a participant their PIN, and signing in on another phone brings the name
 *   back. */
(function () {
  const S = window.SWITCH, cfg = S && S.cfg, CP0 = cfg && cfg.cp;
  if (!CP0) return;
  /* the form's and the race board's pages, next to the app's own page on whichever address the site is opened at
   * (homepulse.swansea.ac.uk for visitors, sites.swansea.ac.uk/homepulse for a signed-in editor) */
  const here = location.origin + (location.pathname.endsWith('/') ? location.pathname : location.pathname + '/');
  const CP = Object.assign({}, CP0, { store: new URL(CP0.store, here).href, race: new URL(CP0.race, here).href,
    mine: CP0.mine ? new URL(CP0.mine, here).href : null });
  const LS = {
    get(k) { try { return localStorage.getItem(k); } catch (e) { return null; } },
    set(k, v) { try { localStorage.setItem(k, v); } catch (e) {} },
    del(k) { try { localStorage.removeItem(k); } catch (e) {} },
    json(k) { try { return JSON.parse(localStorage.getItem(k) || 'null'); } catch (e) { return null; } },
    put(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) {} }
  };
  const F = CP.fields;                              // the form's field numbers: kind, participant, device, data, race, reminder, lock
  const K = { profile: 'switch_cp_profile', sent: 'switch_cp_sent', rows: 'switch_cp_rows', outbox: 'switch_cp_outbox',
    pin: 'switch_cp_pin', device: 'switch_cp_device', join: 'switch_cp_join', tries: 'switch_cp_tries',
    dt: 'switch_cp_rem_token', remLast: 'switch_cp_rem_last', pushBack: 'switch_cp_push_back',
    rc: 'switch_cp_rc', refused: 'switch_cp_refused', lastErr: 'switch_cp_last_error',
    copied: 'switch_cp_copied', hoursBack: 'switch_cp_hours_back', profAt: 'switch_cp_prof_at', mineMax: 'switch_cp_mine_max' };
  const STORE_KEY = 'switch_comfort_proto_v1';      // the app's own check-ins on this phone

  /* ---- participant ID from the joining entry's number; runner name from the joining order (or, for participants
   * who joined before 4 Dec 2026, from the joining entry's number) ---- */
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
  const utf8hex = s => Array.from(new TextEncoder().encode(s), b => b.toString(16).padStart(2, '0')).join('');
  const unhex = s => new TextDecoder().decode(Uint8Array.from(s.match(/../g) || [], h => parseInt(h, 16)));
  async function sha256(s) { const h = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(s)); return Array.from(new Uint8Array(h), b => b.toString(16).padStart(2, '0')).join(''); }
  const pinCheck = (code, pin) => sha256('homepulse|' + code + '|' + pin);
  const weakPin = p => /^(\d)\1{3}$/.test(p) || ['1234', '4321', '0123', '9876', '1212', '2580'].includes(p);
  const notSignedIn = () => Object.assign(new Error('Please sign in again'), { notSignedIn: true });
  const offline = () => Object.assign(new Error('Failed to fetch'), { offline: true });

  /* ---- the reminder records: locked for the hourly sender ----
   * The sender reads them from a public page (cp.remind lists the form's "reminder" column), so each record is
   * locked with the sender's public key (cp.remKey): ECDH with a fresh P-256 key per record, HKDF-SHA256 (salt: that
   * key, info "homepulse-reminder-v1") and AES-GCM. Only the sender can open them (remkey.js / cp-send.js). A record:
   * { v: 1, c: participant ID, k: 'sub' | 'sched' | 'ci', at, dt, ... }. dt is a random token of this phone: the
   * sender takes schedules and check-ins only with the dt of the participant's newest phone subscription, and a new
   * subscription only with the same PIN check (pc) as the participant's first one, so nobody can switch off or take
   * over someone else's reminders. */
  const b64url = bytes => { let bin = ''; for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode.apply(null, bytes.subarray(i, i + 0x8000)); return btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, ''); };
  const unb64url = s => Uint8Array.from(atob(s.replace(/-/g, '+').replace(/_/g, '/') + '='.repeat((4 - s.length % 4) % 4)), c => c.charCodeAt(0));
  async function seal(obj) {
    const subtle = crypto.subtle;
    const pub = await subtle.importKey('raw', unb64url(CP.remKey), { name: 'ECDH', namedCurve: 'P-256' }, false, []);
    const eph = await subtle.generateKey({ name: 'ECDH', namedCurve: 'P-256' }, true, ['deriveBits']);
    const ephRaw = new Uint8Array(await subtle.exportKey('raw', eph.publicKey));
    const shared = await subtle.deriveBits({ name: 'ECDH', public: pub }, eph.privateKey, 256);
    const hk = await subtle.importKey('raw', shared, 'HKDF', false, ['deriveKey']);
    const key = await subtle.deriveKey({ name: 'HKDF', hash: 'SHA-256', salt: ephRaw, info: new TextEncoder().encode('homepulse-reminder-v1') }, hk, { name: 'AES-GCM', length: 256 }, false, ['encrypt']);
    const iv = crypto.getRandomValues(new Uint8Array(12));
    const ct = new Uint8Array(await subtle.encrypt({ name: 'AES-GCM', iv }, key, new TextEncoder().encode(JSON.stringify(obj))));
    const all = new Uint8Array(65 + 12 + ct.length); all.set(ephRaw, 0); all.set(iv, 65); all.set(ct, 77);
    return 'r1.' + b64url(all);
  }
  const remToken = () => LS.get(K.dt);
  const remRec = (code, k, extra) => Object.assign({ v: 1, c: code, k, at: now(), dt: remToken() }, extra || {});
  /* back from the reminders page on Android (mehraban.uk/switch/remind/): #push=ok.<subscription> | denied | unsupported | error */
  (function takePushReturn() {
    const m = /^#push=([\w.-]+)$/.exec(location.hash || '');
    if (!m) return;
    LS.put(K.pushBack, { v: m[1], at: now() });
    try { history.replaceState(null, '', location.pathname + location.search); } catch (e) {}
  })();

  /* ---- sending one entry to the form ----
   * reCAPTCHA scores a visit by what it has seen of it, so it is loaded when the app opens (below) and never asked for
   * a token in its first RC_SETTLE_MS: an entry sent the moment the app opens (one left from last time) waits a little. */
  const RC_SETTLE_MS = 8000;
  let rcLoad = null, rcAt = 0, rcKey = null;
  function recaptcha(key) {
    // one reCAPTCHA key per page load: if the site's key changes while the app is open, the next opening loads the new one
    if (rcLoad && rcKey && key !== rcKey) return Promise.reject(new Error('the site’s reCAPTCHA has changed: close the app and open it again'));
    rcKey = key;
    if (!rcLoad) rcLoad = new Promise((res, rej) => {
      if (window.grecaptcha && window.grecaptcha.execute) return res();
      const s = document.createElement('script');
      s.src = 'https://www.google.com/recaptcha/api.js?render=' + encodeURIComponent(key);
      s.async = true; s.onload = () => res(); s.onerror = () => { rcLoad = null; rej(offline()); };
      document.head.appendChild(s);
    }).then(() => new Promise(res => window.grecaptcha.ready(() => { if (!rcAt) rcAt = Date.now(); res(window.grecaptcha); })));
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
    /* Two kinds of reCAPTCHA (v3, invisible): the form's own Captcha field (Formidable's, with the site's own key and
     * threshold; its key is on the field and its token goes in g-recaptcha-response), or, when the form has none, the
     * one CampusPress adds to every form (its key in the api.js address, its token in item_meta[cp-recaptcha]). */
    const m = /recaptcha\/api\.js\?render=([\w-]+)/.exec(html);
    const own = f.querySelector('.frm-g-recaptcha[data-sitekey], .g-recaptcha[data-sitekey]');
    const cp = !!f.querySelector('[name="item_meta[cp-recaptcha]"]');
    const sitekey = own ? own.getAttribute('data-sitekey') : cp && m ? m[1] : null, captcha = !!own || cp;
    if (captcha && sitekey) LS.set(K.rc, sitekey); else if (!captcha) LS.del(K.rc);   // for loading it early next time
    return { fields, token: f.getAttribute('data-token'), sitekey, captcha, own: !!own, cp };
  }
  /* The site checks a visitor's entry with Google reCAPTCHA, which now and then refuses a real person ("This
   * submission could not be verified"): such a refusal comes back with verify: true, and the entry stays where it was
   * (the app's queue, or the outbox below) to be sent again. The number of refusals since the last entry that went
   * through goes into the next one's data (refused), so the team can see how often it happens. */
  /* The last reason an entry did not go through (the site's own words where it gave some), shown on the phone with
   * the entries still waiting, so the research team can see what is happening on a participant's phone. */
  const noteErr = (stage, status, text) => LS.put(K.lastErr, { at: now(), stage, status: status || 0, text: String(text || '').replace(/\s+/g, ' ').trim().slice(0, 240) });
  async function send(kind, participant, data, race, rem, again) {
    const sealed = rem && F.reminder && CP.remKey ? await seal(rem) : '';
    let f;
    try { f = await freshForm(); } catch (e) { noteErr('form', e.status, e.offline ? 'No connection to the University site' : e.message); throw e; }
    const refused = Number(LS.get(K.refused)) || 0;
    const fd = new FormData();
    f.fields.forEach(([n, v]) => fd.append(n, v));
    if (f.token) fd.set('antispam_token', f.token);
    fd.set('unique_id', Date.now().toString(36) + rnd(4));
    fd.set('item_meta[' + F.kind + ']', kind);
    fd.set('item_meta[' + F.participant + ']', participant || '');
    fd.set('item_meta[' + F.device + ']', device());
    fd.set('item_meta[' + F.data + ']', 'x:' + utf8hex(JSON.stringify(Object.assign({ v: cfg.appVersion || '', sent: now() }, refused ? { refused } : {}, data || {}))));
    fd.set('item_meta[' + F.race + ']', race ? JSON.stringify(race) : '');
    if (F.reminder) fd.set('item_meta[' + F.reminder + ']', sealed);
    if (F.lock) { const pr = participant ? LS.json(K.pin) : null; fd.set('item_meta[' + F.lock + ']', pr && pr.code === participant ? 'L' + await lockOf(pr.h) : ''); }
    if (f.captcha) {
      if (!f.sitekey) throw new Error('The study form could not be checked');
      let tok;
      try {
        const g = await recaptcha(f.sitekey), wait = rcAt + RC_SETTLE_MS - Date.now();
        if (wait > 0) await new Promise(res => setTimeout(res, wait));
        tok = await g.execute(f.sitekey, { action: 'formidable' });
      } catch (e) { noteErr('captcha', 0, 'Google reCAPTCHA did not load or answer' + (e && e.message && !e.offline ? ': ' + e.message : '')); throw e; }
      if (!tok) noteErr('captcha', 0, 'Google reCAPTCHA gave no token');
      fd.set(f.own ? 'g-recaptcha-response' : 'item_meta[cp-recaptcha]', tok || '');
    }
    let r;
    try { r = await fetch(CP.store, { method: 'POST', body: fd, credentials: 'same-origin' }); } catch (e) { noteErr('post', 0, 'No connection to the University site'); throw offline(); }
    const html = await r.text();
    const m = /HPOK\s*(\d+)\s*HPEND/.exec(html), rk = /HPR\s*(j*)\s*HPRE/.exec(html);
    // rank: how many joining entries came before this one (only in the answer to a joining entry)
    if (m) { LS.del(K.refused); LS.del(K.lastErr); return { ok: true, id: Number(m[1]), rank: rk ? rk[1].length : null }; }
    const doc = new DOMParser().parseFromString(html, 'text/html');
    const err = Array.from(doc.querySelectorAll('.frm_error_style, .frm_error')).map(e => e.textContent.trim()).filter(Boolean).join(' ')
      .replace(/^There was a problem with your submission\.\s*Errors are marked below\.\s*/i, '');
    const verify = /could not be verified/i.test(err);
    if (verify) LS.set(K.refused, String(refused + 1));
    noteErr('reply', r.status, err || (r.status + ' ' + (doc.title || '') + ' ' + ((doc.body && doc.body.textContent) || '').slice(0, 160)));
    /* once more with a new copy of the form (not after a reCAPTCHA refusal: the app tries those again a little later).
     * After a spam refusal up to three times: the data field cannot hold a spam word (utf8hex above), but the locked
     * reminder record is random base64 (the sender reads it so), which holds one by chance now and then (about one
     * record in ten); it comes out different every time it is locked, which each try does. */
    const tries = Number(again) || 0, spam = /spam/i.test(err);
    if (r.ok && !verify && tries < (spam ? 3 : 1)) return send(kind, participant, data, race, rem, tries + 1);
    return { ok: false, status: r.status || 400, text: err || 'The study site did not accept this (' + r.status + ')', verify };
  }

  /* ---- reading back the participant's own entries ----
   * The lock on each entry (the form's "lock" field) is 'L' and SHA-256 of 'homepulse-lock|' and the PIN check, so only
   * someone with the participant ID and the PIN can make it. The page cp.mine has two Formidable Views: the first lists
   * the entries whose lock is 'L' and the k in the page's address ("HPM|entry|kind|data|HPE" each, "HPNONE" when
   * there are none, and nothing without the right k); the second says "HPX" when the participant "who" has locked entries
   * at all ("HPNOX" when not), which tells a wrong PIN from a participant with nothing locked yet. */
  const lockOf = h => sha256('homepulse-lock|' + h);
  const unb64 = s => new TextDecoder().decode(Uint8Array.from(atob(s), c => c.charCodeAt(0)));
  const undata = (b64, hex) => JSON.parse(hex ? unhex(hex) : unb64(b64));     // "b64:..." (older entries) or "x:..."
  /* after: only the entries after that entry number (the ones this phone has not read yet); 0 for all of them */
  async function readMine(code, h, after) {
    if (!CP.mine) return null;
    const k = await lockOf(h);
    let r;
    try { r = await fetch(CP.mine + (CP.mine.includes('?') ? '&' : '?') + 'who=' + encodeURIComponent(code) + '&k=' + k + '&after=' + (Number(after) || 0) + '&hp=' + Date.now(), { credentials: 'same-origin', cache: 'no-store' }); }
    catch (e) { throw offline(); }
    if (!r.ok) throw Object.assign(new Error('The study site did not answer (' + r.status + ')'), { status: r.status });
    const doc = new DOMParser().parseFromString(await r.text(), 'text/html');
    const txt = (doc.body && doc.body.textContent) || '';
    if (!/HPNONE|HPM\|/.test(txt)) throw new Error('The study site could not be read');
    const entries = [], re = /HPM\|(\d+)\|([\w-]+)\|\s*(?:b64:([A-Za-z0-9+/=]+)|x:([0-9a-f]+))\s*\|HPE/g;
    for (let m; (m = re.exec(txt));) { try { entries.push({ id: Number(m[1]), kind: m[2], data: undata(m[3], m[4]) }); } catch (e) {} }
    entries.sort((a, b) => a.id - b.id);
    return { entries, any: /HPX/.test(txt) };
  }
  /* whether a participant ID already has entries (a new ID from entry 9000 on can repeat an earlier one); when the
   * site cannot be read, the ID is taken as free, as before */
  async function idTaken(code) {
    if (!CP.mine) return false;
    try {
      const r = await fetch(CP.mine + (CP.mine.includes('?') ? '&' : '?') + 'who=' + encodeURIComponent(code) + '&hp=' + Date.now(), { credentials: 'same-origin', cache: 'no-store' });
      return r.ok && /HPX/.test(await r.text());
    } catch (e) { return false; }
  }
  const newestId = entries => entries.reduce((n, e) => Math.max(n, e.id || 0), 0);
  /* what the entries hold, oldest first: the answers (the newest full copy, then any changes after it), the check-ins
   * (as the database would give them) and the newest home hours */
  const hasAnswers = p => !!(p && (p.gender || (p.home && typeof p.home === 'object' && Object.keys(p.home).length)));
  const copyOf = p => { const c = Object.assign({}, p); ['code', 'entry', 'approved', 'name', 'race_hidden', 'alias', 'alias_colour'].forEach(k => { delete c[k]; }); return c; };
  function fromMine(code, entries) {
    let prof = null, hours = null, profAt = '', alias = null, colour = null, joinEntry = null;
    const rows = new Map();
    entries.forEach(({ kind, data: d }) => {
      if (!d || typeof d !== 'object') return;
      if (kind === 'pin') {              // the runner name (from 4 Dec 2026) and the joining entry's number
        if (typeof d.alias === 'string' && d.alias) alias = d.alias;
        if (d.colour != null && !isNaN(d.colour)) colour = Number(d.colour);
        if (d.join_entry != null && !isNaN(d.join_entry)) joinEntry = Number(d.join_entry);
      }
      if (kind === 'join') {             // the answers as given when joining (an entry locked afterwards by the research team)
        prof = { home: d.home || null, lang: d.lang || null, joined: d.sent || null };
        ['gender', 'age_band', 'height_band', 'weight_band', 'sensitivity', 'email'].forEach(k => { if (d[k] !== undefined) prof[k] = d[k]; });
        profAt = d.queued || d.sent || profAt;
      }
      if (d.full && typeof d.full === 'object') { prof = Object.assign({}, d.full); profAt = d.queued || d.sent || profAt; }
      else if (kind === 'profile' && prof) { Object.assign(prof, d.fields || {}); if (d.home && typeof d.home === 'object') prof.home = d.home; profAt = d.queued || d.sent || profAt; }
      if (kind === 'checkin' && d.client_id) {
        const r = Object.assign({}, d, { participant: code, created_at: d.sent || d.ts });
        ['v', 'sent', 'refused', 'queued'].forEach(k => { delete r[k]; });
        rows.set(r.client_id, r);
      }
      if (kind === 'reminder' && d.hours && typeof d.hours === 'object') hours = d.hours;
    });
    return { prof, rows: Array.from(rows.values()), hours, profAt, alias, colour, joinEntry };
  }
  /* The other devices' check-ins, and the answers (with the language) when another device changed them after this one
   * last did, at most once a minute; the three reads of a pull wait for the same one. A failure leaves what the phone
   * has. K.profAt: when this phone's answers were last changed (here, or taken from the site). Only the entries after
   * the newest one this phone has read are asked for (K.mineMax), so a participant with hundreds of check-ins does
   * not fetch them all again each time; every entry with answers carries the full copy, so the newest one is enough. */
  let mineAt = 0, mineRun = null;
  const mineMaxFor = code => { const m = LS.json(K.mineMax); return m && m.code === code ? Number(m.id) || 0 : 0; };
  function syncMine(code) {
    const pr = LS.json(K.pin);
    if (!pr || pr.code !== code || !CP.mine) return Promise.resolve();
    if (mineRun) return mineRun;
    if (Date.now() - mineAt < 60000) return Promise.resolve();
    mineAt = Date.now();
    mineRun = readMine(code, pr.h, mineMaxFor(code)).then(mine => {
      if (!mine || !mine.entries.length) return;
      const pr2 = LS.json(K.pin);
      if (!pr2 || pr2.code !== code) return;                 // signed out or signed in as someone else meanwhile
      LS.put(K.mineMax, { code, id: Math.max(mineMaxFor(code), newestId(mine.entries)) });
      const back = fromMine(code, mine.entries), all = LS.json(K.rows) || {};
      const have = new Map((all[code] || []).map(r => [r.client_id, r]));
      back.rows.forEach(r => { if (!have.has(r.client_id)) have.set(r.client_id, r); });
      all[code] = Array.from(have.values()); LS.put(K.rows, all);
      const p = profile(), mine0 = LS.get(K.profAt) || '';
      if (back.prof && p && p.code === code && (!hasAnswers(p) || (back.profAt && back.profAt > mine0))) {
        LS.put(K.profile, Object.assign({}, p, back.prof, { code, entry: p.entry, approved: true, alias: p.alias, alias_colour: p.alias_colour }));
        LS.set(K.copied, code);
        if (back.profAt) LS.set(K.profAt, back.profAt);
      }
    }).catch(() => {}).finally(() => { mineRun = null; });
    return mineRun;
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
  function queueOut(kind, participant, data, race, rem) {
    const q = LS.json(K.outbox) || [];
    q.push({ kind, participant, data, race: race || null, rem: rem || null, at: now() });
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
        let r; try { r = await send(it.kind, it.participant, Object.assign({ queued: it.at }, it.data), it.race, it.rem); } catch (e) { return false; }
        if (!r.ok) return false;
        LS.put(K.outbox, (LS.json(K.outbox) || []).slice(1));
      }
    })().finally(() => { outBusy = null; });
    return outBusy;
  }
  const quietFlush = () => { flushOutbox().catch(() => {}); };

  /* ---- the race board: every runner's figures, from the public race page ----
   * Each check-in carries its runner's figures for that week and month. The race page lists each runner's newest
   * figures (a Formidable View: one per participant, between HPRSTART and HPREND); an older page listed the figures
   * of every check-in in a table. The board for a period takes, for each runner, the newest figures of that period
   * (raceFor); a runner whose newest figures are from an earlier week or month is on 0 points for this one. */
  let board = null, boardAt = 0;
  async function raceBoard() {
    if (board && Date.now() - boardAt < 60000) return board;
    const r = await fetch(CP.race + (CP.race.includes('?') ? '&' : '?') + 'hp=' + Date.now(), { credentials: 'same-origin', cache: 'no-store' });
    if (!r.ok) throw new Error('race ' + r.status);
    const doc = new DOMParser().parseFromString(await r.text(), 'text/html');
    const t = doc.querySelector('table.form_results'), txt = (doc.body && doc.body.textContent) || '';
    const i = txt.indexOf('HPRSTART'), j = txt.indexOf('HPREND', i + 1);
    const all = [];
    (i >= 0 && j > i ? txt.slice(i, j) : t ? t.textContent : '').replace(/\{"a":"[^"{}]*"[^{}]*\}/g, s => {
      try { const x = JSON.parse(s); if (x && x.a) all.push(x); } catch (e) {}
      return s;
    });
    board = all; boardAt = Date.now();
    return board;
  }
  function raceFor(snaps, key, from) {
    const latest = new Map();
    snaps.forEach(x => { if (x[key] === from && (!latest.has(x.a) || (x.t || 0) >= (latest.get(x.a).t || 0))) latest.set(x.a, x); });
    return Array.from(latest.values());
  }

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
    cp: { codeOf, entryOf, aliasOf, flushOutbox, queueOut, outboxSize: () => (LS.json(K.outbox) || []).length,
      lastError: () => LS.json(K.lastErr), refusedCount: () => Number(LS.get(K.refused)) || 0,
      /* the home hours brought back by signing in on another phone, once */
      hoursBack() { const h = LS.json(K.hoursBack); LS.del(K.hoursBack); return h && typeof h === 'object' ? h : null; },
      /* Reminders. subscribed(): this phone's push subscription (from window.pushManager on an iPhone Home Screen app,
       * or from the reminders page on Android) with the schedule; it gets a new phone token and is sent at once.
       * schedule(state): the schedule ({ on, hours, tz, paused_until, lang }) when it differs from the last one sent.
       * pushBack(): what the Android reminders page handed back (#push=...), once. */
      async subscribed(sub, plat, state) {
        const code = S.participant(); if (!code || !S.key()) throw notSignedIn();
        LS.set(K.dt, 't' + rnd(12));
        const pr = LS.json(K.pin), pc = pr && pr.code === code ? pr.h : null;
        const rec = remRec(code, 'sub', Object.assign({ sub, plat, pc }, state));
        LS.set(K.remLast, JSON.stringify(state));
        queueOut('reminder', code, { reminders: 'on', plat, hours: state.hours, tz: state.tz }, null, rec);
        return true;
      },
      schedule(state) {
        const code = S.participant(); if (!code || !S.key() || !remToken()) return false;
        const s = JSON.stringify(state);
        if (LS.get(K.remLast) === s) return false;
        LS.set(K.remLast, s);
        queueOut('reminder', code, { reminders: state.on ? 'on' : 'off', hours: state.hours, tz: state.tz, paused_until: state.paused_until || null }, null, remRec(code, 'sched', state));
        return true;
      },
      remindersSent: () => !(LS.json(K.outbox) || []).some(it => it.kind === 'reminder'),
      pushBack() { const b = LS.json(K.pushBack); LS.del(K.pushBack); return b; } },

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
      // from entry 9000 on, an ID can repeat an earlier one: then join again (the unused joining entry stays, unclaimed)
      let r;
      for (let n = 0; ; n++) {
        r = await send('join', '', data, null);
        if (!r.ok) throw new Error(r.text || 'Could not join');
        if (r.id < MOD || n >= 4 || !(await idTaken(codeOf(r.id)))) break;
      }
      const code = codeOf(r.id), key = 'k' + rnd(16);
      const alias = r.rank != null ? aliasOf(r.rank) : aliasOf(r.id), colour = r.rank != null ? colourOf(r.rank) : colourOf(r.id);
      LS.put(K.profile, { code, entry: r.id, approved: true, gender: data.gender, age_band: data.age_band, height_band: data.height_band,
        weight_band: data.weight_band, sensitivity: data.sensitivity, email: data.email, home: data.home, alias,
        alias_colour: colour, lang: data.lang, joined: now() });
      const chk = await pinCheck(code, fields.pin);
      LS.put(K.pin, { code, h: chk });
      LS.set(K.profAt, now());
      LS.put(K.join, { join: data.join, code, key });
      /* ties the joining entry to the ID, with a copy of the answers to bring back when signing in on another phone, the
       * runner name, and the PIN itself: only the research team can read the entries, and they can tell a participant
       * who has forgotten it */
      queueOut('pin', code, { pin_check: chk, pin: fields.pin, alias, colour, join_entry: r.id, join: data.join, full: copyOf(LS.json(K.profile)) }, raceSnap(code));
      LS.set(K.copied, code);
      return signedRow(code, { is_new: true, home: data.home, pin_set: true, lang: data.lang, alias, device_key: key });
    },

    async signIn(code, pin) {
      code = String(code || '').replace(/\s+/g, '').toUpperCase();
      if (!/^\d{4}$/.test(pin || '')) return { status: 'pin_needed' };
      if (!/^\d{4}$/.test(code)) return { status: 'not_found' };
      const wait = lockedFor(code); if (wait) return { status: 'locked', wait_min: wait, tries_left: 0 };
      const chk = await pinCheck(code, pin);
      const pr = LS.json(K.pin);
      if (pr && pr.code === code) {                           // this phone knew this participant before
        if (pr.h !== chk) return wrongPin(code);
        LS.del(K.tries);
        const prof = profile();
        return signedRow(code, { home: prof && prof.code === code ? prof.home || null : null, lang: prof && prof.code === code ? prof.lang || null : null });
      }
      /* Another phone, or this one after the app was removed: the participant's answers, check-ins and home hours come
       * back from the site (readMine). No entries for this ID and PIN while the ID has locked entries: a wrong PIN.
       * No locked entries at all: no such participant (a mistyped ID), as the database said before. When the site
       * cannot be read, nothing is taken on trust: the participant is asked to try again. */
      let mine;
      try { mine = await readMine(code, chk, 0); }
      catch (e) { if (e.offline) throw e; throw new Error('The study site could not be checked just now. Please try again in a moment.'); }
      if (mine && !mine.entries.length) return mine.any ? wrongPin(code) : { status: 'not_found' };
      LS.del(K.tries);
      const back = mine ? fromMine(code, mine.entries) : { prof: null, rows: [], hours: null, alias: null, colour: null, joinEntry: null };
      // the runner name kept in the "pin" entry; for those who joined before it was kept there, the one made from the joining entry
      const id = back.joinEntry != null ? back.joinEntry : entryOf(code);
      const prof = Object.assign({ home: null, lang: null }, back.prof || {}, { code, entry: id, approved: true,
        alias: back.alias || aliasOf(id), alias_colour: back.alias ? (back.colour != null ? back.colour : 0) : colourOf(id) });
      LS.put(K.profile, prof);
      LS.put(K.pin, { code, h: chk });
      if (mine) LS.put(K.mineMax, { code, id: newestId(mine.entries) });
      if (back.prof) LS.set(K.copied, code);
      if (back.profAt) LS.set(K.profAt, back.profAt); else LS.del(K.profAt);
      const all = LS.json(K.rows) || {}; all[code] = back.rows; LS.put(K.rows, all);
      if (back.hours) LS.put(K.hoursBack, back.hours); else LS.del(K.hoursBack);
      mineAt = Date.now();
      queueOut('signin', code, { pin_check: chk, brought_back: { answers: !!back.prof, checkins: back.rows.length } });
      return signedRow(code, { home: prof.home || null, lang: prof.lang || null });
    },

    async myProfile() { const code = S.participant(); if (!code || !S.key()) throw notSignedIn(); await syncMine(code); return meRow(code); },
    async updateMyProfile(fields, home) {
      const code = S.participant(); if (!code || !S.key()) throw notSignedIn();
      const p = meRow(code);
      Object.keys(fields || {}).forEach(k => { p[k] = fields[k]; });
      if (home && typeof home === 'object') p.home = home;
      LS.put(K.profile, p);
      LS.set(K.profAt, now());
      queueOut('profile', code, { fields: fields || {}, home: home || null, full: copyOf(p) });
      LS.set(K.copied, code);
      return p;
    },
    async addContact(email, lang) { queueOut('contact', '', { email, lang }); return true; },
    async myCheckins() { const code = S.participant(); if (!code || !S.key()) throw notSignedIn(); await syncMine(code); return rowsFor(code, false); },
    async myPoints() { const code = S.participant(); if (!code || !S.key()) throw notSignedIn(); await syncMine(code); return S.myPointsLocal(rowsFor(code, true)); },
    async race(period) {
      const code = S.participant(); if (!code || !S.key()) throw notSignedIn();
      const p = S.period(period), me = meRow(code), key = period === 'month' ? 'm' : 'w';
      const mine = S.pointsIn(S.score(rowsFor(code, true)), p.from, p.to);
      /* every runner on the board, as the database listed every participant: those with no figures for this period
       * on 0 points. A board that cannot be read is not hidden: the app says so and tries again, as before. */
      const snaps = await raceBoard(), inP = new Map(raceFor(snaps, key, p.from).map(x => [x.a, x])), seen = new Map();
      snaps.forEach(x => { if (x.a !== me.alias && (!seen.has(x.a) || (x.t || 0) >= (seen.get(x.a).t || 0))) seen.set(x.a, x); });
      const runners = Array.from(seen.values()).map(s0 => { const x = inP.get(s0.a);
        return x ? { alias: x.a, colour: Number(x.c) || 0, points: Number(x[key + 'p']) || 0, checkins: Number(x[key + 'c']) || 0, goal_days: Number(x[key + 'g']) || 0, is_me: false }
          : { alias: s0.a, colour: Number(s0.c) || 0, points: 0, checkins: 0, goal_days: 0, is_me: false }; });
      runners.push({ alias: me.alias, colour: me.alias_colour || 0, points: mine.points, checkins: mine.checkins, goal_days: mine.goal_days, is_me: true });
      runners.forEach(r => { r.rank = 1 + runners.filter(o => o.points > r.points).length; });
      runners.sort((a, b) => a.rank - b.rank || (b.is_me ? 1 : 0) - (a.is_me ? 1 : 0) || a.alias.localeCompare(b.alias));
      const mr = runners.find(r => r.is_me);
      return { period: p.period, from: p.from, to: p.to, target: p.target, total: runners.length,
        me: { alias: me.alias, colour: me.alias_colour || 0, points: mr.points, rank: mr.rank, hidden: false }, runners };
    },
    async setRaceHidden() { return false; },
    /* signing out: what waits is sent first, then this phone keeps nothing of the participant's (answers, email, the
     * PIN check, the check-ins brought back), as the app clears its own; wrong-PIN pauses stay */
    async forgetDevice() {
      const pr0 = LS.json(K.pin), code0 = pr0 ? pr0.code : null;
      try { await flushOutbox(); } catch (e) {}
      const pr1 = LS.json(K.pin);
      if (pr1 && pr1.code !== code0) return;                    // someone signed in again while that was sent
      [K.profile, K.pin, K.rows, K.copied, K.profAt, K.hoursBack, K.join, K.lastErr, K.refused, K.mineMax].forEach(k => LS.del(k));
      board = null; mineAt = 0;
    },
    async approval(code) { return /^\d{4}$/.test(String(code || '')) ? { approved: true } : null; },
    async saveSubscription() { return false; },
    async updateSchedule() { return null; },
    async insert(record) {
      if (!S.key()) return { ok: false, status: 0, verdict: 'not_signed_in' };
      const rec = Object.assign({}, record);
      ['comfort', 'comfort_score', 'humidity', 'air_pref', 'hold_until'].forEach(k => { delete rec[k]; });
      let r;
      try { r = await send('checkin', rec.participant, rec, raceSnap(rec.participant, rec), remToken() ? remRec(rec.participant, 'ci', { ts: rec.ts }) : null); }
      catch (e) {
        if (e.offline) throw e;
        noteErr('app', e.status, (e && e.name ? e.name + ': ' : '') + (e && e.message || e));   // failed on the phone, before or while sending
        return { ok: false, status: e.status || 500, text: e.message };
      }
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
  /* a participant who joined with an earlier version of this app: a copy of the answers on this phone goes to the site
   * once, so they come back when signing in on another phone */
  setTimeout(() => {
    const code = S.participant(), p = profile(), pr = LS.json(K.pin);
    if (!code || !p || p.code !== code || !pr || pr.code !== code || LS.get(K.copied) === code || !hasAnswers(p)) return;
    queueOut('profile', code, { fields: {}, full: copyOf(p) });
    LS.set(K.copied, code);
  }, 5000);
  /* reCAPTCHA (visitors only) judges the whole visit, so it is loaded as the app opens, not at the moment of sending:
   * having seen nothing of the visit, it is more likely to refuse a real person. */
  setTimeout(() => {
    // the key the form has now (it can change when the site's administrators set up the form's own reCAPTCHA);
    // the one remembered from last time when the site cannot be reached
    freshForm().then(f => { if (f.captcha && f.sitekey) return recaptcha(f.sitekey); },
      () => { const k = LS.get(K.rc); if (k) return recaptcha(k); }).catch(() => {});
  }, 600);
})();
