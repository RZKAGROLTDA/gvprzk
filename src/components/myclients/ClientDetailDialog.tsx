import React, { Suspense, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { useSearchParams } from 'react-router-dom';
import { AlertTriangle, CalendarClock, ClipboardCheck, Clock, FileDown, Handshake, MapPin, Phone, Target, Wrench, X } from 'lucide-react';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription } from '@/components/ui/dialog';
import { Tabs, TabsList, TabsTrigger, TabsContent } from '@/components/ui/tabs';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Badge } from '@/components/ui/badge';
import { useMyClientDetail } from '@/hooks/useMyClients';
import { clientMetrics, clientProductTotals, clientTimeline, CLIENT_TYPE, money, type ClientFilters, type ClientDetail } from '@/lib/myClients';
import { clientAttention, clientDistribution, clientHeader, clientTopics, topicLabel } from '@/lib/clientSummary';
import { formatDateDisplay } from '@/lib/utils';
import { ReceivedHistoryBadge } from '@/components/history/ReceivedHistoryBadge';
import { myClientPdf, downloadClientPdf, type ClientPdfKind } from '@/lib/myClientPdf';
import { fetchTaskForReport } from '@/lib/fetchTaskForReport';
import { supabase } from '@/integrations/supabase/client';
import { mapSupabaseTaskToTask } from '@/lib/taskMapper';
import { fetchTaskMedia } from '@/lib/taskMedia';
import { toast } from 'sonner';

const FormVisualization = React.lazy(() => import('@/components/FormVisualization').then(m => ({ default: m.FormVisualization })));
const PDFS: [ClientPdfKind, string, string][] = [['onepage', 'One Page', 'One Page — PDF'], ['history', 'Histórico', 'Histórico — PDF'], ['full', 'Completo', 'Relatório completo — PDF']];
const DIST_COLOR: Record<string, string> = { sold: 'bg-success', open: 'bg-warning', lost: 'bg-metric-lost' };

export function ClientDetailDialog({ clientKey, filters, onClose }: { clientKey: string | null; filters: ClientFilters; onClose: () => void }) {
  const q = useMyClientDetail(clientKey, filters);
  return (
    <Dialog open={!!clientKey} onOpenChange={o => !o && onClose()}>
      <DialogContent style={{ width: 'min(95vw, 64rem)', maxWidth: '95vw', gridTemplateColumns: 'minmax(0, 1fr)' }} className="w-[95vw] min-w-0 max-w-5xl [&>*]:min-w-0 max-h-[92vh] overflow-y-auto gap-3 p-4 sm:p-5">
        <DialogHeader className="space-y-0.5 pr-6 text-left">
          <DialogTitle className="text-lg leading-tight">{q.data?.client?.name || 'Cliente'}</DialogTitle>
          <DialogDescription className="text-xs">Histórico próprio e recebido para consulta; não altera indicadores de produtividade.</DialogDescription>
        </DialogHeader>
        {q.isLoading ? <p className="text-sm">Carregando histórico do cliente…</p>
          : q.isError ? <div><p className="text-destructive">Não foi possível carregar o cliente.</p><Button onClick={() => q.refetch()}>Tentar novamente</Button></div>
          : q.data?.client ? <Detail key={clientKey} d={q.data} filters={filters} />
          : <p className="text-sm">Nenhum registro disponível neste escopo.</p>}
      </DialogContent>
    </Dialog>
  );
}

function Meta({ label, value }: { label: string; value: string }) {
  return <span className="whitespace-nowrap"><span className="text-muted-foreground">{label} </span><span className="font-medium">{value}</span></span>;
}

