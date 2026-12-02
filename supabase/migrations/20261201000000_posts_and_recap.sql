-- Several photos per post, bundled notifications, quiet hours, per-group switches and a daily recap.
-- Run after 20261130000000_push.sql. Safe to run more than once.

-- ------------------------------------------------------------------ several photos
-- "photo" stays the first photo, so older copies of the app keep working.
alter table public.logs add column if not exists photos text[] not null default '{}';
alter table public.logs drop constraint if exists logs_photos_check;
alter table public.logs add constraint logs_photos_check
  check (cardinality(photos) <= 6 and char_length(array_to_string(photos, ',')) <= 1200);

-- ------------------------------------------------------------------ notification settings
alter table public.push_prefs add column if not exists recap_at time default '09:00';
alter table public.push_prefs add column if not exists recapped_on date;
alter table public.push_prefs add column if not exists quiet_from time;
alter table public.push_prefs add column if not exists quiet_to time;
alter table public.push_prefs add column if not exists muted uuid[] not null default '{}';

-- kind 'post' waits to be bundled; everything else is sent once it is due.
alter table public.push_queue add column if not exists kind text not null default 'now';
alter table public.push_queue add column if not exists due_at timestamptz;
update public.push_queue set due_at = created_at where due_at is null; -- so nothing old is sent again
alter table public.push_queue alter column due_at set default now(), alter column due_at set not null;
alter table public.push_queue add column if not exists url text not null default '';
alter table public.push_queue add column if not exists log_id uuid;
alter table public.push_queue add column if not exists actor uuid;
alter table public.push_queue add column if not exists line text not null default '';

create or replace function public.push_status() returns jsonb
language sql stable security definer set search_path = public as $$
  select jsonb_build_object(
    'key', (select public_key from push_config),
    'posts', coalesce(p.posts, true), 'props', coalesce(p.props, true), 'comments', coalesce(p.comments, true),
    'remindAt', to_char(p.remind_at, 'HH24:MI'),
    'recapAt', case when p.user_id is null then '09:00' else to_char(p.recap_at, 'HH24:MI') end,
    'quietFrom', to_char(p.quiet_from, 'HH24:MI'), 'quietTo', to_char(p.quiet_to, 'HH24:MI'),
    'muted', to_jsonb(coalesce(p.muted, '{}')))
  from (select 1) x left join push_prefs p on p.user_id = auth.uid();
$$;

create or replace function public.push_save(p jsonb) returns void
language plpgsql security definer set search_path = public as $$
declare
  zone text := coalesce((select name from pg_timezone_names where name = p->>'tz' limit 1), 'UTC');
  off uuid[] := coalesce((select array_agg(m.group_id) from group_members m
    where m.user_id = auth.uid() and (p->'muted') ? m.group_id::text), '{}');
  q_from time := nullif(p->>'quietFrom', '')::time;
  q_to time := nullif(p->>'quietTo', '')::time;
begin
  if auth.uid() is null then raise exception 'not signed in'; end if;
  if q_from is null or q_to is null or q_from = q_to then q_from := null; q_to := null; end if;
  insert into push_prefs (user_id, posts, props, comments, remind_at, recap_at, quiet_from, quiet_to, muted, tz)
    values (auth.uid(), coalesce((p->>'posts')::boolean, true), coalesce((p->>'props')::boolean, true), coalesce((p->>'comments')::boolean, true),
      nullif(p->>'remindAt', '')::time, nullif(p->>'recapAt', '')::time, q_from, q_to, off, zone)
    on conflict (user_id) do update set posts = excluded.posts, props = excluded.props, comments = excluded.comments,
      remind_at = excluded.remind_at, recap_at = excluded.recap_at, quiet_from = excluded.quiet_from, quiet_to = excluded.quiet_to,
      muted = excluded.muted, tz = excluded.tz,
      -- A changed time may still send today.
      reminded_on = case when push_prefs.remind_at is distinct from excluded.remind_at then null else push_prefs.reminded_on end,
      recapped_on = case when push_prefs.recap_at is distinct from excluded.recap_at then null else push_prefs.recapped_on end;
end $$;

