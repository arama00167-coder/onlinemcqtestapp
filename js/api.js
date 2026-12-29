/* ============================================================================
   Online MCQ Test — Supabase data-access layer (window.API)
   ============================================================================
   All live features (accounts, quizzes, results, leaderboard, admin panel)
   talk to Supabase through this file only. Page scripts keep using the
   same window.API / window.OMT surface as before; nothing else in the
   frontend knows about Supabase.

   CONNECTION (config.js: SUPABASE_URL + SUPABASE_ANON_KEY)
   ----------------------------------------------------------------------
   - Both values empty  -> honest "Backend setup pending" state:
     API.configured is false, every data method rejects with
     err.pending === true (me() resolves null), and ZERO network
     requests are made — the Supabase library is not even loaded.
   - Both values set    -> the pinned Supabase JS client is loaded lazily
     from CDN, createClient(url, anonKey) runs, API.configured becomes
     true, and 'api-ready' is dispatched. If the CDN load fails,
     configured stays false (pending state, no fake data).
   - Either way 'api-checked' is dispatched once the check finishes
     (detail: {configured: boolean}); API.ready() returns a
     Promise<boolean> for the same result. UI code should check
     API.configured and/or await API.ready() and/or listen for
     'api-ready' before enabling account/quiz features, and show
     API.noticeHtml() while not configured.
   - The anon key is public-safe ONLY because Row Level Security is on.
     The service-role key must NEVER appear in the frontend.

   HOW EACH AREA MAPS TO SUPABASE
   ----------------------------------------------------------------------
   Auth        supabase.auth: signUp (profile fields in user metadata,
               emailRedirectTo /verify-email), signInWithPassword,
               signOut, resetPasswordForEmail (/reset-password),
               updateUser for reset/change password, resend signup mail.
               me() = auth session user merged with the profiles row.
   Catalogue   PostgREST selects on levels / curricula / programs /
               subjects / chapters / topics / quizzes, ordered by
               sort_order, joined names flattened (level_name, ...).
   Quiz play   Server-side RPCs only (answers never reach the browser
               before submission, scoring is server-side):
                 get_quiz_questions        {p_quiz_id}
                 submit_attempt            {p_quiz_id, p_answers,
                                            p_time_taken_seconds}
                 get_daily_quiz            {p_level_slug, p_count}
                 submit_daily_attempt      {p_answers,
                                            p_time_taken_seconds,
                                            p_level_slug, p_count}
                 get_leaderboard           {p_period}
                 get_my_answer_stats       {}
                 get_subject_report        {}
                 get_weak_topics           {}
                 create_weak_topic_practice{}
                 check_duplicate_question  {p_stem, p_subject_id,
                                            p_exclude_id}
                 admin_dashboard_counts    {}
   My account  Own-row selects/inserts under RLS: attempts,
               attempt_answers (review from question_snapshot),
               favourites, bookmarks, favourite_questions,
               attempt_drafts, profiles, notifications +
               notification_reads, question_reports, feedback,
               account_deletion_requests.
   Admin       Generic table CRUD (adminList/Create/Update/Delete) with
               the questions split: questions row + question_answers
               row (correct_answer + explanation) written together and
               merged back on read. quiz_questions replace-all, CSV
               import (slug resolution, per-row errors) / export (row
               arrays), image upload to the public "question-images"
               storage bucket, site_settings key/value map, reports /
               feedback inboxes, announcements (+ notification rows),
               activity_logs (best-effort on admin writes), backup
               records (honest pending status — real backups are
               provider-managed by Supabase).
   ============================================================================ */
