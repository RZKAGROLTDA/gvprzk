/**
 * Pipeline RAC — regras puras (dois níveis: Oportunidade RAC → Negócio CRM).
 * Cada oportunidade tem resultado próprio; o valor financeiro pertence ao negócio
 * e é contado uma única vez, mesmo quando o negócio atende várias oportunidades.
 */
export type RacOrigin = 'pop' | 'checklist';
export type RacStage = 'nova' | 'em_atendimento' | 'em_negociacao' | 'realizada' | 'perdida';
export type VisitOutcome = 'nao_trabalhada' | 'em_atendimento' | 'negociacao' | 'realizada' | 'perdida';
export type BusinessStatus = 'prospect' | 'venda_total' | 'venda_parcial' | 'venda_perdida';

export interface RacOpportunity {
  id: string; clientCode: string; clientName: string; filial: string;
  machine: string; serial: string; origin: RacOrigin;
  need: string; family: string; technical: string; // técnica só informativa
  stage: RacStage; businessId: string | null; revisited: boolean;
  /** Saldo em aberto quando atendida parcialmente. */
  openBalanceNote?: string | null; lossReason?: string | null;
  sourceReference?: string;
}
export interface RacBusiness {
  id: string; clientCode: string; title: string; status: BusinessStatus;
  offered: number; sold: number; lost: number; visitId: string;
}
export interface VisitLine { opportunityId: string; outcome: VisitOutcome; businessId?: string | null; partial?: boolean; lossReason?: string }

export const OPEN_STAGES: RacStage[] = ['nova', 'em_atendimento', 'em_negociacao'];
export const isConcluded = (s: RacStage) => s === 'realizada' || s === 'perdida';

/** Aplica o resultado de uma única visita. Não trabalhada mantém a oportunidade como estava. */
export function applyVisit(opps: RacOpportunity[], lines: VisitLine[]): RacOpportunity[] {
  const byId = new Map(lines.map((l) => [l.opportunityId, l]));
  return opps.map((o) => {
    const l = byId.get(o.id);
    if (!l || l.outcome === 'nao_trabalhada') return o;
    const base = { ...o, revisited: true, businessId: l.businessId ?? o.businessId };
    switch (l.outcome) {
      case 'em_atendimento': return { ...base, stage: 'em_atendimento' };
      case 'negociacao': return { ...base, stage: 'em_negociacao' };
      case 'perdida':
        if (!l.lossReason?.trim()) throw new Error('Informe o motivo da perda');
        return { ...base, stage: 'perdida', lossReason: l.lossReason };
      case 'realizada':
        // Parcial: a necessidade segue aberta com saldo até a conclusão definitiva.
        return l.partial
          ? { ...base, stage: 'em_negociacao', openBalanceNote: 'Saldo restante em aberto' }
          : { ...base, stage: 'realizada', openBalanceNote: null };
    }
  });
}

/** Calls change commercial progress only; scheduling changes neither progress nor revisits. */
export function applyRacContact(opps: RacOpportunity[], lines: VisitLine[], action: 'call' | 'visit' | 'schedule'): RacOpportunity[] {
  if (action === 'schedule') return opps;
  const updated = applyVisit(opps, lines);
  return action === 'visit' ? updated : updated.map((o, index) => ({ ...o, revisited: opps[index]?.revisited ?? false }));
}


export function racOriginEligible(origin: RacOrigin, technical: string, need: string, serviced = false): boolean {
  if (origin === 'pop') return serviced;
  return ['atencao', 'nao_conforme'].includes(technical) && need.trim().toLocaleLowerCase('pt-BR') !== 'limpeza geral';
}

/** Keep the full selection intact when a scheduled visit becomes an activity. */
export function racContactContext(opps: RacOpportunity[], ids: readonly string[]) {
  const selected = ids.map(id => opps.find(o => o.id === id));
  if (!selected.length || selected.some(o => !o)) throw new Error('Selecione oportunidades válidas');
  const linked = selected.filter((o): o is RacOpportunity => !!o);
  const first = linked[0];
  if (!first || linked.some(o => o.clientCode !== first.clientCode || o.filial !== first.filial)) {
    throw new Error('Selecione oportunidades do mesmo cliente e filial');
  }
  return { clientCode: first.clientCode, clientName: first.clientName, filial: first.filial, opportunities: linked };
}

export interface RacIndicators {
  clientsTotal: number; clientsRevisited: number; clientsPending: number; clientsPct: number;
  machinesTotal: number; machinesRevisited: number; machinesPending: number; machinesPct: number;
  total: number; worked: number; open: number; concluded: number; won: number; lost: number;
  soldValue: number; lostValue: number; conclusionPct: number; conversionPct: number;
}
const pct = (a: number, b: number) => (b > 0 ? Math.round((a / b) * 1000) / 10 : 0);

export function computeIndicators(opps: RacOpportunity[], businesses: RacBusiness[]): RacIndicators {
  const clients = new Map<string, boolean>();
  const machines = new Map<string, boolean>();
  for (const o of opps) {
    clients.set(o.clientCode, (clients.get(o.clientCode) ?? false) || o.revisited);
    const mk = `${o.clientCode}|${o.serial}`; // máquina conta uma vez, mesmo com POP e checklist
    machines.set(mk, (machines.get(mk) ?? false) || o.revisited);
  }
  const cr = [...clients.values()].filter(Boolean).length;
  const mr = [...machines.values()].filter(Boolean).length;
  const won = opps.filter((o) => o.stage === 'realizada').length;
  const lost = opps.filter((o) => o.stage === 'perdida').length;
  const worked = opps.filter((o) => o.stage !== 'nova').length;
  const linked = new Set(opps.map((o) => o.businessId).filter(Boolean));
  const biz = businesses.filter((b) => linked.has(b.id)); // cada negócio uma vez
  return {
    clientsTotal: clients.size, clientsRevisited: cr, clientsPending: clients.size - cr, clientsPct: pct(cr, clients.size),
    machinesTotal: machines.size, machinesRevisited: mr, machinesPending: machines.size - mr, machinesPct: pct(mr, machines.size),
    total: opps.length, worked, open: opps.length - won - lost, concluded: won + lost, won, lost,
    soldValue: biz.reduce((s, b) => s + b.sold, 0), lostValue: biz.reduce((s, b) => s + b.lost, 0),
    conclusionPct: pct(won + lost, opps.length), conversionPct: pct(won, won + lost),
  };
}

/** Quem pode ver o menu Oportunidades RAC: RAC (= CPA/CSA), supervisor, gerente e administrador. */
export const RAC_PIPELINE_ROLES = ['rac', 'cpa', 'csa', 'supervisor', 'manager', 'admin'] as const;
export function canAccessRacPipeline(roles: readonly string[]): boolean {
  return roles.some((r) => (RAC_PIPELINE_ROLES as readonly string[]).includes(String(r).toLowerCase()));
}
