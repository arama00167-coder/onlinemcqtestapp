-- ============================================================================
-- Online MCQ Test — Supabase migration 002: Row Level Security
-- Run AFTER 20260101000100_schema.sql, BEFORE 003 (RPCs) and 004 (seed).
--
-- MODEL
--   * RLS is enabled on EVERY public table. The browser only ever holds the
--     anon/publishable key + the signed-in user's JWT, so these policies
--     are the real access control. The service_role key bypasses RLS and
--     must never reach the frontend.
--   * Roles: student < viewer (read-only staff) < editor (content) <
--     super_admin (everything). "staff" = viewer/editor/super_admin.
--   * question_answers has NO anon/student policy at all: correct answers
--     and explanations are unreachable from the browser before submission.
--     Students receive them only inside the submit RPC result (003).
--   * attempts / attempt_answers have no direct insert/update policy:
--     scores are written only by the SECURITY DEFINER submit RPCs (003).
--   * Delete rights: structure/content rows (curricula, programs, chapters,
--     topics, quiz_questions, announcements) can be deleted by editor+;
--     levels, subjects, questions, quizzes and question_answers only by
--     super_admin (deleting them cascades widely).
--   * Idempotent: every policy is dropped if it exists before creation.
-- ============================================================================

-- ============================================================================
-- ROLE HELPERS (SECURITY DEFINER so policy checks on profiles do not
-- recurse into profiles' own policies; stable + fixed search_path).
-- An inactive (blocked) account resolves to NULL role: staff powers are
-- lost immediately, while "own row" policies still apply by auth.uid().
-- ============================================================================

create or replace function public.current_role()
returns text
language sql
stable
security definer
set search_path = public
as $$
  select p.role
    from public.profiles p
   where p.id = auth.uid()
     and p.is_active;
$$;

create or replace function public.is_staff()
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select coalesce(public.current_role() in ('viewer','editor','super_admin'), false);
$$;

create or replace function public.is_editor()
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select coalesce(public.current_role() in ('editor','super_admin'), false);
$$;

create or replace function public.is_super_admin()
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select coalesce(public.current_role() = 'super_admin', false);
$$;

-- ============================================================================
-- ENABLE RLS ON EVERY PUBLIC TABLE
-- ============================================================================

alter table public.levels                    enable row level security;
alter table public.curricula                 enable row level security;
alter table public.programs                  enable row level security;
alter table public.profiles                  enable row level security;
alter table public.subjects                  enable row level security;
alter table public.chapters                  enable row level security;
alter table public.topics                    enable row level security;
alter table public.questions                 enable row level security;
alter table public.question_answers          enable row level security;
alter table public.quizzes                   enable row level security;
alter table public.quiz_questions            enable row level security;
alter table public.attempts                  enable row level security;
alter table public.attempt_answers           enable row level security;
alter table public.bookmarks                 enable row level security;
alter table public.favourites                enable row level security;
alter table public.favourite_questions       enable row level security;
alter table public.attempt_drafts            enable row level security;
alter table public.announcements             enable row level security;
alter table public.notifications             enable row level security;
alter table public.notification_reads        enable row level security;
alter table public.question_reports          enable row level security;
alter table public.feedback                  enable row level security;
alter table public.entitlements              enable row level security;
alter table public.activity_logs             enable row level security;
alter table public.backup_records            enable row level security;
alter table public.site_settings             enable row level security;
alter table public.account_deletion_requests enable row level security;

-- ============================================================================
-- STRUCTURE: levels / curricula / programs / subjects / chapters / topics
-- Public catalogue (levels only when published, unless staff);
-- editor+ insert/update; delete editor+ except levels/subjects
-- (super_admin only — see header note).
-- ============================================================================

drop policy if exists levels_select on public.levels;
create policy levels_select on public.levels
  for select to anon, authenticated
  using (is_published or public.is_staff());
drop policy if exists levels_insert on public.levels;
create policy levels_insert on public.levels
  for insert to authenticated with check (public.is_editor());
drop policy if exists levels_update on public.levels;
create policy levels_update on public.levels
  for update to authenticated
  using (public.is_editor()) with check (public.is_editor());
drop policy if exists levels_delete on public.levels;
create policy levels_delete on public.levels
  for delete to authenticated using (public.is_super_admin());

drop policy if exists curricula_select on public.curricula;
create policy curricula_select on public.curricula
  for select to anon, authenticated using (true);
drop policy if exists curricula_insert on public.curricula;
create policy curricula_insert on public.curricula
  for insert to authenticated with check (public.is_editor());
drop policy if exists curricula_update on public.curricula;
create policy curricula_update on public.curricula
  for update to authenticated
  using (public.is_editor()) with check (public.is_editor());
drop policy if exists curricula_delete on public.curricula;
create policy curricula_delete on public.curricula
  for delete to authenticated using (public.is_editor());

drop policy if exists programs_select on public.programs;
create policy programs_select on public.programs
  for select to anon, authenticated using (true);
drop policy if exists programs_insert on public.programs;
create policy programs_insert on public.programs
  for insert to authenticated with check (public.is_editor());
drop policy if exists programs_update on public.programs;
create policy programs_update on public.programs
  for update to authenticated
  using (public.is_editor()) with check (public.is_editor());
drop policy if exists programs_delete on public.programs;
create policy programs_delete on public.programs
  for delete to authenticated using (public.is_editor());

drop policy if exists subjects_select on public.subjects;
create policy subjects_select on public.subjects
  for select to anon, authenticated using (true);
drop policy if exists subjects_insert on public.subjects;
create policy subjects_insert on public.subjects
  for insert to authenticated with check (public.is_editor());
drop policy if exists subjects_update on public.subjects;
create policy subjects_update on public.subjects
  for update to authenticated
  using (public.is_editor()) with check (public.is_editor());
drop policy if exists subjects_delete on public.subjects;
create policy subjects_delete on public.subjects
  for delete to authenticated using (public.is_super_admin());

drop policy if exists chapters_select on public.chapters;
create policy chapters_select on public.chapters
  for select to anon, authenticated using (true);
drop policy if exists chapters_insert on public.chapters;
create policy chapters_insert on public.chapters
  for insert to authenticated with check (public.is_editor());
drop policy if exists chapters_update on public.chapters;
create policy chapters_update on public.chapters
  for update to authenticated
  using (public.is_editor()) with check (public.is_editor());
drop policy if exists chapters_delete on public.chapters;
create policy chapters_delete on public.chapters
  for delete to authenticated using (public.is_editor());

drop policy if exists topics_select on public.topics;
create policy topics_select on public.topics
  for select to anon, authenticated using (true);
drop policy if exists topics_insert on public.topics;
create policy topics_insert on public.topics
  for insert to authenticated with check (public.is_editor());
drop policy if exists topics_update on public.topics;
create policy topics_update on public.topics
  for update to authenticated
  using (public.is_editor()) with check (public.is_editor());
drop policy if exists topics_delete on public.topics;
create policy topics_delete on public.topics
  for delete to authenticated using (public.is_editor());

-- ============================================================================
-- PROFILES: own row or staff can read; a user may insert only their own
-- student profile (the auth trigger in 003 normally does this) and update
-- their own row — but role / is_active / email / id changes are blocked
-- for non-super_admins by the guard trigger below, even though the update
-- policy itself allows the row. Super_admin can update anyone and is the
-- only role that can delete a profile directly.
-- ============================================================================

drop policy if exists profiles_select on public.profiles;
create policy profiles_select on public.profiles
  for select to authenticated
  using (id = auth.uid() or public.is_staff());
drop policy if exists profiles_insert on public.profiles;
create policy profiles_insert on public.profiles
  for insert to authenticated
  with check (id = auth.uid() and role = 'student' and is_active);
drop policy if exists profiles_update on public.profiles;
create policy profiles_update on public.profiles
  for update to authenticated
  using (id = auth.uid() or public.is_super_admin())
  with check (id = auth.uid() or public.is_super_admin());
drop policy if exists profiles_delete on public.profiles;
create policy profiles_delete on public.profiles
  for delete to authenticated using (public.is_super_admin());

-- Guard: a signed-in non-super_admin can never change role, is_active,
-- email or id on any profile (including their own). Calls that do not come
-- through the API roles — SQL editor (postgres), service_role, and our own
-- SECURITY DEFINER functions (handle_new_user email sync, 003) — run as a
-- different current_user and are allowed, which is also how the first
-- super_admin is promoted.
create or replace function public.guard_profile_update()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if current_user in ('anon', 'authenticated')
     and not public.is_super_admin()
     and (new.role      is distinct from old.role
       or new.is_active is distinct from old.is_active
       or new.email     is distinct from old.email
       or new.id        is distinct from old.id) then
    raise exception 'Only a super admin can change role, active status, email or id'
      using errcode = '42501';
  end if;
  return new;
end;
$$;

drop trigger if exists trg_profiles_guard_update on public.profiles;
create trigger trg_profiles_guard_update
  before update on public.profiles
  for each row execute function public.guard_profile_update();

-- ============================================================================
-- QUESTIONS: published questions are public (stem/options only — answers
-- are in question_answers); staff see drafts too. Editor+ writes,
-- super_admin deletes.
-- ============================================================================

drop policy if exists questions_select on public.questions;
create policy questions_select on public.questions
  for select to anon, authenticated
  using ((status = 'published' and is_published) or public.is_staff());
drop policy if exists questions_insert on public.questions;
create policy questions_insert on public.questions
  for insert to authenticated with check (public.is_editor());
drop policy if exists questions_update on public.questions;
create policy questions_update on public.questions
  for update to authenticated
  using (public.is_editor()) with check (public.is_editor());
drop policy if exists questions_delete on public.questions;
create policy questions_delete on public.questions
  for delete to authenticated using (public.is_super_admin());

-- QUESTION ANSWERS: staff-only, full stop. No policy exists for anon or
-- students, so no select/insert/update/delete is possible for them.
drop policy if exists question_answers_select on public.question_answers;
create policy question_answers_select on public.question_answers
  for select to authenticated using (public.is_staff());
drop policy if exists question_answers_insert on public.question_answers;
create policy question_answers_insert on public.question_answers
  for insert to authenticated with check (public.is_editor());
drop policy if exists question_answers_update on public.question_answers;
create policy question_answers_update on public.question_answers
  for update to authenticated
  using (public.is_editor()) with check (public.is_editor());
drop policy if exists question_answers_delete on public.question_answers;
create policy question_answers_delete on public.question_answers
  for delete to authenticated using (public.is_super_admin());

-- ============================================================================
-- QUIZZES + QUIZ_QUESTIONS
-- Published quizzes are public; staff see all; a student also sees their
-- own unpublished weak-topic practice quiz (created_by = them, made by the
-- RPC in 003). Premium access itself is enforced in the RPCs (003), since
-- the quiz list/title may be shown publicly while questions stay gated.
-- Editor+ insert/update, super_admin deletes quizzes; editor+ may delete
-- quiz_questions links.
-- ============================================================================

drop policy if exists quizzes_select on public.quizzes;
create policy quizzes_select on public.quizzes
  for select to anon, authenticated
  using (is_published or public.is_staff() or created_by = auth.uid());
drop policy if exists quizzes_insert on public.quizzes;
create policy quizzes_insert on public.quizzes
  for insert to authenticated with check (public.is_editor());
drop policy if exists quizzes_update on public.quizzes;
create policy quizzes_update on public.quizzes
  for update to authenticated
  using (public.is_editor()) with check (public.is_editor());
drop policy if exists quizzes_delete on public.quizzes;
create policy quizzes_delete on public.quizzes
  for delete to authenticated using (public.is_super_admin());

drop policy if exists quiz_questions_select on public.quiz_questions;
create policy quiz_questions_select on public.quiz_questions
  for select to anon, authenticated
  using (exists (
    select 1 from public.quizzes q
     where q.id = quiz_questions.quiz_id
       and (q.is_published or public.is_staff() or q.created_by = auth.uid())
  ));
drop policy if exists quiz_questions_insert on public.quiz_questions;
create policy quiz_questions_insert on public.quiz_questions
  for insert to authenticated with check (public.is_editor());
drop policy if exists quiz_questions_update on public.quiz_questions;
create policy quiz_questions_update on public.quiz_questions
  for update to authenticated
  using (public.is_editor()) with check (public.is_editor());
drop policy if exists quiz_questions_delete on public.quiz_questions;
create policy quiz_questions_delete on public.quiz_questions
  for delete to authenticated using (public.is_editor());

-- ============================================================================
-- ATTEMPTS + ATTEMPT_ANSWERS: read own (or staff). NO direct insert or
-- update policy for anyone through the API — rows are created only by the
-- SECURITY DEFINER submit RPCs (003), so scores cannot be forged.
-- Super_admin may delete (e.g. removing a test/spam attempt).
-- ============================================================================

drop policy if exists attempts_select on public.attempts;
create policy attempts_select on public.attempts
  for select to authenticated
  using (student_id = auth.uid() or public.is_staff());
drop policy if exists attempts_delete on public.attempts;
create policy attempts_delete on public.attempts
  for delete to authenticated using (public.is_super_admin());

drop policy if exists attempt_answers_select on public.attempt_answers;
create policy attempt_answers_select on public.attempt_answers
  for select to authenticated
  using (public.is_staff() or exists (
    select 1 from public.attempts a
     where a.id = attempt_answers.attempt_id
       and a.student_id = auth.uid()
  ));
drop policy if exists attempt_answers_delete on public.attempt_answers;
create policy attempt_answers_delete on public.attempt_answers
  for delete to authenticated using (public.is_super_admin());

-- ============================================================================
-- OWN-ROW TABLES: bookmarks / favourites / favourite_questions /
-- attempt_drafts / notification_reads — full CRUD on own rows only.
-- ============================================================================

drop policy if exists bookmarks_select on public.bookmarks;
create policy bookmarks_select on public.bookmarks
  for select to authenticated using (student_id = auth.uid());
drop policy if exists bookmarks_insert on public.bookmarks;
create policy bookmarks_insert on public.bookmarks
  for insert to authenticated with check (student_id = auth.uid());
drop policy if exists bookmarks_update on public.bookmarks;
create policy bookmarks_update on public.bookmarks
  for update to authenticated
  using (student_id = auth.uid()) with check (student_id = auth.uid());
drop policy if exists bookmarks_delete on public.bookmarks;
create policy bookmarks_delete on public.bookmarks
  for delete to authenticated using (student_id = auth.uid());

drop policy if exists favourites_select on public.favourites;
create policy favourites_select on public.favourites
  for select to authenticated using (student_id = auth.uid());
drop policy if exists favourites_insert on public.favourites;
create policy favourites_insert on public.favourites
  for insert to authenticated with check (student_id = auth.uid());
drop policy if exists favourites_update on public.favourites;
create policy favourites_update on public.favourites
  for update to authenticated
  using (student_id = auth.uid()) with check (student_id = auth.uid());
drop policy if exists favourites_delete on public.favourites;
create policy favourites_delete on public.favourites
  for delete to authenticated using (student_id = auth.uid());

drop policy if exists favourite_questions_select on public.favourite_questions;
create policy favourite_questions_select on public.favourite_questions
  for select to authenticated using (student_id = auth.uid());
drop policy if exists favourite_questions_insert on public.favourite_questions;
create policy favourite_questions_insert on public.favourite_questions
  for insert to authenticated with check (student_id = auth.uid());
drop policy if exists favourite_questions_update on public.favourite_questions;
create policy favourite_questions_update on public.favourite_questions
  for update to authenticated
  using (student_id = auth.uid()) with check (student_id = auth.uid());
drop policy if exists favourite_questions_delete on public.favourite_questions;
create policy favourite_questions_delete on public.favourite_questions
  for delete to authenticated using (student_id = auth.uid());

drop policy if exists attempt_drafts_select on public.attempt_drafts;
create policy attempt_drafts_select on public.attempt_drafts
  for select to authenticated using (student_id = auth.uid());
drop policy if exists attempt_drafts_insert on public.attempt_drafts;
create policy attempt_drafts_insert on public.attempt_drafts
  for insert to authenticated with check (student_id = auth.uid());
drop policy if exists attempt_drafts_update on public.attempt_drafts;
create policy attempt_drafts_update on public.attempt_drafts
  for update to authenticated
  using (student_id = auth.uid()) with check (student_id = auth.uid());
drop policy if exists attempt_drafts_delete on public.attempt_drafts;
create policy attempt_drafts_delete on public.attempt_drafts
  for delete to authenticated using (student_id = auth.uid());

drop policy if exists notification_reads_select on public.notification_reads;
create policy notification_reads_select on public.notification_reads
  for select to authenticated using (user_id = auth.uid());
drop policy if exists notification_reads_insert on public.notification_reads;
create policy notification_reads_insert on public.notification_reads
  for insert to authenticated with check (user_id = auth.uid());
drop policy if exists notification_reads_update on public.notification_reads;
create policy notification_reads_update on public.notification_reads
  for update to authenticated
  using (user_id = auth.uid()) with check (user_id = auth.uid());
drop policy if exists notification_reads_delete on public.notification_reads;
create policy notification_reads_delete on public.notification_reads
  for delete to authenticated using (user_id = auth.uid());

-- ============================================================================
-- ANNOUNCEMENTS + NOTIFICATIONS
-- Active announcements inside their start/end window are public; staff see
-- all. Notifications are for signed-in users: own rows + broadcasts
-- (user_id null), hidden after expiry. Editor+ writes both.
-- ============================================================================

drop policy if exists announcements_select on public.announcements;
create policy announcements_select on public.announcements
  for select to anon, authenticated
  using (public.is_staff() or (
    is_active
    and (starts_at is null or starts_at <= now())
    and (ends_at is null or ends_at > now())
  ));
drop policy if exists announcements_insert on public.announcements;
create policy announcements_insert on public.announcements
  for insert to authenticated with check (public.is_editor());
drop policy if exists announcements_update on public.announcements;
create policy announcements_update on public.announcements
  for update to authenticated
  using (public.is_editor()) with check (public.is_editor());
drop policy if exists announcements_delete on public.announcements;
create policy announcements_delete on public.announcements
  for delete to authenticated using (public.is_editor());

drop policy if exists notifications_select on public.notifications;
create policy notifications_select on public.notifications
  for select to authenticated
  using ((user_id = auth.uid() or user_id is null)
         and (expires_at is null or expires_at > now()));
drop policy if exists notifications_insert on public.notifications;
create policy notifications_insert on public.notifications
  for insert to authenticated with check (public.is_editor());
drop policy if exists notifications_update on public.notifications;
create policy notifications_update on public.notifications
  for update to authenticated
  using (public.is_editor()) with check (public.is_editor());
drop policy if exists notifications_delete on public.notifications;
create policy notifications_delete on public.notifications
  for delete to authenticated using (public.is_editor());

-- ============================================================================
-- MODERATION: question_reports + feedback
-- A signed-in student reports as themselves and can follow their own
-- reports; staff read and update (resolve/dismiss) all reports.
-- Feedback may be sent by guests (user_id null) or as oneself; only staff
-- can read/update it, super_admin can delete.
-- ============================================================================

drop policy if exists question_reports_select on public.question_reports;
create policy question_reports_select on public.question_reports
  for select to authenticated
  using (reporter_id = auth.uid() or public.is_staff());
drop policy if exists question_reports_insert on public.question_reports;
create policy question_reports_insert on public.question_reports
  for insert to authenticated with check (reporter_id = auth.uid());
drop policy if exists question_reports_update on public.question_reports;
create policy question_reports_update on public.question_reports
  for update to authenticated
  using (public.is_staff()) with check (public.is_staff());
drop policy if exists question_reports_delete on public.question_reports;
create policy question_reports_delete on public.question_reports
  for delete to authenticated using (public.is_super_admin());

drop policy if exists feedback_select on public.feedback;
create policy feedback_select on public.feedback
  for select to authenticated using (public.is_staff());
drop policy if exists feedback_insert on public.feedback;
create policy feedback_insert on public.feedback
  for insert to anon, authenticated
  with check (user_id is null or user_id = auth.uid());
drop policy if exists feedback_update on public.feedback;
create policy feedback_update on public.feedback
  for update to authenticated
  using (public.is_staff()) with check (public.is_staff());
drop policy if exists feedback_delete on public.feedback;
create policy feedback_delete on public.feedback
  for delete to authenticated using (public.is_super_admin());

-- ============================================================================
-- ENTITLEMENTS / ACTIVITY LOGS / BACKUP RECORDS / SITE SETTINGS /
-- ACCOUNT DELETION REQUESTS
-- ============================================================================

drop policy if exists entitlements_select on public.entitlements;
create policy entitlements_select on public.entitlements
  for select to authenticated
  using (user_id = auth.uid() or public.is_staff());
drop policy if exists entitlements_insert on public.entitlements;
create policy entitlements_insert on public.entitlements
  for insert to authenticated with check (public.is_super_admin());
drop policy if exists entitlements_update on public.entitlements;
create policy entitlements_update on public.entitlements
  for update to authenticated
  using (public.is_super_admin()) with check (public.is_super_admin());
drop policy if exists entitlements_delete on public.entitlements;
create policy entitlements_delete on public.entitlements
  for delete to authenticated using (public.is_super_admin());

-- Audit trail: staff can read and append their own entries; nobody can
-- edit or delete history through the API.
drop policy if exists activity_logs_select on public.activity_logs;
create policy activity_logs_select on public.activity_logs
  for select to authenticated using (public.is_staff());
drop policy if exists activity_logs_insert on public.activity_logs;
create policy activity_logs_insert on public.activity_logs
  for insert to authenticated
  with check (public.is_staff() and actor_id = auth.uid());

drop policy if exists backup_records_select on public.backup_records;
create policy backup_records_select on public.backup_records
  for select to authenticated using (public.is_staff());
drop policy if exists backup_records_insert on public.backup_records;
create policy backup_records_insert on public.backup_records
  for insert to authenticated with check (public.is_super_admin());
drop policy if exists backup_records_update on public.backup_records;
create policy backup_records_update on public.backup_records
  for update to authenticated
  using (public.is_super_admin()) with check (public.is_super_admin());
drop policy if exists backup_records_delete on public.backup_records;
create policy backup_records_delete on public.backup_records
  for delete to authenticated using (public.is_super_admin());

-- Public settings (site notice, adsense id, premium flag...) are readable
-- by everyone; only super_admin changes them. Never store secrets here.
drop policy if exists site_settings_select on public.site_settings;
create policy site_settings_select on public.site_settings
  for select to anon, authenticated using (true);
drop policy if exists site_settings_insert on public.site_settings;
create policy site_settings_insert on public.site_settings
  for insert to authenticated with check (public.is_super_admin());
drop policy if exists site_settings_update on public.site_settings;
create policy site_settings_update on public.site_settings
  for update to authenticated
  using (public.is_super_admin()) with check (public.is_super_admin());
drop policy if exists site_settings_delete on public.site_settings;
create policy site_settings_delete on public.site_settings
  for delete to authenticated using (public.is_super_admin());

drop policy if exists account_deletion_requests_select on public.account_deletion_requests;
create policy account_deletion_requests_select on public.account_deletion_requests
  for select to authenticated
  using (user_id = auth.uid() or public.is_super_admin());
drop policy if exists account_deletion_requests_insert on public.account_deletion_requests;
create policy account_deletion_requests_insert on public.account_deletion_requests
  for insert to authenticated with check (user_id = auth.uid());
drop policy if exists account_deletion_requests_update on public.account_deletion_requests;
create policy account_deletion_requests_update on public.account_deletion_requests
  for update to authenticated
  using (public.is_super_admin()) with check (public.is_super_admin());
drop policy if exists account_deletion_requests_delete on public.account_deletion_requests;
create policy account_deletion_requests_delete on public.account_deletion_requests
  for delete to authenticated using (public.is_super_admin());

-- ============================================================================
-- STORAGE: public bucket for question images.
-- Anyone can view images (they appear inside published questions);
-- only editor+ can upload/replace/delete.
-- ============================================================================

insert into storage.buckets (id, name, public)
values ('question-images', 'question-images', true)
on conflict (id) do nothing;

drop policy if exists question_images_select on storage.objects;
create policy question_images_select on storage.objects
  for select to anon, authenticated
  using (bucket_id = 'question-images');
drop policy if exists question_images_insert on storage.objects;
create policy question_images_insert on storage.objects
  for insert to authenticated
  with check (bucket_id = 'question-images' and public.is_editor());
drop policy if exists question_images_update on storage.objects;
create policy question_images_update on storage.objects
  for update to authenticated
  using (bucket_id = 'question-images' and public.is_editor())
  with check (bucket_id = 'question-images' and public.is_editor());
drop policy if exists question_images_delete on storage.objects;
create policy question_images_delete on storage.objects
  for delete to authenticated
  using (bucket_id = 'question-images' and public.is_editor());

-- ============================================================================
-- GRANTS
-- Table-level grants are intentionally broad; RLS policies above decide
-- which rows each role can actually touch (e.g. anon has SELECT grant on
-- question_answers but no policy, so it reads zero rows / is denied).
-- Function execute grants for the RPCs live in 003.
-- ============================================================================

grant usage on schema public to anon, authenticated;
grant select on all tables in schema public to anon;
grant select, insert, update, delete on all tables in schema public to authenticated;
grant select on public.leaderboard_overall to anon, authenticated;
grant select on public.leaderboard_weekly  to anon, authenticated;
grant select on public.leaderboard_monthly to anon, authenticated;
grant execute on function public.current_role()   to anon, authenticated;
grant execute on function public.is_staff()       to anon, authenticated;
grant execute on function public.is_editor()      to anon, authenticated;
grant execute on function public.is_super_admin() to anon, authenticated;
