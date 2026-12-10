DO $load$
DECLARE v_before bigint; v_after bigint; v_result integer; r record;
BEGIN
  PERFORM pg_advisory_xact_lock(hashtext('rac_historical_load'));
  LOCK TABLE public.rac_opportunities, public.rac_pop_executions IN SHARE ROW EXCLUSIVE MODE;
  SELECT count(*) INTO v_before FROM public.rac_opportunities WHERE NOT is_test;
  IF EXISTS (SELECT 1 FROM public.tasks WHERE upper(trim(clientcode))='999999') THEN
    RAISE EXCEPTION 'Carga interrompida: origem de teste encontrada';
  END IF;
  WITH branches AS MATERIALIZED (
    SELECT f.id, lower(trim(f.nome)) name_key, private.rac_auto_responsible(f.id) responsible FROM public.filiais f
  ), equipment AS MATERIALIZED (
    SELECT private.rac_norm(e.serial_chassis) serial_key,
      CASE WHEN count(*)=1 THEN (array_agg(e.id))[1] END equipment_id
    FROM public.client_equipment e GROUP BY private.rac_norm(e.serial_chassis)
  ), added AS (
    INSERT INTO public.rac_opportunities(source_key,origin,source_task_id,source_product_id,filial_id,
      client_code,client_key,client_name,machine_serial,machine_model,machine_key,equipment_id,
      need,family,technical_status,generated_by,responsible_user_id,is_test)
    SELECT 'checklist:'||p.id,'checklist',t.id,p.id,f.id,
      NULLIF(trim(t.clientcode),''),private.rac_client_key(t.clientcode,'task:'||t.id),
      COALESCE(NULLIF(trim(t.client),''),'Cliente não informado'),
      NULLIF(trim(t.checklist_machine->>'chassi_serie'),''),NULLIF(trim(t.checklist_machine->>'modelo'),''),
      private.rac_machine_key(t.checklist_machine->>'chassi_serie',e.equipment_id,'task:'||t.id),e.equipment_id,
      p.name,public.map_checklist_item_to_service(p.name),p.response_status,'carga_historica',f.responsible,false
    FROM public.products p JOIN public.tasks t ON t.id=p.task_id AND t.task_type='checklist'
    LEFT JOIN branches f ON f.name_key=lower(trim(t.filial))
    LEFT JOIN equipment e ON e.serial_key=private.rac_norm(t.checklist_machine->>'chassi_serie')
    WHERE p.response_status IN ('atencao','nao_conforme')
      AND public.map_checklist_item_to_service(p.name) IS NOT NULL
      AND private.rac_norm(t.checklist_machine->>'chassi_serie') IS NOT NULL
      AND EXISTS(SELECT 1 FROM public.products q WHERE q.task_id=t.id AND q.response_status IS NOT NULL)
      AND private.rac_norm(t.clientcode) IS DISTINCT FROM '999999'
    ON CONFLICT(source_key) DO NOTHING RETURNING id
  ) INSERT INTO public.rac_opportunity_events(rac_opportunity_id,event_type,to_stage,note)
    SELECT id,'gerada','nova','carga_historica' FROM added;

  INSERT INTO public.rac_pop_executions(pops_machine_id,seq,service_id,os_number,executed_at)
    SELECT m.id,1,m.final_service_id,m.os_number,m.executed_at FROM public.pops_machines m
    JOIN public.pops_services s ON s.id=m.final_service_id
    WHERE m.active AND m.status='servicada' AND m.final_service_id IS NOT NULL
      AND NOT EXISTS(SELECT 1 FROM public.rac_pop_executions x WHERE x.pops_machine_id=m.id)
    ON CONFLICT(pops_machine_id,seq) DO NOTHING;

  WITH branches AS MATERIALIZED (
    SELECT f.id,private.rac_auto_responsible(f.id) responsible FROM public.filiais f
  ), added AS (
    INSERT INTO public.rac_opportunities(source_key,origin,source_pops_machine_id,source_pop_execution_id,filial_id,
      client_code,client_key,client_name,machine_serial,machine_model,machine_key,equipment_id,
      need,family,technical_status,generated_by,responsible_user_id)
    SELECT 'pop:'||x.id,'pop',m.id,x.id,m.pops_filial_id,
      NULLIF(trim(m.pops_client_code),''),private.rac_client_key(COALESCE(NULLIF(m.pops_client_code_norm,''),m.pops_client_code),'pop:'||m.id),
      COALESCE(NULLIF(trim(m.pops_client_name),''),'Cliente não informado'),
      NULLIF(trim(m.pops_serial),''),NULLIF(trim(m.pops_model),''),
      private.rac_machine_key(COALESCE(NULLIF(m.pops_serial_norm,''),m.pops_serial),m.equipment_id,'pop:'||m.id),m.equipment_id,
      s.name||' executada — revisitar com o resultado',s.name,'pop','carga_historica',f.responsible
    FROM public.rac_pop_executions x JOIN public.pops_machines m ON m.id=x.pops_machine_id
    JOIN public.pops_services s ON s.id=COALESCE(x.service_id,m.final_service_id)
    LEFT JOIN branches f ON f.id=m.pops_filial_id
    WHERE m.active AND m.status='servicada'
    ON CONFLICT(source_key) DO NOTHING RETURNING id
  ) INSERT INTO public.rac_opportunity_events(rac_opportunity_id,event_type,to_stage,note)
    SELECT id,'gerada','nova','carga_historica' FROM added;
  UPDATE public.rac_settings SET historical_loaded_at=now();
  IF EXISTS(SELECT source_key FROM public.rac_opportunities GROUP BY source_key HAVING count(*)>1) THEN
    RAISE EXCEPTION 'Carga interrompida: origem duplicada';
  END IF;
  SELECT count(*) INTO v_after FROM public.rac_opportunities WHERE NOT is_test;
  RAISE NOTICE 'Pipeline RAC: antes %, depois %, novas %',v_before,v_after,v_after-v_before;
END
$load$;