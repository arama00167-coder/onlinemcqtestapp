-- ============================================================================
-- Online MCQ Test (onlinemcqtestapp.vercel.app) — Supabase migration 001: schema
-- Adapted from backend/schema.sql for Supabase (PostgreSQL + Auth + RLS).
--
-- KEY ADAPTATIONS vs the plain-Postgres schema:
--   * profiles.id references auth.users(id); Supabase Auth owns passwords,
--     sessions and email verification, so there is NO password_hash column
--     and NO sessions / password_reset_tokens / email_verification_tokens
--     tables. Profiles are created by the handle_new_user() trigger (003).
--   * Access control is Row Level Security (002) + SECURITY DEFINER RPCs
--     (003), not a private API server. Correct answers still live ONLY in
--     question_answers, which students can never read (002).
--   * question_reports.reason includes the extra UI values
--     'wrong_explanation' and 'outdated'.
--   * attempts gains a passing_marks snapshot column.
--   * pg_trgm indexes support duplicate detection + subject search.
--   * Leaderboard views expose aggregates only (no email / private fields).
--
-- Idempotent where sensible: IF NOT EXISTS / CREATE OR REPLACE throughout,
-- so re-running never deletes data. Run order: 001 -> 002 -> 003 -> 004.
-- FIRST SUPER ADMIN: register normally through the site, then run in the
-- Supabase SQL editor:
--   update public.profiles set role = 'super_admin' where email = 'you@example.com';
-- ============================================================================

create extension if not exists pgcrypto;                 -- gen_random_uuid()
create extension if not exists pg_trgm with schema public; -- similarity() etc.

-- ============================================================================
-- STRUCTURE: levels / curricula / programs / subjects / chapters / topics
-- ============================================================================

create table if not exists public.levels (
  id           uuid primary key default gen_random_uuid(),
  slug         text unique not null,
  name         text not null,
  description  text,
  sort_order   int not null default 0,
  is_published boolean not null default true,
  created_at   timestamptz not null default now()
);

create table if not exists public.curricula (
  id         uuid primary key default gen_random_uuid(),
  slug       text unique not null,
  name       text not null,
  sort_order int not null default 0,
  created_at timestamptz not null default now()
);

create table if not exists public.programs (
  id         uuid primary key default gen_random_uuid(),
  slug       text unique not null,
  name       text not null,
  level_id   uuid references public.levels(id) on delete set null,
  sort_order int not null default 0,
  created_at timestamptz not null default now()
);

create table if not exists public.subjects (
  id          uuid primary key default gen_random_uuid(),
  level_id    uuid references public.levels(id) on delete cascade,
  slug        text not null,
  name        text not null,
  icon        text,
  description text,
  sort_order  int not null default 0,
  created_at  timestamptz not null default now(),
  unique (level_id, slug)
);

create table if not exists public.chapters (
  id         uuid primary key default gen_random_uuid(),
  subject_id uuid references public.subjects(id) on delete cascade,
  slug       text not null,
  name       text not null,
  sort_order int not null default 0,
  created_at timestamptz not null default now(),
  unique (subject_id, slug)
);

create table if not exists public.topics (
  id         uuid primary key default gen_random_uuid(),
  chapter_id uuid references public.chapters(id) on delete cascade,
  slug       text not null,
  name       text not null,
  sort_order int not null default 0,
  created_at timestamptz not null default now(),
  unique (chapter_id, slug)
);

-- ============================================================================
-- PROFILES (1:1 with auth.users; created by trigger in 003)
-- Roles: student / viewer (read-only staff) / editor (content) /
-- super_admin (everything). Role can never be set from signup metadata.
-- ============================================================================

create table if not exists public.profiles (
  id                 uuid primary key references auth.users(id) on delete cascade,
  email              text not null,
  full_name          text,
  role               text not null default 'student'
                       check (role in ('student','viewer','editor','super_admin')),
  level_id           uuid references public.levels(id) on delete set null,
  curriculum_id      uuid references public.curricula(id) on delete set null,
  program_id         uuid references public.programs(id) on delete set null,
  is_active          boolean not null default true,
  notification_prefs jsonb not null
                       default '{"announcements": true, "results": true, "reminders": false}'::jsonb
                       check (jsonb_typeof(notification_prefs) = 'object'),
  email_verified_at  timestamptz,
  last_login_at      timestamptz,
  created_at         timestamptz not null default now(),
  updated_at         timestamptz not null default now()
);