-- ------------------------------------------------------------------ helpers
-- The moment a notification may arrive: now, or the end of the person's quiet hours.
create or replace function public.push_due(u uuid, base timestamptz) returns timestamptz
language plpgsql stable security definer set search_path = public as $$
declare p push_prefs; t timestamp;
begin
  select * into p from push_prefs where user_id = u;
  if p.quiet_from is null or p.quiet_to is null then return base; end if;
  t := base at time zone p.tz;
  if p.quiet_from < p.quiet_to then
    if t::time >= p.quiet_from and t::time < p.quiet_to then return (t::date + p.quiet_to) at time zone p.tz; end if;
  elsif t::time >= p.quiet_from then return (t::date + 1 + p.quiet_to) at time zone p.tz;
  elsif t::time < p.quiet_to then return (t::date + p.quiet_to) at time zone p.tz;
  end if;
  return base;
end $$;

-- Days in a row up to and including one day.
create or replace function public.habit_streak(u uuid, h uuid, zone text, upto date) returns int
language sql stable security definer set search_path = public as $$
  select count(*)::int from (
    select d, row_number() over (order by d desc) n
    from (select distinct (ts at time zone zone)::date d from logs where user_id = u and habit_id = h and ts > now() - interval '400 days') x
    where d <= upto) y
  where d = upto - (n - 1)::int;
$$;

-- "$1,200.50" -> 1200.50. The app reads amounts the same way.
create or replace function public.money_of(a text) returns numeric
language plpgsql immutable set search_path = public as $$
declare x text := rtrim(substring(a from '[0-9][0-9.,]*'), '.,');
begin
  if x is null then return 0; end if;
  if x ~ ',[0-9]{1,2}$' and position('.' in x) = 0 then x := regexp_replace(x, ',([0-9]{1,2})$', '.\1'); end if;
  return substring(replace(x, ',', '') from '^[0-9]+(?:\.[0-9]+)?')::numeric;
end $$;

create or replace function public.money_sign(track text, unit text) returns text
language sql immutable set search_path = public as $$
  select case when track <> 'amount' then null
    else coalesce(substring(unit from '[$€£¥₩₹]'),
      case lower(trim(unit)) when 'eur' then '€' when 'euros' then '€' when 'gbp' then '£' when 'pounds' then '£'
        when 'usd' then '$' when 'cad' then '$' when 'aud' then '$' when 'dollars' then '$' when 'dollar' then '$' when 'bucks' then '$' end) end;
$$;

create or replace function public.nth(n bigint) returns text
language sql immutable set search_path = public as $$
  select n || case when n % 100 between 11 and 13 then 'th' when n % 10 = 1 then 'st' when n % 10 = 2 then 'nd' when n % 10 = 3 then 'rd' else 'th' end;
$$;

-- ------------------------------------------------------------------ queueing
-- Friends' posts wait ten minutes from the first one, then go out together.
create or replace function public.push_on_log() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  insert into push_queue (user_id, dedupe, title, body, kind, due_at, url, log_id, actor, line)
    select m.user_id,
      -- The same post shared to several groups counts once.
      'post:' || new.user_id || ':' || lower(h.name) || ':' || extract(epoch from new.ts)::bigint,
      push_name(new.user_id) || case when h.type = 'good' then ' locked in ' else ' owned up to ' end || h.name,
      coalesce(nullif(concat_ws(E'\n', '“' || nullif(left(trim(new.note), 140), '') || '”',
        nullif(concat_ws(', ', nullif(trim(new.amount), ''), s.days || ' days in a row',
          case when cardinality(new.photos) > 1 then cardinality(new.photos) || ' photos' end), '')), ''), g.name),
      'post',
      coalesce((select min(w.due_at) from push_queue w where w.user_id = m.user_id and w.kind = 'post' and w.sent_at is null and w.due_at > now()),
        push_due(m.user_id, now() + interval '10 minutes')),
      'post/' || new.id, new.id, new.user_id,
      push_name(new.user_id) || case when h.type = 'good' then ' sealed ' else ' owned up to ' end || h.name
    from habits h join groups g on g.id = h.group_id join group_members m on m.group_id = g.id
      left join push_prefs p on p.user_id = m.user_id
      left join lateral (select nullif(greatest(x, 1), 1) days from habit_streak(new.user_id, h.id, coalesce(p.tz, 'UTC'),
        (new.ts at time zone coalesce(p.tz, 'UTC'))::date) x where h.type = 'good') s on true
    where h.id = new.habit_id and m.user_id <> new.user_id and coalesce(p.posts, true)
      and not (g.id = any(coalesce(p.muted, '{}')))
      and exists (select 1 from push_subscriptions s where s.user_id = m.user_id)
    on conflict do nothing;
  return null;
