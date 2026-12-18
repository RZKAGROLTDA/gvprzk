import { describe, expect, it } from 'vitest';
import { applyTransferView, indexTransferView, transferExportColumns, withPendingOwner, withoutReceivedOnly, type TransferSyntheticRow, type TransferView, type TransferViewTask } from './commercialTransferView';
import { metricsFromTasks } from './salesFunnelView';

const A = 'ana', B = 'bruno', C = 'carla';
type Row = { taskId: string; taskType: string; salesType?: string | null; salesConfirmed?: boolean | null; isProspect?: boolean | null; taskSalesValue: number; taskPartialSalesValue: number };

const build = (s: TransferSyntheticRow): Row => ({
  taskId: s.task.task_id, taskType: s.kind === 'sale' ? 'transfer_sale' : 'transfer_open',
  salesType: s.kind === 'open' ? 'prospect' : s.closing ? 'ganho' : 'parcial',
  salesConfirmed: s.kind === 'sale', isProspect: s.kind === 'open',
  taskSalesValue: s.amount, taskPartialSalesValue: s.amount,
});
const metrics = (rows: Row[]) => metricsFromTasks(rows.map((r) => ({ ...r, salesValue: r.taskSalesValue, partialSalesValue: r.taskPartialSalesValue }))).funnel;

const task = (over: Partial<TransferViewTask>): TransferViewTask => ({
  task_id: 't1', client: 'Cliente Um', client_code: 'C1', filial: 'Filial Um', filial_atendida: null, task_type: 'visita',
  start_date: '2026-11-01', created_at: '2026-11-01T10:00:00Z', author_id: A, author_name: 'Ana',
  responsible_id: B, responsible_name: 'Bruno', received_at: '2026-12-01', scope: 'all', received_only: false,
  opps: [], credits: [], ...over,
});
// Oferta de 100: Ana vendeu 40 antes da transferência; Bruno vendeu 30 depois; saldo 30 com Bruno.
const t1 = task({
  opps: [{ opportunity_id: 'o1', open: true, balance: 30000, concluded: false, last_sale_date: '2026-12-10', last_seller_id: B }],
  credits: [
    { opportunity_id: 'o1', seller_id: A, seller_name: 'Ana', sale_date: '2026-11-05', amount: 40000 },
    { opportunity_id: 'o1', seller_id: B, seller_name: 'Bruno', sale_date: '2026-12-10', amount: 30000 },
  ],
});
const view = (tasks: TransferViewTask[], viewer = 'gerente'): TransferView => ({ viewer_id: viewer, tasks });
const authorRow: Row = { taskId: 't1', taskType: 'prospection', salesType: 'parcial', salesConfirmed: true, isProspect: false, taskSalesValue: 100000, taskPartialSalesValue: 70000 };
const other: Row = { taskId: 'x', taskType: 'ligacao', salesType: 'ganho', salesConfirmed: true, isProspect: false, taskSalesValue: 1000, taskPartialSalesValue: 0 };

