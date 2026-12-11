import { describe, it, expect, vi } from 'vitest';
vi.mock('@/integrations/supabase/client', () => ({ supabase: {} }));
import { applyOpportunityValues } from './opportunityTaskValues';
describe('valores da negociação', () => {
  it('Venda Total usa o valor da negociação quando a atividade está zerada', () => {
    const t = applyOpportunityValues({ salesValue: 0, isProspect: true, salesConfirmed: true, salesType: 'ganho' }, { status: 'Venda Total', valor_total_oportunidade: 1496.92, valor_venda_fechada: 1496.92 });
    expect(t.salesValue).toBe(1496.92); expect(t.isProspect).toBe(false); expect(t.salesType).toBe('ganho');
  });
  it('nunca substitui valor existente por zero', () => {
    expect(applyOpportunityValues({ salesValue: 500 }, { status: 'Prospect', valor_total_oportunidade: 0, valor_venda_fechada: 0 }).salesValue).toBe(500);
  });
  it('Venda Parcial usa o vendido da negociação', () => {
    expect(applyOpportunityValues<any>({ salesValue: 0 }, { status: 'Venda Parcial', valor_total_oportunidade: 1000, valor_venda_fechada: 400 }).partialSalesValue).toBe(400);
  });
  it('Venda Perdida não confirma venda', () => {
    expect(applyOpportunityValues<any>({}, { status: 'Venda Perdida', valor_total_oportunidade: 800, valor_venda_fechada: 0 }).salesConfirmed).toBe(false);
  });
});

import { summarizeNegotiations as sumNeg, applyOpportunityValues as applyOV } from './opportunityTaskValues';
describe('summarizeNegotiations', () => {
  const n = (status: string, total: number, sold: number) => ({ id: status + total, task_id: 't', filial: null, cliente_nome: null, items: [], status, valor_total_oportunidade: total, valor_venda_fechada: sold });
  it('uma negociação Venda Total de 1.496,92 preenche o valor da atividade zerada', () => {
    const t = applyOV({ salesValue: 0 } as any, sumNeg([n('Venda Total', 1496.92, 1496.92)]));
    expect(t.salesValue).toBe(1496.92); expect(t.salesType).toBe('ganho');
  });
  it('sem negociação mantém a atividade', () => { expect(sumNeg([])).toBeNull(); });
  it('várias negociações somam valores individuais sem duplicar', () => {
    const s = sumNeg([n('Venda Total', 100, 100), n('Prospect', 50, 0)])!;
    expect(s.valor_total_oportunidade).toBe(150); expect(s.valor_venda_fechada).toBe(100); expect(s.status).toBe('Venda Parcial');
  });
});
