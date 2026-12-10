-- Kallemni (كلمني) - voice rooms for language practice. Fresh schema, no Star Chat data.
create extension if not exists pgcrypto;

-- profiles
create table if not exists public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  username text unique not null,
  display_name text,
  native_lang text default 'ar',
  target_lang text default 'en',
  level text default 'beginner' check (level in ('beginner','intermediate','advanced')),
  avatar_url text,
  bio text,
  role text default 'user' check (role in ('user','host','admin')),
  banned boolean default false,
  public_id bigserial unique,
  minutes_spoken int default 0,
  streak int default 0,
  last_practice date,
  created_at timestamptz default now()
);

create table if not exists public.rooms (
  id uuid primary key default gen_random_uuid(),
  title text not null,
  topic text,
  target_lang text default 'en',
  level text default 'beginner' check (level in ('beginner','intermediate','advanced')),
  host_id uuid references public.profiles(id) on delete set null,
  status text default 'scheduled' check (status in ('scheduled','live','ended')),
  starts_at timestamptz,
  seat_count int default 8,
  listener_cap int default 20,
  listeners int default 0,
  is_official boolean default false,
  cover text,
  created_at timestamptz default now()
);

create table if not exists public.room_seats (
  room_id uuid references public.rooms(id) on delete cascade,
  seat_index int not null,
  user_id uuid references public.profiles(id) on delete cascade,
  muted boolean default true,
  joined_at timestamptz default now(),
  primary key (room_id, seat_index)
);

create table if not exists public.room_members (
  room_id uuid references public.rooms(id) on delete cascade,
  user_id uuid references public.profiles(id) on delete cascade,
  role text default 'listener' check (role in ('host','speaker','listener')),
  joined_at timestamptz default now(),
  last_seen timestamptz default now(),
  primary key (room_id, user_id)
);

create table if not exists public.room_messages (
  id bigserial primary key,
  room_id uuid references public.rooms(id) on delete cascade,
  user_id uuid references public.profiles(id) on delete set null,
  username text,
  kind text default 'chat' check (kind in ('chat','system','correction')),
  body text not null,
  created_at timestamptz default now()
);

create table if not exists public.hand_requests (
  id uuid primary key default gen_random_uuid(),
  room_id uuid references public.rooms(id) on delete cascade,
  user_id uuid references public.profiles(id) on delete cascade,
  username text,
  status text default 'pending' check (status in ('pending','accepted','declined','cancelled')),
  created_at timestamptz default now(),
  unique (room_id, user_id)
);

create table if not exists public.corrections (
  id uuid primary key default gen_random_uuid(),
  room_id uuid references public.rooms(id) on delete set null,
  from_user uuid references public.profiles(id) on delete set null,
  from_name text,
  to_user uuid references public.profiles(id) on delete cascade,
  original text,
  corrected text not null,
  note text,
  created_at timestamptz default now()
);

create table if not exists public.moments (
  id uuid primary key default gen_random_uuid(),
  user_id uuid references public.profiles(id) on delete cascade,
  username text,
  body text not null,
  lang text default 'en',
  created_at timestamptz default now()
);

create table if not exists public.moment_corrections (
  id uuid primary key default gen_random_uuid(),
  moment_id uuid references public.moments(id) on delete cascade,
  user_id uuid references public.profiles(id) on delete set null,
  username text,
  corrected text not null,
  note text,
  created_at timestamptz default now()
);

create table if not exists public.talk_sessions (
  id bigserial primary key,
  user_id uuid references public.profiles(id) on delete cascade,
  room_id uuid references public.rooms(id) on delete set null,
  seconds int not null default 0,
  created_at timestamptz default now()
);

create table if not exists public.reports (
  id uuid primary key default gen_random_uuid(),
  reporter_id uuid references public.profiles(id) on delete set null,
  target_user uuid references public.profiles(id) on delete set null,
  room_id uuid references public.rooms(id) on delete set null,
  reason text,
  detail text,
  status text default 'open' check (status in ('open','closed')),
  created_at timestamptz default now()
);

create table if not exists public.badges (
  id text primary key,
  name_ar text not null,
  icon text,
  minutes_required int default 0
);

create table if not exists public.user_badges (
  user_id uuid references public.profiles(id) on delete cascade,
  badge_id text references public.badges(id) on delete cascade,
  earned_at timestamptz default now(),
  primary key (user_id, badge_id)
);

create table if not exists public.app_config (
  key text primary key,
  value text
);

