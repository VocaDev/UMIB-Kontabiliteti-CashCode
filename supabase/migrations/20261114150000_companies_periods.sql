-- Kontix #80, part 3: companies and periods. create_company makes a working company in one call:
-- the company, the caller as admin, the chain head, 12 open months, the chart of accounts, the
-- plain-language categories and the posting accounts, all from templates.
-- The templates are reference data in this migration, not in seed.sql: seed.sql never reaches the
-- cloud project, and create_company needs them there.

-- ---------------------------------------------------------------------------
-- Templates. The chart is data/seed/chart-of-accounts.csv from #55 (#72), a starter chart to confirm
-- with an accountant. The categories and their usual VAT code are a first proposal, to confirm.
-- ---------------------------------------------------------------------------
create table public.account_templates (
  code    text primary key check (btrim(code) <> ''),
  name_sq text not null check (btrim(name_sq) <> ''),
  name_en text not null,
  type    text not null check (type in ('asset', 'liability', 'equity', 'revenue', 'expense'))
);

insert into public.account_templates (code, name_sq, name_en, type) values
  ('1200', 'Pajisjet', 'Equipment', 'asset'),
  ('1210', 'Automjetet', 'Vehicles', 'asset'),
  ('1290', 'Amortizimi i akumuluar i pajisjeve', 'Accumulated depreciation of equipment', 'asset'),
  ('2100', 'Mallra për rishitje (stok)', 'Goods for resale (inventory)', 'asset'),
  ('2410', 'Klientët vendorë', 'Domestic customers', 'asset'),
  ('2420', 'Klientët e huaj', 'Foreign customers', 'asset'),
  ('2430', 'Të arkëtueshme të tjera', 'Other receivables', 'asset'),
  ('2440', 'Paradhënie të paguara furnitorëve', 'Advances paid to suppliers', 'asset'),
  ('2610', 'Banka, ProCredit', 'Bank - ProCredit', 'asset'),
  ('2620', 'Banka, TEB', 'Bank - TEB', 'asset'),
  ('2650', 'Arka', 'Cash on hand', 'asset'),
  ('2660', 'Pagesat me kartelë në pritje të kalimit në bankë', 'Card payments pending bank settlement', 'asset'),
  ('3010', 'Kapitali aksionar', 'Share capital', 'equity'),
  ('3400', 'Fitimi i mbajtur', 'Retained earnings', 'equity'),
  ('3500', 'Fitimi ose humbja e vitit aktual', 'Current-year profit or loss', 'equity'),
  ('4010', 'Furnitorët vendorë', 'Domestic suppliers', 'liability'),
  ('4020', 'Furnitorët e huaj', 'Foreign suppliers', 'liability'),
  ('4110', 'Pagat e pagueshme', 'Salaries payable', 'liability'),
  ('4210', 'Tatimi në të ardhurat personale i mbajtur në burim nga pagat', 'Income tax withheld from salaries', 'liability'),
  ('4310', 'Kontributet pensionale të pagueshme', 'Pension contributions payable', 'liability'),
  ('4410', 'Tatimi në fitim i pagueshëm', 'Profit tax payable', 'liability'),
  ('4510', 'Paradhënie të pranuara nga klientët (përfshirë vauçerët e dhuratave)', 'Advances received from customers (including gift vouchers)', 'liability'),
  ('4610', 'Kredi afatshkurtra', 'Short-term loans', 'liability'),
  ('4710', 'TVSH e zbritshme', 'Deductible input VAT', 'asset'),
  ('4720', 'TVSH e pagueshme', 'VAT payable', 'liability'),
  ('6010', 'Lënda e parë', 'Raw materials', 'expense'),
  ('6020', 'Shpenzime qiraje', 'Rent expense', 'expense'),
  ('6030', 'Kostoja e mallrave të shitura', 'Cost of goods sold', 'expense'),
  ('6100', 'Pagat bruto', 'Gross salaries', 'expense'),
  ('6110', 'Kontributi pensional i punëdhënësit', 'Employer''s pension contribution', 'expense'),
  ('6200', 'Energjia elektrike', 'Electricity expense', 'expense'),
  ('6300', 'Amortizimi', 'Depreciation expense', 'expense'),
  ('6400', 'Karburanti dhe transporti', 'Fuel and transport expense', 'expense'),
  ('6500', 'Telefoni dhe interneti', 'Telephone and internet expense', 'expense'),
  ('6510', 'Uji', 'Water expense', 'expense'),
  ('6600', 'Materialet e zyrës', 'Office supplies expense', 'expense'),
  ('6810', 'Shpenzime bankare', 'Bank charges', 'expense'),
  ('6820', 'Shërbimet e kontabilitetit dhe profesionale', 'Accounting and professional services expense', 'expense'),
  ('6830', 'Reklamimi (përfshirë reklamat online)', 'Advertising expense (including online ads)', 'expense'),
  ('6840', 'Shpenzime të tjera', 'Other expenses', 'expense'),
  ('6850', 'Humbjet nga diferencat e kursit të këmbimit', 'Foreign exchange losses', 'expense'),
  ('7010', 'Shitja e produkteve', 'Product sales', 'revenue'),
  ('7020', 'Të ardhura nga shërbimet', 'Service revenue', 'revenue'),
  ('7090', 'Të ardhura të tjera', 'Other income', 'revenue'),
  ('7095', 'Fitimet nga diferencat e kursit të këmbimit', 'Foreign exchange gains', 'revenue');

