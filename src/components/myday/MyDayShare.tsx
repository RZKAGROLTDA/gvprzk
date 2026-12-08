import React from 'react';
import { ShareSummaryDialog } from '@/components/myday/ShareSummaryDialog';
import { useCommercialReportResults, type ReportResultsScope } from '@/hooks/useCommercialReportResults';
import { useMyDayTrainingProgress } from '@/hooks/useMyDay';
import { useProfile } from '@/hooks/useProfile';
import { buildIndividualReport, buildTeamReport, trainingFromProgress, withTotal } from '@/lib/commercialReport';
import { COMMERCIAL_PERIOD_LABELS, type CommercialPeriod, type CommercialRow, type CommercialWindow } from '@/lib/myDayPerformance';
import type { MyDaySummary, MyDayTeamRow } from '@/lib/myDay';
import type { MyDayTeamViewFilters } from '@/lib/myDayTraining';
import { formatDateDisplay } from '@/lib/utils';

const periodText = (period: CommercialPeriod, w?: CommercialWindow) =>
  `${COMMERCIAL_PERIOD_LABELS[period]}${w ? ` (${formatDateDisplay(w.start)} a ${formatDateDisplay(w.end)})` : ''}`;

export function MyDayShareMe({ data, period }: { data: (MyDaySummary & { commercial_rows?: CommercialRow[]; commercial_window?: CommercialWindow }) | undefined; period: CommercialPeriod }) {
  const [requested, setRequested] = React.useState(false);
  const { profile } = useProfile() as { profile?: { name?: string; filial_nome?: string | null } | null };
  const training = useMyDayTrainingProgress(null, null, true);
  const w = data?.commercial_window;
  const scope: ReportResultsScope | null = w && data?.user?.user_id ? { start: w.start, end: w.end, userIds: [data.user.user_id], filialIds: null } : null;
  const results = useCommercialReportResults(scope, requested && !!scope);
  const report = React.useMemo(() => data ? buildIndividualReport({
    title: profile?.name || 'Meu resumo', subtitle: profile?.filial_nome ? `Filial ${profile.filial_nome}` : 'Resumo individual',
    period: periodText(period, w), results: results.data ?? null, commercial: data.commercial_rows?.[0],
    pending: withTotal({
      visits: Number(data.goals?.visitas?.pendencia_semana ?? 0), calls: Number(data.goals?.ligacoes?.pendencia_semana ?? 0),
      returns: Number(data.returns?.overdue_count ?? 0), actions: Number(data.open_tasks?.overdue_count ?? 0),
    }),
    training: trainingFromProgress(training.data),
  }) : null, [data, profile, period, w, results.data, training.data]);
  return <ShareSummaryDialog report={report} resultsLoading={requested && (results.isLoading || training.isLoading)} resultsError={results.isError || training.isError} onPreviewChange={setRequested} />;
}

export function MyDayShareTeam({ rows, allRows, commercialRows, window: w, period, filters, filiais }: {
  rows: MyDayTeamRow[]; allRows: MyDayTeamRow[]; commercialRows: CommercialRow[] | undefined; window?: CommercialWindow;
  period: CommercialPeriod; filters: MyDayTeamViewFilters; filiais: { id: string; nome: string }[];
}) {
  const [requested, setRequested] = React.useState(false);
  const single = rows.length === 1 && !!filters.userId ? rows[0] : null;
  const onlyFiliais = !filters.userId && !filters.search.trim() && !filters.functions?.length && !filters.divisionals?.length && !!filters.filialIds?.length;
  const unfiltered = rows.length === allRows.length && !filters.userId && !filters.search.trim() && !filters.functions?.length && !filters.divisionals?.length && !filters.filialIds?.length;
  const scope: ReportResultsScope | null = !w || rows.length === 0 ? null : {
    start: w.start, end: w.end,
    userIds: single ? [single.user_id] : onlyFiliais ? null : [...new Set(rows.map((r) => r.user_id))],
    filialIds: onlyFiliais ? filters.filialIds : null,
  };
  const results = useCommercialReportResults(scope, requested && !!scope);
  const report = React.useMemo(() => {
    if (rows.length === 0) return null;
    const names = filters.filialIds?.length ? filiais.filter((f) => filters.filialIds?.includes(f.id)).map((f) => f.nome) : [];
    const title = single ? single.name : names.length === 1 ? `Filial ${names[0]}` : names.length > 1 ? `${names.length} filiais` : 'Equipe';
    const subtitle = single ? (single.filial_nome ? `Filial ${single.filial_nome}` : 'Colaborador')
      : [names.length > 1 ? names.join(', ') : '', `${new Set(rows.map((r) => r.user_id)).size} colaboradores`].filter(Boolean).join(' · ');
    const base = buildTeamReport({ title, subtitle, period: periodText(period, w), results: results.data ?? null, rows, commercialRows: commercialRows ?? [] });
    return single ? { ...base, members: null } : base;
  }, [rows, filters, filiais, single, period, w, results.data, commercialRows]);
  return <ShareSummaryDialog report={report} resultsLoading={requested && results.isLoading} resultsError={results.isError} onPreviewChange={setRequested} />;
}
