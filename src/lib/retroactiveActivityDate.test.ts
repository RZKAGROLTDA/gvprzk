import { describe, it, expect } from 'vitest';
import { earliestRetroactiveDate, isAllowedRealizationDate } from './retroactiveActivityDate';

describe('data retroativa (3 dias úteis)', () => {
  const thu = new Date(2026, 11, 17); // quinta
  const mon = new Date(2026, 11, 14); // segunda
  it('quinta permite até segunda', () => expect(earliestRetroactiveDate(thu)).toBe('2026-12-14'));
  it('segunda pula o fim de semana até quarta anterior', () => expect(earliestRetroactiveDate(mon)).toBe('2026-12-09'));
  it('aceita hoje e o limite', () => {
    expect(isAllowedRealizationDate('2026-12-14', mon)).toBe(true);
    expect(isAllowedRealizationDate('2026-12-09', mon)).toBe(true);
  });
  it('recusa antes do limite e datas futuras', () => {
    expect(isAllowedRealizationDate('2026-12-08', mon)).toBe(false);
    expect(isAllowedRealizationDate('2026-12-15', mon)).toBe(false);
  });
});
