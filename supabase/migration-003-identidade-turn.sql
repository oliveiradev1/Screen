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
