-- MaxLedger: Supabase schema (replaces Firestore).
-- Run once in Supabase > SQL Editor (or apply as a migration).

create table if not exists public.ledgers (
  user_id uuid primary key references auth.users (id) on delete cascade,
  data jsonb not null,
  version bigint not null default 1,
  updated_at timestamptz not null default now()
);

create table if not exists public.ledger_backups (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  data jsonb not null,
  kind text not null check (kind in ('manual', 'automatic')),
  source_id text,
  created_at timestamptz not null default now(),
  unique (user_id, source_id)
);

create index if not exists ledger_backups_user_created_idx
  on public.ledger_backups (user_id, created_at desc);

create table if not exists public.feedback (
  id uuid primary key default gen_random_uuid(),
  user_id uuid default auth.uid() references auth.users (id) on delete set null,
  email text not null,
  type text not null check (type in ('bug', 'idea', 'other')),
  message text not null check (char_length(message) between 10 and 2000),
  platform text not null check (char_length(platform) <= 20),
  created_at timestamptz not null default now()
);

alter table public.ledgers enable row level security;
alter table public.ledger_backups enable row level security;
alter table public.feedback enable row level security;

-- Ledger: each person reads and writes only their own row.
create policy "ledgers_select_own" on public.ledgers
  for select to authenticated using (user_id = (select auth.uid()));
create policy "ledgers_insert_own" on public.ledgers
  for insert to authenticated with check (user_id = (select auth.uid()));
create policy "ledgers_update_own" on public.ledgers
  for update to authenticated
  using (user_id = (select auth.uid()))
  with check (user_id = (select auth.uid()));
create policy "ledgers_delete_own" on public.ledgers
  for delete to authenticated using (user_id = (select auth.uid()));

-- Backups: read, add and delete your own. Snapshots are never edited.
create policy "backups_select_own" on public.ledger_backups
  for select to authenticated using (user_id = (select auth.uid()));
create policy "backups_insert_own" on public.ledger_backups
  for insert to authenticated with check (user_id = (select auth.uid()));
create policy "backups_delete_own" on public.ledger_backups
  for delete to authenticated using (user_id = (select auth.uid()));

-- Problem reports: the app can only ADD one. Read them in the Supabase dashboard.
create policy "feedback_insert_own" on public.feedback
  for insert to authenticated
  with check (user_id = (select auth.uid()));

-- "Delete account": removes the signed-in user; their rows go with them.
create or replace function public.delete_my_account()
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if auth.uid() is null then
    raise exception 'Not signed in';
  end if;
  delete from auth.users where id = auth.uid();
end;
$$;

revoke all on function public.delete_my_account() from public, anon;
grant execute on function public.delete_my_account() to authenticated;

-- Table permissions for signed-in users (row level security still limits rows).
grant usage on schema public to authenticated;
revoke all on public.ledgers, public.ledger_backups, public.feedback from anon;
revoke all on public.ledgers, public.ledger_backups, public.feedback from authenticated;
grant select, insert, update, delete on public.ledgers to authenticated;
grant select, insert, delete on public.ledger_backups to authenticated;
grant insert on public.feedback to authenticated;

create index if not exists feedback_user_id_idx on public.feedback (user_id);

-- Keep-alive: a tiny read the scheduled GitHub job calls so a free project is
-- not paused for inactivity. Returns only the server time.
create or replace function public.ping()
returns timestamptz
language sql
stable
security invoker
set search_path = ''
as $$ select now() $$;

revoke all on function public.ping() from public;
grant execute on function public.ping() to anon, authenticated;
