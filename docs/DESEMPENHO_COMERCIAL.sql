-- Não modifica configurações, registros ou consultas existentes.
CREATE OR REPLACE FUNCTION private.my_day_commercial_period_goal(p_function text,p_role text,p_activity public.goal_activity_type,p_start date,p_end date)
RETURNS integer LANGUAGE sql STABLE SET search_path=public,pg_temp AS $$
 SELECT CASE WHEN NOT g.applicable OR g.target_value IS NULL THEN NULL
   WHEN g.period_type='weekly' THEN g.target_value*(SELECT count(DISTINCT date_trunc('week',d))::int FROM generate_series(p_start::timestamp,p_end::timestamp,interval '1 day') d)
   ELSE g.target_value*(SELECT count(*)::int FROM generate_series(p_start::timestamp,p_end::timestamp,interval '1 day') d WHERE NOT g.weekdays_only OR extract(isodow FROM d)<=5) END
 FROM private.my_day_activity_goal(p_function,p_activity,p_role) g;
$$;
REVOKE ALL ON FUNCTION private.my_day_commercial_period_goal(text,text,public.goal_activity_type,date,date) FROM PUBLIC,anon,authenticated;

CREATE OR REPLACE FUNCTION private.get_my_day_commercial_panel(p_period text DEFAULT 'current_week',p_team boolean DEFAULT false)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=public,pg_temp AS $$
DECLARE
 v_today date:=(now() AT TIME ZONE 'America/Sao_Paulo')::date;
 v_start date; v_end date; v_base jsonb; v_members jsonb; v_rows jsonb;
BEGIN
 PERFORM private.assert_active_approved_caller();
 IF p_period IS NULL OR p_period NOT IN ('current_week','previous_week','current_month') OR p_team IS NULL THEN
   RAISE EXCEPTION 'Período inválido' USING ERRCODE='22023';
 END IF;
 v_start:=date_trunc('week',v_today)::date;
 v_end:=v_today;
 IF p_period='previous_week' THEN v_end:=v_start-1; v_start:=v_start-7;
 ELSIF p_period='current_month' THEN v_start:=date_trunc('month',v_today)::date; END IF;
 IF p_team THEN
   -- Esta função continua sendo a única autoridade para os membros autorizados.
   v_base:=private.get_my_day_team_summary(NULL,NULL,NULL);
   v_members:=v_base->'rows';
 ELSE
   v_base:=public.get_my_day_summary();
   v_members:=jsonb_build_array(jsonb_build_object('user_id',v_base->'user'->>'user_id','role',v_base->'user'->>'role'));
 END IF;
 WITH members AS MATERIALIZED (
   SELECT DISTINCT (m->>'user_id')::uuid AS user_id,m->>'role' AS role
   FROM jsonb_array_elements(v_members) m
 ), ids AS (
   SELECT user_id AS member_id,user_id AS raw_id FROM members
   UNION SELECT m.user_id,l.alias_user_id FROM members m JOIN public.user_account_links l ON l.primary_user_id=m.user_id
 ), counts AS (
   -- Mesmo responsável/tipos da agregação existente. Uma varredura para toda a equipe.
   SELECT i.member_id,
     count(*) FILTER(WHERE t.task_type IN('visita','technical_visit'))::integer AS visits,
     count(*) FILTER(WHERE t.task_type IN('ligacao','prospection'))::integer AS calls
   FROM ids i JOIN public.tasks t ON t.created_by=i.raw_id
   WHERE t.start_date>=v_start AND t.start_date<=v_end
     AND t.task_type IN('visita','technical_visit','ligacao','prospection')
   GROUP BY i.member_id
 ), enriched AS MATERIALIZED (
   SELECT m.user_id,m.role,private.my_day_operational_function(m.user_id) AS operational_function,
     COALESCE(c.visits,0) AS visits,COALESCE(c.calls,0) AS calls
   FROM members m LEFT JOIN counts c ON c.member_id=m.user_id
 )
 SELECT COALESCE(jsonb_agg(jsonb_build_object('user_id',user_id,
   'visits',jsonb_build_object('realized',visits,'goal',private.my_day_commercial_period_goal(operational_function,role,'visita',v_start,v_end)),
   'calls',jsonb_build_object('realized',calls,'goal',private.my_day_commercial_period_goal(operational_function,role,'ligacao',v_start,v_end))) ORDER BY user_id),'[]'::jsonb)
 INTO v_rows FROM enriched;
 RETURN v_base || jsonb_build_object('commercial_rows',v_rows,'commercial_window',jsonb_build_object('start',v_start,'end',v_end,
   'elapsed_weekdays',(SELECT count(*) FROM generate_series(v_start::timestamp,v_end::timestamp,interval '1 day') d WHERE extract(isodow FROM d)<=5)));
END;
$$;
REVOKE ALL ON FUNCTION private.get_my_day_commercial_panel(text,boolean) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION private.get_my_day_commercial_panel(text,boolean) TO authenticated,service_role;
CREATE OR REPLACE FUNCTION public.get_my_day_commercial_panel(p_period text DEFAULT 'current_week',p_team boolean DEFAULT false)
RETURNS jsonb LANGUAGE sql STABLE SECURITY INVOKER SET search_path=public,pg_temp AS $$ SELECT private.get_my_day_commercial_panel(p_period,p_team); $$;
REVOKE ALL ON FUNCTION public.get_my_day_commercial_panel(text,boolean) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.get_my_day_commercial_panel(text,boolean) TO authenticated,service_role;
