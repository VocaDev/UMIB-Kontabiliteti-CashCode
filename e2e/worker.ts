// What the Python jobs would do, for the E2E database. CI starts no AI service, so a document or a
// statement uploaded through the screens waits with its job queued. These helpers finish that job
// as the worker would, as `kontix_worker` (the way completeJob in data/seed/freelance.mjs does), so
// the draft or the rows go through the same rights and checks as real ones. Everything else in a
// flow goes through the screens. Only for the isolated E2E stack of e2e/global-setup.ts.
import { spawnSync } from "node:child_process";
import { createHash } from "node:crypto";

const ARBERIA_NUI = "300123456";

function psql(label: string, user: "supabase_admin", sql: string): string {
  const container = process.env.KONTIX_E2E_DB_CONTAINER;
  if (!container || !/^[a-zA-Z0-9][a-zA-Z0-9_.-]*$/.test(container)) throw new Error("The E2E database container is not known.");
  const result = spawnSync("docker", ["exec", "-i", container, "psql", "-XqAt", "-U", user, "-d", "postgres", "-v", "ON_ERROR_STOP=1"],
    { input: sql, encoding: "utf8", timeout: 30_000, windowsHide: true });
  if (result.error || result.status !== 0) {
    const code = /ERROR:\s+([A-Z0-9]{5}|.{0,120})/.exec(result.stderr ?? "")?.[1] ?? result.status;
    throw new Error(`${label} failed (${code}).`);
  }
  return result.stdout.trim();
}

/** A SQL string literal. The values come from the specs, but they are quoted all the same. */
const text = (value: string) => `'${value.replaceAll("'", "''")}'`;
const UUID = /^[\da-f]{8}-(?:[\da-f]{4}-){3}[\da-f]{12}$/;

/** Reads the ids a job needs, as the database owner (a read only); the writes then run as kontix_worker. */
function ids<K extends string>(label: string, names: readonly K[], sql: string): Record<K, string> {
  const values = psql(label, "supabase_admin", sql).split("|");
  if (values.length !== names.length || !values.every((value) => UUID.test(value))) throw new Error(`${label}: not found.`);
  return Object.fromEntries(names.map((name, i) => [name, values[i]])) as Record<K, string>;
}
const money = (cents: number) => (cents / 100).toFixed(2);

/**
 * The document job (read_document) for the file just uploaded to Arberia Tech: a waiting AI draft from
 * Metro Office Solutions, grp "decide" (or "safe"), with balanced lines (the category's account against 4010), and
 * the document set to "waiting". `documentNo` is what the card is found by.
 */
