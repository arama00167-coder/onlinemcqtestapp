# Online MCQ Test — Supabase Setup (owner steps)

This is the complete, step-by-step guide to connect the website to its
**Supabase** backend (PostgreSQL database + Auth + Storage + Row Level
Security). The owner decided on Supabase on 2026-12-29, reversing the
earlier "no Supabase" decision. The older Neon / Firebase / Appwrite
options and the old REST API contract in `../backend/API.md` are
**superseded** — do not build them.

- Website: https://onlinemcqtestapp.vercel.app
- Database migrations: `supabase/migrations/` in this app folder
  (they are **never published** to the website — the builder excludes
  the whole `supabase/` folder).
- General site notes (AdSense, premium, analytics): `../SETUP.md`.

**Project status (2026-12-29):** the Supabase project is already created
and Healthy — ref `qznnwvixjfbvznvxduoy`, region **ap-south-1
(Mumbai)**, organization "Edge Vision Institute", Free plan. The real
Project URL + publishable key are already in `config.js`. Auth: Email
provider enabled, **Confirm email ON**, signups allowed. No tables exist
yet, so until the migrations (Step 2) actually run, the website's health
probe fails honestly and it shows **"Backend setup pending"** — keys
alone never switch live features on. Nothing is faked.

**Main agent must still set in the Supabase dashboard**
(Authentication → URL Configuration): Site URL
`https://onlinemcqtestapp.vercel.app` and Redirect URLs
`https://onlinemcqtestapp.vercel.app/verify-email`,
`https://onlinemcqtestapp.vercel.app/reset-password`,
`https://onlinemcqtestapp.vercel.app/login`,
`https://onlinemcqtestapp.vercel.app/dashboard`
(+ localhost equivalents for testing), or email links will not land
on the right pages.

> 🔑 **Golden rule for secrets**
> - The **database password** and the **`service_role` key** are true
>   secrets. They must **never** go in chat, in the GitHub repo, in
>   `config.js`, or in any file students can download.
> - The **Project URL** and the **`anon` public key** are the only two
>   values that go into the website (Step 4 explains why that is safe).

---

## Step 1 — Create the free Supabase project (DONE 2026-12-29 — ref qznnwvixjfbvznvxduoy, ap-south-1 Mumbai; kept for reference)

1. Go to **supabase.com**, sign up / sign in (GitHub or email login).
2. Click **New project**. If asked, create an organization first
   (free plan is fine).
3. Fill in:
   - **Name:** `onlinemcqtestapp`
   - **Database password:** click **Generate a password** (or type a
     long, strong one). **Save it immediately in your own password
     manager / notebook.** Supabase shows it only now. You will need it
     later for backups and CLI work.
     - ❌ Never paste this password into chat with Muse, into the
       repo, or into `config.js`.
     - If you lose it, you can reset it later in
       **Project Settings → Database → Reset database password** —
       but anything using the old password then stops working until
       updated, so saving it now is much better.
   - **Region:** choose the region closest to Pakistan —
     **Southeast Asia (Singapore)** is the usual best choice;
     **South Asia (Mumbai)** is also close if it is listed for your
     account. Pick one of these two, not US/Europe (slower for
     students in Pakistan). The region **cannot be changed later**
     without creating a new project.
   - **Plan:** **Free**.
4. Click **Create new project** and wait a few minutes while Supabase
   prepares it.

Free-plan honesty notes:

- The Free plan is enough to launch (database, auth, storage, RLS).
- Free projects can be **paused after a period of low activity**
  (about a week). A paused project can be restored from the dashboard,
  but while paused the website's live features will not work. Once
  real students use the site regularly this is unlikely; if the site
  will sit unused for a long time, open the Supabase dashboard now and
  then, and always keep your own backup (Step 9).
- The Free plan has **no automatic backups** — see Step 9. This is
  the most important limit to understand.

---

## Step 2 — Run the database migrations (in order)

The four migration files build everything: tables, security rules
(Row Level Security), server-side functions (scoring, daily quiz,
leaderboard — answers stay hidden until submission), the starting
catalogue data (levels, boards, classes/programs, subjects), and the
`question-images` storage bucket.

