-- Phone notifications. Safe to run more than once.
-- How it works: new posts, props and comments add rows to push_queue. The database then calls the
-- "push" edge function, which collects the rows and sends them. A timer adds daily reminders.

create extension if not exists pg_net with schema extensions;
create extension if not exists pg_cron;

-- ------------------------------------------------------------------ tables
-- None of these can be read or changed directly by the app; it goes through the functions below.
create table if not exists public.push_config (
  one boolean primary key default true check (one),
  url text not null,
  apikey text not null,
  secret text not null default replace(gen_random_uuid()::text || gen_random_uuid()::text, '-', ''),
  public_key text,
  private_jwk jsonb
);
insert into public.push_config (url, apikey)
values ('https://ikzcxhzjcedscoieqiib.supabase.co/functions/v1/push', 'sb_publishable_P8aL4Xn6VRirPwkYpfGK-A_hk5FZhPr')
on conflict (one) do update set url = excluded.url, apikey = excluded.apikey;

create table if not exists public.push_subscriptions (
  endpoint text primary key check (char_length(endpoint) <= 1000),
  user_id uuid not null references auth.users on delete cascade,
  p256dh text not null check (p256dh ~ '^[A-Za-z0-9_-]{80,100}$'),
  auth text not null check (auth ~ '^[A-Za-z0-9_-]{20,30}$'),
  created_at timestamptz not null default now()
);
create index if not exists push_subscriptions_user on public.push_subscriptions (user_id);

create table if not exists public.push_prefs (
  user_id uuid primary key references auth.users on delete cascade,
  posts boolean not null default true,
  props boolean not null default true,
  comments boolean not null default true,
  remind_at time,
  tz text not null default 'UTC',
  reminded_on date
);

create table if not exists public.push_queue (
  id bigint generated always as identity primary key,
  user_id uuid not null references auth.users on delete cascade,
  dedupe text not null,
  title text not null,
  body text not null,
  created_at timestamptz not null default now(),
  sent_at timestamptz,
  unique (user_id, dedupe)
);

alter table public.push_config enable row level security;
alter table public.push_subscriptions enable row level security;
alter table public.push_prefs enable row level security;
alter table public.push_queue enable row level security;
revoke all on public.push_config, public.push_subscriptions, public.push_prefs, public.push_queue from anon, authenticated;

-- ------------------------------------------------------------------ what the app calls
create or replace function public.push_status() returns jsonb
language sql stable security definer set search_path = public as $$
  select jsonb_build_object(
    'key', (select public_key from push_config),
    'posts', coalesce(p.posts, true), 'props', coalesce(p.props, true), 'comments', coalesce(p.comments, true),
    'remindAt', to_char(p.remind_at, 'HH24:MI'))
  from (select 1) x left join push_prefs p on p.user_id = auth.uid();
$$;

create or replace function public.push_subscribe(p_endpoint text, p_p256dh text, p_auth text) returns void
language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is null then raise exception 'not signed in'; end if;
  -- Only real notification services, so this can't be used to make the server call other addresses.
  if p_endpoint !~ '^https://([a-z0-9-]+\.)*(push\.apple\.com|fcm\.googleapis\.com|push\.services\.mozilla\.com|notify\.windows\.com)/' then
    raise exception 'unknown notification service';
  end if;
  insert into push_subscriptions (endpoint, user_id, p256dh, auth) values (p_endpoint, auth.uid(), p_p256dh, p_auth)
    on conflict (endpoint) do update set user_id = excluded.user_id, p256dh = excluded.p256dh, auth = excluded.auth, created_at = now();
  -- Keep each person's ten newest devices.
  delete from push_subscriptions where user_id = auth.uid() and endpoint not in
    (select endpoint from push_subscriptions where user_id = auth.uid() order by created_at desc, endpoint limit 10);
end $$;

create or replace function public.push_unsubscribe(p_endpoint text) returns void
language sql security definer set search_path = public as $$
  delete from push_subscriptions where endpoint = p_endpoint and user_id = auth.uid();
$$;

