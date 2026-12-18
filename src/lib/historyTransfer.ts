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

export interface TransferPreview {
  enabled: boolean;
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

const n = (c: TransferCounts | undefined, k: string) => Number(c?.[k] ?? 0);

/** Há algo novo deste vendedor para transferir? (mesma regra do servidor) */
export const hasAnythingToTransfer = (c: TransferCounts | undefined): boolean =>
  n(c, 'atividades') > 0 || n(c, 'pendencias_total') > 0 || n(c, 'programacoes') > 0 || n(c, 'historicos_em_posse') > 0;

/** Motivo que impede confirmar, ou null quando pode. */
export const transferBlockReason = (
  preview: TransferPreview | undefined,
  originId: string | null,
  targetId: string | null,
): string | null => {
  if (!originId) return 'Escolha o vendedor de origem.';
  if (!targetId) return 'Escolha o vendedor que vai receber.';
  if (originId === targetId) return 'Origem e destino não podem ser o mesmo vendedor.';
  if (!preview) return 'Aguarde o resumo da transferência.';
  if (!preview.enabled) return 'A transferência ainda não está habilitada.';
  if (!hasAnythingToTransfer(preview.counts)) return 'Não há histórico nem pendências novas deste vendedor.';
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
