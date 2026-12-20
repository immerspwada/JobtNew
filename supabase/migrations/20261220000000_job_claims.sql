-- Jobs the admin posts for a shop that has no account yet.
-- job_claims keeps the shop's contact (never public) and a one-time link the shop uses to take the job over.
create table if not exists public.job_claims (
  job_id text primary key references public.jobs(id) on delete cascade,
  contact_name text not null default '' check (char_length(contact_name) <= 120),
  phone text not null check (phone ~ '^[0-9]{9,10}$'),
  province text not null check (province in ('นราธิวาส', 'ยะลา', 'ปัตตานี')),
  token_hash text unique,          -- sha256 of the link's token; the token itself is never stored
  link_expires_at timestamptz,
  fails int not null default 0,    -- wrong phone digits; the link locks at 5
  claimed_by uuid references auth.users(id) on delete set null,
  claimed_at timestamptz,
  created_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now()
);
create index if not exists job_claims_claimed_by_idx on public.job_claims(claimed_by);
create index if not exists job_claims_created_by_idx on public.job_claims(created_by);
alter table public.job_claims enable row level security;
revoke all on public.job_claims from anon, authenticated; -- server only

-- All or nothing: checks the link, makes the shop if needed, hands the job over.
-- The caller becomes able to read applicants' details, so the link alone is not enough: the last 4 digits
-- of the phone the admin wrote down must match too.
create or replace function public.claim_job(p_token_hash text, p_uid uuid, p_last4 text)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  c job_claims%rowtype;
  j jobs%rowtype;
  e employers%rowtype;
begin
  select * into c from job_claims where token_hash = p_token_hash for update;
  if not found then return jsonb_build_object('error', 'not_found'); end if;
  if c.claimed_at is not null then
    if c.claimed_by = p_uid then return jsonb_build_object('ok', true, 'job_id', c.job_id, 'already', true); end if;
    return jsonb_build_object('error', 'claimed');
  end if;
  if c.link_expires_at is null or c.link_expires_at < now() then return jsonb_build_object('error', 'expired'); end if;
  if c.fails >= 5 then return jsonb_build_object('error', 'locked'); end if;
  if p_last4 is distinct from right(c.phone, 4) then
    update job_claims set fails = fails + 1 where job_id = c.job_id;
    return jsonb_build_object('error', case when c.fails + 1 >= 5 then 'locked' else 'wrong_phone' end, 'left', 4 - c.fails);
  end if;

  select * into j from jobs where id = c.job_id for update;
  if j.owner_id is not null then return jsonb_build_object('error', 'claimed'); end if;

  -- The admin already checked this shop before posting for it, so a new shop starts approved.
  insert into employers (owner_id, company_name, contact_name, phone, province, status, reviewed_by, reviewed_at)
  values (p_uid, j.company, c.contact_name, c.phone, c.province, 'approved', c.created_by, now())
  on conflict (owner_id) do nothing;
  select * into e from employers where owner_id = p_uid;
  if e.status <> 'approved' then return jsonb_build_object('error', 'shop_' || e.status); end if;

  update jobs set owner_id = p_uid, employer_id = e.id, company = e.company_name,
    logo = case when j.company = e.company_name then j.logo else upper(left(e.company_name, 2)) end
  where id = j.id;
  update profiles set role = 'employer' where id = p_uid;
  update job_claims set claimed_by = p_uid, claimed_at = now() where job_id = c.job_id;
  return jsonb_build_object('ok', true, 'job_id', j.id);
end;
$$;
revoke all on function public.claim_job(text, uuid, text) from public, anon, authenticated;
grant execute on function public.claim_job(text, uuid, text) to service_role;
