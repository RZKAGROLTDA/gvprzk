import React from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { MyClients } from '@/components/myclients/MyClients';
import { Card, CardHeader } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/skeleton';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { AlertCircle, CheckCircle2, RefreshCw } from 'lucide-react';
import { useIsMobile } from '@/hooks/use-mobile';
import { useMyDaySummary, useMyDayTeamSummary } from '@/hooks/useMyDay';
import { useUserRole } from '@/hooks/useUserRole';
import { useFiliaisList } from '@/hooks/useVacations';
import { MyDayKpiCard } from '@/components/myday/MyDayKpiCard';
import { MapPin, PhoneCall, RotateCcw } from 'lucide-react';
import { PendingBlock } from '@/components/myday/PendingBlock';
import { SeeAllDialog } from '@/components/myday/SeeAllDialog';
import { TeamFilters } from '@/components/myday/TeamFilters';
import { TeamOverview } from '@/components/myday/TeamOverview';
import { UserDayDialog } from '@/components/myday/UserDayDialog';
import { TrainingCard } from '@/components/myday/TrainingCard';
import { MyDayTrainingDialog } from '@/components/myday/MyDayTrainingDialog';
import { filterScopedMyDayTeamRows, myDaySelectedFiliais, sortMyDayTeamRows, type MyDayTeamSort, type MyDayTeamViewFilters } from '@/lib/myDayTraining';
import {
  bucketTotal,
  canSeeTeam,
  destinationFor,
  type MyDayBlock,
  type MyDayBucket,
  type MyDayItem,
  type MyDayTeamRow,
} from '@/lib/myDay';
import { parseLocalDate } from '@/lib/utils';
import { useActiveFilialFilter } from '@/hooks/useActiveFilialFilter';
import { CommercialHeadline, CommercialPeriodFilter, type PeriodRange } from '@/components/myday/CommercialPerformance';
import { commercialPerformance, type CommercialPeriod } from '@/lib/myDayPerformance';
import { MyDayShareMe, MyDayShareTeam } from '@/components/myday/MyDayShare';

const BUCKETS: MyDayBucket[] = ['overdue', 'today', 'upcoming'];

