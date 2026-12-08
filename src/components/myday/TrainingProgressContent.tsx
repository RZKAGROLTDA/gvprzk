import React from 'react';
import { Badge } from '@/components/ui/badge';
import { Progress } from '@/components/ui/progress';
import { GraduationCap } from 'lucide-react';
import { formatDateDisplay } from '@/lib/utils';
import { TRAINING_STATUS_LABELS, type MyDayTrainingProgress } from '@/lib/myDayTraining';

const number = (value: number) => Number(value || 0).toLocaleString('pt-BR', { maximumFractionDigits: 1 });
const hours = (value: number) => `${number(value)} h`;

export const TrainingProgressContent: React.FC<{
  progress: MyDayTrainingProgress;
  compact?: boolean;
  onSelectTraining?: (id: string) => void;
  showList?: boolean;
}> = ({ progress, compact = false, onSelectTraining, showList = true }) => (
  <div className="space-y-3">
    <div className={`grid gap-2 ${compact ? 'grid-cols-2 sm:grid-cols-4' : 'grid-cols-2 sm:grid-cols-3'}`}>
      <Metric label="Meta anual" value={hours(progress.total_hours)} />
      <Metric label="Horas realizadas" value={hours(progress.realized_hours)} />
      <Metric label="Horas restantes" value={hours(progress.pending_hours)} />
      <Metric label="Execução" value={`${number(progress.execution_percent)}%`} />
      <Metric label="Esperado até hoje" value={`${number(progress.expected_percent)}%`} />
      <Metric label="Sugestão semanal" value={hours(progress.suggested_weekly_hours)} />
    </div>
    <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
      <Metric label="Obrigatórios pendentes" value={String(progress.pending_count)} />
      <Metric label="Agendados pendentes" value={String(progress.scheduled_count)} />
      <Metric label="Não agendados" value={String(progress.unscheduled_count)} />
      <Metric label="Atrasados" value={String(progress.overdue_count)} />
    </div>
    <Progress value={Math.max(0, Math.min(100, progress.execution_percent))} className="h-2" />
    <div className="flex flex-wrap items-center gap-2">
      <Badge variant={progress.below_expected ? 'destructive' : 'secondary'}>
        {TRAINING_STATUS_LABELS[progress.status]}
      </Badge>
      {progress.deadline && <span className="text-xs text-muted-foreground">Prazo: {formatDateDisplay(progress.deadline)}</span>}
    </div>
    {showList && <div className="space-y-2">
      <p className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wide text-muted-foreground">
        <GraduationCap className="h-4 w-4" /> Treinamentos pendentes ({progress.pending_count})
      </p>
      {progress.pending_trainings.length === 0 ? (
        <p className="text-sm text-muted-foreground">Nenhum treinamento pendente.</p>
      ) : progress.pending_trainings.map((training) => (
        <button
          type="button"
          key={training.id}
          disabled={!onSelectTraining || !training.training_id}
          onClick={() => training.training_id && onSelectTraining?.(training.training_id)}
          className="flex w-full flex-wrap items-center justify-between gap-2 rounded-md border bg-card px-3 py-2 text-left text-sm transition-colors enabled:hover:bg-muted disabled:cursor-default"
        >
          <span className="min-w-0 font-medium">{training.name}</span>
          <span className="shrink-0 text-xs text-muted-foreground">
            {training.training_date ? formatDateDisplay(training.training_date) : 'Não agendado'} · {number(training.hours)} h
          </span>
        </button>
      ))}
    </div>}
  </div>
);

const Metric: React.FC<{ label: string; value: string }> = ({ label, value }) => (
  <div className="rounded-md bg-muted/60 p-2">
    <p className="text-[10px] uppercase tracking-wide text-muted-foreground">{label}</p>
    <p className="mt-0.5 text-sm font-semibold">{value}</p>
  </div>
);
