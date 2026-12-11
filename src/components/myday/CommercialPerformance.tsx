import React from 'react';
import { Input } from '@/components/ui/input';
import { Progress } from '@/components/ui/progress';
import { Label } from '@/components/ui/label';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { COMMERCIAL_PERIOD_LABELS, formatCommercialPercent, performanceBand, type CommercialPeriod, type CommercialWindow } from '@/lib/myDayPerformance';
import { formatDateDisplay, formatDateToLocal } from '@/lib/utils';

const bands = {
  low: 'commercial-low', attention: 'commercial-attention', moderate: 'commercial-moderate', high: 'commercial-high',
};

export function CommercialMetric({ label, value, empty = false }: { label: string; value: number | null; empty?: boolean }) {
  return <div className={`space-y-1 ${value === null ? '' : bands[performanceBand(value)]}`}>
    <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1 text-xs">
      <span className="text-muted-foreground">{label}</span>
      <span className="commercial-value font-semibold">{empty ? 'Sem dados' : formatCommercialPercent(value)}</span>
    </div>
    {value !== null && !empty && <Progress aria-label={label} value={value} className="commercial-progress h-1.5" />}
    {value === 100 && !empty && <p className="commercial-value text-[11px]">Meta atingida</p>}
  </div>;
}

export function CommercialHeadline({ value, empty = false }: { value: number | null; empty?: boolean }) {
  return <div className="space-y-2 border-b pb-3"><h2 className="text-sm font-semibold">Desempenho comercial</h2><CommercialMetric label="Desempenho geral" value={value} empty={empty} /></div>;
}

export interface PeriodRange { start: string; end: string }
export function validateCustomRange(start: string, end: string, today: string): string | null {
  if (!start || !end) return 'Informe a data inicial e a data final.';
  if (start > end) return 'A data inicial deve ser anterior ou igual à data final.';
  if (start > today) return 'A data inicial não pode ser futura.';
  if (end > today) return 'A data final não pode ser futura.';
  const days = (Date.parse(end) - Date.parse(start)) / 86400000;
  if (days > 366) return 'O período personalizado pode ter no máximo 1 ano.';
  return null;
}

export function CommercialPeriodFilter({ period, onChange, window, range, onRangeChange, today }: {
  period: CommercialPeriod; onChange: (period: CommercialPeriod) => void; window?: CommercialWindow;
  range?: PeriodRange | null; onRangeChange?: (range: PeriodRange | null) => void; today?: string;
}) {
  const [start, setStart] = React.useState(range?.start ?? '');
  const [end, setEnd] = React.useState(range?.end ?? '');
  const max = today ?? formatDateToLocal(new Date());
  const error = period === 'custom' ? validateCustomRange(start, end, max) : null;
  React.useEffect(() => {
    if (period !== 'custom' || !onRangeChange) return;
    const next = error ? null : { start, end };
    if ((next?.start ?? null) !== (range?.start ?? null) || (next?.end ?? null) !== (range?.end ?? null)) onRangeChange(next);
  }, [period, start, end, error, range, onRangeChange]);
  return <div className="flex flex-wrap items-end gap-3">
    <div className="w-full space-y-1 sm:w-52"><Label className="text-xs text-muted-foreground">Período</Label>
      <Select value={period} onValueChange={(value) => onChange(value as CommercialPeriod)}><SelectTrigger aria-label="Período"><SelectValue /></SelectTrigger><SelectContent>{Object.entries(COMMERCIAL_PERIOD_LABELS).map(([value, label]) => <SelectItem key={value} value={value}>{label}</SelectItem>)}</SelectContent></Select>
    </div>
    {period === 'custom' && <>
      <div className="space-y-1"><Label htmlFor="period-start" className="text-xs text-muted-foreground">Data inicial</Label><Input id="period-start" type="date" max={max} value={start} onChange={(e) => setStart(e.target.value)} className="w-40" /></div>
      <div className="space-y-1"><Label htmlFor="period-end" className="text-xs text-muted-foreground">Data final</Label><Input id="period-end" type="date" max={max} value={end} onChange={(e) => setEnd(e.target.value)} className="w-40" /></div>
    </>}
    {error ? <p className="pb-2 text-xs text-destructive" role="alert">{error}</p>
      : window && <p className="pb-2 text-xs text-muted-foreground">{formatDateDisplay(window.start)} a {formatDateDisplay(window.end)}</p>}
  </div>;
}
