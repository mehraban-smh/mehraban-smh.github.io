/* HomePulse (the SWITCH home comfort study, Swansea) - check-in app: state, screens, sync, reminders, joining,
 * approval and the game. Loaded last (after ../config.js, ../switch-api.js, icons.js, questions.js, game.js).
 * Version 1.0 brings the app level with this site's sister study app (its version 1.3.2): its structure (device
 * keys and PINs, the join wizard, tabs, the Undo hold, Android Back, the offline cache) is ported here and adapted,
 * with the bugs found in its review fixed. Nothing outside switch/ is loaded at run time. */
const CFG = SWITCH.cfg || {};
const APP = esc0(CFG.appName || 'HomePulse');                   // the app's name, from config.js (one place to change it)
function esc0(s){ return String(s).replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c])); }
const URLQ = new URL(location.href).searchParams;
const DEBUG = URLQ.get('debug') === '1';
const FROM_PUSH = URLQ.get('from') === 'push';
const START = (URLQ.get('start') || '').toLowerCase();     // ?start=join or ?start=signin from the study page
const KEY = 'switch_comfort_proto_v1';                      // check-ins kept on this phone (the dashboard's local mode reads it too)
const APPROVED_KEY = 'switch_approved';
const HOME_KEY = 'switch_home';                             // the home profile (participants.home, metric)
const ME_KEY = 'switch_me';                                 // the rest of my_profile: gender, birth year, height, weight, sensitivity, alias
const REG_KEY = 'switch_reg';                               // the join wizard's draft (never the PIN), removed once saved
const PENDING_KEY = 'switch_pending';                       // switch-api.js: check-ins waiting to be sent
const RACE_KEY = p => 'switch_race_' + p;                   // the last race payload of each period, so the Race tab opens at once and offline
const ID_SAVED_KEY = 'switch_id_saved';                     // 1.5.2: the participant ID whose owner said it and the PIN are kept safe
const KEY_LOST_KEY = 'switch_key_lost';                     // '1': this phone was signed out by the server (sign in again)
const POINTS_KEY = 'switch_points';                         // my_points as last read, { at, code, p }: the database's own figures
const BACKFILL_KEY = 'switch_backfill';                     // the code whose older check-ins on this phone have been offered to the database once
const NOTIF_ASKED_KEY = 'switch_notif_asked';               // sessionStorage: "Check in now" has asked about notifications once
const INTERVAL = CFG.reminderIntervalMin || 60;             // minutes between reminders, same as the sender
const GOAL = Math.max(1, Math.round(Number(CFG.dailyGoal) || 4));
const WEEK_GOAL = 7;                                        // the weekly goal: every day of the week a goal day
const GAP_MIN = Math.max(1, Number(CFG.checkinGapMin) || 45);   // a check-in opens this long after the last one; no reminder sooner
const MANUAL_PAUSE_H = 12;                                  // "I'll tell you when I'm back": reminders resume by themselves after this long
const HOLD_MS = 6000;                                       // a new check-in waits this long (Undo) before it is sent
const LOCAL_CODE = 'P00';                                   // the participant code in local mode
const NOT_FOUND_MSG = 'This registration was not found. Please join again or contact the research team.';
const TEAM = '<a href="mailto:s.mehraban2@swansea.ac.uk">s.mehraban2@swansea.ac.uk</a>';
const PROJECT = 'SWITCH &middot; Swansea University';
const pad = n => String(n).padStart(2,'0');
const fmt = d => pad(d.getHours())+':'+pad(d.getMinutes());   // 24-hour clock everywhere
const dayKey = d => d.getFullYear()+'-'+pad(d.getMonth()+1)+'-'+pad(d.getDate());
const MONTHS = ['Jan','Feb','Mar','Apr','May','Jun','Jul','Aug','Sep','Oct','Nov','Dec'];
const MONTHS_LONG = ['January','February','March','April','May','June','July','August','September','October','November','December'];
const DAYS = ['Sunday','Monday','Tuesday','Wednesday','Thursday','Friday','Saturday'];
const LS = { get(k){ try{ return localStorage.getItem(k); }catch(e){ return null; } }, set(k,v){ try{ localStorage.setItem(k,v); }catch(e){} }, del(k){ try{ localStorage.removeItem(k); }catch(e){} } };
const SS = { get(k){ try{ return sessionStorage.getItem(k); }catch(e){ return null; } }, set(k,v){ try{ sessionStorage.setItem(k,v); }catch(e){} }, del(k){ try{ sessionStorage.removeItem(k); }catch(e){} } };
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const quiet = p => { try{ p && p.catch && p.catch(()=>{}); }catch(e){} };
const reduceMotion = () => matchMedia('(prefers-reduced-motion: reduce)').matches;
const readJSON = k => { try{ const v = JSON.parse(LS.get(k) || 'null'); return v && typeof v === 'object' ? v : null; }catch(e){ return null; } };
const hasGame = () => typeof window.GAME === 'object' && !!window.GAME;

/* ---------- times ---------- */
const hm = s => { const m = /^(\d{1,2}):(\d{2})/.exec(s||''); return m ? [Number(m[1]), Number(m[2])] : null; };
function startOfDay(d){ const c = new Date(d); c.setHours(0,0,0,0); return c; }
/* dates in the app's language (i18n.js): "Monday 26 Oct" / "Dydd Llun 26 Hyd" */
const shortDate = d => `${I18N.dayName(d)} ${d.getDate()} ${I18N.monthName(d.getMonth(), true)}`;
function dayTitle(d){
  const now = new Date(), y = new Date(now); y.setDate(y.getDate()-1);
  return dayKey(d)===dayKey(now) ? tr('Today') : dayKey(d)===dayKey(y) ? tr('Yesterday') : shortDate(d);
}
const dateWord = d => tr('{day} at {time}', { day: dayTitle(d), time: fmt(d) });
function agoWord(ts){
  const mins = Math.max(0, Math.round((Date.now() - new Date(ts)) / 60000));
  if(mins < 1) return tr('just now');
  if(mins < 60) return tr('{n} min ago', { n: mins });
  if(mins < 24*60){ const h = Math.round(mins/60); return trn(h, '{n} hour ago', '{n} hours ago'); }
  const days = Math.round((startOfDay(new Date()) - startOfDay(new Date(ts))) / 86400000);
  return days <= 1 ? tr('yesterday') : tr('{n} days ago', { n: days });
}
const secsWord = s => !s ? '' : s < 90 ? trn(s, '{n} second', '{n} seconds') : tr('{m} min {s} s', { m: Math.floor(s/60), s: s%60 });

/* ---------- who is using this phone ---------- */
/* ?p= is no longer read: check-ins need this device's key, which only joining or signing in gives.
 * PARTICIPANT is the participant ID: four digits (4827) from 1.5, P01 ... for those who joined before. Since 1.5 the
 * app keeps no name or email: what an older version kept on this phone (switch_name, the name in the profile and a
 * join draft's name and email) is removed. */
let PARTICIPANT = LS.get('switch_participant') || '';
LS.del('switch_name');
[REG_KEY, ME_KEY].forEach(k => { const d = readJSON(k); const drop = k === REG_KEY ? ['name', 'email'] : ['name'];   // 1.6.1: the profile keeps the email
  if(d && drop.some(x => x in d)){ drop.forEach(x => delete d[x]); LS.set(k, JSON.stringify(d)); } });
let welcomeNote = '';                                       // one-line notice on the welcome screen (see forgetIdentity)
function greeting(){
  const h = new Date().getHours();
  return tr(h < 5 ? 'Good evening' : h < 12 ? 'Good morning' : h < 18 ? 'Good afternoon' : 'Good evening');
}
/* The participant ID, big and clear, to write down: on the waiting screen after joining, and (1.5.2) at the top of
 * Today until the participant has said, twice, that the ID and the PIN are kept safe ("I've written it down", then
 * the pop-up). Signing in with the ID counts as knowing it. */
const idSaved = () => !!PARTICIPANT && LS.get(ID_SAVED_KEY) === PARTICIPANT;
const idCardDue = () => SWITCH.live && !!PARTICIPANT && PARTICIPANT !== LOCAL_CODE && !idSaved();
const idCard = () => `<section class="pid-card" aria-labelledby="pidH"><span class="pid-k" id="pidH">${tr('Your participant ID')}</span><b class="pid">${esc(PARTICIPANT)}</b>
  <p>${tr('We never ask for your name, so this anonymous code is how we link your answers together and know which are yours. Please write it down and keep it carefully: you need it, with your PIN, to sign in on another phone or tablet, and to ask us to withdraw or delete your data. The research team also writes it on your paper questionnaire.')}</p>
  ${idSaved() ? '' : `<button class="btn primary pid-ok" data-act="id-saved">${ic('check')} ${tr('I&rsquo;ve written it down')}</button>`}</section>`;
/* "I've written it down": one more look, so the ID and the PIN really are kept */
function confirmIdSaved(opener){
  openSheet(`<div class="sh-head"><div><div class="eyebrow">${tr('Your participant ID')}</div><b id="sheetTitle">${tr('Are your participant ID and PIN safe?')}</b></div><button class="x" data-act="sheet-close" aria-label="${tr('Close')}">${ic('x')}</button></div>
    <div class="sh-body"><div class="pid-card pid-sm"><span class="pid-k">${tr('Your participant ID')}</span><b class="pid">${esc(PARTICIPANT)}</b></div>
      <p class="sub">${tr('Please check that you have written down your participant ID and your PIN, or saved them somewhere safe. You need both to sign in on another phone or tablet, or if this phone is reset. The research team can&rsquo;t see your PIN: they can only reset it.')}</p>
    <div class="actions"><button class="btn primary" data-act="id-saved-yes">${ic('check')} ${tr('Yes, both are safe')}</button><button class="btn link" data-act="sheet-close">${tr('Not yet')}</button></div></div>`, '[data-act="id-saved-yes"]', opener);
}
const homeProfile = () => readJSON(HOME_KEY);
const meProfile = () => readJSON(ME_KEY) || {};
/* the profile has been read (my_profile, the join wizard): it carries the code. A few fields written before
 * that (the alias at sign-in, the race setting) do not make it known. */
const meKnown = () => meProfile().code === PARTICIPANT && !!PARTICIPANT;

/* ---------- check-ins kept on this phone ---------- */
let store = {votes:[], paused:null, pausedWhy:''};
/* Answers no longer kept (overall comfort, humidity, the air preference, asked before 0.4.0) are dropped from
 * the check-ins on the phone as they load. */
function load(){
  try{
    const s = JSON.parse(LS.get(KEY)||'null');
    if(s && Array.isArray(s.votes)){
      let dropped = false;
      s.votes.forEach(v => ['tc','tcs','hum','air_pref'].forEach(k => { if(v && k in v){ delete v[k]; dropped = true; } }));
      // A row of version 0.4.0 has no code: it belongs to the code that was on this phone (switch_participant),
      // never to whoever signs in next. With no code on the phone it belongs to nobody known ('?': kept, never
      // shown, never sent). It was answered with the 0.4.0 questions, so it keeps that app_version when it is sent.
      s.votes.forEach(v => { if(v && !v.p){ v.p = PARTICIPANT || '?'; v.v = v.v || '0.4.0'; dropped = true; } });
      store = Object.assign({paused:null, pausedWhy:''}, s);
      if(dropped) save();
    }
  }catch(e){}
}
function save(){ LS.set(KEY, JSON.stringify(store)); }
/* Each check-in carries the code it was made under (p), so a second person signing in on the same phone
 * never sees the first one's history, points or streak (rows of 0.4.0 get the phone's code as they load). */
const isMine = v => v.p === PARTICIPANT;
const votes = () => store.votes.filter(isMine).sort((a,b)=>a.ts<b.ts?1:-1);
const lastVote = () => votes()[0] || null;
/* Example data for ?debug=1: about four check-ins a day over nine days, cooler in the morning, with the
 * heating, thermostat and wall answers of 1.0. */
function seed(){
  const now = Date.now(), rows = [];
  const slots = [[7,20,-1,'bedroom','sit',['pyjamas','socks','slippers'],'dark','on'],[8,5,-2,'kitchen','house',['long','trousers','socks'],'no','on'],
    [12,40,0,'office','desk',['tshirt','trousers','socks'],'yes','off'],[17,30,0,'living','sit',['jumper','trousers','socks'],'no','on'],[19,45,1,'living','sit',['tshirt','joggers','socks'],'dark','on'],
    [21,10,1,'living','lying',['tshirt','joggers','blanket'],'dark','off'],[22,30,0,'bedroom','lying',['pyjamas','duvet'],'dark','off']];
  let i = 0;
  for(let d = 8; d >= 0; d--){
    slots.forEach((s, k) => {
      if((d + k) % 3 === 0 && d % 4 !== 1) return;                     // leave gaps so days differ
      const t = new Date(now); t.setDate(t.getDate() - d); t.setHours(s[0], s[1] + (d*7 % 13), 0, 0);
      if(t.getTime() > now - 50*60000) return;
      const drift = (d % 5 === 0 ? 1 : 0) - (d % 7 === 3 ? 1 : 0);
      const tsv = Math.max(-3, Math.min(3, s[2] + drift)), on = s[7] === 'on';
      rows.push({ id:'ex'+(i++), p:PARTICIPANT, ts:t.toISOString(), type: k % 2 ? 'scheduled' : 'self', home:'long', example:true, same:false,
        tsv, tp: tsv < 0 ? 'warmer' : tsv > 0 ? 'cooler' : 'same', ta: Math.abs(tsv) >= 2 ? 'unacceptable' : 'acceptable',
        garments:s[5], clo:cloOf(s[5]), act:s[4], met:byId(ACTS,s[4]).met, room:s[3], air: k===1 ? 'draughty' : k===3 ? 'slight' : 'still', sun:s[6],
        heat:s[7], heat_src: null, heat_for: on ? ['always','1_2h','2_4h'][k % 3] : null, stat: null,
        wall: tsv < 0 ? 'cold' : k % 2 ? 'cool' : 'neutral', actions: k===1 ? ['heat_up'] : k===4 ? ['layer_off'] : [], notes: k===4 ? ['hot_drink'] : [], secs: 24 + (i*7 % 30) });
    });
  }
  store = { votes: store.votes.filter(v => !v.example).concat(rows), paused:null, pausedWhy:'' };
  save();
  if(!homeProfile()) LS.set(HOME_KEY, JSON.stringify(EXAMPLE_HOME));
  if(!meKnown()) LS.set(ME_KEY, JSON.stringify(Object.assign({ code:PARTICIPANT, gender:'prefer_not', age_band:'35_44', height_band:'170_179', weight_band:'70_79', sensitivity:'average', alias:'Puffin', alias_colour:3 }, meProfile(), { code:PARTICIPANT })));
}
const EXAMPLE_HOME = { gender_identity:'prefer_not', postcode_area:'SA2', main_road:'near', home_type:'semi', year_built:'1945_1964', floors:2, bedrooms:3, floor_area_m2:86, epc:'D',
  adults:2, children:1, pets:0, bedroom_share:1, changes:'no', drying:'yes', drying_room:'Kitchen', tariff:'standard', main_heating:['gas'], control_warmth:3, control_air:4, heating_pattern:'timer',
  heating_times:'set', heating_wd_start:'06:30', heating_wd_end:'22:00', heating_we_start:'08:00', heating_we_end:'22:30',
  controls:['room_stat','trvs'], setpoint_c:20, other_heaters:['blankets'], wall_insulation:['cavity'], glazing:'double', bedroom_facing:'SW', bedroom_side:'S',
  feel_cold:'more', feel_warm:'same', window_short:'often', window_long:'rarely', window_night:'sometimes', window_putoff:['noise'],
  vent_kitchen:'use', vent_bathroom:'use', vent_trickle:'rarely', vent_whole_house:'no', overheat:'sometimes', cool_down:['windows','fan'] };

/* ---------- goals, the gap, the streak ---------- */
/* Monday 00:00 of the current calendar week (the week strip and the "this week" figures use it). */
function weekStart(){ const d = startOfDay(new Date()); d.setDate(d.getDate() - ((d.getDay() + 6) % 7)); return d; }
const todayCount = list => { const k = dayKey(new Date()); return list.filter(v => dayKey(new Date(v.ts))===k).length; };
/* The game's points for these check-ins (game.js, the same rules as the database), or null without it. The
 * database is the source of truth: its all-time, week and month figures replace the local ones while they
 * are newer than the last check-in on this phone (between a check-in and the next sync the local ones show). */
function gamePoints(list){
  if(!hasGame()) return null;
  const pts = GAME.points(list, new Date()), sv = readJSON(POINTS_KEY), l = list[0];
  if(sv && sv.p && sv.code === PARTICIPANT && (!l || sv.at >= l.ts) && GAME.ukDay(sv.at) === GAME.ukDay(new Date()))
    ['all_time','week','last_week','month'].forEach(k => { if(typeof sv.p[k] === 'number') pts[k] = sv.p[k]; });
  return pts;
}
async function refreshPoints(){
  if(!SWITCH.live || !SWITCH.key()) return;
  try{ const p = await SWITCH.myPoints(); if(p) LS.set(POINTS_KEY, JSON.stringify({ at:new Date().toISOString(), code:PARTICIPANT, p })); }catch(e){}
}
/* Today's goal figures: check-ins counted today, goal days this week (of 7), the goal-day streak. With the
 * game these follow its rules (a check-in counts when it is GAP_MIN after the last one); without it, plain counts. */
function goals(list, pts){
  if(pts) return { t: pts.todayCount, w: pts.weekGoalDays, streak: pts.streak, best: pts.best || pts.streak, isGoal: k => pts.goalDays.has(k) };
  const per = {}; list.filter(v => new Date(v.ts) >= weekStart()).forEach(v => { const k = dayKey(new Date(v.ts)); per[k] = (per[k]||0) + 1; });
  return { t: todayCount(list), w: Object.values(per).filter(n => n >= GOAL).length, streak: 0, best: 0, isGoal: k => (per[k]||0) >= GOAL };
}
/* When the next check-in opens: GAP_MIN after the last one (from any of the participant's devices), or null
 * when one can be made now. A last check-in stamped in the future (a device with a wrong clock) never locks
 * anyone out. */
function nextOpen(){
  const l = lastVote(); if(!l) return null;
  const t = new Date(l.ts).getTime(), now = Date.now();
  if(!(t <= now + 2*60000)) return null;
  const open = t + GAP_MIN*60000;
  return open > now ? new Date(open) : null;
}
/* the study is over (config studyEnd, UK date): reminders have stopped */
const studyOver = () => !!CFG.studyEnd && dayKey(new Date()) > CFG.studyEnd;

/* ---------- session state and navigation ---------- */
/* S.editFrom: the screen an Edit button was tapped on (the review), where answering that question returns to. */
const TABS = ['today','race','history','settings'];
const ROOTS = TABS.concat(['welcome','pending','install','profile']);
const FLOW_SCREENS = ['athome','away','q','review'];
const fresh = () => ({ screen:'welcome', flow:[], i:0, a:{}, t0:null, mode:'self', same:false, lock:false, hist:[], edit:false, editFrom:'review', editPrev:null, undoTo:null, histN:40 });
let S = fresh();
/* The home profile, before a check-in (its systems and thermostat decide the questions): read from the database
 * first when this phone has not read it yet, with a short "Loading your home profile" wait of a few seconds at
 * most; offline, the copy kept on the phone is used. Resolves to false when there is none to go by at all. */
let profileWait = null;
async function homeReady(opener){
  if(!SWITCH.live || meKnown()) return true;
  if(navigator.onLine !== false){
    busy(opener, true);
    const t = setTimeout(() => showToast({ title:tr('Loading your home profile&hellip;'), kind:'info', ms:6000, tag:'profile' }), 300);
    profileWait = profileWait || Promise.race([refreshProfile(), new Promise(r => setTimeout(r, 6000))]).finally(() => { profileWait = null; });
    await profileWait;
    clearTimeout(t); busy(opener, false);
    if(TOAST && TOAST.o.tag === 'profile') closeToast();
  }
  return meKnown() || !!homeProfile();
}
/* A new check-in, unless the last one was less than GAP_MIN ago: then a sheet says when the next one opens
 * (from a reminder too, over Today). Nobody checks in before their home profile is complete. */
async function startSession(mode, opener, anyway){
  if(needsKey()){ go('signin'); return; }
  if(!(await homeReady(opener))){ showToast({ title:tr('Your home profile has not loaded yet'), sub:tr('Check the connection, then try again'), kind:'error' }); return; }
  if(needsKey()){ go('signin'); return; }                   // reading the profile found the key no longer works
  if(needsProfile()){ startProfile(); render(); return; }
  const from = TABS.includes(S.screen) ? S.screen : 'today';
  const open = nextOpen();
  if(open){ if(firstRender || !TABS.includes(S.screen)) go(from); waitSheet(open, opener); return; }
  if(notifGate() && !(anyway && notifCanSkip())){ if(!TABS.includes(S.screen)) go(from); notifSheet(opener, mode); return; }   // phones and tablets: notifications first
  S = Object.assign(fresh(), { t0:Date.now(), mode, screen:from });
  go('athome');
}
function waitSheet(open, opener){
  const l = lastVote(), mins = Math.max(1, Math.ceil((open - Date.now()) / 60000));
  openSheet(`<div class="sh-head"><div><div class="eyebrow">${tr('Not yet')}</div><b id="sheetTitle">${tr('Come back at {time}', { time: fmt(open) })}</b></div><button class="x" data-act="sheet-close" aria-label="${tr('Close')}">${ic('x')}</button></div>
    <div class="sh-body"><div class="wait-time">${ic('clock')}<div><b>${fmt(open)}</b><span>${trn(mins, 'Your next check-in opens in {n} minute', 'Your next check-in opens in {n} minutes')}</span></div></div>
      <p class="sub">${tr('You checked in at {time}. Check-ins open {gap} minutes after the last one, on any of your devices, so each one tells the study something new about your day.', { time: fmt(new Date(l.ts)), gap: GAP_MIN })}</p>
      <div class="actions"><button class="btn primary" data-act="sheet-close">${tr('OK')}</button></div></div>`, '.sh-body [data-act="sheet-close"]', opener);
}
/* The questions of FLOW_ALL every time, all starting unanswered (clothing offers "Same as last time"). */
function beginQuestions(){
  S.same = false;
  S.a = {};
  refreshFlow();
  S.i = 0; go('q');
}
/* The steps asked depend on the answers so far (the heating) and on the home profile (the thermostat). */
/* The current step is found again by its id when the list changes (an answer, or the profile arriving mid-way). */
function refreshFlow(){
  const cur = S.flow[S.i];
  S.flow = flowFor(S.a);
  const j = cur ? S.flow.indexOf(cur) : -1;
  if(j >= 0) S.i = j; else if(S.i > S.flow.length-1) S.i = Math.max(0, S.flow.length-1);
}
/* Heating off or unsure: how long it has been on is not asked (and forgotten). Which heating is no longer asked. */
function heatRules(){
  const a = S.a;
  delete a.heat_src;
  if(a.heat !== 'on') delete a.heat_for;
  refreshFlow();
}
const answered = (a, q) => (q==='clo' || q==='heat_src') ? Array.isArray(a[q]) && a[q].length > 0
  : (q==='actions' || q==='notes') ? Array.isArray(a[q])
  : q==='stat' ? (typeof a.stat==='number' || a.stat==='none')
  : a[q] !== undefined && a[q] !== null && a[q] !== '';
function go(screen, opts={}){
  closeSheet();
  if(screen==='signin' && S.screen!=='signin') SIGNIN_CODE = false;   // a fresh visit asks for the code only once the database does
  if(screen==='settings') remDraft = null;                  // a fresh visit shows the saved hours
  if(ROOTS.includes(screen)){ S.hist = []; }
  else if(!opts.replace && S.screen!==screen) S.hist.push(S.screen);
  S.screen = screen;
  render();                                                 // a tab's address (#race) is set once the app's entries are unwound (syncHistory)
}
/* The tab in the address (#race; Today has none), on the page's own entry only: replaceState never adds one. */
function tabUrl(){
  if(!TABS.includes(S.screen) || depth || travelling()) return;
  const base = location.pathname + location.search, url = S.screen==='today' ? base : base + '#' + S.screen;
  if(url !== base + location.hash){ try{ history.replaceState(history.state, '', url); }catch(e){} }
}
function next(){
  refreshFlow();
  if(S.edit){
    // an answer edited from the review: back to it, unless it opened a question (the heating went on: which heating, how long)
    const gap = S.flow.findIndex(q => !answered(S.a, q));
    if(gap >= 0 && gap !== S.i){ S.i = gap; render(); return; }
    S.edit = false; S.editPrev = null; S.hist.pop(); S.screen = S.editFrom || 'review'; render(); return;
  }
  if(S.i < S.flow.length-1){ S.i++; render(); } else { go('review'); }
}
/* ---- the Android back gesture and the browser's Back (ported from the sister app, unchanged in behaviour) ----
 * The app moves between screens inside one page, so it keeps one history entry per step that Back should
 * undo: during a check-in, the join wizard and the sign-in, the entry the page opened on stands for the tab
 * (or the welcome screen) and every step forward sits one entry above it, marked { hc, d } with d its height.
 * Back lands on the entry below and popstate takes the app one step back (back()); the app never adds an
 * entry there. Chrome skips entries a page adds without a user's tap since its last Back, so entries are only
 * added after a tap (canPush). The app's own Back, an Edit answered and leaving a flow (Close, Done, Save,
 * Undo, a finished join) go back down to the height the screen needs with history.go(), so no stale entry
 * stays and Back on a tab leaves the app at once. Entries left by an earlier load are adopted and unwound. */
const GUARDED = s => FLOW_SCREENS.includes(s) || ['done','join','profile','homeedit','myhome','signin'].includes(s);
const GUARD = (history.state && history.state.hc) || Date.now();
const heightOf = st => st && st.hc ? (typeof st.d === 'number' ? st.d : 1) : 0;
let depth = heightOf(history.state);                        // the height of the entry the app is on, or will be once its own history.go() lands
let canPush = false;                                        // a tap since the page opened or since the browser's last Back
let travelN = 0, travelAt = 0, pushAfter = false;           // own history.go() calls still to land; entries to add once they have
function travelling(){ if(travelN && Date.now() - travelAt > 2000) travelN = 0; return travelN > 0; }
const wantDepth = () => screenDepth() + sheetUp();
/* How many entries the screen needs above the page's own: the steps Back takes from here to a tab or the
 * welcome screen, counted the way back() takes them, plus one while a sheet is open (Back closes it). */
function screenDepth(){
  const s = S.screen;
  if(s==='join') return REG.edit ? REG_STEPS.length + 1 : REG.step + 1;
  if(s==='profile') return REG.edit ? REG_STEPS.length : REG.step;   // a required step: nothing before the first one
  if(s==='homeedit') return 2;                              // Settings > My home > one section
  if(s==='myhome') return 1;
  if(s==='signin') return needsKey() ? 0 : 1;
  if(s==='done') return 1;                                  // Back goes straight to the tab, never into the saved check-in
  if(!FLOW_SCREENS.includes(s)) return 0;
  const hist = S.hist.slice(); let n = 0, scr = s, i = S.i, edit = S.edit;
  for(;;){
    if(scr==='q' && i>0 && !edit){ n += i; i = 0; }         // the earlier questions, one step each
    n++;
    const prev = hist.pop();
    if(!prev || !FLOW_SCREENS.includes(prev)) return n;
    if(prev==='q' && scr!=='away') i = Math.max(0, S.flow.length-1);
    scr = prev; edit = false;
  }
}
function syncHistory(){
  const want = wantDepth();
  try{
    if(depth > want){ travelN++; travelAt = Date.now(); history.go(want - depth); depth = want; return; }
    if(depth < want && canPush){
      if(travelling()){ pushAfter = true; return; }
      while(depth < want){ depth++; history.pushState({ hc:GUARD, d:depth }, ''); }
    }
  }catch(e){}
  tabUrl();
}
window.addEventListener('popstate', () => {
  const d = heightOf(history.state);
  if(travelling()){
    if(--travelN > 0) return;
    if(d === depth){ tabUrl(); if(pushAfter){ pushAfter = false; setTimeout(syncHistory, 0); } return; }
  }
  canPush = false; pushAfter = false;
  if(S.lock){ clearTimeout(pickTimer); S.lock = false; }    // an answer was about to move on by itself: step back instead
  let steps = depth - d;
  depth = d;
  if(sheetUp()){ closeSheet(true); steps--; }               // Back closes an open sheet first
  for(let k = 0; k < steps && GUARDED(S.screen); k++){
    if(S.screen==='done') go(TABS.includes(S.hist[0]) ? S.hist[0] : 'today');   // never back into a saved check-in
    else back();
  }
  syncHistory();
});
function userInput(e){
  if(!e.isTrusted || (e.type==='keydown' && ['Escape','Shift','Control','Alt','Meta'].includes(e.key))) return;
  canPush = true;
  if(depth < wantDepth()) setTimeout(syncHistory, 0);
}
['click','keydown'].forEach(type => document.addEventListener(type, userInput, true));
addEventListener('pageshow', e => { if(e.persisted){ canPush = false; travelN = 0; depth = heightOf(history.state); syncHistory(); } });
function back(){
  if(S.lock) return;                                        // an answer is about to move on by itself
  if(S.screen==='join' || S.screen==='profile'){ regBack(); return; }
  if(S.screen==='q' && S.i>0 && !S.edit){ S.i--; render(); return; }
  const editing = S.edit, from = S.screen;
  if(editing && S.editPrev){                                // Back from an Edit cancels it: the answer as it was (for the heating, with which and how long)
    const put = (k, x) => { if(x === undefined) delete S.a[k]; else S.a[k] = x; };
    put(S.editPrev.q, S.editPrev.v); if(S.editPrev.also) Object.entries(S.editPrev.also).forEach(([k, x]) => put(k, x));
    refreshFlow();
  }
  S.edit = false; S.editPrev = null;
  const prev = S.hist.pop();
  if(!prev){ go(PARTICIPANT ? 'today' : 'welcome'); return; }
  if(prev==='q' && from!=='away'){ refreshFlow(); S.i = Math.max(0, S.flow.length-1); }   // back from the review: the last question
  S.screen = prev; render();
}

/* ---------- when the next reminder is due ---------- */
function ceilHour(d){ const c = new Date(d); if(c.getMinutes() || c.getSeconds() || c.getMilliseconds()) c.setHours(c.getHours()+1, 0, 0, 0); return c; }
/* The home-hour windows on the day of d, as {start,end} Dates sorted by start: the weekday or weekend pair
 * (defaults when unset) plus the optional second pair, and only windows with start < end. */
function dayWindows(d, h){
  const p = (d.getDay()===0 || d.getDay()===6) ? 'weekend' : 'weekday';
  const wins = [];
  [['', true], ['2', false]].forEach(([sfx, dflt]) => {
    const s = hm(h[p+sfx+'_start']) || (dflt ? hm(DEFAULT_HOURS[p+'_start']) : null);
    const e = hm(h[p+sfx+'_end']) || (dflt ? hm(DEFAULT_HOURS[p+'_end']) : null);
    if(!s || !e) return;
    const start = new Date(d); start.setHours(s[0], s[1], 0, 0);
    const end = new Date(d); end.setHours(e[0], e[1], 0, 0);
    if(start < end) wins.push({ start, end });
  });
  return wins.sort((a, b) => a.start - b.start);
}
/* The next moment the sender (switch/push/send.js) can actually send. It runs at the top of every hour and
 * sends when reminders are not paused, at least GAP_MIN minutes have passed since the last check-in, and the
 * phone's clock is inside one of the participant's home-hour windows. So: the earliest allowed moment,
 * rounded up to the next whole hour; if that is inside a window of the day it is the answer, otherwise the
 * next window start of the day, otherwise the first window of the following day, and so on for a week. */
