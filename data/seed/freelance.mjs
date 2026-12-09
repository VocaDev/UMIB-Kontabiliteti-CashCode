import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { createClient } from '@supabase/supabase-js';

const accounts = [
  ['kontabilisti', 'Ardit Berisha', 'accountant'],
  ['ceo-a', 'Drita Gashi', 'business'],
  ['ceo-b', 'Luan Krasniqi', 'business'],
  ['pa-kompani', 'Era Dema', 'business'],
].map(([name, full_name, account_type]) => ({ email: `${name}@kontix.test`, full_name, account_type }));

const fixtures = [
  {
    name: 'Furra Arbëria', nui: '811299001', kind: 'production', vat: true,
    bank: 240000n, cash: 35000n, fee: 1200n,
    partners: [['Mensa Bliri', '811299011'], ['Mulliri Guri', '811299012'], ['Pako Lisi', '811299013']],
    sale: ['Product sales', 'Bukë për mensën', 60000n],
    purchase: ['Raw materials', 'Miell për bukë', 25000n],
    documents: [['FA-1101', 'Miell gruri', 9000n], ['FA-1102', 'Qese letre', 4500n]],
  },
  {
    name: 'Studio Lumi', nui: '811299002', kind: 'services', vat: false,
    bank: 180000n, cash: 12000n, fee: 800n,
    partners: [['Libri i Hapur', '811299021'], ['Letra e Bardhë', '811299022'], ['Korniza Druri', '811299023']],
    sale: ['Services', 'Dizajni i katalogut', 78000n],
    purchase: ['Office supplies', 'Letër për prova shtypi', 12500n],
    documents: [['SL-1101', 'Letër për skica', 5600n], ['SL-1102', 'Korniza për prezantim', 3400n]],
  },
];

