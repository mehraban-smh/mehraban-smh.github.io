/* HomePulse on the University's CampusPress site - the hourly reminder sender (switch/push/cp-send.js).
 *
 * The app on CampusPress (homepulse.swansea.ac.uk/app-test/) keeps no database here. With every reminder setting and
 * every check-in it leaves a LOCKED record in its form's "reminder" column; the site lists that column, and nothing
 * else, on a public page (REMIND_URL). This script reads the page, opens the records with the reminder key (derived
 * from VAPID_PRIVATE_KEY, see remkey.js), rebuilds each participant's state, and sends a Web Push reminder to each
 * one who is due. It stores nothing: every run starts again from the page.
 *
 * The rules are those of send.js (the reminders of the website version):
 *   - the study has not ended (studyEnd in config.js: none after that day, UK time),
 *   - reminders are on and not paused ("Not right now" in the app; a pause is never longer than 24 hours),
 *   - the participant's last check-in was at least checkinGapMin (55) minutes before the o'clock time the reminder is
 *     for: a check-in at 17:53 means no reminder at 18:00 (the next one at 19:00), one at 18:06 none at 19:00 (54
 *     minutes; the next at 20:00), as the app's "Next reminder" says,
 *   - the phone's local time (its own time zone) is inside the participant's home hours: the weekday or weekend
 *     window, or the optional second window; a run in the first few minutes of the hour is judged at the top of it.
 * One reminder per participant per run. The workflow (.github/workflows/homepulse-campuspress-reminders.yml) starts
 * a minute or two past each hour, after one of the reminder workflows that the Supabase clocks start on the hour
 * (GitHub's own schedule, every 5 minutes, is only a backup: it is late or skips runs), and sends only once per UK
 * clock hour (a marker in the workflow's cache, holding nothing but the hour); with JUDGE_AT_HOUR=1 the home hours
 * are judged at the top of the hour, so the hour's reminder still goes out when the run is late; so is the check-in
 * gap, so a run a minute or two past the hour gives the same answer as one on the hour.
 *
 * Records (see switch-cp.js): { v: 1, c: ID, k: 'sub' | 'sched' | 'ci', at, dt, ... }
 *   sub    a phone's push subscription (sub: {endpoint, keys}), with the schedule; pc: the PIN check. The first
 *          subscription of an ID fixes its PIN check; a later one with another PIN check is ignored.
 *   sched  the schedule: on, hours (the eight hour fields), tz, paused_until, lang
 *   ci     a check-in: ts
 * Only records carrying the token (dt) of an accepted subscription of that ID count; the schedule is the newest
 * one from the newest subscription's phone. The page lists entries oldest first, which is the order used.
 *
 * A moment's trouble does not fail the run: the page is read up to three times (10 and then 20 seconds apart, each
 * try at most 30 seconds), and a push that the push service could not take (busy, its own error, no answer) is sent
 * once more after everyone else's, 5 seconds later (not after the run's first 3 minutes). A push is sent again only
 * when the first did not get through, and a phone shows a new reminder in place of an earlier one (the same tag and
 * topic). The run fails (and GitHub emails) only when the page could not be read at all, or every push failed; the
 * next run of the same hour then tries again.
 *
 * Secrets: VAPID_PRIVATE_KEY (the same as for send.js). Optional: REMIND_URL, APP_URL, DRY_RUN=1, SELFTEST=1,
 * JUDGE_AT_HOUR=1, FORCE_PARTICIPANT=<4-digit ID> (a test reminder to that participant now, whatever the rules say).
 * The logs of a public repository are public: they show counts only, never an ID, a time or an address. */
const fs = require('fs');
const path = require('path');
const { privateFromVapid, open } = require('./remkey');

