alter table public.events
  add column created_by uuid references auth.users(id) on delete set null;

alter table public.attendance
  add column user_id uuid references auth.users(id) on delete cascade,
  alter column member_id drop not null;

create unique index attendance_event_user_unique
  on public.attendance (event_id, user_id)
  where user_id is not null;

create index attendance_user_id_checked_in_at_idx
  on public.attendance (user_id, checked_in_at desc)
  where user_id is not null;

drop policy "Anyone can view events" on public.events;
drop policy "Anyone can create events" on public.events;
drop policy "Anyone can view attendance" on public.attendance;
drop policy "Anyone can check in" on public.attendance;

revoke all on public.events, public.attendance from public, anon, authenticated;

grant select on public.events to anon, authenticated;
grant insert (title, description, starts_at, created_by) on public.events to authenticated;
grant update (title, description, starts_at) on public.events to authenticated;
grant delete on public.events to authenticated;

grant select on public.attendance to authenticated;
grant insert (event_id, user_id, display_name) on public.attendance to authenticated;

create policy "Anyone can view events"
  on public.events for select to anon, authenticated using (true);

create policy "Signed-in users create owned events"
  on public.events for insert to authenticated
  with check (created_by = (select auth.uid()));

create policy "Owners update their events"
  on public.events for update to authenticated
  using (created_by = (select auth.uid()))
  with check (created_by = (select auth.uid()));

create policy "Owners delete their events"
  on public.events for delete to authenticated
  using (created_by = (select auth.uid()));

create policy "Attendees and event owners view attendance"
  on public.attendance for select to authenticated
  using (
    user_id = (select auth.uid())
    or exists (
      select 1
      from public.events
      where events.id = attendance.event_id
        and events.created_by = (select auth.uid())
    )
  );

create policy "Signed-in users check themselves in"
  on public.attendance for insert to authenticated
  with check (
    user_id = (select auth.uid())
    and exists (
      select 1
      from public.events
      where events.id = attendance.event_id
    )
  );
