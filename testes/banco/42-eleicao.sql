-- Eleição de diretoria (v3.26, pacote 3): quem preenche, quem vê, quem aprova, e o que muda ao aprovar
-- capítulo 801 (região 901): presidente = 'presidente', diretor regional = 'dir_regional', sócio = 'socio', coord. jovem = 'coord_jovem'

-- mandato anterior do presidente (deve ser fechado na aprovação)
insert into public.leader_mandates (chapter_id, role_label, person_name, start_date, end_date)
values (801, 'Presidente do capítulo', 'TESTE Presidente Antigo', '2025-07-01', '2027-06-30');

do $$ begin
  perform teste.confere('Eleição: sócio NÃO cria ata', teste.bloqueou(teste.tenta(teste.uid('socio'),
    $q$insert into public.adh_elections (chapter_id, board) values (801, 'homens')$q$)));
  perform teste.confere('Eleição: presidente de OUTRO capítulo NÃO cria ata no 801', teste.bloqueou(teste.tenta(teste.uid('presidente2'),
    $q$insert into public.adh_elections (chapter_id, board) values (801, 'homens')$q$)));
  perform teste.confere('Eleição: coordenador jovem NÃO cria ata da diretoria dos homens', teste.bloqueou(teste.tenta(teste.uid('coord_jovem'),
    $q$insert into public.adh_elections (chapter_id, board) values (801, 'homens')$q$)));
  perform teste.confere('Eleição: coordenador jovem cria ata do Apoio Jovem', teste.linhas(teste.tenta(teste.uid('coord_jovem'),
    $q$insert into public.adh_elections (chapter_id, board) values (801, 'jovem')$q$)) = 1);
  perform teste.confere('Eleição: ninguém cria ata já "aprovada"', teste.bloqueou(teste.tenta(teste.uid('presidente'),
    $q$insert into public.adh_elections (chapter_id, board, status) values (801, 'homens', 'aprovada')$q$)));
  perform teste.confere('Eleição: visitante sem login NÃO acessa', teste.tenta(null, 'select * from public.adh_elections') like 'erro:%');
end $$;

-- presidente preenche uma ata de verdade (fica gravada para os passos seguintes)
select set_config('request.jwt.claims', json_build_object('sub', teste.uid('presidente'), 'role', 'authenticated')::text, false);
set role authenticated;
insert into public.adh_elections (id, chapter_id, board, election_date) overriding system value values (6001, 801, 'homens', current_date);
insert into public.adh_election_members (election_id, cargo, nome, cpf, endereco, reeleito) values
  (6001, 'presidente', 'TESTE Presidente Novo', '000.000.000-00', 'Rua Fictícia, 1', false),
  (6001, 'vice1', 'TESTE Vice Novo', '000.000.000-01', 'Rua Fictícia, 2', true),
  (6001, 'sec1', 'TESTE Secretário Novo', null, null, false);
insert into public.adh_elections (id, chapter_id, board) overriding system value values (6002, 801, 'feminino');
reset role;
select set_config('request.jwt.claims', '', false);

do $$ declare r text; begin
  perform teste.confere('Eleição: sócio do capítulo NÃO vê a ata (CPF/endereço)', teste.linhas(teste.tenta(teste.uid('socio'), 'select * from public.adh_elections where id = 6001')) = 0);
  perform teste.confere('Eleição: sócio NÃO vê os eleitos (CPF)', teste.linhas(teste.tenta(teste.uid('socio'), 'select * from public.adh_election_members where election_id = 6001')) = 0);
  perform teste.confere('Eleição: presidente de outro capítulo NÃO vê a ata', teste.linhas(teste.tenta(teste.uid('presidente2'), 'select * from public.adh_election_members where election_id = 6001')) = 0);
  perform teste.confere('Eleição: coordenador do capítulo (diretoria) vê a ata', teste.linhas(teste.tenta(teste.uid('coord_jovem'), 'select * from public.adh_elections where id = 6001')) = 1);
  perform teste.confere('Eleição: diretor regional vê os eleitos', teste.linhas(teste.tenta(teste.uid('dir_regional'), 'select * from public.adh_election_members where election_id = 6001')) = 3);
  perform teste.confere('Eleição: presidente não se aprova mudando o status direto', teste.bloqueou(teste.tenta(teste.uid('presidente'),
    $q$update public.adh_elections set status = 'aprovada' where id = 6001$q$)));
  perform teste.confere('Eleição: envio sem moderador é recusado', teste.tenta(teste.uid('presidente'), 'select public.adh_election_submit(6001)') like 'erro:%');