(function () {
  "use strict";

  var cfg = window.OMT_CONFIG || {};
  var SUPABASE_URL = String(cfg.SUPABASE_URL || "").trim().replace(/\/+$/, "");
  var SUPABASE_ANON_KEY = String(cfg.SUPABASE_ANON_KEY || "").trim();
  var VERIFY_REDIRECT = String(cfg.AUTH_VERIFY_REDIRECT || "").trim() ||
    (window.location && window.location.origin
      ? window.location.origin + "/verify-email" : "/verify-email");
  var RESET_REDIRECT = String(cfg.AUTH_RESET_REDIRECT || "").trim() ||
    (window.location && window.location.origin
      ? window.location.origin + "/reset-password" : "/reset-password");
  var SUPABASE_CDN =
    "https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2.49.4/dist/umd/supabase.min.js";
  var STAFF_ROLES = ["viewer", "editor", "super_admin", "admin"]; /* admin = legacy */

  var configured = false;
  var client = null;
  var readyPromise = null;
  var meCache = null;        /* {at: ms, user: profile|null} */
  var mePromise = null;

  /* ---------------- small helpers ---------------- */

  function esc(s) {
    return String(s == null ? "" : s).replace(/[&<>"']/g, function (c) {
      return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c];
    });
  }

  /* Badge label derived only from the student's real points / attempts. */
  function badgeFor(points, attemptsCount) {
    var p = Number(points) || 0;
    var a = Number(attemptsCount) || 0;
    if (p >= 1500) return "🏆 Grand Master";
    if (p >= 500) return "🏅 Quiz Champion";
    if (p >= 100) return "⭐ Rising Star";
    if (a >= 1 || p > 0) return "🌿 Active Learner";
    return "🌱 New Learner";
  }

  /* Honest banner shown wherever a backend feature cannot work yet. */
  function noticeHtml() {
    return (
      '<div class="note" role="note" style="margin-bottom:22px">' +
      "ℹ️ <strong>Backend setup pending.</strong> Student accounts, live quizzes, " +
      "results and the leaderboard run on our secure database, which is not " +
      "connected yet. They will activate as soon as the backend is connected. " +
      "Until then, you can browse all levels, subjects and chapters." +
      "</div>"
    );
  }

  function idOf(v) {
    if (v && typeof v === "object") return v.id != null ? v.id : v.quiz_id;
    return v;
  }

  var UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
  function isUuid(v) { return typeof v === "string" && UUID_RE.test(v); }

  /* Escape a user search term for PostgREST ilike / or() filters. */
  function likeTerm(s) {
    return "%" + String(s == null ? "" : s).replace(/[%_\\]/g, "\\$&") + "%";
  }
  function orTerm(s) {
    return likeTerm(String(s == null ? "" : s).replace(/[,()]/g, " ").trim());
  }

  function asList(data) {
    if (Array.isArray(data)) return data;
    if (data && Array.isArray(data.items)) return data.items;
    if (data && Array.isArray(data.data)) return data.data;
    if (data && Array.isArray(data.results)) return data.results;
    if (data && Array.isArray(data.rows)) return data.rows;
    return [];
  }

  /* ---------------- pending state ---------------- */

  var PENDING_MESSAGE =
    "Backend setup pending — this feature will activate as soon as the " +
    "backend is connected. Nothing was saved or sent.";
  function pendingError() {
    var err = new Error(PENDING_MESSAGE);
    err.status = 0;
    err.pending = true;
    return err;
  }
  function isPendingError(err) { return !!(err && err.pending); }

  /* Every data method goes through here: wait for the connection check,
     then reject cleanly (err.pending) with zero requests when the
     backend is not configured. Safe to call on page load. */
  function withBackend(fn) {
    return ready().then(function (ok) {
      if (!ok || !client) throw pendingError();
      return fn(client);
    });
  }

  /* ---------------- error mapping ---------------- */

  function mapError(error, fallbackMsg) {
    if (!error) return new Error(fallbackMsg || "Something went wrong. Please try again.");
    if (error instanceof Error && error.pending) return error;
    var raw = String(error.message || error.error_description || error.msg || "");
    var code = error.code || error.error_code || "";
    var msg = raw;
    if (code === "42501" || /row-level security|permission denied/i.test(raw)) {
      msg = "You do not have permission to do this. If you are signed in, " +
            "your account role may not allow it — please contact the admin.";
    } else if (code === "23505" || /duplicate key|already exists/i.test(raw)) {
      msg = "This already exists (a record with the same unique value is " +
            "already saved). Please check and try again.";
    } else if (code === "23503" || /foreign key/i.test(raw)) {
      msg = "This is linked to other records, so it cannot be changed or " +
            "deleted until those links are removed.";
    } else if (code === "23514" || /check constraint/i.test(raw)) {
      msg = "One of the values is not allowed. Please check the form and try again.";
    } else if (code === "PGRST116" || /no rows|0 rows/i.test(raw)) {
      msg = "Not found.";
    } else if (/jwt expired|invalid jwt|refresh token/i.test(raw)) {
      msg = "Your login session has expired. Please login again.";
    } else if (/failed to fetch|networkerror|load failed/i.test(raw)) {
      msg = "Could not reach the backend. Please check your internet " +
            "connection and try again.";
    } else if (!msg) {
      msg = fallbackMsg || "Request failed. Please try again.";
    }
    var err = new Error(msg);
    err.code = code || undefined;
    err.status = typeof error.status === "number" ? error.status
      : (code === "42501" ? 403 : code === "PGRST116" ? 404 : undefined);
    if (error.details) err.details = error.details;
    if (error.hint) err.hint = error.hint;
    err.cause = error;
    return err;
  }

  /* Await a Supabase query/RPC result {data, error}; throw mapped error. */
  async function unwrap(promise, fallbackMsg) {
    var res = await promise;
    if (res && res.error) throw mapError(res.error, fallbackMsg);
    return res ? res.data : null;
  }

  function rpc(name, params) {
    var clean = {};
    Object.keys(params || {}).forEach(function (k) {
      if (params[k] !== undefined) clean[k] = params[k];
    });
    return unwrap(client.rpc(name, clean));
  }

  /* Fetch every row of a query in pages of 1000 (exports, slug maps).
     build(from, to) must return a fresh query with .range(from, to). */
  async function fetchAll(build) {
    var rows = [], from = 0, page = 1000;
    for (;;) {
      var data = await unwrap(build(from, from + page - 1));
      var batch = Array.isArray(data) ? data : [];
      rows = rows.concat(batch);
      if (batch.length < page) return rows;
      from += page;
    }
  }

  /* Insert, retrying once without optional columns the deployed schema
     may not have yet (e.g. announcements.level_id, feedback.subject). */
  async function insertWithOptional(table, row, optionalKeys, returning) {
    var query = client.from(table).insert(row);
    var res = returning === false ? await query
      : await query.select().single();
    if (!res.error) return returning === false ? null : res.data;
    var missingCol = res.error.code === "PGRST204" || res.error.code === "42703" ||
      /column .* does not exist|could not find the .* column/i.test(res.error.message || "");
    if (!missingCol || !optionalKeys || !optionalKeys.length) throw mapError(res.error);
    var stripped = {};
    Object.keys(row).forEach(function (k) {
      if (optionalKeys.indexOf(k) < 0) stripped[k] = row[k];
    });
    var retry = client.from(table).insert(stripped);
    if (returning === false) {
      await unwrap(retry);
      return null;
    }
    return unwrap(retry.select().single());
  }

  /* ---------------- connection check ---------------- */

  function dispatch(name, detail) {
    try {
      window.dispatchEvent(new CustomEvent(name, { detail: detail }));
      document.dispatchEvent(new CustomEvent(name, { detail: detail }));
    } catch (e) { /* very old browser — UI can still use API.ready() */ }
  }

  function loadSupabaseLibrary() {
    if (window.supabase && typeof window.supabase.createClient === "function") {
      return Promise.resolve(window.supabase);
    }
    return new Promise(function (resolve, reject) {
      var script = document.createElement("script");
      var timer = setTimeout(function () {
        reject(new Error("Supabase library load timed out."));
      }, 15000);
      script.src = SUPABASE_CDN;
      script.async = true;
      script.onload = function () {
        clearTimeout(timer);
        if (window.supabase && typeof window.supabase.createClient === "function") {
          resolve(window.supabase);
        } else {
          reject(new Error("Supabase library did not initialise."));
        }
      };
      script.onerror = function () {
        clearTimeout(timer);
        reject(new Error("Supabase library could not be loaded."));
      };
      (document.head || document.documentElement).appendChild(script);
    });
  }

  function init() {
    if (readyPromise) return readyPromise;
    readyPromise = (async function () {
      /* No keys configured: honest pending state, ZERO network requests
         (the CDN library is not loaded either). */
      if (!SUPABASE_URL || !SUPABASE_ANON_KEY) {
        configured = false;
        dispatch("api-checked", { configured: false });
        return false;
      }
      try {
        var lib = await loadSupabaseLibrary();
        client = lib.createClient(SUPABASE_URL, SUPABASE_ANON_KEY, {
          auth: {
            persistSession: true,
            autoRefreshToken: true,
            detectSessionInUrl: true
          }
        });
        configured = !!client;
      } catch (e) {
        client = null;
        configured = false;
      }
      if (configured) {
        /* Probe a real table: keys can be present before the SQL
           migrations have run, and until then the honest state is
           still "backend setup pending", not a page full of errors. */
        try {
          var probeTimer = null;
          var probe = await Promise.race([
            client.from("levels").select("id").limit(1),
            new Promise(function (resolve) {
              probeTimer = setTimeout(function () {
                resolve({ error: { message: "probe timed out" } });
              }, 8000);
            })
          ]);
          if (probeTimer) clearTimeout(probeTimer);
          if (probe && probe.error) configured = false;
        } catch (e) {
          configured = false;
        }
      }
      if (configured) {
        /* Lightweight session check (local storage read; also lets the
           client consume an auth link landing on this page). A failure
           here does not un-configure the backend. */
        try { await client.auth.getSession(); } catch (e) { /* ignore */ }
        try {
          client.auth.onAuthStateChange(function (event) {
            meCache = null;
            if (event === "SIGNED_IN") updateHeaderSoon();
          });
        } catch (e) { /* older client — header still updates on load */ }
        dispatch("api-ready", { configured: true });
      }
      dispatch("api-checked", { configured: configured });
      if (configured) {
        updateHeaderSoon();
        fetchSiteNoticeSoon();
      }
      return configured;
    })();
    return readyPromise;
  }

  function ready() { return init(); }

  /* Header / notice need document.body; defer until the DOM exists. */
  function whenDomReady(fn) {
    if (document.readyState === "loading") {
      document.addEventListener("DOMContentLoaded", function () { fn(); });
    } else {
      fn();
    }
  }
  function updateHeaderSoon() { whenDomReady(function () { updateHeader(); }); }
  function fetchSiteNoticeSoon() { whenDomReady(function () { fetchSiteNotice(); }); }

  /* ---------------- auth ---------------- */

  async function sessionUser() {
    var res = await client.auth.getSession();
    if (res && res.error) throw mapError(res.error);
    var session = res && res.data && res.data.session;
    return session ? session.user : null;
  }

  async function fetchProfile(user) {
    if (!user) return null;
    var profile = null;
    try {
      profile = await unwrap(
        client.from("profiles").select("*").eq("id", user.id).maybeSingle());
    } catch (e) { profile = null; /* profile row may lag the auth user */ }
    var meta = user.user_metadata || {};
    var merged = {};
    if (profile) Object.keys(profile).forEach(function (k) { merged[k] = profile[k]; });
    merged.id = user.id;
    merged.email = (profile && profile.email) || user.email || null;
    if (!merged.full_name) merged.full_name = meta.full_name || null;
    if (!merged.role) merged.role = "student";
    if (merged.is_active === undefined || merged.is_active === null) merged.is_active = true;
    ["level_id", "curriculum_id", "program_id"].forEach(function (k) {
      if (merged[k] === undefined) merged[k] = meta[k] || null;
    });
    if (!merged.email_verified_at) {
      merged.email_verified_at = user.email_confirmed_at || null;
    }
    return merged;
  }

  /* Current signed-in profile, or null when logged out / unconfigured.
     Never rejects for the logged-out case (callers rely on null). */
  function me(force) {
    return ready().then(async function (ok) {
      if (!ok || !client) return null;
      if (!force && meCache && Date.now() - meCache.at < 10000) return meCache.user;
      if (mePromise && !force) return mePromise;
      mePromise = (async function () {
        try {
          var user = await sessionUser();
          var profile = user ? await fetchProfile(user) : null;
          meCache = { at: Date.now(), user: profile };
          return profile;
        } finally {
          mePromise = null;
        }
      })();
      return mePromise;
    });
  }

  async function requireUserId() {
    var user = await sessionUser();
    if (!user) {
      var err = new Error("Please login to continue.");
      err.status = 401;
      throw err;
    }
    return user.id;
  }

  function register(data) {
    data = data || {};
    return withBackend(async function () {
      function metaVal(v) { return v === undefined || v === "" ? null : v; }
      var res = await client.auth.signUp({
        email: String(data.email || "").trim(),
        password: data.password || "",
        options: {
          emailRedirectTo: VERIFY_REDIRECT,
          data: {
            full_name: metaVal(data.full_name || data.name),
            level_slug: metaVal(data.level_slug),
            curriculum_slug: metaVal(data.curriculum_slug),
            program_slug: metaVal(data.program_slug),
            level_id: metaVal(data.level_id),
            curriculum_id: metaVal(data.curriculum_id),
            program_id: metaVal(data.program_id)
          }
        }
      });
      if (res.error) throw mapError(res.error);
      var user = res.data && res.data.user;
      var session = res.data && res.data.session;
      meCache = null;
      var profile = session && user ? await fetchProfile(user) : null;
      return {
        user: profile || user || null,
        needs_verification: !session,
        message: !session
          ? "✓ Account created! Please check your email to confirm your account, then login."
          : undefined
      };
    });
  }

  function login(email, password) {
    var body = (email && typeof email === "object")
      ? email : { email: email, password: password };
    return withBackend(async function () {
      var res = await client.auth.signInWithPassword({
        email: String(body.email || "").trim(),
        password: body.password || ""
      });
      if (res.error) throw mapError(res.error);
      meCache = null;
      var profile = await fetchProfile(res.data && res.data.user);
      if (profile && profile.is_active === false) {
        try { await client.auth.signOut(); } catch (e) { /* already out */ }
        meCache = null;
        var blocked = new Error(
          "Your account has been blocked by the admin. Please contact us " +
          "through the Contact page.");
        blocked.status = 403;
        throw blocked;
      }
      updateHeaderSoon();
      return { user: profile, session: res.data && res.data.session };
    });
  }

  function logout() {
    return withBackend(async function () {
      var res = await client.auth.signOut();
      meCache = null;
      if (res && res.error) throw mapError(res.error);
      return { ok: true };
    });
  }

  function forgotPassword(email) {
    var body = (email && typeof email === "object") ? email : { email: email };
    return withBackend(async function () {
      var res = await client.auth.resetPasswordForEmail(
        String(body.email || "").trim(),
        { redirectTo: RESET_REDIRECT });
      if (res && res.error) throw mapError(res.error);
      return {
        ok: true,
        message: "✓ If an account exists for that email, password reset " +
                 "instructions will be sent to it. Please check your inbox " +
                 "(and spam folder)."
      };
    });
  }

  /* Supabase recovery links land on /reset-password carrying a session
     (hash tokens or a PKCE ?code=), which the client consumes on load.
     The legacy token argument is therefore only used if it looks like a
     PKCE code and no session exists yet; the password update itself is
     auth.updateUser() on the recovery session. */
  function resetPassword(token, newPassword) {
    var body = (token && typeof token === "object")
      ? token : { token: token, new_password: newPassword };
    var password = body.new_password != null ? body.new_password : body.password;
    return withBackend(async function () {
      var user = await sessionUser();
      if (!user && body.token) {
        try {
          var exchanged = await client.auth.exchangeCodeForSession(String(body.token));
          if (!exchanged.error) user = await sessionUser();
        } catch (e) { /* not a PKCE code — fall through to the error */ }
      }
      if (!user) {
        throw new Error(
          "This password reset link is invalid or has expired. Please " +
          "request a new one from Forgot Password.");
      }
      var res = await client.auth.updateUser({ password: password });
      if (res && res.error) throw mapError(res.error);
      meCache = null;
      return { ok: true, message: "✓ Your password has been reset. Please login with your new password." };
    });
  }

  /* Supabase confirmation links land on /verify-email with a session
     (or a PKCE ?code=). There is no separate token to post back: being
     signed in from that link IS the verification. */
  function verifyEmail(token) {
    var body = (token && typeof token === "object") ? token : { token: token };
    return withBackend(async function () {
      var user = await sessionUser();
      var code = body.code || body.token;
      if (!user && code) {
        try {
          var exchanged = await client.auth.exchangeCodeForSession(String(code));
          if (!exchanged.error) user = await sessionUser();
        } catch (e) { /* legacy token — no session to exchange */ }
      }
      if (!user) {
        /* Callers treat a resolved promise as success, so an unverified
           state must reject rather than resolve {verified:false}. */
        var err = new Error(
          "We could not verify your email from this link. It may have " +
          "expired — please resend the verification email below, or " +
          "login if you have already verified.");
        err.verified = false;
        throw err;
      }
      meCache = null;
      return {
        verified: true,
        ok: true,
        email_verified_at: user.email_confirmed_at || null,
        message: "✓ Your email is verified. You can now login to your account."
      };
    });
  }

  function resendVerification(email) {
    var body = (email && typeof email === "object") ? email : { email: email };
    return withBackend(async function () {
      var address = String(body.email || "").trim();
      if (!address) {
        var user = await sessionUser();
        address = user && user.email ? user.email : "";
      }
      if (!address) throw new Error("Please enter your email address first.");
      var res = await client.auth.resend({
        type: "signup",
        email: address,
        options: { emailRedirectTo: VERIFY_REDIRECT }
      });
      if (res && res.error) throw mapError(res.error);
      return {
        ok: true,
        message: "✓ If an unverified account exists for that email, a new " +
                 "verification email will be sent. Please check your inbox " +
                 "(and spam folder)."
      };
    });
  }

  function changePassword(currentPassword, newPassword) {
    var body = (currentPassword && typeof currentPassword === "object")
      ? currentPassword
      : { current_password: currentPassword, new_password: newPassword };
    var next = body.new_password != null ? body.new_password : body.password;
    return withBackend(async function () {
      var user = await sessionUser();
      if (!user || !user.email) {
        var err = new Error("Please login to continue.");
        err.status = 401;
        throw err;
      }
      /* Re-authenticate with the current password before changing it. */
      var check = await client.auth.signInWithPassword({
        email: user.email,
        password: body.current_password || ""
      });
      if (check.error) {
        throw new Error("Your current password is incorrect. Please check and try again.");
      }
      var res = await client.auth.updateUser({ password: next });
      if (res && res.error) throw mapError(res.error);
      meCache = null;
      return { ok: true, message: "✓ Your password has been changed." };
    });
  }

  /* ---------------- catalogue lookups ---------------- */

  /* Shared list query: parent filter + optional search/slug/published. */
  function catalogueList(table, params, parentKey, selectCols) {
    return withBackend(async function () {
      params = params || {};
      var q = client.from(table).select(selectCols || "*");
      if (parentKey && params[parentKey]) q = q.eq(parentKey, params[parentKey]);
      ["level_id", "curriculum_id", "program_id", "subject_id", "chapter_id"]
        .forEach(function (k) {
          if (k !== parentKey && params[k]) q = q.eq(k, params[k]);
        });
      if (params.slug) q = q.eq("slug", params.slug);
      if (params.is_published !== undefined && params.is_published !== null) {
        q = q.eq("is_published", params.is_published === true || params.is_published === "true");
      }
      var search = params.search || params.q;
      if (search) q = q.ilike("name", likeTerm(search));
      q = q.order("sort_order", { ascending: true }).order("name", { ascending: true });
      if (params.limit) q = q.limit(Number(params.limit) || 100);
      return asList(await unwrap(q));
    });
  }

  function parentParams(value, key) {
    if (value && typeof value === "object") return value;
    var p = {};
    if (value != null && value !== "") p[key] = value;
    return p;
  }

  function listLevels(params) { return catalogueList("levels", params || {}); }
  function listCurricula(params) { return catalogueList("curricula", params || {}); }
  function listPrograms(levelId) {
    return withBackend(async function () {
      var params = parentParams(levelId, "level_id");
      var q = client.from("programs").select("*, levels(name, slug)");
      if (params.level_id) q = q.eq("level_id", params.level_id);
      if (params.slug) q = q.eq("slug", params.slug);
      var search = params.search || params.q;
      if (search) q = q.ilike("name", likeTerm(search));
      var rows = asList(await unwrap(
        q.order("sort_order", { ascending: true }).order("name", { ascending: true })));
      rows.forEach(function (r) {
        if (r.levels) {
          r.level_name = r.levels.name || "";
          r.level_slug = r.levels.slug || "";
          delete r.levels;
        }
      });
      return rows;
    });
  }
  function listSubjects(levelId) {
    return catalogueList("subjects", parentParams(levelId, "level_id"), "level_id");
  }
  function listChapters(subjectId) {
    return catalogueList("chapters", parentParams(subjectId, "subject_id"), "subject_id");
  }
  function listTopics(chapterId) {
    return catalogueList("topics", parentParams(chapterId, "chapter_id"), "chapter_id");
  }

  /* Cached lookups + name helpers (levels/curricula/programs/subjects).
     Unconfigured: resolves with empty lists and makes no requests, so
     optional UI (register selects, search filters) never breaks. */
  var lookups = { levels: [], curricula: [], programs: [], subjects: [] };
  var lookupsPromise = null;
  function loadLookups(force) {
    if (lookupsPromise && !force) return lookupsPromise;
    lookupsPromise = (async function () {
      var jobs = [
        ["levels", listLevels], ["curricula", listCurricula],
        ["programs", function () { return listPrograms(); }],
        ["subjects", function () { return listSubjects(); }]
      ];
      await Promise.all(jobs.map(async function (job) {
        try { lookups[job[0]] = await job[1](); }
        catch (e) { lookups[job[0]] = []; }
      }));
      return lookups;
    })();
    return lookupsPromise;
  }
  function findRow(list, idOrSlug) {
    if (idOrSlug == null) return null;
    for (var i = 0; i < list.length; i++) {
      if (String(list[i].id) === String(idOrSlug) || list[i].slug === idOrSlug) {
        return list[i];
      }
    }
    return null;
  }
  function levelName(id) { var r = findRow(lookups.levels, id); return r ? r.name || r.slug || "" : ""; }
  function curriculumName(id) { var r = findRow(lookups.curricula, id); return r ? r.name || r.slug || "" : ""; }
  function subjectName(id) { var r = findRow(lookups.subjects, id); return r ? r.name || r.slug || "" : ""; }
  function levelBySlug(slug) {
    for (var i = 0; i < lookups.levels.length; i++) {
      if (lookups.levels[i].slug === slug) return lookups.levels[i];
    }
    return null;
  }
  function levelByName(name) {
    for (var i = 0; i < lookups.levels.length; i++) {
      if (String(lookups.levels[i].name || "").toLowerCase() ===
          String(name || "").toLowerCase()) return lookups.levels[i];
    }
    return null;
  }
  /* Resolve a level reference (uuid or slug) to its slug for RPCs that
     take p_level_slug. Unknown uuids pass through unchanged. */
  async function levelSlugOf(ref) {
    if (ref == null || ref === "") return null;
    if (!isUuid(ref)) return String(ref);
    var row = findRow(lookups.levels, ref);
    if (!row) {
      await loadLookups();
      row = findRow(lookups.levels, ref);
    }
    return row && row.slug ? row.slug : String(ref);
  }

  /* ---------------- quizzes / daily / leaderboard ---------------- */

  var QUIZ_SELECT =
    "*, levels(name), curricula(name), programs(name), subjects(name), " +
    "chapters(name), topics(name)";

  function flattenQuiz(row) {
    if (!row || typeof row !== "object") return row;
    [["levels", "level_name"], ["curricula", "curriculum_name"],
     ["programs", "program_name"], ["subjects", "subject_name"],
     ["chapters", "chapter_name"], ["topics", "topic_name"]
    ].forEach(function (pair) {
      if (row[pair[0]]) {
        row[pair[1]] = row[pair[0]].name || "";
        delete row[pair[0]];
      }
    });
    return row;
  }

  function listQuizzes(filters) {
    filters = filters || {};
    return withBackend(async function () {
      var q = client.from("quizzes").select(QUIZ_SELECT);
      var eq = {
        level_id: filters.level_id || filters.levelId,
        curriculum_id: filters.curriculum_id || filters.curriculumId,
        program_id: filters.program_id || filters.programId,
        subject_id: filters.subject_id || filters.subjectId,
        chapter_id: filters.chapter_id || filters.chapterId,
        topic_id: filters.topic_id || filters.topicId,
        difficulty: filters.difficulty,
        quiz_type: filters.quiz_type || filters.quizType || filters.type,
        access: filters.access,
        slug: filters.slug
      };
      Object.keys(eq).forEach(function (k) {
        if (eq[k] !== undefined && eq[k] !== null && eq[k] !== "") q = q.eq(k, eq[k]);
      });
      var published = filters.is_published !== undefined ? filters.is_published
        : filters.published !== undefined ? filters.published : true;
      if (published !== null && published !== "all") {
        q = q.eq("is_published", published === true || published === "true");
      }
      var search = filters.search || filters.q;
      if (search) q = q.ilike("title", likeTerm(search));
      q = q.order("created_at", { ascending: false });
      var limit = Number(filters.limit) || 200;
      var offset = Number(filters.offset) || 0;
      q = q.range(offset, offset + limit - 1);
      return asList(await unwrap(q)).map(flattenQuiz);
    });
  }

  function getQuiz(id) {
    return withBackend(async function () {
      var ref = idOf(id);
      var q = client.from("quizzes").select(QUIZ_SELECT);
      q = isUuid(ref) ? q.eq("id", ref) : q.eq("slug", String(ref));
      var row = await unwrap(q.maybeSingle());
      if (!row) {
        var err = new Error("This quiz was not found, or it is not published yet.");
        err.status = 404;
        throw err;
      }
      return flattenQuiz(row);
    });
  }

  /* RPC returns student-safe questions only (array, or {quiz, questions}
     — play.js handles both, so the shape is passed through untouched). */
  function getQuizQuestions(id) {
    return withBackend(function () {
      return rpc("get_quiz_questions", { p_quiz_id: idOf(id) });
    });
  }

  /* Normalise a submit RPC result to the flat result object play.js
     renders, whether the RPC returns it flat or wrapped in {attempt}. */
  function normalizeResult(data) {
    if (!data || typeof data !== "object" || Array.isArray(data)) return data;
    if (data.attempt && typeof data.attempt === "object") {
      var flat = {};
      Object.keys(data.attempt).forEach(function (k) { flat[k] = data.attempt[k]; });
      Object.keys(data).forEach(function (k) {
        if (k !== "attempt") flat[k] = data[k];
      });
      if (!flat.attempt_id && flat.id) flat.attempt_id = flat.id;
      return flat;
    }
    return data;
  }

  function submitAttempt(quizId, answers, timeTakenSeconds) {
    var body = (answers && typeof answers === "object" && !Array.isArray(answers) &&
                (answers.answers !== undefined || answers.time_taken_seconds !== undefined))
      ? answers
      : { answers: answers, time_taken_seconds: timeTakenSeconds };
    return withBackend(async function () {
      var data = await rpc("submit_attempt", {
        p_quiz_id: idOf(quizId),
        p_answers: body.answers || {},
        p_time_taken_seconds: Number(body.time_taken_seconds) || 0
      });
      return normalizeResult(data);
    });
  }

  /* levelId may be a level uuid (daily page links) or a slug (URLs);
     the RPC takes p_level_slug either way. */
  function getDailyQuiz(levelId, count) {
    var p = (levelId && typeof levelId === "object") ? levelId : {};
    if (typeof levelId === "string" || typeof levelId === "number") p.level_id = levelId;
    if (count != null) p.count = count;
    return withBackend(async function () {
      var slug = p.level_slug || p.level || await levelSlugOf(p.level_id);
      return rpc("get_daily_quiz", {
        p_level_slug: slug || null,
        p_count: Number(p.count) || 10
      });
    });
  }

  function submitDailyAttempt(payload) {
    payload = payload || {};
    return withBackend(async function () {
      var slug = payload.level_slug || payload.level ||
        await levelSlugOf(payload.level_id);
      var data = await rpc("submit_daily_attempt", {
        p_answers: payload.answers || {},
        p_time_taken_seconds: Number(payload.time_taken_seconds) || 0,
        p_level_slug: slug || null,
        p_count: Number(payload.count) || 10
      });
      return normalizeResult(data);
    });
  }

  function getLeaderboard(period) {
    var p = (period && typeof period === "object") ? period
      : { period: period || "overall" };
    return withBackend(async function () {
      var data = await rpc("get_leaderboard", { p_period: p.period || "overall" });
      return asList(data);
    });
  }

  /* ---------------- my account ---------------- */

  function myAttempts(params) {
    params = params || {};
    return withBackend(async function () {
      var uid = await requireUserId();
      var q = client.from("attempts").select("*").eq("student_id", uid);
      if (params.mode) q = q.eq("mode", params.mode);
      q = q.order("created_at", { ascending: false });
      var limit = Number(params.limit) || 100;
      var offset = Number(params.offset) || 0;
      return asList(await unwrap(q.range(offset, offset + limit - 1)));
    });
  }

  /* Attempt + review built from attempt_answers question snapshots.
     Returns the attempt fields flat, plus review[] and answers[] (the
     same rows) so both play.js shapes work. */
  function getAttempt(id) {
    return withBackend(async function () {
      var uid = await requireUserId();
      var attempt = await unwrap(client.from("attempts").select("*")
        .eq("id", idOf(id)).eq("student_id", uid).maybeSingle());
      if (!attempt) {
        var err = new Error("This attempt was not found, or it does not belong to your account.");
        err.status = 404;
        throw err;
      }
      var rows = asList(await unwrap(client.from("attempt_answers").select("*")
        .eq("attempt_id", attempt.id).order("created_at", { ascending: true })));
      var review = rows.map(function (row) {
        var snap = row.question_snapshot || {};
        if (typeof snap === "string") {
          try { snap = JSON.parse(snap); } catch (e) { snap = {}; }
        }
        return {
          question_id: row.question_id,
          type: snap.type || "mcq",
          stem: snap.stem || "",
          options: snap.options || [],
          image_url: snap.image_url || null,
          marks: snap.marks != null ? snap.marks : null,
          marks_awarded: row.marks_awarded,
          is_correct: row.is_correct,
          student_answer: row.student_answer,
          correct_answer: row.correct_answer,
          explanation: row.explanation || snap.explanation || ""
        };
      });
      var out = {};
      Object.keys(attempt).forEach(function (k) { out[k] = attempt[k]; });
      if (out.passing_marks == null && attempt.quiz_id) {
        try {
          var quiz = await unwrap(client.from("quizzes")
            .select("passing_marks").eq("id", attempt.quiz_id).maybeSingle());
          if (quiz) out.passing_marks = quiz.passing_marks;
        } catch (e) { /* review still renders without it */ }
      }
      out.attempt = attempt;
      out.review = review;
      out.answers = review;
      return out;
    });
  }

  /* Report RPC rows: dashboard reads total/correct/accuracy; the RPCs
     may name the count "answered" — normalise both ways. */
  function normalizeReportRows(data, wrapperKeys) {
    var rows = asList(data);
    if (!rows.length && data && typeof data === "object") {
      (wrapperKeys || []).forEach(function (k) {
        if (!rows.length && Array.isArray(data[k])) rows = data[k];
      });
    }
    return rows.map(function (row) {
      if (row && typeof row === "object") {
        if (row.total == null && row.answered != null) row.total = row.answered;
        if (row.answered == null && row.total != null) row.answered = row.total;
        if (row.accuracy == null && row.total > 0 && row.correct != null) {
          row.accuracy = Math.round((Number(row.correct) / Number(row.total)) * 1000) / 10;
        }
      }
      return row;
    });
  }

  function myAnswerStats() {
    return withBackend(async function () {
      return normalizeReportRows(await rpc("get_my_answer_stats", {}),
        ["stats", "subjects", "topics"]);
    });
  }
  function getSubjectReport() {
    return withBackend(async function () {
      return normalizeReportRows(await rpc("get_subject_report", {}), ["subjects"]);
    });
  }
  function getWeakTopics(limit) {
    var n = (limit && typeof limit === "object") ? limit.limit : limit;
    return withBackend(async function () {
      var rows = normalizeReportRows(
        await rpc("get_weak_topics", {}), ["topics"]);
      return n != null ? rows.slice(0, Number(n) || 10) : rows;
    });
  }
  function createWeakTopicPractice(payload) {
    /* The RPC takes no arguments; it derives weak topics server-side.
       Any payload from older callers is accepted and ignored. */
    return withBackend(async function () {
      var data = await rpc("create_weak_topic_practice", {});
      if (data && typeof data === "object" && !data.quiz_id) {
        if (data.quiz && data.quiz.id) data.quiz_id = data.quiz.id;
        else if (data.id) data.quiz_id = data.id;
      }
      return data;
    });
  }

  /* Favourite / bookmarked quizzes: return flattened quiz rows
     (id + quiz_id + title + level_name/subject_name/difficulty). */
  function savedQuizzes(table, stampKey) {
    return withBackend(async function () {
      var uid = await requireUserId();
      var rows = asList(await unwrap(client.from(table)
        .select("quiz_id, created_at, quizzes(" + QUIZ_SELECT + ")")
        .eq("student_id", uid)
        .order("created_at", { ascending: false })));
      return rows.filter(function (r) { return r.quizzes; }).map(function (r) {
        var quiz = flattenQuiz(r.quizzes);
        quiz.quiz_id = r.quiz_id;
        quiz[stampKey] = r.created_at;
        return quiz;
      });
    });
  }
  function listFavourites() { return savedQuizzes("favourites", "favourited_at"); }
  function listBookmarks() { return savedQuizzes("bookmarks", "bookmarked_at"); }

  function saveQuizRow(table, quizId) {
    return withBackend(async function () {
      var uid = await requireUserId();
      await unwrap(client.from(table)
        .upsert({ student_id: uid, quiz_id: idOf(quizId) },
                { onConflict: "student_id,quiz_id", ignoreDuplicates: true }));
      return { ok: true, quiz_id: idOf(quizId) };
    });
  }
  function removeQuizRow(table, quizId) {
    return withBackend(async function () {
      var uid = await requireUserId();
      await unwrap(client.from(table).delete()
        .eq("student_id", uid).eq("quiz_id", idOf(quizId)));
      return { ok: true, quiz_id: idOf(quizId) };
    });
  }
  function addFavourite(quizId) {
    return saveQuizRow("favourites", quizId).then(function (r) {
      r.favourite = true;
      return r;
    });
  }
  function toggleFavourite(quizId) {
    return withBackend(async function () {
      var uid = await requireUserId();
      var existing = await unwrap(client.from("favourites")
        .select("quiz_id").eq("student_id", uid).eq("quiz_id", idOf(quizId))
        .maybeSingle());
      if (existing) {
        await unwrap(client.from("favourites").delete()
          .eq("student_id", uid).eq("quiz_id", idOf(quizId)));
        return { ok: true, favourite: false, quiz_id: idOf(quizId) };
      }
      await unwrap(client.from("favourites")
        .insert({ student_id: uid, quiz_id: idOf(quizId) }));
      return { ok: true, favourite: true, quiz_id: idOf(quizId) };
    });
  }
  function bookmarkQuiz(quizId) { return saveQuizRow("bookmarks", quizId); }
  function unbookmarkQuiz(quizId) { return removeQuizRow("bookmarks", quizId); }

  /* Favourite questions: flattened question rows, never with answers. */
  function listFavouriteQuestions() {
    return withBackend(async function () {
      var uid = await requireUserId();
      var rows = asList(await unwrap(client.from("favourite_questions")
        .select("question_id, created_at, questions(*, levels(name), " +
                "subjects(name), chapters(name), topics(name))")
        .eq("student_id", uid)
        .order("created_at", { ascending: false })));
      return rows.filter(function (r) { return r.questions; }).map(function (r) {
        var q = r.questions;
        [["levels", "level_name"], ["subjects", "subject_name"],
         ["chapters", "chapter_name"], ["topics", "topic_name"]
        ].forEach(function (pair) {
          if (q[pair[0]]) { q[pair[1]] = q[pair[0]].name || ""; delete q[pair[0]]; }
        });
        q.question_id = r.question_id;
        q.favourited_at = r.created_at;
        return q;
      });
    });
  }
  function favouriteQuestion(questionId) {
    return withBackend(async function () {
      var uid = await requireUserId();
      await unwrap(client.from("favourite_questions")
        .upsert({ student_id: uid, question_id: idOf(questionId) },
                { onConflict: "student_id,question_id", ignoreDuplicates: true }));
      return { ok: true, question_id: idOf(questionId) };
    });
  }
  function unfavouriteQuestion(questionId) {
    return withBackend(async function () {
      var uid = await requireUserId();
      await unwrap(client.from("favourite_questions").delete()
        .eq("student_id", uid).eq("question_id", idOf(questionId)));
      return { ok: true, question_id: idOf(questionId) };
    });
  }

  /* Drafts: one row per student+quiz; submit deletes it server-side. */
  function listDrafts() {
    return withBackend(async function () {
      var uid = await requireUserId();
      var rows = asList(await unwrap(client.from("attempt_drafts")
        .select("*, quizzes(title)").eq("student_id", uid)
        .order("updated_at", { ascending: false })));
      return rows
        .filter(function (d) {
          return d.answers && Object.keys(d.answers).length > 0;
        })
        .map(function (d) {
          d.quiz_title = d.quizzes ? d.quizzes.title : null;
          delete d.quizzes;
          return d;
        });
    });
  }
  function getDraft(quizId) {
    return withBackend(async function () {
      var uid = await requireUserId();
      return unwrap(client.from("attempt_drafts").select("*")
        .eq("student_id", uid).eq("quiz_id", idOf(quizId)).maybeSingle());
    });
  }
  function saveDraft(quizId, data) {
    data = data || {};
    return withBackend(async function () {
      var uid = await requireUserId();
      var row = await unwrap(client.from("attempt_drafts").upsert({
        student_id: uid,
        quiz_id: idOf(quizId),
        answers: data.answers || {},
        current_index: Number(data.current_index) || 0,
        marked: Array.isArray(data.marked) ? data.marked : [],
        remaining_seconds: data.remaining_seconds != null
          ? Number(data.remaining_seconds) : null
      }, { onConflict: "student_id,quiz_id" }).select().single());
      return row;
    });
  }

  function getProfile() {
    return withBackend(async function () {
      var user = await me(true);
      if (!user) {
        var err = new Error("Please login to continue.");
        err.status = 401;
        throw err;
      }
      return user;
    });
  }

  /* Resolve a *_id patch value that arrived as a slug to its uuid. */
  async function resolveCatalogueId(listName, value) {
    if (value == null || value === "" || isUuid(value)) return value || null;
    var row = findRow(lookups[listName], value);
    if (!row) {
      await loadLookups();
      row = findRow(lookups[listName], value);
    }
    return row ? row.id : value;
  }

  function updateProfile(patchData) {
    patchData = patchData || {};
    return withBackend(async function () {
      var uid = await requireUserId();
      /* Allowlist only — role / is_active / email are never self-editable. */
      var patch = {};
      if (patchData.full_name !== undefined) patch.full_name = patchData.full_name;
      var idFields = [["level_id", "levels"], ["curriculum_id", "curricula"],
                      ["program_id", "programs"]];
      for (var i = 0; i < idFields.length; i++) {
        var key = idFields[i][0];
        if (patchData[key] !== undefined) {
          patch[key] = await resolveCatalogueId(idFields[i][1], patchData[key]);
        }
      }
      var prefs = patchData.notification_prefs || patchData.notification_preferences;
      if (prefs && typeof prefs === "object") {
        var current = await me();
        patch.notification_prefs = Object.assign(
          {}, (current && current.notification_prefs) || {}, prefs);
      }
      if (!Object.keys(patch).length) return me(true);
      await unwrap(client.from("profiles").update(patch).eq("id", uid)
        .select().single());
      meCache = null;
      return me(true);
    });
  }

  function updateNotificationPreferences(prefs) {
    return updateProfile({ notification_prefs: prefs || {} });
  }

  /* A request only — the account is NOT deleted until the admin
     processes it. UI wording must say "request sent". */
  function deleteAccountRequest(reason) {
    var body = (reason && typeof reason === "object") ? reason : { reason: reason || "" };
    return withBackend(async function () {
      var uid = await requireUserId();
      try {
        var row = await unwrap(client.from("account_deletion_requests")
          .insert({ user_id: uid, reason: body.reason || null, status: "pending" })
          .select().single());
        return {
          ok: true, request: row,
          message: "✓ Your account deletion request has been sent. The admin " +
                   "will process it — your account is not deleted yet."
        };
      } catch (e) {
        if (e && e.code === "23505") {
          var existing = await unwrap(client.from("account_deletion_requests")
            .select("*").eq("user_id", uid).eq("status", "pending").maybeSingle());
          return {
            ok: true, request: existing,
            message: "✓ Your account deletion request was already sent and " +
                     "is waiting for the admin — your account is not deleted yet."
          };
        }
        throw e;
      }
    });
  }

  /* Notifications: own rows + broadcasts (user_id null), read state
     merged from notification_reads. Expired rows are hidden. */
  async function visibleNotifications(uid, limit) {
    var rows = asList(await unwrap(client.from("notifications")
      .select("*, announcements(audience)")
      .or("user_id.eq." + uid + ",user_id.is.null")
      .order("created_at", { ascending: false })
      .limit(limit || 50)));
    var now = Date.now();
    var profile = await me();
    var role = profile && profile.role;
    return rows.filter(function (n) {
      if (n.expires_at && new Date(n.expires_at).getTime() < now) return false;
      var audience = n.announcements && n.announcements.audience;
      if (n.user_id == null && audience && audience !== "all" &&
          audience !== role) return false;
      return true;
    }).map(function (n) {
      delete n.announcements;
      n.link = n.link_url || null;
      return n;
    });
  }

  function listNotifications(params) {
    params = params || {};
    return withBackend(async function () {
      var uid = await requireUserId();
      var rows = await visibleNotifications(uid, Number(params.limit) || 50);
      var reads = asList(await unwrap(client.from("notification_reads")
        .select("notification_id, read_at").eq("user_id", uid)));
      var readMap = {};
      reads.forEach(function (r) { readMap[r.notification_id] = r.read_at; });
      rows.forEach(function (n) {
        n.is_read = !!readMap[n.id];
        n.read = n.is_read;
        n.read_at = readMap[n.id] || null;
      });
      if (params.unread_only) rows = rows.filter(function (n) { return !n.is_read; });
      return rows;
    });
  }

  function markNotificationRead(id) {
    return withBackend(async function () {
      var uid = await requireUserId();
      await unwrap(client.from("notification_reads").upsert(
        { notification_id: idOf(id), user_id: uid },
        { onConflict: "notification_id,user_id", ignoreDuplicates: true }));
      return { ok: true };
    });
  }

  function markAllNotificationsRead() {
    return withBackend(async function () {
      var uid = await requireUserId();
      var rows = await visibleNotifications(uid, 500);
      if (rows.length) {
        await unwrap(client.from("notification_reads").upsert(
          rows.map(function (n) {
            return { notification_id: n.id, user_id: uid };
          }),
          { onConflict: "notification_id,user_id", ignoreDuplicates: true }));
      }
      return { ok: true, unread_count: 0 };
    });
  }

  var REPORT_REASONS = ["wrong_answer", "wrong_explanation", "typo",
                        "unclear", "outdated", "duplicate",
                        "inappropriate", "other"];
  function reportQuestion(questionId, reason, details) {
    var body = (questionId && typeof questionId === "object")
      ? questionId
      : { question_id: idOf(questionId), reason: reason, details: details || "" };
    return withBackend(async function () {
      var uid = await requireUserId();
      var mappedReason = REPORT_REASONS.indexOf(body.reason) >= 0
        ? body.reason : "other";
      var text = String(body.details || "").slice(0, 1000);
      if (mappedReason !== body.reason && body.reason) {
        text = ("[" + body.reason + "] " + text).slice(0, 1000);
      }
      try {
        var row = await unwrap(client.from("question_reports").insert({
          question_id: body.question_id,
          reporter_id: uid,
          reason: mappedReason,
          details: text || null,
          status: "open"
        }).select().single());
        return {
          ok: true, report: row,
          message: "✓ Thank you — your report has been sent to the admin for checking."
        };
      } catch (e) {
        if (e && e.code === "23505") {
          var existing = await unwrap(client.from("question_reports").select("*")
            .eq("question_id", body.question_id).eq("reporter_id", uid)
            .eq("status", "open").maybeSingle());
          return {
            ok: true, report: existing,
            message: "✓ You have already reported this question — the admin " +
                     "will check it. Thank you."
          };
        }
        throw e;
      }
    });
  }

  var FEEDBACK_CATEGORIES = {
    bug: "bug", suggestion: "suggestion", content: "content",
    question_content: "content", general: "other", other: "other"
  };
  function submitFeedback(payload) {
    payload = (payload && typeof payload === "object") ? payload : {};
    return withBackend(async function () {
      var user = await sessionUser();
      var message = String(payload.message || payload.body || "").trim();
      if (payload.subject) message = "[" + payload.subject + "] " + message;
      var row = {
        user_id: user ? user.id : null,
        name: payload.name || null,
        email: payload.email || (user ? user.email : null),
        category: FEEDBACK_CATEGORIES[payload.category] || "other",
        message: message.slice(0, 2000),
        page_url: payload.page_url || payload.pageUrl ||
          (window.location ? window.location.href : null),
        status: "new"
      };
      var optional = [];
      if (payload.subject) { row.subject = payload.subject; optional.push("subject"); }
      if (payload.rating != null) { row.rating = payload.rating; optional.push("rating"); }
      var saved = await insertWithOptional("feedback", row, optional, false);
      return {
        ok: true, feedback: saved,
        message: "✓ Thank you — your feedback has been sent."
      };
    });
  }

  /* ---------------- settings ---------------- */

  /* site_settings rows are {key, value:jsonb}. The UI works with a flat
     map: {site_notice: "text", site_name: "...", premium_enabled: false,
     backup_schedule: {...}}. {text:"..."} unwraps to the string and a
     lone {enabled:bool} unwraps to the boolean; richer objects (like
     backup_schedule) pass through as objects. */
  function unwrapSettingValue(value) {
    if (value && typeof value === "object" && !Array.isArray(value)) {
      var keys = Object.keys(value);
      if (keys.length === 1 && keys[0] === "text") return value.text;
      if (keys.length === 1 && keys[0] === "enabled") return value.enabled;
      if (keys.length === 1 && keys[0] === "value") return value.value;
    }
    return value;
  }
  function wrapSettingValue(value) {
    if (typeof value === "string") return { text: value };
    if (typeof value === "boolean") return { enabled: value };
    if (value == null) return { text: "" };
    if (typeof value === "object") return value;
    return { value: value };
  }

  async function settingsMap() {
    var rows = asList(await unwrap(
      client.from("site_settings").select("key, value")));
    var map = {};
    rows.forEach(function (r) { map[r.key] = unwrapSettingValue(r.value); });
    return map;
  }

  function getSettings() {
    return withBackend(function () { return settingsMap(); });
  }
  function adminGetSettings() { return getSettings(); }

  function saveSettings(data) {
    data = data || {};
    return withBackend(async function () {
      var rows = Object.keys(data).map(function (key) {
        return { key: key, value: wrapSettingValue(data[key]) };
      });
      if (rows.length) {
        await unwrap(client.from("site_settings")
          .upsert(rows, { onConflict: "key" }));
      }
      logActivity("settings.update", "site_settings", null,
        { keys: Object.keys(data) });
      return settingsMap();
    });
  }

  /* ---------------- admin: activity log (best-effort) ---------------- */

  /* Fire-and-forget: a failed log insert never fails the admin action. */
  function logActivity(action, entity, entityId, details) {
    if (!client) return;
    (async function () {
      try {
        var user = await sessionUser();
        await client.from("activity_logs").insert({
          actor_id: user ? user.id : null,
          action: action,
          entity: entity,
          entity_id: isUuid(entityId) ? entityId : null,
          details: details || {}
        });
      } catch (e) { /* audit is best-effort from the browser */ }
    })();
  }

  /* ---------------- admin: generic CRUD ---------------- */

  var ADMIN_TABLES = ["levels", "curricula", "programs", "subjects",
    "chapters", "topics", "questions", "quizzes", "site_settings",
    "feedback", "question_reports", "announcements", "activity_logs",
    "backup_records", "profiles", "entitlements",
    "account_deletion_requests"];
  var SEARCH_COLUMN = {
    questions: "stem", quizzes: "title", feedback: "message",
    announcements: "title", activity_logs: "action",
    question_reports: "details", profiles: "full_name"
  };
  var SORT_ORDER_TABLES = ["levels", "curricula", "programs", "subjects",
    "chapters", "topics"];

  function checkAdminTable(entity) {
    if (ADMIN_TABLES.indexOf(entity) < 0) {
      throw new Error("Unknown admin section: " + entity);
    }
    return entity;
  }

  function applyAdminFilters(q, entity, params) {
    params = params || {};
    var search = params.search || params.q;
    if (search) {
      if (entity === "profiles") {
        var term = orTerm(search);
        q = q.or("full_name.ilike." + term + ",email.ilike." + term);
      } else {
        q = q.ilike(SEARCH_COLUMN[entity] || "name", likeTerm(search));
      }
    }
    ["level_id", "curriculum_id", "program_id", "subject_id", "chapter_id",
     "topic_id", "quiz_id", "student_id", "user_id", "reporter_id",
     "status", "difficulty", "type", "quiz_type", "access", "role",
     "category", "audience", "kind", "slug"].forEach(function (k) {
      if (params[k] !== undefined && params[k] !== null && params[k] !== "") {
        q = q.eq(k, params[k]);
      }
    });
    ["is_published", "is_active"].forEach(function (k) {
      if (params[k] !== undefined && params[k] !== null && params[k] !== "") {
        q = q.eq(k, params[k] === true || params[k] === "true");
      }
    });
    return q;
  }

  /* Merge question_answers (correct_answer + explanation) into question
     rows for staff editing/export. Staff-only under RLS. */
  async function mergeQuestionAnswers(rows) {
    if (!rows.length) return rows;
    var answers = {};
    for (var i = 0; i < rows.length; i += 200) {
      var ids = rows.slice(i, i + 200).map(function (r) { return r.id; });
      var batch = asList(await unwrap(client.from("question_answers")
        .select("question_id, correct_answer, explanation")
        .in("question_id", ids)));
      batch.forEach(function (a) { answers[a.question_id] = a; });
    }
    rows.forEach(function (r) {
      var a = answers[r.id];
      r.correct_answer = a ? a.correct_answer : null;
      r.explanation = a ? a.explanation : "";
    });
    return rows;
  }

  function adminList(entity, params) {
    return withBackend(async function () {
      var table = checkAdminTable(entity);
      params = params || {};
      var q = applyAdminFilters(client.from(table).select("*"), table, params);
      if (SORT_ORDER_TABLES.indexOf(table) >= 0) {
        q = q.order("sort_order", { ascending: true })
             .order("name", { ascending: true });
      } else if (table === "site_settings") {
        q = q.order("key", { ascending: true });
      } else {
        q = q.order("created_at", { ascending: false });
      }
      var limit = Number(params.limit) || 500;
      var offset = Number(params.offset) || 0;
      var rows = asList(await unwrap(q.range(offset, offset + limit - 1)));
      if (table === "questions") rows = await mergeQuestionAnswers(rows);
      return rows;
    });
  }

  /* Split a question payload into the questions row and its answer row,
     keeping status/is_published in sync. */
  function splitQuestionPayload(data) {
    var row = {};
    Object.keys(data || {}).forEach(function (k) {
      if (k !== "correct_answer" && k !== "explanation" &&
          k !== "id" && k !== "created_at" && k !== "updated_at") {
        row[k] = data[k];
      }
    });
    if (row.status) row.is_published = row.status === "published";
    return {
      row: row,
      hasAnswer: data && (data.correct_answer !== undefined ||
                          data.explanation !== undefined),
      correctAnswer: data ? data.correct_answer : undefined,
      explanation: data ? data.explanation : undefined
    };
  }

  async function upsertQuestionAnswer(questionId, correctAnswer, explanation) {
    var existing = await unwrap(client.from("question_answers")
      .select("correct_answer, explanation").eq("question_id", questionId)
      .maybeSingle());
    await unwrap(client.from("question_answers").upsert({
      question_id: questionId,
      correct_answer: correctAnswer !== undefined ? correctAnswer
        : (existing ? existing.correct_answer : null),
      explanation: explanation !== undefined ? (explanation || "")
        : (existing ? existing.explanation : "")
    }, { onConflict: "question_id" }));
  }

  function adminCreate(entity, data) {
    return withBackend(async function () {
      var table = checkAdminTable(entity);
      data = data || {};
      var saved;
      if (table === "questions") {
        var parts = splitQuestionPayload(data);
        var uid = await requireUserId();
        parts.row.created_by = uid;
        saved = await unwrap(client.from("questions").insert(parts.row)
          .select().single());
        try {
          await upsertQuestionAnswer(saved.id, parts.correctAnswer,
            parts.explanation);
        } catch (e) {
          /* Never leave a question without its answer row. */
          try { await client.from("questions").delete().eq("id", saved.id); }
          catch (ignored) { /* surfaced via the original error */ }
          throw e;
        }
        saved.correct_answer = parts.correctAnswer;
        saved.explanation = parts.explanation || "";
      } else {
        var row = {};
        Object.keys(data).forEach(function (k) {
          if (k !== "id" && k !== "created_at" && k !== "updated_at") row[k] = data[k];
        });
        if (table === "quizzes" && row.created_by === undefined) {
          row.created_by = await requireUserId();
        }
        saved = await unwrap(client.from(table).insert(row).select().single());
      }
      logActivity(table + ".create", table, saved && saved.id, {});
      if (SORT_ORDER_TABLES.indexOf(table) >= 0) lookupsPromise = null;
      return saved;
    });
  }

  function adminUpdate(entity, id, data) {
    return withBackend(async function () {
      var table = checkAdminTable(entity);
      data = data || {};
      var saved;
      if (table === "questions") {
        var parts = splitQuestionPayload(data);
        if (Object.keys(parts.row).length) {
          saved = await unwrap(client.from("questions").update(parts.row)
            .eq("id", idOf(id)).select().single());
        } else {
          saved = await unwrap(client.from("questions").select("*")
            .eq("id", idOf(id)).single());
        }
        if (parts.hasAnswer) {
          await upsertQuestionAnswer(saved.id, parts.correctAnswer,
            parts.explanation);
        }
        var merged = await mergeQuestionAnswers([saved]);
        saved = merged[0];
      } else {
        var patch = {};
        Object.keys(data).forEach(function (k) {
          if (k !== "id" && k !== "created_at" && k !== "updated_at") {
            patch[k] = data[k];
          }
        });
        if (table === "feedback" && patch.status &&
            patch.reviewed_by === undefined) {
          patch.reviewed_by = await requireUserId();
          patch.reviewed_at = new Date().toISOString();
        }
        saved = await unwrap(client.from(table).update(patch)
          .eq("id", idOf(id)).select().single());
      }
      logActivity(table + ".update", table, idOf(id),
        { fields: Object.keys(data) });
      if (SORT_ORDER_TABLES.indexOf(table) >= 0) lookupsPromise = null;
      return saved;
    });
  }

  function adminDelete(entity, id) {
    return withBackend(async function () {
      var table = checkAdminTable(entity);
      await unwrap(client.from(table).delete().eq("id", idOf(id)));
      logActivity(table + ".delete", table, idOf(id), {});
      if (SORT_ORDER_TABLES.indexOf(table) >= 0) lookupsPromise = null;
      return { ok: true };
    });
  }

  function adminQuizQuestions(quizId) {
    return withBackend(async function () {
      return asList(await unwrap(client.from("quiz_questions")
        .select("*").eq("quiz_id", idOf(quizId))
        .order("sort_order", { ascending: true })));
    });
  }

  function adminSetQuizQuestions(quizId, questionIds) {
    var ids = Array.isArray(questionIds) ? questionIds
      : (questionIds && questionIds.question_ids) || [];
    ids = ids.map(function (v) { return idOf(v); }).filter(Boolean);
    return withBackend(async function () {
      await unwrap(client.from("quiz_questions").delete()
        .eq("quiz_id", idOf(quizId)));
      if (ids.length) {
        await unwrap(client.from("quiz_questions").insert(
          ids.map(function (qid, i) {
            return { quiz_id: idOf(quizId), question_id: qid, sort_order: i };
          })));
      }
      /* Keep the quiz's advertised total in step with its real set. */
      try {
        await client.from("quizzes")
          .update({ total_questions: ids.length }).eq("id", idOf(quizId));
      } catch (e) { /* the question set itself is saved */ }
      logActivity("quiz.questions", "quizzes", idOf(quizId),
        { question_count: ids.length });
      return { ok: true, question_count: ids.length };
    });
  }

  function adminStudents(search) {
    var params = (search && typeof search === "object") ? search
      : { search: search || "" };
    return withBackend(async function () {
      var q = client.from("profiles").select("*");
      q = applyAdminFilters(q, "profiles", params);
      q = q.order("created_at", { ascending: false });
      var limit = Number(params.limit) || 500;
      var offset = Number(params.offset) || 0;
      return asList(await unwrap(q.range(offset, offset + limit - 1)));
    });
  }

  function adminUpdateStudent(id, patchData) {
    patchData = patchData || {};
    return withBackend(async function () {
      var patch = {};
      ["full_name", "role", "is_active", "level_id", "curriculum_id",
       "program_id"].forEach(function (k) {
        if (patchData[k] !== undefined) patch[k] = patchData[k];
      });
      var saved = await unwrap(client.from("profiles").update(patch)
        .eq("id", idOf(id)).select().single());
      logActivity(patch.role ? "user.role" : "user.update", "profiles",
        idOf(id), patch.role ? { role: patch.role }
          : { fields: Object.keys(patch) });
      return saved;
    });
  }

  function setUserRole(id, role) {
    var body = (role && typeof role === "object") ? role : { role: role };
    return adminUpdateStudent(id, { role: body.role });
  }

  /* Attempts with student_name/student_email flattened. Filters:
     from/to dates, studentSearch (name/email), subjectId (via the
     quiz's subject), quiz_id, student_id, mode, passed, limit/offset. */
  async function adminResultsQuery(filters, all) {
    filters = filters || {};
    var studentIds = null;
    var studentSearch = filters.studentSearch || filters.student_search ||
      filters.search || filters.q;
    if (studentSearch) {
      var term = orTerm(studentSearch);
      var matches = asList(await unwrap(client.from("profiles").select("id")
        .or("full_name.ilike." + term + ",email.ilike." + term).limit(500)));
      studentIds = matches.map(function (r) { return r.id; });
      if (!studentIds.length) return [];
    }
    var quizIds = null;
    var subjectId = filters.subjectId || filters.subject_id;
    if (subjectId) {
      var quizzes = await fetchAll(function (from, to) {
        return client.from("quizzes").select("id")
          .eq("subject_id", subjectId).range(from, to);
      });
      quizIds = quizzes.map(function (r) { return r.id; });
      if (!quizIds.length) return [];
    }
    function build(from, to) {
      var q = client.from("attempts").select("*");
      if (studentIds) q = q.in("student_id", studentIds);
      if (quizIds) q = q.in("quiz_id", quizIds);
      if (filters.student_id) q = q.eq("student_id", filters.student_id);
      if (filters.quiz_id) q = q.eq("quiz_id", filters.quiz_id);
      if (filters.mode) q = q.eq("mode", filters.mode);
      if (filters.passed !== undefined && filters.passed !== null &&
          filters.passed !== "") {
        q = q.eq("passed", filters.passed === true || filters.passed === "true");
      }
      var fromDate = filters.from || filters.from_date || filters.date_from;
      var toDate = filters.to || filters.to_date || filters.date_to;
      if (fromDate) q = q.gte("created_at", fromDate);
      if (toDate) {
        var end = new Date(toDate);
        if (!isNaN(end) && String(toDate).length <= 10) {
          end.setDate(end.getDate() + 1); /* include the whole "to" day */
          q = q.lt("created_at", end.toISOString());
        } else {
          q = q.lte("created_at", toDate);
        }
      }
      return q.order("created_at", { ascending: false }).range(from, to);
    }
    var rows;
    if (all) {
      rows = await fetchAll(build);
    } else {
      var limit = Number(filters.limit) || 500;
      var offset = Number(filters.offset) || 0;
      rows = asList(await unwrap(build(offset, offset + limit - 1)));
    }
    /* Flatten student name/email (client-side merge: no FK-name guesses). */
    var ids = [];
    rows.forEach(function (r) {
      if (r.student_id && ids.indexOf(r.student_id) < 0) ids.push(r.student_id);
    });
    var people = {};
    for (var i = 0; i < ids.length; i += 200) {
      var batch = asList(await unwrap(client.from("profiles")
        .select("id, full_name, email").in("id", ids.slice(i, i + 200))));
      batch.forEach(function (p) { people[p.id] = p; });
    }
    rows.forEach(function (r) {
      var p = people[r.student_id] || {};
      r.student_name = p.full_name || null;
      r.student_email = p.email || null;
    });
    return rows;
  }

  function adminResults(filters) {
    return withBackend(function () { return adminResultsQuery(filters, false); });
  }

  /* Exports return ARRAYS of row objects; admin.js turns them into CSV. */
  function adminExportQuestions(params) {
    return withBackend(async function () {
      var rows = await fetchAll(function (from, to) {
        var q = applyAdminFilters(client.from("questions").select("*"),
          "questions", params || {});
        return q.order("created_at", { ascending: true }).range(from, to);
      });
      return mergeQuestionAnswers(rows);
    });
  }

  function adminExportResults(params) {
    return withBackend(async function () {
      var rows = await adminResultsQuery(params || {}, true);
      return rows.map(function (r) {
        return {
          attempt_id: r.id,
          student_name: r.student_name || "",
          student_email: r.student_email || "",
          quiz_title: r.quiz_title || "",
          mode: r.mode || "",
          total_questions: r.total_questions,
          correct_count: r.correct_count,
          incorrect_count: r.incorrect_count,
          unattempted_count: r.unattempted_count,
          obtained_marks: r.obtained_marks,
          total_marks: r.total_marks,
          percentage: r.percentage,
          passed: r.passed,
          time_taken_seconds: r.time_taken_seconds,
          points: r.points,
          created_at: r.created_at
        };
      });
    });
  }

  /* CSV import: rows already validated by admin.js, carrying
     level_slug / subject_slug / chapter_slug (curriculum/program/topic
     slugs also accepted). Slugs resolve within their parent scope;
     unknown slugs fail that row only. Imported as drafts. */
  function adminImportQuestions(rowsOrFile) {
    var rows = Array.isArray(rowsOrFile) ? rowsOrFile
      : (rowsOrFile && Array.isArray(rowsOrFile.rows)) ? rowsOrFile.rows : null;
    return withBackend(async function () {
      if (!rows) {
        throw new Error("Import expects an array of question rows " +
          "(the admin panel parses the CSV file first).");
      }
      var uid = await requireUserId();
      await loadLookups(true);
      var chapters = await fetchAll(function (from, to) {
        return client.from("chapters").select("id, slug, subject_id")
          .range(from, to);
      });
      var topics = await fetchAll(function (from, to) {
        return client.from("topics").select("id, slug, chapter_id")
          .range(from, to);
      });
      function bySlug(list, slug, parentKey, parentId) {
        if (!slug) return null;
        var scoped = list.filter(function (r) {
          return r.slug === slug &&
            (!parentId || String(r[parentKey]) === String(parentId));
        });
        if (scoped.length) return scoped[0];
        var any = list.filter(function (r) { return r.slug === slug; });
        return any.length === 1 ? any[0] : null;
      }
      var imported = 0, errors = [];
      for (var i = 0; i < rows.length; i++) {
        var r = rows[i] || {};
        try {
          var level = bySlug(lookups.levels, r.level_slug);
          if (r.level_slug && !level) {
            throw new Error('level_slug "' + r.level_slug + '" not found.');
          }
          var curriculum = bySlug(lookups.curricula, r.curriculum_slug);
          if (r.curriculum_slug && !curriculum) {
            throw new Error('curriculum_slug "' + r.curriculum_slug + '" not found.');
          }
          var program = bySlug(lookups.programs, r.program_slug,
            "level_id", level && level.id);
          if (r.program_slug && !program) {
            throw new Error('program_slug "' + r.program_slug + '" not found.');
          }
          var subject = bySlug(lookups.subjects, r.subject_slug,
            "level_id", level && level.id);
          if (r.subject_slug && !subject) {
            throw new Error('subject_slug "' + r.subject_slug + '" not found.');
          }
          var chapter = bySlug(chapters, r.chapter_slug,
            "subject_id", subject && subject.id);
          if (r.chapter_slug && !chapter) {
            throw new Error('chapter_slug "' + r.chapter_slug + '" not found.');
          }
          var topic = bySlug(topics, r.topic_slug,
            "chapter_id", chapter && chapter.id);
          if (r.topic_slug && !topic) {
            throw new Error('topic_slug "' + r.topic_slug + '" not found.');
          }
          var saved = await unwrap(client.from("questions").insert({
            type: r.type || "mcq",
            stem: r.stem,
            options: r.options || [],
            image_url: r.image_url || null,
            level_id: level ? level.id : (r.level_id || null),
            curriculum_id: curriculum ? curriculum.id : (r.curriculum_id || null),
            program_id: program ? program.id : (r.program_id || null),
            subject_id: subject ? subject.id : (r.subject_id || null),
            chapter_id: chapter ? chapter.id : (r.chapter_id || null),
            topic_id: topic ? topic.id : (r.topic_id || null),
            difficulty: r.difficulty || "Medium",
            marks: Number(r.marks) || 1,
            status: "draft",
            is_published: false,
            created_by: uid
          }).select().single());
          try {
            await upsertQuestionAnswer(saved.id, r.correct_answer,
              r.explanation || "");
          } catch (answerErr) {
            try {
              await client.from("questions").delete().eq("id", saved.id);
            } catch (ignored) { /* original error wins */ }
            throw answerErr;
          }
          imported++;
        } catch (e) {
          errors.push({
            row: i + 1,
            message: (e && e.message) || "Import failed for this row."
          });
        }
      }
      logActivity("questions.import", "questions", null,
        { imported: imported, failed: errors.length });
      return { imported: imported, failed: errors.length, errors: errors };
    });
  }

  function uploadQuestionImage(file) {
    return withBackend(async function () {
      if (!file) throw new Error("Choose an image file first.");
      if (file.type && file.type.indexOf("image/") !== 0) {
        throw new Error("Only image files can be uploaded.");
      }
      if (file.size && file.size > 5 * 1024 * 1024) {
        throw new Error("Image is too large — maximum size is 5 MB.");
      }
      var safeName = String(file.name || "image")
        .toLowerCase().replace(/[^a-z0-9._-]+/g, "-")
        .replace(/^-+|-+$/g, "") || "image";
      var path = "questions/" + Date.now() + "-" + safeName;
      var res = await client.storage.from("question-images")
        .upload(path, file, {
          contentType: file.type || undefined,
          upsert: false
        });
      if (res && res.error) throw mapError(res.error);
      var pub = client.storage.from("question-images").getPublicUrl(path);
      var url = pub && pub.data && pub.data.publicUrl;
      if (!url) throw new Error("Upload finished but no image URL was returned.");
      return { url: url, path: path };
    });
  }

  /* ---------------- admin: dashboard / moderation / extras ---------------- */

  function adminDashboardCounts() {
    return withBackend(async function () {
      var data = await rpc("admin_dashboard_counts", {});
      var counts = Array.isArray(data) ? (data[0] || {}) : (data || {});
      ["students", "subjects", "chapters", "questions", "quizzes",
       "attempts"].forEach(function (k) {
        counts[k] = Number(counts[k]) || 0;
      });
      if (!Array.isArray(counts.recent_attempts)) {
        /* Supplement from real attempts if the RPC returns counts only. */
        try {
          counts.recent_attempts = await adminResultsQuery({ limit: 10 }, false);
        } catch (e) {
          counts.recent_attempts = [];
        }
      }
      return counts;
    });
  }

  function listReports(params) {
    params = params || {};
    return withBackend(async function () {
      var q = client.from("question_reports").select("*");
      if (params.status && params.status !== "pending") {
        q = q.eq("status", params.status);
      }
      q = q.order("created_at", { ascending: false });
      var limit = Number(params.limit) || 200;
      var offset = Number(params.offset) || 0;
      var rows = asList(await unwrap(q.range(offset, offset + limit - 1)));
      /* Flatten question stem + reporter (client-side merge). */
      var qIds = [], uIds = [];
      rows.forEach(function (r) {
        if (r.question_id && qIds.indexOf(r.question_id) < 0) qIds.push(r.question_id);
        if (r.reporter_id && uIds.indexOf(r.reporter_id) < 0) uIds.push(r.reporter_id);
      });
      var stems = {}, people = {};
      if (qIds.length) {
        asList(await unwrap(client.from("questions").select("id, stem")
          .in("id", qIds.slice(0, 500)))).forEach(function (r) {
            stems[r.id] = r.stem;
          });
      }
      if (uIds.length) {
        asList(await unwrap(client.from("profiles")
          .select("id, full_name, email").in("id", uIds.slice(0, 500))))
          .forEach(function (r) { people[r.id] = r; });
      }
      rows.forEach(function (r) {
        r.question_stem = stems[r.question_id] || null;
        var p = people[r.reporter_id] || {};
        r.reporter_name = p.full_name || null;
        r.reporter_email = p.email || null;
      });
      return rows;
    });
  }

  function resolveReport(id, payload) {
    var body = (payload && typeof payload === "object") ? payload
      : (typeof payload === "string" && payload ? { status: payload } : {});
    if (!body.status) body.status = "resolved";
    return withBackend(async function () {
      var uid = await requireUserId();
      var patch = {
        status: body.status,
        resolved_by: uid,
        resolved_at: new Date().toISOString()
      };
      if (body.resolution_note !== undefined) {
        patch.resolution_note = body.resolution_note;
      }
      var saved = await unwrap(client.from("question_reports").update(patch)
        .eq("id", idOf(id)).select().single());
      logActivity("report." + body.status, "question_reports", idOf(id), {});
      /* Honest in-site note to the reporter (best-effort). */
      if (saved && saved.reporter_id) {
        client.from("notifications").insert({
          user_id: saved.reporter_id,
          kind: "report",
          title: "Your question report was reviewed",
          body: "Thank you for reporting a question. The admin has " +
                "reviewed it" +
                (body.status === "resolved"
                  ? " and fixed or updated the question."
                  : "."),
          created_by: uid
        }).then(function () {}, function () {});
      }
      return saved;
    });
  }

  function listFeedback(params) {
    params = params || {};
    return withBackend(async function () {
      var q = applyAdminFilters(client.from("feedback").select("*"),
        "feedback", params);
      q = q.order("created_at", { ascending: false });
      var limit = Number(params.limit) || 200;
      var offset = Number(params.offset) || 0;
      var rows = asList(await unwrap(q.range(offset, offset + limit - 1)));
      var ids = [];
      rows.forEach(function (r) {
        if (r.user_id && ids.indexOf(r.user_id) < 0) ids.push(r.user_id);
      });
      if (ids.length) {
        var people = {};
        asList(await unwrap(client.from("profiles")
          .select("id, full_name, email").in("id", ids.slice(0, 500))))
          .forEach(function (r) { people[r.id] = r; });
        rows.forEach(function (r) {
          var p = people[r.user_id] || {};
          if (!r.name && p.full_name) r.name = p.full_name;
          if (!r.email && p.email) r.email = p.email;
        });
      }
      return rows;
    });
  }

  /* status: draft | pending | approved | published | rejected.
     is_published always mirrors (status === "published"). */
  function setQuestionStatus(id, status) {
    var body = (status && typeof status === "object") ? status : { status: status };
    return withBackend(async function () {
      var uid = await requireUserId();
      var patch = {
        status: body.status,
        is_published: body.status === "published",
        reviewed_by: uid,
        reviewed_at: new Date().toISOString()
      };
      var saved = await unwrap(client.from("questions").update(patch)
        .eq("id", idOf(id)).select().single());
      logActivity("question.status", "questions", idOf(id),
        { status: body.status });
      return saved;
    });
  }

  /* payload: {stem, subject_id?, exclude_id?}. The RPC may answer
     {exact:[...], similar:[...]} or a plain list; normalise to
     {duplicates, matches, is_duplicate} for the admin UI. */
  function checkDuplicateQuestion(payload) {
    payload = (payload && typeof payload === "object") ? payload : {};
    var stem = payload.stem || payload.question || "";
    if (typeof payload === "string") stem = payload;
    return withBackend(async function () {
      var data = await rpc("check_duplicate_question", {
        p_stem: stem,
        p_subject_id: payload.subject_id || null,
        p_exclude_id: payload.exclude_id || null
      });
      var rows = [];
      var isDuplicate = false;
      if (Array.isArray(data)) {
        rows = data;
      } else if (data && typeof data === "object") {
        var exact = asList(data.exact);
        var similar = asList(data.similar);
        isDuplicate = exact.length > 0 || !!data.is_duplicate || !!data.duplicate;
        rows = exact.map(function (r) {
          if (r && r.score == null && r.similarity == null) r.score = 1;
          return r;
        }).concat(similar).concat(asList(data.duplicates || data.matches));
      }
      return {
        duplicates: rows,
        matches: rows,
        is_duplicate: isDuplicate || rows.length > 0
      };
    });
  }

  function listActivityLogs(params) {
    params = params || {};
    return withBackend(async function () {
      var q = client.from("activity_logs").select("*");
      if (params.actor_id) q = q.eq("actor_id", params.actor_id);
      if (params.action) q = q.eq("action", params.action);
      if (params.entity) q = q.eq("entity", params.entity);
      if (params.from) q = q.gte("created_at", params.from);
      if (params.to) q = q.lte("created_at", params.to);
      q = q.order("created_at", { ascending: false });
      var limit = Number(params.limit) || 200;
      var offset = Number(params.offset) || 0;
      var rows = asList(await unwrap(q.range(offset, offset + limit - 1)));
      var ids = [];
      rows.forEach(function (r) {
        if (r.actor_id && ids.indexOf(r.actor_id) < 0) ids.push(r.actor_id);
      });
      if (ids.length) {
        var people = {};
        asList(await unwrap(client.from("profiles")
          .select("id, full_name, email, role").in("id", ids.slice(0, 500))))
          .forEach(function (r) { people[r.id] = r; });
        rows.forEach(function (r) {
          var p = people[r.actor_id] || {};
          r.actor_name = p.full_name || null;
          r.actor_email = p.email || null;
          r.actor_role = p.role || null;
        });
      }
      return rows;
    });
  }

  /* Backups are provider-managed by Supabase; this only records and
     reports honestly — it never claims a backup file was produced. */
  function getBackupStatus() {
    return withBackend(async function () {
      var records = asList(await unwrap(client.from("backup_records")
        .select("*").order("created_at", { ascending: false }).limit(10)));
      var settings = {};
      try { settings = await settingsMap(); } catch (e) { settings = {}; }
      var scheduleObj = (settings.backup_schedule &&
        typeof settings.backup_schedule === "object")
        ? settings.backup_schedule : {};
      var schedule = scheduleObj.schedule ||
        (scheduleObj.enabled ? (scheduleObj.cron ? "daily" : "manual")
                             : "manual");
      var latest = records[0] || null;
      var lastCompleted = null;
      records.forEach(function (r) {
        if (!lastCompleted && r.status === "completed") lastCompleted = r;
      });
      return {
        status: latest ? latest.status : "No backup recorded yet",
        enabled: !!scheduleObj.enabled,
        schedule: schedule,
        schedule_settings: scheduleObj,
        last_backup_at: lastCompleted
          ? (lastCompleted.completed_at || lastCompleted.created_at) : null,
        next_backup_at: null,
        provider: "Supabase (provider-managed backups)",
        records: records,
        message: "Database backups are managed by Supabase on your " +
                 "project plan. Use Download data export to keep your " +
                 "own copy of questions and results."
      };
    });
  }

  function triggerBackup(payload) {
    payload = (payload && typeof payload === "object") ? payload : {};
    return withBackend(async function () {
      var uid = await requireUserId();
      var record = await unwrap(client.from("backup_records").insert({
        kind: "manual",
        status: "pending",
        triggered_by: uid
      }).select().single());
      logActivity("backup.trigger", "backup_records", record && record.id, {});
      return {
        status: "pending",
        record: record,
        message: "Backup request recorded. Actual database backups are " +
                 "run by Supabase on your project plan — check the " +
                 "Supabase dashboard for provider snapshots, and use " +
                 "Download data export for your own copy."
      };
    });
  }

  function updateBackupSettings(payload) {
    payload = (payload && typeof payload === "object") ? payload : {};
    var schedule = payload.schedule || payload.backup_schedule || "manual";
    if (schedule && typeof schedule === "object") {
      schedule = schedule.schedule || (schedule.enabled ? "daily" : "manual");
    }
    return withBackend(async function () {
      var settings = {};
      try { settings = await settingsMap(); } catch (e) { settings = {}; }
      var existing = (settings.backup_schedule &&
        typeof settings.backup_schedule === "object")
        ? settings.backup_schedule : {};
      var value = {
        enabled: schedule !== "manual",
        schedule: schedule,
        cron: schedule === "daily" ? "0 2 * * *"
          : schedule === "weekly" ? "0 2 * * 1" : "",
        retention_days: existing.retention_days || 30
      };
      await unwrap(client.from("site_settings").upsert(
        { key: "backup_schedule", value: value }, { onConflict: "key" }));
      logActivity("backup.settings", "site_settings", null,
        { schedule: schedule });
      return { ok: true, schedule: schedule, backup_schedule: value };
    });
  }

  function listAnnouncements(params) {
    params = params || {};
    return withBackend(async function () {
      var q = client.from("announcements").select("*")
        .order("created_at", { ascending: false });
      var limit = Number(params.limit) || 100;
      var offset = Number(params.offset) || 0;
      return asList(await unwrap(q.range(offset, offset + limit - 1)));
    });
  }

  /* payload: {title, body|message, audience?, level_id?, link_url?}.
     All-students announcements create one broadcast notification row;
     level-targeted ones create a row per active student of that level,
     so nobody outside the level receives it. In-site only — no email
     or WhatsApp is sent or claimed. */
  function sendAnnouncement(payload) {
    payload = (payload && typeof payload === "object") ? payload : {};
    return withBackend(async function () {
      var uid = await requireUserId();
      var title = String(payload.title || "").trim();
      var body = String(payload.body || payload.message || "").trim();
      if (!title || !body) {
        throw new Error("Announcement title and message are required.");
      }
      var levelId = payload.level_id || null;
      var audience = payload.audience || "all";
      if (audience === "level" || levelId) audience = "student";
      if (["all", "student", "viewer", "editor", "super_admin"]
          .indexOf(audience) < 0) audience = "all";
      var row = {
        title: title,
        body: body,
        link_url: payload.link_url || payload.link || null,
        audience: audience,
        is_active: true,
        created_by: uid
      };
      var optional = [];
      if (levelId) { row.level_id = levelId; optional.push("level_id"); }
      var announcement = await insertWithOptional(
        "announcements", row, optional);
      var base = {
        announcement_id: announcement.id,
        kind: "announcement",
        title: title,
        body: body,
        link_url: row.link_url,
        created_by: uid
      };
      var recipients = null;
      if (levelId) {
        var students = await fetchAll(function (from, to) {
          return client.from("profiles").select("id")
            .eq("level_id", levelId).eq("is_active", true)
            .range(from, to);
        });
        recipients = students.length;
        for (var i = 0; i < students.length; i += 500) {
          await unwrap(client.from("notifications").insert(
            students.slice(i, i + 500).map(function (s) {
              var n = { user_id: s.id };
              Object.keys(base).forEach(function (k) { n[k] = base[k]; });
              return n;
            })));
        }
      } else {
        var broadcast = { user_id: null };
        Object.keys(base).forEach(function (k) { broadcast[k] = base[k]; });
        await unwrap(client.from("notifications").insert(broadcast));
      }
      logActivity("announcement.send", "announcements", announcement.id,
        { audience: audience, level_id: levelId });
      return {
        ok: true,
        announcement: announcement,
        recipients: recipients,
        message: "Announcement sent."
      };
    });
  }

  /* Legacy direct-request surface: there is no REST backend any more,
     so this rejects honestly instead of firing a request. */
  function request() {
    return withBackend(function () {
      throw new Error(
        "Direct API requests are not used with the Supabase backend — " +
        "please use the API methods in js/api.js.");
    });
  }

  /* ---------------- site-wide extras ---------------- */

  function showSiteNotice(text) {
    if (!text || !String(text).trim()) return;
    var key = "omt_notice_dismissed";
    try { if (sessionStorage.getItem(key) === text) return; } catch (e) {}
    var bar = document.createElement("div");
    bar.setAttribute("role", "status");
    bar.style.cssText =
      "background:linear-gradient(90deg,#312E81,#7C3AED);color:#fff;" +
      "padding:11px 4%;display:flex;gap:14px;align-items:center;justify-content:center;" +
      "font-weight:600;font-size:.95rem;text-align:center;position:relative;z-index:70";
    var span = document.createElement("span");
    span.textContent = "📢 " + text;
    var close = document.createElement("button");
    close.type = "button";
    close.textContent = "✕";
    close.setAttribute("aria-label", "Dismiss notice");
    close.style.cssText =
      "background:rgba(255,255,255,.18);border:0;color:#fff;width:30px;height:30px;" +
      "border-radius:9px;cursor:pointer;font-size:.95rem;flex:none";
    close.addEventListener("click", function () {
      bar.remove();
      try { sessionStorage.setItem(key, text); } catch (e) {}
    });
    bar.appendChild(span);
    bar.appendChild(close);
    if (document.body) document.body.insertBefore(bar, document.body.firstChild);
  }

  async function fetchSiteNotice() {
    try {
      var data = await getSettings();
      var notice = "";
      if (data && typeof data === "object") {
        if (typeof data.site_notice === "string") notice = data.site_notice;
        else if (data.site_notice && typeof data.site_notice.text === "string") {
          notice = data.site_notice.text;
        } else if (data.settings && typeof data.settings.site_notice === "string") {
          notice = data.settings.site_notice;
        }
      }
      showSiteNotice(notice);
    } catch (e) { /* no settings yet — no banner */ }
  }

  async function updateHeader() {
    var user = null;
    try { user = await me(); } catch (e) { user = null; }
    if (!user) return;
    var loginBtn = document.querySelector('.actions a[href="/login"]');
    var registerBtn = document.querySelector('.actions a[href="/register"]');
    var isStaff = STAFF_ROLES.indexOf(user.role) >= 0;
    if (loginBtn) {
      loginBtn.textContent = isStaff ? "Admin Panel" : "Dashboard";
      loginBtn.setAttribute("href", isStaff ? "/admin" : "/dashboard");
    }
    if (registerBtn) {
      registerBtn.textContent = "Logout";
      registerBtn.setAttribute("href", "#");
      if (!registerBtn.dataset.omtLogout) {
        registerBtn.dataset.omtLogout = "1";
        registerBtn.addEventListener("click", async function (ev) {
          ev.preventDefault();
          try { await logout(); } catch (e) { /* session already gone */ }
          window.location.href = "/";
        });
      }
    }
  }

  /* ---------------- public surface ---------------- */

  var API = {
    get configured() { return configured; },
    get supabase() { return client; },
    base: SUPABASE_URL,
    init: init,
    ready: ready,
    request: request,
    esc: esc,
    badgeFor: badgeFor,
    noticeHtml: noticeHtml,
    pendingMessage: PENDING_MESSAGE,
    isPendingError: isPendingError,
    /* auth */
    me: me,
    login: login,
    register: register,
    logout: logout,
    forgotPassword: forgotPassword,
    resetPassword: resetPassword,
    verifyEmail: verifyEmail,
    resendVerification: resendVerification,
    changePassword: changePassword,
    /* catalogue */
    listLevels: listLevels,
    listCurricula: listCurricula,
    listPrograms: listPrograms,
    listSubjects: listSubjects,
    listChapters: listChapters,
    listTopics: listTopics,
    lookups: lookups,
    loadLookups: loadLookups,
    levelName: levelName,
    curriculumName: curriculumName,
    subjectName: subjectName,
    levelBySlug: levelBySlug,
    levelByName: levelByName,
    /* quizzes */
    listQuizzes: listQuizzes,
    getQuiz: getQuiz,
    getQuizQuestions: getQuizQuestions,
    submitAttempt: submitAttempt,
    getDailyQuiz: getDailyQuiz,
    submitDailyAttempt: submitDailyAttempt,
    getLeaderboard: getLeaderboard,
    /* my account */
    myAttempts: myAttempts,
    getAttempt: getAttempt,
    myAnswerStats: myAnswerStats,
    listFavourites: listFavourites,
    addFavourite: addFavourite,
    toggleFavourite: toggleFavourite,
    listDrafts: listDrafts,
    getDraft: getDraft,
    saveDraft: saveDraft,
    getProfile: getProfile,
    updateProfile: updateProfile,
    deleteAccountRequest: deleteAccountRequest,
    requestAccountDeletion: deleteAccountRequest,
    updateNotificationPreferences: updateNotificationPreferences,
    listBookmarks: listBookmarks,
    bookmarkQuiz: bookmarkQuiz,
    unbookmarkQuiz: unbookmarkQuiz,
    listFavouriteQuestions: listFavouriteQuestions,
    favouriteQuestion: favouriteQuestion,
    unfavouriteQuestion: unfavouriteQuestion,
    getSubjectReport: getSubjectReport,
    getWeakTopics: getWeakTopics,
    createWeakTopicPractice: createWeakTopicPractice,
    listNotifications: listNotifications,
    markNotificationRead: markNotificationRead,
    markAllNotificationsRead: markAllNotificationsRead,
    reportQuestion: reportQuestion,
    submitFeedback: submitFeedback,
    /* settings */
    getSettings: getSettings,
    adminGetSettings: adminGetSettings,
    saveSettings: saveSettings,
    /* admin */
    adminDashboardCounts: adminDashboardCounts,
    adminList: adminList,
    adminCreate: adminCreate,
    adminUpdate: adminUpdate,
    adminDelete: adminDelete,
    adminQuizQuestions: adminQuizQuestions,
    adminSetQuizQuestions: adminSetQuizQuestions,
    adminStudents: adminStudents,
    adminUpdateStudent: adminUpdateStudent,
    adminResults: adminResults,
    adminImportQuestions: adminImportQuestions,
    adminExportQuestions: adminExportQuestions,
    adminExportResults: adminExportResults,
    uploadQuestionImage: uploadQuestionImage,
    listReports: listReports,
    resolveReport: resolveReport,
    listFeedback: listFeedback,
    setQuestionStatus: setQuestionStatus,
    checkDuplicateQuestion: checkDuplicateQuestion,
    listActivityLogs: listActivityLogs,
    getBackupStatus: getBackupStatus,
    triggerBackup: triggerBackup,
    setUserRole: setUserRole,
    sendAnnouncement: sendAnnouncement,
    listAnnouncements: listAnnouncements,
    updateBackupSettings: updateBackupSettings,
    setBackupSchedule: updateBackupSettings
  };

  window.API = API;
  window.OMT = API; /* compatibility alias for older page scripts */

  /* Start the connection check immediately (not on DOMContentLoaded) so
     API.ready() settles as early as possible; header/notice updates
     defer themselves until the DOM exists. With empty keys this makes
     no network requests at all. */
  init();
})();
