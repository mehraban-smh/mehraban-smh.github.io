"""The HomePulse check-in app, the race board and the research team page as CampusPress page contents.
usage: python make_cpapp.py <switch folder> <site base url> <out folder> [--form=3] [--fields=10,11,12,13,14,16,19]
                            [--remkey=<file with the reminder public key>] [--remind-page=<the Android reminders page>]

<site base url> is the CampusPress site, e.g. https://homepulse.swansea.ac.uk/ ; the pages it expects next to the app:
  app-test/         the app (out/app-page.html)
  app-test-store/   the HomePulse form, [formidable id=3]: the app posts its entries there
  app-test-race/    [formresults id=3 fields="14"] and the race board (out/race-page.html): anonymous runners only
  app-test-remind/  [formresults id=3 fields="16"]: the locked reminder records, for the reminder sender
  app-test-mine/    two Formidable Views of the form: a participant's own entries for the right lock (?k=), and
                    whether a participant (?who=) has locked entries at all; the app reads them back from there
  app-test-team/    private: [formresults id=3] and the team page (out/team-page.html)

The app's own files (switch/checkin, config.js, switch-api.js) are used as they are. switch-cp.js replaces the database
calls, and cp-app.js (put into app.js just before the app starts) adapts the reminders (Declarative Web Push on
iPhone, the reminders page on Android). Styles and scripts go into the page gzipped and base64-encoded: WordPress
changes characters such as "&" in a page's scripts, and the app is too big to go in as it is. A short loader unpacks
them and adds them to the page in the order index.html loads them, as ordinary scripts."""
import sys, re, io, os, json, gzip, base64

SRC, BASE, OUT = sys.argv[1:4]
opts = dict(a[2:].split('=', 1) for a in sys.argv[4:] if a.startswith('--') and '=' in a)
FORM = int(opts.get('form', '3'))
FIELDS = dict(zip(['kind', 'participant', 'device', 'data', 'race', 'reminder', 'lock'], [int(x) for x in opts.get('fields', '10,11,12,13,14,16,19').split(',')]))
HERE = os.path.dirname(os.path.abspath(__file__))
BASE = BASE.rstrip('/') + '/'
rd = lambda p: io.open(p, encoding='utf-8').read().replace('\r\n', '\n')
os.makedirs(OUT, exist_ok=True)
REMKEY = rd(opts.get('remkey', os.path.join(HERE, 'remkey.pub'))).strip()
assert re.fullmatch(r'[A-Za-z0-9_-]{87}', REMKEY), 'the reminder public key (65 bytes, base64url)'
REMIND_PAGE = opts.get('remind-page', 'https://mehraban.uk/switch/remind/')
ICON_URL = opts.get('icon', 'https://sites.swansea.ac.uk/homepulse/files/2026/12/homepulse-icon-192.jpg')

# ---- the configuration: the study's, with CampusPress in place of the database (the push key stays) ----
conf = rd(os.path.join(SRC, 'config.js'))
for k, v in [('supabaseUrl', 'cp'), ('supabaseAnonKey', 'cp')]:
    conf, n = re.subn(r'(%s:\s*)"[^"]*"' % k, r'\g<1>"%s"' % v, conf)
    assert n == 1, k
assert re.search(r'vapidPublicKey:\s*"[A-Za-z0-9_-]{87}"', conf), 'the push key'
ver = re.search(r'appVersion:\s*"([^"]+)"', conf).group(1)
conf, n = re.subn(r'appVersion:\s*"[^"]+"', 'appVersion: "%s-cp", cp: %s' % (ver, json.dumps(
    {'store': '../app-test-store/', 'race': '../app-test-race/', 'mine': '../app-test-mine/', 'fields': FIELDS, 'remKey': REMKEY, 'remindPage': REMIND_PAGE})), conf)
assert n == 1

