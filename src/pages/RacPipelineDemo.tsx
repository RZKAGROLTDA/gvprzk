import { useUserRole } from '@/hooks/useUserRole';
import { canAccessRacPipeline } from '@/lib/racPipeline';
import React, { useMemo, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Checkbox } from '@/components/ui/checkbox';
import { Input } from '@/components/ui/input';
import { Progress } from '@/components/ui/progress';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Info, ClipboardCheck, Wrench, Users, Tractor, Handshake } from 'lucide-react';
import {
  applyVisit, computeIndicators, isConcluded,
  type RacOpportunity, type RacBusiness, type VisitOutcome, type VisitLine, type RacStage,
} from '@/lib/racPipeline';

const brl = (v: number) => v.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
const STAGE: Record<RacStage, string> = { nova: 'Nova', em_atendimento: 'Em atendimento', em_negociacao: 'Em negociação', realizada: 'Venda realizada', perdida: 'Venda perdida' };
const OUTCOME: Record<VisitOutcome, string> = { nao_trabalhada: 'Não trabalhada nesta visita', em_atendimento: 'Em atendimento', negociacao: 'Gerar negociação / Prospect', realizada: 'Venda realizada', perdida: 'Venda perdida' };
const TECH: Record<string, string> = { atencao: 'Atenção', nao_conforme: 'Não conforme', pop: 'Serviço POP' };

// Dados fictícios só para demonstração — nada é gravado.
const SEED: RacOpportunity[] = [
  { id: 'o1', clientCode: '50466', clientName: 'Fazenda Exemplo A', filial: 'Canarana', machine: 'Colheitadeira S680', serial: 'DEMO-001', origin: 'checklist', need: 'Verificação de Óleo do Motor', family: 'Lubrificantes', technical: 'atencao', stage: 'nova', businessId: null, revisited: false },
  { id: 'o2', clientCode: '50466', clientName: 'Fazenda Exemplo A', filial: 'Canarana', machine: 'Colheitadeira S680', serial: 'DEMO-001', origin: 'checklist', need: 'Verificação de Pneus', family: 'Pneus', technical: 'nao_conforme', stage: 'nova', businessId: null, revisited: false },
  { id: 'o3', clientCode: '50466', clientName: 'Fazenda Exemplo A', filial: 'Canarana', machine: 'Colheitadeira S780', serial: 'DEMO-002', origin: 'checklist', need: 'Teste de Bateria', family: 'Baterias', technical: 'atencao', stage: 'nova', businessId: null, revisited: false },
  { id: 'o4', clientCode: '50466', clientName: 'Fazenda Exemplo A', filial: 'Canarana', machine: 'Colheitadeira S780', serial: 'DEMO-002', origin: 'pop', need: 'Análise de Óleo executada — revisitar com resultado', family: 'Lubrificantes', technical: 'pop', stage: 'nova', businessId: null, revisited: false },
  { id: 'o5', clientCode: '59055', clientName: 'Fazenda Exemplo B', filial: 'Canarana', machine: 'Trator 8295', serial: 'DEMO-003', origin: 'pop', need: 'Higienização de Ar executada — revisitar', family: 'Filtros', technical: 'pop', stage: 'nova', businessId: null, revisited: false },
  { id: 'o6', clientCode: '59055', clientName: 'Fazenda Exemplo B', filial: 'Canarana', machine: 'Trator 8295', serial: 'DEMO-003', origin: 'checklist', need: 'Nível de Óleo da Transmissão', family: 'Lubrificantes', technical: 'atencao', stage: 'nova', businessId: null, revisited: false },
];
const SEED_BIZ: RacBusiness[] = [
  { id: 'b0', clientCode: '50466', title: 'Negociação aberta — Filtros (visita anterior)', status: 'prospect', offered: 4200, sold: 0, lost: 0, visitId: 'v0' },
];

interface DraftLine extends VisitLine { bizChoice: 'novo' | string; value: string }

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

const RacPipelineDemo: React.FC = () => {
  const { rawRoles, isLoading: rolesLoading } = useUserRole();
  if (!rolesLoading && !canAccessRacPipeline((rawRoles ?? []) as string[])) {
    return <div className="p-6 text-sm text-muted-foreground">Você não tem acesso a Oportunidades RAC.</div>;
  }
  return <RacPipelineDemoInner />;
};

