-- Meus Clientes — etapa 1, versão 3 (somente leitura; nenhuma tabela criada ou alterada)
-- Reaproveita: permissões por cargo e filial (principal e adicionais ativas), vínculo de contas,
-- histórico recebido (cht_in_history), pendências (cht_open_tasks), vendas por vendedor e data (cht_period_sales,
-- cht_transferred, cht_legacy_sold), cadastro oficial (clients_master)
-- e a regra de acesso do RAC/POPS (rac_caller_ok, rac_is_global, rac_effective_filiais).

-- Código oficial: só os dígitos iniciais, sem zeros à esquerda (mesma forma do cadastro oficial).
CREATE OR REPLACE FUNCTION private.mc_code(p text)
RETURNS text LANGUAGE sql IMMUTABLE SET search_path TO 'public', 'pg_temp'
AS $function$ SELECT NULLIF(ltrim(substring(btrim(COALESCE(p, '')) from '^[0-9]+'), '0'), '') $function$;

-- Nome na mesma forma do cadastro oficial (maiúsculas, sem acentos e sem pontuação).
CREATE OR REPLACE FUNCTION private.mc_name_norm(p text)
RETURNS text LANGUAGE sql STABLE SET search_path TO 'public', 'extensions', 'pg_temp'
AS $function$ SELECT NULLIF(btrim(regexp_replace(upper(unaccent(COALESCE(p, ''))), '[^A-Z0-9]+', ' ', 'g')), '') $function$;

-- Identificação do cliente: código oficial; sem código, o nome só vira código quando o cadastro oficial
-- tem um único cliente com esse nome; caso contrário fica identificado apenas pelo nome.
CREATE OR REPLACE FUNCTION private.mc_key(p_code text, p_name text)
RETURNS text LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public', 'extensions', 'pg_temp'
AS $function$
  SELECT COALESCE(
    'c:' || private.mc_code(p_code),
    (SELECT 'c:' || min(m.client_code_norm)
       FROM public.clients_master m
      WHERE m.client_name_norm = private.mc_name_norm(p_name) AND m.active AND NOT m.name_conflict
     HAVING count(*) = 1),
    'n:' || lower(private.mc_name_norm(p_name)))
$function$;

-- Quem está consultando e o que pode ver.
CREATE OR REPLACE FUNCTION private.mc_ctx(p_filial_ids uuid[], p_seller uuid)
RETURNS TABLE(mgr boolean, sup boolean, mine uuid[], sellers uuid[], view_fil text[], filter_fil text[],
              rac_ok boolean, rac_all boolean, rac_fil uuid[], focus_fil uuid[])
LANGUAGE plpgsql STABLE SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE
  v_uid uuid := auth.uid();
  v_me uuid;
  v_primary uuid;
BEGIN
  IF v_uid IS NULL OR NOT public.is_active_approved_user() THEN
    RAISE EXCEPTION 'Acesso negado' USING ERRCODE = '42501';
  END IF;
  mgr := private.cht_is_manager();
  sup := NOT mgr AND public.has_role(v_uid, 'supervisor'::public.app_role);
  v_me := public.resolve_primary_user_id(v_uid);
  -- Contas do próprio usuário (principal e vinculadas).
  SELECT array_agg(DISTINCT q.x) INTO mine
    FROM (SELECT v_uid AS x UNION SELECT v_me
          UNION SELECT l.alias_user_id FROM public.user_account_links l WHERE l.primary_user_id = v_me) q;
  -- Filtro de vendedor: só gerente, administrador e supervisor escolhem; os demais veem sempre os próprios clientes.
  IF mgr OR sup THEN
    IF p_seller IS NOT NULL THEN
      v_primary := public.resolve_primary_user_id(p_seller);
      SELECT array_agg(DISTINCT q.x) INTO sellers
        FROM (SELECT p_seller AS x UNION SELECT v_primary
              UNION SELECT l.alias_user_id FROM public.user_account_links l WHERE l.primary_user_id = v_primary) q;
    END IF;
  ELSE
    v_primary := v_me;
    sellers := mine;
  END IF;
  -- Supervisor: somente as filiais principal e adicionais ativas.
  IF sup THEN view_fil := private.cht_viewer_filiais(); END IF;
  -- Filtro de filial (apenas restringe; nunca amplia).
  IF p_filial_ids IS NOT NULL THEN
    SELECT COALESCE(array_agg(LOWER(TRIM(f.nome))), '{}'::text[]) INTO filter_fil
      FROM public.filiais f WHERE f.id = ANY (p_filial_ids);
  END IF;
  -- RAC e POPs: mesma regra do módulo RAC (cargo e filiais autorizadas).
  rac_ok := private.rac_caller_ok();
  rac_all := private.rac_is_global();
  rac_fil := CASE WHEN rac_ok THEN private.rac_effective_filiais(NULL, NULL) ELSE '{}'::uuid[] END;
  -- Máquinas em foco não têm responsável individual: com vendedor escolhido, valem as filiais dele quando é RAC/CPA/CSA.
  IF sellers IS NOT NULL THEN
    focus_fil := CASE WHEN public.has_role(v_primary, 'rac'::public.app_role) OR public.has_role(v_primary, 'cpa'::public.app_role)
                        OR public.has_role(v_primary, 'csa'::public.app_role)
                      THEN COALESCE(public.get_user_filial_ids_internal(v_primary), '{}'::uuid[]) ELSE '{}'::uuid[] END;
  END IF;
  RETURN NEXT;
