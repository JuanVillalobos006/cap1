alter table public.events
  add column is_public boolean not null default true,
  add column address text
    check (address is null or char_length(btrim(address)) between 1 and 300);

grant insert (is_public, address) on public.events to authenticated;
grant update (is_public, address) on public.events to authenticated;