# ---- the app: index.html's body, its styles and scripts in order ----
html = rd(os.path.join(SRC, 'checkin', 'index.html'))
head = html[html.index('<head>'):html.index('</head>')]
body = html[html.index('<body>') + 6:html.index('</body>')]
css_files = re.findall(r'<link rel="stylesheet" href="([\w.-]+\.css)\?v=\d+">', head)
assert css_files == ['app.css', 'art.css', 'game.css'], css_files
js_files = re.findall(r'<script src="([\w./-]+\.js)\?v=\d+"></script>', head + body)
assert js_files == ['../config.js', '../switch-api.js', 'icons.js', 'i18n.js', 'questions.js', 'game.js', 'app.js'], js_files
fonts = re.findall(r'<link rel="stylesheet" href="(https://fonts\.googleapis\.com/[^"]+)">', head)
assert len(fonts) == 1
stage = re.sub(r'<script[^>]*>.*?</script>', '', body, flags=re.S)
stage = re.sub(r'<!--.*?-->', '', stage, flags=re.S).strip()
assert stage.startswith('<div class="stage">') and 'id="screen"' in stage

app = rd(os.path.join(SRC, 'checkin', 'app.js'))
sw_line = "if('serviceWorker' in navigator){ navigator.serviceWorker.register('sw.js').catch(()=>{}); }\n"
assert app.count(sw_line) == 1
app = app.replace(sw_line, rd(os.path.join(HERE, 'cp-app.js')) + '\n')

# iPhone reminders here come by Declarative Web Push (no service worker on this site), which needs iOS 18.4, not 16.4:
# the app's texts (and their Welsh, whose keys are the English texts) say so
def ios184(code, n):
    out, k = re.subn(r'iOS(&nbsp;| )16\.4', r'iOS\g<1>18.4', code)
    assert k == n, (n, k)
    return out
app = ios184(app, 2)

parts = []
for f in css_files:
    css = rd(os.path.join(SRC, 'checkin', f))
    assert 'url(' not in css.replace('url(data:', '').replace("url('data:", '').replace('url("data:', ''), f + ' has a url()'
    parts.append({'t': 'css', 'c': css})
parts.append({'t': 'css', 'c': rd(os.path.join(HERE, 'cp.css'))})
for f in js_files:
    if f == '../config.js': code = conf
    elif f == 'app.js': code = app
    elif f == 'i18n.js': code = ios184(rd(os.path.join(SRC, 'checkin', f)), 4)
    else: code = rd(os.path.join(SRC, 'checkin', f) if not f.startswith('../') else os.path.join(SRC, f[3:]))
    parts.append({'t': 'js', 'n': f, 'c': code})
    if f == '../switch-api.js':
        parts.append({'t': 'js', 'n': 'switch-cp.js', 'c': rd(os.path.join(HERE, 'switch-cp.js'))})
bundle = json.dumps(parts, ensure_ascii=False, separators=(',', ':')).encode('utf-8')
z = base64.b64encode(gzip.compress(bundle, 9)).decode('ascii')


def packed(code, extra=''):
    """a script WordPress leaves alone: only letters, digits, + / = in an attribute; unpacked (UTF-8) and run"""
    b = base64.b64encode(code.encode('utf-8')).decode('ascii')
    return ('<script%s data-b="%s">(0,eval)(new TextDecoder().decode(Uint8Array.from(atob(document.currentScript.dataset.b),'
            'function(c){return c.charCodeAt(0)})))</script>' % (extra, b))


