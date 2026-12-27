-- Applied to Supabase project widuygqbkpyerqhgbvos on 2026-11-05 (migration liftless_feedback).
-- Help & feedback (build 5-24): messages sent from You → Help & feedback.
-- A signed-in user can only add a message, never read, change or delete one
-- (theirs or anyone's). Dan reads them in the Supabase dashboard (service role).

create table public.feedback (
  id bigint generated always as identity primary key,
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  email text,
  kind text not null check (kind in ('bug', 'idea', 'question')),
  body text not null check (char_length(btrim(body)) between 1 and 4000),
  build text check (char_length(build) <= 20),
  platform text check (char_length(platform) <= 40),
  status text not null default 'new' check (status in ('new', 'answered', 'done')),
  created_at timestamptz not null default now()
);

alter table public.feedback enable row level security;

create policy "own feedback: create" on public.feedback for insert to authenticated with check ((select auth.uid()) = user_id);

revoke all on public.feedback from anon;
revoke select, update, delete, truncate, references, trigger on public.feedback from authenticated;
