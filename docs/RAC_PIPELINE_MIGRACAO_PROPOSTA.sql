-- Pipeline RAC — estrutura definitiva (NÃO EXECUTADA — aguardando aprovação)
-- Não altera registros existentes. Sem carga histórica: só alimenta fontes novas/alteradas após a ativação.
-- Tabelas sem acesso direto do app; tudo via RPCs (private SECURITY DEFINER + wrapper public SECURITY INVOKER).

CREATE TABLE public.rac_opportunities (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  source_key text NOT NULL UNIQUE,                 -- 'checklist:<product_id>' | 'pop:<pops_machine_id>' (idempotência)
  origin text NOT NULL CHECK (origin IN ('pop','checklist')),
  source_task_id uuid REFERENCES public.tasks(id) ON DELETE SET NULL,      -- checklist de origem
  source_product_id uuid,                                                -- item do checklist
  source_pops_machine_id uuid REFERENCES public.pops_machines(id) ON DELETE SET NULL,
  filial_id uuid REFERENCES public.filiais(id),
  client_code text, client_name text NOT NULL,
  machine_serial text, machine_model text,
  need text NOT NULL, family text, technical_status text,               -- técnica só informativa
  stage text NOT NULL DEFAULT 'nova' CHECK (stage IN ('nova','em_atendimento','em_negociacao','realizada','perdida')),
  revisited_at timestamptz, revisit_task_id uuid REFERENCES public.tasks(id) ON DELETE SET NULL,
  crm_opportunity_id uuid REFERENCES public.opportunities(id) ON DELETE SET NULL, -- negócio no funil existente
  open_balance_note text, loss_reason text,
  responsible_user_id uuid,
  is_test boolean NOT NULL DEFAULT false,          -- TESTE PIPELINE RAC: fora dos indicadores reais
  created_at timestamptz NOT NULL DEFAULT now(), updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX ON public.rac_opportunities (filial_id, stage);
CREATE INDEX ON public.rac_opportunities (client_code);
CREATE INDEX ON public.rac_opportunities (crm_opportunity_id);

CREATE TABLE public.rac_opportunity_events (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  rac_opportunity_id uuid NOT NULL REFERENCES public.rac_opportunities(id) ON DELETE CASCADE,
  event_type text NOT NULL CHECK (event_type IN ('gerada','ligacao','visita','agendamento','etapa')),
  task_id uuid REFERENCES public.tasks(id) ON DELETE SET NULL,
  visit_schedule_id uuid REFERENCES public.visit_schedules(id) ON DELETE SET NULL,
  crm_opportunity_id uuid REFERENCES public.opportunities(id) ON DELETE SET NULL,
  from_stage text, to_stage text, note text,
  created_by uuid, created_at timestamptz NOT NULL DEFAULT now()
);
-- Uma atividade/agendamento vincula N oportunidades, mas cada par só uma vez (sem duplicar)
CREATE UNIQUE INDEX rac_events_task_once ON public.rac_opportunity_events (rac_opportunity_id, task_id, event_type) WHERE task_id IS NOT NULL;
CREATE UNIQUE INDEX rac_events_schedule_once ON public.rac_opportunity_events (rac_opportunity_id, visit_schedule_id) WHERE visit_schedule_id IS NOT NULL;

GRANT ALL ON public.rac_opportunities, public.rac_opportunity_events TO service_role;
REVOKE ALL ON public.rac_opportunities, public.rac_opportunity_events FROM public, anon, authenticated;
ALTER TABLE public.rac_opportunities ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.rac_opportunity_events ENABLE ROW LEVEL SECURITY;
-- sem políticas: leitura e escrita somente pelas RPCs abaixo

-- Alimentação contínua (gatilhos; ON CONFLICT DO NOTHING = idempotente)
--  • products: item de checklist com response_status atencao/nao_conforme e map_checklist_item_to_service(name) IS NOT NULL (exclui Limpeza Geral)
--  • pops_machines: status passa a 'servicada' (uma oportunidade por máquina serviçada, necessidade = serviço final executado)
--  Dados do cliente copiados da origem (tasks.client/clientcode/filial; pops_client_*); campo ausente fica vazio.
--  Só dispara para inserções/alterações após a ativação: não há carga das 2.515 históricas.

-- RPCs (todas exigem usuário aprovado/ativo e filtram por private.rac_filial_scope()):
--  get_rac_portfolio(p_filial_ids uuid[], p_divisionals text[], p_rac uuid, p_origin, p_stage, p_revisit, p_search, p_after_id, p_limit<=1000)
--  get_rac_indicators(mesmos filtros) — clientes/máquinas por DISTINCT, negócios somados uma vez por crm_opportunity_id
--  rac_register_activity(p_task_id uuid, p_lines jsonb)  -- chamada após salvar Ligação/Visita no formulário existente
--      ligação: muda etapa, não conta revisita; visita: marca revisited_at/revisit_task_id das trabalhadas
--      resultado prospect/venda/parcial/perdida: liga crm_opportunity_id à oportunidade CRM da própria atividade
--      (gerada pelo fluxo existente ensureOpportunityForTask); parcial conta como venda realizada e mantém o saldo em aberto em open_balance_note
--  rac_link_schedule(p_schedule_id uuid, p_ids uuid[])  -- agendamento criado pela Programação existente
--  rac_get_opportunity(p_id) — ficha com histórico de eventos
--  Valida que a atividade/agendamento é do mesmo cliente e filial e que o chamador pode editá-la (RLS de tasks).
