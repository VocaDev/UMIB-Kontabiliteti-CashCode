"""Turn a checked extraction into a draft. This is where OUR code decides.

The model only copied fields off the page. The account, the VAT code and the group come
from the company's own data (categories, posting accounts, VAT codes) and from rules here,
never from text on the document. The database still has the last word: a trigger turns
`safe` into `decide` for the cases the architecture lists as "never safe".
"""

from __future__ import annotations

import re
import unicodedata
from datetime import date
from decimal import Decimal

from .config import Settings
from .extract import ExtractionResult
from .repository import Category, CompanyContext, DraftLine, NewDraft, SupplierInfo, VatCode
from .schema import Extraction
from .validate import parse_money

# The fields a wrong read of which would put a wrong amount, date or supplier in the books.
KEY_CONFIDENCE_FIELDS = ("supplier_nui", "date", "currency", "totals_by_rate", "total_gross")

# An electricity bill (#214): the supplier is KEDS or KESCO, or every line is electricity. A line that only
# mentions something electric ("kabllo elektrike") is not one. ë is compared as e.
ELECTRICITY_CATEGORY = "rryma"
_ELECTRICITY_SUPPLIER = re.compile(r"\b(keds|kesco)\b")
_ELECTRICITY_LINE = re.compile(r"\benergji\w* elektrike\b|^(fatura e )?rrym(a|e|es)?\b")

# The other everyday bills whose lines name what was bought, by the category's name. Every line must say the same
# thing, else it stays "Shpenzime të tjera". Rent matters most: only from "Qiraja" does Kontix ask about the 9%
# tax held back. Renting a car or a machine isn't rent of premises. These are proposals: a person still answers.
_LINE_RULES = (
    ("qiraja", re.compile(r"^(?!.*\b(vetur|makin|automjet|autobus|pajisj|skel|printer|kompjuter|laptop|fotokopj)).*\bqira(ja|je|se|ne)?\b")),
    ("reklamat", re.compile(r"\breklam\w*|\bmarketing\w*")),
    ("telefoni dhe interneti", re.compile(r"^(?!.*\b(kabllo|kabell|ruter|router)).*(\binternet(i|it)?\b|\btelefoni (fiks|mobil)\w*)")),
    ("uji", re.compile(r"\bujesjelles\w*|\bfurnizim\w* me uje\b|^(fatura e )?uj(i|it)\b(?! mineral)")),
    ("materiale zyre", re.compile(r"\bleter\w* (foto\w* )?a[345]\b|\bmaterial\w* (per |te )?zyr\w*|\btoner\w*|\bstilolaps\w*")),
    # Things used for years. What goes with them (toner, a repair, a cable, a licence) is an expense of the month.
    ("pajisje", re.compile(r"^(?!.*\b(toner|servis|riparim|mirembajt|qira|kabllo|kabell|licenc|cante|cant|mbajtes|adapter|mbushes))"
                           r".*\b(laptop\w*|kompjuter(i|e|et|a)?|printer(i|e|et|a)?|skaner(i|e|et)?|monitor(i|e|et|a)?|frigorifer\w*|ngrires\w*"
                           r"|kondicioner(i|e|et)?|projektor(i|e|et)?|arke fiskale|makine (kafeje|larese|per kafe)|furre (elektrike|industriale|pjekjeje))\b")),
    ("kontabiliteti dhe sherbime profesionale", re.compile(r"\bsherbim\w* (te )?(kontabilitet|noterial|avokat)\w*|\bkontabiliteti\b")),
)


def _plain(text: str | None) -> str:
    return "".join(c for c in unicodedata.normalize("NFD", (text or "").lower()) if not unicodedata.combining(c)).strip()


def _is_electricity(ex: Extraction) -> bool:
    lines = [_plain(item.description) for item in ex.line_items]
    return bool(_ELECTRICITY_SUPPLIER.search(_plain(ex.supplier_name))) or (bool(lines) and all(map(_ELECTRICITY_LINE.search, lines)))


def _category_name(ex: Extraction) -> str | None:
    """The category the document names by itself, in plain letters, or None."""
    if _is_electricity(ex):
        return ELECTRICITY_CATEGORY
    lines = [_plain(item.description) for item in ex.line_items]
    return next((name for name, rule in _LINE_RULES if lines and all(map(rule.search, lines))), None)


def _is_own_invoice(ex: Extraction, ctx: CompanyContext) -> bool:
    """The issuer is the company itself, so it's one of its sales. A Z report always carries its own NUI."""
    digits = [re.sub(r"\D", "", nui or "") for nui in (ex.supplier_nui, ctx.nui)]
    return ex.document_kind != "z_report" and bool(digits[0]) and digits[0] == digits[1]


