CREATE OR REPLACE FUNCTION private.rac_link_business(p_business_id uuid)
 RETURNS integer LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public','pg_temp'
AS $f$
DECLARE b record; r record; n integer := 0;
BEGIN
  SELECT op.id, op.task_id, tk.clientcode, tk.client INTO b
    FROM public.opportunities op JOIN public.tasks tk ON tk.id = op.task_id WHERE op.id = p_business_id;
  IF b.id IS NULL THEN RETURN 0; END IF;
  IF (SELECT count(*) FROM public.opportunities WHERE task_id = b.task_id) > 1 THEN
    IF EXISTS (SELECT 1 FROM public.rac_opportunities ro WHERE ro.crm_opportunity_id IS NULL AND EXISTS (
         SELECT 1 FROM public.rac_opportunity_events e WHERE e.rac_opportunity_id = ro.id AND e.task_id = b.task_id AND e.event_type IN ('visita','ligacao'))) THEN
      PERFORM private.rac_log_failure('business', p_business_id, 'P0001', 'Atividade com mais de uma negociação: vincular manualmente a negociação correta');
    END IF;
    RETURN 0;
  END IF;
  FOR r IN SELECT ro.id, ro.stage FROM public.rac_opportunities ro
            WHERE ro.crm_opportunity_id IS NULL
              AND ro.client_status NOT IN ('varios','nao_identificado')
              AND EXISTS (SELECT 1 FROM public.rac_opportunity_events e
                           WHERE e.rac_opportunity_id = ro.id AND e.task_id = b.task_id AND e.event_type IN ('visita','ligacao'))
              AND private.rac_same_client(ro.client_code, ro.client_name, b.clientcode, b.client)
            FOR UPDATE LOOP
    UPDATE public.rac_opportunities SET crm_opportunity_id = b.id WHERE id = r.id AND crm_opportunity_id IS NULL;
    IF FOUND THEN
      INSERT INTO public.rac_opportunity_events (rac_opportunity_id, event_type, crm_opportunity_id, from_stage, to_stage, note)
      VALUES (r.id, 'negocio', b.id, r.stage, r.stage, 'vínculo pela atividade');
      n := n + 1;
    END IF;
  END LOOP;
  RETURN n;
END $f$;
REVOKE ALL ON FUNCTION private.rac_link_business(uuid) FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION private.rac_process_source(p_type text, p_id uuid)
 RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public','pg_temp'
AS $f$
BEGIN
  IF p_type = 'pop_execution' THEN PERFORM private.rac_upsert_from_pop_execution(p_id, 'automatico');
  ELSIF p_type = 'business' THEN PERFORM private.rac_link_business(p_id); PERFORM private.rac_sync_business(p_id);
  ELSE PERFORM private.rac_upsert_from_checklist_item(p_id, 'automatico'); END IF;
END $f$;

CREATE OR REPLACE FUNCTION private.rac_trg_business()
 RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public','pg_temp'
AS $function$
BEGIN
  PERFORM private.rac_try('business', NEW.id);
  RETURN NULL;
EXCEPTION WHEN OTHERS THEN
  RAISE WARNING 'rac: sincronizacao com o funil nao concluida (%)', SQLSTATE;
  RETURN NULL;
END $function$;

DROP TRIGGER rac_sync_business ON public.opportunities;
CREATE TRIGGER rac_sync_business AFTER INSERT OR UPDATE OF status, valor_venda_fechada, valor_total_oportunidade, task_id ON public.opportunities
  FOR EACH ROW EXECUTE FUNCTION private.rac_trg_business();

SELECT private.rac_try('business', 'e9340b10-106d-4df8-99ef-91e55ebd4712');