-- ============================================================================
-- Online MCQ Test — Supabase migration 003: RPCs (server-side functions)
-- Run AFTER 001 (schema) and 002 (RLS), BEFORE 004 (seed).
--
-- WHY RPCs: the browser holds only the anon key + user JWT and RLS (002)
-- blocks students from question_answers and from writing attempts. Every
-- function here is SECURITY DEFINER with a fixed search_path, validates
-- auth.uid() where a signed-in user is required, and is granted only to
-- the roles noted. Internal helpers are revoked from everyone — they are
-- callable only from inside these definer functions.
--
-- SCORING RULES (all 6 question types, no negative marking):
--   mcq / picture   {"index": n}        exact index match
--   true_false      {"value": bool}     exact boolean match
--   fill_blank /    {"text": "..."}     normalised comparison (case,
--   one_word                            punctuation, spacing ignored)
--                                       against the accepted list; a plain
--                                       lower-case exact match also counts
--                                       (covers non-Latin answers)
--   matching        {"pairs":[[l,r]]}   ALL pairs must match (set equality)
--                                       for full marks — no partial marks
-- Unanswered questions count as unattempted, not incorrect.
-- points = correct_count * 10 + (50 if passed). Passing = the quiz's
-- passing_marks, or 40% of total marks when the quiz does not set one
-- (daily quiz and weak-topic practice always use 40%).
-- ============================================================================

-- ============================================================================
-- AUTH: create + sync the profile row for each auth.users row.
-- Role is ALWAYS 'student' here — never read from signup metadata, so a
-- crafted signup payload cannot self-promote. Level/curriculum/program may
-- arrive as slugs (level_slug, ...) or ids (level_id, ...) in
-- raw_user_meta_data; unknown values are ignored (stored as NULL).
-- ============================================================================

create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_meta          jsonb := coalesce(new.raw_user_meta_data, '{}'::jsonb);
  v_level_id      uuid;
  v_curriculum_id uuid;
  v_program_id    uuid;
begin
  select id into v_level_id from public.levels
   where slug = v_meta ->> 'level_slug';
  if v_level_id is null
     and coalesce(v_meta ->> 'level_id', '') ~
         '^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$' then
    select id into v_level_id from public.levels
     where id = (v_meta ->> 'level_id')::uuid;
  end if;

  select id into v_curriculum_id from public.curricula
   where slug = v_meta ->> 'curriculum_slug';
  if v_curriculum_id is null
     and coalesce(v_meta ->> 'curriculum_id', '') ~
         '^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$' then
    select id into v_curriculum_id from public.curricula
     where id = (v_meta ->> 'curriculum_id')::uuid;
  end if;

  select id into v_program_id from public.programs
   where slug = v_meta ->> 'program_slug';
  if v_program_id is null
     and coalesce(v_meta ->> 'program_id', '') ~
         '^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$' then
    select id into v_program_id from public.programs
     where id = (v_meta ->> 'program_id')::uuid;
  end if;

  insert into public.profiles (
    id, email, full_name, role, level_id, curriculum_id, program_id,
    email_verified_at
  ) values (
    new.id,
    new.email,
    nullif(trim(coalesce(v_meta ->> 'full_name', v_meta ->> 'name', '')), ''),
    'student',
    v_level_id,
    v_curriculum_id,
    v_program_id,
    new.email_confirmed_at
  )
  on conflict do nothing;

  return new;
end;
$$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();

-- Keep profiles.email / email_verified_at in step with Supabase Auth
-- (email confirmation sets email_confirmed_at; email change updates email).
create or replace function public.sync_auth_user()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  update public.profiles
     set email = new.email,
         email_verified_at = new.email_confirmed_at
   where id = new.id;
  return new;
end;
$$;

drop trigger if exists on_auth_user_updated on auth.users;
create trigger on_auth_user_updated
  after update of email, email_confirmed_at on auth.users
  for each row execute function public.sync_auth_user();

-- ============================================================================
-- INTERNAL HELPERS (no execute grant for anon/authenticated)
-- ============================================================================

