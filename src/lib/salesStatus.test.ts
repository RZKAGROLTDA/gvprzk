import { describe, it, expect } from 'vitest';
import { salesStatusFields, opportunitySalesType } from './salesStatus';

const pick = (prev: any, c: any) => ({ ...prev, ...salesStatusFields(c) });

describe('status comercial: último escolhido prevalece', () => {
  it('Venda Total → Prospect não deixa tipo "ganho"', () => {
    const t = pick(pick({}, 'ganho'), 'prospect');
    expect(t.salesConfirmed).toBeUndefined();
    expect(t.salesType).toBeUndefined();
  });
  it('Venda Total → Venda Perdida fica perdida, sem valor parcial', () => {
    const t = pick(pick({ partialSalesValue: 50 }, 'parcial'), 'perdido');
    expect(t.salesConfirmed).toBe(false);
    expect(t.salesType).toBe('perdido');
    expect(t.partialSalesValue).toBe(0);
  });
  it('Venda Perdida → Venda Total limpa o motivo da perda', () => {
    const t = pick({ ...salesStatusFields('perdido'), prospectNotes: 'Preço' }, 'ganho');
    expect(t.salesConfirmed).toBe(true);
    expect(t.salesType).toBe('ganho');
    expect(t.prospectNotes).toBe('');
  });
  it('Prospect → Venda Parcial', () => {
    const t = pick(pick({}, 'prospect'), 'parcial');
    expect([t.salesConfirmed, t.salesType]).toEqual([true, 'parcial']);
  });
});

describe('status da oportunidade', () => {
  it('prospect não vira Venda Total', () => expect(opportunitySalesType(undefined, 'ganho')).toBe('prospect'));
  it('confirmada sem tipo é Venda Total', () => expect(opportunitySalesType(true, undefined)).toBe('ganho'));
  it('parcial', () => expect(opportunitySalesType(true, 'parcial')).toBe('parcial'));
  it('perdida', () => expect(opportunitySalesType(false, 'ganho')).toBe('perdido'));
});
