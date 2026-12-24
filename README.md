# TekTitans

Skill tests, verified scores and jobs for freshers and experienced professionals. `client/` is the React app (Vite), `server/` is the Express + MongoDB API.

## SEO pages

The React app sets each page's title, canonical link and Google Jobs data (`JobPosting`) in the browser
(`client/src/components/Seo.jsx`). Link previews (WhatsApp, LinkedIn, X, Facebook) and many crawlers do not
run JavaScript, so the API also serves the public pages with those tags and a readable copy of the content
already in the HTML (`server/src/routes/prerender.js`):

| Path | What the HTML contains |
|---|---|
| `/` | Home copy, latest 6 jobs |
| `/jobs` | Latest 50 live jobs with links |
| `/jobs/<slug>-<id>` | Job title, company, details, `JobPosting` JSON-LD. Old `/jobs/<id>` links get a 301 to the keyword URL; missing jobs return 404; jobs past their last date are `noindex` without `JobPosting` |
| `/practice`, `/employers`, `/register` | Page copy |
| `/about`, `/contact`, `/privacy`, `/terms`, `/refund-policy` | Short summary of the page (full text is in `client/src/pages/info`) |
| `/faq`, `/blog`, `/blog/<slug>` | Full FAQ and article text from `content/` (shared with the React app), FAQPage / BlogPosting JSON-LD |
| `/pricing` | Plans and prices from the database |

Job URLs look like `/jobs/react-developer-acme-noida-6b13cc84bfe74919800dba2d`.
The `JobPosting` data is built in one place, `server/src/utils/jobPosting.js`, and also sent by `GET /api/jobs/:id` for the React page.
`jobPath()` in `client/src/utils.js` and `server/src/utils/seo.js` must build the same path.

### nginx (one-time, on the server)

The deploy workflow does this automatically with `deploy/setup-nginx-seo.sh` (backs up the config, runs `nginx -t`,
restores the backup on failure, and adds `SITE_URL` to `server/.env`). To do it by hand instead:

nginx serves `client/dist` itself, so these paths must be sent to the API. Add these blocks inside the
`server { ... }` for tektitans.in, above the `location /` block, then run `sudo nginx -t && sudo systemctl reload nginx`.
If the API is down, visitors still get the normal app.

```nginx
# Public pages: the API fills in SEO tags (server/src/routes/prerender.js)
location = /          { proxy_pass http://127.0.0.1:5000; include /etc/nginx/snippets/tektitans-seo.conf; }
location = /jobs      { proxy_pass http://127.0.0.1:5000; include /etc/nginx/snippets/tektitans-seo.conf; }
location = /practice  { proxy_pass http://127.0.0.1:5000; include /etc/nginx/snippets/tektitans-seo.conf; }
location = /employers { proxy_pass http://127.0.0.1:5000; include /etc/nginx/snippets/tektitans-seo.conf; }
location = /register  { proxy_pass http://127.0.0.1:5000; include /etc/nginx/snippets/tektitans-seo.conf; }
location ~ ^/(about|contact|privacy|terms|refund-policy|faq|pricing|blog)$ { proxy_pass http://127.0.0.1:5000; include /etc/nginx/snippets/tektitans-seo.conf; }
location ~ ^/(jobs|blog)/[^/]+$ { proxy_pass http://127.0.0.1:5000; include /etc/nginx/snippets/tektitans-seo.conf; }
location = /index.html { root /opt/tektitans/client/dist; }
```

`/etc/nginx/snippets/tektitans-seo.conf`:

```nginx
proxy_set_header Host $host;
proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
proxy_set_header X-Forwarded-Proto $scheme;
# API down or restarting: fall back to the plain app.
proxy_intercept_errors on;
error_page 502 503 504 = /index.html;
```

Check it worked (should print the job title, not the generic one):

```bash
curl -s https://tektitans.in/practice | grep -o '<title>.*</title>'
```

`server/.env` needs `SITE_URL=https://tektitans.in`. Set `CLIENT_DIST` only if the build is not at `../client/dist` from `server/`.

### After deploying

1. Google Search Console: add `tektitans.in` (Domain property), submit `https://tektitans.in/sitemap.xml`, and use URL Inspection → Request indexing for `/`, `/jobs` and a few job pages.
2. Test a job page in Google's Rich Results Test (should show "Job posting").
3. Paste a job link into the LinkedIn Post Inspector to refresh its cached preview.

## Business details, contact form and analytics

- Phone, address, registered name and grievance officer for the About, Contact and legal pages live in
  `client/src/data/business.js`. Empty values are not shown.
- The Contact form posts to `/api/contact`, which emails `CONTACT_TO` (else `SUPPORT_EMAIL`, else info@tektitans.in), 5 messages an hour per visitor.
- Google Analytics 4: the measurement ID is set in `.github/workflows/deploy.yml` (a repository variable `GA_MEASUREMENT_ID`
  overrides it). Signed-in pages are not tracked. The GA stream has "page changes based on browser history" turned off
  because the app sends its own page views.

## FAQ and blog

FAQ answers are in `content/faq.json`; blog posts are in `content/blog.json` (newest date first). A post's `body` is a list of
lines: `## ` heading, `### ` subheading, `- ` list item, anything else a paragraph. `skill` picks the test the post links to.
Both the React app and the API read these files, so a change shows on the site and to crawlers after the next deploy.
New posts are added to sitemap.xml automatically.
