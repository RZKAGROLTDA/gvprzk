import { describe, expect, it } from 'vitest';
import type { MyDayTeamRow } from '@/lib/myDay';
import { filteredCommercialRows, teamCommercialPerformance, type CommercialRow } from './myDayPerformance';
import {
  filterMyDayTeamRows,
  filterScopedMyDayTeamRows,
  myDaySelectedFiliais,
  sortMyDayTeamRows,
  summarizeMyDayTeam,
  teamPendingTotal,
  teamTrainingStatus,
  type MyDayTrainingProgress,
} from '@/lib/myDayTraining';

const progress = (patch: Partial<MyDayTrainingProgress> = {}): MyDayTrainingProgress => ({
  total_hours: 100,
  realized_hours: 20,
  pending_hours: 80,
  scheduled_pending_hours: 8,
  execution_percent: 20,
  expected_percent: 50,
  suggested_weekly_hours: 10,
  pending_count: 2,
  scheduled_count: 1,
  unscheduled_count: 1,
  overdue_count: 0,
  status: 'abaixo',
  below_expected: true,
  deadline: '2026-12-31',
  pending_trainings: [],
  ...patch,
});

const row = (patch: Partial<MyDayTeamRow>): MyDayTeamRow => ({
  user_id: 'u1', name: 'Ana', role: 'sales_consultant', filial_id: 'f1', filial_nome: 'Mineiros',
  visitas_realizado: 1, visitas_meta: 2, ligacoes_realizado: 3, ligacoes_meta: 4,
  visitas_hoje: 1, visitas_meta_hoje: null, ligacoes_hoje: 3, ligacoes_meta_hoje: 4,
  visitas_semana: 1, visitas_meta_semana: 2, ligacoes_semana: 3, ligacoes_meta_semana: 4,
  visitas_meta_semana_total: 10, visitas_pendencia_semana: 1, ligacoes_pendencia_semana: 1,
  visitas_atrasadas: 2, retornos_atrasados: 3, retornos_hoje: 1,
  treinamentos_pendentes: 2, acoes_atrasadas: 4, acoes_hoje: 2,
  total_pendencias: 11, meta_atingida: false, training_progress: progress(),
  ...patch,
});

describe('Meu Dia — filtros comerciais da equipe', () => {
  const filiais = [{ id: 'mineiros', nome: 'Mineiros' }, { id: 'querencia', nome: 'Querência' }];
  const empty = { divisionals: null, filialIds: null, functions: null, userId: null, search: '' };
  it('seleciona somente Mineiros, somente Querência ou ambas, sem ampliar filiais autorizadas', () => {
    expect(myDaySelectedFiliais(filiais, { ...empty, filialIds: ['mineiros'] })).toEqual(['mineiros']);
    expect(myDaySelectedFiliais(filiais, { ...empty, filialIds: ['querencia'] })).toEqual(['querencia']);
    expect(myDaySelectedFiliais(filiais, empty)).toEqual(['mineiros', 'querencia']);
    expect(myDaySelectedFiliais(filiais, { ...empty, filialIds: ['outra'] })).toEqual([]);
  });
  it('combina divisional e filial sem transformar seleção incompatível em todas', () => {
    expect(myDaySelectedFiliais(filiais, { ...empty, divisionals: ['GO'], filialIds: ['querencia'] })).toEqual([]);
    expect(myDaySelectedFiliais(filiais, { ...empty, divisionals: ['GO'] })).toEqual(['mineiros']);
  });
  it('preserva membro já autorizado pelo banco por filial adicional e mantém função e colaborador combinados', () => {
    const members = [row({ user_id: 'a', filial_id: 'querencia', filial_nome: 'Querência', role: 'rac' }), row({ user_id: 'b', role: 'cpa' })];
    expect(filterScopedMyDayTeamRows(members, { ...empty, filialIds: ['mineiros'], functions: ['rac'], userId: 'a' }).map((r) => r.user_id)).toEqual(['a']);
  });
  const members = [row({ user_id: 'u1', role: 'rac', filial_nome: 'Mineiros', filial_id: 'f1' }), row({ user_id: 'u2', role: 'cpa', filial_nome: 'Vila Rica', filial_id: 'f2' })];
  const performance: CommercialRow[] = [{ user_id: 'u1', visits: { realized: 3, goal: 3 }, calls: { realized: 3, goal: 3 } }, { user_id: 'u2', visits: { realized: 0, goal: null }, calls: { realized: 0, goal: 5 } }];
  it.each([
    { divisionals: ['GO'] as const }, { filialIds: ['f1'] }, { functions: ['rac'] as const }, { userId: 'u1' },
    { divisionals: ['GO'] as const, filialIds: ['f1'], functions: ['rac'] as const, userId: 'u1' },
  ])('recalcula o desempenho exclusivamente sobre filtros %j', (patch) => {
    const filters = { divisionals: null, filialIds: null, functions: null, userId: null, search: '', ...patch };
    const selected = filterMyDayTeamRows(members, { ...filters, divisionals: filters.divisionals ? [...filters.divisionals] : null, functions: filters.functions ? [...filters.functions] : null });
    expect(teamCommercialPerformance(filteredCommercialRows(performance, selected))).toBe(100);
  });
  it('filtros combinados incompatíveis retornam vazio e nunca percentual global', () => {
    const selected = filterMyDayTeamRows(members, { divisionals: ['GO'], filialIds: ['f2'], functions: null, userId: null, search: '' });
    expect(selected).toEqual([]);
    expect(teamCommercialPerformance(filteredCommercialRows(performance, selected))).toBeNull();
  });
  it('classifica Televendas pela filial operacional, mesmo com cargo de consultor', () => {
    const rows = [row({ filial_nome: 'Tele Vendas' }), row({ user_id: 'u2', filial_nome: 'Mineiros' })];
    const result = filterMyDayTeamRows(rows, { divisionals: null, filialIds: null, functions: ['televendas'], userId: null, search: '' });
    expect(result.map((item) => item.user_id)).toEqual(['u1']);
  });

  it('combina divisional, filiais, funções, colaborador e nome sem ampliar a lista autorizada', () => {
    const rows = [
      row({ user_id: 'u1', name: 'Ana Paula', filial_id: 'f1', filial_nome: 'Mineiros' }),
      row({ user_id: 'u2', name: 'Bruno', filial_id: 'f2', filial_nome: 'Vila Rica' }),
    ];
    const result = filterMyDayTeamRows(rows, { divisionals: ['GO'], filialIds: ['f1'], functions: ['consultor'], userId: 'u1', search: 'paula' });
    expect(result.map((item) => item.user_id)).toEqual(['u1']);
  });
});