export function finishDocument({ fileName, documentNo, date, grossCents, grp = "decide" }: {
  fileName: string; documentNo: string; date: string; grossCents: number;
  /** "safe" for a draft "Mirato të sigurtat" may post (Për miratim, #181). */
  grp?: "safe" | "decide";
}) {
  const gross = money(grossCents);
  const fields = {
    document_kind: "invoice", supplier_name: "Metro Office Solutions", supplier_nui: null, document_number: documentNo,
    date, currency: "EUR", payment_method: null, total_net: gross, total_vat: "0.00", total_gross: gross,
    line_items: [{ description: "Materiale zyre", quantity: "1", unit_price: gross, net: gross, vat_rate: null, vat_amount: null, gross }],
    totals_by_rate: [{ vat_rate: "0", net: gross, vat: "0.00", gross }],
  };
  const confidence = Object.fromEntries(Object.keys(fields).map((key) => [key, 1]));
  const description = `Metro Office Solutions ${documentNo}`;
  const reason = grp === "safe" ? "E njëjta kategori si faturat e mëparshme të këtij furnitori."
    : "Kontrollo kategorinë e propozuar për këtë furnitor.";
  const id = ids("Finding the uploaded document", ["company", "document", "job", "partner", "category", "expense", "payable"] as const, `
    with c as (select id from public.companies where nui = '${ARBERIA_NUI}'),
    d as (select d.id from public.documents d, c where d.company_id = c.id and d.file_name = ${text(fileName)}
          order by d.created_at desc limit 1)
    select concat_ws('|', c.id, d.id,
      (select j.id from public.jobs j where j.company_id = c.id and j.target_id = d.id and j.type = 'read_document' and j.status = 'queued'),
      (select p.id from public.partners p where p.company_id = c.id and p.name = 'Metro Office Solutions'),
      (select g.id from public.categories g where g.company_id = c.id and g.direction = 'in' and g.label_sq = 'Materiale zyre'),
      (select g.account_id from public.categories g where g.company_id = c.id and g.direction = 'in' and g.label_sq = 'Materiale zyre'),
      (select a.id from public.accounts a where a.company_id = c.id and a.code = '4010'))
    from c, d;
  `);
  psql("Finishing the document job", "supabase_admin", `
    begin;
    set local role kontix_worker;
    do $draft$
    declare v_draft uuid;
    begin
      insert into public.entry_drafts (company_id, source, status, entry_date, description, document_id, partner_id,
        category_id, grp, reason, ai_fields)
      values ('${id.company}', 'ai', 'draft', ${text(date)}, ${text(description)}, '${id.document}', '${id.partner}',
        '${id.category}', '${grp}', ${text(reason)}, ${text(JSON.stringify({ fields, confidence }))}::jsonb)
      returning id into v_draft;
      insert into public.entry_draft_lines (draft_id, company_id, line_no, account_id, partner_id, debit, credit, description, confidence)
      values (v_draft, '${id.company}', 1, '${id.expense}', null, ${gross}, 0, ${text(description)}, 1),
             (v_draft, '${id.company}', 2, '${id.payable}', '${id.partner}', 0, ${gross}, ${text(description)}, 1);
      insert into public.ai_decisions (company_id, draft_id, model_version, fields, confidence, grp, reason)
      values ('${id.company}', v_draft, 'e2e-worker', ${text(JSON.stringify(fields))}::jsonb,
        ${text(JSON.stringify(confidence))}::jsonb, '${grp}', ${text(reason)});
      update public.jobs set status = 'done', error_code = null, updated_at = now() where id = '${id.job}';
      update public.documents set status = 'waiting' where id = '${id.document}' and company_id = '${id.company}';
    end;
    $draft$;
    commit;
  `);
}

export type StatementLine = { date: string; amountCents: number; counterparty: string; reference: string; description: string };

/** The statement CSV in the sample's columns (src/modules/io/fixtures/bank-statement.csv), oldest first. */
export function statementCsv(lines: StatementLine[], openingCents: number) {
  let balance = openingCents;
  const rows = lines.map((line) => {
    balance += line.amountCents;
    const day = line.date.split("-").reverse().join(".");
    const amount = (cents: number) => money(cents).replace(".", ",");
    return [day, day, line.description, line.counterparty, line.reference, amount(line.amountCents), amount(balance)].join(";");
  });
  return ["Data;Data e valutës;Përshkrimi;Emri i partnerit;Referenca;Shuma;Gjendja", ...rows].join("\r\n") + "\r\n";
}

/** What the books hold on Arberia's first bank account now, in cents, so the statement can open from it. */
export function bankBookCents(): number {
  const value = psql("Reading the bank's book balance", "supabase_admin", `
    select coalesce(min(r.books_balance), 0)::text from public.bank_reconciliation r
    join public.companies c on c.id = r.company_id where c.nui = '${ARBERIA_NUI}';
  `);
  return Math.round(Number(value) * 100);
}

/**
 * The import job (import_bank) for the statement just uploaded: the rows in the parser's field shape
 * (src/modules/io/fixtures/bank-statement.parsed.json), the batch "ready" with its summary and the file's
 * hash, and the job "done". The screen then shows the preview, and "Konfirmo" runs confirm_import.
 */
