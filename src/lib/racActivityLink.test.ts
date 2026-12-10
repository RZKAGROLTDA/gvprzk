import { describe, expect, it, vi } from 'vitest';
import { commonRacAssignees, racTransferArgs, syncRacActivityLink } from './racActivityLink';

describe('Vínculo RAC após sincronização', () => {
  it('vincula várias oportunidades à mesma atividade sem repetir IDs', async () => {
    const register = vi.fn().mockResolvedValue(undefined);
    await syncRacActivityLink({ racOpportunityIds: ['pop-1', 'checklist-2', 'pop-1'] }, 'atividade-original', register);
    expect(register).toHaveBeenCalledExactlyOnceWith('atividade-original', [
      { id: 'pop-1', worked: true }, { id: 'checklist-2', worked: true },
    ]);
  });
  it('propaga falha para preservar a fila e retoma com a mesma atividade', async () => {
    const register = vi.fn().mockRejectedValueOnce(new Error('sem conexão')).mockResolvedValue(undefined);
    const queued = { racOpportunityIds: ['pop-1'] };
    await expect(syncRacActivityLink(queued, 'atividade-original', register)).rejects.toThrow('sem conexão');
    await syncRacActivityLink(queued, 'atividade-original', register);
    expect(register.mock.calls.map(call => call[0])).toEqual(['atividade-original', 'atividade-original']);
    expect(queued.racOpportunityIds).toEqual(['pop-1']);
  });
  it('não altera atividades sem vínculo RAC', async () => {
    const register = vi.fn();
    await syncRacActivityLink({}, 'crm', register);
    expect(register).not.toHaveBeenCalled();
  });
});

describe('Distribuição individual e em lote', () => {
  const a = { user_id: 'rac-a', name: 'A' };
  const b = { user_id: 'rac-b', name: 'B' };
  it('oferece somente responsáveis de todas as filiais selecionadas', () => {
    expect(commonRacAssignees([[a, b], [b]])).toEqual([b]);
  });
  it('não oferece RAC de outra filial ou quando não há seleção', () => {
    expect(commonRacAssignees([[a], [b]])).toEqual([]);
    expect(commonRacAssignees([])).toEqual([]);
  });
  it('mantém a filial ao alterar somente o responsável', () => {
    expect(racTransferArgs(['opp-1'], 'current', 'rac-a')).toEqual({ p_ids: ['opp-1'], p_filial: null, p_user: 'rac-a' });
  });
  it('transfere de filial sem responsável e não duplica IDs', () => {
    expect(racTransferArgs(['opp-1', 'opp-1'], 'filial-destino', 'unassigned')).toEqual({ p_ids: ['opp-1'], p_filial: 'filial-destino', p_user: null });
  });
  it('exige oportunidade e filial de destino quando uma divisional foi escolhida', () => {
    expect(() => racTransferArgs([], 'current', 'unassigned')).toThrow('Selecione ao menos uma oportunidade.');
    expect(() => racTransferArgs(['opp-1'], '', 'unassigned')).toThrow('Selecione a filial de destino.');
  });
});