END $function$;

-- Atividades que o usuário pode consultar, com a identificação do cliente.
CREATE OR REPLACE FUNCTION private.mc_tasks(p_filial_ids uuid[], p_seller uuid)
RETURNS TABLE(task_id uuid, ckey text, author_id uuid, holder_id uuid, received boolean)
LANGUAGE plpgsql STABLE SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE c record;
BEGIN
  SELECT * INTO c FROM private.mc_ctx(p_filial_ids, p_seller);
  RETURN QUERY
  SELECT s.id, s.k, s.created_by,
         -- Com quem o histórico está hoje, quando não é o autor.
         CASE WHEN s.holder IS DISTINCT FROM s.created_by THEN s.holder END,
         -- "Recebido": vale para o vendedor consultado (o próprio usuário ou o escolhido pelo gestor).
         COALESCE(s.holder = ANY (c.sellers) AND NOT (s.created_by = ANY (c.sellers)), false)
  FROM (
    SELECT t.id, t.created_by, h.current_holder_id AS holder, private.mc_key(t.clientcode, t.client) AS k
    FROM public.tasks t
    LEFT JOIN LATERAL (
      SELECT tr.current_holder_id
        FROM public.commercial_history_transfers tr
       WHERE tr.origin_user_id = t.created_by
         AND private.cht_in_history(tr.origin_user_id, tr.created_at, tr.period_start, tr.scope_from, tr.scope_to,
                                    tr.scope_filial_id, t.created_at, t.start_date, t.filial)
       ORDER BY tr.created_at DESC
       LIMIT 1) h ON true
    WHERE (c.filter_fil IS NULL OR LOWER(TRIM(COALESCE(t.filial, ''))) = ANY (c.filter_fil))
      -- Supervisor: sempre e somente as filiais autorizadas, inclusive nas atividades próprias e recebidas.
      AND (c.mgr
           OR (c.sup AND LOWER(TRIM(COALESCE(t.filial, ''))) = ANY (c.view_fil))
           OR (NOT c.sup AND (t.created_by = ANY (c.mine) OR h.current_holder_id = ANY (c.mine))))
      AND (c.sellers IS NULL OR t.created_by = ANY (c.sellers) OR h.current_holder_id = ANY (c.sellers))
  ) s
  WHERE s.k IS NOT NULL;
END $function$;

-- Todas as execuções de POP que o usuário pode consultar (com ou sem oportunidade RAC): uma linha por execução real.
-- A execução não guarda autor próprio; o autor é quem executou o POP da máquina (pops_machines.executed_by).
-- Máquina atendida sem execução registrada entra uma única vez, com a data de atendimento da própria máquina.
CREATE OR REPLACE FUNCTION private.mc_pops(p_filial_ids uuid[], p_seller uuid)
RETURNS TABLE(exec_id uuid, machine_id uuid, ckey text, client_name text, client_code text, executed_on date,
              executed_at timestamptz, service text, os_number text, model text, serial text, filial_id uuid,
              executed_by uuid, rac_id uuid)
