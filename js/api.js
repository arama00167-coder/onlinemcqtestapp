/* ============================================================================
   Online MCQ Test — backend data-access layer (window.API)
   ============================================================================
   All live features (accounts, quizzes, results, leaderboard, admin panel)
   talk to our own backend API through this file. The backend is a separate
   deployment (see SETUP.md / backend/API.md); this file only knows the
   REST contract:

     POST /api/auth/register | /api/auth/login | /api/auth/logout
     GET  /api/auth/me       POST /api/auth/forgot
     GET  /api/levels /api/curricula /api/programs?level_id=
          /api/subjects?level_id= /api/chapters?subject_id=
          /api/topics?chapter_id=
     GET  /api/quizzes?filters   GET /api/quizzes/:id
     GET  /api/quizzes/:id/questions
     POST /api/quizzes/:id/submit {answers, time_taken_seconds}
     GET  /api/daily?level_id=&count=   POST /api/daily/submit
     GET  /api/leaderboard?period=
     GET  /api/me/attempts  /api/me/attempts/:id  /api/me/answer-stats
     GET/POST /api/me/favourites   POST /api/me/favourites/:quizId/toggle
     GET  /api/me/drafts   GET/PUT /api/me/drafts/:quizId
     GET/PATCH /api/me/profile     POST /api/auth/change-password
     POST /api/me/delete-account-request
     POST /api/auth/reset-password | /api/auth/verify-email
          /api/auth/resend-verification
     GET/POST /api/me/bookmarks    DELETE /api/me/bookmarks/:quizId
     GET/POST /api/me/favourite-questions
          DELETE /api/me/favourite-questions/:questionId
     GET  /api/me/reports/subjects  /api/me/reports/weak-topics
     POST /api/me/reports/weak-topics/practice  -> {quiz_id}
     GET  /api/me/notifications
     POST /api/me/notifications/:id/read | /api/me/notifications/read-all
     POST /api/me/question-reports   POST /api/feedback
     Admin extras: GET /api/admin/question-reports
            PATCH /api/admin/question-reports/:id   GET /api/admin/feedback
            PATCH /api/admin/questions/:id/status
            POST /api/admin/questions/check-duplicate
            GET /api/admin/activity-logs
            GET /api/admin/backup/status   POST /api/admin/backup
            PATCH /api/admin/students/:id {role}   POST /api/admin/announcements
     Admin: GET /api/admin/dashboard
            CRUD /api/admin/:entity  (levels|curricula|programs|subjects|
                 chapters|topics|questions|quizzes|site_settings)
            GET/PUT /api/admin/quizzes/:id/questions
            GET /api/admin/students?search=  PATCH /api/admin/students/:id
            GET /api/admin/results?filters
            POST /api/admin/import/questions
            GET  /api/admin/export/questions | /api/admin/export/results
            POST /api/admin/upload (multipart file -> {url})
            GET/PUT /api/admin/settings
     GET  /api/settings   (public site notice)

   Sessions use an httpOnly cookie set by the backend, so every request is
   sent with credentials:'include'. No keys or secrets live in the frontend.

   IS THE BACKEND CONNECTED?  (API.configured / API.ready / 'api-ready')
   ----------------------------------------------------------------------
   - API.configured starts as false.
   - On page load, API.init() pings GET {API_BASE}/api/health.
     (API_BASE comes from config.js; "" means same origin.)
   - If the health check returns HTTP 200, API.configured becomes true and
     an 'api-ready' event is dispatched on window (detail: {configured:true}).
   - Either way, an 'api-checked' event is dispatched once the check
     finishes (detail: {configured: true|false}), so UI code never waits
     forever. API.ready() returns a Promise<boolean> for the same result.
   - UI code should: check API.configured, and/or await API.ready(), and/or
     listen for 'api-ready' before enabling account/quiz features. When not
     configured, show API.noticeHtml() — never fake data or fake logins.
   - Nothing in this file throws on load when the backend is absent.
   ============================================================================ */