const RacPipelineDemoInner: React.FC = () => {
  const [params, setParams] = useSearchParams();
  const tab = params.get('tab') ?? 'inicio';
  const go = (t: string) => setParams((p) => { p.set('tab', t); return p; });
  const [opps, setOpps] = useState(SEED);
  const [biz, setBiz] = useState(SEED_BIZ);
  const [client, setClient] = useState<string | null>(null);
  const [selected, setSelected] = useState<string[]>([]);
  const [draft, setDraft] = useState<Record<string, DraftLine>>({});
  const [error, setError] = useState<string | null>(null);
  const [visits, setVisits] = useState(0);

  const clients = useMemo(() => {
    const m = new Map<string, { code: string; name: string; pop: number; chk: number; open: number; machines: Set<string> }>();
    opps.forEach((o) => {
      const c = m.get(o.clientCode) ?? { code: o.clientCode, name: o.clientName, pop: 0, chk: 0, open: 0, machines: new Set() };
      if (o.origin === 'pop') c.pop++; else c.chk++;
      if (!isConcluded(o.stage)) c.open++;
      c.machines.add(o.serial); m.set(o.clientCode, c);
    });
    return [...m.values()];
  }, [opps]);

  const [detail, setDetail] = useState<string | null>(null);
  const startVisit = (ids: string[] = selected) => {
    setDetail(null);
    setDraft(Object.fromEntries(ids.map((id) => [id, { opportunityId: id, outcome: 'nao_trabalhada', bizChoice: 'novo', value: '' }])));
    setError(null); go('visita');
  };
  const setLine = (id: string, p: Partial<DraftLine>) => setDraft((d) => ({ ...d, [id]: { ...d[id], ...p } }));

  const saveVisit = () => {
    try {
      const visitId = `v${visits + 1}`;
      const newBiz: RacBusiness[] = [];
      const lines: VisitLine[] = Object.values(draft).map((l) => {
        if (l.outcome === 'nao_trabalhada' || l.outcome === 'em_atendimento') return l;
        const v = Number(l.value.replace(',', '.')) || 0;
        if (l.outcome === 'realizada' && v <= 0) throw new Error('Informe o valor vendido');
        const o = opps.find((x) => x.id === l.opportunityId)!;
        if (l.bizChoice !== 'novo') {
          setBiz((b) => b.map((x) => x.id === l.bizChoice ? { ...x, sold: x.sold + (l.outcome === 'realizada' ? v : 0), lost: x.lost + (l.outcome === 'perdida' ? v : 0), status: l.outcome === 'realizada' ? 'venda_total' : x.status } : x));
          return { ...l, businessId: l.bizChoice };
        }
        const id = `b${Date.now()}${newBiz.length}`;
        newBiz.push({ id, clientCode: o.clientCode, title: `${o.family} — ${o.machine}`, visitId,
          status: l.outcome === 'realizada' ? (l.partial ? 'venda_parcial' : 'venda_total') : l.outcome === 'perdida' ? 'venda_perdida' : 'prospect',
          offered: v, sold: l.outcome === 'realizada' ? v : 0, lost: l.outcome === 'perdida' ? v : 0 });
        return { ...l, businessId: id };
      });
      const next = applyVisit(opps, lines);
      setBiz((b) => [...b, ...newBiz]); setOpps(next); setVisits((n) => n + 1);
      setSelected([]); setDraft({}); go('negociacoes');
    } catch (e) { setError((e as Error).message); }
  };

  const conclude = (bizId: string, outcome: 'realizada' | 'perdida', value: number) => {
    setBiz((b) => b.map((x) => x.id === bizId ? { ...x, status: outcome === 'realizada' ? 'venda_total' : 'venda_perdida', sold: outcome === 'realizada' ? value : x.sold, lost: outcome === 'perdida' ? value : x.lost } : x));
    setOpps((os) => os.map((o) => o.businessId === bizId && !isConcluded(o.stage) ? { ...o, stage: outcome, lossReason: outcome === 'perdida' ? 'Registrado na negociação' : null, openBalanceNote: null } : o));
  };

  const clientOpps = opps.filter((o) => o.clientCode === client);
  const openBiz = biz.filter((b) => b.clientCode === client && b.status === 'prospect');

  return (
    <div className="space-y-4">
      <div>
        <h1 className="text-xl font-bold sm:text-2xl">Oportunidades RAC</h1>
        <Alert className="mt-2"><Info className="h-4 w-4" /><AlertDescription>Demonstração do fluxo com dados fictícios. Nada é gravado e o CRM real não é alterado.</AlertDescription></Alert>
      </div>
      <Tabs value={tab} onValueChange={go}>
        <TabsList className="flex h-auto flex-wrap">
          <TabsTrigger value="inicio">Início</TabsTrigger>
          <TabsTrigger value="carteira">Carteira</TabsTrigger>
          <TabsTrigger value="visita" disabled={!Object.keys(draft).length}>Visita</TabsTrigger>
          <TabsTrigger value="negociacoes">Negociações</TabsTrigger>
          <TabsTrigger value="gestao">Gestão</TabsTrigger>
        </TabsList>

        <TabsContent value="inicio" className="space-y-3">
          <Indicators opps={opps} biz={biz} />
          <p className="text-xs text-muted-foreground">Visitas registradas nesta demonstração: {visits} — cada atendimento conta uma visita, por mais oportunidades que trate.</p>
          <Button onClick={() => go('carteira')}>Abrir carteira</Button>
        </TabsContent>

        <TabsContent value="carteira" className="space-y-3">
          {!client ? clients.map((c) => (
            <Card key={c.code} className="cursor-pointer" onClick={() => { setClient(c.code); setSelected([]); }}>
              <CardContent className="flex flex-wrap items-center justify-between gap-2 p-4">
                <div><div className="font-semibold">{c.code} — {c.name}</div><div className="text-xs text-muted-foreground">{c.machines.size} máquinas · {c.open} em aberto</div></div>
                <div className="flex gap-2"><Badge variant="secondary">POP {c.pop}</Badge><Badge variant="secondary">Checklist {c.chk}</Badge></div>
              </CardContent>
            </Card>
          )) : (
            <div className="space-y-3">
              <div className="flex flex-wrap items-center gap-2">
                <Button variant="outline" size="sm" onClick={() => setClient(null)}>Voltar</Button>
                <span className="font-semibold">{clientOpps[0]?.clientName}</span>
                <Button size="sm" className="ml-auto" disabled={!selected.length} onClick={() => startVisit()}>Iniciar visita ({selected.length})</Button>
              </div>
              {(['pop', 'checklist'] as const).map((origin) => (
                <Card key={origin}>
                  <CardHeader className="pb-2"><CardTitle className="flex items-center gap-2 text-base">{origin === 'pop' ? <Wrench className="h-4 w-4" /> : <ClipboardCheck className="h-4 w-4" />}Oportunidades dos {origin === 'pop' ? 'POPs' : 'checklists'}</CardTitle></CardHeader>
                  <CardContent className="space-y-2">
                    {clientOpps.filter((o) => o.origin === origin).map((o) => (
                      <label key={o.id} className="flex items-start gap-3 rounded-md border p-3">
                        <Checkbox disabled={isConcluded(o.stage)} checked={selected.includes(o.id)} onCheckedChange={(v) => setSelected((s) => v ? [...s, o.id] : s.filter((x) => x !== o.id))} />
                        <div className="min-w-0 flex-1 text-sm">
                          <div className="font-medium">{o.need}</div>
                          <div className="text-xs text-muted-foreground"><Tractor className="mr-1 inline h-3 w-3" />{o.machine} · {o.serial} · {o.family} · Técnico: {TECH[o.technical]}</div>
                          {o.openBalanceNote && <div className="text-xs">{o.openBalanceNote}</div>}
                        </div>
                        <div className="flex flex-col items-end gap-1"><Button size="sm" variant="secondary" onClick={(e) => { e.preventDefault(); setDetail(o.id); }}>Abrir</Button><Badge variant="outline">{STAGE[o.stage]}</Badge>{o.revisited && <Badge variant="secondary">Revisitada</Badge>}</div>
                      </label>
                    ))}
                  </CardContent>
                </Card>
              ))}
            </div>
          )}
        </TabsContent>

        <TabsContent value="visita" className="space-y-3">
          <Card>
            <CardHeader className="pb-2"><CardTitle className="text-base">Formulário de visita (atual)</CardTitle></CardHeader>
            <CardContent className="space-y-1 text-sm">
              <div>Cliente: <b>{clientOpps[0]?.clientCode} — {clientOpps[0]?.clientName}</b> · Filial: <b>{clientOpps[0]?.filial}</b> (preenchidos)</div>
              <div className="text-xs text-muted-foreground">Os demais campos do formulário atual seguem iguais. Abaixo, a nova seção.</div>
            </CardContent>
          </Card>
          <Card>
            <CardHeader className="pb-2"><CardTitle className="flex items-center gap-2 text-base"><Handshake className="h-4 w-4" />Oportunidades vinculadas</CardTitle></CardHeader>
            <CardContent className="space-y-3">
              {Object.values(draft).map((l) => {
                const o = opps.find((x) => x.id === l.opportunityId)!;
                const needsBiz = l.outcome === 'negociacao' || l.outcome === 'realizada' || l.outcome === 'perdida';
                return (
                  <div key={l.opportunityId} className="space-y-2 rounded-md border p-3">
                    <div className="text-sm font-medium">{o.need} <span className="text-xs text-muted-foreground">· {o.machine} · {o.origin === 'pop' ? 'POP' : 'Checklist'}</span></div>
                    <div className="grid gap-2 sm:grid-cols-3">
                      <Select value={l.outcome} onValueChange={(v) => setLine(l.opportunityId, { outcome: v as VisitOutcome })}>
                        <SelectTrigger aria-label="Resultado"><SelectValue /></SelectTrigger>
                        <SelectContent>{Object.entries(OUTCOME).map(([k, v]) => <SelectItem key={k} value={k}>{v}</SelectItem>)}</SelectContent>
                      </Select>
                      {needsBiz && (
                        <Select value={l.bizChoice} onValueChange={(v) => setLine(l.opportunityId, { bizChoice: v })}>
                          <SelectTrigger aria-label="Negócio"><SelectValue /></SelectTrigger>
                          <SelectContent>
                            <SelectItem value="novo">Gerar novo negócio</SelectItem>
                            {openBiz.map((b) => <SelectItem key={b.id} value={b.id}>Vincular: {b.title}</SelectItem>)}
                          </SelectContent>
                        </Select>
                      )}
                      {needsBiz && <Input inputMode="decimal" placeholder={l.outcome === 'realizada' ? 'Valor vendido (obrigatório)' : 'Valor (opcional)'} value={l.value} onChange={(e) => setLine(l.opportunityId, { value: e.target.value })} />}
                    </div>
                    {l.outcome === 'perdida' && <Input placeholder="Motivo da perda (obrigatório)" value={l.lossReason ?? ''} onChange={(e) => setLine(l.opportunityId, { lossReason: e.target.value })} />}
                    {l.outcome === 'realizada' && <label className="flex items-center gap-2 text-xs"><Checkbox checked={!!l.partial} onCheckedChange={(v) => setLine(l.opportunityId, { partial: !!v })} />Atendida parcialmente (saldo continua aberto)</label>}
                  </div>
                );
              })}
              {error && <Alert variant="destructive"><AlertDescription>{error}</AlertDescription></Alert>}
              <Button onClick={saveVisit}>Salvar visita</Button>
            </CardContent>
          </Card>
        </TabsContent>

        <TabsContent value="negociacoes" className="space-y-3">
          {biz.length === 0 && <p className="text-sm text-muted-foreground">Nenhum negócio ainda.</p>}
          {biz.map((b) => {
            const linked = opps.filter((o) => o.businessId === b.id);
            return <BizCard key={b.id} b={b} linked={linked} onConclude={conclude} />;
          })}
        </TabsContent>

        <TabsContent value="gestao" className="space-y-3">
          <p className="text-sm text-muted-foreground">Mesmos indicadores, com recortes por divisional, filial, RAC, cliente e origem.</p>
          <Indicators opps={opps} biz={biz} />
          <div className="grid gap-2 sm:grid-cols-2">
            {(['pop', 'checklist'] as const).map((og) => <Card key={og}><CardHeader className="pb-2"><CardTitle className="flex items-center gap-2 text-base"><Users className="h-4 w-4" />Origem {og === 'pop' ? 'POP' : 'Checklist'}</CardTitle></CardHeader><CardContent><Indicators opps={opps.filter((o) => o.origin === og)} biz={biz} /></CardContent></Card>)}
          </div>
        </TabsContent>
      </Tabs>
      {(() => {
        const o = opps.find((x) => x.id === detail);
        if (!o) return null;
        const b = biz.find((x) => x.id === o.businessId);
        const done = isConcluded(o.stage);
        return (
          <Dialog open onOpenChange={(v) => !v && setDetail(null)}>
            <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-lg">
              <DialogHeader><DialogTitle>{o.need}</DialogTitle></DialogHeader>
              <div className="space-y-3 text-sm">
                <section><div className="text-xs font-semibold uppercase text-muted-foreground">Cliente</div>{o.clientCode} — {o.clientName} · {o.filial}</section>
                <section><div className="text-xs font-semibold uppercase text-muted-foreground">Máquina</div>{o.machine} · Série {o.serial}</section>
                <section><div className="text-xs font-semibold uppercase text-muted-foreground">Origem</div>{o.origin === 'pop' ? 'POP — serviço executado' : 'Checklist'} · {o.family} · Situação técnica: {TECH[o.technical]}</section>
                <section><div className="text-xs font-semibold uppercase text-muted-foreground">Histórico de atendimento</div>
                  <div>Etapa atual: <b>{STAGE[o.stage]}</b>{o.revisited ? ' · já revisitada' : ' · ainda não revisitada'}</div>
                  {b && <div>Negócio vinculado: {b.title} — vendido {brl(b.sold)}{b.lost ? `, perdido ${brl(b.lost)}` : ''}</div>}
                  {o.openBalanceNote && <div>{o.openBalanceNote}</div>}
                </section>
                <div className="flex flex-wrap gap-2 pt-2">
                  <Button size="sm" disabled={done} onClick={() => { setClient(o.clientCode); startVisit([o.id]); }}>Iniciar visita</Button>
                  <Button size="sm" variant="outline" disabled={done} onClick={() => { setDetail(null); setError(null); }}>Agendar visita</Button>
                  <Button size="sm" variant="outline" disabled={done} onClick={() => { setClient(o.clientCode); startVisit([o.id]); }}>{b ? 'Atualizar negociação' : 'Gerar ou vincular negócio'}</Button>
                  {b && b.status === 'prospect' && <>
                    <Button size="sm" variant="outline" onClick={() => { conclude(b.id, 'realizada', b.offered); setDetail(null); }}>Concluir como venda realizada</Button>
                    <Button size="sm" variant="destructive" onClick={() => { conclude(b.id, 'perdida', b.offered); setDetail(null); }}>Concluir como perdida</Button>
                  </>}
                </div>
                <p className="text-xs text-muted-foreground">No sistema real, Agendar usa a Programação de Visitas e Atualizar negociação abre o formulário original da atividade.</p>
              </div>
            </DialogContent>
          </Dialog>
        );
      })()}
    </div>
  );
};

