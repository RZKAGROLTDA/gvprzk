CREATE TABLE public.notification_settings (
  id smallint PRIMARY KEY DEFAULT 1 CHECK (id = 1),
  email_enabled boolean NOT NULL DEFAULT false,
  internal_enabled boolean NOT NULL DEFAULT false,
  timezone text NOT NULL DEFAULT 'America/Sao_Paulo',
  schedules jsonb NOT NULL DEFAULT '{"weekly_plan":{"enabled":true,"dow":1,"time":"07:00"},"followup_alert":{"enabled":true,"dow":3,"time":"12:00"},"weekly_summary":{"enabled":true,"dow":5,"time":"17:00"}}'::jsonb,
  recipients jsonb NOT NULL DEFAULT '{"divisionals":[],"divisional_filial_ids":[],"filial_ids":[],"functions":[],"user_ids":[],"admin_consolidated":true}'::jsonb,
  criteria jsonb NOT NULL DEFAULT '{"mode":"both","performance_below":70,"pending_min":1}'::jsonb,
  sender_email text,
  updated_at timestamptz NOT NULL DEFAULT now(),
  updated_by uuid
);
GRANT ALL ON public.notification_settings TO service_role;
ALTER TABLE public.notification_settings ENABLE ROW LEVEL SECURITY;
INSERT INTO public.notification_settings (id) VALUES (1);

CREATE TABLE public.notifications (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL,
  kind text NOT NULL,
  scope text NOT NULL DEFAULT 'individual',
  title text NOT NULL,
  link text NOT NULL DEFAULT '/meu-dia',
  payload jsonb NOT NULL,
  dedupe_key text NOT NULL,
  is_test boolean NOT NULL DEFAULT false,
  read_at timestamptz,
  emailed_at timestamptz,
  email_status text,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (user_id, dedupe_key)
);
CREATE INDEX notifications_user_created_idx ON public.notifications (user_id, created_at DESC);
GRANT ALL ON public.notifications TO service_role;
ALTER TABLE public.notifications ENABLE ROW LEVEL SECURITY;

