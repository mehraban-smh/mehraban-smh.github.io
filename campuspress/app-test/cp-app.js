/* ---------- the CampusPress version (sites.swansea.ac.uk/homepulse) ----------
 * Put in by make_cpapp.py just before the app starts.
 *
 * Reminders: the same hourly push reminders as the website version (inside the participant's home hours, none for an
 * o'clock time less than 55 minutes after a check-in, not while paused, until the study ends), sent by the reminder sender
 * (switch/push/cp-send.js, run by GitHub Actions) from the locked records this app leaves on the site
 * (switch-cp.js: subscribed(), schedule(), and a record with every check-in). PUSH keeps the app's own screens and
 * flows ('on', 'off', 'blocked', 'install', 'unsupported'); only how a phone subscribes changes:
 *   iPhone and iPad: the app added to the Home Screen subscribes itself with Safari's Declarative Web Push
 *     (window.pushManager: no service worker needed; iOS 18.4 or later). Before joining, an iPhone gets the app's
 *     "Add to your Home Screen first" screen, as before.
 *   Android and computers: this site cannot have a service worker, so "Turn on notifications" opens the study's
 *     reminders page (CFG.cp.remindPage, on the research team's website), which asks for permission there and
 *     comes straight back with the subscription (#push=..., taken by switch-cp.js).
 * Signing in on another phone brings back the participant's answers, check-ins and home hours from the site (switch-cp.js). */
const CPX = SWITCH.cp;
const REMIND_PAGE = (CFG.cp && CFG.cp.remindPage) || '';
const DECLARATIVE = 'pushManager' in window;               // only used in the Home Screen app (PUSH.standalone)
const CP_ENDPOINT_KEY = 'switch_cp_endpoint';             // the iPhone subscription last sent to the reminder sender
const CP_NO_PUSH_KEY = 'switch_cp_no_push';               // '1': the reminders page found this browser cannot show notifications
const iosBelow = (maj, min) => { const m = /OS (\d+)_(\d+)/.exec(navigator.userAgent); return !!m && (+m[1] < maj || (+m[1] === maj && +m[2] < min)); };

