-- Regra única de "realizada" do Meu Dia (hoje: somente concluídas). Mudar a regra = mudar só esta função.
CREATE OR REPLACE FUNCTION private.my_day_realized_statuses()
 RETURNS public.followup_status[] LANGUAGE sql IMMUTABLE SET search_path TO 'public', 'pg_temp'
AS $$ SELECT ARRAY['concluido']::public.followup_status[] $$;
REVOKE ALL ON FUNCTION private.my_day_realized_statuses() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION private.my_day_realized_statuses() TO authenticated, service_role;

CREATE OR REPLACE FUNCTION private.my_day_realized_count(p_raw_ids uuid[], p_activity followup_activity_type, p_start date, p_end date)
 RETURNS integer LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public', 'pg_temp'
AS $function$
  SELECT count(DISTINCT COALESCE(f.task_id, f.id))::int
  FROM public.task_followups f
  WHERE f.responsible_user_id = ANY(p_raw_ids)
    AND f.activity_type = p_activity
    AND f.followup_status = ANY(private.my_day_realized_statuses())
    AND f.activity_date::date >= p_start
    AND f.activity_date::date <= p_end
$function$;

DROP FUNCTION private.get_my_day_team_summary(uuid,text,uuid);
CREATE OR REPLACE FUNCTION private.get_my_day_team_summary(p_filial_id uuid DEFAULT NULL::uuid, p_role text DEFAULT NULL::text, p_user_id uuid DEFAULT NULL::uuid, p_filial_ids uuid[] DEFAULT NULL::uuid[])
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE
  s record; v_today date:=(now() AT TIME ZONE 'America/Sao_Paulo')::date; v_week_start date; v_week_end date; v_is_weekend boolean;
  v_month_start date; v_month_end date; v_win_start date; v_win_end date; v_elapsed_wd integer; v_elapsed_all integer; v_total_wd integer; v_total_all integer;
  v_filial uuid:=p_filial_id; v_filiais uuid[]; v_role text:=NULLIF(btrim(COALESCE(p_role,'')),''); v_rows jsonb; v_kpi jsonb;
