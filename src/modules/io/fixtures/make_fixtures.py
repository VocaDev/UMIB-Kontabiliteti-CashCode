"""Writes the parser's output (#138) for the io fixtures. Run from the repo root:
    python src/modules/io/fixtures/make_fixtures.py .

It writes import_rows (as to_import_rows gives
them, the shape #122 stores) and the summary. The TS tests read these JSON files."""
import json, sys
root = sys.argv[1]
sys.path.insert(0, f"{root}/services/ai")
from kontix_ai.imports.bank import parse_bank_statement
from kontix_ai.imports.accounts import parse_chart_of_accounts
d = f"{root}/src/modules/io/fixtures"
for name, fn in (("bank-statement", parse_bank_statement), ("chart-of-accounts", parse_chart_of_accounts)):
    r = fn(open(f"{d}/{name}.csv", "rb").read())
    out = {"kind": r.kind, "import_rows": r.to_import_rows(), "summary": r.summary}
    open(f"{d}/{name}.parsed.json", "w", encoding="utf-8", newline="\n").write(json.dumps(out, ensure_ascii=False, indent=2) + "\n")
print("ok")
