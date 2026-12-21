-- Meus Clientes — IA, versão 2. Somente a tabela de resumos e suas funções; nenhuma alteração nos módulos atuais.
-- Modelo econômico: openai/gpt-5.4-mini. Uma geração sob demanda por usuário e conteúdo autorizado.
CREATE TABLE public.client_ai_summaries (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(), user_id uuid NOT NULL, client_key text NOT NULL,
 fingerprint text NOT NULL, model text NOT NULL DEFAULT 'openai/gpt-5.4-mini', scope jsonb NOT NULL,
 attempt integer NOT NULL DEFAULT 1, state text NOT NULL DEFAULT 'running', safe_to_retry boolean NOT NULL DEFAULT false,
 result jsonb, error_message text, gateway_ids jsonb,
 started_at timestamptz NOT NULL DEFAULT now(), created_at timestamptz NOT NULL DEFAULT now(), updated_at timestamptz NOT NULL DEFAULT now(),
 UNIQUE(user_id,client_key,fingerprint)
);
GRANT ALL ON public.client_ai_summaries TO service_role;
ALTER TABLE public.client_ai_summaries ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Server manages summary cache" ON public.client_ai_summaries FOR ALL TO service_role USING(true) WITH CHECK(true);

CREATE OR REPLACE FUNCTION private.mc_ai_hash(d jsonb,p_scope jsonb)
RETURNS text LANGUAGE sql STABLE SET search_path TO 'public','extensions','pg_temp'
AS $f$ SELECT encode(digest(jsonb_build_object('version',2,'model','openai/gpt-5.4-mini','detail',d,'scope',p_scope)::text,'sha256'),'hex') $f$;

-- Consulta do navegador: só lê o resumo se o conteúdo e o acesso atuais continuarem iguais.
CREATE OR REPLACE FUNCTION private.mc_ai_read(p_key text,p_start date,p_end date,p_filial_ids uuid[],p_seller uuid)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public','pg_temp'
AS $f$
DECLARE d jsonb; h text; r public.client_ai_summaries%ROWTYPE; s jsonb;
BEGIN
 d:=private.mc_detail(p_key,p_start,p_end,p_filial_ids,p_seller);
 IF d->'client'='null'::jsonb THEN RAISE EXCEPTION 'Cliente não disponível neste escopo' USING ERRCODE='42501'; END IF;
 s:=jsonb_build_object('start',p_start,'end',p_end,'filiais',p_filial_ids,'seller',p_seller);
 h:=private.mc_ai_hash(d,s);
 SELECT c.* INTO r FROM public.client_ai_summaries c WHERE c.user_id=auth.uid() AND c.client_key=p_key AND c.fingerprint=h;
 RETURN jsonb_build_object('state',COALESCE(r.state,'empty'),'result',r.result,'error',r.error_message,
   'retry_allowed',COALESCE(r.state='failed' AND r.safe_to_retry,false),
   'needs_review',COALESCE(r.state='unknown' OR (r.state='running' AND r.started_at<now()-interval '15 minutes'),false));
END $f$;