function nextReminder(){
  const now = new Date(), h = hours();
  let t = now.getTime();
  const last = lastVote();
  if(last) t = Math.max(t, new Date(last.ts).getTime() + GAP_MIN*60000);
  if(store.paused && new Date(store.paused) > now) t = Math.max(t, new Date(store.paused).getTime());
  let c = ceilHour(new Date(t));
  for(let i=0; i<8; i++){
    for(const w of dayWindows(c, h)){
      const s = ceilHour(c > w.start ? c : w.start);
      if(s <= w.end) return s;
    }
    c = new Date(c); c.setDate(c.getDate()+1); c.setHours(0,0,0,0);
  }
  return c;
}
/* "23:42", or "01:42 tomorrow" (the end of a pause, at most a few hours ahead) */
const untilWord = d => dayKey(d)===dayKey(new Date()) ? fmt(d) : tr('{time} tomorrow', { time: fmt(d) });
function whenWord(d){
  const now = new Date(), tom = new Date(now); tom.setDate(tom.getDate()+1);
  const k = dayKey(d);
  if(k===dayKey(now)) return tr('today at {time}', { time: fmt(d) });
  if(k===dayKey(tom)) return tr('tomorrow at {time}', { time: fmt(d) });
  return tr('{day} at {time}', { day: I18N.onDay(d), time: fmt(d) });
}

/* ---------- building blocks of the main screens ---------- */
const head = (eyebrow, title, sub='') => `<div class="q tab-head"><div class="eyebrow">${eyebrow}</div><h1 tabindex="-1">${title}</h1>${sub?`<p>${sub}</p>`:''}</div>`;
function syncLine(){
  const n = SWITCH.pending().filter(r => r.participant === PARTICIPANT).length;
  const cls = !SWITCH.live ? 'local' : n ? 'wait' : '';
  const txt = !SWITCH.live ? tr('stored on this phone only') : n ? tr('{n} waiting to send', { n }) : tr('all check-ins sent');
  return `<span class="sync ${cls}"><i aria-hidden="true"></i>${txt}</span>`;
}
function refreshSync(){ $$('[data-sync]').forEach(el => { el.innerHTML = syncLine(); }); }
/* The reminder state on Today: paused, the next reminder, or what is needed to get reminders. */
function statusCard(){
  const st = PUSH.status(), now = Date.now(), on = st === 'on';
  let icon = 'bell', title, sub;
  if(store.paused && new Date(store.paused) > now){
    icon = 'pause';
    if(store.pausedWhy==='manual'){ title = tr('Paused until you open the app'); sub = tr('Ready? Tap Check in now.') + (on ? tr(' Otherwise reminders resume {when}.', { when: whenWord(nextReminder()) }) : ''); }
    else { title = tr('Paused until {until}', { until: untilWord(new Date(store.paused)) }); sub = tr('No reminders on this phone until then.') + (on ? tr(' Next one {when}.', { when: whenWord(nextReminder()) }) : ''); }
  }
  else if(studyOver()){ icon = 'checkc'; title = tr('The study has ended'); sub = tr('Reminders have stopped. Thank you for taking part.'); }
  else if(on){ title = tr('Next reminder {when}', { when: whenWord(nextReminder()) }); sub = daysWord(hours()); }
  else if(st==='unconfigured'){ icon = 'clock'; title = tr('Next check-in window {when}', { when: whenWord(nextReminder()) }); sub = tr('Reminders start once the study database is connected'); }
  else if(st==='off'){ title = PUSH.lost() ? tr('Reminders have stopped') : tr('Turn on reminders'); sub = PUSH.lost() ? tr('Tap to turn them on again') : tr('A nudge once an hour while you&rsquo;re at home'); }
  else if(st==='install'){ icon = 'download'; title = PUSH.inApp ? tr('Open this page in Safari') : tr('Add the app to your Home Screen'); sub = tr('Reminders need it on your Home Screen'); }
  else if(st==='blocked'){ icon = 'bellOff'; title = tr('Reminders are blocked'); sub = tr('Allow notifications to turn them on'); }
  else { icon = 'bellOff'; title = tr('Reminders aren&rsquo;t available here'); sub = PUSH.iosOld ? tr('They need iOS 16.4 or later') : tr('Use Chrome on Android or Safari on iPhone'); }
  return `<button class="status" data-act="go-reminders">${ic(icon)}<div><b>${title}</b><span>${sub}</span></div>${ic('chev','go')}</button>`;
}
/* "Weekdays 17:00–22:30 · Weekends 09:00–22:30", or "Every day ..." when the two are the same */
function daysWord(h){
  const wd = hoursWord(h, 'weekday'), we = hoursWord(h, 'weekend');
  return wd === we ? tr('Every day {h}', { h: wd }) : tr('Weekdays {wd} &middot; Weekends {we}', { wd, we });
}
/* Notifications are part of the study: without them nobody is reminded to check in. Until they are on,
 * Today leads with this card, and the first "Check in now" of a visit asks for them (notifSheet). Whatever
 * happens there, the check-in goes ahead: nobody is kept from checking in, and nothing asks twice in a row. */
const needsNotif = () => ['off','blocked','install'].includes(PUSH.status()) || (HANDHELD && PUSH.status() === 'unsupported');
/* Phones and tablets need notifications to check in: the study runs on its reminders. A phone or tablet is an
 * iPhone, iPad (also an iPad that says it is a Mac) or Android by its user agent, or any device whose only
 * pointer is a finger. A laptop or desktop may still check in without them. */
const HANDHELD = (() => {
  const ua = navigator.userAgent || '', ipados = navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1;
  let coarse = false; try{ coarse = matchMedia('(pointer: coarse)').matches && !matchMedia('(any-pointer: fine)').matches; }catch(e){}
  return /iPhone|iPad|iPod|Android|Mobile|Tablet|Silk|Kindle/i.test(ua) || ipados || coarse;
})();
/* On a phone or tablet the check-in waits until notifications are on (local mode has none to turn on). */
const notifGate = () => HANDHELD && !studyOver() && ['off','blocked','install','unsupported'].includes(PUSH.status());
/* what the Today button says comes first on this phone, or '' (nothing possible to ask for: the check-in goes ahead) */
function gateWord(){
  if(!notifGate()) return '';
  const st = PUSH.status();
  if(st === 'install') return PUSH.inApp ? tr('First, open this page in Safari') : tr('First, add {app} to your Home Screen', { app: APP });
  if(st === 'blocked') return tr('First, allow notifications');
  return st === 'off' && !notifTrouble ? tr('First, turn on notifications') : '';
}
/* the app's own address, to open in Safari (no query: the Home Screen app starts from the manifest anyway) */
const APP_URL = location.origin + location.pathname;
const copyLinkBox = () => `<div class="copylink"><input class="in" readonly value="${esc(APP_URL)}" aria-label="${tr('The link to {app}', { app: APP })}"><button class="btn secondary" type="button" data-act="copy-link">${ic('copy')} ${tr('Copy link')}</button></div>`;
/* iPhone or iPad, outside the Home Screen app: how to get there. Inside another app's browser (Gmail, WhatsApp,
 * Facebook, Instagram, the Google app) or Chrome, Firefox or Edge there is no Add to Home Screen, so Safari first.
 * signedIn: this person already uses the app here (they sign in again in the Home Screen app; nothing is carried
 * over from Safari, and nothing sensitive is shown). */
function installSteps(signedIn){
  const v = { app: APP, share: ic('share','inl') };
  const last = signedIn ? `<li><div>${tr('Open <b>{app}</b> from your Home Screen, choose <b>I have registered before</b> and sign in with your participant ID and the PIN you use here. Your check-ins come with you.', v)}</div></li>`
    : `<li><div>${tr('Open <b>{app}</b> from your Home Screen and join there (or sign in, if you have joined before).', v)}</div></li>`;
  const add = `<li><div>${tr('In Safari, tap the <b>Share</b> button {share}, then <b>Add to Home Screen</b> and <b>Add</b>.', v)}</div></li>`;
  if(PUSH.inApp) return `<ol class="steps"><li><div>${tr('Open this page in <b>Safari</b>: tap <b>&middot;&middot;&middot;</b> or the share button and choose <b>Open in Safari</b> (or <b>Open in browser</b>). No such option? Copy the link below, open Safari and paste it into the address bar.')}</div></li>${add}${last}</ol>${copyLinkBox()}`;
  return `<ol class="steps"><li><div>${tr('Tap the <b>Share</b> button {share} in Safari&rsquo;s toolbar.', v)}</div></li><li><div>${tr('Choose <b>Add to Home Screen</b>, then <b>Add</b>.')}</div></li>${last}</ol>
    <p class="note">${tr('No <b>Add to Home Screen</b>? This page may be open inside another app: copy the link and open it in Safari.')}</p>${copyLinkBox()}`;
}
/* Notifications could not be switched on in this visit for a technical reason, not by choice: the phone's push
 * service failed (Android without Google services, for example), the service worker never started, the database
 * or the connection failed, or the database refused the phone. A phone or tablet may then check in without them
 * ("Check in this time"), and Today keeps offering to try again. In memory only: the next visit tries afresh. */
let notifTrouble = '';
const troubleText = () => tr('Your phone couldn&rsquo;t switch on reminders. You can still check in this time. Please email {team} so we can help.', { team: TEAM });
/* this check-in may go ahead without notifications: always on a computer; on a phone or tablet only when they
 * cannot be had (not supported here, or switching them on failed) */
const notifCanSkip = () => !HANDHELD || PUSH.status() === 'unsupported' || (PUSH.status() === 'off' && !!notifTrouble);
function notifHelp(st){
  const v = { app: APP, team: TEAM };
  if(st === 'blocked') return { icon:'bellOff', title:tr('Notifications are blocked'),
    html: (PUSH.ios ? `<p>${tr(/iPad/.test(navigator.userAgent) || navigator.platform === 'MacIntel' ? '{app} is not allowed to send notifications on this iPad.' : '{app} is not allowed to send notifications on this iPhone.', v)}</p><ol class="steps"><li><div>${tr('Open <b>Settings</b>, then <b>Notifications</b>.')}</div></li><li><div>${tr('Find <b>{app}</b> and turn on <b>Allow Notifications</b>.', v)}</div></li><li><div>${tr('Come back here and tap <b>I&rsquo;ve turned them on</b>.')}</div></li></ol>`
      : `<p>${tr('{app} is not allowed to send notifications on this phone.', v)}</p><ol class="steps"><li><div>${tr('Touch and hold the <b>{app}</b> icon, then tap <b>App info</b> (or &#9432;).', v)}</div></li><li><div>${tr('Tap <b>Notifications</b> and turn them on.')}</div></li><li><div>${tr('Come back here and tap <b>I&rsquo;ve turned them on</b>.')}</div></li></ol><p class="note">${tr('Using it in Chrome instead? Tap the icon to the left of the address, then <b>Permissions</b> (or <b>Site settings</b>) &rsaquo; <b>Notifications</b> &rsaquo; <b>Allow</b>.')}</p>`),
    btn: `<button class="btn primary" data-act="notif-recheck">${ic('refresh')} ${tr('I&rsquo;ve turned them on')}</button>` };
  if(st === 'install') return { icon:'download', title: PUSH.inApp ? tr('Open this page in Safari') : tr('Add the app to your Home Screen'),
    html: `<p>${tr('On {dev}, notifications only work in the Home Screen app.', { dev: tr(PUSH.device()) })}</p>${installSteps(!!PARTICIPANT)}` };
  if(st === 'unsupported') return { icon:'bellOff', title:tr('Reminders don&rsquo;t work here'),
    html: HANDHELD ? (PUSH.iosOld ? `<p>${tr('Reminders from {app} need iOS&nbsp;16.4 or later, and this {dev} has an older version. You can still check in.', { app: APP, dev: tr(PUSH.device()) })}</p>`
        : `<p>${tr('This browser can&rsquo;t show reminders. You can still check in.')}</p><p class="note">${tr('On Android, opening this page in <b>Chrome</b> usually fixes it.')}</p>`) + `<p class="note">${tr('Please email {team} so we can help.', v)}</p>`
      : `<p>${tr('On Android, open the app in Chrome. On iPhone, open it in Safari and add it to your Home Screen.')}</p>` };
  return { icon:'bell', title: PUSH.lost() ? tr('Notifications have stopped') : tr('Turn on notifications'),
    html: `<p>${tr(HANDHELD ? '{app} reminds you to check in, about once an hour while you&rsquo;re at home. The study needs them, so on a phone or tablet check-ins start once they are on.' : '{app} reminds you to check in, about once an hour while you&rsquo;re at home. The study needs them.', v)}</p><p class="note">${ic('clock','inl')} ${tr('{days} to start with. You can change the hours in Settings.', { days: daysWord(hours()) })}</p>`,
    btn: `<button class="btn primary" data-act="notif-on">${ic('bell')} ${tr('Turn on notifications')}</button>` };
}
function notifCard(){
  const st = PUSH.status(), n = notifHelp(st), trouble = st === 'off' && notifTrouble;
  return `<section class="notif${st === 'off' && !trouble ? '' : ' warn'}" aria-labelledby="notifH"><div class="nt-top">${ic(n.icon)}<div><div class="eyebrow">${tr('Needed for the study')}</div><b id="notifH">${n.title}</b></div></div>
    <div class="nt-body">${n.html}</div><div class="msg${trouble ? ' warn' : ''}" id="notifCardMsg" role="status"${trouble ? '' : ' hidden'}>${trouble ? ic('alert') + '<div>' + troubleText() + '</div>' : ''}</div>
    ${n.btn || ''}</section>`;
}
/* Before a check-in. On a phone or tablet: the way to get notifications on, and nothing that skips them by choice
 * (the check-in starts by itself once they are on); only when they cannot be had (not supported here, or switching
 * them on failed for a technical reason) "Check in this time". On a computer: once a visit, with "Check in without
 * them". mode: 'self' or 'scheduled' (a reminder tap), carried by the buttons to the check-in. */
function notifSheet(opener, mode){
  const st = PUSH.status(), gate = HANDHELD, md = mode === 'scheduled' ? ' data-mode="scheduled"' : '';
  const failed = gate && st === 'off' && !!notifTrouble, cant = gate && st === 'unsupported';
  const n = failed ? { title:tr('Reminders couldn&rsquo;t be switched on'), html:`<div class="msg warn">${ic('alert')}<div>${troubleText()}</div></div><p class="note">${tr('You can try again now, or later from Today or Settings.')}</p>` } : notifHelp(st);
  if(!gate) SS.set(NOTIF_ASKED_KEY, '1');
  const then = b => b ? b.replace('data-act=', `data-then="start"${md} data-act=`) : '';
  const anyway = label => `<button class="btn primary" data-act="start-anyway"${md}>${label}</button>`;
  const acts = failed ? anyway(tr('Check in this time')) + then(`<button class="btn link" data-act="notif-on">${ic('refresh')} ${tr('Try again')}</button>`)
    : cant ? anyway(tr('Check in this time')) + `<button class="btn link" data-act="sheet-close">${tr('Not now')}</button>`
    : gate ? `${then(n.btn)}<button class="btn link" data-act="sheet-close">${n.btn ? tr('Not now') : tr('OK')}</button>`
    : st === 'off' ? `<button class="btn primary" data-act="notif-on" data-then="start"${md}>${ic('bell')} ${tr('Turn on and check in')}</button><button class="btn link" data-act="start-anyway"${md}>${tr('Check in without them')}</button>`
    : anyway(tr('Check in anyway'));
  openSheet(`<div class="sh-head"><div><div class="eyebrow">${gate ? tr(PUSH.device(true) === 'tablet' ? 'To check in on this tablet' : 'To check in on this phone') : tr('Before you check in')}</div><b id="sheetTitle">${n.title}</b></div><button class="x" data-act="sheet-close" aria-label="${tr('Close')}">${ic('x')}</button></div>
    <div class="sh-body nt-body">${n.html}<div class="msg" id="notifMsg" role="status" hidden></div>
    <div class="actions">${acts}</div></div>`, '#sheet .actions .btn', opener);
}
/* A message where the participant is looking: in the open sheet, else on the Today card, else in Settings. */
function notifMsg(t, ok){ const m = SHEET_OPEN ? $('#sheet #notifMsg') : ($('#notifCardMsg') || $('#remMsg')); if(!m) return; m.hidden = false; m.className = 'msg' + (ok ? ' ok' : ' warn'); m.innerHTML = ic(ok ? 'checkc' : 'alert') + '<div>' + t + '</div>'; }
async function turnOnNotifs(b, thenStart, mode){
  mode = mode === 'scheduled' ? 'scheduled' : 'self';
  LS.set(HOURS_KEY, JSON.stringify(hours()));
  busy(b, true);
  let r;
  try{
    try{ r = await PUSH.enable(); }
    catch(e1){
      if(e1.kind === 'signin' || e1.kind === 'refused') throw e1;      // signing in again, or not in the study: no retry
      await new Promise(res => setTimeout(res, 1500));                 // once more by itself: a push service or a connection can fail once
      r = await PUSH.enable();
    }
  }catch(err){
    busy(b, false);
    if(err.kind === 'signin') return;                                  // keyLost() has opened the sign-in
    if(!HANDHELD){                                                     // a computer: the check-in goes ahead
      if(thenStart){ closeSheet(); startSession(mode); showToast({ title:tr('Notifications are not on'), sub:tr('You can turn them on from Today or Settings'), kind:'info' }); }
      else notifMsg(err.message || tr('Something went wrong, please try again.'));
      return; }
    notifTrouble = err.kind || 'error';                                // a technical reason, not a choice: this check-in may go ahead
    if(SHEET_OPEN) notifSheet(null, mode); else rerender();           // the Today card and Settings now say so, with "Try again"
    return;
  }
  if(r === 'on'){
    notifTrouble = '';
    showToast({ title:tr('Notifications are on'), sub: daysWord(hours()).replace(/&ndash;/g, '–').replace(/&middot;/g, '·') });
    if(thenStart){ closeSheet(); startSession(mode); }
    else { rerender(); if(S.screen === 'settings') remMsg(tr('Notifications are on. {days}; change the hours below.', { days: daysWord(hours()) }), 'ok'); }
    return;
  }
  busy(b, false);
  if(HANDHELD){                                           // phones and tablets: no check-in without them by choice
    if(r === 'dismissed') return notifMsg(tr('Notifications were not allowed. Tap the button again and choose <b>Allow</b>.'));
    if(SHEET_OPEN) notifSheet(null, mode); else rerender();   // blocked now: the steps to allow them
    return;
  }
  if(thenStart){ closeSheet(); startSession(mode); showToast({ title:tr('Notifications are not on'), sub:tr('You can turn them on from Today or Settings'), kind:'info' }); }   // a computer: the check-in goes ahead
  else if(r === 'dismissed') notifMsg(tr('Notifications were not allowed. Tap the button again and choose <b>Allow</b>.'));
  else rerender();
}
/* a progress ring (outer ring first), drawn in the app's own colours */
function ring(size, stroke, rings, center, label){
  const c = size / 2; let r = c - stroke / 2, s = '';
  rings.forEach(g => {
    const C = 2 * Math.PI * r, v = Math.max(0, Math.min(1, g.value || 0));
    s += `<circle class="rg-track ${g.cls}" cx="${c}" cy="${c}" r="${r.toFixed(1)}" stroke-width="${stroke}"/>`;
    if(v > 0) s += `<circle class="rg-fill ${g.cls}" cx="${c}" cy="${c}" r="${r.toFixed(1)}" stroke-width="${stroke}" stroke-dasharray="${(C * v).toFixed(2)} ${C.toFixed(2)}" transform="rotate(-90 ${c} ${c})"/>`;
    r -= stroke + 4;
  });
  return `<div class="ring" style="width:${size}px;height:${size}px" role="img" aria-label="${label}"><svg viewBox="0 0 ${size} ${size}" aria-hidden="true" focusable="false">${s}</svg><div class="rg-c">${center}</div></div>`;
}
/* ---- Today: the goal ring, the streak and the Monday-to-Sunday strip ---- */
function goalCard(list, pts){
  const g = goals(list, pts), t = g.t, w = g.w;
  const rg = ring(112, 11, [{ value:w/WEEK_GOAL, cls:'wk' }, { value:t/GOAL, cls:'dy' }],
    `<b>${w}<small>/${WEEK_GOAL}</small></b><span>${tr('days')}</span>`, tr('{w} of {wg} goal days this week, {t} of {g} check-ins today', { w, wg: WEEK_GOAL, t, g: GOAL }));
  const of = tr('{t} of {g}', { t, g: GOAL });
  const dayLine = t > GOAL ? [tr('above your goal, keep going!'), tr('{t} today', { t })] : t === GOAL ? [tr('today &middot; goal met, more are welcome'), of] : [tr('today so far'), of];
  const best = n => trn(n, 'Best: {n} day', 'Best: {n} days');
  const streak = g.streak ? `<b>${trn(g.streak, '{n}-day goal streak', '{n}-day goal streak')}</b><span>${best(g.best)}</span>` : `<b>${tr('No streak yet')}</b><span>${g.best ? best(g.best) : tr('{g} check-ins in a day starts one', { g: GOAL })}</span>`;
  return `<section class="goalcard" aria-label="${tr('Your goals')}">
    <div class="goal-top">${rg}<div class="goal-leg">
      <div class="gl"><i class="dot wk" aria-hidden="true"></i><span><b>${tr('{w} of {wg} days', { w, wg: WEEK_GOAL })}</b><span>${tr('this week with {g} check-ins', { g: GOAL })}${w >= WEEK_GOAL ? tr(' &middot; goal met') : ''}</span></span></div>
      <div class="gl"><i class="dot dy" aria-hidden="true"></i><span><b>${dayLine[1]}</b><span>${dayLine[0]}</span></span></div>
      <div class="gl streak">${ic('flame')}<span>${streak}</span></div>
    </div></div>
    ${weekStrip(list, g)}</section>`;
}
/* Monday to Sunday of this week: weekday initial, the day's most common sensation as a face, the count, and
 * a tick on the days that reached the daily goal; days still to come are dimmed. */
function weekStrip(list, g){
  const byDay = {};
  list.forEach(v => { const k = dayKey(new Date(v.ts)); (byDay[k] = byDay[k] || []).push(v); });
  const today = startOfDay(new Date()), monday = weekStart();
  let cols = '';
  for(let i=0; i<7; i++){
    const d = new Date(monday); d.setDate(d.getDate()+i);
    const k = dayKey(d), future = d > today, day = future ? [] : (byDay[k] || []);
    const count = {}; day.forEach(v => { if(typeof v.tsv==='number') count[v.tsv] = (count[v.tsv]||0)+1; });
    const top = Object.entries(count).sort((a,b) => b[1]-a[1] || Math.abs(+a[0])-Math.abs(+b[0]))[0];
    const isToday = d.getTime() === today.getTime(), goal = !future && g.isGoal(k);
    cols += `<div class="wd ${isToday?'today':''} ${future?'future':''} ${goal?'goal':''}" title="${trn(day.length, '{date}: {n} check-in', '{date}: {n} check-ins', { date: shortDate(d) })}${goal ? tr(', goal reached') : ''}"><span class="dn">${I18N.dayInitial(d)}</span>${top ? face(Number(top[0]), {plain:true}) : '<span class="none"></span>'}<span class="dc ${day.length?'':'zero'}">${future ? '&middot;' : goal ? ic('check') + day.length : day.length}</span></div>`;
  }
  return `<div class="week"><div class="wk-head"><span class="eyebrow">${tr('This week')}</span><span>${ic('check','inl')} ${tr('= daily goal')}</span></div><div class="wk-days">${cols}</div></div>`;
}
/* Points this week, this month and all time, the race (top three and you), the latest badge */
function gameToday(list, pts){
  if(!pts) return '';
  const pay = racePayload('week');
  const latest = GAME.badges(list, new Date()).filter(b => b.got).sort((a, b) => a.at < b.at ? 1 : -1)[0];
  const nf = I18N.numf;
  return `<div class="stats pts" aria-label="${tr('Your points')}"><div class="stat"><b>${nf(pts.week)}</b><span>${tr('this week')}</span></div><div class="stat"><b>${nf(pts.month)}</b><span>${tr('this month')}</span></div><div class="stat"><b>${nf(pts.all_time)}</b><span>${tr('points in all')}</span></div></div>
    ${GAME.raceMiniHTML(pay, { lastWeek: racePayload('last_week'), loading: navigator.onLine !== false })}
    ${latest ? `<button class="row badge-row" data-act="badges">${ic('medal')}<div><b>${tr('Latest badge: {name}', { name: esc(latest.name) })}</b><span>${esc(latest.desc)}</span></div>${ic('chev','go')}</button>` : ''}`;
}
/* ---- My check-ins: three small charts and the list ---- */
const BAR_H = 40;                                           // tallest bar, px
function charts(list){
  if(list.length < 2) return `<div class="viz"><div class="vc wide empty">${ic('bulb')}<div>${tr('Your charts appear here after a couple of check-ins.')}</div></div></div>`;
  const cnt = {}; list.forEach(v => { if(typeof v.tsv==='number') cnt[v.tsv] = (cnt[v.tsv]||0)+1; });
  const maxS = Math.max(1, ...Object.values(cnt));
  const sens = TSV.map(t => { const c = cnt[t.v]||0;
    return `<div class="col" title="${t.w}: ${c}"><span class="n">${c||''}</span><i class="b ${c?'':'zero'}" style="${c ? `height:${Math.max(4, Math.round(c/maxS*BAR_H))}px;background:${tsvColour(t.v)}` : ''}"></i></div>`; }).join('');
  const byDay = {}; list.forEach(v => { const k = dayKey(new Date(v.ts)); byDay[k] = (byDay[k]||0)+1; });
  const today = startOfDay(new Date());
  const days = []; for(let i=13; i>=0; i--){ const d = new Date(today); d.setDate(d.getDate()-i); days.push({ d, c: byDay[dayKey(d)]||0 }); }
  const maxD = Math.max(GOAL, ...days.map(x => x.c));
  const dcols = days.map((x, i) => `<div class="col ${i===13?'today':''} ${x.c >= GOAL ? 'goal' : ''}" title="${shortDate(x.d)}: ${x.c}"><span class="n">${x.c||''}</span><i class="b ${x.c?'':'zero'}" style="${x.c ? `height:${Math.max(4, Math.round(x.c/maxD*BAR_H))}px` : ''}"></i></div>`).join('');
  const f = days[0].d;
  const pc = { cooler:0, same:0, warmer:0 }; let pn = 0;
  list.forEach(v => { if(v.tp in pc){ pc[v.tp]++; pn++; } });
  const pct = k => pn ? Math.round(pc[k]/pn*100) : 0;
  return `<div class="viz">
    <div class="vc"><div class="cap">${tr('Sensation')}</div><div class="bars">${sens}</div><div class="axis">${TSV.map(t => `<span>${signed(t.v)}</span>`).join('')}</div></div>
    <div class="vc"><div class="cap">${tr('Check-ins per day')}</div><div class="bars"><span class="goal-line" style="bottom:${Math.round(GOAL/maxD*BAR_H)+14}px"></span>${dcols}</div><div class="axis ends"><span>${f.getDate()} ${I18N.monthName(f.getMonth(), true)}</span><span class="td">${tr('Today')}</span></div></div>
    <div class="vc wide"><div class="cap">${tr('Preference')}<small>${trn(pn, '{n} check-in', '{n} check-ins')}</small></div>
      <div class="pbar"><i class="pc" style="flex-grow:${pc.cooler}"></i><i class="pn" style="flex-grow:${pc.same}"></i><i class="pw" style="flex-grow:${pc.warmer}"></i></div>
      <div class="legend"><span><i class="pc"></i>${tr('Cooler')} <b>${pct('cooler')}%</b></span><span><i class="pn"></i>${tr('No change')} <b>${pct('same')}%</b></span><span><i class="pw"></i>${tr('Warmer')} <b>${pct('warmer')}%</b></span></div></div>
  </div>`;
}
function historyList(list){
  const shown = list.slice(0, S.histN);
  let html = '', day = '';
  shown.forEach(v => {
    const d = new Date(v.ts), t = dayTitle(d);
    if(t !== day){ day = t; html += `<li class="day">${t}</li>`; }
    const heat = v.heat === 'on' ? tr('heating on') : '', tp = byId(TP,v.tp);
    const bits = [tp && tr('prefer ' + I18N.en(tp, 'n').toLowerCase()), byId(ROOMS,v.room)?.n, typeof v.clo==='number' && v.clo.toFixed(2) + ' clo', heat].filter(Boolean).join(' &middot; ');
    html += `<li><button class="item" data-act="show" data-id="${esc(v.id)}">${typeof v.tsv==='number' ? face(v.tsv) : '<span></span>'}<div><b>${typeof v.tsv==='number' ? tsvWord(v.tsv) + ' (' + signed(v.tsv) + ')' : tr('Check-in')}</b><span>${bits}</span></div><time>${fmt(d)}</time>${ic('chev','go')}</button></li>`;
  });
  const more = list.length > shown.length ? `<button class="btn secondary" data-act="more">${tr('Show older check-ins')}</button>` : '';
  return `<ul class="hist">${html}</ul>${more}`;
}
/* "Last 30 min: opened a window, turned the heating up": each name starts lower case */
const lowerList = s => s.replace(/(^|, )([A-Z])(?=[a-z])/g, (m, a, b) => a + b.toLowerCase());
/* everything one check-in holds, one line each (the detail sheet) */
function detailRows(l){
  const li = (icon, html) => html ? `<li>${icon}<div>${html}</div></li>` : '';
  const tp = byId(TP,l.tp), act = byId(ACTS,l.act), room = byId(ROOMS,l.room), air = byId(AIR,l.air), sun = byId(SUN,l.sun), wall = byId(WALL,l.wall), heat = byId(HEAT,l.heat);
  const taOk = l.ta ? (byId(TA,l.ta) ? l.ta==='acceptable' : !/unacc/.test(l.ta)) : null;
  const hf = heatForWord(l.heat_for);
  return [
    typeof l.tsv==='number' && li(`<span class="f">${face(l.tsv)}</span>`, `<b>${tsvWord(l.tsv)}</b> (${signed(l.tsv)})`),
    tp && li(pic(tp.ic, tp.cls||''), tp.id==='same' ? tr('Happy with the temperature') : tr(`Would like to be <b>${I18N.en(tp, 'n').toLowerCase()}</b>`)),
    l.ta && li(pic(taOk?'up':'down', taOk?'good':'bad'), taWord(l.ta)),
    (l.garments||[]).length ? li(pic('tshirt'), `${garmentNames(l.garments)} &middot; ${(l.clo||0).toFixed(2)} clo`) : '',
    act && li(pic(act.ic), act.n), room && li(pic(room.ic), room.n + (l.room_time ? ' &middot; ' + (label(ROOM_TIME, l.room_time) || '').toLowerCase() : '')),
    air && li(pic(air.ic), air.k), sun && li(pic(sun.ic), sun.k || sun.n),
    heat && li(pic(heat.ic, heat.cls||''), heat.k + (l.heat === 'on' && (l.heat_src||[]).length ? ': ' + heatSrcWord(l.heat_src) : '') + (hf ? ` &middot; ${hf.toLowerCase()}` : '')),
    typeof l.stat === 'number' && li(pic('stat'), tr('Thermostat showed {x}', { x: statWord(l.stat) })),
    wall && li(pic(wall.ic, wall.cls||''), wall.id === 'no_reach' ? tr('Could not reach an outside wall') : tr('Outside wall felt ' + I18N.en(wall, 'n').toLowerCase())),
    Array.isArray(l.actions) && li(pic(byId(ACTIONS, l.actions[0])?.ic || 'checkc'), l.actions.length ? tr('Last 30 min: {list}', { list: lowerList(namesOf(ACTIONS, l.actions)) }) : tr('Last 30 min: did none of these')),
    Array.isArray(l.notes) && li(pic(byId(NOTES, l.notes[0])?.ic || 'info'), l.notes.length ? tr('Last 30 min: {list}', { list: lowerList(namesOf(NOTES, l.notes)) }) : tr('Last 30 min: nothing to note'))
  ].filter(Boolean).join('');
}
/* The answers of the check-in being made (S.a) as tiles, for the review: the feeling in its own colour, the
 * outfit on the figure, an icon for every other answer and a chip per thing done or felt. Only the steps
 * asked this time have a tile; each has an Edit button. */