BEGIN
  PERFORM private.assert_active_approved_caller();
  SELECT user_id, role, filial_id, scope INTO s FROM public.my_day_scope() LIMIT 1;
  IF s.scope='self' THEN RAISE EXCEPTION 'Acesso negado: sem permissão para visão de equipe' USING ERRCODE='42501'; END IF;
  IF s.scope='global' THEN v_filiais:=CASE WHEN p_filial_id IS NULL THEN NULL ELSE ARRAY[p_filial_id] END;
  ELSE v_filiais:=CASE WHEN p_filial_id IS NULL THEN public.get_user_filial_ids_internal(s.user_id) ELSE public.effective_filial_ids(p_filial_id) END; END IF;
  -- Seleção de filiais da tela: sempre a interseção com o escopo autorizado (nunca amplia).
  IF p_filial_ids IS NOT NULL THEN
    v_filiais:=ARRAY(SELECT DISTINCT x FROM unnest(p_filial_ids) x WHERE x IS NOT NULL AND (v_filiais IS NULL OR x=ANY(v_filiais)));
  END IF;
  v_week_start:=(v_today-(EXTRACT(ISODOW FROM v_today)::int-1))::date; v_week_end:=(v_week_start+6)::date; v_is_weekend:=EXTRACT(ISODOW FROM v_today)::int>=6;
  v_month_start:=date_trunc('month',v_today)::date; v_month_end:=(v_month_start+interval '1 month - 1 day')::date; v_win_start:=GREATEST(v_week_start,v_month_start); v_win_end:=LEAST(v_week_end,v_month_end);
  SELECT count(*) FILTER(WHERE EXTRACT(ISODOW FROM d)::int<=5)::int,count(*)::int INTO v_elapsed_wd,v_elapsed_all FROM generate_series(v_win_start::timestamp,v_today::timestamp,interval '1 day') d;
  SELECT count(*) FILTER(WHERE EXTRACT(ISODOW FROM d)::int<=5)::int,count(*)::int INTO v_total_wd,v_total_all FROM generate_series(v_win_start::timestamp,v_win_end::timestamp,interval '1 day') d;
  WITH membros AS (
    SELECT p.user_id,p.name,p.filial_id,fi.nome AS filial_nome,private.my_day_operational_function(p.user_id) AS operational_role,public.my_day_role_of(p.user_id) AS role FROM public.profiles p LEFT JOIN public.filiais fi ON fi.id=p.filial_id
    WHERE p.approval_status='approved' AND p.employment_status='active' AND (p_user_id IS NULL OR p.user_id=p_user_id) AND p.user_id<>s.user_id
      AND (v_filiais IS NULL OR p.filial_id=ANY(v_filiais) OR EXISTS(SELECT 1 FROM public.user_filiais uf JOIN public.filiais tf ON tf.id=uf.filial_id
            WHERE uf.user_id=p.user_id AND uf.active AND uf.filial_id=ANY(v_filiais)))
      AND NOT EXISTS(SELECT 1 FROM public.user_account_links l WHERE l.alias_user_id=p.user_id)
      AND (public.my_day_role_of(p.user_id) IN('supervisor','sales_consultant','consultant','technical_consultant','rac','cpa','csa')
           OR private.my_day_operational_function(p.user_id) IN('televendas','rac','csa','cpa','consultor'))
  ), filtrados AS (SELECT user_id, name, filial_id, filial_nome, operational_role, role FROM membros WHERE v_role IS NULL OR operational_role=lower(v_role)), metas AS (
    SELECT f.*,NOT COALESCE(gv.applicable,true) AS visitas_nao_se_aplica,gv.target_value AS meta_visitas,gv.period_type AS visitas_period,gv.weekdays_only AS visitas_weekdays_only,gl.target_value AS meta_ligacoes,gl.period_type AS ligacoes_period,gl.weekdays_only AS ligacoes_weekdays_only
    FROM filtrados f LEFT JOIN LATERAL private.my_day_activity_goal(f.operational_role,'visita',f.role) gv ON true LEFT JOIN LATERAL private.my_day_activity_goal(f.operational_role,'ligacao',f.role) gl ON true
  ), ids AS (
    SELECT f.user_id AS member_id, f.user_id AS raw_id FROM filtrados f
    UNION SELECT f.user_id, l.alias_user_id FROM filtrados f JOIN public.user_account_links l ON l.primary_user_id=f.user_id
  ), ac AS (
    SELECT i.member_id,
      count(DISTINCT COALESCE(f.task_id,f.id)) FILTER(WHERE f.activity_type='visita' AND f.activity_date::date>=v_week_start AND f.activity_date::date<=v_today)::int AS vis_week,
      count(DISTINCT COALESCE(f.task_id,f.id)) FILTER(WHERE f.activity_type='visita' AND f.activity_date::date=v_today)::int AS vis_today,
      count(DISTINCT COALESCE(f.task_id,f.id)) FILTER(WHERE f.activity_type='visita' AND f.activity_date::date>=v_win_start AND f.activity_date::date<=v_today)::int AS vis_win,
      count(DISTINCT COALESCE(f.task_id,f.id)) FILTER(WHERE f.activity_type='ligacao' AND f.activity_date::date=v_today)::int AS lig_today,
      count(DISTINCT COALESCE(f.task_id,f.id)) FILTER(WHERE f.activity_type='ligacao' AND f.activity_date::date>=v_win_start AND f.activity_date::date<=v_today)::int AS lig_win
    FROM ids i JOIN public.task_followups f ON f.responsible_user_id=i.raw_id
    WHERE f.activity_type IN('visita','ligacao') AND f.followup_status=ANY(private.my_day_realized_statuses())
      AND (v_filiais IS NULL OR f.filial_id=ANY(v_filiais))
      AND f.activity_date::date>=LEAST(v_week_start,v_win_start) AND f.activity_date::date<=v_today
    GROUP BY i.member_id
  ), tc AS (
    SELECT i.member_id,
      count(*) FILTER(WHERE COALESCE(t.status,'pending') IN('closed','completed') AND t.task_type IN('visita','technical_visit') AND t.start_date>=v_week_start AND t.start_date<=v_today)::int AS vis_week,
      count(*) FILTER(WHERE COALESCE(t.status,'pending') IN('closed','completed') AND t.task_type IN('visita','technical_visit') AND t.start_date=v_today)::int AS vis_today,
      count(*) FILTER(WHERE COALESCE(t.status,'pending') IN('closed','completed') AND t.task_type IN('visita','technical_visit') AND t.start_date>=v_win_start AND t.start_date<=v_today)::int AS vis_win,
      count(*) FILTER(WHERE COALESCE(t.status,'pending') IN('closed','completed') AND t.task_type IN('ligacao','prospection') AND t.start_date=v_today)::int AS lig_today,
      count(*) FILTER(WHERE COALESCE(t.status,'pending') IN('closed','completed') AND t.task_type IN('ligacao','prospection') AND t.start_date>=v_win_start AND t.start_date<=v_today)::int AS lig_win,
      count(*) FILTER(WHERE t.next_action_date IS NOT NULL AND COALESCE(t.status,'pending') NOT IN('closed','completed') AND t.next_action_date<v_today)::int AS acoes_atr,
      count(*) FILTER(WHERE t.next_action_date IS NOT NULL AND COALESCE(t.status,'pending') NOT IN('closed','completed') AND t.next_action_date=v_today)::int AS acoes_hj
    FROM ids i JOIN public.tasks t ON t.created_by=i.raw_id
    WHERE ((t.start_date>=LEAST(v_week_start,v_win_start) AND t.start_date<=v_today)
       OR (t.next_action_date IS NOT NULL AND t.next_action_date<=v_today AND COALESCE(t.status,'pending') NOT IN('closed','completed'))
    ) AND (v_filiais IS NULL OR lower(trim(t.filial)) IN (SELECT lower(trim(fx.nome)) FROM public.filiais fx WHERE fx.id=ANY(v_filiais)))
    GROUP BY i.member_id
  ), vc AS (
    SELECT i.member_id, count(*)::int AS vis_atr FROM ids i JOIN public.visit_schedules vs ON vs.seller_id=i.raw_id
    WHERE vs.status='planejado' AND vs.planned_date<v_today AND (v_filiais IS NULL OR vs.filial_id=ANY(v_filiais)) GROUP BY i.member_id
  ), fc AS (
    SELECT i.member_id,
      count(*) FILTER(WHERE f2.next_return_date<v_today)::int AS ret_atr,
      count(*) FILTER(WHERE f2.next_return_date=v_today)::int AS ret_hj
    FROM ids i JOIN public.task_followups f2 ON f2.responsible_user_id=i.raw_id
    WHERE f2.followup_status='pendente' AND f2.next_return_date IS NOT NULL AND f2.next_return_date<=v_today AND (v_filiais IS NULL OR f2.filial_id=ANY(v_filiais)) GROUP BY i.member_id
  ), agg AS (
    SELECT m.*,
      CASE WHEN m.meta_visitas IS NULL THEN NULL WHEN (m.visitas_period='daily' OR m.operational_role<>'consultor') AND m.visitas_weekdays_only AND v_is_weekend THEN 0 ELSE m.meta_visitas END AS meta_visitas_hoje_base,
      CASE WHEN m.meta_ligacoes IS NULL THEN NULL WHEN m.ligacoes_weekdays_only AND v_is_weekend THEN 0 ELSE m.meta_ligacoes END AS meta_ligacoes_hoje_base,
      CASE WHEN m.meta_visitas IS NULL OR m.visitas_period<>'daily' THEN NULL WHEN (m.visitas_period='daily' OR m.operational_role<>'consultor') AND m.visitas_weekdays_only AND v_is_weekend THEN 0 ELSE m.meta_visitas END AS meta_visitas_hoje,
      CASE WHEN m.meta_ligacoes IS NULL OR m.ligacoes_period<>'daily' THEN NULL WHEN m.ligacoes_weekdays_only AND v_is_weekend THEN 0 ELSE m.meta_ligacoes END AS meta_ligacoes_hoje,
      CASE WHEN m.meta_visitas IS NULL THEN NULL WHEN m.visitas_period='weekly' AND m.operational_role='consultor' THEN m.meta_visitas WHEN m.visitas_period='weekly' THEN CASE WHEN COALESCE(CASE WHEN m.visitas_weekdays_only THEN v_total_wd ELSE v_total_all END,0)=0 THEN 0 ELSE CEIL(m.meta_visitas::numeric*(CASE WHEN m.visitas_weekdays_only THEN v_elapsed_wd ELSE v_elapsed_all END)/(CASE WHEN m.visitas_weekdays_only THEN v_total_wd ELSE v_total_all END))::int END ELSE m.meta_visitas*(CASE WHEN m.visitas_weekdays_only THEN v_elapsed_wd ELSE v_elapsed_all END) END AS meta_visitas_semana,
      CASE WHEN m.meta_ligacoes IS NULL THEN NULL WHEN m.ligacoes_period='weekly' THEN CASE WHEN COALESCE(CASE WHEN m.ligacoes_weekdays_only THEN v_total_wd ELSE v_total_all END,0)=0 THEN 0 ELSE CEIL(m.meta_ligacoes::numeric*(CASE WHEN m.ligacoes_weekdays_only THEN v_elapsed_wd ELSE v_elapsed_all END)/(CASE WHEN m.ligacoes_weekdays_only THEN v_total_wd ELSE v_total_all END))::int END ELSE m.meta_ligacoes*(CASE WHEN m.ligacoes_weekdays_only THEN v_elapsed_wd ELSE v_elapsed_all END) END AS meta_ligacoes_semana,
      CASE WHEN m.meta_visitas IS NULL THEN NULL WHEN m.visitas_period='weekly' THEN m.meta_visitas ELSE m.meta_visitas*(CASE WHEN m.visitas_weekdays_only THEN v_total_wd ELSE v_total_all END) END AS meta_visitas_semana_total,
      CASE WHEN m.visitas_period='weekly' THEN COALESCE(ac.vis_week,0) ELSE COALESCE(ac.vis_today,0) END AS visitas_realizado,
      COALESCE(ac.lig_today,0) AS ligacoes_realizado,
      COALESCE(ac.vis_today,0) AS visitas_hoje,
      COALESCE(ac.lig_today,0) AS ligacoes_hoje,
      CASE WHEN m.visitas_period='weekly' AND m.operational_role='consultor' THEN COALESCE(ac.vis_week,0) ELSE COALESCE(ac.vis_win,0) END AS visitas_semana,
      COALESCE(ac.lig_win,0) AS ligacoes_semana,
      COALESCE(vc.vis_atr,0) AS visitas_atrasadas,
      COALESCE(fc.ret_atr,0) AS retornos_atrasados,
      COALESCE(fc.ret_hj,0) AS retornos_hoje,
      COALESCE(tc.acoes_atr,0) AS acoes_atrasadas,
      COALESCE(tc.acoes_hj,0) AS acoes_hoje
    FROM metas m LEFT JOIN tc ON tc.member_id=m.user_id LEFT JOIN ac ON ac.member_id=m.user_id LEFT JOIN vc ON vc.member_id=m.user_id LEFT JOIN fc ON fc.member_id=m.user_id
  ), enriched AS MATERIALIZED (
    SELECT a.*, private.my_day_training_progress(a.user_id) AS training FROM agg a
  ), final AS (
    SELECT e.*, COALESCE((e.training->>'overdue_count')::int,0) AS treinamentos_atrasados,
      COALESCE((e.training->>'pending_count')::int,0) AS treinamentos_obrigatorios_pendentes
    FROM enriched e
  )
  SELECT COALESCE(jsonb_agg(jsonb_build_object(
    'user_id',user_id,'name',name,'role',role,'operational_role',operational_role,'filial_id',filial_id,'filial_nome',filial_nome,'visitas_realizado',visitas_realizado,'visitas_nao_se_aplica',visitas_nao_se_aplica,'visitas_meta',meta_visitas_hoje_base,'ligacoes_realizado',ligacoes_realizado,'ligacoes_meta',meta_ligacoes_hoje_base,
    'visitas_hoje',visitas_hoje,'visitas_meta_hoje',meta_visitas_hoje,'ligacoes_hoje',ligacoes_hoje,'ligacoes_meta_hoje',meta_ligacoes_hoje,'visitas_semana',visitas_semana,'visitas_meta_semana',meta_visitas_semana,'visitas_meta_semana_total',meta_visitas_semana_total,'ligacoes_semana',ligacoes_semana,'ligacoes_meta_semana',meta_ligacoes_semana,
    'visitas_pendencia_semana',CASE WHEN meta_visitas_semana IS NULL THEN NULL ELSE GREATEST(meta_visitas_semana-visitas_semana,0) END,'ligacoes_pendencia_semana',CASE WHEN meta_ligacoes_semana IS NULL THEN NULL ELSE GREATEST(meta_ligacoes_semana-ligacoes_semana,0) END,
    'visitas_atrasadas',visitas_atrasadas,'retornos_atrasados',retornos_atrasados,'retornos_hoje',retornos_hoje,
    'treinamentos_pendentes',treinamentos_atrasados,'treinamentos_atrasados',treinamentos_atrasados,'treinamentos_obrigatorios_pendentes',treinamentos_obrigatorios_pendentes,
    'acoes_atrasadas',acoes_atrasadas,'acoes_hoje',acoes_hoje,'training_progress',training,
    'total_pendencias',visitas_atrasadas+retornos_atrasados+treinamentos_atrasados+acoes_atrasadas,'meta_atingida',CASE WHEN meta_visitas_hoje_base IS NULL AND meta_ligacoes_hoje_base IS NULL THEN NULL ELSE COALESCE(visitas_realizado>=meta_visitas_hoje_base,true) AND COALESCE(ligacoes_realizado>=meta_ligacoes_hoje_base,true) END
  ) ORDER BY name),'[]'::jsonb),jsonb_build_object('colaboradores',count(*),'com_pendencias',count(*) FILTER(WHERE visitas_atrasadas+retornos_atrasados+treinamentos_atrasados+acoes_atrasadas>0),'meta_nao_atingida',count(*) FILTER(WHERE(meta_visitas_hoje_base IS NOT NULL AND visitas_realizado<meta_visitas_hoje_base)OR(meta_ligacoes_hoje_base IS NOT NULL AND ligacoes_realizado<meta_ligacoes_hoje_base)),'visitas_atrasadas',COALESCE(sum(visitas_atrasadas),0),'retornos_atrasados',COALESCE(sum(retornos_atrasados),0),'treinamentos_pendentes',COALESCE(sum(treinamentos_atrasados),0),'treinamentos_atrasados',COALESCE(sum(treinamentos_atrasados),0),'treinamentos_obrigatorios_pendentes',COALESCE(sum(treinamentos_obrigatorios_pendentes),0),'acoes_atrasadas',COALESCE(sum(acoes_atrasadas),0),'visitas_pendencia_semana',COALESCE(sum(GREATEST(COALESCE(meta_visitas_semana,0)-visitas_semana,0)),0),'ligacoes_pendencia_semana',COALESCE(sum(GREATEST(COALESCE(meta_ligacoes_semana,0)-ligacoes_semana,0)),0)) INTO v_rows,v_kpi FROM final;
  RETURN jsonb_build_object('scope',s.scope,'viewer',jsonb_build_object('user_id',s.user_id,'role',s.role,'filial_id',s.filial_id),'today',v_today,'week_start',v_week_start,'week_end',v_week_end,'is_weekend',v_is_weekend,'week_window',jsonb_build_object('start',v_win_start,'end',v_win_end,'elapsed_days',v_elapsed_all,'elapsed_weekdays',v_elapsed_wd,'total_days',v_total_all,'total_weekdays',v_total_wd),'filters',jsonb_build_object('filial_id',v_filial,'filial_ids',to_jsonb(v_filiais),'role',v_role,'user_id',p_user_id),'kpis',v_kpi,'rows',v_rows);
