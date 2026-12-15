-- Kontix restore drill (#232). The template of scripts/restore_backup.py, which fills in the company and the
-- data. Run the written file with psql -v ON_ERROR_STOP=1 as the migration owner, on a database with all
-- migrations and without this company. One transaction: a failed check stops it and nothing is saved.
set client_encoding = 'UTF8';
begin;

-- Only a local database: "docker exec ... psql" connects through the local socket, which has no server address.
-- The live database is always reached over the network, so the file stops here before it changes anything.
do $local$
begin
  if inet_server_addr() is not null then
    raise exception 'This restore runs only on a local database, through docker exec (notes/architecture.md, "Restore").';
  end if;
end
$local$;

-- {{company}}

create temp table kx_rows (tbl text primary key, rows jsonb not null) on commit drop;
create temp table kx_chain (seq bigint primary key, entry_no text, prev_hash text, hash text) on commit drop;
create temp table kx_vat (kind text not null, old_id uuid not null, code text not null, valid_from date) on commit drop;
create temp table kx_tb (code text primary key, debit numeric(18,2) not null, credit numeric(18,2) not null) on commit drop;
create temp table kx_report (n serial, step text, result text) on commit drop;

-- {{data}}

-- The restored tables, and the column that says which company a row belongs to.
create temp view kx_tables as
  select to_regclass(format('public.%I', tbl)) as rel, case when tbl = 'companies' then 'id' else 'company_id' end as owner_col
  from kx_rows;

-- 1. The rows, with their own ids. Triggers and foreign key checks are off while they go in (as pg_restore
--    does): posted entries, sealed months and append-only tables can't be inserted otherwise.
set local session_replication_role = replica;

do $load$
declare
  v_company uuid := current_setting('kx.company')::uuid; v_table text; v_rows jsonb;
  v_rel regclass; v_missing text; v_cols text; v_vals text; v_n bigint; v_total bigint := 0;
begin
  if exists (select 1 from public.companies where id = v_company) then
    raise exception 'Company % is already in this database. Restore into a database without it (for example after npx supabase db reset --no-seed).', v_company;
  end if;
  for v_table, v_rows in select tbl, rows from kx_rows order by tbl <> 'companies', tbl loop
    v_rel := to_regclass(format('public.%I', v_table));
    if v_rel is null then
      raise exception 'The backup has a table % that this database doesn''t have: run the migrations first', v_table;
    end if;
    continue when jsonb_array_length(v_rows) = 0;
    select string_agg(k, ', ' order by k) into v_missing
    from jsonb_object_keys(v_rows -> 0) k
    where not exists (select 1 from pg_attribute a where a.attrelid = v_rel and a.attname = k
                      and a.attnum > 0 and not a.attisdropped and a.attgenerated = '');
    if v_missing is not null then
      raise exception 'The backup has columns of % that this database doesn''t have: %', v_table, v_missing;
    end if;
    -- Each value is the text the backup wrote; the cast gives it the column's type back (numeric(18,2), jsonb, ...).
    select string_agg(format('%I', a.attname), ', ' order by a.attnum),
           string_agg(format('(r ->> %L)::%s', a.attname, format_type(a.atttypid, a.atttypmod)), ', ' order by a.attnum)
      into v_cols, v_vals
    from pg_attribute a
    where a.attrelid = v_rel and a.attnum > 0 and not a.attisdropped and (v_rows -> 0) ? a.attname;
    execute format('insert into %s (%s) overriding system value select %s from jsonb_array_elements($1) r',
                   v_rel, v_cols, v_vals) using v_rows;
    get diagnostics v_n = row_count;
    v_total := v_total + v_n;
  end loop;
  insert into kx_report (step, result)
  values ('rows', v_total || ' rows in ' || (select count(*) from kx_rows) || ' tables, with their own ids');
end
$load$;

-- 2. VAT ids: the old database's ids become this database's ids for the same code (and valid_from).
create temp table kx_vat_map on commit drop as
  select m.old_id, n.id as new_id from kx_vat m join public.vat_codes n on n.code = m.code where m.kind = 'vat_codes'
  union all
  select m.old_id, n.id from kx_vat m join public.vat_rates n on n.code = m.code and n.valid_from = m.valid_from
  where m.kind = 'vat_rates';

do $vat$
declare
  v_company uuid := current_setting('kx.company')::uuid; c record; v_bad text; v_n bigint;
  v_total bigint := 0;
begin
  for c in
    select t.rel, t.owner_col, a.attname as col
    from kx_tables t
    join pg_constraint con on con.conrelid = t.rel and con.contype = 'f' and cardinality(con.conkey) = 1
      and con.confrelid in ('public.vat_codes'::regclass, 'public.vat_rates'::regclass)
    join pg_attribute a on a.attrelid = con.conrelid and a.attnum = con.conkey[1]
  loop
    execute format('select string_agg(distinct t.%1$I::text, '', '') from %2$s t where t.%3$I = $1 and t.%1$I is not null
                    and not exists (select 1 from kx_vat_map m where m.old_id = t.%1$I)', c.col, c.rel, c.owner_col)
      into v_bad using v_company;
    if v_bad is not null then
      raise exception 'VAT id % in %.% has no code in this database', v_bad, c.rel, c.col;
    end if;
    execute format('update %2$s t set %1$I = m.new_id from kx_vat_map m where t.%3$I = $1 and t.%1$I = m.old_id',
                   c.col, c.rel, c.owner_col) using v_company;
    get diagnostics v_n = row_count;
    v_total := v_total + v_n;
  end loop;
  insert into kx_report (step, result) values ('VAT ids', v_total || ' values mapped to this database by code');
end
$vat$;

-- Identity and serial columns (audit_log.id) go on after the restored numbers.
do $seq$
declare
  c record;
begin
  for c in
    select t.rel, a.attname as col, pg_get_serial_sequence(t.rel::text, a.attname) as seq
    from kx_tables t join pg_attribute a on a.attrelid = t.rel and a.attnum > 0 and not a.attisdropped
    where pg_get_serial_sequence(t.rel::text, a.attname) is not null
  loop
    execute format('select setval(%L, greatest((select coalesce(max(%I), 0) from %s), (select last_value from %s)))',
                   c.seq, c.col, c.rel, c.seq);
  end loop;
end
$seq$;

set local session_replication_role = origin;

-- 3. Users the rows name that this database doesn't have get a placeholder login, so the links hold.
create temp table kx_users (id uuid not null) on commit drop;

do $users$
declare
  v_company uuid := current_setting('kx.company')::uuid; c record; v_n bigint;
begin
  for c in
    select t.rel, t.owner_col, a.attname as col
    from kx_tables t
    join pg_constraint con on con.conrelid = t.rel and con.contype = 'f' and cardinality(con.conkey) = 1
      and con.confrelid = 'auth.users'::regclass
    join pg_attribute a on a.attrelid = con.conrelid and a.attnum = con.conkey[1]
  loop
    execute format('insert into kx_users select t.%1$I from %2$s t where t.%3$I = $1 and t.%1$I is not null',
                   c.col, c.rel, c.owner_col) using v_company;
  end loop;
  insert into auth.users (id, email)
  select u.id, 'restored-' || u.id || '@kontix.invalid' from (select distinct id from kx_users) u
  where not exists (select 1 from auth.users a where a.id = u.id);
  get diagnostics v_n = row_count;
  insert into kx_report (step, result)
  values ('users', v_n || ' placeholder logins (restored-<id>@kontix.invalid): they can''t sign in, invite the people again');
end
$users$;

-- 4. The checks. Any failure stops the restore and nothing is saved.
do $keys$
declare
  v_company uuid := current_setting('kx.company')::uuid; c record; v_join text; v_notnull text;
  v_n bigint; v_checked int := 0;
begin
  for c in
    select t.rel, t.owner_col, con.conname, con.confrelid::regclass as target, con.conkey, con.confkey
    from kx_tables t join pg_constraint con on con.conrelid = t.rel and con.contype = 'f'
  loop
    select string_agg(format('p.%I = t.%I', fa.attname, ca.attname), ' and '),
           string_agg(format('t.%I is not null', ca.attname), ' and ')
      into v_join, v_notnull
    from unnest(c.conkey, c.confkey) k(ck, fk)
    join pg_attribute ca on ca.attrelid = c.rel and ca.attnum = k.ck
    join pg_attribute fa on fa.attrelid = c.target and fa.attnum = k.fk;
    execute format('select count(*) from %s t where t.%I = $1 and %s and not exists (select 1 from %s p where %s)',
                   c.rel, c.owner_col, v_notnull, c.target, v_join) into v_n using v_company;
    if v_n > 0 then
      raise exception '% rows of % break the foreign key %', v_n, c.rel, c.conname;
    end if;
    v_checked := v_checked + 1;
  end loop;
  insert into kx_report (step, result) values ('foreign keys', v_checked || ' checked, all hold');
end
$keys$;

do $check$
declare
  v_company uuid := current_setting('kx.company')::uuid; v_member uuid; v_broken bigint;
  v_entries bigint; v_n bigint; v_bad text; v_debit numeric(18,2); v_credit numeric(18,2);
  s record; v_behind boolean;
begin
  -- The next audit row (or any identity column) must not take an id the restore brought back.
  for s in
    select t.rel, a.attname as col, pg_get_serial_sequence(t.rel::text, a.attname) as seq
    from kx_tables t join pg_attribute a on a.attrelid = t.rel and a.attnum > 0 and not a.attisdropped
    where pg_get_serial_sequence(t.rel::text, a.attname) is not null
  loop
    execute format('select (select coalesce(max(%I), 0) from %s) > (select last_value from %s)', s.col, s.rel, s.seq)
      into v_behind;
    if v_behind then
      raise exception 'The sequence % is behind the restored ids', s.seq;
    end if;
  end loop;
  -- verify_chain answers members only: ask as one of the company's own members.
  select m.user_id into v_member from public.company_members m
  where m.company_id = v_company order by (m.role = 'admin') desc, m.user_id limit 1;
  if v_member is null then
    raise exception 'The backup has no member of the company, so verify_chain can''t run';
  end if;
  perform set_config('request.jwt.claims', json_build_object('sub', v_member)::text, true);
  v_broken := public.verify_chain(v_company);
  perform set_config('request.jwt.claims', '', true);
  if v_broken is not null then
    raise exception 'verify_chain: the restored chain breaks at entry %', v_broken;
  end if;
  select count(*) into v_entries from public.journal_entries e where e.company_id = v_company;
  select count(*) into v_n
  from kx_chain c
  full join (select e.seq, e.entry_no, e.prev_hash, e.hash from public.journal_entries e where e.company_id = v_company) e
    on e.seq = c.seq
  where c.seq is null or e.seq is null or (c.entry_no, c.prev_hash, c.hash) is distinct from (e.entry_no, e.prev_hash, e.hash);
  if v_n > 0 then
    raise exception '% entries differ from chain.csv', v_n;
  end if;
  -- The next entry continues the chain: the head points at the last entry.
  if v_entries > 0 and not exists (
       select 1 from public.chain_heads h
       join public.journal_entries e on e.company_id = h.company_id and e.seq = h.last_seq and e.hash = h.last_hash
       where h.company_id = v_company and h.last_seq = v_entries) then
    raise exception 'chain_heads doesn''t point at the last entry (%)', v_entries;
  end if;
  insert into kx_report (step, result)
  values ('chain', 'verify_chain: whole, ' || v_entries || ' entries; every hash and prev_hash equals chain.csv');
  -- The trial balance: the ZIP's lines, the restored lines and the restored balances, to the cent.
  with zip_tb as (select code, debit, credit from kx_tb),
  line_tb as (
    select a.code, sum(l.debit) as debit, sum(l.credit) as credit
    from public.journal_lines l join public.accounts a on a.id = l.account_id
    where l.company_id = v_company group by a.code),
  balance_tb as (
    select a.code, sum(b.debit) as debit, sum(b.credit) as credit
    from public.account_balances b join public.accounts a on a.id = b.account_id
    where b.company_id = v_company group by a.code),
  codes as (select code from zip_tb union select code from line_tb union select code from balance_tb)
  select string_agg(k.code, ', ' order by k.code) into v_bad
  from codes k
  left join zip_tb z on z.code = k.code
  left join line_tb l on l.code = k.code
  left join balance_tb b on b.code = k.code
  where coalesce(z.debit, 0) <> coalesce(l.debit, 0) or coalesce(z.credit, 0) <> coalesce(l.credit, 0)
     or coalesce(z.debit, 0) <> coalesce(b.debit, 0) or coalesce(z.credit, 0) <> coalesce(b.credit, 0);
  if v_bad is not null then
    raise exception 'The trial balance differs from the backup on account %', v_bad;
  end if;
  select coalesce(sum(debit), 0), coalesce(sum(credit), 0) into v_debit, v_credit from kx_tb;
  if v_debit <> v_credit then
    raise exception 'The trial balance doesn''t balance: debit % and credit %', v_debit, v_credit;
  end if;
  insert into kx_report (step, result)
  values ('trial balance', 'debit ' || v_debit || ' = credit ' || v_credit || ', ' || (select count(*) from kx_tb)
          || ' accounts equal to the cent in the ZIP, the restored lines and the restored balances');
end
$check$;

select step as "Restore check", result from kx_report order by n;
commit;
