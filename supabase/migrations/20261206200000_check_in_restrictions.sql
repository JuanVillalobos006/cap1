alter table public.events
  add column invite_only boolean not null default false,
  add column capacity integer check (capacity > 0),
  add column check_in_ends_at timestamptz,
  add column check_in_enabled boolean not null default true;

grant insert (invite_only, capacity, check_in_ends_at, check_in_enabled) on public.events to authenticated;
grant update (invite_only, capacity, check_in_ends_at, check_in_enabled) on public.events to authenticated;

create table public.event_invitations (
  id uuid primary key default gen_random_uuid(),
  event_id uuid not null references public.events(id) on delete cascade,
  email text not null check (
    email = lower(btrim(email))
    and char_length(email) between 3 and 254
    and email ~ '^[^[:space:]@]+@[^[:space:]@]+\.[^[:space:]@]+$'
  ),
  sent_at timestamptz,
  created_at timestamptz not null default now(),
  unique (event_id, email)
);

alter table public.event_invitations enable row level security;
revoke all on public.event_invitations from public, anon, authenticated;
grant select, delete on public.event_invitations to authenticated;
grant insert (event_id, email) on public.event_invitations to authenticated;
grant select, update (sent_at) on public.event_invitations to service_role;

create policy "Owners view invitations"
  on public.event_invitations for select to authenticated
  using (exists (
    select 1 from public.events
    where events.id = event_invitations.event_id
      and events.created_by = (select auth.uid())
  ));

create policy "Owners add invitations"
  on public.event_invitations for insert to authenticated
  with check (exists (
    select 1 from public.events
    where events.id = event_invitations.event_id
      and events.created_by = (select auth.uid())
  ));

create policy "Owners remove invitations"
  on public.event_invitations for delete to authenticated
  using (exists (
    select 1 from public.events
    where events.id = event_invitations.event_id
      and events.created_by = (select auth.uid())
  ));

create table public.invitation_email_attempts (
  owner_id uuid not null references auth.users(id) on delete cascade,
  attempted_at timestamptz not null default now()
);
create index invitation_email_attempts_owner_time on public.invitation_email_attempts (owner_id, attempted_at);
alter table public.invitation_email_attempts enable row level security;
revoke all on public.invitation_email_attempts from public, anon, authenticated;

create function public.claim_invitation_email(invitation_id uuid)
returns table (recipient text, event_id uuid, event_title text)
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_owner_id uuid := auth.uid();
begin
  if v_owner_id is null then
    raise exception using errcode = '42501', message = 'Sign in to send invitations.';
  end if;
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(v_owner_id::text, 0));
  delete from public.invitation_email_attempts a
    where a.owner_id = v_owner_id and a.attempted_at < now() - interval '1 hour';
  if (select count(*) from public.invitation_email_attempts a where a.owner_id = v_owner_id) >= 20 then
    raise exception using errcode = 'P0001', message = 'Invitation email limit reached. Try again in an hour.';
  end if;
  return query
    select i.email, e.id, e.title
    from public.event_invitations i join public.events e on e.id = i.event_id
    where i.id = invitation_id and e.created_by = v_owner_id and i.sent_at is null;
  if not found then
    raise exception using errcode = 'P0001', message = 'Invitation not found, already sent, or not owned by you.';
  end if;
  insert into public.invitation_email_attempts (owner_id) values (v_owner_id);
end;
$$;
revoke all on function public.claim_invitation_email(uuid) from public, anon;
grant execute on function public.claim_invitation_email(uuid) to authenticated;

create function public.enforce_check_in_restrictions()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  event_row public.events%rowtype;
begin
  if auth.uid() is null or new.user_id is distinct from auth.uid() then
    raise exception using errcode = '42501', message = 'You can only check in yourself.';
  end if;
  select * into event_row from public.events
    where id = new.event_id for update;
  if not found then
    raise exception using errcode = '23503', message = 'Event not found.';
  end if;

  if exists (select 1 from public.attendance where event_id = new.event_id and user_id = new.user_id) then
    raise exception using errcode = '23505', message = 'You are already checked in to this event.';
  end if;
  if not event_row.check_in_enabled then
    raise exception using errcode = 'P0001', message = 'Check-in is closed for this event.';
  end if;
  if event_row.check_in_ends_at is not null and pg_catalog.clock_timestamp() >= event_row.check_in_ends_at then
    raise exception using errcode = 'P0001', message = 'The check-in deadline has passed.';
  end if;
  if event_row.invite_only and not exists (
    select 1
    from auth.users u
    join public.event_invitations i on i.event_id = new.event_id and i.email = lower(btrim(u.email))
    where u.id = new.user_id and u.email_confirmed_at is not null
  ) then
    raise exception using errcode = 'P0001', message = 'A verified, invited email address is required to check in.';
  end if;
  if event_row.capacity is not null and (
    select count(*) from public.attendance where event_id = new.event_id
  ) >= event_row.capacity then
    raise exception using errcode = 'P0001', message = 'This event has reached its check-in capacity.';
  end if;
  return new;
end;
$$;

revoke all on function public.enforce_check_in_restrictions() from public, anon, authenticated;

create trigger attendance_check_in_restrictions
before insert on public.attendance
for each row execute function public.enforce_check_in_restrictions();