Run them **exactly in this order**:

| # | File | What it does |
|---|---|---|
| 1 | `20260101000100_schema.sql` | Tables, types, indexes, triggers |
| 2 | `20260101000200_rls.sql` | Row Level Security policies (who can read/write what) |
| 3 | `20260101000300_rpcs.sql` | Server-side functions (submit/scoring, daily quiz, leaderboard, admin actions) |
| 4 | `20260101000400_seed.sql` | Starting data: levels, curricula/boards, programs, subjects, site settings |

### Option A — SQL Editor (easiest, no installs)

1. In the Supabase dashboard open **SQL Editor** → **New query**.
2. Open `supabase/migrations/20260101000100_schema.sql` from this
   project, copy **everything**, paste it into the editor, click
   **Run**. Wait for "Success".
3. Repeat for `...00200_rls.sql`, then `...00300_rpcs.sql`, then
   `...00400_seed.sql` — one file at a time, in order.
4. If a file shows an error, **stop**. Do not skip to the next file.
   Copy the error message (it contains no secrets) and ask for help
   with it. Running a later file after an earlier one failed can
   leave the database half-built.

### Option B — Supabase CLI (for developers)

```bash
# from the onlinemcqtest-app folder, with the Supabase CLI installed
supabase login
supabase link --project-ref YOUR_PROJECT_REF
supabase db push
```

- `YOUR_PROJECT_REF` is the short reference in your project URL /
  **Project Settings → General** (it is not a secret).
- `supabase db push` applies every file in `supabase/migrations/`
  that has not been applied yet, in filename order — which is why the
  files are numbered.
- The CLI will ask for the **database password** from Step 1. Type it
  in your own terminal only — never share it.

Use **one** option, not both. If you used the SQL Editor (Option A),
the CLI does not know those migrations were applied; mixing the two
later can cause "already exists" errors. For this project, Option A
is fine; future changes then also go through the SQL Editor
(see "Future database changes" below).

---

## Step 3 — Check the storage bucket

The migrations create a storage bucket named **`question-images`**
(for picture questions and question images uploaded in the admin
panel).

1. In the dashboard open **Storage**.
2. Confirm a bucket named **`question-images`** exists.
3. Do not delete it or make extra buckets with similar names.
   Upload rules (staff only) and public reading of published question
   images are set by the migration's storage policies.

If the bucket is missing, the migrations did not finish — go back to
Step 2 and check for errors before continuing.

---

## Step 4 — Put the Project URL + anon key into `config.js`

1. In the dashboard open **Project Settings → API**
   (in newer dashboards: **Settings → API Keys** / the **Connect**
   button also shows these values).
2. Copy these two values:
   - **Project URL** — looks like `https://abcdefghijkl.supabase.co`
   - **`anon` `public` key** — the long key labelled **anon public**
     (newer dashboards may call it the *publishable* key).
3. Open **`config.js`** in this app folder and paste them into the
   Supabase fields there (`SUPABASE_URL` and `SUPABASE_ANON_KEY`):

   ```js
   SUPABASE_URL: "https://abcdefghijkl.supabase.co",
   SUPABASE_ANON_KEY: "paste-the-anon-public-key-here",
   ```

4. Rebuild + deploy the site (Step 7) so the new `config.js` goes live.

**Why is the anon key safe in a public file?**
The anon key only *identifies* the project; it does not by itself
grant access to data. Every table is protected by **Row Level
Security** policies (migration `00200`): students can read published
quizzes and their own results, only staff can write questions, and
correct answers are never readable before submission. A visitor who
copies the anon key can do no more than the website itself allows an
anonymous visitor to do. This is Supabase's intended design for
browser apps.

**What must NEVER go into `config.js` (or chat, or the repo):**

- ❌ The **`service_role` key** (labelled `service_role` / *secret*
  key). It **bypasses all Row Level Security** — anyone holding it has
  full control of the database. This site never needs it in the
  browser; there is no step in this guide that uses it.
- ❌ The **database password** from Step 1.
- ❌ Any direct database connection string containing a password.

