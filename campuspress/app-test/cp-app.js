/* ---------- the CampusPress version (sites.swansea.ac.uk/homepulse) ----------
 * Put in by make_cpapp.py just before the app starts. The University site cannot send notifications (it cannot hold
 * the file a phone needs for them, nor run anything on a timer), so the phone itself reminds the participant: the app
 * makes a calendar file with an alert every hour inside the participant's "at home" hours (weekdays and weekends
 * separately), repeating every day until the study ends. Participants use one phone for the whole study, which keeps
 * their check-ins (switch-cp.js). */
const CPX = SWITCH.cp;
const calState = () => CPX.calendar() || null;
const studyEndWord = () => { const d = new Date((CFG.studyEnd || '2027-01-15') + 'T12:00:00'); return d.getDate() + ' ' + I18N.monthName(d.getMonth(), false); };

Object.assign(CY, {
  'Add hourly reminders to your calendar': 'Ychwanegwch nodiadau atgoffa bob awr at eich calendr',
  'One an hour while you&rsquo;re at home': 'Un bob awr tra byddwch chi gartref',
  'Hourly reminders in your calendar': 'Nodiadau atgoffa bob awr yn eich calendr',
  'On this site, your phone&rsquo;s calendar reminds you: an alert every hour while you&rsquo;re usually at home. Set your hours below, then add the reminders to your calendar.':
    'Ar y wefan hon, mae calendr eich ffôn yn eich atgoffa: rhybudd bob awr tra byddwch chi gartref fel arfer. Gosodwch eich oriau isod, yna ychwanegwch y nodiadau atgoffa at eich calendr.',
  'Add the hourly reminders to my calendar': 'Ychwanegu’r nodiadau atgoffa bob awr at fy nghalendr',
  'Download the calendar file': 'Lawrlwytho’r ffeil calendr',
  'Open the downloaded file with your phone&rsquo;s calendar app to add the reminders. Samsung Calendar opens it straight away; if your calendar can&rsquo;t, please contact the research team.':
    'Agorwch y ffeil a lawrlwythwyd gydag ap calendr eich ffôn i ychwanegu’r nodiadau atgoffa. Mae Samsung Calendar yn ei hagor yn syth; os na all eich calendr chi, cysylltwch â’r tîm ymchwil.',
  '{n} reminders a week, each repeating until {end}, the last day of the study. You can delete them from your calendar afterwards.':
    '{n} nodyn atgoffa’r wythnos, pob un yn ailadrodd tan {end}, diwrnod olaf yr astudiaeth. Gallwch chi eu dileu o’ch calendr wedyn.',
  'Added to your calendar on {date}. If you change your hours, delete the old HomePulse reminders and add them again.':
    'Wedi’u hychwanegu at eich calendr ar {date}. Os byddwch chi’n newid eich oriau, dilëwch yr hen nodiadau atgoffa HomePulse a’u hychwanegu eto.',
  'I&rsquo;ve added them': 'Rydw i wedi’u hychwanegu',
  'Thank you. Your reminders are noted.': 'Diolch. Rydyn ni wedi nodi’ch nodiadau atgoffa.',
  'The calendar reminders come every hour inside these hours.': 'Daw nodiadau atgoffa’r calendr bob awr o fewn yr oriau hyn.',
  'HomePulse check-in': 'Cofnod HomePulse',
  'How does your home feel? Open HomePulse:': 'Sut mae’ch cartref yn teimlo? Agorwch HomePulse:',
  'Please use {app} on this phone for the whole study: your check-ins and points are kept on it.':
    'Defnyddiwch {app} ar y ffôn hwn drwy gydol yr astudiaeth, os gwelwch yn dda: mae’ch cofnodion a’ch pwyntiau’n cael eu cadw arno.',
  'Please sign in on the phone you joined on: your check-ins and points are kept there.':
    'Mewngofnodwch ar y ffôn y gwnaethoch chi ymuno arno, os gwelwch yn dda: mae’ch cofnodion a’ch pwyntiau’n cael eu cadw yno.',
  'Test version on the University site': 'Fersiwn prawf ar wefan y Brifysgol'
});

