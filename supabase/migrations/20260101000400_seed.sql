-- ============================================================================
-- Online MCQ Test — Supabase migration 004: seed data (STRUCTURE ONLY)
-- Run LAST, after 001 (schema), 002 (RLS) and 003 (RPCs). Adapted from
-- backend/seed.sql. Safe to re-run: every insert uses
-- ON CONFLICT DO NOTHING, so existing rows are untouched.
-- Contains NO questions, NO students and NO results — real questions are
-- added later from the admin panel. Levels (5), curricula (10), programs
-- (35), subjects (48) and chapters (209) are the real Stage 1 catalogue
-- from onlinemcqtest-new-site/catalogue.js. Site settings start empty/off
-- (no AdSense id, premium disabled) until the owner configures them.
-- ============================================================================

-- ---- Levels -----------------------------------------------------------------
insert into public.levels (slug, name, description, sort_order, is_published) values
  ('beginner', 'Beginner Learning', 'Friendly first lessons for new learners — letters, numbers, colours, shapes and everyday words, with gentle quizzes that build confidence.', 1, true),
  ('school', 'School', 'Chapter-wise quizzes for every school class — Nursery to Class 10 — matched to the subjects students study in class every day.', 2, true),
  ('college', 'College', 'Intermediate and A-Level preparation for FSc, ICS, I.Com and FA — concept quizzes for board exams and university entry tests.', 3, true),
  ('university', 'University', 'Semester-wise quizzes for ADP, BS, BA, BSc, BBA, MA and MSc students — from core concepts to advanced subject mastery.', 4, true),
  ('competitive-exams', 'Competitive Exams', 'Focused preparation for entry tests and competitive exams — MDCAT, ECAT, NTS, CSS, PMS and more — with exam-style practice.', 5, true)
on conflict (slug) do nothing;

-- ---- Curricula (boards) ------------------------------------------------------
insert into public.curricula (slug, name, sort_order) values
  ('federal-board', 'Federal Board', 1),
  ('punjab-board', 'Punjab Board', 2),
  ('sindh-board', 'Sindh Board', 3),
  ('kpk-board', 'KPK Board', 4),
  ('balochistan-board', 'Balochistan Board', 5),
  ('ajk-board', 'AJK Board', 6),
  ('cambridge', 'Cambridge', 7),
  ('edexcel', 'Edexcel', 8),
  ('other-international', 'Other International', 9),
  ('general', 'General', 10)
on conflict (slug) do nothing;

-- ---- Programs (classes / degrees / exams, linked to their level) ------------
insert into public.programs (slug, name, level_id, sort_order)
select 'beginner-learning', 'Beginner Learning', id, 1 from public.levels where slug = 'beginner'
on conflict (slug) do nothing;
insert into public.programs (slug, name, level_id, sort_order)
select 'nursery', 'Nursery', id, 1 from public.levels where slug = 'school'
on conflict (slug) do nothing;
insert into public.programs (slug, name, level_id, sort_order)
select 'kindergarten', 'Kindergarten', id, 2 from public.levels where slug = 'school'
on conflict (slug) do nothing;
insert into public.programs (slug, name, level_id, sort_order)
select 'class-1', 'Class 1', id, 3 from public.levels where slug = 'school'
on conflict (slug) do nothing;
insert into public.programs (slug, name, level_id, sort_order)
select 'class-2', 'Class 2', id, 4 from public.levels where slug = 'school'
on conflict (slug) do nothing;
insert into public.programs (slug, name, level_id, sort_order)
select 'class-3', 'Class 3', id, 5 from public.levels where slug = 'school'
on conflict (slug) do nothing;
insert into public.programs (slug, name, level_id, sort_order)
select 'class-4', 'Class 4', id, 6 from public.levels where slug = 'school'
on conflict (slug) do nothing;
insert into public.programs (slug, name, level_id, sort_order)
select 'class-5', 'Class 5', id, 7 from public.levels where slug = 'school'
on conflict (slug) do nothing;
insert into public.programs (slug, name, level_id, sort_order)
select 'class-6', 'Class 6', id, 8 from public.levels where slug = 'school'
on conflict (slug) do nothing;
insert into public.programs (slug, name, level_id, sort_order)
select 'class-7', 'Class 7', id, 9 from public.levels where slug = 'school'
on conflict (slug) do nothing;
insert into public.programs (slug, name, level_id, sort_order)
select 'class-8', 'Class 8', id, 10 from public.levels where slug = 'school'
on conflict (slug) do nothing;
insert into public.programs (slug, name, level_id, sort_order)
select 'class-9', 'Class 9', id, 11 from public.levels where slug = 'school'
on conflict (slug) do nothing;
insert into public.programs (slug, name, level_id, sort_order)
select 'class-10', 'Class 10', id, 12 from public.levels where slug = 'school'
on conflict (slug) do nothing;
insert into public.programs (slug, name, level_id, sort_order)
select '1st-year', '1st Year', id, 1 from public.levels where slug = 'college'
on conflict (slug) do nothing;
insert into public.programs (slug, name, level_id, sort_order)
select '2nd-year', '2nd Year', id, 2 from public.levels where slug = 'college'
on conflict (slug) do nothing;
insert into public.programs (slug, name, level_id, sort_order)
select 'fa', 'FA', id, 3 from public.levels where slug = 'college'
on conflict (slug) do nothing;
insert into public.programs (slug, name, level_id, sort_order)
select 'fsc', 'FSc', id, 4 from public.levels where slug = 'college'
on conflict (slug) do nothing;
insert into public.programs (slug, name, level_id, sort_order)
select 'ics', 'ICS', id, 5 from public.levels where slug = 'college'
on conflict (slug) do nothing;
insert into public.programs (slug, name, level_id, sort_order)
select 'i-com', 'I.Com', id, 6 from public.levels where slug = 'college'
on conflict (slug) do nothing;
insert into public.programs (slug, name, level_id, sort_order)
select 'a-levels', 'A-Levels', id, 7 from public.levels where slug = 'college'
on conflict (slug) do nothing;
insert into public.programs (slug, name, level_id, sort_order)
select 'adp', 'ADP', id, 1 from public.levels where slug = 'university'
on conflict (slug) do nothing;
insert into public.programs (slug, name, level_id, sort_order)
select 'bs', 'BS', id, 2 from public.levels where slug = 'university'
on conflict (slug) do nothing;
insert into public.programs (slug, name, level_id, sort_order)
select 'ba', 'BA', id, 3 from public.levels where slug = 'university'
on conflict (slug) do nothing;
insert into public.programs (slug, name, level_id, sort_order)
select 'bsc', 'BSc', id, 4 from public.levels where slug = 'university'
on conflict (slug) do nothing;
insert into public.programs (slug, name, level_id, sort_order)
select 'bba', 'BBA', id, 5 from public.levels where slug = 'university'
on conflict (slug) do nothing;
insert into public.programs (slug, name, level_id, sort_order)
select 'ma', 'MA', id, 6 from public.levels where slug = 'university'
on conflict (slug) do nothing;
insert into public.programs (slug, name, level_id, sort_order)
select 'msc', 'MSc', id, 7 from public.levels where slug = 'university'
on conflict (slug) do nothing;
insert into public.programs (slug, name, level_id, sort_order)
select 'mdcat', 'MDCAT', id, 1 from public.levels where slug = 'competitive-exams'
on conflict (slug) do nothing;
insert into public.programs (slug, name, level_id, sort_order)
select 'ecat', 'ECAT', id, 2 from public.levels where slug = 'competitive-exams'
on conflict (slug) do nothing;
insert into public.programs (slug, name, level_id, sort_order)
select 'nts', 'NTS', id, 3 from public.levels where slug = 'competitive-exams'
on conflict (slug) do nothing;
insert into public.programs (slug, name, level_id, sort_order)
select 'css', 'CSS', id, 4 from public.levels where slug = 'competitive-exams'
on conflict (slug) do nothing;
insert into public.programs (slug, name, level_id, sort_order)
select 'pms', 'PMS', id, 5 from public.levels where slug = 'competitive-exams'
on conflict (slug) do nothing;
insert into public.programs (slug, name, level_id, sort_order)
select 'ppsc', 'PPSC', id, 6 from public.levels where slug = 'competitive-exams'
on conflict (slug) do nothing;
insert into public.programs (slug, name, level_id, sort_order)
select 'fpsc', 'FPSC', id, 7 from public.levels where slug = 'competitive-exams'
on conflict (slug) do nothing;
insert into public.programs (slug, name, level_id, sort_order)
select 'other-entry-tests', 'Other Entry Tests', id, 8 from public.levels where slug = 'competitive-exams'
on conflict (slug) do nothing;

