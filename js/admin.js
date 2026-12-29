/* Online MCQ Test — Admin Panel (Stage 2)
   All data access goes through window.API (js/api.js) only.
   No backend-specific code, no direct network calls, no fake/demo data.
   Only localStorage use is the theme key (omt_theme). */
(function () {
'use strict';
var $ = function (s, r) { return (r || document).querySelector(s); };
var $$ = function (s, r) { return Array.prototype.slice.call((r || document).querySelectorAll(s)); };
function esc(s) {
  if (window.API && typeof API.esc === 'function') return API.esc(s == null ? '' : String(s));
  return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
    return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
  });
}
function slugify(s) {
  return String(s || '').toLowerCase().trim().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '');
}
function fmtDate(v) {
  if (!v) return '—';
  var d = new Date(v);
  return isNaN(d) ? String(v) : d.toLocaleString(undefined, { year: 'numeric', month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' });
}
function fmtTime(sec) {
  sec = Number(sec) || 0;
  var m = Math.floor(sec / 60), s = sec % 60;
  return m ? (m + 'm ' + s + 's') : (s + 's');
}
function showMsg(el, type, text) {
  if (!el) return;
  el.className = 'msg ' + (type === 'ok' ? 'ok' : 'err');
  el.textContent = text;
  el.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
}
function clearMsg(el) { if (el) { el.className = 'msg'; el.textContent = ''; } }
function globalMsg(type, text) { showMsg($('#globalMsg'), type, text); }
function errText(e) { return (e && e.message) || String(e || 'Unknown error'); }
function setBusy(btn, busy, label) {
  if (!btn) return;
  if (busy) { btn.dataset.oldText = btn.textContent; btn.disabled = true; btn.textContent = label || 'Please wait…'; }
  else { btn.disabled = false; if (btn.dataset.oldText) btn.textContent = btn.dataset.oldText; }
}
function fieldError(input, message) {
  if (!input) return;
  var f = input.closest('.field') || input.parentElement;
  if (f) {
    f.classList.add('invalid');
    var e = f.querySelector('.ferr');
    if (!e) { e = document.createElement('span'); e.className = 'ferr'; f.appendChild(e); }
    e.textContent = message;
  }
  input.setAttribute('aria-invalid', 'true');
}
function clearFieldErrors(root) {
  $$('.field.invalid', root).forEach(function (f) { f.classList.remove('invalid'); });
  $$('[aria-invalid]', root).forEach(function (i) { i.removeAttribute('aria-invalid'); });
}
function emptyHtml(icon, title, text) {
  return '<div class="empty"><div class="big" aria-hidden="true">' + icon + '</div><h3>' + esc(title) + '</h3><p>' + esc(text) + '</p></div>';
}
function badgeForDifficulty(d) {
  var cls = (d === 'Beginner' || d === 'Easy') ? 'b-easy' : (d === 'Medium' ? 'b-medium' : 'b-hard');
  return '<span class="badge ' + cls + '">' + esc(d || '—') + '</span>';
}
function asArray(v) {
  if (Array.isArray(v)) return v;
  if (v && Array.isArray(v.rows)) return v.rows;
  if (v && Array.isArray(v.data)) return v.data;
  if (v && Array.isArray(v.items)) return v.items;
  return [];
}
var DIFFICULTIES = ['Beginner', 'Easy', 'Medium', 'Advanced', 'Expert'];
var Q_TYPES = [
  ['mcq', 'Multiple Choice (MCQ)'], ['true_false', 'True / False'],
  ['fill_blank', 'Fill in the Blank'], ['matching', 'Matching'],
  ['one_word', 'One Word Answer'], ['picture', 'Picture MCQ']
];
function typeLabel(t) {
  for (var i = 0; i < Q_TYPES.length; i++) if (Q_TYPES[i][0] === t) return Q_TYPES[i][1];
  return t || '—';
}

var state = {
  profile: null,
  lookups: { levels: [], curricula: [], programs: [], subjects: [], chapters: [], topics: [] },
  editLevelId: null, editSubjectId: null, editChapterId: null, editTopicId: null,
  editQuestionId: null, editQuizId: null,
  questionsCache: [], quizzesCache: [],
  quizSelected: {}, /* questionId -> true */
  resultsRows: []
};
function lookupName(list, id) {
  if (!id) return '—';
  var rows = state.lookups[list] || [];
  for (var i = 0; i < rows.length; i++) if (String(rows[i].id) === String(id)) return rows[i].name;
  return '—';
}
function optionsHtml(rows, placeholder, selected) {
  var h = '<option value="">' + esc(placeholder) + '</option>';
  rows.forEach(function (r) {
    h += '<option value="' + esc(r.id) + '"' + (String(r.id) === String(selected || '') ? ' selected' : '') + '>' + esc(r.name) + '</option>';
  });
  return h;
}
function fillSelect(el, rows, placeholder, selected) {
  if (el) el.innerHTML = optionsHtml(rows, placeholder, selected);
}
async function loadLookups() {
  var L = state.lookups;
  var results = await Promise.all([
    API.listLevels(), API.listCurricula(), API.listPrograms(), API.listSubjects()
  ]);
  L.levels = asArray(results[0]); L.curricula = asArray(results[1]);
  L.programs = asArray(results[2]); L.subjects = asArray(results[3]);
  /* Chapters/topics are listed per parent; gather them for name lookups + cascades. */
  var chapterLists = await Promise.all(L.subjects.map(function (s) {
    return API.listChapters(s.id).then(asArray).catch(function () { return []; });
  }));
  L.chapters = [].concat.apply([], chapterLists);
  var topicLists = await Promise.all(L.chapters.map(function (c) {
    return API.listTopics(c.id).then(asArray).catch(function () { return []; });
  }));
  L.topics = [].concat.apply([], topicLists);
}
/* Cascading organize selects. ids: prefix + Level/Curriculum/Program/Subject/Chapter/Topic */
function wireCascade(p) {
  var L = state.lookups;
  var lvl = $('#' + p + 'Level'), prog = $('#' + p + 'Program'),
      sub = $('#' + p + 'Subject'), ch = $('#' + p + 'Chapter'), top = $('#' + p + 'Topic');
  function refreshPrograms() {
    if (!prog) return;
    var rows = lvl && lvl.value ? L.programs.filter(function (r) { return String(r.level_id) === String(lvl.value); }) : L.programs;
    fillSelect(prog, rows, '— Any program / class —', prog.value);
  }
  function refreshSubjects() {
    if (!sub) return;
    var rows = lvl && lvl.value ? L.subjects.filter(function (r) { return String(r.level_id) === String(lvl.value); }) : L.subjects;
    fillSelect(sub, rows, '— Select subject —', sub.value);
    refreshChapters();
  }
  function refreshChapters() {
    if (!ch) return;
    var rows = sub && sub.value ? L.chapters.filter(function (r) { return String(r.subject_id) === String(sub.value); }) : [];
    fillSelect(ch, rows, sub && sub.value ? '— Select chapter —' : '— Pick a subject first —', ch.value);
    refreshTopics();
  }
  function refreshTopics() {
    if (!top) return;
    var rows = ch && ch.value ? L.topics.filter(function (r) { return String(r.chapter_id) === String(ch.value); }) : [];
    fillSelect(top, rows, ch && ch.value ? '— Any topic —' : '— Pick a chapter first —', top.value);
  }
  if (lvl) lvl.addEventListener('change', function () { refreshPrograms(); refreshSubjects(); });
  if (sub) sub.addEventListener('change', refreshChapters);
  if (ch) ch.addEventListener('change', refreshTopics);
  return { refreshPrograms: refreshPrograms, refreshSubjects: refreshSubjects, refreshChapters: refreshChapters, refreshTopics: refreshTopics };
}
function organizeFieldsHtml(p) {
  var L = state.lookups;
  return '<div class="form-grid">' +
    '<div class="field"><label for="' + p + 'Level">Level</label><select id="' + p + 'Level" aria-label="Level">' + optionsHtml(L.levels, '— Select level —') + '</select></div>' +
    '<div class="field"><label for="' + p + 'Curriculum">Curriculum</label><select id="' + p + 'Curriculum" aria-label="Curriculum">' + optionsHtml(L.curricula, '— Any curriculum —') + '</select></div>' +
    '<div class="field"><label for="' + p + 'Program">Program / Class</label><select id="' + p + 'Program" aria-label="Program or class">' + optionsHtml(L.programs, '— Any program / class —') + '</select></div>' +
    '<div class="field"><label for="' + p + 'Subject">Subject</label><select id="' + p + 'Subject" aria-label="Subject">' + optionsHtml(L.subjects, '— Select subject —') + '</select></div>' +
    '<div class="field"><label for="' + p + 'Chapter">Chapter</label><select id="' + p + 'Chapter" aria-label="Chapter"><option value="">— Pick a subject first —</option></select></div>' +
    '<div class="field"><label for="' + p + 'Topic">Topic</label><select id="' + p + 'Topic" aria-label="Topic"><option value="">— Pick a chapter first —</option></select></div>' +
    '</div>';
}
function setOrganize(p, row) {
  var L = state.lookups;
  var lvl = $('#' + p + 'Level'), cur = $('#' + p + 'Curriculum'), prog = $('#' + p + 'Program'),
      sub = $('#' + p + 'Subject'), ch = $('#' + p + 'Chapter'), top = $('#' + p + 'Topic');
  if (lvl) lvl.value = row.level_id || '';
  if (cur) cur.value = row.curriculum_id || '';
  if (prog) fillSelect(prog, row.level_id ? L.programs.filter(function (r) { return String(r.level_id) === String(row.level_id); }) : L.programs, '— Any program / class —', row.program_id);
  if (sub) {
    fillSelect(sub, row.level_id ? L.subjects.filter(function (r) { return String(r.level_id) === String(row.level_id); }) : L.subjects, '— Select subject —', row.subject_id);
    if (row.subject_id && sub.value !== String(row.subject_id)) fillSelect(sub, L.subjects, '— Select subject —', row.subject_id);
  }
  if (ch) fillSelect(ch, L.chapters.filter(function (r) { return String(r.subject_id) === String(row.subject_id || ''); }), '— Select chapter —', row.chapter_id);
  if (top) fillSelect(top, L.topics.filter(function (r) { return String(r.chapter_id) === String(row.chapter_id || ''); }), '— Any topic —', row.topic_id);
}
function readOrganize(p) {
  function v(id) { var el = $('#' + p + id); return el && el.value ? el.value : null; }
  return { level_id: v('Level'), curriculum_id: v('Curriculum'), program_id: v('Program'),
           subject_id: v('Subject'), chapter_id: v('Chapter'), topic_id: v('Topic') };
}

/* ---------- theme / header ---------- */
function initChrome() {
  var y = $('#year'); if (y) y.textContent = new Date().getFullYear();
  var themeBtn = $('#themeBtn');
  function syncThemeIcon() { if (themeBtn) themeBtn.textContent = document.documentElement.dataset.theme === 'dark' ? '☀️' : '🌙'; }
  syncThemeIcon();
  if (themeBtn) themeBtn.addEventListener('click', function () {
    var next = document.documentElement.dataset.theme === 'dark' ? 'light' : 'dark';
    document.documentElement.dataset.theme = next;
    try { localStorage.setItem('omt_theme', next); } catch (e) {}
    syncThemeIcon();
  });
  var burger = $('#burger'), menu = $('#menu');
  if (burger && menu) burger.addEventListener('click', function () {
    var open = menu.classList.toggle('open');
    burger.setAttribute('aria-expanded', open ? 'true' : 'false');
  });
  var tp = $('#togglePass');
  if (tp) tp.addEventListener('click', function () {
    var pw = $('#loginPassword');
    pw.type = pw.type === 'password' ? 'text' : 'password';
    pw.focus();
  });
}

/* ---------- auth gate ---------- */
function showView(name) {
  $('#loginView').classList.toggle('hidden', name !== 'login');
  $('#deniedView').classList.toggle('hidden', name !== 'denied');
  $('#panelView').classList.toggle('hidden', name !== 'panel');
  $('#logoutBtn').classList.toggle('hidden', name !== 'panel');
  $('#adminWho').classList.toggle('hidden', name !== 'panel');
}
async function doSignOut() {
  try { await API.logout(); } catch (e) {}
  state.profile = null;
  showView('login');
  showMsg($('#loginMsg'), 'ok', 'You have been signed out.');
}
async function checkAuth() {
  if (!window.API || !API.configured) {
    var notice = '';
    try { if (window.API && API.noticeHtml) notice = API.noticeHtml(); } catch (e) {}
    $('#setupNotice').innerHTML = notice +
      '<div class="note" role="note"><strong>Backend setup pending.</strong> The admin panel is ready, but the backend is not connected yet. Once it is deployed and configured, reload this page to sign in. All forms stay disabled until then — no demo data is shown.</div>';
    $$('#loginForm input, #loginForm button').forEach(function (el) { el.disabled = true; });
    showView('login');
    return;
  }
  var user = null;
  try { user = await API.me(); } catch (e) { user = null; }
  if (user && user.role === 'admin') { await enterPanel(user); return; }
  if (user) { showDenied(user); return; }
  showView('login');
}
function showDenied(user) {
  showView('denied');
  if (user) {
    $('#deniedText').textContent = 'You are signed in as ' + (user.email || 'this account') +
      ' with the "' + (user.role || 'student') + '" role. Only administrator accounts can open the admin panel.';
  } else {
    $('#deniedText').textContent = 'You are signed in, but no administrator profile was found for this account, so the admin panel cannot be shown.';
  }
}
async function enterPanel(user) {
  state.profile = user;
  showView('panel');
  $('#adminWho').textContent = '👤 ' + (user.full_name || user.email || 'Admin');
  clearMsg($('#globalMsg'));
  try { await loadLookups(); }
  catch (e) { globalMsg('err', 'Could not load levels/subjects: ' + errText(e)); }
  switchSection('dashboard');
}
function initAuth() {
  $('#loginForm').addEventListener('submit', async function (ev) {
    ev.preventDefault();
    clearMsg($('#loginMsg')); clearFieldErrors($('#loginForm'));
    var email = $('#loginEmail').value.trim(), password = $('#loginPassword').value;
    if (!email || email.indexOf('@') < 1) { fieldError($('#loginEmail'), 'Enter a valid email address.'); return; }
    if (!password) { fieldError($('#loginPassword'), 'Enter your password.'); return; }
    var btn = $('#loginBtn'); setBusy(btn, true, 'Signing in…');
    try {
      var res = await API.login(email, password);
      var user = (res && res.user) || await API.me();
      if (user && user.role === 'admin') { await enterPanel(user); }
      else { showDenied(user); }
    } catch (e) {
      showMsg($('#loginMsg'), 'err', 'Sign-in failed: ' + errText(e));
    } finally { setBusy(btn, false); }
  });
  $('#logoutBtn').addEventListener('click', doSignOut);
  $('#deniedSignOut').addEventListener('click', doSignOut);
}

/* ---------- tabs ---------- */
var SECTION_LOADERS = {};
function switchSection(name) {
  $$('.admin-tab').forEach(function (t) {
    var on = t.dataset.section === name;
    t.classList.toggle('on', on);
    if (on) t.setAttribute('aria-current', 'true'); else t.removeAttribute('aria-current');
  });
  $$('.admin-sec').forEach(function (s) { s.classList.toggle('hidden', s.id !== 'sec-' + name); });
  clearMsg($('#globalMsg'));
  var loader = SECTION_LOADERS[name];
  if (loader) Promise.resolve(loader()).catch(function (e) { globalMsg('err', 'Could not load this section: ' + errText(e)); });
}
function initTabs() {
  $$('.admin-tab').forEach(function (t) {
    t.addEventListener('click', function () { switchSection(t.dataset.section); });
  });
}

/* ---------- Dashboard ---------- */
SECTION_LOADERS.dashboard = async function () {
  var body = $('#dashboardBody');
  body.innerHTML = '<p class="admin-loading">Loading real counts…</p>';
  var c = await API.adminDashboardCounts();
  var cards = [
    ['👥', 'Students', c.students || 0, '#4F46E5'], ['📚', 'Subjects', c.subjects || 0, '#7C3AED'],
    ['🗂️', 'Chapters', c.chapters || 0, '#06B6D4'], ['❓', 'Questions', c.questions || 0, '#F59E0B'],
    ['📝', 'Quizzes', c.quizzes || 0, '#16A34A'], ['🏆', 'Attempts', c.attempts || 0, '#DC2626']
  ];
  var h = '<div class="grid g3">' + cards.map(function (x) {
    return '<div class="card stat stat-card" style="--c:' + x[3] + '"><div class="stat-ic" aria-hidden="true">' + x[0] +
      '</div><b>' + esc(x[2]) + '</b><span>' + x[1] + '</span></div>';
  }).join('') + '</div>';
  if (!c.questions) {
    h += '<div class="card">' + emptyHtml('❓', 'No questions yet — add your first question',
      'Your question bank is empty. Open the Questions tab to add one, or import many at once from CSV in Import / Export.') +
      '<p style="text-align:center"><button class="btn btn-pri" type="button" data-goto="questions">Add a question</button></p></div>';
  }
  var attempts = asArray(c.recent_attempts);
  h += '<div class="card"><h3>Recent attempts</h3>';
  if (!attempts.length) {
    h += emptyHtml('🏆', 'No attempts yet', 'When students take quizzes, their latest results will appear here.');
  } else {
    h += '<div class="table-wrap"><table class="admin-table"><thead><tr><th>Student</th><th>Quiz</th><th>Score</th><th>Result</th><th>Date</th></tr></thead><tbody>' +
      attempts.map(function (a) {
        return '<tr><td>' + esc(a.student_name || 'Student') + '</td><td>' + esc(a.quiz_title || 'Quiz') +
          '</td><td>' + esc(Math.round(Number(a.percentage) || 0)) + '%</td><td>' +
          (a.passed ? '<span class="badge b-pass">Passed</span>' : '<span class="badge b-fail">Failed</span>') +
          '</td><td>' + esc(fmtDate(a.created_at)) + '</td></tr>';
      }).join('') + '</tbody></table></div>';
  }
  h += '</div>';
  body.innerHTML = h;
  $$('[data-goto]', body).forEach(function (b) {
    b.addEventListener('click', function () { switchSection(b.dataset.goto); });
  });
};

/* ---------- generic simple CRUD (levels / subjects share patterns) ---------- */
function autoSlug(nameEl, slugEl) {
  nameEl.addEventListener('input', function () { if (!slugEl.dataset.touched) slugEl.value = slugify(nameEl.value); });
  slugEl.addEventListener('input', function () { slugEl.dataset.touched = '1'; slugEl.value = slugify(slugEl.value); });
}

/* ---------- Levels ---------- */
SECTION_LOADERS.levels = async function () {
  var body = $('#levelsBody');
  body.innerHTML =
    '<div class="card"><h3 id="levelFormTitle">Add a level</h3><div id="levelMsg" class="msg" role="alert"></div>' +
    '<form id="levelForm" novalidate><div class="form-grid">' +
    '<div class="field"><label for="levelName">Name *</label><input id="levelName" type="text" placeholder="e.g. School" required></div>' +
    '<div class="field"><label for="levelSlug">Slug *</label><input id="levelSlug" type="text" placeholder="auto from name"><span class="hint">Used in CSV import (level_slug). Lowercase, hyphens.</span></div>' +
    '<div class="field"><label for="levelSort">Sort order</label><input id="levelSort" type="number" value="0"></div>' +
    '<div class="field wide"><label for="levelDesc">Description</label><textarea id="levelDesc" rows="2" placeholder="Short description shown to students"></textarea></div>' +
    '</div><label class="check-row"><input id="levelPublished" type="checkbox" checked> Published (visible to students)</label>' +
    '<div class="btn-row"><button class="btn btn-pri" id="levelSave" type="submit">Save level</button>' +
    '<button class="btn btn-ghost hidden" id="levelCancel" type="button">Cancel editing</button></div></form></div>' +
    '<div class="card"><h3>All levels</h3><div id="levelList"><p class="admin-loading">Loading…</p></div></div>';
  var nameEl = $('#levelName'), slugEl = $('#levelSlug');
  autoSlug(nameEl, slugEl);
  function resetForm() {
    state.editLevelId = null;
    $('#levelForm').reset(); $('#levelSort').value = 0; $('#levelPublished').checked = true;
    delete slugEl.dataset.touched;
    $('#levelFormTitle').textContent = 'Add a level';
    $('#levelCancel').classList.add('hidden');
    clearFieldErrors($('#levelForm'));
  }
  $('#levelCancel').addEventListener('click', resetForm);
  async function renderList() {
    await loadLookups();
    var rows = state.lookups.levels, list = $('#levelList');
    if (!rows.length) { list.innerHTML = emptyHtml('🎓', 'No levels yet', 'Add your first level above — for example Beginner, School, College, University or Competitive Exams.'); return; }
    list.innerHTML = '<div class="table-wrap"><table class="admin-table"><thead><tr><th>Name</th><th>Slug</th><th>Sort</th><th>Status</th><th>Actions</th></tr></thead><tbody>' +
      rows.map(function (r) {
        return '<tr><td><strong>' + esc(r.name) + '</strong>' + (r.description ? '<div class="muted small">' + esc(r.description) + '</div>' : '') +
          '</td><td><code class="inline">' + esc(r.slug) + '</code></td><td>' + esc(r.sort_order) + '</td><td>' +
          (r.is_published ? '<span class="badge b-pub">Published</span>' : '<span class="badge b-draft">Draft</span>') +
          '</td><td class="row-actions"><button class="btn btn-ghost btn-sm" type="button" data-edit="' + esc(r.id) + '">Edit</button>' +
          '<button class="btn btn-danger btn-sm" type="button" data-del="' + esc(r.id) + '">Delete</button></td></tr>';
      }).join('') + '</tbody></table></div>';
    $$('[data-edit]', list).forEach(function (b) { b.addEventListener('click', function () {
      var r = rows.filter(function (x) { return String(x.id) === b.dataset.edit; })[0]; if (!r) return;
      state.editLevelId = r.id;
      nameEl.value = r.name || ''; slugEl.value = r.slug || ''; slugEl.dataset.touched = '1';
      $('#levelDesc').value = r.description || ''; $('#levelSort').value = r.sort_order || 0;
      $('#levelPublished').checked = !!r.is_published;
      $('#levelFormTitle').textContent = 'Edit level: ' + r.name;
      $('#levelCancel').classList.remove('hidden'); nameEl.focus();
    }); });
    $$('[data-del]', list).forEach(function (b) { b.addEventListener('click', async function () {
      var r = rows.filter(function (x) { return String(x.id) === b.dataset.del; })[0];
      if (!confirm('Delete level "' + (r ? r.name : '') + '"? Subjects and questions linked to it may block deletion.')) return;
      try { await API.adminDelete('levels', b.dataset.del); }
      catch (e) { showMsg($('#levelMsg'), 'err', 'Delete failed: ' + errText(e)); return; }
      showMsg($('#levelMsg'), 'ok', 'Level deleted.'); resetForm(); renderList();
    }); });
  }
  $('#levelForm').addEventListener('submit', async function (ev) {
    ev.preventDefault(); clearFieldErrors(ev.target); clearMsg($('#levelMsg'));
    var name = nameEl.value.trim(), slug = slugify(slugEl.value || name);
    if (!name) { fieldError(nameEl, 'Level name is required.'); return; }
    if (!slug) { fieldError(slugEl, 'Slug is required.'); return; }
    var payload = { name: name, slug: slug, description: $('#levelDesc').value.trim() || null,
      sort_order: Number($('#levelSort').value) || 0, is_published: $('#levelPublished').checked };
    var btn = $('#levelSave'); setBusy(btn, true, 'Saving…');
    try {
      if (state.editLevelId) await API.adminUpdate('levels', state.editLevelId, payload);
      else await API.adminCreate('levels', payload);
      showMsg($('#levelMsg'), 'ok', state.editLevelId ? 'Level updated.' : 'Level added.');
      resetForm(); await renderList();
    } catch (e) { showMsg($('#levelMsg'), 'err', 'Save failed: ' + errText(e)); }
    finally { setBusy(btn, false); }
  });
  await renderList();
};

/* ---------- Subjects ---------- */
SECTION_LOADERS.subjects = async function () {
  var body = $('#subjectsBody');
  body.innerHTML =
    '<div class="card"><h3 id="subjectFormTitle">Add a subject</h3><div id="subjectMsg" class="msg" role="alert"></div>' +
    '<form id="subjectForm" novalidate><div class="form-grid">' +
    '<div class="field"><label for="subjectLevel">Level *</label><select id="subjectLevel" aria-label="Level"></select></div>' +
    '<div class="field"><label for="subjectName">Name *</label><input id="subjectName" type="text" placeholder="e.g. Mathematics" required></div>' +
    '<div class="field"><label for="subjectSlug">Slug *</label><input id="subjectSlug" type="text" placeholder="auto from name"><span class="hint">Used in CSV import (subject_slug).</span></div>' +
    '<div class="field"><label for="subjectIcon">Icon (emoji)</label><input id="subjectIcon" type="text" maxlength="8" placeholder="➗"></div>' +
    '<div class="field"><label for="subjectSort">Sort order</label><input id="subjectSort" type="number" value="0"></div>' +
    '<div class="field wide"><label for="subjectDesc">Description</label><textarea id="subjectDesc" rows="2"></textarea></div>' +
    '</div><div class="btn-row"><button class="btn btn-pri" id="subjectSave" type="submit">Save subject</button>' +
    '<button class="btn btn-ghost hidden" id="subjectCancel" type="button">Cancel editing</button></div></form></div>' +
    '<div class="card"><h3>All subjects</h3>' +
    '<div class="toolbar"><div class="field grow"><label for="subjectSearch">Search subjects</label>' +
    '<input id="subjectSearch" type="search" placeholder="Search by name…" aria-label="Search subjects"></div>' +
    '<div class="field"><label for="subjectFilterLevel">Filter by level</label><select id="subjectFilterLevel" aria-label="Filter by level"></select></div></div>' +
    '<div id="subjectList"><p class="admin-loading">Loading…</p></div></div>';
  var nameEl = $('#subjectName'), slugEl = $('#subjectSlug');
  autoSlug(nameEl, slugEl);
  function resetForm() {
    state.editSubjectId = null;
    $('#subjectForm').reset(); $('#subjectSort').value = 0; delete slugEl.dataset.touched;
    $('#subjectFormTitle').textContent = 'Add a subject';
    $('#subjectCancel').classList.add('hidden');
    clearFieldErrors($('#subjectForm'));
  }
  $('#subjectCancel').addEventListener('click', resetForm);
  function refreshLevelSelects() {
    fillSelect($('#subjectLevel'), state.lookups.levels, '— Select level —', $('#subjectLevel').value);
    fillSelect($('#subjectFilterLevel'), state.lookups.levels, 'All levels', $('#subjectFilterLevel').value);
  }
  function renderList() {
    var q = ($('#subjectSearch').value || '').toLowerCase();
    var lvl = $('#subjectFilterLevel').value;
    var rows = state.lookups.subjects.filter(function (r) {
      return (!lvl || String(r.level_id) === String(lvl)) && (!q || (r.name || '').toLowerCase().indexOf(q) >= 0);
    });
    var list = $('#subjectList');
    if (!state.lookups.subjects.length) { list.innerHTML = emptyHtml('📚', 'No subjects yet', 'Add your first subject above. You need at least one level first (Levels tab).'); return; }
    if (!rows.length) { list.innerHTML = emptyHtml('🔍', 'No subjects match', 'Try a different search or level filter.'); return; }
    list.innerHTML = '<p class="result-count">' + rows.length + ' subject(s)</p><div class="table-wrap"><table class="admin-table">' +
      '<thead><tr><th>Subject</th><th>Level</th><th>Slug</th><th>Sort</th><th>Actions</th></tr></thead><tbody>' +
      rows.map(function (r) {
        return '<tr><td><strong>' + esc(r.icon || '') + ' ' + esc(r.name) + '</strong>' +
          (r.description ? '<div class="muted small">' + esc(r.description) + '</div>' : '') + '</td><td>' +
          esc(lookupName('levels', r.level_id)) + '</td><td><code class="inline">' + esc(r.slug) + '</code></td><td>' +
          esc(r.sort_order) + '</td><td class="row-actions"><button class="btn btn-ghost btn-sm" type="button" data-edit="' + esc(r.id) + '">Edit</button>' +
          '<button class="btn btn-danger btn-sm" type="button" data-del="' + esc(r.id) + '">Delete</button></td></tr>';
      }).join('') + '</tbody></table></div>';
    $$('[data-edit]', list).forEach(function (b) { b.addEventListener('click', function () {
      var r = state.lookups.subjects.filter(function (x) { return String(x.id) === b.dataset.edit; })[0]; if (!r) return;
      state.editSubjectId = r.id;
      $('#subjectLevel').value = r.level_id || ''; nameEl.value = r.name || '';
      slugEl.value = r.slug || ''; slugEl.dataset.touched = '1';
      $('#subjectIcon').value = r.icon || ''; $('#subjectDesc').value = r.description || '';
      $('#subjectSort').value = r.sort_order || 0;
      $('#subjectFormTitle').textContent = 'Edit subject: ' + r.name;
      $('#subjectCancel').classList.remove('hidden'); nameEl.focus();
    }); });
    $$('[data-del]', list).forEach(function (b) { b.addEventListener('click', async function () {
      var r = state.lookups.subjects.filter(function (x) { return String(x.id) === b.dataset.del; })[0];
      if (!confirm('Delete subject "' + (r ? r.name : '') + '"? Its chapters and questions may block deletion.')) return;
      try { await API.adminDelete('subjects', b.dataset.del); }
      catch (e) { showMsg($('#subjectMsg'), 'err', 'Delete failed: ' + errText(e)); return; }
      showMsg($('#subjectMsg'), 'ok', 'Subject deleted.'); resetForm();
      await loadLookups(); refreshLevelSelects(); renderList();
    }); });
  }
  $('#subjectSearch').addEventListener('input', renderList);
  $('#subjectFilterLevel').addEventListener('change', renderList);
  $('#subjectForm').addEventListener('submit', async function (ev) {
    ev.preventDefault(); clearFieldErrors(ev.target); clearMsg($('#subjectMsg'));
    var levelId = $('#subjectLevel').value, name = nameEl.value.trim(), slug = slugify(slugEl.value || name);
    if (!levelId) { fieldError($('#subjectLevel'), 'Choose a level first (add one in the Levels tab if empty).'); return; }
    if (!name) { fieldError(nameEl, 'Subject name is required.'); return; }
    if (!slug) { fieldError(slugEl, 'Slug is required.'); return; }
    var payload = { level_id: levelId, name: name, slug: slug, icon: $('#subjectIcon').value.trim() || null,
      description: $('#subjectDesc').value.trim() || null, sort_order: Number($('#subjectSort').value) || 0 };
    var btn = $('#subjectSave'); setBusy(btn, true, 'Saving…');
    try {
      if (state.editSubjectId) await API.adminUpdate('subjects', state.editSubjectId, payload);
      else await API.adminCreate('subjects', payload);
      showMsg($('#subjectMsg'), 'ok', state.editSubjectId ? 'Subject updated.' : 'Subject added.');
      resetForm(); await loadLookups(); refreshLevelSelects(); renderList();
    } catch (e) { showMsg($('#subjectMsg'), 'err', 'Save failed: ' + errText(e)); }
    finally { setBusy(btn, false); }
  });
  await loadLookups(); refreshLevelSelects(); renderList();
};

/* ---------- Chapters & Topics ---------- */
SECTION_LOADERS.chapters = async function () {
  var body = $('#chaptersBody');
  body.innerHTML =
    '<div class="card"><h3>1 · Pick a subject</h3><div id="chapterMsg" class="msg" role="alert"></div>' +
    '<div class="field"><label for="chSubject">Subject</label><select id="chSubject" aria-label="Subject for chapters"></select></div>' +
    '<h3 id="chapterFormTitle">Add a chapter</h3><form id="chapterForm" novalidate><div class="form-grid">' +
    '<div class="field"><label for="chapterName">Chapter name *</label><input id="chapterName" type="text" placeholder="e.g. Algebra" required></div>' +
    '<div class="field"><label for="chapterSlug">Slug *</label><input id="chapterSlug" type="text" placeholder="auto from name"><span class="hint">Used in CSV import (chapter_slug).</span></div>' +
    '<div class="field"><label for="chapterSort">Sort order</label><input id="chapterSort" type="number" value="0"></div></div>' +
    '<div class="btn-row"><button class="btn btn-pri" id="chapterSave" type="submit">Save chapter</button>' +
    '<button class="btn btn-ghost hidden" id="chapterCancel" type="button">Cancel editing</button></div></form>' +
    '<div id="chapterList" style="margin-top:18px"></div></div>' +
    '<div class="card"><h3>2 · Topics in a chapter</h3><div id="topicMsg" class="msg" role="alert"></div>' +
    '<div class="field"><label for="tpChapter">Chapter</label><select id="tpChapter" aria-label="Chapter for topics"></select></div>' +
    '<h3 id="topicFormTitle">Add a topic</h3><form id="topicForm" novalidate><div class="form-grid">' +
    '<div class="field"><label for="topicName">Topic name *</label><input id="topicName" type="text" placeholder="e.g. Linear Equations" required></div>' +
    '<div class="field"><label for="topicSlug">Slug *</label><input id="topicSlug" type="text" placeholder="auto from name"></div>' +
    '<div class="field"><label for="topicSort">Sort order</label><input id="topicSort" type="number" value="0"></div></div>' +
    '<div class="btn-row"><button class="btn btn-pri" id="topicSave" type="submit">Save topic</button>' +
    '<button class="btn btn-ghost hidden" id="topicCancel" type="button">Cancel editing</button></div></form>' +
    '<div id="topicList" style="margin-top:18px"></div></div>';
  autoSlug($('#chapterName'), $('#chapterSlug'));
  autoSlug($('#topicName'), $('#topicSlug'));
  function chaptersOfSubject() {
    var sid = $('#chSubject').value;
    return state.lookups.chapters.filter(function (c) { return String(c.subject_id) === String(sid); });
  }
  function renderChapters() {
    var list = $('#chapterList'), sid = $('#chSubject').value;
    fillSelect($('#tpChapter'), chaptersOfSubject(), sid ? '— Select chapter —' : '— Pick a subject first —', $('#tpChapter').value);
    if (!sid) { list.innerHTML = emptyHtml('🗂️', 'Pick a subject', 'Choose a subject above to see and add its chapters.'); renderTopics(); return; }
    var rows = chaptersOfSubject();
    if (!rows.length) { list.innerHTML = emptyHtml('🗂️', 'No chapters yet', 'Add the first chapter for this subject above.'); renderTopics(); return; }
    list.innerHTML = '<div class="table-wrap"><table class="admin-table"><thead><tr><th>Chapter</th><th>Slug</th><th>Sort</th><th>Actions</th></tr></thead><tbody>' +
      rows.map(function (r) {
        return '<tr><td><strong>' + esc(r.name) + '</strong></td><td><code class="inline">' + esc(r.slug) + '</code></td><td>' + esc(r.sort_order) +
          '</td><td class="row-actions"><button class="btn btn-ghost btn-sm" type="button" data-cedit="' + esc(r.id) + '">Edit</button>' +
          '<button class="btn btn-danger btn-sm" type="button" data-cdel="' + esc(r.id) + '">Delete</button></td></tr>';
      }).join('') + '</tbody></table></div>';
    $$('[data-cedit]', list).forEach(function (b) { b.addEventListener('click', function () {
      var r = rows.filter(function (x) { return String(x.id) === b.dataset.cedit; })[0]; if (!r) return;
      state.editChapterId = r.id;
      $('#chapterName').value = r.name || ''; $('#chapterSlug').value = r.slug || '';
      $('#chapterSlug').dataset.touched = '1'; $('#chapterSort').value = r.sort_order || 0;
      $('#chapterFormTitle').textContent = 'Edit chapter: ' + r.name;
      $('#chapterCancel').classList.remove('hidden'); $('#chapterName').focus();
    }); });
    $$('[data-cdel]', list).forEach(function (b) { b.addEventListener('click', async function () {
      var r = rows.filter(function (x) { return String(x.id) === b.dataset.cdel; })[0];
      if (!confirm('Delete chapter "' + (r ? r.name : '') + '"? Its topics and questions may block deletion.')) return;
      try { await API.adminDelete('chapters', b.dataset.cdel); }
      catch (e) { showMsg($('#chapterMsg'), 'err', 'Delete failed: ' + errText(e)); return; }
      showMsg($('#chapterMsg'), 'ok', 'Chapter deleted.');
      await loadLookups(); renderChapters();
    }); });
    renderTopics();
  }
  function renderTopics() {
    var list = $('#topicList'), cid = $('#tpChapter').value;
    if (!cid) { list.innerHTML = emptyHtml('📌', 'Pick a chapter', 'Choose a chapter above to see and add its topics.'); return; }
    var rows = state.lookups.topics.filter(function (t) { return String(t.chapter_id) === String(cid); });
    if (!rows.length) { list.innerHTML = emptyHtml('📌', 'No topics yet', 'Add the first topic for this chapter above.'); return; }
    list.innerHTML = '<div class="table-wrap"><table class="admin-table"><thead><tr><th>Topic</th><th>Slug</th><th>Sort</th><th>Actions</th></tr></thead><tbody>' +
      rows.map(function (r) {
        return '<tr><td><strong>' + esc(r.name) + '</strong></td><td><code class="inline">' + esc(r.slug) + '</code></td><td>' + esc(r.sort_order) +
          '</td><td class="row-actions"><button class="btn btn-ghost btn-sm" type="button" data-tedit="' + esc(r.id) + '">Edit</button>' +
          '<button class="btn btn-danger btn-sm" type="button" data-tdel="' + esc(r.id) + '">Delete</button></td></tr>';
      }).join('') + '</tbody></table></div>';
    $$('[data-tedit]', list).forEach(function (b) { b.addEventListener('click', function () {
      var r = rows.filter(function (x) { return String(x.id) === b.dataset.tedit; })[0]; if (!r) return;
      state.editTopicId = r.id;
      $('#topicName').value = r.name || ''; $('#topicSlug').value = r.slug || '';
      $('#topicSlug').dataset.touched = '1'; $('#topicSort').value = r.sort_order || 0;
      $('#topicFormTitle').textContent = 'Edit topic: ' + r.name;
      $('#topicCancel').classList.remove('hidden'); $('#topicName').focus();
    }); });
    $$('[data-tdel]', list).forEach(function (b) { b.addEventListener('click', async function () {
      var r = rows.filter(function (x) { return String(x.id) === b.dataset.tdel; })[0];
      if (!confirm('Delete topic "' + (r ? r.name : '') + '"?')) return;
      try { await API.adminDelete('topics', b.dataset.tdel); }
      catch (e) { showMsg($('#topicMsg'), 'err', 'Delete failed: ' + errText(e)); return; }
      showMsg($('#topicMsg'), 'ok', 'Topic deleted.');
      await loadLookups(); renderTopics();
    }); });
  }
  function resetChapter() {
    state.editChapterId = null; $('#chapterForm').reset(); $('#chapterSort').value = 0;
    delete $('#chapterSlug').dataset.touched;
    $('#chapterFormTitle').textContent = 'Add a chapter'; $('#chapterCancel').classList.add('hidden');
  }
  function resetTopic() {
    state.editTopicId = null; $('#topicForm').reset(); $('#topicSort').value = 0;
    delete $('#topicSlug').dataset.touched;
    $('#topicFormTitle').textContent = 'Add a topic'; $('#topicCancel').classList.add('hidden');
  }
  $('#chapterCancel').addEventListener('click', resetChapter);
  $('#topicCancel').addEventListener('click', resetTopic);
  $('#chSubject').addEventListener('change', function () { resetChapter(); renderChapters(); });
  $('#tpChapter').addEventListener('change', function () { resetTopic(); renderTopics(); });
  $('#chapterForm').addEventListener('submit', async function (ev) {
    ev.preventDefault(); clearFieldErrors(ev.target); clearMsg($('#chapterMsg'));
    var sid = $('#chSubject').value, name = $('#chapterName').value.trim(), slug = slugify($('#chapterSlug').value || name);
    if (!sid) { fieldError($('#chSubject'), 'Pick a subject first.'); return; }
    if (!name) { fieldError($('#chapterName'), 'Chapter name is required.'); return; }
    if (!slug) { fieldError($('#chapterSlug'), 'Slug is required.'); return; }
    var payload = { subject_id: sid, name: name, slug: slug, sort_order: Number($('#chapterSort').value) || 0 };
    var btn = $('#chapterSave'); setBusy(btn, true, 'Saving…');
    try {
      if (state.editChapterId) await API.adminUpdate('chapters', state.editChapterId, payload);
      else await API.adminCreate('chapters', payload);
      showMsg($('#chapterMsg'), 'ok', state.editChapterId ? 'Chapter updated.' : 'Chapter added.');
      resetChapter(); await loadLookups(); renderChapters();
    } catch (e) { showMsg($('#chapterMsg'), 'err', 'Save failed: ' + errText(e)); }
    finally { setBusy(btn, false); }
  });
  $('#topicForm').addEventListener('submit', async function (ev) {
    ev.preventDefault(); clearFieldErrors(ev.target); clearMsg($('#topicMsg'));
    var cid = $('#tpChapter').value, name = $('#topicName').value.trim(), slug = slugify($('#topicSlug').value || name);
    if (!cid) { fieldError($('#tpChapter'), 'Pick a chapter first.'); return; }
    if (!name) { fieldError($('#topicName'), 'Topic name is required.'); return; }
    if (!slug) { fieldError($('#topicSlug'), 'Slug is required.'); return; }
    var payload = { chapter_id: cid, name: name, slug: slug, sort_order: Number($('#topicSort').value) || 0 };
    var btn = $('#topicSave'); setBusy(btn, true, 'Saving…');
    try {
      if (state.editTopicId) await API.adminUpdate('topics', state.editTopicId, payload);
      else await API.adminCreate('topics', payload);
      showMsg($('#topicMsg'), 'ok', state.editTopicId ? 'Topic updated.' : 'Topic added.');
      resetTopic(); await loadLookups(); renderTopics();
    } catch (e) { showMsg($('#topicMsg'), 'err', 'Save failed: ' + errText(e)); }
    finally { setBusy(btn, false); }
  });
  await loadLookups();
  var subjRows = state.lookups.subjects.map(function (s) {
    return { id: s.id, name: s.name + ' (' + lookupName('levels', s.level_id) + ')' };
  });
  fillSelect($('#chSubject'), subjRows, '— Select subject —');
  renderChapters();
};

/* ---------- Questions ---------- */
function linesOf(v) {
  return String(v || '').split('\n').map(function (s) { return s.trim(); }).filter(Boolean);
}
SECTION_LOADERS.questions = async function () {
  var body = $('#questionsBody');
  var typeOpts = Q_TYPES.map(function (t) { return '<option value="' + t[0] + '">' + esc(t[1]) + '</option>'; }).join('');
  var diffOpts = DIFFICULTIES.map(function (d) { return '<option value="' + d + '">' + d + '</option>'; }).join('');
  body.innerHTML =
    '<div class="card"><h3 id="qFormTitle">Add a question</h3><div id="qMsg" class="msg" role="alert"></div>' +
    '<form id="qForm" novalidate>' +
    '<div class="form-grid">' +
    '<div class="field"><label for="qType">Question type *</label><select id="qType" aria-label="Question type">' + typeOpts + '</select></div>' +
    '<div class="field"><label for="qDifficulty">Difficulty *</label><select id="qDifficulty" aria-label="Difficulty">' + diffOpts + '</select></div>' +
    '<div class="field"><label for="qMarks">Marks *</label><input id="qMarks" type="number" min="0" step="0.25" value="1"></div>' +
    '<div class="field wide"><label for="qStem">Question (stem) *</label><textarea id="qStem" rows="3" placeholder="Write the question here…" required></textarea></div>' +
    '</div>' +
    '<div id="qTypeFields"></div>' +
    '<div class="field"><label for="qExplanation">Explanation *</label>' +
    '<textarea id="qExplanation" rows="3" placeholder="Why is the correct answer right? Students see this after answering." required></textarea>' +
    '<span class="hint">Required for every question — this is how students learn from mistakes.</span></div>' +
    '<div class="form-grid">' +
    '<div class="field"><label for="qImageFile">Question image (upload)</label>' +
    '<input id="qImageFile" type="file" accept="image/*" aria-label="Upload question image">' +
    '<span class="hint">Optional. Needed for Picture MCQ. Uploads when you pick the file.</span></div>' +
    '<div class="field"><label for="qImageUrl">…or paste image URL</label>' +
    '<input id="qImageUrl" type="url" placeholder="https://…" aria-label="Image URL"></div>' +
    '</div><div id="qImagePreview"></div>' +
    '<h3>Organise this question</h3>' + organizeFieldsHtml('q') +
    '<label class="check-row"><input id="qPublished" type="checkbox"> Published (students can see it in quizzes)</label>' +
    '<div class="btn-row"><button class="btn btn-pri" id="qSave" type="submit">Save question</button>' +
    '<button class="btn btn-ghost hidden" id="qCancel" type="button">Cancel editing</button></div></form></div>' +
    '<div class="card"><h3>Question bank</h3>' +
    '<div class="toolbar">' +
    '<div class="field grow"><label for="qfSearch">Search</label><input id="qfSearch" type="search" placeholder="Search question text…" aria-label="Search questions"></div>' +
    '<div class="field"><label for="qfLevel">Level</label><select id="qfLevel" aria-label="Filter by level"></select></div>' +
    '<div class="field"><label for="qfSubject">Subject</label><select id="qfSubject" aria-label="Filter by subject"></select></div>' +
    '<div class="field"><label for="qfChapter">Chapter</label><select id="qfChapter" aria-label="Filter by chapter"></select></div>' +
    '<div class="field"><label for="qfDifficulty">Difficulty</label><select id="qfDifficulty" aria-label="Filter by difficulty"><option value="">All</option>' + diffOpts + '</select></div>' +
    '<div class="field"><label for="qfType">Type</label><select id="qfType" aria-label="Filter by type"><option value="">All</option>' + typeOpts + '</select></div>' +
    '<div class="field"><label for="qfPublished">Status</label><select id="qfPublished" aria-label="Filter by published status">' +
    '<option value="">All</option><option value="true">Published</option><option value="false">Draft</option></select></div>' +
    '<button class="btn btn-pri btn-sm" id="qfApply" type="button">Apply filters</button></div>' +
    '<div id="qList"><p class="admin-loading">Loading…</p></div></div>';

  wireCascade('q');
  $('#qDifficulty').value = 'Medium';

  function renderTypeFields(preset) {
    preset = preset || {};
    var type = $('#qType').value, box = $('#qTypeFields'), h = '';
    if (type === 'mcq' || type === 'picture') {
      var opts = Array.isArray(preset.options) ? preset.options : [];
      var correct = preset.correct_answer && typeof preset.correct_answer.index === 'number' ? preset.correct_answer.index : -1;
      h = '<div class="field"><label>Options * <span class="muted">(tick the correct one)</span></label>';
      ['A', 'B', 'C', 'D'].forEach(function (letter, i) {
        h += '<div class="opt-row"><span class="opt-letter" aria-hidden="true">' + letter + '</span>' +
          '<input type="text" id="qOpt' + i + '" placeholder="Option ' + letter + '" aria-label="Option ' + letter + '" value="' + esc(opts[i] || '') + '">' +
          '<input type="radio" name="qCorrect" id="qCorrect' + i + '" value="' + i + '"' + (correct === i ? ' checked' : '') + ' aria-label="Option ' + letter + ' is correct">' +
          '<label class="correct-lbl" for="qCorrect' + i + '">Correct</label></div>';
      });
      h += '<span class="ferr" id="qOptErr"></span></div>';
    } else if (type === 'true_false') {
      var val = preset.correct_answer && typeof preset.correct_answer.value === 'boolean' ? String(preset.correct_answer.value) : '';
      h = '<div class="field"><label for="qTf">Correct answer *</label><select id="qTf" aria-label="Correct answer">' +
        '<option value="">— Select —</option><option value="true"' + (val === 'true' ? ' selected' : '') + '>True</option>' +
        '<option value="false"' + (val === 'false' ? ' selected' : '') + '>False</option></select></div>';
    } else if (type === 'fill_blank' || type === 'one_word') {
      var acc = preset.correct_answer && Array.isArray(preset.correct_answer.accepted) ? preset.correct_answer.accepted.join('\n') : '';
      h = '<div class="field"><label for="qAccepted">Accepted answer(s) *</label>' +
        '<textarea id="qAccepted" rows="3" placeholder="One accepted answer per line">' + esc(acc) + '</textarea>' +
        '<span class="hint">One per line. Add spelling variants students might type.</span></div>';
    } else if (type === 'matching') {
      var mo = preset.options || {};
      var left = Array.isArray(mo.left) ? mo.left.join('\n') : '';
      var right = Array.isArray(mo.right) ? mo.right.join('\n') : '';
      h = '<div class="form-grid">' +
        '<div class="field"><label for="qLeft">Left items *</label><textarea id="qLeft" rows="4" placeholder="One item per line">' + esc(left) + '</textarea></div>' +
        '<div class="field"><label for="qRight">Right items *</label><textarea id="qRight" rows="4" placeholder="One item per line">' + esc(right) + '</textarea></div></div>' +
        '<button class="btn btn-ghost btn-sm" id="qBuildPairs" type="button">Build pair mapping ↓</button>' +
        '<div id="qPairs" style="margin-top:14px"></div>';
    }
    box.innerHTML = h;
    if (type === 'matching') {
      $('#qBuildPairs').addEventListener('click', function () { buildPairs(preset.correct_answer); });
      if (left && right) buildPairs(preset.correct_answer);
    }
  }
  function buildPairs(correctAnswer) {
    var left = linesOf($('#qLeft').value), right = linesOf($('#qRight').value), box = $('#qPairs');
    if (!left.length || !right.length) {
      box.innerHTML = '<div class="warn-box">Write left and right items first (one per line), then build the mapping.</div>';
      return;
    }
    var pairs = correctAnswer && Array.isArray(correctAnswer.pairs) ? correctAnswer.pairs : [];
    box.innerHTML = '<div class="field"><label>Correct pairs *</label>' + left.map(function (item, i) {
      var sel = -1;
      pairs.forEach(function (pr) { if (pr && pr[0] === i) sel = pr[1]; });
      return '<div class="pair-row"><select aria-label="Left item ' + (i + 1) + '" disabled><option>' + esc(item) + '</option></select>' +
        '<span class="pair-arrow" aria-hidden="true">→</span>' +
        '<select id="qPair' + i + '" aria-label="Correct match for ' + esc(item) + '"><option value="">— Choose match —</option>' +
        right.map(function (r, j) { return '<option value="' + j + '"' + (sel === j ? ' selected' : '') + '>' + esc(r) + '</option>'; }).join('') +
        '</select></div>';
    }).join('') + '</div>';
  }
  $('#qType').addEventListener('change', function () { renderTypeFields(); });
  renderTypeFields();

  function showImagePreview(url) {
    $('#qImagePreview').innerHTML = url
      ? '<img class="img-preview" src="' + esc(url) + '" alt="Question image preview">'
      : '';
  }
  $('#qImageUrl').addEventListener('input', function () { showImagePreview(this.value.trim()); });
  $('#qImageFile').addEventListener('change', async function () {
    var file = this.files && this.files[0];
    if (!file) return;
    clearMsg($('#qMsg'));
    this.disabled = true;
    try {
      var res = await API.uploadQuestionImage(file);
      var url = res && (res.url || res.publicUrl || res.public_url);
      if (!url) throw new Error('Upload finished but no image URL was returned.');
      $('#qImageUrl').value = url;
      showImagePreview(url);
      showMsg($('#qMsg'), 'ok', 'Image uploaded.');
    } catch (e) {
      showMsg($('#qMsg'), 'err', 'Image upload failed: ' + errText(e) + ' You can paste an image URL instead.');
    } finally { this.disabled = false; }
  });

  function resetForm() {
    state.editQuestionId = null;
    $('#qForm').reset();
    $('#qType').value = 'mcq'; $('#qDifficulty').value = 'Medium'; $('#qMarks').value = 1;
    renderTypeFields(); showImagePreview('');
    setOrganize('q', {});
    $('#qFormTitle').textContent = 'Add a question';
    $('#qCancel').classList.add('hidden');
    clearFieldErrors($('#qForm'));
  }
  $('#qCancel').addEventListener('click', resetForm);

  function readTypeData() {
    /* returns {options, correct_answer} or throws Error with .fieldId */
    var type = $('#qType').value;
    function fail(msg, fieldId) { var e = new Error(msg); e.fieldId = fieldId; throw e; }
    if (type === 'mcq' || type === 'picture') {
      var opts = [0, 1, 2, 3].map(function (i) { return $('#qOpt' + i).value.trim(); });
      for (var i = 0; i < 4; i++) if (!opts[i]) fail('All 4 options are required for MCQ / Picture questions.', 'qOpt' + i);
      var picked = $('input[name="qCorrect"]:checked');
      if (!picked) fail('Tick the correct option.', 'qOpt0');
      return { options: opts, correct_answer: { index: Number(picked.value) } };
    }
    if (type === 'true_false') {
      var v = $('#qTf').value;
      if (v !== 'true' && v !== 'false') fail('Select whether the correct answer is True or False.', 'qTf');
      return { options: [], correct_answer: { value: v === 'true' } };
    }
    if (type === 'fill_blank' || type === 'one_word') {
      var acc = linesOf($('#qAccepted').value);
      if (!acc.length) fail('Write at least one accepted answer (one per line).', 'qAccepted');
      return { options: [], correct_answer: { accepted: acc } };
    }
    if (type === 'matching') {
      var left = linesOf($('#qLeft').value), right = linesOf($('#qRight').value);
      if (left.length < 2) fail('Matching needs at least 2 left items (one per line).', 'qLeft');
      if (right.length < 2) fail('Matching needs at least 2 right items (one per line).', 'qRight');
      var pairs = [], used = {};
      for (var j = 0; j < left.length; j++) {
        var sel = $('#qPair' + j);
        if (!sel) fail('Click "Build pair mapping" and choose a match for every left item.', 'qLeft');
        if (sel.value === '') fail('Choose a match for "' + left[j] + '" — every pair must be complete.', 'qPair' + j);
        if (used[sel.value]) fail('Each right item can be matched only once. Check the pairs.', 'qPair' + j);
        used[sel.value] = true;
        pairs.push([j, Number(sel.value)]);
      }
      return { options: { left: left, right: right }, correct_answer: { pairs: pairs } };
    }
    fail('Unknown question type.', 'qType');
  }

  $('#qForm').addEventListener('submit', async function (ev) {
    ev.preventDefault(); clearFieldErrors(ev.target); clearMsg($('#qMsg'));
    var stem = $('#qStem').value.trim();
    if (!stem) { fieldError($('#qStem'), 'Question text (stem) is required.'); $('#qStem').focus(); return; }
    var explanation = $('#qExplanation').value.trim();
    if (!explanation) { fieldError($('#qExplanation'), 'Explanation is required for every question.'); $('#qExplanation').focus(); return; }
    var marks = Number($('#qMarks').value);
    if (!(marks > 0)) { fieldError($('#qMarks'), 'Marks must be more than 0.'); return; }
    var typeData;
    try { typeData = readTypeData(); }
    catch (e) {
      if (e.fieldId && $('#' + e.fieldId)) fieldError($('#' + e.fieldId), e.message);
      showMsg($('#qMsg'), 'err', e.message);
      return;
    }
    var org = readOrganize('q');
    var payload = {
      type: $('#qType').value, stem: stem,
      options: typeData.options, correct_answer: typeData.correct_answer,
      explanation: explanation,
      image_url: $('#qImageUrl').value.trim() || null,
      level_id: org.level_id, curriculum_id: org.curriculum_id, program_id: org.program_id,
      subject_id: org.subject_id, chapter_id: org.chapter_id, topic_id: org.topic_id,
      difficulty: $('#qDifficulty').value, marks: marks,
      is_published: $('#qPublished').checked
    };
    var btn = $('#qSave'); setBusy(btn, true, 'Saving…');
    try {
      if (state.editQuestionId) await API.adminUpdate('questions', state.editQuestionId, payload);
      else await API.adminCreate('questions', payload);
      showMsg($('#qMsg'), 'ok', state.editQuestionId ? 'Question updated.' : 'Question added.');
      resetForm(); await renderList();
    } catch (e) { showMsg($('#qMsg'), 'err', 'Save failed: ' + errText(e)); }
    finally { setBusy(btn, false); }
  });

  async function renderList() {
    var list = $('#qList');
    list.innerHTML = '<p class="admin-loading">Loading questions…</p>';
    var filters = { limit: 100 };
    var search = $('#qfSearch').value.trim();
    if (search) filters.search = search;
    if ($('#qfLevel').value) filters.level_id = $('#qfLevel').value;
    if ($('#qfSubject').value) filters.subject_id = $('#qfSubject').value;
    if ($('#qfChapter').value) filters.chapter_id = $('#qfChapter').value;
    if ($('#qfDifficulty').value) filters.difficulty = $('#qfDifficulty').value;
    if ($('#qfType').value) filters.type = $('#qfType').value;
    if ($('#qfPublished').value !== '') filters.is_published = $('#qfPublished').value === 'true';
    var rows = asArray(await API.adminList('questions', filters));
    /* Client-side safety filter in case the backend ignores a filter. */
    rows = rows.filter(function (r) {
      if (filters.search && (r.stem || '').toLowerCase().indexOf(filters.search.toLowerCase()) < 0) return false;
      if (filters.level_id && String(r.level_id) !== String(filters.level_id)) return false;
      if (filters.subject_id && String(r.subject_id) !== String(filters.subject_id)) return false;
      if (filters.chapter_id && String(r.chapter_id) !== String(filters.chapter_id)) return false;
      if (filters.difficulty && r.difficulty !== filters.difficulty) return false;
      if (filters.type && r.type !== filters.type) return false;
      if (typeof filters.is_published === 'boolean' && !!r.is_published !== filters.is_published) return false;
      return true;
    }).slice(0, 100);
    state.questionsCache = rows;
    if (!rows.length) {
      list.innerHTML = emptyHtml('❓', 'No questions found',
        'No questions match these filters. Add your first question above, or import from CSV in Import / Export.');
      return;
    }
    list.innerHTML = '<p class="result-count">Showing ' + rows.length + ' question(s) (max 100 — use filters to narrow down)</p>' +
      '<div class="table-wrap"><table class="admin-table"><thead><tr><th>Question</th><th>Type</th><th>Subject / Chapter</th><th>Difficulty</th><th>Status</th><th>Actions</th></tr></thead><tbody>' +
      rows.map(function (r) {
        return '<tr><td><strong>' + esc(r.stem) + '</strong>' +
          (r.image_url ? '<div><img class="img-preview" style="max-width:140px" src="' + esc(r.image_url) + '" alt=""></div>' : '') +
          '</td><td>' + esc(typeLabel(r.type)) + '</td><td>' + esc(lookupName('subjects', r.subject_id)) +
          '<div class="muted small">' + esc(lookupName('chapters', r.chapter_id)) + '</div></td><td>' +
          badgeForDifficulty(r.difficulty) + '</td><td>' +
          (r.is_published ? '<span class="badge b-pub">Published</span>' : '<span class="badge b-draft">Draft</span>') +
          '</td><td class="row-actions"><button class="btn btn-ghost btn-sm" type="button" data-qedit="' + esc(r.id) + '">Edit</button>' +
          '<button class="btn btn-danger btn-sm" type="button" data-qdel="' + esc(r.id) + '">Delete</button></td></tr>';
      }).join('') + '</tbody></table></div>';
    $$('[data-qedit]', list).forEach(function (b) { b.addEventListener('click', function () {
      var r = state.questionsCache.filter(function (x) { return String(x.id) === b.dataset.qedit; })[0];
      if (!r) return;
      state.editQuestionId = r.id;
      $('#qType').value = r.type || 'mcq';
      renderTypeFields(r);
      $('#qStem').value = r.stem || '';
      $('#qExplanation').value = r.explanation || '';
      $('#qDifficulty').value = r.difficulty || 'Medium';
      $('#qMarks').value = r.marks != null ? r.marks : 1;
      $('#qImageUrl').value = r.image_url || '';
      showImagePreview(r.image_url || '');
      $('#qPublished').checked = !!r.is_published;
      setOrganize('q', r);
      $('#qFormTitle').textContent = 'Edit question';
      $('#qCancel').classList.remove('hidden');
      $('#qStem').focus();
      $('#qFormTitle').scrollIntoView({ behavior: 'smooth' });
    }); });
    $$('[data-qdel]', list).forEach(function (b) { b.addEventListener('click', async function () {
      var r = state.questionsCache.filter(function (x) { return String(x.id) === b.dataset.qdel; })[0];
      if (!confirm('Delete this question?\n\n"' + (r ? r.stem : '') + '"')) return;
      try { await API.adminDelete('questions', b.dataset.qdel); }
      catch (e) { showMsg($('#qMsg'), 'err', 'Delete failed: ' + errText(e)); return; }
      showMsg($('#qMsg'), 'ok', 'Question deleted.');
      if (String(state.editQuestionId) === b.dataset.qdel) resetForm();
      await renderList();
    }); });
  }
  $('#qfApply').addEventListener('click', function () {
    renderList().catch(function (e) { showMsg($('#qMsg'), 'err', 'Could not load questions: ' + errText(e)); });
  });
  $('#qfSearch').addEventListener('keydown', function (ev) { if (ev.key === 'Enter') { ev.preventDefault(); $('#qfApply').click(); } });
  $('#qfSubject').addEventListener('change', function () {
    var sid = this.value;
    fillSelect($('#qfChapter'),
      sid ? state.lookups.chapters.filter(function (c) { return String(c.subject_id) === String(sid); }) : state.lookups.chapters,
      'All chapters');
  });
  await loadLookups();
  fillSelect($('#qfLevel'), state.lookups.levels, 'All levels');
  fillSelect($('#qfSubject'), state.lookups.subjects, 'All subjects');
  fillSelect($('#qfChapter'), state.lookups.chapters, 'All chapters');
  /* refresh organize selects now that lookups are fresh */
  setOrganize('q', readOrganize('q'));
  await renderList();
};

/* ---------- Quizzes ---------- */
var QUIZ_TYPES = [
  ['quick', 'Quick Quiz (10 questions)', 10], ['standard', 'Standard Quiz (20 questions)', 20],
  ['chapter', 'Chapter Test (25 questions)', 25], ['topic', 'Topic Quiz (30 questions)', 30],
  ['midterm', 'Midterm (50 questions)', 50], ['mock', 'Full Mock (100 questions)', 100],
  ['daily', 'Daily Quiz', null], ['custom', 'Custom', null]
];
SECTION_LOADERS.quizzes = async function () {
  var body = $('#quizzesBody');
  var diffOpts = DIFFICULTIES.map(function (d) { return '<option value="' + d + '">' + d + '</option>'; }).join('');
  body.innerHTML =
    '<div class="card"><h3 id="quizFormTitle">Create a quiz</h3><div id="quizMsg" class="msg" role="alert"></div>' +
    '<form id="quizForm" novalidate><div class="form-grid">' +
    '<div class="field"><label for="quizTitle">Title *</label><input id="quizTitle" type="text" placeholder="e.g. Class 10 Algebra — Chapter Test" required></div>' +
    '<div class="field"><label for="quizSlug">Slug *</label><input id="quizSlug" type="text" placeholder="auto from title"></div>' +
    '<div class="field"><label for="quizType">Quiz type *</label><select id="quizType" aria-label="Quiz type">' +
      QUIZ_TYPES.map(function (t) { return '<option value="' + t[0] + '">' + esc(t[1]) + '</option>'; }).join('') + '</select>' +
      '<span class="hint">Choosing a type sets the question count preset — you can still change it.</span></div>' +
    '<div class="field"><label for="quizTotal">Total questions *</label><input id="quizTotal" type="number" min="1" value="10"></div>' +
    '<div class="field"><label for="quizDuration">Duration (minutes) *</label><input id="quizDuration" type="number" min="1" value="15"></div>' +
    '<div class="field"><label for="quizPassing">Passing marks *</label><input id="quizPassing" type="number" min="0" step="0.25" value="5">' +
      '<span class="hint">Out of the total marks of the picked questions.</span></div>' +
    '<div class="field"><label for="quizDifficulty">Difficulty</label><select id="quizDifficulty" aria-label="Difficulty"><option value="">Mixed / any</option>' + diffOpts + '</select></div>' +
    '<div class="field wide"><label for="quizDesc">Description</label><textarea id="quizDesc" rows="2" placeholder="What does this quiz cover?"></textarea></div>' +
    '</div><h3>Organise this quiz</h3>' + organizeFieldsHtml('z') +
    '<label class="check-row"><input id="quizPublished" type="checkbox"> Published (students can take it)</label>' +
    '<h3>Pick questions</h3>' +
    '<div class="toolbar">' +
    '<div class="field"><label for="pickSubject">Subject</label><select id="pickSubject" aria-label="Picker subject"></select></div>' +
    '<div class="field"><label for="pickChapter">Chapter</label><select id="pickChapter" aria-label="Picker chapter"></select></div>' +
    '<div class="field"><label for="pickDifficulty">Difficulty</label><select id="pickDifficulty" aria-label="Picker difficulty"><option value="">All</option>' + diffOpts + '</select></div>' +
    '<div class="field"><label for="pickType">Type</label><select id="pickType" aria-label="Picker type"><option value="">All</option>' +
      Q_TYPES.map(function (t) { return '<option value="' + t[0] + '">' + esc(t[1]) + '</option>'; }).join('') + '</select></div>' +
    '<button class="btn btn-ghost btn-sm" id="pickLoad" type="button">Load questions</button></div>' +
    '<p class="small muted">Only <strong>published</strong> questions can be picked. Ticked questions stay selected when you change filters.</p>' +
    '<div id="pickCount"></div><div id="pickList"><p class="admin-loading">Pick filters, then press “Load questions”.</p></div>' +
    '<div class="btn-row"><button class="btn btn-pri" id="quizSave" type="submit">Save quiz</button>' +
    '<button class="btn btn-ghost hidden" id="quizCancel" type="button">Cancel editing</button></div></form></div>' +
    '<div class="card"><h3>All quizzes</h3><div id="quizList"><p class="admin-loading">Loading…</p></div></div>';

  wireCascade('z');
  autoSlug($('#quizTitle'), $('#quizSlug'));
  state.quizSelected = {};

  function selectedIds() { return Object.keys(state.quizSelected).filter(function (k) { return state.quizSelected[k]; }); }
  function renderPickCount() {
    var n = selectedIds().length;
    var total = Number($('#quizTotal').value) || 0;
    var box = $('#pickCount');
    if (n === total && total > 0) box.innerHTML = '<div class="ok-box">✓ ' + n + ' of ' + total + ' questions selected — perfect.</div>';
    else box.innerHTML = '<div class="warn-box">⚠ ' + n + ' question(s) selected, but this quiz needs ' + total +
      '. ' + (n < total ? 'Pick ' + (total - n) + ' more.' : 'Remove ' + (n - total) + ' or raise the total.') + '</div>';
  }
  $('#quizTotal').addEventListener('input', renderPickCount);
  $('#quizType').addEventListener('change', function () {
    var preset = null;
    QUIZ_TYPES.forEach(function (t) { if (t[0] === $('#quizType').value) preset = t[2]; });
    if (preset) $('#quizTotal').value = preset;
    renderPickCount();
  });

  async function loadPicker() {
    var box = $('#pickList');
    box.innerHTML = '<p class="admin-loading">Loading published questions…</p>';
    var filters = { is_published: true, limit: 200 };
    if ($('#pickSubject').value) filters.subject_id = $('#pickSubject').value;
    if ($('#pickChapter').value) filters.chapter_id = $('#pickChapter').value;
    if ($('#pickDifficulty').value) filters.difficulty = $('#pickDifficulty').value;
    if ($('#pickType').value) filters.type = $('#pickType').value;
    var rows = asArray(await API.adminList('questions', filters)).filter(function (r) {
      if (!r.is_published) return false;
      if (filters.subject_id && String(r.subject_id) !== String(filters.subject_id)) return false;
      if (filters.chapter_id && String(r.chapter_id) !== String(filters.chapter_id)) return false;
      if (filters.difficulty && r.difficulty !== filters.difficulty) return false;
      if (filters.type && r.type !== filters.type) return false;
      return true;
    }).slice(0, 200);
    if (!rows.length) {
      box.innerHTML = emptyHtml('❓', 'No published questions match',
        'Publish questions first (Questions tab), or widen these filters.');
      renderPickCount();
      return;
    }
    box.innerHTML = '<div class="picker-list" role="group" aria-label="Question picker">' + rows.map(function (r) {
      return '<label class="picker-item"><input type="checkbox" data-pick="' + esc(r.id) + '"' +
        (state.quizSelected[r.id] ? ' checked' : '') + ' aria-label="Include question">' +
        '<span><span class="stem">' + esc(r.stem) + '</span><br>' +
        '<span class="badge b-soon">' + esc(typeLabel(r.type)) + '</span> ' + badgeForDifficulty(r.difficulty) +
        ' <span class="muted small">' + esc(lookupName('subjects', r.subject_id)) + ' · ' +
        esc(lookupName('chapters', r.chapter_id)) + ' · ' + esc(r.marks) + ' mark(s)</span></span></label>';
    }).join('') + '</div>';
    $$('[data-pick]', box).forEach(function (cb) {
      cb.addEventListener('change', function () {
        if (cb.checked) state.quizSelected[cb.dataset.pick] = true;
        else delete state.quizSelected[cb.dataset.pick];
        renderPickCount();
      });
    });
    renderPickCount();
  }
  $('#pickLoad').addEventListener('click', function () {
    loadPicker().catch(function (e) { showMsg($('#quizMsg'), 'err', 'Could not load questions: ' + errText(e)); });
  });
  $('#pickSubject').addEventListener('change', function () {
    var sid = this.value;
    fillSelect($('#pickChapter'),
      sid ? state.lookups.chapters.filter(function (c) { return String(c.subject_id) === String(sid); }) : state.lookups.chapters,
      'All chapters');
  });

  function resetForm() {
    state.editQuizId = null;
    state.quizSelected = {};
    $('#quizForm').reset();
    $('#quizType').value = 'quick'; $('#quizTotal').value = 10;
    $('#quizDuration').value = 15; $('#quizPassing').value = 5;
    delete $('#quizSlug').dataset.touched;
    setOrganize('z', {});
    $('#quizFormTitle').textContent = 'Create a quiz';
    $('#quizCancel').classList.add('hidden');
    clearFieldErrors($('#quizForm'));
    renderPickCount();
    loadPicker().catch(function () {});
  }
  $('#quizCancel').addEventListener('click', resetForm);

  $('#quizForm').addEventListener('submit', async function (ev) {
    ev.preventDefault(); clearFieldErrors(ev.target); clearMsg($('#quizMsg'));
    var title = $('#quizTitle').value.trim(), slug = slugify($('#quizSlug').value || title);
    if (!title) { fieldError($('#quizTitle'), 'Quiz title is required.'); return; }
    if (!slug) { fieldError($('#quizSlug'), 'Slug is required.'); return; }
    var total = Number($('#quizTotal').value), duration = Number($('#quizDuration').value),
        passing = Number($('#quizPassing').value);
    if (!(total >= 1)) { fieldError($('#quizTotal'), 'Total questions must be at least 1.'); return; }
    if (!(duration >= 1)) { fieldError($('#quizDuration'), 'Duration must be at least 1 minute.'); return; }
    if (!(passing >= 0)) { fieldError($('#quizPassing'), 'Passing marks cannot be negative.'); return; }
    var ids = selectedIds();
    if (ids.length !== total &&
        !confirm('You selected ' + ids.length + ' question(s) but the quiz total is ' + total +
                 '. Save anyway? Students will see the selected questions.')) return;
    var org = readOrganize('z');
    var payload = {
      title: title, slug: slug, description: $('#quizDesc').value.trim() || null,
      quiz_type: $('#quizType').value, total_questions: total,
      duration_minutes: duration, passing_marks: passing,
      level_id: org.level_id, curriculum_id: org.curriculum_id, program_id: org.program_id,
      subject_id: org.subject_id, chapter_id: org.chapter_id, topic_id: org.topic_id,
      difficulty: $('#quizDifficulty').value || null,
      is_published: $('#quizPublished').checked
    };
    var btn = $('#quizSave'); setBusy(btn, true, 'Saving…');
    try {
      var saved;
      if (state.editQuizId) saved = await API.adminUpdate('quizzes', state.editQuizId, payload);
      else saved = await API.adminCreate('quizzes', payload);
      var quizId = state.editQuizId || (saved && (saved.id || (saved.row && saved.row.id) || (saved.data && saved.data.id)));
      if (!quizId) throw new Error('Quiz saved but its ID was not returned, so questions could not be attached. Edit the quiz to attach questions.');
      await API.adminSetQuizQuestions(quizId, ids);
      showMsg($('#quizMsg'), 'ok', (state.editQuizId ? 'Quiz updated' : 'Quiz created') +
        ' with ' + ids.length + ' question(s).');
      resetForm(); await renderList();
    } catch (e) { showMsg($('#quizMsg'), 'err', 'Save failed: ' + errText(e)); }
    finally { setBusy(btn, false); }
  });

  async function renderList() {
    var list = $('#quizList');
    list.innerHTML = '<p class="admin-loading">Loading quizzes…</p>';
    var rows = asArray(await API.adminList('quizzes', {}));
    state.quizzesCache = rows;
    if (!rows.length) {
      list.innerHTML = emptyHtml('📝', 'No quizzes yet', 'Create your first quiz above — pick published questions for it.');
      return;
    }
    list.innerHTML = '<div class="table-wrap"><table class="admin-table"><thead><tr><th>Quiz</th><th>Type</th><th>Questions</th><th>Subject</th><th>Status</th><th>Actions</th></tr></thead><tbody>' +
      rows.map(function (r) {
        return '<tr><td><strong>' + esc(r.title) + '</strong><div class="muted small"><code class="inline">' + esc(r.slug) + '</code> · ' +
          esc(r.duration_minutes) + ' min · pass ' + esc(r.passing_marks) + '</div></td><td>' + esc(r.quiz_type) +
          '</td><td>' + esc(r.total_questions) + '</td><td>' + esc(lookupName('subjects', r.subject_id)) + '</td><td>' +
          (r.is_published ? '<span class="badge b-pub">Published</span>' : '<span class="badge b-draft">Draft</span>') +
          '</td><td class="row-actions">' +
          '<button class="btn btn-ghost btn-sm" type="button" data-zedit="' + esc(r.id) + '">Edit</button>' +
          '<button class="btn btn-ghost btn-sm" type="button" data-zpub="' + esc(r.id) + '">' + (r.is_published ? 'Unpublish' : 'Publish') + '</button>' +
          '<button class="btn btn-danger btn-sm" type="button" data-zdel="' + esc(r.id) + '">Delete</button></td></tr>';
      }).join('') + '</tbody></table></div>';
    $$('[data-zedit]', list).forEach(function (b) { b.addEventListener('click', async function () {
      var r = state.quizzesCache.filter(function (x) { return String(x.id) === b.dataset.zedit; })[0];
      if (!r) return;
      state.editQuizId = r.id;
      $('#quizTitle').value = r.title || ''; $('#quizSlug').value = r.slug || '';
      $('#quizSlug').dataset.touched = '1';
      $('#quizDesc').value = r.description || '';
      $('#quizType').value = r.quiz_type || 'custom';
      $('#quizTotal').value = r.total_questions || 10;
      $('#quizDuration').value = r.duration_minutes || 15;
      $('#quizPassing').value = r.passing_marks != null ? r.passing_marks : 0;
      $('#quizDifficulty').value = r.difficulty || '';
      $('#quizPublished').checked = !!r.is_published;
      setOrganize('z', r);
      $('#quizFormTitle').textContent = 'Edit quiz: ' + r.title;
      $('#quizCancel').classList.remove('hidden');
      state.quizSelected = {};
      try {
        var ids = asArray(await API.adminQuizQuestions(r.id));
        ids.forEach(function (id) { state.quizSelected[id && id.question_id ? id.question_id : id] = true; });
      } catch (e) { showMsg($('#quizMsg'), 'err', 'Could not load this quiz’s questions: ' + errText(e)); }
      renderPickCount();
      loadPicker().catch(function () {});
      $('#quizFormTitle').scrollIntoView({ behavior: 'smooth' });
    }); });
    $$('[data-zpub]', list).forEach(function (b) { b.addEventListener('click', async function () {
      var r = state.quizzesCache.filter(function (x) { return String(x.id) === b.dataset.zpub; })[0];
      if (!r) return;
      try {
        await API.adminUpdate('quizzes', r.id, { is_published: !r.is_published });
        showMsg($('#quizMsg'), 'ok', r.is_published ? 'Quiz unpublished (draft).' : 'Quiz published.');
        await renderList();
      } catch (e) { showMsg($('#quizMsg'), 'err', 'Could not change publish status: ' + errText(e)); }
    }); });
    $$('[data-zdel]', list).forEach(function (b) { b.addEventListener('click', async function () {
      var r = state.quizzesCache.filter(function (x) { return String(x.id) === b.dataset.zdel; })[0];
      if (!confirm('Delete quiz "' + (r ? r.title : '') + '"? Student attempts for it may block deletion.')) return;
      try { await API.adminDelete('quizzes', b.dataset.zdel); }
      catch (e) { showMsg($('#quizMsg'), 'err', 'Delete failed: ' + errText(e)); return; }
      showMsg($('#quizMsg'), 'ok', 'Quiz deleted.');
      if (String(state.editQuizId) === b.dataset.zdel) resetForm();
      await renderList();
    }); });
  }

  await loadLookups();
  fillSelect($('#pickSubject'), state.lookups.subjects, 'All subjects');
  fillSelect($('#pickChapter'), state.lookups.chapters, 'All chapters');
  setOrganize('z', readOrganize('z'));
  renderPickCount();
  await renderList();
  loadPicker().catch(function () {});
};

/* ---------- Students ---------- */
SECTION_LOADERS.students = async function () {
  var body = $('#studentsBody');
  body.innerHTML =
    '<div class="card"><div id="studentMsg" class="msg" role="alert"></div>' +
    '<div class="toolbar"><div class="field grow"><label for="studentSearch">Search students</label>' +
    '<input id="studentSearch" type="search" placeholder="Search by name or email…" aria-label="Search students"></div>' +
    '<button class="btn btn-pri btn-sm" id="studentApply" type="button">Search</button></div>' +
    '<p class="small muted">Changing a role to <strong>admin</strong> gives full control of this panel. You cannot demote or deactivate your own account.</p>' +
    '<div id="studentList"><p class="admin-loading">Loading…</p></div></div>';
  async function renderList() {
    var list = $('#studentList');
    list.innerHTML = '<p class="admin-loading">Loading students…</p>';
    var rows = asArray(await API.adminStudents($('#studentSearch').value.trim()));
    if (!rows.length) {
      list.innerHTML = emptyHtml('👥', 'No students found', 'No accounts match this search yet. Registered students will appear here.');
      return;
    }
    list.innerHTML = '<p class="result-count">' + rows.length + ' account(s)</p>' +
      '<div class="table-wrap"><table class="admin-table"><thead><tr><th>Name</th><th>Email</th><th>Level</th><th>Role</th><th>Active</th><th>Joined</th></tr></thead><tbody>' +
      rows.map(function (r) {
        var isSelf = state.profile && String(r.id) === String(state.profile.id);
        return '<tr><td><strong>' + esc(r.full_name || '—') + '</strong>' + (isSelf ? ' <span class="badge b-admin">You</span>' : '') +
          '</td><td>' + esc(r.email || '—') + '</td><td>' + esc(lookupName('levels', r.level_id)) + '</td>' +
          '<td><select data-role="' + esc(r.id) + '" aria-label="Role for ' + esc(r.email || 'student') + '"' + (isSelf ? ' disabled title="You cannot change your own role"' : '') + '>' +
          '<option value="student"' + (r.role !== 'admin' ? ' selected' : '') + '>student</option>' +
          '<option value="admin"' + (r.role === 'admin' ? ' selected' : '') + '>admin</option></select></td>' +
          '<td><label class="check-row" style="padding:0"><input type="checkbox" data-active="' + esc(r.id) + '"' +
          (r.is_active === false ? '' : ' checked') + (isSelf ? ' disabled title="You cannot deactivate yourself"' : '') +
          ' aria-label="Active"> ' + (r.is_active === false ? 'Inactive' : 'Active') + '</label></td>' +
          '<td>' + esc(fmtDate(r.created_at)) + '</td></tr>';
      }).join('') + '</tbody></table></div>';
    $$('[data-role]', list).forEach(function (sel) {
      sel.addEventListener('change', async function () {
        var row = rows.filter(function (x) { return String(x.id) === sel.dataset.role; })[0];
        var next = sel.value;
        if (!confirm('Change role of ' + (row ? (row.email || row.full_name) : 'this account') +
                     ' to "' + next + '"?' + (next === 'admin' ? '\n\nAdmins have full control of questions, quizzes, students and results.' : ''))) {
          sel.value = row ? row.role : 'student';
          return;
        }
        try {
          await API.adminUpdateStudent(sel.dataset.role, { role: next });
          showMsg($('#studentMsg'), 'ok', 'Role updated to ' + next + '.');
          await renderList();
        } catch (e) {
          showMsg($('#studentMsg'), 'err', 'Role change failed: ' + errText(e));
          sel.value = row ? row.role : 'student';
        }
      });
    });
    $$('[data-active]', list).forEach(function (cb) {
      cb.addEventListener('change', async function () {
        var row = rows.filter(function (x) { return String(x.id) === cb.dataset.active; })[0];
        try {
          await API.adminUpdateStudent(cb.dataset.active, { is_active: cb.checked });
          showMsg($('#studentMsg'), 'ok', (row ? (row.email || 'Account') : 'Account') +
            (cb.checked ? ' activated.' : ' deactivated.'));
          await renderList();
        } catch (e) {
          showMsg($('#studentMsg'), 'err', 'Update failed: ' + errText(e));
          cb.checked = !cb.checked;
        }
      });
    });
  }
  $('#studentApply').addEventListener('click', function () {
    renderList().catch(function (e) { showMsg($('#studentMsg'), 'err', 'Could not load students: ' + errText(e)); });
  });
  $('#studentSearch').addEventListener('keydown', function (ev) {
    if (ev.key === 'Enter') { ev.preventDefault(); $('#studentApply').click(); }
  });
  await loadLookups();
  await renderList();
};

/* ---------- CSV helpers ---------- */
function csvEscape(v) {
  var s = v == null ? '' : String(v);
  return /[",\n\r]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s;
}
function rowsToCsv(rows, columns) {
  var cols = columns;
  if (!cols) {
    cols = [];
    rows.forEach(function (r) {
      Object.keys(r || {}).forEach(function (k) { if (cols.indexOf(k) < 0) cols.push(k); });
    });
  }
  var lines = [cols.map(csvEscape).join(',')];
  rows.forEach(function (r) {
    lines.push(cols.map(function (c) {
      var v = r ? r[c] : '';
      if (v != null && typeof v === 'object') v = JSON.stringify(v);
      return csvEscape(v);
    }).join(','));
  });
  return lines.join('\r\n');
}
function downloadCsv(filename, text) {
  var blob = new Blob(['\ufeff' + text], { type: 'text/csv;charset=utf-8' });
  var url = URL.createObjectURL(blob);
  var a = document.createElement('a');
  a.href = url; a.download = filename;
  document.body.appendChild(a); a.click();
  document.body.removeChild(a);
  setTimeout(function () { URL.revokeObjectURL(url); }, 2000);
}
/* CSV parser handling quoted fields, escaped quotes, CRLF and commas in quotes. */
function parseCsv(text) {
  var rows = [], row = [], field = '', inQuotes = false, i, c;
  text = String(text || '').replace(/^\ufeff/, '');
  for (i = 0; i < text.length; i++) {
    c = text[i];
    if (inQuotes) {
      if (c === '"') {
        if (text[i + 1] === '"') { field += '"'; i++; }
        else inQuotes = false;
      } else field += c;
    } else if (c === '"') {
      inQuotes = true;
    } else if (c === ',') {
      row.push(field); field = '';
    } else if (c === '\n' || c === '\r') {
      if (c === '\r' && text[i + 1] === '\n') i++;
      row.push(field); field = '';
      rows.push(row); row = [];
    } else field += c;
  }
  if (field !== '' || row.length) { row.push(field); rows.push(row); }
  return rows.filter(function (r) { return r.some(function (v) { return String(v).trim() !== ''; }); });
}

/* ---------- Results ---------- */
function resultFilters() {
  var f = {};
  if ($('#resFrom').value) f.from = $('#resFrom').value;
  if ($('#resTo').value) f.to = $('#resTo').value;
  if ($('#resStudent').value.trim()) f.studentSearch = $('#resStudent').value.trim();
  if ($('#resSubject').value) f.subjectId = $('#resSubject').value;
  return f;
}
SECTION_LOADERS.results = async function () {
  var body = $('#resultsBody');
  body.innerHTML =
    '<div class="card"><div id="resultMsg" class="msg" role="alert"></div>' +
    '<div class="toolbar">' +
    '<div class="field"><label for="resFrom">Date from</label><input id="resFrom" type="date" aria-label="Date from"></div>' +
    '<div class="field"><label for="resTo">Date to</label><input id="resTo" type="date" aria-label="Date to"></div>' +
    '<div class="field grow"><label for="resStudent">Student search</label><input id="resStudent" type="search" placeholder="Name or email…" aria-label="Student search"></div>' +
    '<div class="field"><label for="resSubject">Subject</label><select id="resSubject" aria-label="Filter by subject"></select></div>' +
    '<button class="btn btn-pri btn-sm" id="resApply" type="button">Apply filters</button>' +
    '<button class="btn btn-ghost btn-sm" id="resExport" type="button">⬇ Export results CSV</button></div>' +
    '<div id="resultList"><p class="admin-loading">Loading…</p></div></div>';
  async function renderList() {
    var list = $('#resultList');
    list.innerHTML = '<p class="admin-loading">Loading results…</p>';
    var rows = asArray(await API.adminResults(resultFilters()));
    state.resultsRows = rows;
    if (!rows.length) {
      list.innerHTML = emptyHtml('🏆', 'No results yet', 'No attempts match these filters. Results appear here when students take quizzes.');
      return;
    }
    list.innerHTML = '<p class="result-count">' + rows.length + ' attempt(s)</p>' +
      '<div class="table-wrap"><table class="admin-table"><thead><tr><th>Student</th><th>Quiz</th><th>Score</th><th>Marks</th><th>Result</th><th>Time</th><th>Date</th></tr></thead><tbody>' +
      rows.map(function (r) {
        return '<tr><td><strong>' + esc(r.student_name || r.student_email || 'Student') + '</strong></td><td>' +
          esc(r.quiz_title || 'Quiz') + '</td><td>' + esc(Math.round(Number(r.percentage) || 0)) + '%</td><td>' +
          esc(r.obtained_marks != null ? r.obtained_marks : '—') + ' / ' + esc(r.total_marks != null ? r.total_marks : '—') +
          '</td><td>' + (r.passed ? '<span class="badge b-pass">Passed</span>' : '<span class="badge b-fail">Failed</span>') +
          '</td><td>' + esc(fmtTime(r.time_taken_seconds)) + '</td><td>' + esc(fmtDate(r.created_at)) + '</td></tr>';
      }).join('') + '</tbody></table></div>';
  }
  $('#resApply').addEventListener('click', function () {
    renderList().catch(function (e) { showMsg($('#resultMsg'), 'err', 'Could not load results: ' + errText(e)); });
  });
  $('#resExport').addEventListener('click', async function () {
    var btn = this; setBusy(btn, true, 'Preparing…');
    try {
      var rows = asArray(await API.adminExportResults(resultFilters()));
      if (!rows.length) rows = state.resultsRows;
      if (!rows.length) { showMsg($('#resultMsg'), 'err', 'Nothing to export — no results match these filters.'); return; }
      downloadCsv('online-mcq-test-results.csv', rowsToCsv(rows));
      showMsg($('#resultMsg'), 'ok', 'Results CSV downloaded (' + rows.length + ' row(s)).');
    } catch (e) { showMsg($('#resultMsg'), 'err', 'Export failed: ' + errText(e)); }
    finally { setBusy(btn, false); }
  });
  await loadLookups();
  fillSelect($('#resSubject'), state.lookups.subjects, 'All subjects');
  await renderList();
};

/* ---------- Import / Export ---------- */
var CSV_COLUMNS = ['type', 'stem', 'option_a', 'option_b', 'option_c', 'option_d', 'correct',
  'explanation', 'level_slug', 'subject_slug', 'chapter_slug', 'difficulty', 'marks', 'image_url'];
function questionToCsvRow(r) {
  if (r && ('option_a' in r || 'level_slug' in r)) return r; /* already CSV-shaped */
  var out = { type: r.type, stem: r.stem, option_a: '', option_b: '', option_c: '', option_d: '',
    correct: '', explanation: r.explanation || '', difficulty: r.difficulty || 'Medium',
    marks: r.marks != null ? r.marks : 1, image_url: r.image_url || '' };
  function slugOf(list, id) {
    var rows = state.lookups[list] || [];
    for (var i = 0; i < rows.length; i++) if (String(rows[i].id) === String(id)) return rows[i].slug || '';
    return '';
  }
  out.level_slug = slugOf('levels', r.level_id);
  out.subject_slug = slugOf('subjects', r.subject_id);
  out.chapter_slug = slugOf('chapters', r.chapter_id);
  var ca = r.correct_answer || {};
  if (r.type === 'mcq' || r.type === 'picture') {
    var opts = Array.isArray(r.options) ? r.options : [];
    out.option_a = opts[0] || ''; out.option_b = opts[1] || '';
    out.option_c = opts[2] || ''; out.option_d = opts[3] || '';
    out.correct = typeof ca.index === 'number' ? 'ABCD'[ca.index] : '';
  } else if (r.type === 'true_false') {
    out.correct = ca.value === true ? 'true' : (ca.value === false ? 'false' : '');
  } else if (r.type === 'fill_blank' || r.type === 'one_word') {
    out.correct = Array.isArray(ca.accepted) ? ca.accepted.join('|') : '';
  } else if (r.type === 'matching') {
    var mo = r.options || {};
    out.option_a = Array.isArray(mo.left) ? mo.left.join('|') : '';
    out.option_b = Array.isArray(mo.right) ? mo.right.join('|') : '';
    out.correct = Array.isArray(ca.pairs)
      ? ca.pairs.map(function (p) { return p[0] + '-' + p[1]; }).join(';') : '';
  }
  return out;
}
SECTION_LOADERS.importexport = async function () {
  var body = $('#importexportBody');
  body.innerHTML =
    '<div class="card"><h3>⬆️ Import questions from CSV (bulk upload)</h3>' +
    '<div id="importMsg" class="msg" role="alert"></div>' +
    '<p>One question per row. Columns (exact header row):</p>' +
    '<p><code class="inline">' + CSV_COLUMNS.join(',') + '</code></p>' +
    '<ul class="small">' +
    '<li><strong>type</strong>: mcq, true_false, fill_blank, matching, one_word or picture (blank = mcq)</li>' +
    '<li><strong>correct</strong>: A / B / C / D for mcq &amp; picture · true / false for true_false · accepted answer text for fill_blank &amp; one_word (separate variants with <code class="inline">|</code>)</li>' +
    '<li><strong>matching</strong>: option_a = left items separated by <code class="inline">|</code>, option_b = right items separated by <code class="inline">|</code>, correct = pairs like <code class="inline">0-1;1-0</code> (left index-right index)</li>' +
    '<li><strong>level_slug / subject_slug / chapter_slug</strong>: must match slugs in the Levels, Subjects and Chapters tabs</li>' +
    '<li><strong>difficulty</strong>: Beginner, Easy, Medium, Advanced or Expert (blank = Medium) · <strong>marks</strong>: blank = 1</li>' +
    '<li><strong>explanation</strong> is required for every row. Quoted fields with commas are supported.</li></ul>' +
    '<div class="btn-row"><button class="btn btn-ghost" id="csvTemplate" type="button">⬇ Download CSV template</button></div>' +
    '<div class="field" style="margin-top:16px"><label for="csvFile">Choose CSV file</label>' +
    '<input id="csvFile" type="file" accept=".csv,text/csv" aria-label="Choose CSV file to import"></div>' +
    '<div class="btn-row"><button class="btn btn-pri" id="csvImport" type="button">Import questions</button></div>' +
    '<p class="progress-text" id="importProgress" aria-live="polite"></p><div id="importReport"></div></div>' +
    '<div class="card"><h3>⬇️ Export</h3><div id="exportMsg" class="msg" role="alert"></div>' +
    '<p class="small muted">Questions export includes correct answers and explanations — admin only, keep the file private. ' +
    'The exported file can be re-imported with the importer above.</p>' +
    '<div class="btn-row">' +
    '<button class="btn btn-pri" id="exportQuestions" type="button">⬇ Export questions CSV</button>' +
    '<button class="btn btn-ghost" id="exportResults" type="button">⬇ Export results CSV</button>' +
    '</div></div>';

  $('#csvTemplate').addEventListener('click', function () {
    var example = [
      CSV_COLUMNS.join(','),
      'mcq,"What is 2 + 2?",3,4,5,6,B,"2 + 2 equals 4.",school,mathematics,number-system,Easy,1,',
      'true_false,"The sky is blue.",,,,,true,"On a clear day the sky appears blue.",school,science,,Beginner,1,'
    ].join('\r\n');
    downloadCsv('online-mcq-test-questions-template.csv', example);
  });

  $('#exportQuestions').addEventListener('click', async function () {
    var btn = this; setBusy(btn, true, 'Preparing…');
    try {
      await loadLookups();
      var rows = asArray(await API.adminExportQuestions()).map(questionToCsvRow);
      if (!rows.length) { showMsg($('#exportMsg'), 'err', 'No questions to export yet.'); return; }
      downloadCsv('online-mcq-test-questions.csv', rowsToCsv(rows, CSV_COLUMNS));
      showMsg($('#exportMsg'), 'ok', 'Questions CSV downloaded (' + rows.length + ' row(s)).');
    } catch (e) { showMsg($('#exportMsg'), 'err', 'Export failed: ' + errText(e)); }
    finally { setBusy(btn, false); }
  });
  $('#exportResults').addEventListener('click', async function () {
    var btn = this; setBusy(btn, true, 'Preparing…');
    try {
      var rows = asArray(await API.adminExportResults({}));
      if (!rows.length) { showMsg($('#exportMsg'), 'err', 'No results to export yet.'); return; }
      downloadCsv('online-mcq-test-results.csv', rowsToCsv(rows));
      showMsg($('#exportMsg'), 'ok', 'Results CSV downloaded (' + rows.length + ' row(s)).');
    } catch (e) { showMsg($('#exportMsg'), 'err', 'Export failed: ' + errText(e)); }
    finally { setBusy(btn, false); }
  });

  function validateRow(raw, lineNo) {
    /* raw: object by column name. Returns import row or throws Error. */
    function get(k) { return String(raw[k] == null ? '' : raw[k]).trim(); }
    var type = (get('type') || 'mcq').toLowerCase();
    var validTypes = Q_TYPES.map(function (t) { return t[0]; });
    if (validTypes.indexOf(type) < 0) throw new Error('Unknown type "' + type + '" (use ' + validTypes.join(', ') + ').');
    var stem = get('stem');
    if (!stem) throw new Error('stem (question text) is empty.');
    var explanation = get('explanation');
    if (!explanation) throw new Error('explanation is required.');
    var difficulty = get('difficulty') || 'Medium';
    var diffMatch = DIFFICULTIES.filter(function (d) { return d.toLowerCase() === difficulty.toLowerCase(); })[0];
    if (!diffMatch) throw new Error('difficulty "' + difficulty + '" is not one of ' + DIFFICULTIES.join(', ') + '.');
    var marks = get('marks') === '' ? 1 : Number(get('marks'));
    if (!(marks > 0)) throw new Error('marks must be a number more than 0.');
    var levelSlug = get('level_slug'), subjectSlug = get('subject_slug'), chapterSlug = get('chapter_slug');
    if (levelSlug && !state.lookups.levels.some(function (r) { return r.slug === levelSlug; }))
      throw new Error('level_slug "' + levelSlug + '" not found — check the Levels tab.');
    if (subjectSlug && !state.lookups.subjects.some(function (r) { return r.slug === subjectSlug; }))
      throw new Error('subject_slug "' + subjectSlug + '" not found — check the Subjects tab.');
    if (chapterSlug && !state.lookups.chapters.some(function (r) { return r.slug === chapterSlug; }))
      throw new Error('chapter_slug "' + chapterSlug + '" not found — check the Chapters & Topics tab.');
    var correctRaw = get('correct'), options, correctAnswer;
    if (type === 'mcq' || type === 'picture') {
      options = [get('option_a'), get('option_b'), get('option_c'), get('option_d')];
      if (options.some(function (o) { return !o; })) throw new Error('mcq/picture needs all 4 options (option_a to option_d).');
      var idx = 'ABCD'.indexOf(correctRaw.toUpperCase());
      if (idx < 0) throw new Error('correct must be A, B, C or D for mcq/picture.');
      correctAnswer = { index: idx };
    } else if (type === 'true_false') {
      if (!/^(true|false)$/i.test(correctRaw)) throw new Error('correct must be true or false for true_false.');
      options = []; correctAnswer = { value: /^true$/i.test(correctRaw) };
    } else if (type === 'fill_blank' || type === 'one_word') {
      var accepted = correctRaw.split('|').map(function (s) { return s.trim(); }).filter(Boolean);
      if (!accepted.length) throw new Error('correct must contain the accepted answer text.');
      options = []; correctAnswer = { accepted: accepted };
    } else if (type === 'matching') {
      var left = get('option_a').split('|').map(function (s) { return s.trim(); }).filter(Boolean);
      var right = get('option_b').split('|').map(function (s) { return s.trim(); }).filter(Boolean);
      if (left.length < 2 || right.length < 2)
        throw new Error('matching needs option_a = left items and option_b = right items, separated by |.');
      var pairs = correctRaw.split(';').map(function (s) { return s.trim(); }).filter(Boolean).map(function (p) {
        var m = p.match(/^(\d+)\s*-\s*(\d+)$/);
        if (!m) throw new Error('matching correct must look like 0-1;1-0 (left index-right index).');
        return [Number(m[1]), Number(m[2])];
      });
      if (pairs.length !== left.length)
        throw new Error('matching needs one pair per left item (' + left.length + ' pairs).');
      pairs.forEach(function (p) {
        if (p[0] >= left.length || p[1] >= right.length) throw new Error('matching pair index out of range: ' + p.join('-'));
      });
      options = { left: left, right: right }; correctAnswer = { pairs: pairs };
    }
    return {
      type: type, stem: stem, options: options, correct_answer: correctAnswer,
      explanation: explanation, level_slug: levelSlug || null,
      subject_slug: subjectSlug || null, chapter_slug: chapterSlug || null,
      difficulty: diffMatch, marks: marks, image_url: get('image_url') || null,
      _line: lineNo
    };
  }

  $('#csvImport').addEventListener('click', async function () {
    clearMsg($('#importMsg'));
    $('#importReport').innerHTML = '';
    var fileInput = $('#csvFile');
    var file = fileInput.files && fileInput.files[0];
    if (!file) { showMsg($('#importMsg'), 'err', 'Choose a CSV file first.'); return; }
    var btn = this; setBusy(btn, true, 'Importing…');
    var progress = $('#importProgress');
    try {
      await loadLookups();
      progress.textContent = 'Reading ' + file.name + '…';
      var text = await file.text();
      var table = parseCsv(text);
      if (table.length < 2) throw new Error('The CSV needs a header row plus at least one question row.');
      var header = table[0].map(function (h) { return String(h).trim().toLowerCase(); });
      var missing = ['stem', 'correct', 'explanation'].filter(function (c) { return header.indexOf(c) < 0; });
      if (missing.length) throw new Error('Missing column(s): ' + missing.join(', ') + '. Download the template to see the exact format.');
      var valid = [], errors = [];
      for (var i = 1; i < table.length; i++) {
        var raw = {};
        header.forEach(function (h, j) { raw[h] = table[i][j]; });
        try { valid.push(validateRow(raw, i + 1)); }
        catch (e) { errors.push({ row: i + 1, message: e.message }); }
      }
      progress.textContent = 'Checked ' + (table.length - 1) + ' row(s): ' + valid.length +
        ' valid, ' + errors.length + ' with errors. Importing valid rows…';
      var imported = 0, failed = errors.length;
      if (valid.length) {
        var payload = valid.map(function (r) {
          var copy = {}; Object.keys(r).forEach(function (k) { if (k !== '_line') copy[k] = r[k]; });
          return copy;
        });
        var res = await API.adminImportQuestions(payload);
        imported = (res && res.imported) || 0;
        var apiErrors = asArray(res && res.errors);
        failed += (res && res.failed) || apiErrors.length;
        apiErrors.forEach(function (e) {
          var line = valid[(e.row || 1) - 1] ? valid[(e.row || 1) - 1]._line : e.row;
          errors.push({ row: line, message: e.message || 'Import failed for this row.' });
        });
      }
      progress.textContent = '';
      var h = '<div class="' + (failed ? 'warn-box' : 'ok-box') + '">Import finished: ' +
        imported + ' question(s) imported, ' + failed + ' failed.</div>';
      if (errors.length) {
        h += '<h3>Rows that failed</h3><ul class="err-list">' + errors.map(function (e) {
          return '<li><strong>Row ' + esc(e.row) + ':</strong> ' + esc(e.message) + '</li>';
        }).join('') + '</ul><p class="small muted">Fix these rows in your CSV and import again — valid rows above are already saved, so remove them from the file first to avoid duplicates.</p>';
      }
      $('#importReport').innerHTML = h;
      showMsg($('#importMsg'), failed ? 'err' : 'ok',
        'Import finished: ' + imported + ' imported, ' + failed + ' failed. See the report below.');
    } catch (e) {
      progress.textContent = '';
      showMsg($('#importMsg'), 'err', 'Import failed: ' + errText(e));
    } finally { setBusy(btn, false); }
  });
  await loadLookups();
};

/* ---------- Settings ---------- */
SECTION_LOADERS.settings = async function () {
  var body = $('#settingsBody');
  body.innerHTML =
    '<div class="card"><h3>Site settings</h3><div id="settingsMsg" class="msg" role="alert"></div>' +
    '<form id="settingsForm" novalidate>' +
    '<div class="field"><label for="setSiteName">Site name</label>' +
    '<input id="setSiteName" type="text" placeholder="Online MCQ Test" aria-label="Site name"></div>' +
    '<div class="field"><label for="setSiteNotice">Site notice</label>' +
    '<textarea id="setSiteNotice" rows="3" placeholder="e.g. New MDCAT quizzes added every Friday!" aria-label="Site notice"></textarea>' +
    '<span class="hint">Shown to students as a banner/announcement. Leave empty for no notice.</span></div>' +
    '<div class="btn-row"><button class="btn btn-pri" id="settingsSave" type="submit">Save settings</button></div></form></div>';
  var settings = await API.getSettings();
  $('#setSiteName').value = (settings && settings.site_name) || '';
  $('#setSiteNotice').value = (settings && settings.site_notice) || '';
  $('#settingsForm').addEventListener('submit', async function (ev) {
    ev.preventDefault(); clearMsg($('#settingsMsg'));
    var btn = $('#settingsSave'); setBusy(btn, true, 'Saving…');
    try {
      await API.saveSettings({
        site_name: $('#setSiteName').value.trim(),
        site_notice: $('#setSiteNotice').value.trim()
      });
      showMsg($('#settingsMsg'), 'ok', 'Settings saved.');
    } catch (e) { showMsg($('#settingsMsg'), 'err', 'Save failed: ' + errText(e)); }
    finally { setBusy(btn, false); }
  });
};

/* ---------- init ---------- */
document.addEventListener('DOMContentLoaded', function () {
  initChrome();
  initAuth();
  initTabs();
  checkAuth().catch(function (e) { globalMsg('err', 'Could not start the admin panel: ' + errText(e)); });
});
})();
