-- Somente testes isolados dos ajustes da versão 2; usar banco de teste com auth e mc_detail fictícias. Nunca executar no banco oficial.
DO $$ DECLARE a jsonb;b jsonb;uid uuid:='aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa'; BEGIN
 -- Tentativas manuais e desconhecidas
 PERFORM svc();a:=public.begin_my_client_summary(uid,'c:1',NULL,NULL,NULL,NULL,false);
 PERFORM svc();PERFORM public.finish_my_client_summary(uid,(a->>'id')::uuid,1,NULL,'failed','Falha confirmada',NULL);
 PERFORM svc();b:=public.begin_my_client_summary(uid,'c:1',NULL,NULL,NULL,NULL,false);
 PERFORM ck('falha não reinicia sem clique manual',b->>'new'='false' AND b->>'attempt'='1');
 PERFORM svc();b:=public.begin_my_client_summary(uid,'c:1',NULL,NULL,NULL,NULL,true);
 PERFORM ck('falha confirmada permite tentativa manual',b->>'new'='true' AND b->>'attempt'='2');
 PERFORM svc();b:=public.begin_my_client_summary(uid,'c:1',NULL,NULL,NULL,NULL,true);
 PERFORM ck('clique repetido não duplica tentativa em andamento',b->>'new'='false' AND b->>'attempt'='2');
 PERFORM svc();PERFORM public.finish_my_client_summary(uid,(a->>'id')::uuid,2,NULL,'unknown','Resultado desconhecido',NULL);
 PERFORM svc();b:=public.begin_my_client_summary(uid,'c:1',NULL,NULL,NULL,NULL,true);
 PERFORM ck('resultado desconhecido bloqueia reenvio',b->>'new'='false' AND b->>'state'='unknown');
 -- O servidor confirma a falha anterior, sem chamada nova ao modelo
 PERFORM svc();PERFORM public.finish_my_client_summary(uid,(a->>'id')::uuid,2,NULL,'failed','Falha confirmada depois',NULL);
 PERFORM svc();b:=public.begin_my_client_summary(uid,'c:1',NULL,NULL,NULL,NULL,true);
 PERFORM ck('interrupção confirmada pelo servidor libera nova tentativa manual',b->>'new'='true' AND b->>'attempt'='3');
 -- resultado antigo não pode sobrepor a tentativa nova
 PERFORM svc();BEGIN PERFORM public.finish_my_client_summary(uid,(a->>'id')::uuid,2,'{}','complete',NULL,NULL);PERFORM ck('resultado antigo recusado',false);EXCEPTION WHEN SQLSTATE '42501' THEN PERFORM ck('resultado antigo recusado',true);END;
 -- Revalidar histórico antes de gravar
 PERFORM set_config('t.data','mudou',true);PERFORM svc();PERFORM public.finish_my_client_summary(uid,(a->>'id')::uuid,3,'{}','complete',NULL,NULL);
 PERFORM ck('histórico alterado não grava resultado',(SELECT result IS NULL AND state='failed' FROM client_ai_summaries WHERE id=(a->>'id')::uuid));
 -- revalidar acesso antes de gravar
 PERFORM svc();a:=public.begin_my_client_summary(uid,'c:2',NULL,NULL,NULL,NULL,false);
 PERFORM set_config('t.block','true',true);PERFORM svc();BEGIN PERFORM public.finish_my_client_summary(uid,(a->>'id')::uuid,1,'{}','complete',NULL,NULL);PERFORM ck('acesso revogado impede finalização',false);EXCEPTION WHEN SQLSTATE '42501' THEN PERFORM ck('acesso revogado impede finalização',true);END;
 PERFORM set_config('t.block','false',true);
 -- em andamento há mais de 15 minutos não prova que parou
 UPDATE client_ai_summaries SET started_at=now()-interval '16 minutes' WHERE id=(a->>'id')::uuid;
 PERFORM svc();b:=public.begin_my_client_summary(uid,'c:2',NULL,NULL,NULL,NULL,true);
 PERFORM ck('tempo excedido pede verificação e não duplica',b->>'new'='false' AND b->>'needs_review'='true');
 -- Finalização pelo navegador: sem permissão e guarda interna
 PERFORM ck('navegador não pode finalizar',NOT has_function_privilege('authenticated','public.finish_my_client_summary(uuid,uuid,integer,jsonb,text,text,jsonb)','execute'));
 PERFORM ck('navegador não pode reservar diretamente',NOT has_function_privilege('authenticated','public.begin_my_client_summary(uuid,text,date,date,uuid[],uuid,boolean)','execute'));
 PERFORM set_config('request.jwt.claims',jsonb_build_object('sub',uid,'role','authenticated')::text,true);
 BEGIN PERFORM private.mc_ai_finish(uid,(a->>'id')::uuid,1,'{}','complete',NULL,NULL);PERFORM ck('guarda interna também recusa usuário autenticado',false);EXCEPTION WHEN SQLSTATE '42501' THEN PERFORM ck('guarda interna também recusa usuário autenticado',true);END;
END $$;
SELECT count(*) FILTER(WHERE ok) ok,count(*) total FROM res;SELECT name FROM res WHERE NOT ok;
