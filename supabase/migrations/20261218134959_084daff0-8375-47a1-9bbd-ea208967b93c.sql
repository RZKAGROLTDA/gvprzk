-- =====================================================================
-- Transferência de Histórico Comercial — Etapa 2, parte 1 (versão 4)
-- Cálculos de vendas e pendências passam a considerar o responsável
-- comercial atual e as vendas por vendedor. Sem transferência registrada
-- o resultado de cada consulta é idêntico ao atual.
-- A transferência continua DESABILITADA.
-- =====================================================================

-- 1. Apoio ---------------------------------------------------------------
-- A pendência desta atividade passou para outra pessoa?
CREATE FUNCTION private.cht_moved(p_task uuid, p_user uuid)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER
SET search_path TO 'public', 'pg_temp' AS $$
  SELECT p_task IS NOT NULL AND EXISTS (
    SELECT 1 FROM public.task_commercial_responsibles r
     WHERE r.task_id = p_task AND r.ended_at IS NULL
       AND public.resolve_primary_user_id(r.responsible_user_id) <> public.resolve_primary_user_id(p_user))
$$;

-- Atividades cuja pendência está hoje com este usuário.
CREATE FUNCTION private.cht_tasks_of(p_user uuid)
RETURNS uuid[] LANGUAGE sql STABLE SECURITY DEFINER
SET search_path TO 'public', 'pg_temp' AS $$
  SELECT COALESCE((SELECT array_agg(r.task_id) FROM public.task_commercial_responsibles r
                    WHERE r.responsible_user_id = p_user AND r.ended_at IS NULL), '{}'::uuid[])
$$;

-- A atividade já teve a responsabilidade comercial transferida?
CREATE FUNCTION private.cht_transferred(p_task uuid)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER
SET search_path TO 'public', 'pg_temp' AS $$
  SELECT p_task IS NOT NULL AND EXISTS (SELECT 1 FROM public.task_commercial_responsibles r WHERE r.task_id = p_task)
$$;

-- Atividade transferida: a venda deixa de ser contada pela data da atividade
-- (passa a valer cada venda registrada, por vendedor e data).
CREATE FUNCTION private.cht_sale_type(p_type text, p_task uuid)
RETURNS text LANGUAGE sql STABLE SECURITY DEFINER
SET search_path TO 'public', 'pg_temp' AS $$
  SELECT CASE WHEN lower(COALESCE(p_type, '')) IN ('ganho', 'parcial') AND private.cht_transferred(p_task)
              THEN 'transferido' ELSE p_type END
$$;

-- Vendas das atividades transferidas no período, de TODOS os vendedores
-- (inclusive o autor), uma linha por NEGOCIAÇÃO e vendedor, na data da venda.
--   closing = a negociação está concluída, a venda que a concluiu (a última)
--             ocorreu dentro do período consultado e foi deste vendedor;
--   whole   = além disso, este vendedor vendeu a negociação inteira no período.
-- opportunity_id nulo = atividade antiga sem negociação cadastrada.
CREATE FUNCTION private.cht_period_sales(p_start date, p_end date)
RETURNS TABLE(task_id uuid, opportunity_id uuid, seller_id uuid, filial_id uuid, client_code text, client_name text, amount numeric, whole boolean, closing boolean)
LANGUAGE sql STABLE SECURITY DEFINER
SET search_path TO 'public', 'pg_temp' AS $$
  SELECT g.task_id, g.opportunity_id, g.seller_id,
         (SELECT f.filial_id FROM public.task_followups f WHERE f.task_id = g.task_id ORDER BY f.created_at LIMIT 1),
         g.clientcode, g.client, g.amount,
         (z.closing AND g.amount >= z.sold), z.closing
  FROM (
    SELECT cr.task_id, cr.opportunity_id, public.resolve_primary_user_id(cr.seller_id) AS seller_id,
           t.clientcode, t.client, t.sales_type, sum(cr.amount) AS amount
    FROM public.commercial_sale_credits cr
    JOIN public.tasks t ON t.id = cr.task_id
    WHERE (p_start IS NULL OR cr.sale_date >= p_start)
      AND (p_end IS NULL OR cr.sale_date <= p_end)
    GROUP BY cr.task_id, cr.opportunity_id, public.resolve_primary_user_id(cr.seller_id), t.clientcode, t.client, t.sales_type
    HAVING sum(cr.amount) > 0
  ) g
  LEFT JOIN public.opportunities op ON op.id = g.opportunity_id
  LEFT JOIN LATERAL (
    SELECT c2.sale_date, public.resolve_primary_user_id(c2.seller_id) AS seller_id
    FROM public.commercial_sale_credits c2
    WHERE c2.task_id = g.task_id AND c2.opportunity_id IS NOT DISTINCT FROM g.opportunity_id
      AND c2.source <> 'correction'
      AND c2.amount + COALESCE((SELECT sum(c3.amount) FROM public.commercial_sale_credits c3 WHERE c3.corrects_credit_id = c2.id), 0) > 0
    ORDER BY c2.sale_date DESC, c2.created_at DESC LIMIT 1
  ) lc ON true
  CROSS JOIN LATERAL (
    SELECT CASE WHEN g.opportunity_id IS NULL THEN private.cht_legacy_sold(g.task_id) ELSE op.valor_venda_fechada END AS sold,
           COALESCE((CASE WHEN g.opportunity_id IS NULL THEN lower(COALESCE(g.sales_type, '')) = 'ganho' ELSE op.status = 'Venda Total' END)
                    AND lc.seller_id = g.seller_id
                    AND (p_start IS NULL OR lc.sale_date >= p_start) AND (p_end IS NULL OR lc.sale_date <= p_end), false) AS closing
  ) z
