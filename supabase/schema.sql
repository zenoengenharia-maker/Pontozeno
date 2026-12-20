-- ═══════════════════════════════════════════════════════════════════
-- PontoZeno / ZENO Gestão — schema Supabase (Postgres + Auth + RLS + Storage)
-- Cole este arquivo inteiro no SQL Editor do Supabase e clique em RUN.
-- Não contém nenhuma senha ou chave. Nunca use a service_role no app.
-- ═══════════════════════════════════════════════════════════════════

create extension if not exists pgcrypto;

-- ── Perfis: 1 linha por usuário do Supabase Auth ───────────────────
create table if not exists public.perfis (
  user_id uuid primary key references auth.users(id) on delete cascade,
  nome text not null default '',
  email text not null default '',
  papel text not null default 'consulta'
    check (papel in ('dono','financeiro','lider','consulta','admin','ponto')),
  obras text[] not null default '{}',
  ativo boolean not null default true,
  criado_em timestamptz not null default now()
);

-- ── Dados do app: 1 linha por registro (chave → valor JSON) ────────
-- Ex.: func:123, reg:2026-12:123, pag:2026-12:123, nf:456,
--      confirm:2026-12:Nome%20da%20Obra, motivo:2026-12:123 (motivo do
--      trabalho excepcional em folga/feriado), fech:2026-12, audit:...
create table if not exists public.dados (
  chave text primary key,
  valor jsonb not null,
  por text,
  atualizado timestamptz not null default now()
);
create index if not exists dados_prefixo_idx on public.dados (split_part(chave, ':', 1));

alter table public.perfis enable row level security;
alter table public.dados enable row level security;

-- ── Helpers (security definer p/ não recursar nas policies) ────────
create or replace function public.meu_papel()
returns text language sql stable security definer set search_path = public as $$
  select case papel when 'admin' then 'dono' when 'ponto' then 'lider' else papel end
  from public.perfis where user_id = auth.uid() and ativo
$$;

create or replace function public.minhas_obras()
returns text[] language sql stable security definer set search_path = public as $$
  select coalesce(obras, '{}') from public.perfis where user_id = auth.uid() and ativo
$$;

-- Líder só enxerga/escreve ponto e confirmação da(s) obra(s) dele,
-- mais a lista de obras, a config e a equipe (sem salário) da obra dele.
create or replace function public.lider_pode_chave(p_chave text)
returns boolean language plpgsql stable security definer set search_path = public as $$
declare
  v_obras text[] := public.minhas_obras();
  v_tipo text := split_part(p_chave, ':', 1);
  v_obra text;
begin
  if v_tipo in ('obras','cfg') then return true; end if;
  if v_tipo = 'equipe' then
    select valor->>'obra' into v_obra from public.dados where chave = p_chave;
    return v_obra is not null and v_obra = any(v_obras);
  end if;
  if v_tipo in ('reg','motivo') then
    -- reg:CICLO:FUNC_ID → obra vem da linha equipe:FUNC_ID
    select valor->>'obra' into v_obra from public.dados
      where chave = 'equipe:' || split_part(p_chave, ':', 3);
    return v_obra is not null and v_obra = any(v_obras);
  end if;
  if v_tipo = 'confirm' then
    -- confirm:CICLO:OBRA_URLENCODED (só %20 e afins simples)
    v_obra := replace(split_part(p_chave, ':', 3), '%20', ' ');
    return v_obra = any(v_obras);
  end if;
  return false;
end $$;

-- ── Policies: perfis ────────────────────────────────────────────────
drop policy if exists perfis_select on public.perfis;
create policy perfis_select on public.perfis for select to authenticated
  using (user_id = auth.uid() or public.meu_papel() = 'dono');

drop policy if exists perfis_insert on public.perfis;
create policy perfis_insert on public.perfis for insert to authenticated
  with check (public.meu_papel() = 'dono');

drop policy if exists perfis_update on public.perfis;
create policy perfis_update on public.perfis for update to authenticated
  using (public.meu_papel() = 'dono') with check (public.meu_papel() = 'dono');

drop policy if exists perfis_delete on public.perfis;
create policy perfis_delete on public.perfis for delete to authenticated
  using (public.meu_papel() = 'dono' and user_id <> auth.uid());

-- ── Policies: dados ─────────────────────────────────────────────────
drop policy if exists dados_select on public.dados;
create policy dados_select on public.dados for select to authenticated
  using (
    public.meu_papel() in ('dono','financeiro','consulta')
    or (public.meu_papel() = 'lider' and public.lider_pode_chave(chave))
  );

drop policy if exists dados_insert on public.dados;
create policy dados_insert on public.dados for insert to authenticated
  with check (
    public.meu_papel() in ('dono','financeiro')
    or (public.meu_papel() = 'lider'
        and split_part(chave, ':', 1) in ('reg','motivo','confirm')
        and public.lider_pode_chave(chave))
  );

