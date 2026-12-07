# Deploying Chaufer

Written for whoever is doing the deploy — you now, or whoever inherits this.
It assumes nothing about the stack beyond being able to use a dashboard and a
terminal.

Companion file: [`render.yaml`](render.yaml) is the blueprint. This document is
the order to do things in and the things that will bite.

---

## 1. The shape of it

| Piece | Lives on | Why there |
|---|---|---|
| API (Fastify) | Render Web Service, Docker | Long-lived process, `backend/Dockerfile` |
| Queue worker | Render Background Worker, same image | Holds the repeatable jobs |
| Redis | Render Key Value | Rate limiting + BullMQ |
| MongoDB | **MongoDB Atlas** | Render has no managed Mongo; the code needs transactions, so it needs a replica set |
| Traveller site | Cloudflare Pages ← `frontend/` | `public/_redirects` is already written for Pages |
| Admin console | Cloudflare Pages ← `backend/admin/` | Separate site; the API serves no static files |
| Images | Cloudflare R2 | S3-compatible; no code change |

Roughly $21/month on Render (three services at `starter`), plus Atlas and
Cloudflare, which both start free.

### The worker is not optional

It runs the outbox every 5 minutes (all booking and enquiry email), retention
at 03:30, and the **overdue trek check-in sweep every 10 minutes**.

That last one is a safety alarm: it is the thing that notices a guide has *not*
checked in. Without the worker, the API still answers and still takes bookings,
so nothing looks broken — while no email sends and no alarm ever fires. If you
are cutting cost, cut somewhere else.

---

## 2. Two phases

You can deploy before you own a domain. You just need to know what that costs,
so you don't spend an afternoon debugging the part that is working as designed.

### Phase one — platform URLs

`chaufer-api.onrender.com`, `chaufer.pages.dev`, `chaufer-admin.pages.dev`.
`COOKIE_DOMAIN` stays **empty** (the blueprint already sets it that way —
`.onrender.com` is a public suffix and a browser will refuse a cookie set on
one, which breaks sign-in harder than leaving it blank).

**Works in phase one:** the API, Atlas, the seed, the worker and its repeatable
jobs, every public content endpoint, enquiry submission and the outbox email
that follows, both static sites, deep links and refreshes, image upload to R2.
That is nearly everything, and it is enough to prove the infrastructure.

**Does not work, and is not a bug:** staying signed in. You can sign in to the
admin console, and it will work for about fifteen minutes — then the access
token expires, the browser refuses to send the refresh cookie back, and you are
signed out. Customer accounts behave the same way, and the customer CSRF cookie
cannot be read at all.

This is because the frontend and API are *different sites* while they are on
platform subdomains: `*.pages.dev` and `*.onrender.com` are both on the Public
Suffix List, so the `SameSite=Lax` session cookies are never returned. Nothing
in the code is wrong and nothing needs loosening to `SameSite=None`.

So: use phase one to prove the plumbing. Don't judge auth on it, and don't let
anyone else near it.

### Phase two — your domain

When the domain is ready, three env vars and some DNS. No code, no redeploy of
anything but the env group:

1. `COOKIE_DOMAIN=.chaufer.com` — with the leading dot
2. `CORS_ORIGINS=https://chaufer.com,https://admin.chaufer.com`
3. `API_PUBLIC_URL` / `SITE_PUBLIC_URL` → the real hosts
4. `VITE_API_URL=https://api.chaufer.com/api/v1` on both Pages projects, then
   rebuild them (it is baked in at build time, not read at runtime)

Then re-run the sign-in check below. That is the moment auth actually gets
tested.

---

## 2b. The domain layout, for when you get there

Put everything under one apex domain. Not a preference; the alternative is the
phase-one behaviour above, permanently.

| Host | Points at |
|---|---|
| `chaufer.com` | Cloudflare Pages — traveller site |
| `admin.chaufer.com` | Cloudflare Pages — admin console |
| `api.chaufer.com` | Render — custom domain on `chaufer-api` |
| `media.chaufer.com` | Cloudflare R2 bucket custom domain |

