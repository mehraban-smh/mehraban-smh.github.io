/* HomePulse on the University's CampusPress site: the Bay Race board (a public page). The site lists on this page each
 * runner's newest figures from the race column of the HomePulse form (a Formidable View, between HPRSTART and HPREND):
 * the anonymous runner name, its colour and its points this week and this month. Nothing else of the form is on this
 * page. The app reads the same list; this script shows it as standings. (An older page listed the figures of every
 * check-in in a table; that is read too.) */
(function () {
  const ROOT_ID = 'hp-race';
  const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const COLOURS = ['#0b6e69', '#b4532a', '#3d5a99', '#8a5a00', '#7a3e8f', '#2f7d32', '#a33a5b', '#4b6470'];
  /* the UK day of a moment, and the Monday and first of the month of today, as the app counts them */
  const ukDay = d => new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/London', year: 'numeric', month: '2-digit', day: '2-digit' }).format(d);
  function periods() {
    const today = ukDay(new Date()), d = new Date(today + 'T12:00:00Z'), dow = (d.getUTCDay() + 6) % 7;
    const mon = new Date(d.getTime() - dow * 86400000).toISOString().slice(0, 10);
    return { week: mon, month: today.slice(0, 8) + '01' };
  }
  // every runner's newest figures (from a check-in, or on 0 points from joining)
  function runners() {
    const t = document.querySelector('table.form_results'), all = [];
    const txt = document.body.textContent, i = txt.indexOf('HPRSTART'), j = txt.indexOf('HPREND', i + 1);
    (i >= 0 && j > i ? txt.slice(i, j) : t ? t.textContent : '').replace(/\{"a":"[^"{}]*"[^{}]*\}/g, s => {
      try { const x = JSON.parse(s); if (x && x.a) all.push(x); } catch (e) {}
      return s;
    });
    return all;
  }
  // each runner's newest figures for this period; runners with none for it on 0 points, as in the app
  function board(list, key, from) {
    const inP = new Map(), seen = new Map();
    list.forEach(x => {
      if (x[key] === from && (!inP.has(x.a) || (x.t || 0) >= (inP.get(x.a).t || 0))) inP.set(x.a, x);
      if (!seen.has(x.a) || (x.t || 0) >= (seen.get(x.a).t || 0)) seen.set(x.a, x);
    });
    const rows = Array.from(seen.values()).map(s0 => { const x = inP.get(s0.a);
      return x ? { a: x.a, c: Number(x.c) || 0, p: Number(x[key + 'p']) || 0, n: Number(x[key + 'c']) || 0 } : { a: s0.a, c: Number(s0.c) || 0, p: 0, n: 0 }; })
      .sort((a, b) => b.p - a.p || a.a.localeCompare(b.a));
    rows.forEach(r => { r.rank = 1 + rows.filter(o => o.p > r.p).length; });
    return rows;
  }
  const CSS = `
  #hp-race{--bg:#f6f7f9;--card:#fff;--ink:#17202b;--muted:#5b6673;--line:#e2e6eb;--accent:#0b6e69;--soft:#e6f3f2;
    font:16px/1.45 system-ui,-apple-system,"Segoe UI",Roboto,sans-serif;color:var(--ink);background:var(--bg);min-height:100vh;padding:24px 16px 60px;box-sizing:border-box}
  @media (prefers-color-scheme:dark){#hp-race{--bg:#12171d;--card:#1b222b;--ink:#e8edf2;--muted:#9aa6b2;--line:#2c3541;--accent:#5cc8c0;--soft:#183634}}
  #hp-race *{box-sizing:border-box}
  #hp-race .wrap{max-width:560px;margin:0 auto}
  #hp-race h1{font-size:1.6rem;margin:0 0 4px}
  #hp-race .sub{color:var(--muted);margin:0 0 18px}
  #hp-race .tabs{display:grid;grid-template-columns:1fr 1fr;gap:6px;background:var(--card);border:1px solid var(--line);border-radius:12px;padding:4px;margin:0 0 14px}
  #hp-race .tabs button{font:inherit;font-weight:600;border:0;border-radius:9px;padding:8px;background:transparent;color:var(--muted);cursor:pointer}
  #hp-race .tabs button.on{background:var(--soft);color:var(--ink)}
  #hp-race ol{list-style:none;margin:0;padding:0;background:var(--card);border:1px solid var(--line);border-radius:14px;overflow:hidden}
  #hp-race li{display:grid;grid-template-columns:2.2rem 14px 1fr auto;gap:10px;align-items:center;padding:12px 14px;border-bottom:1px solid var(--line)}
  #hp-race li:last-child{border-bottom:0}
  #hp-race .rk{font-weight:700;color:var(--muted);text-align:right}
  #hp-race .dot{width:14px;height:14px;border-radius:50%}
  #hp-race .nm small{display:block;color:var(--muted);font-size:.82rem}
  #hp-race .pts{font-weight:700}
  #hp-race .empty{padding:18px;color:var(--muted);text-align:center}
  #hp-race .note{color:var(--muted);font-size:.85rem;margin:12px 0 0}`;

  function start() {
    const root = document.getElementById(ROOT_ID);
    if (!root) return;
    if (root.parentNode !== document.body) document.body.insertBefore(root, document.body.firstChild);
    Array.prototype.forEach.call(document.querySelectorAll('link[rel="stylesheet"], style'), s => {
      if (!root.contains(s) && !/admin-bar|dashicons/.test((s.id || '') + ' ' + (s.href || ''))) s.disabled = true;
    });
    const st = document.createElement('style');
    st.textContent = CSS + '\nbody > #page, body > #modal-slide-in-menu, body > #modal-search { display:none !important } body{margin:0 !important;padding:0 !important}';
    root.appendChild(st);
    const list = runners(), p = periods(), view = document.createElement('div');
    root.appendChild(view);
    let tab = 'week';
    const draw = () => {
      const rows = board(list, tab === 'month' ? 'm' : 'w', tab === 'month' ? p.month : p.week);
      view.innerHTML = `<div class="wrap"><h1>The Bay Race</h1>
        <p class="sub">HomePulse, the SWITCH home comfort study. Runners are anonymous Welsh wildlife names; nobody sees anyone's name or answers.</p>
        <div class="tabs" role="group" aria-label="Period"><button data-t="week" class="${tab === 'week' ? 'on' : ''}" aria-pressed="${tab === 'week'}">This week</button><button data-t="month" class="${tab === 'month' ? 'on' : ''}" aria-pressed="${tab === 'month'}">This month</button></div>
        ${rows.length ? `<ol>${rows.map(r => `<li><span class="rk">${r.rank}</span><span class="dot" style="background:${COLOURS[r.c % COLOURS.length]}"></span><span class="nm">${esc(r.a)}<small>${r.n} check-in${r.n === 1 ? '' : 's'}</small></span><span class="pts">${r.p} pts</span></li>`).join('')}</ol>`
          : `<ol><li class="empty" style="display:block">No runners yet ${tab === 'month' ? 'this month' : 'this week'}. The board fills up as participants check in.</li></ol>`}
        <p class="note">Points update with each check-in.</p></div>`;
    };
    view.addEventListener('click', e => { const b = e.target.closest('[data-t]'); if (b) { tab = b.dataset.t; draw(); } });
    draw();
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start); else start();
})();