function Detail({ d, filters }: { d: ClientDetail; filters: ClientFilters }) {
  const [params, setParams] = useSearchParams();
  const tab = params.get('mc_tab') || 'summary', topic = params.get('mc_topic') || 'all';
  const set = (patch: Record<string, string | null>) => setParams(prev => { const next = new URLSearchParams(prev); Object.entries(patch).forEach(([k, v]) => v === null ? next.delete('mc_' + k) : next.set('mc_' + k, v)); return next; }, { replace: true });
  const [term, setTerm] = useState(''), [type, setType] = useState('all');
  const [original, setOriginal] = useState<{ id: string; received: boolean } | null>(null);
  const [pdf, setPdf] = useState<{ blob: Blob; kind: ClientPdfKind } | null>(null), [preparing, setPreparing] = useState(false);
  const a = clientMetrics(d), topics = clientTopics(d), att = clientAttention(d, filters.end), dist = clientDistribution(a), head = clientHeader(d);
  const all = clientTimeline(d);
  const timeline = clientTimeline(d, term, type).filter(t => topic === 'all' || topics.byId.get(t.id)?.includes(topic));
  const period = filters.start ? `${formatDateDisplay(filters.start)} a ${formatDateDisplay(filters.end)}` : 'Todo o histórico';
  const maxTopic = Math.max(1, ...topics.list.map(t => t.count));
  const exportPdf = async (kind: ClientPdfKind) => { setPreparing(true); try { setPdf({ blob: await myClientPdf(d, kind, period, filters.end), kind }); } catch { toast.error('Não foi possível preparar o PDF.'); } finally { setPreparing(false); } };
  const counts: [string, number, React.ElementType, string][] = [['Visitas', a.visits, MapPin, 'text-metric-visits bg-metric-visits-soft'], ['Ligações', a.calls, Phone, 'text-metric-calls bg-metric-calls-soft'], ['Checklists', a.checklists, ClipboardCheck, 'text-metric-activities bg-metric-activities-soft'], ['POPs', a.pops, Wrench, 'text-metric-clients bg-metric-clients-soft']];
  const finance: [string, number, string][] = [['Ofertado', a.offered, 'text-foreground'], ['Vendido', a.accumulated, 'text-success'], ['Em Negociação', a.balance, 'text-metric-clients'], ['Perdido', a.lost, 'text-metric-lost']];
  const attention: [React.ElementType, string, string, boolean][] = [];
  if (att.daysWithoutVisit !== null) attention.push([Clock, `${att.daysWithoutVisit} dias sem visita`, `Última visita em ${formatDateDisplay(att.lastVisit)}`, att.daysWithoutVisit >= 30]);
  if (att.noVisit) attention.push([Clock, 'Nenhuma visita registrada', 'No histórico consultado', true]);
  if (att.overdueReturns) attention.push([CalendarClock, `${att.overdueReturns} ${att.overdueReturns === 1 ? 'retorno vencido' : 'retornos vencidos'}`, 'Data de retorno anterior a hoje', true]);
  if (att.openNegotiations) attention.push([Handshake, `${att.openNegotiations} ${att.openNegotiations === 1 ? 'negociação aberta' : 'negociações abertas'}`, `Saldo ${money(att.openBalance)}`, false]);
  if (att.racPending) attention.push([Target, `${att.racPending} ${att.racPending === 1 ? 'oportunidade RAC pendente' : 'oportunidades RAC pendentes'}`, d.pending.pops_focus.length ? `${d.pending.pops_focus.length} máquinas em foco no POPS` : 'Aguardando tratativa', false]);
  const pendingCount = d.pending.tasks.length + d.pending.rac.length;

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border bg-muted/30 px-3 py-2">
        <div className="flex min-w-0 flex-wrap gap-x-4 gap-y-1 text-xs">
          <Meta label="Código" value={d.client?.code || 'Sem código oficial'} />
          <Meta label="Filial" value={head.filial} />
          <Meta label="Vendedor" value={head.seller} />
          <Meta label="Período" value={period} />
          <Meta label="Último contato" value={formatDateDisplay(a.last) || '—'} />
        </div>
        <div className="flex flex-wrap items-center gap-1.5">
          {PDFS.map(([k, short, name]) => <Button key={k} size="sm" variant="outline" className="h-7 gap-1 px-2 text-xs" aria-label={name} disabled={preparing} onClick={() => exportPdf(k)}><FileDown className="h-3.5 w-3.5" />{short}</Button>)}
          {pdf && <Button size="sm" className="h-7 px-2 text-xs" onClick={() => downloadClientPdf(pdf.blob, `cliente-${d.client?.code || 'sem-codigo'}-${pdf.kind}.pdf`)}>Baixar PDF preparado</Button>}
        </div>
      </div>

      <Tabs value={tab} onValueChange={v => set({ tab: v === 'summary' ? null : v })}>
        <TabsList className="flex h-auto w-full flex-wrap justify-start">
          <TabsTrigger value="summary">Resumo Executivo</TabsTrigger>
          <TabsTrigger value="history">Histórico de Interações</TabsTrigger>
          <TabsTrigger value="products">Produtos e Negociações</TabsTrigger>
        </TabsList>

        <TabsContent value="summary" className="space-y-3">
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
            {counts.map(([label, v, Icon, tone]) => (
              <div key={label} className="flex items-center gap-2.5 rounded-lg border bg-card px-3 py-2">
                <span className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-md ${tone}`}><Icon className="h-4 w-4" /></span>
                <div className="min-w-0"><p className="text-xl font-semibold leading-none tabular-nums">{v}</p><p className="mt-0.5 text-xs text-muted-foreground">{label}</p></div>
              </div>
            ))}
          </div>

          <section className="rounded-lg border bg-card p-3 space-y-2">
            <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
              <h3 className="text-sm font-semibold">Negociações originadas no período</h3>
              <p className="text-xs text-muted-foreground">Vendido no período (datas comerciais): <span className="text-sm font-semibold text-primary">{money(a.periodSold)}</span></p>
            </div>
            <div className="grid grid-cols-2 gap-x-4 gap-y-2 sm:grid-cols-4">
              {finance.map(([label, v, tone]) => <div key={label} className="min-w-0"><p className="text-xs text-muted-foreground">{label}</p><p className={`truncate text-base font-semibold tabular-nums ${tone}`}>{money(v)}</p></div>)}
            </div>
            {dist && <div>
              <div className="flex h-2 w-full overflow-hidden rounded-full bg-progress-track" role="img" aria-label={`Distribuição do ofertado: ${dist.map(p => `${p.label} ${p.pct}%`).join(', ')}`}>
                {dist.filter(p => p.value > 0).map(p => <span key={p.key} className={DIST_COLOR[p.key]} style={{ width: `${p.pct}%` }} />)}
              </div>
              <div className="mt-1 flex flex-wrap gap-x-4 gap-y-0.5 text-xs text-muted-foreground">
                {dist.map(p => <span key={p.key} className="inline-flex items-center gap-1"><span className={`h-2 w-2 rounded-full ${DIST_COLOR[p.key]}`} />{p.label} {p.pct.toLocaleString('pt-BR')}%</span>)}
              </div>
            </div>}
          </section>

          <div className="grid gap-3 lg:grid-cols-2">
            <section className="rounded-lg border bg-card p-3">
              <h3 className="text-sm font-semibold">Principais assuntos abordados</h3>
              <p className="mb-2 text-xs text-muted-foreground">Menções nos registros; não indicam venda nem necessidade confirmada.</p>
              <div className="space-y-1">
                {topics.list.map(t => (
                  <button key={t.key} type="button" onClick={() => set({ tab: 'history', topic: t.key })} aria-label={`${t.label}: ${t.count} ${t.count === 1 ? 'interação' : 'interações'}`} className="group grid w-full grid-cols-[minmax(0,11rem)_1fr_2rem] items-center gap-2 rounded px-1 py-0.5 text-left text-xs hover:bg-muted/50 sm:grid-cols-[minmax(0,14rem)_1fr_2rem]">
                    <span className="truncate group-hover:text-primary">{t.label}</span>
                    <span className="h-2 overflow-hidden rounded-full bg-progress-track"><span className="block h-full rounded-full bg-primary" style={{ width: `${t.count / maxTopic * 100}%` }} /></span>
                    <span className="text-right font-semibold tabular-nums">{t.count}</span>
                  </button>
                ))}
                {!topics.list.length && <p className="text-xs text-muted-foreground">Sem interações no período.</p>}
              </div>
            </section>

            <section className="rounded-lg border bg-card p-3">
              <h3 className="mb-2 text-sm font-semibold">Pontos de atenção</h3>
              <div className="space-y-1.5">
                {attention.map(([Icon, title, sub, warn]) => (
                  <div key={title} className="flex items-center gap-2.5 text-sm">
                    <span className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-md ${warn ? 'bg-warning-soft text-warning' : 'bg-muted text-muted-foreground'}`}><Icon className="h-3.5 w-3.5" /></span>
                    <span className="min-w-0"><span className="font-medium">{title}</span><span className="text-xs text-muted-foreground"> · {sub}</span></span>
                  </div>
                ))}
                {!attention.length && <p className="text-xs text-muted-foreground">Nenhum ponto de atenção neste momento.</p>}
                <p className="text-xs text-muted-foreground">Frequência de atendimento: {a.frequency === null ? 'sem contatos suficientes' : `${Math.round(a.frequency)} dias entre contatos`}</p>
              </div>
              {pendingCount > 0 && <details className="mt-2 text-xs">
                <summary className="cursor-pointer text-primary">Ver pendências atuais ({pendingCount})</summary>
                <div className="mt-1 space-y-1 text-muted-foreground">
                  {d.pending.tasks.map(p => <p key={p.task_id}>{p.responsible_name}{p.has_negotiation && ` · Saldo ${money(p.balance)}`}{p.has_return && ` · Retorno ${formatDateDisplay(p.next_return_date)}`}{p.next_action && ` · ${p.next_action}`}</p>)}
                  {d.pending.rac.map(r => <p key={r.id}>RAC · {r.need} · {r.stage} · {r.responsible_name || '—'}</p>)}
                </div>
              </details>}
            </section>
          </div>

          <section className="rounded-lg border bg-card p-3">
            <div className="mb-2 flex items-center justify-between gap-2">
              <h3 className="text-sm font-semibold">Últimas interações</h3>
              {all.length > 5 && <Button size="sm" variant="ghost" className="h-6 px-2 text-xs" onClick={() => set({ tab: 'history', topic: null })}>Ver todas ({all.length})</Button>}
            </div>
            <ol className="relative ml-1.5 space-y-2.5 border-l pl-4">
              {all.slice(0, 5).map(t => (
                <li key={t.id} className="relative">
                  <span className="absolute -left-[21px] top-1.5 h-2 w-2 rounded-full bg-primary ring-2 ring-background" />
                  <p className="text-xs"><span className="font-semibold">{formatDateDisplay(t.date)}</span> · {CLIENT_TYPE[t.type] || t.type} · <span className="text-muted-foreground">{t.author || 'Autor não informado'}</span></p>
                  <p className="line-clamp-2 break-words text-sm">{t.text || 'Sem observações registradas.'}</p>
                </li>
              ))}
            </ol>
            {!all.length && <p className="text-xs text-muted-foreground">Sem interações no período.</p>}
          </section>
        </TabsContent>

        <TabsContent value="history" className="space-y-2">
          <div className="grid gap-2 sm:grid-cols-[1fr_13rem_11rem]">
            <Input aria-label="Filtrar histórico por assunto" placeholder="Buscar nos registros…" value={term} onChange={e => setTerm(e.target.value)} />
            <Select value={topic} onValueChange={v => set({ topic: v === 'all' ? null : v })}><SelectTrigger aria-label="Assunto"><SelectValue /></SelectTrigger><SelectContent className="max-h-72"><SelectItem value="all">Todos os assuntos</SelectItem>{topics.list.map(t => <SelectItem key={t.key} value={t.key}>{t.label} ({t.count})</SelectItem>)}</SelectContent></Select>
            <Select value={type} onValueChange={setType}><SelectTrigger aria-label="Tipo de interação"><SelectValue /></SelectTrigger><SelectContent><SelectItem value="all">Todos os tipos</SelectItem>{Object.entries(CLIENT_TYPE).filter(([k]) => k !== 'prospection').map(([k, label]) => <SelectItem key={k} value={k}>{label}</SelectItem>)}</SelectContent></Select>
          </div>
          <div className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
            <span>{timeline.length} interações no período selecionado</span>
            {topic !== 'all' && <Button size="sm" variant="secondary" className="h-6 gap-1 px-2 text-xs" onClick={() => set({ topic: null })}>{topicLabel(topic)}<X className="h-3 w-3" /></Button>}
          </div>
          {timeline.map(t => (
            <article key={t.id} className="rounded-lg border bg-card p-3 space-y-1.5">
              <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
                <span className="text-sm font-semibold">{formatDateDisplay(t.date)}</span>
                <Badge variant="outline">{CLIENT_TYPE[t.type] || t.type}</Badge>
                <span className="text-sm text-muted-foreground">{t.author || 'Autor não informado'}</span>
                {t.received && <ReceivedHistoryBadge author={t.author} />}
                {t.taskId && <Button size="sm" variant="outline" className="ml-auto h-7 px-2 text-xs" onClick={() => setOriginal({ id: t.taskId!, received: t.received })}>Abrir atividade original</Button>}
              </div>
              <p className="text-sm whitespace-pre-wrap break-words">{t.text || 'Sem observações registradas.'}</p>
              <div className="flex flex-wrap gap-1">{(topics.byId.get(t.id) || []).map(k => <button key={k} type="button" onClick={() => set({ topic: k })} className="rounded-full bg-muted px-2 py-0.5 text-[11px] text-muted-foreground hover:text-primary">{topicLabel(k)}</button>)}</div>
              <div className="space-y-0.5 text-xs text-muted-foreground">
                {t.products && <p>Produtos: {t.products}</p>}
                <p>Resultado registrado: {t.result || '—'}</p>
                {t.next && <p className="whitespace-pre-wrap">Próximos passos registrados: {t.next}</p>}
              </div>
            </article>
          ))}
          {!timeline.length && <p className="text-sm">Nenhuma interação com estes filtros.</p>}
        </TabsContent>

        <TabsContent value="products" className="space-y-3">
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
            {finance.map(([label, v, tone]) => <div key={label} className="rounded-lg border bg-card px-3 py-2"><p className="text-xs text-muted-foreground">{label}</p><p className={`truncate text-base font-semibold tabular-nums ${tone}`}>{money(v)}</p></div>)}
          </div>
          <p className="text-xs text-muted-foreground">Valores das negociações originadas no período. Vendido no período, pelas datas comerciais: <span className="font-semibold text-primary">{money(a.periodSold)}</span></p>
          <div className="flex flex-wrap gap-1.5">{[...new Set(d.interactions.flatMap(i => [i.family_product, ...i.products.filter(p => p.selected).map(p => p.name)]).filter(Boolean))].map(p => <Badge key={p} variant="outline">{p}</Badge>)}</div>
          {clientProductTotals(d).length > 0 && <div className="overflow-x-auto rounded-lg border">
            <table className="w-full text-sm">
              <thead className="bg-muted/50 text-xs text-muted-foreground"><tr><th className="px-3 py-1.5 text-left font-medium">Produto</th>{['Ofertado', 'Vendido', 'Perdido', 'Em negociação'].map(h => <th key={h} className="whitespace-nowrap px-3 py-1.5 text-right font-medium">{h}</th>)}</tr></thead>
              <tbody>{clientProductTotals(d).map(p => <tr key={p.name} className="border-t"><td className="px-3 py-1.5 font-medium">{p.name}</td>{[p.offered, p.sold, p.lost, p.balance].map((v, k) => <td key={k} className="whitespace-nowrap px-3 py-1.5 text-right tabular-nums">{money(v)}</td>)}</tr>)}</tbody>
            </table>
          </div>}
          <h3 className="text-sm font-semibold">Negociações</h3>
          {d.negotiations.map(n => (
            <div key={n.id} className="rounded-lg border bg-card p-3 space-y-1">
              <div className="flex flex-wrap items-center justify-between gap-2"><p className="text-sm font-medium">{n.status} · {n.author_name}</p><p className="text-xs text-muted-foreground">Ofertado {money(n.ofertado)} · Vendido acumulado {money(n.vendido)} · Saldo {money(n.status === 'Prospect' || n.status === 'Venda Parcial' ? Math.max(n.ofertado - n.vendido, 0) : 0)}</p></div>
              {n.items.map((i, k) => <p key={k} className="text-sm">{i.produto} · {i.qtd_vendida} de {i.qtd_ofertada} vendidos · {money(i.subtotal_vendido)}</p>)}
              {n.credits.map((c, k) => <p key={k} className="text-xs text-muted-foreground">{c.seller_name} · {formatDateDisplay(c.sale_date)} · {money(c.amount)}</p>)}
            </div>
          ))}
          {!d.negotiations.length && <p className="text-sm text-muted-foreground">Sem negociação vinculada originada no período.</p>}
          {d.period_sales.length > 0 && <><h3 className="text-sm font-semibold">Vendas no período, por vendedor</h3>{d.period_sales.map((c, k) => <p key={k} className="text-sm">{c.seller_name} · {formatDateDisplay(c.sale_date)} · {money(c.amount)}</p>)}</>}
        </TabsContent>
      </Tabs>
      <Original item={original} onClose={() => setOriginal(null)} />
    </div>
  );
}