LANGUAGE plpgsql STABLE SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE c record;
BEGIN
  SELECT * INTO c FROM private.mc_ctx(p_filial_ids, p_seller);
  IF NOT c.rac_ok THEN RETURN; END IF;
  RETURN QUERY
  SELECT x.exec_id, x.id, x.k, x.cname, private.mc_code(x.ccode), (x.at AT TIME ZONE 'America/Sao_Paulo')::date, x.at,
         x.service, x.os, x.pops_model, x.pops_serial, x.pops_filial_id, x.executed_by, x.rac_id
  FROM (
    SELECT COALESCE(e.id, pm.id) AS exec_id, pm.id, pm.pops_model, pm.pops_serial, pm.pops_filial_id, pm.executed_by,
           COALESCE(e.executed_at, pm.executed_at) AS at,
           COALESCE(e.os_number, pm.os_number) AS os,
           sv.name::text AS service, r.id AS rac_id,
           COALESCE(NULLIF(btrim(ce.client_code), ''), NULLIF(btrim(r.client_code), '')) AS ccode,
           COALESCE(NULLIF(btrim(ce.client_name), ''), NULLIF(btrim(r.client_name), ''), NULLIF(btrim(pm.pops_client_name), '')) AS cname,
           private.mc_key(COALESCE(NULLIF(btrim(ce.client_code), ''), NULLIF(btrim(r.client_code), '')),
                          COALESCE(NULLIF(btrim(ce.client_name), ''), NULLIF(btrim(r.client_name), ''), NULLIF(btrim(pm.pops_client_name), ''))) AS k
    FROM public.pops_machines pm
    LEFT JOIN public.rac_pop_executions e ON e.pops_machine_id = pm.id
    LEFT JOIN public.client_equipment ce ON ce.id = pm.equipment_id
    LEFT JOIN LATERAL (SELECT r1.id, r1.client_code, r1.client_name, r1.responsible_user_id
                         FROM public.rac_opportunities r1
                        WHERE r1.is_test IS NOT TRUE
                          AND (r1.source_pop_execution_id = e.id
                               OR (r1.source_pop_execution_id IS NULL AND r1.source_pops_machine_id = pm.id))
                        ORDER BY r1.created_at LIMIT 1) r ON true
    LEFT JOIN public.pops_services sv ON sv.id = COALESCE(e.service_id, pm.final_service_id)
    WHERE (pm.status::text = 'servicada' OR e.id IS NOT NULL)
      AND (c.rac_all OR pm.pops_filial_id = ANY (c.rac_fil))
      AND (p_filial_ids IS NULL OR pm.pops_filial_id = ANY (p_filial_ids))
      AND (c.sellers IS NULL OR pm.executed_by = ANY (c.sellers) OR r.responsible_user_id = ANY (c.sellers))
  ) x
  WHERE x.k IS NOT NULL AND x.at IS NOT NULL;
END $function$;

-- Lista de clientes (atividades e POPs do período).
CREATE OR REPLACE FUNCTION private.mc_list(p_start date, p_end date, p_filial_ids uuid[], p_seller uuid,
                                           p_search text, p_limit integer, p_offset integer)
RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE
  v_s text := NULLIF(lower(trim(COALESCE(p_search, ''))), '');
  v_sc text := private.mc_code(p_search);
  v_limit integer := LEAST(GREATEST(COALESCE(p_limit, 50), 1), 200);
  v_offset integer := GREATEST(COALESCE(p_offset, 0), 0);
  v_total integer;
  v_rows jsonb;
BEGIN
  WITH k AS (
    SELECT m.ckey, m.received, t.task_type AS kind, t.start_date AS d, NULLIF(btrim(t.client), '') AS name
      FROM private.mc_tasks(p_filial_ids, p_seller) m
      JOIN public.tasks t ON t.id = m.task_id
     WHERE (p_start IS NULL OR t.start_date >= p_start) AND (p_end IS NULL OR t.start_date <= p_end)
    UNION ALL
    SELECT p.ckey, false, 'pop', p.executed_on, p.client_name
      FROM private.mc_pops(p_filial_ids, p_seller) p
     WHERE (p_start IS NULL OR p.executed_on >= p_start) AND (p_end IS NULL OR p.executed_on <= p_end)
  ), agg AS (
    SELECT k.ckey,
           (array_agg(k.name ORDER BY (k.kind = 'pop'), k.d DESC NULLS LAST) FILTER (WHERE k.name IS NOT NULL))[1] AS typed_name,
           count(*) FILTER (WHERE k.kind IN ('visita', 'prospection', 'technical_visit')) AS visitas,
           count(*) FILTER (WHERE k.kind = 'ligacao') AS ligacoes,
           count(*) FILTER (WHERE k.kind = 'checklist') AS checklists,
           count(*) FILTER (WHERE k.kind <> 'pop') AS atividades,
           count(*) FILTER (WHERE k.kind = 'pop') AS pops,
           max(k.d) FILTER (WHERE k.kind <> 'pop') AS ultimo_contato,
           max(k.d) FILTER (WHERE k.kind = 'pop') AS ultimo_pop,
           count(*) FILTER (WHERE k.received) AS recebidas,
           bool_or(v_s IS NOT NULL AND position(v_s IN lower(COALESCE(k.name, ''))) > 0) AS name_hit
      FROM k GROUP BY k.ckey
  ), f AS (
    SELECT a.ckey, COALESCE(cm.client_name, a.typed_name) AS client_name,
           CASE WHEN a.ckey LIKE 'c:%' THEN substr(a.ckey, 3) END AS client_code,
           (cm.client_code_norm IS NOT NULL) AS oficial,
           a.visitas, a.ligacoes, a.checklists, a.atividades, a.pops, a.ultimo_contato, a.ultimo_pop, a.recebidas,
           GREATEST(a.ultimo_contato, a.ultimo_pop) AS ordem
      FROM agg a
      LEFT JOIN public.clients_master cm ON a.ckey LIKE 'c:%' AND cm.client_code_norm = substr(a.ckey, 3)
     WHERE v_s IS NULL OR a.name_hit
        OR position(v_s IN lower(COALESCE(cm.client_name, ''))) > 0
        OR (a.ckey LIKE 'c:%' AND (position(v_s IN substr(a.ckey, 3)) > 0 OR (v_sc IS NOT NULL AND position(v_sc IN substr(a.ckey, 3)) > 0)))
  ), page AS (
    SELECT * FROM f ORDER BY ordem DESC NULLS LAST, ckey LIMIT v_limit OFFSET v_offset
  )
  SELECT (SELECT count(*)::int FROM f),
         COALESCE((SELECT jsonb_agg(to_jsonb(pg) - 'ordem' ORDER BY pg.ordem DESC NULLS LAST, pg.ckey) FROM page pg), '[]'::jsonb)
    INTO v_total, v_rows;
  RETURN jsonb_build_object('total', v_total, 'limit', v_limit, 'offset', v_offset, 'rows', v_rows);
