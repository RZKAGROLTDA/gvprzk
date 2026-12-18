-- Transferência de Histórico Comercial — Escopos (cargo/período/filial) — versão 2
-- Sem tabelas novas. Sem escopo, tudo funciona exatamente como hoje. A transferência continua desabilitada.

-- 1. O escopo fica gravado na própria transferência ------------------------------------------
ALTER TABLE public.commercial_history_transfers
  ADD COLUMN scope_from date,
  ADD COLUMN scope_to date,
  ADD COLUMN scope_filial_id uuid,
  ADD COLUMN scope_role text,
  ADD COLUMN held_since timestamptz NOT NULL DEFAULT now(),
  ADD CONSTRAINT cht_scope_dates CHECK (scope_from IS NULL OR scope_to IS NULL OR scope_from <= scope_to);

-- 2. Regras de escopo (funções internas, sem acesso pelo aplicativo) --------------------------
-- Período (data da atividade) e filial da atividade.
CREATE FUNCTION private.cht_scope_ok(p_from date, p_to date, p_filial uuid, p_date date, p_task_filial text)
RETURNS boolean LANGUAGE sql STABLE SET search_path TO 'public', 'pg_temp' AS $$
  SELECT (p_from IS NULL OR p_date >= p_from)
     AND (p_to IS NULL OR p_date <= p_to)
     AND (p_filial IS NULL
          OR LOWER(TRIM(COALESCE(p_task_filial, ''))) = (SELECT LOWER(TRIM(f.nome)) FROM public.filiais f WHERE f.id = p_filial))
$$;

-- Programação de visita: vale a data em que foi CRIADA (mesmo com visita prevista para depois).
CREATE FUNCTION private.cht_schedule_in_scope(p_from date, p_to date, p_filial uuid, p_created timestamptz, p_vs_filial_id uuid, p_vs_filial text)
RETURNS boolean LANGUAGE sql STABLE SET search_path TO 'public', 'pg_temp' AS $$
  SELECT private.cht_scope_ok(p_from, p_to, NULL, (p_created AT TIME ZONE 'America/Sao_Paulo')::date, NULL)
     AND (p_filial IS NULL OR p_vs_filial_id = p_filial
          OR (p_vs_filial_id IS NULL AND private.cht_scope_ok(NULL, NULL, p_filial, NULL, p_vs_filial)))
$$;

-- Histórico que a origem recebeu de outro vendedor: segue inteiro quando foi recebido
-- dentro do período e pertence à filial escolhida.
CREATE FUNCTION private.cht_held_in_scope(p_from date, p_to date, p_filial uuid, p_held_since timestamptz, p_tr_scope_filial uuid, p_tr_origin_filial uuid)
RETURNS boolean LANGUAGE sql STABLE SET search_path TO 'public', 'pg_temp' AS $$
  SELECT private.cht_scope_ok(p_from, p_to, NULL, (p_held_since AT TIME ZONE 'America/Sao_Paulo')::date, NULL)
     AND (p_filial IS NULL OR COALESCE(p_tr_scope_filial, p_tr_origin_filial) = p_filial)
$$;

-- Uma atividade pertence ao histórico de uma transferência quando: foi criada até a data dela,
-- depois da transferência total anterior, está dentro do escopo e ainda não foi coberta por
-- uma transferência com escopo anterior do mesmo vendedor (nenhum registro em duplicidade).
CREATE FUNCTION private.cht_in_history(p_origin uuid, p_tr_created timestamptz, p_period_start timestamptz,
  p_from date, p_to date, p_filial uuid, p_t_created timestamptz, p_t_start date, p_t_filial text)
RETURNS boolean LANGUAGE sql STABLE SET search_path TO 'public', 'pg_temp' AS $$
  SELECT p_t_created <= p_tr_created
     AND (p_period_start IS NULL OR p_t_created > p_period_start)
     AND private.cht_scope_ok(p_from, p_to, p_filial,
           COALESCE(p_t_start, (p_t_created AT TIME ZONE 'America/Sao_Paulo')::date), p_t_filial)
     AND NOT EXISTS (
           SELECT 1 FROM public.commercial_history_transfers e
            WHERE e.origin_user_id = p_origin
              AND e.created_at < p_tr_created AND e.created_at >= p_t_created
              AND (e.scope_from IS NOT NULL OR e.scope_to IS NOT NULL OR e.scope_filial_id IS NOT NULL)
              AND private.cht_scope_ok(e.scope_from, e.scope_to, e.scope_filial_id,
                    COALESCE(p_t_start, (p_t_created AT TIME ZONE 'America/Sao_Paulo')::date), p_t_filial))
