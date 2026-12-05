import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { setTimeout as delay } from 'node:timers/promises';
import { createClient } from '@supabase/supabase-js';

const login = { email: 'biznesi-im@kontix.test', password: process.env.DEMO_SEED_PASSWORD ?? '' };
const ownerName = 'Pronari i Kafesë Dardani';
const companyName = 'Kafe Dardani Sh.p.k.';
const companyNui = '990726801';
const address = 'Rruga e Filxhanit të Kaltër 17, Prishtinë';
const asOf = '2026-11-30';
const openingBank = 460000n;
const openingCash = 65000n;
const date = (month, day) => `2026-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
const sha256 = (value) => createHash('sha256').update(value).digest('hex');
const stableId = (company, key) => {
  const h = sha256(`${company}/demo-biznesi-im/${key}`);
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-4${h.slice(13, 16)}-8${h.slice(17, 20)}-${h.slice(20, 32)}`;
};

function decimal(cents) {
  const digits = (cents < 0n ? -cents : cents).toString().padStart(3, '0');
  return `${cents < 0n ? '-' : ''}${digits.slice(0, -2)}.${digits.slice(-2)}`;
}

function cents(value) {
  const match = /^(-?)(\d+)(?:\.(\d{1,2}))?$/.exec(value);
  assert(match, `Expected a decimal, got ${value}`);
  const [, sign, whole, fraction = ''] = match;
  return BigInt(`${sign}${whole}${fraction.padEnd(2, '0')}`);
}

async function checked(label, request) {
  const { data, error } = await request;
  if (error) throw new Error(`${label}: ${error.code ?? error.statusCode ?? 'request failed'} ${error.message ?? ''}`);
  return data;
}

async function waitFor(label, attempts, read) {
  for (let i = 0; i < attempts; i++) {
    const result = await read();
    if (result) return result;
    await delay(2000);
  }
  throw new Error(label);
}

const localFetch = (url, init) => fetch(url, { ...init, redirect: 'error', signal: AbortSignal.timeout(15000) });

function mailpitOrigin(api, override) {
  if (override === undefined) {
    const port = Number(api.port || (api.protocol === 'https:' ? 443 : 80)) + 3;
    assert(port <= 65535, 'Cannot derive the Mailpit port. Set MAILPIT_URL to the local inbox origin.');
    return `http://${api.hostname}:${port}`;
  }
  const url = new URL(override);
  assert(['http:', 'https:'].includes(url.protocol) && ['127.0.0.1', 'localhost'].includes(url.hostname) &&
    !url.username && !url.password && url.pathname === '/' && !url.search && !url.hash, 'MAILPIT_URL must be a localhost or 127.0.0.1 HTTP(S) origin');
  return url.origin;
}

const authRateLimited = (error) => error?.status === 429 ||
  ['over_email_send_rate_limit', 'over_request_rate_limit'].includes(error?.code);

async function signIn(db, mailpit) {
  const result = await db.auth.signInWithPassword(login);
  if (!result.error) return result.data.user;
  let mayResend = result.error.code === 'email_not_confirmed';
  if (result.error.code === 'invalid_credentials') {
    const signup = await db.auth.signUp({ ...login, options: { data: {
      full_name: ownerName, account_type: 'business', locale: 'sq',
    } } });
    if (signup.data.session) return signup.data.user;
    mayResend = ['user_already_exists', 'email_exists'].includes(signup.error?.code);
    if (!mayResend && !authRateLimited(signup.error)) await checked('Sign up demo user', signup);
  } else if (result.error.code !== 'email_not_confirmed') {
    await checked('Sign in demo user', result);
  }

  // Supabase's local SMTP inbox. Read only this account's message and verify on the configured API.
  const inbox = `${mailpit}/api/v1`;
  const expiredTokens = new Set();
  async function confirmFromInbox() {
    const search = await localFetch(`${inbox}/search?query=${encodeURIComponent(`to:${login.email}`)}`).catch(() => null);
    if (!search?.ok) return false;
    const { messages = [] } = await search.json();
    for (const message of messages.slice(0, 5)) {
      if (!message.To?.some(({ Address }) => Address === login.email)) continue;
      const details = await localFetch(`${inbox}/message/${encodeURIComponent(message.ID)}`);
      if (!details.ok) continue;
      const { Text, HTML } = await details.json();
      const token = /\/auth\/v1\/verify\?token=([\w-]+)&type=signup\b/.exec(`${Text ?? ''}\n${HTML ?? ''}`.replaceAll('&amp;', '&'))?.[1];
      if (!token || expiredTokens.has(token)) continue;
      const { error } = await db.auth.verifyOtp({ token_hash: token, type: 'signup' });
      if (!error) return true;
      if (error.code === 'otp_expired') expiredTokens.add(token);
    }
    return false;
  }

  // Resending can replace the token already in the inbox. Try that email first.
  if (!(await confirmFromInbox())) {
    if (mayResend) {
      const resent = await db.auth.resend({ type: 'signup', email: login.email });
      if (!authRateLimited(resent.error)) await checked('Resend confirmation', resent);
    }
    await waitFor(`Signup confirmation is pending. Confirm the demo address in local Mailpit at ${mailpit} and rerun.`, 15, confirmFromInbox);
  }
  const { user } = await checked('Sign in after confirmation', db.auth.signInWithPassword(login));
  return user;
}