create unique index if not exists idx_profiles_email_lower
  on public.profiles (lower(email));

-- ============================================================================
-- QUESTIONS + ANSWERS
-- options format by type:
--   mcq / picture                  -> JSON array of strings ["A","B","C","D"]
--   true_false/fill_blank/one_word -> []
--   matching                       -> {"left":[...], "right":[...]}
-- status workflow: draft -> pending -> approved -> published, or rejected.
-- is_published mirrors status (kept in sync by trigger below) and is the
-- student-facing switch checked by RLS + RPCs.
-- ============================================================================

create table if not exists public.questions (
  id              uuid primary key default gen_random_uuid(),
  type            text not null
                    check (type in ('mcq','true_false','fill_blank','matching','one_word','picture')),
  stem            text not null check (length(trim(stem)) > 0),
  options         jsonb not null default '[]'::jsonb
                    check (jsonb_typeof(options) in ('array','object')),
  image_url       text,
  level_id        uuid references public.levels(id) on delete set null,
  curriculum_id   uuid references public.curricula(id) on delete set null,
  program_id      uuid references public.programs(id) on delete set null,
  subject_id      uuid references public.subjects(id) on delete set null,
  chapter_id      uuid references public.chapters(id) on delete set null,
  topic_id        uuid references public.topics(id) on delete set null,
  difficulty      text not null default 'Easy'
                    check (difficulty in ('Beginner','Easy','Medium','Advanced','Expert')),
  marks           numeric(6,2) not null default 1 check (marks > 0),
  status          text not null default 'draft'
                    check (status in ('draft','pending','approved','published','rejected')),
  is_published    boolean not null default false,
  normalized_text text,
  search_vector   tsvector generated always as
                    (to_tsvector('english', coalesce(stem, ''))) stored,
  reviewed_by     uuid references public.profiles(id) on delete set null,
  reviewed_at     timestamptz,
  created_by      uuid references public.profiles(id) on delete set null,
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now()
);

-- Correct answers live apart from questions; RLS (002) gives students and
-- anon NO access to this table at all. Only the submit RPCs (003) read it
-- on a student's behalf, after submission.
-- correct_answer format by type:
--   mcq / picture         -> {"index": 0}
--   true_false            -> {"value": true}
--   fill_blank / one_word -> {"accepted": ["text", ...]}
--   matching              -> {"pairs": [[leftIdx, rightIdx], ...]}
-- Student-submitted answers use the same shapes, except fill_blank/one_word
-- which submit {"text": "..."}.
create table if not exists public.question_answers (
  question_id    uuid primary key references public.questions(id) on delete cascade,
  correct_answer jsonb not null,
  explanation    text not null default '',
  created_at     timestamptz not null default now(),
  updated_at     timestamptz not null default now()
);

-- Normalisation for duplicate detection + fill-in answer comparison:
-- lower-case, strip punctuation, collapse whitespace. Kept in SQL so every
-- writer (admin UI, CSV import, manual SQL) produces the same value.
create or replace function public.normalize_question_text(input text)
returns text
language sql
immutable
set search_path = public
as $$
  select trim(regexp_replace(
           regexp_replace(lower(coalesce(input, '')), '[^a-z0-9 ]+', ' ', 'g'),
           '\s+', ' ', 'g'));
$$;

create or replace function public.set_question_normalized_text()
returns trigger
language plpgsql
set search_path = public
as $$
begin
  new.normalized_text := public.normalize_question_text(new.stem);
  return new;
end;
$$;

drop trigger if exists trg_questions_normalized on public.questions;
create trigger trg_questions_normalized
  before insert or update of stem on public.questions
  for each row execute function public.set_question_normalized_text();

-- Keep status and is_published in sync whichever one a writer changes:
--   * status changed            -> is_published := (status = 'published')
--   * only is_published changed -> true promotes status to 'published';
--     false demotes a 'published' status back to 'approved'
--   * insert with is_published=true and default status 'draft' (legacy
--     writers / CSV import) promotes status to 'published'.
create or replace function public.sync_question_published()
returns trigger
language plpgsql
set search_path = public
as $$
begin
  if tg_op = 'INSERT' then
    if new.status = 'published' then
      new.is_published := true;
    elsif new.is_published then
      new.status := 'published';
    end if;
  elsif new.status is distinct from old.status then
    new.is_published := (new.status = 'published');
  elsif new.is_published is distinct from old.is_published then
    if new.is_published then
      new.status := 'published';
    elsif new.status = 'published' then
      new.status := 'approved';
    end if;
  end if;
  return new;
