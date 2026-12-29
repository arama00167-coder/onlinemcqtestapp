/* Online MCQ Test — Stage 2 quiz player (play.html).
   Modes: ?quiz=<uuid> normal · ?daily=1&level=<uuid>&count=10 daily ·
          ?attempt=<uuid> read-only review of a previous attempt.
   Answers are never sent to the browser before submit: questions come from
   get_quiz_questions / get_daily_quiz and scoring happens in submit RPCs. */
(function () {
  "use strict";
  var root = document.getElementById("playRoot");
  if (!root) return;

  var API = window.API || null;
  /* theme + mobile menu (this standalone page loads no app.js) */
  (function () {
    var btn = document.getElementById("themeBtn");
    function paint() { if (btn) btn.textContent = document.documentElement.dataset.theme === "dark" ? "☀️" : "🌙"; }
    paint();
    if (btn) btn.addEventListener("click", function () {
      var next = document.documentElement.dataset.theme === "dark" ? "light" : "dark";
      document.documentElement.dataset.theme = next;
      try { localStorage.setItem("omt_theme", next); } catch (e) {}
      paint();
    });
    var burger = document.getElementById("burger"), menu = document.getElementById("menu");
    if (burger && menu) burger.addEventListener("click", function () {
      burger.setAttribute("aria-expanded", menu.classList.toggle("open"));
    });
    var y = document.getElementById("year"); if (y) y.textContent = new Date().getFullYear();
  })();
  function esc(s) {
    if (API && API.esc) return API.esc(s == null ? "" : String(s));
    return String(s == null ? "" : s).replace(/[&<>"']/g, function (c) {
      return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c];
    });
  }
  function configured() { return !!(API && API.configured); }
  function whenReady(cb) {
    if (API && API.ready) API.ready().then(function () { cb(); }, function () { cb(); });
    else cb();
  }
  function noticeHtml() {
    if (API && API.noticeHtml) return API.noticeHtml();
    return '<div class="note omt-notice">ℹ️ <strong>Backend setup pending:</strong> ' +
      "the quiz system is being connected. No quiz can be played yet — please check back soon.</div>";
  }

  var params = new URLSearchParams(location.search);
  var quizId = params.get("quiz");
  var attemptId = params.get("attempt");
  var isDaily = params.get("daily") === "1";
  var dailyLevel = params.get("level");
  var dailyCount = Math.max(1, Math.min(50, parseInt(params.get("count"), 10) || 10));

  var profile = null;
  var quiz = null;            // {title, description, duration_minutes, passing_marks, difficulty}
  var questions = [];
  var answers = {};           // question_id -> answer object (contract format)
  var marked = {};            // question_id -> true
  var current = 0;
  var totalSeconds = 0;
  var remaining = 0;
  var timerId = null;
  var draftTimer = null;
  var submitting = false;
  var finished = false;
  var resumed = false;
  var favQuestionIds = {};   // question_id -> true (from API, result review)

  /* ---------------- small helpers ---------------- */
  function fmtTime(sec) {
    sec = Math.max(0, Math.round(sec));
    var h = Math.floor(sec / 3600), m = Math.floor((sec % 3600) / 60), s = sec % 60;
    var mm = (h ? String(m).padStart(2, "0") : String(m));
    return (h ? h + ":" : "") + mm + ":" + String(s).padStart(2, "0");
  }
  function fmtDuration(sec) {
    sec = Math.max(0, Math.round(sec || 0));
    if (sec < 60) return sec + " sec";
    var m = Math.floor(sec / 60), s = sec % 60;
    return m + " min" + (s ? " " + s + " sec" : "");
  }
  function typeLabel(t) {
    return { mcq: "Multiple choice", true_false: "True / False", fill_blank: "Fill in the blank",
      matching: "Matching", one_word: "One word answer", picture: "Picture question" }[t] || t || "Question";
  }
  function safeImageUrl(v) {
    var s = String(v || "");
    return (/^https?:\/\//i.test(s) || /^data:image\//i.test(s) || /^\/(?!\/)/.test(s)) ? s : "";
  }
  function diffBadge(d) {
    if (!d) return "";
    var cls = { Beginner: "b-beginner", Easy: "b-easy", Medium: "b-medium", Advanced: "b-advanced", Expert: "b-expert" }[d] || "b-soon";
    return '<span class="badge ' + cls + '">' + esc(d) + "</span>";
  }
  function setHero(title, sub) {
    var t = document.getElementById("playTitle"), s = document.getElementById("playSub"),
        c = document.getElementById("playCrumb");
    if (t && title) t.textContent = title;
    if (s && sub) s.textContent = sub;
    if (c && title) c.textContent = title;
    if (title) document.title = title + " — Online MCQ Test";
  }
  function showError(message, retry) {
    stopTimer();
    root.innerHTML = '<div class="card"><div class="omt-error" role="alert">⚠️ ' + esc(message) + "</div>" +
      '<div class="omt-actions">' +
      (retry ? '<button type="button" class="btn btn-pri" id="playRetry">Try again</button>' : "") +
      '<a class="btn btn-ghost" href="/practice-tests">Back to Practice Tests</a>' +
      '<a class="btn btn-ghost" href="/dashboard">Dashboard</a></div></div>';
    var b = document.getElementById("playRetry");
    if (b) b.addEventListener("click", function () { location.reload(); });
  }
  function showLoginPrompt() {
    try { sessionStorage.setItem("omt_return", location.pathname.split("/").pop() + location.search); } catch (e) {}
    root.innerHTML = '<div class="card empty"><div class="big">🔐</div>' +
      "<strong>Please log in to take this quiz.</strong><br>" +
      "Your attempts, points and progress are saved to your student account.<br><br>" +
      '<a class="btn btn-pri" href="/login">Login</a> ' +
      '<a class="btn btn-ghost" href="/register">Register Free</a></div>';
  }
  function isAnswered(q) {
    var a = answers[q.id];
    if (!a) return false;
    if (q.type === "matching") {
      var left = (q.options && q.options.left) || [];
      return Array.isArray(a.pairs) && left.length > 0 && a.pairs.length >= left.length;
    }
    if (q.type === "fill_blank" || q.type === "one_word") return !!(a.text && String(a.text).trim());
    if (q.type === "true_false") return typeof a.value === "boolean";
    return typeof a.index === "number";
  }
  function counts() {
    var answered = 0, mk = 0;
    questions.forEach(function (q) {
      if (isAnswered(q)) answered++;
      if (marked[q.id]) mk++;
    });
    return { answered: answered, unattempted: questions.length - answered, marked: mk, total: questions.length };
  }

  /* ---------------- draft (normal quizzes only) ---------------- */
  function saveDraftSoon() {
    if (isDaily || attemptId || !quizId || finished) return;
    clearTimeout(draftTimer);
    draftTimer = setTimeout(saveDraft, 800);
  }
  function saveDraft() {
    if (isDaily || attemptId || !quizId || finished || !profile || !configured()) return;
    API.saveDraft(quizId, {
      answers: answers,
      current_index: current,
      marked: Object.keys(marked).filter(function (k) { return marked[k]; }),
      remaining_seconds: remaining
    }).then(function () {}, function () {});
  }
  function clearDraft() {
    if (!quizId || !configured()) return Promise.resolve();
    return API.saveDraft(quizId, { answers: {}, current_index: 0, marked: [], remaining_seconds: totalSeconds })
      .then(function () {}, function () {});
  }

  /* ---------------- player rendering ---------------- */
  function renderPlayer() {
    var c = counts();
    root.innerHTML =
      (resumed
        ? '<div class="resume-banner" role="status"><span>▶️ <strong>Continue unfinished quiz:</strong> ' +
          "your saved answers, marked questions and remaining time were restored.</span>" +
          '<button type="button" class="btn btn-ghost btn-sm" id="restartFresh">Restart fresh</button></div>'
        : "") +
      '<div class="play-topbar">' +
        '<div class="play-timer" id="playTimer" role="timer" aria-label="Time remaining">⏱️ <span id="timerText">' + fmtTime(remaining) + "</span></div>" +
        '<div class="play-count" id="playCount">' + c.answered + " of " + c.total + " answered</div>" +
        '<button type="button" class="btn btn-pri btn-sm" id="submitTop">Submit Test</button>' +
      "</div>" +
      '<div class="progress-track" role="progressbar" aria-label="Questions answered" aria-valuemin="0" aria-valuemax="' + c.total + '" aria-valuenow="' + c.answered + '" id="progressTrack">' +
        '<div class="progress-fill" id="progressFill" style="width:' + (c.total ? (c.answered / c.total) * 100 : 0) + '%"></div></div>' +
      '<div class="play-layout"><div class="play-main">' +
        '<div id="questionArea"></div>' +
        '<div class="play-nav">' +
          '<button type="button" class="btn btn-ghost" id="prevBtn">← Previous</button>' +
          '<button type="button" class="btn btn-ghost btn-mark" id="markBtn" aria-pressed="false">⭐ Mark for Review</button>' +
          '<span class="spacer"></span>' +
          '<button type="button" class="btn btn-ghost" id="nextBtn">Next →</button>' +
          '<button type="button" class="btn btn-pri" id="submitBtn">Submit Test</button>' +
        "</div>" +
      "</div>" +
      '<aside class="card qnav-card" aria-label="Question navigation"><h3>Questions</h3>' +
        '<div class="qnav-legend"><span class="lg-answered"><i></i>Answered</span>' +
        '<span class="lg-marked"><i></i>Marked ★</span><span><i></i>Not answered</span></div>' +
        '<div class="qnav-grid" id="qnavGrid"></div>' +
        '<p class="omt-muted" style="margin:14px 0 0;font-size:.9rem">Tap a number to jump to that question. You can change any answer before submitting.</p>' +
      "</aside></div>" +
      '<div id="modalArea"></div>';

    document.getElementById("prevBtn").addEventListener("click", function () { goTo(current - 1); });
    document.getElementById("nextBtn").addEventListener("click", function () { goTo(current + 1); });
    document.getElementById("markBtn").addEventListener("click", toggleMark);
    document.getElementById("submitBtn").addEventListener("click", openConfirm);
    document.getElementById("submitTop").addEventListener("click", openConfirm);
    var rf = document.getElementById("restartFresh");
    if (rf) rf.addEventListener("click", function () {
      clearDraft().then(function () {
        answers = {}; marked = {}; current = 0; remaining = totalSeconds; resumed = false;
        renderPlayer(); renderQuestion(); startTimer();
      });
    });
    renderQnav();
    renderQuestion();
  }

  function renderQnav() {
    var grid = document.getElementById("qnavGrid");
    if (!grid) return;
    grid.innerHTML = questions.map(function (q, i) {
      var cls = "qnav-btn" + (isAnswered(q) ? " answered" : "") + (marked[q.id] ? " marked" : "") +
        (i === current ? " current" : "");
      var label = "Question " + (i + 1) + (isAnswered(q) ? ", answered" : ", not answered") +
        (marked[q.id] ? ", marked for review" : "");
      return '<button type="button" class="' + cls + '" data-qindex="' + i + '" aria-label="' + esc(label) + '"' +
        (i === current ? ' aria-current="true"' : "") + ">" + (i + 1) + "</button>";
    }).join("");
    Array.prototype.forEach.call(grid.querySelectorAll("[data-qindex]"), function (b) {
      b.addEventListener("click", function () { goTo(parseInt(b.dataset.qindex, 10)); });
    });
    var c = counts();
    var pc = document.getElementById("playCount");
    if (pc) pc.textContent = c.answered + " of " + c.total + " answered";
    var fill = document.getElementById("progressFill"), track = document.getElementById("progressTrack");
    if (fill) fill.style.width = (c.total ? (c.answered / c.total) * 100 : 0) + "%";
    if (track) track.setAttribute("aria-valuenow", c.answered);
  }

  function goTo(i) {
    if (i < 0 || i >= questions.length) return;
    current = i;
    renderQuestion();
    renderQnav();
    saveDraftSoon();
    var area = document.getElementById("questionArea");
    if (area) area.scrollIntoView({ behavior: "smooth", block: "start" });
  }
  function toggleMark() {
    var q = questions[current];
    if (!q) return;
    marked[q.id] = !marked[q.id];
    if (!marked[q.id]) delete marked[q.id];
    paintMarkBtn();
    renderQnav();
    saveDraftSoon();
  }
  function paintMarkBtn() {
    var b = document.getElementById("markBtn"), q = questions[current];
    if (!b || !q) return;
    var on = !!marked[q.id];
    b.setAttribute("aria-pressed", on ? "true" : "false");
    b.textContent = on ? "★ Marked for Review" : "⭐ Mark for Review";
  }

  function renderQuestion() {
    var area = document.getElementById("questionArea");
    var q = questions[current];
    if (!area || !q) return;
    var a = answers[q.id] || {};
    var body = "";

    if (q.type === "mcq" || q.type === "picture") {
      var opts = Array.isArray(q.options) ? q.options : [];
      body = '<div class="opt-list" role="radiogroup" aria-label="Answer options">' + opts.map(function (opt, i) {
        var sel = a.index === i;
        return '<button type="button" class="opt-btn' + (sel ? " selected" : "") + '" role="radio" aria-checked="' + sel +
          '" data-opt="' + i + '"><span class="opt-key">' + "ABCDEFGH".charAt(i) + "</span><span>" + esc(opt) + "</span></button>";
      }).join("") + "</div>";
    } else if (q.type === "true_false") {
      body = '<div class="opt-list tf-list" role="radiogroup" aria-label="True or false">' +
        [true, false].map(function (v) {
          var sel = a.value === v;
          return '<button type="button" class="opt-btn' + (sel ? " selected" : "") + '" role="radio" aria-checked="' + sel +
            '" data-tf="' + v + '"><span class="opt-key">' + (v ? "✓" : "✗") + "</span><span>" + (v ? "True" : "False") + "</span></button>";
        }).join("") + "</div>";
    } else if (q.type === "fill_blank" || q.type === "one_word") {
      body = '<label for="textAnswer" style="display:block;font-weight:700;margin-bottom:8px">Your answer</label>' +
        '<input class="q-input" id="textAnswer" type="text" autocomplete="off" placeholder="' +
        (q.type === "one_word" ? "Type one word…" : "Type your answer…") + '" value="' + esc(a.text || "") + '">';
    } else if (q.type === "matching") {
      var left = (q.options && q.options.left) || [], right = (q.options && q.options.right) || [];
      var pairMap = {};
      (a.pairs || []).forEach(function (p) { if (Array.isArray(p)) pairMap[p[0]] = p[1]; });
      body = '<p class="omt-muted" style="margin-top:0">Match each item on the left with the correct item on the right.</p>' +
        left.map(function (item, li) {
          var sel = pairMap[li];
          return '<div class="match-row"><div class="match-left">' + (li + 1) + ". " + esc(item) + "</div>" +
            '<select data-match="' + li + '" aria-label="Match for ' + esc(item) + '">' +
            '<option value="">— Choose match —</option>' +
            right.map(function (r, ri) {
              return '<option value="' + ri + '"' + (sel === ri ? " selected" : "") + ">" + esc(r) + "</option>";
            }).join("") + "</select></div>";
        }).join("");
    } else {
      body = '<p class="omt-muted">This question type (' + esc(q.type) + ") cannot be displayed here.</p>";
    }

    area.innerHTML = '<article class="card q-card">' +
      '<div class="q-meta"><span class="badge b-soon">Question ' + (current + 1) + " of " + questions.length + "</span>" +
      '<span class="badge b-soon">' + esc(typeLabel(q.type)) + "</span>" + diffBadge(q.difficulty) +
      (q.marks != null ? '<span class="badge b-soon">' + esc(q.marks) + " mark" + (Number(q.marks) === 1 ? "" : "s") + "</span>" : "") +
      (marked[q.id] ? '<span class="badge b-medium">★ Marked for review</span>' : "") + "</div>" +
      '<h2 class="q-stem">' + esc(q.stem) + "</h2>" +
      (safeImageUrl(q.image_url) ? '<img class="q-image" src="' + esc(safeImageUrl(q.image_url)) + '" alt="Question image" loading="lazy">' : "") +
      body + "</article>";

    Array.prototype.forEach.call(area.querySelectorAll("[data-opt]"), function (b) {
      b.addEventListener("click", function () {
        answers[q.id] = { index: parseInt(b.dataset.opt, 10) };
        renderQuestion(); renderQnav(); saveDraftSoon();
      });
    });
    Array.prototype.forEach.call(area.querySelectorAll("[data-tf]"), function (b) {
      b.addEventListener("click", function () {
        answers[q.id] = { value: b.dataset.tf === "true" };
        renderQuestion(); renderQnav(); saveDraftSoon();
      });
    });
    var input = document.getElementById("textAnswer");
    if (input) input.addEventListener("input", function () {
      if (input.value.trim()) answers[q.id] = { text: input.value };
      else delete answers[q.id];
      renderQnav(); saveDraftSoon();
    });
    Array.prototype.forEach.call(area.querySelectorAll("[data-match]"), function (sel) {
      sel.addEventListener("change", function () {
        var pairs = [];
        Array.prototype.forEach.call(area.querySelectorAll("[data-match]"), function (s) {
          if (s.value !== "") pairs.push([parseInt(s.dataset.match, 10), parseInt(s.value, 10)]);
        });
        if (pairs.length) answers[q.id] = { pairs: pairs }; else delete answers[q.id];
        renderQnav(); saveDraftSoon();
      });
    });

    var prev = document.getElementById("prevBtn"), next = document.getElementById("nextBtn");
    if (prev) prev.disabled = current === 0;
    if (next) next.disabled = current === questions.length - 1;
    paintMarkBtn();
  }

  /* ---------------- timer ---------------- */
  function paintTimer() {
    var t = document.getElementById("timerText"), wrap = document.getElementById("playTimer");
    if (t) t.textContent = fmtTime(remaining);
    if (wrap) wrap.classList.toggle("low", remaining <= 60 && !finished);
  }
  function startTimer() {
    stopTimer();
    paintTimer();
    var ticks = 0;
    timerId = setInterval(function () {
      if (finished || submitting) return;
      remaining = Math.max(0, remaining - 1);
      paintTimer();
      ticks++;
      if (ticks % 15 === 0) saveDraft(); // keep remaining time fresh in the draft
      if (remaining <= 0) {
        stopTimer();
        submit(true);
      }
    }, 1000);
  }
  function stopTimer() { if (timerId) { clearInterval(timerId); timerId = null; } }

  window.addEventListener("beforeunload", function (e) {
    if (!finished && questions.length && !attemptId) {
      saveDraft();
      e.preventDefault();
      e.returnValue = "";
    }
  });

  /* ---------------- submit + result ---------------- */
  function openConfirm() {
    if (submitting || finished) return;
    var c = counts();
    var area = document.getElementById("modalArea");
    if (!area) return;
    area.innerHTML = '<div class="modal-backdrop" id="modalBackdrop">' +
      '<div class="modal-box" role="dialog" aria-modal="true" aria-labelledby="confirmTitle">' +
      '<h2 id="confirmTitle">Submit this test?</h2>' +
      '<p class="omt-muted">Once submitted, your answers are scored and cannot be changed.</p>' +
      '<div class="modal-counts">' +
        "<div><b>" + c.answered + "</b><span>Answered</span></div>" +
        "<div><b>" + c.unattempted + "</b><span>Unattempted</span></div>" +
        "<div><b>" + c.marked + "</b><span>Marked ★</span></div>" +
      "</div>" +
      (c.unattempted ? '<p class="omt-error">⚠️ ' + c.unattempted + " question" + (c.unattempted === 1 ? " is" : "s are") +
        " still unattempted. Unattempted questions score 0.</p>" : "") +
      '<div class="omt-actions">' +
        '<button type="button" class="btn btn-pri" id="confirmSubmit">Yes, Submit Test</button>' +
        '<button type="button" class="btn btn-ghost" id="cancelSubmit">Keep Answering</button>' +
      "</div></div></div>";
    var close = function () { area.innerHTML = ""; };
    document.getElementById("cancelSubmit").addEventListener("click", close);
    document.getElementById("modalBackdrop").addEventListener("click", function (e) {
      if (e.target.id === "modalBackdrop") close();
    });
    document.getElementById("confirmSubmit").addEventListener("click", function () { close(); submit(false); });
    document.getElementById("confirmSubmit").focus();
  }

  function submit(auto) {
    if (submitting || finished) return;
    submitting = true;
    stopTimer();
    ["submitBtn", "submitTop"].forEach(function (id) {
      var b = document.getElementById(id);
      if (b) { b.disabled = true; b.textContent = auto ? "Time up — submitting…" : "Submitting…"; }
    });
    var timeTaken = Math.max(0, totalSeconds - remaining);
    var call = isDaily
      ? API.submitDailyAttempt({ answers: answers, time_taken_seconds: timeTaken, level_id: dailyLevel || null, count: dailyCount })
      : API.submitAttempt(quizId, answers, timeTaken);
    call.then(function (data) {
      submitting = false;
      finished = true;
      renderResult(data || {}, false);
      window.scrollTo({ top: 0, behavior: "smooth" });
    }, function (err) {
      submitting = false;
      renderPlayer(); startTimer();
      var area = document.getElementById("questionArea");
      if (area) area.insertAdjacentHTML("beforebegin",
        '<div class="omt-error" role="alert">⚠️ Could not submit: ' + esc((err && err.message) || err) +
        ". Your answers are still here — please try submitting again.</div>");
    });
  }

  /* Format any answer object (student or correct) as readable text. */
  function answerText(q, ans) {
    if (ans == null) return "Not attempted";
    if (typeof ans === "string" || typeof ans === "number" || typeof ans === "boolean") {
      if (q.type === "true_false" && typeof ans === "boolean") return ans ? "True" : "False";
      return String(ans);
    }
    var opts = Array.isArray(q.options) ? q.options : [];
    if (typeof ans.index === "number") {
      var letter = "ABCDEFGH".charAt(ans.index);
      return letter + (opts[ans.index] != null ? ". " + opts[ans.index] : "");
    }
    if (typeof ans.value === "boolean") return ans.value ? "True" : "False";
    if (ans.text != null && String(ans.text).trim() !== "") return String(ans.text);
    if (Array.isArray(ans.pairs)) {
      var left = (q.options && q.options.left) || [], right = (q.options && q.options.right) || [];
      if (!ans.pairs.length) return "Not attempted";
      return ans.pairs.map(function (p) {
        return (left[p[0]] != null ? left[p[0]] : "Item " + (p[0] + 1)) + " → " +
               (right[p[1]] != null ? right[p[1]] : "Item " + (p[1] + 1));
      }).join("; ");
    }
    return "Not attempted";
  }
  function isAttemptedAns(ans) {
    if (ans == null) return false;
    if (typeof ans === "object") {
      if (typeof ans.index === "number" || typeof ans.value === "boolean") return true;
      if (ans.text != null && String(ans.text).trim() !== "") return true;
      if (Array.isArray(ans.pairs)) return ans.pairs.length > 0;
      return false;
    }
    return String(ans).trim() !== "";
  }

  function reviewHtml(review) {
    if (!review || !review.length) {
      return '<div class="card empty"><div class="big">📭</div><strong>No question review is available for this attempt.</strong></div>';
    }
    return review.map(function (r, i) {
      var right = !!r.is_correct;
      var optsHtml = "";
      if ((r.type === "mcq" || r.type === "picture") && Array.isArray(r.options)) {
        var correctIdx = r.correct_answer && typeof r.correct_answer.index === "number" ? r.correct_answer.index : -1;
        var yoursIdx = r.student_answer && typeof r.student_answer.index === "number" ? r.student_answer.index : -1;
        optsHtml = r.options.map(function (opt, oi) {
          var cls = "review-opt", tag = "";
          if (oi === correctIdx) { cls += " correct"; tag = " ✓ Correct answer"; }
          else if (oi === yoursIdx) { cls += " yours-wrong"; tag = " ✗ Your answer"; }
          return '<div class="' + cls + '"><span><strong>' + "ABCDEFGH".charAt(oi) + ".</strong> " +
            esc(opt) + esc(tag) + "</span></div>";
        }).join("");
      }
      return '<article class="card review-item ' + (right ? "right" : "wrong") + '">' +
        '<div class="q-meta"><span class="badge b-soon">Question ' + (i + 1) + "</span>" +
        '<span class="badge b-soon">' + esc(typeLabel(r.type)) + "</span>" +
        '<span class="badge ' + (right ? "omt-badge-pass" : "omt-badge-fail") + '">' +
          (right ? "✓ Correct" : (isAttemptedAns(r.student_answer) ? "✗ Incorrect" : "— Unattempted")) + "</span>" +
        (r.marks != null ? '<span class="badge b-soon">' + esc(r.marks_awarded != null ? r.marks_awarded : (right ? r.marks : 0)) +
          " / " + esc(r.marks) + " marks</span>" : "") + "</div>" +
        '<h3 class="q-stem">' + esc(r.stem) + "</h3>" +
        (safeImageUrl(r.image_url) ? '<img class="q-image" src="' + esc(safeImageUrl(r.image_url)) + '" alt="Question image" loading="lazy">' : "") +
        optsHtml +
        '<p class="review-line"><span class="lbl">Your answer:</span> ' + esc(answerText(r, r.student_answer)) + "</p>" +
        '<p class="review-line"><span class="lbl">Correct answer:</span> ' + esc(answerText(r, r.correct_answer)) + "</p>" +
        (r.explanation ? '<div class="explain"><strong>Explanation:</strong> ' + esc(r.explanation) + "</div>" : "") +
        (r.question_id
          ? '<div class="review-actions no-print">' +
            '<button type="button" class="btn btn-ghost btn-sm" data-fav-question="' + i +
              '" aria-pressed="' + !!favQuestionIds[r.question_id] + '" aria-label="' +
              (favQuestionIds[r.question_id] ? "Remove question " : "Save question ") + (i + 1) +
              (favQuestionIds[r.question_id] ? " from favourite questions" : " as a favourite question") + '">' +
              (favQuestionIds[r.question_id] ? "♥ Favourite question" : "♡ Favourite question") + "</button>" +
            '<button type="button" class="btn btn-ghost btn-sm" data-report-question="' + i +
              '" aria-expanded="false" aria-controls="reportForm-' + i + '" aria-label="Report question ' +
              (i + 1) + ' as incorrect">🚩 Report incorrect question</button>' +
            "</div>" +
            '<div class="report-form no-print" id="reportForm-' + i + '" hidden>' +
              '<label for="reportReason-' + i + '">What is wrong with this question?</label>' +
              '<select id="reportReason-' + i + '">' +
                '<option value="">— Choose a reason —</option>' +
                '<option value="wrong_answer">The correct answer is wrong</option>' +
                '<option value="wrong_explanation">The explanation is wrong</option>' +
                '<option value="typo">Spelling / typing mistake</option>' +
                '<option value="unclear">Question or options are unclear</option>' +
                '<option value="outdated">Information is outdated</option>' +
                '<option value="other">Something else</option>' +
              "</select>" +
              '<label for="reportDetails-' + i + '">Details (optional)</label>' +
              '<textarea id="reportDetails-' + i + '" rows="3" maxlength="1000" ' +
                'placeholder="Tell us what should be corrected…"></textarea>' +
              '<div class="omt-actions" style="margin-top:10px">' +
                '<button type="button" class="btn btn-pri btn-sm" data-report-submit="' + i + '">Send report</button>' +
                '<button type="button" class="btn btn-ghost btn-sm" data-report-cancel="' + i + '">Cancel</button>' +
              "</div>" +
              '<p class="msg" data-report-msg="' + i + '" aria-live="polite"></p>' +
            "</div>"
          : "") +
        "</article>";
    }).join("");
  }

  function renderResult(res, isReviewMode) {
    var pct = res.percentage != null ? Math.round(Number(res.percentage) * 10) / 10 : 0;
    var passed = !!res.passed;
    setHero(res.quiz_title || (quiz && quiz.title) || "Quiz Result",
      isReviewMode ? "Review of your previous attempt — correct answers and explanations are shown below."
                   : "Your result is ready. Review every question with the correct answer and explanation below.");
    var stat = function (label, value, sub) {
      return '<div class="card stat"><span>' + esc(label) + "</span><b>" + esc(value) + "</b>" +
        (sub ? "<span>" + esc(sub) + "</span>" : "") + "</div>";
    };
    var studentName = (profile && (profile.full_name || profile.email)) || "";
    var resultDate = new Date().toLocaleDateString(undefined,
      { day: "numeric", month: "long", year: "numeric" });
    root.innerHTML =
      '<div class="print-only print-head">' +
        "<h1>Online MCQ Test</h1>" +
        "<p><strong>Quiz:</strong> " + esc(res.quiz_title || (quiz && quiz.title) || "Quiz Result") + "</p>" +
        (studentName ? "<p><strong>Student:</strong> " + esc(studentName) + "</p>" : "") +
        "<p><strong>Date:</strong> " + esc(resultDate) + "</p>" +
      "</div>" +
      '<div class="card result-hero">' +
        '<span class="badge ' + (passed ? "omt-badge-pass" : "omt-badge-fail") + '" style="font-size:.95rem;padding:7px 18px">' +
          (passed ? "🎉 PASS" : "❌ FAIL") + "</span>" +
        '<div class="pct">' + esc(pct) + "%</div>" +
        "<p>" + esc(res.obtained_marks != null ? res.obtained_marks : 0) + " of " +
          esc(res.total_marks != null ? res.total_marks : 0) + " marks" +
          (res.passing_marks != null ? " · Passing marks: " + esc(res.passing_marks) : "") + "</p>" +
      "</div>" +
      '<div class="result-grid">' +
        stat("❓ Total questions", res.total_questions != null ? res.total_questions : 0) +
        stat("✅ Correct", res.correct_count != null ? res.correct_count : 0) +
        stat("✗ Incorrect", res.incorrect_count != null ? res.incorrect_count : 0) +
        stat("— Unattempted", res.unattempted_count != null ? res.unattempted_count : 0) +
        stat("🏅 Marks", (res.obtained_marks != null ? res.obtained_marks : 0) + " / " + (res.total_marks != null ? res.total_marks : 0)) +
        stat("⏱️ Time taken", fmtDuration(res.time_taken_seconds)) +
        stat("⭐ Points earned", res.points != null ? res.points : 0) +
      "</div>" +
      '<div class="omt-actions no-print" style="margin:0 0 8px">' +
        (!isReviewMode || quizId
          ? '<button type="button" class="btn btn-pri" id="retakeBtn">↻ Retake Quiz</button>' : "") +
        '<button type="button" class="btn btn-ghost" id="printResultBtn" ' +
          'aria-label="Download or print this result as a PDF">🖨️ Download / Print Result (PDF)</button>' +
        '<a class="btn btn-ghost" href="/practice-tests">Back to Practice Tests</a>' +
        '<a class="btn btn-ghost" href="/dashboard">My Dashboard</a>' +
        '<a class="btn btn-ghost" href="/leaderboard">Leaderboard</a>' +
      "</div>" +
      '<p class="omt-muted no-print" style="margin:0 0 28px">The print button opens your ' +
        "browser's print dialog — choose “Save as PDF” there to download this result sheet.</p>" +
      '<h2 style="margin-bottom:18px">📝 Answer review</h2>' +
      reviewHtml(res.review);
    var printBtn = document.getElementById("printResultBtn");
    if (printBtn) printBtn.addEventListener("click", function () { window.print(); });
    wireReviewActions(res.review);
    var rb = document.getElementById("retakeBtn");
    if (rb) rb.addEventListener("click", function () {
      if (isDaily) location.href = "/play?daily=1" +
        (dailyLevel ? "&level=" + encodeURIComponent(dailyLevel) : "") + "&count=" + dailyCount;
      else if (quizId) location.href = "/play?quiz=" + encodeURIComponent(quizId);
      else if (res.quiz_id) location.href = "/play?quiz=" + encodeURIComponent(res.quiz_id);
      else location.reload();
    });
  }

  /* Favourite-question toggles + report-incorrect forms on the review. */
  function wireReviewActions(review) {
    review = review || [];
    function paintFav(btn, item, index) {
      var on = !!favQuestionIds[item.question_id];
      btn.setAttribute("aria-pressed", on ? "true" : "false");
      btn.setAttribute("aria-label", (on ? "Remove question " : "Save question ") + (index + 1) +
        (on ? " from favourite questions" : " as a favourite question"));
      btn.textContent = on ? "♥ Favourite question" : "♡ Favourite question";
      btn.classList.toggle("on", on);
    }
    Array.prototype.forEach.call(root.querySelectorAll("[data-fav-question]"), function (btn) {
      var index = Number(btn.dataset.favQuestion);
      var item = review[index];
      if (!item || !item.question_id) return;
      paintFav(btn, item, index);
      btn.addEventListener("click", function () {
        var wasOn = !!favQuestionIds[item.question_id];
        btn.disabled = true;
        (wasOn ? API.unfavouriteQuestion(item.question_id)
               : API.favouriteQuestion(item.question_id)).then(function () {
          btn.disabled = false;
          if (wasOn) delete favQuestionIds[item.question_id];
          else favQuestionIds[item.question_id] = true;
          paintFav(btn, item, index);
        }, function (err) {
          btn.disabled = false;
          btn.title = "Could not save: " + ((err && err.message) || err);
          btn.textContent = "⚠️ Could not save — tap to retry";
        });
      });
    });
    /* Load the student's real favourite questions, then repaint. */
    if (API.listFavouriteQuestions && review.some(function (r) { return r.question_id; })) {
      API.listFavouriteQuestions().then(function (rows) {
        (Array.isArray(rows) ? rows : []).forEach(function (row) {
          var id = row && (row.question_id || row.id);
          if (id) favQuestionIds[id] = true;
        });
        Array.prototype.forEach.call(root.querySelectorAll("[data-fav-question]"), function (btn) {
          var index = Number(btn.dataset.favQuestion);
          if (review[index]) paintFav(btn, review[index], index);
        });
      }, function () { /* endpoint pending: toggles still report honestly on tap */ });
    }
    Array.prototype.forEach.call(root.querySelectorAll("[data-report-question]"), function (btn) {
      var index = Number(btn.dataset.reportQuestion);
      var form = document.getElementById("reportForm-" + index);
      if (!form) return;
      btn.addEventListener("click", function () {
        var open = form.hidden;
        form.hidden = !open;
        btn.setAttribute("aria-expanded", open ? "true" : "false");
        if (open) {
          var sel = document.getElementById("reportReason-" + index);
          if (sel) sel.focus();
        }
      });
    });
    Array.prototype.forEach.call(root.querySelectorAll("[data-report-cancel]"), function (btn) {
      btn.addEventListener("click", function () {
        var index = Number(btn.dataset.reportCancel);
        var form = document.getElementById("reportForm-" + index);
        if (form) form.hidden = true;
        var toggle = root.querySelector('[data-report-question="' + index + '"]');
        if (toggle) { toggle.setAttribute("aria-expanded", "false"); toggle.focus(); }
      });
    });
    Array.prototype.forEach.call(root.querySelectorAll("[data-report-submit]"), function (btn) {
      var index = Number(btn.dataset.reportSubmit);
      var item = review[index];
      btn.addEventListener("click", function () {
        var reasonEl = document.getElementById("reportReason-" + index);
        var detailsEl = document.getElementById("reportDetails-" + index);
        var msg = root.querySelector('[data-report-msg="' + index + '"]');
        function setMsg(text, ok) {
          if (msg) { msg.textContent = text; msg.className = "msg " + (ok ? "ok" : "err"); }
        }
        if (!item || !item.question_id) return setMsg("This question cannot be reported from here.", false);
        if (!reasonEl || !reasonEl.value) return setMsg("Please choose a reason first.", false);
        btn.disabled = true;
        btn.textContent = "Sending…";
        API.reportQuestion(item.question_id, reasonEl.value,
          detailsEl ? detailsEl.value.trim() : "").then(function (res) {
          btn.textContent = "✓ Report sent";
          setMsg((res && res.message) ||
            "✓ Thank you — your report has been sent to the admin for checking.", true);
          if (reasonEl) reasonEl.disabled = true;
          if (detailsEl) detailsEl.disabled = true;
        }, function (err) {
          btn.disabled = false;
          btn.textContent = "Send report";
          setMsg(API.isPendingError && API.isPendingError(err)
            ? "Backend setup pending — reports will activate once the backend is deployed. Nothing was sent."
            : "Could not send the report: " + ((err && err.message) || err), false);
        });
      });
    });
  }

  /* ---------------- review previous attempt ---------------- */
  function loadAttemptReview() {
    API.getAttempt(attemptId).then(function (data) {
      data = data || {};
      var att = data.attempt || data;
      if (!att || !att.id) return showError("This attempt was not found, or it does not belong to your account.", false);
      quizId = att.quiz_id || quizId;
      var rows = data.answers || att.answers || [];
      var review = rows.map(function (row) {
        var snap = row.question_snapshot || {};
        if (typeof snap === "string") { try { snap = JSON.parse(snap); } catch (e) { snap = {}; } }
        return {
          question_id: row.question_id,
          type: row.type || snap.type || "mcq",
          stem: row.stem || snap.stem || "",
          options: row.options || snap.options || [],
          image_url: row.image_url || snap.image_url || null,
          student_answer: row.student_answer,
          correct_answer: row.correct_answer,
          explanation: row.explanation || snap.explanation || "",
          is_correct: row.is_correct,
          marks_awarded: row.marks_awarded,
          marks: row.marks != null ? row.marks : snap.marks
        };
      });
      var total = att.total_questions != null ? att.total_questions : review.length;
      var correct = att.correct_count != null ? att.correct_count
        : review.filter(function (r) { return r.is_correct; }).length;
      var unattempted = att.unattempted_count != null ? att.unattempted_count
        : review.filter(function (r) { return !isAttemptedAns(r.student_answer); }).length;
      renderResult({
        quiz_id: att.quiz_id,
        quiz_title: att.quiz_title || att.title || "Quiz Result",
        total_questions: total,
        correct_count: correct,
        incorrect_count: att.incorrect_count != null ? att.incorrect_count : Math.max(0, total - correct - unattempted),
        unattempted_count: unattempted,
        obtained_marks: att.obtained_marks,
        total_marks: att.total_marks,
        percentage: att.percentage,
        passed: att.passed,
        passing_marks: att.passing_marks,
        time_taken_seconds: att.time_taken_seconds,
        points: att.points,
        review: review
      }, true);
    }, function (err) {
      showError("Could not load this attempt: " + ((err && err.message) || err), true);
    });
  }

  /* ---------------- load questions ---------------- */
  function beginAttempt(data) {
    quiz = data.quiz || {};
    questions = (data.questions || []).slice().sort(function (a, b) {
      return (a.sort_order || 0) - (b.sort_order || 0);
    });
    if (!questions.length) {
      return showError("This quiz has no published questions yet. Please try another quiz, or check back soon.", false);
    }
    var minutes = Number(quiz.duration_minutes) || (isDaily ? 10 : Math.max(5, questions.length));
    totalSeconds = Math.round(minutes * 60);
    remaining = totalSeconds;
    setHero(quiz.title || (isDaily ? "Daily Quiz" : "Play Quiz"),
      quiz.description || (questions.length + " questions · " + minutes + " minutes" +
        (quiz.passing_marks != null ? " · Passing marks: " + quiz.passing_marks : "")));

    var start = function () { renderPlayer(); startTimer(); };
    if (!isDaily && quizId && profile) {
      API.getDraft(quizId).then(function (draft) {
        if (draft && draft.answers && Object.keys(draft.answers).length) {
          answers = draft.answers || {};
          marked = {};
          (Array.isArray(draft.marked) ? draft.marked : []).forEach(function (id) { marked[id] = true; });
          current = Math.max(0, Math.min(questions.length - 1, draft.current_index || 0));
          if (draft.remaining_seconds != null && draft.remaining_seconds > 0) {
            remaining = Math.min(totalSeconds, draft.remaining_seconds);
          }
          resumed = true;
        }
        start();
      }, start);
    } else {
      start();
    }
  }

  function loadQuestions() {
    var call = isDaily
      ? API.getDailyQuiz(dailyLevel || null, dailyCount)
      : Promise.all([
          API.getQuizQuestions(quizId),
          API.getQuiz ? API.getQuiz(quizId).then(function (q) { return q; }, function () { return null; })
                      : Promise.resolve(null)
        ]).then(function (parts) {
          var qs = parts[0], meta = parts[1];
          if (Array.isArray(qs)) return { quiz: (meta && (meta.quiz || meta)) || {}, questions: qs };
          var data = qs || {};
          if (!data.quiz && meta) data.quiz = meta.quiz || meta;
          return data;
        });
    call.then(function (data) {
      if (Array.isArray(data)) data = { questions: data };
      data = data || {};
      if (isDaily && !data.quiz) {
        data = { quiz: { title: "Daily Quiz" + (data.date ? " — " + data.date : ""),
                         description: "Today's daily challenge. Good luck!",
                         duration_minutes: 10 },
                 questions: data.questions || [] };
      }
      beginAttempt(data);
    }, function (err) {
      showError("Could not load this quiz: " + ((err && err.message) || err), true);
    });
  }

  /* ---------------- boot ---------------- */
  if (!quizId && !attemptId && !isDaily) {
    root.innerHTML = '<div class="card empty"><div class="big">🎯</div>' +
      "<strong>No quiz was selected.</strong><br>Choose a practice test or today's daily quiz to begin.<br><br>" +
      '<a class="btn btn-pri" href="/practice-tests">Browse Practice Tests</a> ' +
      '<a class="btn btn-ghost" href="/daily-quiz">Daily Quiz</a></div>';
    return;
  }
  whenReady(function () {
  if (!configured()) {
    setHero("Play Quiz", "The real quiz system is being connected.");
    root.innerHTML = noticeHtml() +
      '<div class="card empty"><div class="big">🛠️</div>' +
      "<strong>Backend setup pending.</strong><br>" +
      "Quizzes will be playable here once the backend is connected. No demo quiz is shown.<br><br>" +
      '<a class="btn btn-ghost" href="/practice-tests">Back to Practice Tests</a></div>';
    return;
  }
  API.me().then(function (p) {
    profile = p;
    if (!profile) return showLoginPrompt();
    if (attemptId) loadAttemptReview();
    else loadQuestions();
  }, function (err) {
    showError("Could not check your login: " + ((err && err.message) || err), true);
  });
  });
})();