If a `service_role` key or the database password is ever pasted
somewhere public by mistake, treat it as leaked: reset the database
password / rotate the keys in **Project Settings → API** immediately
and tell Muse so the site values can be updated.

---

## Step 5 — Auth settings (email login)

In the dashboard open **Authentication → Providers** (newer
dashboards: **Authentication → Sign In / Providers**):

1. **Email provider: ON.** (It is on by default — confirm it.)
2. **Confirm email: ON (recommended).** New students must click the
   link in the confirmation email before they can log in. This stops
   fake accounts with other people's emails.
   - Trade-off: young students sometimes struggle with email. If the
     owner later decides OFF is better for her students, it can be
     switched off here — but ON is the recommended start.
3. **Minimum password length: 8**
   (**Authentication → Providers → Email**, or
   **Authentication → Settings / Policies** depending on dashboard
   version). The website also checks for 8+ characters.

Then open **Authentication → URL Configuration**:

4. **Site URL:**
   ```
   https://onlinemcqtestapp.vercel.app
   ```
5. **Redirect URLs** — add each of these (one per line / one entry each):
   ```
   https://onlinemcqtestapp.vercel.app/verify-email
   https://onlinemcqtestapp.vercel.app/reset-password
   https://onlinemcqtestapp.vercel.app/login
   https://onlinemcqtestapp.vercel.app/dashboard
   ```
6. For local testing only, also add the local equivalents, e.g.:
   ```
   http://localhost:3000/verify-email
   http://localhost:3000/reset-password
   http://localhost:3000/login
   http://localhost:3000/dashboard
   ```
   (Adjust the port to whatever local server is used. Remove these
   later if you prefer — they only work on your own computer.)

Why this matters: confirmation and password-reset emails contain a
link back to the website. Supabase only allows redirect addresses on
this list. If an address is missing or misspelled, the email link
fails with a redirect error (see Troubleshooting).

**Email sending honesty note:** Supabase's built-in email sender works
for getting started, but it is rate-limited and meant for testing,
not for a busy public site — confirmation/reset emails can be delayed
or hit limits when many students register. Before announcing the site
widely, set up **custom SMTP** in
**Authentication → Settings → SMTP Settings** with a real email
provider (owner's choice; credentials go only into Supabase's
settings, never into `config.js` or chat). Until email delivery is
proven with a real test (Step 8), do not promise students that
confirmation/reset emails will always arrive.

---

## Step 6 — Create the first super_admin (the owner)

Everyone who registers is a **student**. The owner promotes herself
once, by hand:

1. Deploy the site with the Step 4 values (Step 7), then open
   https://onlinemcqtestapp.vercel.app and **Register** normally with
   the owner's email and a strong password.
2. If "Confirm email" is ON, click the link in the confirmation email,
   then **Login** once to prove the account works.
3. In the Supabase dashboard open **SQL Editor → New query**, paste
   this (replace `YOUR_EMAIL` with the exact email just registered),
   and click **Run**:

   ```sql
   update public.profiles
      set role = 'super_admin'
    where email = 'YOUR_EMAIL';

   select email, role, is_active
     from public.profiles
    where email = 'YOUR_EMAIL';
   ```

4. The second query must show **one row** with
   `role = super_admin` and `is_active = true`.
   - **Zero rows** = that email has no profile yet (not registered, or
     a different spelling/capitalisation). Register first, then re-run.
5. Logout on the website and login again — the owner should now reach
   the **admin panel** (`/admin`).

After this, roles are managed inside the admin panel (Students →
role). Only a super_admin can change roles; nobody can change their
own role or demote the last super_admin. Roles: **student**,
**viewer** (read-only staff), **editor** (adds/edits content, cannot
publish/delete/change roles), **super_admin** (everything).

---

## Step 7 — Deploy the website

1. Rebuild the site so the updated `config.js` is copied into the
   output (the builder excludes `backend/` and `supabase/`, so
   migrations and this README are never published):

   ```bash
   python3 ~/workspace/build_quizsphere_site.py
   ```

