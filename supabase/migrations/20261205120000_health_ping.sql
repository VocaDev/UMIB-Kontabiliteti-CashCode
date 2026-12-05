-- Kontix #250: the uptime check (/api/health) needs one call that an anonymous caller may make
-- and that proves Postgres answers. The tables are closed to anon (Row Level Security and no
-- grants), so reading one of them would always fail. This function reads nothing and returns 1.
create function public.health_ping()
returns integer
language sql
stable
set search_path = ''
as $$
  select 1;
$$;

comment on function public.health_ping() is
  'Returns 1. The uptime check calls it as anon through the API; it reads no data.';

revoke all on function public.health_ping() from public;
grant execute on function public.health_ping() to anon, authenticated;
