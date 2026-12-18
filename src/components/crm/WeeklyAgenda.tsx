import React, { useMemo, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import {
  CalendarIcon, ChevronLeft, ChevronRight, MapPin, Phone, Users as UsersIcon, X, Activity,
  ArrowLeft, Clock, CheckCircle2, AlertCircle, CalendarClock, ExternalLink,
} from 'lucide-react';
import { ClientFilter, matchesClient, type SelectedClient } from '@/components/ClientFilter';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { TaskEditModal } from '@/components/TaskEditModal';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { Calendar } from '@/components/ui/calendar';
import { supabase } from '@/integrations/supabase/client';
import { useFilteredConsultants } from '@/hooks/useFilteredConsultants';
import { useActiveFilialFilter } from '@/hooks/useActiveFilialFilter';
import { WeeklyAgendaDay } from '@/hooks/useWeeklyAgenda';
import { clientRpcParams } from '@/components/ClientFilter';
import { FollowupRow } from '@/hooks/useFollowups';
import { useAuth } from '@/hooks/useAuth';
import { useCommercialTransferView } from '@/hooks/useCommercialTransferView';
import { withoutReceivedOnly } from '@/lib/commercialTransferView';
import { cn } from '@/lib/utils';
import { CRM_DIVISIONAIS, divisionalOfFilial } from '@/lib/crmDivisional';
import { summarize, type SummaryActivity, type SummaryRow } from '@/lib/agendaFilialSummary';
import { MultiCheckFilter } from '@/components/crm/MultiCheckFilter';
import { SELLER_FUNCTION_LABELS, SELLER_FUNCTION_ORDER, sellerFunctionOf, type SellerFunction } from '@/lib/crmSellerFunction';
import { ArrowDownWideNarrow, ArrowUpNarrowWide, ChevronDown } from 'lucide-react';

const WEEK_DAYS_SHORT = ['Dom', 'Seg', 'Ter', 'Qua', 'Qui', 'Sex', 'Sáb'];
const WEEK_DAYS_FULL = ['Domingo', 'Segunda', 'Terça', 'Quarta', 'Quinta', 'Sexta', 'Sábado'];

const startOfDay = (d: Date) => { const x = new Date(d); x.setHours(0, 0, 0, 0); return x; };
const addDays = (d: Date, n: number) => { const x = new Date(d); x.setDate(x.getDate() + n); return x; };
const startOfWeekMon = (d: Date) => { const x = startOfDay(d); x.setDate(x.getDate() - ((x.getDay() + 6) % 7)); return x; };
const fmt = (d: Date) => d.toLocaleDateString('pt-BR', { day: '2-digit', month: '2-digit' });
const toISO = (d: Date) =>
  `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
const parseISO = (s: string) => { const [y, m, d] = s.split('-').map(Number); return new Date(y, (m ?? 1) - 1, d ?? 1); };
const isISO = (s: string | null): s is string => !!s && /^\d{4}-\d{2}-\d{2}$/.test(s);

type RangeMode = 'week' | 'month' | 'last30' | 'custom';
const FOLLOWUP_COLS =
  'id, task_id, client_name, client_code, activity_type, activity_date, next_return_date, return_notes, followup_status, priority, client_temperature, responsible_user_id, filial_id, notes, created_by, created_at, updated_at';

const TYPE_LABEL: Record<string, string> = {
  visita: 'Visita', ligacao: 'Ligação', checklist: 'Checklist', reuniao: 'Reunião', outro: 'Outro', visita_tecnica: 'Visita técnica',
};
const STATUS_LABEL: Record<string, string> = {
  pendente: 'Pendente', concluido: 'Realizada', cancelado: 'Cancelada', reagendado: 'Reagendada',
};

const clientKey = (f: { client_code?: string | null; client_name?: string | null }) =>
  (f.client_code?.trim().toLowerCase() || f.client_name?.trim().toLowerCase() || '');

type AgendaView = 'day' | 'filial';
const AGENDA_VIEWS: { key: AgendaView; label: string }[] = [
  { key: 'day', label: 'Dia a Dia' },
  { key: 'filial', label: 'Resumo por Filial' },
];

export const WeeklyAgenda: React.FC = () => {
  const { user } = useAuth();
  const queryClient = useQueryClient();
  const [sp, setSp] = useSearchParams();
  const [selectedTaskId, setSelectedTaskId] = useState<string | null>(null);
  const [client, setClient] = useState<SelectedClient | null>(null);
  // Alternância entre as duas visualizações: sempre começa em "Dia a Dia" (não vai para a URL).
  const [view, setView] = useState<AgendaView>('day');
  // Seleções múltiplas: null = todas as opções disponíveis (padrão ao abrir).
  const [pickedFiliais, setPickedFiliais] = useState<string[] | null>(null);
  const [pickedFuncs, setPickedFuncs] = useState<SellerFunction[] | null>(null);

  const setParams = (patch: Record<string, string | null>) => {
    const next = new URLSearchParams(sp);
    Object.entries(patch).forEach(([k, v]) => (v === null || v === '' ? next.delete(k) : next.set(k, v)));
    setSp(next, { replace: true });
  };

  // Período (na URL, preservado entre visões)
  const mode = (['week', 'month', 'last30', 'custom'].includes(sp.get('periodo') ?? '') ? sp.get('periodo') : 'week') as RangeMode;
  const anchor = isISO(sp.get('semana')) ? startOfWeekMon(parseISO(sp.get('semana')!)) : startOfWeekMon(new Date());
  const customStart = isISO(sp.get('de')) ? parseISO(sp.get('de')!) : undefined;
  const customEnd = isISO(sp.get('ate')) ? parseISO(sp.get('ate')!) : undefined;
  const selectedDayISO = isISO(sp.get('dia')) ? sp.get('dia')! : null;
  const divisional = sp.get('div') ?? 'all';
  const seller = sp.get('vend') ?? 'all';

  const { startDate, endDate } = useMemo(() => {
    const today = startOfDay(new Date());
    if (mode === 'month') return { startDate: new Date(today.getFullYear(), today.getMonth(), 1), endDate: new Date(today.getFullYear(), today.getMonth() + 1, 0) };
    if (mode === 'last30') return { startDate: addDays(today, -29), endDate: today };
    if (mode === 'custom' && customStart && customEnd) {
      return customStart <= customEnd ? { startDate: customStart, endDate: customEnd } : { startDate: customEnd, endDate: customStart };
    }
    return { startDate: anchor, endDate: addDays(anchor, 6) };
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [mode, anchor.getTime(), customStart?.getTime(), customEnd?.getTime()]);
  const rangeDays = Math.round((endDate.getTime() - startDate.getTime()) / 86_400_000) + 1;

  // Escopo de filial (servidor é a autoridade; aqui só restringimos)
  const { setFilial, filialId: scopedFilialId, allowedFiliais, isGlobal, isScopeReady } = useActiveFilialFilter();
  const { data: allFiliais = [] } = useQuery({
    queryKey: ['filiais-options'],
    staleTime: 15 * 60 * 1000,
    enabled: isGlobal,
    queryFn: async () => {
      const { data, error } = await supabase.from('filiais').select('id, nome').order('nome').limit(200);
      if (error) throw error;
      return data ?? [];
    },
  });
  const visibleFiliais = (isGlobal ? allFiliais : allowedFiliais.map((f) => ({ id: f.id, nome: f.nome })))
    .map((f) => ({ ...f, div: divisionalOfFilial(f.nome) }));
  const availableDivs = CRM_DIVISIONAIS.filter((d) => visibleFiliais.some((f) => f.div === d));
  // Usuário não global fica na filial resolvida pelo escopo (CRM não é multi-filial para ele).
  const divFiliais = divisional === 'all' ? visibleFiliais : visibleFiliais.filter((f) => f.div === divisional);
  const filialOptions = !isGlobal && scopedFilialId ? divFiliais.filter((f) => f.id === scopedFilialId) : divFiliais;
  const selectedFiliais = pickedFiliais === null ? filialOptions : filialOptions.filter((f) => pickedFiliais.includes(f.id));
  const allFiliaisPicked = selectedFiliais.length === filialOptions.length;

  // IDs efetivos: null só quando o global mantém todo o escopo sem divisional
  const filialIds: string[] | null = isGlobal && divisional === 'all' && allFiliaisPicked && pickedFiliais === null
    ? null : selectedFiliais.map((f) => f.id);
  const singleFilialId = selectedFiliais.length === 1 ? selectedFiliais[0].id : (!isGlobal ? scopedFilialId : null);

  const { consultants } = useFilteredConsultants(isGlobal ? null : scopedFilialId);
  const filialNameById = useMemo(() => new Map(visibleFiliais.map((f) => [f.id, f.nome])), [visibleFiliais]);
  const inFiliais = filialIds ? consultants.filter((c) => !c.filial_id || filialIds.includes(c.filial_id)) : consultants;
  const withFunc = inFiliais.map((c) => ({ ...c, func: sellerFunctionOf(c.role, c.filial_id ? filialNameById.get(c.filial_id) : null) }));
  const funcOptions = SELLER_FUNCTION_ORDER.filter((k) => withFunc.some((c) => c.func === k));
  const selectedFuncs = pickedFuncs === null ? funcOptions : funcOptions.filter((k) => pickedFuncs.includes(k));
  const allFuncsPicked = pickedFuncs === null || selectedFuncs.length === funcOptions.length;
  const sellerOptions = allFuncsPicked ? withFunc : withFunc.filter((c) => selectedFuncs.includes(c.func));
  const consultantNameById = useMemo(() => new Map(consultants.map((c) => [c.id, c.name])), [consultants]);

  // Responsáveis: vendedor escolhido, ou os vendedores das funções escolhidas, ou sem filtro
  const responsible = seller !== 'all' ? seller : null;
  const responsibleIds: string[] | null = responsible ? [responsible] : allFuncsPicked ? null : sellerOptions.map((c) => c.id);
  const byFunction = !responsible && responsibleIds !== null;
  const hasScope = (filialIds === null || filialIds.length > 0) && (responsibleIds === null || responsibleIds.length > 0);
  const startStr = toISO(startDate);
  const endStr = toISO(endDate);

  // Agenda por dia (soma por filial quando a divisional tem várias)
  const { data: rpcDays = [], isLoading: loadingRpc } = useQuery({
    queryKey: ['weekly_followups_agenda', user?.id, startStr, endStr, responsible, filialIds, client ?? null],
    enabled: !!user?.id && isScopeReady && hasScope && !byFunction,
    staleTime: 60_000,
    queryFn: async (): Promise<WeeklyAgendaDay[]> => {
      const targets = filialIds ?? [null];
      const results = await Promise.all(targets.map(async (fid) => {
        const { data, error } = await supabase.rpc('get_weekly_followups_agenda', {
          p_start_date: startStr, p_end_date: endStr, p_responsible_user_id: responsible, p_filial_id: fid,
          ...clientRpcParams(client),
        } as any);
        if (error) throw error;
        return (data ?? []) as any[];
      }));
      const byDay = new Map<string, WeeklyAgendaDay>();
      results.flat().forEach((r) => {
        const cur = byDay.get(r.day) ?? { day: r.day, total_activities: 0, visitas: 0, ligacoes: 0, checklists: 0, unique_clients: 0 };
        cur.total_activities += Number(r.total_activities) || 0;
        cur.visitas += Number(r.visitas) || 0;
        cur.ligacoes += Number(r.ligacoes) || 0;
        cur.checklists += Number(r.checklists) || 0;
        cur.unique_clients += Number(r.unique_clients) || 0;
        byDay.set(r.day, cur);
      });
      return [...byDay.values()].sort((a, b) => a.day.localeCompare(b.day));
    },
  });


  // Detalhe do dia
  // Histórico recebido não entra nas atividades de quem o recebeu.
  const { index: transferIndex } = useCommercialTransferView();
  const { data: dayItemsRaw = [], isLoading: loadingDay } = useQuery({
    queryKey: ['agenda-day-details', user?.id, selectedDayISO, responsibleIds, filialIds, client],
    enabled: !!user?.id && !!selectedDayISO && isScopeReady && hasScope,
    staleTime: 5 * 60_000,
    queryFn: async (): Promise<FollowupRow[]> => {
      const [y, m, d] = selectedDayISO!.split('-').map(Number);
      const startUtc = new Date(Date.UTC(y, m - 1, d));
      const endUtc = new Date(startUtc.getTime() + 86_400_000);
      let q = supabase.from('task_followups').select(FOLLOWUP_COLS)
        .gte('activity_date', startUtc.toISOString()).lt('activity_date', endUtc.toISOString())
        .order('activity_date', { ascending: true }).limit(1000);
      if (responsibleIds) q = q.in('responsible_user_id', responsibleIds);
      if (filialIds) q = q.in('filial_id', filialIds);
      const { data, error } = await q;
      if (error) throw error;
      return ((data ?? []) as FollowupRow[]).filter((f) => matchesClient(client, f.client_code, f.client_name));
    },
  });

  // Resumo por filial: mesmas atividades e filtros, paginadas por id sob RLS
  type RangeAct = SummaryActivity & { task_id: string | null; activity_date: string };
  const dayItems = useMemo(() => withoutReceivedOnly(dayItemsRaw, transferIndex), [dayItemsRaw, transferIndex]);
  const { data: rangeActsRaw = [], isLoading: loadingRange } = useQuery({
    queryKey: ['agenda-range-acts', user?.id, startStr, endStr, responsibleIds, filialIds, client ?? null],
    enabled: !selectedDayISO && !!user?.id && isScopeReady && hasScope,
    staleTime: 5 * 60_000,
    queryFn: async (): Promise<RangeAct[]> => {
      const startUtc = new Date(Date.UTC(startDate.getFullYear(), startDate.getMonth(), startDate.getDate()));
      const endUtc = new Date(Date.UTC(endDate.getFullYear(), endDate.getMonth(), endDate.getDate() + 1));
      const out: RangeAct[] = [];
      let last: string | null = null;
      for (let i = 0; i < 100; i++) {
        let q = supabase.from('task_followups')
          .select('id, task_id, filial_id, responsible_user_id, activity_type, activity_date, client_code, client_name')
          .gte('activity_date', startUtc.toISOString()).lt('activity_date', endUtc.toISOString())
          .order('id', { ascending: true }).limit(1000);
        if (last) q = q.gt('id', last);
        if (responsibleIds) q = q.in('responsible_user_id', responsibleIds);
        if (filialIds) q = q.in('filial_id', filialIds);
        const { data, error } = await q;
        if (error) throw error;
        const page = (data ?? []) as RangeAct[];
        out.push(...page.filter((f) => matchesClient(client, f.client_code, f.client_name)));
        if (page.length < 1000) break;
        last = page[page.length - 1].id;
      }
      return out;
    },
  });
  const rangeActs = useMemo(() => withoutReceivedOnly(rangeActsRaw, transferIndex), [rangeActsRaw, transferIndex]);
  const summaryFiliais = selectedFiliais.map((f) => ({ key: f.id, label: f.nome }));

  // Com filtro de função, o dia a dia usa a mesma regra da função do servidor
  // (contagens por tipo e clientes distintos por dia) sobre as atividades já carregadas.
  const daysFromActs = useMemo((): WeeklyAgendaDay[] => {
    if (!byFunction) return [];
    const map = new Map<string, WeeklyAgendaDay & { set: Set<string> }>();
    for (let d = new Date(startDate); d <= endDate; d = addDays(d, 1)) {
      const k = toISO(d);
      map.set(k, { day: k, total_activities: 0, visitas: 0, ligacoes: 0, checklists: 0, unique_clients: 0, set: new Set() });
    }
    rangeActs.forEach((a) => {
      const cur = map.get(new Date(a.activity_date).toISOString().slice(0, 10));
      if (!cur) return;
      cur.total_activities++;
      if (a.activity_type === 'visita') cur.visitas++;
      if (a.activity_type === 'ligacao') cur.ligacoes++;
      if (a.activity_type === 'checklist') cur.checklists++;
      cur.set.add(clientKey(a));
    });
    return [...map.values()].map(({ set, ...d }) => ({ ...d, unique_clients: set.size }));
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [byFunction, rangeActs, startStr, endStr]);
  const isLoading = byFunction ? loadingRange : loadingRpc;
  const days = byFunction ? daysFromActs : rpcDays;
  const totals = useMemo(() => ({
    total: days.reduce((s, d) => s + d.total_activities, 0),
    visitas: days.reduce((s, d) => s + d.visitas, 0),
    ligacoes: days.reduce((s, d) => s + d.ligacoes, 0),
    clientes: days.reduce((s, d) => s + d.unique_clients, 0),
  }), [days]);
  const maxActivities = days.reduce((m, d) => Math.max(m, d.total_activities), 0);

  // Ações de filtro
  const goWeek = (d: Date) => setParams({ periodo: null, semana: toISO(startOfWeekMon(d)), de: null, ate: null, dia: null });
  const openDay = (iso: string) => setParams({ dia: iso });
  const clearFilters = () => {
    setFilial('all');
    setPickedFiliais(null);
    setPickedFuncs(null);
    setClient(null);
    setParams({ periodo: null, semana: null, de: null, ate: null, dia: null, div: null, vend: null });
  };
  const hasFilters = divisional !== 'all' || pickedFiliais !== null || pickedFuncs !== null || seller !== 'all' || !!client || mode !== 'week'
    || !!selectedDayISO || toISO(anchor) !== toISO(startOfWeekMon(new Date()));

  const todayISO = toISO(new Date());

  return (
    <div className="space-y-3">
      {/* Filtros */}
      <Card className="sticky top-0 z-10 shadow-sm">
        <CardContent className="space-y-2 p-3">
          <div className="flex flex-wrap items-center gap-1.5">
            <Button size="sm" variant={selectedDayISO === todayISO ? 'default' : 'outline'} onClick={() => setParams({ dia: todayISO, periodo: null, semana: toISO(startOfWeekMon(new Date())) })}>Hoje</Button>
            <Button size="sm" variant={mode === 'week' && !selectedDayISO ? 'default' : 'outline'} onClick={() => goWeek(new Date())}>Esta semana</Button>
            <Button size="sm" variant={mode === 'month' ? 'default' : 'outline'} onClick={() => setParams({ periodo: 'month', dia: null })}>Este mês</Button>
            <Button size="sm" variant={mode === 'last30' ? 'default' : 'outline'} onClick={() => setParams({ periodo: 'last30', dia: null })}>Últimos 30 dias</Button>
            <DateField label="De" value={customStart} onChange={(d) => setParams({ de: d ? toISO(d) : null, periodo: d ? 'custom' : null, dia: null })} />
            <DateField label="Até" value={customEnd} onChange={(d) => setParams({ ate: d ? toISO(d) : null, periodo: d ? 'custom' : null, dia: null })} />
            {hasFilters && (
              <Button variant="ghost" size="sm" onClick={clearFilters} className="ml-auto">
                <X className="mr-1 h-3 w-3" /> Limpar filtros
              </Button>
            )}
          </div>
          <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-5">
            <Select value={divisional} onValueChange={(v) => { setPickedFiliais(null); setPickedFuncs(null); setParams({ div: v === 'all' ? null : v, vend: null }); }}>
              <SelectTrigger><SelectValue placeholder="Divisional" /></SelectTrigger>
              <SelectContent>
                <SelectItem value="all">Todas as divisionais</SelectItem>
                {availableDivs.map((d) => <SelectItem key={d} value={d}>{d}</SelectItem>)}
              </SelectContent>
            </Select>
            <MultiCheckFilter
              label="Filiais"
              allLabel={divisional === 'all' ? 'Todas as filiais' : `Todas de ${divisional}`}
              options={filialOptions.map((f) => ({ value: f.id, label: f.nome }))}
              selected={selectedFiliais.map((f) => f.id)}
              onChange={(next) => { setPickedFiliais(next); setPickedFuncs(null); setParams({ vend: null }); }}
              searchable
            />
            <MultiCheckFilter
              label="Funções"
              allLabel="Todas as funções"
              options={funcOptions.map((k) => ({ value: k, label: SELLER_FUNCTION_LABELS[k] }))}
              selected={selectedFuncs}
              onChange={(next) => { setPickedFuncs(next as SellerFunction[]); setParams({ vend: null }); }}
            />
            <Select value={seller} onValueChange={(v) => setParams({ vend: v === 'all' ? null : v })}>
              <SelectTrigger><SelectValue placeholder="Vendedor" /></SelectTrigger>
              <SelectContent>
                <SelectItem value="all">Todos os vendedores</SelectItem>
                {sellerOptions.map((c) => <SelectItem key={c.id} value={c.id}>{c.name}</SelectItem>)}
              </SelectContent>
            </Select>
            <ClientFilter value={client} onChange={setClient} filialId={singleFilialId} className="w-full" />
          </div>
        </CardContent>
      </Card>

      {selectedDayISO ? (
        <DayView
          dayISO={selectedDayISO}
          items={dayItems}
          loading={loadingDay}
          nameById={consultantNameById}
          onNavigate={(delta) => openDay(toISO(addDays(parseISO(selectedDayISO), delta)))}
          onBack={() => setParams({ dia: null, ...(mode === 'week' ? { semana: toISO(startOfWeekMon(parseISO(selectedDayISO))) } : {}) })}
          onOpenTask={setSelectedTaskId}
        />
      ) : (
        <>
          {/* Cabeçalho do período */}
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-1">
              {mode === 'week' && (
                <Button variant="ghost" size="icon" className="h-8 w-8" onClick={() => goWeek(addDays(anchor, -7))} aria-label="Semana anterior">
                  <ChevronLeft className="h-4 w-4" />
                </Button>
              )}
              <span className="text-sm font-medium">
                {fmt(startDate)} a {fmt(endDate)}
                <span className="ml-2 text-muted-foreground">({rangeDays} {rangeDays === 1 ? 'dia' : 'dias'})</span>
              </span>
              {mode === 'week' && (
                <Button variant="ghost" size="icon" className="h-8 w-8" onClick={() => goWeek(addDays(anchor, 7))} aria-label="Próxima semana">
                  <ChevronRight className="h-4 w-4" />
                </Button>
              )}
            </div>
          </div>

          <KpiRow
            loading={isLoading}
            items={[
              { label: 'Atividades', value: totals.total, icon: Activity, tone: 'activities' as const },
              { label: 'Visitas', value: totals.visitas, icon: MapPin, tone: 'visits' as const },
              { label: 'Ligações', value: totals.ligacoes, icon: Phone, tone: 'calls' as const },
              { label: 'Clientes únicos', value: totals.clientes, icon: UsersIcon, tone: 'clients' as const, hint: 'Soma dos clientes únicos de cada dia' },
            ]}
          />

          <div className="flex flex-wrap items-center gap-1.5" role="group" aria-label="Modo de visualização">
            {AGENDA_VIEWS.map((v) => (
              <Button
                key={v.key}
                size="sm"
                variant={view === v.key ? 'default' : 'outline'}
                aria-pressed={view === v.key}
                onClick={() => setView(v.key)}
              >
                {v.label}
              </Button>
            ))}
          </div>

          {isLoading ? (
            <div className="grid grid-cols-2 gap-2 sm:grid-cols-4 lg:grid-cols-7">
              {Array.from({ length: 7 }).map((_, i) => <div key={i} className="h-32 animate-pulse rounded-lg bg-muted/50" />)}
            </div>
          ) : (
            <>
              {/* As duas visualizações permanecem montadas: alternar não recarrega dados nem perde a expansão das filiais. */}
              <div className={cn(view !== 'filial' && 'hidden')}>
                <FilialSummary
                  activities={rangeActs}
                  loading={loadingRange}
                  filiais={summaryFiliais}
                  sellerName={(id) => consultantNameById.get(id) ?? 'Vendedor'}
                  onOpenTask={setSelectedTaskId}
                  onOpenDay={openDay}
                />
              </div>
              <div className={cn(view !== 'day' && 'hidden')}>
                <h3 className="mb-2 text-sm font-medium">Movimentação dia a dia <span className="font-normal text-muted-foreground">— clique em um dia para ver o detalhamento</span></h3>
                <div className="grid grid-cols-2 gap-2 sm:grid-cols-4 lg:grid-cols-7">
                  {days.map((d) => <DayCell key={d.day} d={d} max={maxActivities} selected={d.day === selectedDayISO} onClick={() => openDay(d.day)} />)}
                </div>
              </div>
            </>
          )}
        </>
      )}

      <TaskEditModal
        taskId={selectedTaskId}
        isOpen={!!selectedTaskId}
        onClose={() => setSelectedTaskId(null)}
        onTaskUpdate={() => {
          queryClient.invalidateQueries({ queryKey: ['weekly_followups_agenda'] });
          queryClient.invalidateQueries({ queryKey: ['agenda-day-details'] });
          queryClient.invalidateQueries({ queryKey: ['task_followups'] });
          queryClient.invalidateQueries({ queryKey: ['followups'] });
        }}
      />
    </div>
  );
};

type KpiTone = 'activities' | 'visits' | 'calls' | 'clients' | 'success' | 'warning' | 'neutral';
type Kpi = { label: string; value: number; icon: React.ComponentType<{ className?: string }>; hint?: string; tone?: KpiTone };

/** Cores suaves por indicador: a cor aparece no ícone e no número, o cartão permanece neutro. */
const KPI_TONES: Record<KpiTone, { chip: string; number: string }> = {
  activities: { chip: 'bg-metric-activities-soft text-metric-activities', number: 'text-metric-activities' },
  visits: { chip: 'bg-metric-visits-soft text-metric-visits', number: 'text-metric-visits' },
  calls: { chip: 'bg-metric-calls-soft text-metric-calls', number: 'text-metric-calls' },
  clients: { chip: 'bg-metric-clients-soft text-metric-clients', number: 'text-metric-clients' },
  success: { chip: 'bg-success-soft text-success', number: 'text-success' },
  warning: { chip: 'bg-warning-soft text-warning', number: 'text-warning' },
  neutral: { chip: 'bg-muted text-muted-foreground', number: 'text-foreground' },
};

const KpiRow: React.FC<{ items: Kpi[]; loading?: boolean }> = ({ items, loading }) => (
  <div className={cn('grid gap-2', items.length > 4 ? 'grid-cols-2 sm:grid-cols-4 lg:grid-cols-7' : 'grid-cols-2 lg:grid-cols-4')}>
    {items.map(({ label, value, icon: Icon, hint, tone = 'neutral' }) => {
      const palette = KPI_TONES[tone];
      return (
        <Card key={label} title={hint}>
          <CardContent className="flex items-center gap-3 p-3">
            <div className={cn('flex h-9 w-9 shrink-0 items-center justify-center rounded-md', palette.chip)}>
              <Icon className="h-4 w-4" />
            </div>
            <div className="min-w-0">
              <div className="text-xs leading-snug text-muted-foreground">{label}</div>
              <div className={cn('text-xl font-semibold leading-tight tabular-nums', palette.number)}>{loading ? '—' : value.toLocaleString('pt-BR')}</div>
            </div>
          </CardContent>
        </Card>
      );
    })}
  </div>
);

const DayCell: React.FC<{ d: WeeklyAgendaDay; max: number; selected?: boolean; onClick: () => void }> = ({ d, max, selected, onClick }) => {
  const date = parseISO(d.day);
  const isToday = d.day === toISO(new Date());
  const empty = d.total_activities === 0;
  const pct = max > 0 ? (d.total_activities / max) * 100 : 0;
  const highlighted = selected || isToday;
  return (
    <button
      type="button"
      onClick={onClick}
      className={cn(
        'group flex flex-col rounded-lg border bg-card p-3 text-left transition-all hover:-translate-y-0.5 hover:shadow-md focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
        highlighted
          ? 'border-day-selected-border bg-day-selected ring-1 ring-day-selected-border/25'
          : 'hover:border-primary/50',
        empty && !highlighted && 'border-muted-foreground/15 bg-muted/25',
      )}
    >
      <div className="flex items-center justify-between text-xs">
        <span className={cn('font-semibold uppercase', highlighted ? 'text-metric-activities' : 'text-muted-foreground')}>{WEEK_DAYS_SHORT[date.getDay()]}</span>
        <span className={cn('tabular-nums', highlighted ? 'text-metric-activities/75' : 'text-muted-foreground')}>{fmt(date)}</span>
      </div>
      <div className={cn('mt-2 text-3xl font-bold leading-none tabular-nums', empty ? 'text-muted-foreground' : 'text-metric-activities')}>{d.total_activities}</div>
      <div className="text-[11px] text-muted-foreground">atividades</div>
      <div className="mt-2 h-1 w-full overflow-hidden rounded bg-progress-track">
        <div className="h-full rounded bg-progress-fill" style={{ width: `${empty ? 0 : Math.max(pct, 6)}%` }} />
      </div>
      <div className="mt-2 flex items-center justify-between text-xs tabular-nums">
        <span className={cn('flex items-center gap-1', d.visitas > 0 ? 'text-metric-visits' : 'text-muted-foreground')}><MapPin className="h-3 w-3" />{d.visitas}</span>
        <span className={cn('flex items-center gap-1', d.ligacoes > 0 ? 'text-metric-calls' : 'text-muted-foreground')}><Phone className="h-3 w-3" />{d.ligacoes}</span>
        <span className={cn('flex items-center gap-1', d.unique_clients > 0 ? 'text-metric-clients' : 'text-muted-foreground')}><UsersIcon className="h-3 w-3" />{d.unique_clients}</span>
      </div>
    </button>
  );
};

type SortDir = 'desc' | 'asc';
const SummaryNums: React.FC<{ r: SummaryRow; muted?: boolean }> = ({ r, muted }) => (
  <>
    <td className={cn('px-2 py-1.5 text-right font-semibold tabular-nums', !muted && 'text-metric-activities')}>{r.total}</td>
    <td className="px-2 py-1.5 text-right tabular-nums">{r.visitas}</td>
    <td className="px-2 py-1.5 text-right tabular-nums">{r.ligacoes}</td>
    <td className="px-2 py-1.5 text-right tabular-nums">{r.checklists}</td>
    <td className="px-2 py-1.5 text-right tabular-nums">{r.clientes}</td>
  </>
);

const FilialSummary: React.FC<{
  activities: (SummaryActivity & { task_id: string | null; activity_date: string })[];
  loading: boolean;
  filiais: { key: string; label: string }[];
  sellerName: (id: string) => string;
  onOpenTask: (id: string) => void;
  onOpenDay: (iso: string) => void;
}> = ({ activities, loading, filiais, sellerName, onOpenTask, onOpenDay }) => {
  const [dir, setDir] = useState<SortDir>('desc');
  const [openFilial, setOpenFilial] = useState<string | null>(null);
  const [openSeller, setOpenSeller] = useState<string | null>(null);
  const NONE = '__sem_filial';
  const rows = useMemo(() => {
    const r = summarize(activities, (a) => a.filial_id ?? NONE, filiais, (k) => (k === NONE ? 'Sem filial' : 'Outra filial'));
    return r.sort((a, b) => (dir === 'desc' ? b.total - a.total : a.total - b.total) || a.label.localeCompare(b.label, 'pt-BR'));
  }, [activities, filiais, dir]);
  const sellers = useMemo(() => {
    if (!openFilial) return [];
    const list = activities.filter((a) => (a.filial_id ?? NONE) === openFilial);
    return summarize(list, (a) => a.responsible_user_id ?? '__sem', [], (k) => (k === '__sem' ? 'Sem responsável' : sellerName(k)))
      .sort((a, b) => b.total - a.total || a.label.localeCompare(b.label, 'pt-BR'));
  }, [activities, openFilial, sellerName]);
  const sellerActs = useMemo(() => activities
    .filter((a) => (a.filial_id ?? NONE) === openFilial && (a.responsible_user_id ?? '__sem') === openSeller)
    .sort((a, b) => b.activity_date.localeCompare(a.activity_date)), [activities, openFilial, openSeller]);

  return (
    <Card>
      <CardHeader className="flex flex-row flex-wrap items-center justify-between gap-2 space-y-0 p-3 pb-1">
        <CardTitle className="text-sm font-medium">Resumo por Filial <span className="font-normal text-muted-foreground">— clique em uma filial para ver os vendedores</span></CardTitle>
        <Button size="sm" variant="outline" className="h-7 gap-1 text-xs" onClick={() => setDir(dir === 'desc' ? 'asc' : 'desc')}>
          {dir === 'desc' ? <ArrowDownWideNarrow className="h-3.5 w-3.5" /> : <ArrowUpNarrowWide className="h-3.5 w-3.5" />}
          {dir === 'desc' ? 'Maior movimentação' : 'Menor movimentação'}
        </Button>
      </CardHeader>
      <CardContent className="p-0">
        {loading ? (
          <div className="m-3 h-24 animate-pulse rounded-md bg-muted/50" />
        ) : rows.length === 0 ? (
          <p className="p-4 text-sm text-muted-foreground">Nenhuma filial no filtro atual.</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="border-b text-xs text-muted-foreground">
                <tr>
                  <th className="px-3 py-2 text-left font-medium">Filial</th>
                  <th className="px-2 py-2 text-right font-medium">Atividades</th>
                  <th className="px-2 py-2 text-right font-medium">Visitas</th>
                  <th className="px-2 py-2 text-right font-medium">Ligações</th>
                  <th className="px-2 py-2 text-right font-medium">Checklists</th>
                  <th className="whitespace-nowrap px-2 py-2 text-right font-medium">Clientes únicos</th>
                </tr>
              </thead>
              <tbody>
                {rows.map((r) => {
                  const empty = r.total === 0;
                  const open = openFilial === r.key;
                  return (
                    <React.Fragment key={r.key}>
                      <tr
                        className={cn('border-b last:border-0', empty ? 'bg-muted/40 text-muted-foreground' : 'cursor-pointer hover:bg-muted/50', open && 'bg-day-selected')}
                        onClick={() => { if (!empty) { setOpenFilial(open ? null : r.key); setOpenSeller(null); } }}
                      >
                        <td className="whitespace-nowrap px-3 py-1.5">
                          <span className="inline-flex items-center gap-1">
                            {!empty && (open ? <ChevronDown className="h-3.5 w-3.5" /> : <ChevronRight className="h-3.5 w-3.5" />)}
                            {r.label}
                            {empty && <span className="ml-1 text-[11px] italic">sem atividades</span>}
                          </span>
                        </td>
                        <SummaryNums r={r} muted={empty} />
                      </tr>
                      {open && sellers.map((s) => {
                        const sOpen = openSeller === s.key;
                        return (
                          <React.Fragment key={s.key}>
                            <tr className="cursor-pointer border-b bg-muted/20 text-xs hover:bg-muted/50" onClick={() => setOpenSeller(sOpen ? null : s.key)}>
                              <td className="whitespace-nowrap py-1.5 pl-8 pr-3">
                                <span className="inline-flex items-center gap-1">
                                  {sOpen ? <ChevronDown className="h-3 w-3" /> : <ChevronRight className="h-3 w-3" />}{s.label}
                                </span>
                              </td>
                              <SummaryNums r={s} />
                            </tr>
                            {sOpen && (
                              <tr className="border-b bg-muted/10">
                                <td colSpan={6} className="py-1.5 pl-12 pr-3">
                                  <ul className="max-h-64 divide-y overflow-y-auto text-xs">
                                    {sellerActs.map((a) => {
                                      const iso = a.activity_date.slice(0, 10);
                                      return (
                                        <li key={a.id} className="flex flex-wrap items-center gap-2 py-1">
                                          <button type="button" className="font-medium text-metric-activities hover:underline" onClick={() => onOpenDay(iso)}>
                                            {parseISO(iso).toLocaleDateString('pt-BR')}
                                          </button>
                                          <Badge variant="outline" className="px-1.5 py-0 text-[10px]">{TYPE_LABEL[a.activity_type ?? ''] ?? a.activity_type ?? 'Atividade'}</Badge>
                                          <span className="min-w-0 flex-1 truncate">{a.client_name || a.client_code || '—'}</span>
                                          {a.task_id && (
                                            <Button size="sm" variant="ghost" className="h-6 px-2 text-xs" onClick={() => onOpenTask(a.task_id!)}>Ver</Button>
                                          )}
                                        </li>
                                      );
                                    })}
                                  </ul>
                                </td>
                              </tr>
                            )}
                          </React.Fragment>
                        );
                      })}
                    </React.Fragment>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </CardContent>
    </Card>
  );
};

type Bucket = 'realizadas' | 'programadas' | 'pendentes' | 'outras';
const bucketOf = (f: FollowupRow): Bucket => {
  if (f.followup_status === 'concluido') return 'realizadas';
  if (f.followup_status === 'pendente') return new Date(f.activity_date) > new Date() ? 'programadas' : 'pendentes';
  return 'outras';
};
const BUCKETS: { key: Bucket; label: string }[] = [
  { key: 'programadas', label: 'Programadas' },
  { key: 'pendentes', label: 'Pendentes' },
  { key: 'realizadas', label: 'Realizadas' },
  { key: 'outras', label: 'Reagendadas / canceladas' },
];

const timeOf = (iso: string) => {
  const d = new Date(iso);
  if (d.getUTCHours() === 0 && d.getUTCMinutes() === 0) return '—';
  return d.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' });
};

const DayView: React.FC<{
  dayISO: string;
  items: FollowupRow[];
  loading: boolean;
  nameById: Map<string, string>;
  onNavigate: (delta: number) => void;
  onBack: () => void;
  onOpenTask: (id: string) => void;
}> = ({ dayISO, items, loading, nameById, onNavigate, onBack, onOpenTask }) => {
  const date = parseISO(dayISO);
  const [bucket, setBucket] = useState<Bucket | 'all'>('all');

  const stats = useMemo(() => {
    const clients = new Set(items.map(clientKey).filter(Boolean));
    const byBucket: Record<Bucket, number> = { realizadas: 0, programadas: 0, pendentes: 0, outras: 0 };
    const bySeller = new Map<string, { total: number; visitas: number; ligacoes: number; realizadas: number; clientes: Set<string> }>();
    items.forEach((f) => {
      byBucket[bucketOf(f)]++;
      const s = bySeller.get(f.responsible_user_id) ?? { total: 0, visitas: 0, ligacoes: 0, realizadas: 0, clientes: new Set<string>() };
      s.total++;
      if (f.activity_type === 'visita') s.visitas++;
      if (f.activity_type === 'ligacao') s.ligacoes++;
      if (f.followup_status === 'concluido') s.realizadas++;
      const k = clientKey(f); if (k) s.clientes.add(k);
      bySeller.set(f.responsible_user_id, s);
    });
    return {
      total: items.length,
      visitas: items.filter((f) => f.activity_type === 'visita').length,
      ligacoes: items.filter((f) => f.activity_type === 'ligacao').length,
      clientes: clients.size,
      byBucket,
      sellers: [...bySeller.entries()].sort((a, b) => b[1].total - a[1].total),
    };
  }, [items]);

  const shown = bucket === 'all' ? items : items.filter((f) => bucketOf(f) === bucket);

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <Button variant="outline" size="sm" onClick={onBack}><ArrowLeft className="mr-1 h-4 w-4" /> Visão semanal</Button>
        <div className="flex items-center gap-1">
          <Button variant="ghost" size="icon" className="h-8 w-8" onClick={() => onNavigate(-1)} aria-label="Dia anterior"><ChevronLeft className="h-4 w-4" /></Button>
          <span className="text-sm font-medium">
            {WEEK_DAYS_FULL[date.getDay()]}, {date.toLocaleDateString('pt-BR', { day: '2-digit', month: 'long', year: 'numeric' })}
          </span>
          <Button variant="ghost" size="icon" className="h-8 w-8" onClick={() => onNavigate(1)} aria-label="Próximo dia"><ChevronRight className="h-4 w-4" /></Button>
        </div>
      </div>

      <KpiRow
        loading={loading}
        items={[
          { label: 'Atividades', value: stats.total, icon: Activity, tone: 'activities' as const },
          { label: 'Visitas', value: stats.visitas, icon: MapPin, tone: 'visits' as const },
          { label: 'Ligações', value: stats.ligacoes, icon: Phone, tone: 'calls' as const },
          { label: 'Clientes atendidos', value: stats.clientes, icon: UsersIcon, tone: 'clients' as const },
          { label: 'Programadas', value: stats.byBucket.programadas, icon: CalendarClock, tone: 'neutral' as const },
          { label: 'Pendentes', value: stats.byBucket.pendentes, icon: AlertCircle, tone: 'warning' as const },
          { label: 'Realizadas', value: stats.byBucket.realizadas, icon: CheckCircle2, tone: 'success' as const },
        ]}
      />

      <div className="grid gap-3 lg:grid-cols-3">
        <Card className="lg:col-span-1">
          <CardHeader className="p-3 pb-1"><CardTitle className="text-sm">Produtividade por vendedor</CardTitle></CardHeader>
          <CardContent className="p-0">
            {stats.sellers.length === 0 ? (
              <p className="p-3 text-sm text-muted-foreground">Sem atividades.</p>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-sm">
                  <thead className="text-xs text-muted-foreground">
                    <tr className="border-b">
                      <th className="px-3 py-2 text-left font-medium">Vendedor</th>
                      <th className="px-2 py-2 text-right font-medium">Ativ.</th>
                      <th className="px-2 py-2 text-right font-medium">Vis.</th>
                      <th className="px-2 py-2 text-right font-medium">Lig.</th>
                      <th className="px-3 py-2 text-right font-medium">Cli.</th>
                    </tr>
                  </thead>
                  <tbody>
                    {stats.sellers.map(([id, s]) => (
                      <tr key={id} className="border-b last:border-0">
                        <td className="max-w-[140px] truncate px-3 py-1.5">{nameById.get(id) ?? '—'}</td>
                        <td className="px-2 py-1.5 text-right font-semibold tabular-nums">{s.total}</td>
                        <td className="px-2 py-1.5 text-right tabular-nums">{s.visitas}</td>
                        <td className="px-2 py-1.5 text-right tabular-nums">{s.ligacoes}</td>
                        <td className="px-3 py-1.5 text-right tabular-nums">{s.clientes.size}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </CardContent>
        </Card>

        <Card className="lg:col-span-2">
          <CardHeader className="space-y-2 p-3 pb-1">
            <CardTitle className="text-sm">Atividades do dia</CardTitle>
            <div className="flex flex-wrap gap-1">
              <Button size="sm" variant={bucket === 'all' ? 'secondary' : 'ghost'} className="h-7" onClick={() => setBucket('all')}>Todas ({stats.total})</Button>
              {BUCKETS.map((b) => (
                <Button key={b.key} size="sm" variant={bucket === b.key ? 'secondary' : 'ghost'} className="h-7" onClick={() => setBucket(b.key)}>
                  {b.label} ({stats.byBucket[b.key]})
                </Button>
              ))}
            </div>
          </CardHeader>
          <CardContent className="p-0">
            {loading ? (
              <div className="space-y-2 p-3">{[0, 1, 2].map((i) => <div key={i} className="h-10 animate-pulse rounded bg-muted/50" />)}</div>
            ) : shown.length === 0 ? (
              <p className="p-6 text-center text-sm text-muted-foreground">Nenhuma atividade neste filtro.</p>
            ) : (
              <ul className="divide-y">
                {shown.map((f) => (
                  <li key={f.id}>
                    <button
                      type="button"
                      disabled={!f.task_id}
                      onClick={() => f.task_id && onOpenTask(f.task_id)}
                      title={f.task_id ? 'Abrir registro da atividade' : 'Sem atividade vinculada'}
                      className="grid w-full grid-cols-[3rem_1fr_auto] items-center gap-2 px-3 py-2 text-left text-sm transition-colors hover:bg-muted/50 disabled:cursor-default disabled:hover:bg-transparent"
                    >
                      <span className="flex items-center gap-1 text-xs text-muted-foreground"><Clock className="h-3 w-3" />{timeOf(f.activity_date)}</span>
                      <span className="min-w-0">
                        <span className="block truncate font-medium">{f.client_name}</span>
                        <span className="block truncate text-xs text-muted-foreground">
                          {nameById.get(f.responsible_user_id) ?? '—'}{f.notes ? ` · ${f.notes}` : ''}
                        </span>
                      </span>
                      <span className="flex items-center gap-1">
                        <Badge variant="outline" className="hidden sm:inline-flex">{TYPE_LABEL[f.activity_type] ?? f.activity_type}</Badge>
                        <Badge variant={f.followup_status === 'concluido' ? 'default' : 'secondary'}>{STATUS_LABEL[f.followup_status] ?? f.followup_status}</Badge>
                        {f.task_id && <ExternalLink className="h-3.5 w-3.5 text-muted-foreground" />}
                      </span>
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </CardContent>
        </Card>
      </div>
    </div>
  );
};

const DateField: React.FC<{ label: string; value?: Date; onChange: (d?: Date) => void }> = ({ label, value, onChange }) => (
  <Popover>
    <PopoverTrigger asChild>
      <Button variant="outline" size="sm" className={cn('w-[120px] justify-start font-normal', !value && 'text-muted-foreground')}>
        <CalendarIcon className="mr-2 h-4 w-4" />
        {value ? fmt(value) : label}
      </Button>
    </PopoverTrigger>
    <PopoverContent className="w-auto p-0" align="start">
      <Calendar mode="single" selected={value} onSelect={onChange} initialFocus className={cn('p-3 pointer-events-auto')} />
    </PopoverContent>
  </Popover>
);
