/**
 * Responsável comercial atual e vendas por vendedor das atividades transferidas
 * (RPC get_commercial_transfer_view). Aqui ficam só as regras de apresentação que
 * espelham as do servidor (Funil/Indicadores): a autorização é sempre do servidor.
 * Sem transferências, todas as funções devolvem os dados de entrada sem alteração.
 */
export interface TransferViewOpp {
  opportunity_id: string | null;
  open: boolean;
  balance: number;
  concluded: boolean;
  last_sale_date: string | null;
  last_seller_id: string | null;
}

export interface TransferViewCredit {
  opportunity_id: string | null;
  seller_id: string;
  seller_name: string | null;
  sale_date: string;
  amount: number;
}

export interface TransferViewTask {
  task_id: string;
  client: string | null;
  client_code: string | null;
  filial: string | null;
  filial_atendida: string | null;
  task_type: string | null;
  start_date: string | null;
  created_at: string | null;
  author_id: string;
  author_name: string | null;
  responsible_id: string;
  responsible_name: string | null;
  received_at: string | null;
  /** 'all' = quem consulta vê os números de todos os vendedores; 'own' = só os próprios. */
  scope: 'all' | 'own';
  /** Quem consulta só enxerga a atividade por tê-la recebido. */
  received_only: boolean;
  opps: TransferViewOpp[] | null;
  credits: TransferViewCredit[] | null;
}

export interface TransferView {
  viewer_id: string | null;
  tasks: TransferViewTask[];
}

export const EMPTY_TRANSFER_VIEW: TransferView = { viewer_id: null, tasks: [] };

export type TransferIndex = Map<string, TransferViewTask>;

export const indexTransferView = (view: TransferView): TransferIndex =>
  new Map(view.tasks.map((t) => [t.task_id, t]));

/** A pendência está hoje com alguém diferente do autor? */
export const isMoved = (t: TransferViewTask): boolean => t.responsible_id !== t.author_id;

const PENDING = new Set(['pendente', 'reagendado']);

interface FollowupLike {
  task_id: string | null;
  responsible_user_id: string;
  followup_status: string;
  received_from?: string | null;
  owner_name?: string | null;
}

/**
 * Retornos e Carteira: o retorno ainda pendente de uma atividade transferida passa a
 * aparecer com o responsável comercial atual. Retornos concluídos ou cancelados
 * continuam com quem os realizou (produtividade histórica intacta).
 */
export function withPendingOwner<T extends FollowupLike>(rows: T[], index: TransferIndex): T[] {
  if (index.size === 0) return rows;
  return rows.map((row) => {
    const t = row.task_id ? index.get(row.task_id) : undefined;
    if (!t || !isMoved(t) || !PENDING.has(row.followup_status)) return row;
    return {
      ...row,
      responsible_user_id: t.responsible_id,
      owner_name: t.responsible_name,
      received_from: t.author_name ?? 'outro vendedor',
    };
  });
}

/** Atividades que quem consulta só vê por tê-las recebido: não são produtividade dele. */
export function withoutReceivedOnly<T extends { task_id: string | null }>(rows: T[], index: TransferIndex): T[] {
  if (index.size === 0) return rows;
  return rows.filter((row) => !(row.task_id && index.get(row.task_id)?.received_only));
}

interface SalesRowLike {
  taskId: string;
  salesType?: string | null;
  salesConfirmed?: boolean | null;
  isProspect?: boolean | null;
}

export interface TransferSyntheticRow {
  kind: 'sale' | 'open';
  task: TransferViewTask;
  opportunityId: string | null;
  amount: number;
  /** Venda que concluiu a negociação dentro do período. */
  closing: boolean;
  sellerId: string;
  sellerName: string | null;
}

export interface TransferViewOptions {
  /** Vendedor selecionado no filtro (null = todos). */
  sellerId?: string | null;
  /** Vendedores compatíveis com a função comercial selecionada (null = sem restrição). */
  responsibleIds?: string[] | null;
  /** Primeiro dia do período (AAAA-MM-DD); null = todo o período. */
  periodStart?: string | null;
  /** Filtros de filial/tipo aplicados à atividade de origem. */
  matchesTask?: (t: TransferViewTask) => boolean;
}

const num = (v: unknown) => Number(v) || 0;
const inPeriod = (date: string | null | undefined, start?: string | null) => !start || (!!date && date.slice(0, 10) >= start);

