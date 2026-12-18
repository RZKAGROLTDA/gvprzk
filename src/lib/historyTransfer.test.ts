import { describe, it, expect } from 'vitest';
import { eligibleTargets, hasAnythingToTransfer, transferBlockReason, type TransferPreview, type TransferUser } from './historyTransfer';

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
