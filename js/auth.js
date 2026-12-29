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
    p.innerHTML = '<a href="#" id="forgotPass" class="more">Forgot your password?</a>';
    form.appendChild(p);
    $("forgotPass").addEventListener("click", async function (ev) {
      ev.preventDefault();
      if (!(await API.ready())) return showMsg("loginMsg", SETUP_MSG, false);
      var email = ($("liEmail").value || "").trim();
      if (!validEmail(email)) {
        return showMsg("loginMsg",
          "Type your email address above first, then click “Forgot your password?” again.", false);
      }
      try {
        var res = await API.forgotPassword(email);
        showMsg("loginMsg",
          (res && res.message) ||
          ("✓ If an account exists for " + email + ", a password reset email has been sent. Please check your inbox (and spam folder)."),
          true);
      } catch (err) {
        showMsg("loginMsg", "Could not send the reset email: " + friendlyError(err), false);
      }
    });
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
      if (user && user.role === "admin") {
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

  /* Capture phase on document: runs before the Stage 1 preview handlers
     attached to the forms themselves, and stops them from running. */
  document.addEventListener("submit", function (ev) {
    var form = ev.target;
    if (!form || (form.id !== "loginForm" && form.id !== "registerForm")) return;
    ev.preventDefault();
    ev.stopPropagation();
    if (form.id === "registerForm") handleRegister(form);
    else handleLogin(form);
  }, true);

  function init() {
    /* Show the honest note immediately; remove it if the backend answers. */
    fixPreviewNote($("loginForm"), false);
    fixPreviewNote($("registerForm"), false);
    setupRegisterExtras();
    setupForgotPassword();
    API.ready().then(function (configured) {
      if (configured) {
        fixPreviewNote($("loginForm"), true);
        fixPreviewNote($("registerForm"), true);
      }
    }).catch(function () {});
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", init);
  } else {
    init();
  }
})();
