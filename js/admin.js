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

/* ---------- safe URL (image previews): http(s), relative, data:image only ---------- */
function safeUrl(u) {
  u = String(u == null ? '' : u).trim();
  if (!u) return '';
  if (/^(https?:\/\/|\/|\.\/|\.\.\/|data:image\/)/i.test(u)) return u;
  return '';
}
/* ---------- roles & permissions ----------
   Roles: super_admin (everything), editor (content + approval + inbox +
   announcements, no role management / backup settings / site settings),
   viewer (read-only), student (no panel access).
   Legacy role 'admin' (pre-role databases) is shown explicitly and treated
   as super_admin until the backend assigns a new role — never silently.
   Unknown/missing role: pending state, read-only, nothing granted.
   Client gating is UX only; the backend must enforce the same rules. */
var PANEL_ROLES = ['super_admin', 'editor', 'viewer', 'admin'];
function currentRole() {
  var r = state.profile && state.profile.role;
  return (typeof r === 'string' && r) ? r : '';
}
function effectiveRole() {
  var r = currentRole();
  if (r === 'admin') return 'super_admin'; /* legacy alias, labelled in UI */
  if (r === 'super_admin' || r === 'editor' || r === 'viewer') return r;
  return ''; /* unknown / unconfigured */
}
function roleLabel(r) {
  return { super_admin: 'Super admin', editor: 'Editor', viewer: 'Viewer (read-only)',
           student: 'Student', admin: 'Admin (legacy)' }[r] || (r || 'Not set yet');
}
function can(action) {
  var r = effectiveRole();
  if (action === 'read') return true; /* panel entry already gated; pending = read-only */
  if (!r) return false;
  if (r === 'super_admin') return true;
  if (r === 'editor') return ['content', 'approve', 'inbox', 'announce', 'export'].indexOf(action) >= 0;
  return false; /* viewer */
}
function permNote(action) {
  if (!effectiveRole()) return 'Your admin role is not configured yet (pending), so this is read-only. Ask a super admin to set your role.';
  if (effectiveRole() === 'viewer') return 'Your viewer role is read-only, so changes are disabled. Ask an editor or super admin to make this change.';
  return 'Your ' + roleLabel(currentRole()) + ' role cannot do this. A super admin is needed.';
}
function roleBannerHtml() {
  var r = currentRole(), eff = effectiveRole();
  if (!eff) return '<div class="warn-box" role="note">⏳ <strong>Role pending.</strong> Your account role is ' +
    (r ? '“' + esc(r) + '”, which is not a recognised admin role' : 'not set yet') +
    ', so the panel is <strong>read-only</strong> and no admin powers are granted. Ask a super admin to set your role (viewer, editor or super_admin) in Users &amp; Roles.</div>';
  if (r === 'admin') return '<div class="warn-box" role="note">ℹ️ Your account still has the old <strong>admin</strong> role, treated as <strong>super_admin</strong> until the backend assigns a new role. See Roles &amp; Permissions.</div>';
  if (eff === 'viewer') return '<div class="warn-box" role="note">👀 You are signed in as a <strong>viewer (read-only)</strong>. You can look at everything, but create / edit / delete / approve / announce / backup / role actions are disabled.</div>';
  if (eff === 'editor') return '<div class="ok-box" role="note">✏️ You are signed in as an <strong>editor</strong>: content, question approval, reports/feedback and announcements. Role management, backup settings and site settings need a super admin.</div>';
  return '<div class="ok-box" role="note">👑 You are signed in as a <strong>super admin</strong> — full access, including roles and backups.</div>';
}
/* Disable mutation controls the current role may not use. Runs after every
   render (MutationObserver below) so re-rendered lists stay gated. */
var MUTATION_SELECTORS = [
  ['content', '[data-edit],[data-del],[data-cedit],[data-cdel],[data-tedit],[data-tdel],' +
    '[data-qedit],[data-qdel],[data-zedit],[data-zdel],[data-zpub],' +
    '#levelSave,#subjectSave,#chapterSave,#topicSave,#qSave,#quizSave,#csvImport,#qImageFile,#qDupCheck,[data-pick]'],
  ['approve', '[data-qstatus]'],
  ['inbox', '[data-report-resolve],[data-report-dismiss]'],
  ['announce', '#annSend'],
  ['export', '#exportQuestions,#exportResults,#resExport,#backupExport'],
  ['backup', '#backupTrigger,#backupSchedule,#backupScheduleSave'],
  ['roles', '[data-role],[data-active]'],
  ['settings', '#settingsSave,#setSiteName,#setSiteNotice']
];
function gateMutations(root) {
  root = root || document;
  MUTATION_SELECTORS.forEach(function (pair) {
    var allowed = can(pair[0]);
    $$(pair[1], root).forEach(function (el) {
      if (el.dataset.selfLocked || el.dataset.oldText) return; /* own-role lock / busy button */
      var shouldDisable = !allowed;
      if (el.disabled !== shouldDisable) el.disabled = shouldDisable;
      if (shouldDisable) { el.setAttribute('aria-disabled', 'true'); el.title = permNote(pair[0]); }
      else if (el.getAttribute('aria-disabled') === 'true' && el.dataset.gated) {
        el.removeAttribute('aria-disabled'); el.removeAttribute('title');
      }
      if (shouldDisable) el.dataset.gated = '1';
    });
  });
}
var MUTATION_FORMS = { levelForm: 'content', subjectForm: 'content', chapterForm: 'content',
  topicForm: 'content', qForm: 'content', quizForm: 'content', settingsForm: 'settings',
  annForm: 'announce' };
function guardMutationSubmit(ev) {
  var action = ev.target && MUTATION_FORMS[ev.target.id];
  if (action && !can(action)) { ev.preventDefault(); globalMsg('err', permNote(action)); }
}
/* ---------- defensive API access (methods added by backend agent) ---------- */
function apiHas(name) { return !!(window.API && typeof API[name] === 'function'); }
function pendingHtml(feature) {
  return '<div class="warn-box" role="note">⏳ <strong>' + esc(feature) + ' — backend pending.</strong> ' +
    'This part of the panel is ready, but the backend method for it is not connected yet, so nothing is shown or saved here. ' +
    'It will activate when the backend is deployed. No demo data is used.</div>';
}
function pendingMsg(feature) {
  return feature + ' is not available yet — the backend method is still pending, so nothing was saved. It will work once the backend is connected.';
}
/* ---------- question approval status ---------- */
var Q_STATUSES = ['draft', 'pending', 'approved', 'published', 'rejected'];
function questionStatus(r) {
  if (r && Q_STATUSES.indexOf(r.status) >= 0) return r.status;
  return (r && r.is_published) ? 'published' : 'draft'; /* legacy rows */
}
function statusBadge(r) {
  var st = questionStatus(r);
  var label = st.charAt(0).toUpperCase() + st.slice(1);
  return '<span class="badge b-status-' + st + '">' + label + '</span>';
}
function statusOptions(selected) {
  return Q_STATUSES.map(function (st) {
    return '<option value="' + st + '"' + (st === selected ? ' selected' : '') + '>' +
      st.charAt(0).toUpperCase() + st.slice(1) + '</option>';
  }).join('');
}
/* ---------- duplicate MCQ detection ----------
   Normalise: lowercase, strip punctuation, collapse spaces. Similarity =
   token-set Jaccard, lifted by containment for near-identical short stems.
   Exact normalised match = 100%. Warn at >= 75%. */