export function finishImport({ fileName, csv, lines, openingCents, companyNui = ARBERIA_NUI }: {
  fileName: string; csv: string; lines: StatementLine[]; openingCents: number;
  /** The company of the statement, when it isn't Arberia Tech (a freelancer's client). */
  companyNui?: string;
}) {
  if (!/^\d{9}$/.test(companyNui)) throw new Error("Invalid local test NUI");
  const sha = createHash("sha256").update(csv, "utf8").digest("hex");
  let balance = openingCents;
  const rows = lines.map((line, index) => {
    balance += line.amountCents;
    return {
      row_no: index + 2,
      fields: {
        booking_date: line.date, value_date: line.date, amount: money(line.amountCents), currency: "EUR",
        counterparty: line.counterparty, reference: line.reference, description: line.description, balance: money(balance),
        line_hash: createHash("sha256").update(`${sha}:${index + 2}:${line.reference}`).digest("hex"),
      },
      error_code: null,
    };
  });
  const dates = lines.map((line) => line.date).sort();
  const summary = {
    opening_balance: money(openingCents), closing_balance: money(balance), currency: "EUR", iban: null,
    from_date: dates[0], to_date: dates.at(-1), line_count: lines.length, order: "oldest_first",
  };
  const id = ids("Finding the uploaded statement", ["company", "batch", "job"] as const, `
    with c as (select id from public.companies where nui = '${companyNui}'),
    b as (select b.id from public.import_batches b, c where b.company_id = c.id and b.file_name = ${text(fileName)}
          and b.status in ('uploading', 'reading') order by b.created_at desc limit 1)
    select concat_ws('|', c.id, b.id,
      (select j.id from public.jobs j where j.company_id = c.id and j.target_id = b.id and j.type = 'import_bank' and j.status = 'queued'))
    from c, b;
  `);
  psql("Finishing the import job", "supabase_admin", `
    begin;
    set local role kontix_worker;
    update public.import_batches set status = 'reading' where id = '${id.batch}' and company_id = '${id.company}';
    insert into public.import_rows (batch_id, company_id, row_no, fields, error_code)
    select '${id.batch}', '${id.company}', r.row_no, r.fields, r.error_code
    from jsonb_to_recordset(${text(JSON.stringify(rows))}::jsonb) as r(row_no int, fields jsonb, error_code text);
    update public.import_batches set status = 'ready', failure_code = null,
      summary = ${text(JSON.stringify(summary))}::jsonb, file_sha256 = '${sha}'
    where id = '${id.batch}' and company_id = '${id.company}';
    update public.jobs set status = 'done', error_code = null, updated_at = now() where id = '${id.job}';
    commit;
  `);
}

/** A one-page PDF, different on every run, as the same file twice in one company is refused. */
export function smallPdf(text: string) {
  const stream = `BT /F1 12 Tf 40 760 Td (${text}) Tj ET`;
  const objects = [
    "<< /Type /Catalog /Pages 2 0 R >>",
    "<< /Type /Pages /Kids [3 0 R] /Count 1 >>",
    "<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Contents 4 0 R /Resources << /Font << /F1 5 0 R >> >> >>",
    `<< /Length ${stream.length} >>\nstream\n${stream}\nendstream`,
    "<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>",
  ];
  let body = "%PDF-1.4\n";
  const offsets = objects.map((object, i) => {
    const at = body.length;
    body += `${i + 1} 0 obj\n${object}\nendobj\n`;
    return at;
  });
  const xref = body.length;
  body += `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n${offsets.map((o) => `${String(o).padStart(10, "0")} 00000 n \n`).join("")}`;
  body += `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF\n`;
  return Buffer.from(body, "latin1");
}

/**
 * The document job (read_document) for the file just uploaded to Arberia Tech, when the reading fails: one
 * AI read counted for today, the job "failed" with its error code and the document "rejected", as fail_job
 * and reserve_usage of services/ai do.
 */
export function failDocument({ fileName, errorCode }: { fileName: string; errorCode: string }) {
  const id = ids("Finding the uploaded document", ["company", "document", "job"] as const, `
    select concat_ws('|', c.id, d.id, j.id) from public.companies c
    join public.documents d on d.company_id = c.id and d.file_name = ${text(fileName)}
    join public.jobs j on j.company_id = c.id and j.target_id = d.id and j.type = 'read_document' and j.status = 'queued'
    where c.nui = '${ARBERIA_NUI}';
  `);
  psql("Failing the document job", "supabase_admin", `
    begin;
    set local role kontix_worker;
    insert into public.ai_usage as u (company_id, day, count) values ('${id.company}', current_date, 1)
      on conflict (company_id, day) do update set count = u.count + 1;
    update public.jobs set status = 'failed', attempts = attempts + 1, error_code = ${text(errorCode)}, updated_at = now() where id = '${id.job}';
    update public.documents set status = 'rejected' where id = '${id.document}' and company_id = '${id.company}';
    commit;
  `);
}

