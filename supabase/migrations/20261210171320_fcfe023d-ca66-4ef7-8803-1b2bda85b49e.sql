CREATE OR REPLACE FUNCTION private.rac_task_kind(p_type text) RETURNS text
LANGUAGE sql IMMUTABLE SET search_path TO 'public','pg_temp' AS $$
  SELECT CASE WHEN p_type IN ('visita','prospection','technical_visit') THEN 'visita'
              WHEN p_type = 'ligacao' THEN 'ligacao' END $$;

-- p_*_a = oportunidade RAC; p_*_b = atividade/agendamento
CREATE OR REPLACE FUNCTION private.rac_same_client(p_code_a text, p_name_a text, p_code_b text, p_name_b text) RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public','pg_temp' AS $$
  SELECT CASE
    WHEN private.rac_norm(p_code_a) IS NOT NULL AND private.rac_norm(p_code_a) = private.rac_norm(p_code_b) THEN true
    WHEN private.rac_norm(p_name_a) IS NULL OR private.rac_norm(p_code_b) IS NULL THEN false
    WHEN EXISTS (SELECT 1 FROM public.clients_master c WHERE c.active AND private.rac_norm(c.client_code) = private.rac_norm(p_code_a)) THEN false
    ELSE (SELECT count(DISTINCT private.rac_norm(c.client_code)) = 1
                 AND bool_and(private.rac_norm(c.client_code) = private.rac_norm(p_code_b))
                 AND NOT bool_or(COALESCE(c.name_conflict,false))
            FROM public.clients_master c
           WHERE c.active AND private.rac_norm(c.client_name) = private.rac_norm(p_name_a))
  END IS TRUE $$;
REVOKE ALL ON FUNCTION private.rac_same_client(text,text,text,text) FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION private.rac_register_activity(p_task_id uuid, p_lines jsonb)
RETURNS integer LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public','pg_temp' AS $$
DECLARE t record; l jsonb; o record; b record; v_kind text; v_new text; v_biz uuid; v_loss text; v_test boolean;
        v_changed boolean; n integer := 0;
BEGIN
  IF NOT private.rac_caller_ok() THEN RAISE EXCEPTION 'Acesso negado' USING ERRCODE='42501'; END IF;
  IF NOT public.can_access_task_related_data(p_task_id) THEN RAISE EXCEPTION 'Acesso negado a atividade' USING ERRCODE='42501'; END IF;
  SELECT tk.id, tk.task_type, tk.clientcode, tk.client, tk.start_date, tk.prospect_notes INTO t FROM public.tasks tk WHERE tk.id = p_task_id;
  IF t.id IS NULL THEN RAISE EXCEPTION 'Atividade inexistente' USING ERRCODE='P0002'; END IF;
  IF private.rac_norm(t.clientcode) IS NULL THEN RAISE EXCEPTION 'Atividade sem codigo de cliente' USING ERRCODE='22023'; END IF;
  v_kind := private.rac_task_kind(t.task_type);
  IF v_kind IS NULL THEN RAISE EXCEPTION 'Tipo de atividade nao aceito' USING ERRCODE='22023'; END IF;
  v_test := private.rac_norm(t.clientcode) = '999999';
  FOR l IN SELECT * FROM jsonb_array_elements(COALESCE(p_lines,'[]')) LOOP
    SELECT * INTO o FROM public.rac_opportunities ro WHERE ro.id = (l->>'id')::uuid FOR UPDATE;
    IF o.id IS NULL OR o.filial_id IS NULL OR NOT private.rac_visible(o.filial_id) THEN
      RAISE EXCEPTION 'Oportunidade fora das filiais autorizadas para este usuário' USING ERRCODE='42501'; END IF;
    IF NOT private.rac_same_client(o.client_code, o.client_name, t.clientcode, t.client) THEN
      RAISE EXCEPTION 'A atividade foi salva para o cliente % (código %), mas a oportunidade é do cliente % (código %) e não foi possível confirmar no cadastro que é o mesmo cliente', COALESCE(t.client,'-'), COALESCE(t.clientcode,'-'), COALESCE(o.client_name,'-'), COALESCE(o.client_code,'-') USING ERRCODE='22023'; END IF;
    IF o.is_test <> v_test THEN RAISE EXCEPTION 'Registro de teste nao pode ser vinculado a registro real' USING ERRCODE='22023'; END IF;
    IF NOT COALESCE((l->>'worked')::boolean, true) THEN CONTINUE; END IF;

    v_biz := NULLIF(l->>'business_id','')::uuid;
    v_loss := NULLIF(trim(COALESCE(l->>'loss_reason','')),'');
    v_new := o.stage;
    IF v_biz IS NOT NULL THEN
      SELECT op.id, op.status, op.task_id, op.valor_total_oportunidade AS total, op.valor_venda_fechada AS sold,
             tk.clientcode, tk.client, NULLIF(trim(COALESCE(tk.prospect_notes,'')),'') AS flow_loss
        INTO b FROM public.opportunities op JOIN public.tasks tk ON tk.id = op.task_id WHERE op.id = v_biz;
      IF b.id IS NULL OR NOT public.can_access_task_related_data(b.task_id) THEN
        RAISE EXCEPTION 'Negocio fora do escopo' USING ERRCODE='42501'; END IF;
      IF NOT private.rac_same_client(o.client_code, o.client_name, b.clientcode, b.client) THEN
        RAISE EXCEPTION 'Negocio de outro cliente' USING ERRCODE='22023'; END IF;
      v_loss := COALESCE(v_loss, b.flow_loss, o.loss_reason);
      IF b.status = 'Venda Total' AND COALESCE(b.sold,0) <= 0 THEN RAISE EXCEPTION 'Informe o valor vendido' USING ERRCODE='22023'; END IF;
      IF b.status = 'Venda Parcial' AND COALESCE(b.sold,0) <= 0 THEN RAISE EXCEPTION 'Informe o valor vendido da venda parcial' USING ERRCODE='22023'; END IF;
      IF b.status = 'Venda Perdida' AND v_loss IS NULL THEN RAISE EXCEPTION 'Informe o motivo da perda' USING ERRCODE='22023'; END IF;
      v_new := private.rac_stage_from_business(o.stage, b.status, b.sold, b.total, v_loss);
    ELSIF o.stage = 'nova' THEN
      v_new := 'em_atendimento';
    END IF;

    INSERT INTO public.rac_opportunity_events (rac_opportunity_id, event_type, task_id, crm_opportunity_id, activity_date, from_stage, to_stage, created_by)
    VALUES (o.id, v_kind, p_task_id, v_biz, t.start_date, o.stage, v_new, auth.uid())
    ON CONFLICT DO NOTHING;
    v_changed := FOUND;
    IF v_biz IS NOT NULL AND v_biz IS DISTINCT FROM o.crm_opportunity_id THEN
      INSERT INTO public.rac_opportunity_events (rac_opportunity_id, event_type, crm_opportunity_id, from_stage, to_stage, created_by)
      VALUES (o.id, 'negocio', v_biz, o.stage, v_new, auth.uid());
      v_changed := true;
    END IF;
    IF v_changed THEN
      UPDATE public.rac_opportunities ro SET
        stage = v_new,
        crm_opportunity_id = COALESCE(v_biz, ro.crm_opportunity_id),
        loss_reason = CASE WHEN v_new = 'perdida' THEN v_loss ELSE ro.loss_reason END,
        concluded_at = CASE WHEN v_new IN ('realizada','perdida') THEN COALESCE(ro.concluded_at, now()) ELSE NULL END
      WHERE ro.id = o.id;
      IF v_new IS DISTINCT FROM o.stage THEN
        INSERT INTO public.rac_opportunity_events (rac_opportunity_id, event_type, task_id, from_stage, to_stage, created_by)
        VALUES (o.id, 'etapa', NULL, o.stage, v_new, auth.uid());
      END IF;
      n := n + 1;
    END IF;
  END LOOP;
  PERFORM private.rac_apply_revisit(p_task_id);
  RETURN n;