describe('indicadores calculados na tela com transferência', () => {
  it('sem transferências devolve exatamente os mesmos registros', () => {
    const rows = [authorRow, other];
    expect(applyTransferView(rows, view([]), {}, build)).toBe(rows);
  });

  it('consolidado: uma única venda parcial de 70 (40 + 30) e saldo de 30 em aberto, sem duplicar', () => {
    const f = metrics(applyTransferView([authorRow, other], view([t1]), {}, build));
    expect(f.vendasParcial).toEqual({ count: 1, value: 70000 });
    expect(f.vendasTotal).toEqual({ count: 1, value: 1000 });
    expect(f.prospeccoesAbertas).toEqual({ count: 1, value: 30000 });
    expect(f.totalContatos).toBe(2); // atividades realizadas não mudam
  });

  it('por vendedor: Ana 40 sem pendência; Bruno 30 e o saldo em aberto', () => {
    const ana = metrics(applyTransferView([authorRow], view([t1]), { sellerId: A }, build));
    expect(ana.vendasParcial.value).toBe(40000);
    expect(ana.prospeccoesAbertas.count).toBe(0);
    const bruno = metrics(applyTransferView([], view([t1]), { sellerId: B }, build));
    expect(bruno.vendasParcial.value).toBe(30000);
    expect(bruno.prospeccoesAbertas).toEqual({ count: 1, value: 30000 });
    expect(bruno.totalContatos).toBe(0); // histórico recebido não é produtividade
  });

  it('quem recebeu vê só os próprios números e a atividade recebida não conta como atividade dele', () => {
    const mine = view([{ ...t1, scope: 'own', received_only: true }], B);
    const f = metrics(applyTransferView([authorRow], mine, {}, build));
    expect(f.totalContatos).toBe(0);
    expect(f.vendasParcial).toEqual({ count: 1, value: 30000 });
    expect(f.prospeccoesAbertas.value).toBe(30000);
  });

  it('cada venda conta no período em que ocorreu', () => {
    const f = metrics(applyTransferView([], view([t1]), { periodStart: '2026-12-01' }, build));
    expect(f.vendasParcial).toEqual({ count: 1, value: 30000 });
  });

  it('negociação vendida por três vendedores: uma única concluída de 100', () => {
    const done = task({
      responsible_id: C, responsible_name: 'Carla',
      opps: [{ opportunity_id: 'o1', open: false, balance: 0, concluded: true, last_sale_date: '2026-12-15', last_seller_id: C }],
      credits: [...(t1.credits ?? []), { opportunity_id: 'o1', seller_id: C, seller_name: 'Carla', sale_date: '2026-12-15', amount: 30000 }],
    });
    const f = metrics(applyTransferView([{ ...authorRow, salesType: 'ganho' }], view([done]), {}, build));
    expect(f.vendasTotal).toEqual({ count: 1, value: 100000 });
    expect(f.vendasParcial.count).toBe(0);
    expect(f.prospeccoesAbertas.count).toBe(0);
    const carla = metrics(applyTransferView([], view([done]), { sellerId: C }, build));
    expect(carla.vendasTotal).toEqual({ count: 1, value: 30000 });
  });

  it('de volta com o autor: saldo não aparece como recebido', () => {
    const back = { ...t1, responsible_id: A, responsible_name: 'Ana', received_at: null };
    const f = metrics(applyTransferView([authorRow], view([back]), {}, build));
    expect(f.prospeccoesAbertas.count).toBe(0);
    expect(f.vendasParcial).toEqual({ count: 1, value: 70000 });
  });
});

describe('retornos, carteira e exportação', () => {
  const index = indexTransferView(view([t1]));
  const rows = [
    { id: 'p', task_id: 't1', responsible_user_id: A, followup_status: 'pendente' },
    { id: 'c', task_id: 't1', responsible_user_id: A, followup_status: 'concluido' },
    { id: 'o', task_id: 'x', responsible_user_id: A, followup_status: 'pendente' },
  ];

  it('só o retorno pendente passa ao responsável atual; o realizado fica com o autor', () => {
    const out = withPendingOwner(rows, index);
    expect(out[0]).toMatchObject({ responsible_user_id: B, received_from: 'Ana', owner_name: 'Bruno' });
    expect(out[1].responsible_user_id).toBe(A);
    expect(out[2]).toBe(rows[2]);
    expect(withPendingOwner(rows, new Map())).toBe(rows);
  });

  it('atividades vistas só por recebimento saem das contagens de atividade', () => {
    const idx = indexTransferView(view([{ ...t1, received_only: true }]));
    expect(withoutReceivedOnly(rows, idx).map((r) => r.id)).toEqual(['o']);
    expect(withoutReceivedOnly(rows, index)).toHaveLength(3);
  });

  it('exportação separa o vendido pelo autor do vendido pelos demais', () => {
    expect(transferExportColumns('t1', index)).toEqual({ 'Responsável atual': 'Bruno', 'Vendido pelo autor': 40000, 'Vendido por outros responsáveis': 30000 });
    expect(transferExportColumns('x', index)['Responsável atual']).toBe('');
  });
});