-- Reserva: somente o servidor autenticado com a credencial privada pode criar ou reiniciar uma tentativa.
CREATE OR REPLACE FUNCTION private.mc_ai_begin(p_user uuid,p_key text,p_start date,p_end date,p_filial_ids uuid[],p_seller uuid,p_retry boolean)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public','pg_temp'
AS $f$
DECLARE d jsonb;h text;r public.client_ai_summaries%ROWTYPE;s jsonb;v_new boolean:=false;
BEGIN
 IF COALESCE(auth.role(),'')<>'service_role' THEN RAISE EXCEPTION 'Processamento exclusivo do servidor' USING ERRCODE='42501'; END IF;
 -- O servidor validou a sessão; a consulta abaixo volta a verificar o usuário e seu escopo no banco.
 PERFORM set_config('request.jwt.claim.sub',p_user::text,true);
 PERFORM set_config('request.jwt.claims',jsonb_build_object('sub',p_user,'role','authenticated')::text,true);
 d:=private.mc_detail(p_key,p_start,p_end,p_filial_ids,p_seller);
 IF d->'client'='null'::jsonb THEN RAISE EXCEPTION 'Cliente não disponível neste escopo' USING ERRCODE='42501'; END IF;
 s:=jsonb_build_object('start',p_start,'end',p_end,'filiais',p_filial_ids,'seller',p_seller);h:=private.mc_ai_hash(d,s);
 INSERT INTO public.client_ai_summaries(user_id,client_key,fingerprint,scope) VALUES(p_user,p_key,h,s)
 ON CONFLICT DO NOTHING RETURNING * INTO r;
 v_new:=r.id IS NOT NULL;
 IF NOT v_new THEN
  SELECT c.* INTO r FROM public.client_ai_summaries c WHERE c.user_id=p_user AND c.client_key=p_key AND c.fingerprint=h FOR UPDATE;
  -- Somente clique explícito + falha confirmada. Um tempo excedido não prova que a geração remota terminou.
  IF p_retry AND r.state='failed' AND r.safe_to_retry THEN
   UPDATE public.client_ai_summaries SET attempt=attempt+1,state='running',safe_to_retry=false,
     result=NULL,error_message=NULL,gateway_ids=NULL,started_at=now(),updated_at=now() WHERE id=r.id RETURNING * INTO r;
   v_new:=true;
  END IF;
 END IF;
 RETURN jsonb_build_object('id',r.id,'attempt',r.attempt,'new',v_new,'state',r.state,'result',r.result,'error',r.error_message,
   'retry_allowed',r.state='failed' AND r.safe_to_retry,
   'needs_review',r.state='unknown' OR (r.state='running' AND r.started_at<now()-interval '15 minutes'),
   'detail',CASE WHEN v_new THEN d END);
END $f$;

-- Finalização exclusiva do servidor. O navegador não tem acesso a esta função nem à tabela.
CREATE OR REPLACE FUNCTION private.mc_ai_finish(p_user uuid,p_id uuid,p_attempt integer,p_result jsonb,p_outcome text,p_error text,p_gateway_ids jsonb)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public','pg_temp'
AS $f$
DECLARE r public.client_ai_summaries%ROWTYPE; d jsonb;f uuid[];
BEGIN
 IF COALESCE(auth.role(),'')<>'service_role' THEN RAISE EXCEPTION 'Gravação exclusiva do servidor' USING ERRCODE='42501'; END IF;
 SELECT c.* INTO r FROM public.client_ai_summaries c WHERE c.id=p_id AND c.user_id=p_user FOR UPDATE;
 IF r.id IS NULL OR r.attempt<>p_attempt OR r.state NOT IN('running','unknown') THEN RAISE EXCEPTION 'Tentativa indisponível' USING ERRCODE='42501'; END IF;
 IF p_outcome NOT IN('complete','failed','not_started','unknown') THEN RAISE EXCEPTION 'Resultado de processamento inválido' USING ERRCODE='22023'; END IF;
 IF p_result IS NOT NULL AND (p_outcome<>'complete' OR jsonb_typeof(p_result)<>'object') THEN RAISE EXCEPTION 'Resumo inválido' USING ERRCODE='22023'; END IF;
 IF p_outcome='complete' AND p_result IS NULL THEN RAISE EXCEPTION 'Resumo ausente' USING ERRCODE='22023'; END IF;
 -- Revalidar o acesso e o conteúdo autorizado ANTES de gravar o resultado.
 PERFORM set_config('request.jwt.claim.sub',p_user::text,true);
 PERFORM set_config('request.jwt.claims',jsonb_build_object('sub',p_user,'role','authenticated')::text,true);
 -- Mesmo escopo da geração: sem filtro (NULL) continua NULL; lista vazia continua lista vazia.
 f:=CASE WHEN jsonb_typeof(r.scope->'filiais')='array'
   THEN ARRAY(SELECT e.value::uuid FROM jsonb_array_elements_text(r.scope->'filiais') WITH ORDINALITY e(value,n) ORDER BY e.n)
   ELSE NULL END;
 d:=private.mc_detail(r.client_key,(r.scope->>'start')::date,(r.scope->>'end')::date,f,(r.scope->>'seller')::uuid);
 IF d->'client'='null'::jsonb OR private.mc_ai_hash(d,r.scope)<>r.fingerprint THEN
  UPDATE public.client_ai_summaries SET state='failed',result=NULL,safe_to_retry=false,error_message='O acesso ou histórico mudou; consulte o cliente novamente.',updated_at=now() WHERE id=r.id;
  RETURN;
 END IF;
 UPDATE public.client_ai_summaries SET result=p_result,
  state=CASE p_outcome WHEN 'complete' THEN 'complete' WHEN 'unknown' THEN 'unknown' ELSE 'failed' END,
  safe_to_retry=p_outcome IN('failed','not_started'),error_message=left(p_error,300),gateway_ids=p_gateway_ids,updated_at=now() WHERE id=r.id;