-- RLS
alter table public.profiles enable row level security;
alter table public.rooms enable row level security;
alter table public.room_seats enable row level security;
alter table public.room_members enable row level security;
alter table public.room_messages enable row level security;
alter table public.hand_requests enable row level security;
alter table public.corrections enable row level security;
alter table public.moments enable row level security;
alter table public.moment_corrections enable row level security;
alter table public.talk_sessions enable row level security;
alter table public.reports enable row level security;
alter table public.badges enable row level security;
alter table public.user_badges enable row level security;
alter table public.app_config enable row level security;

create policy p_profiles_read on public.profiles for select using (true);
create policy p_profiles_upd on public.profiles for update using (auth.uid() = id) with check (auth.uid() = id);
create policy p_profiles_ins on public.profiles for insert with check (auth.uid() = id);

create policy p_rooms_read on public.rooms for select using (true);
create policy p_rooms_ins on public.rooms for insert with check (auth.uid() = host_id);
create policy p_rooms_upd on public.rooms for update using (auth.uid() = host_id);

create policy p_seats_read on public.room_seats for select using (true);
create policy p_seats_ins on public.room_seats for insert with check (auth.uid() = user_id);
create policy p_seats_del on public.room_seats for delete using (auth.uid() = user_id or exists (select 1 from public.rooms r where r.id = room_id and r.host_id = auth.uid()));

create policy p_members_read on public.room_members for select using (true);
create policy p_members_ins on public.room_members for insert with check (auth.uid() = user_id);
create policy p_members_upd on public.room_members for update using (auth.uid() = user_id);
create policy p_members_del on public.room_members for delete using (auth.uid() = user_id);

create policy p_msgs_read on public.room_messages for select using (true);
create policy p_msgs_ins on public.room_messages for insert with check (auth.uid() = user_id);

create policy p_hand_read on public.hand_requests for select using (true);
create policy p_hand_ins on public.hand_requests for insert with check (auth.uid() = user_id);
create policy p_hand_upd on public.hand_requests for update using (true);
create policy p_hand_del on public.hand_requests for delete using (auth.uid() = user_id);

create policy p_corr_read on public.corrections for select using (auth.uid() = to_user or auth.uid() = from_user);
create policy p_corr_ins on public.corrections for insert with check (auth.uid() = from_user);

create policy p_mom_read on public.moments for select using (true);
create policy p_mom_ins on public.moments for insert with check (auth.uid() = user_id);
create policy p_mom_del on public.moments for delete using (auth.uid() = user_id);

create policy p_mc_read on public.moment_corrections for select using (true);
create policy p_mc_ins on public.moment_corrections for insert with check (auth.uid() = user_id);

create policy p_talk_read on public.talk_sessions for select using (true);
create policy p_talk_ins on public.talk_sessions for insert with check (auth.uid() = user_id);

create policy p_rep_ins on public.reports for insert with check (auth.uid() = reporter_id);
create policy p_rep_read on public.reports for select using (auth.uid() = reporter_id);

create policy p_badges_read on public.badges for select using (true);
create policy p_ub_read on public.user_badges for select using (true);
create policy p_ub_ins on public.user_badges for insert with check (auth.uid() = user_id);
create policy p_cfg_read on public.app_config for select using (true);

-- profile auto-create
create or replace function public.handle_new_user() returns trigger language plpgsql security definer as $$
begin
  insert into public.profiles (id, username, display_name)
  values (new.id, coalesce(new.raw_user_meta_data->>'username', split_part(new.email,'@',1)), coalesce(new.raw_user_meta_data->>'username', split_part(new.email,'@',1)))
  on conflict (id) do nothing;
  return new;
end $$;
drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created after insert on auth.users for each row execute function public.handle_new_user();

-- realtime
alter publication supabase_realtime add table public.room_messages;
alter publication supabase_realtime add table public.hand_requests;
alter publication supabase_realtime add table public.room_seats;
alter publication supabase_realtime add table public.room_members;

-- seed
insert into public.badges (id,name_ar,icon,minutes_required) values
 ('first_word','أول كلمة','🗣️',1),
 ('ten_min','عشر دقايق','⏱️',10),
 ('hour','ساعة كلام','🎧',60),
 ('week_streak','أسبوع متواصل','🔥',0)
on conflict do nothing;

insert into public.app_config (key,value) values
 ('app_name','كلمني'),
 ('weekly_leaderboard','true')
on conflict do nothing;
