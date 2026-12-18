-- Transferência de Histórico Comercial — carteira RAC na transferência e Histórico Recebido para o gestor (versão 2)
-- Não cria tabelas. Não altera nenhuma oportunidade, atividade ou transferência existente.
-- Reaproveita a transferência já existente de Oportunidades RAC (private.rac_transfer).

-- 1. Oportunidades RAC: o evento "transferencia", já gravado por rac_transfer, não era aceito pela restrição ----
ALTER TABLE public.rac_opportunity_events DROP CONSTRAINT rac_opportunity_events_event_type_check;
ALTER TABLE public.rac_opportunity_events ADD CONSTRAINT rac_opportunity_events_event_type_check
  CHECK (event_type = ANY (ARRAY['gerada'::text, 'ligacao'::text, 'visita'::text, 'agendamento'::text, 'negocio'::text,
                                 'etapa'::text, 'atribuicao'::text, 'revisita'::text, 'transferencia'::text]));

-- 2. Oportunidades RAC pendentes da origem dentro do escopo --------------------------------------------------
-- Pendente = não concluída. Data do escopo: a do checklist ou da execução do POP que gerou a oportunidade.
-- O que já está com o destino (ou com qualquer outra pessoa) nunca entra.
CREATE FUNCTION private.cht_rac_scope(p_origin uuid, p_from date, p_to date, p_filial uuid)
RETURNS TABLE(id uuid, origin text, filial_id uuid)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public', 'pg_temp' AS $$
  SELECT o.id, o.origin, o.filial_id
  FROM public.rac_opportunities o
  LEFT JOIN public.tasks t ON t.id = o.source_task_id
  LEFT JOIN public.pops_machines m ON m.id = o.source_pops_machine_id
  LEFT JOIN public.rac_pop_executions e ON e.id = o.source_pop_execution_id
  WHERE o.responsible_user_id = p_origin
    AND o.concluded_at IS NULL
    AND o.stage NOT IN ('realizada', 'perdida')
    AND NOT COALESCE(o.is_test, false)
    AND (p_filial IS NULL OR o.filial_id = p_filial)
    AND private.cht_scope_ok(p_from, p_to, NULL,
          COALESCE(t.start_date,
                   (COALESCE(e.executed_at, m.executed_at, t.created_at, o.created_at) AT TIME ZONE 'America/Sao_Paulo')::date),
          NULL)
$$;

-- Quantidades para o resumo: total, POPs, checklists e as que o destino não pode assumir
-- (o destino precisa ser RAC ativo da filial da oportunidade, mesma regra de Oportunidades RAC).
CREATE FUNCTION private.cht_rac_counts(p_origin uuid, p_target uuid, p_from date, p_to date, p_filial uuid)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path TO 'public', 'pg_temp' AS $$
DECLARE v jsonb;
BEGIN
  IF NOT private.cht_is_manager() THEN
    RAISE EXCEPTION 'Acesso negado' USING ERRCODE = '42501';
  END IF;
  SELECT jsonb_build_object(
           'total', count(*),
           'pops', count(*) FILTER (WHERE s.origin = 'pop'),
           'checklists', count(*) FILTER (WHERE s.origin = 'checklist'),
           'bloqueadas', count(*) FILTER (WHERE p_target IS NOT NULL AND NOT COALESCE(fl.ok, false)))
    INTO v
  FROM private.cht_rac_scope(p_origin, p_from, p_to, p_filial) s
  LEFT JOIN LATERAL (
    SELECT d.filial_id, (p_target = ANY (private.rac_users_of_filial(d.filial_id))) AS ok
    FROM (SELECT DISTINCT x.filial_id FROM private.cht_rac_scope(p_origin, p_from, p_to, p_filial) x) d
    WHERE d.filial_id = s.filial_id
  ) fl ON true;
  RETURN v;
END $$;

-- Transfere a carteira RAC do escopo, na MESMA operação da transferência de histórico.
-- Usa private.rac_transfer: mesmas regras, mesmo registro de evento, sem criar nem copiar oportunidades.
-- Qualquer recusa desfaz a transferência inteira (nada fica pela metade).
CREATE FUNCTION private.cht_rac_transfer(p_transfer uuid, p_origin uuid, p_target uuid, p_from date, p_to date, p_filial uuid)
RETURNS integer LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public', 'pg_temp' AS $$
DECLARE v_ids uuid[]; v_n integer; v_pops integer; v_chk integer; v_moved integer;
BEGIN
  IF NOT private.cht_is_manager() THEN
    RAISE EXCEPTION 'Acesso negado' USING ERRCODE = '42501';
  END IF;
  -- Só vale junto com a transferência que acabou de ser registrada por quem está executando.
  IF NOT EXISTS (SELECT 1 FROM public.commercial_history_transfers tr
                  WHERE tr.id = p_transfer AND tr.origin_user_id = p_origin AND tr.target_user_id = p_target
                    AND tr.transferred_by = auth.uid() AND tr.created_at = now()) THEN
    RAISE EXCEPTION 'Transferência de histórico não encontrada para incluir a carteira RAC' USING ERRCODE = '22023';
  END IF;

  SELECT COALESCE(array_agg(s.id), '{}'::uuid[]), count(*)::int,
         (count(*) FILTER (WHERE s.origin = 'pop'))::int, (count(*) FILTER (WHERE s.origin = 'checklist'))::int
    INTO v_ids, v_n, v_pops, v_chk
  FROM private.cht_rac_scope(p_origin, p_from, p_to, p_filial) s;

  IF v_n > 0 THEN
    v_moved := private.rac_transfer(v_ids, NULL::uuid, p_target);
    IF v_moved <> v_n THEN
      RAISE EXCEPTION 'A carteira RAC não pôde ser transferida por completo; nada foi alterado' USING ERRCODE = '40001';
    END IF;
  END IF;

  UPDATE public.commercial_history_transfers
     SET counts = counts || jsonb_build_object('rac_transferidas', v_n, 'rac_pops', v_pops, 'rac_checklists', v_chk)
   WHERE id = p_transfer;
  RETURN v_n;