END $f$;

REVOKE ALL ON FUNCTION private.mc_ai_hash(jsonb,jsonb) FROM PUBLIC,anon,authenticated;
REVOKE ALL ON FUNCTION private.mc_ai_read(text,date,date,uuid[],uuid) FROM PUBLIC,anon;
REVOKE ALL ON FUNCTION private.mc_ai_begin(uuid,text,date,date,uuid[],uuid,boolean) FROM PUBLIC,anon,authenticated;
REVOKE ALL ON FUNCTION private.mc_ai_finish(uuid,uuid,integer,jsonb,text,text,jsonb) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION private.mc_ai_read(text,date,date,uuid[],uuid) TO authenticated,service_role;
GRANT EXECUTE ON FUNCTION private.mc_ai_begin(uuid,text,date,date,uuid[],uuid,boolean) TO service_role;
GRANT EXECUTE ON FUNCTION private.mc_ai_finish(uuid,uuid,integer,jsonb,text,text,jsonb) TO service_role;
CREATE OR REPLACE FUNCTION public.get_my_client_summary(p_key text,p_start date DEFAULT NULL,p_end date DEFAULT NULL,p_filial_ids uuid[] DEFAULT NULL,p_seller uuid DEFAULT NULL)
RETURNS jsonb LANGUAGE sql SECURITY INVOKER SET search_path TO 'public','pg_temp'
AS $f$ SELECT private.mc_ai_read(p_key,p_start,p_end,p_filial_ids,p_seller) $f$;
CREATE OR REPLACE FUNCTION public.begin_my_client_summary(p_user uuid,p_key text,p_start date,p_end date,p_filial_ids uuid[],p_seller uuid,p_retry boolean)
RETURNS jsonb LANGUAGE sql SECURITY INVOKER SET search_path TO 'public','pg_temp'
AS $f$ SELECT private.mc_ai_begin(p_user,p_key,p_start,p_end,p_filial_ids,p_seller,p_retry) $f$;
CREATE OR REPLACE FUNCTION public.finish_my_client_summary(p_user uuid,p_id uuid,p_attempt integer,p_result jsonb,p_outcome text,p_error text,p_gateway_ids jsonb)
RETURNS void LANGUAGE sql SECURITY INVOKER SET search_path TO 'public','pg_temp'
AS $f$ SELECT private.mc_ai_finish(p_user,p_id,p_attempt,p_result,p_outcome,p_error,p_gateway_ids) $f$;
REVOKE ALL ON FUNCTION public.get_my_client_summary(text,date,date,uuid[],uuid) FROM PUBLIC,anon;
REVOKE ALL ON FUNCTION public.begin_my_client_summary(uuid,text,date,date,uuid[],uuid,boolean) FROM PUBLIC,anon,authenticated;
REVOKE ALL ON FUNCTION public.finish_my_client_summary(uuid,uuid,integer,jsonb,text,text,jsonb) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.get_my_client_summary(text,date,date,uuid[],uuid) TO authenticated,service_role;
GRANT EXECUTE ON FUNCTION public.begin_my_client_summary(uuid,text,date,date,uuid[],uuid,boolean) TO service_role;
GRANT EXECUTE ON FUNCTION public.finish_my_client_summary(uuid,uuid,integer,jsonb,text,text,jsonb) TO service_role;