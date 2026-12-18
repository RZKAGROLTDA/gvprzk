-- =====================================================================
-- Transferência de Histórico Comercial — Etapa 1 (versão 6)
-- Não regrava tasks, opportunities, opportunity_items, products ou
-- task_followups. Não altera políticas existentes (apenas soma novas).
-- A transferência nasce DESABILITADA (private.cht_enabled() = false).
-- =====================================================================

-- 1. Tabelas -----------------------------------------------------------
CREATE TABLE public.commercial_history_transfers (
  id uuid NOT NULL DEFAULT gen_random_uuid() PRIMARY KEY,
  origin_user_id uuid NOT NULL,
  origin_name text NOT NULL DEFAULT '',
  origin_filial_id uuid,
  origin_filial_nome text,
  target_user_id uuid NOT NULL,
  target_name text NOT NULL DEFAULT '',
  target_filial_id uuid,
  target_filial_nome text,
  current_holder_id uuid NOT NULL,
  period_start timestamptz,
  transferred_by uuid NOT NULL,
  transferred_by_name text NOT NULL DEFAULT '',
  counts jsonb NOT NULL DEFAULT '{}'::jsonb,
  schedule_conflicts jsonb NOT NULL DEFAULT '[]'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT cht_not_self CHECK (origin_user_id <> target_user_id)
);
CREATE INDEX idx_cht_current_holder ON public.commercial_history_transfers (current_holder_id);
CREATE INDEX idx_cht_origin_created ON public.commercial_history_transfers (origin_user_id, created_at);
REVOKE ALL ON public.commercial_history_transfers FROM PUBLIC, anon, authenticated;
GRANT ALL ON public.commercial_history_transfers TO service_role;
ALTER TABLE public.commercial_history_transfers ENABLE ROW LEVEL SECURITY;

-- Responsável comercial atual da atividade (o autor continua em tasks.created_by).
-- Sem ON DELETE CASCADE: a atividade com histórico transferido não pode ser excluída.
-- sold_baseline = quantidade já vendida de cada item no momento da transferência.
CREATE TABLE public.task_commercial_responsibles (
  id uuid NOT NULL DEFAULT gen_random_uuid() PRIMARY KEY,
  task_id uuid NOT NULL REFERENCES public.tasks(id),
  responsible_user_id uuid NOT NULL,
  previous_user_id uuid NOT NULL,
  transfer_id uuid NOT NULL REFERENCES public.commercial_history_transfers(id),
  sold_baseline jsonb NOT NULL DEFAULT '{}'::jsonb,
  started_at timestamptz NOT NULL DEFAULT now(),
  ended_at timestamptz
);
CREATE UNIQUE INDEX uq_tcr_current ON public.task_commercial_responsibles (task_id) WHERE ended_at IS NULL;
CREATE INDEX idx_tcr_responsible_current ON public.task_commercial_responsibles (responsible_user_id) WHERE ended_at IS NULL;
CREATE INDEX idx_tcr_task ON public.task_commercial_responsibles (task_id);
CREATE INDEX idx_tcr_transfer ON public.task_commercial_responsibles (transfer_id);
REVOKE ALL ON public.task_commercial_responsibles FROM PUBLIC, anon, authenticated;
GRANT ALL ON public.task_commercial_responsibles TO service_role;
ALTER TABLE public.task_commercial_responsibles ENABLE ROW LEVEL SECURITY;

-- Vendas por responsável, POR NEGOCIAÇÃO (somente negociações transferidas).
-- opportunity_id nulo = atividade antiga sem negociação cadastrada.
CREATE TABLE public.commercial_sale_credits (
  id uuid NOT NULL DEFAULT gen_random_uuid() PRIMARY KEY,
  task_id uuid NOT NULL REFERENCES public.tasks(id),
  opportunity_id uuid REFERENCES public.opportunities(id),
  seller_id uuid NOT NULL,
  amount numeric NOT NULL,
  sale_date date NOT NULL,
  source text NOT NULL,
  transfer_id uuid REFERENCES public.commercial_history_transfers(id),
  corrects_credit_id uuid REFERENCES public.commercial_sale_credits(id),
  recorded_by uuid,
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT csc_source_check CHECK (source IN ('baseline','sale','correction')),
  CONSTRAINT csc_amount_not_zero CHECK (amount <> 0),
  -- Toda correção indica a venda que está sendo corrigida.
  CONSTRAINT csc_correction_link CHECK ((source = 'correction') = (corrects_credit_id IS NOT NULL))
);
CREATE INDEX idx_csc_task ON public.commercial_sale_credits (task_id);
CREATE INDEX idx_csc_opportunity ON public.commercial_sale_credits (opportunity_id);
CREATE INDEX idx_csc_seller_date ON public.commercial_sale_credits (seller_id, sale_date);
CREATE INDEX idx_csc_corrects ON public.commercial_sale_credits (corrects_credit_id) WHERE corrects_credit_id IS NOT NULL;
-- Um único valor de partida por negociação (impede duplicidade).
CREATE UNIQUE INDEX uq_csc_baseline_opportunity ON public.commercial_sale_credits (opportunity_id)
  WHERE source = 'baseline' AND opportunity_id IS NOT NULL;
CREATE UNIQUE INDEX uq_csc_baseline_task ON public.commercial_sale_credits (task_id)
  WHERE source = 'baseline' AND opportunity_id IS NULL;
REVOKE ALL ON public.commercial_sale_credits FROM PUBLIC, anon, authenticated;
GRANT ALL ON public.commercial_sale_credits TO service_role;
ALTER TABLE public.commercial_sale_credits ENABLE ROW LEVEL SECURITY;

-- 2. Verificações internas ---------------------------------------------
-- Chave geral: a transferência só funciona quando a Etapa 2 a habilitar.
CREATE FUNCTION private.cht_enabled()
RETURNS boolean LANGUAGE sql STABLE
SET search_path TO 'public', 'pg_temp' AS $$ SELECT false $$;

CREATE FUNCTION private.cht_is_manager()
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER
SET search_path TO 'public', 'pg_temp' AS $$
  SELECT auth.uid() IS NOT NULL
     AND public.is_active_approved_user()
     AND (public.has_role(auth.uid(), 'admin'::app_role) OR public.has_role(auth.uid(), 'manager'::app_role))
$$;

-- Atividades cuja responsabilidade comercial atual é do chamador.
CREATE FUNCTION private.cht_my_task_ids()
RETURNS uuid[] LANGUAGE sql STABLE SECURITY DEFINER
SET search_path TO 'public', 'pg_temp' AS $$
  SELECT CASE
    WHEN auth.uid() IS NOT NULL AND public.is_active_approved_user() THEN
      COALESCE((SELECT array_agg(r.task_id)
                  FROM public.task_commercial_responsibles r
                 WHERE r.responsible_user_id = auth.uid() AND r.ended_at IS NULL), '{}'::uuid[])
    ELSE '{}'::uuid[]
  END
$$;

-- O chamador atua nesta atividade SOMENTE por ser o responsável atual
-- (não é o autor, nem gerente, nem administrador)?
CREATE FUNCTION private.cht_is_responsible_only(p_task_id uuid)
RETURNS boolean LANGUAGE plpgsql STABLE SECURITY DEFINER
SET search_path TO 'public', 'pg_temp' AS $$
DECLARE v_uid uuid := auth.uid();
BEGIN
  IF v_uid IS NULL OR p_task_id IS NULL THEN RETURN false; END IF;
  IF NOT EXISTS (SELECT 1 FROM public.task_commercial_responsibles r
                  WHERE r.task_id = p_task_id AND r.responsible_user_id = v_uid AND r.ended_at IS NULL) THEN
    RETURN false;
  END IF;
  IF EXISTS (SELECT 1 FROM public.tasks t WHERE t.id = p_task_id AND t.created_by = v_uid) THEN RETURN false; END IF;
  IF public.has_role(v_uid, 'manager'::app_role) OR public.has_role(v_uid, 'admin'::app_role) THEN RETURN false; END IF;
  RETURN true;
END $$;

-- A atividade pertence a um histórico que o chamador detém (somente consulta)?
CREATE FUNCTION private.cht_holds_task(p_task_id uuid)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER
SET search_path TO 'public', 'pg_temp' AS $$
  SELECT auth.uid() IS NOT NULL
     AND public.is_active_approved_user()
     AND EXISTS (
       SELECT 1
       FROM public.tasks t
       JOIN public.commercial_history_transfers tr ON tr.origin_user_id = t.created_by
       WHERE t.id = p_task_id
         AND tr.current_holder_id = auth.uid()
         AND t.created_at <= tr.created_at
         AND (tr.period_start IS NULL OR t.created_at > tr.period_start)
     )
$$;

CREATE FUNCTION private.cht_can_read_task(p_task_id uuid)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER
SET search_path TO 'public', 'pg_temp' AS $$
  SELECT p_task_id = ANY (private.cht_my_task_ids()) OR private.cht_holds_task(p_task_id)
$$;

CREATE FUNCTION private.cht_task_has_opportunity(p_task_id uuid)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER
SET search_path TO 'public', 'pg_temp' AS $$
  SELECT EXISTS (SELECT 1 FROM public.opportunities op WHERE op.task_id = p_task_id)
