import React from 'react';
import { Card, CardContent } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/skeleton';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from '@/components/ui/collapsible';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Label } from '@/components/ui/label';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { AlertCircle, CalendarClock, ChevronDown, GraduationCap, MapPin, PhoneCall, RotateCcw, Users } from 'lucide-react';
import type { MyDayTeamRow, MyDayTeamSummary } from '@/lib/myDay';
import {
  summarizeMyDayTeam,
  teamPendingTotal,
  trainingProgressOf,
  myDayMemberFunctionLabel,
  type MyDayTeamSort,
} from '@/lib/myDayTraining';
import { TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { Progress } from '@/components/ui/progress';
import { ArrowDown, ArrowUp, ArrowUpDown } from 'lucide-react';
import { MyDayKpiCard, fmtNumber } from './MyDayKpiCard';
import { CommercialHeadline, CommercialMetric } from './CommercialPerformance';
import { commercialPercent, performanceBand, commercialPerformance, filteredCommercialRows, formatCommercialPercent, teamActivityPeriod, teamCommercialPerformance, type CommercialRow } from '@/lib/myDayPerformance';

interface TeamOverviewProps {
  data: MyDayTeamSummary | undefined;
  rows: MyDayTeamRow[];
  isLoading: boolean;
  isError: boolean;
  onRetry: () => void;
  onSelectMember: (row: MyDayTeamRow) => void;
  sort: MyDayTeamSort;
  onSortChange: (sort: MyDayTeamSort) => void;
  commercialRows?: CommercialRow[];
}

const format = (value: number) => Number(value || 0).toLocaleString('pt-BR', { maximumFractionDigits: 1 });
const hours = (value: number) => `${format(value)} h`;

export const TeamOverview: React.FC<TeamOverviewProps> = ({
  data, rows, isLoading, isError, onRetry, onSelectMember, sort, onSortChange, commercialRows,
}) => {
  const [drilldown, setDrilldown] = React.useState<{ title: string; rows: MyDayTeamRow[] } | null>(null);
  if (isError) return (
    <Alert variant="destructive">
      <AlertCircle className="h-4 w-4" /><AlertTitle>Não foi possível carregar a visão da equipe</AlertTitle>
      <AlertDescription className="mt-2"><Button size="sm" onClick={onRetry}>Tentar novamente</Button></AlertDescription>
    </Alert>
  );
  if (isLoading || !data) return (
    <div className="space-y-3"><div className="grid grid-cols-3 gap-3"><Skeleton className="h-20" /><Skeleton className="h-20" /><Skeleton className="h-20" /></div><Skeleton className="h-64 w-full" /></div>
  );

  const metrics = summarizeMyDayTeam(rows);
  const selectedCommercial = filteredCommercialRows(commercialRows ?? [], rows);
  const commercialById = new Map(selectedCommercial.map((row) => [row.user_id, row]));
  const visitsPeriod = teamActivityPeriod(selectedCommercial, 'visits');
  const callsPeriod = teamActivityPeriod(selectedCommercial, 'calls');
  const todayGoal = (field: 'visitas_meta_hoje' | 'ligacoes_meta_hoje') => {
    const goals = rows.map((row) => row[field]).filter((goal): goal is number => goal !== null && goal !== undefined);
    return goals.length ? goals.reduce((total, goal) => total + goal, 0) : null;
  };
  const goalLabel = (goal: number | null) => goal === null ? 'Não se aplica' : format(goal);
  const open = (title: string, selectedRows = rows) => setDrilldown({ title, rows: selectedRows });

  const sumToday = (field: 'visitas_hoje' | 'ligacoes_hoje') => rows.reduce((t, r) => t + Number(r[field] ?? 0), 0);
  const score = teamCommercialPerformance(selectedCommercial);
  return (
    <div className="space-y-4">
      {commercialRows && <CommercialHeadline value={score} empty={rows.length === 0} />}
      <p className="text-xs text-muted-foreground">{metrics.colaboradores} colaborador(es) · {metrics.comPendencias} com pendências · {metrics.totalPendencias} pendência(s)</p>
      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <MyDayKpiCard title="Visitas" icon={MapPin} realized={visitsPeriod.realized} goal={visitsPeriod.goal} onClick={() => open('Visitas da equipe')} lines={[
          { label: 'Hoje', value: sumToday('visitas_hoje') }, { label: 'Faltam', value: visitsPeriod.remaining ?? '—' }, { label: 'Atrasadas', value: metrics.visitasAtrasadas, alert: true },
        ]} />
        <MyDayKpiCard title="Ligações" icon={PhoneCall} realized={callsPeriod.realized} goal={callsPeriod.goal} onClick={() => open('Ligações da equipe')} lines={[
          { label: 'Hoje', value: sumToday('ligacoes_hoje') }, { label: 'Faltam', value: callsPeriod.remaining ?? '—' }, { label: 'Abaixo da meta', value: callsPeriod.below, alert: true },
        ]} />
        <MyDayKpiCard title="Retornos e Ações" icon={RotateCcw} realized={metrics.retornosAtrasados + metrics.acoesAtrasadas} goal={null} goalLabel="" onClick={() => open('Retornos e ações da equipe', rows.filter((r) => r.retornos_atrasados + r.acoes_atrasadas > 0))} lines={[
          { label: 'Hoje', value: metrics.retornosHoje + metrics.acoesHoje }, { label: 'Retornos atrasados', value: metrics.retornosAtrasados, alert: true }, { label: 'Ações atrasadas', value: metrics.acoesAtrasadas, alert: true },
        ]} />
        <MyDayKpiCard title="Treinamentos" icon={GraduationCap} realized={metrics.horasRealizadas} goal={metrics.horasRealizadas + metrics.horasPendentes || null} unit=" h" onClick={() => open('Treinamentos da equipe')} lines={[
          { label: 'Pendentes', value: metrics.treinamentosPendentes }, { label: 'Horas faltam', value: hours(metrics.horasPendentes) }, { label: 'Atrasados', value: metrics.treinamentosAtrasados, alert: true },
        ]} />
      </div>

      <div className="border-t pt-3">
        <h2 className="text-sm font-semibold">Desempenho individual</h2>
        <p className="text-xs text-muted-foreground">{rows.length} colaborador(es) nos filtros atuais · clique no título para ordenar e na linha para ver os registros</p>
      </div>

      {rows.length === 0 ? <Card><CardContent className="p-6 text-center text-sm text-muted-foreground">Sem dados</CardContent></Card> : (
        <PerformanceTable rows={rows} commercialById={commercialById} onSelectMember={onSelectMember} />
      )}

      <Dialog open={!!drilldown} onOpenChange={(openState) => { if (!openState) setDrilldown(null); }}>
        <DialogContent className="max-w-2xl max-h-[85vh] overflow-y-auto">
          <DialogHeader><DialogTitle>{drilldown?.title}</DialogTitle><DialogDescription>Selecione um colaborador para consultar os registros no Meu Dia.</DialogDescription></DialogHeader>
          <div className="space-y-2">{drilldown?.rows.length === 0 ? <p className="text-sm text-muted-foreground">Nenhum colaborador neste recorte.</p> : drilldown?.rows.map((row) => (
            <button key={row.user_id} type="button" className="flex w-full flex-wrap items-center justify-between gap-2 rounded-md border p-3 text-left hover:bg-muted" onClick={() => { setDrilldown(null); onSelectMember(row); }}>
              <span><span className="block font-medium">{row.name}</span><span className="text-xs text-muted-foreground">{row.filial_nome ?? '—'} · {myDayMemberFunctionLabel(row)}</span></span>
              <Badge variant={teamPendingTotal(row) > 0 ? 'destructive' : 'secondary'}>{teamPendingTotal(row)} pendência(s)</Badge>
            </button>
          ))}</div>
        </DialogContent>
      </Dialog>
    </div>
  );
};


type SortKey = 'nome' | 'filial' | 'funcao' | 'visitas' | 'ligacoes' | 'atrasados' | 'treinamentos' | 'score';
const lateOf = (row: MyDayTeamRow) => row.retornos_atrasados + row.acoes_atrasadas + row.visitas_atrasadas;
const bandClass = (pct: number | null) => pct === null ? '' : ({ low: 'commercial-low', attention: 'commercial-attention', moderate: 'commercial-moderate', high: 'commercial-high' } as const)[performanceBand(pct)];

const ActivityCell: React.FC<{ value?: { realized: number; goal: number | null } }> = ({ value }) => {
  const realized = value?.realized ?? 0;
  const goal = value?.goal ?? null;
  if (goal === null || goal <= 0) return <div className="text-right leading-tight"><span className="font-medium">{fmtNumber(realized)}</span><span className="block text-[10px] text-muted-foreground">Sem meta</span></div>;
  const pct = commercialPercent({ realized, goal });
  return <div className={`ml-auto w-20 leading-tight ${bandClass(pct)}`}><div className="text-right"><span className="font-medium">{fmtNumber(realized)}</span><span className="text-muted-foreground">/{fmtNumber(goal)}</span></div><Progress value={pct ?? 0} className="commercial-progress mt-0.5 h-1" aria-label="Atingimento" /></div>;
};

const PerformanceTable: React.FC<{ rows: MyDayTeamRow[]; commercialById: Map<string, CommercialRow>; onSelectMember: (row: MyDayTeamRow) => void }> = ({ rows, commercialById, onSelectMember }) => {
  const [sort, setSort] = React.useState<{ key: SortKey; dir: 'asc' | 'desc' }>({ key: 'score', dir: 'asc' });
  const value = (row: MyDayTeamRow, key: SortKey): string | number | null => {
    const c = commercialById.get(row.user_id);
    switch (key) {
      case 'nome': return row.name;
      case 'filial': return row.filial_nome ?? '';
      case 'funcao': return myDayMemberFunctionLabel(row);
      case 'visitas': return c ? commercialPercent(c.visits) : null;
      case 'ligacoes': return c ? commercialPercent(c.calls) : null;
      case 'atrasados': return lateOf(row);
      case 'treinamentos': return trainingProgressOf(row).pending_count;
      case 'score': return c ? commercialPerformance(c).overall : null;
    }
  };
  const sorted = [...rows].sort((a, b) => {
    const av = value(a, sort.key), bv = value(b, sort.key);
    if (av === null || bv === null) return av === bv ? a.name.localeCompare(b.name, 'pt-BR') : av === null ? 1 : -1;
    const cmp = typeof av === 'string' ? av.localeCompare(String(bv), 'pt-BR') : av - (bv as number);
    return (sort.dir === 'asc' ? cmp : -cmp) || a.name.localeCompare(b.name, 'pt-BR');
  });
  const Head: React.FC<{ k: SortKey; label: string; right?: boolean; className?: string }> = ({ k, label, right, className = '' }) => {
    const active = sort.key === k;
    const Icon = !active ? ArrowUpDown : sort.dir === 'asc' ? ArrowUp : ArrowDown;
    return <TableHead className={`sticky top-0 z-10 h-9 bg-muted px-2 ${right ? 'text-right' : ''} ${className}`} aria-sort={active ? (sort.dir === 'asc' ? 'ascending' : 'descending') : 'none'}>
      <button type="button" className={`inline-flex items-center gap-1 whitespace-nowrap text-xs font-semibold ${active ? 'text-foreground' : ''}`} onClick={() => setSort((p) => ({ key: k, dir: p.key === k && p.dir === 'asc' ? 'desc' : 'asc' }))}>
        {label}<Icon className="h-3 w-3" />
      </button>
    </TableHead>;
  };
  return (
    <div className="max-h-[70vh] overflow-auto rounded-lg border">
      <table className="w-full min-w-[720px] caption-bottom text-sm">
        <TableHeader><TableRow>
          <Head k="nome" label="Colaborador" className="left-0 z-20 min-w-[200px]" />
          <Head k="filial" label="Filial" className="hidden md:table-cell" />
          <Head k="funcao" label="Função" className="hidden lg:table-cell" />
          <Head k="visitas" label="Visitas" right />
          <Head k="ligacoes" label="Ligações" right />
          <Head k="atrasados" label="Atrasados" right />
          <Head k="treinamentos" label="Trein." right />
          <Head k="score" label="Score" right />
        </TableRow></TableHeader>
        <TableBody>{sorted.map((row) => {
          const c = commercialById.get(row.user_id);
          const score = c ? commercialPerformance(c).overall : null;
          const late = lateOf(row);
          return (
            <TableRow key={row.user_id} className="cursor-pointer" tabIndex={0} onClick={() => onSelectMember(row)} onKeyDown={(e) => { if (e.key === 'Enter') onSelectMember(row); }}>
              <TableCell className="sticky left-0 bg-background px-2 py-1.5"><span className="block font-semibold leading-tight">{row.name}</span><span className="block text-[11px] leading-tight text-muted-foreground">{row.filial_nome ?? '—'} · {myDayMemberFunctionLabel(row)}</span></TableCell>
              <TableCell className="hidden px-2 py-1.5 text-xs md:table-cell">{row.filial_nome ?? '—'}</TableCell>
              <TableCell className="hidden px-2 py-1.5 text-xs lg:table-cell">{myDayMemberFunctionLabel(row)}</TableCell>
              <TableCell className="px-2 py-1.5"><ActivityCell value={c?.visits} /></TableCell>
              <TableCell className="px-2 py-1.5"><ActivityCell value={c?.calls} /></TableCell>
              <TableCell className={`px-2 py-1.5 text-right ${late > 0 ? 'font-semibold text-destructive' : 'text-muted-foreground'}`}>{late}</TableCell>
              <TableCell className="px-2 py-1.5 text-right text-xs">{trainingProgressOf(row).pending_count}</TableCell>
              <TableCell className="px-2 py-1.5">{score === null ? <span className="block text-right text-xs text-muted-foreground">Sem meta</span> : <div className={`ml-auto w-16 leading-tight ${bandClass(score)}`}><p className="commercial-value text-right font-bold">{formatCommercialPercent(score)}</p><Progress value={score} className="commercial-progress mt-0.5 h-1" aria-label="Score" /></div>}</TableCell>
            </TableRow>
          );
        })}</TableBody>
      </table>
    </div>
  );
};
