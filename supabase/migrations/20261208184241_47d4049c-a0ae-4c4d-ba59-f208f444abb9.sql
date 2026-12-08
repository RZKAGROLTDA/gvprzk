CREATE EXTENSION IF NOT EXISTS pg_cron;
CREATE OR REPLACE FUNCTION private.notification_scheduled_run(p_kind text) RETURNS integer
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE s public.notification_settings%ROWTYPE;
BEGIN
 IF p_kind IS NULL OR p_kind NOT IN ('weekly_plan','followup_alert','weekly_summary') THEN RAISE EXCEPTION 'Tipo inválido'; END IF;
 SELECT * INTO s FROM public.notification_settings WHERE id=1;
 IF NOT s.internal_enabled OR NOT COALESCE((s.schedules#>>ARRAY[p_kind,'enabled'])::boolean,false) THEN RETURN 0; END IF;
 RETURN private.notifications_run(p_kind,NULL,false);
END $$;
REVOKE ALL ON FUNCTION private.notification_scheduled_run(text) FROM public,anon,authenticated;

CREATE OR REPLACE FUNCTION private.notifications_prepare_schedule() RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE s public.notification_settings%ROWTYPE; k text; j bigint; v_local timestamp; v_utc timestamp; expr text;
BEGIN
 SELECT * INTO s FROM public.notification_settings WHERE id=1;
 FOREACH k IN ARRAY ARRAY['weekly_plan','followup_alert','weekly_summary'] LOOP
   v_local := date_trunc('week', now() AT TIME ZONE s.timezone) + ((s.schedules#>>ARRAY[k,'dow'])::int-1) * interval '1 day'
     + (s.schedules#>>ARRAY[k,'time'])::time;
   v_utc := (v_local AT TIME ZONE s.timezone) AT TIME ZONE 'UTC';
   expr := extract(minute FROM v_utc)::int || ' ' || extract(hour FROM v_utc)::int || ' * * ' || extract(dow FROM v_utc)::int;
   j := cron.schedule('gvps-notifications-'||k, expr, format('SELECT private.notification_scheduled_run(%L);',k));
   PERFORM cron.alter_job(j, active := false);
 END LOOP;
END $$;
REVOKE ALL ON FUNCTION private.notifications_prepare_schedule() FROM public,anon,authenticated;
SELECT private.notifications_prepare_schedule();

DO $tests$
DECLARE u record; f uuid; p jsonb; a uuid := 'b6543a7f-3b83-42dc-aa69-930dcb56b21d'; n int; bad uuid;
BEGIN
 -- At least one actual Televendas member must match the existing operational classifier.
 SELECT p.user_id, p.filial_id INTO u FROM public.profiles p WHERE p.approval_status='approved' AND p.employment_status='active'
  AND private.my_day_operational_function(p.user_id)='televendas' LIMIT 1;
 IF u.user_id IS NULL THEN RAISE EXCEPTION 'Sem Televendas real para teste'; END IF;
 IF NOT private.notification_recipient_matches(u.user_id,'{"functions":["televendas"]}'::jsonb) THEN RAISE EXCEPTION 'Televendas omitido'; END IF;
 IF private.notification_recipient_matches(u.user_id,'{"functions":["cpa"]}'::jsonb) THEN RAISE EXCEPTION 'Filtro CPA alargou destinatários'; END IF;
 SELECT p.user_id INTO u FROM public.profiles p WHERE p.approval_status='approved' AND p.employment_status='active'
  AND private.my_day_operational_function(p.user_id)='cpa' LIMIT 1;
 IF u.user_id IS NULL OR NOT private.notification_recipient_matches(u.user_id,'{"functions":["cpa"]}'::jsonb) THEN RAISE EXCEPTION 'CPA omitido'; END IF;
 -- Additional active branch (different from primary) must participate.
 SELECT p.user_id, uf.filial_id INTO u FROM public.profiles p JOIN public.user_filiais uf ON uf.user_id=p.user_id AND uf.active
  WHERE p.approval_status='approved' AND p.employment_status='active' AND uf.filial_id IS DISTINCT FROM p.filial_id LIMIT 1;
 IF u.user_id IS NOT NULL AND NOT private.notification_recipient_matches(u.user_id,jsonb_build_object('filial_ids',jsonb_build_array(u.filial_id::text))) THEN RAISE EXCEPTION 'Vínculo adicional ignorado'; END IF;
 IF private.notification_recipient_matches(a,'{"user_ids":["00000000-0000-0000-0000-000000000000"]}'::jsonb) THEN RAISE EXCEPTION 'Filtro individual ignorado'; END IF;
 IF private.notification_recipient_matches(a,jsonb_build_object('divisionals',jsonb_build_array('MT'),'divisional_filial_ids','[]'::jsonb)) THEN RAISE EXCEPTION 'Divisional vazia alargou destinatários'; END IF;
 IF EXISTS (SELECT 1 FROM cron.job WHERE jobname LIKE 'gvps-notifications-%' AND active) THEN RAISE EXCEPTION 'Job ativado indevidamente'; END IF;
 IF (SELECT count(*) FROM cron.job WHERE jobname LIKE 'gvps-notifications-%')<>3 THEN RAISE EXCEPTION 'Agendas ausentes'; END IF;
 IF NOT EXISTS (SELECT 1 FROM pg_indexes WHERE tablename='notifications' AND indexdef LIKE '%UNIQUE%user_id, dedupe_key%') THEN RAISE EXCEPTION 'Proteção de duplicidade ausente'; END IF;
 -- Actual supervisor cannot use admin preview or settings.
 SELECT p.user_id INTO bad FROM public.profiles p WHERE p.approval_status='approved' AND p.employment_status='active'
   AND public.has_role(p.user_id,'supervisor') AND NOT public.has_role(p.user_id,'admin') LIMIT 1;
 IF bad IS NOT NULL THEN
   PERFORM set_config('request.jwt.claim.sub',bad::text,true);
   BEGIN PERFORM public.notification_preview('weekly_summary',a); RAISE EXCEPTION 'Supervisor leu prévia de administrador'; EXCEPTION WHEN insufficient_privilege THEN NULL; END;
   BEGIN PERFORM public.notification_settings_get(); RAISE EXCEPTION 'Supervisor leu configuração'; EXCEPTION WHEN insufficient_privilege THEN NULL; END;
 END IF;
 PERFORM set_config('request.jwt.claim.sub',a::text,true);
 BEGIN PERFORM public.notifications_mark_read(NULL,false); RAISE EXCEPTION 'ID nulo marcou todas'; EXCEPTION WHEN OTHERS THEN IF SQLERRM='ID nulo marcou todas' THEN RAISE; END IF; END;
 p := public.notification_preview('weekly_plan',a);
 IF p->'planning' IS NULL OR p->'planning'='null'::jsonb THEN RAISE EXCEPTION 'Planejamento sem metas da nova semana'; END IF;
END $tests$;