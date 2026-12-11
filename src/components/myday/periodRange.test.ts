import { describe, it, expect } from 'vitest';
import { validateCustomRange } from './CommercialPerformance';
describe('período personalizado', () => {
  const today = '2026-12-11';
  it('exige as duas datas', () => expect(validateCustomRange('', today, today)).not.toBeNull());
  it('bloqueia início depois do fim', () => expect(validateCustomRange('2026-12-10', '2026-12-01', today)).not.toBeNull());
  it('bloqueia datas futuras', () => expect(validateCustomRange('2026-12-01', '2026-12-12', today)).not.toBeNull());
  it('bloqueia mais de 1 ano', () => expect(validateCustomRange('2025-12-01', '2026-12-11', today)).not.toBeNull());
  it('aceita intervalo válido', () => expect(validateCustomRange('2026-12-01', '2026-12-11', today)).toBeNull());
});
