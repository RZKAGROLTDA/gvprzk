CREATE OR REPLACE FUNCTION private.my_day_commercial_period_goal(p_function text, p_role text, p_activity goal_activity_type, p_start date, p_end date, p_period text)
 RETURNS numeric LANGUAGE sql STABLE SET search_path TO 'public', 'pg_temp'
AS $function$
 SELECT CASE WHEN NOT g.applicable OR g.target_value IS NULL THEN NULL
   WHEN g.period_type='weekly' AND p_period IN ('current_week','previous_week') THEN g.target_value
   WHEN g.period_type='weekly' AND p_period IN ('current_month','previous_month') THEN g.target_value*(
     SELECT COALESCE(sum(part.days::numeric/full_week.days),0)
     FROM (SELECT DISTINCT date_trunc('week',d)::date AS week_start FROM generate_series(p_start::timestamp,p_end::timestamp,interval '1 day') d
       WHERE NOT (g.weekdays_only OR p_function='consultor') OR extract(isodow FROM d)<=5) w
     CROSS JOIN LATERAL (SELECT count(*) AS days FROM generate_series(w.week_start::timestamp,(w.week_start+6)::timestamp,interval '1 day') d
       WHERE NOT (g.weekdays_only OR p_function='consultor') OR extract(isodow FROM d)<=5) full_week
     CROSS JOIN LATERAL (SELECT count(*) AS days FROM generate_series(GREATEST(w.week_start,p_start)::timestamp,
       LEAST(w.week_start+6,(date_trunc('month',p_start)+interval '1 month - 1 day')::date)::timestamp,interval '1 day') d
       WHERE NOT (g.weekdays_only OR p_function='consultor') OR extract(isodow FROM d)<=5) part)
   WHEN g.period_type='weekly' THEN g.target_value*(
     SELECT COALESCE(sum(part.days::numeric/NULLIF(full_week.days,0)),0)
     FROM (SELECT DISTINCT date_trunc('week',d)::date AS week_start FROM generate_series(p_start::timestamp,p_end::timestamp,interval '1 day') d
       WHERE NOT (g.weekdays_only OR p_function='consultor') OR extract(isodow FROM d)<=5) w
     CROSS JOIN LATERAL (SELECT count(*) AS days FROM generate_series(w.week_start::timestamp,(w.week_start+6)::timestamp,interval '1 day') d
       WHERE NOT (g.weekdays_only OR p_function='consultor') OR extract(isodow FROM d)<=5) full_week
     CROSS JOIN LATERAL (SELECT count(*) AS days FROM generate_series(GREATEST(w.week_start,p_start)::timestamp,
       LEAST(w.week_start+6,p_end)::timestamp,interval '1 day') d
       WHERE NOT (g.weekdays_only OR p_function='consultor') OR extract(isodow FROM d)<=5) part)
   ELSE g.target_value*(SELECT count(*) FROM generate_series(p_start::timestamp,p_end::timestamp,interval '1 day') d
     WHERE NOT g.weekdays_only OR extract(isodow FROM d)<=5) END
 FROM private.my_day_activity_goal(p_function,p_activity,p_role) g;
$function$;

DROP FUNCTION public.get_my_day_commercial_panel(text, boolean, uuid[]);
DROP FUNCTION private.get_my_day_commercial_panel(text, boolean, uuid[]);

CREATE FUNCTION private.get_my_day_commercial_panel(p_period text DEFAULT 'current_week'::text, p_team boolean DEFAULT false, p_filial_ids uuid[] DEFAULT NULL::uuid[], p_start date DEFAULT NULL, p_end date DEFAULT NULL)
 RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE
 v_today date:=(now() AT TIME ZONE 'America/Sao_Paulo')::date;
 v_week date:=date_trunc('week',v_today)::date;
 v_month date:=date_trunc('month',v_today)::date;
 v_prev_month date:=(date_trunc('month',v_today)-interval '1 month')::date;
 v_cend date;
 v_base jsonb; v_members jsonb; v_periods jsonb; v_scope uuid[];