function answerTiles(a){
  const asked = q => S.flow.includes(q), open = `<span class="open">${tr('Not answered yet')}</span>`;
  /* k: the tile's English name (translated here) */
  const tile = (q, art, k, v, cls) => `<li class="atile${cls ? ' ' + cls : ''}">${art}<span class="at-t"><span class="at-k">${tr(k)}</span><span class="at-v">${v}</span></span>${asked(q) ? `<button class="at-edit" data-act="edit" data-q="${q}" aria-label="${tr('Edit {x}', { x: QNAME[q] })}">${ic('edit')}</button>` : ''}</li>`;
  const tic = (name, cls='') => `<span class="at-ic">${pic(name, cls)}</span>`;
  const chips = (list, ids, none) => !Array.isArray(ids) ? open : !ids.length ? none : `<span class="achips">${ids.map(id => byId(list, id)).filter(Boolean).map(o => `<span class="achip">${pic(o.ic)}${o.n}</span>`).join('')}</span>`;
  const tp = byId(TP,a.tp), ta = byId(TA,a.ta), act = byId(ACTS,a.act), room = byId(ROOMS,a.room), air = byId(AIR,a.air), sun = byId(SUN,a.sun), heat = byId(HEAT,a.heat), wall = byId(WALL,a.wall), hf = byId(HEAT_FOR,a.heat_for);
  const feel = typeof a.tsv === 'number';
  let h = tile('tsv', feel ? `<span class="at-face">${face(a.tsv)}</span>` : tic('thermo'), 'Feeling', feel ? `${tsvWord(a.tsv)} <span class="num">${signed(a.tsv)}</span>` : open, 'wide feel' + (feel ? '" style="--sc:' + tsvColour(a.tsv) : ''));
  h += tile('tp', tic(tp ? tp.ic : 'thermo', tp && tp.cls || ''), 'Would like to be', tp ? tp.n : open);
  h += tile('ta', tic(ta ? ta.ic : 'up', ta ? ta.cls : ''), 'Conditions', ta ? ta.n : open);
  h += tile('clo', `<span class="at-fig" aria-hidden="true">${avatar(a.clo||[])}</span>`, 'Wearing', a.clo && a.clo.length ? `${garmentNames(a.clo)}<small>${cloOf(a.clo).toFixed(2)} clo</small>` : open, 'wide');
  h += tile('act', tic(act ? act.ic : 'walk'), 'Doing', act ? act.n : open);
  h += tile('room', tic(room ? room.ic : 'door'), 'Room', room ? room.n : open);
  h += tile('room_time', tic('clock'), 'In this room', a.room_time ? label(ROOM_TIME, a.room_time) : open);
  h += tile('air', tic(air ? air.ic : 'still'), 'Air', air ? air.k : open);
  h += tile('sun', tic(sun ? sun.ic : 'sun'), 'Sun', sun ? sun.k || sun.n : open);
  h += tile('heat', tic(heat ? heat.ic : 'flame', heat && heat.cls || ''), 'Heating', heat ? heat.n : open, a.heat === 'on' && asked('heat_for') ? '' : 'wide');
  /* how long the heating has been on: no longer asked from 1.4, so no tile */
  if(a.heat === 'on' && asked('heat_for')) h += tile('heat_for', `<span class="at-ic">${a.heat_for ? artx('heat_for:' + a.heat_for, 'clock') : ic('clock')}</span>`, 'On for', a.heat_for ? heatForWord(a.heat_for) : open);
  h += tile('wall', tic(wall ? wall.ic : 'wall', wall && wall.cls || ''), 'Outside wall', wall ? wall.n : open, 'wide');
  h += tile('actions', tic('refresh'), 'You did, last 30 minutes', chips(ACTIONS, a.actions, tr('None of these')), 'wide');
  h += tile('notes', tic('info'), 'You had or felt, last 30 minutes', chips(NOTES, a.notes, tr('None of these')), 'wide');
  return `<ul class="atiles">${h}</ul>`;
}

/* ---------- the Bay Race (game.js draws it; this keeps its data) ---------- */
let RACE_PERIOD = 'week';
const raceFetching = {}, raceAt = {};
const raceCached = p => readJSON(RACE_KEY(p));
/* local mode: a race of one, from the check-ins on this phone */
function localRace(p){
  const pts = gamePoints(votes()); if(!pts) return null;
  const per = SWITCH.period ? SWITCH.period(p) : { period:p, from:null, to:null, target: hasGame() ? GAME.target(p) : 0 };
  const inP = votes().filter(v => { const k = GAME.ukDay(v.ts); return (!per.from || k >= per.from) && (!per.to || k <= per.to); });
  const goalDays = [...pts.goalDays].filter(k => (!per.from || k >= per.from) && (!per.to || k <= per.to)).length;
  const points = p === 'month' ? pts.month : p === 'last_week' ? (pts.last_week || 0) : pts.week, me = meProfile();
  return { period:p, from:per.from, to:per.to, target:per.target, total:1,
    me:{ alias: me.alias || tr('You'), colour: me.alias_colour || 0, points, rank:1, hidden:false },
    runners:[{ alias: me.alias || tr('You'), colour: me.alias_colour || 0, points, checkins: inP.length, goal_days: goalDays, rank:1, is_me:true }] };
}
function racePayload(p){ return SWITCH.live ? raceCached(p) : localRace(p); }
/* Fetches one period's race and keeps it; resolves to true when it changed. */
function fetchRace(p, force){
  if(!SWITCH.live || !SWITCH.key() || !PARTICIPANT) return Promise.resolve(false);
  if(raceFetching[p]) return raceFetching[p];
  if(!force && Date.now() - (raceAt[p] || 0) < 30000) return Promise.resolve(false);   // at most twice a minute
  raceAt[p] = Date.now();
  raceFetching[p] = (async () => {
    try{
      const r = await SWITCH.race(p);
      netOk('race:' + p);
      if(r && typeof r === 'object'){ const s = JSON.stringify(r), old = LS.get(RACE_KEY(p)); LS.set(RACE_KEY(p), s); return s !== old; }
    }catch(e){ if(e.notSignedIn) keyLost(); else netFail('race:' + p, () => refreshRace(p, true)); }   // each period its own count and timer
    finally { raceFetching[p] = null; }
    return false;
  })();
  return raceFetching[p];
}
function refreshRace(p, force){
  quiet(fetchRace(p, force).then(changed => {
    if(p === 'week' && needLastWeek()) refreshRace('last_week', force);   // a new week: the note names last week's finish
    if(changed && (S.screen==='race' || S.screen==='today') && !S.lock && !sheetUp()) rerender(true);
  }));
}
/* this week's race has nobody on points yet (or is not known): last week's finish is shown with it */
function needLastWeek(){ const w = racePayload('week'); return !w || !Array.isArray(w.runners) || !w.runners.some(r => +r.points > 0); }

/* ---------- loading from the database is never silent ----------
 * A failed my_checkins, my_points or race (for any reason but "this device is not signed in") shows a small notice
 * where it matters and is tried again after 5 s, 15 s, 30 s, 1 min, 2 min, then every 5 min until it works.
 * Each kind keeps its own count and timer: 'pull', and one per race period ('race:week', 'race:last_week',
 * 'race:month'), so a failed week is retried whatever happens to the other periods. */
const NET = { n:{}, timers:{} };
const BACKOFF_S = [5, 15, 30, 60, 120, 300];
function netFail(kind, retry){
  NET.n[kind] = (NET.n[kind] || 0) + 1;
  clearTimeout(NET.timers[kind]);
  NET.timers[kind] = setTimeout(retry, BACKOFF_S[Math.min(NET.n[kind] - 1, BACKOFF_S.length - 1)] * 1000);
  if(NET.n[kind] === 1 && TABS.includes(S.screen) && !S.lock && !sheetUp()) rerender();
}
function netOk(kind){
  if(!NET.n[kind]) return;
  NET.n[kind] = 0; clearTimeout(NET.timers[kind]);
  if(TABS.includes(S.screen) && !S.lock && !sheetUp()) rerender();
}
/* 'race' stands for any of its periods */
const netBad = k => Object.keys(NET.n).some(x => NET.n[x] > 0 && (x === k || x.startsWith(k + ':')));
function netNote(kinds){
  const t = { pull:tr('Couldn&rsquo;t load your check-ins from your other devices.'), race:tr('Couldn&rsquo;t load the Bay Race.') };
  const bad = kinds.filter(netBad);
  if(!bad.length) return '';
  const off = navigator.onLine === false ? tr(' You seem to be offline.') : '';
  return `<div class="msg net" role="status">${ic('refresh')}<div>${bad.map(k => t[k]).join(' ')}${off}${tr(' Trying again&hellip;')}</div></div>`;
}
/* the participant's place in the week's race if they had these points (the others as last fetched) */
function rankWith(pay, pts){ if(!pay || !Array.isArray(pay.runners)) return 0; return 1 + pay.runners.filter(r => !r.is_me && r.points > pts).length; }
function badgesSheet(opener){
  openSheet(`<div class="sh-head"><div><div class="eyebrow">${tr('Just for you')}</div><b id="sheetTitle">${tr('My badges')}</b></div><button class="x" data-act="sheet-close" aria-label="${tr('Close')}">${ic('x')}</button></div>
    <div class="sh-body">${GAME.badgesHTML(GAME.badges(votes(), new Date()))}</div>`, null, opener);
}
function howSheet(opener){
  openSheet(`<div class="sh-head"><div><div class="eyebrow">${tr('The Bay Race')}</div><b id="sheetTitle">${tr('How points work')}</b></div><button class="x" data-act="sheet-close" aria-label="${tr('Close')}">${ic('x')}</button></div>
    <div class="sh-body">${GAME.howSheetHTML()}</div>`, null, opener);
}

/* ---------- the home profile, read back ---------- */
const label = (list, id) => (byId(list, id) || {}).n;
/* one answer or several (several from 1.5 for the heating and the wall insulation) */
const asList = v => Array.isArray(v) ? v : v ? [v] : [];
const listWord = (opts, ids) => Array.isArray(ids) && ids.length ? ids.map(id => label(opts, id)).filter(Boolean).join(', ') : null;
const countWord = (n, max) => typeof n === 'number' ? (max && n >= max ? max + '+' : String(n)) : null;
const facingWord = (v, deg) => v === 'unsure' ? tr('Not sure') : label(FACING, v) ? label(FACING, v) + (typeof deg === 'number' ? ` (${deg}°)` : '') : null;
const notSure = v => v === null ? tr('Not sure') : null;
/* Sections of "Your home": [title, wizard step id, items [art, key, value or null]] from the profile, in the
 * wizard's own fields (r: gender, year of birth... as REG holds them; h: the home). No name or email since 1.5. */
function homeSections(r, h){
  const f = regFieldsOf(r), pns = r.pns || [];
  const share = typeof h.bedroom_share === 'number' ? label(BED_SHARE, h.bedroom_share) : null;
  const pn = (k, v) => pns.includes(k) ? tr('Prefer not to say') : v;
  const withNote = (v, note) => v && note ? v + ': ' + note : (v || null);
  const picked = (k, id) => Array.isArray(h[k]) && h[k].includes(id);
  const ctl = v => typeof v === 'number' ? v + ' &middot; ' + (label(CONTROL5, v) || '') : null;   // 1.5: the control questions, 1 to 5
  const times = h.heating_times === 'set' && h.heating_wd_start ? tr('Weekdays {a}–{b}, weekends {c}–{d}', { a:h.heating_wd_start, b:h.heating_wd_end, c:h.heating_we_start, d:h.heating_we_end })
    : h.heating_times === 'varies' ? tr('It varies') : h.heating_times === 'unsure' ? tr('Not sure') : null;
  const grid = (rows, opts) => rows.map(w => [art(w.art), (w.__en && w.__en.n) || w.n, label(opts, h[w.id]) || null]);   // the English name: glanceItem translates it
  const you = []
    .concat(r.mode === 'join' ? [] : [[ic('mail'), 'Email', f.email || null]])            // 1.6.1: on the last step when joining
    .concat([[ic('users'), 'Sex', label(GENDERS, f.gender) || null], [ic('users'), 'Gender', label(GENDER_IDS, h.gender_identity) || null], [ic('calendar'), 'Age', label(AGE_BANDS, f.age_band) || null],
      [ic('ruler'), 'Height', label(HEIGHT_BANDS, f.height_band) || null], [ic('scale'), 'Weight', label(WEIGHT_BANDS, f.weight_band) || null],
      [art('feel_cold:' + (h.feel_cold || 'same')), 'Feels the cold', label(FEEL, h.feel_cold) || null], [art('feel_warm:' + (h.feel_warm || 'same')), 'Feels too warm', label(FEEL, h.feel_warm) || null]]);
  return [
    ['About you', 'you', you],
    ['Heating', 'heat', [[firstArt('heat', asList(h.main_heating), art('heat:gas')), 'Heating', listWord(MAIN_HEATING, asList(h.main_heating))],
      [artx('pattern:' + h.heating_pattern, 'clock'), 'How it&rsquo;s used', label(HEAT_PATTERN, h.heating_pattern) || null], [art('pattern:timer'), 'Heating times', times]]],
    ['Heating controls', 'controls', [[firstArt('controls', h.controls, ic('sliders')), 'Controls', listWord(CONTROLS, h.controls)],
      [pic('thermo'), 'Usual setting', typeof h.setpoint_c === 'number' ? h.setpoint_c.toFixed(1) + ' °C (' + Math.round(h.setpoint_c * 9 / 5 + 32) + ' °F)' : notSure(h.setpoint_c)],
      [firstArt('other', h.other_heaters, pic('flame')), 'Also keeps warm with', withNote(listWord(OTHER_HEATERS, h.other_heaters), picked('other_heaters', 'other') && h.other_heaters_other)], [pic('stat'), 'Control over warmth', ctl(h.control_warmth)]]],
    ['Your area and home', 'area', [[ic('pin'), 'Postcode area', h.postcode_area || null], [art('road:' + (h.main_road || 'no')), 'Main road', label(MAIN_ROAD, h.main_road) || null],
      [art(h.home_type ? 'home_type:' + h.home_type : 'home_type:detached'), 'Home', withNote(label(HOME_TYPES, h.home_type), h.home_type === 'other' && h.home_type_other)]]
      .concat(h.home_type === 'flat' ? [[art(h.flat_position ? 'flat_position:' + h.flat_position : 'flat_position:middle'), 'Floor', label(FLAT_POS, h.flat_position) || null]] : [])],
    ['Age and size', 'size', [[h.year_built ? art('year_built:' + h.year_built) : ic('calendar'), 'Built', label(YEAR_BUILT, h.year_built) || null], [art('floors:' + Math.min(h.floors || 2, 4)), 'Floors', h.floors ? (h.floors >= 4 ? tr('4 or more') : h.floors === 3 ? tr('3 or more') : String(h.floors)) : null],
      [pic('bed'), 'Bedrooms', countWord(h.bedrooms, h.bedrooms > 4 ? 6 : 4)], [ic('ruler'), 'Floor area', typeof h.floor_area_m2 === 'number' ? h.floor_area_m2 + ' m²' + (r.au === 'ft2' ? ' (' + Math.round(h.floor_area_m2 / SQFT) + ' sq ft)' : '') : notSure(h.floor_area_m2)],
      [epcArt(h.epc), 'EPC rating', label(EPC, h.epc) || null]]],
    ['Walls and windows', 'fabric', [[firstArt('wall', asList(h.wall_insulation), art('wall:none')), 'Walls', listWord(WALL_INS, asList(h.wall_insulation))],
      [h.glazing ? art('glazing:' + h.glazing) : pic('window'), 'Glazing', withNote(label(GLAZING, h.glazing), h.glazing_notes)]]],
    ['Your bedroom', 'bedroom', [[art('compass'), 'Window faces', facingWord(h.bedroom_facing, h.bedroom_facing_deg)],
      [art('compass'), 'Bedroom is on the', h.bedroom_side === 'unsure' ? tr('Not sure') : facingWord(h.bedroom_side, h.bedroom_side_deg) && (LANG === 'cy' ? facingWord(h.bedroom_side, h.bedroom_side_deg) : facingWord(h.bedroom_side, h.bedroom_side_deg).replace(/^([\w-]+)/, '$1 side'))]]],
    ['Your household', 'people', [[pic('user'), 'Adults', countWord(h.adults)], [pic('child'), 'Children', countWord(h.children)], [pic('paw'), 'Pets', countWord(h.pets)], [typeof h.bedroom_share === 'number' ? art('share:' + h.bedroom_share) : pic('bed'), 'Bedroom', share],
      [art('changes:' + (h.changes || 'no')), 'Changes during the study', withNote(label(YES_NO, h.changes), h.changes === 'yes' && h.changes_note)]]
      .concat(h.pets > 0 ? [[art('pet_door:' + (h.pet_door || 'no')), 'Outside door for pets', label(YES_NO, h.pet_door) || null]] : [])
      .concat([[art('drying:' + (h.drying || 'no')), 'Dries clothes indoors', withNote(label(YES_NO, h.drying), h.drying === 'yes' && h.drying_room)],
        [art((byId(TARIFF, h.tariff) || {}).art || 'tariff:standard'), 'Energy tariff', label(TARIFF, h.tariff) || null]])],
    ['Windows and fresh air', 'air', grid(WINDOW_WAYS, FREQ).concat([[firstArt('putoff', h.window_putoff, pic('windowOpen')), 'Put off opening windows by', withNote(listWord(PUT_OFF, h.window_putoff), picked('window_putoff', 'other') && h.window_putoff_other)]], grid(VENTS, VENT_USE), [[pic('windowOpen'), 'Control over fresh air', ctl(h.control_air)]])],
    ['Keeping cool', 'cool', [[art('overheat:' + (h.overheat || 'sometimes')), 'Gets uncomfortably warm', label(FREQ, h.overheat) || null],
      [firstArt('cool', h.cool_down, pic('fan')), 'Cools down by', withNote(listWord(COOL_DOWN, h.cool_down), picked('cool_down', 'other') && h.cool_down_other)]]]
  ];
}
/* the picture of the first answer of a multiple choice (the first heater, the first room with damp), else fb */
const firstArt = (fam, ids, fb) => Array.isArray(ids) && ids.length && ART[fam + ':' + ids[0]] ? art(fam + ':' + ids[0]) : fb;
/* typed values are escaped; the entities in option labels (&rsquo;) are kept; k and the section titles are English
 * names from homeSections, translated here */
const glanceItem = (artHtml, k, v) => `<div class="gi${v==null?' empty':''}"><span class="gi-art">${artHtml}</span><span class="gi-t"><span class="gi-k">${tr(k)}</span><span class="gi-v">${v==null ? tr('Not answered') : esc(v).replace(/&amp;(#?\w+);/g, '&$1;')}</span></span></div>`;
function homeGlance(r, h, editAct){
  return homeSections(r, h).map(([title, step, items]) => `<section class="glance"><div class="gl-head"><b>${tr(title)}</b>${editAct ? `<button class="btn-edit" data-act="${editAct}" data-step="${step}" aria-label="${tr('Edit {x}', { x: tr(title).toLowerCase() })}">${ic('edit')}${tr('Edit')}</button>` : ''}</div>
    <div class="gl-items">${items.map(([a, k, v]) => glanceItem(a, k, v)).join('')}</div></section>`).join('');
}
/* iPhone or iPad, in Safari (or another app's browser) rather than the Home Screen app, nobody signed in, and
 * reminders possible there: the Home Screen app first, always (only it gets reminders, and it keeps its own
 * storage, so joining in Safari would mean signing in again later). */
const installFirst = () => !PARTICIPANT && PUSH.status() === 'install';
const brand = () => `<div class="brand"><span class="mark">${ic('brand')}</span><span><b>${APP}</b><small>${tr(PROJECT)}</small></span></div>`;
/* the language, the very first choice (welcome and install screens) and in Settings: big and clear, each in its own words */
const langPick = cls => `<div class="lang-pick${cls ? ' ' + cls : ''}" role="group" aria-label="Language / Iaith"><span class="lp-lab" aria-hidden="true">Language &middot; Iaith</span><div class="lp-btns">${[['en','English'],['cy','Cymraeg']].map(([l, n]) =>
  `<button class="lp-b${LANG === l ? ' on' : ''}" data-act="lang" data-v="${l}" aria-pressed="${LANG === l}" lang="${l === 'cy' ? 'cy' : 'en'}">${n}</button>`).join('')}</div></div>`;
/* the study page, in the app's language */
const studyHref = () => '../' + (LANG === 'cy' ? '?lang=cy' : '');

/* ---------- screens ---------- */
const SCREENS = {
  welcome: () => {
    const d = loadReg('join'), draft = d.step > 0 || !blank(d.birth_year) || Object.keys(d.home || {}).length > 0;
    return `${langPick('lp-first')}<div class="hero welcome">${brand()}
        <p class="tagline">${tr('Every home has a pulse: the warmth you feel inside it. <b>{app}</b> listens, one moment at a time, to help Swansea University shape comfortable, low-carbon homes across Wales.', { app: APP })}</p>
        <h1 class="h1" tabindex="-1">${tr('How does your home feel?')}</h1>
        <p class="sub">${tr('Short check-ins while you&rsquo;re at home teach the study what comfortable means for you. Joining takes about 10 minutes and happens once.')}</p></div>
      ${welcomeNote ? `<div class="msg" role="status">${ic('info')}<div>${esc(tr(welcomeNote))}</div></div>` : ''}
      <div class="rows">
        <button class="row" data-act="go" data-to="join">${ic('user')}<div><b>${tr('I&rsquo;m new here')}</b><span>${draft ? tr('Carry on where you left off') : tr('Join the study')}</span></div>${ic('chev','go')}</button>
        <button class="row" data-act="go" data-to="signin">${ic('key')}<div><b>${tr('I have registered before')}</b><span>${tr('Sign in with my participant ID and PIN')}</span></div>${ic('chev','go')}</button>
      </div>
      ${SWITCH.live ? '' : `<div class="msg warn">${ic('alert')}<div>${tr('<b>Local mode.</b> The study database is not connected, so everything stays in this browser.')}</div></div>`}
      <div class="actions"><div class="foot">${tr('Questions about the study? Email {team}', { team: TEAM })} &middot; <a href="${studyHref()}">${tr('About the study')}</a></div></div>`;
  },
  /* iPhone or iPad, outside the Home Screen app, before anyone joins or signs in (see installFirst): the Home
   * Screen app keeps its own storage, separate from Safari's, and only it can get reminders. No way round it. */
  install: () => `${langPick('lp-first')}<div class="hero">${brand()}<div class="eyebrow">${tr('Before you start')}</div><h1 class="h1" tabindex="-1">${PUSH.inApp ? tr('Open {app} in Safari', { app: APP }) : tr('Add {app} to your Home Screen first', { app: APP })}</h1>
      <p class="sub">${tr('On {dev}, reminders only work in the Home Screen app, and the study needs them. The app keeps its own copy of your answers, separate from Safari, so join or sign in there.', { dev: tr(PUSH.device()) })}</p></div>
    <section class="card"><b class="card-t">${PUSH.inApp ? tr('How to get there') : tr('Three quick steps')}</b>${installSteps(false)}</section>
    <div class="msg">${ic('info')}<div>${tr('Joined before? In the Home Screen app, choose <b>I have registered before</b> and sign in with your participant ID and PIN. Forgot your PIN? Email {team}.', { team: TEAM })}</div></div>
    <div class="actions"><div class="foot"><a href="${studyHref()}">${tr('About the study')}</a></div></div>`,
  /* Participant ID and PIN (1.5; until 1.4 the email and PIN). The ID this phone already holds (signed out by the
   * team, or a phone of 0.4.0) is filled in. A participant with no PIN (0.4.0, or the team reset it) also gives the
   * reset code from the team, once the database has asked for it (SIGNIN_CODE). */
  signin: () => {
    const rekey = needsKey(), lost = LS.get(KEY_LOST_KEY) === '1', code = SIGNIN_CODE;
    const t = (rekey ? (lost ? ['Sign in again', 'Please sign in again', 'This phone was signed out. Your check-ins are safe: sign in with your participant ID and your PIN.']
      : ['One more step', 'Sign in with your participant ID and a PIN', '{app} now keeps your check-ins on every phone and tablet you use. Enter your participant ID and your 4-digit PIN. No PIN yet? Ask the research team at {team} for a reset code, to choose one.'])
      : ['Welcome back', 'Sign in', 'With your participant ID and your 4-digit PIN. All your check-ins come with you.']).map(x => tr(x, { app: APP, team: TEAM }));
    return qhead(t[0], t[1], t[2]) +
      `<form class="form" id="signForm" novalidate>
        <div class="field" id="f-s_id"><label for="s_id">${tr('Participant ID')}</label><input class="in pcode" id="s_id" inputmode="numeric" autocomplete="username" autocapitalize="characters" spellcheck="false" maxlength="6" placeholder="${tr('e.g. 4827')}" value="${esc(PARTICIPANT)}" aria-describedby="hint-id err-s_id">
          <p class="note" id="hint-id">${tr('The 4-digit number you got when you joined. It is in Settings on any phone or tablet where you are signed in.')}</p><p class="err" id="err-s_id" hidden></p></div>
        ${code ? `<div class="field" id="f-s_code"><label for="s_code">${tr('Reset code')}</label><input class="in pcode" id="s_code" inputmode="numeric" autocomplete="one-time-code" spellcheck="false" maxlength="6" placeholder="${tr('6 digits')}" aria-describedby="hint-code err-s_code">
          <p class="note" id="hint-code">${tr('You have no PIN yet, or the research team has reset it. They give you a 6-digit reset code to choose a new PIN; it works for 7 days. No code? Email {team}.', { team: TEAM })}</p><p class="err" id="err-s_code" hidden></p></div>` : ''}
        <div class="field" id="f-s_pin"><label for="s_pin">${tr(code ? 'Choose a 4-digit PIN' : 'PIN')}</label><input class="in pin" id="s_pin" type="password" inputmode="numeric" pattern="[0-9]*" maxlength="4" autocomplete="${code ? 'new-password' : 'current-password'}" aria-describedby="err-s_pin"><p class="err" id="err-s_pin" hidden></p>${code ? `<p class="note">${tr('Four digits you will remember. Please don&rsquo;t use your bank card PIN.')}</p>` : ''}</div>
      </form>
      <div class="actions"><button class="btn primary" type="button" data-act="signin">${tr('Continue')} ${ic('chev')}</button>
        <p class="note center">${tr('Forgot your PIN? Email {team} and the research team will reset it.', { team: TEAM })}</p>
        ${rekey ? `<button class="btn link" type="button" data-act="forget">${tr('Not you? Start again')}</button>` : `<button class="btn link" type="button" data-act="go" data-to="join">${tr('I haven&rsquo;t joined yet')}</button>`}</div>`;
  },
  pending: () => `<div class="done"><div class="big">${ic('clock')}</div><h1 tabindex="-1">${tr('Thanks!')}</h1><p class="sub">${tr('The research team will confirm your place, usually within a day. You can check in as soon as that&rsquo;s done.')}</p>${idCard()}<div class="msg" id="pendMsg" role="status" hidden></div>
    <div class="actions"><button class="btn primary" data-act="recheck">${ic('refresh')} ${tr('Check again')}</button><button class="btn link" data-act="forget">${tr('Not you? Start again')}</button></div></div>`,
  today: () => {
    const list = votes(), l = list[0], pts = gamePoints(list), open = nextOpen();
    lockShown = !!open;
    const last = l ? tr('Last one {ago}', { ago: `<span data-ago="${esc(l.ts)}">${agoWord(l.ts)}</span>` }) + (typeof l.tsv === 'number' ? ' &middot; ' + tsvWord(l.tsv).toLowerCase() : '') : tr('Takes under a minute');
    const cta = open ? `<button class="cta wait" data-act="start"><span class="cta-ic">${ic('clock')}</span><span class="cta-t"><b>${tr('Next check-in at {time}', { time: fmt(open) })}</b><span>${tr('They open {gap} minutes after the last one &middot; {last}', { gap: GAP_MIN, last })}</span></span></button>`
      : `<button class="cta" data-act="start"><span class="cta-ic">${ic('bell')}</span><span class="cta-t"><b>${tr('Check in now')}</b><span>${gateWord() || last}</span></span>${ic('chev','go')}</button>`;
    const notif = !['on','unconfigured'].includes(PUSH.status()) && !studyOver();
    return `<div class="hero today-hero"><div class="eyebrow">${tr(PROJECT)}</div><div class="hrow2"><h1 class="h1" tabindex="-1">${greeting()}</h1>${pts ? GAME.pointsChipHTML(pts, (racePayload('week') || {}).me) : ''}</div></div>
      ${netNote(['pull','race'])}
      ${idCardDue() ? idCard() : ''}
      ${notif ? notifCard() : ''}
      ${cta}
      ${goalCard(list, pts)}
      ${notif ? '' : statusCard()}
      ${gameToday(list, pts)}
      <div class="foot">${tr('Participant ID {code}', { code: esc(PARTICIPANT) })} &middot; <span data-sync>${syncLine()}</span></div>`;
  },
  race: () => hasGame() ? `<div class="race-wrap">${netNote(['race'])}${GAME.raceHTML(racePayload(RACE_PERIOD), { period:RACE_PERIOD, lastWeek: racePayload('last_week'), loading: navigator.onLine !== false })}</div>` : head(tr('The Bay Race'), tr('Marina to Mumbles'), tr('The race is not available right now.')),
  history: () => {
    const list = votes();
    if(!list.length) return head(tr('Your data'), tr('My check-ins')) + netNote(['pull']) + `<div class="card empty">${ic('list')}<b>${tr('No check-ins yet')}</b><p class="sub">${tr('Your charts and history appear here after your first check-in.')}</p><button class="btn primary" data-act="start">${tr('Check in now')} ${ic('chev')}</button></div>`;
    return head(tr('Your data'), tr('My check-ins'), trn(list.length, '{n} check-in, from all your devices. Tap one for the details.', '{n} check-ins, from all your devices. Tap one for the details.')) + netNote(['pull']) + charts(list) + historyList(list);
  },
  settings: () => {
    const me = meProfile(), h = homeProfile();
    const homeLine = h && h.home_type ? [label(HOME_TYPES, h.home_type), esc(h.postcode_area), h.bedrooms != null ? (h.bedrooms >= 6 ? trn(6, '{n} bedroom', '{n} bedrooms', { n: countWord(h.bedrooms, 6) }) : trn(h.bedrooms, '{n} bedroom', '{n} bedrooms')) : ''].filter(Boolean).join(' &middot; ') : tr('Not filled in yet');
    return head(tr('Your app'), tr('Settings')) +
      `<section class="card" aria-labelledby="langH"><b class="card-t" id="langH">Language / Iaith</b>${langPick('in-card')}
        <p class="note">${tr('The app speaks English and Welsh. Your choice is kept with your account, so your other phones and your reminders follow it.')}</p><div class="msg" id="langMsg" role="status" hidden></div></section>
      <section class="card" id="reminders" tabindex="-1" aria-labelledby="remH">${remindersSection()}</section>
      <section class="card" aria-labelledby="raceH"><b class="card-t" id="raceH">${tr('The Bay Race')}</b>
        <div class="btn-row"><button class="btn secondary sm" data-act="race-how">${ic('info')} ${tr('How points work')}</button><button class="btn secondary sm" data-act="badges">${ic('medal')} ${tr('My badges')}</button></div></section>
      <section class="card" aria-labelledby="homeH"><b class="card-t" id="homeH">${tr('My home')}</b>
        <button class="row" data-act="go" data-to="myhome">${art(h && h.home_type ? 'home_type:' + h.home_type : 'home_type:detached', 'row-art')}<div><b>${tr('Your home profile')}</b><span>${homeLine}</span></div>${ic('chev','go')}</button></section>
      <section class="card" aria-labelledby="acctH"><b class="card-t" id="acctH">${tr('Your account')}</b>
        <ul class="kv"><li class="pid-row">${ic('key')}<span>${tr('Participant ID')}</span><b class="pid">${esc(PARTICIPANT)}</b></li>
          ${me.alias ? `<li>${ic('flag')}<span>${tr('In the race')}</span><b>${esc(aliasName(me.alias))}</b></li>` : ''}<li>${ic('refresh')}<span>${tr('Check-ins')}</span><b data-sync>${syncLine()}</b></li></ul>
        <p class="note">${tr('To sign in on another phone or tablet, you need your participant ID and your PIN.')}</p>
        ${SWITCH.live ? '' : `<div class="msg warn">${ic('alert')}<div>${tr('<b>Local mode.</b> The study database is not connected: check-ins stay on this phone and nothing is sent.')}</div></div>`}
        <button class="btn secondary" data-act="signout">${ic('signout')} ${tr('Not you? Sign out')}</button></section>
      <section class="card about"><b class="card-t">${tr('About')}</b>
        <p class="note">${tr('{app} &middot; {study} &middot; Swansea University &middot; version {v}', { app: APP, study: esc(tr(CFG.studyName || 'SWITCH home comfort study')), v: esc(CFG.appVersion || '') })}</p>
        <p class="note">${tr('Questions? Email {team}.', { team: TEAM })} <a href="${studyHref()}">${tr('About the study')}</a></p></section>`;
  },
  myhome: () => {
    const h = homeProfile();
    if(!h) return head(tr('My home'), tr('Your home profile')) + `<div class="card empty">${art('home_type:detached')}<b>${tr('Not filled in yet')}</b><p class="sub">${tr('It appears here once the study has it.')}</p></div>`;
    return head(tr('My home'), tr('Your home profile'), tr('As you described it. Tap Edit to change a section.')) + homeGlance(regFromProfile(meProfile(), h), h, 'home-edit') +
      `<div class="msg">${ic('info')}<div>${tr('Moved home? Please email {team} as well, so the research team knows.', { team: TEAM })}</div></div>`;
  },
  /* 1.4: "Where are you right now?": a room starts the check-in (at room_time); "I'm not at home" asks when to remind them.
   * Until 1.3 this screen asked "Are you at home right now?" (at_home long, recent or out). */
  /* 1.5: "Are you able to do a check-in now?": yes goes to "Where are you right now?", not now asks when to remind them.
   * The app never asks whether anyone is at home (1.4 asked the room here, with "I'm not at home"). */
  athome: () => qhead(tr('Before we start'), tr('Are you able to do a check-in now?'), tr('Then a few quick questions about how you feel.')) +
    `<div class="rows fill able">
      <button class="row tall" data-act="able" data-v="yes"><span class="orb">${pic('check')}</span><div><b>${tr('Yes, I can')}</b><span>${tr('Let&rsquo;s do the check-in')}</span></div>${ic('chev','go')}</button>
      <button class="row tall" data-act="able" data-v="later"><span class="orb">${pic('clock')}</span><div><b>${tr('Not right now')}</b><span>${tr('Choose when to be reminded')}</span></div>${ic('chev','go')}</button>
    </div>`,
  /* each pause with the time it ends on the phone's clock */
  away: () => {
    const opt = (v, icon, lab, sub) => `<button class="row" data-act="pause" data-v="${v}">${ic(icon)}<div><b>${tr(lab)}</b><span>${sub}</span></div>${ic('chev','go')}</button>`;
    const until = min => tr('Until {until}', { until: untilWord(new Date(Date.now() + min*60000)) });
    return qhead(tr('Later'), tr('When would you be able to do it?'), tr('This phone stays quiet until then.')) +
      `<div class="rows fill">
        ${opt(60, 'clock', 'In an hour', until(60))}
        ${opt(180, 'clock', 'In three hours', until(180))}
        ${opt(300, 'clock', 'In five hours', until(300))}
        ${opt('manual', 'pin', 'When I open the app again', tr('Or in {h} hours at the latest', { h: MANUAL_PAUSE_H }))}
        ${opt('today', 'moon', 'Not today', tr('Until {until}', { until: untilWord(tomorrowStart()) }))}
      </div>`;
  },
  q: () => Q[S.flow[S.i]](),
  review: () => qhead(tr('Almost done'), tr('Here&rsquo;s what we&rsquo;ll save'), tr('Tap {edit} to change an answer.', { edit: ic('edit','inl') })) +
    `<section class="review">${answerTiles(S.a)}</section>
    <div class="actions"><button class="btn primary" data-act="submit">${ic('checkc')} ${tr('Save check-in')}</button></div>`,
  /* celebrates showing up, never the answer */
  done: () => {
    const list = votes(), l = list[0], pts = gamePoints(list), g = goals(list, pts), t = g.t, open = nextOpen();
    const title = t === GOAL ? tr('That&rsquo;s today&rsquo;s goal!') : tr('Thank you!');
    const sub = t > GOAL ? tr('Above and beyond today, thank you! Every extra check-in makes your comfort story clearer.')
      : t === GOAL ? tr('{w} of {wg} goal days this week. More check-ins today are always welcome.', { w: g.w, wg: WEEK_GOAL })
      : trn(GOAL - t, '{n} more today reaches your daily goal.', '{n} more today reach your daily goal.');
    return `<div class="done"><div class="big">${ic('checkc')}</div><h1 tabindex="-1">${title}</h1><p class="sub">${sub}</p>
      ${hasGame() && DONE ? GAME.doneHTML(DONE) : ''}
      ${l ? `<p class="note">${tr('Saved at {time}', { time: fmt(new Date(l.ts)) })}${l.secs ? tr(' &middot; took {secs}', { secs: secsWord(l.secs) }) : ''}</p>` : ''}
      ${open ? `<p class="note next-open">${ic('clock','inl')} ${tr('Your next check-in opens at <b>{time}</b>', { time: fmt(open) })}</p>` : ''}
      <div class="actions"><button class="btn primary" data-act="tab" data-to="today">${tr('Done')}</button>${hasGame() ? `<button class="btn link" data-act="tab" data-to="race">${tr('See the Bay Race')}</button>` : `<button class="btn link" data-act="tab" data-to="history">${tr('See my check-ins')}</button>`}</div></div>`;
  },
  join: () => regScreen(),
  profile: () => regScreen(),
  homeedit: () => regScreen()
};