$$;

-- Negociações em aberto recebidas: contam para o responsável atual, pelo saldo
-- de cada negociação (ofertado - vendido), inclusive venda parcial confirmada.
-- Mesma regra por negociação da transferência (private.cht_open_tasks).
-- A data considerada é a do recebimento da pendência.
CREATE FUNCTION private.cht_period_open(p_start date, p_end date)
RETURNS TABLE(task_id uuid, seller_id uuid, filial_id uuid, client_code text, client_name text, negotiations integer, sales_value numeric)
LANGUAGE sql STABLE SECURITY DEFINER
SET search_path TO 'public', 'pg_temp' AS $$
  SELECT t.id, public.resolve_primary_user_id(r.responsible_user_id),
         (SELECT f.filial_id FROM public.task_followups f WHERE f.task_id = t.id ORDER BY f.created_at LIMIT 1),
         t.clientcode, t.client, x.negotiations, x.balance
  FROM (SELECT DISTINCT r0.responsible_user_id FROM public.task_commercial_responsibles r0 WHERE r0.ended_at IS NULL) o
  CROSS JOIN LATERAL private.cht_open_tasks(o.responsible_user_id) x
  JOIN public.task_commercial_responsibles r ON r.task_id = x.task_id AND r.ended_at IS NULL
                                             AND r.responsible_user_id = o.responsible_user_id
  JOIN public.tasks t ON t.id = x.task_id
  WHERE x.has_negotiation AND x.balance > 0
    -- De volta com o autor: conta só como pendência original dele, nunca como recebida.
    AND public.resolve_primary_user_id(r.responsible_user_id) <> public.resolve_primary_user_id(t.created_by)
    AND (p_start IS NULL OR (r.started_at AT TIME ZONE 'America/Sao_Paulo')::date >= p_start)
    AND (p_end IS NULL OR (r.started_at AT TIME ZONE 'America/Sao_Paulo')::date <= p_end)
$$;

-- Valor vendido de uma negociação para um vendedor. Nunca transferida: valor
-- atual, na linha do autor. Transferida: somente as vendas registradas do
-- vendedor dentro do período consultado (linhas vindas de cht_period_sales).
CREATE FUNCTION private.cht_opp_seller_sold(p_opp uuid, p_task uuid, p_default numeric, p_seller uuid, p_own boolean, p_start date, p_end date)
RETURNS numeric LANGUAGE sql STABLE SECURITY DEFINER
SET search_path TO 'public', 'pg_temp' AS $$
  SELECT CASE
    WHEN p_opp IS NULL OR NOT private.cht_transferred(p_task) THEN CASE WHEN p_own THEN p_default ELSE 0 END
    WHEN p_own THEN 0
    ELSE COALESCE((SELECT sum(cr.amount) FROM public.commercial_sale_credits cr
                    WHERE cr.task_id = p_task AND cr.opportunity_id = p_opp
                      AND public.resolve_primary_user_id(cr.seller_id) = p_seller
                      AND (p_start IS NULL OR cr.sale_date >= p_start) AND (p_end IS NULL OR cr.sale_date <= p_end)), 0)
  END
$$;