exception when others then
  raise warning 'push_on_log: %', sqlerrm; return null;
end $$;

create or replace function public.push_on_prop() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  insert into push_queue (user_id, dedupe, title, body, due_at, url, log_id, actor)
    select l.user_id, 'prop:' || l.id || ':' || new.user_id, push_name(new.user_id) || ' gave you props',
      h.name || case when s.days > 1 then ', ' || s.days || ' days in a row' else '' end,
      push_due(l.user_id, now()), 'post/' || l.id, l.id, new.user_id
    from logs l join habits h on h.id = l.habit_id left join push_prefs p on p.user_id = l.user_id
      left join lateral (select x days from habit_streak(l.user_id, h.id, coalesce(p.tz, 'UTC'),
        (l.ts at time zone coalesce(p.tz, 'UTC'))::date) x where h.type = 'good') s on true
    where l.id = new.log_id and l.user_id <> new.user_id and coalesce(p.props, true)
      and not (l.group_id = any(coalesce(p.muted, '{}')))
      and exists (select 1 from push_subscriptions s where s.user_id = l.user_id)
      and is_in_group(l.user_id, l.group_id)
    on conflict do nothing;
  return null;
exception when others then
  raise warning 'push_on_prop: %', sqlerrm; return null;
end $$;

-- Reaches the person who posted, anyone already in the conversation, and anyone the comment starts by naming.
create or replace function public.push_on_comment() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  insert into push_queue (user_id, dedupe, title, body, due_at, url, log_id, actor)
    select m.user_id, 'comment:' || new.id,
      push_name(new.user_id) || case
        when named.yes then ' replied to you'
        when m.user_id = l.user_id then ' commented on ' || h.name
        when l.user_id = new.user_id then ' replied on ' || h.name
        else ' also commented on ' || push_name(l.user_id) || '’s ' || h.name end,
      '“' || left(new.text, 140) || '”', push_due(m.user_id, now()), 'post/' || l.id, l.id, new.user_id
    from logs l join habits h on h.id = l.habit_id join group_members m on m.group_id = l.group_id
      left join profiles pr on pr.id = m.user_id
      left join push_prefs p on p.user_id = m.user_id
      cross join lateral (select coalesce(pr.name, '') <> ''
        and lower(left(new.text, char_length(pr.name) + 1)) = '@' || lower(pr.name)
        and substr(new.text, char_length(pr.name) + 2, 1) !~ '[[:alnum:]]' as yes) named
    where l.id = new.log_id and m.user_id <> new.user_id and coalesce(p.comments, true)
      and (m.user_id = l.user_id or named.yes
        or exists (select 1 from comments c where c.log_id = l.id and c.user_id = m.user_id))
      and not (l.group_id = any(coalesce(p.muted, '{}')))
      and exists (select 1 from push_subscriptions s where s.user_id = m.user_id)
    on conflict do nothing;
  return null;
exception when others then
  raise warning 'push_on_comment: %', sqlerrm; return null;
end $$;

-- Only wake the sender for something that can go out now.
create or replace function public.push_on_queue() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if exists (select 1 from added where kind <> 'post' and due_at <= now()) then perform push_ping(); end if;
  return null;
end $$;

