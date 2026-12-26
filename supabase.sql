create table if not exists public.raswanti_app_state (
  key text primary key,
  value jsonb not null,
  updated_at timestamptz not null default now()
);

alter table public.raswanti_app_state enable row level security;

drop policy if exists "Shared Raswanti read" on public.raswanti_app_state;
create policy "Shared Raswanti read"
on public.raswanti_app_state
for select
to anon, authenticated
using (true);

drop policy if exists "Shared Raswanti write" on public.raswanti_app_state;
create policy "Shared Raswanti write"
on public.raswanti_app_state
for all
to anon, authenticated
using (true)
with check (true);

grant select, insert, update, delete on public.raswanti_app_state to anon, authenticated;

do $$
begin
  if not exists (
    select 1
    from pg_publication_tables
    where pubname = 'supabase_realtime'
      and schemaname = 'public'
      and tablename = 'raswanti_app_state'
  ) then
    alter publication supabase_realtime add table public.raswanti_app_state;
  end;
end $$;
