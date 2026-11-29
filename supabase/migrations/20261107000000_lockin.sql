-- Lock-In database: groups, members, habits, posts (logs), props, comments and photos.
-- Row level security makes sure people only ever see groups they belong to.

-- ------------------------------------------------------------------ tables
create table public.profiles (
  id uuid primary key references auth.users on delete cascade,
  name text not null default '' check (char_length(name) <= 24),
  created_at timestamptz not null default now()
);

create table public.groups (
  id uuid primary key default gen_random_uuid(),
  name text not null check (char_length(name) between 1 and 32),
  code text not null unique,
  created_by uuid references auth.users on delete set null default auth.uid(),
  created_at timestamptz not null default now()
);

create table public.group_members (
  group_id uuid not null references public.groups on delete cascade,
  user_id uuid not null references auth.users on delete cascade,
  joined_at timestamptz not null default now(),
  primary key (group_id, user_id)
);
create index on public.group_members (user_id);

create table public.habits (
  id uuid primary key default gen_random_uuid(),
  group_id uuid not null references public.groups on delete cascade,
  name text not null check (char_length(name) between 1 and 28),
  type text not null check (type in ('good', 'bad')),
  track text not null default 'checkin' check (track in ('checkin', 'amount', 'time')),
  unit text not null default '' check (char_length(unit) <= 12),
  goal int not null default 5 check (goal between 0 and 99),
  ask_photo boolean not null default false,
  leaderboard boolean not null default true,
  created_at timestamptz not null default now()
);
create index on public.habits (group_id);

create table public.logs (
  id uuid primary key default gen_random_uuid(),
  group_id uuid not null references public.groups on delete cascade,
  habit_id uuid not null references public.habits on delete cascade,
  user_id uuid not null references auth.users on delete cascade default auth.uid(),
  ts timestamptz not null default now(),
  note text not null default '' check (char_length(note) <= 500),
  amount text not null default '' check (char_length(amount) <= 40),
  photo text,
  created_at timestamptz not null default now()
);
create index on public.logs (group_id, ts desc);

create table public.props (
  log_id uuid not null references public.logs on delete cascade,
  user_id uuid not null references auth.users on delete cascade default auth.uid(),
  group_id uuid not null references public.groups on delete cascade,
  primary key (log_id, user_id)
);
create index on public.props (group_id);

create table public.comments (
  id uuid primary key default gen_random_uuid(),
  log_id uuid not null references public.logs on delete cascade,
  group_id uuid not null references public.groups on delete cascade,
  user_id uuid not null references auth.users on delete cascade default auth.uid(),
  text text not null check (char_length(text) between 1 and 280),
  created_at timestamptz not null default now()
);
create index on public.comments (group_id);

-- ------------------------------------------------------------------ helpers
-- security definer so policies can check membership without recursing into group_members' own policy.
create or replace function public.is_member(g uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from group_members where group_id = g and user_id = auth.uid());
$$;

