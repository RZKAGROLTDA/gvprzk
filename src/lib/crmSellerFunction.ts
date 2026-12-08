/**
 * Função comercial do colaborador nos filtros do CRM (não é cargo de permissão).
 * Base: profiles.role (cadastro operacional) + filial Tele Vendas => "Televendas".
 */
export type SellerFunction = 'televendas' | 'consultor' | 'consultor_tecnico' | 'rac' | 'cpa' | 'csa' | 'cep' | 'supervisor' | 'gerente' | 'outra';

export const SELLER_FUNCTION_LABELS: Record<SellerFunction, string> = {
  consultor: 'Consultor', rac: 'RAC', televendas: 'Televendas', cpa: 'CPA', csa: 'CSA', cep: 'CEP',
  consultor_tecnico: 'Consultor Técnico', supervisor: 'Supervisor', gerente: 'Gerente', outra: 'Outras',
};
export const SELLER_FUNCTION_ORDER = Object.keys(SELLER_FUNCTION_LABELS) as SellerFunction[];

const isTeleVendas = (nome?: string | null) =>
  !!nome && /tele\s*vendas/.test(nome.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase());

export const sellerFunctionOf = (role: string | null | undefined, filialNome?: string | null): SellerFunction => {
  if (isTeleVendas(filialNome)) return 'televendas';
  const normalized = (role ?? '').toLowerCase().trim();
  // O servidor já devolve a função operacional classificada (inclui vínculo adicional com Tele Vendas).
  if (normalized in SELLER_FUNCTION_LABELS) return normalized as SellerFunction;
  switch (normalized) {
    case 'consultant': case 'sales_consultant': return 'consultor';
    case 'technical_consultant': return 'consultor_tecnico';
    case 'rac': return 'rac';
    case 'cpa': return 'cpa';
    case 'csa': return 'csa';
    case 'cep': return 'cep';
    case 'supervisor': return 'supervisor';
    case 'manager': case 'admin': return 'gerente';
    default: return 'outra';
  }
};
