/**
 * Transferência de Histórico Comercial — tipos e regras de apresentação.
 * A autorização e a execução ficam no servidor (RPCs); aqui só validação de tela.
 */
export interface TransferUser {
  user_id: string;
  name: string | null;
  filial_id: string | null;
  filial_nome: string | null;
  is_active: boolean;
  is_approved: boolean;
  last_transfer_at: string | null;
  atividades: number;
}

export type TransferCounts = Record<string, number | undefined>;

export interface ScheduleConflict {
  schedule_id: string;
  client_code: string | null;
  client_name: string | null;
  planned_date: string;
}

/** Oportunidades RAC pendentes da origem no escopo (bloqueadas = o destino não é RAC ativo da filial). */
export interface TransferRacCounts { total: number; pops: number; checklists: number; bloqueadas: number }

export interface TransferPreview {
  enabled: boolean;
  rac?: TransferRacCounts | null;
  origin: { user_id: string; name: string | null; filial_nome: string | null; is_active: boolean };
  period_start: string | null;
  last_transfer_to: string | null;
  counts: TransferCounts;
  schedule_conflicts: ScheduleConflict[];
}

export interface TransferRecord {
  id: string;
  origin_user_id: string;
  origin_name: string;
  origin_filial_nome: string | null;
  target_user_id: string;
  target_name: string;
  target_filial_nome: string | null;
  current_holder_id: string;
  current_holder_name: string | null;
  period_start: string | null;
  transferred_by_name: string;
  counts: TransferCounts;
  schedule_conflicts: ScheduleConflict[];
  open_conflicts: number;
  created_at: string;
}

/** Destino precisa estar ativo e aprovado e nunca é o próprio vendedor de origem. */
export const eligibleTargets = (users: TransferUser[], originId: string | null): TransferUser[] =>
  users.filter((u) => u.is_active && u.is_approved && u.user_id !== originId);

/** Vínculo adicional ativo de um usuário com uma filial. */
export interface TransferUserFilial {
  user_id: string;
  filial_id: string;
  filial_nome: string | null;
}

/** Origem: qualquer vendedor (ativo ou inativo) que tenha histórico. */
export const originCandidates = (users: TransferUser[]): TransferUser[] =>
  users.filter((u) => Number(u.atividades) > 0 || !!u.last_transfer_at);

/** Filiais em que os vendedores informados têm vínculo principal ou adicional ativo. */
export const transferFiliais = (users: TransferUser[], links: TransferUserFilial[]): Array<{ id: string; nome: string }> => {
  const ids = new Set(users.map((u) => u.user_id));
  const map = new Map<string, string>();
  users.forEach((u) => { if (u.filial_id) map.set(u.filial_id, u.filial_nome ?? 'Filial'); });
  links.forEach((l) => { if (ids.has(l.user_id) && !map.has(l.filial_id)) map.set(l.filial_id, l.filial_nome ?? 'Filial'); });
  return [...map.entries()].map(([id, nome]) => ({ id, nome })).sort((a, b) => a.nome.localeCompare(b.nome, 'pt-BR'));
};

/** Vendedores vinculados à filial (principal ou adicional ativa). Sem filial escolhida, nenhum. */
export const usersOfFilial = (users: TransferUser[], links: TransferUserFilial[], filialId: string | null): TransferUser[] => {
  if (!filialId) return [];
  const linked = new Set(links.filter((l) => l.filial_id === filialId).map((l) => l.user_id));
  return users.filter((u) => u.filial_id === filialId || linked.has(u.user_id));
};

/** Escopo da transferência: período e filial das atividades; o cargo só rotula o período escolhido. */
export interface TransferScope {
  from: string | null;
  to: string | null;
  filialId: string | null;
  role: string | null;
}

export const EMPTY_SCOPE: TransferScope = { from: null, to: null, filialId: null, role: null };

/** Período em que o vendedor atuou em um cargo, sugerido pelo registro de trocas de cargo. */
export interface RolePeriod {
  role: string;
  from: string | null;
  to: string | null;
}

export const isScoped = (s: TransferScope): boolean => !!(s.from || s.to || s.filialId);