/* ---- the hourly reminders: one calendar event per hour of the at-home hours, repeating until the study ends ---- */
const p2 = n => String(n).padStart(2, '0');
const ymd = d => `${d.getFullYear()}${p2(d.getMonth() + 1)}${p2(d.getDate())}`;
/* the whole hours inside one day type's windows: 07:00-22:00 gives 7, 8, ... 21 */
function slotsOf(h, p){
  const out = new Set(), add = (s, e) => { const a = hm(s), b = hm(e); if(!a || !b) return; const from = a[0] * 60 + a[1], to = b[0] * 60 + b[1];
    for(let m = Math.ceil(from / 60) * 60; m < to; m += 60) out.add(m / 60); };
  add(h[p + '_start'], h[p + '_end']);
  if(h[p + '2_start'] && h[p + '2_end']) add(h[p + '2_start'], h[p + '2_end']);
  return Array.from(out).sort((a, b) => a - b);
}
/* the events: the same hours every day, or weekdays and weekends apart */
function calEvents(h){
  const wd = slotsOf(h, 'weekday'), we = slotsOf(h, 'weekend');
  if(wd.join() === we.join()) return wd.map(hr => ({ hr, days: null }));
  return wd.map(hr => ({ hr, days: 'MO,TU,WE,TH,FR' })).concat(we.map(hr => ({ hr, days: 'SA,SU' })));
}
const weeklyCount = ev => ev.reduce((n, e) => n + (e.days ? e.days.split(',').length : 7), 0);
function firstDay(days){
  const d = new Date(); d.setHours(12, 0, 0, 0);
  const codes = ['SU', 'MO', 'TU', 'WE', 'TH', 'FR', 'SA'];
  for(let i = 0; i < 7 && days && !days.split(',').includes(codes[d.getDay()]); i++) d.setDate(d.getDate() + 1);
  return d;
}
function icsText(h){
  const until = (CFG.studyEnd || '2027-01-15').replace(/-/g, '');
  const stamp = new Date().toISOString().replace(/[-:]/g, '').replace(/\.\d+Z$/, 'Z');
  const txt = s => String(s).replace(/\\/g, '\\\\').replace(/;/g, '\\;').replace(/,/g, '\\,').replace(/\n/g, '\\n');
  const plain = s => String(s).replace(/&rsquo;/g, '’').replace(/&[a-z]+;/g, ' ');
  const title = plain(tr('HomePulse check-in')), desc = plain(tr('How does your home feel? Open HomePulse:')) + ' ' + APP_URL;
  const enc = new TextEncoder();
  const fold = line => { const out = []; let s = line; while(enc.encode(s).length > 73){ let n = 73; while(enc.encode(s.slice(0, n)).length > 73) n--; out.push(s.slice(0, n)); s = ' ' + s.slice(n); } out.push(s); return out.join('\r\n'); };
  const L = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//Swansea University//HomePulse//EN', 'CALSCALE:GREGORIAN', 'METHOD:PUBLISH', 'X-WR-CALNAME:HomePulse'];
  calEvents(h).forEach(e => {
    L.push('BEGIN:VEVENT', `UID:homepulse-${PARTICIPANT || 'x'}-${e.days ? (e.days === 'SA,SU' ? 'we' : 'wd') : 'all'}-${p2(e.hr)}-${stamp}@sites.swansea.ac.uk`, `DTSTAMP:${stamp}`,
      `DTSTART:${ymd(firstDay(e.days))}T${p2(e.hr)}0000`, 'DURATION:PT10M',
      e.days ? `RRULE:FREQ=WEEKLY;BYDAY=${e.days};UNTIL=${until}T235900` : `RRULE:FREQ=DAILY;UNTIL=${until}T235900`,
      'SUMMARY:' + txt(title), 'DESCRIPTION:' + txt(desc), 'URL:' + APP_URL, 'TRANSP:TRANSPARENT',
      'BEGIN:VALARM', 'ACTION:DISPLAY', 'DESCRIPTION:' + txt(title), 'TRIGGER:PT0M', 'END:VALARM', 'END:VEVENT');
  });
  L.push('END:VCALENDAR');
  return L.map(fold).join('\r\n') + '\r\n';
}
function addCalendarFile(h){
  const ics = icsText(h);
  if(PUSH.ios){ location.href = 'data:text/calendar;charset=utf-8,' + encodeURIComponent(ics); return; }
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([ics], { type: 'text/calendar' }));
  a.download = 'homepulse-reminders.ics';
  document.body.appendChild(a); a.click();
  setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 5000);
}
function calMsg(t, kind){ const m = $('#calMsg'); if(!m) return; m.hidden = false; m.className = 'msg' + (kind === 'ok' ? ' ok' : kind === 'warn' ? ' warn' : ''); m.innerHTML = ic(kind === 'ok' ? 'checkc' : kind === 'warn' ? 'alert' : 'info') + '<div>' + t + '</div>'; }
function saveCal(h, how){ CPX.setCalendar({ hours: h, how, at: new Date().toISOString() }); }
/* the hours in the form (saved first, as "Save hours" does), or null with the form's own message when they don't work */
function formHours(){
  const h = $('#h_ws') ? readHours() : hours(), why = hoursProblem(h);
  if(why){ remMsg(why, 'warn'); return null; }
  LS.set(HOURS_KEY, JSON.stringify(h)); remDraft = null;
  return h;
}
function calBlock(){
  const c = calState(), n = weeklyCount(calEvents(remDraft || hours()));
  return `<div class="cp-btns">
      <p class="note">${tr('{n} reminders a week, each repeating until {end}, the last day of the study. You can delete them from your calendar afterwards.', { n, end: studyEndWord() })}</p>
      ${c && c.at ? `<div class="msg ok">${ic('checkc')}<div>${tr('Added to your calendar on {date}. If you change your hours, delete the old HomePulse reminders and add them again.', { date: shortDate(new Date(c.at)) })}</div></div>` : ''}
      <div class="msg" id="calMsg" role="status" hidden></div>
      <button class="btn primary" data-act="cp-ics">${ic('calendar')} ${tr(PUSH.ios ? 'Add the hourly reminders to my calendar' : 'Download the calendar file')}</button>
      <button class="btn link" data-act="cp-cal-done">${ic('check')} ${tr('I&rsquo;ve added them')}</button>
    </div>`;
}