-- Vendas das negociações de uma transferência, para a correção indicada pelo gestor.
CREATE FUNCTION private.cht_transfer_sales(p_transfer_id uuid)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER
SET search_path TO 'public', 'pg_temp' AS $$
BEGIN
  IF NOT private.cht_is_manager() THEN
    RAISE EXCEPTION 'Acesso negado' USING ERRCODE = '42501';
  END IF;
  RETURN (
    SELECT COALESCE(jsonb_agg(jsonb_build_object(
      'credit_id', s.id, 'task_id', s.task_id, 'opportunity_id', s.opportunity_id,
      'client', t.client, 'client_code', t.clientcode,
      'seller_id', s.seller_id, 'seller_name', (SELECT p.name FROM public.profiles p WHERE p.user_id = s.seller_id),
      'sale_date', s.sale_date, 'source', s.source,
      'amount', s.amount + COALESCE((SELECT sum(x.amount) FROM public.commercial_sale_credits x WHERE x.corrects_credit_id = s.id), 0),
      'offered', op.valor_total_oportunidade, 'sold', op.valor_venda_fechada,
      'items', COALESCE((SELECT jsonb_agg(jsonb_build_object(
                  'id', i.id, 'produto', i.produto, 'preco_unit', i.preco_unit,
                  'qtd_ofertada', i.qtd_ofertada, 'qtd_vendida', i.qtd_vendida) ORDER BY i.produto, i.id)
                FROM public.opportunity_items i WHERE i.opportunity_id = s.opportunity_id), '[]'::jsonb)
    ) ORDER BY t.client, s.sale_date, s.created_at), '[]'::jsonb)
    FROM public.commercial_sale_credits s
    JOIN public.tasks t ON t.id = s.task_id
    LEFT JOIN public.opportunities op ON op.id = s.opportunity_id
    WHERE s.source <> 'correction'
      AND s.task_id IN (SELECT r.task_id FROM public.task_commercial_responsibles r WHERE r.transfer_id = p_transfer_id)
  );
END $$;

CREATE FUNCTION public.get_history_transfer_sales(p_transfer_id uuid)
RETURNS jsonb LANGUAGE sql STABLE SET search_path TO 'public', 'pg_temp' AS $$ SELECT private.cht_transfer_sales(p_transfer_id) $$;

