-- One link takes over every job the admin posted for the same shop (same phone): a shop with three
-- positions used to need three links. The last-4-digits check still guards the hand-over.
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
  ids text[];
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

  -- This job and every other still-unclaimed job posted for the same phone.
  select coalesce(array_agg(x.job_id), '{}') into ids from (
    select jc.job_id from job_claims jc join jobs jj on jj.id = jc.job_id
    where jc.claimed_at is null and jj.owner_id is null and (jc.job_id = c.job_id or jc.phone = c.phone)
    order by jc.job_id for update of jc, jj
  ) x;

  update jobs set owner_id = p_uid, employer_id = e.id,
    logo = case when company = e.company_name then logo else upper(left(e.company_name, 2)) end,
    company = e.company_name
  where id = any(ids);
  update profiles set role = 'employer' where id = p_uid;
  update job_claims set claimed_by = p_uid, claimed_at = now() where job_id = any(ids);
  return jsonb_build_object('ok', true, 'job_id', j.id, 'jobs', coalesce(array_length(ids, 1), 0));
end;
$$;
revoke all on function public.claim_job(text, uuid, text) from public, anon, authenticated;
grant execute on function public.claim_job(text, uuid, text) to service_role;
