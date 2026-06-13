-- ============================================================
-- WEREWOLF KAMPUNG — Skema Supabase
-- Jalankan seluruh file ini di Supabase Dashboard > SQL Editor
-- ============================================================

create extension if not exists pgcrypto;

-- ---------- TABEL ----------

create table if not exists public.rooms (
  id uuid primary key default gen_random_uuid(),
  code text unique not null,
  status text not null default 'lobby',          -- 'lobby' | 'night' | 'day' | 'ended'
  sub_phase text,                                 -- saat 'day': 'discussion' | 'voting'
  phase_number int not null default 0,
  phase_end_at timestamptz,
  settings jsonb not null default '{}'::jsonb,
  winner text,                                    -- 'village' | 'werewolf' | 'none'
  created_at timestamptz not null default now()
);

-- Data publik pemain (boleh dilihat semua orang di room)
create table if not exists public.players (
  id uuid primary key default gen_random_uuid(),
  room_id uuid not null references public.rooms(id) on delete cascade,
  name text not null,
  is_alive boolean not null default true,
  is_admin boolean not null default false,
  joined_at timestamptz not null default now()
);

-- Data rahasia pemain (role, secret) — TIDAK bisa dibaca langsung dari client
create table if not exists public.player_private (
  player_id uuid primary key references public.players(id) on delete cascade,
  room_id uuid not null references public.rooms(id) on delete cascade,
  secret uuid not null default gen_random_uuid(),
  role text,                                      -- 'werewolf'|'villager'|'guardian'|'seeker'|'assassin'|'raja'
  abilities_left jsonb not null default '{}'::jsonb
);

-- Aksi pemain — TIDAK bisa dibaca langsung dari client
create table if not exists public.actions (
  id uuid primary key default gen_random_uuid(),
  room_id uuid not null references public.rooms(id) on delete cascade,
  player_id uuid not null references public.players(id) on delete cascade,
  phase text not null,                            -- 'night_1' | 'day_1' | dst
  action_type text not null,                      -- kill|skip|protect|peek|assassin_kill|vote|abstain|day_kill|assassin_day_kill|raja_execute|raja_cancel|surrender
  target_id uuid references public.players(id) on delete set null,
  submitted_at timestamptz not null default now()
);

-- Log kejadian untuk pengumuman (publik)
create table if not exists public.game_events (
  id uuid primary key default gen_random_uuid(),
  room_id uuid not null references public.rooms(id) on delete cascade,
  phase text,
  event_type text not null,
  message text not null,
  created_at timestamptz not null default now()
);

create index if not exists idx_players_room on public.players(room_id);
create index if not exists idx_actions_room_phase on public.actions(room_id, phase);
create index if not exists idx_events_room on public.game_events(room_id, created_at);

-- ---------- RLS ----------
alter table public.rooms enable row level security;
alter table public.players enable row level security;
alter table public.player_private enable row level security;
alter table public.actions enable row level security;
alter table public.game_events enable row level security;

-- rooms/players/game_events: boleh dibaca siapa pun (kode room = "password" room)
create policy "rooms_read"  on public.rooms       for select using (true);
create policy "players_read" on public.players    for select using (true);
create policy "events_read" on public.game_events for select using (true);
-- player_private & actions: TANPA policy sama sekali => tertutup total.
-- Semua tulis/baca sensitif lewat function SECURITY DEFINER di bawah.

-- Realtime
do $$ begin
  alter publication supabase_realtime add table public.rooms;
exception when duplicate_object then null; end $$;
do $$ begin
  alter publication supabase_realtime add table public.players;
exception when duplicate_object then null; end $$;
do $$ begin
  alter publication supabase_realtime add table public.game_events;
exception when duplicate_object then null; end $$;

-- ============================================================
-- HELPER
-- ============================================================

create or replace function public._auth_player(p_player_id uuid, p_secret uuid)
returns public.player_private
language plpgsql security definer set search_path = public as $$
declare pp public.player_private;
begin
  select * into pp from player_private
   where player_id = p_player_id and secret = p_secret;
  if not found then raise exception 'AUTH: pemain tidak valid'; end if;
  return pp;
end $$;

