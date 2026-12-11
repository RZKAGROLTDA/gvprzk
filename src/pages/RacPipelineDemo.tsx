import React, { useEffect, useMemo, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { supabase } from '@/integrations/supabase/client';
import { ParkFilialMultiSelect } from '@/components/equipment/ParkFilialMultiSelect';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { useUserRole } from '@/hooks/useUserRole';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Checkbox } from '@/components/ui/checkbox';
import { Input } from '@/components/ui/input';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Progress } from '@/components/ui/progress';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { ClipboardCheck, Wrench, Tractor, Phone, MapPin, CalendarPlus, ArrowLeft } from 'lucide-react';
import CreateTask from '@/pages/CreateTask';
import { COLS, type VisitSchedule } from '@/hooks/useVisitSchedules';
import { RacDrillDialog, type RacDrill } from '@/components/rac/RacDrillDialog';
import { VisitScheduleForm } from '@/components/crm/VisitScheduleForm';
import type { Task } from '@/types/task';
import { formatDateDisplay } from '@/lib/utils';
import { commonRacAssignees, racTransferArgs, type RacAssignee } from '@/lib/racActivityLink';
import { canAccessRacPipeline, racContactContext, computeIndicators, isConcluded, filterRacOpportunities, racDivisionals, racFiliaisForDivisionals, racResponsibles, EMPTY_RAC_FILTERS, type RacFilters, type RacFilialScope, type RacOpportunity, type RacBusiness, type RacStage } from '@/lib/racPipeline';

const brl = (v: number) => v.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
const STAGE: Record<RacStage, string> = { nova: 'Nova', em_atendimento: 'Em atendimento', em_negociacao: 'Em negociação', realizada: 'Venda realizada', perdida: 'Venda perdida' };
const TECH: Record<string, string> = { atencao: 'Atenção', nao_conforme: 'Não conforme', pop: 'Serviço POP' };
type PortfolioRow = { id: string; origin: 'pop' | 'checklist'; filial_id: string | null; client_code: string | null; client_name: string; machine_serial: string | null;
  machine_model: string | null; machine_key: string; need: string; family: string | null; technical_status: string | null; stage: string; revisited_at: string | null;
  crm_opportunity_id: string | null; business_status: string | null; business_total: number | null; business_sold: number | null; loss_reason: string | null;
  responsible_user_id: string | null; source_task_id: string | null; origin_client_code: string | null; origin_client_name: string | null; client_status: string | null };
const CAD: Record<string, string> = { identificado: 'Identificado', divergente: 'Divergente do Parque', varios: 'Vários cadastros', nao_identificado: 'Não identificado', regularizado: 'Regularizado' };
const unresolved = (st?: string | null) => st === 'varios' || st === 'nao_identificado';
const BIZ_STATUS: Record<string, RacBusiness['status']> = { 'Venda Total': 'venda_total', 'Venda Parcial': 'venda_parcial', 'Venda Perdida': 'venda_perdida' };
const errMsg = (e: unknown, fallback: string) => (typeof e === 'object' && e && 'message' in e && String((e as { message: unknown }).message)) || fallback;
const rpc = async <T,>(fn: string, args: Record<string, unknown>) => { const { data, error } = await supabase.rpc(fn as never, args as never); if (error) throw error; return data as T; };

const Bar: React.FC<{ label: string; done: number; total: number; pct: number; detail: React.ReactNode }> = ({ label, done, total, pct, detail }) => (
  <div className="space-y-1">
    <div className="flex flex-wrap justify-between gap-2 text-sm"><span className="font-medium">{label}</span><span>{done} de {total} · <b>{pct}%</b></span></div>
    <Progress value={pct} className="h-2" />
    <div className="text-xs text-muted-foreground">{detail}</div>
  </div>
);
const Line: React.FC<{ label: string; value: React.ReactNode; tone?: string; onClick?: () => void }> = ({ label, value, tone, onClick }) => (
  <button type="button" disabled={!onClick} onClick={onClick} className="flex w-full justify-between gap-3 border-b py-2 text-left text-sm last:border-0 enabled:hover:bg-muted/50"><span className="text-muted-foreground">{label}</span><span className={`font-semibold ${tone ?? ''} ${onClick ? 'underline-offset-2 hover:underline' : ''}`}>{value}</span></button>
);
const Link: React.FC<{ onClick?: () => void; children: React.ReactNode }> = ({ onClick, children }) =>
  onClick ? <button type="button" className="font-medium text-primary underline-offset-2 hover:underline" onClick={onClick}>{children}</button> : <>{children}</>;


