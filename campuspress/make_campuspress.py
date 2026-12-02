"""The study page (switch/index.html) as the content of one CampusPress page, looking exactly like the website.
usage: python make_campuspress.py <switch/index.html> <icon url on CampusPress> <out .html> [--img=name=url ...]
                                  [--app=<the check-in app on this site>] [--team=<the research team page>]

The page's own style sheet and scripts go in a Custom HTML block. As the page loads, a short script moves the study page
out of the theme's layout (to the top of <body>) and the theme's header, title banner and footer are hidden, so only the
study page shows, as on mehraban.uk/switch. The links into the app (checkin/...) go to the check-in app on this
site (--app), and the research-team sign-in (dashboard/) to the site's sign-in, then the research team page (--team)."""
import sys, re, io

SRC, ICON, OUT = sys.argv[1:4]
# --img name=url: a picture of the page (img/name) as it is in the CampusPress media library
IMGS = dict(a[len('--img='):].split('=', 1) for a in sys.argv[4:] if a.startswith('--img='))
OPTS = dict(a[2:].split('=', 1) for a in sys.argv[4:] if a.startswith('--') and not a.startswith('--img='))
APP = OPTS.get('app', 'https://homepulse.swansea.ac.uk/app-test/')
TEAM = OPTS.get('team', 'https://sites.swansea.ac.uk/homepulse/app-test-team/')
assert APP.endswith('/') and '&' not in APP + TEAM
# signing in on the site (the University login), then the team page; already signed in, straight to the team page
from urllib.parse import quote
TEAM_SIGNIN = TEAM.rstrip('/').rsplit('/', 1)[0] + '/wp-login.php?redirect_to=' + quote(TEAM, safe='')
s = io.open(SRC, encoding='utf-8').read().replace('\r\n', '\n')

head = s[s.index('<head>'):s.index('</head>')]
body = s[s.index('<body>') + len('<body>'):s.index('</body>')]
fonts = re.findall(r'<link href="https://fonts\.googleapis\.com/css2[^>]*>', head)
assert len(fonts) == 1
scripts = re.findall(r'<script>.*?</script>', head, flags=re.S)
assert len(scripts) == 1, len(scripts)
lang_script = scripts[0]
styles = re.findall(r'<style>.*?</style>', head, flags=re.S)
assert len(styles) == 1
style = styles[0]

# the closing script of the body (FAQ answers, navigation) stays where it is, after the page
tail = re.findall(r'<script>.*?</script>\s*$', body, flags=re.S)
assert len(tail) == 1
body_html = body[:body.rindex(tail[0])]
tail_script = tail[0].strip()

# HTML comments out (WordPress turns "--" in text into dashes; they are notes for the source only)
body_html = re.sub(r'<!--.*?-->', '', body_html, flags=re.S)

# the thin bar at the very top (back to mehraban.uk, and "Questions about the study? Email the team"): not on the
# university page (the website keeps it; the email link is also in the page's Contact section)
body_html, n_bar = re.subn(r'<div class="site">\s*<div class="wrap">.*?</div>\s*</div>\s*', '', body_html, count=1, flags=re.S)
assert n_bar == 1, 'top bar not found'
assert 'mehraban.uk/">&larr;' not in body_html

# links into the app (checkin/, checkin/?start=join ...) and the research-team sign-in: to this site
n_app = body_html.count('href="checkin/')
body_html = body_html.replace('href="checkin/', 'href="' + APP)
assert body_html.count('href="dashboard/"') == 1
body_html = body_html.replace('href="dashboard/"', 'href="' + TEAM_SIGNIN + '"')
n_icon = body_html.count('src="checkin/icon-192.png"')
body_html = body_html.replace('src="checkin/icon-192.png"', 'src="' + ICON + '"')
for name, url in IMGS.items():
    assert body_html.count('src="img/' + name + '"') == 1, name
    body_html = body_html.replace('src="img/' + name + '"', 'src="' + url + '"')
assert 'href="checkin/' not in body_html and 'src="checkin/' not in body_html and 'href="dashboard/' not in body_html
assert 'src="img/' not in body_html, 'a picture of the page is not in the media library yet'
old_sel = """document.querySelectorAll('a[href^="checkin/"]')"""
assert lang_script.count(old_sel) == 1
lang_script = lang_script.replace(old_sel, """document.querySelectorAll('a[href^="%s"]')""" % APP)

# hide the theme around the page; the study page's own style sheet does the rest
theme_off = """<style>
  /* CampusPress: only the study page shows (moved to the top of <body> by the script below); the theme's header,
     title banner, footer and pop-up menus are hidden. */
  body > #page, body > #modal-slide-in-menu, body > #modal-search { display: none !important; }
  body { margin: 0 !important; padding: 0 !important; }
</style>"""
move = """<script>
/* CampusPress: move the study page out of the theme's layout, to the top of <body> */
(function () {
  var r = document.getElementById('hp-root'); if (!r) return;
  if (r.parentNode !== document.body) document.body.insertBefore(r, document.body.firstChild);
  // only the study page's own styles, as on the website: the theme's and plugins' style sheets are switched off on this
  // page (the admin bar's stay, for a signed-in editor), and so are the theme's body classes (heading lines and so on)
  Array.prototype.forEach.call(document.querySelectorAll('link[rel="stylesheet"], style'), function (s) {
    if (!r.contains(s) && !/admin-bar|dashicons/.test((s.id || '') + ' ' + (s.href || ''))) s.disabled = true;
  });
  document.body.className = Array.prototype.filter.call(document.body.classList, function (c) { return /^(admin-bar|logged-in|customize-support)$/.test(c); }).join(' ');
})();
</script>"""

import base64


def packed(script):
    """WordPress's content filters change characters such as "&" inside a script; packed, the script holds only letters,
    digits, + / = in an attribute, and is unpacked (UTF-8) and run in the page's global scope as before."""
    code = re.sub(r'^<script>|</script>$', '', script.strip())
    b = base64.b64encode(code.encode('utf-8')).decode('ascii')
    return ('<script data-b="%s">(0,eval)(new TextDecoder().decode(Uint8Array.from(atob(document.currentScript.dataset.b),'
            'function(c){return c.charCodeAt(0)})))</script>' % b)


lang_script, move, tail_script = packed(lang_script), packed(move), packed(tail_script)

content = '\n'.join([
    '<!-- wp:html -->',
    '<div id="hp-root">',                     # the page's fonts, style sheets and language script go inside it, so they stay on
    fonts[0],
    style,
    theme_off,
    lang_script,
    body_html.strip(),
    '</div>',
    move,
    tail_script,
    '<!-- /wp:html -->',
]) + '\n'
io.open(OUT, 'w', encoding='utf-8', newline='\n').write(content)
print('wrote', OUT, len(content), 'characters;', n_app, 'app links;', n_icon, 'icon')
