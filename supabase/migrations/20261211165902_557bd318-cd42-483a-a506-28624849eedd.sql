CREATE SCHEMA IF NOT EXISTS private;
CREATE OR REPLACE FUNCTION private.task_opportunity_snapshot(p_task_id uuid)
RETURNS jsonb LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public, pg_temp AS $$
  SELECT jsonb_build_object(
    'opportunity', to_jsonb(o) ,
    'items', COALESCE((SELECT jsonb_agg(jsonb_build_object('id',i.id,'opportunity_id',i.opportunity_id,'produto',i.produto,'sku',i.sku,'qtd_ofertada',i.qtd_ofertada,'qtd_vendida',i.qtd_vendida,'preco_unit',i.preco_unit,'subtotal_ofertado',i.subtotal_ofertado,'subtotal_vendido',i.subtotal_vendido) ORDER BY i.produto)
                       FROM public.opportunity_items i WHERE i.opportunity_id = o.id), '[]'::jsonb))
  FROM (SELECT op.id, op.task_id, op.status, op.valor_total_oportunidade, op.valor_venda_fechada, op.filial, op.cliente_nome
          FROM public.opportunities op WHERE op.task_id = p_task_id ORDER BY op.created_at, op.id LIMIT 1) o
$$;
REVOKE ALL ON FUNCTION private.task_opportunity_snapshot(uuid) FROM PUBLIC, anon;
GRANT USAGE ON SCHEMA private TO authenticated;
GRANT EXECUTE ON FUNCTION private.task_opportunity_snapshot(uuid) TO authenticated;

CREATE OR REPLACE FUNCTION public.get_task_opportunity_snapshot(p_task_id uuid)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY INVOKER SET search_path = public, pg_temp AS $$
BEGIN
  -- Só devolve a negociação se o chamador já enxerga a atividade pelas regras atuais (RLS de tasks).
  IF auth.uid() IS NULL OR NOT EXISTS (SELECT 1 FROM public.tasks t WHERE t.id = p_task_id) THEN RETURN NULL; END IF;
  RETURN private.task_opportunity_snapshot(p_task_id);
END $$;
REVOKE ALL ON FUNCTION public.get_task_opportunity_snapshot(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_task_opportunity_snapshot(uuid) TO authenticated;