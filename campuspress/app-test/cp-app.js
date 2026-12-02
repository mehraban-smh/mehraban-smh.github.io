/* ---------- the CampusPress version (sites.swansea.ac.uk/homepulse) ----------
 * Put in by make_cpapp.py just before the app starts.
 *
 * Reminders: the same hourly push reminders as the website version (inside the participant's home hours, never
 * within 45 minutes of a check-in, not while paused, until the study ends), sent by the reminder sender
 * (switch/push/cp-send.js, run by GitHub Actions) from the locked records this app leaves on the site
 * (switch-cp.js: subscribed(), schedule(), and a record with every check-in). PUSH keeps the app's own screens and
 * flows ('on', 'off', 'blocked', 'install', 'unsupported'); only how a phone subscribes changes:
 *   iPhone and iPad: the app added to the Home Screen subscribes itself with Safari's Declarative Web Push
 *     (window.pushManager: no service worker needed; iOS 18.4 or later). Before joining, an iPhone gets the app's
 *     "Add to your Home Screen first" screen, as before.
 *   Android and computers: this site cannot have a service worker, so "Turn on notifications" opens the study's
 *     reminders page (CFG.cp.remindPage, on the research team's website), which asks for permission there and
 *     comes straight back with the subscription (#push=..., taken by switch-cp.js).
 * Participants use one phone for the whole study, which keeps their check-ins (switch-cp.js). */
const CPX = SWITCH.cp;
const REMIND_PAGE = (CFG.cp && CFG.cp.remindPage) || '';
const DECLARATIVE = 'pushManager' in window;               // only used in the Home Screen app (PUSH.standalone)
const CP_ENDPOINT_KEY = 'switch_cp_endpoint';             // the iPhone subscription last sent to the reminder sender
const CP_NO_PUSH_KEY = 'switch_cp_no_push';               // '1': the reminders page found this browser cannot show notifications
const iosBelow = (maj, min) => { const m = /OS (\d+)_(\d+)/.exec(navigator.userAgent); return !!m && (+m[1] < maj || (+m[1] === maj && +m[2] < min)); };

Object.assign(CY, {
  'Please use {app} on this phone for the whole study: your check-ins and points are kept on it.':
    'Defnyddiwch {app} ar y ffôn hwn drwy gydol yr astudiaeth, os gwelwch yn dda: mae’ch cofnodion a’ch pwyntiau’n cael eu cadw arno.',
  'Please sign in on the phone you joined on: your check-ins and points are kept there.':
    'Mewngofnodwch ar y ffôn y gwnaethoch chi ymuno arno, os gwelwch yn dda: mae’ch cofnodion a’ch pwyntiau’n cael eu cadw yno.',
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
    'Bydd eich nodiadau atgoffa’n dechrau cyn gynted ag y byddwch chi wedi ymuno â’r astudiaeth neu wedi mewngofnodi.'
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
})();
const signedIn0 = signedIn;
signedIn = async function(r){ await signedIn0(r); usePendingSub(); };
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
  if(PUSH.ios || PUSH.status() !== 'on') return html;
  return html + `<p class="note center"><button class="btn link" data-act="notif-on">${ic('refresh')} ${tr('Reminders not arriving? Check them')}</button></p>`;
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
