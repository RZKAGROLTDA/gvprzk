import { formatDateToLocal, parseLocalDate } from '@/lib/utils';
import type { ClientDetail } from '@/lib/myClients';

/** Resumo Comercial Automático: só regras fixas sobre os registros existentes, sem IA. */
export const OTHER_TOPIC = 'outros';
const norm = (s: unknown) => String(s ?? '').toLocaleLowerCase('pt-BR').normalize('NFD').replace(/[\u0300-\u036f]/g, '');
// Palavra inteira (singular, plural e variações), sem lookbehind para funcionar em navegadores antigos.
const rule = (p: string) => new RegExp(`(?:^|[^a-z0-9])(?:${p})(?![a-z0-9])`);
const TOPICS: { key: string; label: string; match: RegExp }[] = [
  { key: 'lubrificantes', label: 'Lubrificantes e análise de óleo', match: rule('lubrific\\w*|oleos?|graxas?|analises? de oleo|plus[- ]?50|hy[- ]?gard|fluidos?|cool[- ]?gard') },
  { key: 'filtros', label: 'Filtros', match: rule('filtros?|filtrantes?') },
  { key: 'manutencao', label: 'Manutenção, revisões e inspeções', match: rule('manutenc\\w*|preventiv\\w*|corretiv\\w*|revis(?:ao|oes|ar|ado|ada)|inspec\\w*|reparos?|consertos?|oficina|checklists?') },
  { key: 'desgaste', label: 'Peças de desgaste', match: rule('pecas? de desgaste|desgast\\w*|facas?|navalhas?|laminas?|correias?|rolamentos?|correntes?|esteiras?') },
  { key: 'plantio', label: 'Plantio', match: rule('plantio|plantadeiras?|plantadoras?|semeadoras?|semeadura') },
  { key: 'colheita', label: 'Colheita', match: rule('colheitas?|colheitadeiras?|colhedoras?|plataformas?|draper') },
  { key: 'pulverizacao', label: 'Pulverização', match: rule('pulveriz\\w*|bicos?|pontas? de pulverizacao') },
  { key: 'pneus', label: 'Pneus e baterias', match: rule('pneus?|baterias?|camaras? de ar') },
  { key: 'precisao', label: 'Agricultura de precisão e conectividade', match: rule('agricultura de precisao|precisao|conectividade|operations center|ops center|jd ?link|starfire|receptor(?:es)?|piloto automatico|autotrac|telemetria|licencas?|ativac(?:ao|oes)') },
  { key: 'digital', label: 'Seedz, PUK, CSC e Shop.Deere', match: rule('seedz|puk|csc|shop\\.? ?deere') },
  { key: 'orcamentos', label: 'Orçamentos, propostas e negociações', match: rule('orcament\\w*|propostas?|negociac\\w*|cotac\\w*') },
  { key: 'precos', label: 'Preços, descontos e concorrência', match: rule('precos?|descontos?|concorren\\w*|condic(?:ao|oes) comercia(?:l|is)|pagamentos?|parcel\\w*|financiamentos?|promoc\\w*|caro|barato') },
  { key: 'estoque', label: 'Estoque, prazos e entregas', match: rule('estoques?|disponibilidade|disponive(?:l|is)|indisponive(?:l|is)|prazos?|entregas?|entregue|fretes?|em falta') },
  { key: 'atendimento', label: 'Atendimento, suporte e garantias', match: rule('atendimentos?|suporte|reclamac\\w*|garantias?|insatisf\\w*|assistencia') },
  { key: 'safra', label: 'Planejamento de safra e compras', match: rule('safras?|safrinha|planejamento|pre[- ]?safra|compras?') },
];
// Categorias cadastradas dos produtos (em inglês no cadastro) viram o termo usado pelas regras.
const CATEGORY_WORD: Record<string, string> = { oils: 'oleo', lubricants: 'lubrificante', greases: 'graxa', tires: 'pneu', batteries: 'bateria' };
export const topicLabel = (key: string) => key === OTHER_TOPIC ? 'Outros' : TOPICS.find(t => t.key === key)?.label || key;
export const topicsOf = (text: string): string[] => { const n = norm(text); const hit = TOPICS.filter(t => t.match.test(n)).map(t => t.key); return hit.length ? hit : [OTHER_TOPIC]; };
export interface TopicCount { key: string; label: string; count: number }
/** Assuntos por interação: cadastro (família, categoria, produtos oferecidos e itens negociados) e palavras-chave do texto registrado. Cada interação conta uma vez por assunto. */
export function clientTopics(d: ClientDetail): { list: TopicCount[]; byId: Map<string, string[]> } {
  const byId = new Map<string, string[]>();
  const items = new Map<string, string[]>();
  for (const n of new Map(d.negotiations.map(n => [n.id, n])).values()) items.set(n.task_id, [...(items.get(n.task_id) || []), ...(n.items || []).map(i => i.produto)]);
  for (const i of d.interactions) {
    if (byId.has(i.id)) continue;
    const offered = (i.products || []).filter(p => p.selected);
    byId.set(i.id, topicsOf([i.task_type === 'checklist' ? 'checklist' : '', i.family_product, ...offered.flatMap(p => [p.name, CATEGORY_WORD[p.category], p.observations, p.response_notes]), ...(items.get(i.id) || []), i.observations, i.prospect_notes, i.justification, i.next_action, ...(i.followups || []).flatMap(f => [f.notes, f.return_notes])].filter(Boolean).join(' \n ')));
  }
  for (const p of d.pops) if (!byId.has(p.id)) byId.set(p.id, topicsOf(p.service || ''));
  const count = new Map<string, number>();
  for (const keys of byId.values()) for (const k of keys) count.set(k, (count.get(k) || 0) + 1);
  const list = [...count].map(([key, n]) => ({ key, label: topicLabel(key), count: n })).sort((a, b) => Number(a.key === OTHER_TOPIC) - Number(b.key === OTHER_TOPIC) || b.count - a.count || a.label.localeCompare(b.label, 'pt-BR'));
  return { list, byId };
}
/** Barra de distribuição só quando Vendido + Em negociação + Perdido fecham com o Ofertado (mesma base). */
export function clientDistribution(a: { offered: number; accumulated: number; balance: number; lost: number }) {
  if (!(a.offered > 0) || Math.abs(a.accumulated + a.balance + a.lost - a.offered) > 0.01) return null;
  const pct = (v: number) => Math.round(v / a.offered * 1000) / 10;
  return [{ key: 'sold', label: 'Vendido', value: a.accumulated, pct: pct(a.accumulated) }, { key: 'open', label: 'Em negociação', value: a.balance, pct: pct(a.balance) }, { key: 'lost', label: 'Perdido', value: a.lost, pct: pct(a.lost) }];
}
const VISIT = ['visita', 'prospection', 'technical_visit'];
/** Pontos de atenção. Dias sem visita só é informado quando o período consultado chega até hoje. */
export function clientAttention(d: ClientDetail, periodEnd: string | null, today = formatDateToLocal(new Date())) {
  const last = d.interactions.filter(i => VISIT.includes(i.task_type) && i.start_date).map(i => i.start_date).sort().at(-1) || null;
  const current = !periodEnd || periodEnd >= today;
  const tasks = [...new Map(d.pending.tasks.map(t => [t.task_id, t])).values()];
  const open = tasks.filter(t => t.has_negotiation && Number(t.balance) > 0);
  return {
    lastVisit: last,
    daysWithoutVisit: current && last ? Math.max(0, Math.round((parseLocalDate(today).getTime() - parseLocalDate(last).getTime()) / 86400000)) : null,
    noVisit: current && !last,
    overdueReturns: tasks.filter(t => t.has_return && t.next_return_date && t.next_return_date.slice(0, 10) < today).length,
    openNegotiations: open.length,
    openBalance: open.reduce((s, t) => s + Number(t.balance || 0), 0),
    racPending: new Set(d.pending.rac.map(r => r.id)).size,
  };
}
const names = (list: (string | null | undefined)[]) => { const u = [...new Set(list.map(s => (s || '').trim()).filter(Boolean))]; return u.length > 2 ? `${u.slice(0, 2).join(', ')} +${u.length - 2}` : u.join(', ') || '—'; };
export const clientHeader = (d: ClientDetail) => ({ filial: names([...d.interactions.map(i => i.filial), ...d.pops.map(p => p.filial)]), seller: names(d.interactions.map(i => i.holder_name || i.author_name)) });