END $function$;

-- Vendedores disponíveis no filtro (só para quem pode escolher vendedor).
CREATE OR REPLACE FUNCTION private.mc_sellers(p_filial_ids uuid[])
RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE c record; v jsonb;
BEGIN
  SELECT * INTO c FROM private.mc_ctx(p_filial_ids, NULL);
  IF NOT (c.mgr OR c.sup) THEN RETURN '[]'::jsonb; END IF;
  SELECT COALESCE(jsonb_agg(jsonb_build_object('id', p.user_id, 'name', p.name,
                                               'active', p.employment_status::text = 'active') ORDER BY p.name), '[]'::jsonb)
    INTO v
    FROM (SELECT DISTINCT public.resolve_primary_user_id(u.id) AS id
            FROM (SELECT m.author_id AS id FROM private.mc_tasks(p_filial_ids, NULL) m
                  UNION
                  SELECT m.holder_id FROM private.mc_tasks(p_filial_ids, NULL) m WHERE m.holder_id IS NOT NULL
                  UNION
                  SELECT p.executed_by FROM private.mc_pops(p_filial_ids, NULL) p WHERE p.executed_by IS NOT NULL) u) a
    JOIN public.profiles p ON p.user_id = a.id;
  RETURN v;
END $function$;

-- Detalhe do cliente: resultados do período (interações, negociações originadas, vendido no período, POPs, RAC)
-- e pendências atuais, separados.
CREATE OR REPLACE FUNCTION private.mc_detail(p_key text, p_start date, p_end date, p_filial_ids uuid[], p_seller uuid)
RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE
  c record;
  v_all uuid[];
  v_ids uuid[];
  v_holders jsonb;
  v_received uuid[];
  v_has_pop boolean;
  v_code text;
  v_name text;
  v_oficial boolean := false;
  v_int jsonb; v_neg jsonb; v_sales jsonb; v_pops jsonb; v_rac jsonb;
  v_ptasks jsonb; v_prac jsonb; v_pfocus jsonb;
