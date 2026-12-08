import { Progress } from '@/components/ui/progress';
import { Label } from '@/components/ui/label';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { COMMERCIAL_PERIOD_LABELS, formatCommercialPercent, performanceBand, type CommercialPeriod, type CommercialWindow } from '@/lib/myDayPerformance';
import { formatDateDisplay } from '@/lib/utils';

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

export function CommercialPeriodFilter({ period, onChange, window }: { period: CommercialPeriod; onChange: (period: CommercialPeriod) => void; window?: CommercialWindow }) {
  return <div className="flex flex-wrap items-end gap-3">
    <div className="w-full space-y-1 sm:w-52"><Label className="text-xs text-muted-foreground">Período comercial</Label>
      <Select value={period} onValueChange={(value) => onChange(value as CommercialPeriod)}><SelectTrigger aria-label="Período comercial"><SelectValue /></SelectTrigger><SelectContent>{Object.entries(COMMERCIAL_PERIOD_LABELS).map(([value, label]) => <SelectItem key={value} value={value}>{label}</SelectItem>)}</SelectContent></Select>
    </div>
    {window && <p className="pb-2 text-xs text-muted-foreground">{formatDateDisplay(window.start)} a {formatDateDisplay(window.end)}</p>}
  </div>;
}