end $$;

select set_config('request.jwt.claims', json_build_object('sub', teste.uid('presidente'), 'role', 'authenticated')::text, false);
set role authenticated;
update public.adh_elections set moderator_name = 'TESTE Moderador', regional_director_name = 'TESTE Diretor' where id = 6001;
select public.adh_election_submit(6001);
reset role;
select set_config('request.jwt.claims', '', false);

do $$ begin
  perform teste.confere('Eleição: ata enviada ao diretor regional', (select status from public.adh_elections where id = 6001) = 'enviada');
  perform teste.confere('Eleição: depois de enviada, o presidente não altera mais', teste.bloqueou(teste.tenta(teste.uid('presidente'),
    $q$update public.adh_election_members set nome = 'X' where election_id = 6001$q$)));
  perform teste.confere('Eleição: presidente NÃO aprova a própria ata', teste.tenta(teste.uid('presidente'), 'select public.adh_election_decide(6001, true)') like 'erro:%');
  perform teste.confere('Eleição: presidente NÃO apaga ata enviada', teste.bloqueou(teste.tenta(teste.uid('presidente'), 'delete from public.adh_elections where id = 6001')));
  perform teste.confere('Eleição: devolver sem dizer o que corrigir é recusado', teste.tenta(teste.uid('dir_regional'), 'select public.adh_election_decide(6001, false, null)') like 'erro:%');
  perform teste.confere('Eleição: antes de aprovar, o presidente do capítulo não muda', coalesce((select president_name from public.chapters where id = 801), '') <> 'TESTE Presidente Novo');
end $$;

-- diretor regional aprova
select set_config('request.jwt.claims', json_build_object('sub', teste.uid('dir_regional'), 'role', 'authenticated')::text, false);
set role authenticated;
select public.adh_election_decide(6001, true, null);
reset role;
select set_config('request.jwt.claims', '', false);

do $$ begin
  perform teste.confere('Eleição: aprovada pelo diretor regional', (select status from public.adh_elections where id = 6001) = 'aprovada');
  perform teste.confere('Eleição: aprovar troca o presidente do capítulo', (select president_name from public.chapters where id = 801) = 'TESTE Presidente Novo');
  perform teste.confere('Eleição: aprovar troca o vice do capítulo', (select vice_president_name from public.chapters where id = 801) = 'TESTE Vice Novo');
  perform teste.confere('Eleição: mandatos novos registrados (presidente, vice, secretário)',
    (select count(*) from public.leader_mandates where chapter_id = 801 and notes like '%ata nº 6001%') = 3);
  perform teste.confere('Eleição: mandato anterior do presidente encerrado na véspera',
    (select end_date from public.leader_mandates where chapter_id = 801 and person_name = 'TESTE Presidente Antigo') = current_date - 1);
  perform teste.confere('Eleição: mandato novo dura 1 ano', (select end_date from public.leader_mandates where chapter_id = 801
    and person_name = 'TESTE Presidente Novo') = (current_date + interval '1 year' - interval '1 day')::date);
  perform teste.confere('Eleição: aprovação fica no Histórico de ações',
    exists (select 1 from public.admin_audit_log where entity_type = 'adh_elections' and entity_id = '6001' and metadata->>'status' = 'aprovada'));
  perform teste.confere('Eleição: sócio NÃO apaga rascunho', teste.bloqueou(teste.tenta(teste.uid('socio'), 'delete from public.adh_elections where id = 6002')));
  perform teste.confere('Eleição: quem preenche pode descartar o rascunho', teste.linhas(teste.tenta(teste.uid('presidente'), 'delete from public.adh_elections where id = 6002')) = 1);
  perform teste.confere('Eleição: aprovada não pode ser decidida de novo', teste.tenta(teste.uid('dir_regional'), 'select public.adh_election_decide(6001, false, ''x'')') like 'erro:%');
end $$;