$$;

-- Pendências da origem dentro do escopo. Atividade própria: data da atividade.
-- Pendência recebida de outro vendedor: data em que foi recebida.
CREATE FUNCTION private.cht_open_tasks_scoped(p_owner uuid, p_from date, p_to date, p_filial uuid)
RETURNS TABLE(task_id uuid, has_negotiation boolean, has_return boolean, has_open_task boolean, negotiations integer, offered numeric, sold numeric, balance numeric)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public', 'pg_temp' AS $$
  SELECT x.task_id, x.has_negotiation, x.has_return, x.has_open_task, x.negotiations, x.offered, x.sold, x.balance
  FROM private.cht_open_tasks(p_owner) x
  JOIN public.tasks t ON t.id = x.task_id
  LEFT JOIN public.task_commercial_responsibles r ON r.task_id = t.id AND r.ended_at IS NULL
  WHERE private.cht_scope_ok(p_from, p_to, p_filial,
          CASE WHEN r.id IS NOT NULL THEN (r.started_at AT TIME ZONE 'America/Sao_Paulo')::date
               ELSE COALESCE(t.start_date, (t.created_at AT TIME ZONE 'America/Sao_Paulo')::date) END,
          t.filial)
$$;

-- 3. Resumo: conta somente os registros do escopo ---------------------------------------------
DROP FUNCTION private.cht_counts(uuid, timestamptz);
CREATE FUNCTION private.cht_counts(p_origin uuid, p_since timestamptz, p_from date, p_to date, p_filial uuid)
RETURNS jsonb LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public', 'pg_temp' AS $$
  WITH h AS (
    SELECT t.task_type, t.clientcode, t.client
    FROM public.tasks t
    WHERE t.created_by = p_origin
      AND private.cht_in_history(p_origin, now(), p_since, p_from, p_to, p_filial, t.created_at, t.start_date, t.filial)
  )
  SELECT jsonb_build_object(
    'atividades', (SELECT count(*) FROM h),
    'clientes', (SELECT count(DISTINCT COALESCE('c:' || NULLIF(lower(trim(h.clientcode)), ''), 'n:' || lower(trim(COALESCE(h.client, ''))))) FROM h),
    'visitas', (SELECT count(*) FROM h WHERE h.task_type IN ('visita','prospection','technical_visit')),
    'ligacoes', (SELECT count(*) FROM h WHERE h.task_type = 'ligacao'),
    'checklists', (SELECT count(*) FROM h WHERE h.task_type = 'checklist'),
    'negociacoes_abertas', p.n_neg,
    'valor_ofertado', p.ofertado,
    'valor_ja_vendido', p.vendido,
    'saldo_em_aberto', p.saldo,
    'retornos_pendentes', p.n_ret,
    'atividades_pendentes', p.n_open,
    'pendencias_total', p.n_all,
    'programacoes', (SELECT count(*) FROM public.visit_schedules vs
                      WHERE vs.seller_id = p_origin AND vs.status = 'planejado'
                        AND private.cht_schedule_in_scope(p_from, p_to, p_filial, vs.created_at, vs.filial_id, vs.filial)),
    'historicos_em_posse', (SELECT count(*) FROM public.commercial_history_transfers tr
                             WHERE tr.current_holder_id = p_origin
                               AND private.cht_held_in_scope(p_from, p_to, p_filial, tr.held_since, tr.scope_filial_id, tr.origin_filial_id))
  )
  FROM (
    SELECT COALESCE(sum(x.negotiations), 0) AS n_neg,
           COALESCE(sum(x.offered) FILTER (WHERE x.has_negotiation), 0) AS ofertado,
           COALESCE(sum(x.sold) FILTER (WHERE x.has_negotiation), 0) AS vendido,
           COALESCE(sum(x.balance), 0) AS saldo,
           count(*) FILTER (WHERE x.has_return) AS n_ret,
           count(*) FILTER (WHERE x.has_open_task) AS n_open,
           count(*) AS n_all
    FROM private.cht_open_tasks_scoped(p_origin, p_from, p_to, p_filial) x
  ) p
