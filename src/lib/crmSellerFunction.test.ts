import { describe, it, expect } from 'vitest';
import { sellerFunctionOf } from './crmSellerFunction';

describe('sellerFunctionOf', () => {
  it('filial Tele Vendas vira Televendas, mesmo com cargo Gerente', () => {
    expect(sellerFunctionOf('manager', 'TELE VENDAS')).toBe('televendas');
    expect(sellerFunctionOf('sales_consultant', 'Televendas')).toBe('televendas');
  });
  it('usa a função operacional do cadastro', () => {
    expect(sellerFunctionOf('sales_consultant', 'Canarana')).toBe('consultor');
    expect(sellerFunctionOf('consultant', 'Canarana')).toBe('consultor');
    expect(sellerFunctionOf('rac', 'Mineiros')).toBe('rac');
    expect(sellerFunctionOf('csa', 'Mineiros')).toBe('csa');
    expect(sellerFunctionOf(null, null)).toBe('outra');
  });
});

describe('função operacional já classificada pelo servidor', () => {
  it('mantém Televendas por vínculo adicional mesmo com filial principal diferente', () => {
    expect(sellerFunctionOf('televendas', 'Mineiros')).toBe('televendas');
  });
});