end;
$$;

drop trigger if exists trg_questions_sync_published on public.questions;
create trigger trg_questions_sync_published
  before insert or update on public.questions
  for each row execute function public.sync_question_published();

-- ============================================================================
-- QUIZZES
-- access: 'free' / 'premium'. Premium quizzes need an active entitlement
-- (checked in the RPCs, 003). Marking a quiz premium sells nothing by
-- itself; entitlements are granted manually / by a future payment webhook.
-- A student's weak-topic practice quiz is an unpublished row with
-- created_by = that student (see create_weak_topic_practice in 003).
-- ============================================================================

create table if not exists public.quizzes (
  id               uuid primary key default gen_random_uuid(),
  slug             text unique,
  title            text not null,
  description      text,
  quiz_type        text not null default 'custom'
                     check (quiz_type in ('quick','standard','chapter','topic','midterm','mock','daily','custom')),
  access           text not null default 'free' check (access in ('free','premium')),
  total_questions  int check (total_questions > 0),
  duration_minutes int check (duration_minutes > 0),
  passing_marks    numeric(8,2) check (passing_marks >= 0),
  level_id         uuid references public.levels(id) on delete set null,
  curriculum_id    uuid references public.curricula(id) on delete set null,
  program_id       uuid references public.programs(id) on delete set null,
  subject_id       uuid references public.subjects(id) on delete set null,
  chapter_id       uuid references public.chapters(id) on delete set null,
  topic_id         uuid references public.topics(id) on delete set null,
  difficulty       text check (difficulty in ('Beginner','Easy','Medium','Advanced','Expert')),
  is_published     boolean not null default false,
  created_by       uuid references public.profiles(id) on delete set null,
  created_at       timestamptz not null default now(),
  updated_at       timestamptz not null default now()
);

create table if not exists public.quiz_questions (
  quiz_id     uuid not null references public.quizzes(id) on delete cascade,
  question_id uuid not null references public.questions(id) on delete cascade,
  sort_order  int not null default 0,
  created_at  timestamptz not null default now(),
  primary key (quiz_id, question_id)
);

-- ============================================================================
-- ATTEMPTS (written ONLY by the submit RPCs after server-side scoring;
-- RLS gives authenticated users no direct insert/update — see 002)
-- ============================================================================

create table if not exists public.attempts (
  id                 uuid primary key default gen_random_uuid(),
  student_id         uuid references public.profiles(id) on delete cascade,
  quiz_id            uuid references public.quizzes(id) on delete set null,
  quiz_title         text not null,
  mode               text not null default 'quiz' check (mode in ('quiz','daily')),
  total_questions    int,
  correct_count      int,
  incorrect_count    int,
  unattempted_count  int,
  obtained_marks     numeric(8,2),
  total_marks        numeric(8,2),
  passing_marks      numeric(8,2),
  percentage         numeric(5,2),
  passed             boolean,
  time_taken_seconds int,
  points             int,
  created_at         timestamptz not null default now()
);

-- Snapshot columns keep history readable even if a question is later edited
-- or deleted (question_id is set null on delete, snapshot remains).
-- subject/chapter/topic ids are plain uuids (no FK) for the same reason.
create table if not exists public.attempt_answers (
  id                uuid primary key default gen_random_uuid(),
  attempt_id        uuid not null references public.attempts(id) on delete cascade,
  question_id       uuid references public.questions(id) on delete set null,
  question_snapshot jsonb not null,
  student_answer    jsonb,
  correct_answer    jsonb,
  explanation       text,
  is_correct        boolean,
  marks_awarded     numeric(6,2),
  subject_id        uuid,
  chapter_id        uuid,
  topic_id          uuid,
  subject_name      text,
  chapter_name      text,
  topic_name        text,
  created_at        timestamptz not null default now()
);

-- ============================================================================
-- STUDENT LISTS + DRAFTS
-- bookmarks = save a quiz for later; favourites = favourite quizzes (kept
-- for compatibility); favourite_questions = favourite single questions.
-- ============================================================================

