#!/usr/bin/env bash
# One-time (idempotent) server setup for the SEO pages, run by .github/workflows/deploy.yml.
# 1. Adds SITE_URL to server/.env if missing.
# 2. Sends /, /jobs, /jobs/<slug>, /practice, /employers, /register and the info pages
#    (/about, /contact, /privacy, /terms, /refund-policy, /faq, /pricing, /blog, /blog/<slug>) from nginx to the API
#    (server/src/routes/prerender.js). Backs up the site config, checks it with `nginx -t`
#    and restores the backup if the check fails. Never fails the deploy.
# 3. Turns on gzip for JS, CSS, JSON and SVG (nginx compresses only HTML by default).
set -u
APP_DIR=/opt/tektitans
MARK="# tektitans-seo"
# Bump when the list of locations changes: an older block is replaced with the new one.
VERSION="v3"

# --- SITE_URL ---------------------------------------------------------------
ENV_FILE="$APP_DIR/server/.env"
if [ -f "$ENV_FILE" ] && ! grep -q '^SITE_URL=.\+' "$ENV_FILE"; then
  sed -i '/^SITE_URL=$/d' "$ENV_FILE"
  echo 'SITE_URL=https://tektitans.in' >> "$ENV_FILE"
  echo "Added SITE_URL to server/.env"
fi

# --- nginx ------------------------------------------------------------------
if ! command -v nginx >/dev/null || ! sudo -n true 2>/dev/null; then echo "nginx SEO: no nginx or no sudo, skipped"; exit 0; fi
GZIP_CONF=/etc/nginx/conf.d/tektitans-gzip.conf
if [ ! -f "$GZIP_CONF" ]; then
  sudo tee "$GZIP_CONF" >/dev/null <<'EOF'
# Written by deploy/setup-nginx-seo.sh
gzip_types text/css application/javascript text/javascript application/json image/svg+xml;
gzip_vary on;
gzip_min_length 1024;
EOF
  if sudo nginx -t 2>&1; then
    sudo systemctl reload nginx && echo "nginx gzip: on for JS and CSS"
  else
    echo "nginx gzip: config test failed, removed"
    sudo rm -f "$GZIP_CONF"
  fi
fi

CONF=$(sudo grep -lE 'server_name[^;]*tektitans\.in' /etc/nginx/sites-enabled/* /etc/nginx/conf.d/*.conf 2>/dev/null | head -1)
if [ -z "$CONF" ]; then echo "nginx SEO: site config not found, skipped"; exit 0; fi
CONF=$(readlink -f "$CONF")
if sudo grep -q "$MARK $VERSION" "$CONF"; then echo "nginx SEO: already set up ($CONF)"; exit 0; fi

BACKUP="$CONF.bak-seo-$(date +%Y%m%d%H%M%S)"
sudo cp "$CONF" "$BACKUP"

sudo tee /etc/nginx/snippets/tektitans-seo.conf >/dev/null <<'EOF'
# Used by the tektitans-seo locations (deploy/setup-nginx-seo.sh)
proxy_set_header Host $host;
proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
proxy_set_header X-Forwarded-Proto $scheme;
# API down or restarting: fall back to the plain app.
proxy_intercept_errors on;
error_page 502 503 504 = /index.html;
EOF

# Insert the locations before "location / {" in the HTTPS server block, using the API address nginx already proxies to.
sudo python3 - "$CONF" "$MARK" "$VERSION" <<'PY'
import re, sys
path, mark, version = sys.argv[1], sys.argv[2], sys.argv[3]
s = open(path).read()
# Remove an older tektitans-seo block, if any, so it can be written again with the current locations.
s = re.sub(r'[ \t]*' + re.escape(mark) + r'\b.*?# end tektitans-seo\n\n?', '', s, flags=re.S)
m = re.search(r'location\s+[^{]*(?:/api|sitemap)[^{]*\{[^}]*?proxy_pass\s+(https?://[^/;\s]+)', s)
upstream = m.group(1) if m else 'http://127.0.0.1:5000'
# Certbot adds "listen 443" at the end of the server block, so start from the "server {" before it.
tls = s.find('listen 443')
starts = [m.start() for m in re.finditer(r'\bserver\s*\{', s) if tls < 0 or m.start() < tls]
start = starts[-1] if starts else 0
loc = re.compile(r'^([ \t]*)location\s+/\s*\{', re.M).search(s, start)
if not loc:
    print('nginx SEO: no "location / {" found, skipped'); sys.exit(3)
ind = loc.group(1)
inc = 'include /etc/nginx/snippets/tektitans-seo.conf;'
lines = [f'{mark} {version}: public pages get their SEO tags from the API (server/src/routes/prerender.js)']
for l in ['location = /', 'location = /jobs', 'location = /practice', 'location = /employers', 'location = /register',
          'location ~ ^/(about|contact|privacy|terms|refund-policy|faq|pricing|blog)$', 'location ~ ^/(jobs|blog)/[^/]+$']:
    lines.append(f'{l} {{ proxy_pass {upstream}; {inc} }}')
block = ''.join(f'{ind}{l}\n' for l in lines) + f'{ind}# end tektitans-seo\n\n'
open(path, 'w').write(s[:loc.start()] + block + s[loc.start():])
print(f'nginx SEO: added locations to {path} (API at {upstream})')
PY
rc=$?
if [ $rc -ne 0 ]; then sudo cp "$BACKUP" "$CONF"; exit 0; fi

if sudo nginx -t 2>&1; then
  sudo systemctl reload nginx && echo "nginx SEO: reloaded"
else
  echo "nginx SEO: config test failed, restoring $BACKUP"
  sudo cp "$BACKUP" "$CONF"
  sudo nginx -t && sudo systemctl reload nginx
fi
exit 0