/** Escopo por cargo sem datas nunca vale como todo o histórico: o período é obrigatório. */
export const scopeError = (s: TransferScope): string | null => {
  if (s.from && s.to && s.from > s.to) return 'A data inicial do período não pode ser posterior à final.';
  if (s.role && !s.from && !s.to) return 'Informe o período de atuação no cargo selecionado.';
  return null;
};

/** Só os campos preenchidos são enviados; sem escopo a chamada é a mesma de sempre. */
export const scopeParams = (s: TransferScope): Record<string, string> => {
  const out: Record<string, string> = {};
  if (s.from) out.p_from = s.from;
  if (s.to) out.p_to = s.to;
  if (s.filialId) out.p_filial_id = s.filialId;
  if (s.role) out.p_role = s.role;
  return out;
};

/** Escolher um cargo preenche o período sugerido; as datas continuam ajustáveis. */
export const applyRolePeriod = (s: TransferScope, period: RolePeriod | null): TransferScope =>
  period ? { ...s, role: period.role, from: period.from, to: period.to } : { ...s, role: null, from: null, to: null };

const n = (c: TransferCounts | undefined, k: string) => Number(c?.[k] ?? 0);

const RAC_ROLES = ['rac', 'cpa', 'csa'];
/** A carteira RAC vem marcada quando há oportunidades pendentes e o escopo envolve a atuação como RAC. */
export const racIncludedByDefault = (scope: TransferScope, rac: TransferRacCounts | null | undefined): boolean =>
  Number(rac?.total ?? 0) > 0 && (!scope.role || RAC_ROLES.includes(scope.role.toLowerCase()));

export const racSummary = (rac: TransferRacCounts | null | undefined): string => {
  const total = Number(rac?.total ?? 0);
  return `${total} ${total === 1 ? 'oportunidade pendente' : 'oportunidades pendentes'}: ${Number(rac?.pops ?? 0)} de POPs e ${Number(rac?.checklists ?? 0)} de checklists`;
};

/** Há algo novo deste vendedor para transferir? (mesma regra do servidor) */
export const hasAnythingToTransfer = (c: TransferCounts | undefined): boolean =>
  n(c, 'atividades') > 0 || n(c, 'pendencias_total') > 0 || n(c, 'programacoes') > 0 || n(c, 'historicos_em_posse') > 0;

/** Motivo que impede confirmar, ou null quando pode. */
export const transferBlockReason = (
  preview: TransferPreview | undefined,
  originId: string | null,
  targetId: string | null,
  scope: TransferScope = EMPTY_SCOPE,
  periodConfirmed = false,
  includeRac = false,
): string | null => {
  if (!originId) return 'Escolha o vendedor de origem.';
  if (!targetId) return 'Escolha o vendedor que vai receber.';
  if (originId === targetId) return 'Origem e destino não podem ser o mesmo vendedor.';
  const invalid = scopeError(scope);
  if (invalid) return invalid;
  if (scope.role && !periodConfirmed) return 'Confirme o período de atuação no cargo selecionado.';
  if (!preview) return 'Aguarde o resumo da transferência.';
  if (!preview.enabled) return 'A transferência ainda não está habilitada.';
  // Com a carteira RAC marcada, oportunidades RAC elegíveis bastam para transferir (mesma regra do servidor).
  const racOnly = includeRac && Number(preview.rac?.total ?? 0) > 0;
  if (!hasAnythingToTransfer(preview.counts) && !racOnly) {
    return isScoped(scope)
      ? 'Não há histórico nem pendências deste vendedor no escopo selecionado.'
      : 'Não há histórico nem pendências novas deste vendedor.';
  }
  // A carteira RAC segue a regra de Oportunidades RAC: o destino precisa ser RAC ativo da filial.
  const blocked = Number(preview.rac?.bloqueadas ?? 0);
  if (includeRac && blocked > 0) {
    return `Quem vai receber não é RAC ativo da filial de ${blocked} oportunidade(s) RAC. Desmarque a carteira RAC ou ajuste o cadastro.`;
  }
  return null;
};

export const formatBRL = (v: number | string | null | undefined): string =>
  new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' }).format(Number(v ?? 0));

