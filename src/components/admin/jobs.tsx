// Punët në sfond (#243): the jobs with their status and error code, and "Provo përsëri" on a failed one.
// A job holds ids and codes only, so nothing from a company's documents can show here.
import { serverT } from "@/components/business/i18n";
import { Note, PageHeader } from "@/components/business/parts";
import type { MessageKey } from "@/components/shell/messages";
import { SelectField, StatusTag, type Tone } from "@/components/ui";
import { JOB_STATUSES, JOB_TYPES, listJobs, requirePlatformAdmin, type JobStatus } from "@/modules/admin";
import { AdminTable, FilterForm, Pager, TwoLines, formatMoment } from "./parts";
import { RetryButton } from "./retry-button";

const TONES: Record<JobStatus, Tone> = { queued: "warn", running: "info", done: "ok", failed: "bad" };
type Filters = Omit<Parameters<typeof listJobs>[1], "page">;

export async function JobsScreen({ status, type, page }: Filters & { page: number }) {
  const db = await requirePlatformAdmin();
  const [{ t }, { rows, more }] = await Promise.all([serverT(), listJobs(db, { status, type, page })]);
  const statusName = (value: string) => t(`admin.jobs.status.${value}` as MessageKey);
  const typeName = (value: string) => t(`admin.jobs.type.${value}` as MessageKey);
  const filtered = Boolean(status || type);
  return (
    <>
      <PageHeader title={t("nav.backgroundJobs")} lede={t("admin.jobs.lede")} />
      <Note>{t("admin.note")}</Note>
      <FilterForm path="/background-jobs" label={t("nav.backgroundJobs")} submit={t("admin.filter")} active={filtered} t={t}>
        <div className="sm:w-48">
          <SelectField key={`status-${status}`} label={t("admin.jobs.status")} name="status" defaultValue={status ?? ""} placeholder={t("admin.all")}
            options={JOB_STATUSES.map((value) => ({ value, label: statusName(value) }))} />
        </div>
        <div className="sm:w-64">
          <SelectField key={`type-${type}`} label={t("admin.jobs.job")} name="type" defaultValue={type ?? ""} placeholder={t("admin.all")}
            options={JOB_TYPES.map((value) => ({ value, label: typeName(value) }))} />
        </div>
      </FilterForm>
      <AdminTable caption={t("nav.backgroundJobs")} rows={rows} rowKey={(job) => job.id} empty={t(filtered ? "admin.noMatch" : "admin.jobs.none")} columns={[
        { header: t("admin.jobs.job"), cell: (job) => (
          <div id={`job-${job.id}`}><TwoLines title={typeName(job.export_kind ? `${job.type}.${job.export_kind}` : job.type)} sub={job.company_name} /></div>
        ) },
        { header: t("admin.jobs.status"), cell: (job) => <StatusTag tone={TONES[job.status as JobStatus]}>{statusName(job.status)}</StatusTag> },
        { header: t("admin.jobs.created"), cell: (job) => formatMoment(job.created_at) },
        { header: t("admin.jobs.updated"), cell: (job) => formatMoment(job.updated_at) },
        { header: t("admin.jobs.attempts"), number: true, cell: (job) => job.attempts },
        { header: t("admin.jobs.errorCode"), cell: (job) => job.error_code
          ? <code className="font-mono text-[13px]">{job.error_code}</code>
          : <span className="text-ink-3">{t("admin.jobs.noError")}</span> },
        { header: t("admin.jobs.action"), cell: (job) => job.status === "failed" && <RetryButton jobId={job.id} describedBy={`job-${job.id}`} /> },
      ]} />
      <Pager path="/background-jobs" params={{ status, type }} page={page} more={more} t={t} />
    </>
  );
}