$$;

-- Vendido de uma atividade antiga SEM negociação cadastrada.
CREATE FUNCTION private.cht_legacy_sold(p_task_id uuid)
RETURNS numeric LANGUAGE sql STABLE SECURITY DEFINER
SET search_path TO 'public', 'pg_temp' AS $$
  SELECT COALESCE((
    SELECT CASE lower(COALESCE(t.sales_type, ''))
             WHEN 'ganho' THEN COALESCE(t.sales_value, 0)
             WHEN 'parcial' THEN COALESCE(t.partial_sales_value, 0)
             ELSE 0 END
      FROM public.tasks t WHERE t.id = p_task_id), 0)
$$;

-- Valor vendido da atividade: soma de TODAS as negociações vinculadas.
CREATE FUNCTION private.cht_task_sold(p_task_id uuid)
RETURNS numeric LANGUAGE sql STABLE SECURITY DEFINER
SET search_path TO 'public', 'pg_temp' AS $$
  SELECT CASE
    WHEN private.cht_task_has_opportunity(p_task_id) THEN
      COALESCE((SELECT sum(op.valor_venda_fechada) FROM public.opportunities op WHERE op.task_id = p_task_id), 0)
    ELSE private.cht_legacy_sold(p_task_id)
  END
$$;

-- Atividades com pendência cujo responsável atual é p_owner.
-- Saldo calculado POR NEGOCIAÇÃO e somado uma única vez por atividade.
CREATE FUNCTION private.cht_open_tasks(p_owner uuid)
RETURNS TABLE(task_id uuid, has_negotiation boolean, has_return boolean, has_open_task boolean,
              negotiations integer, offered numeric, sold numeric, balance numeric)
LANGUAGE sql STABLE SECURITY DEFINER
SET search_path TO 'public', 'pg_temp' AS $$
  SELECT t.id, neg.is_open, ret.is_open, act.is_open, neg.n_open, neg.offered, neg.sold, neg.balance
  FROM public.tasks t
  LEFT JOIN public.task_commercial_responsibles r ON r.task_id = t.id AND r.ended_at IS NULL
  CROSS JOIN LATERAL (
    SELECT count(*) AS n,
           count(*) FILTER (WHERE op.status = 'Prospect'
                               OR (op.status = 'Venda Parcial' AND op.valor_total_oportunidade > op.valor_venda_fechada)) AS n_open,
           COALESCE(sum(op.valor_total_oportunidade), 0) AS offered,
           COALESCE(sum(op.valor_venda_fechada), 0) AS sold,
           COALESCE(sum(GREATEST(op.valor_total_oportunidade - op.valor_venda_fechada, 0))
                    FILTER (WHERE op.status = 'Prospect'
                               OR (op.status = 'Venda Parcial' AND op.valor_total_oportunidade > op.valor_venda_fechada)), 0) AS balance
    FROM public.opportunities op
    WHERE op.task_id = t.id
  ) o
  CROSS JOIN LATERAL (
    SELECT (lower(COALESCE(t.sales_type, '')) = 'prospect'
            OR (lower(COALESCE(t.sales_type, '')) = 'parcial' AND COALESCE(t.sales_value, 0) > COALESCE(t.partial_sales_value, 0))) AS is_open,
           CASE lower(COALESCE(t.sales_type, ''))
             WHEN 'ganho' THEN COALESCE(t.sales_value, 0)
             WHEN 'parcial' THEN COALESCE(t.partial_sales_value, 0)
             ELSE 0 END AS sold
  ) lg
  CROSS JOIN LATERAL (
    SELECT CASE WHEN o.n > 0 THEN o.n_open > 0 ELSE lg.is_open END AS is_open,
           (CASE WHEN o.n > 0 THEN o.n_open WHEN lg.is_open THEN 1 ELSE 0 END)::integer AS n_open,
           CASE WHEN o.n > 0 THEN o.offered ELSE COALESCE(t.sales_value, 0) END AS offered,
           CASE WHEN o.n > 0 THEN o.sold ELSE lg.sold END AS sold,
           CASE WHEN o.n > 0 THEN o.balance
                WHEN lg.is_open THEN GREATEST(COALESCE(t.sales_value, 0) - lg.sold, 0)
                ELSE 0 END AS balance
  ) neg
  CROSS JOIN LATERAL (
    SELECT EXISTS (SELECT 1 FROM public.task_followups f
                    WHERE f.task_id = t.id AND f.followup_status = 'pendente' AND f.next_return_date IS NOT NULL) AS is_open
  ) ret
  CROSS JOIN LATERAL (
    SELECT (t.next_action_date IS NOT NULL AND COALESCE(t.status, 'pending') NOT IN ('closed','completed')) AS is_open
  ) act
  WHERE ((r.id IS NULL AND t.created_by = p_owner) OR r.responsible_user_id = p_owner)
    AND (neg.is_open OR ret.is_open OR act.is_open)
$$;

CREATE FUNCTION private.cht_counts(p_origin uuid, p_since timestamptz)
RETURNS jsonb LANGUAGE sql STABLE SECURITY DEFINER
SET search_path TO 'public', 'pg_temp' AS $$
  SELECT jsonb_build_object(
    'atividades', (SELECT count(*) FROM public.tasks t WHERE t.created_by = p_origin AND (p_since IS NULL OR t.created_at > p_since)),
    'clientes', (SELECT count(DISTINCT COALESCE('c:' || NULLIF(lower(trim(t.clientcode)), ''), 'n:' || lower(trim(COALESCE(t.client, '')))))
                   FROM public.tasks t WHERE t.created_by = p_origin AND (p_since IS NULL OR t.created_at > p_since)),
    'visitas', (SELECT count(*) FROM public.tasks t WHERE t.created_by = p_origin AND (p_since IS NULL OR t.created_at > p_since)
                  AND t.task_type IN ('visita','prospection','technical_visit')),
    'ligacoes', (SELECT count(*) FROM public.tasks t WHERE t.created_by = p_origin AND (p_since IS NULL OR t.created_at > p_since)
                   AND t.task_type = 'ligacao'),
    'checklists', (SELECT count(*) FROM public.tasks t WHERE t.created_by = p_origin AND (p_since IS NULL OR t.created_at > p_since)
                     AND t.task_type = 'checklist'),
    'negociacoes_abertas', p.n_neg,
    'valor_ofertado', p.ofertado,
    'valor_ja_vendido', p.vendido,
    'saldo_em_aberto', p.saldo,
    'retornos_pendentes', p.n_ret,
    'atividades_pendentes', p.n_open,
    'pendencias_total', p.n_all,
    'programacoes', (SELECT count(*) FROM public.visit_schedules vs WHERE vs.seller_id = p_origin AND vs.status = 'planejado'),
    'historicos_em_posse', (SELECT count(*) FROM public.commercial_history_transfers tr WHERE tr.current_holder_id = p_origin)
  )
  FROM (
    SELECT COALESCE(sum(x.negotiations), 0) AS n_neg,
           COALESCE(sum(x.offered) FILTER (WHERE x.has_negotiation), 0) AS ofertado,
           COALESCE(sum(x.sold) FILTER (WHERE x.has_negotiation), 0) AS vendido,
           COALESCE(sum(x.balance), 0) AS saldo,
           count(*) FILTER (WHERE x.has_return) AS n_ret,
           count(*) FILTER (WHERE x.has_open_task) AS n_open,
           count(*) AS n_all
    FROM private.cht_open_tasks(p_origin) x
  ) p
$$;

-- A atividade faz parte de um histórico comercial transferido?
CREATE FUNCTION private.cht_task_protected(p_task_id uuid)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER
SET search_path TO 'public', 'pg_temp' AS $$
  SELECT p_task_id IS NOT NULL AND (
    EXISTS (SELECT 1 FROM public.task_commercial_responsibles r WHERE r.task_id = p_task_id)
    OR EXISTS (SELECT 1 FROM public.commercial_sale_credits cr WHERE cr.task_id = p_task_id)
    OR EXISTS (SELECT 1
                 FROM public.tasks t
                 JOIN public.commercial_history_transfers tr ON tr.origin_user_id = t.created_by
                WHERE t.id = p_task_id
                  AND t.created_at <= tr.created_at
                  AND (tr.period_start IS NULL OR t.created_at > tr.period_start)))
$$;

-- Exclusão: atividade, negociação, item, produto e acompanhamento de um
-- histórico transferido não podem ser excluídos por ninguém pelo aplicativo
-- (as políticas de exclusão existentes continuam valendo para os demais registros).
CREATE FUNCTION private.cht_block_delete()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER
SET search_path TO 'public', 'pg_temp' AS $$
DECLARE v_task uuid;
BEGIN
  IF TG_TABLE_NAME = 'tasks' THEN
    v_task := OLD.id;
  ELSIF TG_TABLE_NAME = 'opportunity_items' THEN
    SELECT op.task_id INTO v_task FROM public.opportunities op WHERE op.id = OLD.opportunity_id;
  ELSE
    v_task := OLD.task_id;
  END IF;
  IF private.cht_task_protected(v_task) THEN
    RAISE EXCEPTION 'Este registro faz parte de um histórico comercial transferido e não pode ser excluído'
      USING ERRCODE = '42501';
  END IF;
  RETURN OLD;
