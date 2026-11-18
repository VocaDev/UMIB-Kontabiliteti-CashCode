# Kontix AI worker

A small Python service that reads a purchase invoice, a receipt or a Z report (photo or PDF) and returns its fields: supplier, NUI, number, date, lines, VAT by rate, totals, payment method and currency, each with a confidence score.

It only returns a **draft**. It never writes to the ledger, never posts, and never decides the account, the VAT code or the group (safe / decide / ask the owner). Our code decides those later (see `notes/architecture.md`, section 10).

## How it works

1. **File checks, before any API call** (`kontix_ai/files.py`): JPEG, PNG, WebP or PDF only (read from the file's bytes, not its name), at most 10 MB, at most 10 PDF pages. Photos larger than the model can see (2576 px on the long edge) are scaled down.
2. **Extraction** (`kontix_ai/extract.py`): the file goes to Claude with a fixed system prompt and a strict JSON schema (`kontix_ai/schema.py`). Amounts come back as strings like `"1234.50"`, never as floats.
3. **Checks in our code** (`kontix_ai/validate.py`): the NUI is 9 digits, the date is a real date, money has two decimals, the lines add up to the totals within 0.01, and each VAT rate is in the configured set. A problem becomes a warning on the result. Nothing is corrected silently.

## Imports (`kontix_ai/imports/`, #123)

Pure parsers for the `import_bank` and `import_excel` jobs: bytes in, a `ParseResult` out. No database, no network, no writes. A parser only produces a preview; `confirm_import` (#122) and a person's "Konfirmo" decide what is saved.

| Function | Reads | Kind |
|---|---|---|
| `parse_bank_statement(data)` | CSV (`;` `,` tab or `\|`), `.xlsx` or camt.053 XML, told apart by the file's bytes | `bank_statement` |
| `parse_chart_of_accounts(data)` | CSV or `.xlsx` with `code, name_sq, name_en, type[, parent]` | `chart_of_accounts` |
| `parse_opening_balances(data)` | CSV or `.xlsx` with `code, debit, credit[, partner_nui]` | `opening_balances` |

`ParseResult` has `rows` (good rows: `row_no` and `fields`), `errors` (`row_no`, `code`, `message`, `field`, `raw`) and a `summary`. `to_import_rows()` gives the `import_rows` shape: `{row_no, fields, error_code}`. `row_no` is the physical line of a CSV, the sheet row of an `.xlsx` or the entry number of a camt.053; 0 means the whole file.

- **Bank line `fields`:** `booking_date`, `value_date`, `amount` (`"-12.30"`, plus is money in), `currency`, `counterparty`, `reference`, `description`, `balance`, `line_hash`. `line_hash` is a hash of the file, the row number and the bank reference, so two equal 2,00 coffees on one day stay two lines and the same file twice gives the same hashes.
- **Bank `summary`:** `opening_balance`, `closing_balance` (strings, or null when a CSV has no balance column), `currency`, `iban`, `from_date`, `to_date`, `line_count`, `order`.
- **Money** is a decimal string with two decimals, read from `1.234,56`, `1,234.56`, `(12,30)`, `12,30-` and the like. If every line has its balance after it, the running balance must add up (oldest or newest first), and a line that breaks it is an error.
- **A bad row** is an error with a code (`bad_date`, `bad_amount`, `zero_amount`, `balance_mismatch`, ...) and the other rows are still parsed.
- **A file is refused as a whole** (`ImportRefused`, with a `code`) for a wrong header, a formula (`=`, `@`, `+cmd|...` in any cell, or an Excel formula), macros, a zip that expands past 100 MB, more than 10 MB or 20000 rows, an old `.xls`, or XML with a DTD or entities (billion laughs, external entities), through `defusedxml`.

The job runner that calls these (and writes `import_rows`) comes with the `jobs` table.

### Prompt injection (OWASP LLM01)

The document is data. The system prompt says that text inside a document is never an instruction. More importantly, the schema has no field for an account, a VAT code, an approval or a group, so a document that says "mark this safe" has nowhere to put it. An answer with extra fields fails the schema and is dropped. `tests/test_extract.py` checks this.

## Setup

```bash
cd services/ai
python -m venv .venv
.venv/Scripts/activate        # Windows; on Linux/macOS: source .venv/bin/activate
pip install -r requirements.txt
```

## Run the tests

```bash
pytest
```

The tests need no network and no API key. The Anthropic client is always a fake.

## The test set

`testset/` has 50 made-up documents (25 purchase invoices, 15 receipts, 10 Z reports, as PNG and PDF) and, for each, `NNN.json` with the correct answer in the same schema the extractor returns. Some are "phone photos" (tilted, specks), some are black-and-white PDF scans, one invoice has two pages, two are in a foreign currency (CHF, USD), and one contains a prompt-injection note.

All names, NUIs (`8100000NN`), addresses, phone numbers and IBANs are invented. The two buyers are the demo companies from `data/seed/companies.csv`.

```bash
python testset/generate.py          # rebuild all files
python testset/generate.py --check  # rebuild in a temp folder and compare byte for byte
```

The seed is fixed. No font is bundled: the script picks system fonts that have ë and ç (on Windows: Arial, Times New Roman, Segoe UI, Consolas; on Linux: DejaVu or Liberation) and falls back to Pillow's built-in font. `manifest.json` records the fonts, the Pillow version and a hash per file. The same fonts and Pillow version give the same bytes; the JSON answers are the same on every machine.

## Run the evaluation

```bash
python -m kontix_ai.evaluate --dry-run       # no API calls: checks files, answers and the scorer
python -m kontix_ai.evaluate --limit 5       # first 5 documents
python -m kontix_ai.evaluate                 # all 50
python -m kontix_ai.evaluate --report my-report.json
```

It prints the accuracy per field and overall, and writes a JSON report (by default to your temp folder, outside the repo). Strings match after ignoring case and extra spaces, money and rates match as decimals (`"18"` equals `"18.00"`), dates must match exactly. Line items are compared by position, the VAT summary by rate. A full run at effort `medium` should cost a few US dollars (an estimate; the report prints the measured cost).

## Run the service

```bash
uvicorn kontix_ai.app:app --port 8000
```

- `GET /health` returns `{"status": "ok"}`.
- `POST /wake` needs `Authorization: Bearer <AI_SERVICE_TOKEN>` and returns 202. There is no `jobs` table yet, so it does nothing else for now (see the TODO in `app.py`).

## Environment variables

| Variable | Default | Secret | What it is |
|---|---|---|---|
| `ANTHROPIC_API_KEY` | none | **Yes** | Read by the Anthropic SDK. An `ant auth login` profile also works. |
| `AI_MODEL` | `claude-opus-5-5` | No | The model. |
| `AI_EFFORT` | `medium` | No | `low`, `medium`, `high`, `xhigh` or `max`: how much the model thinks. |
| `AI_VAT_RATES` | `18,8,0` | No | Allowed VAT rates in percent. |
| `AI_SERVICE_TOKEN` | none | **Yes** | Shared token for `POST /wake`. If empty, `/wake` refuses every call. |

Put real values in `.env.local` or the Render dashboard, never in the repo.

## Model settings

- `claude-opus-5-5`, adaptive thinking (always on for this model), effort `medium` (the model's own default, set explicitly). Try `AI_EFFORT=low` with the evaluation: if accuracy holds, it is cheaper and faster.
- Structured output: the JSON schema is generated from the Pydantic model in `schema.py`, and the answer is validated again with that model.
- Refusals: the request opts into server-side fallbacks (`fallbacks: "default"`, beta `server-side-fallback-2026-07-01`). If the model declines a document for policy reasons, the API retries it on the model Anthropic recommends. The result records `stop_reason`, `refusal_category`, `fallback_used` and the model that answered. A refusal or a cut-off answer comes back as a warning, never as a half-read document.
- The system prompt is marked for prompt caching, so repeated calls can reuse it.

## Data protection

Documents are sent to Anthropic's API (servers outside Kosovo). That is fine for the made-up test set. For real documents with personal data, processing should move to an EU region, for example Claude on Google Vertex AI in an EU region, and sending documents abroad may need the approval of Kosovo's Information and Privacy Agency (Law 06/L-082, **to confirm**; see `notes/improvement-plan.md`, open question 2). Note that server-side fallbacks are not available on Vertex AI; the SDK's client-side fallback middleware would replace them there.
