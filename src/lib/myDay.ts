/**
 * Meu Dia — tipos, normalização e navegação.
 *
 * Fonte de dados EXCLUSIVA: RPCs get_my_day_summary() e get_my_day_details().
 * Nunca consultar tasks / task_followups / trainings / visit_schedules aqui.
 * As chaves técnicas dos blocos (inclusive `open_tasks`) nunca aparecem na UI.
 */

import { formatDateDisplay } from '@/lib/utils';
import type { MyDayTrainingProgress } from '@/lib/myDayTraining';

export type MyDayBlock = 'visit_schedules' | 'returns' | 'trainings' | 'open_tasks';
export type MyDayBucket = 'overdue' | 'today' | 'upcoming';

/** Rótulos visuais oficiais dos blocos. */
export const BLOCK_LABELS: Record<MyDayBlock, string> = {
  visit_schedules: 'Visitas Programadas',
  returns: 'Retornos',
  trainings: 'Treinamentos',
  open_tasks: 'Próximas Ações',
};

export const BLOCK_ORDER: MyDayBlock[] = ['visit_schedules', 'returns', 'trainings', 'open_tasks'];

export const BUCKET_LABELS: Record<MyDayBucket, string> = {
  overdue: 'Atrasado',
  today: 'Hoje',
  upcoming: 'Próximos',
};

/** Mensagens de vazio por bloco/bucket (nunca tratar vazio como erro). */
export const emptyMessage = (block: MyDayBlock, bucket: MyDayBucket): string => {
  const label = BLOCK_LABELS[block].toLowerCase();
  if (bucket === 'today') return `Nenhum item de ${label} para hoje`;
  if (bucket === 'overdue') return `Nenhum item de ${label} atrasado`;
  return `Nenhum item de ${label} nos próximos dias`;
};

export interface MyDayGoal {
  nao_se_aplica?: boolean;
  meta: number | null;
  realizado: number;
  faltam: number | null;
  atingida: boolean | null;
  period_type: 'daily' | 'weekly' | null;
  weekdays_only: boolean | null;
  sem_meta_hoje: boolean;
  /** Realizado somente do dia corrente. */
  realizado_hoje?: number;
  /** Meta do dia (apenas para metas diárias; null quando a meta é semanal). */
  meta_hoje?: number | null;
  /** Realizado na janela semanal (truncada pelo mês corrente). */
  realizado_semana?: number;
  /** Meta acumulada até hoje na janela semanal. */
  meta_acumulada_semana?: number | null;
  /** Pendência acumulada da semana = meta acumulada - realizado na janela. */
  pendencia_semana?: number | null;
}


export interface MyDayBlockData {
  overdue_count: number;
  today_count: number;
  upcoming_count: number;
  overdue_preview: any[];
  today_preview: any[];
  upcoming_preview: any[];
}

export interface MyDayWeekWindow {
  start: string;
  end: string;
  elapsed_days: number;
  elapsed_weekdays: number;
  total_days: number;
  total_weekdays: number;
  month_crossing?: boolean;
}

export interface MyDaySummary {
  user: {
    user_id: string;
    role: string;
    today: string;
    week_start: string;
    week_end: string;
    is_weekend: boolean;
  };
  week_window?: MyDayWeekWindow;
  goals: { visitas: MyDayGoal; ligacoes: MyDayGoal };
  visit_schedules: MyDayBlockData;
  returns: MyDayBlockData;
  trainings: MyDayBlockData;
  open_tasks: MyDayBlockData;
}


export interface MyDayDetails {
  block: MyDayBlock;
  bucket: MyDayBucket;
  today: string;
  limit: number;
  offset: number;
  total_count: number;
  items: any[];
}

/** Item normalizado exibido na interface. */
export interface MyDayItem {
  key: string;
  id: string;
  block: MyDayBlock;
  typeLabel: string;
  clientLabel: string;
  date: string | null;
  dateLabel: string;
  time: string | null;
  description: string | null;
}

const clean = (value?: string | null): string | null => {
  const trimmed = (value ?? '').trim();
  return trimmed.length > 0 ? trimmed : null;
};

const clientWithCode = (name?: string | null, code?: string | null): string => {
  const n = clean(name);
  const c = clean(code);
  if (n && c) return `${c} — ${n}`;
  return n || c || 'Cliente não informado';
};

/** Converte o item cru da RPC no formato exibido, por bloco. */
export const normalizeItem = (block: MyDayBlock, raw: any): MyDayItem => {
  const base = { block, typeLabel: BLOCK_LABELS[block], id: String(raw?.id ?? '') };

  if (block === 'visit_schedules') {
    return {
      ...base,
      key: `visit_schedules-${base.id}`,
      clientLabel: clientWithCode(raw?.client_name, raw?.client_code),
      date: raw?.planned_date ?? null,
      dateLabel: raw?.planned_date ? formatDateDisplay(raw.planned_date) : '—',
      time: null,
      description: clean(raw?.observation),
    };
  }

  if (block === 'returns') {
    return {
      ...base,
      key: `returns-${base.id}`,
      clientLabel: clientWithCode(raw?.client_name, raw?.client_code),
      date: raw?.next_return_date ?? null,
      dateLabel: raw?.next_return_date ? formatDateDisplay(raw.next_return_date) : '—',
      time: null,
      description: clean(raw?.notes),
    };
  }

  if (block === 'trainings') {
    const hours = raw?.hours != null ? `${raw.hours}h` : null;
    return {
      ...base,
      key: `trainings-${base.id}`,
      clientLabel: clean(raw?.name) || 'Treinamento',
      date: raw?.training_date ?? null,
      dateLabel: raw?.training_date ? formatDateDisplay(raw.training_date) : '—',
      time: clean(raw?.training_time)?.slice(0, 5) ?? null,
      description: hours,
    };
  }

  return {
    ...base,
    key: `open_tasks-${base.id}`,
    clientLabel: clientWithCode(raw?.client, raw?.clientcode),
    date: raw?.next_action_date ?? null,
    dateLabel: raw?.next_action_date ? formatDateDisplay(raw.next_action_date) : '—',
    time: null,
    description: clean(raw?.next_action) || clean(raw?.title),
  };
};

