-- BCS515B Study Coach — Initial Schema (Phase 1 + foundational tables)
-- Run this in the Supabase SQL Editor for your project.

create extension if not exists vector;
create extension if not exists pgcrypto;

-- 1. User Profiles
create table if not exists public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  email text,
  display_name text,
  avatar_url text,
  exam_date date,
  cie_marks integer check (cie_marks is null or (cie_marks >= 0 and cie_marks <= 50)),
  goal text,
  confidence jsonb default '{"1":3,"2":3,"3":3,"4":3,"5":3}'::jsonb,
  hardest_topics text[] default '{}',
  study_hours_per_day numeric(4,2),
  preferred_time text,
  learning_style text,
  attempt_type text,
  biggest_worry text,
  onboarding_completed boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

alter table public.profiles enable row level security;

create policy "Users can view own profile"
  on public.profiles for select
  using (auth.uid() = id);

create policy "Users can insert own profile"
  on public.profiles for insert
  with check (auth.uid() = id);

create policy "Users can update own profile"
  on public.profiles for update
  using (auth.uid() = id);

-- 2. Uploaded PYQ Papers
create table if not exists public.pyq_papers (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  file_name text not null,
  file_size bigint not null,
  file_hash text not null,
  storage_path text not null,
  status text not null default 'queued'
    check (status in ('queued', 'extracting', 'ready_for_review', 'confirmed', 'failed', 'quota_paused', 'excluded')),
  error_message text,
  course_code text,
  exam_session text,
  paper_type text check (paper_type is null or paper_type in ('SEE', 'make-up', 'model', 'other')),
  is_scanned boolean not null default false,
  is_bcs515b boolean not null default true,
  validation_warnings jsonb not null default '[]'::jsonb,
  raw_extraction jsonb,
  page_count integer not null default 0,
  confirmed_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create unique index if not exists pyq_papers_user_hash_uidx
  on public.pyq_papers (user_id, file_hash);

create index if not exists pyq_papers_user_created_idx
  on public.pyq_papers (user_id, created_at desc);

alter table public.pyq_papers enable row level security;

create policy "Users can view own papers"
  on public.pyq_papers for select
  using (auth.uid() = user_id);

create policy "Users can insert own papers"
  on public.pyq_papers for insert
  with check (auth.uid() = user_id);

create policy "Users can update own papers"
  on public.pyq_papers for update
  using (auth.uid() = user_id);

create policy "Users can delete own papers"
  on public.pyq_papers for delete
  using (auth.uid() = user_id);

-- 3. Extracted & Verified PYQ Questions
create table if not exists public.pyq_questions (
  id uuid primary key default gen_random_uuid(),
  paper_id uuid not null references public.pyq_papers(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  q_no integer not null,
  sub_part text,
  text_verbatim text not null,
  marks integer not null default 0,
  module integer not null check (module between 1 and 5),
  ai_classified boolean not null default false,
  level text,
  co text,
  page integer default 1,
  has_figure boolean not null default false,
  text_match_score numeric(4,3),
  is_flagged boolean not null default false,
  flag_reason text,
  is_verified boolean not null default false,
  embedding vector(768),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists pyq_questions_paper_idx
  on public.pyq_questions (paper_id, q_no, sub_part);

create index if not exists pyq_questions_user_module_idx
  on public.pyq_questions (user_id, module);

alter table public.pyq_questions enable row level security;

create policy "Users can view own questions"
  on public.pyq_questions for select
  using (auth.uid() = user_id);

create policy "Users can insert own questions"
  on public.pyq_questions for insert
  with check (auth.uid() = user_id);

create policy "Users can update own questions"
  on public.pyq_questions for update
  using (auth.uid() = user_id);

create policy "Users can delete own questions"
  on public.pyq_questions for delete
  using (auth.uid() = user_id);

-- 4. PYQ Analyses (Batches & Ranked Results)
create table if not exists public.pyq_analyses (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  title text,
  paper_ids uuid[] not null default '{}',
  selected_modules integer[] not null default '{1,2,3,4,5}',
  status text not null default 'draft'
    check (status in ('draft', 'queued', 'extracting', 'review', 'grouping', 'completed', 'quota_paused', 'failed')),
  exam_paper_count integer not null default 0,
  model_paper_count integer not null default 0,
  dedup_notices jsonb not null default '[]'::jsonb,
  results jsonb,
  error_message text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists pyq_analyses_user_created_idx
  on public.pyq_analyses (user_id, created_at desc);

alter table public.pyq_analyses enable row level security;

create policy "Users can view own analyses"
  on public.pyq_analyses for select
  using (auth.uid() = user_id);

create policy "Users can insert own analyses"
  on public.pyq_analyses for insert
  with check (auth.uid() = user_id);

create policy "Users can update own analyses"
  on public.pyq_analyses for update
  using (auth.uid() = user_id);

create policy "Users can delete own analyses"
  on public.pyq_analyses for delete
  using (auth.uid() = user_id);

-- 5. Daily Usage Quotas (protects shared Gemini/Groq free-tier limits)
create table if not exists public.daily_usage (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  usage_date date not null default current_date,
  papers_extracted integer not null default 0,
  analyses_run integer not null default 0,
  chat_messages integer not null default 0,
  unique (user_id, usage_date)
);

alter table public.daily_usage enable row level security;

create policy "Users can view own usage"
  on public.daily_usage for select
  using (auth.uid() = user_id);

create policy "Users can insert own usage"
  on public.daily_usage for insert
  with check (auth.uid() = user_id);

create policy "Users can update own usage"
  on public.daily_usage for update
  using (auth.uid() = user_id);

-- 6. Storage Bucket for Uploaded Question Paper PDFs
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('pyq-pdfs', 'pyq-pdfs', false, 20971520, array['application/pdf'])
on conflict (id) do update
  set file_size_limit = 20971520,
      allowed_mime_types = array['application/pdf'];

create policy "Users can upload own PYQ PDFs"
  on storage.objects for insert
  with check (
    bucket_id = 'pyq-pdfs'
    and auth.uid()::text = (storage.foldername(name))[1]
  );

create policy "Users can view own PYQ PDFs"
  on storage.objects for select
  using (
    bucket_id = 'pyq-pdfs'
    and auth.uid()::text = (storage.foldername(name))[1]
  );

create policy "Users can update own PYQ PDFs"
  on storage.objects for update
  using (
    bucket_id = 'pyq-pdfs'
    and auth.uid()::text = (storage.foldername(name))[1]
  );

create policy "Users can delete own PYQ PDFs"
  on storage.objects for delete
  using (
    bucket_id = 'pyq-pdfs'
    and auth.uid()::text = (storage.foldername(name))[1]
  );

-- Updated_at trigger helper
create or replace function public.set_updated_at()
returns trigger as $$
begin
  new.updated_at = now();
  return new;
end;
$$ language plpgsql;

drop trigger if exists set_profiles_updated_at on public.profiles;
create trigger set_profiles_updated_at
  before update on public.profiles
  for each row execute function public.set_updated_at();

drop trigger if exists set_pyq_papers_updated_at on public.pyq_papers;
create trigger set_pyq_papers_updated_at
  before update on public.pyq_papers
  for each row execute function public.set_updated_at();

drop trigger if exists set_pyq_questions_updated_at on public.pyq_questions;
create trigger set_pyq_questions_updated_at
  before update on public.pyq_questions
  for each row execute function public.set_updated_at();

drop trigger if exists set_pyq_analyses_updated_at on public.pyq_analyses;
create trigger set_pyq_analyses_updated_at
  before update on public.pyq_analyses
  for each row execute function public.set_updated_at();