/**
 * Indicadores calculados na tela, com as mesmas regras do Funil do servidor:
 * - a atividade recebida não conta como atividade de quem a recebeu;
 * - a venda de atividade transferida deixa de contar pela data da atividade e passa
 *   a contar por negociação, para quem vendeu, na data de cada venda;
 * - a negociação em aberto conta para o responsável atual, pelo saldo (ofertado − vendido);
 * - negociação vendida por vários vendedores = uma única linha no consolidado.
 */
export function applyTransferView<T extends SalesRowLike>(
  rows: T[],
  view: TransferView,
  options: TransferViewOptions,
  build: (row: TransferSyntheticRow) => T,
): T[] {
  if (view.tasks.length === 0) return rows;
  const index = indexTransferView(view);
  const out: T[] = [];

  for (const row of rows) {
    const t = index.get(row.taskId);
    if (!t) { out.push(row); continue; }
    if (t.received_only) continue;
    const sold = ['ganho', 'parcial'].includes(String(row.salesType ?? '').toLowerCase());
    if (sold) out.push({ ...row, salesType: 'transferido', salesConfirmed: false, isProspect: false });
    else if (isMoved(t)) out.push({ ...row, isProspect: false });
    else out.push(row);
  }

  const sellerAllowed = (t: TransferViewTask, sellerId: string) =>
    (!options.sellerId || options.sellerId === sellerId)
    && (!options.responsibleIds || options.responsibleIds.includes(sellerId))
    && (t.scope === 'all' || sellerId === view.viewer_id);

  for (const t of view.tasks) {
    if (options.matchesTask && !options.matchesTask(t)) continue;
    const opps = t.opps ?? [];

    // Vendas do período, uma linha por negociação.
    const byOpp = new Map<string, Map<string, { amount: number; name: string | null }>>();
    for (const c of t.credits ?? []) {
      if (!inPeriod(c.sale_date, options.periodStart)) continue;
      const key = c.opportunity_id ?? '';
      const sellers = byOpp.get(key) ?? new Map();
      const cur = sellers.get(c.seller_id) ?? { amount: 0, name: c.seller_name };
      cur.amount += num(c.amount);
      sellers.set(c.seller_id, cur);
      byOpp.set(key, sellers);
    }
    byOpp.forEach((sellers, key) => {
      const valid = [...sellers.entries()].filter(([id, s]) => s.amount > 0 && sellerAllowed(t, id));
      if (valid.length === 0) return;
      const opp = opps.find((o) => (o.opportunity_id ?? '') === key);
      const closing = valid.some(([id]) => !!opp?.concluded && opp.last_seller_id === id && inPeriod(opp.last_sale_date, options.periodStart));
      out.push(build({
        kind: 'sale', task: t, opportunityId: key || null, closing,
        amount: valid.reduce((s, [, v]) => s + v.amount, 0),
        sellerId: valid[valid.length - 1][0],
        sellerName: valid.map(([, v]) => v.name).filter(Boolean).join(', ') || null,
      }));
    });

    // Negociações em aberto recebidas: contam para o responsável atual, pelo saldo.
    if (isMoved(t) && sellerAllowed(t, t.responsible_id) && inPeriod(t.received_at, options.periodStart)) {
      const open = opps.filter((o) => o.open);
      if (open.reduce((s, o) => s + num(o.balance), 0) > 0) {
        for (const o of open) {
          out.push(build({
            kind: 'open', task: t, opportunityId: o.opportunity_id, closing: false,
            amount: num(o.balance), sellerId: t.responsible_id, sellerName: t.responsible_name,
          }));
        }
      }
    }
  }
  return out;
}

/** Colunas extras da exportação de atividades para as atividades transferidas. */
export function transferExportColumns(taskId: string, index: TransferIndex, viewerId?: string | null): Record<string, string | number> {
  const t = index.get(taskId);
  if (!t) return { 'Responsável atual': '', 'Vendido pelo autor': '', 'Vendido por outros responsáveis': '' };
  let own = 0;
  let others = 0;
  for (const c of t.credits ?? []) {
    if (c.seller_id === t.author_id) own += num(c.amount); else others += num(c.amount);
  }
  return {
    'Responsável atual': t.responsible_name ?? '',
    'Vendido pelo autor': t.scope === 'all' || t.author_id === viewerId ? own : '',
    // Sem visão completa o servidor devolve só as vendas de quem exporta.
    'Vendido por outros responsáveis': t.scope === 'all' ? others : '',
  };
}

/** Rótulo das linhas de venda/saldo de atividades transferidas nas listas. */
export const transferTypeLabel = (taskType: string): string =>
  taskType === 'transfer_sale' ? 'Venda de negociação transferida'
    : taskType === 'transfer_open' ? 'Saldo recebido em aberto'
      : taskType;
