import { describe, it, expect } from 'vitest';
import { applyVisit, applyRacContact, racOriginEligible, racContactContext, computeIndicators, type RacOpportunity, type RacBusiness } from './racPipeline';

const o = (id: string, p: Partial<RacOpportunity> = {}): RacOpportunity => ({
  id, clientCode: 'C1', clientName: 'X', filial: 'F', machine: 'M', serial: 'S1', origin: 'checklist',
  need: 'n', family: 'f', technical: 'atencao', stage: 'nova', businessId: null, revisited: false, ...p,
});

describe('Pipeline RAC', () => {
  it('ligação inicia negociação sem substituir revisita obrigatória', () => {
    const result = applyRacContact([o('1')], [{ opportunityId: '1', outcome: 'negociacao', businessId: 'b1' }], 'call');
    expect(result[0].stage).toBe('em_negociacao');
    expect(computeIndicators(result, []).machinesRevisited).toBe(0);
  });
  it('agendamento não conta visita nem atendimento realizado', () => {
    const result = applyRacContact([o('1')], [{ opportunityId: '1', outcome: 'realizada' }], 'schedule');
    expect(result[0].stage).toBe('nova');
    expect(computeIndicators(result, []).clientsRevisited).toBe(0);
  });
  it('programação mantém cliente, filial e várias máquinas na mesma visita', () => {
    const context = racContactContext([o('1', { sourceReference: 'CHK-1' }), o('2', { serial: 'S2', origin: 'pop', sourceReference: 'POP-2' })], ['1', '2']);
    expect(context.clientCode).toBe('C1'); expect(context.filial).toBe('F');
    expect(context.opportunities.map(x => [x.serial, x.sourceReference])).toEqual([['S1', 'CHK-1'], ['S2', 'POP-2']]);
    expect(racContactContext(context.opportunities, ['1', '2'])).toEqual(context);
  });
  it('não mistura clientes no mesmo atendimento', () => {
    expect(() => racContactContext([o('1'), o('2', { clientCode: 'C2' })], ['1', '2'])).toThrow();
  });
  it('checklists somente Atenção ou Não conforme, excluindo Limpeza Geral', () => {
    expect(racOriginEligible('checklist', 'atencao', 'Pneus')).toBe(true);
    expect(racOriginEligible('checklist', 'nao_conforme', 'Bateria')).toBe(true);
    expect(racOriginEligible('checklist', 'conforme', 'Pneus')).toBe(false);
    expect(racOriginEligible('checklist', 'atencao', 'Limpeza Geral')).toBe(false);
  });
  it('POPs somente máquinas serviçadas', () => {
    expect(racOriginEligible('pop', 'pop', 'Análise de óleo', true)).toBe(true);
    expect(racOriginEligible('pop', 'pop', 'Análise de óleo', false)).toBe(false);
  });
  it('não trabalhada continua aguardando e não conta revisita', () => {
    const [a] = applyVisit([o('1')], [{ opportunityId: '1', outcome: 'nao_trabalhada' }]);
    expect(a.stage).toBe('nova'); expect(a.revisited).toBe(false);
  });
  it('uma visita aplica resultados diferentes a cada oportunidade', () => {
    const r = applyVisit([o('1'), o('2'), o('3'), o('4')], [
      { opportunityId: '1', outcome: 'realizada', businessId: 'b1' },
      { opportunityId: '2', outcome: 'negociacao', businessId: 'b2' },
      { opportunityId: '3', outcome: 'perdida', lossReason: 'Preço', businessId: 'b3' },
      { opportunityId: '4', outcome: 'em_atendimento' },
    ]);
    expect(r.map((x) => x.stage)).toEqual(['realizada', 'em_negociacao', 'perdida', 'em_atendimento']);
  });
  it('venda perdida exige motivo', () => {
    expect(() => applyVisit([o('1')], [{ opportunityId: '1', outcome: 'perdida' }])).toThrow();
  });
  it('venda parcial mantém a necessidade aberta', () => {
    const [a] = applyVisit([o('1')], [{ opportunityId: '1', outcome: 'realizada', partial: true }]);
    expect(a.stage).toBe('em_negociacao');
  });
  it('valor de um negócio que atende várias oportunidades conta uma vez', () => {
    const biz: RacBusiness[] = [{ id: 'b1', clientCode: 'C1', title: 't', status: 'venda_total', offered: 1000, sold: 1000, lost: 0, visitId: 'v' }];
    const i = computeIndicators([o('1', { businessId: 'b1', stage: 'realizada' }), o('2', { businessId: 'b1', stage: 'realizada' })], biz);
    expect(i.soldValue).toBe(1000);
  });
  it('máquina com POP e checklist conta uma vez na revisita', () => {
    const i = computeIndicators([o('1', { origin: 'pop', revisited: true }), o('2')], []);
    expect(i.machinesTotal).toBe(1); expect(i.machinesRevisited).toBe(1);
  });
});

import { canAccessRacPipeline } from './racPipeline';
describe('acesso ao menu Oportunidades RAC', () => {
  it('libera RAC, CPA, CSA, supervisor, gerente e admin', () => {
    for (const r of ['rac', 'cpa', 'csa', 'supervisor', 'manager', 'admin']) expect(canAccessRacPipeline([r])).toBe(true);
  });
  it('bloqueia consultores e quem não tem cargo', () => {
    expect(canAccessRacPipeline(['consultant'])).toBe(false);
    expect(canAccessRacPipeline(['sales_consultant', 'technical_consultant'])).toBe(false);
    expect(canAccessRacPipeline([])).toBe(false);
  });
});