/* ---------- chrome: the top strip and the tab bar ---------- */
const TAB_DEF = [['today','today','Today'],['race','flag','Race'],['history','list','My check-ins'],['settings','sliders','Settings']];
const backPill = (hide) => hide ? '<span class="back-sp"></span>' : `<button class="back" id="back" data-act="back" aria-label="${tr('Back')}">${ic('back')}${tr('Back')}</button>`;
function topbar(){
  const s = S.screen;
  const bar = (label, pct) => `<div class="prog"><div class="count" aria-live="polite">${label}</div>${pct === null ? '' : `<div class="progress" role="progressbar" aria-label="${tr('Progress')}" aria-valuemin="0" aria-valuemax="100" aria-valuenow="${pct}"><i style="width:${pct}%"></i></div>`}</div>`;
  if(FLOW_SCREENS.includes(s)){
    const n = S.flow.length || FLOW_ALL.length, step = s==='review' ? n + 1 : S.i + 1, prog = s==='q' || s==='review';
    const label = s==='q' ? tr('Question {s} of {n}', { s: step, n }) : s==='review' ? tr('Review') : tr('Check-in &middot; {time}', { time: fmt(new Date()) });
    return backPill() + bar(label, prog ? Math.round(step/(n+1)*100) : null) + `<button class="close" id="close" data-act="close" aria-label="${tr('Close the check-in')}">${ic('x')}</button>`;
  }
  if(s==='join' || s==='profile'){
    return backPill(s==='profile' && REG.step === 0 && !REG.edit) + bar(tr(s==='join' ? 'Join the study' : 'Your profile'), null) +
      (s==='join' ? `<button class="later" id="later" data-act="reg-later">${tr('Later')}</button>` : '');
  }
  if(s==='homeedit') return backPill() + bar(tr('Edit your home'), null);
  if(s==='myhome') return backPill() + bar(tr('Settings'), null);
  if(s==='signin') return needsKey() ? '' : backPill() + bar(tr('Sign in'), null);
  return '';
}
function updateChrome(){
  const s = S.screen, tabs = TABS.includes(s);
  $('.phone').classList.toggle('has-tabs', tabs);
  const nav = $('#tabbar');
  nav.hidden = !tabs; nav.setAttribute('aria-label', tr('Main'));
  if(tabs) nav.innerHTML = TAB_DEF.map(([id, icon, lab]) => `<button class="tab" id="tab-${id}" data-act="tab" data-to="${id}"${id===s ? ' aria-current="page"' : ''}>${ic(icon)}<span>${tr(lab)}</span></button>`).join('');
  const top = $('#top'), t = topbar();
  top.innerHTML = t; top.classList.toggle('empty', !t);
}

/* ---------- render ---------- */
let lastKey = '', firstRender = true, lockShown = false;     // lockShown: Today shows "Next check-in at ..."
const screenKey = () => S.screen + ':' + (S.screen==='q' ? S.i + (S.edit ? 'e' : '') : ['join','profile','homeedit'].includes(S.screen) ? REG.step : S.screen==='race' ? RACE_PERIOD : '');
function focusKey(el){
  if(!el || el === document.body) return null;
  if(el.id) return '#' + CSS.escape(el.id);
  const d = el.dataset || {};
  if(d.act) return '[data-act="' + d.act + '"]' + (d.q ? '[data-q="' + d.q + '"]' : '') + (d.v !== undefined ? '[data-v="' + d.v + '"]' : '') + (d.k ? '[data-k="' + d.k + '"]' : '') + (d.d ? '[data-d="' + d.d + '"]' : '') + (d.to ? '[data-to="' + d.to + '"]' : '');
  return null;
}
/* Where a screen may not be shown yet: no device key (sign in), or an approved participant whose home
 * profile is not complete (the profile wizard). */
function routeGuards(){
  if(needsKey() && (TABS.includes(S.screen) || S.screen === 'pending' || S.screen === 'profile')){ S.screen = 'signin'; S.hist = []; return; }
  if(TABS.includes(S.screen) && needsProfile()) startProfile();
}
function render(){
  routeGuards();
  const el = $('#screen'), key = screenKey();
  el.innerHTML = SCREENS[S.screen]();
  updateChrome();
  afterRender();
  if(key !== lastKey){
    el.classList.remove('enter'); void el.offsetWidth; el.classList.add('enter');
    el.scrollTop = 0;
    if(!firstRender){ const h = el.querySelector('h1'); if(h) h.focus({ preventScroll:true }); }
    animateGame();
    if(S.screen === 'race' || S.screen === 'today'){ refreshRace(S.screen === 'race' ? RACE_PERIOD : 'week'); if(S.screen === 'race' && RACE_PERIOD !== 'week') refreshRace('week'); }
  }
  lastKey = key; firstRender = false;
  syncHistory();
}
/* redraws in place (same screen), keeping the scroll position and the focus */
function rerender(animate){
  const k = focusKey(document.activeElement), el = $('#screen'), y = el.scrollTop;
  el.innerHTML = SCREENS[S.screen]();
  updateChrome();
  afterRender();
  el.scrollTop = y;
  if(k){ const t = document.querySelector(k); if(t && t !== document.activeElement) t.focus({ preventScroll:true }); }
  if(animate) animateGame();
}
function afterRender(){ $$('#screen .dial').forEach(paintDial); }
function animateGame(){ if(hasGame() && (S.screen === 'race' || S.screen === 'today')) GAME.animate($('#screen')); }

/* ---------- answering ---------- */
let pickTimer = 0;                                          // cancelled by the browser's Back (popstate)
function pick(q, raw){
  const v = q==='tsv' ? Number(raw) : q==='clo' ? [raw] : raw;   // clothing (1.3): one outfit, kept as a list like the garments
  S.a[q] = v;
  if(q==='heat') heatRules();
  rerender();
  S.lock = true;
  clearTimeout(pickTimer);
  pickTimer = setTimeout(()=>{ S.lock=false; if(S.screen==='q') next(); }, 460);
}
function toggle(q, v){
  const arr = Array.isArray(S.a[q]) ? [...S.a[q]] : [];
  const i = arr.indexOf(v);
  if(i>=0) arr.splice(i,1);
  else { arr.push(v); const j = q==='actions' && PAIRED[v] ? arr.indexOf(PAIRED[v]) : -1; if(j>=0) arr.splice(j,1); }   // opened clears closed, up clears down
  // a multiple choice emptied by hand is unanswered again (not "none of these"): Next waits for an answer
  S.a[q] = arr.length || q==='clo' || q==='heat_src' ? arr : undefined;
  rerender();
}
/* 1.4: a room on the first screen starts the check-in (and ends any pause); "I'm not at home" asks when to remind them. */
function onAble(v){
  if(v !== 'yes'){ go('away'); return; }
  store.paused=null; store.pausedWhy=''; save();
  schedChange({ paused_until:null, settled_at:null });
  beginQuestions();
}
/* "Not today": the start of tomorrow's reminder hours (weekday or weekend) */
function tomorrowStart(){
  const d = new Date(); d.setDate(d.getDate() + 1);
  const h = hours(), we = d.getDay() === 0 || d.getDay() === 6, [hh, mm] = String((we ? h.weekend_start : h.weekday_start) || '07:00').split(':');
  d.setHours(+hh || 7, +mm || 0, 0, 0); return d;
}
/* "No, I'm out": no reminders until the chosen time. "I'll tell you when I'm back" is open-ended in the
 * app's words, but reminders still resume after MANUAL_PAUSE_H hours, so someone who forgets to say they are
 * home is not lost to the study; the status card says when. */
function setPause(v){
  if(v==='manual'){ store.paused = new Date(Date.now()+MANUAL_PAUSE_H*3600000).toISOString(); store.pausedWhy='manual'; }
  else if(v==='today'){ store.paused = tomorrowStart().toISOString(); store.pausedWhy='away'; }
  else if(v==='evening'){ const d=new Date(); if(d.getHours()>=19){ rerender(); return; } d.setHours(19,0,0,0); store.paused=d.toISOString(); store.pausedWhy='away'; }   // from a screen left open past 19:00: show the current options instead
  else { store.paused = new Date(Date.now()+Number(v)*60000).toISOString(); store.pausedWhy='away'; }
  save();
  schedChange({ paused_until: store.paused });
  go('today');
  showToast({ title:tr('Reminders paused'), sub: store.pausedWhy==='manual' ? tr('Tap Check in now when you&rsquo;re ready') : tr('Until {until}', { until: untilWord(new Date(store.paused)) }), kind:'info' });
}
/* Saves the check-in on the phone at once and shows the done screen; it is sent after HOLD_MS (see hold), so
 * Undo can take it back everywhere. The row uses the answer keys switch-api.js toRecord reads. */
let DONE = null;                                            // what the done screen shows from the game: points before and after, new badges, the race place
function submit(){
  const a = S.a, on = a.heat === 'on';
  const row = { id:'v'+Date.now()+Math.random().toString(36).slice(2,6), p:PARTICIPANT, ts:new Date().toISOString(), type:S.mode, home:null, room_time:a.room_time ?? null,   // 1.4: no at_home; how long in this room
    tsv:a.tsv, tp:a.tp, ta:a.ta, garments:a.clo||[], clo:cloOf(a.clo||[]), act:a.act, met:byId(ACTS,a.act)?.met, room:a.room,
    air:a.air, sun:a.sun, heat:a.heat ?? null, heat_src: null, heat_for: null,   // which heating, and for how long (until 1.3), are no longer asked
    stat: null, wall:a.wall ?? null,                                    // the thermostat reading is no longer asked
    actions:a.actions, notes:a.notes, same:false, secs:Math.max(1, Math.round((Date.now()-S.t0)/1000)) };
  const before = votes();
  store.votes.push(row); store.paused=null; store.pausedWhy=''; save();
  if(hasGame()){
    const after = votes(), b = GAME.points(before, new Date()), af = GAME.points(after, new Date()), pay = racePayload('week');
    const rb = pay && pay.me ? +pay.me.rank || 0 : 0;
    DONE = { before:b, after:af, newBadges: GAME.newBadges(before, after, new Date()), rankBefore: rb,
      rankAfter: pay && pay.me ? rankWith(pay, (+pay.me.points || 0) + Math.max(0, af.week - b.week)) : 0,
      me: pay && pay.me ? { alias: pay.me.alias, colour: pay.me.colour } : null, next: GAME.nextBadge ? GAME.nextBadge(after, new Date()) : null };
  }
  S.undoTo = S.screen;
  hold(row);
  if(DEBUG) renderTable();
  go('done'); confetti();
}
/* ---- the hold: Undo for a few seconds, then send ---- */
const HELD = new Set();                                     // ids of check-ins waiting out their Undo time on this page
const isHeld = rec => HELD.has(rec.client_id) || (rec.hold_until && Date.now() < rec.hold_until);
const stripHold = rec => { const r = Object.assign({}, rec); delete r.hold_until; return r; };
function hold(row){
  HELD.add(row.id);
  // In the queue straight away (marked with the time it may be sent), so a check-in made just before the app
  // is closed still goes out the next time it opens.
  if(SWITCH.live){ const rec = SWITCH.toRecord(row, PARTICIPANT); rec.hold_until = Date.now() + HOLD_MS; SWITCH.queue(rec); }
  const on = PUSH.status()==='on', t = goals(votes(), gamePoints(votes())).t;
  showToast({ title:tr('Check-in saved'), sub: on ? tr('Next reminder {when}', { when: whenWord(nextReminder()) }) : t > GOAL ? tr('{t} today', { t }) : tr('{t} of {g} today', { t, g: GOAL }), action:tr('Undo'), onAction:() => undo(row.id), onClose:() => commit(row.id), ms:HOLD_MS, hold:true });
}
/* The Undo time is over: send the check-in now. This also runs when the toast closes early (another message
 * replaced it, or the app went to the background), so the row's hold mark is removed here. A pause chosen after
 * this check-in ("No, I'm out" right after saving) is kept: submit() cleared any earlier one. */
function commit(id){
  if(!HELD.has(id)) return;
  HELD.delete(id);
  if(SWITCH.live) LS.set(PENDING_KEY, JSON.stringify(SWITCH.pending().map(r => r.client_id === id ? stripHold(r) : r)));
  const row = store.votes.find(v => v.id === id); if(!row) return;
  const pausedSince = !!store.paused && new Date(store.paused) > Date.now();
  schedChange(Object.assign({ last_vote_at:row.ts }, pausedSince ? {} : { paused_until:null, settled_at:null }));
  quiet(flushPending().then(async () => { await refreshPoints(); refreshRace('week', true); if(RACE_PERIOD !== 'week') refreshRace(RACE_PERIOD, true); }));
}
/* The app is going to the background, where an iPhone suspends it within moments: the Undo time ends now. */
function endHolds(){
  if(!HELD.size) return;
  if(TOAST && TOAST.o.hold) closeToast();
  [...HELD].forEach(commit);
}
function undo(id){
  if(!HELD.has(id)) return;
  HELD.delete(id);
  store.votes = store.votes.filter(v => v.id !== id); save();
  LS.set(PENDING_KEY, JSON.stringify(SWITCH.pending().filter(r => r.client_id !== id)));
  DONE = null;
  if(DEBUG) renderTable();
  if(S.screen === 'done'){ const to = S.undoTo || 'review'; if(S.hist[S.hist.length-1] === to) S.hist.pop(); S.screen = to; render(); }
  else if(TABS.includes(S.screen)) rerender();
  else if(FLOW_SCREENS.includes(S.screen)) go('today');
  showToast({ title:tr('Check-in removed'), sub:tr('Nothing was sent'), kind:'info', ms:3500 });
}
/* Sends the queued check-ins: on start, after a hold, when the phone comes back online and when the app comes
 * back to the screen. Rows still in their Undo time wait; rows of another participant (signed out on this
 * phone with check-ins still unsent) stay until that person signs in here again, and are never sent under
 * this person's key. What the database says:
 *   ok / duplicate  sent, out of the queue;
 *   not_signed_in   kept, and this phone signs in again (keyLost);
 *   not_approved    kept (sent once the team approves again), and the waiting screen;
 *   invalid         kept and logged, not retried until the app is opened again (the database sanitises
 *                   answers, so this means a broken row; it stays for the research team to look at).
 * A refused HTTP request (401/403 and others) keeps the row too: a 401 can be a wrong publishable key, and
 * dropping rows then would lose a whole study period. Offline, everything waits. Only the rows dealt with
 * are taken out at the end, so a check-in queued meanwhile is never lost. */
let flushing = null, flushAgain = false;
const INVALID = new Set();                                  // client_ids the database called invalid on this page
async function flushPending(){
  if(!SWITCH.live || !PARTICIPANT || !SWITCH.key()) return;
  if(flushing){ flushAgain = true; return flushing; }
  flushing = (async () => {
    do {
      flushAgain = false;
      const q = SWITCH.pending(); if(!q.length) break;
      const done = new Set(); let lost = false, refused = false;
      for(const rec of q){
        if(isHeld(rec) || rec.participant !== PARTICIPANT || INVALID.has(rec.client_id)) continue;
        try{
          const r = await SWITCH.insert(stripHold(rec));
          if(r.ok){ done.add(rec.client_id); continue; }
          if(r.verdict === 'not_signed_in'){ lost = true; break; }
          if(r.verdict === 'not_approved'){ refused = true; break; }
          if(r.verdict === 'invalid'){ INVALID.add(rec.client_id); console.warn('Check-in ' + rec.client_id + ' was refused as invalid; it stays in the queue.'); continue; }
          if(!r.verdict){ console.warn('Check-in ' + rec.client_id + ' could not be sent (HTTP ' + r.status + '); it stays in the queue.'); break; }
        }catch(e){ break; }                                 // offline: try again later
      }
      if(done.size) LS.set(PENDING_KEY, JSON.stringify(SWITCH.pending().filter(r => !done.has(r.client_id))));
      if(done.size){ store.votes.forEach(v => { if(done.has(v.id)) v.synced = true; }); save(); }
      refreshSync();
      if(lost){ keyLost(); break; }
      if(refused){ await afterRefusal(); break; }
    } while(flushAgain);
  })();
  try{ await flushing; } finally { flushing = null; }
}
/* A held check-in whose page was closed early: send it once its time is up. */
function flushLater(){ const q = SWITCH.pending(); const wait = q.map(r => r.hold_until || 0).filter(t => t > Date.now()); if(wait.length) setTimeout(() => quiet(flushPending()), Math.max(...wait) - Date.now() + 250); }

/* ---------- identity, joining, approval ---------- */
const friendly = (m, fallback) => /schema cache|could not find the function/i.test(m||'') ? tr('Joining is not switched on yet. Please contact the research team.') : /registered/i.test(m||'') ? tr('We could not find that participant ID. Check the number, or join as new.') : /failed to fetch|network|load failed/i.test(m||'') ? tr('Could not reach the study database. Check the connection and try again.') : (m || tr(fallback));
function setIdentity(code){
  PARTICIPANT = code; welcomeNote = '';
  LS.set('switch_participant', code);
}
/* Forgets who is using this phone: the code is gone from the database (removed on the dashboard), the person on
 * the waiting screen said it is not them, or they signed out. Their synced check-ins leave the phone too (they
 * are in the database and come back when they sign in); any still waiting to be sent stay, and go out when
 * they sign in here again. With device, this phone's key and reminders are switched off on the server too. */
function forgetIdentity(note, device){
  const code = PARTICIPANT;
  if(code && SWITCH.live){ requeueUnsent(code); dropSynced(code); }          // local mode: nothing is anywhere else, so nothing leaves the phone
  if(device){ quiet(SWITCH.forgetDevice()); if(PUSH.status() === 'on') quiet(PUSH.disable()); }
  SWITCH.setKey(null);
  SS.del(LANG_TAP_KEY);
  [LANG_SYNC_KEY,'switch_participant',ID_SAVED_KEY,APPROVED_KEY,'switch_push','switch_push_lost','switch_sched',HOME_KEY,ME_KEY,KEY_LOST_KEY,POINTS_KEY,BACKFILL_KEY,RACE_KEY('week'),RACE_KEY('last_week'),RACE_KEY('month')].forEach(k => LS.del(k));
  PARTICIPANT = ''; welcomeNote = note || ''; DONE = null;
  go('welcome');
}
/* One person on any number of devices: joining, or signing in with participant ID and PIN, gives this device a key
 * (SWITCH.key). With it the device sends check-ins and loads the person's check-ins from all their devices.
 * A participant of version 0.4.0 has a code on this phone but no key yet: "One more step". */
const needsKey = () => SWITCH.live && !!PARTICIPANT && !SWITCH.key();
/* Every check-in of this code that the database may not have (not marked synced, which a send or my_checkins
 * does, and not queued already) goes into the queue under that code: it is sent when that person signs in on
 * this phone again, and never under anyone else's key (flushPending sends only the current code's rows). */
function requeueUnsent(code){
  const queued = new Set(SWITCH.pending().map(r => r.client_id));
  store.votes.filter(v => v.p === code && !v.synced && !v.example && v.ts && !queued.has(v.id)).forEach(v => SWITCH.queue(SWITCH.toRecord(v, code)));
}
/* The check-ins of this code that the database has leave the phone; the rest (queued) stay for that person. */
function dropSynced(code){
  const waiting = new Set(SWITCH.pending().map(r => r.client_id));
  store.votes = store.votes.filter(v => v.p !== code || waiting.has(v.id));
  save();
}
/* After joining or signing in. Another person than the phone's last one: the previous person's reminders are
 * switched off (and the subscription dropped) before anything else, so the new person's own registration can
 * never be undone by it; their check-ins the database has leave the phone, the others wait in the queue for
 * them; their race, points and profile caches go. */
async function signedIn(r){
  const prev = PARTICIPANT, same = !!prev && prev === r.code;
  if(!same && prev){
    if(PUSH.status() === 'on') await PUSH.disable();
    requeueUnsent(prev); dropSynced(prev);
    SS.del(LANG_TAP_KEY);
    [LANG_SYNC_KEY,'switch_push','switch_push_lost','switch_sched',HOME_KEY,ME_KEY,POINTS_KEY,BACKFILL_KEY,RACE_KEY('week'),RACE_KEY('last_week'),RACE_KEY('month')].forEach(k => LS.del(k));
  }
  save();
  setIdentity(r.code);
  SWITCH.setKey(r.device_key); LS.del(KEY_LOST_KEY);
  if(r.home && typeof r.home === 'object' && Object.keys(r.home).length) LS.set(HOME_KEY, JSON.stringify(r.home));
  if(r.alias){ const me = meProfile(); me.alias = r.alias; LS.set(ME_KEY, JSON.stringify(me)); }
}
/* The key no longer works (signed out on all devices by the team, or the person was removed): sign in again;
 * anything waiting stays queued until then. A participant who has been removed goes to the welcome screen. */
function keyLost(){
  if(SWITCH.key()) LS.set(KEY_LOST_KEY, '1');               // only a phone that had a key was signed out
  SWITCH.setKey(null);
  quiet(approvalState().then(st => { if(st === 'gone') forgetIdentity(NOT_FOUND_MSG); }));
  if(TABS.includes(S.screen) || S.screen === 'pending' || S.screen === 'profile') go('signin');
}
/* The profile row (my_profile, update_my_profile) on this phone: the home in HOME_KEY, the rest in ME_KEY.
 * Resolves to true when anything changed. A name the database still holds from before 1.5 is not kept here. */
function cacheProfile(prof){
  if(!prof || typeof prof !== 'object') return false;
  let changed = false;
  const me = { code:prof.code, email:prof.email, gender:prof.gender, age_band:prof.age_band, height_band:prof.height_band, weight_band:prof.weight_band, birth_year:prof.birth_year, height_cm:prof.height_cm, weight_kg:prof.weight_kg,
    sensitivity:prof.sensitivity, alias:prof.alias, alias_colour:prof.alias_colour };
  if(LS.get(ME_KEY) !== JSON.stringify(me)){ LS.set(ME_KEY, JSON.stringify(me)); changed = true; }
  if(prof.home && typeof prof.home === 'object' && Object.keys(prof.home).length && LS.get(HOME_KEY) !== JSON.stringify(prof.home)){ LS.set(HOME_KEY, JSON.stringify(prof.home)); changed = true; }
  if(prof.approved === true) LS.set(APPROVED_KEY, 'yes');
  return changed;
}
async function refreshProfile(){ try{ return cacheProfile(await SWITCH.myProfile()); }catch(e){ if(e.notSignedIn) keyLost(); return false; } }
/* The person's check-ins from all their devices (my_checkins), merged into this phone's list by id: one made
 * here is already in it, one made elsewhere is added. The profile is refreshed too (my_profile). At most
 * every few minutes unless forced. */
let lastPull = 0;
function fromServer(r){
  const v = SWITCH.fromRecord(r);
  ['tsv','clo','met','stat','secs'].forEach(k => { if(v[k] === null) delete v[k]; });
  ['actions','notes'].forEach(k => { if(Array.isArray(v[k])) v[k] = v[k].filter(x => x !== 'none'); });   // "none" is the database's way of saying []
  return Object.assign(v, { p:PARTICIPANT, ts:new Date(r.ts).toISOString(), type:v.type || 'self', home:v.home || (v.room_time ? null : 'long'), synced:true });
}
async function pullHistory(force){
  if(!SWITCH.live || !PARTICIPANT || !SWITCH.key()) return;
  if(!force && Date.now() - lastPull < 3*60000) return;
  lastPull = Date.now();
  const langSeq0 = langSeq, langPend0 = LS.get(LANG_SYNC_KEY);   // a language chosen while this pull is out wins over what it brings back
  try{
    const got = await Promise.allSettled([SWITCH.myCheckins(), SWITCH.myProfile(), SWITCH.myPoints()]);
    const failed = got.filter(x => x.status === 'rejected').map(x => x.reason || {});
    if(failed.some(e => e.notSignedIn)){ keyLost(); return; }
    if(failed.length) netFail('pull', () => pullHistory(true)); else netOk('pull');
    const val = i => got[i].status === 'fulfilled' ? got[i].value : null;
    const rows = val(0) || [], prof = val(1), pts = val(2);
    let changed = cacheProfile(prof);
    const pendLang = LS.get(LANG_SYNC_KEY);
    if(pendLang){ if(!langSaving) quiet(saveLanguage(pendLang)); }                // made offline: to the account first
    else if(langSeq === langSeq0 && !langPend0 && prof && (prof.lang === 'en' || prof.lang === 'cy') && prof.lang !== LANG){ I18N.set(prof.lang); changed = true; }   // changed on another device
    if(pts){
      // the figures shown change only when they differ, or when the stored copy was not in use (older than the last
      // check-in here, or from another day: gamePoints falls back to its own count then)
      const old = readJSON(POINTS_KEY), l = lastVote();
      const inUse = old && old.code === PARTICIPANT && (!l || old.at >= l.ts) && hasGame() && GAME.ukDay(old.at) === GAME.ukDay(new Date());
      if(!inUse || JSON.stringify(old.p) !== JSON.stringify(pts)) changed = true;
      LS.set(POINTS_KEY, JSON.stringify({ at:new Date().toISOString(), code:PARTICIPANT, p:pts }));
    }
    if(prof && prof.approved === false){ LS.del(APPROVED_KEY); if(TABS.includes(S.screen)) go('pending'); return; }
    const have = new Set(store.votes.map(v => v.id)), server = new Set(rows.map(r => r.client_id));
    rows.forEach(r => { if(r.client_id && !have.has(r.client_id)){ store.votes.push(fromServer(r)); changed = true; } });
    const srvRow = new Map(rows.map(r => [r.client_id, r]));
    store.votes.forEach(v => { const r = srvRow.get(v.id); if(r && v.p === PARTICIPANT && r.created_at && v.created_at !== r.created_at){ v.created_at = r.created_at; changed = true; } });   // when the database got it: the points rules use it
    store.votes.forEach(v => { if(server.has(v.id) && !v.synced){ v.synced = true; changed = true; } });
    if(changed){ save(); if(TABS.includes(S.screen) && !S.lock && !sheetUp()) render(); if(DEBUG) renderTable(); }
    if(got[0].status === 'fulfilled') backfillOnce(server);   // only with the full list of what the database has
  }catch(e){ if(e.notSignedIn) keyLost(); else netFail('pull', () => pullHistory(true)); }
}
/* Straight after signing in on a device: the profile, the check-ins from the other devices, the points and the race
 * (with last week's when this week is still empty) before Today is drawn; a few seconds at most, then Today shows
 * what has arrived and the rest follows (or the "Couldn't load" notice, with retries). */