create table public.category_templates (
  id               uuid primary key default gen_random_uuid(),
  direction        text not null check (direction in ('in', 'out')),
  label_sq         text not null check (btrim(label_sq) <> ''),
  label_en         text not null,
  account_code     text not null references public.account_templates (code),
  default_vat_code text references public.vat_codes (code),
  unique (direction, label_sq)
);

-- Electricity and water use the reduced rate, as notes/kosovo-rules.md lists them; bank charges have no VAT.
insert into public.category_templates (direction, label_sq, label_en, account_code, default_vat_code) values
  ('out', 'Shitje produktesh',                     'Product sales',                         '7010', 'out_18'),
  ('out', 'Shërbime',                              'Services',                              '7020', 'out_18'),
  ('out', 'Të ardhura të tjera',                   'Other income',                          '7090', null),
  ('in',  'Mallra për rishitje',                   'Goods for resale',                      '2100', 'in_18'),
  ('in',  'Lëndë e parë',                          'Raw materials',                         '6010', 'in_18'),
  ('in',  'Qiraja',                                'Rent',                                  '6020', 'in_18'),
  ('in',  'Rryma',                                 'Electricity',                           '6200', 'in_8'),
  ('in',  'Uji',                                   'Water',                                 '6510', 'in_8'),
  ('in',  'Karburanti dhe transporti',             'Fuel and transport',                    '6400', 'in_18'),
  ('in',  'Telefoni dhe interneti',                'Telephone and internet',                '6500', 'in_18'),
  ('in',  'Materiale zyre',                        'Office supplies',                       '6600', 'in_18'),
  ('in',  'Kontabiliteti dhe shërbime profesionale', 'Accounting and professional services', '6820', 'in_18'),
  ('in',  'Reklamat',                              'Advertising',                           '6830', 'in_18'),
  ('in',  'Komisione bankare',                     'Bank charges',                          '6810', null),
  ('in',  'Pajisje',                               'Equipment',                             '1200', 'in_invest_18'),
  ('in',  'Automjete',                             'Vehicles',                              '1210', 'in_invest_18'),
  ('in',  'Shpenzime të tjera',                    'Other expenses',                        '6840', 'in_18');

-- Which account each kind of posting uses. post_invoice, the bank and year end read the company's copy.
create table public.posting_account_templates (
  purpose      text primary key
               check (purpose in ('receivables', 'payables', 'vat_output', 'vat_input', 'bank', 'cash',
                                  'retained_earnings', 'current_year_result')),
  account_code text not null references public.account_templates (code)
);

insert into public.posting_account_templates (purpose, account_code) values
  ('receivables',         '2410'),
  ('payables',            '4010'),
  ('vat_output',          '4720'),
  ('vat_input',           '4710'),
  ('bank',                '2610'),
  ('cash',                '2650'),
  ('retained_earnings',   '3400'),
  ('current_year_result', '3500');

-- ---------------------------------------------------------------------------
-- The company's own copies
-- ---------------------------------------------------------------------------
create table public.categories (
  id                  uuid primary key default gen_random_uuid(),
  company_id          uuid not null references public.companies (id),
  direction           text not null check (direction in ('in', 'out')),
  label_sq            text not null check (btrim(label_sq) <> ''),
  label_en            text,
  account_id          uuid not null,
  default_vat_code_id uuid references public.vat_codes (id),
  is_active           boolean not null default true,
  created_at          timestamptz not null default now(),
  unique (id, company_id),
  unique (company_id, direction, label_sq),
  foreign key (account_id, company_id) references public.accounts (id, company_id)
);

create table public.posting_accounts (
  company_id uuid not null references public.companies (id),
  purpose    text not null
             check (purpose in ('receivables', 'payables', 'vat_output', 'vat_input', 'bank', 'cash',
                                'retained_earnings', 'current_year_result')),
  account_id uuid not null,
  primary key (company_id, purpose),
  foreign key (account_id, company_id) references public.accounts (id, company_id)
);