const MIN = 60000;
const STUDY_ZONE = 'Europe/London';
const DEFAULT_HOURS = { weekday_start: '07:00', weekday_end: '22:00', weekend_start: '07:00', weekend_end: '22:00' };
const toMin = hhmm => { const m = /^(\d{1,2}):(\d{2})(?::\d{2})?$/.exec(String(hhmm || '').trim()); return m ? (+m[1]) * 60 + (+m[2]) : null; };
const LATE_START_MIN = 5;
const PUSH_SERVICE = /^https:\/\/(fcm\.googleapis\.com|android\.googleapis\.com|web\.push\.apple\.com|[a-z0-9-]+(\.[a-z0-9-]+)*\.push\.services\.mozilla\.com|[a-z0-9-]+(\.[a-z0-9-]+)*\.notify\.windows\.com)\//;
const DAY = { Sun: 0, Mon: 1, Tue: 2, Wed: 3, Thu: 4, Fri: 5, Sat: 6 };
const LAST_MINUTE = 23 * 60 + 59;

/* ---- the phone's clock and home hours: as in send.js ---- */
const clocks = new Map();
function clockFor(zone) {
  if (typeof zone !== 'string' || !zone) return null;
  if (!clocks.has(zone)) {
    try { clocks.set(zone, new Intl.DateTimeFormat('en-GB', { timeZone: zone, weekday: 'short', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' })); }
    catch (e) { clocks.set(zone, null); }
  }
  return clocks.get(zone);
}
function localClock(now, tz, fallbackZone) {
  const zone = (tz && clockFor(tz)) ? tz : (fallbackZone && clockFor(fallbackZone)) ? fallbackZone : STUDY_ZONE;
  const p = {}; for (const x of clockFor(zone).formatToParts(now)) p[x.type] = x.value;
  const h = (+p.hour) % 24, m = +p.minute;
  return { day: DAY[p.weekday], hm: h * 60 + m };
}
function insideHomeHours(hours, clock) {
  const k = clock.day === 0 || clock.day === 6 ? 'weekend' : 'weekday', s = hours || {};
  let start = toMin(s[k + '_start']) ?? toMin(DEFAULT_HOURS[k + '_start']);
  let end = toMin(s[k + '_end']) ?? toMin(DEFAULT_HOURS[k + '_end']);
  if (end <= start) end = LAST_MINUTE;
  if (end <= start) { start = toMin(DEFAULT_HOURS[k + '_start']); end = toMin(DEFAULT_HOURS[k + '_end']); }
  if (clock.hm >= start && clock.hm <= end) return true;
  const start2 = toMin(s[k + '2_start']);
  let end2 = toMin(s[k + '2_end']);
  if (end2 === 0) end2 = LAST_MINUTE;
  return start2 !== null && end2 !== null && start2 < end2 && clock.hm >= start2 && clock.hm <= end2;
}
function dayEndsAt(ymd, zone) {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(ymd || '').trim());
  if (!m || !clockFor(zone)) return null;
  const guess = Date.UTC(+m[1], +m[2] - 1, +m[3] + 1, 0, 0);
  const p = {}; for (const x of new Intl.DateTimeFormat('en-US', { timeZone: zone, hourCycle: 'h23', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit' }).formatToParts(new Date(guess))) p[x.type] = x.value;
  const shown = Date.UTC(+p.year, +p.month - 1, +p.day, (+p.hour) % 24, +p.minute);
  return new Date(guess - (shown - guess));
}

/* ---- each participant's state from the records, oldest first ---- */
const ID = /^\d{4}$/;
const okSub = s => s && typeof s.endpoint === 'string' && s.endpoint.length <= 2000 && PUSH_SERVICE.test(s.endpoint)
  && s.keys && typeof s.keys.p256dh === 'string' && s.keys.p256dh.length <= 200 && typeof s.keys.auth === 'string' && s.keys.auth.length <= 100;
const pickSched = r => ({ on: r.on !== false, hours: r.hours || null, tz: typeof r.tz === 'string' ? r.tz : null,
  paused_until: r.paused_until || null, at: r.at, lang: r.lang === 'cy' ? 'cy' : 'en' });
function build(records) {
  const P = new Map();
  const get = c => { if (!P.has(c)) P.set(c, { code: c, pc: undefined, tokens: new Set(), dt: null, sub: null, sched: null, lastCi: 0 }); return P.get(c); };
  for (const r of records) {                       // pass 1: the subscriptions (their tokens, the PIN check)
    if (!r || r.v !== 1 || !ID.test(r.c) || r.k !== 'sub' || !okSub(r.sub) || typeof r.dt !== 'string') continue;
    const p = get(r.c);
    if (p.pc === undefined) p.pc = r.pc || null;
    else if ((r.pc || null) !== p.pc) continue;   // another PIN than the first subscription's: not theirs
    p.tokens.add(r.dt); p.dt = r.dt; p.sub = r.sub; p.sched = pickSched(r);
  }
  for (const r of records) {                       // pass 2: schedules and check-ins of accepted phones
    if (!r || r.v !== 1 || !ID.test(r.c) || !P.has(r.c)) continue;
    const p = P.get(r.c);
    if (!p.tokens.has(r.dt)) continue;
    if (r.k === 'sched' && r.dt === p.dt) p.sched = pickSched(r);
    if (r.k === 'ci') { const t = Date.parse(r.ts); if (t && t > p.lastCi) p.lastCi = t; }
  }
  return P;
}

/* 'send' or why not */
function decide(p, now, opts) {
  if (!p.sub) return 'no phone';
  if (opts.force) return p.code === opts.force ? 'send' : 'not the test participant';   // a test reminder, now
  if (opts.endsAt && now >= opts.endsAt) return 'the study has ended';
  const s = p.sched || {};
  if (s.on === false) return 'reminders off';
  if (s.paused_until) {
    const until = Date.parse(s.paused_until), set = Date.parse(s.at) || 0;
    if (until && now < Math.min(until, (set || now) + 24 * 60 * MIN)) return 'paused';
  }
  // this hour's reminder is judged at the top of the hour (opts.atHour: the workflow's runs, any minute of the
  // hour); otherwise a run in the first few minutes of the hour is judged at its top, as in send.js
  const at = opts.atHour || now % (60 * MIN) < LATE_START_MIN * MIN ? new Date(now - now % (60 * MIN)) : new Date(now);
  // none for an o'clock time less than the gap after the last check-in (nor when they checked in after it)
  if (p.lastCi && at.getTime() - p.lastCi < opts.gap * MIN) return 'checked in recently';
  if (!insideHomeHours(s.hours, localClock(at, s.tz, opts.zone))) return 'outside home hours';
  return 'send';
}

/* ---- the notification: Declarative Web Push (Safari shows it without a service worker; the Android page's
 * service worker reads the same fields) ---- */
const WORDS = {
  en: { title: n => `${n}: how does your home feel?`, body: 'A quick comfort check-in, under a minute.' },
  cy: { title: n => `${n}: sut mae'ch cartref yn teimlo?`, body: "Cofnodwch sut rydych chi'n teimlo — llai na munud." }
};
function payload(lang, appName, appUrl) {
  const l = lang === 'cy' ? 'cy' : 'en', w = WORDS[l];
  return { web_push: 8030, notification: { title: w.title(appName), body: w.body, lang: l === 'cy' ? 'cy' : 'en-GB',
    navigate: appUrl + (appUrl.includes('?') ? '&' : '?') + 'from=push', tag: 'switch-checkin', silent: false } };
}

/* ---- the page: every locked record in the reminder column ----
 * The University site now and then answers slowly or with an error for a moment (on 5 Dec 2026 one run at 12:00
 * failed and the next, 30 seconds later, worked), so the page is tried again before the run gives up. */
const READ_WAITS = [0, 10000, 20000];               // before each try
const READ_TIMEOUT = 30000;                         // each try
const PUSH_RETRY_WAIT = 5000;
const wait = ms => new Promise(res => setTimeout(res, ms));
async function readPage(url) {
  let last;
  for (let i = 0; i < READ_WAITS.length; i++) {
    if (READ_WAITS[i]) await wait(READ_WAITS[i]);
    try {
      const r = await fetch(url + (url.includes('?') ? '&' : '?') + 'hp=' + Date.now(),
        { headers: { 'Cache-Control': 'no-cache' }, signal: AbortSignal.timeout(READ_TIMEOUT) });
      if (!r.ok) throw new Error('reminder page ' + r.status);
      return await r.text();
    } catch (e) {
      last = e;
      console.error(`The reminder page did not answer (try ${i + 1} of ${READ_WAITS.length}):`, e.message);
    }
  }
  throw last;
}
async function readRecords(url, key) {
  const html = await readPage(url);
  const sealed = html.match(/r1\.[A-Za-z0-9_-]{40,}/g) || [];
  const recs = sealed.map(s => open(key, s));
  return { found: sealed.length, records: recs.filter(Boolean), unreadable: recs.filter(x => !x).length };
}

/* ---- self-check:  SELFTEST=1 node cp-send.js ---- */
function selfTest() {
  let bad = 0;
  const t = (name, got, want) => { if (got !== want) { bad++; console.error(`FAIL ${name}: ${got} (want ${want})`); } };
  const sub = { endpoint: 'https://web.push.apple.com/x', keys: { p256dh: 'a', auth: 'b' } };
  const H = { weekday_start: '07:00', weekday_end: '22:00', weekend_start: '09:00', weekend_end: '22:30', weekday2_start: null, weekday2_end: null, weekend2_start: null, weekend2_end: null };
  const recs = [
    { v: 1, c: '1234', k: 'sub', at: '2026-12-16T08:00:00Z', dt: 'tA', pc: 'pin1', sub, on: true, hours: H, tz: 'Europe/London', lang: 'en' },
    { v: 1, c: '1234', k: 'ci', at: '2026-12-16T10:20:00Z', dt: 'tA', ts: '2026-12-16T10:20:00Z' },
    { v: 1, c: '1234', k: 'ci', at: '2026-12-16T10:30:00Z', dt: 'tX', ts: '2026-12-16T12:59:00Z' },          // not their phone
    { v: 1, c: '1234', k: 'sub', at: '2026-12-16T10:40:00Z', dt: 'tB', pc: 'pin2', sub, on: true, hours: H },   // another PIN
    { v: 1, c: '1234', k: 'sched', at: '2026-12-16T10:50:00Z', dt: 'tB', on: false },                         // from that one
  ];
  const P = build(recs), p = P.get('1234'), opts = { gap: 55, zone: STUDY_ZONE, endsAt: dayEndsAt('2027-01-15', STUDY_ZONE) };
  t('wednesday 11:00 (40 min after a check-in)', decide(p, Date.parse('2026-12-16T11:00:00Z'), opts), 'checked in recently');
  t('wednesday 11:04 (judged at 11:00)', decide(p, Date.parse('2026-12-16T11:04:00Z'), opts), 'checked in recently');
  t('wednesday 12:00 (100 min after it)', decide(p, Date.parse('2026-12-16T12:00:00Z'), opts), 'send');
  // the 55-minute rule, judged at the o'clock time (the workflow's runs come a minute or two after it)
  const ciAt = hm => build([recs[0], { v: 1, c: '1234', k: 'ci', at: '2026-12-16T' + hm + ':00Z', dt: 'tA', ts: '2026-12-16T' + hm + ':00Z' }]).get('1234');
  const wf = Object.assign({ atHour: true }, opts), run = hm => Date.parse('2026-12-16T' + hm + 'Z');
  t('checked in 17:53: no 18:00 reminder', decide(ciAt('17:53'), run('18:01:30'), wf), 'checked in recently');
  t('checked in 17:53: 19:00 reminder', decide(ciAt('17:53'), run('19:01:30'), wf), 'send');
  t('checked in 18:04: 19:00 reminder (56 min)', decide(ciAt('18:04'), run('19:01:30'), wf), 'send');
  t('checked in 18:06: no 19:00 reminder (54 min), even with the run at 19:01', decide(ciAt('18:06'), run('19:01:30'), wf), 'checked in recently');
  t('checked in 18:06: 20:00 reminder', decide(ciAt('18:06'), run('20:01:30'), wf), 'send');
  t('checked in 19:05, before a late 19:00 run', decide(ciAt('19:05'), run('19:10:00'), wf), 'checked in recently');
  t('thursday 09:03 (late run, judged at 09:00)', decide(p, Date.parse('2026-12-17T09:03:00Z'), opts), 'send');
  t('thursday 06:30', decide(p, Date.parse('2026-12-17T06:30:00Z'), opts), 'outside home hours');
  t('wednesday 22:00', decide(p, Date.parse('2026-12-16T22:00:00Z'), opts), 'send');
  t('wednesday 22:04', decide(p, Date.parse('2026-12-16T22:04:00Z'), opts), 'send');                          // judged at 22:00
  t('wednesday 22:10', decide(p, Date.parse('2026-12-16T22:10:00Z'), opts), 'outside home hours');
  t('saturday 08:00', decide(p, Date.parse('2026-12-19T08:00:00Z'), opts), 'outside home hours');
  t('saturday 22:30', decide(p, Date.parse('2026-12-19T22:30:00Z'), opts), 'send');
  t('after the study', decide(p, Date.parse('2027-01-16T10:00:00Z'), opts), 'the study has ended');
  t('last day', decide(p, Date.parse('2027-01-15T21:00:00Z'), opts), 'send');
  const paused = build(recs.concat([{ v: 1, c: '1234', k: 'sched', at: '2026-12-16T12:00:00Z', dt: 'tA', on: true, hours: H, paused_until: '2026-12-16T15:00:00Z' }])).get('1234');
  t('paused 14:00', decide(paused, Date.parse('2026-12-16T14:00:00Z'), opts), 'paused');
  t('pause over 15:00', decide(paused, Date.parse('2026-12-16T15:00:00Z'), opts), 'send');
  const long = build(recs.concat([{ v: 1, c: '1234', k: 'sched', at: '2026-12-16T12:00:00Z', dt: 'tA', on: true, hours: H, paused_until: '2026-12-20T12:00:00Z' }])).get('1234');
  t('a pause is at most 24 h', decide(long, Date.parse('2026-12-17T13:00:00Z'), opts), 'send');
  const off = build(recs.concat([{ v: 1, c: '1234', k: 'sched', at: '2026-12-16T12:00:00Z', dt: 'tA', on: false, hours: H }])).get('1234');
  t('turned off', decide(off, Date.parse('2026-12-16T14:00:00Z'), opts), 'reminders off');
  const second = build([{ v: 1, c: '2222', k: 'sub', at: '2026-12-16T08:00:00Z', dt: 't', sub, on: true, hours: Object.assign({}, H, { weekday_start: '07:00', weekday_end: '09:00', weekday2_start: '17:00', weekday2_end: '00:00' }), tz: 'Europe/London' }]).get('2222');
  t('second window 23:30', decide(second, Date.parse('2026-12-16T23:30:00Z'), opts), 'send');
  t('between windows 12:00', decide(second, Date.parse('2026-12-16T12:00:00Z'), opts), 'outside home hours');
  const ny = build([{ v: 1, c: '3333', k: 'sub', at: '2026-12-16T08:00:00Z', dt: 't', sub, on: true, hours: H, tz: 'America/New_York' }]).get('3333');
  t('own time zone (12:00 UTC = 07:00 New York)', decide(ny, Date.parse('2026-12-16T12:00:00Z'), opts), 'send');
  t('own time zone (11:00 UTC = 06:00 New York)', decide(ny, Date.parse('2026-12-16T11:00:00Z'), opts), 'outside home hours');
  t('a bad endpoint is no phone', build([{ v: 1, c: '4444', k: 'sub', dt: 't', sub: { endpoint: 'https://evil.example/x', keys: { p256dh: 'a', auth: 'b' } } }]).has('4444'), false);
  t('test reminder', decide(off, Date.parse('2026-12-16T03:00:00Z'), Object.assign({ force: '1234' }, opts)), 'send');
  t('test reminder, someone else', decide(off, Date.parse('2026-12-16T12:00:00Z'), Object.assign({ force: '9999' }, opts)), 'not the test participant');
  t('workflow mode: 22:40 judged at 22:00', decide(p, Date.parse('2026-12-16T22:40:00Z'), Object.assign({ atHour: true }, opts)), 'send');
  t('workflow mode: 06:50 judged at 06:00', decide(p, Date.parse('2026-12-17T06:50:00Z'), Object.assign({ atHour: true }, opts)), 'outside home hours');
  console.log(bad ? `${bad} failed` : 'all rules ok');
  process.exit(bad ? 1 : 0);
}
if (process.env.SELFTEST) selfTest();

/* ---- the run ---- */
// a push the push service could not take (429 busy, 5xx its own error, or no answer at all) is worth sending once
// more; any other answer (404/410: the subscription has expired; 400/403: refused) would only come again
const tryAgain = e => { const code = e.statusCode || 0; return !code || code === 429 || code >= 500; };
const RETRY_UNTIL = 3 * MIN;                        // no second tries after this long (the workflow stops a run at 5 minutes)
async function once(key, opts, webpush) {
  const started = Date.now(), now = started;
  let read;
  try { read = await readRecords(opts.remindUrl, key); }
  catch (e) { console.error('Could not read the reminder page:', e.message); return { failed: true }; }
  const P = build(read.records), tally = {};
  let sent = 0, gone = 0, failed = 0;
  const send = p => webpush.sendNotification(p.sub, JSON.stringify(payload(p.sched && p.sched.lang, opts.appName, opts.appUrl)),
    { TTL: 1500, urgency: 'high', topic: 'homepulseCheckin', timeout: 15000 });
  const failedFor = e => {
    if (e.statusCode === 404 || e.statusCode === 410) gone++;
    else { failed++; console.error('A push failed:', e.statusCode || '', (e.body || e.message || '').toString().slice(0, 120)); }
  };
  // everyone due first; then, 5 seconds later, a second try for the pushes the push service could not take
  const again = [];
  for (const p of P.values()) {
    const why = decide(p, now, opts);
    tally[why] = (tally[why] || 0) + 1;
    if (why !== 'send' || opts.dry) continue;
    try { await send(p); sent++; }
    catch (e) { if (tryAgain(e)) again.push([p, e]); else failedFor(e); }
  }
  if (again.length) {
    console.error(`${again.length} push(es) did not get through; trying again`);
    if (Date.now() - started < RETRY_UNTIL) await wait(PUSH_RETRY_WAIT);
    for (const [p, first] of again) {
      if (Date.now() - started >= RETRY_UNTIL) { failedFor(first); continue; }
      try { await send(p); sent++; } catch (e) { failedFor(e); }
    }
  }
  console.log(`${new Date(now).toISOString()} records ${read.found} (unreadable ${read.unreadable}), participants ${P.size}:`,
    JSON.stringify(tally), `sent ${sent}, expired ${gone}, failed ${failed}${opts.dry ? ' (dry run)' : ''}`);
  return { sent, gone, failed };
}

async function main() {
  const config = fs.readFileSync(path.join(__dirname, '..', 'config.js'), 'utf8');
  const cfgVal = k => (config.match(new RegExp(k + ':\\s*"([^"]*)"')) || [])[1] || '';
  const cfgNum = k => { const m = config.match(new RegExp(k + ':\\s*(\\d+)')); return m ? +m[1] : null; };
  const priv = (process.env.VAPID_PRIVATE_KEY || '').trim();
  if (!/^[A-Za-z0-9_-]{43}$/.test(priv)) { console.error('VAPID_PRIVATE_KEY is missing or not a 43-character key'); process.exit(1); }
  const pub = cfgVal('vapidPublicKey');
  const webpush = require('web-push');
  webpush.setVapidDetails('mailto:s.mehraban2@swansea.ac.uk', pub, priv);
  const zone = cfgVal('timeZone') || STUDY_ZONE;
  const opts = {
    remindUrl: process.env.REMIND_URL || 'https://homepulse.swansea.ac.uk/app-test-remind/',
    appUrl: process.env.APP_URL || 'https://homepulse.swansea.ac.uk/app-test/',
    appName: cfgVal('appName') || 'HomePulse', gap: cfgNum('checkinGapMin') || 45, zone,
    endsAt: dayEndsAt(cfgVal('studyEnd'), zone), dry: process.env.DRY_RUN === '1', atHour: process.env.JUDGE_AT_HOUR === '1',
    force: /^\d{4}$/.test((process.env.FORCE_PARTICIPANT || '').trim()) ? process.env.FORCE_PARTICIPANT.trim() : ''
  };
  const key = privateFromVapid(priv);
  const r = await once(key, opts, webpush);
  process.exit(r.failed && !r.sent ? 1 : 0);
}
main().catch(e => { console.error(e.message); process.exit(1); });
