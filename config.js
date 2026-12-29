/* ============================================================================
   Online MCQ Test — backend connection settings
   ============================================================================
   API_BASE tells the website where its backend API lives.

   - Leave it as "" (empty) while the backend is not deployed yet.
     The site then honestly shows "Backend setup pending" and accounts /
     live quizzes stay switched off. Browsing levels, subjects and
     chapters keeps working.

   - When the backend is deployed ON THE SAME website (for example Vercel
     serverless API routes under /api on onlinemcqtestapp.vercel.app),
     keep API_BASE as "" — the site will find the API on its own origin
     and switch itself on automatically after a health check.

   - When the backend is deployed on a DIFFERENT address, set API_BASE to
     that origin, with no trailing slash, for example:
         API_BASE: "https://onlinemcqtest-api.vercel.app"

   ⚠️  NEVER put any key, password or secret in this file (or anywhere in
       the frontend). Database passwords and session secrets belong ONLY
       in the backend's server-side environment variables. This file only
       holds a public web address.
   ============================================================================ */

window.OMT_CONFIG = {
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
