-- Employer logo + shop photos (max 3). First image is the logo. Public bucket; only the service-role API writes.
alter table public.employers add column if not exists images text[] not null default '{}';
alter table public.employers drop constraint if exists employers_images_max3;
alter table public.employers add constraint employers_images_max3 check (coalesce(array_length(images, 1), 0) <= 3);

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('employer-media', 'employer-media', true, 600000, array['image/jpeg'])
on conflict (id) do update set public = true, file_size_limit = 600000, allowed_mime_types = array['image/jpeg'];
