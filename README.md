# 🧺 পকেটপ্ল্যান — Family Budget Planner

A **mobile-first, Bengali-language family finance assistant for Bangladeshi households**.
It answers one question every day — *"আজ কত খরচ করতে পারি?"* — instead of only showing
last month's totals.

Built for the *Family Budget Planner* hackathon brief: a real working app with a
persistent database, a real backend, and no mock numbers.

> 🌐 **Deploying to a live URL?** Follow [DEPLOY.md](./DEPLOY.md) — a step-by-step
> Bengali guide (GitHub upload → Render free plan → QR code for judges).

---

## 1. Quick start (2 minutes)

**Requirements:** Python 3.9+ only. No `pip install`, no Node, no build step, no internet needed.

### Windows
1. Double-click **`start.bat`**
2. Your browser opens at `https://pocketplan-qwwo.onrender.com`

### Any OS (terminal)
```bash
cd hack
python app.py
```

The database (`data/pocketplan.db`) is created automatically on first run and is
pre-filled with six months of realistic synthetic demo data.

**Login:** the screen asks for a username and password. The demo account is
**`family` / `Demo@2026`** — the login page shows a one-tap button that fills it in.
You can also press **নতুন অ্যাকাউন্ট তৈরি করুন** to make your own account (up to 5).
Forgot the demo password? Delete the `data/` folder and restart — the demo account
is re-created automatically.

> If port 8000 is already taken, the app tries 8001–8019 and prints the URL it used.
> If the app is **already running**, double-clicking `start.bat` simply opens the browser
> instead of starting a second copy (a duplicate instance could otherwise serve stale data).

### If the browser shows "সার্ভারে সংযোগ হচ্ছে না"
1. Look at the black console window — it must still be open and must print
   `Family Budget Planner চালু -> http://localhost:8000`.
2. Use **exactly the URL printed there** (the port can be 8001 if 8000 was busy).
3. Close the old browser tab and open the printed URL, or press **আবার চেষ্টা করুন** on the page.
4. If the console window was closed, run `start.bat` again.

---

## 2. The seven sections (all functional)

| # | Section | What it does |
|---|---|---|
| 1 | **ড্যাশবোর্ড** | Safe-to-spend hero, budget health score, 2-tap quick add, today's spend, round-up jar, category bars, recent transactions |
| 2 | **খরচ** | Full transaction list grouped by day, **day presets (আজ / গতকাল / গত ৭ দিন) with a live total**, search + member/category filters, edit & delete any expense |
| 3 | **বাজেট** | Monthly income, category budgets, "set aside first" reserves, recurring bills, live over-budget validation |
| 4 | **পরিবার** | Add/rename/remove family members, per-member spending and share, jump to a member's transactions |
| 5 | **ইনসাইট** | Category donut, daily bars, small-expense detector, month-over-month comparison, month-end projection, data-driven tips |
| 6 | **রিপোর্ট** | Date-range reports (presets + custom), weekly buckets, 6-month income vs expense, member breakdown, month calendar heatmap, CSV download |
| 7 | **সেটিংস** | Household name, dark mode, CSV export, demo reset, privacy notes |

Every navigation item opens a working screen — there are no dead buttons.

---

## 3. Signature features

0. **💰 মোট টাকা (money ledger)** — the dashboard spells out where the money is in one card: `মাসিক আয় − খরচ = বাকি`, then splits it into `রিজার্ভ (আলাদা রাখা) + খরচযোগ্য + মাটির ব্যাংক`, and shows the single grand total (`আয় − খরচ + সঞ্চয়`). No number has to be assembled by hand in front of a judge.
1. **Smart Safe-to-Spend™** — `(income − reserved − spent) ÷ days left`, recomputed on every change. The formula is shown in the app so nothing is a black box.
2. **2-tap expense entry** — tap an amount chip, tap a category; no keyboard, no form. Anything can still be refined in the detail sheet.
3. **Round-up jar (🫙 মাটির ব্যাংক)** — every expense under ৳1,000 is rounded up to the next ৳10 and the change is "saved" in a virtual jar.
4. **Leak detector (🔍 ফাঁকফোকর)** — shows what share of spending is going to small, forgettable expenses and what half of it would save in a year.
5. **Reserves ("আগেই আলাদা রাখুন")** — Eid, exam fees and emergencies are carved out before the month starts, so they stop breaking the budget.
6. **Survival mode** — when <18% of the budget is left the whole UI shifts to red, and the app tells you exactly how much you can still spend per day.
7. **Recurring bills without duplicates** — rent/bills/school fees post with one tap and are guarded by a per-month flag, so the same bill can never be added twice.
8. **Budget health score** — a 0–100 score from utilisation, projected month-end pace, over-budget categories and small-expense share.
9. **Dark mode + installable PWA** — manifest, service worker and offline shell caching are included.
10. **Bengali-first formatting** — Bengali numerals, months, weekdays and ৳ grouping everywhere.

---

## 4. How this maps to the judging criteria

