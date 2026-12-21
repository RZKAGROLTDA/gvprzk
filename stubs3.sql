CREATE FUNCTION private.cht_open_tasks(p_owner uuid)
 RETURNS TABLE(task_id uuid, has_negotiation boolean, has_return boolean, has_open_task boolean, negotiations integer, offered numeric, sold numeric, balance numeric)
 LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public', 'pg_temp'
AS $function$
  SELECT t.id, neg.is_open, ret.is_open, act.is_open, neg.n_open, neg.offered, neg.sold, neg.balance
  FROM public.tasks t
  LEFT JOIN public.task_commercial_responsibles r ON r.task_id = t.id AND r.ended_at IS NULL
  CROSS JOIN LATERAL (
    SELECT count(*) AS n,
           count(*) FILTER (WHERE op.status = 'Prospect' OR (op.status = 'Venda Parcial' AND op.valor_total_oportunidade > op.valor_venda_fechada)) AS n_open,
           COALESCE(sum(op.valor_total_oportunidade), 0) AS offered,
           COALESCE(sum(op.valor_venda_fechada), 0) AS sold,
           COALESCE(sum(GREATEST(op.valor_total_oportunidade - op.valor_venda_fechada, 0))
                    FILTER (WHERE op.status = 'Prospect' OR (op.status = 'Venda Parcial' AND op.valor_total_oportunidade > op.valor_venda_fechada)), 0) AS balance
    FROM public.opportunities op WHERE op.task_id = t.id
  ) o
  CROSS JOIN LATERAL (
    SELECT (lower(COALESCE(t.sales_type, '')) = 'prospect'
            OR (lower(COALESCE(t.sales_type, '')) = 'parcial' AND COALESCE(t.sales_value, 0) > COALESCE(t.partial_sales_value, 0))) AS is_open,
           CASE lower(COALESCE(t.sales_type, '')) WHEN 'ganho' THEN COALESCE(t.sales_value, 0) WHEN 'parcial' THEN COALESCE(t.partial_sales_value, 0) ELSE 0 END AS sold
  ) lg
  CROSS JOIN LATERAL (
    SELECT CASE WHEN o.n > 0 THEN o.n_open > 0 ELSE lg.is_open END AS is_open,
           (CASE WHEN o.n > 0 THEN o.n_open WHEN lg.is_open THEN 1 ELSE 0 END)::integer AS n_open,
           CASE WHEN o.n > 0 THEN o.offered ELSE COALESCE(t.sales_value, 0) END AS offered,
           CASE WHEN o.n > 0 THEN o.sold ELSE lg.sold END AS sold,
           CASE WHEN o.n > 0 THEN o.balance WHEN lg.is_open THEN GREATEST(COALESCE(t.sales_value, 0) - lg.sold, 0) ELSE 0 END AS balance
  ) neg
  CROSS JOIN LATERAL (
    SELECT EXISTS (SELECT 1 FROM public.task_followups f WHERE f.task_id = t.id AND f.followup_status = 'pendente' AND f.next_return_date IS NOT NULL) AS is_open
  ) ret
  CROSS JOIN LATERAL (
    SELECT (t.next_action_date IS NOT NULL AND COALESCE(t.status, 'pending') NOT IN ('closed','completed')) AS is_open
  ) act
  WHERE ((r.id IS NULL AND t.created_by = p_owner) OR r.responsible_user_id = p_owner)
    AND (neg.is_open OR ret.is_open OR act.is_open)
$function$;