create or replace function public._check_win(p_room_id uuid)
returns text language plpgsql security definer set search_path = public as $$
declare wolves int; others int;
begin
  select count(*) into wolves from players p join player_private pp on pp.player_id = p.id
   where p.room_id = p_room_id and p.is_alive and pp.role = 'werewolf';
  select count(*) into others from players p join player_private pp on pp.player_id = p.id
   where p.room_id = p_room_id and p.is_alive and pp.role <> 'werewolf';
  if wolves = 0 then return 'village'; end if;
  if wolves >= others then return 'werewolf'; end if;
  return null;
end $$;

create or replace function public._end_game(p_room_id uuid, p_winner text)
returns void language plpgsql security definer set search_path = public as $$
begin
  update rooms set status = 'ended', winner = p_winner, sub_phase = null, phase_end_at = null
   where id = p_room_id;
  insert into game_events(room_id, phase, event_type, message)
  values (p_room_id, null, 'game_over',
    case p_winner
      when 'village'  then 'Desa menang! Semua serigala telah dimusnahkan.'
      when 'werewolf' then 'Serigala menang! Desa telah jatuh ke dalam kegelapan.'
      else 'Permainan diakhiri atas kesepakatan bersama.'
    end);
end $$;

-- Apakah target dilindungi Guardian pada ronde n (perlindungan berlaku malam & siang ronde itu)
create or replace function public._is_protected(p_room_id uuid, p_round int, p_target uuid)
returns boolean language sql security definer set search_path = public as $$
  select exists (
    select 1 from actions
    where room_id = p_room_id and phase = 'night_' || p_round
      and action_type = 'protect' and target_id = p_target
  );
$$;

-- ============================================================
-- ROOM: BUAT & GABUNG
-- ============================================================

create or replace function public.create_room(p_name text)
returns json language plpgsql security definer set search_path = public as $$
declare v_code text; v_room uuid; v_player uuid; v_secret uuid; tries int := 0;
begin
  if coalesce(trim(p_name), '') = '' then raise exception 'Nama tidak boleh kosong'; end if;
  loop
    v_code := (
      select string_agg(substr('ABCDEFGHJKMNPQRSTUVWXYZ23456789',
        1 + floor(random() * 31)::int, 1), '')
      from generate_series(1, 6));
    exit when not exists (select 1 from rooms where code = v_code);
    tries := tries + 1;
    if tries > 20 then raise exception 'Gagal membuat kode room'; end if;
  end loop;

  insert into rooms(code) values (v_code) returning id into v_room;
  insert into players(room_id, name, is_admin) values (v_room, trim(p_name), true)
    returning id into v_player;
  insert into player_private(player_id, room_id) values (v_player, v_room)
    returning secret into v_secret;

  return json_build_object('room_id', v_room, 'code', v_code,
                           'player_id', v_player, 'secret', v_secret);
end $$;

create or replace function public.join_room(p_code text, p_name text)
returns json language plpgsql security definer set search_path = public as $$
declare v_room rooms; v_player uuid; v_secret uuid; v_count int;
begin
  if coalesce(trim(p_name), '') = '' then raise exception 'Nama tidak boleh kosong'; end if;
  select * into v_room from rooms where code = upper(trim(p_code));
  if not found then raise exception 'Room tidak ditemukan'; end if;
  if v_room.status <> 'lobby' then raise exception 'Permainan sudah dimulai'; end if;

  select count(*) into v_count from players where room_id = v_room.id;
  if v_count >= 10 then raise exception 'Room penuh (maksimal 10 pemain)'; end if;
  if exists (select 1 from players where room_id = v_room.id
             and lower(name) = lower(trim(p_name))) then
    raise exception 'Nama sudah dipakai di room ini';
  end if;

  insert into players(room_id, name) values (v_room.id, trim(p_name))
    returning id into v_player;
  insert into player_private(player_id, room_id) values (v_player, v_room.id)
    returning secret into v_secret;

  return json_build_object('room_id', v_room.id, 'code', v_room.code,
                           'player_id', v_player, 'secret', v_secret);
end $$;

-- ============================================================
-- MULAI GAME & PEMBAGIAN ROLE
-- ============================================================
-- p_settings: {"werewolf":2,"guardian":1,"seeker":0,"assassin":1,"raja":0}
-- atau '{}'::jsonb untuk aturan default.

create or replace function public.start_game(p_player_id uuid, p_secret uuid, p_settings jsonb default '{}'::jsonb)
returns void language plpgsql security definer set search_path = public as $$
declare
  me player_private; v_room rooms; n_players int;
  n_wolf int; n_guard int; n_seek int; n_assn int; n_raja int; n_special int;
  roles text[] := '{}'; r record; i int := 0;
  vig_pool text[] := array['guardian','seeker','assassin','raja'];