const BizCard: React.FC<{ b: RacBusiness; linked: RacOpportunity[]; onConclude: (id: string, o: 'realizada' | 'perdida', v: number) => void }> = ({ b, linked, onConclude }) => {
  const [value, setValue] = useState('');
  const open = b.status === 'prospect';
  const v = Number(value.replace(',', '.')) || 0;
  return (
    <Card>
      <CardContent className="space-y-2 p-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="font-semibold">{b.title}</div>
          <Badge variant={open ? 'secondary' : 'outline'}>{{ prospect: 'Prospect', venda_total: 'Venda Total', venda_parcial: 'Venda Parcial', venda_perdida: 'Venda Perdida' }[b.status]}</Badge>
        </div>
        <div className="text-xs text-muted-foreground">Vendido {brl(b.sold)} · Perdido {brl(b.lost)} — contado uma vez para {linked.length} oportunidade(s)</div>
        <ul className="text-sm">{linked.map((o) => <li key={o.id}>• {o.need} — {STAGE[o.stage]}</li>)}</ul>
        {open && (
          <div className="flex flex-wrap gap-2">
            <Input className="w-48" inputMode="decimal" placeholder="Valor" value={value} onChange={(e) => setValue(e.target.value)} />
            <Button size="sm" disabled={v <= 0} onClick={() => onConclude(b.id, 'realizada', v)}>Concluir como venda realizada</Button>
            <Button size="sm" variant="outline" onClick={() => onConclude(b.id, 'perdida', v)}>Concluir como venda perdida</Button>
          </div>
        )}
        {open && <p className="text-xs text-muted-foreground">No sistema real, "Atualizar negociação" abre o formulário original da atividade (produtos, cotação, retorno), sem nova visita.</p>}
      </CardContent>
    </Card>
  );
};

export default RacPipelineDemo;
