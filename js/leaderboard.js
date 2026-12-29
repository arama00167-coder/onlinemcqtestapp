/* Online MCQ Test — Leaderboard (leaderboard.html). All data via window.API. */
(function () {
  "use strict";
  var body = document.getElementById("lbBody");
  if (!body) return;
  var API = window.API || null;

  /* theme + mobile menu (standalone page, no app.js) */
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
  function pct(v) {
    if (v == null || isNaN(Number(v))) return "—";
    return (Math.round(Number(v) * 10) / 10) + "%";
  }

  var tabs = Array.prototype.slice.call(document.querySelectorAll("[data-period]"));
  var empty = document.getElementById("lbEmpty");
  var wrap = document.getElementById("lbTableWrap");
  var count = document.getElementById("lbCount");
  var msg = document.getElementById("lbMsg");
  var notice = document.getElementById("lbNotice");
  var period = "weekly";
  var meId = null;
  var loadSeq = 0;

  function boot() {
  if (!API || !API.configured) {
    if (notice) notice.innerHTML = API && API.noticeHtml ? API.noticeHtml()
      : '<div class="note omt-notice">ℹ️ <strong>Setup pending:</strong> the leaderboard will show real rankings once the backend is connected. No demo students are shown.</div>';
    if (wrap) wrap.classList.add("hidden");
    if (empty) empty.classList.remove("hidden");
    if (count) count.textContent = "";
    tabs.forEach(function (t) { t.disabled = true; });
    return;
  }

  function render(rows) {
    rows = Array.isArray(rows) ? rows : [];
    if (!rows.length) {
      if (wrap) wrap.classList.add("hidden");
      if (empty) empty.classList.remove("hidden");
      if (count) count.textContent = "No ranked students in this period yet.";
      return;
    }
    if (wrap) wrap.classList.remove("hidden");
    if (empty) empty.classList.add("hidden");
    if (count) count.textContent = rows.length + " student" + (rows.length === 1 ? "" : "s") +
      " ranked · " + { weekly: "this week", monthly: "this month", overall: "overall" }[period];
    var medals = ["🥇", "🥈", "🥉"];
    body.innerHTML = rows.map(function (r, i) {
      var mine = meId && String(r.student_id) === String(meId);
      var badge = API.badgeFor ? API.badgeFor(r.total_points, r.attempts_count) : "";
      return '<tr' + (mine ? ' class="me"' : "") + ">" +
        '<td><span class="rank-medal" aria-hidden="true">' + (medals[i] || "") + "</span> " + (i + 1) + "</td>" +
        "<td>" + esc(r.full_name || "Student") + (mine ? ' <span class="badge b-medium">You</span>' : "") + "</td>" +
        "<td>" + esc(r.attempts_count != null ? r.attempts_count : 0) + "</td>" +
        "<td><strong>" + esc(r.total_points != null ? r.total_points : 0) + "</strong></td>" +
        "<td>" + esc(pct(r.avg_percentage)) + "</td>" +
        "<td>" + esc(pct(r.best_percentage)) + "</td>" +
        "<td>" + (badge ? '<span class="badge b-soon">' + esc(badge) + "</span>" : "—") + "</td></tr>";
    }).join("");
  }

  function load() {
    var seq = ++loadSeq;
    if (msg) msg.innerHTML = "";
    body.innerHTML = '<tr><td colspan="7">Loading rankings…</td></tr>';
    if (wrap) wrap.classList.remove("hidden");
    if (empty) empty.classList.add("hidden");
    API.getLeaderboard(period).then(function (rows) {
      if (seq !== loadSeq) return;
      render(rows);
    }, function (err) {
      if (seq !== loadSeq) return;
      if (wrap) wrap.classList.add("hidden");
      if (count) count.textContent = "";
      if (msg) msg.innerHTML = '<div class="omt-error" role="alert">⚠️ Could not load the leaderboard: ' +
        esc((err && err.message) || err) + "</div>";
    });
  }

  tabs.forEach(function (tab) {
    tab.addEventListener("click", function () {
      if (tab.dataset.period === period) return;
      period = tab.dataset.period;
      tabs.forEach(function (t) {
        var on = t === tab;
        t.classList.toggle("on", on);
        t.setAttribute("aria-selected", on ? "true" : "false");
      });
      load();
    });
  });

  API.me().then(function (me) {
    meId = me && me.id;
    load();
  }, function () { load(); });
  }
  if (API && API.ready) API.ready().then(boot, boot); else boot();
})();
