import React,{Suspense,useState} from 'react';
import {useQuery} from '@tanstack/react-query';
import {Dialog,DialogContent,DialogHeader,DialogTitle,DialogDescription} from '@/components/ui/dialog';
import {Tabs,TabsList,TabsTrigger,TabsContent} from '@/components/ui/tabs';
import {Button} from '@/components/ui/button';
import {Input} from '@/components/ui/input';
import {Select,SelectContent,SelectItem,SelectTrigger,SelectValue} from '@/components/ui/select';
import {Badge} from '@/components/ui/badge';
import {useMyClientDetail} from '@/hooks/useMyClients';
import {clientMetrics,clientProductTotals,clientTimeline,CLIENT_TYPE,money,type ClientFilters,type ClientDetail} from '@/lib/myClients';
import {formatDateDisplay} from '@/lib/utils';
import {ReceivedHistoryBadge} from '@/components/history/ReceivedHistoryBadge';
import {myClientPdf,downloadClientPdf,type ClientPdfKind} from '@/lib/myClientPdf';
import {fetchTaskForReport} from '@/lib/fetchTaskForReport';
import {supabase} from '@/integrations/supabase/client';
import {mapSupabaseTaskToTask} from '@/lib/taskMapper';
import {fetchTaskMedia} from '@/lib/taskMedia';
import {toast} from 'sonner';
import {ClientAiPanel} from './ClientAiPanel';
import type {ClientAiResult} from '@/lib/clientAi';
const FormVisualization=React.lazy(()=>import('@/components/FormVisualization').then(m=>({default:m.FormVisualization})));
export function ClientDetailDialog({clientKey,filters,onClose}:{clientKey:string|null;filters:ClientFilters;onClose:()=>void}){
 const q=useMyClientDetail(clientKey,filters);
 return <Dialog open={!!clientKey} onOpenChange={o=>!o&&onClose()}><DialogContent style={{width:'min(95vw, 64rem)',maxWidth:'95vw',gridTemplateColumns:'minmax(0, 1fr)'}} className="w-[95vw] min-w-0 max-w-5xl [&>*]:min-w-0 max-h-[92vh] overflow-y-auto"><DialogHeader><DialogTitle>{q.data?.client?.name||'Cliente'}</DialogTitle><DialogDescription>{q.data?.client?.code||'Sem código oficial'} · {filters.start?formatDateDisplay(filters.start):'Todo o histórico'}{filters.end?' a '+formatDateDisplay(filters.end):''}</DialogDescription></DialogHeader>{q.isLoading?<p>Carregando histórico do cliente…</p>:q.isError?<div><p className="text-destructive">Não foi possível carregar o cliente.</p><Button onClick={()=>q.refetch()}>Tentar novamente</Button></div>:q.data?.client?<Detail key={clientKey} d={q.data} filters={filters}/>:<p>Nenhum registro disponível neste escopo.</p>}</DialogContent></Dialog>;
}
function Detail({d,filters}:{d:ClientDetail;filters:ClientFilters}){
 const [term,setTerm]=useState(''),[type,setType]=useState('all'),[original,setOriginal]=useState<{id:string;received:boolean}|null>(null),[pdf,setPdf]=useState<{blob:Blob;kind:ClientPdfKind}|null>(null),[preparing,setPreparing]=useState(false);
 const [ai,setAi]=useState<ClientAiResult|null>(null);
 const a=clientMetrics(d),timeline=clientTimeline(d,term,type);
 const period=filters.start?`${formatDateDisplay(filters.start)} a ${formatDateDisplay(filters.end)}`:'Todo o histórico';
 const exportPdf=async(kind:ClientPdfKind)=>{setPreparing(true);try{setPdf({blob:await myClientPdf(d,kind,period,ai),kind});}catch{toast.error('Não foi possível preparar o PDF.');}finally{setPreparing(false);}};
 return <div className="space-y-4">
 <div className="flex flex-wrap gap-2">{(['onepage','history','full'] as const).map((k,i)=><Button key={k} size="sm" variant="outline" disabled={preparing} onClick={()=>exportPdf(k)}>{['One Page — PDF','Histórico — PDF','Relatório completo — PDF'][i]}</Button>)}{pdf&&<Button size="sm" onClick={()=>downloadClientPdf(pdf.blob,`cliente-${d.client?.code||'sem-codigo'}-${pdf.kind}.pdf`)}>Baixar PDF preparado</Button>}</div>
 <Tabs defaultValue="summary"><TabsList className="flex w-full h-auto flex-wrap justify-start"><TabsTrigger value="summary">Resumo Executivo</TabsTrigger><TabsTrigger value="history">Histórico de Interações</TabsTrigger><TabsTrigger value="products">Produtos e Negociações</TabsTrigger></TabsList>
 <TabsContent value="summary" className="space-y-4"><p className="text-xs text-muted-foreground">Histórico próprio e recebido para consulta. Estes números não alteram os indicadores de produtividade.</p>
 <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">{[['Visitas',a.visits],['Ligações',a.calls],['Checklists',a.checklists],['POPs executados',a.pops]].map(([label,v])=><div key={label} className="rounded-lg border p-3"><p className="text-xs text-muted-foreground">{label}</p><p className="text-xl font-semibold">{v}</p></div>)}</div>
 <p className="text-sm">Último contato: {formatDateDisplay(a.last)||'—'} · Frequência: {a.frequency===null?'Sem contatos suficientes':`${Math.round(a.frequency)} dias entre contatos`}</p>
 <div className="rounded-lg border bg-muted/30 p-3"><p className="text-sm font-medium">Vendido no período</p><p className="text-2xl font-semibold text-primary">{money(a.periodSold)}</p><p className="text-xs text-muted-foreground">Pelas datas comerciais, sem somar novamente o valor acumulado das negociações.</p></div>
 <h3 className="font-semibold">Negociações originadas no período</h3><div className="grid grid-cols-2 sm:grid-cols-4 gap-2">{[['Ofertado',a.offered],['Vendido acumulado',a.accumulated],['Perdido',a.lost],['Saldo em negociação',a.balance]].map(([label,v])=><div key={label} className="rounded border p-3"><p className="text-xs text-muted-foreground">{label}</p><p className="font-semibold">{money(Number(v))}</p></div>)}</div>
 <h3 className="font-semibold">Pendências comerciais atuais</h3><p className="text-xs text-muted-foreground">Independentes do período; somente do responsável atual, dentro das filiais e do vendedor selecionados.</p>
 {d.pending.tasks.map(p=><div key={p.task_id} className="rounded border p-3 text-sm">{p.responsible_name}{p.has_negotiation&&` · Saldo ${money(p.balance)}`}{p.has_return&&` · Retorno ${formatDateDisplay(p.next_return_date)}`}{p.next_action&&` · ${p.next_action}`}</div>)}
 <p className="text-sm">RAC pendentes: {d.pending.rac.length} · Máquinas em foco no POPS: {d.pending.pops_focus.length}</p>{d.pending.rac.map(r=><p key={r.id} className="text-sm">{r.need} · {r.stage} · {r.responsible_name||'—'}</p>)}
 <ClientAiPanel clientKey={d.client!.key} filters={filters} onResult={setAi} ready/>
 </TabsContent>
 <TabsContent value="history" className="space-y-3"><div className="flex flex-col sm:flex-row gap-2"><Input aria-label="Filtrar histórico por assunto" placeholder="Buscar assunto nos registros…" value={term} onChange={e=>setTerm(e.target.value)}/><Select value={type} onValueChange={setType}><SelectTrigger className="sm:w-52" aria-label="Tipo de interação"><SelectValue/></SelectTrigger><SelectContent><SelectItem value="all">Todos os tipos</SelectItem>{Object.entries(CLIENT_TYPE).filter(([k])=>k!=='prospection').map(([k,label])=><SelectItem key={k} value={k}>{label}</SelectItem>)}</SelectContent></Select></div><p className="text-xs text-muted-foreground">{timeline.length} interações no período selecionado</p>
 {timeline.map(t=><article key={t.id} className="rounded-lg border p-3 space-y-2"><div className="flex flex-wrap items-center gap-2"><span className="font-medium">{CLIENT_TYPE[t.type]||t.type}</span><span className="text-sm text-muted-foreground">{formatDateDisplay(t.date)} · {t.author||'Autor não informado'}</span>{t.received&&<ReceivedHistoryBadge author={t.author}/>}</div>{ai?.interactions.find(i=>i.id===t.id)&&<p className="text-sm"><span className="text-xs text-muted-foreground">Síntese da IA: </span>{ai.interactions.find(i=>i.id===t.id)?.summary}</p>}<p className="text-sm whitespace-pre-wrap break-words">{t.text||'Sem observações registradas.'}</p>{t.products&&<p className="text-sm">Produtos: {t.products}</p>}<p className="text-xs text-muted-foreground">Resultado registrado: {t.result||'—'}</p>{t.next&&<p className="text-sm whitespace-pre-wrap">Próximos passos registrados: {t.next}</p>}{t.taskId&&<Button size="sm" variant="outline" onClick={()=>setOriginal({id:t.taskId!,received:t.received})}>Abrir atividade original</Button>}</article>)}{!timeline.length&&<p>Nenhuma interação com estes filtros.</p>}
 </TabsContent>
 <TabsContent value="products" className="space-y-3"><h3 className="font-semibold">Produtos e famílias oferecidos</h3><div className="flex flex-wrap gap-2">{[...new Set(d.interactions.flatMap(i=>[i.family_product,...i.products.filter(p=>p.selected).map(p=>p.name)]).filter(Boolean))].map(p=><Badge key={p} variant="outline">{p}</Badge>)}</div>
 {clientProductTotals(d).map(p=><div key={p.name} className="rounded border p-3 text-sm"><p className="font-semibold">{p.name}</p>Ofertado {money(p.offered)} · Vendido {money(p.sold)} · Perdido {money(p.lost)} · Em negociação {money(p.balance)}</div>)}
 {d.negotiations.map(n=><div key={n.id} className="rounded border p-3 space-y-2"><p className="font-medium">{n.status} · {n.author_name}</p><p className="text-sm">Ofertado {money(n.ofertado)} · Vendido acumulado {money(n.vendido)} · Saldo {money(n.status==='Prospect'||n.status==='Venda Parcial'?Math.max(n.ofertado-n.vendido,0):0)}</p>{n.items.map((i,k)=><p key={k} className="text-sm">{i.produto} · {i.qtd_vendida} de {i.qtd_ofertada} vendidos · {money(i.subtotal_vendido)}</p>)}{n.credits.map((c,k)=><p key={k} className="text-xs text-muted-foreground">{c.seller_name} · {formatDateDisplay(c.sale_date)} · {money(c.amount)}</p>)}</div>)}
 <h3 className="font-semibold">Vendas no período, por vendedor</h3>{d.period_sales.map((c,k)=><p key={k} className="text-sm">{c.seller_name} · {formatDateDisplay(c.sale_date)} · {money(c.amount)}</p>)}{!d.negotiations.length&&<p className="text-sm text-muted-foreground">Sem negociação vinculada originada no período.</p>}
 </TabsContent></Tabs>
 <Original item={original} onClose={()=>setOriginal(null)}/>
 </div>;
}
function Original({item,onClose}:{item:{id:string;received:boolean}|null;onClose:()=>void}){
 const q=useQuery({queryKey:['my-client-original',item],enabled:!!item,staleTime:5*60*1000,refetchOnWindowFocus:false,queryFn:async()=>{if(!item!.received)return fetchTaskForReport(item!.id,{strict:true,filialId:null});const {data,error}=await supabase.rpc('get_received_history_detail',{p_task_id:item!.id});if(error)throw error;const d=data as unknown as {task:Record<string,unknown>;products:unknown[]};const media=await fetchTaskMedia(item!.id);if(!media.ok)throw new Error('Anexos indisponíveis');return mapSupabaseTaskToTask({...d.task,products:d.products,photos:media.photos,documents:media.documents,technical_visit_data:media.technicalVisitData});}});
 if(!item)return null;
 if(q.data)return <Suspense fallback={<p>Carregando atividade…</p>}><FormVisualization task={q.data} isOpen onClose={onClose}/></Suspense>;
 return <Dialog open onOpenChange={o=>!o&&onClose()}><DialogContent><DialogTitle>Atividade original</DialogTitle><DialogDescription>{q.isError?'Não foi possível carregar a atividade completa e seus anexos.':'Carregando atividade completa e anexos…'}</DialogDescription>{q.isError&&<Button onClick={()=>q.refetch()}>Tentar novamente</Button>}</DialogContent></Dialog>;
}