create or replace function public.has_premium_access(p_user_id uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select p_user_id is not null and exists (
    select 1
      from public.entitlements e
     where e.user_id = p_user_id
       and e.plan = 'premium'
       and e.status = 'active'
       and (e.starts_at is null or e.starts_at <= now())
       and (e.expires_at is null or e.expires_at > now())
  );
$$;

-- Fetch a quiz the caller may play, or raise. Published quizzes are open;
-- an unpublished quiz is open only to staff or to its owner (the student's
-- own weak-topic practice quiz). Premium quizzes additionally need an
-- active entitlement (staff and the owner are exempt). Unpublished/missing
-- quizzes raise the same "not found" so drafts cannot be probed.
create or replace function public.assert_quiz_access(p_quiz_id uuid)
returns public.quizzes
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  v_quiz public.quizzes;
begin
  select * into v_quiz from public.quizzes where id = p_quiz_id;
  if not found then
    raise exception 'Quiz not found' using errcode = 'P0002';
  end if;

  if not v_quiz.is_published
     and not public.is_staff()
     and v_quiz.created_by is distinct from auth.uid() then
    raise exception 'Quiz not found' using errcode = 'P0002';
  end if;

  if v_quiz.access = 'premium'
     and not public.is_staff()
     and v_quiz.created_by is distinct from auth.uid() then
    if auth.uid() is null then
      raise exception 'Please login to open this premium quiz'
        using errcode = '42501';
    end if;
    if not public.has_premium_access(auth.uid()) then
      raise exception 'This is a premium quiz and your account does not have premium access'
        using errcode = '42501';
    end if;
  end if;

  return v_quiz;
end;
$$;

-- Score a set of questions against submitted answers.
-- p_answers: object keyed by question_id, values shaped as in the header.
-- Returns counts/marks plus `review` (student-facing, includes correct
-- answers + explanations — only ever returned AFTER submission) and
-- `details` (snapshot rows for attempt_answers; internal use only).
create or replace function public.score_answers(p_question_ids uuid[], p_answers jsonb)
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  v_answers     jsonb := coalesce(p_answers, '{}'::jsonb);
  v_review      jsonb := '[]'::jsonb;
  v_details     jsonb := '[]'::jsonb;
  v_total       int := 0;
  v_correct     int := 0;
  v_incorrect   int := 0;
  v_unattempted int := 0;
  v_obtained    numeric := 0;
  v_total_marks numeric := 0;
  r             record;
  v_student     jsonb;
  v_attempted   boolean;
  v_is_correct  boolean;
  v_awarded     numeric;
begin
  if jsonb_typeof(v_answers) <> 'object' then
    raise exception 'Answers must be an object keyed by question_id'
      using errcode = '22023';
  end if;

  for r in
    select q.id, q.type, q.stem, q.options, q.image_url, q.marks,
           q.difficulty, q.subject_id, q.chapter_id, q.topic_id,
           qa.correct_answer, qa.explanation,
           s.name as subject_name, c.name as chapter_name, t.name as topic_name
      from unnest(coalesce(p_question_ids, '{}'::uuid[]))
             with ordinality as u(question_id, ord)
      join public.questions q on q.id = u.question_id
      left join public.question_answers qa on qa.question_id = q.id
      left join public.subjects s on s.id = q.subject_id
      left join public.chapters c on c.id = q.chapter_id
      left join public.topics t on t.id = q.topic_id
     order by u.ord
  loop
    v_total := v_total + 1;
    v_total_marks := v_total_marks + r.marks;
    v_student := v_answers -> r.id::text;
    v_attempted := v_student is not null
               and v_student <> 'null'::jsonb
               and v_student <> '{}'::jsonb;
    v_is_correct := false;

    if v_attempted and r.correct_answer is not null then
      case r.type
        when 'mcq', 'picture' then
          v_is_correct :=
            coalesce(v_student ->> 'index', '') ~ '^-?[0-9]+$'
            and coalesce(r.correct_answer ->> 'index', '') ~ '^-?[0-9]+$'
            and (v_student ->> 'index')::int
                = (r.correct_answer ->> 'index')::int;
        when 'true_false' then
          v_is_correct :=
            jsonb_typeof(v_student -> 'value') = 'boolean'
            and (v_student -> 'value') = (r.correct_answer -> 'value');
        when 'fill_blank', 'one_word' then
          v_is_correct := exists (
            select 1
              from jsonb_array_elements_text(
                     coalesce(r.correct_answer -> 'accepted', '[]'::jsonb)) as a(accepted)
             where trim(coalesce(v_student ->> 'text', '')) <> ''
               and (lower(trim(a.accepted))
                      = lower(trim(v_student ->> 'text'))
                    or (public.normalize_question_text(v_student ->> 'text') <> ''
                        and public.normalize_question_text(a.accepted)
                            = public.normalize_question_text(v_student ->> 'text')))
          );
        when 'matching' then
          -- Full marks only: the submitted pair set must equal the
          -- correct pair set exactly (order does not matter).
          v_is_correct :=
            jsonb_typeof(v_student -> 'pairs') = 'array'
            and jsonb_array_length(coalesce(r.correct_answer -> 'pairs', '[]'::jsonb)) > 0
            and (select coalesce(array_agg(p order by p), '{}'::jsonb[])
                   from jsonb_array_elements(v_student -> 'pairs') as p)
                =
                (select coalesce(array_agg(p order by p), '{}'::jsonb[])
                   from jsonb_array_elements(r.correct_answer -> 'pairs') as p);
        else
          v_is_correct := false;
      end case;
    end if;

    if not v_attempted then
      v_unattempted := v_unattempted + 1;
    elsif v_is_correct then
      v_correct := v_correct + 1;
    else
      v_incorrect := v_incorrect + 1;
    end if;

    v_awarded := case when v_is_correct then r.marks else 0 end;
    v_obtained := v_obtained + v_awarded;

    v_review := v_review || jsonb_build_object(
      'question_id', r.id,
      'type', r.type,
      'stem', r.stem,
      'options', r.options,
      'image_url', r.image_url,
      'marks', r.marks,
      'marks_awarded', v_awarded,
      'is_correct', v_is_correct,
      'student_answer', v_student,
      'correct_answer', r.correct_answer,
      'explanation', coalesce(r.explanation, '')
    );

    v_details := v_details || jsonb_build_object(
      'question_id', r.id,
      'question_snapshot', jsonb_build_object(
        'id', r.id, 'type', r.type, 'stem', r.stem, 'options', r.options,
        'image_url', r.image_url, 'marks', r.marks,
        'difficulty', r.difficulty, 'subject_id', r.subject_id,
        'chapter_id', r.chapter_id, 'topic_id', r.topic_id),
      'student_answer', v_student,
      'correct_answer', r.correct_answer,
      'explanation', coalesce(r.explanation, ''),
      'is_correct', v_is_correct,
      'marks_awarded', v_awarded,
      'subject_id', r.subject_id,
      'chapter_id', r.chapter_id,
      'topic_id', r.topic_id,
      'subject_name', r.subject_name,
      'chapter_name', r.chapter_name,
      'topic_name', r.topic_name
    );
  end loop;

  return jsonb_build_object(
    'total_questions', v_total,
    'correct_count', v_correct,
    'incorrect_count', v_incorrect,
    'unattempted_count', v_unattempted,
    'obtained_marks', v_obtained,
    'total_marks', v_total_marks,
    'review', v_review,
    'details', v_details
  );
end;
$$;

-- Persist a scored attempt (+ answer snapshots), clear any saved draft for
-- the quiz, and return the student-facing result object.
create or replace function public.record_attempt(
  p_student_id uuid,
  p_quiz_id uuid,
  p_quiz_title text,
  p_mode text,
  p_passing_marks numeric,
  p_time_taken_seconds int,
  p_scored jsonb
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_total_marks numeric := coalesce((p_scored ->> 'total_marks')::numeric, 0);
  v_obtained    numeric := coalesce((p_scored ->> 'obtained_marks')::numeric, 0);
  v_correct     int := coalesce((p_scored ->> 'correct_count')::int, 0);
  v_passing     numeric := coalesce(p_passing_marks, round(v_total_marks * 0.4, 2));
  v_percentage  numeric := case when v_total_marks > 0
                                then round(v_obtained / v_total_marks * 100, 2)
                                else 0 end;
  v_passed      boolean := v_obtained >= v_passing;
  v_points      int := v_correct * 10 + case when v_passed then 50 else 0 end;
  v_time        int := least(greatest(coalesce(p_time_taken_seconds, 0), 0), 86400);
  v_attempt_id  uuid;
begin
  insert into public.attempts (
    student_id, quiz_id, quiz_title, mode, total_questions, correct_count,
    incorrect_count, unattempted_count, obtained_marks, total_marks,
    passing_marks, percentage, passed, time_taken_seconds, points
  ) values (
    p_student_id, p_quiz_id, p_quiz_title, p_mode,
    (p_scored ->> 'total_questions')::int,
    v_correct,
    (p_scored ->> 'incorrect_count')::int,
    (p_scored ->> 'unattempted_count')::int,
    v_obtained, v_total_marks, v_passing, v_percentage, v_passed,
    v_time, v_points
  )
  returning id into v_attempt_id;

  insert into public.attempt_answers (
    attempt_id, question_id, question_snapshot, student_answer,
    correct_answer, explanation, is_correct, marks_awarded,
    subject_id, chapter_id, topic_id, subject_name, chapter_name, topic_name
  )
  select v_attempt_id,
         nullif(d ->> 'question_id', '')::uuid,
         d -> 'question_snapshot',
         case when d -> 'student_answer' = 'null'::jsonb then null
              else d -> 'student_answer' end,
         case when d -> 'correct_answer' = 'null'::jsonb then null
              else d -> 'correct_answer' end,
         d ->> 'explanation',
         (d ->> 'is_correct')::boolean,
         (d ->> 'marks_awarded')::numeric,
         nullif(d ->> 'subject_id', '')::uuid,
         nullif(d ->> 'chapter_id', '')::uuid,
         nullif(d ->> 'topic_id', '')::uuid,
         d ->> 'subject_name',
         d ->> 'chapter_name',
         d ->> 'topic_name'
    from jsonb_array_elements(coalesce(p_scored -> 'details', '[]'::jsonb)) as d;

  if p_quiz_id is not null then
    delete from public.attempt_drafts
     where student_id = p_student_id and quiz_id = p_quiz_id;
  end if;

  return jsonb_build_object(
    'attempt_id', v_attempt_id,
    'quiz_id', p_quiz_id,
    'quiz_title', p_quiz_title,
    'mode', p_mode,
    'total_questions', (p_scored ->> 'total_questions')::int,
    'correct_count', v_correct,
    'incorrect_count', (p_scored ->> 'incorrect_count')::int,
    'unattempted_count', (p_scored ->> 'unattempted_count')::int,
    'obtained_marks', v_obtained,
    'total_marks', v_total_marks,
    'passing_marks', v_passing,
    'percentage', v_percentage,
    'passed', v_passed,
    'time_taken_seconds', v_time,
    'points', v_points,
    'review', coalesce(p_scored -> 'review', '[]'::jsonb)
  );
end;
$$;

-- ============================================================================
-- QUIZ PLAY: questions (no answers) + submit (server-side scoring)
-- get_quiz_questions also works for anon on free published quizzes;
-- premium quizzes and all submissions require a signed-in user.
-- The owner's unpublished weak-topic practice quiz is playable by its
-- owner here even though it is not published (see assert_quiz_access).
-- ============================================================================

create or replace function public.get_quiz_questions(p_quiz_id uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  v_quiz      public.quizzes;
  v_questions jsonb;
begin
  v_quiz := public.assert_quiz_access(p_quiz_id);

  select coalesce(jsonb_agg(
           jsonb_build_object(
             'id', q.id,
             'type', q.type,
             'stem', q.stem,
             'options', q.options,
             'image_url', q.image_url,
             'marks', q.marks,
             'difficulty', q.difficulty,
             'subject_id', q.subject_id,
             'chapter_id', q.chapter_id,
             'topic_id', q.topic_id
           ) order by qq.sort_order, qq.created_at), '[]'::jsonb)
    into v_questions
    from public.quiz_questions qq
    join public.questions q on q.id = qq.question_id
   where qq.quiz_id = v_quiz.id
     and q.status = 'published'
     and q.is_published;

  return jsonb_build_object(
    'quiz', jsonb_build_object(
      'id', v_quiz.id,
      'slug', v_quiz.slug,
      'title', v_quiz.title,
      'description', v_quiz.description,
      'quiz_type', v_quiz.quiz_type,
      'access', v_quiz.access,
      'total_questions', jsonb_array_length(v_questions),
      'duration_minutes', v_quiz.duration_minutes,
      'passing_marks', v_quiz.passing_marks,
      'level_id', v_quiz.level_id,
      'curriculum_id', v_quiz.curriculum_id,
      'program_id', v_quiz.program_id,
      'subject_id', v_quiz.subject_id,
      'chapter_id', v_quiz.chapter_id,
      'topic_id', v_quiz.topic_id,
      'difficulty', v_quiz.difficulty,
      'is_published', v_quiz.is_published,
      'created_by', v_quiz.created_by
    ),
    'questions', v_questions
  );
end;
$$;

create or replace function public.submit_attempt(
  p_quiz_id uuid,
  p_answers jsonb,
  p_time_taken_seconds int default 0
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_quiz        public.quizzes;
  v_question_ids uuid[];
begin
  if auth.uid() is null then
    raise exception 'Please login to submit this quiz' using errcode = '42501';
  end if;

  v_quiz := public.assert_quiz_access(p_quiz_id);

  select array_agg(q.id order by qq.sort_order, qq.created_at)
    into v_question_ids
    from public.quiz_questions qq
    join public.questions q on q.id = qq.question_id
   where qq.quiz_id = v_quiz.id
     and q.status = 'published'
     and q.is_published;

  if v_question_ids is null or array_length(v_question_ids, 1) = 0 then
    raise exception 'This quiz has no published questions yet'
      using errcode = 'P0002';
  end if;

  return public.record_attempt(
    auth.uid(), v_quiz.id, v_quiz.title, 'quiz', v_quiz.passing_marks,
    p_time_taken_seconds,
    public.score_answers(v_question_ids, p_answers));
end;
$$;

-- ============================================================================
-- DAILY QUIZ: deterministic per calendar date (database clock, UTC on
-- Supabase) — every student at the same level gets the same set today,
-- and submit_daily_attempt recomputes the identical set server-side, so
-- the client cannot substitute easier questions.
-- ============================================================================

create or replace function public.daily_question_ids(
  p_level_slug text,
  p_count int
)
returns uuid[]
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  v_count int := least(greatest(coalesce(p_count, 10), 1), 50);
  v_ids   uuid[];
begin
  if p_level_slug is not null
     and not exists (select 1 from public.levels where slug = p_level_slug) then
    raise exception 'Unknown level: %', p_level_slug using errcode = '22023';
  end if;

  select array_agg(id) into v_ids
    from (
      select q.id
        from public.questions q
        left join public.levels l on l.id = q.level_id
       where q.status = 'published'
         and q.is_published
         and (p_level_slug is null or l.slug = p_level_slug)
       order by md5(current_date::text || q.id::text)
       limit v_count
    ) picked;

  return coalesce(v_ids, '{}'::uuid[]);
end;
$$;

create or replace function public.get_daily_quiz(
  p_level_slug text default null,
  p_count int default 10
)
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  v_ids       uuid[] := public.daily_question_ids(p_level_slug, p_count);
  v_questions jsonb;
begin
  select coalesce(jsonb_agg(
           jsonb_build_object(
             'id', q.id,
             'type', q.type,
             'stem', q.stem,
             'options', q.options,
             'image_url', q.image_url,
             'marks', q.marks,
             'difficulty', q.difficulty,
             'subject_id', q.subject_id,
             'chapter_id', q.chapter_id,
             'topic_id', q.topic_id
           ) order by u.ord), '[]'::jsonb)
    into v_questions
    from unnest(v_ids) with ordinality as u(question_id, ord)
    join public.questions q on q.id = u.question_id;

  return jsonb_build_object(
    'date', current_date,
    'quiz', jsonb_build_object(
      'id', null,
      'title', 'Daily Quiz — ' || current_date::text,
      'quiz_type', 'daily',
      'access', 'free',
      'total_questions', jsonb_array_length(v_questions),
      -- One minute per question.
      'duration_minutes', jsonb_array_length(v_questions),
      'level_slug', p_level_slug
    ),
    'questions', v_questions
  );
end;
$$;

create or replace function public.submit_daily_attempt(
  p_answers jsonb,
  p_time_taken_seconds int default 0,
  p_level_slug text default null,
  p_count int default 10
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_ids uuid[];
begin
  if auth.uid() is null then
    raise exception 'Please login to submit the daily quiz'
      using errcode = '42501';
  end if;

  v_ids := public.daily_question_ids(p_level_slug, p_count);
  if array_length(v_ids, 1) is null then
    raise exception 'No published questions are available for today''s daily quiz yet'
      using errcode = 'P0002';
  end if;

  return public.record_attempt(
    auth.uid(), null, 'Daily Quiz — ' || current_date::text, 'daily',
    null,  -- passing = 40% of total marks
    p_time_taken_seconds,
    public.score_answers(v_ids, p_answers));
end;
$$;

-- ============================================================================
-- MY REPORTS: answer stats / subject report / weak topics.
-- Only ANSWERED questions count towards totals/accuracy (unattempted
-- questions are excluded), grouped from the attempt_answers snapshots so
-- history survives question edits/deletes.
-- ============================================================================

create or replace function public.get_my_answer_stats()
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
begin
  if auth.uid() is null then
    raise exception 'Please login to view your report' using errcode = '42501';
  end if;

  return coalesce((
    select jsonb_agg(row_to_json(t)::jsonb order by t.subject_name, t.chapter_name, t.topic_name)
      from (
        select coalesce(aa.subject_name, 'General') as subject_name,
               coalesce(aa.chapter_name, 'General') as chapter_name,
               coalesce(aa.topic_name, 'General')   as topic_name,
               count(*)::int                        as total,
               count(*) filter (where aa.is_correct)::int as correct
          from public.attempt_answers aa
          join public.attempts a on a.id = aa.attempt_id
         where a.student_id = auth.uid()
           and aa.student_answer is not null
         group by aa.subject_name, aa.chapter_name, aa.topic_name
      ) t
  ), '[]'::jsonb);
end;
$$;

create or replace function public.get_subject_report()
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
begin
  if auth.uid() is null then
    raise exception 'Please login to view your report' using errcode = '42501';
  end if;

  return coalesce((
    select jsonb_agg(row_to_json(t)::jsonb order by t.accuracy asc, t.subject_name)
      from (
        select coalesce(aa.subject_name, 'General') as subject_name,
               count(*)::int                        as total,
               count(*) filter (where aa.is_correct)::int as correct,
               round(count(*) filter (where aa.is_correct)::numeric
                     / count(*) * 100, 2)           as accuracy
          from public.attempt_answers aa
          join public.attempts a on a.id = aa.attempt_id
         where a.student_id = auth.uid()
           and aa.student_answer is not null
         group by aa.subject_name
      ) t
  ), '[]'::jsonb);
end;
$$;

create or replace function public.get_weak_topics()
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
begin
  if auth.uid() is null then
    raise exception 'Please login to view your report' using errcode = '42501';
  end if;

  return coalesce((
    select jsonb_agg(row_to_json(t)::jsonb order by t.accuracy asc, t.total desc)
      from (
        select aa.topic_id,
               coalesce(aa.topic_name, 'General')   as topic_name,
               coalesce(aa.subject_name, 'General') as subject_name,
               count(*)::int                        as total,
               count(*) filter (where aa.is_correct)::int as correct,
               round(count(*) filter (where aa.is_correct)::numeric
                     / count(*) * 100, 2)           as accuracy
          from public.attempt_answers aa
          join public.attempts a on a.id = aa.attempt_id
         where a.student_id = auth.uid()
           and aa.student_answer is not null
           and aa.topic_id is not null
         group by aa.topic_id, aa.topic_name, aa.subject_name
        having count(*) >= 3
         order by accuracy asc, total desc
         limit 10
      ) t
  ), '[]'::jsonb);
end;
$$;

-- Build (or refresh) the student's private weak-topic practice quiz:
-- up to 20 published questions from their 5 weakest topics, topped up
-- from their weakest subjects, then any published questions. The quiz row
-- stays unpublished with created_by = the student; get_quiz_questions /
-- submit_attempt allow the owner to play it (assert_quiz_access), and RLS
-- lets the owner see the row. Reusing one row per student keeps the
-- quizzes table from filling with practice copies; past attempts keep
-- their own snapshots, so replacing its questions is safe.
create or replace function public.create_weak_topic_practice()
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid          uuid := auth.uid();
  v_topic_ids    uuid[];
  v_subject_ids  uuid[];
  v_question_ids uuid[] := '{}'::uuid[];
  v_more         uuid[];
  v_quiz_id      uuid;
  v_total_marks  numeric;
  v_count        int;
begin
  if v_uid is null then
    raise exception 'Please login to create a practice quiz'
      using errcode = '42501';
  end if;

  select array_agg(topic_id) into v_topic_ids
    from (
      select aa.topic_id,
             count(*) filter (where aa.is_correct)::numeric / count(*) as accuracy,
             count(*) as total
        from public.attempt_answers aa
        join public.attempts a on a.id = aa.attempt_id
       where a.student_id = v_uid
         and aa.student_answer is not null
         and aa.topic_id is not null
       group by aa.topic_id
      having count(*) >= 3
       order by accuracy asc, total desc
       limit 5
    ) weak;

  if v_topic_ids is not null then
    select coalesce(array_agg(id), '{}'::uuid[]) into v_question_ids
      from (
        select q.id
          from public.questions q
         where q.status = 'published' and q.is_published
           and q.topic_id = any (v_topic_ids)
         order by md5(q.id::text || v_uid::text)
         limit 20
      ) picked;
  end if;

  if coalesce(array_length(v_question_ids, 1), 0) < 20 then
    select array_agg(subject_id) into v_subject_ids
      from (
        select aa.subject_id,
               count(*) filter (where aa.is_correct)::numeric / count(*) as accuracy,
               count(*) as total
          from public.attempt_answers aa
          join public.attempts a on a.id = aa.attempt_id
         where a.student_id = v_uid
           and aa.student_answer is not null
           and aa.subject_id is not null
         group by aa.subject_id
        having count(*) >= 3
         order by accuracy asc, total desc
         limit 5
      ) weak;

    if v_subject_ids is not null then
      select coalesce(array_agg(id), '{}'::uuid[]) into v_more
        from (
          select q.id
            from public.questions q
           where q.status = 'published' and q.is_published
             and q.subject_id = any (v_subject_ids)
             and not (q.id = any (v_question_ids))
           order by md5(q.id::text || v_uid::text)
           limit 20 - coalesce(array_length(v_question_ids, 1), 0)
        ) picked;
      v_question_ids := v_question_ids || v_more;
    end if;
  end if;

  if coalesce(array_length(v_question_ids, 1), 0) = 0 then
    select coalesce(array_agg(id), '{}'::uuid[]) into v_question_ids
      from (
        select q.id
          from public.questions q
         where q.status = 'published' and q.is_published
         order by md5(q.id::text || v_uid::text)
         limit 20
      ) picked;
  end if;

  v_count := coalesce(array_length(v_question_ids, 1), 0);
  if v_count = 0 then
    raise exception 'No published questions are available for practice yet'
      using errcode = 'P0002';
  end if;

  select coalesce(sum(marks), 0) into v_total_marks
    from public.questions where id = any (v_question_ids);

  select id into v_quiz_id
    from public.quizzes
   where created_by = v_uid
     and not is_published
     and title = 'Weak-topic practice'
   order by created_at desc
   limit 1;

  if v_quiz_id is null then
    insert into public.quizzes (
      title, description, quiz_type, access, total_questions,
      duration_minutes, passing_marks, is_published, created_by
    ) values (
      'Weak-topic practice',
      'Practice questions from the topics you found hardest.',
      'custom', 'free', v_count, v_count,
      round(v_total_marks * 0.4, 2), false, v_uid
    )
    returning id into v_quiz_id;
  else
    update public.quizzes
       set total_questions = v_count,
           duration_minutes = v_count,
           passing_marks = round(v_total_marks * 0.4, 2)
     where id = v_quiz_id;
    delete from public.quiz_questions where quiz_id = v_quiz_id;
  end if;

  insert into public.quiz_questions (quiz_id, question_id, sort_order)
  select v_quiz_id, u.question_id, (u.ord - 1)::int
    from unnest(v_question_ids) with ordinality as u(question_id, ord);

  return jsonb_build_object(
    'quiz_id', v_quiz_id,
    'total_questions', v_count
  );
end;
$$;

-- ============================================================================
-- ADMIN: duplicate check + dashboard counts (staff only)
-- ============================================================================

-- Near-duplicate detection for the question editor. `matches` lists stems
-- with pg_trgm similarity > 0.6 (exact normalised match scores 1);
-- `duplicate` is true when the best match scores >= 0.85, i.e. almost
-- certainly the same question. Optionally scoped to one subject.
create or replace function public.check_duplicate_question(
  p_stem text,
  p_subject_id uuid default null,
  p_exclude_id uuid default null
)
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  v_normalized text := public.normalize_question_text(p_stem);
  v_matches    jsonb;
  v_best       numeric;
begin
  if not public.is_staff() then
    raise exception 'Staff access required' using errcode = '42501';
  end if;

  if v_normalized = '' then
    return jsonb_build_object('duplicate', false, 'matches', '[]'::jsonb);
  end if;

  select coalesce(jsonb_agg(
           jsonb_build_object('id', t.id, 'stem', t.stem, 'score', t.score)
           order by t.score desc), '[]'::jsonb),
         max(t.score)
    into v_matches, v_best
    from (
      select q.id, q.stem,
             case when q.normalized_text = v_normalized then 1::numeric
                  else round(similarity(q.normalized_text, v_normalized)::numeric, 4)
             end as score
        from public.questions q
       where q.normalized_text is not null
         and (p_subject_id is null or q.subject_id = p_subject_id)
         and (p_exclude_id is null or q.id <> p_exclude_id)
         and (q.normalized_text = v_normalized
              or similarity(q.normalized_text, v_normalized) > 0.6)
       order by score desc
       limit 10
    ) t;

  return jsonb_build_object(
    'duplicate', coalesce(v_best, 0) >= 0.85,
    'matches', v_matches
  );
end;
$$;

create or replace function public.admin_dashboard_counts()
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
begin
  if not public.is_staff() then
    raise exception 'Staff access required' using errcode = '42501';
  end if;

  return jsonb_build_object(
    'students', (select count(*) from public.profiles where role = 'student'),
    'subjects', (select count(*) from public.subjects),
    'chapters', (select count(*) from public.chapters),
    'questions', (select count(*) from public.questions),
    'quizzes', (select count(*) from public.quizzes),
    'attempts', (select count(*) from public.attempts),
    'recent_attempts', coalesce((
      select jsonb_agg(row_to_json(t)::jsonb order by t.created_at desc)
        from (
          select coalesce(nullif(trim(p.full_name), ''), 'Student') as student_name,
                 a.quiz_title,
                 a.percentage,
                 a.passed,
                 a.created_at
            from public.attempts a
            left join public.profiles p on p.id = a.student_id
           order by a.created_at desc
           limit 8
        ) t
    ), '[]'::jsonb)
  );
end;
$$;

-- ============================================================================
-- LEADERBOARD (aggregate views from 001; top 100, public)
-- ============================================================================

create or replace function public.get_leaderboard(p_period text default 'overall')
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  v_period text := lower(coalesce(nullif(trim(p_period), ''), 'overall'));
  v_result jsonb;
begin
  if v_period = 'weekly' then
    select coalesce(jsonb_agg(row_to_json(t)::jsonb
                      order by t.total_points desc, t.avg_percentage desc nulls last),
                    '[]'::jsonb)
      into v_result
      from (select * from public.leaderboard_weekly
             order by total_points desc, avg_percentage desc nulls last
             limit 100) t;
  elsif v_period = 'monthly' then
    select coalesce(jsonb_agg(row_to_json(t)::jsonb
                      order by t.total_points desc, t.avg_percentage desc nulls last),
                    '[]'::jsonb)
      into v_result
      from (select * from public.leaderboard_monthly
             order by total_points desc, avg_percentage desc nulls last
             limit 100) t;
  elsif v_period = 'overall' then
    select coalesce(jsonb_agg(row_to_json(t)::jsonb
                      order by t.total_points desc, t.avg_percentage desc nulls last),
                    '[]'::jsonb)
      into v_result
      from (select * from public.leaderboard_overall
             order by total_points desc, avg_percentage desc nulls last
             limit 100) t;
  else
    raise exception 'Period must be weekly, monthly or overall'
      using errcode = '22023';
  end if;

  return v_result;
end;
$$;

-- ============================================================================
-- EXECUTE GRANTS: revoke the default PUBLIC execute everywhere, then grant
-- only what each role needs. Trigger/internal helpers get no grant at all.
-- ============================================================================

revoke execute on function public.handle_new_user() from public, anon, authenticated;
revoke execute on function public.sync_auth_user() from public, anon, authenticated;
revoke execute on function public.has_premium_access(uuid) from public, anon, authenticated;
revoke execute on function public.assert_quiz_access(uuid) from public, anon, authenticated;
revoke execute on function public.score_answers(uuid[], jsonb) from public, anon, authenticated;
revoke execute on function public.record_attempt(uuid, uuid, text, text, numeric, int, jsonb)
  from public, anon, authenticated;
revoke execute on function public.daily_question_ids(text, int) from public, anon, authenticated;

revoke execute on function public.get_quiz_questions(uuid) from public;
grant execute on function public.get_quiz_questions(uuid) to anon, authenticated;

revoke execute on function public.submit_attempt(uuid, jsonb, int) from public;
grant execute on function public.submit_attempt(uuid, jsonb, int) to authenticated;

revoke execute on function public.get_daily_quiz(text, int) from public;
grant execute on function public.get_daily_quiz(text, int) to anon, authenticated;

revoke execute on function public.submit_daily_attempt(jsonb, int, text, int) from public;
grant execute on function public.submit_daily_attempt(jsonb, int, text, int) to authenticated;

revoke execute on function public.get_my_answer_stats() from public;
grant execute on function public.get_my_answer_stats() to authenticated;

revoke execute on function public.get_subject_report() from public;
grant execute on function public.get_subject_report() to authenticated;

revoke execute on function public.get_weak_topics() from public;
grant execute on function public.get_weak_topics() to authenticated;

revoke execute on function public.create_weak_topic_practice() from public;
grant execute on function public.create_weak_topic_practice() to authenticated;

revoke execute on function public.check_duplicate_question(text, uuid, uuid) from public;
grant execute on function public.check_duplicate_question(text, uuid, uuid) to authenticated;

revoke execute on function public.admin_dashboard_counts() from public;
grant execute on function public.admin_dashboard_counts() to authenticated;

revoke execute on function public.get_leaderboard(text) from public;
grant execute on function public.get_leaderboard(text) to anon, authenticated;
