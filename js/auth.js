/* Online MCQ Test — real login / registration through our backend API
   (window.API, see js/api.js). Intercepts the Stage 1 forms in the capture
   phase so the old preview handlers in app.js never run. When the backend
   is not deployed yet, it says so honestly — no fake login, no fake account. */
(function () {
  "use strict";

  var API = window.API || {
    configured: false,
    ready: function () { return Promise.resolve(false); }
  };

  function $(id) { return document.getElementById(id); }
  function validEmail(v) { return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v); }

  function showMsg(id, text, ok) {
    var m = $(id);
    if (!m) return;
    m.textContent = text;
    m.className = "msg " + (ok ? "ok" : "err");
  }

  function returnTarget(fallback) {
    var target = fallback;
    try {
      var saved = sessionStorage.getItem("omt_return");
      if (saved && /^\/?[a-z0-9\-]+(\.html)?(\?.*)?$/i.test(saved)) target = saved;
      sessionStorage.removeItem("omt_return");
    } catch (e) {}
    return target;
  }

  function setBusy(form, busy, label) {
    if (!form) return;
    var btn = form.querySelector('button[type="submit"]');
    if (!btn) return;
    if (busy) {
      btn.dataset.label = btn.textContent;
      btn.textContent = label || "Please wait…";
      btn.disabled = true;
      btn.style.opacity = ".65";
    } else {
      btn.textContent = btn.dataset.label || btn.textContent;
      btn.disabled = false;
      btn.style.opacity = "";
    }
  }

  var SETUP_MSG =
    "Student accounts are not connected yet — backend setup is pending. " +
    "Accounts will activate as soon as the backend is deployed. " +
    "You can still browse all levels, subjects and chapters.";

  function userOf(data) {
    if (!data || typeof data !== "object") return null;
    return data.user || data.profile || data.student || data;
  }

  /* Replace the Stage 1 "Design preview" note with honest wording, or
     remove it completely once the backend is connected. */
  function fixPreviewNote(form, configured) {
    if (!form) return;
    var wrap = form.closest(".auth-form") || form.parentElement;
    if (!wrap) return;
    var note = wrap.querySelector(".note");
    if (!note) return;
    if (configured) {
      note.remove();
    } else {
      note.innerHTML =
        "ℹ️ <strong>Backend setup pending:</strong> student accounts run on our " +
        "secure backend and will activate once it is deployed. " +
        "No account is created until then.";
    }
  }

  /* ---------- register: extra curriculum + program selects ---------- */

  function addFieldAfter(anchorField, id, label, placeholder) {
    var div = document.createElement("div");
    div.className = "field";
    div.innerHTML =
      '<label for="' + id + '">' + label + "</label>" +
      '<select id="' + id + '" disabled><option value="">' + placeholder + "</option></select>";
    anchorField.parentNode.insertBefore(div, anchorField.nextSibling);
    return div.querySelector("select");
  }

  function fillSelect(select, rows, emptyLabel) {
    if (!select) return;
    var current = select.value;
    select.innerHTML = '<option value="">' + emptyLabel + "</option>";
    (rows || []).forEach(function (row) {
      var opt = document.createElement("option");
      opt.value = row.slug || row.id || "";
      opt.dataset.id = row.id || "";
      opt.textContent = row.name || row.slug || "";
      select.appendChild(opt);
    });
    select.value = current;
    select.disabled = false;
  }

  function selectedId(select) {
    if (!select || !select.selectedOptions || !select.selectedOptions[0]) return null;
    return select.selectedOptions[0].dataset.id || null;
  }

  var curriculumSelect = null;
  var programSelect = null;

  function programsForLevel(levelSlug) {
    var lookups = API.lookups || { programs: [] };
    var level = API.levelBySlug ? API.levelBySlug(levelSlug) : null;
    return (lookups.programs || []).filter(function (p) {
      if (p.level_slug) return p.level_slug === levelSlug;
      if (level && p.level_id != null) return String(p.level_id) === String(level.id);
      return !levelSlug; /* before a level is chosen, show nothing extra */
    });
  }

  function setupRegisterExtras() {
    var levelSelect = $("rgLevel");
    if (!levelSelect) return;
    var levelField = levelSelect.closest(".field") || levelSelect.parentElement;
    if (!levelField || $("rgCurriculum")) return;

    programSelect = addFieldAfter(levelField, "rgProgram", "Your class / program (optional)",
      "Available after backend setup");
    curriculumSelect = addFieldAfter(levelField, "rgCurriculum", "Curriculum / board (optional)",
      "Available after backend setup");

    levelSelect.addEventListener("change", function () {
      if (API.configured) {
        fillSelect(programSelect, programsForLevel(levelSelect.value),
          "Select your class / program…");
      }
    });

    API.ready().then(function (configured) {
      if (!configured) return; /* selects stay disabled with honest label */
      return API.loadLookups().then(function (lookups) {
        fillSelect(curriculumSelect, lookups.curricula || [], "Select your curriculum / board…");
        fillSelect(programSelect, programsForLevel(levelSelect.value),
          "Select your class / program…");
      });
    }).catch(function () { /* optional fields — never block registration */ });
  }

  /* ---------- forgot password link (login page) ---------- */

  function setupForgotPassword() {
    var form = $("loginForm");
    if (!form || $("forgotPass")) return;
    var p = document.createElement("p");
    p.style.cssText = "text-align:center;margin-top:4px";
    p.innerHTML = '<a href="/forgot-password" id="forgotPass" class="more">Forgot your password?</a>';
    form.appendChild(p);
  }

  function friendlyError(err) {
    var msg = String((err && err.message) || err || "Something went wrong. Please try again.");
    if (/invalid (login )?credentials|incorrect password|wrong password/i.test(msg)) {
      return "Email or password is incorrect. Please check and try again.";
    }
    if (/not confirmed|verify your email|verification/i.test(msg)) {
      return "Your email is not confirmed yet. Please open the confirmation email we sent you, then login.";
    }
    if (/already (registered|exists)|email.*taken|duplicate/i.test(msg)) {
      return "An account with this email already exists. Please login instead.";
    }
    if (/blocked|inactive|disabled/i.test(msg)) {
      return "Your account has been blocked by the admin. Please contact us through the Contact page.";
    }
    if (/rate limit|too many/i.test(msg)) {
      return "Too many attempts. Please wait a few minutes and try again.";
    }
    return msg;
  }

  /* ---------- submit handlers ---------- */

  async function handleRegister(form) {
    var name = ($("rgName").value || "").trim();
    var email = ($("rgEmail").value || "").trim();
    var level = $("rgLevel").value;
    var pass = $("rgPass").value || "";

    if (name.length < 2) return showMsg("regMsg", "Please enter your full name.", false);
    if (!validEmail(email)) return showMsg("regMsg", "Please enter a valid email address.", false);
    if (!level) return showMsg("regMsg", "Please select your education level.", false);
    if (pass.length < 6) return showMsg("regMsg", "Password must be at least 6 characters.", false);
    if (!(await API.ready())) return showMsg("regMsg", SETUP_MSG, false);

    var levelRow = API.levelBySlug ? API.levelBySlug(level) : null;
    setBusy(form, true, "Creating your account…");
    try {
      var res = await API.register({
        full_name: name,
        email: email,
        password: pass,
        level_slug: level,
        level_id: levelRow ? levelRow.id : null,
        curriculum_slug: curriculumSelect ? curriculumSelect.value || null : null,
        curriculum_id: selectedId(curriculumSelect),
        program_slug: programSelect ? programSelect.value || null : null,
        program_id: selectedId(programSelect)
      });
      var needsVerify = res && (res.needs_verification || res.email_confirmation_required ||
        /confirm|verify/i.test(String(res.message || "")));
      var user = userOf(res);
      if (!needsVerify && !(user && (user.id || user.email))) {
        /* Backend may have set the session cookie without returning a user. */
        try { user = await API.me(); } catch (e) { user = null; }
      }
      if (needsVerify || !user) {
        showMsg("regMsg",
          (res && res.message) ||
          "✓ Account created! Please check your email to confirm your account, then login.",
          true);
        setBusy(form, false);
        return;
      }
      showMsg("regMsg", "✓ Welcome, " + name + "! Opening your dashboard…", true);
      window.location.href = returnTarget("/dashboard");
    } catch (err) {
      showMsg("regMsg", friendlyError(err), false);
      setBusy(form, false);
    }
  }

  async function handleLogin(form) {
    var email = ($("liEmail").value || "").trim();
    var pass = $("liPass").value || "";

    if (!validEmail(email)) return showMsg("loginMsg", "Please enter a valid email address.", false);
    if (!pass) return showMsg("loginMsg", "Please enter your password.", false);
    if (!(await API.ready())) return showMsg("loginMsg", SETUP_MSG, false);

    setBusy(form, true, "Logging in…");
    try {
      var res = await API.login(email, pass);
      var user = userOf(res);
      if (!user || (!user.role && user.is_active === undefined)) {
        try { user = (await API.me()) || user; } catch (e) { /* keep login response */ }
      }
      if (user && user.is_active === false) {
        try { await API.logout(); } catch (e) {}
        showMsg("loginMsg",
          "Your account has been blocked by the admin. Please contact us through the Contact page.",
          false);
        setBusy(form, false);
        return;
      }
      if (user && ["viewer", "editor", "super_admin", "admin"].indexOf(user.role) >= 0) {
        showMsg("loginMsg", "✓ Welcome, Admin! Opening the admin panel…", true);
        window.location.href = "/admin";
        return;
      }
      showMsg("loginMsg", "✓ Login successful. Opening your dashboard…", true);
      window.location.href = returnTarget("/dashboard");
    } catch (err) {
      showMsg("loginMsg", friendlyError(err), false);
      setBusy(form, false);
    }
  }

  /* ---------- shared helpers (also used by forgot/reset/verify/profile) ---------- */

  function esc(s) {
    if (API.esc) return API.esc(s == null ? "" : String(s));
    return String(s == null ? "" : s).replace(/[&<>"']/g, function (c) {
      return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c];
    });
  }
  function tokenFromUrl() {
    try {
      var q = new URLSearchParams(location.search);
      return q.get("token") || q.get("code") || q.get("token_hash") || "";
    } catch (e) { return ""; }
  }
  function hasAuthLink() {
    try {
      return !!tokenFromUrl() ||
        /access_token=|error_description=/.test(location.hash || "");
    } catch (e) { return false; }
  }
  function fieldIn(form, selectors) {
    for (var i = 0; i < selectors.length; i++) {
      var el = form.querySelector(selectors[i]);
      if (el) return el;
    }
    return null;
  }
  function msgElFor(form, ids) {
    var el = form.querySelector("[data-omt-msg]");
    if (el) return el;
    for (var i = 0; i < (ids || []).length; i++) {
      el = $(ids[i]);
      if (el) return el;
    }
    el = document.createElement("p");
    el.className = "msg";
    el.setAttribute("aria-live", "polite");
    form.appendChild(el);
    return el;
  }
  function setMsg(el, text, ok) {
    if (!el) return;
    el.textContent = text;
    el.className = "msg " + (ok ? "ok" : "err");
  }
  async function backendReadyOrMsg(el) {
    if (await API.ready()) return true;
    setMsg(el, SETUP_MSG, false);
    return false;
  }

  /* ---------- notifications bell (logged-in students only) ---------- */
  var notifState = { items: [], loaded: false, els: null };

  function notifIsRead(n) { return !!(n && (n.is_read || n.read_at || n.read)); }
  function notifDate(v) {
    if (!v) return "";
    var d = new Date(v);
    return isNaN(d) ? "" : d.toLocaleDateString(undefined,
      { day: "numeric", month: "short", year: "numeric" });
  }
  function safeLink(v) {
    var s = String(v || "");
    return (/^\/(?!\/)/.test(s) || /^https:\/\//i.test(s)) ? s : "";
  }
  function paintNotifBadge() {
    if (!notifState.els) return;
    var unread = notifState.items.filter(function (n) { return !notifIsRead(n); }).length;
    var badge = notifState.els.badge;
    badge.textContent = unread > 99 ? "99+" : String(unread);
    badge.hidden = unread === 0;
    notifState.els.btn.setAttribute("aria-label",
      "Notifications" + (unread ? " (" + unread + " unread)" : ""));
  }
  function renderNotifications() {
    var els = notifState.els;
    if (!els) return;
    paintNotifBadge();
    if (!notifState.items.length) {
      els.list.innerHTML = '<div class="notif-empty"><span aria-hidden="true">🔔</span>' +
        "<strong>No notifications yet.</strong><br>Quiz results, announcements and " +
        "reminders from your institute will appear here.</div>";
      return;
    }
    els.list.innerHTML = notifState.items.map(function (n, i) {
      var read = notifIsRead(n);
      var link = safeLink(n.link || n.url);
      var title = esc(n.title || "Notification");
      var body = n.body || n.message || "";
      return '<div class="notif-item' + (read ? "" : " unread") + '">' +
        '<div class="notif-text"><strong>' +
          (link ? '<a href="' + esc(link) + '">' + title + "</a>" : title) + "</strong>" +
          (body ? "<p>" + esc(body) + "</p>" : "") +
          (notifDate(n.created_at) ? '<span class="notif-date">' + esc(notifDate(n.created_at)) + "</span>" : "") +
        "</div>" +
        (read ? "" : '<button type="button" class="btn btn-ghost btn-sm notif-read" data-notif-read="' + i +
          '" aria-label="Mark notification as read: ' + esc(n.title || "Notification") + '">Mark read</button>') +
        "</div>";
    }).join("");
    Array.prototype.forEach.call(els.list.querySelectorAll("[data-notif-read]"), function (b) {
      b.addEventListener("click", function () {
        var item = notifState.items[Number(b.dataset.notifRead)];
        if (!item) return;
        b.disabled = true;
        API.markNotificationRead(item.id).then(function () {
          item.is_read = true;
          renderNotifications();
        }, function (err) {
          b.disabled = false;
          setMsg(els.msg, "Could not mark as read: " + friendlyError(err), false);
        });
      });
    });
  }
  function loadNotifications() {
    var els = notifState.els;
    if (!els || !API.listNotifications) return Promise.resolve();
    els.list.innerHTML = '<div class="notif-empty">Loading notifications…</div>';
    return API.listNotifications().then(function (items) {
      notifState.items = Array.isArray(items) ? items : [];
      notifState.loaded = true;
      setMsg(els.msg, "", true);
      renderNotifications();
    }, function (err) {
      notifState.items = [];
      paintNotifBadge();
      els.list.innerHTML = '<div class="notif-empty"><strong>' +
        (API.isPendingError && API.isPendingError(err)
          ? "Notifications are not connected yet."
          : "Could not load notifications.") + "</strong><br>" +
        esc(friendlyError(err)) + "</div>";
    });
  }
  function initNotifications() {
    if (document.getElementById("omtNotifWrap")) return;
    if (!API.listNotifications) return;
    var actions = document.querySelector("header .actions") || document.querySelector(".actions");
    if (!actions) return;
    var wrap = document.createElement("span");
    wrap.className = "notif-wrap";
    wrap.id = "omtNotifWrap";
    wrap.innerHTML =
      '<button type="button" class="icon-btn notif-btn" id="omtNotifBtn" aria-haspopup="true" ' +
        'aria-expanded="false" aria-controls="omtNotifPanel" aria-label="Notifications">' +
        '<span aria-hidden="true">🔔</span><span class="notif-badge" id="omtNotifBadge" hidden>0</span></button>' +
      '<div class="notif-panel" id="omtNotifPanel" role="region" aria-label="Notifications" hidden>' +
        '<div class="notif-head"><strong>Notifications</strong>' +
        '<button type="button" class="btn btn-ghost btn-sm" id="omtNotifAll">Mark all read</button></div>' +
        '<p class="msg" id="omtNotifMsg" aria-live="polite"></p>' +
        '<div class="notif-list" id="omtNotifList"></div>' +
      "</div>";
    var burger = actions.querySelector(".burger");
    if (burger) actions.insertBefore(wrap, burger); else actions.appendChild(wrap);
    var els = {
      wrap: wrap,
      btn: wrap.querySelector("#omtNotifBtn"),
      badge: wrap.querySelector("#omtNotifBadge"),
      panel: wrap.querySelector("#omtNotifPanel"),
      list: wrap.querySelector("#omtNotifList"),
      msg: wrap.querySelector("#omtNotifMsg"),
      all: wrap.querySelector("#omtNotifAll")
    };
    notifState.els = els;
    function closePanel() {
      els.panel.hidden = true;
      els.btn.setAttribute("aria-expanded", "false");
    }
    els.btn.addEventListener("click", function () {
      var open = els.panel.hidden;
      els.panel.hidden = !open;
      els.btn.setAttribute("aria-expanded", open ? "true" : "false");
      if (open) loadNotifications();
    });
    document.addEventListener("click", function (ev) {
      if (!els.panel.hidden && !wrap.contains(ev.target)) closePanel();
    });
    document.addEventListener("keydown", function (ev) {
      if (ev.key === "Escape" && !els.panel.hidden) { closePanel(); els.btn.focus(); }
    });
    els.all.addEventListener("click", function () {
      if (!notifState.items.some(function (n) { return !notifIsRead(n); })) {
        setMsg(els.msg, "All notifications are already read.", true);
        return;
      }
      els.all.disabled = true;
      API.markAllNotificationsRead().then(function () {
        els.all.disabled = false;
        notifState.items.forEach(function (n) { n.is_read = true; });
        setMsg(els.msg, "✓ All notifications marked as read.", true);
        renderNotifications();
      }, function (err) {
        els.all.disabled = false;
        setMsg(els.msg, "Could not mark all as read: " + friendlyError(err), false);
      });
    });
    loadNotifications();
  }

  /* ---------- forgot / reset / verify / profile page forms ----------
     Builder pages can use data-omt-form="forgot|reset|verify|resend|
     profile|change-password|delete-account" on the form, or the common
     ids below. Fields are found by name first, then common ids. A message
     element with data-omt-msg (or the ids below) receives the result. */

  async function handleForgot(form) {
    var msg = msgElFor(form, ["forgotMsg", "fpMsg"]);
    var emailEl = fieldIn(form, ['[name="email"]', "#fpEmail", "#forgotEmail", 'input[type="email"]']);
    var email = emailEl ? emailEl.value.trim() : "";
    if (!validEmail(email)) return setMsg(msg, "Please enter a valid email address.", false);
    if (!(await backendReadyOrMsg(msg))) return;
    setBusy(form, true, "Sending…");
    try {
      var res = await API.forgotPassword(email);
      setMsg(msg, (res && res.message) ||
        "✓ If an account exists for " + email + ", password reset instructions " +
        "will be sent to that email. Please check your inbox (and spam folder).", true);
      form.reset();
    } catch (err) {
      setMsg(msg, "Could not send the reset email: " + friendlyError(err), false);
    }
    setBusy(form, false);
  }

  async function handleReset(form) {
    var msg = msgElFor(form, ["resetMsg", "rpMsg"]);
    var tokenEl = fieldIn(form, ['[name="token"]', "#rpToken"]);
    var token = (tokenEl && tokenEl.value.trim()) || tokenFromUrl();
    var passEl = fieldIn(form, ['[name="new_password"]', '[name="password"]', "#rpPass", "#resetPass", 'input[type="password"]']);
    var confirmEl = fieldIn(form, ['[name="confirm_password"]', "#rpPass2", "#resetPass2"]);
    var pass = passEl ? passEl.value : "";
    /* No token check here: Supabase recovery links carry a session
       (hash tokens / PKCE code) that the client consumes on load, and
       API.resetPassword rejects honestly if no valid session exists. */
    if (pass.length < 8) return setMsg(msg, "New password must be at least 8 characters.", false);
    if (confirmEl && confirmEl.value !== pass) return setMsg(msg, "The two passwords do not match.", false);
    if (!(await backendReadyOrMsg(msg))) return;
    setBusy(form, true, "Resetting…");
    try {
      var res = await API.resetPassword(token, pass);
      setMsg(msg, (res && res.message) ||
        "✓ Your password has been reset. Please login with your new password.", true);
      form.reset();
    } catch (err) {
      setMsg(msg, "Could not reset your password: " + friendlyError(err) +
        " The link may have expired — request a new one from Forgot Password.", false);
    }
    setBusy(form, false);
  }

  async function handleResend(form) {
    var msg = msgElFor(form, ["verifyMsg", "resendMsg"]);
    var emailEl = fieldIn(form, ['[name="email"]', "#veEmail", 'input[type="email"]']);
    var email = emailEl ? emailEl.value.trim() : "";
    if (!validEmail(email)) return setMsg(msg, "Please enter a valid email address.", false);
    if (!(await backendReadyOrMsg(msg))) return;
    setBusy(form, true, "Sending…");
    try {
      var res = await API.resendVerification(email);
      setMsg(msg, (res && res.message) ||
        "✓ If an unverified account exists for " + email + ", a new verification " +
        "email will be sent. Please check your inbox (and spam folder).", true);
    } catch (err) {
      setMsg(msg, "Could not resend the verification email: " + friendlyError(err), false);
    }
    setBusy(form, false);
  }

  /* Verify-email page: runs automatically when a status element exists. */
  function initVerifyEmail() {
    var status = document.querySelector("[data-omt-verify-status]") || $("verifyEmailStatus");
    if (!status) return;
    var token = tokenFromUrl();
    /* Supabase confirmation links arrive with a session in the URL hash
       (consumed by the client), not a ?token= — so always ask the API;
       it rejects with a clear message when there is nothing to verify. */
    status.textContent = "Verifying your email…";
    status.className = "msg";
    API.ready().then(function (configured) {
      if (!configured) {
        status.textContent = SETUP_MSG;
        status.className = "msg err";
        return null;
      }
      return API.verifyEmail(token);
    }).then(function (res) {
      if (!res) return;
      status.textContent = (res && res.message) ||
        "✓ Your email is verified. You can now login to your account.";
      status.className = "msg ok";
    }).catch(function (err) {
      status.textContent = "Could not verify your email: " + friendlyError(err) +
        " The link may have expired — resend the verification email below.";
      status.className = "msg err";
    });
  }

  function fillProfile(user) {
    if (!user) return;
    Array.prototype.forEach.call(document.querySelectorAll("[data-omt-profile]"), function (el) {
      var key = el.getAttribute("data-omt-profile");
      if (user[key] != null) el.textContent = String(user[key]);
    });
    var form = document.querySelector('[data-omt-form="profile"], #profileForm');
    if (!form) return;
    var nameEl = fieldIn(form, ['[name="full_name"]', "#pfName"]);
    var emailEl = fieldIn(form, ['[name="email"]', "#pfEmail"]);
    if (nameEl && user.full_name) nameEl.value = user.full_name;
    if (emailEl && user.email) emailEl.value = user.email;
    [["level_id", '[name="level_id"]', "#pfLevel"],
     ["curriculum_id", '[name="curriculum_id"]', "#pfCurriculum"],
     ["program_id", '[name="program_id"]', "#pfProgram"]].forEach(function (row) {
      var el = fieldIn(form, [row[1], row[2]]);
      if (el && user[row[0]] != null) el.value = String(user[row[0]]);
    });
  }

  async function handleProfile(form) {
    var msg = msgElFor(form, ["profileMsg", "pfMsg"]);
    if (!(await backendReadyOrMsg(msg))) return;
    var payload = {};
    var nameEl = fieldIn(form, ['[name="full_name"]', "#pfName"]);
    if (nameEl) {
      if (nameEl.value.trim().length < 2) return setMsg(msg, "Please enter your full name.", false);
      payload.full_name = nameEl.value.trim();
    }
    [["level_id", '[name="level_id"]', "#pfLevel"],
     ["curriculum_id", '[name="curriculum_id"]', "#pfCurriculum"],
     ["program_id", '[name="program_id"]', "#pfProgram"]].forEach(function (row) {
      var el = fieldIn(form, [row[1], row[2]]);
      if (el) payload[row[0]] = el.value || null;
    });
    setBusy(form, true, "Saving…");
    try {
      var res = await API.updateProfile(payload);
      fillProfile(userOf(res));
      setMsg(msg, "✓ Profile saved.", true);
    } catch (err) {
      setMsg(msg, "Could not save your profile: " + friendlyError(err), false);
    }
    setBusy(form, false);
  }

  async function handleChangePassword(form) {
    var msg = msgElFor(form, ["changePassMsg", "cpMsg"]);
    var curEl = fieldIn(form, ['[name="current_password"]', "#cpCurrent"]);
    var newEl = fieldIn(form, ['[name="new_password"]', "#cpNew"]);
    var confirmEl = fieldIn(form, ['[name="confirm_password"]', "#cpConfirm"]);
    var current = curEl ? curEl.value : "";
    var next = newEl ? newEl.value : "";
    if (!current) return setMsg(msg, "Please enter your current password.", false);
    if (next.length < 8) return setMsg(msg, "New password must be at least 8 characters.", false);
    if (confirmEl && confirmEl.value !== next) return setMsg(msg, "The two new passwords do not match.", false);
    if (!(await backendReadyOrMsg(msg))) return;
    setBusy(form, true, "Changing…");
    try {
      var res = await API.changePassword(current, next);
      setMsg(msg, (res && res.message) || "✓ Your password has been changed.", true);
      form.reset();
    } catch (err) {
      setMsg(msg, "Could not change your password: " + friendlyError(err), false);
    }
    setBusy(form, false);
  }

  async function handleDeleteAccount(form) {
    var msg = msgElFor(form, ["deleteMsg", "daMsg"]);
    if (!(await backendReadyOrMsg(msg))) return;
    if (!window.confirm("Send a request to delete your account? " +
        "Your account stays active until the admin processes the request.")) return;
    var reasonEl = fieldIn(form, ['[name="reason"]', "#daReason", "textarea"]);
    setBusy(form, true, "Sending request…");
    try {
      var res = await API.deleteAccountRequest(reasonEl ? reasonEl.value.trim() : "");
      setMsg(msg, (res && res.message) ||
        "✓ Your account deletion request has been sent. The admin will process " +
        "it — your account is not deleted yet.", true);
      form.reset();
    } catch (err) {
      setMsg(msg, "Could not send the deletion request: " + friendlyError(err), false);
    }
    setBusy(form, false);
  }

  var FORM_HANDLERS = {
    "forgot": handleForgot,
    "reset": handleReset,
    "resend": handleResend,
    "verify": handleResend,
    "profile": handleProfile,
    "change-password": handleChangePassword,
    "delete-account": handleDeleteAccount
  };
  var FORM_IDS = {
    forgotPasswordForm: "forgot", forgotForm: "forgot",
    resetPasswordForm: "reset", resetForm: "reset",
    resendVerificationForm: "resend", verifyEmailForm: "resend",
    profileForm: "profile", changePasswordForm: "change-password",
    deleteAccountForm: "delete-account"
  };
  function handlerForForm(form) {
    if (!form || form.tagName !== "FORM") return null;
    var kind = form.getAttribute("data-omt-form") || FORM_IDS[form.id];
    return kind ? FORM_HANDLERS[kind] : null;
  }

  /* Public helpers for builder pages that wire their own markup. */
  window.OMTAuth = {
    validEmail: validEmail,
    showMsg: showMsg,
    friendlyError: friendlyError,
    setBusy: setBusy,
    setupMessage: SETUP_MSG,
    tokenFromUrl: tokenFromUrl,
    initNotifications: initNotifications,
    refreshNotifications: loadNotifications
  };

  /* Capture phase on document: runs before the Stage 1 preview handlers
     attached to the forms themselves, and stops them from running. */
  document.addEventListener("submit", function (ev) {
    var form = ev.target;
    if (!form) return;
    if (form.id === "loginForm" || form.id === "registerForm") {
      ev.preventDefault();
      ev.stopPropagation();
      if (form.id === "registerForm") handleRegister(form);
      else handleLogin(form);
      return;
    }
    var handler = handlerForForm(form);
    if (handler) {
      ev.preventDefault();
      ev.stopPropagation();
      handler(form);
    }
  }, true);

  function init() {
    /* Show the honest note immediately; remove it if the backend answers. */
    fixPreviewNote($("loginForm"), false);
    fixPreviewNote($("registerForm"), false);
    setupRegisterExtras();
    setupForgotPassword();
    initVerifyEmail();
    /* Honest pending notes on the new auth/profile forms too. */
    Array.prototype.forEach.call(
      document.querySelectorAll("[data-omt-form], #forgotPasswordForm, #resetPasswordForm, " +
        "#verifyEmailForm, #profileForm, #changePasswordForm, #deleteAccountForm"),
      function (form) { fixPreviewNote(form, false); });
    API.ready().then(function (configured) {
      if (!configured) return null;
      fixPreviewNote($("loginForm"), true);
      fixPreviewNote($("registerForm"), true);
      Array.prototype.forEach.call(
        document.querySelectorAll("[data-omt-form], #forgotPasswordForm, #resetPasswordForm, " +
          "#verifyEmailForm, #profileForm, #changePasswordForm, #deleteAccountForm"),
        function (form) { fixPreviewNote(form, true); });
      return API.me ? API.me() : null;
    }).then(function (user) {
      if (!user) {
        /* logged out: no bell, no fake notifications; profile needs login */
        var pf = document.querySelector('[data-omt-form="profile"], #profileForm');
        if (pf && API.configured) {
          setMsg(msgElFor(pf, ["profileMsg", "pfMsg"]),
            "Please login to view and edit your profile.", false);
        }
        return;
      }
      initNotifications();
      fillProfile(user);
    }).catch(function () {});
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", init);
  } else {
    init();
  }
})();
