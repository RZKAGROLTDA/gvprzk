import { formatDateToLocal, parseLocalDate } from '@/lib/utils';
export interface ClientFilters { start: string | null; end: string | null; filialIds: string[] | null; seller: string | null }
export interface ClientRow { ckey: string; client_name: string; client_code: string | null; oficial: boolean; visitas: number; ligacoes: number; checklists: number; atividades: number; pops: number; recebidas: number; ultimo_contato: string | null; ultimo_pop: string | null }
export interface Credit { seller_name: string; amount: number; sale_date: string; source: string }
export interface ClientProduct { name: string; category: string; selected: boolean; quantity: number; price: number; observations: string; response_status: string; response_notes: string }
export interface Interaction { id: string; task_type: string; start_date: string; created_at: string; filial: string; property: string; status: string; author_name: string; received: boolean; holder_name: string; observations: string; prospect_notes: string; justification: string; family_product: string; sales_type: string; sales_value: number; partial_sales_value: number; has_opportunity: boolean; next_action: string; next_action_date: string; products: ClientProduct[]; task_credits: Credit[]; followups: { activity_date: string; next_return_date: string; return_notes: string; status: string; notes: string }[] }
export interface Negotiation { id: string; task_id: string; status: string; ofertado: number; vendido: number; task_date: string; author_name: string; items: { produto: string; qtd_ofertada: number; qtd_vendida: number; subtotal_ofertado: number; subtotal_vendido: number; preco_unit: number }[]; credits: Credit[] }
export interface PopExecution { id: string; machine_id: string; executed_on: string; executed_at: string; service: string; os_number: string; model: string; serial: string; filial: string; executed_by_name: string; rac_id: string }
export interface RacItem { id: string; origin: string; need: string; family: string; stage: string; responsible_name: string; filial: string; machine_model: string; machine_serial: string; created_at: string }
export interface ClientDetail { client: { key: string; name: string; code: string | null; oficial: boolean } | null; interactions: Interaction[]; negotiations: Negotiation[]; period_sales: (Credit & { task_id: string; opportunity_id: string })[]; pops: PopExecution[]; rac: RacItem[]; pending: { tasks: { task_id: string; responsible_name: string; start_date: string; has_negotiation: boolean; negotiations: number; balance: number; has_return: boolean; next_return_date: string; has_open_task: boolean; next_action: string; next_action_date: string }[]; rac: RacItem[]; pops_focus: { id: string; model: string; serial: string; filial: string; program: string }[] } }
export const CLIENT_TYPE: Record<string,string> = { visita: 'Visita', prospection: 'Visita', technical_visit: 'Visita Técnica', ligacao: 'Ligação', checklist: 'Checklist', pop: 'POP executado' };
export const money = (v: number) => Number(v || 0).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
export function clientPeriod(value: string, start?: string, end?: string): {start: string | null; end: string | null} {
  if (value === 'all') return {start: null, end: null};
  if (value === 'custom') return {start: start || null, end: end || null};
  const now = new Date(); const from = new Date(now.getFullYear(), now.getMonth(), 1);
  if (value === '90') from.setTime(now.getTime() - 90 * 86400000);
  return {start: formatDateToLocal(from), end: formatDateToLocal(now)};
}
export function clientMetrics(d: ClientDetail) {
  const interactions = [...new Map(d.interactions.map(i => [i.id,i])).values()];
  const neg = [...new Map(d.negotiations.map(i => [i.id,i])).values()];
  let offered = 0, accumulated = 0, lost = 0, balance = 0;
  for (const n of neg) { offered += Number(n.ofertado||0); accumulated += Number(n.vendido||0); const rest = Math.max(Number(n.ofertado||0)-Number(n.vendido||0),0); if(n.status==='Venda Perdida') lost+=rest; else if (n.status==='Prospect'||n.status==='Venda Parcial') balance+=rest; }
  for (const i of interactions.filter(i=>!i.has_opportunity)) { const offer=Number(i.sales_value||0), sold=i.sales_type==='ganho'?offer:i.sales_type==='parcial'?Number(i.partial_sales_value||0):0; offered+=offer; accumulated+=sold; if(i.sales_type==='perdido')lost+=offer; if(i.sales_type==='prospect'||i.sales_type==='parcial')balance+=Math.max(offer-sold,0); }
  const dates=[...new Set(interactions.map(i=>i.start_date).filter(Boolean))].sort();
  const span = dates.length>1 ? Math.round((parseLocalDate(dates.at(-1)).getTime()-parseLocalDate(dates[0]).getTime())/86400000)/(dates.length-1) : null;
  return {visits:interactions.filter(i=>['visita','prospection','technical_visit'].includes(i.task_type)).length,calls:interactions.filter(i=>i.task_type==='ligacao').length,checklists:interactions.filter(i=>i.task_type==='checklist').length,pops:d.pops.length,last:dates.at(-1)||null,frequency:span,offered,accumulated,lost,balance,periodSold:d.period_sales.reduce((sum,c)=>sum+Number(c.amount||0),0)};
}
export interface TimelineItem { id: string; type: string; date: string; author: string; received: boolean; text: string; products: string; result: string; next: string; taskId: string | null }
export function clientTimeline(d: ClientDetail, term='', type='all'): TimelineItem[] {
  const list: TimelineItem[] = d.interactions.map(i=>({id:i.id,type:i.task_type,date:i.start_date,author:i.author_name,received:i.received,text:[i.observations,i.prospect_notes,i.justification,...i.products.map(p=>p.response_notes),...i.followups.map(f=>f.return_notes)].filter(Boolean).join('\n'),products:i.products.filter(p=>p.selected).map(p=>p.name).join(', '),result:i.sales_type||i.status,next:[i.next_action,...i.followups.filter(f=>f.status==='pendente').map(f=>f.return_notes)].filter(Boolean).join('\n'),taskId:i.id}));
  list.push(...d.pops.map(p=>({id:p.id,type:'pop',date:p.executed_on,author:p.executed_by_name,received:false,text:[p.service,p.model,p.serial,p.os_number&&`OS ${p.os_number}`].filter(Boolean).join(' · '),products:'',result:'Executado',next:'',taskId:null})));
  const q=term.trim().toLocaleLowerCase('pt-BR');
  return [...new Map(list.map(i=>[i.id,i])).values()].filter(i=>(type==='all'||i.type===type||type==='visita'&&i.type==='prospection')&&(!q||[i.text,i.products,i.next].join(' ').toLocaleLowerCase('pt-BR').includes(q))).sort((a,b)=>b.date.localeCompare(a.date)||a.id.localeCompare(b.id));
}
/** Valores por produto apenas dos itens negociados, sem repetir a atividade nem atribuir venda parcial sem item. */
export function clientProductTotals(d:ClientDetail) {
 const totals=new Map<string,{name:string;offered:number;sold:number;lost:number;balance:number}>();
 for(const n of new Map(d.negotiations.map(n=>[n.id,n])).values())for(const item of n.items){
  const key=item.produto.trim().toLocaleLowerCase('pt-BR');const t=totals.get(key)||{name:item.produto,offered:0,sold:0,lost:0,balance:0};
  const offered=Number(item.subtotal_ofertado||Number(item.preco_unit||0)*Number(item.qtd_ofertada||0)),sold=Number(item.subtotal_vendido||0),rest=Math.max(offered-sold,0);
  t.offered+=offered;t.sold+=sold;if(n.status==='Venda Perdida')t.lost+=rest;else if(n.status==='Prospect'||n.status==='Venda Parcial')t.balance+=rest;totals.set(key,t);
 }
 return [...totals.values()].sort((a,b)=>a.name.localeCompare(b.name,'pt-BR'));
}
