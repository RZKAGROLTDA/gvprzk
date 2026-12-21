import React from 'react';
import {useSearchParams} from 'react-router-dom';
import {Input} from '@/components/ui/input';
import {Label} from '@/components/ui/label';
import {Button} from '@/components/ui/button';
import {Select,SelectContent,SelectItem,SelectTrigger,SelectValue} from '@/components/ui/select';
import {MultiCheckFilter} from '@/components/crm/MultiCheckFilter';
import {CRM_DIVISIONAIS,divisionalOfFilial} from '@/lib/crmDivisional';
import {clientPeriod,type ClientFilters} from '@/lib/myClients';
import {formatDateDisplay} from '@/lib/utils';
import {useMyClients,useMyClientSellers} from '@/hooks/useMyClients';
import {useUserRole} from '@/hooks/useUserRole';
import {ClientDetailDialog} from './ClientDetailDialog';
export function MyClients({filiais,enabled}:{filiais:{id:string;nome:string}[];enabled:boolean}){
 const [params,setParams]=useSearchParams();const {isManager,isSupervisor}=useUserRole();const management=isManager||isSupervisor;
 const set=(patch:Record<string,string|null>)=>setParams(prev=>{const next=new URLSearchParams(prev);Object.entries(patch).forEach(([k,v])=>v===null?next.delete('mc_'+k):next.set('mc_'+k,v));return next;},{replace:true});
 const period=params.get('mc_period')||'all',search=params.get('mc_search')||'',page=Math.max(0,Number(params.get('mc_page'))||0);
 const div=params.has('mc_div')?(params.get('mc_div')||'').split(','):null,branch=params.has('mc_fil')?(params.get('mc_fil')||'').split(','):null;
 const available=filiais.filter(f=>!div||div.includes(divisionalOfFilial(f.nome)||''));
 const selected=available.filter(f=>!branch||branch.includes(f.id)).map(f=>f.id).sort();
 const f:ClientFilters={...clientPeriod(period,params.get('mc_start'),params.get('mc_end')),filialIds:management&&(div!==null||branch!==null)?selected:null,seller:management?params.get('mc_seller'):null};
 const sellers=useMyClientSellers(f.filialIds,enabled&&management);
 const q=useMyClients(f,search,page,enabled);
 const clientKey=params.get('mc_client');
 return <div className="space-y-3"><p className="text-sm text-muted-foreground">Clientes atendidos, com histórico próprio e recebido. Consulta sem alterar a produtividade ou os resultados originais.</p>
 <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4 rounded-lg border bg-card p-3"><div><Label htmlFor="mc-search">Cliente ou código</Label><Input id="mc-search" placeholder="Buscar cliente ou código…" value={search} onChange={e=>set({search:e.target.value,page:null})}/></div>
 <div><Label>Período</Label><Select value={period} onValueChange={v=>set({period:v,page:null})}><SelectTrigger aria-label="Período dos clientes"><SelectValue/></SelectTrigger><SelectContent><SelectItem value="all">Todo o histórico</SelectItem><SelectItem value="month">Mês atual</SelectItem><SelectItem value="90">Últimos 90 dias</SelectItem><SelectItem value="custom">Personalizado</SelectItem></SelectContent></Select></div>
 {management&&<><div><Label>Divisional</Label><MultiCheckFilter label="Divisional dos clientes" allLabel="Todas as divisionais" options={CRM_DIVISIONAIS.filter(d=>filiais.some(f=>divisionalOfFilial(f.nome)===d)).map(d=>({value:d,label:d}))} selected={div||CRM_DIVISIONAIS} onChange={v=>set({div:v.join(','),fil:null,seller:null,page:null})}/></div>
 <div><Label>Filial</Label><MultiCheckFilter searchable label="Filiais dos clientes" allLabel="Todas as filiais" options={available.map(f=>({value:f.id,label:f.nome}))} selected={selected} onChange={v=>set({fil:v.join(','),seller:null,page:null})}/></div>
 <div><Label>Vendedor</Label><Select value={f.seller||'all'} onValueChange={v=>set({seller:v==='all'?null:v,page:null})}><SelectTrigger aria-label="Vendedor dos clientes"><SelectValue/></SelectTrigger><SelectContent className="max-h-72"><SelectItem value="all">Todos os vendedores</SelectItem>{sellers.data?.map(s=><SelectItem key={s.id} value={s.id}>{s.name}{!s.active?' — Inativo':''}</SelectItem>)}</SelectContent></Select></div></>}
 {period==='custom'&&<><div><Label htmlFor="mc-start">De</Label><Input id="mc-start" type="date" value={params.get('mc_start')||''} onChange={e=>set({start:e.target.value,page:null})}/></div><div><Label htmlFor="mc-end">Até</Label><Input id="mc-end" type="date" value={params.get('mc_end')||''} onChange={e=>set({end:e.target.value,page:null})}/></div></>}
 <div className="flex items-end gap-2"><Button variant="outline" onClick={()=>q.refetch()}>Atualizar clientes</Button><Button variant="ghost" onClick={()=>set({search:null,period:null,start:null,end:null,div:null,fil:null,seller:null,page:null})}>Limpar filtros</Button></div></div>
 {q.isLoading?<p>Carregando clientes…</p>:q.isError?<p className="text-destructive">Não foi possível carregar os clientes. Use Atualizar clientes para tentar novamente.</p>:<><p className="text-sm text-muted-foreground">{q.data?.total||0} clientes encontrados</p><div className="space-y-2">{q.data?.rows.map(r=><button type="button" key={r.ckey} onClick={()=>set({client:r.ckey})} className="w-full rounded-lg border bg-card p-3 text-left hover:bg-muted/40"><div className="flex flex-wrap justify-between gap-2"><span className="font-semibold">{r.client_name||'Cliente sem nome'} <span className="text-xs font-normal text-muted-foreground">{r.client_code||'Sem código oficial'}</span></span><span className="text-xs text-muted-foreground">Último contato: {formatDateDisplay(r.ultimo_contato)||'—'}</span></div><div className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-sm text-muted-foreground"><span>{r.visitas} visitas</span><span>{r.ligacoes} ligações</span><span>{r.checklists} checklists</span><span>{r.pops} POPs</span>{r.recebidas>0&&<span className="text-primary">{r.recebidas} atividades recebidas</span>}</div></button>)}</div><div className="flex items-center justify-between"><p className="text-xs text-muted-foreground">Página {page+1} de {Math.max(1,Math.ceil((q.data?.total||0)/50))}</p><div className="flex gap-2"><Button size="sm" variant="outline" disabled={!page} onClick={()=>set({page:String(page-1)})}>Anterior</Button><Button size="sm" variant="outline" disabled={(page+1)*50>=(q.data?.total||0)} onClick={()=>set({page:String(page+1)})}>Próxima</Button></div></div></>}
 <ClientDetailDialog clientKey={clientKey} filters={f} onClose={()=>set({client:null,tab:null,topic:null})}/>
 </div>;
}
