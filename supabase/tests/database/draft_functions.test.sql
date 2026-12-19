-- Kontix #108, part 3: save_draft, post_draft, reject_draft and approve_drafts (contract of #116).
-- Run with: npx supabase test db
begin;
create extension if not exists pgtap with schema extensions;
select plan(39);

-- Fixture, as the migration owner. A is admin of Furra, O its owner (CEO), B is admin of Market.
insert into auth.users (id, email) values
  ('11111111-1111-1111-1111-111111111111', 'a@test.kontix'),
  ('22222222-2222-2222-2222-222222222222', 'b@test.kontix'),
  ('33333333-3333-3333-3333-333333333333', 'o@test.kontix');

insert into public.companies (id, name) values
  ('aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa', 'Furra Dardania'),
  ('bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb', 'Market Fusha');

insert into public.company_members (company_id, user_id, role) values
  ('aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa', '11111111-1111-1111-1111-111111111111', 'admin'),
  ('aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa', '33333333-3333-3333-3333-333333333333', 'owner'),
  ('bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb', '22222222-2222-2222-2222-222222222222', 'admin');

insert into public.accounts (id, company_id, code, name_sq, type) values
  ('a0000000-0000-0000-0000-000000006840', 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa', '6840', 'Shpenzime', 'expense'),
  ('a0000000-0000-0000-0000-000000004710', 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa', '4710', 'TVSH e zbritshme', 'asset'),
  ('a0000000-0000-0000-0000-000000004010', 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa', '4010', 'Furnitorët', 'liability'),
  ('b0000000-0000-0000-0000-000000006840', 'bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb', '6840', 'Shpenzime', 'expense');

insert into public.partners (id, company_id, name, nui, kind) values
  ('a0000000-0000-0000-0000-0000000000a1', 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa', 'Hotel Bjeshka', '811902245', 'supplier'),
  ('a0000000-0000-0000-0000-0000000000a2', 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa', 'Furnitori i Ri', '811000001', 'supplier');

insert into public.periods (company_id, year, month)
select c, extract(year from current_date)::int, extract(month from current_date)::int
from unnest(array['aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa', 'bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb']::uuid[]) as c;

insert into public.documents (id, company_id, storage_path, file_name, file_sha256, mime_type, size_bytes, status)
values ('d0000000-0000-0000-0000-000000000001', 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa',
  'documents/aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa/d0000000-0000-0000-0000-000000000001',
  'fatura.jpg', repeat('a', 64), 'image/jpeg', 1000, 'waiting');

-- A purchase of 100.00 from Hotel Bjeshka: expense 84.75 + input VAT 15.25 = supplier 100.00
create temp table buy as
select jsonb_build_array(
  jsonb_build_object('account_id', 'a0000000-0000-0000-0000-000000006840', 'debit', '84.75', 'credit', '0.00',
    'vat_code_id', (select id from public.vat_codes where code = 'in_18'), 'vat_role', 'base'),
  jsonb_build_object('account_id', 'a0000000-0000-0000-0000-000000004710', 'debit', '15.25', 'credit', '0.00',
    'vat_code_id', (select id from public.vat_codes where code = 'in_18'), 'vat_role', 'tax'),
  jsonb_build_object('account_id', 'a0000000-0000-0000-0000-000000004010', 'debit', '0.00', 'credit', '100.00',
    'partner_id', 'a0000000-0000-0000-0000-0000000000a1')) as lines;

create function pg_temp.draft(p_lines jsonb, p_id uuid default null, p_company uuid default 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa',
                              p_source text default 'manual')
returns jsonb language sql as $$
  select jsonb_build_object('id', p_id, 'company_id', p_company, 'entry_date', current_date, 'description', 'Blerje',
    'source', p_source, 'partner_id', 'a0000000-0000-0000-0000-0000000000a1', 'category_id', null, 'document_id', null,
    'lines', p_lines);
$$;

-- The ids the test makes, by name
create temp table ids (name text primary key, id uuid);
grant select on buy to authenticated, kontix_worker;
grant select, insert on ids to authenticated, kontix_worker;

-- An AI draft as the worker inserts it, saved under a name
create function pg_temp.ai_draft(p_name text, p_company uuid, p_partner uuid, p_doc uuid)
returns void language sql as $$
  with d as (
    insert into public.entry_drafts (company_id, source, status, entry_date, description, partner_id, document_id, grp, reason, ai_fields)
    values (p_company, 'ai', 'draft', current_date, 'Fatura', p_partner, p_doc, 'safe', 'Në rregull',
      '{"fields": {"currency": "EUR", "total_gross": "100.00"}, "confidence": {}}')
    returning id)
  insert into ids select p_name, id from d;
$$;

-- ---------------------------------------------------------------------------
-- A, admin of Furra
-- ---------------------------------------------------------------------------
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"11111111-1111-1111-1111-111111111111"}', true);

select lives_ok($$insert into ids select 'm1', public.save_draft(pg_temp.draft((select lines from buy)))$$,
  'save_draft stores a new manual draft');
select is((select count(*)::int from public.entry_draft_lines where draft_id = (select id from ids where name = 'm1')), 3,
  'Its 3 lines are stored');
select lives_ok($$insert into ids select 'e1', public.post_draft((select id from ids where name = 'm1'))$$,
  'post_draft posts it');
select is(
  (select status || ' ' || (entry_id = (select id from ids where name = 'e1')) || ' ' || (posted_by = '11111111-1111-1111-1111-111111111111')
   from public.entry_drafts where id = (select id from ids where name = 'm1')),
  'posted true true', 'The draft is kept, with status posted, the entry and who posted it');
select is(
  (select source || ' ' || (source_id = (select id from ids where name = 'm1')) || ' ' || entry_no
   from public.journal_entries where id = (select id from ids where name = 'e1')),
  'manual true RK-' || extract(year from current_date)::int || '-0001', 'The entry points to the draft through source_id');
select is((select count(*)::int from public.journal_lines where entry_id = (select id from ids where name = 'e1')), 3,
  'The saved lines are the journal lines');
select throws_ok($$select public.post_draft((select id from ids where name = 'm1'))$$, 'P0001', 'KX010',
  'Posting the same draft twice is KX010');
select throws_ok($$select public.save_draft(pg_temp.draft((select lines from buy), (select id from ids where name = 'm1')))$$,
  'P0001', 'KX010', 'A posted draft can''t be saved again');

-- KX010 from the ledger's unique index, even when the draft's status still says draft
select lives_ok($$insert into ids select 'm2', public.save_draft(pg_temp.draft((select lines from buy)))$$, 'A saves a second draft');
select lives_ok(
  $$select public.post_entry('aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa', current_date, 'Blerje', (select lines from buy), 'manual',
      (select id from ids where name = 'm2'))$$,
  'Its id is used as source_id by a manual entry');
select throws_ok($$select public.post_draft((select id from ids where name = 'm2'))$$, 'P0001', 'KX010',
  'post_draft then hits the ledger''s no-double-posting rule');

select throws_ok(
  $$select public.save_draft(pg_temp.draft(jsonb_set((select lines from buy), '{0,debit}', '"1e5"')))$$,
  'P0001', 'KX007', 'An amount like 1e5 is rejected');
select throws_ok($$select public.save_draft(pg_temp.draft((select lines from buy), null, 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa', 'ai'))$$,
  'P0001', 'KX006', 'A person can''t save a draft that claims to come from the AI');

-- An unbalanced draft is saved, but not posted; then it is rejected
select lives_ok($$insert into ids select 'm3', public.save_draft(pg_temp.draft(jsonb_set((select lines from buy), '{2,credit}', '"90.00"')))$$,
  'An unbalanced draft can be saved');
select throws_ok($$select public.post_draft((select id from ids where name = 'm3'))$$, 'P0001', 'KX001',
  'It can''t be posted: KX001 comes from the ledger unchanged');
select lives_ok($$select public.reject_draft((select id from ids where name = 'm3'))$$, 'reject_draft rejects it');
select throws_ok($$select public.post_draft((select id from ids where name = 'm3'))$$, 'P0001', 'KX010',
  'A rejected draft can''t be posted');
select throws_ok($$select public.reject_draft((select id from ids where name = 'm3'))$$, 'P0001', 'KX010',
  'A rejected draft can''t be rejected again');

-- Two more posted purchases make Hotel Bjeshka a known supplier (3 posted)
select lives_ok(
  $$select public.post_draft(public.save_draft(pg_temp.draft((select lines from buy)))) from generate_series(1, 2)$$,
  'Two more drafts of Hotel Bjeshka are posted');

-- ---------------------------------------------------------------------------
-- O (owner role) and B (another company) can't
-- ---------------------------------------------------------------------------
select set_config('request.jwt.claims', '{"sub":"33333333-3333-3333-3333-333333333333"}', true);
select throws_ok($$select public.save_draft(pg_temp.draft((select lines from buy)))$$, 'P0001', 'KX006',
  'The owner role can''t save a draft');
select throws_ok($$select public.post_draft((select id from ids where name = 'm2'))$$, 'P0001', 'KX006',
  'The owner role can''t post a draft');

select set_config('request.jwt.claims', '{"sub":"22222222-2222-2222-2222-222222222222"}', true);
select throws_ok($$select public.post_draft((select id from ids where name = 'm2'))$$, 'P0001', 'KX006',
  'B can''t post a draft of Furra');
select throws_ok(
  $$select public.save_draft(pg_temp.draft((select lines from buy), (select id from ids where name = 'm2'), 'bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb'))$$,
  'P0001', 'KX006', 'B can''t overwrite a draft of Furra by naming his own company');

-- ---------------------------------------------------------------------------
-- The worker drafts, and can't post
-- ---------------------------------------------------------------------------
reset role;
grant kontix_worker to current_user with set true;  -- rolled back with the test
grant usage on schema extensions to kontix_worker;  -- for the pgTAP functions, rolled back too
set local role kontix_worker;

-- s1: safe and balanced, from a document; s2: safe but unbalanced; s3: safe, changed before the approval; n1: a new supplier; k1: Market's
select pg_temp.ai_draft('s1', 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa', 'a0000000-0000-0000-0000-0000000000a1', 'd0000000-0000-0000-0000-000000000001');
select pg_temp.ai_draft('s2', 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa', 'a0000000-0000-0000-0000-0000000000a1', null);
select pg_temp.ai_draft('s3', 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa', 'a0000000-0000-0000-0000-0000000000a1', null);
select pg_temp.ai_draft('n1', 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa', 'a0000000-0000-0000-0000-0000000000a2', null);
select pg_temp.ai_draft('k1', 'bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb', null, null);

insert into public.entry_draft_lines (draft_id, company_id, line_no, account_id, partner_id, debit, credit, vat_code_id, vat_role)
select i.id, 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa', x.n, (x.l ->> 'account_id')::uuid, (x.l ->> 'partner_id')::uuid,
  (x.l ->> 'debit')::numeric, case when i.name = 's2' and x.n = 3 then 50 else (x.l ->> 'credit')::numeric end,
  (x.l ->> 'vat_code_id')::uuid, x.l ->> 'vat_role'
from ids i, buy, jsonb_array_elements(buy.lines) with ordinality as x(l, n)
where i.name in ('s1', 's2', 's3', 'n1');

insert into public.ai_decisions (company_id, draft_id, model_version, fields, confidence, grp, reason)
select 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa', id, 'test-model', '{"total_gross": "100.00"}', '{}', 'safe', 'Në rregull'
from ids where name = 's1';

select is(
  (select string_agg(i.name || '=' || d.grp, ',' order by i.name) from ids i join public.entry_drafts d on d.id = i.id
   where i.name in ('s1', 's2', 's3', 'n1')),
  'n1=decide,s1=safe,s2=safe,s3=safe', 'The known supplier''s drafts stay safe, the new supplier''s is decide');
select throws_ok($$select public.post_draft((select id from ids where name = 's1'))$$, '42501', null,
  'The worker can''t call post_draft');
reset role;

select is(
  (select count(*)::int
   from (values ('public.save_draft(jsonb)'), ('public.post_draft(uuid)'), ('public.reject_draft(uuid)'),
                ('public.approve_drafts(uuid[])')) as f(signature)
   where has_function_privilege('kontix_worker', f.signature, 'execute')
      or has_function_privilege('anon', f.signature, 'execute')
      or has_function_privilege('service_role', f.signature, 'execute')),
  0, 'Neither the worker, nor anon, nor the service role can call the draft functions');
-- Two sessions at once can't be played here, so the lock itself is read from the function (#214)
select ok(
  (select position('for update' in p.prosrc) between 1 and position('select d.company_id, d.grp' in p.prosrc)
   from pg_proc p where p.oid = 'public.approve_drafts(uuid[])'::regprocedure),
  'approve_drafts locks the drafts before it reads their group');

-- ---------------------------------------------------------------------------
-- A approves in bulk; "Ndrysho" on an AI draft
-- ---------------------------------------------------------------------------
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"11111111-1111-1111-1111-111111111111"}', true);

-- The page still lists s3 as safe when it is changed (#214)
select lives_ok(
  $$select public.save_draft(pg_temp.draft((select lines from buy), (select id from ids where name = 's3')))$$,
  'A safe draft is changed before the approval');
select is(
  (select string_agg(i.name || '=' || r.code, ',' order by i.name)
   from public.approve_drafts((select array_agg(id) from ids where name in ('s1', 's2', 's3', 'n1', 'k1', 's1'))) r
   join ids i on i.id = r.draft_id),
  'k1=KX006,n1=KX014,s2=KX001,s3=KX014',
  'approve_drafts posts the good draft and returns each failed one with its code');
select is((select status from public.entry_drafts where id = (select id from ids where name = 's1')), 'posted',
  'One bad draft didn''t block the safe one');
select is((select count(*)::int from public.entry_drafts where id in (select id from ids where name in ('s2', 'n1')) and status = 'draft'), 2,
  'The failed drafts are still drafts');
select is((select status || ' ' || grp from public.entry_drafts where id = (select id from ids where name = 's3')), 'draft decide',
  'The changed one isn''t posted: it waits for a decision');
select is(
  (select e.source || ' ' || (e.document_id = 'd0000000-0000-0000-0000-000000000001')
   from public.journal_entries e where e.source_id = (select id from ids where name = 's1')),
  'ai true', 'The AI draft is posted with source ai and its document');
select is((select status from public.documents where id = 'd0000000-0000-0000-0000-000000000001'), 'done',
  'Its document is done');
select is(
  (select count(*)::int || ' ' || count(approved_by)::int || ' ' || bool_and(grp = 'safe')
   from public.ai_decisions where draft_id = (select id from ids where name = 's1')),
  '2 1 true', 'The approval is a new row in the decision log; the AI''s row is unchanged');
select is(
  (select approved_by from public.ai_decisions where draft_id = (select id from ids where name = 's1') and approved_by is not null),
  '11111111-1111-1111-1111-111111111111'::uuid, 'The log says who approved it');

select lives_ok(
  $$select public.save_draft(pg_temp.draft((select lines from buy), (select id from ids where name = 'n1')))$$,
  '"Ndrysho": A changes the AI draft of the new supplier');
select is(
  (select source || ' ' || changed || ' ' || grp from public.entry_drafts where id = (select id from ids where name = 'n1')),
  'ai true decide', 'It stays an AI draft, marked changed, still decide');

set local role anon;
select throws_ok($$select public.post_draft(gen_random_uuid())$$, '42501', null, 'A signed-out visitor can''t call post_draft');
reset role;

select * from finish();
rollback;