const Indicators: React.FC<{ opps: RacOpportunity[]; biz: RacBusiness[]; activity?: { calls: number; visits: number; scheduled: number }; onDrill?: (d: RacDrill) => void }> = ({ opps, biz, activity, onDrill }) => {
  const i = computeIndicators(opps, biz);
  const d = onDrill ? (title: string, mode: 'opps' | 'clients' | 'machines', list: RacOpportunity[]) => () => onDrill({ title, mode, opps: list }) : () => undefined;
  const has = !!onDrill;
  const clientRev = new Set(opps.filter(o => o.revisited).map(o => o.clientCode));
  const machineKey = (o: RacOpportunity) => `${o.clientCode}|${o.serial}`;
  const machineRev = new Set(opps.filter(o => o.revisited).map(machineKey));
  const act = (title: string, kind: 'ligacao' | 'visita' | 'agendamento') => onDrill ? () => onDrill({ title, mode: 'activity', kind }) : undefined;
  const lostBiz = biz.filter(b => b.status === 'venda_perdida' && opps.some(o => o.businessId === b.id)).length;
  const negotiating = opps.filter(o => o.stage === 'em_negociacao').length;
  return (
    <div className="grid gap-3 lg:grid-cols-3">
      <Card className="lg:col-span-1"><CardHeader className="pb-2"><CardTitle className="text-base">Execução da carteira</CardTitle></CardHeader><CardContent className="space-y-4">
        <Bar label="Clientes" done={i.clientsRevisited} total={i.clientsTotal} pct={i.clientsPct} detail={<><Link onClick={has ? d('Clientes revisitados', 'clients', opps.filter(o => clientRev.has(o.clientCode))) : undefined}>{i.clientsRevisited} revisitados</Link> · <Link onClick={has ? d('Clientes pendentes', 'clients', opps.filter(o => !clientRev.has(o.clientCode))) : undefined}>{i.clientsPending} pendentes</Link></>} />
        <Bar label="Máquinas" done={i.machinesRevisited} total={i.machinesTotal} pct={i.machinesPct} detail={<><Link onClick={has ? d('Máquinas revisitadas', 'machines', opps.filter(o => machineRev.has(machineKey(o)))) : undefined}>{i.machinesRevisited} revisitadas</Link> · <Link onClick={has ? d('Máquinas pendentes', 'machines', opps.filter(o => !machineRev.has(machineKey(o)))) : undefined}>{i.machinesPending} pendentes</Link></>} />
        <Bar label="Oportunidades concluídas" done={i.concluded} total={i.total} pct={i.conclusionPct} detail={<><Link onClick={has ? d('Oportunidades trabalhadas', 'opps', opps.filter(o => o.stage !== 'nova')) : undefined}>{i.worked} trabalhadas</Link> · <Link onClick={has ? d('Oportunidades em aberto', 'opps', opps.filter(o => !isConcluded(o.stage))) : undefined}>{i.open} em aberto</Link> · <Link onClick={has ? d('Oportunidades concluídas', 'opps', opps.filter(o => isConcluded(o.stage))) : undefined}>{i.concluded} concluídas</Link></>} />
      </CardContent></Card>
      <Card><CardHeader className="pb-2"><CardTitle className="text-base">Resultados comerciais</CardTitle></CardHeader><CardContent>
        <Line label="Vendas realizadas" value={`${i.won} · ${brl(i.soldValue)}`} onClick={has ? d('Vendas realizadas', 'opps', opps.filter(o => o.stage === 'realizada')) : undefined} />
        <Line label="Vendas perdidas (valor conhecido)" value={`${i.lost} · ${brl(i.lostValue)}`} tone="text-destructive" onClick={has ? d('Vendas perdidas', 'opps', opps.filter(o => o.stage === 'perdida')) : undefined} />
        <Line label="Oportunidades em negociação" value={negotiating} onClick={has ? d('Oportunidades em negociação', 'opps', opps.filter(o => o.stage === 'em_negociacao')) : undefined} />
        <Line label="Conversão" value={`${i.conversionPct}%`} onClick={has ? d('Conversão: vendas realizadas e perdidas', 'opps', opps.filter(o => isConcluded(o.stage))) : undefined} />
        {lostBiz > 0 && <div className="pt-1 text-xs text-muted-foreground">Valor perdido considera só negócios com valor informado.</div>}
      </CardContent></Card>
      {activity && <Card><CardHeader className="pb-2"><CardTitle className="text-base">Atividades</CardTitle></CardHeader><CardContent>
        <Line label="Ligações realizadas" value={<output aria-label="Ligações realizadas">{activity.calls}</output>} onClick={act('Ligações realizadas', 'ligacao')} />
        <Line label="Visitas realizadas" value={<output aria-label="Visitas realizadas">{activity.visits}</output>} onClick={act('Visitas realizadas', 'visita')} />
        <Line label="Visitas programadas" value={<output aria-label="Visitas programadas">{activity.scheduled}</output>} onClick={act('Visitas programadas', 'agendamento')} />
      </CardContent></Card>}
    </div>
  );
};

const LinkedOpportunities = ({ opportunities }: { opportunities: RacOpportunity[] }) => (
  <section className="space-y-2 border-y py-4">
    <h3 className="font-semibold">Oportunidades vinculadas ({opportunities.length})</h3>
    {opportunities.map(o => <div key={o.id} className="text-sm">
      <div className="font-medium">{o.need}</div>
      <div className="text-muted-foreground">{o.machine} · Série {o.serial} · {o.origin === 'pop' ? 'POP serviçado' : `Checklist: ${TECH[o.technical]}`} · {o.family} · Ref. {o.sourceReference}</div>
    </div>)}
  </section>
);

const RacPipelineDemo: React.FC = () => {
  const { rawRoles, isLoading } = useUserRole();
  if (isLoading) return <div className="p-6 text-sm text-muted-foreground">Carregando…</div>;
  if (!canAccessRacPipeline((rawRoles ?? []) as string[])) return <div className="p-6 text-sm text-muted-foreground">Você não tem acesso a Oportunidades RAC.</div>;
  return <RacPipelineDemoInner />;
};

