/* Online MCQ Test — Daily Quiz + Practice Tests + Quiz intro wiring. All data via window.API.
   Guards: each section only runs if its Stage 1 elements exist. If the backend
   is not configured, an honest setup-pending notice is added and the Stage 1
   catalogue/preview content is left intact. */
(function () {
  "use strict";
  var API = window.API || null;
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
    return '<div class="note omt-notice">ℹ️ <strong>Setup pending:</strong> real quizzes will appear here once the backend is connected. No demo questions are shown.</div>';
  }
  function nameOf(row) { return row ? (row.name || row.title || "") : ""; }
  function settle(p) {
    return Promise.resolve(p).then(
      function (v) { return { ok: true, value: v }; },
      function (e) { return { ok: false, error: e }; });
  }
  function diffBadge(d) {
    if (!d) return "";
    var cls = { Beginner: "b-beginner", Easy: "b-easy", Medium: "b-medium", Advanced: "b-advanced", Expert: "b-expert" }[d] || "b-soon";
    return '<span class="badge ' + cls + '">' + esc(d) + "</span>";
  }
  function insertNoticeBefore(el) {
    if (el && !document.querySelector(".omt-notice")) el.insertAdjacentHTML("beforebegin", noticeHtml());
  }
  /* Send the student to login, remembering where to return afterwards. */
  function requireLogin(returnUrl) {
    return API.me().then(function (me) {
      if (me) return me;
      try { sessionStorage.setItem("omt_return", returnUrl); } catch (e) {}
      location.href = "/login";
      return null;
    });
  }

  /* ================= Daily Quiz page ================= */
  var todayEl = document.getElementById("todayDate");
  if (todayEl) {
    todayEl.textContent = new Date().toLocaleDateString(undefined,
      { weekday: "long", day: "numeric", month: "long", year: "numeric" });
    var dailySection = todayEl.closest("section") || document.querySelector("section");
    var dailyWrap = dailySection ? dailySection.querySelector(".wrap") : null;
    whenReady(function () {
      if (!configured()) {
        if (dailyWrap) dailyWrap.insertAdjacentHTML("afterbegin", noticeHtml());
      } else {
        initDaily(dailyWrap);
      }
    });
  }

  function initDaily(wrap) {
    if (!wrap) return;
    var statCards = wrap.querySelectorAll(".card.stat b");
    var levelGrid = wrap.querySelector(".grid.g5");
    var icons = ["🌱", "🏫", "🎓", "🏛️", "🏆"];
    var colours = ["#16A34A", "#2563EB", "#7C3AED", "#B45309", "#DC2626"];

    Promise.all([settle(API.listLevels()), settle(API.me()), settle(API.myAttempts())])
      .then(function (r) {
        var levels = r[0].ok && Array.isArray(r[0].value) ? r[0].value : [];
        var me = r[1].ok ? r[1].value : null;
        var attempts = r[2].ok && Array.isArray(r[2].value) ? r[2].value : [];

        /* streak / completed / best from real daily attempts (honest zeros) */
        var daily = attempts.filter(function (a) {
          return a.mode === "daily" || a.quiz_type === "daily" || a.is_daily;
        });
        var days = {};
        var best = null;
        daily.forEach(function (a) {
          var d = new Date(a.created_at || a.submitted_at || a.date || "");
          if (!isNaN(d)) days[d.toDateString()] = true;
          if (a.percentage != null && (best === null || Number(a.percentage) > best)) best = Number(a.percentage);
        });
        var streak = 0, cursor = new Date();
        if (!days[cursor.toDateString()]) cursor.setDate(cursor.getDate() - 1); // streak can end yesterday
        while (days[cursor.toDateString()]) { streak++; cursor.setDate(cursor.getDate() - 1); }
        if (statCards.length >= 3) {
          statCards[0].textContent = me ? streak + (streak === 1 ? " day" : " days") : "—";
          statCards[1].textContent = me ? daily.length : "—";
          statCards[2].textContent = me && best !== null ? (Math.round(best * 10) / 10) + "%" : "—";
          var subs = wrap.querySelectorAll(".card.stat span:last-child");
          if (!me && subs.length >= 3) {
            subs[0].textContent = "Log in to track your streak";
            subs[1].textContent = "Log in to see your attempts";
            subs[2].textContent = "Your best result will appear here";
          }
        }

        if (!levels.length || !levelGrid) {
          if (!r[0].ok) wrap.insertAdjacentHTML("afterbegin",
            '<div class="omt-error" role="alert">⚠️ Could not load education levels: ' +
            esc((r[0].error && r[0].error.message) || r[0].error) + "</div>");
          return;
        }
        levelGrid.innerHTML = levels.map(function (level, i) {
          var name = nameOf(level);
          var desc = level.description || level.subtitle || "";
          return '<a class="card level-card" href="#" data-daily-level="' + esc(level.id) +
            '" style="--c:' + colours[i % colours.length] + '" aria-label="Start today\'s daily quiz for ' + esc(name) + '">' +
            '<div class="level-ic">' + esc(level.icon || icons[i % icons.length]) + "</div>" +
            "<h3>" + esc(name) + "</h3>" + (desc ? "<p>" + esc(desc) + "</p>" : "") +
            '<span class="more">Start today\'s quiz →</span></a>';
        }).join("");
        Array.prototype.forEach.call(levelGrid.querySelectorAll("[data-daily-level]"), function (card) {
          card.addEventListener("click", function (e) {
            e.preventDefault();
            var url = "/play?daily=1&level=" + encodeURIComponent(card.dataset.dailyLevel) + "&count=10";
            requireLogin(url).then(function (user) { if (user) location.href = url; },
              function () { location.href = "/login"; });
          });
        });
      });
  }

  /* ================= Practice Tests page ================= */
  var practiceGrid = document.getElementById("practiceGrid");
  if (practiceGrid) {
    whenReady(function () {
      if (!configured()) {
        insertNoticeBefore(practiceGrid.closest("section") ? practiceGrid.closest("section").querySelector(".filters") : practiceGrid);
      } else {
        initPractice();
      }
    });
  }

  function initPractice() {
    var pLevel = document.getElementById("pLevel");
    var pCount = document.getElementById("pCount");
    var pEmpty = document.getElementById("pEmpty");
    var filtersBar = practiceGrid.closest("section").querySelector(".filters");
    var state = { levelId: "", difficulty: "All", subjectId: "", curriculumId: "", quizType: "", search: "" };
    var favouriteIds = {};
    var bookmarkIds = {};
    var me = null;
    var loadSeq = 0;
    function practiceStatus(text, isError) {
      var el = document.getElementById("practiceStatus");
      if (!el) {
        el = document.createElement("p");
        el.id = "practiceStatus";
        el.setAttribute("aria-live", "polite");
        practiceGrid.parentNode.insertBefore(el, practiceGrid);
      }
      el.className = isError ? "omt-error" : "msg ok";
      el.textContent = text;
    }

    /* difficulty chips: Beginner / Easy / Medium / Advanced / Expert */
    Array.prototype.forEach.call(filtersBar.querySelectorAll("[data-pdiff]"), function (chip) { chip.remove(); });
    ["All", "Beginner", "Easy", "Medium", "Advanced", "Expert"].forEach(function (d) {
      var b = document.createElement("button");
      b.type = "button";
      b.className = "chip" + (d === "All" ? " on" : "");
      b.dataset.pdiff = d;
      b.textContent = d === "All" ? "All difficulties" : d;
      b.setAttribute("aria-pressed", d === "All" ? "true" : "false");
      b.addEventListener("click", function () {
        state.difficulty = d;
        Array.prototype.forEach.call(filtersBar.querySelectorAll("[data-pdiff]"), function (c) {
          var on = c === b;
          c.classList.toggle("on", on);
          c.setAttribute("aria-pressed", on ? "true" : "false");
        });
        load();
      });
      filtersBar.appendChild(b);
    });

    function addSelect(id, label, allLabel) {
      var sel = document.createElement("select");
      sel.id = id;
      sel.setAttribute("aria-label", label);
      sel.innerHTML = '<option value="">' + esc(allLabel) + "</option>";
      filtersBar.appendChild(sel);
      return sel;
    }
    var pSubject = addSelect("pSubject", "Filter by subject", "All subjects");
    var pCurriculum = addSelect("pCurriculum", "Filter by curriculum or board", "All curricula / boards");
    var pType = addSelect("pQuizType", "Filter by quiz type", "All quiz types");
    var pSearch = document.createElement("input");
    pSearch.type = "search";
    pSearch.className = "omt-search";
    pSearch.placeholder = "Search quizzes…";
    pSearch.setAttribute("aria-label", "Search quizzes");
    filtersBar.appendChild(pSearch);

    function fillSelect(sel, rows) {
      var current = sel.value;
      sel.innerHTML = '<option value="">' + esc(sel.options[0] ? sel.options[0].text : "All") + "</option>" +
        rows.map(function (row) {
          return '<option value="' + esc(row.id) + '">' + esc(nameOf(row)) + "</option>";
        }).join("");
      sel.value = current;
    }

    pLevel.addEventListener("change", function () { state.levelId = pLevel.value; load(); });
    pSubject.addEventListener("change", function () { state.subjectId = pSubject.value; load(); });
    pCurriculum.addEventListener("change", function () { state.curriculumId = pCurriculum.value; load(); });
    pType.addEventListener("change", function () { state.quizType = pType.value; load(); });
    var searchTimer = null;
    pSearch.addEventListener("input", function () {
      clearTimeout(searchTimer);
      searchTimer = setTimeout(function () { state.search = pSearch.value.trim(); load(); }, 350);
    });

    function quizCard(q) {
      var fav = !!favouriteIds[q.id];
      var bookmarked = !!bookmarkIds[q.id];
      var facts = [];
      if (q.total_questions != null) facts.push("❓ " + q.total_questions + " questions");
      if (q.duration_minutes != null) facts.push("⏱️ " + q.duration_minutes + " min");
      if (q.passing_marks != null) facts.push("🎯 Pass: " + q.passing_marks + " marks");
      return '<article class="card hover quiz-card">' +
        '<div class="card-top"><div class="quiz-meta" style="margin-bottom:0">' + diffBadge(q.difficulty) +
        (q.level_name ? '<span class="badge b-soon">' + esc(q.level_name) + "</span>" : "") +
        (q.subject_name ? '<span class="badge b-soon">' + esc(q.subject_name) + "</span>" : "") + "</div>" +
        '<button type="button" class="fav-btn' + (fav ? " on" : "") + '" data-fav="' + esc(q.id) +
        '" aria-pressed="' + fav + '" aria-label="' + (fav ? "Remove from favourites" : "Save to favourites") +
        '" title="' + (fav ? "Remove from favourites" : "Save to favourites") + '">' + (fav ? "♥" : "♡") + "</button>" +
        '<button type="button" class="fav-btn bookmark-btn' + (bookmarked ? " on" : "") + '" data-bookmark="' + esc(q.id) +
        '" aria-pressed="' + bookmarked + '" aria-label="' +
        (bookmarked ? "Remove bookmark from " : "Bookmark ") + esc(q.title || "this quiz") +
        '" title="' + (bookmarked ? "Remove bookmark" : "Bookmark this quiz") + '">🔖</button></div>' +
        "<h3>" + esc(q.title || "Quiz") + "</h3>" +
        (q.description ? "<p>" + esc(q.description) + "</p>" : "") +
        (facts.length ? '<div class="quiz-facts">' + facts.map(function (f) {
          return '<span class="badge b-soon">' + esc(f) + "</span>";
        }).join("") + "</div>" : "") +
        '<div class="foot"><span class="badge b-soon">' + esc(q.quiz_type || "Practice") + "</span>" +
        '<a class="more" href="/quiz?quiz=' + encodeURIComponent(q.id) + '">View Quiz →</a></div></article>';
    }

    function load() {
      var seq = ++loadSeq;
      practiceGrid.innerHTML = '<div class="omt-loading" style="grid-column:1/-1"><div class="omt-spinner" aria-hidden="true"></div>Loading quizzes…</div>';
      if (pEmpty) pEmpty.classList.add("hidden");
      API.listQuizzes({
        level_id: state.levelId || undefined, levelId: state.levelId || undefined,
        curriculum_id: state.curriculumId || undefined, curriculumId: state.curriculumId || undefined,
        subject_id: state.subjectId || undefined, subjectId: state.subjectId || undefined,
        difficulty: state.difficulty === "All" ? undefined : state.difficulty,
        quiz_type: state.quizType || undefined, quizType: state.quizType || undefined,
        search: state.search || undefined
      }).then(function (quizzes) {
        if (seq !== loadSeq) return;
        quizzes = Array.isArray(quizzes) ? quizzes : [];
        if (pCount) pCount.textContent = quizzes.length + " practice test" + (quizzes.length === 1 ? "" : "s") + " found";
        if (!quizzes.length) {
          practiceGrid.innerHTML = "";
          if (pEmpty) {
            pEmpty.innerHTML = '<div class="big">⏱️</div><strong>No published quizzes yet</strong>' +
              (state.search || state.levelId || state.subjectId || state.curriculumId || state.quizType || state.difficulty !== "All"
                ? " match these filters. Try clearing a filter." : ". New quizzes will appear here as soon as they are published.");
            pEmpty.classList.remove("hidden");
          }
          return;
        }
        practiceGrid.innerHTML = quizzes.map(quizCard).join("");
        Array.prototype.forEach.call(practiceGrid.querySelectorAll("[data-fav]"), function (btn) {
          btn.addEventListener("click", function () { toggleFav(btn); });
        });
        Array.prototype.forEach.call(practiceGrid.querySelectorAll("[data-bookmark]"), function (btn) {
          btn.addEventListener("click", function () { toggleBookmark(btn); });
        });
      }, function (err) {
        if (seq !== loadSeq) return;
        practiceGrid.innerHTML = "";
        if (pCount) pCount.textContent = "";
        if (pEmpty) {
          pEmpty.innerHTML = '<div class="big">⚠️</div><strong>Could not load quizzes:</strong> ' + esc((err && err.message) || err);
          pEmpty.classList.remove("hidden");
        }
      });
    }

    function toggleFav(btn) {
      var quizId = btn.dataset.fav;
      var go = function () {
        btn.disabled = true;
        API.toggleFavourite(quizId).then(function (res) {
          btn.disabled = false;
          var on = !!(res && res.favourite);
          if (on) favouriteIds[quizId] = true; else delete favouriteIds[quizId];
          btn.classList.toggle("on", on);
          btn.textContent = on ? "♥" : "♡";
          btn.setAttribute("aria-pressed", on ? "true" : "false");
          btn.setAttribute("aria-label", on ? "Remove from favourites" : "Save to favourites");
        }, function (err) {
          btn.disabled = false;
          btn.title = "Could not save: " + ((err && err.message) || err);
          practiceStatus("⚠️ Could not save favourite: " + ((err && err.message) || err), true);
        });
      };
      if (me) go();
      else requireLogin("/practice-tests").then(function (user) { if (user) { me = user; go(); } },
        function () { location.href = "/login"; });
    }

    function toggleBookmark(btn) {
      var quizId = btn.dataset.bookmark;
      var go = function () {
        var wasOn = !!bookmarkIds[quizId];
        btn.disabled = true;
        var call = wasOn ? API.unbookmarkQuiz(quizId) : API.bookmarkQuiz(quizId);
        call.then(function () {
          btn.disabled = false;
          if (wasOn) delete bookmarkIds[quizId]; else bookmarkIds[quizId] = true;
          btn.classList.toggle("on", !wasOn);
          btn.setAttribute("aria-pressed", !wasOn ? "true" : "false");
          btn.title = !wasOn ? "Remove bookmark" : "Bookmark this quiz";
          practiceStatus(!wasOn
            ? "🔖 Quiz bookmarked — find it in Saved on your dashboard."
            : "Bookmark removed.", false);
        }, function (err) {
          btn.disabled = false;
          practiceStatus("⚠️ Could not update bookmark: " + ((err && err.message) || err), true);
        });
      };
      if (me) go();
      else requireLogin("/practice-tests").then(function (user) { if (user) { me = user; go(); } },
        function () { location.href = "/login"; });
    }

    Promise.all([
      settle(API.listLevels()), settle(API.listSubjects()), settle(API.listCurricula()),
      settle(API.me()), settle(API.listFavourites()), settle(API.listQuizzes({})),
      settle(API.listBookmarks ? API.listBookmarks() : Promise.resolve([]))
    ]).then(function (r) {
      if (r[0].ok && Array.isArray(r[0].value)) {
        pLevel.innerHTML = '<option value="">All levels</option>' + r[0].value.map(function (l) {
          return '<option value="' + esc(l.id) + '">' + esc(nameOf(l)) + "</option>";
        }).join("");
      }
      if (r[1].ok && Array.isArray(r[1].value)) fillSelect(pSubject, r[1].value);
      if (r[2].ok && Array.isArray(r[2].value)) fillSelect(pCurriculum, r[2].value);
      me = r[3].ok ? r[3].value : null;
      if (r[4].ok && Array.isArray(r[4].value)) {
        r[4].value.forEach(function (q) { favouriteIds[q.id || q.quiz_id] = true; });
      }
      if (r[6] && r[6].ok && Array.isArray(r[6].value)) {
        r[6].value.forEach(function (q) { bookmarkIds[q.id || q.quiz_id] = true; });
      }
      /* quiz-type options from the real published quizzes */
      if (r[5].ok && Array.isArray(r[5].value)) {
        var types = [];
        r[5].value.forEach(function (q) {
          if (q.quiz_type && types.indexOf(q.quiz_type) === -1) types.push(q.quiz_type);
        });
        pType.innerHTML = '<option value="">All quiz types</option>' + types.map(function (t) {
          return '<option value="' + esc(t) + '">' + esc(t) + "</option>";
        }).join("");
      }
      load();
    });
  }

  /* ================= Quiz intro page ================= */
  var quizTitle = document.getElementById("quizTitle");
  var quizParam = new URLSearchParams(location.search).get("quiz");
  if (quizTitle && quizParam) {
    var introSection = quizTitle.closest("section") || document.querySelector("section");
    whenReady(function () {
      if (!configured()) {
        var wrapEl = introSection ? introSection.querySelector(".wrap") : null;
        if (wrapEl) wrapEl.insertAdjacentHTML("afterbegin", noticeHtml());
      } else {
        initQuizIntro(quizParam);
      }
    });
  }

  function initQuizIntro(quizId) {
    Promise.all([settle(API.getQuiz(quizId)), settle(API.me()), settle(API.listFavourites()),
                 settle(API.listBookmarks ? API.listBookmarks() : Promise.resolve([]))])
      .then(function (r) {
        if (!r[0].ok || !r[0].value) {
          var sub0 = document.getElementById("quizSub");
          if (sub0) sub0.textContent = "This quiz could not be loaded" +
            (r[0].error ? ": " + ((r[0].error && r[0].error.message) || r[0].error) : ".");
          return;
        }
        var quiz = r[0].value.quiz || r[0].value;
        var me = r[1].ok ? r[1].value : null;
        var isFav = r[2].ok && Array.isArray(r[2].value) &&
          r[2].value.some(function (q) { return String(q.id || q.quiz_id) === String(quizId); });
        var isBookmarked = r[3] && r[3].ok && Array.isArray(r[3].value) &&
          r[3].value.some(function (q) { return String(q.id || q.quiz_id) === String(quizId); });

        quizTitle.textContent = quiz.title || "Quiz";
        var crumb = document.getElementById("crumbTitle");
        if (crumb) crumb.textContent = quiz.title || "Quiz";
        document.title = (quiz.title || "Quiz") + " — Online MCQ Test";
        var metaBits = [quiz.level_name, quiz.subject_name, quiz.chapter_name,
                        quiz.difficulty ? quiz.difficulty + " difficulty" : ""].filter(Boolean);
        var sub = document.getElementById("quizSub");
        if (sub) sub.textContent = quiz.description || metaBits.join(" · ") || "Quiz introduction";
        var metaLevel = document.getElementById("metaLevel");
        if (metaLevel) metaLevel.textContent = quiz.level_name || "—";
        var metaDiff = document.getElementById("metaDiff");
        if (metaDiff) metaDiff.textContent = quiz.difficulty || "—";
        /* third stat card = question count */
        var statValues = document.querySelectorAll(".card.stat b");
        if (statValues.length >= 3 && quiz.total_questions != null) {
          statValues[2].textContent = quiz.total_questions;
        }

        var startBtn = document.querySelector("section .card button[disabled]") ||
                       document.querySelector("section .card .btn-pri");
        var card = startBtn ? startBtn.closest(".card") : document.querySelector("section .card");
        if (card) {
          var note = card.querySelector(".note");
          var facts = [];
          if (quiz.total_questions != null) facts.push(quiz.total_questions + " questions");
          if (quiz.duration_minutes != null) facts.push(quiz.duration_minutes + " minutes");
          if (quiz.passing_marks != null) facts.push("passing marks " + quiz.passing_marks);
          if (note) {
            note.innerHTML = "ℹ️ <strong>Ready when you are:</strong> " +
              esc(facts.length ? facts.join(" · ") + ". " : "") +
              "The timer starts when the quiz opens. Your result, correct answers and explanations appear at the end, and your progress is saved to your dashboard.";
          }
        }
        if (startBtn) {
          startBtn.disabled = false;
          startBtn.removeAttribute("style");
          startBtn.textContent = "▶ Start Quiz";
          startBtn.addEventListener("click", function () {
            var url = "/play?quiz=" + encodeURIComponent(quizId);
            if (me) { location.href = url; return; }
            requireLogin(url).then(function (user) { if (user) location.href = url; },
              function () { location.href = "/login"; });
          });
          var favBtn = document.createElement("button");
          favBtn.type = "button";
          favBtn.className = "btn btn-ghost";
          favBtn.style.marginLeft = "8px";
          favBtn.setAttribute("aria-pressed", isFav ? "true" : "false");
          favBtn.textContent = isFav ? "♥ Saved" : "♡ Save Quiz";
          favBtn.addEventListener("click", function () {
            var go = function () {
              favBtn.disabled = true;
              API.toggleFavourite(quizId).then(function (res) {
                favBtn.disabled = false;
                isFav = !!(res && res.favourite);
                favBtn.textContent = isFav ? "♥ Saved" : "♡ Save Quiz";
                favBtn.setAttribute("aria-pressed", isFav ? "true" : "false");
              }, function (err) {
                favBtn.disabled = false;
                favBtn.textContent = "⚠️ " + ((err && err.message) || err);
              });
            };
            if (me) go();
            else requireLogin("/quiz?quiz=" + encodeURIComponent(quizId))
              .then(function (user) { if (user) { me = user; go(); } },
                    function () { location.href = "/login"; });
          });
          startBtn.insertAdjacentElement("afterend", favBtn);
          var bookmarkBtn = document.createElement("button");
          bookmarkBtn.type = "button";
          bookmarkBtn.className = "btn btn-ghost";
          bookmarkBtn.style.marginLeft = "8px";
          bookmarkBtn.setAttribute("aria-pressed", isBookmarked ? "true" : "false");
          bookmarkBtn.setAttribute("aria-label",
            (isBookmarked ? "Remove bookmark from " : "Bookmark ") + (quiz.title || "this quiz"));
          bookmarkBtn.textContent = isBookmarked ? "🔖 Bookmarked" : "🔖 Bookmark";
          bookmarkBtn.addEventListener("click", function () {
            var go = function () {
              var wasOn = isBookmarked;
              bookmarkBtn.disabled = true;
              (wasOn ? API.unbookmarkQuiz(quizId) : API.bookmarkQuiz(quizId)).then(function () {
                bookmarkBtn.disabled = false;
                isBookmarked = !wasOn;
                bookmarkBtn.textContent = isBookmarked ? "🔖 Bookmarked" : "🔖 Bookmark";
                bookmarkBtn.setAttribute("aria-pressed", isBookmarked ? "true" : "false");
                bookmarkBtn.setAttribute("aria-label",
                  (isBookmarked ? "Remove bookmark from " : "Bookmark ") + (quiz.title || "this quiz"));
              }, function (err) {
                bookmarkBtn.disabled = false;
                bookmarkBtn.textContent = "⚠️ " + ((err && err.message) || err);
              });
            };
            if (me) go();
            else requireLogin("/quiz?quiz=" + encodeURIComponent(quizId))
              .then(function (user) { if (user) { me = user; go(); } },
                    function () { location.href = "/login"; });
          });
          favBtn.insertAdjacentElement("afterend", bookmarkBtn);
        }
      });
  }
})();
