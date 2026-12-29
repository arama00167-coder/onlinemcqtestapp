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
  function rowsOf(data, keys) {
    if (Array.isArray(data)) return data;
    if (data && typeof data === "object") {
      var all = (keys || []).concat(["items", "data", "results", "subjects", "topics"]);
      for (var i = 0; i < all.length; i++) {
        if (Array.isArray(data[all[i]])) return data[all[i]];
      }
    }
    return [];
  }
  function accuracyOf(row) {
    var v = row.accuracy != null ? row.accuracy
      : row.percentage != null ? row.percentage : row.accuracy_percentage;
    if (v != null && !isNaN(Number(v))) return Math.max(0, Math.min(100, Number(v)));
    var total = Number(row.total != null ? row.total : row.attempted) || 0;
    var correct = Number(row.correct) || 0;
    return total ? (correct / total) * 100 : 0;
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
    if (window.OMTAuth && window.OMTAuth.initNotifications) {
      window.OMTAuth.initNotifications();
    }
    Promise.all([
      settle(API.myAttempts()),
      settle(API.myAnswerStats()),
      settle(API.listFavourites()),
      settle(API.listDrafts()),
      settle(API.listLevels()),
      settle(API.listCurricula()),
      settle(API.listBookmarks ? API.listBookmarks() : Promise.resolve([])),
      settle(API.listFavouriteQuestions ? API.listFavouriteQuestions() : Promise.resolve([])),
      settle(API.getSubjectReport ? API.getSubjectReport() : Promise.resolve([])),
      settle(API.getWeakTopics ? API.getWeakTopics() : Promise.resolve([]))
    ]).then(function (r) {
      var attempts = r[0].ok && Array.isArray(r[0].value) ? r[0].value : [];
      var stats = r[1].ok && Array.isArray(r[1].value) ? r[1].value : [];
      var favourites = r[2].ok && Array.isArray(r[2].value) ? r[2].value : [];
      var drafts = r[3].ok && Array.isArray(r[3].value) ? r[3].value : [];
      var levels = r[4].ok && Array.isArray(r[4].value) ? r[4].value : [];
      var curricula = r[5].ok && Array.isArray(r[5].value) ? r[5].value : [];
      render(me, attempts, stats, favourites, drafts, levels, curricula, r, {
        bookmarks: r[6], favouriteQuestions: r[7],
        subjectReport: r[8], weakTopics: r[9]
      });
    });
  }

  function render(me, attempts, stats, favourites, drafts, levels, curricula, raw, extras) {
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
    var weakTopics = weakList("topic_name");

    /* subject-wise report: API report first, else real answer stats */
    var subjectRows = extras && extras.subjectReport && extras.subjectReport.ok
      ? rowsOf(extras.subjectReport.value, ["subjects"]).map(function (row) {
          return { name: row.subject_name || row.name || row.title || "Subject",
                   total: Number(row.total != null ? row.total : row.attempted) || 0,
                   correct: Number(row.correct) || 0, accuracy: accuracyOf(row) };
        }).filter(function (x) { return x.total > 0 || x.accuracy > 0; })
      : [];
    if (!subjectRows.length) {
      var subjAgg = {};
      stats.forEach(function (row) {
        if (!row.subject_name) return;
        if (!subjAgg[row.subject_name]) subjAgg[row.subject_name] = { total: 0, correct: 0 };
        subjAgg[row.subject_name].total += Number(row.total) || 0;
        subjAgg[row.subject_name].correct += Number(row.correct) || 0;
      });
      subjectRows = Object.keys(subjAgg).map(function (name) {
        var a = subjAgg[name];
        return { name: name, total: a.total, correct: a.correct,
                 accuracy: a.total ? (a.correct / a.total) * 100 : 0 };
      }).filter(function (x) { return x.total > 0; });
    }
    subjectRows.sort(function (a, b) { return a.accuracy - b.accuracy; });
    var subjectReportHtml = subjectRows.length
      ? subjectRows.map(function (x) {
          return '<div class="report-row"><div class="report-row-head"><strong>' + esc(x.name) + "</strong>" +
            '<span class="omt-muted">' + x.correct + " of " + x.total + " correct</span>" +
            "<strong>" + esc(pct(x.accuracy)) + "</strong></div>" +
            '<div class="report-bar" role="img" aria-label="' + esc(x.name) + " accuracy " +
            Math.round(x.accuracy) + ' percent"><i style="width:' +
            Math.max(2, Math.min(100, x.accuracy)) + '%"></i></div></div>';
        }).join("")
      : '<p class="omt-muted" style="margin:0">No subject report yet — it appears after ' +
        "you answer questions in a quiz. Nothing is estimated or invented.</p>";

    /* weak topics: API list first, else derived from real answer stats */
    var weakTopicRows = extras && extras.weakTopics && extras.weakTopics.ok
      ? rowsOf(extras.weakTopics.value, ["topics"]).map(function (row) {
          return { name: row.topic_name || row.name || row.title || "Topic",
                   subject: row.subject_name || "",
                   total: Number(row.total != null ? row.total : row.attempted) || 0,
                   correct: Number(row.correct) || 0, accuracy: accuracyOf(row) };
        })
      : [];
    if (!weakTopicRows.length) weakTopicRows = weakTopics;
    var weakTopicsHtml = weakTopicRows.length
      ? weakTopicRows.map(function (x) {
          return '<div class="list-row"><div style="min-width:0"><strong>' + esc(x.name) + "</strong>" +
            '<div class="omt-muted">' + (x.subject ? esc(x.subject) + " · " : "") +
            x.correct + " of " + x.total + " correct</div></div>" +
            '<div style="display:flex;align-items:center;gap:10px"><div class="weak-bar" role="img" aria-label="Accuracy ' +
            Math.round(x.accuracy) + ' percent"><i style="width:' + Math.max(2, Math.min(100, x.accuracy)) + '%"></i></div>' +
            "<strong>" + esc(pct(x.accuracy)) + "</strong></div></div>";
        }).join("")
      : '<p class="omt-muted" style="margin:0">Not enough answers yet — weak topics appear ' +
        "after you answer at least 3 questions in a topic.</p>";

    /* saved: bookmarked quizzes + favourite questions */
    function sectionNote(result, label) {
      if (result && !result.ok) {
        return '<p class="omt-muted" style="margin:0">⚠️ Could not load ' + esc(label) + ": " +
          esc((result.error && result.error.message) || result.error) + "</p>";
      }
      return "";
    }
    var bookmarks = extras && extras.bookmarks && extras.bookmarks.ok
      ? rowsOf(extras.bookmarks.value) : [];
    var bookmarksHtml = bookmarks.length
      ? bookmarks.map(function (q, i) {
          var qid = q.quiz_id || q.id;
          var meta = [q.level_name, q.subject_name, q.difficulty].filter(Boolean).join(" · ");
          return '<div class="list-row"><div style="min-width:0"><strong>' + esc(q.title || q.quiz_title || "Quiz") + "</strong>" +
            (meta ? '<div class="omt-muted">' + esc(meta) + "</div>" : "") + "</div>" +
            '<span class="saved-actions"><a class="btn btn-ghost btn-sm" href="/quiz?quiz=' + encodeURIComponent(qid) + '">View</a> ' +
            '<a class="btn btn-pri btn-sm" href="/play?quiz=' + encodeURIComponent(qid) + '">Play →</a> ' +
            '<button type="button" class="btn btn-ghost btn-sm" data-remove-bookmark="' + i +
            '" aria-label="Remove bookmark from ' + esc(q.title || q.quiz_title || "this quiz") + '">Remove</button></span></div>';
        }).join("")
      : sectionNote(extras && extras.bookmarks, "bookmarked quizzes") ||
        '<div class="empty"><div class="big">🔖</div><strong>No bookmarked quizzes yet.</strong><br>' +
        'Tap the bookmark on any practice test to save it here.<br><br>' +
        '<a class="btn btn-pri btn-sm" href="/practice-tests">Browse Practice Tests</a></div>';
    var favouriteQuestions = extras && extras.favouriteQuestions && extras.favouriteQuestions.ok
      ? rowsOf(extras.favouriteQuestions.value) : [];
    var favouriteQuestionsHtml = favouriteQuestions.length
      ? favouriteQuestions.map(function (q, i) {
          var meta = [q.subject_name, q.chapter_name, q.topic_name].filter(Boolean).join(" · ");
          return '<div class="list-row"><div style="min-width:0"><strong>' +
            esc(q.stem || q.question_stem || q.title || "Saved question") + "</strong>" +
            (meta ? '<div class="omt-muted">' + esc(meta) + "</div>" : "") + "</div>" +
            '<span class="saved-actions">' +
            (q.quiz_id ? '<a class="btn btn-ghost btn-sm" href="/quiz?quiz=' + encodeURIComponent(q.quiz_id) + '">View quiz</a> ' : "") +
            '<button type="button" class="btn btn-ghost btn-sm" data-remove-favq="' + i +
            '" aria-label="Remove this favourite question">Remove</button></span></div>';
        }).join("")
      : sectionNote(extras && extras.favouriteQuestions, "favourite questions") ||
        '<div class="empty"><div class="big">♥</div><strong>No favourite questions yet.</strong><br>' +
        "After a quiz, tap “Favourite question” on any review question to save it here.</div>";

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

    var errors = raw.slice(0, 6).filter(function (x) { return !x.ok; });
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
        '<div class="card"><h3>📊 Subject-wise performance</h3>' + subjectReportHtml + "</div>" +
        '<div class="card"><h3>🎯 Weak topics</h3>' + weakTopicsHtml +
          '<div class="omt-actions"><button type="button" class="btn btn-pri" id="weakPracticeBtn"' +
            (weakTopicRows.length ? "" : " disabled") +
            ' aria-label="Practise your weak topics">🎯 Practise weak topics</button></div>' +
          '<p class="msg" id="weakPracticeMsg" aria-live="polite">' +
            (weakTopicRows.length ? "" : "Weak-topic practice unlocks once your weak topics are known.") + "</p>" +
        "</div>" +
      "</div>" +

      '<div class="card dash-section"><h3>⭐ Favourite quizzes</h3>' + favHtml + "</div>" +

      '<div class="card dash-section" id="savedSection"><h3>🔖 Saved</h3>' +
        "<h4>Bookmarked quizzes</h4>" +
        '<div id="bookmarksList">' + bookmarksHtml + "</div>" +
        "<h4 style=\"margin-top:22px\">♥ Favourite questions</h4>" +
        '<div id="favouriteQuestionsList">' + favouriteQuestionsHtml + "</div>" +
        '<p class="msg" id="savedMsg" aria-live="polite"></p></div>' +

      '<div class="card dash-section"><h3>💬 Send feedback</h3>' +
        "<p class=\"omt-muted\">Tell us about a problem, a wrong question, or an idea to improve Online MCQ Test.</p>" +
        '<form id="dashFeedbackForm" novalidate>' +
          '<div class="field"><label for="fbCategory">Feedback type</label>' +
          '<select id="fbCategory" name="category">' +
            '<option value="general">General feedback</option>' +
            '<option value="bug">Something is not working</option>' +
            '<option value="question_content">A question needs correction</option>' +
            '<option value="suggestion">Suggestion / new feature</option>' +
            '<option value="other">Other</option>' +
          "</select></div>" +
          '<div class="field"><label for="fbSubject">Subject (optional)</label>' +
          '<input id="fbSubject" name="subject" type="text" maxlength="150" placeholder="Short title"></div>' +
          '<div class="field"><label for="fbMessage">Your feedback</label>' +
          '<textarea id="fbMessage" name="message" rows="4" maxlength="2000" required ' +
            'placeholder="Write your feedback…"></textarea></div>' +
          '<button type="submit" class="btn btn-pri" id="fbSubmit">Send feedback</button>' +
          '<p class="msg" id="fbMsg" aria-live="polite"></p>' +
        "</form></div>" +

      '<div class="card dash-section"><h3>👤 Profile summary</h3><div class="profile-grid">' +
        "<div><span>Name</span><b>" + esc(me.full_name || "—") + "</b></div>" +
        "<div><span>Email</span><b>" + esc(me.email || "—") + "</b></div>" +
        "<div><span>Education level</span><b>" + esc(levelName || "Not set") + "</b></div>" +
        "<div><span>Curriculum / board</span><b>" + esc(currName || "Not set") + "</b></div>" +
        "<div><span>Total points</span><b>" + esc(totalPoints) + "</b></div>" +
        "<div><span>Badge</span><b>" + esc(badge || "—") + "</b></div>" +
      '</div><div class="omt-actions"><a class="btn btn-ghost btn-sm" href="/profile">Edit profile →</a></div></div>' +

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

    /* weak-topic practice */
    var weakBtn = document.getElementById("weakPracticeBtn");
    if (weakBtn) weakBtn.addEventListener("click", function () {
      var msg = document.getElementById("weakPracticeMsg");
      weakBtn.disabled = true;
      weakBtn.textContent = "Preparing your practice quiz…";
      API.createWeakTopicPractice({}).then(function (res) {
        var quizId = res && (res.quiz_id || res.id || (res.quiz && res.quiz.id));
        if (quizId) {
          location.href = "/play?quiz=" + encodeURIComponent(quizId);
          return;
        }
        weakBtn.disabled = false;
        weakBtn.textContent = "🎯 Practise weak topics";
        if (msg) {
          msg.className = "msg err";
          msg.textContent = "⚠️ The practice quiz could not be created. Please try again later.";
        }
      }, function (err) {
        weakBtn.disabled = false;
        weakBtn.textContent = "🎯 Practise weak topics";
        if (msg) {
          msg.className = "msg err";
          msg.textContent = API.isPendingError && API.isPendingError(err)
            ? "Backend setup pending — weak-topic practice will activate once the backend is deployed."
            : "⚠️ Could not create weak-topic practice: " + ((err && err.message) || err);
        }
      });
    });

    /* remove bookmark / favourite question */
    function savedMsg(text, ok) {
      var el = document.getElementById("savedMsg");
      if (el) { el.textContent = text; el.className = "msg " + (ok ? "ok" : "err"); }
    }
    Array.prototype.forEach.call(main.querySelectorAll("[data-remove-bookmark]"), function (btn) {
      btn.addEventListener("click", function () {
        var row = bookmarks[Number(btn.dataset.removeBookmark)];
        if (!row) return;
        btn.disabled = true;
        API.unbookmarkQuiz(row.quiz_id || row.id).then(function () {
          var wrap = btn.closest(".list-row");
          if (wrap) wrap.remove();
          savedMsg("✓ Bookmark removed.", true);
        }, function (err) {
          btn.disabled = false;
          savedMsg("⚠️ Could not remove bookmark: " + ((err && err.message) || err), false);
        });
      });
    });
    Array.prototype.forEach.call(main.querySelectorAll("[data-remove-favq]"), function (btn) {
      btn.addEventListener("click", function () {
        var row = favouriteQuestions[Number(btn.dataset.removeFavq)];
        if (!row) return;
        btn.disabled = true;
        API.unfavouriteQuestion(row.question_id || row.id).then(function () {
          var wrap = btn.closest(".list-row");
          if (wrap) wrap.remove();
          savedMsg("✓ Favourite question removed.", true);
        }, function (err) {
          btn.disabled = false;
          savedMsg("⚠️ Could not remove favourite question: " + ((err && err.message) || err), false);
        });
      });
    });

    /* student feedback */
    var fbForm = document.getElementById("dashFeedbackForm");
    if (fbForm) fbForm.addEventListener("submit", function (ev) {
      ev.preventDefault();
      var msg = document.getElementById("fbMsg");
      var message = document.getElementById("fbMessage").value.trim();
      function setFb(text, ok) {
        if (msg) { msg.textContent = text; msg.className = "msg " + (ok ? "ok" : "err"); }
      }
      if (message.length < 5) return setFb("Please write a little more feedback first.", false);
      var submitBtn = document.getElementById("fbSubmit");
      submitBtn.disabled = true;
      submitBtn.textContent = "Sending…";
      API.submitFeedback({
        category: document.getElementById("fbCategory").value,
        subject: document.getElementById("fbSubject").value.trim(),
        message: message
      }).then(function (res) {
        submitBtn.disabled = false;
        submitBtn.textContent = "Send feedback";
        fbForm.reset();
        setFb((res && res.message) || "✓ Thank you — your feedback has been sent.", true);
      }, function (err) {
        submitBtn.disabled = false;
        submitBtn.textContent = "Send feedback";
        setFb(API.isPendingError && API.isPendingError(err)
          ? "Backend setup pending — feedback will activate once the backend is deployed. Nothing was sent."
          : "⚠️ Could not send feedback: " + ((err && err.message) || err), false);
      });
    });
  }
})();