BEGIN
 PERFORM private.assert_active_approved_caller();
 IF p_period IS NULL OR p_period NOT IN ('today','yesterday','current_week','previous_week','current_month','previous_month','last_30_days','custom') OR p_team IS NULL THEN
   RAISE EXCEPTION 'Período inválido' USING ERRCODE='22023';
 END IF;
 IF p_period='custom' THEN
   IF p_start IS NULL OR p_end IS NULL THEN RAISE EXCEPTION 'Informe a data inicial e a data final' USING ERRCODE='22023'; END IF;
   IF p_start>p_end THEN RAISE EXCEPTION 'A data inicial deve ser anterior ou igual à data final' USING ERRCODE='22023'; END IF;
   IF p_start>v_today THEN RAISE EXCEPTION 'A data inicial não pode ser futura' USING ERRCODE='22023'; END IF;
   IF p_end-p_start>366 THEN RAISE EXCEPTION 'O período personalizado pode ter no máximo 1 ano' USING ERRCODE='22023'; END IF;
   v_cend:=LEAST(p_end,v_today);
 END IF;
 IF p_team THEN
   v_base:=private.get_my_day_team_summary(NULL,NULL,NULL,p_filial_ids);
   v_members:=v_base->'rows';
   IF jsonb_typeof(v_base->'filters'->'filial_ids')='array' THEN
     v_scope:=ARRAY(SELECT x::uuid FROM jsonb_array_elements_text(v_base->'filters'->'filial_ids') x);
   END IF;
 ELSE
   v_base:=public.get_my_day_summary();
   v_members:=jsonb_build_array(jsonb_build_object('user_id',v_base->'user'->>'user_id','role',v_base->'user'->>'role'));
   v_scope:=p_filial_ids; -- só restringe as próprias atividades
 END IF;
 WITH periods AS MATERIALIZED (
   SELECT period,start_date,end_date FROM (VALUES
     ('today',v_today,v_today),('yesterday',v_today-1,v_today-1),
     ('current_week',v_week,v_today),('previous_week',v_week-7,v_week-1),('current_month',v_month,v_today),
     ('previous_month',v_prev_month,v_month-1),('last_30_days',v_today-29,v_today)) p(period,start_date,end_date)
   UNION ALL SELECT 'custom',p_start,v_cend WHERE p_period='custom'
 ), members AS MATERIALIZED (
   SELECT DISTINCT (m->>'user_id')::uuid AS user_id,m->>'role' AS role FROM jsonb_array_elements(v_members) m
 ), ids AS (
   SELECT user_id AS member_id,user_id AS raw_id FROM members
   UNION SELECT m.user_id,l.alias_user_id FROM members m JOIN public.user_account_links l ON l.primary_user_id=m.user_id
 ), activity AS MATERIALIZED (
   SELECT i.member_id,COALESCE(f.task_id,f.id) AS id,f.activity_date::date AS start_date,f.activity_type::text AS task_type
   FROM ids i JOIN public.task_followups f ON f.responsible_user_id=i.raw_id
   WHERE f.activity_date::date>=(SELECT min(start_date) FROM periods) AND f.activity_date::date<=v_today
     AND f.activity_type IN('visita','ligacao')
     AND (v_scope IS NULL OR f.filial_id=ANY(v_scope))
 ), counts AS (
   SELECT a.member_id,p.period,
     count(DISTINCT a.id) FILTER(WHERE a.task_type='visita') AS visits,
     count(DISTINCT a.id) FILTER(WHERE a.task_type='ligacao') AS calls
   FROM activity a JOIN periods p ON a.start_date>=p.start_date AND a.start_date<=p.end_date GROUP BY a.member_id,p.period
 ), enriched AS MATERIALIZED (
   SELECT m.user_id,m.role,private.my_day_operational_function(m.user_id) AS operational_function FROM members m
 ), payload AS (
   SELECT p.period,p.start_date,p.end_date,
     COALESCE(jsonb_agg(jsonb_build_object('user_id',m.user_id,
       'visits',jsonb_build_object('realized',COALESCE(c.visits,0),'goal',private.my_day_commercial_period_goal(m.operational_function,m.role,'visita',p.start_date,p.end_date,p.period)),
       'calls',jsonb_build_object('realized',COALESCE(c.calls,0),'goal',private.my_day_commercial_period_goal(m.operational_function,m.role,'ligacao',p.start_date,p.end_date,p.period))) ORDER BY m.user_id)
       FILTER(WHERE m.user_id IS NOT NULL),'[]'::jsonb) AS rows
   FROM periods p LEFT JOIN enriched m ON true LEFT JOIN counts c ON c.member_id=m.user_id AND c.period=p.period GROUP BY p.period,p.start_date,p.end_date
 )
 SELECT jsonb_object_agg(period,jsonb_build_object('commercial_rows',rows,'commercial_window',jsonb_build_object('start',start_date,'end',end_date,
   'elapsed_weekdays',(SELECT count(*) FROM generate_series(start_date::timestamp,end_date::timestamp,interval '1 day') d WHERE extract(isodow FROM d)<=5)))) INTO v_periods FROM payload;
 RETURN v_base || (v_periods->p_period) || jsonb_build_object('commercial_periods',v_periods);
END;
$function$;

CREATE FUNCTION public.get_my_day_commercial_panel(p_period text DEFAULT 'current_week'::text, p_team boolean DEFAULT false, p_filial_ids uuid[] DEFAULT NULL::uuid[], p_start date DEFAULT NULL, p_end date DEFAULT NULL)
 RETURNS jsonb LANGUAGE sql STABLE SET search_path TO 'public', 'pg_temp'
AS $function$ SELECT private.get_my_day_commercial_panel(p_period,p_team,p_filial_ids,p_start,p_end); $function$;

REVOKE ALL ON FUNCTION private.get_my_day_commercial_panel(text,boolean,uuid[],date,date) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.get_my_day_commercial_panel(text,boolean,uuid[],date,date) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION private.get_my_day_commercial_panel(text,boolean,uuid[],date,date) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.get_my_day_commercial_panel(text,boolean,uuid[],date,date) TO authenticated, service_role;
NOTIFY pgrst, 'reload schema';