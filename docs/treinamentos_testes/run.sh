set -u
DIR=$(cd "$(dirname "$0")" && pwd); SQL="$DIR/../NOVA_ESTRUTURA_TREINAMENTOS_v2.sql"
B="psql -h /tmp -p 55434 -U postgres -v ON_ERROR_STOP=1 -q -X"
$B -c "drop database if exists t" >/dev/null 2>&1; $B -c "create database t" >/dev/null
P="$B -d t"
$P -f "$DIR/stub.sql" >/dev/null || { echo STUB-FAIL; exit 1; }
H="select md5(string_agg(concat_ws('|',id,name,training_date,training_time,hours,user_id,user_name,filial_id,created_by,created_at,updated_at,status,training_catalog_id),';' order by id)) from trainings"
HC="select md5(string_agg(concat_ws('|',id,name,default_hours,active,counts_for_goal,created_at,updated_at),';' order by id)) from training_catalog"
BT=$($P -tAc "$H"); BC=$($P -tAc "$HC")
$P -1 -f "$SQL" >/tmp/mig.log 2>&1 || { echo "MIGRATION-FAIL"; tail -5 /tmp/mig.log; exit 1; }
echo "MIGRAÇÃO APLICADA (transação única)"
PASS=0; FAIL=0
ok(){ if [ "$2" = "$3" ]; then PASS=$((PASS+1)); echo "OK   $1"; else FAIL=$((FAIL+1)); echo "FAIL $1 => obtido [$2] esperado [$3]"; fi; }
q(){ $P -tA -c "begin; set local t.uid='${U:-}'; $1; rollback;" 2>&1 | grep -v "^BEGIN$\|^ROLLBACK$\|^SET$" | { o=$(cat); if echo "$o" | grep -q "ERROR"; then echo "$o" | grep ERROR | head -1; else echo "$o" | tail -1; fi; }; }
ADM=b0000000-0000-0000-0000-000000000001; SUP=b0000000-0000-0000-0000-000000000002; RAC=b0000000-0000-0000-0000-000000000003
TELEG=b0000000-0000-0000-0000-000000000004; CONS=b0000000-0000-0000-0000-000000000005; CEP=b0000000-0000-0000-0000-000000000006; FORA=b0000000-0000-0000-0000-000000000007
SUPT=b0000000-0000-0000-0000-000000000008; INAT=b0000000-0000-0000-0000-000000000009
FM=a0000000-0000-0000-0000-000000000001; FV=a0000000-0000-0000-0000-000000000003
CY="(select id from training_cycles where active)"
IMP="select import_training_base($CY,'b.xlsx','[{\"name\":\"Curso X\",\"hours\":10,\"operational_function\":\"rac\"},{\"name\":\"Curso X\",\"hours\":10,\"filial_id\":\"$FM\"},{\"name\":\"Curso X\",\"hours\":10,\"user_id\":\"$RAC\"},{\"name\":\"Curso Y\",\"hours\":6,\"operational_function\":\"rac\"}]'::jsonb)"
CLOSE="alter table training_cycles disable trigger trg_training_cycles_closed_guard; update training_cycles set start_date='2025-11-01', end_date='2026-10-31'; alter table training_cycles enable trigger trg_training_cycles_closed_guard"
SCH="insert into trainings(name,training_date,hours,user_id,status,training_catalog_id) select name,current_date+7,default_hours,'$RAC','pendente',id from training_catalog where name='Curso X' and cycle_id is not null; insert into trainings(name,training_date,hours,user_id,status,training_catalog_id) select name,current_date-1,default_hours,'$RAC','pendente',id from training_catalog where name='Curso Y' and cycle_id is not null"
TEAM="jsonb_array_elements(private.get_my_day_team_summary(null,null,null)->'rows') r"
ok "01 histórico idêntico (status, datas, horas, nomes, filiais, updated_at)" "$($P -tAc "$H")|$($P -tAc "$HC")" "$BT|$BC"
ok "01b todos os registros antigos arquivados" "$($P -tAc "select count(*) filter (where archived_at is null)||'/'||count(*) from trainings")" "0/3"
ok "02 backups completos e idênticos" "$($P -tAc "select (select count(*) from trainings_legacy_backup_20261208 b join trainings t using(id) where b.status=t.status and b.training_date=t.training_date and b.hours=t.hours and b.updated_at=t.updated_at)||'/'||(select count(*) from training_catalog_legacy_backup_20261208)")" "3/2"
ok "03 ciclo inicial 01/11/2026–31/10/2027" "$($P -tAc "select name||' '||start_date||' '||end_date||' '||active from training_cycles")" "Ano fiscal 2026/2027 2026-11-01 2027-10-31 true"
ok "03b segundo ciclo ativo bloqueado" "$(q "insert into training_cycles(name,start_date,end_date,active) values('x','2027-11-01','2028-10-31',true)" | grep -c 'outro ciclo ativo')" "1"
U=$ADM
ok "04 atribuição dupla rejeitada" "$(q "select save_training_assignment($CY,'{\"name\":\"Z\",\"hours\":1,\"operational_function\":\"rac\",\"filial_id\":\"$FM\"}')" | grep -c 'exatamente uma')" "1"
ok "04b atribuição sem destino rejeitada" "$(q "select save_training_assignment($CY,'{\"name\":\"Z\",\"hours\":1}')" | grep -c 'exatamente uma')" "1"
ok "05 Televendas por filial principal (cargo Gerente)" "$($P -tAc "select private.my_day_operational_function('$TELEG')")" "televendas"
ok "05b Televendas por vínculo adicional" "$($P -tAc "select private.my_day_operational_function('$CONS')")" "televendas"
ok "06 RAC e CEP pelo cadastro operacional" "$($P -tAc "select private.my_day_operational_function('$RAC')||','||private.my_day_operational_function('$CEP')")" "rac,cep"
ok "07 meta sem duplicidade (X 10h por 3 vias + Y 6h)" "$(q "$IMP; select private.my_day_training_progress('$RAC')->>'total_hours'")" "16"
ok "08 realizado repetido conta uma vez" "$(q "$IMP; insert into trainings(name,training_date,hours,user_id,status,training_catalog_id) select 'Curso X',current_date-3,10,'$RAC','realizado',id from training_catalog where name='Curso X' and cycle_id is not null; insert into trainings(name,training_date,hours,user_id,status,training_catalog_id) select 'Curso X',current_date-2,10,'$RAC','realizado',id from training_catalog where name='Curso X' and cycle_id is not null; select private.my_day_training_progress('$RAC')->>'realized_hours'")" "10"
ok "08b realizado com data futura não conta" "$(q "$IMP; insert into trainings(name,training_date,hours,user_id,status,training_catalog_id) select 'Curso X',current_date+5,10,'$RAC','realizado',id from training_catalog where name='Curso X' and cycle_id is not null; select (private.my_day_training_progress('$RAC')->>'realized_hours')||'/'||(private.my_day_training_progress('$RAC')->>'scheduled_count')")" "0/1"
ok "09 sem base importada: zerado, Meta ainda não definida" "$($P -tAc "select concat_ws('|',p->>'total_hours',p->>'realized_hours',p->>'status',p->>'below_expected') from (select private.my_day_training_progress('$RAC') p) x")" "0|0|sem_meta|false"
ok "10 não agendado: data nula, fora dos atrasos" "$(q "$IMP; select concat_ws('|',p->>'unscheduled_count',p->>'overdue_count',coalesce(p->'pending_trainings'->0->>'training_date','NULL'),p->'pending_trainings'->0->>'schedule_status',b->>'overdue_count') from (select private.my_day_training_progress('$RAC') p, private.my_day_scheduled_training_block('$RAC') b) x")" "2|0|NULL|nao_agendado|0"
ok "11/12 futuro=agendado, passado=1 atrasado" "$(q "$IMP; $SCH; select concat_ws('|',p->>'scheduled_count',p->>'overdue_count',b->>'overdue_count',b->>'upcoming_count') from (select private.my_day_training_progress('$RAC') p, private.my_day_scheduled_training_block('$RAC') b) x")" "2|1|1|1"
ok "13 Minha visão = Minha equipe = CRM" "$(q "$IMP; $SCH; select (private.get_my_day_training_progress('$RAC',null) = (select r->'training_progress' from $TEAM where r->>'user_id'='$RAC'))::text")" "true"
ok "13b pendências só com atrasados (visita+retorno+ação+treino)" "$(q "$IMP; $SCH; select r->>'total_pendencias' from $TEAM where r->>'user_id'='$RAC'")" "4"
ok "14 sugestão semanal = horas restantes / semanas restantes" "$(q "$IMP; select ((p->>'suggested_weekly_hours')::numeric = round(16/ceil(((date '2027-10-31' - current_date)+1)::numeric/7),1))::text from (select private.my_day_training_progress('$RAC') p) x")" "true"
ok "14b ciclo encerrado: Meta vencida, sem sugestão" "$(q "$IMP; $CLOSE; select concat_ws('|',p->>'status',p->>'suggested_weekly_hours') from (select private.my_day_training_progress('$RAC') p) x")" "meta_vencida|0"
ok "14c ciclo encerrado congela cargas do catálogo" "$(q "$IMP; $CLOSE; update training_catalog set default_hours=99 where name='Curso X' and cycle_id is not null" | grep -c 'Ciclo encerrado')" "1"
ok "14d ciclo encerrado bloqueia nova importação" "$(q "$CLOSE; $IMP" | grep -c 'Ciclo encerrado')" "1"
U=$SUP
ok "15 supervisor não importa nem configura ciclos" "$(q "$IMP" | grep -c 'Acesso negado')$(q "select save_training_cycle(null,'x','2027-11-01','2028-10-31',false)" | grep -c 'Acesso negado')" "11"
U=""
ok "15b sem identidade bloqueado" "$(q "select private.get_my_day_team_summary(null,null,null)" | grep -c 'não autenticado')" "1"
ok "15c anon sem execução das interfaces" "$(q "set local role anon; select get_my_day_training_progress(null,null)" | grep -c 'permission denied')" "1"
ok "15d helpers privados fechados" "$(q "set local role authenticated; select private.my_day_training_progress('$RAC')" | grep -c 'permission denied')" "1"
U=$SUP
ok "16 supervisor: principal + adicional, nunca outra filial" "$(q "select string_agg(r->>'name',',' order by r->>'name') from $TEAM")" "CepVila,ConsAdicTele,RacMineiros"
ok "16b função operacional na equipe = CRM" "$(q "select string_agg(r->>'operational_role',',' order by r->>'name') from $TEAM")" "cep,televendas,rac"
ok "16c supervisor bloqueado em outra filial" "$(q "select private.get_my_day_training_progress('$FORA',null)" | grep -c 'Acesso negado')" "1"
U=$ADM
ok "17 planilha inválida não deixa lote parcial" "$($P -tA -c "begin; set local t.uid='$ADM'; select import_training_base($CY,'ruim.xlsx','[{\"name\":\"Ok\",\"hours\":2,\"operational_function\":\"rac\"},{\"name\":\"Ruim\",\"hours\":0,\"operational_function\":\"rac\"}]'::jsonb);" >/dev/null 2>&1; $P -tAc "select (select count(*) from training_import_batches)||'/'||(select count(*) from training_assignments)||'/'||(select count(*) from training_catalog where cycle_id is not null)")" "0/0/0"
ok "18 planilha válida grava catálogo, atribuições e lote" "$(q "$IMP; select (select count(*) from training_catalog where cycle_id is not null)||'/'||(select count(*) from training_assignments)||'/'||(select imported_rows from training_import_batches)")" "2/4/4"
ok "18b interface pública ok para autenticado" "$(q "set local role authenticated; select get_my_day_training_progress(null,null)->>'status'")" "sem_meta"
U=$SUPT
ok "19 sup. Tele Vendas inclui Televendas por vínculo e cargo Gerente" "$(q "select string_agg(r->>'name'||':'||(r->>'operational_role'),',' order by r->>'name') from $TEAM")" "ConsAdicTele:televendas,TeleGerente:televendas"
U=$ADM
ok "20 meta encerrada congelada após troca de função/filial" "$(q "$IMP; $CLOSE; update profiles set role='consultant', filial_id='$FV' where user_id='$RAC'; select (private.my_day_training_progress('$RAC')->>'total_hours')||'/'||(select count(*) from training_cycle_frozen_goals where user_id='$RAC')")" "16/2"
ok "20b meta encerrada congelada após novo vínculo de filial" "$(q "$IMP; $CLOSE; insert into user_filiais values('$RAC','a0000000-0000-0000-0000-000000000002',true); select private.my_day_training_progress('$RAC')->>'total_hours'")" "16"
ok "22 filtro de função = classificação CRM (televendas)" "$(q "select string_agg(r->>'name',',' order by r->>'name') from jsonb_array_elements(private.get_my_day_team_summary(null,'televendas',null)->'rows') r")" "ConsAdicTele,SupTele,TeleGerente"
ok "22b filtro rac mantém metas pelo cargo" "$(q "select string_agg(r->>'name',',') from jsonb_array_elements(private.get_my_day_team_summary(null,'rac',null)->'rows') r")" "RacMineiros"
U=$INAT
ok "21 inativo bloqueado em chamadas diretas" "$(q "select private.get_my_day_team_summary(null,null,null)" | grep -c 'não aprovado ou inativo')$(q "$IMP" | grep -c 'não aprovado ou inativo')$(q "select private.get_my_day_training_progress('$RAC',null)" | grep -c 'não aprovado ou inativo')" "111"
ok "23 inativo: leitura direta das tabelas sem dados" "$($P -tA -c "begin; set local t.uid='$ADM'; $IMP; set local t.uid='$INAT'; set local role authenticated; select (select count(*) from training_assignments)||'/'||(select count(*) from training_import_batches)||'/'||(select count(*) from training_cycles); rollback;" 2>&1 | grep -E '^[0-9]+/[0-9]+/[0-9]+$')" "0/0/0"
ok "23b backups e metas congeladas fechados a usuários" "$(q "set local role authenticated; select count(*) from training_cycle_frozen_goals" | grep -c 'permission denied')$(q "set local role authenticated; select count(*) from trainings_legacy_backup_20261208" | grep -c 'permission denied')" "11"
echo "RESULTADO: $PASS aprovados, $FAIL reprovados"