begin
  me := _auth_player(p_player_id, p_secret);
  select * into v_room from rooms where id = me.room_id for update;
  if v_room.status <> 'lobby' then raise exception 'Permainan sudah dimulai'; end if;
  if not exists (select 1 from players where id = p_player_id and is_admin) then
    raise exception 'Hanya admin yang bisa memulai game';
  end if;

  select count(*) into n_players from players where room_id = v_room.id;
  if n_players < 4 or n_players > 10 then
    raise exception 'Jumlah pemain harus 4-10 (sekarang %)', n_players;
  end if;

  if p_settings ? 'werewolf' then
    n_wolf  := greatest(coalesce((p_settings->>'werewolf')::int, 1), 1);
    n_guard := greatest(coalesce((p_settings->>'guardian')::int, 0), 0);
    n_seek  := greatest(coalesce((p_settings->>'seeker')::int, 0), 0);
    n_assn  := greatest(coalesce((p_settings->>'assassin')::int, 0), 0);
    n_raja  := least(greatest(coalesce((p_settings->>'raja')::int, 0), 0), 1);
  else
    -- DEFAULT: 4-6 pemain = 1 serigala, 7-10 = 2; vigilante = jumlah serigala, jenis acak
    n_wolf := case when n_players <= 6 then 1 else 2 end;
    n_guard := 0; n_seek := 0; n_assn := 0; n_raja := 0;
    for i in 1..n_wolf loop
      case vig_pool[1 + floor(random() * 4)::int]
        when 'guardian' then n_guard := n_guard + 1;
        when 'seeker'   then n_seek := n_seek + 1;
        when 'assassin' then n_assn := n_assn + 1;
        else n_raja := least(n_raja + 1, 1);
      end case;
    end loop;
  end if;

  n_special := n_wolf + n_guard + n_seek + n_assn + n_raja;
  if n_special > n_players then raise exception 'Jumlah role melebihi jumlah pemain'; end if;
  if n_wolf >= n_players - n_wolf then raise exception 'Serigala terlalu banyak untuk jumlah pemain ini'; end if;

  roles := '{}';
  for i in 1..n_wolf  loop roles := array_append(roles, 'werewolf'); end loop;
  for i in 1..n_guard loop roles := array_append(roles, 'guardian'); end loop;
  for i in 1..n_seek  loop roles := array_append(roles, 'seeker');   end loop;
  for i in 1..n_assn  loop roles := array_append(roles, 'assassin'); end loop;
  for i in 1..n_raja  loop roles := array_append(roles, 'raja');     end loop;
  for i in 1..(n_players - n_special) loop roles := array_append(roles, 'villager'); end loop;

  i := 0;
  for r in (select id from players where room_id = v_room.id order by random()) loop
    i := i + 1;
    update player_private set
      role = roles[i],
      abilities_left = case roles[i]
        when 'guardian' then '{"protect":3}'::jsonb
        when 'assassin' then '{"kills":2}'::jsonb
        else '{}'::jsonb end
    where player_id = r.id;
  end loop;

  update rooms set
    status = 'night', sub_phase = null, phase_number = 1,
    phase_end_at = now() + interval '90 seconds',
    settings = jsonb_build_object('werewolf', n_wolf, 'guardian', n_guard,
      'seeker', n_seek, 'assassin', n_assn, 'raja', n_raja)
  where id = v_room.id;

  insert into game_events(room_id, phase, event_type, message)
  values (v_room.id, 'night_1', 'phase', 'Malam pertama tiba. Desa tertidur...');
end $$;

-- ============================================================
-- LIHAT ROLE SENDIRI
-- ============================================================

create or replace function public.get_my_role(p_player_id uuid, p_secret uuid)
returns json language plpgsql security definer set search_path = public as $$
declare me player_private;
begin
  me := _auth_player(p_player_id, p_secret);
  return json_build_object('role', me.role, 'abilities_left', me.abilities_left);
end $$;

-- ============================================================
-- RESOLUSI MALAM
-- ============================================================

