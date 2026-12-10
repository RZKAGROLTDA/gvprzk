CREATE OR REPLACE FUNCTION private.my_day_realized_count(
  p_raw_ids uuid[],
  p_activity public.followup_activity_type,
  p_start date,
  p_end date
)
RETURNS integer
LANGUAGE sql
STABLE SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
AS $function$
  SELECT count(DISTINCT COALESCE(f.task_id, f.id))::int
  FROM public.task_followups f
  WHERE f.responsible_user_id = ANY(p_raw_ids)
    AND f.activity_type = p_activity
    AND f.followup_status = 'concluido'
    AND f.activity_date::date >= p_start
    AND f.activity_date::date <= p_end
$function$;

REVOKE ALL ON FUNCTION private.my_day_realized_count(uuid[],public.followup_activity_type,date,date) FROM PUBLIC, anon, authenticated;

DO $patch$
DECLARE
  d text;
  old_text text;
  new_text text;
BEGIN
  d := pg_get_functiondef('private.get_my_day_team_summary(uuid,text,uuid)'::regprocedure);
  old_text := '), tc AS (';
  IF position(old_text in d) = 0 THEN RAISE EXCEPTION 'Equipe: ponto de inclusão das realizadas não encontrado'; END IF;
  new_text := $ac$), ac AS (
    SELECT i.member_id,
      count(DISTINCT COALESCE(f.task_id,f.id)) FILTER(WHERE f.activity_type='visita' AND f.activity_date::date>=v_week_start AND f.activity_date::date<=v_today)::int AS vis_week,
      count(DISTINCT COALESCE(f.task_id,f.id)) FILTER(WHERE f.activity_type='visita' AND f.activity_date::date=v_today)::int AS vis_today,
      count(DISTINCT COALESCE(f.task_id,f.id)) FILTER(WHERE f.activity_type='visita' AND f.activity_date::date>=v_win_start AND f.activity_date::date<=v_today)::int AS vis_win,
      count(DISTINCT COALESCE(f.task_id,f.id)) FILTER(WHERE f.activity_type='ligacao' AND f.activity_date::date=v_today)::int AS lig_today,
      count(DISTINCT COALESCE(f.task_id,f.id)) FILTER(WHERE f.activity_type='ligacao' AND f.activity_date::date>=v_win_start AND f.activity_date::date<=v_today)::int AS lig_win
    FROM ids i JOIN public.task_followups f ON f.responsible_user_id=i.raw_id
    WHERE f.activity_type IN('visita','ligacao') AND f.followup_status='concluido'
      AND f.activity_date::date>=LEAST(v_week_start,v_win_start) AND f.activity_date::date<=v_today
    GROUP BY i.member_id
  ), tc AS ($ac$;
  d := replace(d, old_text, new_text);
  d := replace(d, 'COALESCE(tc.vis_week,0)', 'COALESCE(ac.vis_week,0)');
  d := replace(d, 'COALESCE(tc.vis_today,0)', 'COALESCE(ac.vis_today,0)');
  d := replace(d, 'COALESCE(tc.vis_win,0)', 'COALESCE(ac.vis_win,0)');
  d := replace(d, 'COALESCE(tc.lig_today,0)', 'COALESCE(ac.lig_today,0)');
  d := replace(d, 'COALESCE(tc.lig_win,0)', 'COALESCE(ac.lig_win,0)');
  old_text := 'FROM metas m LEFT JOIN tc ON tc.member_id=m.user_id LEFT JOIN vc ON vc.member_id=m.user_id LEFT JOIN fc ON fc.member_id=m.user_id';
  IF position(old_text in d) = 0 THEN RAISE EXCEPTION 'Equipe: junção das realizadas não encontrada'; END IF;
  d := replace(d, old_text, 'FROM metas m LEFT JOIN tc ON tc.member_id=m.user_id LEFT JOIN ac ON ac.member_id=m.user_id LEFT JOIN vc ON vc.member_id=m.user_id LEFT JOIN fc ON fc.member_id=m.user_id');
  EXECUTE d;

  d := pg_get_functiondef('private.get_my_day_commercial_panel(text,boolean)'::regprocedure);
  old_text := $old$activity AS MATERIALIZED (
   SELECT i.member_id,t.id,t.start_date,t.task_type FROM ids i JOIN public.tasks t ON t.created_by=i.raw_id
   WHERE t.start_date>=LEAST(v_week-7,date_trunc('month',v_today)::date) AND t.start_date<=v_today
     AND t.task_type IN('visita','technical_visit','ligacao','prospection')
     AND COALESCE(t.status,'pending') IN('closed','completed')
 ), counts AS (
   SELECT a.member_id,p.period,
     count(*) FILTER(WHERE a.task_type IN('visita','technical_visit')) AS visits,
     count(*) FILTER(WHERE a.task_type IN('ligacao','prospection')) AS calls$old$;
  IF position(old_text in d) = 0 THEN RAISE EXCEPTION 'Painel: origem antiga não encontrada'; END IF;
  new_text := $new$activity AS MATERIALIZED (
   SELECT i.member_id,COALESCE(f.task_id,f.id) AS id,f.activity_date::date AS start_date,f.activity_type::text AS task_type
   FROM ids i JOIN public.task_followups f ON f.responsible_user_id=i.raw_id
   WHERE f.activity_date::date>=LEAST(v_week-7,date_trunc('month',v_today)::date) AND f.activity_date::date<=v_today
     AND f.activity_type IN('visita','ligacao') AND f.followup_status='concluido'
 ), counts AS (
   SELECT a.member_id,p.period,
     count(DISTINCT a.id) FILTER(WHERE a.task_type='visita') AS visits,
     count(DISTINCT a.id) FILTER(WHERE a.task_type='ligacao') AS calls$new$;
  d := replace(d, old_text, new_text);
  EXECUTE d;

  d := pg_get_functiondef('public.my_day_summary_build(uuid,text)'::regprocedure);

  old_text := $old$SELECT count(*)::int INTO v_vis_done
    FROM public.tasks t
    WHERE t.created_by = ANY(v_raw_ids)
      AND COALESCE(t.status,'pending') IN('closed','completed') AND t.task_type IN ('visita', 'technical_visit')
      AND t.start_date >= v_week_start
      AND t.start_date <= v_today;$old$;
  IF position(old_text in d) = 0 THEN RAISE EXCEPTION 'Individual: visitas semanais não encontradas'; END IF;
  d := replace(d, old_text, 'SELECT private.my_day_realized_count(v_raw_ids,''visita'',v_week_start,v_today) INTO v_vis_done;');

  old_text := $old$SELECT count(*)::int INTO v_vis_done
    FROM public.tasks t
    WHERE t.created_by = ANY(v_raw_ids)
      AND COALESCE(t.status,'pending') IN('closed','completed') AND t.task_type IN ('visita', 'technical_visit')
      AND t.start_date = v_today;$old$;
  IF position(old_text in d) = 0 THEN RAISE EXCEPTION 'Individual: visitas diárias não encontradas'; END IF;
  d := replace(d, old_text, 'SELECT private.my_day_realized_count(v_raw_ids,''visita'',v_today,v_today) INTO v_vis_done;');

  old_text := $old$SELECT count(*)::int INTO v_lig_done
  FROM public.tasks t
  WHERE t.created_by = ANY(v_raw_ids)
    AND COALESCE(t.status,'pending') IN('closed','completed') AND t.task_type IN ('ligacao', 'prospection')
    AND t.start_date = v_today;$old$;
  IF position(old_text in d) = 0 THEN RAISE EXCEPTION 'Individual: ligações diárias não encontradas'; END IF;
  d := replace(d, old_text, 'SELECT private.my_day_realized_count(v_raw_ids,''ligacao'',v_today,v_today) INTO v_lig_done;');

  old_text := $old$SELECT count(*)::int INTO v_vis_today
  FROM public.tasks t
  WHERE t.created_by = ANY(v_raw_ids)
    AND COALESCE(t.status,'pending') IN('closed','completed') AND t.task_type IN ('visita', 'technical_visit')
    AND t.start_date = v_today;$old$;
  IF position(old_text in d) = 0 THEN RAISE EXCEPTION 'Individual: total de visitas de hoje não encontrado'; END IF;
  d := replace(d, old_text, 'SELECT private.my_day_realized_count(v_raw_ids,''visita'',v_today,v_today) INTO v_vis_today;');

  old_text := $old$SELECT count(*)::int INTO v_vis_week
  FROM public.tasks t
  WHERE t.created_by = ANY(v_raw_ids)
    AND COALESCE(t.status,'pending') IN('closed','completed') AND t.task_type IN ('visita', 'technical_visit')
    AND t.start_date >= CASE WHEN v_operational_function='consultor' AND g_vis.period_type='weekly' AND t.task_type IN('visita','technical_visit') THEN v_week_start ELSE v_win_start END
    AND t.start_date <= v_today;$old$;
  IF position(old_text in d) = 0 THEN RAISE EXCEPTION 'Individual: visitas da janela não encontradas'; END IF;
  d := replace(d, old_text, 'SELECT private.my_day_realized_count(v_raw_ids,''visita'',CASE WHEN v_operational_function=''consultor'' AND g_vis.period_type=''weekly'' THEN v_week_start ELSE v_win_start END,v_today) INTO v_vis_week;');

  old_text := $old$SELECT count(*)::int INTO v_lig_week
  FROM public.tasks t
  WHERE t.created_by = ANY(v_raw_ids)
    AND COALESCE(t.status,'pending') IN('closed','completed') AND t.task_type IN ('ligacao', 'prospection')
    AND t.start_date >= CASE WHEN v_operational_function='consultor' AND g_vis.period_type='weekly' AND t.task_type IN('visita','technical_visit') THEN v_week_start ELSE v_win_start END
    AND t.start_date <= v_today;$old$;
  IF position(old_text in d) = 0 THEN RAISE EXCEPTION 'Individual: ligações da janela não encontradas'; END IF;
  d := replace(d, old_text, 'SELECT private.my_day_realized_count(v_raw_ids,''ligacao'',v_win_start,v_today) INTO v_lig_week;');

  EXECUTE d;
END
$patch$;