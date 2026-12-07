import { describe, it, expect } from 'vitest';
import { buildOverview, filiaisWithSimultaneous } from './vacationOverview';

const now = new Date(2026, 11, 7, 10);
const r = (id: string, start: string, end: string, extra: Partial<{ filial_id: string; status: string; employee_name: string }> = {}) => ({
  id, employee_name: extra.employee_name ?? id, filial_id: extra.filial_id ?? 'f1', start_date: start, end_date: end, status: extra.status ?? 'scheduled',
});

describe('buildOverview', () => {
  it('em férias agora: dias restantes incluem hoje e retorno é o dia seguinte ao fim', () => {
    const { onVacation, returns } = buildOverview([r('a', '2026-12-01', '2026-12-10')], now);
    expect(onVacation[0].daysLeft).toBe(4);
    expect(onVacation[0].returnDate.getDate()).toBe(11);
    expect(returns[0].daysUntil).toBe(4);
  });
  it('próximas férias contam dias até o início e ignoram canceladas', () => {
    const { upcoming } = buildOverview([r('b', '2026-12-12', '2026-12-20'), r('c', '2026-12-09', '2026-12-20', { status: 'cancelled' })], now);
    expect(upcoming.map((u) => u.v.id)).toEqual(['b']);
    expect(upcoming[0].daysUntil).toBe(5);
  });
});

describe('filiaisWithSimultaneous', () => {
  it('destaca filial só quando colaboradores diferentes coincidem', () => {
    const set = filiaisWithSimultaneous([
      r('a', '2026-12-01', '2026-12-10'), r('b', '2026-12-10', '2026-12-15'),
      r('c', '2026-12-01', '2026-12-05', { filial_id: 'f2', employee_name: 'X' }),
      r('d', '2026-12-04', '2026-12-08', { filial_id: 'f2', employee_name: 'X' }),
    ]);
    expect([...set]).toEqual(['f1']);
  });
});