create or replace function public._resolve_night(p_room_id uuid, p_force boolean)
returns void language plpgsql security definer set search_path = public as $$
declare
  v_room rooms; ph text; n int;
  required int; submitted int;
  v_dead boolean := false; v_saved boolean := false;
  a record; v_target uuid; v_name text; w text;
begin
  select * into v_room from rooms where id = p_room_id for update;
  if v_room.status <> 'night' then return; end if;
  n := v_room.phase_number; ph := 'night_' || n;

  -- Pemain yang WAJIB beraksi malam ini
  select count(*) into required
  from players p join player_private pp on pp.player_id = p.id
  where p.room_id = p_room_id and p.is_alive and (
    pp.role = 'werewolf'
    or (pp.role = 'guardian' and coalesce((pp.abilities_left->>'protect')::int,0) > 0)
    or (pp.role = 'seeker' and n % 2 = 1)
    or (pp.role = 'assassin' and coalesce((pp.abilities_left->>'kills')::int,0) > 0));

  select count(distinct player_id) into submitted
  from actions where room_id = p_room_id and phase = ph
    and action_type in ('kill','skip','protect','peek','assassin_kill');

  -- Selesaikan malam jika: semua aktor sudah submit, ATAU timer habis, ATAU dipaksa
  if submitted < required
     and not p_force
     and now() < coalesce(v_room.phase_end_at, now()) then
    return; -- belum waktunya
  end if;

  -- 1) Assassin kill (malam)
  for a in (select * from actions where room_id = p_room_id and phase = ph
            and action_type = 'assassin_kill' order by submitted_at) loop
    if a.target_id is not null and exists (select 1 from players where id = a.target_id and is_alive) then
      if _is_protected(p_room_id, n, a.target_id) then
        v_saved := true;
      else
        update players set is_alive = false where id = a.target_id;
        select name into v_name from players where id = a.target_id;
        insert into game_events(room_id, phase, event_type, message)
        values (p_room_id, ph, 'death', v_name || ' ditemukan tewas pagi ini.');
        v_dead := true;
      end if;
    end if;
  end loop;

  -- 2) Werewolf kill: jika beberapa serigala memilih target berbeda, pilih acak
  select target_id into v_target from actions
  where room_id = p_room_id and phase = ph and action_type = 'kill'
    and target_id is not null
  order by random() limit 1;

  if v_target is not null and exists (select 1 from players where id = v_target and is_alive) then
    if _is_protected(p_room_id, n, v_target) then
      v_saved := true;
    else
      update players set is_alive = false where id = v_target;
      select name into v_name from players where id = v_target;
      insert into game_events(room_id, phase, event_type, message)
      values (p_room_id, ph, 'death', v_name || ' ditemukan tewas pagi ini.');
      v_dead := true;
    end if;
  end if;

  if v_saved then
    insert into game_events(room_id, phase, event_type, message)
    values (p_room_id, ph, 'saved', 'Seseorang diselamatkan semalam.');
  end if;
  if not v_dead and not v_saved then
    insert into game_events(room_id, phase, event_type, message)
    values (p_room_id, ph, 'quiet', 'Semalam berlalu tenang.');
  end if;

  w := _check_win(p_room_id);
  if w is not null then perform _end_game(p_room_id, w); return; end if;

  update rooms set status = 'day', sub_phase = 'discussion',
    phase_end_at = now() + interval '180 seconds'
  where id = p_room_id;
  insert into game_events(room_id, phase, event_type, message)
  values (p_room_id, 'day_' || n, 'phase', 'Pagi hari ke-' || n || '. Waktunya berdiskusi!');
end $$;

-- ============================================================
-- RESOLUSI VOTE SIANG
-- ============================================================

create or replace function public._resolve_day_vote(p_room_id uuid)
returns void language plpgsql security definer set search_path = public as $$
declare
  v_room rooms; ph text; n int;
  top_target uuid; top_count int; tie boolean; v_name text; w text;
  cancelled boolean;
