import React from 'react';
import { Card, CardContent } from '@/components/ui/card';
import { Progress } from '@/components/ui/progress';
import { performanceBand } from '@/lib/myDayPerformance';

export const fmtNumber = (value: number | null | undefined) =>
  value === null || value === undefined ? '—' : Number(value || 0).toLocaleString('pt-BR', { maximumFractionDigits: 1 });

const bands = { low: 'commercial-low', attention: 'commercial-attention', moderate: 'commercial-moderate', high: 'commercial-high' };

export interface KpiLine { label: string; value: number | string | null; alert?: boolean }

/** Card compacto padronizado do Meu Dia: realizado x meta em destaque, barra e linhas de hoje/faltam/atrasados. */
export const MyDayKpiCard: React.FC<{
  title: string;
  icon: React.ComponentType<{ className?: string }>;
  realized: number | null;
  goal: number | null;
  unit?: string;
  goalLabel?: string;
  lines: KpiLine[];
  onClick?: () => void;
}> = ({ title, icon: Icon, realized, goal, unit = '', goalLabel = 'meta', lines, onClick }) => {
  const pct = goal && goal > 0 && realized !== null ? Math.min(100, (realized / goal) * 100) : null;
  return (
    <button type="button" onClick={onClick} className="h-full w-full text-left" aria-label={`${title}: abrir registros`}>
      <Card className={`h-full transition-colors hover:border-primary/40 ${pct === null ? '' : bands[performanceBand(pct)]}`}>
        <CardContent className="space-y-2 p-3">
          <div className="flex items-center justify-between gap-2">
            <span className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wide"><Icon className="h-4 w-4 text-primary" />{title}</span>
            {pct !== null && <span className="commercial-value text-xs font-semibold">{fmtNumber(pct)}%</span>}
          </div>
          <p className="text-2xl font-bold leading-none">
            {fmtNumber(realized)}{unit}
            <span className="text-sm font-medium text-muted-foreground"> / {goal === null ? 'Não aplicável' : `${fmtNumber(goal)}${unit} ${goalLabel}`}</span>
          </p>
          <Progress value={pct ?? 0} className="commercial-progress h-1.5" aria-label={`${title} realizado versus meta`} />
          <dl className="grid grid-cols-3 gap-1 pt-1">
            {lines.map((line) => (
              <div key={line.label} className="rounded-md bg-muted/60 px-2 py-1">
                <dt className="text-[10px] leading-tight text-muted-foreground">{line.label}</dt>
                <dd className={`text-sm font-semibold ${line.alert && Number(line.value) > 0 ? 'text-destructive' : ''}`}>{typeof line.value === 'number' ? fmtNumber(line.value) : line.value ?? '—'}</dd>
              </div>
            ))}
          </dl>
        </CardContent>
      </Card>
    </button>
  );
};
