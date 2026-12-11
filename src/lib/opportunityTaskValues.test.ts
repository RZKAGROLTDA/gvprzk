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
