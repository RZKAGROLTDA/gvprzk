/**
 * Núcleo ÚNICO do desempenho comercial e do resumo padronizado.
 * Usado pelo app (src/lib/*) e pelas funções de backend (e-mails),
 * para que tela, PDF, WhatsApp, notificações e e-mails nunca divirjam.
 * Arquivo puro: sem imports.
 */
export type CommercialPeriod = 'today' | 'yesterday' | 'current_week' | 'previous_week' | 'current_month' | 'previous_month' | 'last_30_days' | 'custom';
export interface CommercialActivity { realized: number; goal: number | null }
export interface CommercialRow {
  user_id: string;
  visits: CommercialActivity;
  calls: CommercialActivity;
}
export interface CommercialWindow { start: string; end: string; elapsed_weekdays: number }
export interface CommercialSlice { commercial_rows?: CommercialRow[]; commercial_window?: CommercialWindow }
export interface CommercialData extends CommercialSlice { commercial_periods?: Partial<Record<CommercialPeriod, CommercialSlice>> }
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

export const selectCommercialPeriod = <T extends CommercialData>(data: T, period: CommercialPeriod): T & CommercialSlice =>
  data.commercial_periods ? { ...data, commercial_rows: [], commercial_window: undefined, ...data.commercial_periods[period] } : data;

export function filteredCommercialRows(rows: CommercialRow[], members: { user_id: string }[]): CommercialRow[] {
  const ids = new Set(members.map((member) => member.user_id));
  return [...new Map(rows.filter((row) => ids.has(row.user_id)).map((row) => [row.user_id, row])).values()];
}

export type PerformanceBand = 'low' | 'attention' | 'moderate' | 'high';
export const performanceBand = (percent: number): PerformanceBand =>
  percent < 50 ? 'low' : percent < 70 ? 'attention' : percent < 90 ? 'moderate' : 'high';
export const formatCommercialPercent = (percent: number | null): string =>
  percent === null ? 'Não se aplica' : `${percent.toLocaleString('pt-BR', { maximumFractionDigits: 1 })}%`;

export const COMMERCIAL_PERIOD_LABELS: Record<CommercialPeriod, string> = {
  today: 'Hoje', yesterday: 'Ontem', current_week: 'Semana atual', previous_week: 'Semana anterior',
  current_month: 'Mês atual', previous_month: 'Mês anterior', last_30_days: 'Últimos 30 dias', custom: 'Personalizado',
};

/* ---------- Linhas da equipe (subconjunto usado aqui) ---------- */
export interface CoreTrainingProgress {
  total_hours?: number; realized_hours?: number; pending_hours?: number; execution_percent?: number;
  suggested_weekly_hours?: number; pending_count?: number; overdue_count?: number; [k: string]: any;
}
export interface CoreTeamRow {
  user_id: string; name: string; filial_nome: string | null;
  visitas_atrasadas?: number; retornos_atrasados?: number; acoes_atrasadas?: number; treinamentos_pendentes?: number;
  visitas_pendencia_semana?: number | null; ligacoes_pendencia_semana?: number | null;
  training_progress?: CoreTrainingProgress; [k: string]: any;
}

/** Uma linha por colaborador; nenhum cálculo soma novamente registros já agregados pela RPC. */
export const teamPendingTotal = (row: CoreTeamRow): number =>
  Number(row.visitas_atrasadas || 0) +
  Number(row.retornos_atrasados || 0) +
  Number(row.acoes_atrasadas || 0) +
  Number(row.training_progress?.overdue_count ?? row.treinamentos_pendentes ?? 0) +
  Number(row.visitas_pendencia_semana ?? 0) +
  Number(row.ligacoes_pendencia_semana ?? 0);

const trainingOfRow = (row: CoreTeamRow): CoreTrainingProgress => row.training_progress ?? {};
type MyDayTeamRow = CoreTeamRow;
type MyDayTrainingProgress = CoreTrainingProgress;
const trainingProgressOf = trainingOfRow;

