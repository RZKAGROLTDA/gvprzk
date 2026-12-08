import React, { useMemo, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { useUserRole } from '@/hooks/useUserRole';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Checkbox } from '@/components/ui/checkbox';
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
import { canAccessRacPipeline, applyRacContact, racContactContext, computeIndicators, isConcluded, type RacOpportunity, type RacBusiness, type RacStage, type VisitOutcome } from '@/lib/racPipeline';

const brl = (v: number) => v.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
const STAGE: Record<RacStage, string> = { nova: 'Nova', em_atendimento: 'Em atendimento', em_negociacao: 'Em negociação', realizada: 'Venda realizada', perdida: 'Venda perdida' };
const TECH: Record<string, string> = { atencao: 'Atenção', nao_conforme: 'Não conforme', pop: 'Serviço POP' };
// Dados fictícios só para demonstração — nada é gravado.
const SEED: RacOpportunity[] = [
  { id: 'o1', clientCode: '50466', clientName: 'Fazenda Exemplo A', filial: 'Canarana', machine: 'Colheitadeira S680', serial: 'DEMO-001', origin: 'checklist', need: 'Verificação de Óleo do Motor', family: 'Lubrificantes', technical: 'atencao', stage: 'nova', businessId: null, revisited: false },
  { id: 'o2', clientCode: '50466', clientName: 'Fazenda Exemplo A', filial: 'Canarana', machine: 'Colheitadeira S680', serial: 'DEMO-001', origin: 'checklist', need: 'Verificação de Pneus', family: 'Pneus', technical: 'nao_conforme', stage: 'nova', businessId: null, revisited: false },
  { id: 'o3', clientCode: '50466', clientName: 'Fazenda Exemplo A', filial: 'Canarana', machine: 'Colheitadeira S780', serial: 'DEMO-002', origin: 'checklist', need: 'Teste de Bateria', family: 'Baterias', technical: 'atencao', stage: 'nova', businessId: null, revisited: false },
  { id: 'o4', clientCode: '50466', clientName: 'Fazenda Exemplo A', filial: 'Canarana', machine: 'Colheitadeira S780', serial: 'DEMO-002', origin: 'pop', need: 'Análise de Óleo executada — revisitar com resultado', family: 'Lubrificantes', technical: 'pop', stage: 'nova', businessId: null, revisited: false },
  { id: 'o5', clientCode: '59055', clientName: 'Fazenda Exemplo B', filial: 'Canarana', machine: 'Trator 8295', serial: 'DEMO-003', origin: 'pop', need: 'Higienização de Ar executada — revisitar', family: 'Filtros', technical: 'pop', stage: 'nova', businessId: null, revisited: false },
  { id: 'o6', clientCode: '59055', clientName: 'Fazenda Exemplo B', filial: 'Canarana', machine: 'Trator 8295', serial: 'DEMO-003', origin: 'checklist', need: 'Nível de Óleo da Transmissão', family: 'Lubrificantes', technical: 'atencao', stage: 'nova', businessId: null, revisited: false },
].map((o, index) => ({ ...o, sourceReference: `${o.origin === 'pop' ? 'POP' : 'CHK'}-DEMO-${index + 1}` })) as RacOpportunity[];
const SEED_BIZ: RacBusiness[] = [
  { id: 'b0', clientCode: '50466', title: 'Negociação aberta — Filtros (visita anterior)', status: 'prospect', offered: 4200, sold: 0, lost: 0, visitId: 'v0' },
];

const Kpi: React.FC<{ label: string; value: string | number; pct?: number }> = ({ label, value, pct }) => (
  <div className="rounded-md border p-3">
    <div className="text-xs text-muted-foreground">{label}</div>
    <div className="text-lg font-semibold">{value}</div>
    {pct !== undefined && <Progress value={pct} className="mt-1 h-1.5" />}
  </div>
);

