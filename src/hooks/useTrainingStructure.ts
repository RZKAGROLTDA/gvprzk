import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { supabase } from '@/integrations/supabase/client';
import type { TrainingImportPayloadRow } from '@/lib/trainingImport';

export interface TrainingCycle {
  id: string;
  name: string;
  start_date: string;
  end_date: string;
  active: boolean;
}

export const useTrainingCycles = (enabled = true) => useQuery({
  queryKey: ['training-cycles'],
  queryFn: async (): Promise<TrainingCycle[]> => {
    const { data, error } = await supabase.from('training_cycles' as never)
      .select('id, name, start_date, end_date, active')
      .order('start_date', { ascending: false })
      .limit(30);
    if (error) throw error;
    return (data ?? []) as unknown as TrainingCycle[];
  },
  enabled,
  staleTime: 5 * 60 * 1000,
  refetchOnWindowFocus: false,
});

const invalidate = (qc: ReturnType<typeof useQueryClient>) => {
  qc.invalidateQueries({ queryKey: ['training-cycles'] });
  qc.invalidateQueries({ queryKey: ['training-catalog'] });
  qc.invalidateQueries({ queryKey: ['my-day-training-progress'] });
  qc.invalidateQueries({ queryKey: ['my-day-team-summary'] });
};

export const useImportTrainingBase = () => {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async ({ cycleId, fileName, rows }: { cycleId: string; fileName: string; rows: TrainingImportPayloadRow[] }) => {
      const { data, error } = await supabase.rpc('import_training_base' as never, {
        p_cycle_id: cycleId, p_file_name: fileName, p_rows: rows,
      } as never);
      if (error) throw error;
      return data as { imported_rows: number; assignments: number };
    },
    onSuccess: () => invalidate(qc),
  });
};

export const useSaveTrainingAssignment = () => {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async ({ cycleId, row }: { cycleId: string; row: TrainingImportPayloadRow }) => {
      const { error } = await supabase.rpc('save_training_assignment' as never, { p_cycle_id: cycleId, p_row: row } as never);
      if (error) throw error;
    },
    onSuccess: () => invalidate(qc),
  });
};

export const useSaveTrainingCycle = () => {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (cycle: Omit<TrainingCycle, 'id'> & { id?: string | null }) => {
      const { data, error } = await supabase.rpc('save_training_cycle' as never, {
        p_id: cycle.id ?? null, p_name: cycle.name, p_start_date: cycle.start_date, p_end_date: cycle.end_date, p_active: cycle.active,
      } as never);
      if (error) throw error;
      return data as string;
    },
    onSuccess: () => invalidate(qc),
  });
};
