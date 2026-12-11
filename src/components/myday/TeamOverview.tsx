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
import { TrainingProgressContent } from '@/components/myday/TrainingProgressContent';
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

  return (
    <div className="space-y-4">
      {commercialRows && <CommercialHeadline value={teamCommercialPerformance(selectedCommercial)} empty={rows.length === 0} />}
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
        <TopCard label="Total de colaboradores" value={metrics.colaboradores} onClick={() => open('Todos os colaboradores')} />
        <TopCard label="Colaboradores com pendências" value={metrics.comPendencias} alert onClick={() => open('Colaboradores com pendências', rows.filter((row) => teamPendingTotal(row) > 0))} />
        <TopCard label="Total de pendências" value={metrics.totalPendencias} alert onClick={() => open('Colaboradores e suas pendências', rows.filter((row) => teamPendingTotal(row) > 0))} />
      </div>

      <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-4">
        <GroupCard title="Visitas" icon={MapPin} onClick={() => open('Visitas da equipe')} items={[
          ['Realizadas hoje', metrics.visitasHoje], ['Meta de hoje', goalLabel(todayGoal('visitas_meta_hoje'))],
          ['Realizadas no período', visitsPeriod.realized], ['Meta do período', goalLabel(visitsPeriod.goal)],
          ['Atingimento do período', formatCommercialPercent(visitsPeriod.percent)], ['Restante para a meta', goalLabel(visitsPeriod.remaining)],
          ['Visitas atrasadas', metrics.visitasAtrasadas],
        ]} />
        <GroupCard title="Ligações e prospecções" icon={PhoneCall} onClick={() => open('Ligações e prospecções da equipe')} items={[
          ['Realizadas hoje', metrics.ligacoesHoje], ['Meta diária', goalLabel(todayGoal('ligacoes_meta_hoje'))],
          ['Realizadas no período', callsPeriod.realized], ['Meta do período', goalLabel(callsPeriod.goal)],
          ['Atingimento do período', formatCommercialPercent(callsPeriod.percent)], ['Restante para a meta', goalLabel(callsPeriod.remaining)],
          ['Colaboradores abaixo da meta', callsPeriod.below],
        ]} />
        <GroupCard title="Retornos e próximas ações" icon={RotateCcw} onClick={() => open('Retornos e próximas ações da equipe')} items={[
          ['Retornos atrasados', metrics.retornosAtrasados], ['Retornos de hoje', metrics.retornosHoje],
          ['Próximas ações atrasadas', metrics.acoesAtrasadas], ['Próximas ações de hoje', metrics.acoesHoje],
        ]} />
        <GroupCard title="Treinamentos" icon={GraduationCap} onClick={() => open('Treinamentos da equipe')} items={[
          ['Obrigatórios pendentes', metrics.treinamentosPendentes], ['Agendados pendentes', metrics.treinamentosAgendados],
          ['Não agendados', metrics.treinamentosNaoAgendados], ['Atrasados', metrics.treinamentosAtrasados],
          ['Horas restantes', hours(metrics.horasPendentes)], ['Horas realizadas', hours(metrics.horasRealizadas)], ['Abaixo do ritmo esperado', metrics.treinamentosAbaixo],
          ['Execução da meta anual', `${format(metrics.execucaoAnual)}%`],
        ]} />
      </div>

      <div className="flex flex-wrap items-end justify-between gap-3 border-t pt-3">
        <div><h2 className="text-sm font-semibold">Acompanhamento por colaborador</h2><p className="text-xs text-muted-foreground">{rows.length} colaborador(es) nos filtros atuais</p></div>
        <div className="w-full space-y-1 sm:w-56"><Label className="text-xs text-muted-foreground">Ordenar por</Label><Select value={sort} onValueChange={(value) => onSortChange(value as MyDayTeamSort)}><SelectTrigger><SelectValue /></SelectTrigger><SelectContent>{commercialRows && <><SelectItem value="desempenho_asc">Menor desempenho</SelectItem><SelectItem value="desempenho_desc">Maior desempenho</SelectItem></>}<SelectItem value="pendencias">Mais pendências</SelectItem><SelectItem value="nome">Nome</SelectItem><SelectItem value="filial">Filial</SelectItem><SelectItem value="treinamentos">Situação dos treinamentos</SelectItem></SelectContent></Select></div>
      </div>

      {rows.length === 0 ? <Card><CardContent className="p-6 text-center text-sm text-muted-foreground">Sem dados</CardContent></Card> : (
        <div className="grid gap-3 lg:grid-cols-2">{rows.map((row) => <MemberCard key={row.user_id} row={row} commercial={commercialById.get(row.user_id)} onOpen={() => onSelectMember(row)} />)}</div>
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

const TopCard: React.FC<{ label: string; value: number; alert?: boolean; onClick: () => void }> = ({ label, value, alert, onClick }) => (
  <button type="button" onClick={onClick} className="text-left"><Card className="h-full transition-colors hover:border-primary/40"><CardContent className="flex items-center gap-3 p-3"><Users className={`h-5 w-5 ${alert && value > 0 ? 'text-destructive' : 'text-primary'}`} /><div><p className="text-xs text-muted-foreground">{label}</p><p className="text-2xl font-bold">{value}</p></div></CardContent></Card></button>
);

const GroupCard: React.FC<{ title: string; icon: React.ComponentType<{ className?: string }>; items: [string, string | number][]; onClick: () => void }> = ({ title, icon: Icon, items, onClick }) => (
  <button type="button" onClick={onClick} className="h-full text-left"><Card className="h-full transition-colors hover:border-primary/40"><CardContent className="space-y-3 p-3"><div className="flex items-center gap-2"><Icon className="h-4 w-4 text-primary" /><h3 className="text-sm font-semibold">{title}</h3></div><dl className="space-y-2">{items.map(([label, value]) => <div key={label} className="flex items-center justify-between gap-2 text-xs"><dt className="text-muted-foreground">{label}</dt><dd className="text-right font-semibold">{value}</dd></div>)}</dl><p className="text-[11px] font-medium text-primary">Ver colaboradores e registros</p></CardContent></Card></button>
);

const MemberCard: React.FC<{ row: MyDayTeamRow; commercial?: CommercialRow; onOpen: () => void }> = ({ row, commercial, onOpen }) => {
  const training = trainingProgressOf(row);
  const summary: [string, number | string][] = [
    ['Visitas pendentes', row.visitas_nao_se_aplica ? 'Não se aplica' : Number(row.visitas_pendencia_semana ?? 0)],
    ['Ligações pendentes', Number(row.ligacoes_pendencia_semana ?? 0)],
    ['Retornos atrasados', row.retornos_atrasados],
    ['Ações atrasadas', row.acoes_atrasadas],
    ['Treinamentos pendentes', training.pending_count],
  ];
  const performance = commercial ? commercialPerformance(commercial) : null;
  return (
    <Card>{commercial && <div className="space-y-2 border-b p-3"><CommercialMetric label="Desempenho geral" value={performance?.overall ?? null} /><div className="grid grid-cols-1 gap-3 sm:grid-cols-2"><CommercialMetric label="Visitas" value={performance?.visits ?? null} /><CommercialMetric label="Ligações" value={performance?.calls ?? null} /></div></div>}<Collapsible><CollapsibleTrigger asChild><button type="button" className="w-full p-3 text-left"><div className="flex items-start justify-between gap-2"><div className="min-w-0"><p className="truncate font-semibold">{row.name}</p><p className="truncate text-xs text-muted-foreground">{row.filial_nome ?? '—'} · {myDayMemberFunctionLabel(row)}</p></div><ChevronDown className="h-4 w-4 shrink-0 text-muted-foreground" /></div><div className="mt-3 grid grid-cols-2 gap-2 sm:grid-cols-5">{summary.map(([label, value]) => <div key={label} className="rounded-md bg-muted/60 p-2"><p className="text-[10px] leading-tight text-muted-foreground">{label}</p><p className={`mt-1 font-semibold ${typeof value === 'number' && value > 0 ? 'text-destructive' : ''}`}>{value}</p></div>)}</div></button></CollapsibleTrigger><CollapsibleContent><div className="space-y-4 border-t p-3"><div className="grid grid-cols-2 gap-2 text-xs sm:grid-cols-4"><ActivityMetric label="Visitas hoje" value={row.visitas_hoje ?? 0} /><ActivityMetric label="Ligações hoje" value={row.ligacoes_hoje ?? 0} /><ActivityMetric label="Visitas no período" value={commercial?.visits.realized ?? 0} /><ActivityMetric label="Ligações no período" value={commercial?.calls.realized ?? 0} /><ActivityMetric label="Visitas atrasadas" value={row.visitas_atrasadas} /><ActivityMetric label="Total de pendências" value={teamPendingTotal(row)} /></div><TrainingProgressContent progress={training} compact onSelectTraining={onOpen} /><Button variant="outline" size="sm" onClick={onOpen}><CalendarClock className="mr-2 h-4 w-4" /> Abrir atividades do colaborador</Button></div></CollapsibleContent></Collapsible></Card>
  );
};

const ActivityMetric: React.FC<{ label: string; value: number }> = ({ label, value }) => <div className="rounded-md border p-2"><p className="text-muted-foreground">{label}</p><p className="mt-1 text-base font-semibold">{value}</p></div>;
