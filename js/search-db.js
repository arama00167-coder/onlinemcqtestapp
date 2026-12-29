/* Online MCQ Test — live database quizzes on search.html, via window.API.
   Adds a "Quizzes (live database)" section ABOVE the Stage 1 catalogue
   results (subjects / chapters / quiz topics), which keep working below.
   When the backend is not deployed yet, shows the honest setup notice and
   leaves catalogue search completely unchanged. */
(function () {
  "use strict";

  var API = window.API || {
    configured: false,
    ready: function () { return Promise.resolve(false); },
    esc: function (s) { return String(s == null ? "" : s); }
  };
  var esc = API.esc;

  function $(id) { return document.getElementById(id); }

  var DIFF_BADGE = {
    beginner: "b-easy", easy: "b-easy", medium: "b-medium",
    hard: "b-hard", advanced: "b-hard", expert: "b-hard"
  };

  function isPublished(q) {
    if (q.is_published === false) return false;
    if (q.status && String(q.status).toLowerCase() !== "published") return false;
    return true;
  }

  function quizCard(q) {
    var diff = q.difficulty || "";
    var level = q.level_name || (API.levelName ? API.levelName(q.level_id) : "");
    var subject = q.subject_name || (API.subjectName ? API.subjectName(q.subject_id) : "");
    var curriculum = q.curriculum_name || (API.curriculumName ? API.curriculumName(q.curriculum_id) : "");
    var type = q.quiz_type || q.type || "";
    var count = q.total_questions != null ? q.total_questions
      : q.question_count != null ? q.question_count
      : q.num_questions != null ? q.num_questions : null;
    var minutes = q.duration_minutes != null ? q.duration_minutes
      : q.time_limit_minutes != null ? q.time_limit_minutes : null;

    var badges = "";
    if (diff) badges += '<span class="badge ' + (DIFF_BADGE[String(diff).toLowerCase()] || "b-soon") + '">' + esc(diff) + "</span>";
    if (level) badges += '<span class="badge b-soon">' + esc(level) + "</span>";
    if (type) badges += '<span class="badge b-soon">' + esc(type) + "</span>";

    var metaBits = [];
    if (subject) metaBits.push(subject);
    if (curriculum) metaBits.push(curriculum);
    if (count != null) metaBits.push(count + " questions");
    if (minutes != null) metaBits.push(minutes + " min");

    return '<article class="card hover quiz-card">' +
      '<div class="quiz-meta">' + badges + "</div>" +
      "<h3>" + esc(q.title || "Untitled quiz") + "</h3>" +
      "<p>" + esc(q.description || metaBits.join(" · ") || "Published quiz — ready to attempt.") + "</p>" +
      (q.description && metaBits.length ? "<p>" + esc(metaBits.join(" · ")) + "</p>" : "") +
      '<div class="foot"><span class="badge b-soon">Live quiz</span>' +
      '<a class="more" href="/quiz?quiz=' + encodeURIComponent(q.id) + '">Start Quiz →</a></div>' +
      "</article>";
  }

  async function init() {
    var results = $("results");
    var resCount = $("resCount");
    var qInput = $("q");
    if (!results || !resCount || !qInput) return; /* not the search page */

    /* Section shell above the catalogue results. */
    var section = document.createElement("div");
    section.id = "dbSearchSection";
    section.innerHTML =
      '<div class="sec-head left" style="margin-bottom:18px">' +
      '<span class="kicker">Live database</span>' +
      '<h2 style="font-size:1.5rem">Quizzes (live database)</h2>' +
      '<p id="dbResCount">Published quizzes added through the admin panel appear here.</p></div>' +
      '<div id="dbNotice"></div>' +
      '<div class="grid g3" id="dbResults" style="margin-bottom:34px"></div>';
    resCount.parentNode.insertBefore(section, resCount);

    var catalogueHeading = document.createElement("div");
    catalogueHeading.className = "sec-head left";
    catalogueHeading.style.marginBottom = "14px";
    catalogueHeading.innerHTML =
      '<span class="kicker">Curriculum catalogue</span>' +
      '<h2 style="font-size:1.5rem">Subjects, chapters &amp; quiz topics</h2>';
    resCount.parentNode.insertBefore(catalogueHeading, resCount);

    var configured = false;
    try { configured = await API.ready(); } catch (e) { configured = false; }
    if (!configured) {
      $("dbNotice").innerHTML = API.noticeHtml ? API.noticeHtml() : "";
      $("dbResCount").textContent =
        "Live quizzes will appear here once the backend is deployed and the admin publishes quizzes.";
      return; /* catalogue search below is untouched */
    }

    /* Extra filters: curriculum/board, subject, quiz type. */
    var filters = document.querySelector(".filters");
    function addFilter(id, label) {
      var sel = document.createElement("select");
      sel.id = id;
      sel.setAttribute("aria-label", label);
      sel.innerHTML = '<option value="all">' + label + "</option>";
      if (filters) filters.appendChild(sel);
      return sel;
    }
    var fCurriculum = addFilter("fCurriculum", "All curricula / boards");
    var fSubject = addFilter("fSubject", "All subjects");
    var fQuizType = addFilter("fQuizType", "All quiz types");

    function fillOptions(select, rows) {
      (rows || []).forEach(function (row) {
        var opt = document.createElement("option");
        opt.value = row.id;
        opt.textContent = row.name || row.slug || "";
        select.appendChild(opt);
      });
    }

    var quizTypesLoaded = false;

    async function queryQuizzes() {
      var text = qInput.value.trim();
      var levelName = $("fLevel") ? $("fLevel").value : "all";
      var level = levelName !== "all" && API.levelByName ? API.levelByName(levelName) : null;
      var diff = $("fDiff") ? $("fDiff").value : "all";
      /* The catalogue filter says Easy / Medium / Hard. In the database
         "Hard" also covers Advanced and Expert quizzes, so difficulty is
         matched here after fetching. */
      var diffValues = diff === "all" ? null
        : diff === "Hard" ? ["Hard", "Advanced", "Expert"]
        : diff === "Easy" ? ["Easy", "Beginner"]
        : [diff];

      var rows = await API.listQuizzes({
        q: text || undefined,
        search: text || undefined,
        level_id: level ? level.id : undefined,
        curriculum_id: fCurriculum.value !== "all" ? fCurriculum.value : undefined,
        subject_id: fSubject.value !== "all" ? fSubject.value : undefined,
        quiz_type: fQuizType.value !== "all" ? fQuizType.value : undefined,
        published: true
      });

      var needle = text.toLowerCase();
      return rows.filter(function (q) {
        if (!isPublished(q)) return false;
        if (diffValues && q.difficulty && diffValues.indexOf(q.difficulty) === -1) return false;
        /* Client-side safety net if the backend ignores a filter. */
        if (level && q.level_id != null && String(q.level_id) !== String(level.id)) return false;
        if (fCurriculum.value !== "all" && q.curriculum_id != null &&
            String(q.curriculum_id) !== fCurriculum.value) return false;
        if (fSubject.value !== "all" && q.subject_id != null &&
            String(q.subject_id) !== fSubject.value) return false;
        if (fQuizType.value !== "all" && (q.quiz_type || q.type) &&
            (q.quiz_type || q.type) !== fQuizType.value) return false;
        if (needle && String(q.title || "").toLowerCase().indexOf(needle) === -1 &&
            String(q.description || "").toLowerCase().indexOf(needle) === -1) return false;
        return true;
      });
    }

    var runToken = 0;
    async function run() {
      var token = ++runToken;
      var typeFilter = $("fType") ? $("fType").value : "all";
      var box = $("dbResults");
      var count = $("dbResCount");

      if (typeFilter !== "all" && typeFilter !== "Quiz") {
        box.innerHTML = "";
        count.textContent = "Live quizzes are hidden because the type filter is set to “" +
          typeFilter + "”. Choose “All types” or “Quiz” to see them.";
        return;
      }
      count.textContent = "Loading published quizzes…";
      try {
        var rows = await queryQuizzes();
        if (token !== runToken) return; /* a newer search already started */

        if (!quizTypesLoaded) {
          quizTypesLoaded = true;
          var seen = {};
          rows.forEach(function (q) {
            var t = q.quiz_type || q.type;
            if (t && !seen[t]) {
              seen[t] = true;
              var opt = document.createElement("option");
              opt.value = t;
              opt.textContent = t;
              fQuizType.appendChild(opt);
            }
          });
        }

        box.innerHTML = rows.map(quizCard).join("");
        count.textContent = rows.length
          ? rows.length + " published quiz" + (rows.length === 1 ? "" : "zes") + " found in the live database."
          : "No published quiz matches yet. Quizzes appear here as soon as the admin publishes them.";
      } catch (e) {
        if (token !== runToken) return;
        box.innerHTML = "";
        count.textContent = "Live quizzes could not be loaded right now. The catalogue below still works.";
      }
    }

    var timer = null;
    function schedule() {
      clearTimeout(timer);
      timer = setTimeout(run, 300);
    }

    qInput.addEventListener("input", schedule);
    ["fLevel", "fType", "fDiff"].forEach(function (id) {
      var el = $(id);
      if (el) el.addEventListener("change", run);
    });
    [fCurriculum, fSubject, fQuizType].forEach(function (el) {
      el.addEventListener("change", run);
    });
    var form = $("searchForm");
    if (form) form.addEventListener("submit", function () { schedule(); });

    try {
      var lookups = await API.loadLookups();
      fillOptions(fCurriculum, lookups.curricula);
      fillOptions(fSubject, lookups.subjects);
    } catch (e) { /* filters stay with "All" only */ }
    run();
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", init);
  } else {
    init();
  }
})();