function journalLine(account_id, value, debit, partner_id = null, vat_code_id = null, vat_role = null) {
  return { account_id, partner_id, vat_code_id, vat_role, debit: decimal(debit ? value : 0n), credit: decimal(debit ? 0n : value) };
}

// One-page, text-based invoice for the real document reader. PDF offsets are byte offsets.
function demoPdf(lines) {
  const literal = (line) => line.replace(/[^\x20-\x7e]|[()\\]/g, (char) => `\\${char.charCodeAt(0).toString(8).padStart(3, '0')}`);
  const stream = `BT /F1 13 Tf 52 780 Td 23 TL\n${lines.map((line) => `(${literal(line)}) Tj T*`).join('\n')}\nET\n`;
  const objects = [
    '<< /Type /Catalog /Pages 2 0 R >>',
    '<< /Type /Pages /Kids [3 0 R] /Count 1 >>',
    '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Resources << /Font << /F1 4 0 R >> >> /Contents 5 0 R >>',
    '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>',
    `<< /Length ${Buffer.byteLength(stream)} >>\nstream\n${stream}endstream`,
  ];
  let pdf = '%PDF-1.4\n';
  const xref = objects.map((object, i) => {
    const offset = Buffer.byteLength(pdf);
    pdf += `${i + 1} 0 obj\n${object}\nendobj\n`;
    return `${String(offset).padStart(10, '0')} 00000 n \n`;
  });
  const start = Buffer.byteLength(pdf);
  return Buffer.from(`${pdf}xref\n0 6\n0000000000 65535 f \n${xref.join('')}trailer\n<< /Size 6 /Root 1 0 R >>\nstartxref\n${start}\n%%EOF\n`);
}