create table if not exists public.bookmarks (
  student_id uuid not null references public.profiles(id) on delete cascade,
  quiz_id    uuid not null references public.quizzes(id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (student_id, quiz_id)
);

create table if not exists public.favourites (
  student_id uuid not null references public.profiles(id) on delete cascade,
  quiz_id    uuid not null references public.quizzes(id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (student_id, quiz_id)
);

create table if not exists public.favourite_questions (
  student_id  uuid not null references public.profiles(id) on delete cascade,
  question_id uuid not null references public.questions(id) on delete cascade,
  created_at  timestamptz not null default now(),
  primary key (student_id, question_id)
);

create table if not exists public.attempt_drafts (
  student_id        uuid not null references public.profiles(id) on delete cascade,
  quiz_id           uuid not null references public.quizzes(id) on delete cascade,
  answers           jsonb not null default '{}'::jsonb,
  current_index     int not null default 0,
  marked            jsonb not null default '[]'::jsonb,
  remaining_seconds int,
  created_at        timestamptz not null default now(),
  updated_at        timestamptz not null default now(),
  primary key (student_id, quiz_id)
);

-- ============================================================================
-- ANNOUNCEMENTS + NOTIFICATIONS
-- announcements: the message staff send (kept for history/audit).
-- notifications: delivery rows. user_id NULL = broadcast to every user;
-- a set user_id = one person's notification (e.g. report resolved).
-- notification_reads: per-user read receipts, so one broadcast row can be
-- read/unread independently by each student.
-- ============================================================================

create table if not exists public.announcements (
  id         uuid primary key default gen_random_uuid(),
  title      text not null check (length(trim(title)) > 0),
  body       text not null default '',
  link_url   text,
  audience   text not null default 'all'
               check (audience in ('all','student','viewer','editor','super_admin')),
  is_active  boolean not null default true,
  starts_at  timestamptz,
  ends_at    timestamptz,
  created_by uuid references public.profiles(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (ends_at is null or starts_at is null or ends_at > starts_at)
);

create table if not exists public.notifications (
  id              uuid primary key default gen_random_uuid(),
  user_id         uuid references public.profiles(id) on delete cascade,  -- null = broadcast
  announcement_id uuid references public.announcements(id) on delete cascade,
  kind            text not null default 'announcement'
                    check (kind in ('announcement','result','report','system')),
  title           text not null,
  body            text not null default '',
  link_url        text,
  created_by      uuid references public.profiles(id) on delete set null,
  expires_at      timestamptz,
  created_at      timestamptz not null default now()
);

create table if not exists public.notification_reads (
  notification_id uuid not null references public.notifications(id) on delete cascade,
  user_id         uuid not null references public.profiles(id) on delete cascade,
  read_at         timestamptz not null default now(),
  primary key (notification_id, user_id)
);

-- ============================================================================
-- MODERATION: question reports + general feedback
-- reason values match the report form in the UI (js/play.js).
-- ============================================================================

create table if not exists public.question_reports (
  id              uuid primary key default gen_random_uuid(),
  question_id     uuid not null references public.questions(id) on delete cascade,
  reporter_id     uuid references public.profiles(id) on delete set null,
  reason          text not null
                    check (reason in ('wrong_answer','wrong_explanation','typo',
                                      'unclear','outdated','duplicate',
                                      'inappropriate','other')),
  details         text,
  status          text not null default 'open'
                    check (status in ('open','resolved','dismissed')),
  resolution_note text,
  resolved_by     uuid references public.profiles(id) on delete set null,
  resolved_at     timestamptz,
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now()
);

create table if not exists public.feedback (
  id          uuid primary key default gen_random_uuid(),
  user_id     uuid references public.profiles(id) on delete set null,  -- null = guest
  name        text,
  email       text,
  category    text not null default 'other'
                check (category in ('bug','suggestion','content','other')),
  message     text not null check (length(trim(message)) > 0),
  page_url    text,
  status      text not null default 'new'
                check (status in ('new','reviewed','resolved','dismissed')),
  reviewed_by uuid references public.profiles(id) on delete set null,
  reviewed_at timestamptz,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now()
);

-- ============================================================================
-- ENTITLEMENTS (premium access — no payments are taken by this schema)
-- One row = one user's right to premium content for a period. Rows are
-- created ONLY by a super_admin or a verified payment-provider webhook.
-- The partial unique index stops a webhook replay granting twice.
-- ============================================================================

create table if not exists public.entitlements (
  id           uuid primary key default gen_random_uuid(),
  user_id      uuid not null references public.profiles(id) on delete cascade,
  plan         text not null default 'premium',
  status       text not null default 'pending'
                 check (status in ('pending','active','expired','cancelled')),
  provider     text,        -- e.g. 'payoneer' once a provider is chosen
  provider_ref text,        -- provider's transaction/subscription id
  starts_at    timestamptz,
  expires_at   timestamptz,
  created_at   timestamptz not null default now(),
  updated_at   timestamptz not null default now(),
  check (expires_at is null or starts_at is null or expires_at > starts_at)
);

-- ============================================================================
-- AUDIT LOG + BACKUP RECORDS + SITE SETTINGS + DELETION REQUESTS
-- activity_logs.details holds small before/after facts — never passwords
-- or tokens. A backup_records row exists only when a backup actually ran
-- (or honestly failed); location is never a public dump URL.
-- Account deletion is reviewed, never instant self-delete.
-- ============================================================================

create table if not exists public.activity_logs (
  id         uuid primary key default gen_random_uuid(),
  actor_id   uuid references public.profiles(id) on delete set null,
  action     text not null,          -- e.g. 'question.status', 'user.role'
  entity     text not null,          -- e.g. 'question', 'profile', 'quiz'
  entity_id  uuid,
  details    jsonb not null default '{}'::jsonb
               check (jsonb_typeof(details) = 'object'),
  created_at timestamptz not null default now()
);

create table if not exists public.backup_records (
  id           uuid primary key default gen_random_uuid(),
  kind         text not null default 'manual'
                 check (kind in ('manual','scheduled','provider_snapshot')),
  status       text not null default 'pending'
                 check (status in ('pending','running','completed','failed')),
  location     text,
  size_bytes   bigint check (size_bytes is null or size_bytes >= 0),
  error        text,
  triggered_by uuid references public.profiles(id) on delete set null,
  started_at   timestamptz,
  completed_at timestamptz,
  created_at   timestamptz not null default now()
);

create table if not exists public.site_settings (
  key        text primary key,
  value      jsonb not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.account_deletion_requests (
  id          uuid primary key default gen_random_uuid(),
  user_id     uuid not null references public.profiles(id) on delete cascade,
  reason      text,
  status      text not null default 'pending'
                check (status in ('pending','completed','rejected')),
  handled_by  uuid references public.profiles(id) on delete set null,
  handled_at  timestamptz,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now()
);

-- ============================================================================
-- INDEXES (every FK, plus the hot query paths)
-- ============================================================================

create index if not exists idx_programs_level       on public.programs(level_id, sort_order);
create index if not exists idx_profiles_role        on public.profiles(role) where is_active;
create index if not exists idx_profiles_level       on public.profiles(level_id);
create index if not exists idx_profiles_curriculum  on public.profiles(curriculum_id);
create index if not exists idx_profiles_program     on public.profiles(program_id);
create index if not exists idx_subjects_level       on public.subjects(level_id, sort_order);
create index if not exists idx_chapters_subject     on public.chapters(subject_id, sort_order);
create index if not exists idx_topics_chapter       on public.topics(chapter_id, sort_order);

create index if not exists idx_questions_published  on public.questions(is_published, level_id);
create index if not exists idx_questions_status     on public.questions(status, subject_id);
create index if not exists idx_questions_type       on public.questions(type);
create index if not exists idx_questions_subject    on public.questions(subject_id);
create index if not exists idx_questions_chapter    on public.questions(chapter_id);
create index if not exists idx_questions_topic      on public.questions(topic_id);
create index if not exists idx_questions_curriculum on public.questions(curriculum_id);
create index if not exists idx_questions_program    on public.questions(program_id);
create index if not exists idx_questions_difficulty on public.questions(difficulty);
create index if not exists idx_questions_created_by on public.questions(created_by);
create index if not exists idx_questions_reviewed_by on public.questions(reviewed_by);
-- Exact-duplicate lookup hashes the text (a plain btree on long stems can
-- exceed Postgres index row limits); near-duplicates use pg_trgm below.
create index if not exists idx_questions_normalized_hash
  on public.questions (md5(normalized_text)) where normalized_text is not null;
create index if not exists idx_questions_normalized_trgm
  on public.questions using gin (normalized_text gin_trgm_ops);
create index if not exists idx_questions_search_vector
  on public.questions using gin (search_vector);
create index if not exists idx_subjects_name_trgm
  on public.subjects using gin (name gin_trgm_ops);

create index if not exists idx_quizzes_published    on public.quizzes(is_published, level_id);
create index if not exists idx_quizzes_subject      on public.quizzes(subject_id);
create index if not exists idx_quizzes_chapter      on public.quizzes(chapter_id);
create index if not exists idx_quizzes_topic        on public.quizzes(topic_id);
create index if not exists idx_quizzes_curriculum   on public.quizzes(curriculum_id);
create index if not exists idx_quizzes_program      on public.quizzes(program_id);
create index if not exists idx_quizzes_access       on public.quizzes(access) where is_published;
create index if not exists idx_quizzes_created_by   on public.quizzes(created_by);
create index if not exists idx_quiz_questions_q     on public.quiz_questions(question_id);
create index if not exists idx_quiz_questions_order on public.quiz_questions(quiz_id, sort_order);

create index if not exists idx_attempts_student     on public.attempts(student_id, created_at desc);
create index if not exists idx_attempts_created     on public.attempts(created_at desc);
create index if not exists idx_attempts_quiz        on public.attempts(quiz_id);
create index if not exists idx_attempts_mode_date   on public.attempts(mode, created_at desc);
create index if not exists idx_attempt_answers_att  on public.attempt_answers(attempt_id);
create index if not exists idx_attempt_answers_q    on public.attempt_answers(question_id);
create index if not exists idx_attempt_answers_subj on public.attempt_answers(subject_id);
create index if not exists idx_attempt_answers_topic on public.attempt_answers(topic_id);

create index if not exists idx_bookmarks_quiz       on public.bookmarks(quiz_id);
create index if not exists idx_favourites_quiz      on public.favourites(quiz_id);
create index if not exists idx_fav_questions_q      on public.favourite_questions(question_id);
create index if not exists idx_attempt_drafts_quiz  on public.attempt_drafts(quiz_id);

create index if not exists idx_announcements_active on public.announcements(is_active, starts_at, ends_at);
create index if not exists idx_announcements_by     on public.announcements(created_by);
create index if not exists idx_notifications_user   on public.notifications(user_id, created_at desc);
create index if not exists idx_notifications_created on public.notifications(created_at desc);
create index if not exists idx_notifications_ann    on public.notifications(announcement_id);
create index if not exists idx_notifications_by     on public.notifications(created_by);
create index if not exists idx_notification_reads_user on public.notification_reads(user_id);

create index if not exists idx_reports_status       on public.question_reports(status, created_at desc);
create index if not exists idx_reports_question     on public.question_reports(question_id);
create index if not exists idx_reports_reporter     on public.question_reports(reporter_id);
create index if not exists idx_reports_resolved_by  on public.question_reports(resolved_by);
-- One open report per reporter per question.
create unique index if not exists idx_reports_open_unique
  on public.question_reports(question_id, reporter_id) where status = 'open';
create index if not exists idx_feedback_status      on public.feedback(status, created_at desc);
create index if not exists idx_feedback_user        on public.feedback(user_id);
create index if not exists idx_feedback_reviewed_by on public.feedback(reviewed_by);

create index if not exists idx_entitlements_user    on public.entitlements(user_id, status);
create unique index if not exists idx_entitlements_provider_ref
  on public.entitlements(provider, provider_ref) where provider_ref is not null;

create index if not exists idx_activity_actor       on public.activity_logs(actor_id, created_at desc);
create index if not exists idx_activity_entity      on public.activity_logs(entity, entity_id);
create index if not exists idx_activity_created     on public.activity_logs(created_at desc);
create index if not exists idx_backups_created      on public.backup_records(created_at desc);
create index if not exists idx_backups_triggered_by on public.backup_records(triggered_by);

create index if not exists idx_deletion_req_handled on public.account_deletion_requests(handled_by);
-- At most one open deletion request per user.
create unique index if not exists idx_deletion_req_open
  on public.account_deletion_requests(user_id) where status = 'pending';

-- Backfill normalized_text for any pre-existing rows (fresh DB: no-op).
update public.questions
   set normalized_text = public.normalize_question_text(stem)
 where normalized_text is null;

-- ============================================================================
-- updated_at triggers (every table that has an updated_at column)
-- ============================================================================

create or replace function public.set_updated_at()
returns trigger
language plpgsql
set search_path = public
as $$
begin
  new.updated_at := now();
  return new;
end;
$$;

drop trigger if exists trg_profiles_updated on public.profiles;
create trigger trg_profiles_updated before update on public.profiles
  for each row execute function public.set_updated_at();

drop trigger if exists trg_questions_updated on public.questions;
create trigger trg_questions_updated before update on public.questions
  for each row execute function public.set_updated_at();

drop trigger if exists trg_question_answers_updated on public.question_answers;
create trigger trg_question_answers_updated before update on public.question_answers
  for each row execute function public.set_updated_at();

drop trigger if exists trg_quizzes_updated on public.quizzes;
create trigger trg_quizzes_updated before update on public.quizzes
  for each row execute function public.set_updated_at();

drop trigger if exists trg_attempt_drafts_updated on public.attempt_drafts;
create trigger trg_attempt_drafts_updated before update on public.attempt_drafts
  for each row execute function public.set_updated_at();

drop trigger if exists trg_announcements_updated on public.announcements;
create trigger trg_announcements_updated before update on public.announcements
  for each row execute function public.set_updated_at();

drop trigger if exists trg_reports_updated on public.question_reports;
create trigger trg_reports_updated before update on public.question_reports
  for each row execute function public.set_updated_at();

drop trigger if exists trg_feedback_updated on public.feedback;
create trigger trg_feedback_updated before update on public.feedback
  for each row execute function public.set_updated_at();

drop trigger if exists trg_entitlements_updated on public.entitlements;
create trigger trg_entitlements_updated before update on public.entitlements
  for each row execute function public.set_updated_at();

drop trigger if exists trg_deletion_req_updated on public.account_deletion_requests;
create trigger trg_deletion_req_updated before update on public.account_deletion_requests
  for each row execute function public.set_updated_at();

drop trigger if exists trg_site_settings_updated on public.site_settings;
create trigger trg_site_settings_updated before update on public.site_settings
  for each row execute function public.set_updated_at();

-- ============================================================================
-- LEADERBOARD VIEWS (aggregate-only; students only, active accounts only)
-- Deliberately NOT security_invoker: the view owner aggregates across all
-- attempts, while the exposed columns are only name + totals — never email
-- or any other private profile field. Weekly/monthly use the database
-- clock (UTC on Supabase): week starts Monday, month is calendar month.
-- ============================================================================

create or replace view public.leaderboard_overall
  with (security_invoker = false) as
select a.student_id,
       coalesce(nullif(trim(p.full_name), ''), 'Student') as full_name,
       count(*)::int                                      as attempts_count,
       coalesce(sum(a.points), 0)::int                    as total_points,
       round(avg(a.percentage), 2)                        as avg_percentage,
       max(a.percentage)                                  as best_percentage
  from public.attempts a
  join public.profiles p on p.id = a.student_id
 where p.role = 'student' and p.is_active
 group by a.student_id, p.full_name;

create or replace view public.leaderboard_weekly
  with (security_invoker = false) as
select a.student_id,
       coalesce(nullif(trim(p.full_name), ''), 'Student') as full_name,
       count(*)::int                                      as attempts_count,
       coalesce(sum(a.points), 0)::int                    as total_points,
       round(avg(a.percentage), 2)                        as avg_percentage,
       max(a.percentage)                                  as best_percentage
  from public.attempts a
  join public.profiles p on p.id = a.student_id
 where p.role = 'student' and p.is_active
   and a.created_at >= date_trunc('week', now())
 group by a.student_id, p.full_name;

create or replace view public.leaderboard_monthly
  with (security_invoker = false) as
select a.student_id,
       coalesce(nullif(trim(p.full_name), ''), 'Student') as full_name,
       count(*)::int                                      as attempts_count,
       coalesce(sum(a.points), 0)::int                    as total_points,
       round(avg(a.percentage), 2)                        as avg_percentage,
       max(a.percentage)                                  as best_percentage
  from public.attempts a
  join public.profiles p on p.id = a.student_id
 where p.role = 'student' and p.is_active
   and a.created_at >= date_trunc('month', now())
 group by a.student_id, p.full_name;

grant select on public.leaderboard_overall to anon, authenticated;
grant select on public.leaderboard_weekly  to anon, authenticated;
grant select on public.leaderboard_monthly to anon, authenticated;