$$;

-- 4. Acesso e proteção do histórico recebido passam a respeitar o escopo -----------------------
CREATE OR REPLACE FUNCTION private.cht_holds_task(p_task_id uuid)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public', 'pg_temp' AS $$
  SELECT auth.uid() IS NOT NULL
     AND public.is_active_approved_user()
     AND EXISTS (
       SELECT 1
       FROM public.tasks t
       JOIN public.commercial_history_transfers tr ON tr.origin_user_id = t.created_by
       WHERE t.id = p_task_id
         AND tr.current_holder_id = auth.uid()
         AND private.cht_in_history(tr.origin_user_id, tr.created_at, tr.period_start, tr.scope_from, tr.scope_to, tr.scope_filial_id, t.created_at, t.start_date, t.filial)
     )
$$;

CREATE OR REPLACE FUNCTION private.cht_task_protected(p_task_id uuid)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public', 'pg_temp' AS $$
  SELECT p_task_id IS NOT NULL AND (
    EXISTS (SELECT 1 FROM public.task_commercial_responsibles r WHERE r.task_id = p_task_id)
    OR EXISTS (SELECT 1 FROM public.commercial_sale_credits cr WHERE cr.task_id = p_task_id)
    OR EXISTS (SELECT 1
                 FROM public.tasks t
                 JOIN public.commercial_history_transfers tr ON tr.origin_user_id = t.created_by
                WHERE t.id = p_task_id
                  AND private.cht_in_history(tr.origin_user_id, tr.created_at, tr.period_start, tr.scope_from, tr.scope_to, tr.scope_filial_id, t.created_at, t.start_date, t.filial)))
$$;

CREATE OR REPLACE FUNCTION private.cht_received_history(p_origin uuid, p_search text, p_limit integer, p_offset integer)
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
  v_total integer;
  v_items jsonb;
BEGIN
  IF v_uid IS NULL OR NOT public.is_active_approved_user() THEN
    RAISE EXCEPTION 'Acesso negado' USING ERRCODE = '42501';
  END IF;
  v_mine := private.cht_my_task_ids();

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
    WHERE tr.current_holder_id = v_uid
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

-- 5. Resumo e transferência com escopo (substituem as versões de dois campos) ------------------
DROP FUNCTION public.get_history_transfer_preview(uuid, uuid);
DROP FUNCTION public.execute_history_transfer(uuid, uuid);
DROP FUNCTION private.cht_preview(uuid, uuid);
DROP FUNCTION private.cht_execute(uuid, uuid);