END $$;

CREATE OR REPLACE FUNCTION private.rac_link_schedule(p_schedule_id uuid, p_ids uuid[])
RETURNS integer LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public','pg_temp' AS $$
DECLARE s record; n integer := 0; i uuid; o record;
BEGIN
  IF NOT private.rac_caller_ok() THEN RAISE EXCEPTION 'Acesso negado' USING ERRCODE='42501'; END IF;
  SELECT vs.id, vs.client_code, vs.client_name, vs.filial_id, vs.seller_id, vs.planned_date INTO s FROM public.visit_schedules vs WHERE vs.id = p_schedule_id;
  IF s.id IS NULL OR NOT private.rac_can_see_schedule(s.seller_id, s.filial_id) THEN
    RAISE EXCEPTION 'Agendamento inexistente ou fora do escopo' USING ERRCODE='42501'; END IF;
  IF private.rac_norm(s.client_code) IS NULL OR s.filial_id IS NULL THEN
    RAISE EXCEPTION 'Agendamento sem cliente ou filial' USING ERRCODE='22023'; END IF;
  FOREACH i IN ARRAY COALESCE(p_ids,'{}') LOOP
    SELECT ro.id, ro.client_code, ro.client_name, ro.filial_id, ro.is_test INTO o FROM public.rac_opportunities ro WHERE ro.id = i;
    IF o.id IS NULL OR o.filial_id IS NULL OR NOT private.rac_visible(o.filial_id) THEN
      RAISE EXCEPTION 'Oportunidade fora das filiais autorizadas para este usuário' USING ERRCODE='42501'; END IF;
    IF NOT private.rac_same_client(o.client_code, o.client_name, s.client_code, s.client_name) THEN
      RAISE EXCEPTION 'O agendamento foi salvo para o cliente % (código %), mas a oportunidade é do cliente % (código %) e não foi possível confirmar no cadastro que é o mesmo cliente', COALESCE(s.client_name,'-'), COALESCE(s.client_code,'-'), COALESCE(o.client_name,'-'), COALESCE(o.client_code,'-') USING ERRCODE='22023'; END IF;
    IF o.is_test <> (private.rac_norm(s.client_code) = '999999') THEN
      RAISE EXCEPTION 'Registro de teste nao pode ser vinculado a registro real' USING ERRCODE='22023'; END IF;
    INSERT INTO public.rac_opportunity_events (rac_opportunity_id, event_type, visit_schedule_id, activity_date, created_by)
    VALUES (i, 'agendamento', p_schedule_id, s.planned_date, auth.uid()) ON CONFLICT DO NOTHING;
    IF FOUND THEN n := n + 1; END IF;
  END LOOP;
  RETURN n;
END $$;