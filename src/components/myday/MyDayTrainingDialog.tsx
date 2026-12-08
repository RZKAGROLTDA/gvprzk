import React from 'react';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Skeleton } from '@/components/ui/skeleton';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { useMyDayTrainingProgress } from '@/hooks/useMyDay';
import { normalizeItem, type MyDayItem } from '@/lib/myDay';
import { TrainingProgressContent } from '@/components/myday/TrainingProgressContent';
import { ActivityDetailDialog } from '@/components/myday/ActivityDetailDialog';

export const MyDayTrainingDialog: React.FC<{ open: boolean; onOpenChange: (open: boolean) => void }> = ({ open, onOpenChange }) => {
  const { data, isLoading, isError, refetch } = useMyDayTrainingProgress(null, null, open);
  const [detail, setDetail] = React.useState<MyDayItem | null>(null);
  const selectTraining = (id: string) => {
    const raw = data?.pending_trainings.find((training) => training.training_id === id);
    if (raw) setDetail(normalizeItem('trainings', raw));
  };
  return (
    <>
      <Dialog open={open} onOpenChange={onOpenChange}>
        <DialogContent className="max-w-3xl max-h-[85vh] overflow-y-auto">
          <DialogHeader><DialogTitle>Meus treinamentos</DialogTitle><DialogDescription>Evolução da meta anual e pendências, com os mesmos dados do CRM.</DialogDescription></DialogHeader>
          {isLoading ? <Skeleton className="h-64 w-full" /> : isError || !data ? (
            <Alert variant="destructive"><AlertDescription>Não foi possível carregar os treinamentos. <button type="button" className="underline" onClick={() => void refetch()}>Tentar novamente</button></AlertDescription></Alert>
          ) : <TrainingProgressContent progress={data} onSelectTraining={selectTraining} />}
        </DialogContent>
      </Dialog>
      <ActivityDetailDialog item={detail} userId={null} filialId={null} onOpenChange={(next) => { if (!next) setDetail(null); }} />
    </>
  );
};