CREATE FUNCTION private.cht_preview(p_origin uuid, p_target uuid, p_from date DEFAULT NULL::date, p_to date DEFAULT NULL::date, p_filial_id uuid DEFAULT NULL::uuid, p_role text DEFAULT NULL::text)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE v_o record; v_since timestamptz; v_last_target text; v_conf jsonb := '[]'::jsonb;
BEGIN
  IF NOT private.cht_is_manager() THEN
    RAISE EXCEPTION 'Acesso negado' USING ERRCODE = '42501';
  END IF;
  SELECT p.user_id, p.name, f.nome AS filial_nome, (p.employment_status = 'active') AS is_active
    INTO v_o
  FROM public.profiles p LEFT JOIN public.filiais f ON f.id = p.filial_id
  WHERE p.user_id = p_origin;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Vendedor de origem não encontrado' USING ERRCODE = 'P0002';
  END IF;

  IF p_from IS NOT NULL AND p_to IS NOT NULL AND p_from > p_to THEN
    RAISE EXCEPTION 'A data inicial do período não pode ser posterior à final' USING ERRCODE = '22023';
  END IF;
  -- Escopo por cargo sem datas NUNCA vale como todo o histórico: o período é obrigatório.
  IF NULLIF(trim(COALESCE(p_role, '')), '') IS NOT NULL AND p_from IS NULL AND p_to IS NULL THEN
    RAISE EXCEPTION 'Informe o período de atuação no cargo selecionado' USING ERRCODE = '22023';
  END IF;

  -- Só a transferência anterior de TODO o histórico limita o período; as com escopo
  -- são descontadas registro a registro.
  SELECT tr.created_at, tr.target_name INTO v_since, v_last_target
  FROM public.commercial_history_transfers tr
  WHERE tr.origin_user_id = p_origin AND NOT (tr.scope_from IS NOT NULL OR tr.scope_to IS NOT NULL OR tr.scope_filial_id IS NOT NULL)
  ORDER BY tr.created_at DESC LIMIT 1;

  IF p_target IS NOT NULL THEN
    SELECT COALESCE(jsonb_agg(jsonb_build_object(
             'schedule_id', vs.id, 'client_code', vs.client_code, 'client_name', vs.client_name, 'planned_date', vs.planned_date)
             ORDER BY vs.planned_date, vs.client_name), '[]'::jsonb)
      INTO v_conf
    FROM public.visit_schedules vs
    WHERE vs.seller_id = p_origin AND vs.status = 'planejado'
      AND private.cht_schedule_in_scope(p_from, p_to, p_filial_id, vs.created_at, vs.filial_id, vs.filial)
      AND EXISTS (SELECT 1 FROM public.visit_schedules x
                   WHERE x.seller_id = p_target AND x.client_code = vs.client_code AND x.planned_date = vs.planned_date);
  END IF;

  RETURN jsonb_build_object(
    'enabled', private.cht_enabled(),
    'origin', jsonb_build_object('user_id', v_o.user_id, 'name', v_o.name, 'filial_nome', v_o.filial_nome, 'is_active', v_o.is_active),
    'period_start', v_since,
    'last_transfer_to', v_last_target,
    'counts', private.cht_counts(p_origin, v_since, p_from, p_to, p_filial_id),
    'scope', jsonb_build_object('from', p_from, 'to', p_to, 'filial_id', p_filial_id, 'role', NULLIF(trim(COALESCE(p_role, '')), '')),
    'schedule_conflicts', v_conf
  );
END $function$;

CREATE FUNCTION private.cht_execute(p_origin uuid, p_target uuid, p_from date DEFAULT NULL::date, p_to date DEFAULT NULL::date, p_filial_id uuid DEFAULT NULL::uuid, p_role text DEFAULT NULL::text)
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

  -- Transferência repetida sem nada novo: recusa (evita duplicidade).
  IF COALESCE((v_counts->>'atividades')::bigint, 0) = 0
     AND COALESCE((v_counts->>'pendencias_total')::bigint, 0) = 0
     AND COALESCE((v_counts->>'programacoes')::bigint, 0) = 0
     AND COALESCE((v_counts->>'historicos_em_posse')::bigint, 0) = 0 THEN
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

  RETURN v_id;
END $function$;