Object.assign(CY, {
  'Test version on the University site': 'Fersiwn prawf ar wefan y Brifysgol',
  'Reminders are on': 'Mae’r nodiadau atgoffa ymlaen',
  'You&rsquo;ll get a reminder each hour you&rsquo;re at home, unless you&rsquo;ve just checked in.':
    'Byddwch chi’n cael nodyn atgoffa bob awr rydych chi gartref, oni bai eich bod chi newydd gofnodi.',
  'Notifications were not allowed': 'Ni chafodd hysbysiadau eu caniatáu',
  'Allow them in your browser&rsquo;s settings for the reminders page, then tap Turn on notifications again.':
    'Caniatewch nhw yng ngosodiadau eich porwr ar gyfer tudalen y nodiadau atgoffa, yna tapiwch Troi hysbysiadau ymlaen eto.',
  'Reminders could not be turned on': 'Doedd dim modd troi’r nodiadau atgoffa ymlaen',
  'Please try again. If it keeps happening, email the research team.': 'Rhowch gynnig arall arni. Os yw’n digwydd o hyd, anfonwch e-bost at y tîm ymchwil.',
  'Reminders need iOS 18.4 or later': 'Mae angen iOS 18.4 neu fersiwn mwy diweddar ar gyfer nodiadau atgoffa',
  'Reminders not arriving? Check them': 'Dim nodiadau atgoffa? Gwiriwch nhw',
  'Notifications are allowed': 'Mae hysbysiadau wedi’u caniatáu',
  'Your reminders will start as soon as you&rsquo;ve joined the study or signed in.':
    'Bydd eich nodiadau atgoffa’n dechrau cyn gynted ag y byddwch chi wedi ymuno â’r astudiaeth neu wedi mewngofnodi.',
  '{n} check-in is waiting to be sent|{n} check-ins are waiting to be sent': { one:'{n} cofnod yn aros i gael ei anfon',
    two:'{n} gofnod yn aros i gael eu hanfon', few:'{n} chofnod yn aros i gael eu hanfon', many:'{n} chofnod yn aros i gael eu hanfon',
    other:'{n} cofnod yn aros i gael eu hanfon' },
  'They&rsquo;re safe on this phone and are sent by themselves. You can also tap Send now.':
    'Maen nhw’n ddiogel ar y ffôn hwn ac yn cael eu hanfon yn awtomatig. Gallwch chi hefyd dapio Anfon nawr.',
  'Send now': 'Anfon nawr',
  'Check-ins sent': 'Cofnodion wedi’u hanfon',
  'Not sent yet': 'Heb eu hanfon eto',
  'The University site asked to try again later. Your check-ins are safe on this phone.':
    'Gofynnodd gwefan y Brifysgol am roi cynnig arall arni nes ymlaen. Mae’ch cofnodion yn ddiogel ar y ffôn hwn.',
  'This app is protected by reCAPTCHA and the Google {privacy} and {terms} apply.':
    'Mae’r ap hwn wedi’i ddiogelu gan reCAPTCHA, ac mae {privacy} a {terms} Google yn berthnasol.',
  'Sent to the study': 'Wedi’i anfon i’r astudiaeth',
  'Sending to the study&hellip;': 'Wrthi’n ei anfon i’r astudiaeth&hellip;',
  'Not sent yet. It&rsquo;s safe on this phone, and the app keeps trying by itself.':
    'Heb ei anfon eto. Mae’n ddiogel ar y ffôn hwn, ac mae’r ap yn dal i geisio ei anfon yn awtomatig.',
  'Last reply from the University site ({time}):': 'Ateb diwethaf gwefan y Brifysgol ({time}):',
  'Privacy Policy': 'Polisi Preifatrwydd',
  'Terms of Service': 'Thelerau Gwasanaeth'          // only after "a" (and), so mutated
});

/* ---- what the reminder sender needs to know: the schedule ---- */
const HOUR_FIELDS = ['weekday_start', 'weekday_end', 'weekend_start', 'weekend_end', 'weekday2_start', 'weekday2_end', 'weekend2_start', 'weekend2_end'];
function remState(extra){
  const h = hours(), paused = store.paused && new Date(store.paused) > Date.now() ? new Date(store.paused).toISOString() : null;
  const hh = {}; HOUR_FIELDS.forEach(k => { hh[k] = h[k] || null; });
  return Object.assign({ on: true, hours: hh, tz: zone(), paused_until: paused, lang: LANG === 'cy' ? 'cy' : 'en' }, extra || {});
}

