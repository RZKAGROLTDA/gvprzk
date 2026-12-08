import React from 'react';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Skeleton } from '@/components/ui/skeleton';
import { GraduationCap } from 'lucide-react';
import { useAuth } from '@/hooks/useAuth';
import { useMyDayTeamSummary, useMyDayTrainingProgress } from '@/hooks/useMyDay';
import { emptyTrainingProgress, summarizeMyDayTeam } from '@/lib/myDayTraining';
import { TrainingProgressContent } from '@/components/myday/TrainingProgressContent';

export const TrainingCrmProgress: React.FC<{ employeeId: string | null; filialId: string | null; canSelectEmployee: boolean }> = ({ employeeId, filialId, canSelectEmployee }) => {
  const { user } = useAuth();
  const individualId = employeeId ?? (!canSelectEmployee ? user?.id ?? null : null);
  const individual = useMyDayTrainingProgress(individualId, filialId, !!individualId);
  const team = useMyDayTeamSummary({ filialId: null, role: null, userId: null }, !individualId && canSelectEmployee);
  const teamRows = React.useMemo(() => (team.data?.rows ?? []).filter((row) => !filialId || row.filial_id === filialId), [team.data?.rows, filialId]);
  const loading = individualId ? individual.isLoading : team.isLoading;
  const failed = individualId ? individual.isError : team.isError;
  const teamProgress = React.useMemo(() => {
    const metrics = summarizeMyDayTeam(teamRows);
    const reference = teamRows.find((row) => Number(row.training_progress?.total_hours ?? 0) > 0) ?? teamRows[0];
    return { ...emptyTrainingProgress(),
      total_hours: teamRows.reduce((sum, row) => sum + Number(row.training_progress?.total_hours ?? 0), 0),
      realized_hours: metrics.horasRealizadas, pending_hours: metrics.horasPendentes,
      execution_percent: metrics.execucaoAnual,
      expected_percent: reference?.training_progress?.expected_percent ?? 0,
      suggested_weekly_hours: teamRows.reduce((sum, row) => sum + Number(row.training_progress?.suggested_weekly_hours ?? 0), 0),
      deadline: reference?.training_progress?.deadline ?? null,
      pending_count: metrics.treinamentosPendentes, scheduled_count: metrics.treinamentosAgendados,
      unscheduled_count: metrics.treinamentosNaoAgendados, overdue_count: metrics.treinamentosAtrasados,
      below_expected: metrics.treinamentosAbaixo > 0,
      status: metrics.treinamentosAbaixo > 0 ? 'abaixo' as const : teamRows.length ? 'no_ritmo' as const : 'sem_meta' as const,
    };
  }, [teamRows]);
  return <Card><CardHeader className="pb-2"><CardTitle className="flex items-center gap-2 text-base"><GraduationCap className="h-4 w-4 text-primary" /> Evolução da meta de treinamentos {individualId ? 'individual' : 'da equipe'}</CardTitle><p className="text-xs text-muted-foreground">Os mesmos cálculos alimentam o Meu Dia.</p></CardHeader><CardContent>{loading ? <Skeleton className="h-44 w-full" /> : failed ? <p className="text-sm text-destructive">Não foi possível carregar a evolução.</p> : <TrainingProgressContent progress={individualId ? individual.data ?? emptyTrainingProgress() : teamProgress} showList={false} />}</CardContent></Card>;
};
