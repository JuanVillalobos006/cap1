create table public.events (
  id uuid primary key default gen_random_uuid(),
  title text not null check (char_length(btrim(title)) between 1 and 120),
  description text not null check (char_length(btrim(description)) between 1 and 2000),
  starts_at timestamptz not null
);

create table public.attendance (
  id uuid primary key default gen_random_uuid(),
  event_id uuid not null references public.events(id) on delete cascade,
  member_id text not null check (member_id ~ '^[a-z0-9_-]{1,50}$'),
  display_name text not null check (char_length(btrim(display_name)) between 1 and 100),
  checked_in_at timestamptz not null default now(),
  constraint attendance_event_member_unique unique (event_id, member_id)
);

create index attendance_member_id_checked_in_at_idx
  on public.attendance (member_id, checked_in_at desc);

alter table public.events enable row level security;
alter table public.attendance enable row level security;

revoke all on public.events, public.attendance from public, anon, authenticated;
grant select on public.events, public.attendance to anon, authenticated;
grant insert (title, description, starts_at) on public.events to anon, authenticated;
grant insert (event_id, member_id, display_name) on public.attendance to anon, authenticated;

create policy "Anyone can view events"
  on public.events for select to anon, authenticated using (true);
create policy "Anyone can create events"
  on public.events for insert to anon, authenticated with check (true);
create policy "Anyone can view attendance"
  on public.attendance for select to anon, authenticated using (true);
create policy "Anyone can check in"
  on public.attendance for insert to anon, authenticated with check (true);
