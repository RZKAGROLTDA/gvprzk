import { describe, it, expect } from 'vitest';
import { eligibleTargets, hasAnythingToTransfer, saleCorrectionCheck, transferBlockReason, type TransferPreview, type TransferSale, type TransferUser } from './historyTransfer';

const u = (id: string, active = true, approved = true): TransferUser => ({
  user_id: id, name: id, filial_id: null, filial_nome: null, is_active: active, is_approved: approved, last_transfer_at: null, atividades: 0,
});
const preview = (enabled: boolean, counts: Record<string, number>): TransferPreview => ({
  enabled, origin: { user_id: 'a', name: 'A', filial_nome: null, is_active: false }, period_start: null, last_transfer_to: null, counts, schedule_conflicts: [],
});

describe('transferência de histórico comercial', () => {
  it('destino precisa estar ativo e aprovado e nunca é a própria origem', () => {
    const list = [u('a'), u('b'), u('c', false), u('d', true, false)];
    expect(eligibleTargets(list, 'a').map((x) => x.user_id)).toEqual(['b']);
  });
  it('origem inativa pode ser escolhida (a lista de origem não filtra)', () => {
    expect(transferBlockReason(preview(true, { atividades: 3 }), 'a', 'b')).toBeNull();
  });
  it('não transfere para si mesmo', () => {
    expect(transferBlockReason(preview(true, { atividades: 3 }), 'a', 'a')).toMatch(/mesmo vendedor/);
  });
  it('não repete transferência sem nada novo', () => {
    expect(hasAnythingToTransfer({ atividades: 0, pendencias_total: 0, programacoes: 0, historicos_em_posse: 0 })).toBe(false);
    expect(transferBlockReason(preview(true, {}), 'a', 'b')).toMatch(/Não há histórico/);
  });
  it('fica bloqueada enquanto a função está desabilitada', () => {
    expect(transferBlockReason(preview(false, { atividades: 3 }), 'a', 'b')).toMatch(/não está habilitada/);
  });
});

describe('correção de uma venda específica', () => {
  // Negociação de 100: A vendeu 40, B vendeu 30, C vendeu 30. Itens: Pneu 1 x 40 mil, Óleo 6 x 10 mil.
  const vendaDeB: TransferSale = {
    credit_id: 'b', task_id: 't', opportunity_id: 'o', client: 'Cliente Um', client_code: 'C1', seller_id: 'B', seller_name: 'Bruno',
    sale_date: '2026-11-13', source: 'sale', amount: 30000, offered: 100000, sold: 100000,
    items: [
      { id: 'i1', produto: 'Pneu', preco_unit: 40000, qtd_ofertada: 1, qtd_vendida: 1 },
      { id: 'i2', produto: 'Óleo', preco_unit: 10000, qtd_ofertada: 6, qtd_vendida: 6 },
    ],
  };
  it('venda de B de 30 para 20: total vendido passa a 90 e os itens precisam somar 90', () => {
    const r = saleCorrectionCheck(vendaDeB, 20000, { i2: 5 });
    expect(r).toEqual({ ok: true, newSold: 90000, itemsTotal: 90000, reason: null });
  });
  it('recusa quando os itens não somam o novo total vendido', () => {
    const r = saleCorrectionCheck(vendaDeB, 20000, { i2: 4 });
    expect(r.ok).toBe(false);
    expect(r.itemsTotal).toBe(80000);
  });
  it('recusa total vendido acima do ofertado e quantidade acima da ofertada', () => {
    expect(saleCorrectionCheck(vendaDeB, 40000, {}).ok).toBe(false);
    expect(saleCorrectionCheck({ ...vendaDeB, sold: 90000 }, 20000, { i2: 7 }).ok).toBe(false);
  });
  it('recusa valor igual ao atual e atividade sem negociação', () => {
    expect(saleCorrectionCheck(vendaDeB, 30000, {}).ok).toBe(false);
    expect(saleCorrectionCheck({ ...vendaDeB, opportunity_id: null }, 20000, { i2: 5 }).ok).toBe(false);
  });
});