**Why it has to be one apex.** The auth cookies are `SameSite=Lax`. On the
platform subdomains — `*.pages.dev` and `*.onrender.com` — the frontend and API
are *different sites*, because both of those are on the Public Suffix List. The
browser will not send the refresh cookie back. Sign-in appears to work, then
silently stops. Subdomains of one apex are same-site, so `Lax` keeps working
and nothing has to be loosened to `SameSite=None`.

Then set `COOKIE_DOMAIN=.chaufer.com` — **with the leading dot**. The customer
CSRF cookie is read by script on the frontend origin, and script on
`chaufer.com` cannot read a cookie owned by `api.chaufer.com`. Without the dot,
sign-out and token refresh fail with a CSRF error.

---

## 3. Order of operations

### a. MongoDB Atlas

1. Create a cluster. M0 (free) is fine to start; **move off it before real
   bookings** — no backups, and booking records are not something to keep
   somewhere with no restore.
2. Database user scoped to this database only. Not an admin user.
3. Network access: Render does not publish fixed egress IPs on these plans, so
   either allow `0.0.0.0/0` (the database user and password are then the only
   control — use a long generated password) or add Render's static outbound IPs
   if your plan has them.
4. Copy the `mongodb+srv://…` string. It is `MONGODB_URI`.

### b. Cloudflare R2

1. Create a bucket, e.g. `chaufer-media`.
2. Attach a custom domain — `media.chaufer.com`. That URL becomes
   `S3_PUBLIC_BASE_URL`, and it is written into content records, so changing it
   later does not rewrite what is already stored. Pick it once.
3. Create an R2 API token (Object Read & Write). The endpoint is
   `https://<account-id>.r2.cloudflarestorage.com`, and the region is literally
   `auto`.

### c. Render

There is a small chicken-and-egg here: Render needs the frontend's origin for
`CORS_ORIGINS`, and the frontend needs Render's URL for `VITE_API_URL`. Render
first — its URL is predictable from the service name
(`chaufer-api.onrender.com`), so you can fill the Pages side in straight after
and come back for `CORS_ORIGINS`.

1. Dashboard → **New → Blueprint**, point it at this repo. It reads
   `render.yaml` and creates all three services.
2. It will prompt for every `sync: false` variable. Have the Atlas string, the
   R2 credentials and the SMTP app password to hand. For the URL variables in
   phase one, use the platform hostnames:
   - `API_PUBLIC_URL=https://chaufer-api.onrender.com`
   - `SITE_PUBLIC_URL=https://chaufer.pages.dev`
   - `CORS_ORIGINS=https://chaufer.pages.dev,https://chaufer-admin.pages.dev`

   `CORS_ORIGINS` cannot be left empty — production boot refuses to start
   without it, by design. A Pages subdomain is just `<project-name>.pages.dev`,
   so name your two Pages projects now and type the URLs in; correct them after
   step (e) if Cloudflare hands you something different.
3. Check the Key Value instance shows **`noeviction`** and persistence on. The
   blueprint sets both, but it is worth seeing. An evicting Redis deletes
   queued jobs under memory pressure — a booking confirmation that is never
   sent, with no error anywhere.
4. *(Phase two)* Add the custom domain `api.chaufer.com` to `chaufer-api`.

### d. Seed, once

Open a shell on `chaufer-api` and run:

```sh
node scripts/seed.js
```

> **Run this once, by hand. Never in a deploy hook.**
>
> `scripts/seed.js` upserts the catalogue with `$set`, so running it after
> someone has edited a journey in the CMS silently reverts their edit, on every
> deploy, with no warning and no undo. The *pages* it creates use
> `$setOnInsert` and are safe — the catalogue is not.

Then create the first admin:

```sh
node scripts/create-admin.js --email you@yourdomain --name "Your Name" --role super_admin
```

### e. Cloudflare Pages × 2

| | Traveller site | Admin console |
|---|---|---|
| Root directory | `frontend` | `backend/admin` |
| Build command | `npm run build` | `npm run build` |
| Output | `dist` | `dist` |
| Env | `VITE_API_URL=https://api.chaufer.com/api/v1` | same |

