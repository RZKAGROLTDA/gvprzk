-- Regularização histórica de oportunidades — PREPARADO, NÃO EXECUTADO.
-- Roda numa única transação; qualquer erro desfaz tudo. Não altera tarefas, produtos, cargos nem RLS.
BEGIN;
SELECT pg_advisory_xact_lock(hashtext('regularizacao_oportunidades'));

-- Uma oportunidade por tarefa (hoje não há duplicidades; impede novas, inclusive por corrida).
CREATE UNIQUE INDEX IF NOT EXISTS opportunities_task_id_unique ON public.opportunities(task_id) WHERE task_id IS NOT NULL;

CREATE TEMP TABLE reg_elig ON COMMIT DROP AS
SELECT t.id, t.client, t.filial, t.start_date, t.sales_value, t.partial_sales_value,
  CASE
   WHEN t.sales_confirmed IS TRUE  AND COALESCE(t.sales_type,'ganho')   IN ('ganho','prospect')   THEN 'Venda Total'
   WHEN t.sales_confirmed IS TRUE  AND t.sales_type = 'parcial'                                    THEN 'Venda Parcial'
   WHEN t.sales_confirmed IS FALSE AND COALESCE(t.sales_type,'perdido') IN ('perdido','prospect')  THEN 'Venda Perdida'
   WHEN t.sales_confirmed IS NULL  AND COALESCE(t.sales_type,'prospect') = 'prospect'              THEN 'Prospect'
  END AS st
FROM public.tasks t
WHERE COALESCE(t.task_type,'') <> 'checklist' AND t.sales_value > 0
  AND NOT EXISTS (SELECT 1 FROM public.opportunities o WHERE o.task_id = t.id)
  AND COALESCE(TRIM(t.client),'') <> '' AND COALESCE(TRIM(t.filial),'') <> ''
  AND t.created_by IS NOT NULL AND t.start_date IS NOT NULL
  -- possível duplicata → revisão manual
  AND NOT EXISTS (SELECT 1 FROM public.tasks d WHERE d.id <> t.id AND d.created_by = t.created_by
        AND LOWER(TRIM(d.client)) = LOWER(TRIM(t.client)) AND d.sales_value = t.sales_value
        AND COALESCE(d.task_type,'') <> 'checklist' AND ABS(d.start_date - t.start_date) <= 7)
  -- só família de produto, sem produtos: sairia da Análise de Produtos → revisão manual
  AND NOT (COALESCE(t.family_product,'') <> '' AND NOT EXISTS (SELECT 1 FROM public.products p WHERE p.task_id = t.id AND p.selected));
DELETE FROM reg_elig WHERE st IS NULL
  OR (st = 'Venda Parcial' AND (COALESCE(partial_sales_value,0) <= 0 OR partial_sales_value > sales_value));

INSERT INTO public.opportunities (task_id, cliente_nome, filial, status, valor_total_oportunidade, valor_venda_fechada, data_criacao, data_fechamento)
SELECT id, client, filial, st, sales_value,
       CASE st WHEN 'Venda Total' THEN sales_value WHEN 'Venda Parcial' THEN partial_sales_value ELSE 0 END,
       (start_date::timestamp AT TIME ZONE 'America/Sao_Paulo'),
       CASE WHEN st IN ('Venda Total','Venda Parcial') THEN (start_date::timestamp AT TIME ZONE 'America/Sao_Paulo') END
FROM reg_elig
ON CONFLICT DO NOTHING;

-- Conferências: aborta se algo não bater.
DO $$ BEGIN
  IF EXISTS (SELECT 1 FROM public.opportunities WHERE task_id IS NOT NULL GROUP BY task_id HAVING COUNT(*) > 1)
  THEN RAISE EXCEPTION 'duplicidade encontrada'; END IF;
END $$;
COMMIT;
-- Reversão: DELETE FROM public.opportunities WHERE task_id IN (<ids gravados no relatório da execução>);