type Contact = { kind: 'call' | 'visit'; ids: string[]; scheduleId?: string; initial?: Partial<Task> };

const RacPipelineDemoInner: React.FC = () => {
  const { isManager, isSupervisor } = useUserRole();
  const navigate = useNavigate();
  const [params, setParams] = useSearchParams();
  const tab = ['inicio', 'carteira', 'gestao'].includes(params.get('tab') ?? 'inicio') ? params.get('tab') ?? 'inicio' : 'carteira';
  const go = (value: string) => setParams(p => { p.set('tab', value); return p; });
  const queryClient = useQueryClient();
  const [client, setClient] = useState<string | null>(null);
  const [selected, setSelected] = useState<string[]>([]);
  const [detail, setDetail] = useState<string | null>(null);
  const [contact, setContact] = useState<Contact | null>(null);
  const [scheduleIds, setScheduleIds] = useState<string[] | null>(null);
  const [notice, setNotice] = useState('');
  const [assignmentIds, setAssignmentIds] = useState<string[]>([]);
  const [assignee, setAssignee] = useState('unassigned');
  const [transferDivisional, setTransferDivisional] = useState('all');
  const [transferFilial, setTransferFilial] = useState('current');
  const [assigning, setAssigning] = useState(false);
  const [managementLimit, setManagementLimit] = useState(100);
  const [cadFilter, setCadFilter] = useState('all');
  const [regCode, setRegCode] = useState('');
  const [regSaving, setRegSaving] = useState(false);
  const filters: RacFilters = {
    divisionals: params.get('div')?.split('|').filter(Boolean) ?? [], filialIds: params.get('fil')?.split(',').filter(Boolean) ?? [],
    rac: params.get('rac') ?? 'all', origin: params.get('origem') ?? 'all', stage: params.get('sit') ?? 'all', revisit: params.get('rev') ?? 'all', search: params.get('q') ?? '' };
  const KEYS: Record<keyof RacFilters, string> = { divisionals: 'div', filialIds: 'fil', rac: 'rac', origin: 'origem', stage: 'sit', revisit: 'rev', search: 'q' };
  const setFilters = (patch: Partial<RacFilters>) => setParams(p => {
    (Object.keys(patch) as (keyof RacFilters)[]).forEach(k => { const v = patch[k]; const str = Array.isArray(v) ? v.join(k === 'divisionals' ? '|' : ',') : v ?? '';
      if (!str || str === 'all') p.delete(KEYS[k]); else p.set(KEYS[k], str); });
    return p; }, { replace: true });
  const clearFilters = () => setFilters(EMPTY_RAC_FILTERS);
  const { data: scope = [], isLoading: scopeLoading } = useQuery({ queryKey: ['rac-filial-scope'], staleTime: 10 * 60_000, refetchOnWindowFocus: false,
    queryFn: async () => { const { data, error } = await supabase.rpc('get_rac_filial_scope' as never); if (error) throw error; return (data ?? []) as RacFilialScope[]; } });
  const { data: rows = [], isLoading: rowsLoading, error: rowsError } = useQuery({ queryKey: ['rac-portfolio'], staleTime: 5 * 60_000, refetchOnWindowFocus: false,
    queryFn: async () => { const all: PortfolioRow[] = []; let after: string | null = null;
      for (;;) { const page = await rpc<PortfolioRow[]>('get_rac_portfolio', { p_after_id: after, p_limit: 1000 }); all.push(...(page ?? [])); if (!page || page.length < 1000) break; after = page[page.length - 1].id; }
      return all; } });
  const { data: responsibles = [] } = useQuery({ queryKey: ['rac-responsibles'], staleTime: 10 * 60_000, refetchOnWindowFocus: false,
    queryFn: () => rpc<{ user_id: string; name: string }[]>('get_rac_responsibles', {}) });
  const activityArgs = { p_filial_ids: filters.filialIds.length && filters.filialIds[0] !== 'none' ? filters.filialIds : null,
      p_divisionals: filters.divisionals.length ? filters.divisionals : null, p_origin: filters.origin === 'all' ? null : filters.origin,
      p_search: filters.search.trim() || null,
      p_responsible: filters.rac === 'all' ? null : filters.rac === 'Sem responsável' ? '00000000-0000-0000-0000-000000000000' : responsibles.find(r => r.name === filters.rac)?.user_id ?? 'ffffffff-ffff-ffff-ffff-ffffffffffff',
      p_stage: filters.stage === 'all' ? null : filters.stage, p_revisit: filters.revisit === 'all' ? null : filters.revisit };
  const [openSchedule, setOpenSchedule] = useState<VisitSchedule | null>(null);
  const openScheduleById = async (id: string) => {
    const { data, error } = await supabase.from('visit_schedules').select(COLS).eq('id', id).maybeSingle();
    if (error || !data) { setError(errMsg(error, 'Você não tem acesso a este agendamento.')); return; }
    setOpenSchedule(data as unknown as VisitSchedule);
  };
  const [drill, setDrill] = useState<RacDrill | null>(null);
  const { data: activity } = useQuery({ queryKey: ['rac-indicators', params.get('div'), params.get('fil'), params.get('rac'), params.get('origem'), params.get('sit'), params.get('rev'), params.get('q')], staleTime: 5 * 60_000, refetchOnWindowFocus: false,
    queryFn: () => rpc<{ calls: number; visits: number; schedules: number }>('get_rac_indicators', activityArgs) });
  const names = useMemo(() => new Map(responsibles.map(r => [r.user_id, r.name])), [responsibles]);
  const filialName = useMemo(() => new Map(scope.map(f => [f.filial_id, f.filial_nome])), [scope]);
  const opps: RacOpportunity[] = useMemo(() => rows.map(r => ({ id: r.id, clientCode: r.client_code ?? r.machine_key, clientName: r.client_name, filial: filialName.get(r.filial_id ?? '') ?? '',
    racName: r.responsible_user_id ? names.get(r.responsible_user_id) ?? 'RAC' : 'Sem responsável', machine: r.machine_model ?? 'Máquina', serial: r.machine_serial ?? r.machine_key, origin: r.origin,
    need: r.need, family: r.family ?? '', technical: r.technical_status ?? '', stage: (r.stage === 'venda_parcial' ? 'em_negociacao' : r.stage) as RacStage,
    businessId: r.crm_opportunity_id, revisited: !!r.revisited_at, lossReason: r.loss_reason, sourceReference: r.source_task_id ? `CHK-${r.source_task_id.slice(0, 8)}` : `POP-${r.id.slice(0, 8)}`,
    openBalanceNote: r.stage === 'venda_parcial' ? 'Saldo restante em aberto' : null })), [rows, names, filialName]);
  const biz: RacBusiness[] = useMemo(() => [...new Map(rows.flatMap(r => r.crm_opportunity_id ? [[r.crm_opportunity_id, { id: r.crm_opportunity_id, clientCode: r.client_code ?? '',
    title: 'Negócio do CRM', status: BIZ_STATUS[r.business_status ?? ''] ?? 'prospect', offered: Number(r.business_total) || 0, sold: Number(r.business_sold) || 0,
    lost: r.business_status === 'Venda Perdida' ? Number(r.business_total) || 0 : 0, visitId: '' } as RacBusiness] as const] : [])).values()], [rows]);
  const refresh = () => { ['rac-portfolio', 'rac-indicators', 'tasks', 'visit-schedules', 'my-day'].forEach(k => queryClient.invalidateQueries({ queryKey: [k] })); };
  const divisionals = racDivisionals(scope);
  const filialOptions = racFiliaisForDivisionals(scope, filters.divisionals).map(f => ({ id: f.filial_id, nome: f.filial_nome }));
  const filtered = useMemo(() => filterRacOpportunities(opps, scope, filters), [opps, scope, params]); // eslint-disable-line react-hooks/exhaustive-deps
  const currentAssignmentBranches = [...new Set(rows.filter(r => assignmentIds.includes(r.id)).flatMap(r => r.filial_id ? [r.filial_id] : []))].sort();
  const assignmentBranches = transferFilial === 'current' ? currentAssignmentBranches : transferFilial ? [transferFilial] : [];
  const { data: transferScope = [] } = useQuery({
    queryKey: ['rac-transfer-scope'], enabled: isManager || isSupervisor,
    staleTime: 10 * 60_000, refetchOnWindowFocus: false,
    queryFn: () => rpc<RacFilialScope[]>('get_rac_transfer_scope', {}),
  });
  const transferDivisionals = racDivisionals(transferScope);
  const transferFilialOptions = racFiliaisForDivisionals(transferScope, transferDivisional === 'all' ? [] : [transferDivisional]);
  const { data: assignmentRacs = [], isFetching: assignmentRacsLoading } = useQuery({
    queryKey: ['rac-transfer-responsibles', assignmentBranches.join(',')],
    enabled: (isManager || isSupervisor) && assignmentBranches.length > 0,
    staleTime: 5 * 60_000, refetchOnWindowFocus: false,
    queryFn: async () => commonRacAssignees(await Promise.all(assignmentBranches.map(id =>
      rpc<RacAssignee[]>('get_rac_transfer_responsibles', { p_filial: id })))),
  });
  useEffect(() => { if (assignee !== 'unassigned' && !assignmentRacs.some(r => r.user_id === assignee)) setAssignee('unassigned'); }, [assignmentRacs, assignee]);
  const assign = async () => {
    const visible = new Set(filtered.map(o => o.id));
    const ids = assignmentIds.filter(id => visible.has(id));
    if (!ids.length) return;
    setAssigning(true); setError('');
    try {
      const changed = await rpc<number>('rac_transfer', racTransferArgs(ids, transferFilial, assignee));
      setNotice(`${changed} oportunidades atualizadas na distribuição.`);
      setAssignmentIds([]); refresh();
    } catch (e) { setError(typeof e === 'object' && e && 'message' in e ? String(e.message) : 'Não foi possível distribuir as oportunidades.'); }
    finally { setAssigning(false); }
  };
  const cadOf = useMemo(() => new Map(rows.map(r => [r.id, r] as const)), [rows]);
  const gestao = filtered.filter(o => cadFilter === 'all' || (cadFilter === 'pendente' ? unresolved(cadOf.get(o.id)?.client_status) : cadOf.get(o.id)?.client_status === cadFilter));
  const regIds = assignmentIds.filter(id => unresolved(cadOf.get(id)?.client_status));
  const regularize = async () => {
    if (!regIds.length || !regCode.trim()) return;
    setRegSaving(true); setError('');
    try { const n = await rpc<number>('rac_set_client', { p_ids: regIds, p_client_code: regCode.trim() }); setNotice(`${n} oportunidades regularizadas com o cadastro ${regCode.trim()}.`); setRegCode(''); setAssignmentIds([]); refresh(); }
    catch (e) { setError(errMsg(e, 'Não foi possível regularizar o cliente.')); }
    finally { setRegSaving(false); }
  };
  const racs = racResponsibles(opps, scope, filters);
  const [error, setError] = useState('');
  const clients = useMemo(() => {
    const grouped = new Map<string, RacOpportunity[]>();
    filtered.forEach(o => grouped.set(o.clientCode, [...(grouped.get(o.clientCode) ?? []), o]));
    return [...grouped].map(([code, rows]) => {
      const all = filtered.filter(o => o.clientCode === code);
      const revisited = all.filter(o => o.revisited).length;
      const next = undefined as string | undefined;
      return { code, name: rows[0].clientName, filial: rows[0].filial, machines: new Set(all.map(o => o.serial)).size, open: all.filter(o => !isConcluded(o.stage)).length,
        revisit: revisited === 0 ? 'Revisita pendente' : revisited === all.length ? 'Revisitado' : 'Revisita parcial', next };
    });
  }, [filtered]);
  const visibleIds = filtered.map(o => o.id).join(',');
  useEffect(() => { const ok = new Set(visibleIds.split(',')); setSelected(s => s.filter(id => ok.has(id))); }, [visibleIds]);
  useEffect(() => { const ok = new Set(visibleIds.split(',')); setAssignmentIds(s => s.filter(id => ok.has(id))); }, [visibleIds]);
  useEffect(() => { if (client && !filtered.some(o => o.clientCode === client)) setClient(null); }, [filtered, client]);
  const clientOpps = filtered.filter(o => o.clientCode === client);
  const byMachine = [...new Set(clientOpps.map(o => o.serial))].map(serial => {
    const rows = clientOpps.filter(o => o.serial === serial);
    return { serial, machine: rows[0]?.machine ?? '', rows };
  });
  const openAction = (kind: 'call' | 'visit' | 'schedule', ids: string[]) => {
    racContactContext(opps, ids);
    setDetail(null); setError(''); setNotice('');
    if (kind === 'schedule') setScheduleIds(ids);
    else setContact({ kind, ids });
  };
  const actions = (ids: string[]) => <div className="flex flex-wrap gap-2">
    <Button size="sm" variant="outline" disabled={!ids.length} onClick={() => openAction('call', ids)}><Phone className="mr-2 h-4 w-4" />Registrar ligação</Button>
    <Button size="sm" disabled={!ids.length} onClick={() => openAction('visit', ids)}><MapPin className="mr-2 h-4 w-4" />Registrar visita</Button>
    <Button size="sm" variant="outline" disabled={!ids.length} onClick={() => openAction('schedule', ids)}><CalendarPlus className="mr-2 h-4 w-4" />Agendar visita</Button>
  </div>;
  const linkActivity = async (taskId: string | undefined, offline?: boolean) => {
    if (!contact) return;
    if (offline) { setNotice('Atividade salva sem conexão. As oportunidades serão vinculadas automaticamente após a sincronização.'); setContact(null); setSelected([]); return; }
    if (!taskId) { setError('Não foi possível identificar a atividade salva.'); return; }
    try {
      await rpc('rac_register_activity', { p_task_id: taskId, p_lines: contact.ids.map(id => ({ id, worked: true })) });
      setNotice(contact.kind === 'visit' ? 'Visita registrada e vinculada às oportunidades selecionadas.' : 'Ligação registrada. A revisita ao cliente e às máquinas continua obrigatória.');
      setContact(null); setSelected([]); refresh();
    } catch (e) { setError(`Atividade salva, mas o vínculo com as oportunidades falhou: ${errMsg(e, 'erro desconhecido')}. Tente novamente pelo botão abaixo.`);
      setRetry({ taskId, ids: contact.ids }); }
  };
  const [retry, setRetry] = useState<{ taskId: string; ids: string[] } | null>(null);
  const retryLink = async () => { if (!retry) return; try { await rpc('rac_register_activity', { p_task_id: retry.taskId, p_lines: retry.ids.map(id => ({ id, worked: true })) });
    setRetry(null); setError(''); setContact(null); setNotice('Vínculo concluído.'); refresh(); } catch (e) { setError(errMsg(e, 'Falha ao vincular')); } };

  return <div className="space-y-4">
    <h1 className="text-xl font-bold sm:text-2xl">Oportunidades RAC</h1>
    {rowsError && <Alert variant="destructive"><AlertDescription>Não foi possível carregar a carteira RAC.</AlertDescription></Alert>}
    {rowsLoading && <p className="text-sm text-muted-foreground">Carregando carteira…</p>}
    {notice && <Alert><AlertDescription>{notice}</AlertDescription></Alert>}
    {error && !contact && <Alert variant="destructive"><AlertDescription>{error}</AlertDescription></Alert>}
    {contact ? (() => {
      const context = racContactContext(opps, contact.ids);
      return <section className="space-y-4">
        <Button variant="outline" onClick={() => setContact(null)}><ArrowLeft className="mr-2 h-4 w-4" />Voltar à carteira</Button>
        {error && <Alert variant="destructive"><AlertDescription>{error}</AlertDescription></Alert>}
        {retry && <Button onClick={retryLink}>Tentar vincular novamente</Button>}
        <CreateTask key={`${contact.kind}-${contact.ids.join('-')}`} taskType={contact.kind === 'visit' ? 'field-visit' : 'call'} linked={{
          opportunityIds: contact.ids,
          initial: { client: context.clientName, clientCode: context.clientCode, filial: context.filial, filialAtendida: context.filial,
            observations: context.opportunities.map(o => `${o.machine} | Série ${o.serial} | ${o.origin} | ${o.need} | ${o.family} | Ref. ${o.sourceReference}`).join('\n'), ...contact.initial },
          content: <LinkedOpportunities opportunities={context.opportunities} />, onCreated: linkActivity, onClose: () => setContact(null),
        }} />
      </section>;
    })() : <div className="space-y-4"><div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-4">
      <Input aria-label="Buscar cliente" placeholder="Buscar por nome ou código" value={filters.search} onChange={e => setFilters({ search: e.target.value })} />
      <ParkFilialMultiSelect options={divisionals.map(d => ({ id: d, nome: d }))} selected={filters.divisionals} semFilial={false} canSemFilial={false} disabled={scopeLoading}
        onChange={ids => setFilters({ divisionals: ids.length === divisionals.length ? [] : ids, filialIds: filters.filialIds.filter(id => racFiliaisForDivisionals(scope, ids).some(f => f.filial_id === id)), rac: 'all' })} />
      <ParkFilialMultiSelect options={filialOptions} selected={filters.filialIds.length ? filters.filialIds : filialOptions.map(f => f.id)} semFilial={false} canSemFilial={false} disabled={scopeLoading}
        onChange={ids => setFilters({ filialIds: ids.length === filialOptions.length ? [] : ids.length ? ids : ['none'], rac: 'all' })} />
      <Select value={filters.rac} onValueChange={v => setFilters({ rac: v })}><SelectTrigger aria-label="RAC responsável"><SelectValue /></SelectTrigger><SelectContent><SelectItem value="all">Todos os RACs</SelectItem>{racs.map(r => <SelectItem key={r} value={r}>{r}</SelectItem>)}</SelectContent></Select>
      <Select value={filters.origin} onValueChange={v => setFilters({ origin: v })}><SelectTrigger aria-label="Origem"><SelectValue /></SelectTrigger><SelectContent><SelectItem value="all">Todas as origens</SelectItem><SelectItem value="pop">POP</SelectItem><SelectItem value="checklist">Checklist</SelectItem></SelectContent></Select>
      <Select value={filters.stage} onValueChange={v => setFilters({ stage: v })}><SelectTrigger aria-label="Situação comercial"><SelectValue /></SelectTrigger><SelectContent><SelectItem value="all">Todas as situações</SelectItem>{Object.entries(STAGE).map(([k, v]) => <SelectItem key={k} value={k}>{v}</SelectItem>)}</SelectContent></Select>
      <Select value={filters.revisit} onValueChange={v => setFilters({ revisit: v })}><SelectTrigger aria-label="Situação da revisita"><SelectValue /></SelectTrigger><SelectContent><SelectItem value="all">Todas as revisitas</SelectItem><SelectItem value="pendente">Revisita pendente</SelectItem><SelectItem value="revisitada">Revisitada</SelectItem></SelectContent></Select>
      <Button variant="outline" onClick={clearFilters}>Limpar filtros</Button>
    </div>
    <Tabs value={tab} onValueChange={go}>
      <TabsList><TabsTrigger value="inicio">Início</TabsTrigger><TabsTrigger value="carteira">Carteira</TabsTrigger><TabsTrigger value="gestao">Gestão</TabsTrigger></TabsList>
      <TabsContent value="inicio" className="space-y-4">
        <Indicators onDrill={setDrill} opps={filtered} biz={biz} activity={{ calls: activity?.calls ?? 0, visits: activity?.visits ?? 0, scheduled: activity?.schedules ?? 0 }} />
        <Button onClick={() => go('carteira')}>Abrir carteira</Button>
      </TabsContent>
      <TabsContent value="carteira" className="space-y-4">
        {!client ? (clients.length ? clients.map(c => <Card key={c.code}><CardContent className="flex flex-wrap items-center justify-between gap-3 p-4">
          <div><h2 className="font-semibold">{c.code} — {c.name}</h2><div className="text-sm text-muted-foreground">{c.filial} · {c.machines} máquinas · {c.open} oportunidades em aberto · {c.revisit} · Próximo atendimento: {c.next ? formatDateDisplay(c.next) : 'não programado'}</div></div>
          <Button variant="outline" onClick={() => { setClient(c.code); setSelected([]); }}>Abrir cliente</Button>
        </CardContent></Card>) : <p className="text-sm text-muted-foreground">Nenhum cliente encontrado com esses filtros.</p>) : <>
          <div className="flex flex-wrap items-center gap-3"><Button variant="outline" size="sm" onClick={() => setClient(null)}><ArrowLeft className="mr-2 h-4 w-4" />Clientes</Button><h2 className="font-semibold">{clientOpps[0]?.clientName}</h2></div>
          {actions(selected)}
          {byMachine.map(m => <section key={m.serial} className="space-y-2 border-t pt-4">
            <h3 className="flex items-center gap-2 font-semibold"><Tractor className="h-4 w-4" />{m.machine} · Série {m.serial}</h3>
            {m.rows.map(o => <Card key={o.id}><CardContent className="flex items-start gap-3 p-3">
              <Checkbox aria-label={`Selecionar ${o.need}`} disabled={isConcluded(o.stage) || unresolved(cadOf.get(o.id)?.client_status)} checked={selected.includes(o.id)} onCheckedChange={v => setSelected(s => v ? [...s, o.id] : s.filter(id => id !== o.id))} />
              <div className="min-w-0 flex-1 text-sm"><h4 className="font-medium">{o.need}</h4><div className="text-muted-foreground">{o.family} · Ref. {o.sourceReference}</div><div className="mt-2 flex flex-wrap gap-2"><Badge variant="outline" className="gap-1">{o.origin === 'pop' ? <><Wrench className="h-3 w-3" />POP serviçado</> : <><ClipboardCheck className="h-3 w-3" />Checklist · {TECH[o.technical]}</>}</Badge><Badge variant="outline">{STAGE[o.stage]}</Badge><Badge variant="secondary">{o.revisited ? 'Revisitada' : 'Revisita pendente'}</Badge>{cadOf.get(o.id)?.client_status === 'divergente' && <Badge variant="outline">Cliente diferente do Parque</Badge>}{unresolved(cadOf.get(o.id)?.client_status) && <Badge variant="destructive">Cliente a regularizar na Gestão</Badge>}</div></div>
              <Button size="sm" variant="outline" onClick={() => setDetail(o.id)}>Abrir</Button>
            </CardContent></Card>)}
          </section>)}
          {!!biz.filter(b => b.clientCode === client && opps.some(o => o.businessId === b.id)).length && <section className="space-y-2 border-t pt-4">
            <h3 className="font-semibold">Negócios vinculados no CRM</h3>
            {biz.filter(b => b.clientCode === client && opps.some(o => o.businessId === b.id)).map(b => <div key={b.id} className="text-sm">{b.title} · {b.status} · {brl(b.offered)}</div>)}
            <Button variant="outline" onClick={() => navigate('/dashboard')}>Abrir funil de vendas existente</Button>
          </section>}
        </>}
      </TabsContent>
      <TabsContent value="gestao" className="space-y-4"><Indicators onDrill={setDrill} opps={filtered} biz={biz} />
        {(isManager || isSupervisor) && <section className="space-y-3 border-t pt-4">
          <h2 className="font-semibold">Distribuição de oportunidades</h2>
          <div className="grid gap-3 lg:grid-cols-[auto_repeat(3,minmax(0,1fr))_auto] lg:items-end">
            <span className="text-sm">{assignmentIds.length} selecionadas de {gestao.length}</span>
            <Select value={transferDivisional} onValueChange={v => { setTransferDivisional(v); setTransferFilial(v === 'all' ? 'current' : ''); setAssignee('unassigned'); }} disabled={!assignmentIds.length || assigning}>
              <SelectTrigger aria-label="Divisional de destino"><SelectValue placeholder="Divisional de destino" /></SelectTrigger>
              <SelectContent><SelectItem value="all">Todas as divisionais</SelectItem>{transferDivisionals.map(d => <SelectItem key={d} value={d}>{d}</SelectItem>)}</SelectContent>
            </Select>
            <Select value={transferFilial} onValueChange={v => { setTransferFilial(v); setAssignee('unassigned'); }} disabled={!assignmentIds.length || assigning}>
              <SelectTrigger aria-label="Filial de destino"><SelectValue placeholder="Selecione a filial" /></SelectTrigger>
              <SelectContent><SelectItem value="current">Manter filial atual</SelectItem>{transferFilialOptions.map(f => <SelectItem key={f.filial_id} value={f.filial_id}>{f.filial_nome}</SelectItem>)}</SelectContent>
            </Select>
            <Select value={assignee} onValueChange={setAssignee} disabled={!assignmentIds.length || !transferFilial || assigning || assignmentRacsLoading}>
              <SelectTrigger aria-label="Distribuir para RAC"><SelectValue placeholder="RAC responsável" /></SelectTrigger>
              <SelectContent><SelectItem value="unassigned">Sem responsável</SelectItem>{assignmentRacs.map(r => <SelectItem key={r.user_id} value={r.user_id}>{r.name}</SelectItem>)}</SelectContent>
            </Select>
            <Button disabled={!assignmentIds.length || !transferFilial || assigning || assignmentRacsLoading} onClick={assign}>{assigning ? 'Distribuindo…' : 'Aplicar distribuição'}</Button>
          </div>
          <div className="flex flex-wrap items-center gap-3">
            <Select value={cadFilter} onValueChange={v => { setCadFilter(v); setAssignmentIds([]); }}><SelectTrigger className="w-full sm:w-64" aria-label="Situação cadastral"><SelectValue /></SelectTrigger><SelectContent><SelectItem value="all">Todas as situações cadastrais</SelectItem><SelectItem value="pendente">Sem identificação segura</SelectItem>{Object.entries(CAD).map(([k, v]) => <SelectItem key={k} value={k}>{v}</SelectItem>)}</SelectContent></Select>
            {regIds.length > 0 && <><Input className="w-full sm:w-48" aria-label="Código oficial do cliente" placeholder="Código oficial no CRM" value={regCode} onChange={e => setRegCode(e.target.value)} />
            <Button variant="outline" disabled={!regCode.trim() || regSaving} onClick={regularize}>{regSaving ? 'Regularizando…' : `Regularizar cliente (${regIds.length})`}</Button></>}
          </div>
          {assignmentIds.length > 0 && !assignmentRacsLoading && !assignmentRacs.length && <p className="text-sm text-muted-foreground">Nenhum RAC ativo atende todas as filiais selecionadas.</p>}
          <div className="overflow-x-auto"><table className="w-full text-sm"><thead><tr className="border-b text-left">
            <th className="p-2"><Checkbox aria-label="Selecionar todas as oportunidades filtradas" checked={filtered.length > 0 && assignmentIds.length === gestao.length} disabled={!gestao.length || assigning} onCheckedChange={v => setAssignmentIds(v ? gestao.map(o => o.id) : [])} /></th>
            <th className="p-2">Cliente</th><th className="p-2">Filial</th><th className="p-2">Máquina / oportunidade</th><th className="p-2">RAC responsável</th><th className="p-2">Situação cadastral</th>
          </tr></thead><tbody>{gestao.slice(0, managementLimit).map(o => <tr key={o.id} className="border-b">
            <td className="p-2"><Checkbox aria-label={`Distribuir ${o.clientCode} ${o.need} ${o.serial}`} checked={assignmentIds.includes(o.id)} disabled={assigning} onCheckedChange={v => setAssignmentIds(s => v ? [...new Set([...s, o.id])] : s.filter(id => id !== o.id))} /></td>
            <td className="p-2">{o.clientCode} — {o.clientName}</td><td className="p-2 whitespace-nowrap">{o.filial}</td><td className="p-2">{o.serial} · {o.need}</td><td className="p-2 whitespace-nowrap">{o.racName}</td><td className="p-2 whitespace-nowrap">{CAD[cadOf.get(o.id)?.client_status ?? ""] ?? "-"}{cadOf.get(o.id)?.origin_client_code && cadOf.get(o.id)?.origin_client_code !== o.clientCode ? ` · origem ${cadOf.get(o.id)?.origin_client_code} — ${cadOf.get(o.id)?.origin_client_name}` : ""}</td>
          </tr>)}</tbody></table></div>
          {!gestao.length && <p className="text-sm text-muted-foreground">Nenhuma oportunidade encontrada com esses filtros.</p>}
          {gestao.length > managementLimit && <Button variant="outline" onClick={() => setManagementLimit(n => n + 100)}>Exibir mais</Button>}
        </section>}
        {(['pop', 'checklist'] as const).map(origin => <section key={origin} className="space-y-3 border-t pt-4"><h2 className="font-semibold">Origem {origin === 'pop' ? 'POP' : 'Checklist'}</h2><Indicators onDrill={setDrill} opps={filtered.filter(o => o.origin === origin)} biz={biz} /></section>)}
      </TabsContent>
    </Tabs></div>}
    <RacDrillDialog drill={drill} onClose={() => setDrill(null)} biz={biz} activityArgs={activityArgs} onOpenOpportunity={setDetail} onOpenSchedule={openScheduleById}
      divisionalOf={(nome) => scope.find(f => f.filial_nome === nome)?.divisional?.trim() || 'Sem divisional'} />
    {(() => {
      const o = opps.find(o => o.id === detail);
      if (!o) return null;
      return <Dialog open onOpenChange={open => !open && setDetail(null)}><DialogContent aria-describedby={undefined} className="max-h-[90vh] overflow-y-auto sm:max-w-xl"><DialogHeader><DialogTitle>{o.need}</DialogTitle></DialogHeader>
        <div className="space-y-3 text-sm"><div>{o.clientCode} — {o.clientName} · {o.filial}</div><LinkedOpportunities opportunities={[o]} /><div>{STAGE[o.stage]} · {o.revisited ? 'Revisitada' : 'Revisita pendente'}</div>{actions(isConcluded(o.stage) ? [] : [o.id])}</div>
      </DialogContent></Dialog>;
    })()}
    {openSchedule && <VisitScheduleForm open onOpenChange={open => { if (!open) { setOpenSchedule(null); refresh(); } }} initial={openSchedule} />}
    {scheduleIds && (() => {
      const context = racContactContext(opps, scheduleIds);
      return <VisitScheduleForm open onOpenChange={open => !open && setScheduleIds(null)} linked={{ initial: { client_code: context.clientCode, client_name: context.clientName, filial: context.filial,
        filial_id: rows.find(r => r.id === scheduleIds[0])?.filial_id ?? undefined,
        observation: context.opportunities.map(o => `${o.machine} | ${o.serial} | ${o.need} | Ref. ${o.sourceReference}`).join('\n') },
        content: <LinkedOpportunities opportunities={context.opportunities} />,
        onSaved: async saved => { if (!saved?.id) return; try { await rpc('rac_link_schedule', { p_schedule_id: saved.id, p_ids: scheduleIds }); setNotice('Visita programada na agenda e vinculada às oportunidades.'); refresh(); }
          catch (e) { setError(`Agendamento salvo, mas o vínculo falhou: ${errMsg(e, 'erro desconhecido')}`); } },
      }} />;
    })()}
  </div>;
};

export default RacPipelineDemo;