END $$;

-- 3. Histórico recebido: consulta pelo gestor autorizado -----------------------------------------------------
-- Gerente e administrador consultam qualquer vendedor; supervisor, os vendedores das suas filiais
-- (principal e adicionais ativas). Vendedor comum continua vendo só o próprio.
CREATE FUNCTION private.cht_can_view_holder(p_holder uuid)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public', 'pg_temp' AS $$
  SELECT auth.uid() IS NOT NULL AND public.is_active_approved_user() AND p_holder IS NOT NULL
     AND (p_holder = auth.uid()
          OR private.cht_is_manager()
          OR (public.has_role(auth.uid(), 'supervisor'::public.app_role)
              AND COALESCE(public.get_user_filial_ids_internal(p_holder), '{}'::uuid[])
                  && COALESCE(public.get_user_filial_ids_internal(auth.uid()), '{}'::uuid[])))
$$;

-- Filiais (nomes normalizados) que limitam a consulta de outro vendedor; NULL = sem limite (gerente/administrador).
CREATE FUNCTION private.cht_viewer_filiais()
RETURNS text[] LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public', 'pg_temp' AS $$
  SELECT CASE WHEN private.cht_is_manager() THEN NULL::text[]
              ELSE COALESCE((SELECT array_agg(LOWER(TRIM(f.nome))) FROM public.filiais f
                              WHERE f.id = ANY (COALESCE(public.get_user_filial_ids_internal(auth.uid()), '{}'::uuid[]))), '{}'::text[])
         END
$$;

-- O gestor pode abrir uma atividade do histórico recebido por um vendedor que ele pode consultar.
CREATE FUNCTION private.cht_gestor_reads_task(p_task_id uuid)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public', 'pg_temp' AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.tasks t
    JOIN public.commercial_history_transfers tr ON tr.origin_user_id = t.created_by
    WHERE t.id = p_task_id
      AND tr.current_holder_id <> auth.uid()
      AND private.cht_can_view_holder(tr.current_holder_id)
      AND (private.cht_viewer_filiais() IS NULL OR LOWER(TRIM(COALESCE(t.filial, ''))) = ANY (private.cht_viewer_filiais()))
      AND private.cht_in_history(tr.origin_user_id, tr.created_at, tr.period_start, tr.scope_from, tr.scope_to, tr.scope_filial_id, t.created_at, t.start_date, t.filial))
$$;

-- As consultas ganham o vendedor consultado (opcional); sem ele, tudo funciona como hoje.
DROP FUNCTION public.get_received_history_sources();
DROP FUNCTION private.cht_received_sources();
DROP FUNCTION public.get_received_history(uuid, text, integer, integer);
DROP FUNCTION private.cht_received_history(uuid, text, integer, integer);

CREATE FUNCTION private.cht_received_sources(p_holder uuid DEFAULT NULL::uuid)
RETURNS TABLE(transfer_id uuid, origin_user_id uuid, origin_name text, origin_filial_nome text,
              period_start timestamptz, transferred_at timestamptz, counts jsonb)
