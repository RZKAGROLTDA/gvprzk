import React,{useEffect,useState} from 'react';
import {Button} from '@/components/ui/button';
import {supabase} from '@/integrations/supabase/client';
import type {ClientFilters} from '@/lib/myClients';
import {clientArgs} from '@/hooks/useMyClients';
import type {ClientAiResult} from '@/lib/clientAi';
export function ClientAiPanel({clientKey,filters,onResult,ready=false}:{clientKey:string;filters:ClientFilters;ready?:boolean;onResult:(r:ClientAiResult)=>void}){
 const [loading,setLoading]=useState(false),[error,setError]=useState(''),[result,setResult]=useState<ClientAiResult|null>(null),[retry,setRetry]=useState(false),[review,setReview]=useState(false);
 type State={state:string;result?:ClientAiResult|null;error?:string|null;retry_allowed?:boolean;needs_review?:boolean};
 const [running,setRunning]=useState(false),[tick,setTick]=useState(0);
 const show=(d:State)=>{setRetry(!!d.retry_allowed);setReview(!!d.needs_review);setRunning(d.state==='running'&&!d.needs_review);if(d.result){setResult(d.result);onResult(d.result);}setError(d.error||'');};
 // Saved result or state is read from the database; this never calls the AI.
 useEffect(()=>{if(!ready)return;let live=true;supabase.rpc('get_my_client_summary' as never,{...clientArgs(filters),p_key:clientKey} as never).then(({data})=>{if(live&&data)show(data as unknown as State);});return()=>{live=false;};},[ready,clientKey,JSON.stringify(filters),tick]);
 useEffect(()=>{if(!running)return;const t=setTimeout(()=>setTick(n=>n+1),8000);return()=>clearTimeout(t);},[running,tick]);
 const generate=async(again=false)=>{setLoading(true);setError('');try{
  const session=(await supabase.auth.getSession()).data.session;if(!session)throw new Error('Faça login para gerar o resumo.');
  const response=await fetch(`${import.meta.env.VITE_SUPABASE_URL}/functions/v1/my-client-ai`,{method:'POST',headers:{'Content-Type':'application/json',apikey:import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY,Authorization:`Bearer ${session.access_token}`},body:JSON.stringify({key:clientKey,...filters,retry:again})});
  if(!response.ok){const d=await response.json();throw new Error(d.error||'Resumo indisponível.');}
  show(await response.json());
 }catch(e){setError(e instanceof Error?e.message:'Não foi possível gerar o resumo.');}finally{setLoading(false);}};
 return <div className="rounded-lg border p-3 space-y-3"><div className="flex flex-wrap justify-between gap-2"><h3 className="font-semibold">Resumo com IA</h3>{!result&&<Button size="sm" disabled={loading || running || !ready || review} onClick={()=>generate(retry)}>{loading||running?'Gerando resumo…':retry?'Tentar novamente':'Gerar Resumo com IA'}</Button>}</div>{!ready&&<p className="text-xs text-muted-foreground">A IA aguarda a aprovação do SQL que guarda e reaproveita os resumos.</p>}<p className="text-xs text-muted-foreground">Uma geração para todo o histórico autorizado do período. O resultado é reaproveitado se os registros e filtros não mudarem.</p>{running&&<p role="status" className="text-sm text-muted-foreground">Resumo em processamento. Você pode fechar esta janela e continuar usando o sistema; o resultado aparece aqui quando estiver pronto, sem nova chamada à IA.</p>}{review&&<p role="status" className="text-sm text-muted-foreground">Não foi possível confirmar se a última geração terminou. Para evitar cobrança duplicada, nenhuma nova chamada é feita daqui.</p>}{error&&<p role="status" className="text-sm text-muted-foreground">{error}</p>}{result&&<><p className="text-sm whitespace-pre-wrap">{result.executive}</p><h4 className="font-medium">Fatos registrados</h4>{result.facts.map((f,i)=><p key={i} className="text-sm">{f.text}</p>)}<h4 className="font-medium">Temas recorrentes</h4><p className="text-sm">{result.themes.join(' · ')||'Sem registros suficientes.'}</p><h4 className="font-medium">Necessidades registradas</h4>{result.needs.map((f,i)=><p key={i} className="text-sm">{f.text}</p>)}<h4 className="font-medium">Objeções registradas</h4>{result.objections.map((f,i)=><p key={i} className="text-sm">{f.text}</p>)}<h4 className="font-medium">Interpretações da IA (não são fatos registrados)</h4>{result.interpretations.map((f,i)=><p key={i} className="text-sm">{f}</p>)}<h4 className="font-medium">Recomendações da IA</h4>{result.recommendations.map((f,i)=><p key={i} className="text-sm">{f}</p>)}</>}</div>;
}