-- 6. Período sugerido por cargo, a partir do registro de trocas de cargo ----------------------
CREATE FUNCTION private.cht_role_periods(p_origin uuid)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path TO 'public', 'pg_temp' AS $$
DECLARE v jsonb;
BEGIN
  IF NOT private.cht_is_manager() THEN
    RAISE EXCEPTION 'Acesso negado' USING ERRCODE = '42501';
  END IF;
  WITH ev AS (
    SELECT s.created_at AS ts, s.metadata->>'new_role' AS role,
           (SELECT a.old_values->>'old_role' FROM public.audit_log a
             WHERE a.table_name = 'profiles' AND a.operation = 'role_change' AND a.created_at = s.created_at
             LIMIT 1) AS old_role
    FROM public.security_audit_log s
    WHERE s.event_type = 'user_role_updated'
      AND s.metadata->>'target_user_id' = p_origin::text
      AND s.metadata->>'new_role' IS NOT NULL
  ), d AS (
    SELECT ev.*, lag(ev.role) OVER (ORDER BY ev.ts) AS prev FROM ev
  ), ch AS (
    SELECT d.ts, d.role, d.old_role, row_number() OVER (ORDER BY d.ts) AS rn,
           lead(d.ts) OVER (ORDER BY d.ts) AS next_ts
    FROM d WHERE d.prev IS NULL OR d.prev <> d.role
  ), per AS (
    -- Sem sobreposição: cada cargo termina na véspera da troca; o seguinte começa no dia da troca.
    -- cargo anterior à primeira troca registrada
    SELECT ch.old_role AS role, NULL::date AS d_from, (ch.ts AT TIME ZONE 'America/Sao_Paulo')::date - 1 AS d_to, 0 AS ord
    FROM ch WHERE ch.rn = 1 AND ch.old_role IS NOT NULL AND ch.old_role <> ch.role
    UNION ALL
    SELECT ch.role,
           CASE WHEN ch.rn = 1 AND ch.old_role = ch.role THEN NULL ELSE (ch.ts AT TIME ZONE 'America/Sao_Paulo')::date END,
           (ch.next_ts AT TIME ZONE 'America/Sao_Paulo')::date - 1, ch.rn::int
    FROM ch
    UNION ALL
    -- sem nenhuma troca registrada: cargo atual, sem datas
    SELECT ur.role::text, NULL::date, NULL::date, 1
    FROM public.user_roles ur
    WHERE ur.user_id = p_origin AND NOT EXISTS (SELECT 1 FROM ch)
  )
  SELECT COALESCE(jsonb_agg(jsonb_build_object('role', per.role, 'from', per.d_from, 'to', per.d_to) ORDER BY per.ord), '[]'::jsonb)
    INTO v FROM per;
  RETURN v;
END $$;

-- 7. Permissões (mesmo padrão das funções atuais) -----------------------------------------------
REVOKE ALL ON FUNCTION private.cht_scope_ok(date, date, uuid, date, text) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION private.cht_schedule_in_scope(date, date, uuid, timestamptz, uuid, text) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION private.cht_held_in_scope(date, date, uuid, timestamptz, uuid, uuid) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION private.cht_in_history(uuid, timestamptz, timestamptz, date, date, uuid, timestamptz, date, text) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION private.cht_open_tasks_scoped(uuid, date, date, uuid) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION private.cht_counts(uuid, timestamptz, date, date, uuid) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION private.cht_preview(uuid, uuid, date, date, uuid, text) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION private.cht_execute(uuid, uuid, date, date, uuid, text) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION private.cht_role_periods(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION private.cht_preview(uuid, uuid, date, date, uuid, text) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION private.cht_execute(uuid, uuid, date, date, uuid, text) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION private.cht_role_periods(uuid) TO authenticated, service_role;

-- 8. Funções chamadas pelo aplicativo (uma única assinatura cada; os novos campos são opcionais) --
CREATE FUNCTION public.get_history_transfer_preview(p_origin uuid, p_target uuid, p_from date DEFAULT NULL, p_to date DEFAULT NULL, p_filial_id uuid DEFAULT NULL, p_role text DEFAULT NULL)
RETURNS jsonb LANGUAGE sql STABLE SET search_path TO 'public', 'pg_temp' AS $$ SELECT private.cht_preview(p_origin, p_target, p_from, p_to, p_filial_id, p_role) $$;

CREATE FUNCTION public.execute_history_transfer(p_origin uuid, p_target uuid, p_from date DEFAULT NULL, p_to date DEFAULT NULL, p_filial_id uuid DEFAULT NULL, p_role text DEFAULT NULL)
RETURNS uuid LANGUAGE sql SET search_path TO 'public', 'pg_temp' AS $$ SELECT private.cht_execute(p_origin, p_target, p_from, p_to, p_filial_id, p_role) $$;

CREATE FUNCTION public.get_history_transfer_role_periods(p_origin uuid)
RETURNS jsonb LANGUAGE sql STABLE SET search_path TO 'public', 'pg_temp' AS $$ SELECT private.cht_role_periods(p_origin) $$;

REVOKE ALL ON FUNCTION public.get_history_transfer_preview(uuid, uuid, date, date, uuid, text) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.execute_history_transfer(uuid, uuid, date, date, uuid, text) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.get_history_transfer_role_periods(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_history_transfer_preview(uuid, uuid, date, date, uuid, text) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.execute_history_transfer(uuid, uuid, date, date, uuid, text) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.get_history_transfer_role_periods(uuid) TO authenticated, service_role;