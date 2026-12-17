-- Support tickets: any signed-in user reports a problem, staff replies from the admin console.
-- All access goes through the server API (service role); clients get no direct table access (RLS on, no policies).

create table if not exists public.tickets (
  id uuid primary key default gen_random_uuid(),
  no bigint generated always as identity,
  user_id uuid not null references auth.users(id) on delete cascade,
  category text not null check (category in ('account','verification','job','employer','bug','other')),
  subject text not null check (char_length(subject) between 3 and 120),
  status text not null default 'open' check (status in ('open','answered','closed')),
  admin_unread boolean not null default true,
  user_unread boolean not null default false,
  created_at timestamptz not null default now(),
  last_message_at timestamptz not null default now()
);

create table if not exists public.ticket_messages (
  id bigint generated always as identity primary key,
  ticket_id uuid not null references public.tickets(id) on delete cascade,
  author_id uuid references auth.users(id) on delete set null,
  is_staff boolean not null default false,
  body text not null check (char_length(body) between 1 and 2000),
  created_at timestamptz not null default now()
);

create index if not exists tickets_user_idx on public.tickets (user_id, last_message_at desc);
create index if not exists tickets_status_idx on public.tickets (status, last_message_at desc);
create index if not exists ticket_messages_ticket_idx on public.ticket_messages (ticket_id, created_at);
create index if not exists ticket_messages_author_idx on public.ticket_messages (author_id);

alter table public.tickets enable row level security;
alter table public.ticket_messages enable row level security;