BEGIN
  IF NULLIF(trim(COALESCE(p_key, '')), '') IS NULL THEN
    RAISE EXCEPTION 'Cliente não informado' USING ERRCODE = '22023';
  END IF;
  SELECT * INTO c FROM private.mc_ctx(p_filial_ids, p_seller);

  SELECT COALESCE(array_agg(m.task_id), '{}'::uuid[]),
         COALESCE(jsonb_object_agg(m.task_id::text, m.holder_id) FILTER (WHERE m.holder_id IS NOT NULL), '{}'::jsonb),
         COALESCE(array_agg(m.task_id) FILTER (WHERE m.received), '{}'::uuid[])
    INTO v_all, v_holders, v_received
    FROM private.mc_tasks(p_filial_ids, p_seller) m WHERE m.ckey = p_key;
  SELECT EXISTS (SELECT 1 FROM private.mc_pops(p_filial_ids, p_seller) p WHERE p.ckey = p_key) INTO v_has_pop;
  IF cardinality(v_all) = 0 AND NOT v_has_pop THEN
    RETURN jsonb_build_object('client', NULL, 'interactions', '[]'::jsonb, 'negotiations', '[]'::jsonb,
                              'period_sales', '[]'::jsonb, 'pops', '[]'::jsonb,
                              'rac', '[]'::jsonb,
                              'pending', jsonb_build_object('tasks', '[]'::jsonb, 'rac', '[]'::jsonb, 'pops_focus', '[]'::jsonb));
  END IF;
  SELECT COALESCE(array_agg(t.id), '{}'::uuid[]) INTO v_ids
    FROM public.tasks t
   WHERE t.id = ANY (v_all)
     AND (p_start IS NULL OR t.start_date >= p_start) AND (p_end IS NULL OR t.start_date <= p_end);

  v_code := CASE WHEN p_key LIKE 'c:%' THEN substr(p_key, 3) END;
  IF v_code IS NOT NULL THEN
    SELECT cm.client_name, true INTO v_name, v_oficial FROM public.clients_master cm WHERE cm.client_code_norm = v_code;
    v_oficial := COALESCE(v_oficial, false);
  END IF;
  IF v_name IS NULL THEN
    SELECT (array_agg(btrim(t.client) ORDER BY t.start_date DESC NULLS LAST) FILTER (WHERE COALESCE(btrim(t.client), '') <> ''))[1]
      INTO v_name FROM public.tasks t WHERE t.id = ANY (v_all);
  END IF;
  IF v_name IS NULL THEN
    SELECT p.client_name INTO v_name FROM private.mc_pops(p_filial_ids, p_seller) p
     WHERE p.ckey = p_key AND p.client_name IS NOT NULL ORDER BY p.executed_at DESC LIMIT 1;
  END IF;

  -- Resultados do período: interações.
  SELECT COALESCE(jsonb_agg(x.j ORDER BY x.d DESC NULLS LAST, x.id), '[]'::jsonb) INTO v_int
  FROM (
    SELECT t.id, t.start_date AS d, jsonb_build_object(
      'id', t.id, 'task_type', t.task_type, 'start_date', t.start_date, 'created_at', t.created_at,
      'filial', t.filial, 'property', t.property, 'status', t.status,
      'author_id', t.created_by, 'author_name', COALESCE(pa.name, t.responsible),
      'received', (t.id = ANY (v_received)), 'holder_name', ph.name,
      'observations', t.observations, 'prospect_notes', t.prospect_notes,
      'justification', t.prospect_notes_justification, 'contact_name', t.contact_name,
      'family_product', t.family_product, 'is_prospect', t.is_prospect,
      'sales_type', t.sales_type, 'sales_value', t.sales_value, 'partial_sales_value', t.partial_sales_value,
      'sales_confirmed', t.sales_confirmed,
      'next_action', t.next_action, 'next_action_date', t.next_action_date,
      'has_opportunity', EXISTS (SELECT 1 FROM public.opportunities o WHERE o.task_id = t.id),
      'products', COALESCE((
        SELECT jsonb_agg(jsonb_build_object('name', pr.name, 'category', pr.category, 'selected', pr.selected,
                 'quantity', pr.quantity, 'price', pr.price, 'observations', pr.observations,
                 'response_status', pr.response_status, 'response_notes', pr.response_notes) ORDER BY pr.name, pr.id)
          FROM public.products pr
         WHERE pr.task_id = t.id
           AND (pr.selected IS TRUE OR pr.response_status IS NOT NULL OR COALESCE(pr.response_notes, '') <> '')), '[]'::jsonb),
      'followups', COALESCE((
        SELECT jsonb_agg(jsonb_build_object('activity_date', fu.activity_date, 'next_return_date', fu.next_return_date,
                 'return_notes', fu.return_notes, 'status', fu.followup_status, 'notes', fu.notes) ORDER BY fu.activity_date, fu.id)
          FROM public.task_followups fu WHERE fu.task_id = t.id), '[]'::jsonb),
      'task_credits', COALESCE((
        SELECT jsonb_agg(jsonb_build_object('seller_name', ps.name, 'amount', cr.amount, 'sale_date', cr.sale_date,
                 'source', cr.source) ORDER BY cr.sale_date, cr.created_at)
          FROM public.commercial_sale_credits cr
          LEFT JOIN public.profiles ps ON ps.user_id = cr.seller_id
         WHERE cr.task_id = t.id AND cr.opportunity_id IS NULL), '[]'::jsonb)
    ) AS j
    FROM public.tasks t
    LEFT JOIN public.profiles pa ON pa.user_id = public.resolve_primary_user_id(t.created_by)
    LEFT JOIN public.profiles ph ON ph.user_id = (v_holders ->> t.id::text)::uuid
    WHERE t.id = ANY (v_ids)
  ) x;

  -- Negociações originadas no período (atividade no período): valores acumulados da negociação, com as vendas de cada vendedor.
  SELECT COALESCE(jsonb_agg(jsonb_build_object(
      'id', op.id, 'task_id', op.task_id, 'status', op.status,
      'ofertado', op.valor_total_oportunidade, 'vendido', op.valor_venda_fechada,
      'data_criacao', op.data_criacao, 'data_fechamento', op.data_fechamento,
      'author_name', COALESCE(pa.name, t.responsible), 'task_date', t.start_date, 'filial', t.filial,
      'items', COALESCE((
        SELECT jsonb_agg(jsonb_build_object('produto', i.produto, 'sku', i.sku, 'preco_unit', i.preco_unit,
                 'qtd_ofertada', i.qtd_ofertada, 'qtd_vendida', i.qtd_vendida,
                 'subtotal_ofertado', i.subtotal_ofertado, 'subtotal_vendido', i.subtotal_vendido) ORDER BY i.produto, i.id)
          FROM public.opportunity_items i WHERE i.opportunity_id = op.id), '[]'::jsonb),
      'credits', COALESCE((
        SELECT jsonb_agg(jsonb_build_object('seller_name', ps.name, 'amount', cr.amount, 'sale_date', cr.sale_date,
                 'source', cr.source) ORDER BY cr.sale_date, cr.created_at)
          FROM public.commercial_sale_credits cr
          LEFT JOIN public.profiles ps ON ps.user_id = cr.seller_id
         WHERE cr.opportunity_id = op.id), '[]'::jsonb)
    ) ORDER BY t.start_date DESC NULLS LAST, op.id), '[]'::jsonb) INTO v_neg
  FROM public.opportunities op
  JOIN public.tasks t ON t.id = op.task_id
  LEFT JOIN public.profiles pa ON pa.user_id = public.resolve_primary_user_id(t.created_by)
  WHERE op.task_id = ANY (v_ids);

  -- Vendido no período, pela data comercial e pelas mesmas regras das vendas por vendedor:
  -- negociação transferida = créditos de cada vendedor na data da venda (cht_period_sales);
  -- as demais = venda do autor na data da atividade (valor da negociação ou, sem negociação, o da atividade).
  SELECT COALESCE(jsonb_agg(jsonb_build_object(
      'task_id', s.task_id, 'opportunity_id', s.opportunity_id, 'seller_name', ps.name,
      'amount', s.amount, 'sale_date', s.sale_date, 'source', s.source)
      ORDER BY s.sale_date DESC NULLS LAST, s.task_id, s.opportunity_id), '[]'::jsonb) INTO v_sales
  FROM (
    SELECT x.task_id, x.opportunity_id, x.seller_id, x.amount, 'credito'::text AS source,
           (SELECT max(cr.sale_date) FROM public.commercial_sale_credits cr
             WHERE cr.task_id = x.task_id AND cr.opportunity_id IS NOT DISTINCT FROM x.opportunity_id
               AND public.resolve_primary_user_id(cr.seller_id) = x.seller_id
               AND (p_start IS NULL OR cr.sale_date >= p_start) AND (p_end IS NULL OR cr.sale_date <= p_end)) AS sale_date
      FROM private.cht_period_sales(p_start, p_end) x
     WHERE x.task_id = ANY (v_all) AND private.cht_transferred(x.task_id)
    UNION ALL
    SELECT t.id, op.id, public.resolve_primary_user_id(t.created_by),
           CASE WHEN op.id IS NULL THEN private.cht_legacy_sold(t.id) ELSE op.valor_venda_fechada END,
           'atividade'::text, t.start_date
      FROM public.tasks t
      LEFT JOIN public.opportunities op ON op.task_id = t.id
     WHERE t.id = ANY (v_ids) AND NOT private.cht_transferred(t.id)
  ) s
  LEFT JOIN public.profiles ps ON ps.user_id = s.seller_id
  WHERE COALESCE(s.amount, 0) > 0
    AND (c.sellers IS NULL OR s.seller_id = ANY (c.sellers));

  -- Resultados do período: execuções de POP (com ou sem oportunidade RAC).
  SELECT COALESCE(jsonb_agg(jsonb_build_object(
      'id', p.exec_id, 'machine_id', p.machine_id, 'executed_at', p.executed_at, 'executed_on', p.executed_on,
      'service', p.service, 'os_number', p.os_number, 'model', p.model, 'serial', p.serial, 'filial', f.nome,
      'executed_by_name', pe.name, 'rac_id', p.rac_id) ORDER BY p.executed_at DESC, p.exec_id), '[]'::jsonb) INTO v_pops
  FROM private.mc_pops(p_filial_ids, p_seller) p
  LEFT JOIN public.filiais f ON f.id = p.filial_id
  LEFT JOIN public.profiles pe ON pe.user_id = p.executed_by
  WHERE p.ckey = p_key
    AND (p_start IS NULL OR p.executed_on >= p_start) AND (p_end IS NULL OR p.executed_on <= p_end);

  -- Resultados do período: oportunidades RAC identificadas no período.
  SELECT COALESCE(jsonb_agg(jsonb_build_object(
      'id', r.id, 'origin', r.origin, 'need', r.need, 'family', r.family, 'stage', r.stage,
      'technical_status', r.technical_status, 'machine_model', r.machine_model, 'machine_serial', r.machine_serial,
      'created_at', r.created_at, 'concluded_at', r.concluded_at, 'loss_reason', r.loss_reason,
      'revisited_at', r.revisited_at, 'source_task_id', r.source_task_id,
      'responsible_name', pr.name, 'filial', f.nome) ORDER BY r.created_at DESC, r.id), '[]'::jsonb),
    COALESCE(jsonb_agg(jsonb_build_object(
      'id', r.id, 'origin', r.origin, 'need', r.need, 'family', r.family, 'stage', r.stage,
      'machine_model', r.machine_model, 'machine_serial', r.machine_serial, 'created_at', r.created_at,
      'responsible_name', pr.name, 'filial', f.nome) ORDER BY r.created_at DESC, r.id)
      FILTER (WHERE r.concluded_at IS NULL AND COALESCE(r.stage, '') NOT IN ('realizada', 'perdida')), '[]'::jsonb)
    INTO v_rac, v_prac
  FROM public.rac_opportunities r
  LEFT JOIN public.profiles pr ON pr.user_id = r.responsible_user_id
  LEFT JOIN public.filiais f ON f.id = r.filial_id
  WHERE r.is_test IS NOT TRUE
    AND c.rac_ok AND (c.rac_all OR r.filial_id = ANY (c.rac_fil))
    AND (p_filial_ids IS NULL OR r.filial_id = ANY (p_filial_ids))
    AND (c.sellers IS NULL OR r.responsible_user_id = ANY (c.sellers))
    AND private.mc_key(r.client_code, r.client_name) = p_key;
  -- A lista acima traz todas as do cliente; os resultados ficam só com as identificadas no período.
  SELECT COALESCE(jsonb_agg(e ORDER BY e ->> 'created_at' DESC), '[]'::jsonb) INTO v_rac
    FROM jsonb_array_elements(v_rac) e
   WHERE (p_start IS NULL OR ((e ->> 'created_at')::timestamptz AT TIME ZONE 'America/Sao_Paulo')::date >= p_start)
     AND (p_end IS NULL OR ((e ->> 'created_at')::timestamptz AT TIME ZONE 'America/Sao_Paulo')::date <= p_end);

  -- Pendências atuais (independem do período): negociações em aberto, retornos e próximas ações do responsável atual.
  SELECT COALESCE(jsonb_agg(jsonb_build_object(
      'task_id', t.id, 'task_type', t.task_type, 'start_date', t.start_date, 'filial', t.filial,
      'responsible_name', po.name,
      'has_negotiation', x.has_negotiation, 'negotiations', x.negotiations,
      'offered', x.offered, 'sold', x.sold, 'balance', x.balance,
      'has_return', x.has_return,
      'next_return_date', (SELECT min(fu.next_return_date) FROM public.task_followups fu
                            WHERE fu.task_id = t.id AND fu.followup_status::text = 'pendente' AND fu.next_return_date IS NOT NULL),
      'has_open_task', x.has_open_task, 'next_action', t.next_action, 'next_action_date', t.next_action_date
    ) ORDER BY t.start_date DESC NULLS LAST, t.id), '[]'::jsonb) INTO v_ptasks
  FROM (SELECT DISTINCT COALESCE(r.responsible_user_id, t0.created_by) AS owner
          FROM public.tasks t0
          LEFT JOIN public.task_commercial_responsibles r ON r.task_id = t0.id AND r.ended_at IS NULL
         WHERE t0.id = ANY (v_all)) o
  CROSS JOIN LATERAL private.cht_open_tasks(o.owner) x
  JOIN public.tasks t ON t.id = x.task_id
  LEFT JOIN public.profiles po ON po.user_id = public.resolve_primary_user_id(o.owner)
  WHERE x.task_id = ANY (v_all)
    AND (c.sellers IS NULL OR o.owner = ANY (c.sellers));

  -- Pendências atuais: máquinas do cliente ainda em foco no POPS.
  SELECT COALESCE(jsonb_agg(jsonb_build_object(
      'id', pm.id, 'model', pm.pops_model, 'serial', pm.pops_serial, 'program', pg.name, 'filial', f.nome
    ) ORDER BY pm.pops_model, pm.id), '[]'::jsonb) INTO v_pfocus
  FROM public.pops_machines pm
  JOIN public.client_equipment ce ON ce.id = pm.equipment_id
  LEFT JOIN public.pops_programs pg ON pg.id = pm.program_id
  LEFT JOIN public.filiais f ON f.id = pm.pops_filial_id
  WHERE v_code IS NOT NULL
    AND pm.active AND pm.status::text = 'foco'
    AND private.mc_code(ce.client_code) = v_code
    AND c.rac_ok AND (c.rac_all OR pm.pops_filial_id = ANY (c.rac_fil))
    AND (p_filial_ids IS NULL OR pm.pops_filial_id = ANY (p_filial_ids))
    AND (c.focus_fil IS NULL OR pm.pops_filial_id = ANY (c.focus_fil));

  RETURN jsonb_build_object(
    'client', jsonb_build_object('key', p_key, 'name', v_name, 'code', v_code, 'oficial', v_oficial),
    'interactions', v_int, 'negotiations', v_neg, 'period_sales', v_sales, 'pops', v_pops, 'rac', v_rac,
    'pending', jsonb_build_object('tasks', v_ptasks, 'rac', v_prac, 'pops_focus', v_pfocus));