async function firstLoad(){
  lastPull = 0;
  const all = Promise.all([pullHistory(true), fetchRace('week', true).then(() => needLastWeek() ? fetchRace('last_week', true) : false)]);   // a failure here is retried by fetchRace's own timer
  await Promise.race([all, new Promise(res => setTimeout(res, 6000))]);
}
/* Once per participant on this phone: check-ins made here that the database never got (a 0.4.0 copy of the app
 * still open when the database was updated had its check-ins refused and dropped from its queue) are queued
 * again, so nothing made in the changeover is lost. Example rows never. */
function backfillOnce(server){
  if(LS.get(BACKFILL_KEY) === PARTICIPANT) return;
  const queued = new Set(SWITCH.pending().map(r => r.client_id));
  const lost = votes().filter(v => !v.example && !v.synced && !server.has(v.id) && !queued.has(v.id) && v.ts && typeof v.tsv === 'number');
  lost.forEach(v => SWITCH.queue(SWITCH.toRecord(v, PARTICIPANT)));
  LS.set(BACKFILL_KEY, PARTICIPANT);
  if(lost.length){ refreshSync(); quiet(flushPending()); }
}
/* After joining or signing in: only an approved participant gets to Today (or to their home profile first). */
function afterIdentity(approved){
  if(approved === false){ LS.del(APPROVED_KEY); go('pending'); }
  else { LS.set(APPROVED_KEY, 'yes'); go('today'); }
}
function fieldError(id, msg){
  const f = $('#f-' + id), e = $('#err-' + id), input = $('#' + id);
  if(f) f.classList.toggle('bad', !!msg);
  if(input && input.matches && input.matches('input,select')) input.setAttribute('aria-invalid', msg ? 'true' : 'false');
  if(e){ e.hidden = !msg; e.innerHTML = msg ? ic('alert') + '<span>' + msg + '</span>' : ''; }
  if(msg){ const t = input && input.matches && input.matches('input,select') ? input : f; if(t){ if(!t.matches('input,select,button')) t.setAttribute('tabindex', '-1'); t.focus({ preventScroll:true }); t.scrollIntoView({ block:'center', behavior: reduceMotion() ? 'auto' : 'smooth' }); } }
}
const EMAIL_RE = /^[^@\s]+@[^@\s]+\.[^@\s]+$/;           // 1.6: the email for the separate contact list
const weakPin = p => /^(\d)\1{3}$/.test(p) || ['1234','4321','0123','9876','1212','2580'].includes(p);
/* The participant ID as typed, the way the database keeps it: four digits (4827, from 1.5), or a code of a participant
 * who joined before (P07; on a phone's number pad just 7 or 07, which can never be a 4-digit ID). '' if neither. */
function normId(s){
  const v = String(s || '').toUpperCase().replace(/\s+/g, '');
  if(/^\d{4}$/.test(v) || /^P\d{2,}$/.test(v)) return v;
  const m = /^P?(\d{1,3})$/.exec(v);
  return m ? 'P' + m[1].padStart(2, '0') : '';
}
/* "15 minutes", "1 hour", "24 hours": how long a lock lasts (15 min, then 1 h, then 24 h after repeated locks) */
const waitWord = m => { m = Math.max(1, Math.ceil(Number(m) || 15)); if(m < 60) return trn(m, '{n} minute', '{n} minutes'); const h = Math.ceil(m / 60); return trn(h, '{n} hour', '{n} hours'); };
const pinOutcome = r => r.status === 'wrong' ? trn(r.tries_left, 'That PIN isn&rsquo;t right. {n} try left before a pause.', 'That PIN isn&rsquo;t right. {n} tries left before a pause.')
  : r.status === 'locked' ? tr('Too many tries, so signing in is paused for {wait}. Please try again after that, or ask the research team to reset your PIN.', { wait: waitWord(r.wait_min) })
  : r.status === 'not_found' ? tr('We could not find that participant ID. Check the number, or join as new.')
  : r.status === 'weak_pin' ? tr('That PIN is easy to guess. Please choose another 4 digits.') : tr('Please enter your 4-digit PIN.');
let SIGNIN_CODE = false;                                    // the sign-in screen asks for the reset code (the database answered code_needed)
/* the sign-in screen again, now with the reset code field, keeping what was typed */
function showCodeField(){
  const id = $('#s_id') ? $('#s_id').value : '', pin = $('#s_pin') ? $('#s_pin').value : '';
  SIGNIN_CODE = true; rerender();
  $('#s_id').value = id; $('#s_pin').value = pin;
}
/* Participant ID and PIN. A participant without a PIN (joined with 0.4.0, or the team reset it) also needs the
 * reset code the team gave them: the screen asks for it when the database says so (code_needed). The PIN is checked
 * by the database; this screen refuses an easy PIN only when a new one is being chosen (the reset code field is
 * showing), and otherwise shows the database's weak_pin answer. */
async function signin(){
  const id = normId($('#s_id').value), pin = ($('#s_pin').value || '').trim(), rekey = needsKey(), lost = LS.get(KEY_LOST_KEY) === '1';
  const asked = SIGNIN_CODE, typed = asked ? ($('#s_code').value || '').replace(/\s+/g, '') : '';
  fieldError('s_id', ''); fieldError('s_pin', ''); if(asked) fieldError('s_code', '');
  if(!id) return fieldError('s_id', tr('Please enter your participant ID: the 4 digits you got when you joined, like 4827.'));
  if(asked && !/^\d{6}$/.test(typed)) return fieldError('s_code', tr('Please enter the 6-digit reset code from the research team.'));
  if(!/^\d{4}$/.test(pin)) return fieldError('s_pin', tr('Please enter a 4-digit PIN.'));
  if(asked && weakPin(pin)) return fieldError('s_pin', tr('That PIN is easy to guess. Please choose another 4 digits.'));
  const b = $('[data-act="signin"]'), idle = () => { b.disabled = false; b.classList.remove('busy'); };
  b.disabled = true; b.classList.add('busy');
  try{
    if(!SWITCH.live) throw new Error(tr('The study database is not connected yet, so signing in is not possible. Choose I&rsquo;m new here instead.'));
    const r = await SWITCH.signIn(id, pin, asked ? typed : null);
    if(r.status === 'code_needed'){
      idle();
      const wrong = asked && typeof r.tries_left === 'number';
      if(!asked) showCodeField();
      if(wrong) return fieldError('s_code', `${tr('That reset code isn&rsquo;t right, or it is more than 7 days old.')} ${trn(r.tries_left, '{n} try left before a pause.', '{n} tries left before a pause.')}`);
      return fieldError('s_code', tr('This account needs a new PIN. Please enter the reset code from the research team, then choose your new PIN.'));
    }
    if(r.status !== 'ok'){ idle(); return fieldError(r.status === 'not_found' ? 's_id' : 's_pin', pinOutcome(r)); }
    SIGNIN_CODE = false;
    await signedIn(r);
    LS.set(ID_SAVED_KEY, r.code);                           // they have just typed it
    languageAfterSignIn(r);
    b.innerHTML = tr('Loading your check-ins&hellip;');
    await firstLoad();                                      // the profile decides what comes next; the history and the race fill Today
    afterIdentity(r.approved);
    quiet(flushPending());
    showToast({ title: tr(rekey && !lost ? 'Welcome' : 'Welcome back'), sub: r.pin_set ? tr('Your PIN is saved. Use it with your participant ID on your other devices.') : netBad('pull') ? tr('Your check-ins from your other devices are still on their way.') : tr('Your check-ins from all your devices are here.'), kind:'info', ms:6000 });
  }catch(e){ idle(); fieldError('s_id', friendly(e.message, 'Could not sign in. Check the connection and try again.')); }
}
function pendMsg(t){ const m = $('#pendMsg'); if(!m) return; m.hidden = false; m.innerHTML = ic('info') + '<div>' + t + '</div>'; }
/* Asks the database about this code: 'yes' (and remembers it), 'no' (still waiting) or 'gone'; rejects when
 * the database cannot be reached. */
async function approvalState(){
  const r = await SWITCH.approval(PARTICIPANT);
  if(r == null) return 'gone';
  if(!r.approved) return 'no';
  LS.set(APPROVED_KEY, 'yes');
  return 'yes';
}
let checking = false;
/* "Check again" on the waiting screen, and the quiet re-checks while it is open (every minute, and when the
 * app comes back to the screen). */
async function recheck(silent){
  if(checking) return; checking = true;
  const b = $('[data-act="recheck"]'); if(b) b.disabled = true;
  if(!silent) pendMsg(tr('Checking&hellip;'));
  try{
    const st = await approvalState();
    if(st === 'yes'){ checking = false; await refreshProfile(); go('today'); showToast({ title:tr('You&rsquo;re in!'), sub: idSaved() ? tr('Welcome to the study') : tr('Welcome to the study. Your participant ID is {code}.', { code: esc(PARTICIPANT) }) }); quiet(flushPending()); quiet(pullHistory(true)); refreshRace('week'); return; }
    if(st === 'gone'){ checking = false; forgetIdentity(NOT_FOUND_MSG); return; }
    if(!silent) pendMsg(tr('Not confirmed yet. Please try again a little later.'));
  }catch(e){ if(!silent) pendMsg(tr('Could not reach the study database. Try again later.')); }
  checking = false;
  const b2 = $('[data-act="recheck"]'); if(b2) b2.disabled = false;
}
/* On start: an unconfirmed code is checked in the background; Today is already showing, and only a "not
 * approved" answer swaps it for the waiting screen (a removed code goes back to the welcome screen). */
const needsApprovalCheck = () => !!PARTICIPANT && SWITCH.live && LS.get(APPROVED_KEY) !== 'yes';
async function checkApproval(){
  try{
    const st = await approvalState();
    if(st === 'yes'){ if(TABS.includes(S.screen)) render(); }
    else if(st === 'gone') forgetIdentity(NOT_FOUND_MSG);
    else if(S.screen !== 'pending' && !needsKey()) go('pending');
  }catch(e){ /* unreachable database: Today stays; the database refuses check-ins on its own */ }
}
/* The database refused a check-in or a phone for this code. Approved after all: nothing to do. Not approved:
 * the waiting screen. Not registered: the welcome screen. */
async function afterRefusal(){
  if(!PARTICIPANT) return;
  try{
    const st = await approvalState();
    if(st === 'gone') forgetIdentity(NOT_FOUND_MSG);
    else if(st === 'no'){ LS.del(APPROVED_KEY); if(S.screen !== 'pending') go('pending'); }
  }catch(e){ /* unreachable: leave things as they are */ }
}
/* An approved participant whose profile (about you and the home) is not complete: the profile wizard first.
 * Until my_profile has been read on this phone, only the home is judged. */
function needsProfile(){
  if(!PARTICIPANT || needsKey() || LS.get(APPROVED_KEY) !== 'yes') return false;
  if(SWITCH.live && !meKnown() && !LS.get(HOME_KEY)) return false;      // nothing known yet: wait for my_profile (pullHistory)
  const h = homeProfile(), known = meKnown(), r = regFromProfile(known ? meProfile() : null, h || {});
  return REG_STEPS.some((s, i) => i < REG_STEPS.length - 1 && (known || s.id !== 'you') && regProblem(i, r));
}
function startProfile(){
  const d = loadReg('profile');
  REG = d.code === PARTICIPANT && (d.step > 0 || d.touched) ? d : Object.assign(regFromProfile(meProfile(), homeProfile() || {}), { mode:'profile', code:PARTICIPANT });
  S.screen = 'profile'; S.hist = [];
}

/* ---------- reminders ---------- */
const HOURS_KEY = 'switch_hours';
/* Home hours: a weekday and a weekend window, plus an optional second window for each (null when unused).
 * The same eight fields go to push_subscriptions, where the sender reads them. The study's default: 07:00-22:00
 * every day (the reminder service has the same). */
const DEFAULT_HOURS = { weekday_start:'07:00', weekday_end:'22:00', weekend_start:'07:00', weekend_end:'22:00', weekday2_start:null, weekday2_end:null, weekend2_start:null, weekend2_end:null };
/* the defaults of HomePulse 1.0 and 1.1 (see migrateHours) */
const OLD_DEFAULT_HOURS = { weekday_start:'17:00', weekday_end:'22:30', weekend_start:'09:00', weekend_end:'22:30' };
const HOURS_V2_KEY = 'switch_hours_v2';
const hhmm = s => { const m = hm(s); return m ? pad(m[0])+':'+pad(m[1]) : null; };
/* The saved hours, always usable: "HH:MM", a missing main bound takes the default, a main window that ends at
 * or before its start (an older version let people save "until 00:00") runs until 23:59, and a second window
 * counts only with both ends set and ending after it starts (00:00 as its end also means 23:59). The sender
 * (switch/push/send.js, insideHomeHours) reads stored hours the same way. */
function hours(){
  let h; try{ h = Object.assign({}, DEFAULT_HOURS, JSON.parse(LS.get(HOURS_KEY)||'{}')); }catch(e){ h = Object.assign({}, DEFAULT_HOURS); }
  ['weekday','weekend'].forEach(p => {
    let s = hhmm(h[p+'_start']) || DEFAULT_HOURS[p+'_start'], e = hhmm(h[p+'_end']) || DEFAULT_HOURS[p+'_end'];
    if(e <= s) e = '23:59';
    if(e <= s){ s = DEFAULT_HOURS[p+'_start']; e = DEFAULT_HOURS[p+'_end']; }
    h[p+'_start'] = s; h[p+'_end'] = e;
    const s2 = hhmm(h[p+'2_start']), e2 = hhmm(h[p+'2_end']) === '00:00' ? '23:59' : hhmm(h[p+'2_end']);
    const ok = s2 && e2 && s2 < e2;
    h[p+'2_start'] = ok ? s2 : null; h[p+'2_end'] = ok ? e2 : null;
  });
  return h;
}
let remDraft = null;                                        // unsaved hours in Settings while a second period is added or removed
/* "07:00–09:00 & 17:00–22:30", windows in order of the day */
function hoursWord(h, p){
  const w = [[h[p+'_start'], h[p+'_end']], [h[p+'2_start'], h[p+'2_end']]].filter(x => x[0] && x[1]).sort((a, b) => a[0] < b[0] ? -1 : 1);
  return w.map(x => `${x[0]}&ndash;${x[1]}`).join(' &amp; ');
}
/* Why these hours cannot be saved, or '' when they can: every period has to end after it starts (a second
 * period ending at 00:00 means until midnight, as hours() reads it). */
function hoursProblem(h){
  for(const [p, name] of [['weekday', tr('Weekdays')], ['weekend', tr('Weekends')]]){
    if(!(h[p+'_start'] < h[p+'_end'])) return tr('{name}: the end time must be later than the start time. For &ldquo;until midnight&rdquo; choose 23:59.', { name });
    const e2 = h[p+'2_end'] === '00:00' ? '23:59' : h[p+'2_end'];
    if(h[p+'2_start'] && e2 && !(h[p+'2_start'] < e2)) return tr('{name}, second period: the end time must be later than the start time.', { name });
  }
  return '';
}
const zone = () => { try{ return Intl.DateTimeFormat().resolvedOptions().timeZone || null; }catch(e){ return null; } };
/* The service worker registration, or null when there is none within a few seconds (it failed to install). */
const swReady = () => 'serviceWorker' in navigator ? Promise.race([navigator.serviceWorker.ready, new Promise(r => setTimeout(() => r(null), 5000))]) : Promise.resolve(null);
/* The reminder state this phone knows: the last check-in and a pause still running. */
function personState(){
  const l = lastVote(), paused = store.paused && new Date(store.paused) > Date.now() ? store.paused : null;
  return Object.assign({ paused_until: paused }, l ? { last_vote_at: l.ts } : {});
}
/* Changes to the schedule ("I'm out", "I just got in", a check-in) wait in SCHED_KEY until the reminder
 * service confirms them, and go along with every later request: a change made offline still arrives, and an old
 * pause on the server cannot come back after the participant has said they are home. A pause or "just got in"
 * that has not arrived within the hour is dropped (the check-in time is kept): by then a newer "Not home" from
 * the notification may be on the server, and it must win. */
