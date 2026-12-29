/* ============================================================================
   Online MCQ Test — backend connection settings (Supabase)
   ============================================================================
   The backend is Supabase (PostgreSQL + Auth + Storage + Row Level
   Security). Project ref: qznnwvixjfbvznvxduoy, region ap-south-1
   (Mumbai), Free plan.

   - SUPABASE_URL + SUPABASE_ANON_KEY below are the project's public
     frontend values. The anon/publishable key is SAFE to ship in the
     browser: it only identifies the project, and every table is guarded
     by Row Level Security (see supabase/migrations/). Students still
     cannot read correct answers or write scores — the database rules
     forbid it, not this file.

   - ⚠️  NEVER put the service-role key, the database password, or any
       other secret in this file (or anywhere in the frontend). Those
       bypass all security rules and belong only in the owner's password
       manager / server-side environment variables.

   - IMPORTANT: keys existing does NOT mean the database is ready. On
     page load js/api.js probes a real table (levels). Until the SQL
     migrations in supabase/migrations/ have been run, that probe fails
     and the site honestly shows "Backend setup pending" with accounts /
     live quizzes switched off. Browsing levels, subjects and chapters
     keeps working. If these values are ever emptied again, the site
     makes zero backend requests and shows the same pending state.

   - Auth email links (confirm email is ON in Supabase) redirect back to
     the two URLs below. They must also be listed in Supabase
     Authentication → URL Configuration (Site URL + Redirect URLs), or
     the links in emails will not land on these pages.
   ============================================================================ */

window.OMT_CONFIG = {
  SUPABASE_URL: "https://qznnwvixjfbvznvxduoy.supabase.co",
  SUPABASE_ANON_KEY: "sb_publishable_kP_MrEsLEWGnGALO6orsFg_hN9xMXnj",

  /* Where Supabase Auth email links send students back to. */
  AUTH_VERIFY_REDIRECT: "https://onlinemcqtestapp.vercel.app/verify-email",
  AUTH_RESET_REDIRECT: "https://onlinemcqtestapp.vercel.app/reset-password",

  /* Legacy REST backend base (superseded by Supabase — kept empty).
     js/api.js no longer calls /api/* endpoints for auth/catalogue when
     the Supabase values above are present. */
  API_BASE: "",

  /* Google AdSense publisher ID, in the format Google provides after AdSense approval.
     Leave "" until the owner's AdSense account is APPROVED for this site.
     While empty, no ad script loads and no ad boxes are shown — nothing
     is faked. The same value also goes in the backend site_settings key
     "adsense_publisher_id" and in /ads.txt (see SETUP.md). */
  ADSENSE_PUBLISHER_ID: "",

  /* Premium quizzes. Keep false until a real payment provider is
     configured and tested end-to-end (see SETUP.md — provider decision
     is the owner's). While false, premium quizzes show no buy button and
     no payment is promised or taken. */
  PREMIUM_ENABLED: false
};

/* SEO / analytics placeholders (owner provides the real values):
   - Google Search Console verification value and GA4 Measurement ID are
     pasted into GOOGLE_SITE_VERIFICATION / GA4_MEASUREMENT_ID in
     build_quizsphere_site.py, then the site is rebuilt. Nothing loads and
     no verification tag is emitted while they are empty. See
     ~/workspace/Online-MCQ-Test-SEO-Checklist.md for the exact steps. */