2. Push to the GitHub repo **`arama00167-coder/onlinemcqtestapp`**
   (branch `main`). Vercel is connected to this repo and deploys
   automatically.
3. Wait about a minute, open https://onlinemcqtestapp.vercel.app and
   hard-refresh. The "Backend setup pending" notice should be gone.

---

## Step 8 — Test checklist (do this once, in order)

Use a **second email** for the test student — never test as the admin.

- [ ] Website opens; "Backend setup pending" notice is **gone**.
- [ ] **Register** a test student. If confirm-email is ON, the
      confirmation email arrives, the link works, and **Login**
      reaches the student dashboard.
- [ ] Logout. Login as the **owner (super_admin)** — the **admin
      panel** opens.
- [ ] Admin: add **one question** (options, correct answer,
      explanation). Move it through the workflow:
      draft → pending → **approve → publish**.
      (Students only ever see *published* questions.)
- [ ] Admin: create **one quiz**, add the published question, and
      **publish the quiz**. (Draft quizzes are hidden from students.)
- [ ] Logout, login as the **test student**. Find the quiz, start it,
      answer, and submit.
- [ ] The **result** shows the score, correct/incorrect counts and
      the explanation — and the correct answer was **not** visible
      anywhere before submitting.
- [ ] **Leaderboard** shows the test student with real points from
      that attempt (no invented numbers).
- [ ] **Daily Quiz** opens, can be attempted and submitted, and shows
      a result.
- [ ] Student dashboard shows the attempts and honest stats.
- [ ] Admin: **CSV import** — import a small test file (2–3
      questions) first, check the result, then approve/publish.
      (Columns are shown on the admin Import/Export screen and in
      `../SETUP.md`.)
- [ ] Admin: **image upload** — add a picture question with an
      uploaded image; confirm the image displays for the student
      (this proves the `question-images` bucket works).
- [ ] Student: **report a question**; admin sees the report and can
      resolve/dismiss it.
- [ ] **Forgot password**: request a reset for the test student, open
      the email link, set a new password, login with it.
- [ ] Delete or unpublish the test quiz/question before announcing
      the site. Keep the test student account for future checks, or
      deactivate it in the admin panel.

If every box is ticked, the full system is live. 🎉

---

## Step 9 — Backups (read this — Free plan has NO automatic backups)

**The honest facts** (checked against Supabase's official
"Database Backups" documentation,
https://supabase.com/docs/guides/platform/backups, updated
2026-11-12):

- Supabase automatically backs up **Pro, Team and Enterprise**
  projects daily — Pro keeps the last **7 days**, Team **14 days**,
  Enterprise up to **30 days**. Point-in-time recovery is a paid
  add-on on those plans.
- The **Free plan has no automatic backups** and no point-in-time
  recovery. Supabase's own documentation recommends that free-tier
  projects **regularly export their data with the Supabase CLI
  `db dump` command and keep off-site copies**.
- Database backups (on any plan) cover the **database**, not the
  files in Storage buckets — question images need their own copy
  (the admin CSV export keeps the image URLs; keep the original image
  files too).
- Deleting the project permanently deletes its data and any backups
  stored with it.

So on the Free plan, **backups are the owner's job**. Do this
regularly (weekly is a good start; always before big imports or
database changes):

### Manual backup — option 1: Supabase CLI `db dump` (recommended)

```bash
supabase db dump --db-url "YOUR_CONNECTION_STRING" -f backup-2026-12-29.sql
```

### Manual backup — option 2: `pg_dump`

```bash
pg_dump "YOUR_CONNECTION_STRING" --no-owner --no-privileges \
  -f backup-2026-12-29.sql
```

For both:

- `YOUR_CONNECTION_STRING` comes from the dashboard:
  **Connect** button (or **Project Settings → Database**) →
  **Connection string**. Use the **Session pooler** string for
  `pg_dump`. It contains the database password — paste it only into
  your own terminal, **never** into chat, the repo, or a shared file.
- Name the file with the date. Keep copies **outside Supabase**
  (your computer + one more place, e.g. a private drive/USB).
  A backup stored only inside the thing it backs up is not a backup.
- Also use the admin panel's **CSV export** for questions/results as
  a second, human-readable copy.