async function seed(db, company) {
  const scope = (table, columns = '*') => db.from(table).select(columns).eq('company_id', company);
  const rpc = (name, args) => checked(name, db.rpc(name, args));
  const read = (label, query) => checked(label, query.maybeSingle());
  const insert = (table, fields, columns = 'id') => checked(`Insert ${table}`, db.from(table).insert(fields).select(columns).single());
  const [accounts, postingRows, categoryRows, vatCodes, vatRates, periods] = await Promise.all([
    checked('Accounts', scope('accounts', 'id,code,type')),
    checked('Posting accounts', scope('posting_accounts', 'purpose,account_id')),
    checked('Categories', scope('categories', 'id,label_en,direction,account_id').eq('is_active', true)),
    checked('VAT codes', db.from('vat_codes').select('id,code,vat_rate_code')),
    checked('VAT rates', db.from('vat_rates').select('id,code,rate::text,valid_from,valid_to').order('valid_from', { ascending: false })),
    checked('Periods', scope('periods', 'id,month,status').eq('year', 2026).order('month')),
  ]);
  const posting = Object.fromEntries(postingRows.map((row) => [row.purpose, row.account_id]));
  const chart = Object.fromEntries(accounts.map((row) => [row.id, row]));
  const categories = Object.fromEntries(categoryRows.map((row) => [row.label_en, row]));
  const periodFor = (month) => periods.find((period) => period.month === month);
  const activeRate = (code, on) => {
    const rate = vatRates.find((row) => row.code === code && row.valid_from <= on && (!row.valid_to || row.valid_to >= on));
    assert(rate, `Missing VAT rate ${code} on ${on}`);
    return rate;
  };
  const withVat = (net, rate) => net + (net * cents(rate.rate) + 5000n) / 10000n;
  const partners = {};
  for (const [key, name, nui, kind] of [
    ['studio', 'Studio Lulborë Sh.p.k.', '990726811', 'customer'],
    ['events', 'Takime Yllvjeshtë Sh.p.k.', '990726812', 'customer'],
    ['beans', 'Pjekësia Kokërrqiell Sh.p.k.', '990726821', 'supplier'],
    ['supplies', 'Ambalazh Gjethekaltër Sh.p.k.', '990726822', 'supplier'],
    ['rent', 'Hapësira Gurhënë Sh.p.k.', '990726823', 'supplier'],
    ['power', 'Furnizim Rrymë Lisinor Sh.p.k.', '990726824', 'supplier'],
    ['telecom', 'Rrjeti Dritëverë Sh.p.k.', '990726825', 'supplier'],
    ['service', 'Servis Avullmollë Sh.p.k.', '990726826', 'supplier'],
  ]) {
    partners[key] = await read(`Partner ${nui}`, scope('partners').eq('nui', nui)) ??
      await insert('partners', { company_id: company, name, nui, kind }, 'id,name,nui');
  }
  const bank = await read('Bank account', scope('bank_accounts', 'id').eq('account_id', posting.bank)) ??
    await insert('bank_accounts', { company_id: company, account_id: posting.bank, bank_name: 'Banka Shembull Lisbora' });

  const statement = [];
  const bankMovement = (on, amount, reference, entry = null) => statement.push({ on, amount, reference, entry });
  async function draft(source, on, description, lines, category_id = null, partner_id = null) {
    const existing = await read(description, scope('entry_drafts', 'id,status,entry_id')
      .eq('source', source).eq('entry_date', on).eq('description', description));
    if (existing?.status === 'posted') return existing.entry_id;
    assert(!existing || existing.status === 'draft', `Demo draft was rejected: ${description}`);
    const id = existing?.id ?? await rpc('save_draft', { p_draft: {
      company_id: company, source, entry_date: on, description, category_id, partner_id, lines,
    } });
    return rpc('post_draft', { p_draft_id: id });
  }

  async function plain(on, description, categoryLabel, net, vatCode, method, partnerKey) {
    const category = categories[categoryLabel];
    const partner = partners[partnerKey]?.id ?? null;
    const expense = category.direction === 'in';
    const vat = vatCode ? vatCodes.find((row) => row.code === vatCode) : null;
    if (vatCode) assert(vat, `Missing VAT code ${vatCode}`);
    const gross = vat ? withVat(net, activeRate(vat.vat_rate_code, on)) : net;
    const lines = [journalLine(category.account_id, net, expense, partner, vat?.id, vat ? 'base' : null)];
    if (vat) lines.push(journalLine(posting[expense ? 'vat_input' : 'vat_output'], gross - net, expense, partner, vat.id, 'tax'));
    lines.push(journalLine(posting[method], gross, !expense, partner));
    const reference = `${description} (${on})`;
    const entry = await draft('manual', on, reference, lines, category.id, partner);
    if (method === 'bank') bankMovement(on, expense ? -gross : gross, reference, entry);
  }

  const expectedInvoices = [];
  async function invoice({ kind, partner, number, on, due, description, quantity, price, rateCode, category, paidOn }) {
    // The sales number is replaced by post_invoice, so resume by this fixture's unique partner/date/kind.
    let row = await read(`Invoice ${number}`, scope('invoices', 'id,status').eq('kind', kind)
      .eq('partner_id', partners[partner].id).eq('issue_date', on));
    row ??= await insert('invoices', {
      company_id: company, kind, partner_id: partners[partner].id, number, issue_date: on, due_date: due,
    }, 'id,status');
    const rate = rateCode ? activeRate(rateCode, on) : null;
    const net = quantity * price;
    const gross = rate ? withVat(net, rate) : net;
    if (row.status === 'draft') {
      const line = await read(`Line for ${number}`, scope('invoice_lines', 'id').eq('invoice_id', row.id).eq('line_no', 1));
      if (!line) await insert('invoice_lines', {
        company_id: company, invoice_id: row.id, line_no: 1, description, account_id: categories[category].account_id,
        quantity: quantity.toString(), unit_price: decimal(price), vat_rate_id: rate?.id ?? null, net: decimal(net),
      });
      await rpc('post_invoice', { p_invoice_id: row.id });
    }
    expectedInvoices.push({ id: row.id, kind, due, gross, paid: Boolean(paidOn) });
    if (paidOn) {
      const requestId = stableId(company, `payment/${number}`);
      const payment = await read(`Payment ${number}`, scope('invoice_payments', 'entry_id').eq('request_id', requestId));
      const entry = payment?.entry_id ?? await rpc('record_payment', {
        p_invoice_id: row.id, p_amount: decimal(gross), p_paid_on: paidOn, p_method: 'bank', p_request_id: requestId,
      });
      bankMovement(paidOn, kind === 'sales' ? gross : -gross, `Pagesë ${number}`, entry);
    }
  }

  async function seal(month) {
    const period = periodFor(month);
    if (period.status === 'open') await rpc('seal_period', {
      p_period_id: period.id, p_reason: month < 8 ? 'Periudhë pa aktivitet para hapjes së librave.' : 'Mbyllja mujore e librave demo.',
    });
  }

  for (let month = 1; month < 8; month++) await seal(month);
  const capital = accounts.find((row) => row.code === '3010').id;
  await draft('opening', date(8, 1), `Gjendja fillestare · ${address}`, [
    journalLine(posting.bank, openingBank, true), journalLine(posting.cash, openingCash, true),
    journalLine(capital, openingBank + openingCash, false),
  ]);

  for (const month of [8, 9, 10, 11]) {
    console.log(`Loading or checking ${date(month, 1).slice(0, 7)}`);
    await plain(date(month, 2), 'Qiraja e lokalit', 'Rent', 65000n, 'in_18', 'bank', 'rent');
    await plain(date(month, 6), 'Rryma e lokalit', 'Electricity', 14500n + BigInt(month - 8) * 800n, 'in_8', 'bank', 'power');
    await plain(date(month, 8), 'Peceta, gota dhe materiale pastrimi', 'Other expenses', 12000n, 'in_18', 'cash', 'supplies');
    await plain(date(month, 10), 'Kokrrat e kafesë për banak', 'Raw materials', 32000n, 'in_18', 'cash', 'beans');
    await plain(date(month, 17), 'Interneti i lokalit', 'Telephone and internet', 2800n, 'in_18', 'bank', 'telecom');
    await plain(date(month, 28), 'Pagat e stafit', 'Other expenses', 145000n, null, 'bank');
    for (const [i, day] of [3, 5, 7, 9, 12, 14, 16, 20, 24, 27].entries()) {
      const reduced = i === 4 || i === 8;
      await plain(date(month, day), reduced ? 'Xhiro ditore · qumësht dhe bukë' : 'Xhiro ditore · kafe, çaj dhe ëmbëlsira',
        'Product sales', BigInt(265 + (i * 17 % 85) + (month - 8) * 8) * 100n,
        reduced ? 'out_8' : 'out_18', i % 3 === 0 ? 'cash' : 'bank');
    }
    if (month === 10) await plain(date(month, 19), 'Dëmshpërblim nga sigurimi për xhamin e dëmtuar',
      'Other income', 4500n, null, 'bank');
    await invoice({ kind: 'sales', partner: 'studio', number: `KD-${month}-A`, on: date(month, 11), due: date(month, 25),
      description: 'Kafe dhe ëmbëlsira për punëtori', quantity: 80n, price: 500n, rateCode: 'standard',
      category: 'Product sales', paidOn: date(month, 18) });
    await invoice({ kind: 'sales', partner: 'events', number: `KD-${month}-B`, on: date(month, 22), due: date(month + 1, 12),
      description: 'Pako mëngjesi për takim', quantity: 48n, price: 500n, rateCode: 'standard', category: 'Product sales' });
    await invoice({ kind: 'purchase', partner: 'supplies', number: `AG-${month}-26`, on: date(month, 13), due: date(month, 27),
      description: 'Kuti kartoni dhe gota për marrje me vete', quantity: 10n, price: 1700n, rateCode: 'standard',
      category: 'Other expenses', paidOn: date(month, 21) });
    await invoice({ kind: 'purchase', partner: 'beans', number: `PK-${month}-26`, on: date(month, 23), due: date(month + 1, 10),
      description: 'Kafe e pjekur për furnizimin e radhës (kg)', quantity: 15n, price: 1600n, rateCode: 'standard', category: 'Raw materials' });

    if (month <= 9) {
      const period = periodFor(month);
      const args = { p_period_id: period.id };
      const preview = await rpc('vat_return_preview', args);
      assert(preview.filed || preview.ready, `VAT ${month} cannot be filed: ${JSON.stringify(preview.problems)} (month ended: ${preview.month_ended})`);
      await seal(month);
      if (!preview.filed) await rpc('file_vat_return', { ...args, p_edi_ref: `DEMO-EDI-2026-${month}` });
    }
  }

  await seedWorkerJobs({ db, company, scope, rpc, read, insert, bank, statement, bankMovement, partners, withVat, activeRate });
  await verify({ company, rpc, scope, periodFor, posting, chart, expectedInvoices, statement });
}