/* ---- Today and Settings: the reminders card and section become the hourly calendar reminders ---- */
const statusCard0 = statusCard;
statusCard = function(){
  if(PUSH.status() !== 'unconfigured' || studyOver() || (store.paused && new Date(store.paused) > Date.now())) return statusCard0();
  const on = !!(calState() && calState().at);
  const title = on ? tr('Next check-in window {when}', { when: whenWord(nextReminder()) }) : tr('Add hourly reminders to your calendar');
  const sub = on ? tr('Hourly reminders in your calendar') : tr('One an hour while you&rsquo;re at home');
  return `<button class="status" data-act="go-reminders">${ic(on ? 'calendar' : 'bell')}<div><b>${title}</b><span>${sub}</span></div>${ic('chev', 'go')}</button>`;
};
const remindersSection0 = remindersSection;
remindersSection = function(){
  const html = remindersSection0();
  if(PUSH.status() !== 'unconfigured' || studyOver()) return html;
  const oldMsg = `<div class="msg">${ic('info')}<div>${tr('Reminders start once the study database is connected. Your home hours are saved on this phone now.')}</div></div>`;
  const oldNote = tr('Reminders only arrive inside these hours, never within {gap} minutes of a check-in, and not while you&rsquo;ve said you&rsquo;re out.', { gap: GAP_MIN });
  const intro = `<div class="msg">${ic('calendar')}<div>${tr('On this site, your phone&rsquo;s calendar reminds you: an alert every hour while you&rsquo;re usually at home. Set your hours below, then add the reminders to your calendar.')}</div></div>`;
  return html.replace(oldMsg, intro).replace(oldNote, tr('The calendar reminders come every hour inside these hours.')) + calBlock();
};

/* ---- one phone for the study: Settings and Sign in say so ---- */
const settings0 = SCREENS.settings;
SCREENS.settings = () => {
  const note = `<p class="note">${tr('To sign in on another phone or tablet, you need your participant ID and your PIN.')}</p>`;
  return settings0().replace(note, `<p class="note">${tr('Please use {app} on this phone for the whole study: your check-ins and points are kept on it.', { app: APP })}</p>`)
    .replace(`<section class="card about"><b class="card-t">${tr('About')}</b>`, `<section class="card about"><b class="card-t">${tr('About')}</b><p class="note"><b>${tr('Test version on the University site')}</b></p>`);
};
const signin0 = SCREENS.signin;
SCREENS.signin = () => signin0().replace('<div class="actions"><button class="btn primary" type="button" data-act="signin">',
  `<p class="note">${tr('Please sign in on the phone you joined on: your check-ins and points are kept there.')}</p><div class="actions"><button class="btn primary" type="button" data-act="signin">`);

document.addEventListener('click', async e => {
  const b = e.target.closest('[data-act^="cp-"]'); if(!b || b.disabled) return;
  switch(b.dataset.act){
    case 'cp-ics': {
      const h = formHours(); if(!h) break;
      saveCal(h, PUSH.ios ? 'ios' : 'file'); addCalendarFile(h);
      if(!PUSH.ios){ rerender(); calMsg(tr('Open the downloaded file with your phone&rsquo;s calendar app to add the reminders. Samsung Calendar opens it straight away; if your calendar can&rsquo;t, please contact the research team.'), 'ok'); }
      break; }
    case 'cp-cal-done': {
      const h = formHours(); if(!h) break;
      const c = calState(); saveCal(h, c && c.how ? c.how : 'manual'); rerender(); calMsg(tr('Thank you. Your reminders are noted.'), 'ok');
      break; }
  }
});
