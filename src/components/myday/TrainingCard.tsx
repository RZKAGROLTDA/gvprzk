import React from 'react';
import { Card, CardContent } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Skeleton } from '@/components/ui/skeleton';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { GraduationCap } from 'lucide-react';
import { emptyTrainingProgress, TRAINING_STATUS_LABELS } from '@/lib/myDayTraining';
import { useMyDayTrainingProgress } from '@/hooks/useMyDay';

const format = (value: number) => Number(value || 0).toLocaleString('pt-BR', { maximumFractionDigits: 1 });

export const TrainingCard: React.FC<{ onClick: () => void }> = ({ onClick }) => {
  const { data, isLoading, isError } = useMyDayTrainingProgress(null, null, true);
  const progress = data ?? emptyTrainingProgress();
  return (
    <Card className="h-full cursor-pointer transition-colors hover:border-primary/40" onClick={onClick}>
      <CardContent className="flex h-full flex-col gap-3 p-3 sm:p-4">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <GraduationCap className="h-4 w-4 text-primary" />
            <span className="text-xs font-semibold uppercase tracking-wide sm:text-sm">Treinamentos</span>
          </div>
          {!isLoading && !isError && <Badge variant={progress.below_expected ? 'destructive' : 'secondary'}>{TRAINING_STATUS_LABELS[progress.status]}</Badge>}
        </div>
        {isLoading ? <Skeleton className="h-24 w-full" /> : isError ? (
          <Alert variant="destructive"><AlertDescription>Não foi possível carregar sua evolução.</AlertDescription></Alert>
        ) : (
          <>
            <div className="grid grid-cols-2 gap-3 text-sm">
              <div><p className="text-xs text-muted-foreground">Pendentes</p><p className="text-xl font-bold">{progress.pending_count}</p></div>
              <div><p className="text-xs text-muted-foreground">Horas restantes</p><p className="text-xl font-bold">{format(progress.pending_hours)} h</p></div>
              <div><p className="text-xs text-muted-foreground">Sugestão semanal</p><p className="font-semibold">{format(progress.suggested_weekly_hours)} h</p></div>
              <div><p className="text-xs text-muted-foreground">Execução anual</p><p className="font-semibold">{format(progress.execution_percent)}%</p></div>
            </div>
            <p className="mt-auto text-xs font-medium text-primary">Ver evolução e pendências</p>
          </>
        )}
      </CardContent>
    </Card>
  );
};