begin
  select * into v_room from rooms where id = p_room_id for update;
  if v_room.status <> 'day' or v_room.sub_phase <> 'voting' then return; end if;
  n := v_room.phase_number; ph := 'day_' || n;

  cancelled := exists (select 1 from actions where room_id = p_room_id
                       and phase = ph and action_type = 'raja_cancel');

  select target_id, count(*) into top_target, top_count
  from actions
  where room_id = p_room_id and phase = ph and action_type = 'vote' and target_id is not null
  group by target_id order by count(*) desc limit 1;

  tie := top_target is not null and (
    select count(*) from (
      select target_id from actions
      where room_id = p_room_id and phase = ph and action_type = 'vote' and target_id is not null
      group by target_id having count(*) = top_count) t) > 1;

  if cancelled then
    -- Raja sudah membatalkan; tidak ada eksekusi (pengumuman sudah dibuat saat Raja menekan tombol)
    null;
  elsif top_target is not null and not tie
        and exists (select 1 from players where id = top_target and is_alive) then
    update players set is_alive = false where id = top_target;
    select name into v_name from players where id = top_target;
    insert into game_events(room_id, phase, event_type, message)
    values (p_room_id, ph, 'execution', v_name || ' dieksekusi oleh suara rakyat.');
  else
    insert into game_events(room_id, phase, event_type, message)
    values (p_room_id, ph, 'no_execution', 'Rakyat tidak mencapai kesepakatan hari ini.');
  end if;

  w := _check_win(p_room_id);
  if w is not null then perform _end_game(p_room_id, w); return; end if;

  update rooms set status = 'night', sub_phase = null,
    phase_number = n + 1, phase_end_at = now() + interval '90 seconds'
  where id = p_room_id;
  insert into game_events(room_id, phase, event_type, message)
  values (p_room_id, 'night_' || (n + 1), 'phase', 'Malam ke-' || (n + 1) || ' tiba. Desa tertidur...');
end $$;

-- ============================================================
-- ADVANCE PHASE (dipanggil client mana pun saat timer habis — idempoten)
-- ============================================================

create or replace function public.advance_phase(p_room_id uuid)
returns void language plpgsql security definer set search_path = public as $$
declare v_room rooms;
begin
  select * into v_room from rooms where id = p_room_id for update;
  if v_room.status in ('lobby','ended') then return; end if;
  if v_room.phase_end_at is null or now() < v_room.phase_end_at then return; end if;

  if v_room.status = 'night' then
    perform _resolve_night(p_room_id, true);
  elsif v_room.status = 'day' and v_room.sub_phase = 'discussion' then
    update rooms set sub_phase = 'voting', phase_end_at = now() + interval '90 seconds'
    where id = p_room_id;
    insert into game_events(room_id, phase, event_type, message)
    values (p_room_id, 'day_' || v_room.phase_number, 'phase',
            'Diskusi selesai. Waktunya memberikan suara!');
  elsif v_room.status = 'day' and v_room.sub_phase = 'voting' then
    perform _resolve_day_vote(p_room_id);
  end if;
end $$;

-- ============================================================
-- SUBMIT AKSI (semua aksi pemain lewat sini, tervalidasi)
-- ============================================================

create or replace function public.submit_action(
  p_player_id uuid, p_secret uuid, p_action_type text, p_target_id uuid default null)
returns json language plpgsql security definer set search_path = public as $$
declare
  me player_private; v_room rooms; ph text; n int;
  v_me_pub players; v_target players; v_result json := '{}'::json;
  last_protect uuid; w text; alive_count int; voted int; surrenders int;