END $$;

CREATE TRIGGER cht_block_delete BEFORE DELETE ON public.tasks
FOR EACH ROW EXECUTE FUNCTION private.cht_block_delete();
CREATE TRIGGER cht_block_delete BEFORE DELETE ON public.opportunities
FOR EACH ROW EXECUTE FUNCTION private.cht_block_delete();
CREATE TRIGGER cht_block_delete BEFORE DELETE ON public.opportunity_items
FOR EACH ROW EXECUTE FUNCTION private.cht_block_delete();
CREATE TRIGGER cht_block_delete BEFORE DELETE ON public.products
FOR EACH ROW EXECUTE FUNCTION private.cht_block_delete();
CREATE TRIGGER cht_block_delete BEFORE DELETE ON public.task_followups
FOR EACH ROW EXECUTE FUNCTION private.cht_block_delete();

-- 3. Vendas por responsável: registro automático -----------------------
-- Regras:
--  * só atua em atividade que já teve a responsabilidade transferida;
--  * um salvamento por vez por atividade (trava), e o valor é sempre a
--    diferença entre o vendido real e o já creditado: repetir o
--    salvamento não gera crédito novo;
--  * aumento salvo pelo responsável atual = venda nova dele; redução salva
--    por ele = estorno das próprias vendas (nunca das de outro vendedor);
--  * ajuste salvo por qualquer outra pessoa (gerente, administrador,
--    supervisor, autor) é CORREÇÃO, nunca venda nova:
--      - nenhuma venda registrada: o salvamento é recusado (a venda de uma
--        negociação recebida é registrada pelo responsável atual);
--      - uma única venda registrada: a correção é dessa venda;
--      - mais de uma venda (vendedores ou datas diferentes): o salvamento é
--        recusado; a correção deve indicar a venda (cht_correct_sale);
--  * toda correção fica ligada à venda corrigida, com o mesmo vendedor e data;
--  * qualquer falha interrompe o salvamento (nada é ignorado).

-- Vendas (não correções) de uma negociação, com o valor atual de cada uma.
CREATE FUNCTION private.cht_sales_of(p_task_id uuid, p_opportunity_id uuid)
RETURNS TABLE(credit_id uuid, seller_id uuid, sale_date date, created_at timestamptz, current_amount numeric)
LANGUAGE sql STABLE SECURITY DEFINER
SET search_path TO 'public', 'pg_temp' AS $$
  SELECT b.id, b.seller_id, b.sale_date, b.created_at,
         b.amount + COALESCE((SELECT sum(x.amount) FROM public.commercial_sale_credits x WHERE x.corrects_credit_id = b.id), 0)
  FROM public.commercial_sale_credits b
  WHERE b.task_id = p_task_id
    AND b.opportunity_id IS NOT DISTINCT FROM p_opportunity_id
    AND b.source <> 'correction'
$$;

CREATE FUNCTION private.cht_record_sale(p_task_id uuid, p_opportunity_id uuid)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER
SET search_path TO 'public', 'pg_temp' AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_today date := (now() AT TIME ZONE 'America/Sao_Paulo')::date;
  v_author uuid;
  v_resp uuid;
  v_sold numeric;
  v_credited numeric;
  v_delta numeric;
  v_rest numeric;
  v_take numeric;
  v_n integer;
  c record;
BEGIN
  IF NOT EXISTS (SELECT 1 FROM public.task_commercial_responsibles r WHERE r.task_id = p_task_id) THEN
    RETURN; -- negociação nunca transferida: cálculo atual permanece
  END IF;
  -- Durante a correção indicada pelo gestor, quem grava o crédito é cht_correct_sale.
  IF COALESCE(current_setting('cht.in_correction', true), '') = 'on' AND private.cht_is_manager() THEN
    RETURN;
  END IF;

  PERFORM pg_advisory_xact_lock(hashtext('csc:' || p_task_id::text));

  SELECT t.created_by INTO v_author FROM public.tasks t WHERE t.id = p_task_id;
  IF NOT FOUND THEN RETURN; END IF;

  SELECT r.responsible_user_id INTO v_resp
  FROM public.task_commercial_responsibles r
  WHERE r.task_id = p_task_id AND r.ended_at IS NULL;
  v_resp := COALESCE(v_resp, v_author);

  IF p_opportunity_id IS NULL THEN
    -- Havendo negociação cadastrada, é ela que vale (evita contar duas vezes).
    IF private.cht_task_has_opportunity(p_task_id) THEN RETURN; END IF;
    v_sold := private.cht_legacy_sold(p_task_id);
  ELSE
    SELECT op.valor_venda_fechada INTO v_sold
    FROM public.opportunities op WHERE op.id = p_opportunity_id AND op.task_id = p_task_id;
    IF NOT FOUND THEN RETURN; END IF;
    -- Primeira negociação cadastrada em atividade antiga herda os créditos já registrados.
    IF (SELECT count(*) FROM public.opportunities op WHERE op.task_id = p_task_id) = 1 THEN
      UPDATE public.commercial_sale_credits
         SET opportunity_id = p_opportunity_id
       WHERE task_id = p_task_id AND opportunity_id IS NULL;
    END IF;
  END IF;

  SELECT COALESCE(sum(cr.amount), 0) INTO v_credited
  FROM public.commercial_sale_credits cr
  WHERE cr.task_id = p_task_id AND cr.opportunity_id IS NOT DISTINCT FROM p_opportunity_id;

  v_delta := COALESCE(v_sold, 0) - v_credited;
  IF v_delta = 0 THEN RETURN; END IF;

  -- (a) Quem salva é o responsável atual.
  IF v_uid IS NOT NULL AND v_uid = v_resp THEN
    IF v_delta > 0 THEN
      INSERT INTO public.commercial_sale_credits (task_id, opportunity_id, seller_id, amount, sale_date, source, recorded_by)
      VALUES (p_task_id, p_opportunity_id, v_resp, v_delta, v_today, 'sale', v_uid);
      RETURN;
    END IF;
    -- Estorno somente das próprias vendas, da mais recente para a mais antiga.
    v_rest := -v_delta;
    FOR c IN
      SELECT s.credit_id, s.sale_date, s.current_amount
      FROM private.cht_sales_of(p_task_id, p_opportunity_id) s
      WHERE s.seller_id = v_uid AND s.current_amount > 0
      ORDER BY s.created_at DESC
    LOOP
      EXIT WHEN v_rest <= 0;
      v_take := LEAST(c.current_amount, v_rest);
      INSERT INTO public.commercial_sale_credits (task_id, opportunity_id, seller_id, amount, sale_date, source, corrects_credit_id, recorded_by)
      VALUES (p_task_id, p_opportunity_id, v_uid, -v_take, c.sale_date, 'correction', c.credit_id, v_uid);
      v_rest := v_rest - v_take;
    END LOOP;
    IF v_rest > 0 THEN
      RAISE EXCEPTION 'Não é possível reduzir valores vendidos por outro vendedor' USING ERRCODE = '42501';
    END IF;
    RETURN;
  END IF;

  -- (b) Quem salva não é o responsável atual: é correção, nunca venda nova.
  SELECT count(*)::int INTO v_n
  FROM private.cht_sales_of(p_task_id, p_opportunity_id) s WHERE s.current_amount > 0;

  IF v_n = 0 THEN
    IF v_delta < 0 THEN
      RAISE EXCEPTION 'Créditos de venda inconsistentes para a atividade % (diferença %)', p_task_id, v_delta
        USING ERRCODE = '23514';
    END IF;
    -- Não há venda a corrigir e uma alteração administrativa não gera venda nova.
    RAISE EXCEPTION 'A venda de uma negociação recebida deve ser registrada pelo responsável atual. Uma alteração administrativa não gera venda nova.'
      USING ERRCODE = '42501';
  END IF;

  IF v_n > 1 THEN
    RAISE EXCEPTION 'Esta negociação possui vendas de mais de um vendedor ou data. A correção precisa indicar qual venda está sendo corrigida.'
      USING ERRCODE = '42501';
  END IF;

  SELECT s.credit_id, s.seller_id, s.sale_date, s.current_amount INTO c
  FROM private.cht_sales_of(p_task_id, p_opportunity_id) s WHERE s.current_amount > 0;
  IF c.current_amount + v_delta < 0 THEN
    RAISE EXCEPTION 'Créditos de venda inconsistentes para a atividade % (diferença %)', p_task_id, v_delta
      USING ERRCODE = '23514';
  END IF;
  INSERT INTO public.commercial_sale_credits (task_id, opportunity_id, seller_id, amount, sale_date, source, corrects_credit_id, recorded_by)
  VALUES (p_task_id, p_opportunity_id, c.seller_id, v_delta, c.sale_date, 'correction', c.credit_id, v_uid);
END $$;

CREATE FUNCTION private.cht_trg_sale_opportunity()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER
SET search_path TO 'public', 'pg_temp' AS $$
BEGIN
  PERFORM private.cht_record_sale(NEW.task_id, NEW.id);
  RETURN NULL;
END $$;