(function () {
  "use strict";

  var cfg = window.OMT_CONFIG || {};
  var BASE = String(cfg.API_BASE || "").trim().replace(/\/+$/, "");

  var configured = false;
  var readyPromise = null;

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
      "results and the leaderboard run on our secure backend, which is not " +
      "connected yet. They will activate as soon as the backend is deployed. " +
      "Until then, you can browse all levels, subjects and chapters." +
      "</div>"
    );
  }

  function qs(params) {
    if (!params || typeof params !== "object") return "";
    var parts = [];
    Object.keys(params).forEach(function (k) {
      var v = params[k];
      if (v === undefined || v === null || v === "") return;
      if (Array.isArray(v)) v = v.join(",");
      parts.push(encodeURIComponent(k) + "=" + encodeURIComponent(v));
    });
    return parts.length ? "?" + parts.join("&") : "";
  }

  function idOf(v) {
    if (v && typeof v === "object") return v.id != null ? v.id : v.quiz_id;
    return v;
  }

  /* ---------------- core fetch wrapper ---------------- */

  async function request(method, path, body, opts) {
    opts = opts || {};
    var init = { method: method, credentials: "include", headers: {} };
    if (body !== undefined && body !== null) {
      if (typeof FormData !== "undefined" && body instanceof FormData) {
        init.body = body; /* browser sets the multipart boundary */
      } else {
        init.headers["Content-Type"] = "application/json";
        init.body = JSON.stringify(body);
      }
    }
    var res;
    try {
      res = await fetch(BASE + path, init);
    } catch (e) {
      var netErr = new Error(
        "The backend is not reachable yet. Please check your internet " +
        "connection, or try again after the backend is deployed.");
      netErr.status = 0;
      throw netErr;
    }
    var text = "";
    try { text = await res.text(); } catch (e) { /* empty body */ }
    var data = null;
    if (text) {
      try { data = JSON.parse(text); } catch (e) { data = null; }
    }
    if (!res.ok) {
      var apiErr = data && data.error;
      var msg = (typeof apiErr === "string" ? apiErr
          : apiErr && (apiErr.message || apiErr.code)) ||
        (data && data.message) ||
        (res.status === 401 ? "Please login to continue."
          : res.status === 403 ? "You do not have permission to do this."
          : res.status === 404 ? "Not found. The backend may not be deployed yet."
          : "Request failed (" + res.status + " " + (res.statusText || "") + "). Please try again.");
      var err = new Error(msg);
      err.status = res.status;
      err.data = data;
      throw err;
    }
    if (opts.raw) return text;
    return data;
  }

  function get(path) { return request("GET", path); }
  function post(path, body) { return request("POST", path, body || {}); }
  function put(path, body) { return request("PUT", path, body || {}); }
  function patch(path, body) { return request("PATCH", path, body || {}); }
  function del(path) { return request("DELETE", path); }

  /* List endpoints may return [...] or {items:[...]} / {data:[...]}. */
  function asList(data) {
    if (Array.isArray(data)) return data;
    if (data && Array.isArray(data.items)) return data.items;
    if (data && Array.isArray(data.data)) return data.data;
    if (data && Array.isArray(data.results)) return data.results;
    return [];
  }
  async function getList(path) { return asList(await get(path)); }

  /* ---------------- connection check ---------------- */

  function dispatch(name, detail) {
    try {
      window.dispatchEvent(new CustomEvent(name, { detail: detail }));
      document.dispatchEvent(new CustomEvent(name, { detail: detail }));
    } catch (e) { /* very old browser — UI can still use API.ready() */ }
  }

  function init() {
    if (readyPromise) return readyPromise;
    readyPromise = (async function () {
      /* Opened as a local file with no API_BASE: there is no backend. */
      if (!BASE && window.location.protocol === "file:") {
        configured = false;
        dispatch("api-checked", { configured: false });
        return false;
      }
      try {
        var controller = typeof AbortController !== "undefined" ? new AbortController() : null;
        var timer = controller ? setTimeout(function () { controller.abort(); }, 5000) : null;
        var res = await fetch(BASE + "/api/health", {
          method: "GET",
          credentials: "include",
          signal: controller ? controller.signal : undefined
        });
        if (timer) clearTimeout(timer);
        configured = !!res.ok;
      } catch (e) {
        configured = false;
      }
      if (configured) dispatch("api-ready", { configured: true });
      dispatch("api-checked", { configured: configured });
      if (configured) {
        updateHeader();
        fetchSiteNotice();
      }
      return configured;
    })();
    return readyPromise;
  }

  function ready() { return init(); }

  /* Newer feature methods reject cleanly (err.pending === true) instead of
     firing a request at a backend that is not deployed yet, so UI code can
     show an honest "backend setup pending" message. They wait for the
     health check first, so calling them on page load is safe. */
  var PENDING_MESSAGE =
    "Backend setup pending — this feature will activate as soon as the " +
    "backend is deployed. Nothing was saved or sent.";
  function pendingError() {
    var err = new Error(PENDING_MESSAGE);
    err.status = 0;
    err.pending = true;
    return err;
  }
  function withBackend(fn) {
    return ready().then(function (ok) {
      if (!ok) throw pendingError();
      return fn();
    });
  }
  function isPendingError(err) { return !!(err && err.pending); }

  /* ---------------- auth ---------------- */

  function normalizeUser(data) {
    if (!data || typeof data !== "object") return null;
    return data.user || data.profile || data.student || data;
  }

  async function me() {
    try {
      return normalizeUser(await get("/api/auth/me"));
    } catch (e) {
      if (e && (e.status === 401 || e.status === 403 || e.status === 404)) return null;
      throw e;
    }
  }

  function login(email, password) {
    var body = (email && typeof email === "object")
      ? email : { email: email, password: password };
    return post("/api/auth/login", body);
  }

  function register(data) {
    return post("/api/auth/register", data || {});
  }

  function logout() { return post("/api/auth/logout", {}); }

  function forgotPassword(email) {
    var body = (email && typeof email === "object") ? email : { email: email };
    return withBackend(function () { return post("/api/auth/forgot-password", body); });
  }

  function resetPassword(token, newPassword) {
    var body = (token && typeof token === "object")
      ? token : { token: token, new_password: newPassword };
    if (body.new_password == null && body.password != null) body.new_password = body.password;
    return withBackend(function () { return post("/api/auth/reset-password", body); });
  }

  function verifyEmail(token) {
    var body = (token && typeof token === "object") ? token : { token: token };
    return withBackend(function () { return post("/api/auth/verify-email", body); });
  }

  function resendVerification(email) {
    var body = (email && typeof email === "object") ? email : { email: email };
    return withBackend(function () { return post("/api/auth/resend-verification", body); });
  }

  function changePassword(currentPassword, newPassword) {
    var body = (currentPassword && typeof currentPassword === "object")
      ? currentPassword
      : { current_password: currentPassword, new_password: newPassword };
    if (body.new_password == null && body.password != null) body.new_password = body.password;
    return withBackend(function () { return post("/api/auth/change-password", body); });
  }

  /* ---------------- catalogue lookups ---------------- */

  function listLevels(params) { return getList("/api/levels" + qs(params)); }
  function listCurricula(params) { return getList("/api/curricula" + qs(params)); }
  function listPrograms(levelId) {
    var p = (levelId && typeof levelId === "object") ? levelId
      : (levelId != null && levelId !== "" ? { level_id: levelId } : null);
    return getList("/api/programs" + qs(p));
  }
  function listSubjects(levelId) {
    var p = (levelId && typeof levelId === "object") ? levelId
      : (levelId != null && levelId !== "" ? { level_id: levelId } : null);
    return getList("/api/subjects" + qs(p));
  }
  function listChapters(subjectId) {
    var p = (subjectId && typeof subjectId === "object") ? subjectId
      : (subjectId != null && subjectId !== "" ? { subject_id: subjectId } : null);
    return getList("/api/chapters" + qs(p));
  }
  function listTopics(chapterId) {
    var p = (chapterId && typeof chapterId === "object") ? chapterId
      : (chapterId != null && chapterId !== "" ? { chapter_id: chapterId } : null);
    return getList("/api/topics" + qs(p));
  }

  /* Cached lookups + name helpers (levels/curricula/programs/subjects). */
  var lookups = { levels: [], curricula: [], programs: [], subjects: [] };
  var lookupsPromise = null;
  function loadLookups() {
    if (lookupsPromise) return lookupsPromise;
    lookupsPromise = (async function () {
      var jobs = [
        ["levels", listLevels], ["curricula", listCurricula],
        ["programs", function () { return listPrograms(); }],
        ["subjects", function () { return listSubjects(); }]
      ];
      for (var i = 0; i < jobs.length; i++) {
        try { lookups[jobs[i][0]] = await jobs[i][1](); }
        catch (e) { lookups[jobs[i][0]] = []; }
      }
      return lookups;
    })();
    return lookupsPromise;
  }
  function findById(list, id) {
    if (id == null) return null;
    for (var i = 0; i < list.length; i++) {
      if (String(list[i].id) === String(id)) return list[i];
    }
    return null;
  }
  function levelName(id) { var r = findById(lookups.levels, id); return r ? r.name || r.slug || "" : ""; }
  function curriculumName(id) { var r = findById(lookups.curricula, id); return r ? r.name || r.slug || "" : ""; }
  function subjectName(id) { var r = findById(lookups.subjects, id); return r ? r.name || r.slug || "" : ""; }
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

  /* ---------------- quizzes / daily / leaderboard ---------------- */

  function listQuizzes(filters) { return getList("/api/quizzes" + qs(filters)); }
  function getQuiz(id) { return get("/api/quizzes/" + encodeURIComponent(idOf(id))); }
  async function getQuizQuestions(id) {
    var data = await get("/api/quizzes/" + encodeURIComponent(idOf(id)) + "/questions");
    if (Array.isArray(data)) return data;
    if (data && Array.isArray(data.questions)) return data.questions;
    return asList(data);
  }
  function submitAttempt(quizId, answers, timeTakenSeconds) {
    var body = (answers && typeof answers === "object" && !Array.isArray(answers) &&
                (answers.answers !== undefined || answers.time_taken_seconds !== undefined))
      ? answers
      : { answers: answers, time_taken_seconds: timeTakenSeconds };
    return post("/api/quizzes/" + encodeURIComponent(idOf(quizId)) + "/submit", body);
  }
  function getDailyQuiz(levelId, count) {
    var p = (levelId && typeof levelId === "object") ? levelId : {};
    if (typeof levelId === "string" || typeof levelId === "number") p.level_id = levelId;
    if (count != null) p.count = count;
    return get("/api/daily" + qs(p));
  }
  function submitDailyAttempt(payload) { return post("/api/daily/submit", payload || {}); }
  function getLeaderboard(period) {
    var p = (period && typeof period === "object") ? period
      : (period ? { period: period } : null);
    return get("/api/leaderboard" + qs(p));
  }

  /* ---------------- my account ---------------- */

  function myAttempts(params) { return getList("/api/me/attempts" + qs(params)); }
  function getAttempt(id) { return get("/api/me/attempts/" + encodeURIComponent(idOf(id))); }
  function myAnswerStats() { return get("/api/me/answer-stats"); }
  function listFavourites() { return getList("/api/me/favourites"); }
  function addFavourite(quizId) { return post("/api/me/favourites", { quiz_id: idOf(quizId) }); }
  function toggleFavourite(quizId) {
    return post("/api/me/favourites/" + encodeURIComponent(idOf(quizId)) + "/toggle", {});
  }
  function listDrafts() { return getList("/api/me/drafts"); }
  function getDraft(quizId) { return get("/api/me/drafts/" + encodeURIComponent(idOf(quizId))); }
  function saveDraft(quizId, data) {
    return put("/api/me/drafts/" + encodeURIComponent(idOf(quizId)), data || {});
  }
  function getProfile() {
    return withBackend(async function () {
      return normalizeUser(await get("/api/me/profile"));
    });
  }
  function updateProfile(patchData) {
    return withBackend(function () { return patch("/api/me/profile", patchData || {}); });
  }
  /* A request only — the account is NOT deleted until the admin processes
     it. UI wording must say "request sent", never "account deleted". */
  function deleteAccountRequest(reason) {
    var body = (reason && typeof reason === "object") ? reason : { reason: reason || "" };
    return withBackend(function () { return post("/api/me/delete-account-request", body); });
  }

  /* Bookmarks (saved quizzes) — separate from favourite quizzes above. */
  function listBookmarks() {
    return withBackend(function () { return getList("/api/me/bookmarks"); });
  }
  function bookmarkQuiz(quizId) {
    return withBackend(function () {
      return post("/api/me/bookmarks", { quiz_id: idOf(quizId) });
    });
  }
  function unbookmarkQuiz(quizId) {
    return withBackend(function () {
      return del("/api/me/bookmarks/" + encodeURIComponent(idOf(quizId)));
    });
  }

  /* Favourite questions (saved from result review). */
  function listFavouriteQuestions() {
    return withBackend(function () { return getList("/api/me/favourite-questions"); });
  }
  function favouriteQuestion(questionId) {
    return withBackend(function () {
      return post("/api/me/favourite-questions", { question_id: idOf(questionId) });
    });
  }
  function unfavouriteQuestion(questionId) {
    return withBackend(function () {
      return del("/api/me/favourite-questions/" + encodeURIComponent(idOf(questionId)));
    });
  }

  /* Reports: subject-wise performance + weak topics.
     getSubjectReport -> [{subject_name,total,correct,accuracy}, ...]
       (or {subjects:[...]}); getWeakTopics -> [{topic_name,subject_name,
       total,correct,accuracy}, ...] (or {topics:[...]}).
     createWeakTopicPractice -> {quiz_id} (or {quiz:{id}}) to open in /play. */
  function getSubjectReport() {
    return withBackend(function () { return get("/api/me/reports/subjects"); });
  }
  function getWeakTopics() {
    return withBackend(function () { return get("/api/me/reports/weak-topics"); });
  }
  function createWeakTopicPractice(payload) {
    return withBackend(function () {
      return post("/api/me/reports/weak-topics/practice", (payload && typeof payload === "object") ? payload : {});
    });
  }

  /* Notifications: [{id,title,body,is_read,created_at,link?}, ...] */
  function listNotifications(params) {
    return withBackend(function () {
      return getList("/api/me/notifications" + qs(params || { limit: 50 }));
    });
  }
  function markNotificationRead(id) {
    return withBackend(function () {
      return post("/api/me/notifications/" + encodeURIComponent(idOf(id)) + "/read", {});
    });
  }
  function markAllNotificationsRead() {
    return withBackend(function () {
      return post("/api/me/notifications/read-all", {});
    });
  }

  /* Report an incorrect question from the result review. */
  function reportQuestion(questionId, reason, details) {
    var body = (questionId && typeof questionId === "object")
      ? questionId
      : { question_id: idOf(questionId), reason: reason, details: details || "" };
    return withBackend(function () { return post("/api/me/question-reports", body); });
  }

  /* Student feedback: {category, subject, message, rating?} */
  function submitFeedback(payload) {
    return withBackend(function () { return post("/api/feedback", (payload && typeof payload === "object") ? payload : {}); });
  }

  /* ---------------- settings ---------------- */

  function getSettings() { return get("/api/settings"); }
  function adminGetSettings() { return get("/api/admin/settings"); }
  function saveSettings(data) { return put("/api/admin/settings", data || {}); }

  /* ---------------- admin ---------------- */

  function adminDashboardCounts() { return get("/api/admin/dashboard"); }
  function adminList(entity, params) {
    return getList("/api/admin/" + encodeURIComponent(entity) + qs(params));
  }
  function adminCreate(entity, data) {
    return post("/api/admin/" + encodeURIComponent(entity), data || {});
  }
  function adminUpdate(entity, id, data) {
    return patch("/api/admin/" + encodeURIComponent(entity) + "/" +
                 encodeURIComponent(idOf(id)), data || {});
  }
  function adminDelete(entity, id) {
    return del("/api/admin/" + encodeURIComponent(entity) + "/" +
               encodeURIComponent(idOf(id)));
  }
  async function adminQuizQuestions(quizId) {
    var data = await get("/api/admin/quizzes/" + encodeURIComponent(idOf(quizId)) + "/questions");
    if (Array.isArray(data)) return data;
    if (data && Array.isArray(data.questions)) return data.questions;
    if (data && Array.isArray(data.question_ids)) return data.question_ids;
    return asList(data);
  }
  function adminSetQuizQuestions(quizId, questionIds) {
    var body = Array.isArray(questionIds) ? { question_ids: questionIds } : (questionIds || {});
    return put("/api/admin/quizzes/" + encodeURIComponent(idOf(quizId)) + "/questions", body);
  }
  function adminStudents(search) {
    var p = (search && typeof search === "object") ? search
      : (search ? { search: search } : null);
    return getList("/api/admin/students" + qs(p));
  }
  function adminUpdateStudent(id, patchData) {
    return patch("/api/admin/students/" + encodeURIComponent(idOf(id)), patchData || {});
  }
  function adminResults(filters) { return getList("/api/admin/results" + qs(filters)); }
  function adminImportQuestions(rowsOrFile) {
    if (typeof FormData !== "undefined" && rowsOrFile instanceof FormData) {
      return request("POST", "/api/admin/import/questions", rowsOrFile);
    }
    if (typeof File !== "undefined" && rowsOrFile instanceof File) {
      var fd = new FormData();
      fd.append("file", rowsOrFile);
      return request("POST", "/api/admin/import/questions", fd);
    }
    var body = Array.isArray(rowsOrFile) ? { rows: rowsOrFile } : (rowsOrFile || {});
    return post("/api/admin/import/questions", body);
  }
  function adminExportQuestions(params) {
    return request("GET", "/api/admin/export/questions" + qs(params), null, { raw: true });
  }
  function adminExportResults(params) {
    return request("GET", "/api/admin/export/results" + qs(params), null, { raw: true });
  }
  function uploadQuestionImage(file) {
    var fd = new FormData();
    fd.append("file", file);
    return request("POST", "/api/admin/upload", fd); /* -> {url} */
  }

  /* Admin extras (question reports, feedback, moderation, backup, roles,
     announcements). Same pending-state behaviour as the student methods. */
  function listReports(params) {
    return withBackend(function () {
      return getList("/api/admin/question-reports" + qs(params));
    });
  }
  function resolveReport(id, payload) {
    var body = (payload && typeof payload === "object") ? payload
      : (typeof payload === "string" && payload ? { status: payload } : {});
    if (!body.status) body.status = "resolved";
    return withBackend(function () {
      return patch("/api/admin/question-reports/" + encodeURIComponent(idOf(id)), body);
    });
  }
  function listFeedback(params) {
    return withBackend(function () {
      return getList("/api/admin/feedback" + qs(params));
    });
  }
  /* status: "published" | "unpublished" | "draft" | "archived" (backend
     decides the allowed set); is_published is sent too for backends that
     only track the boolean. */
  function setQuestionStatus(id, status) {
    var body = (status && typeof status === "object") ? status : { status: status };
    if (body.is_published === undefined && body.status) {
      body.is_published = body.status === "published";
    }
    return withBackend(function () {
      return patch("/api/admin/questions/" + encodeURIComponent(idOf(id)) + "/status", body);
    });
  }
  /* payload: {stem, subject_id?, exclude_id?} -> {duplicate:bool, matches:[...]} */
  function checkDuplicateQuestion(payload) {
    return withBackend(function () {
      return post("/api/admin/questions/check-duplicate", (payload && typeof payload === "object") ? payload : {});
    });
  }
  function listActivityLogs(params) {
    return withBackend(function () {
      return getList("/api/admin/activity-logs" + qs(params));
    });
  }
  function getBackupStatus() {
    return withBackend(function () { return get("/api/admin/backup/status"); });
  }
  function triggerBackup(payload) {
    return withBackend(function () { return post("/api/admin/backup", (payload && typeof payload === "object") ? payload : {}); });
  }
  function setUserRole(id, role) {
    var body = (role && typeof role === "object") ? role : { role: role };
    return withBackend(function () {
      return patch("/api/admin/students/" + encodeURIComponent(idOf(id)), body);
    });
  }
  function updateNotificationPreferences(prefs) {
    return withBackend(function () {
      return patch("/api/me/profile", { notification_preferences: prefs || {} });
    });
  }
  function listAnnouncements(params) {
    return withBackend(function () {
      return getList("/api/admin/announcements" + qs(params));
    });
  }
  function updateBackupSettings(payload) {
    return withBackend(function () {
      return patch("/api/admin/backup/settings", (payload && typeof payload === "object") ? payload : {});
    });
  }
  /* payload: {title, message, audience?} — creates student notifications
     and/or updates the site notice, as the backend supports. */
  function sendAnnouncement(payload) {
    return withBackend(function () {
      return post("/api/admin/announcements", (payload && typeof payload === "object") ? payload : {});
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
        else if (data.settings && typeof data.settings.site_notice === "string") {
          notice = data.settings.site_notice;
        } else if (Array.isArray(data)) {
          data.forEach(function (row) {
            if (row && row.key === "site_notice") {
              notice = typeof row.value === "string" ? row.value
                : (row.value && row.value.text) || "";
            }
          });
        }
      }
      showSiteNotice(notice);
    } catch (e) { /* no settings endpoint yet — no banner */ }
  }

  async function updateHeader() {
    var user = null;
    try { user = await me(); } catch (e) { user = null; }
    if (!user) return;
    var loginBtn = document.querySelector('.actions a[href="/login"]');
    var registerBtn = document.querySelector('.actions a[href="/register"]');
    if (loginBtn) {
      loginBtn.textContent = user.role === "admin" ? "Admin Panel" : "Dashboard";
      loginBtn.setAttribute("href", user.role === "admin" ? "/admin" : "/dashboard");
    }
    if (registerBtn) {
      registerBtn.textContent = "Logout";
      registerBtn.setAttribute("href", "#");
      registerBtn.addEventListener("click", async function (ev) {
        ev.preventDefault();
        try { await logout(); } catch (e) { /* session already gone */ }
        window.location.href = "/";
      });
    }
  }

  /* ---------------- public surface ---------------- */

  var API = {
    get configured() { return configured; },
    base: BASE,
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

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", function () { init(); });
  } else {
    init();
  }
})();
