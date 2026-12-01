-- ADHONEP-SC · v3.26 — Eleição de diretoria (pacote 3, "Modo Eleição") (claude v1.19)
-- STATUS: APLICADA em 01/12/2026 (só cria objetos novos; nada existente alterado, por isso sem backup de dados)
--
-- Base: modelo oficial "Formulário de Eleição de Diretoria" (docs/modelos-oficiais/formulario-eleicao-diretoria.jpg).
-- Decisões do Eduardo (17/11 e 01/12/2026):
--   - o secretário (ou o presidente) preenche a ata no sistema; o diretor regional aprova;
--   - a diretoria nova só vale depois da aprovação do diretor regional;
--   - o moderador/regente entra só pelo nome (não precisa de login);
--   - vale para as 3 diretorias do mesmo formulário: Homens, Apoio Feminino e Apoio Jovem;
--   - CPF e endereço: a diretoria vê (administrador, diretor estadual, diretor regional, presidente/secretário e
--     coordenadores do capítulo); sócio e público NÃO;
--   - o campo "fax" do papel vira "informação adicional".
--
-- Só CRIA coisas novas (2 tabelas, funções, regras). Não altera nada que já existe. Sem DROP.
-- Ao aprovar, a função adh_election_decide registra os mandatos em leader_mandates (fecha o mandato anterior do
-- mesmo cargo) e, na diretoria dos homens, atualiza presidente/vice em chapters. Tudo fica no Histórico de ações.
-- Caminho de volta (precisa do OK do Eduardo, é destrutivo): drop das funções adh_election_* e das tabelas
-- adh_election_members e adh_elections.

-- 1) tabelas
create table if not exists public.adh_elections (
  id bigint generated always as identity primary key,
  chapter_id bigint not null references public.chapters(id) on delete cascade,
  board text not null check (board in ('homens', 'feminino', 'jovem')),
  status text not null default 'rascunho' check (status in ('rascunho', 'enviada', 'aprovada', 'recusada')),
  election_date date,
  mandate_end date,
  moderator_name text check (length(moderator_name) <= 200),
  regional_director_name text check (length(regional_director_name) <= 200),
  ch_number text check (length(ch_number) <= 30),
  ch_address text check (length(ch_address) <= 300),
  ch_bairro text check (length(ch_bairro) <= 120),
  ch_city text check (length(ch_city) <= 120),
  ch_cep text check (length(ch_cep) <= 20),
  ch_uf text check (length(ch_uf) <= 2),
  notes text check (length(notes) <= 2000),
  created_at timestamptz not null default now(),
  created_by uuid default auth.uid(),
  updated_at timestamptz not null default now(),
  updated_by uuid,
  submitted_at timestamptz,
  submitted_by uuid,
  decided_at timestamptz,
  decided_by uuid,
  decision_notes text check (length(decision_notes) <= 2000)
);
create index if not exists adh_elections_chapter on public.adh_elections (chapter_id, status);

create table if not exists public.adh_election_members (
  id bigint generated always as identity primary key,
  election_id bigint not null references public.adh_elections(id) on delete cascade,
  cargo text not null check (cargo in ('presidente', 'vice1', 'vice2', 'sec1', 'sec2', 'tes1', 'tes2', 'dir_socios', 'voz')),
  reeleito boolean not null default false,
  nome text check (length(nome) <= 200),
  cpf text check (length(cpf) <= 20),
  endereco text check (length(endereco) <= 300),
  bairro text check (length(bairro) <= 120),
  cidade text check (length(cidade) <= 120),
  cep text check (length(cep) <= 20),
  uf text check (length(uf) <= 2),
  telefone text check (length(telefone) <= 40),
  email text check (length(email) <= 200),
  info_adicional text check (length(info_adicional) <= 500),
  unique (election_id, cargo)
);

alter table public.adh_elections enable row level security;
alter table public.adh_election_members enable row level security;
-- ninguém sem login enxerga (o Supabase dá acesso ao "anon" por padrão em tabela nova)
revoke all on public.adh_elections from anon;
revoke all on public.adh_election_members from anon;
grant select, insert, update, delete on public.adh_elections to authenticated;
grant select, insert, update, delete on public.adh_election_members to authenticated;