async function seedWorkerJobs({ db, company, scope, rpc, read, insert, bank, statement, bankMovement, partners, withVat, activeRate }) {
  async function upload(bucket, id, bytes, contentType) {
    const storage = db.storage.from(bucket);
    const path = `${company}/${id}`;
    const objects = await checked(`List ${bucket} object`, storage.list(company, { search: id }));
    if (objects.some((object) => object.name === id)) {
      const current = await checked(`Read existing ${bucket} object`, storage.download(path));
      assert.equal(sha256(Buffer.from(await current.arrayBuffer())), sha256(bytes), `Existing ${bucket} object has different contents: ${id}`);
    } else {
      await checked(`Upload ${bucket} object`, storage.upload(path, bytes, { contentType, upsert: false }));
    }
  }

  bankMovement(date(11, 26), 9050n, 'Transfertë hyrëse pa referencë');
  bankMovement(date(11, 29), -760n, 'Tarifë bankare për verifikim');
  bankMovement(date(11, 30), -2750n, 'Pagesë me kartelë për verifikim');
  statement.sort((a, b) => a.on.localeCompare(b.on) || a.reference.localeCompare(b.reference, 'en'));
  let balance = openingBank;
  const csv = Buffer.from(['Date;Reference;Amount;Balance', ...statement.map(({ on, amount, reference }) => {
    balance += amount;
    return `${on};${reference};${decimal(amount)};${decimal(balance)}`;
  })].join('\n') + '\n');
  const file_name = 'ekstrakti-demo-2026-08-11.csv';
  const batch = await read('Bank import batch', scope('import_batches', 'id,status').eq('file_name', file_name)) ??
    await insert('import_batches', { company_id: company, kind: 'bank_statement', bank_account_id: bank.id, file_name }, 'id,status');
  if (batch.status === 'uploading') {
    await upload('imports', batch.id, csv, 'text/csv');
    await rpc('queue_import', { p_batch_id: batch.id });
  }

  const docs = [];
  for (const [day, item, net] of [[24, 'Pastrim i mullirit', 3500n], [26, 'Guarnicion për aparatin e kafesë', 2450n], [28, 'Kontroll i pompës së avullit', 4800n]]) {
    const on = date(11, day);
    const number = `SA-DEMO-112${day - 20}`;
    const id = stableId(company, number);
    const rate = activeRate('standard', on);
    const gross = withVat(net, rate);
    const pdf = demoPdf([
      'FATURË E BLERJES', `Numri: ${number}`, `Data: ${day}.11.2026`,
      `Furnitori: ${partners.service.name}`, `NUI i furnitorit: ${partners.service.nui}`,
      `Blerësi: ${companyName}`, `NUI i blerësit: ${companyNui}`, address,
      `1 x ${item}`, `Neto: ${decimal(net)} EUR`, `TVSH ${rate.rate}%: ${decimal(gross - net)} EUR`,
      `Gjithsej: ${decimal(gross)} EUR`, 'Pagesa: e papaguar · afati 15.12.2026',
    ]);
    const hash = sha256(pdf);
    const existing = await read(`Document ${number}`, scope('documents', 'id,file_sha256').eq('id', id));
    if (!existing) {
      await upload('documents', id, pdf, 'application/pdf');
      await rpc('add_document', { p_company_id: company, p_document_id: id, p_file_name: `${number}.pdf`, p_file_sha256: hash });
    } else {
      assert.equal(existing.file_sha256, hash, `Existing document has different contents: ${number}`);
    }
    docs.push(id);
  }

  console.log('Bank import and AI documents queued or already processed. Wake the local worker if it is idle.');
  const finishedBatch = await waitFor('Bank import is still pending. Wake the local worker and rerun the seed.', 75, async () => {
    const row = await read('Bank import status', scope('import_batches', 'status,failure_code,file_sha256').eq('id', batch.id));
    assert(!['failed', 'cancelled'].includes(row.status), `Bank import ${row.status}: ${row.failure_code ?? batch.id}`);
    return ['ready', 'confirmed'].includes(row.status) && row;
  });
  assert.equal(finishedBatch.file_sha256, sha256(csv), 'Worker read a different bank file');
  if (finishedBatch.status === 'ready') {
    const errors = await checked('Import row errors', scope('import_rows', 'row_no,error_code').eq('batch_id', batch.id).not('error_code', 'is', null));
    assert.equal(errors.length, 0, `Bank parser reported row errors: ${JSON.stringify(errors)}`);
    assert.equal(await rpc('confirm_import', { p_batch_id: batch.id }), statement.length, 'Unexpected number of imported bank lines');
  }
  const imported = await checked('Imported bank lines', scope('bank_lines', 'id,reference,status').eq('bank_account_id', bank.id));
  for (const { reference, entry } of statement) {
    const line = imported.find((row) => row.reference === reference);
    assert(line, `Statement line missing: ${reference}`);
    if (entry && line.status !== 'reconciled') await rpc('reconcile_bank_line', { p_bank_line_id: line.id, p_entry_id: entry });
  }

  await waitFor('AI drafts are still pending. Wake the local worker and rerun the seed.', 75, async () => {
    const jobs = await checked('Read-document jobs', scope('jobs', 'target_id,status,error_code').eq('type', 'read_document').in('target_id', docs));
    const failed = jobs.find((job) => job.status === 'failed');
    assert(!failed, `AI document job ${failed?.target_id} failed: ${failed?.error_code ?? 'unknown'} (check the local worker logs)`);
    return jobs.length === docs.length && jobs.every((job) => job.status === 'done');
  });
}

