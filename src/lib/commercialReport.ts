/**
 * Resumo comercial padronizado (pré-visualização, PDF e WhatsApp).
 * Só reorganiza dados já calculados pelas fontes oficiais: Meu Dia (metas,
 * pendências, treinamentos) e get_funnel_metrics_v2 (resultados do CRM).
 */
import { commercialPerformance, teamCommercialPerformance, formatCommercialPercent, type CommercialRow } from '@/lib/myDayPerformance';
import { teamPendingTotal, trainingProgressOf } from '@/lib/myDayTraining';
import type { MyDayTeamRow } from '@/lib/myDay';
import type { MyDayTrainingProgress } from '@/lib/myDayTraining';

export interface ActivityProgress { realized: number; goal: number | null; percent: number | null }
export interface CountValue { count: number; value: number }
export interface CommercialResults {
  uniqueClients: number;
  opportunities: number;
  conversion: number | null;
  sales: CountValue;
  lost: CountValue;
  open: CountValue;
  /** Clientes somados entre consultas separadas podem repetir o mesmo cliente. */
  clientsMayRepeat?: boolean;
}
export interface ReportPending { visits: number; calls: number; returns: number; actions: number; total: number }
export interface ReportTraining { goalHours: number; realizedHours: number; remainingHours: number; percent: number; pendingCount: number; weeklyHours: number }
export interface ReportMember { name: string; filial: string | null; overall: number | null; visits: number | null; calls: number | null }
export interface CommercialReport {
  title: string;
  subtitle: string;
  period: string;
  generatedAt: string;
  overall: number | null;
  visits: ActivityProgress;
  calls: ActivityProgress;
  results: CommercialResults | null;
  pending: ReportPending;
  training: ReportTraining | null;
  members: ReportMember[] | null;
}

const num = (v: unknown) => (Number.isFinite(Number(v)) ? Number(v) : 0);

/** Converte a resposta de get_funnel_metrics_v2 usando as regras oficiais do CRM. */
export function resultsFromFunnel(raw: Record<string, any> | null | undefined): CommercialResults {
  const r = raw ?? {};
  const opportunities = Object.values((r.opp_pipeline ?? {}) as Record<string, { count?: number }>)
    .reduce((sum, item) => sum + num(item?.count), 0);
  const sales = {
    count: num(r.sales_total_count) + num(r.sales_partial_count),
    value: num(r.sales_total_value) + num(r.sales_partial_value),
  };
  const contacts = num(r.total_activities);
  return {
    uniqueClients: num(r.unique_clients),
    opportunities,
    conversion: contacts > 0 ? (sales.count / contacts) * 100 : null,
    sales,
    lost: { count: num(r.sales_lost_count), value: num(r.sales_lost_value) },
    open: { count: num(r.prospect_open_count), value: num(r.prospect_open_value) },
  };
}

/** Soma resultados de consultas disjuntas (filiais ou colaboradores distintos). */
export function sumResults(list: Record<string, any>[]): CommercialResults {
  const total: Record<string, any> = { opp_pipeline: {} };
  const keys = ['unique_clients', 'total_activities', 'sales_total_count', 'sales_total_value', 'sales_partial_count',
    'sales_partial_value', 'sales_lost_count', 'sales_lost_value', 'prospect_open_count', 'prospect_open_value'];
  let opp = 0;
  for (const item of list) {
    for (const key of keys) total[key] = num(total[key]) + num(item?.[key]);
    opp += Object.values((item?.opp_pipeline ?? {}) as Record<string, { count?: number }>).reduce((s, v) => s + num(v?.count), 0);
  }
  total.opp_pipeline = { all: { count: opp } };
  return { ...resultsFromFunnel(total), clientsMayRepeat: list.length > 1 };
}

const activity = (realized: number, goal: number | null): ActivityProgress =>
  ({ realized, goal, percent: commercialPerformance({ user_id: '', visits: { realized, goal }, calls: { realized: 0, goal: null } }).visits });