class DraftError(Exception):
    """The company's data can't support a draft. `code` goes to the job's error_code."""

    def __init__(self, code: str) -> None:
        super().__init__(code)
        self.code = code


def _pick_category(
    ctx: CompanyContext, supplier: SupplierInfo | None, settings: Settings, ex: Extraction
) -> tuple[Category, bool]:
    """(category, confirmed): what was confirmed for the supplier if anything, else what its lines name (rent, electricity...) or the catch-all."""
    if supplier and supplier.confirmed_account_id:
        same = [c for c in ctx.categories if c.account_id == supplier.confirmed_account_id]
        if same:
            return next((c for c in same if c.id == supplier.confirmed_category_id), same[0]), True
        # An accountant may confirm an account that no category uses: it goes by the account's name.
        return Category(None, supplier.confirmed_account_name, supplier.confirmed_account_id, "", None), True
    name = _category_name(ex)
    named = next((c for c in ctx.categories if _plain(c.label_sq) == name), None)
    if named:
        return named, False
    for category in ctx.categories:
        if category.account_code == settings.fallback_account_code:
            return category, False
    raise DraftError("no_default_category")


def _vat_code_for(rate: Decimal, preferred: VatCode | None, ctx: CompanyContext) -> tuple[VatCode | None, bool]:
    """(code, exact): the preferred code when its rate fits, else any input code of that rate."""
    if preferred is not None and preferred.rate == rate:
        return preferred, True
    # Equipment keeps its own column of the purchase book at the other rate too (IT equipment has 8%).
    invest = preferred is not None and preferred.code.startswith("in_invest_")
    for code in sorted(ctx.input_vat_codes, key=lambda c: (c.code.startswith("in_invest_") != invest, c.code)):
        if code.rate == rate:
            return code, False
    return None, False


def _money(value: Decimal) -> Decimal:
    return value.quantize(Decimal("0.01"))


def _format_amount(value: Decimal | None, currency: str | None) -> str:
    if value is None:
        return "shuma e panjohur"
    return f"{value:.2f}".replace(".", ",") + f" {'€' if currency in (None, 'EUR') else currency}"


def parse_date(value: str | None) -> date | None:
    try:
        return date.fromisoformat(value) if value else None
    except ValueError:
        return None


