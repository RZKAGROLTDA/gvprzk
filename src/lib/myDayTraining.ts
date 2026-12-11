import { teamPendingTotal as corePendingTotal } from '../../supabase/functions/_shared/commercialReportCore.ts';
import { divisionalOfFilial, type CrmDivisional } from '@/lib/crmDivisional';
import { sellerFunctionOf, SELLER_FUNCTION_LABELS, type SellerFunction } from '@/lib/crmSellerFunction';
import type { MyDayTeamRow } from '@/lib/myDay';

export type TrainingPaceStatus = 'sem_meta' | 'concluida' | 'meta_vencida' | 'adiantado' | 'no_ritmo' | 'abaixo';

export interface MyDayPendingTraining {
  id: string;
  training_id: string | null;
  name: string;
  training_date: string | null;
  training_time: string | null;
  schedule_status: 'nao_agendado' | 'agendado' | 'atrasado';
  hours: number;
}

export interface MyDayTrainingProgress {
  total_hours: number;
  realized_hours: number;
  pending_hours: number;
  scheduled_pending_hours: number;
  execution_percent: number;
  expected_percent: number;
  suggested_weekly_hours: number;
  pending_count: number;
  scheduled_count: number;
  unscheduled_count: number;
  overdue_count: number;
  status: TrainingPaceStatus;
  below_expected: boolean;
  deadline: string | null;
  pending_trainings: MyDayPendingTraining[];
}

export interface MyDayTeamViewFilters {
  divisionals: CrmDivisional[] | null;
  filialIds: string[] | null;
  functions: SellerFunction[] | null;
  userId: string | null;
  search: string;
}

export type MyDayTeamSort = 'pendencias' | 'nome' | 'filial' | 'treinamentos' | 'desempenho_asc' | 'desempenho_desc';

export const emptyTrainingProgress = (): MyDayTrainingProgress => ({
  total_hours: 0,
  realized_hours: 0,
  pending_hours: 0,
  scheduled_pending_hours: 0,
  execution_percent: 0,
  expected_percent: 0,
  suggested_weekly_hours: 0,
  pending_count: 0,
  scheduled_count: 0,
  unscheduled_count: 0,
  overdue_count: 0,
  status: 'sem_meta',
  below_expected: false,
  deadline: null,
  pending_trainings: [],
});

export const trainingProgressOf = (row: Partial<MyDayTeamRow>): MyDayTrainingProgress => ({
  ...emptyTrainingProgress(),
  ...row.training_progress,
  pending_trainings: row.training_progress?.pending_trainings ?? [],
});

export const TRAINING_STATUS_LABELS: Record<TrainingPaceStatus, string> = {
  sem_meta: 'Meta ainda não definida',
  concluida: 'Meta concluída',
  meta_vencida: 'Meta vencida',
  adiantado: 'Acima do ritmo esperado',
  no_ritmo: 'No ritmo esperado',
  abaixo: 'Abaixo do ritmo esperado',
};

const selected = <T extends string>(values: T[] | null, value: T): boolean =>
  values === null || values.includes(value);

export const teamPendingTotal = (row: MyDayTeamRow): number => corePendingTotal(row);

/** Filiais escolhidas na tela, sempre limitadas às opções autorizadas. [] significa nenhum resultado. */
export function myDaySelectedFiliais(filiais: { id: string; nome: string }[], filters: MyDayTeamViewFilters): string[] {
  return [...new Set(filiais.filter((filial) =>
    (filters.divisionals === null || filters.divisionals.includes(divisionalOfFilial(filial.nome) as CrmDivisional)) &&
    (filters.filialIds === null || filters.filialIds.includes(filial.id)),
  ).map((filial) => filial.id))].sort();
}

/** O banco já aplicou filiais e vínculos adicionais; não excluir novamente pela filial principal. */
export function filterScopedMyDayTeamRows(rows: MyDayTeamRow[], filters: MyDayTeamViewFilters): MyDayTeamRow[] {
  return filterMyDayTeamRows(rows, { ...filters, divisionals: null, filialIds: null });
}

export function filterMyDayTeamRows(rows: MyDayTeamRow[], filters: MyDayTeamViewFilters): MyDayTeamRow[] {
  const term = filters.search.trim().toLocaleLowerCase('pt-BR');
  return rows.filter((row) => {
    const divisional = divisionalOfFilial(row.filial_nome);
    const sellerFunction = sellerFunctionOf(row.operational_role ?? row.role, row.filial_nome);
    return (
      (filters.divisionals === null || (divisional !== null && selected(filters.divisionals, divisional))) &&
      (filters.filialIds === null || (!!row.filial_id && selected(filters.filialIds, row.filial_id))) &&
      selected(filters.functions, sellerFunction) &&
      (!filters.userId || row.user_id === filters.userId) &&
      (!term || row.name.toLocaleLowerCase('pt-BR').includes(term))
    );
  });
}