function sumActivity(rows: CommercialRow[], key: 'visits' | 'calls'): ActivityProgress {
  const applicable = rows.filter((row) => row[key].goal !== null && Number(row[key].goal) > 0);
  const realized = rows.reduce((s, row) => s + num(row[key].realized), 0);
  if (applicable.length === 0) return { realized, goal: null, percent: null };
  const goal = applicable.reduce((s, row) => s + num(row[key].goal), 0);
  // Percentual consolidado = média dos individuais limitados (sem excesso compensar falta).
  const values = applicable.map((row) => commercialPerformance(row)[key]).filter((v): v is number => v !== null);
  return { realized, goal, percent: values.length ? values.reduce((s, v) => s + v, 0) / values.length : null };
}

export function trainingFromProgress(p: MyDayTrainingProgress | null | undefined): ReportTraining | null {
  if (!p) return null;
  return {
    goalHours: num(p.total_hours), realizedHours: num(p.realized_hours), remainingHours: num(p.pending_hours),
    percent: Math.min(100, num(p.execution_percent)), pendingCount: num(p.pending_count), weeklyHours: num(p.suggested_weekly_hours),
  };
}

export function teamTraining(rows: MyDayTeamRow[]): ReportTraining {
  const list = rows.map(trainingProgressOf);
  const goalHours = list.reduce((s, p) => s + num(p.total_hours), 0);
  const realizedHours = list.reduce((s, p) => s + num(p.realized_hours), 0);
  return {
    goalHours, realizedHours,
    remainingHours: list.reduce((s, p) => s + num(p.pending_hours), 0),
    percent: goalHours > 0 ? Math.min(100, (realizedHours / goalHours) * 100) : 0,
    pendingCount: list.reduce((s, p) => s + num(p.pending_count), 0),
    weeklyHours: list.reduce((s, p) => s + num(p.suggested_weekly_hours), 0),
  };
}

export function pendingOfRows(rows: MyDayTeamRow[]): ReportPending {
  const s = (read: (r: MyDayTeamRow) => unknown) => rows.reduce((t, r) => t + num(read(r)), 0);
  return {
    visits: s((r) => r.visitas_pendencia_semana), calls: s((r) => r.ligacoes_pendencia_semana),
    returns: s((r) => r.retornos_atrasados), actions: s((r) => r.acoes_atrasadas), total: s(teamPendingTotal),
  };
}

export const withTotal = (p: Omit<ReportPending, 'total'>): ReportPending =>
  ({ ...p, total: p.visits + p.calls + p.returns + p.actions });

interface BaseInput { title: string; subtitle: string; period: string; results: CommercialResults | null; now?: Date }

export function buildIndividualReport(input: BaseInput & { commercial: CommercialRow | undefined; pending: ReportPending; training: ReportTraining | null }): CommercialReport {
  const c = input.commercial;
  const perf = c ? commercialPerformance(c) : { visits: null, calls: null, overall: null };
  return {
    title: input.title, subtitle: input.subtitle, period: input.period, generatedAt: stamp(input.now),
    overall: perf.overall,
    visits: c ? { ...activity(num(c.visits.realized), c.visits.goal), percent: perf.visits } : { realized: 0, goal: null, percent: null },
    calls: c ? { ...activity(num(c.calls.realized), c.calls.goal), percent: perf.calls } : { realized: 0, goal: null, percent: null },
    results: input.results, pending: input.pending, training: input.training, members: null,
  };
}

export function buildTeamReport(input: BaseInput & { rows: MyDayTeamRow[]; commercialRows: CommercialRow[] }): CommercialReport {
  const ids = new Set(input.rows.map((r) => r.user_id));
  const commercial = [...new Map(input.commercialRows.filter((r) => ids.has(r.user_id)).map((r) => [r.user_id, r])).values()];
  const byId = new Map(commercial.map((r) => [r.user_id, r]));
  const uniqueRows = [...new Map(input.rows.map((r) => [r.user_id, r])).values()];
  const members = uniqueRows.map((row) => {
    const c = byId.get(row.user_id);
    const p = c ? commercialPerformance(c) : { visits: null, calls: null, overall: null };
    return { name: row.name, filial: row.filial_nome, overall: p.overall, visits: p.visits, calls: p.calls };
  }).sort((a, b) => (a.overall === null ? (b.overall === null ? a.name.localeCompare(b.name, 'pt-BR') : 1)
    : b.overall === null ? -1 : b.overall - a.overall || a.name.localeCompare(b.name, 'pt-BR')));
  return {
    title: input.title, subtitle: input.subtitle, period: input.period, generatedAt: stamp(input.now),
    overall: teamCommercialPerformance(commercial),
    visits: sumActivity(commercial, 'visits'), calls: sumActivity(commercial, 'calls'),
    results: input.results, pending: pendingOfRows(uniqueRows), training: teamTraining(uniqueRows), members,
  };
}