begin
  me := _auth_player(p_player_id, p_secret);
  select * into v_me_pub from players where id = p_player_id;
  select * into v_room from rooms where id = me.room_id for update;

  if v_room.status in ('lobby','ended') then raise exception 'Permainan tidak sedang berlangsung'; end if;
  if not v_me_pub.is_alive then raise exception 'Pemain yang mati tidak bisa beraksi'; end if;

  n := v_room.phase_number;
  ph := v_room.status || '_' || n;

  if p_target_id is not null then
    select * into v_target from players where id = p_target_id and room_id = v_room.id;
    if not found then raise exception 'Target tidak valid'; end if;
  end if;

  -- ===== MENYERAH (kapan saja) =====
  if p_action_type = 'surrender' then
    if not exists (select 1 from actions where room_id = v_room.id
                   and player_id = p_player_id and action_type = 'surrender') then
      insert into actions(room_id, player_id, phase, action_type)
      values (v_room.id, p_player_id, ph, 'surrender');
    end if;
    select count(distinct a.player_id) into surrenders
    from actions a join players p on p.id = a.player_id
    where a.room_id = v_room.id and a.action_type = 'surrender' and p.is_alive;
    select count(*) into alive_count from players where room_id = v_room.id and is_alive;
    if surrenders * 2 > alive_count then
      perform _end_game(v_room.id, 'none');
    end if;
    return json_build_object('ok', true, 'surrenders', surrenders, 'needed', alive_count / 2 + 1);
  end if;

  -- ===== AKSI MALAM =====
  if v_room.status = 'night' then
    if exists (select 1 from actions where room_id = v_room.id and phase = ph
               and player_id = p_player_id
               and action_type in ('kill','skip','protect','peek','assassin_kill')) then
      raise exception 'Kamu sudah beraksi malam ini';
    end if;

    if p_action_type = 'kill' then
      if me.role <> 'werewolf' then raise exception 'Bukan kemampuanmu'; end if;
      if p_target_id is null or p_target_id = p_player_id or not v_target.is_alive then
        raise exception 'Target tidak valid'; end if;

    elsif p_action_type = 'protect' then
      if me.role <> 'guardian' then raise exception 'Bukan kemampuanmu'; end if;
      if coalesce((me.abilities_left->>'protect')::int,0) <= 0 then
        raise exception 'Perlindungan sudah habis'; end if;
      if p_target_id is null or not v_target.is_alive then raise exception 'Target tidak valid'; end if;
      select target_id into last_protect from actions
      where room_id = v_room.id and player_id = p_player_id and action_type = 'protect'
      order by submitted_at desc limit 1;
      if last_protect = p_target_id then
        raise exception 'Tidak bisa melindungi orang yang sama dua kali berturut-turut'; end if;
      update player_private set abilities_left =
        jsonb_set(abilities_left, '{protect}',
          to_jsonb(coalesce((abilities_left->>'protect')::int,0) - 1))
      where player_id = p_player_id;

    elsif p_action_type = 'peek' then
      if me.role <> 'seeker' then raise exception 'Bukan kemampuanmu'; end if;
      if n % 2 = 0 then raise exception 'Penglihatan hanya bisa dipakai di malam ganjil'; end if;
      if p_target_id is null or p_target_id = p_player_id or not v_target.is_alive then
        raise exception 'Target tidak valid'; end if;
      select json_build_object('peek_role', pp.role, 'peek_name', pl.name) into v_result
      from player_private pp join players pl on pl.id = pp.player_id
      where pp.player_id = p_target_id;

    elsif p_action_type = 'assassin_kill' then
      if me.role <> 'assassin' then raise exception 'Bukan kemampuanmu'; end if;
      if coalesce((me.abilities_left->>'kills')::int,0) <= 0 then
        raise exception 'Jatah membunuhmu sudah habis'; end if;
      if p_target_id is null or p_target_id = p_player_id or not v_target.is_alive then
        raise exception 'Target tidak valid'; end if;
      update player_private set abilities_left =
        jsonb_set(abilities_left, '{kills}',
          to_jsonb(coalesce((abilities_left->>'kills')::int,0) - 1))
      where player_id = p_player_id;

    elsif p_action_type = 'skip' then
      null; -- selalu boleh
    else
      raise exception 'Aksi tidak dikenal untuk malam hari';
    end if;

    insert into actions(room_id, player_id, phase, action_type, target_id)
    values (v_room.id, p_player_id, ph, p_action_type, p_target_id);

    perform _resolve_night(v_room.id, false);
    return coalesce(v_result, '{}'::json);
  end if;

  -- ===== AKSI SIANG =====
  if v_room.status = 'day' then

    if p_action_type in ('vote','abstain') then
      if v_room.sub_phase <> 'voting' then raise exception 'Belum waktunya voting'; end if;
      if p_action_type = 'vote' and (p_target_id is null or not v_target.is_alive) then
        raise exception 'Target tidak valid'; end if;
      delete from actions where room_id = v_room.id and phase = ph
        and player_id = p_player_id and action_type in ('vote','abstain');
      insert into actions(room_id, player_id, phase, action_type, target_id)
      values (v_room.id, p_player_id, ph, p_action_type,
              case when p_action_type = 'vote' then p_target_id else null end);

      select count(distinct a.player_id) into voted
      from actions a join players p on p.id = a.player_id
      where a.room_id = v_room.id and a.phase = ph
        and a.action_type in ('vote','abstain') and p.is_alive;
      select count(*) into alive_count from players where room_id = v_room.id and is_alive;
      if voted >= alive_count then perform _resolve_day_vote(v_room.id); end if;
      return json_build_object('ok', true);

    elsif p_action_type = 'day_kill' then
      if me.role <> 'werewolf' then raise exception 'Bukan kemampuanmu'; end if;
      if exists (select 1 from actions where room_id = v_room.id and phase = ph
                 and player_id = p_player_id and action_type = 'day_kill') then
        raise exception 'Kamu sudah menyerang hari ini'; end if;
      if p_target_id is null or p_target_id = p_player_id or not v_target.is_alive then
        raise exception 'Target tidak valid'; end if;
      insert into actions(room_id, player_id, phase, action_type, target_id)
      values (v_room.id, p_player_id, ph, 'day_kill', p_target_id);
      if _is_protected(v_room.id, n, p_target_id) then
        insert into game_events(room_id, phase, event_type, message)
        values (v_room.id, ph, 'saved', v_me_pub.name || ' mencoba membunuh ' ||
                v_target.name || ', tetapi serangan digagalkan!');
      else
        update players set is_alive = false where id = p_target_id;
        insert into game_events(room_id, phase, event_type, message)
        values (v_room.id, ph, 'day_kill', v_me_pub.name || ' membunuh ' ||
                v_target.name || ' di hadapan semua orang!');
        w := _check_win(v_room.id);
        if w is not null then perform _end_game(v_room.id, w); end if;
      end if;
      return json_build_object('ok', true);

    elsif p_action_type = 'assassin_day_kill' then
      if me.role <> 'assassin' then raise exception 'Bukan kemampuanmu'; end if;
      if coalesce((me.abilities_left->>'kills')::int,0) <= 0 then
        raise exception 'Jatah membunuhmu sudah habis'; end if;
      if p_target_id is null or p_target_id = p_player_id or not v_target.is_alive then
        raise exception 'Target tidak valid'; end if;
      update player_private set abilities_left =
        jsonb_set(abilities_left, '{kills}',
          to_jsonb(coalesce((abilities_left->>'kills')::int,0) - 1))
      where player_id = p_player_id;
      insert into actions(room_id, player_id, phase, action_type, target_id)
      values (v_room.id, p_player_id, ph, 'assassin_day_kill', p_target_id);
      if _is_protected(v_room.id, n, p_target_id) then
        insert into game_events(room_id, phase, event_type, message)
        values (v_room.id, ph, 'saved', v_me_pub.name || ' mencoba membunuh ' ||
                v_target.name || ', tetapi serangan digagalkan!');
      else
        update players set is_alive = false where id = p_target_id;
        insert into game_events(room_id, phase, event_type, message)
        values (v_room.id, ph, 'day_kill', v_me_pub.name || ' membunuh ' ||
                v_target.name || ' di hadapan semua orang!');
        w := _check_win(v_room.id);
        if w is not null then perform _end_game(v_room.id, w); end if;
      end if;
      return json_build_object('ok', true);

    elsif p_action_type = 'raja_execute' then
      if me.role <> 'raja' then raise exception 'Bukan kemampuanmu'; end if;
      if exists (select 1 from actions where room_id = v_room.id and phase = ph
                 and player_id = p_player_id
                 and action_type in ('raja_execute','raja_cancel')) then
        raise exception 'Kemampuan Raja hanya sekali per siang'; end if;
      if p_target_id is null or not v_target.is_alive then raise exception 'Target tidak valid'; end if;
      insert into actions(room_id, player_id, phase, action_type, target_id)
      values (v_room.id, p_player_id, ph, 'raja_execute', p_target_id);
      update players set is_alive = false where id = p_target_id;
      insert into game_events(room_id, phase, event_type, message)
      values (v_room.id, ph, 'raja_execute',
              'Raja memutuskan untuk menggantung ' || v_target.name || '.');
      w := _check_win(v_room.id);
      if w is not null then
        perform _end_game(v_room.id, w);
      else
        -- Keputusan Raja mengakhiri hari: langsung ke malam berikutnya
        update rooms set status = 'night', sub_phase = null,
          phase_number = n + 1, phase_end_at = now() + interval '90 seconds'
        where id = v_room.id;
        insert into game_events(room_id, phase, event_type, message)
        values (v_room.id, 'night_' || (n + 1), 'phase',
                'Malam ke-' || (n + 1) || ' tiba. Desa tertidur...');
      end if;
      return json_build_object('ok', true);

    elsif p_action_type = 'raja_cancel' then
      if me.role <> 'raja' then raise exception 'Bukan kemampuanmu'; end if;
      if exists (select 1 from actions where room_id = v_room.id and phase = ph
                 and player_id = p_player_id
                 and action_type in ('raja_execute','raja_cancel')) then
        raise exception 'Kemampuan Raja hanya sekali per siang'; end if;
      insert into actions(room_id, player_id, phase, action_type)
      values (v_room.id, p_player_id, ph, 'raja_cancel');
      insert into game_events(room_id, phase, event_type, message)
      values (v_room.id, ph, 'raja_cancel', 'Raja membatalkan keputusan rakyat.');
      return json_build_object('ok', true);

    else
      raise exception 'Aksi tidak dikenal untuk siang hari';
    end if;
  end if;

  raise exception 'Aksi tidak valid';