END;
$function$;
REVOKE ALL ON FUNCTION private.get_my_day_team_summary(uuid,text,uuid,uuid[]) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION private.get_my_day_team_summary(uuid,text,uuid,uuid[]) TO authenticated, service_role;

DROP FUNCTION public.get_my_day_commercial_panel(text,boolean);
DROP FUNCTION private.get_my_day_commercial_panel(text,boolean);
CREATE OR REPLACE FUNCTION private.get_my_day_commercial_panel(p_period text DEFAULT 'current_week'::text, p_team boolean DEFAULT false, p_filial_ids uuid[] DEFAULT NULL::uuid[])
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE
 v_today date:=(now() AT TIME ZONE 'America/Sao_Paulo')::date;
 v_week date:=date_trunc('week',v_today)::date;
 v_base jsonb; v_members jsonb; v_periods jsonb; v_scope uuid[];
BEGIN
 PERFORM private.assert_active_approved_caller();
 IF p_period IS NULL OR p_period NOT IN ('current_week','previous_week','current_month') OR p_team IS NULL THEN
   RAISE EXCEPTION 'Período inválido' USING ERRCODE='22023';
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
   SELECT i.member_id,COALESCE(f.task_id,f.id) AS id,f.activity_date::date AS start_date,f.activity_type::text AS task_type
   FROM ids i JOIN public.task_followups f ON f.responsible_user_id=i.raw_id
   WHERE f.activity_date::date>=LEAST(v_week-7,date_trunc('month',v_today)::date) AND f.activity_date::date<=v_today
     AND f.activity_type IN('visita','ligacao') AND f.followup_status=ANY(private.my_day_realized_statuses())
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

REVOKE ALL ON FUNCTION private.get_my_day_commercial_panel(text,boolean,uuid[]) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION private.get_my_day_commercial_panel(text,boolean,uuid[]) TO authenticated, service_role;

CREATE OR REPLACE FUNCTION public.get_my_day_commercial_panel(p_period text DEFAULT 'current_week'::text, p_team boolean DEFAULT false, p_filial_ids uuid[] DEFAULT NULL::uuid[])
 RETURNS jsonb LANGUAGE sql STABLE SET search_path TO 'public', 'pg_temp'
AS $function$ SELECT private.get_my_day_commercial_panel(p_period,p_team,p_filial_ids); $function$;
REVOKE ALL ON FUNCTION public.get_my_day_commercial_panel(text,boolean,uuid[]) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_my_day_commercial_panel(text,boolean,uuid[]) TO authenticated, service_role;