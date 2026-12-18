-- KPIs for the admin "สถิติ" tab, computed in the DB (no rows leave it). Server (service role) only.
create or replace function public.admin_usage_stats(p_days int default 7)
returns jsonb
language sql
stable
security definer
set search_path = public
as $$
with params as (
  select greatest(1, least(coalesce(p_days, 7), 90)) as d,
         (date_trunc('day', now() at time zone 'Asia/Bangkok') at time zone 'Asia/Bangkok') as today0
),
win as (
  select today0 - make_interval(days => d - 1) as since,
         today0 - make_interval(days => 2 * d - 1) as prev_since, d, today0
  from params
),
ev as (
  select e.* from events e, win where not e.dev and e.created_at >= win.prev_since
),
cur as (select ev.* from ev, win where ev.created_at >= win.since),
prev as (select ev.* from ev, win where ev.created_at < win.since),
src as (
  select case
           when s ilike '%facebook%' or s ilike 'fb%' or s ilike '%instagram%' then 'Facebook'
           when s = 'line_app' or s ilike '%line%' then 'LINE'
           when s ilike '%google%' then 'Google'
           when s = 'direct' or s = '' or s ilike 'jobt%.vercel.app' then 'เข้าตรง'
           else 'อื่น ๆ'
         end as source,
         visitor
  from (select coalesce(props->>'source', '') as s, visitor from cur where name = 'visit') x
),
days as (
  select generate_series(0, (select d from win) - 1) as i
)
select jsonb_build_object(
  'days', (select d from win),
  'since', (select since from win),
  'funnel', jsonb_build_object(
    'visitors',     (select count(distinct visitor) from cur where name = 'visit'),
    'viewers',      (select count(distinct visitor) from cur where name = 'job_view'),
    'applyStarts',  (select count(distinct visitor) from cur where name = 'apply_start'),
    'applySubmits', (select count(distinct visitor) from cur where name = 'apply_submit'),
    'applications', (select count(*) from applications a, win where a.created_at >= win.since)
  ),
  'prev', jsonb_build_object(
    'visitors',     (select count(distinct visitor) from prev where name = 'visit'),
    'applications', (select count(*) from applications a, win where a.created_at >= win.prev_since and a.created_at < win.since)
  ),
  'daily', (
    select coalesce(jsonb_agg(n order by i), '[]'::jsonb) from (
      select days.i, (select count(distinct visitor) from cur, win
                      where name = 'visit'
                        and cur.created_at >= win.since + make_interval(days => days.i)
                        and cur.created_at <  win.since + make_interval(days => days.i + 1)) as n
      from days
    ) t
  ),
  'sources', (
    select coalesce(jsonb_agg(jsonb_build_object('source', source, 'visitors', n) order by n desc), '[]'::jsonb)
    from (select source, count(distinct visitor) as n from src group by source) t
  ),
  'topJobs', (
    select coalesce(jsonb_agg(jsonb_build_object('id', job_id, 'title', coalesce(j.title, job_id), 'views', views, 'starts', starts, 'submits', submits) order by views desc), '[]'::jsonb)
    from (
      select job_id,
             count(distinct visitor) filter (where name = 'job_view') as views,
             count(distinct visitor) filter (where name = 'apply_start') as starts,
             count(distinct visitor) filter (where name = 'apply_submit') as submits
      from cur where job_id is not null group by job_id
      order by 2 desc limit 10
    ) t left join jobs j on j.id = t.job_id
  ),
  'searches', (select count(*) from cur where name = 'search_input'),
  'shares',   (select count(*) from cur where name in ('job_share', 'job_share_line')),
  'saves',    (select count(*) from cur where name = 'save_toggle' and (props->>'saved')::boolean is true),
  'firstEventAt', (select min(created_at) from events where not dev)
);
$$;
revoke all on function public.admin_usage_stats(int) from public, anon, authenticated;
grant execute on function public.admin_usage_stats(int) to service_role;
