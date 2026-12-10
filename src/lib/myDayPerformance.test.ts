import { describe, expect, it } from 'vitest';
import { commercialPerformance, commercialPercent, filteredCommercialRows, performanceBand, selectCommercialPeriod, teamActivityPeriod, teamCommercialPerformance, type CommercialRow } from './myDayPerformance';
const row = (id: string, visits: number, visitGoal: number | null, calls: number, callGoal: number | null): CommercialRow => ({ user_id: id, visits: { realized: visits, goal: visitGoal }, calls: { realized: calls, goal: callGoal } });
describe('Desempenho comercial', () => {
  it('RAC/CSA: 50% cada, excesso não compensa visitas', () => expect(commercialPerformance(row('rac', 0, 3, 30, 3))).toEqual({ visits: 0, calls: 100, overall: 50 }));
  it('Consultor: meta semanal integral 3 e ligações 3 por dia útil decorrido', () => expect(commercialPerformance(row('consultor', 1, 3, 3, 6)).overall).toBeCloseTo(41.6666667));
  it('Consultor de Vendas: 3 visitas semanais, 3 ligações por dia', () => expect(commercialPerformance(row('vendas', 3, 3, 15, 15)).overall).toBe(100));
  it('Televendas: 20 ligações, 100% ligações, sem visitas', () => expect(commercialPerformance(row('tele', 0, null, 10, 20))).toEqual({ visits: null, calls: 50, overall: 50 }));
  it('CPA: 5 ligações, sem penalizar visitas', () => expect(commercialPerformance(row('cpa', 0, null, 5, 5)).overall).toBe(100));
  it('demais funções utilizam somente metas aplicáveis', () => expect(commercialPerformance(row('outra', 2, 4, 10, null)).overall).toBe(50));
  it('limita cada atividade sem alterar quantidades reais', () => { const source = row('rac', 9, 3, 1, 3); expect(commercialPerformance(source).overall).toBeCloseTo(66.6666667); expect(source.visits.realized).toBe(9); });
  it('média de indivíduos, não razão dos totais', () => expect(teamCommercialPerformance([row('tele', 0, null, 0, 20), row('cpa', 0, null, 5, 5)])).toBe(50));
  it('exclui sem metas e não duplica colaborador multifilial', () => { const a = row('a', 3, 3, 3, 3); expect(teamCommercialPerformance([a, a, row('b', 0, null, 0, null)])).toBe(100); });
  it('vazio e metas não aplicáveis não viram zero global', () => { expect(teamCommercialPerformance([])).toBeNull(); expect(commercialPerformance(row('a', 0, null, 0, null)).overall).toBeNull(); });
  it('não penaliza meta zero em dia sem trabalho', () => expect(commercialPercent({ realized: 0, goal: 0 })).toBeNull());
  it('limites de classificação exatos', () => expect([0, 49.9, 50, 69.9, 70, 89.9, 90, 100].map(performanceBand)).toEqual(['low','low','attention','attention','moderate','moderate','high','high']));
  it('consolidado usa somente os colaboradores já filtrados', () => expect(teamCommercialPerformance(filteredCommercialRows([row('a', 3, 3, 3, 3), row('b', 0, 3, 0, 3)], [{ user_id: 'b' }]))).toBe(0));
  it('filtro sem resultados nunca retorna informações globais', () => expect(filteredCommercialRows([row('a', 3, 3, 3, 3)], [])).toEqual([]));
  it('seleciona período sem misturar realizado nem alterar o resumo existente', () => {
    const source = { goals: 'preservadas', commercial_periods: { current_week: { commercial_rows: [row('a', 3, 3, 6, 6)] }, previous_week: { commercial_rows: [row('a', 0, 3, 0, 15)] } } };
    const selected = selectCommercialPeriod(source, 'previous_week');
    expect(teamCommercialPerformance(selected.commercial_rows ?? [])).toBe(0);
    expect(selected.goals).toBe('preservadas');
    expect(teamCommercialPerformance(source.commercial_periods.current_week.commercial_rows)).toBe(100);
  });
  it('consolida realizado, meta, atingimento, restante e colaboradores abaixo da meta sem duplicar pessoas', () => {
    const rows = [row('a', 2, 3, 5, 10), row('b', 1, 2, 0, null), row('a', 2, 3, 5, 10)];
    expect(teamActivityPeriod(rows, 'visits')).toEqual({ realized: 3, goal: 5, percent: 60, remaining: 2, below: 2 });
    expect(teamActivityPeriod(rows, 'calls')).toEqual({ realized: 5, goal: 10, percent: 50, remaining: 5, below: 1 });
  });
  it('não transforma meta não aplicável em zero nem cobra quantidade restante', () => {
    expect(teamActivityPeriod([row('a', 2, null, 3, null)], 'visits')).toEqual({ realized: 2, goal: null, percent: null, remaining: null, below: 0 });
  });
});