CREATE FUNCTION private.cht_trg_sale_task()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER
SET search_path TO 'public', 'pg_temp' AS $$
BEGIN
  PERFORM private.cht_record_sale(NEW.id, NULL);
  RETURN NULL;
END $$;

CREATE TRIGGER cht_sale_credit_opportunity
AFTER INSERT OR UPDATE OF valor_venda_fechada ON public.opportunities
FOR EACH ROW EXECUTE FUNCTION private.cht_trg_sale_opportunity();

CREATE TRIGGER cht_sale_credit_task
AFTER UPDATE OF sales_type, sales_value, partial_sales_value ON public.tasks
FOR EACH ROW
WHEN (OLD.sales_type IS DISTINCT FROM NEW.sales_type
      OR OLD.sales_value IS DISTINCT FROM NEW.sales_value
      OR OLD.partial_sales_value IS DISTINCT FROM NEW.partial_sales_value)
EXECUTE FUNCTION private.cht_trg_sale_task();

-- 4. Proteção do histórico original -------------------------------------
-- Valem somente para quem atua apenas como responsável atual. Autor,
-- gerente e administrador continuam exatamente com o comportamento de hoje.

-- Atividade: autoria, datas, tipo, cliente, filial, descrição, valor ofertado,
-- fotos, documentos e equipamentos originais são mantidos (o formulário atual
-- reenvia esses campos; o valor original prevalece, sem erro).
CREATE FUNCTION private.cht_guard_task()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER
SET search_path TO 'public', 'pg_temp' AS $$
DECLARE v_n integer;
BEGIN
  -- Autoria de atividade com histórico transferido não muda, para ninguém.
  IF NEW.created_by IS DISTINCT FROM OLD.created_by AND private.cht_task_protected(OLD.id) THEN
    RAISE EXCEPTION 'A autoria de uma atividade de histórico comercial transferido não pode ser alterada'
      USING ERRCODE = '42501';
  END IF;
  -- Quem não é o responsável atual não muda a situação da venda de uma negociação
  -- recebida quando isso exigiria venda nova (nenhuma venda registrada) ou quando há
  -- vendas de mais de um vendedor ou data (a correção deve indicar a venda).
  IF auth.uid() IS NOT NULL
     AND NOT (COALESCE(current_setting('cht.in_correction', true), '') = 'on' AND private.cht_is_manager())
     AND lower(COALESCE(NEW.sales_type, '')) IS DISTINCT FROM lower(COALESCE(OLD.sales_type, ''))
     AND EXISTS (SELECT 1 FROM public.task_commercial_responsibles r WHERE r.task_id = OLD.id)
     AND auth.uid() <> COALESCE((SELECT r.responsible_user_id FROM public.task_commercial_responsibles r
                                  WHERE r.task_id = OLD.id AND r.ended_at IS NULL), OLD.created_by) THEN
    SELECT count(*)::int INTO v_n FROM public.commercial_sale_credits b
     WHERE b.task_id = OLD.id AND b.source <> 'correction'
       AND b.amount + COALESCE((SELECT sum(x.amount) FROM public.commercial_sale_credits x WHERE x.corrects_credit_id = b.id), 0) > 0;
    IF v_n > 1 THEN
      RAISE EXCEPTION 'Esta negociação possui vendas de mais de um vendedor ou data. A correção precisa indicar qual venda está sendo corrigida.'
        USING ERRCODE = '42501';
    END IF;
    IF v_n = 0 AND lower(COALESCE(NEW.sales_type, '')) IN ('ganho', 'parcial') THEN
      RAISE EXCEPTION 'A venda de uma negociação recebida deve ser registrada pelo responsável atual. Uma alteração administrativa não gera venda nova.'
        USING ERRCODE = '42501';
    END IF;
  END IF;
  IF auth.uid() IS NULL OR OLD.created_by = auth.uid() THEN RETURN NEW; END IF;
  IF NOT private.cht_is_responsible_only(OLD.id) THEN RETURN NEW; END IF;

  -- Havendo venda de outro vendedor, a negociação não volta a prospect nem vira perdida.
  IF lower(COALESCE(NEW.sales_type, '')) IN ('perdido', 'prospect')
     AND lower(COALESCE(NEW.sales_type, '')) IS DISTINCT FROM lower(COALESCE(OLD.sales_type, ''))
     AND COALESCE((SELECT sum(cr.amount) FROM public.commercial_sale_credits cr
                    WHERE cr.task_id = OLD.id AND cr.seller_id <> auth.uid()), 0) > 0 THEN
    RAISE EXCEPTION 'Esta negociação já possui vendas anteriores à transferência e não pode ser marcada como perdida ou prospect'
      USING ERRCODE = '42501';
  END IF;

  NEW.created_by := OLD.created_by;
  NEW.created_at := OLD.created_at;
  NEW.submission_id := OLD.submission_id;
  NEW.name := OLD.name;
  NEW.responsible := OLD.responsible;
  NEW.task_type := OLD.task_type;
  NEW.start_date := OLD.start_date;
  NEW.end_date := OLD.end_date;
  NEW.start_time := OLD.start_time;
  NEW.end_time := OLD.end_time;
  NEW.client := OLD.client;
  NEW.clientcode := OLD.clientcode;
  NEW.property := OLD.property;
  NEW.propertyhectares := OLD.propertyhectares;
  NEW.filial := OLD.filial;
  NEW.filial_atendida := OLD.filial_atendida;
  NEW.observations := OLD.observations;
  NEW.sales_value := OLD.sales_value;
  NEW.family_product := OLD.family_product;
  NEW.equipment_quantity := OLD.equipment_quantity;
  NEW.equipment_list := OLD.equipment_list;
  NEW.checklist_machine := OLD.checklist_machine;
  NEW.check_in_location := OLD.check_in_location;
  NEW.initial_km := OLD.initial_km;
  NEW.final_km := OLD.final_km;
  NEW.photos := OLD.photos;
  NEW.documents := OLD.documents;
  NEW.technical_visit_data := OLD.technical_visit_data;
  RETURN NEW;
END $$;

CREATE TRIGGER cht_guard_task
BEFORE UPDATE ON public.tasks
FOR EACH ROW EXECUTE FUNCTION private.cht_guard_task();

-- Negociação: cliente, filial, vínculo e valor originalmente ofertado não mudam;
-- o valor vendido não fica abaixo do que outros vendedores já venderam.
CREATE FUNCTION private.cht_guard_opportunity()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER
SET search_path TO 'public', 'pg_temp' AS $$
DECLARE v_floor numeric;
BEGIN
  IF auth.uid() IS NULL OR NOT private.cht_is_responsible_only(OLD.task_id) THEN RETURN NEW; END IF;
  -- O formulário atual reenvia estes campos (e recalcula o total pelos itens):
  -- o valor original prevalece, sem erro.
  NEW.task_id := OLD.task_id;
  NEW.cliente_nome := OLD.cliente_nome;
  NEW.filial := OLD.filial;
  NEW.data_criacao := OLD.data_criacao;
  NEW.created_at := OLD.created_at;
  NEW.valor_total_oportunidade := OLD.valor_total_oportunidade;

  SELECT COALESCE(sum(cr.amount), 0) INTO v_floor
  FROM public.commercial_sale_credits cr
  WHERE cr.task_id = OLD.task_id AND (cr.opportunity_id = OLD.id OR cr.opportunity_id IS NULL)
    AND cr.seller_id <> auth.uid();
  IF COALESCE(NEW.valor_venda_fechada, 0) < v_floor THEN
    RAISE EXCEPTION 'O valor vendido não pode ficar abaixo do que já estava vendido antes da transferência'
      USING ERRCODE = '42501';
  END IF;
  RETURN NEW;
END $$;

CREATE TRIGGER cht_guard_opportunity
BEFORE UPDATE ON public.opportunities
FOR EACH ROW EXECUTE FUNCTION private.cht_guard_opportunity();

-- Itens: produto, preço e quantidade ofertada não mudam; a quantidade
-- vendida só pode crescer a partir do que já estava vendido na transferência.
CREATE FUNCTION private.cht_guard_opportunity_item()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER
SET search_path TO 'public', 'pg_temp' AS $$
DECLARE v_task uuid; v_base numeric;
BEGIN
  IF auth.uid() IS NULL THEN RETURN NEW; END IF;
  SELECT op.task_id INTO v_task FROM public.opportunities op WHERE op.id = OLD.opportunity_id;
  IF v_task IS NULL OR NOT private.cht_is_responsible_only(v_task) THEN RETURN NEW; END IF;

  -- O formulário atual regrava o item inteiro: produto, preço e quantidade
  -- ofertada originais prevalecem, sem erro.
  NEW.opportunity_id := OLD.opportunity_id;
  NEW.produto := OLD.produto;
  NEW.sku := OLD.sku;
  NEW.preco_unit := OLD.preco_unit;
  NEW.qtd_ofertada := OLD.qtd_ofertada;
  NEW.created_at := OLD.created_at;

  SELECT COALESCE((r.sold_baseline ->> OLD.id::text)::numeric, 0) INTO v_base
  FROM public.task_commercial_responsibles r
  WHERE r.task_id = v_task AND r.ended_at IS NULL;

  IF COALESCE(NEW.qtd_vendida, 0) < COALESCE(v_base, 0) THEN
    RAISE EXCEPTION 'A quantidade vendida não pode ficar abaixo do que já estava vendido antes da transferência'
      USING ERRCODE = '42501';
  END IF;
  RETURN NEW;