| Criterion (marks) | Where to look |
|---|---|
| Mobile-first responsiveness (15) | Bottom tab bar, 4-column pickers, 45px+ tap targets, no horizontal overflow at 360px; sidebar layout at ≥1000px |
| Low-effort input (15) | Dashboard "⚡ ২ ট্যাপে খরচ" + "আবার" template chips + autofocus amount pad + Bengali digit input |
| Financial clarity (10) | Hero number ("আজ খরচ করতে পারেন"), progress bar, health grade, per-category bars, plain-language banners |
| Visual design & accessibility (10) | Navy/emerald identity, consistent radii/spacing, contrast, aria labels/roles, skip link, focus rings, `prefers-reduced-motion` |
| Budget & expense workflows (15) | Budgets + reserves + CRUD expenses + edit/delete + month navigation |
| Backend, persistence & integrity (15) | Python HTTP API, SQLite with constraints, server-side validation, data survives restart (verified by the self-check) |
| Overspending prevention (10) | Safe-to-spend, survival/caution states, over-budget banners, month-end projection, health score |
| Practical creativity (5) | Round-up jar, leak detector, reserves, survival mode, recurring duplicate guard, family attribution |
| Validation & error handling (5) | Bengali error messages for bad amounts/dates/categories/members, budget > income blocked, recurring double-post blocked (HTTP 409) |

---

## 5. Two-minute demo script

1. **Log in with the demo account** (`family` / `Demo@2026`) — "the family's money is behind a password: scrypt hash, HttpOnly session cookie, and 5 wrong tries locks it for 15 minutes."
2. **Open the dashboard** — "We don't say *how much is left*, we say **how much you can spend today**: ৳1,433."
3. **Tap ৳100 → চা-নাস্তা** — the balance, categories and round-up jar update instantly. No keyboard needed.
4. **Open ইনসাইট** — "Only 3% goes to small expenses, but halving them saves ৳410 a month — that's the leak nobody sees."
5. **Open বাজেট** — "Eid fund and exam fee are set aside first, so the budget can't silently break. Try setting a budget above income — the app refuses to save it."
6. **Tap a recurring bill** — "One tap posts the bill; pressing again is blocked so rent can never be counted twice."
7. **Open রিপোর্ট** — change the date range, show the 6-month income-vs-expense chart, then hit **CSV ডাউনলোড**.
8. **Refresh the browser / restart the server** — everything is still there.

---

## 6. Architecture

```mermaid
flowchart LR
    A["📱 Mobile-first UI<br/>index.html · styles.css · app.js"] -->|fetch JSON| B["🐍 app.py<br/>http.server + validation"]
    B --> C[("SQLite<br/>data/pocketplan.db")]
    B --> D["CSV export"]
    A --> E["sw.js + manifest<br/>offline shell / PWA"]
```

* **Backend:** one file, Python standard library only (`http.server`, `sqlite3`, `json`, `threading`). No Flask/FastAPI install needed on a hackathon laptop.
* **Frontend:** vanilla HTML/CSS/JS, no bundler. State comes from a single `GET /api/state` snapshot; every mutation returns the fresh snapshot, so the UI never drifts.
* **Data:** `expenses`, `budgets`, `reserves`, `members`, `recurring`, `meta` (monthly income), `settings`, plus `users`, `sessions`, `login_attempts` for authentication.

### API

| Method | Path | Purpose |
|---|---|---|
| GET | `/api/health` | Public liveness probe (no data) |
| GET | `/api/auth/status` | Am I logged in? Is the demo account available? |
| POST | `/api/auth/login` | Log in (rate-limited) |
| POST | `/api/auth/register` | Create an account (max 5) |
| POST | `/api/auth/logout` | End this session |
| POST | `/api/auth/password` | Change password (revokes all sessions) |
| GET | `/api/state?month=YYYY-MM` | Full dashboard/state snapshot |
| GET | `/api/reports?from=&to=` | Aggregated report for a date range |
| GET | `/api/export.csv?month=YYYY-MM` | UTF-8 CSV (Excel friendly) |
| POST | `/api/expenses` | Create expense |
| PATCH / DELETE | `/api/expenses/{id}` | Update / delete expense |
| POST | `/api/setup` | Save income + category budgets + reserves |
| POST | `/api/members` · PATCH/DELETE `/api/members/{id}` | Family members |
| POST | `/api/recurring` · POST `/api/recurring/{id}/post` · DELETE `/api/recurring/{id}` | Recurring bills |
| POST | `/api/settings` | Household name |
| POST | `/api/reset-demo` | Re-seed the demo dataset |

### Project structure

```
hack/
├── app.py                 # backend + API + SQLite + demo seed
├── index.html             # app shell (7 sections + expense sheet)
├── styles.css             # mobile-first design system, light/dark
├── app.js                 # all screens, filters, reports, validation UX
├── manifest.webmanifest   # PWA metadata
├── sw.js                  # offline shell cache
├── icon.svg
├── start.bat              # double-click launcher (Windows)
├── push-to-github.bat     # one-click upload of the code to GitHub
├── render.yaml            # Render Blueprint (free one-click deploy)
├── Dockerfile             # for Hugging Face Spaces / Koyeb / Fly.io / VPS
├── Procfile               # `web: python app.py` (Heroku-style hosts)
├── requirements.txt       # "stdlib only" marker so hosts detect Python
├── DEPLOY.md              # step-by-step Bengali deployment guide
├── tests/selfcheck.py     # end-to-end API self-check
└── data/pocketplan.db     # created at runtime (gitignored)
```