/* ---- PUSH: how this phone gets the reminders ---- */
PUSH.iosOld = PUSH.ios && iosBelow(18, 4);
PUSH.supported = PUSH.ios ? DECLARATIVE : !!REMIND_PAGE;
PUSH.status = function(){
  if(!this.configured) return 'unconfigured';
  if(this.ios){
    if(this.iosOld) return 'unsupported';
    if(!this.standalone) return 'install';
    if(!DECLARATIVE) return 'unsupported';
    if('Notification' in window && Notification.permission === 'denied') return 'blocked';
  } else if(!REMIND_PAGE || LS.get(CP_NO_PUSH_KEY) === '1') return 'unsupported';
  return LS.get('switch_push') === 'on' ? 'on' : 'off';
};
PUSH.enable = async function(){
  const fail = (kind, msg) => Object.assign(new Error(msg), { kind });
  if(this.ios){
    // subscribe() asks about notifications itself, and only in direct response to a tap: it is the first thing done
    let sub;
    try{ sub = await window.pushManager.subscribe({ userVisibleOnly:true, applicationServerKey: b64ToBytes(CFG.vapidPublicKey) }); }
    catch(e){
      const perm = 'Notification' in window ? Notification.permission : 'default';
      if(perm === 'denied') return 'blocked';
      if(e && e.name === 'NotAllowedError') return 'dismissed';
      throw fail('subscribe', tr('This phone&rsquo;s notification service did not answer. Please try again in a moment.'));
    }
    try{ await CPX.subscribed(sub.toJSON(), 'ios', remState()); LS.set(CP_ENDPOINT_KEY, sub.endpoint); }
    catch(e){ if(e.notSignedIn){ keyLost(); throw fail('signin', tr('This phone needs to sign in again first.')); } throw fail('save', tr('This phone could not be registered. Check the connection and try again.')); }
    LS.set('switch_push','on'); LS.del('switch_push_lost');
    return 'on';
  }
  // Android and computers: the reminders page asks, subscribes and comes straight back (#push=...)
  location.href = REMIND_PAGE + '?back=' + encodeURIComponent(APP_URL) + '&lang=' + (LANG === 'cy' ? 'cy' : 'en');
  return new Promise(() => {});
};
PUSH.disable = async function(){
  if(this.ios && DECLARATIVE){ try{ const s = await window.pushManager.getSubscription(); if(s) await s.unsubscribe(); }catch(e){} LS.del(CP_ENDPOINT_KEY); }
  CPX.schedule(remState({ on:false }));
  LS.set('switch_push','off'); LS.del('switch_push_lost'); LS.del(SCHED_KEY);
};
/* Schedule changes (hours, "Not right now", a check-in clearing a pause, the language) go to the sender as a new
 * record when they differ from the last one sent; on an iPhone a subscription that has gone shows reminders as
 * stopped, so the participant can turn them on again. */
PUSH.sync = async function(changes){
  if(this.status() !== 'on' || !SWITCH.key()) return null;
  if(this.ios && DECLARATIVE){
    // no service worker, so no pushsubscriptionchange: look each time; a new address goes to the sender at once
    try{
      const s = await window.pushManager.getSubscription();
      if(!s){ LS.set('switch_push','off'); LS.set('switch_push_lost','1'); return null; }
      if(s.endpoint !== LS.get(CP_ENDPOINT_KEY)){ await CPX.subscribed(s.toJSON(), 'ios', remState()); LS.set(CP_ENDPOINT_KEY, s.endpoint); }
    }catch(e){}
  }
  const st = remState();
  if(changes && Object.prototype.hasOwnProperty.call(changes, 'paused_until')) st.paused_until = changes.paused_until || null;
  CPX.schedule(st);
  LS.del(SCHED_KEY);
  return { found:true, enabled:true, paused_until: st.paused_until, settled_at:null };
};

/* ---- back from the reminders page (Android, computers) ----
 * Notifications allowed before joining or signing in (the reminders page opened on its own, say): the subscription
 * waits on this phone (CP_PENDING_KEY) and the reminders start as soon as the participant has joined or signed in. */
