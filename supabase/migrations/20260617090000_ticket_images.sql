-- Screenshots attached to support-ticket messages. Private bucket, service-role access only (signed URLs from the API).
alter table public.ticket_messages add column if not exists images text[] not null default '{}';

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('support', 'support', false, 1048576, array['image/jpeg'])
on conflict (id) do nothing;
