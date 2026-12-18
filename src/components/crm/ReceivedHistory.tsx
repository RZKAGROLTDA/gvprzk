import React, { useEffect, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Input } from '@/components/ui/input';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { ReceivedHistoryBadge } from '@/components/history/ReceivedHistoryBadge';
import { useTaskEditor } from '@/components/tasks/TaskEditorProvider';
import { useTaskMedia } from '@/hooks/useTaskMedia';
import { resolveMediaUrls } from '@/lib/mediaStorage';
import { formatDateDisplay } from '@/lib/utils';
import { formatBRL } from '@/lib/historyTransfer';
import {
  RECEIVED_PAGE, useReceivedDetail, useReceivedHistory, useReceivedSources, type ReceivedItem,
} from '@/hooks/useHistoryTransfer';

const TYPE_LABEL: Record<string, string> = {
  visita: 'Visita', prospection: 'Visita', ligacao: 'Ligação', checklist: 'Checklist', technical_visit: 'Visita Técnica',
};
const SALE_LABEL: Record<string, string> = { ganho: 'Venda total', parcial: 'Venda parcial', perdido: 'Perdida', prospect: 'Em aberto' };
const CREDIT_LABEL: Record<string, string> = { baseline: 'Vendido antes da transferência', sale: 'Venda', correction: 'Correção' };