END $$;

-- Itens novos: o responsável atual só regrava itens que já existem (é como o
-- formulário atual salva) ou inclui itens em negociação que ele mesmo criou.
CREATE FUNCTION private.cht_guard_opportunity_item_insert()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER
SET search_path TO 'public', 'pg_temp' AS $$
DECLARE v_task uuid; v_opp_created timestamptz; v_started timestamptz;
BEGIN
  IF auth.uid() IS NULL THEN RETURN NEW; END IF;
  SELECT op.task_id, op.created_at INTO v_task, v_opp_created
  FROM public.opportunities op WHERE op.id = NEW.opportunity_id;
  IF v_task IS NULL OR NOT private.cht_is_responsible_only(v_task) THEN RETURN NEW; END IF;
  IF EXISTS (SELECT 1 FROM public.opportunity_items i WHERE i.id = NEW.id) THEN RETURN NEW; END IF;
  SELECT r.started_at INTO v_started
  FROM public.task_commercial_responsibles r WHERE r.task_id = v_task AND r.ended_at IS NULL;
  IF v_opp_created >= v_started THEN RETURN NEW; END IF;
  RAISE EXCEPTION 'Não é possível incluir itens em uma negociação recebida' USING ERRCODE = '42501';
END $$;

CREATE TRIGGER cht_guard_opportunity_item
BEFORE UPDATE ON public.opportunity_items
FOR EACH ROW EXECUTE FUNCTION private.cht_guard_opportunity_item();

CREATE TRIGGER cht_guard_opportunity_item_insert
BEFORE INSERT ON public.opportunity_items
FOR EACH ROW EXECUTE FUNCTION private.cht_guard_opportunity_item_insert();

-- Retorno: o responsável atual trata o retorno (situação, data, anotação,
-- prioridade, temperatura); quem realizou a visita/ligação e quando não mudam.
CREATE FUNCTION private.cht_guard_followup()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER
SET search_path TO 'public', 'pg_temp' AS $$
BEGIN
  IF auth.uid() IS NULL OR OLD.task_id IS NULL OR OLD.responsible_user_id = auth.uid() THEN RETURN NEW; END IF;
  IF NOT private.cht_is_responsible_only(OLD.task_id) THEN RETURN NEW; END IF;
  NEW.task_id := OLD.task_id;
  NEW.responsible_user_id := OLD.responsible_user_id;
  NEW.created_by := OLD.created_by;
  NEW.created_at := OLD.created_at;
  NEW.activity_type := OLD.activity_type;
  NEW.activity_date := OLD.activity_date;
  NEW.client_name := OLD.client_name;
  NEW.client_code := OLD.client_code;
  NEW.filial_id := OLD.filial_id;
  NEW.notes := OLD.notes;
  RETURN NEW;
END $$;

CREATE TRIGGER cht_guard_followup
BEFORE UPDATE ON public.task_followups
FOR EACH ROW EXECUTE FUNCTION private.cht_guard_followup();

-- 5. Gestão (gerente / administrador) ----------------------------------
CREATE FUNCTION private.cht_users()
RETURNS TABLE(user_id uuid, name text, filial_id uuid, filial_nome text, is_active boolean, is_approved boolean, last_transfer_at timestamptz, atividades bigint)
LANGUAGE plpgsql STABLE SECURITY DEFINER
SET search_path TO 'public', 'pg_temp' AS $$
BEGIN
  IF NOT private.cht_is_manager() THEN
    RAISE EXCEPTION 'Acesso negado' USING ERRCODE = '42501';
  END IF;
  RETURN QUERY
    SELECT p.user_id, p.name, p.filial_id, f.nome,
           (p.employment_status = 'active'),
           (p.approval_status = 'approved'),
           (SELECT max(tr.created_at) FROM public.commercial_history_transfers tr WHERE tr.origin_user_id = p.user_id),
           (SELECT count(*) FROM public.tasks t WHERE t.created_by = p.user_id)
    FROM public.profiles p
    LEFT JOIN public.filiais f ON f.id = p.filial_id
    WHERE p.user_id IS NOT NULL
    ORDER BY p.name
    LIMIT 2000;
END $$;

CREATE FUNCTION private.cht_preview(p_origin uuid, p_target uuid)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER
SET search_path TO 'public', 'pg_temp' AS $$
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

  SELECT tr.created_at, tr.target_name INTO v_since, v_last_target
  FROM public.commercial_history_transfers tr
  WHERE tr.origin_user_id = p_origin
  ORDER BY tr.created_at DESC LIMIT 1;

  IF p_target IS NOT NULL THEN
    SELECT COALESCE(jsonb_agg(jsonb_build_object(
             'schedule_id', vs.id, 'client_code', vs.client_code, 'client_name', vs.client_name, 'planned_date', vs.planned_date)
             ORDER BY vs.planned_date, vs.client_name), '[]'::jsonb)
      INTO v_conf
    FROM public.visit_schedules vs
    WHERE vs.seller_id = p_origin AND vs.status = 'planejado'
      AND EXISTS (SELECT 1 FROM public.visit_schedules x
                   WHERE x.seller_id = p_target AND x.client_code = vs.client_code AND x.planned_date = vs.planned_date);
  END IF;

  RETURN jsonb_build_object(
    'enabled', private.cht_enabled(),
    'origin', jsonb_build_object('user_id', v_o.user_id, 'name', v_o.name, 'filial_nome', v_o.filial_nome, 'is_active', v_o.is_active),
    'period_start', v_since,
    'last_transfer_to', v_last_target,
    'counts', private.cht_counts(p_origin, v_since),
    'schedule_conflicts', v_conf
  );
END $$;

CREATE FUNCTION private.cht_execute(p_origin uuid, p_target uuid)
RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER
SET search_path TO 'public', 'pg_temp' AS $$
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

  -- Período coberto: desde a transferência anterior deste vendedor de origem.
  SELECT max(tr.created_at) INTO v_since
  FROM public.commercial_history_transfers tr WHERE tr.origin_user_id = p_origin;

  v_counts := private.cht_counts(p_origin, v_since);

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
    current_holder_id, period_start, transferred_by, transferred_by_name, counts, created_at, updated_at
  ) VALUES (
    p_origin, COALESCE(v_o.name, ''), v_o.filial_id, v_o.filial_nome,
    p_target, COALESCE(v_d.name, ''), v_d.filial_id, v_d.filial_nome,
    p_target, v_since, v_uid, COALESCE(v_me, ''), v_counts, v_now, v_now
  ) RETURNING id INTO v_id;

  -- Históricos que a origem havia recebido seguem para o novo vendedor.
  UPDATE public.commercial_history_transfers
     SET current_holder_id = p_target, updated_at = v_now
   WHERE current_holder_id = p_origin AND id <> v_id;
  GET DIAGNOSTICS v_chained = ROW_COUNT;

  -- Atividades com pendência sob responsabilidade da origem.
  SELECT COALESCE(array_agg(x.task_id), '{}'::uuid[]) INTO v_ids
  FROM private.cht_open_tasks(p_origin) x;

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
    AND EXISTS (SELECT 1 FROM public.visit_schedules x
                 WHERE x.seller_id = p_target AND x.client_code = vs.client_code AND x.planned_date = vs.planned_date);

  -- As demais programações planejadas passam para o novo vendedor (status inalterado).
  UPDATE public.visit_schedules vs
     SET seller_id = p_target, seller_name = COALESCE(v_d.name, vs.seller_name), updated_at = v_now
   WHERE vs.seller_id = p_origin AND vs.status = 'planejado'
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
END $$;

-- Decisão do gestor sobre uma programação em conflito: passa para o novo
-- vendedor em outra data (ou na mesma, se o conflito deixou de existir).
-- A situação da programação não é alterada.
CREATE FUNCTION private.cht_resolve_schedule_conflict(p_transfer_id uuid, p_schedule_id uuid, p_new_date date)
RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER
SET search_path TO 'public', 'pg_temp' AS $$
DECLARE v_tr record; v_vs record; v_date date; v_name text;
BEGIN
  IF NOT private.cht_is_manager() THEN
    RAISE EXCEPTION 'Acesso negado' USING ERRCODE = '42501';
  END IF;
  IF NOT private.cht_enabled() THEN
    RAISE EXCEPTION 'A transferência de histórico comercial ainda não está habilitada' USING ERRCODE = '55000';
  END IF;

  SELECT tr.id, tr.origin_user_id, tr.current_holder_id, tr.schedule_conflicts INTO v_tr
  FROM public.commercial_history_transfers tr WHERE tr.id = p_transfer_id;
  IF NOT FOUND OR NOT EXISTS (
       SELECT 1 FROM jsonb_array_elements(v_tr.schedule_conflicts) e WHERE (e->>'schedule_id')::uuid = p_schedule_id) THEN
    RAISE EXCEPTION 'Programação não pertence aos conflitos desta transferência' USING ERRCODE = 'P0002';
  END IF;

  SELECT vs.id, vs.client_code, vs.planned_date INTO v_vs
  FROM public.visit_schedules vs
  WHERE vs.id = p_schedule_id AND vs.seller_id = v_tr.origin_user_id AND vs.status = 'planejado'
  FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Esta programação já foi tratada' USING ERRCODE = 'P0002';
  END IF;

  SELECT p.name INTO v_name FROM public.profiles p
  WHERE p.user_id = v_tr.current_holder_id AND p.approval_status = 'approved' AND p.employment_status = 'active';
  IF NOT FOUND THEN
    RAISE EXCEPTION 'O vendedor que detém este histórico não está ativo e aprovado' USING ERRCODE = '22023';
  END IF;

  v_date := COALESCE(p_new_date, v_vs.planned_date);
  IF EXISTS (SELECT 1 FROM public.visit_schedules x
              WHERE x.seller_id = v_tr.current_holder_id AND x.client_code = v_vs.client_code AND x.planned_date = v_date) THEN
    RAISE EXCEPTION 'O novo vendedor já possui programação para este cliente nesta data; escolha outra data' USING ERRCODE = '23505';
  END IF;

  UPDATE public.visit_schedules
     SET seller_id = v_tr.current_holder_id, seller_name = COALESCE(v_name, seller_name),
         planned_date = v_date, updated_at = now()
   WHERE id = p_schedule_id;
  RETURN true;