END $function$;

REVOKE ALL ON FUNCTION private.mc_code(text) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION private.mc_name_norm(text) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION private.mc_key(text, text) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION private.mc_ctx(uuid[], uuid) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION private.mc_tasks(uuid[], uuid) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION private.mc_pops(uuid[], uuid) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION private.mc_list(date, date, uuid[], uuid, text, integer, integer) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION private.mc_sellers(uuid[]) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION private.mc_detail(text, date, date, uuid[], uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION private.mc_code(text) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION private.mc_name_norm(text) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION private.mc_list(date, date, uuid[], uuid, text, integer, integer) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION private.mc_sellers(uuid[]) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION private.mc_detail(text, date, date, uuid[], uuid) TO authenticated, service_role;

-- Entradas públicas (executam com as permissões de quem chama; a regra fica nas funções acima).
CREATE OR REPLACE FUNCTION public.get_my_clients(p_start date DEFAULT NULL, p_end date DEFAULT NULL,
    p_filial_ids uuid[] DEFAULT NULL, p_seller uuid DEFAULT NULL, p_search text DEFAULT NULL,
    p_limit integer DEFAULT 50, p_offset integer DEFAULT 0)
RETURNS jsonb LANGUAGE sql STABLE SECURITY INVOKER SET search_path TO 'public', 'pg_temp'
AS $function$ SELECT private.mc_list(p_start, p_end, p_filial_ids, p_seller, p_search, p_limit, p_offset) $function$;

CREATE OR REPLACE FUNCTION public.get_my_clients_sellers(p_filial_ids uuid[] DEFAULT NULL)
RETURNS jsonb LANGUAGE sql STABLE SECURITY INVOKER SET search_path TO 'public', 'pg_temp'
AS $function$ SELECT private.mc_sellers(p_filial_ids) $function$;

CREATE OR REPLACE FUNCTION public.get_my_client_detail(p_key text, p_start date DEFAULT NULL, p_end date DEFAULT NULL,
    p_filial_ids uuid[] DEFAULT NULL, p_seller uuid DEFAULT NULL)
RETURNS jsonb LANGUAGE sql STABLE SECURITY INVOKER SET search_path TO 'public', 'pg_temp'
AS $function$ SELECT private.mc_detail(p_key, p_start, p_end, p_filial_ids, p_seller) $function$;

REVOKE ALL ON FUNCTION public.get_my_clients(date, date, uuid[], uuid, text, integer, integer) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.get_my_clients_sellers(uuid[]) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.get_my_client_detail(text, date, date, uuid[], uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_my_clients(date, date, uuid[], uuid, text, integer, integer) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.get_my_clients_sellers(uuid[]) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.get_my_client_detail(text, date, date, uuid[], uuid) TO authenticated, service_role;