-- #214: the worker compares the NUI on a bill with the company's own. A bill the company issued itself is a
-- sale, so it never becomes a purchase draft. Only this one column more; the worker still changes no company.
grant select (nui) on public.companies to kontix_worker;
