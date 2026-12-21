import {clientMetrics,clientProductTotals,clientTimeline,CLIENT_TYPE,money,type ClientDetail} from '@/lib/myClients';
import {formatDateDisplay} from '@/lib/utils';
import type {ClientAiResult} from '@/lib/clientAi';
export type ClientPdfKind='onepage'|'history'|'full';
export async function myClientPdf(d:ClientDetail,kind:ClientPdfKind,period:string,ai:ClientAiResult|null=null):Promise<Blob>{
 const {jsPDF}=await import('jspdf'); const doc=new jsPDF({unit:'mm',format:'a4'}); let y=38; const m=14,w=182;
 const header=()=>{doc.setFillColor(22,101,52);doc.rect(0,0,210,30,'F');doc.setTextColor(255);doc.setFontSize(9);doc.text('GVPS | RZK',m,9);doc.setFontSize(15);doc.text(kind==='onepage'?'One Page — Resumo Executivo':kind==='history'?'Histórico de Interações':'Relatório Completo do Cliente',m,17);doc.setFontSize(8);doc.text(period,m,24);};header();
 const line=(s:string,bold=false)=>{doc.setFont('helvetica',bold?'bold':'normal');doc.setFontSize(bold?11:9);doc.setTextColor(30);const lines=doc.splitTextToSize(s,w) as string[];for(const l of lines){if(y>278){doc.addPage();header();y=38;}doc.text(l,m,y);y+=5;}y+=2;};
 const section=(s:string)=>{y+=3;line(s,true);};
 line(`${d.client?.name||'Cliente'}${d.client?.code?' · '+d.client.code:''}`,true);
 const a=clientMetrics(d);
 if(kind!=='history'){
 section('Resumo Executivo');line(`Visitas: ${a.visits} | Ligações: ${a.calls} | Checklists: ${a.checklists} | POPs: ${a.pops}`);line(`Último contato: ${formatDateDisplay(a.last)||'—'} | Frequência: ${a.frequency===null?'Sem contatos suficientes':Math.round(a.frequency)+' dias entre contatos'}`);
 line(`Vendido no período: ${money(a.periodSold)}`);line(`Negociações originadas no período — Ofertado: ${money(a.offered)} | Vendido acumulado: ${money(a.accumulated)} | Perdido: ${money(a.lost)} | Saldo: ${money(a.balance)}`);
 section('Pendências comerciais atuais (independentes do período)');line(`Atividades: ${d.pending.tasks.length} | Oportunidades RAC: ${d.pending.rac.length} | Máquinas em foco no POPS: ${d.pending.pops_focus.length}`);
 for(const p of d.pending.tasks)line(`${p.responsible_name||'Responsável'} — ${p.has_negotiation?'Saldo '+money(p.balance):''} ${p.has_return?'Retorno '+formatDateDisplay(p.next_return_date):''} ${p.next_action||''}`);
 if(kind==='onepage'){section('Principais registros (3 interações mais recentes)');for(const t of clientTimeline(d).filter(i=>i.text).slice(0,3))line(`${formatDateDisplay(t.date)} — ${t.text}`);}
 }
 if(ai&&kind!=='history'){section('Resumo com IA — fatos registrados');line(ai.executive);for(const f of ai.facts)line(f.text);section('Interpretações da IA (não são fatos registrados)');for(const f of ai.interpretations)line(f);section('Recomendações da IA');for(const f of ai.recommendations)line(f);}
 if(kind!=='onepage'){
 section('Histórico de Interações');for(const t of clientTimeline(d)){line(`${formatDateDisplay(t.date)} · ${CLIENT_TYPE[t.type]||t.type} · ${t.author||'Autor não informado'}${t.received?' · Histórico recebido':''}`,true);if(ai?.interactions.find(i=>i.id===t.id))line('Síntese da IA: '+ai.interactions.find(i=>i.id===t.id)!.summary);if(t.text)line(t.text);if(t.products)line('Produtos: '+t.products);line('Resultado: '+t.result);if(t.next)line('Próximos passos registrados: '+t.next);}
 }
 if(kind==='full'){
 section('Produtos e Negociações');for(const p of clientProductTotals(d))line(`${p.name} — Ofertado ${money(p.offered)} · Vendido ${money(p.sold)} · Perdido ${money(p.lost)} · Em negociação ${money(p.balance)}`);for(const n of d.negotiations){line(`${n.status} · ${n.author_name} · Ofertado ${money(n.ofertado)} · Vendido acumulado ${money(n.vendido)}`,true);for(const i of n.items)line(`${i.produto} — ${i.qtd_vendida} de ${i.qtd_ofertada} vendidos`);for(const c of n.credits)line(`${c.seller_name} · ${formatDateDisplay(c.sale_date)} · ${money(c.amount)}`);}
 section('Vendas no período');for(const c of d.period_sales)line(`${c.seller_name} · ${formatDateDisplay(c.sale_date)} · ${money(c.amount)}`);
 section('Oportunidades RAC');for(const r of d.rac)line(`${r.origin} · ${r.need} · ${r.stage} · ${r.responsible_name||'—'}`);
 }
 const pages=doc.getNumberOfPages();for(let i=1;i<=pages;i++){doc.setPage(i);doc.setFontSize(7);doc.setTextColor(110);doc.text(`Informações registradas no CRM · ${formatDateDisplay(new Date())} · página ${i}/${pages}`,m,291);}
 return doc.output('blob');
}
export function downloadClientPdf(blob:Blob,name:string){const url=URL.createObjectURL(blob);const a=document.createElement('a');a.href=url;a.download=name;document.body.appendChild(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),30000);}
