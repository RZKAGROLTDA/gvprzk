/** Shared commercial-only calculation, also usable by future summaries. */
export type CommercialPeriod = 'current_week' | 'previous_week' | 'current_month';
export interface CommercialActivity { realized: number; goal: number | null }
export interface CommercialRow {
  user_id: string;
  visits: CommercialActivity;
  calls: CommercialActivity;
}
export interface CommercialWindow { start: string; end: string; elapsed_weekdays: number }
export interface CommercialData { commercial_rows?: CommercialRow[]; commercial_window?: CommercialWindow }
export interface CommercialPerformance { visits: number | null; calls: number | null; overall: number | null }

export const commercialPercent = ({ realized, goal }: CommercialActivity): number | null =>
  goal === null || !Number.isFinite(goal) || goal <= 0 ? null :
    Math.min(100, Math.max(0, (Number.isFinite(realized) ? realized : 0) / goal * 100));

export function commercialPerformance(row: CommercialRow): CommercialPerformance {
  const visits = commercialPercent(row.visits);
  const calls = commercialPercent(row.calls);
  const applicable = [visits, calls].filter((value): value is number => value !== null);
  return { visits, calls, overall: applicable.length ? applicable.reduce((sum, value) => sum + value, 0) / applicable.length : null };
}

export function teamCommercialPerformance(rows: CommercialRow[]): number | null {
  const unique = [...new Map(rows.map((row) => [row.user_id, row])).values()];
  const applicable = unique.map((row) => commercialPerformance(row).overall).filter((value): value is number => value !== null);
  return applicable.length ? applicable.reduce((sum, value) => sum + value, 0) / applicable.length : null;
}

export type PerformanceBand = 'low' | 'attention' | 'moderate' | 'high';
export const performanceBand = (percent: number): PerformanceBand =>
  percent < 50 ? 'low' : percent < 70 ? 'attention' : percent < 90 ? 'moderate' : 'high';
export const formatCommercialPercent = (percent: number | null): string =>
  percent === null ? 'Não se aplica' : `${percent.toLocaleString('pt-BR', { maximumFractionDigits: 1 })}%`;

export const COMMERCIAL_PERIOD_LABELS: Record<CommercialPeriod, string> = {
  current_week: 'Semana atual', previous_week: 'Semana anterior', current_month: 'Mês atual',
};