async function verify({ company, rpc, scope, periodFor, posting, chart, expectedInvoices, statement }) {
  const chain = await rpc('verify_chain', { p_company_id: company });
  console.log('verify_chain:', chain === null ? 'OK (null)' : chain);
  assert.equal(chain, null, 'Hash chain verification failed');

  const monthly = [];
  let bank = 0n;
  let cash = 0n;
  for (const month of [8, 9, 10, 11]) {
    const args = { p_period_id: periodFor(month).id };
    const [check, vat, entries, balances] = await Promise.all([
      rpc('period_checklist', args), rpc('vat_return_preview', args),
      checked('Journal entries', scope('journal_entries', 'source,entry_date').eq('period_id', args.p_period_id)),
      checked('Trial balance', scope('account_balances', 'account_id,debit::text,credit::text').eq('period_id', args.p_period_id)),
    ]);
    const closed = month <= 9;
    const balanceOf = (account) => balances.filter((row) => row.account_id === account)
      .reduce((sum, row) => sum + cents(row.debit) - cents(row.credit), 0n);
    bank += balanceOf(posting.bank);
    cash += balanceOf(posting.cash);
    const profit = balances.filter((row) => ['revenue', 'expense'].includes(chart[row.account_id].type))
      .reduce((sum, row) => sum + cents(row.credit) - cents(row.debit), 0n);
    const expectedEntries = month === 8 || month === 10 ? 23 : 22;
    assert.equal(entries.length, expectedEntries, `Unexpected entry count for month ${month}`);
    if (month === 8) assert.equal(entries.filter((row) => row.source === 'opening' && row.entry_date === date(8, 1)).length, 1);
    assert(check.trial_balance_ok && cents(check.debit) > 0n && cents(check.debit) === cents(check.credit), `Trial balance failed for month ${month}`);
    assert.equal(check.status, closed ? 'sealed' : 'open', `Period status for month ${month}`);
    assert.equal(vat.filed, closed, `VAT filing status for month ${month}`);
    assert(vat.problems.length === 0 && cents(vat.vat_due) > 0n, `Expected VAT due without filing problems for month ${month}`);
    assert(bank > 0n && cash > 0n && profit > 0n && profit < 100000n, `Expected positive balances and modest profit for month ${month}`);
    monthly.push({ month, entries: entries.length, debit: check.debit, credit: check.credit, period: check.status,
      VAT: vat.filed ? 'filed' : month === 10 ? 'due' : 'in progress', vatDue: vat.vat_due, cash: decimal(cash), bank: decimal(bank), profit: decimal(profit) });
  }
  console.table(monthly);

  const tables = {
    partners: ['id', 8], manualEntries: ['id', 65, 'journal_entries', 'source', 'manual'],
    payments: ['id', 8, 'invoice_payments'], bankAccounts: ['id', 1, 'bank_accounts'],
    importBatches: ['id', 1, 'import_batches', 'status', 'confirmed'], statements: ['id', 1, 'bank_statements'],
    waitingDocuments: ['id', 3, 'documents', 'status', 'waiting'],
  };
  const counts = { openingEntries: 1, vatReturns: monthly.filter((row) => row.VAT === 'filed').length };
  for (const [name, [columns, expected, table = name, filter, value]] of Object.entries(tables)) {
    const query = scope(table, columns);
    const rows = await checked(name, filter ? query.eq(filter, value) : query);
    assert.equal(rows.length, expected, name);
    counts[name] = rows.length;
  }
  const invoices = await checked('Posted invoices and balances', scope('invoice_open_amounts', 'invoice_id,kind,due_date,gross_total::text,amount_open::text'));
  assert.equal(invoices.length, expectedInvoices.length);
  for (const expected of expectedInvoices) {
    const invoice = invoices.find((row) => row.invoice_id === expected.id);
    assert(invoice && invoice.kind === expected.kind && invoice.due_date === expected.due && cents(invoice.gross_total) === expected.gross &&
      cents(invoice.amount_open) === (expected.paid ? 0n : expected.gross), `Unexpected invoice balance: ${expected.id}`);
  }
  for (const [kind, label] of [['sales', 'Sales'], ['purchase', 'Bills']]) {
    const rows = invoices.filter((row) => row.kind === kind);
    counts[`posted${label}`] = rows.length;
    counts[`paid${label}`] = rows.filter((row) => cents(row.amount_open) === 0n).length;
    counts[`overdue${label}`] = rows.filter((row) => cents(row.amount_open) > 0n && row.due_date < asOf).length;
    counts[`upcoming${label}`] = rows.filter((row) => cents(row.amount_open) > 0n && row.due_date > asOf).length;
    assert(counts[`paid${label}`] && counts[`overdue${label}`] && counts[`upcoming${label}`]);
  }

  const [bankLines, matches, [reconciliation], drafts, decisions] = await Promise.all([
    checked('Bank lines', scope('bank_lines', 'id,reference,status,amount::text')),
    checked('Bank matches', scope('bank_matches', 'bank_line_id,entry_id,posted')),
    checked('Bank reconciliation', scope('bank_reconciliation', 'books_balance::text,difference::text,unreconciled_lines')),
    checked('AI drafts', scope('entry_drafts', 'id,document_id,entry_date,question,unbalanced_reason,lines:entry_draft_lines(debit::text,credit::text)')
      .eq('source', 'ai').eq('status', 'draft').in('grp', ['ask_owner', 'decide'])),
    checked('AI decisions', scope('ai_decisions', 'draft_id').is('approved_by', null)),
  ]);
  assert.equal(bankLines.length, statement.length);
  for (const { reference, amount, entry } of statement) {
    const line = bankLines.find((row) => row.reference === reference);
    assert(line && cents(line.amount) === amount, `Bank line amount for ${reference}`);
    const match = matches.find((row) => row.bank_line_id === line.id);
    if (entry) assert(line.status === 'reconciled' && match?.entry_id === entry && !match.posted, `Bank match for ${reference}`);
    else assert(line.status === 'imported' && !match, `Expected an unmatched line for ${reference}`);
  }
  assert(reconciliation && cents(reconciliation.books_balance) === bank && cents(reconciliation.difference) === 0n && reconciliation.unreconciled_lines === 3,
    'Bank statement does not tie to the ledger plus the unmatched lines');
  counts.bankMatched = matches.length;
  counts.bankUnmatched = bankLines.length - matches.length;

  assert.equal(drafts.length, 3, 'Expected three AI drafts waiting for approval');
  assert.equal(new Set(drafts.map((draft) => draft.document_id)).size, 3, 'Expected one draft per document');
  assert.equal(decisions.length, 3, 'Expected three AI decisions');
  for (const draft of drafts) {
    const debit = draft.lines.reduce((sum, line) => sum + cents(line.debit), 0n);
    const credit = draft.lines.reduce((sum, line) => sum + cents(line.credit), 0n);
    assert(draft.document_id && draft.entry_date.startsWith('2026-11-') && draft.question && !draft.unbalanced_reason &&
      draft.lines.length >= 2 && debit > 0n && debit === credit && decisions.some((decision) => decision.draft_id === draft.id),
    `AI draft ${draft.id} is missing an owner question or balanced November lines`);
  }
  counts.pendingAiDrafts = drafts.length;
  console.table(counts);
}