end $$;

-- ============================================================
-- STATUS AKSI SAYA (untuk render UI setelah refresh)
-- ============================================================

create or replace function public.get_my_phase_state(p_player_id uuid, p_secret uuid)
returns json language plpgsql security definer set search_path = public as $$
declare me player_private; v_room rooms; ph text; acted boolean; voted_for uuid; lp uuid;
begin
  me := _auth_player(p_player_id, p_secret);
  select * into v_room from rooms where id = me.room_id;
  ph := v_room.status || '_' || v_room.phase_number;
  acted := exists (select 1 from actions where room_id = v_room.id and phase = ph
    and player_id = p_player_id
    and action_type in ('kill','skip','protect','peek','assassin_kill'));
  select target_id into voted_for from actions where room_id = v_room.id and phase = ph
    and player_id = p_player_id and action_type in ('vote','abstain')
    order by submitted_at desc limit 1;
  select target_id into lp from actions where room_id = v_room.id
    and player_id = p_player_id and action_type = 'protect'
    order by submitted_at desc limit 1;
  return json_build_object(
    'role', me.role, 'abilities_left', me.abilities_left,
    'night_acted', acted, 'voted_for', voted_for, 'has_voted',
      exists (select 1 from actions where room_id = v_room.id and phase = ph
        and player_id = p_player_id and action_type in ('vote','abstain')),
    'last_protected', lp,
    'day_killed', exists (select 1 from actions where room_id = v_room.id and phase = ph
        and player_id = p_player_id and action_type in ('day_kill','assassin_day_kill')),
    'raja_used', exists (select 1 from actions where room_id = v_room.id and phase = ph
        and player_id = p_player_id and action_type in ('raja_execute','raja_cancel')));
