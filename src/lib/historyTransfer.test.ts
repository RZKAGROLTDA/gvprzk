import { describe, it, expect } from 'vitest';
import { EMPTY_SCOPE, applyRolePeriod, isScoped, scopeError, scopeParams, eligibleTargets, hasAnythingToTransfer, saleCorrectionCheck, transferBlockReason, type TransferPreview, type TransferSale, type TransferUser } from './historyTransfer';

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

describe('filial de origem e de destino', () => {
  const u = (id: string, filial: string, active = true, approved = true, atividades = 1) => ({
    user_id: id, name: id, filial_id: filial, filial_nome: filial.toUpperCase(), is_active: active, is_approved: approved, last_transfer_at: null, atividades,
  });
  const users = [u('ana', 'f1'), u('bruno', 'f1'), u('inativo', 'f1', false), u('carla', 'f2'), u('novo', 'f2', true, true, 0), u('pendente', 'f2', true, false)];
  const links = [{ user_id: 'carla', filial_id: 'f1', filial_nome: 'F1' }, { user_id: 'ana', filial_id: 'f3', filial_nome: 'F3' }];

  it('lista só os vendedores da filial, pelos vínculos principal e adicional ativo', async () => {
    const { usersOfFilial } = await import('./historyTransfer');
    expect(usersOfFilial(users, links, 'f1').map((x) => x.user_id)).toEqual(['ana', 'bruno', 'inativo', 'carla']);
    expect(usersOfFilial(users, links, 'f3').map((x) => x.user_id)).toEqual(['ana']);
    expect(usersOfFilial(users, links, null)).toEqual([]);
  });

  it('origem aceita inativo com histórico; destino só ativo e aprovado, nunca a própria origem', async () => {
    const { originCandidates, usersOfFilial, eligibleTargets } = await import('./historyTransfer');
    expect(usersOfFilial(originCandidates(users), links, 'f1').map((x) => x.user_id)).toContain('inativo');
    expect(originCandidates(users).map((x) => x.user_id)).not.toContain('novo');
    const destino = usersOfFilial(eligibleTargets(users, 'ana'), links, 'f1').map((x) => x.user_id);
    expect(destino).toEqual(['bruno', 'carla']);
    expect(usersOfFilial(eligibleTargets(users, 'ana'), links, 'f2').map((x) => x.user_id)).toEqual(['carla', 'novo']);
  });

  it('filiais oferecidas vêm dos vínculos dos vendedores possíveis', async () => {
    const { transferFiliais } = await import('./historyTransfer');
    expect(transferFiliais(users, links).map((f) => f.id)).toEqual(['f1', 'f2', 'f3']);
  });
});

