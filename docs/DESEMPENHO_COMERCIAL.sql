-- Preparado, NÃO executado. Critério de status aguarda decisão do usuário.
-- Sem alterações em metas, registros, permissões existentes ou treinamentos.
CREATE OR REPLACE FUNCTION private.my_day_commercial_period_goal(p_function text,p_role text,p_activity public.goal_activity_type,p_start date,p_end date,p_period text)
RETURNS numeric LANGUAGE sql STABLE SET search_path=public,pg_temp AS $$
 SELECT CASE WHEN NOT g.applicable OR g.target_value IS NULL THEN NULL
   WHEN g.period_type='weekly' AND p_period<>'current_month' THEN g.target_value
   WHEN g.period_type='weekly' THEN g.target_value*(
     SELECT COALESCE(sum(part.days::numeric/full_week.days),0)
     FROM (SELECT DISTINCT date_trunc('week',d)::date AS week_start FROM generate_series(p_start::timestamp,p_end::timestamp,interval '1 day') d
       WHERE NOT (g.weekdays_only OR p_function='consultor') OR extract(isodow FROM d)<=5) w
     CROSS JOIN LATERAL (SELECT count(*) AS days FROM generate_series(w.week_start::timestamp,(w.week_start+6)::timestamp,interval '1 day') d
       WHERE NOT (g.weekdays_only OR p_function='consultor') OR extract(isodow FROM d)<=5) full_week
     CROSS JOIN LATERAL (SELECT count(*) AS days FROM generate_series(GREATEST(w.week_start,p_start)::timestamp,
       LEAST(w.week_start+6,(date_trunc('month',p_start)+interval '1 month - 1 day')::date)::timestamp,interval '1 day') d
       WHERE NOT (g.weekdays_only OR p_function='consultor') OR extract(isodow FROM d)<=5) part)
   ELSE g.target_value*(SELECT count(*) FROM generate_series(p_start::timestamp,p_end::timestamp,interval '1 day') d
     WHERE NOT g.weekdays_only OR extract(isodow FROM d)<=5) END
 FROM private.my_day_activity_goal(p_function,p_activity,p_role) g;
$$;
REVOKE ALL ON FUNCTION private.my_day_commercial_period_goal(text,text,public.goal_activity_type,date,date,text) FROM PUBLIC,anon,authenticated;

CREATE OR REPLACE FUNCTION private.get_my_day_commercial_panel(p_period text DEFAULT 'current_week',p_team boolean DEFAULT false)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=public,pg_temp AS $$
DECLARE
 v_today date:=(now() AT TIME ZONE 'America/Sao_Paulo')::date;
 v_week date:=date_trunc('week',v_today)::date;
 v_base jsonb; v_members jsonb; v_periods jsonb;
BEGIN
 PERFORM private.assert_active_approved_caller();
 IF p_period IS NULL OR p_period NOT IN ('current_week','previous_week','current_month') OR p_team IS NULL THEN
   RAISE EXCEPTION 'Período inválido' USING ERRCODE='22023';
 END IF;
 IF p_team THEN
   -- Reutiliza exatamente o resumo autorizado, sem novas consultas de treinamento.
   v_base:=private.get_my_day_team_summary(NULL,NULL,NULL);
   v_members:=v_base->'rows';
 ELSE
   v_base:=public.get_my_day_summary();
   v_members:=jsonb_build_array(jsonb_build_object('user_id',v_base->'user'->>'user_id','role',v_base->'user'->>'role'));
 END IF;
 WITH periods AS MATERIALIZED (
   SELECT period,start_date,end_date FROM (VALUES
     ('current_week',v_week,v_today),('previous_week',v_week-7,v_week-1),('current_month',date_trunc('month',v_today)::date,v_today)) p(period,start_date,end_date)
 ), members AS MATERIALIZED (
   SELECT DISTINCT (m->>'user_id')::uuid AS user_id,m->>'role' AS role FROM jsonb_array_elements(v_members) m
 ), ids AS (
   SELECT user_id AS member_id,user_id AS raw_id FROM members
   UNION SELECT m.user_id,l.alias_user_id FROM members m JOIN public.user_account_links l ON l.primary_user_id=m.user_id
 ), activity AS MATERIALIZED (
   -- Uma varredura para todos os colaboradores e períodos. IDs vinculados únicos.
   SELECT i.member_id,t.id,t.start_date,t.task_type FROM ids i JOIN public.tasks t ON t.created_by=i.raw_id
   WHERE t.start_date>=LEAST(v_week-7,date_trunc('month',v_today)::date) AND t.start_date<=v_today
     AND t.task_type IN('visita','technical_visit','ligacao','prospection')
   -- DECISÃO PENDENTE: o Meu Dia atual conta todos os status.
 ), counts AS (
   SELECT a.member_id,p.period,
     count(*) FILTER(WHERE a.task_type IN('visita','technical_visit')) AS visits,
     count(*) FILTER(WHERE a.task_type IN('ligacao','prospection')) AS calls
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
$$;
REVOKE ALL ON FUNCTION private.get_my_day_commercial_panel(text,boolean) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION private.get_my_day_commercial_panel(text,boolean) TO authenticated,service_role;
CREATE OR REPLACE FUNCTION public.get_my_day_commercial_panel(p_period text DEFAULT 'current_week',p_team boolean DEFAULT false)
RETURNS jsonb LANGUAGE sql STABLE SECURITY INVOKER SET search_path=public,pg_temp AS $$ SELECT private.get_my_day_commercial_panel(p_period,p_team); $$;
REVOKE ALL ON FUNCTION public.get_my_day_commercial_panel(text,boolean) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.get_my_day_commercial_panel(text,boolean) TO authenticated,service_role;
