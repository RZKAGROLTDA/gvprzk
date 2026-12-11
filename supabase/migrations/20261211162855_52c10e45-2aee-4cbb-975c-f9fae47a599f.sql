CREATE OR REPLACE FUNCTION private.get_rac_activity_list(p_kind text, p_filial_ids uuid[] DEFAULT NULL, p_divisionals text[] DEFAULT NULL, p_responsible uuid DEFAULT NULL, p_origin text DEFAULT NULL, p_stage text DEFAULT NULL, p_revisit text DEFAULT NULL, p_search text DEFAULT NULL, p_limit integer DEFAULT 100, p_offset integer DEFAULT 0)
 RETURNS TABLE(activity_id uuid, kind text, activity_date date, filial_nome text, responsible text, client_code text, client_name text, opportunities integer, total_count bigint)
 LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public','pg_temp'
AS $f$
  WITH o AS (SELECT id FROM private.rac_list(p_filial_ids, p_divisionals, p_responsible, p_origin, p_stage, p_revisit, p_search, false)),
  ev AS (SELECT * FROM private.rac_events_of((SELECT array_agg(id) FROM o))),
  pick AS (
    SELECT DISTINCT task_id AS aid FROM ev WHERE p_kind IN ('ligacao','visita') AND event_type = p_kind AND realized AND task_id IS NOT NULL
    UNION SELECT DISTINCT visit_schedule_id FROM ev WHERE p_kind = 'agendamento' AND event_type = 'agendamento' AND NOT realized AND visit_schedule_id IS NOT NULL),
  rows AS (
    SELECT p.aid,
      CASE WHEN p_kind = 'agendamento' THEN vs.planned_date::date ELSE t.start_date::date END AS d,
      CASE WHEN p_kind = 'agendamento' THEN COALESCE(fv.nome, vs.filial) ELSE t.filial END AS fil,
      CASE WHEN p_kind = 'agendamento' THEN pv.name ELSE t.responsible END AS resp,
      CASE WHEN p_kind = 'agendamento' THEN vs.client_code ELSE t.clientcode END AS cc,
      CASE WHEN p_kind = 'agendamento' THEN vs.client_name ELSE t.client END AS cn,
      (SELECT count(DISTINCT e.rac_opportunity_id) FROM public.rac_opportunity_events e JOIN o ON o.id = e.rac_opportunity_id
        WHERE e.event_type = p_kind AND (e.task_id = p.aid OR e.visit_schedule_id = p.aid))::int AS n
    FROM pick p
    LEFT JOIN public.tasks t ON p_kind <> 'agendamento' AND t.id = p.aid
    LEFT JOIN public.visit_schedules vs ON p_kind = 'agendamento' AND vs.id = p.aid
    LEFT JOIN public.filiais fv ON fv.id = vs.filial_id
    LEFT JOIN public.profiles pv ON pv.user_id = vs.created_by
    WHERE p_kind IN ('ligacao','visita','agendamento'))
  SELECT aid, p_kind, d, fil, resp, cc, cn, n, count(*) OVER ()
  FROM rows ORDER BY d DESC NULLS LAST, aid
  LIMIT LEAST(GREATEST(COALESCE(p_limit,100),1),500) OFFSET GREATEST(COALESCE(p_offset,0),0);
$f$;
REVOKE ALL ON FUNCTION private.get_rac_activity_list(text,uuid[],text[],uuid,text,text,text,text,integer,integer) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION private.get_rac_activity_list(text,uuid[],text[],uuid,text,text,text,text,integer,integer) TO authenticated;
CREATE OR REPLACE FUNCTION public.get_rac_activity_list(p_kind text, p_filial_ids uuid[] DEFAULT NULL, p_divisionals text[] DEFAULT NULL, p_responsible uuid DEFAULT NULL, p_origin text DEFAULT NULL, p_stage text DEFAULT NULL, p_revisit text DEFAULT NULL, p_search text DEFAULT NULL, p_limit integer DEFAULT 100, p_offset integer DEFAULT 0)
 RETURNS TABLE(activity_id uuid, kind text, activity_date date, filial_nome text, responsible text, client_code text, client_name text, opportunities integer, total_count bigint)
 LANGUAGE sql STABLE SECURITY INVOKER SET search_path TO 'public','pg_temp'
AS $f$ SELECT * FROM private.get_rac_activity_list(p_kind,p_filial_ids,p_divisionals,p_responsible,p_origin,p_stage,p_revisit,p_search,p_limit,p_offset); $f$;
REVOKE ALL ON FUNCTION public.get_rac_activity_list(text,uuid[],text[],uuid,text,text,text,text,integer,integer) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_rac_activity_list(text,uuid[],text[],uuid,text,text,text,text,integer,integer) TO authenticated;
NOTIFY pgrst, 'reload schema';