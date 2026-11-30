import { supabase } from '@/integrations/supabase/client';
import { CURRENT_BUILD_HASH } from '@/lib/appUpdate';

/** Etapas do salvamento de uma tarefa. */
export type TaskSaveStage =
  | 'preparacao'
  | 'tarefa'
  | 'fotos'
  | 'oportunidade'
  | 'produtos'
  | 'lembretes'
  | 'equipamentos'
  | 'whatsapp'
  | 'desconhecida';

/** Erro carregando a etapa e a tarefa já gravada (se houver). */
export class TaskSaveStageError extends Error {
  stage: TaskSaveStage;
  taskId: string | null;
  code?: string;
  constructor(stage: TaskSaveStage, original: any, taskId: string | null) {
    super(original?.message || String(original));
    this.name = 'TaskSaveStageError';
    this.stage = stage;
    this.taskId = taskId;
    this.code = original?.code;
  }
}

/** Remove tokens, e-mails, telefones, CPFs/CNPJs e trechos longos de dados. */
export function sanitizeErrorMessage(msg: unknown): string {
  let s = typeof msg === 'string' ? msg : (msg as any)?.message ?? String(msg ?? '');
  s = s
    .replace(/eyJ[\w-]+\.[\w-]+\.[\w-]+/g, '[token]')
    .replace(/(bearer|apikey|password|senha|token)\s*[:=]?\s*\S+/gi, '$1 [oculto]')
    .replace(/[\w.+-]+@[\w-]+\.[\w.]+/g, '[email]')
    .replace(/\d{2}\.?\d{3}\.?\d{3}\/?\d{4}-?\d{2}/g, '[doc]')
    .replace(/\d{3}\.?\d{3}\.?\d{3}-?\d{2}/g, '[doc]')
    .replace(/\(?\d{2}\)?\s?9?\d{4}-?\d{4}/g, '[fone]')
    .replace(/data:[^\s,]+,[A-Za-z0-9+/=]+/g, '[arquivo]');
  return s.slice(0, 1000);
}

/** Registra a falha. Nunca lança erro: falha no log não interrompe o salvamento. */
export async function logTaskSaveError(params: {
  stage: TaskSaveStage;
  error: unknown;
  submissionId?: string | null;
  taskId?: string | null;
  taskType?: string | null;
}): Promise<void> {
  try {
    const { data } = await supabase.auth.getSession();
    const userId = data.session?.user?.id;
    if (!userId) return;
    const err: any = params.error;
    await (supabase.from('task_save_errors' as any) as any).insert({
      user_id: userId,
      stage: params.stage,
      submission_id: params.submissionId ?? null,
      task_id: params.taskId && /^[0-9a-f-]{36}$/i.test(params.taskId) ? params.taskId : null,
      task_type: params.taskType ?? null,
      error_code: err?.code ? String(err.code).slice(0, 40) : null,
      error_message: sanitizeErrorMessage(err),
      app_build: CURRENT_BUILD_HASH,
      online: typeof navigator !== 'undefined' ? navigator.onLine : null,
    });
  } catch {
    /* silencioso por design */
  }
}