drop policy if exists dados_update on public.dados;
create policy dados_update on public.dados for update to authenticated
  using (
    public.meu_papel() in ('dono','financeiro')
    or (public.meu_papel() = 'lider'
        and split_part(chave, ':', 1) in ('reg','motivo','confirm')
        and public.lider_pode_chave(chave))
  )
  with check (
    public.meu_papel() in ('dono','financeiro')
    or (public.meu_papel() = 'lider'
        and split_part(chave, ':', 1) in ('reg','motivo','confirm')
        and public.lider_pode_chave(chave))
  );

-- Excluir: dono/financeiro; auditoria nunca se apaga pela API.
drop policy if exists dados_delete on public.dados;
create policy dados_delete on public.dados for delete to authenticated
  using (
    public.meu_papel() in ('dono','financeiro')
    and split_part(chave, ':', 1) <> 'audit'
  );

-- ── Trava do fechamento no banco: aprovar/reabrir é só do dono ─────
create or replace function public.trava_fechamento()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if split_part(new.chave, ':', 1) = 'fech' then
    if new.valor->>'status' = 'aprovado' and public.meu_papel() <> 'dono' then
      raise exception 'Só o dono aprova o fechamento.';
    end if;
    if tg_op = 'UPDATE'
       and old.valor->>'status' in ('aprovado','pago')
       and new.valor->>'status' = 'conferido'
       and public.meu_papel() <> 'dono' then
      raise exception 'Só o dono reabre ciclo aprovado/pago.';
    end if;
  end if;
  new.atualizado := now();
  return new;
end $$;

drop trigger if exists trg_trava_fechamento on public.dados;
create trigger trg_trava_fechamento
  before insert or update on public.dados
  for each row execute function public.trava_fechamento();

-- ── Primeiro usuário vira Dono; os próximos nascem inativos ────────
create or replace function public.criar_perfil_novo_usuario()
returns trigger language plpgsql security definer set search_path = public as $$
declare v_primeiro boolean;
begin
  select not exists (select 1 from public.perfis) into v_primeiro;
  insert into public.perfis (user_id, nome, email, papel, ativo)
  values (new.id,
          coalesce(new.raw_user_meta_data->>'nome', ''),
          coalesce(new.email, ''),
          case when v_primeiro then 'dono' else 'consulta' end,
          v_primeiro)
  on conflict (user_id) do nothing;
  return new;
end $$;

drop trigger if exists trg_novo_usuario on auth.users;
create trigger trg_novo_usuario
  after insert on auth.users
  for each row execute function public.criar_perfil_novo_usuario();

-- Se o Dono foi criado antes de rodar este SQL, o app chama esta
-- função no primeiro login e ela cria o perfil de Dono (só se a
-- tabela de perfis estiver vazia).
create or replace function public.reivindicar_primeiro_dono()
returns boolean language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is null then return false; end if;
  if exists (select 1 from public.perfis) then return false; end if;
  insert into public.perfis (user_id, nome, email, papel, ativo)
  select id, coalesce(raw_user_meta_data->>'nome',''), coalesce(email,''), 'dono', true
  from auth.users where id = auth.uid()
  on conflict (user_id) do nothing;
  return true;
end $$;
grant execute on function public.reivindicar_primeiro_dono() to authenticated;

-- ── Storage: bucket privado de comprovantes/anexos ─────────────────
insert into storage.buckets (id, name, public)
values ('comprovantes', 'comprovantes', false)
on conflict (id) do nothing;

drop policy if exists comprovantes_select on storage.objects;
create policy comprovantes_select on storage.objects for select to authenticated
  using (bucket_id = 'comprovantes' and public.meu_papel() in ('dono','financeiro'));

drop policy if exists comprovantes_insert on storage.objects;
create policy comprovantes_insert on storage.objects for insert to authenticated
  with check (bucket_id = 'comprovantes' and public.meu_papel() in ('dono','financeiro'));

drop policy if exists comprovantes_update on storage.objects;
create policy comprovantes_update on storage.objects for update to authenticated
  using (bucket_id = 'comprovantes' and public.meu_papel() in ('dono','financeiro'))
  with check (bucket_id = 'comprovantes' and public.meu_papel() in ('dono','financeiro'));

drop policy if exists comprovantes_delete on storage.objects;
create policy comprovantes_delete on storage.objects for delete to authenticated
  using (bucket_id = 'comprovantes' and public.meu_papel() in ('dono','financeiro'));

-- ── Realtime: app escuta mudanças na tabela dados ──────────────────
do $$
begin
  if not exists (
    select 1 from pg_publication_tables
    where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'dados'
  ) then
    alter publication supabase_realtime add table public.dados;
  end if;
end $$;
