import { supabase } from '@/integrations/supabase/client';

/**
 * Fonte oficial dos valores comerciais de uma atividade: a negociação (opportunities).
 * O campo tasks.sales_value pode estar zerado quando a negociação foi salva depois;
 * aqui o valor da negociação prevalece e nunca é substituído por zero.
 */
export interface OpportunityValues { status: string | null; valor_total_oportunidade: number | null; valor_venda_fechada: number | null }

export async function fetchOpportunityValues(taskId: string): Promise<OpportunityValues | null> {
  const { data } = await supabase.from('opportunities')
    .select('status, valor_total_oportunidade, valor_venda_fechada').eq('task_id', taskId).order('created_at', { ascending: true }).limit(1).maybeSingle();
  return (data as OpportunityValues | null) ?? null;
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