create or replace function public.push_save_prefs(p_posts boolean, p_props boolean, p_comments boolean, p_remind_at text, p_tz text) returns void
language plpgsql security definer set search_path = public as $$
declare zone text := coalesce((select name from pg_timezone_names where name = p_tz limit 1), 'UTC');
begin
  if auth.uid() is null then raise exception 'not signed in'; end if;
  insert into push_prefs (user_id, posts, props, comments, remind_at, tz)
    values (auth.uid(), p_posts, p_props, p_comments, nullif(p_remind_at, '')::time, zone)
    on conflict (user_id) do update set posts = excluded.posts, props = excluded.props, comments = excluded.comments,
      remind_at = excluded.remind_at, tz = excluded.tz,
      -- A changed time may still remind today.
      reminded_on = case when push_prefs.remind_at is distinct from excluded.remind_at then null else push_prefs.reminded_on end;
end $$;

-- ------------------------------------------------------------------ queueing
create or replace function public.push_name(u uuid) returns text
language sql stable security definer set search_path = public as $$
  select coalesce(nullif((select name from profiles where id = u), ''), 'Someone');
$$;

-- These never block a post: if anything here fails, the post still goes through.
create or replace function public.push_on_log() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  insert into push_queue (user_id, dedupe, title, body)
    select m.user_id,
      -- The same post shared to several groups counts once.
      'post:' || new.user_id || ':' || lower(h.name) || ':' || extract(epoch from new.ts)::bigint,
      push_name(new.user_id) || case when h.type = 'good' then ' locked in ' else ' owned up to ' end || h.name,
      coalesce(nullif(left(new.note, 140), ''), g.name)
    from habits h join groups g on g.id = h.group_id join group_members m on m.group_id = g.id
      left join push_prefs p on p.user_id = m.user_id
    where h.id = new.habit_id and m.user_id <> new.user_id and coalesce(p.posts, true)
      and exists (select 1 from push_subscriptions s where s.user_id = m.user_id)
    on conflict do nothing;
  return null;
exception when others then
  raise warning 'push_on_log: %', sqlerrm; return null;
end $$;

create or replace function public.push_on_prop() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  insert into push_queue (user_id, dedupe, title, body)
    select l.user_id, 'prop:' || l.id || ':' || new.user_id, push_name(new.user_id) || ' gave you props', h.name
    from logs l join habits h on h.id = l.habit_id left join push_prefs p on p.user_id = l.user_id
    where l.id = new.log_id and l.user_id <> new.user_id and coalesce(p.props, true)
      and exists (select 1 from push_subscriptions s where s.user_id = l.user_id)
      and is_in_group(l.user_id, l.group_id)
    on conflict do nothing;
  return null;
exception when others then
  raise warning 'push_on_prop: %', sqlerrm; return null;
end $$;

create or replace function public.push_on_comment() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  insert into push_queue (user_id, dedupe, title, body)
    select l.user_id, 'comment:' || new.id, push_name(new.user_id) || ' commented on ' || h.name, left(new.text, 140)
    from logs l join habits h on h.id = l.habit_id left join push_prefs p on p.user_id = l.user_id
    where l.id = new.log_id and l.user_id <> new.user_id and coalesce(p.comments, true)
      and exists (select 1 from push_subscriptions s where s.user_id = l.user_id)
      and is_in_group(l.user_id, l.group_id)
    on conflict do nothing;
  return null;
exception when others then
  raise warning 'push_on_comment: %', sqlerrm; return null;
end $$;

-- Someone who left a group stops hearing about it.
create or replace function public.is_in_group(u uuid, g uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from group_members where group_id = g and user_id = u);
$$;

-- ------------------------------------------------------------------ sending
-- Wake the edge function. It runs after the post is saved.
create or replace function public.push_ping() returns void
language plpgsql security definer set search_path = public as $$
begin
  perform net.http_post(url := c.url, body := '{}'::jsonb,
    headers := jsonb_build_object('Content-Type', 'application/json', 'apikey', c.apikey, 'x-push-secret', c.secret),
    timeout_milliseconds := 20000)
  from push_config c;
exception when others then
  raise warning 'push_ping: %', sqlerrm;
end $$;

create or replace function public.push_on_queue() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if exists (select 1 from added) then perform push_ping(); end if;
  return null;
end $$;

drop trigger if exists push_log on public.logs;
create trigger push_log after insert on public.logs for each row execute function public.push_on_log();
drop trigger if exists push_prop on public.props;
create trigger push_prop after insert on public.props for each row execute function public.push_on_prop();
drop trigger if exists push_comment on public.comments;
create trigger push_comment after insert on public.comments for each row execute function public.push_on_comment();
drop trigger if exists push_queued on public.push_queue;
create trigger push_queued after insert on public.push_queue referencing new table as added
  for each statement execute function public.push_on_queue();