const MyDay: React.FC = () => {
  const navigate = useNavigate();
  const isMobile = useIsMobile();
  const [period, setPeriod] = React.useState<CommercialPeriod>('current_week');
  const [range, setRange] = React.useState<PeriodRange | null>(null);
  const { rawRoles, isLoading: rolesLoading } = useUserRole();

  const roles = (rawRoles ?? []) as string[];
  const showTeam = canSeeTeam(roles);
  const [params, setParams] = useSearchParams();
  const tab = params.get('dia_aba') || 'me';
  const setTab = (value: string) => setParams(prev => { const next = new URLSearchParams(prev); next.set('dia_aba', value); return next; }, {replace:true});
  const [member, setMember] = React.useState<MyDayTeamRow | null>(null);
  const [trainingOpen, setTrainingOpen] = React.useState(false);
  const [sort, setSort] = React.useState<MyDayTeamSort>('pendencias');
  const [viewFilters, setViewFilters] = React.useState<MyDayTeamViewFilters>({
    divisionals: null,
    filialIds: null,
    functions: null,
    userId: null,
    search: '',
  });

  const { allowedFiliais, isGlobal, isScopeReady, filialId: headerFilialId, isLoading: scopeLoading } = useActiveFilialFilter();
  // A Filial Ativa do cabeçalho alimenta o filtro de filiais do Meu Dia (nunca amplia o escopo).
  React.useEffect(() => {
    if (scopeLoading) return;
    setViewFilters((prev) => ({ ...prev, divisionals: null, filialIds: headerFilialId ? [headerFilialId] : null, userId: null }));
  }, [headerFilialId, scopeLoading]);
  const { data: filiais = [] } = useFiliaisList();
  const filialOptions = isGlobal
    ? (filiais as { id: string; nome: string }[])
    : allowedFiliais.map((f) => ({ id: f.id, nome: f.nome }));
  const selectedFilialIds = myDaySelectedFiliais(filialOptions, viewFilters);
  const narrowed = viewFilters.divisionals !== null || viewFilters.filialIds !== null;
  const { data, isLoading, isFetching, isError, refetch } = useMyDaySummary(period, range, narrowed ? selectedFilialIds : null, !scopeLoading);
  const team = useMyDayTeamSummary(
    { filialId: null, role: null, userId: null },
    showTeam && tab === 'team' && isScopeReady,
    period,
    selectedFilialIds,
    range,
  );

  const filteredTeamRows = React.useMemo(
    () => filterScopedMyDayTeamRows(team.data?.rows ?? [], viewFilters),
    [team.data?.rows, viewFilters],
  );
  const teamRows = React.useMemo(
    () => {
      if (sort === 'desempenho_asc' || sort === 'desempenho_desc') {
        const values = new Map((team.data?.commercial_rows ?? []).map((row) => [row.user_id, commercialPerformance(row).overall]));
        return [...filteredTeamRows].sort((a, b) => {
          const av = values.get(a.user_id) ?? null, bv = values.get(b.user_id) ?? null;
          if (av === null) return bv === null ? a.name.localeCompare(b.name, 'pt-BR') : 1;
          if (bv === null) return -1;
          return (sort === 'desempenho_asc' ? av - bv : bv - av) || a.name.localeCompare(b.name, 'pt-BR');
        });
      }
      return sortMyDayTeamRows(filteredTeamRows, sort);
    },
    [filteredTeamRows, sort, team.data?.commercial_rows],
  );

  const [dialog, setDialog] = React.useState<{
    open: boolean;
    block: MyDayBlock | null;
    bucket: MyDayBucket | null;
  }>({ open: false, block: null, bucket: null });

  const handleSelect = React.useCallback(
    (item: MyDayItem) => {
      navigate(destinationFor(item));
    },
    [navigate],
  );

  const handleSeeAll = React.useCallback((block: MyDayBlock, bucket: MyDayBucket) => {
    setDialog({ open: true, block, bucket });
  }, []);

  const todayLabel = React.useMemo(() => {
    const iso = data?.user?.today;
    const date = iso ? parseLocalDate(iso) : new Date();
    return date.toLocaleDateString('pt-BR', {
      weekday: 'long',
      day: '2-digit',
      month: 'long',
    });
  }, [data?.user?.today]);

  const allClear = !!data && BUCKETS.every((bucket) => bucketTotal(data, bucket) === 0);

  const personalView = (
    <>
      {isError ? (
        <Alert variant="destructive">
          <AlertCircle className="h-4 w-4" />
          <AlertTitle>Não foi possível carregar o Meu Dia</AlertTitle>
          <AlertDescription className="mt-2">
            <Button size="sm" onClick={() => void refetch()}>Tentar novamente</Button>
          </AlertDescription>
        </Alert>
      ) : isLoading || !data ? (
        <div className="space-y-4">
          <div className="grid grid-cols-2 gap-3">
            <Skeleton className="h-28 w-full" />
            <Skeleton className="h-28 w-full" />
          </div>
          <div className="space-y-3">
            <Skeleton className="h-24 w-full" />
            <Skeleton className="h-24 w-full" />
            <Skeleton className="h-24 w-full" />
          </div>
        </div>
      ) : (
        <>
          <div className="flex justify-end"><MyDayShareMe data={data as any} period={period} /></div>
          {data.commercial_rows && <CommercialHeadline value={data.commercial_rows[0] ? commercialPerformance(data.commercial_rows[0]).overall : null} />}
          <section className="space-y-2">
            <h2 className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
              Minha execução
            </h2>
            <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
              {(() => {
                const c = data.commercial_rows?.[0];
                const left = (a?: { realized: number; goal: number | null }) => a?.goal == null ? '—' : Math.max(Math.ceil(a.goal - a.realized), 0);
                return <>
                  <MyDayKpiCard title="Visitas" icon={MapPin} realized={c?.visits.realized ?? 0} goal={c?.visits.goal ?? null} onClick={() => handleSeeAll('visit_schedules', 'overdue')} lines={[
                    { label: 'Hoje', value: Number(data.goals?.visitas?.realizado_hoje ?? 0) }, { label: 'Faltam', value: left(c?.visits) }, { label: 'Atrasadas', value: data.visit_schedules.overdue_count, alert: true },
                  ]} />
                  <MyDayKpiCard title="Ligações" icon={PhoneCall} realized={c?.calls.realized ?? 0} goal={c?.calls.goal ?? null} onClick={() => handleSeeAll('open_tasks', 'today')} lines={[
                    { label: 'Hoje', value: Number(data.goals?.ligacoes?.realizado_hoje ?? 0) }, { label: 'Faltam', value: left(c?.calls) }, { label: 'Meta de hoje', value: data.goals?.ligacoes?.meta_hoje ?? '—' },
                  ]} />
                  <MyDayKpiCard title="Retornos e Ações" icon={RotateCcw} realized={data.returns.overdue_count + data.open_tasks.overdue_count} goal={null} goalLabel="" onClick={() => handleSeeAll('returns', 'overdue')} lines={[
                    { label: 'Hoje', value: data.returns.today_count + data.open_tasks.today_count }, { label: 'Retornos atrasados', value: data.returns.overdue_count, alert: true }, { label: 'Ações atrasadas', value: data.open_tasks.overdue_count, alert: true },
                  ]} />
                  <TrainingCard onClick={() => setTrainingOpen(true)} />
                </>;
              })()}
            </div>
          </section>

          <section className="space-y-2">
            <h2 className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
              Pendências
            </h2>

            {allClear && (
              <Card className="border-primary/30">
                <CardHeader className="py-3">
                  <p className="flex items-center gap-2 text-sm text-muted-foreground">
                    <CheckCircle2 className="h-4 w-4 text-primary" />
                    Você está em dia com suas atividades.
                  </p>
                </CardHeader>
              </Card>
            )}

            <div className="space-y-3">
              {BUCKETS.map((bucket) => (
                <PendingBlock
                  key={bucket}
                  bucket={bucket}
                  summary={data}
                  // Mobile: só "Atrasado" aberto. Desktop: todos abertos.
                  defaultOpen={isMobile ? bucket === 'overdue' : true}
                  onSelect={handleSelect}
                  onSeeAll={handleSeeAll}
                />
              ))}
            </div>
          </section>
        </>
      )}
    </>
  );

  return (
    <div className="space-y-4">
      <div className="flex items-start justify-between gap-3">
        <div>
          <h1 className="text-xl sm:text-2xl font-bold">Meu Dia</h1>
          <p className="text-xs sm:text-sm text-muted-foreground capitalize">{todayLabel}</p>
        </div>
        <Button
          variant="outline"
          size="sm"
          onClick={() => (tab === 'team' ? void team.refetch() : void refetch())}
          disabled={tab === 'team' ? team.isFetching : isFetching}
          className="shrink-0"
        >
          <RefreshCw
            className={`mr-2 h-4 w-4 ${
              (tab === 'team' ? team.isFetching : isFetching) ? 'animate-spin' : ''
            }`}
          />
          Atualizar
        </Button>
      </div>

      {tab !== 'clients' && <CommercialPeriodFilter period={period} onChange={setPeriod} range={range} onRangeChange={setRange} today={data?.user?.today} window={tab === 'team' ? team.data?.commercial_window : data?.commercial_window} />}
      {tab !== 'clients' && showTeam && !rolesLoading && filialOptions.length > 0 && (
        <TeamFilters filiais={filialOptions} filters={viewFilters} onChange={setViewFilters} rows={team.data?.rows ?? []} />
      )}

      {!rolesLoading ? (
        <Tabs value={tab} onValueChange={setTab} className="space-y-4">
          <TabsList className="w-full sm:w-auto">
            <TabsTrigger value="me" className="flex-1 sm:flex-none">
              Minha visão
            </TabsTrigger>
            {showTeam && <TabsTrigger value="team" className="flex-1 sm:flex-none">
              Minha equipe
            </TabsTrigger>}
            <TabsTrigger value="clients" className="flex-1 sm:flex-none">Meus Clientes</TabsTrigger>
          </TabsList>

          <TabsContent value="me" className="space-y-4">
            {personalView}
          </TabsContent>

          <TabsContent value="clients"><MyClients filiais={filialOptions} enabled={tab === 'clients' && isScopeReady}/></TabsContent>
          {showTeam && <TabsContent value="team" className="space-y-4">
            {team.data && <div className="flex justify-end"><MyDayShareTeam rows={filteredTeamRows} allRows={team.data.rows ?? []} commercialRows={team.data.commercial_rows} window={team.data.commercial_window} period={period} filters={viewFilters} filiais={filialOptions} selectedFilialIds={selectedFilialIds} /></div>}
            <TeamOverview
              data={team.data}
              rows={teamRows}
              isLoading={team.isLoading}
              isError={team.isError}
              onRetry={() => void team.refetch()}
              onSelectMember={setMember}
              sort={sort}
              onSortChange={setSort}
              commercialRows={team.data?.commercial_rows}
            />
          </TabsContent>}
        </Tabs>
      ) : (
        personalView
      )}

      <SeeAllDialog
        open={dialog.open}
        block={dialog.block}
        bucket={dialog.bucket}
        onOpenChange={(open) => setDialog((prev) => ({ ...prev, open }))}
        onSelect={(item) => {
          setDialog((prev) => ({ ...prev, open: false }));
          handleSelect(item);
        }}
      />

      <MyDayTrainingDialog open={trainingOpen} onOpenChange={setTrainingOpen} />

      <UserDayDialog
        open={!!member}
        member={member}
        filialId={selectedFilialIds.length === 1 ? selectedFilialIds[0] : null}
        filialIds={selectedFilialIds}
        commercial={team.data?.commercial_rows?.find((row) => row.user_id === member?.user_id)}
        onOpenChange={(open) => {
          if (!open) setMember(null);
        }}
      />
    </div>
  );
};

export default MyDay;
