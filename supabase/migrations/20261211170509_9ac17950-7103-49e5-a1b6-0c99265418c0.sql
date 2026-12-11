CREATE OR REPLACE FUNCTION private.task_opportunity_snapshot(p_task_id uuid)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE v_uid uuid := auth.uid(); v_list jsonb;
BEGIN
  -- Cópia literal da política secure_task_select_enhanced de tasks.
  IF v_uid IS NULL OR NOT EXISTS (
    SELECT 1 FROM public.tasks t WHERE t.id = p_task_id AND (
      t.created_by = v_uid OR has_role(v_uid,'manager'::app_role) OR has_role(v_uid,'admin'::app_role)
      OR (has_role(v_uid,'supervisor'::app_role) AND lower(trim(both from t.filial)) IN (
          SELECT lower(trim(both from f.nome)) FROM public.filiais f WHERE f.id = ANY(get_user_filial_ids(v_uid)))))
  ) THEN RETURN NULL; END IF;

  SELECT COALESCE(jsonb_agg(jsonb_build_object(
      'id',o.id,'task_id',o.task_id,'status',o.status,'valor_total_oportunidade',o.valor_total_oportunidade,
      'valor_venda_fechada',o.valor_venda_fechada,'filial',o.filial,'cliente_nome',o.cliente_nome,
      'items', COALESCE((SELECT jsonb_agg(jsonb_build_object('id',i.id,'opportunity_id',i.opportunity_id,'produto',i.produto,'sku',i.sku,
          'qtd_ofertada',i.qtd_ofertada,'qtd_vendida',i.qtd_vendida,'preco_unit',i.preco_unit,
          'subtotal_ofertado',i.subtotal_ofertado,'subtotal_vendido',i.subtotal_vendido) ORDER BY i.produto, i.id)
        FROM public.opportunity_items i WHERE i.opportunity_id = o.id), '[]'::jsonb))
    ORDER BY o.created_at, o.id), '[]'::jsonb)
  INTO v_list FROM public.opportunities o WHERE o.task_id = p_task_id;

  RETURN jsonb_build_object('opportunities', v_list);
END $$;