def build_draft(
    *,
    company_id: str,
    document_id: str,
    result: ExtractionResult,
    ctx: CompanyContext,
    supplier: SupplierInfo | None,
    duplicate: bool,
    settings: Settings,
    today: date,
) -> NewDraft:
    ex = result.extraction
    assert ex is not None  # the caller only builds a draft from a usable extraction
    why: list[str] = []  # Albanian reasons a person must look at this one
    unbalanced: str | None = None

    category, confirmed = _pick_category(ctx, supplier, settings, ex)
    own_invoice = _is_own_invoice(ex, ctx)
    if own_invoice:  # nothing about a purchase is proposed: no supplier, no category, no lines
        supplier, confirmed = None, False
        why.append("NUI i lëshuesit është i kompanisë suaj, ndaj duket faturë shitjeje, regjistrojeni te Shitjet")
    elif not confirmed:
        why.append(f"furnitor i ri ose pa kategori të konfirmuar, kategoria \"{category.label_sq}\" është propozim")
    if result.warnings:
        why.append("leximi ka paralajmërime (" + ", ".join(sorted({w.code for w in result.warnings})) + ")")
    low = [f for f in KEY_CONFIDENCE_FIELDS if getattr(ex.confidence, f) < settings.safe_min_confidence]
    if low:
        why.append("besueshmëri e ulët në " + ", ".join(low))
    if duplicate:
        why.append("mund të jetë dublikat i një dokumenti tjetër")
    if ex.currency != settings.home_currency:
        why.append(f"valuta është {ex.currency or 'e panjohur'}, jo {settings.home_currency}")

    entry_date = parse_date(ex.date)
    if entry_date is None:
        why.append("data nuk u lexua, u vendos data e sotme")
        entry_date = today
    elif (entry_date.year, entry_date.month) < (today.year, today.month):
        why.append("data është në një muaj të mëparshëm")

    # ---- lines: every amount comes from the document, every account from the company ----
    lines: list[DraftLine] = []
    gross_sum: Decimal | None = None
    if own_invoice:
        unbalanced = "own_invoice"
    elif ex.document_kind == "z_report":
        unbalanced = "z_report_not_supported"  # Z reports book sales; they come with step 4 (z_reports)
    else:
        parts: list[tuple[Decimal, Decimal, Decimal]] = []  # (rate, net, vat)
        for total in ex.totals_by_rate:
            net, vat = parse_money(total.net), parse_money(total.vat)
            try:
                rate = Decimal(total.vat_rate)
            except ArithmeticError:
                rate = None  # type: ignore[assignment]
            if net is None or vat is None or rate is None:
                parts = []
                break
            parts.append((rate, net, vat))
        if not parts:
            unbalanced = "amounts_missing"
        elif any(net < 0 or vat < 0 for _, net, vat in parts):
            unbalanced = "negative_amounts"  # a credit note: it needs a person
        elif any(rate not in settings.vat_rates for rate, _, _ in parts):
            unbalanced = "unknown_vat_rate"
        else:
            gross_sum = sum((net + vat for _, net, vat in parts), Decimal("0"))
            stated = parse_money(ex.total_gross)
            if stated is not None and abs(gross_sum - stated) > settings.money_tolerance:
                unbalanced = "totals_mismatch"
    if unbalanced and not own_invoice:
        why.append(f"shumat nuk u kthyen në regjistrim ({unbalanced})")
    elif gross_sum is not None:
        credit_purpose = {"cash": "cash", "card": "bank"}.get(ex.payment_method or "", "payables")
        credit_account = ctx.posting_accounts.get(credit_purpose)
        vat_account = ctx.posting_accounts.get("vat_input")
        if credit_account is None or (ctx.vat_registered and vat_account is None):
            raise DraftError("no_posting_account")
        preferred = category.vat_code
        if confirmed and supplier and ctx.vat_registered:
            remembered = next((c for c in ctx.input_vat_codes if c.id == supplier.confirmed_vat_code_id), None)
            preferred = remembered or preferred
            if remembered is None:  # none last time, or one that isn't for a plain purchase (import, no credit)
                why.append("kodi i TVSH-së i herës së fundit nga ky furnitor nuk vlen këtu")
        label = " ".join(p for p in (ex.supplier_name, ex.document_number) if p) or "Dokument"
        conf = float(min(getattr(ex.confidence, f) for f in KEY_CONFIDENCE_FIELDS))
        for rate, net, vat in parts:
            if not ctx.vat_registered:
                # No input VAT credit: the VAT is part of the cost.
                lines.append(DraftLine(category.account_id, _money(net + vat), Decimal(0), label, confidence=conf))
                continue
            code, exact = _vat_code_for(rate, preferred, ctx)
            if code is None or not exact:
                why.append(f"TVSH {rate}%: kodi është propozim" if code else f"TVSH {rate}%: nuk ka kod të përshtatshëm")
            if net > 0:
                lines.append(DraftLine(category.account_id, _money(net), Decimal(0), label,
                                       code.id if code else None, "base" if code else None, confidence=conf))
            if vat > 0:
                lines.append(DraftLine(vat_account, _money(vat), Decimal(0), label,  # type: ignore[arg-type]
                                       code.id if code else None, "tax" if code else None, confidence=conf))
        owed_to = supplier.partner_id if supplier and credit_purpose == "payables" else None
        lines.append(DraftLine(credit_account, Decimal(0), _money(gross_sum), label, confidence=conf, partner_id=owed_to))
        if sum(l.debit for l in lines) != sum(l.credit for l in lines) or len(lines) < 2:
            lines, unbalanced = [], "amounts_missing"  # should not happen; never offer an unbalanced draft

    total = parse_money(ex.total_gross)
    limit = ctx.safe_limit
    if limit is not None and total is not None and total > limit:
        why.append("shuma kalon kufirin e kompanisë për \"të sigurt\"")

    safe = not why and bool(lines)
    grp = "safe" if safe else ("ask_owner" if ctx.own_business else "decide")
    if safe:
        reason = "Shuma, TVSH dhe data përputhen me dokumentin."
    else:
        reason = "Kërkon kontroll: " + "; ".join(why) + "."
    if confirmed:
        reason = "E njëjta kategori si herën e fundit nga ky furnitor. " + reason
    question = None
    if own_invoice:
        question = "Kjo është faturë shitjeje?"
    elif grp == "ask_owner":
        question = f"{ex.supplier_name or 'Furnitori'}, {_format_amount(total, ex.currency)}: e regjistrojmë te \"{category.label_sq}\"?"

    return NewDraft(
        company_id=company_id,
        document_id=document_id,
        entry_date=entry_date,
        description=" ".join(p for p in (ex.supplier_name, ex.document_number) if p) or "Dokument i lexuar nga AI",
        partner_id=supplier.partner_id if supplier else None,
        category_id=None if own_invoice else category.id,
        grp=grp,
        reason=reason,
        question=question,
        unbalanced_reason=unbalanced,
        ai_fields={"fields": ex.model_dump(mode="json", exclude={"confidence"}), "confidence": ex.confidence.model_dump()},
        lines=lines,
        model_version=result.model_used or result.model_requested,
    )