describe('Meu Dia — consolidação sem duplicidade', () => {
  it('soma metas semanais individuais sem converter a meta semanal de 3 visitas em meta diária', () => {
    const metrics = summarizeMyDayTeam([
      row({ user_id: 'rac', visitas_meta_semana_total: 15 }),
      row({ user_id: 'consultor', visitas_meta_semana_total: 3, visitas_meta_hoje: null }),
      row({ user_id: 'cpa', visitas_meta_semana_total: null, visitas_pendencia_semana: null }),
      row({ user_id: 'televendas', visitas_meta_semana_total: null, visitas_pendencia_semana: null }),
    ]);
    expect(metrics.visitasMetaSemana).toBe(18);
  });

  it('consolida ligações diárias de Televendas 20, CPA 5, RAC 3 e consultor 3', () => {
    const metrics = summarizeMyDayTeam([
      row({ user_id: 'televendas', ligacoes_meta_hoje: 20 }),
      row({ user_id: 'cpa', ligacoes_meta_hoje: 5 }),
      row({ user_id: 'rac', ligacoes_meta_hoje: 3 }),
      row({ user_id: 'consultor', ligacoes_meta_hoje: 3 }),
    ]);
    expect(metrics.ligacoesMetaDiaria).toBe(31);
  });

  it('não acrescenta penalização de meta de visitas não aplicável', () => {
    const base = row({ visitas_meta: null, visitas_nao_se_aplica: true, visitas_pendencia_semana: null });
    expect(teamPendingTotal(base)).toBe(10);
  });
  it('conta cada pendência uma única vez no total do colaborador', () => {
    expect(teamPendingTotal(row({}))).toBe(11);
  });

  it('calcula a execução anual da equipe pelas horas realizadas e metas dos colaboradores', () => {
    const metrics = summarizeMyDayTeam([
      row({}),
      row({ user_id: 'u2', training_progress: progress({ realized_hours: 60, execution_percent: 60, below_expected: false }) }),
    ]);
    expect(metrics.execucaoAnual).toBe(40);
    expect(metrics.horasRealizadas).toBe(80);
    expect(metrics.treinamentosAbaixo).toBe(1);
  });

  it('ordena por situação dos treinamentos sem repetir colaboradores', () => {
    const sorted = sortMyDayTeamRows([
      row({ user_id: 'u1', training_progress: progress({ execution_percent: 20 }) }),
      row({ user_id: 'u2', name: 'Bia', training_progress: progress({ execution_percent: 70, below_expected: false }) }),
    ], 'treinamentos');
    expect(sorted.map((item) => item.user_id)).toEqual(['u1', 'u2']);
    expect(new Set(sorted.map((item) => item.user_id)).size).toBe(2);
  });
});

describe('regras da nova estrutura de treinamentos', () => {
  it('só treinamentos atrasados compõem as pendências operacionais', () => {
    const base = row({ user_id: 'p', training_progress: progress({ pending_count: 9, overdue_count: 1 }) });
    const semAtraso = row({ user_id: 'q', training_progress: progress({ pending_count: 9, overdue_count: 0 }) });
    expect(teamPendingTotal(base) - teamPendingTotal(semAtraso)).toBe(1);
  });

  it('equipe sem meta atribuída mostra Meta ainda não definida', () => {
    expect(teamTrainingStatus([row({ user_id: 'a', training_progress: progress({ total_hours: 0, status: 'sem_meta', below_expected: false }) })])).toBe('sem_meta');
  });

  it('meta vencida prevalece na equipe após o encerramento do ciclo', () => {
    expect(teamTrainingStatus([
      row({ user_id: 'a', training_progress: progress({ status: 'meta_vencida', below_expected: false }) }),
      row({ user_id: 'b', training_progress: progress({ status: 'concluida', below_expected: false }) }),
    ])).toBe('meta_vencida');
  });
});