// The import_excel worker for a real uploaded opening-balances CSV. The test supplies only
// parser-shaped fields for this small file; confirmation still runs the actual database RPC.
export function finishOpeningImport({ companyNui, fileName, csv }: { companyNui: string; fileName: string; csv: string }) {
  if (!/^\d{9}$/.test(companyNui)) throw new Error("Invalid local test NUI");
  const rows = csv.trim().split(/\r?\n/).slice(1).map((line, index) => {
    const [code, debit, credit, partner_nui] = line.split(",");
    return { row_no: index + 2, fields: { code, debit: debit || "0.00", credit: credit || "0.00", partner_nui: partner_nui || null }, error_code: null };
  });
  const id = ids("Opening balances import job", ["company", "batch", "job"] as const, `
    with c as (select id from public.companies where nui = ${text(companyNui)}),
    b as (select b.id from public.import_batches b, c where b.company_id=c.id and b.file_name=${text(fileName)}
          and b.status in ('uploading','reading') order by b.created_at desc limit 1)
    select concat_ws('|', c.id, b.id, (select j.id from public.jobs j where j.company_id=c.id and j.target_id=b.id
      and j.type='import_excel' and j.status='queued')) from c,b;
  `);
  const sha = createHash("sha256").update(csv, "utf8").digest("hex");
  psql("Finishing the opening balances import job", "supabase_admin", `
    begin;
    set local role kontix_worker;
    update public.import_batches set status='reading' where id='${id.batch}' and company_id='${id.company}';
    insert into public.import_rows (batch_id,company_id,row_no,fields,error_code)
    select '${id.batch}','${id.company}',r.row_no,r.fields,r.error_code
    from jsonb_to_recordset(${text(JSON.stringify(rows))}::jsonb) as r(row_no int, fields jsonb, error_code text);
    update public.import_batches set status='ready',failure_code=null,summary='{}'::jsonb,file_sha256='${sha}'
    where id='${id.batch}' and company_id='${id.company}';
    update public.jobs set status='done',error_code=null,updated_at=now() where id='${id.job}';
    commit;
  `);
}

/**
 * The months a business would have lived through last year, for the year-close flow (#238): last year's twelve
 * months, a sale of 1 000.10 in March and rent of 300.05 in April (cash), and January to October sealed by
 * the company's admin through seal_period, with all its checks. November, December and the close are left to
 * the screens. create_company only opens this year and the next, so no screen can go back to last year.
 */
export function liveLastYear({ companyNui, year }: { companyNui: string; year: number }) {
  if (!/^\d{9}$/.test(companyNui) || !Number.isInteger(year)) throw new Error("Invalid local test company or year");
  psql("Preparing last year's months", "supabase_admin", `
    begin;
    do $year$
    declare
      v_company uuid := (select id from public.companies where nui = '${companyNui}');
      v_admin uuid := (select user_id from public.company_members where company_id = v_company and role = 'admin');
      v_month record;
    begin
      perform set_config('request.jwt.claims', json_build_object('sub', v_admin)::text, true);
      perform public.year_open_periods(v_company, ${year});
      perform public.post_entry(v_company, make_date(${year}, 3, 10), 'Shitje e vitit të kaluar', jsonb_build_array(
        jsonb_build_object('account_id', (select id from public.accounts where company_id = v_company and code = '2650'), 'debit', '1000.10'),
        jsonb_build_object('account_id', (select id from public.accounts where company_id = v_company and code = '7010'), 'credit', '1000.10')));
      perform public.post_entry(v_company, make_date(${year}, 4, 10), 'Qiraja e vitit të kaluar', jsonb_build_array(
        jsonb_build_object('account_id', (select id from public.accounts where company_id = v_company and code = '6020'), 'debit', '300.05'),
        jsonb_build_object('account_id', (select id from public.accounts where company_id = v_company and code = '2650'), 'credit', '300.05')));
      for v_month in select id from public.periods where company_id = v_company and year = ${year} and month <= 10 order by month loop
        perform public.seal_period(v_month.id, 'Muaji u kontrollua');
      end loop;
    end;
    $year$;
    commit;
  `);
}