const year = 2026;
const pad = (n) => String(n).padStart(2, '0');
const date = (month, day) => `${year}-${pad(month)}-${pad(day)}`;
const sha256 = (value) => createHash('sha256').update(value).digest('hex');
function stableId(company, key) {
  const h = sha256(`${company}/freelance/${key}`);
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-4${h.slice(13, 16)}-8${h.slice(17, 20)}-${h.slice(20, 32)}`;
}

function decimal(value) {
  const digits = (value < 0n ? -value : value).toString().padStart(3, '0');
  return `${value < 0n ? '-' : ''}${digits.slice(0, -2)}.${digits.slice(-2)}`;
}

function cents(value) {
  const match = /^(-?)(\d+)(?:\.(\d{1,2}))?$/.exec(value);
  assert(match, 'Expected a database decimal');
  const [, sign, whole, fraction = ''] = match;
  return BigInt(`${sign}${whole}${fraction.padEnd(2, '0')}`);
}

function failure(label, error) {
  const code = error?.code ?? error?.statusCode ?? error?.status;
  return new Error(`${label} (${/^[a-zA-Z0-9_]{1,64}$/.test(code) ? code : 'request failed'})`);
}

async function checked(label, request) {
  const { data, error } = await request;
  if (error) throw failure(label, error);
  return data;
}

const sqlText = (value) => value === null ? 'null' : `'${value.replaceAll("'", "''")}'`;
function sqlId(value) {
  assert(/^[\da-f]{8}-(?:[\da-f]{4}-){3}[\da-f]{12}$/i.test(value), 'Expected a database UUID');
  return `${sqlText(value)}::uuid`;
}

function psql(label, user, sql) {
  const container = process.env.SEED_DB_CONTAINER || 'supabase_db_kontix';
  assert(/^[a-zA-Z0-9][a-zA-Z0-9_.-]*$/.test(container), 'Invalid SEED_DB_CONTAINER');
  const result = spawnSync('docker', ['exec', '-i', container, 'psql', '-XqAt', '-U', user, '-d', 'postgres',
    '-v', 'ON_ERROR_STOP=1', '-v', 'VERBOSITY=verbose'], { input: sql, encoding: 'utf8', timeout: 30000 });
  if (result.status !== 0 || result.error) {
    const detail = /permission denied|access is denied/i.test(result.stderr ?? '') && /docker|npipe/i.test(result.stderr)
      ? 'access to the Docker API was denied'
      : /ERROR:\s+([A-Z0-9]{5}):/.exec(result.stderr ?? '')?.[1] ?? result.error?.code ?? 'Docker or psql failed';
    throw new Error(`${label} (${detail})`);
  }
  return result.stdout.trim();
}

const line = (account_id, value, debit, partner_id = null, vat_code_id = null, vat_role = null) => ({
  account_id, partner_id, vat_code_id, vat_role, debit: decimal(debit ? value : 0n), credit: decimal(debit ? 0n : value),
});

function demoPdf(lines) {
  const literal = (value) => value.replace(/[^\x20-\x7e]|[()\\]/g, (char) => `\\${char.charCodeAt(0).toString(8).padStart(3, '0')}`);
  const stream = `BT /F1 13 Tf 52 780 Td 23 TL\n${lines.map((row) => `(${literal(row)}) Tj T*`).join('\n')}\nET\n`;
  const objects = [
    '<< /Type /Catalog /Pages 2 0 R >>',
    '<< /Type /Pages /Kids [3 0 R] /Count 1 >>',
    '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Resources << /Font << /F1 4 0 R >> >> /Contents 5 0 R >>',
    '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>',
    `<< /Length ${Buffer.byteLength(stream)} >>\nstream\n${stream}endstream`,
  ];
  let pdf = '%PDF-1.4\n';
  const offsets = objects.map((object, i) => {
    const offset = Buffer.byteLength(pdf);
    pdf += `${i + 1} 0 obj\n${object}\nendobj\n`;
    return `${String(offset).padStart(10, '0')} 00000 n \n`;
  });
  return Buffer.from(`${pdf}xref\n0 6\n0000000000 65535 f \n${offsets.join('')}trailer\n<< /Size 6 /Root 1 0 R >>\nstartxref\n${Buffer.byteLength(pdf)}\n%%EOF\n`);
}

const read = (label, query) => checked(label, query.maybeSingle());
const rpc = (db, name, args) => checked(name, db.rpc(name, args));

async function seedBooks(db, fixture, company) {
  const scope = (table, columns = '*') => db.from(table).select(columns).eq('company_id', company);
  const insert = (table, fields, columns) => checked(`Insert ${table}`,
    db.from(table).insert({ company_id: company, ...fields }).select(columns).single());
  const [chart, categories, periods, rates, vatCode] = await Promise.all([
    checked('Chart of accounts', scope('accounts', 'id,code')),
    checked('Categories', scope('categories', 'id,label_en,account_id')),
    checked('Periods', scope('periods', 'id,month,status').eq('year', year).order('month')),
    fixture.vat ? checked('VAT rates', db.from('vat_rates').select('id,rate::text,valid_from,valid_to')
      .eq('code', 'standard').order('valid_from', { ascending: false })) : [],
    fixture.vat ? checked('Input VAT code', db.from('vat_codes').select('id').eq('code', 'in_18').single()) : null,
  ]);
  assert.deepEqual(periods.map(({ month }) => month), Array.from({ length: 12 }, (_, i) => i + 1));
  const account = Object.fromEntries(chart.map(({ code, id }) => [code, id]));
  const category = Object.fromEntries(categories.map((row) => [row.label_en, row]));
  const activeRate = (on) => {
    if (!fixture.vat) return null;
    const rate = rates.find(({ valid_from, valid_to }) => valid_from <= on && (!valid_to || valid_to >= on));
    assert(rate, `Missing standard VAT rate for ${on}`);
    return rate;
  };
  const vatAmount = (net, rate) => rate ? (net * cents(rate.rate) + 5000n) / 10000n : 0n;
  const partners = [];
  for (const [index, [name, nui]] of fixture.partners.entries()) {
    const kind = index === 0 ? 'customer' : 'supplier';
    const existing = await read(name, scope('partners', 'id,name,nui,kind').eq('nui', nui));
    if (existing) assert(existing.name === name && existing.kind === kind, `Unexpected partner for NUI ${nui}`);
    partners.push(existing ?? await insert('partners', { name, nui, kind }, 'id,name,nui'));
  }

  async function seal(period) {
    if (period.status === 'sealed') return;
    const args = { p_period_id: period.id };
    let checklist = await rpc(db, 'period_checklist', args);
    if (checklist.vat_required && !checklist.vat_filed) {
      const preview = await rpc(db, 'vat_return_preview', args);
      assert(preview.ready, `${fixture.name}: VAT return for month ${period.month} is blocked (month ended: ${preview.month_ended})`);
      await rpc(db, 'file_vat_return', { ...args, p_edi_ref: `FRL-EDI-${year}-${pad(period.month)}` });
      checklist = await rpc(db, 'period_checklist', args);
    }
    assert(checklist.ready, `${fixture.name}: month ${period.month} cannot be sealed`);
    await rpc(db, 'seal_period', { ...args, p_reason: period.month < 10
      ? 'Para marrjes së librave nga kontabilisti' : 'Mbyllja e librave të tetorit' });
  }

  async function postDraft(source, day, description, lines, category_id = null) {
    const entry_date = date(10, day);
    const draft = await read(description, scope('entry_drafts', 'id,status').eq('source', source)
      .eq('entry_date', entry_date).eq('description', description));
    if (draft?.status === 'posted') return;
    assert(!draft || draft.status === 'draft', `Unexpected draft status for ${description}`);
    const id = draft?.id ?? await rpc(db, 'save_draft', { p_draft: {
      company_id: company, source, entry_date, description, lines, category_id,
    } });
    await rpc(db, 'post_draft', { p_draft_id: id });
  }

  for (const period of periods.slice(0, 9)) await seal(period);
  await postDraft('opening', 1, 'Gjendja fillestare', [
    line(account['2610'], fixture.bank, true), line(account['2650'], fixture.cash, true),
    line(account['3010'], fixture.bank + fixture.cash, false),
  ]);
  for (const [kind, day, paymentDay, partner, [label, description, net]] of [
    ['sales', 5, 15, partners[0], fixture.sale], ['purchase', 9, 19, partners[1], fixture.purchase],
  ]) {
    const number = `FRL-${fixture.nui}-${kind.toUpperCase()}`;
    const issue_date = date(10, day);
    const rate = activeRate(issue_date);
    // post_invoice assigns its own sales number.
    const invoice = await read(number, scope('invoices', 'id,status').eq('kind', kind).eq('issue_date', issue_date)
      .eq('partner_id', partner.id)) ?? await insert('invoices', {
      kind, issue_date, due_date: date(10, 25), number, partner_id: partner.id,
    }, 'id,status');
    if (invoice.status === 'draft') {
      const existing = await read(number, scope('invoice_lines', 'id').eq('invoice_id', invoice.id).eq('line_no', 1));
      if (!existing) await insert('invoice_lines', {
        invoice_id: invoice.id, line_no: 1, description, account_id: category[label].account_id, quantity: '1',
        unit_price: decimal(net), net: decimal(net), vat_rate_id: rate?.id ?? null,
      }, 'id');
      await rpc(db, 'post_invoice', { p_invoice_id: invoice.id });
    }
    const p_request_id = stableId(company, `payment/${number}`);
    if (!await read(number, scope('invoice_payments', 'id').eq('request_id', p_request_id))) {
      await rpc(db, 'record_payment', { p_invoice_id: invoice.id, p_request_id, p_paid_on: date(10, paymentDay),
        p_amount: decimal(net + vatAmount(net, rate)), p_method: 'bank' });
    }
  }
  const fee = category['Bank charges'];
  await postDraft('manual', 23, 'Komision bankar', [
    line(fee.account_id, fixture.fee, true), line(account['2610'], fixture.fee, false),
  ], fee.id);
  await seal(periods[9]);
  return { company, fixture, scope, partners, category, account, vatCode, activeRate, vatAmount };
}

function completeJob(company, id, draft, lines) {
  const { fields, confidence, category, partner, description, reason } = draft;
  const companyId = sqlId(company);
  const documentId = sqlId(id);
  const values = lines.map((row, index) => `(draft_id, ${companyId}, ${index + 1}, ${sqlId(row.account_id)},
    ${row.partner_id ? sqlId(row.partner_id) : 'null'}, ${row.debit}, ${row.credit}, ${sqlText(description)},
    ${row.vat_code_id ? sqlId(row.vat_code_id) : 'null'}, ${sqlText(row.vat_role)}, 1)`);
  psql('Complete local document job', 'supabase_admin', `
    begin;
    set local role kontix_worker;
    do $draft$
    declare draft_id uuid; final_grp text; job_id uuid;
    begin
      select id into job_id from public.jobs where company_id = ${companyId} and target_id = ${documentId}
        and type = 'read_document' and status = 'queued' for update;
      if exists (select 1 from public.entry_drafts where company_id = ${companyId} and document_id = ${documentId}) then
        return;
      end if;
      if job_id is null then raise exception 'Expected queued job'; end if;
      insert into public.entry_drafts
        (company_id, source, status, entry_date, description, document_id, partner_id, category_id,
         grp, reason, question, unbalanced_reason, ai_fields)
      values (${companyId}, 'ai', 'draft', ${sqlText(fields.date)}, ${sqlText(description)}, ${documentId},
        ${sqlId(partner.id)}, ${sqlId(category.id)}, 'decide', ${sqlText(reason)}, null, null,
        ${sqlText(JSON.stringify({ fields, confidence }))}::jsonb)
      returning id, grp into draft_id, final_grp;
      insert into public.entry_draft_lines
        (draft_id, company_id, line_no, account_id, partner_id, debit, credit, description, vat_code_id, vat_role, confidence)
      values ${values.join(',\n')};
      insert into public.ai_decisions (company_id, draft_id, model_version, fields, confidence, grp, reason)
      values (${companyId}, draft_id, 'freelance-seed', ${sqlText(JSON.stringify(fields))}::jsonb,
        ${sqlText(JSON.stringify(confidence))}::jsonb, final_grp, ${sqlText(reason)});
      update public.jobs set status = 'done', error_code = null, updated_at = now() where id = job_id;
      update public.documents set status = 'waiting' where id = ${documentId} and company_id = ${companyId};
    end;
    $draft$;
    commit;
  `);
}

async function seedDocuments({ db, user }, books) {
  const { fixture, company, scope, partners, category, account, vatCode, activeRate, vatAmount } = books;
  const storage = db.storage.from('documents');
  const ids = [];
  for (const [index, [number, item, net]] of fixture.documents.entries()) {
    const id = stableId(company, number);
    const partner = partners[index + 1];
    const on = date(11, 4 + index * 6);
    const rate = activeRate(on);
    const vat = vatAmount(net, rate);
    const gross = net + vat;
    const pdf = demoPdf([
      'FATURË E BLERJES', `Numri: ${number}`, `Data: ${on.slice(-2)}.11.${year}`,
      `Furnitori: ${partner.name}`, `NUI i furnitorit: ${partner.nui}`,
      `Blerësi: ${fixture.name}`, `NUI i blerësit: ${fixture.nui}`, `1 x ${item}: ${decimal(net)} EUR`,
      ...(rate ? [`TVSH ${rate.rate}%: ${decimal(vat)} EUR`] : []),
      `Gjithsej: ${decimal(gross)} EUR`, 'Pagesa: e papaguar',
    ]);
    const hash = sha256(pdf);
    const existing = await read(number, db.from('documents').select('file_sha256,uploaded_by').eq('id', id));
    if (existing) {
      assert.deepEqual(existing, { file_sha256: hash, uploaded_by: user.id }, `Unexpected document ${number}`);
    } else {
      const path = `${company}/${id}`;
      const objects = await checked('List PDF objects', storage.list(company, { search: id }));
      if (objects.some(({ name }) => name === id)) {
        const saved = await checked('Read existing PDF', storage.download(path));
        assert.equal(sha256(Buffer.from(await saved.arrayBuffer())), hash, `Unexpected PDF contents for ${number}`);
      } else {
        await checked('Upload PDF', storage.upload(path, pdf, { contentType: 'application/pdf', upsert: false }));
      }
      await rpc(db, 'add_document', { p_company_id: company, p_document_id: id,
        p_file_name: `${number}.pdf`, p_file_sha256: hash });
    }
    ids.push(id);
    // A running local AI worker would read the second document.
    if (index !== 0 || await read('Document draft', scope('entry_drafts', 'id').eq('document_id', id))) continue;
    const expense = category[fixture.purchase[0]];
    const total = { vat_rate: rate?.rate ?? '0', net: decimal(net), vat: decimal(vat), gross: decimal(gross) };
    const fields = {
      document_kind: 'invoice', supplier_name: partner.name, supplier_nui: partner.nui, document_number: number,
      date: on, currency: 'EUR', payment_method: null, total_net: total.net, total_vat: total.vat, total_gross: total.gross,
      line_items: [{ description: item, quantity: '1', unit_price: total.net, net: total.net,
        vat_rate: rate?.rate ?? null, vat_amount: rate ? total.vat : null, gross: total.gross }],
      totals_by_rate: [total],
    };
    const confidence = Object.fromEntries(Object.keys(fields).map((key) => [key, 1]));
    const lines = [line(expense.account_id, net, true, null, vatCode?.id, vatCode ? 'base' : null)];
    if (vatCode) lines.push(line(account['4710'], vat, true, null, vatCode.id, 'tax'));
    lines.push(line(account['4010'], gross, false, partner.id));
    completeJob(company, id, { fields, confidence, partner, category: expense,
      description: `${partner.name} ${number}`, reason: 'Kontrollo kategorinë e propozuar për këtë furnitor.' }, lines);
  }
  return ids;
}

async function verify(db, { company, fixture, scope }, ids) {
  const chain = await rpc(db, 'verify_chain', { p_company_id: company });
  assert.equal(chain, null, `${fixture.name}: broken hash chain`);
  const [periods, entries, documents, jobs, drafts, returns] = await Promise.all([
    checked('2026 periods', scope('periods', 'id,month,status').eq('year', year).order('month')),
    checked('Posted entries', scope('journal_entries', 'period_id,source,entry_date')),
    checked('Documents', scope('documents', 'id,status')),
    checked('Document jobs', scope('jobs', 'target_id,status').eq('type', 'read_document')),
    checked('Waiting drafts', scope('entry_drafts', 'id,source,document_id,entry_date,ai_fields').eq('status', 'draft')),
    checked('VAT returns', scope('vat_returns', 'edi_ref')),
  ]);
  assert.deepEqual(returns.map(({ edi_ref }) => edi_ref), fixture.vat ? ['FRL-EDI-2026-10'] : []);
  const monthly = [];
  for (const period of periods) {
    const { month, id, status } = period;
    const posted = entries.filter(({ period_id }) => period_id === id);
    if (month <= 11) assert.equal(status, month <= 10 ? 'sealed' : 'open', `Period ${month}`);
    assert.equal(posted.length, month === 10 ? 6 : 0, `Entry count for month ${month}`);
    if (month > 11) continue;
    const check = await rpc(db, 'period_checklist', { p_period_id: id });
    assert(check.trial_balance_ok && cents(check.debit) === cents(check.credit), `Trial balance for month ${month}`);
    monthly.push({ month, status, posted: posted.length, debit: check.debit, credit: check.credit, VAT: check.vat_filed ? 'filed' : '—' });
  }
  assert.deepEqual(ids.map((id) => documents.find((row) => row.id === id)?.status), ['waiting', 'reading']);
  assert.deepEqual(ids.map((id) => jobs.find((row) => row.target_id === id)?.status), ['done', 'queued']);
  assert.equal(documents.length, 2);
  assert.equal(jobs.length, 2);
  assert.equal(drafts.length, 1);
  const [draft] = drafts;
  assert.equal(draft.document_id, ids[0]);
  assert.equal(draft.source, 'ai');
  assert.equal(draft.entry_date, date(11, 4));
  const [lines, decisions] = await Promise.all([
    checked('Waiting draft lines', scope('entry_draft_lines', 'debit::text,credit::text,vat_role').eq('draft_id', draft.id).order('line_no')),
    checked('AI decision', scope('ai_decisions', 'fields,confidence,grp').eq('draft_id', draft.id)),
  ]);
  const gross = cents(draft.ai_fields.fields.total_gross);
  assert.deepEqual(lines.map(({ vat_role }) => vat_role), fixture.vat ? ['base', 'tax', null] : [null, null]);
  assert(lines.reduce((sum, row) => sum + cents(row.debit), 0n) === gross &&
    lines.reduce((sum, row) => sum + cents(row.credit), 0n) === gross, 'Waiting draft amounts differ from the document');
  assert.deepEqual(decisions, [{ ...draft.ai_fields, grp: 'decide' }]);
  console.log(`${fixture.name} · verify_chain = null`);
  console.table(monthly);
  console.table(ids.map((id) => ({ document: fixture.documents[ids.indexOf(id)][0], status: documents.find((row) => row.id === id).status,
    job: jobs.find((row) => row.target_id === id).status, draft: id === draft.document_id ? decimal(gross) : '—' })));
}

async function main() {
  const env = process.env;
  const api = URL.parse(env.SUPABASE_URL ?? env.NEXT_PUBLIC_SUPABASE_URL ?? '');
  assert(api?.protocol === 'http:' && ['localhost', '127.0.0.1'].includes(api.hostname) &&
    api.href === `${api.origin}/`, 'Supabase URL must be an http://localhost or http://127.0.0.1 origin');
  const password = env.FREELANCE_SEED_PASSWORD ?? '';
  assert(password.length >= 12, 'FREELANCE_SEED_PASSWORD must have at least 12 characters');
  const key = env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY || env.SUPABASE_PUBLISHABLE_KEY;
  const secret = env.SUPABASE_SECRET_KEY || env.NEXT_PUBLIC_SUPABASE_SECRET_KEY;
  assert(key && secret && key !== secret && !key.startsWith('sb_secret_'), 'Set distinct Supabase publishable and secret keys');
  assert.equal(psql('Check local database access', 'postgres', 'select 1;'), '1');
  const options = { auth: { persistSession: false, autoRefreshToken: false },
    global: { fetch: (url, init) => fetch(url, { ...init, redirect: 'error' }) } };
  const admin = createClient(api.origin, secret, options).auth.admin;
  async function signIn({ email, ...metadata }, provision = false) {
    const db = createClient(api.origin, key, options);
    const login = { email, password };
    let result = await db.auth.signInWithPassword(login);
    if (provision && result.error?.code === 'invalid_credentials') {
      const id = psql('Find local auth user', 'postgres', `select id from auth.users where email = ${sqlText(email)};`);
      if (id) {
        sqlId(id);
        await checked('Set fixture password', admin.updateUserById(id, { password }));
      } else {
        await checked('Create fixture account', admin.createUser({
          ...login, email_confirm: true, user_metadata: { ...metadata, locale: 'sq' },
        }));
      }
      result = await db.auth.signInWithPassword(login);
    }
    const { user } = await checked(`Sign in as ${email}`, result);
    return { db, user };
  }

  const [accountant, ...owners] = await Promise.all(accounts.map((account) => signIn(account, true)));
  const companies = [];
  for (const [index, fixture] of fixtures.entries()) {
    const { db } = accountant;
    const found = await read(fixture.name, db.from('companies').select('id,name,vat_registered,vat_number').eq('nui', fixture.nui));
    const vatNumber = fixture.vat ? fixture.nui : null;
    if (found) assert.deepEqual([found.name, found.vat_registered, found.vat_number], [fixture.name, fixture.vat, vatNumber]);
    const company = found?.id ?? await rpc(db, 'create_company', { p_name: fixture.name, p_nui: fixture.nui,
      p_business_kind: fixture.kind, p_vat_registered: fixture.vat, p_vat_number: vatNumber, p_year: year });
    const owner = owners[index];
    const member = await read('CEO membership', owner.db.from('company_members').select('role')
      .eq('company_id', company).eq('user_id', owner.user.id));
    if (!member) psql('Add CEO membership', 'postgres', `insert into public.company_members (company_id, user_id, role)
      values (${sqlId(company)}, ${sqlId(owner.user.id)}, 'owner') on conflict (company_id, user_id) do nothing;`);
    else assert.equal(member.role, 'owner');
    const books = await seedBooks(db, fixture, company);
    await verify(db, books, await seedDocuments(owner, books));
    companies.push(company);
  }

  const access = [];
  for (const [index, account] of accounts.entries()) {
    const { db, user } = await signIn(account);
    const [visible, memberships] = await Promise.all([
      checked('Visible companies', db.from('companies').select('id,name')),
      checked('Visible memberships', db.from('company_members').select('company_id,role').eq('user_id', user.id)),
    ]);
    const expected = [companies, [companies[0]], [companies[1]], []][index];
    assert.deepEqual(visible.map(({ id }) => id).sort(), [...expected].sort(), account.email);
    const role = index === 0 ? 'admin' : 'owner';
    assert.deepEqual(memberships.map(({ company_id, role }) => `${company_id}/${role}`).sort(),
      expected.map((id) => `${id}/${role}`).sort(), account.email);
    access.push({ account: account.email, companies: visible.map(({ name }) => name).sort().join(', ') || '—',
      role: visible.length ? role : '—' });
  }
  console.table(access);
}

main().catch((error) => {
  console.error(`Freelance seed failed: ${error.message}`);
  process.exitCode = 1;
});
