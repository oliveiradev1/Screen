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
--     com limite rígido de 4 pessoas aplicado no banco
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

-- Índices das consultas quentes: limpeza por last_seen_at, salas do
-- usuário e salas antigas vazias.
create index if not exists screen_members_last_seen_idx
  on public.screen_members (last_seen_at);
create index if not exists screen_members_user_idx
  on public.screen_members (user_id, last_seen_at);
create index if not exists screen_rooms_created_idx
  on public.screen_rooms (created_at);

-- Rate limit por usuário autenticado (anônimo ou Discord). Sem acesso
-- pela API: só as funções security definer leem e escrevem aqui.
create table if not exists public.screen_rate_limits (
  user_id uuid not null,
  action text not null,
  window_start timestamptz not null,
  hits int not null default 0,
  primary key (user_id, action, window_start)
);
alter table public.screen_rate_limits enable row level security;
revoke all on public.screen_rate_limits from public, anon, authenticated;

-- Controle da limpeza: no máximo uma vez por minuto, mesmo com muita
-- gente criando e entrando em sala ao mesmo tempo.
create table if not exists public.screen_meta (
  key text primary key,
  value timestamptz not null
);
alter table public.screen_meta enable row level security;
revoke all on public.screen_meta from public, anon, authenticated;

-- Registra um hit e diz se ainda está dentro do limite da janela.
create or replace function public.screen_rate_hit(
  p_user uuid,
  p_action text,
  p_limit int,
  p_window interval
)
returns boolean
language plpgsql
security definer
set search_path = public
as $$
declare
  v_window timestamptz := date_bin(p_window, now(), timestamptz 'epoch');
  v_hits int;
begin
  insert into public.screen_rate_limits (user_id, action, window_start, hits)
  values (p_user, p_action, v_window, 1)
  on conflict (user_id, action, window_start)
  do update set hits = public.screen_rate_limits.hits + 1
  returning hits into v_hits;
  return v_hits <= p_limit;
end;
$$;
revoke all on function public.screen_rate_hit(uuid, text, int, interval)
  from public, anon, authenticated;

-- Nick é texto de exibição: sem caracteres de controle, até 24.
create or replace function public.screen_clean_nick(p_nick text)
returns text
language sql
immutable
as $$
  select left(
    regexp_replace(coalesce(nullif(trim(p_nick), ''), 'Alguém'),
                   '[[:cntrl:]]', '', 'g'),
    24
  );
$$;
revoke all on function public.screen_clean_nick(text)
  from public, anon, authenticated;

-- Limpeza: membro sem sinal de vida há 3 minutos é considerado fora.
-- O heartbeat roda a cada 20s, mas aba em segundo plano, suspensão do
-- navegador e do computador atrasam timers; 3 minutos absorve a
-- oscilação curta sem manter fantasma para sempre, e quem volta depois
-- disso é recolocado pelo heartbeat com a própria identidade.
-- Sala vazia há mais de 1 hora é apagada.
create or replace function public.screen_cleanup()
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_last timestamptz;
begin
  -- uma limpeza por vez, e no máximo uma por minuto
  if not pg_try_advisory_xact_lock(hashtext('screen_cleanup')) then
    return;
  end if;
  select value into v_last from public.screen_meta where key = 'last_cleanup';
  if v_last is not null and v_last > now() - interval '60 seconds' then
    return;
  end if;
  insert into public.screen_meta (key, value) values ('last_cleanup', now())
  on conflict (key) do update set value = now();

  delete from public.screen_members
  where last_seen_at < now() - interval '3 minutes';

  delete from public.screen_rooms r
  where r.created_at < now() - interval '1 hour'
    and not exists (
      select 1 from public.screen_members m where m.room_code = r.code
    );

  delete from public.screen_rate_limits
  where window_start < now() - interval '1 day';
end;
$$;

create or replace function public.create_room(p_code text, p_nick text)
returns text
language plpgsql
security definer
set search_path = public
as $$
declare
  v_user uuid := auth.uid();
  v_active int;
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

  -- trava a sala: criação e recuperação não disputam com entradas
  perform 1 from public.screen_rooms where code = p_code for update;

  -- quem já é membro (ex.: recarregou a página) continua dentro
  if exists (
    select 1 from public.screen_members
    where room_code = p_code and user_id = v_user
  ) then
    update public.screen_members
    set nick = public.screen_clean_nick(p_nick), last_seen_at = now()
    where room_code = p_code and user_id = v_user;
    return 'ok';
  end if;

  -- código já existia com gente dentro: não entra por cima
  if exists (select 1 from public.screen_members where room_code = p_code) then
    return 'exists';
  end if;

  -- antiabuso: no máximo 10 salas novas por hora e 4 salas ativas
  -- ao mesmo tempo por usuário
  if not public.screen_rate_hit(v_user, 'create_room', 10, interval '1 hour') then
    return 'rate_limited';
  end if;
  select count(*) into v_active
  from public.screen_members
  where user_id = v_user and last_seen_at > now() - interval '3 minutes';
  if v_active >= 4 then
    return 'rate_limited';
  end if;

  insert into public.screen_members (room_code, user_id, nick)
  values (p_code, v_user, public.screen_clean_nick(p_nick));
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
    set nick = public.screen_clean_nick(p_nick), last_seen_at = now()
    where room_code = p_code and user_id = v_user;
    return 'ok';
  end if;

  -- antiabuso: entradas novas limitadas por usuário (recuperação de
  -- quem já é membro não passa por aqui)
  if not public.screen_rate_hit(v_user, 'join_room', 60, interval '1 hour') then
    return 'rate_limited';
  end if;

  select count(*) into v_count
  from public.screen_members
  where room_code = p_code;

  if v_count >= 4 then
    return 'full';
  end if;

  insert into public.screen_members (room_code, user_id, nick)
  values (p_code, v_user, public.screen_clean_nick(p_nick));
  return 'ok';
