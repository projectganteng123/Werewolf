-- Simulasi game penuh: 5 pemain, semua role
\set ON_ERROR_STOP on
\c wwtest

do $$
declare
  r json; v_rid uuid; code text;
  ids uuid[5]; secrets uuid[5];
  i int;
  wolf int; guard int; seek int; assn int; raja int;
  v_role text; v_room rooms; ev record;
  wolf_target uuid; res json;
  voted int;
begin
  -- 1) Buat room + join
  r := create_room('Admin');
  v_rid := (r->>'room_id')::uuid; code := r->>'code';
  ids[1] := (r->>'player_id')::uuid; secrets[1] := (r->>'secret')::uuid;
  for i in 2..5 loop
    r := join_room(code, 'Pemain' || i);
    ids[i] := (r->>'player_id')::uuid; secrets[i] := (r->>'secret')::uuid;
  end loop;
  raise notice 'Room % dibuat, 5 pemain', code;

  -- 2) Mulai game: 1 wolf, 1 guardian, 1 seeker, 1 assassin, 1 raja
  perform start_game(ids[1], secrets[1],
    '{"werewolf":1,"guardian":1,"seeker":1,"assassin":1,"raja":1}'::jsonb);
  select * into v_room from rooms where id = v_rid;
  assert v_room.status = 'night' and v_room.phase_number = 1, 'harus malam 1';

  -- temukan index tiap role
  for i in 1..5 loop
    select role into v_role from player_private where player_id = ids[i];
    raise notice 'Pemain % = %', i, v_role;
    if v_role = 'werewolf' then wolf := i;
    elsif v_role = 'guardian' then guard := i;
    elsif v_role = 'seeker' then seek := i;
    elsif v_role = 'assassin' then assn := i;
    elsif v_role = 'raja' then raja := i; end if;
  end loop;

  -- 3) MALAM 1: wolf incar raja; guardian lindungi raja; seeker intip wolf; assassin skip
  perform submit_action(ids[wolf], secrets[wolf], 'kill', ids[raja]);
  perform submit_action(ids[guard], secrets[guard], 'protect', ids[raja]);
  res := submit_action(ids[seek], secrets[seek], 'peek', ids[wolf]);
  assert res->>'peek_role' = 'werewolf', 'seeker harus melihat werewolf';
  raise notice 'Seeker melihat: %', res->>'peek_role';
  perform submit_action(ids[assn], secrets[assn], 'skip', null);

  -- semua aktor sudah submit -> malam harus selesai otomatis
  select * into v_room from rooms where id = v_rid;
  assert v_room.status = 'day' and v_room.sub_phase = 'discussion',
    'malam harus selesai otomatis, dapat: ' || v_room.status;
  assert (select count(*) from players where room_id = v_rid and is_alive) = 5,
    'raja harus selamat (dilindungi)';
  assert exists (select 1 from game_events where room_id = v_rid and event_type = 'saved'),
    'harus ada event saved';
  raise notice 'MALAM 1 OK: raja diselamatkan guardian';

  -- 4) percepat diskusi -> voting
  update rooms set phase_end_at = now() - interval '1 second' where id = v_rid;
  perform advance_phase(v_rid);
  select * into v_room from rooms where id = v_rid;
  assert v_room.sub_phase = 'voting', 'harus masuk voting';

  -- 5) Raja membatalkan vote, lalu semua vote wolf -> harus TIDAK ada eksekusi
  perform submit_action(ids[raja], secrets[raja], 'raja_cancel', null);
  for i in 1..5 loop
    perform submit_action(ids[i], secrets[i], 'vote', ids[wolf]);
  end loop;
  select * into v_room from rooms where id = v_rid;
  assert v_room.status = 'night' and v_room.phase_number = 2,
    'setelah semua vote harus lanjut malam 2, dapat: ' || v_room.status || '/' || v_room.phase_number;
  assert (select is_alive from players where id = ids[wolf]), 'wolf harus selamat (raja cancel)';
  raise notice 'SIANG 1 OK: raja membatalkan eksekusi';

  -- 6) MALAM 2: wolf bunuh seeker; guardian skip; assassin bunuh warga... assassin = vigilante
  perform submit_action(ids[wolf], secrets[wolf], 'kill', ids[seek]);
  perform submit_action(ids[guard], secrets[guard], 'skip', null);
  perform submit_action(ids[assn], secrets[assn], 'assassin_kill', ids[guard]);
  select * into v_room from rooms where id = v_rid;
  assert v_room.status = 'day', 'harus pagi hari 2';
  assert not (select is_alive from players where id = ids[seek]), 'seeker harus mati';
  assert not (select is_alive from players where id = ids[guard]), 'guardian harus mati';
  raise notice 'MALAM 2 OK: dua korban (tersisa wolf, assassin, raja) — wolf 1 vs 2, game lanjut';

  -- 7) SIANG 2: wolf pakai day_kill ke assassin -> wolf(1) vs raja(1) -> WOLF MENANG
  update rooms set phase_end_at = now() - interval '1 second' where id = v_rid;
  perform advance_phase(v_rid);
  perform submit_action(ids[wolf], secrets[wolf], 'day_kill', ids[assn]);
  select * into v_room from rooms where id = v_rid;
  assert v_room.status = 'ended' and v_room.winner = 'werewolf',
    'wolf harus menang, dapat: ' || v_room.status || '/' || coalesce(v_room.winner,'?');
  raise notice 'SIANG 2 OK: werewolf menang lewat day kill';

  res := get_game_result(v_rid);
  assert json_array_length(res->'players') = 5, 'reveal 5 pemain';
  raise notice 'HASIL: %', res->>'winner';
  raise notice '=== SEMUA TES LULUS ===';
end $$;
