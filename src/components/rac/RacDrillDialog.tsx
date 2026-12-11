import React from 'react';
import { useQuery } from '@tanstack/react-query';
import { supabase } from '@/integrations/supabase/client';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { useTaskEditor } from '@/components/tasks/TaskEditorProvider';
import { formatDateDisplay } from '@/lib/utils';
import type { RacBusiness, RacOpportunity, RacStage } from '@/lib/racPipeline';

export type RacDrill =
  | { title: string; mode: 'opps' | 'clients' | 'machines'; opps: RacOpportunity[] }
  | { title: string; mode: 'activity'; kind: 'ligacao' | 'visita' | 'agendamento' };

const brl = (v: number) => v.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
const STAGE: Record<RacStage, string> = { nova: 'Nova', em_atendimento: 'Em atendimento', em_negociacao: 'Em negociação', realizada: 'Venda realizada', perdida: 'Venda perdida' };
const BIZ: Record<string, string> = { prospect: 'Prospect', venda_total: 'Venda Total', venda_parcial: 'Venda Parcial', venda_perdida: 'Venda Perdida' };
const PAGE = 100;
type ActivityRow = { activity_id: string; activity_date: string | null; filial_nome: string | null; responsible: string | null; client_code: string | null; client_name: string | null; opportunities: number; total_count: number };

