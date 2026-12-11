import { supabase } from '@/integrations/supabase/client';

/**
 * Fonte oficial dos valores comerciais de uma atividade: a negociação (opportunities).
 * O campo tasks.sales_value pode estar zerado quando a negociação foi salva depois;
 * aqui o valor da negociação prevalece e nunca é substituído por zero.
 */
export interface OpportunityValues { status: string | null; valor_total_oportunidade: number | null; valor_venda_fechada: number | null }

export interface TaskNegotiation extends OpportunityValues { id: string; task_id: string; filial: string | null; cliente_nome: string | null; items: any[] }

/** Todas as negociações da atividade (com produtos), na ordem de criação; [] quando não há ou sem acesso. */
export async function fetchTaskNegotiations(taskId: string): Promise<TaskNegotiation[]> {
  const { data, error } = await supabase.rpc('get_task_opportunity_snapshot' as never, { p_task_id: taskId } as never);
  if (error) throw error;
  return ((data as { opportunities?: TaskNegotiation[] } | null)?.opportunities ?? []);
}

/** Consolida várias negociações sem duplicar: soma os valores individuais; status único se todas iguais. */
export function summarizeNegotiations(list: TaskNegotiation[]): OpportunityValues | null {
  if (!list.length) return null;
  if (list.length === 1) return list[0];
  const statuses = [...new Set(list.map(n => n.status).filter(Boolean))];
  const total = list.reduce((s, n) => s + Number(n.valor_total_oportunidade ?? 0), 0);
  const sold = list.reduce((s, n) => s + Number(n.valor_venda_fechada ?? 0), 0);
  const status = statuses.length === 1 ? statuses[0] : sold > 0 ? (sold >= total ? 'Venda Total' : 'Venda Parcial') : (statuses[0] ?? null);
  return { status, valor_total_oportunidade: total, valor_venda_fechada: sold };
}

export async function fetchOpportunityValues(taskId: string): Promise<OpportunityValues | null> {
  return summarizeNegotiations(await fetchTaskNegotiations(taskId));
}

const STATUS: Record<string, { salesType: string; salesConfirmed: boolean | null; isProspect: boolean }> = {
  'Prospect': { salesType: 'prospect', salesConfirmed: null, isProspect: true },
  'Venda Total': { salesType: 'ganho', salesConfirmed: true, isProspect: false },
  'Venda Parcial': { salesType: 'parcial', salesConfirmed: true, isProspect: false },
  'Venda Perdida': { salesType: 'perdido', salesConfirmed: false, isProspect: false },
};

export function applyOpportunityValues<T extends Record<string, any>>(task: T, opp: OpportunityValues | null): T {
  if (!task || !opp) return task;
  const out: Record<string, any> = { ...task };
  const total = Number(opp.valor_total_oportunidade ?? 0);
  const sold = Number(opp.valor_venda_fechada ?? 0);
  if (total > 0) out.salesValue = total;
  const st = opp.status ? STATUS[opp.status] : undefined;
  if (st) { out.salesType = st.salesType; out.salesConfirmed = st.salesConfirmed ?? undefined; out.isProspect = st.isProspect; }
  if (opp.status === 'Venda Parcial' && sold > 0 && !(Number(out.partialSalesValue) > 0)) out.partialSalesValue = sold;
  return out as T;
}