---

## 7. Deployment

See **[DEPLOY.md](./DEPLOY.md)** for the full walk-through. The short version:

1. `push-to-github.bat` → paste an empty GitHub repo URL → code is pushed.
2. [render.com](https://render.com) → **New +** → **Blueprint** → pick the repo → **Apply**.
3. Render reads `render.yaml` and gives you `https://your-app.onrender.com`.
4. Scan the URL as a QR code on your slide — judges open it on their phones.

| Environment variable | Purpose |
|---|---|
| `PORT` | Port to listen on (the host supplies it) |
| `PP_NO_BROWSER=1` | Never try to open a desktop browser |
| `PP_TRUST_PROXY=1` | Take the client IP from `X-Forwarded-For` (keeps rate limiting honest) |
| `PP_DATA_DIR` | Where the SQLite file lives (default `data/`) |

---

## 8. Testing

```bash
python tests/selfcheck.py
```

It boots the server on port **8201** with its own throw-away database in
`data_test/` (deleted afterwards), so it **never touches your demo data or the
server you have running on port 8000**. It checks 90+ behaviours: authentication,
CSRF, rate limiting/lockout, CRUD, validation of bad amounts/dates/categories/
members, member deletion guards, recurring double-post protection, reports date
ranges, CSV shape, budget-over-income rejection, month navigation, demo reset, and
**persistence across a restart**.

---

## 9. Authentication & security notes

Everything runs **locally** — no cloud, no bank credentials, no third-party APIs.
Synthetic demo data only; no real personal data.

| Layer | What we do |
|---|---|
| Password storage | `scrypt` (n=2¹⁴, r=8, p=1, dklen=32) with a random 16-byte per-user salt; only the hash + salt are stored. Comparison is constant time. |
| Password policy | 8–72 characters, must contain a letter **and** a digit; blocked-list for obvious passwords (`password`, `12345678`, the username itself…). Shown live on the register screen. |
| Sessions | 32-byte random token sent as `HttpOnly`, `SameSite=Strict` (`Secure` on HTTPS) cookie `pp_session`. The DB stores only the **SHA-256 of the token**, so a stolen database file can't be replayed. 12-hour sliding expiry, max 5 sessions per user, all sessions revoked on password change. |
| User enumeration | Wrong username and wrong password return the same message (*"ব্যবহারকারীর নাম বা পাসওয়ার্ড ঠিক নয়"*), and a failed login always burns the same time, so attackers can't probe which account exists. |
| Brute force | Every attempt is logged; **5 failures → 15-minute lock** per username *and* per IP (`429`). |
| CSRF | Every `POST`/`PATCH`/`DELETE` must carry the custom header `X-PocketPlan: 1` (a cross-site form or `fetch` cannot set it without a preflight we never allow), plus an `Origin`/`Host` check when `Origin` is present. |
| Transport / headers | `Content-Security-Policy`, `X-Content-Type-Options: nosniff`, `X-Frame-Options: DENY`, `Referrer-Policy: no-referrer`, `Permissions-Policy` deny-list, `Cache-Control: no-store` on API responses. |
| Data isolation | The API is **closed without a session** (`401 {"need_login": true}`); `/api/health` is the only public endpoint and returns no data. The server refuses to serve the database, `app.py`, `.bat` files, hidden/temp files (`404`), and only exposes an allow-list of static extensions. |
| Input validation | All money/date/category/member input is validated server-side (positive amounts, ISO dates inside a sane range, category and member must exist), not just in the browser. |

* Behind a reverse proxy, set `PP_TRUST_PROXY=1` so the real client IP is read from
  `X-Forwarded-For` for rate limiting; leave it unset locally.
* The demo login (`family` / `Demo@2026`) is advertised on the login screen only
  while its password is unchanged — changing the demo password hides the hint.

---

## 10. Known limitations (honest list)

* Single-household data with one login per family account (up to 5 accounts). There is no per-member login, no email reset, and no multi-device sync — deliberate scope for a 3-hour build.
* Recurring bills are posted through an explicit confirmation tap rather than a background job, so nothing is ever auto-charged silently.
* The month-end projection is an *estimate* from day-to-day (variable) spending; rent-style lump sums are deliberately excluded from the pace calculation, and the UI labels it as an estimate.
* Currency is BDT only.

## 11. Team Members

This project was developed collaboratively by:

| Name | Role | GitHub |
|------|------|--------|
| Md.Tanim Tahashin Nishan | Programmer | Tanim64 |
| Shakibul Islam | Programmer | shakibul50 |
| Md.ashraful shah | Programmer | md-ashraful-shah |

We worked together to design, develop, and deploy PocketPlan.
eta kon jaigai add korbo?