function normalizeStem(t) {
  return String(t == null ? '' : t).toLowerCase()
    .replace(/[^\p{L}\p{N}\s]/gu, ' ').replace(/\s+/g, ' ').trim();
}
function stemTokens(t) {
  var n = normalizeStem(t), set = {};
  if (n) n.split(' ').forEach(function (w) { set[w] = true; });
  return set;
}
function stemSimilarity(a, b) {
  var na = normalizeStem(a), nb = normalizeStem(b);
  if (!na || !nb) return 0;
  if (na === nb) return 1;
  var ta = stemTokens(a), tb = stemTokens(b), inter = 0, ka = Object.keys(ta), kb = Object.keys(tb);
  ka.forEach(function (w) { if (tb[w]) inter++; });
  var union = ka.length + kb.length - inter;
  var jaccard = union ? inter / union : 0;
  var containment = Math.min(ka.length, kb.length) ? inter / Math.min(ka.length, kb.length) : 0;
  return Math.max(jaccard, containment >= 0.85 && Math.min(ka.length, kb.length) >= 4 ? containment * 0.95 : 0);
}
var DUP_THRESHOLD = 0.75;
function findDuplicates(stem, pool, excludeId) {
  var out = [];
  (pool || []).forEach(function (r) {
    if (!r || !r.stem) return;
    if (excludeId != null && r.id != null && String(r.id) === String(excludeId)) return;
    var score = stemSimilarity(stem, r.stem);
    if (score >= DUP_THRESHOLD) out.push({ id: r.id, stem: r.stem, line: r._line, score: score, source: r._source || 'question bank (loaded)' });
  });
  return out.sort(function (x, y) { return y.score - x.score; }).slice(0, 8);
}
function dupListHtml(dups) {
  return '<div class="warn-box" role="alert">⚠️ <strong>Possible duplicate question(s) found.</strong> ' +
    'Check these before saving — saving anyway is allowed if this is a different question.' +
    '<ul class="dup-list">' + dups.map(function (d) {
      return '<li><strong>' + Math.round(d.score * 100) + '% similar</strong>' +
        (d.line ? ' (CSV row ' + esc(d.line) + ')' : '') + ' — ' + esc(d.stem) +
        ' <span class="muted">[' + esc(d.source) + ']</span></li>';
    }).join('') + '</ul></div>';
}
/* Server-side duplicate check when the backend provides it; returns [] when
   unavailable (client check still ran). Never blocks saving on its own. */