-- ---- Subjects (48, from the Stage 1 catalogue, per level) -------------------
insert into public.subjects (level_id, slug, name, icon, sort_order)
select id, 'english-alphabet', 'English Alphabet', '🔤', 1 from public.levels where slug = 'beginner'
on conflict (level_id, slug) do nothing;
insert into public.subjects (level_id, slug, name, icon, sort_order)
select id, 'numbers-and-counting', 'Numbers & Counting', '🔢', 2 from public.levels where slug = 'beginner'
on conflict (level_id, slug) do nothing;
insert into public.subjects (level_id, slug, name, icon, sort_order)
select id, 'colours-and-shapes', 'Colours & Shapes', '🎨', 3 from public.levels where slug = 'beginner'
on conflict (level_id, slug) do nothing;
insert into public.subjects (level_id, slug, name, icon, sort_order)
select id, 'urdu-basics', 'Urdu Basics', '📖', 4 from public.levels where slug = 'beginner'
on conflict (level_id, slug) do nothing;
insert into public.subjects (level_id, slug, name, icon, sort_order)
select id, 'animals-and-nature', 'Animals & Nature', '🦁', 5 from public.levels where slug = 'beginner'
on conflict (level_id, slug) do nothing;
insert into public.subjects (level_id, slug, name, icon, sort_order)
select id, 'good-habits', 'Good Habits', '⭐', 6 from public.levels where slug = 'beginner'
on conflict (level_id, slug) do nothing;
insert into public.subjects (level_id, slug, name, icon, sort_order)
select id, 'english', 'English', '📚', 1 from public.levels where slug = 'school'
on conflict (level_id, slug) do nothing;
insert into public.subjects (level_id, slug, name, icon, sort_order)
select id, 'mathematics', 'Mathematics', '➗', 2 from public.levels where slug = 'school'
on conflict (level_id, slug) do nothing;
insert into public.subjects (level_id, slug, name, icon, sort_order)
select id, 'science', 'Science', '🔬', 3 from public.levels where slug = 'school'
on conflict (level_id, slug) do nothing;
insert into public.subjects (level_id, slug, name, icon, sort_order)
select id, 'urdu', 'Urdu', '✍️', 4 from public.levels where slug = 'school'
on conflict (level_id, slug) do nothing;
insert into public.subjects (level_id, slug, name, icon, sort_order)
select id, 'islamiat', 'Islamiat', '🕌', 5 from public.levels where slug = 'school'
on conflict (level_id, slug) do nothing;
insert into public.subjects (level_id, slug, name, icon, sort_order)
select id, 'social-studies', 'Social Studies', '🌍', 6 from public.levels where slug = 'school'
on conflict (level_id, slug) do nothing;
insert into public.subjects (level_id, slug, name, icon, sort_order)
select id, 'computer-science', 'Computer Science', '💻', 7 from public.levels where slug = 'school'
on conflict (level_id, slug) do nothing;
insert into public.subjects (level_id, slug, name, icon, sort_order)
select id, 'physics', 'Physics', '⚛️', 8 from public.levels where slug = 'school'
on conflict (level_id, slug) do nothing;
insert into public.subjects (level_id, slug, name, icon, sort_order)
select id, 'chemistry', 'Chemistry', '🧪', 9 from public.levels where slug = 'school'
on conflict (level_id, slug) do nothing;
insert into public.subjects (level_id, slug, name, icon, sort_order)
select id, 'biology', 'Biology', '🧬', 10 from public.levels where slug = 'school'
on conflict (level_id, slug) do nothing;
insert into public.subjects (level_id, slug, name, icon, sort_order)
select id, 'physics', 'Physics', '⚛️', 1 from public.levels where slug = 'college'
on conflict (level_id, slug) do nothing;
insert into public.subjects (level_id, slug, name, icon, sort_order)
select id, 'chemistry', 'Chemistry', '🧪', 2 from public.levels where slug = 'college'
on conflict (level_id, slug) do nothing;
insert into public.subjects (level_id, slug, name, icon, sort_order)
select id, 'biology', 'Biology', '🧬', 3 from public.levels where slug = 'college'
on conflict (level_id, slug) do nothing;
insert into public.subjects (level_id, slug, name, icon, sort_order)
select id, 'mathematics', 'Mathematics', '➗', 4 from public.levels where slug = 'college'
on conflict (level_id, slug) do nothing;
insert into public.subjects (level_id, slug, name, icon, sort_order)
select id, 'computer-science', 'Computer Science', '💻', 5 from public.levels where slug = 'college'
on conflict (level_id, slug) do nothing;
insert into public.subjects (level_id, slug, name, icon, sort_order)
select id, 'english', 'English', '📚', 6 from public.levels where slug = 'college'
on conflict (level_id, slug) do nothing;
insert into public.subjects (level_id, slug, name, icon, sort_order)
select id, 'accounting', 'Accounting', '🧾', 7 from public.levels where slug = 'college'
on conflict (level_id, slug) do nothing;
insert into public.subjects (level_id, slug, name, icon, sort_order)
select id, 'economics', 'Economics', '📈', 8 from public.levels where slug = 'college'
on conflict (level_id, slug) do nothing;
insert into public.subjects (level_id, slug, name, icon, sort_order)
select id, 'urdu', 'Urdu', '✍️', 9 from public.levels where slug = 'college'
on conflict (level_id, slug) do nothing;
insert into public.subjects (level_id, slug, name, icon, sort_order)
select id, 'islamiat', 'Islamiat', '🕌', 10 from public.levels where slug = 'college'
on conflict (level_id, slug) do nothing;
insert into public.subjects (level_id, slug, name, icon, sort_order)
select id, 'computer-science', 'Computer Science', '💻', 1 from public.levels where slug = 'university'
on conflict (level_id, slug) do nothing;
insert into public.subjects (level_id, slug, name, icon, sort_order)
select id, 'business-administration', 'Business Administration', '💼', 2 from public.levels where slug = 'university'
on conflict (level_id, slug) do nothing;
insert into public.subjects (level_id, slug, name, icon, sort_order)
select id, 'accounting-and-finance', 'Accounting & Finance', '🧾', 3 from public.levels where slug = 'university'
on conflict (level_id, slug) do nothing;
insert into public.subjects (level_id, slug, name, icon, sort_order)
select id, 'english-literature', 'English Literature', '📚', 4 from public.levels where slug = 'university'
on conflict (level_id, slug) do nothing;
insert into public.subjects (level_id, slug, name, icon, sort_order)
select id, 'mathematics', 'Mathematics', '➗', 5 from public.levels where slug = 'university'
on conflict (level_id, slug) do nothing;
insert into public.subjects (level_id, slug, name, icon, sort_order)
select id, 'physics', 'Physics', '⚛️', 6 from public.levels where slug = 'university'
on conflict (level_id, slug) do nothing;
insert into public.subjects (level_id, slug, name, icon, sort_order)
select id, 'chemistry', 'Chemistry', '🧪', 7 from public.levels where slug = 'university'
on conflict (level_id, slug) do nothing;
insert into public.subjects (level_id, slug, name, icon, sort_order)
select id, 'biology', 'Biology', '🧬', 8 from public.levels where slug = 'university'
on conflict (level_id, slug) do nothing;
insert into public.subjects (level_id, slug, name, icon, sort_order)
select id, 'economics', 'Economics', '📈', 9 from public.levels where slug = 'university'
on conflict (level_id, slug) do nothing;
insert into public.subjects (level_id, slug, name, icon, sort_order)
select id, 'psychology', 'Psychology', '🧠', 10 from public.levels where slug = 'university'
on conflict (level_id, slug) do nothing;
insert into public.subjects (level_id, slug, name, icon, sort_order)
select id, 'education', 'Education', '🍎', 11 from public.levels where slug = 'university'
on conflict (level_id, slug) do nothing;
insert into public.subjects (level_id, slug, name, icon, sort_order)
select id, 'islamic-studies', 'Islamic Studies', '🕌', 12 from public.levels where slug = 'university'
on conflict (level_id, slug) do nothing;
insert into public.subjects (level_id, slug, name, icon, sort_order)
select id, 'biology-mdcat', 'Biology (MDCAT)', '🧬', 1 from public.levels where slug = 'competitive-exams'
on conflict (level_id, slug) do nothing;
insert into public.subjects (level_id, slug, name, icon, sort_order)
select id, 'chemistry-mdcat-ecat', 'Chemistry (MDCAT / ECAT)', '🧪', 2 from public.levels where slug = 'competitive-exams'
on conflict (level_id, slug) do nothing;
insert into public.subjects (level_id, slug, name, icon, sort_order)
select id, 'physics-mdcat-ecat', 'Physics (MDCAT / ECAT)', '⚛️', 3 from public.levels where slug = 'competitive-exams'
on conflict (level_id, slug) do nothing;
insert into public.subjects (level_id, slug, name, icon, sort_order)
select id, 'mathematics-ecat-nts', 'Mathematics (ECAT / NTS)', '➗', 4 from public.levels where slug = 'competitive-exams'
on conflict (level_id, slug) do nothing;
insert into public.subjects (level_id, slug, name, icon, sort_order)
select id, 'english-all-exams', 'English (All Exams)', '📚', 5 from public.levels where slug = 'competitive-exams'
on conflict (level_id, slug) do nothing;
insert into public.subjects (level_id, slug, name, icon, sort_order)
select id, 'general-knowledge', 'General Knowledge', '🌐', 6 from public.levels where slug = 'competitive-exams'
on conflict (level_id, slug) do nothing;
insert into public.subjects (level_id, slug, name, icon, sort_order)
select id, 'pakistan-studies', 'Pakistan Studies', '🇵🇰', 7 from public.levels where slug = 'competitive-exams'
on conflict (level_id, slug) do nothing;
insert into public.subjects (level_id, slug, name, icon, sort_order)
select id, 'islamiat', 'Islamiat', '🕌', 8 from public.levels where slug = 'competitive-exams'
on conflict (level_id, slug) do nothing;
insert into public.subjects (level_id, slug, name, icon, sort_order)
select id, 'analytical-reasoning', 'Analytical Reasoning', '🧩', 9 from public.levels where slug = 'competitive-exams'
on conflict (level_id, slug) do nothing;
insert into public.subjects (level_id, slug, name, icon, sort_order)
select id, 'computer-it', 'Computer / IT', '💻', 10 from public.levels where slug = 'competitive-exams'
on conflict (level_id, slug) do nothing;

