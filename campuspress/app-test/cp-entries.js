/* HomePulse on the University's CampusPress site: reading the HomePulse form's entries for the research team's private
 * pages (the team page, team.js, and the research dashboard, cp-dash.js). Both read the same private data page, in
 * pieces, and keep one copy of what they have read in the browser, so a visit to either page reads only the entries
 * that are new since the last visit to either.
 *
 * window.hpEntries:
 *   load(root, note)   the entries, oldest first: { n, id, kind, participant, device, data, race } each (data decoded,
 *                      {} when empty); null when the root names no data page (data-src). note(text) is told how far
 *                      the reading has got. Rejects with an Error that says what went wrong.
 *   forget()           removes the copy kept in this browser (of the data page read last)
 *   decode(s)          the answers in a "data" field: "x:" and hex (UTF-8 JSON), "b64:" and base64 (before 3 Dec 2026),
 *                      or plain JSON; { _raw: s } when it cannot be read, null when empty
 *   codeOf(entry), entryOf(code), aliasOf(n), colourOf(n)
 *                      the participant ID made from the joining entry's number and back, and the runner name and
 *                      colour (0-7) made from a number (the joining order; the joining entry's number before 4 Dec
 *                      2026), as the app makes them (switch-cp.js)
 *
 * Entries: kind (join, pin, profile, signin, checkin, reminder, contact), participant (the ID; empty on a joining
 * entry, which a "pin" entry ties to its ID, and on a contact entry), device (a random name per phone) and data. */
(function () {
  const NAMES = ['Red Kite', 'Puffin', 'Otter', 'Grey Seal', 'Dolphin', 'Curlew', 'Kingfisher', 'Badger', 'Brown Hare', 'Heron',
    'Oystercatcher', 'Barn Owl', 'Pine Marten', 'Red Fox', 'Wren', 'Robin', 'Gannet', 'Peregrine', 'Salmon', 'Dragonfly',
    'Chough', 'Shearwater', 'Hedgehog', 'Red Squirrel', 'Gower Pony', 'Lapwing', 'Skylark', 'Mute Swan', 'Seahorse', 'Cormorant',
    'Kestrel', 'Buzzard', 'Dipper', 'Stoat', 'Osprey', 'Merlin', 'Swallow', 'Dormouse', 'Porpoise', 'Razorbill'];
  const aliasOf = id => NAMES[id % NAMES.length] + (id >= NAMES.length ? ' ' + (Math.floor(id / NAMES.length) + 1) : '');
  const colourOf = id => id % 8;
  const MOD = 9000, MUL = 4973, ADD = 2711;
  const INV = (() => { let [a, b, x0, x1] = [MUL, MOD, 1, 0]; while (b) { const q = Math.floor(a / b); [a, b] = [b, a - q * b]; [x0, x1] = [x1, x0 - q * x1]; } return ((x0 % MOD) + MOD) % MOD; })();
  const codeOf = id => String(1000 + (((id % MOD) * MUL + ADD) % MOD));
  const entryOf = code => ((((Number(code) - 1000 - ADD) % MOD + MOD) % MOD) * INV) % MOD;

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

  /* ---- the entries ----
   * The private data page (the root's data-src) lists the form's entries with a Formidable View, oldest first, newer
   * than the entry number in ?after=, in pages of data-limit entries (HPT|entry|kind|participant|device|data|HPE
   * each); the page number goes in the View's own parameter (data-page, e.g. frm-page-87=2), and the View's page
   * links say how many pages there are. Before the entries the page says how many entries the form has
   * (HPTCOUNT n HPTCOUNTEND). The first page is read, then the others four at a time (the site takes several
   * seconds for each), and a copy is kept in this browser (IndexedDB), so the next visit reads only the new entries.
   * When the form has fewer entries than at the last visit (some were deleted), everything is read again. An older
   * page had the entries in a table on the page itself ([formresults]); that is read too. */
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
  async function load(root, note) {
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
  /* "Forget the copy": removes the copy from this browser (the next visit reads every entry again) */
  async function forget() {
    try { localStorage.removeItem(COUNT_KEY); } catch (e) {}
    return idbClear();
  }

  window.hpEntries = { load, forget, decode, codeOf, entryOf, aliasOf, colourOf };
})();
