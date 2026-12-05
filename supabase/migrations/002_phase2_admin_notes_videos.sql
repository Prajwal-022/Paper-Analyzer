-- BCS515B Study Coach — Phase 2 Schema: Pre-analyzed Papers, Notes & Videos

-- 1. Published Pre-analyzed Papers (Pipeline-generated or Admin-uploaded PDF)
create table if not exists public.pre_analyzed_papers (
  id uuid primary key default gen_random_uuid(),
  title text not null,
  description text,
  source_type text not null check (source_type in ('pipeline', 'admin_pdf')),
  source_label text,
  selected_modules integer[] not null default '{1,2,3,4,5}',
  exam_paper_count integer not null default 0,
  model_paper_count integer not null default 0,
  paper_ids uuid[] not null default '{}',
  dedup_notices jsonb not null default '[]'::jsonb,
  results jsonb,
  pdf_storage_path text,
  pdf_file_name text,
  pdf_file_size bigint,
  is_published boolean not null default false,
  published_by uuid references auth.users(id) on delete set null,
  published_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists pre_analyzed_papers_published_idx
  on public.pre_analyzed_papers (is_published, published_at desc);

alter table public.pre_analyzed_papers enable row level security;

create policy "Anyone can view published pre-analyzed papers"
  on public.pre_analyzed_papers for select
  using (is_published = true);

-- 2. Module Notes PDFs (with required source and credit)
create table if not exists public.module_notes (
  id uuid primary key default gen_random_uuid(),
  module integer not null check (module between 1 and 5),
  topic text,
  title text not null,
  source text not null,
  credit text not null,
  storage_path text not null,
  file_name text not null,
  file_size bigint not null,
  page_count integer not null default 0,
  uploaded_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists module_notes_module_idx
  on public.module_notes (module, created_at desc);

alter table public.module_notes enable row level security;

create policy "Anyone can view module notes"
  on public.module_notes for select
  using (true);

-- 3. Curated YouTube Videos (Admin-added only; never AI-generated)
create table if not exists public.youtube_videos (
  id uuid primary key default gen_random_uuid(),
  module integer not null check (module between 1 and 5),
  topic text not null,
  title text not null,
  youtube_url text not null,
  youtube_video_id text not null,
  channel_name text,
  duration_label text,
  repeated_question_text text,
  repeated_question_group_id text,
  added_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now()
);

create index if not exists youtube_videos_module_idx
  on public.youtube_videos (module, created_at desc);

alter table public.youtube_videos enable row level security;

create policy "Anyone can view youtube videos"
  on public.youtube_videos for select
  using (true);

-- 4. Shared Study Materials Bucket (Notes PDFs + Admin-uploaded Analysis PDFs)
-- Public read for published materials; writes happen only via server-verified admin signed upload URLs.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('study-materials', 'study-materials', true, 26214400, array['application/pdf'])
on conflict (id) do update
  set public = true,
      file_size_limit = 26214400,
      allowed_mime_types = array['application/pdf'];

create policy "Public read access for study materials"
  on storage.objects for select
  using (bucket_id = 'study-materials');

-- Updated_at triggers
drop trigger if exists set_pre_analyzed_papers_updated_at on public.pre_analyzed_papers;
create trigger set_pre_analyzed_papers_updated_at
  before update on public.pre_analyzed_papers
  for each row execute function public.set_updated_at();

drop trigger if exists set_module_notes_updated_at on public.module_notes;
create trigger set_module_notes_updated_at
  before update on public.module_notes
  for each row execute function public.set_updated_at();