-- ---------------------------------------------------------------------------
-- create_company. Owned by the migration owner, not ledger_owner: it writes companies, members and
-- accounts, where ledger_owner has no rights. It writes nothing in the journal.
-- ---------------------------------------------------------------------------
create function public.create_company(
  p_name           text,
  p_nui            text    default null,
  p_business_kind  text    default null,
  p_vat_registered boolean default false,
  p_vat_number     text    default null,
  p_year           int     default null)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user    uuid := auth.uid();
  v_year    int := coalesce(p_year, extract(year from current_date)::int);
  v_company uuid;
begin
  if v_user is null then
    raise exception 'KX006';
  end if;

  insert into public.companies (name, nui, business_kind, vat_registered, vat_number, created_by)
  values (btrim(p_name), nullif(btrim(p_nui), ''), nullif(btrim(p_business_kind), ''),
          coalesce(p_vat_registered, false), nullif(btrim(p_vat_number), ''), v_user)
  returning id into v_company;

  insert into public.company_members (company_id, user_id, role) values (v_company, v_user, 'admin');
  insert into public.chain_heads (company_id) values (v_company);

  insert into public.periods (company_id, year, month)
  select v_company, v_year, m from generate_series(1, 12) as m;

  insert into public.accounts (company_id, code, name_sq, name_en, type)
  select v_company, t.code, t.name_sq, t.name_en, t.type from public.account_templates t;

  insert into public.categories (company_id, direction, label_sq, label_en, account_id, default_vat_code_id)
  select v_company, c.direction, c.label_sq, c.label_en, a.id, v.id
  from public.category_templates c
  join public.accounts a on a.company_id = v_company and a.code = c.account_code
  left join public.vat_codes v on v.code = c.default_vat_code;

  insert into public.posting_accounts (company_id, purpose, account_id)
  select v_company, p.purpose, a.id
  from public.posting_account_templates p
  join public.accounts a on a.company_id = v_company and a.code = p.account_code;

  insert into public.audit_log (company_id, user_id, actor, action, entity, entity_id, data)
  values (v_company, v_user, 'user', 'create_company', 'companies', v_company,
          jsonb_build_object('year', v_year));

  return v_company;
end;
$$;

revoke all on function public.create_company(text, text, text, boolean, text, int) from public, anon;
grant execute on function public.create_company(text, text, text, boolean, text, int) to authenticated;

-- ---------------------------------------------------------------------------
-- Rights and Row Level Security
-- ---------------------------------------------------------------------------
alter table public.account_templates enable row level security;
alter table public.category_templates enable row level security;
alter table public.posting_account_templates enable row level security;
alter table public.categories enable row level security;
alter table public.posting_accounts enable row level security;

revoke all on public.account_templates, public.category_templates, public.posting_account_templates,
  public.categories, public.posting_accounts from anon, authenticated, service_role;

-- Templates: everyone signed in reads them, nobody changes them from the app.
grant select on public.account_templates, public.category_templates, public.posting_account_templates
  to authenticated, kontix_worker, ledger_owner;
create policy "everyone reads templates" on public.account_templates
  for select to authenticated, kontix_worker, ledger_owner using (true);
create policy "everyone reads templates" on public.category_templates
  for select to authenticated, kontix_worker, ledger_owner using (true);
create policy "everyone reads templates" on public.posting_account_templates
  for select to authenticated, kontix_worker, ledger_owner using (true);

-- Categories: members read them; the admin and the accountant add and edit them. An unused category
-- is switched off, not deleted. The AI reads them to propose drafts.
grant select on public.categories to authenticated, kontix_worker, ledger_owner;
grant insert (company_id, direction, label_sq, label_en, account_id, default_vat_code_id, is_active),
  update (label_sq, label_en, account_id, default_vat_code_id, is_active)
  on public.categories to authenticated;
create policy "read own companies" on public.categories
  for select to authenticated using (public.company_role(company_id) is not null);
create policy "add as accountant" on public.categories
  for insert to authenticated with check (public.company_role(company_id) in ('admin', 'accountant'));
create policy "edit as accountant" on public.categories
  for update to authenticated
  using (public.company_role(company_id) in ('admin', 'accountant'))
  with check (public.company_role(company_id) in ('admin', 'accountant'));
create policy "worker and ledger read categories" on public.categories
  for select to kontix_worker, ledger_owner using (true);

-- Posting accounts: members read them; only the admin changes them (company settings).
grant select on public.posting_accounts to authenticated, ledger_owner;
grant update (account_id) on public.posting_accounts to authenticated;
create policy "read own companies" on public.posting_accounts
  for select to authenticated using (public.company_role(company_id) is not null);
create policy "settings as admin" on public.posting_accounts
  for update to authenticated
  using (public.company_role(company_id) = 'admin')
  with check (public.company_role(company_id) = 'admin');
create policy "ledger reads posting accounts" on public.posting_accounts
  for select to ledger_owner using (true);
