import { beforeEach, describe, expect, it, vi } from 'vitest';
import { opportunitySalesType } from '@/lib/salesStatus';

const db = vi.hoisted(() => ({ existing: [] as any[], inserts: [] as any[], updates: [] as any[] }));

vi.mock('@/integrations/supabase/client', () => {
  const chain = (table: string) => {
    let mode = 'select'; let payload: any = null;
    const q: any = {
      select: () => q, eq: () => q, order: () => q, in: () => q,
      insert: (p: any) => { mode = 'insert'; payload = p; db.inserts.push({ table, ...p }); return q; },
      update: (p: any) => { mode = 'update'; payload = p; db.updates.push({ table, ...p }); return q; },
      delete: () => q,
      limit: () => Promise.resolve({ data: table === 'opportunities' ? db.existing : [], error: null }),
      single: () => Promise.resolve({ data: { id: mode === 'insert' ? 'new-opp' : db.existing[0]?.id, ...payload }, error: null }),
      then: (r: any) => Promise.resolve({ data: [], error: null }).then(r),
    };
    return q;
  };
  return { supabase: { from: chain } };
});

import { ensureOpportunityForTask } from './useOpportunityManager';

const base = { taskId: 't1', clientName: 'Cliente', filial: 'Tele Vendas', salesValue: 1000, partialSalesValue: 400 };

describe('criação automática de oportunidade', () => {
  beforeEach(() => { db.existing = []; db.inserts = []; db.updates = []; });

  it.each([
    [undefined, undefined, 'Prospect', 0],
    [true, 'ganho', 'Venda Total', 1000],
    [true, 'parcial', 'Venda Parcial', 400],
    [false, 'perdido', 'Venda Perdida', 0],
    [undefined, 'ganho', 'Prospect', 0],
  ])('confirmada=%s tipo=%s gera %s', async (conf, type, status, fechado) => {
    await ensureOpportunityForTask({ ...base, salesType: opportunitySalesType(conf as any, type as any) });
    expect(db.inserts).toHaveLength(1);
    expect(db.inserts[0]).toMatchObject({ task_id: 't1', status, valor_total_oportunidade: 1000, valor_venda_fechada: fechado });
  });

  it('nova tentativa ou edição atualiza a mesma oportunidade, sem criar outra', async () => {
    db.existing = [{ id: 'opp-1', task_id: 't1', valor_total_oportunidade: 1000 }];
    const id = await ensureOpportunityForTask({ ...base, salesType: 'ganho' });
    expect(id).toBe('opp-1');
    expect(db.inserts).toHaveLength(0);
    expect(db.updates[0]).toMatchObject({ status: 'Venda Total', valor_venda_fechada: 1000 });
  });
});