LANGUAGE plpgsql STABLE SECURITY DEFINER
SET search_path TO 'public', 'pg_temp' AS $$
DECLARE v_holder uuid := COALESCE(p_holder, auth.uid()); v_fil text[];
BEGIN
  IF auth.uid() IS NULL OR NOT public.is_active_approved_user() OR NOT private.cht_can_view_holder(v_holder) THEN
    RAISE EXCEPTION 'Acesso negado' USING ERRCODE = '42501';
  END IF;
  IF v_holder <> auth.uid() THEN v_fil := private.cht_viewer_filiais(); END IF;

  -- Próprio vendedor, gerente e administrador: resumo gravado na transferência (como hoje).
  IF v_fil IS NULL THEN
    RETURN QUERY
      SELECT tr.id, tr.origin_user_id, tr.origin_name, tr.origin_filial_nome, tr.period_start, tr.created_at, tr.counts
      FROM public.commercial_history_transfers tr
      WHERE tr.current_holder_id = v_holder
      ORDER BY tr.created_at DESC
      LIMIT 200;
    RETURN;
  END IF;

  -- Supervisor: só origens com atividades nas suas filiais, e contagens e valores recalculados
  -- apenas sobre essas atividades (o total gravado da transferência não é exposto).
  RETURN QUERY
    SELECT tr.id, tr.origin_user_id, tr.origin_name,
           CASE WHEN LOWER(TRIM(COALESCE(tr.origin_filial_nome, ''))) = ANY (v_fil) THEN tr.origin_filial_nome END,
           tr.period_start, tr.created_at,
           jsonb_build_object(
             'atividades', a.atividades, 'clientes', a.clientes, 'visitas', a.visitas, 'ligacoes', a.ligacoes,
             'checklists', a.checklists, 'pendencias_transferidas', a.pendencias,
             'valor_ofertado', a.ofertado, 'valor_ja_vendido', a.vendido, 'saldo_em_aberto', a.saldo,
             'somente_filiais_autorizadas', true)
    FROM public.commercial_history_transfers tr
    CROSS JOIN LATERAL (
      SELECT count(*) AS atividades,
             count(DISTINCT COALESCE('c:' || NULLIF(lower(trim(t.clientcode)), ''), 'n:' || lower(trim(COALESCE(t.client, ''))))) AS clientes,
             count(*) FILTER (WHERE t.task_type IN ('visita','prospection','technical_visit')) AS visitas,
             count(*) FILTER (WHERE t.task_type = 'ligacao') AS ligacoes,
             count(*) FILTER (WHERE t.task_type = 'checklist') AS checklists,
             count(*) FILTER (WHERE r.task_id IS NOT NULL) AS pendencias,
             COALESCE(sum(o.ofertado) FILTER (WHERE r.task_id IS NOT NULL), 0) AS ofertado,
             COALESCE(sum(o.vendido) FILTER (WHERE r.task_id IS NOT NULL), 0) AS vendido,
             COALESCE(sum(o.saldo) FILTER (WHERE r.task_id IS NOT NULL), 0) AS saldo
      FROM public.tasks t
      LEFT JOIN LATERAL (SELECT x.task_id FROM public.task_commercial_responsibles x
                          WHERE x.task_id = t.id AND x.transfer_id = tr.id LIMIT 1) r ON true
      LEFT JOIN LATERAL (SELECT COALESCE(sum(op.valor_total_oportunidade), 0) AS ofertado,
                                COALESCE(sum(op.valor_venda_fechada), 0) AS vendido,
                                COALESCE(sum(GREATEST(op.valor_total_oportunidade - op.valor_venda_fechada, 0)), 0) AS saldo
                           FROM public.opportunities op WHERE op.task_id = t.id) o ON true
      WHERE t.created_by = tr.origin_user_id
        AND LOWER(TRIM(COALESCE(t.filial, ''))) = ANY (v_fil)
        AND private.cht_in_history(tr.origin_user_id, tr.created_at, tr.period_start, tr.scope_from, tr.scope_to, tr.scope_filial_id, t.created_at, t.start_date, t.filial)
    ) a
    WHERE tr.current_holder_id = v_holder AND a.atividades > 0
    ORDER BY tr.created_at DESC
    LIMIT 200;
END $$;

-- Vendedores com histórico recebido que o gestor pode consultar.
CREATE FUNCTION private.cht_received_holders()
RETURNS TABLE(holder_id uuid, holder_name text, filial_nome text, origens integer)
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path TO 'public', 'pg_temp' AS $$
BEGIN
  IF auth.uid() IS NULL OR NOT public.is_active_approved_user() THEN
    RAISE EXCEPTION 'Acesso negado' USING ERRCODE = '42501';
  END IF;
  RETURN QUERY
    SELECT h.id, COALESCE(p.name, '')::text, f.nome::text, s.n
    FROM (SELECT DISTINCT tr.current_holder_id AS id
            FROM public.commercial_history_transfers tr
           WHERE tr.current_holder_id <> auth.uid()
             AND private.cht_can_view_holder(tr.current_holder_id)) h
    -- mesma regra do resumo: para o supervisor, só contam origens com atividades nas suas filiais
    CROSS JOIN LATERAL (SELECT count(*)::int AS n FROM private.cht_received_sources(h.id)) s
    LEFT JOIN public.profiles p ON p.user_id = h.id
    LEFT JOIN public.filiais f ON f.id = p.filial_id
    WHERE s.n > 0
    ORDER BY 2
    LIMIT 500;
END $$;