loader = r"""(function () {
  var me = document.currentScript, root = document.getElementById('hp-root');
  if (!root) return;
  if (root.parentNode !== document.body) document.body.insertBefore(root, document.body.firstChild);
  Array.prototype.forEach.call(document.querySelectorAll('link[rel="stylesheet"], style'), function (s) {
    if (!root.contains(s) && !/admin-bar|dashicons/.test((s.id || '') + ' ' + (s.href || ''))) s.disabled = true;
  });
  document.body.className = Array.prototype.filter.call(document.body.classList, function (c) { return /^(admin-bar|logged-in|customize-support)$/.test(c); }).join(' ');
  /* Added to the Home Screen, the page opens as the HomePulse app (needed on iPhone for its reminders): the name,
     the icon and a web app manifest for the address it is opened at (iOS 26 needs none of this; 18.4 to 18.x do). */
  function tag(n, a) { var e = document.createElement(n); for (var k in a) e.setAttribute(k, a[k]); document.head.appendChild(e); }
  var icon = 'ICON_URL', here = location.origin + location.pathname.replace(/[^/]*$/, '');
  tag('meta', { name: 'apple-mobile-web-app-capable', content: 'yes' });
  tag('meta', { name: 'mobile-web-app-capable', content: 'yes' });
  tag('meta', { name: 'apple-mobile-web-app-title', content: 'HomePulse' });
  tag('meta', { name: 'apple-mobile-web-app-status-bar-style', content: 'default' });
  tag('meta', { name: 'theme-color', content: '#FFFFFF' });
  tag('link', { rel: 'apple-touch-icon', href: icon });
  tag('link', { rel: 'manifest', href: 'data:application/manifest+json,' + encodeURIComponent(JSON.stringify({ name: 'HomePulse', short_name: 'HomePulse',
    id: here, start_url: here, scope: here, display: 'standalone', lang: 'en-GB', background_color: '#FFFFFF', theme_color: '#FFFFFF',
    icons: [{ src: icon, sizes: '192x192', type: 'image/jpeg', purpose: 'any' }] })) });
  var screen = document.getElementById('screen');
  function fail() { if (screen) screen.innerHTML = '<p class="note" style="padding:24px">This page needs a newer browser. Please update your phone, or open the link in Safari or Chrome.</p>'; }
  if (!window.DecompressionStream || !window.TextDecoder) return fail();
  var bin = atob(me.getAttribute('data-z')), bytes = new Uint8Array(bin.length);
  for (var i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  new Response(new Blob([bytes]).stream().pipeThrough(new DecompressionStream('gzip'))).text().then(function (txt) {
    JSON.parse(txt).forEach(function (p) {
      var el = document.createElement(p.t === 'css' ? 'style' : 'script');
      el.textContent = p.c;
      (p.t === 'css' ? root : document.body).appendChild(el);
    });
  }).catch(function (e) { fail(); if (window.console) console.error(e); });
})();"""

theme_off = """<style>
  body > #page, body > #modal-slide-in-menu, body > #modal-search { display: none !important; }
  body { margin: 0 !important; padding: 0 !important; }
  #hp-root .hp-wait { padding: 48px 24px; text-align: center; font: 600 1rem system-ui, sans-serif; color: #5b6673; }
</style>"""
stage = stage.replace('<div class="screen" id="screen">', '<div class="screen" id="screen"><p class="hp-wait">Loading HomePulse</p>', 1)

page = '\n'.join([
    '<!-- wp:html -->',
    '<div id="hp-root">',
    '<link href="%s" rel="stylesheet">' % fonts[0],
    theme_off,
    stage,
    packed(loader.replace('ICON_URL', ICON_URL), ' data-z="%s"' % z),
    '</div>',
    '<!-- /wp:html -->',
]) + '\n'
io.open(os.path.join(OUT, 'app-page.html'), 'w', encoding='utf-8', newline='\n').write(page)

team = '\n'.join([
    '<!-- wp:shortcode -->[formresults id=%d]<!-- /wp:shortcode -->' % FORM,
    '<!-- wp:html -->',
    '<div id="hp-team"></div>',
    packed(rd(os.path.join(HERE, 'team.js'))),
    '<!-- /wp:html -->',
]) + '\n'
io.open(os.path.join(OUT, 'team-page.html'), 'w', encoding='utf-8', newline='\n').write(team)

race = '\n'.join([
    '<!-- wp:shortcode -->[formresults id=%d fields="%d"]<!-- /wp:shortcode -->' % (FORM, FIELDS['race']),
    '<!-- wp:html -->',
    '<div id="hp-race"></div>',
    packed(rd(os.path.join(HERE, 'race.js'))),
    '<!-- /wp:html -->',
]) + '\n'
io.open(os.path.join(OUT, 'race-page.html'), 'w', encoding='utf-8', newline='\n').write(race)

for name in ('app-page.html', 'team-page.html', 'race-page.html'):
    t = io.open(os.path.join(OUT, name), encoding='utf-8').read()
    # what WordPress's filters could change outside the packed parts: no "&" (other than the fonts link) and no "--"
    outside = re.sub(r'data-[bz]="[^"]*"', '', t).replace(fonts[0], '')
    assert '&' not in re.sub(r'&(\w+|#\d+);', '', outside), name + ': a bare & outside the packed parts'
print('app page %d characters (bundle %d bytes, gzipped %d); team page %d characters' % (
    len(page), len(bundle), len(z) * 3 // 4, len(team)))