export const myDayMemberFunctionLabel = (row: MyDayTeamRow): string =>
  SELLER_FUNCTION_LABELS[sellerFunctionOf(row.operational_role ?? row.role, row.filial_nome)];

export function sortMyDayTeamRows(rows: MyDayTeamRow[], sort: MyDayTeamSort): MyDayTeamRow[] {
  return [...rows].sort((a, b) => {
    if (sort === 'nome') return a.name.localeCompare(b.name, 'pt-BR');
    if (sort === 'filial') {
      return (a.filial_nome ?? '').localeCompare(b.filial_nome ?? '', 'pt-BR') || a.name.localeCompare(b.name, 'pt-BR');
    }
    if (sort === 'treinamentos') {
      const trainingA = trainingProgressOf(a);
      const trainingB = trainingProgressOf(b);
      return Number(trainingB.below_expected) - Number(trainingA.below_expected) ||
        trainingA.execution_percent - trainingB.execution_percent ||
        a.name.localeCompare(b.name, 'pt-BR');
    }
    return teamPendingTotal(b) - teamPendingTotal(a) || a.name.localeCompare(b.name, 'pt-BR');
  });
}

const sum = (rows: MyDayTeamRow[], read: (row: MyDayTeamRow) => number | null | undefined): number =>
  rows.reduce((total, row) => total + Number(read(row) ?? 0), 0);

export function summarizeMyDayTeam(rows: MyDayTeamRow[]) {
  const annualGoal = sum(rows, (row) => trainingProgressOf(row).total_hours);
  const realizedHours = sum(rows, (row) => trainingProgressOf(row).realized_hours);
  return {
    colaboradores: rows.length,
    comPendencias: rows.filter((row) => teamPendingTotal(row) > 0).length,
    totalPendencias: sum(rows, teamPendingTotal),
    visitasHoje: sum(rows, (row) => row.visitas_hoje),
    visitasMetaSemana: sum(rows, (row) => row.visitas_meta_semana_total),
    visitasPendentesSemana: sum(rows, (row) => row.visitas_pendencia_semana),
    visitasAtrasadas: sum(rows, (row) => row.visitas_atrasadas),
    ligacoesHoje: sum(rows, (row) => row.ligacoes_hoje),
    ligacoesMetaDiaria: sum(rows, (row) => row.ligacoes_meta_hoje),
    ligacoesPendentesSemana: sum(rows, (row) => row.ligacoes_pendencia_semana),
    ligacoesAbaixoMeta: rows.filter((row) => Number(row.ligacoes_pendencia_semana ?? 0) > 0).length,
    retornosAtrasados: sum(rows, (row) => row.retornos_atrasados),
    retornosHoje: sum(rows, (row) => row.retornos_hoje),
    acoesAtrasadas: sum(rows, (row) => row.acoes_atrasadas),
    acoesHoje: sum(rows, (row) => row.acoes_hoje),
    treinamentosPendentes: sum(rows, (row) => trainingProgressOf(row).pending_count),
    treinamentosAgendados: sum(rows, (row) => trainingProgressOf(row).scheduled_count),
    treinamentosNaoAgendados: sum(rows, (row) => trainingProgressOf(row).unscheduled_count),
    treinamentosAtrasados: sum(rows, (row) => trainingProgressOf(row).overdue_count),
    horasPendentes: sum(rows, (row) => trainingProgressOf(row).pending_hours),
    horasRealizadas: realizedHours,
    treinamentosAbaixo: rows.filter((row) => trainingProgressOf(row).below_expected).length,
    execucaoAnual: annualGoal > 0 ? Math.min(100, (realizedHours / annualGoal) * 100) : 0,
  };
}

/** Situação consolidada da equipe a partir das situações individuais já calculadas no servidor. */
export function teamTrainingStatus(rows: MyDayTeamRow[]): TrainingPaceStatus {
  const withGoal = rows.map(trainingProgressOf).filter((progress) => progress.total_hours > 0);
  if (withGoal.length === 0) return 'sem_meta';
  if (withGoal.every((progress) => progress.status === 'concluida')) return 'concluida';
  if (withGoal.some((progress) => progress.status === 'meta_vencida')) return 'meta_vencida';
  if (withGoal.some((progress) => progress.below_expected)) return 'abaixo';
  return 'no_ritmo';
}

export type MyDayTeamMetrics = ReturnType<typeof summarizeMyDayTeam>;