/** Aba "Histórico recebido": consulta do histórico de outro vendedor, sem contar como produtividade. */
export const ReceivedHistory: React.FC = () => {
  const [params, setParams] = useSearchParams();
  const origin = params.get('origem');
  const search = params.get('busca') ?? '';
  const page = Math.max(0, Number(params.get('pagina') ?? 0) || 0);
  const [typed, setTyped] = useState(search);
  const [openId, setOpenId] = useState<string | null>(null);

  const setParam = (patch: Record<string, string | null>) =>
    setParams((prev) => {
      const next = new URLSearchParams(prev);
      Object.entries(patch).forEach(([k, v]) => (v ? next.set(k, v) : next.delete(k)));
      return next;
    }, { replace: true });

  useEffect(() => {
    const id = setTimeout(() => { if (typed !== search) setParam({ busca: typed || null, pagina: null }); }, 400);
    return () => clearTimeout(id);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [typed]);

  const sources = useReceivedSources();
  const list = useReceivedHistory(origin, search, page, (sources.data?.length ?? 0) > 0);
  const total = list.data?.total ?? 0;
  const pages = Math.max(1, Math.ceil(total / RECEIVED_PAGE));

  if (sources.isLoading) return <p className="text-sm text-muted-foreground">Carregando…</p>;
  if (sources.isError) return <p className="text-sm text-destructive">Não foi possível carregar o histórico recebido.</p>;
  if (!sources.data?.length) return <p className="text-sm text-muted-foreground">Você não recebeu histórico de outro vendedor.</p>;

  const uniqueOrigins = Array.from(new Map(sources.data.map((s) => [s.origin_user_id, s])).values());

  return (
    <div className="space-y-3">
      <p className="text-sm text-muted-foreground">
        Atividades realizadas por outro vendedor, para consulta. Elas não contam nos seus indicadores; as pendências
        marcadas como “Sob sua responsabilidade” aparecem também nas suas telas do dia a dia.
      </p>
      <div className="flex flex-col gap-2 sm:flex-row">
        <Select value={origin ?? 'todos'} onValueChange={(v) => setParam({ origem: v === 'todos' ? null : v, pagina: null })}>
          <SelectTrigger className="sm:w-72" aria-label="Vendedor original"><SelectValue /></SelectTrigger>
          <SelectContent>
            <SelectItem value="todos">Todos os vendedores</SelectItem>
            {uniqueOrigins.map((s) => (
              <SelectItem key={s.origin_user_id} value={s.origin_user_id}>
                {s.origin_name}{s.origin_filial_nome ? ` — ${s.origin_filial_nome}` : ''}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
        <Input placeholder="Buscar cliente ou código…" value={typed} onChange={(e) => setTyped(e.target.value)} className="sm:w-72" />
      </div>

      {list.isLoading && <p className="text-sm text-muted-foreground">Carregando…</p>}
      {list.isError && <p className="text-sm text-destructive">Não foi possível carregar as atividades.</p>}
      {list.data && total === 0 && <p className="text-sm text-muted-foreground">Nenhuma atividade encontrada.</p>}

      <ul className="space-y-2">
        {(list.data?.items ?? []).map((it) => <Row key={it.id} it={it} onOpen={() => setOpenId(it.id)} />)}
      </ul>

      {total > RECEIVED_PAGE && (
        <div className="flex items-center justify-between text-sm">
          <span className="text-muted-foreground">{total} atividades · página {page + 1} de {pages}</span>
          <div className="flex gap-2">
            <Button variant="outline" size="sm" disabled={page === 0} onClick={() => setParam({ pagina: page > 1 ? String(page - 1) : null })}>Anterior</Button>
            <Button variant="outline" size="sm" disabled={page + 1 >= pages} onClick={() => setParam({ pagina: String(page + 1) })}>Próxima</Button>
          </div>
        </div>
      )}

      <DetailDialog taskId={openId} onClose={() => setOpenId(null)} />
    </div>
  );
};

const Row: React.FC<{ it: ReceivedItem; onOpen: () => void }> = ({ it, onOpen }) => (
  <li>
    <button type="button" onClick={onOpen} className="w-full rounded-md border p-3 text-left hover:bg-muted/50">
      <div className="flex flex-wrap items-center gap-2">
        <span className="font-medium">{it.client || 'Cliente não informado'}</span>
        {it.clientcode && <span className="text-xs text-muted-foreground">{it.clientcode}</span>}
        <ReceivedHistoryBadge author={it.origin_name} />
        {it.is_my_responsibility && <Badge>Sob sua responsabilidade</Badge>}
      </div>
      <p className="mt-1 text-sm text-muted-foreground">
        {TYPE_LABEL[it.task_type] ?? it.task_type} · {formatDateDisplay(it.start_date)}
        {it.filial ? ` · ${it.filial}` : ''}
        {it.sales_type ? ` · ${SALE_LABEL[it.sales_type.toLowerCase()] ?? it.sales_type}` : ''}
        {Number(it.sales_value) > 0 ? ` · ${formatBRL(it.sales_value)}` : ''}
      </p>
    </button>
  </li>
);

const DetailDialog: React.FC<{ taskId: string | null; onClose: () => void }> = ({ taskId, onClose }) => {
  const { openTask } = useTaskEditor();
  const detail = useReceivedDetail(taskId);
  const media = useTaskMedia(taskId, { enabled: !!taskId });
  const photos = (media.data as { photos?: string[] } | undefined)?.photos ?? [];
  const urls = useQuery({
    queryKey: ['history-received', 'photos', taskId, photos.length],
    enabled: photos.length > 0,
    staleTime: 5 * 60 * 1000,
    refetchOnWindowFocus: false,
    queryFn: () => resolveMediaUrls(photos),
  });
  const d = detail.data;
  const t = d?.task;
  const mine = !!d?.current_responsible_name;

  return (
    <Dialog open={!!taskId} onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-h-[90vh] w-[calc(100vw-1.5rem)] max-w-2xl overflow-y-auto">
        <DialogHeader>
          <DialogTitle>{t?.client || 'Atividade'}</DialogTitle>
          <DialogDescription>
            {t ? `${TYPE_LABEL[t.task_type] ?? t.task_type} · ${formatDateDisplay(t.start_date)} · ${t.filial ?? ''}` : 'Carregando…'}
          </DialogDescription>
        </DialogHeader>
        {detail.isError && <p className="text-sm text-destructive">Não foi possível abrir esta atividade.</p>}
        {t && (
          <div className="space-y-4 text-sm">
            <div className="flex flex-wrap items-center gap-2">
              <ReceivedHistoryBadge author={d.author_name} />
              {mine && <Badge>Responsável atual: {d.current_responsible_name}</Badge>}
            </div>
            {t.property && <p><span className="text-muted-foreground">Propriedade: </span>{t.property}</p>}
            {t.observations && <p className="whitespace-pre-wrap break-words">{t.observations}</p>}

            {(d.opportunities ?? []).map((o: any) => (
              <div key={o.id} className="rounded-md border p-3">
                <div className="flex flex-wrap justify-between gap-2">
                  <span className="font-medium">{o.status}</span>
                  <span className="tabular-nums">
                    Ofertado {formatBRL(o.valor_total_oportunidade)} · Vendido {formatBRL(o.valor_venda_fechada)} · Saldo{' '}
                    {formatBRL(Math.max(Number(o.valor_total_oportunidade) - Number(o.valor_venda_fechada), 0))}
                  </span>
                </div>
                <ul className="mt-2 space-y-1 text-muted-foreground">
                  {(o.items ?? []).map((i: any) => (
                    <li key={i.id} className="flex justify-between gap-3">
                      <span className="break-words">{i.produto}</span>
                      <span className="shrink-0 tabular-nums">{Number(i.qtd_vendida)} de {Number(i.qtd_ofertada)} · {formatBRL(i.preco_unit)}</span>
                    </li>
                  ))}
                </ul>
              </div>
            ))}

            {(d.sale_credits ?? []).length > 0 && (
              <div>
                <h4 className="mb-1 font-semibold">Vendas por vendedor</h4>
                <ul className="space-y-1">
                  {d.sale_credits.map((c: any, i: number) => (
                    <li key={i} className="flex flex-wrap justify-between gap-2">
                      <span>{c.seller_name || '—'} · {formatDateDisplay(c.sale_date)} · {CREDIT_LABEL[c.source] ?? c.source}</span>
                      <span className="tabular-nums">{formatBRL(c.amount)}</span>
                    </li>
                  ))}
                </ul>
              </div>
            )}

            {(urls.data ?? []).some(Boolean) && (
              <div>
                <h4 className="mb-1 font-semibold">Fotos (somente consulta)</h4>
                <div className="grid grid-cols-3 gap-2">
                  {(urls.data ?? []).filter(Boolean).map((u, i) => (
                    <a key={i} href={u as string} target="_blank" rel="noreferrer">
                      <img src={u as string} alt={`Foto ${i + 1} da atividade`} className="h-24 w-full rounded object-cover" loading="lazy" />
                    </a>
                  ))}
                </div>
              </div>
            )}

            {mine && (
              <Button onClick={() => { onClose(); openTask(t.id); }}>Tratar esta pendência</Button>
            )}
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
};
