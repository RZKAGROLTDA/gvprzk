import React, { createContext, useCallback, useContext, useMemo, useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { TaskEditModal } from '@/components/TaskEditModal';
import { isTaskRelatedQueryKey } from '@/lib/taskEditorRefresh';

interface TaskEditorContextValue {
  /** Abre o formulário original da atividade (edição completa, permissões do servidor). */
  openTask: (taskId: string) => void;
}

const TaskEditorContext = createContext<TaskEditorContextValue | null>(null);

/**
 * Único ponto de abertura do formulário original de uma atividade a partir de
 * pendências (CRM, Meu Dia). Abre em diálogo sobre a tela de origem, então
 * filtros, cliente selecionado e rolagem ficam preservados ao fechar.
 */
export const TaskEditorProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const queryClient = useQueryClient();
  const [taskId, setTaskId] = useState<string | null>(null);
  const openTask = useCallback((id: string) => setTaskId(id), []);
  const refresh = useCallback(() => {
    void queryClient.invalidateQueries({ predicate: (q) => isTaskRelatedQueryKey(q.queryKey) });
  }, [queryClient]);
  const value = useMemo(() => ({ openTask }), [openTask]);

  return (
    <TaskEditorContext.Provider value={value}>
      {children}
      {taskId && (
        <TaskEditModal
          taskId={taskId}
          isOpen={!!taskId}
          onClose={() => { setTaskId(null); refresh(); }}
          onTaskUpdate={refresh}
        />
      )}
    </TaskEditorContext.Provider>
  );
};

export const useTaskEditor = (): TaskEditorContextValue => {
  const ctx = useContext(TaskEditorContext);
  if (!ctx) throw new Error('useTaskEditor deve ser usado dentro de TaskEditorProvider');
  return ctx;
};
