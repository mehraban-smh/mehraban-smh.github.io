/* HomePulse on the University's CampusPress site: the research team's page (a private page, so only the site's
 * administrators can open it). It reads the HomePulse form's entries from a private data page, in pieces (see
 * loadEntries), and shows them the way the study's dashboard does: the participants, their profiles and their
 * check-ins, with downloads for Excel (CSV), and each participant's PIN on request.
 *
 * Entries: kind (join, pin, profile, signin, checkin, reminder, contact), participant (the ID; empty on a joining
 * entry, which a "pin" entry ties to its ID), device (a random name per phone) and data ("x:" and the hex of the
 * answers' JSON; "b64:" and base64 before 3 Dec 2026). Check-ins are counted once per client_id even if a phone sent
 * one twice. */
(function () {
  const ROOT_ID = 'hp-team';
  const NAMES = ['Red Kite', 'Puffin', 'Otter', 'Grey Seal', 'Dolphin', 'Curlew', 'Kingfisher', 'Badger', 'Brown Hare', 'Heron',
    'Oystercatcher', 'Barn Owl', 'Pine Marten', 'Red Fox', 'Wren', 'Robin', 'Gannet', 'Peregrine', 'Salmon', 'Dragonfly',
    'Chough', 'Shearwater', 'Hedgehog', 'Red Squirrel', 'Gower Pony', 'Lapwing', 'Skylark', 'Mute Swan', 'Seahorse', 'Cormorant',
    'Kestrel', 'Buzzard', 'Dipper', 'Stoat', 'Osprey', 'Merlin', 'Swallow', 'Dormouse', 'Porpoise', 'Razorbill'];
  const aliasOf = id => NAMES[id % NAMES.length] + (id >= NAMES.length ? ' ' + (Math.floor(id / NAMES.length) + 1) : '');
  const MOD = 9000, MUL = 4973, ADD = 2711;
  const codeOf = id => String(1000 + (((id % MOD) * MUL + ADD) % MOD));
  const CHECKIN_COLS = ['client_id', 'participant', 'ts', 'local_time', 'tz_offset_min', 'prompt', 'at_home', 'room_time', 'tsv', 'preference',
    'acceptability', 'clo', 'garments', 'met', 'activity', 'room', 'air', 'sun', 'heating_on', 'heating_src', 'heating_for', 'stat_temp_c',
    'wall', 'actions', 'notes', 'same_as_last', 'seconds', 'app_version', 'sent', 'device'];
  const PROFILE_COLS = ['code', 'alias', 'joined', 'gender', 'age_band', 'height_band', 'weight_band', 'sensitivity', 'email', 'lang', 'tz',
    'checkins', 'last_checkin', 'reminders', 'devices', 'pin_checks'];

  const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const decode = s => {
    s = String(s || '').trim();
    if (!s) return null;
    try {
      // "x:" and hex of the JSON (UTF-8), or "b64:" and base64 in entries from before 3 Dec 2026
      if (/^x:[0-9a-f]*$/i.test(s)) return JSON.parse(new TextDecoder().decode(Uint8Array.from(s.slice(2).match(/../g) || [], h => parseInt(h, 16))));
      if (s.startsWith('b64:')) { const bin = atob(s.slice(4)); return JSON.parse(new TextDecoder().decode(Uint8Array.from(bin, c => c.charCodeAt(0)))); }
      return JSON.parse(s);
    } catch (e) { return { _raw: s }; }
  };
  const fmtTime = iso => { if (!iso) return ''; const d = new Date(iso); if (isNaN(d)) return esc(iso);
    return d.toLocaleString('en-GB', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit', timeZone: 'Europe/London' }); };
  const dayUK = iso => new Date(iso).toLocaleDateString('en-CA', { timeZone: 'Europe/London' });
  const cell = v => Array.isArray(v) ? v.join('; ') : v && typeof v === 'object' ? JSON.stringify(v) : v == null ? '' : String(v);

  /* ---- the entries ----
   * The private data page (the root's data-src) lists the form's entries with a Formidable View, oldest first, newer
   * than the entry number in ?after=, in pages of data-limit entries (HPT|entry|kind|participant|device|data|HPE
   * each); the page number goes in the View's own parameter (data-page, e.g. frm-page-87=2), and the View's page
   * links say how many pages there are. Before the entries the page says how many entries the form has
   * (HPTCOUNT n HPTCOUNTEND). This page reads the first page, then the others four at a time (the site takes several
   * seconds for each), and keeps a copy in this browser (IndexedDB), so the next visit reads only the new entries.
   * When the form has fewer entries than at the last visit (some were deleted), everything is read again. "Forget
   * the copy" removes the copy from this browser. An older page had the entries in a table on this page itself
   * ([formresults]); that is read too. */
  // one copy per data page (its address), so a test page on the same site keeps its own
  let DB = 'homepulse-team', COUNT_KEY = 'homepulse-team-count';
  const STORE = 'entries', AT_ONCE = 4;
  const idb = () => new Promise((res, rej) => { const o = indexedDB.open(DB, 1); o.onupgradeneeded = () => o.result.createObjectStore(STORE, { keyPath: 'id' }); o.onsuccess = () => res(o.result); o.onerror = () => rej(o.error); });
  const idbAll = async () => { const db = await idb(); return new Promise((res, rej) => { const q = db.transaction(STORE).objectStore(STORE).getAll(); q.onsuccess = () => res(q.result || []); q.onerror = () => rej(q.error); }); };
  const idbPut = async rows => { if (!rows.length) return; const db = await idb(); return new Promise((res, rej) => { const tx = db.transaction(STORE, 'readwrite'); rows.forEach(r => tx.objectStore(STORE).put(r)); tx.oncomplete = res; tx.onerror = () => rej(tx.error); }); };
  const idbClear = async () => { const db = await idb(); return new Promise((res, rej) => { const tx = db.transaction(STORE, 'readwrite'); tx.objectStore(STORE).clear(); tx.oncomplete = res; tx.onerror = () => rej(tx.error); }); };
  async function readPiece(src, after, param, page) {
    const r = await fetch(src + (src.includes('?') ? '&' : '?') + 'after=' + after + (param && page > 1 ? '&' + param + '=' + page : '') + '&hp=' + Date.now(), { credentials: 'same-origin', cache: 'no-store' });
    if (!r.ok) throw new Error('The data page answered ' + r.status);
    const html = await r.text(), txt = html.replace(/<[^>]*>/g, '');   // the site puts the data (a paragraph field) in <p>
    if (!/HPTSTART|HPTEND0/.test(txt)) throw new Error('The data page has no entries list. Are you signed in to the site as an administrator?');
    const c = /HPTCOUNT\s*([\d,]+)\s*HPTCOUNTEND/.exec(txt), rows = [];
    const re = /HPT\|(\d+)\|([\w-]*)\|(\d*)\|([\w-]*)\|\s*([^|]*?)\s*\|HPE/g;
    for (let m; (m = re.exec(txt));) rows.push({ id: Number(m[1]), kind: m[2], participant: m[3], device: m[4], data: m[5] });
    let pages = 1;                                                     // the highest page number in the View's page links
    if (param) { const pr = new RegExp(param.replace(/[^\w-]/g, '') + '=(\\d+)', 'g'); for (let m; (m = pr.exec(html));) pages = Math.max(pages, Number(m[1])); }
    return { rows, pages, count: c ? Number(c[1].replace(/,/g, '')) : null };
  }
  async function loadEntries(root, note) {
    const t = document.querySelector('table.form_results');
    if (t) {
      const heads = Array.from(t.querySelectorAll('thead th')).map(h => h.textContent.trim().toLowerCase());
      const at = n => heads.indexOf(n);
      return Array.from(t.querySelectorAll('tbody tr')).filter(tr => tr.cells.length >= heads.length).map((tr, i) => {
        const c = tr.cells, get = n => at(n) >= 0 && c[at(n)] ? c[at(n)].textContent.trim() : '';
        return { n: i, kind: get('kind'), participant: get('participant'), device: get('device'), data: decode(get('data')) || {}, race: get('race') };
      });
    }
    const src = root.dataset.src, limit = Number(root.dataset.limit) || 1000, param = root.dataset.page || '';
    if (!src) return null;
    const where = new URL(src, location.href).pathname;
    DB = 'homepulse-team ' + where; COUNT_KEY = 'homepulse-team-count ' + where;
    let have = [], last = null;
    try { have = await idbAll(); } catch (e) { have = []; }
    try { last = localStorage.getItem(COUNT_KEY) == null ? null : Number(localStorage.getItem(COUNT_KEY)); } catch (e) {}
    const num = n => n.toLocaleString('en-GB');
    for (let fresh = false; ; fresh = true) {
      const byId = new Map(have.map(r => [r.id, r]));
      const add = async rows => { rows.forEach(r => byId.set(r.id, r)); try { await idbPut(rows); } catch (e) {} };
      let after = have.reduce((n, r) => Math.max(n, r.id), 0), count = null, deleted = false;
      const say = () => note(`Reading entries… ${num(byId.size)}${count != null ? ' of ' + num(count) : ''}`);
      for (;;) {
        say();
        const first = await readPiece(src, after, param, 1);
        if (first.count != null) count = first.count;
        // the form has fewer entries than at the last visit: some were deleted there, so read everything again (once)
        if (!fresh && byId.size && count != null && last != null && count < last) { deleted = true; break; }
        await add(first.rows);
        let full = first.rows.length >= limit;
        if (param && first.pages > 1) {
          const queue = [], sizes = new Map();
          for (let p = 2; p <= first.pages; p++) queue.push(p);
          say();
          await Promise.all(Array.from({ length: Math.min(AT_ONCE, queue.length) }, async () => {
            while (queue.length) { const p = queue.shift(), x = await readPiece(src, after, param, p); sizes.set(p, x.rows.length); await add(x.rows); say(); }
          }));
          full = (sizes.get(first.pages) || 0) >= limit;
        }
        // a full last page: more may have come in while reading (or the page links stopped short), so read on from there
        if (!full) break;
        after = Math.max(...byId.keys());
      }
      if (deleted) { try { await idbClear(); } catch (e) {} have = []; continue; }
      if (count != null) try { localStorage.setItem(COUNT_KEY, String(count)); } catch (e) {}
      return Array.from(byId.values()).sort((a, b) => a.id - b.id).map((r, i) => ({ n: i, id: r.id, kind: r.kind, participant: r.participant, device: r.device, data: decode(r.data) || {}, race: '' }));
    }
  }
  function build(entries) {
    const P = new Map(), joins = new Map(), checkins = new Map(), contacts = [];
    const person = code => { if (!P.has(code)) P.set(code, { code, alias: '', joined: '', profile: {}, home: {}, checkins: [], devices: new Set(), signins: [], pin: null, cal: null }); return P.get(code); };
    entries.forEach(e => { if (e.kind === 'join' && e.data && e.data.join) joins.set(e.data.join, e); });
    entries.forEach(e => {
      const d = e.data || {};
      if (e.kind === 'pin' && e.participant) {
        const p = person(e.participant); p.pin = d.pin_check || null; p.devices.add(e.device);
        if (d.pin) p.pinCode = String(d.pin);         // the PIN itself (kept from 4 Dec 2026), to tell a participant who forgot it
        if (d.join_entry != null) { p.alias = aliasOf(Number(d.join_entry)); if (codeOf(Number(d.join_entry)) !== e.participant) p.mismatch = true; }
        if (d.alias) p.alias = String(d.alias);       // the runner name from the joining order (from 4 Dec 2026)
        const j = d.join && joins.get(d.join);
        if (j) { const jd = j.data; p.joined = jd.sent || ''; p.lang = jd.lang; p.tz = jd.tz;
          ['gender', 'age_band', 'height_band', 'weight_band', 'sensitivity', 'email'].forEach(k => { if (jd[k] != null) p.profile[k] = jd[k]; });
          if (jd.home) p.home = Object.assign({}, jd.home); j.used = true; }
      }
    });
    entries.forEach(e => {
      const d = e.data || {};
      if (!e.participant) { if (e.kind === 'contact') contacts.push(d); return; }
      const p = person(e.participant); p.devices.add(e.device);
      if (e.kind === 'profile') { Object.assign(p.profile, d.fields || {}); if (d.fields && d.fields.lang) p.lang = d.fields.lang; if (d.home) p.home = Object.assign({}, d.home); }
      else if (e.kind === 'signin') p.signins.push({ at: d.sent, device: e.device, ok: p.pin ? d.pin_check === p.pin : null });
      else if (e.kind === 'reminder') {           // the plain summary of a reminder setting (the locked copy is for the sender)
        if (d.plat) p.plat = d.plat === 'ios' ? 'iPhone' : 'Android/computer';
        const h = d.hours || {}, w = (k, n) => h[k + '_start'] ? n + ' ' + h[k + '_start'] + '-' + h[k + '_end'] + (h[k + '2_start'] ? ', ' + h[k + '2_start'] + '-' + h[k + '2_end'] : '') : '';
        const paused = d.paused_until && Date.parse(d.paused_until) > Date.now() ? ', paused until ' + fmtTime(d.paused_until) : '';
        p.cal = (d.reminders === 'off' ? 'off' : 'on' + (p.plat ? ' (' + p.plat + ')' : '') + paused) + (d.hours ? '; ' + [w('weekday', 'weekdays'), w('weekend', 'weekends')].filter(Boolean).join('; ') : '');
      }
      else if (e.kind === 'checkin' && d.client_id) {
        if (!checkins.has(d.client_id)) { const r = Object.assign({}, d, { participant: e.participant, device: e.device }); checkins.set(d.client_id, r); p.checkins.push(r); }
      }
      if (!p.alias) { const r = e.race && decode(e.race); if (r && r.a) p.alias = r.a; }
    });
    const unclaimed = entries.filter(e => e.kind === 'join' && !e.used).length;
    P.forEach(p => p.checkins.sort((a, b) => String(b.ts).localeCompare(String(a.ts))));
    const all = Array.from(checkins.values()).sort((a, b) => String(b.ts).localeCompare(String(a.ts)));
    return { people: Array.from(P.values()).sort((a, b) => a.code.localeCompare(b.code)), checkins: all, contacts, unclaimed, entries: entries.length };
  }

  /* ---- downloads ---- */
  function csv(rows, cols) {
    // text Excel would run as a formula gets an apostrophe; real numbers (a TSV of -2, a time-zone offset) stay numbers
    const q = v => { if (typeof v === 'number') return Number.isFinite(v) ? String(v) : ''; let s = cell(v);
      if (/^\s*[=+\-@\t\r]/.test(s) && !/^[+-]?\d+(\.\d+)?$/.test(s.trim())) s = "'" + s;
      return /[",\n\r;]/.test(s) || /^\s|\s$/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s; };
    return '﻿' + [cols.join(',')].concat(rows.map(r => cols.map(c => q(r[c])).join(','))).join('\r\n');
  }
  function download(name, text) {
    const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([text], { type: 'text/csv;charset=utf-8' })); a.download = name;
    document.body.appendChild(a); a.click(); setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 4000);
  }
  function profileRow(p) {
    const r = { code: p.code, alias: p.alias, joined: p.joined, lang: p.lang, tz: p.tz, checkins: p.checkins.length,
      last_checkin: p.checkins[0] ? p.checkins[0].ts : '', reminders: p.cal || '', devices: p.devices.size,
      pin_checks: p.signins.map(s => s.ok === false ? 'MISMATCH' : s.ok ? 'ok' : '?').join(' ') };
    Object.assign(r, p.profile);
    Object.keys(p.home || {}).forEach(k => { r['home.' + k] = p.home[k]; });
    return r;
  }

  /* ---- the page ---- */
  const CSS = `
  #hp-team{--bg:#f6f7f9;--card:#fff;--ink:#17202b;--muted:#5b6673;--line:#e2e6eb;--accent:#0b6e69;--soft:#e6f3f2;--warn:#a2470b;
    font:15px/1.45 system-ui,-apple-system,"Segoe UI",Roboto,sans-serif;color:var(--ink);background:var(--bg);min-height:100vh;padding:20px 16px 60px;box-sizing:border-box}
  @media (prefers-color-scheme:dark){#hp-team{--bg:#12171d;--card:#1b222b;--ink:#e8edf2;--muted:#9aa6b2;--line:#2c3541;--accent:#5cc8c0;--soft:#183634;--warn:#f0a35e}}
  #hp-team *{box-sizing:border-box}
  #hp-team .wrap{max-width:1200px;margin:0 auto}
  #hp-team h1{font-size:1.5rem;margin:0 0 4px}
  #hp-team .sub{color:var(--muted);margin:0 0 16px}
  #hp-team .stats{display:grid;grid-template-columns:repeat(auto-fit,minmax(150px,1fr));gap:10px;margin:0 0 16px}
  #hp-team .stat{background:var(--card);border:1px solid var(--line);border-radius:12px;padding:12px 14px}
  #hp-team .stat b{display:block;font-size:1.5rem}
  #hp-team .stat span{color:var(--muted);font-size:.85rem}
  #hp-team .card{background:var(--card);border:1px solid var(--line);border-radius:14px;padding:14px;margin:0 0 16px}
  #hp-team .card h2{font-size:1.05rem;margin:0 0 10px;display:flex;gap:10px;align-items:center;flex-wrap:wrap}
  #hp-team .card h2 .sp{flex:1}
  #hp-team button{font:inherit;border:1px solid var(--line);background:var(--card);color:var(--ink);border-radius:9px;padding:7px 12px;cursor:pointer}
  #hp-team button.pri{background:var(--accent);border-color:var(--accent);color:#fff}
  #hp-team input[type=search]{font:inherit;padding:7px 10px;border:1px solid var(--line);border-radius:9px;background:var(--bg);color:var(--ink);min-width:200px}
  #hp-team .tw{overflow-x:auto}
  #hp-team table.t{border-collapse:collapse;width:100%;font-size:.86rem}
  #hp-team table.t th,#hp-team table.t td{padding:7px 8px;border-bottom:1px solid var(--line);text-align:left;white-space:nowrap;vertical-align:top}
  #hp-team table.t th{color:var(--muted);font-weight:600}
  #hp-team table.t tr.click{cursor:pointer}
  #hp-team table.t tr.click:hover,#hp-team table.t tr.sel{background:var(--soft)}
  #hp-team .kv{display:grid;grid-template-columns:repeat(auto-fit,minmax(260px,1fr));gap:4px 18px;margin:0 0 12px}
  #hp-team .kv div{display:flex;gap:8px;border-bottom:1px dashed var(--line);padding:3px 0}
  #hp-team .kv span{color:var(--muted);min-width:120px}
  #hp-team .warn{color:var(--warn);font-weight:600}
  #hp-team .note{color:var(--muted);font-size:.85rem;margin:6px 0 0}
  #hp-team .pill{display:inline-block;padding:1px 8px;border-radius:99px;background:var(--soft);font-size:.8rem}`;

  function render(root, D, state) {
    const today = dayUK(new Date().toISOString());
    const todayN = D.checkins.filter(c => c.ts && dayUK(c.ts) === today).length;
    const q = (state.q || '').toLowerCase();
    const people = D.people.filter(p => !q || [p.code, p.alias, p.profile.email].some(v => String(v || '').toLowerCase().includes(q)));
    const sel = state.sel && D.people.find(p => p.code === state.sel);
    const list = sel ? sel.checkins : D.checkins;
    const show = list.slice(0, state.more ? 2000 : 200);
    const homeKV = h => Object.keys(h || {}).map(k => `<div><span>${esc(k)}</span><b>${esc(cell(h[k]))}</b></div>`).join('');
    root.innerHTML = `<div class="wrap">
      <h1>HomePulse research team page</h1>
      <p class="sub">Test version on the University site. Only the site's administrators can open this page (signed in at sites.swansea.ac.uk). ${D.entries} form entr${D.entries === 1 ? 'y' : 'ies'} read.
        ${state.cached ? ' A copy is kept in this browser so the next visit reads only new entries. <button data-a="forget">Forget the copy</button>' : ''}</p>
      <div class="stats">
        <div class="stat"><b>${D.people.length}</b><span>participants</span></div>
        <div class="stat"><b>${D.checkins.length}</b><span>check-ins</span></div>
        <div class="stat"><b>${todayN}</b><span>check-ins today (UK)</span></div>
        <div class="stat"><b>${D.people.filter(p => p.profile.email).length}</b><span>contact emails</span></div>
      </div>
      ${D.unclaimed ? `<p class="note warn">${D.unclaimed} joining entr${D.unclaimed === 1 ? 'y has' : 'ies have'} no participant ID yet (the phone has not sent its follow-up entry).</p>` : ''}
      <section class="card"><h2>Participants <span class="sp"></span><input type="search" id="hpq" placeholder="Search ID, runner or email" value="${esc(state.q || '')}">
        <button data-a="csv-people">Download participants (CSV)</button></h2>
        <div class="tw"><table class="t"><thead><tr><th>ID</th><th>Runner</th><th>Joined</th><th>Sex</th><th>Age</th><th>Height</th><th>Weight</th><th>Feels</th><th>Email</th><th>Check-ins</th><th>Last check-in</th><th>Reminders</th><th>Phones</th><th>Sign-ins</th></tr></thead><tbody>
        ${people.map(p => `<tr class="click${sel && sel.code === p.code ? ' sel' : ''}" data-code="${esc(p.code)}"><td><b>${esc(p.code)}</b></td><td>${esc(p.alias)}</td><td>${fmtTime(p.joined)}</td>
          <td>${esc(p.profile.gender)}</td><td>${esc(p.profile.age_band)}</td><td>${esc(p.profile.height_band)}</td><td>${esc(p.profile.weight_band)}</td><td>${esc(p.profile.sensitivity)}</td>
          <td>${esc(p.profile.email)}</td><td>${p.checkins.length}</td><td>${p.checkins[0] ? fmtTime(p.checkins[0].ts) : ''}</td><td>${esc(p.cal || '')}</td>
          <td>${p.devices.size}</td><td>${p.signins.map(s => s.ok === false ? '<span class="warn">PIN differs</span>' : '<span class="pill">signed in again</span>').join(' ')}</td></tr>`).join('') || '<tr><td colspan="14">No participants yet.</td></tr>'}
        </tbody></table></div>
        <p class="note">Click a participant for their profile and check-ins. "Signed in again": the participant signed in after signing out or clearing the phone; "PIN differs": that sign-in used a PIN other than the one chosen when joining.</p></section>
      ${sel ? `<section class="card"><h2>Participant ${esc(sel.code)} <span class="pill">${esc(sel.alias)}</span><span class="sp"></span>
        ${sel.pinCode ? (state.pin === sel.code ? `<span>PIN <b>${esc(sel.pinCode)}</b></span><button data-a="pin">Hide PIN</button>` : '<button data-a="pin">Show PIN</button>') : '<span class="note">No PIN kept (joined before 4 Dec 2026)</span>'}
        <button data-a="clear">Show everyone</button></h2>
        <div class="kv">${homeKV(Object.assign({ joined: fmtTime(sel.joined), language: sel.lang, 'time zone': sel.tz }, sel.profile))}</div>
        <h2>Home</h2><div class="kv">${homeKV(sel.home) || '<div>Not filled in.</div>'}</div></section>` : ''}
      <section class="card"><h2>${sel ? 'Check-ins of ' + esc(sel.code) : 'All check-ins'} <span class="sp"></span><button class="pri" data-a="csv-checkins">Download check-ins (CSV)</button></h2>
        <div class="tw"><table class="t"><thead><tr><th>When (UK)</th><th>ID</th><th>Type</th><th>At home</th><th>Feels (TSV)</th><th>Prefers</th><th>Acceptable</th><th>Clo</th><th>Activity</th><th>Room</th><th>Air</th><th>Heating</th><th>Thermostat</th><th>Seconds</th><th>Phone</th></tr></thead><tbody>
        ${show.map(c => `<tr><td>${fmtTime(c.ts)}</td><td>${esc(c.participant)}</td><td>${esc(c.prompt)}</td><td>${esc(c.at_home)}</td><td>${esc(c.tsv)}</td><td>${esc(c.preference)}</td><td>${esc(c.acceptability)}</td>
          <td>${esc(c.clo)}</td><td>${esc(c.activity)}</td><td>${esc(c.room)}</td><td>${esc(c.air)}</td><td>${esc(c.heating_on)}</td><td>${esc(c.stat_temp_c)}</td><td>${esc(c.seconds)}</td><td>${esc(c.device)}</td></tr>`).join('') || '<tr><td colspan="15">No check-ins yet.</td></tr>'}
        </tbody></table></div>
        ${list.length > show.length ? `<p class="note">Showing the newest ${show.length} of ${list.length}. <button data-a="more">Show all</button> The download always has all of them.</p>` : ''}</section>
    </div>`;
  }

  function start() {
    let root = document.getElementById(ROOT_ID);
    if (!root) return;
    if (root.parentNode !== document.body) document.body.insertBefore(root, document.body.firstChild);
    Array.prototype.forEach.call(document.querySelectorAll('link[rel="stylesheet"], style'), s => {
      if (!root.contains(s) && !/admin-bar|dashicons/.test((s.id || '') + ' ' + (s.href || ''))) s.disabled = true;
    });
    const st = document.createElement('style');
    st.textContent = CSS + '\nbody > #page, body > #modal-slide-in-menu, body > #modal-search { display:none !important } body{margin:0 !important;padding:0 !important}';
    root.appendChild(st);
    const app = document.createElement('div'); root.appendChild(app);
    const note = m => { app.innerHTML = '<div class="wrap"><h1>HomePulse research team page</h1><p>' + esc(m) + '</p></div>'; };
    note('Reading entries…');
    loadEntries(root, note).then(entries => {
      if (!entries) { note('The form entries are not on this page. Please sign in to the site as an administrator.'); return; }
      show(entries, !document.querySelector('table.form_results'));
    }, e => note('The entries could not be read: ' + (e && e.message || e) + ' Please reload the page.'));
    function show(entries, cached) {
    const D = build(entries), state = { q: '', sel: null, more: false, pin: null, cached };
    const redraw = () => { const f = document.activeElement && document.activeElement.id === 'hpq'; render(app, D, state); if (f) { const i = document.getElementById('hpq'); i.focus(); i.setSelectionRange(i.value.length, i.value.length); } };
    app.addEventListener('click', e => {
      const b = e.target.closest('[data-a]'), r = e.target.closest('tr[data-code]');
      if (b) {
        const a = b.dataset.a, stamp = new Date().toISOString().slice(0, 10);
        if (a === 'csv-checkins') download(`homepulse-checkins-${state.sel ? state.sel + '-' : ''}${stamp}.csv`, csv(state.sel ? D.people.find(p => p.code === state.sel).checkins : D.checkins, CHECKIN_COLS));
        if (a === 'csv-people') { const rows = D.people.map(profileRow), cols = PROFILE_COLS.slice(); rows.forEach(r => Object.keys(r).forEach(k => { if (!cols.includes(k)) cols.push(k); })); download(`homepulse-participants-${stamp}.csv`, csv(rows, cols)); }
        if (a === 'clear') { state.sel = null; redraw(); }
        if (a === 'more') { state.more = true; redraw(); }
        if (a === 'pin') { state.pin = state.pin === state.sel ? null : state.sel; redraw(); }
        if (a === 'forget') { try { localStorage.removeItem(COUNT_KEY); } catch (e) {} idbClear().then(() => note('The copy in this browser is removed. Reload the page to read the entries again.'), () => note('The copy could not be removed.')); }
        return;
      }
      if (r) { state.sel = state.sel === r.dataset.code ? null : r.dataset.code; state.more = false; state.pin = null; redraw(); }
    });
    app.addEventListener('input', e => { if (e.target.id === 'hpq') { state.q = e.target.value; redraw(); } });
    redraw();
    }
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start); else start();
})();