const CP_PENDING_KEY = 'switch_cp_pending_sub';
function usePendingSub(){
  let p = null; try{ p = JSON.parse(LS.get(CP_PENDING_KEY) || 'null'); }catch(e){}
  if(!p || !p.sub || !PARTICIPANT || !SWITCH.key()) return false;
  LS.del(CP_PENDING_KEY);
  if(PUSH.ios || !(Date.now() - p.at < 24 * 3600000)) return false;
  LS.set('switch_push','on'); LS.del('switch_push_lost'); LS.del(CP_NO_PUSH_KEY);
  quiet(CPX.subscribed(p.sub, 'web', remState()));
  return true;
}
let CP_PUSH_NEWS = null;
(function(){
  const b = CPX.pushBack();
  if(!b || !(Date.now() - Date.parse(b.at) < 15 * 60000)) return;
  if(b.v.startsWith('ok.')){
    let sub = null;
    try{ sub = JSON.parse(new TextDecoder().decode(b64ToBytes(b.v.slice(3)))); }catch(e){}
    if(sub && sub.endpoint && sub.keys){
      LS.del(CP_NO_PUSH_KEY);                                  // this browser can after all (another one, or fixed since)
      if(PARTICIPANT && SWITCH.key()){
        LS.set('switch_push','on'); LS.del('switch_push_lost'); LS.del(CP_PENDING_KEY);
        quiet(CPX.subscribed(sub, 'web', remState()));
        CP_PUSH_NEWS = 'on'; return;
      }
      LS.set(CP_PENDING_KEY, JSON.stringify({ sub, at: Date.now() }));
      CP_PUSH_NEWS = 'later'; return;
    }
  }
  if(b.v === 'unsupported') LS.set(CP_NO_PUSH_KEY, '1');      // checking in goes ahead without reminders, as on such phones before
  CP_PUSH_NEWS = b.v === 'denied' || b.v === 'dismissed' ? 'denied' : b.v === 'unsupported' ? 'unsupported' : 'error';
  // a technical failure (the phone's push service, the connection), not a choice: as in the app itself, this visit may
  // check in without reminders ("Check in this time") and Today offers to try again
  if(CP_PUSH_NEWS === 'error') notifTrouble = 'error';
})();
const signedIn0 = signedIn;
signedIn = async function(r){
  await signedIn0(r);
  const hb = CPX.hoursBack();                                // the home hours, when signing in brought them back from the site
  if(hb){ const h = {}; Object.keys(DEFAULT_HOURS).forEach(k => { h[k] = hb[k] === undefined ? DEFAULT_HOURS[k] : hb[k]; }); LS.set(HOURS_KEY, JSON.stringify(h)); }
  usePendingSub();
};
if(CP_PUSH_NEWS) setTimeout(() => {
  if(CP_PUSH_NEWS === 'on') showToast({ title:tr('Reminders are on'), sub:tr('You&rsquo;ll get a reminder each hour you&rsquo;re at home, unless you&rsquo;ve just checked in.'), kind:'info', ms:7000 });
  else if(CP_PUSH_NEWS === 'later') showToast({ title:tr('Notifications are allowed'), sub:tr('Your reminders will start as soon as you&rsquo;ve joined the study or signed in.'), kind:'info', ms:9000 });
  else if(CP_PUSH_NEWS === 'denied') showToast({ title:tr('Notifications were not allowed'), sub:tr('Allow them in your browser&rsquo;s settings for the reminders page, then tap Turn on notifications again.'), kind:'info', ms:9000 });
  else if(CP_PUSH_NEWS === 'unsupported') showToast({ title:tr('Reminders aren&rsquo;t available here'), sub:tr('Use Chrome on Android or Safari on iPhone'), kind:'info', ms:9000 });
  else showToast({ title:tr('Reminders could not be turned on'), sub:tr('Please try again. If it keeps happening, email the research team.'), kind:'info', ms:9000 });
  rerender();
}, 900);

/* Android and computers: Chrome can withdraw a site's notification permission when its reminders are never tapped,
 * and this site cannot see that; Settings offers a check, which visits the reminders page again (no tap needed there
 * when notifications are still allowed). */
const remindersSection0 = remindersSection;
remindersSection = function(){
  const html = remindersSection0();
  // the reminders page found no push in this browser: it can be asked again (in Chrome, say, or after an update)
  if(!PUSH.ios && REMIND_PAGE && LS.get(CP_NO_PUSH_KEY) === '1')
    return html + `<p class="note center"><a class="btn link" href="${REMIND_PAGE}?back=${encodeURIComponent(APP_URL)}&lang=${LANG === 'cy' ? 'cy' : 'en'}">${ic('refresh')} ${tr('Try again')}</a></p>`;
  if(PUSH.ios || PUSH.status() !== 'on') return html;
  return html + `<p class="note center"><button class="btn link" data-act="notif-on">${ic('refresh')} ${tr('Reminders not arriving? Check them')}</button></p>`;
};