function Original({ item, onClose }: { item: { id: string; received: boolean } | null; onClose: () => void }) {
  const q = useQuery({ queryKey: ['my-client-original', item], enabled: !!item, staleTime: 5 * 60 * 1000, refetchOnWindowFocus: false, queryFn: async () => { if (!item!.received) return fetchTaskForReport(item!.id, { strict: true, filialId: null }); const { data, error } = await supabase.rpc('get_received_history_detail', { p_task_id: item!.id }); if (error) throw error; const d = data as unknown as { task: Record<string, unknown>; products: unknown[] }; const media = await fetchTaskMedia(item!.id); if (!media.ok) throw new Error('Anexos indisponíveis'); return mapSupabaseTaskToTask({ ...d.task, products: d.products, photos: media.photos, documents: media.documents, technical_visit_data: media.technicalVisitData }); } });
  if (!item) return null;
  if (q.data) return <Suspense fallback={<p>Carregando atividade…</p>}><FormVisualization task={q.data} isOpen onClose={onClose} /></Suspense>;
  return <Dialog open onOpenChange={o => !o && onClose()}><DialogContent><DialogTitle>Atividade original</DialogTitle><DialogDescription>{q.isError ? 'Não foi possível carregar a atividade completa e seus anexos.' : 'Carregando atividade completa e anexos…'}</DialogDescription>{q.isError && <Button onClick={() => q.refetch()}>Tentar novamente</Button>}</DialogContent></Dialog>;
}