const SCHED_KEY = 'switch_sched', SCHED_MAX_AGE = 60*60000;
let schedSeq = 0;
function pendingSched(){
  let p = null; try{ p = JSON.parse(LS.get(SCHED_KEY) || 'null'); }catch(e){}
  if(!p || typeof p !== 'object') return {};
  const ch = Object.assign({}, p); delete ch.at;
  if(!(Date.now() - (p.at || 0) < SCHED_MAX_AGE)){ delete ch.paused_until; delete ch.settled_at; }
  return ch;
}
function schedChange(ch){
  if(PUSH.status() !== 'on') return;
  schedSeq++;
  LS.set(SCHED_KEY, JSON.stringify(Object.assign(pendingSched(), ch, { at:Date.now() })));
  quiet(PUSH.sync({}));
}
const PUSH = {
  supported: 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window,
  standalone: matchMedia('(display-mode: standalone)').matches || navigator.standalone === true,
  ios: /iPhone|iPad|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1),
  /* iOS before 16.4 (iPhone 6s, 7, first SE): web apps never get notifications there, Home Screen or not */
  iosOld: (() => { const ua = navigator.userAgent, m = /OS (\d+)_(\d+)/.exec(ua); return /iPhone|iPad|iPod/.test(ua) && !!m && (+m[1] < 16 || (+m[1] === 16 && +m[2] < 4)); })(),
  /* iPhone or iPad inside another app's browser (Gmail, WhatsApp, Facebook, Instagram, the Google app) or in Chrome,
   * Firefox or Edge: no Add to Home Screen there. Safari says "Safari/" and none of these names; the Home Screen
   * app itself says neither, so this is only asked outside it. */
  inApp: (() => { const ua = navigator.userAgent; return /iPhone|iPad|iPod/.test(ua) && (!/Safari\//.test(ua) || /CriOS|FxiOS|EdgiOS|OPiOS|GSA\/|FBAN|FBAV|FBIOS|Instagram|LinkedInApp|Snapchat|musical_ly|Bytedance|MicroMessenger|Line\/|Pinterest|WhatsApp|Twitter/i.test(ua)); })(),
  /* 'iPhone', 'iPad', 'phone' or 'tablet' for the words on screen (lower-case 'phone'/'tablet' when generic) */
  device(generic){ const ua = navigator.userAgent, pad = /iPad/.test(ua) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
    if(generic) return pad || /Tablet/.test(ua) ? 'tablet' : 'phone';
    return pad ? 'iPad' : /iPhone|iPod/.test(ua) ? 'iPhone' : 'iPhone and iPad'; },
  configured: SWITCH.live && !!CFG.vapidPublicKey,
  status(){
    if(!this.configured) return 'unconfigured';
    if(this.iosOld) return 'unsupported';                    // no Home Screen app would help: the check-in goes ahead (notifCanSkip)
    if(!this.supported) return (this.ios && !this.standalone) ? 'install' : 'unsupported';
    if(Notification.permission === 'denied') return 'blocked';
    return LS.get('switch_push') === 'on' ? 'on' : 'off';
  },
  lost(){ return LS.get('switch_push_lost') === '1'; },     // reminders stopped without the participant turning them off
  subscribe(reg){ return reg.pushManager.subscribe({ userVisibleOnly:true, applicationServerKey: b64ToBytes(CFG.vapidPublicKey) }); },
  /* this phone in the shape save_push_subscription() takes (switch-api.js adds the device key) */
  record(sub){
    const j = sub.toJSON();
    return Object.assign({ endpoint:j.endpoint, p256dh:j.keys.p256dh, auth:j.keys.auth,
      tz:zone(), tz_offset_min:-new Date().getTimezoneOffset(), interval_min:INTERVAL, user_agent:navigator.userAgent.slice(0,200) }, hours());
  },
  /* 'on'; 'blocked' or 'dismissed' (the participant's choice); or it throws an Error with .kind for a technical
   * reason (perm, sw, subscribe, save, invalid, full, refused, signin) and a message in plain words (never the
   * browser's own text). */
  async enable(){
    const fail = (kind, msg) => Object.assign(new Error(msg), { kind });
    // Asked first, straight from the tap: iPhone only shows the question in direct response to one.
    let perm;
    try{ perm = await Notification.requestPermission(); }catch(e){ throw fail('perm', tr('This browser could not ask about notifications. Please try again.')); }
    if(perm !== 'granted') return perm === 'denied' ? 'blocked' : 'dismissed';
    const reg = await swReady();
    if(!reg) throw fail('sw', tr('Reminders could not start on this phone. Close the app, open it again and try once more.'));
    let sub;
    try{ sub = await this.subscribe(reg); }catch(e){ throw fail('subscribe', tr('This phone&rsquo;s notification service did not answer. Please try again in a moment.')); }
    let saved;
    try{ saved = await SWITCH.saveSubscription(this.record(sub)); }catch(e){ saved = false; }
    if(saved === 'not_signed_in'){ keyLost(); throw fail('signin', tr('This phone needs to sign in again first.')); }
    if(saved === 'refused'){ quiet(afterRefusal()); throw fail('refused', tr('The study database did not accept this phone. Please contact the research team.')); }
    if(saved === 'invalid') throw fail('invalid', tr('Reminders don&rsquo;t work in this browser. On Android use Chrome; on iPhone use Safari and add the app to your Home Screen.'));
    if(saved === 'full') throw fail('full', tr('Too many phones are registered for reminders under your code. Please contact the research team.'));   // an older database only
    if(saved !== true) throw fail('save', tr('This phone could not be registered. Check the connection and try again.'));
    LS.set('switch_push','on'); LS.del('switch_push_lost');
    quiet(this.sync(personState()));                        // no reminder during a pause or right after a check-in
    return 'on';
  },
  async disable(){
    try{ const reg = await swReady(); const sub = reg && await reg.pushManager.getSubscription(); if(sub){ await SWITCH.updateSchedule(sub.endpoint, { enabled:false }); await sub.unsubscribe(); } }catch(e){}
    LS.set('switch_push','off'); LS.del('switch_push_lost'); LS.del(SCHED_KEY);
  },
  /* Sends schedule changes for this phone to the reminder service (update_push_schedule), with the phone's time
   * zone and any change still waiting in SCHED_KEY, and keeps the registration healthy: when the service no
   * longer knows this phone and the participant is still in the study, the phone subscribes afresh and
   * registers again; when even that is impossible, reminders show as stopped, so the participant can turn them
   * on again (a failed attempt is not repeated on every open: switch_push turns off). A participant who has been
   * removed or is no longer approved gets the waiting or welcome screen instead. Resolves to the phone's state
   * on the server ({ found:true, enabled, paused_until, settled_at }), or null when nothing could be confirmed. */
  async sync(changes){
    if(this.status() !== 'on' || !SWITCH.key()) return null;   // no device key (a 0.4.0 phone before "One more step"): nothing to repair with, try again once signed in
    const reg = await swReady(); if(!reg) return null;
    const pend = LS.get(SCHED_KEY);
    const body = Object.assign({ tz:zone(), tz_offset_min:-new Date().getTimezoneOffset() }, pendingSched(), changes || {});
    const done = st => { if(st && st.found && LS.get(SCHED_KEY) === pend) LS.del(SCHED_KEY); return st; };
    let sub = null; try{ sub = await reg.pushManager.getSubscription(); }catch(e){}
    const st = sub ? await SWITCH.updateSchedule(sub.endpoint, body) : { found:false };
    if(!st || st.found) return done(st);
    let ap; try{ ap = await SWITCH.approval(PARTICIPANT); }catch(e){ return null; }
    const stop = () => { LS.set('switch_push','off'); LS.del(SCHED_KEY); quiet(afterRefusal()); return null; };
    const lostIt = () => { LS.set('switch_push','off'); LS.set('switch_push_lost','1'); return null; };
    if(!ap || !ap.approved) return stop();
    try{
      if(sub) await sub.unsubscribe().catch(()=>{});
      sub = await this.subscribe(reg);
    }catch(e){ return lostIt(); }
    const saved = await SWITCH.saveSubscription(this.record(sub));
    if(saved === 'refused') return stop();
    if(saved === 'not_signed_in'){ lostIt(); keyLost(); return null; }
    if(saved === 'full' || saved === 'invalid') return lostIt();
    if(saved !== true) return null;
    return done(await SWITCH.updateSchedule(sub.endpoint, Object.assign(personState(), body)));
  }
};
let lastSync = 0;
/* When the app opens or comes back to the screen (at most every few minutes): tells the reminder service the
 * phone's time zone, home hours and last check-in, sends any change still waiting, repairs a registration the
 * service has lost, and picks up a pause set from the notification's "Not home" button. */
async function syncReminders(){
  if(!PARTICIPANT || PUSH.status() !== 'on' || Date.now() - lastSync < 5*60000) return;
  lastSync = Date.now();
  const seq = schedSeq, l = lastVote(), h = hours();
  const st = await PUSH.sync(Object.assign({ enabled:true }, hoursProblem(h) ? {} : h, l ? { last_vote_at:l.ts } : {}));
  let changed = PUSH.status() !== 'on';
  const until = st && st.found && st.paused_until ? new Date(st.paused_until) : null;
  if(seq === schedSeq && until && until > Date.now() && !(store.paused && new Date(store.paused) >= until)){
    store.paused = until.toISOString(); store.pausedWhy = 'away'; save(); changed = true;
  }
  if(changed && (S.screen==='today' || S.screen==='settings')) rerender();
}
/* Once on each phone (switch_hours_v2): hours still exactly on the old defaults (weekdays 17:00-22:30, weekends
 * 09:00-22:30, no second period), or none saved, become the study's 07:00-22:00 every day. With reminders on, the
 * new hours go to the reminder service through the schedule queue (SCHED_KEY keeps them until the service has
 * confirmed them, so an offline phone sends them later). Hours someone chose themselves stay as they are. */
function migrateHours(){
  if(LS.get(HOURS_V2_KEY)) return;
  let h = null; try{ h = JSON.parse(LS.get(HOURS_KEY) || 'null'); }catch(e){}
  const old = !h || typeof h !== 'object' || (Object.keys(OLD_DEFAULT_HOURS).every(k => hhmm(h[k]) === OLD_DEFAULT_HOURS[k])
    && !h.weekday2_start && !h.weekday2_end && !h.weekend2_start && !h.weekend2_end);
  if(old){ LS.set(HOURS_KEY, JSON.stringify(DEFAULT_HOURS)); if(PUSH.status() === 'on') schedChange(Object.assign({}, DEFAULT_HOURS)); }
  LS.set(HOURS_V2_KEY, '1');
}
function b64ToBytes(s){ const p = '='.repeat((4 - s.length % 4) % 4); const b = atob((s + p).replace(/-/g,'+').replace(/_/g,'/')); return Uint8Array.from(b, c => c.charCodeAt(0)); }
/* Settings, reminders: what this phone can do, the home hours and the buttons */
function remindersSection(){
  const st = PUSH.status(), h = remDraft || hours();
  const tin = (id, v, lab) => `<input type="time" class="time-in" id="${id}" value="${esc(v||'')}" aria-label="${lab}">`;
  /* one day type: its from/until row, then either the optional second period (with a remove control) or the link that adds one */
  const grp = (p, en, ids) => { const name = tr(en);
    return `<div class="hrow"><label class="hl" for="${ids[0]}">${name}</label>${tin(ids[0], h[p+'_start'], tr('{name} from', { name }))}<span class="to">${tr('to')}</span>${tin(ids[1], h[p+'_end'], tr('{name} until', { name }))}<span class="hx"></span></div>` +
    (h[p+'2_start'] || h[p+'2_end']
      ? `<div class="hrow"><label class="hl" for="${ids[2]}">${tr('and')}</label>${tin(ids[2], h[p+'2_start'], tr('{name}, second period, from', { name }))}<span class="to">${tr('to')}</span>${tin(ids[3], h[p+'2_end'], tr('{name}, second period, until', { name }))}<button class="hx" data-act="rm-win" data-w="${p}" aria-label="${tr('Remove the second ' + en.toLowerCase() + ' period')}">${ic('x')}</button></div>`
      : `<div class="hrow"><button class="addw" data-act="add-win" data-w="${p}">${tr('+ Add another period')}</button></div>`); };
  const form = `<div class="hours"><div class="lab">${tr('When are you usually at home?')}</div>${grp('weekday', 'Weekdays', ['h_ws','h_we','h_ws2','h_we2'])}${grp('weekend', 'Weekends', ['h_es','h_ee','h_es2','h_ee2'])}
      <p class="note">${tr('Reminders only arrive inside these hours, never within {gap} minutes of a check-in, and not while you&rsquo;ve said you&rsquo;re out.', { gap: GAP_MIN })}</p></div>`;
  const msg = `<div class="msg" id="remMsg" role="status" hidden></div>`;
  const title = `<div class="card-head"><b class="card-t" id="remH">${tr('Reminders')}</b>${st==='on' ? `<span class="pill on">${ic('check')}${tr('On')}</span>` : ''}</div>`;
  if(studyOver()) return title + `<div class="msg">${ic('checkc')}<div>${tr('The study has ended, so reminders have stopped. Thank you for taking part.')}</div></div>`;
  if(st === 'install') return title + installSteps(true) + `<p class="note">${tr('Then turn on notifications in the Home Screen app.')}</p>`;
  if(st === 'unsupported' || st === 'blocked') return title + `<div class="msg${st === 'blocked' ? ' warn' : ''}">${ic('bellOff')}<div><b>${notifHelp(st).title}.</b></div></div><div class="nt-body">${notifHelp(st).html}</div>` + msg + (notifHelp(st).btn || '');
  if(st === 'unconfigured') return title + `<div class="msg">${ic('info')}<div>${tr('Reminders start once the study database is connected. Your home hours are saved on this phone now.')}</div></div>` + form + msg + `<button class="btn primary" data-act="save-hours">${tr('Save hours')}</button>`;
  // Off: notifications first, with one tap (the hours saved so far, or Swansea's defaults); the hours come once they are on.
  if(st === 'off') return title + `<div class="msg ${PUSH.lost() || notifTrouble ? 'warn' : ''}">${ic(PUSH.lost() || notifTrouble ? 'alert' : 'info')}<div>${notifTrouble ? troubleText() : PUSH.lost() ? tr('Notifications have stopped on this phone. Turn them on again.') : tr('The study needs notifications: they remind you to check in. Turn them on, then choose your hours here.')}</div></div>` + msg + `<button class="btn primary" data-act="notif-on">${ic(notifTrouble ? 'refresh' : 'bell')} ${notifTrouble ? tr('Try again') : tr('Turn on notifications')}</button><p class="note center">${tr('{days} to start with.', { days: daysWord(hours()) })}</p>`;
  return title + form + msg + `<button class="btn primary" data-act="save-hours">${tr('Save hours')}</button><button class="btn link" data-act="push-off">${ic('bellOff')} ${tr('Turn off reminders')}</button>` +
    (HANDHELD ? `<p class="note center">${tr('On a phone or tablet, check-ins need notifications: with them off, this device asks you to turn them on again before a check-in.')}</p>` : '');
}
/* The eight hour fields as the form shows them: the main windows fall back to the defaults, a second window is
 * null unless its row is present and both ends are filled in. */
function readHours(){
  const val = id => { const el = $('#'+id); return el && el.value ? el.value : null; };
  const pair = (a, b) => { const s = val(a), e = val(b); return s && e ? [s, e] : [null, null]; };
  const h = { weekday_start: val('h_ws') || DEFAULT_HOURS.weekday_start, weekday_end: val('h_we') || DEFAULT_HOURS.weekday_end, weekend_start: val('h_es') || DEFAULT_HOURS.weekend_start, weekend_end: val('h_ee') || DEFAULT_HOURS.weekend_end };
  [h.weekday2_start, h.weekday2_end] = pair('h_ws2', 'h_we2');
  [h.weekend2_start, h.weekend2_end] = pair('h_es2', 'h_ee2');
  return h;
}
function remMsg(t, kind){ const m = $('#remMsg'); if(!m) return; m.hidden = false; m.className = 'msg' + (kind==='ok' ? ' ok' : kind==='warn' ? ' warn' : ''); m.innerHTML = ic(kind==='ok' ? 'checkc' : 'alert') + '<div>' + t + '</div>'; }

/* ---------- the join wizard (and the same steps for the profile of a 0.4.0 participant, and My home) ----------
 * Nine steps, one screen each; every answer is saved to the draft at once (never the PIN). REG.mode:
 * 'join' (a new participant: the last step sets the PIN and joins), 'profile' (a participant without a
 * complete profile: the last step saves it with update_my_profile). The 'homeedit' screen shows one step of
 * it from My home and saves that. Everything is stored metric. */
const REG_STEPS = [
  {id:'you',     ic:'user',       t:'About you',          min:1.4},
  {id:'heat',    ic:'flame',      t:'Heating',            min:1.0},   // 1.5: heating second (seventh until 1.4)
  {id:'controls',ic:'stat',       t:'Heating controls',   min:1.0},
  {id:'area',    ic:'pin',        t:'Your area and home', min:0.8},
  {id:'size',    ic:'ruler',      t:'Age and size',       min:0.8},
  {id:'fabric',  ic:'wall',       t:'Walls and windows',  min:0.6},
  {id:'bedroom', ic:'compass',    t:'Your bedroom',       min:1.2},
  {id:'people',  ic:'users',      t:'Your household',     min:1.0},
  {id:'air',     ic:'windowOpen', t:'Fresh air',          min:1.2},
  {id:'cool',    ic:'sun',        t:'Keeping cool',       min:0.5},
  {id:'check',   ic:'check',      t:'Check and finish',   min:0.6}
];
/* the keys the wizard asks today (1.3: the Home Visit Questionnaire v2); a saved home also keeps any other key it already
 * has (tenure, loft, windows_open and damp of 1.0 to 1.2, payment of 1.0, say), because update_my_profile replaces the whole object */
const HOME_KEYS = ['gender_identity','feel_cold','feel_warm','prefer_not','postcode_area','main_road','home_type','home_type_other','flat_position','year_built','floors','bedrooms',
  'floor_area_m2','epc','wall_insulation','glazing','glazing_notes','bedroom_facing','bedroom_facing_deg','bedroom_side','bedroom_side_deg',
  'adults','children','pets','bedroom_share','changes','changes_note','pet_door','drying','drying_room','tariff',
  'main_heating','heating_pattern','heating_times','heating_wd_start','heating_wd_end','heating_we_start','heating_we_end','controls','setpoint_c',
  'other_heaters','other_heaters_other','window_short','window_long','window_night','window_putoff','window_putoff_other',
  'vent_kitchen','vent_bathroom','vent_trickle','vent_whole_house','overheat','cool_down','cool_down_other','consent','consent_at'];
const SQFT = 0.09290304;   // one square foot in square metres
const HEAT_TIME_KEYS = ['heating_wd_start','heating_wd_end','heating_we_start','heating_we_end'];
const stepOf = id => Math.max(0, REG_STEPS.findIndex(s => s.id === id));
const regFresh = mode => ({ v:1, mode: mode || 'join', code:'', step:0, touched:false, areaTxt:'', au:'m2', gender:'', age_band:'', height_band:'', weight_band:'', contact:'', birth_year:'', hu:'cm', cm:'', ft:'', inch:'', wu:'kg', kg:'', st:'', lb:'', sens:null, pns:[], consent:[], home:{}, edit:false, pin:'', pin2:'' });
function loadReg(mode){ try{ const r = JSON.parse(LS.get(REG_KEY) || 'null'); if(r && r.v === 1 && r.home && r.mode === mode) return Object.assign(regFresh(mode), r, { step: Math.max(0, Math.min(REG_STEPS.length-1, r.step|0)), pin:'', pin2:'' }); }catch(e){} return regFresh(mode); }
let REG = regFresh('join');
function saveReg(){ if(S.screen === 'homeedit') return; REG.touched = true; LS.set(REG_KEY, JSON.stringify(Object.assign({}, REG, { pin:'', pin2:'', edit:false }))); }   // the PIN is never kept in the draft
const isFlat = () => REG.home.home_type === 'flat';
const numOf = s => { const n = parseFloat(String(s ?? '').replace(',', '.')); return isFinite(n) ? n : null; };
const blank = s => String(s ?? '').trim() === '';
/* the wizard's fields from a profile (my_profile, and the home) */
/* 1.6: the range of an exact value from before 1.6 (a year of birth, cm, kg) */
function bandOf(kind, v){
  if(typeof v !== 'number' || !isFinite(v)) return '';
  if(kind === 'age'){ const a = new Date().getFullYear() - v; return a < 25 ? '18_24' : a < 35 ? '25_34' : a < 45 ? '35_44' : a < 55 ? '45_54' : a < 65 ? '55_64' : a < 75 ? '65_74' : '75plus'; }
  if(kind === 'height') return v < 150 ? 'lt150' : v < 160 ? '150_159' : v < 170 ? '160_169' : v < 180 ? '170_179' : v < 190 ? '180_189' : '190plus';
  return v < 50 ? 'lt50' : v < 60 ? '50_59' : v < 70 ? '60_69' : v < 80 ? '70_79' : v < 90 ? '80_89' : v < 100 ? '90_99' : v < 110 ? '100_109' : '110plus';
}
function regFromProfile(me, h){
  me = me || {}; const r = regFresh('profile');
  r.gender = me.gender || ''; r.birth_year = me.birth_year ? String(me.birth_year) : '';
  r.cm = typeof me.height_cm === 'number' ? String(Math.round(me.height_cm)) : ''; r.kg = typeof me.weight_kg === 'number' ? String(me.weight_kg) : '';
  r.sens = me.sensitivity || null;
  r.home = JSON.parse(JSON.stringify(h || {}));
  r.pns = Array.isArray(r.home.prefer_not) ? [...r.home.prefer_not] : [];
  /* 1.6: the ranges. A profile from before 1.6 has the exact values (or "Prefer not to say"): shown as their ranges */
  const old = r.pns; r.pns = [];
  r.age_band = me.age_band || (old.includes('birth_year') ? 'prefer_not' : bandOf('age', me.birth_year));
  r.height_band = me.height_band || (old.includes('height') ? 'prefer_not' : bandOf('height', me.height_cm));
  r.weight_band = me.weight_band || (old.includes('weight') ? 'prefer_not' : bandOf('weight', me.weight_kg));
  r.contact = me.email || '';                               // 1.6.1
  ['main_heating', 'wall_insulation'].forEach(k => { if(typeof r.home[k] === 'string') r.home[k] = [r.home[k]]; });   // one answer until 1.4   // "Prefer not to say" (1.3): birth_year, height, weight
  return r;
}
/* height and weight in metric from what was typed (cm, or feet and inches; kg, or stone and pounds) */
function regFieldsOf(r){
  let height_cm = null, weight_kg = null;
  const pns = r.pns || [];
  if(r.hu === 'ftin'){ const ft = numOf(r.ft), inch = numOf(r.inch); if(ft !== null || inch !== null) height_cm = Math.round(((ft||0)*12 + (inch||0)) * 2.54 * 10) / 10; }
  else height_cm = numOf(r.cm);
  if(r.wu === 'stlb'){ const st = numOf(r.st), lb = numOf(r.lb); if(st !== null || lb !== null) weight_kg = Math.round(((st||0)*14 + (lb||0)) * 0.45359237 * 10) / 10; }
  else weight_kg = numOf(r.kg);
  if(pns.includes('height')) height_cm = null;
  if(pns.includes('weight')) weight_kg = null;
  const by = pns.includes('birth_year') ? null : numOf(r.birth_year), h = r.home || {}, home = {};
  Object.keys(h).forEach(k => { const v = h[k]; if(v !== undefined && v !== '') home[k] = Array.isArray(v) ? [...v] : typeof v === 'string' ? v.trim() : v; });
  if(home.home_type !== 'flat') delete home.flat_position;
  if(home.postcode_area) home.postcode_area = String(home.postcode_area).toUpperCase().replace(/\s+/g, '');
  /* 1.3: a typed answer goes only with the answer it belongs to; the pet door only with pets; the times only when given */
  const only = (k, ok) => { if(!ok) delete home[k]; }, has = (k, id) => Array.isArray(home[k]) && home[k].includes(id);
  only('home_type_other', home.home_type === 'other'); only('changes_note', home.changes === 'yes'); only('drying_room', home.drying === 'yes');
  only('pet_door', home.pets > 0); only('other_heaters_other', has('other_heaters', 'other'));
  only('window_putoff_other', has('window_putoff', 'other')); only('cool_down_other', has('cool_down', 'other'));
  if(home.heating_times !== 'set') HEAT_TIME_KEYS.forEach(k => delete home[k]);
  Object.keys(home).forEach(k => { if(home[k] === '') delete home[k]; });
  if(pns.length) home.prefer_not = [...pns]; else delete home.prefer_not;
  if(r.mode === 'join' && CONSENT.every(c => (r.consent || []).includes(c.id))){ home.consent = CONSENT.map(c => c.id); home.consent_at = new Date().toISOString(); }
  /* the participants column keeps one word, made from the two 1.3 questions: cold, warm or average */
  const fc = home.feel_cold, fw = home.feel_warm;
  const sensitivity = fc || fw ? (fc === 'more' && fw !== 'more' ? 'cold' : fw === 'more' && fc !== 'more' ? 'warm' : 'average') : (r.sens || null);
  return { gender: r.gender || null, age_band: r.age_band || null, height_band: r.height_band || null, weight_band: r.weight_band || null,
    email: (r.contact || '').trim().toLowerCase() || null, sensitivity, home };                                    // 1.6: ranges, never the exact numbers
}
const regFields = () => regFieldsOf(REG);
/* switching units converts what has been typed so far */
function convertUnits(kind, to){
  const r = REG;
  if(kind === 'h' && r.hu !== to){
    if(to === 'ftin'){ const cm = numOf(r.cm); if(cm !== null){ const t = Math.round(cm / 2.54); r.ft = String(Math.floor(t / 12)); r.inch = String(t % 12); } }
    else { const ft = numOf(r.ft), inch = numOf(r.inch); if(ft !== null || inch !== null) r.cm = String(Math.round(((ft||0)*12 + (inch||0)) * 2.54)); }
    r.hu = to;
  }
  if(kind === 'w' && r.wu !== to){
    if(to === 'stlb'){ const kg = numOf(r.kg); if(kg !== null){ const lb = Math.round(kg / 0.45359237); r.st = String(Math.floor(lb / 14)); r.lb = String(lb % 14); } }
    else { const st = numOf(r.st), lb = numOf(r.lb); if(st !== null || lb !== null) r.kg = String(Math.round(((st||0)*14 + (lb||0)) * 0.45359237 * 10) / 10); }
    r.wu = to;
  }
  if(kind === 'a' && r.au !== to){                       // the floor area: square metres or square feet (kept in m²)
    const n = numOf(r.areaTxt), m2 = r.home.floor_area_m2;
    if(n !== null) r.areaTxt = String(to === 'ft2' ? Math.round(n / SQFT) : Math.round(n * SQFT));
    else if(typeof m2 === 'number') r.areaTxt = String(to === 'ft2' ? Math.round(m2 / SQFT) : m2);
    r.au = to;
  }
}
/* friendly checks before leaving a step: [field id, message] or null. Every question needs an answer ("Not
 * sure" counts). */
function regProblem(step, r){
  r = r || REG;
  const y = new Date().getFullYear(), id = REG_STEPS[step].id, H = r.home || {}, num = k => typeof H[k] === 'number', mode = r.mode, pns = r.pns || [];
  const has = k => H[k] !== undefined && H[k] !== null && H[k] !== '', some = k => Array.isArray(H[k]) && H[k].length > 0, picked = (k, v) => some(k) && H[k].includes(v);
  if(id === 'you'){
    if(!r.gender) return ['r_gender', tr('Please choose one. &ldquo;Prefer not to say&rdquo; is fine.')];
    if(!has('gender_identity')) return ['r_genderid', tr('Please choose one. &ldquo;Prefer not to say&rdquo; is fine.')];
    if(mode !== 'join' && !blank(r.contact) && (!EMAIL_RE.test(r.contact.trim()) || r.contact.trim().length > 254)) return ['r_contact', tr('Please enter your email address, like name@example.com.')];
    if(!r.age_band) return ['r_age', tr('Please choose your age range. &ldquo;Prefer not to say&rdquo; is fine.')];
    if(!r.height_band) return ['r_height', tr('Please choose your height range. &ldquo;Prefer not to say&rdquo; is fine.')];
    if(!r.weight_band) return ['r_weight', tr('Please choose your weight range. &ldquo;Prefer not to say&rdquo; is fine.')];
    if(!has('feel_cold')) return ['feel_cold', tr('Please choose one.')];
    if(!has('feel_warm')) return ['feel_warm', tr('Please choose one.')];
  }
  if(id === 'area'){
    const pc = String(H.postcode_area || '').toUpperCase().replace(/\s+/g, '');
    if(!pc) return ['r_pc', tr('Please enter the first half of your postcode, like SA1.')];
    if(!POSTCODE_AREA_RE.test(pc)) return ['r_pc', tr('Please enter only the first half of your postcode: letters then numbers, like SA1 or CF10.')];
    if(!has('main_road')) return ['main_road', tr('Please choose one.')];
    if(!HOME_TYPES.some(o => o.id === H.home_type)) return ['home_type', tr('Please pick the closest match.')];
    if(H.home_type === 'other' && blank(H.home_type_other)) return ['home_type', tr('Please say what type of home it is.')];
    if(H.home_type === 'flat' && !FLAT_POS.some(o => o.id === H.flat_position)) return ['flat_position', tr('Please choose which floor your flat is on.')];
  }
  if(id === 'size'){
    const ft = r.au === 'ft2';
    if(!H.year_built) return ['year', tr('Please choose when it was built, or &ldquo;Not sure&rdquo;.')];
    if(!H.floors) return ['floors', tr('Please choose how many floors.')];
    if(!num('bedrooms')) return ['bedrooms', tr('Please choose how many bedrooms.')];
    if(H.floor_area_m2 === undefined) return ['area', tr(ft ? (blank(r.areaTxt) ? 'Please type the floor area in square feet, or tap &ldquo;Not sure&rdquo;.' : 'Please type the floor area as a number of square feet, like 900.')
      : (blank(r.areaTxt) ? 'Please type the floor area in square metres, or tap &ldquo;Not sure&rdquo;.' : 'Please type the floor area as a number of square metres, like 85.'))];
    if(H.floor_area_m2 !== null && !(H.floor_area_m2 >= 20 && H.floor_area_m2 <= 300)) return ['area', tr(ft ? 'Please check the floor area: between 215 and 3,230 square feet.' : 'Please check the floor area: between 20 and 300 m².')];
    if(!H.epc) return ['epc', tr('Please choose the rating, or &ldquo;I don&rsquo;t know&rdquo;.')];
  }
  if(id === 'fabric'){
    if(!asList(H.wall_insulation).length) return ['wall_insulation', tr('Please choose any that apply, or &ldquo;Not sure&rdquo;.')];
    if(!H.glazing) return ['glazing', tr('Please choose one, or &ldquo;Not sure&rdquo;.')];
  }
  if(id === 'bedroom'){
    if(!H.bedroom_facing) return ['bedroom_facing', tr('Please tap a direction, or &ldquo;Not sure&rdquo;.')];
    if(!H.bedroom_side) return ['bedroom_side', tr('Please tap a direction, or &ldquo;Not sure&rdquo;.')];
  }
  if(id === 'people'){
    if(!num('adults') || !num('children') || !num('pets')) return ['people', tr('Please set adults, children and pets. Tap &minus; for none.')];
    if(!num('bedroom_share')) return ['bedroom_share', tr('Please choose one.')];
    if(!has('changes')) return ['changes', tr('Please choose one.')];
    if(H.changes === 'yes' && blank(H.changes_note)) return ['changes', tr('Please say briefly what will change.')];
    if(H.pets > 0 && !has('pet_door')) return ['pet_door', tr('Please choose one.')];
    if(!has('drying')) return ['drying', tr('Please choose one.')];
    if(H.drying === 'yes' && blank(H.drying_room)) return ['drying', tr('Please say which room.')];
    if(!has('tariff')) return ['tariff', tr('Please choose one, or &ldquo;Not sure&rdquo;.')];
  }
  if(id === 'heat'){
    if(!asList(H.main_heating).length) return ['main_heating', tr('Please choose any that apply, or &ldquo;Not sure&rdquo;.')];
    if(!H.heating_pattern) return ['heating_pattern', tr('Please choose the one closest to how it&rsquo;s used.')];
    if(!['varies','unsure'].includes(H.heating_times) && !HEAT_TIME_KEYS.every(k => has(k))) return ['htimes', tr('Please give the times for weekdays and weekends, or tap &ldquo;It varies&rdquo; or &ldquo;Not sure&rdquo;.')];
  }
  if(id === 'controls'){
    if(!(Array.isArray(H.controls) && H.controls.length)) return ['controls', tr('Please choose any you have, or &ldquo;None of these&rdquo;.')];
    if(H.setpoint_c === undefined) return ['setpoint', tr('Please set the usual temperature, or tap &ldquo;Not sure&rdquo;.')];
    if(!some('other_heaters')) return ['other_heaters', tr('Please choose any you use, or &ldquo;No, nothing else&rdquo;.')];
    if(picked('other_heaters', 'other') && blank(H.other_heaters_other)) return ['other_heaters', tr('Please say what else you use.')];
    if(!num('control_warmth')) return ['control_warmth', tr('Please choose a number from 1 to 5.')];
  }
  if(id === 'air'){
    if(WINDOW_WAYS.some(w => !has(w.id))) return ['windows', tr('Please answer each row.')];
    if(!some('window_putoff')) return ['window_putoff', tr('Please choose any that apply, or &ldquo;No, nothing&rdquo;.')];
    if(picked('window_putoff', 'other') && blank(H.window_putoff_other)) return ['window_putoff', tr('Please say what else.')];
    if(VENTS.some(w => !has(w.id))) return ['vents', tr('Please answer each row.')];
    if(!num('control_air')) return ['control_air', tr('Please choose a number from 1 to 5.')];
  }
  if(id === 'cool'){
    if(!has('overheat')) return ['overheat', tr('Please choose one.')];
    if(!some('cool_down')) return ['cool_down', tr('Please choose any that apply, or &ldquo;Nothing&rdquo;.')];
    if(picked('cool_down', 'other') && blank(H.cool_down_other)) return ['cool_down', tr('Please say what else.')];
  }
  if(id === 'check' && mode === 'join'){
    if(CONSENT.some(c => !(r.consent || []).includes(c.id))) return ['consent', tr('Please tick every statement to take part.')];
    const mail = (r.contact || '').trim();
    if(!EMAIL_RE.test(mail) || mail.length > 254) return ['r_contact', tr('Please enter your email address, like name@example.com.')];
    if(!/^\d{4}$/.test(r.pin || '')) return ['r_pin', tr('Please choose a 4-digit PIN.')];
    if(weakPin(r.pin)) return ['r_pin', tr('That PIN is easy to guess. Please choose another.')];
    if(r.pin2 !== r.pin) return ['r_pin2', tr('The two PINs are not the same.')];
  }
  return null;
}
function regGo(step){ REG.step = step; saveReg(); render(); }
function regNext(){
  const p = regProblem(REG.step);
  if(p) return fieldError(p[0], p[1]);
  const last = REG_STEPS.length - 1;
  if(S.screen === 'homeedit') return saveHome();
  if(REG.step === last){
    const gap = REG_STEPS.findIndex((s, i) => i < last && regProblem(i));
    if(gap >= 0){ const q = regProblem(gap); REG.edit = true; regGo(gap); return fieldError(q[0], q[1]); }
    return REG.mode === 'join' ? regJoin() : saveProfile();
  }
  if(REG.edit){ REG.edit = false; return regGo(last); }
  regGo(REG.step + 1);
}
function regBack(){
  if(REG.edit){ REG.edit = false; return regGo(REG_STEPS.length - 1); }
  if(REG.step > 0) return regGo(REG.step - 1);
  if(S.screen === 'join'){ saveReg(); go('welcome'); }
  // the profile's first step has nothing before it
}
const busy = (b, on) => { if(!b) return; b.disabled = on; b.classList.toggle('busy', on); };
/* Joining (1.5: no name or email): the database gives the new participant ID, shown on the waiting screen and in a
 * toast so it can be written down. The join token (REG.jid, kept with the draft) makes a second tap after a lost
 * answer sign in to the participant the first one made, rather than make another. */
/* 1.6.0 sent the email to a separate contact list on its own; from 1.6.1 it goes with joining (and My home). This only
 * sends one that a 1.6.0 phone had not sent yet. */
const CONTACT_OUT_KEY = 'switch_contact_out';
function sendContact(mail){ if(!mail || !SWITCH.live) return; LS.set(CONTACT_OUT_KEY, JSON.stringify({ mail, lang: LANG })); quiet(flushContact()); }
async function flushContact(){
  const o = readJSON(CONTACT_OUT_KEY); if(!o || !o.mail){ LS.del(CONTACT_OUT_KEY); return; }
  if(!SWITCH.live || navigator.onLine === false) return;
  await SWITCH.addContact(o.mail, o.lang); LS.del(CONTACT_OUT_KEY);
}
async function regJoin(){
  const b = $('[data-act="reg-next"]'), f = regFields();
  fieldError('join', '');
  busy(b, true);
  try{
    if(!SWITCH.live){
      setIdentity(LOCAL_CODE); finishJoin(f);
      afterIdentity(true); showToast({ title:tr('Welcome to the study!'), sub:tr('Local mode: everything stays on this phone') }); return;
    }
    if(!REG.jid){ REG.jid = (window.crypto && crypto.randomUUID) ? crypto.randomUUID() : 'j' + Date.now().toString(36) + Math.random().toString(36).slice(2); saveReg(); }
    const r = await SWITCH.register(Object.assign({}, f, { pin: REG.pin, lang: LANG, join: REG.jid }));
    if(r.status !== 'ok'){ busy(b, false);
      if(r.status === 'weak_pin') return fieldError('r_pin', pinOutcome(r));
      // the join was made before (its answer was lost) with another PIN than the one typed now
      if(r.status === 'wrong') return fieldError('r_pin', `${tr('This phone has joined already, with a different PIN. Please type the PIN you chose then.')} ${trn(r.tries_left, '{n} try left before a pause.', '{n} tries left before a pause.')}`);
      if(r.status === 'locked') return fieldError('r_pin', pinOutcome(r));
      return fieldError('join', tr('Could not join. Check the connection and try again.')); }
    await signedIn(r);
    languageAfterSignIn(r);
    finishJoin(f);
    afterIdentity(r.approved);
    showToast({ title:tr('Your participant ID is {code}', { code: esc(r.code) }), sub:tr('Please write it down: you need it, with your PIN, to sign in on another phone.'), kind:'info', ms:15000 });
  }catch(e){ busy(b, false); fieldError('join', friendly(e.message, 'Could not join. Check the connection and try again.')); }
}
/* the email only when there is one, so an older copy of the profile on a phone never clears it */
const profileFieldsOf = f => Object.assign({ gender:f.gender, age_band:f.age_band, height_band:f.height_band, weight_band:f.weight_band, sensitivity:f.sensitivity }, f.email ? { email:f.email } : {});
function finishJoin(f){
  if(f){
    LS.set(HOME_KEY, JSON.stringify(f.home));
    const me = Object.assign(meProfile(), profileFieldsOf(f), { code:PARTICIPANT }); LS.set(ME_KEY, JSON.stringify(me));
  }
  LS.del(REG_KEY); REG = regFresh('join');
}
/* the profile wizard's last step, and one section edited from My home: update_my_profile */
async function saveProfileRow(){
  const f = regFields(), fields = profileFieldsOf(f);
  if(!SWITCH.live){ LS.set(HOME_KEY, JSON.stringify(f.home)); LS.set(ME_KEY, JSON.stringify(Object.assign(meProfile(), fields, { code:PARTICIPANT }))); return; }
  const row = await SWITCH.updateMyProfile(fields, f.home);
  if(!cacheProfile(row) && row && row.home){ /* unchanged */ }
  if(!row){ LS.set(HOME_KEY, JSON.stringify(f.home)); LS.set(ME_KEY, JSON.stringify(Object.assign(meProfile(), fields))); }
}
async function saveProfile(){
  const b = $('[data-act="reg-next"]');
  fieldError('join', ''); busy(b, true);
  try{
    await saveProfileRow();
    LS.del(REG_KEY); REG = regFresh('join');
    go('today'); showToast({ title:tr('Thank you!'), sub:tr('Your home profile is saved') });
  }catch(e){ busy(b, false); if(e.notSignedIn) return keyLost(); fieldError('join', friendly(e.message, 'Could not save. Check the connection and try again.')); }
}
async function saveHome(){
  const b = $('[data-act="reg-next"]');
  fieldError('join', ''); busy(b, true);
  try{
    await saveProfileRow();
    S.hist.pop(); S.screen = 'myhome'; render();
    showToast({ title:tr('Saved'), sub:tr('Your home profile is up to date') });
  }catch(e){ busy(b, false); if(e.notSignedIn) return keyLost(); fieldError('join', friendly(e.message, 'Could not save. Check the connection and try again.')); }
}
function minutesLeft(){
  const m = REG_STEPS.slice(REG.step).reduce((s, x) => s + x.min, 0);
  return REG.step === REG_STEPS.length - 1 ? tr('Last step') : m < 1 ? tr('Less than a minute left') : trn(Math.round(m), 'About {n} minute left', 'About {n} minutes left');
}
/* ---- pieces of the wizard ---- */
const regTile = (k, o, on, artHtml, cls='') => `<button class="ptile ${cls} ${on?'on':''}" type="button" role="radio" aria-checked="${on}" aria-label="${o.n.replace(/<[^>]+>/g,'')}${o.h ? ', ' + o.h : ''}" data-act="reg-pick" data-k="${k}" data-v="${o.id}">${artHtml ? `<span class="pt-art">${artHtml}</span>` : ''}<span class="pt-t"><b>${o.n}</b>${o.h?`<small>${o.h}</small>`:''}</span><span class="tick">${ic('check')}</span></button>`;
const regMulti = (k, o, on, artHtml, cls='') => `<button class="ptile ${cls} ${on?'on':''}" type="button" aria-pressed="${on}" data-act="reg-toggle" data-k="${k}" data-v="${o.id}">${artHtml ? `<span class="pt-art">${artHtml}</span>` : ''}<span class="pt-t"><b>${o.n}</b>${o.h?`<small>${o.h}</small>`:''}</span><span class="tick">${ic('check')}</span></button>`;
/* 1.5: a five-point scale, 1 to 5 with its words (the control questions); the value is kept as a number */
const scale5 = k => { const v = REG.home[k.slice(5)];
  return `<div class="gq-opts scale5" role="radiogroup" style="--n:5">${CONTROL5.map(o => `<button type="button" role="radio" aria-checked="${v === o.id}" class="${v === o.id ? 'on' : ''}" data-act="reg-pick" data-k="${k}" data-v="${o.id}"><b>${o.id}</b><small>${o.n}</small></button>`).join('')}</div>`; };
const groupErr = id => `<p class="err" id="err-${id}" hidden></p>`;
/* one question of the wizard; howTo: a short "How to tell" note that opens under the question (and stays open
 * while answers are tapped: HOWTO_OPEN remembers it across redraws) */
const HOWTO_OPEN = new Set();
document.addEventListener('toggle', e => { const d = e.target; if(d && d.dataset && d.dataset.howto){ if(d.open) HOWTO_OPEN.add(d.dataset.howto); else HOWTO_OPEN.delete(d.dataset.howto); } }, true);
/* title, hint and howTo are the English texts (translated here) */
const fieldBlock = (id, title, hint, body, howTo) => `<div class="field rq" id="f-${id}" role="group" aria-labelledby="lab-${id}"><div class="rq-head"><b id="lab-${id}">${tr(title)}</b>${hint ? `<p class="note">${tr(hint)}</p>` : ''}${howTo ? `<details class="howto" data-howto="${id}"${HOWTO_OPEN.has(id) ? ' open' : ''}><summary>${ic('help')}${tr('How to tell')}</summary><p>${tr(howTo)}</p></details>` : ''}</div>${body}${groupErr(id)}</div>`;
const tiles = (cols, inner, label, multi) => `<div class="ptiles c${cols}" ${multi ? 'role="group"' : 'role="radiogroup"'} aria-label="${tr(label)}">${inner}</div>`;
const pick1 = (k, list, artFn, cols, label, cls='') => { const v = k.startsWith('home.') ? REG.home[k.slice(5)] : REG[k]; return tiles(cols, list.filter(o => !o.old).map(o => regTile(k, o, v === o.id, artFn ? artFn(o) : '', cls)).join(''), label); };
const pickN = (k, list, artFn, cols, label, cls='') => { const v = REG.home[k.slice(5)] || []; return tiles(cols, list.filter(o => !o.old).map(o => regMulti(k, o, v.includes(o.id), artFn ? artFn(o) : '', cls)).join(''), label, true); };
/* A count of the home profile. Until it is tapped it shows "–" and stays out of the profile (not answered). A
 * button at its limit stays focusable (aria-disabled, not disabled), so focus is not lost when it is redrawn. */
const STEP_LIMITS = { adults:[1,8], children:[0,8], pets:[0,8] };
function stepper(k, val, min, max, aria){
  const set = typeof val === 'number', off = on => on ? 'aria-disabled="true"' : '';
  const shown = set ? (val >= max ? max + '+' : val) : `<span class="unset" aria-hidden="true">&ndash;</span><span class="sr">${tr('Not answered')}</span>`;
  return `<div class="stepper" role="group" aria-label="${tr(aria)}"><button class="pm" data-act="reg-step" data-k="${k}" data-d="-1" aria-label="${tr('Fewer ' + aria.toLowerCase())}" ${off(set && val <= min)}>${ic('minus')}</button><output aria-live="polite">${shown}</output><button class="pm" data-act="reg-step" data-k="${k}" data-d="1" aria-label="${tr('More ' + aria.toLowerCase())}" ${off(set && val >= max)}>${ic('plus')}</button></div>`;
}
const firstStep = (key, d) => { const [mn] = STEP_LIMITS[key]; return d < 0 ? mn : Math.max(mn, 1); };
/* the usual thermostat setting: a dial 10-28 °C in halves (the value is kept in °C), or "Not sure" */
const DIAL = { min:10, max:28, step:0.5 }, DIAL_DEFAULT = 20;
function dialHtml(k, en){
  const v = REG.home[k], set = typeof v === 'number', unsure = v === null, title = tr(en);
  return `<div class="dial-card${set ? '' : ' unset'}"><div class="dial" id="dial-${k}" data-k="${k}" role="slider" tabindex="0" aria-label="${title}" aria-valuemin="${DIAL.min}" aria-valuemax="${DIAL.max}" ${set ? `aria-valuenow="${v}" aria-valuetext="${tr('{v} degrees Celsius', { v })}"` : `aria-valuetext="${tr('Not set')}"`}>
      <svg viewBox="0 0 150 140" aria-hidden="true" focusable="false"><path class="dial-track" d=""/><path class="dial-fill" d=""/><circle class="dial-knob" r="11"/>
        <text class="dial-num" x="75" y="78" text-anchor="middle"></text><text class="dial-unit" x="75" y="98" text-anchor="middle"></text>
        <text class="dial-end" x="34" y="136" text-anchor="middle">${DIAL.min}</text><text class="dial-end" x="116" y="136" text-anchor="middle">${DIAL.max}</text></svg></div>
    <div class="dial-side"><b>${title}</b><span class="note dial-hint">${tr(set ? 'Drag the dial or use &minus; and +' : unsure ? 'Marked as not sure' : 'Tap &minus; or + to set it')}</span><span class="note dial-f" id="dialf-${k}" aria-hidden="true"></span>
      <span class="dial-pm"><button class="pm" data-act="reg-dial" data-k="${k}" data-d="-1" aria-label="${tr('Lower')}">${ic('minus')}</button><button class="pm" data-act="reg-dial" data-k="${k}" data-d="1" aria-label="${tr('Higher')}">${ic('plus')}</button></span>
      <button class="chip ${unsure ? 'on' : ''}" aria-pressed="${unsure}" data-act="reg-unsure" data-k="${k}">${ic('check')}${tr('Not sure / no thermostat')}</button></div></div>`;
}
const DIAL_A0 = 135, DIAL_SWEEP = 270, DIAL_R = 54, DCX = 75, DCY = 72;
const dialPt = a => [DCX + DIAL_R * Math.cos(a * Math.PI / 180), DCY + DIAL_R * Math.sin(a * Math.PI / 180)];
const arc = (a0, a1) => { const [x0, y0] = dialPt(a0), [x1, y1] = dialPt(a1); return `M${x0.toFixed(2)} ${y0.toFixed(2)}A${DIAL_R} ${DIAL_R} 0 ${a1 - a0 > 180 ? 1 : 0} 1 ${x1.toFixed(2)} ${y1.toFixed(2)}`; };
function paintDial(el){
  const k = el.dataset.k, v = REG.home[k], set = typeof v === 'number';
  const shown = set ? Math.max(DIAL.min, Math.min(DIAL.max, v)) : (DIAL.min + DIAL.max) / 2;
  const t = (shown - DIAL.min) / (DIAL.max - DIAL.min), a = DIAL_A0 + DIAL_SWEEP * t;
  el.querySelector('.dial-track').setAttribute('d', arc(DIAL_A0, DIAL_A0 + DIAL_SWEEP));
  el.querySelector('.dial-fill').setAttribute('d', set && t > 0.001 ? arc(DIAL_A0, a) : '');
  const [kx, ky] = dialPt(a), knob = el.querySelector('.dial-knob'); knob.setAttribute('cx', kx.toFixed(2)); knob.setAttribute('cy', ky.toFixed(2));
  el.querySelector('.dial-num').textContent = set ? shown.toFixed(1) + '°' : '–';
  const fEl = $('#dialf-' + k); if(fEl) fEl.textContent = set ? '= ' + Math.round(shown * 9 / 5 + 32) + ' °F' : '';   // 1.3: °F beside it
  el.querySelector('.dial-unit').textContent = tr(set ? 'SET TO' : (v === null ? 'NOT SURE' : 'NOT SET'));
  if(set){ el.setAttribute('aria-valuenow', String(shown)); el.setAttribute('aria-valuetext', tr('{v} degrees Celsius', { v: shown })); }
  else { el.removeAttribute('aria-valuenow'); el.setAttribute('aria-valuetext', tr(v === null ? 'Not sure' : 'Not set')); }
  el.closest('.dial-card').classList.toggle('unset', !set);
}
function setDial(k, shown){
  shown = Math.max(DIAL.min, Math.min(DIAL.max, Math.round(shown / DIAL.step) * DIAL.step));
  REG.home[k] = shown; saveReg();
  const el = $('#dial-' + k); if(el) paintDial(el);
  const chip = $(`[data-act="reg-unsure"][data-k="${k}"]`); if(chip){ chip.setAttribute('aria-pressed', 'false'); chip.classList.remove('on'); }
  const hint = el && el.closest('.dial-card').querySelector('.dial-hint'); if(hint) hint.textContent = tr('Drag the dial or use − and +');
  const f = $('#f-setpoint'); if(f && f.classList.contains('bad')) fieldError('setpoint', '');
}
function stepDial(k, d){ const v = REG.home[k]; if(typeof v !== 'number') return setDial(k, DIAL_DEFAULT); setDial(k, v + d * DIAL.step); }
function dialFromPointer(el, e, start){
  const r = el.querySelector('svg').getBoundingClientRect(), sx = r.width / 150, sy = r.height / 140;
  const dx = (e.clientX - r.left) / sx - DCX, dy = (e.clientY - r.top) / sy - DCY;
  if(start){ const d = Math.hypot(dx, dy); if(d < DIAL_R - 22 || d > DIAL_R + 24) return false; }   // only a press on the ring itself
  let a = Math.atan2(dy, dx) * 180 / Math.PI; if(a < 0) a += 360;
  let rel = (a - DIAL_A0 + 360) % 360; if(rel > DIAL_SWEEP) rel = rel > DIAL_SWEEP + 45 ? 0 : DIAL_SWEEP;
  setDial(el.dataset.k, DIAL.min + (DIAL.max - DIAL.min) * rel / DIAL_SWEEP);
  return true;
}
/* A compass of eight directions for one direction question (k: bedroom_facing or bedroom_side), the optional
 * degrees read from the phone's own compass app (which also picks the direction) and "Not sure". No sensor. */
const dir8 = h => FACING[Math.round((((h % 360) + 360) % 360) / 45) % 8];
function compass(k, en){
  const v = REG.home[k], deg = REG.home[k + '_deg'], title = tr(en);
  const ringHtml = `<div class="compass" role="radiogroup" aria-label="${title}">${art('compass', 'cmp-art')}` +
    FACING.map((f, i) => { const a = (i * 45 - 90) * Math.PI / 180, x = 50 + 39 * Math.cos(a), y = 50 + 39 * Math.sin(a);
      return `<button class="cmp-pt ${v===f.id?'on':''}" style="left:${x.toFixed(2)}%;top:${y.toFixed(2)}%" role="radio" aria-checked="${v===f.id}" aria-label="${f.n}" data-act="reg-pick" data-k="home.${k}" data-v="${f.id}">${f.id}</button>`; }).join('') + `</div>`;
  const degIn = `<div class="deg-row"><label for="deg-${k}">${tr('The number on the compass <span class="opt">(optional)</span>')}</label><span class="deg-in"><input class="in" id="deg-${k}" data-deg="${k}" inputmode="numeric" maxlength="3" placeholder="${tr('e.g. 225')}" value="${typeof deg === 'number' ? deg : ''}" aria-describedby="degw-${k}"><span aria-hidden="true">°</span></span><span class="deg-word" id="degw-${k}" aria-live="polite">${typeof deg === 'number' ? '= ' + dir8(deg).n : ''}</span></div>`;
  return ringHtml + degIn + `<div class="cmp-actions"><button class="chip ${v==='unsure'?'on':''}" aria-pressed="${v==='unsure'}" data-act="reg-pick" data-k="home.${k}" data-v="unsure">${ic('help')}${tr('Not sure')}</button></div>`;
}
/* A picture of a phone's compass app, read the way participants should read theirs: the top of the phone points
 * south-west, so the big reading at the bottom says 225° SW. Drawn, not a screenshot. */
function compassPic(){
  const H = 225;
  const ticks = Array.from({length:72}, (_, i) => { const a = i * 5 * Math.PI / 180, r1 = i % 6 === 0 ? 33 : 37; return `<path d="M${(60 + r1 * Math.sin(a)).toFixed(1)} ${(52 - r1 * Math.cos(a)).toFixed(1)}L${(60 + 41 * Math.sin(a)).toFixed(1)} ${(52 - 41 * Math.cos(a)).toFixed(1)}"/>`; }).join('');
  const L = (t, d, cls) => { const a = (d - H) * Math.PI / 180; return `<text x="${(60 + 25 * Math.sin(a)).toFixed(1)}" y="${(52 - 25 * Math.cos(a) + 4).toFixed(1)}" text-anchor="middle"${cls ? ` class="${cls}"` : ''}>${t}</text>`; };
  const na = (360 - H) * Math.PI / 180;
  return `<svg class="cpic" viewBox="0 0 120 132" aria-hidden="true" focusable="false"><rect width="120" height="132" rx="14" class="cpic-bg"/>
    <g class="cpic-ticks" transform="rotate(-${H} 60 52)">${ticks}</g><path d="M60 6v14" class="cpic-head"/>
    ${L('N', 0)}${L('E', 90)}${L('S', 180)}${L('W', 270)}<circle cx="${(60 + 44 * Math.sin(na)).toFixed(1)}" cy="${(52 - 44 * Math.cos(na)).toFixed(1)}" r="3" class="cpic-red"/>
    <text x="60" y="117" text-anchor="middle" class="cpic-read">225° SW</text></svg>`;
}
const directionHelp = () => `<section class="dir-help" aria-labelledby="dirH">
  <b class="dir-h" id="dirH">${ic('compass')}${tr('Use your phone&rsquo;s compass')}</b>
  <div class="dir-os"><div><span class="dh">iPhone</span><p>${tr('Swipe down on the Home Screen, type <b>Compass</b> and open the app.')}</p></div>
    <div><span class="dh">Android</span><p>${tr('Open the <b>Google</b> app and search <b>compass</b>: a live compass shows at the top. Some phones also have a <b>Compass</b> app.')}</p></div></div>
  <div class="dir-read">${compassPic()}<div><span class="dh">${tr('How to read it')}</span><ol class="steps"><li><div>${tr('Hold the phone flat, screen up, with its top edge pointing the way the question asks.')}</div></li><li><div>${tr('Read the big number and letters at the bottom. In this picture, <b>225° SW</b> means the phone points <b>south-west</b>.')}</div></li><li><div>${tr('Tap the same letters on the circle below, or type the number.')}</div></li></ol></div></div>
  <p class="note">${tr('N = north, E = east, S = south, W = west; NE, SE, SW and NW are in between.')}</p></section>`;
function people(){
  const h = REG.home, fig = (icon, n, cls) => Array.from({length: Math.min(n, 6)}, () => `<span class="pfig ${cls}">${pic(icon)}</span>`).join('') + (n > 6 ? `<span class="pfig-more">+${n-6}</span>` : '');
  return `<div class="household" aria-hidden="true">${fig('user', h.adults||0, 'adult')}${fig('child', h.children||0, 'child')}${fig('paw', h.pets||0, 'pet')}</div>`;
}
/* the height and weight inputs, each with its units switch */
function unitSwitch(kind, cur, a, b){
  const btn = (v, t) => `<button type="button" class="${cur===v?'on':''}" aria-pressed="${cur===v}" data-act="reg-unit" data-k="${kind}" data-v="${v}">${t}</button>`;
  return `<span class="seg-sm" role="group" aria-label="${tr('Units')}">${btn(a[0], a[1])}${btn(b[0], b[1])}</span>`;
}
const REGS = {
  you: () => {
    const r = REG;
    /* 1.6: age, height and weight as ranges to choose from (each with "Prefer not to say"), never the exact numbers */
    const val = key => key.startsWith('home.') ? (r.home || {})[key.slice(5)] : r[key];   // 1.6.2: a home-profile answer too
    const sel = (id, key, lab, list) => `<div class="field" id="f-${id}"><label for="${id}">${tr(lab)}</label><select class="in" id="${id}" data-reg="${key}" aria-describedby="err-${id}"><option value="">${tr('Choose')}</option>${list.filter(o => !o.old || o.id === val(key)).map(o => `<option value="${o.id}"${val(key) === o.id ? ' selected' : ''}>${o.n}</option>`).join('')}</select><p class="err" id="err-${id}" hidden></p></div>`;
    const mail = r.mode === 'join' ? '' : `<div class="field" id="f-r_contact"><label for="r_contact">${tr('Email')}</label><input class="in" id="r_contact" data-reg="contact" type="email" inputmode="email" autocomplete="email" autocapitalize="off" spellcheck="false" maxlength="254" value="${esc(r.contact || '')}" aria-describedby="err-r_contact"><p class="err" id="err-r_contact" hidden></p></div>`;
    return `<div class="form" id="regForm">
      ${mail}
      <div class="row2">${sel('r_gender', 'gender', 'Sex', GENDERS)}${sel('r_genderid', 'home.gender_identity', 'Gender', GENDER_IDS)}</div>
      ${sel('r_age', 'age_band', 'Age', AGE_BANDS)}
      ${sel('r_height', 'height_band', 'Height', HEIGHT_BANDS)}
      ${sel('r_weight', 'weight_band', 'Weight', WEIGHT_BANDS)}
      ${fieldBlock('feel_cold', 'Compared with most people, how easily do you feel cold?', '', pick1('home.feel_cold', FEEL, o => art('feel_cold:' + o.id), 3, 'How easily you feel cold', 'sm'))}
      ${fieldBlock('feel_warm', 'Compared with most people, how easily do you feel too warm?', '', pick1('home.feel_warm', FEEL, o => art('feel_warm:' + o.id), 3, 'How easily you feel too warm', 'sm'))}
      <p class="note">${tr('Used only to understand comfort differences between people. Everything you tell the study is stored under a participant ID, which you get when you join, never with your name.')}</p>
    </div>`;
  },
  area: () => {
    const h = REG.home;
    return `<div class="form">
      <div class="field" id="f-r_pc"><label for="r_pc">${tr('The first half of your postcode')}</label><input class="in pcode" id="r_pc" data-reg="home.postcode_area" value="${esc(h.postcode_area||'')}" autocapitalize="characters" autocomplete="off" spellcheck="false" maxlength="5" placeholder="${tr('e.g. SA1')}" aria-describedby="hint-pc err-r_pc"><p class="note" id="hint-pc">${ic('cloud','inl')} ${tr('Only the first half (like SA2 or CF10), never the full postcode: it matches your check-ins to the local weather.')}</p><p class="err" id="err-r_pc" hidden></p></div>
      ${fieldBlock('main_road', 'Is your home on or near a main road?', '', pick1('home.main_road', MAIN_ROAD, o => art('road:' + o.id), 2, 'Main road'))}
      ${fieldBlock('home_type', 'What type of home do you live in?', 'Pick the closest match.', pick1('home.home_type', HOME_TYPES, o => art('home_type:' + o.id), 3, 'Home type') + (h.home_type === 'other' ? noteIn('home_type_other', 'What type of home?') : ''))}
      ${h.home_type === 'flat' ? fieldBlock('flat_position', 'Which floor is your flat on?', 'The floor you live on. A maisonette: its lowest floor.', pick1('home.flat_position', FLAT_POS, o => art('flat_position:' + o.id), 4, 'Which floor', 'sm')) : ''}
    </div>`;
  },
  size: () => {
    const h = REG.home, v = h.floor_area_m2, ft = REG.au === 'ft2';
    const shown = !blank(REG.areaTxt) ? REG.areaTxt : typeof v === 'number' ? String(ft ? Math.round(v / SQFT) : v) : '';
    return `<div class="form">
      ${fieldBlock('year', 'Roughly when was your home built?', 'A good guess is fine.', pick1('home.year_built', YEAR_BUILT, o => art('year_built:' + o.id), 3, 'Year built'))}
      ${fieldBlock('floors', 'How many floors does your home have?', h.home_type === 'flat' ? 'Inside your flat, not the whole building.' : 'Count a loft or cellar only if it is lived in.', pick1('home.floors', FLOORS, o => art('floors:' + o.id), 3, 'Floors', 'sm'))}
      ${fieldBlock('bedrooms', 'How many bedrooms does your home have?', '', `<div class="numrow" role="radiogroup" aria-label="${tr('Bedrooms')}">${BEDROOMS.filter(o => !o.old).map(o => `<button class="num-b ${h.bedrooms===o.id?'on':''}" role="radio" aria-checked="${h.bedrooms===o.id}" data-act="reg-pick" data-k="home.bedrooms" data-v="${o.id}">${o.n}</button>`).join('')}</div>`)}
      ${fieldBlock('area', 'What is the total floor area of your home?', 'Your Energy Performance Certificate (EPC) shows it as &ldquo;Total floor area&rdquo;.', `<div class="area-row"><span class="in-sfx"><input class="in" id="r_area" data-area="1" inputmode="decimal" maxlength="5" placeholder="${tr(ft ? 'e.g. 900' : 'e.g. 85')}" value="${esc(shown)}" aria-label="${tr(ft ? 'Floor area in square feet' : 'Floor area in square metres')}"><span aria-hidden="true">${ft ? 'ft²' : 'm²'}</span></span>${unitSwitch('a', REG.au, ['m2','m²'], ['ft2','sq ft'])}<button class="chip ${v === null ? 'on' : ''}" aria-pressed="${v === null}" data-act="reg-unsure" data-k="floor_area_m2">${ic('check')}${tr('Not sure')}</button></div>`)}
      ${fieldBlock('epc', 'What is its energy rating (EPC)?', 'The letter on the Energy Performance Certificate, from A (best) to G. You can look it up on GOV.UK: &ldquo;Find an energy certificate&rdquo;.', `<div class="ptiles c4" role="radiogroup" aria-label="${tr('EPC rating')}">${EPC.map(o => regTile('home.epc', o, h.epc === o.id, o.id === 'unsure' ? '' : epcArt(o.id), o.id === 'unsure' ? 'sm txt span2' : 'sm epc')).join('')}</div>`)}
    </div>`;
  },
  people: () => {
    const h = REG.home;
    const row = (k, icon, lab, hint) => `<div class="stepper-row"><span class="sr-ic">${ic(icon)}</span><span class="sr-t"><b>${tr(lab)}</b>${hint ? `<span class="note">${tr(hint)}</span>` : ''}</span>${stepper('home.'+k, h[k], STEP_LIMITS[k][0], STEP_LIMITS[k][1], lab)}</div>`;
    return `<div class="form">
      ${fieldBlock('people', 'How many people usually live in your home, including you?', '', `<div class="rows-card">${people()}${row('adults', 'user', 'Adults', '18 and over')}${row('children', 'child', 'Children', 'Under 18. Tap &minus; for none')}${row('pets', 'paw', 'Pets', 'Living indoors. Tap &minus; for none')}</div>`)}
      ${fieldBlock('bedroom_share', 'How many other people usually sleep in the same bedroom as you?', '', pick1('home.bedroom_share', BED_SHARE, o => art('share:' + o.id), 4, 'Bedroom shared with', 'sm'))}
      ${fieldBlock('changes', 'Do you expect any changes at home during the study (the next 4 weeks)?', 'For example, someone moving in or out, time away, visitors staying or building work.', pick1('home.changes', YES_NO, o => art('changes:' + o.id), 2, 'Changes during the study') + (h.changes === 'yes' ? noteIn('changes_note', 'What will change?') : ''))}
      ${h.pets > 0 ? fieldBlock('pet_door', 'Do you regularly open an outside door for your pets, for example for toilet breaks?', '', pick1('home.pet_door', YES_NO, o => art('pet_door:' + o.id), 2, 'Outside door for pets')) : ''}
      ${fieldBlock('drying', 'Do you dry clothes indoors?', '', pick1('home.drying', YES_NO, o => art('drying:' + o.id), 2, 'Drying clothes indoors') + (h.drying === 'yes' ? noteIn('drying_room', 'Which room?') : ''))}
      ${fieldBlock('tariff', 'What kind of energy tariff do you have?', '', pick1('home.tariff', TARIFF, o => art(o.art), 2, 'Energy tariff'))}
    </div>`;
  },
  heat: () => {
    const h = REG.home;
    const t = (k, lab) => `<input class="in" type="time" id="r_${k}" data-reg="home.${k}" value="${esc(h[k] || '')}" aria-label="${tr(lab)}">`;
    const chip = (v, en) => `<button class="chip ${h.heating_times === v ? 'on' : ''}" aria-pressed="${h.heating_times === v}" data-act="reg-pick" data-k="home.heating_times" data-v="${v}">${ic('check')}${tr(en)}</button>`;
    return `<div class="form">
      ${fieldBlock('main_heating', 'How is your home heated?', 'Tap every kind of heating you have.', pickN('home.main_heating', MAIN_HEATING, o => art('heat:' + o.id), 2, 'Heating'))}
      ${fieldBlock('heating_pattern', 'How do you usually use your heating in winter?', '', pick1('home.heating_pattern', HEAT_PATTERN, o => artx('pattern:' + o.id, o.ic), 1, 'How the heating is used', 'line'))}
      ${fieldBlock('htimes', 'At what times does your heating usually come on?', 'The usual times, from when it comes on to when it goes off.', `<div class="htimes"><b>${tr('Weekdays')}</b>${t('heating_wd_start', 'Weekdays, from')}<span>${tr('to')}</span>${t('heating_wd_end', 'Weekdays, to')}<b>${tr('Weekends')}</b>${t('heating_we_start', 'Weekends, from')}<span>${tr('to')}</span>${t('heating_we_end', 'Weekends, to')}</div><div class="cmp-actions">${chip('varies', 'It varies')}${chip('unsure', 'Not sure')}</div>`)}
    </div>`;
  },
  controls: () => `<div class="form">
      ${fieldBlock('controls', 'Which heating controls do you have?', 'Tap all that you have.', pickN('home.controls', CONTROLS, o => art('controls:' + o.id), 3, 'Heating controls'))}
      ${fieldBlock('setpoint', 'When someone is at home, what temperature is your thermostat usually set to?', '', dialHtml('setpoint_c', 'Usual setting'))}
      ${fieldBlock('control_warmth', 'How much control do you feel you have over how warm or cool your home is?', '', scale5('home.control_warmth'))}
      ${fieldBlock('other_heaters', 'Do you use anything else to keep warm?', 'Tap all that you use.', pickN('home.other_heaters', OTHER_HEATERS, o => art('other:' + o.id), 3, 'Other ways to keep warm') + ((REG.home.other_heaters || []).includes('other') ? noteIn('other_heaters_other', 'What else do you use?') : ''))}
    </div>`,
  /* These matter a lot for the study: large pictures (two to a row), and a "How to tell" note under each question. */
  fabric: () => `<div class="form">
      ${fieldBlock('wall_insulation', 'Are your outside walls insulated?', 'Tap all that apply. A good guess is fine.', pickN('home.wall_insulation', WALL_INS, o => art('wall:' + o.id), 2, 'Wall insulation', 'lg'),
        'Look at the outside brickwork. If every brick shows its long side, the walls are probably cavity walls (most homes built after about 1930). If some bricks show their short ends, they are probably solid walls. A regular pattern of small filled holes in the mortar means the cavity has been filled.')}
      ${fieldBlock('glazing', 'What kind of windows does your home have?', '', pick1('home.glazing', GLAZING, o => art('glazing:' + o.id), 2, 'Glazing', 'lg') + noteIn('glazing_notes', 'Notes (optional)', 'e.g. single glazing in the bathroom'),
        'Look at the edge of the glass: two sheets with a gap between them is double glazing, three is triple.')}
    </div>`,
  bedroom: () => `<div class="form">
      ${directionHelp()}
      ${fieldBlock('bedroom_facing', 'Which direction does your bedroom window face?', 'Stand at the bedroom window with your back to the room and point the top of your phone out of the window. More than one window? Use the biggest.', compass('bedroom_facing', 'Which way the bedroom window faces'))}
      ${fieldBlock('bedroom_side', 'Which side of your home is your bedroom on?', 'Stand in the middle of your home and point the top of your phone towards your bedroom.', compass('bedroom_side', 'Which side of the home the bedroom is on'))}
    </div>`,
  /* 1.3: windows and fresh air, asked a row at a time */
  air: () => {
    const h = REG.home;
    const grid = (rows, opts, label) => `<div class="gq" role="group" aria-label="${tr(label)}">${rows.map(w => `<div class="gq-row ${h[w.id] ? 'done' : ''}"><div class="gq-h">${art(w.art)}<span><b>${w.n}</b>${w.h ? `<small>${w.h}</small>` : ''}</span></div>` +
      `<div class="gq-opts" role="radiogroup" aria-label="${w.n.replace(/<[^>]+>/g, '')}" style="--n:${opts.length}">${opts.map(o => `<button type="button" role="radio" aria-checked="${h[w.id] === o.id}" class="${h[w.id] === o.id ? 'on' : ''}" data-act="reg-pick" data-k="home.${w.id}" data-v="${o.id}">${o.n}</button>`).join('')}</div></div>`).join('')}</div>`;
    return `<div class="form">
      ${fieldBlock('windows', 'In winter, how often do you open a window in each of these ways?', 'Opening a window for a few minutes to let fresh air in is very different from leaving it open for a long time, so please answer each row.', grid(WINDOW_WAYS, FREQ, 'How often windows are opened'))}
      ${fieldBlock('window_putoff', 'Does anything put you off opening your windows?', 'Tap all that apply.', pickN('home.window_putoff', PUT_OFF, o => art('putoff:' + o.id), 2, 'What puts you off opening windows') + ((h.window_putoff || []).includes('other') ? noteIn('window_putoff_other', 'What else?') : ''))}
      ${fieldBlock('vents', 'Which of these does your home have, and do you use them?', 'For window vents, &ldquo;use&rdquo; means keeping them open.', grid(VENTS, VENT_USE, 'Fans and vents'))}
      ${fieldBlock('control_air', 'How much control do you feel you have over the fresh air and air quality in your home?', '', scale5('home.control_air'))}
    </div>`;
  },
  cool: () => {
    const h = REG.home;
    return `<div class="form">
      ${fieldBlock('overheat', 'Does your home get uncomfortably warm?', '', pick1('home.overheat', FREQ, o => art('overheat:' + o.id), 3, 'How often the home gets too warm', 'sm'))}
      ${fieldBlock('cool_down', 'What do you do to cool down when your home is too warm?', 'Tap all that apply.', pickN('home.cool_down', COOL_DOWN, o => art('cool:' + o.id), 2, 'How you cool down') + ((h.cool_down || []).includes('other') ? noteIn('cool_down_other', 'What else?') : ''))}
    </div>`;
  },
  check: () => {
    const join = REG.mode === 'join', c = REG.consent || [];
    const consent = fieldBlock('consent', 'Consent', 'Please read the participant information sheet on the study page and tick each statement you agree with.',
      `<div class="consent" role="group" aria-label="${tr('Consent')}">${CONSENT.map(o => { const on = c.includes(o.id); return `<button type="button" class="${on ? 'on' : ''}" aria-pressed="${on}" data-act="reg-consent" data-v="${o.id}"><span class="box" aria-hidden="true">${on ? ic('check') : ''}</span><span>${o.n}</span></button>`; }).join('')}</div>` +
      `<p class="note"><a href="${studyHref()}" target="_blank" rel="noopener">${tr('Read the participant information on the study page')}</a></p>`);
    /* 1.6: the email, right before joining (1.6.1: kept with the participant, used only to contact them about the study) */
    const contact = `<section class="pin-card contact-card" id="contact-card" aria-labelledby="ctH"><div class="pin-top">${ic('mail')}<div><b id="ctH">${tr('Your email address')}</b><p class="note">${tr('The research team uses it only to contact you about the study and to share the results with you. It is never part of the analysis and is never shared.')}</p></div></div>
        <div class="field" id="f-r_contact"><label for="r_contact">${tr('Email')}</label><input class="in" id="r_contact" data-reg="contact" type="email" inputmode="email" autocomplete="email" autocapitalize="off" spellcheck="false" maxlength="254" value="${esc(REG.contact || '')}" aria-describedby="err-r_contact"><p class="err" id="err-r_contact" hidden></p></div></section>`;
    return `<div class="form">${homeGlance(REG, REG.home, 'reg-edit')}
      ${join ? consent + contact + `<section class="pin-card" aria-labelledby="pinH"><div class="pin-top">${ic('key')}<div><b id="pinH">${tr('Choose a 4-digit PIN')}</b><p class="note">${tr('When you join, you get a 4-digit participant ID. With that ID, this PIN lets you sign in on another phone or tablet and see all your check-ins there. Please don&rsquo;t use your bank card PIN.')}</p></div></div>
        <div class="row2">
          <div class="field" id="f-r_pin"><label for="r_pin">${tr('PIN')}</label><input class="in pin" id="r_pin" data-reg="pin" type="password" inputmode="numeric" pattern="[0-9]*" maxlength="4" autocomplete="new-password" value="${esc(REG.pin || '')}" aria-describedby="err-r_pin"><p class="err" id="err-r_pin" hidden></p></div>
          <div class="field" id="f-r_pin2"><label for="r_pin2">${tr('Type it again')}</label><input class="in pin" id="r_pin2" data-reg="pin2" type="password" inputmode="numeric" pattern="[0-9]*" maxlength="4" autocomplete="new-password" value="${esc(REG.pin2 || '')}" aria-describedby="err-r_pin2"><p class="err" id="err-r_pin2" hidden></p></div>
        </div></section>` : ''}</div>`;
  }
};
/* a short typed answer that goes with a choice ("Something else", "Yes: which room"), at most 120 characters */
const noteIn = (k, lab, ph) => `<div class="field note-in"><label for="r_${k}">${tr(lab)}</label><input class="in" id="r_${k}" data-reg="home.${k}" maxlength="120" value="${esc(REG.home[k] || '')}"${ph ? ` placeholder="${tr(ph)}"` : ''}></div>`;
const REG_TITLES = {
  you: ['Tell us about you', 'These questions help us understand why people in the same room can feel warmer or cooler than each other.'],
  area: ['Your area and your home', 'These questions describe your home, so we can understand how it warms up, keeps heat in and cools down.'],
  size: ['How old and how big is it?', ''],
  fabric: ['Walls and windows', 'A good guess is fine for all of these.'],
  bedroom: ['Your bedroom', 'The directions matter a lot for the study, so take a moment to get them right.'],
  people: ['About your household', 'These questions tell us who shares your home, because the number of people in a home affects how warm it feels and whose comfort the heating needs to suit.'],
  heat: ['How do you heat your home?', 'These questions tell us what heating you have and how you use it, so we can understand how your home is kept warm day to day.'],
  controls: ['Your heating controls', ''],
  air: ['Windows and fresh air', 'How you let fresh air in, and what stops you.'],
  cool: ['How you keep cool', 'These questions tell us whether your home gets too warm and how you cool down, because being comfortable means not being too hot as well as not too cold.'],
  check: ['Check and finish', 'Check everything, tick the consent statements, choose your PIN, then join. Tap Edit to change a section.']
};
function regScreen(){
  const st = REG_STEPS[REG.step], last = REG.step === REG_STEPS.length - 1, s = S.screen;
  let [title, sub] = REG_TITLES[st.id];
  if(st.id === 'check' && REG.mode !== 'join') sub = 'Check everything, then save. Tap Edit to change a section.';
  if(s === 'profile' && REG.step === 0) [title, sub] = ['Tell us about your home', '{app} 1.0 asks a few questions about you and your home, once. Some answers are filled in from before: check them, and answer the rest.'];
  title = tr(title); sub = sub ? tr(sub, { app: APP }) : '';
  const track = s === 'homeedit' ? '' : `<ol class="reg-track" aria-label="${tr('Progress')}">` + REG_STEPS.map((x, i) =>
    `<li class="${i < REG.step ? 'ok' : ''}${i === REG.step ? ' cur' : ''}"${i === REG.step ? ' aria-current="step"' : ''}>${ic(i < REG.step ? 'check' : x.ic)}<span class="sr">${i < REG.step ? tr('{t}, done', { t: x.t }) : i === REG.step ? tr('{t}, current step', { t: x.t }) : x.t}</span></li>`).join('') + `</ol>`;
  const btn = s === 'homeedit' ? `${tr('Save')} ${ic('check')}` : last ? (REG.mode === 'join' ? `${tr('Join the study')} ${ic('check')}` : `${tr('Save my profile')} ${ic('check')}`) : REG.edit ? `${tr('Save and go back')} ${ic('chev')}` : `${tr('Continue')} ${ic('chev')}`;
  return track + qhead(s === 'homeedit' ? tr('Edit &middot; {t}', { t: st.t }) : tr('Step {n} of {m} &middot; {t}', { n: REG.step+1, m: REG_STEPS.length, t: st.t }), title, sub) +
    `<div class="reg-body">${REGS[st.id]()}</div>` +
    `<div class="actions reg-foot"><div class="field" id="f-join"><p class="err" id="err-join" role="alert" hidden></p></div><button class="btn primary" data-act="reg-next">${btn}</button>${s === 'homeedit' ? '' : `<p class="note center">${minutesLeft()}</p>`}</div>`;
}
function regSet(k, v){ if(k.startsWith('home.')) REG.home[k.slice(5)] = v; else REG[k] = v; }

/* ---------- the bottom sheet (inside the phone frame) ---------- */
let SHEET_OPEN = false, sheetOpener = null;
const sheetUp = () => SHEET_OPEN ? 1 : 0;
function openSheet(html, focusSel, opener){
  const d = $('#sheet');
  if(!SHEET_OPEN) sheetOpener = opener || document.activeElement;
  d.innerHTML = html; d.hidden = false; $('#backdrop').hidden = false; SHEET_OPEN = true;
  ['#screen','#tabbar','#top'].forEach(s => { const el = $(s); if(el) el.inert = true; });
  const f = d.querySelector(focusSel || '[data-act="sheet-close"]'); if(f) f.focus({ preventScroll:true });
  syncHistory();                                            // an entry, so Back closes the sheet (opened from a tap)
}
/* Closes the sheet. From go() or popstate the history follows with the new screen; otherwise it is brought
 * down here (the sheet's entry goes). */
function closeSheet(fromPop){
  if(!SHEET_OPEN) return;
  SHEET_OPEN = false;
  const d = $('#sheet'); d.hidden = true; d.innerHTML = ''; $('#backdrop').hidden = true;
  ['#screen','#tabbar','#top'].forEach(s => { const el = $(s); if(el) el.inert = false; });
  const o = sheetOpener; sheetOpener = null;
  if(o && document.contains(o)) o.focus({ preventScroll:true });
  if(!fromPop) setTimeout(syncHistory, 0);
}
function showDetail(id, opener){
  const v = store.votes.find(x => x.id === id); if(!v) return;
  const d = new Date(v.ts);
  const meta = [
    `<span>${ic(v.type==='scheduled' ? 'bell' : 'user')}${tr(v.type==='scheduled' ? 'From a reminder' : 'You started it')}</span>`,
    v.room_time ? `<span>${ic('clock')}${label(ROOM_TIME, v.room_time) || ''}</span>` : v.home && v.home !== 'out' ? `<span>${ic(v.home==='recent' ? 'clock' : 'home')}${tr(v.home==='recent' ? 'Just got in' : 'Home over an hour')}</span>` : '',
    v.secs ? `<span>${ic('clock')}${tr('Took {secs}', { secs: secsWord(v.secs) })}</span>` : '',
    v.same ? `<span>${ic('refresh')}${tr('Same as the time before')}</span>` : '',
    v.example ? `<span>${ic('info')}${tr('Example data')}</span>` : ''
  ].filter(Boolean).join('');
  openSheet(`<div class="sh-head"><div><div class="eyebrow">${tr('Check-in')}</div><b id="sheetTitle">${dateWord(d)}</b></div><button class="x" data-act="sheet-close" aria-label="${tr('Close')}">${ic('x')}</button></div>
    <div class="sh-body"><div class="last"><div class="when">${tr('What you logged')}</div><div class="fig">${avatar(v.garments||[])}</div><ul>${detailRows(v)}</ul></div><div class="sh-meta">${meta}</div></div>`, null, opener);
}
function confirmSignOut(opener){
  openSheet(`<div class="sh-head"><div><div class="eyebrow">${tr('Your account')}</div><b id="sheetTitle">${tr('Sign out on this phone?')}</b></div><button class="x" data-act="sheet-close" aria-label="${tr('Close')}">${ic('x')}</button></div>
    <div class="sh-body"><p class="sub">${tr('Reminders stop on this phone. Your check-ins so far stay saved, and any not sent yet go out when you sign in here again. To come back, choose &ldquo;I have registered before&rdquo; and enter your participant ID ({code}) and PIN.', { code: esc(PARTICIPANT) })}</p>
    <div class="actions"><button class="btn danger" data-act="signout-yes">${ic('signout')} ${tr('Sign out')}</button><button class="btn link" data-act="sheet-close">${tr('Cancel')}</button></div></div>`, '.sh-body [data-act="sheet-close"]', opener);
}

/* ---------- toast (with Undo) ---------- */
let TOAST = null;
function showToast(o){
  closeToast();
  const el = $('#toast');
  el.className = 'toast open' + (o.kind === 'info' ? ' info' : o.kind === 'error' ? ' error' : '');
  el.innerHTML = `<span class="t-ic">${ic(o.kind === 'error' ? 'alert' : o.kind === 'info' ? 'info' : 'check')}</span><span class="t-text"><b>${o.title}</b>${o.sub ? `<span>${o.sub}</span>` : ''}</span>${o.action ? `<button class="t-act" data-act="toast-action">${ic('undo')} ${o.action}</button>` : ''}`;
  $('.phone').classList.add('toast-open');
  TOAST = { o, left: o.ms || 4000, t0: Date.now(), timer: null, paused: false };
  armToast();
}
function armToast(){ if(!TOAST) return; clearTimeout(TOAST.timer); TOAST.t0 = Date.now(); TOAST.timer = setTimeout(closeToast, TOAST.left); }
/* the toast stays while it is pointed at or has focus (so Undo can be reached), then gives at least 2 s more */
function pauseToast(){ if(!TOAST || TOAST.paused) return; TOAST.paused = true; clearTimeout(TOAST.timer); TOAST.left = Math.max(2000, TOAST.left - (Date.now() - TOAST.t0)); }
function resumeToast(){ if(!TOAST || !TOAST.paused) return; TOAST.paused = false; armToast(); }
function closeToast(){
  if(!TOAST) return;
  const t = TOAST; TOAST = null; clearTimeout(t.timer);
  const el = $('#toast'); if(el.contains(document.activeElement)) document.activeElement.blur();
  el.classList.remove('open'); $('.phone').classList.remove('toast-open');
  if(t.o.onClose) t.o.onClose();
}

/* ---------- events ---------- */
document.addEventListener('click', async e => {
  const b = e.target.closest('[data-act]'); if(!b || b.disabled || b.getAttribute('aria-disabled') === 'true') return;
  if(b.closest('#debug')) return;
  if(S.lock && b.dataset.act !== 'toast-action') return;
  const d = b.dataset;
  switch(d.act){
    case 'go': if(d.to === 'join'){ REG = loadReg('join'); } go(d.to); break;
    case 'tab': if(S.screen === d.to){ $('#screen').scrollTo({ top:0, behavior: reduceMotion() ? 'auto' : 'smooth' }); break; } go(d.to); break;
    case 'back': back(); break;
    case 'close': go('today'); break;
    case 'start': if(!HANDHELD && !nextOpen() && needsNotif() && SS.get(NOTIF_ASKED_KEY) !== '1' && !studyOver()){ notifSheet(b); break; } startSession('self', b); break;
    case 'start-anyway': closeSheet(); startSession(d.mode === 'scheduled' ? 'scheduled' : 'self', null, true); break;   // a computer, or a phone that cannot have them
    /* one tap: permission, this phone registered, the hours saved so far (or Swansea's defaults). The permission is
     * only ever asked from this tap, so it can never be asked in a loop. */
    case 'notif-recheck':
      // "I've turned them on": still blocked in the phone's settings -> say so, nothing is asked
      if(!('Notification' in window) || Notification.permission === 'denied'){ notifMsg(tr('Notifications are still blocked for {app}. Follow the steps above, then tap the button again.', { app: APP })); break; }
      // falls through: allowed now (or not decided), so turn them on
    case 'notif-on': await turnOnNotifs(b, d.then === 'start', d.mode); break;
    case 'home': onHome(d.v); break;
    case 'pause': setPause(d.v); break;
    case 'nothome': go('away'); break;
    case 'able': onAble(d.v); break;
    case 'pick': pick(d.q, d.v); break;
    case 'toggle': toggle(d.q, d.v); break;
    case 'none': S.a[d.q] = []; rerender(); break;
    case 'lastclo': S.a.clo = [...((lastVote() || {}).garments || [])].filter(id => byId(GARMENTS, id)); rerender(); break;
    case 'next': next(); break;
    case 'edit': {
      refreshFlow();
      const i = S.flow.indexOf(d.q);
      const cp = x => Array.isArray(x) ? [...x] : x;
      if(i>=0){ S.editPrev = { q:d.q, v:cp(S.a[d.q]), also: d.q === 'heat' ? { heat_src:cp(S.a.heat_src), heat_for:S.a.heat_for } : null }; S.i=i; S.edit=true; S.editFrom=S.screen; S.hist.push(S.screen); S.screen='q'; render(); }
      break; }
    case 'submit': {
      // never a row with a gap: an asked step without an answer is asked first (as an Edit, so it returns here)
      refreshFlow();
      const gap = S.flow.findIndex(q => !answered(S.a, q));
      if(gap >= 0){ S.editPrev = { q:S.flow[gap], v:undefined, also:null }; S.i = gap; S.edit = true; S.editFrom = 'review'; S.hist.push('review'); S.screen = 'q'; render(); showToast({ title:tr('One answer is missing'), sub:tr('Answer it, then save'), kind:'info', ms:3500 }); break; }
      submit(); break; }
    case 'show': showDetail(d.id, b); break;
    case 'more': S.histN += 40; rerender(); break;
    case 'sheet-close': closeSheet(); break;
    case 'toast-action': { const t = TOAST; if(t && t.o.onAction) t.o.onAction(); break; }
    case 'go-reminders': go('settings'); { const r = $('#reminders'); if(r){ r.scrollIntoView({ block:'start' }); r.focus({ preventScroll:true }); } } break;
    case 'add-win': { remDraft = readHours(); remDraft[d.w+'2_start'] = '07:00'; remDraft[d.w+'2_end'] = '09:00'; rerender(); $('#'+(d.w==='weekday'?'h_ws2':'h_es2'))?.focus({ preventScroll:true }); break; }
    case 'rm-win': { remDraft = readHours(); remDraft[d.w+'2_start'] = null; remDraft[d.w+'2_end'] = null; rerender(); $(`[data-act="add-win"][data-w="${d.w}"]`)?.focus({ preventScroll:true }); break; }
    case 'copy-link': {                                     // the app's link, to paste into Safari
      const inp = b.parentNode && b.parentNode.querySelector('input'), was = b.innerHTML;
      try{ await navigator.clipboard.writeText(APP_URL); b.innerHTML = ic('check') + ' ' + tr('Copied'); }
      catch(e){ if(inp){ inp.focus(); inp.select(); } b.innerHTML = tr('Now copy it'); }
      setTimeout(() => { if(document.contains(b)) b.innerHTML = was; }, 2000);
      break; }
    case 'signin': signin(); break;
    case 'recheck': recheck(false); break;
    case 'id-saved': confirmIdSaved(b); break;
    case 'id-saved-yes': LS.set(ID_SAVED_KEY, PARTICIPANT); closeSheet(); rerender(); showToast({ title:tr('Thank you!'), sub:tr('Your participant ID is always in Settings too.') }); break;
    case 'forget': forgetIdentity('', true); break;
    case 'signout': confirmSignOut(b); break;
    case 'signout-yes': { busy(b, true); await flushPending().catch(() => {}); if(PUSH.status() === 'on') await PUSH.disable(); await SWITCH.forgetDevice(); closeSheet(); forgetIdentity('You’re signed out on this phone.'); break; }
    case 'save-hours': {
      const h = readHours(), why = hoursProblem(h);
      if(why){ remMsg(why, 'warn'); break; }
      LS.set(HOURS_KEY, JSON.stringify(h)); remDraft = null;
      if(PUSH.status() === 'unconfigured'){ remMsg(tr('Saved on this phone.'), 'ok'); break; }
      busy(b, true);
      const st = await PUSH.sync(h).catch(() => null);
      busy(b, false);
      if(PUSH.status() !== 'on'){ rerender(); remMsg(tr('Saved on this phone, but reminders have stopped here. Turn them on again below.'), 'warn'); break; }
      remMsg(st && st.found ? tr('Saved.') : tr('Saved on this phone. The reminder service could not be reached right now; it gets the new hours next time you open the app.'), st && st.found ? 'ok' : 'warn');
      break; }
    case 'push-off': busy(b, true); await PUSH.disable(); rerender(); remMsg(tr('Reminders are off on this phone.'), 'ok'); break;
    /* the language: the welcome and install screens, and Settings */
    case 'lang': setLanguage(d.v, !PARTICIPANT); break;    // a choice before signing in also decides the account's language (languageAfterSignIn)
    /* the game: race period, how points work, badges (everyone is in the race: there is no hiding) */
    case 'race-period': {                                    // this week, last week (final standings), this month; from Today it opens the Race tab
      const v = ['week','last_week','month'].includes(d.v) ? d.v : 'week';
      if(S.screen !== 'race'){ RACE_PERIOD = v; go('race'); break; }
      if(v !== RACE_PERIOD){ RACE_PERIOD = v; render(); refreshRace(RACE_PERIOD); }
      break; }
    case 'race-how': if(hasGame()) howSheet(b); break;
    case 'badges': if(hasGame()) badgesSheet(b); break;
    /* the join wizard, the profile, My home */
    case 'home-edit': REG = Object.assign(regFromProfile(meProfile(), homeProfile() || {}), { mode:'edit', step: stepOf(d.step) }); go('homeedit'); break;
    case 'reg-next': regNext(); break;
    case 'reg-later': saveReg(); welcomeNote = 'Your answers so far are saved on this phone. Tap “I’m new here” to carry on.'; go('welcome'); break;
    case 'reg-edit': REG.edit = true; regGo(stepOf(d.step)); break;
    case 'reg-unit': convertUnits(d.k, d.v); saveReg(); rerender(); break;
    case 'reg-pns': case 'reg-consent': {                 // 1.3: "Prefer not to say" (birth_year, height, weight); the consent statements
      const key = d.act === 'reg-pns' ? 'pns' : 'consent', arr = REG[key] = Array.isArray(REG[key]) ? REG[key] : [], i = arr.indexOf(d.v);
      if(i >= 0) arr.splice(i, 1); else arr.push(d.v);
      saveReg(); rerender(); break; }
    case 'reg-pick': {
      let v = d.v; if(['home.floors','home.bedroom_share','home.bedrooms','home.control_warmth','home.control_air'].includes(d.k)) v = Number(v);
      regSet(d.k, v);
      if(d.k === 'home.home_type' && !isFlat()) delete REG.home.flat_position;
      if(d.k === 'home.heating_times') HEAT_TIME_KEYS.forEach(k => delete REG.home[k]);   // "It varies" / "Not sure" clear the times
      if(['home.bedroom_facing','home.bedroom_side'].includes(d.k)) delete REG.home[d.k.slice(5) + '_deg'];   // tapped by hand: the typed number no longer applies
      saveReg(); rerender();
      const f = b.closest('.rq'); if(f && f.classList.contains('bad')) fieldError(f.id.slice(2), '');
      break; }
    case 'reg-toggle': {
      const key = d.k.slice(5), arr = Array.isArray(REG.home[key]) ? [...REG.home[key]] : [];
      const excl = ['none','unsure'], i = arr.indexOf(d.v);
      if(i >= 0) arr.splice(i, 1);
      else if(excl.includes(d.v)) arr.splice(0, arr.length, d.v);                // "None of these" / "Not sure" stand alone
      else { excl.forEach(x => { const n = arr.indexOf(x); if(n >= 0) arr.splice(n, 1); }); arr.push(d.v); }
      REG.home[key] = arr; saveReg(); rerender();
      const f = b.closest('.rq'); if(f && f.classList.contains('bad')) fieldError(f.id.slice(2), '');
      break; }
    case 'reg-step': {
      const key = d.k.slice(5), [mn, mx] = STEP_LIMITS[key], cur = REG.home[key];
      REG.home[key] = Math.max(mn, Math.min(mx, typeof cur === 'number' ? cur + Number(d.d) : firstStep(key, Number(d.d))));
      saveReg(); rerender(); break; }
    case 'reg-dial': stepDial(d.k, Number(d.d)); break;
    case 'reg-unsure': {
      const k = d.k; REG.home[k] = REG.home[k] === null ? undefined : null; if(REG.home[k] === undefined) delete REG.home[k];
      if(k === 'floor_area_m2') REG.areaTxt = '';
      saveReg(); rerender(); break; }
  }
});
document.addEventListener('input', e => {
  const t = e.target;
  if(t.dataset && t.dataset.deg){
    const k = t.dataset.deg, raw = t.value.trim(), n = /^\d{1,3}$/.test(raw) ? Number(raw) : null, w = $('#degw-' + k);
    if(n !== null && n <= 360){ REG.home[k + '_deg'] = n % 360; REG.home[k] = dir8(n).id; if(w) w.textContent = '= ' + dir8(n).n; }
    else { delete REG.home[k + '_deg']; if(w) w.textContent = raw ? tr('Type a number from 0 to 359') : ''; }
    saveReg();
    $$(`.cmp-pt[data-k="home.${k}"]`).forEach(p => { const on = p.dataset.v === REG.home[k]; p.setAttribute('aria-checked', String(on)); p.classList.toggle('on', on); });
    const un = $(`[data-act="reg-pick"][data-k="home.${k}"][data-v="unsure"]`); if(un){ un.setAttribute('aria-pressed', String(REG.home[k] === 'unsure')); un.classList.toggle('on', REG.home[k] === 'unsure'); }
    return;
  }
  if(t.dataset && t.dataset.area){
    const raw = t.value.trim(), n = numOf(raw);
    REG.areaTxt = raw;
    if(raw === '' || n === null) delete REG.home.floor_area_m2; else REG.home.floor_area_m2 = Math.round(REG.au === 'ft2' ? n * SQFT : n);
    saveReg();
    const chip = $('[data-act="reg-unsure"][data-k="floor_area_m2"]'); if(chip){ chip.setAttribute('aria-pressed', 'false'); chip.classList.remove('on'); }
    if($('#f-area') && $('#f-area').classList.contains('bad')) fieldError('area', '');
    return;
  }
  if(t.dataset && t.dataset.reg){
    let v = t.value; if(t.dataset.reg === 'home.postcode_area'){ v = v.toUpperCase(); if(t.value !== v){ const p = t.selectionStart; t.value = v; try{ t.setSelectionRange(p, p); }catch(err){} } }
    regSet(t.dataset.reg, v);
    if(HEAT_TIME_KEYS.includes(t.dataset.reg.slice(5))){ REG.home.heating_times = 'set'; $$('[data-k="home.heating_times"]').forEach(c => { c.classList.remove('on'); c.setAttribute('aria-pressed', 'false'); }); }
    saveReg();
    const id = t.id, fid = id === 'r_in' ? 'r_ft' : id === 'r_lb' ? 'r_st' : id;
    if($('#f-' + fid) && $('#f-' + fid).classList.contains('bad')) fieldError(fid, '');
    return;
  }
  if(t.classList && t.classList.contains('time-in')){ remDraft = readHours(); const m = $('#remMsg'); if(m) m.hidden = true; }
});
document.addEventListener('change', e => { const t = e.target; if(t.tagName === 'SELECT' && t.dataset.reg){ regSet(t.dataset.reg, t.value); saveReg(); const f = $('#f-' + t.id); if(f && f.classList.contains('bad')) fieldError(t.id, ''); } });
document.addEventListener('keydown', e => {
  const t = e.target;
  if(e.key === 'Escape' && SHEET_OPEN){ closeSheet(); return; }
  /* arrow keys move between the options of a radio group (choosing still takes Enter or Space) */
  if(['ArrowDown','ArrowUp','ArrowLeft','ArrowRight'].includes(e.key) && t.getAttribute && t.getAttribute('role') === 'radio'){
    const g = t.closest('[role="radiogroup"]'); if(!g) return;
    const items = Array.from(g.querySelectorAll('[role="radio"]')), i = items.indexOf(t), dir = (e.key === 'ArrowDown' || e.key === 'ArrowRight') ? 1 : -1;
    const n = items[(i + dir + items.length) % items.length]; if(n){ e.preventDefault(); n.focus(); }
    return;
  }
  if(t.classList && t.classList.contains('dial')){
    const k = t.dataset.k, v = REG.home[k], cur = typeof v === 'number' ? v : null;
    const map = { ArrowUp:1, ArrowRight:1, ArrowDown:-1, ArrowLeft:-1, PageUp:4, PageDown:-4 };
    if(e.key in map){ e.preventDefault(); if(cur === null) stepDial(k, 1); else setDial(k, cur + map[e.key] * DIAL.step); }
    else if(e.key === 'Home'){ e.preventDefault(); setDial(k, DIAL.min); } else if(e.key === 'End'){ e.preventDefault(); setDial(k, DIAL.max); }
    return;
  }
  if(e.key !== 'Enter') return;
  if(t.id === 's_id' || t.id === 's_code' || t.id === 's_pin'){ e.preventDefault(); signin(); return; }
  if(t.tagName === 'INPUT' && t.closest('#screen') && ['join','profile','homeedit'].includes(S.screen)){ e.preventDefault(); regNext(); }
});
document.addEventListener('submit', e => e.preventDefault());   // the forms never submit natively
/* dragging the thermostat dial */
document.addEventListener('pointerdown', e => {
  const el = e.target.closest && e.target.closest('.dial'); if(!el) return;
  el.focus({ preventScroll:true });
  if(!dialFromPointer(el, e, true)) return;
  e.preventDefault();
  try{ el.setPointerCapture(e.pointerId); }catch(err){}
  const move = ev => dialFromPointer(el, ev), up = () => { el.removeEventListener('pointermove', move); el.removeEventListener('pointerup', up); el.removeEventListener('pointercancel', up); };
  el.addEventListener('pointermove', move); el.addEventListener('pointerup', up); el.addEventListener('pointercancel', up);
});
const toastEl = $('#toast');
toastEl.addEventListener('pointerenter', pauseToast); toastEl.addEventListener('pointerleave', resumeToast);
toastEl.addEventListener('focusin', pauseToast); toastEl.addEventListener('focusout', resumeToast);
$('#backdrop').addEventListener('click', () => closeSheet());
setInterval(() => {
  if(document.hidden) return;
  if(S.screen==='pending') recheck(true);
  if(S.screen==='away' && !S.lock) rerender();              // keeps the end times of the pauses current
  if(S.screen==='today' && !!nextOpen() !== lockShown && !sheetUp()) rerender();   // the next check-in has opened
  $$('[data-ago]').forEach(el => { el.textContent = agoWord(el.dataset.ago); });
}, 60000);
document.addEventListener('visibilitychange', () => {
  if(document.hidden){ endHolds(); return; }                // locked or switched away: a held check-in goes out now
  if(S.screen==='pending') recheck(true);
  else {
    if((S.screen==='away' && !S.lock) || (S.screen==='today' && !!nextOpen() !== lockShown && !sheetUp())) rerender();
    quiet(syncReminders()); quiet(flushPending()); quiet(pullHistory());
    if(S.screen === 'race' || S.screen === 'today') refreshRace(S.screen === 'race' ? RACE_PERIOD : 'week');
  }
  $$('[data-ago]').forEach(el => { el.textContent = agoWord(el.dataset.ago); });
});

/* ---------- the language (i18n.js) ----------
 * The choice is kept on this device (switch_lang) and with the account (participants.lang: register, my_profile,
 * update_my_profile, the sign-in row), so the participant's other devices and their reminders follow it. A change
 * made offline waits in LANG_SYNC_KEY and goes with the next pull. Only a tap on English / Cymraeg in the app before
 * signing in (LANG_TAP_KEY, this tab only) wins over the account's language at sign-in, and is then saved to the
 * account; ?lang= from the study page only sets what a newcomer sees (and so a new account's language). Both keys
 * are cleared once used, on sign-out and when another person signs in on this phone.
 * langSeq counts the language changes made here, so a pull that was already out cannot undo one (pullHistory). */
const LANG_SYNC_KEY = 'switch_lang_sync', LANG_TAP_KEY = 'switch_lang_tap';
let langSeq = 0, langSaving = null;
function setLanguage(l, tapped){
  if(l !== 'en' && l !== 'cy') return;
  if(tapped){ SS.set(LANG_TAP_KEY, l); langSeq++; }
  if(l === LANG) return;
  langSeq++;
  I18N.set(l);
  if(S.screen === 'q' || S.screen === 'review') refreshFlow();
  rerender();
  const f = $('[data-act="lang"][aria-pressed="true"]'); if(f) f.focus({ preventScroll:true });
  if(PARTICIPANT && SWITCH.live) quiet(saveLanguage(l));
}
/* the account's copy (update_my_profile); kept for the next pull when it cannot be reached */
async function saveLanguage(l){
  LS.set(LANG_SYNC_KEY, l);
  if(!SWITCH.key()) return;
  const p = (async () => {
    try{ const row = await SWITCH.updateMyProfile({ lang: l }, null); if(LS.get(LANG_SYNC_KEY) === l) LS.del(LANG_SYNC_KEY); cacheProfile(row); }
    catch(e){ if(e.notSignedIn) keyLost(); else if(S.screen === 'settings'){ const m = $('#langMsg'); if(m){ m.hidden = false; m.className = 'msg'; m.innerHTML = ic('info') + '<div>' + tr('Saved on this phone. It reaches your account next time you are online.') + '</div>'; } } }
  })();
  langSaving = p;
  try{ await p; } finally { if(langSaving === p) langSaving = null; }
}
/* After signing in: the account's language, unless this person chose one here first (a tap before signing in, or a
 * change of theirs still waiting to reach the account): then that one, saved to the account. The tap is used once. */
function languageAfterSignIn(r){
  const tapped = SS.get(LANG_TAP_KEY), waiting = LS.get(LANG_SYNC_KEY), mine = tapped === 'en' || tapped === 'cy' ? tapped : waiting === 'en' || waiting === 'cy' ? waiting : null;
  SS.del(LANG_TAP_KEY);
  langSeq++;
  if(mine){ if(mine !== LANG) I18N.set(mine); if(r.lang !== mine) quiet(saveLanguage(mine)); else LS.del(LANG_SYNC_KEY); return; }
  LS.del(LANG_SYNC_KEY);
  if((r.lang === 'en' || r.lang === 'cy') && r.lang !== LANG) I18N.set(r.lang);
}
/* the runner names: the database's English alias, shown in the app's language */
const aliasName = a => I18N.alias(a);

/* ---------- celebration ---------- */
function confetti(){
  if(reduceMotion()) return;
  const c = $('#confetti'); c.hidden = false;
  const r = c.parentElement.getBoundingClientRect(); c.width = r.width; c.height = r.height;
  const ctx = c.getContext('2d');
  const cols = ['#1E5CC8','#3D8CE6','#5CB68B','#F2BB52','#EE8A3E','#D64530','#0E7B72'];
  const ps = Array.from({length:90}, () => ({ x:c.width/2+(Math.random()-.5)*80, y:c.height*.3, vx:(Math.random()-.5)*10, vy:-Math.random()*10-3,
    w:6+Math.random()*5, h:3+Math.random()*4, a:Math.random()*6, va:(Math.random()-.5)*.3, col:cols[Math.floor(Math.random()*cols.length)] }));
  const t0 = performance.now();
  (function tick(t){
    const dt = (t-t0)/1000; ctx.clearRect(0,0,c.width,c.height);
    ps.forEach(p => { p.vy+=.28; p.x+=p.vx; p.y+=p.vy; p.a+=p.va; ctx.save(); ctx.translate(p.x,p.y); ctx.rotate(p.a); ctx.globalAlpha=Math.max(0,1-dt/1.9); ctx.fillStyle=p.col; ctx.fillRect(-p.w/2,-p.h/2,p.w,p.h); ctx.restore(); });
    if(dt<2) requestAnimationFrame(tick); else { ctx.clearRect(0,0,c.width,c.height); c.hidden = true; }
  })(t0);
}

/* ---------- debug panel (?debug=1) ---------- */
const COLS = ['participant','ts','local_time','prompt','at_home','room_time','tsv','preference','acceptability','clo','garments','met','activity','room','air','sun','heating_on','heating_src','heating_for','stat_temp_c','wall','actions','notes','same_as_last','seconds','app_version'];
const cell = x => x===undefined||x===null ? '' : Array.isArray(x) ? x.join('|') : String(x);
const debugRows = () => store.votes.slice().sort((a,b)=>a.ts<b.ts?1:-1).map(v => Object.assign(SWITCH.toRecord(v, v.p || PARTICIPANT), { _ex: !!v.example }));
function renderTable(){
  if(!DEBUG) return;
  const rows = debugRows(), q = SWITCH.pending();
  $('#dbgInfo').textContent = `${rows.length} check-in${rows.length===1?'':'s'} stored on this phone, ${q.length} in the send queue (${SWITCH.live ? 'live' : 'local mode'}).`;
  $('#dbgTable').innerHTML = rows.length ? `<table><thead><tr>${COLS.map(c=>`<th>${c}</th>`).join('')}<th>flag</th></tr></thead><tbody>${rows.map(r=>`<tr>${COLS.map(c=>`<td class="${r._ex?'ex':''}">${esc(cell(r[c]))}</td>`).join('')}<td>${r._ex?'example':''}</td></tr>`).join('')}</tbody></table>` : '<div class="empty">No check-ins stored yet.</div>';
}
function toCsv(){
  const q = s => /[",\n]/.test(s) ? '"'+s.replace(/"/g,'""')+'"' : s;
  return [COLS.concat('flag').join(','), ...debugRows().map(r => COLS.map(c => q(cell(r[c]))).concat(r._ex ? 'example' : '').join(','))].join('\n');
}
if(DEBUG){
  const p = $('#debug'); p.hidden = false;
  p.innerHTML = `<h2>What gets stored</h2><p class="sub">Testing panel, shown only with <code>?debug=1</code>. Every saved check-in becomes one row. Rows marked <em>example</em> are seeded test data and are never sent.</p>
    <p class="sub" id="dbgInfo"></p>
    <div class="controls"><button class="chip" id="dbgCsv">${ic('copy')} Copy as CSV</button><button class="chip" id="dbgSeed">${ic('refresh')} Reset to example data</button><button class="chip ghost" id="dbgClear">Clear check-ins</button><button class="chip ghost" id="dbgForget">Forget who I am</button></div>
    <div class="tablewrap" id="dbgTable"></div>`;
  $('#dbgCsv').addEventListener('click', async () => { const b = $('#dbgCsv'); try{ await navigator.clipboard.writeText(toCsv()); b.innerHTML = ic('check') + ' Copied'; }catch(e){ b.innerHTML = ic('copy') + ' Copy blocked here'; } setTimeout(() => { b.innerHTML = ic('copy') + ' Copy as CSV'; }, 1600); });
  $('#dbgSeed').addEventListener('click', () => { if(!PARTICIPANT){ setIdentity(LOCAL_CODE); LS.set(APPROVED_KEY, 'yes'); } seed(); renderTable(); go('today'); });
  $('#dbgClear').addEventListener('click', () => { store = {votes:[], paused:null, pausedWhy:''}; save(); renderTable(); go(PARTICIPANT ? 'today' : 'welcome'); });
  $('#dbgForget').addEventListener('click', () => { forgetIdentity(''); renderTable(); });
}

/* ---------- start ---------- */
I18N.register({ ROOM_TIME, ACTS, ROOMS, TP, TA, AIR, SUN, HEAT, HEAT_FOR, WALL, ACTIONS, ACTION_BOXES, NOTES, NOTE_BOXES, HEAT_OTHER,
  GENDERS, GENDER_IDS, SENSITIVITY, HOME_TYPES, FLAT_POS, TENURE, YEAR_BUILT, FLOORS, EPC, BED_SHARE, MAIN_HEATING, OTHER_HEATERS, HEAT_PATTERN,
  CONTROLS, WALL_INS, LOFT, GLAZING, WINDOWS_OPEN, DAMP, FACING, TSV, GARMENTS, GARMENT_GROUPS, REG_STEPS, TA_OLD, HEAT_FOR_OLD, QNAME,
  CONTROL5, AGE_BANDS, HEIGHT_BANDS, WEIGHT_BANDS, FEEL, MAIN_ROAD, YES_NO, TARIFF, FREQ, WINDOW_WAYS, PUT_OFF, VENTS, VENT_USE, COOL_DOWN, CONSENT });
I18N.set(I18N.initial(!!PARTICIPANT));                     // ?lang= (the study page) only for someone not signed in, and only for what they see
load();
migrateHours();
if('serviceWorker' in navigator){ navigator.serviceWorker.register('sw.js').catch(()=>{}); }
window.addEventListener('online', () => { quiet(flushPending()); quiet(flushContact()); });
window.addEventListener('pagehide', endHolds);              // closed or navigated away during the Undo time
quiet(flushPending()); flushLater(); quiet(flushContact());
if(!PARTICIPANT){
  S.screen = installFirst() ? 'install' : START === 'join' ? 'join' : START === 'signin' ? 'signin' : 'welcome';
  if(S.screen === 'join') REG = loadReg('join');
  if(S.screen === 'join' || S.screen === 'signin') S.hist = ['welcome'];
  render();
} else {
  // Show something straight away; an unconfirmed code is checked in the background (see checkApproval).
  if(FROM_PUSH){ history.replaceState(null, '', location.pathname); S.screen = 'today'; render(); quiet(startSession('scheduled')); }
  else { const tab = location.hash.slice(1); S.screen = TABS.includes(tab) ? tab : 'today'; render(); }
  if(needsApprovalCheck()) checkApproval();
  quiet(syncReminders()); quiet(pullHistory(true)); refreshRace('week');
}
if(DEBUG) renderTable();