async function main() {
  assert(login.password.length >= 12, 'Set DEMO_SEED_PASSWORD (at least 12 characters) in the env file: the password of the local demo user');
  const rawUrl = process.env.SUPABASE_URL ?? process.env.NEXT_PUBLIC_SUPABASE_URL;
  assert(rawUrl, 'Set SUPABASE_URL (or NEXT_PUBLIC_SUPABASE_URL) in the env file');
  const url = new URL(rawUrl);
  assert(['http:', 'https:'].includes(url.protocol) && ['127.0.0.1', 'localhost'].includes(url.hostname) &&
    !url.username && !url.password && url.pathname === '/' && !url.search && !url.hash, 'Supabase URL must be a localhost or 127.0.0.1 HTTP(S) origin');
  const mailpit = mailpitOrigin(url, process.env.MAILPIT_URL);
  const key = process.env.SUPABASE_PUBLISHABLE_KEY ?? process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
  assert(key, 'Set SUPABASE_PUBLISHABLE_KEY (or NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY) in the env file');
  const jwtPayload = /^[\w-]+\.([\w-]+)\.[\w-]+$/.exec(key)?.[1];
  const legacyAnon = jwtPayload && JSON.parse(Buffer.from(jwtPayload, 'base64url').toString()).role === 'anon';
  assert(key.startsWith('sb_publishable_') || legacyAnon, 'Use a publishable or legacy anon key');
  const db = createClient(url.origin, key, {
    auth: { persistSession: false, autoRefreshToken: true, detectSessionInUrl: false }, global: { fetch: localFetch },
  });
  try {
    const user = await signIn(db, mailpit);
    const profile = await checked('Demo profile', db.from('profiles').select('account_type,is_platform_admin,accountant_view').eq('id', user.id).single());
    assert(user.email === login.email && profile.account_type === 'business' && !profile.is_platform_admin && !profile.accountant_view,
      'Expected the dedicated own-business demo profile');
    const companies = await checked('Demo user companies', db.from('companies').select('id,name,nui,created_by,vat_registered,business_kind'));
    assert(companies.length <= 1, 'The demo user has more than one company');
    const [existing] = companies;
    if (existing) assert(existing.name === companyName && existing.nui === companyNui && existing.created_by === user.id &&
      existing.vat_registered && existing.business_kind === 'hospitality', 'The existing company does not match the demo');
    const company = existing?.id ?? await checked('Create demo company', db.rpc('create_company', {
      p_name: companyName, p_nui: companyNui, p_business_kind: 'hospitality', p_vat_registered: true,
      p_vat_number: companyNui, p_year: 2026,
    }));
    assert.equal(await checked('Company role', db.rpc('company_role', { p_company_id: company })), 'admin');
    await seed(db, company);
    console.log(`Demo loaded and verified. Sign in at /kycu as ${login.email}.`);
  } finally {
    await db.auth.stopAutoRefresh();
  }
}

main().catch((error) => {
  console.error(`Biznesi im demo stopped: ${error.message}`);
  process.exitCode = 1;
});