create or replace function public.shares_group(other uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select other = auth.uid() or exists (
    select 1 from group_members a join group_members b on a.group_id = b.group_id
    where a.user_id = auth.uid() and b.user_id = other);
$$;

-- Wrong invite codes, so guessing can be limited. Nobody can read or write this table directly.
create table public.join_attempts (
  user_id uuid not null references auth.users on delete cascade,
  at timestamptz not null default now()
);
create index on public.join_attempts (user_id, at);

-- LOCK- plus 8 characters (about a trillion combinations), from secure random bytes.
-- Bytes 6-8 of a v4 uuid are partly fixed, so they are skipped. 32 letters divide 256 evenly.
create or replace function public.new_invite_code() returns text
language plpgsql volatile set search_path = public as $$
declare
  alphabet text := 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  b bytea;
  c text;
begin
  loop
    b := uuid_send(gen_random_uuid());
    c := 'LOCK-' || (select string_agg(substr(alphabet, 1 + (get_byte(b, i) & 31), 1), '')
                     from unnest(array[0, 1, 2, 3, 4, 5, 9, 10]) as i);
    exit when not exists (select 1 from groups where code = c);
  end loop;
  return c;
end $$;

-- A habit can be deleted by the person who made the group, or by any member
-- as long as nobody else has posted to it. Deleting a habit deletes its posts.
create or replace function public.can_delete_habit(h uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from habits x join groups g on g.id = x.group_id
    where x.id = h and is_member(g.id)
      and (g.created_by = auth.uid()
           or not exists (select 1 from logs l where l.habit_id = h and l.user_id <> auth.uid())));
$$;

-- Create a group with its starter habits and make the caller a member, in one step.
create or replace function public.create_group(p_id uuid, p_name text, p_habits jsonb default '[]')
returns public.groups
language plpgsql security definer set search_path = public as $$
declare g groups;
begin
  if auth.uid() is null then raise exception 'not signed in'; end if;
  insert into groups (id, name, code, created_by)
    values (coalesce(p_id, gen_random_uuid()), trim(p_name), new_invite_code(), auth.uid())
    returning * into g;
  insert into group_members (group_id, user_id) values (g.id, auth.uid());
  insert into habits (id, group_id, name, type, track, unit, goal, ask_photo, leaderboard)
    select coalesce((h->>'id')::uuid, gen_random_uuid()), g.id, h->>'name', h->>'type',
           coalesce(h->>'track', 'checkin'), coalesce(h->>'unit', ''), coalesce((h->>'goal')::int, 5),
           coalesce((h->>'askPhoto')::boolean, false), coalesce((h->>'leaderboard')::boolean, true)
    from jsonb_array_elements(p_habits) h;
  return g;
end $$;

-- Join a group by invite code. Returns the group, or null if the code is wrong.
-- A wrong code returns instead of raising: raising would roll back the recorded attempt.
create or replace function public.join_group(p_code text)
returns public.groups
language plpgsql security definer set search_path = public as $$
declare g groups;
begin
  if auth.uid() is null then raise exception 'not signed in'; end if;
  perform pg_advisory_xact_lock(hashtextextended(auth.uid()::text, 0)); -- one attempt at a time per person
  if (select count(*) from join_attempts where user_id = auth.uid() and at > now() - interval '1 hour') >= 10 then
    raise exception 'too many attempts';
  end if;
  select * into g from groups where code = upper(trim(p_code));
  if not found then
    delete from join_attempts where user_id = auth.uid() and at < now() - interval '1 hour';
    insert into join_attempts (user_id) values (auth.uid());
    return null;
  end if;
  insert into group_members (group_id, user_id) values (g.id, auth.uid()) on conflict do nothing;
  return g;
end $$;

-- Replace a group's invite code so the old one stops working. Group creator only.
create or replace function public.reset_invite_code(p_group uuid)
returns text
language plpgsql security definer set search_path = public as $$
declare c text;
begin
  update groups set code = new_invite_code()
    where id = p_group and created_by = auth.uid() and is_member(id)
    returning code into c;
  if c is null then raise exception 'not allowed'; end if;
  return c;
end $$;

-- Every new sign-up gets an empty profile row.
create or replace function public.handle_new_user() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  insert into profiles (id) values (new.id) on conflict do nothing;
  return new;
end $$;
create trigger on_auth_user_created after insert on auth.users
  for each row execute function public.handle_new_user();

-- ------------------------------------------------------------------ row level security
alter table public.profiles enable row level security;
alter table public.groups enable row level security;
alter table public.group_members enable row level security;
alter table public.habits enable row level security;
alter table public.logs enable row level security;
alter table public.props enable row level security;
alter table public.comments enable row level security;
alter table public.join_attempts enable row level security;

create policy "see people you share a group with" on public.profiles for select to authenticated using (shares_group(id));
create policy "edit own profile" on public.profiles for update to authenticated using (id = auth.uid());
create policy "create own profile" on public.profiles for insert to authenticated with check (id = auth.uid());

create policy "members see group" on public.groups for select to authenticated using (is_member(id));
create policy "members rename group" on public.groups for update to authenticated using (is_member(id));

create policy "members see members" on public.group_members for select to authenticated using (is_member(group_id));
create policy "leave a group" on public.group_members for delete to authenticated using (user_id = auth.uid());

create policy "members see habits" on public.habits for select to authenticated using (is_member(group_id));
create policy "members add habits" on public.habits for insert to authenticated with check (is_member(group_id));
create policy "members edit habits" on public.habits for update to authenticated using (is_member(group_id));
create policy "members delete habits" on public.habits for delete to authenticated using (can_delete_habit(id));

create policy "members see posts" on public.logs for select to authenticated using (is_member(group_id));
create policy "post to your groups" on public.logs for insert to authenticated
  with check (user_id = auth.uid() and is_member(group_id)
              and exists (select 1 from habits h where h.id = habit_id and h.group_id = logs.group_id));
create policy "delete own posts" on public.logs for delete to authenticated using (user_id = auth.uid());

create policy "members see props" on public.props for select to authenticated using (is_member(group_id));
create policy "give props" on public.props for insert to authenticated
  with check (user_id = auth.uid() and is_member(group_id)
              and exists (select 1 from logs l where l.id = log_id and l.group_id = props.group_id));
create policy "take back props" on public.props for delete to authenticated using (user_id = auth.uid());

create policy "members see comments" on public.comments for select to authenticated using (is_member(group_id));
create policy "comment in your groups" on public.comments for insert to authenticated
  with check (user_id = auth.uid() and is_member(group_id)
              and exists (select 1 from logs l where l.id = log_id and l.group_id = comments.group_id));
create policy "delete own comments" on public.comments for delete to authenticated using (user_id = auth.uid());

-- ------------------------------------------------------------------ permissions
-- Signed-in people get only what the app uses; the rules above narrow it to their own groups.
-- Updates are limited to listed columns, so nobody can make themselves a group's creator,
-- pick its invite code, or move a habit (and everyone's posts) to another group.
revoke all on public.profiles, public.groups, public.group_members, public.habits, public.logs,
  public.props, public.comments, public.join_attempts from anon, authenticated;
grant select, insert, update on public.profiles to authenticated;
grant select on public.groups to authenticated;
grant update (name) on public.groups to authenticated;
grant select, delete on public.group_members to authenticated;
grant select, insert, delete on public.habits to authenticated;
grant update (name, type, track, unit, goal, ask_photo, leaderboard) on public.habits to authenticated;
grant select, insert, delete on public.logs, public.props, public.comments to authenticated;

revoke execute on function public.is_member(uuid), public.shares_group(uuid), public.can_delete_habit(uuid),
  public.new_invite_code(), public.create_group(uuid, text, jsonb), public.join_group(text),
  public.reset_invite_code(uuid), public.handle_new_user() from public, anon, authenticated;
grant execute on function public.is_member(uuid), public.shares_group(uuid), public.can_delete_habit(uuid),
  public.create_group(uuid, text, jsonb), public.join_group(text), public.reset_invite_code(uuid) to authenticated;

-- ------------------------------------------------------------------ live updates
alter publication supabase_realtime add table public.logs, public.props, public.comments, public.habits, public.group_members, public.groups;

-- ------------------------------------------------------------------ photos
-- Private bucket; files live at <group id>/<file>.jpg and only that group's members can read them.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('photos', 'photos', false, 3145728, array['image/jpeg', 'image/png', 'image/webp'])
on conflict (id) do nothing;

create policy "members read group photos" on storage.objects for select to authenticated
  using (bucket_id = 'photos' and public.is_member(((storage.foldername(name))[1])::uuid));
create policy "members upload group photos" on storage.objects for insert to authenticated
  with check (bucket_id = 'photos' and owner = auth.uid() and public.is_member(((storage.foldername(name))[1])::uuid));
create policy "delete own photos" on storage.objects for delete to authenticated
  using (bucket_id = 'photos' and owner = auth.uid());
