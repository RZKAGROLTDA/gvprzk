import { Progress } from '@/components/ui/progress';
import { formatCommercialPercent, performanceBand } from '@/lib/myDayPerformance';
import { activityLine, formatHours, formatInt, formatMoney, type ActivityProgress, type CommercialReport } from '@/lib/commercialReport';
import { cn } from '@/lib/utils';

const band = (v: number | null) => (v === null ? '' : `commercial-${performanceBand(v)}`);

function Section({ n, title, children }: { n: number; title: string; children: React.ReactNode }) {
  return <section className="space-y-3 rounded-lg border bg-card p-4">
    <h3 className="flex items-center gap-2 text-sm font-semibold"><span className="flex h-5 w-5 items-center justify-center rounded-full bg-primary text-[11px] text-primary-foreground">{n}</span>{title}</h3>
    {children}
  </section>;
}

function Bar({ label, a }: { label: string; a: ActivityProgress }) {
  return <div className={cn('space-y-1', band(a.percent))}>
    <div className="flex items-baseline justify-between gap-2 text-sm"><span>{label}</span><span className="commercial-value font-semibold tabular-nums">{formatCommercialPercent(a.percent)}</span></div>
    {a.percent !== null && <Progress value={a.percent} aria-label={label} className="commercial-progress h-2" />}
    <p className="text-xs text-muted-foreground">{activityLine(a)}</p>
  </div>;
}

function Stat({ label, value, sub, tone }: { label: string; value: string; sub?: string; tone?: 'danger' }) {
  return <div className={cn('rounded-md border p-3', tone === 'danger' && 'border-destructive/40 bg-destructive/5')}>
    <p className="text-xs text-muted-foreground">{label}</p>
    <p className={cn('text-lg font-semibold tabular-nums', tone === 'danger' && 'text-destructive')}>{value}</p>
    {sub && <p className={cn('text-xs tabular-nums', tone === 'danger' ? 'text-destructive' : 'text-muted-foreground')}>{sub}</p>}
  </div>;
}

/** Pré-visualização do resumo — mesma estrutura do PDF e do texto do WhatsApp. */
export function CommercialReportView({ report, resultsLoading }: { report: CommercialReport; resultsLoading?: boolean }) {
  const r = report;
  return <div className="space-y-3">
    <header className="rounded-lg bg-primary p-4 text-primary-foreground">
      <p className="text-xs font-semibold tracking-widest opacity-80">GVPS | RZK</p>
      <p className="text-lg font-bold">{r.title}</p>
      {r.subtitle && <p className="text-sm opacity-90">{r.subtitle}</p>}
      <p className="mt-1 text-xs opacity-80">Período: {r.period}</p>
    </header>

    {r.planning && <Section n={0} title="Metas da nova semana"><div className="grid grid-cols-2 gap-2"><Stat label="Visitas" value={r.planning.visits === null ? 'Não se aplica' : formatInt(r.planning.visits)} /><Stat label="Ligações" value={r.planning.calls === null ? 'Não se aplica' : formatInt(r.planning.calls)} /></div></Section>}
    <Section n={1} title="Desempenho comercial">
      <div className={cn('flex items-baseline gap-3', band(r.overall))}>
        <span className="commercial-value text-4xl font-bold tabular-nums">{formatCommercialPercent(r.overall)}</span>
        <span className="text-xs text-muted-foreground">desempenho geral</span>
      </div>
      <Bar label="Visitas" a={r.visits} />
      <Bar label="Ligações" a={r.calls} />
    </Section>

    <Section n={2} title="Resultados comerciais">
      {resultsLoading || !r.results ? <p className="text-sm text-muted-foreground">{resultsLoading ? 'Carregando resultados…' : 'Resultados indisponíveis.'}</p> :
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
          <Stat label="Clientes contatados" value={formatInt(r.results.uniqueClients)} sub={r.results.clientsMayRepeat ? 'soma dos recortes' : undefined} />
          <Stat label="Oportunidades geradas" value={formatInt(r.results.opportunities)} />
          <Stat label="Taxa de conversão" value={r.results.conversion === null ? '—' : formatCommercialPercent(r.results.conversion)} />
          <Stat label="Vendas realizadas" value={formatInt(r.results.sales.count)} sub={formatMoney(r.results.sales.value)} />
          <Stat label="Vendas perdidas" value={formatInt(r.results.lost.count)} sub={formatMoney(r.results.lost.value)} tone="danger" />
          <Stat label="Oportunidades em aberto" value={formatInt(r.results.open.count)} sub={formatMoney(r.results.open.value)} />
        </div>}
      <p className="text-[11px] text-muted-foreground">Vendas conforme registros do CRM; não representam faturamento do ERP.</p>
    </Section>

    <Section n={3} title="Pendências">
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-5">
        <Stat label="Visitas pendentes" value={formatInt(r.pending.visits)} />
        <Stat label="Ligações pendentes" value={formatInt(r.pending.calls)} />
        <Stat label="Retornos atrasados" value={formatInt(r.pending.returns)} />
        <Stat label="Ações atrasadas" value={formatInt(r.pending.actions)} />
        <Stat label="Total" value={formatInt(r.pending.total)} />
      </div>
    </Section>

    {r.training && <Section n={4} title="Treinamentos">
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
        <Stat label="Meta anual" value={r.training.goalHours > 0 ? formatHours(r.training.goalHours) : 'Não definida'} />
        <Stat label="Realizadas" value={formatHours(r.training.realizedHours)} />
        <Stat label="Restantes" value={formatHours(r.training.remainingHours)} />
        <Stat label="Pendentes" value={formatInt(r.training.pendingCount)} sub={`${formatHours(r.training.weeklyHours)} por semana`} />
      </div>
      <div className="space-y-1"><div className="flex justify-between text-sm"><span>Conclusão</span><span className="font-semibold tabular-nums">{formatCommercialPercent(r.training.percent)}</span></div><Progress value={r.training.percent} aria-label="Conclusão dos treinamentos" className="h-2" /></div>
    </Section>}

    {r.members && r.members.length > 0 && <Section n={5} title="Resumo gerencial — desempenho individual">
      <ol className="divide-y">
        {r.members.map((m, i) => <li key={`${m.name}-${i}`} className={cn('flex items-center justify-between gap-3 py-1.5 text-sm', band(m.overall))}>
          <span className="min-w-0 truncate">{i + 1}. {m.name}{m.filial ? <span className="text-xs text-muted-foreground"> · {m.filial}</span> : null}</span>
          <span className="commercial-value shrink-0 font-semibold tabular-nums">{formatCommercialPercent(m.overall)}</span>
        </li>)}
      </ol>
    </Section>}
    <p className="text-right text-[11px] text-muted-foreground">Gerado em {r.generatedAt}</p>
  </div>;
}