### Restore notes

- Restoring means loading a dump into a database with `psql`, e.g.
  into a **new** Supabase project:
  `psql "NEW_CONNECTION_STRING" -f backup-2026-12-29.sql`
  then re-check Auth settings, redirect URLs, the storage bucket,
  and the Step 4 values in `config.js` (a new project has a new URL
  and keys).
- **Test a restore once** into a throwaway project/database before
  trusting any backup. A backup that was never restore-tested is a
  hope, not a backup.
- The admin panel's backup status only ever reports backups that
  really ran. Until a real scheduled backup job exists, it honestly
  says backups are not set up — do not switch on a "backup schedule"
  setting without a real job behind it.
- If the site grows and manual backups become a burden, upgrading to
  **Pro** turns on automatic daily backups (7 days) — owner's
  decision, check current pricing in the dashboard.

---

## Future database changes (migration workflow)

1. Every change gets a **new numbered file** in
   `supabase/migrations/`, e.g. `20260102000100_add_something.sql`.
   The number decides the run order — always higher than the last one.
2. **Never edit a migration that has already been applied** to the
   live project. Other copies of the database (and the record of what
   ran) would no longer match. Fix mistakes with a new migration.
3. Take a manual backup (Step 9) **before** applying a new migration
   to the live project.
4. Apply it the same way as Step 2 (SQL Editor paste, or
   `supabase db push` if the CLI route was chosen from the start —
   stay with one method).
5. Re-run the relevant part of the Step 8 checklist afterwards.

---

## Troubleshooting

**"Backend setup pending" still showing after deploy**
`config.js` still has empty Supabase values, or the rebuilt site was
not pushed/deployed. Check Step 4 values are filled in, rebuild
(Step 7), wait for Vercel, hard-refresh. Also confirm the Supabase
project is not **paused** (dashboard shows its status; restore it if
paused).

**Pages load but lists are empty (no quizzes / no subjects)**
Most likely Row Level Security doing its job, or content not
published:
1. Quizzes/questions must be **published** — drafts are invisible to
   students by design.
2. The seed migration (`00400`) may not have run — levels/subjects
   come from it. Check **Table Editor** in the dashboard: do
   `levels`, `subjects` etc. have rows?
3. If tables have rows in the dashboard but the site shows nothing,
   an RLS policy is blocking reads — usually because migration
   `00200_rls.sql` did not finish. Check **Authentication →
   Policies** and re-check Step 2 errors. Do **not** "fix" this by
   disabling RLS or using the `service_role` key in the browser —
   that would expose answers and student data.

**Register says "check your email" but no email arrives**
Check spam/junk and the email spelling. Confirm **Email provider ON**
and **Confirm email** setting (Step 5). Remember the built-in sender
is rate-limited — after several test registrations, emails can be
delayed or blocked until custom SMTP is set up. Use the site's
"resend verification" option once, then wait, instead of registering
repeatedly.

**Email link opens an error / "redirect" mismatch**
The address in the email link is not on the allowed list. Compare
**Authentication → URL Configuration** with Step 5 exactly —
including `https://`, the domain, and the path
(`/verify-email`, `/reset-password`, …). A trailing slash or
`http` instead of `https` is enough to fail. Fix the list, then
request a **new** email (old links keep the old address).

**Login fails with "Email or password is incorrect"**
Check spelling/password. If the student just registered and confirm
email is ON, they must click the confirmation link first. Also check
in the admin panel that the account is not deactivated
(`is_active = false`).

**Admin login goes to the student dashboard, not the admin panel**
The profile role is not `super_admin` yet. Re-run the Step 6 SQL with
the exact registered email, confirm one row shows
`role = super_admin`, then logout and login again.

**Image upload fails**
Check the `question-images` bucket exists (Step 3) and you are logged
in as staff (editor/super_admin). Very large images may exceed
storage limits — resize and retry.

**Everything worked yesterday, today live features fail**
Check whether the Free project was **paused** for inactivity —
restore it from the dashboard, then re-test. Also check the
dashboard for plan limit warnings (database/storage size).