-- Every minute: queue reminders that are due, retry anything stuck, tidy up.
create or replace function public.push_tick() returns void
language plpgsql security definer set search_path = public as $$
begin
  with due as (
    update push_prefs p set reminded_on = (now() at time zone p.tz)::date
    where p.remind_at is not null
      and (now() at time zone p.tz)::time >= p.remind_at
      and (now() at time zone p.tz)::time < p.remind_at + interval '15 minutes'
      and p.reminded_on is distinct from (now() at time zone p.tz)::date
    returning p.user_id, p.tz, p.reminded_on
  )
  insert into push_queue (user_id, dedupe, title, body)
    select d.user_id, 'remind:' || d.reminded_on || ':' || extract(epoch from now())::bigint, 'Time to lock in', 'You haven’t stamped today yet.'
    from due d
    where exists (select 1 from push_subscriptions s where s.user_id = d.user_id)
      and exists (select 1 from group_members m where m.user_id = d.user_id)
      and not exists (select 1 from logs l join habits h on h.id = l.habit_id where l.user_id = d.user_id and h.type = 'good'
        and l.ts >= date_trunc('day', now() at time zone d.tz) at time zone d.tz)
    on conflict do nothing;

  if (select public_key is null from push_config)
    or exists (select 1 from push_queue where sent_at is null and created_at between now() - interval '10 minutes' and now() - interval '45 seconds')
  then perform push_ping(); end if;

  delete from push_queue where created_at < now() - interval '2 days';
end $$;

-- ------------------------------------------------------------------ what the edge function calls (server key only)
create or replace function public.push_claim(p_secret text) returns jsonb
language plpgsql security definer set search_path = public as $$
declare c push_config; jobs jsonb;
begin
  select * into c from push_config;
  if p_secret is distinct from c.secret then raise exception 'not allowed'; end if;
  with claimed as (
    update push_queue q set sent_at = now()
    where q.id in (select id from push_queue where sent_at is null and created_at > now() - interval '15 minutes'
                   order by id limit 100 for update skip locked)
    returning q.*
  )
  select coalesce(jsonb_agg(jsonb_build_object('endpoint', s.endpoint, 'p256dh', s.p256dh, 'auth', s.auth,
      'title', q.title, 'body', q.body, 'tag', q.id::text)), '[]'::jsonb)
    into jobs from claimed q join push_subscriptions s on s.user_id = q.user_id;
  return jsonb_build_object('publicKey', c.public_key, 'privateJwk', c.private_jwk, 'jobs', jobs);
end $$;

-- Saves the keys the edge function made. Only the first pair counts.
create or replace function public.push_set_keys(p_secret text, p_public text, p_private jsonb) returns void
language plpgsql security definer set search_path = public as $$
begin
  update push_config set public_key = p_public, private_jwk = p_private where secret = p_secret and public_key is null;
end $$;

create or replace function public.push_drop(p_secret text, p_endpoints text[]) returns void
language plpgsql security definer set search_path = public as $$
begin
  if p_secret is distinct from (select secret from push_config) then raise exception 'not allowed'; end if;
  delete from push_subscriptions where endpoint = any(p_endpoints);
end $$;

-- ------------------------------------------------------------------ permissions
revoke execute on function public.push_status(), public.push_subscribe(text, text, text), public.push_unsubscribe(text),
  public.push_save_prefs(boolean, boolean, boolean, text, text), public.push_name(uuid), public.is_in_group(uuid, uuid),
  public.push_on_log(), public.push_on_prop(), public.push_on_comment(), public.push_on_queue(),
  public.push_ping(), public.push_tick(), public.push_claim(text), public.push_set_keys(text, text, jsonb),
  public.push_drop(text, text[]) from public, anon, authenticated;
grant execute on function public.push_status(), public.push_subscribe(text, text, text), public.push_unsubscribe(text),
  public.push_save_prefs(boolean, boolean, boolean, text, text) to authenticated;
grant execute on function public.push_claim(text), public.push_set_keys(text, text, jsonb), public.push_drop(text, text[]) to service_role;

-- ------------------------------------------------------------------ timer
select cron.schedule('lockin-push', '* * * * *', 'select public.push_tick()');
select cron.schedule('lockin-push-tidy', '17 4 * * *', $$delete from cron.job_run_details where end_time < now() - interval '2 days'$$);
