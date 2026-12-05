-- BCS515B Study Coach — Phase 3 Schema: Ask AI (Note Chunks, Approved Diagrams, Chat History)

-- 1. Allow PNG/JPEG images in study-materials bucket alongside PDFs (for cropped note figures)
update storage.buckets
set allowed_mime_types = array['application/pdf', 'image/png', 'image/jpeg', 'image/webp']
where id = 'study-materials';

-- 2. Note Chunks (split by heading, with module, topic, page, and 768-dim embedding)
create table if not exists public.note_chunks (
  id uuid primary key default gen_random_uuid(),
  note_id uuid not null references public.module_notes(id) on delete cascade,
  module integer not null check (module between 1 and 5),
  topic text not null,
  heading text not null,
  page integer not null default 1,
  content text not null,
  embedding vector(768),
  created_at timestamptz not null default now()
);

create index if not exists note_chunks_note_idx
  on public.note_chunks (note_id, page);

create index if not exists note_chunks_module_idx
  on public.note_chunks (module);

create index if not exists note_chunks_embedding_hnsw_idx
  on public.note_chunks using hnsw (embedding vector_cosine_ops);

alter table public.note_chunks enable row level security;

create policy "Anyone can read indexed note chunks"
  on public.note_chunks for select
  using (true);

-- Vector similarity search RPC returning top N chunks
create or replace function public.match_note_chunks(
  query_embedding vector(768),
  match_count integer default 4,
  filter_module integer default null
)
returns table (
  id uuid,
  note_id uuid,
  module integer,
  topic text,
  heading text,
  page integer,
  content text,
  similarity float
)
language sql
stable
as $$
  select
    nc.id,
    nc.note_id,
    nc.module,
    nc.topic,
    nc.heading,
    nc.page,
    nc.content,
    1 - (nc.embedding <=> query_embedding) as similarity
  from public.note_chunks nc
  where nc.embedding is not null
    and (filter_module is null or nc.module = filter_module)
  order by nc.embedding <=> query_embedding
  limit match_count;
$$;

-- 3. Note Diagrams (admin-cropped, captioned, and approved figures ONLY)
create table if not exists public.note_diagrams (
  id uuid primary key default gen_random_uuid(),
  note_id uuid references public.module_notes(id) on delete cascade,
  module integer not null check (module between 1 and 5),
  topic text not null,
  page integer not null default 1,
  caption text not null,
  image_storage_path text not null,
  is_approved boolean not null default false,
  created_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now()
);

create index if not exists note_diagrams_approved_idx
  on public.note_diagrams (is_approved, module, page);

alter table public.note_diagrams enable row level security;

create policy "Students can view approved diagrams only"
  on public.note_diagrams for select
  using (is_approved = true);

-- 4. Ask AI Chat Sessions & Messages (per-user RLS)
create table if not exists public.chat_sessions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  title text not null default 'New chat',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists chat_sessions_user_updated_idx
  on public.chat_sessions (user_id, updated_at desc);

alter table public.chat_sessions enable row level security;

create policy "Users can view own chat sessions"
  on public.chat_sessions for select
  using (auth.uid() = user_id);

create policy "Users can insert own chat sessions"
  on public.chat_sessions for insert
  with check (auth.uid() = user_id);

create policy "Users can update own chat sessions"
  on public.chat_sessions for update
  using (auth.uid() = user_id);

create policy "Users can delete own chat sessions"
  on public.chat_sessions for delete
  using (auth.uid() = user_id);

create table if not exists public.chat_messages (
  id uuid primary key default gen_random_uuid(),
  session_id uuid not null references public.chat_sessions(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  role text not null check (role in ('user', 'assistant')),
  content text not null,
  mode text check (mode is null or mode in ('simple', 'exam')),
  marks integer,
  citations jsonb not null default '[]'::jsonb,
  diagrams jsonb not null default '[]'::jsonb,
  used_backup boolean not null default false,
  model_label text,
  created_at timestamptz not null default now()
);

create index if not exists chat_messages_session_created_idx
  on public.chat_messages (session_id, created_at asc);

alter table public.chat_messages enable row level security;

create policy "Users can view own chat messages"
  on public.chat_messages for select
  using (auth.uid() = user_id);

create policy "Users can insert own chat messages"
  on public.chat_messages for insert
  with check (auth.uid() = user_id);

create policy "Users can delete own chat messages"
  on public.chat_messages for delete
  using (auth.uid() = user_id);

drop trigger if exists set_chat_sessions_updated_at on public.chat_sessions;
create trigger set_chat_sessions_updated_at
  before update on public.chat_sessions
  for each row execute function public.set_updated_at();