/* The reminders' language follows the app's at once (the sender writes them in it), not only on the next opening. */
const saveLanguage0 = saveLanguage;
saveLanguage = async function(l){
  await saveLanguage0(l);
  if(PUSH.status() === 'on') quiet(PUSH.sync());
};

/* ---- Settings and the first screen: the test version, and the reCAPTCHA notice ---- */
const rcNotice = () => `<p class="note cp-rc">${tr('This app is protected by reCAPTCHA and the Google {privacy} and {terms} apply.', {
  privacy: `<a href="https://policies.google.com/privacy" target="_blank" rel="noopener">${tr('Privacy Policy')}</a>`,
  terms: `<a href="https://policies.google.com/terms" target="_blank" rel="noopener">${tr('Terms of Service')}</a>` })}</p>`;
const settings0 = SCREENS.settings;
SCREENS.settings = () => settings0()
  .replace(`<section class="card about"><b class="card-t">${tr('About')}</b>`, `<section class="card about"><b class="card-t">${tr('About')}</b><p class="note"><b>${tr('Test version on the University site')}</b></p>`)
  .replace(/<\/section>\s*$/, rcNotice() + '</section>');
const welcome0 = SCREENS.welcome;
SCREENS.welcome = () => welcome0().replace(/<\/div><\/div>\s*$/, rcNotice() + '</div></div>');

/* ---- when the site refuses an entry ----
 * The University site checks each entry from someone who is not signed in with Google reCAPTCHA, which now and then
 * refuses a real person (switch-cp.js). Nothing is lost: check-ins wait in the app's queue, other entries in the
 * outbox. They are tried again on a tap or key press in the app (at most once a minute), every five minutes while the
 * app is open, and when it comes back to the screen. Each try asks reCAPTCHA again, and a visit that asks very often
 * looks less like a person, so the app does not try more often than that. Check-ins waiting more than two minutes show
 * on Today, with Send now. */
const CP_RETRY_MS = 60000, CP_IDLE_MS = 5 * 60000, CP_NOTE_AFTER_MS = 2 * 60000;
let cpLastTry = 0, cpNoteShown = false;
const cpWaiting = () => PARTICIPANT ? SWITCH.pending().filter(r => r.participant === PARTICIPANT && !isHeld(r)) : [];
const cpOverdue = () => cpWaiting().filter(r => Date.now() - (Date.parse(r.ts) || 0) > CP_NOTE_AFTER_MS).length;
/* why the last try did not go through, in the site's own words (switch-cp.js), in small print under the note */
function cpWhy(){
  const e = CPX.lastError && CPX.lastError();
  if(!e || !e.text) return '';
  const at = e.at ? new Date(e.at) : null, n = CPX.refusedCount ? CPX.refusedCount() : 0;
  return `<small class="cp-why">${tr('Last reply from the University site ({time}):', { time: at && !isNaN(at) ? fmt(at) : '' })} ${esc(e.text)}${n > 1 ? ` (&times;${n})` : ''}</small>`;
}
const cpNoteChanged = () => S.screen === 'today' && !sheetUp() && (cpOverdue() > 0) !== cpNoteShown;
function cpRetry(force){
  if(!PARTICIPANT || !SWITCH.key() || document.hidden || navigator.onLine === false) return null;
  if(!cpWaiting().length && !CPX.outboxSize()) return null;
  if(!force && Date.now() - cpLastTry < CP_RETRY_MS) return null;
  cpLastTry = Date.now();
  return flushPending().catch(() => {}).then(() => CPX.flushOutbox().catch(() => {}))
    .then(() => { refreshSync(); if(cpNoteChanged()) rerender(); });
}
document.addEventListener('pointerdown', e => { if(!(e.target && e.target.closest && e.target.closest('[data-cpact]'))) cpRetry(false); }, { capture:true, passive:true });
document.addEventListener('keydown', () => { cpRetry(false); }, { capture:true });
setInterval(() => { if(document.hidden) return; if(Date.now() - cpLastTry >= CP_IDLE_MS) cpRetry(false); if(cpNoteChanged()) rerender(); }, 60000);
document.addEventListener('click', e => {
  const b = e.target && e.target.closest && e.target.closest('[data-cpact="send-now"]'); if(!b) return;
  b.disabled = true;
  Promise.resolve(cpRetry(true)).then(() => {
    const left = cpWaiting().length;
    const e = CPX.lastError && CPX.lastError();
    showToast(left ? { title:tr('Not sent yet'), sub:tr('The University site asked to try again later. Your check-ins are safe on this phone.') + (e && e.text ? ' ' + esc(e.text) : ''), kind:'info', ms:9000 }
      : { title:tr('Check-ins sent'), kind:'info', ms:4000 });
    if(S.screen === 'today' && !sheetUp()) rerender();
  });
});
const today0 = SCREENS.today;
SCREENS.today = () => {
  const html = today0(), n = cpOverdue();
  cpNoteShown = n > 0;
  if(!n) return html;
  const note = `<div class="msg warn cp-wait" role="status">${ic('alert')}<div><b>${trn(n, '{n} check-in is waiting to be sent', '{n} check-ins are waiting to be sent')}</b>
    <span>${tr('They&rsquo;re safe on this phone and are sent by themselves. You can also tap Send now.')}</span>${cpWhy()}
    <button class="btn secondary sm" type="button" data-cpact="send-now">${ic('refresh')} ${tr('Send now')}</button></div></div>`;
  const i = html.indexOf('<button class="cta');
  return i < 0 ? note + html : html.slice(0, i) + note + html.slice(i);
};

