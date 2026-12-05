-- BCS515B Study Coach — Phase 4 Schema: Study Plan Tasks & Target Planner

-- 1. Day-by-day Study Tasks (generated & re-planned in code)
create table if not exists public.study_tasks (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  task_date date not null,
  module integer not null check (module between 1 and 5),
  topic text not null,
  task_type text not null check (task_type in ('study', 'practice', 'revision')),
  estimated_minutes integer not null default 45,
  notes_hint text,
  is_completed boolean not null default false,
  completed_at timestamptz,
  created_at timestamptz not null default now()
);

create index if not exists study_tasks_user_date_idx
  on public.study_tasks (user_id, task_date asc);

alter table public.study_tasks enable row level security;

create policy "Users can view own study tasks"
  on public.study_tasks for select
  using (auth.uid() = user_id);

create policy "Users can insert own study tasks"
  on public.study_tasks for insert
  with check (auth.uid() = user_id);

create policy "Users can update own study tasks"
  on public.study_tasks for update
  using (auth.uid() = user_id);

create policy "Users can delete own study tasks"
  on public.study_tasks for delete
  using (auth.uid() = user_id);

-- 2. Target Planner State (SGPA / CGPA subjects & earlier semesters)
create table if not exists public.target_plans (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null unique references auth.users(id) on delete cascade,
  subjects jsonb not null default '[]'::jsonb,
  earlier_semesters jsonb not null default '[]'::jsonb,
  target_mode text not null default 'sgpa' check (target_mode in ('sgpa', 'cgpa')),
  target_value numeric(4,2) not null default 8.5,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

alter table public.target_plans enable row level security;

create policy "Users can view own target plan"
  on public.target_plans for select
  using (auth.uid() = user_id);

create policy "Users can insert own target plan"
  on public.target_plans for insert
  with check (auth.uid() = user_id);

create policy "Users can update own target plan"
  on public.target_plans for update
  using (auth.uid() = user_id);

create policy "Users can delete own target plan"
  on public.target_plans for delete
  using (auth.uid() = user_id);

drop trigger if exists set_target_plans_updated_at on public.target_plans;
create trigger set_target_plans_updated_at
  before update on public.target_plans
  for each row execute function public.set_updated_at();
