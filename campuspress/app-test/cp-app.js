/* ---------- the CampusPress version (sites.swansea.ac.uk/homepulse) ----------
 * Put in by make_cpapp.py just before the app starts. The University site cannot send notifications, so the reminders
 * come from the phone's own calendar: four times a day that the participant chooses, added as events that repeat
 * every day until the study ends, each with an alert. Participants use one phone for the whole study, which keeps
 * their check-ins (switch-cp.js). */
const CPX = SWITCH.cp;
const CAL_DEFAULT = ['08:00', '12:30', '17:30', '20:30'];
const calState = () => CPX.calendar() || null;
const calTimes = () => { const c = calState(); return c && Array.isArray(c.times) && c.times.length === 4 ? c.times : CAL_DEFAULT; };
const timesWord = t => t.join(' &middot; ');
const studyEndWord = () => { const d = new Date((CFG.studyEnd || '2027-01-15') + 'T12:00:00'); return d.getDate() + ' ' + I18N.monthName(d.getMonth(), false); };

Object.assign(CY, {
  'Add reminders to your calendar': 'Ychwanegwch nodiadau atgoffa at eich calendr',
  'Four a day, at times you choose': 'Pedwar y dydd, ar adegau rydych chi’n eu dewis',
  'Calendar reminders at {times}': 'Nodiadau atgoffa yn y calendr am {times}',
  'Reminder times': 'Amseroedd nodiadau atgoffa',
  'Reminder {n}': 'Nodyn atgoffa {n}',
  'On this site, reminders come from your phone&rsquo;s calendar. Choose four times a day when you&rsquo;re usually at home, then add them to your calendar.':
    'Ar y wefan hon, daw’r nodiadau atgoffa o galendr eich ffôn. Dewiswch bedwar amser y dydd pan fyddwch chi gartref fel arfer, yna ychwanegwch nhw at eich calendr.',
  'Each reminder repeats every day until {end}, the last day of the study. You can delete them from your calendar afterwards.':
    'Mae pob nodyn atgoffa’n ailadrodd bob dydd tan {end}, diwrnod olaf yr astudiaeth. Gallwch chi eu dileu o’ch calendr wedyn.',
  'Added to your calendar: {times}.': 'Wedi’u hychwanegu at eich calendr: {times}.',
  'Add to my calendar': 'Ychwanegu at fy nghalendr',
  'Download the calendar file': 'Lawrlwytho’r ffeil calendr',
  'Or download the calendar file': 'Neu lawrlwythwch y ffeil calendr',
  'Google Calendar: add each time': 'Google Calendar: ychwanegwch bob amser',
  'Add {time}': 'Ychwanegu {time}',
  'I&rsquo;ve added them': 'Rydw i wedi’u hychwanegu',
  'Please choose four different times.': 'Dewiswch bedwar amser gwahanol, os gwelwch yn dda.',
  'Open the file to add the four reminders to your calendar.': 'Agorwch y ffeil i ychwanegu’r pedwar nodyn atgoffa at eich calendr.',
  'Thank you. Your reminder times are saved.': 'Diolch. Mae amseroedd eich nodiadau atgoffa wedi’u cadw.',
  'The app uses these hours to show when your next check-in opens. The calendar reminders come at the times above.':
    'Mae’r ap yn defnyddio’r oriau hyn i ddangos pryd mae’ch cofnod nesaf yn agor. Daw nodiadau atgoffa’r calendr ar yr amseroedd uchod.',
  'HomePulse check-in': 'Cofnod HomePulse',
  'How does your home feel? Open HomePulse:': 'Sut mae’ch cartref yn teimlo? Agorwch HomePulse:',
  'Please use {app} on this phone for the whole study: your check-ins and points are kept on it.':
    'Defnyddiwch {app} ar y ffôn hwn drwy gydol yr astudiaeth, os gwelwch yn dda: mae’ch cofnodion a’ch pwyntiau’n cael eu cadw arno.',
  'Please sign in on the phone you joined on: your check-ins and points are kept there.':
    'Mewngofnodwch ar y ffôn y gwnaethoch chi ymuno arno, os gwelwch yn dda: mae’ch cofnodion a’ch pwyntiau’n cael eu cadw yno.',
  'Test version on the University site': 'Fersiwn prawf ar wefan y Brifysgol'
});