-- ------------------------------------------------------------------ bundling
create or replace function public.push_bundle() returns void
language sql security definer set search_path = public as $$
  with due as (
    update push_queue set sent_at = now() where kind = 'post' and sent_at is null and due_at <= now() returning *
  ), live as (
    select d.*, row_number() over (partition by d.user_id order by d.id) n, l.group_id
    from due d join logs l on l.id = d.log_id join group_members m on m.group_id = l.group_id and m.user_id = d.user_id
  ), total as (
    select user_id, count(*) posts, count(distinct actor) people, max(id) last, min(title) title, min(body) body, min(url) url,
      string_agg(line, E'\n' order by id) filter (where n <= 4) lines, (array_agg(group_id order by id))[1] gid, (array_agg(actor order by id))[1] actor
    from live group by user_id
  )
  insert into push_queue (user_id, dedupe, title, body, url)
    select user_id, 'bundle:' || last,
      case when posts = 1 then title when people = 1 then push_name(actor) || ' checked in ' || posts || ' times' else people || ' friends checked in' end,
      case when posts = 1 then body else lines || case when posts > 4 then E'\nand ' || (posts - 4) || ' more' else '' end end,
      case when posts = 1 then url else 'feed/' || gid end
    from total
  on conflict do nothing;
$$;

-- ------------------------------------------------------------------ daily recap
create or replace function public.push_recap(u uuid, zone text, d date) returns void
language plpgsql security definer set search_path = public as $$
declare
  t0 timestamptz := d::timestamp at time zone zone;
  t1 timestamptz := (d + 1)::timestamp at time zone zone;
  g uuid; n bigint; wins bigint; slips bigint; top bigint; place bigint; leaders bigint; who uuid; ahead text; streak text; spent text;
begin
  if not exists (select 1 from push_subscriptions where user_id = u) then return; end if;
  -- One group: where they posted most, then where most happened. Muted groups don't count.
  select m.group_id into g from group_members m join logs l on l.group_id = m.group_id and l.ts >= t0 and l.ts < t1
    where m.user_id = u and not (m.group_id = any(coalesce((select muted from push_prefs where user_id = u), '{}')))
    group by m.group_id order by count(*) filter (where l.user_id = u) desc, count(*) desc, m.group_id limit 1;
  if g is null then return; end if;

  with score as (
    select m.user_id, count(l.id) filter (where h.type = 'good') w, count(l.id) filter (where h.type = 'bad') s
    from group_members m left join logs l on l.user_id = m.user_id and l.group_id = g and l.ts >= t0 and l.ts < t1
      left join habits h on h.id = l.habit_id
    where m.group_id = g group by m.user_id
  ), me as (select * from score where user_id = u)
  select (select count(*) from score), me.w, me.s, (select max(w) from score),
    (select count(*) + 1 from score where w > me.w), (select count(*) from score where w = (select max(w) from score)),
    (select user_id from score order by w desc, user_id limit 1)
    into n, wins, slips, top, place, leaders, who from me;

  ahead := case when n < 2 then null when top = 0 then 'Nobody logged a win'
    when wins = top and leaders > 1 then 'Tied for 1st of ' || n
    when wins = top then '1st of ' || n
    else nth(place) || ' of ' || n || '. ' || case when leaders = 1 then push_name(who) || ' led with ' || top else 'The top score was ' || top end end;
  select h.name || ' is at ' || x || ' days' into streak from habits h cross join lateral habit_streak(u, h.id, zone, d) x
    where h.group_id = g and h.type = 'good' and x > 1 order by x desc, h.name limit 1;
  select string_agg(sign || case when m = trunc(m) then trunc(m)::text else round(m, 2)::text end || ' on ' || lower(name), ', ') into spent from (
    select h.name, money_sign(h.track, h.unit) sign, sum(money_of(l.amount)) m from logs l join habits h on h.id = l.habit_id
    where l.user_id = u and l.group_id = g and l.ts >= t0 and l.ts < t1 and money_sign(h.track, h.unit) is not null
    group by h.id, h.name, h.track, h.unit having sum(money_of(l.amount)) > 0 order by 3 desc limit 2) x;

  insert into push_queue (user_id, dedupe, title, body, url) values (u, 'recap:' || d || ':' || extract(epoch from now())::bigint,
    case when wins + slips = 0 then 'A quiet day for you yesterday' else 'You had ' || concat_ws(' and ',
      case when wins > 0 then wins || case wins when 1 then ' win' else ' wins' end end,
      case when slips > 0 then slips || case slips when 1 then ' slip' else ' slips' end end) end,
    coalesce(nullif(concat_ws(E'\n', ahead, nullif(concat_ws('. ', streak, spent), '')), ''), 'Here’s your day'),
    'recap/' || g || '/' || d)
  on conflict do nothing;
