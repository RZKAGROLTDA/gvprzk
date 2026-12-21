-- Teste isolado do cache de IA; usar banco de teste com mc_detail fictícia. Nunca executar no banco oficial.
CREATE TABLE test_results(name text,ok boolean);
DO $$ DECLARE a jsonb;b jsonb; BEGIN
 PERFORM set_config('t.user','aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa',false);
 a:=public.begin_my_client_summary('c:1');INSERT INTO test_results VALUES('read não reserva geração',a->>'state'='empty');
 a:=public.begin_my_client_summary('c:1',p_generate=>true);INSERT INTO test_results VALUES('primeira geração reserva', (a->>'new')::boolean);
 b:=public.begin_my_client_summary('c:1',p_generate=>true);INSERT INTO test_results VALUES('repetir não reserva outra geração',NOT (b->>'new')::boolean AND b->>'state'='running');
 PERFORM public.finish_my_client_summary((a->>'id')::uuid,(a->>'claim_token')::uuid,'{"executive":"Teste"}'::jsonb,NULL);
 b:=public.begin_my_client_summary('c:1');INSERT INTO test_results VALUES('reabrir reaproveita resultado',b->>'state'='complete' AND b->'result'->>'executive'='Teste');
 PERFORM set_config('t.data','mudou',false);b:=public.begin_my_client_summary('c:1');INSERT INTO test_results VALUES('histórico mudou não reaproveita resultado',b->>'state'='empty');
 b:=public.begin_my_client_summary('c:1',p_start=>'2026-01-01');INSERT INTO test_results VALUES('período mudou não reaproveita resultado',b->>'state'='empty');
 PERFORM set_config('t.user','bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb',false);b:=public.begin_my_client_summary('c:1');INSERT INTO test_results VALUES('usuário diferente não vê resumo alheio',b->>'state'='empty');
END $$;
SELECT count(*) FILTER(WHERE ok) ok,count(*) total FROM test_results;SELECT name FROM test_results WHERE NOT ok;