-- 2) quem vê, quem preenche, quem aprova
-- vê: a diretoria (administrador, diretor estadual, diretor regional, presidente/secretário e coordenadores do capítulo)
create or replace function public.adh_election_can_see(p_chapter bigint)
returns boolean language sql stable security definer set search_path to '' as $$
  select public.adh_can_see_report_chapter(p_chapter) or public.adh_is_coordinator_of(p_chapter);
$$;
-- preenche: administrador, diretor estadual, diretor regional e presidente/secretário (qualquer diretoria);
-- coordenadora de apoio feminino só a do Apoio Feminino; coordenador de apoio jovem só a do Apoio Jovem
create or replace function public.adh_election_can_edit(p_chapter bigint, p_board text)
returns boolean language sql stable security definer set search_path to '' as $$
  select public.is_state_admin()
      or public.adh_has_role('state_director')
      or public.adh_is_regional_director_of(p_chapter)
      or public.adh_is_president_of(p_chapter)
      or exists (select 1 from public.user_roles ur
                  where ur.user_id = auth.uid() and ur.is_active and ur.chapter_id = p_chapter
                    and ((p_board = 'feminino' and ur.role = 'women_coordinator')
                      or (p_board = 'jovem' and ur.role = 'youth_coordinator')));
$$;
-- aprova: diretor regional do capítulo, diretor estadual ou administrador
create or replace function public.adh_election_can_decide(p_chapter bigint)
returns boolean language sql stable security definer set search_path to '' as $$
  select public.is_state_admin() or public.adh_has_role('state_director') or public.adh_is_regional_director_of(p_chapter);
$$;
revoke all on function public.adh_election_can_see(bigint) from public, anon;
revoke all on function public.adh_election_can_edit(bigint, text) from public, anon;
revoke all on function public.adh_election_can_decide(bigint) from public, anon;
grant execute on function public.adh_election_can_see(bigint) to authenticated;
grant execute on function public.adh_election_can_edit(bigint, text) to authenticated;
grant execute on function public.adh_election_can_decide(bigint) to authenticated;

-- 3) regras de acesso (sem DROP: só cria se ainda não existe)
do $$ begin
  if not exists (select 1 from pg_policies where schemaname = 'public' and tablename = 'adh_elections' and policyname = 'el_select') then
    create policy el_select on public.adh_elections for select to authenticated
      using (public.adh_election_can_see(chapter_id));
  end if;
  if not exists (select 1 from pg_policies where schemaname = 'public' and tablename = 'adh_elections' and policyname = 'el_insert') then
    create policy el_insert on public.adh_elections for insert to authenticated
      with check (status = 'rascunho' and public.adh_election_can_edit(chapter_id, board));
  end if;
  -- só se edita rascunho ou ata devolvida; enviar/aprovar/devolver é pelas funções abaixo
  if not exists (select 1 from pg_policies where schemaname = 'public' and tablename = 'adh_elections' and policyname = 'el_update') then
    create policy el_update on public.adh_elections for update to authenticated
      using (status in ('rascunho', 'recusada') and public.adh_election_can_edit(chapter_id, board))
      with check (status in ('rascunho', 'recusada') and public.adh_election_can_edit(chapter_id, board));
  end if;
  -- rascunho pode ser descartado por quem preenche; ata enviada/aprovada fica guardada (só o administrador apaga)
  if not exists (select 1 from pg_policies where schemaname = 'public' and tablename = 'adh_elections' and policyname = 'el_delete') then
    create policy el_delete on public.adh_elections for delete to authenticated
      using (public.is_state_admin() or (status = 'rascunho' and public.adh_election_can_edit(chapter_id, board)));
  end if;
  if not exists (select 1 from pg_policies where schemaname = 'public' and tablename = 'adh_election_members' and policyname = 'em_select') then
    create policy em_select on public.adh_election_members for select to authenticated
      using (exists (select 1 from public.adh_elections e where e.id = election_id and public.adh_election_can_see(e.chapter_id)));
  end if;
  if not exists (select 1 from pg_policies where schemaname = 'public' and tablename = 'adh_election_members' and policyname = 'em_write') then
    create policy em_write on public.adh_election_members for all to authenticated
      using (exists (select 1 from public.adh_elections e where e.id = election_id
                      and e.status in ('rascunho', 'recusada') and public.adh_election_can_edit(e.chapter_id, e.board)))
      with check (exists (select 1 from public.adh_elections e where e.id = election_id
                      and e.status in ('rascunho', 'recusada') and public.adh_election_can_edit(e.chapter_id, e.board)));
  end if;
