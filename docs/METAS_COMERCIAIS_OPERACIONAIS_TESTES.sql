-- Executar SOMENTE no banco isolado montado com docs/treinamentos_testes/stub.sql.
-- Todos os casos são descartados ao final; não importar estas pessoas em produção.
BEGIN;
CREATE FUNCTION pg_temp.check_rule(label text,actual boolean) RETURNS void LANGUAGE plpgsql AS $$
BEGIN IF actual IS DISTINCT FROM true THEN RAISE EXCEPTION 'FAIL %',label; END IF; RAISE NOTICE 'PASS %',label; END $$;
SELECT pg_temp.check_rule('Televendas: 20 ligações diárias',target_value=20 AND period_type='daily' AND weekdays_only) FROM private.my_day_activity_goal('televendas','ligacao');
SELECT pg_temp.check_rule('Televendas: visitas não aplicáveis',target_value IS NULL AND NOT applicable) FROM private.my_day_activity_goal('televendas','visita');
SELECT pg_temp.check_rule('RAC: 3 visitas diárias',target_value=3 AND period_type='daily' AND weekdays_only) FROM private.my_day_activity_goal('rac','visita');
SELECT pg_temp.check_rule('RAC: 3 ligações diárias',target_value=3 AND period_type='daily' AND weekdays_only) FROM private.my_day_activity_goal('rac','ligacao');
SELECT pg_temp.check_rule('CSA: 3 visitas diárias',target_value=3 AND period_type='daily' AND weekdays_only) FROM private.my_day_activity_goal('csa','visita');
SELECT pg_temp.check_rule('CSA: 3 ligações diárias',target_value=3 AND period_type='daily' AND weekdays_only) FROM private.my_day_activity_goal('csa','ligacao');
SELECT pg_temp.check_rule('Consultor: 3 visitas semanais',target_value=3 AND period_type='weekly' AND NOT weekdays_only) FROM private.my_day_activity_goal('consultor','visita');
SELECT pg_temp.check_rule('Consultor: 3 ligações diárias',target_value=3 AND period_type='daily' AND weekdays_only) FROM private.my_day_activity_goal('consultor','ligacao');
SELECT pg_temp.check_rule('Consultor de Vendas: configuração preservada e ajustada',target_value=3 AND period_type='weekly' AND NOT weekdays_only) FROM private.my_day_activity_goal('consultor','visita','sales_consultant');
SELECT pg_temp.check_rule('CPA: visitas não aplicáveis',target_value IS NULL AND NOT applicable) FROM private.my_day_activity_goal('cpa','visita');
SELECT pg_temp.check_rule('CPA: 5 ligações diárias',target_value=5 AND period_type='daily' AND weekdays_only) FROM private.my_day_activity_goal('cpa','ligacao');
SELECT pg_temp.check_rule('Outras funções: configuração técnica preservada',target_value=3 AND period_type='weekly' AND NOT weekdays_only) FROM private.my_day_activity_goal('consultor_tecnico','visita');
SELECT pg_temp.check_rule('Televendas por filial principal apesar de cargo Gerente',private.my_day_operational_function('b0000000-0000-0000-0000-000000000004')='televendas');
SELECT pg_temp.check_rule('Televendas por vínculo adicional ativo',private.my_day_operational_function('b0000000-0000-0000-0000-000000000005')='televendas');
INSERT INTO profiles(user_id,name,filial_id,role) VALUES
('c0000000-0000-0000-0000-000000000001','CPA teste','a0000000-0000-0000-0000-000000000001','cpa'),
('c0000000-0000-0000-0000-000000000002','CSA teste','a0000000-0000-0000-0000-000000000001','csa'),
('c0000000-0000-0000-0000-000000000003','Consultor teste','a0000000-0000-0000-0000-000000000001','consultant'),
('c0000000-0000-0000-0000-000000000004','Vendas teste','a0000000-0000-0000-0000-000000000001','sales_consultant');
INSERT INTO user_roles VALUES ('c0000000-0000-0000-0000-000000000001','manager'),('c0000000-0000-0000-0000-000000000002','csa'),('c0000000-0000-0000-0000-000000000003','consultant'),('c0000000-0000-0000-0000-000000000004','sales_consultant');
-- Data controlada: terça-feira, sem dependência do relógio de execução.
DO $$DECLARE f text; BEGIN
 SELECT pg_get_functiondef('public.my_day_summary_build(uuid,text)'::regprocedure) INTO f;
 EXECUTE replace(f,'(now() AT TIME ZONE ''America/Sao_Paulo'')::date','date ''2026-12-08''');
 SELECT pg_get_functiondef('private.get_my_day_team_summary(uuid,text,uuid)'::regprocedure) INTO f;
 EXECUTE replace(f,'(now() AT TIME ZONE ''America/Sao_Paulo'')::date','date ''2026-12-08''');
