begin;

create table if not exists public.poketabla_state (
  id integer primary key check (id = 1),
  state jsonb not null check (jsonb_typeof(state) = 'object'),
  revision uuid not null
);

alter table public.poketabla_state enable row level security;
revoke all on table public.poketabla_state from public, anon, authenticated;
grant select, insert, update on table public.poketabla_state to service_role;

commit;
