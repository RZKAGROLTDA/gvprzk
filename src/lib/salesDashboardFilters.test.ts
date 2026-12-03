import { describe, expect, it } from 'vitest';
import { matchesBranch, matchesResponsible, selectedValues } from './salesDashboardFilters';

describe('filtros combinados da Análise Gerencial', () => {
  it('GO aceita suas filiais e não apresenta MT ou PA', () => {
    const go = ['Mineiros', 'Alto Taquari', 'Caiaponia', 'Planalto Verde', 'Barra do Garças'];
    expect(matchesBranch('Mineiros', go)).toBe(true);
    expect(matchesBranch(' barra do garças ', go)).toBe(true);
    expect(matchesBranch('Querência', go)).toBe(false);
    expect(matchesBranch('Marabá', go)).toBe(false);
  });

  it('combina várias filiais sem duplicar nem aceitar outra filial', () => {
    const selected = ['Mineiros', 'Barra do Garças'];
    expect(matchesBranch('Mineiros', selected)).toBe(true);
    expect(matchesBranch('Barra do Garças', selected)).toBe(true);
    expect(matchesBranch('Canarana', selected)).toBe(false);
  });

  it('seleção vazia não retorna informações gerais', () => {
    expect(selectedValues([])).toEqual([]);
    expect(matchesBranch('Mineiros', [])).toBe(false);
    expect(matchesResponsible('254d5706-c163-43c5-9490-12fb42eb71b4', [])).toBe(false);
  });

  it('filtra o vendedor por UUID e não por nome', () => {
    const gabriel = '254d5706-c163-43c5-9490-12fb42eb71b4';
    const guilherme = 'f646af56-a691-42af-98e3-7568f530d93a';
    expect(matchesResponsible(gabriel, [gabriel])).toBe(true);
    expect(matchesResponsible(guilherme, [gabriel])).toBe(false);
    expect(matchesResponsible(gabriel, [gabriel, guilherme])).toBe(true);
  });
});