-- ---- Chapters (209, from the Stage 1 catalogue) ------------------------------
insert into public.chapters (subject_id, slug, name, sort_order)
select s.id, 'capital-letters-a-z', 'Capital Letters A–Z', 1
from public.subjects s join public.levels l on l.id = s.level_id
where l.slug = 'beginner' and s.slug = 'english-alphabet'
on conflict (subject_id, slug) do nothing;
insert into public.chapters (subject_id, slug, name, sort_order)
select s.id, 'small-letters-a-z', 'Small Letters a–z', 2
from public.subjects s join public.levels l on l.id = s.level_id
where l.slug = 'beginner' and s.slug = 'english-alphabet'
on conflict (subject_id, slug) do nothing;
insert into public.chapters (subject_id, slug, name, sort_order)
select s.id, 'vowels-and-consonants', 'Vowels & Consonants', 3
from public.subjects s join public.levels l on l.id = s.level_id
where l.slug = 'beginner' and s.slug = 'english-alphabet'
on conflict (subject_id, slug) do nothing;
insert into public.chapters (subject_id, slug, name, sort_order)
select s.id, 'letter-sounds', 'Letter Sounds', 4
from public.subjects s join public.levels l on l.id = s.level_id
where l.slug = 'beginner' and s.slug = 'english-alphabet'
on conflict (subject_id, slug) do nothing;
insert into public.chapters (subject_id, slug, name, sort_order)
select s.id, 'first-words', 'First Words', 5
from public.subjects s join public.levels l on l.id = s.level_id
where l.slug = 'beginner' and s.slug = 'english-alphabet'
on conflict (subject_id, slug) do nothing;
insert into public.chapters (subject_id, slug, name, sort_order)
select s.id, 'numbers-1-20', 'Numbers 1–20', 1
from public.subjects s join public.levels l on l.id = s.level_id
where l.slug = 'beginner' and s.slug = 'numbers-and-counting'
on conflict (subject_id, slug) do nothing;
insert into public.chapters (subject_id, slug, name, sort_order)
select s.id, 'numbers-21-100', 'Numbers 21–100', 2
from public.subjects s join public.levels l on l.id = s.level_id
where l.slug = 'beginner' and s.slug = 'numbers-and-counting'
on conflict (subject_id, slug) do nothing;
insert into public.chapters (subject_id, slug, name, sort_order)
select s.id, 'counting-objects', 'Counting Objects', 3
from public.subjects s join public.levels l on l.id = s.level_id
where l.slug = 'beginner' and s.slug = 'numbers-and-counting'
on conflict (subject_id, slug) do nothing;
insert into public.chapters (subject_id, slug, name, sort_order)
select s.id, 'bigger-and-smaller', 'Bigger & Smaller', 4
from public.subjects s join public.levels l on l.id = s.level_id
where l.slug = 'beginner' and s.slug = 'numbers-and-counting'
on conflict (subject_id, slug) do nothing;
insert into public.chapters (subject_id, slug, name, sort_order)
select s.id, 'simple-addition', 'Simple Addition', 5
from public.subjects s join public.levels l on l.id = s.level_id
where l.slug = 'beginner' and s.slug = 'numbers-and-counting'
on conflict (subject_id, slug) do nothing;
insert into public.chapters (subject_id, slug, name, sort_order)
select s.id, 'primary-colours', 'Primary Colours', 1
from public.subjects s join public.levels l on l.id = s.level_id
where l.slug = 'beginner' and s.slug = 'colours-and-shapes'
on conflict (subject_id, slug) do nothing;
insert into public.chapters (subject_id, slug, name, sort_order)
select s.id, 'shapes-around-us', 'Shapes Around Us', 2
from public.subjects s join public.levels l on l.id = s.level_id
where l.slug = 'beginner' and s.slug = 'colours-and-shapes'
on conflict (subject_id, slug) do nothing;
insert into public.chapters (subject_id, slug, name, sort_order)
select s.id, 'patterns', 'Patterns', 3
from public.subjects s join public.levels l on l.id = s.level_id
where l.slug = 'beginner' and s.slug = 'colours-and-shapes'
on conflict (subject_id, slug) do nothing;
insert into public.chapters (subject_id, slug, name, sort_order)
select s.id, 'matching-and-sorting', 'Matching & Sorting', 4
from public.subjects s join public.levels l on l.id = s.level_id
where l.slug = 'beginner' and s.slug = 'colours-and-shapes'
on conflict (subject_id, slug) do nothing;
insert into public.chapters (subject_id, slug, name, sort_order)
select s.id, 'urdu-haroof', 'Urdu Haroof', 1
from public.subjects s join public.levels l on l.id = s.level_id
where l.slug = 'beginner' and s.slug = 'urdu-basics'
on conflict (subject_id, slug) do nothing;
insert into public.chapters (subject_id, slug, name, sort_order)
select s.id, 'basic-words', 'Basic Words', 2
from public.subjects s join public.levels l on l.id = s.level_id
where l.slug = 'beginner' and s.slug = 'urdu-basics'
on conflict (subject_id, slug) do nothing;
insert into public.chapters (subject_id, slug, name, sort_order)
select s.id, 'rozmarra-guftagu', 'Rozmarra Guftagu', 3
from public.subjects s join public.levels l on l.id = s.level_id
where l.slug = 'beginner' and s.slug = 'urdu-basics'
on conflict (subject_id, slug) do nothing;
insert into public.chapters (subject_id, slug, name, sort_order)
select s.id, 'farm-animals', 'Farm Animals', 1
from public.subjects s join public.levels l on l.id = s.level_id
where l.slug = 'beginner' and s.slug = 'animals-and-nature'
on conflict (subject_id, slug) do nothing;
insert into public.chapters (subject_id, slug, name, sort_order)
select s.id, 'wild-animals', 'Wild Animals', 2
from public.subjects s join public.levels l on l.id = s.level_id
where l.slug = 'beginner' and s.slug = 'animals-and-nature'
on conflict (subject_id, slug) do nothing;
insert into public.chapters (subject_id, slug, name, sort_order)
select s.id, 'birds-and-insects', 'Birds & Insects', 3
from public.subjects s join public.levels l on l.id = s.level_id
where l.slug = 'beginner' and s.slug = 'animals-and-nature'
on conflict (subject_id, slug) do nothing;
insert into public.chapters (subject_id, slug, name, sort_order)
select s.id, 'fruits-and-vegetables', 'Fruits & Vegetables', 4
from public.subjects s join public.levels l on l.id = s.level_id
where l.slug = 'beginner' and s.slug = 'animals-and-nature'
on conflict (subject_id, slug) do nothing;
insert into public.chapters (subject_id, slug, name, sort_order)
select s.id, 'weather-and-seasons', 'Weather & Seasons', 5
from public.subjects s join public.levels l on l.id = s.level_id
where l.slug = 'beginner' and s.slug = 'animals-and-nature'
on conflict (subject_id, slug) do nothing;
insert into public.chapters (subject_id, slug, name, sort_order)
select s.id, 'daily-routine', 'Daily Routine', 1
from public.subjects s join public.levels l on l.id = s.level_id
where l.slug = 'beginner' and s.slug = 'good-habits'
on conflict (subject_id, slug) do nothing;
insert into public.chapters (subject_id, slug, name, sort_order)
select s.id, 'cleanliness', 'Cleanliness', 2
from public.subjects s join public.levels l on l.id = s.level_id
where l.slug = 'beginner' and s.slug = 'good-habits'
on conflict (subject_id, slug) do nothing;
insert into public.chapters (subject_id, slug, name, sort_order)
select s.id, 'good-manners', 'Good Manners', 3
from public.subjects s join public.levels l on l.id = s.level_id
where l.slug = 'beginner' and s.slug = 'good-habits'
on conflict (subject_id, slug) do nothing;
insert into public.chapters (subject_id, slug, name, sort_order)
select s.id, 'safety-basics', 'Safety Basics', 4
from public.subjects s join public.levels l on l.id = s.level_id
where l.slug = 'beginner' and s.slug = 'good-habits'
on conflict (subject_id, slug) do nothing;
insert into public.chapters (subject_id, slug, name, sort_order)
select s.id, 'grammar-basics', 'Grammar Basics', 1
from public.subjects s join public.levels l on l.id = s.level_id
where l.slug = 'school' and s.slug = 'english'
on conflict (subject_id, slug) do nothing;
insert into public.chapters (subject_id, slug, name, sort_order)
select s.id, 'vocabulary', 'Vocabulary', 2
from public.subjects s join public.levels l on l.id = s.level_id
where l.slug = 'school' and s.slug = 'english'
on conflict (subject_id, slug) do nothing;
insert into public.chapters (subject_id, slug, name, sort_order)
select s.id, 'comprehension', 'Comprehension', 3
from public.subjects s join public.levels l on l.id = s.level_id
where l.slug = 'school' and s.slug = 'english'
on conflict (subject_id, slug) do nothing;
insert into public.chapters (subject_id, slug, name, sort_order)
select s.id, 'tenses', 'Tenses', 4
from public.subjects s join public.levels l on l.id = s.level_id
where l.slug = 'school' and s.slug = 'english'
on conflict (subject_id, slug) do nothing;
insert into public.chapters (subject_id, slug, name, sort_order)
select s.id, 'active-and-passive-voice', 'Active & Passive Voice', 5
from public.subjects s join public.levels l on l.id = s.level_id
where l.slug = 'school' and s.slug = 'english'
on conflict (subject_id, slug) do nothing;
insert into public.chapters (subject_id, slug, name, sort_order)
select s.id, 'narration', 'Narration', 6
from public.subjects s join public.levels l on l.id = s.level_id
where l.slug = 'school' and s.slug = 'english'
on conflict (subject_id, slug) do nothing;
insert into public.chapters (subject_id, slug, name, sort_order)
select s.id, 'number-system', 'Number System', 1
from public.subjects s join public.levels l on l.id = s.level_id
where l.slug = 'school' and s.slug = 'mathematics'
on conflict (subject_id, slug) do nothing;
insert into public.chapters (subject_id, slug, name, sort_order)
select s.id, 'algebra', 'Algebra', 2
from public.subjects s join public.levels l on l.id = s.level_id
where l.slug = 'school' and s.slug = 'mathematics'
on conflict (subject_id, slug) do nothing;
insert into public.chapters (subject_id, slug, name, sort_order)
select s.id, 'geometry', 'Geometry', 3
from public.subjects s join public.levels l on l.id = s.level_id
where l.slug = 'school' and s.slug = 'mathematics'
on conflict (subject_id, slug) do nothing;
insert into public.chapters (subject_id, slug, name, sort_order)
select s.id, 'fractions-and-decimals', 'Fractions & Decimals', 4
from public.subjects s join public.levels l on l.id = s.level_id
where l.slug = 'school' and s.slug = 'mathematics'
on conflict (subject_id, slug) do nothing;
insert into public.chapters (subject_id, slug, name, sort_order)
select s.id, 'percentage', 'Percentage', 5
from public.subjects s join public.levels l on l.id = s.level_id
where l.slug = 'school' and s.slug = 'mathematics'
on conflict (subject_id, slug) do nothing;
insert into public.chapters (subject_id, slug, name, sort_order)
select s.id, 'trigonometry-basics', 'Trigonometry Basics', 6
from public.subjects s join public.levels l on l.id = s.level_id
where l.slug = 'school' and s.slug = 'mathematics'
on conflict (subject_id, slug) do nothing;
insert into public.chapters (subject_id, slug, name, sort_order)
select s.id, 'living-things', 'Living Things', 1
from public.subjects s join public.levels l on l.id = s.level_id
where l.slug = 'school' and s.slug = 'science'
on conflict (subject_id, slug) do nothing;
insert into public.chapters (subject_id, slug, name, sort_order)
select s.id, 'matter-and-energy', 'Matter & Energy', 2
from public.subjects s join public.levels l on l.id = s.level_id
where l.slug = 'school' and s.slug = 'science'
on conflict (subject_id, slug) do nothing;
insert into public.chapters (subject_id, slug, name, sort_order)
select s.id, 'human-body', 'Human Body', 3
from public.subjects s join public.levels l on l.id = s.level_id
where l.slug = 'school' and s.slug = 'science'
on conflict (subject_id, slug) do nothing;
insert into public.chapters (subject_id, slug, name, sort_order)
select s.id, 'plants', 'Plants', 4
from public.subjects s join public.levels l on l.id = s.level_id
where l.slug = 'school' and s.slug = 'science'
on conflict (subject_id, slug) do nothing;
insert into public.chapters (subject_id, slug, name, sort_order)
select s.id, 'earth-and-space', 'Earth & Space', 5
from public.subjects s join public.levels l on l.id = s.level_id
where l.slug = 'school' and s.slug = 'science'
on conflict (subject_id, slug) do nothing;
insert into public.chapters (subject_id, slug, name, sort_order)
select s.id, 'simple-machines', 'Simple Machines', 6
from public.subjects s join public.levels l on l.id = s.level_id
where l.slug = 'school' and s.slug = 'science'
on conflict (subject_id, slug) do nothing;
insert into public.chapters (subject_id, slug, name, sort_order)
select s.id, 'adab-literature', 'Adab (Literature)', 1
from public.subjects s join public.levels l on l.id = s.level_id
where l.slug = 'school' and s.slug = 'urdu'
on conflict (subject_id, slug) do nothing;
insert into public.chapters (subject_id, slug, name, sort_order)
select s.id, 'qawaid-grammar', 'Qawaid (Grammar)', 2
from public.subjects s join public.levels l on l.id = s.level_id
where l.slug = 'school' and s.slug = 'urdu'
on conflict (subject_id, slug) do nothing;
insert into public.chapters (subject_id, slug, name, sort_order)
select s.id, 'muhawaray', 'Muhawaray', 3
from public.subjects s join public.levels l on l.id = s.level_id
where l.slug = 'school' and s.slug = 'urdu'
on conflict (subject_id, slug) do nothing;
insert into public.chapters (subject_id, slug, name, sort_order)
select s.id, 'khulasa-and-tashreeh', 'Khulasa & Tashreeh', 4
from public.subjects s join public.levels l on l.id = s.level_id
where l.slug = 'school' and s.slug = 'urdu'
on conflict (subject_id, slug) do nothing;
insert into public.chapters (subject_id, slug, name, sort_order)
select s.id, 'seerat-un-nabi', 'Seerat-un-Nabi ﷺ', 1
from public.subjects s join public.levels l on l.id = s.level_id
where l.slug = 'school' and s.slug = 'islamiat'
on conflict (subject_id, slug) do nothing;
insert into public.chapters (subject_id, slug, name, sort_order)
select s.id, 'quran-and-hadith', 'Quran & Hadith', 2
from public.subjects s join public.levels l on l.id = s.level_id
where l.slug = 'school' and s.slug = 'islamiat'
on conflict (subject_id, slug) do nothing;
insert into public.chapters (subject_id, slug, name, sort_order)
select s.id, 'islamic-teachings', 'Islamic Teachings', 3
from public.subjects s join public.levels l on l.id = s.level_id
where l.slug = 'school' and s.slug = 'islamiat'
on conflict (subject_id, slug) do nothing;
insert into public.chapters (subject_id, slug, name, sort_order)
select s.id, 'muslim-history', 'Muslim History', 4
from public.subjects s join public.levels l on l.id = s.level_id
where l.slug = 'school' and s.slug = 'islamiat'
on conflict (subject_id, slug) do nothing;
insert into public.chapters (subject_id, slug, name, sort_order)
select s.id, 'pakistan-studies', 'Pakistan Studies', 1
from public.subjects s join public.levels l on l.id = s.level_id
where l.slug = 'school' and s.slug = 'social-studies'
on conflict (subject_id, slug) do nothing;
insert into public.chapters (subject_id, slug, name, sort_order)
select s.id, 'geography', 'Geography', 2
from public.subjects s join public.levels l on l.id = s.level_id
where l.slug = 'school' and s.slug = 'social-studies'
on conflict (subject_id, slug) do nothing;
insert into public.chapters (subject_id, slug, name, sort_order)
select s.id, 'history', 'History', 3
from public.subjects s join public.levels l on l.id = s.level_id
where l.slug = 'school' and s.slug = 'social-studies'
on conflict (subject_id, slug) do nothing;
insert into public.chapters (subject_id, slug, name, sort_order)
select s.id, 'civics', 'Civics', 4
from public.subjects s join public.levels l on l.id = s.level_id
where l.slug = 'school' and s.slug = 'social-studies'
on conflict (subject_id, slug) do nothing;
insert into public.chapters (subject_id, slug, name, sort_order)
select s.id, 'computer-basics', 'Computer Basics', 1
from public.subjects s join public.levels l on l.id = s.level_id
where l.slug = 'school' and s.slug = 'computer-science'
on conflict (subject_id, slug) do nothing;
insert into public.chapters (subject_id, slug, name, sort_order)
select s.id, 'ms-word', 'MS Word', 2
from public.subjects s join public.levels l on l.id = s.level_id
where l.slug = 'school' and s.slug = 'computer-science'
on conflict (subject_id, slug) do nothing;
insert into public.chapters (subject_id, slug, name, sort_order)
select s.id, 'ms-excel', 'MS Excel', 3
from public.subjects s join public.levels l on l.id = s.level_id
where l.slug = 'school' and s.slug = 'computer-science'
on conflict (subject_id, slug) do nothing;
insert into public.chapters (subject_id, slug, name, sort_order)
select s.id, 'internet-and-safety', 'Internet & Safety', 4
from public.subjects s join public.levels l on l.id = s.level_id
where l.slug = 'school' and s.slug = 'computer-science'
on conflict (subject_id, slug) do nothing;
insert into public.chapters (subject_id, slug, name, sort_order)
select s.id, 'introduction-to-coding', 'Introduction to Coding', 5
from public.subjects s join public.levels l on l.id = s.level_id
where l.slug = 'school' and s.slug = 'computer-science'
on conflict (subject_id, slug) do nothing;
insert into public.chapters (subject_id, slug, name, sort_order)
select s.id, 'motion-and-force', 'Motion & Force', 1
from public.subjects s join public.levels l on l.id = s.level_id
where l.slug = 'school' and s.slug = 'physics'
on conflict (subject_id, slug) do nothing;
insert into public.chapters (subject_id, slug, name, sort_order)
select s.id, 'heat-and-temperature', 'Heat & Temperature', 2
from public.subjects s join public.levels l on l.id = s.level_id
where l.slug = 'school' and s.slug = 'physics'
on conflict (subject_id, slug) do nothing;
insert into public.chapters (subject_id, slug, name, sort_order)
select s.id, 'light', 'Light', 3
from public.subjects s join public.levels l on l.id = s.level_id
where l.slug = 'school' and s.slug = 'physics'
on conflict (subject_id, slug) do nothing;
insert into public.chapters (subject_id, slug, name, sort_order)
select s.id, 'sound', 'Sound', 4
from public.subjects s join public.levels l on l.id = s.level_id
where l.slug = 'school' and s.slug = 'physics'
on conflict (subject_id, slug) do nothing;
insert into public.chapters (subject_id, slug, name, sort_order)
select s.id, 'electricity', 'Electricity', 5
from public.subjects s join public.levels l on l.id = s.level_id
where l.slug = 'school' and s.slug = 'physics'
on conflict (subject_id, slug) do nothing;
insert into public.chapters (subject_id, slug, name, sort_order)
select s.id, 'atoms-and-molecules', 'Atoms & Molecules', 1
from public.subjects s join public.levels l on l.id = s.level_id
where l.slug = 'school' and s.slug = 'chemistry'
on conflict (subject_id, slug) do nothing;
insert into public.chapters (subject_id, slug, name, sort_order)
select s.id, 'elements-and-compounds', 'Elements & Compounds', 2
from public.subjects s join public.levels l on l.id = s.level_id
where l.slug = 'school' and s.slug = 'chemistry'
on conflict (subject_id, slug) do nothing;
insert into public.chapters (subject_id, slug, name, sort_order)
select s.id, 'acids-and-bases', 'Acids & Bases', 3
from public.subjects s join public.levels l on l.id = s.level_id
where l.slug = 'school' and s.slug = 'chemistry'
on conflict (subject_id, slug) do nothing;
insert into public.chapters (subject_id, slug, name, sort_order)
select s.id, 'chemical-reactions', 'Chemical Reactions', 4
from public.subjects s join public.levels l on l.id = s.level_id
where l.slug = 'school' and s.slug = 'chemistry'
on conflict (subject_id, slug) do nothing;
insert into public.chapters (subject_id, slug, name, sort_order)
select s.id, 'cell-biology', 'Cell Biology', 1
from public.subjects s join public.levels l on l.id = s.level_id
where l.slug = 'school' and s.slug = 'biology'
on conflict (subject_id, slug) do nothing;
insert into public.chapters (subject_id, slug, name, sort_order)
select s.id, 'human-systems', 'Human Systems', 2
from public.subjects s join public.levels l on l.id = s.level_id
where l.slug = 'school' and s.slug = 'biology'
on conflict (subject_id, slug) do nothing;
insert into public.chapters (subject_id, slug, name, sort_order)
select s.id, 'plants-and-animals', 'Plants & Animals', 3
from public.subjects s join public.levels l on l.id = s.level_id
where l.slug = 'school' and s.slug = 'biology'
on conflict (subject_id, slug) do nothing;
insert into public.chapters (subject_id, slug, name, sort_order)
select s.id, 'genetics-basics', 'Genetics Basics', 4
from public.subjects s join public.levels l on l.id = s.level_id
where l.slug = 'school' and s.slug = 'biology'
on conflict (subject_id, slug) do nothing;
insert into public.chapters (subject_id, slug, name, sort_order)
select s.id, 'vectors-and-equilibrium', 'Vectors & Equilibrium', 1
from public.subjects s join public.levels l on l.id = s.level_id
where l.slug = 'college' and s.slug = 'physics'
on conflict (subject_id, slug) do nothing;
insert into public.chapters (subject_id, slug, name, sort_order)
select s.id, 'work-and-energy', 'Work & Energy', 2
from public.subjects s join public.levels l on l.id = s.level_id
where l.slug = 'college' and s.slug = 'physics'
on conflict (subject_id, slug) do nothing;
insert into public.chapters (subject_id, slug, name, sort_order)
select s.id, 'waves-and-sound', 'Waves & Sound', 3
from public.subjects s join public.levels l on l.id = s.level_id
where l.slug = 'college' and s.slug = 'physics'
on conflict (subject_id, slug) do nothing;
insert into public.chapters (subject_id, slug, name, sort_order)
select s.id, 'electrostatics', 'Electrostatics', 4
from public.subjects s join public.levels l on l.id = s.level_id
where l.slug = 'college' and s.slug = 'physics'
on conflict (subject_id, slug) do nothing;
insert into public.chapters (subject_id, slug, name, sort_order)
select s.id, 'current-electricity', 'Current Electricity', 5
from public.subjects s join public.levels l on l.id = s.level_id
where l.slug = 'college' and s.slug = 'physics'
on conflict (subject_id, slug) do nothing;
insert into public.chapters (subject_id, slug, name, sort_order)
select s.id, 'modern-physics', 'Modern Physics', 6
from public.subjects s join public.levels l on l.id = s.level_id
where l.slug = 'college' and s.slug = 'physics'
on conflict (subject_id, slug) do nothing;
insert into public.chapters (subject_id, slug, name, sort_order)
select s.id, 'atomic-structure', 'Atomic Structure', 1
from public.subjects s join public.levels l on l.id = s.level_id
where l.slug = 'college' and s.slug = 'chemistry'
on conflict (subject_id, slug) do nothing;
insert into public.chapters (subject_id, slug, name, sort_order)
select s.id, 'chemical-bonding', 'Chemical Bonding', 2
from public.subjects s join public.levels l on l.id = s.level_id
where l.slug = 'college' and s.slug = 'chemistry'
on conflict (subject_id, slug) do nothing;
insert into public.chapters (subject_id, slug, name, sort_order)
select s.id, 'organic-chemistry', 'Organic Chemistry', 3
from public.subjects s join public.levels l on l.id = s.level_id
where l.slug = 'college' and s.slug = 'chemistry'
on conflict (subject_id, slug) do nothing;
insert into public.chapters (subject_id, slug, name, sort_order)
select s.id, 'thermochemistry', 'Thermochemistry', 4
from public.subjects s join public.levels l on l.id = s.level_id
where l.slug = 'college' and s.slug = 'chemistry'
on conflict (subject_id, slug) do nothing;
insert into public.chapters (subject_id, slug, name, sort_order)
select s.id, 'electrochemistry', 'Electrochemistry', 5
from public.subjects s join public.levels l on l.id = s.level_id
where l.slug = 'college' and s.slug = 'chemistry'
on conflict (subject_id, slug) do nothing;
insert into public.chapters (subject_id, slug, name, sort_order)
select s.id, 'cell-structure', 'Cell Structure', 1
from public.subjects s join public.levels l on l.id = s.level_id
where l.slug = 'college' and s.slug = 'biology'
on conflict (subject_id, slug) do nothing;
insert into public.chapters (subject_id, slug, name, sort_order)
select s.id, 'enzymes', 'Enzymes', 2
from public.subjects s join public.levels l on l.id = s.level_id
where l.slug = 'college' and s.slug = 'biology'
on conflict (subject_id, slug) do nothing;
insert into public.chapters (subject_id, slug, name, sort_order)
select s.id, 'genetics', 'Genetics', 3
from public.subjects s join public.levels l on l.id = s.level_id
where l.slug = 'college' and s.slug = 'biology'
on conflict (subject_id, slug) do nothing;
insert into public.chapters (subject_id, slug, name, sort_order)
select s.id, 'human-physiology', 'Human Physiology', 4
from public.subjects s join public.levels l on l.id = s.level_id
where l.slug = 'college' and s.slug = 'biology'
on conflict (subject_id, slug) do nothing;
insert into public.chapters (subject_id, slug, name, sort_order)
select s.id, 'ecology', 'Ecology', 5
from public.subjects s join public.levels l on l.id = s.level_id
where l.slug = 'college' and s.slug = 'biology'
on conflict (subject_id, slug) do nothing;
insert into public.chapters (subject_id, slug, name, sort_order)
select s.id, 'algebra-and-functions', 'Algebra & Functions', 1
from public.subjects s join public.levels l on l.id = s.level_id
where l.slug = 'college' and s.slug = 'mathematics'
on conflict (subject_id, slug) do nothing;
insert into public.chapters (subject_id, slug, name, sort_order)
select s.id, 'trigonometry', 'Trigonometry', 2
from public.subjects s join public.levels l on l.id = s.level_id
where l.slug = 'college' and s.slug = 'mathematics'
on conflict (subject_id, slug) do nothing;
insert into public.chapters (subject_id, slug, name, sort_order)
select s.id, 'differentiation', 'Differentiation', 3
from public.subjects s join public.levels l on l.id = s.level_id
where l.slug = 'college' and s.slug = 'mathematics'
on conflict (subject_id, slug) do nothing;
insert into public.chapters (subject_id, slug, name, sort_order)
select s.id, 'integration', 'Integration', 4
from public.subjects s join public.levels l on l.id = s.level_id
where l.slug = 'college' and s.slug = 'mathematics'
on conflict (subject_id, slug) do nothing;
insert into public.chapters (subject_id, slug, name, sort_order)
select s.id, 'vectors', 'Vectors', 5
from public.subjects s join public.levels l on l.id = s.level_id
where l.slug = 'college' and s.slug = 'mathematics'
on conflict (subject_id, slug) do nothing;
insert into public.chapters (subject_id, slug, name, sort_order)
select s.id, 'probability', 'Probability', 6
from public.subjects s join public.levels l on l.id = s.level_id
where l.slug = 'college' and s.slug = 'mathematics'
on conflict (subject_id, slug) do nothing;
insert into public.chapters (subject_id, slug, name, sort_order)
select s.id, 'data-representation', 'Data Representation', 1
from public.subjects s join public.levels l on l.id = s.level_id
where l.slug = 'college' and s.slug = 'computer-science'
on conflict (subject_id, slug) do nothing;
insert into public.chapters (subject_id, slug, name, sort_order)
select s.id, 'programming-basics', 'Programming Basics', 2
from public.subjects s join public.levels l on l.id = s.level_id
where l.slug = 'college' and s.slug = 'computer-science'
on conflict (subject_id, slug) do nothing;
insert into public.chapters (subject_id, slug, name, sort_order)
select s.id, 'databases', 'Databases', 3
from public.subjects s join public.levels l on l.id = s.level_id
where l.slug = 'college' and s.slug = 'computer-science'
on conflict (subject_id, slug) do nothing;
insert into public.chapters (subject_id, slug, name, sort_order)
select s.id, 'networks', 'Networks', 4
from public.subjects s join public.levels l on l.id = s.level_id
where l.slug = 'college' and s.slug = 'computer-science'
on conflict (subject_id, slug) do nothing;
insert into public.chapters (subject_id, slug, name, sort_order)
select s.id, 'operating-systems', 'Operating Systems', 5
from public.subjects s join public.levels l on l.id = s.level_id
where l.slug = 'college' and s.slug = 'computer-science'
on conflict (subject_id, slug) do nothing;
insert into public.chapters (subject_id, slug, name, sort_order)
select s.id, 'prose-and-poetry', 'Prose & Poetry', 1
from public.subjects s join public.levels l on l.id = s.level_id
where l.slug = 'college' and s.slug = 'english'
on conflict (subject_id, slug) do nothing;
insert into public.chapters (subject_id, slug, name, sort_order)
select s.id, 'grammar', 'Grammar', 2
from public.subjects s join public.levels l on l.id = s.level_id
where l.slug = 'college' and s.slug = 'english'
on conflict (subject_id, slug) do nothing;
insert into public.chapters (subject_id, slug, name, sort_order)
select s.id, 'essay-writing', 'Essay Writing', 3
from public.subjects s join public.levels l on l.id = s.level_id
where l.slug = 'college' and s.slug = 'english'
on conflict (subject_id, slug) do nothing;
insert into public.chapters (subject_id, slug, name, sort_order)
select s.id, 'comprehension', 'Comprehension', 4
from public.subjects s join public.levels l on l.id = s.level_id
where l.slug = 'college' and s.slug = 'english'
on conflict (subject_id, slug) do nothing;
insert into public.chapters (subject_id, slug, name, sort_order)
select s.id, 'journal-and-ledger', 'Journal & Ledger', 1
from public.subjects s join public.levels l on l.id = s.level_id
where l.slug = 'college' and s.slug = 'accounting'
on conflict (subject_id, slug) do nothing;
insert into public.chapters (subject_id, slug, name, sort_order)
select s.id, 'trial-balance', 'Trial Balance', 2
from public.subjects s join public.levels l on l.id = s.level_id
where l.slug = 'college' and s.slug = 'accounting'
on conflict (subject_id, slug) do nothing;
insert into public.chapters (subject_id, slug, name, sort_order)
select s.id, 'financial-statements', 'Financial Statements', 3
from public.subjects s join public.levels l on l.id = s.level_id
where l.slug = 'college' and s.slug = 'accounting'
on conflict (subject_id, slug) do nothing;
insert into public.chapters (subject_id, slug, name, sort_order)
select s.id, 'partnership-accounts', 'Partnership Accounts', 4
from public.subjects s join public.levels l on l.id = s.level_id
where l.slug = 'college' and s.slug = 'accounting'
on conflict (subject_id, slug) do nothing;
insert into public.chapters (subject_id, slug, name, sort_order)
select s.id, 'demand-and-supply', 'Demand & Supply', 1
from public.subjects s join public.levels l on l.id = s.level_id
where l.slug = 'college' and s.slug = 'economics'
on conflict (subject_id, slug) do nothing;
insert into public.chapters (subject_id, slug, name, sort_order)
select s.id, 'market-structures', 'Market Structures', 2
from public.subjects s join public.levels l on l.id = s.level_id
where l.slug = 'college' and s.slug = 'economics'
on conflict (subject_id, slug) do nothing;
insert into public.chapters (subject_id, slug, name, sort_order)
select s.id, 'national-income', 'National Income', 3
from public.subjects s join public.levels l on l.id = s.level_id
where l.slug = 'college' and s.slug = 'economics'
on conflict (subject_id, slug) do nothing;
insert into public.chapters (subject_id, slug, name, sort_order)
select s.id, 'money-and-banking', 'Money & Banking', 4
from public.subjects s join public.levels l on l.id = s.level_id
where l.slug = 'college' and s.slug = 'economics'
on conflict (subject_id, slug) do nothing;
insert into public.chapters (subject_id, slug, name, sort_order)
select s.id, 'adab', 'Adab', 1
from public.subjects s join public.levels l on l.id = s.level_id
where l.slug = 'college' and s.slug = 'urdu'
on conflict (subject_id, slug) do nothing;
insert into public.chapters (subject_id, slug, name, sort_order)
select s.id, 'qawaid', 'Qawaid', 2
from public.subjects s join public.levels l on l.id = s.level_id
where l.slug = 'college' and s.slug = 'urdu'
on conflict (subject_id, slug) do nothing;
insert into public.chapters (subject_id, slug, name, sort_order)
select s.id, 'essay-and-letter-writing', 'Essay & Letter Writing', 3
from public.subjects s join public.levels l on l.id = s.level_id
where l.slug = 'college' and s.slug = 'urdu'
on conflict (subject_id, slug) do nothing;
insert into public.chapters (subject_id, slug, name, sort_order)
select s.id, 'quran-and-hadith', 'Quran & Hadith', 1
from public.subjects s join public.levels l on l.id = s.level_id
where l.slug = 'college' and s.slug = 'islamiat'
on conflict (subject_id, slug) do nothing;
insert into public.chapters (subject_id, slug, name, sort_order)
select s.id, 'seerat', 'Seerat', 2
from public.subjects s join public.levels l on l.id = s.level_id
where l.slug = 'college' and s.slug = 'islamiat'
on conflict (subject_id, slug) do nothing;
insert into public.chapters (subject_id, slug, name, sort_order)
select s.id, 'islamic-economics', 'Islamic Economics', 3
from public.subjects s join public.levels l on l.id = s.level_id
where l.slug = 'college' and s.slug = 'islamiat'
on conflict (subject_id, slug) do nothing;
insert into public.chapters (subject_id, slug, name, sort_order)
select s.id, 'programming-fundamentals', 'Programming Fundamentals', 1
from public.subjects s join public.levels l on l.id = s.level_id
where l.slug = 'university' and s.slug = 'computer-science'
on conflict (subject_id, slug) do nothing;
insert into public.chapters (subject_id, slug, name, sort_order)
select s.id, 'data-structures', 'Data Structures', 2
from public.subjects s join public.levels l on l.id = s.level_id
where l.slug = 'university' and s.slug = 'computer-science'
on conflict (subject_id, slug) do nothing;
insert into public.chapters (subject_id, slug, name, sort_order)
select s.id, 'algorithms', 'Algorithms', 3
from public.subjects s join public.levels l on l.id = s.level_id
where l.slug = 'university' and s.slug = 'computer-science'
on conflict (subject_id, slug) do nothing;
insert into public.chapters (subject_id, slug, name, sort_order)
select s.id, 'databases', 'Databases', 4
from public.subjects s join public.levels l on l.id = s.level_id
where l.slug = 'university' and s.slug = 'computer-science'
on conflict (subject_id, slug) do nothing;
insert into public.chapters (subject_id, slug, name, sort_order)
select s.id, 'software-engineering', 'Software Engineering', 5
from public.subjects s join public.levels l on l.id = s.level_id
where l.slug = 'university' and s.slug = 'computer-science'
on conflict (subject_id, slug) do nothing;
insert into public.chapters (subject_id, slug, name, sort_order)
select s.id, 'artificial-intelligence', 'Artificial Intelligence', 6
from public.subjects s join public.levels l on l.id = s.level_id
where l.slug = 'university' and s.slug = 'computer-science'
on conflict (subject_id, slug) do nothing;
insert into public.chapters (subject_id, slug, name, sort_order)
select s.id, 'principles-of-management', 'Principles of Management', 1
from public.subjects s join public.levels l on l.id = s.level_id
where l.slug = 'university' and s.slug = 'business-administration'
on conflict (subject_id, slug) do nothing;
insert into public.chapters (subject_id, slug, name, sort_order)
select s.id, 'marketing', 'Marketing', 2
from public.subjects s join public.levels l on l.id = s.level_id
where l.slug = 'university' and s.slug = 'business-administration'
on conflict (subject_id, slug) do nothing;
insert into public.chapters (subject_id, slug, name, sort_order)
select s.id, 'human-resource-management', 'Human Resource Management', 3
from public.subjects s join public.levels l on l.id = s.level_id
where l.slug = 'university' and s.slug = 'business-administration'
on conflict (subject_id, slug) do nothing;
insert into public.chapters (subject_id, slug, name, sort_order)
select s.id, 'business-communication', 'Business Communication', 4
from public.subjects s join public.levels l on l.id = s.level_id
where l.slug = 'university' and s.slug = 'business-administration'
on conflict (subject_id, slug) do nothing;
insert into public.chapters (subject_id, slug, name, sort_order)
select s.id, 'entrepreneurship', 'Entrepreneurship', 5
from public.subjects s join public.levels l on l.id = s.level_id
where l.slug = 'university' and s.slug = 'business-administration'
on conflict (subject_id, slug) do nothing;
insert into public.chapters (subject_id, slug, name, sort_order)
select s.id, 'financial-accounting', 'Financial Accounting', 1
from public.subjects s join public.levels l on l.id = s.level_id
where l.slug = 'university' and s.slug = 'accounting-and-finance'
on conflict (subject_id, slug) do nothing;
insert into public.chapters (subject_id, slug, name, sort_order)
select s.id, 'cost-accounting', 'Cost Accounting', 2
from public.subjects s join public.levels l on l.id = s.level_id
where l.slug = 'university' and s.slug = 'accounting-and-finance'
on conflict (subject_id, slug) do nothing;
insert into public.chapters (subject_id, slug, name, sort_order)
select s.id, 'corporate-finance', 'Corporate Finance', 3
from public.subjects s join public.levels l on l.id = s.level_id
where l.slug = 'university' and s.slug = 'accounting-and-finance'
on conflict (subject_id, slug) do nothing;
insert into public.chapters (subject_id, slug, name, sort_order)
select s.id, 'auditing', 'Auditing', 4
from public.subjects s join public.levels l on l.id = s.level_id
where l.slug = 'university' and s.slug = 'accounting-and-finance'
on conflict (subject_id, slug) do nothing;
insert into public.chapters (subject_id, slug, name, sort_order)
select s.id, 'poetry', 'Poetry', 1
from public.subjects s join public.levels l on l.id = s.level_id
where l.slug = 'university' and s.slug = 'english-literature'
on conflict (subject_id, slug) do nothing;
insert into public.chapters (subject_id, slug, name, sort_order)
select s.id, 'drama', 'Drama', 2
from public.subjects s join public.levels l on l.id = s.level_id
where l.slug = 'university' and s.slug = 'english-literature'
on conflict (subject_id, slug) do nothing;
insert into public.chapters (subject_id, slug, name, sort_order)
select s.id, 'novel', 'Novel', 3
from public.subjects s join public.levels l on l.id = s.level_id
where l.slug = 'university' and s.slug = 'english-literature'
on conflict (subject_id, slug) do nothing;
insert into public.chapters (subject_id, slug, name, sort_order)
select s.id, 'literary-criticism', 'Literary Criticism', 4
from public.subjects s join public.levels l on l.id = s.level_id
where l.slug = 'university' and s.slug = 'english-literature'
on conflict (subject_id, slug) do nothing;
insert into public.chapters (subject_id, slug, name, sort_order)
select s.id, 'linguistics', 'Linguistics', 5
from public.subjects s join public.levels l on l.id = s.level_id
where l.slug = 'university' and s.slug = 'english-literature'
on conflict (subject_id, slug) do nothing;
insert into public.chapters (subject_id, slug, name, sort_order)
select s.id, 'calculus', 'Calculus', 1
from public.subjects s join public.levels l on l.id = s.level_id
where l.slug = 'university' and s.slug = 'mathematics'
on conflict (subject_id, slug) do nothing;
insert into public.chapters (subject_id, slug, name, sort_order)
select s.id, 'linear-algebra', 'Linear Algebra', 2
from public.subjects s join public.levels l on l.id = s.level_id
where l.slug = 'university' and s.slug = 'mathematics'
on conflict (subject_id, slug) do nothing;
insert into public.chapters (subject_id, slug, name, sort_order)
select s.id, 'statistics', 'Statistics', 3
from public.subjects s join public.levels l on l.id = s.level_id
where l.slug = 'university' and s.slug = 'mathematics'
on conflict (subject_id, slug) do nothing;
insert into public.chapters (subject_id, slug, name, sort_order)
select s.id, 'differential-equations', 'Differential Equations', 4
from public.subjects s join public.levels l on l.id = s.level_id
where l.slug = 'university' and s.slug = 'mathematics'
on conflict (subject_id, slug) do nothing;
insert into public.chapters (subject_id, slug, name, sort_order)
select s.id, 'numerical-analysis', 'Numerical Analysis', 5
from public.subjects s join public.levels l on l.id = s.level_id
where l.slug = 'university' and s.slug = 'mathematics'
on conflict (subject_id, slug) do nothing;
insert into public.chapters (subject_id, slug, name, sort_order)
select s.id, 'classical-mechanics', 'Classical Mechanics', 1
from public.subjects s join public.levels l on l.id = s.level_id
where l.slug = 'university' and s.slug = 'physics'
on conflict (subject_id, slug) do nothing;
insert into public.chapters (subject_id, slug, name, sort_order)
select s.id, 'quantum-physics', 'Quantum Physics', 2
from public.subjects s join public.levels l on l.id = s.level_id
where l.slug = 'university' and s.slug = 'physics'
on conflict (subject_id, slug) do nothing;
insert into public.chapters (subject_id, slug, name, sort_order)
select s.id, 'thermodynamics', 'Thermodynamics', 3
from public.subjects s join public.levels l on l.id = s.level_id
where l.slug = 'university' and s.slug = 'physics'
on conflict (subject_id, slug) do nothing;
insert into public.chapters (subject_id, slug, name, sort_order)
select s.id, 'electromagnetism', 'Electromagnetism', 4
from public.subjects s join public.levels l on l.id = s.level_id
where l.slug = 'university' and s.slug = 'physics'
on conflict (subject_id, slug) do nothing;
insert into public.chapters (subject_id, slug, name, sort_order)
select s.id, 'organic-chemistry', 'Organic Chemistry', 1
from public.subjects s join public.levels l on l.id = s.level_id
where l.slug = 'university' and s.slug = 'chemistry'
on conflict (subject_id, slug) do nothing;
insert into public.chapters (subject_id, slug, name, sort_order)
select s.id, 'inorganic-chemistry', 'Inorganic Chemistry', 2
from public.subjects s join public.levels l on l.id = s.level_id
where l.slug = 'university' and s.slug = 'chemistry'
on conflict (subject_id, slug) do nothing;
insert into public.chapters (subject_id, slug, name, sort_order)
select s.id, 'physical-chemistry', 'Physical Chemistry', 3
from public.subjects s join public.levels l on l.id = s.level_id
where l.slug = 'university' and s.slug = 'chemistry'
on conflict (subject_id, slug) do nothing;
insert into public.chapters (subject_id, slug, name, sort_order)
select s.id, 'analytical-chemistry', 'Analytical Chemistry', 4
from public.subjects s join public.levels l on l.id = s.level_id
where l.slug = 'university' and s.slug = 'chemistry'
on conflict (subject_id, slug) do nothing;
insert into public.chapters (subject_id, slug, name, sort_order)
select s.id, 'molecular-biology', 'Molecular Biology', 1
from public.subjects s join public.levels l on l.id = s.level_id
where l.slug = 'university' and s.slug = 'biology'
on conflict (subject_id, slug) do nothing;
insert into public.chapters (subject_id, slug, name, sort_order)
select s.id, 'microbiology', 'Microbiology', 2
from public.subjects s join public.levels l on l.id = s.level_id
where l.slug = 'university' and s.slug = 'biology'
on conflict (subject_id, slug) do nothing;
insert into public.chapters (subject_id, slug, name, sort_order)
select s.id, 'biochemistry', 'Biochemistry', 3
from public.subjects s join public.levels l on l.id = s.level_id
where l.slug = 'university' and s.slug = 'biology'
on conflict (subject_id, slug) do nothing;
insert into public.chapters (subject_id, slug, name, sort_order)
select s.id, 'genetics', 'Genetics', 4
from public.subjects s join public.levels l on l.id = s.level_id
where l.slug = 'university' and s.slug = 'biology'
on conflict (subject_id, slug) do nothing;
insert into public.chapters (subject_id, slug, name, sort_order)
select s.id, 'microeconomics', 'Microeconomics', 1
from public.subjects s join public.levels l on l.id = s.level_id
where l.slug = 'university' and s.slug = 'economics'
on conflict (subject_id, slug) do nothing;
insert into public.chapters (subject_id, slug, name, sort_order)
select s.id, 'macroeconomics', 'Macroeconomics', 2
from public.subjects s join public.levels l on l.id = s.level_id
where l.slug = 'university' and s.slug = 'economics'
on conflict (subject_id, slug) do nothing;
insert into public.chapters (subject_id, slug, name, sort_order)
select s.id, 'development-economics', 'Development Economics', 3
from public.subjects s join public.levels l on l.id = s.level_id
where l.slug = 'university' and s.slug = 'economics'
on conflict (subject_id, slug) do nothing;
insert into public.chapters (subject_id, slug, name, sort_order)
select s.id, 'econometrics', 'Econometrics', 4
from public.subjects s join public.levels l on l.id = s.level_id
where l.slug = 'university' and s.slug = 'economics'
on conflict (subject_id, slug) do nothing;
insert into public.chapters (subject_id, slug, name, sort_order)
select s.id, 'introduction-to-psychology', 'Introduction to Psychology', 1
from public.subjects s join public.levels l on l.id = s.level_id
where l.slug = 'university' and s.slug = 'psychology'
on conflict (subject_id, slug) do nothing;
insert into public.chapters (subject_id, slug, name, sort_order)
select s.id, 'cognitive-psychology', 'Cognitive Psychology', 2
from public.subjects s join public.levels l on l.id = s.level_id
where l.slug = 'university' and s.slug = 'psychology'
on conflict (subject_id, slug) do nothing;
insert into public.chapters (subject_id, slug, name, sort_order)
select s.id, 'social-psychology', 'Social Psychology', 3
from public.subjects s join public.levels l on l.id = s.level_id
where l.slug = 'university' and s.slug = 'psychology'
on conflict (subject_id, slug) do nothing;
insert into public.chapters (subject_id, slug, name, sort_order)
select s.id, 'abnormal-psychology', 'Abnormal Psychology', 4
from public.subjects s join public.levels l on l.id = s.level_id
where l.slug = 'university' and s.slug = 'psychology'
on conflict (subject_id, slug) do nothing;
insert into public.chapters (subject_id, slug, name, sort_order)
select s.id, 'foundations-of-education', 'Foundations of Education', 1
from public.subjects s join public.levels l on l.id = s.level_id
where l.slug = 'university' and s.slug = 'education'
on conflict (subject_id, slug) do nothing;
insert into public.chapters (subject_id, slug, name, sort_order)
select s.id, 'educational-psychology', 'Educational Psychology', 2
from public.subjects s join public.levels l on l.id = s.level_id
where l.slug = 'university' and s.slug = 'education'
on conflict (subject_id, slug) do nothing;
insert into public.chapters (subject_id, slug, name, sort_order)
select s.id, 'curriculum-development', 'Curriculum Development', 3
from public.subjects s join public.levels l on l.id = s.level_id
where l.slug = 'university' and s.slug = 'education'
on conflict (subject_id, slug) do nothing;
insert into public.chapters (subject_id, slug, name, sort_order)
select s.id, 'assessment', 'Assessment', 4
from public.subjects s join public.levels l on l.id = s.level_id
where l.slug = 'university' and s.slug = 'education'
on conflict (subject_id, slug) do nothing;
insert into public.chapters (subject_id, slug, name, sort_order)
select s.id, 'quranic-studies', 'Quranic Studies', 1
from public.subjects s join public.levels l on l.id = s.level_id
where l.slug = 'university' and s.slug = 'islamic-studies'
on conflict (subject_id, slug) do nothing;
insert into public.chapters (subject_id, slug, name, sort_order)
select s.id, 'hadith-studies', 'Hadith Studies', 2
from public.subjects s join public.levels l on l.id = s.level_id
where l.slug = 'university' and s.slug = 'islamic-studies'
on conflict (subject_id, slug) do nothing;
insert into public.chapters (subject_id, slug, name, sort_order)
select s.id, 'fiqh', 'Fiqh', 3
from public.subjects s join public.levels l on l.id = s.level_id
where l.slug = 'university' and s.slug = 'islamic-studies'
on conflict (subject_id, slug) do nothing;
insert into public.chapters (subject_id, slug, name, sort_order)
select s.id, 'islamic-history', 'Islamic History', 4
from public.subjects s join public.levels l on l.id = s.level_id
where l.slug = 'university' and s.slug = 'islamic-studies'
on conflict (subject_id, slug) do nothing;
insert into public.chapters (subject_id, slug, name, sort_order)
select s.id, 'cell-biology', 'Cell Biology', 1
from public.subjects s join public.levels l on l.id = s.level_id
where l.slug = 'competitive-exams' and s.slug = 'biology-mdcat'
on conflict (subject_id, slug) do nothing;
insert into public.chapters (subject_id, slug, name, sort_order)
select s.id, 'genetics', 'Genetics', 2
from public.subjects s join public.levels l on l.id = s.level_id
where l.slug = 'competitive-exams' and s.slug = 'biology-mdcat'
on conflict (subject_id, slug) do nothing;
insert into public.chapters (subject_id, slug, name, sort_order)
select s.id, 'human-physiology', 'Human Physiology', 3
from public.subjects s join public.levels l on l.id = s.level_id
where l.slug = 'competitive-exams' and s.slug = 'biology-mdcat'
on conflict (subject_id, slug) do nothing;
insert into public.chapters (subject_id, slug, name, sort_order)
select s.id, 'ecology-and-evolution', 'Ecology & Evolution', 4
from public.subjects s join public.levels l on l.id = s.level_id
where l.slug = 'competitive-exams' and s.slug = 'biology-mdcat'
on conflict (subject_id, slug) do nothing;
insert into public.chapters (subject_id, slug, name, sort_order)
select s.id, 'physical-chemistry', 'Physical Chemistry', 1
from public.subjects s join public.levels l on l.id = s.level_id
where l.slug = 'competitive-exams' and s.slug = 'chemistry-mdcat-ecat'
on conflict (subject_id, slug) do nothing;
insert into public.chapters (subject_id, slug, name, sort_order)
select s.id, 'organic-chemistry', 'Organic Chemistry', 2
from public.subjects s join public.levels l on l.id = s.level_id
where l.slug = 'competitive-exams' and s.slug = 'chemistry-mdcat-ecat'
on conflict (subject_id, slug) do nothing;
insert into public.chapters (subject_id, slug, name, sort_order)
select s.id, 'inorganic-chemistry', 'Inorganic Chemistry', 3
from public.subjects s join public.levels l on l.id = s.level_id
where l.slug = 'competitive-exams' and s.slug = 'chemistry-mdcat-ecat'
on conflict (subject_id, slug) do nothing;
insert into public.chapters (subject_id, slug, name, sort_order)
select s.id, 'mechanics', 'Mechanics', 1
from public.subjects s join public.levels l on l.id = s.level_id
where l.slug = 'competitive-exams' and s.slug = 'physics-mdcat-ecat'
on conflict (subject_id, slug) do nothing;
insert into public.chapters (subject_id, slug, name, sort_order)
select s.id, 'electricity-and-magnetism', 'Electricity & Magnetism', 2
from public.subjects s join public.levels l on l.id = s.level_id
where l.slug = 'competitive-exams' and s.slug = 'physics-mdcat-ecat'
on conflict (subject_id, slug) do nothing;
insert into public.chapters (subject_id, slug, name, sort_order)
select s.id, 'waves-and-optics', 'Waves & Optics', 3
from public.subjects s join public.levels l on l.id = s.level_id
where l.slug = 'competitive-exams' and s.slug = 'physics-mdcat-ecat'
on conflict (subject_id, slug) do nothing;
insert into public.chapters (subject_id, slug, name, sort_order)
select s.id, 'modern-physics', 'Modern Physics', 4
from public.subjects s join public.levels l on l.id = s.level_id
where l.slug = 'competitive-exams' and s.slug = 'physics-mdcat-ecat'
on conflict (subject_id, slug) do nothing;
insert into public.chapters (subject_id, slug, name, sort_order)
select s.id, 'algebra', 'Algebra', 1
from public.subjects s join public.levels l on l.id = s.level_id
where l.slug = 'competitive-exams' and s.slug = 'mathematics-ecat-nts'
on conflict (subject_id, slug) do nothing;
insert into public.chapters (subject_id, slug, name, sort_order)
select s.id, 'trigonometry', 'Trigonometry', 2
from public.subjects s join public.levels l on l.id = s.level_id
where l.slug = 'competitive-exams' and s.slug = 'mathematics-ecat-nts'
on conflict (subject_id, slug) do nothing;
insert into public.chapters (subject_id, slug, name, sort_order)
select s.id, 'calculus', 'Calculus', 3
from public.subjects s join public.levels l on l.id = s.level_id
where l.slug = 'competitive-exams' and s.slug = 'mathematics-ecat-nts'
on conflict (subject_id, slug) do nothing;
insert into public.chapters (subject_id, slug, name, sort_order)
select s.id, 'analytical-geometry', 'Analytical Geometry', 4
from public.subjects s join public.levels l on l.id = s.level_id
where l.slug = 'competitive-exams' and s.slug = 'mathematics-ecat-nts'
on conflict (subject_id, slug) do nothing;
insert into public.chapters (subject_id, slug, name, sort_order)
select s.id, 'vocabulary', 'Vocabulary', 1
from public.subjects s join public.levels l on l.id = s.level_id
where l.slug = 'competitive-exams' and s.slug = 'english-all-exams'
on conflict (subject_id, slug) do nothing;
insert into public.chapters (subject_id, slug, name, sort_order)
select s.id, 'grammar', 'Grammar', 2
from public.subjects s join public.levels l on l.id = s.level_id
where l.slug = 'competitive-exams' and s.slug = 'english-all-exams'
on conflict (subject_id, slug) do nothing;
insert into public.chapters (subject_id, slug, name, sort_order)
select s.id, 'comprehension', 'Comprehension', 3
from public.subjects s join public.levels l on l.id = s.level_id
where l.slug = 'competitive-exams' and s.slug = 'english-all-exams'
on conflict (subject_id, slug) do nothing;
insert into public.chapters (subject_id, slug, name, sort_order)
select s.id, 'sentence-correction', 'Sentence Correction', 4
from public.subjects s join public.levels l on l.id = s.level_id
where l.slug = 'competitive-exams' and s.slug = 'english-all-exams'
on conflict (subject_id, slug) do nothing;
insert into public.chapters (subject_id, slug, name, sort_order)
select s.id, 'pakistan-affairs', 'Pakistan Affairs', 1
from public.subjects s join public.levels l on l.id = s.level_id
where l.slug = 'competitive-exams' and s.slug = 'general-knowledge'
on conflict (subject_id, slug) do nothing;
insert into public.chapters (subject_id, slug, name, sort_order)
select s.id, 'current-affairs', 'Current Affairs', 2
from public.subjects s join public.levels l on l.id = s.level_id
where l.slug = 'competitive-exams' and s.slug = 'general-knowledge'
on conflict (subject_id, slug) do nothing;
insert into public.chapters (subject_id, slug, name, sort_order)
select s.id, 'world-geography', 'World Geography', 3
from public.subjects s join public.levels l on l.id = s.level_id
where l.slug = 'competitive-exams' and s.slug = 'general-knowledge'
on conflict (subject_id, slug) do nothing;
insert into public.chapters (subject_id, slug, name, sort_order)
select s.id, 'science-and-technology', 'Science & Technology', 4
from public.subjects s join public.levels l on l.id = s.level_id
where l.slug = 'competitive-exams' and s.slug = 'general-knowledge'
on conflict (subject_id, slug) do nothing;
insert into public.chapters (subject_id, slug, name, sort_order)
select s.id, 'history-of-pakistan', 'History of Pakistan', 1
from public.subjects s join public.levels l on l.id = s.level_id
where l.slug = 'competitive-exams' and s.slug = 'pakistan-studies'
on conflict (subject_id, slug) do nothing;
insert into public.chapters (subject_id, slug, name, sort_order)
select s.id, 'constitution', 'Constitution', 2
from public.subjects s join public.levels l on l.id = s.level_id
where l.slug = 'competitive-exams' and s.slug = 'pakistan-studies'
on conflict (subject_id, slug) do nothing;
insert into public.chapters (subject_id, slug, name, sort_order)
select s.id, 'geography-of-pakistan', 'Geography of Pakistan', 3
from public.subjects s join public.levels l on l.id = s.level_id
where l.slug = 'competitive-exams' and s.slug = 'pakistan-studies'
on conflict (subject_id, slug) do nothing;
insert into public.chapters (subject_id, slug, name, sort_order)
select s.id, 'economy', 'Economy', 4
from public.subjects s join public.levels l on l.id = s.level_id
where l.slug = 'competitive-exams' and s.slug = 'pakistan-studies'
on conflict (subject_id, slug) do nothing;
insert into public.chapters (subject_id, slug, name, sort_order)
select s.id, 'quran-and-hadith', 'Quran & Hadith', 1
from public.subjects s join public.levels l on l.id = s.level_id
where l.slug = 'competitive-exams' and s.slug = 'islamiat'
on conflict (subject_id, slug) do nothing;
insert into public.chapters (subject_id, slug, name, sort_order)
select s.id, 'seerat-un-nabi', 'Seerat-un-Nabi ﷺ', 2
from public.subjects s join public.levels l on l.id = s.level_id
where l.slug = 'competitive-exams' and s.slug = 'islamiat'
on conflict (subject_id, slug) do nothing;
insert into public.chapters (subject_id, slug, name, sort_order)
select s.id, 'islamic-history', 'Islamic History', 3
from public.subjects s join public.levels l on l.id = s.level_id
where l.slug = 'competitive-exams' and s.slug = 'islamiat'
on conflict (subject_id, slug) do nothing;
insert into public.chapters (subject_id, slug, name, sort_order)
select s.id, 'logical-reasoning', 'Logical Reasoning', 1
from public.subjects s join public.levels l on l.id = s.level_id
where l.slug = 'competitive-exams' and s.slug = 'analytical-reasoning'
on conflict (subject_id, slug) do nothing;
insert into public.chapters (subject_id, slug, name, sort_order)
select s.id, 'quantitative-reasoning', 'Quantitative Reasoning', 2
from public.subjects s join public.levels l on l.id = s.level_id
where l.slug = 'competitive-exams' and s.slug = 'analytical-reasoning'
on conflict (subject_id, slug) do nothing;
insert into public.chapters (subject_id, slug, name, sort_order)
select s.id, 'verbal-reasoning', 'Verbal Reasoning', 3
from public.subjects s join public.levels l on l.id = s.level_id
where l.slug = 'competitive-exams' and s.slug = 'analytical-reasoning'
on conflict (subject_id, slug) do nothing;
insert into public.chapters (subject_id, slug, name, sort_order)
select s.id, 'data-interpretation', 'Data Interpretation', 4
from public.subjects s join public.levels l on l.id = s.level_id
where l.slug = 'competitive-exams' and s.slug = 'analytical-reasoning'
on conflict (subject_id, slug) do nothing;
insert into public.chapters (subject_id, slug, name, sort_order)
select s.id, 'computer-fundamentals', 'Computer Fundamentals', 1
from public.subjects s join public.levels l on l.id = s.level_id
where l.slug = 'competitive-exams' and s.slug = 'computer-it'
on conflict (subject_id, slug) do nothing;
insert into public.chapters (subject_id, slug, name, sort_order)
select s.id, 'ms-office', 'MS Office', 2
from public.subjects s join public.levels l on l.id = s.level_id
where l.slug = 'competitive-exams' and s.slug = 'computer-it'
on conflict (subject_id, slug) do nothing;
insert into public.chapters (subject_id, slug, name, sort_order)
select s.id, 'internet-and-networking', 'Internet & Networking', 3
from public.subjects s join public.levels l on l.id = s.level_id
where l.slug = 'competitive-exams' and s.slug = 'computer-it'
on conflict (subject_id, slug) do nothing;

-- ---- Site settings -----------------------------------------------------------
insert into public.site_settings (key, value) values
  ('site_notice', '{"text": ""}'::jsonb),
  ('site_name',   '{"text": "Online MCQ Test"}'::jsonb)
on conflict (key) do nothing;

-- ---- Extension settings: everything starts EMPTY / OFF -----------------------
-- Honest defaults only. No AdSense id, premium off, no backup schedule and
-- email verification not required until the owner configures each one for
-- real (see SETUP.md). No fake students, questions, results or notifications
-- are seeded anywhere in this file. Roles are a CHECK constraint on
-- profiles (student/viewer/editor/super_admin), not reference rows, so
-- there is no permissions table to seed; the matrix lives in API.md.
insert into public.site_settings (key, value) values
  ('adsense_publisher_id',        '{"text": ""}'::jsonb),
  ('premium_enabled',             '{"enabled": false}'::jsonb),
  ('backup_schedule',             '{"enabled": false, "cron": "", "retention_days": 30}'::jsonb),
  ('email_verification_required', '{"enabled": false}'::jsonb)
on conflict (key) do nothing;