const Indicators: React.FC<{ opps: RacOpportunity[]; biz: RacBusiness[] }> = ({ opps, biz }) => {
  const i = computeIndicators(opps, biz);
  return (
    <div className="space-y-3">
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
        <Kpi label="Clientes a revisitar" value={i.clientsTotal} />
        <Kpi label="Clientes revisitados" value={`${i.clientsRevisited} (${i.clientsPct}%)`} pct={i.clientsPct} />
        <Kpi label="Máquinas a revisitar" value={i.machinesTotal} />
        <Kpi label="Máquinas revisitadas" value={`${i.machinesRevisited} (${i.machinesPct}%)`} pct={i.machinesPct} />
      </div>
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
        <Kpi label="Oportunidades" value={i.total} />
        <Kpi label="Trabalhadas" value={i.worked} />
        <Kpi label="Em aberto" value={i.open} />
        <Kpi label="Concluídas" value={`${i.concluded} (${i.conclusionPct}%)`} pct={i.conclusionPct} />
        <Kpi label="Vendas realizadas" value={i.won} />
        <Kpi label="Vendas perdidas" value={i.lost} />
        <Kpi label="Valor realizado / perdido" value={`${brl(i.soldValue)} / ${brl(i.lostValue)}`} />
        <Kpi label="Conversão" value={`${i.conversionPct}%`} />
      </div>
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
  const [error, setError] = useState('');
  const clients = useMemo(() => {
    const grouped = new Map<string, RacOpportunity[]>();
    opps.forEach(o => grouped.set(o.clientCode, [...(grouped.get(o.clientCode) ?? []), o]));
    return [...grouped].map(([code, rows]) => ({ code, name: rows[0].clientName, machines: new Set(rows.map(o => o.serial)).size, open: rows.filter(o => !isConcluded(o.stage)).length }));
  }, [opps]);
  const clientOpps = opps.filter(o => o.clientCode === client);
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
            observations: context.opportunities.map(o => `${o.machine} | Série ${o.serial} | ${o.origin} | ${o.need} | ${o.family} | Ref. ${o.sourceReference}`).join('\n'), ...contact.initial },
          content: <LinkedOpportunities opportunities={context.opportunities} />, onSave: saveContact, onClose: () => setContact(null),
        }} />
      </section>;
    })() : <Tabs value={tab} onValueChange={go}>
      <TabsList><TabsTrigger value="inicio">Início</TabsTrigger><TabsTrigger value="carteira">Carteira</TabsTrigger><TabsTrigger value="gestao">Gestão</TabsTrigger></TabsList>
      <TabsContent value="inicio" className="space-y-4">
        <Indicators opps={opps} biz={biz} />
        <div className="flex flex-wrap gap-4 text-sm"><span>Visitas realizadas: <output aria-label="Visitas realizadas">{visits}</output></span><span>Ligações: <output aria-label="Ligações realizadas">{calls}</output></span><span>Visitas programadas: <output aria-label="Visitas programadas">{schedules.filter(s => !s.realized).length}</output></span></div>
        <Button onClick={() => go('carteira')}>Abrir carteira</Button>
      </TabsContent>
      <TabsContent value="carteira" className="space-y-4">
        {!client ? clients.map(c => <Card key={c.code}><CardContent className="flex flex-wrap items-center justify-between gap-3 p-4">
          <div><h2 className="font-semibold">{c.code} — {c.name}</h2><div className="text-sm text-muted-foreground">{c.machines} máquinas · {c.open} oportunidades em aberto</div></div>
          <Button variant="outline" onClick={() => { setClient(c.code); setSelected([]); }}>Abrir cliente</Button>
        </CardContent></Card>) : <>
          <div className="flex flex-wrap items-center gap-3"><Button variant="outline" size="sm" onClick={() => setClient(null)}><ArrowLeft className="mr-2 h-4 w-4" />Clientes</Button><h2 className="font-semibold">{clientOpps[0]?.clientName}</h2></div>
          {actions(selected)}
          {(['pop', 'checklist'] as const).map(origin => <section key={origin} className="space-y-2 border-t pt-4">
            <h3 className="flex items-center gap-2 font-semibold">{origin === 'pop' ? <Wrench className="h-4 w-4" /> : <ClipboardCheck className="h-4 w-4" />}{origin === 'pop' ? 'POPs serviçados' : 'Checklists'}</h3>
            {clientOpps.filter(o => o.origin === origin).map(o => <Card key={o.id}><CardContent className="flex items-start gap-3 p-3">
              <Checkbox aria-label={`Selecionar ${o.need}`} disabled={isConcluded(o.stage)} checked={selected.includes(o.id)} onCheckedChange={v => setSelected(s => v ? [...s, o.id] : s.filter(id => id !== o.id))} />
              <div className="min-w-0 flex-1 text-sm"><h4 className="font-medium">{o.need}</h4><div className="text-muted-foreground"><Tractor className="mr-1 inline h-3 w-3" />{o.machine} · {o.serial} · {o.family}</div><div className="mt-2 flex flex-wrap gap-2"><Badge variant="outline">{STAGE[o.stage]}</Badge><Badge variant="secondary">{o.revisited ? 'Revisitada' : 'Revisita pendente'}</Badge></div></div>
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
      <TabsContent value="gestao" className="space-y-4"><Indicators opps={opps} biz={biz} />{(['pop', 'checklist'] as const).map(origin => <section key={origin} className="space-y-3 border-t pt-4"><h2 className="font-semibold">Origem {origin === 'pop' ? 'POP' : 'Checklist'}</h2><Indicators opps={opps.filter(o => o.origin === origin)} biz={biz} /></section>)}</TabsContent>
    </Tabs>}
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
        observation: context.opportunities.map(o => `${o.machine} | ${o.serial} | ${o.need} | Ref. ${o.sourceReference}`).join('\n') },
        content: <><Alert><AlertDescription>Agendamento simulado. Na integração definitiva, esta programação seguirá a agenda, a programação e o Meu Dia existentes.</AlertDescription></Alert><LinkedOpportunities opportunities={context.opportunities} /></>,
        onSave: data => { setSchedules(rows => [...rows, { id: crypto.randomUUID(), ids: [...scheduleIds], data, realized: false }]); setNotice('Programação simulada. Nenhuma visita realizada foi contabilizada.'); },
      }} />;
    })()}
  </div>;
};

export default RacPipelineDemo;
