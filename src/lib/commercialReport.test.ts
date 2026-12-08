import { describe, expect, it } from 'vitest';
import { buildTeamReport, reportToWhatsApp, resultsFromFunnel, sumResults } from './commercialReport';
import type { MyDayTeamRow } from './myDay';

const row = (id: string, name: string, extra: Partial<MyDayTeamRow> = {}) => ({
  user_id: id, name, role: 'rac', filial_id: 'f', filial_nome: 'F', visitas_realizado: 0, visitas_meta: null, ligacoes_realizado: 0,
  ligacoes_meta: null, visitas_atrasadas: 0, retornos_atrasados: 1, treinamentos_pendentes: 0, acoes_atrasadas: 2, total_pendencias: 0,
  meta_atingida: null, ...extra,
}) as MyDayTeamRow;

describe('resumo comercial', () => {
  it('usa as regras oficiais do CRM para vendas, perdidas, abertas e conversão', () => {
    const r = resultsFromFunnel({ total_activities: 20, unique_clients: 7, sales_total_count: 3, sales_total_value: 1000,
      sales_partial_count: 1, sales_partial_value: 200, sales_lost_count: 2, sales_lost_value: 500, prospect_open_count: 4,
      prospect_open_value: 900, opp_pipeline: { aberta: { count: 5 }, fechada: { count: 3 } } });
    expect(r.sales).toEqual({ count: 4, value: 1200 });
    expect(r.lost).toEqual({ count: 2, value: 500 });
    expect(r.open).toEqual({ count: 4, value: 900 });
    expect(r.opportunities).toBe(8);
    expect(r.conversion).toBe(20);
  });
  it('sem contatos a conversão não é calculada', () => {
    expect(resultsFromFunnel({}).conversion).toBeNull();
  });
  it('soma recortes disjuntos e sinaliza possível repetição de clientes', () => {
    const r = sumResults([{ unique_clients: 2, total_activities: 4, sales_total_count: 1 }, { unique_clients: 3, total_activities: 6 }]);
    expect(r.uniqueClients).toBe(5);
    expect(r.conversion).toBe(10);
    expect(r.clientsMayRepeat).toBe(true);
  });
  it('equipe: não duplica colaborador, exclui meta não aplicável e ordena por atingimento', () => {
    const rows = [row('a', 'Ana'), row('b', 'Beto'), row('a', 'Ana'), row('c', 'Caio')];
    const report = buildTeamReport({ title: 'Equipe', subtitle: '', period: 'Semana atual', results: null, rows, commercialRows: [
      { user_id: 'a', visits: { realized: 1, goal: 2 }, calls: { realized: 30, goal: 15 } },
      { user_id: 'b', visits: { realized: 0, goal: null }, calls: { realized: 10, goal: 20 } },
      { user_id: 'c', visits: { realized: 0, goal: null }, calls: { realized: 0, goal: null } },
    ] });
    expect(report.members?.map((m) => m.name)).toEqual(['Ana', 'Beto', 'Caio']);
    expect(report.members?.[0].overall).toBe(75);
    expect(report.overall).toBe(62.5);
    expect(report.visits).toEqual({ realized: 1, goal: 2, percent: 50 });
    expect(report.calls.percent).toBe(75);
    expect(report.pending.returns).toBe(3);
    expect(report.pending.actions).toBe(6);
  });
  it('texto do WhatsApp mantém os blocos e "Não se aplica"', () => {
    const report = buildTeamReport({ title: 'Equipe', subtitle: '', period: 'Mês atual', results: null, rows: [row('c', 'Caio')], commercialRows: [] });
    const text = reportToWhatsApp(report);
    for (const t of ['GVPS | RZK', 'Desempenho comercial', 'Pendências', 'Treinamentos', 'Desempenho individual', 'Não se aplica']) expect(text).toContain(t);
  });
});