/* Right after a check-in, when it is refused, the app does not wait for a tap: it tries again after 1, 3 and 10
 * minutes (then as above). A new check-in or coming back to the app starts that again. The thank-you screen shows
 * whether the check-in has reached the study: sending, sent, or not sent yet. */
const CP_SOON_MS = [60000, 180000, 600000];
let cpSoon = null, cpSoonStep = 0, cpSending = 0;
function cpSendHTML(){
  const l = votes()[0];
  if(!SWITCH.live || !l) return '';
  if(l.synced) return `${ic('checkc','inl')} ${tr('Sent to the study')}`;
  if(!SWITCH.pending().some(r => r.client_id === l.id)) return '';
  if(HELD.has(l.id) || cpSending) return `${ic('refresh','inl')} ${tr('Sending to the study&hellip;')}`;
  return `${ic('alert','inl')} ${tr('Not sent yet. It&rsquo;s safe on this phone, and the app keeps trying by itself.')}
    <button class="btn link sm" type="button" data-cpact="send-now">${tr('Send now')}</button>${cpWhy()}`;
}
function cpSendLine(){ $$('[data-cpsend]').forEach(el => { el.innerHTML = cpSendHTML(); }); }
const done0 = SCREENS.done;
SCREENS.done = () => {
  const html = done0(), line = `<p class="note cp-send" data-cpsend role="status" aria-live="polite">${cpSendHTML()}</p>`;
  const i = html.indexOf('<div class="actions">');
  return i < 0 ? html + line : html.slice(0, i) + line + html.slice(i);
};
const flushPending0 = flushPending;
flushPending = async function(){
  cpSending++; cpLastTry = Date.now(); cpSendLine();
  try { return await flushPending0(); }
  finally {
    cpSending--; cpSendLine();
    if(!cpWaiting().length){ cpSoonStep = 0; clearTimeout(cpSoon); cpSoon = null; }
    else if(!cpSoon && cpSoonStep < CP_SOON_MS.length) cpSoon = setTimeout(() => { cpSoon = null; cpRetry(true); }, CP_SOON_MS[cpSoonStep++]);
  }
};
const hold0 = hold;
hold = row => { cpSoonStep = 0; hold0(row); setTimeout(cpSendLine, 0); };
document.addEventListener('visibilitychange', () => { if(!document.hidden) cpSoonStep = 0; });