end $$;

-- Jumlah pemain hidup yang sudah vote (untuk indikator "x/y sudah vote")
create or replace function public.get_vote_progress(p_room_id uuid)
returns json language plpgsql security definer set search_path = public as $$
declare v_room rooms; voted int; alive int;
begin
  select * into v_room from rooms where id = p_room_id;
  select count(distinct a.player_id) into voted
  from actions a join players p on p.id = a.player_id
  where a.room_id = p_room_id and a.phase = 'day_' || v_room.phase_number
    and a.action_type in ('vote','abstain') and p.is_alive;
  select count(*) into alive from players where room_id = p_room_id and is_alive;
  return json_build_object('voted', voted, 'alive', alive);
end $$;

-- ============================================================
-- HASIL AKHIR (reveal semua role saat game berakhir)
-- ============================================================

create or replace function public.get_game_result(p_room_id uuid)
returns json language plpgsql security definer set search_path = public as $$
declare v_room rooms;
begin
  select * into v_room from rooms where id = p_room_id;
  if v_room.status <> 'ended' then raise exception 'Permainan belum berakhir'; end if;
  return json_build_object(
    'winner', v_room.winner,
    'players', (select json_agg(json_build_object(
        'name', p.name, 'role', pp.role, 'is_alive', p.is_alive) order by pp.role)
      from players p join player_private pp on pp.player_id = p.id
      where p.room_id = p_room_id));
end $$;

-- ---------- GRANTS ----------
grant execute on function
  public.create_room(text), public.join_room(text, text),
  public.start_game(uuid, uuid, jsonb), public.get_my_role(uuid, uuid),
  public.submit_action(uuid, uuid, text, uuid), public.advance_phase(uuid),
  public.get_my_phase_state(uuid, uuid), public.get_vote_progress(uuid),
  public.get_game_result(uuid)
to anon, authenticated;