export const previewOf = (data: MyDayBlockData | undefined, bucket: MyDayBucket): any[] => {
  if (!data) return [];
  if (bucket === 'overdue') return data.overdue_preview ?? [];
  if (bucket === 'today') return data.today_preview ?? [];
  return data.upcoming_preview ?? [];
};

export const countOf = (data: MyDayBlockData | undefined, bucket: MyDayBucket): number => {
  if (!data) return 0;
  if (bucket === 'overdue') return Number(data.overdue_count ?? 0);
  if (bucket === 'today') return Number(data.today_count ?? 0);
  return Number(data.upcoming_count ?? 0);
};

export const bucketTotal = (summary: MyDaySummary | undefined, bucket: MyDayBucket): number =>
  BLOCK_ORDER.reduce((acc, block) => acc + countOf(summary?.[block], bucket), 0);

/** Ordena itens de blocos diferentes por data e hora dentro do bucket. */
export const sortByDateTime = (items: MyDayItem[]): MyDayItem[] =>
  [...items].sort((a, b) => {
    const da = a.date ?? '9999-12-31';
    const db = b.date ?? '9999-12-31';
    if (da !== db) return da < db ? -1 : 1;
    const ta = a.time ?? '99:99';
    const tb = b.time ?? '99:99';
    if (ta !== tb) return ta < tb ? -1 : 1;
    return a.clientLabel.localeCompare(b.clientLabel, 'pt-BR');
  });

/**
 * Destino de navegação. O Meu Dia é somente leitura: sempre reaproveita as
 * telas existentes, nunca abre edição própria.
 */
export const destinationFor = (item: MyDayItem): string => {
  switch (item.block) {
    case 'visit_schedules':
      return '/crm?tab=programacao';
    case 'returns':
      return '/crm?tab=retornos';
    case 'trainings':
      return '/crm?tab=treinamentos';
    default:
      return '/dashboard?view=details';
  }
};

/** Cargos que enxergam a aba "Minha equipe" (validado também no banco). */
export const TEAM_VIEW_ROLES = ['admin', 'manager', 'supervisor'];

export const canSeeTeam = (roles: (string | null | undefined)[] = []): boolean =>
  roles.some((r) => TEAM_VIEW_ROLES.includes(String(r ?? '').toLowerCase()));

/** Cargos que podem aparecer como colaboradores na visão de equipe. */
export const TEAM_MEMBER_ROLES = [
  'supervisor',
  'sales_consultant',
  'consultant',
  'technical_consultant',
  'rac',
  'cpa',
  'csa',
];

export type MyDayScope = 'self' | 'filial' | 'global';

export interface MyDayTeamRow {
  user_id: string;
  name: string;
  role: string;
  operational_role?: string | null;
  filial_id: string | null;
  filial_nome: string | null;
  visitas_realizado: number;
  visitas_meta: number | null;
  visitas_nao_se_aplica?: boolean;
  ligacoes_realizado: number;
  ligacoes_meta: number | null;
  visitas_hoje?: number;
  visitas_meta_hoje?: number | null;
  ligacoes_hoje?: number;
  ligacoes_meta_hoje?: number | null;
  visitas_semana?: number;
  visitas_meta_semana?: number | null;
  visitas_meta_semana_total?: number | null;
  ligacoes_semana?: number;
  ligacoes_meta_semana?: number | null;
  visitas_pendencia_semana?: number | null;
  ligacoes_pendencia_semana?: number | null;
  visitas_atrasadas: number;
  retornos_atrasados: number;
  retornos_hoje?: number;
  treinamentos_pendentes: number;
  acoes_atrasadas: number;
  acoes_hoje?: number;
  total_pendencias: number;
  meta_atingida: boolean | null;
  training_progress?: MyDayTrainingProgress;
}

export interface MyDayTeamSummary {
  scope: MyDayScope;
  viewer: { user_id: string; role: string; filial_id: string | null };
  today: string;
  week_start: string;
  week_end?: string;
  is_weekend: boolean;
  week_window?: MyDayWeekWindow;
  filters: { filial_id: string | null; role: string | null; user_id: string | null };
  kpis: {
    colaboradores: number;
    com_pendencias: number;
    meta_nao_atingida: number;
    visitas_atrasadas: number;
    retornos_atrasados: number;
    treinamentos_pendentes: number;
    acoes_atrasadas: number;
    visitas_pendencia_semana?: number;
    ligacoes_pendencia_semana?: number;
  };
  rows: MyDayTeamRow[];
}


export interface MyDayTeamFilters {
  filialId: string | null;
  role: string | null;
  userId: string | null;
}

