import { describe, it, expect } from 'vitest';
import { clientAttention, clientDistribution, clientTopics, topicsOf, OTHER_TOPIC } from './clientSummary';
import type { ClientDetail } from './myClients';
const base: ClientDetail = { client: null, interactions: [], negotiations: [], period_sales: [], pops: [], rac: [], pending: { tasks: [], rac: [], pops_focus: [] } };
const it1 = (o: Partial<ClientDetail['interactions'][number]>) => ({ id: 't', task_type: 'ligacao', start_date: '2026-01-10', products: [], followups: [], ...o }) as ClientDetail['interactions'][number];
describe('Resumo Comercial Automático', () => {
  it('reconhece singular, plural e escrita sem acento', () => {
    expect(topicsOf('Cliente pediu analise de óleo e FILTROS')).toEqual(['lubrificantes', 'filtros']);
    expect(topicsOf('revisões da colheitadeira')).toEqual(['manutencao', 'colheita']);
  });
  it('não confunde parte de palavra com assunto', () => {
    expect(topicsOf('Cliente em viagem, retornar depois')).toEqual([OTHER_TOPIC]);
    expect(topicsOf('petróleo e filtrado')).toEqual([OTHER_TOPIC]);
  });
  it('conta cada interação uma vez por assunto, mesmo repetindo a palavra, e permite vários assuntos', () => {
    const d = { ...base, interactions: [it1({ id: 'a', observations: 'óleo, óleos e mais óleo; pediu desconto' }), it1({ id: 'b', observations: 'pneu furado' }), it1({ id: 'a', observations: 'duplicada' })] };
    const r = clientTopics(d);
    expect(r.list.find(t => t.key === 'lubrificantes')?.count).toBe(1);
    expect(r.byId.get('a')).toEqual(['lubrificantes', 'precos']);
    expect(r.list.reduce((s, t) => s + t.count, 0)).toBe(3);
  });
  it('usa família, categoria e produtos cadastrados além das observações', () => {
    const d = { ...base, interactions: [it1({ id: 'a', family_product: 'PULVERIZADOR', products: [{ name: 'Item 123', category: 'tires', selected: true }, { name: 'Bateria', category: 'batteries', selected: false }] as ClientDetail['interactions'][number]['products'] })], negotiations: [{ id: 'o', task_id: 'a', items: [{ produto: 'Filtro de ar' }] }] as ClientDetail['negotiations'] };
    expect(clientTopics(d).byId.get('a')).toEqual(['filtros', 'pulverizacao', 'pneus']);
  });
  it('interação sem assunto reconhecido fica em Outros, por último', () => {
    const d = { ...base, interactions: [it1({ id: 'a', observations: 'sem contato' })], pops: [{ id: 'e', service: 'Inspeção' }, { id: 'e2', service: 'Inspeção' }] as ClientDetail['pops'] };
    expect(clientTopics(d).list.map(t => [t.key, t.count])).toEqual([['manutencao', 2], [OTHER_TOPIC, 1]]);
  });
  it('barra de distribuição só aparece quando as partes fecham com o ofertado', () => {
    expect(clientDistribution({ offered: 100000, accumulated: 40000, balance: 60000, lost: 0 })?.map(p => p.pct)).toEqual([40, 60, 0]);
    expect(clientDistribution({ offered: 100000, accumulated: 40000, balance: 0, lost: 0 })).toBeNull();
    expect(clientDistribution({ offered: 0, accumulated: 0, balance: 0, lost: 0 })).toBeNull();
  });
  it('pontos de atenção: dias sem visita, retornos vencidos, negociações abertas e RAC pendentes', () => {
    const d = { ...base, interactions: [it1({ id: 'v', task_type: 'visita', start_date: '2026-11-01' }), it1({ id: 'l', start_date: '2026-12-10' })], pending: { tasks: [{ task_id: '1', has_return: true, next_return_date: '2026-12-01', has_negotiation: true, balance: 60000 }, { task_id: '2', has_return: true, next_return_date: '2026-12-30', has_negotiation: false, balance: 0 }], rac: [{ id: 'r' }, { id: 'r' }], pops_focus: [] } as unknown as ClientDetail['pending'] };
    expect(clientAttention(d, null, '2026-12-21')).toMatchObject({ daysWithoutVisit: 50, overdueReturns: 1, openNegotiations: 1, openBalance: 60000, racPending: 1 });
    expect(clientAttention(d, '2026-11-30', '2026-12-21').daysWithoutVisit).toBeNull();
  });
});
