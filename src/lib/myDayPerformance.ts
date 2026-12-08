// Desempenho comercial: núcleo único compartilhado com o backend.
export {
  commercialPercent, commercialPerformance, teamCommercialPerformance, selectCommercialPeriod, filteredCommercialRows,
  performanceBand, formatCommercialPercent, COMMERCIAL_PERIOD_LABELS,
} from '../../supabase/functions/_shared/commercialReportCore.ts';
export type {
  CommercialPeriod, CommercialActivity, CommercialRow, CommercialWindow, CommercialSlice, CommercialData, CommercialPerformance, PerformanceBand,
} from '../../supabase/functions/_shared/commercialReportCore.ts';