export const RacDrillDialog: React.FC<{
  drill: RacDrill | null; onClose: () => void; biz: RacBusiness[]; divisionalOf: (filial: string) => string;
  activityArgs: Record<string, unknown>; onOpenOpportunity: (id: string) => void; onOpenSchedule: (id: string) => void;
}> = ({ drill, onClose, biz, divisionalOf, activityArgs, onOpenOpportunity, onOpenSchedule }) => {
  const [page, setPage] = React.useState(0);
  const [limit, setLimit] = React.useState(200);
  React.useEffect(() => { setPage(0); setLimit(200); }, [drill]);
  const { openTask } = useTaskEditor();
  const bizById = React.useMemo(() => new Map(biz.map(b => [b.id, b])), [biz]);
  const kind = drill?.mode === 'activity' ? drill.kind : null;
  const activity = useQuery({
    queryKey: ['rac-activity-list', kind, activityArgs, page], enabled: !!kind, staleTime: 5 * 60_000, refetchOnWindowFocus: false,
    queryFn: async () => {
      const { data, error } = await supabase.rpc('get_rac_activity_list' as never, { p_kind: kind, ...activityArgs, p_limit: PAGE, p_offset: page * PAGE } as never);
      if (error) throw error; return (data ?? []) as ActivityRow[];
    },
  });
  if (!drill) return null;

  let body: React.ReactNode;
  if (drill.mode === 'activity') {
    const rows = activity.data ?? [];
    const total = rows[0]?.total_count ?? 0;
    body = <>
      <p className="text-xs text-muted-foreground">{activity.isLoading ? 'Carregando…' : `${total} atividade(s)`}{drill.kind === 'agendamento' ? ' · clique para abrir o agendamento' : ' · clique para abrir a atividade original'}</p>
      <Table><TableHeader><TableRow><TableHead>Data</TableHead><TableHead>Divisional / Filial</TableHead><TableHead>Responsável</TableHead><TableHead>Cliente</TableHead><TableHead className="text-right">Oportunidades</TableHead></TableRow></TableHeader>
        <TableBody>{rows.map(r => (
          <TableRow key={r.activity_id} className="cursor-pointer" onClick={() => { onClose(); if (drill.kind === 'agendamento') onOpenSchedule(r.activity_id); else openTask(r.activity_id); }}>
            <TableCell className="whitespace-nowrap">{r.activity_date ? formatDateDisplay(r.activity_date) : '—'}</TableCell>
            <TableCell>{r.filial_nome ? `${divisionalOf(r.filial_nome)} · ${r.filial_nome}` : '—'}</TableCell>
            <TableCell>{r.responsible ?? '—'}</TableCell>
            <TableCell>{r.client_code ? `${r.client_code} — ` : ''}{r.client_name ?? ''}</TableCell>
            <TableCell className="text-right">{r.opportunities}</TableCell>
          </TableRow>))}</TableBody></Table>
      {total > PAGE && <div className="flex items-center justify-between gap-2 text-xs"><Button size="sm" variant="outline" disabled={page === 0} onClick={() => setPage(p => p - 1)}>Anterior</Button><span>Página {page + 1} de {Math.ceil(total / PAGE)}</span><Button size="sm" variant="outline" disabled={(page + 1) * PAGE >= total} onClick={() => setPage(p => p + 1)}>Próxima</Button></div>}
    </>;
  } else if (drill.mode === 'clients' || drill.mode === 'machines') {
    const key = (o: RacOpportunity) => drill.mode === 'clients' ? o.clientCode : `${o.clientCode}|${o.serial}`;
    const groups = [...drill.opps.reduce((m, o) => m.set(key(o), [...(m.get(key(o)) ?? []), o]), new Map<string, RacOpportunity[]>()).values()];
    body = <>
      <p className="text-xs text-muted-foreground">{groups.length} {drill.mode === 'clients' ? 'cliente(s)' : 'máquina(s)'}</p>
      <Table><TableHeader><TableRow><TableHead>Divisional / Filial</TableHead><TableHead>Cliente</TableHead>{drill.mode === 'machines' && <TableHead>Máquina / Série</TableHead>}<TableHead>Responsável</TableHead><TableHead className="text-right">Oportunidades</TableHead></TableRow></TableHeader>
        <TableBody>{groups.slice(0, limit).map(g => (
          <TableRow key={key(g[0])} className="cursor-pointer" onClick={() => { onClose(); onOpenOpportunity(g[0].id); }}>
            <TableCell>{divisionalOf(g[0].filial)} · {g[0].filial || '—'}</TableCell>
            <TableCell>{g[0].clientCode} — {g[0].clientName}</TableCell>
            {drill.mode === 'machines' && <TableCell>{g[0].machine} · {g[0].serial}</TableCell>}
            <TableCell>{g[0].racName}</TableCell>
            <TableCell className="text-right">{g.length}</TableCell>
          </TableRow>))}</TableBody></Table>
      {groups.length > limit && <Button size="sm" variant="outline" onClick={() => setLimit(n => n + 200)}>Exibir mais</Button>}
    </>;
  } else {
    body = <>
      <p className="text-xs text-muted-foreground">{drill.opps.length} oportunidade(s) · clique para abrir a oportunidade</p>
      <Table><TableHeader><TableRow><TableHead>Divisional / Filial</TableHead><TableHead>Responsável</TableHead><TableHead>Cliente</TableHead><TableHead>Máquina / Série</TableHead><TableHead>Oportunidade</TableHead><TableHead>Status</TableHead><TableHead>Classificação</TableHead><TableHead className="text-right">Potencial</TableHead><TableHead className="text-right">Fechado</TableHead></TableRow></TableHeader>
        <TableBody>{drill.opps.slice(0, limit).map(o => { const b = o.businessId ? bizById.get(o.businessId) : undefined; return (
          <TableRow key={o.id} className="cursor-pointer" onClick={() => { onClose(); onOpenOpportunity(o.id); }}>
            <TableCell>{divisionalOf(o.filial)} · {o.filial || '—'}</TableCell><TableCell>{o.racName}</TableCell>
            <TableCell>{o.clientCode} — {o.clientName}</TableCell><TableCell>{o.machine} · {o.serial}</TableCell>
            <TableCell>{o.need}</TableCell><TableCell className="whitespace-nowrap">{STAGE[o.stage]}</TableCell>
            <TableCell>{b ? BIZ[b.status] ?? b.status : '—'}</TableCell>
            <TableCell className="text-right whitespace-nowrap">{b ? brl(b.offered) : '—'}</TableCell>
            <TableCell className="text-right whitespace-nowrap">{b ? brl(b.sold) : '—'}</TableCell>
          </TableRow>); })}</TableBody></Table>
      <p className="text-[11px] text-muted-foreground">Valores por negociação: uma negociação ligada a várias oportunidades aparece em cada uma, mas conta uma vez nos totais.</p>
      {drill.opps.length > limit && <Button size="sm" variant="outline" onClick={() => setLimit(n => n + 200)}>Exibir mais</Button>}
    </>;
  }
  return <Dialog open onOpenChange={open => !open && onClose()}>
    <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-5xl">
      <DialogHeader><DialogTitle>{drill.title}</DialogTitle><DialogDescription>Registros que compõem o indicador, com os filtros atuais.</DialogDescription></DialogHeader>
      <div className="space-y-3 overflow-x-auto text-sm">{body}</div>
    </DialogContent>
  </Dialog>;
};
