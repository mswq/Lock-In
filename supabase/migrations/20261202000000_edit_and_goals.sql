-- Edit your own posts, and weekly goals for good habits. Safe to run more than once.

-- ------------------------------------------------------------------ weekly goals
-- Days a week (1–7); 0 means no goal. The old "goal" column was never shown, so it's left alone.
alter table public.habits add column if not exists week_goal int not null default 0;
alter table public.habits drop constraint if exists habits_week_goal_check;
alter table public.habits add constraint habits_week_goal_check check (week_goal between 0 and 7);
grant update (week_goal) on public.habits to authenticated;

-- ------------------------------------------------------------------ edit a post
-- Only the note, amount and photos can change: the habit and the time stay as posted, so streaks can't be rewritten.
alter table public.logs add column if not exists edited_at timestamptz;
grant update (note, amount, photo, photos) on public.logs to authenticated;

drop policy if exists "edit own posts" on public.logs;
create policy "edit own posts" on public.logs for update to authenticated
  using (user_id = auth.uid()) with check (user_id = auth.uid() and is_member(group_id));

-- The database stamps the edit time itself.
create or replace function public.logs_mark_edited() returns trigger
language plpgsql set search_path = public as $$
begin
  if (new.note, new.amount, new.photo, new.photos) is distinct from (old.note, old.amount, old.photo, old.photos) then
    new.edited_at := now();
  end if;
  return new;
end $$;
drop trigger if exists logs_mark_edited on public.logs;
create trigger logs_mark_edited before update on public.logs for each row execute function public.logs_mark_edited();
