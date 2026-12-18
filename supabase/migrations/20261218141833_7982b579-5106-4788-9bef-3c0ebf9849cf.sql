-- =====================================================================
-- Transferência de Histórico Comercial — Etapa 2, parte 2 (versão 2)
-- 1) Análise Gerencial: supervisor pelas filiais principal e adicionais ativas.
-- 2) Consulta única do responsável comercial atual e das vendas por vendedor,
--    usada por Retornos, Carteira, indicadores calculados na tela e exportação.
--    Versão 2: as vendas individuais de outros vendedores só são devolvidas a
--    quem tem visão completa (scope = 'all'); com scope = 'own' vêm só as próprias.
-- 3) Vínculos adicionais ativos de filial, para a tela de transferência.
-- Sem transferência registrada, nenhuma tela muda de resultado.
-- Nenhuma tabela nova. A transferência continua DESABILITADA.
-- =====================================================================

-- 1. Supervisor na Análise Gerencial ------------------------------------
-- Cada troca substitui um trecho exato da consulta em vigor e é recusada
-- (nada é aplicado) se o trecho não existir o número esperado de vezes.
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
BEGIN
  -- Vendedores: atividades e negociações
  PERFORM pg_temp.cht_patch('public.get_management_seller_summary(date,date,uuid,text,uuid,text[],text,text)'::regprocedure,
    'tf.filial_id = v_supervisor_filial', 'tf.filial_id = ANY (public.get_user_filial_ids(v_user_id))');
  PERFORM pg_temp.cht_patch('public.get_management_seller_summary(date,date,uuid,text,uuid,text[],text,text)'::regprocedure,
    'pp.filial_id = v_supervisor_filial', 'pp.filial_id = ANY (public.get_user_filial_ids(v_user_id))');
  -- Clientes
  PERFORM pg_temp.cht_patch('public.get_management_client_details(date,date,uuid,text,uuid,text[],text,text)'::regprocedure,
    'tf.filial_id = v_supervisor_filial', 'tf.filial_id = ANY (public.get_user_filial_ids(v_user_id))');
  -- Produtos
  PERFORM pg_temp.cht_patch('public.get_management_product_analysis(date,date,uuid,text[],text,text,text)'::regprocedure,
    'pp.filial_id = v_supervisor_filial', 'pp.filial_id = ANY (public.get_user_filial_ids(v_user_id))', 3);
END $do$;

DROP FUNCTION pg_temp.cht_patch(regprocedure, text, text, integer);

-- 2. Responsável atual e vendas por vendedor das atividades transferidas --
-- Devolve somente atividades que o chamador já pode ver (mesma regra de
-- acesso das atividades): própria, gerente/administrador, supervisor nas
-- filiais autorizadas ou responsável comercial atual.
--   scope = 'all' : o chamador vê os números de todos os vendedores da atividade;
--   scope = 'own' : vê só os próprios;
--   received_only : o chamador só enxerga a atividade por tê-la recebido.
CREATE FUNCTION private.cht_view()
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER
SET search_path TO 'public', 'pg_temp' AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_me uuid;
  v_all boolean;
  v_sup boolean;
  v_filiais text[] := '{}'::text[];