END $$;

-- Correção administrativa de uma venda específica: o gestor indica a venda, o
-- valor correto e, havendo itens, a quantidade vendida correta de cada item.
-- Tudo é ajustado junto ou nada é gravado:
--   * a venda original permanece; grava-se a diferença ligada a ela (mesmo
--     vendedor, mesma data), sem mover valores entre vendedores;
--   * itens vendidos, valor vendido e créditos ficam com a mesma soma;
--   * o valor ofertado não muda, então o saldo em aberto = ofertado - vendido;
--   * a situação da negociação e da atividade acompanha o valor vendido
--     (total, parcial ou em aberto).
CREATE FUNCTION private.cht_correct_sale(p_credit_id uuid, p_new_amount numeric, p_items jsonb)
RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER
SET search_path TO 'public', 'pg_temp' AS $$
DECLARE
  v_cr record;
  v_op record;
  v_cur numeric;
  v_delta numeric;
  v_target numeric;
  v_final numeric;
  v_has_items boolean;
  v_status text;
  v_sales_type text;
  k text;
  v_qty numeric;
BEGIN
  IF NOT private.cht_is_manager() THEN
    RAISE EXCEPTION 'Acesso negado' USING ERRCODE = '42501';
  END IF;
  IF NOT private.cht_enabled() THEN
    RAISE EXCEPTION 'A transferência de histórico comercial ainda não está habilitada' USING ERRCODE = '55000';
  END IF;
  IF p_new_amount IS NULL OR p_new_amount < 0 THEN
    RAISE EXCEPTION 'Informe o valor correto da venda' USING ERRCODE = '22023';
  END IF;
  SELECT cr.id, cr.task_id, cr.opportunity_id, cr.seller_id, cr.amount, cr.sale_date, cr.source INTO v_cr
  FROM public.commercial_sale_credits cr WHERE cr.id = p_credit_id;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Venda não encontrada' USING ERRCODE = 'P0002';
  END IF;
  IF v_cr.source = 'correction' THEN
    RAISE EXCEPTION 'Indique a venda original, não uma correção' USING ERRCODE = '22023';
  END IF;
  IF v_cr.opportunity_id IS NULL THEN
    RAISE EXCEPTION 'Esta atividade não possui negociação cadastrada' USING ERRCODE = '22023';
  END IF;

  PERFORM pg_advisory_xact_lock(hashtext('csc:' || v_cr.task_id::text));

  SELECT op.id, op.task_id, op.status, op.valor_total_oportunidade, op.valor_venda_fechada, op.data_fechamento INTO v_op
  FROM public.opportunities op WHERE op.id = v_cr.opportunity_id FOR UPDATE;

  SELECT v_cr.amount + COALESCE(sum(x.amount), 0) INTO v_cur
  FROM public.commercial_sale_credits x WHERE x.corrects_credit_id = v_cr.id;
  v_delta := p_new_amount - v_cur;
  IF v_delta = 0 THEN RETURN false; END IF;

  v_target := v_op.valor_venda_fechada + v_delta;
  IF v_target < 0 OR v_target > v_op.valor_total_oportunidade THEN
    RAISE EXCEPTION 'O valor vendido corrigido precisa ficar entre zero e o valor ofertado da negociação' USING ERRCODE = '22023';
  END IF;

  -- Ponto de partida precisa estar coerente; senão nada é corrigido aqui.
  IF COALESCE((SELECT sum(c2.amount) FROM public.commercial_sale_credits c2
                WHERE c2.task_id = v_cr.task_id AND c2.opportunity_id = v_op.id), 0) <> v_op.valor_venda_fechada THEN
    RAISE EXCEPTION 'Os créditos de venda desta negociação não conferem com o valor vendido; a correção não foi aplicada' USING ERRCODE = '23514';
  END IF;
  v_has_items := EXISTS (SELECT 1 FROM public.opportunity_items i WHERE i.opportunity_id = v_op.id);
  IF v_has_items THEN
    IF COALESCE((SELECT sum(i.subtotal_vendido) FROM public.opportunity_items i WHERE i.opportunity_id = v_op.id), 0) <> v_op.valor_venda_fechada THEN
      RAISE EXCEPTION 'Os itens vendidos desta negociação não conferem com o valor vendido; a correção não foi aplicada' USING ERRCODE = '23514';
    END IF;
    IF p_items IS NULL OR jsonb_typeof(p_items) <> 'object' OR p_items = '{}'::jsonb THEN
      RAISE EXCEPTION 'Informe a quantidade vendida correta dos itens desta negociação' USING ERRCODE = '22023';
    END IF;
  END IF;

  PERFORM set_config('cht.in_correction', 'on', true);

  IF v_has_items THEN
    FOR k IN SELECT jsonb_object_keys(p_items) LOOP
      v_qty := (p_items ->> k)::numeric;
      UPDATE public.opportunity_items i
         SET qtd_vendida = v_qty, updated_at = now()
       WHERE i.id = k::uuid AND i.opportunity_id = v_op.id
         AND v_qty >= 0 AND v_qty <= i.qtd_ofertada;
      IF NOT FOUND THEN
        RAISE EXCEPTION 'Item inválido ou quantidade vendida fora do que foi ofertado' USING ERRCODE = '22023';
      END IF;
    END LOOP;
    SELECT COALESCE(sum(i.subtotal_vendido), 0) INTO v_final
    FROM public.opportunity_items i WHERE i.opportunity_id = v_op.id;
    IF v_final <> v_target THEN
      RAISE EXCEPTION 'As quantidades informadas somam % e o valor vendido corrigido seria %; nada foi alterado', v_final, v_target
        USING ERRCODE = '22023';
    END IF;
  END IF;

  v_status := CASE WHEN v_target >= v_op.valor_total_oportunidade AND v_target > 0 THEN 'Venda Total'
                   WHEN v_target > 0 THEN 'Venda Parcial'
                   ELSE 'Prospect' END;
  v_sales_type := CASE v_status WHEN 'Venda Total' THEN 'ganho' WHEN 'Venda Parcial' THEN 'parcial' ELSE 'prospect' END;

  -- Negociação: valor vendido, situação e fechamento; o valor ofertado é mantido.
  UPDATE public.opportunities
     SET valor_venda_fechada = v_target,
         valor_total_oportunidade = v_op.valor_total_oportunidade,
         status = v_status,
         data_fechamento = CASE WHEN v_status = 'Prospect' THEN NULL ELSE COALESCE(data_fechamento, now()) END,
         updated_at = now()
   WHERE id = v_op.id;

  -- Atividade: a situação comercial acompanha a negociação (só quando muda).
  UPDATE public.tasks t
     SET sales_type = v_sales_type,
         sales_confirmed = CASE WHEN v_sales_type = 'prospect' THEN NULL ELSE true END,
         is_prospect = true,
         status = CASE WHEN v_sales_type = 'prospect' THEN 'in_progress' ELSE 'completed' END,
         updated_at = now()
   WHERE t.id = v_cr.task_id
     AND lower(COALESCE(t.sales_type, '')) IS DISTINCT FROM v_sales_type;

  INSERT INTO public.commercial_sale_credits (task_id, opportunity_id, seller_id, amount, sale_date, source, corrects_credit_id, recorded_by)
  VALUES (v_cr.task_id, v_op.id, v_cr.seller_id, v_delta, v_cr.sale_date, 'correction', v_cr.id, auth.uid());

  PERFORM set_config('cht.in_correction', '', true);

  -- Conferência final: créditos = valor vendido (= itens, quando existem).
  IF (SELECT COALESCE(sum(c2.amount), 0) FROM public.commercial_sale_credits c2
       WHERE c2.task_id = v_cr.task_id AND c2.opportunity_id = v_op.id)
     <> (SELECT op.valor_venda_fechada FROM public.opportunities op WHERE op.id = v_op.id) THEN
    RAISE EXCEPTION 'A correção deixaria créditos e valor vendido divergentes; nada foi alterado' USING ERRCODE = '23514';
  END IF;
  RETURN true;