end;
$$;

-- Retorna 'ok' se o registro de membro segue vivo e 'gone' se ele foi
-- limpo após uma queda longa; o cliente usa isso para recolocar a
-- pessoa na sala com a própria identidade autenticada.
drop function if exists public.heartbeat_room(text);
create function public.heartbeat_room(p_code text)
returns text
language plpgsql
security definer
set search_path = public
as $$
declare
  v_rows int;
begin
  if auth.uid() is null then
    return 'unauthorized';
  end if;
  update public.screen_members
  set last_seen_at = now()
  where room_code = p_code and user_id = auth.uid();
  get diagnostics v_rows = row_count;
  return case when v_rows > 0 then 'ok' else 'gone' end;
end;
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
      and m.last_seen_at > now() - interval '4 minutes'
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
      and m.last_seen_at > now() - interval '4 minutes'
  )
);
-- Screen migration 003: identidade assinada da sinalização e
-- rate limit global do TURN. Incremental e segura sobre banco
-- existente: só cria objetos novos, não apaga nem altera dados.
-- Rode no SQL Editor do Supabase.

-- Chave pública de cada membro, vinculada ao auth.uid() de quem
-- registra. Sem acesso direto: só pelas funções abaixo.
create table if not exists public.screen_peer_keys (
  room_code text not null references public.screen_rooms (code) on delete cascade,
  user_id uuid not null,
  public_key jsonb not null,
  updated_at timestamptz not null default now(),
  primary key (room_code, user_id)
);
alter table public.screen_peer_keys enable row level security;
revoke all on public.screen_peer_keys from public, anon, authenticated;

-- Registra a própria chave; exige ser membro atual da sala.
create or replace function public.register_peer_key(p_code text, p_public_key jsonb)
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
  if p_public_key is null
     or jsonb_typeof(p_public_key) <> 'object'
     or length(p_public_key::text) > 1024
     or p_public_key->>'kty' <> 'EC'
     or p_public_key->>'crv' <> 'P-256'
     or p_public_key->>'x' is null
     or p_public_key->>'y' is null then
    return 'invalid';
  end if;
  if not exists (
    select 1 from public.screen_members
    where room_code = p_code and user_id = v_user
  ) then
    return 'not_a_member';
  end if;
  insert into public.screen_peer_keys (room_code, user_id, public_key)
  values (p_code, v_user, p_public_key)
  on conflict (room_code, user_id)
  do update set public_key = excluded.public_key, updated_at = now();
  return 'ok';
end;
$$;

-- Chaves públicas dos membros da sala, só para quem é membro dela.
create or replace function public.room_peer_keys(p_code text)
returns table (user_id uuid, public_key jsonb)
language plpgsql
security definer
set search_path = public
as $$
begin
  if auth.uid() is null then
    return;
  end if;
  if not exists (
    select 1 from public.screen_members m
    where m.room_code = p_code and m.user_id = auth.uid()
  ) then
    return;
  end if;
  return query
    select k.user_id, k.public_key
    from public.screen_peer_keys k
    join public.screen_members m
      on m.room_code = k.room_code and m.user_id = k.user_id
    where k.room_code = p_code;
end;
$$;

-- Rate limit global de emissão de credenciais TURN: 30 por usuário
-- a cada 10 minutos, contado no banco (vale entre instâncias
-- serverless). Retorna true se ainda pode emitir.
create or replace function public.turn_rate_hit()
returns boolean
language plpgsql
security definer
set search_path = public
as $$
begin
  if auth.uid() is null then
    return false;
  end if;
  return public.screen_rate_hit(auth.uid(), 'turn_credentials', 30, interval '10 minutes');
end;
$$;

revoke all on function public.register_peer_key(text, jsonb) from public, anon;
revoke all on function public.room_peer_keys(text) from public, anon;
revoke all on function public.turn_rate_hit() from public, anon;
grant execute on function public.register_peer_key(text, jsonb) to authenticated;
grant execute on function public.room_peer_keys(text) to authenticated;
grant execute on function public.turn_rate_hit() to authenticated;
