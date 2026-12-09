import { describe, expect, it } from 'vitest';
import { filterRacOpportunities, racDivisionals, racFiliaisForDivisionals, racResponsibles, EMPTY_RAC_FILTERS, type RacOpportunity, type RacFilialScope } from './racPipeline';

const scope: RacFilialScope[] = [
  { filial_id: 'a', filial_nome: 'Canarana', divisional: 'MT' },
  { filial_id: 'b', filial_nome: 'Água Boa', divisional: 'MT' },
  { filial_id: 'c', filial_nome: 'Goiânia', divisional: 'GO' },
  { filial_id: 't', filial_nome: 'Tele Vendas', divisional: null },
  { filial_id: 't', filial_nome: 'Tele Vendas', divisional: null },
];
const o = (id: string, filial: string, rac: string, extra: Partial<RacOpportunity> = {}): RacOpportunity => ({ id, clientCode: id, clientName: 'Cliente ' + id, filial, machine: 'M', serial: id,
  origin: 'pop', need: 'n', family: 'f', technical: 'pop', stage: 'nova', businessId: null, revisited: false, racName: rac, ...extra });
const opps = [o('1', 'Canarana', 'Ana'), o('2', 'Água Boa', 'Bia', { origin: 'checklist', revisited: true }), o('3', 'Goiânia', 'Caio'), o('4', 'Tele Vendas', 'Dani'), o('5', 'Sinop', 'Eva')];
const ids = (f = {}) => filterRacOpportunities(opps, scope, { ...EMPTY_RAC_FILTERS, ...f }).map(x => x.id);

describe('Filtros de Oportunidades RAC', () => {
  it('sem seleção mostra todas as filiais autorizadas, incluindo Tele Vendas, e nunca filial fora do escopo', () => expect(ids()).toEqual(['1', '2', '3', '4']));
  it('Tele Vendas aparece como Sem divisional e sem filiais duplicadas', () => {
    expect(racDivisionals(scope)).toEqual(['GO', 'MT', 'Sem divisional']);
    expect(racFiliaisForDivisionals(scope, ['Sem divisional']).map(f => f.filial_id)).toEqual(['t']);
  });
  it('divisional limita às suas filiais e combina com várias filiais', () => {
    expect(ids({ divisionals: ['MT'] })).toEqual(['1', '2']);
    expect(ids({ divisionals: ['MT'], filialIds: ['b'] })).toEqual(['2']);
    expect(ids({ divisionals: ['GO'], filialIds: ['a'] })).toEqual([]);
    expect(ids({ filialIds: ['a', 'c'] })).toEqual(['1', '3']);
  });
  it('seleção sem filial válida retorna zero registros', () => expect(ids({ filialIds: ['none'] })).toEqual([]));
  it('lista de RACs segue as filiais selecionadas', () => expect(racResponsibles(opps, scope, { ...EMPTY_RAC_FILTERS, filialIds: ['a', 'b'] })).toEqual(['Ana', 'Bia']));
  it('aplica RAC, origem e revisita', () => {
    expect(ids({ rac: 'Caio' })).toEqual(['3']);
    expect(ids({ origin: 'checklist' })).toEqual(['2']);
    expect(ids({ revisit: 'pendente' })).toEqual(['1', '3', '4']);
  });
});