end $$;

-- 4) carimbo de quem criou/alterou + histórico de ações
create or replace function public.adh_election_stamp()
returns trigger language plpgsql security definer set search_path to '' as $$
begin
  if tg_op = 'INSERT' then new.created_at := now(); new.created_by := auth.uid(); end if;
  new.updated_at := now(); new.updated_by := auth.uid();
  return new;
end $$;
revoke all on function public.adh_election_stamp() from public, anon, authenticated;
create or replace trigger adh_elections_stamp before insert or update on public.adh_elections
  for each row execute function public.adh_election_stamp();
create or replace trigger adh_elections_audit after insert or update or delete on public.adh_elections
  for each row execute function public.adh_audit_row();

-- 5) nome do cargo (igual ao formulário) e rótulo do mandato
create or replace function public.adh_election_label(p_board text, p_cargo text)
returns text language sql immutable set search_path to '' as $$
  select case p_board
    when 'homens' then case p_cargo
      when 'presidente' then 'Presidente do capítulo' when 'vice1' then 'Vice-presidente do capítulo'
      when 'vice2' then '2º Vice-presidente do capítulo' when 'sec1' then '1º Secretário do capítulo'
      when 'sec2' then '2º Secretário do capítulo' when 'tes1' then '1º Tesoureiro do capítulo'
      when 'tes2' then '2º Tesoureiro do capítulo' when 'dir_socios' then 'Diretor de sócios do capítulo'
      when 'voz' then 'Homem-voz do capítulo' end
    when 'feminino' then case p_cargo
      when 'presidente' then 'Coordenadora de Apoio Feminino' when 'vice1' then '1ª Vice-coordenadora de Apoio Feminino'
      when 'vice2' then '2ª Vice-coordenadora de Apoio Feminino' when 'sec1' then '1ª Secretária de Apoio Feminino'
      when 'sec2' then '2ª Secretária de Apoio Feminino' when 'tes1' then '1ª Tesoureira de Apoio Feminino'
      when 'tes2' then '2ª Tesoureira de Apoio Feminino' when 'dir_socios' then 'Diretora de sócias'
      when 'voz' then 'Mulher-voz' end
    when 'jovem' then case p_cargo
      when 'presidente' then 'Coordenador de Jovens' when 'vice1' then '1º Vice-coordenador de Apoio Jovem'
      when 'vice2' then '2º Vice-coordenador de Apoio Jovem' when 'sec1' then '1º Secretário de Apoio Jovem'
      when 'sec2' then '2º Secretário de Apoio Jovem' when 'tes1' then '1º Tesoureiro de Apoio Jovem'
      when 'tes2' then '2º Tesoureiro de Apoio Jovem' when 'dir_socios' then 'Diretor de sócios jovem'
      when 'voz' then 'Jovem-voz' end
  end;
$$;
revoke all on function public.adh_election_label(text, text) from public, anon;
grant execute on function public.adh_election_label(text, text) to authenticated;

