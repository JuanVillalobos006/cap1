alter table public.events
  drop constraint events_description_check,
  alter column description set default '',
  add constraint events_description_check check (char_length(btrim(description)) <= 2000);