exception when others then
  raise warning 'push_recap: %', sqlerrm;
end $$;

-- Every minute: bundle posts, queue reminders and recaps that are due, retry anything stuck, tidy up.
create or replace function public.push_tick() returns void
language plpgsql security definer set search_path = public as $$
declare r record;
begin
  begin
    perform push_bundle();
  exception when others then raise warning 'push_bundle: %', sqlerrm;
  end;

  with due as (
    update push_prefs p set reminded_on = (now() at time zone p.tz)::date
    where p.remind_at is not null
      and (now() at time zone p.tz)::time - p.remind_at >= interval '0'
      and (now() at time zone p.tz)::time - p.remind_at < interval '15 minutes'
      and p.reminded_on is distinct from (now() at time zone p.tz)::date
    returning p.user_id, p.tz, p.reminded_on
  )
  insert into push_queue (user_id, dedupe, title, body, url)
    select d.user_id, 'remind:' || d.reminded_on || ':' || extract(epoch from now())::bigint, 'Time to lock in', 'You haven’t stamped today yet.', 'today'
    from due d
    where exists (select 1 from push_subscriptions s where s.user_id = d.user_id)
      and exists (select 1 from group_members m where m.user_id = d.user_id)
      and not exists (select 1 from logs l join habits h on h.id = l.habit_id where l.user_id = d.user_id and h.type = 'good'
        and l.ts >= date_trunc('day', now() at time zone d.tz) at time zone d.tz)
    on conflict do nothing;

  for r in
    update push_prefs p set recapped_on = (now() at time zone p.tz)::date
    where p.recap_at is not null
      and (now() at time zone p.tz)::time - p.recap_at >= interval '0'
      and (now() at time zone p.tz)::time - p.recap_at < interval '15 minutes'
      and p.recapped_on is distinct from (now() at time zone p.tz)::date
    returning p.user_id, p.tz, p.recapped_on
  loop
    perform push_recap(r.user_id, r.tz, r.recapped_on - 1);
  end loop;

  if (select public_key is null from push_config)
    or exists (select 1 from push_queue where sent_at is null and kind <> 'post' and due_at between now() - interval '10 minutes' and now()
      and created_at < now() - interval '45 seconds')
  then perform push_ping(); end if;

  delete from push_queue where created_at < now() - interval '2 days';
end $$;

-- The tag carries where a tap should go, so the edge function doesn't need to change.
create or replace function public.push_claim(p_secret text) returns jsonb
language plpgsql security definer set search_path = public as $$
declare c push_config; jobs jsonb;
begin
  select * into c from push_config;
  if p_secret is distinct from c.secret then raise exception 'not allowed'; end if;
  with claimed as (
    update push_queue q set sent_at = now()
    where q.id in (select id from push_queue where sent_at is null and kind <> 'post' and due_at <= now() and due_at > now() - interval '15 minutes'
                   order by id limit 100 for update skip locked)
    returning q.*
  )
  select coalesce(jsonb_agg(jsonb_build_object('endpoint', s.endpoint, 'p256dh', s.p256dh, 'auth', s.auth,
      'title', q.title, 'body', q.body, 'tag', q.url || '#' || q.id)), '[]'::jsonb)
    into jobs from claimed q join push_subscriptions s on s.user_id = q.user_id;
  return jsonb_build_object('publicKey', c.public_key, 'privateJwk', c.private_jwk, 'jobs', jobs);
end $$;

-- ------------------------------------------------------------------ permissions
revoke execute on function public.push_save(jsonb), public.push_due(uuid, timestamptz), public.habit_streak(uuid, uuid, text, date),
  public.money_of(text), public.money_sign(text, text), public.nth(bigint), public.push_bundle(), public.push_recap(uuid, text, date)
  from public, anon, authenticated;
grant execute on function public.push_save(jsonb) to authenticated;
