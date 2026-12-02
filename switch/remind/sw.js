/* HomePulse (SWITCH home comfort study) - the reminders page's service worker (scope /switch/remind/).
 * The check-in app itself lives on the University's CampusPress site (homepulse.swansea.ac.uk), which cannot have a
 * service worker; on Android and computers the reminders are received here instead. The sender
 * (switch/push/cp-send.js) sends a Declarative Web Push message ({ web_push: 8030, notification: { title, body,
 * navigate, lang, tag } }): Safari on iPhone shows those by itself, and this worker shows the same fields. A tap opens
 * the app on the University site. Nothing is stored here. */
const APP = /^https:\/\/(homepulse\.swansea\.ac\.uk\/|sites\.swansea\.ac\.uk\/homepulse\/)/;
const FALLBACK = 'https://homepulse.swansea.ac.uk/app-test/?from=push';

self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', e => e.waitUntil(self.clients.claim()));

self.addEventListener('push', e => {
  let m = null;
  try { m = e.data ? e.data.json() : null; } catch (err) {}
  const n = (m && m.notification) || {};
  const cy = n.lang === 'cy';
  const title = typeof n.title === 'string' && n.title ? n.title : (cy ? "HomePulse: sut mae'ch cartref yn teimlo?" : 'HomePulse: how does your home feel?');
  const url = typeof n.navigate === 'string' && APP.test(n.navigate) ? n.navigate : FALLBACK;
  // always show one: a push that shows nothing would count against the site
  e.waitUntil(self.registration.showNotification(title, {
    body: typeof n.body === 'string' ? n.body : '',
    tag: typeof n.tag === 'string' && n.tag ? n.tag : 'switch-checkin',
    renotify: true,
    lang: cy ? 'cy' : 'en-GB',
    icon: '../checkin/icon-192.png',
    badge: '../checkin/icon-192.png',
    data: { url }
  }));
});

self.addEventListener('notificationclick', e => {
  e.notification.close();
  const url = (e.notification.data && e.notification.data.url) || FALLBACK;
  e.waitUntil(self.clients.openWindow(url));
});
