-- Profile pictures. Run this once, after the first migration.

-- Where the picture is stored: <user id>/<file>.jpg in the avatars bucket, or '' for none.
alter table public.profiles add column avatar text not null default ''
  check (avatar = '' or (avatar like id::text || '/%' and char_length(avatar) <= 120));

-- So a new picture or name shows up for friends right away.
alter publication supabase_realtime add table public.profiles;

-- Private bucket. Each person writes to their own folder; people who share a group can look.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('avatars', 'avatars', false, 524288, array['image/jpeg'])
on conflict (id) do nothing;

create policy "see pictures of people you share a group with" on storage.objects for select to authenticated
  using (bucket_id = 'avatars' and public.shares_group(((storage.foldername(name))[1])::uuid));
create policy "upload own picture" on storage.objects for insert to authenticated
  with check (bucket_id = 'avatars' and (storage.foldername(name))[1] = auth.uid()::text);
create policy "delete own picture" on storage.objects for delete to authenticated
  using (bucket_id = 'avatars' and (storage.foldername(name))[1] = auth.uid()::text);