async function serverDuplicates(stem, excludeId, subjectId) {
  if (!apiHas('checkDuplicateQuestion')) return [];
  var res = await API.checkDuplicateQuestion({ stem: stem, question: stem, exclude_id: excludeId || null, subject_id: subjectId || null });
  var rows = asArray(res && (res.duplicates || res.matches || res.results || res));
  if (!rows.length && res && res.is_duplicate) rows = [res.question || { stem: stem }];
  return rows.map(function (r) {
    var st = (r && (r.stem || r.question_text || r.question)) || '';
    return { id: r && r.id, stem: st, score: (r && typeof r.score === 'number') ? r.score
      : (r && typeof r.similarity === 'number') ? r.similarity : Math.max(stemSimilarity(stem, st), 0.9),
      source: 'server check' };
  }).filter(function (d) { return d.stem && (excludeId == null || String(d.id) !== String(excludeId)); });
}
function mergeDups(a, b) {
  var seen = {}, out = [];
  a.concat(b).forEach(function (d) {
    var k = normalizeStem(d.stem);
    if (seen[k]) { if (d.score > seen[k].score) seen[k].score = d.score; return; }
    seen[k] = d; out.push(d);
  });
  return out.sort(function (x, y) { return y.score - x.score; }).slice(0, 8);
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
  /* Supabase client loads lazily + probes the DB; wait for that verdict
     before deciding the backend is pending. */
  if (window.API && API.ready) { try { await API.ready(); } catch (e) {} }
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
  if (user && PANEL_ROLES.indexOf(user.role) >= 0) { await enterPanel(user); return; }
  if (user && user.role === 'student') { showDenied(user); return; }
  if (user) { await enterPanel(user); return; } /* unknown/missing role: pending, read-only */
  showView('login');
}
function showDenied(user) {
  showView('denied');
  if (user) {
    $('#deniedText').textContent = 'You are signed in as ' + (user.email || 'this account') +
      ' with the "' + (user.role || 'student') + '" role. Only staff accounts (viewer, editor or super admin) can open the admin panel.';
  } else {
    $('#deniedText').textContent = 'You are signed in, but no administrator profile was found for this account, so the admin panel cannot be shown.';
  }
}
async function enterPanel(user) {
  state.profile = user;
  showView('panel');
  $('#adminWho').textContent = '👤 ' + (user.full_name || user.email || 'Admin') + ' · ' + roleLabel(currentRole());
  var rb = $('#roleBanner'); if (rb) rb.innerHTML = roleBannerHtml();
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
      if (user && user.role === 'student') { showDenied(user); }
      else if (user) { await enterPanel(user); } /* staff, or pending-role read-only */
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
function switchSection(name, focusHeading) {
  $$('.admin-tab').forEach(function (t) {
    var on = t.dataset.section === name;
    t.classList.toggle('on', on);
    if (on) t.setAttribute('aria-current', 'true'); else t.removeAttribute('aria-current');
  });
  $$('.admin-sec').forEach(function (s) { s.classList.toggle('hidden', s.id !== 'sec-' + name); });
  clearMsg($('#globalMsg'));
  var loader = SECTION_LOADERS[name];
  var done = loader ? Promise.resolve(loader()) : Promise.resolve();
  done.then(function () {
    gateMutations(document);
    if (focusHeading) { var h = $('#sec-' + name + ' > h2'); if (h) h.focus(); }
  }).catch(function (e) { globalMsg('err', 'Could not load this section: ' + errText(e)); gateMutations(document); });
}
function initTabs() {
  $$('.admin-tab').forEach(function (t) {
    t.addEventListener('click', function () { switchSection(t.dataset.section, true); });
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
    h += '<div class="table-wrap"><table class="admin-table"><thead><tr><th scope="col">Student</th><th scope="col">Quiz</th><th scope="col">Score</th><th scope="col">Result</th><th scope="col">Date</th></tr></thead><tbody>' +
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
    list.innerHTML = '<div class="table-wrap"><table class="admin-table"><thead><tr><th scope="col">Name</th><th scope="col">Slug</th><th scope="col">Sort</th><th scope="col">Status</th><th scope="col">Actions</th></tr></thead><tbody>' +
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
      '<thead><tr><th scope="col">Subject</th><th scope="col">Level</th><th scope="col">Slug</th><th scope="col">Sort</th><th scope="col">Actions</th></tr></thead><tbody>' +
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
    list.innerHTML = '<div class="table-wrap"><table class="admin-table"><thead><tr><th scope="col">Chapter</th><th scope="col">Slug</th><th scope="col">Sort</th><th scope="col">Actions</th></tr></thead><tbody>' +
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
    list.innerHTML = '<div class="table-wrap"><table class="admin-table"><thead><tr><th scope="col">Topic</th><th scope="col">Slug</th><th scope="col">Sort</th><th scope="col">Actions</th></tr></thead><tbody>' +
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
    '<div class="field"><label for="qStatus">Approval status</label><select id="qStatus" aria-label="Question approval status">' +
    statusOptions('draft') + '</select>' +
    '<span class="hint">Workflow: draft → pending (waiting for review) → approved → published. ' +
    '<strong>Only published questions appear to students</strong> in quizzes. Rejected questions stay hidden.</span></div>' +
    '<div id="qDupWarn" aria-live="polite"></div>' +
    '<div class="btn-row"><button class="btn btn-pri" id="qSave" type="submit">Save question</button>' +
    '<button class="btn btn-ghost" id="qDupCheck" type="button">🔍 Check for duplicates</button>' +
    '<button class="btn btn-ghost hidden" id="qCancel" type="button">Cancel editing</button></div></form></div>' +
    '<div class="card"><h3>Question bank</h3>' +
    '<div class="toolbar">' +
    '<div class="field grow"><label for="qfSearch">Search</label><input id="qfSearch" type="search" placeholder="Search question text…" aria-label="Search questions"></div>' +
    '<div class="field"><label for="qfLevel">Level</label><select id="qfLevel" aria-label="Filter by level"></select></div>' +
    '<div class="field"><label for="qfSubject">Subject</label><select id="qfSubject" aria-label="Filter by subject"></select></div>' +
    '<div class="field"><label for="qfChapter">Chapter</label><select id="qfChapter" aria-label="Filter by chapter"></select></div>' +
    '<div class="field"><label for="qfDifficulty">Difficulty</label><select id="qfDifficulty" aria-label="Filter by difficulty"><option value="">All</option>' + diffOpts + '</select></div>' +
    '<div class="field"><label for="qfType">Type</label><select id="qfType" aria-label="Filter by type"><option value="">All</option>' + typeOpts + '</select></div>' +
    '<div class="field"><label for="qfStatus">Approval status</label><select id="qfStatus" aria-label="Filter by approval status">' +
    '<option value="">All statuses</option>' + statusOptions('') + '</select></div>' +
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
    var safe = safeUrl(url);
    $('#qImagePreview').innerHTML = safe
      ? '<img class="img-preview" src="' + esc(safe) + '" alt="Question image preview">'
      : (url ? '<div class="warn-box">That image URL is not allowed — use an https:// image link.</div>' : '');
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
    $('#qStatus').value = 'draft'; $('#qDupWarn').innerHTML = '';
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

  async function checkDuplicates(stem, subjectId) {
    var local = findDuplicates(stem, state.questionsCache, state.editQuestionId);
    var server = [];
    try { server = await serverDuplicates(stem, state.editQuestionId, subjectId); }
    catch (e) { /* server check unavailable — client result still shown */ }
    return mergeDups(local, server);
  }
  $('#qDupCheck').addEventListener('click', async function () {
    var stem = $('#qStem').value.trim();
    if (!stem) { fieldError($('#qStem'), 'Write the question first, then check for duplicates.'); $('#qStem').focus(); return; }
    var btn = this; setBusy(btn, true, 'Checking…');
    try {
      var dups = await checkDuplicates(stem, readOrganize('q').subject_id);
      $('#qDupWarn').innerHTML = dups.length ? dupListHtml(dups)
        : '<div class="ok-box">✓ No likely duplicates found among the loaded questions' +
          (apiHas('checkDuplicateQuestion') ? ' or in the server check' : ' (server duplicate check is still pending)') + '.</div>';
    } finally { setBusy(btn, false); }
  });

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
      status: $('#qStatus').value,
      is_published: $('#qStatus').value === 'published'
    };
    /* Duplicate check against loaded questions (+ server when available). */
    var dups = await checkDuplicates(stem, org.subject_id);
    if (dups.length) {
      $('#qDupWarn').innerHTML = dupListHtml(dups);
      if (!confirm('Possible duplicate question(s) found (' +
          dups.map(function (d) { return Math.round(d.score * 100) + '% similar: ' + d.stem; }).join('\n') +
          ').\n\nSave anyway?')) {
        showMsg($('#qMsg'), 'err', 'Save cancelled — check the possible duplicates above, or save again and confirm to keep both.');
        return;
      }
    } else { $('#qDupWarn').innerHTML = ''; }
    var btn = $('#qSave'); setBusy(btn, true, 'Saving…');
    try {
      if (state.editQuestionId) await API.adminUpdate('questions', state.editQuestionId, payload);
      else await API.adminCreate('questions', payload);
      showMsg($('#qMsg'), 'ok', state.editQuestionId ? 'Question updated.' : 'Question added.');
      resetForm(); await renderList();
    } catch (e) { showMsg($('#qMsg'), 'err', 'Save failed: ' + errText(e)); }
    finally { setBusy(btn, false); }
  });

  function approvalButtons(r) {
    var st = questionStatus(r), h = '';
    function b(next, label) {
      return '<button class="btn btn-ghost btn-sm" type="button" data-qstatus="' + esc(r.id) +
        '" data-next="' + next + '" aria-label="' + label + ' question: ' + esc(r.stem) + '">' + label + '</button>';
    }
    if (st === 'draft' || st === 'rejected') h += b('pending', 'Submit for review');
    if (st === 'pending' || st === 'draft') h += b('approved', '✓ Approve');
    if (st === 'approved') h += b('published', 'Publish');
    if (st === 'published') h += b('approved', 'Unpublish');
    if (st !== 'rejected' && st !== 'published') h += b('rejected', 'Reject');
    return h;
  }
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
    if ($('#qfStatus').value) { filters.status = $('#qfStatus').value;
      filters.is_published = filters.status === 'published'; }
    var rows = asArray(await API.adminList('questions', filters));
    /* Client-side safety filter in case the backend ignores a filter. */
    rows = rows.filter(function (r) {
      if (filters.search && (r.stem || '').toLowerCase().indexOf(filters.search.toLowerCase()) < 0) return false;
      if (filters.level_id && String(r.level_id) !== String(filters.level_id)) return false;
      if (filters.subject_id && String(r.subject_id) !== String(filters.subject_id)) return false;
      if (filters.chapter_id && String(r.chapter_id) !== String(filters.chapter_id)) return false;
      if (filters.difficulty && r.difficulty !== filters.difficulty) return false;
      if (filters.type && r.type !== filters.type) return false;
      if (filters.status && questionStatus(r) !== filters.status) return false;
      return true;
    }).slice(0, 100);
    state.questionsCache = rows;
    if (!rows.length) {
      list.innerHTML = emptyHtml('❓', 'No questions found',
        'No questions match these filters. Add your first question above, or import from CSV in Import / Export.');
      return;
    }
    list.innerHTML = '<p class="result-count">Showing ' + rows.length + ' question(s) (max 100 — use filters to narrow down)</p>' +
      '<div class="table-wrap"><table class="admin-table"><thead><tr><th scope="col">Question</th><th scope="col">Type</th><th scope="col">Subject / Chapter</th><th scope="col">Difficulty</th><th scope="col">Status</th><th scope="col">Actions</th></tr></thead><tbody>' +
      rows.map(function (r) {
        return '<tr><td><strong>' + esc(r.stem) + '</strong>' +
          (safeUrl(r.image_url) ? '<div><img class="img-preview" style="max-width:140px" src="' + esc(safeUrl(r.image_url)) + '" alt=""></div>' : '') +
          '</td><td>' + esc(typeLabel(r.type)) + '</td><td>' + esc(lookupName('subjects', r.subject_id)) +
          '<div class="muted small">' + esc(lookupName('chapters', r.chapter_id)) + '</div></td><td>' +
          badgeForDifficulty(r.difficulty) + '</td><td>' + statusBadge(r) +
          '</td><td class="row-actions">' + approvalButtons(r) +
          '<button class="btn btn-ghost btn-sm" type="button" data-qedit="' + esc(r.id) + '">Edit</button>' +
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
      $('#qStatus').value = questionStatus(r); $('#qDupWarn').innerHTML = '';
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
  /* approval actions are wired inside renderList via delegation below */
  $('#qList').addEventListener('click', async function (ev) {
    var b = ev.target.closest ? ev.target.closest('[data-qstatus]') : null;
    if (!b || b.disabled) return;
    if (!can('approve')) { showMsg($('#qMsg'), 'err', permNote('approve')); return; }
    var next = b.dataset.next;
    if (!apiHas('setQuestionStatus')) { showMsg($('#qMsg'), 'err', pendingMsg('Question approval')); return; }
    setBusy(b, true, '…');
    try {
      await API.setQuestionStatus(b.dataset.qstatus, next);
      showMsg($('#qMsg'), 'ok', 'Question status changed to ' + next + '.' +
        (next === 'published' ? ' Students can now see it in quizzes.' : ' Only published questions appear to students.'));
      await renderList();
    } catch (e) { showMsg($('#qMsg'), 'err', 'Status change failed: ' + errText(e)); setBusy(b, false); }
  });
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
    '<div class="field"><label for="quizAccess">Access</label><select id="quizAccess" aria-label="Quiz access">' +
    '<option value="free">Free — every student</option><option value="premium">Premium (preparation only)</option></select>' +
    '<span class="hint">Premium is preparation only: <strong>payments are not active yet</strong>, so marking a quiz premium does not charge students or unlock anything by payment.</span></div>' +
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
      if (questionStatus(r) !== 'published') return false;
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
      access: $('#quizAccess').value === 'premium' ? 'premium' : 'free',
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
    list.innerHTML = '<div class="table-wrap"><table class="admin-table"><thead><tr><th scope="col">Quiz</th><th scope="col">Type</th><th scope="col">Questions</th><th scope="col">Subject</th><th scope="col">Access</th><th scope="col">Status</th><th scope="col">Actions</th></tr></thead><tbody>' +
      rows.map(function (r) {
        return '<tr><td><strong>' + esc(r.title) + '</strong><div class="muted small"><code class="inline">' + esc(r.slug) + '</code> · ' +
          esc(r.duration_minutes) + ' min · pass ' + esc(r.passing_marks) + '</div></td><td>' + esc(r.quiz_type) +
          '</td><td>' + esc(r.total_questions) + '</td><td>' + esc(lookupName('subjects', r.subject_id)) + '</td><td>' +
          ((r.access === 'premium' || r.is_premium) ? '<span class="badge b-premium">⭐ Premium</span>' : '<span class="badge b-free">Free</span>') +
          '</td><td>' +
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
      $('#quizAccess').value = (r.access === 'premium' || r.is_premium) ? 'premium' : 'free';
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
    '<p class="small muted">Roles: <strong>student</strong> (no panel), <strong>viewer</strong> (read-only), ' +
    '<strong>editor</strong> (content, approval, inbox, announcements), <strong>super_admin</strong> (everything, including roles and backups). ' +
    (can('roles') ? 'You cannot demote or deactivate your own account.'
                  : 'Only a super admin can change roles or activate/deactivate accounts — these controls are disabled for your role.') +
    ' See Roles &amp; Permissions for the full matrix.</p>' +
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
      '<div class="table-wrap"><table class="admin-table"><thead><tr><th scope="col">Name</th><th scope="col">Email</th><th scope="col">Level</th><th scope="col">Role</th><th scope="col">Active</th><th scope="col">Joined</th></tr></thead><tbody>' +
      rows.map(function (r) {
        var isSelf = state.profile && String(r.id) === String(state.profile.id);
        return '<tr><td><strong>' + esc(r.full_name || '—') + '</strong>' + (isSelf ? ' <span class="badge b-admin">You</span>' : '') +
          '</td><td>' + esc(r.email || '—') + '</td><td>' + esc(lookupName('levels', r.level_id)) + '</td>' +
          '<td><select data-role="' + esc(r.id) + '" aria-label="Role for ' + esc(r.email || 'student') + '"' +
          (isSelf ? ' disabled data-self-locked="1" title="You cannot change your own role"' : '') + '>' +
          ['student', 'viewer', 'editor', 'super_admin'].map(function (role) {
            return '<option value="' + role + '"' + (r.role === role ? ' selected' : '') + '>' + role + '</option>';
          }).join('') +
          (r.role === 'admin' ? '<option value="admin" selected>admin (legacy = super_admin)</option>' : '') +
          (['student','viewer','editor','super_admin','admin'].indexOf(r.role) < 0
            ? '<option value="' + esc(r.role || '') + '" selected>' + esc(r.role || 'not set') + ' (pending)</option>' : '') +
          '</select></td>' +
          '<td><label class="check-row" style="padding:0"><input type="checkbox" data-active="' + esc(r.id) + '"' +
          (r.is_active === false ? '' : ' checked') + (isSelf ? ' disabled data-self-locked="1" title="You cannot deactivate yourself"' : '') +
          ' aria-label="Active"> ' + (r.is_active === false ? 'Inactive' : 'Active') + '</label></td>' +
          '<td>' + esc(fmtDate(r.created_at)) + '</td></tr>';
      }).join('') + '</tbody></table></div>';
    $$('[data-role]', list).forEach(function (sel) {
      sel.addEventListener('change', async function () {
        var row = rows.filter(function (x) { return String(x.id) === sel.dataset.role; })[0];
        var next = sel.value;
        if (!can('roles')) { showMsg($('#studentMsg'), 'err', permNote('roles')); sel.value = row ? row.role : 'student'; return; }
        if (!apiHas('setUserRole')) { showMsg($('#studentMsg'), 'err', pendingMsg('Role management')); sel.value = row ? row.role : 'student'; return; }
        if (!confirm('Change role of ' + (row ? (row.email || row.full_name) : 'this account') +
                     ' to "' + next + '"?' + (next === 'super_admin' ? '\n\nSuper admins have full control, including roles and backups.' : ''))) {
          sel.value = row ? row.role : 'student';
          return;
        }
        try {
          await API.setUserRole(sel.dataset.role, next);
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
        if (!can('roles')) { showMsg($('#studentMsg'), 'err', permNote('roles')); cb.checked = !cb.checked; return; }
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
      '<div class="table-wrap"><table class="admin-table"><thead><tr><th scope="col">Student</th><th scope="col">Quiz</th><th scope="col">Score</th><th scope="col">Marks</th><th scope="col">Result</th><th scope="col">Time</th><th scope="col">Date</th></tr></thead><tbody>' +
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
    '<li><strong>explanation</strong> is required for every row. Quoted fields with commas are supported.</li>' +
    '<li>Imported questions start as <strong>draft</strong> — approve and publish them in the Questions tab. Only published questions appear to students.</li>' +
    '<li>Before importing, rows are checked for <strong>duplicates</strong> against each other and the loaded question bank; you can cancel or import anyway.</li></ul>' +
    (can('content') ? '' : '<div class="warn-box" role="note">' + esc(permNote('content')) + '</div>') +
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
      status: 'draft', is_published: false,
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
        ' valid, ' + errors.length + ' with errors. Checking for duplicates…';
      /* Duplicate check: rows vs each other + loaded/fetched question bank,
         plus the server check per row for smaller files when available. */
      var bank = state.questionsCache.slice();
      try {
        var fetched = asArray(await API.adminList('questions', { limit: 500 }));
        var seenIds = {};
        bank.forEach(function (r) { if (r.id != null) seenIds[String(r.id)] = true; });
        fetched.forEach(function (r) { if (r.id == null || !seenIds[String(r.id)]) bank.push(r); });
      } catch (e) { /* use whatever is already loaded */ }
      var dupWarnings = [];
      for (var di = 0; di < valid.length; di++) {
        var row = valid[di];
        var others = valid.filter(function (o) { return o !== row; })
          .map(function (o) { return { stem: o.stem, _line: o._line, _source: 'this CSV file' }; });
        var found = findDuplicates(row.stem, others.concat(bank), null);
        if (apiHas('checkDuplicateQuestion') && valid.length <= 50) {
          try { found = mergeDups(found, await serverDuplicates(row.stem, null, null)); } catch (e) {}
        }
        if (found.length) dupWarnings.push({ line: row._line, stem: row.stem, dups: found });
      }
      if (dupWarnings.length) {
        $('#importReport').innerHTML = '<div class="warn-box" role="alert">⚠️ <strong>Possible duplicates in this CSV (' +
          dupWarnings.length + ' row(s)):</strong><ul class="dup-list">' +
          dupWarnings.map(function (w) {
            return '<li><strong>Row ' + esc(w.line) + ':</strong> ' + esc(w.stem) + '<ul>' +
              w.dups.map(function (d) {
                return '<li>' + Math.round(d.score * 100) + '% similar' +
                  (d.line ? ' to CSV row ' + esc(d.line) : '') + ' — ' + esc(d.stem) +
                  ' <span class="muted">[' + esc(d.source) + ']</span></li>';
              }).join('') + '</ul></li>';
          }).join('') + '</ul></div>';
        progress.textContent = '';
        if (!confirm('Possible duplicate question(s) found in ' + dupWarnings.length +
            ' CSV row(s). See the list on the page.\n\nImport anyway?')) {
          showMsg($('#importMsg'), 'err', 'Import cancelled — remove or edit the duplicate rows in your CSV, then import again. Nothing was imported.');
          return;
        }
      }
      progress.textContent = 'Importing valid rows…';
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

/* ---------- Reports & feedback inbox ---------- */
function personLabel(r) {
  if (!r) return '—';
  var who = r.reporter_name || r.reporter_email || r.name || r.email ||
    (r.reporter && (r.reporter.full_name || r.reporter.email)) ||
    (r.user && (r.user.full_name || r.user.email)) || r.reporter_id || r.user_id;
  return who ? String(who) : 'Guest / unknown';
}
function reportQuestion(r) {
  return (r && (r.question_stem || r.question_text || r.stem ||
    (r.question && r.question.stem))) || (r && r.question_id ? 'Question ' + r.question_id : '—');
}
SECTION_LOADERS.inbox = async function () {
  var body = $('#inboxBody');
  body.innerHTML =
    '<div class="card"><h3>🚩 Question reports</h3><div id="reportMsg" class="msg" role="alert"></div>' +
    '<p class="small muted">Students report a question when something looks wrong. Resolve it after fixing the question, or dismiss it if the question is fine.</p>' +
    '<div class="toolbar"><div class="field"><label for="reportStatus">Status</label>' +
    '<select id="reportStatus" aria-label="Filter reports by status"><option value="">All</option>' +
    '<option value="open" selected>Open</option><option value="resolved">Resolved</option>' +
    '<option value="dismissed">Dismissed</option><option value="pending">Pending</option></select></div>' +
    '<button class="btn btn-pri btn-sm" id="reportApply" type="button">Apply filter</button></div>' +
    '<div id="reportList"><p class="admin-loading">Loading…</p></div></div>' +
    '<div class="card"><h3>💬 Student feedback</h3><div id="feedbackList"><p class="admin-loading">Loading…</p></div></div>';
  async function renderReports() {
    var list = $('#reportList');
    if (!apiHas('listReports')) { list.innerHTML = pendingHtml('Question reports inbox'); return; }
    list.innerHTML = '<p class="admin-loading">Loading reports…</p>';
    var status = $('#reportStatus').value;
    var rows = asArray(await API.listReports(status ? { status: status } : {}));
    if (status) rows = rows.filter(function (r) { return String(r.status || 'open') === status; });
    if (!rows.length) {
      list.innerHTML = emptyHtml('🚩', 'No reports here', status
        ? 'No ' + status + ' question reports. When students report a question, it will appear here.'
        : 'No question reports yet. When students report a question, it will appear here.');
      return;
    }
    list.innerHTML = '<p class="result-count">' + rows.length + ' report(s)</p>' +
      '<div class="table-wrap"><table class="admin-table"><thead><tr><th scope="col">Question</th><th scope="col">Reason</th>' +
      '<th scope="col">Reporter</th><th scope="col">Status</th><th scope="col">Date</th><th scope="col">Actions</th></tr></thead><tbody>' +
      rows.map(function (r) {
        var st = String(r.status || 'open');
        var open = (st === 'open' || st === 'pending' || st === 'new');
        return '<tr><td><strong>' + esc(reportQuestion(r)) + '</strong>' +
          ((r.details || r.message) ? '<div class="muted small">' + esc(r.details || r.message) + '</div>' : '') +
          '</td><td>' + esc(r.reason || r.category || '—') + '</td><td>' + esc(personLabel(r)) +
          '</td><td><span class="badge b-report-' + esc(st) + '">' + esc(st) + '</span></td><td>' +
          esc(fmtDate(r.created_at)) + '</td><td class="row-actions">' +
          (open
            ? '<button class="btn btn-ghost btn-sm" type="button" data-report-resolve="' + esc(r.id) + '">✓ Resolve</button>' +
              '<button class="btn btn-ghost btn-sm" type="button" data-report-dismiss="' + esc(r.id) + '">Dismiss</button>'
            : '<span class="muted small">Done</span>') +
          '</td></tr>';
      }).join('') + '</tbody></table></div>';
    $$('[data-report-resolve],[data-report-dismiss]', list).forEach(function (b) {
      b.addEventListener('click', async function () {
        if (!can('inbox')) { showMsg($('#reportMsg'), 'err', permNote('inbox')); return; }
        var action = b.hasAttribute('data-report-resolve') ? 'resolved' : 'dismissed';
        var id = b.dataset.reportResolve || b.dataset.reportDismiss;
        if (!apiHas('resolveReport')) { showMsg($('#reportMsg'), 'err', pendingMsg('Resolving reports')); return; }
        setBusy(b, true, '…');
        try {
          await API.resolveReport(id, action);
          showMsg($('#reportMsg'), 'ok', 'Report ' + action + '.');
          await renderReports();
        } catch (e) { showMsg($('#reportMsg'), 'err', 'Could not update report: ' + errText(e)); setBusy(b, false); }
      });
    });
    gateMutations(list);
  }
  async function renderFeedback() {
    var list = $('#feedbackList');
    if (!apiHas('listFeedback')) { list.innerHTML = pendingHtml('Student feedback inbox'); return; }
    var rows = asArray(await API.listFeedback({}));
    if (!rows.length) {
      list.innerHTML = emptyHtml('💬', 'No feedback yet', 'When students send feedback, it will appear here.');
      return;
    }
    list.innerHTML = '<p class="result-count">' + rows.length + ' feedback message(s)</p>' +
      '<div class="table-wrap"><table class="admin-table"><thead><tr><th scope="col">From</th><th scope="col">Message</th>' +
      '<th scope="col">Status</th><th scope="col">Date</th></tr></thead><tbody>' +
      rows.map(function (r) {
        return '<tr><td><strong>' + esc(personLabel(r)) + '</strong>' +
          (r.category || r.subject ? '<div class="muted small">' + esc(r.category || r.subject) + '</div>' : '') +
          '</td><td>' + esc(r.message || r.body || r.text || '—') +
          (r.rating != null ? '<div class="muted small">Rating: ' + esc(r.rating) + '</div>' : '') +
          '</td><td><span class="badge b-draft">' + esc(r.status || 'new') + '</span></td><td>' +
          esc(fmtDate(r.created_at)) + '</td></tr>';
      }).join('') + '</tbody></table></div>';
  }
  $('#reportApply').addEventListener('click', function () {
    renderReports().catch(function (e) { showMsg($('#reportMsg'), 'err', 'Could not load reports: ' + errText(e)); });
  });
  await renderReports();
  await renderFeedback();
};

/* ---------- Announcements ---------- */
SECTION_LOADERS.announcements = async function () {
  var body = $('#announcementsBody');
  body.innerHTML =
    '<div class="card"><h3>📢 Send an announcement</h3><div id="annMsg" class="msg" role="alert"></div>' +
    (can('announce') ? '' : '<div class="warn-box" role="note">' + esc(permNote('announce')) + '</div>') +
    '<form id="annForm" novalidate><div class="form-grid">' +
    '<div class="field"><label for="annTitle">Title *</label><input id="annTitle" type="text" placeholder="e.g. New MDCAT quizzes added" required></div>' +
    '<div class="field"><label for="annLevel">Audience</label><select id="annLevel" aria-label="Announcement audience level"></select>' +
    '<span class="hint">All students, or only one level.</span></div>' +
    '<div class="field wide"><label for="annBody">Message *</label>' +
    '<textarea id="annBody" rows="4" placeholder="Write the announcement students will see…" required></textarea></div>' +
    '</div><div class="btn-row"><button class="btn btn-pri" id="annSend" type="submit">Send announcement</button></div></form></div>' +
    '<div class="card"><h3>Past announcements</h3><div id="annList"><p class="admin-loading">Loading…</p></div></div>';
  await loadLookups();
  fillSelect($('#annLevel'), state.lookups.levels, 'All students (every level)');
  function renderPast(rows) {
    var list = $('#annList');
    if (!rows || !rows.length) {
      list.innerHTML = emptyHtml('📢', 'No past announcements to show',
        apiHas('listAnnouncements') ? 'Announcements you send will be listed here.'
          : 'Past announcements will be listed here when the backend provides them. Sending uses the announcement service above.');
      return;
    }
    list.innerHTML = '<div class="table-wrap"><table class="admin-table"><thead><tr><th scope="col">Title</th>' +
      '<th scope="col">Message</th><th scope="col">Audience</th><th scope="col">Date</th></tr></thead><tbody>' +
      rows.map(function (r) {
        return '<tr><td><strong>' + esc(r.title || '—') + '</strong></td><td>' + esc(r.body || r.message || '') +
          '</td><td>' + esc(r.level_id ? lookupName('levels', r.level_id) : (r.audience || 'All students')) +
          '</td><td>' + esc(fmtDate(r.created_at)) + '</td></tr>';
      }).join('') + '</tbody></table></div>';
  }
  if (apiHas('listAnnouncements')) {
    try { renderPast(asArray(await API.listAnnouncements({}))); }
    catch (e) { $('#annList').innerHTML = pendingHtml('Past announcements'); }
  } else { renderPast(null); }
  $('#annForm').addEventListener('submit', async function (ev) {
    ev.preventDefault(); clearFieldErrors(ev.target); clearMsg($('#annMsg'));
    if (!can('announce')) { showMsg($('#annMsg'), 'err', permNote('announce')); return; }
    var title = $('#annTitle').value.trim(), text = $('#annBody').value.trim();
    if (!title) { fieldError($('#annTitle'), 'Announcement title is required.'); $('#annTitle').focus(); return; }
    if (!text) { fieldError($('#annBody'), 'Announcement message is required.'); $('#annBody').focus(); return; }
    var levelId = $('#annLevel').value || null;
    if (!confirm('Send this announcement to ' +
        (levelId ? lookupName('levels', levelId) + ' students' : 'ALL students') + '?\n\n' + title + '\n' + text)) return;
    if (!apiHas('sendAnnouncement')) { showMsg($('#annMsg'), 'err', pendingMsg('Sending announcements')); return; }
    var btn = $('#annSend'); setBusy(btn, true, 'Sending…');
    try {
      var res = await API.sendAnnouncement({
        title: title, body: text, message: text,
        audience: levelId ? 'level' : 'all', level_id: levelId
      });
      showMsg($('#annMsg'), 'ok', 'Announcement sent.');
      ev.target.reset(); fillSelect($('#annLevel'), state.lookups.levels, 'All students (every level)');
      var past = asArray(res && (res.announcements || res.items || res));
      if (past.length) renderPast(past);
      else if (apiHas('listAnnouncements')) renderPast(asArray(await API.listAnnouncements({})));
    } catch (e) { showMsg($('#annMsg'), 'err', 'Send failed: ' + errText(e)); }
    finally { setBusy(btn, false); gateMutations(document); }
  });
};

/* ---------- Backups & activity logs ---------- */
SECTION_LOADERS.backups = async function () {
  var body = $('#backupsBody');
  body.innerHTML =
    '<div class="card"><h3>💾 Backups</h3><div id="backupMsg" class="msg" role="alert"></div>' +
    '<p class="small muted">Automatic backups activate when the backend is connected, and how often they run depends on the backend provider. ' +
    'Until then, use <strong>Download data export</strong> below to keep your own copy of questions and results.</p>' +
    '<div id="backupStatus"><p class="admin-loading">Loading backup status…</p></div>' +
    '<div class="form-grid"><div class="field"><label for="backupSchedule">Backup schedule</label>' +
    '<select id="backupSchedule" aria-label="Backup schedule"><option value="manual">Manual only</option>' +
    '<option value="daily">Daily</option><option value="weekly">Weekly</option></select>' +
    '<span class="hint">Super admin only. Takes effect when the backend backup service is connected.</span></div></div>' +
    '<div class="btn-row">' +
    '<button class="btn btn-ghost" id="backupScheduleSave" type="button">Save schedule</button>' +
    '<button class="btn btn-pri" id="backupTrigger" type="button">▶ Run backup now</button>' +
    '<button class="btn btn-ghost" id="backupExport" type="button">⬇ Download data export (questions + results CSV)</button>' +
    '</div>' + (can('backup') ? '' : '<p class="small muted">' + esc(permNote('backup')) + '</p>') + '</div>' +
    '<div class="card"><h3>🧾 Activity log</h3><div id="logMsg" class="msg" role="alert"></div>' +
    '<div class="toolbar"><div class="field grow"><label for="logSearch">Filter activity</label>' +
    '<input id="logSearch" type="search" placeholder="Search who, action or item…" aria-label="Filter activity log"></div>' +
    '<button class="btn btn-pri btn-sm" id="logApply" type="button">Apply filter</button></div>' +
    '<div id="logList"><p class="admin-loading">Loading…</p></div></div>';
  async function renderStatus() {
    var box = $('#backupStatus');
    if (!apiHas('getBackupStatus')) { box.innerHTML = pendingHtml('Automatic backup status'); return; }
    try {
      var st = await API.getBackupStatus() || {};
      if (st.schedule) $('#backupSchedule').value = st.schedule;
      var rows = [
        ['Status', st.status || (st.enabled ? 'Enabled' : 'Not enabled yet')],
        ['Schedule', st.schedule || '—'],
        ['Last backup', st.last_backup_at || st.last_backup ? fmtDate(st.last_backup_at || st.last_backup) : 'No backup yet'],
        ['Next backup', st.next_backup_at || st.next_backup ? fmtDate(st.next_backup_at || st.next_backup) : '—'],
        ['Provider', st.provider || 'Backend provider (when connected)']
      ];
      box.innerHTML = '<div class="table-wrap"><table class="admin-table"><tbody>' +
        rows.map(function (r) {
          return '<tr><th scope="row">' + esc(r[0]) + '</th><td>' + esc(r[1]) + '</td></tr>';
        }).join('') + '</tbody></table></div>' +
        (st.message ? '<p class="small muted">' + esc(st.message) + '</p>' : '');
    } catch (e) { box.innerHTML = pendingHtml('Automatic backup status'); }
    gateMutations(document);
  }
  $('#backupTrigger').addEventListener('click', async function () {
    if (!can('backup')) { showMsg($('#backupMsg'), 'err', permNote('backup')); return; }
    if (!apiHas('triggerBackup')) { showMsg($('#backupMsg'), 'err', pendingMsg('Running a backup')); return; }
    if (!confirm('Run a backup now?')) return;
    var btn = this; setBusy(btn, true, 'Backing up…');
    try {
      var res = await API.triggerBackup();
      showMsg($('#backupMsg'), 'ok', (res && res.message) || 'Backup started. Check the status above in a moment.');
      await renderStatus();
    } catch (e) { showMsg($('#backupMsg'), 'err', 'Backup failed: ' + errText(e)); }
    finally { setBusy(btn, false); gateMutations(document); }
  });
  $('#backupScheduleSave').addEventListener('click', async function () {
    if (!can('backup')) { showMsg($('#backupMsg'), 'err', permNote('backup')); return; }
    var save = apiHas('updateBackupSettings') ? 'updateBackupSettings'
      : (apiHas('setBackupSchedule') ? 'setBackupSchedule' : null);
    if (!save) { showMsg($('#backupMsg'), 'err', pendingMsg('Saving the backup schedule')); return; }
    var btn = this; setBusy(btn, true, 'Saving…');
    try {
      await API[save]({ schedule: $('#backupSchedule').value, backup_schedule: $('#backupSchedule').value });
      showMsg($('#backupMsg'), 'ok', 'Backup schedule saved. Automatic backups run when the backend backup service is connected.');
      await renderStatus();
    } catch (e) { showMsg($('#backupMsg'), 'err', 'Save failed: ' + errText(e)); }
    finally { setBusy(btn, false); gateMutations(document); }
  });
  $('#backupExport').addEventListener('click', async function () {
    if (!can('export')) { showMsg($('#backupMsg'), 'err', permNote('export')); return; }
    var btn = this; setBusy(btn, true, 'Preparing…');
    try {
      await loadLookups();
      var qRows = asArray(await API.adminExportQuestions()).map(questionToCsvRow);
      var rRows = asArray(await API.adminExportResults({}));
      if (!qRows.length && !rRows.length) {
        showMsg($('#backupMsg'), 'err', 'Nothing to export yet — no questions or results in the database.');
        return;
      }
      if (qRows.length) downloadCsv('online-mcq-test-questions-export.csv', rowsToCsv(qRows, CSV_COLUMNS));
      if (rRows.length) downloadCsv('online-mcq-test-results-export.csv', rowsToCsv(rRows));
      showMsg($('#backupMsg'), 'ok', 'Data export downloaded: ' + qRows.length + ' question row(s), ' +
        rRows.length + ' result row(s). Keep these files private — questions include correct answers.');
    } catch (e) { showMsg($('#backupMsg'), 'err', 'Export failed: ' + errText(e)); }
    finally { setBusy(btn, false); gateMutations(document); }
  });
  async function renderLogs() {
    var list = $('#logList');
    if (!apiHas('listActivityLogs')) { list.innerHTML = pendingHtml('Activity log'); return; }
    list.innerHTML = '<p class="admin-loading">Loading activity…</p>';
    var q = $('#logSearch').value.trim();
    var rows = asArray(await API.listActivityLogs(q ? { search: q } : {}));
    if (q) {
      var needle = q.toLowerCase();
      rows = rows.filter(function (r) {
        return JSON.stringify(r || {}).toLowerCase().indexOf(needle) >= 0;
      });
    }
    if (!rows.length) {
      list.innerHTML = emptyHtml('🧾', 'No activity yet',
        'Admin actions (creating, approving, deleting, role changes…) will be recorded here.');
      return;
    }
    list.innerHTML = '<p class="result-count">' + rows.length + ' entr' + (rows.length === 1 ? 'y' : 'ies') + '</p>' +
      '<div class="table-wrap"><table class="admin-table"><thead><tr><th scope="col">Who</th><th scope="col">Action</th>' +
      '<th scope="col">Item</th><th scope="col">Details</th><th scope="col">Time</th></tr></thead><tbody>' +
      rows.map(function (r) {
        var details = r.details || r.meta || r.changes || '';
        if (details && typeof details === 'object') details = JSON.stringify(details);
        return '<tr><td><strong>' + esc(r.user_name || r.actor_name || r.email || r.actor_email || personLabel(r)) + '</strong>' +
          (r.role || r.actor_role ? '<div class="muted small">' + esc(r.role || r.actor_role) + '</div>' : '') +
          '</td><td>' + esc(r.action || '—') + '</td><td>' +
          esc([r.entity || r.entity_type || r.resource, r.entity_id || r.resource_id].filter(Boolean).join(' · ') || '—') +
          '</td><td class="small">' + esc(details || '—') + '</td><td>' + esc(fmtDate(r.created_at)) + '</td></tr>';
      }).join('') + '</tbody></table></div>';
  }
  $('#logApply').addEventListener('click', function () {
    renderLogs().catch(function (e) { showMsg($('#logMsg'), 'err', 'Could not load activity: ' + errText(e)); });
  });
  $('#logSearch').addEventListener('keydown', function (ev) {
    if (ev.key === 'Enter') { ev.preventDefault(); $('#logApply').click(); }
  });
  await renderStatus();
  await renderLogs();
};

/* ---------- Roles & permissions ---------- */
SECTION_LOADERS.roles = async function () {
  var body = $('#rolesBody');
  var matrix = [
    ['View panel, lists, results, reports, feedback, logs', 1, 1, 1, 0],
    ['Create / edit / delete levels, subjects, chapters, topics, questions, quizzes', 1, 1, 0, 0],
    ['Question approval (approve / reject / publish)', 1, 1, 0, 0],
    ['Resolve / dismiss question reports', 1, 1, 0, 0],
    ['Send announcements', 1, 1, 0, 0],
    ['Import questions (CSV)', 1, 1, 0, 0],
    ['Download data export (questions + results)', 1, 1, 0, 0],
    ['Site settings', 1, 0, 0, 0],
    ['Backup schedule + run backup', 1, 0, 0, 0],
    ['Change user roles / activate-deactivate accounts', 1, 0, 0, 0],
    ['Take quizzes as a student', 1, 1, 1, 1]
  ];
  function cell(v) { return v ? '<span aria-label="allowed">✅</span>' : '<span aria-label="not allowed">—</span>'; }
  body.innerHTML =
    '<div class="card"><h3>Your role</h3>' + roleBannerHtml() +
    '<p class="small muted">Signed in as <strong>' + esc((state.profile && (state.profile.email || state.profile.full_name)) || '—') +
    '</strong> · role: <strong>' + esc(roleLabel(currentRole())) + '</strong>' +
    (currentRole() === 'admin' ? ' (legacy role, treated as super_admin until the backend assigns a new role)' : '') +
    '. Role changes are made by a super admin in <strong>Users &amp; Roles</strong>. ' +
    'These rules are also enforced by the backend — hiding a button here is never the only protection.</p></div>' +
    '<div class="card"><h3>Permission matrix</h3>' +
    '<div class="table-wrap"><table class="admin-table"><thead><tr><th scope="col">What they can do</th>' +
    '<th scope="col">Super admin</th><th scope="col">Editor</th><th scope="col">Viewer</th><th scope="col">Student</th></tr></thead><tbody>' +
    matrix.map(function (r) {
      return '<tr><td>' + esc(r[0]) + '</td><td>' + cell(r[1]) + '</td><td>' + cell(r[2]) +
        '</td><td>' + cell(r[3]) + '</td><td>' + cell(r[4]) + '</td></tr>';
    }).join('') + '</tbody></table></div>' +
    '<p class="small muted">If an account role is missing or not recognised, the panel stays read-only in a pending state — no powers are granted until a super admin sets viewer, editor or super_admin.</p></div>';
};

/* ---------- Settings ---------- */
SECTION_LOADERS.settings = async function () {
  var body = $('#settingsBody');
  body.innerHTML =
    '<div class="card"><h3>Site settings</h3><div id="settingsMsg" class="msg" role="alert"></div>' +
    (can('settings') ? '' : '<div class="warn-box" role="note">' + esc(permNote('settings')) + '</div>') +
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
  document.addEventListener('submit', guardMutationSubmit, true);
  var panel = $('#panelView');
  if (panel && window.MutationObserver) {
    var gating = false;
    new MutationObserver(function () {
      if (gating) return; gating = true;
      requestAnimationFrame(function () { gateMutations(document); gating = false; });
    }).observe(panel, { childList: true, subtree: true });
  }
  initChrome();
  initAuth();
  initTabs();
  checkAuth().catch(function (e) { globalMsg('err', 'Could not start the admin panel: ' + errText(e)); });
});
})();