END $$;
SET LOCAL t.uid='b0000000-0000-0000-0000-000000000001';
CREATE TEMP TABLE goals_team AS SELECT r FROM jsonb_array_elements(private.get_my_day_team_summary(NULL,NULL,NULL)->'rows') r;
SELECT pg_temp.check_rule('CPA com acesso Gerente usa meta operacional, sem penalização de visitas',r->>'visitas_meta' IS NULL AND r->>'visitas_pendencia_semana' IS NULL AND r->>'ligacoes_meta'='5' AND r->>'visitas_nao_se_aplica'='true') FROM goals_team WHERE r->>'user_id'='c0000000-0000-0000-0000-000000000001';
SELECT pg_temp.check_rule('Meta semanal inteira 3, nunca 3 por dia ou fracionada',r->>'visitas_meta_hoje' IS NULL AND r->>'visitas_meta_semana'='3' AND r->>'visitas_meta_semana_total'='3') FROM goals_team WHERE r->>'user_id'='c0000000-0000-0000-0000-000000000003';
SELECT pg_temp.check_rule('Meta diária acumulada CSA: terça 6, semana 15',r->>'visitas_meta_hoje'='3' AND r->>'visitas_meta_semana'='6' AND r->>'visitas_meta_semana_total'='15') FROM goals_team WHERE r->>'user_id'='c0000000-0000-0000-0000-000000000002';
SELECT pg_temp.check_rule('Individual e equipe: metas e pendências iguais para todos',bool_and(
 s->'visitas'->'meta'=r->'visitas_meta' AND s->'visitas'->'meta_hoje'=r->'visitas_meta_hoje' AND s->'visitas'->'pendencia_semana'=r->'visitas_pendencia_semana'
 AND s->'ligacoes'->'meta'=r->'ligacoes_meta' AND s->'ligacoes'->'pendencia_semana'=r->'ligacoes_pendencia_semana'))
 FROM goals_team CROSS JOIN LATERAL (SELECT my_day_summary_build((r->>'user_id')::uuid,r->>'role')->'goals' s) x;
SELECT pg_temp.check_rule('Consolidado soma as pendências individuais sem misturar periodicidades',
 (t->'kpis'->>'visitas_pendencia_semana')::int=(SELECT sum(COALESCE((r->>'visitas_pendencia_semana')::int,0)) FROM goals_team)
 AND (t->'kpis'->>'ligacoes_pendencia_semana')::int=(SELECT sum(COALESCE((r->>'ligacoes_pendencia_semana')::int,0)) FROM goals_team)) FROM (SELECT private.get_my_day_team_summary(NULL,NULL,NULL) t) x;
SELECT pg_temp.check_rule('Equipe mista: meta semanal de visitas 42, diária de ligações 83',
 (SELECT sum((r->>'visitas_meta_semana_total')::int) FROM goals_team)=42 AND
 (SELECT sum((r->>'ligacoes_meta_hoje')::int) FROM goals_team)=83);
SELECT pg_temp.check_rule('Equipe mista: acumulado considera 3 por semana e 3 por dia sem distribuir o semanal',
 (SELECT sum((r->>'visitas_meta_semana')::int) FROM goals_team)=22);