CREATE FUNCTION private.cht_received_history(p_origin uuid, p_search text, p_limit integer, p_offset integer, p_holder uuid DEFAULT NULL::uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE
  v_uid uuid := auth.uid();
  v_s text := NULLIF(lower(trim(COALESCE(p_search, ''))), '');
  v_limit integer := LEAST(GREATEST(COALESCE(p_limit, 50), 1), 100);
  v_offset integer := GREATEST(COALESCE(p_offset, 0), 0);
  v_mine uuid[];
  v_holder uuid;
  v_fil text[];
  v_total integer;
  v_items jsonb;
BEGIN
  IF v_uid IS NULL OR NOT public.is_active_approved_user() THEN
    RAISE EXCEPTION 'Acesso negado' USING ERRCODE = '42501';
  END IF;
  -- Quem está sendo consultado: o próprio usuário ou, para o gestor autorizado, o vendedor escolhido.
  v_holder := COALESCE(p_holder, v_uid);
  IF NOT private.cht_can_view_holder(v_holder) THEN
    RAISE EXCEPTION 'Acesso negado' USING ERRCODE = '42501';
  END IF;
  -- Supervisor consultando outro vendedor: só atividades das suas filiais (nunca amplia o acesso).
  IF v_holder <> v_uid THEN v_fil := private.cht_viewer_filiais(); END IF;
  SELECT COALESCE(array_agg(r.task_id), '{}'::uuid[]) INTO v_mine
    FROM public.task_commercial_responsibles r
   WHERE r.responsible_user_id = v_holder AND r.ended_at IS NULL;

  WITH base AS (
    SELECT t.id, t.task_type, t.client, t.clientcode, t.property, t.filial, t.start_date, t.status,
           t.sales_type, t.sales_value, t.partial_sales_value, t.family_product,
           left(COALESCE(t.observations, ''), 300) AS observations,
           tr.origin_user_id, tr.origin_name, tr.created_at AS transferred_at,
           (t.id = ANY (v_mine)) AS is_my_responsibility
    FROM public.commercial_history_transfers tr
    JOIN public.tasks t
      ON t.created_by = tr.origin_user_id
     AND private.cht_in_history(tr.origin_user_id, tr.created_at, tr.period_start, tr.scope_from, tr.scope_to, tr.scope_filial_id, t.created_at, t.start_date, t.filial)
    WHERE tr.current_holder_id = v_holder
      AND (v_fil IS NULL OR LOWER(TRIM(COALESCE(t.filial, ''))) = ANY (v_fil))
      AND (p_origin IS NULL OR tr.origin_user_id = p_origin)
      AND (v_s IS NULL
           OR position(v_s IN lower(COALESCE(t.client, ''))) > 0
           OR position(v_s IN lower(COALESCE(t.clientcode, ''))) > 0)
  ), cnt AS (
    SELECT count(*)::int AS n FROM base
  ), page AS (
    SELECT * FROM base ORDER BY start_date DESC NULLS LAST, id LIMIT v_limit OFFSET v_offset
  )
  SELECT (SELECT n FROM cnt),
         COALESCE((SELECT jsonb_agg(to_jsonb(pg) ORDER BY pg.start_date DESC NULLS LAST, pg.id) FROM page pg), '[]'::jsonb)
    INTO v_total, v_items;

  RETURN jsonb_build_object('total', v_total, 'limit', v_limit, 'offset', v_offset, 'items', v_items);
END $function$;

CREATE OR REPLACE FUNCTION private.cht_received_detail(p_task_id uuid)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER
SET search_path TO 'public', 'pg_temp' AS $$
DECLARE v jsonb;
BEGIN
  IF p_task_id IS NULL OR NOT (private.cht_can_read_task(p_task_id) OR private.cht_gestor_reads_task(p_task_id)) THEN
    RAISE EXCEPTION 'Acesso negado' USING ERRCODE = '42501';
  END IF;

  SELECT jsonb_build_object(
    'task', jsonb_build_object(
      'id', t.id, 'name', t.name, 'responsible', t.responsible, 'client', t.client, 'clientcode', t.clientcode,
      'property', t.property, 'propertyhectares', t.propertyhectares, 'filial', t.filial, 'filial_atendida', t.filial_atendida,
      'task_type', t.task_type, 'start_date', t.start_date, 'end_date', t.end_date,
      'start_time', t.start_time, 'end_time', t.end_time, 'observations', t.observations,
      'priority', t.priority, 'status', t.status, 'created_by', t.created_by, 'created_at', t.created_at,
      'is_prospect', t.is_prospect, 'prospect_notes', t.prospect_notes,
      'prospect_notes_justification', t.prospect_notes_justification,
      'sales_type', t.sales_type, 'sales_value', t.sales_value, 'sales_confirmed', t.sales_confirmed,
      'partial_sales_value', t.partial_sales_value, 'family_product', t.family_product,
      'equipment_quantity', t.equipment_quantity, 'equipment_list', t.equipment_list,
      'email', t.email, 'phone', t.phone, 'contact_name', t.contact_name, 'contact_function', t.contact_function,
      'technical_funnel_stage', t.technical_funnel_stage, 'technical_category', t.technical_category,
      'opportunity_interest', t.opportunity_interest, 'opportunity_urgency', t.opportunity_urgency,
      'opportunity_impact', t.opportunity_impact, 'opportunity_closing', t.opportunity_closing,
      'sales_estimate', t.sales_estimate, 'next_action', t.next_action, 'next_action_date', t.next_action_date,
      'checklist_machine', t.checklist_machine
    ),
    'author_name', (SELECT p.name FROM public.profiles p WHERE p.user_id = t.created_by),
    'current_responsible_name', (SELECT p.name FROM public.task_commercial_responsibles r
                                   JOIN public.profiles p ON p.user_id = r.responsible_user_id
                                  WHERE r.task_id = t.id AND r.ended_at IS NULL),
    'sale_credits', COALESCE((
      SELECT jsonb_agg(jsonb_build_object(
        'opportunity_id', cr.opportunity_id, 'seller_id', cr.seller_id,
        'seller_name', (SELECT p.name FROM public.profiles p WHERE p.user_id = cr.seller_id),
        'amount', cr.amount, 'sale_date', cr.sale_date, 'source', cr.source) ORDER BY cr.sale_date, cr.created_at)
      FROM public.commercial_sale_credits cr WHERE cr.task_id = t.id), '[]'::jsonb),
    'products', COALESCE((
      SELECT jsonb_agg(jsonb_build_object(
        'id', pr.id, 'name', pr.name, 'category', pr.category, 'selected', pr.selected,
        'quantity', pr.quantity, 'price', pr.price, 'observations', pr.observations, 'photos', pr.photos,
        'response_status', pr.response_status, 'response_notes', pr.response_notes) ORDER BY pr.name, pr.id)
      FROM public.products pr WHERE pr.task_id = t.id), '[]'::jsonb),
    'opportunities', COALESCE((
      SELECT jsonb_agg(jsonb_build_object(
        'id', op.id, 'status', op.status, 'cliente_nome', op.cliente_nome, 'filial', op.filial,
        'valor_total_oportunidade', op.valor_total_oportunidade, 'valor_venda_fechada', op.valor_venda_fechada,
        'data_criacao', op.data_criacao, 'data_fechamento', op.data_fechamento,
        'items', COALESCE((
          SELECT jsonb_agg(jsonb_build_object(
            'id', i.id, 'produto', i.produto, 'sku', i.sku, 'preco_unit', i.preco_unit,
            'qtd_ofertada', i.qtd_ofertada, 'qtd_vendida', i.qtd_vendida,
            'subtotal_ofertado', i.subtotal_ofertado, 'subtotal_vendido', i.subtotal_vendido) ORDER BY i.produto, i.id)
          FROM public.opportunity_items i WHERE i.opportunity_id = op.id), '[]'::jsonb)
      ) ORDER BY op.created_at, op.id)
      FROM public.opportunities op WHERE op.task_id = t.id), '[]'::jsonb)
  ) INTO v
  FROM public.tasks t
  WHERE t.id = p_task_id;

  RETURN v;
END $$;

-- 4. Transferência: a mesma de hoje, com a carteira RAC opcional na mesma operação ---------------------------
-- Únicas diferenças: o campo p_include_rac, a exceção à recusa "sem nada novo" quando há oportunidades RAC
-- elegíveis e a chamada da transferência RAC ao final.
DROP FUNCTION public.execute_history_transfer(uuid, uuid, date, date, uuid, text);
DROP FUNCTION private.cht_execute(uuid, uuid, date, date, uuid, text);

CREATE FUNCTION private.cht_execute(p_origin uuid, p_target uuid, p_from date DEFAULT NULL::date, p_to date DEFAULT NULL::date, p_filial_id uuid DEFAULT NULL::uuid, p_role text DEFAULT NULL::text, p_include_rac boolean DEFAULT false)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE
  v_uid uuid := auth.uid();
  v_now timestamptz := now();
  v_o record;
  v_d record;
  v_id uuid;
  v_since timestamptz;
  v_counts jsonb;
  v_me text;
  v_ids uuid[];
  v_tasks integer := 0;
  v_moved integer := 0;
  v_chained integer := 0;
  v_conf jsonb := '[]'::jsonb;
  v_conf_n integer := 0;
  v_scoped boolean := (p_from IS NOT NULL OR p_to IS NOT NULL OR p_filial_id IS NOT NULL);
  v_filial_nome text;
  v_role text := NULLIF(trim(COALESCE(p_role, '')), '');
  v_rac integer := 0;
BEGIN
  IF NOT private.cht_is_manager() THEN
    RAISE EXCEPTION 'Acesso negado' USING ERRCODE = '42501';
  END IF;
  IF NOT private.cht_enabled() THEN
    RAISE EXCEPTION 'A transferência de histórico comercial ainda não está habilitada' USING ERRCODE = '55000';
  END IF;
  IF p_origin IS NULL OR p_target IS NULL THEN
    RAISE EXCEPTION 'Informe o vendedor de origem e o de destino' USING ERRCODE = '22023';
  END IF;
  IF p_origin = p_target THEN
    RAISE EXCEPTION 'Origem e destino não podem ser o mesmo vendedor' USING ERRCODE = '22023';
  END IF;
  -- Escopo: período e filial das atividades (o cargo é só o rótulo do período escolhido).
  IF p_from IS NOT NULL AND p_to IS NOT NULL AND p_from > p_to THEN
    RAISE EXCEPTION 'A data inicial do período não pode ser posterior à final' USING ERRCODE = '22023';
  END IF;
  IF p_filial_id IS NOT NULL THEN
    SELECT f.nome INTO v_filial_nome FROM public.filiais f WHERE f.id = p_filial_id;
    IF NOT FOUND THEN
      RAISE EXCEPTION 'Filial do escopo não encontrada' USING ERRCODE = 'P0002';
    END IF;
  END IF;
  IF v_role IS NOT NULL AND NOT (v_role = ANY (enum_range(NULL::public.app_role)::text[])) THEN
    RAISE EXCEPTION 'Cargo do escopo inválido' USING ERRCODE = '22023';
  END IF;
  -- Escopo por cargo sem datas NUNCA vale como todo o histórico: o período é obrigatório.
  IF v_role IS NOT NULL AND p_from IS NULL AND p_to IS NULL THEN
    RAISE EXCEPTION 'Informe o período de atuação no cargo selecionado' USING ERRCODE = '22023';
  END IF;

  -- Serializa transferências que envolvam os mesmos vendedores.
  PERFORM pg_advisory_xact_lock(hashtext('cht:' || LEAST(p_origin::text, p_target::text)));
  PERFORM pg_advisory_xact_lock(hashtext('cht:' || GREATEST(p_origin::text, p_target::text)));

  SELECT p.user_id, p.name, p.filial_id, f.nome AS filial_nome INTO v_o
  FROM public.profiles p LEFT JOIN public.filiais f ON f.id = p.filial_id
  WHERE p.user_id = p_origin;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Vendedor de origem não encontrado' USING ERRCODE = 'P0002';
  END IF;

  SELECT p.user_id, p.name, p.filial_id, f.nome AS filial_nome, p.approval_status, p.employment_status INTO v_d
  FROM public.profiles p LEFT JOIN public.filiais f ON f.id = p.filial_id
  WHERE p.user_id = p_target;
  IF NOT FOUND OR v_d.approval_status IS DISTINCT FROM 'approved' OR v_d.employment_status IS DISTINCT FROM 'active' THEN
    RAISE EXCEPTION 'O vendedor de destino precisa estar ativo e aprovado' USING ERRCODE = '22023';
  END IF;

  -- Período coberto: desde a transferência anterior de TODO o histórico deste vendedor.
  -- Transferências anteriores com escopo são descontadas registro a registro (cht_in_history).
  SELECT max(tr.created_at) INTO v_since
  FROM public.commercial_history_transfers tr
  WHERE tr.origin_user_id = p_origin AND NOT (tr.scope_from IS NOT NULL OR tr.scope_to IS NOT NULL OR tr.scope_filial_id IS NOT NULL);

  v_counts := private.cht_counts(p_origin, v_since, p_from, p_to, p_filial_id);
  IF v_scoped OR v_role IS NOT NULL THEN
    v_counts := v_counts || jsonb_build_object('escopo', jsonb_build_object(
      'de', p_from, 'ate', p_to, 'filial_id', p_filial_id, 'filial', v_filial_nome, 'cargo', v_role));
  END IF;

  -- Carteira RAC marcada: oportunidades pendentes da origem no escopo também justificam a transferência.
  IF COALESCE(p_include_rac, false) THEN
    SELECT count(*)::int INTO v_rac FROM private.cht_rac_scope(p_origin, p_from, p_to, p_filial_id);
  END IF;

  -- Transferência repetida sem nada novo: recusa (evita duplicidade).
  IF COALESCE((v_counts->>'atividades')::bigint, 0) = 0
     AND COALESCE((v_counts->>'pendencias_total')::bigint, 0) = 0
     AND COALESCE((v_counts->>'programacoes')::bigint, 0) = 0
     AND COALESCE((v_counts->>'historicos_em_posse')::bigint, 0) = 0
     AND v_rac = 0 THEN
    RAISE EXCEPTION 'Não há histórico nem pendências novas deste vendedor para transferir' USING ERRCODE = '22023';
  END IF;

  SELECT COALESCE(p.name, '') INTO v_me FROM public.profiles p WHERE p.user_id = v_uid;

  INSERT INTO public.commercial_history_transfers (
    origin_user_id, origin_name, origin_filial_id, origin_filial_nome,
    target_user_id, target_name, target_filial_id, target_filial_nome,
    current_holder_id, period_start, transferred_by, transferred_by_name, counts, created_at, updated_at,
    scope_from, scope_to, scope_filial_id, scope_role, held_since
  ) VALUES (
    p_origin, COALESCE(v_o.name, ''), v_o.filial_id, v_o.filial_nome,
    p_target, COALESCE(v_d.name, ''), v_d.filial_id, v_d.filial_nome,
    p_target, v_since, v_uid, COALESCE(v_me, ''), v_counts, v_now, v_now,
    p_from, p_to, p_filial_id, v_role, v_now
  ) RETURNING id INTO v_id;

  -- Históricos que a origem havia recebido seguem para o novo vendedor.
  UPDATE public.commercial_history_transfers
     SET current_holder_id = p_target, updated_at = v_now, held_since = v_now
   WHERE current_holder_id = p_origin AND id <> v_id
     AND private.cht_held_in_scope(p_from, p_to, p_filial_id, held_since, scope_filial_id, origin_filial_id);
  GET DIAGNOSTICS v_chained = ROW_COUNT;

  -- Atividades com pendência sob responsabilidade da origem.
  SELECT COALESCE(array_agg(x.task_id), '{}'::uuid[]) INTO v_ids
  FROM private.cht_open_tasks_scoped(p_origin, p_from, p_to, p_filial_id) x;

  -- Valor de partida, POR NEGOCIAÇÃO: o vendido até aqui fica em nome do autor.
  -- Só na primeira transferência da negociação (índice único impede repetição).
  INSERT INTO public.commercial_sale_credits (task_id, opportunity_id, seller_id, amount, sale_date, source, transfer_id, recorded_by)
  SELECT t.id, op.id, t.created_by, op.valor_venda_fechada,
         COALESCE((op.data_fechamento AT TIME ZONE 'America/Sao_Paulo')::date, t.start_date,
                  (t.created_at AT TIME ZONE 'America/Sao_Paulo')::date),
         'baseline', v_id, v_uid
  FROM public.tasks t
  JOIN public.opportunities op ON op.task_id = t.id
  WHERE t.id = ANY (v_ids)
    AND op.valor_venda_fechada <> 0
    AND NOT EXISTS (SELECT 1 FROM public.commercial_sale_credits cr WHERE cr.opportunity_id = op.id);

  -- Atividades antigas sem negociação cadastrada.
  INSERT INTO public.commercial_sale_credits (task_id, opportunity_id, seller_id, amount, sale_date, source, transfer_id, recorded_by)
  SELECT t.id, NULL, t.created_by, s.sold,
         COALESCE(t.start_date, (t.created_at AT TIME ZONE 'America/Sao_Paulo')::date),
         'baseline', v_id, v_uid
  FROM public.tasks t
  CROSS JOIN LATERAL (SELECT private.cht_legacy_sold(t.id) AS sold) s
  WHERE t.id = ANY (v_ids)
    AND NOT private.cht_task_has_opportunity(t.id)
    AND s.sold <> 0
    AND NOT EXISTS (SELECT 1 FROM public.commercial_sale_credits cr WHERE cr.task_id = t.id);

  UPDATE public.task_commercial_responsibles r
     SET ended_at = v_now
   WHERE r.task_id = ANY (v_ids) AND r.ended_at IS NULL;

  -- Novo responsável + quantidade já vendida de cada item nesta data.
  -- Quando o destino é o próprio autor, a responsabilidade simplesmente volta a ele.
  INSERT INTO public.task_commercial_responsibles (task_id, responsible_user_id, previous_user_id, transfer_id, sold_baseline, started_at)
  SELECT t.id, p_target, p_origin, v_id,
         COALESCE((SELECT jsonb_object_agg(i.id::text, COALESCE(i.qtd_vendida, 0))
                     FROM public.opportunity_items i
                     JOIN public.opportunities op ON op.id = i.opportunity_id
                    WHERE op.task_id = t.id), '{}'::jsonb),
         v_now
  FROM public.tasks t
  WHERE t.id = ANY (v_ids) AND t.created_by <> p_target;
  v_tasks := COALESCE(array_length(v_ids, 1), 0);

  -- Programações com mesmo cliente e data já existentes no destino:
  -- NÃO são encerradas nem alteradas. Ficam registradas para decisão do gestor.
  SELECT COALESCE(jsonb_agg(jsonb_build_object(
           'schedule_id', vs.id, 'client_code', vs.client_code, 'client_name', vs.client_name, 'planned_date', vs.planned_date)), '[]'::jsonb),
         count(*)::int
    INTO v_conf, v_conf_n
  FROM public.visit_schedules vs
  WHERE vs.seller_id = p_origin AND vs.status = 'planejado'
    AND private.cht_schedule_in_scope(p_from, p_to, p_filial_id, vs.created_at, vs.filial_id, vs.filial)
    AND EXISTS (SELECT 1 FROM public.visit_schedules x
                 WHERE x.seller_id = p_target AND x.client_code = vs.client_code AND x.planned_date = vs.planned_date);

  -- As demais programações planejadas passam para o novo vendedor (status inalterado).
  UPDATE public.visit_schedules vs
     SET seller_id = p_target, seller_name = COALESCE(v_d.name, vs.seller_name), updated_at = v_now
   WHERE vs.seller_id = p_origin AND vs.status = 'planejado'
     AND private.cht_schedule_in_scope(p_from, p_to, p_filial_id, vs.created_at, vs.filial_id, vs.filial)
     AND NOT EXISTS (SELECT 1 FROM public.visit_schedules x
                      WHERE x.seller_id = p_target AND x.client_code = vs.client_code AND x.planned_date = vs.planned_date);
  GET DIAGNOSTICS v_moved = ROW_COUNT;

  UPDATE public.commercial_history_transfers
     SET counts = v_counts || jsonb_build_object(
           'pendencias_transferidas', v_tasks,
           'programacoes_transferidas', v_moved,
           'programacoes_em_conflito', v_conf_n,
           'historicos_repassados', v_chained),
         schedule_conflicts = v_conf
   WHERE id = v_id;

  -- Carteira RAC: mesma operação; qualquer recusa desfaz a transferência inteira.
  IF COALESCE(p_include_rac, false) THEN
    PERFORM private.cht_rac_transfer(v_id, p_origin, p_target, p_from, p_to, p_filial_id);
  END IF;

  RETURN v_id;
END $function$;

-- 5. Permissões ----------------------------------------------------------------------------------------------
REVOKE ALL ON FUNCTION private.cht_rac_scope(uuid, date, date, uuid) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION private.cht_can_view_holder(uuid) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION private.cht_viewer_filiais() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION private.cht_gestor_reads_task(uuid) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION private.cht_rac_counts(uuid, uuid, date, date, uuid) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION private.cht_rac_transfer(uuid, uuid, uuid, date, date, uuid) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION private.cht_execute(uuid, uuid, date, date, uuid, text, boolean) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION private.cht_received_holders() FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION private.cht_received_sources(uuid) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION private.cht_received_history(uuid, text, integer, integer, uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION private.cht_rac_counts(uuid, uuid, date, date, uuid) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION private.cht_execute(uuid, uuid, date, date, uuid, text, boolean) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION private.cht_received_holders() TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION private.cht_received_sources(uuid) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION private.cht_received_history(uuid, text, integer, integer, uuid) TO authenticated, service_role;

-- 6. Funções chamadas pelo aplicativo ------------------------------------------------------------------------
CREATE FUNCTION public.get_received_history_sources(p_holder uuid DEFAULT NULL)
RETURNS TABLE(transfer_id uuid, origin_user_id uuid, origin_name text, origin_filial_nome text,
              period_start timestamptz, transferred_at timestamptz, counts jsonb)
LANGUAGE sql STABLE SET search_path TO 'public', 'pg_temp' AS $$ SELECT * FROM private.cht_received_sources(p_holder) $$;

CREATE FUNCTION public.get_received_history(p_origin uuid, p_search text, p_limit integer, p_offset integer, p_holder uuid DEFAULT NULL)
RETURNS jsonb LANGUAGE sql STABLE SET search_path TO 'public', 'pg_temp' AS $$ SELECT private.cht_received_history(p_origin, p_search, p_limit, p_offset, p_holder) $$;

CREATE FUNCTION public.get_received_history_holders()
RETURNS TABLE(holder_id uuid, holder_name text, filial_nome text, origens integer)
LANGUAGE sql STABLE SET search_path TO 'public', 'pg_temp' AS $$ SELECT * FROM private.cht_received_holders() $$;

-- Resumo: mesmas regras de hoje, acrescido das quantidades da carteira RAC.
CREATE OR REPLACE FUNCTION public.get_history_transfer_preview(p_origin uuid, p_target uuid, p_from date DEFAULT NULL, p_to date DEFAULT NULL, p_filial_id uuid DEFAULT NULL, p_role text DEFAULT NULL)
RETURNS jsonb LANGUAGE sql STABLE SET search_path TO 'public', 'pg_temp' AS $$
  SELECT private.cht_preview(p_origin, p_target, p_from, p_to, p_filial_id, p_role)
         || jsonb_build_object('rac', private.cht_rac_counts(p_origin, p_target, p_from, p_to, p_filial_id))
$$;

CREATE FUNCTION public.execute_history_transfer(p_origin uuid, p_target uuid, p_from date DEFAULT NULL, p_to date DEFAULT NULL, p_filial_id uuid DEFAULT NULL, p_role text DEFAULT NULL, p_include_rac boolean DEFAULT false)
RETURNS uuid LANGUAGE sql SET search_path TO 'public', 'pg_temp' AS $$ SELECT private.cht_execute(p_origin, p_target, p_from, p_to, p_filial_id, p_role, p_include_rac) $$;

REVOKE ALL ON FUNCTION public.get_received_history_sources(uuid) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.get_received_history(uuid, text, integer, integer, uuid) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.get_received_history_holders() FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.execute_history_transfer(uuid, uuid, date, date, uuid, text, boolean) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_received_history_sources(uuid) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.get_received_history(uuid, text, integer, integer, uuid) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.get_received_history_holders() TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.execute_history_transfer(uuid, uuid, date, date, uuid, text, boolean) TO authenticated, service_role;