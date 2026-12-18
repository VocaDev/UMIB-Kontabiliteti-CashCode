// The accountant's questions about bank lines (#355), each with a field for the answer: rows for a List on
// the CEO's Përmbledhja, and on the own-business one when an invited accountant asks.
// Relative imports, so vitest can load this file (it has no "@/" alias).
import { answerClientQuestion } from "../../modules/bank/matching-actions";
import type { OwnerBankQuestion } from "../../modules/bank/owner-queries";
import { formatDate } from "../ui/postingDate";
import { QuestionForm } from "./bank-matching-client";
import type { T } from "./i18n";
import { Eur, Row } from "./parts";

export function BankQuestionRows({ questions, companyId, t }: { questions: OwnerBankQuestion[]; companyId: string; t: T }) {
  return questions.map((line) => (
    <Row key={line.id} aside={<Eur value={line.amount} />}>
      <p className="font-medium wrap-anywhere">{line.question}</p>
      <p className="text-sm text-ink-2 wrap-anywhere">
        {[formatDate(line.booking_date), line.counterparty, line.reference].filter(Boolean).join(" · ")}
        {!line.counterparty && !line.reference && <> · {t("ceo.questions.bankLine")}</>}
      </p>
      <QuestionForm companyId={companyId} lineId={line.id} kind="answer" send={answerClientQuestion} />
    </Row>
  ));
}