Then: **put Cloudflare Access in front of the admin site.** Free for small
teams, and it means the staff console is not reachable by the open internet
just because it happens to have a login form.

### f. If you proxy the API through Cloudflare (orange cloud)

Worth doing — free WAF and DDoS in front of Render. One rule you must add:

> Skip security checks for `/api/v1/webhooks/*`.

The Razorpay webhook is a server-to-server POST with no browser fingerprint.
Bot Fight Mode will challenge it and you will lose payment confirmations with
no obvious cause.

Caching is already correct without you doing anything: `/page-content` sets
`max-age=60, stale-while-revalidate=300` so the CDN caches your CMS copy, and
every admin and account route sets `no-store`.

---

## 4. Verify, in this order

Do not skip to the end. Each step rules out the previous one as the cause.

```sh
curl https://api.chaufer.com/health          # liveness only
curl https://api.chaufer.com/ready           # also checks MongoDB
curl https://api.chaufer.com/api/v1/journeys # returns the seeded catalogue
```

Then, in a browser:

- [ ] Load `chaufer.com`. Deep-link to `/journeys/bir-billing-trek` and
      **refresh** — that is what `_redirects` is for.
- [ ] Sign in to the admin console. It should accept your password and load the
      dashboard.
      - **Phase one:** you *will* be signed out on reload. Expected — see
        section 2. Do your checks within one session.
      - **Phase two:** sign in, **then refresh**. Still signed in means the
        cookie domain is right. Signed out means it is wrong — leading dot,
        section 2.
- [ ] Edit a headline under **Pages** in the CMS, publish, reload the site.
- [ ] Upload an image in the CMS. It should land in R2 and serve from
      `media.chaufer.com`.
- [ ] Submit an enquiry from the site. An email should arrive within ~5
      minutes — that gap is the outbox interval, and it proves the worker runs.
- [ ] Render dashboard → `chaufer-worker` logs. You should see the repeatable
      jobs firing on schedule. If this is silent, nothing above about email is
      actually working.

`/health` is liveness only. Do not point a health check at it, or a database
outage reads as healthy — which is why the blueprint uses `/ready`.

---

## 5. Still blocking a public launch

These are not deployment steps. They are the reasons not to send customers at
it yet.

- [ ] **Razorpay keys and webhook.** Nothing can be charged. Point the webhook
      at `https://api.chaufer.com/api/v1/webhooks/razorpay`, subscribe to
      `payment.captured` and `order.paid`.
- [ ] **Legal pages.** `frontend/src/data/legal.js` has placeholders that
      render in amber. Terms, cancellation and refund are the ones that matter —
      taking a booking against a placeholder cancellation policy is a dispute
      you cannot win.
- [ ] **Photographs.** The site runs on stock. Five known-wrong images were
      replaced with verified ones, but none of them is a picture of your trips.
- [ ] **`frontend/src/data/tripOperations.js`** is empty for Bir Billing — no
      pickup points, no timings.
- [ ] **The email domain.** Still `hello@taifer.com` throughout. One line in
      `frontend/src/data/contact.js`, plus `index.html`, `legal.js`, and
      `EMAIL_FROM` / `EMAIL_REPLY_TO` on Render.
- [ ] **One real end-to-end booking** with Razorpay test keys, and one
      confirmation email landing in a real inbox.

---

## 6. Things that have bitten people

- **Free tiers.** Render has no free background worker, and free web services
  sleep after 15 minutes with a ~1 minute cold start. A safety alarm on
  something that sleeps is not an alarm.
- **Region.** All three Render services must share a region — the private
  network is per-region. The blueprint uses `singapore`, the closest of the
  five to Indian customers.
- **`CORS_ORIGINS`** must list every frontend origin, comma-separated, with no
  spaces and no `*`. Production boot refuses to start otherwise, which is the
  intended behaviour and not a bug.
- **`FIELD_ENCRYPTION_KEY`** is generated once and shared by both services via
  the env group. Rotating it makes every already-encrypted field permanently
  unreadable.
- **`VAPID_*`** — never rotate after a browser has subscribed. Each
  subscription is cryptographically bound to the keypair.