BEGIN
  IF v_uid IS NULL OR NOT public.is_active_approved_user() THEN
    RETURN jsonb_build_object('viewer_id', NULL, 'tasks', '[]'::jsonb);
  END IF;
  v_me := public.resolve_primary_user_id(v_uid);
  v_all := public.has_role(v_uid, 'manager'::app_role) OR public.has_role(v_uid, 'admin'::app_role);
  v_sup := public.has_role(v_uid, 'supervisor'::app_role);
  IF v_sup THEN
    SELECT COALESCE(array_agg(lower(trim(f.nome))), '{}'::text[]) INTO v_filiais
    FROM public.filiais f WHERE f.id = ANY (public.get_user_filial_ids(v_uid));
  END IF;

  RETURN jsonb_build_object(
    'viewer_id', v_me,
    'tasks', COALESCE((
      SELECT jsonb_agg(jsonb_build_object(
        'task_id', t.id, 'client', t.client, 'client_code', t.clientcode,
        'filial', t.filial, 'filial_atendida', t.filial_atendida, 'task_type', t.task_type,
        'start_date', t.start_date, 'created_at', t.created_at,
        'author_id', public.resolve_primary_user_id(t.created_by),
        'author_name', (SELECT p.name FROM public.profiles p WHERE p.user_id = public.resolve_primary_user_id(t.created_by)),
        'responsible_id', public.resolve_primary_user_id(COALESCE(r.responsible_user_id, t.created_by)),
        'responsible_name', (SELECT p.name FROM public.profiles p WHERE p.user_id = public.resolve_primary_user_id(COALESCE(r.responsible_user_id, t.created_by))),
        'received_at', (r.started_at AT TIME ZONE 'America/Sao_Paulo')::date,
        'scope', CASE WHEN a.wide THEN 'all' ELSE 'own' END,
        'received_only', NOT a.wide AND NOT a.mine,
        -- Negociações da atividade (mesma regra de "em aberto" da transferência).
        'opps', CASE WHEN private.cht_task_has_opportunity(t.id) THEN (
            SELECT jsonb_agg(jsonb_build_object(
              'opportunity_id', op.id,
              'open', (op.status = 'Prospect' OR (op.status = 'Venda Parcial' AND op.valor_total_oportunidade > op.valor_venda_fechada)),
              'balance', GREATEST(op.valor_total_oportunidade - op.valor_venda_fechada, 0),
              'concluded', op.status = 'Venda Total',
              -- Quem fez a última venda só é informado a quem tem visão completa ou ao próprio vendedor.
              'last_sale_date', CASE WHEN a.wide OR lc.seller_id = v_me THEN lc.sale_date END,
              'last_seller_id', CASE WHEN a.wide OR lc.seller_id = v_me THEN lc.seller_id END) ORDER BY op.created_at, op.id)
            FROM public.opportunities op
            LEFT JOIN LATERAL (
              SELECT c2.sale_date, public.resolve_primary_user_id(c2.seller_id) AS seller_id
              FROM public.commercial_sale_credits c2
              WHERE c2.task_id = t.id AND c2.opportunity_id = op.id AND c2.source <> 'correction'
                AND c2.amount + COALESCE((SELECT sum(c3.amount) FROM public.commercial_sale_credits c3 WHERE c3.corrects_credit_id = c2.id), 0) > 0
              ORDER BY c2.sale_date DESC, c2.created_at DESC LIMIT 1) lc ON true
            WHERE op.task_id = t.id)
          ELSE (
            SELECT jsonb_build_array(jsonb_build_object(
              'opportunity_id', NULL,
              'open', (lower(COALESCE(t.sales_type, '')) = 'prospect'
                       OR (lower(COALESCE(t.sales_type, '')) = 'parcial' AND COALESCE(t.sales_value, 0) > COALESCE(t.partial_sales_value, 0))),
              'balance', GREATEST(COALESCE(t.sales_value, 0) - private.cht_legacy_sold(t.id), 0),
              'concluded', lower(COALESCE(t.sales_type, '')) = 'ganho',
              -- Quem fez a última venda só é informado a quem tem visão completa ou ao próprio vendedor.
              'last_sale_date', CASE WHEN a.wide OR lc.seller_id = v_me THEN lc.sale_date END,
              'last_seller_id', CASE WHEN a.wide OR lc.seller_id = v_me THEN lc.seller_id END))
            FROM (SELECT 1) one
            LEFT JOIN LATERAL (
              SELECT c2.sale_date, public.resolve_primary_user_id(c2.seller_id) AS seller_id
              FROM public.commercial_sale_credits c2
              WHERE c2.task_id = t.id AND c2.opportunity_id IS NULL AND c2.source <> 'correction'
                AND c2.amount + COALESCE((SELECT sum(c3.amount) FROM public.commercial_sale_credits c3 WHERE c3.corrects_credit_id = c2.id), 0) > 0
              ORDER BY c2.sale_date DESC, c2.created_at DESC LIMIT 1) lc ON true)
          END,
        -- Vendas registradas, por vendedor e data (correções incluídas).
        -- scope 'own': somente as vendas do próprio chamador (regra aplicada aqui, no servidor).
        'credits', COALESCE((
            SELECT jsonb_agg(jsonb_build_object(
              'opportunity_id', cr.opportunity_id,
              'seller_id', public.resolve_primary_user_id(cr.seller_id),
              'seller_name', (SELECT p.name FROM public.profiles p WHERE p.user_id = public.resolve_primary_user_id(cr.seller_id)),
              'sale_date', cr.sale_date, 'amount', cr.amount) ORDER BY cr.sale_date, cr.created_at)
            FROM public.commercial_sale_credits cr
            WHERE cr.task_id = t.id
              AND (a.wide OR public.resolve_primary_user_id(cr.seller_id) = v_me)), '[]'::jsonb)
      ))
      FROM (SELECT DISTINCT r0.task_id FROM public.task_commercial_responsibles r0) k
      JOIN public.tasks t ON t.id = k.task_id
      LEFT JOIN public.task_commercial_responsibles r ON r.task_id = t.id AND r.ended_at IS NULL
      CROSS JOIN LATERAL (
        SELECT (v_all OR (v_sup AND lower(trim(t.filial)) = ANY (v_filiais))) AS wide,
               (t.created_by = v_uid) AS mine,
               COALESCE(r.responsible_user_id = v_uid, false) AS holding) a
      WHERE a.wide OR a.mine OR a.holding
    ), '[]'::jsonb));
END $$;

CREATE FUNCTION public.get_commercial_transfer_view()
RETURNS jsonb LANGUAGE sql STABLE SET search_path TO 'public', 'pg_temp' AS $$ SELECT private.cht_view() $$;

REVOKE ALL ON FUNCTION private.cht_view() FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.get_commercial_transfer_view() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION private.cht_view() TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.get_commercial_transfer_view() TO authenticated, service_role;

-- 3. Vínculos adicionais ativos de filial (tela de transferência) ---------
-- Só gerente/administrador (mesma regra da lista de vendedores da transferência).
CREATE FUNCTION private.cht_user_filiais()
RETURNS TABLE(user_id uuid, filial_id uuid, filial_nome text)
LANGUAGE plpgsql STABLE SECURITY DEFINER
SET search_path TO 'public', 'pg_temp' AS $$
BEGIN
  IF NOT private.cht_is_manager() THEN
    RAISE EXCEPTION 'Acesso negado' USING ERRCODE = '42501';
  END IF;
  RETURN QUERY
    SELECT uf.user_id, uf.filial_id, f.nome
    FROM public.user_filiais uf
    JOIN public.filiais f ON f.id = uf.filial_id
    WHERE uf.active
    ORDER BY f.nome
    LIMIT 5000;
END $$;

CREATE FUNCTION public.get_history_transfer_user_filiais()
RETURNS TABLE(user_id uuid, filial_id uuid, filial_nome text)
LANGUAGE sql STABLE SET search_path TO 'public', 'pg_temp' AS $$ SELECT * FROM private.cht_user_filiais() $$;

REVOKE ALL ON FUNCTION private.cht_user_filiais() FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.get_history_transfer_user_filiais() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION private.cht_user_filiais() TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.get_history_transfer_user_filiais() TO authenticated, service_role;