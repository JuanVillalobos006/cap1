create or replace function public.prevent_past_event_start()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if new.starts_at <= pg_catalog.clock_timestamp() then
    raise exception using
      errcode = '23514',
      message = 'Event start time must be in the future.';
  end if;
  return new;
end;
$$;

create trigger events_starts_at_must_be_future
before insert or update of starts_at on public.events
for each row
execute function public.prevent_past_event_start();
