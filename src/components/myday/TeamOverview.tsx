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
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { MyDayKpiCard, fmtNumber } from './MyDayKpiCard';
import { CommercialHeadline, CommercialMetric } from './CommercialPerformance';
import { commercialPerformance, filteredCommercialRows, formatCommercialPercent, teamActivityPeriod, teamCommercialPerformance, type CommercialRow } from '@/lib/myDayPerformance';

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

      <div className="flex flex-wrap items-end justify-between gap-3 border-t pt-3">
        <div><h2 className="text-sm font-semibold">Desempenho individual</h2><p className="text-xs text-muted-foreground">{rows.length} colaborador(es) nos filtros atuais · clique para ver os registros</p></div>
        <div className="w-full space-y-1 sm:w-56"><Label className="text-xs text-muted-foreground">Ordenar por</Label><Select value={sort} onValueChange={(value) => onSortChange(value as MyDayTeamSort)}><SelectTrigger><SelectValue /></SelectTrigger><SelectContent>{commercialRows && <><SelectItem value="desempenho_asc">Menor desempenho</SelectItem><SelectItem value="desempenho_desc">Maior desempenho</SelectItem></>}<SelectItem value="pendencias">Mais pendências</SelectItem><SelectItem value="nome">Nome</SelectItem><SelectItem value="filial">Filial</SelectItem><SelectItem value="treinamentos">Situação dos treinamentos</SelectItem></SelectContent></Select></div>
      </div>

      {rows.length === 0 ? <Card><CardContent className="p-6 text-center text-sm text-muted-foreground">Sem dados</CardContent></Card> : (
        <div className="overflow-x-auto rounded-lg border">
          <Table>
            <TableHeader><TableRow>
              <TableHead>Colaborador</TableHead><TableHead className="text-right whitespace-nowrap">Visitas</TableHead><TableHead className="text-right whitespace-nowrap">Ligações</TableHead>
              <TableHead className="text-right whitespace-nowrap">Atrasados</TableHead><TableHead className="text-right whitespace-nowrap">Treinamentos</TableHead><TableHead className="text-right whitespace-nowrap">Score</TableHead>
            </TableRow></TableHeader>
            <TableBody>{rows.map((row) => {
              const c = commercialById.get(row.user_id);
              const perf = c ? commercialPerformance(c) : null;
              const late = row.retornos_atrasados + row.acoes_atrasadas + row.visitas_atrasadas;
              return (
                <TableRow key={row.user_id} className="cursor-pointer" onClick={() => onSelectMember(row)}>
                  <TableCell><span className="block font-medium">{row.name}</span><span className="text-xs text-muted-foreground">{row.filial_nome ?? '—'} · {myDayMemberFunctionLabel(row)}</span></TableCell>
                  <TableCell className="text-right whitespace-nowrap">{fmtNumber(c?.visits.realized ?? 0)} / {c?.visits.goal == null ? '—' : fmtNumber(c.visits.goal)}</TableCell>
                  <TableCell className="text-right whitespace-nowrap">{fmtNumber(c?.calls.realized ?? 0)} / {c?.calls.goal == null ? '—' : fmtNumber(c.calls.goal)}</TableCell>
                  <TableCell className={`text-right ${late > 0 ? 'font-semibold text-destructive' : ''}`}>{late}</TableCell>
                  <TableCell className="text-right">{trainingProgressOf(row).pending_count}</TableCell>
                  <TableCell className="text-right whitespace-nowrap font-semibold">{formatCommercialPercent(perf?.overall ?? null)}</TableCell>
                </TableRow>
              );
            })}</TableBody>
          </Table>
        </div>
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