/** Linhas do resumo, na ordem em que o gestor confere. */
export const previewRows = (c: TransferCounts | undefined): Array<{ label: string; value: string; group: 'historico' | 'pendencias' }> => [
  { group: 'historico', label: 'Atividades no histórico', value: String(n(c, 'atividades')) },
  { group: 'historico', label: 'Clientes atendidos', value: String(n(c, 'clientes')) },
  { group: 'historico', label: 'Visitas', value: String(n(c, 'visitas')) },
  { group: 'historico', label: 'Ligações', value: String(n(c, 'ligacoes')) },
  { group: 'historico', label: 'Checklists', value: String(n(c, 'checklists')) },
  { group: 'pendencias', label: 'Negociações em aberto', value: String(n(c, 'negociacoes_abertas')) },
  { group: 'pendencias', label: 'Valor ofertado', value: formatBRL(n(c, 'valor_ofertado')) },
  { group: 'pendencias', label: 'Já vendido (fica com o autor)', value: formatBRL(n(c, 'valor_ja_vendido')) },
  { group: 'pendencias', label: 'Saldo em aberto', value: formatBRL(n(c, 'saldo_em_aberto')) },
  { group: 'pendencias', label: 'Retornos pendentes', value: String(n(c, 'retornos_pendentes')) },
  { group: 'pendencias', label: 'Atividades pendentes', value: String(n(c, 'atividades_pendentes')) },
  { group: 'pendencias', label: 'Visitas programadas', value: String(n(c, 'programacoes')) },
];

/** Venda de uma negociação transferida, como o gestor a vê para corrigir. */
export interface TransferSaleItem {
  id: string;
  produto: string;
  preco_unit: number;
  qtd_ofertada: number;
  qtd_vendida: number;
}

export interface TransferSale {
  credit_id: string;
  task_id: string;
  opportunity_id: string | null;
  client: string | null;
  client_code: string | null;
  seller_id: string;
  seller_name: string | null;
  sale_date: string;
  source: 'baseline' | 'sale';
  amount: number;
  offered: number | null;
  sold: number | null;
  items: TransferSaleItem[];
}

const cents = (v: number) => Math.round(v * 100);

/**
 * Confere uma correção antes de enviar (o servidor repete a conferência):
 * a venda corrigida nunca vira venda nova nem muda de vendedor; o total vendido
 * da negociação fica entre zero e o ofertado; havendo itens, as quantidades
 * vendidas precisam somar exatamente o novo total vendido.
 */
export const saleCorrectionCheck = (
  sale: TransferSale,
  newAmount: number,
  quantities: Record<string, number>,
): { ok: boolean; newSold: number; itemsTotal: number | null; reason: string | null } => {
  const sold = Number(sale.sold ?? 0);
  const offered = Number(sale.offered ?? 0);
  const newSold = (cents(sold) + cents(newAmount) - cents(Number(sale.amount))) / 100;
  const fail = (reason: string, itemsTotal: number | null = null) => ({ ok: false, newSold, itemsTotal, reason });
  if (!sale.opportunity_id) return fail('Esta atividade não possui negociação cadastrada.');
  if (!Number.isFinite(newAmount) || newAmount < 0) return fail('Informe o valor correto da venda.');
  if (cents(newAmount) === cents(Number(sale.amount))) return fail('O valor informado é igual ao atual.');
  if (newSold < 0 || cents(newSold) > cents(offered)) return fail('O total vendido precisa ficar entre zero e o valor ofertado.');
  if (!sale.items.length) return { ok: true, newSold, itemsTotal: null, reason: null };
  let total = 0;
  for (const it of sale.items) {
    const q = Number(quantities[it.id] ?? it.qtd_vendida);
    if (!Number.isFinite(q) || q < 0 || q > Number(it.qtd_ofertada)) return fail(`Quantidade de "${it.produto}" fora do que foi ofertado.`);
    total += cents(Number(it.preco_unit) * q);
  }
  const itemsTotal = total / 100;
  if (total !== cents(newSold)) return fail('As quantidades vendidas precisam somar o novo total vendido.', itemsTotal);
  return { ok: true, newSold, itemsTotal, reason: null };
};