CREATE TABLE public.notification_dispatch_log (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  notification_id uuid,
  kind text NOT NULL,
  channel text NOT NULL,
  user_id uuid,
  email text,
  status text NOT NULL,
  error text,
  is_test boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX notification_dispatch_once ON public.notification_dispatch_log (channel, notification_id) WHERE status = 'sent';
CREATE INDEX notification_dispatch_created_idx ON public.notification_dispatch_log (created_at DESC);
GRANT ALL ON public.notification_dispatch_log TO service_role;
ALTER TABLE public.notification_dispatch_log ENABLE ROW LEVEL SECURITY;

CREATE OR REPLACE FUNCTION private.assert_active_admin() RETURNS void
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public, pg_temp AS $$
BEGIN
  PERFORM private.assert_active_approved_caller();
  IF NOT public.has_role(auth.uid(), 'admin') THEN RAISE EXCEPTION 'Acesso negado' USING ERRCODE = '42501'; END IF;
END $$;

-- Clientes distintos de vários recortes, com a mesma chave e escopo de get_funnel_metrics_v2.
CREATE OR REPLACE FUNCTION public.get_report_unique_clients(p_start_date date, p_end_date date, p_filial_ids uuid[] DEFAULT NULL, p_user_ids uuid[] DEFAULT NULL)
RETURNS integer LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_global boolean; v_sup boolean; v_allowed uuid[]; v_n integer;
BEGIN
  PERFORM private.assert_active_approved_caller();
  IF p_start_date IS NULL OR p_end_date IS NULL OR p_end_date < p_start_date THEN RAISE EXCEPTION 'Período inválido'; END IF;
  IF p_filial_ids IS NOT NULL AND array_position(p_filial_ids, NULL) IS NOT NULL THEN RAISE EXCEPTION 'Filial inválida'; END IF;
  IF p_user_ids IS NOT NULL AND array_position(p_user_ids, NULL) IS NOT NULL THEN RAISE EXCEPTION 'Colaborador inválido'; END IF;
  v_global := public.has_role(v_uid, 'admin') OR public.has_role(v_uid, 'manager');
  v_sup := public.has_role(v_uid, 'supervisor');
  IF NOT v_global THEN
    v_allowed := COALESCE(public.get_user_filial_ids_internal(v_uid), '{}');
    IF p_filial_ids IS NOT NULL AND EXISTS (SELECT 1 FROM unnest(p_filial_ids) f WHERE NOT f = ANY(v_allowed)) THEN
      RAISE EXCEPTION 'Acesso negado: filial não autorizada' USING ERRCODE = '42501';
    END IF;
  END IF;
  SELECT COUNT(DISTINCT k) INTO v_n FROM (
    SELECT COALESCE(NULLIF(tf.client_code, ''), LOWER(TRIM(tf.client_name))) AS k
    FROM public.task_followups tf
    WHERE tf.activity_date::date BETWEEN p_start_date AND p_end_date
      AND (p_filial_ids IS NULL OR tf.filial_id = ANY(p_filial_ids))
      AND (p_user_ids IS NULL OR tf.responsible_user_id = ANY(p_user_ids))
      AND (v_global OR tf.responsible_user_id = v_uid OR (v_sup AND tf.filial_id = ANY(v_allowed)))
  ) s WHERE k IS NOT NULL AND k <> '';
  RETURN v_n;
END $$;

-- Destinatário confere com filtros (filial principal OU vínculo ativo; função operacional do CRM).
CREATE OR REPLACE FUNCTION private.notification_recipient_matches(p_user uuid, r jsonb) RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public, pg_temp AS $$
  WITH f AS (
    SELECT p.filial_id AS id FROM public.profiles p WHERE p.user_id = p_user AND p.filial_id IS NOT NULL
    UNION SELECT uf.filial_id FROM public.user_filiais uf WHERE uf.user_id = p_user AND uf.active
  ), sel AS (
    SELECT (x)::uuid AS id FROM jsonb_array_elements_text(COALESCE(r->'filial_ids','[]') || COALESCE(r->'divisional_filial_ids','[]')) x
  )
  SELECT (jsonb_array_length(COALESCE(r->'user_ids','[]')) = 0 OR (r->'user_ids') ? p_user::text)
     AND (NOT EXISTS (SELECT 1 FROM sel) OR EXISTS (SELECT 1 FROM f JOIN sel USING (id)))
     AND (jsonb_array_length(COALESCE(r->'functions','[]')) = 0 OR (r->'functions') ? private.my_day_operational_function(p_user));
$$;

-- Conteúdo: as mesmas RPCs do Meu Dia/CRM, executadas como o próprio destinatário (permissões dele).
CREATE OR REPLACE FUNCTION private.notification_payload(p_user uuid, p_kind text) RETURNS jsonb
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE
  prev_claims text := current_setting('request.jwt.claims', true);
  prev_sub text := current_setting('request.jwt.claim.sub', true);
  v_team boolean; v_global boolean; v_panel jsonb; v_training jsonb; v_funnel jsonb := '[]'; v_unique integer;
  v_period text := CASE p_kind WHEN 'weekly_plan' THEN 'previous_week' ELSE 'current_week' END;
  v_start date; v_end date; v_name text; v_filial text; v_f uuid; v_filiais uuid[];
BEGIN
  IF p_user IS NULL OR p_kind NOT IN ('weekly_plan','followup_alert','weekly_summary') THEN RAISE EXCEPTION 'Parâmetros inválidos'; END IF;
  SELECT p.name, fi.nome INTO v_name, v_filial FROM public.profiles p LEFT JOIN public.filiais fi ON fi.id = p.filial_id
   WHERE p.user_id = p_user AND p.approval_status = 'approved' AND p.employment_status = 'active';
  IF NOT FOUND THEN RETURN NULL; END IF;
  PERFORM set_config('request.jwt.claims', jsonb_build_object('sub', p_user, 'role', 'authenticated')::text, true);
  PERFORM set_config('request.jwt.claim.sub', p_user::text, true);
  BEGIN
    v_global := public.has_role(p_user, 'admin') OR public.has_role(p_user, 'manager');
    v_team := v_global OR public.has_role(p_user, 'supervisor');
    v_panel := public.get_my_day_commercial_panel(v_period, v_team);
    v_start := (v_panel #>> ARRAY['commercial_periods', v_period, 'commercial_window', 'start'])::date;
    v_end := (v_panel #>> ARRAY['commercial_periods', v_period, 'commercial_window', 'end'])::date;
    IF NOT v_team THEN
      v_training := public.get_my_day_training_progress(NULL, NULL);
      v_funnel := jsonb_build_array(public.get_funnel_metrics_v2(v_start, v_end, NULL, p_user));
      v_unique := (v_funnel->0->>'unique_clients')::int;
    ELSIF v_global THEN
      v_funnel := jsonb_build_array(public.get_funnel_metrics_v2(v_start, v_end, NULL, NULL));
      v_unique := (v_funnel->0->>'unique_clients')::int;
    ELSE
      v_filiais := public.get_user_filial_ids_internal(p_user);
      FOREACH v_f IN ARRAY COALESCE(v_filiais, '{}') LOOP
        v_funnel := v_funnel || jsonb_build_array(public.get_funnel_metrics_v2(v_start, v_end, v_f, NULL));
      END LOOP;
      v_unique := public.get_report_unique_clients(v_start, v_end, v_filiais, NULL);
    END IF;
  EXCEPTION WHEN OTHERS THEN
    PERFORM set_config('request.jwt.claims', COALESCE(prev_claims, ''), true);
    PERFORM set_config('request.jwt.claim.sub', COALESCE(prev_sub, ''), true);
    RAISE;
  END;
  PERFORM set_config('request.jwt.claims', COALESCE(prev_claims, ''), true);
  PERFORM set_config('request.jwt.claim.sub', COALESCE(prev_sub, ''), true);
  RETURN jsonb_build_object('kind', p_kind, 'scope', CASE WHEN v_team THEN 'team' ELSE 'individual' END,
    'name', v_name, 'filial_nome', v_filial, 'panel', v_panel, 'training', v_training, 'funnel', v_funnel, 'unique_clients', v_unique);
END $$;

-- Alerta de quarta: desempenho (média dos indicadores aplicáveis, limitados a 100%) e/ou pendências.
CREATE OR REPLACE FUNCTION private.notification_needs_attention(p jsonb, c jsonb) RETURNS boolean
LANGUAGE plpgsql IMMUTABLE AS $$
DECLARE
  rows jsonb := p #> '{panel,commercial_periods,current_week,commercial_rows}';
  v_perf numeric; v_pending numeric; v_mode text := COALESCE(c->>'mode', 'both');
  v_low boolean; v_pend boolean;
BEGIN
  SELECT avg(o) INTO v_perf FROM (
    SELECT avg(pc) AS o FROM (
      SELECT r->>'user_id' AS u, least(100, greatest(0, COALESCE((r#>>ARRAY[a,'realized'])::numeric,0) / (r#>>ARRAY[a,'goal'])::numeric * 100)) AS pc
      FROM jsonb_array_elements(COALESCE(rows,'[]')) r, unnest(ARRAY['visits','calls']) a
      WHERE (r#>>ARRAY[a,'goal']) IS NOT NULL AND (r#>>ARRAY[a,'goal'])::numeric > 0
    ) x GROUP BY u) y;
  IF p->>'scope' = 'team' THEN
    SELECT COALESCE(sum(COALESCE((r->>'visitas_pendencia_semana')::numeric,0) + COALESCE((r->>'ligacoes_pendencia_semana')::numeric,0)
      + COALESCE((r->>'retornos_atrasados')::numeric,0) + COALESCE((r->>'acoes_atrasadas')::numeric,0)), 0)
      INTO v_pending FROM jsonb_array_elements(COALESCE(p#>'{panel,rows}','[]')) r;
  ELSE
    v_pending := COALESCE((p#>>'{panel,goals,visitas,pendencia_semana}')::numeric,0) + COALESCE((p#>>'{panel,goals,ligacoes,pendencia_semana}')::numeric,0)
      + COALESCE((p#>>'{panel,returns,overdue_count}')::numeric,0) + COALESCE((p#>>'{panel,open_tasks,overdue_count}')::numeric,0);
  END IF;
  v_low := v_perf IS NOT NULL AND v_perf < COALESCE((c->>'performance_below')::numeric, 70);
  v_pend := v_pending >= COALESCE((c->>'pending_min')::numeric, 1);
  RETURN CASE v_mode WHEN 'performance' THEN v_low WHEN 'pending' THEN v_pend ELSE v_low OR v_pend END;
END $$;

CREATE OR REPLACE FUNCTION private.notifications_run(p_kind text, p_only_user uuid DEFAULT NULL, p_test boolean DEFAULT false)
RETURNS integer LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE
  s public.notification_settings%ROWTYPE; u record; v_p jsonb; v_key text; v_id uuid; n integer := 0;
  v_week date := date_trunc('week', now() AT TIME ZONE 'America/Sao_Paulo')::date;
BEGIN
  IF p_kind NOT IN ('weekly_plan','followup_alert','weekly_summary') THEN RAISE EXCEPTION 'Tipo inválido'; END IF;
  SELECT * INTO s FROM public.notification_settings WHERE id = 1;
  SELECT date_trunc('week', now() AT TIME ZONE s.timezone)::date INTO v_week;
  FOR u IN SELECT p.user_id FROM public.profiles p
    WHERE p.approval_status = 'approved' AND p.employment_status = 'active'
      AND (CASE WHEN p_only_user IS NOT NULL THEN p.user_id = p_only_user ELSE private.notification_recipient_matches(p.user_id, s.recipients)
           AND (COALESCE((s.recipients->>'admin_consolidated')::boolean, true) OR NOT public.has_role(p.user_id, 'admin')) END)
  LOOP
    BEGIN
      v_p := private.notification_payload(u.user_id, p_kind);
      IF v_p IS NULL THEN CONTINUE; END IF;
      IF p_kind = 'followup_alert' AND NOT p_test AND NOT private.notification_needs_attention(v_p, s.criteria) THEN CONTINUE; END IF;
      v_key := p_kind || ':' || v_week || CASE WHEN p_test THEN ':teste:' || extract(epoch FROM clock_timestamp())::bigint ELSE '' END;
      INSERT INTO public.notifications (user_id, kind, scope, title, link, payload, dedupe_key, is_test)
      VALUES (u.user_id, p_kind, v_p->>'scope',
        CASE p_kind WHEN 'weekly_plan' THEN 'Planejamento da semana' WHEN 'followup_alert' THEN 'Alerta de acompanhamento' ELSE 'Resumo semanal' END,
        CASE WHEN v_p->>'scope' = 'team' THEN '/meu-dia?aba=equipe' ELSE '/meu-dia' END, v_p, v_key, p_test)
      ON CONFLICT (user_id, dedupe_key) DO NOTHING RETURNING id INTO v_id;
      IF v_id IS NOT NULL THEN
        n := n + 1;
        INSERT INTO public.notification_dispatch_log (notification_id, kind, channel, user_id, status, is_test) VALUES (v_id, p_kind, 'internal', u.user_id, 'sent', p_test);
      END IF;
    EXCEPTION WHEN OTHERS THEN
      INSERT INTO public.notification_dispatch_log (kind, channel, user_id, status, error, is_test) VALUES (p_kind, 'internal', u.user_id, 'failed', left(SQLERRM, 300), p_test);
    END;
  END LOOP;
  RETURN n;
END $$;

-- Agendamento (preparado, não agendado): roda os tipos cujo dia/hora já chegou no fuso configurado.
CREATE OR REPLACE FUNCTION private.notifications_tick() RETURNS integer
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE s public.notification_settings%ROWTYPE; k text; v_local timestamp; n integer := 0; cfg jsonb;
BEGIN
  SELECT * INTO s FROM public.notification_settings WHERE id = 1;
  IF NOT s.internal_enabled THEN RETURN 0; END IF;
  v_local := now() AT TIME ZONE s.timezone;
  FOREACH k IN ARRAY ARRAY['weekly_plan','followup_alert','weekly_summary'] LOOP
    cfg := s.schedules->k;
    IF COALESCE((cfg->>'enabled')::boolean, false) AND extract(isodow FROM v_local) = (cfg->>'dow')::int
       AND v_local::time >= (cfg->>'time')::time THEN
      n := n + private.notifications_run(k, NULL, false);
    END IF;
  END LOOP;
  RETURN n;
END $$;

/* ---------- Interfaces públicas (todas exigem usuário ativo e aprovado) ---------- */
CREATE OR REPLACE FUNCTION public.notifications_list(p_limit integer DEFAULT 30)
RETURNS TABLE(id uuid, kind text, scope text, title text, link text, payload jsonb, is_test boolean, read_at timestamptz, created_at timestamptz)
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $$
BEGIN
  PERFORM private.assert_active_approved_caller();
  RETURN QUERY SELECT n.id, n.kind, n.scope, n.title, n.link, n.payload, n.is_test, n.read_at, n.created_at
    FROM public.notifications n WHERE n.user_id = auth.uid()
    ORDER BY n.created_at DESC LIMIT least(greatest(COALESCE(p_limit, 30), 1), 100);
END $$;

CREATE OR REPLACE FUNCTION public.notifications_unread_count() RETURNS integer
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $$
BEGIN
  PERFORM private.assert_active_approved_caller();
  RETURN (SELECT count(*) FROM public.notifications WHERE user_id = auth.uid() AND read_at IS NULL);
END $$;

CREATE OR REPLACE FUNCTION public.notifications_mark_read(p_ids uuid[] DEFAULT NULL, p_all boolean DEFAULT false)
RETURNS integer LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE n integer;
BEGIN
  PERFORM private.assert_active_approved_caller();
  IF NOT COALESCE(p_all, false) AND (p_ids IS NULL OR cardinality(p_ids) = 0 OR array_position(p_ids, NULL) IS NOT NULL) THEN
    RAISE EXCEPTION 'Informe as notificações';
  END IF;
  UPDATE public.notifications SET read_at = now()
   WHERE user_id = auth.uid() AND read_at IS NULL AND (COALESCE(p_all, false) OR id = ANY(p_ids));
  GET DIAGNOSTICS n = ROW_COUNT; RETURN n;
END $$;

CREATE OR REPLACE FUNCTION public.notification_settings_get() RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $$
BEGIN
  PERFORM private.assert_active_admin();
  RETURN (SELECT to_jsonb(s) FROM public.notification_settings s WHERE id = 1);
END $$;

CREATE OR REPLACE FUNCTION public.notification_settings_save(p jsonb) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE k text;
BEGIN
  PERFORM private.assert_active_admin();
  IF p IS NULL OR jsonb_typeof(p) <> 'object' THEN RAISE EXCEPTION 'Configuração inválida'; END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_timezone_names WHERE name = p->>'timezone') THEN RAISE EXCEPTION 'Fuso horário inválido'; END IF;
  FOREACH k IN ARRAY ARRAY['weekly_plan','followup_alert','weekly_summary'] LOOP
    IF (p#>>ARRAY['schedules',k,'dow'])::int NOT BETWEEN 1 AND 7 OR (p#>>ARRAY['schedules',k,'time']) !~ '^([01]\d|2[0-3]):[0-5]\d$' THEN
      RAISE EXCEPTION 'Agenda inválida: %', k;
    END IF;
  END LOOP;
  IF COALESCE(p#>>'{criteria,mode}','') NOT IN ('performance','pending','both')
     OR (p#>>'{criteria,performance_below}')::numeric NOT BETWEEN 0 AND 100
     OR (p#>>'{criteria,pending_min}')::int < 0 THEN RAISE EXCEPTION 'Critérios inválidos'; END IF;
  PERFORM (x)::uuid FROM jsonb_array_elements_text(COALESCE(p#>'{recipients,filial_ids}','[]') || COALESCE(p#>'{recipients,divisional_filial_ids}','[]') || COALESCE(p#>'{recipients,user_ids}','[]')) x;
  UPDATE public.notification_settings SET
    email_enabled = COALESCE((p->>'email_enabled')::boolean, false),
    internal_enabled = COALESCE((p->>'internal_enabled')::boolean, false),
    timezone = p->>'timezone', schedules = p->'schedules', recipients = COALESCE(p->'recipients', recipients),
    criteria = p->'criteria', sender_email = NULLIF(trim(p->>'sender_email'), ''),
    updated_at = now(), updated_by = auth.uid()
  WHERE id = 1;
  RETURN public.notification_settings_get();
END $$;

CREATE OR REPLACE FUNCTION public.notification_dispatch_history(p_limit integer DEFAULT 100)
RETURNS TABLE(id uuid, kind text, channel text, user_name text, email text, status text, error text, is_test boolean, created_at timestamptz)
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $$
BEGIN
  PERFORM private.assert_active_admin();
  RETURN QUERY SELECT l.id, l.kind, l.channel, p.name, l.email, l.status, l.error, l.is_test, l.created_at
    FROM public.notification_dispatch_log l LEFT JOIN public.profiles p ON p.user_id = l.user_id
    ORDER BY l.created_at DESC LIMIT least(greatest(COALESCE(p_limit, 100), 1), 500);
END $$;

CREATE OR REPLACE FUNCTION public.notification_users_without_email()
RETURNS TABLE(user_id uuid, name text, email text, filial_nome text)
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $$
BEGIN
  PERFORM private.assert_active_admin();
  RETURN QUERY SELECT p.user_id, p.name, p.email, f.nome FROM public.profiles p LEFT JOIN public.filiais f ON f.id = p.filial_id
   WHERE p.approval_status = 'approved' AND p.employment_status = 'active'
     AND (p.email IS NULL OR p.email !~* '^[^@\s]+@[^@\s]+\.[^@\s]+$')
   ORDER BY p.name LIMIT 500;
END $$;

-- Pré-visualização para o administrador: conteúdo de um destinatário (padrão: ele mesmo).
CREATE OR REPLACE FUNCTION public.notification_preview(p_kind text, p_user_id uuid DEFAULT NULL) RETURNS jsonb
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = public AS $$
BEGIN
  PERFORM private.assert_active_admin();
  RETURN private.notification_payload(COALESCE(p_user_id, auth.uid()), p_kind);
END $$;

-- Teste: cria a notificação só para o próprio administrador.
CREATE OR REPLACE FUNCTION public.notification_send_test(p_kind text) RETURNS integer
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = public AS $$
BEGIN
  PERFORM private.assert_active_admin();
  RETURN private.notifications_run(p_kind, auth.uid(), true);
END $$;

CREATE OR REPLACE FUNCTION public.notification_recipients_preview()
RETURNS TABLE(user_id uuid, name text, filial_nome text, operational_function text, scope text)
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $$
DECLARE r jsonb;
BEGIN
  PERFORM private.assert_active_admin();
  SELECT s.recipients INTO r FROM public.notification_settings s WHERE id = 1;
  RETURN QUERY SELECT p.user_id, p.name, f.nome, private.my_day_operational_function(p.user_id),
    CASE WHEN public.has_role(p.user_id,'admin') OR public.has_role(p.user_id,'manager') OR public.has_role(p.user_id,'supervisor') THEN 'team' ELSE 'individual' END
   FROM public.profiles p LEFT JOIN public.filiais f ON f.id = p.filial_id
   WHERE p.approval_status = 'approved' AND p.employment_status = 'active' AND private.notification_recipient_matches(p.user_id, r)
     AND (COALESCE((r->>'admin_consolidated')::boolean, true) OR NOT public.has_role(p.user_id, 'admin'))
   ORDER BY p.name LIMIT 1000;
END $$;

REVOKE EXECUTE ON FUNCTION private.assert_active_admin(), private.notification_recipient_matches(uuid, jsonb), private.notification_payload(uuid, text),
  private.notification_needs_attention(jsonb, jsonb), private.notifications_run(text, uuid, boolean), private.notifications_tick() FROM public, anon, authenticated;
REVOKE EXECUTE ON FUNCTION public.get_report_unique_clients(date, date, uuid[], uuid[]), public.notifications_list(integer), public.notifications_unread_count(),
  public.notifications_mark_read(uuid[], boolean), public.notification_settings_get(), public.notification_settings_save(jsonb),
  public.notification_dispatch_history(integer), public.notification_users_without_email(), public.notification_preview(text, uuid),
  public.notification_send_test(text), public.notification_recipients_preview() FROM public, anon;
GRANT EXECUTE ON FUNCTION public.get_report_unique_clients(date, date, uuid[], uuid[]), public.notifications_list(integer), public.notifications_unread_count(),
  public.notifications_mark_read(uuid[], boolean), public.notification_settings_get(), public.notification_settings_save(jsonb),
  public.notification_dispatch_history(integer), public.notification_users_without_email(), public.notification_preview(text, uuid),
  public.notification_send_test(text), public.notification_recipients_preview() TO authenticated;
GRANT EXECUTE ON FUNCTION private.notifications_tick() TO service_role;