END $$;

CREATE FUNCTION private.cht_list()
RETURNS TABLE(id uuid, origin_user_id uuid, origin_name text, origin_filial_nome text,
              target_user_id uuid, target_name text, target_filial_nome text,
              current_holder_id uuid, current_holder_name text, period_start timestamptz,
              transferred_by_name text, counts jsonb, schedule_conflicts jsonb,
              open_conflicts integer, created_at timestamptz)
LANGUAGE plpgsql STABLE SECURITY DEFINER
SET search_path TO 'public', 'pg_temp' AS $$
BEGIN
  IF NOT private.cht_is_manager() THEN
    RAISE EXCEPTION 'Acesso negado' USING ERRCODE = '42501';
  END IF;
  RETURN QUERY
    SELECT tr.id, tr.origin_user_id, tr.origin_name, tr.origin_filial_nome,
           tr.target_user_id, tr.target_name, tr.target_filial_nome,
           tr.current_holder_id, (SELECT p.name FROM public.profiles p WHERE p.user_id = tr.current_holder_id),
           tr.period_start, tr.transferred_by_name, tr.counts, tr.schedule_conflicts,
           (SELECT count(*)::int
              FROM public.visit_schedules vs
             WHERE vs.seller_id = tr.origin_user_id AND vs.status = 'planejado'
               AND vs.id IN (SELECT (e->>'schedule_id')::uuid FROM jsonb_array_elements(tr.schedule_conflicts) e)),
           tr.created_at
    FROM public.commercial_history_transfers tr
    ORDER BY tr.created_at DESC
    LIMIT 500;
END $$;

-- 6. Vendedor que recebeu o histórico (consulta) ------------------------
CREATE FUNCTION private.cht_received_sources()
RETURNS TABLE(transfer_id uuid, origin_user_id uuid, origin_name text, origin_filial_nome text,
              period_start timestamptz, transferred_at timestamptz, counts jsonb)
LANGUAGE plpgsql STABLE SECURITY DEFINER
SET search_path TO 'public', 'pg_temp' AS $$
BEGIN
  IF auth.uid() IS NULL OR NOT public.is_active_approved_user() THEN
    RAISE EXCEPTION 'Acesso negado' USING ERRCODE = '42501';
  END IF;
  RETURN QUERY
    SELECT tr.id, tr.origin_user_id, tr.origin_name, tr.origin_filial_nome, tr.period_start, tr.created_at, tr.counts
    FROM public.commercial_history_transfers tr
    WHERE tr.current_holder_id = auth.uid()
    ORDER BY tr.created_at DESC
    LIMIT 200;
END $$;

CREATE FUNCTION private.cht_received_history(p_origin uuid, p_search text, p_limit integer, p_offset integer)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER
SET search_path TO 'public', 'pg_temp' AS $$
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
     AND t.created_at <= tr.created_at
     AND (tr.period_start IS NULL OR t.created_at > tr.period_start)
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
END $$;

CREATE FUNCTION private.cht_received_detail(p_task_id uuid)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER
SET search_path TO 'public', 'pg_temp' AS $$
DECLARE v jsonb;
BEGIN
  IF p_task_id IS NULL OR NOT private.cht_can_read_task(p_task_id) THEN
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

