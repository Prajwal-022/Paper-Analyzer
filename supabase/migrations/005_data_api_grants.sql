-- BCS515B Study Coach — Explicit Data API Grants & Function Search Path Hardening
-- Required for Supabase projects with opt-in Data API privileges (revoked default grants).

-- 1. Publicly readable study materials (protected by RLS policies)
grant select on table public.pre_analyzed_papers to anon, authenticated;
grant select on table public.module_notes to anon, authenticated;
grant select on table public.youtube_videos to anon, authenticated;
grant select on table public.note_chunks to anon, authenticated;
grant select on table public.note_diagrams to anon, authenticated;

-- 2. User-owned tables (signed-in users only, enforced by auth.uid() RLS policies)
grant select, insert, update on table public.profiles to authenticated;
grant select, insert, update, delete on table public.pyq_papers to authenticated;
grant select, insert, update, delete on table public.pyq_questions to authenticated;
grant select, insert, update, delete on table public.pyq_analyses to authenticated;
grant select, insert, update on table public.daily_usage to authenticated;
grant select, insert, update, delete on table public.chat_sessions to authenticated;
grant select, insert, delete on table public.chat_messages to authenticated;
grant select, insert, update, delete on table public.study_tasks to authenticated;
grant select, insert, update, delete on table public.target_plans to authenticated;

-- 3. Service role full table access for server-side admin endpoints
grant select, insert, update, delete on all tables in schema public to service_role;

-- 4. Harden function search_path and explicit execute grants
alter function public.set_updated_at() set search_path = public;
alter function public.match_note_chunks(vector(768), integer, integer) set search_path = public;
grant execute on function public.match_note_chunks(vector(768), integer, integer) to anon, authenticated, service_role;
