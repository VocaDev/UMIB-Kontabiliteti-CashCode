-- Kontix #355: the accountant asks the client about a bank line, and the client's CEO answers
-- (product-spec.md section 3, "Questions to the owner"; architecture.md section 9).
--
-- ask_about_line(bank_line_id, question): admin or accountant. The line goes to 'waiting_owner'.
-- answer_line(bank_line_id, answer): the owner or the admin. The line goes back to 'imported', with the
--   answer kept. Nothing is posted and no balance changes: the accountant then matches the line himself.
--
-- A small table, not columns on bank_lines: a bank line is a fact from the statement, and an answer can
-- lead to a second question. Each question is a row with who and when, so none is ever overwritten.
--
-- Asking twice is refused (KX010) while a question waits, so the CEO never answers a question that was
-- changed under him. After the answer the accountant may ask again.
--
-- Errors: KX006 an unknown line, another company's or a role that may not do this; KX007 an empty text or
-- one above 500 characters; KX010 asking about a matched line or one that waits already, or answering a
-- line that isn't waiting (answered already, or matched meanwhile). No new code.
--
-- 'waiting_owner' is an open line everywhere: reconcile_bank_line, suggest_bank_matches,
-- bank_reconciliation, period_checklist and firm_workload all test status against 'reconciled' only, so
-- none of them changes. The accountant may match a line that waits; its question then stays unanswered in
-- the history and leaves the CEO's list, which reads the line's status.

-- So the question and its line are always of the same company.
alter table public.bank_lines add constraint bank_lines_id_company_key unique (id, company_id);

create table public.bank_line_questions (
  id           uuid primary key default gen_random_uuid(),
  company_id   uuid not null references public.companies (id),
  bank_line_id uuid not null,
  question     text not null check (btrim(question) <> '' and char_length(question) <= 500),
  asked_by     uuid not null,  -- no foreign key, like audit_log: the question outlives a deleted user
  asked_at     timestamptz not null default now(),
  answer       text check (btrim(answer) <> '' and char_length(answer) <= 500),
  answered_by  uuid,
  answered_at  timestamptz,
  foreign key (bank_line_id, company_id) references public.bank_lines (id, company_id),
  check (num_nonnulls(answer, answered_by, answered_at) in (0, 3))
);
create index bank_line_questions_line_idx on public.bank_line_questions (bank_line_id, company_id);
create index bank_line_questions_company_idx on public.bank_line_questions (company_id);
-- One waiting question per line
create unique index bank_line_questions_waiting_idx on public.bank_line_questions (bank_line_id) where answer is null;

-- Members read. Only the two functions write: a new question, and once the three columns of its answer.
alter table public.bank_line_questions enable row level security;
revoke all on public.bank_line_questions from public, anon, authenticated, service_role;
grant select on public.bank_line_questions to authenticated;
create policy "read own companies" on public.bank_line_questions
  for select to authenticated using (public.company_role(company_id) is not null);
grant select, insert, update (answer, answered_by, answered_at) on public.bank_line_questions to ledger_owner;
create policy "ledger functions" on public.bank_line_questions
  for all to ledger_owner using (true) with check (true);

-- ---------------------------------------------------------------------------
-- ask_about_line: returns the question's id.
-- ---------------------------------------------------------------------------
create function public.ask_about_line(p_bank_line_id uuid, p_question text)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_line public.bank_lines;
  v_user uuid := public.current_user_id();
  v_text text := btrim(p_question);
  v_id   uuid;
begin
  -- Locked like in reconcile_bank_line, so a match at the same time is seen here, or waits.
  select * into v_line from public.bank_lines b where b.id = p_bank_line_id for update;
  if v_line.id is null or coalesce(public.company_role(v_line.company_id), '') not in ('admin', 'accountant') then
    raise exception 'KX006';
  end if;
  if coalesce(char_length(v_text), 0) not between 1 and 500 then
    raise exception 'KX007';
  end if;
  if v_line.status in ('reconciled', 'waiting_owner') then
    raise exception 'KX010';
  end if;

  insert into public.bank_line_questions (company_id, bank_line_id, question, asked_by)
  values (v_line.company_id, v_line.id, v_text, v_user)
  returning id into v_id;
  update public.bank_lines set status = 'waiting_owner' where id = v_line.id;
  insert into public.audit_log (company_id, user_id, actor, action, entity, entity_id, data)
  values (v_line.company_id, v_user, 'user', 'ask_about_line', 'bank_lines', v_line.id,
    jsonb_build_object('question_id', v_id));
  return v_id;
end;
$$;

-- ---------------------------------------------------------------------------
-- answer_line: answers the question that waits on the line.
-- ---------------------------------------------------------------------------
create function public.answer_line(p_bank_line_id uuid, p_answer text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_line public.bank_lines;
  v_user uuid := public.current_user_id();
  v_text text := btrim(p_answer);
  v_id   uuid;
begin
  select * into v_line from public.bank_lines b where b.id = p_bank_line_id for update;
  if v_line.id is null or coalesce(public.company_role(v_line.company_id), '') not in ('admin', 'owner') then
    raise exception 'KX006';
  end if;
  if coalesce(char_length(v_text), 0) not between 1 and 500 then
    raise exception 'KX007';
  end if;
  if v_line.status <> 'waiting_owner' then
    raise exception 'KX010';
  end if;

  update public.bank_line_questions q set answer = v_text, answered_by = v_user, answered_at = now()
  where q.bank_line_id = v_line.id and q.answer is null
  returning q.id into v_id;
  if v_id is null then
    raise exception 'KX010';
  end if;
  update public.bank_lines set status = 'imported' where id = v_line.id;
  insert into public.audit_log (company_id, user_id, actor, action, entity, entity_id, data)
  values (v_line.company_id, v_user, 'user', 'answer_line', 'bank_lines', v_line.id,
    jsonb_build_object('question_id', v_id));
end;
$$;

alter function public.ask_about_line(uuid, text) owner to ledger_owner;
alter function public.answer_line(uuid, text) owner to ledger_owner;
revoke all on function public.ask_about_line(uuid, text), public.answer_line(uuid, text) from public, anon, service_role;
grant execute on function public.ask_about_line(uuid, text), public.answer_line(uuid, text) to authenticated;