SELECT pg_temp.check_rule('Outra função mantém meta efetiva anterior, incluindo dias não úteis',
 r->>'visitas_meta_semana'='1' AND r->>'ligacoes_meta_hoje'='3') FROM goals_team WHERE r->>'name'='CepVila';
-- Uma semana que atravessa o mês: não excluir a visita realizada em novembro.
INSERT INTO tasks(created_by,task_type,start_date,status) VALUES ('c0000000-0000-0000-0000-000000000003','visita','2026-11-30','completed');
DO $$DECLARE f text; BEGIN
 SELECT pg_get_functiondef('public.my_day_summary_build(uuid,text)'::regprocedure) INTO f;
 EXECUTE replace(f,'date ''2026-12-08''','date ''2026-12-01''');
 SELECT pg_get_functiondef('private.get_my_day_team_summary(uuid,text,uuid)'::regprocedure) INTO f;
 EXECUTE replace(f,'date ''2026-12-08''','date ''2026-12-01''');
END $$;
SELECT pg_temp.check_rule('Semana inteira cruzando mês: 1 realizada, meta 3, restam 2',g->>'realizado_semana'='1' AND g->>'meta_acumulada_semana'='3' AND g->>'pendencia_semana'='2') FROM (SELECT my_day_summary_build('c0000000-0000-0000-0000-000000000003','consultant')->'goals'->'visitas' g) x;
SELECT pg_temp.check_rule('Equipe conta a mesma semana inteira cruzando mês',r->>'visitas_semana'='1' AND r->>'visitas_pendencia_semana'='2') FROM jsonb_array_elements(private.get_my_day_team_summary(NULL,NULL,NULL)->'rows') r WHERE r->>'user_id'='c0000000-0000-0000-0000-000000000003';
DO $$DECLARE f text; BEGIN
 SELECT pg_get_functiondef('public.my_day_summary_build(uuid,text)'::regprocedure) INTO f;
 EXECUTE replace(f,'date ''2026-12-01''','date ''2026-12-12''');
 SELECT pg_get_functiondef('private.get_my_day_team_summary(uuid,text,uuid)'::regprocedure) INTO f;
 EXECUTE replace(f,'date ''2026-12-01''','date ''2026-12-12''');
END $$;
SELECT pg_temp.check_rule('Sábado: meta diária zero, acumulada somente 5 dias úteis',g->>'meta_hoje'='0' AND g->>'meta_acumulada_semana'='15') FROM (SELECT my_day_summary_build('c0000000-0000-0000-0000-000000000002','csa')->'goals'->'visitas' g) x;
SELECT pg_temp.check_rule('Sábado não zera a meta da semana inteira',g->>'meta'='3' AND g->>'meta_hoje' IS NULL AND g->>'meta_acumulada_semana'='3') FROM (SELECT my_day_summary_build('c0000000-0000-0000-0000-000000000003','consultant')->'goals'->'visitas' g) x;
SELECT pg_temp.check_rule('Televendas e CPA: visitas null inclusive no sábado',bool_and(g->>'meta' IS NULL AND g->>'pendencia_semana' IS NULL AND g->>'nao_se_aplica'='true')) FROM (SELECT my_day_summary_build(u,'manager')->'goals'->'visitas' g FROM unnest(ARRAY['b0000000-0000-0000-0000-000000000004'::uuid,'c0000000-0000-0000-0000-000000000001'::uuid]) u) x;
SELECT pg_temp.check_rule('Outra função mantém a meta diária no sábado (configuração anterior sem restrição de dias úteis)',g->>'meta_hoje'='3' AND g->>'meta_acumulada_semana'='18') FROM (SELECT my_day_summary_build('b0000000-0000-0000-0000-000000000006','consultant')->'goals'->'ligacoes' g) x;
SELECT pg_temp.check_rule('Consulta interna de configuração não liberada ao navegador',NOT has_function_privilege('authenticated','private.my_day_activity_goal(text,public.goal_activity_type,text)','EXECUTE') AND NOT has_function_privilege('anon','private.my_day_activity_goal(text,public.goal_activity_type,text)','EXECUTE'));
ROLLBACK;