const stamp = (now = new Date()) => now.toLocaleString('pt-BR', { day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' });

export const formatMoney = (v: number) => v.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL', maximumFractionDigits: 0 });
export const formatHours = (v: number) => `${v.toLocaleString('pt-BR', { maximumFractionDigits: 1 })} h`;
export const formatInt = (v: number) => v.toLocaleString('pt-BR');
export const activityLine = (a: ActivityProgress) =>
  a.goal === null ? `${formatInt(a.realized)} realizadas · meta não se aplica`
    : `${formatInt(a.realized)} de ${formatInt(a.goal)} · ${formatCommercialPercent(a.percent)}`;

/** Texto para WhatsApp: mesmos blocos, formatação leve para celular. */
export function reportToWhatsApp(r: CommercialReport, appUrl?: string): string {
  const lines: string[] = [];
  lines.push('*GVPS | RZK*', `*${r.title}*`);
  if (r.subtitle) lines.push(r.subtitle);
  lines.push(`📅 ${r.period}`, '');
  lines.push('*📊 Desempenho comercial*', `Geral: *${formatCommercialPercent(r.overall)}*`,
    `Visitas: ${activityLine(r.visits)}`, `Ligações: ${activityLine(r.calls)}`, '');
  if (r.results) {
    const x = r.results;
    lines.push('*💼 Resultados comerciais*',
      `Clientes contatados: ${formatInt(x.uniqueClients)}${x.clientsMayRepeat ? ' (soma)' : ''}`,
      `Oportunidades geradas: ${formatInt(x.opportunities)}`,
      `Conversão: ${x.conversion === null ? '—' : formatCommercialPercent(x.conversion)}`,
      `Vendas: ${formatInt(x.sales.count)} · ${formatMoney(x.sales.value)}`,
      `🔴 Perdidas: ${formatInt(x.lost.count)} · ${formatMoney(x.lost.value)}`,
      `Em aberto: ${formatInt(x.open.count)} · ${formatMoney(x.open.value)}`, '');
  }
  const p = r.pending;
  lines.push('*⏳ Pendências*', `Visitas pendentes: ${formatInt(p.visits)}`, `Ligações pendentes: ${formatInt(p.calls)}`,
    `Retornos atrasados: ${formatInt(p.returns)}`, `Próximas ações atrasadas: ${formatInt(p.actions)}`, `Total: *${formatInt(p.total)}*`, '');
  if (r.training) {
    const t = r.training;
    lines.push('*🎓 Treinamentos*', t.goalHours > 0 ? `Meta anual: ${formatHours(t.goalHours)}` : 'Meta anual: ainda não definida',
      `Realizadas: ${formatHours(t.realizedHours)} · Restantes: ${formatHours(t.remainingHours)}`,
      `Conclusão: ${formatCommercialPercent(t.percent)}`, `Pendentes: ${formatInt(t.pendingCount)}`,
      `Recomendação semanal: ${formatHours(t.weeklyHours)}`, '');
  }
  if (r.members?.length) {
    lines.push('*👥 Desempenho individual*');
    r.members.forEach((m, i) => lines.push(`${i + 1}. ${m.name} — ${formatCommercialPercent(m.overall)}`));
    lines.push('');
  }
  lines.push(`_Vendas conforme registros do CRM, não representam faturamento do ERP._`);
  if (appUrl) lines.push(`Acesse: ${appUrl}`);
  return lines.join('\n');
}

export const whatsAppUrl = (text: string) => `https://wa.me/?text=${encodeURIComponent(text)}`;