REVOKE ALL ON FUNCTION private.cht_moved(uuid, uuid) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION private.cht_tasks_of(uuid) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION private.cht_transferred(uuid) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION private.cht_sale_type(text, uuid) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION private.cht_period_sales(date, date) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION private.cht_period_open(date, date) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION private.cht_opp_seller_sold(uuid, uuid, numeric, uuid, boolean, date, date) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION private.cht_transfer_sales(uuid) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.get_history_transfer_sales(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION private.cht_transfer_sales(uuid) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.get_history_transfer_sales(uuid) TO authenticated, service_role;

-- 2. Ajuste das consultas existentes --------------------------------------
-- Cada troca abaixo substitui um trecho exato da consulta em vigor e é
-- recusada (nada é aplicado) se o trecho não existir o número esperado de vezes.
CREATE FUNCTION pg_temp.cht_patch(p_fn regprocedure, p_old text, p_new text, p_times integer DEFAULT 1)
RETURNS void LANGUAGE plpgsql AS $$
DECLARE v_def text := pg_get_functiondef(p_fn); v_n integer;
BEGIN
  v_n := (length(v_def) - length(replace(v_def, p_old, ''))) / length(p_old);
  IF v_n <> p_times THEN
    RAISE EXCEPTION 'Ajuste recusado em %: trecho encontrado % vez(es), esperado %: %', p_fn, v_n, p_times, left(p_old, 80);
  END IF;
  EXECUTE replace(v_def, p_old, p_new);
END $$;

DO $do$
DECLARE
  fn regprocedure;
  -- Funil e Indicadores de atividade (mesmo trecho nas duas consultas)
  c_fin_old constant text := $t$  task_finances AS (
    SELECT t.id AS task_id, t.sales_value, t.partial_sales_value, t.sales_type, t.sales_confirmed, t.is_prospect
    FROM public.tasks t
    WHERE t.id IN (SELECT DISTINCT task_id FROM scoped_followups WHERE task_id IS NOT NULL)
  )$t$;
  c_fin_new constant text := $t$  task_finances AS (
    SELECT t.id AS task_id, t.sales_value, t.partial_sales_value,
           private.cht_sale_type(t.sales_type, t.id) AS sales_type, t.sales_confirmed, t.is_prospect,
           private.cht_moved(t.id, t.created_by) AS moved
    FROM public.tasks t
    WHERE t.id IN (SELECT DISTINCT task_id FROM scoped_followups WHERE task_id IS NOT NULL)
  ),
  xs AS (
    -- Uma linha por negociação (não por atividade): vendida por vários vendedores,
    -- conta uma única vez, como concluída no período em que foi concluída.
    SELECT sum(s.amount) AS amount, bool_or(s.closing) AS whole
    FROM private.cht_period_sales(p_start_date, p_end_date) s
    WHERE (cardinality(v_filiais) = 0 OR s.filial_id = ANY(v_filiais))
      AND (p_responsible_user_id IS NULL OR s.seller_id = public.resolve_primary_user_id(p_responsible_user_id))
      AND public.client_filter_match(p_client_code, p_client_name, s.client_code, s.client_name)
      AND (v_is_manager OR s.seller_id = public.resolve_primary_user_id(v_uid) OR (v_is_supervisor AND s.filial_id = ANY(v_filiais)))
    GROUP BY s.task_id, s.opportunity_id
  ),
  xo AS (
    SELECT o.negotiations, o.sales_value FROM private.cht_period_open(p_start_date, p_end_date) o
    WHERE (cardinality(v_filiais) = 0 OR o.filial_id = ANY(v_filiais))
      AND (p_responsible_user_id IS NULL OR o.seller_id = public.resolve_primary_user_id(p_responsible_user_id))
      AND public.client_filter_match(p_client_code, p_client_name, o.client_code, o.client_name)
      AND (v_is_manager OR o.seller_id = public.resolve_primary_user_id(v_uid) OR (v_is_supervisor AND o.filial_id = ANY(v_filiais)))
  )$t$;
BEGIN
  FOREACH fn IN ARRAY ARRAY[
    'public.get_funnel_metrics_v2(date,date,uuid,uuid,text,text)'::regprocedure,
    'public.get_activity_metrics_v2(date,date,uuid,uuid,text,text)'::regprocedure]
  LOOP
    PERFORM pg_temp.cht_patch(fn, c_fin_old, c_fin_new);
    PERFORM pg_temp.cht_patch(fn,
      $t$(SELECT COUNT(*) FROM task_finances WHERE sales_confirmed = true AND sales_type = 'ganho')$t$,
      $t$((SELECT COUNT(*) FROM task_finances WHERE sales_confirmed = true AND sales_type = 'ganho') + (SELECT COUNT(*) FROM xs WHERE whole))$t$);
    PERFORM pg_temp.cht_patch(fn,
      $t$(SELECT COALESCE(SUM(sales_value), 0) FROM task_finances WHERE sales_confirmed = true AND sales_type = 'ganho')$t$,
      $t$((SELECT COALESCE(SUM(sales_value), 0) FROM task_finances WHERE sales_confirmed = true AND sales_type = 'ganho') + (SELECT COALESCE(SUM(amount), 0) FROM xs WHERE whole))$t$);
    PERFORM pg_temp.cht_patch(fn,
      $t$(SELECT COUNT(*) FROM task_finances WHERE sales_confirmed = true AND sales_type = 'parcial')$t$,
      $t$((SELECT COUNT(*) FROM task_finances WHERE sales_confirmed = true AND sales_type = 'parcial') + (SELECT COUNT(*) FROM xs WHERE NOT whole))$t$);
    PERFORM pg_temp.cht_patch(fn,
      $t$(SELECT COALESCE(SUM(partial_sales_value), 0) FROM task_finances WHERE sales_confirmed = true AND sales_type = 'parcial')$t$,
      $t$((SELECT COALESCE(SUM(partial_sales_value), 0) FROM task_finances WHERE sales_confirmed = true AND sales_type = 'parcial') + (SELECT COALESCE(SUM(amount), 0) FROM xs WHERE NOT whole))$t$);
    PERFORM pg_temp.cht_patch(fn,
      $t$(SELECT COUNT(*) FROM task_finances WHERE is_prospect = true AND (sales_confirmed IS NULL OR sales_confirmed = false))$t$,
      $t$((SELECT COUNT(*) FROM task_finances WHERE NOT moved AND is_prospect = true AND (sales_confirmed IS NULL OR sales_confirmed = false)) + (SELECT COALESCE(SUM(negotiations), 0) FROM xo))$t$);
    PERFORM pg_temp.cht_patch(fn,
      $t$(SELECT COALESCE(SUM(sales_value), 0) FROM task_finances WHERE is_prospect = true AND (sales_confirmed IS NULL OR sales_confirmed = false))$t$,
      $t$((SELECT COALESCE(SUM(sales_value), 0) FROM task_finances WHERE NOT moved AND is_prospect = true AND (sales_confirmed IS NULL OR sales_confirmed = false)) + (SELECT COALESCE(SUM(sales_value), 0) FROM xo))$t$);
  END LOOP;

  -- Desempenho por vendedor
  fn := 'public.get_performance_by_seller_v2(date,date,uuid,uuid)'::regprocedure;
  PERFORM pg_temp.cht_patch(fn, $t$  sales_tasks AS (
    SELECT DISTINCT s.rid, s.filial_id, t.id AS task_id,
           t.sales_value, t.partial_sales_value, t.sales_type, t.sales_confirmed
    FROM scoped s JOIN public.tasks t ON t.id = s.task_id
  ),$t$, $t$  sales_tasks AS (
    SELECT DISTINCT s.rid, s.filial_id, t.id AS task_id,
           t.sales_value, t.partial_sales_value, private.cht_sale_type(t.sales_type, t.id) AS sales_type, t.sales_confirmed
    FROM scoped s JOIN public.tasks t ON t.id = s.task_id
    UNION ALL
    SELECT x.seller_id, x.filial_id, x.task_id, x.amount, x.amount,
           CASE WHEN x.closing THEN 'ganho' ELSE 'parcial' END, true
    FROM private.cht_period_sales(p_start_date, p_end_date) x
    WHERE (cardinality(v_filiais) = 0 OR x.filial_id = ANY(v_filiais))
      AND (v_target IS NULL OR x.seller_id = v_target)
      AND (v_is_manager OR x.seller_id = public.resolve_primary_user_id(v_uid) OR (v_is_supervisor AND x.filial_id = ANY(v_filiais)))
  ),$t$);
  PERFORM pg_temp.cht_patch(fn, $t$  SELECT a.rid, p.name, a.filial_id, f.nome,
         a.total_activities, a.visitas, a.ligacoes, a.checklists, a.prospections, a.unique_clients,$t$,
    $t$  SELECT k.rid, p.name, k.filial_id, f.nome,
         COALESCE(a.total_activities, 0), COALESCE(a.visitas, 0), COALESCE(a.ligacoes, 0),
         COALESCE(a.checklists, 0), COALESCE(a.prospections, 0), COALESCE(a.unique_clients, 0),$t$);
  PERFORM pg_temp.cht_patch(fn, $t$  FROM acts a
  LEFT JOIN sales sa ON sa.rid = a.rid AND sa.filial_id IS NOT DISTINCT FROM a.filial_id
  LEFT JOIN public.profiles p ON p.user_id = a.rid
  LEFT JOIN public.filiais f ON f.id = a.filial_id
  ORDER BY a.total_activities DESC;$t$, $t$  FROM (SELECT ak.rid, ak.filial_id FROM acts ak UNION SELECT sk.rid, sk.filial_id FROM sales sk) k
  LEFT JOIN acts a ON a.rid = k.rid AND a.filial_id IS NOT DISTINCT FROM k.filial_id
  LEFT JOIN sales sa ON sa.rid = k.rid AND sa.filial_id IS NOT DISTINCT FROM k.filial_id
  LEFT JOIN public.profiles p ON p.user_id = k.rid
  LEFT JOIN public.filiais f ON f.id = k.filial_id
  ORDER BY COALESCE(a.total_activities, 0) DESC;$t$);

  -- Desempenho por filial
  fn := 'public.get_performance_by_filial_v2(date,date,uuid,uuid)'::regprocedure;
  PERFORM pg_temp.cht_patch(fn, $t$  finance AS (
    SELECT tf.filial_id, t.sales_value, t.partial_sales_value, t.sales_type, t.sales_confirmed
    FROM scoped tf JOIN public.tasks t ON t.id = tf.task_id
  )$t$, $t$  finance AS (
    SELECT tf.filial_id, t.sales_value, t.partial_sales_value, private.cht_sale_type(t.sales_type, t.id) AS sales_type, t.sales_confirmed
    FROM scoped tf JOIN public.tasks t ON t.id = tf.task_id
    UNION ALL
    SELECT x.filial_id, sum(x.amount), sum(x.amount),
           CASE WHEN bool_or(x.closing) THEN 'ganho' ELSE 'parcial' END, true
    FROM private.cht_period_sales(p_start_date, p_end_date) x
    WHERE (p_responsible_user_id IS NULL OR x.seller_id = public.resolve_primary_user_id(p_responsible_user_id))
      AND (cardinality(v_filiais) = 0 OR x.filial_id = ANY(v_filiais))
      AND (v_is_manager OR x.seller_id = public.resolve_primary_user_id(v_uid) OR (v_is_supervisor AND x.filial_id = ANY(v_filiais)))
    GROUP BY x.filial_id, x.task_id, x.opportunity_id
  )$t$);

  -- Filial com venda no período, mesmo sem atividade nele, também aparece.
  PERFORM pg_temp.cht_patch(fn, $t$    COUNT(*)::bigint,
    COUNT(*) FILTER (WHERE s.activity_type::text = 'visita')::bigint,$t$, $t$    COUNT(s.id)::bigint,
    COUNT(*) FILTER (WHERE s.activity_type::text = 'visita')::bigint,$t$);
  PERFORM pg_temp.cht_patch(fn, $t$  FROM scoped s
  LEFT JOIN public.filiais f ON f.id = s.filial_id$t$, $t$  FROM (SELECT sc.id, sc.filial_id, sc.activity_type, sc.client_key FROM scoped sc
        UNION ALL
        SELECT DISTINCT NULL::uuid, fx.filial_id, NULL::public.followup_activity_type, NULL::text
        FROM finance fx
        WHERE fx.filial_id IS NOT NULL
          AND NOT EXISTS (SELECT 1 FROM scoped s2 WHERE s2.filial_id = fx.filial_id)) s
  LEFT JOIN public.filiais f ON f.id = s.filial_id$t$);

  -- Análise Gerencial: resumo por vendedor
  fn := 'public.get_management_seller_summary(date,date,uuid,text,uuid,text[],text,text)'::regprocedure;
  PERFORM pg_temp.cht_patch(fn,
    $t$SELECT DISTINCT public.resolve_primary_user_id(t.created_by) AS seller_id, t.id AS task_id
    FROM tasks t$t$,
    $t$SELECT DISTINCT public.resolve_primary_user_id(t.created_by) AS seller_id, t.id AS task_id, true AS own
    FROM tasks t$t$);
  PERFORM pg_temp.cht_patch(fn, $t$        OR t.created_by = v_user_id
      )
  ),
  comm AS ($t$, $t$        OR t.created_by = v_user_id
      )
    UNION ALL
    SELECT DISTINCT x.seller_id, x.task_id, false
    FROM private.cht_period_sales(p_start_date, p_end_date) x
    JOIN profiles px ON px.user_id = x.seller_id
    WHERE public.client_filter_match(p_client_code, p_client_name, x.client_code, x.client_name)
      AND (p_filial_id IS NULL OR px.filial_id = p_filial_id)
      AND (v_seller IS NULL OR x.seller_id = v_seller)
      AND (v_is_admin OR v_is_manager
           OR (v_is_supervisor AND px.filial_id = ANY (public.get_user_filial_ids(v_user_id)))
           OR x.seller_id = public.resolve_primary_user_id(v_user_id))
  ),
  comm AS ($t$);
  PERFORM pg_temp.cht_patch(fn, $t$      COALESCE(SUM(o.valor_total_oportunidade), 0) AS oportunidade_gerada,
      COALESCE(SUM(o.valor_venda_fechada), 0) AS valor_convertido$t$,
    $t$      COALESCE(SUM(o.valor_total_oportunidade) FILTER (WHERE ct.own), 0) AS oportunidade_gerada,
      COALESCE(SUM(private.cht_opp_seller_sold(o.id, ct.task_id, o.valor_venda_fechada, ct.seller_id, ct.own, p_start_date, p_end_date)), 0) AS valor_convertido$t$);
  -- Vendedor com venda registrada no período aparece mesmo sem atividade no filtro.
  PERFORM pg_temp.cht_patch(fn, $t$    FROM ops o
  ),$t$, $t$    FROM (SELECT oo.* FROM ops oo
          UNION ALL
          SELECT DISTINCT x.seller_id, px.filial_id, 0::bigint, 0::bigint, 0::bigint, 0::bigint, 0::bigint, NULL::timestamptz
          FROM private.cht_period_sales(p_start_date, p_end_date) x
          JOIN profiles px ON px.user_id = x.seller_id
          WHERE public.client_filter_match(p_client_code, p_client_name, x.client_code, x.client_name)
            AND (p_filial_id IS NULL OR px.filial_id = p_filial_id)
            AND (v_seller IS NULL OR x.seller_id = v_seller)
            AND (v_is_admin OR v_is_manager
                 OR (v_is_supervisor AND px.filial_id = ANY (public.get_user_filial_ids(v_user_id)))
                 OR x.seller_id = public.resolve_primary_user_id(v_user_id))
            AND NOT EXISTS (SELECT 1 FROM ops o2 WHERE o2.seller_id = x.seller_id)) o
  ),$t$);

  -- Análise Gerencial: detalhe por cliente
  fn := 'public.get_management_client_details(date,date,uuid,text,uuid,text[],text,text)'::regprocedure;
  PERFORM pg_temp.cht_patch(fn, $t$      t.id AS task_id
    FROM tasks t
    WHERE (p_start_date IS NULL OR t.start_date >= p_start_date)
      AND (p_end_date IS NULL OR t.start_date <= p_end_date) AND public.client_filter_match(p_client_code, p_client_name, t.clientcode, t.client)
  ),$t$, $t$      t.id AS task_id, true AS own
    FROM tasks t
    WHERE (p_start_date IS NULL OR t.start_date >= p_start_date)
      AND (p_end_date IS NULL OR t.start_date <= p_end_date) AND public.client_filter_match(p_client_code, p_client_name, t.clientcode, t.client)
    UNION ALL
    SELECT DISTINCT COALESCE(NULLIF(x.client_code,''), LOWER(TRIM(x.client_name))), x.seller_id, x.task_id, false
    FROM private.cht_period_sales(p_start_date, p_end_date) x
    WHERE public.client_filter_match(p_client_code, p_client_name, x.client_code, x.client_name)
  ),$t$);
  PERFORM pg_temp.cht_patch(fn, $t$      COALESCE(SUM(o.valor_total_oportunidade), 0) AS oportunidade_gerada,
      COALESCE(SUM(o.valor_venda_fechada), 0) AS valor_convertido,$t$,
    $t$      COALESCE(SUM(o.valor_total_oportunidade) FILTER (WHERE ct.own), 0) AS oportunidade_gerada,
      COALESCE(SUM(private.cht_opp_seller_sold(o.id, ct.task_id, o.valor_venda_fechada, ct.seller_id, ct.own, p_start_date, p_end_date)), 0) AS valor_convertido,$t$);
  -- Cliente e vendedor com venda registrada no período aparecem mesmo sem atividade no filtro.
  PERFORM pg_temp.cht_patch(fn, $t$    FROM ops o
  ),$t$, $t$    FROM (SELECT oo.* FROM ops oo
          UNION ALL
          SELECT DISTINCT COALESCE(NULLIF(x.client_code,''), LOWER(TRIM(x.client_name))), x.client_name, x.seller_id, px.filial_id,
                 0::bigint, 0::bigint, 0::bigint, 0::bigint, NULL::timestamptz
          FROM private.cht_period_sales(p_start_date, p_end_date) x
          JOIN profiles px ON px.user_id = x.seller_id
          WHERE public.client_filter_match(p_client_code, p_client_name, x.client_code, x.client_name)
            AND (p_filial_id IS NULL OR px.filial_id = p_filial_id)
            AND (v_seller IS NULL OR x.seller_id = v_seller)
            AND (v_is_admin OR v_is_manager
                 OR (v_is_supervisor AND px.filial_id = ANY (public.get_user_filial_ids(v_user_id)))
                 OR x.seller_id = public.resolve_primary_user_id(v_user_id))
            AND NOT EXISTS (SELECT 1 FROM ops o2
                             WHERE o2.seller_id = x.seller_id
                               AND o2.client_key = COALESCE(NULLIF(x.client_code,''), LOWER(TRIM(x.client_name))))) o
  ),$t$);

  -- Meu Dia: retornos e próximas ações pendentes ficam só com o responsável atual
  FOREACH fn IN ARRAY ARRAY[
    'public.my_day_summary_build(uuid,text,uuid[])'::regprocedure,
    'public.my_day_details_build(uuid,text,text,integer,integer,uuid[])'::regprocedure]
  LOOP
    PERFORM pg_temp.cht_patch(fn,
      $t$f.responsible_user_id = p_user_id AND (p_filial_ids IS NULL OR f.filial_id=ANY(p_filial_ids))$t$,
      $t$((f.responsible_user_id = p_user_id AND NOT private.cht_moved(f.task_id, p_user_id)) OR f.task_id = ANY ((SELECT private.cht_tasks_of(p_user_id))::uuid[])) AND (p_filial_ids IS NULL OR f.filial_id=ANY(p_filial_ids))$t$);
    PERFORM pg_temp.cht_patch(fn,
      $t$t.created_by = p_user_id AND (p_filial_ids IS NULL OR lower(trim(t.filial)) IN (SELECT lower(trim(fi.nome)) FROM public.filiais fi WHERE fi.id=ANY(p_filial_ids)))$t$,
      $t$((t.created_by = p_user_id AND NOT private.cht_moved(t.id, p_user_id)) OR t.id = ANY ((SELECT private.cht_tasks_of(p_user_id))::uuid[])) AND (p_filial_ids IS NULL OR lower(trim(t.filial)) IN (SELECT lower(trim(fi.nome)) FROM public.filiais fi WHERE fi.id=ANY(p_filial_ids)))$t$);
  END LOOP;

  -- Meu Dia: abrir o detalhe de uma pendência recebida
  fn := 'private.get_my_day_activity_detail(uuid,text,uuid,uuid,uuid[])'::regprocedure;
  PERFORM pg_temp.cht_patch(fn,
    $t$WHERE f.id=p_id AND f.responsible_user_id=t.user_id;$t$,
    $t$WHERE f.id=p_id AND (f.responsible_user_id=t.user_id OR f.task_id = ANY (private.cht_tasks_of(t.user_id)));$t$);
  PERFORM pg_temp.cht_patch(fn,
    $t$WHERE k.id=p_id AND k.created_by=t.user_id;$t$,
    $t$WHERE k.id=p_id AND (k.created_by=t.user_id OR k.id = ANY (private.cht_tasks_of(t.user_id)));$t$);

  -- Meu Dia: painel da equipe
  fn := 'private.get_my_day_team_summary(uuid,text,uuid,uuid[])'::regprocedure;
  PERFORM pg_temp.cht_patch(fn,
    $t$FROM ids i JOIN public.tasks t ON t.created_by=i.raw_id$t$,
    $t$FROM (SELECT i0.member_id, false AS recv, private.cht_moved(t0.id, i0.raw_id) AS moved,
                 t0.id, t0.status, t0.task_type, t0.start_date, t0.next_action_date, t0.filial
          FROM ids i0 JOIN public.tasks t0 ON t0.created_by=i0.raw_id
          UNION ALL
          SELECT i0.member_id, true, false, t0.id, t0.status, t0.task_type, t0.start_date, t0.next_action_date, t0.filial
          FROM ids i0 JOIN public.task_commercial_responsibles r0 ON r0.responsible_user_id=i0.raw_id AND r0.ended_at IS NULL
          JOIN public.tasks t0 ON t0.id=r0.task_id
          WHERE NOT EXISTS (SELECT 1 FROM ids i1 WHERE i1.member_id=i0.member_id AND i1.raw_id=t0.created_by)) t
    CROSS JOIN LATERAL (SELECT t.member_id) i$t$);
  PERFORM pg_temp.cht_patch(fn,
    $t$count(*) FILTER(WHERE COALESCE(t.status,'pending') IN('closed','completed') AND$t$,
    $t$count(*) FILTER(WHERE NOT t.recv AND COALESCE(t.status,'pending') IN('closed','completed') AND$t$, 5);
  PERFORM pg_temp.cht_patch(fn,
    $t$count(*) FILTER(WHERE t.next_action_date IS NOT NULL AND$t$,
    $t$count(*) FILTER(WHERE NOT t.moved AND t.next_action_date IS NOT NULL AND$t$, 2);
  PERFORM pg_temp.cht_patch(fn,
    $t$FROM ids i JOIN public.task_followups f2 ON f2.responsible_user_id=i.raw_id$t$,
    $t$FROM (SELECT i0.member_id, g0.task_id, g0.followup_status, g0.next_return_date, g0.filial_id
          FROM ids i0 JOIN public.task_followups g0 ON g0.responsible_user_id=i0.raw_id
          WHERE NOT private.cht_moved(g0.task_id, i0.raw_id)
          UNION ALL
          SELECT i0.member_id, g0.task_id, g0.followup_status, g0.next_return_date, g0.filial_id
          FROM ids i0 JOIN public.task_commercial_responsibles r0 ON r0.responsible_user_id=i0.raw_id AND r0.ended_at IS NULL
          JOIN public.task_followups g0 ON g0.task_id=r0.task_id
          WHERE NOT EXISTS (SELECT 1 FROM ids i1 WHERE i1.member_id=i0.member_id AND i1.raw_id=g0.responsible_user_id)) f2
    CROSS JOIN LATERAL (SELECT f2.member_id) i$t$);

  -- Correção indicada pelo gestor: atualiza também as quantidades de referência
  -- (o que já estava vendido quando o responsável atual recebeu a negociação).
  fn := 'private.cht_correct_sale(uuid,numeric,jsonb)'::regprocedure;
  PERFORM pg_temp.cht_patch(fn, $t$  v_qty numeric;
BEGIN$t$, $t$  v_qty numeric;
  v_old numeric;
BEGIN$t$);
  PERFORM pg_temp.cht_patch(fn, $t$      v_qty := (p_items ->> k)::numeric;
      UPDATE public.opportunity_items i$t$, $t$      v_qty := (p_items ->> k)::numeric;
      SELECT i.qtd_vendida INTO v_old FROM public.opportunity_items i WHERE i.id = k::uuid AND i.opportunity_id = v_op.id;
      UPDATE public.opportunity_items i$t$);
  PERFORM pg_temp.cht_patch(fn, $t$        RAISE EXCEPTION 'Item inválido ou quantidade vendida fora do que foi ofertado' USING ERRCODE = '22023';
      END IF;$t$, $t$        RAISE EXCEPTION 'Item inválido ou quantidade vendida fora do que foi ofertado' USING ERRCODE = '22023';
      END IF;
      -- Venda de quem veio antes: a referência acompanha a correção.
      -- Venda do próprio responsável atual: a referência só não pode passar do novo total.
      UPDATE public.task_commercial_responsibles r
         SET sold_baseline = jsonb_set(r.sold_baseline, ARRAY[k], to_jsonb(
               CASE WHEN r.responsible_user_id = v_cr.seller_id
                    THEN LEAST(COALESCE((r.sold_baseline ->> k)::numeric, 0), v_qty)
                    ELSE LEAST(GREATEST(COALESCE((r.sold_baseline ->> k)::numeric, 0) + (v_qty - COALESCE(v_old, 0)), 0), v_qty)
               END), true)
       WHERE r.task_id = v_cr.task_id AND r.ended_at IS NULL;$t$);
END $do$;

DROP FUNCTION pg_temp.cht_patch(regprocedure, text, text, integer);