/* ---- the calendar reminders: an .ics file (iPhone, computers, most Android calendars) or Google Calendar links ---- */
const p2 = n => String(n).padStart(2, '0');
const ymd = d => `${d.getFullYear()}${p2(d.getMonth() + 1)}${p2(d.getDate())}`;
function icsText(times){
  const today = ymd(new Date()), until = (CFG.studyEnd || '2027-01-15').replace(/-/g, '');
  const stamp = new Date().toISOString().replace(/[-:]/g, '').replace(/\.\d+Z$/, 'Z');
  const txt = s => String(s).replace(/\\/g, '\\\\').replace(/;/g, '\\;').replace(/,/g, '\\,').replace(/\n/g, '\\n');
  const plain = s => String(s).replace(/&rsquo;/g, '’').replace(/&[a-z]+;/g, ' ');
  const title = plain(tr('HomePulse check-in')), desc = plain(tr('How does your home feel? Open HomePulse:')) + ' ' + APP_URL;
  const fold = line => { const out = []; let s = line; while(new TextEncoder().encode(s).length > 73){ let n = 73; while(new TextEncoder().encode(s.slice(0, n)).length > 73) n--; out.push(s.slice(0, n)); s = ' ' + s.slice(n); } out.push(s); return out.join('\r\n'); };
  const L = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//Swansea University//HomePulse//EN', 'CALSCALE:GREGORIAN', 'METHOD:PUBLISH', 'X-WR-CALNAME:HomePulse'];
  times.forEach((t, i) => {
    const [h, m] = t.split(':');
    L.push('BEGIN:VEVENT', `UID:homepulse-${PARTICIPANT || 'x'}-${i + 1}-${stamp}@sites.swansea.ac.uk`, `DTSTAMP:${stamp}`,
      `DTSTART:${today}T${h}${m}00`, 'DURATION:PT10M', `RRULE:FREQ=DAILY;UNTIL=${until}T235900`,
      'SUMMARY:' + txt(title), 'DESCRIPTION:' + txt(desc), 'URL:' + APP_URL, 'TRANSP:TRANSPARENT',
      'BEGIN:VALARM', 'ACTION:DISPLAY', 'DESCRIPTION:' + txt(title), 'TRIGGER:PT0M', 'END:VALARM', 'END:VEVENT');
  });
  L.push('END:VCALENDAR');
  return L.map(fold).join('\r\n') + '\r\n';
}
function gcalLink(t){
  const d = new Date(), [h, m] = t.split(':').map(Number), e = new Date(d.getFullYear(), d.getMonth(), d.getDate(), h, m + 10);
  const plain = s => String(s).replace(/&rsquo;/g, '’').replace(/&[a-z]+;/g, ' ');
  const q = new URLSearchParams({ action: 'TEMPLATE', text: plain(tr('HomePulse check-in')), details: plain(tr('How does your home feel? Open HomePulse:')) + ' ' + APP_URL,
    dates: `${ymd(d)}T${p2(h)}${p2(m)}00/${ymd(e)}T${p2(e.getHours())}${p2(e.getMinutes())}00`, ctz: CFG.timeZone || 'Europe/London',
    recur: `RRULE:FREQ=DAILY;UNTIL=${(CFG.studyEnd || '2027-01-15').replace(/-/g, '')}T235900Z` });
  return 'https://calendar.google.com/calendar/render?' + q.toString();
}
const ANDROID = /Android/i.test(navigator.userAgent);
function readCalTimes(){
  const t = [0, 1, 2, 3].map(i => hhmm(($('#cp_t' + i) || {}).value || '')).filter(Boolean);
  return t.length === 4 && new Set(t).size === 4 ? t.sort() : null;
}
function calMsg(t, kind){ const m = $('#calMsg'); if(!m) return; m.hidden = false; m.className = 'msg' + (kind === 'ok' ? ' ok' : kind === 'warn' ? ' warn' : ''); m.innerHTML = ic(kind === 'ok' ? 'checkc' : kind === 'warn' ? 'alert' : 'info') + '<div>' + t + '</div>'; }
function saveCal(times, how){ CPX.setCalendar({ times, how, at: new Date().toISOString() }); }
function calBlock(){
  const c = calState(), t = calTimes();
  return `<div class="msg">${ic('calendar')}<div>${tr('On this site, reminders come from your phone&rsquo;s calendar. Choose four times a day when you&rsquo;re usually at home, then add them to your calendar.')}</div></div>
    <div class="hours cp-cal"><div class="lab">${tr('Reminder times')}</div>
      <div class="cp-times">${t.map((v, i) => `<input type="time" class="time-in" id="cp_t${i}" value="${esc(v)}" aria-label="${tr('Reminder {n}', { n: i + 1 })}">`).join('')}</div>
      <p class="note">${tr('Each reminder repeats every day until {end}, the last day of the study. You can delete them from your calendar afterwards.', { end: studyEndWord() })}</p></div>
    ${c && c.at ? `<div class="msg ok">${ic('checkc')}<div>${tr('Added to your calendar: {times}.', { times: timesWord(c.times) })}</div></div>` : ''}
    <div class="msg" id="calMsg" role="status" hidden></div>
    <div class="cp-btns">
      ${ANDROID
        ? `<div class="cp-g"><b>${tr('Google Calendar: add each time')}</b><div class="btn-row">${t.map((v, i) => `<button class="btn secondary sm" data-act="cp-gcal" data-i="${i}">${ic('plus')} ${tr('Add {time}', { time: esc(v) })}</button>`).join('')}</div></div>
           <button class="btn secondary" data-act="cp-ics">${ic('calendar')} ${tr('Or download the calendar file')}</button>`
        : `<button class="btn primary" data-act="cp-ics">${ic('calendar')} ${tr(PUSH.ios ? 'Add to my calendar' : 'Download the calendar file')}</button>`}
      <button class="btn link" data-act="cp-cal-done">${ic('check')} ${tr('I&rsquo;ve added them')}</button>
    </div>`;
}
function addCalendarFile(times){
  const ics = icsText(times);
  if(PUSH.ios){ location.href = 'data:text/calendar;charset=utf-8,' + encodeURIComponent(ics); return; }
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([ics], { type: 'text/calendar' }));
  a.download = 'homepulse-reminders.ics';
  document.body.appendChild(a); a.click();
  setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 5000);
}