/**
 * Resumo comercial padronizado (pré-visualização, PDF e WhatsApp).
 * Só reorganiza dados já calculados pelas fontes oficiais: Meu Dia (metas,
 * pendências, treinamentos) e get_funnel_metrics_v2 (resultados do CRM).
 */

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
  planning?: { visits: number | null; calls: number | null };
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
    returns: s((r) => r.retornos_atrasados), actions: s((r) => r.acoes_atrasadas), total: s((r) => num(r.visitas_pendencia_semana) + num(r.ligacoes_pendencia_semana) + num(r.retornos_atrasados) + num(r.acoes_atrasadas)),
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

const stamp = (now = new Date()) => now.toLocaleString('pt-BR', { timeZone: 'America/Sao_Paulo', day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' });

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
  if (r.planning) lines.push('*Metas da nova semana*', `Visitas: ${r.planning.visits === null ? 'Não se aplica' : formatInt(r.planning.visits)}`, `Ligações: ${r.planning.calls === null ? 'Não se aplica' : formatInt(r.planning.calls)}`, '');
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

/* ---------- Notificações e e-mails (mesmo relatório do "Compartilhar resumo") ---------- */
export type NotificationKind = 'weekly_plan' | 'followup_alert' | 'weekly_summary';
export const NOTIFICATION_KIND_LABELS: Record<NotificationKind, string> = {
  weekly_plan: 'Planejamento semanal', followup_alert: 'Alerta de acompanhamento', weekly_summary: 'Resumo semanal',
};
/** Período de cada tipo: segunda olha a semana anterior; quarta e sexta, a semana atual. */
export const NOTIFICATION_PERIOD: Record<NotificationKind, CommercialPeriod> = {
  weekly_plan: 'previous_week', followup_alert: 'current_week', weekly_summary: 'current_week',
};

/** Conteúdo bruto salvo pelo backend: as mesmas respostas das RPCs que o Meu Dia usa. */
export interface NotificationPayload {
  kind: NotificationKind;
  scope: 'individual' | 'team';
  name: string;
  filial_nome?: string | null;
  panel: any;              // get_my_day_commercial_panel (self ou equipe)
  training?: any;          // get_my_day_training_progress (individual)
  funnel: Record<string, any>[]; // get_funnel_metrics_v2 por recorte disjunto
  planning?: { visits: number | null; calls: number | null };
  unique_clients?: number | null; // clientes distintos do escopo inteiro, sem repetição
}

export function reportFromPayload(p: NotificationPayload, now?: Date): CommercialReport {
  const period = NOTIFICATION_PERIOD[p.kind];
  const data = selectCommercialPeriod(p.panel ?? {}, period);
  const w = data.commercial_window;
  const fmt = (iso: string) => iso.split('-').reverse().join('/');
  const periodText = `${COMMERCIAL_PERIOD_LABELS[period]}${w ? ` (${fmt(w.start)} a ${fmt(w.end)})` : ''}`;
  const base = p.funnel.length === 1 ? resultsFromFunnel(p.funnel[0]) : sumResults(p.funnel);
  const results: CommercialResults = p.unique_clients == null ? base : { ...base, uniqueClients: p.unique_clients, clientsMayRepeat: false };
  if (p.scope === 'team') {
    const rows = (data.rows ?? []) as CoreTeamRow[];
    return { ...buildTeamReport({ title: 'Equipe', subtitle: `${new Set(rows.map((r) => r.user_id)).size} colaboradores · ${p.name}`, period: periodText, results, rows, commercialRows: data.commercial_rows ?? [], now }), planning: p.planning };
  }
  const g = data.goals ?? {};
  return { ...buildIndividualReport({
    title: p.name, subtitle: p.filial_nome ? `Filial ${p.filial_nome}` : 'Resumo individual', period: periodText, results, now,
    commercial: data.commercial_rows?.[0],
    pending: withTotal({
      visits: Number(g.visitas?.pendencia_semana ?? 0), calls: Number(g.ligacoes?.pendencia_semana ?? 0),
      returns: Number(data.returns?.overdue_count ?? 0), actions: Number(data.open_tasks?.overdue_count ?? 0),
    }),
    training: trainingFromProgress(p.training),
  }), planning: p.planning };
}

/** Título e linha curta de cada notificação, diferenciados por tipo. */
export function notificationHeadline(kind: NotificationKind, r: CommercialReport): { title: string; body: string } {
  const perf = formatCommercialPercent(r.overall);
  const tr = r.training ? ` · Treinamentos pendentes: ${formatInt(r.training.pendingCount)}` : '';
  if (kind === 'weekly_plan') return {
    title: 'Planejamento da semana',
    body: `Metas: visitas ${(r.planning?.visits ?? r.visits.goal) === null ? 'não se aplica' : formatInt(r.planning?.visits ?? r.visits.goal)} · ligações ${(r.planning?.calls ?? r.calls.goal) === null ? 'não se aplica' : formatInt(r.planning?.calls ?? r.calls.goal)} (nova semana) · Pendências anteriores: ${formatInt(r.pending.total)} · Retornos atrasados: ${formatInt(r.pending.returns)} · Ações atrasadas: ${formatInt(r.pending.actions)}${tr}${r.training ? ` · Recomendação: ${formatHours(r.training.weeklyHours)}/semana` : ''}`,
  };
  if (kind === 'followup_alert') return {
    title: 'Alerta de acompanhamento',
    body: `Desempenho: ${perf} · Visitas: ${activityLine(r.visits)} · Ligações: ${activityLine(r.calls)} · Pendências: ${formatInt(r.pending.total)}`,
  };
  const x = r.results;
  return {
    title: 'Resumo semanal',
    body: `Desempenho: ${perf} · Visitas: ${activityLine(r.visits)} · Ligações: ${activityLine(r.calls)}${x ? ` · Vendas: ${formatInt(x.sales.count)} (${formatMoney(x.sales.value)}) · Perdidas: ${formatInt(x.lost.count)} · Em aberto: ${formatInt(x.open.count)}` : ''}${tr}`,
  };
}

const esc = (s: string) => s.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c] ?? c));
const BAND_HEX: Record<PerformanceBand, string> = { low: '#b81e1e', attention: '#ba4e08', moderate: '#9b7008', high: '#127850' };
const hex = (v: number | null) => (v === null ? '#6e6e6e' : BAND_HEX[performanceBand(v)]);

