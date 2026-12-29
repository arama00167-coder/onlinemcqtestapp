/* Online MCQ Test — Student dashboard wiring (dashboard.html). All data via window.API.
   Guards: only runs where #dashHello exists. If the backend is not configured,
   an honest setup-pending notice is inserted and the Stage 1 preview stays. */
(function () {
  "use strict";
  var hello = document.getElementById("dashHello");
  if (!hello) return;
  var API = window.API || null;
  var dash = document.querySelector(".dash");
  var main = dash ? dash.children[1] : null;
  if (!main) return;

  function esc(s) {
    if (API && API.esc) return API.esc(s == null ? "" : String(s));
    return String(s == null ? "" : s).replace(/[&<>"']/g, function (c) {
      return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c];
    });
  }
  function noticeHtml() {
    if (API && API.noticeHtml) return API.noticeHtml();
    return '<div class="note omt-notice">ℹ️ <strong>Setup pending:</strong> real attempts, scores and streaks will appear here once the backend is connected — so no fake numbers are shown.</div>';
  }
  function nameOf(row) { return row ? (row.name || row.title || row.full_name || "") : ""; }
  function pct(v) {
    if (v == null || isNaN(Number(v))) return "—";
    return (Math.round(Number(v) * 10) / 10) + "%";
  }
  function fmtDate(v) {
    if (!v) return "—";
    var d = new Date(v);
    if (isNaN(d)) return String(v);
    return d.toLocaleDateString(undefined, { day: "numeric", month: "short", year: "numeric" });
  }
  function settle(p) {
    return Promise.resolve(p).then(
      function (v) { return { ok: true, value: v }; },
      function (e) { return { ok: false, error: e }; });
  }

  function boot() {
  if (!API || !API.configured) {
    main.insertAdjacentHTML("afterbegin", noticeHtml());
    return;
  }

  main.innerHTML = '<div class="card omt-loading"><div class="omt-spinner" aria-hidden="true"></div>Loading your dashboard…</div>';

  API.me().then(function (me) {
    if (!me) {
      hello.textContent = "Student Dashboard";
      var sub = document.getElementById("dashSub");
      if (sub) sub.textContent = "Log in to see your real progress.";
      try { sessionStorage.setItem("omt_return", "/dashboard"); } catch (e) {}
      main.innerHTML = '<div class="card empty"><div class="big">🔐</div>' +
        "<strong>Please log in to see your dashboard.</strong><br>" +
        "Your attempts, scores, weak topics and saved quizzes will appear here.<br><br>" +
        '<a class="btn btn-pri" href="/login">Login</a> ' +
        '<a class="btn btn-ghost" href="/register">Register Free</a></div>';
      return;
    }
    load(me);
  }, function (err) {
    main.innerHTML = '<div class="card"><div class="omt-error" role="alert">⚠️ Could not load your account: ' +
      esc((err && err.message) || err) + '</div><a class="btn btn-ghost" href="/login">Go to Login</a></div>';
  });
  }
  if (API && API.ready) API.ready().then(boot, boot); else boot();

  function load(me) {
    Promise.all([
      settle(API.myAttempts()),
      settle(API.myAnswerStats()),
      settle(API.listFavourites()),
      settle(API.listDrafts()),
      settle(API.listLevels()),
      settle(API.listCurricula())
    ]).then(function (r) {
      var attempts = r[0].ok && Array.isArray(r[0].value) ? r[0].value : [];
      var stats = r[1].ok && Array.isArray(r[1].value) ? r[1].value : [];
      var favourites = r[2].ok && Array.isArray(r[2].value) ? r[2].value : [];
      var drafts = r[3].ok && Array.isArray(r[3].value) ? r[3].value : [];
      var levels = r[4].ok && Array.isArray(r[4].value) ? r[4].value : [];
      var curricula = r[5].ok && Array.isArray(r[5].value) ? r[5].value : [];
      render(me, attempts, stats, favourites, drafts, levels, curricula, r);
    });
  }

  function render(me, attempts, stats, favourites, drafts, levels, curricula, raw) {
    var levelMap = {}, currMap = {};
    levels.forEach(function (l) { levelMap[l.id] = nameOf(l); });
    curricula.forEach(function (c) { currMap[c.id] = nameOf(c); });
    var levelName = me.level_name || levelMap[me.level_id] || "";
    var currName = me.curriculum_name || currMap[me.curriculum_id] || "";

    hello.textContent = "Assalam-o-Alaikum, " + (me.full_name || "Student") + " 👋";
    var sub = document.getElementById("dashSub");
    if (sub) {
      sub.textContent = [levelName, currName].filter(Boolean).join(" · ") ||
        "Your Online MCQ Test learning progress at a glance.";
    }

    /* stats from real attempts */
    var totalQuestions = 0, pctSum = 0, pctCount = 0, best = null, totalPoints = 0;
    attempts.forEach(function (a) {
      totalQuestions += Number(a.total_questions) || 0;
      if (a.percentage != null && !isNaN(Number(a.percentage))) {
        pctSum += Number(a.percentage); pctCount++;
        if (best === null || Number(a.percentage) > best) best = Number(a.percentage);
      }
      totalPoints += Number(a.points) || 0;
    });
    var avg = pctCount ? pctSum / pctCount : null;
    var badge = API.badgeFor ? API.badgeFor(totalPoints, attempts.length) : "";

    var statCard = function (label, value, subText) {
      return '<div class="card stat"><span>' + esc(label) + "</span><b>" + esc(value) + "</b><span>" + esc(subText) + "</span></div>";
    };

    /* continue unfinished */
    var draftsHtml = drafts.length
      ? drafts.map(function (d) {
          var answered = d.answers ? Object.keys(d.answers).length : 0;
          return '<div class="list-row"><div><strong>' + esc(d.quiz_title || d.title || "Unfinished quiz") + "</strong>" +
            '<div class="omt-muted">' + answered + " answer" + (answered === 1 ? "" : "s") + " saved" +
            (d.remaining_seconds != null ? " · " + Math.ceil(d.remaining_seconds / 60) + " min left" : "") +
            (d.updated_at ? " · " + esc(fmtDate(d.updated_at)) : "") + "</div></div>" +
            '<a class="btn btn-pri btn-sm" href="/play?quiz=' + encodeURIComponent(d.quiz_id) + '">Continue unfinished quiz →</a></div>';
        }).join("")
      : '<div class="empty"><div class="big">✅</div><strong>No unfinished quizzes.</strong><br>Start a practice test and your progress will be saved automatically.</div>';

    /* favourites */
    var favHtml = favourites.length
      ? favourites.map(function (q) {
          var meta = [q.level_name, q.subject_name, q.difficulty].filter(Boolean).join(" · ");
          return '<div class="list-row"><div><strong>' + esc(q.title || "Quiz") + "</strong>" +
            (meta ? '<div class="omt-muted">' + esc(meta) + "</div>" : "") + "</div>" +
            '<span><a class="btn btn-ghost btn-sm" href="/quiz?quiz=' + encodeURIComponent(q.id) + '">View</a> ' +
            '<a class="btn btn-pri btn-sm" href="/play?quiz=' + encodeURIComponent(q.id) + '">Play →</a></span></div>';
        }).join("")
      : '<div class="empty"><div class="big">⭐</div><strong>No saved quizzes yet.</strong><br>Tap the heart on any practice test to save it here.<br><br><a class="btn btn-pri btn-sm" href="/practice-tests">Browse Practice Tests</a></div>';

    /* weak subjects / topics from aggregated answer stats */
    function weakList(key) {
      var agg = {};
      stats.forEach(function (row) {
        var name = row[key];
        if (!name) return;
        if (!agg[name]) agg[name] = { total: 0, correct: 0 };
        agg[name].total += Number(row.total) || 0;
        agg[name].correct += Number(row.correct) || 0;
      });
      return Object.keys(agg).map(function (name) {
        var a = agg[name];
        return { name: name, total: a.total, correct: a.correct,
                 accuracy: a.total ? (a.correct / a.total) * 100 : 0 };
      }).filter(function (x) { return x.total >= 3; })
        .sort(function (a, b) { return a.accuracy - b.accuracy; })
        .slice(0, 5);
    }
    function weakHtml(list, emptyText) {
      if (!list.length) return '<p class="omt-muted" style="margin:0">' + esc(emptyText) + "</p>";
      return list.map(function (x) {
        return '<div class="list-row"><div style="min-width:0"><strong>' + esc(x.name) + "</strong>" +
          '<div class="omt-muted">' + x.correct + " of " + x.total + " correct</div></div>" +
          '<div style="display:flex;align-items:center;gap:10px"><div class="weak-bar" role="img" aria-label="Accuracy ' +
          Math.round(x.accuracy) + ' percent"><i style="width:' + Math.max(2, Math.min(100, x.accuracy)) + '%"></i></div>' +
          "<strong>" + esc(pct(x.accuracy)) + "</strong></div></div>";
      }).join("");
    }
    var weakSubjects = weakList("subject_name");
    var weakTopics = weakList("topic_name");

    /* recent history */
    var sorted = attempts.slice().sort(function (a, b) {
      return new Date(b.created_at || b.submitted_at || 0) - new Date(a.created_at || a.submitted_at || 0);
    });
    var historyHtml = sorted.length
      ? '<div class="table-scroll"><table class="omt-table" aria-label="Recent quiz attempts">' +
        "<thead><tr><th scope=\"col\">Quiz</th><th scope=\"col\">Score</th><th scope=\"col\">Result</th><th scope=\"col\">Date</th><th scope=\"col\">Review</th></tr></thead><tbody>" +
        sorted.slice(0, 15).map(function (a) {
          var title = a.quiz_title || a.title || (a.mode === "daily" || a.quiz_type === "daily" ? "Daily Quiz" : "Quiz");
          return "<tr><td><strong>" + esc(title) + "</strong>" +
            (a.obtained_marks != null && a.total_marks != null
              ? '<div class="omt-muted">' + esc(a.obtained_marks) + " / " + esc(a.total_marks) + " marks</div>" : "") + "</td>" +
            "<td>" + esc(pct(a.percentage)) + "</td>" +
            '<td><span class="badge ' + (a.passed ? "omt-badge-pass" : "omt-badge-fail") + '">' +
              (a.passed ? "✓ Pass" : "✗ Fail") + "</span></td>" +
            "<td>" + esc(fmtDate(a.created_at || a.submitted_at)) + "</td>" +
            '<td><a class="more" href="/play?attempt=' + encodeURIComponent(a.id) + '">Review →</a></td></tr>';
        }).join("") + "</tbody></table></div>"
      : '<div class="empty"><div class="big">📭</div><strong>No attempts yet.</strong><br>Your completed quizzes and results will be listed here.<br><br><a class="btn btn-pri btn-sm" href="/practice-tests">Browse Practice Tests</a> <a class="btn btn-ghost btn-sm" href="/daily-quiz">Daily Quiz</a></div>';

    var errors = raw.filter(function (x) { return !x.ok; });
    main.innerHTML =
      (errors.length
        ? '<div class="omt-error" role="alert">⚠️ Some dashboard sections could not be loaded: ' +
          esc(errors.map(function (x) { return (x.error && x.error.message) || x.error; }).join("; ")) + "</div>"
        : "") +
      '<div class="grid g4" style="margin-bottom:22px">' +
        statCard("✅ Quizzes completed", attempts.length, attempts.length ? "Keep it up!" : "No attempts yet") +
        statCard("❓ Questions attempted", totalQuestions, "Across all your quizzes") +
        statCard("🎯 Average score", pct(avg), pctCount ? "Across " + pctCount + " attempt" + (pctCount === 1 ? "" : "s") : "After your first quiz") +
        statCard("🏅 Best score", pct(best), totalPoints + " total points" + (badge ? " · " + badge : "")) +
      "</div>" +

      '<div class="card dash-section"><h3>▶️ Continue unfinished</h3>' + draftsHtml + "</div>" +

      '<div class="card dash-section"><h3>🕘 Recent history</h3>' + historyHtml + "</div>" +

      '<div class="grid g2 dash-section">' +
        '<div class="card"><h3>📚 Weak subjects</h3>' +
          weakHtml(weakSubjects, "Not enough answers yet — weak subjects appear after you answer at least 3 questions in a subject.") + "</div>" +
        '<div class="card"><h3>🎯 Weak topics</h3>' +
          weakHtml(weakTopics, "Not enough answers yet — weak topics appear after you answer at least 3 questions in a topic.") + "</div>" +
      "</div>" +

      '<div class="card dash-section"><h3>⭐ Favourite quizzes</h3>' + favHtml + "</div>" +

      '<div class="card dash-section"><h3>👤 Profile summary</h3><div class="profile-grid">' +
        "<div><span>Name</span><b>" + esc(me.full_name || "—") + "</b></div>" +
        "<div><span>Email</span><b>" + esc(me.email || "—") + "</b></div>" +
        "<div><span>Education level</span><b>" + esc(levelName || "Not set") + "</b></div>" +
        "<div><span>Curriculum / board</span><b>" + esc(currName || "Not set") + "</b></div>" +
        "<div><span>Total points</span><b>" + esc(totalPoints) + "</b></div>" +
        "<div><span>Badge</span><b>" + esc(badge || "—") + "</b></div>" +
      "</div></div>" +

      '<div class="card dash-section"><h3>My education level</h3>' +
        "<p>Your daily quiz and recommendations use this level.</p>" +
        '<div class="field" style="max-width:440px"><label for="dashLevel">Education level</label>' +
        '<select id="dashLevel"><option value="">Select your level…</option>' +
        levels.map(function (l) {
          return '<option value="' + esc(l.id) + '"' + (String(me.level_id) === String(l.id) ? " selected" : "") + ">" +
            esc(nameOf(l)) + "</option>";
        }).join("") + "</select></div>" +
        '<p id="dashLevelMsg" style="font-weight:700;color:var(--pri)" aria-live="polite"></p></div>';

    var sel = document.getElementById("dashLevel");
    if (sel) sel.addEventListener("change", function () {
      var msgEl = document.getElementById("dashLevelMsg");
      if (!sel.value) { if (msgEl) msgEl.textContent = ""; return; }
      sel.disabled = true;
      API.updateProfile({ level_id: sel.value }).then(function (user) {
        sel.disabled = false;
        if (user) me = user;
        var label = sel.options[sel.selectedIndex].text;
        if (msgEl) msgEl.textContent = "✓ Dashboard level set to: " + label;
        var s = document.getElementById("dashSub");
        if (s) s.textContent = [label, currName].filter(Boolean).join(" · ");
      }, function (err) {
        sel.disabled = false;
        if (msgEl) msgEl.textContent = "⚠️ Could not save your level: " + ((err && err.message) || err);
      });
    });
  }
})();
