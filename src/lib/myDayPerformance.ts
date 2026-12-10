// Desempenho comercial: núcleo único compartilhado com o backend.
import { commercialPercent, type CommercialRow } from '../../supabase/functions/_shared/commercialReportCore.ts';

export {
  commercialPercent, commercialPerformance, teamCommercialPerformance, selectCommercialPeriod, filteredCommercialRows,
  performanceBand, formatCommercialPercent, COMMERCIAL_PERIOD_LABELS,
} from '../../supabase/functions/_shared/commercialReportCore.ts';
export type {
  CommercialPeriod, CommercialActivity, CommercialRow, CommercialWindow, CommercialSlice, CommercialData, CommercialPerformance, PerformanceBand,
} from '../../supabase/functions/_shared/commercialReportCore.ts';

export function teamActivityPeriod(rows: CommercialRow[], activity: 'visits' | 'calls') {
  const unique = [...new Map(rows.map((row) => [row.user_id, row])).values()];
  const realized = unique.reduce((total, row) => total + Number(row[activity].realized || 0), 0);
  const goals = unique.map((row) => row[activity].goal).filter((goal): goal is number => goal !== null && Number.isFinite(goal));
  const goal = goals.length ? goals.reduce((total, value) => total + value, 0) : null;
  return {
    realized,
    goal,
    percent: commercialPercent({ realized, goal }),
    remaining: goal === null ? null : Math.max(Math.ceil(goal - realized), 0),
    below: unique.filter((row) => {
      const target = row[activity].goal;
      return target !== null && target > 0 && Number(row[activity].realized || 0) < target;
    }).length,
  };
}