/** E-mail com os mesmos blocos da pré-visualização e do PDF (HTML inline, compatível com clientes de e-mail). */
export function reportToEmailHtml(r: CommercialReport, kind: NotificationKind, appUrl: string): string {
  const bar = (label: string, a: ActivityProgress) => `<tr><td style="padding:6px 0"><div style="display:flex;justify-content:space-between;font-size:14px"><span>${label}</span> <b style="color:${hex(a.percent)};float:right">${esc(formatCommercialPercent(a.percent))}</b></div>
    ${a.percent === null ? '' : `<div style="background:#e8e8e8;border-radius:4px;height:8px;margin-top:4px"><div style="background:${hex(a.percent)};width:${a.percent.toFixed(0)}%;height:8px;border-radius:4px"></div></div>`}
    <div style="font-size:12px;color:#6e6e6e;margin-top:2px">${esc(activityLine(a))}</div></td></tr>`;
  const cell = (label: string, value: string, sub = '', danger = false) => `<td style="padding:4px;width:33%;vertical-align:top"><div style="border:1px solid ${danger ? '#b81e1e' : '#e1e1e1'};background:${danger ? '#fdecec' : '#f8f8f8'};border-radius:6px;padding:8px">
    <div style="font-size:11px;color:#6e6e6e">${label}</div><div style="font-size:18px;font-weight:bold;color:${danger ? '#b81e1e' : '#1e1e1e'}">${esc(value)}</div>${sub ? `<div style="font-size:11px;color:${danger ? '#b81e1e' : '#6e6e6e'}">${esc(sub)}</div>` : ''}</div></td>`;
  const section = (n: number, t: string, body: string) => `<tr><td style="padding:14px 0 4px"><b style="font-size:15px">${n}. ${t}</b></td></tr><tr><td>${body}</td></tr>`;
  const x = r.results;
  const rows3 = (cells: string[]) => { let out = ''; for (let i = 0; i < cells.length; i += 3) out += `<tr>${cells.slice(i, i + 3).join('')}</tr>`; return `<table width="100%" cellspacing="0" cellpadding="0">${out}</table>`; };
  return `<!doctype html><html><body style="margin:0;background:#f2f4f3;font-family:Arial,Helvetica,sans-serif;color:#1e1e1e">
  <table width="100%" cellspacing="0" cellpadding="0"><tr><td align="center" style="padding:16px">
  <table width="600" cellspacing="0" cellpadding="0" style="max-width:600px;background:#ffffff;border-radius:8px;overflow:hidden">
  <tr><td style="background:#166534;color:#ffffff;padding:18px"><div style="font-size:11px;letter-spacing:2px;opacity:.85">GVPS | RZK · ${esc(NOTIFICATION_KIND_LABELS[kind])}</div>
  <div style="font-size:20px;font-weight:bold">${esc(r.title)}</div>${r.subtitle ? `<div style="font-size:13px">${esc(r.subtitle)}</div>` : ''}<div style="font-size:12px;opacity:.85;margin-top:4px">Período: ${esc(r.period)}</div></td></tr>
  <tr><td style="padding:0 18px 18px"><table width="100%" cellspacing="0" cellpadding="0">
  ${r.planning ? section(0, 'Metas da nova semana', rows3([cell('Visitas',r.planning.visits === null ? 'Não se aplica' : formatInt(r.planning.visits)),cell('Ligações',r.planning.calls === null ? 'Não se aplica' : formatInt(r.planning.calls))])) : ''}
  ${section(1, 'Desempenho comercial', `<table width="100%"><tr><td style="font-size:34px;font-weight:bold;color:${hex(r.overall)}">${esc(formatCommercialPercent(r.overall))} <span style="font-size:12px;color:#6e6e6e;font-weight:normal">desempenho geral</span></td></tr>${bar('Visitas', r.visits)}${bar('Ligações', r.calls)}</table>`)}
  ${x ? section(2, 'Resultados comerciais', rows3([
    cell('Clientes contatados', formatInt(x.uniqueClients)), cell('Oportunidades geradas', formatInt(x.opportunities)),
    cell('Taxa de conversão', x.conversion === null ? '—' : formatCommercialPercent(x.conversion)),
    cell('Vendas realizadas', formatInt(x.sales.count), formatMoney(x.sales.value)), cell('Vendas perdidas', formatInt(x.lost.count), formatMoney(x.lost.value), true),
    cell('Oportunidades em aberto', formatInt(x.open.count), formatMoney(x.open.value)),
  ]) + '<div style="font-size:11px;color:#6e6e6e">Vendas conforme registros do CRM; não representam faturamento do ERP.</div>') : ''}
  ${section(3, 'Pendências', rows3([cell('Visitas pendentes', formatInt(r.pending.visits)), cell('Ligações pendentes', formatInt(r.pending.calls)), cell('Retornos atrasados', formatInt(r.pending.returns)), cell('Ações atrasadas', formatInt(r.pending.actions)), cell('Total', formatInt(r.pending.total))]))}
  ${r.training ? section(4, 'Treinamentos', rows3([cell('Meta anual', r.training.goalHours > 0 ? formatHours(r.training.goalHours) : 'Não definida'), cell('Realizadas', formatHours(r.training.realizedHours)), cell('Restantes', formatHours(r.training.remainingHours)), cell('Conclusão', formatCommercialPercent(r.training.percent)), cell('Pendentes', formatInt(r.training.pendingCount)), cell('Recomendação semanal', formatHours(r.training.weeklyHours))])) : ''}
  ${r.members?.length ? section(5, 'Resumo gerencial — desempenho individual', `<table width="100%" style="font-size:13px">${r.members.map((m, i) => `<tr><td style="padding:3px 0;border-bottom:1px solid #eee">${i + 1}. ${esc(m.name)}${m.filial ? ` <span style="color:#6e6e6e">· ${esc(m.filial)}</span>` : ''}</td><td align="right" style="color:${hex(m.overall)};font-weight:bold">${esc(formatCommercialPercent(m.overall))}</td></tr>`).join('')}</table>`) : ''}
  <tr><td style="padding-top:18px" align="center"><a href="${esc(appUrl)}" style="background:#166534;color:#ffffff;text-decoration:none;padding:10px 18px;border-radius:6px;font-weight:bold">Acessar o GVPS</a></td></tr>
  <tr><td style="padding-top:12px;font-size:11px;color:#6e6e6e" align="right">Gerado em ${esc(r.generatedAt)}</td></tr>
  </table></td></tr></table></td></tr></table></body></html>`;
}
