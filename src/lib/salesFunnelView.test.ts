import { describe, it, expect } from 'vitest';
import { metricsFromTasks, recordsForStage, sumConsolidatedMetrics } from './salesFunnelView';

const z = { count: 0, value: 0 };
const mk = (v: number, vendas: number, lig = 0) => ({
  overview: { contacts: z, prospects: z, sales: { count: vendas, value: vendas * 100 }, partialSales: z, lostSales: z },
  funnel: { visitas: { count: v, value: 0 }, checklists: z, ligacoes: { count: lig, value: 0 }, totalContatos: v + lig,
    prospeccoesAbertas: z, prospeccoesFechadas: z, prospeccoesPerdidas: z, totalProspeccoes: 0,
    vendasTotal: { count: vendas, value: vendas * 100 }, vendasParcial: z, totalVendas: vendas, taxaConversao: 0 },
});

describe('salesFunnelView', () => {
  it('soma filiais da divisional sem alterar a fórmula da taxa', () => {
    const s = sumConsolidatedMetrics([mk(10, 1), mk(5, 2, 5)])!;
    expect(s.funnel.totalContatos).toBe(20);
    expect(s.funnel.vendasTotal).toEqual({ count: 3, value: 300 });
    expect(s.funnel.taxaConversao).toBeCloseTo(15);
  });
  it('calcula indicadores somente sobre os registros que passaram pelos filtros', () => {
    const rows = [
      { taskType: 'prospection', isProspect: true, salesConfirmed: false, salesValue: 100 },
      { taskType: 'ligacao', isProspect: true, salesConfirmed: true, salesType: 'ganho', salesValue: 500 },
      { taskType: 'checklist', isProspect: true, salesConfirmed: true, salesType: 'parcial', salesValue: 900, partialSalesValue: 250 },
      { taskType: 'prospection', isProspect: true, salesConfirmed: false, salesType: 'perdido', salesValue: 300 },
    ];
    const onlyVisits = metricsFromTasks(rows.filter(r => r.taskType === 'prospection'));
    expect(onlyVisits.funnel.visitas.count).toBe(2);
    expect(onlyVisits.funnel.ligacoes.count).toBe(0);
    expect(onlyVisits.funnel.checklists.count).toBe(0);
    expect(onlyVisits.overview.partialSales.count).toBe(0);
    const all = metricsFromTasks(rows);
    expect(all.overview.contacts.count).toBe(4);
    expect(all.overview.sales).toEqual({ count: 1, value: 500 });
    expect(all.overview.partialSales).toEqual({ count: 1, value: 250 });
    expect(all.overview.lostSales).toEqual({ count: 1, value: 300 });
    expect(all.funnel.taxaConversao).toBe(50);
  });

  it('separa registros por etapa e por tipo de atividade', () => {
    const rows = [
      { taskType: 'prospection', isProspect: true, salesConfirmed: false, salesType: null },
      { taskType: 'ligacao', salesConfirmed: true, salesType: 'ganho' },
      { taskType: 'checklist', salesConfirmed: true, salesType: 'parcial' },
      { taskType: 'prospection', isProspect: true, salesType: 'perdido' },
    ];
    expect(recordsForStage(rows, 'contacts', 'ligacao')).toHaveLength(1);
    expect(recordsForStage(rows, 'prospects')).toHaveLength(1);
    expect(recordsForStage(rows, 'sales')).toHaveLength(1);
    expect(recordsForStage(rows, 'partial')).toHaveLength(1);
    expect(recordsForStage(rows, 'lost')).toHaveLength(1);
  });
});
