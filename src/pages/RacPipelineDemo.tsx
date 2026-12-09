import React, { useEffect, useMemo, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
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
import { Info, ClipboardCheck, Wrench, Tractor, Phone, MapPin, CalendarPlus, ArrowLeft } from 'lucide-react';
import CreateTask from '@/pages/CreateTask';
import { VisitScheduleForm } from '@/components/crm/VisitScheduleForm';
import type { UpsertVisitSchedule } from '@/hooks/useVisitSchedules';
import type { Task } from '@/types/task';
import { formatDateDisplay } from '@/lib/utils';
import { canAccessRacPipeline, applyRacContact, racContactContext, computeIndicators, isConcluded, filterRacOpportunities, racDivisionals, racFiliaisForDivisionals, racResponsibles, EMPTY_RAC_FILTERS, type RacFilters, type RacFilialScope, type RacOpportunity, type RacBusiness, type RacStage, type VisitOutcome } from '@/lib/racPipeline';

const brl = (v: number) => v.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
const STAGE: Record<RacStage, string> = { nova: 'Nova', em_atendimento: 'Em atendimento', em_negociacao: 'Em negociação', realizada: 'Venda realizada', perdida: 'Venda perdida' };
const TECH: Record<string, string> = { atencao: 'Atenção', nao_conforme: 'Não conforme', pop: 'Serviço POP' };
// Dados fictícios só para demonstração — nada é gravado.
const SEED: RacOpportunity[] = [
  { id: 'o1', clientCode: '50466', clientName: 'Fazenda Exemplo A', filial: 'Canarana', racName: 'RAC Teste Canarana', machine: 'Colheitadeira S680', serial: 'DEMO-001', origin: 'checklist', need: 'Verificação de Óleo do Motor', family: 'Lubrificantes', technical: 'atencao', stage: 'nova', businessId: null, revisited: false },
  { id: 'o2', clientCode: '50466', clientName: 'Fazenda Exemplo A', filial: 'Canarana', racName: 'RAC Teste Canarana', machine: 'Colheitadeira S680', serial: 'DEMO-001', origin: 'checklist', need: 'Verificação de Pneus', family: 'Pneus', technical: 'nao_conforme', stage: 'nova', businessId: null, revisited: false },
  { id: 'o3', clientCode: '50466', clientName: 'Fazenda Exemplo A', filial: 'Canarana', racName: 'RAC Teste Canarana', machine: 'Colheitadeira S780', serial: 'DEMO-002', origin: 'checklist', need: 'Teste de Bateria', family: 'Baterias', technical: 'atencao', stage: 'nova', businessId: null, revisited: false },
  { id: 'o4', clientCode: '50466', clientName: 'Fazenda Exemplo A', filial: 'Canarana', racName: 'RAC Teste Canarana', machine: 'Colheitadeira S780', serial: 'DEMO-002', origin: 'pop', need: 'Análise de Óleo executada — revisitar com resultado', family: 'Lubrificantes', technical: 'pop', stage: 'nova', businessId: null, revisited: false },
  { id: 'o5', clientCode: '59055', clientName: 'Fazenda Exemplo B', filial: 'Água Boa', racName: 'RAC Teste Água Boa', machine: 'Trator 8295', serial: 'DEMO-003', origin: 'pop', need: 'Higienização de Ar executada — revisitar', family: 'Filtros', technical: 'pop', stage: 'nova', businessId: null, revisited: false },
  { id: 'o6', clientCode: '59055', clientName: 'Fazenda Exemplo B', filial: 'Água Boa', racName: 'RAC Teste Água Boa', machine: 'Trator 8295', serial: 'DEMO-003', origin: 'checklist', need: 'Nível de Óleo da Transmissão', family: 'Lubrificantes', technical: 'atencao', stage: 'nova', businessId: null, revisited: false },
].map((o, index) => ({ ...o, sourceReference: `${o.origin === 'pop' ? 'POP' : 'CHK'}-DEMO-${index + 1}` })) as RacOpportunity[];
// Cadastro fictício: campos ausentes ficam vazios (nunca inventados no formulário).
const CLIENT_INFO: Record<string, { contactName?: string; phone?: string; email?: string; property?: string; function?: string }> = {
  '50466': { contactName: 'Contato Exemplo A', phone: '(66) 90000-0001', email: 'contato.a@exemplo.com', property: 'Fazenda Exemplo A', function: 'Gerente de frota' },
  '59055': { contactName: 'Contato Exemplo B', phone: '(66) 90000-0002', property: 'Fazenda Exemplo B' },
};
const SEED_BIZ: RacBusiness[] = [
  { id: 'b0', clientCode: '50466', title: 'Negociação aberta — Filtros (visita anterior)', status: 'prospect', offered: 4200, sold: 0, lost: 0, visitId: 'v0' },
];

const Bar: React.FC<{ label: string; done: number; total: number; pct: number; detail: string }> = ({ label, done, total, pct, detail }) => (
  <div className="space-y-1">
    <div className="flex flex-wrap justify-between gap-2 text-sm"><span className="font-medium">{label}</span><span>{done} de {total} · <b>{pct}%</b></span></div>
    <Progress value={pct} className="h-2" />
    <div className="text-xs text-muted-foreground">{detail}</div>
  </div>
);
const Line: React.FC<{ label: string; value: React.ReactNode; tone?: string }> = ({ label, value, tone }) => (
  <div className="flex justify-between gap-3 border-b py-2 text-sm last:border-0"><span className="text-muted-foreground">{label}</span><span className={`font-semibold ${tone ?? ''}`}>{value}</span></div>
);

const Indicators: React.FC<{ opps: RacOpportunity[]; biz: RacBusiness[]; activity?: { calls: number; visits: number; scheduled: number } }> = ({ opps, biz, activity }) => {
  const i = computeIndicators(opps, biz);
  const lostBiz = biz.filter(b => b.status === 'venda_perdida' && opps.some(o => o.businessId === b.id)).length;
  const negotiating = opps.filter(o => o.stage === 'em_negociacao').length;
  return (
    <div className="grid gap-3 lg:grid-cols-3">
      <Card className="lg:col-span-1"><CardHeader className="pb-2"><CardTitle className="text-base">Execução da carteira</CardTitle></CardHeader><CardContent className="space-y-4">
        <Bar label="Clientes" done={i.clientsRevisited} total={i.clientsTotal} pct={i.clientsPct} detail={`${i.clientsRevisited} revisitados · ${i.clientsPending} pendentes`} />
        <Bar label="Máquinas" done={i.machinesRevisited} total={i.machinesTotal} pct={i.machinesPct} detail={`${i.machinesRevisited} revisitadas · ${i.machinesPending} pendentes`} />
        <Bar label="Oportunidades concluídas" done={i.concluded} total={i.total} pct={i.conclusionPct} detail={`${i.worked} trabalhadas · ${i.open} em aberto · ${i.concluded} concluídas`} />
      </CardContent></Card>
      <Card><CardHeader className="pb-2"><CardTitle className="text-base">Resultados comerciais</CardTitle></CardHeader><CardContent>
        <Line label="Vendas realizadas" value={`${i.won} · ${brl(i.soldValue)}`} />
        <Line label="Vendas perdidas (valor conhecido)" value={`${i.lost} · ${brl(i.lostValue)}`} tone="text-destructive" />
        <Line label="Oportunidades em negociação" value={negotiating} />
        <Line label="Conversão" value={`${i.conversionPct}%`} />
        {lostBiz > 0 && <div className="pt-1 text-xs text-muted-foreground">Valor perdido considera só negócios com valor informado.</div>}
      </CardContent></Card>
      {activity && <Card><CardHeader className="pb-2"><CardTitle className="text-base">Atividades</CardTitle></CardHeader><CardContent>
        <Line label="Ligações realizadas" value={<output aria-label="Ligações realizadas">{activity.calls}</output>} />
        <Line label="Visitas realizadas" value={<output aria-label="Visitas realizadas">{activity.visits}</output>} />
        <Line label="Visitas programadas" value={<output aria-label="Visitas programadas">{activity.scheduled}</output>} />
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
type DemoSchedule = { id: string; ids: string[]; data: UpsertVisitSchedule; realized: boolean };

const RacPipelineDemoInner: React.FC = () => {
  const navigate = useNavigate();
  const [params, setParams] = useSearchParams();
  const tab = ['inicio', 'carteira', 'gestao'].includes(params.get('tab') ?? 'inicio') ? params.get('tab') ?? 'inicio' : 'carteira';
  const go = (value: string) => setParams(p => { p.set('tab', value); return p; });
  const [opps, setOpps] = useState(SEED);
  const [biz, setBiz] = useState(SEED_BIZ);
  const [client, setClient] = useState<string | null>(null);
  const [selected, setSelected] = useState<string[]>([]);
  const [detail, setDetail] = useState<string | null>(null);
  const [contact, setContact] = useState<Contact | null>(null);
  const [scheduleIds, setScheduleIds] = useState<string[] | null>(null);
  const [schedules, setSchedules] = useState<DemoSchedule[]>([]);
  const [visits, setVisits] = useState(0);
  const [calls, setCalls] = useState(0);
  const [notice, setNotice] = useState('');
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
  const divisionals = racDivisionals(scope);
  const filialOptions = racFiliaisForDivisionals(scope, filters.divisionals).map(f => ({ id: f.filial_id, nome: f.filial_nome }));
  const filtered = useMemo(() => filterRacOpportunities(opps, scope, filters), [opps, scope, params]); // eslint-disable-line react-hooks/exhaustive-deps
  const racs = racResponsibles(opps, scope, filters);
  const [error, setError] = useState('');
  const clients = useMemo(() => {
    const grouped = new Map<string, RacOpportunity[]>();
    filtered.forEach(o => grouped.set(o.clientCode, [...(grouped.get(o.clientCode) ?? []), o]));
    return [...grouped].map(([code, rows]) => {
      const all = filtered.filter(o => o.clientCode === code);
      const revisited = all.filter(o => o.revisited).length;
      const next = schedules.filter(sc => sc.data.client_code === code && !sc.realized).map(sc => sc.data.planned_date).sort()[0];
      return { code, name: rows[0].clientName, filial: rows[0].filial, machines: new Set(all.map(o => o.serial)).size, open: all.filter(o => !isConcluded(o.stage)).length,
        revisit: revisited === 0 ? 'Revisita pendente' : revisited === all.length ? 'Revisitado' : 'Revisita parcial', next };
    });
  }, [filtered, schedules]);
  const visibleIds = filtered.map(o => o.id).join(',');
  useEffect(() => { const ok = new Set(visibleIds.split(',')); setSelected(s => s.filter(id => ok.has(id))); }, [visibleIds]);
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
  const saveContact = (task: Partial<Task>) => {
    if (!contact) return;
    try {
      const context = racContactContext(opps, contact.ids);
      if (task.clientCode !== context.clientCode || task.client !== context.clientName) throw new Error('Mantenha o cliente das oportunidades vinculadas');
      const outcome: VisitOutcome = task.salesConfirmed === true ? 'realizada' : task.salesConfirmed === false ? 'perdida' : 'negociacao';
      const id = crypto.randomUUID();
      const value = Number(task.salesValue) || 0;
      const lines = contact.ids.map(opportunityId => ({ opportunityId, outcome, businessId: id, partial: task.salesType === 'parcial', lossReason: task.prospectNotes }));
      const next = applyRacContact(opps, lines, contact.kind);
      setOpps(next);
      setBiz(b => [...b, { id, clientCode: context.clientCode, title: `${contact.kind === 'call' ? 'Ligação' : 'Visita'} — ${context.clientName}`, visitId: id,
        status: outcome === 'realizada' ? task.salesType === 'parcial' ? 'venda_parcial' : 'venda_total' : outcome === 'perdida' ? 'venda_perdida' : 'prospect',
        offered: value, sold: outcome === 'realizada' ? value : 0, lost: outcome === 'perdida' ? value : 0 }]);
      if (contact.kind === 'visit') setVisits(v => v + 1); else setCalls(v => v + 1);
      if (contact.scheduleId) setSchedules(rows => rows.map(s => s.id === contact.scheduleId ? { ...s, realized: true } : s));
      setNotice(contact.kind === 'visit' ? 'Visita simulada: um atendimento, com todas as oportunidades vinculadas.' : 'Ligação simulada. A revisita ao cliente e às máquinas continua obrigatória.');
      setContact(null); setSelected([]);
    } catch (e) { setError(e instanceof Error ? e.message : 'Não foi possível simular o registro'); }
  };

  return <div className="space-y-4">
    <h1 className="text-xl font-bold sm:text-2xl">Oportunidades RAC</h1>
    <Alert><Info className="h-4 w-4" /><AlertDescription>Demonstração com dados fictícios e formulários existentes. Registros e programações são simulados; nada é salvo no CRM, na agenda ou no Meu Dia.</AlertDescription></Alert>
    {notice && <Alert><AlertDescription>{notice}</AlertDescription></Alert>}
    {contact ? (() => {
      const context = racContactContext(opps, contact.ids);
      return <section className="space-y-4">
        <Button variant="outline" onClick={() => setContact(null)}><ArrowLeft className="mr-2 h-4 w-4" />Voltar à carteira</Button>
        {error && <Alert variant="destructive"><AlertDescription>{error}</AlertDescription></Alert>}
        <CreateTask key={`${contact.kind}-${contact.ids.join('-')}`} taskType={contact.kind === 'visit' ? 'field-visit' : 'call'} demonstration={{
          initial: { client: context.clientName, clientCode: context.clientCode, filial: context.filial, filialAtendida: context.filial,
            ...Object.fromEntries(Object.entries(CLIENT_INFO[context.clientCode] ?? {}).filter(([, v]) => !!v)),
            observations: context.opportunities.map(o => `${o.machine} | Série ${o.serial} | ${o.origin} | ${o.need} | ${o.family} | Ref. ${o.sourceReference}`).join('\n'), ...contact.initial },
          content: <LinkedOpportunities opportunities={context.opportunities} />, onSave: saveContact, onClose: () => setContact(null),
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
        <Indicators opps={filtered} biz={biz} activity={{ calls, visits, scheduled: schedules.filter(s => !s.realized).length }} />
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
              <Checkbox aria-label={`Selecionar ${o.need}`} disabled={isConcluded(o.stage)} checked={selected.includes(o.id)} onCheckedChange={v => setSelected(s => v ? [...s, o.id] : s.filter(id => id !== o.id))} />
              <div className="min-w-0 flex-1 text-sm"><h4 className="font-medium">{o.need}</h4><div className="text-muted-foreground">{o.family} · Ref. {o.sourceReference}</div><div className="mt-2 flex flex-wrap gap-2"><Badge variant="outline" className="gap-1">{o.origin === 'pop' ? <><Wrench className="h-3 w-3" />POP serviçado</> : <><ClipboardCheck className="h-3 w-3" />Checklist · {TECH[o.technical]}</>}</Badge><Badge variant="outline">{STAGE[o.stage]}</Badge><Badge variant="secondary">{o.revisited ? 'Revisitada' : 'Revisita pendente'}</Badge></div></div>
              <Button size="sm" variant="outline" onClick={() => setDetail(o.id)}>Abrir</Button>
            </CardContent></Card>)}
          </section>)}
          {!!schedules.filter(s => s.data.client_code === client).length && <section className="space-y-2 border-t pt-4">
            <h3 className="font-semibold">Programações simuladas</h3>
            {schedules.filter(s => s.data.client_code === client).map(s => <div key={s.id} className="flex flex-wrap items-center justify-between gap-3 border-b py-3">
              <div className="text-sm">{formatDateDisplay(s.data.planned_date)} · {s.ids.length} oportunidades · {s.realized ? 'Realizada' : 'Planejada'}</div>
              <Button size="sm" disabled={s.realized} onClick={() => { setError(''); setContact({ kind: 'visit', ids: s.ids, scheduleId: s.id,
                initial: { property: s.data.client_property ?? '', phone: s.data.client_phone ?? '', email: s.data.client_email ?? '', observations: s.data.observation ?? '' } }); }}>Realizar visita</Button>
            </div>)}
          </section>}
          {!!biz.filter(b => b.clientCode === client && opps.some(o => o.businessId === b.id)).length && <section className="space-y-2 border-t pt-4">
            <h3 className="font-semibold">Resultados comerciais simulados</h3>
            {biz.filter(b => b.clientCode === client && opps.some(o => o.businessId === b.id)).map(b => <div key={b.id} className="text-sm">{b.title} · {b.status} · {brl(b.offered)}</div>)}
            <Button variant="outline" onClick={() => navigate('/dashboard')}>Abrir funil de vendas existente</Button>
          </section>}
        </>}
      </TabsContent>
      <TabsContent value="gestao" className="space-y-4"><Indicators opps={filtered} biz={biz} />{(['pop', 'checklist'] as const).map(origin => <section key={origin} className="space-y-3 border-t pt-4"><h2 className="font-semibold">Origem {origin === 'pop' ? 'POP' : 'Checklist'}</h2><Indicators opps={filtered.filter(o => o.origin === origin)} biz={biz} /></section>)}</TabsContent>
    </Tabs></div>}
    {(() => {
      const o = opps.find(o => o.id === detail);
      if (!o) return null;
      return <Dialog open onOpenChange={open => !open && setDetail(null)}><DialogContent aria-describedby={undefined} className="max-h-[90vh] overflow-y-auto sm:max-w-xl"><DialogHeader><DialogTitle>{o.need}</DialogTitle></DialogHeader>
        <div className="space-y-3 text-sm"><div>{o.clientCode} — {o.clientName} · {o.filial}</div><LinkedOpportunities opportunities={[o]} /><div>{STAGE[o.stage]} · {o.revisited ? 'Revisitada' : 'Revisita pendente'}</div>{actions(isConcluded(o.stage) ? [] : [o.id])}</div>
      </DialogContent></Dialog>;
    })()}
    {scheduleIds && (() => {
      const context = racContactContext(opps, scheduleIds);
      return <VisitScheduleForm open onOpenChange={open => !open && setScheduleIds(null)} demonstration={{ initial: { client_code: context.clientCode, client_name: context.clientName, filial: context.filial,
        client_property: CLIENT_INFO[context.clientCode]?.property, client_phone: CLIENT_INFO[context.clientCode]?.phone, client_email: CLIENT_INFO[context.clientCode]?.email,
        observation: context.opportunities.map(o => `${o.machine} | ${o.serial} | ${o.need} | Ref. ${o.sourceReference}`).join('\n') },
        content: <><Alert><AlertDescription>Agendamento simulado. Na integração definitiva, esta programação seguirá a agenda, a programação e o Meu Dia existentes.</AlertDescription></Alert><LinkedOpportunities opportunities={context.opportunities} /></>,
        onSave: data => { setSchedules(rows => [...rows, { id: crypto.randomUUID(), ids: [...scheduleIds], data, realized: false }]); setNotice('Programação simulada. Nenhuma visita realizada foi contabilizada.'); },
      }} />;
    })()}
  </div>;
};

export default RacPipelineDemo;