-- 7. Permissões das funções internas -----------------------------------
REVOKE ALL ON FUNCTION private.cht_enabled() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION private.cht_is_manager() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION private.cht_is_responsible_only(uuid) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION private.cht_holds_task(uuid) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION private.cht_can_read_task(uuid) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION private.cht_legacy_sold(uuid) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION private.cht_task_sold(uuid) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION private.cht_open_tasks(uuid) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION private.cht_counts(uuid, timestamptz) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION private.cht_record_sale(uuid, uuid) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION private.cht_sales_of(uuid, uuid) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION private.cht_trg_sale_opportunity() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION private.cht_trg_sale_task() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION private.cht_guard_task() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION private.cht_guard_opportunity() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION private.cht_guard_opportunity_item() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION private.cht_guard_opportunity_item_insert() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION private.cht_task_protected(uuid) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION private.cht_block_delete() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION private.cht_guard_followup() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION private.cht_my_task_ids() FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION private.cht_task_has_opportunity(uuid) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION private.cht_users() FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION private.cht_preview(uuid, uuid) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION private.cht_execute(uuid, uuid) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION private.cht_resolve_schedule_conflict(uuid, uuid, date) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION private.cht_correct_sale(uuid, numeric, jsonb) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION private.cht_list() FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION private.cht_received_sources() FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION private.cht_received_history(uuid, text, integer, integer) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION private.cht_received_detail(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION private.cht_my_task_ids() TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION private.cht_task_has_opportunity(uuid) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION private.cht_users() TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION private.cht_preview(uuid, uuid) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION private.cht_execute(uuid, uuid) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION private.cht_resolve_schedule_conflict(uuid, uuid, date) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION private.cht_correct_sale(uuid, numeric, jsonb) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION private.cht_list() TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION private.cht_received_sources() TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION private.cht_received_history(uuid, text, integer, integer) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION private.cht_received_detail(uuid) TO authenticated, service_role;

-- 8. Funções públicas chamadas pelo aplicativo (sem privilégio próprio) --
CREATE FUNCTION public.get_history_transfer_users()
RETURNS TABLE(user_id uuid, name text, filial_id uuid, filial_nome text, is_active boolean, is_approved boolean, last_transfer_at timestamptz, atividades bigint)
LANGUAGE sql STABLE SET search_path TO 'public', 'pg_temp' AS $$ SELECT * FROM private.cht_users() $$;

CREATE FUNCTION public.get_history_transfer_preview(p_origin uuid, p_target uuid)
RETURNS jsonb LANGUAGE sql STABLE SET search_path TO 'public', 'pg_temp' AS $$ SELECT private.cht_preview(p_origin, p_target) $$;

CREATE FUNCTION public.execute_history_transfer(p_origin uuid, p_target uuid)
RETURNS uuid LANGUAGE sql SET search_path TO 'public', 'pg_temp' AS $$ SELECT private.cht_execute(p_origin, p_target) $$;

CREATE FUNCTION public.resolve_history_transfer_schedule(p_transfer_id uuid, p_schedule_id uuid, p_new_date date)
RETURNS boolean LANGUAGE sql SET search_path TO 'public', 'pg_temp' AS $$ SELECT private.cht_resolve_schedule_conflict(p_transfer_id, p_schedule_id, p_new_date) $$;

CREATE FUNCTION public.correct_history_sale(p_credit_id uuid, p_new_amount numeric, p_items jsonb)
RETURNS boolean LANGUAGE sql SET search_path TO 'public', 'pg_temp' AS $$ SELECT private.cht_correct_sale(p_credit_id, p_new_amount, p_items) $$;

CREATE FUNCTION public.get_history_transfers()
RETURNS TABLE(id uuid, origin_user_id uuid, origin_name text, origin_filial_nome text,
              target_user_id uuid, target_name text, target_filial_nome text,
              current_holder_id uuid, current_holder_name text, period_start timestamptz,
              transferred_by_name text, counts jsonb, schedule_conflicts jsonb,
              open_conflicts integer, created_at timestamptz)
LANGUAGE sql STABLE SET search_path TO 'public', 'pg_temp' AS $$ SELECT * FROM private.cht_list() $$;

CREATE FUNCTION public.get_received_history_sources()
RETURNS TABLE(transfer_id uuid, origin_user_id uuid, origin_name text, origin_filial_nome text,
              period_start timestamptz, transferred_at timestamptz, counts jsonb)
LANGUAGE sql STABLE SET search_path TO 'public', 'pg_temp' AS $$ SELECT * FROM private.cht_received_sources() $$;

CREATE FUNCTION public.get_received_history(p_origin uuid, p_search text, p_limit integer, p_offset integer)
RETURNS jsonb LANGUAGE sql STABLE SET search_path TO 'public', 'pg_temp' AS $$ SELECT private.cht_received_history(p_origin, p_search, p_limit, p_offset) $$;

CREATE FUNCTION public.get_received_history_detail(p_task_id uuid)
RETURNS jsonb LANGUAGE sql STABLE SET search_path TO 'public', 'pg_temp' AS $$ SELECT private.cht_received_detail(p_task_id) $$;

REVOKE ALL ON FUNCTION public.get_history_transfer_users() FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.get_history_transfer_preview(uuid, uuid) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.execute_history_transfer(uuid, uuid) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.resolve_history_transfer_schedule(uuid, uuid, date) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.correct_history_sale(uuid, numeric, jsonb) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.get_history_transfers() FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.get_received_history_sources() FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.get_received_history(uuid, text, integer, integer) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.get_received_history_detail(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_history_transfer_users() TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.get_history_transfer_preview(uuid, uuid) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.execute_history_transfer(uuid, uuid) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.resolve_history_transfer_schedule(uuid, uuid, date) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.correct_history_sale(uuid, numeric, jsonb) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.get_history_transfers() TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.get_received_history_sources() TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.get_received_history(uuid, text, integer, integer) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.get_received_history_detail(uuid) TO authenticated, service_role;

-- 9. Regras de acesso do responsável atual (somadas às existentes) ------
-- Sem exclusão em nenhuma tabela. Itens: ver, regravar e atualizar (com as
-- proteções da seção 4; sem incluir item novo). Produtos: somente ver.
CREATE POLICY cht_tasks_select_responsible ON public.tasks
  FOR SELECT TO authenticated
  USING (id = ANY ((SELECT private.cht_my_task_ids())::uuid[]));

CREATE POLICY cht_tasks_update_responsible ON public.tasks
  FOR UPDATE TO authenticated
  USING (id = ANY ((SELECT private.cht_my_task_ids())::uuid[]))
  WITH CHECK (id = ANY ((SELECT private.cht_my_task_ids())::uuid[]));

CREATE POLICY cht_opportunities_select_responsible ON public.opportunities
  FOR SELECT TO authenticated
  USING (task_id = ANY ((SELECT private.cht_my_task_ids())::uuid[]));

-- Só cria a negociação quando a atividade recebida ainda não tem nenhuma (não duplica).
CREATE POLICY cht_opportunities_insert_responsible ON public.opportunities
  FOR INSERT TO authenticated
  WITH CHECK (task_id = ANY ((SELECT private.cht_my_task_ids())::uuid[])
              AND NOT private.cht_task_has_opportunity(task_id));

CREATE POLICY cht_opportunities_update_responsible ON public.opportunities
  FOR UPDATE TO authenticated
  USING (task_id = ANY ((SELECT private.cht_my_task_ids())::uuid[]))
  WITH CHECK (task_id = ANY ((SELECT private.cht_my_task_ids())::uuid[]));

CREATE POLICY cht_opportunity_items_select_responsible ON public.opportunity_items
  FOR SELECT TO authenticated
  USING (EXISTS (SELECT 1 FROM public.opportunities op
                  WHERE op.id = opportunity_items.opportunity_id
                    AND op.task_id = ANY ((SELECT private.cht_my_task_ids())::uuid[])));

-- O formulário atual regrava os itens (upsert), o que exige permissão de inclusão;
-- o gatilho cht_guard_opportunity_item_insert só deixa passar item já existente.
CREATE POLICY cht_opportunity_items_insert_responsible ON public.opportunity_items
  FOR INSERT TO authenticated
  WITH CHECK (EXISTS (SELECT 1 FROM public.opportunities op
                       WHERE op.id = opportunity_items.opportunity_id
                         AND op.task_id = ANY ((SELECT private.cht_my_task_ids())::uuid[])));

CREATE POLICY cht_opportunity_items_update_responsible ON public.opportunity_items
  FOR UPDATE TO authenticated
  USING (EXISTS (SELECT 1 FROM public.opportunities op
                  WHERE op.id = opportunity_items.opportunity_id
                    AND op.task_id = ANY ((SELECT private.cht_my_task_ids())::uuid[])))
  WITH CHECK (EXISTS (SELECT 1 FROM public.opportunities op
                       WHERE op.id = opportunity_items.opportunity_id
                         AND op.task_id = ANY ((SELECT private.cht_my_task_ids())::uuid[])));

CREATE POLICY cht_products_select_responsible ON public.products
  FOR SELECT TO authenticated
  USING (task_id = ANY ((SELECT private.cht_my_task_ids())::uuid[]));

CREATE POLICY cht_followups_select_responsible ON public.task_followups
  FOR SELECT TO authenticated
  USING (task_id = ANY ((SELECT private.cht_my_task_ids())::uuid[]));

CREATE POLICY cht_followups_update_responsible ON public.task_followups
  FOR UPDATE TO authenticated
  USING (task_id = ANY ((SELECT private.cht_my_task_ids())::uuid[]))
  WITH CHECK (task_id = ANY ((SELECT private.cht_my_task_ids())::uuid[]));

-- 10. Funções existentes: acréscimo de LEITURA para o responsável atual /
--     histórico recebido ("private.cht_can_read_task") e leitura do supervisor
--     nas filiais principal e adicionais ativas. Alterar e excluir arquivos não mudam.
CREATE OR REPLACE FUNCTION private.task_opportunity_snapshot(p_task_id uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE v_uid uuid := auth.uid(); v_list jsonb;
BEGIN
  -- Cópia literal da política secure_task_select_enhanced de tasks,
  -- mais o responsável comercial atual / histórico recebido.
  IF v_uid IS NULL OR NOT EXISTS (
    SELECT 1 FROM public.tasks t WHERE t.id = p_task_id AND (
      t.created_by = v_uid OR has_role(v_uid,'manager'::app_role) OR has_role(v_uid,'admin'::app_role)
      OR (has_role(v_uid,'supervisor'::app_role) AND lower(trim(both from t.filial)) IN (
          SELECT lower(trim(both from f.nome)) FROM public.filiais f WHERE f.id = ANY(get_user_filial_ids(v_uid))))
      OR private.cht_can_read_task(t.id))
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
END $function$;

CREATE OR REPLACE FUNCTION public.get_secure_task_media(p_task_id uuid)
 RETURNS TABLE(photos text[], documents text[], technical_visit_data jsonb)
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
 SET statement_timeout TO '10s'
AS $function$
DECLARE
  v_user_id uuid;
  v_user_role text;
  v_user_filial_nome text;
  v_is_approved boolean;
  v_is_active boolean;
BEGIN
  v_user_id := auth.uid();
  IF v_user_id IS NULL THEN
    RETURN;
  END IF;

  SELECT p.role, f.nome,
         (p.approval_status = 'approved'),
         (COALESCE(p.employment_status, 'active') = 'active')
  INTO v_user_role, v_user_filial_nome, v_is_approved, v_is_active
  FROM profiles p
  LEFT JOIN filiais f ON p.filial_id = f.id
  WHERE p.user_id = v_user_id;

  IF NOT COALESCE(v_is_approved, false) THEN
    RETURN;
  END IF;
  IF NOT COALESCE(v_is_active, false) THEN
    RETURN;
  END IF;

  IF v_user_role IN ('admin', 'manager') THEN
    RETURN QUERY
    SELECT t.photos, t.documents, t.technical_visit_data
    FROM tasks t
    WHERE t.id = p_task_id
    LIMIT 1;
    RETURN;
  END IF;

  IF v_user_role = 'supervisor' THEN
    RETURN QUERY
    SELECT t.photos, t.documents, t.technical_visit_data
    FROM tasks t
    WHERE t.id = p_task_id
      AND (t.filial = v_user_filial_nome
           OR lower(trim(both from t.filial)) IN (
                SELECT lower(trim(both from f.nome)) FROM filiais f
                 WHERE f.id = ANY (public.get_user_filial_ids(v_user_id)))
           OR private.cht_can_read_task(t.id))
    LIMIT 1;
    RETURN;
  END IF;

  RETURN QUERY
  SELECT t.photos, t.documents, t.technical_visit_data
  FROM tasks t
  WHERE t.id = p_task_id AND (t.created_by = v_user_id OR private.cht_can_read_task(t.id))
  LIMIT 1;
END;
$function$;

CREATE OR REPLACE FUNCTION public.can_access_media_object(p_name text)
 RETURNS boolean
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  v_task_id uuid;
  v_created_by uuid;
  v_filial text;
  v_found boolean := false;
  v_sup_filial text;
BEGIN
  IF auth.uid() IS NULL THEN
    RETURN false;
  END IF;

  IF NOT public.is_active_approved_user() THEN
    RETURN false;
  END IF;

  IF public.has_role(auth.uid(), 'admin') OR public.has_role(auth.uid(), 'manager') THEN
    RETURN true;
  END IF;

  BEGIN
    v_task_id := split_part(p_name, '/', 1)::uuid;
  EXCEPTION WHEN others THEN
    RETURN false;
  END;

  SELECT t.created_by, t.filial INTO v_created_by, v_filial
  FROM public.tasks t
  WHERE t.id = v_task_id;

  v_found := FOUND;

  -- Rascunho (tarefa ainda não salva): a política complementa com owner = auth.uid()
  IF NOT v_found THEN
    RETURN false;
  END IF;

  IF v_created_by = auth.uid() THEN
    RETURN true;
  END IF;

  -- Responsável comercial atual ou histórico recebido (somente leitura:
  -- esta função é usada apenas na regra de leitura dos arquivos)
  IF private.cht_can_read_task(v_task_id) THEN
    RETURN true;
  END IF;

  IF public.has_role(auth.uid(), 'supervisor') THEN
    -- Filial principal e adicionais ativas do supervisor (mesma regra da leitura
    -- de atividades). Substitui a chamada get_supervisor_filial_id() sem argumento,
    -- que não existe e fazia esta leitura falhar.
    RETURN COALESCE(TRIM(v_filial), '') <> ''
       AND EXISTS (SELECT 1 FROM public.filiais f
                    WHERE f.id = ANY (public.get_user_filial_ids(auth.uid()))
                      AND LOWER(TRIM(f.nome)) = LOWER(TRIM(v_filial)));
  END IF;

  RETURN false;
END;
$function$;