describe('escopo da transferência (cargo, período e filial)', () => {
  it('sem filtros é todo o histórico e nenhum campo extra é enviado', () => {
    expect(isScoped(EMPTY_SCOPE)).toBe(false);
    expect(scopeParams(EMPTY_SCOPE)).toEqual({});
  });

  it('cargo, período e filial combinam; só os preenchidos são enviados', () => {
    const s = { from: null, to: '2026-12-09', filialId: 'f1', role: 'rac' };
    expect(isScoped(s)).toBe(true);
    expect(scopeParams(s)).toEqual({ p_to: '2026-12-09', p_filial_id: 'f1', p_role: 'rac' });
  });

  it('escolher o cargo sugere o período e mantém a filial; as datas seguem ajustáveis', () => {
    const s = applyRolePeriod({ ...EMPTY_SCOPE, filialId: 'f1' }, { role: 'rac', from: null, to: '2026-12-09' });
    expect(s).toEqual({ from: null, to: '2026-12-09', filialId: 'f1', role: 'rac' });
    expect(applyRolePeriod(s, null)).toEqual({ from: null, to: null, filialId: 'f1', role: null });
  });

  it('data inicial depois da final bloqueia a confirmação', () => {
    const s = { ...EMPTY_SCOPE, from: '2026-12-10', to: '2026-12-01' };
    expect(scopeError(s)).not.toBeNull();
    expect(transferBlockReason(preview(true, { atividades: 3 }), 'a', 'b', s)).toBe(scopeError(s));
  });

  it('cargo sem datas nunca vira todo o histórico: bloqueia até informar o período', () => {
    const s = { ...EMPTY_SCOPE, role: 'rac' };
    expect(scopeError(s)).toMatch(/período de atuação/);
    expect(transferBlockReason(preview(true, { atividades: 9 }), 'a', 'b', s, true)).toMatch(/período de atuação/);
  });

  it('escopo por cargo exige a confirmação do período pelo gestor', () => {
    const s = { ...EMPTY_SCOPE, role: 'rac', to: '2026-12-08' };
    const p = preview(true, { atividades: 3 });
    expect(transferBlockReason(p, 'a', 'b', s)).toMatch(/Confirme o período/);
    expect(transferBlockReason(p, 'a', 'b', s, true)).toBeNull();
    expect(transferBlockReason(p, 'a', 'b', { ...EMPTY_SCOPE, to: '2026-12-08' })).toBeNull();
  });

  it('escopo sem registros bloqueia com mensagem própria', () => {
    expect(transferBlockReason(preview(true, { atividades: 0 }), 'a', 'b', { ...EMPTY_SCOPE, to: '2020-01-01' })).toMatch(/escopo selecionado/);
  });
});

import { racIncludedByDefault, racSummary } from './historyTransfer';

describe('carteira RAC na transferência', () => {
  const rac = { total: 5, pops: 3, checklists: 2, bloqueadas: 0 };
  it('vem marcada quando o escopo envolve a atuação como RAC', () => {
    expect(racIncludedByDefault({ ...EMPTY_SCOPE, role: 'rac', from: '2026-01-01' }, rac)).toBe(true);
    expect(racIncludedByDefault({ ...EMPTY_SCOPE, role: 'cpa', from: '2026-01-01' }, rac)).toBe(true);
    expect(racIncludedByDefault(EMPTY_SCOPE, rac)).toBe(true);
  });
  it('não vem marcada para outro cargo nem quando não há oportunidades pendentes', () => {
    expect(racIncludedByDefault({ ...EMPTY_SCOPE, role: 'sales_consultant', from: '2026-01-01' }, rac)).toBe(false);
    expect(racIncludedByDefault({ ...EMPTY_SCOPE, role: 'rac', from: '2026-01-01' }, { ...rac, total: 0 })).toBe(false);
    expect(racIncludedByDefault(EMPTY_SCOPE, null)).toBe(false);
  });
  it('o resumo separa POPs e checklists', () => {
    expect(racSummary(rac)).toBe('5 oportunidades pendentes: 3 de POPs e 2 de checklists');
  });
  it('permite transferir só com oportunidades RAC elegíveis, sem histórico novo', () => {
    const p = { ...preview(true, {}), rac };
    expect(transferBlockReason(p, 'a', 'b', EMPTY_SCOPE, false, true)).toBeNull();
    expect(transferBlockReason(p, 'a', 'b', EMPTY_SCOPE, false, false)).toMatch(/Não há histórico/);
    expect(transferBlockReason({ ...p, rac: { ...rac, total: 0, pops: 0, checklists: 0 } }, 'a', 'b', EMPTY_SCOPE, false, true)).toMatch(/Não há histórico/);
  });
  it('bloqueia quando o destino não pode assumir a carteira RAC, e libera ao desmarcar', () => {
    const p = { ...preview(true, { atividades: 3 }), rac: { ...rac, bloqueadas: 2 } };
    expect(transferBlockReason(p, 'a', 'b', EMPTY_SCOPE, false, true)).toMatch(/não é RAC ativo da filial de 2/);
    expect(transferBlockReason(p, 'a', 'b', EMPTY_SCOPE, false, false)).toBeNull();
    expect(transferBlockReason({ ...p, rac }, 'a', 'b', EMPTY_SCOPE, false, true)).toBeNull();
  });
});