-- 6) enviar ao diretor regional
create or replace function public.adh_election_submit(p_id bigint)
returns text language plpgsql security definer set search_path to '' as $$
declare e public.adh_elections;
begin
  if auth.uid() is null then raise exception 'Entre na sua conta.' using errcode = '42501'; end if;
  select * into e from public.adh_elections where id = p_id for update;
  if not found then raise exception 'Ata não encontrada.'; end if;
  if not public.adh_election_can_edit(e.chapter_id, e.board) then raise exception 'Sem permissão para enviar esta ata.' using errcode = '42501'; end if;
  if e.status not in ('rascunho', 'recusada') then raise exception 'Esta ata já foi enviada.'; end if;
  if e.election_date is null then raise exception 'Informe a data da eleição.'; end if;
  if coalesce(trim(e.moderator_name), '') = '' then raise exception 'Informe o nome do moderador da eleição.'; end if;
  if not exists (select 1 from public.adh_election_members m where m.election_id = p_id and m.cargo = 'presidente' and coalesce(trim(m.nome), '') <> '') then
    raise exception 'Informe quem foi eleito para o primeiro cargo (presidente ou coordenador).';
  end if;
  update public.adh_elections set status = 'enviada', submitted_at = now(), submitted_by = auth.uid() where id = p_id;
  return 'enviada';
end $$;

-- 7) aprovar (a diretoria nova passa a valer) ou devolver para correção
create or replace function public.adh_election_decide(p_id bigint, p_approve boolean, p_notes text default null)
returns text language plpgsql security definer set search_path to '' as $$
declare e public.adh_elections; m record; v_label text; v_end date; v_pres text; v_vice text;
begin
  if auth.uid() is null then raise exception 'Entre na sua conta.' using errcode = '42501'; end if;
  select * into e from public.adh_elections where id = p_id for update;
  if not found then raise exception 'Ata não encontrada.'; end if;
  if not public.adh_election_can_decide(e.chapter_id) then raise exception 'Só o diretor regional (ou o estadual/administrador) aprova a ata.' using errcode = '42501'; end if;
  if e.status <> 'enviada' then raise exception 'Só é possível decidir sobre uma ata enviada.'; end if;
  if not p_approve then
    if coalesce(trim(p_notes), '') = '' then raise exception 'Escreva o que precisa ser corrigido.'; end if;
    update public.adh_elections set status = 'recusada', decided_at = now(), decided_by = auth.uid(), decision_notes = left(p_notes, 2000) where id = p_id;
    return 'recusada';
  end if;
  v_end := coalesce(e.mandate_end, (e.election_date + interval '1 year' - interval '1 day')::date);
  for m in select * from public.adh_election_members where election_id = p_id and coalesce(trim(nome), '') <> '' loop
    v_label := public.adh_election_label(e.board, m.cargo);
    -- fecha o mandato anterior do mesmo cargo no capítulo
    update public.leader_mandates set end_date = e.election_date - 1
     where chapter_id = e.chapter_id and role_label = v_label
       and coalesce(start_date, '-infinity'::date) < e.election_date
       and (end_date is null or end_date >= e.election_date);
    insert into public.leader_mandates (chapter_id, role_label, person_name, start_date, end_date, notes)
    values (e.chapter_id, v_label, trim(m.nome), e.election_date, v_end,
            'Eleição de ' || to_char(e.election_date, 'DD/MM/YYYY') || ' (ata nº ' || e.id || ')' || case when m.reeleito then ' · reeleito(a)' else '' end);
    if e.board = 'homens' and m.cargo = 'presidente' then v_pres := trim(m.nome); end if;
    if e.board = 'homens' and m.cargo = 'vice1' then v_vice := trim(m.nome); end if;
  end loop;
  if v_pres is not null then
    update public.chapters set president_name = v_pres, vice_president_name = coalesce(v_vice, vice_president_name) where id = e.chapter_id;
  end if;
  update public.adh_elections set status = 'aprovada', decided_at = now(), decided_by = auth.uid(), decision_notes = nullif(left(p_notes, 2000), '') where id = p_id;
  return 'aprovada';
end $$;

revoke all on function public.adh_election_submit(bigint) from public, anon;
revoke all on function public.adh_election_decide(bigint, boolean, text) from public, anon;
grant execute on function public.adh_election_submit(bigint) to authenticated;
grant execute on function public.adh_election_decide(bigint, boolean, text) to authenticated;