/* ---- Today and Settings: the reminders card and section become the calendar ---- */
const statusCard0 = statusCard;
statusCard = function(){
  if(PUSH.status() !== 'unconfigured' || studyOver() || (store.paused && new Date(store.paused) > Date.now())) return statusCard0();
  const c = calState(), on = !!(c && c.at);
  const title = on ? tr('Next check-in window {when}', { when: whenWord(nextReminder()) }) : tr('Add reminders to your calendar');
  const sub = on ? tr('Calendar reminders at {times}', { times: timesWord(c.times) }) : tr('Four a day, at times you choose');
  return `<button class="status" data-act="go-reminders">${ic(on ? 'calendar' : 'bell')}<div><b>${title}</b><span>${sub}</span></div>${ic('chev', 'go')}</button>`;
};
const remindersSection0 = remindersSection;
remindersSection = function(){
  const html = remindersSection0();
  if(PUSH.status() !== 'unconfigured' || studyOver()) return html;
  const oldMsg = `<div class="msg">${ic('info')}<div>${tr('Reminders start once the study database is connected. Your home hours are saved on this phone now.')}</div></div>`;
  const oldNote = tr('Reminders only arrive inside these hours, never within {gap} minutes of a check-in, and not while you&rsquo;ve said you&rsquo;re out.', { gap: GAP_MIN });
  return html.replace(oldMsg, calBlock()).replace(oldNote, tr('The app uses these hours to show when your next check-in opens. The calendar reminders come at the times above.'));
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
      const t = readCalTimes(); if(!t){ calMsg(tr('Please choose four different times.'), 'warn'); break; }
      saveCal(t, PUSH.ios ? 'ios' : 'file'); addCalendarFile(t);
      if(!PUSH.ios){ rerender(); calMsg(tr('Open the file to add the four reminders to your calendar.'), 'ok'); }
      break; }
    case 'cp-gcal': {
      const t = readCalTimes(); if(!t){ calMsg(tr('Please choose four different times.'), 'warn'); break; }
      window.open(gcalLink(t[Number(b.dataset.i) || 0]), '_blank', 'noopener');
      saveCal(t, 'google'); b.innerHTML = ic('check') + ' ' + esc(t[Number(b.dataset.i) || 0]);
      break; }
    case 'cp-cal-done': {
      const t = readCalTimes(); if(!t){ calMsg(tr('Please choose four different times.'), 'warn'); break; }
      const c = calState(); saveCal(t, c && c.how ? c.how : 'manual'); rerender(); calMsg(tr('Thank you. Your reminder times are saved.'), 'ok');
      break; }
  }
});
