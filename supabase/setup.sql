-- Screen: sinalização WebRTC no Supabase
--
-- Rode este arquivo inteiro no SQL Editor do seu projeto Supabase.
-- Antes disso, ative o login anônimo em:
--   Authentication > Sign In / Providers > Anonymous sign-ins
-- (é invisível para quem usa: ninguém cria conta nem digita senha,
--  serve só para o banco saber quem é membro de cada sala)
--
-- O que isto cria:
--   * duas tabelas mínimas (salas e membros), sem histórico
--   * funções para criar, entrar, manter presença e sair da sala,
--     com limite rígido de 2 pessoas aplicado no banco
--   * políticas RLS que só deixam membros da sala usarem o canal
--     privado de sinalização dela (Broadcast + Presence)
-- Vídeo e áudio nunca passam por aqui: vão direto entre navegadores.

create table if not exists public.screen_rooms (
  code text primary key,
  created_at timestamptz not null default now()
);

create table if not exists public.screen_members (
  room_code text not null references public.screen_rooms (code) on delete cascade,
  user_id uuid not null,
  nick text not null,
  joined_at timestamptz not null default now(),
  last_seen_at timestamptz not null default now(),
  primary key (room_code, user_id)
);

-- Sem acesso direto de escrita: só as funções abaixo (security definer)
-- mexem nas tabelas. A única leitura permitida é a da própria linha de
-- membro, porque a política do canal privado (no fim deste arquivo)
-- consulta esta tabela com as permissões de quem está entrando; sem
-- esta política a consulta volta vazia e o canal é recusado.
alter table public.screen_rooms enable row level security;
alter table public.screen_members enable row level security;

drop policy if exists "members read own membership" on public.screen_members;
create policy "members read own membership"
on public.screen_members
for select
to authenticated
using (user_id = (select auth.uid()));

-- a política acima só vale com o privilégio de leitura na tabela;
-- sem este grant a consulta da autorização falha com permission denied
grant select on public.screen_members to authenticated;

-- Limpeza: membro sem sinal de vida há 45 segundos é considerado fora;
-- sala vazia há mais de 1 hora é apagada.
create or replace function public.screen_cleanup()
returns void
language sql
security definer
set search_path = public
as $$
  delete from public.screen_members
  where last_seen_at < now() - interval '45 seconds';

  delete from public.screen_rooms r
  where r.created_at < now() - interval '1 hour'
    and not exists (
      select 1 from public.screen_members m where m.room_code = r.code
    );
$$;

create or replace function public.create_room(p_code text, p_nick text)
returns text
language plpgsql
security definer
set search_path = public
as $$
declare
  v_user uuid := auth.uid();
begin
  if v_user is null then
    return 'unauthorized';
  end if;
  if p_code !~ '^[A-HJ-KM-NP-Z2-9]{4}(-[A-HJ-KM-NP-Z2-9]{4}){3}$' then
    return 'invalid';
  end if;

  perform public.screen_cleanup();

  insert into public.screen_rooms (code) values (p_code)
  on conflict (code) do nothing;

  -- quem já é membro (ex.: recarregou a página) continua dentro
  if exists (
    select 1 from public.screen_members
    where room_code = p_code and user_id = v_user
  ) then
    update public.screen_members
    set nick = left(p_nick, 24), last_seen_at = now()
    where room_code = p_code and user_id = v_user;
    return 'ok';
  end if;

  -- código já existia com gente dentro: não entra por cima
  if exists (select 1 from public.screen_members where room_code = p_code) then
    return 'exists';
  end if;

  insert into public.screen_members (room_code, user_id, nick)
  values (p_code, v_user, left(p_nick, 24));
  return 'ok';
end;
$$;

create or replace function public.join_room(p_code text, p_nick text)
returns text
language plpgsql
security definer
set search_path = public
as $$
declare
  v_user uuid := auth.uid();
  v_count int;
begin
  if v_user is null then
    return 'unauthorized';
  end if;
  if p_code !~ '^[A-HJ-KM-NP-Z2-9]{4}(-[A-HJ-KM-NP-Z2-9]{4}){3}$' then
    return 'invalid';
  end if;

  perform public.screen_cleanup();

  -- trava a sala para duas entradas simultâneas não furarem o limite
  perform 1 from public.screen_rooms where code = p_code for update;
  if not found then
    return 'not_found';
  end if;

  if exists (
    select 1 from public.screen_members
    where room_code = p_code and user_id = v_user
  ) then
    update public.screen_members
    set nick = left(p_nick, 24), last_seen_at = now()
    where room_code = p_code and user_id = v_user;
    return 'ok';
  end if;

  select count(*) into v_count
  from public.screen_members
  where room_code = p_code;

  if v_count >= 2 then
    return 'full';
  end if;

  insert into public.screen_members (room_code, user_id, nick)
  values (p_code, v_user, left(p_nick, 24));
  return 'ok';
end;
$$;

create or replace function public.heartbeat_room(p_code text)
returns void
language sql
security definer
set search_path = public
as $$
  update public.screen_members
  set last_seen_at = now()
  where room_code = p_code and user_id = auth.uid();
$$;

create or replace function public.leave_room(p_code text)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  delete from public.screen_members
  where room_code = p_code and user_id = auth.uid();

  delete from public.screen_rooms r
  where r.code = p_code
    and not exists (
      select 1 from public.screen_members m where m.room_code = r.code
    );
end;
$$;

revoke all on function public.screen_cleanup() from public, anon, authenticated;
revoke all on function public.create_room(text, text) from public, anon;
revoke all on function public.join_room(text, text) from public, anon;
revoke all on function public.heartbeat_room(text) from public, anon;
revoke all on function public.leave_room(text) from public, anon;

grant execute on function public.create_room(text, text) to authenticated;
grant execute on function public.join_room(text, text) to authenticated;
grant execute on function public.heartbeat_room(text) to authenticated;
grant execute on function public.leave_room(text) to authenticated;

-- Canal privado de sinalização: o tópico é 'screen:<código da sala>'.
-- SELECT = receber Broadcast/Presence, INSERT = enviar.
-- Só membro atual da sala passa nos dois.
drop policy if exists "screen members can receive" on realtime.messages;
create policy "screen members can receive"
on realtime.messages
for select
to authenticated
using (
  realtime.messages.extension in ('broadcast', 'presence')
  and exists (
    select 1
    from public.screen_members m
    where m.user_id = (select auth.uid())
      and 'screen:' || m.room_code = (select realtime.topic())
      and m.last_seen_at > now() - interval '2 minutes'
  )
);

drop policy if exists "screen members can send" on realtime.messages;
create policy "screen members can send"
on realtime.messages
for insert
to authenticated
with check (
  realtime.messages.extension in ('broadcast', 'presence')
  and exists (
    select 1
    from public.screen_members m
    where m.user_id = (select auth.uid())
      and 'screen:' || m.room_code = (select realtime.topic())
      and m.last_seen_at > now() - interval '2 minutes'
  )
);
